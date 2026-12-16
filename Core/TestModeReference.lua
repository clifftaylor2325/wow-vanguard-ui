-- Test mode's reference run: the game's own answers, kept so the test client can be checked against them. Vanguard's
-- tests run in a client written from docs and from guesses; this asks the game itself, once a build, while Test mode
-- is on: (1) what exists: every game call, event, widget method and script the code names, looked up and never
-- called; (2) how the read-only calls on a short list answer an awkward question (nothing, an empty slot, a number
-- past the end), each asked once, in a pcall; (3) what the game measures (Core/TestModeMeasures.lua). It reads and
-- never changes anything, runs only out of a fight and outside an instance, and keeps the kind of each answer
-- ("number", "nil", an error's words), never a name, a realm or a place. The record is
-- VanguardDB.testMode.reference; scripts/game-reference.mjs reads it from the saved file, and
-- scripts/tests/reference.test.mjs holds the test client to it.

local _, ns = ...
local L = ns.L
local TM = ns.TestMode

local R = {}
TM.Reference = R

-- Seconds after the world loads before a build's first run, the most returns of an answer kept, and the most
-- characters of an error's words.
R.DELAY, R.RETURNS_MAX, R.WORDS_MAX = 8, 4, 120

-- The awkward questions: { call, arguments... } each, every argument a plain number or text. Reads only.
R.EDGES = {
  { "C_Container.GetContainerNumSlots", 99 }, { "C_Container.GetContainerItemInfo", 0, 999 },
  { "C_Container.GetContainerItemInfo", 99, 1 }, { "C_Container.GetContainerItemLink", 0, 999 }, { "C_Container.GetBagName", 99 },
  { "C_Item.GetItemInfo", 0 }, { "C_Item.GetItemInfo", -1 }, { "C_Item.GetItemInfo", "" }, { "C_Item.GetItemInfoInstant", 0 },
  { "C_Item.GetItemIconByID", 0 }, { "C_Item.GetItemCount", 0 }, { "C_Item.GetItemQualityColor", 99 }, { "C_Item.GetItemSpell", 0 },
  { "GetInventoryItemLink", "player", 99 }, { "GetInventoryItemTexture", "player", 0 },
  { "C_Spell.GetSpellInfo", 0 }, { "C_Spell.GetSpellInfo", -1 }, { "C_Spell.GetSpellInfo", "" }, { "C_Spell.GetSpellName", 0 },
  { "C_Spell.GetSpellTexture", 0 }, { "C_Spell.GetSpellCooldown", 0 },
  { "UnitExists", "nosuchunit" }, { "UnitExists", "" }, { "UnitName", "nosuchunit" }, { "UnitHealth", "nosuchunit" },
  { "UnitHealthMax", "nosuchunit" }, { "UnitClass", "nosuchunit" }, { "UnitGUID", "nosuchunit" }, { "UnitLevel", "nosuchunit" },
  { "UnitIsUnit", "player", "nosuchunit" },
  { "C_UnitAuras.GetAuraDataByIndex", "player", 999 }, { "C_UnitAuras.GetAuraDataByIndex", "player", 0 },
  { "C_UnitAuras.GetAuraDataByIndex", "nosuchunit", 1 },
  { "C_Map.GetMapInfo", 0 }, { "C_Map.GetMapInfo", -1 }, { "C_Map.GetBestMapForUnit", "nosuchunit" },
  { "C_QuestLog.GetTitleForQuestID", 0 }, { "C_QuestLog.GetInfo", 999 }, { "C_QuestLog.IsQuestFlaggedCompleted", 0 },
  { "C_QuestLog.IsComplete", 0 },
  { "C_AddOns.IsAddOnLoaded", "Vanguard_NoSuchAddon" }, { "C_AddOns.GetAddOnMetadata", "Vanguard_NoSuchAddon", "Title" },
  { "C_CVar.GetCVar", "vanguardNoSuchCVar" }, { "GetActionInfo", 0 }, { "GetActionInfo", 999 },
  { "GetBindingKey", "VANGUARD_NO_SUCH_COMMAND" },
}

-- The awkward item locations: { call, bag, slot } each; "empty" stands for the backpack's first empty slot.
R.LOCATIONS = {
  { "C_Item.DoesItemExist", 0, "empty" }, { "C_Item.GetItemID", 0, "empty" }, { "C_Item.GetItemIcon", 0, "empty" },
  { "C_Item.GetStackCount", 0, "empty" }, { "C_Item.IsBound", 0, "empty" },
  { "C_Item.DoesItemExist", 0, 999 }, { "C_Item.GetItemID", 0, 999 }, { "C_Item.DoesItemExist", 99, 1 },
}

-- Names -------------------------------------------------------------------------------------------------

-- One of the generated lists (Core/ReferenceNames.lua), as a list of names.
function R.Names(group)
  local out = {}
  for name in tostring(ns.ReferenceNames[group] or ""):gmatch("%S+") do out[#out + 1] = name end
  return out
end

-- The function a name leads to ("C_Map.GetMapInfo", or a global's name) on this client, or nil. Looked up, not called.
local function find(name)
  local space, key = name:match("^(.-)%.?([%w_]+)$")
  local holder = space == "" and _G or _G[space]
  local fn = type(holder) == "table" and holder[key]
  return type(fn) == "function" and fn or nil
end

-- The names of a list that a test passes, as one text.
local function sift(list, test)
  local out = {}
  for _, name in ipairs(list) do
    if test(name) == true then out[#out + 1] = name end
  end
  return table.concat(out, " ")
end

-- A list in two texts: the names a test passes, then the ones it fails.
local function split(list, test)
  return sift(list, test), sift(list, function(name) return test(name) ~= true end)
end

-- What exists ------------------------------------------------------------------------------------------------

-- The calls looked up: the ones this client has, and the ones it lacks.
local function callsRecord()
  local has, lacks = split(R.Names("calls"), function(name) return find(name) ~= nil end)
  return { has = has, lacks = lacks }
end

-- Whether the client calls an event name valid, asked in a pcall.
local function validEvent(valid, name)
  local ok, answer = pcall(valid, name)
  return ok and ns.IsTrue(answer)
end

-- The events asked about: the ones this client calls valid and the ones it does not; all `unknown` where it
-- cannot say.
local function eventsRecord()
  local list, valid = R.Names("events"), find("C_EventUtils.IsEventValid")
  if not valid then return { unknown = table.concat(list, " ") } end
  local good, bad = split(list, function(name) return validEvent(valid, name) end)
  return { valid = good, invalid = bad }
end

-- The hidden frame every scratch widget hangs on, so nothing of the run is on screen or takes a key.
local function holder()
  if not R.holder then
    R.holder = CreateFrame("Frame", nil, UIParent)
    R.holder:Hide()
  end
  return R.holder
end

-- A scratch texture on a frame.
local function makeTexture(parent) return parent:CreateTexture() end
-- A scratch font string on a frame.
local function makeFontString(parent) return parent:CreateFontString(nil, "OVERLAY", "GameFontNormal") end
-- The game's own minimap, which is only looked at.
local function theMinimap() return _G.Minimap end
-- One of the game's own font objects, which is only looked at.
local function aFont() return _G.GameFontNormal end

-- The widget kinds that are not made with CreateFrame: a part of a frame, or an object the game already has.
local MAKERS = { Texture = makeTexture, FontString = makeFontString, Minimap = theMinimap, Font = aFont }

-- A new scratch widget of a kind on the hidden frame; an edit box is told not to take the keyboard.
local function make(kind)
  local maker = MAKERS[kind]
  local widget = maker and maker(holder()) or (not maker and CreateFrame(kind, nil, holder()))
  if kind == "EditBox" then widget:SetAutoFocus(false) end
  return widget or nil
end

-- The scratch widget of a kind, made once in a pcall: nil where this client cannot make one.
function R.Widget(kind)
  R.widgets = R.widgets or {}
  if R.widgets[kind] == nil then
    local ok, widget = pcall(make, kind)
    if not ok then widget = nil end
    R.widgets[kind] = widget or false
  end
  return R.widgets[kind] or nil
end

-- Whether a widget takes a script, asked in a pcall (a font object has no HasScript to ask).
local function takesScript(widget, name)
  local ok, answer = pcall(widget.HasScript, widget, name)
  return ok and ns.IsTrue(answer)
end

-- For each widget kind, the listed methods it has and the listed scripts it takes, each as one text; "none" for a
-- kind this client cannot make. The record keeps the two lists asked beside them (methodNames, scriptNames), so a
-- later reader knows what a kind was asked and lacks.
local function widgetsRecord()
  local methods, scripts = {}, {}
  local methodNames, scriptNames = R.Names("methods"), R.Names("scripts")
  for _, kind in ipairs(R.Names("kinds")) do
    local widget = R.Widget(kind)
    methods[kind] = widget and sift(methodNames, function(name) return type(widget[name]) == "function" end) or "none"
    scripts[kind] = widget and sift(scriptNames, function(name) return takesScript(widget, name) end) or "none"
  end
  return methods, scripts
end

-- Answers -------------------------------------------------------------------------------------------------

-- One value of an answer as a word that says what kind of thing it is, never what it holds.
local function word(v)
  if ns.IsSecret(v) then return "hidden" end
  local kind = type(v)
  if kind == "boolean" or kind == "nil" then return tostring(v) end
  if kind == "number" then return v == 0 and "0" or "number" end
  if kind == "string" then return v == "" and "''" or "string" end
  return kind == "table" and next(v) == nil and "{}" or kind
end

-- An error's words on one line, cut short.
local function errorWords(err)
  if ns.IsSecret(err) or type(err) ~= "string" then return "?" end
  return (err:gsub("%s+", " ")):sub(1, R.WORDS_MAX)
end
R.ErrorWords = errorWords

-- A pcall's answer as text: "error: <the client's words>", "nothing", or the kind of each of its first returns.
local function answerText(ok, ...)
  if not ok then return "error: " .. errorWords((...)) end
  local n, out = select("#", ...), {}
  for i = 1, math.min(n, R.RETURNS_MAX) do out[i] = word((select(i, ...))) end
  return n == 0 and "nothing" or table.concat(out, ", ")
end

-- Asks one call once, in a pcall: its answer as text, or "missing" on a client without it.
local function ask(name, ...)
  local fn = find(name)
  if not fn then return "missing" end
  return answerText(pcall(fn, ...))
end

-- An argument as a question shows it: text in quotes, a number as it is.
local function shown(arg)
  return type(arg) == "string" and ('"' .. arg .. '"') or tostring(arg)
end

-- A question's label: "C_Item.GetItemInfo(0)".
local function label(edge)
  local args = {}
  for i = 2, #edge do args[#args + 1] = shown(edge[i]) end
  return edge[1] .. "(" .. table.concat(args, ", ") .. ")"
end

-- Whether a backpack slot holds nothing, asked in a pcall.
local function slotEmpty(info, slot)
  local ok, item = pcall(info, 0, slot)
  return ok and type(item) ~= "table"
end

-- The backpack's first empty slot, or nil when it is full or the client cannot say.
local function emptySlot()
  local slots, info = find("C_Container.GetContainerNumSlots"), find("C_Container.GetContainerItemInfo")
  if not (slots and info) then return nil end
  local ok, count = pcall(slots, 0)
  for slot = 1, ok and ns.PlainNumber(count) or 0 do
    if slotEmpty(info, slot) then return slot end
  end
end

-- An item location question's answer: asked at the bag and slot, "empty" being the backpack's first empty slot.
local function askLocation(edge, empty)
  local slot = edge[3] == "empty" and empty or edge[3]
  if type(slot) ~= "number" then return "no empty slot" end
  local ok, location = pcall(function() return ItemLocation:CreateFromBagAndSlot(edge[2], slot) end)
  if not ok then return "missing" end
  return ask(edge[1], location)
end

-- Every answer by its question: the awkward ones, the item locations, and each listed read asked with nothing.
local function answersRecord()
  local out, empty = {}, emptySlot()
  for _, edge in ipairs(R.EDGES) do out[label(edge)] = ask(unpack(edge)) end
  for _, edge in ipairs(R.LOCATIONS) do out[edge[1] .. "(bag " .. edge[2] .. ", slot " .. edge[3] .. ")"] = askLocation(edge, empty) end
  for _, name in ipairs(R.Names("asks")) do out[name .. "()"] = ask(name) end
  return out
end

-- The run ------------------------------------------------------------------------------------------------

-- The client as the record names it: its build, and which game.
local function clientText()
  return ns.BugLog.ClientText() .. " " .. (ns.IsForever() and "WoW Forever" or "Retail")
end

-- How many answers a record holds.
local function countOf(t)
  local n = 0
  for _ in pairs(t) do n = n + 1 end
  return n
end

-- The whole record of one run.
local function record()
  local out = { version = ns.AddonVersion(), client = clientText(), made = ns.BugLog.Stamp(), calls = callsRecord(), events = eventsRecord() }
  out.methodNames, out.scriptNames = ns.ReferenceNames.methods, ns.ReferenceNames.scripts
  out.methods, out.scripts = widgetsRecord()
  out.answers = answersRecord()
  out.measures = R.Measures()
  out.looked = #R.Names("calls") + #R.Names("events") + #R.Names("kinds") * (#R.Names("methods") + #R.Names("scripts"))
  out.asked = countOf(out.answers)
  return out
end

-- Why the run cannot be made now, as the words to tell the player, or nil when it can: a fight, or an instance
-- (the client hides values in both, so the answers would not be the plain ones).
function R.Refused()
  if ns.InCombat() then return L["Not in a fight: try again after it."] end
  if ns.Where() ~= "none" then return L["Not inside an instance: try again outside."] end
  return nil
end

-- Makes the run and keeps its record (docs/SMOKE-TEST.md 33.1296), replacing the last one: the record, or nil when
-- Test mode is off or the run is refused.
function R.Run()
  local store = TM.Active()
  if not store or R.Refused() then return nil end
  store.reference = record()
  ns.Witness("33.1296", store.reference.asked > 0)
  TM.PageChanged()
  return store.reference
end

-- Whether a store keeps this build's run already: this addon version on this client build.
local function kept(store)
  local ref = store.reference
  return type(ref) == "table" and ref.version == ns.AddonVersion() and ref.client == clientText()
end

-- A little after the world loads with Test mode on: the run of a build that has none yet, once any fight is over.
local function onWorld()
  local store = TM.Active()
  if not store or kept(store) then return end
  C_Timer.After(R.DELAY, ns.Guard("timer reference run", function() ns.OutOfCombat(R.Run, "reference run") end))
end

ns.On("PLAYER_ENTERING_WORLD", onWorld)

-- The tab -------------------------------------------------------------------------------------------------

-- The tab's line about the run: when this build's was made and how much it asked, or that it has none yet.
function R.Text()
  local store = TM.Store()
  if not kept(store) then return L["Reference check: not made on this version yet. It runs by itself after a login outside an instance."] end
  local ref = store.reference
  return ns.Format(L["Reference check {at}: {looked} names looked up, {asked} questions asked."], { at = ref.made, looked = ref.looked, asked = ref.asked })
end

-- The Run the reference check button: the run now, and a chat line saying it is kept or why it was not made.
function R.RunNow()
  local refused = R.Refused()
  if refused then return ns.Chat(refused) end
  R.Run()
  ns.Options.RebuildPage(TM.PAGE)
  ns.Options.ShowTab(L["Test mode"])
  ns.Chat(L["Reference check kept. The game writes it to the saved file when you log out or /reload."])
end
