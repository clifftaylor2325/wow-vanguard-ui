-- Watch list: a few lines per character about your own buffs, shown as icons by your character. A "missing" line
-- is a buff you keep up (your long buff, your armour, aura or aspect, the stone, oil or poison on your weapon): when it
-- is gone its icon shows greyed and marked, out of a fight, and a sound or the game's speech says so once. A "while
-- you have it" line shows the buff's icon while it is on you (a proc you want to see). Each class starts with a few
-- lines, and a starter line stays quiet until you know its spell; add more on the Combat tools page from the buffs this
-- character has had. It shows and tells; it never casts.
-- Missing lines are checked out of a fight and while you are alive, so a buff that drops mid-fight is told after it.
-- Nothing is read while the client hides aura values (a fight in an instance): the icons stay as they were until
-- the values show again. The spell ids are the classic database's (WoW Forever) and the live one's (Retail),
-- UNVERIFIED in game; each line counts any buff with one of its spells' names, as Instance prep's checks do.

local ADDON, ns = ...

local L = ns.L

local A = ns.Auras
local T, W, O = ns.Theme, ns.Widgets, ns.Options

local WL = ns.Module("WatchList", { defaults = { sound = true, speak = false }, live = true })

O.MODULE_INFO.WatchList = { L["Watch list"], L["Icons by your character for a buff you keep up that is missing, or one you watch while you have it."] }

-- An icon's size and the room between two; the most lines a character keeps, and the most buffs remembered to pick from.
WL.SIZE, WL.GAP, WL.MOST, WL.SEEN_MOST = 32, 4, 12, 60
-- How often the lines are checked again without an event (a weapon's stone runs out without one), in seconds.
WL.EVERY = 5
-- What makes the lines change, besides your auras.
WL.EVENTS = { "PLAYER_REGEN_ENABLED", "PLAYER_EQUIPMENT_CHANGED", "SPELLS_CHANGED", "PLAYER_ALIVE", "PLAYER_UNGHOST" }
-- The spot up and right of your character (the room every setup layout leaves).
WL.SPOT = { "TOP", "TOP", 312, -248 }
-- How a line tells you, in the order the menu lists them.
WL.WHEN = { { "missing", L["When it is missing"] }, { "have", L["While you have it"] } }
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

-- What each line shows now, by WL.Key ("missing", "have" or nil), and the cells drawn.
WL.state, WL.cells = {}, {}

-- The character's list ------------------------------------------------------------------------

-- This character's list (VanguardCharDB.watchList): { lines = { { ids, when, weapon, needs, starter } }, seen = { [spell
-- id] = true }, seeded }, made once with the class's starter lines.
function WL.Store()
  local s = VanguardCharDB.watchList
  if type(s) ~= "table" or type(s.lines) ~= "table" then s = { lines = {}, seen = {} } end
  if type(s.seen) ~= "table" then s.seen = {} end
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

-- A line's name in the shown-state table: its spells (or the weapon) and how it tells you, so a line keeps
-- its state when the lines above it are taken off.
function WL.Key(line)
  local what = line.weapon and "weapon" or table.concat(line.ids or {}, ",")
  return what .. ":" .. (line.when or "missing")
end

-- A missing line's state: checked out of a fight and alive, else what it showed before.
local function missingState(line, before)
  if not canCheck() then return before[WL.Key(line)] end
  return missingNow(line) and "missing" or nil
end

-- What a line shows now: "missing", "have" or nil; before is the last check's states by WL.Key.
local function stateOf(line, before)
  if not WL.Yours(line) then return nil end
  if line.when == "have" then return WL.Aura(line) and "have" or nil end
  return missingState(line, before)
end

-- Remembers the buffs on you (by spell id), for the list to pick from; no more than WL.SEEN_MOST.
local function noteSeen(seen)
  local count = 0
  for _ in pairs(seen) do count = count + 1 end
  for i = 1, ns.GetModule("InstancePrep").SCAN do
    local aura = A.Get("player", i, "HELPFUL")
    if not aura or count >= WL.SEEN_MOST then return end
    local id = ns.PlainNumber(aura.spellId)
    if id and not seen[id] then seen[id], count = true, count + 1 end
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

-- What a line says when it starts to show: "Battle Shout is missing", or the buff's name.
function WL.Words(line, state)
  if state == "missing" then return ns.Format(L["{name} is missing"], { name = WL.Name(line) }) end
  return WL.Name(line)
end

-- Tells you once that a line started to show: the notice list and chat (a missing line), then the sound or the speech.
local function tell(line, state)
  local words = WL.Words(line, state)
  local said = ns.Format(L["Watch list: {words}."], { words = words })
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

-- Paints a cell for a line: greyed with "!" while missing; while you have it, in colour with its time left.
local function paint(cell, line, state)
  cell.icon:SetTexture(WL.Icon(line))
  cell.icon:SetDesaturated(state == "missing")
  cell.mark:SetText(state == "missing" and "!" or "")
  local aura = state == "have" and WL.Aura(line)
  local started, length = aura and ns.PlainNumber(aura.expirationTime), aura and ns.PlainNumber(aura.duration)
  if started and length and length > 0 then cell.cooldown:SetCooldown(started - length, length) else cell.cooldown:Clear() end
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
  for i, s in ipairs(shown) do paint(cellAt(i), s.line, s.state) end
  place(#shown)
end

-- Each line's state now by WL.Key, with the lines that show added to shown; tells you of each that started to show.
local function checkLines(lines, before, shown)
  local now = {}
  for _, line in ipairs(lines) do
    local key, state = WL.Key(line), stateOf(line, before)
    now[key] = state
    if state then shown[#shown + 1] = { line = line, state = state } end
    if state and state ~= before[key] then tell(line, state) end
  end
  return now
end

-- Checks every line, tells you of each that started to show, and draws them; nothing while the client hides aura
-- values (the icons keep what they showed).
function WL.Refresh()
  if not WL.settings or ns.AurasSecret() then return end
  local store, shown = WL.Store(), {}
  WL.state = checkLines(store.lines, WL.state, shown)
  if not ns.InCombat() then noteSeen(store.seen) end
  draw(shown)
end

-- Checks again on the next frame, once however often asked (UNIT_AURA comes in bursts).
local function refreshSoon()
  ns.Soon("watch list", WL.Refresh)
end

-- Changing the list (the options page) -------------------------------------------------------------

-- The list changed: the page's card is built again and the icons checked again, without telling of a line already shown.
local function changed()
  if WL.settings then WL.Refresh() end
  O.RebuildPage("tools")
end

-- Adds a "missing" line for a spell, unless the list holds it already or is full.
function WL.Add(id)
  local lines = WL.Lines()
  if #lines >= WL.MOST then return end
  for _, line in ipairs(lines) do
    if line.ids and line.ids[1] == id and not line.starter then return end
  end
  lines[#lines + 1] = { ids = { id }, when = "missing" }
  changed()
end

-- Takes the i-th line off the list.
function WL.Remove(i)
  table.remove(WL.Lines(), i)
  changed()
end

-- Sets how the i-th line tells you ("missing" or "have").
function WL.SetWhen(i, when)
  WL.Lines()[i].when = when
  changed()
end

-- Puts your class's lines back (the list's button).
function WL.Restore()
  WL.PutBackStarters(WL.Store())
  changed()
end

-- Whether a spell is on the list already (any of a line's spells).
local function listed(id)
  for _, line in ipairs(WL.Lines()) do
    for _, other in ipairs(line.ids or {}) do if other == id then return true end end
  end
  return false
end

-- The buffs this character has had that are not on the list, as menu choices sorted by name: { id, name }.
function WL.Choices()
  local out = { { 0, L["Pick a buff you have had"] } }
  for id in pairs(WL.Store().seen) do
    local name = ns.SpellName(id)
    if name and not listed(id) then out[#out + 1] = { id, name } end
  end
  table.sort(out, function(a, b) return a[1] == 0 or (b[1] ~= 0 and a[2] < b[2]) end)
  return out
end

-- Options rows: the Combat tools page's Watch list card ---------------------------------------------

-- The card's list: one row per line, then the add row and the button that puts the class's lines back.
function WL.CardRows()
  local rows = {}
  for i, line in ipairs(WL.Lines()) do rows[#rows + 1] = { "watchline", WL.Name(line), index = i, line = line } end
  if #rows == 0 then rows[1] = { "text", L["Nothing on the list. Pick a buff you have had below."], "note", intro = true } end
  rows[#rows + 1] = { "watchadd" }
  rows[#rows + 1] = { "button", L["Put back your class's lines"], WL.Restore }
  return rows
end

-- One line: its icon and name, how it tells you (a weapon line only says when missing), and × to take it off.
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
  local right = r.remove
  if not row.line.weapon then
    r.when = W.Dropdown(r, WL.WHEN, function() return row.line.when end, function(v) WL.SetWhen(row.index, v) end)
    r.when:SetPoint("RIGHT", r.remove, "LEFT", -T.SPACE.gap, 0)
    right = r.when
  end
  r.label = W.Text(r, row[2])
  r.label:SetPoint("LEFT", r.icon, "RIGHT", T.SPACE.gap, 0)
  r.label:SetPoint("RIGHT", right, "LEFT", -T.SPACE.gap, 0)
  return r
end

-- The add row: a menu of the buffs this character has had; picking one adds it as a "missing" line.
local function addRow(parent, _, width)
  local r = CreateFrame("Frame", nil, parent)
  r:SetSize(width, T.ROW.height)
  r.pick = W.Dropdown(r, WL.Choices, function() return 0 end, function(id) if id ~= 0 then WL.Add(id) end end, width - 2 * T.SPACE.gap)
  r.pick:SetPoint("LEFT", T.SPACE.gap, 0)
  return r
end

O.AddRowKind("watchline", lineRow, T.ROW.height)
O.AddRowKind("watchadd", addRow, T.ROW.height)

-- Module entry point (Core/Modules.lua): the holder and its spot, then the events that change a line.
function WL.Enable(settings, scope)
  WL.settings, WL.state = settings, {}
  WL.holder = WL.holder or CreateFrame("Frame", "Vanguard_WatchList", UIParent)
  WL.holder:SetSize(4 * (WL.SIZE + WL.GAP), WL.SIZE)
  scope:Mover(WL.holder, "watchlist", L["Watch list"], WL.SPOT)
  WL.holder:Show()
  scope:OnUnit("UNIT_AURA", refreshSoon, "player")
  for _, event in ipairs(WL.EVENTS) do scope:On(event, refreshSoon) end
  scope:Every("watch list", WL.EVERY, WL.Refresh)
  refreshSoon()
end

-- Switched off: the next start checks afresh (the scope hides the holder and stops the events).
function WL.Disable()
  WL.settings, WL.state = nil, {}
end
