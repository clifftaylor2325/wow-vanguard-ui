-- The game's dungeon journal, read for the dungeon card (Modules/DungeonDrops.lua): an instance's bosses and what each
-- drops, from the journal's own calls (EJ_SelectInstance, EJ_GetEncounterInfoByIndex, EJ_GetNumLoot,
-- C_EncounterJournal.GetLootInfoByIndex). Whether WoW Forever's journal holds anything is unknown until Cliff's
-- /vg probe journal reading: an empty journal, a missing call or one that fails reads as no data, and every
-- line built on it is left out. A read selects the instance in the journal, so it is made only out of a fight and
-- while the game's journal window is closed (its selection is then the player's), and kept for the session; an
-- empty answer is kept for a minute, as the journal may still be loading. Nothing hidden is compared.

local ADDON, ns = ...

local DJ = {}
ns.DungeonJournal = DJ

-- The most dungeons (or raids) looked through by name, bosses read per instance, loot entries read, and the seconds
-- before an empty read is asked again (the journal may still be loading the instance's data the first time).
DJ.CAP, DJ.BOSSES, DJ.LOOT, DJ.RETRY = 80, 30, 300, 60

-- What each instance's journal read gave this session, by journal instance ID: { bosses, loot }, or false for none;
-- and when each was read (GetTime).
DJ.read, DJ.readAt = {}, {}

-- Calls ------------------------------------------------------------------------------------------

-- A journal call by its name ("EJ_GetNumLoot", "C_EncounterJournal.GetLootInfoByIndex") made in a pcall: its answers
-- when it could be made, nothing when the client lacks it or it failed.
local function ask(name, ...)
  local fn = ns.GuideData.Find(name)
  if not fn then return nil end
  local answers = { pcall(fn, ...) }
  if answers[1] then return unpack(answers, 2, table.maxn(answers)) end
end

-- A name as two lists compare it: lower case, a leading "the " dropped; nil for a hidden or missing one.
function DJ.Key(name)
  name = ns.PlainText(name)
  return name and (ns.Lower(name):gsub("^the ", "")) or nil
end

-- Which instance -----------------------------------------------------------------------------------

-- The journal's instance for the one you stand in, by the game map GetInstanceInfo gives; nil outside one, when the
-- journal knows none, or when the client hides it.
function DJ.Here()
  local map = ns.PlainNumber((select(8, ask("GetInstanceInfo"))))
  local id = map and ns.PlainNumber(ask("C_EncounterJournal.GetInstanceForGameMap", map))
  return id and id > 0 and id or nil
end

-- The journal's instance i of its dungeons (or raids): its ID when its name has this key, false past the end of the
-- list (no plain ID), nil for another instance.
local function listed(i, raids, key)
  local id, name = ask("EJ_GetInstanceByIndex", i, raids)
  id = ns.PlainNumber(id)
  if not id then return false end
  if DJ.Key(name) == key then return id end
end

-- The journal's instance for a dungeon or raid named as the group board names it ("Shadowfang Keep"); nil when the
-- journal lists none by that name.
function DJ.ByName(name)
  local key = DJ.Key(name)
  for _, raids in ipairs({ false, true }) do
    for i = 1, key and DJ.CAP or 0 do
      local id = listed(i, raids, key)
      if id then return id end
      if id == false then break end
    end
  end
end

-- Reading --------------------------------------------------------------------------------------------

-- Whether the game's journal window is open (its selection is then the player's, and left alone).
local function journalOpen()
  local frame = _G.EncounterJournal
  return type(frame) == "table" and type(frame.IsShown) == "function" and ns.IsTrue(frame:IsShown())
end

-- The selected instance's bosses, in order: { name, id } each, and by the journal's encounter ID.
local function bosses(id)
  local list, byID = {}, {}
  for i = 1, DJ.BOSSES do
    local name, _, encounter = ask("EJ_GetEncounterInfoByIndex", i, id)
    name, encounter = ns.PlainText(name), ns.PlainNumber(encounter)
    if not (name and encounter) then break end
    list[#list + 1], byID[encounter] = { name = name, id = encounter }, name
  end
  return list, byID
end

-- Loot entry i of the selected instance, { id, link, boss }, or nil when the journal gives no plain item.
local function lootEntry(i, byID)
  local info = ns.PlainTable(ask("C_EncounterJournal.GetLootInfoByIndex", i))
  local id = info and ns.PlainNumber(info.itemID)
  if not id then return nil end
  return { id = id, link = ns.PlainText(info.link), boss = byID[ns.PlainNumber(info.encounterID) or 0] }
end

-- Everything the selected instance drops, as the journal lists it (its own loot filter stands).
local function loot(byID)
  local out = {}
  for i = 1, math.min(ns.PlainNumber(ask("EJ_GetNumLoot")) or 0, DJ.LOOT) do
    out[#out + 1] = lootEntry(i, byID)
  end
  return out
end

-- Selects an instance in the journal and reads its bosses and loot; false when it gives neither.
local function readNow(id)
  ask("EJ_SelectInstance", id)
  local list, byID = bosses(id)
  local items = loot(byID)
  if #list == 0 and #items == 0 then return false end
  return { bosses = list, loot = items }
end

-- An instance's bosses and loot, { bosses, loot }: read once a session, out of a fight with the journal window
-- closed (nil until then, and for no instance); false when the journal has nothing on it, asked again after DJ.RETRY.
function DJ.Read(id)
  if not id then return nil end
  local known = DJ.read[id]
  if known or (known == false and GetTime() - DJ.readAt[id] < DJ.RETRY) then return known end
  if ns.InCombat() or journalOpen() then return nil end
  DJ.read[id], DJ.readAt[id] = readNow(id), GetTime()
  ns.Witness("33.1284", DJ.read[id] ~= false or nil)
  return DJ.read[id]
end

-- An instance's loot, as DJ.Read gives it: an empty list for none.
function DJ.Loot(id)
  local read = DJ.Read(id)
  return read and read.loot or {}
end
