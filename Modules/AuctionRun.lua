-- Auction workbench, the Posting run (design 5.1; Modules/AuctionBags.lua reads the bags and shows the queue, Modules/AuctionSell.lua
-- is the card and the post): one press of "Posting run" queues the ticked rows of the bag list and offers each item in turn on the
-- Sell card, with its suggested price and quantity; Post, Skip and Stop sit in the card's places and a smaller "Not for sale"
-- moves on and never offers that item again. The game wants one press for every post, so the run never posts by itself: each
-- Post press is the one press the game requires, and the offer on screen is always the thing it posts.
--   * Each offer is the ordinary card for the item (AH.TakeItem): one sell search through the queue that exists (none for the
--     next item ahead of time), the same checks (vendor floor, deposit, throttle, Confirm), the same post (one restricted call
--     per press, counted when the game says it listed). The run only moves to the next item once the last one is listed,
--     skipped or marked not for sale, and its progress line says "Item 4 of 17 · 2 listed · 1 skipped".
--   * Post comes on only after a short dwell (AH.RUN_DWELL) for each new offer, so a double click or a held key cannot accept
--     an item the player has not seen, and is off in a fight (the run pauses and resumes after it).
--   * When things change under it: the house closing ends the run (one chat line gives the totals); the bags changing (BAG_UPDATE_DELAYED)
--     checks the offer on the card first (gone: dropped with a line; count changed: the quantity follows and the dwell runs
--     again), then rebuilds the rest of the queue; a click on an item in the bag view brings it to the card ahead of its
--     turn; a click in the game's own bags ends the run and takes that item; typing a price or quantity changes nothing in the run.
--   * Keys for Post and Skip (Modules/AuctionKeys.lua, the Key Bindings window) have no default key.
--
-- Standing rules here: nothing protected is touched and nothing is sent from here (every post goes through the card's Post
-- button and AH.Post); the run reads no price or count without ns.PlainNumber; its timers only repaint.

local ADDON, ns = ...
local L = ns.L

local T, W = ns.Theme, ns.Widgets
local AH = ns.GetModule("AuctionHelper")

-- Seconds Post stays off after each new offer is painted: long enough to see the item and its price.
AH.RUN_DWELL = 0.5
-- The run's counters by what became of an offer.
AH.RUN_COUNTER = { listed = "listed", skipped = "skipped", notforsale = "notSale" }
-- What an entry takes from a fresh read of its item (AH.RunRefresh): where it is, which kind, how many, its price and
-- what the ledger says of it.
AH.RUN_FIELDS = { "key", "loc", "status", "commodity", "have", "offer", "price", "unit", "kind", "base", "at", "total", "fact", "back" }

-- Text -------------------------------------------------------------------------------------------

-- The run's end line (also said in chat when the house closes it): done when it ran out of items, stopped otherwise.
function AH.RunText(run, finished)
  local values = { listed = run.listed, skipped = run.skipped, notSale = run.notSale }
  if finished then return ns.Format(L["Run done: {listed} listed, {skipped} skipped, {notSale} not for sale"], values) end
  return ns.Format(L["Run stopped: {listed} listed, {skipped} skipped, {notSale} not for sale"], values)
end

-- The progress line: the item being offered of all, how many are listed and how many skipped.
function AH.RunProgress(run)
  local n = math.min(run.total, run.listed + run.skipped + run.notSale + 1)
  return ns.Format(L["Item {n} of {total} · {listed} listed · {skipped} skipped"], { n = n, total = run.total, listed = run.listed, skipped = run.skipped })
end

-- The hold on Post the run puts: "combat" in a fight, "dwell" while the offer is new; nil otherwise (and without a run).
function AH.RunHold()
  local run = AH.run
  if not run then return nil end
  if run.fight or ns.InCombat() then return "combat" end
  if GetTime() < run.holdUntil then return "dwell" end
end

-- The offer on the card is new (or changed under it): Post stays off for AH.RUN_DWELL, and the card is painted again when it ends.
function AH.Hold()
  AH.run.holdUntil = GetTime() + AH.RUN_DWELL
  C_Timer.After(AH.RUN_DWELL, ns.Guard("run dwell", function() AH.PaintSell() end))
end

-- Starting, offering, resolving ---------------------------------------------------------------------

-- Paints the card and the bag view (the run's state changed).
function AH.RunPaint()
  AH.PaintSell()
  AH.PaintBags()
end

-- Whether a run can start: the house open, no run, nothing on the card and no item being waited for.
function AH.CanStartRun()
  return AH.open == true and AH.run == nil and AH.sell == nil and AH.statusWait == nil
end

-- The Posting run button (the bag list's foot): queues the ticked rows of what the bags offer and offers the first. With
-- nothing to offer, the card says so.
function AH.StartRun()
  if not AH.CanStartRun() then return end
  local queue = AH.TickedQueue()
  AH.runLine = #queue == 0 and L["Nothing in your bags to offer."] or nil
  if #queue == 0 then return AH.RunPaint() end
  AH.run = { queue = queue, total = #queue, listed = 0, skipped = 0, notSale = 0, holdUntil = 0 }
  AH.RunNext()
end

-- The next offer: the first item in the queue still waiting; none left ends the run.
function AH.RunNext()
  for _, e in ipairs(AH.run.queue) do
    if e.state == "queued" then return AH.Offer(e) end
  end
  AH.EndRun(true)
end

-- Where the entry's item is now and how many of it go up (bags move): the entry takes the bags' fresh read of it. True
-- when its item is still there (an item whose status was Unknown may have become a commodity or an item).
function AH.RunRelocate(entry)
  for _, now in ipairs(AH.BagQueue()) do
    if now.id == entry.id and (now.key == entry.key or entry.status == AH.UNKNOWN) then
      AH.RunRefresh(entry, now)
      return true
    end
  end
  return false
end

-- The entry takes what a fresh read of its item says: where it is, which kind, how many and what they are worth.
function AH.RunRefresh(entry, now)
  for _, field in ipairs(AH.RUN_FIELDS) do entry[field] = now[field] end
end

-- Puts the entry's item on the card: its price check goes first in line (AH.TakeItem), and Post comes on after the dwell.
-- An item that left the bags is dropped, and the next is offered.
function AH.Offer(entry)
  local run = AH.run
  if not AH.RunRelocate(entry) then return AH.RunDrop(entry) end
  run.offer, run.taking, entry.state = entry, entry, "next"
  AH.sellAnswer = nil
  if AH.TakeItem(entry.loc) or AH.statusWait then return AH.RunPaint() end
  AH.RunDrop(entry)
end

-- The card took an item (AH.StartSale): the run's own offer (its quantity is what the offer holds, and the dwell starts),
-- else the player took another item from the game's bags, which ends the run.
function AH.RunTook(s)
  local run = AH.run
  if not run then return end
  local entry = run.taking
  run.taking = nil
  if not (entry and entry.id == s.id) then return AH.EndRun(false) end
  s.entry, run.offer = entry, entry
  s.qty = math.max(1, math.min(s.max, entry.offer))
  AH.Hold()
end

-- An offer that left the bags is dropped from the queue with a line saying so; the next is offered.
function AH.RunDrop(entry)
  local run = AH.run
  for i, e in ipairs(run.queue) do
    if e == entry then table.remove(run.queue, i) break end
  end
  if AH.sell and AH.sell.entry == entry then AH.sell = nil end
  run.total, run.offer, run.taking = run.total - 1, nil, nil
  run.note = L["An item left your bags, so it was dropped."]
  AH.RunNext()
end

-- Whether the entry is one of the run's own: a post sent before Stop can be listed after the next run has started, and its
-- entry (still "next") is the old run's.
local function ownEntry(run, entry)
  for _, e in ipairs(run.queue) do
    if e == entry then return true end
  end
  return false
end

-- The entry's offer is over (state: listed, skipped or notforsale): counted once, and only by its own run; when it was the one
-- on the card, the card empties and the next is offered, else only the views are painted again.
function AH.RunResolve(entry, state)
  local run = AH.run
  if not (run and ownEntry(run, entry)) or (entry.state ~= "queued" and entry.state ~= "next") then return end
  entry.state, run.note = state, nil
  run[AH.RUN_COUNTER[state]] = run[AH.RUN_COUNTER[state]] + 1
  if entry ~= run.offer then return AH.RunPaint() end
  run.offer, run.taking, AH.statusWait = nil, nil, nil
  if AH.sell and AH.sell.entry == entry then AH.sell = nil end
  AH.RunNext()
end

-- A post listed the sale s (AH.Listed): its offer is over once all of it is up.
function AH.RunAfterPost(s)
  local entry = s.entry
  if AH.run and entry and s.done >= s.qty then AH.RunResolve(entry, "listed") end
end

-- Whether Skip and Not for sale may act: a run with an offer, and no post sent that cannot be stopped (a multisell can).
local function movable()
  local run = AH.run
  return run ~= nil and run.offer ~= nil and not (AH.sending and not AH.Multisell())
end

-- Skip: the offer goes (a multisell on its way is cancelled, and what it made counts), and the next is offered.
function AH.RunSkip()
  if not movable() then return end
  local entry = AH.run.offer
  AH.CancelMultisell()
  AH.RunResolve(entry, "skipped")
end

-- The queued entries of the same item as entry are not for sale too.
local function markSameItem(run, entry)
  for _, e in ipairs(run.queue) do
    if e.id == entry.id and e ~= entry then AH.RunResolve(e, "notforsale") end
  end
end

-- Not for sale: the item goes on the list (never offered again), its other offers go with it, and the next is offered.
function AH.RunNotForSale()
  if not movable() then return end
  local run, entry = AH.run, AH.run.offer
  AH.CancelMultisell()
  AH.SetNotForSale(entry.id, true)
  markSameItem(run, entry)
  AH.RunResolve(entry, "notforsale")
end

-- A click on an item in the bag view during a run: it comes to the card ahead of its turn (the offer it replaces goes back
-- in the queue), and the run goes on from there. Nothing while a post is on its way: the card would leave it.
function AH.RunPick(entry)
  local run = AH.run
  if entry.state ~= "queued" or AH.sending then return end
  local prior = run.offer
  if prior and prior.state == "next" then prior.state = "queued" end
  AH.Offer(entry)
end

-- The run ends (Stop, a click in the game's own bags, or nothing left to offer): the card says what it did. Always paints.
function AH.EndRun(finished)
  local run = AH.run
  AH.run = nil
  if run then AH.runLine = AH.RunText(run, finished) end
  AH.RunPaint()
  if run and finished then ns.Witness("33.1174") end
end

-- When things change under it ------------------------------------------------------------------------

-- The offer on the card follows the bags: its item gone, it is dropped; its count changed (before anything of it is up),
-- the quantity follows and the dwell starts again.
local function followOffer(run)
  local s = AH.sell
  local entry = s and s.entry
  if not entry or entry ~= run.offer or AH.sending then return end
  if not AH.SellLocation(s) then return AH.RunDrop(entry) end
  local have = AH.HaveAt(AH.SellLocation(s))
  if have == entry.have or s.done > 0 then return end
  entry.have, entry.offer = have, AH.OfferOf(entry.id, have)
  if entry.offer < 1 then return AH.RunDrop(entry) end
  s.max, s.qty = math.max(1, have), math.min(math.max(1, have), entry.offer)
  AH.Hold()
end

-- The queue's entries that are waiting, brought up to date from the fresh read (by key), or dropped when the bags no
-- longer hold them; every entry kept, in order.
local function mergeKnown(run, fresh)
  local kept = {}
  for _, e in ipairs(run.queue) do
    if e.state ~= "queued" then kept[#kept + 1] = e
    elseif fresh[e.key] then AH.RunRefresh(e, fresh[e.key]) kept[#kept + 1] = e
    else run.total = run.total - 1 end
  end
  return kept
end

-- The queue after a bag change: what is waiting follows the bags, and what the bags now offer that the run has not seen
-- joins the end.
function AH.RunMerge(run, now)
  local fresh, known = {}, {}
  for _, e in ipairs(now) do fresh[e.key] = e end
  run.queue = mergeKnown(run, fresh)
  for _, e in ipairs(run.queue) do known[e.key] = true end
  for _, e in ipairs(now) do
    if not known[e.key] then run.queue[#run.queue + 1], run.total = e, run.total + 1 end
  end
end

-- BAG_UPDATE_DELAYED: with a run, the offer on the card is checked first, then the rest of the queue is rebuilt.
function AH.RunBagsChanged()
  local run = AH.run
  if not run then return AH.PaintBags() end
  followOffer(run)
  if AH.run then AH.RunMerge(AH.run, AH.TickedQueue()) end
  AH.RunPaint()
end

-- A fight starts: the run marks it (this handler runs before the client's lockdown starts, so the lockdown alone would show
-- Post on for a moment), the card shows Post off with the reason, and the dwell runs again once it ends (ns.AfterCombat).
function AH.RunFight()
  if not AH.run then return end
  AH.run.fight = true
  AH.PaintSell()
  ns.AfterCombat(AH.RunResume, "auction run resume")
end

-- The fight ended: the offer on the card is shown again for the dwell before Post comes on.
function AH.RunResume()
  if not AH.run then return end
  AH.run.fight = nil
  AH.Hold()
  AH.PaintSell()
end

-- The house closed: the run ends, with one chat line of its totals. Nothing of the queue is saved (the Not for sale list is).
function AH.RunClosed()
  local run = AH.run
  if run then ns.Chat(AH.RunText(run, false)) end
  AH.run, AH.runLine = nil, nil
end
AH.OnClose(AH.RunClosed)

-- The events the run follows: the bags changing and a fight starting.
function AH.ListenRun(on)
  on("BAG_UPDATE_DELAYED", AH.RunBagsChanged)
  on("PLAYER_REGEN_DISABLED", AH.RunFight)
end

-- The card's run controls ----------------------------------------------------------------------------

-- The price box has the cursor when the run's offer has no price known, so the player can type one.
local function focusPrice(c, s)
  if not (AH.run and s and s.entry) or s.focused or AH.SourceText(s) ~= L["No price known"] then return end
  s.focused = true
  c.price:SetFocus()
end

-- Skip and Not for sale show with a run, working while the offer can be moved on from.
local function paintMoves(c)
  local on = movable()
  for _, b in ipairs({ c.skip, c.notButton }) do
    b:SetShown(AH.run ~= nil)
    AH.SetEnabled(b, on)
  end
end

-- The run's part of the card: its line (progress, or the end line kept after), the price source line, Skip and Not for
-- sale (while a run is on), and the bag list's Posting run button (on while a run can start with a row ticked, as the bag
-- list last counted them).
function AH.PaintRun(c, s)
  local run, bags = AH.run, AH.bagsCard
  c.runLine:SetText(run and (run.note or AH.RunProgress(run)) or AH.runLine or "")
  c.source:SetText(AH.SourceText(s))
  if bags then AH.SetEnabled(bags.run, AH.CanStartRun() and bags.ticked == true) end
  paintMoves(c)
  focusPrice(c, s)
end

-- A small line at the card's bottom, y above it, on one line that shrinks before it ends in "...".
local function bottomLine(c, y)
  local box = CreateFrame("Frame", nil, c)
  box:SetPoint("BOTTOMLEFT", 0, y)
  box:SetPoint("BOTTOMRIGHT", 0, y)
  box:SetHeight(T.RoleSize("small"))
  return T.FitText(T.Text(box:CreateFontString(nil, "OVERLAY"), "small", "text2"), box, 0)
end

-- A button at the card's bottom left, as tall as an inline control and as wide as its label needs.
local function bottomButton(c, text, onClick)
  local b = W.Button(c, text, onClick, 80)
  b:SetHeight(T.CONTROL_H)
  b:SetPoint("BOTTOMLEFT", 0, 0)
  return ns.WidenToLabel(b)
end

-- The run's controls on the Sell card c: where the price comes from and the run's line above its buttons, and Not for
-- sale at the bottom left while a run is on (Skip is on the posting line, AuctionSell.lua; Posting run is on the bag list).
function AH.BuildRunControls(c)
  c.source, c.runLine = bottomLine(c, 40), bottomLine(c, 24)
  c.notButton = bottomButton(c, L["Not for sale"], function() AH.RunNotForSale() end)
  c.notButton:Hide()
  AH.BuildKeys()
end
