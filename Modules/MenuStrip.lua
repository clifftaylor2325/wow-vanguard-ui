-- The game's always-on extras, put where they don't clutter the screen:
--   * the bag buttons and the micro menu (character, spellbook, talents, ...)
--     in one bar in the bottom-right corner: two rows of framed slots
--     (T.Slot wells, quiet: the accent edge only under the mouse), the bags over
--     the menu with a thin accent line between them. The menu row's slots
--     are taller, the game's icons' own shape, each icon filling its slot.
--     It is always shown by default; it can also show on mouseover, hide 10 s
--     after the mouse leaves it, show in combat, stay hidden, or follow a
--     checklist of conditions (Core/Visibility.lua);
--   * the quest tracker's spot, under the info strip on the right, no taller than
--     it. Vanguard's own tracker (Modules/QuestTracker.lua) fills it; only when that
--     is off is the game's tracker pinned into it and skinned here (one owner).
-- The buttons keep working as the game's own, with the game's icons and alert
-- flashes, each fitted inside a slot tile; a bag's slot shows how full the bag
-- is (red when full, its tooltip "9 of 16 free") and the backpack's how many slots
-- your bags have free (amber at 4 or fewer, red at none).
-- Vanguard's icons stand on the menu buttons; a switch brings the game's own back.
-- The bars stay where they're put when the game lays out its own frames again
-- (ns.Pin), re-fit whenever the game resizes or re-lays them out, hide the
-- bars' own frame art (the brass box), and a client without one of these frames
-- simply keeps its own.

local ADDON, ns = ...

-- Per-frame state kept off the game's frames (Core/Events.lua, ns.FrameState).
local vgArrow = ns.FrameState("vgArrow")
local vgArt = ns.FrameState("vgArt")
local vgFill = ns.FrameState("vgFill")
local vgFree = ns.FrameState("vgFree")
local vgFreeBack = ns.FrameState("vgFreeBack")
local vgGlyph = ns.FrameState("vgGlyph")
local vgHeader = ns.FrameState("vgHeader")
local vgHover = ns.FrameState("vgHover")
local vgIcon = ns.FrameState("vgIcon")
local vgIcons = ns.FrameState("vgIcons")
local vgInset = ns.FrameState("vgInset")
local vgRow = ns.FrameState("vgRow")
local vgSlot = ns.FrameState("vgSlot")

local T = ns.Theme
local L = ns.L
local V = ns.Visibility

local MS = ns.Module("MenuStrip", { defaults = { menu = "always", tracker = true, glyphs = true, trackerLook = true } })

-- A slot's side and the gap between slots: screen pixels at UI scale 1, on the theme's 4 px grid.
MS.TILE, MS.GAP = 24, 4
-- The menu row's slots are taller than wide: the game's menu icons' own 4:5
-- shape (24 by 30), so an icon fills its slot undistorted.
MS.MENU_TILE_H = 30
-- The space between the bar's edge and its slots (the same on all four sides) (pixels).
MS.MARGIN = 12
-- The bar's height: the bags row, a gap and the menu row, inside the margin.
-- Its width hugs the longer row (MS.FitStrip).
MS.HEIGHT = MS.TILE + MS.GAP + MS.MENU_TILE_H + 2 * MS.MARGIN
-- Vanguard's line icons' side (pixels at UI scale 1), when they're switched on.
MS.GLYPH_PX = 20
-- How faint an empty bag slot's icon is (the game's empty bag-slot art, in grey).
MS.EMPTY_ALPHA = 0.35
-- How thick the fill along the bottom of a bag's slot is (pixels).
MS.FILL = 2
-- The backpack's free count sits this far in from its icon's corner, over a
-- dark backing this far out around it (pixels), and the backing's opacity.
MS.COUNT_PAD, MS.COUNT_BACK = 1, 0.75
-- The two rows, top first: the game's bar, its buttons' size, the padding the
-- game lays them out with (the micro menu overlaps its buttons by 5, the bag
-- bar spaces its by 2), its slots' height, how far the art sits in from a
-- slot's edge (the bag icons, full squares, get a little more air than the
-- menu icons, which are clear around their shape) and the row's middle below the bar's top
-- (pixels). Each bar is drawn at the scale that puts its buttons one slot
-- and one gap apart. A row's inner is the game's frame between its bar and
-- its buttons, which Edit Mode's Size scales (the micro menu's).
MS.ROWS = {
  { bar = "BagsBar", button = 45, pad = 2, tileH = MS.TILE, inset = 3, y = MS.MARGIN + MS.TILE / 2, bags = true },
  { bar = "MicroMenuContainer", button = 32, pad = -5, inner = "MicroMenu", tileH = MS.MENU_TILE_H, inset = 2, y = MS.MARGIN + MS.TILE + MS.GAP + MS.MENU_TILE_H / 2 },
}
for _, row in ipairs(MS.ROWS) do row.scale = (MS.TILE + MS.GAP) / (row.button + row.pad) end
-- The quest tracker's spot: its width and the most height it gets (it ends above the
-- target of target at UI scale 1.0), and it starts below the info strip at its tallest (7 rows).
MS.TRACKER_W, MS.TRACKER_H = 260, 174
-- The game's bag buttons (backpack, bags, reagent bag, and the key ring Forever adds), framed where the client has them.
MS.BAGS = { "MainMenuBarBackpackButton", "CharacterBag0Slot", "CharacterBag1Slot", "CharacterBag2Slot", "CharacterBag3Slot", "CharacterReagentBag0Slot", "KeyRingButton" }
-- The bags row counts the bag buttons the bar shows (the bar's own width lags
-- behind: the game measures its bag buttons before Vanguard gives each a bag's
-- size, and retail's bar holds its fold arrow too).
MS.ROWS[1].buttons = MS.BAGS
-- The menu row counts the micro buttons the menu shows (the container's width
-- also holds retail's queue eye, which is no slot).
MS.ROWS[2].buttons = {}
-- The pools of dividers Forever's bag bar draws between its buttons, anew at every layout.
MS.DIVIDER_POOLS = { "HorizontalDividersPool", "VerticalDividersPool" }
-- The backpack's icon on a client that draws its backpack as button art and
-- leaves the icon blank (retail): the game's backpack item icon.
MS.BACKPACK_ICON = "Interface\\Icons\\INV_Misc_Bag_08"
-- The backpack's own free-slot count (retail's Count, Forever's FreeSlots),
-- faded: Vanguard's count stands in its corner.
MS.GAME_COUNTS = { "Count", "FreeSlots" }
-- The arrow retail's bag bar has between the backpack and the bags, that
-- folds the bags away (Forever hides it): the room it takes is in the row.
MS.FOLD = "BagBarExpandToggle"
-- Which way the fold arrow points for each quarter turn the game gives its art (BagBarExpandToggleMixin:GetRotation:
-- 0, pi/2, pi and 3 pi/2): the art points left at rest.
MS.FOLD_TURNS = { [0] = "left", [1] = "down", [2] = "right", [3] = "up" }
-- The key ring holds keys, not bag space, so its slot has no fill.
MS.NO_FILL = { KeyRingButton = true }
-- The bags counted in the backpack's free count (the backpack and bags 1 to 4).
MS.LAST_BAG = 4
-- When the bags' fill and free count are painted again.
MS.BAG_EVENTS = { "BAG_UPDATE_DELAYED", "BAG_CONTAINER_UPDATE", "PLAYER_ENTERING_WORLD" }
-- The bars' own frame art on Forever (the brass box), faded: the bar's panel is the only frame.
MS.BAR_ART = { MicroMenu = { "BorderArt", "BackgroundArt" }, BagsBar = { "BorderArt" } }
-- The frames in the bar that the game hides itself when it switches input
-- (MainActionBar_InitializeGamepad / _UnInitializeMKB), leaving the bar empty: shown again.
MS.KEEP_SHOWN = { "BagsBar", "MicroMenu" }

-- The game's menu buttons -> the name of Vanguard's line icon for each (shown when switched on). A client without one skips it.
MS.GLYPHS = {
  CharacterMicroButton = "Character", PlayerSpellsMicroButton = "Spellbook",
  SpellbookMicroButton = "Spellbook", TalentMicroButton = "Talents",
  ProfessionMicroButton = "Professions", AchievementMicroButton = "Achievements",
  QuestLogMicroButton = "Quests", GuildMicroButton = "Social", SocialsMicroButton = "Social",
  LFDMicroButton = "Group", CollectionsMicroButton = "Collections", EJMicroButton = "Journal",
  StoreMicroButton = "Shop", MainMenuMicroButton = "MenuCog", HelpMicroButton = "Help",
  WorldMapMicroButton = "Map", HousingMicroButton = "House", LegacyMicroButton = "Legacy",
}
-- Every menu button with an icon here is one the menu row counts (sorted, so the list is the same each run).
for name in pairs(MS.GLYPHS) do table.insert(MS.ROWS[2].buttons, name) end
table.sort(MS.ROWS[2].buttons)
-- A menu button's alert textures (new talents, mail...), kept when its art is faded.
MS.ALERTS = { "Flash", "FlashBorder", "FlashContent" }
-- A menu button's own background plates, faded: its slot is its background.
MS.MENU_ART = { "Background", "PushedBackground" }
-- A menu button's art fitted inside its slot, besides its state textures (its
-- icon, by state): the character button's portrait and its mask, and the
-- icon's alert glow.
MS.MENU_FIT = { "Portrait", "PortraitMask", "FlashContent" }
-- The game's menu icons (UI-HUD-MicroMenu-<name>-<state>, 64 by 82) are clear
-- around a smaller icon: the box every icon and its pressed shift fit in, as
-- fractions of the art, the slot's own 4:5 shape. An icon's texture is drawn
-- larger than its slot so this box fills it, its clear margins reaching past
-- the slot (never cropped: the client counts an atlas's coordinates its own way).
-- How far in from each edge a frame that passes clicks through has its hit area cut (more than it is wide).
MS.NO_HIT = 512
MS.ICON_BOX = { left = 0.14, right = 0.875, top = 0.16, bottom = 0.88 }
-- The states the game's menu icons come in (their atlas names' last part, lower case).
MS.ICON_STATES = { "up", "down", "disabled", "mouseover" }
-- The button state textures (faded under Vanguard's icons, greyed while disabled).
local STATES = { "GetNormalTexture", "GetPushedTexture", "GetDisabledTexture", "GetHighlightTexture" }
-- Every button on a slot, and the bag buttons with a fill.
MS.slotted, MS.filled = {}, {}

-- Account file version 2 (Core/DB.lua), a one-time reset when the bar was
-- reworked: every profile saved before it went back to the game's icons (the
-- defaults are written into saved tables, so each carried Vanguard's), and the
-- bag strip's own position went, since the bags now ride in the menu's bar.
-- Profiles saved since keep their own setting; new ones start with Vanguard's icons.
local function upgradeMenu(db)
  for _, profile in pairs(db.profiles or {}) do
    if type(profile.MenuStrip) == "table" then profile.MenuStrip.glyphs = false end
    if type(profile.positions) == "table" then profile.positions.bagstrip = nil end
  end
end
ns.UpgradeDB(2, upgradeMenu)

-- The bar ------------------------------------------------------------------------------------

-- A frame's scale relative to the screen's (1 when the client can't say).
local function relScale(f)
  local s = f:GetEffectiveScale() / UIParent:GetEffectiveScale()
  return s > 0 and s or 1
end

-- How far a row's end buttons reach past their slots (pixels).
local function overhang(row)
  return (row.button * row.scale - MS.TILE) / 2
end

-- The scale a row's bar is drawn at: the row's, less the scale of the game's frame between the bar and its
-- buttons (the micro menu's Edit Mode Size), so the buttons still sit one slot and a gap apart.
local function barScale(row)
  local inner = row.inner and _G[row.inner]
  if not (type(inner) == "table" and inner:GetParent() == _G[row.bar]) then return row.scale end
  local s = inner:GetScale()
  return s > 0 and row.scale / s or row.scale
end

-- Seats one of the game's bars in its row: drawn at the row's scale, its last
-- slot's right edge on the row's anchor (which MS.FitStrip places), its middle on the row's.
local function seat(f, row)
  local s = barScale(row)
  f:SetParent(MS.strip)
  ns.SetScaleRaw(f, s)
  f:ClearAllPoints()
  ns.SetPointRaw(f, "RIGHT", row.anchor, "TOPRIGHT", overhang(row) / s, -row.y / s)
end

-- Whether a button is on the bar, or on a cluster of slots on it (Forever's bags).
local function onBar(b, f)
  local parent = b:GetParent()
  return parent == f or (parent ~= nil and parent:GetParent() == f)
end

-- How many of a row's named buttons its bar shows.
local function shownButtons(row, f)
  local n = 0
  for _, name in ipairs(row.buttons) do
    local b = _G[name]
    if type(b) == "table" and b:IsShown() and onBar(b, f) then n = n + 1 end
  end
  return n
end

-- How many buttons the game laid out in a row (its named buttons shown); 0 for a bar the client lacks.
local function rowCount(row)
  local f = _G[row.bar]
  if type(f) ~= "table" or f:GetParent() ~= MS.strip then return 0 end
  return shownButtons(row, f)
end

-- The room retail's fold arrow takes in the bags row, while it shows (pixels).
local function foldRoom(row)
  local fold = _G[MS.FOLD]
  if not (type(fold) == "table" and fold:IsShown() and fold:GetParent() == _G[row.bar]) then return 0 end
  return fold:GetWidth() * row.scale
end

-- How wide a row's slots are (pixels): its slots and the gaps between them.
function MS.RowWidth(row)
  local n = rowCount(row)
  return n > 0 and n * MS.TILE + (n - 1) * MS.GAP + foldRoom(row) or 0
end

-- Tells what follows the bar that its width changed (the game laid its menu or bags out again with more or fewer
-- buttons): the HUD layout measures the keep's room against the bar's left edge (Core/HudLayout.lua).
local function widthChanged(width)
  if width == MS.fitWidth then return end
  MS.fitWidth = width
  ns.MoverChanged("menustrip")
end

-- Sizes the bar to hug its rows, MS.MARGIN on every side, and places each
-- row's anchor: the longer row spans the bar inside the margin, the shorter
-- one is centered under or over it (on the same 4-pixel gaps). The bar's
-- mover keeps its corner, so it grows away from it. An anchor is its row's
-- box, a slot tall and never narrower than a unit: the client gives a
-- zero-sized frame no rect, and nothing anchored to one is drawn.
function MS.FitStrip()
  local w1, w2 = MS.RowWidth(MS.ROWS[1]), MS.RowWidth(MS.ROWS[2])
  local w = math.max(w1, w2)
  MS.strip:SetSize(w + 2 * MS.MARGIN, MS.HEIGHT)
  widthChanged(w)
  for i, row in ipairs(MS.ROWS) do
    local rw = i == 1 and w1 or w2
    row.anchor:SetSize(math.max(1, rw), MS.TILE)
    row.anchor:SetPoint("TOPRIGHT", MS.strip, "TOPRIGHT", -MS.MARGIN - (w - rw) / 2, 0)
  end
end

-- Runs a pinned bar's placement again after the game resized it or laid it out
-- again; through the pin, so pauses, combat and the pinning flag are honored.
function MS.Refit(bar)
  ns.Repin(bar)
end

-- The bag row laid out with its bar's own padding between buttons (Forever's 2, from its XML and Edit Mode; none on
-- Retail 12.1.5, which lays the bar out with 0), so its buttons still sit one slot and a gap apart. The menu row keeps its own.
local function padRow(row, f)
  if not row.bags then return end
  local pad = type(f.bagPadding) == "number" and f.bagPadding or 0
  row.pad, row.scale = pad, (MS.TILE + MS.GAP) / (row.button + pad)
end

-- Gives a bag button a bag's square size. The game sets Forever's key ring back to its own size at every layout.
local function sizeBag(b)
  local side = MS.ROWS[1].button
  if b:GetWidth() ~= side or b:GetHeight() ~= side then b:SetSize(side, side) end
end

-- Puts every bag button Vanguard has framed back at a bag's size, out of combat.
local function sizeBags()
  for _, name in ipairs(MS.BAGS) do
    local b = _G[name]
    if type(b) == "table" and vgSlot[b] then ns.OutOfCombat(function() sizeBag(b) end, "menustrip size " .. name) end
  end
end

-- Fades the game's brass dividers between the bags (Forever pools them and draws them anew at every layout,
-- over Vanguard's slots), whichever pools this bar has.
local function fadeDividers(bar)
  for _, key in ipairs(MS.DIVIDER_POOLS) do
    local pool = type(bar) == "table" and bar[key]
    if type(pool) == "table" and type(pool.EnumerateActive) == "function" then
      for divider in pool:EnumerateActive() do divider:SetAlpha(0) end
    end
  end
end

-- After the game lays a bar out again: the bar's padding read anew (Edit Mode changes it), the bags back at a
-- bag's size with the game's dividers faded, then the bar re-fitted.
local function afterLayout(row, f)
  padRow(row, f)
  if row.bags then sizeBags() fadeDividers(f) end
  MS.Refit(f)
end

-- The bar's method that ends each of its layouts: Forever's bag bar re-draws its dividers by method last, also when
-- the layout runs from the Layout it handed EventRegistry by value (picking up an item; BagsBar.lua
-- BagsBarMixin:OnLoad), which a hook on Layout never sees. Any other bar: Layout itself.
local function layoutEnd(f)
  if f.useDividers == true and type(f.UpdateDividers) == "function" then return "UpdateDividers" end
  return "Layout"
end

-- Re-fits the bar whenever the game changes a row's size or lays it out again.
local function watchBar(row, f)
  f:HookScript("OnSizeChanged", MS.Refit)
  local method = layoutEnd(f)
  if type(f[method]) == "function" and type(hooksecurefunc) == "function" then
    hooksecurefunc(f, method, ns.Guard("hook " .. method, function() afterLayout(row, f) end))
  end
end

-- Pins one of the game's bars into its row (on the row's own anchor, a frame
-- of ours the bar is fitted around), then fits the bar and the slots around
-- it, now and at every re-fit. Every row's anchor is made before the first
-- pin: fitting places them all.
local function pinInto(row)
  local f = _G[row.bar]
  if type(f) ~= "table" or not f.SetPoint then return end
  padRow(row, f)
  ns.Pin(f, function(bar)
    seat(bar, row)
    MS.FitStrip()
    MS.SizeSlots()
  end)
  watchBar(row, f)
end

-- Paints the line between the rows: the accent, one screen pixel thick.
function MS.PaintDivider()
  T.Tint(MS.divider, "accent")
  T.PixelHeight(MS.divider, MS.strip)
end

-- The thin accent line between the bags row and the menu row, under the
-- slots only: inside the bar's margin, which the bar hugs its rows with.
local function addDivider(strip)
  local y = -(MS.MARGIN + MS.TILE + MS.GAP / 2)
  MS.divider = T.Snap(strip:CreateTexture(nil, "ARTWORK"), "divider")
  MS.divider:SetTexture(T.WHITE)
  MS.divider:SetPoint("LEFT", strip, "TOPLEFT", MS.MARGIN, y)
  MS.divider:SetPoint("RIGHT", strip, "TOPRIGHT", -MS.MARGIN, y)
  MS.PaintDivider()
  T.OnChanged(MS.PaintDivider)
end

-- Applies the bar's visibility setting (Always, On mouseover, Auto-hide, In
-- combat, Hidden or a checklist): now, or when combat ends. The client's secure
-- state driver shows and hides it; on mouseover it fades by alpha, from the
-- mouse's own enter and leave events on it and its buttons (nothing polls),
-- feeling the mouse but letting clicks through.
function MS.ApplyVisibility()
  ns.OutOfCombat(function() V.ApplySecureNow(MS.strip, MS.settings.menu, MS.settings.menuWhen) end, MS.strip)
end

-- Follows the bar's visibility from the start: the mouse over it and the
-- frames in it, and zone changes for In an instance.
local function watchVisibility(strip)
  strip.vgCalm = "strips"
  V.WatchHover(strip)
  V.Track(strip, MS.ApplyVisibility)
  MS.ApplyVisibility()
end

-- Fades the bars' own border and background art, whichever of it this client has.
function MS.FadeArt()
  for name, keys in pairs(MS.BAR_ART) do
    local f = _G[name]
    for _, key in ipairs(keys) do
      local t = type(f) == "table" and f[key]
      if type(t) == "table" and t.SetAlpha then t:SetAlpha(0) end
    end
  end
end

-- Shows one of the bar's frames again after the game hid it itself (out of
-- combat); one only hidden with the bar (still shown itself) is left alone.
function MS.Reshow(f)
  if f:IsShown() then return end
  ns.OutOfCombat(function() f:Show() end, "menustrip show " .. (f:GetName() or ""))
end

-- After a pet battle the game leaves its menu in the hidden battle bar (its own way back is the main bar's
-- OnShow, which Vanguard hides): put it back in the container with the game's own reset, which also undoes
-- the battle bar's stacking and scale. A client without the menu, or one already home, is left alone.
local function reclaimMenu()
  local menu, home = _G.MicroMenu, _G.MicroMenuContainer
  if type(menu) ~= "table" or type(home) ~= "table" or type(menu.ResetMicroMenuPosition) ~= "function" then return end
  if menu:GetParent() ~= home then menu:ResetMicroMenuPosition() end
end

-- Gives the menu back when a pet battle ends, out of combat.
function MS.ReclaimMenu()
  ns.OutOfCombat(reclaimMenu, "menustrip reclaim")
end

-- Keeps the bags and the menu shown in the bar: now, whenever the game hides them, and after a pet battle.
local function keepShown()
  for _, name in ipairs(MS.KEEP_SHOWN) do
    local f = _G[name]
    if type(f) == "table" and f.HookScript then
      f:HookScript("OnHide", MS.Reshow)
      MS.Reshow(f)
    end
  end
  ns.On("PET_BATTLE_CLOSE", MS.ReclaimMenu)
end

-- Slots ---------------------------------------------------------------------------------------

-- A button's alert textures, as a set for T.FadeRegions to keep.
local function alerts(b)
  local keep = {}
  for _, key in ipairs(MS.ALERTS) do
    if type(b[key]) == "table" then keep[b[key]] = true end
  end
  return keep
end

-- Fades the button's state textures. The game puts their alpha back as the button changes (a mouse-leave,
-- SetPushed, SetNormal, a bag's UpdateTextures), so keepStatesFaded runs this again after each of those.
local function fadeStates(b)
  for _, get in ipairs(STATES) do
    local t = b[get] and b[get](b)
    if t then t:SetAlpha(0) end
  end
end

-- The game's methods that set a button's state textures' alpha again, by the kind of button.
MS.ALPHA_RESETS = { menu = { "SetPushed", "SetNormal" }, bag = { "UpdateTextures" } }

-- Fades a button's state textures now, and again after each game method in MS.ALPHA_RESETS[kind] it has, so the
-- game's own icon or highlight does not show back under Vanguard's. Once per button.
local function keepStatesFaded(b, kind)
  fadeStates(b)
  for _, method in ipairs(MS.ALPHA_RESETS[kind]) do
    if type(b[method]) == "function" then hooksecurefunc(b, method, ns.Guard("hook " .. method, fadeStates)) end
  end
end

-- A slot's side in screen pixels: the button's place in its row less a gap,
-- at most MS.TILE (every button in a row has the same place: see fitBag).
local function slotPixels(b)
  local side = math.min(b:GetWidth(), b:GetHeight())
  if side <= 0 then side = vgRow[b].button end
  return math.min(MS.TILE, (side + vgRow[b].pad) * relScale(b) - MS.GAP)
end

-- Lets a button take clicks on its slot only, so the menu row's tall buttons
-- don't reach into the bags row.
local function hitSlot(b, w, h)
  local x, y = math.max(0, (b:GetWidth() - w) / 2), math.max(0, (b:GetHeight() - h) / 2)
  b:SetHitRectInsets(x, x, y, y)
end

-- How far a texture reaches past its place in the slot on each side (left,
-- top, right, bottom): nothing, or for one of the game's menu icons its clear
-- margins, so its icon's box (MS.ICON_BOX) fills the place.
local function reach(b, t)
  if not (vgIcons[b] and vgIcons[b][t]) then return 0, 0, 0, 0 end
  local box = MS.ICON_BOX
  local w = (vgSlot[b]:GetWidth() - 2 * vgInset[b]) / (box.right - box.left)
  local h = (vgSlot[b]:GetHeight() - 2 * vgInset[b]) / (box.bottom - box.top)
  return w * box.left, h * box.top, w * (1 - box.right), h * (1 - box.bottom)
end

-- Fits a texture inside a button's slot, its row's inset in from the edge.
local function inset(b, t)
  local d = vgInset[b]
  local l, top, r, bottom = reach(b, t)
  t:ClearAllPoints()
  t:SetPoint("TOPLEFT", vgSlot[b], "TOPLEFT", d - l, top - d)
  t:SetPoint("BOTTOMRIGHT", vgSlot[b], "BOTTOMRIGHT", r - d, d - bottom)
end

-- The fill along a bag's icon bottom, MS.FILL pixels thick, and on the
-- backpack the free count in the corner above it, at its text size on
-- screen, its backing MS.COUNT_PAD out around it.
local function placeFill(b, rel)
  vgFill[b]:SetHeight(MS.FILL / rel)
  if not vgFree[b] then return end
  local pad = MS.COUNT_PAD / rel
  vgFree[b]:SetPoint("BOTTOMRIGHT", vgIcon[b], "BOTTOMRIGHT", -pad, MS.FILL / rel + pad)
  T.TextSize(vgFree[b], T.RoleSize("badge") / rel)
  vgFreeBack[b]:SetPoint("TOPLEFT", vgFree[b], "TOPLEFT", -pad, pad)
  vgFreeBack[b]:SetPoint("BOTTOMRIGHT", vgFree[b], "BOTTOMRIGHT", pad, -pad)
end

-- Sizes a line icon: MS.GLYPH_PX on screen, never past the slot's inset.
local function sizeGlyph(b, side)
  local g = math.min(MS.GLYPH_PX / relScale(b), side - 2 * vgInset[b])
  vgGlyph[b]:SetSize(g, g)
end

-- Sizes a button's slot for its scale now: the slot (its row's shape), where
-- the button takes clicks, and the art, line icon and fill inside it.
local function sizeSlot(b)
  local rel, row = relScale(b), vgRow[b]
  local w = slotPixels(b) / rel
  local h = w * row.tileH / MS.TILE
  vgSlot[b]:SetSize(w, h)
  vgInset[b] = row.inset / rel
  hitSlot(b, w, h)
  for _, t in ipairs(vgArt[b]) do inset(b, t) end
  if vgGlyph[b] then sizeGlyph(b, w) end
  if vgFill[b] then placeFill(b, rel) end
end

-- Sizes every slot again (the bars' scale or the text size changed).
function MS.SizeSlots()
  for _, b in ipairs(MS.slotted) do sizeSlot(b) end
end

-- A button's slot tile: a quiet T.Slot well (dark, its accent edge only under
-- the mouse) one level under the button (so the button's art and alerts draw
-- over it), centered on it.
local function addSlot(b, row)
  local slot = T.Slot(CreateFrame("Frame", nil, b), { quiet = true, well = true, noSurface = true })
  slot:SetPoint("CENTER", b, "CENTER")
  slot:SetFrameLevel(math.max(0, b:GetFrameLevel() - 1))
  vgSlot[b], vgRow[b] = slot, row
  MS.slotted[#MS.slotted + 1] = b
end

-- The slot's accent edge follows the mouse: brighter while it's over the
-- button, darker while the button is held down.
local function slotStates(b)
  b:HookScript("OnEnter", function(self) T.SlotState(vgSlot[self], "hover") end)
  b:HookScript("OnLeave", function(self) T.SlotState(vgSlot[self], nil) end)
  b:HookScript("OnMouseDown", function(self) T.SlotState(vgSlot[self], "pressed") end)
  b:HookScript("OnMouseUp", function(self) T.SlotState(vgSlot[self], self:IsMouseOver() and "hover" or nil) end)
end

-- Menu buttons --------------------------------------------------------------------------------

-- Tints a button's line icon: disabled while the button is disabled, else accent
-- while the mouse is over it, else text.
local function paintGlyph(b)
  T.Tint(vgGlyph[b], not b:IsEnabled() and "disabled" or (vgHover[b] and "accent" or "text"))
end

-- Notes whether the mouse is over a button and repaints its line icon.
local function hover(b, over)
  vgHover[b] = over
  paintGlyph(b)
end

-- Greys a menu button's own icon while the button is disabled (the game also dims it).
local function paintEnabled(b)
  local off = not b:IsEnabled()
  for _, get in ipairs(STATES) do
    local t = b[get] and b[get](b)
    if t then t:SetDesaturated(off) end
  end
  if vgGlyph[b] then paintGlyph(b) end
end

-- Vanguard's line icon in the middle of the slot instead of the game's (whose
-- art is faded, its alerts kept), lit in the accent under the mouse.
local function addGlyph(b, icon)
  T.FadeRegions(b, alerts(b))
  keepStatesFaded(b, "menu")
  vgGlyph[b] = T.Snap(vgSlot[b]:CreateTexture(nil, "OVERLAY"))
  vgGlyph[b]:SetTexture(icon)
  vgGlyph[b]:SetPoint("CENTER", vgSlot[b], "CENTER")
  b:HookScript("OnEnter", function(self) hover(self, true) end)
  b:HookScript("OnLeave", function(self) hover(self, false) fadeStates(self) end)
end

-- Whether an atlas is one of the game's menu icons (not the portrait's art).
local function isIcon(atlas)
  local name = type(atlas) == "string" and atlas:lower() or ""
  if not name:find("^ui%-hud%-micromenu%-") or name:find("portrait", 1, true) then return false end
  for _, state in ipairs(MS.ICON_STATES) do
    if name:sub(-#state - 1) == "-" .. state then return true end
  end
  return false
end

-- The textures among a menu button's art that show one of the game's menu
-- icons (by their atlas now; the game swaps them only for others of the same shape), as a set.
local function icons(art)
  local set = {}
  for _, t in ipairs(art) do
    if isIcon(t.GetAtlas and t:GetAtlas()) then set[t] = true end
  end
  return set
end

-- Makes one of the game's frames on a menu button pass every click through: off
-- the mouse, and with no place left to hit if something turns the mouse back on.
local function passThrough(f)
  f:EnableMouse(false)
  f:SetHitRectInsets(MS.NO_HIT, MS.NO_HIT, MS.NO_HIT, MS.NO_HIT)
end

-- Lets clicks through the game's own child frames on a menu button (its
-- notification diamond overlay and any other alert), now and each time one is
-- shown, so a click reaches the button while a badge is shown. Our slot is left alone, and so is a
-- frame the client keeps from addons (a forbidden one refuses the hook).
-- A badge shown in combat waits for the fight to end under its own queue key (the frame),
-- so two badges shown in one fight both pass clicks through after it.
local function clickThrough(b)
  for _, child in ipairs({ b:GetChildren() }) do
    if child ~= vgSlot[b] and not child:IsForbidden() then
      passThrough(child)
      child:HookScript("OnShow", ns.Guard("menustrip passthrough", function(self)
        ns.OutOfCombat(function() passThrough(self) end, self)
      end))
    end
  end
end

-- The game's art on a menu button that is fitted inside its slot: its state
-- textures and whichever of MS.MENU_FIT it has; and which of it shows the game's icons.
local function menuArt(b)
  local art = {}
  for _, get in ipairs(STATES) do
    local t = b[get] and b[get](b)
    if t then art[#art + 1] = t end
  end
  for _, key in ipairs(MS.MENU_FIT) do
    if type(b[key]) == "table" and b[key].SetPoint then art[#art + 1] = b[key] end
  end
  return art, icons(art)
end

-- Greys a menu button while it is disabled, and follows the client's enable and disable after that.
local function followEnabled(b)
  b:HookScript("OnEnable", paintEnabled)
  b:HookScript("OnDisable", paintEnabled)
  paintEnabled(b)
end

-- One of the game's menu buttons on a slot: its own background plates faded,
-- the game's icon filling the slot and its alerts kept (or Vanguard's
-- line icon, switched on), greyed while disabled, the slot's edge lit under
-- the mouse. Once per button.
function MS.SkinButton(b, icon)
  if vgSlot[b] then return end
  for _, key in ipairs(MS.MENU_ART) do if type(b[key]) == "table" then b[key]:SetAlpha(0) end end
  addSlot(b, MS.ROWS[2])
  ns.OutOfCombat(function() clickThrough(b) end, "menustrip clickthrough " .. (b:GetName() or ""))
  vgArt[b], vgIcons[b] = menuArt(b)
  if MS.settings.glyphs then addGlyph(b, icon) end
  slotStates(b)
  followEnabled(b)
  sizeSlot(b)
end

-- Bag buttons ---------------------------------------------------------------------------------

-- How many slots a bag has and how many of them are free; nil when the client can't say.
function MS.BagSpace(bag)
  local api = C_Container
  if type(api) ~= "table" or type(api.GetContainerNumSlots) ~= "function" then return nil end
  return ns.PlainNumber(api.GetContainerNumSlots(bag)) or 0, ns.PlainNumber((api.GetContainerNumFreeSlots(bag))) or 0
end

-- Free slots that take anything: the backpack's and bags 1 to 4 of the general
-- kind (a soul bag's or quiver's hold only shards or ammo); nil when the client can't say.
function MS.FreeSlots()
  local api = C_Container
  if type(api) ~= "table" or type(api.GetContainerNumFreeSlots) ~= "function" then return nil end
  local n = 0
  for bag = 0, MS.LAST_BAG do
    local free, family = api.GetContainerNumFreeSlots(bag)
    if (ns.PlainNumber(family) or 0) == 0 then n = n + (ns.PlainNumber(free) or 0) end
  end
  return n
end

-- Free bag slots at or under this count read amber (none reads red): the backpack's count and the info strip's "free".
MS.FEW_FREE = 4

-- The color token for a count of free bag slots: bad at none, warn at MS.FEW_FREE or fewer, else text.
function MS.FreeTone(n)
  if n == 0 then return "bad" end
  return n <= MS.FEW_FREE and "warn" or "text"
end

-- One bag's slot: with no bag in it, the game's empty bag-slot art faint and
-- grey; else a fill along the bottom as wide as the bag is full, red when it is.
local function paintBag(b)
  local total, free = MS.BagSpace(b:GetBagID())
  if not total then return end
  vgIcon[b]:SetDesaturated(total == 0)
  vgIcon[b]:SetAlpha(total == 0 and MS.EMPTY_ALPHA or 1)
  vgFill[b]:SetShown(total > free)
  if total <= free then return end
  vgFill[b]:SetWidth((vgSlot[b]:GetWidth() - 2 * vgInset[b]) * (total - free) / total)
  T.Tint(vgFill[b], free == 0 and "bad" or "accent")
end

-- Every bag's fill and the backpack's free count, now (after the bags
-- changed), the count amber when few are free and red at none; the count's backing only with a count to back.
function MS.PaintBags()
  for _, b in ipairs(MS.filled) do paintBag(b) end
  local n = MS.FreeSlots()
  if MS.free then MS.free:SetText(n and tostring(n) or "") end
  if MS.free and n then T.Color(MS.free, MS.FreeTone(n)) end
  if MS.freeBack then MS.freeBack:SetShown(n ~= nil) end
end

-- A bag slot's tooltip line, "9 of 16 free", added to the item tooltip the game shows over a bag button
-- (Tooltips' AddItemLines): only over a bag on this bar, not the backpack, whose count is on its button.
function MS.BagLine(tt)
  local b = type(tt.GetOwner) == "function" and tt:GetOwner()
  if not (b and vgFill[b]) or b == _G.MainMenuBarBackpackButton then return end
  local total, free = MS.BagSpace(b:GetBagID())
  local r, g, bl = T.RGB("text2")
  if total and total > 0 then tt:AddLine(ns.Format(L["{free} of {total} free"], { free = free, total = total }), r, g, bl) end
end

-- The backpack's free count: small, in the icon's corner, over a dark backing
-- so it reads on any icon (both placed by placeFill).
local function addFree(b)
  vgFreeBack[b] = T.Snap(b:CreateTexture(nil, "OVERLAY", nil, 7))
  vgFreeBack[b]:SetTexture(T.WHITE)
  T.Tint(vgFreeBack[b], "shade", MS.COUNT_BACK)
  vgFree[b] = T.Text(b:CreateFontString(nil, "OVERLAY"), "badge")
  MS.free, MS.freeBack = vgFree[b], vgFreeBack[b]
end

-- A bag's fill along its icon's bottom (sized and painted later), and on the
-- backpack the free count.
local function addFill(b)
  vgFill[b] = T.Snap(b:CreateTexture(nil, "OVERLAY", nil, 7))
  vgFill[b]:SetTexture(T.WHITE)
  vgFill[b]:SetPoint("BOTTOMLEFT", vgIcon[b], "BOTTOMLEFT")
  vgFill[b]:Hide()
  MS.filled[#MS.filled + 1] = b
  if b == _G.MainMenuBarBackpackButton then addFree(b) end
end

-- A bag button's icon texture, by key or by the game's global name.
local function bagIcon(b)
  local icon = b.icon or b.Icon or _G[(b:GetName() or "") .. "IconTexture"]
  return type(icon) == "table" and icon.SetTexCoord and icon or nil
end

-- A bag button's icon, shown and cropped, the one art fitted in its slot; and
-- a button of another size (Forever's key ring, 33 units wide; retail's bags,
-- 30, and backpack, 48) made a bag's 45 square, so every bag gets the same slot
-- at the same pitch. The game anchors each bag button's right edge, so it grows away from its neighbor.
local function fitBag(b, icon)
  vgIcon[b] = T.Crop(icon)
  vgArt[b] = { vgIcon[b] }
  icon:SetAlpha(1)
  sizeBag(b)
end

-- The backpack as the other bags: its icon where the client leaves it blank,
-- and the game's own free count faded under Vanguard's.
local function fitBackpack(b, icon)
  if not icon:GetTexture() then icon:SetTexture(MS.BACKPACK_ICON) end
  for _, key in ipairs(MS.GAME_COUNTS) do
    if type(b[key]) == "table" then b[key]:SetAlpha(0) end
  end
end

-- One of the game's bag buttons on a slot: its art faded, the bag's icon
-- cropped inside the slot, a fill along the bottom (not on the key ring) and
-- the slot's edge following the mouse. Once per button.
function MS.SkinBag(b)
  local icon = bagIcon(b)
  if vgSlot[b] or not icon then return end
  T.FadeRegions(b, alerts(b))
  keepStatesFaded(b, "bag")
  if b == _G.MainMenuBarBackpackButton then fitBackpack(b, icon) end
  fitBag(b, icon)
  addSlot(b, MS.ROWS[1])
  if not MS.NO_FILL[b:GetName() or ""] and type(b.GetBagID) == "function" then addFill(b) end
  slotStates(b)
  sizeSlot(b)
end

-- Draws the fold arrow in the theme's arrow, pointing the way the game turned its (faded) art: the quarter turns of its
-- normal texture's rotation, read as BagBarExpandToggleMixin:UpdateOrientation left them.
local function turnFold(fold)
  local art = type(fold.GetNormalTexture) == "function" and fold:GetNormalTexture() or nil
  local rotation = type(art) == "table" and type(art.GetRotation) == "function" and ns.PlainNumber(art:GetRotation()) or 0
  T.ArrowButton(fold, MS.FOLD_TURNS[math.floor(rotation / (math.pi / 2) + 0.5) % 4], { flat = true })
end

-- The fold arrow retail's bag bar has (the game's gold arrow beside the themed bags) in the theme, turned again each
-- time the game turns it as the bar expands or folds.
local function skinFold()
  local fold = _G[MS.FOLD]
  if type(fold) ~= "table" or not fold.CreateTexture then return end
  turnFold(fold)
  if type(fold.UpdateOrientation) == "function" and type(hooksecurefunc) == "function" then
    hooksecurefunc(fold, "UpdateOrientation", ns.Guard("hook UpdateOrientation", turnFold))
  end
end

-- Every bag and menu button this client has, on its slot; the bags' fill kept
-- up as they change, and the slots re-sized when the text size or UI scale does.
local function skinButtons()
  for _, name in ipairs(MS.BAGS) do if type(_G[name]) == "table" then MS.SkinBag(_G[name]) end end
  for name, icon in pairs(MS.GLYPHS) do
    local b = _G[name]
    if type(b) == "table" and b.CreateTexture then MS.SkinButton(b, T.Icon(icon, MS.GLYPH_PX)) end
  end
  skinFold()
  MS.PaintBags()
  for _, e in ipairs(MS.BAG_EVENTS) do ns.On(e, MS.PaintBags) end
  ns.GetModule("Tooltips").AddItemLines(MS.BagLine)
  T.OnChanged(function() ns.OutOfCombat(MS.SizeSlots, "menuslots") end)
end

-- The strip's own frame: a HUD panel in the bottom-right corner that the player can
-- move, with the accent line between its two rows; the HUD surface, as the chat panel and the meter are.
local function makeStrip()
  local strip = T.HudPanel(CreateFrame("Frame", "Vanguard_MenuStrip", UIParent), { surface = true })
  strip:SetSize(2 * MS.MARGIN, MS.HEIGHT)
  ns.Mover(strip, "menustrip", L["Bags and game menu"], { "BOTTOMRIGHT", "BOTTOMRIGHT", -16, 20 })
  addDivider(strip)
  return strip
end

-- The bar in the bottom-right corner: the game's bag bar and micro menu in two
-- rows of slots, with the accent line between them.
local function buildStrip()
  MS.strip = makeStrip()
  for _, row in ipairs(MS.ROWS) do row.anchor = CreateFrame("Frame", nil, MS.strip) end
  for _, row in ipairs(MS.ROWS) do pinInto(row) end
  MS.FadeArt()
  keepShown()
  skinButtons()
  fadeDividers(_G[MS.ROWS[1].bar])
  MS.FitStrip()
  watchVisibility(MS.strip)
end

-- The quest tracker -------------------------------------------------------------------------

-- Whether Vanguard's own quest tracker shows (it hides the game's tracker, which then has
-- no business being pinned or skinned here); not while a quest addon's tracker has the job.
function MS.OwnTracker()
  local qt = ns.GetModule("QuestTracker")
  return qt ~= nil and ns.ModuleEnabled("QuestTracker") and qt.Shows(ns.Settings("QuestTracker", qt.defaults))
end

-- Keeps the game's tracker at its spot's height: the game sizes it to its managed container (or its Edit Mode
-- height) after each layout and on show (ObjectiveTrackerContainerMixin:UpdateHeight), with no SetPoint for
-- the pin to see. ns.Repin waits out combat and skips while the pin itself runs.
local function keepTrackerHeight(tracker)
  if type(tracker.UpdateHeight) ~= "function" or type(hooksecurefunc) ~= "function" then return end
  hooksecurefunc(tracker, "UpdateHeight", ns.Guard("hook UpdateHeight", ns.Repin))
end

-- Puts the game's tracker on its spot, no taller than it (its pin).
local function seatTracker(f)
  f:ClearAllPoints()
  ns.SetPointRaw(f, "TOPRIGHT", MS.trackerSpot, "TOPRIGHT", 0, 0)
  f:SetHeight(MS.TRACKER_H)
end

-- The tracker's spot under the info strip, and the game's tracker pinned into it
-- unless Vanguard's own tracker is on.
local function buildTracker()
  MS.trackerSpot = CreateFrame("Frame", "Vanguard_QuestTracker", UIParent)
  MS.trackerSpot:SetSize(MS.TRACKER_W, MS.TRACKER_H)
  ns.Mover(MS.trackerSpot, "questtracker", L["Quest tracker"], ns.GetModule("InfoStrip").TrackerPoint())
  local tracker = _G.ObjectiveTrackerFrame
  if MS.OwnTracker() or type(tracker) ~= "table" or not tracker.SetPoint then return end
  ns.Pin(tracker, seatTracker)
  keepTrackerHeight(tracker)
end

-- The quest tracker's look ------------------------------------------------------------------

-- Tracker header art that's faded ("All Objectives", "Quests"... each have their own).
MS.HEADER_ART = { "Background", "Shine", "Glow" }
-- The accent lines under the tracker's headers (repainted when the accent changes), and the header each runs under
-- (by line: Vanguard's own textures, nothing kept on the game's header).
MS.rules = {}
MS.ruleHeader = {}

-- Lays a header's accent line along its bottom edge between the band's rounded corners (T.CornerAt: the band is a HUD
-- panel, rounded with the Corners setting), so no part of it shows past the arcs; the whole width while they are square.
local function placeRule(rule)
  local header = MS.ruleHeader[rule]
  rule:ClearAllPoints()
  rule:SetPoint("BOTTOMLEFT", header, "BOTTOMLEFT", T.CornerAt(header, "BOTTOMLEFT"), 0)
  rule:SetPoint("BOTTOMRIGHT", header, "BOTTOMRIGHT", -T.CornerAt(header, "BOTTOMRIGHT"), 0)
end

-- Paints every header's accent line in the current accent and lays it between its header's corners again (the
-- Corners setting or the scale may have changed them).
local function paintRules()
  for _, rule in ipairs(MS.rules) do
    T.Tint(rule, "accent")
    placeRule(rule)
  end
end

-- A one-pixel accent line along a header's bottom edge, between its corners (placeRule).
local function addRule(header)
  local rule = T.Snap(header:CreateTexture(nil, "ARTWORK"))
  rule:SetTexture(T.WHITE)
  MS.ruleHeader[rule] = header
  placeRule(rule)
  T.PixelHeight(rule, header)
  MS.rules[#MS.rules + 1] = rule
  T.Tint(rule, "accent")
end

-- Shows a header's collapse arrow: Down while open, Right while collapsed.
function MS.PaintArrow(header, collapsed)
  vgArrow[header]:SetTexture(T.Icon(collapsed and "Right" or "Down"))
end

-- A header's collapse button: the game's art faded, the theme's arrow drawn on
-- it, following the header as it collapses and opens.
local function skinToggle(header)
  local b = header.MinimizeButton
  fadeStates(b)
  vgArrow[header] = T.Tint(T.Snap(b:CreateTexture(nil, "OVERLAY")), "text2")
  vgArrow[header]:SetSize(12, 12)
  vgArrow[header]:SetPoint("CENTER", b, "CENTER")
  MS.PaintArrow(header, false)
  if type(header.SetCollapsed) == "function" then hooksecurefunc(header, "SetCollapsed", ns.Guard("hook SetCollapsed", MS.PaintArrow)) end
end

-- Stops a header's add animation, now and each time the game plays it (a section shown again): it sweeps the
-- game's shine over the header and leaves the game's band at full alpha, which the themed header has no use for.
local function skipAddAnim(header)
  local anim = header.AddAnim
  if type(anim) ~= "table" or type(anim.Stop) ~= "function" then return end
  anim:Stop()
  if type(header.PlayAddAnimation) == "function" then
    hooksecurefunc(header, "PlayAddAnimation", ns.Guard("hook PlayAddAnimation", function() anim:Stop() end))
  end
end

-- One tracker header in the theme: its art faded, a flat band with an accent
-- line along the bottom, its title in the heading font (its color kept). Once.
function MS.SkinHeader(header)
  if vgHeader[header] then return end
  vgHeader[header] = true
  for _, key in ipairs(MS.HEADER_ART) do if type(header[key]) == "table" then header[key]:SetAlpha(0) end end
  skipAddAnim(header)
  T.HudPanel(header, { inset = true, alpha = 0.6 })
  addRule(header)
  if type(header.Text) == "table" then T.Text(header.Text, "heading", false) end
  if type(header.MinimizeButton) == "table" then skinToggle(header) end
end

-- Every tracker header there is now: the tracker's own and each section's.
function MS.SkinTracker()
  local tracker = _G.ObjectiveTrackerFrame
  if type(tracker.Header) == "table" then MS.SkinHeader(tracker.Header) end
  for _, section in ipairs(type(tracker.modules) == "table" and tracker.modules or {}) do
    if type(section.Header) == "table" then MS.SkinHeader(section.Header) end
  end
end

-- The theme font, scaled by Text size, on the tracker's font objects (the
-- quest titles and objectives keep the game's colors), kept after every theme change.
function MS.TrackerFonts()
  T.FontObjects(T.FONT_OBJECTS.tracker)
end

-- The quest tracker in the Vanguard look, kept up as the game adds sections
-- and as Text size or the accent changes.
local function lookTracker()
  local tracker = _G.ObjectiveTrackerFrame
  if MS.OwnTracker() or type(tracker) ~= "table" or type(hooksecurefunc) ~= "function" then return end
  MS.SkinTracker()
  MS.TrackerFonts()
  T.OnChanged(paintRules)
  T.OnScale(paintRules)
  if type(tracker.Update) == "function" then hooksecurefunc(tracker, "Update", ns.Guard("hook Update", MS.SkinTracker)) end
end

-- Module entry point (Core/Modules.lua): out of combat, since some of these hold secure buttons.
function MS.Enable(settings)
  MS.settings = settings
  ns.OutOfCombat(function()
    buildStrip()
    if settings.tracker then buildTracker() end
    if settings.trackerLook then lookTracker() end
  end)
end
