-- Bags: turns on the client's combined bag (one window for every bag) when
-- the module's setting says so, and restyles it and the bank: flat themed panels, template art faded, square
-- item slots with thin borders in each item's quality color, and the search
-- boxes in the theme. The windows and their item buttons stay the client's
-- own, so using, dragging, searching and sorting items work exactly as
-- before; this module only changes how they look, and (Modules/BagSections.lua)
-- where the combined bag's slots sit: in sections by kind of item.

local ADDON, ns = ...
local L = ns.L

-- Per-frame state kept off the game's frames (Core/Events.lua, ns.FrameState).
local vgSkinned = ns.FrameState("vgSkinned")
local vgBorder = ns.FrameState("vgBorder")
local vgWell = ns.FrameState("vgBankWell")

local T = ns.Theme

local BG = ns.Module("Bags", {
  defaults = { combined = true, bank = true, sections = true, ribbon = true, town = true, categories = {} },
})

-- The combined bag's inner padding: its slots, section headers, Sort button and
-- money line sit this far inside the window's edges (a panel's inset inside a window, T.SPACE.col).
BG.PAD = T.SPACE.col
-- The Sort button's width and the space between it and the search box.
local SORT_W, SORT_GAP = 52, 6

-- Item button regions whose art is faded (the icon and texts stay). Not the
-- context overlay: the game dims items that don't match a search with it. On Retail also the bank
-- slot's Background and the combined bag's ItemSlotBackground (the Warband one pokes out past the border).
local ITEM_ART = ns.ClientData({
  forever = { "NormalTexture", "IconBorder" },
  retail = { "NormalTexture", "IconBorder", "Background", "ItemSlotBackground" },
})

-- The client's combined bag window, or nil if it doesn't have one.
local function combinedFrame()
  return _G.ContainerFrameCombinedBags
end

-- The client's CVar function by name (C_CVar's, or the old global), or nil.
local function cvarCall(name)
  local fn = C_CVar and C_CVar[name] or _G[name]
  return type(fn) == "function" and fn or nil
end

-- Sets the combinedBags CVar to value (a failing call is ignored).
local function setCombinedCVar(value)
  local set = cvarCall("SetCVar")
  if set then pcall(set, "combinedBags", value) end
end

-- This computer's own notes (VanguardDB.client, shared by every profile): the combinedBags value is
-- a game setting that outlives any profile, so the player's own value is kept here, not per profile.
local function clientNotes()
  return type(VanguardDB) == "table" and VanguardDB.client or {}
end

-- Keeps the player's own combinedBags value in the notes, only while the notes hold none (a value
-- read after Vanguard set it is not the player's).
local function keepPrior()
  local notes, get = clientNotes(), cvarCall("GetCVar")
  if notes.bagsPrior == nil and get then notes.bagsPrior = get("combinedBags") end
end

-- The player's own combinedBags value from the priors older versions kept in the profiles. A prior
-- that differs from the value its profile applied read the player's own; one that equals it may only
-- have read another profile's write. If two profiles applied opposite settings the save is ambiguous
-- and the first in name order wins, which is never worse than the first loaded winning.
local function legacyPrior()
  local any
  for _, name in ipairs(ns.ProfileNames()) do
    local bags = VanguardDB.profiles[name].Bags
    local prior = type(bags) == "table" and bags.prior
    if type(prior) == "string" then
      if prior ~= (bags.applied and "1" or "0") then return prior end
      any = any or prior
    end
  end
  return any
end

-- Clears the prior an older version kept, in every profile.
local function clearProfilePriors()
  for _, name in ipairs(ns.ProfileNames()) do
    local bags = VanguardDB.profiles[name].Bags
    if type(bags) == "table" then bags.prior = nil end
  end
end

-- Moves the priors older versions kept in the profiles into the notes, when the notes hold none.
local function adoptProfilePrior()
  local notes = clientNotes()
  if notes.bagsPrior == nil then notes.bagsPrior = legacyPrior() end
  clearProfilePriors()
end

-- Applies the combined setting to the client once: the first time, and again
-- only when the setting changes, so the player's own choice in the game's
-- options stands between. The player's value from before is kept for Disable.
local function syncCombined(settings)
  adoptProfilePrior()
  if settings.applied == settings.combined then return end
  keepPrior()
  settings.applied = settings.combined
  setCombinedCVar(settings.combined and "1" or "0")
end

-- The module switched off (Core/Modules.lua): the player's own bag layout comes back.
function BG.Disable(settings)
  adoptProfilePrior()
  local notes = clientNotes()
  if settings.applied == nil and notes.bagsPrior == nil then return end
  if notes.bagsPrior ~= nil then setCombinedCVar(notes.bagsPrior) end
  notes.bagsPrior, settings.applied = nil, nil
end

-- Whether any of r, g, b is a secret (never compared).
local function anySecret(r, g, b)
  return ns.IsSecret(r) or ns.IsSecret(g) or ns.IsSecret(b)
end

-- Whether the slot's border already shows r, g, b (nil r: the theme's border).
local function unchanged(button, r, g, b)
  local last = vgBorder[button]
  if last == nil or anySecret(r, g, b) then return false end
  if r == nil then return last == false end
  return last ~= false and last[1] == r and last[2] == g and last[3] == b
end

-- Whether r, g, b is the white the game paints a common item's border in (never asked of a secret colour).
local function isCommon(r, g, b)
  return r ~= nil and r >= 0.99 and g >= 0.99 and b >= 0.99
end

-- Paints the slot's border r, g, b (nil r: the theme's), only when that is a change. A common item keeps the theme's
-- border, so only an uncommon or better item stands out and a list of common goods reads as no grid of white boxes.
local function paintQuality(button, r, g, b)
  if not anySecret(r, g, b) and isCommon(r, g, b) then r, g, b = nil, nil, nil end
  if unchanged(button, r, g, b) then return end
  local rgb = r ~= nil and { r, g, b } or nil
  T.SetBorder(button, rgb)
  vgBorder[button] = rgb or false
  if anySecret(r, g, b) then vgBorder[button] = nil end
end

-- The game hides a slot's quality border with SetShown(false) when the slot has no color (empty,
-- or a gray item); the theme's border then. A hook on Hide does not see SetShown.
local function followShown(button, shown)
  if not shown then paintQuality(button, nil) end
end

-- Puts the item's quality color (the game sets it on its own border, which is
-- faded here) on Vanguard's border instead; no quality, the theme's border.
local function followQuality(button)
  local border = button.IconBorder
  if type(border) ~= "table" or type(hooksecurefunc) ~= "function" then return end
  hooksecurefunc(border, "SetVertexColor", ns.Guard("hook SetVertexColor", function(_, r, g, b) paintQuality(button, r, g, b) end))
  hooksecurefunc(border, "Hide", ns.Guard("hook Hide", function() paintQuality(button, nil) end))
  hooksecurefunc(border, "SetShown", ns.Guard("hook SetShown", function(_, shown) followShown(button, shown) end))
end

-- Fades an item button's slot art regions.
local function fadeItemArt(button)
  for _, key in ipairs(ITEM_ART) do
    local region = button[key] or (button["Get" .. key] and button["Get" .. key](button))
    if type(region) == "table" and region.SetAlpha then region:SetAlpha(0) end
  end
end

-- Fades an item button's slot art and gives it a thin border in its quality
-- color. Once per button: the game reuses its buttons and never undoes this.
-- A slot with no button yet (a bag window the game hasn't filled) is skipped.
local function skinItem(button)
  if type(button) ~= "table" or vgSkinned[button] then return end
  vgSkinned[button] = true
  fadeItemArt(button)
  local icon = button.icon or button.Icon
  if icon and icon.SetTexCoord then T.Crop(icon) end
  T.Panel(button, { inset = true, noBg = true, size = "square" })
  followQuality(button)
end
-- The same for other windows' item buttons (mail attachments, the equipment flyout...).
BG.SkinItem = skinItem

-- Skins every item button the window shows right now (a bag window's, or the
-- bank panel's pool) that isn't skinned yet.
local function skinItems(frame)
  local pool = frame.itemButtonPool
  if type(frame.EnumerateValidItems) == "function" then
    -- The combined bag yields (index, button); the bank's pool yields (button, true).
    for first, second in frame:EnumerateValidItems() do skinItem(type(second) == "table" and second or first) end
  elseif type(pool) == "table" and type(pool.EnumerateActive) == "function" then
    for button in pool:EnumerateActive() do skinItem(button) end
  end
end

-- The game's item search box in the theme, where it has one, its magnifier kept (T.EditBox alone fades it).
local function skinSearch(name)
  local box = _G[name]
  if type(box) == "table" and box.SetText then ns.GetModule("Windows").SkinSearch(box) end
end

-- Fades the gold-edged box art of the currency tracker the game hangs under the money line (Interface/AddOns/
-- Blizzard_TokenUI BackpackTokenFrame, its Border of ContainerFrameCurrencyBorderTemplate) when it sits in this bag, so the
-- currency line rests on the window's panel like the money line.
local function fadeTrackerBox(frame)
  local tracker = _G.BackpackTokenFrame
  if type(tracker) ~= "table" or tracker:GetParent() ~= frame or type(tracker.Border) ~= "table" then return end
  T.FadeRegions(tracker.Border)
end

-- Skins the window and its item buttons, on every show: the game windows' skin (its art and portrait
-- faded again in case the game restored them, a padded panel, the theme's close button set evenly in
-- its corner, the title font); slots already skinned are skipped. The money line in its coin box
-- (the combined bag's, and the backpack window's) goes in the theme font on the window's panel (the box's art faded).
function BG.SkinWindow(frame)
  ns.GetModule("Windows").Skin(frame)
  fadeTrackerBox(frame)
  ns.GetModule("Windows").SkinCoinBox(frame.MoneyFrame)
  skinItems(frame)
  skinSearch("BagItemSearchBox")
end

-- The bank's current tab: its item buttons in the theme (the window itself is skinned on show).
function BG.SkinBankItems()
  skinItems(_G.BankPanel)
  skinSearch("BankItemSearchBox")
end

-- The bank panel's own art on both clients (Mainline BankFrameTemplates.xml, BankPanelTemplate): the inset border round
-- the slot grid (NineSlice) and the shadow painted inside it (EdgeShadows). The window skin fades only the window's.
BG.BANK_ART = { "NineSlice", "EdgeShadows" }

-- One recess of Vanguard's where the bank's border was, once, on a frame at the panel's level (so the slots, made at
-- the levels above, draw over it), as the guild bank's grid has (GW.SkinBankGrid): the grid sits in a well with no
-- line round it, and the window's edge is the only hard one.
local function bankWell(panel)
  local border = panel.NineSlice
  if type(border) ~= "table" or vgWell[panel] then return end
  local well = CreateFrame("Frame", nil, panel)
  vgWell[panel] = well
  local level = ns.PlainNumber(panel:GetFrameLevel())
  if level then well:SetFrameLevel(level) end
  well:SetAllPoints(border)
  T.Panel(well, ns.GetModule("Windows").WELL)
end

-- A prompt the bank shows over its grid (a tab left to buy, a bank another character has open): its guild-bank
-- corner art faded, so its words sit in the well, its title in heading text, and its purchase line in the theme.
local function skinBankPrompt(prompt)
  local GW, cost = ns.GetModule("Windows"), type(prompt) == "table" and prompt.TabCostFrame or {}
  GW.FadeArt(prompt)
  GW.SkinTitle(type(prompt) == "table" and prompt.Title or nil)
  GW.SkinText(cost.TabCost, "label", "text")
  GW.SkinMoney(cost.MoneyDisplay)
  GW.SkinButton(cost.PurchaseButton)
end

-- The bank panel in the theme, once: its border and shadow faded for the well, the game's sort button on a control
-- tile with its picture kept, and its prompts.
function BG.SkinBankPanel(panel)
  if type(panel) ~= "table" or vgSkinned[panel] then return end
  vgSkinned[panel] = true
  local GW = ns.GetModule("Windows")
  GW.FadeParts(panel, BG.BANK_ART)
  bankWell(panel)
  GW.SkinPlate(panel.AutoSortButton)
  for _, prompt in ipairs(type(panel.Prompts) == "table" and panel.Prompts or {}) do skinBankPrompt(prompt) end
end

-- Skins the bank window and its item slots as the window opens or shows another tab.
local function skinBankWindow()
  ns.GetModule("Windows").Skin(_G.BankFrame)
  BG.SkinBankPanel(_G.BankPanel)
  BG.SkinBankItems()
end

-- What a client dresses in the bank besides the window and its slots, each fn(bank, panel) run once as the bank is
-- watched (Modules/RetailBank.lua on Retail: the warband bank's parts; Modules/ForeverBank.lua on WoW Forever: its page tabs,
-- bag slots and purchase line).
BG.BANK_PARTS = {}

-- The bank window and its slots, whenever it opens or shows another tab, and the client's own bank parts.
-- Returns false while the game has not made the bank window yet (it may load on demand).
local function watchBank()
  local bank, panel = _G.BankFrame, _G.BankPanel
  if type(bank) ~= "table" or type(panel) ~= "table" then return false end
  bank:HookScript("OnShow", ns.Guard("show bank window", skinBankWindow))
  if type(panel.GenerateItemSlotsForSelectedTab) == "function" and type(hooksecurefunc) == "function" then
    hooksecurefunc(panel, "GenerateItemSlotsForSelectedTab", ns.Guard("hook GenerateItemSlotsForSelectedTab", BG.SkinBankItems))
  end
  for _, watch in ipairs(BG.BANK_PARTS) do ns.Try("bank parts", watch, bank, panel) end
  if bank:IsShown() then ns.Try("skin bank window", skinBankWindow) end
  return true
end

-- A later try at watching the bank (a part of the game loaded, or the bank opened): done once it works.
local function retryWatchBank()
  if not watchBank() then return end
  ns.Off("ADDON_LOADED", retryWatchBank)
  ns.Off("BANKFRAME_OPENED", retryWatchBank)
end

-- Watches the bank now, or when the game makes it: when a part of the game loads or the bank first opens.
local function watchBankWhenMade()
  if watchBank() then return end
  ns.On("ADDON_LOADED", retryWatchBank)
  ns.On("BANKFRAME_OPENED", retryWatchBank)
end

-- Hides the game's sort button while it sits on the combined bag, where Vanguard's Sort takes its place. On
-- the backpack window of separate bags it is the game's own and the only sort there, so it stays.
local function hideOnCombined(game)
  if game:GetParent() == combinedFrame() then game:Hide() end
end

-- The game's own sort button, hidden again each time the game shows it on the combined bag (every update of
-- a bag's search row hands the button to that bag before showing it, so the hook sees where it sits).
local function hideGameSort()
  local game = _G.BagItemAutoSortButton
  if type(game) ~= "table" then return end
  hideOnCombined(game)
  if type(hooksecurefunc) == "function" then hooksecurefunc(game, "Show", ns.Guard("hook Show", hideOnCombined)) end
end

-- Puts the Sort button on the search row: right of the search box, or where the
-- game's own sort button sat (the padding inside the right edge) when the client has no such box.
local function placeSort(frame)
  local box = _G.BagItemSearchBox
  if type(box) == "table" then
    BG.sort:SetPoint("LEFT", box, "RIGHT", SORT_GAP, 0)
  else
    BG.sort:SetPoint("TOPRIGHT", frame, "TOPRIGHT", -BG.PAD, -34)
  end
end

-- Starts the game's search box the padding inside the window's left edge (the game left room there
-- for the bag's portrait, which the skin fades), when the game set it by its left side on the window's (and the
-- client shows where). The game's gamepad layout (Forever, ContainerFrameCombinedBagsMixin:SetSearchBoxPoint) also
-- anchors the box's right side to the window's, so all its points are cleared first and FitSearch sets its width.
local function alignSearch(frame, box)
  local point, rel, relPoint, _, y = ns.PlainPoint(box, 1)
  if rel ~= frame or not y or type(point) ~= "string" or not point:find("LEFT") or not relPoint:find("LEFT") then return end
  if box:GetNumPoints() > 1 then box:ClearAllPoints() end
  box:SetPoint(point, rel, relPoint, BG.PAD, y)
end

-- The game's backpack button in the bag window's top-right corner, when it shows there: the client
-- parents its GamepadBagBar (Blizzard_MainMenuBarBagButtons) to the window at the corner and, with no
-- gamepad, leaves that bar's backpack button showing.
-- The gamepad bar's backpack button and its bar, where the client has them.
local function gamepadBackpack()
  local bar = _G.GamepadBagBar
  local button = type(bar) == "table" and bar.BackpackButton
  if type(button) == "table" then return button, bar end
end

-- That button when it shows on the bag window.
local function backpackButton(frame)
  local button, bar = gamepadBackpack()
  if not button or bar:GetParent() ~= frame then return nil end
  return bar:IsShown() and button:IsShown() and button or nil
end

-- Whether the game's gamepad interface is on (InputUtil, where the client has it).
function BG.GamepadUI()
  return type(InputUtil) == "table" and type(InputUtil.IsGamepadUIEnabled) == "function" and InputUtil.IsGamepadUIEnabled() == true
end

-- Hides the gamepad bar's backpack button while the gamepad interface is off.
local function hideIdleBackpack(button)
  if not BG.GamepadUI() then button:Hide() end
end

-- The gamepad bar's backpack button, kept hidden without a gamepad (as its other bag buttons are): the client
-- leaves it showing in the bag window's top-right corner, over the search row, where it covered Sort. The bag
-- bar beside the menu has the same backpack. Hidden again whenever it shows (OnShow catches Show and SetShown
-- alike); with a gamepad it is the game's.
local function hideGamepadBackpack()
  local button = gamepadBackpack()
  if not button then return end
  hideIdleBackpack(button)
  button:HookScript("OnShow", ns.Guard("backpack button shown", hideIdleBackpack))
end

-- The room Sort leaves at the window's right edge: the padding, or the game's backpack button and the
-- gap left of it, so Sort sits beside that button, not under it.
local function rightRoom(frame)
  local button = backpackButton(frame)
  local left, right = button and button:GetLeft(), frame:GetRight()
  if not (left and right) then return BG.PAD end
  return math.max(BG.PAD, right - left + SORT_GAP)
end

-- Starts the game's search box at the left padding and narrows it so Sort, right of it, ends the padding
-- inside the window's right edge (left of the game's backpack button, when that shows in the corner). Not while the
-- client hides the box's anchoring: Sort, set beside it, cannot be measured then either.
function BG.FitSearch(frame)
  local box = _G.BagItemSearchBox
  if not BG.sort or type(box) ~= "table" or box:GetParent() ~= frame then return end
  alignSearch(frame, box)
  box:SetHeight(T.CONTROL_H)
  local _, _, _, left = ns.PlainPoint(box, 1)
  if box:GetNumPoints() > 0 and not left then return end
  box:SetWidth(frame:GetWidth() - rightRoom(frame) - BG.sort:GetWidth() - SORT_GAP - BG.ToolsWidth() - (left or 0))
end

-- The search box fitted each time the game sets up the bag's search row (it
-- gives the box its own width then), when the client has that call.
local function watchSearchRow(frame)
  if type(frame.UpdateSearchBox) ~= "function" or type(hooksecurefunc) ~= "function" then return end
  hooksecurefunc(frame, "UpdateSearchBox", ns.Guard("hook UpdateSearchBox", BG.FitSearch))
end

-- A Sort button beside the search box, if the client can sort bags; the game's own is hidden on the combined
-- bag only (separate bag windows keep it on the backpack, see hideOnCombined).
function BG.AddSort(frame)
  local sort = C_Container and C_Container.SortBags
  if type(sort) ~= "function" or BG.sort then return end
  BG.sort = ns.WidenToLabel(ns.DialogButton(frame, L["Sort"], SORT_W))
  BG.sort:SetHeight(T.CONTROL_H)
  placeSort(frame)
  BG.sort:SetScript("OnClick", ns.Guard("click sort bags", function() sort() end))
  hideGameSort()
  hideGamepadBackpack()
  watchSearchRow(frame)
  BG.AddTools(frame)
end

-- The combined bag's sections and its search words, and the bank's search words (Modules/BagSections.lua,
-- Modules/BagSearch.lua), with room in both search boxes for the words, and the search row's buttons and the
-- section headers (laid out again, out of combat) refitted after a live Text size change.
local function watchLayout(frame)
  T.OnChanged(ns.Guard("resize bag tools", function() BG.ResizeTools(frame) BG.SectionsChanged() end))
  BG.WatchSections(frame)
  BG.WatchOpen()
  BG.WatchHaul(frame)
  BG.WatchTown()
  BG.WatchPouches(frame)
  BG.WatchSearch(frame)
  if type(_G.BankPanel) == "table" then BG.WatchBankSearch(_G.BankPanel) end
  BG.WidenSearch("BagItemSearchBox")
  BG.WidenSearch("BankItemSearchBox")
end

-- Module entry point (Core/Modules.lua): the combined setting applied to the
-- client when it changes, the window skinned on every show, slots the game
-- adds (a bag swapped in) when it fills them, and its slots in sections.
function BG.Enable(settings)
  syncCombined(settings)
  if settings.bank then watchBankWhenMade() end
  local frame = combinedFrame()
  if not frame then return end
  BG.AddSort(frame)
  frame:HookScript("OnShow", ns.Guard("show bags window", BG.SkinWindow))
  if type(frame.UpdateItems) == "function" and type(hooksecurefunc) == "function" then
    hooksecurefunc(frame, "UpdateItems", ns.Guard("hook UpdateItems", skinItems))
  end
  watchLayout(frame)
end
