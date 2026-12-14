-- Auction helper, pinned searches and items brought in (Modules/AuctionSearch.lua holds the search and the Lists
-- pane, Modules/AuctionShop.lua the lists): the tidier Lists pane of round four's auction ideas.
--   * Pin, on the search's heading line, keeps the search on the bar (its name, level range, category and Usable only)
--     as an entry in the Lists pane, under Search: a click runs it again, the right button unpins it. At most
--     AH.MAX_PINS, kept for the account; the same search is pinned once.
--   * An item shift-clicked (from the bags, a link in chat, a tooltip) while the Search page shows, or dragged onto the
--     Lists pane or the card, comes to Vanguard's page: on a shopping list it is added to that list, anywhere else
--     its name is searched. The shift-click is the game's own ChatFrameUtil.InsertLink, hooked after it runs (nothing
--     of the game's is replaced), and only taken when no chat box or other box has the typing, so a link meant for
--     chat stays chat's.
--
-- Standing rules here: every search goes through AH.StartSearch (AH.Queue); nothing is written to the game's frames;
-- nothing posts or buys.

local ADDON, ns = ...
local L = ns.L

local AP = ns.AuctionPrices
local AH = ns.GetModule("AuctionHelper")

-- How many searches can be pinned, the pane key a pin's entry starts with, and the Pin button's width.
AH.MAX_PINS, AH.PIN_KEY, AH.PIN_W = 10, "\1pin", 50

-- Pins ---------------------------------------------------------------------------------------------

-- The pinned searches, oldest first (VanguardDB.ah.pins, kept for the account), each { text, minLevel, maxLevel,
-- category, usable }.
function AH.Pins()
  local store = AP.Store()
  store.pins = type(store.pins) == "table" and store.pins or {}
  return store.pins
end

-- The name of the category at a path in the game's table, nil for all.
local function categoryName(path)
  for _, choice in ipairs(AH.CategoryChoices()) do
    if choice[1] == path and path ~= AH.ALL_CATEGORIES then return choice[2] end
  end
end

-- A pin's name in the pane: its text, else its category, else "Search"; its level range after it ("Linen 10-20").
function AH.PinName(pin)
  local name = pin.text ~= "" and pin.text or categoryName(pin.category) or L["Search"]
  if not (pin.minLevel or pin.maxLevel) then return name end
  return ns.Format(L["{name} {from}-{to}"], { name = name, from = pin.minLevel or 1, to = pin.maxLevel or AH.MAX_LEVEL })
end

-- The pinned searches as pane entries, each with its place as `pin`.
function AH.PinEntries()
  local out = {}
  for i, pin in ipairs(AH.Pins()) do out[i] = { key = AH.PIN_KEY .. i, name = AH.PinName(pin), count = 0, pin = i } end
  return out
end

-- The search on the bar as a pin.
local function barPin(bar)
  return { text = bar.name:GetText() or "", minLevel = AH.TypedLevel(bar.minLevel), maxLevel = AH.TypedLevel(bar.maxLevel),
    category = AH.searchCategory, usable = AH.searchUsable or nil }
end

-- Whether two pins are the same search.
local function samePin(a, b)
  return a.text == b.text and a.minLevel == b.minLevel and a.maxLevel == b.maxLevel and a.category == b.category and a.usable == b.usable
end

-- Pin: the search on the bar joins the pinned ones (chat says so), unless it is pinned already or there are AH.MAX_PINS.
function AH.PinSearch()
  local pins, pin = AH.Pins(), barPin(AH.shopCard.finder)
  for _, old in ipairs(pins) do
    if samePin(old, pin) then return ns.Chat(ns.Format(L["{name} is pinned already."], { name = AH.PinName(pin) })) end
  end
  local full = L["Vanguard keeps at most {count} pinned searches: unpin one first (right-click it in the Lists pane)."]
  if #pins >= AH.MAX_PINS then return ns.Chat(ns.Format(full, { count = AH.MAX_PINS })) end
  pins[#pins + 1] = pin
  ns.Chat(ns.Format(L["Pinned {name} in the Lists pane: click it to search again, right-click to unpin."], { name = AH.PinName(pin) }))
  AH.PaintShop()
end

-- Pin i unpinned (chat says which).
function AH.Unpin(i)
  local pins = AH.Pins()
  if not pins[i] then return end
  local pin = table.remove(pins, i)
  ns.Chat(ns.Format(L["Unpinned {name}."], { name = AH.PinName(pin) }))
  AH.PaintShop()
end

-- Pin i run: its search put on the bar, the search shown, and sent through the queue.
function AH.RunPin(i)
  local pin, bar = AH.Pins()[i], AH.shopCard.finder
  if not pin then return end
  bar.name:SetText(pin.text)
  bar.minLevel:SetText(pin.minLevel and tostring(pin.minLevel) or "")
  bar.maxLevel:SetText(pin.maxLevel and tostring(pin.maxLevel) or "")
  AH.searchCategory, AH.searchUsable = pin.category or AH.ALL_CATEGORIES, pin.usable == true
  AH.PickEntry(AH.SEARCH)
  AH.StartSearch()
end

-- The Pin button at the right of the search's heading line (a toolbar button, as the list's are; AH.ToolButton puts it on
-- the body it is handed, here the search page).
function AH.BuildPin(f)
  f.pin = AH.ToolButton({ body = f }, L["Pin"], function() AH.PinSearch() end, AH.PIN_W)
end

-- Items brought in -----------------------------------------------------------------------------------

-- An item's name from its link: the client's, else the link's own bracketed text.
local function linkName(link)
  return C_Item.GetItemInfo(link) or link:match("%[(.-)%]")
end

-- The name searched: on the bar with the bar's other filters cleared (a level range or category left from an
-- earlier search would hide the item), the search shown, and sent.
local function searchName(name)
  local bar = AH.shopCard.finder
  bar.name:SetText(name)
  bar.minLevel:SetText("")
  bar.maxLevel:SetText("")
  AH.searchCategory, AH.searchUsable = AH.ALL_CATEGORIES, false
  AH.PickEntry(AH.SEARCH)
  AH.StartSearch()
end

-- An item brought to the page (shift-clicked or dropped): added to the shopping list shown, else its name searched.
-- True when it was taken.
function AH.TakeLink(link)
  local name = type(link) == "string" and link:find("item:", 1, true) and linkName(link)
  if not name then return false end
  local list = AH.ListInUse()
  if not list then searchName(name) return true end
  if AH.AddEntry(link, list) then ns.Chat(ns.Format(L["Added {item} to {list}."], { item = name, list = list })) end
  return true
end

-- Whether a box other than the search's own name box has the typing (a macro, a profession's search, the game's own).
local function typingElsewhere()
  local focus = type(GetCurrentKeyBoardFocus) == "function" and GetCurrentKeyBoardFocus() or nil
  return focus ~= nil and focus ~= AH.shopCard.finder.name
end

-- Whether a shift-click's link is the page's: the Search page shows and no chat box (or other box but the search's
-- own name box) has the typing, so the game's own InsertLink sent it nowhere of its own.
local function linkIsOurs()
  if not (AH.hostPage == AH.LISTS and AH.shopCard) then return false end
  return ChatFrameUtil.GetActiveWindow() == nil and not typingElsewhere()
end

-- The game's InsertLink ran (a shift-click on an item, anywhere): the link is taken while it is the page's.
local function onInsertLink(link)
  if linkIsOurs() then AH.TakeLink(link) end
end

-- Hooks the game's ChatFrameUtil.InsertLink once (after it runs; nothing of the game's is replaced).
function AH.HookLinks()
  if AH.linksHooked or type(ChatFrameUtil) ~= "table" or type(ChatFrameUtil.InsertLink) ~= "function" then return end
  AH.linksHooked = true
  hooksecurefunc(ChatFrameUtil, "InsertLink", ns.Guard("auction shift-click", onInsertLink))
end

-- An item dropped on the page: the cursor's item goes back to its bag and comes to the page (AH.TakeLink).
function AH.TakeDrop()
  local kind, _, link = GetCursorInfo()
  if kind ~= "item" then return end
  ClearCursor()
  AH.TakeLink(link)
end

-- A row of Vanguard's takes an item dropped on it, or clicked onto it while the cursor holds one (the row's own click
-- runs only with nothing on the cursor).
local function rowTakesItems(r)
  r:SetScript("OnReceiveDrag", ns.Guard("auction item dropped", AH.TakeDrop))
  local click = r:GetScript("OnClick")
  r:SetScript("OnClick", ns.Guard("click auction row", function(self, ...)
    if GetCursorInfo() == "item" then return AH.TakeDrop() end
    click(self, ...)
  end))
end

-- A frame of Vanguard's (and its rows) takes items dropped on it; the frame takes the mouse so a drop reaches it.
function AH.AcceptDrops(frame, rows)
  frame:EnableMouse(true)
  frame:SetScript("OnReceiveDrag", ns.Guard("auction item dropped", AH.TakeDrop))
  for _, r in ipairs(rows or {}) do rowTakesItems(r) end
end
