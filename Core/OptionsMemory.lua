-- Memory search: the options window's search box also answers from what Vanguard remembers about your play. A word
-- of an item's name lists the items your characters carry (Modules/Inventory.lua) or merchants sell
-- (Modules/VendorMemory.lua), and a word of a quest's title the quests your characters turned in
-- (Modules/QuestHistory.lua). They join the settings that match, in the room the list has left, each with where it
-- was remembered; a click (or Enter on the first) says in chat who has the item and who sells it, or who finished
-- the quest. Only names the client has loaded are matched (an item not seen this session may be missed), and only
-- from three letters on.

local ADDON, ns = ...

local L = ns.L

local O = ns.Options

-- The shortest search that also looks in what Vanguard remembers, and the most hits it adds.
O.MEMORY_MIN, O.MEMORY_MOST = 3, 4

-- Items ----------------------------------------------------------------------------------------

-- Adds the item IDs in a { [itemID] = count } table to a set.
local function addIDs(set, counts)
  for id in pairs(type(counts) == "table" and counts or {}) do
    if type(id) == "number" then set[id] = true end
  end
end

-- Every item ID Vanguard remembers: your characters' bags and banks here, and what merchants sell.
local function rememberedItems()
  local set = {}
  for _, record in pairs(ns.GetModule("Inventory").Characters()) do
    if type(record) == "table" then addIDs(set, record.bags) addIDs(set, record.bank) end
  end
  addIDs(set, ns.GetModule("VendorMemory").Store().items)
  return set
end

-- What a click on an item's hit says: who else carries it, and who sells it (or that neither is known).
local function sayItem(id, name)
  ns.Chat(name)
  local rows, sellers = ns.GetModule("Inventory").Others(id), ns.GetModule("VendorMemory").Where(id) or {}
  for _, row in ipairs(rows) do ns.Chat(string.format("  %s: %s", row.name, row.text)) end
  for _, e in ipairs(sellers) do
    ns.Chat("  " .. ns.Format(L["Sold by {merchant}"], { merchant = ns.GetModule("VendorMemory").Text(e) }) .. ns.Places.Link("vendor", e.n, e.z))
  end
  if #rows + #sellers == 0 then ns.Chat("  " .. L["Only you carry it, and no merchant you visited sells it."]) end
end

-- An item's hit: its name, where it was remembered, and what a click says.
local function itemHit(id, name)
  -- The click: who carries it and who sells it, in chat.
  local function say() sayItem(id, name) end
  return { caption = name, title = L["Remembered item"], memory = say }
end

-- The remembered items whose loaded name holds the (lower-case) text, as hits sorted by name. An item the client has
-- not cached is skipped, so typing never sends a burst of item requests.
local function itemHits(text)
  local out = {}
  for id in pairs(rememberedItems()) do
    local name = ns.CallIf(C_Item, "IsItemDataCachedByID", id) ~= false and ns.PlainText((C_Item.GetItemInfo(id)))
    if name and ns.Lower(name):find(text, 1, true) then out[#out + 1] = itemHit(id, name) end
  end
  table.sort(out, function(a, b) return a.caption < b.caption end)
  return out
end

-- Quests ---------------------------------------------------------------------------------------

-- A turned-in quest's hit: its title, and a click that says who finished it.
local function questHit(id, title)
  -- The click: the quest's title and its history line, in chat.
  local function say() ns.Chat(title .. ": " .. (ns.GetModule("QuestHistory").Line(id) or "")) end
  return { caption = title, title = L["Quest history"], memory = say }
end

-- The turned-in quests whose kept title holds the (lower-case) text, as hits sorted by title; a click says who
-- finished it.
local function questHits(text)
  local QH, out = ns.GetModule("QuestHistory"), {}
  for id, rec in pairs(QH.Store().quests) do
    local title = type(rec) == "table" and type(rec.title) == "string" and rec.title
    if title and ns.Lower(title):find(text, 1, true) then out[#out + 1] = questHit(id, title) end
  end
  table.sort(out, function(a, b) return a.caption < b.caption end)
  return out
end

-- Joining the settings -------------------------------------------------------------------------

-- Adds up to `room` of a list's hits to the list of hits; returns the room left.
local function take(hits, list, room)
  for i = 1, math.min(room, #list) do hits[#hits + 1] = list[i] end
  return room - math.min(room, #list)
end

-- Adds what Vanguard remembers that matches the (lower-case) text to the settings' hits, items first, in the room
-- left under `most` (at most O.MEMORY_MOST); nothing for a short text or "changed".
---@param hits table the settings' hits, grown in place
---@param text string the search text, in lower case
---@param most number how many hits the list shows
function O.AddMemoryHits(hits, text, most)
  local word = text:match("^%s*(.-)%s*$")
  if #word < O.MEMORY_MIN or O.WantsChanged(text) then return end
  local room = math.min(O.MEMORY_MOST, most - #hits)
  if room <= 0 then return end
  take(hits, questHits(word), take(hits, itemHits(word), room))
end
