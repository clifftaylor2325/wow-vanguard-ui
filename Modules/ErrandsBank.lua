-- Errands, the bank run: at the bank, one button under the bank's window takes from the bank into your bags what you
-- are short of: the Keep stocked list, the reagents the craft queue still needs in your bags and the class reagents
-- Instance prep's door card asks for (an item wanted by two of them is taken once, at the larger count). It takes only
-- what is short, splitting a stack that holds more, one move at a time, and stops when the bags are full, the bank
-- closes or a fight starts. Its tooltip says what it would take, or why it is greyed, and which of your other
-- characters holds what the bank can't cover (Modules/Inventory.lua). After a run, chat says what moved, and Put back,
-- beside it, puts those items back in the bank while it is open. Moving items between bags is no lost gold or item, so
-- nothing asks first; nothing moves in a fight.

local ADDON, ns = ...
local L = ns.L

local T = ns.Theme
local ER = ns.GetModule("Errands")

-- The bank run's numbers: the seconds between two moves, the steps a locked slot is waited for before it is passed over,
-- the general bags (the backpack, 0, to the fourth bag), the items the tooltip lists, and the items the alt lines name.
ER.BANK = { step = 0.2, waits = 15, lastBag = 4, listed = 8, alts = 3 }

-- Shortages --------------------------------------------------------------------------------------

-- How many of an item your bags hold (0 when the client can't say).
local function carried(id)
  return ns.PlainNumber(ns.CallIf(C_Item, "GetItemCount", id)) or 0
end

-- Keep stocked: each item on the list and how many more it asks for (while Keep stocked buys for you).
local function stockRows()
  local rows = {}
  if not ER.settings.stock then return rows end
  for id, goal in pairs(ER.StockList()) do rows[#rows + 1] = { id = id, need = goal - carried(id) } end
  return rows
end

-- How many of a reagent your bags hold across its quality ranks.
local function carriedRanks(ids)
  local have = 0
  for _, id in ipairs(ids) do have = have + carried(id) end
  return have
end

-- The craft queue: each reagent and how many more the queued crafts need in your bags (while the queue works).
local function craftRows()
  local CQ, rows = ns.GetModule("CraftQueue"), {}
  if not (CQ and CQ.Active()) then return rows end
  local total, ranks = CQ.Needs()
  for id, qty in pairs(total) do rows[#rows + 1] = { id = id, need = qty - carriedRanks(ranks[id]) } end
  return rows
end

-- Instance prep's door card: your class's reagents it calls short (ammo and soul shards are kinds, not one item).
local function prepRows()
  local PR, rows = ns.GetModule("InstancePrep"), {}
  if not (PR and PR.Running()) then return rows end
  for _, r in ipairs(PR.ReagentRows()) do
    if r.id then rows[#rows + 1] = r end
  end
  return rows
end

-- Where shortages come from, each a function giving { id, need } rows.
ER.BANK_SOURCES = { stockRows, craftRows, prepRows }

-- What the bank run fills: item ID -> how many more your bags want, the larger where two sources ask for one item.
function ER.BankWants()
  local wants = {}
  for _, source in ipairs(ER.BANK_SOURCES) do
    for _, row in ipairs(source()) do
      if row.need > 0 then wants[row.id] = math.max(wants[row.id] or 0, row.need) end
    end
  end
  return wants
end

-- Slots ------------------------------------------------------------------------------------------

-- A slot's item: its ID, count and whether it is locked (on its way somewhere); nil for an empty slot or one whose
-- item or count the client hides.
local function slotItem(bag, slot)
  local info = C_Container.GetContainerItemInfo(bag, slot)
  local id, count = info and ns.PlainNumber(info.itemID), info and ns.PlainNumber(info.stackCount)
  if id and count then return { id = id, count = count, locked = ns.IsTrue(info.isLocked) } end
end

-- How many slots a container has (0 when the client can't say).
local function slotsOf(bag)
  return ns.PlainNumber(C_Container.GetContainerNumSlots(bag)) or 0
end

-- The bank's containers: the tabs this character has bought (Modules/Inventory.lua).
local function bankBags()
  return ns.GetModule("Inventory").BankBags()
end

-- A slot as "bag:slot", the key of a run's used slots.
local function slotKey(spot)
  return spot[1] .. ":" .. spot[2]
end

-- The first empty slot of a container not used this run, or nil.
local function emptySlot(bag, used)
  for slot = 1, slotsOf(bag) do
    if not used[bag .. ":" .. slot] and C_Container.GetContainerItemInfo(bag, slot) == nil then return { bag, slot } end
  end
end

-- The first empty slot in the general bags (a bag for one kind of thing, a herb bag or a quiver, is passed over).
local function freeBagSlot(run)
  for bag = 0, ER.BANK.lastBag do
    local _, family = C_Container.GetContainerNumFreeSlots(bag)
    local spot = (ns.PlainNumber(family) or 0) == 0 and emptySlot(bag, run.used)
    if spot then return spot end
  end
end

-- Whether count more of an item fit on a stack of `have` (no when the client doesn't say its stack size yet).
local function fits(id, have, count)
  local most = ns.PlainNumber((select(8, C_Item.GetItemInfo(id))))
  return most ~= nil and have + count <= most
end

-- Where an item goes back in the bank: the slot it came from while that is empty or holds the same item with room
-- for it, else the first empty bank slot.
local function bankSlotFor(run, move)
  local there = slotItem(move.back[1], move.back[2])
  if not there and C_Container.GetContainerItemInfo(move.back[1], move.back[2]) == nil then return move.back end
  if there and there.id == move.id and fits(move.id, there.count, move.count) then return move.back end
  for _, bag in ipairs(bankBags()) do
    local spot = emptySlot(bag, run.used)
    if spot then return spot end
  end
end

-- The plan --------------------------------------------------------------------------------------

-- Adds a move for one bank slot when it holds a wanted item: as many as are still wanted, at most the stack.
local function planSlot(moves, left, bag, slot)
  local it = slotItem(bag, slot)
  local take = it and math.min(it.count, left[it.id] or 0) or 0
  if take <= 0 then return end
  left[it.id] = left[it.id] - take
  moves[#moves + 1] = { id = it.id, count = take, from = { bag, slot } }
end

-- The moves that fill wants from the bank, slot by slot, and what is still short after them (item ID -> count).
function ER.BankPlan(wants)
  local moves, left = {}, {}
  for id, n in pairs(wants) do left[id] = n end
  for _, bag in ipairs(bankBags()) do
    for slot = 1, slotsOf(bag) do planSlot(moves, left, bag, slot) end
  end
  return moves, left
end

-- What a bank run would do now: { moves, left, why }, why the reason it can't (nothing short, none of it in the bank).
function ER.BankCheck()
  local wants = ER.BankWants()
  local moves, left = ER.BankPlan(wants)
  local why = next(wants) == nil and L["Nothing is short on Keep stocked, the craft queue or Instance prep."] or nil
  if not why and #moves == 0 then why = L["Nothing you are short of is in the bank."] end
  return { moves = moves, left = left, why = why }
end

-- Words ------------------------------------------------------------------------------------------

-- Moves as "20 × Linen Cloth" each, one per item in the order first met, at most `most` of them.
local function itemLines(moves, most)
  local counts, order = {}, {}
  for _, m in ipairs(moves) do
    if not counts[m.id] then order[#order + 1] = m.id end
    counts[m.id] = (counts[m.id] or 0) + m.count
  end
  local out = {}
  for i = 1, math.min(#order, most) do out[i] = ns.Format(L["{count} × {item}"], { count = counts[order[i]], item = ER.ItemName(order[i]) }) end
  return out, #order
end

-- The character (not you) who holds the most of an item, by the Inventory records, or nil.
local function bestAlt(id)
  local best
  for _, row in ipairs(ns.GetModule("Inventory").Others(id)) do
    if not best or row.total > best.total then best = row end
  end
  return best
end

-- "Thane holds 12 more Linen Cloth." for each item still short (by item ID, at most ER.BANK.alts) that another of your
-- characters holds; none while Inventory is off.
function ER.AltLines(left)
  local IV, ids, out = ns.GetModule("Inventory"), {}, {}
  if not IV.Active() then return out end
  for id, n in pairs(left) do if n > 0 then ids[#ids + 1] = id end end
  table.sort(ids)
  for _, id in ipairs(ids) do
    local alt = #out < ER.BANK.alts and bestAlt(id)
    if alt then out[#out + 1] = ns.Format(L["{name} holds {count} more {item}."], { name = alt.name, count = alt.total, item = ER.ItemName(id) }) end
  end
  return out
end

-- The tooltip's list of what a run would take: the first ER.BANK.listed items, then how many more.
local function addMoves(tip, moves)
  local lines, count = itemLines(moves, ER.BANK.listed)
  tip:AddLine(L["Takes from the bank:"], T.RGB("text"))
  for _, line in ipairs(lines) do tip:AddLine(line, T.RGB("text2")) end
  if count > #lines then tip:AddLine(ns.Format(L["+{count} more"], { count = count - #lines }), T.RGB("text2")) end
end

-- The Bank run button's tooltip: what it would take (or why it can't), and who else holds what is still short. The
-- button follows too (a list can change while the bank is open: a craft queued, a stock count typed).
local function runTip(b)
  ER.UpdateBankButtons()
  local check = ER.BankCheck()
  GameTooltip:SetOwner(b, "ANCHOR_BOTTOM")
  GameTooltip:SetText(L["Bank run"])
  if check.why then GameTooltip:AddLine(check.why, T.RGB("text2")) else addMoves(GameTooltip, check.moves) end
  for _, line in ipairs(ER.AltLines(check.left)) do GameTooltip:AddLine(line, T.RGB("text2")) end
  GameTooltip:Show()
end

-- The Put back button's tooltip: what it puts back.
local function backTip(b)
  GameTooltip:SetOwner(b, "ANCHOR_BOTTOM")
  GameTooltip:SetText(L["Put back"])
  GameTooltip:AddLine(L["Puts back in the bank:"], T.RGB("text"))
  for _, line in ipairs((itemLines(ER.lastRun and ER.lastRun.moved or {}, ER.BANK.listed))) do GameTooltip:AddLine(line, T.RGB("text2")) end
  GameTooltip:Show()
end

-- Running ----------------------------------------------------------------------------------------

-- What each kind of run says: its name, the line listing what moved, where its items go, and the reason when there's no room.
ER.BANK_RUNS = {
  take = { name = L["Bank run"], done = L["Bank run took {items}."], full = L["your bags are full"] },
  back = { name = L["Put back"], done = L["Put back in the bank: {items}."], full = L["the bank is full"] },
}

-- Where a run's next move goes: a free bag slot when taking, a bank slot when putting back.
local function destination(run, move)
  if run.kind == "take" then return freeBagSlot(run) end
  return bankSlotFor(run, move)
end

-- Says how a run ended: why it stopped, when it did, then what moved.
local function report(run, why)
  local words = ER.BANK_RUNS[run.kind]
  if why then ns.Chat(ns.Format(L["{what} stopped: {reason}."], { what = words.name, reason = why })) end
  if #run.moved == 0 then return ns.Chat(L["Nothing moved."]) end
  ns.Chat(ns.Format(words.done, { items = table.concat((itemLines(run.moved, math.huge)), ", ") }))
  for _, line in ipairs(run.kind == "take" and ER.AltLines(run.left) or {}) do ns.Chat(line) end
end

-- Ends the run under way: its steps stop, chat says what moved, and a bank run's moves can be put back.
function ER.EndBankRun(why)
  local run = ER.bankRun
  ER.bankRun = nil
  ER.scope:Every("bank run", nil)
  report(run, why)
  ER.lastRun = run.kind == "take" and #run.moved > 0 and run or nil
  if run.kind == "take" then ns.Witness("33.1215", why ~= nil or #run.moved > 0, "a bank run that moved nothing said nothing stopped it") end
  ER.UpdateBankButtons()
end

-- Why a run must stop before its next move (the bank closed, a fight), or nil.
local function stopReason()
  if not ER.bankOpen then return L["the bank closed"] end
  if ns.InCombat() then return L["a fight started"] end
end

-- Moves count of the item in one slot to another: split off when the slot holds more, else lifted whole; then put
-- down (whatever the cursor still holds goes back where it came from).
local function moveItem(from, to, count, split)
  if split then C_Container.SplitContainerItem(from[1], from[2], count) else C_Container.PickupContainerItem(from[1], from[2]) end
  C_Container.PickupContainerItem(to[1], to[2])
  ClearCursor()
end

-- Makes one move: its items to their destination, noted for the report and for Put back. Returns false when there is
-- nowhere to put them.
local function makeMove(run, move, there)
  local to = destination(run, move)
  if not to then return false end
  moveItem(move.from, to, move.count, move.count < there.count)
  run.used[slotKey(to)] = true
  run.moved[#run.moved + 1] = { id = move.id, count = move.count, from = to, back = move.from }
  return true
end

-- Whether a move's slot still holds what the plan saw: the same item, at least as many.
local function stillThere(move, there)
  return there ~= nil and there.id == move.id and there.count >= move.count
end

-- One step of a run: the next move made (a locked slot waited for a few steps, a slot that changed passed over), or the
-- run ended (the bank closed, a fight, no room, every move made).
function ER.BankStep()
  local run, why = ER.bankRun, stopReason()
  local move = run.moves[run.next]
  if why or not move then return ER.EndBankRun(why) end
  local there = slotItem(move.from[1], move.from[2])
  if stillThere(move, there) and there.locked and run.waited < ER.BANK.waits then run.waited = run.waited + 1 return end
  if stillThere(move, there) and not there.locked and not makeMove(run, move, there) then return ER.EndBankRun(ER.BANK_RUNS[run.kind].full) end
  run.next, run.waited = run.next + 1, 0
end

-- Why a run can't start now (a fight, something on the cursor, another run under way), or nil.
local function refusal(kind)
  if ns.InCombat() then return ns.Format(L["{what} can't start in a fight. Try again after it."], { what = ER.BANK_RUNS[kind].name }) end
  if GetCursorInfo() ~= nil then return L["Put down what the cursor holds first."] end
end

-- Starts a run of moves of one kind ("take" or "back"), its first move on the next frame and one each ER.BANK.step after.
local function startRun(kind, moves, left)
  local refused = refusal(kind)
  if refused then return ns.Chat(refused) end
  ER.bankRun = { kind = kind, moves = moves, left = left, next = 1, waited = 0, moved = {}, used = {} }
  ER.UpdateBankButtons()
  ER.scope:Every("bank run", ER.BANK.step, ER.BankStep, nil, true)
end

-- The Bank run button: takes what is short from the bank (a greyed button says why it can't on its tooltip).
function ER.BankRun()
  local check = ER.BankCheck()
  if check.why then return ns.Chat(check.why) end
  startRun("take", check.moves, check.left)
end

-- The Put back button: the last run's items back to the bank, each from the bag slot it went to.
function ER.PutBack()
  local last = ER.lastRun
  if not last then return end
  local moves = {}
  for i = #last.moved, 1, -1 do moves[#moves + 1] = last.moved[i] end
  ER.lastRun = nil
  startRun("back", moves, {})
end

-- The buttons -------------------------------------------------------------------------------------

-- A button under the bank's window, its tooltip shown even while it is greyed.
local function bankButton(bank, label, onClick, tip)
  local b = ns.WidenToLabel(ns.DialogButton(bank, label, 0))
  b:SetScript("OnClick", ns.Guard("click " .. label, onClick))
  b:SetMotionScriptsWhileDisabled(true)
  b:SetScript("OnEnter", ns.Guard("bank run tooltip", tip))
  b:SetScript("OnLeave", ns.Guard("bank run tooltip", function() GameTooltip:Hide() end))
  return b
end

-- Makes Bank run and Put back once, under the bank's left edge, side by side: clear of the window skin's panel, which
-- reaches the Windows module's PAD past the game's window on every side.
local function makeButtons(bank)
  local reach = ns.GetModule("Windows").PAD
  ER.bankButton = bankButton(bank, L["Bank run"], ER.BankRun, runTip)
  ER.bankButton:SetPoint("TOPLEFT", bank, "BOTTOMLEFT", -reach, -(reach + T.SPACE.tight))
  ER.putBackButton = bankButton(bank, L["Put back"], ER.PutBack, backTip)
  ER.putBackButton:SetPoint("LEFT", ER.bankButton, "RIGHT", T.SPACE.gap, 0)
end

-- Shows the buttons as things stand: Bank run on while nothing runs and something short is in the bank, Put back while
-- the last run's items can go back.
function ER.UpdateBankButtons()
  local b = ER.bankButton
  if not b then return end
  b:SetEnabled(ER.bankRun == nil and ER.BankCheck().why == nil)
  b:SetShown(ER.bankOpen)
  ER.putBackButton:SetShown(ER.bankOpen and ER.lastRun ~= nil and ER.bankRun == nil)
end

-- The bank opened: the buttons made (once the game has made its window) and shown.
local function bankOpened()
  ER.bankOpen = true
  local bank = _G.BankFrame
  if not ER.bankButton and type(bank) == "table" then makeButtons(bank) end
  ER.UpdateBankButtons()
end

-- The bank closed: a run under way stops (saying what it moved), and what it moved can no longer be put back.
local function bankClosed()
  ER.bankOpen = false
  if ER.bankRun then ER.EndBankRun(L["the bank closed"]) end
  ER.lastRun = nil
  ER.UpdateBankButtons()
end

-- Bags or bank changed while the bank is open: the buttons follow, once for a burst.
local function bagsChanged()
  if ER.bankOpen then ns.Soon("bank run buttons", ER.UpdateBankButtons) end
end

-- Follows the bank for the buttons (Errands' Enable); a start with the bank already open shows them at once.
function ER.WatchBank(scope)
  scope:On("BANKFRAME_OPENED", bankOpened)
  scope:On("BANKFRAME_CLOSED", bankClosed)
  scope:On("BAG_UPDATE_DELAYED", bagsChanged)
  scope:On("PLAYERBANKSLOTS_CHANGED", bagsChanged)
  local bank = _G.BankFrame
  if type(bank) == "table" and bank:IsShown() then bankOpened() end
end
