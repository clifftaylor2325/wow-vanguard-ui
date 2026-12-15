-- What drops for me: the dungeon card's lines about loot (Instance prep's card, Modules/DungeonCard.lua), inside a
-- dungeon and on the card an invite from the group board brings (Modules/GroupBoardWay.lua):
--   * "On your wanted list: 2 drop here", and which, with the boss when it is known: the wanted items (Modules/Wanted.lua)
--     among what the game's journal lists for the dungeon (Modules/DungeonJournal.lua) and what Vanguard has seen drop
--     there;
--   * "Better than what you wear: 5, from the game's journal", and the first three: the journal's loot that Gear
--     upgrades (Modules/Upgrades.lua) says beats what you wear.
-- What drops is remembered for the account by the dungeon's name, from your loot window and the loot rolls inside a
-- dungeon or raid, and a wanted item the journal names keeps its boss. That memory also tells the Wanted card where an
-- item drops. With an empty journal only the drops seen count; with neither, the lines are left out.

local ADDON, ns = ...
local L = ns.L

local DD = {}
ns.DungeonDrops = DD

-- The most items remembered per dungeon, the most dungeons, and the items named on a line before "and N more".
DD.ITEMS, DD.DUNGEONS, DD.NAMES = 300, 120, 3

-- The memory ------------------------------------------------------------------------------------------

-- The drops seen, by the dungeon's key (DungeonJournal.Key): { name, items = { [itemID] = { t, boss } } }.
function DD.Store()
  VanguardDB.drops = type(VanguardDB.drops) == "table" and VanguardDB.drops or {}
  return VanguardDB.drops
end

-- The dungeon or raid you stand in, as its name and key; nil outside one, or when the client hides its name.
local function here()
  local where = ns.Where()
  if where ~= "party" and where ~= "raid" then return nil end
  local name = ns.PlainText((ns.Client.Call("GetInstanceInfo")))
  return name, ns.DungeonJournal.Key(name)
end

-- How many entries a table holds.
local function size(t)
  local n = 0
  for _ in pairs(t) do n = n + 1 end
  return n
end

-- A dungeon's place in the memory, made when there is room for one more (nil when there is none).
local function dungeon(name, key)
  local store = DD.Store()
  if not store[key] and size(store) >= DD.DUNGEONS then return nil end
  store[key] = store[key] or { name = name, items = {} }
  return store[key]
end

-- Notes an item as dropping in a dungeon (its boss kept once known), unless the dungeon is full.
local function note(name, key, id, boss)
  local d = key and id and dungeon(name, key)
  if not d or (not d.items[id] and size(d.items) >= DD.ITEMS) then return end
  local old = d.items[id] or {}
  d.items[id] = { t = ns.PlainNumber(ns.Client.Call("time")) or 0, boss = boss or old.boss }
end

-- Notes an item (its link) as dropping where you stand.
function DD.Note(link)
  local name, key = here()
  note(name, key, ns.Wanted.IdOf(ns.PlainText(link)), nil)
end

-- Your loot window opened: each item in it drops here.
function DD.OnLoot()
  for slot = 1, ns.PlainNumber(ns.Client.Call("GetNumLootItems")) or 0 do
    DD.Note(ns.Client.Call("GetLootSlotLink", slot))
  end
end

-- A loot roll started: its item drops here.
function DD.OnRoll(_, rollID)
  rollID = ns.PlainNumber(rollID)
  if rollID then DD.Note(ns.Client.Call("GetLootRollItemLink", rollID)) end
end

-- "Drops in Blackrock Depths · Emperor Dagran Thaurissan" (or without the boss) for an item the memory knows; nil
-- for one it doesn't.
function DD.Source(id)
  for _, d in pairs(DD.Store()) do
    local seen = type(d) == "table" and type(d.items) == "table" and d.items[id]
    if seen and seen.boss then return ns.Format(L["Drops in {dungeon} · {boss}"], { dungeon = d.name, boss = seen.boss }) end
    if seen then return ns.Format(L["Drops in {dungeon}"], { dungeon = d.name }) end
  end
end

-- The lines --------------------------------------------------------------------------------------------

-- The wanted items that drop in a dungeon, { id, boss } each: from the journal's loot (each one noted in the memory
-- with its boss), then the ones seen drop there.
local function wantedThere(name, key, loot)
  local out, seen = {}, {}
  for _, e in ipairs(loot) do
    if ns.Wanted.Has(e.id) and not seen[e.id] then note(name, key, e.id, e.boss) seen[e.id], out[#out + 1] = true, e end
  end
  local d = DD.Store()[key or ""]
  for id, e in pairs(d and d.items or {}) do
    if ns.Wanted.Has(id) and not seen[id] then seen[id], out[#out + 1] = true, { id = id, boss = e.boss } end
  end
  return out
end

-- "Hand of Justice (Emperor Dagran Thaurissan), Savage Gladiator Chain and 2 more": the first DD.NAMES of a list.
local function namesLine(list)
  local names = {}
  for i = 1, math.min(#list, DD.NAMES) do
    local e = list[i]
    names[i] = e.boss and ns.Format(L["{item} ({boss})"], { item = ns.ItemName(e.id), boss = e.boss }) or ns.ItemName(e.id)
  end
  local line = table.concat(names, ", ")
  if #list > DD.NAMES then line = line .. " " .. ns.Format(L["and {count} more"], { count = #list - DD.NAMES }) end
  return line
end

-- The journal's loot that beats what you wear (Gear upgrades), as { id, boss } each.
local function better(loot)
  local UP, out = ns.GetModule("Upgrades"), {}
  for _, e in ipairs(loot) do
    local link = e.link or select(2, ns.CallIf(C_Item, "GetItemInfo", e.id))
    if UP.IsUpgrade(ns.PlainText(link)) then out[#out + 1] = e end
  end
  return out
end

-- A count line and the names under it, to the card's lines; nothing for an empty list.
local function addPair(out, text, list)
  if #list == 0 then return end
  out[#out + 1] = { ns.Format(text, { count = #list }) }
  out[#out + 1] = { namesLine(list) }
end

-- The loot lines for a dungeon (its name) and the journal's instance for it (nil for none).
function DD.LinesFor(name, journalID)
  local loot, out = ns.DungeonJournal.Loot(journalID), {}
  addPair(out, L["On your wanted list: {count} drop here"], wantedThere(name, ns.DungeonJournal.Key(name), loot))
  addPair(out, L["Better than what you wear: {count}, from the game's journal"], better(loot))
  if #out > 0 then ns.Witness("33.1285") end
  return out
end

-- The loot lines for the dungeon you stand in (none outside one, in a fight, or with the wanted list off).
function DD.Lines()
  local name = here()
  if not name or ns.InCombat() or not ns.Wanted.Running() then return {} end
  return DD.LinesFor(name, ns.DungeonJournal.Here())
end

-- The loot lines for a dungeon by the group board's name for it (the invite's card).
function DD.LinesByName(name)
  if ns.InCombat() or not ns.Wanted.Running() then return {} end
  return DD.LinesFor(name, ns.DungeonJournal.ByName(name))
end

-- How many items the memory holds, and when the newest was seen (What Vanguard remembers).
function DD.Count()
  local n, at = 0, 0
  for _, d in pairs(DD.Store()) do
    for _, e in pairs(type(d) == "table" and type(d.items) == "table" and d.items or {}) do n, at = n + 1, math.max(at, tonumber(e.t) or 0) end
  end
  return n, at
end

-- Forgets every drop seen.
function DD.Forget()
  VanguardDB.drops = nil
end

-- The dungeon card shows the loot lines under its heading.
table.insert(ns.DungeonCard.EXTRA, DD.Lines)
