-- The in-game probe batch behind `/vg probe`: one run, out of combat, that asks the client the
-- questions the research left open and writes the answers to a copy box and to SavedVariables
-- (VanguardDB.probe), so one paste settles them. It changes nothing: no setting, no frame the
-- player sees, no state of the game (a state driver on one hidden frame is made and removed).
--
-- Rules: a name is read through _G, never called when absent, and called once, in a pcall. A
-- secret prints "hidden" (this file's own rows add the type the client gives it) and is never
-- compared, formatted or concatenated. `/vg probe fight` takes the same secrecy and restriction
-- reads once in the next fight; the lines are printed after it, not during. `/vg probe` typed in
-- a fight takes only the party, mark and boss reads and keeps them for `/vg probe last`.
--
-- Every diagnostic probe lives in this file: `/vg probe`, the levelling guide's reads behind
-- `/vg guide probe` (ns.GuideData, which later guide phases read the client through) and the
-- Legacy system's window and globals behind `/vg probe legacy`. QUEST_ACCEPTED and
-- QUEST_TURNED_IN record only the types of their first arguments, never the values.

local ADDON, ns = ...
local L = ns.L

local P = {}
ns.Probe = P

-- The levelling guide's reads -------------------------------------------------------------------

local GD = {}
ns.GuideData = GD

-- The reads probed, and what each is called with: "quest" is the first quest in the log, "map" the
-- map the player is on, "player" the unit. `/vg probe` also asks with "selected" (the quest picked in
-- the log) and "done" (a quest this character has turned in).
GD.PROBES = {
  { "C_QuestLog.GetDistanceSqToQuest", "quest" },
  { "C_QuestLog.IsQuestFlaggedCompleted", "quest" },
  { "C_QuestLog.GetQuestDifficultyLevel", "quest" },
  { "C_QuestLog.GetMaxNumQuestsCanAccept" },
  { "C_QuestLog.GetTitleForQuestID", "quest" },
  { "C_QuestLog.GetQuestsOnMap", "map" },
  { "C_QuestLog.GetNextWaypoint", "quest" },
  { "C_QuestLog.GetNextWaypointForMap", "quest", "map" },
  { "C_Navigation.GetNextWaypointForMap", "map" },
  { "C_SuperTrack.GetNextWaypointForMap", "map" },
  { "C_Map.GetMapWorldSize", "map" },
  { "C_Minimap.GetViewRadius" },
  { "C_Map.GetMapLevels", "map" },
  { "C_Map.GetPlayerMapPosition", "map", "player" },
  { "C_Map.GetBestMapForUnit", "player" },
  { "C_TaxiMap.GetAllTaxiNodes", "map" },
  { "C_TaxiMap.GetTaxiNodesForMap", "map" },
  { "UnitOnTaxi", "player" },
  { "UnitIsDeadOrGhost", "player" },
  { "C_TooltipInfo.GetUnit", "target" },
  { "UnitLevel", "player" },
  { "GetPlayerFacing" },
  { "UnitPosition", "player" },
  { "IsInInstance" },
}

-- The events whose first arguments are recorded as they happen.
GD.EVENTS = { "QUEST_ACCEPTED", "QUEST_TURNED_IN" }

-- The type words recorded per event this session: { "number", "number" } for its first two arguments.
GD.seen = {}

-- The read named "A.b" or "b" if this client has it as a function, else nil.
function GD.Find(name)
  local space, key = name:match("^(.-)%.?([%w_]+)$")
  local holder = space == "" and _G or _G[space]
  local fn = type(holder) == "table" and holder[key]
  return type(fn) == "function" and fn or nil
end

-- The ids of the first quests in the log (headers skipped), up to limit.
function GD.LogQuests(limit)
  local get, ids = GD.Find("C_QuestLog.GetInfo"), {}
  local n = GD.Find("C_QuestLog.GetNumQuestLogEntries")
  for i = 1, n and ns.PlainNumber((n())) or 0 do
    local info = get and get(i)
    local id = type(info) == "table" and not (ns.IsSecret(info.isHeader) or info.isHeader) and ns.PlainNumber(info.questID)
    if id then ids[#ids + 1] = id end
    if #ids >= limit then break end
  end
  return ids
end

do
  -- The first quest in the log (its id), or nil.
  local function firstQuest()
    return GD.LogQuests(1)[1]
  end

  -- The quest selected in the quest log, or nil when none is (the client gives 0).
  local function selectedQuest()
    local get = GD.Find("C_QuestLog.GetSelectedQuest")
    local id = get and ns.PlainNumber(get())
    return id and id > 0 and id or nil
  end

  -- A quest this character has turned in: the first plain id the client lists, or nil.
  local function doneQuest()
    local get = GD.Find("C_QuestLog.GetAllCompletedQuestIDs")
    local ids = get and get()
    return type(ids) == "table" and ns.PlainNumber(ids[1]) or nil
  end

  -- The map the player is on, if the client gives a plain one.
  local function currentMap()
    local get = GD.Find("C_Map.GetBestMapForUnit")
    return get and ns.PlainNumber(get("player"))
  end

  -- "target" when you have one the client plainly says exists, else nil.
  local function currentTarget()
    local exists = GD.Find("UnitExists")
    local has = exists and exists("target")
    if not ns.IsSecret(has) and has == true then return "target" end
  end

  -- What each argument word stands for.
  GD.ARGS = {
    quest = firstQuest, selected = selectedQuest, done = doneQuest, map = currentMap,
    player = function() return "player" end, target = currentTarget,
  }
end

do
  -- The arguments a probe wants, or nil and the word that could not be had.
  local function argsFor(words)
    local args = {}
    for i, word in ipairs(words) do
      args[i] = GD.ARGS[word]()
      if args[i] == nil then return nil, word end
    end
    return args
  end

  -- A map position's x and y, as "plain" or "hidden".
  local function positionNote(v)
    local ok, x, y = pcall(v.GetXY, v)
    return "position " .. (ok and ns.PlainNumber(x) and ns.PlainNumber(y) and "plain" or "hidden")
  end

  -- What a value is, as chat text: plain numbers and flags in full, a secret as "hidden", anything
  -- else by its kind (a table by its length or as a position).
  function GD.Describe(v)
    if ns.IsSecret(v) then return "hidden" end
    local kind = type(v)
    if kind == "number" or kind == "boolean" then return kind .. " " .. tostring(v) end
    if kind ~= "table" then return kind end
    if type(v.GetXY) == "function" then return positionNote(v) end
    if type(v.lines) == "table" then return "tooltip data, " .. #v.lines .. " lines" end
    return "table of " .. #v
  end

  -- One probe's line: the name, then missing, not called (and why), the error, or the first return.
  function GD.Line(probe)
    local fn = GD.Find(probe[1])
    if not fn then return probe[1] .. ": missing" end
    local args, word = argsFor({ unpack(probe, 2) })
    if not args then return probe[1] .. ": present, not called (no " .. word .. ")" end
    local ok, value = pcall(fn, unpack(args))
    if not ok then return probe[1] .. ": present, error " .. (type(value) == "string" and value:sub(1, 80) or "?") end
    return probe[1] .. ": present, " .. GD.Describe(value)
  end
end

do
  -- The type word of one event argument: a secret is named so, and the type() the client gives it.
  local function typeWord(v)
    if ns.IsSecret(v) then return "secret (type " .. type(v) .. ")" end
    return type(v)
  end

  -- Records the argument types of a quest event.
  local function record(event, first, second)
    GD.seen[event] = { typeWord(first), typeWord(second) }
  end

  -- Listens for the quest events; only their argument types are kept.
  function GD.Listen()
    for _, event in ipairs(GD.EVENTS) do ns.On(event, record) end
  end

  -- The line for one recorded event.
  local function eventLine(event)
    local seen = GD.seen[event]
    if not seen then return event .. ": not seen this session" end
    return event .. ": first arguments " .. seen[1] .. ", " .. seen[2]
  end

  -- /vg guide probe: prints a line per read and per event.
  function GD.Probe()
    ns.Chat(ns.Format(L["Guide probe (chat only, nothing is changed); in combat: {combat}"], { combat = tostring(ns.InCombat()) }))
    for _, probe in ipairs(GD.PROBES) do ns.Chat("  " .. GD.Line(probe)) end
    for _, event in ipairs(GD.EVENTS) do ns.Chat("  " .. eventLine(event)) end
  end
end

-- /vg guide <what>: only "probe" so far.
function GD.Command(rest)
  if (rest or ""):lower():match("^%s*(%S*)") == "probe" then return GD.Probe() end
  ns.Chat(L["Usage: /vg guide probe  (what this client returns for the reads the levelling guide would use)"])
end

GD.Listen()

-- The Legacy system's window and globals (Forever) ---------------------------------------------

-- The most globals the Legacy probe lists and the most keys it shows of a frame; the window's
-- pages it looks into, by key, and the perk panel's key on the tree page.
P.LEGACY = { maxGlobals = 20, maxKeys = 12, pages = { "TreePage", "ChallengesPage", "RewardTrackPage" }, panel = "LegacyTreeTraitPanel" }

do
  -- A value as a short word: its type, or the number or text itself.
  local function shown(value)
    if ns.IsSecret(value) then return "hidden" end
    if type(value) == "number" or type(value) == "string" or type(value) == "boolean" then return tostring(value) end
    return type(value)
  end

  -- A table's string keys, sorted, the first maxKeys of them, as one text.
  local function keysOf(t)
    local keys = {}
    for key in pairs(t) do if type(key) == "string" then keys[#keys + 1] = key end end
    table.sort(keys)
    return #keys .. " keys" .. (#keys > 0 and ": " .. table.concat(keys, ", ", 1, math.min(#keys, P.LEGACY.maxKeys)) or "")
  end

  -- Globals with Legacy in their name, sorted, the first maxGlobals of them, and how many there are.
  function P.LegacyGlobals()
    local found = {}
    for key, value in pairs(_G) do
      if type(key) == "string" and key:find("Legacy") then found[#found + 1] = key .. " (" .. shown(value) .. ")" end
    end
    table.sort(found)
    return { unpack(found, 1, P.LEGACY.maxGlobals) }, #found
  end

  -- How many nodes the game lists for a tree id (asked under pcall), or nil.
  local function nodeCount(tree)
    local traits = _G.C_Traits
    if type(traits) ~= "table" or type(traits.GetTreeNodes) ~= "function" or type(tree) ~= "number" then return nil end
    local ok, nodes = pcall(traits.GetTreeNodes, tree)
    return ok and type(nodes) == "table" and #nodes or nil
  end

  -- The perk panel's ids and its node count, as one text.
  local function panelLine(panel)
    return string.format("perk panel: configID %s, treeID %s, nodes %s", shown(panel.configID), shown(panel.treeID), shown(nodeCount(panel.treeID) or "unknown"))
  end

  -- Lines for one page of the window: whether it is there and its keys.
  local function pageLine(window, key)
    local page = window[key]
    if type(page) ~= "table" then return key .. ": missing" end
    return key .. ": " .. keysOf(page)
  end

  -- The lines about the window once it is loaded: each page, then the perk panel.
  local function windowLines(window)
    local out = {}
    for _, key in ipairs(P.LEGACY.pages) do out[#out + 1] = pageLine(window, key) end
    local panel = type(window.TreePage) == "table" and window.TreePage[P.LEGACY.panel]
    out[#out + 1] = type(panel) == "table" and panelLine(panel) or "perk panel: not found on TreePage"
    return out
  end

  -- The Legacy probe's lines: the window and its pages when loaded, then the globals.
  function P.LegacyLines()
    local window = _G.LegacySystemFrame
    local loaded = type(window) == "table"
    local out = { "Legacy probe: LegacySystemFrame is " .. (loaded and "loaded" or "not loaded (open the Legacy window once, then run this again)") }
    for _, line in ipairs(loaded and windowLines(window) or {}) do out[#out + 1] = line end
    local names, total = P.LegacyGlobals()
    out[#out + 1] = string.format("globals with Legacy in the name (%d): %s", total, table.concat(names, ", "))
    return out
  end
end

-- /vg probe legacy: the lines, out of combat.
function P.Legacy()
  if ns.InCombat() then return ns.Chat(L["Not in a fight: try again after it."]) end
  for _, line in ipairs(P.LegacyLines()) do ns.Chat(line) end
end

-- `/vg probe` ------------------------------------------------------------------------------------

-- The spell the spell predicates are asked about; the answer is about the spell kind, not this one.
P.SPELL = 1459

-- The C_Secrets predicates and what each is asked about: units, a spell, a slot or a plain 1.
P.SECRETS = {
  { "CanCompareUnitTokens", "player", "target" }, { "GetPowerTypeSecrecy", 0 },
  { "GetSpellAuraSecrecy", P.SPELL }, { "GetSpellCastSecrecy", P.SPELL },
  { "GetSpellCooldownSecrecy", P.SPELL }, { "HasSecretRestrictions" },
  { "ShouldActionCooldownBeSecret", 1 }, { "ShouldAurasBeSecret" }, { "ShouldCooldownsBeSecret" },
  { "ShouldSpellAuraBeSecret", P.SPELL }, { "ShouldSpellBookItemCooldownBeSecret", 1, 0 },
  { "ShouldSpellCooldownBeSecret", P.SPELL }, { "ShouldTotemSlotBeSecret", 1 },
  { "ShouldTotemSpellBeSecret", P.SPELL }, { "ShouldUnitAuraIndexBeSecret", "player", 1 },
  { "ShouldUnitAuraInstanceBeSecret", "player", 1 }, { "ShouldUnitAuraSlotBeSecret", "player", 1 },
  { "ShouldUnitComparisonBeSecret", "player", "target" }, { "ShouldUnitHealthMaxBeSecret", "player" },
  { "ShouldUnitIdentityBeSecret", "player" }, { "ShouldUnitPowerBeSecret", "player" },
  { "ShouldUnitPowerMaxBeSecret", "player" }, { "ShouldUnitSpellCastBeSecret", "player", P.SPELL },
  { "ShouldUnitSpellCastingBeSecret", "player" }, { "ShouldUnitStatsBeSecret", "player" },
  { "ShouldUnitThreatStateBeSecret", "player", "target" },
  { "ShouldUnitThreatValuesBeSecret", "player", "target" },
}

-- Reads called as they are: { section, label, name, arguments... }. The group listing and the
-- rest of the interface come first; "have" names are only looked for, never called.
P.CALLS = {
  group = {
    { "C_LFGInfo.CanPlayerUseLFD" }, { "C_LFGInfo.CanPlayerUseLFR" },
    { "C_LFGInfo.CanPlayerUseGroupFinder" }, { "C_LFGInfo.CanPlayerUsePremadeGroup" },
    { "C_LFGInfo.IsGroupFinderEnabled" }, { "C_LFGInfo.IsLFDEnabled" }, { "C_LFGInfo.IsLFREnabled" },
    { "C_PartyInfo.IsRaidListEnabled" }, { "C_PartyInfo.IsRaidListSupported" },
    { "C_LFGList.GetAvailableCategories" }, { "C_LFGList.HasActiveEntryInfo" },
    { "C_LFGList.GetSearchResults" },
  },
  navigation = {
    { "C_Navigation.GetDistance" }, { "C_Navigation.GetTargetState" },
    { "C_Navigation.HasValidScreenPosition" }, { "C_Navigation.WasClampedToScreen" },
    { "C_Navigation.GetFrame" },
    { "C_SuperTrack.GetSuperTrackedQuestID" }, { "C_SuperTrack.IsSuperTrackingAnything" },
  },
  rules = {
    { "C_GameRules.IsHardcoreActive" }, { "C_GameRules.IsStandard" },
    { "C_GameRules.IsSelfFoundAllowed" }, { "C_GameRules.GetActiveGameMode" },
    { "C_GameRules.GetForeverExperiencePreset" },
    { "C_Seasons.HasActiveSeason" }, { "C_Seasons.GetActiveSeason" },
  },
  -- The CVar Safer colours follows (Core/Theme.lua); a wrong name here means the follow switch does nothing.
  access = { { "GetCVar", "colorblindMode" }, { "GetCVar", "colorblindSimulator" } },
  -- A party member's and a raid unit's health (hidden or plain; raid2 matters in a battleground), the
  -- target's raid mark and whether a boss unit exists after a pull. Run out of combat and in a fight.
  party = {
    { "IsInInstance" }, { "UnitExists", "party1" }, { "UnitHealth", "party1" },
    { "UnitHealthMissing", "party1" }, { "UnitHealth", "raid2" }, { "GetRaidTargetIndex", "target" },
    { "UnitExists", "boss1" },
  },
  -- The defaults a new character starts with: cooldown numbers on buttons and the clock's two switches.
  gates = {
    { "GetCVar", "countdownForCooldowns" }, { "GetCVarDefault", "countdownForCooldowns" },
    { "GetCVarDefault", "timeMgrUseLocalTime" }, { "GetCVarDefault", "timeMgrUseMilitaryTime" },
  },
  undocumented = {
    { "C_LootHistory.GetNumItems" }, { "C_LootHistory.GetItem", 1 },
    { "C_LootHistory.GetPlayerInfo", 1, 1 }, { "C_LootHistory.GetAllEncounterInfos" },
    { "C_LootHistory.GetLootHistoryTime" },
    { "C_TradeSkillUI.GetAllRecipeIDs" }, { "C_TradeSkillUI.GetRecipeCooldown", 1 },
    { "C_DamageMeter.IsDamageMeterAvailable" },
  },
}

-- Names only looked for, per section. A function Blizzard's API docs mark HasRestrictions is only ever
-- looked for: called from addon code it is blocked and the game shows its "reserved for the Blizzard UI"
-- message (GetNearestPartyMemberToken did that on the beta, 2026-10-19).
P.HAVE = {
  navigation = { "C_Navigation.GetNearestPartyMemberToken" },
  group = { "C_LFGList.Search", "C_LFGList.GetSearchResultInfo", "C_LFGList.GetAvailableActivities", "C_LFGList.CreateListing" },
  undocumented = { "SetItemSearch", "C_Container.SetItemSearch", "ContainerFrameCombinedBags.UpdateSearchResults", "C_Item.GetDetailedItemLevelInfo", "C_SuperTrack.GetNextWaypointForMap", "C_Navigation.GetNextWaypointForMap" },
}

-- The widget methods looked for: { kind of widget, method }.
P.METHODS = {
  { "Cooldown", "SetCountdownFormatter" }, { "Frame", "SetOnUpdateMode" }, { "FontString", "SetTextToFit" },
  { "Texture", "IsObjectLoaded" }, { "Texture", "SetTextureSliceMargins" }, { "Texture", "SetTextureSliceMode" },
  { "Texture", "SetSVG" }, { "Texture", "SetSpriteSheetCell" },
}

-- The Forever-only calls Vanguard makes: absent from retail 12.1.5 in the two clients' API docs
-- (Forever 1.60.1.70755 against retail 12.1.5.70783). Only looked for, never called.
P.FOREVER_ONLY = {
  "C_GameRules.GetForeverExperiencePreset", "C_GameRules.IsHardcoreActive", "C_GameRules.IsSelfFoundAllowed",
  "C_SwingTimer.EnableRangeCheck", "C_SwingTimer.IsTargetWithinSwingRange", "C_PetInfo.GetPetHappiness",
  "C_StableInfo.GetNextStableSlotCost", "C_Trainer.GetTrainerType", "C_SkillInfo.GetSkillLineInfoByID",
  "C_Item.GetWeaponEnchantInfo", "C_PaperDollInfo.AmmoNeeded", "C_PartyInfo.IsRaidListEnabled",
  "C_PartyInfo.IsRaidListSupported", "C_QuestLog.GetQuestTimers",
}

-- The WOW_PROJECT_<name> constants WOW_PROJECT_ID can equal.
P.PROJECTS = { "MAINLINE", "CAMELOT", "CLASSIC", "BURNING_CRUSADE_CLASSIC", "WRATH_CLASSIC", "CATACLYSM_CLASSIC", "MISTS_CLASSIC" }

-- The game's class resource bars (retail builds them; Forever's player frame excludes them) and the
-- encounter timeline's frame, looked for as globals.
P.CLASS_BARS = {
  "RuneFrame", "PaladinPowerBarFrame", "WarlockPowerFrame", "MonkHarmonyBarFrame", "MageArcaneChargesFrame",
  "EssencePlayerFrame", "MonkStaggerBar", "InsanityBarFrame", "DevourerFuryBarFrame", "DemonHunterSoulFragmentsBar",
  "RogueComboPointBarFrame", "DruidComboPointBarFrame",
}
P.TIMELINE_ADDON, P.TIMELINE_FRAME = "Blizzard_EncounterTimeline", "EncounterTimeline"

-- Text -------------------------------------------------------------------------------------

-- The wall clock in seconds, or 0 on a client without it.
local function now()
  return type(time) == "function" and ns.PlainNumber(time()) or 0
end

-- A short error text.
local function errText(v)
  return type(v) == "string" and (v:gsub("%s*\n%s*", " | ")):sub(1, 100) or "?"
end

-- A value as report text: a secret as "hidden" with the type the client gives it, a string quoted,
-- the rest as the guide probe says.
local function describe(v)
  if ns.IsSecret(v) then return "hidden (" .. type(v) .. ")" end
  if type(v) == "string" then return "'" .. v:sub(1, 60) .. "'" end
  return ns.GuideData.Describe(v)
end

-- Up to five returns as text, or "returned nothing".
local function describeAll(...)
  local n, out = select("#", ...), {}
  for i = 1, math.min(n, 5) do out[i] = describe((select(i, ...))) end
  return n == 0 and "returned nothing" or table.concat(out, ", ")
end

-- "label: present, <returns>" or the error, from a pcall's answer.
local function answer(label, ok, ...)
  if not ok then return label .. ": present, error " .. errText((...)) end
  return label .. ": present, " .. describeAll(...)
end

-- A call's label: its name and the arguments it was given.
local function labelOf(name, args)
  local shown = {}
  for i, a in ipairs(args) do shown[i] = tostring(a) end
  return name .. (#shown > 0 and ("(" .. table.concat(shown, ",") .. ")") or "")
end

-- For the other probe files (Modules/Probe*.lua): a call's label and a short error text.
P.Label, P.ErrText = labelOf, errText

-- One line for a read: missing, an error, or what it returned. Called once, in a pcall.
function P.Row(name, ...)
  local fn = ns.GuideData.Find(name)
  local label = labelOf(name, { ... })
  if not fn then return label .. ": missing" end
  return answer(label, pcall(fn, ...))
end

-- One line saying whether a name exists, without calling it.
function P.Has(name)
  return name .. ": " .. (ns.GuideData.Find(name) and "present (not called)" or "missing")
end

-- The lines for the calls and the looked-for names of one section.
local function sectionRows(key)
  local out = {}
  for _, call in ipairs(P.CALLS[key] or {}) do out[#out + 1] = P.Row(unpack(call)) end
  for _, name in ipairs(P.HAVE[key] or {}) do out[#out + 1] = P.Has(name) end
  return out
end

-- Enum entries { key, value } in order: numbers first by value, other values by their text, ties by key.
local function enumBefore(a, b)
  local aNumber, bNumber = type(a[2]) == "number", type(b[2]) == "number"
  if aNumber ~= bNumber then return aNumber end
  if a[2] ~= b[2] and aNumber then return a[2] < b[2] end
  local aText, bText = tostring(a[2]), tostring(b[2])
  if aText ~= bText then return aText < bText end
  return tostring(a[1]) < tostring(b[1])
end

-- The keys of a global enum table, as "Name=value" sorted by value, or nil when the client lacks it.
local function enumText(name)
  local enum = type(_G.Enum) == "table" and _G.Enum[name]
  if type(enum) ~= "table" then return nil end
  local list = {}
  for key, value in pairs(enum) do list[#list + 1] = { key, value } end
  table.sort(list, enumBefore)
  for i, pair in ipairs(list) do list[i] = pair[1] .. "=" .. tostring(pair[2]) end
  return table.concat(list, ", ")
end

-- "Enum.Name: a=0, b=1" or "Enum.Name: missing".
local function enumLine(name)
  return "Enum." .. name .. ": " .. (enumText(name) or "missing")
end

-- Sections ---------------------------------------------------------------------------------

-- The header: the build and the client.
local function clientLines()
  local version, build, date, iface = GetBuildInfo()
  return {
    string.format("version %s, build %s (%s), interface %s, WOW_PROJECT_ID %s", tostring(version), tostring(build), tostring(date), tostring(iface), tostring(_G.WOW_PROJECT_ID)),
    ns.Client.Line(),
  }
end

-- The name of a WOW_PROJECT_ID value ("CAMELOT"), or "unknown".
local function projectName(id)
  for _, name in ipairs(P.PROJECTS) do
    if _G["WOW_PROJECT_" .. name] == id then return name end
  end
  return "unknown"
end

-- The project, interface and build the client reports, and what ns.IsForever makes of them.
local function gameLine()
  local _, build, _, iface = GetBuildInfo()
  local id = _G.WOW_PROJECT_ID
  return string.format("game: WOW_PROJECT_ID %s (%s), interface %s, build %s, ns.IsForever %s", tostring(id), projectName(id), tostring(iface), tostring(build), tostring(ns.IsForever()))
end

-- How many of the Forever-only calls the client has, then each one (looked for, never called).
local function foreverCallLines()
  local out, found = {}, 0
  for _, name in ipairs(P.FOREVER_ONLY) do
    local line = P.Has(name)
    found = found + (line:find("present", 1, true) and 1 or 0)
    out[#out + 1] = line
  end
  table.insert(out, 1, string.format("Forever-only calls found: %d of %d (a retail client finds none)", found, #P.FOREVER_ONLY))
  return out
end

-- How many functions C_Secrets holds, against the predicates the probe asks about.
local function secretCountLine()
  local count = 0
  for _, value in pairs(type(_G.C_Secrets) == "table" and _G.C_Secrets or {}) do
    count = count + (type(value) == "function" and 1 or 0)
  end
  return string.format("C_Secrets functions: %d (the API docs list %d on both clients)", count, #P.SECRETS)
end

-- A game frame by its global: missing, or present with whether it is forbidden, else shown or hidden.
local function frameLine(name)
  local frame = _G[name]
  if type(frame) ~= "table" then return name .. ": missing" end
  local ok, forbidden = pcall(frame.IsForbidden, frame)
  if ok and forbidden then return name .. ": present, forbidden" end
  local read, shown = pcall(frame.IsShown, frame)
  return name .. ": present, " .. (read and (shown and "shown" or "hidden") or "shown state not readable")
end

P.Frame = frameLine

-- Whether the encounter timeline's addon is loaded, then its frame.
local function timelineLines()
  return { P.TIMELINE_ADDON .. " loaded: " .. tostring(C_AddOns.IsAddOnLoaded(P.TIMELINE_ADDON)), frameLine(P.TIMELINE_FRAME) }
end

-- Which client this is, for the retail work: the project, the Forever-only calls, C_Secrets, the class bars and the timeline.
local function retailCheckLines()
  local out = { gameLine(), secretCountLine() }
  for _, line in ipairs(foreverCallLines()) do out[#out + 1] = line end
  for _, name in ipairs(P.CLASS_BARS) do out[#out + 1] = frameLine(name) end
  for _, line in ipairs(timelineLines()) do out[#out + 1] = line end
  return out
end

-- The saved record of the run before this one, as a line, or why there is none.
local function previousLine(prev)
  if type(prev) ~= "table" then return "earlier run: none saved (first run, or the file did not survive)" end
  local same = prev.session == P.session
  local age = type(prev.time) == "number" and (now() - prev.time) or 0
  return string.format("earlier run: #%s, build %s, %d s ago, %s", tostring(prev.runs), tostring(prev.build), age, same and "same session (a reload would show the same)" or "from an earlier session (saved across a log out or reload)")
end

-- The saved fight report and its session, only when it was taken in this session: a fight block has no clock or
-- build on it, so one from an earlier session would read as this run's.
local function carriedFight(prev)
  if type(prev) ~= "table" or prev.fightSession ~= P.session then return nil, nil end
  return prev.fight, prev.fightSession
end

-- The reports of the runs with a word of their own (/vg probe party and the like) that a full run keeps.
P.KEPT = { "party", "trade", "inspect", "journal", "zones", "groups" }

-- Writes this run's marker; returns the record it replaced.
local function stampSaved(store)
  local prev = store.probe
  local runs = (type(prev) == "table" and tonumber(prev.runs) or 0) + 1
  local fight, fightSession = carriedFight(prev)
  store.probe = { runs = runs, build = select(2, GetBuildInfo()), time = now(), session = P.session, report = prev and prev.report, fight = fight, fightSession = fightSession }
  for _, key in ipairs(P.KEPT) do store.probe[key] = type(prev) == "table" and prev[key] or nil end
  return prev, store.probe
end

-- How many keys a table has.
local function countKeys(t)
  local n = 0
  for _ in pairs(type(t) == "table" and t or {}) do n = n + 1 end
  return n
end

-- SavedVariables: the earlier run's marker, then the write and its read back, account and character.
local function savedLines()
  local prev, stamp = stampSaved(VanguardDB)
  local cprev = stampSaved(VanguardCharDB)
  return {
    previousLine(prev), "this run: #" .. tostring(stamp.runs) .. ", written to VanguardDB.probe, read back " .. tostring(VanguardDB.probe == stamp),
    "character file: " .. (type(cprev) == "table" and ("earlier run #" .. tostring(cprev.runs) .. " found") or "no earlier run found"),
    "profiles in the account file: " .. countKeys(VanguardDB.profiles),
  }
end

-- The new-quest flag Vanguard found, the enums it looked in and the first quest's classification.
local function questLines()
  local flag = ns.QuestGuide.Flag()
  return {
    flag and ("new-quest flag: " .. flag.source .. " " .. flag.name .. " = " .. describe(flag.value)) or "new-quest flag: none found",
    enumLine("QuestClassification"), enumLine("QuestTag"),
    ns.GuideData.Line({ "C_QuestInfoSystem.GetQuestClassification", "quest" }),
    ns.GuideData.Line({ "C_QuestLog.GetQuestTagInfo", "quest" }),
  }
end

-- Whether there is a target (a hidden answer counts as none).
local function hasTarget()
  local has = ns.GuideData.Find("UnitExists")
  local ok, v = pcall(has or error, "target")
  return ok and not ns.IsSecret(v) and v == true
end

-- A target's threat reads, or why none were made. A target is a mob, so nothing here names a player.
local function threatLines()
  local out = { P.Row("C_Secrets.ShouldUnitThreatValuesBeSecret", "player", "target"), P.Row("C_Secrets.ShouldUnitThreatStateBeSecret", "player", "target") }
  if not hasTarget() then out[#out + 1] = "threat reads: no target (target a mob and run again)" return out end
  out[#out + 1] = P.Row("UnitThreatSituation", "player", "target")
  out[#out + 1] = P.Row("UnitDetailedThreatSituation", "player", "target")
  return out
end

-- Every C_Secrets predicate, called once.
local function secretLines()
  local out = {}
  for _, row in ipairs(P.SECRETS) do out[#out + 1] = P.Row("C_Secrets." .. row[1], unpack(row, 2)) end
  return out
end

-- One line per restriction type, by name so two pasted reports compare line by line.
local function restrictionTypeLines()
  local types = type(_G.Enum) == "table" and _G.Enum.AddOnRestrictionType
  local names, out = {}, {}
  for key in pairs(type(types) == "table" and types or {}) do names[#names + 1] = key end
  table.sort(names)
  for _, key in ipairs(names) do
    out[#out + 1] = "type " .. key .. ": " .. P.Row("C_RestrictedActions.GetAddOnRestrictionState", types[key])
  end
  return out
end

-- The restriction states the client reports and the chat lockdown reads.
local function restrictionLines()
  local out = { enumLine("AddOnRestrictionType"), enumLine("AddOnRestrictionState") }
  for _, line in ipairs(restrictionTypeLines()) do out[#out + 1] = line end
  out[#out + 1] = P.Row("C_ChatInfo.InChatMessagingLockdown")
  out[#out + 1] = P.Row("C_ChatInfo.AreOutgoingAddonChatMessagesRestricted")
  out[#out + 1] = P.Row("C_RestrictedActions.InCombatLockdown")
  return out
end

-- C_Navigation: the reads with nothing set, then the waypoint toward the map the player is on. The call takes only
-- the map id (Interface/AddOns/Blizzard_APIDocumentationGenerated/InGameNavigationDocumentation.lua, GetNextWaypointForMap
-- Arguments { uiMapID }, both clients), so a hidden position doesn't stop it.
local function navigationLines()
  local out = sectionRows("navigation")
  local best = ns.GuideData.Find("C_Map.GetBestMapForUnit")
  local map = best and ns.PlainNumber(best("player"))
  out[#out + 1] = map and P.Row("C_Navigation.GetNextWaypointForMap", map) or "C_Navigation.GetNextWaypointForMap: not called (no plain map)"
  return out
end

-- One hidden secure frame: whether a state driver pages like the action bar's does.
local function pagingFrame()
  if InCombatLockdown() then return "skipped (in combat)" end
  local f = _G.Vanguard_ProbePaging or CreateFrame("Frame", "Vanguard_ProbePaging", UIParent, "SecureHandlerStateTemplate")
  _G.RegisterStateDriver(f, "page", "[bar:2] 2; 1")
  local value = f:GetAttribute("state-page")
  _G.UnregisterStateDriver(f, "page")
  return value
end
P.Paging = pagingFrame

-- Secure snippets, the state driver and the names bar paging and click casting rely on.
local function pagingLines()
  local out = { "secure snippets (Vanguard's own probe): " .. tostring(ns.Client.has.secureSnippets) }
  for _, name in ipairs({ "SecureHandlerExecute", "SecureHandlerWrapScript", "RegisterStateDriver", "UnregisterStateDriver", "RegisterAttributeDriver", "SetOverrideBindingClick" }) do out[#out + 1] = P.Has(name) end
  local ok, value = pcall(pagingFrame)
  out[#out + 1] = "state driver '[bar:2] 2; 1' on a hidden secure frame: " .. (ok and ("state-page " .. describe(value)) or ("error " .. errText(value)))
  return out
end

-- The name and realm forms, and the home key Vanguard files data under.
local function realmLines()
  local H = ns.Home
  return {
    P.Row("GetRealmName"), P.Row("GetNormalizedRealmName"), P.Row("UnitName", "player"), P.Row("UnitFullName", "player"),
    "home: realm " .. describe(H.Realm()) .. ", ruleset " .. describe(H.Ruleset() or "none") .. ", side " .. describe(H.Side()) .. ", key " .. describe(H.Key()),
  }
end

-- The frame method that makes a widget kind that is not a frame itself.
local WIDGET_PART = { FontString = "CreateFontString", Texture = "CreateTexture" }

-- A hidden widget of this kind, made once.
local function widgetOf(kind)
  P.widgets = P.widgets or {}
  if not P.widgets[kind] then
    local frame = CreateFrame(kind == "Cooldown" and "Cooldown" or "Frame")
    local part = WIDGET_PART[kind]
    P.widgets[kind] = part and frame[part](frame) or frame
    if kind == "FontString" then ns.Theme.Text(P.widgets[kind], "label") end
  end
  return P.widgets[kind]
end

-- Whether a widget of this kind has a method.
local function methodLine(kind, method)
  local widget = widgetOf(kind)
  return kind .. ":" .. method .. ": " .. (type(widget[method]) == "function" and "present (not called)" or "missing")
end

-- What FontString:SetTextToFit does to a 60-wide, 14-high label given a long text: the font height,
-- string width and text before and after, so a run shows whether it shrinks the text or cuts it.
local function textFitLine()
  local label = widgetOf("FontString")
  if type(label.SetTextToFit) ~= "function" then return "SetTextToFit read: method missing" end
  label:SetSize(60, 14)
  local before = describe(label:GetFontHeight()) .. "/" .. describe(label:GetStringWidth())
  local ok, err = pcall(label.SetTextToFit, label, "A fairly long label")
  if not ok then return "SetTextToFit read: error " .. errText(err) end
  return "SetTextToFit read: height/width " .. before .. " -> " .. describe(label:GetFontHeight()) .. "/" .. describe(label:GetStringWidth()) .. ", text " .. describe(label:GetText())
end

-- How many of the first sixty skill lines are headers, and how many of those are collapsed.
local function headerCounts(api, total)
  local headers, collapsed = 0, 0
  for i = 1, math.min(total, 60) do
    local info = api.GetSkillLineInfo(i)
    if type(info) == "table" and info.isHeader then headers, collapsed = headers + 1, collapsed + (info.isCollapsed and 1 or 0) end
  end
  return headers, collapsed
end

-- A skill's rank/max by its ID, as text.
local function skillById(api, id)
  local info = api.GetSkillLineInfoByID(id)
  return type(info) == "table" and describe(info.rank) .. "/" .. describe(info.maxRank) or "none"
end

-- C_SkillInfo, read only (nothing is expanded or collapsed): how many lines the list gives, how many are
-- headers and how many headers are collapsed, and Enchanting (333) and Cooking (185) by ID. Fewer lines
-- than the skills you know, with a header collapsed, says the list hides them.
local function skillLine()
  local api = C_SkillInfo
  if type(api) ~= "table" or type(api.GetNumSkillLines) ~= "function" then return "C_SkillInfo read: missing" end
  local total = ns.PlainNumber(api.GetNumSkillLines()) or 0
  local headers, collapsed = headerCounts(api, total)
  return "C_SkillInfo read: lines " .. total .. ", headers " .. headers .. ", collapsed " .. collapsed .. "; Enchanting " .. skillById(api, 333) .. ", Cooking " .. skillById(api, 185)
end

-- A line made by fn, or its error as a line under label.
local function guarded(label, fn)
  local ok, line = pcall(fn)
  return ok and line or label .. ": error " .. errText(line)
end

-- The quest reads the quest windows wait on: the completed flags on a quest this character has
-- done, and the money, group size, failed and repeatable reads on the quest selected in the log.
-- { name, argument word } as GuideData.ARGS names them; each is asked with the quest's id.
P.QUEST_READS = {
  { "C_QuestLog.IsQuestFlaggedCompleted", "done" }, { "C_QuestLog.IsQuestFlaggedCompletedOnAccount", "done" },
  { "C_QuestLog.GetRequiredMoney", "selected" }, { "C_QuestLog.GetSuggestedGroupSize", "selected" },
  { "C_QuestLog.IsFailed", "selected" }, { "C_QuestLog.IsRepeatableQuest", "selected" },
}

-- The done and selected quest ids, each found once per run in a pcall, or nil.
local function questsAsked()
  local A, ids = ns.GuideData.ARGS, {}
  for _, word in ipairs({ "done", "selected" }) do
    local ok, id = pcall(A[word])
    ids[word] = ok and id or nil
  end
  return ids
end

-- Which quests the reads were asked about, by id (a quest id names no one).
local function askedLine(ids)
  return "asked about: done quest " .. tostring(ids.done or "none") .. ", selected quest " .. tostring(ids.selected or "none (click a quest in the log)")
end

-- One quest read asked with its quest's id, labelled with it, or why it was not called.
local function questRead(read, ids)
  local id = ids[read[2]]
  return id and P.Row(read[1], id) or read[1] .. ": not called (no " .. read[2] .. " quest)"
end

-- The flight map opened last this session: the map system the event names and which window showed.
P.flight = nil

-- Which flight window is shown, a moment after the map opened.
local function noteFlightFrames()
  local shown = {}
  for _, name in ipairs({ "TaxiFrame", "FlightMapFrame" }) do
    local f = _G[name]
    shown[#shown + 1] = name .. (f and (f:IsShown() and " shown" or " hidden") or " missing")
  end
  P.flight.frames = table.concat(shown, ", ")
end

-- TAXIMAP_OPENED: keeps the system it names and, a moment later, which flight window showed.
local function flightOpened(_, system)
  P.flight = { system = describe(system), frames = "windows not read" }
  if C_Timer and C_Timer.After then C_Timer.After(0.2, ns.Guard("probe flight map", noteFlightFrames)) end
end
ns.On("TAXIMAP_OPENED", flightOpened)

-- The flight map line.
local function flightLine()
  local f = P.flight
  if not f then return "last flight map: none opened this session (open a flight master's map first)" end
  return "last flight map: system " .. f.system .. ", " .. f.frames
end

-- The quest log's count, the quests asked about, the quest reads, the flight map, then the guide probe's reads.
local function questMapLines()
  local ids = questsAsked()
  local out = { P.Row("C_QuestLog.GetNumQuestLogEntries"), askedLine(ids) }
  for _, read in ipairs(P.QUEST_READS) do out[#out + 1] = questRead(read, ids) end
  out[#out + 1] = flightLine()
  for _, probe in ipairs(ns.GuideData.PROBES) do out[#out + 1] = ns.GuideData.Line(probe) end
  return out
end

-- Whether Vanguard's first bar button hides the game's cooldown numbers.
local function countdownLine()
  local bars = ns.GetModule("ActionBars")
  local cd = bars and bars.buttons[1] and bars.buttons[1].cooldown
  if not cd then return "bar button cooldown: no Vanguard bar button" end
  if type(cd.GetHideCountdownNumbers) ~= "function" then return "bar button cooldown: GetHideCountdownNumbers missing" end
  return "bar button cooldown: " .. answer("GetHideCountdownNumbers", pcall(cd.GetHideCountdownNumbers, cd))
end

-- The watched faction's standing and its two thresholds, plain or hidden.
local function factionLine()
  local get = ns.GuideData.Find("C_Reputation.GetWatchedFactionData")
  local data = get and get()
  if type(data) ~= "table" then return "watched faction: " .. (get and "none watched" or "C_Reputation.GetWatchedFactionData missing") end
  return "watched faction: reaction " .. describe(data.reaction) .. ", thresholds " .. describe(data.currentReactionThreshold) .. " to " .. describe(data.nextReactionThreshold) .. ", standing " .. describe(data.currentStanding)
end

-- The bars' and strips' open questions: CVar defaults, two quests' reward XP, cooldown numbers, the faction.
local function gateLines()
  local out = sectionRows("gates")
  for _, id in ipairs(ns.GuideData.LogQuests(2)) do out[#out + 1] = P.Row("GetQuestLogRewardXP", id) end
  out[#out + 1] = guarded("bar button cooldown", countdownLine)
  out[#out + 1] = guarded("watched faction", factionLine)
  return out
end

-- The party, raid, mark and boss reads, with whether it ran in a fight.
local function partyLines()
  local out = sectionRows("party")
  table.insert(out, 1, "in combat: " .. tostring(ns.InCombat()))
  return out
end

-- The reads the addon makes that the Forever API documentation does not list, and the new widget methods.
local function undocumentedLines()
  local out = sectionRows("undocumented")
  for _, m in ipairs(P.METHODS) do out[#out + 1] = select(2, pcall(methodLine, m[1], m[2])) end
  out[#out + 1] = select(2, pcall(textFitLine))
  out[#out + 1] = select(2, pcall(skillLine))
  return out
end

-- Key setup's spells: each ID with the name the client gives it, by name (a name that reads nil is an ID to fix), so
-- one run on a character of any class checks every class's layout.
local function keySpellLines()
  local out, data = {}, ns.KeybindsData
  for name, id in pairs(data.SPELL) do
    if id ~= data.UNKNOWN then out[#out + 1] = name .. " " .. id .. ": " .. describe(ns.SpellName(id)) end
  end
  table.sort(out)
  return out
end

-- Every listed command that has a key, with its keys: on a fresh install, the game's default key map.
local function bindingLines()
  local count, get = ns.GuideData.Find("GetNumBindings"), ns.GuideData.Find("GetBinding")
  if not (count and get) then return { "GetBinding: missing" } end
  local out = {}
  for i = 1, ns.PlainNumber(count()) or 0 do
    local command, _, key1, key2 = get(i)
    if ns.IsSecret(key1) or key1 then out[#out + 1] = describeAll(command, key1, key2) end
  end
  return out
end

-- What bar 1's pages and bars 2 and 3 hold, slot by slot (on a new character, its starter buttons), then the stance
-- bar's forms in order (which button each stance key presses).
local function barSlotLines()
  local out = {}
  for slot = 1, 120 do
    local kind, id = GetActionInfo(slot)
    if ns.IsSecret(kind) or kind then out[#out + 1] = "slot " .. slot .. ": " .. describeAll(kind, id) end
  end
  for i = 1, ns.PlainNumber(GetNumShapeshiftForms()) or 0 do out[#out + 1] = "stance " .. i .. ": " .. describeAll(GetShapeshiftFormInfo(i)) end
  return out
end

-- The sections of a run: { title, lines function }, in the order they print.
P.SECTIONS = {
  { "Client", clientLines }, { "Client checks (Forever and retail)", retailCheckLines },
  { "SavedVariables round trip", savedLines },
  { "New-quest flag", questLines }, { "Threat secrecy (target a mob first)", threatLines },
  { "Group listing", function() return sectionRows("group") end },
  { "Secure paging", pagingLines }, { "Realm and name format", realmLines },
  { "Game rules and seasons", function() return sectionRows("rules") end },
  { "Colour-blind mode CVars", function() return sectionRows("access") end },
  { "C_Secrets predicates", secretLines }, { "Restrictions and lockdown", restrictionLines },
  { "Navigation", navigationLines }, { "Undocumented on Forever", undocumentedLines },
  { "Quest and map reads", questMapLines }, { "Party, marks and bosses", partyLines },
  { "Bars and strips", gateLines }, { "Key setup spells", keySpellLines }, { "Key bindings", bindingLines },
  { "Action slots and stances", barSlotLines },
}

-- A run ------------------------------------------------------------------------------------

-- One section as lines under its title; an error in it is a line, and the run goes on.
local function runSection(section)
  local ok, lines = pcall(section[2])
  local out = { "== " .. section[1] }
  for _, line in ipairs(ok and lines or { "section failed: " .. errText(lines) }) do out[#out + 1] = "  " .. line end
  return out
end

-- The whole report as a list of lines.
function P.Build()
  local out = { "Vanguard probe report" }
  for _, section in ipairs(P.SECTIONS) do
    for _, line in ipairs(runSection(section)) do out[#out + 1] = line end
  end
  return out
end

-- The status word of a report line: "present", "missing" or "error". A call that threw reads
-- "present, error ..." after its label, so that wording is checked first.
local function statusOf(line)
  if line:find(": present, error ", 1, true) then return "error" end
  return line:match(": (%a+)[ ,]") or line:match(": (%a+)$")
end

-- How many lines say present, missing or error: "41 present, 9 missing, 2 errors".
function P.Tally(lines)
  local n = { present = 0, missing = 0, error = 0 }
  for _, line in ipairs(lines) do
    local kind = statusOf(line)
    if n[kind] then n[kind] = n[kind] + 1 end
  end
  return string.format("%d present, %d missing, %d errors", n.present, n.missing, n.error)
end

-- Keeps the report in SavedVariables and opens it in the copy box.
local function publish(lines)
  VanguardDB.probe.report = lines
  ns.ShowText(L["Vanguard probe  Ctrl+C to copy"], table.concat(lines, "\n"))
  local done = L["Probe done: {tally}. The report is in the copy box and saved in Vanguard.lua (SavedVariables) as probe.report."]
  ns.Chat(ns.Format(done, { tally = P.Tally(lines) }))
end

-- The most runs in a fight kept (VanguardDB.probeFights, apart from the report so the round trip's
-- marker stays the full run's); the oldest goes first.
P.COMBAT_MAX = 16

-- The time of day as text, or the wall clock's seconds on a client without date().
local function clock()
  return type(date) == "function" and date("%H:%M:%S") or tostring(now())
end

-- In a fight: the party, mark and boss reads now, kept as one block for /vg probe last.
local function combatRun(toChat)
  local kept = VanguardDB.probeFights or {}
  local block = runSection({ "In a fight (/vg probe), " .. clock(), partyLines })
  kept[#kept + 1] = { session = P.session, lines = block }
  while #kept > P.COMBAT_MAX do table.remove(kept, 1) end
  VanguardDB.probeFights = kept
  if toChat then for _, line in ipairs(block) do ns.Chat(line) end end
  ns.Chat(L["Probe: party, mark and boss reads taken in this fight. /vg probe last shows them after the main report."])
end

-- Drops the fight runs kept from earlier sessions, so a new report is followed only by this session's.
local function dropOldFights()
  local kept, fresh = VanguardDB.probeFights or {}, {}
  for _, run in ipairs(kept) do if run.session == P.session then fresh[#fresh + 1] = run end end
  VanguardDB.probeFights = fresh
end

-- /vg probe: runs everything out of combat; in a fight, only the party, mark and boss reads.
function P.Run(toChat)
  if ns.InCombat() then return combatRun(toChat) end
  dropOldFights()
  local lines = P.Build()
  publish(lines)
  if toChat then for _, line in ipairs(lines) do ns.Chat(line) end end
end

-- The saved lines to show: the report, the fight reads, then each run made in a fight.
local function keptLines(saved)
  local out = {}
  for _, part in ipairs({ saved.report or {}, saved.fight or {} }) do
    for _, line in ipairs(part) do out[#out + 1] = line end
  end
  for _, run in ipairs(VanguardDB.probeFights or {}) do
    for _, line in ipairs(run.lines) do out[#out + 1] = line end
  end
  return out
end

-- /vg probe last: what is kept in SavedVariables, from this or an earlier session.
function P.Last()
  local lines = keptLines(type(VanguardDB.probe) == "table" and VanguardDB.probe or {})
  if #lines == 0 then return ns.Chat(L["Probe: nothing saved yet. Run /vg probe."]) end
  ns.ShowText(L["Vanguard probe (saved)  Ctrl+C to copy"], table.concat(lines, "\n"))
end

-- The fight ---------------------------------------------------------------------------------

-- The secrecy, threat and restriction reads, as lines labelled with the moment.
function P.Snapshot(moment)
  local out = { "== Fight, " .. moment .. " (in combat: " .. tostring(ns.InCombat()) .. ")" }
  for _, fn in ipairs({ threatLines, secretLines, restrictionLines, partyLines }) do
    local ok, lines = pcall(fn)
    for _, line in ipairs(ok and lines or { "failed: " .. errText(lines) }) do out[#out + 1] = "  " .. line end
  end
  return out
end

-- Adds a snapshot to the fight report.
local function snap(moment)
  for _, line in ipairs(P.Snapshot(moment)) do P.fight[#P.fight + 1] = line end
end

-- The fight is over: saves the report and tells the player it is ready.
local function fightDone()
  VanguardDB.probe = VanguardDB.probe or {}
  VanguardDB.probe.fight, VanguardDB.probe.fightSession = P.fight, P.session
  P.running = nil
  ns.Chat(L["Probe: the fight report is ready. /vg probe last shows it after the main report."])
end

-- The three-second snapshot of one fight: only while that fight is still on, so a short fight, or the next one,
-- never gets an out-of-combat block labelled "3 s in". P.running is cleared when the fight's report is saved, so
-- a second fight starting within the 3 s cannot add its block to the first one's saved report.
local function threeSecondSnap(fight)
  return function()
    if ns.InCombat() and P.running == fight then snap("3 s in") end
  end
end

-- A fight starts while armed: one snapshot now and one three seconds in, the report kept after it.
local function fightStarted()
  if not P.armed then return end
  P.armed, P.fight = false, {}
  P.running = P.fight
  snap("start")
  if C_Timer and C_Timer.After then C_Timer.After(3, ns.Guard("probe fight snapshot", threeSecondSnap(P.fight))) end
  ns.AfterCombat(fightDone, "probefight")
end
ns.On("PLAYER_REGEN_DISABLED", fightStarted)

-- /vg probe fight: arms the next fight.
function P.Fight()
  P.armed = true
  ns.Chat(L["Probe: armed. Start a fight (a target dummy or a mob); the reads are taken as it starts and 3 s in, and printed after it (/vg probe last)."])
end

-- Command ------------------------------------------------------------------------------------

-- The runs with a word of their own, by the word typed: the name of the function on P that makes each (some are
-- defined in the Modules/Probe*.lua files loaded after this one).
P.WORDS = { fight = "Fight", last = "Last", legacy = "Legacy", party = "Party", trade = "Trade", inspect = "Inspect",
  journal = "Journal", zones = "Zones", groups = "Groups" }

-- /vg probe [chat|fight|last|legacy|party|trade|inspect|journal|zones|groups].
function P.Command(rest)
  local word = (rest or ""):lower():match("^%s*(%S*)")
  if P.WORDS[word] then return P[P.WORDS[word]]() end
  if word == "" or word == "chat" then return P.Run(word == "chat") end
  local words = "[chat|fight|last|legacy|party|trade|inspect|journal|zones|groups]"
  ns.Chat(ns.Literal("Usage: /vg probe " .. words .. "  (one run asks the client the open questions and saves the answers)"))
end

-- A new id for this session, so a saved record from an earlier one can be told apart.
P.session = now() .. ":" .. math.floor(GetTime() * 1000)
