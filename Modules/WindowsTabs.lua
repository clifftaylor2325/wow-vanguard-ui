-- Game windows, tabs group: Tab buttons on every skinned window, the character pane's inner panels and the game's scroll bars, in the
-- Vanguard look. Filled by stream S7 of docs/handoff/RESKIN-PLAN.md.
--
-- This file registers no windows of its own: it dresses what the other groups registered. At
-- PLAYER_LOGIN it reads GW.ORDER, and when a part of the game loads (ADDON_LOADED) it reads that
-- part's GW.ON_DEMAND windows, so it keeps no list of other streams' windows. Its switch is
-- GW.settings.tabs; a window whose own group is switched off stays the game's, tabs and all.

local ADDON, ns = ...
local L = ns.L

-- Per-frame state kept off the game's frames (Core/Events.lua, ns.FrameState).
local vgTabPadded = ns.FrameState("vgTabPadded")
local vgSeeded = ns.FrameState("vgSeeded")
local vgUnmasked = ns.FrameState("vgUnmasked")
local vgLabelled = ns.FrameState("vgLabelled")
local vgIconMask = ns.FrameState("vgIconMask")

local T = ns.Theme

local GW = ns.GetModule("Windows")

-- How many tabs a PanelTemplates window can have (they are named <window>Tab1 ... Tab8).
GW.MAX_TABS = 8
-- Where a window keeps a tab system (TabSystemTemplate, Blizzard_SharedXML/Shared/TabSystem), as a path of
-- parentKeys: the window's own, the spellbook's categories, the talents page, the friends window's header, the
-- transmog window's Items / Sets / Custom Sets tabs and the housing dashboard's house info tabs.
GW.TAB_SYSTEMS = {
  { "TabSystem" }, { "CategoryTabSystem" }, { "TabHeaders" }, { "FriendsTabHeader", "TabSystem" },
  { "SpellBookFrame", "CategoryTabSystem" }, { "TalentsFrame", "TabSystem" },
  { "WardrobeCollection", "TabHeaders" }, { "HouseInfoContent", "ContentFrame", "TabSystem" },
}
-- The windows with side tabs, dressed by name whether or not another group registered them, on each client: the
-- character pane, the guild window (Communities), the inspect window and, on WoW Forever, the Legacy window and the
-- group finder (Retail's group finder has bottom tabs only).
GW.TAB_WINDOWS = ns.ClientData({
  forever = { "CharacterFrame", "CommunitiesFrame", "LegacySystemFrame", "InspectFrame", "LFGParentFrame" },
  retail = { "CharacterFrame", "CommunitiesFrame", "InspectFrame", "QuestMapFrame" },
})
-- Where those windows keep their side tabs, as parentKeys on the window (the Camelot character pane
-- keeps its own in a ModeTabs frame, which has a Tabs array too). LargeSideTabButtonTemplate and
-- RightSideTabTemplate (the guild window's) tabs; the professions window's (an overview tab and one for each
-- profession), the cooldown settings' three, the inspect window's guild tab, the housing dashboard's three and, on
-- Retail, the world map's quest panel's (Quests, Events, Map Legend).
GW.SIDE_TABS = {
  "CharacterTab", "ReputationTab", "SkillsTab", "PvPTab", "CurrencyTab", "StatisticsTab",
  "ChatTab", "RosterTab", "GuildBenefitsTab", "GuildInfoTab", "GuildPreferredPlaySettingsTab",
  "LegacyTreeTab", "LegacyChallengeTab", "LegacyRewardTrackTab", "ListingTab", "BrowsingTab", "WhoListingTab",
  "ProfessionsOverviewTab", "Professions1Tab", "Professions2Tab", "Professions3Tab", "Professions4Tab",
  "Professions5Tab", "Professions6Tab", "Professions7Tab", "SpellsTab", "AurasTab", "GroupBuffsTab", "GuildTab",
  "HouseInfoTabButton", "CatalogTabButton", "CollectionTabButton",
  "QuestsTab", "EventsTab", "MapLegendTab",
}
-- The frames a window keeps side tabs in besides itself, by parentKey: the character and inspect windows' ModeTabs and
-- the collections window's TabContainer. Every tab in their Tabs array is a side tab; the container is also moved out
-- past the window's padding as one (its tabs hang from it).
GW.TAB_HOLDERS = { "ModeTabs", "TabContainer" }
-- How many guild bank side tabs there are (GuildBankTab1 ... 8: a frame with a plate, and a .Button holding the icon).
GW.BANK_TABS = 8
-- How many frames deep inside a registered window its scroll bars are looked for (a bar is a ScrollBar
-- key on a frame; the lists and panes of the windows keep theirs within a few levels).
GW.SCROLL_DEPTH = 4
-- The windows already dressed (a window is hooked once).
local dressed = setmetatable({}, { __mode = "k" })

-- The part reached from frame by a path of parentKeys, or nil when a step is missing.
local function walk(frame, path)
  local part = frame
  for _, key in ipairs(path) do
    if type(part) ~= "table" then return nil end
    part = part[key]
  end
  return type(part) == "table" and part or nil
end

-- Adds a tab button to the list, once (anything that takes a script hook is one); side marks a side tab.
local function add(list, button, side)
  if type(button) ~= "table" or not button.HookScript or list.seen[button] then return end
  list.seen[button] = true
  list[#list + 1] = button
  list.side[button] = side
end

-- Adds the buttons of a window's parentArray of tabs (Tabs: PanelTabButtonTemplate's), as side tabs when side is set.
local function addArray(list, tabs, side)
  if type(tabs) ~= "table" then return end
  for _, button in ipairs(tabs) do add(list, button, side) end
end

-- Adds the side tabs a window (or a frame that holds its side tabs) has, by key and in its Tabs array (which is
-- all side tabs when sideArray is set: the window's own Tabs array is its bottom tabs).
local function addSide(list, holder, sideArray)
  if type(holder) ~= "table" then return end
  for _, key in ipairs(GW.SIDE_TABS) do add(list, holder[key], true) end
  addArray(list, holder.Tabs, sideArray)
end

-- Adds the side tabs the window's tab holders keep (GW.TAB_HOLDERS) and, on the character pane, the paper doll's
-- sidebar (the global PaperDollSidebarTabs frame; Camelot's has a Tabs array holding its four tabs, Retail's none).
local function addHolders(list, frame)
  for _, key in ipairs(GW.TAB_HOLDERS) do addSide(list, frame[key], true) end
  if frame == _G.CharacterFrame then addSide(list, _G.PaperDollSidebarTabs, true) end
end

-- Adds the buttons a tab system holds, by its accessor (TabSystemMixin:GetTabButton(tabID), nil past the last).
local function addSystem(list, system)
  if type(system) ~= "table" or type(system.GetTabButton) ~= "function" then return end
  -- A safety cap, three times the usual count: the loop stops at the first id with no tab, so the cap only matters
  -- for a system that never runs out.
  for id = 1, GW.MAX_TABS * 3 do
    local button = system:GetTabButton(id)
    if not button then return end
    add(list, button)
  end
end

-- Adds the buttons a PanelTemplates window names <window>Tab1 ... Tab8.
local function addNamed(list, name)
  for i = 1, GW.MAX_TABS do add(list, name and _G[name .. "Tab" .. i]) end
end

-- Every tab button a window has now: its Tabs array and side tabs, its named tabs and its tab systems'.
-- list.side marks the side tabs (by key).
function GW.TabButtons(frame)
  local list = { seen = {}, side = {} }
  addSide(list, frame)
  addHolders(list, frame)
  addNamed(list, frame.GetName and frame:GetName())
  for _, path in ipairs(GW.TAB_SYSTEMS) do addSystem(list, walk(frame, path)) end
  return list
end

-- A flag the game gives as a plain boolean, or nil when the client hides it (it can't be told then).
local function plainFlag(value)
  if ns.IsSecret(value) then return nil end
  return value == true
end

-- A side tab's checked state now, or nil when it can't be told (a CheckButton knows; a LargeSideTab shows it; the client
-- may hide either).
local function checkedNow(tab)
  if type(tab.GetChecked) == "function" then return plainFlag(tab:GetChecked()) end
  if type(tab.SelectedTexture) == "table" then return plainFlag(tab.SelectedTexture:IsShown()) end
end

-- The game checks a side tab as the window loads, before T.Tab hooks SetChecked: says the state once
-- more, so the selected tab is raised from the start.
local function seedChecked(tab)
  if vgSeeded[tab] or type(tab.SetChecked) ~= "function" then return end
  vgSeeded[tab] = true
  local on = checkedNow(tab)
  if on ~= nil then tab:SetChecked(on) end
end

-- The old right-side tab (RightSideTabTemplate) draws its frame as a texture with no key: faded, its icon kept.
local function fadeSideArt(tab)
  if tab.Background or tab.Left or type(tab.Icon) ~= "table" then return end
  T.FadeRegions(tab, { [tab.Icon] = true, [tab.IconOverlay or tab.Icon] = true })
end

-- One axis of a tab's offset from its window: when the tab's `near` side (LEFT, TOP...) is set on the window's
-- opposite `far` edge, the tab is outside the window there and goes `out` units that way; else its offset stays.
local function outside(point, relPoint, near, far, out, offset)
  if point:find(near) and relPoint:find(far) then return out end
  return offset
end

-- How much of a tab's height lies under its anchor point when it hangs under the window's bottom edge, by the row of
-- the tab's point: the middle row (CENTER, LEFT, RIGHT) half, the bottom row all of it. The top row has no entry:
-- a tab set by its top is already below the edge, and the edge mover below moves it.
GW.HUNG_ROWS = { MIDDLE = 0.5, BOTTOM = 1 }

-- The row of a tab's anchor point that hangs it under the window's bottom edge, or nil. A bottom row point counts only
-- when it names the same column as the window's (BOTTOMLEFT on BOTTOMLEFT): a side tab set BOTTOMLEFT on BOTTOMRIGHT
-- keeps its offset.
local function hungRow(point, relPoint)
  if point:find("TOP") then return nil end
  if not point:find("BOTTOM") then return "MIDDLE" end
  return point == relPoint and "BOTTOM" or nil
end

-- The offset that hangs a tab under the window's bottom edge (the merchant's tabs: CENTER on BOTTOMLEFT, 15 down; the
-- mail window's: BOTTOMLEFT on BOTTOMLEFT, 30 down) with its top edge `pad` units under that edge; nil for any other
-- anchor, or while the client hides the tab's height.
local function hungUnderBottom(tab, point, relPoint, y, pad)
  local row = relPoint:find("BOTTOM") and y < 0 and hungRow(point, relPoint)
  local height = row and ns.PlainNumber(tab:GetHeight())
  return height and -(pad + height * GW.HUNG_ROWS[row]) or nil
end

-- One anchor of a tab (as GetPoint gives it) moved out when it is set against an outer edge of its window, or hangs
-- under the bottom edge, as the arguments SetPoint takes (read through ns.PlainPoint); nothing when the
-- anchor is not on the window, or the client hides its offsets or its anchoring.
local function movedOut(tab, window, pad, point, rel, relPoint, x, y)
  if not (x and y) or rel ~= window or type(point) ~= "string" or type(relPoint) ~= "string" then return end
  x = outside(point, relPoint, "RIGHT", "LEFT", -pad, outside(point, relPoint, "LEFT", "RIGHT", pad, x))
  y = hungUnderBottom(tab, point, relPoint, y, pad) or y
  y = outside(point, relPoint, "BOTTOM", "TOP", pad, outside(point, relPoint, "TOP", "BOTTOM", -pad, y))
  return point, rel, relPoint, x, y
end

-- How far a tab set against an outer edge of its window moves out: its panel's padding, one pixel in so their borders meet.
function GW.TabPad(window)
  return T.Padding(window) - T.Pixel(window)
end

-- Moves a tab (or a holder of tabs, which has two anchors) set against an outer edge of its window out to its
-- panel's padded edge (one pixel in, so their borders meet), once: the panel reaches past the window, and would
-- cover the tab's near end. `pad` moves it less where the room past the window is short (the social window's side tabs).
function GW.ClearPadding(tab, window, pad)
  local count, moved = tab:GetNumPoints(), {}
  pad = pad or GW.TabPad(window)
  if vgTabPadded[tab] or pad <= 0 or count < 1 or count > 2 then return end
  vgTabPadded[tab] = true
  for i = 1, count do moved[i] = { movedOut(tab, window, pad, ns.PlainPoint(tab, i)) } end
  for _, anchor in ipairs(moved) do if anchor[1] then tab:SetPoint(unpack(anchor)) end end
end

-- Pads a tab again after the game re-anchored it (a refreshed tab set): clears its once-flag, then pads it (by `pad`
-- when given, as GW.ClearPadding).
function GW.PadTabAgain(tab, window, pad)
  vgTabPadded[tab] = nil
  GW.ClearPadding(tab, window, pad)
end

-- Takes the game's rounded mask off an icon tab's icon, once (the mask sits a little off the icon's centre, so its
-- art showed off-centre with round corners; the pool reuses the tab, and the mask stays off).
local function unmaskIcon(button)
  if vgUnmasked[button] or type(button.IconMask) ~= "table" then return end
  vgUnmasked[button] = true
  button.Icon:RemoveMaskTexture(button.IconMask)
end

-- An icon tab (a tab system's tab with an icon: WoW Forever's spellbook schools): a square `size` units across, larger
-- than the game's 32 so the school icons read at a glance (Cliff, 12-08), its icon rounded by `mask`
-- (Media/Textures/IconRoundMask) inside the tab's arcs; the row sits `gap` units above the page well.
GW.ICON_TAB = { size = 40, mask = "IconRoundMask", gap = T.SPACE.tight }

-- Rounds an icon tab's icon inside its arcs (within a fifth of a pixel at every UI scale) with one mask over the whole
-- icon (a texture takes at most three masks, so not one for each corner), made once; the pool reuses the tab, and the
-- mask stays on.
local function roundIcon(button, icon)
  if vgIconMask[button] or type(button.CreateMaskTexture) ~= "function" then return end
  local mask = button:CreateMaskTexture()
  mask:SetTexture(T.Texture(GW.ICON_TAB.mask), "CLAMPTOBLACKADDITIVE", "CLAMPTOBLACKADDITIVE")
  mask:SetAllPoints(icon)
  icon:AddMaskTexture(mask)
  vgIconMask[button] = mask
end

-- An icon tab row's bottom set GW.ICON_TAB.gap above the spellbook's page well (its book's PagedSpellsFrame), at the
-- game's own left offset, out of combat (the well holds the spell buttons): at the game's anchor, the larger tabs hung
-- over the well's top edge. A row in another frame, already moved, or whose anchoring the client hides stays. Keyed
-- by the row: the game adds its tabs again on each SPELLS_CHANGED, and a fight queues one move, not one per tab.
local function seatIconRow(row)
  local book = type(row) == "table" and row.GetParent and row:GetParent()
  local well = type(book) == "table" and book.PagedSpellsFrame
  if type(well) ~= "table" then return end
  local point, rel, _, x = ns.PlainPoint(row, 1)
  if point ~= "TOPLEFT" or rel ~= book or not x then return end
  ns.OutOfCombat(function()
    row:ClearAllPoints()
    row:SetPoint("BOTTOMLEFT", well, "TOPLEFT", x, GW.ICON_TAB.gap)
  end, row)
end

-- An icon tab's icon filling its `side`-unit square one pixel inside the border like an action button's, bevel cropped
-- and corners rounded. The game anchors the icon at the tab's bottom and centre (which stretches it to the tab's
-- height), so it is anchored at the centre alone, the point the game sets again on each selection.
local function fillIconTab(button, icon, side)
  local inner = T.PixelRound(button, side - 2 * T.Pixel(button))
  icon:ClearAllPoints()
  icon:SetPoint("CENTER", button, "CENTER")
  icon:SetSize(inner, inner)
  T.Crop(icon)
  roundIcon(button, icon)
end

-- An icon tab made a GW.ICON_TAB square with its icon filling it (its game's off-centre mask off) and its row seated
-- above the page well. The game sizes the tab from its icon as it adds it, so this runs after every AddTab; the
-- spellbook re-adds its tabs and lays them out each time it opens. A tab with no height yet keeps the game's look.
local function fitIconTab(button)
  local icon, height = button.Icon, ns.PlainNumber(button:GetHeight())
  if not button.tabIcon or type(icon) ~= "table" or not icon.SetTexCoord or not height or height <= 0 then return end
  unmaskIcon(button)
  local side = T.PixelRound(button, GW.ICON_TAB.size)
  button:SetSize(side, side)
  fillIconTab(button, icon, side)
  seatIconRow(button:GetParent())
end

-- The windows (by name) whose game code anchors its tabs again each time it shows (Retail's Adventure Guide), filled
-- by the Retail files; their tabs are moved out past the padding again after each such anchoring.
GW.TABS_REANCHORED = {}

-- Lets a tab the game anchors again (ClearAllPoints, then its raw anchor) be moved out again, when its window is one
-- of GW.TABS_REANCHORED.
local function padAfterReanchor(button, window)
  if type(window.GetName) ~= "function" or not GW.TABS_REANCHORED[window:GetName() or ""] then return end
  GW.HookAfter(button, "ClearAllPoints", function() vgTabPadded[button] = nil end)
end

-- The game's functions that move a bottom tab's label for its state, for the old raised art (PanelTemplates_SelectTab
-- drops it a few units, PanelTemplates_DeselectTab lifts it): on the flat theme tabs that read as two labels at two
-- heights side by side.
GW.TAB_LABEL_MOVERS = { "PanelTemplates_SelectTab", "PanelTemplates_DeselectTab" }

-- Puts a dressed bottom tab's label (its font string) back in the tab's middle, after the game moved it; a tab
-- Vanguard never dressed, a side tab or an icon tab keeps the game's offset.
local function centreLabel(tab)
  if type(tab) ~= "table" or not vgLabelled[tab] then return end
  local label = tab:GetFontString()
  if type(label) ~= "table" or not label.SetPoint then return end
  label:ClearAllPoints()
  label:SetPoint("CENTER", tab, "CENTER", 0, 0)
end

-- Has each of the game's label movers this client has put a dressed tab's label back in its middle after it runs.
local function watchLabels()
  if type(hooksecurefunc) ~= "function" then return end
  for _, name in ipairs(GW.TAB_LABEL_MOVERS) do
    if type(_G[name]) == "function" then hooksecurefunc(name, ns.Guard("hook " .. name, centreLabel)) end
  end
end

-- Whether a tab is a bottom tab with a label (not a side tab or an icon tab).
local function isLabelTab(button, side)
  return side ~= true and button.tabIcon == nil and type(button.GetFontString) == "function"
end

-- Marks a bottom tab with a label (not a side tab or an icon tab) as one whose label stays in its middle, and puts it there.
local function labelInMiddle(button, side)
  if not isLabelTab(button, side) then return end
  vgLabelled[button] = true
  centreLabel(button)
end

-- The side of its window an anchor on it sets a tab beside, outside it: "left" (the tab's right edge on the window's
-- left edge) or "right" (the other way); nil for any other anchor.
local function besideSide(point, relPoint)
  return outside(point, relPoint, "RIGHT", "LEFT", "left", outside(point, relPoint, "LEFT", "RIGHT", "right", nil))
end

-- The side of its window a side tab hangs beside ("left" or "right"), read from the first anchor on the window along
-- what it hangs from: its own, the tab above it in a chain (the guild bank's, Forever's bank pages) or its holder
-- (GW.TAB_HOLDERS); GW.ClearPadding moves each such anchor out to the panel's edge. nil for a tab inside the window
-- (the paper doll's sidebar tabs) or one whose anchoring the client hides.
local function sideOfWindow(tab, window)
  local frame = tab
  for _ = 1, GW.MAX_TABS * 3 do
    local point, rel, relPoint = ns.PlainPoint(frame, 1)
    if rel == window then return point and besideSide(point, relPoint) or nil end
    if type(rel) ~= "table" then return nil end
    frame = rel
  end
end

-- Where a tab joins its window (T.Tab's opts.joined): a label tab hangs below it, or off the top of the box under it
-- when the game says so (a tab system's isTabOnTop: Interface/AddOns/Blizzard_SharedXML/Shared/TabSystem/
-- TabSystemTemplates.xml, TabSystemTopButtonTemplate: the friends, spellbook and transmog tabs); any other tab sits
-- beside it when it was set against its side (sideOfWindow), else it is not joined (false).
local function tabJoin(button, window, side)
  if not isLabelTab(button, side) then return sideOfWindow(button, window) or false end
  return button.isTabOnTop == true and "top" or true
end

-- A side tab hung under the one above it (TOPLEFT on its BOTTOMLEFT) more than T.SPACE.tight below it moved up to
-- that gap: the guild window's tabs keep 20 between them for the game's old 64-unit frame art, and on the flat theme
-- tabs that reads as a column of loose squares. A tab hung any other way, or whose anchoring the client hides, keeps it.
function GW.TightenSideTab(tab)
  local point, rel, relPoint, x, y = ns.PlainPoint(tab, 1)
  if point ~= "TOPLEFT" or relPoint ~= "BOTTOMLEFT" or type(rel) ~= "table" or x ~= 0 then return end
  if not y or y >= -T.SPACE.tight then return end
  tab:SetPoint(point, rel, relPoint, 0, -T.SPACE.tight)
end

-- The guild window's side tabs pulled together again after the game hangs its info tab under the roster tab (its
-- UpdateCommunitiesTabs, for a guild without perks or reputation).
local function tightenGuildTabs(window)
  for _, key in ipairs(GW.SIDE_TABS) do
    if type(window[key]) == "table" and window[key].SetPoint then GW.TightenSideTab(window[key]) end
  end
end

-- One tab button of a window in the theme, whichever template it came from: out past the window's padding,
-- a side tab's or icon tab's icon greyed while another is selected, and a bottom tab's label in its middle.
local function dressTab(button, window, side)
  padAfterReanchor(button, window)
  GW.ClearPadding(button, window)
  if side == true then GW.TightenSideTab(button) end
  fitIconTab(button)
  local iconTab = button.tabIcon ~= nil or nil
  T.Tab(button, { dimIcon = side == true or iconTab, joined = tabJoin(button, window, side), round = iconTab })
  seedChecked(button)
  fadeSideArt(button)
  labelInMiddle(button, side)
end

-- A side tab a window takes from a pool (LargeSideTabButtonTemplate: WoW Forever's bank page tabs,
-- Modules/ForeverBank.lua), dressed as the window's own side tabs are.
function GW.DressSideTab(tab, window)
  dressTab(tab, window, true)
end

-- One guild bank side tab (a frame with a bronze plate and a .Button, the check button that holds the icon): out
-- past the window's padding, the plate faded, the button a tab in the theme with its icon and the search dimmer kept,
-- squared on the side that meets the window as its frame is.
local function dressBankTab(tab, window)
  GW.ClearPadding(tab, window)
  T.FadeRegions(tab)
  local button = tab.Button
  if type(button) ~= "table" or not button.HookScript then return end
  T.Tab(button, { joined = sideOfWindow(tab, window) or false })
  T.FadeRegions(button, GW.KeepKeys(button, { "IconTexture", "SearchOverlay" }))
  seedChecked(button)
end

-- The guild bank window's side tabs, GuildBankTab1 ... 8 (made with the window, shown as the guild has tabs).
local function dressBankTabs(frame)
  if frame ~= _G.GuildBankFrame then return end
  for i = 1, GW.BANK_TABS do
    local tab = _G["GuildBankTab" .. i]
    if type(tab) == "table" and tab.GetRegions then ns.Try("bank tab", dressBankTab, tab, frame) end
  end
end

-- Moves each of the window's tab holders (GW.TAB_HOLDERS) out past the padding, as its tabs are.
local function clearHolders(frame)
  for _, key in ipairs(GW.TAB_HOLDERS) do
    local holder = frame[key]
    if type(holder) == "table" and holder.GetPoint then ns.Try("tab holder", GW.ClearPadding, holder, frame) end
  end
end

-- Moves each of the window's tab systems (GW.TAB_SYSTEMS) set against an outer edge of the window out past the padding,
-- as a holder is: its tab buttons hang from it, not from the window (one set inside the window, such as the friends
-- window's header, keeps its place).
local function clearSystems(frame)
  for _, path in ipairs(GW.TAB_SYSTEMS) do
    local system = walk(frame, path)
    if type(system) == "table" and system.GetPoint then ns.Try("tab system", GW.ClearPadding, system, frame) end
  end
end

-- Puts every tab button the window has now in the theme; a button that fails leaves the others alone.
function GW.DressTabs(frame)
  local list = GW.TabButtons(frame)
  clearHolders(frame)
  clearSystems(frame)
  for _, button in ipairs(list) do ns.Try("tab button", dressTab, button, frame, list.side[button]) end
  dressBankTabs(frame)
  GW.FadeParts(frame, { "TabIndicators" })
  GW.HookAfter(frame, "UpdateCommunitiesTabs", tightenGuildTabs)
end

-- Dresses the tabs a window's tab systems add later (they make their buttons as pages are set up).
local function watchSystems(frame)
  for _, path in ipairs(GW.TAB_SYSTEMS) do
    local system = walk(frame, path)
    if system and type(system.AddTab) == "function" then hooksecurefunc(system, "AddTab", ns.Guard("hook AddTab", function() GW.DressTabs(frame) end)) end
  end
end

-- Inside the character pane -----------------------------------------------------------------

-- The character pane's lists (the Camelot pane's sub-frames; statistics loads with Blizzard_Statistics): each has a
-- ScrollBox whose rows are made as they scroll in.
GW.PANE_LISTS = { "ReputationFrame", "SkillsFrame", "TokenFrame", "StatisticsFrame" }
-- The stat boxes (player and pet): scroll boxes of stat category headers and stat lines.
GW.STAT_BOXES = { "CharacterStatsPaneScrollBox", "CharacterStatsPanePetScrollBox" }
-- The parts of a list entry's Content that are a ColoredProgressBar (a reputation bar, a skill bar).
GW.ROW_BARS = { "ReputationBar", "SkillsBar" }
-- What is watched once: a frame the dressers hook or dress for good (side panes, the flyout, the appearances grid).
local watched = setmetatable({}, { __mode = "k" })

-- The frame art the retail reputation bar (ReputationBarTemplate, a real StatusBar) draws around its fill: the two
-- end caps and the black backdrop. A bar without them (the pet's, the stable's) skips each key.
GW.STATUS_BAR_ART = { "LeftTexture", "RightTexture", "Background" }

-- A real StatusBar in the theme: the game's frame art faded and the bar a window meter (T.Meter: a flat fill with round
-- ends on a faint capsule track; the game's colour stays: a reputation bar's says the standing).
local function skinStatusBar(bar)
  GW.FadeParts(bar, GW.STATUS_BAR_ART)
  T.Meter(bar)
end

-- A reputation or skill bar in the theme. The game's (ColoredProgressBarTemplate) is a frame with a
-- Fill texture it sizes and colours itself: its backdrop is faded and an inset panel put behind the
-- Fill, which stays the game's (its colour says the standing). A real StatusBar gets skinStatusBar.
function GW.SkinBar(bar)
  if type(bar) ~= "table" then return end
  if type(bar.Fill) == "table" then
    T.Panel(bar, { inset = true, noSheen = true })
    T.FadeRegions(bar, GW.KeepKeys(bar, { "Fill" }))
  elseif type(bar.SetStatusBarTexture) == "function" then
    skinStatusBar(bar)
  end
end

-- The profession rank bar: a real StatusBar is the theme's flat bar. A frame with a Fill (the game's leafy art, sized by the
-- game and wider than its border) gets the same flat track, its overflow clipped so the fill sits inside the box, and its
-- spark and glow hidden. Anything else is skipped.
function GW.SkinRankBar(bar)
  if type(bar) ~= "table" then return end
  if type(bar.SetStatusBarTexture) == "function" then return GW.SkinProgress(bar) end
  if type(bar.Fill) ~= "table" then return end
  GW.SkinBar(bar)
  if bar.SetClipsChildren then bar:SetClipsChildren(true) end
  for _, key in ipairs({ "Spark", "Glow" }) do
    if type(bar[key]) == "table" and bar[key].SetAlpha then bar[key]:SetAlpha(0) end
  end
end

-- A font string coloured by token (text) when it is one; anything else is skipped.
local function colorText(fs, token)
  if type(fs) == "table" and fs.SetTextColor then T.Color(fs, token) end
end

-- The atlases the game sets on a list's fold marks (a header's StateIcon, a sub-header's toggle; Camelot
-- ReputationFrame and StatisticsFrame), each -> whether it says the group is folded. Pressed states are not listed.
GW.FOLD_ATLASES = {
  ["common-button-list-plus"] = true, ["common-button-list-minus"] = false,
  campaign_headericon_closed = true, campaign_headericon_open = false,
}
-- How big the theme chevron drawn in place of a fold mark is (units), as a section header's.
GW.FOLD_GLYPH = 12
-- The chevron drawn for each fold mark (the game's texture -> Vanguard's).
local vgFold = ns.FrameState("vgFold")

-- Points a fold mark's chevron for the atlas the game just set on the mark: Right while folded, Down while open.
local function pointFold(mark, atlas)
  local folded = GW.FOLD_ATLASES[atlas]
  if folded ~= nil then vgFold[mark]:SetTexture(T.Icon(folded and "Right" or "Down")) end
end

-- Hides a game fold mark (the plus and minus) and draws the theme's chevron in text2 over it, on a frame of its own
-- on host (so fading host's art never fades it), following each atlas the game sets on the mark; open (Down) until an
-- atlas says otherwise, so a mark never goes blank. Made once.
local function foldChevron(host, mark)
  if type(mark) ~= "table" or not mark.SetAtlas then return end
  mark:SetAlpha(0)
  if vgFold[mark] then return end
  local holder = CreateFrame("Frame", nil, host)
  holder:SetAllPoints(mark)
  vgFold[mark] = T.Tint(T.Snap(holder:CreateTexture(nil, "OVERLAY")), "text2")
  T.PixelSize(vgFold[mark], GW.FOLD_GLYPH, GW.FOLD_GLYPH, true)
  vgFold[mark]:SetPoint("CENTER")
  pointFold(mark, mark:GetAtlas() or "common-button-list-minus")
  GW.HookAfter(mark, "SetAtlas", pointFold)
end

-- A list's header row (a banner texture, a name and the plus/minus StateIcon) as a flat button with the theme's
-- fold chevron for its plus/minus, its name (the game's gold) in the text colour.
local function skinHeader(row)
  T.Button(row)
  foldChevron(row, row.StateIcon)
  colorText(row.Name, "text")
end

-- A sub-header's fold button (ToggleCollapseButton: the game's red plus and minus squares) faded, the theme's
-- chevron in its place following the atlas the game sets on its normal texture.
local function skinFoldButton(button)
  if type(button) ~= "table" or not button.GetNormalTexture then return end
  T.FadeRegions(button)
  foldChevron(button, button:GetNormalTexture())
end

-- An entry's rounded highlight (Content.BackgroundHighlight, which the game shows at a low alpha under the mouse and
-- on the selected row) hidden for the row's theme look; kept for a faction at war, whose red says so, as a flat band.
-- A row the game has not filled yet (no elementData: IsAtWar would index nil) is left until its first refresh.
local function followHighlight(row)
  if row.elementData == nil then return end
  local atWar = type(row.IsAtWar) == "function" and row:IsAtWar()
  if not atWar then row.Content.BackgroundHighlight:SetAlpha(0) end
  if type(row.IsSelected) == "function" then T.SelectRow(row, ns.IsTrue(row:IsSelected())) end
end

-- A list entry (a faction, a statistic, a sub-header) as a theme row: the game's rounded highlight pieces made flat
-- and shown only for a faction at war, the one selected look on the row the game selects, after each refresh (the game
-- refreshes a row as it fills it, which comes after the acquire this runs on).
local function dressEntryRow(row)
  local glow = row.Content.BackgroundHighlight
  if type(glow) ~= "table" or not row.CreateTexture then return end
  T.Row(row)
  for _, piece in ipairs(glow.TextureRegions or {}) do piece:SetTexture(T.WHITE) end
  GW.HookAfter(row, "RefreshBackgroundHighlight", followHighlight)
  followHighlight(row)
end

-- One row of a pane list: a header as a flat button; an entry as a theme row with its progress bar in the theme and
-- its fold button (a sub-header's) as a chevron.
local function skinRow(row)
  if type(row) ~= "table" then return end
  if type(row.StateIcon) == "table" then return skinHeader(row) end
  if type(row.Content) ~= "table" then return end
  for _, key in ipairs(GW.ROW_BARS) do GW.SkinBar(row.Content[key]) end
  dressEntryRow(row)
  skinFoldButton(row.ToggleCollapseButton)
end

-- A stat category's header (it has a Title): its title plate faded and no box of its own, its title a section head
-- (small grey capitals, as Vanguard's own windows head their sections), so the stats read as one list under headings.
local function skinCategory(frame)
  if type(frame) ~= "table" or type(frame.Title) ~= "table" then return end
  GW.FadeParts(frame, { "Background" })
  GW.SkinSection(frame.Title)
end

-- A row of a stat box: a category header as a section head, a stat line (a Label and a zebra Background) with its stripe
-- faded, so the box's inset shows through, and its name (the game's gold) in the text colour.
local function skinStatRow(row)
  if type(row) ~= "table" then return end
  skinCategory(row)
  if type(row.Title) == "table" or type(row.Label) ~= "table" then return end
  GW.FadeParts(row, { "Background" })
  colorText(row.Label, "text")
end

-- The ScrollBox of the frame of that name, if the client has one.
local function boxOf(name)
  local frame = _G[name]
  return type(frame) == "table" and frame.ScrollBox or nil
end

-- Watches the rows of every pane list and stat box this client has.
local function watchLists()
  for _, name in ipairs(GW.PANE_LISTS) do GW.WatchRows(boxOf(name), skinRow) end
  for _, name in ipairs(GW.STAT_BOXES) do GW.WatchRows(boxOf(name), skinStatRow) end
end

-- The stat categories the pane keeps as plain frames (the item level, attributes and enhancements boxes), and the
-- item level's plate faded with no box of its own (the number sits on the stats well under its section head).
local function skinStatCategories()
  local pane = _G.CharacterStatsPane
  if type(pane) ~= "table" or not pane.GetChildren then return end
  for _, child in ipairs({ pane:GetChildren() }) do skinCategory(child) end
  if type(pane.ItemLevelFrame) == "table" then GW.FadeParts(pane.ItemLevelFrame, { "Background" }) end
end

-- The stat boxes themselves (player and pet): the bronze inside-frame edge, the class crest behind the list and the
-- rule under it faded, a flat inset panel in their place (square where it meets the model's, on WoW Forever).
local function flattenStatBoxes()
  for _, name in ipairs(GW.STAT_BOXES) do
    local box = _G[name]
    if type(box) == "table" and box.GetRegions then
      T.FadeRegions(box)
      T.Panel(box, ns.IsForever() and GW.JoinedWell(GW.STATS_SEAM) or GW.WELL)
    end
  end
end

-- The honor tab's gold texts (the season timer, the season's name, the progress line) in the text colour.
local function colorHonorTexts(frame)
  local info = type(frame.MainInfoFrame) == "table" and frame.MainInfoFrame or {}
  colorText(frame.SeasonTimerField, "text")
  colorText(info.CurrentSeasonField, "text")
  colorText(info.CurrentRankProgressField, "text")
end

-- The honor tab's decorative art faded: the line under the rank and the glow behind its ring. The ring,
-- its badge and the rank texts are the content and stay the game's.
local function skinPvPRank(frame)
  colorHonorTexts(frame)
  local info = frame.MainInfoFrame
  if type(info) ~= "table" then return end
  T.FadeRegions(info)
  local ring = info.RankProgressBarDisplay
  if type(ring) == "table" and ring.GetRegions then T.FadeRegions(ring, GW.KeepKeys(ring, { "Background", "Bar", "FactionBadge" })) end
end

-- The side panes (CharacterFrameSidePaneTemplate: the entry you picked, in words, beside the list), each as the path
-- of parentKeys from a global to the pane: reputation, skills, currency and the honor tab.
GW.SIDE_PANES = {
  { "ReputationFrame", "ReputationDetailFrame" }, { "SkillsFrame", "SkillDetailFrame" },
  { "TokenFrame", "DetailFrame" }, { "TokenFrame", "Popup" }, { "PVPRankFrame", "DetailFrame" },
}
-- The methods a side pane adds rows with, and which argument is the label's colour (0: it takes none). The game
-- paints a label gold unless it is given another colour; gold goes to the text colour, a given colour is content.
GW.SIDE_ROWS = { AddRow = 3, AddWrappedRow = 2, AddIconRow = 3, AddCategory = 0 }
-- The check boxes and push buttons the reputation and currency panes hold, by key (AtWarCheckbox is dressed apart:
-- its label is red on purpose).
GW.PANE_CHECKS = { "MakeInactiveCheckbox", "WatchFactionCheckbox", "InactiveCheckbox", "BackpackCheckbox" }
GW.PANE_BUTTONS = { "ViewRenownButton", "CurrencyTransferToggleButton" }
-- The slot tile of each side pane icon row (the row's side table, not a field on the game's frame).
local vgSideSlot = ns.FrameState("vgSideSlot")

-- The rows a side pane shows now: the shown children of its Content.
local function paneRows(pane)
  local rows, content = {}, pane.Content
  if type(content) ~= "table" or not content.GetChildren then return rows end
  for _, row in ipairs({ content:GetChildren() }) do
    if row.IsShown and ns.IsTrue(row:IsShown()) then rows[#rows + 1] = row end
  end
  return rows
end

-- The row the game added last: the shown one numbered last (layoutIndex, set by AcquireRow).
local function lastRow(pane)
  for _, row in ipairs(paneRows(pane)) do
    if row.layoutIndex == pane.layoutIndex then return row end
  end
end

-- A slot tile behind a side pane row's icon, once (the row's bronze plate is faded): a quiet T.Slot on a frame the
-- size of the icon, a level under the row so the icon the row draws stays on top.
local function iconSlot(row)
  local icon = row.Icon
  if vgSideSlot[row] or type(row.IconSlot) ~= "table" or type(icon) ~= "table" or not row.GetFrameLevel then return end
  local slot = CreateFrame("Frame", nil, row)
  slot:SetFrameLevel(math.max((ns.PlainNumber(row:GetFrameLevel()) or 1) - 1, 0))
  slot:SetAllPoints(icon)
  T.Slot(slot, { quiet = true })
  vgSideSlot[row] = slot
end

-- A side pane row's art: its plate (a category's Background, an icon row's IconSlot) faded, the icon on a slot tile.
local function dressRowArt(row)
  GW.FadeParts(row, { "Background", "IconSlot" })
  iconSlot(row)
end

-- A side pane row's label: the text colour when the game left it gold (no colour given, or its own gold); a colour the
-- game chose is kept, and the label's remembered token dropped so a theme refresh does not repaint over it.
local function colorRowLabel(row, color)
  if type(row.Label) ~= "table" then return end
  if color == nil or color == _G.NORMAL_FONT_COLOR then return colorText(row.Label, "text") end
  if row.Label.GetTextColor then T.ColorRGB(row.Label, row.Label:GetTextColor()) end
end

-- Hooks one row-adding method of a side pane: the row it added is dressed, and its label goes to the text colour
-- when the game left it gold (no colour given, or the game's own gold).
local function hookRows(pane, method, at)
  if type(pane[method]) ~= "function" then return end
  hooksecurefunc(pane, method, ns.Guard("hook " .. method, function(_, ...)
    local row, color = lastRow(pane), at > 0 and (select(at, ...)) or nil
    if not row then return end
    dressRowArt(row)
    colorRowLabel(row, color)
  end))
end

-- A side pane's heading (the game's gold, set again by SetPaneTitleColor) in the heading role and the text colour.
local function dressPaneTitle(pane)
  local title = pane.Title
  if type(title) ~= "table" or not title.SetFont then return end
  T.Text(title, "heading", "text")
  if type(pane.SetPaneTitleColor) ~= "function" then return end
  hooksecurefunc(pane, "SetPaneTitleColor", ns.Guard("hook SetPaneTitleColor", function() T.Color(title, "text") end))
end

-- How close a colour channel must be to the game's gold to count as it (colours come back as floats).
GW.GOLD_TOLERANCE = 0.01

-- Whether a font string is in the game's gold (NORMAL_FONT_COLOR); no when it can't be read.
local function isGold(fs)
  local gold = _G.NORMAL_FONT_COLOR
  if type(gold) ~= "table" or type(gold.GetRGB) ~= "function" or type(fs) ~= "table" or not fs.GetTextColor then return false end
  local r, g, b = fs:GetTextColor()
  r, g, b = ns.PlainNumber(r), ns.PlainNumber(g), ns.PlainNumber(b)
  if not (r and g and b) then return false end
  local gr, gg, gb = gold:GetRGB()
  return math.abs(r - gr) + math.abs(g - gg) + math.abs(b - gb) < GW.GOLD_TOLERANCE
end

-- A side pane's check box (T.CheckBox), its label in the text colour while the game has it gold (a grey one, for a
-- box that can't be used, stays grey), unless keepLabel is set.
local function paneCheck(box, keepLabel)
  if type(box) ~= "table" or not box.GetChecked or not box.HookScript then return end
  T.CheckBox(box)
  if not keepLabel and isGold(box.Label) then colorText(box.Label, "text") end
end

-- A side pane's push button as a theme button.
local function paneButton(button)
  if type(button) == "table" and button.CreateTexture then T.Button(button) end
end

-- The parts the reputation and currency panes hold besides the common ones: check boxes (At war keeps its red
-- label), the standing bar and the push buttons.
local function paneParts(pane)
  paneCheck(pane.AtWarCheckbox, true)
  for _, key in ipairs(GW.PANE_CHECKS) do paneCheck(pane[key]) end
  for _, key in ipairs(GW.PANE_BUTTONS) do paneButton(pane[key]) end
  GW.SkinBar(pane.StandingBar)
end

-- Whether a font string wears the colour of its own remembered token: Vanguard's repaint (a theme refresh), not the
-- game's, so there is nothing of the game's to keep.
local function paintedByTheme(fs)
  local token = fs.GetTextColor and T.ColorToken(fs)
  if not token then return false end
  local r, g, b = fs:GetTextColor()
  local tr, tg, tb = T.RGB(token)
  r, g, b = ns.PlainNumber(r), ns.PlainNumber(g), ns.PlainNumber(b)
  return r ~= nil and g ~= nil and b ~= nil and math.abs(r - tr) + math.abs(g - tg) + math.abs(b - tb) < GW.GOLD_TOLERANCE
end

-- A check box label the game just painted: the text colour when it is gold; when it is the game's own colour (a grey),
-- that colour kept and the label's remembered token dropped, so a theme refresh does not repaint over it. A colour
-- the client hides is left alone (SetTextColor refuses a secret from addon code).
local function lightOrForget(fs)
  if isGold(fs) then return colorText(fs, "text") end
  if not paintedByTheme(fs) then GW.ForgetToken(fs) end
end

-- Puts one check box label back in the text colour whenever the game paints it gold (a grey one stays grey). Retail
-- sets it in the pane's Refresh, which an EventRegistry callback holds by value, so a hook on the pane never runs.
local function keepLabelLight(label)
  GW.HookAfter(label, "SetTextColor", lightOrForget)
end

-- After the pane's Refresh (each entry picked), its check box labels the game painted gold again go back to the
-- text colour; a grey one (a faction that can't be made inactive) stays the game's grey.
local function keepCheckLabels(pane)
  for _, key in ipairs(GW.PANE_CHECKS) do
    if type(pane[key]) == "table" then keepLabelLight(pane[key].Label) end
  end
  if type(pane.Refresh) ~= "function" then return end
  hooksecurefunc(pane, "Refresh", ns.Guard("hook pane Refresh", function()
    for _, key in ipairs(GW.PANE_CHECKS) do
      if type(pane[key]) == "table" then lightOrForget(pane[key].Label) end
    end
  end))
end

-- A side pane that floats as a dialog (Retail's reputation detail box and currency options: a DialogBorder frame, and
-- for the first a parchment texture): the border and the pane's own textures faded, a flat panel behind it, with the
-- black outer edge (it stands beside the window, over the world). Camelot's panes have no Border and keep the look
-- they have. The box is moved out past the window panel's padding, as a side tab is, so its left edge meets the
-- panel's edge instead of lying over it.
local function dressDialogPane(pane)
  if type(pane.Border) ~= "table" then return end
  GW.FadeParts(pane, { "Border" })
  T.FadeRegions(pane)
  T.Panel(pane, { noSheen = true, outer = true })
  local _, anchorFrame = ns.PlainPoint(pane, 1)
  if type(anchorFrame) == "table" and _G.CharacterFrame then GW.ClearPadding(pane, anchorFrame, GW.TabPad(_G.CharacterFrame)) end
end

-- One side pane in the theme, once: its heading, its rule faded, its rows as the game adds them (those it has now
-- too) and its own parts. The description's scroll bar is reached with the window's (GW.SCROLL_KEYS).
local function dressSidePane(pane)
  if type(pane) ~= "table" or watched[pane] then return end
  watched[pane] = true
  GW.FadeParts(pane, { "Divider" })
  dressDialogPane(pane)
  dressPaneTitle(pane)
  for _, row in ipairs(paneRows(pane)) do dressRowArt(row) end
  for method, at in pairs(GW.SIDE_ROWS) do hookRows(pane, method, at) end
  paneParts(pane)
  keepCheckLabels(pane)
end

-- The side panes this client has (the currency one once its part of the game has loaded).
local function dressSidePanes()
  for _, path in ipairs(GW.SIDE_PANES) do dressSidePane(walk(_G, path)) end
end

-- The flyout's page arrows (NavigationFrame.PrevButton and NextButton: pictures on a button) as theme arrow buttons.
local function skinFlyoutNav(nav)
  if type(nav) ~= "table" then return end
  GW.SkinArrow(nav.PrevButton, "left")
  GW.SkinArrow(nav.NextButton, "right")
end

-- The room the game leaves round the flyout's items (EQUIPMENTFLYOUT_BORDERWIDTH): on the left and top, not the right.
GW.FLYOUT_BORDER = 3

local vgFlyoutBack = ns.FrameState("vgFlyoutBack")

-- The grid's own backdrop frame, made once: a child of the grid set from its top left to its bottom right plus the
-- border width, so the room round the items is the same on every side, just under the grid's own level so the items
-- the game adds later draw above it. A popover's corners (size "card", 6) with a floating frame's shadow and edge.
function GW.FlyoutBack(grid)
  local back = vgFlyoutBack[grid]
  if back then return back end
  back = CreateFrame("Frame", nil, grid)
  back:SetFrameLevel(math.max(grid:GetFrameLevel() - 1, 0))
  back:SetPoint("TOPLEFT", grid, "TOPLEFT", 0, 0)
  back:SetPoint("BOTTOMRIGHT", grid, "BOTTOMRIGHT", GW.FLYOUT_BORDER, 0)
  vgFlyoutBack[grid] = back
  T.Panel(back, { shadow = true, size = "card" })
  return back
end

-- The page bar hung T.SPACE.tight under the grid's backdrop with its left and right edges, once, out of combat (the
-- item buttons beside it are click targets).
function GW.HangFlyoutNav(nav, back)
  if vgTabPadded[nav] then return end
  vgTabPadded[nav] = true
  ns.OutOfCombat(function()
    nav:ClearAllPoints()
    nav:SetPoint("TOPLEFT", back, "BOTTOMLEFT", 0, -T.SPACE.tight)
    nav:SetPoint("TOPRIGHT", back, "BOTTOMRIGHT", 0, -T.SPACE.tight)
  end)
end

-- The equipment flyout (the items you can swap into a slot): its art faded, a flat panel behind the item grid (even
-- room round the items) and one under it on the page bar (both a popover's corners), its page arrows flat, and its item buttons skinned as
-- the bags' are.
local function skinFlyout()
  local flyout = _G.EquipmentFlyoutFrame
  if type(flyout) ~= "table" then return end
  local grid, nav = flyout.buttonFrame, flyout.NavigationFrame
  if type(grid) == "table" then T.FadeRegions(grid) GW.FlyoutBack(grid) end
  if type(nav) == "table" then
    T.FadeRegions(nav) T.Panel(nav, { shadow = true, size = "card" })
    if type(grid) == "table" then GW.HangFlyoutNav(nav, GW.FlyoutBack(grid)) end
  end
  skinFlyoutNav(nav)
  for _, button in ipairs(flyout.buttons or {}) do GW.SkinItem(button) end
end

-- Dresses the flyout on show and after the game fills it again (it makes its buttons and pages as needed), once.
local function watchFlyout()
  local flyout = _G.EquipmentFlyoutFrame
  if type(flyout) ~= "table" or not flyout.HookScript or watched[flyout] then return end
  watched[flyout] = true
  flyout:HookScript("OnShow", ns.Guard("show equipment flyout", skinFlyout))
  if type(_G.EquipmentFlyout_UpdateItems) == "function" then hooksecurefunc("EquipmentFlyout_UpdateItems", ns.Guard("hook EquipmentFlyout_UpdateItems", skinFlyout)) end
end

-- The pane's own backdrops, as parentKeys of CharacterFrame (Camelot CharacterFrame.xml): the wooden background
-- behind the left pane (every tab's list sits on it) and the stat backdrop and stone plate behind the right one.
GW.PANE_HOSTS = { "LeftPaneHost", "RightPaneHost" }

-- What the currency list says while it holds nothing (the game has no line of its own for that).
GW.CURRENCY_EMPTY = L["You have no currencies yet."]

-- A pane host's art faded: its own textures and those of the frames it holds (the right one's divider line).
local function fadeHost(host)
  if type(host) ~= "table" or not host.GetRegions then return end
  T.FadeRegions(host)
  for _, child in ipairs({ host:GetChildren() }) do T.FadeRegions(child) end
end

-- A pane list's rule frame (a plain Frame holding one ScrollLine texture): each texture as one pixel of divider.
local function dividerLines(frame)
  for _, region in ipairs({ frame:GetRegions() }) do
    if region.GetObjectType and region:GetObjectType() == "Texture" then T.Divider(region) end
  end
end

-- The rules over and under a pane list (the ScrollBox's two unnamed child frames, each holding a ScrollLine), as one
-- pixel of divider each. A plain Frame only: the rows the box holds are buttons and keep their art.
local function fadeLines(box)
  if not box.GetChildren then return end
  for _, child in ipairs({ box:GetChildren() }) do
    if child.GetObjectType and child:GetObjectType() == "Frame" and child.GetRegions then dividerLines(child) end
  end
end

-- Each pane list in a flat inset panel, its rules as one pixel of divider.
local function flattenLists()
  for _, name in ipairs(GW.PANE_LISTS) do
    local box = boxOf(name)
    if type(box) == "table" and box.GetRegions then
      T.Panel(box, GW.WELL)
      fadeLines(box)
    end
  end
end

-- The retail sidebar tab strip's two bronze corner pieces (PaperDollSidebarTabs, a child of the right inset that the
-- pane hosts don't reach) faded; the tabs it holds stay. Camelot's strip has none, so it is skipped there.
local function fadeSidebarDecor()
  local strip = _G.PaperDollSidebarTabs
  if type(strip) == "table" then GW.FadeParts(strip, { "DecorLeft", "DecorRight" }) end
end

-- The paper doll's sidebar tabs on Retail, by global name (its three tabs have no parentArray, so the tab finder cannot
-- list them). Camelot's are found through PaperDollSidebarTabs.Tabs.
GW.SIDEBAR_TABS = ns.ClientData({
  forever = {},
  retail = { "PaperDollSidebarTab1", "PaperDollSidebarTab2", "PaperDollSidebarTab3" },
})

-- Marks each sidebar tab selected while its side (the stats, titles or equipment pane, GetPaperDollSideBarFrame(i))
-- is open. The game shows that with Hider and the tab art's tex coords, both faded, and Disable()s a tab that is only
-- unavailable, so the open pane, not the tab's enabled state, is what says "selected".
local function markSidebarTabs()
  local sideFrame = _G.GetPaperDollSideBarFrame
  for i, name in ipairs(GW.SIDEBAR_TABS) do
    local pane = type(sideFrame) == "function" and sideFrame(i)
    if type(pane) == "table" and T.RowParts(_G[name]) then T.SelectRow(_G[name], ns.IsTrue(pane:IsShown())) end
  end
end

-- The Retail sidebar tabs flat: the bronze tab, its cover and its highlight faded (the game only shows, hides and
-- re-crops them), the icon kept, a row look on each that marks the open side; re-marked after the game's update.
local function dressSidebarTabs()
  for _, name in ipairs(GW.SIDEBAR_TABS) do
    local tab = _G[name]
    if type(tab) == "table" and tab.HookScript then
      GW.FadeParts(tab, { "TabBg", "Hider", "Highlight" })
      T.Row(tab)
    end
  end
  markSidebarTabs()
  GW.HookGlobalOnce("PaperDollFrame_UpdateSidebarTabs", "mark sidebar tabs", markSidebarTabs)
end

-- The pane's flat look: its hosts' art faded, each list in a flat inset panel, and the currency list's empty note.
local function flattenPane()
  local frame = _G.CharacterFrame
  if type(frame) == "table" then
    for _, key in ipairs(GW.PANE_HOSTS) do fadeHost(frame[key]) end
  end
  fadeSidebarDecor()
  dressSidebarTabs()
  flattenLists()
  flattenStatBoxes()
  if boxOf("TokenFrame") then GW.WatchEmpty(boxOf("TokenFrame"), GW.CURRENCY_EMPTY) end
end

-- Points the right-pane toggle's chevron the way a click moves the pane's edge: left while the right half shows (a
-- click hides it), right while it is hidden. The game swaps its page-arrow art on every change (UpdateRightPaneToggleButton).
local function pointPaneToggle(frame)
  local glyph = T.ControlGlyph(frame.RightPaneToggleButton)
  local hidden = type(frame.IsRightPaneCollapsed) == "function" and frame:IsRightPaneCollapsed() == true
  if glyph then glyph:SetTexCoord(hidden and 0 or 1, hidden and 1 or 0, 0, 1) end
end

-- The button that shows and hides the pane's right half (CharacterFrame.RightPaneToggleButton: a plain Button, not
-- protected, that the game never moves; it sat below the title row on the left pane's corner) put in the title row,
-- T.CONTROL.step left of the close button, as a window's maximize box is (GW.PlaceControls): a window control with the
-- theme's chevron in place of the game's gold page arrow, following the pane.
local function placePaneToggle(frame)
  local toggle = type(frame) == "table" and frame.RightPaneToggleButton
  if type(toggle) ~= "table" or not toggle.SetPoint or type(frame.CloseButton) ~= "table" then return end
  toggle:ClearAllPoints()
  toggle:SetPoint("CENTER", frame.CloseButton, "CENTER", -T.CONTROL.step, 0)
  if not toggle.CreateTexture then return end
  T.WindowControl(toggle, "Right")
  pointPaneToggle(frame)
  GW.HookAfter(frame, "UpdateRightPaneToggleButton", pointPaneToggle)
end

-- Every gear slot the pane shows, by the name of its item button (Camelot PaperDollFrame.xml), on each client. The
-- shirt, tabard and ammo are there too (Retail has no ranged or ammo slot); a slot the client lacks is skipped.
GW.EQUIP_SLOTS = ns.ClientData({
  forever = {
    "Head", "Neck", "Shoulder", "Back", "Chest", "Shirt", "Tabard", "Wrist", "Hands", "Waist", "Legs", "Feet",
    "Finger0", "Finger1", "Trinket0", "Trinket1", "MainHand", "SecondaryHand", "Ranged", "Ammo",
  },
  retail = {
    "Head", "Neck", "Shoulder", "Back", "Chest", "Shirt", "Tabard", "Wrist", "Hands", "Waist", "Legs", "Feet",
    "Finger0", "Finger1", "Trinket0", "Trinket1", "MainHand", "SecondaryHand",
  },
})

-- The slots whose button draws its own bronze end cap (an unnamed BACKGROUND texture anchored to the slot's plate,
-- Char-Slot-Bottom-Left or -Right) beside the plate, by slot name on each client; Camelot's art sits in BorderFrame.
GW.CAPPED_SLOTS = ns.ClientData({ forever = {}, retail = { MainHand = true, SecondaryHand = true } })

-- Every texture of a button outside its BACKGROUND layer (the icon, the count, the item overlays and the search dim):
-- the ones that stay when its background art goes.
local function foregroundOf(button)
  local keep = {}
  for _, region in ipairs({ button:GetRegions() }) do
    local isTexture = region.GetObjectType and region:GetObjectType() == "Texture"
    if isTexture and region.GetDrawLayer and region:GetDrawLayer() ~= "BACKGROUND" then keep[region] = true end
  end
  return keep
end

-- A weapon slot's end caps faded (the character pane's and the inspect window's: `slot` is the name, "MainHand"):
-- the button's BACKGROUND textures, which the named plate's fade does not reach. Other slots are left alone.
function GW.FadeEndCaps(slot, button)
  if not GW.CAPPED_SLOTS[slot] or type(button) ~= "table" or not button.GetRegions then return end
  T.FadeRegions(button, foregroundOf(button))
end

-- A gear slot's bronze plate faded: the Camelot pane's BorderFrame (a child that holds its own texture) and the retail
-- pane's texture named after the button ("CharacterHeadSlotFrame"); one the client lacks is skipped.
local function fadeSlotFrame(button)
  if type(button) ~= "table" then return end
  local frame = button.BorderFrame
  if type(frame) == "table" and frame.GetRegions then T.FadeRegions(frame) end
  local name = button.GetName and button:GetName()
  if name then GW.FadeNamed({ name .. "Frame" }) end
end

-- The ammo slot's small bronze plate (an unnamed background texture on the button) faded; its icon, count, pressed and
-- highlight pictures and the ignored-slot mark stay.
local function fadeAmmoPlate(slot)
  if type(slot) ~= "table" or not slot.GetRegions then return end
  local keep = GW.KeepKeys(slot, { "icon", "Icon", "IconBorder", "ignoreTexture" })
  GW.KeepAlso(keep, _G.CharacterAmmoSlotIconTexture)
  GW.KeepAlso(keep, slot.GetPushedTexture and slot:GetPushedTexture())
  GW.KeepAlso(keep, slot.GetHighlightTexture and slot:GetHighlightTexture())
  T.FadeRegions(slot, keep)
end

-- Each gear slot's item button in the theme, as the bags' are: the bronze frame the game draws (NormalTexture,
-- IconBorder and the BorderFrame child) faded, a flat panel behind the icon and the item's quality border
-- (Modules/Bags.lua skinItem), and the ammo slot's plate faded.
local function skinSlots()
  for _, slot in ipairs(GW.EQUIP_SLOTS) do
    local button = _G["Character" .. slot .. "Slot"]
    GW.SkinItem(button)
    fadeSlotFrame(button)
    GW.FadeEndCaps(slot, button)
  end
  fadeAmmoPlate(_G.CharacterAmmoSlot)
end

-- The model scene's right edge one pixel over the stats well's left edge (the two wells meet at the pane's seam), so
-- the two edge lines are one line in High contrast and the same fill lies on the same fill in the other looks.
function GW.JoinModelToStats(scene)
  ns.OutOfCombat(function()
    local pixel = T.Pixel(scene)
    GW.SetOffset(scene, "TOPRIGHT", pixel)
    GW.SetOffset(scene, "BOTTOMRIGHT", pixel)
  end)
end

-- The corners of WoW Forever's model well and stats wells on the edge they share (Camelot CharacterFrame.xml: the model
-- runs to the window's bottom, the stats wells start lower on the same edge), squared so the two read as one recess.
GW.MODEL_SEAM = { BOTTOMRIGHT = true }
GW.STATS_SEAM = { TOPLEFT = true, BOTTOMLEFT = true }

-- The model area's art: the strip above the model (its rock tile and edge) and the model scene's backdrop
-- textures faded (the retail scene's dark overlay stays faded when the game sets its alpha for the race), with a flat
-- inset panel behind the model (square where it meets the stats well, on WoW Forever), and its zoom and turn buttons
-- themed. The model stays the game's.
local function skinModelArea()
  local paper = _G.PaperDollFrame
  if type(paper) ~= "table" then return end
  fadeHost(paper.TopBackgroundStripHost)
  local scene = paper.CharacterModelScene
  if type(scene) ~= "table" or not scene.GetRegions then return end
  T.FadeRegions(scene)
  GW.KeepFaded(scene.BackgroundOverlay)
  T.Panel(scene, ns.IsForever() and GW.JoinedWell(GW.MODEL_SEAM) or GW.WELL)
  GW.JoinModelToStats(scene)
  GW.SkinModelControls(scene)
end

-- What stays on a gear set row (GearSetButtonTemplate): the set's icon, the equipped tick and the spec icon. The card's
-- hover and selected art (HighlightBar, SelectedBar) is faded: the row shows the one hover and selected look.
GW.SET_ROW_KEEP = { "icon", "Check", "SpecIcon" }

-- A pane's edge and rule faded for a flat inset panel behind its list.
local function insetPane(pane)
  if type(pane) ~= "table" or not pane.GetRegions then return end
  T.FadeRegions(pane)
  T.Panel(pane, GW.WELL)
end

-- Has a row's selected look follow the game's global that marks a row selected or not (called with the row and a flag at
-- every init and click; a row not dressed is left alone). Hooked once, when the game has the function.
local function watchSelection(name)
  GW.FollowSelected(_G, name)
end

-- A title row (PlayerTitleButtonTemplate): a theme row (its zebra stripe, hover and selected bars faded, the tick kept)
-- showing the selected look the game's SelectedBar stands for, its text (the game's gold) in the text colour.
local function skinTitleRow(row)
  if type(row) ~= "table" then return end
  GW.DressRow(row, { "Check" })
  GW.KeepFaded(row.Stripe)
  GW.FollowMark(row, row.SelectedBar)
  colorText(row.text, "text")
end

-- Whether items of the gear set row are missing (the game paints the name red then, which says so).
local function setLost(row)
  local sets = _G.C_EquipmentSet
  if type(sets) ~= "table" or type(sets.GetEquipmentSetInfo) ~= "function" or not row.setID then return false end
  local _, _, _, _, _, _, _, numLost = sets.GetEquipmentSetInfo(row.setID)
  return (numLost or 0) > 0
end

-- A gear set row's name once the game's init painted it (the init runs after the row is acquired and skinned): a saved
-- set with all its items in the text colour; a set with items missing (red) or the New set row (green, no setID) keeps the
-- game's colour, and the theme forgets the row's token so a theme change does not paint over it.
local function colorSetName(row)
  local name = type(row) == "table" and row.text
  if type(name) ~= "table" or not name.SetTextColor then return end
  if row.setID and not setLost(row) then return T.Color(name, "text") end
  T.ColorRGB(name, name:GetTextColor())
end

-- A gear set row (GearSetButtonTemplate): a theme row (its card plate, rings and hover and selected cards faded, the icon,
-- tick and spec icon kept) showing the selected look the game's SelectedBar stands for, its name coloured as the game's
-- init leaves it (see colorSetName).
local function skinSetRow(row)
  if type(row) ~= "table" or not row.GetRegions then return end
  GW.DressRow(row, GW.SET_ROW_KEEP)
  GW.KeepFaded(row.Stripe)
  GW.FollowMark(row, row.SelectedBar)
  colorSetName(row)
end

-- The textures of a button drawn on its ARTWORK layer (a glyph beside its label).
local function artworkOf(button)
  local found = {}
  for _, region in ipairs({ button:GetRegions() }) do
    if region.GetObjectType and region:GetObjectType() == "Texture" and region.GetDrawLayer and region:GetDrawLayer() == "ARTWORK" then found[#found + 1] = region end
  end
  return found
end

-- The New set button (PaperDollTertiaryButtonTemplate: a state plate and a plus glyph) as a theme button that keeps
-- its plus and its green label.
local function newSetButton(button)
  if type(button) ~= "table" or not button.GetRegions then return end
  local glyphs = artworkOf(button)
  T.Button(button)
  for _, glyph in ipairs(glyphs) do glyph:SetAlpha(1) end
end

-- One of the equipment manager's panes dressed: a flat inset panel and its rows watched.
local function dressGearPane(pane, skin)
  if type(pane) ~= "table" then return end
  insetPane(pane)
  GW.WatchRows(pane.ScrollBox, skin)
end

-- The two lists' selected looks following the game's marking of a title or a set, and a set's name colour following the
-- game's init of its row (the init is called by name for every fill, so this post-hook runs after each); hooked once.
local function watchGearSelection()
  GW.HookGlobalOnce("PaperDollEquipmentManagerPane_InitButton", "gear set name", colorSetName)
  watchSelection("PaperDollTitlesPane_SetButtonSelected")
  watchSelection("PaperDollEquipmentManagerPane_SetButtonSelected")
end

-- The titles list and equipment sets list in the theme: their panels and rows, and the set buttons.
local function skinGearPanes()
  local paper = _G.PaperDollFrame
  if type(paper) ~= "table" then return end
  watchGearSelection()
  dressGearPane(paper.TitleManagerPane, skinTitleRow)
  dressGearPane(paper.EquipmentManagerPane, skinSetRow)
  local sets = paper.EquipmentManagerPane
  if type(sets) ~= "table" then return end
  paneButton(sets.EquipSet)
  paneButton(sets.SaveSet)
  newSetButton(sets.NewSet)
end

-- The pet's experience bar and the level lines over the model (the game's gold) in the theme.
local function skinLevels()
  GW.SkinBar(_G.PetPaperDollFrameExpBar)
  for _, name in ipairs({ "CharacterLevelText", "PetCharacterLevelText" }) do
    local line = _G[name]
    if type(line) == "table" and line.SetFont then T.Text(line, "heading", "text") end
  end
end

-- The paper doll's own parts: the level lines and pet bar, the titles list and the equipment sets list.
local function skinPaperDoll()
  skinLevels()
  skinGearPanes()
end

-- The skill rank bar and the honor tab.
local function skinSkillsAndHonor()
  local skills, honor = _G.SkillsFrame, _G.PVPRankFrame
  if type(skills) == "table" and type(skills.SkillDetailFrame) == "table" then GW.SkinBar(skills.SkillDetailFrame.RankBar) end
  if type(honor) == "table" then skinPvPRank(honor) end
end

-- Dresses the inside of the character pane: its backdrops, right-pane toggle, lists' rows and side panes, the stat
-- boxes, the gear slots, the model area, the paper doll's level lines, pet bar, titles and sets lists, the skill rank
-- bar, the honor tab and the equipment flyout. Safe to run again: lists, side panes and the flyout are watched once,
-- and a slot is skinned once.
local function dressCharacterPane()
  watchLists()
  flattenPane()
  placePaneToggle(_G.CharacterFrame)
  skinStatCategories()
  skinSlots()
  skinModelArea()
  skinPaperDoll()
  skinSkillsAndHonor()
  dressSidePanes()
  watchFlyout()
end

-- Inside the collections window -------------------------------------------------------------

-- The appearances tab's backdrops inside WardrobeCollectionFrame (Blizzard_Collections), as parentKey paths: the
-- item grid and the sets tab's preview (CollectionsBackgroundTemplate: a leather tile and shadows on an inset
-- frame), and the sets tab's list (InsetFrameTemplate).
GW.WARDROBE_BACKDROPS = { { "ItemsCollectionFrame" }, { "SetsCollectionFrame", "RightInset" }, { "SetsCollectionFrame", "LeftInset" } }

-- One backdrop: its tile, shadows and inset background faded, its NineSlice edge too, and a flat inset panel behind
-- what it holds (the models and buttons on it are its children and stay the game's).
local function skinBackdrop(frame)
  if type(frame) ~= "table" or not frame.GetRegions then return end
  T.FadeRegions(frame)
  if type(frame.NineSlice) == "table" and frame.NineSlice.SetAlpha then frame.NineSlice:SetAlpha(0) end
  T.Panel(frame, GW.WELL)
end

-- What the appearances grid says while it shows nothing (on Forever it lists only collected appearances, so a
-- slot can be empty; the game has no line of its own for that).
GW.APPEARANCES_EMPTY = L["No appearances to show for this slot."]

-- Where the appearances grid's model rows start, down from the top of the grid (Blizzard_Wardrobe.xml, ModelR1C1):
-- the class dropdown and the slot buttons sit above it, so the empty note starts here and covers none of them.
GW.APPEARANCES_GRID_TOP = 94

-- The appearances grid's empty note: shown while the game's filtered list for the slot and search is empty
-- (not before the game has made that list).
local function noteAppearances(items)
  GW.EmptyNote(items, GW.APPEARANCES_GRID_TOP)
  local list = type(items.GetFilteredVisualsList) == "function" and items:GetFilteredVisualsList()
  GW.SetEmptyNote(items, type(list) == "table" and #list == 0, GW.APPEARANCES_EMPTY)
end

-- Keeps the grid's note right now and after each redraw (UpdateItems: a slot, page, filter or search change), once.
local function watchAppearances(items)
  if type(items) ~= "table" or not items.CreateFontString or watched[items] then return end
  watched[items] = true
  noteAppearances(items)
  if type(items.UpdateItems) == "function" then hooksecurefunc(items, "UpdateItems", ns.Guard("hook UpdateItems", noteAppearances)) end
end

-- The appearances page's Items and Sets tabs (PanelTopTabButtonTemplate, keys on the page: the game selects one by
-- disabling it, which T.Tab follows).
local function dressWardrobeTabs(wardrobe)
  for _, key in ipairs({ "ItemsTab", "SetsTab" }) do
    local tab = wardrobe[key]
    if type(tab) == "table" and tab.HookScript then T.Tab(tab, { joined = "top" }) end
  end
end

-- The appearances page's search box and its filter and class dropdowns.
local function dressWardrobeControls(wardrobe)
  GW.SkinSearch(wardrobe.SearchBox)
  GW.SkinDropdown(wardrobe.FilterButton)
  GW.SkinDropdown(wardrobe.ClassDropdown)
end

-- The item grid's weapon dropdown and its page arrows and count.
local function dressItemsControls(items)
  if type(items) ~= "table" then return end
  GW.SkinDropdown(items.WeaponDropdown)
  GW.SkinPaging(items.PagingFrame)
end

-- What stays on a sets list row (WardrobeSetsScrollFrameButtonTemplate): the progress line and the new-set glow.
GW.SETS_ROW_KEEP = { "ProgressBar", "New" }

-- A sets list row (WardrobeSetsScrollFrameButtonTemplate): a theme row (its plate, hover and selected art faded) showing
-- the selected look the game's SelectedTexture stands for and following its SetSelected; the name keeps its collected,
-- in-progress or none colour, which says how far the set is.
local function skinSetsRow(row)
  if type(row) ~= "table" then return end
  GW.DressRow(row, GW.SETS_ROW_KEEP)
  GW.FollowMark(row, row.SelectedTexture)
  GW.FollowSelected(row, "SetSelected")
end

-- The sets tab's variant dropdown, the plate behind the set's icons and the fade over its model, and its list's rows.
local function dressSetsControls(sets)
  if type(sets) ~= "table" then return end
  GW.SkinDropdown(sets.DetailsFrame and sets.DetailsFrame.VariantSetsDropdown)
  if type(sets.DetailsFrame) == "table" then GW.FadeParts(sets.DetailsFrame, { "IconRowBackground", "ModelFadeTexture" }) end
  if type(sets.ListContainer) == "table" then GW.WatchRows(sets.ListContainer.ScrollBox, skinSetsRow) end
end

-- Dresses the inside of the collections window: the mount, pet, toy and heirloom journals (GW.DressJournals), and the
-- appearances tab's backdrops, tabs, search box, dropdowns, page arrows and sets list, and the grid's empty note. Safe
-- to run again.
local function dressCollections()
  GW.DressJournals()
  local wardrobe = _G.WardrobeCollectionFrame
  if type(wardrobe) ~= "table" then return end
  for _, path in ipairs(GW.WARDROBE_BACKDROPS) do skinBackdrop(walk(wardrobe, path)) end
  dressWardrobeTabs(wardrobe)
  dressWardrobeControls(wardrobe)
  dressItemsControls(wardrobe.ItemsCollectionFrame)
  dressSetsControls(wardrobe.SetsCollectionFrame)
  watchAppearances(wardrobe.ItemsCollectionFrame)
end

-- What a window holds besides tabs that is dressed with it, by window name: a function that takes no argument.
GW.INSIDE = { CharacterFrame = dressCharacterPane, CollectionsJournal = dressCollections }

-- Dresses what the window holds besides tabs (GW.INSIDE), now and every time it shows; a failure is reported.
local function dressInside(frame)
  local inside = GW.INSIDE[frame.GetName and frame:GetName() or ""]
  if not inside then return end
  -- Runs the window's dresser under ns.Try.
  local function run() ns.Try("window parts", inside) end
  run()
  frame:HookScript("OnShow", run)
end

-- Scroll bars -----------------------------------------------------------------------------------

-- The scroll bar of a frame that holds a ScrollBox: the ScrollBar key beside it (the game pairs them as
-- siblings), taken from the box's parent when that is not the frame itself.
local function pairedBar(frame)
  local box = frame.ScrollBox
  local parent = type(box) == "table" and box.GetParent and box:GetParent()
  return type(parent) == "table" and parent.ScrollBar or nil
end

-- One scroll bar in the theme, if there is one.
local function dressBar(bar)
  if type(bar) == "table" then T.ScrollBar(bar) end
end

-- Puts the scroll bars of a frame and of the frames inside it (depth levels down) in the theme: its
-- ScrollBar keys (GW.SCROLL_KEYS), and the bar paired with its ScrollBox. A bar that is not one of the game's 12.x
-- scroll bars (an old scroll frame's slider) is left alone by T.ScrollBar itself. A frame the game
-- keeps from addons is skipped, and so is the inside of one that holds such a frame (the game refuses
-- to list its children then).
local function dressBars(frame, depth)
  if frame.IsForbidden and frame:IsForbidden() then return end
  for _, key in ipairs(GW.SCROLL_KEYS) do dressBar(frame[key]) end
  dressBar(pairedBar(frame))
  if depth <= 0 or not frame.GetChildren then return end
  local ok, children = pcall(function() return { frame:GetChildren() } end)
  if not ok then return end
  for _, child in ipairs(children) do dressBars(child, depth - 1) end
end

-- What runs when a window shows: its tabs, and its scroll bars if it is a registered window.
local function dressWindow(frame)
  GW.DressTabs(frame)
  local name = frame:GetName() or ""
  if GW.REGISTERED[name] then ns.Try("scroll bars " .. name, dressBars, frame, GW.SCROLL_DEPTH) end
end

-- Dresses a window's tabs and scroll bars now and every time it shows, once per window, and what it holds inside; a
-- window the game keeps from addons (GW.Forbidden) is left alone.
local function dress(frame)
  if type(frame) ~= "table" or not frame.HookScript or dressed[frame] or GW.Forbidden(frame) then return end
  dressed[frame] = true
  dressWindow(frame)
  frame:HookScript("OnShow", ns.Guard("show window tabs", dressWindow))
  watchSystems(frame)
  dressInside(frame)
end

-- Whether the tabs of the window of that name are Vanguard's to dress: the switch is on and the
-- window's own group is on if it is registered, and its skin was not left off (GW.SKIPPED: a window left to the
-- game keeps the game's tabs).
local function wanted(name)
  local entry = GW.REGISTERED[name]
  return GW.GroupOn("tabs") and not GW.SKIPPED[name] and (not entry or GW.GroupOn(entry.group)) or false
end

-- Dresses the tabs of the window of that name again, when they are Vanguard's to dress: for a
-- Vanguard part that adds tabs to a window after it was dressed (the auction helper's).
function GW.DressTabsOf(name)
  if wanted(name) and type(_G[name]) == "table" then GW.DressTabs(_G[name]) end
end

-- Dresses the window of that name, if the client has it and its tabs are wanted.
local function dressNamed(name)
  if wanted(name) then dress(_G[name]) end
end

-- Dresses the windows of those names.
local function dressAll(names)
  for _, name in ipairs(names) do dressNamed(name) end
end

-- Runs the inside dressers of the windows already dressed again: a part they hold may have loaded (the currencies list).
local function refreshInside()
  for name, inside in pairs(GW.INSIDE) do
    if dressed[_G[name]] then ns.Try("window parts", inside) end
  end
end

-- A part of the game loaded: dress the tabs of the windows registered for it, and the side-tab windows.
local function onLoaded(_, addon)
  dressAll(GW.ON_DEMAND[addon] or {})
  dressAll(GW.TAB_WINDOWS)
  refreshInside()
end

-- At login, after the Windows module enabled: every window registered now and the side-tab windows,
-- and later those that load with their part of the game.
local function enable()
  if not GW.GroupOn("tabs") then return end
  watchLabels()
  dressAll(GW.ORDER)
  dressAll(GW.TAB_WINDOWS)
  ns.On("ADDON_LOADED", onLoaded)
end

ns.On("PLAYER_LOGIN", enable)
