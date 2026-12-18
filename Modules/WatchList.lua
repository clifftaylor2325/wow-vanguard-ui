-- Watch list: a few lines per character about your own buffs, shown as icons by your character. A "missing" line
-- is a buff you keep up (your long buff, your armour, aura or aspect, the stone, oil or poison on your weapon): when it
-- is gone its icon shows greyed and marked, out of a fight, and a sound or the game's speech says so once. A "while
-- you have it" line shows the buff's icon while it is on you (a proc you want to see). Each class starts with a few
-- lines, and a starter line stays quiet until you know its spell; add more on the Combat tools page from the buffs this
-- character has had. It shows and tells; it never casts.
-- Part two (Modules/WatchListSignals.lua) adds three kinds of line: a proc the game lights, a cooldown of yours, and
-- your debuff on your target.
-- Missing lines are checked out of a fight and while you are alive, so a buff that drops mid-fight is told after it.
-- Nothing is read while the client hides aura values (a fight in an instance): the icons stay as they were until
-- the values show again. The spell ids are the classic database's (WoW Forever) and the live one's (Retail),
-- UNVERIFIED in game; each line counts any buff with one of its spells' names, as Instance prep's checks do.

local ADDON, ns = ...

local L = ns.L

local A = ns.Auras
local T, W, O = ns.Theme, ns.Widgets, ns.Options

-- Off until the player switches it on (Cliff, 2026-12-18: most players never need it).
local WL = ns.Module("WatchList", { defaults = { sound = true, speak = false }, live = true, off = true })

O.MODULE_INFO.WatchList = {
  L["Watch list"], L["Icons by your character for a buff that is missing, a proc the game lights, a cooldown and your debuff on your target."],
}

-- An icon's size and the room between two; the most lines a character keeps, and the most buffs remembered to pick from.
WL.SIZE, WL.GAP, WL.MOST, WL.SEEN_MOST = 32, 4, 12, 60
-- How often the lines are checked again without an event (a weapon's stone runs out without one), in seconds.
WL.EVERY = 5
-- What makes the lines change, besides your auras.
WL.EVENTS = { "PLAYER_REGEN_ENABLED", "PLAYER_EQUIPMENT_CHANGED", "SPELLS_CHANGED", "PLAYER_ALIVE", "PLAYER_UNGHOST" }
-- The spot just under the action bars (Cliff, 2026-12-18: the top of the screen was awkward). It sits 36 below the
-- stack's base, under The keep's wall too (its foot is 24 under the bars, Modules/UnitFrameLayouts.lua), and rises
-- with the stack (underFrames), so it needs a lift of at least UNDER_LIFT to clear the XP and reputation bars on the
-- screen's edge (Modules/DataBars.lua: the reputation bar's top at 18). On a canvas whose lift is smaller (up to about
-- 930 tall, and from about 985 to 1150, where the cooldown row takes its own line) there is no room under the bars, and
-- it sits over your character instead, just above the tracked buffs row, which clears every setup layout.
WL.UNDER_LIFT = 56
-- Whether a canvas has no room under the action bars (WL.UNDER_LIFT).
---@param screen table the canvas, { w, h }
---@return boolean
function WL.NoRoomUnder(screen)
  return ns.Layout.HudLift(WL.SPOT, screen.h) < WL.UNDER_LIFT
end
WL.SPOT = {
  "BOTTOM", "BOTTOM", 0, -36, underFrames = true,
  narrow = { when = WL.NoRoomUnder, spot = { "BOTTOM", "BOTTOM", 0, 308 } },
}
-- How each kind of line can tell you, in the order its menu lists them (the first is a new line's): a buff you keep up
-- or watch, a proc the game lights, a cooldown of yours, your debuff on your target.
WL.KINDS = {
  buff = { { "missing", L["When it is missing"] }, { "have", L["While you have it"] } },
  proc = { { "lit", L["While the game lights it"] } },
  cooldown = { { "ready", L["When it is ready"] }, { "cooling", L["While it cools down"] } },
  debuff = { { "ending", L["When it is about to end"] }, { "on", L["While it is on your target"] }, { "absent", L["When your target lacks it"] } },
}
-- The kinds in the order the add menu groups them, and where the spells of each you have had are kept on the list.
WL.KIND_ORDER = { "buff", "proc", "cooldown", "debuff" }
WL.SEEN = { buff = "seen", proc = "procs", cooldown = "cooldowns", debuff = "debuffs" }
-- Speech: the rate and volume handed to the game's text to speech (its defaults).
WL.RATE, WL.VOLUME = 0, 100

-- Starter lines per class: the spells (every rank, any one counts) and, for a weapon line, the spell that makes it
-- yours (a rogue's Poisons, a shaman's Rockbiter Weapon). Names in the comments are the English client's.
WL.STARTERS = ns.ClientData({
  forever = {
    -- Battle Shout.
    WARRIOR = { { ids = { 6673, 5242, 6192, 11549, 11550, 11551, 25289 } } },
    -- Arcane Intellect; Frost Armor, Ice Armor or Mage Armor.
    MAGE = { { ids = { 1459, 1460, 1461, 10156, 10157 } }, { ids = { 168, 7300, 7301, 7302, 7320, 10219, 10220, 6117, 22782, 22783 } } },
    -- Power Word: Fortitude; Inner Fire.
    PRIEST = { { ids = { 1243, 1244, 1245, 2791, 10937, 10938 } }, { ids = { 588, 7128, 602, 1006, 10951, 10952 } } },
    -- Mark of the Wild; Thorns.
    DRUID = { { ids = { 1126, 5232, 6756, 5234, 8907, 9884, 9885 } }, { ids = { 467, 782, 1075, 8914, 9756, 9910 } } },
    -- A blessing (Might, Wisdom, Kings, Salvation, Light, Sanctuary); an aura (Devotion, Retribution, Concentration).
    PALADIN = { { ids = { 19740, 19834, 19835, 19836, 19837, 19838, 25291, 19742, 19850, 19852, 19853, 19854, 25290, 20217, 1038, 19977, 20911 } },
      { ids = { 465, 10290, 643, 10291, 1032, 10292, 10293, 7294, 10298, 10299, 10300, 10301, 19746 } } },
    -- An aspect (the Hawk, the Monkey, the Cheetah, the Pack, the Wild, the Beast).
    HUNTER = { { ids = { 13165, 14318, 14319, 14320, 14321, 14322, 25296, 13163, 5118, 13159, 20043, 13161 } } },
    -- Demon Skin or Demon Armor.
    WARLOCK = { { ids = { 687, 696, 706, 1086, 11733, 11734, 11735 } } },
    -- Lightning Shield; a weapon imbue (from Rockbiter Weapon on).
    SHAMAN = { { ids = { 324, 325, 905, 945, 8134, 10431, 10432 } }, { weapon = true, needs = 8017 } },
    -- A poison on your weapon (from Poisons on).
    ROGUE = { { weapon = true, needs = 2842 } },
  },
  -- Battle Shout, Arcane Intellect, Power Word: Fortitude and Mark of the Wild (the live database's ids).
  retail = {
    WARRIOR = { { ids = { 6673 } } }, MAGE = { { ids = { 1459 } } }, PRIEST = { { ids = { 21562 } } }, DRUID = { { ids = { 1126 } } },
  },
})

-- What each line shows now, by WL.Key ("missing", "have" or nil), the cells drawn, and the last sweep each line drew
-- (its start and length, by WL.Key: drawn again while the client hides what it is read from).
WL.state, WL.cells, WL.sweepStart, WL.sweepLength = {}, {}, {}, {}

-- The character's list ------------------------------------------------------------------------

-- This character's list (VanguardCharDB.watchList): { lines = { { ids, kind, when, weapon, needs, starter } }, seen,
-- procs, cooldowns, debuffs = { [spell id] = true } each (WL.SEEN), seeded }, made once with the class's starter lines.
-- A line without a kind is a buff's (part one's lines).
function WL.Store()
  local s = VanguardCharDB.watchList
  if type(s) ~= "table" or type(s.lines) ~= "table" then s = { lines = {} } end
  for _, field in pairs(WL.SEEN) do
    if type(s[field]) ~= "table" then s[field] = {} end
  end
  VanguardCharDB.watchList = s
  if not s.seeded then WL.PutBackStarters(s) end
  return s
end

-- A starter line as saved: its spells or weapon, the spell that makes it yours, and "missing".
local function starterLine(def)
  return { ids = def.ids, weapon = def.weapon, needs = def.needs, when = "missing", starter = true }
end

-- Puts the class's starter lines back on the list (after the lines you added), once each.
function WL.PutBackStarters(store)
  local _, class = UnitClass("player")
  local defs = not ns.IsSecret(class) and WL.STARTERS[class] or {}
  local kept = {}
  for _, line in ipairs(store.lines) do if not line.starter then kept[#kept + 1] = line end end
  for _, def in ipairs(defs) do kept[#kept + 1] = starterLine(def) end
  store.lines, store.seeded = kept, true
end

-- The list's lines, in order.
function WL.Lines()
  return WL.Store().lines
end

-- A line's kind: "proc", "cooldown" or "debuff", else "buff".
function WL.KindOf(line)
  return WL.KINDS[line.kind] and line.kind or "buff"
end

-- How a line tells you: its own way, else its kind's first (a saved line without one).
function WL.When(line)
  return line.when or WL.KINDS[WL.KindOf(line)][1][1]
end

-- Whether the list holds a line of a kind (the events of part two look only then).
function WL.Has(kind)
  for _, line in ipairs(WL.Lines()) do
    if WL.KindOf(line) == kind then return true end
  end
  return false
end

-- A line's words: the client's name for its first spell it knows, or the weapon's words.
function WL.Name(line)
  if line.weapon then return L["Oil, stone or poison on your weapon"] end
  return ns.SpellNames(line.ids or {})[1] or ns.Format(L["Spell {id}"], { id = (line.ids or {})[1] or "?" })
end

-- A line's icon: the main hand's item for a weapon line, else its first spell's.
function WL.Icon(line)
  if line.weapon then return GetInventoryItemTexture("player", 16) or 134400 end
  return ns.CallIf(C_Spell, "GetSpellTexture", (line.ids or {})[1] or 0) or 134400
end

-- Reading your buffs -------------------------------------------------------------------------------

-- Whether you know a spell (the spellbook's answer; a hidden or missing one counts as no).
local function knows(id)
  local known = ns.SpellKnownCall()
  return known ~= nil and ns.IsTrue(known(id))
end

-- Whether a line is yours to keep: a starter line once you know its spell (or one of them), every line you added.
function WL.Yours(line)
  if not line.starter then return true end
  for _, id in ipairs(line.needs and { line.needs } or line.ids or {}) do
    if knows(id) then return true end
  end
  return false
end

-- Whether a line's buff is missing now: the weapon has no timed enchant, or none of its spells' buffs is on you
-- (nil when the client names none of them: no line says missing for a buff it can't read).
local function missingNow(line)
  local PR = ns.GetModule("InstancePrep")
  if line.weapon then return #PR.EnchantRows() > 0 end
  return PR.Missing("", line.ids or {}) ~= nil
end

-- The buff of a line on you, as the client's aura table, or nil.
function WL.Aura(line)
  for _, name in ipairs(ns.SpellNames(line.ids or {})) do
    local aura = ns.CallIf(C_UnitAuras, "GetAuraDataBySpellName", "player", name, "HELPFUL")
    if type(aura) == "table" then return aura end
  end
end

-- Whether missing lines may be checked: out of a fight, alive.
local function canCheck()
  return not ns.InCombat() and not ns.IsTrue(UnitIsDeadOrGhost("player"))
end

-- A line's name in the shown-state table: its spells (or the weapon) and how it tells you, with its kind before a
-- part two line's, so a line keeps its state when the lines above it are taken off.
function WL.Key(line)
  local what = line.weapon and "weapon" or table.concat(line.ids or {}, ",")
  local key = what .. ":" .. WL.When(line)
  return line.kind and (line.kind .. ":" .. key) or key
end

-- A missing line's state: checked out of a fight and alive, else what it showed before.
local function missingState(line, before)
  if not canCheck() then return before[WL.Key(line)] end
  return missingNow(line) and "missing" or nil
end

-- A line's state now: "missing" or "have" for a buff's, a part two line's from its reader (WL.Read); before is the
-- last check's states by WL.Key. A buff's keeps what it was while the client hides aura values, and then (as a reader
-- whose answer is hidden) says so with a second value, true: the state is held from before.
local function stateOf(line, before)
  if not WL.Yours(line) then return nil end
  local kind, was = WL.KindOf(line), before[WL.Key(line)]
  if kind ~= "buff" then return WL.Read[kind](line, was) end
  if ns.AurasSecret() then return was, true end
  if WL.When(line) == "have" then return WL.Aura(line) and "have" or nil end
  return missingState(line, before)
end

-- The states a line shows in, where more than the one it is set to: a debuff you watch while it is on shows in its
-- last seconds too.
WL.SHOWN_IN = { on = { on = true, ending = true } }
-- A state told only when it follows this one (a cooldown is ready after it was seen cooling, not at login), and the
-- states shown but never told.
WL.TOLD_AFTER, WL.QUIET = { ready = "cooling" }, { on = true, cooling = true }

-- Whether a line shows in a state.
function WL.Shows(line, state)
  local set = WL.SHOWN_IN[WL.When(line)]
  if set then return set[state] == true end
  return state ~= nil and state == WL.When(line)
end

-- Whether a line's new state is told: the one it is set to, changed since the last check, and not a quiet one.
local function told(line, state, was)
  local after = WL.TOLD_AFTER[state]
  return state == WL.When(line) and state ~= was and not WL.QUIET[state] and (after == nil or after == was)
end

-- Puts a spell on one of the lists to pick from (a set by spell id), while it holds fewer than WL.SEEN_MOST.
function WL.Note(set, id)
  if not id or set[id] then return end
  local count = 0
  for _ in pairs(set) do count = count + 1 end
  if count < WL.SEEN_MOST then set[id] = true end
end

-- Remembers the buffs on you (by spell id), for the list to pick from.
local function noteSeen(seen)
  for i = 1, ns.GetModule("InstancePrep").SCAN do
    local aura = A.Get("player", i, "HELPFUL")
    if not aura then return end
    WL.Note(seen, ns.PlainNumber(aura.spellId))
  end
end

-- Telling you ----------------------------------------------------------------------------------

-- The game's first text-to-speech voice, or nil on a client without one.
local function voice()
  local voices = ns.CallIf(C_VoiceChat, "GetTtsVoices")
  return type(voices) == "table" and type(voices[1]) == "table" and ns.PlainNumber(voices[1].voiceID) or nil
end

-- Says the words with the game's text to speech; false when the client has none.
function WL.Speak(text)
  local id = voice()
  if not id or type(C_VoiceChat.SpeakText) ~= "function" then return false end
  C_VoiceChat.SpeakText(id, text, WL.RATE, WL.VOLUME, false)
  return true
end

-- What a line says when it starts to show, by its state; a state not listed says the name alone.
WL.SAYS = {
  missing = L["{name} is missing"], lit = L["{name} can be used"], ready = L["{name} is ready"],
  ending = L["{name} on your target is about to end"], absent = L["{name} is not on your target"],
}

-- What a line says when it starts to show: "Battle Shout is missing", "Overpower can be used", or the buff's name.
function WL.Words(line, state)
  local says = WL.SAYS[state]
  if says then return ns.Format(says, { name = WL.Name(line) }) end
  return WL.Name(line)
end

-- Tells you once that a line started to show: Test mode's witness (part two's states), the notice list and chat (a
-- missing line), then the sound or the speech.
local function tell(line, state)
  local words = WL.Words(line, state)
  local said, witness = ns.Format(L["Watch list: {words}."], { words = words }), WL.WITNESS[state]
  if witness then witness() end
  if state == "missing" then ns.Notices.Say({ title = L["Watch list"], text = said, link = "page:tools" }) end
  if not ns.Notices.Loud() then return end
  if WL.settings.speak and WL.Speak(words) then return end
  if WL.settings.sound then T.Sound("alert") end
end

-- The icons ------------------------------------------------------------------------------------

-- The i-th icon, made on first use: the buff's picture, its time left as a sweep, and a mark for "missing".
local function cellAt(i)
  if WL.cells[i] then return WL.cells[i] end
  local cell = CreateFrame("Frame", nil, WL.holder)
  local parts = A.Dress(cell, { size = WL.SIZE })
  cell.icon, cell.cooldown, cell.mark = parts.icon, parts.cooldown, T.Text(cell:CreateFontString(nil, "OVERLAY"), "label", "bad")
  cell.mark:SetPoint("BOTTOMRIGHT", -2, 2)
  WL.cells[i] = cell
  return cell
end

-- The states a cell shows greyed with "!": something you should put back.
WL.MARKED = { missing = true, absent = true }

-- The sweep a shown line draws: read now (WL.Sweep) and kept by its key, or the kept one while its state is held
-- from before (the client hides what it is read from, so nothing is read).
local function sweepOf(s)
  if s.held then return WL.sweepStart[s.key], WL.sweepLength[s.key] end
  local started, length = WL.Sweep(s.line, s.state)
  WL.sweepStart[s.key], WL.sweepLength[s.key] = started, length
  return started, length
end

-- Paints a cell for a shown line ({ line, state, key, held }): greyed with "!" while missing (WL.MARKED); else in
-- colour, with a sweep for the time left where its state has one.
local function paint(cell, s)
  cell.icon:SetTexture(WL.Icon(s.line))
  cell.icon:SetDesaturated(WL.MARKED[s.state] == true)
  cell.mark:SetText(WL.MARKED[s.state] and "!" or "")
  local started, length = sweepOf(s)
  if started then cell.cooldown:SetCooldown(started, length) else cell.cooldown:Clear() end
end

-- Lays out the first n cells in a row centred on the holder, and hides the rest.
local function place(n)
  local step = WL.SIZE + WL.GAP
  for i, cell in ipairs(WL.cells) do
    cell:ClearAllPoints()
    cell:SetPoint("CENTER", WL.holder, "CENTER", (i - 1) * step - (n - 1) * step / 2, 0)
    cell:SetShown(i <= n)
  end
end

-- Draws what shows: one icon per line that shows, in the list's order.
local function draw(shown)
  for i, s in ipairs(shown) do paint(cellAt(i), s) end
  place(#shown)
end

-- Each line's state now by WL.Key, with the lines that show added to shown; tells you of each that started to show.
local function checkLines(lines, before, shown)
  local now = {}
  for _, line in ipairs(lines) do
    local key, state, held = WL.Key(line), stateOf(line, before)
    now[key] = state
    if WL.Shows(line, state) then shown[#shown + 1] = { line = line, state = state, key = key, held = held } end
    if told(line, state, before[key]) then tell(line, state) end
  end
  return now
end

-- Checks every line, tells you of each that started to show, draws them, and looks again when a cooldown or a debuff
-- the check found is due to change (WL.Wake). A buff's line keeps what it showed while the client hides aura values.
function WL.Refresh()
  if not WL.settings then return end
  local store, shown = WL.Store(), {}
  WL.wakeIn = nil
  WL.state = checkLines(store.lines, WL.state, shown)
  if not ns.InCombat() and not ns.AurasSecret() then noteSeen(store.seen) end
  draw(shown)
  WL.Wake()
end

-- Checks again on the next frame, once however often asked (UNIT_AURA comes in bursts).
function WL.RefreshSoon()
  ns.Soon("watch list", WL.Refresh)
end
local refreshSoon = WL.RefreshSoon

-- Changing the list (the options page) -------------------------------------------------------------

-- The list changed: the page's card is built again and the icons checked again, without telling of a line already shown.
local function changed()
  if WL.settings then WL.Refresh() end
  O.RebuildPage("tools")
end

-- Whether you added a line of a kind for a spell already (a starter line for it doesn't count).
local function added(id, kind)
  for _, line in ipairs(WL.Lines()) do
    if line.ids and line.ids[1] == id and WL.KindOf(line) == kind and not line.starter then return true end
  end
  return false
end

-- Adds a line of a kind ("buff" when not given) for a spell, told its kind's first way (a buff's when it is missing),
-- unless you added it already or the list is full.
function WL.Add(id, kind)
  kind = WL.KINDS[kind] and kind or "buff"
  local lines = WL.Lines()
  if #lines >= WL.MOST or added(id, kind) then return end
  lines[#lines + 1] = { ids = { id }, kind = kind ~= "buff" and kind or nil, when = WL.KINDS[kind][1][1] }
  changed()
end

-- Adds the line a choice of the add menu names ("proc:12345", WL.Choices).
function WL.Pick(choice)
  local kind, id = tostring(choice):match("^(%a+):(%d+)$")
  if kind then WL.Add(tonumber(id), kind) end
end

-- Takes the i-th line off the list.
function WL.Remove(i)
  table.remove(WL.Lines(), i)
  changed()
end

-- Sets how the i-th line tells you (one of its kind's ways, WL.KINDS).
function WL.SetWhen(i, when)
  WL.Lines()[i].when = when
  changed()
end

-- Puts your class's lines back (the list's button).
function WL.Restore()
  WL.PutBackStarters(WL.Store())
  changed()
end

-- Whether a spell is on the list already as a kind (any of a line's spells).
local function listed(id, kind)
  for _, line in ipairs(WL.Lines()) do
    for _, other in ipairs(WL.KindOf(line) == kind and line.ids or {}) do if other == id then return true end end
  end
  return false
end

-- How the add menu names a spell of each kind.
WL.PICK = { buff = L["{name} (buff)"], proc = L["{name} (proc)"], cooldown = L["{name} (cooldown)"], debuff = L["{name} (on your target)"] }

-- Adds to out the spells of a kind this character has had that are not on the list as that kind: { "kind:id", words }.
local function addChoices(out, kind, seen)
  for id in pairs(seen) do
    local name = ns.SpellName(id)
    if name and not listed(id, kind) then out[#out + 1] = { kind .. ":" .. id, ns.Format(WL.PICK[kind], { name = name }) } end
  end
end

-- What this character has had that is not on the list, as menu choices sorted by their words: buffs, procs the game
-- lit, cooldowns and your debuffs on a target.
function WL.Choices()
  local out, store = { { 0, L["Pick something you have had"] } }, WL.Store()
  for _, kind in ipairs(WL.KIND_ORDER) do addChoices(out, kind, store[WL.SEEN[kind]]) end
  table.sort(out, function(a, b) return a[1] == 0 or (b[1] ~= 0 and a[2] < b[2]) end)
  return out
end

-- Options rows: the Combat tools page's Watch list card ---------------------------------------------

-- The card's list: one row per line, then the add row and the button that puts the class's lines back.
function WL.CardRows()
  local rows = {}
  for i, line in ipairs(WL.Lines()) do rows[#rows + 1] = { "watchline", WL.Name(line), index = i, line = line } end
  if #rows == 0 then rows[1] = { "text", L["Nothing on the list. Pick something you have had below."], "note", intro = true } end
  rows[#rows + 1] = { "watchadd" }
  rows[#rows + 1] = { "button", L["Put back your class's lines"], WL.Restore }
  return rows
end

-- One line: its icon and name, how it tells you (where its kind has more than one way; a weapon line only says when
-- missing), and × to take it off.
local function lineRow(parent, row, width)
  local r = CreateFrame("Frame", nil, parent)
  r:SetSize(width, T.ROW.height)
  r.icon = T.Crop(r:CreateTexture(nil, "ARTWORK"))
  r.icon:SetSize(20, 20)
  r.icon:SetPoint("LEFT", T.SPACE.gap, 0)
  r.icon:SetTexture(WL.Icon(row.line))
  r.remove = W.Button(r, "×", function() WL.Remove(row.index) end, T.ROW.height)
  r.remove:SetPoint("RIGHT", -T.SPACE.gap, 0)
  return WL.LineParts(r, row)
end

-- A line row's menu and name: the menu left of ×, the name between the icon and the menu.
function WL.LineParts(r, row)
  local right, ways = r.remove, WL.KINDS[WL.KindOf(row.line)]
  if not row.line.weapon and #ways > 1 then
    r.when = W.Dropdown(r, ways, function() return WL.When(row.line) end, function(v) WL.SetWhen(row.index, v) end)
    r.when:SetPoint("RIGHT", r.remove, "LEFT", -T.SPACE.gap, 0)
    right = r.when
  end
  r.label = W.Text(r, row[2])
  r.label:SetPoint("LEFT", r.icon, "RIGHT", T.SPACE.gap, 0)
  r.label:SetPoint("RIGHT", right, "LEFT", -T.SPACE.gap, 0)
  return r
end

-- The add row: a menu of what this character has had; picking one adds its line (WL.Pick).
local function addRow(parent, _, width)
  local r = CreateFrame("Frame", nil, parent)
  r:SetSize(width, T.ROW.height)
  r.pick = W.Dropdown(r, WL.Choices, function() return 0 end, WL.Pick, width - 2 * T.SPACE.gap)
  r.pick:SetPoint("LEFT", T.SPACE.gap, 0)
  return r
end

O.AddRowKind("watchline", lineRow, T.ROW.height)
O.AddRowKind("watchadd", addRow, T.ROW.height)

-- Whether the list holds a buff line shown while you have it (the one kind your own auras change in a fight).
local function watchesHave()
  for _, line in ipairs(WL.Lines()) do
    if WL.KindOf(line) == "buff" and WL.When(line) == "have" then return true end
  end
  return false
end

-- Your auras changed: looks again, in a fight only for a line shown while you have it and only while the game shows
-- aura values (a missing line, or any line while they are hidden, is checked when the fight ends; UNIT_AURA comes
-- most frames of a fight).
local function onPlayerAura()
  if ns.InCombat() and (ns.AurasSecret() or not watchesHave()) then return end
  refreshSoon()
end

-- Module entry point (Core/Modules.lua): the holder and its spot, then the events that change a line (part two's too).
function WL.Enable(settings, scope)
  WL.settings, WL.state = settings, {}
  WL.holder = WL.holder or CreateFrame("Frame", "Vanguard_WatchList", UIParent)
  WL.holder:SetSize(4 * (WL.SIZE + WL.GAP), WL.SIZE)
  scope:Mover(WL.holder, "watchlist", L["Watch list"], WL.SPOT)
  WL.holder:Show()
  scope:OnUnit("UNIT_AURA", onPlayerAura, "player")
  for _, event in ipairs(WL.EVENTS) do scope:On(event, refreshSoon) end
  scope:Every("watch list", WL.EVERY, WL.Refresh)
  WL.WatchSignals(scope)
  refreshSoon()
end

-- Switched off: the next start checks afresh (the scope hides the holder and stops the events).
function WL.Disable()
  WL.settings, WL.state = nil, {}
end
