-- Game windows, map group: World map, battlefield map, group finder, Legacy system, queue status and calendar, in the
-- Vanguard look. Filled by stream S4 of docs/handoff/RESKIN-PLAN.md; registers with
-- GW.Add (Modules/Windows.lua) at file scope, so the windows are watched at login.

local ADDON, ns = ...
local L = ns.L

-- Per-frame state kept off the game's frames (Core/Events.lua, ns.FrameState).
local vgGlyph = ns.FrameState("vgGlyph")
local vgMapGlyph = ns.FrameState("vgMapGlyph")
local vgCrumbArrow = ns.FrameState("vgCrumbArrow")
local vgMapWatched = ns.FrameState("vgMapWatched")
local vgQueueHooked = ns.FrameState("vgQueueHooked")
local vgEmptyNote = ns.FrameState("vgEmptyNote")
local vgEmptyWatched = ns.FrameState("vgEmptyWatched")
local vgHeaderGlyph = ns.FrameState("vgHeaderGlyph")
local vgHeadersWatched = ns.FrameState("vgHeadersWatched")
local vgQuestTab = ns.FrameState("vgQuestTab")

local T = ns.Theme
local GW = ns.GetModule("Windows")

-- Small helpers ---------------------------------------------------------------------------

-- The textures a button draws as its icon (normal, pushed, disabled, highlight), which a flat tile keeps.
GW.GLYPH_GETTERS = { "GetNormalTexture", "GetPushedTexture", "GetDisabledTexture", "GetHighlightTexture" }

-- Whether a value is a frame (a table with regions) this client has.
local function isFrame(part)
  return type(part) == "table" and part.GetRegions ~= nil
end

-- The icon textures of a button (see GW.GLYPH_GETTERS), as a set.
local function glyphTextures(button)
  local keep = {}
  for _, getter in ipairs(GW.GLYPH_GETTERS) do
    local texture = type(button[getter]) == "function" and button[getter](button)
    if type(texture) == "table" then keep[texture] = true end
  end
  return keep
end

-- A button's template art faded, its label kept, as a flat button (the nav bar's crumbs).
local function skinFlatButton(button)
  if isFrame(button) then T.Button(button) end
end

-- A button whose picture is a texture under `key` (an Icon, an Art, a Texture): a theme button that keeps it shown.
local function keepArt(button, key)
  if not isFrame(button) then return end
  T.Button(button)
  GW.ShowTexture(button[key])
end

-- A button whose picture is its normal and pushed textures (the quest panel's toggle): a theme button that keeps both.
local function glyphButton(button)
  GW.SkinGlyph(button)
  GW.ShowTexture(type(button) == "table" and type(button.GetPushedTexture) == "function" and button:GetPushedTexture() or nil)
end

-- Empty lists (also used by Modules/WindowsTabs.lua) --------------------------------------------

-- How far an empty list's note keeps from the list's sides (units).
GW.EMPTY_MARGIN = 16

-- A list's note for when it holds nothing: made once, across the middle of the list, wrapped to its width.
function GW.EmptyNote(list)
  if not vgEmptyNote[list] then
    local note = T.Text(list:CreateFontString(nil, "OVERLAY"), "label", "text2")
    note:SetPoint("LEFT", list, "LEFT", GW.EMPTY_MARGIN, 0)
    note:SetPoint("RIGHT", list, "RIGHT", -GW.EMPTY_MARGIN, 0)
    note:SetJustifyH("CENTER")
    vgEmptyNote[list] = note
  end
  return vgEmptyNote[list]
end

-- Shows a list's note with that text while empty is true, and hides it otherwise.
function GW.SetEmptyNote(list, empty, text)
  local note = GW.EmptyNote(list)
  note:SetText(text or "")
  note:SetShown(empty == true)
end

-- Whether a game ScrollBox holds no rows now (its data provider's size, 0 with none); false when it can't tell.
function GW.BoxEmpty(box)
  return type(box.GetDataProviderSize) == "function" and box:GetDataProviderSize() == 0
end

-- Keeps a ScrollBox's empty note right, now, each time the game hands it new rows (SetDataProvider) and as it
-- shows. text is the note's text, or a function that returns it. Watched once per box.
function GW.WatchEmpty(box, text)
  if not isFrame(box) or vgEmptyWatched[box] then return end
  vgEmptyWatched[box] = true
  -- Shows or hides the note for the rows the box holds now.
  local function update() GW.SetEmptyNote(box, GW.BoxEmpty(box), type(text) == "function" and text() or text) end
  update()
  if type(box.SetDataProvider) == "function" and type(hooksecurefunc) == "function" then hooksecurefunc(box, "SetDataProvider", ns.Guard("hook SetDataProvider", update)) end
  box:HookScript("OnShow", ns.Guard("empty note", update))
end

-- World map -----------------------------------------------------------------------------------

-- The "..." on the nav bar's overflow button, made once: the button's own art is gone.
local function overflowGlyph(button)
  if not isFrame(button) or vgGlyph[button] then return end
  vgGlyph[button] = T.Text(button:CreateFontString(nil, "OVERLAY"), "label", "text2")
  vgGlyph[button]:SetPoint("CENTER")
  vgGlyph[button]:SetText("...")
end

-- Empties a crumb arrow's gold-edged square (its normal and pushed textures, which the game shows on every mouse-over
-- and leaves up after its menu closes): emptied, as alpha would not hold.
local function emptySquares(arrow)
  for _, getter in ipairs({ "GetNormalTexture", "GetPushedTexture" }) do
    local square = type(arrow[getter]) == "function" and arrow[getter](arrow)
    if type(square) == "table" and square.SetTexture then square:SetTexture(nil) end
  end
end

-- A crumb's dropdown arrow drawn as part of its crumb, so label and arrow read as one control: no box of its own (its
-- art faded once, before the theme arrow is laid on it), the gold squares emptied, and the crumb lit while the mouse is
-- over the arrow (the game sends the crumb OnLeave as the mouse moves onto its arrow).
local function skinCrumbArrow(crumb, arrow)
  if not isFrame(arrow) then return end
  emptySquares(arrow)
  if vgCrumbArrow[arrow] then return end
  vgCrumbArrow[arrow] = true
  T.FadeRegions(arrow)
  arrow:HookScript("OnEnter", ns.Guard("crumb arrow hover", function() T.EaseHover(crumb, true) end))
  arrow:HookScript("OnLeave", ns.Guard("crumb arrow hover", function() T.EaseHover(crumb, T.MouseIsOver(crumb)) end))
end

-- One nav bar button (home, the overflow, a crumb): flat, its label in the text colour, and its dropdown arrow (the
-- MenuArrowButton, whose Art is the arrow) part of the crumb, with a theme arrow.
local function skinCrumb(button)
  skinFlatButton(button)
  if not isFrame(button) then return end
  GW.SkinText(button.text, "label", "text")
  skinCrumbArrow(button, button.MenuArrowButton)
  if type(button.MenuArrowButton) == "table" then GW.DropArrow(button.MenuArrowButton, GW.Part(button, "MenuArrowButton.Art")) end
end

-- The nav bar's buttons: home, overflow, and every crumb it holds now.
local function skinNavButtons(nav)
  local overflow = nav.overflowButton or nav.overflow
  for _, button in ipairs({ nav.homeButton or nav.home, overflow }) do skinCrumb(button) end
  for _, button in ipairs(nav.navList or {}) do skinCrumb(button) end
  overflowGlyph(overflow)
end

-- The map's nav bar (made in Lua on load, the journal's too): its strip and overlay faded, a well, its buttons flat.
function GW.SkinNavBar(nav)
  if not isFrame(nav) then return end
  T.FadeRegions(nav)
  GW.FadeParts(nav, { "overlay" })
  T.Panel(nav, GW.WELL)
  skinNavButtons(nav)
end

-- How big (px) a theme glyph is on a map button.
GW.MAP_GLYPH = 16

-- A map button's theme glyph, made once and centred on it.
local function addMapGlyph(button, name)
  vgMapGlyph[button] = T.Snap(button:CreateTexture(nil, "OVERLAY"))
  vgMapGlyph[button]:SetTexture(T.Icon(name))
  T.PixelSize(vgMapGlyph[button], GW.MAP_GLYPH, GW.MAP_GLYPH, true)
  vgMapGlyph[button]:SetPoint("CENTER")
end

-- A map button's glyph in the second text colour, or the disabled one while the game has the button disabled (or hides
-- whether it is enabled).
local function paintMapGlyph(button)
  local enabled = not button.IsEnabled or ns.IsTrue(button:IsEnabled())
  T.Tint(vgMapGlyph[button], enabled and "text2" or "disabled")
end

-- The glyph follows the button's enabled state (the tracking pin turns off where it can't be used, and the game's
-- greying of the grey glyph changed nothing), from now on and as the game enables or disables it.
local function followEnabled(button)
  paintMapGlyph(button)
  button:HookScript("OnEnable", ns.Guard("map button enabled", paintMapGlyph))
  button:HookScript("OnDisable", ns.Guard("map button disabled", paintMapGlyph))
end

-- A theme icon (made once, centred on the button) in place of the game's yellow pictures `arts` on a map button, which are
-- faded: the game swaps their atlas on a click, so they are hidden by alpha and not replaced.
local function mapGlyph(button, name, arts)
  if not isFrame(button) then return end
  for _, art in ipairs(arts) do
    if type(art) == "table" and art.SetAlpha then art:SetAlpha(0) end
  end
  if vgMapGlyph[button] then return end
  addMapGlyph(button, name)
  followEnabled(button)
end

-- One quest log toggle button as a theme button: its yellow normal and pushed pictures faded, a theme icon in their place.
local function toggleButton(button, name)
  if not isFrame(button) then return end
  T.Button(button)
  local normal = type(button.GetNormalTexture) == "function" and button:GetNormalTexture()
  local pushed = type(button.GetPushedTexture) == "function" and button:GetPushedTexture()
  mapGlyph(button, name, { normal or false, pushed or false })
end

-- The map's quest log toggle (open and close buttons) as theme buttons: the quests icon to open, a chevron to fold away.
function GW.SkinSideToggle(toggle)
  if type(toggle) ~= "table" then return end
  toggleButton(toggle.OpenButton, "Quests")
  toggleButton(toggle.CloseButton, "Right")
end

-- A map's border (world map, battlefield map): the window skin with only its edge and
-- shadow painted, because the border sits over the whole map and a fill would cover it. Square, as the map's picture
-- under it is (Blizzard_WorldMap.xml and Blizzard_BattlefieldMap.xml: the canvas reaches the frame's edges), so no
-- arc cuts across the picture.
function GW.SkinMapBorder(border)
  if not isFrame(border) then return end
  T.Panel(border, { noBg = true, shadow = true, size = "square" })
  GW.Skin(border)
  if type(border.Tutorial) == "table" then GW.FadeParts(border.Tutorial, { "Ring" }) end
end

-- Follows the game's redraws of the map: the nav bar's crumbs (rebuilt on each map change) and
-- the display state (minimising rebuilds the border). Hooked once.
local function watchMap(map)
  if vgMapWatched[map] or type(hooksecurefunc) ~= "function" then return end
  vgMapWatched[map] = true
  if type(map.SynchronizeDisplayState) == "function" then hooksecurefunc(map, "SynchronizeDisplayState", ns.Guard("hook SynchronizeDisplayState", GW.SkinWorldMap)) end
  local nav = map.NavBar
  if type(nav) == "table" and type(nav.Refresh) == "function" then hooksecurefunc(nav, "Refresh", ns.Guard("hook Refresh", function() skinNavButtons(nav) end)) end
end

-- The map's floor dropdown: a child the game makes without a key (WorldMapFloorNavigationFrameTemplate), found by
-- one of its mixin's methods.
local function floorDropdown(map)
  for _, child in ipairs({ map:GetChildren() }) do
    if type(child.ShouldShowTrackingIconOnFloor) == "function" then return child end
  end
end

-- One of the map's overlay buttons: the key the game sets on the map (Forever), else the first of the map's overlay
-- frames with the method only that button's template has (retail adds them without a key).
local function overlayButton(map, key, method)
  if type(map[key]) == "table" then return map[key] end
  if type(map.overlayFrames) ~= "table" then return nil end
  for _, frame in ipairs(map.overlayFrames) do
    if type(frame[method]) == "function" then return frame end
  end
end

-- The map's overlay buttons: the floor dropdown (its arrow kept), the tracking filter and the tracking pin (its disc
-- and ring faded), the last two on a control tile each, their yellow icons swapped for theme ones (a filter, a pin).
local function skinMapButtons(map)
  GW.SkinDropdown(floorDropdown(map))
  local filter = overlayButton(map, "WorldMapTrackingOptionsButton", "GetActiveFilters")
  local pin = overlayButton(map, "WorldMapTrackingPinButton", "SetActive")
  if type(pin) == "table" then GW.FadeParts(pin, { "Background", "Border" }) end
  GW.SkinPlate(filter)
  GW.SkinPlate(pin)
  mapGlyph(filter, "MinimapTracking", { type(filter) == "table" and filter.Icon or false })
  mapGlyph(pin, "Pin", { type(pin) == "table" and pin.Icon or false })
end

-- The world map: its border, the fill behind the canvas (square, as the border is), the overscroll art, nav bar,
-- overlay buttons and quest toggle. The canvas (ScrollContainer) and the coordinate line Modules/Waypoints.lua adds
-- stay as they are.
function GW.SkinWorldMap(map)
  GW.SkinMapBorder(map.BorderFrame)
  T.Panel(map, { noBorder = true, noSheen = true, size = "square" })
  GW.FadeParts(map, { "OverscrollBG" })
  GW.SkinNavBar(map.NavBar)
  skinMapButtons(map)
  GW.SkinSideToggle(map.SidePanelToggle)
  watchMap(map)
end

GW.Add("map", { "WorldMapFrame" }, GW.SkinWorldMap)
GW.AddOnDemand("map", "Blizzard_WorldMap", { "WorldMapFrame" }, GW.SkinWorldMap)
GW.Needs({ "WorldMapFrame" }, { parts = { "BorderFrame", "NavBar" }, methods = { "SynchronizeDisplayState" } })

-- Quest log inside the map -------------------------------------------------------------------

-- The parts of the quest details panel whose art is faded (the rewards tile and the buttons' strip included).
GW.QUEST_DETAIL_ART = { "Bg", "SealMaterialBG", "BorderFrame", "BackFrame" }
-- The details panel's push buttons.
GW.QUEST_DETAIL_BUTTONS = { "AbandonButton", "ShareButton", "TrackButton" }

-- Whether Vanguard's own quest log is on, standing in for the game's quest panel (it is built only when on).
local function ownQuestLog()
  local log = ns.GetModule("QuestLog")
  return log ~= nil and log.InUse()
end

-- The quest list's tools: the search box (its magnifier kept), the settings gear on a control tile, and the quest count's
-- box (QuestLogCount, a frame of search-box art) with its figure small and light.
local function skinQuestTools(scroll)
  if type(scroll) ~= "table" then return end
  GW.SkinSearch(scroll.SearchBox)
  GW.SkinPlate(scroll.SettingsDropdown)
  if isFrame(_G.QuestLogCount) then T.EditBox(_G.QuestLogCount) end
  GW.SkinText(_G.QuestLogQuestCount, "small", "text2")
end

-- The quest list's panel: its ornate border, scroll background and edge faded, an inset panel, its tools in the theme.
local function skinQuestList(list)
  if not isFrame(list) then return end
  GW.FadeParts(list, { "BorderFrame" })
  if type(list.ScrollFrame) == "table" then GW.FadeParts(list.ScrollFrame, { "Background", "Edge", "BorderFrame" }) end
  T.Panel(list, GW.WELL)
  skinQuestTools(list.ScrollFrame)
end

-- One details button flat, its label in the label role: light text, or `bad` for the danger kind (Abandon).
local function skinDetailButton(button, token)
  if not isFrame(button) then return end
  T.Button(button)
  GW.SkinText(button.GetFontString and button:GetFontString(), "label", token)
end

-- The details panel's buttons (abandon, share, track, back) flat; Abandon is the danger kind.
local function skinDetailButtons(details)
  for _, key in ipairs(GW.QUEST_DETAIL_BUTTONS) do skinDetailButton(details[key], key == "AbandonButton" and "bad" or "text") end
  if type(details.BackFrame) == "table" then skinDetailButton(details.BackFrame.BackButton, "text") end
end

-- The plates behind a reward tile's name and the XP tile's figure (the dark boxes with a gold edge): faded.
GW.QUEST_REWARD_PLATES = { "NameFrame", "ReputationBG" }
-- The named tiles both rewards frames (the quest window's and the map's) have besides their item tiles.
GW.QUEST_REWARD_EXTRAS = { "XPFrame", "HonorFrame", "ArtifactXPFrame", "WarModeBonusFrame", "SkillPointFrame" }
-- The map's own extra tiles: its money and title rewards are item tiles there (the quest window's are a money line and a
-- title plate, left as they are).
GW.MAP_REWARD_EXTRAS = { "MoneyFrame", "TitleFrame" }

-- One reward tile (an item the quest gives or lets you choose): its plate faded, the item look on its icon; only in a
-- window Vanguard dressed (a tile on the game's parchment is left as it is).
local function skinRewardTile(tile)
  if not isFrame(tile) or not GW.InDressedWindow(tile) then return end
  GW.FadeParts(tile, GW.QUEST_REWARD_PLATES)
  if tile.CreateTexture and tile.Icon then GW.SkinItem(tile) end
end

-- One rewards frame's tiles: the item tiles the game has made so far (its RewardButtons list) and the named extras.
local function skinRewardsFrame(frame)
  if type(frame) ~= "table" then return end
  if type(frame.RewardButtons) == "table" then
    for _, tile in ipairs(frame.RewardButtons) do skinRewardTile(tile) end
  end
  GW.EachKey(frame, GW.QUEST_REWARD_EXTRAS, skinRewardTile)
end

-- Every reward tile of the quest window's and the map's rewards frames, flat like the item slots (the game makes item
-- tiles as a quest is shown, so this runs after QuestInfo_Display).
function GW.SkinQuestRewards()
  skinRewardsFrame(_G.QuestInfoRewardsFrame)
  skinRewardsFrame(_G.MapQuestInfoRewardsFrame)
  GW.EachKey(_G.MapQuestInfoRewardsFrame, GW.MAP_REWARD_EXTRAS, skinRewardTile)
end

-- Keeps the reward tiles dressed after each QuestInfo_Display, hooked once.
local function watchQuestRewards()
  GW.SkinQuestRewards()
  GW.HookGlobalOnce("QuestInfo_Display", "hook QuestInfo_Display rewards", GW.SkinQuestRewards)
end

-- The details' top on the list's top: the game hangs it 1 unit lower (DetailsFrame TOPRIGHT y = -1, QuestMapFrame.xml), so
-- its well's edge sat inside the list's, two lines in High contrast; level with the list its well covers that edge and
-- its own is the one line. Once, out of combat; an anchor that is not one plain point is left alone.
local function seatDetails(details)
  if ns.PlainNumber(details:GetNumPoints()) ~= 1 then return end
  local point, rel, relPoint, x, y = ns.PlainPoint(details, 1)
  if not (point and x and y) or y == 0 then return end
  ns.OutOfCombat(function() details:SetPoint(point, rel, relPoint, x, 0) end, details)
end

-- One quest's details: the art faded (the rewards' tile too), an inset panel, the buttons flat, the Rewards heading light,
-- seated level with the list.
local function skinQuestDetails(details)
  if not isFrame(details) then return end
  seatDetails(details)
  GW.FadeParts(details, GW.QUEST_DETAIL_ART)
  if type(details.RewardsFrameContainer) == "table" then GW.FadeParts(details.RewardsFrameContainer, { "RewardsFrame" }) end
  T.Panel(details, GW.WELL)
  skinDetailButtons(details)
  GW.SkinText(GW.Part(details, "RewardsFrameContainer.RewardsFrame.Label"), "heading", "text")
  watchQuestRewards()
end

-- A zone header row of the game's quest list: a button with its title (ButtonText) and a CollapseButton.
local function isZoneHeader(row)
  return type(row) == "table" and type(row.ButtonText) == "table" and type(row.CollapseButton) == "table"
end

-- Whether the zone under a header is folded, from the quest log entry the header stands for (false when unknown).
local function headerCollapsed(header)
  local index = header.questLogIndex
  local info = type(index) == "number" and C_QuestLog and C_QuestLog.GetInfo and C_QuestLog.GetInfo(index)
  return type(info) == "table" and info.isCollapsed == true
end

-- A header's chevron (made once, over its collapse button): Down while the zone is open, Right while folded.
local function headerGlyph(header)
  if not vgHeaderGlyph[header] then
    vgHeaderGlyph[header] = T.Tint(T.Snap(header:CreateTexture(nil, "OVERLAY")), "text")
    T.PixelSize(vgHeaderGlyph[header], 12, 12, true)
    vgHeaderGlyph[header]:SetPoint("CENTER", header.CollapseButton, "CENTER")
  end
  vgHeaderGlyph[header]:SetTexture(T.Icon(headerCollapsed(header) and "Right" or "Down"))
end

-- One zone header in the theme: the game's yellow bar (the collapseExpand atlas) and its button's art faded, the chevron made first so the fade spares it.
local function skinZoneHeader(header)
  headerGlyph(header)
  T.FadeRegions(header, { [vgHeaderGlyph[header]] = true })
  T.FadeRegions(header.CollapseButton)
end

-- The pictures a quest title row keeps (its quest type tag, storyline mark and task icon): the rest of its art is faded.
GW.TITLE_KEEP = { "TagTexture", "StorylineTexture", "TaskIcon" }

-- Whether a row is a quest title row (a button with a track Checkbox and a TagTexture; a zone header has neither).
local function isTitleRow(row)
  return type(row) == "table" and type(row.Checkbox) == "table" and type(row.TagTexture) == "table"
end

-- One quest title row: a theme row (the game's yellow glow faded, the hover wash in its place) keeping its icons, and its
-- track box (QuestLogTrackCheckboxTemplate, a frame whose CheckMark the game shows) a theme check box following that mark.
local function skinTitleRow(row)
  GW.DressRow(row, GW.TITLE_KEEP)
  local box = row.Checkbox
  if isFrame(box) then T.CheckBox(box, { mark = box.CheckMark }) end
end

-- The rule between quest groups (Contents.Separator.Divider, which the game shows as it lays the list out) as one pixel of `divider`.
local function skinSeparator(contents)
  local divider = GW.Part(contents, "Separator.Divider")
  if divider then T.Divider(divider) end
end

-- Every zone header and quest title row the quest list holds now (the game makes and reuses them as the list is drawn),
-- and the rule between groups.
function GW.SkinQuestHeaders(contents)
  if type(contents) ~= "table" or not contents.GetChildren then return end
  for _, row in ipairs({ contents:GetChildren() }) do
    if isZoneHeader(row) then skinZoneHeader(row) elseif isTitleRow(row) then skinTitleRow(row) end
  end
  skinSeparator(contents)
end

-- Keeps the headers dressed: now, each time the list shows, and after each redraw of the quest list. Watched once.
local function watchQuestHeaders(scroll)
  local contents = type(scroll) == "table" and scroll.Contents
  if type(contents) ~= "table" or vgHeadersWatched[contents] then return end
  vgHeadersWatched[contents] = true
  GW.SkinQuestHeaders(contents)
  if scroll.HookScript then scroll:HookScript("OnShow", ns.Guard("quest headers", function() GW.SkinQuestHeaders(contents) end)) end
  if type(QuestLogQuests_Update) ~= "function" then return end
  hooksecurefunc("QuestLogQuests_Update", ns.Guard("hook QuestLogQuests_Update", function() GW.SkinQuestHeaders(contents) end))
end

-- The panel's first side tab one pixel in from the map's right edge, once (Retail; the tabs group dresses the three tabs):
-- the game sets it TOPLEFT on the panel's TOPRIGHT at x = 3 (QuestMapFrame.lua:484, once, as the panel loads), the map's own
-- edge, so the tab's first pixel lay against the map's last. The other two hang from it. Out of combat.
local function seatQuestTab(panel)
  local tab = panel.QuestsTab
  if not isFrame(tab) or vgQuestTab[tab] or ns.PlainNumber(tab:GetNumPoints()) ~= 1 then return end
  local point, rel, relPoint, x, y = ns.PlainPoint(tab, 1)
  if not (point and x and y) then return end
  vgQuestTab[tab] = true
  ns.OutOfCombat(function() tab:SetPoint(point, rel, relPoint, x - T.Pixel(tab), y) end, tab)
end

-- The quest panel in the world map (the scroll bars are another stream's, the side tabs the tabs group's, but for
-- seatQuestTab): the list and the details of one quest. Dressed whether or not Vanguard's quest log is on, as its Map
-- button opens the game's details here.
function GW.SkinQuestMap(panel)
  seatQuestTab(panel)
  local list = panel.QuestsFrame
  skinQuestList(list)
  skinQuestDetails(panel.DetailsFrame or (type(list) == "table" and list.DetailsFrame))
  watchQuestHeaders(type(list) == "table" and list.ScrollFrame or QuestScrollFrame)
end

-- The pop-out's Show Map button keeping its map glyph with a light label. The quest text sits in the window's own Inset
-- (the well GW.Skin paints), so its scroll frame has no box of its own.
local function skinPopupParts(frame)
  keepArt(frame.ShowMapButton, "Texture")
  GW.SkinText(GW.Part(frame, "ShowMapButton.Text"), "label", "text")
end

-- The quest details window (the game's pop-out of one quest): the window skin and its parts, when Vanguard's log is off.
function GW.SkinQuestPopup(frame)
  if ownQuestLog() then return end
  GW.Skin(frame)
  skinPopupParts(frame)
end

GW.AddButtons("QuestLogPopupDetailFrame", { "QuestLogPopupDetailFrameAbandonButton", "QuestLogPopupDetailFrameShareButton", "QuestLogPopupDetailFrameTrackButton" })
GW.Add("map", { "QuestMapFrame" }, GW.SkinQuestMap)
GW.Add("map", { "QuestLogPopupDetailFrame" }, GW.SkinQuestPopup)
GW.Needs({ "QuestMapFrame" }, { parts = { "QuestsFrame" }, game = { "QuestLogQuests_Update" } })

-- Battlefield map -----------------------------------------------------------------------------

-- The battlefield map (loads on demand): its ornate border as the map border (an edge and shadow
-- only, as the border sits over the map), and its tab, the strip that moves it, as a flat button with a light label.
function GW.SkinBattlefieldMap(map)
  GW.SkinMapBorder(map.BorderFrame)
  skinFlatButton(_G.BattlefieldMapTab)
  GW.SkinText(GW.Part(_G, "BattlefieldMapTab.Text"), "small", "text")
end

GW.AddOnDemand("map", "Blizzard_BattlefieldMap", { "BattlefieldMapFrame" }, GW.SkinBattlefieldMap)
GW.Needs({ "BattlefieldMapFrame" }, { parts = { "BorderFrame" } })

-- Group finder --------------------------------------------------------------------------------

-- Extra art on the finder's pages (listing and browse): the browse backdrop, the roles strip, the divider
-- and the activity view's scroll lines (a frame's key fades its textures).
GW.LFG_PAGE_ART = { "BackgroundArt", "RolesSection", "DividerFrame", "ActivityView" }
-- The pages' push buttons by key (the listing's back and post, the browse page's message and invite).
GW.LFG_PAGE_BUTTONS = { "BackButton", "PostButton", "SendMessageButton", "GroupInviteButton" }
-- Where a page's inset panel goes: its Inset frame, else its list (the who list's page has no Inset).
GW.LFG_WELLS = { "Inset", "ScrollBox" }
-- The finder's pages: listing, browse, and the who list (the search view: a search box, a filter and a list).
GW.LFG_PAGES = { "LFGListingFrame", "LFGBrowseFrame", "LFGWhoListFrame" }
-- The pages whose list gets a note while it is empty, and the game's string the note reads: the who list says
-- what the browse page says over an empty result (its NoResultsFound line, which the browse page keeps).
GW.LFG_EMPTY = { LFGWhoListFrame = "LFG_LIST_NO_RESULTS_FOUND" }

-- A page's title text in the title role.
local function dressTitle(page)
  GW.SkinTitle(type(page.TitleContainer) == "table" and page.TitleContainer.TitleText)
end

-- A page's push buttons and its edit box (the listing's group description), in the theme.
local function dressPage(page)
  for _, key in ipairs(GW.LFG_PAGE_BUTTONS) do skinFlatButton(page[key]) end
  if type(page.GroupRoleButtons) == "table" then skinFlatButton(page.GroupRoleButtons.RolePollButton) end
  local view = page.ActivityView
  if type(view) == "table" and isFrame(view.Comment) then T.EditBox(view.Comment) end
end

-- The inset panel under a page's content, on the first part of GW.LFG_WELLS the page has.
local function panelWell(page)
  for _, key in ipairs(GW.LFG_WELLS) do
    if isFrame(page[key]) then return T.Panel(page[key], GW.WELL) end
  end
end

-- A page's settings gear (the browse page's OptionsButton) in the finder's control row: T.CONTROL.step left
-- of the close button, level with it, as GW.PlaceControls lines up a window's controls (the game set it under
-- the close button's corner, where Vanguard's close button now sits), on a control's plate.
local function placeGear(page)
  local gear, close = page.OptionsButton, _G.LFGParentFrameCloseButton
  if not isFrame(gear) or not isFrame(close) then return end
  gear:ClearAllPoints()
  gear:SetPoint("CENTER", close, "CENTER", -T.CONTROL.step, 0)
  if gear.CreateTexture then T.ControlPlate(gear) end
end

-- A page's list note for when it is empty (GW.LFG_EMPTY), on the pages that have one.
local function watchEmptyPage(page)
  local key = GW.LFG_EMPTY[page:GetName() or ""]
  if key then GW.WatchEmpty(page.ScrollBox, function() return _G[key] end) end
end

-- The listing page -------------------------------------------------------------------------------

-- A role button (tank, healer, damage; the group's one): the game's plate faded, its icon (the normal texture) and the dimming
-- cover kept on a raised tile, its check box (the solo roles have one) in the theme.
local function skinRole(role)
  if not isFrame(role) then return end
  local keep = glyphTextures(role)
  if type(role.cover) == "table" then keep[role.cover] = true end
  T.FadeRegions(role, keep)
  T.Panel(role, { raised = true, noSheen = true, noBevel = true })
  GW.SkinCheck(role.CheckButton)
end

-- The roles strip: the solo role buttons, or the group's role icon with its role dropdown (its arrow kept).
local function skinRoles(page)
  local solo, group = page.SoloRoleButtons, page.GroupRoleButtons
  for _, role in ipairs(type(solo) == "table" and type(solo.RoleButtons) == "table" and solo.RoleButtons or {}) do skinRole(role) end
  if type(group) ~= "table" then return end
  skinRole(group.RoleIcon)
  GW.SkinDropdown(group.RoleDropdown)
end

-- One category picker: the game's frame art faded (its picture kept) under a raised tile, its name a heading.
local function skinCategoryButton(button)
  if not isFrame(button) then return end
  T.FadeRegions(button, GW.KeepKeys(button, { "Icon" }))
  T.Panel(button, { raised = true, noSheen = true, noBevel = true })
  GW.SkinText(button.Label, "heading", "text")
end

-- The category pickers the view holds now (the game makes one for each category as they appear).
local function skinCategories(view)
  if type(view) ~= "table" or type(view.CategoryButtons) ~= "table" then return end
  for _, button in ipairs(view.CategoryButtons) do skinCategoryButton(button) end
end

-- Dresses the category pickers now and after each time the game lays them out. Hooked once.
local function watchCategories(page)
  skinCategories(page.CategoryView)
  GW.HookGlobalOnce("LFGListingCategorySelection_UpdateCategoryButtons", "hook category buttons", skinCategories)
end

-- The group description box's old scroll bar (UIPanelScrollFrameTemplate: a slider with a thumb picture and arrow buttons).
local function skinCommentBar(view)
  local bar = type(view.Comment) == "table" and view.Comment.ScrollBar
  if type(bar) == "table" then T.ScrollBar(bar) end
end

-- Whether the game's listing has some but not all of an activity group's dungeons ticked (plain Lua reads of its own
-- table; false when the listing lacks the calls).
local function isPartlyTicked(group)
  local listing = _G.LFGListingFrame
  if type(listing) ~= "table" or type(listing.IsAnyActivityForActivityGroupSelected) ~= "function"
    or type(listing.AreAllActivitiesForActivityGroupSelected) ~= "function" then return false end
  return listing:IsAnyActivityForActivityGroupSelected(group) and not listing:AreAllActivitiesForActivityGroupSelected(group)
end

-- Sets a listing row's check to the game's mixed look (the game swaps its checked art for UI-MultiCheck-Up) while the row
-- is a group header with only some of its dungeons ticked; a plain activity row (the pool serves both kinds) is whole.
local function markGroupCheck(button, elementData, isGroup)
  local check = type(button) == "table" and button.CheckButton
  if not check then return end
  local group = isGroup and type(elementData) == "table" and elementData.activityGroupID
  T.CheckPartial(check, group and isPartlyTicked(group) or false)
end

-- Has the listing's group check follow the game's own initializers (Forever only: the globals are absent on Retail).
local function watchGroupChecks()
  GW.HookGlobalOnce("LFGListingActivityView_InitActivityGroupButton", "activity group check", function(button, data)
    markGroupCheck(button, data, true)
  end)
  GW.HookGlobalOnce("LFGListingActivityView_InitActivityButton", "activity check", function(button, data)
    markGroupCheck(button, data, false)
  end)
end

-- The activity view: its play style and voice chat dropdowns (arrows kept), the voice chat label, the level box, the
-- description's scroll bar and the check box of each activity row (as the list acquires it).
local function skinActivityView(view)
  if type(view) ~= "table" then return end
  skinCommentBar(view)
  GW.SkinDropdown(view.PlayStyleDropdown)
  GW.SkinDropdown(view.VoiceChatDropdown)
  GW.SkinText(view.VoiceChatLabel, "small", "text")
  GW.SkinCheck(GW.Part(view, "LevelRangesCheckbox.Checkbox"))
  GW.WatchRows(view.ScrollBox, function(row) GW.SkinCheck(row.CheckButton) end)
  watchGroupChecks()
end

-- The line between the roles strip and the list as one pixel of `divider` (the page's art was faded with its frame).
local function skinDivider(page)
  local divider = GW.Part(page, "DividerFrame.Divider")
  if divider then T.Divider(divider) end
end

-- The listing page's own parts: the roles, the new player check box, the category pickers, the activity view and the divider.
local function skinListing(page)
  skinRoles(page)
  GW.SkinCheck(GW.Part(page, "NewPlayerFriendlyButton.CheckButton"))
  watchCategories(page)
  skinActivityView(page.ActivityView)
  skinDivider(page)
end

-- The browse and who pages -------------------------------------------------------------------------

-- The pictures a browse row keeps: the leader, class and newcomer marks, the discord mark and the group header's plus and minus.
GW.BROWSE_KEEP = { "PartyIcon", "DiscordIcon", "ClassIcon", "NewPlayerFriendlyIcon", "ExpandIcon", "CollapseIcon" }

-- One browse row (a group, a nested group or a group header): a theme row, its plate and glows faded, showing the selected
-- look the game's Selected glow stands for, and its delist button keeping its X.
local function skinBrowseRow(row)
  GW.DressRow(row, GW.BROWSE_KEEP)
  GW.FollowMark(row, row.Selected)
  keepArt(GW.Part(row, "DataDisplay.DelistButton"), "Icon")
end

-- Has a browse row's selected look follow the game's SetSelection of it (a row not dressed is left alone). Hooked once.
local function watchBrowseSelection()
  GW.HookGlobalOnce("LFGBrowseSearchEntry_SetSelection", "hook browse selection", function(row, on)
    T.SelectRow(row, on == true)
  end)
end

-- The browse page's own parts: its two dropdowns (arrows kept), the refresh button (its picture kept) and its rows.
local function skinBrowse(page)
  GW.SkinDropdown(page.CategoryDropdown)
  GW.SkinDropdown(page.ActivityDropdown)
  keepArt(page.RefreshButton, "Icon")
  GW.WatchRows(page.ScrollBox, skinBrowseRow)
  watchBrowseSelection()
end

-- One who-list row: a theme row (its plate and glows faded) showing the selected look the game's SetSelected sets, and its
-- invite button keeping its picture.
local function skinWhoRow(row)
  GW.DressRow(row)
  GW.FollowMark(row, row.Selected)
  GW.HookAfter(row, "SetSelected", function(r, on) T.SelectRow(r, on == true) end)
  keepArt(row.InviteButton, "Icon")
end

-- Puts a search button T.SPACE.tight after its search box. The game anchors the button to the box 6 units inside its
-- right edge, so the button overlapped it; the box is never anchored to the button, which would close an anchor loop.
local function placeAfterBox(button, box)
  if type(box) ~= "table" or type(button) ~= "table" or not button.SetPoint then return end
  button:ClearAllPoints()
  button:SetPoint("LEFT", box, "RIGHT", T.SPACE.tight, 0)
end

-- The who page's own parts: the search box (magnifier kept), the search button (picture kept) a gap after it, the filter
-- dropdown with a light label, the total line and the rows.
local function skinWho(page)
  GW.SkinSearch(page.EditBox)
  keepArt(page.WhoSearch, "Icon")
  placeAfterBox(page.WhoSearch, page.EditBox)
  skinFlatButton(page.FilterDropdown)
  GW.SkinText(GW.Part(page, "FilterDropdown.Text"), "label", "text")
  GW.SkinText(page.WhoFrameTotals, "small", "text2")
  GW.WatchRows(page.ScrollBox, skinWhoRow)
end

-- Each page's own parts, by the page's name.
local LFG_OWN = { LFGListingFrame = skinListing, LFGBrowseFrame = skinBrowse, LFGWhoListFrame = skinWho }

-- The parts only the page of that name has, in the theme.
local function dressOwnParts(page)
  local skin = LFG_OWN[page:GetName() or ""]
  if skin then skin(page) end
end

-- One page of the group finder (listing, browse or who list), which fills the finder's window: its template
-- art (the portrait badge and the border too) and extras faded, an inset panel, title, buttons and edit box
-- in the theme, its gear beside the close button and the who list's empty note, and the parts only that page has (the roles
-- and categories, the browse rows, the who rows). The outer window has the panel.
function GW.SkinLFGPage(page)
  GW.FadeWindowArt(page)
  GW.FadeParts(page, GW.LFG_PAGE_ART)
  panelWell(page)
  dressTitle(page)
  dressPage(page)
  placeGear(page)
  watchEmptyPage(page)
  dressOwnParts(page)
end

-- The finder's window: a panel with a shadow reaching GW.PAD past it (room round the browse list, and the panel's edge
-- the side tabs move out to, as every window's), the close button in the theme, and the eye (its portrait) without its
-- static picture (the animations it plays while you are listed stay).
function GW.SkinLFGParent(frame)
  T.Panel(frame, { shadow = true, alpha = T.ALPHA.opaque, pad = GW.PAD })
  GW.DressClose(frame, _G.LFGParentFrameCloseButton)
  if type(_G.LFGParentFramePortrait) == "table" then GW.FadeParts(_G.LFGParentFramePortrait, { "texture" }) end
end

-- A tooltip-like box the game makes on demand (the browse list's group tooltip, the PvP conquest tooltip, the Adventure
-- Guide's tooltip) as the flat tooltip panel.
function GW.SkinTooltipFrame(frame)
  T.Tooltip(frame)
end

GW.AddOnDemand("map", "Blizzard_GroupFinder_VanillaStyle", { "LFGParentFrame" }, GW.SkinLFGParent)
GW.AddOnDemand("map", "Blizzard_GroupFinder_VanillaStyle", GW.LFG_PAGES, GW.SkinLFGPage)
GW.Needs({ "LFGListingFrame" }, { game = { "LFGListingCategorySelection_UpdateCategoryButtons" } })
GW.Needs({ "LFGBrowseFrame" }, { game = { "LFGBrowseSearchEntry_SetSelection" } })
GW.AddOnDemand("map", "Blizzard_GroupFinder_VanillaStyle", { "LFGBrowseSearchEntryTooltip" }, GW.SkinTooltipFrame)

-- Legacy system -------------------------------------------------------------------------------

-- The Legacy window's pages, by key.
GW.LEGACY_PAGES = { "TreePage", "ChallengesPage", "RewardTrackPage" }
-- The art each page draws and loses: its background (the divider between its list and content is T.Divider's).
GW.LEGACY_PAGE_ART = { "Background" }
-- The challenge page's two panes, which get an inset panel.
GW.LEGACY_PANES = { "CategoryList", "DetailPane" }
-- What the challenge list (the detail pane) says while it is empty: a prompt until a category is picked (the game
-- has no line for that), then the game's own no-challenges line (LEGACY_NO_CHALLENGES, its category list's), or ours.
GW.LEGACY_EMPTY = { pick = L["Select a category to view its challenges."], none = L["No challenges to show here."] }

-- The detail pane's empty note, by whether a category is picked (the game keeps the picked one as the pane's info).
local function challengeNote(pane)
  return function()
    if pane.info == nil then return GW.LEGACY_EMPTY.pick end
    return _G.LEGACY_NO_CHALLENGES or GW.LEGACY_EMPTY.none
  end
end

-- The Legacy cards' texts, by key, as { role, colour }: the game colours them for its dark plates (dim grey while
-- locked or unfinished), the theme's text tiers clear 4.5:1 on a panel. A key a card lacks is skipped.
GW.LEGACY_TEXTS = { Label = { "label", "text" }, Description = { "small", "text2" }, RewardName = { "label", "text" }, Level = { "small", "text2" } }
-- The points crests (a bronze crown over a shield) by key, and the frame art round a card's icon.
GW.LEGACY_CRESTS = { "Shield", "PointsIcon", "PointsBadge", "LegacyPointShield" }
GW.LEGACY_ICON_ART = { "IconBorder", "IconFrame", "IconRing" }

-- A card's texts in the theme's tiers, at full strength (the game dims locked ones by alpha as well as colour).
local function lightTexts(card)
  for key, look in pairs(GW.LEGACY_TEXTS) do
    GW.SkinText(card[key], look[1], look[2])
    if type(card[key]) == "table" and card[key].SetAlpha then card[key]:SetAlpha(1) end
  end
end

-- One crest (a texture, or a frame holding them): the bronze taken out of it and tinted in the border colour, so the
-- number on it stays the brightest thing. A frame with an Icon texture (the game's Shield buttons) is flattened
-- through that, so its Check and CheckBackground (shown on a completed challenge) keep their own colours.
local function flattenCrest(part)
  if type(part) ~= "table" then return end
  if part.SetDesaturated then part:SetDesaturated(true) T.Tint(part, "borderHi") end
  if type(part.Icon) == "table" and part.Icon.SetDesaturated then return flattenCrest(part.Icon) end
  if not part.GetRegions then return end
  for _, region in ipairs({ part:GetRegions() }) do
    if region.SetDesaturated then flattenCrest(region) end
  end
end

-- Every crest a frame holds under the keys of GW.LEGACY_CRESTS.
local function flattenCrests(frame)
  for _, key in ipairs(GW.LEGACY_CRESTS) do flattenCrest(frame[key]) end
end

-- A card's icon in the flat item-slot look: the frame art round it faded, the icon cropped (a button icon gets the
-- spellbook's thin border too).
local function flattenIcon(card)
  GW.FadeParts(card, GW.LEGACY_ICON_ART)
  local icon = card.Icon
  if type(icon) ~= "table" then return end
  if icon.GetRegions then GW.DressIcon(icon) elseif icon.SetTexCoord then T.Crop(icon) end
end

-- A progress bar of the window: the theme's inset track, its fill in the accent and the figures over it in the text colour.
local function skinLegacyBar(bar)
  GW.SkinProgress(bar)
  if type(bar) ~= "table" or not bar.GetStatusBarTexture then return end
  T.Tint(bar:GetStatusBarTexture(), "accent")
  GW.SkinText(bar.Text or bar.Label, "label", "text")
end

-- The line between a page's list and content: one pixel of `divider` on a page without panes (the tree), faded on one
-- whose two panes are wells with a gutter between them (the challenges), where its frame runs past both wells.
local function dressDivider(page)
  if isFrame(page.CategoryList) or isFrame(page.DetailPane) then return GW.FadeParts(page, { "VerticalDivider" }) end
  T.Divider(page.VerticalDivider, { vertical = true })
end

-- The challenge pane's top left one gutter right of the category list's top right: the game butts the two at x = 336 and
-- hangs the pane's top 3 units above the list's (Blizzard_LegacyChallenges.xml), one dark area with a notch. Its bottom
-- right stays the game's, so the two corners size it. Set outright, out of combat.
local function seatDetailPane(page)
  local list, pane = page.CategoryList, page.DetailPane
  if not (isFrame(list) and isFrame(pane)) then return end
  ns.OutOfCombat(function() pane:SetPoint("TOPLEFT", list, "TOPRIGHT", T.SPACE.tight, 0) end, pane)
end

-- One page's background art faded, the divider between its list and content one pixel of `divider`, an inset panel
-- under each of its panes, a gutter and one top between the two and the challenge list's empty note. The talent tree's
-- node buttons are the game's.
local function skinLegacyPage(page)
  if not isFrame(page) then return end
  seatDetailPane(page)
  GW.FadeParts(page, GW.LEGACY_PAGE_ART)
  flattenCrests(page)
  if isFrame(page.VerticalDivider) then dressDivider(page) end
  for _, key in ipairs(GW.LEGACY_PANES) do
    if isFrame(page[key]) then T.Panel(page[key], GW.WELL) end
  end
  if isFrame(page.DetailPane) then GW.WatchEmpty(page.DetailPane.ScrollBox, challengeNote(page.DetailPane)) end
end

-- The art of a tree card the theme keeps: the icon (its normal, highlight and pushed textures); the bronze ring round it is faded.
GW.LEGACY_CARD_KEEP = { "NormalTexture", "HighlightTexture", "PushedTexture" }

-- A tree card's selected look (the rail and fill of a selected row) while it is the picked tree (the game's checked state).
local function markTreeCard(card)
  if type(card.GetChecked) == "function" then T.SelectRow(card, ns.IsTrue(card:GetChecked())) end
end

-- One tree card (a ringed icon button on a plate): the plate, glow and ring faded, the icon kept, on a raised tile
-- that shows the selected look while its tree is the picked one (the game refreshes that in RefreshSelectionVisuals).
local function skinTreeCard(card)
  if not isFrame(card) then return end
  T.FadeRegions(card, GW.KeepKeys(card, GW.LEGACY_CARD_KEEP))
  T.Panel(card, { raised = true, noSheen = true, noBevel = true })
  T.Row(card)
  markTreeCard(card)
  GW.HookAfter(card, "RefreshSelectionVisuals", markTreeCard)
end

-- Every tree card the picker holds now (the game keeps them in a pool under TreeSelections).
local function skinTreeCards(panel)
  if not isFrame(panel.TreeSelections) then return end
  for _, card in ipairs({ panel.TreeSelections:GetChildren() }) do skinTreeCard(card) end
end

-- The tree picker: its cards now, and again each time the game rebuilds them (RefreshTreeButtons).
local function skinTreePicker(panel)
  if not isFrame(panel) then return end
  skinTreeCards(panel)
  GW.HookAfter(panel, "RefreshTreeButtons", skinTreeCards)
end

-- The trait panel's controls: Apply a theme button, Reset and Undo icon buttons keeping their pictures, the search
-- box with its magnifier. The panel itself is the game's: it spans the page and would cover the close button's corner.
local function skinTraitPanel(panel)
  if not isFrame(panel) then return end
  skinFlatButton(panel.ApplyButton)
  keepArt(panel.ResetButton, "Icon")
  keepArt(panel.UndoButton, "Icon")
  GW.SkinSearch(panel.SearchBox)
end

-- The tree page: the picker's cards, the points badge with its plate faded and no box (its crest and the points line sit on
-- the window's panel; the game's 212 x 36 frame is wider than its text, and the 46 x 64 crest hangs across its left edge),
-- and the trait panel's controls.
local function skinTreePage(page)
  if not isFrame(page) then return end
  skinTreePicker(page.LegacyTreeSelectionPanel)
  skinTraitPanel(page.LegacyTreeTraitPanel)
  local summary = page.LegacyTreePointSummary
  if not isFrame(summary) then return end
  GW.FadeParts(summary, { "Border" })
  flattenCrests(summary)
end

-- A category row's selected look, following the flag the game keeps on it (SetSelected), and its name in the text
-- colour (the game's yellow is for content).
local function followCategory(row)
  T.SelectRow(row, row.selected == true)
  local fs = type(row.GetFontString) == "function" and row:GetFontString() or row.Text or row.Label
  GW.SkinText(fs, "label", "text")
end

-- A category row's plus or minus in the text colour, the game's art on its button faded.
local function skinCollapse(button)
  if not isFrame(button) then return end
  T.FadeRegions(button, GW.KeepKeys(button, { "Icon" }))
  if type(button.Icon) == "table" then T.Tint(button.Icon, "text") end
end

-- One category row of the challenge list: a theme row (the game's bars faded, the unseen-challenges dot kept) lit while
-- the game has the category selected, its plus or minus in the text colour. The game puts its gold back on the name
-- on every hover (CheckHighlightTitle), so the name follows that too.
local function skinCategory(row)
  GW.DressRow(row, { "NotificationIcon" })
  skinCollapse(row.CollapseButton)
  followCategory(row)
  GW.HookAfter(row, "SetSelected", followCategory)
  GW.HookAfter(row, "CheckHighlightTitle", followCategory)
end

-- The challenge list's top: the filter dropdown (its label light), the search box and the no-challenges line, and
-- every row the box holds or is given.
local function skinCategoryList(list)
  if not isFrame(list) then return end
  GW.SkinDropdown(list.FilterDropdown)
  GW.SkinText(GW.Part(list, "FilterDropdown.Text"), "label", "text")
  GW.SkinSearch(list.SearchBox)
  GW.SkinText(list.NoResultsText, "label", "text2")
  GW.WatchRows(list.ScrollBox, skinCategory)
end

-- The art of a challenge card that is replaced by the card's own panel: its plates, tiles, selection glow and ribbon.
GW.CHALLENGE_ART = { "Background", "BackgroundTop", "BackgroundMiddle", "BackgroundBottom", "SelectedOverlay", "TitleBar" }

-- A challenge card's selected look (the rail and fill of a selected row) while the game has it selected (opened), and
-- its texts at full strength (the game greys an unfinished card when it refreshes).
local function markChallenge(card)
  T.SelectRow(card, type(card.IsSelected) == "function" and ns.IsTrue(card:IsSelected()))
  lightTexts(card)
end

-- One challenge card: its plates faded, a card in the theme with the selected look while selected (the game refreshes
-- that in RefreshStateArt), and its Track box a theme check box. The icon, points badge and texts are the game's.
local function skinChallenge(card)
  if not isFrame(card) then return end
  GW.FadeParts(card, GW.CHALLENGE_ART)
  T.Panel(card)
  T.Row(card)
  GW.SkinCheck(card.Tracked)
  flattenIcon(card)
  flattenCrests(card)
  markChallenge(card)
  GW.HookAfter(card, "RefreshStateArt", markChallenge)
end

-- One objective of an open challenge: its bar art faded and, for a counted one, the progress bar a theme track.
local function skinCriteria(row)
  GW.FadeParts(row, { "Background", "ProgressBarBackground" })
  GW.SkinProgress(row.ProgressBar)
end

-- The objectives the game shows under an open challenge (one frame it moves between cards, its rows pooled): each active row.
local function skinObjectives(objectives)
  local pool = objectives.criteriaPool
  if type(pool) ~= "table" or type(pool.EnumerateActive) ~= "function" then return end
  for row in pool:EnumerateActive() do skinCriteria(row) end
end

-- The challenges page: the category list, the cards, and the points bar (its track art faded, a theme bar).
local function skinChallengesPage(page)
  if not isFrame(page) then return end
  skinCategoryList(page.CategoryList)
  if isFrame(page.DetailPane) then GW.WatchRows(page.DetailPane.ScrollBox, skinChallenge) end
  local summary = page.LegacyChallengePointSummary
  if not isFrame(summary) then return end
  GW.FadeParts(summary, { "ProgressBarBackground" })
  skinLegacyBar(summary.PointsBar)
  flattenCrests(summary)
end

-- One reward card: the plate, level diamond and icon ring faded, the reward's icon and the earned tick kept, on a raised tile.
local function skinRewardCard(card)
  if not isFrame(card) then return end
  T.FadeRegions(card, GW.KeepKeys(card, { "Icon", "EarnedCheckmark" }))
  T.Panel(card, { raised = true, noSheen = true, noBevel = true })
  flattenIcon(card)
  lightTexts(card)
end

-- The reward cards the track holds now (the game fills it in Init, from a pool).
local function skinRewardCards(track)
  local cards = type(track.GetElements) == "function" and track:GetElements()
  for _, card in ipairs(type(cards) == "table" and cards or {}) do skinRewardCard(card) end
end

-- The reward page: its progress bar a theme bar on an inset track, and the cards, again each time the track is set up.
local function skinRewardPage(page)
  if not isFrame(page) then return end
  GW.FadeParts(page, { "ProgressBarBackground" })
  skinLegacyBar(page.LegacyRewardProgressBar)
  local track = page.LegacyRewardProgressFrame
  if not isFrame(track) then return end
  skinRewardCards(track)
  GW.HookAfter(track, "Init", skinRewardCards)
end

-- The Legacy system window (Forever's own: the Adventure, Professions and Progression trees, challenges
-- and a reward track): the window skin, and its three pages with their cards, rows, bars and controls. The side
-- tabs and their indicators are another stream's. Decided (design 6.1, option c): this skins the window only.
-- Vanguard's own tracker lists the challenges you track (Modules/QuestTracker.lua), and the game's tracker stays
-- hidden and is not brought back for them.
function GW.SkinLegacy(frame)
  GW.Skin(frame)
  for _, key in ipairs(GW.LEGACY_PAGES) do skinLegacyPage(frame[key]) end
  skinTreePage(frame.TreePage)
  skinChallengesPage(frame.ChallengesPage)
  skinRewardPage(frame.RewardTrackPage)
  local objectives = _G.LegacyChallengeObjectives
  if type(objectives) ~= "table" then return end
  skinObjectives(objectives)
  GW.HookAfter(objectives, "Display", skinObjectives)
end

GW.AddOnDemand("map", "Blizzard_LegacySystem", { "LegacySystemFrame" }, GW.SkinLegacy)
GW.Needs({ "LegacySystemFrame" }, { parts = { "TreePage", "ChallengesPage", "RewardTrackPage" } })

-- Queue status ---------------------------------------------------------------------------------

-- One queue entry: the gold ring round its assigned spec's icon faded, the grey line under it one pixel of `divider`.
local function skinQueueEntry(entry)
  if type(entry.AssignedSpec) == "table" then GW.FadeParts(entry.AssignedSpec, { "Border" }) end
  if type(entry.EntrySeparator) == "table" then T.Divider(entry.EntrySeparator) end
end

-- The queue entries showing now (read-only on the game's pool), each dressed.
local function skinQueueEntries(frame)
  local pool = frame.statusEntriesPool
  if type(pool) ~= "table" or type(pool.EnumerateActive) ~= "function" then return end
  for entry in pool:EnumerateActive() do skinQueueEntry(entry) end
end

-- The queue status panel (the group finder eye's tooltip-like window): a themed tooltip, and again for the entries
-- each time the game rebuilds them (Update, which takes them from a pool). The game's hook is set once.
function GW.SkinQueueStatus(frame)
  T.Tooltip(frame)
  skinQueueEntries(frame)
  if vgQueueHooked[frame] or type(frame.Update) ~= "function" or type(hooksecurefunc) ~= "function" then return end
  vgQueueHooked[frame] = true
  hooksecurefunc(frame, "Update", ns.Guard("hook Update", skinQueueEntries))
end

GW.Add("map", { "QueueStatusFrame" }, GW.SkinQueueStatus)
GW.Needs({ "QueueStatusFrame" }, { methods = { "Update" } })

-- Calendar ---------------------------------------------------------------------------------------

-- The textures the calendar keeps visible: the selected weekday's glow and the shadow on the month's last day.
GW.CALENDAR_KEEP = { "CalendarWeekdaySelectedTexture", "CalendarLastDayDarkTexture" }
-- The day grid's size (the game makes CalendarDayButton1 to 42).
GW.CALENDAR_DAYS = 42
-- The month buttons, theme buttons round the arrow they show.
GW.CALENDAR_MONTH_BUTTONS = { "CalendarPrevMonthButton", "CalendarNextMonthButton" }
-- The class-totals strip: the totals button and the most class buttons the game makes (CalendarClassButton1 to 11).
GW.CALENDAR_CLASS_BUTTONS = 11
-- Each dialog's close button (the game names them without "Frame", so the registry's lookup misses them).
GW.CALENDAR_CLOSE = {
  CalendarViewHolidayFrame = "CalendarViewHolidayCloseButton", CalendarViewRaidFrame = "CalendarViewRaidCloseButton",
  CalendarViewEventFrame = "CalendarViewEventCloseButton", CalendarCreateEventFrame = "CalendarCreateEventCloseButton",
  CalendarMassInviteFrame = "CalendarMassInviteCloseButton",
}
-- The dialogs' push buttons (themed with the window by the registry) and text boxes.
GW.CALENDAR_BUTTONS = {
  CalendarViewEventFrame = { "CalendarViewEventAcceptButton", "CalendarViewEventTentativeButton", "CalendarViewEventDeclineButton", "CalendarViewEventRemoveButton" },
  CalendarCreateEventFrame = { "CalendarCreateEventInviteButton", "CalendarCreateEventMassInviteButton", "CalendarCreateEventRaidInviteButton", "CalendarCreateEventCreateButton" },
  CalendarMassInviteFrame = { "CalendarMassInviteAcceptButton" }, CalendarEventPickerFrame = { "CalendarEventPickerCloseButton" },
  CalendarTexturePickerFrame = { "CalendarTexturePickerCancelButton", "CalendarTexturePickerAcceptButton" },
}
GW.CALENDAR_EDITS = {
  CalendarCreateEventFrame = { "CalendarCreateEventTitleEdit", "CalendarCreateEventInviteEdit" },
  CalendarMassInviteFrame = { "CalendarMassInviteMinLevelEdit", "CalendarMassInviteMaxLevelEdit" },
}
-- The pictures a dialog keeps: the icon on the create dialog (the border and the holiday dialog's backdrop art are faded).
GW.CALENDAR_PICTURES = { "CalendarCreateEventIcon" }
-- The event dialogs' tooltip-style boxes, which the window skin leaves as the game draws them: the read-only ones (the
-- description you read, the invite lists) become wells; the one you type the description into stays an edged field,
-- beside the title and invite boxes of its dialog (as a well it would show no field). And their ornamental dividers.
GW.CALENDAR_BOXES = {
  CalendarViewEventFrame = { "CalendarViewEventDescriptionContainer", "CalendarViewEventInviteList" },
  CalendarCreateEventFrame = { "CalendarCreateEventInviteList" },
}
GW.CALENDAR_FIELDS = { CalendarCreateEventFrame = { "CalendarCreateEventDescriptionContainer" } }
-- How a dialog's text field is painted (an inset with the theme edge, as the edit boxes beside it).
GW.CALENDAR_FIELD = { inset = true, noSheen = true }
GW.CALENDAR_DIVIDERS = { CalendarViewEventFrame = "CalendarViewEventDivider", CalendarCreateEventFrame = "CalendarCreateEventDivider" }
-- The dialogs' dropdowns (parentKeys, the game's arrows kept) and check boxes.
GW.CALENDAR_DROPDOWNS = {
  CalendarCreateEventFrame = { "EventTypeDropdown", "HourDropdown", "MinuteDropdown", "AMPMDropdown", "DifficultyOptionDropdown", "CommunityDropdown" },
  CalendarMassInviteFrame = { "CommunityDropdown", "RankDropdown" },
}
GW.CALENDAR_CHECKS = { CalendarCreateEventFrame = { "CalendarCreateEventAutoApproveCheck", "CalendarCreateEventLockEventCheck" } }
-- The dialogs' gold text, each group as { role, colour, names }: the event's name, then the small lines under it and the labels.
GW.CALENDAR_TEXTS = {
  CalendarViewEventFrame = { { "name", "text", { "CalendarViewEventTitle" } },
    { "small", "text2", { "CalendarViewEventCommunityName", "CalendarViewEventTypeName", "CalendarViewEventCreatorName" } } },
  CalendarCreateEventFrame = { { "small", "text2", { "CalendarCreateEventCommunityName", "CalendarCreateEventTextureName", "CalendarCreateEventCreatorName" } } },
  CalendarMassInviteFrame = { { "small", "text", { "CalendarMassInviteLevelText", "CalendarMassInviteFrameLevelDivider", "CalendarMassInviteRankText" } } },
}
-- The invite list of each event dialog (it holds a ScrollBox and three sort buttons named "<list>NameSortButton" and so on).
GW.CALENDAR_LISTS = { CalendarViewEventFrame = "CalendarViewEventInviteList", CalendarCreateEventFrame = "CalendarCreateEventInviteList" }
GW.CALENDAR_SORTS = { "NameSortButton", "ClassSortButton", "StatusSortButton" }
-- What an invite row keeps of its own art: the moderator and group marks.
GW.CALENDAR_ROW_KEEP = { "ModIcon", "PartyIcon" }
-- The two dialogs that pick from a list (an event, an event picture).
GW.CALENDAR_PICKERS = { CalendarEventPickerFrame = true, CalendarTexturePickerFrame = true }
for name, list in pairs(GW.CALENDAR_BUTTONS) do GW.AddButtons(name, list) end

-- A day cell's panel: a well one unit inside its cell. The game lays the 91 x 91 cells edge to edge (Blizzard_Calendar.lua
-- CalendarFrame_InitDay), so cells with an edge each drew a 2-pixel line between days against the grid's 1-pixel outside;
-- as wells one unit in, each with the soft edge, they read as dark tiles with even 2-unit gutters.
GW.CELL = { inset = true, noSheen = true, border = "softEdge", pad = -1 }

-- One day of the grid: the parchment on its normal texture faded (the event icons, the date, the highlight and
-- the shadow stay), and a well tile behind them.
local function skinDay(button)
  if not isFrame(button) then return end
  local back = type(button.GetNormalTexture) == "function" and button:GetNormalTexture()
  if type(back) == "table" then back:SetAlpha(0) end
  GW.FadeFrame(_G[(button:GetName() or "") .. "OverlayFrame"])
  T.Panel(button, GW.CELL)
end

-- The textures named in names that this client has, as a set.
local function namedSet(names)
  local set = {}
  for _, name in ipairs(names) do
    if type(_G[name]) == "table" then set[_G[name]] = true end
  end
  return set
end

-- The filter dropdown as a flat button with its label light, and the class-totals buttons (the totals, then one per
-- class) as theme buttons keeping their class icons; each is skipped when this client has no such button.
local function skinCalendarStrip(frame)
  local filter = _G.CalendarFilterButton or frame.FilterButton
  skinFlatButton(filter)
  if type(filter) == "table" then GW.SkinText(filter.Text, "label", "text") end
  glyphButton(_G.CalendarClassTotalsButton)
  for i = 1, GW.CALENDAR_CLASS_BUTTONS do glyphButton(_G["CalendarClassButton" .. i]) end
end

-- The weekday headings (CalendarWeekday1Name to 7) in light label text and the year in small grey text.
local function skinCalendarTexts()
  for i = 1, 7 do GW.SkinText(_G["CalendarWeekday" .. i .. "Name"], "label", "text") end
  GW.SkinText(_G.CalendarYearName, "small", "text2")
end

-- A month paging button as a theme arrow: previous points left, next points right.
local function skinMonthArrow(button)
  if not isFrame(button) then return end
  T.ArrowButton(button, button == _G.CalendarPrevMonthButton and "left" or "right")
end

-- Sizes the today marker to its day cell (the game makes it 145x140 and centres it on the 91x91 cell, so its outline
-- spilled out of the grid); skipped when the cell is no day button, or the client hides its size.
function GW.FitToday(today, day)
  if type(day) ~= "table" or not day.GetWidth or day == _G.CalendarFrame or day == _G.UIParent then return end
  local w, h = ns.PlainNumber(day:GetWidth()), ns.PlainNumber(day:GetHeight())
  if (w or 0) > 0 and (h or 0) > 0 then today:SetSize(w, h) end
end

-- Today's cell: the game's ornate frame art faded and a one-pixel accent outline in its place (the game
-- moves this frame onto the day, so the outline follows it).
local function skinToday(today)
  if not isFrame(today) then return end
  T.FadeRegions(today)
  -- The ornate glow is hidden, not faded: the game's OnUpdate pulses its alpha every frame.
  if type(_G.CalendarTodayTextureGlow) == "table" and _G.CalendarTodayTextureGlow.Hide then _G.CalendarTodayTextureGlow:Hide() end
  T.Panel(today, { accent = true, noBg = true, noSheen = true })
  GW.FitToday(today, today:GetParent())
  GW.HookGlobalOnce("CalendarFrame_SetToday", "hook CalendarFrame_SetToday", function(day) GW.FitToday(today, day) end)
end

-- The calendar window: every texture of its frame faded but the two it keeps (see GW.CALENDAR_KEEP), a panel with a
-- shadow reaching GW.PAD out past it (room round the day grid), the close button with the filter button clear of it, the
-- month buttons as theme arrows, today's cell as an accent outline, the filter and class buttons, the weekday and year
-- texts, and the day grid as well tiles (GW.CELL).
function GW.SkinCalendar(frame)
  T.FadeRegions(frame, namedSet(GW.CALENDAR_KEEP))
  T.Panel(frame, { shadow = true, alpha = T.ALPHA.opaque, pad = GW.PAD })
  GW.DressClose(frame, _G.CalendarCloseButton)
  GW.BesideClose(_G.CalendarFilterButton or frame.FilterButton, _G.CalendarCloseButton)
  for _, name in ipairs(GW.CALENDAR_MONTH_BUTTONS) do skinMonthArrow(_G[name]) end
  skinToday(_G.CalendarTodayFrame)
  skinCalendarStrip(frame)
  skinCalendarTexts()
  for i = 1, GW.CALENDAR_DAYS do skinDay(_G["CalendarDayButton" .. i]) end
end

-- A calendar dialog's header: its plate faded and its title in the title role.
local function dressHeader(header)
  if not isFrame(header) then return end
  GW.FadeParts(header, GW.MENU_PLATE)
  GW.SkinTitle(header.Text)
end

-- The window skin with the dialog's pictures (see GW.CALENDAR_PICTURES) left as the game has them.
local function skinKeepingPictures(frame)
  local kept = namedSet(GW.CALENDAR_PICTURES)
  if type(frame.Texture) == "table" then kept[frame.Texture] = true end
  for part in pairs(kept) do kept[part] = part:GetAlpha() end
  GW.Skin(frame)
  for part, alpha in pairs(kept) do part:SetAlpha(alpha) end
end

-- A tooltip-style box in a dialog (a description or an invite list): its game backdrop faded, a panel painted with `look`
-- (GW.WELL for a list or text you read, GW.CALENDAR_FIELD for one you type in).
local function dressBox(box, look)
  if not isFrame(box) then return end
  T.FadeRegions(box)
  GW.FadeFrame(GW.Part(box, "NineSlice"))
  T.Panel(box, look)
end

-- A dialog's text boxes it has, its tooltip-style boxes and its divider as one pixel of `divider`
-- (see GW.CALENDAR_EDITS, GW.CALENDAR_BOXES, GW.CALENDAR_DIVIDERS).
local function skinDialogBoxes(name)
  for _, edit in ipairs(GW.CALENDAR_EDITS[name] or {}) do
    if isFrame(_G[edit]) then T.EditBox(_G[edit]) end
  end
  for _, box in ipairs(GW.CALENDAR_BOXES[name] or {}) do dressBox(_G[box], GW.WELL) end
  for _, box in ipairs(GW.CALENDAR_FIELDS[name] or {}) do dressBox(_G[box], GW.CALENDAR_FIELD) end
  local divider = _G[GW.CALENDAR_DIVIDERS[name] or ""]
  if type(divider) == "table" and divider.SetAlpha then T.Divider(divider) end
end

-- A dialog's gold texts (see GW.CALENDAR_TEXTS) in their roles and colours.
local function skinDialogTexts(name)
  for _, group in ipairs(GW.CALENDAR_TEXTS[name] or {}) do
    for _, fs in ipairs(group[3]) do GW.SkinText(_G[fs], group[1], group[2]) end
  end
end

-- A row lit while the game holds its highlight (it locks the picked invite, event or picture), as its selected look.
local function followLock(row)
  GW.HookAfter(row, "LockHighlight", function(r) T.SelectRow(r, true) end)
  GW.HookAfter(row, "UnlockHighlight", function(r) T.SelectRow(r, false) end)
end

-- One invite row: a theme row (the game's highlight bar faded, the moderator and group marks kept) lit while picked.
local function skinInviteRow(row)
  GW.DressRow(row, GW.CALENDAR_ROW_KEEP)
  followLock(row)
end

-- A column heading of an invite list (a sort button) in small grey text, its direction arrow the game's.
local function skinSortButton(button)
  if type(button) == "table" and type(button.GetFontString) == "function" then GW.SkinText(button:GetFontString(), "cell", "text2") end
end

-- An invite list (by name): its column headings and every row it holds or is given.
local function skinInviteList(name)
  for _, suffix in ipairs(GW.CALENDAR_SORTS) do skinSortButton(_G[name .. suffix]) end
  if isFrame(_G[name]) then GW.WatchRows(_G[name].ScrollBox, skinInviteRow) end
end

-- One row of a picker dialog: a theme row keeping its picture, its title light, lit while picked.
local function skinPickerRow(row)
  GW.DressRow(row, { "Icon" })
  GW.SkinText(row.Title, "label", "text")
  followLock(row)
end

-- A picker dialog's list: a well under its rows, which are themed as the game makes them.
local function skinPicker(frame)
  if not isFrame(frame.ScrollBox) then return end
  T.Panel(frame.ScrollBox, GW.WELL)
  GW.WatchRows(frame.ScrollBox, skinPickerRow)
end

-- A dialog's dropdowns (arrows kept), check boxes and texts, its invite list or picker list, and a text area
-- (the holiday and raid dialogs' ScrollingFont) as a well.
local function skinDialogControls(frame, name)
  for _, key in ipairs(GW.CALENDAR_DROPDOWNS[name] or {}) do GW.SkinDropdown(frame[key]) end
  for _, check in ipairs(GW.CALENDAR_CHECKS[name] or {}) do GW.SkinCheck(_G[check]) end
  skinDialogTexts(name)
  skinInviteList(GW.CALENDAR_LISTS[name] or "")
  if GW.CALENDAR_PICKERS[name] then skinPicker(frame) end
  if isFrame(frame.ScrollingFont) then T.Panel(frame.ScrollingFont, GW.WELL) end
end

-- The four dialogs the game hangs at the calendar's right edge (TOPLEFT on CalendarFrame's TOPRIGHT, never anchored again);
-- the others (the mass invite and the two pickers) are modals over the calendar by the game's design.
GW.CALENDAR_SIDE = { CalendarViewHolidayFrame = true, CalendarViewRaidFrame = true, CalendarViewEventFrame = true, CalendarCreateEventFrame = true }

-- A side dialog moved out past both panels (the calendar's reach, its own GW.PAD and a tight gap), so its panel and
-- shadow lie beside the calendar's, not over its last column. Once (GW.ClearPadding keeps its flag).
local function seatDialog(frame, name)
  local calendar = _G.CalendarFrame
  if not GW.CALENDAR_SIDE[name] or type(calendar) ~= "table" then return end
  GW.ClearPadding(frame, calendar, GW.PanelPad(calendar) + GW.PAD + T.SPACE.tight)
end

-- One of the calendar's dialogs: the window skin keeping its pictures, the header, the close button, and its text
-- boxes, boxes, divider, dropdowns, check boxes, texts and lists.
function GW.SkinCalendarDialog(frame)
  local name = frame:GetName()
  skinKeepingPictures(frame)
  dressHeader(frame.Header)
  GW.DressClose(frame, _G[GW.CALENDAR_CLOSE[name] or ""])
  skinDialogBoxes(name)
  skinDialogControls(frame, name)
  seatDialog(frame, name)
  GW.FadeFrame(frame.Border)
  if name == "CalendarViewHolidayFrame" then GW.FadeFrame(frame.Texture) end
end

GW.AddOnDemand("map", "Blizzard_Calendar", { "CalendarFrame" }, GW.SkinCalendar)
GW.Needs({ "CalendarFrame" }, { game = { "CalendarFrame_SetToday" } })
GW.AddOnDemand("map", "Blizzard_Calendar", {
  "CalendarViewHolidayFrame", "CalendarViewRaidFrame", "CalendarViewEventFrame", "CalendarCreateEventFrame",
  "CalendarMassInviteFrame", "CalendarEventPickerFrame", "CalendarTexturePickerFrame",
}, GW.SkinCalendarDialog)
