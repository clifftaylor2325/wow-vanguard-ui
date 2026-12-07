-- Game windows, town group: Stable, trainer, side dress-up, stack split, coin pickup, separate bags, loot dialogs, icon pickers, stopwatch,
-- and the inside of the merchant window (its rows, buttons and money lines), in the Vanguard look. Filled by stream S2 of
-- docs/handoff/RESKIN-PLAN.md; registers with GW.Add (Modules/Windows.lua) at file scope, so the windows are watched at login.

local ADDON, ns = ...

-- Per-frame state kept off the game's frames (Core/Events.lua, ns.FrameState).
local vgBagItems = ns.FrameState("vgBagItems")
local vgMerchant = ns.FrameState("vgMerchant")
local vgPlayers = ns.FrameState("vgPlayers")

local T = ns.Theme

local GW = ns.GetModule("Windows")

-- Sizes the windows below use, named here rather than written into the code.
local TOWN = {
  -- How many rows a page of the merchant window has (MerchantItem1-12, MerchantItemTemplate: a slot plate, a name plate,
  -- the name, an item button, a price and a token price); the buyback slot under them has the same parts.
  MERCHANT_ITEMS = 12,
  -- The height of the field the typed amount sits in (the stack split and coin pickup).
  AMOUNT_FIELD_HEIGHT = 24,
}

-- Helpers shared by the windows below -------------------------------------------------------------

-- Themes each button named in names that this client has.
local function namedButtons(names)
  for _, name in ipairs(names) do
    local button = _G[name]
    if type(button) == "table" and button.GetRegions then T.Button(button) end
  end
end

-- Puts the theme font (colour left as the game set it) on each font string of a frame named in keys.
local function keyFonts(frame, keys, role)
  for _, key in ipairs(keys) do
    local fs = frame[key]
    if type(fs) == "table" and fs.SetFont then T.Text(fs, role, false) end
  end
end

-- Fades each part of a frame named in keys, whole (a frame with all it holds, or a texture), by alpha.
local function fadeWhole(frame, keys)
  for _, key in ipairs(keys) do
    local part = frame[key]
    if type(part) == "table" and part.SetAlpha then part:SetAlpha(0) end
  end
end

-- Stable --------------------------------------------------------------------------------------------

-- The art of the pet scene (its background, its inset frame and its shadow overlay): faded whole. The pet's drop
-- shadow under the model (PetShadow) stays: it is part of how the model stands.
local STABLE_ART = { "Background", "Inset", "PetModelSceneShadow" }
-- The stable's texts the game draws in gold: the pet's level line, the slot caption and the Costs label.
local STABLE_GOLD = { "PetStableLevelText", "PetStableSlotText", "PetStableCostLabel" }
-- The loyalty line under the pet's level, white in the game.
local STABLE_WHITE = { "PetStableLoyaltyText" }
-- The pet slots (the current pet and two stabled ones).
local STABLE_SLOTS = { "PetStableCurrentPet", "PetStableStabledPet1", "PetStableStabledPet2" }
-- The two rules across the window (above and below the pet model), each a texture on a frame of its own.
local STABLE_DIVIDERS = { "TopDividerFrame", "BottomDividerFrame" }
-- The slot art that stays on a pet slot: the lock, the generic pet picture and the current pet's glow.
local SLOT_KEEP = { "lockIcon", "genericPetIcon", "currentGlow" }

-- The slot tiles already dressed (pet slots and selector tiles) and the footer panels already made, by frame.
local vgSlotTiles = ns.FrameState("vgSlotTiles")
local vgStableFoot = ns.FrameState("vgStableFoot")

-- The pet scene: its art faded and an inset panel behind the model, its zoom and rotate buttons themed.
local function styleStableScene(scene)
  if type(scene) ~= "table" then return end
  fadeWhole(scene, STABLE_ART)
  T.Panel(scene, GW.WELL)
  GW.SkinModelControls(scene)
end

-- The captions over the pet slots (the game's gold) and the stable's other texts, in the theme font and the text colour.
local function styleStableCaptions()
  GW.TextNamed(STABLE_GOLD, "label", "text")
  GW.TextNamed(STABLE_WHITE, "label", false)
  for _, name in ipairs(STABLE_SLOTS) do GW.SkinText(GW.Part(_G, name .. ".Text"), "small", "text") end
end

-- What a pet slot keeps when its art is faded: its icon, the lock, generic pet and glow, and the checked mark that
-- says which pet the model shows.
local function slotKeep(button)
  local keep = GW.KeepKeys(button, SLOT_KEEP)
  local icon, checked = _G[(button:GetName() or "") .. "IconTexture"], type(button.GetCheckedTexture) == "function" and button:GetCheckedTexture()
  if type(icon) == "table" then keep[icon] = true end
  if type(checked) == "table" then keep[checked] = true end
  return keep
end

-- One slot-style tile (a pet slot, a selector tile) as a quiet slot: its rims faded, the parts keepOf(button) returns
-- kept, its accent edge following the mouse. Once per tile; keepOf runs only after the frame check, as a button name
-- is read from the button.
local function dressSlotTile(button, keepOf)
  if type(button) ~= "table" or not button.GetRegions or not button.HookScript or vgSlotTiles[button] then return end
  vgSlotTiles[button] = true
  T.FadeRegions(button, keepOf(button))
  T.Slot(button, { quiet = true })
  T.SlotStates(button)
end

-- Where the foot sits: hung T.SPACE.tight under the model's recess with the same left and right edges (the strip the game
-- sank it with starts 2 units left of the recess and 2 under it), its bottom on the strip's; with no model, the strip's rect.
local function placeStableFoot(foot, strip, scene)
  if type(scene) ~= "table" or not scene.GetPoint then
    foot:SetPoint("TOPLEFT", strip, "TOPLEFT")
    return foot:SetPoint("BOTTOMRIGHT", strip, "BOTTOMRIGHT")
  end
  foot:SetPoint("TOPLEFT", scene, "BOTTOMLEFT", 0, -T.SPACE.tight)
  foot:SetPoint("TOPRIGHT", scene, "BOTTOMRIGHT", 0, -T.SPACE.tight)
  foot:SetPoint("BOTTOM", strip, "BOTTOM")
end

-- The window's foot (the slots, the purchase button, the money): the art strip the game sank it with replaced by a
-- recess (a well, as the model's above it) on a frame of its own at the window's level (a level the client hides is not
-- copied), so everything the window holds draws over it.
local function styleStableFoot(frame)
  local strip = frame.insideFrameBottom
  if type(strip) ~= "table" or not strip.GetPoint or vgStableFoot[frame] then return end
  local foot = CreateFrame("Frame", nil, frame)
  vgStableFoot[frame] = foot
  local level = ns.PlainNumber(frame:GetFrameLevel())
  if level then foot:SetFrameLevel(level) end
  placeStableFoot(foot, strip, frame.modelScene)
  T.Panel(foot, GW.WELL)
end

-- One of the stable's rules (a divider texture on a frame of its own) as one pixel of divider; a rule the client lacks is skipped.
local function stableRule(box)
  local rule = type(box) == "table" and box.horzDivider
  if type(rule) == "table" and rule.SetAlpha then T.Divider(rule) end
end

-- The pet's level, slots, rules and money lines: the three slots as tiles, the two rules as one pixel of divider, the
-- money lines (the player's in a coin box, the slot's cost beside the Costs label) in the theme font.
local function styleStableParts(frame)
  for _, name in ipairs(STABLE_SLOTS) do dressSlotTile(_G[name], slotKeep) end
  GW.EachKey(frame, STABLE_DIVIDERS, stableRule)
  GW.SkinCoinBox(_G.PetStableMoneyFrame)
  GW.SkinMoney(_G.PetStableCostMoneyFrame)
  styleStableFoot(frame)
end

-- The pet stable (hunters): the window skin, its pet scene, experience bar, purchase button, slots and texts.
function GW.SkinStable(frame)
  GW.Skin(frame)
  styleStableScene(frame.modelScene)
  GW.SkinBar(frame.expBar)
  GW.SkinText(GW.Part(frame, "expBar.Text"), "number", false)
  GW.EachKey(frame, { "purchaseButton" }, GW.SkinButton)
  styleStableCaptions()
  styleStableParts(frame)
end

if ns.IsForever() then GW.Add("town", { "PetStableFrame" }, GW.SkinStable) end

-- Trainer -------------------------------------------------------------------------------------------

-- A skill row's text parts, in the theme font: the name, the requirements, the name's side note and (Forever's
-- pet skills) the price in training points.
local TRAINER_ROW_TEXTS = { "name", "subText", "nameSubText", "alternateCost" }
-- The three pieces of a category header row's plate (faded; its label and fold icon stay).
local TRAINER_PLATE = { "LeftPiece", "RightPiece", "CenterPiece" }
-- What a skill row keeps of its art: the skill's icon, the lock on it and the grey shade over a skill you cannot learn.
local TRAINER_KEEP = { "icon", "lock", "disabledBG" }

-- The trainer's own row initialisers already hooked, by function name.
local trainerHooked = {}

-- What a skill row's art fade leaves: its icon, lock and shade, and the layers the row primitive drew.
local function skillKeep(row)
  local keep = GW.KeepKeys(row, TRAINER_KEEP)
  for _, part in pairs(T.RowParts(row) or {}) do
    if type(part) == "table" then keep[part] = true end
  end
  return keep
end

-- The row's selected look follows the game's own selection: its selected strip (faded here) is shown while it is the
-- chosen skill, and the game shows or hides it each time it fills the row. A hidden answer is not chosen.
local function followSelection(row)
  local mark = row.selectedTex
  T.SelectRow(row, type(mark) == "table" and mark.IsShown ~= nil and ns.IsTrue(mark:IsShown()))
end

-- A skill row's plate and hover strip faded (the game's normal and highlight textures, which a button keeps apart).
local function fadePlates(row)
  for _, getter in ipairs({ "GetNormalTexture", "GetHighlightTexture" }) do
    local plate = type(row[getter]) == "function" and row[getter](row)
    if type(plate) == "table" then plate:SetAlpha(0) end
  end
end

-- A skill row as a selectable theme row: its art faded (icon, lock and unavailable shade kept), its price and texts in the
-- theme, its selected look following the game's.
local function dressSkillRow(row)
  T.Row(row)
  T.FadeRegions(row, skillKeep(row))
  fadePlates(row)
  GW.SkinMoney(row.money)
  keyFonts(row, TRAINER_ROW_TEXTS, "small")
  followSelection(row)
end

-- A category header row (a list of skills' group): its plate faded, its label a section head that stays one when the game's
-- hover swaps the label's font object (a SetFontObject on the label, whichever way the game wires the hover scripts).
local function dressCategoryRow(row)
  fadeWhole(row, TRAINER_PLATE)
  GW.SkinSection(row.Label)
  GW.HookAfter(row.Label, "SetFontObject", GW.SkinSection)
end

-- One row of the trainer list: a category header or a skill. Safe to run again, as the game fills a row each time.
local function dressTrainerRow(row)
  if type(row) ~= "table" then return end
  if type(row.Label) == "table" then dressCategoryRow(row) else dressSkillRow(row) end
end

-- Runs fn(row) after one of the trainer's row initialisers (globals of the game's: it fills a row's text, price, selected
-- strip and label after the list has acquired it), once per function; a client without it is skipped.
local function afterTrainerInit(name, fn)
  if trainerHooked[name] or type(_G[name]) ~= "function" or type(hooksecurefunc) ~= "function" then return end
  trainerHooked[name] = true
  hooksecurefunc(name, ns.Guard("hook " .. name, fn))
end

-- A frame that is only art in the game (an inset): its art faded and a dark panel in its place.
local function insetPanel(part)
  if type(part) ~= "table" or not part.GetRegions then return end
  T.FadeRegions(part)
  fadeWhole(part, { "NineSlice" })
  T.Panel(part, GW.WELL)
end

-- The profession rank bar at the top left: a flat inset track with the theme's bar texture in the accent, its numbers in
-- the theme font.
local function styleTrainerBar(bar)
  if type(bar) ~= "table" or not bar.SetStatusBarTexture then return end
  GW.SkinProgress(bar)
  T.BarColor(bar, "accent")
  GW.SkinText(bar.rankText, "small", false)
end

-- The window's foot and top: the player's money in the theme font (the pet trainer's training points in its place), the
-- rank bar, the filter button and the scroll bar.
local function styleTrainerParts(frame)
  GW.SkinMoney(frame.money)
  GW.SkinText(GW.Part(frame, "trainingPoints.text"), "small", "text")
  styleTrainerBar(_G.ClassTrainerStatusBar)
  GW.EachKey(frame, { "FilterDropdown" }, GW.SkinButton)
  GW.EachKey(frame, { "FilterDropdown" }, GW.SkinFilterReset)
  if type(frame.ScrollBar) == "table" then T.ScrollBar(frame.ScrollBar) end
end

-- The class trainer: the window skin, its backdrop and money plate faded, the lower inset a dark panel, the filter
-- button, scroll bar, rank bar and money line in the theme, and its rows: the list's, the profession step above it,
-- and each one again as the game fills it (Vanguard's Train all, beside Train, is already themed).
function GW.SkinTrainer(frame)
  GW.Skin(frame)
  GW.FadeParts(frame, { "BG" })
  GW.FadeNamed({ "ClassTrainerFrameMoneyBg" })
  insetPanel(frame.bottomInset)
  styleTrainerParts(frame)
  GW.WatchRows(frame.ScrollBox, dressTrainerRow)
  dressTrainerRow(frame.skillStepButton)
  afterTrainerInit("ClassTrainerFrame_InitServiceButton", dressTrainerRow)
  afterTrainerInit("ClassTrainerFrame_InitCategoryButton", dressTrainerRow)
end

GW.AddButtons("ClassTrainerFrame", { "ClassTrainerTrainButton" })
GW.AddOnDemand("town", "Blizzard_TrainerUI", { "ClassTrainerFrame" }, GW.SkinTrainer)

-- Dress-up, stack split, coin pickup ----------------------------------------------------------------

-- The side dress-up window's art: parts by key, and the textures the game names.
local DRESSUP_ART = { "BGTopLeft", "BGBottomLeft" }
local DRESSUP_NAMED = { "SideDressUpFrameTop", "SideDressUpFrameBackgroundTop", "SideDressUpFrameBackgroundBot" }
-- The stack split window's art (the money plates, and its glow).
local SPLIT_ART = { "SingleItemSplitBackground", "MultiItemSplitBackground", "FrameGlow" }
-- The coin pickup window's coin icons (kept) and its buttons.
local COIN_ICONS = { "CoinPickupGoldIcon", "CoinPickupSilverIcon", "CoinPickupCopperIcon" }
local COIN_BUTTONS = { "CoinPickupOkayButton", "CoinPickupCancelButton" }

-- The close cross in the window's standard corner on the panel (the game sets it by its centre, which GW.PlaceControls
-- leaves alone) and the model's recess lowered below the control row, so the cross no longer sits across the recess's
-- top-right corner (cross x -25..-5, y -6..-26; recess corner -11, -13): the recess loses 13 units of height.
local function clearSideDressUpCorner(frame)
  local close = frame.CloseButton or _G.SideDressUpFrameCloseButton
  if type(close) == "table" and close.SetPoint then T.PlaceClose(close, frame, nil, GW.PanelPad(frame)) end
  GW.SetOffset(frame.ModelScene, "TOPLEFT", nil, -(T.CONTROL.inset + T.CONTROL.tile / 2 + T.SPACE.tight - GW.PAD))
end

-- The side dress-up window (beside the auction house and merchant): the window skin, the game's
-- plates faded, the model on an inset below the close cross, the Reset and model buttons in the theme.
function GW.SkinSideDressUp(frame)
  GW.Skin(frame)
  GW.FadeParts(frame, DRESSUP_ART)
  GW.FadeNamed(DRESSUP_NAMED)
  GW.EachKey(frame, { "ResetButton" }, GW.SkinButton)
  GW.InsetPanel(frame.ModelScene)
  clearSideDressUpCorner(frame)
  GW.SkinModelControls(frame.ModelScene)
end

-- Each amount field made for a window (a border-only inset between the arrows; the amount is a font string
-- on the window, so a filled field would draw over it).
local vgAmountFields = ns.FrameState("vgAmountFields")

-- The field the typed amount sits in, between a window's two arrows: a thin inset border in a control's look (its
-- small corners and soft edge, round whatever the Corners setting says, as an edit box is), made once.
local function amountField(frame, left, right)
  if type(left) ~= "table" or type(right) ~= "table" or not frame.CreateTexture then return end
  if vgAmountFields[frame] then return end
  local field = CreateFrame("Frame", nil, frame)
  field:SetPoint("LEFT", left, "RIGHT", 0, 0)
  field:SetPoint("RIGHT", right, "LEFT", 0, 0)
  field:SetHeight(TOWN.AMOUNT_FIELD_HEIGHT)
  T.Panel(field, { inset = true, noBg = true, noSheen = true, control = true })
  vgAmountFields[frame] = field
end

-- The stack split window: the window skin, its money plates and glow faded, the arrows keep their
-- arrow, Okay and Cancel in the theme, the amount in the theme font with a field round it, and the stack
-- count line in the text colour.
function GW.SkinStackSplit(frame)
  GW.Skin(frame)
  fadeWhole(frame, SPLIT_ART)
  GW.EachKey(frame, { "OkayButton", "CancelButton" }, GW.SkinButton)
  GW.SkinArrow(frame.LeftButton, "left")
  GW.SkinArrow(frame.RightButton, "right")
  amountField(frame, frame.LeftButton, frame.RightButton)
  keyFonts(frame, { "StackSplitText" }, "number")
  if type(frame.StackItemCountText) == "table" and frame.StackItemCountText.SetFont then
    T.Text(frame.StackItemCountText, "number", "text")
  end
end

-- The coins window the money frame opens: a panel, its plate faded (the coin icons stay), the buttons themed,
-- the typed figure and its label in the theme font with a field round the figure.
function GW.SkinCoinPickup(frame)
  T.Panel(frame, { shadow = true, alpha = T.ALPHA.dialog })
  local keep = {}
  for _, name in ipairs(COIN_ICONS) do GW.KeepAlso(keep, _G[name]) end
  T.FadeRegions(frame, keep)
  namedButtons(COIN_BUTTONS)
  GW.SkinGlyph(_G.CoinPickupLeftButton)
  GW.SkinGlyph(_G.CoinPickupRightButton)
  amountField(frame, _G.CoinPickupLeftButton, _G.CoinPickupRightButton)
  GW.TextNamed({ "CoinPickupText", "CoinPickupLabel" }, "number", false)
end

GW.Add("town", { "SideDressUpFrame" }, GW.SkinSideDressUp)
GW.Add("town", { "StackSplitFrame" }, GW.SkinStackSplit)
GW.Add("town", { "CoinPickupFrame" }, GW.SkinCoinPickup)

-- Separate bag windows ------------------------------------------------------------------------------

-- The item buttons a separate bag window shows now, in the Bags module's item look (it skips buttons already done).
local function skinBagItems(frame)
  if type(frame.EnumerateValidItems) ~= "function" then return end
  for _, button in frame:EnumerateValidItems() do GW.SkinItem(button) end
end

-- One of the separate bag windows (shown when Combined bags is off): the Bags module's window skin, and
-- its items again each time the game fills the bag. Nothing when the Bags module is switched off.
function GW.SkinBagWindow(frame)
  local bags = ns.GetModule("Bags")
  if not (bags and ns.ModuleEnabled("Bags")) then return end
  bags.SkinWindow(frame)
  if vgBagItems[frame] or type(frame.UpdateItems) ~= "function" or type(hooksecurefunc) ~= "function" then return end
  vgBagItems[frame] = true
  hooksecurefunc(frame, "UpdateItems", ns.Guard("hook UpdateItems", skinBagItems))
end

GW.Add("town", { "ContainerFrame1", "ContainerFrame2", "ContainerFrame3", "ContainerFrame4", "ContainerFrame5", "ContainerFrame6", "ContainerFrame7" }, GW.SkinBagWindow)

-- Merchant ------------------------------------------------------------------------------------------

-- The merchant window's frame and tabs are the windows and tabs groups' (Modules/Windows.lua, Modules/WindowsTabs.lua);
-- this group dresses what it holds, and leaves every button's own script alone (buying, selling and repairing are the
-- game's clicks; constraint S).

-- The repair, repair-all, guild repair and sell-junk buttons: square tiles with an icon (their slot plate faded).
local MERCHANT_TILES = { "MerchantRepairItemButton", "MerchantRepairAllButton", "MerchantGuildBankRepairButton", "MerchantSellAllJunkButton" }
-- The page arrows (their arrow is their normal and disabled texture; a PREV or NEXT caption beside it, faded).
local MERCHANT_ARROWS = { "MerchantPrevPageButton", "MerchantNextPageButton" }
-- The gold-edged plates behind the money line and the token line, and the insets under them (both faded).
local MERCHANT_PLATES = { "MerchantMoneyBg", "MerchantExtraCurrencyBg" }
local MERCHANT_INSETS = { "MerchantMoneyInset", "MerchantExtraCurrencyInset" }
-- How many denominations a token price can show (SmallAlternateCurrencyFrameTemplate's Item1-3).
local ALT_CURRENCIES = 3

-- The font strings a frame draws itself (a page arrow's caption) in the theme font, in the colour token given.
local function regionFonts(frame, role, color)
  for _, region in ipairs({ frame:GetRegions() }) do
    if region.GetObjectType and region:GetObjectType() == "FontString" then T.Text(region, role, color) end
  end
end

-- A row's token price (named frame .. Item1-3): each denomination's figure in the theme font, its icon kept.
local function skinAltCurrency(name)
  for i = 1, ALT_CURRENCIES do
    local button = _G[name .. "Item" .. i]
    if type(button) == "table" then keyFonts(button, { "Text" }, "number") end
  end
end

-- One merchant row, or the buyback slot, by name: its slot and name plates faded, its item button in the bags' item
-- look (a thin border in the item's quality colour), its name in the theme font, its price and token price too.
local function skinMerchantRow(name)
  local row = _G[name]
  if type(row) ~= "table" then return end
  fadeWhole(row, { "SlotTexture" })
  GW.FadeNamed({ name .. "NameFrame" })
  keyFonts(row, { "Name" }, "small")
  GW.SkinItem(row.ItemButton)
  GW.SkinMoney(_G[name .. "MoneyFrame"])
  skinAltCurrency(name .. "AltCurrencyFrame")
end

-- The repair, guild repair and sell-junk tiles as theme buttons that keep their icon (one this client lacks is skipped).
local function skinMerchantTiles()
  for _, name in ipairs(MERCHANT_TILES) do
    local button = _G[name]
    if type(button) == "table" and button.GetRegions then
      T.Button(button)
      GW.ShowTexture(button.Icon)
    end
  end
end

-- A page arrow as a theme arrow button pointing `direction`, its PREV or NEXT caption faded: the game hangs the
-- caption outside the button, so the word read as a label floating beside a box; the arrow and the page count between
-- the two say it, as the spellbook's and the quest log's paging do.
local function skinPageArrow(button, direction)
  if type(button) ~= "table" or not button.GetRegions then return end
  GW.SkinArrow(button, direction)
  for _, region in ipairs({ button:GetRegions() }) do
    if region.GetObjectType and region:GetObjectType() == "FontString" then region:SetAlpha(0) end
  end
end

-- The window's foot: the page arrows and page count, the money line in the theme font, the gold-edged plates
-- and the insets under them faded.
local function skinMerchantFooter()
  for i, name in ipairs(MERCHANT_ARROWS) do skinPageArrow(_G[name], i == 1 and "left" or "right") end
  GW.SkinText(_G.MerchantPageText, "label", "text")
  GW.SkinMoney(_G.MerchantMoneyFrame)
  GW.FadeNamed(MERCHANT_PLATES)
  for _, name in ipairs(MERCHANT_INSETS) do GW.FadeInset(_G[name]) end
end

-- The inside of the merchant window: every row of the page, the buyback slot, the tiles, the filter button and the
-- foot. Safe to run again (it runs on every show and each time the game fills a page).
function GW.SkinMerchant()
  local frame = _G.MerchantFrame
  if type(frame) ~= "table" then return end
  for i = 1, TOWN.MERCHANT_ITEMS do skinMerchantRow("MerchantItem" .. i) end
  skinMerchantRow("MerchantBuyBackItem")
  skinMerchantTiles()
  GW.EachKey(frame, { "FilterDropdown" }, GW.SkinDropdown)
  skinMerchantFooter()
end

-- At login, after the Windows module enabled, with the town group on: the merchant window's inside now, on every
-- show, and after the game fills a page of rows (MerchantFrame_UpdateMerchantInfo, Blizzard_UIPanels_Game
-- MerchantFrame.lua, which MerchantFrame_Update calls for the merchant tab), so paging keeps the look. Once.
local function watchMerchant()
  local frame = _G.MerchantFrame
  if not GW.GroupOn("town") or type(frame) ~= "table" or not frame.HookScript or vgMerchant[frame] then return end
  vgMerchant[frame] = true
  GW.SkinMerchant()
  frame:HookScript("OnShow", ns.Guard("show merchant", GW.SkinMerchant))
  if type(hooksecurefunc) ~= "function" or type(_G.MerchantFrame_UpdateMerchantInfo) ~= "function" then return end
  hooksecurefunc("MerchantFrame_UpdateMerchantInfo", ns.Guard("hook MerchantFrame_UpdateMerchantInfo", GW.SkinMerchant))
end

ns.On("PLAYER_LOGIN", watchMerchant)

-- Loot dialogs --------------------------------------------------------------------------------------

-- How many player buttons the master looter window can hold (the game's MAX_RAID_MEMBERS); they are
-- player1 ... player40 and, with several columns of fewer than ten rows, not numbered without gaps.
local MASTER_PLAYERS = 40
-- The loot plate behind the item's name in the master looter window (the icon and its quality ring stay).
local MASTER_ART = { "NameBorderLeft", "NameBorderRight", "NameBorderMid" }

-- The master looter window's player buttons (the game makes them as it lists the candidates) as theme buttons.
local function dressMasterPlayers()
  local frame = _G.MasterLooterFrame
  if type(frame) ~= "table" then return end
  for i = 1, MASTER_PLAYERS do
    local button = frame["player" .. i]
    if type(button) == "table" and button.GetRegions then T.Button(button) end
  end
end

-- The master looter window (a child of the loot window): the window skin, the item's name plate and the
-- highlight glow faded, and each player button themed now and whenever the game lists the candidates.
function GW.SkinMasterLooter(frame)
  GW.Skin(frame)
  if type(frame.Item) == "table" then fadeWhole(frame.Item, MASTER_ART) end
  fadeWhole(frame, { "HighlightFrame" })
  dressMasterPlayers()
  if vgPlayers[frame] or type(_G.MasterLooterFrame_UpdatePlayers) ~= "function" or type(hooksecurefunc) ~= "function" then return end
  vgPlayers[frame] = true
  hooksecurefunc("MasterLooterFrame_UpdatePlayers", ns.Guard("hook MasterLooterFrame_UpdatePlayers", dressMasterPlayers))
end

-- A roll card's result lines: the winner (its name keeps the class colour the game wraps it in), the leader while
-- rolls are open and the all-passed line.
local LOOT_ROW_TEXTS = { "WinningRollInfo.WinningRoll", "PendingRollInfo.CurrentWinnerText", "AllPassedInfo.AllPassedText" }

-- One row of the roll list as the game acquires it: a roll card (its plate faded, its item in the bags' item look, its
-- result lines in the small text colour; the item's name keeps its quality colour) or the Passed heading (heading text).
local function dressLootRow(row)
  if type(row) ~= "table" or not row.GetRegions then return end
  if type(row.Item) ~= "table" then return regionFonts(row, "heading", "text") end
  fadeWhole(row, { "BackgroundArtFrame" })
  GW.SkinItem(row.Item)
  for _, path in ipairs(LOOT_ROW_TEXTS) do GW.SkinText(GW.Part(row, path), "small", "text") end
end

-- The roll countdown under the encounter picker: its track and frame art faded under a flat inset (a small track: a
-- control's corners, with a well's soft edge), the fill kept.
local function styleLootTimer(timer)
  if type(timer) ~= "table" or not timer.GetRegions then return end
  T.FadeRegions(timer, GW.KeepKeys(timer, { "Fill" }))
  T.Panel(timer, { inset = true, noSheen = true, size = "control", border = "softEdge" })
end

-- The group loot history window: the window skin, its close button (named ClosePanelButton there), the encounter
-- picker, the roll countdown, the empty-list message and the roll cards (the scroll bar is dressed with the window).
function GW.SkinLootHistory(frame)
  GW.Skin(frame)
  GW.DressClose(frame, frame.ClosePanelButton)
  GW.SkinDropdown(frame.EncounterDropdown)
  styleLootTimer(frame.Timer)
  GW.SkinText(frame.NoInfoString, "label", "text")
  GW.WatchRows(frame.ScrollBox, dressLootRow)
end

GW.Add("town", { "MasterLooterFrame" }, GW.SkinMasterLooter)
GW.Add("town", { "GroupLootHistoryFrame" }, GW.SkinLootHistory)

-- Macro, icon pickers, stopwatch, recipe inspection ------------------------------------------------------

-- The macro window's own buttons (none is in a button row).
local MACRO_BUTTONS = { "MacroEditButton", "MacroCancelButton", "MacroSaveButton", "MacroDeleteButton", "MacroNewButton", "MacroExitButton" }
GW.AddButtons("MacroFrame", MACRO_BUTTONS)

-- The parts a selector tile keeps: its icon and the game's selected mark.
local function selectorKeep(button)
  return GW.KeepKeys(button, { "Icon", "SelectedTexture" })
end

-- One tile of a selector (SelectorButtonTemplate: the macro grid, the selected macro, the icon pickers) as a quiet slot:
-- its slot plate and hover strip faded, its icon and the game's selected mark kept, an accent edge under the mouse. Once per tile.
local function dressSelectorTile(button)
  dressSlotTile(button, selectorKeep)
end

-- The icon picker's header: the selected icon's area gets an inset panel and its tile and heading, the name box, the
-- icon type dropdown and the Okay and Cancel buttons are themed; the box's own border art (a nine-slice) is faded.
local function styleIconPickerBox(box)
  if type(box) ~= "table" then return end
  fadeWhole(box, { "NineSlice" })
  insetPanel(box.SelectedIconArea)
  dressSelectorTile(GW.Part(box, "SelectedIconArea.SelectedIconButton"))
  GW.SkinText(GW.Part(box, "SelectedIconArea.SelectedIconText.SelectedIconHeader"), "small", "text")
  if type(box.IconSelectorEditBox) == "table" and box.IconSelectorEditBox.SetText then T.EditBox(box.IconSelectorEditBox) end
  GW.SkinDropdown(box.IconTypeDropdown)
  GW.EachKey(box, { "OkayButton", "CancelButton" }, GW.SkinButton)
end

-- A popup made from IconSelectorPopupFrameTemplate (the macro, guild bank and equipment set popups): the
-- window skin (its BG faded, a flat panel with a shadow), the header parts and each icon tile of the grid in the theme.
function GW.SkinIconPicker(frame)
  GW.Skin(frame)
  styleIconPickerBox(frame.BorderBox)
  GW.WatchRows(GW.Part(frame, "IconSelector.ScrollBox"), dressSelectorTile)
end

-- The macro window's text field: the backdrop of the box faded and a border-only field in its place (it is an input
-- on the window's well, so it needs an edge of its own, as the typed amounts have), the box's text in the theme font.
local function styleMacroText()
  local back = _G.MacroFrameTextBackground
  if type(back) == "table" and back.GetRegions and back.CreateTexture then
    T.FadeRegions(back)
    GW.FadeFrame(GW.Part(back, "NineSlice"))
    T.Panel(back, { inset = true, noBg = true, noSheen = true })
  end
  GW.SkinText(_G.MacroFrameText, "chat", false)
end

-- The macro window: the window skin, its two headings in the text colour, the selected macro's tile and the grid's
-- tiles (as the game fills the grid), and the text field (the two scroll bars are dressed with the window).
function GW.SkinMacro(frame)
  GW.Skin(frame)
  GW.TextRegions(frame, { "CREATE_MACROS" }, "heading", "text")
  GW.TextNamed({ "MacroFrameSelectedMacroName" }, "heading", "text")
  dressSelectorTile(frame.SelectedMacroButton)
  GW.WatchRows(GW.Part(frame, "MacroSelector.ScrollBox"), dressSelectorTile)
  styleMacroText()
end

-- The play and reset tiles side by side, not one over the other (the game sets the play button 5 units into the reset
-- button, for glyph art with margins): both the control tile's size, the play button T.SPACE.tight left of the reset.
function GW.SpaceStopwatchButtons(play, reset)
  if type(play) ~= "table" or type(reset) ~= "table" or not play.SetSize then return end
  ns.OutOfCombat(function()
    play:SetSize(T.CONTROL.tile, T.CONTROL.tile)
    reset:SetSize(T.CONTROL.tile, T.CONTROL.tile)
    play:ClearAllPoints()
    play:SetPoint("RIGHT", reset, "LEFT", -T.SPACE.tight, 0)
  end)
end

-- The stopwatch: its two background plates and the title tab's art faded under a flat panel, the close,
-- play and reset buttons in the theme (play and reset keep their pictures), the title in the theme font and the
-- text colour.
function GW.SkinStopwatch(frame)
  GW.Skin(frame)
  if type(_G.StopwatchTabFrame) == "table" then T.FadeRegions(_G.StopwatchTabFrame) end
  GW.DressClose(frame, _G.StopwatchCloseButton)
  GW.SkinGlyph(_G.StopwatchPlayPauseButton)
  GW.SkinGlyph(_G.StopwatchResetButton)
  GW.SpaceStopwatchButtons(_G.StopwatchPlayPauseButton, _G.StopwatchResetButton)
  GW.TextNamed({ "StopwatchTitle" }, "small", "text")
end

GW.AddOnDemand("town", "Blizzard_MacroUI", { "MacroFrame" }, GW.SkinMacro)
GW.AddOnDemand("town", "Blizzard_MacroUI", { "MacroPopupFrame" }, GW.SkinIconPicker)
GW.AddOnDemand("town", "Blizzard_GuildBankUI", { "GuildBankPopupFrame" }, GW.SkinIconPicker)
GW.Add("town", { "GearManagerPopupFrame" }, GW.SkinIconPicker)
GW.AddOnDemand("town", "Blizzard_TimeManager", { "StopwatchFrame" }, GW.SkinStopwatch)
GW.AddOnDemand("town", "Blizzard_Professions", { "InspectRecipeFrame" }, GW.SkinFramed)

-- Small dialogs -------------------------------------------------------------------------------------

-- The Release Spirit / return to graveyard button's text, and the buttons the message and addon dialogs keep outside Button1-4.
local ADDON_DIALOG_BUTTONS = { "AddonDialogButton1", "AddonDialogButton2" }
GW.AddButtons("BasicMessageDialog", { "BasicMessageDialogButton" })

-- The ghost button as a theme button with its text in the theme font (textures and font strings only).
local function dressGhost(frame)
  T.Button(frame)
  GW.SkinText(_G.GhostFrameContentsFrameText, "label", "text")
end

-- The button a dead player gets to return to the graveyard: dressed out of combat (it is shown from the game's
-- secure code; in combat the dressing waits, and a button already dressed keeps its look).
function GW.SkinGhost(frame)
  ns.OutOfCombat(function() dressGhost(frame) end, "WindowsTown.ghost")
end

-- The addon list's confirmation dialog: the window is a full-screen catcher with a dialog in it, so the
-- dialog (AddonDialogBackground) gets the window skin and its two buttons are themed (the catcher itself is left alone).
function GW.SkinAddonDialog()
  local box = _G.AddonDialogBackground
  if type(box) ~= "table" then return end
  GW.Skin(box)
  GW.SkinText(_G.AddonDialogText, "label", "text")
  namedButtons(ADDON_DIALOG_BUTTONS)
end

-- The currency transfer form's labels (source, amount and the two balance previews), gold in the game.
local TRANSFER_LABELS = { "SourceSelector.SourceLabel", "AmountSelector.TransferAmountLabel", "SourceBalancePreview.Label", "PlayerBalancePreview.Label" }

-- The form: Confirm and Cancel, the source dropdown (its arrow kept), the amount box and its Max button, the labels, and the
-- rule above the transaction as one pixel of divider.
local function styleTransferForm(content)
  local rule = content.TransactionDivider
  if type(rule) == "table" and rule.SetAlpha then T.Divider(rule) end
  GW.EachKey(content, { "ConfirmButton", "CancelButton" }, GW.SkinButton)
  GW.SkinDropdown(GW.Part(content, "SourceSelector.Dropdown"))
  GW.SkinEditBox(GW.Part(content, "AmountSelector.InputBox"))
  GW.SkinButton(GW.Part(content, "AmountSelector.MaxQuantityButton"))
  for _, path in ipairs(TRANSFER_LABELS) do GW.SkinText(GW.Part(content, path), "label", "text") end
end

-- The currency transfer window: the window skin and its form.
function GW.SkinCurrencyTransfer(frame)
  GW.Skin(frame)
  if type(frame.Content) == "table" then styleTransferForm(frame.Content) end
end

-- One line of the transfer log (Blizzard_CurrencyTransfer.xml CurrencyTransferLogEntryTemplate): the two names the
-- game draws in its gold in the text colour. The icon, amount, arrow and hover strip stay the game's.
local function dressLogEntry(entry)
  GW.SkinText(entry.SourceName, "label", "text")
  GW.SkinText(entry.DestinationName, "label", "text")
end

-- The currency transfer log, which opens beside the character pane's currency tab (5 units right of it): the window
-- skin on a panel that hugs it, set out past the pane's panel as the pane's side panes are, its "no transfers yet"
-- line quiet and its lines dressed as the game makes them. Its scroll bar takes the theme with every window's.
function GW.SkinTransferLog(frame)
  GW.Skin(frame, 0)
  local _, anchor = ns.PlainPoint(frame, 1)
  local pane = _G.CharacterFrame
  if type(anchor) == "table" and type(pane) == "table" then GW.ClearPadding(frame, anchor, GW.TabPad(pane)) end
  GW.SkinText(frame.EmptyLogMessage, "label", "text2")
  GW.WatchRows(frame.ScrollBox, dressLogEntry)
end

GW.Add("town", { "GhostFrame" }, GW.SkinGhost)
GW.Add("town", { "BasicMessageDialog" })
GW.Add("town", { "AddonDialog" }, GW.SkinAddonDialog)
GW.Add("town", { "CurrencyTransferMenu" }, GW.SkinCurrencyTransfer)
GW.Add("town", { "CurrencyTransferLog" }, GW.SkinTransferLog)

-- Auction house multisell progress ------------------------------------------------------------------

-- The bar the game fills as a multi-stack sale posts, in the theme: a flat track (GW.SkinProgress), the item's icon
-- kept and cropped, the "Creating 3/10" text in the label font.
local function styleMultisellBar(bar)
  GW.SkinProgress(bar)
  if type(bar) ~= "table" then return end
  GW.ShowTexture(bar.Icon)
  if type(bar.Icon) == "table" and bar.Icon.SetTexCoord then T.Crop(bar.Icon) end
  GW.SkinText(bar.Text, "label", "text")
end

-- The multisell progress frame (it fades itself out when the sale is done): its parchment and end caps faded, a flat
-- panel behind it, the bar, and the cancel cross on a control tile with its own picture kept.
function GW.SkinMultisell(frame)
  T.FadeRegions(frame)
  T.Panel(frame, { shadow = true })
  styleMultisellBar(frame.ProgressBar)
  GW.SkinPlate(frame.CancelButton)
end

GW.AddOnDemand("town", "Blizzard_AuctionHouseUI", { "AuctionHouseMultisellProgressFrame" }, GW.SkinMultisell)
