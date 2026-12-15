-- After the trainer: where each spell you just learned went, on one card in the notice lane (Core/Notices.lua), when
-- you leave a trainer, and the same card after a talent point that gives a spell. For each spell or rank that is new
-- since the trainer opened (or since the last card), one line:
--   * on your bars at its newest rank: which button ("Bar 1 button 4");
--   * an older rank still on a button: which, with Swap, which puts the new rank there (as /vg ranks swap does);
--   * on none: "not on a bar", with Place, which puts it on the first empty button of your bars;
--   * a detail under it when your click casting casts it (a binding names the spell, so it casts the newest rank).
-- Swap and Place change what a button holds, so they run only on your click and out of a fight (a link waits for the
-- end of one). At most six spells are listed, then how many more. The spellbook is read through the click-casting
-- catalog (Modules/ClickCastSpells.lua: castable spells only, ranks folded); nothing is saved. WoW Forever only.

local ADDON, ns = ...
local L = ns.L

local AT = ns.Module("AfterTrainer", { clients = { forever = true }, defaults = {}, live = true })

-- WoW Forever only: on another client the module isn't registered and the rest of this file doesn't load.
if not ns.ClientAllows(AT) then return end

-- Spells listed before "and N more"; seconds the card stays; seconds after the trainer closes or a talent point lands
-- before the spellbook is read (it answers a moment later); action slots read (as Spell ranks reads them); the main
-- bar's slots used when Vanguard's bars are off; seconds after login the spellbook is still loading.
AT.MOST, AT.STAY, AT.WAIT, AT.SLOTS, AT.MAIN, AT.SETTLE = 6, 30, 1, 180, 12, 10

-- The spellbook ---------------------------------------------------------------------------------

-- The spellbook now, by name: { [name] = { rank, spellID, ranks } } from the click-casting catalog, read afresh.
local function spellbook()
  local CS, out = ns.ClickCastSpells, {}
  CS.Invalidate()
  for _, s in ipairs(CS.Catalog().spells) do out[s.name] = { rank = s.maxRank or 0, spellID = s.spellID, ranks = s.ranks } end
  return out
end

-- What is new in the spellbook since `before`: a spell you had no rank of, or a higher rank, in spellbook order.
-- The catalog may have moved on since `now` was read (a repaint later), so a spell missing from `now` is skipped.
function AT.Changes(before, now)
  local out = {}
  for _, s in ipairs(ns.ClickCastSpells.Catalog().spells) do
    local was, is = before[s.name], now[s.name]
    if is and (not was or is.rank > was.rank) then out[#out + 1] = { name = s.name, new = is, old = was } end
  end
  return out
end

-- Where a spell is -----------------------------------------------------------------------------------

-- The action slots holding any rank of a spell (c.new: its ranks and newest id): { slot, id, newest } each.
local function slotsOf(spell)
  local ids, out = {}, {}
  for _, r in ipairs(spell.ranks) do ids[r.spellID] = true end
  for slot = 1, AT.SLOTS do
    local kind, id = ns.Client.Call("GetActionInfo", slot)
    id = ns.PlainText(kind) == "spell" and ns.PlainNumber(id)
    if id and (ids[id] or id == spell.spellID) then out[#out + 1] = { slot = slot, id = id, newest = id == spell.spellID } end
  end
  return out
end

-- Whether your click casting binds a spell by its name.
local function clickCast(name)
  for _, b in ipairs(ns.GetModule("ClickCast").Bindings()) do
    if b.action == "spell" and b.value == name then return true end
  end
  return false
end

-- Where a slot is, by the Vanguard bar button that shows it ("Bar 2 button 5"), else "Action slot 14".
local function slotLabel(slot)
  return ns.GetModule("SpellRanks").SlotLabel(slot)
end

-- The first empty button on your bars that shows (Vanguard's bars), else on the main bar's first page; nil when full.
function AT.EmptySlot()
  for _, b in ipairs(ns.GetModule("ActionBars").buttons or {}) do
    if b.action and b:IsShown() and ns.Client.Call("GetActionInfo", b.action) == nil then return b.action end
  end
  for slot = 1, AT.MAIN do
    if ns.Client.Call("GetActionInfo", slot) == nil then return slot end
  end
end

-- The lines ------------------------------------------------------------------------------------------

-- The actions the card's buttons run, by line number: { spellID, slots } each (the slots holding an older rank, which
-- Swap fills; none for Place, which takes an empty button).
AT.acts = {}

-- The words of a spell and rank: "Rend Rank 3", or the name alone for a spell without ranks.
local function named(c)
  if c.new.rank > 0 then return ns.Format(L["{spell} Rank {rank}"], { spell = c.name, rank = c.new.rank }) end
  return c.name
end

-- The buttons holding an older rank of the spell, and every button holding it.
local function placesOf(c)
  local slots, stale = slotsOf(c.new), {}
  for _, s in ipairs(slots) do
    if not s.newest then stale[#stale + 1] = s end
  end
  return slots, stale
end

-- Where a spell is, in words, and its button's label when it has one (Swap, Place).
local function whereText(c, slots, stale)
  local first = stale[1]
  if first then
    local rank = ns.ClickCastSpells.RankOf(first.id) or 0
    return ns.Format(L["{spell}: {button} still holds Rank {rank}"], { spell = named(c), button = slotLabel(first.slot), rank = rank }), L["Swap"]
  end
  if slots[1] then return ns.Format(L["{spell} is on {button}"], { spell = named(c), button = slotLabel(slots[1].slot) }) end
  return ns.Format(L["{spell} is not on a bar"], { spell = named(c) }), L["Place"]
end

-- Line i, for one spell: where it is, Swap or Place with its action, and the click-casting detail.
local function spellLine(c, i)
  local slots, stale = placesOf(c)
  local text, label = whereText(c, slots, stale)
  local staleSlots = {}
  for _, s in ipairs(stale) do staleSlots[#staleSlots + 1] = s.slot end
  AT.acts[i] = label and { spellID = c.new.spellID, slots = staleSlots } or nil
  return { text = text, label = label, link = label and "aftertrainer:" .. i or nil,
    detail = clickCast(c.name) and L["Your click casting casts it."] or nil }
end

-- The card's lines for the changes: the first AT.MOST spells, then how many more.
function AT.Lines(changes)
  local out = {}
  AT.acts = {}
  for i = 1, math.min(#changes, AT.MOST) do out[i] = spellLine(changes[i], i) end
  if #changes > AT.MOST then out[#out + 1] = { text = ns.Format(L["and {count} more"], { count = #changes - AT.MOST }) } end
  return out
end

-- The buttons ----------------------------------------------------------------------------------------

-- Puts a spell on the slots given (Swap), or on the first empty button (Place), out of a fight; says where in chat.
function AT.Act(i)
  if i == "show" then return AT.Show() end
  local act = AT.acts[tonumber(i) or 0]
  if not act or ns.InCombat() then return end
  local slots = #act.slots > 0 and act.slots or { AT.EmptySlot() }
  if #slots == 0 then return ns.Chat(L["Your bars have no empty button."]) end
  for _, slot in ipairs(slots) do ns.PlaceSpell(slot, act.spellID) end
  AT.acts[tonumber(i)] = nil
  ns.Chat(ns.Format(L["{spell} is on {button} now."], { spell = ns.SpellName(act.spellID) or "?", button = slotLabel(slots[1]) }))
  if AT.card:IsShown() then AT.Paint() end
end
ns.Links.Register("aftertrainer", AT.Act)

-- The card ------------------------------------------------------------------------------------------

-- Paints the card for the last changes (the lines read again, so a button already used goes).
function AT.Paint()
  local last = AT.last
  ns.LineCard.Paint(AT.card, last.title, AT.Lines(AT.Changes(last.before, last.now)))
end

-- The lane's turn for the card: painted and shown for a while; nothing once the module stopped meanwhile.
local function showCard()
  if not AT.scope:Running() then return false end
  AT.Paint()
  ns.Theme.FadeIn(AT.card)
  ns.AutoHide(AT.card, AT.STAY)
  ns.Witness("33.1245", AT.card:IsShown(), "the After the trainer card did not show")
  return true
end

-- Puts the card in the notice lane (held through a fight) for what changed since `before`: the trainer's title, or the
-- talents'. With nothing new, no card. `asked` (the notice list's Show) shows it at once.
function AT.Post(before, title, asked)
  local now = spellbook()
  local changes = AT.Changes(before, now)
  if #changes == 0 then return end
  AT.last = { before = before, now = now, title = title }
  ns.Notices.Post({ key = "aftertrainer", frame = AT.card, asked = asked == true, title = title, link = "aftertrainer:show",
    text = ns.GetModule("TownRun").Counted(#changes, L["1 new spell or rank"], L["{count} new spells or ranks"]), show = showCard })
end

-- The notice list's Show: the last card again, as it reads now.
function AT.Show()
  if AT.last then AT.Post(AT.last.before, AT.last.title, true) end
end

-- Watching ------------------------------------------------------------------------------------------

-- The spellbook as it was when the last card was worked out (or the trainer opened), and when you logged in.
AT.before, AT.since = nil, 0

-- The spellbook changed: while it is still loading after login, or before anything was read, it is the starting point.
local function onSpells()
  if not AT.before or GetTime() - AT.since < AT.SETTLE then AT.before = spellbook() end
end

-- A moment after the trainer closes or a talent point lands: the card for what is new, and a new starting point.
local function check(title)
  local before = AT.before or spellbook()
  AT.before = spellbook()
  AT.Post(before, title)
end

-- Runs check a moment from now (the spellbook answers after the event).
local function soon(title)
  C_Timer.After(AT.WAIT, ns.Guard("timer after the trainer", function() if AT.scope:Running() then check(title) end end))
end

-- Module entry point (Core/Modules.lua): the card (made once; the notice lane places it) and the listeners. The trainer
-- opening takes the spellbook as the starting point; closing it, or a talent point, brings the card.
function AT.Enable(settings, scope)
  AT.settings, AT.since = settings, GetTime()
  AT.card = scope:Frame(AT.card or ns.LineCard.Build("Vanguard_AfterTrainer"))
  scope:On("SPELLS_CHANGED", onSpells)
  scope:On("TRAINER_SHOW", function() AT.before = spellbook() end)
  scope:On("TRAINER_CLOSED", function() soon(L["After the trainer"]) end)
  scope:On("CHARACTER_POINTS_CHANGED", function() soon(L["New from your talents"]) end)
end
