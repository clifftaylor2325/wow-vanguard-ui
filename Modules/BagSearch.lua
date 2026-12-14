-- Bag search operators (part of the Bags module): the bag's and the bank's search boxes also understand words
-- such as `ilvl>20`, `q:epic`, `type:armor`, `bind:boe` and `cat:potions`, any number of them with plain words,
-- all of which must match. A search with none of these is the game's own. Items that match stay lit and the
-- rest dim, as the game does it, by setting each item button's matches-search state after the game has set it.

local ADDON, ns = ...

local BG = ns.GetModule("Bags")

-- Quality names to the item quality number (a search may give the start of a name).
local QUALITY = { poor = 0, common = 1, uncommon = 2, rare = 3, epic = 4, legendary = 5 }
-- Binding words to GetItemInfo's bind type.
local BIND = { bop = 1, boe = 2, bou = 3, quest = 4 }
-- The operators a number can be compared with.
local COMPARE = {
  -- Each operator compares the item's number with the number typed.
  [">"] = function(a, b) return a > b end, ["<"] = function(a, b) return a < b end,
  [">="] = function(a, b) return a >= b end, ["<="] = function(a, b) return a <= b end,
  ["="] = function(a, b) return a == b end, [":"] = function(a, b) return a == b end,
}
-- The English words of `type:` to the item class (Enum.ItemClass) they name. The client's own type names are in
-- its language, so these words are matched on the class id; the client's own words still match its type text.
BG.TYPE_CLASSES = {
  consumable = 0, container = 1, weapon = 2, gem = 3, armor = 4, reagent = 5, projectile = 6, tradegoods = 7,
  recipe = 9, quest = 12, key = 13, miscellaneous = 15,
}
-- Words for the keys: the long and the short form of each.
local KEYS = { ilvl = "ilvl", level = "ilvl", q = "quality", quality = "quality", type = "type", bind = "bind", cat = "cat" }

-- A quality word (the start of a name) or number as the quality number, or nil.
local function qualityOf(word)
  if tonumber(word) then return tonumber(word) end
  for name, number in pairs(QUALITY) do
    if name:sub(1, #word) == word then return number end
  end
end

-- A key's value turned into what it is compared with: a number for ilvl, quality and bind, else the text.
local function valueOf(key, text)
  if key == "ilvl" then return tonumber(text) end
  if key == "quality" then return qualityOf(text) end
  if key == "bind" then return BIND[text] end
  return text
end

-- One word of a search as a test { key, compare, value }: `ilvl>20` and the like, or a plain word
-- (matched against the item's name). A key with a value that makes no sense is a plain word too.
local function testOf(word)
  local key, op, text = word:match("^(%a+)([:=<>]+)(.+)$")
  key = key and KEYS[key]
  local value = key and COMPARE[op] and valueOf(key, text)
  if value then return { key = key, compare = COMPARE[op], value = value } end
  return { key = "name", value = word }
end

-- The tests of a search text, or nil when it holds no operator (the game's own search handles it).
function BG.ParseSearch(text)
  local tests, operators = {}, false
  for word in ns.Lower(tostring(text or "")):gmatch("%S+") do
    local test = testOf(word)
    tests[#tests + 1], operators = test, operators or test.key ~= "name"
  end
  return operators and tests or nil
end

-- The bind type of this copy: an item already bound to you counts as bind on pickup, whatever its base type.
local function boundBind(info, bind)
  local bound = info.isBound
  if ns.IsSecret(bound) or bound ~= true then return bind end
  if bind == BIND.boe or bind == BIND.bou then return BIND.bop end
  return bind
end

-- The slot's own item level (upgrades and bonus IDs included), else the item ID's.
local function copyLevel(info, base)
  local link = not ns.IsSecret(info.hyperlink) and info.hyperlink
  local get = C_Item.GetDetailedItemLevelInfo
  return type(get) == "function" and type(link) == "string" and ns.PlainNumber((get(link))) or base
end

-- The slot's own quality and item level on Retail, where upgrades and bonus IDs make them differ from the
-- item ID's base record; WoW Forever keeps the base.
local function ownQualityLevel(info, quality, ilvl)
  if ns.IsForever() then return quality, ilvl end
  return ns.PlainNumber(info.quality) or quality, copyLevel(info, ilvl)
end

-- What the client says about an item: name, quality, item level, type words and bind type.
local function factsOf(info)
  local name, _, quality, ilvl, _, kind, sub, _, _, _, _, _, _, bind = C_Item.GetItemInfo(info.itemID)
  quality, ilvl = ownQualityLevel(info, ns.PlainNumber(quality), ns.PlainNumber(ilvl))
  return {
    name = ns.Lower(name or ""), quality = quality, ilvl = ilvl,
    type = ns.Lower((kind or "") .. " " .. (sub or "")), bind = boundBind(info, ns.PlainNumber(bind)), item = info.itemID,
  }
end

-- Whether an item's type text holds the word of a `type:` test, or the word names the item's class
-- (asked of the client only then, not for every item on every search).
local function typeMatches(test, facts)
  if facts.type:find(test.value, 1, true) ~= nil then return true end
  local class = BG.TYPE_CLASSES[test.value]
  return class ~= nil and BG.ClassOf(facts.item) == class
end

-- Whether the facts of one item pass one test.
local function passes(test, facts)
  if test.key == "name" then return facts.name:find(test.value, 1, true) ~= nil end
  if test.key == "type" then return typeMatches(test, facts) end
  if test.key == "cat" then return BG.CategoryOf ~= nil and BG.CategoryOf(facts.item) == "cat:" .. test.value end
  local have = facts[test.key]
  return have ~= nil and test.compare(have, test.value)
end

-- Whether the item in a slot passes every test.
function BG.ItemMatches(tests, bag, slot)
  local info = C_Container.GetContainerItemInfo(bag, slot)
  if not info then return false end
  local facts = factsOf(info)
  for _, test in ipairs(tests) do
    if not passes(test, facts) then return false end
  end
  return true
end

-- Whether any slot of container bag passes the tests.
function BG.ContainerMatches(tests, bag)
  for slot = 1, ns.PlainNumber(C_Container.GetContainerNumSlots(bag)) or 0 do
    if BG.ItemMatches(tests, bag, slot) then return true end
  end
  return false
end

-- The search last parsed, so a refresh of each slot doesn't parse it again: { text, tests }.
local parsed = {}

-- The tests of what the named search box holds, or nil when it holds no operator (or there is no such box).
local function testsIn(boxName)
  local box = _G[boxName]
  if type(box) ~= "table" then return nil end
  local text = box:GetText()
  if parsed.text ~= text then parsed.text, parsed.tests = text, BG.ParseSearch(text) end
  return parsed.tests
end

-- The tests of what the bank's search box holds, or nil when it holds no operator.
function BG.BankTests()
  return testsIn("BankItemSearchBox")
end

-- Sets whether one button matches the tests (bag and slot: what it holds); a button without the call is left alone.
local function mark(button, tests, bag, slot)
  if type(button.SetMatchesSearch) == "function" then button:SetMatchesSearch(BG.ItemMatches(tests, bag, slot)) end
end

-- After the game has set which items match its search: with operators in the box, ours decide.
function BG.ApplySearch(frame)
  local tests = testsIn("BagItemSearchBox")
  if not tests then return end
  for _, button in frame:EnumerateValidItems() do mark(button, tests, button:GetBagID(), button:GetID()) end
  ns.Witness("9.1")
end

-- Per-frame state kept off the game's frames (Core/Events.lua, ns.FrameState): bag buttons whose search is hooked.
local vgBagButtonHooked = ns.FrameState("vgBagButtonHooked")

-- The bag a bag-bar button stands for: the key ring by its constant (the game's GetBagID answers a wrong
-- number for it on Forever), else the button's own.
local function bagOfButton(button)
  local index = type(Enum) == "table" and Enum.BagIndex
  if index and index.Keyring and button:GetName() == "KeyRingButton" then return index.Keyring end
  return button:GetBagID()
end

-- With search words in the bag's box, a bag button is lit when its bag holds a match (the game's own answer
-- follows its text search, which knows nothing of the words).
local function markBagButton(button)
  local tests = testsIn("BagItemSearchBox")
  if tests and type(button.GetBagID) == "function" and type(button.SetMatchesSearch) == "function" then
    button:SetMatchesSearch(BG.ContainerMatches(tests, bagOfButton(button)))
  end
end

-- Hooks each bag button of the bag bar once (the backpack and the bags it holds), so it lights by the same words.
local function watchBagButtons()
  local menu = ns.GetModule("MenuStrip")
  for _, name in ipairs(menu and menu.BAGS or {}) do
    local button = _G[name]
    if type(button) == "table" and type(button.UpdateBagMatchesSearch) == "function" and not vgBagButtonHooked[button] then
      vgBagButtonHooked[button] = true
      hooksecurefunc(button, "UpdateBagMatchesSearch", ns.Guard("hook bag button search", markBagButton))
    end
  end
end

-- True for a bag window whose slots the game marks from its search, which the words can then decide.
local function searchable(frame)
  return type(frame) == "table" and type(frame.UpdateSearchResults) == "function" and type(frame.EnumerateValidItems) == "function"
end

-- One bag window's slots decided by the words: after the game's search refresh, and after it fills the slots (it
-- sets each slot's match from its own search then).
local function hookSearch(frame)
  hooksecurefunc(frame, "UpdateSearchResults", ns.Guard("hook UpdateSearchResults", BG.ApplySearch))
  if type(frame.UpdateItems) == "function" then hooksecurefunc(frame, "UpdateItems", ns.Guard("hook search UpdateItems", BG.ApplySearch)) end
end

-- The game's own bag windows besides the combined bag (on Retail the reagent bag's; with Combined bag off, every
-- bag's) follow the same words: they all share the one BagItemSearchBox.
local function watchBagWindows()
  for i = 1, NUM_CONTAINER_FRAMES or 0 do
    local window = _G["ContainerFrame" .. i]
    if searchable(window) then hookSearch(window) end
  end
end

-- Search operators in the combined bag and the game's other bag windows, when the client has the calls they use
-- (Bags.Enable).
function BG.WatchSearch(frame)
  if not searchable(frame) then return end
  if type(hooksecurefunc) ~= "function" or type(C_Item) ~= "table" or type(C_Container) ~= "table" then return end
  hookSearch(frame)
  watchBagButtons()
  watchBagWindows()
end

-- The bank -------------------------------------------------------------------------------------

-- Per-frame state kept off the game's frames (Core/Events.lua, ns.FrameState): bank slots whose refresh is hooked.
local vgSearchHooked = ns.FrameState("vgSearchHooked")

-- One bank slot after the game set its match: with operators in the bank's box, ours decide.
local function markBankSlot(button)
  local tests = testsIn("BankItemSearchBox")
  if tests then mark(button, tests, button:GetBankTabID(), button:GetContainerSlotID()) end
end

-- Hooks a bank slot's own refresh once (the game refreshes one slot when an item in it is picked up or put down).
local function watchBankSlot(button)
  if vgSearchHooked[button] or type(button.Refresh) ~= "function" then return end
  vgSearchHooked[button] = true
  hooksecurefunc(button, "Refresh", ns.Guard("hook bank slot Refresh", markBankSlot))
end

-- The bank tab's slots after the game set their matches (a search, a refresh, a page or tab change).
function BG.ApplyBankSearch(panel)
  for button in panel:EnumerateValidItems() do
    watchBankSlot(button)
    markBankSlot(button)
  end
end

-- The BankPanelMixin calls the search words need, and those hooked when the client has them: a search, and a
-- page or tab change (new slots get their own hook; a refresh of every slot runs through those).
local BANK_CALLS = {
  needed = { "UpdateSearchResults", "EnumerateValidItems" },
  hooked = { "UpdateSearchResults", "GenerateItemSlotsForSelectedTab" },
}

-- Search operators in the bank too (Bags.Enable), when the client has the calls.
function BG.WatchBankSearch(panel)
  if type(hooksecurefunc) ~= "function" or type(C_Item) ~= "table" or type(C_Container) ~= "table" then return end
  for _, name in ipairs(BANK_CALLS.needed) do
    if type(panel[name]) ~= "function" then return end
  end
  for _, name in ipairs(BANK_CALLS.hooked) do
    if type(panel[name]) == "function" then hooksecurefunc(panel, name, ns.Guard("hook bank " .. name, BG.ApplyBankSearch)) end
  end
end
