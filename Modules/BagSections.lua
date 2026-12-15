-- Bag sections (part of the Bags module): the combined bag's own item buttons sorted into sections: what you gained
-- since you last looked (Modules/BagHaul.lua), your own groups (Modules/BagCategories.lua), quest items, equipment,
-- consumables, trade goods, the rest, junk and the free slots. Modules/BagCards.lua lays them out as cards in two
-- columns. The buttons stay the game's, so using, dragging, search dimming, quality borders and item tooltips work as
-- before; only where they sit changes. Neither the bag window nor its item buttons are protected (ContainerFrame.xml
-- and ItemButtonTemplate.xml in wow-ui-source, forever and live: no protected or secure template), so the sections are
-- laid out in combat too: opened in a fight, the bag shows its cards rather than the game's grid. A switch under Bars
-- and bags gives back the plain grid.

local ADDON, ns = ...
local L = ns.L

-- Per-frame state kept off the game's frames (Core/Events.lua, ns.FrameState).
local vgSections = ns.FrameState("vgSections")

local T = ns.Theme
local BG = ns.GetModule("Bags")

-- The sections, in the order they're shown.
BG.SECTIONS = {
  { key = "fresh", label = L["Fresh loot"] }, { key = "quest", label = L["Quest items"] }, { key = "equipment", label = L["Equipment"] },
  { key = "consumables", label = L["Consumables"] }, { key = "trade", label = L["Trade goods"] },
  { key = "other", label = L["Other"] }, { key = "junk", label = L["Junk"] }, { key = "empty", label = L["Free space"] },
}

-- Item classes (Enum.ItemClass: Consumable 0, Weapon 2, Armor 4, Reagent 5,
-- Projectile 6, Tradegoods 7, Recipe 9, Questitem 12) and their sections; any other class is "other".
local CLASS_SECTION = {
  [0] = "consumables", [5] = "consumables", [6] = "consumables", [2] = "equipment", [4] = "equipment",
  [7] = "trade", [9] = "trade", [12] = "quest",
}

-- Items the client hasn't sent the info of yet (itemID -> true): they sit
-- under Other and move when it arrives.
BG.pending = {}
-- The special bags' empty-slot sections seen so far: their key ("empty:herb bag") -> header label.
BG.special = {}

-- Whether the slot holds a quest item (or one that starts a quest).
local function isQuestItem(bag, slot)
  local get = C_Container.GetContainerItemQuestInfo
  local q = type(get) == "function" and get(bag, slot)
  return type(q) == "table" and (q.isQuestItem == true or q.questID ~= nil)
end

-- The item's class id (Enum.ItemClass), or nil while the client doesn't know the item.
function BG.ClassOf(itemID)
  return ns.PlainNumber((select(6, C_Item.GetItemInfoInstant(itemID))))
end

-- The section of an item that is not in a category of yours: junk (gray), quest, or by the item's class;
-- an item not loaded yet goes to Other until it is.
local function builtIn(info, bag, slot)
  local quality = ns.PlainNumber(info.quality)
  if quality == 0 then return "junk" end
  if isQuestItem(bag, slot) then return "quest" end
  local class = BG.ClassOf(info.itemID)
  if quality and class then return CLASS_SECTION[class] or "other" end
  BG.pending[info.itemID] = true
  return "other"
end

-- The section of an empty slot: Free space in a bag that takes anything; in a bag that takes one kind of thing (a herb
-- bag, a quiver) that bag's own, "Free: herb bag", since the game won't put anything else there and says your bags
-- are full while those slots show.
local function emptySection(bag)
  local _, family = C_Container.GetContainerNumFreeSlots(bag)
  local kind = ns.BagKind(ns.PlainNumber(family) or 0)
  if not kind then return "empty" end
  local key = "empty:" .. kind
  BG.special[key] = ns.Format(L["Free: {kind}"], { kind = kind })
  return key
end

-- The section of what a slot holds: free space, fresh loot (BG.IsFresh), in town where it is going (BG.TownOf), one of
-- your categories, or a built-in section.
function BG.Classify(button)
  local bag, slot = button:GetBagID(), button:GetID()
  local info = C_Container.GetContainerItemInfo(bag, slot)
  if not info then return emptySection(bag) end
  if BG.IsFresh(bag, slot) then return "fresh" end
  return BG.TownOf(info) or BG.CategoryOf and BG.CategoryOf(info.itemID) or builtIn(info, bag, slot)
end

-- Whether the game marks this slot locked until the account is secured (its IsExtended).
local function locked(button)
  return type(button.IsExtended) == "function" and button:IsExtended() == true
end

-- Reading order: by bag, then slot, as the game's own grid reads, the locked slots after all the others
-- (the game's combined bag sorts them last).
local function readingOrder(a, b)
  local lockedA, lockedB = locked(a), locked(b)
  if lockedA ~= lockedB then return lockedB end
  local bagA, bagB = a:GetBagID(), b:GetBagID()
  if bagA ~= bagB then return bagA < bagB end
  return a:GetID() < b:GetID()
end

-- The window's item buttons in reading order, the fresh loot among them noted (BG.NoteFresh).
local function buttonsOf(frame)
  local list = {}
  for _, button in frame:EnumerateValidItems() do list[#list + 1] = button end
  table.sort(list, readingOrder)
  BG.NoteFresh(list)
  return list
end

-- The special bags' empty-slot sections that have buttons, by name: { key, label }.
local function specialSections(bySection)
  local list = {}
  for key, label in pairs(BG.special) do
    if bySection[key] then list[#list + 1] = { key = key, label = label } end
  end
  table.sort(list, function(a, b) return a.key < b.key end)
  return list
end

-- The sections that have buttons, in order: { key, label, buttons }; in town its cards first, the special bags'
-- empty slots last.
local function ordered(bySection)
  local list, all = {}, BG.town and BG.TownSections() or {}
  for _, s in ipairs(BG.CategorySections and BG.CategorySections() or {}) do all[#all + 1] = s end
  for _, s in ipairs(BG.SECTIONS) do all[#all + 1] = s end
  for _, s in ipairs(specialSections(bySection)) do all[#all + 1] = s end
  for _, s in ipairs(all) do
    if bySection[s.key] then list[#list + 1] = { key = s.key, label = s.label, buttons = bySection[s.key], preset = s.preset } end
  end
  return list
end

-- The buttons grouped into sections, and a signature of which section each
-- slot is in (the same signature: the same layout).
function BG.Group(buttons)
  local bySection, keys = {}, {}
  BG.TownBegin()
  for i, button in ipairs(buttons) do
    local key = BG.Classify(button)
    keys[i] = key
    bySection[key] = bySection[key] or {}
    table.insert(bySection[key], button)
  end
  return ordered(bySection), table.concat(keys, ",")
end

-- Whether the window shows cards now (BG.Place has laid them out over the game's grid).
function BG.Sectioned(frame)
  return vgSections[frame] ~= nil
end

-- Shows every slot of the window again (a folded card or free space hid some; the game shows them only as it opens).
local function showAllSlots(frame)
  for _, button in frame:EnumerateValidItems() do button:Show() end
end

-- The game's plain grid back (sections switched off): every slot shown, its own money line, size and layout.
function BG.PlainBag(frame)
  BG.HideHeaders()
  BG.HideMeter()
  if not vgSections[frame] then return end
  vgSections[frame] = nil
  showAllSlots(frame)
  frame:UpdateCurrencyFrames()
  frame:UpdateFrameSize()
  frame:UpdateItemLayout()
  BG.FitSearch(frame)
  BG.GivePouchesBack()
end

-- What the gray items in these slots sell for to a merchant, in copper (an item the client hasn't loaded adds
-- nothing). Grays in a group of yours count too: the merchant sells them all.
local function junkValue(buttons)
  local total = 0
  for _, button in ipairs(buttons) do
    local info = C_Container.GetContainerItemInfo(button:GetBagID(), button:GetID())
    local gray = info and ns.PlainNumber(info.quality) == 0
    local price = gray and ns.PlainNumber((select(11, C_Item.GetItemInfo(info.itemID))))
    total = total + (price or 0) * (gray and ns.PlainNumber(info.stackCount) or 1)
  end
  return total
end

-- The Junk card's count: its items and what the bags' grays sell for ("3 · 12s 40c"), the items alone when they sell
-- for nothing or the value would run past the title band.
local function paintJunkValue(list)
  local header, copper, count = BG.headers.junk, 0, 0
  if not header then return end
  for _, s in ipairs(list) do
    copper = copper + junkValue(s.buttons)
    if s.key == "junk" then count = #s.buttons end
  end
  header.count:SetText(copper > 0 and count .. " · " .. ns.GetModule("InfoStrip").ShortMoney(copper) or tostring(count))
  local room = header:GetWidth() - header.text:GetStringWidth() - T.SPACE.tight
  if header.count:GetStringWidth() > room then header.count:SetText(tostring(count)) end
end

-- Whether the bag is set to show its cards: the sections switch on and the game's gamepad interface off.
function BG.WantsCards()
  return ns.Settings("Bags", BG.defaults).sections and not BG.GamepadUI()
end

-- Sections in the open bag window (when switched on); a layout already showing the same sections is left
-- as it is. The Junk header's value is painted each time, as a stack can change without moving a section.
-- With the game's gamepad interface on, the bag stays the game's plain grid (its per-bag tiles and collapsed
-- bags are laid out by the game), read at every layout, as with the switch off. So it does when the
-- sections would not fit the screen (BG.FitsScreen).
function BG.LayOutSections(frame)
  if not BG.WantsCards() then return BG.PlainBag(frame) end
  if not frame:IsShown() then return end
  local list, sig = BG.Group(buttonsOf(frame))
  if not BG.FitsScreen(frame, list) then return BG.PlainBag(frame) end
  if sig ~= vgSections[frame] then
    vgSections[frame] = sig
    BG.Place(frame, list)
  end
  paintJunkValue(list)
end

-- Lays the sections out again in the bag window, in combat as out of it (see the file's header).
function BG.RefreshSections()
  BG.LayOutSections(BG.sectionFrame)
end

-- The game laid out its plain grid again (the window opened): the sections go back over it at once.
function BG.AfterGameLayout(frame)
  vgSections[frame] = nil
  BG.RefreshSections()
end

-- The client sent an item's info: an item waiting under Other moves to its section.
local function itemLoaded(_, itemID)
  if not BG.pending[itemID] then return end
  BG.pending[itemID] = nil
  BG.RefreshSections()
end

-- The sections switch or your categories changed: sections at once (laid out again even with the
-- same items, as a category's place may have moved: the shown layout is marked stale, not cleared,
-- since PlainBag puts the grid back only over sections), or the plain grid back.
function BG.SectionsChanged()
  local frame = BG.sectionFrame
  if not frame then return end
  if vgSections[frame] then vgSections[frame] = "changed" end
  BG.RefreshSections()
end

-- Whether the client has the item calls the sections classify with.
local function itemAPI()
  return type(C_Container) == "table" and type(C_Container.GetContainerItemInfo) == "function"
    and type(C_Container.GetContainerNumFreeSlots) == "function"
    and type(C_Item) == "table" and type(C_Item.GetItemInfoInstant) == "function"
end

-- The bag window's calls the sections use (ContainerFrameCombinedBagsMixin).
local FRAME_CALLS = {
  "UpdateItemLayout", "UpdateItems", "UpdateFrameSize", "UpdateCurrencyFrames",
  "CalculateWidth", "GetPaddingWidth", "GetPaddingHeight", "GetColumns",
}

-- Whether the client's bag window can be laid out in sections.
local function canSection(frame)
  if not (itemAPI() and type(hooksecurefunc) == "function" and type(frame.MoneyFrame) == "table") then return false end
  for _, name in ipairs(FRAME_CALLS) do
    if type(frame[name]) ~= "function" then return false end
  end
  return true
end

-- Keeps the sectioned bag on the screen: the sections can make it taller than the game's smallest scale (0.75)
-- fits on a short canvas, which would push its title and Sort button past the top. A call on the game's frame,
-- once (not in fitWindow, which runs on every layout), in a fight too; a frame the client protects then waits.
function BG.KeepOnScreen(frame)
  if ns.FrameWaits(frame) then return ns.OutOfCombat(function() frame:SetClampedToScreen(true) end, "bag clamp") end
  frame:SetClampedToScreen(true)
end

-- Sections in the combined bag window (Bags.Enable): after the game lays out
-- its grid or fills its slots, and when an item's info arrives, the sections are
-- laid out again; when the game puts its money line back, it gets the padding again.
function BG.WatchSections(frame)
  if not canSection(frame) then return end
  BG.sectionFrame = frame
  BG.KeepOnScreen(frame)
  hooksecurefunc(frame, "UpdateItemLayout", ns.Guard("hook UpdateItemLayout", BG.AfterGameLayout))
  hooksecurefunc(frame, "UpdateItems", ns.Guard("hook UpdateItems", BG.RefreshSections))
  hooksecurefunc(frame, "UpdateCurrencyFrames", ns.Guard("hook UpdateCurrencyFrames", BG.PadMoney))
  ns.On("ITEM_DATA_LOAD_RESULT", itemLoaded)
end
