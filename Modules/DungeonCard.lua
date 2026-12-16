-- The dungeon card: lines for the Instance prep card (off until "Dungeon card" is switched on):
--   * which dungeon you stand at, its size and difficulty, and its level range;
--   * your quests for it: from your own quest log (in a dungeon, the quests the
--     client puts on its map; anywhere else, the log's dungeon and raid quests),
--     lowest level first, "done" when turned in ready;
--   * the keys on your key ring and in your bags;
--   * when you last came here before this visit (kept per character and dungeon), and that visit's boss kills and
--     wipes, with the boss of the last wipe (from the game's encounter ends);
--   * what drops there that you want, or that beats what you wear (Modules/DungeonDrops.lua).
-- Everything comes from the client and your own log: no dungeon, quest or loot
-- database ships. Any value the client hides or lacks is left out, never
-- compared, and nothing is read in combat.

local ADDON, ns = ...

local L = ns.L

local DC = {}
ns.DungeonCard = DC

-- Quest lines shown before "and N more"; bags scanned (the key ring, backpack, four bags, reagent bag); the item class of keys (Enum.ItemClass.Key).
DC.QUESTS, DC.KEY_RING, DC.LAST_BAG, DC.KEY_CLASS = 6, -1, 5, 13
-- The first bag the key scan reads: the key ring. Retail has none (its bag -1 is the bank), so its card starts at
-- the backpack (Modules/RetailMythicPlus.lua).
DC.FIRST_BAG = DC.KEY_RING
-- The card's switch under Town and gear: its name, and its tip, what this client's card shows (Retail's card shows
-- other things).
DC.NAME = L["Dungeon card"]
DC.LABEL = L["Dungeon card: level range, your dungeon quests and keys on the checklist"]
-- The quest tags (Enum.QuestTag names) that make a log quest a dungeon quest: Dungeon and Raid, not Group (an
-- outdoor elite quest).
DC.TAGS = { "Dungeon", "Raid" }

-- Helpers ------------------------------------------------------------------------------------

-- Calls a client function by name (ns.Client.Call); nil when this client doesn't have it.
local ask = ns.Client.Call

-- Calls tbl[name] when the client has it; nil otherwise.
local function call(tbl, name, ...)
  if type(tbl) ~= "table" or type(tbl[name]) ~= "function" then return nil end
  return tbl[name](...)
end

-- The text if it's a plain, non-empty string; nil otherwise (hidden, missing, empty).
local function plainText(text)
  if ns.IsSecret(text) or type(text) ~= "string" or text == "" then return nil end
  return text
end

-- The dungeon ------------------------------------------------------------------------------

-- The map you stand on, or nil.
local function mapNow()
  return ns.PlainNumber(call(C_Map, "GetBestMapForUnit", "player"))
end

-- "levels 13-18" from the client's map levels, or nil when it gives none.
function DC.LevelText(mapID)
  local low, high = call(C_Map, "GetMapLevels", mapID or 0)
  low, high = ns.PlainNumber(low), ns.PlainNumber(high)
  if not low or not high or low < 1 then return nil end
  if low == high then return ns.Format(L["level {level}"], { level = low }) end
  return ns.Format(L["levels {low}-{high}"], { low = low, high = high })
end

-- What the heading says after the dungeon's name, from the map you stand on: its level range (DC.LevelText); Retail
-- puts the dungeon's Mythic+ timer there instead (Modules/RetailMythicPlus.lua). nil says nothing.
DC.Detail = DC.LevelText

-- The heading at a dungeon's door: "Ragefire Chasm · levels 13-18 · 5-player Normal", or nil outside one (outside, the client answers with the zone's name and type "none").
function DC.Heading()
  local name, _, _, difficulty, size = ask("GetInstanceInfo")
  local where = ns.Where()
  if not plainText(name) or (where ~= "party" and where ~= "raid") then return nil end
  local parts = { name, DC.Detail(mapNow()) }
  local group = ns.PlainNumber(size)
  local sized = plainText(difficulty) and L["{size}-player {difficulty}"] or L["{size}-player"]
  if group and group > 0 then parts[#parts + 1] = ns.Format(sized, { size = group, difficulty = difficulty }) end
  return table.concat(parts, " · ")
end

-- Last run -------------------------------------------------------------------------------------

-- A way back in within SAME_VISIT seconds of leaving (a reload, a wipe and a run back) is the same visit.
DC.SAME_VISIT = 3600

-- The dungeon you stand in by the client's instance ID, and the time now; nil for either the client lacks.
local function here()
  return ns.PlainNumber((select(8, ask("GetInstanceInfo")))), type(time) == "function" and time() or nil
end

-- This character's visits, { [instanceID] = { at = latest visit, prior = the one before } }.
local function visits()
  if type(VanguardCharDB) ~= "table" then return {} end
  VanguardCharDB.dungeonRuns = type(VanguardCharDB.dungeonRuns) == "table" and VanguardCharDB.dungeonRuns or {}
  return VanguardCharDB.dungeonRuns
end

-- Notes a visit to the dungeon you stand at: the latest visit becomes the prior one, unless this is
-- the same visit, which only moves its time on. It remembers the dungeon you are in, so DC.Left can start the
-- hour from the moment you leave. In a fight too (it reads only the instance and the clock): after a reload mid boss
-- fight the boss's ENCOUNTER_END must find the visit, and it can come before the fight's end.
function DC.Record()
  local id, now = here()
  if not id or not now then return end
  local seen = visits()[id]
  local sameVisit = type(seen) == "table" and type(seen.at) == "number" and now - seen.at < DC.SAME_VISIT
  DC.inside = id
  if sameVisit then seen.at = now return end
  visits()[id] = { at = now, prior = type(seen) == "table" and seen.at or nil, last = DC.Tally(seen) }
end

-- A visit's boss fights as the next visit keeps them: { kills, wipes, wipeOn }, or nil when it had none.
function DC.Tally(seen)
  if type(seen) ~= "table" or not (seen.kills or seen.wipes) then return nil end
  return { kills = seen.kills or 0, wipes = seen.wipes or 0, wipeOn = seen.wipeOn }
end

-- A boss fight ended (ENCOUNTER_END) in the dungeon Record saw you in: a kill or a wipe counts for this visit, and a
-- wipe keeps the boss's name. A hidden answer counts nothing.
function DC.OnEncounterEnd(_, _, name, _, _, success)
  local seen = visits()[DC.inside or 0]
  success = ns.PlainNumber(success)
  if type(seen) ~= "table" or not success then return end
  local key = success == 1 and "kills" or "wipes"
  seen[key] = (seen[key] or 0) + 1
  if success ~= 1 then seen.wipeOn = ns.PlainText(name) or seen.wipeOn end
end

-- "Last time here: kills 2 · wipes 1" and the boss of the last wipe, for the dungeon you stand at; none when the
-- earlier visit fought no boss.
function DC.LastFights()
  local id = here()
  local last = id and type(visits()[id]) == "table" and visits()[id].last
  if type(last) ~= "table" then return {} end
  local out = { { ns.Format(L["Last time here: kills {kills} · wipes {wipes}"], { kills = last.kills or 0, wipes = last.wipes or 0 }) } }
  if last.wipeOn then out[2] = { ns.Format(L["The last wipe was on {boss}."], { boss = last.wipeOn }) } end
  ns.Witness("33.1291")
  return out
end

-- You left the dungeon Record saw you in (a wipe and the run back, say): its visit now ends at this moment, so
-- a long run does not read as an old visit when you come back in within the hour.
function DC.Left()
  local seen, now = visits()[DC.inside or 0], type(time) == "function" and time() or nil
  if type(seen) == "table" and now then seen.at = now end
  DC.inside = nil
end

-- "Last run: today", "yesterday" or "5 days ago" (calendar days at your own midnight) for the dungeon you stand at; nil when there was no earlier visit.
function DC.LastRun()
  local id, now = here()
  local seen = id and visits()[id]
  if not now or type(seen) ~= "table" or type(seen.prior) ~= "number" then return nil end
  local days = math.max(0, ns.LocalDay(now) - ns.LocalDay(seen.prior))
  if days == 0 then return L["Last run: today"] end
  if days == 1 then return L["Last run: yesterday"] end
  return ns.Format(L["Last run: {days} days ago"], { days = days })
end

-- Quests ---------------------------------------------------------------------------------------

-- The tag IDs (Enum.QuestTag) that mark a dungeon quest, as a set.
local function tagSet()
  local out, tags = {}, type(Enum) == "table" and Enum.QuestTag or {}
  for _, name in ipairs(DC.TAGS) do
    if type(tags[name]) == "number" then out[tags[name]] = true end
  end
  return out
end

-- The questIDs the client puts on a map, as a set, or nil when it can't say.
local function onMap(mapID)
  local list = mapID and call(C_QuestLog, "GetQuestsOnMap", mapID)
  if type(list) ~= "table" then return nil end
  local set = {}
  for _, q in ipairs(list) do set[ns.PlainNumber(q.questID) or 0] = true end
  return set
end

-- Whether a log entry belongs on the card: on this dungeon's map when inside one that lists quests, else tagged as a dungeon quest.
local function wanted(info, onThisMap)
  if onThisMap then return onThisMap[info.questID] == true end
  return DC.IsDungeonQuest(info.questID)
end

-- Whether a quest in your log is a dungeon or raid quest (the game's tag), for the quest log's Find a group.
function DC.IsDungeonQuest(questID)
  local tag = call(C_QuestLog, "GetQuestTagInfo", questID)
  return type(tag) == "table" and tagSet()[ns.PlainNumber(tag.tagID) or 0] == true
end

-- Whether a quest is ready to turn in, asked as the quest log asks (QuestInfo has no completion field).
local function questDone(questID)
  return ns.IsTrue(call(C_QuestLog, "ReadyForTurnIn", questID)) or ns.IsTrue(call(C_QuestLog, "IsComplete", questID))
end

-- A log entry as { title, level, done }, or nil when it is a header or its title or level is hidden.
local function entry(info)
  if type(info) ~= "table" or ns.IsSecret(info.isHeader) or info.isHeader or ns.IsSecret(info.questID) then return nil end
  local level = ns.PlainNumber(info.level)
  if not plainText(info.title) or not ns.PlainNumber(info.questID) or not level then return nil end
  return { title = info.title, level = level, done = questDone(info.questID), questID = info.questID }
end

-- Sort order: lowest level first, then by title.
local function byLevel(a, b)
  if a.level ~= b.level then return a.level < b.level end
  return a.title < b.title
end

-- Your log's quests for the card, lowest level first.
function DC.Quests(inside)
  local out, onThisMap = {}, inside and onMap(mapNow())
  for i = 1, ns.PlainNumber((call(C_QuestLog, "GetNumQuestLogEntries"))) or 0 do
    local e = entry(call(C_QuestLog, "GetInfo", i))
    if e and wanted(e, onThisMap) then out[#out + 1] = e end
  end
  table.sort(out, byLevel)
  return out
end

-- "[22] The Defias Brotherhood · done".
function DC.QuestText(q)
  if q.done then return ns.Format(L["[{level}] {quest} · done"], { level = q.level, quest = q.title }) end
  return string.format("[%d] %s", q.level, q.title)
end

-- Keys ------------------------------------------------------------------------------------------

-- Whether an item is a key (by the client's own item class).
local function isKey(itemID)
  local _, _, _, _, _, class = call(C_Item, "GetItemInfoInstant", itemID)
  return ns.PlainNumber(class) == DC.KEY_CLASS
end

-- The name of an item, "item 123" while the client hasn't cached it.
local function nameOf(itemID)
  local name = call(C_Item, "GetItemInfo", itemID)
  return plainText(name) or ns.Format(L["item {id}"], { id = itemID })
end

-- How many slots a bag has. The key ring (bag -1) takes its size from GetKeyRingSize when the bag call says 0 for it.
local function slotCount(bag)
  local slots = ns.PlainNumber(call(C_Container, "GetContainerNumSlots", bag)) or 0
  if slots == 0 and bag == DC.KEY_RING then return ns.PlainNumber(ask("GetKeyRingSize")) or 0 end
  return slots
end

-- The keys on your key ring and in your bags, by name, each once.
function DC.Keys()
  local out, seen = {}, {}
  for bag = DC.FIRST_BAG, DC.LAST_BAG do
    for slot = 1, slotCount(bag) do
      local item = call(C_Container, "GetContainerItemInfo", bag, slot)
      local id = type(item) == "table" and ns.PlainNumber(item.itemID)
      if id and not seen[id] and isKey(id) then seen[id], out[#out + 1] = true, nameOf(id) end
    end
  end
  return out
end

-- The card ----------------------------------------------------------------------------------------

-- The quest lines: up to DC.QUESTS, then "and N more".
local function questLines(inside)
  local quests, lines = DC.Quests(inside), {}
  for i = 1, math.min(#quests, DC.QUESTS) do lines[#lines + 1] = DC.QuestText(quests[i]) end
  if #quests > DC.QUESTS then lines[#lines + 1] = ns.Format(L["and {count} more"], { count = #quests - DC.QUESTS }) end
  return lines, #quests
end

-- Lines a client adds under the heading, each fn() giving { text, role } lines (Retail: your keystone and the
-- affixes, Modules/RetailMythicPlus.lua); none on WoW Forever.
DC.EXTRA = {}

-- The dungeon's heading, the client's own lines and, when there was an earlier visit, its last-run line and its fights.
local function headLines(heading)
  local out = { { heading, "head" } }
  for _, fn in ipairs(DC.EXTRA) do
    for _, line in ipairs(fn()) do out[#out + 1] = line end
  end
  local last = DC.LastRun()
  if last then out[#out + 1] = { last } end
  for _, line in ipairs(DC.LastFights()) do out[#out + 1] = line end
  return out
end

-- The lines to add to the Instance prep card, as { text, role } with role "head" for a heading: the dungeon, your quests for it, the keys you carry. Empty when there is nothing to say or in combat.
function DC.Lines()
  if ns.InCombat() then return {} end
  local out, heading = {}, DC.Heading()
  if heading then out = headLines(heading) end
  local quests, n = questLines(heading ~= nil)
  if n > 0 then out[#out + 1] = { heading and L["Your quests here"] or L["Dungeon quests in your log"], "head" } end
  for _, text in ipairs(quests) do out[#out + 1] = { text } end
  local keys = DC.Keys()
  if #keys > 0 then out[#out + 1] = { ns.Format(L["Keys: {keys}"], { keys = table.concat(keys, ", ") }) } end
  return out
end
