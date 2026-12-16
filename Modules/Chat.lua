-- Chat: every chat window, tab and edit box in the Vanguard look. Each
-- window sits in one rounded panel (its fill is the chat background, in
-- Light, Medium or Dark) that holds the text, the scroll bar and a tab bar
-- along its top: the tabs are the theme's tabs (the selected one raised, the
-- others inset, an accent alert glow), 20 tall and centred in the bar, with
-- the Find and Copy glyph tiles at the bar's right end. Tabs stay fully visible
-- (the game fades them until the mouse comes near) while Keep chat tabs
-- visible is on; with Hide the tab bar until the mouse is over the chat on,
-- the bar and the tabs come only while the mouse is there or a tab alerts.
-- The main window's side buttons (chat menu, Quick Join,
-- voice, text to speech) lose their round art, sit on the theme's control
-- tiles and stack down from the bar's top, a step apart, hidden ones leaving
-- no gap; each window's minimize box and scroll-to-bottom arrow get tiles
-- too. Chat text is Small, Medium or Large, scaled by the Text size setting
-- (so one slider shrinks everything), or the size the game's own chat menu
-- set. Messages are never touched: in Midnight some chat text is hidden from
-- addons, so this module only skins.

local ADDON, ns = ...
local L = ns.L

local T = ns.Theme

local CH = ns.Module("Chat", {
  defaults = { background = true, backdrop = 0.75, windowScale = 1, textSize = 12, place = true, tabsVisible = true, lineFade = 60, barHover = false },
})

-- The tab bar's height above a chat window: a control-high tab with a tight gap round it.
CH.BAR = T.CONTROL_H + T.SPACE.tight

-- The width (units) of the strip of scroll bar and arrow right of a chat window, which the panel reaches over.
CH.SIDE_COLUMN = 24

-- The game's dock layout (FCFDock_UpdateTabs) in units: it hangs the dock's scroll frame a unit under
-- the dock's bottom and its scrolling tabs a unit under the scroll child's middle (drop), and leaves a
-- unit between two tabs (step).
CH.DOCK = { drop = 1, step = 1 }

-- The room the main window's side buttons take left of its panel (the game keeps them on the
-- left while the window is nearer the screen's left edge): a gap and a tile.
CH.STACK_ROOM = T.SPACE.gap + T.CONTROL.tile

-- The main chat window's spot in the Centered layout: bottom-left, left of the
-- player frame and the action bars, with room for its tab bar above it and
-- its side buttons left of it (it fits at any UI scale). x, y, the widest it
-- starts, height. It is a mover (/vg unlock); the size is set once, and after
-- that the game's layout and the player rule it. Its panel reaches SIDE_COLUMN
-- and a gap past the window's right edge, a gap past its left edge (the stack
-- starts STACK_ROOM left of that, eight units in from the screen's edge, level
-- with the pet bar) and BAR above its top. y is CH.BAR + 2 * T.SPACE.tight (32), so the typing box,
-- which hangs a gap and its height under the outline under the window, ends on the screen's edge;
-- the height keeps the panel's top at 244, short of the pet bar's 250.
CH.SPOT = { 40, 32, 524, 188 }

-- Its size on a screen under SMALL_WIDTH units wide, where it tucks under the player frame (the
-- layout tests keep them apart at 1365 x 768: the panel's top ends a gap short of the frame's
-- bottom line, and its right edge short of the action bars).
CH.SMALL = { 372, 132 }
CH.SMALL_WIDTH = 1600

-- How far left of the screen's centre the player frame's left edge is (Modules/UnitFrames.lua: the
-- frame is 240 wide, centred 240 left), and the gap the chat's panel keeps short of it.
CH.PLAYER_EDGE, CH.CLEARANCE = 360, T.SPACE.gap

-- The widest the main window can start on a screen `width` units wide and still end its panel a
-- clearance short of the player frame: the room left of the frame, less the window's left margin
-- and the panel's reach past its right edge, in whole fours.
local function roomWidth(width)
  local room = width / 2 - CH.PLAYER_EDGE - CH.CLEARANCE - CH.SPOT[1] - CH.SIDE_COLUMN - T.SPACE.tight
  return math.floor(room / 4) * 4
end

-- Under NARROW_WIDTH units wide the default panel gives way to the action bars, which start nearer
-- the screen's left edge there; it is never narrower than MIN_WIDTH (the game's own smallest chat).
CH.NARROW_WIDTH, CH.MIN_WIDTH = 1365, 296

-- The widest the default panel can be on a screen `width` units wide (under NARROW_WIDTH) and still
-- end a clearance short of bar 1's left end, in whole fours: the room left of the bar's left end, less
-- the window's left margin and the panel's reach past its right edge. The small width when the bars
-- are off, and MIN_WIDTH where even that meets the bars (1024 wide; setup's Fit my screen is the answer).
local function narrowWidth(width)
  local AB = ns.GetModule("ActionBars")
  local stack = AB and ns.ModuleLive("ActionBars") and AB.StackWidth() or 0
  if stack == 0 then return CH.SMALL[1] end
  local room = width / 2 - stack / 2 - CH.CLEARANCE - CH.SPOT[1] - CH.SIDE_COLUMN - T.SPACE.tight
  return math.max(CH.MIN_WIDTH, math.floor(room / 4) * 4)
end

-- The first-time size of the main chat window on a screen `width` units wide (UIParent's by
-- default): the full height and as wide as the room left of the player frame allows, up to the
-- widest (524 at 1920 units wide, 416 at 1707, a 1080p screen at setup's 80 % scale), or the small
-- size on a narrow screen or where the room left of the player frame is shorter than the small width
-- (1600 to 1615 units wide), so the panel never touches the frame. Under NARROW_WIDTH it is the small
-- height and as wide as the room left of bar 1 allows (296 at 1229 units wide, 324 at 1280 x 720).
function CH.DefaultSize(width)
  width = width or ns.PlainNumber(UIParent:GetWidth()) or CH.SMALL_WIDTH
  if width < CH.NARROW_WIDTH then return narrowWidth(width), CH.SMALL[2] end
  if width < CH.SMALL_WIDTH or roomWidth(width) < CH.SMALL[1] then return CH.SMALL[1], CH.SMALL[2] end
  return math.max(CH.SMALL[1], math.min(CH.SPOT[3], roomWidth(width))), CH.SPOT[4]
end

-- Whether the main window's panel, at its own bottom-left spot, ends a clearance short of `x` units in from the
-- screen's left edge (the keep's wall asks): its left margin, its width on screen (the first-time width while the
-- client hides it) and the panel's reach past its right edge.
---@param x number
---@return boolean
function CH.ClearsLeftOf(x)
  local frame = _G.ChatFrame1
  local w = type(frame) == "table" and ns.PlainNumber(frame:GetWidth())
  local width = w and w * (ns.PlainNumber(frame:GetScale()) or 1) or CH.DefaultSize()
  return CH.SPOT[1] + width + CH.SIDE_COLUMN + T.SPACE.tight + CH.CLEARANCE <= x
end

-- Chat text sizes before the Text size setting; 0 keeps each window's own size (a number, as the
-- setting's default is: a saved value of another type is put back to the default at login).
CH.SIZES = { { 10, L["Small"] }, { 12, L["Medium"] }, { 14, L["Large"] }, { 0, L["The game's chat setting"] } }

-- The chat window count on this client.
local function windowCount()
  return NUM_CHAT_WINDOWS or 10
end

-- Every chat window's name: the permanent ones (1 to the window count), then the temporary ones the
-- game lists in CHAT_FRAMES (whispers and pop-outs, ChatFrame11 and up: FCF_OpenTemporaryWindow).
local function windowNames()
  local names, seen = {}, {}
  for i = 1, windowCount() do names[i] = "ChatFrame" .. i seen[names[i]] = true end
  for _, name in ipairs(type(CHAT_FRAMES) == "table" and CHAT_FRAMES or {}) do
    if not seen[name] then names[#names + 1] = name seen[name] = true end
  end
  return names
end

-- A chat window's own font size, or 14.
local function fontSize(frame)
  local _, size = frame:GetFont()
  return ns.PlainNumber(size) or 14
end

-- The chat text size chosen on the Chat page, or nil while chat follows the game's own size (0).
local function chosenSize()
  local size = tonumber(CH.settings.textSize) or 0
  return size > 0 and size or nil
end

-- The size the game keeps for a chat window, through the game's own reader (which turns an untouched 0 into its
-- default size and reads a temporary window's font), or nil where it can't say.
local function gameSize(frame)
  local id = type(frame.GetID) == "function" and ns.PlainNumber(frame:GetID())
  if type(FCF_GetChatWindowInfo) ~= "function" or not id then return nil end
  return ns.PlainNumber((select(2, FCF_GetChatWindowInfo(id))))
end

-- The size chat text draws at: the chosen size scaled by Text size, or the game's own for the window (its
-- current font size where the game has none saved: Vanguard's last size must not stand in for it).
function CH.TextSize(frame)
  local size = chosenSize()
  if size then return T.ScaledSize(size) end
  return gameSize(frame) or fontSize(frame)
end

-- Theme font on a chat window, at the chat text size, with the theme's drop shadow under every line
-- (the outline stays the global switch, as on every text role) and a little air between lines.
function CH.FontWindow(frame)
  local path, outline = T.Font()
  frame:SetFont(path, CH.TextSize(frame), outline)
  frame:SetShadowOffset(1, -1)
  frame:SetShadowColor(T.RGB("textShadow"))
  frame:SetSpacing(T.CHAT_TEXT.spacing)
end

-- The Chat text fades choices (the Chat page's row, Core/OptionsChat.lua): how long a line stays
-- before it fades (seconds; 0 never fades).
CH.LINE_FADES = { { 0, L["Never"] }, { 60, L["After 60 seconds"] }, { 10, L["After 10 seconds"] } }

-- How long a line takes to fade once its time is up: the theme's, at most T.COMBAT_FADE in a fight,
-- none under Reduce motion (the line goes at once).
local function lineFadeSeconds()
  if T.Settings().reduceMotion then return 0 end
  return T.FadeTime(T.CHAT_LINE_FADE)
end

-- A window's line fade from the Chat text fades choice: lines stay that long, then fade (Never: no fade).
local function fadeWindow(frame)
  local seconds = tonumber(CH.settings.lineFade) or 0
  frame:SetFading(seconds > 0)
  if seconds > 0 then frame:SetTimeVisible(seconds) end
  frame:SetFadeDuration(lineFadeSeconds())
end

-- Sets every window's line fade again (after the Chat text fades choice, Reduce motion, or a fight's
-- start or end, which caps the fade).
function CH.ApplyFades()
  for _, name in ipairs(windowNames()) do
    local frame = _G[name]
    if frame then fadeWindow(frame) end
  end
end

-- Hides the game's window art. It is hidden, not faded: the game's mouseover
-- fade raises a shown texture's alpha again and skips a hidden one.
local function hideArt(frame)
  local name = frame:GetName()
  for _, part in ipairs(_G.CHAT_FRAME_TEXTURES or {}) do
    local art = _G[name .. part]
    if art then art:Hide() end
  end
end

-- The chat background strength in a Chat settings table (CH.settings while Chat runs; T.SurfaceAlpha passes the saved
-- one with Chat off): the saved one when it is a known level, else the Medium one.
---@param settings table
---@return number
function CH.Strength(settings)
  local saved = settings.backdrop
  for _, level in ipairs(T.CHAT_BACKDROP.levels) do
    if level[1] == saved then return saved end
  end
  return T.CHAT_BACKDROP.levels[2][1]
end

-- Lays a bar's rule along its bottom edge (the window's top), a pixel tall and a pixel in from the
-- panel's border at each end; again after a scale change, when a pixel is another size.
local function placeRule(line, bar)
  local px = T.Pixel(bar)
  line:ClearAllPoints()
  line:SetPoint("BOTTOMLEFT", px, 0)
  line:SetPoint("BOTTOMRIGHT", -px, 0)
  line:SetHeight(px)
end

-- A one-pixel rule along the bar's bottom edge, in the divider colour.
local function barRule(bar)
  local line = bar:CreateTexture(nil, "BORDER")
  line:SetTexture(T.WHITE)
  placeRule(line, bar)
  return T.Tint(line, T.DIVIDER.color)
end

-- The scrim's three textures on a frame: a left ramp, a solid middle and a long right ramp (T.CHAT_SCRIM).
local function scrimParts(scrim)
  local s = {}
  for _, key in ipairs({ "left", "mid", "right" }) do
    s[key] = scrim:CreateTexture(nil, "BACKGROUND", nil, -7)
    s[key]:SetTexture(T.WHITE)
  end
  s.left:SetPoint("TOPLEFT") s.left:SetPoint("BOTTOMLEFT") s.left:SetWidth(T.CHAT_SCRIM.left)
  s.right:SetPoint("TOPRIGHT") s.right:SetPoint("BOTTOMRIGHT") s.right:SetWidth(T.CHAT_SCRIM.right)
  s.mid:SetPoint("TOPLEFT", s.left, "TOPRIGHT") s.mid:SetPoint("BOTTOMRIGHT", s.right, "BOTTOMLEFT")
  return s
end

-- Colours a scrim in the panel colour at the Light strength: clear to full over the left ramp, full
-- across the middle, full to clear over the right ramp (SetGradient takes the client's colour objects).
local function tintScrim(s)
  local r, g, b = T.RGB("panel")
  local full, clear = CreateColor(r, g, b, T.CHAT_SCRIM.alpha), CreateColor(r, g, b, 0)
  s.left:SetGradient("HORIZONTAL", clear, full)
  s.mid:SetVertexColor(r, g, b, T.CHAT_SCRIM.alpha)
  s.right:SetGradient("HORIZONTAL", full, clear)
end

-- The band the game keeps between a window's tab row and its text: the Combat Log's filter strip
-- (CombatLogQuickButtonFrame, 24 tall, a field Blizzard_CombatLog sets on ChatFrame2 as it loads,
-- pushing the docked log's top down by that much); 0 for a window without one.
local function topInset(frame)
  local strip = frame.CombatLogQuickButtonFrame
  return type(strip) == "table" and ns.PlainNumber(strip:GetHeight()) or 0
end

-- The clamp insets for a chat window's unlock handle (left, right, top, bottom): the side buttons' or the
-- minimize column's room to the left; to the right the scroll column and the button stack's room (the
-- game moves the buttons right when the window is nearer that edge); above, the bar and the Combat
-- Log's filter strip; below, the edit box (a gap, then its height, under the window's gap).
function CH.ClampInsets(frame)
  local tight = T.SPACE.tight
  return { -(tight + CH.STACK_ROOM), CH.SIDE_COLUMN + tight + CH.STACK_ROOM, CH.BAR + topInset(frame), -(CH.BAR + 2 * tight) }
end

-- Anchors a frame to the panel's footprint round a chat window: a gap out, the bar's height (and the
-- filter strip's, on the Combat Log) above, the scroll column to the right.
local function pinFootprint(f, frame)
  f:SetPoint("TOPLEFT", frame, "TOPLEFT", -T.SPACE.tight, CH.BAR + topInset(frame))
  f:SetPoint("BOTTOMRIGHT", frame, "BOTTOMRIGHT", T.SPACE.tight + CH.SIDE_COLUMN, -T.SPACE.tight)
end

-- Seats a window's filter strip in the band under the bar's rule, two units in from the panel's
-- edges as the tab row sits in the bar: the game lifts it 3 units over the window's top, into the
-- rule, and ends it at the scroll bar's edge.
local function seatStrip(frame)
  local strip, margin = frame.CombatLogQuickButtonFrame, T.SPACE.tight / 2
  if type(strip) ~= "table" then return end
  strip:ClearAllPoints()
  strip:SetPoint("BOTTOMLEFT", frame, "TOPLEFT", -margin, 0)
  strip:SetPoint("BOTTOMRIGHT", frame, "TOPRIGHT", CH.SIDE_COLUMN + margin, 0)
end

-- The scrim behind a window while the chat background is off: a frame under the outline, on the
-- panel's footprint (hidden while the panel shows), holding the three textures; its parts, with the
-- frame as `frame`.
local function scrimFrame(outline, frame)
  local scrim = CreateFrame("Frame", nil, outline)
  pinFootprint(scrim, frame)
  scrim:Hide()
  local s = scrimParts(scrim)
  tintScrim(s)
  s.frame = scrim
  return s
end

-- The painted panel under the outline, on the panel's footprint: the rounded border (a small soft
-- shadow under it while Soft shadows under frames is on, as the HUD's panels have) that the fill
-- goes on; it goes with the Chat background switch, the outline and its bar staying.
local function panelPlate(outline, frame)
  local panel = CreateFrame("Frame", nil, outline)
  pinFootprint(panel, frame)
  T.Panel(panel, { noBg = true, noSheen = true, round = true, shadow = T.Settings().hudShadow == true and T.CHAT_SHADOW or nil })
  return panel
end

-- The bar frame on a panel's top band (the tabs, the dock and the Find and Copy tiles anchor to it).
local function barFrame(outline)
  local bar = CreateFrame("Frame", nil, outline)
  bar:SetPoint("TOPLEFT")
  bar:SetPoint("BOTTOMRIGHT", outline, "TOPRIGHT", 0, -CH.BAR)
  return bar
end

-- The chat window's frame: an outline on the panel's footprint (the text, the scroll column right of
-- it and the tab bar above it, over the Combat Log's filter strip) holding the painted panel (its
-- fill is the chat background, at the strength setting), the bar on its top band and the scrim that
-- stands in for the panel with the background off. It sits in the BACKGROUND strata, under the dock
-- and its tabs: those are low in the LOW strata (the dock is UIParent's child, the window a level-5
-- frame), so a panel a level under the window would still cover them, and the window's text, above
-- the panel in LOW, reads over the fill either way.
local function frameParts(frame)
  local outline = CreateFrame("Frame", nil, frame)
  pinFootprint(outline, frame)
  outline:SetFrameStrata("BACKGROUND")
  seatStrip(frame)
  local panel, bar = panelPlate(outline, frame), barFrame(outline)
  return { outline = outline, panel = panel, bar = bar, fill = T.FillParts(panel, "BACKGROUND", -7, "panel", CH.Strength(CH.settings)), rule = barRule(bar), scrim = scrimFrame(outline, frame) }
end

-- The tab bar above a chat window, made on first use (the window's Find and Copy buttons anchor to it).
function CH.Bar(frame)
  CH.frames = CH.frames or {}
  CH.frames[frame] = CH.frames[frame] or frameParts(frame)
  return CH.frames[frame].bar
end

-- Puts a window's outline, panel and scrim back on the panel's footprint and seats its filter strip
-- again after the game's background layout (FloatingChatFrame_UpdateBackgroundAnchors): the Combat
-- Log runs it on every dock update, and first as its strip loads, which is when its band appears.
-- A window without a strip has nothing to move.
local function placeFootprint(frame)
  local parts = type(frame) == "table" and CH.frames and CH.frames[frame]
  if not parts or topInset(frame) == 0 then return end
  for _, f in ipairs({ parts.outline, parts.panel, parts.scrim.frame }) do pinFootprint(f, frame) end
  seatStrip(frame)
end

-- The bar's buttons by label: the glyph on each one's tile and its slot from the bar's right end
-- (Copy at the end, Find left of it), so their order is fixed here and not by which module asks
-- first. A label not listed takes the slot after them. Each one's tip is its tooltip.
CH.BAR_BUTTONS = { Copy = { icon = "Copy", slot = 1, tip = L["Copy"] }, Find = { icon = "Search", slot = 2, tip = L["Find"] } }

-- How far a bar button's slot sits in from the bar's right end: a gap, then a tile and a gap per slot before it.
local function slotInset(slot)
  return T.SPACE.tight + (slot - 1) * (T.CONTROL.tile + T.SPACE.tight)
end

-- Places a bar button over the window's top right (no bar: Chat is off), where the buttons sat before the bar.
local function placeLooseButton(button, frame, slot)
  button:SetPoint("BOTTOMRIGHT", frame, "TOPRIGHT", -(slot - 1) * (T.CONTROL.tile + T.SPACE.tight), T.SPACE.tight)
end

-- Each window's bar tiles by slot (window -> { [slot] = button }), kept off the game's frames (ns.FrameState).
local vgBarTiles = ns.FrameState("vgBarTiles")

-- A window's bar tiles' slots, lowest (nearest the bar's right end) first.
local function tileSlots(tiles)
  local slots = {}
  for slot in pairs(tiles) do slots[#slots + 1] = slot end
  table.sort(slots)
  return slots
end

-- Lays a window's shown bar tiles out from the right end of the bar they ride on in slot order with no
-- gaps (a hidden tile leaves none), and puts the dock's right end before the furthest one (CH.PlaceDock).
function CH.PlaceBarButtons(frame)
  local parts, tiles, n = CH.frames and CH.frames[frame], vgBarTiles[frame] or {}, 0
  if not parts then return end
  for _, slot in ipairs(tileSlots(tiles)) do
    local button = tiles[slot]
    if button:IsShown() then n = n + 1 button:ClearAllPoints() button:SetPoint("RIGHT", button:GetParent(), "RIGHT", -slotInset(n), 0) end
  end
  CH.PlaceDock()
end

-- Names a glyph tile in a tooltip while the mouse is over it (a tile has no label of its own).
local function tipButton(button, label)
  button:HookScript("OnEnter", ns.Guard("chat tile tip", function(b) GameTooltip:SetOwner(b, "ANCHOR_TOP") GameTooltip:SetText(label) GameTooltip:Show() end))
  button:HookScript("OnLeave", ns.Guard("chat tile tip", function() GameTooltip:Hide() end))
end

-- Carries the main window's bar tiles onto the shown docked window's bar and lays them out there: the
-- game hides every docked window but the selected one, the main window too, and its tiles with it. True when it
-- carried them (and so laid them out); false when there was no window to carry them to, or no tiles.
local function carryTiles(_, selected)
  local main = _G.ChatFrame1
  local parts = type(selected) == "table" and CH.frames and CH.frames[selected]
  local tiles = vgBarTiles[main]
  if not (parts and tiles) then return false end
  for _, tile in pairs(tiles) do tile:SetParent(parts.bar) end
  CH.PlaceBarButtons(main)
  return true
end

-- Carries the tiles onto the window the dock shows now (none on a client without the dock) and lays them out, once.
local function carryToShown()
  local dock = _G.GENERAL_CHAT_DOCK
  local docked = type(FCFDock_GetSelectedWindow) == "function" and type(dock) == "table"
  if docked and carryTiles(nil, FCFDock_GetSelectedWindow(dock)) then return end
  CH.PlaceBarButtons(_G.ChatFrame1)
end

-- A glyph tile (the side buttons' window control, 20 x 20) in the tab bar's right end, in the slot
-- CH.BAR_BUTTONS gives its label (Copy at the end, Find left of it; the shown ones close up, and the
-- tab dock ends before the furthest). Its label is its tooltip. While Chat isn't running (off, or
-- switched on under Modules and not reloaded yet) the bar isn't drawn, so it sits over the window's
-- top right instead. Called by Modules/ChatExtras.lua and Modules/ChatWindows.lua, which call
-- CH.PlaceBarButtons after showing or hiding theirs.
function CH.AddBarButton(frame, label, where, onClick)
  local bar = CH.settings and CH.Bar(frame) or nil
  local look = CH.BAR_BUTTONS[label] or { icon = "Right", slot = 3 }
  local button = T.WindowControl(CreateFrame("Button", nil, bar or frame), look.icon)
  tipButton(button, look.tip or label)
  button:SetScript("OnClick", ns.Guard(where, onClick))
  if not bar then placeLooseButton(button, frame, look.slot) return button end
  vgBarTiles[frame] = vgBarTiles[frame] or {}
  vgBarTiles[frame][look.slot] = button
  carryToShown()
  return button
end

-- Shows or hides a bar button as its switch is set, made first (with make) when it is wanted and missing;
-- the bar's other tiles close up over it. Returns the button, or nil when none could be made.
function CH.ApplyBarButton(button, shown, make)
  if shown and not button then button = make() end
  if not button then return nil end
  button:SetShown(shown)
  CH.PlaceBarButtons(_G.ChatFrame1)
  return button
end

-- Shows the painted panel round a chat window when the background is on, else the scrim in its
-- place (the outline with its bar stays either way).
local function showFrame(frame, on)
  CH.Bar(frame)
  CH.frames[frame].panel:SetShown(on)
  CH.frames[frame].scrim.frame:SetShown(not on)
end

-- A chat window: theme font, its line fade, hidden art, and (if on) the rounded panel with the chat background.
local function skinWindow(frame, settings)
  CH.FontWindow(frame)
  fadeWindow(frame)
  T.FadeRegions(frame)
  hideArt(frame)
  showFrame(frame, settings.background)
end

-- Backdrop strengths for the options cycle.
CH.BACKDROPS = T.CHAT_BACKDROP.levels

-- A tab's label (its font string), or nil.
local function tabLabel(tab)
  local text = tab.Text or (type(tab.GetFontString) == "function" and tab:GetFontString())
  return type(text) == "table" and type(text.GetUnboundedStringWidth) == "function" and text or nil
end

-- The width a tab needs for its whole label in the theme's font and a column of air each side, or
-- nil while the client hides the label (a whisper window named in chat lockdown, whose width comes
-- back secret: the game keeps that tab a fixed width so the name never spreads to its size).
local function labelRoom(tab)
  local text = tabLabel(tab)
  local width = text and ns.PlainNumber(text:GetUnboundedStringWidth())
  return width and width + T.SPACE.col * 2 or nil
end

-- A tab wide enough for its label at the theme font, the label no longer cut to the width the game
-- gave it: the game sized it for its own font, which cut a name to "Gene...". A label the client
-- hides keeps the fixed width and cut the game gave it.
local function fitTab(tab)
  local room = labelRoom(tab)
  if not room or type(tab.SetWidth) ~= "function" then return end
  tabLabel(tab):SetWidth(0)
  tab:SetWidth(room)
end

-- A floating window's tab fitted to its label; a docked window's keeps the width the game gave it
-- (sized for the label in the theme's font when the dock is laid out).
local function fitWindowTab(frame, tab)
  if not frame.isDocked then fitTab(tab) end
end

-- A tab's alert glow (the game flashes it when a line arrives in an unseen window), or nil.
local function tabGlow(tab)
  local name = type(tab.GetName) == "function" and tab:GetName() or nil
  local glow = tab.glow or tab.Glow or (name and _G[name .. "Glow"])
  return type(glow) == "table" and type(glow.SetVertexColor) == "function" and glow or nil
end

-- A tab a control high, its label centred in it: the game's tab is 32 tall with the label anchored
-- low in its art, which is faded, not resized.
local function sizeTab(tab)
  if type(tab.SetHeight) == "function" then tab:SetHeight(T.CONTROL_H) end
  local text = tab.Text
  if type(text) ~= "table" or type(text.SetPoint) ~= "function" then return end
  text:ClearAllPoints()
  text:SetPoint("CENTER")
end

-- Whether a chat tab has the skin already (ns.FrameState), so the game colouring it again needs
-- only a repaint.
local vgChatTab = ns.FrameState("vgChatTab")

-- A tab's label in the theme's label role: the game's tab template draws it in GameFontNormalSmall at
-- 10, which ignores the theme font and Text size. The colour stays T.Tab's.
local function fontTab(tab)
  local text = tab.Text
  if type(text) == "table" and type(text.SetFont) == "function" then T.Text(text, "label", false) end
end

-- A tab's alert glow in the accent colour. The game paints it in the tab's own colour again with every
-- FCFTab_UpdateColors, so this runs after each of those too.
local function tintGlow(tab)
  local glow = tabGlow(tab)
  if glow then T.Tint(glow, "accent") end
end

-- A tab as the theme's flat tab (raised with a lit top edge when selected, just its label on the bar
-- otherwise, a faint hover, rounded) with its own art gone and its alert glow in the accent colour;
-- the game's flash animation still drives the glow's alpha.
local function skinTab(tab)
  T.Tab(tab, { flat = true })
  T.SetRound(tab, true)
  T.FadeRegions(tab, { [tab.Text or false] = true, [tabGlow(tab) or false] = true })
  tintGlow(tab)
  fontTab(tab)
  sizeTab(tab)
  vgChatTab[tab] = true
end

-- A tab after the game colours it (FCFTab_UpdateColors(tab, selected): the dock's layout, a tab
-- click, a new window): its label is gold again, so the theme's tab is painted again, selected as
-- the game says, which puts the label back in the theme's colours; a tab Vanguard hasn't dressed
-- yet gets the skin; the alert glow the game recoloured goes back to the accent.
local function restyleTab(tab, selected)
  if type(tab) ~= "table" then return end
  T.SetChecked(tab, selected)
  if vgChatTab[tab] then T.Tab(tab) else skinTab(tab) end
  tintGlow(tab)
end

-- Notes whether a window's tab is the selected one before it is skinned, as the game colours it: a
-- floating window's always, a docked one's while it is the dock's selected window (where this client
-- can say; the game's next colouring says it anyway).
local function seedSelected(tab, frame)
  local dock = _G.GENERAL_CHAT_DOCK
  if type(FCFDock_GetSelectedWindow) ~= "function" or type(dock) ~= "table" then return end
  T.SetChecked(tab, not frame.isDocked or FCFDock_GetSelectedWindow(dock) == frame)
end

-- Each edit box's rail (box -> texture) and its focus fade (box -> { from, to, start, seconds }),
-- kept off the game's frames (ns.FrameState).
local vgRail, vgBoxFade = ns.FrameState("vgRail"), ns.FrameState("vgBoxFade")

-- How often a focus fade steps (seconds): once a frame at 60 Hz; the time gone is read from the clock.
CH.FADE_STEP = 1 / 60

-- The edit box under the panel: a gap below it, as tall as the tab bar, the panel's full width.
local function placeEditBox(box, outline)
  box:ClearAllPoints()
  box:SetPoint("TOPLEFT", outline, "BOTTOMLEFT", 0, -T.SPACE.tight)
  box:SetPoint("TOPRIGHT", outline, "BOTTOMRIGHT", 0, -T.SPACE.tight)
  box:SetHeight(CH.BAR)
end

-- The channel colour for an edit box's rail: the colour the game gave its header (ChatTypeInfo's for
-- the chat type, which the game looks up in UpdateHeader, numbered channels included), else
-- ChatTypeInfo's for the box's chat type, else the accent.
local function railColor(box)
  local header = _G[(box:GetName() or "") .. "Header"]
  if type(header) == "table" and type(header.GetTextColor) == "function" then return header:GetTextColor() end
  local info = type(ChatTypeInfo) == "table" and ChatTypeInfo[box:GetAttribute("chatType")] or nil
  if type(info) == "table" and ns.PlainNumber(info.r) then return info.r, info.g, info.b end
  return T.Accent()
end

-- Tints an edit box's rail in its channel's colour (after the game's UpdateHeader recolours the header).
local function tintRail(box)
  local rail = vgRail[box]
  if rail then rail:SetVertexColor(railColor(box)) end
end

-- Sizes an edit box's rail (T.RailWidth) down its left edge, a control's radius (T.ControlRadius) short of each end
-- so it stays inside the box's rounded corners (again after a scale change).
local function placeRail(rail, box)
  local r = T.ControlRadius(box)
  rail:ClearAllPoints()
  rail:SetPoint("TOPLEFT", 0, -r)
  rail:SetPoint("BOTTOMLEFT", 0, r)
  rail:SetWidth(T.RailWidth(box))
end

-- One step of an edit box's focus fade: its alpha toward the target by the share of the time gone; at
-- the end the job stops.
local function stepBoxFade(box)
  local f = vgBoxFade[box]
  local p = f.seconds > 0 and math.min(1, (GetTime() - f.start) / f.seconds) or 1
  box:SetAlpha(f.from + (f.to - f.from) * p)
  if p >= 1 then ns.Every(box, nil) end
end

-- Fades an edit box's alpha from `from` to `to` over `seconds` (a straight run, at most T.COMBAT_FADE
-- in a fight), stepped by the shared ticker (ns.Every; the client lets no addon animate its frames);
-- at once under Reduce motion.
local function fadeBox(box, from, to, seconds)
  if T.Settings().reduceMotion then return box:SetAlpha(to) end
  vgBoxFade[box] = { from = from, to = to, start = GetTime(), seconds = T.FadeTime(seconds) }
  ns.Every(box, CH.FADE_STEP, stepBoxFade, nil, true)
end

-- Follows the typing into and out of an edit box: it comes to full as it gains the focus and drops
-- back to the game's rest alpha as it loses it (the game sets each at once first; the fade runs from
-- the other end). Its rail follows the game's header colouring.
local function watchEditBox(box)
  box:HookScript("OnEditFocusGained", ns.Guard("chat edit focus", function(b) fadeBox(b, T.CHAT_EDIT.rest, 1, T.CHAT_EDIT.focusIn) end))
  box:HookScript("OnEditFocusLost", ns.Guard("chat edit blur", function(b) fadeBox(b, 1, T.CHAT_EDIT.rest, T.CHAT_EDIT.focusOut) end))
  if type(hooksecurefunc) == "function" and type(box.UpdateHeader) == "function" then hooksecurefunc(box, "UpdateHeader", ns.Guard("hook chat header", tintRail)) end
end

-- An edit box's rail (made once, with the hooks that keep it coloured and fade the box): a texture
-- down the box's left edge over the panel's edge, in the channel colour.
local function editRail(box)
  if vgRail[box] then return vgRail[box] end
  local rail = T.Snap(box:CreateTexture(nil, "ARTWORK"), "fill")
  rail:SetTexture(T.WHITE)
  vgRail[box] = rail
  watchEditBox(box)
  return rail
end

-- Puts the game's channel header ("Say:") and its suffix (the channel's name) in the chat text role, so they
-- match the typed text; colour is left alone, as the game sets it for the channel.
local function fontHeaders(box)
  for _, suffix in ipairs({ "Header", "HeaderSuffix" }) do
    local fs = _G[(box:GetName() or "") .. suffix]
    if type(fs) == "table" and type(fs.SetFont) == "function" then T.Text(fs, "chat", false) end
  end
end

-- The edit box as part of the frame: a themed, rounded input under the panel in the chat text role, with the HUD's
-- black edge (it stands over the world a gap under the panel; the accent edge while typing), with a channel-coloured
-- rail down its left edge; the game's header ("Say:") keeps its colour.
local function skinEditBox(box, outline)
  T.EditBox(box)
  T.SetRound(box, true)
  T.SetOuter(box, true)
  T.Text(box, "chat")
  fontHeaders(box)
  placeEditBox(box, outline)
  placeRail(editRail(box), box)
  tintRail(box)
end

-- Puts every skinned edit box back under its window's panel (the game anchors it to the window's
-- art again when it lays the dock out) and sizes its rail to its pixels again (after a scale change).
function CH.PlaceEditBoxes()
  for _, name in ipairs(windowNames()) do
    local box, parts = _G[name .. "EditBox"], CH.frames and CH.frames[_G[name] or false]
    if type(box) == "table" and parts and vgRail[box] then placeEditBox(box, parts.outline) placeRail(vgRail[box], box) end
  end
end

-- The game's six tab alphas: how faint a tab is until the mouse comes near, by its state. Keep chat
-- tabs visible sets them all to 1; the game's own values are kept to give back.
CH.TAB_ALPHAS = { "CHAT_FRAME_TAB_SELECTED_MOUSEOVER_ALPHA", "CHAT_FRAME_TAB_SELECTED_NOMOUSE_ALPHA", "CHAT_FRAME_TAB_ALERTING_MOUSEOVER_ALPHA",
  "CHAT_FRAME_TAB_ALERTING_NOMOUSE_ALPHA", "CHAT_FRAME_TAB_NORMAL_MOUSEOVER_ALPHA", "CHAT_FRAME_TAB_NORMAL_NOMOUSE_ALPHA" }
local gameAlphas

-- The game's own tab alphas, read once before the first change (nil for one this client lacks).
local function rememberAlphas()
  if gameAlphas then return gameAlphas end
  gameAlphas = {}
  for _, name in ipairs(CH.TAB_ALPHAS) do gameAlphas[name] = _G[name] end
  return gameAlphas
end

-- One of the game's tab alphas floored at T.CHAT_TAB_FLOOR (a value this client lacks stays nil).
local function flooredAlpha(value)
  if type(value) ~= "number" then return value end
  return math.max(value, T.CHAT_TAB_FLOOR)
end

-- The game's tab alphas while the bar hides until hover: a tab shows only with the mouse near (the
-- game's own hover fade brings it, at its own pace) or while it alerts (the game's 1 either way).
CH.HOVER_TAB_ALPHAS = { CHAT_FRAME_TAB_SELECTED_MOUSEOVER_ALPHA = 1, CHAT_FRAME_TAB_SELECTED_NOMOUSE_ALPHA = 0, CHAT_FRAME_TAB_ALERTING_MOUSEOVER_ALPHA = 1,
  CHAT_FRAME_TAB_ALERTING_NOMOUSE_ALPHA = 1, CHAT_FRAME_TAB_NORMAL_MOUSEOVER_ALPHA = 1, CHAT_FRAME_TAB_NORMAL_NOMOUSE_ALPHA = 0 }

-- The value for one of the game's tab alphas: the hover ladder while the bar hides until hover, 1
-- while Keep chat tabs visible is on, else the game's own floored at T.CHAT_TAB_FLOOR.
local function tabAlpha(name, game)
  if CH.settings.barHover then return CH.HOVER_TAB_ALPHAS[name] end
  return CH.settings.tabsVisible and 1 or flooredAlpha(game[name])
end

-- Keeps every chat tab fully visible (Keep chat tabs visible on), or gives the game's fading back
-- floored at T.CHAT_TAB_FLOOR (off; the game's FCFTab_UpdateAlpha and its fades read these six
-- values, so the floor holds through both), or the hover ladder (Hide the tab bar until the mouse
-- is over the chat), and has the game apply the alphas to each window's tab now, where this client can.
function CH.ApplyTabAlpha()
  local game = rememberAlphas()
  for _, name in ipairs(CH.TAB_ALPHAS) do _G[name] = tabAlpha(name, game) end
  if type(FCFTab_UpdateAlpha) ~= "function" then return end
  for _, name in ipairs(windowNames()) do
    local frame = _G[name]
    if frame then FCFTab_UpdateAlpha(frame) end
  end
end

-- How often the hidden-until-hover bar looks for the mouse (seconds).
CH.HOVER_POLL = 0.1

-- Whether the mouse rests on a window's edit box, or the typing is in it (HasFocus, where this client has it).
local function inEditBox(frame)
  local box = _G[(frame:GetName() or "") .. "EditBox"]
  if type(box) ~= "table" then return false end
  if box:IsMouseOver() == true then return true end
  return type(box.HasFocus) == "function" and box:HasFocus() == true
end

-- Whether the game is flashing a tab on a window's bar: its own, or for a docked window any docked
-- window's (the game flashes only a window that isn't shown, a docked one behind the shown tab, and
-- every docked tab rides in the dock on the shown window's bar).
local function alerting(frame)
  if CH.alerting[frame] then return true end
  if not frame.isDocked then return false end
  for other in pairs(CH.alerting) do
    if other.isDocked then return true end
  end
  return false
end

-- Whether a window wants its bar: the mouse is over its chat (the text, the bar's band above it and
-- the columns either side) or on its edit box, the typing is in the box, or the game is flashing a
-- tab on it (the bar stays while a tab alerts).
local function wantsBar(frame)
  if alerting(frame) or inEditBox(frame) then return true end
  return frame:IsMouseOver(CH.BAR + topInset(frame) + T.SPACE.tight, -T.SPACE.tight, -CH.STACK_ROOM, CH.SIDE_COLUMN + T.SPACE.tight) == true
end

-- One look at a window's bar: wanted, it comes in (T.CHAT_BAR_HOVER.showIn) and the idle count
-- starts again; unwanted for hideAfter seconds, it goes (hideOver). Both fades are the theme's, so a
-- fight caps them at T.COMBAT_FADE and Reduce motion makes them instant.
local function pollBar(frame, parts)
  local h = CH.hover[frame] or { idle = 0, shown = true }
  CH.hover[frame] = h
  if wantsBar(frame) then
    h.idle = 0
    if not h.shown then h.shown = true T.FadeIn(parts.bar, T.CHAT_BAR_HOVER.showIn) end
    return
  end
  h.idle = h.idle + CH.HOVER_POLL
  if h.shown and h.idle >= T.CHAT_BAR_HOVER.hideAfter then h.shown = false T.FadeOut(parts.bar, T.CHAT_BAR_HOVER.hideOver) end
end

-- Looks at every window's bar (the shared ticker's job while the switch is on).
local function pollBars()
  for frame, parts in pairs(CH.frames or {}) do pollBar(frame, parts) end
end

-- Remembers which windows' tabs the game is flashing (FCF_StartAlertFlash and FCF_StopAlertFlash).
local function setAlerting(frame, on)
  if type(frame) == "table" then CH.alerting[frame] = on or nil end
end

-- Hide the tab bar until the mouse is over the chat (off by default), at enable and from the Chat
-- page: on, each bar goes after the idle time unless the mouse is there or a tab alerts; off, every
-- bar is back at once. The tabs' alphas follow the switch too (CH.ApplyTabAlpha).
function CH.ApplyBarHover()
  CH.hover, CH.alerting = {}, CH.alerting or {}
  CH.ApplyTabAlpha()
  if CH.settings.barHover then return ns.Every("chat bar hover", CH.HOVER_POLL, pollBars) end
  ns.Every("chat bar hover", nil)
  for _, parts in pairs(CH.frames or {}) do T.StopFade(parts.bar) parts.bar:Show() end
end

-- The window's shown bar tile furthest from the bar's right end, or nil with none shown.
local function endTile(frame)
  local tiles, edge = vgBarTiles[frame] or {}, nil
  for _, slot in ipairs(tileSlots(tiles)) do
    if tiles[slot]:IsShown() then edge = tiles[slot] end
  end
  return edge
end

-- The dock's scroll child (the tabs past its fixed ones ride in it), or nil on a client without one.
local function dockScrollChild(dock)
  local scroll = dock.scrollFrame
  return type(scroll) == "table" and type(scroll.GetScrollChild) == "function" and scroll:GetScrollChild() or nil
end

-- The dock's scroll frame and its child seated so the scrolling tabs (every docked tab past General
-- and the Combat Log, such as a Loot / Trade tab) sit level with the fixed ones. The game hangs the
-- frame from the last fixed tab's middle and a unit under the dock's bottom but keeps the 31 units
-- its own art wanted, so the frame stood 9 units above the 20-unit tabs and its tabs with it. A tab
-- and a unit each side high, both hold one span; the child, a tab high and a unit up, then puts its
-- tabs centred in the bar whether the client holds it by its left edge or by its top.
local function seatScrollChild(dock)
  local child, drop = dockScrollChild(dock), CH.DOCK.drop
  if not child then return end
  dock.scrollFrame:SetHeight(T.CONTROL_H + drop * 2)
  child:SetHeight(T.CONTROL_H)
  child:SetPoint("LEFT", 0, drop)
end

-- The main window's tab dock (the docked windows' tabs) on its bar, after the game anchors it to the
-- window's art (FCFDock_SetPrimary): a tab high, two units inside the bar, its right end before the
-- Find and Copy buttons, so spare tabs go to the overflow menu, not under them. The game hangs its
-- fixed tabs from the dock's bottom and the rest from its scroll frame (seatScrollChild): every tab
-- lands centred in the bar.
function CH.PlaceDock()
  local dock, frame = _G.GENERAL_CHAT_DOCK, _G.ChatFrame1
  if type(dock) ~= "table" or type(frame) ~= "table" or not (CH.frames and CH.frames[frame]) then return end
  local bar, gap = CH.frames[frame].bar, T.SPACE.tight
  local edge = endTile(frame)
  local anchor, side = edge or bar, edge and "LEFT" or "RIGHT"
  dock:ClearAllPoints()
  dock:SetPoint("TOPLEFT", bar, "TOPLEFT", gap / 2, -gap / 2)
  dock:SetPoint("BOTTOMLEFT", bar, "BOTTOMLEFT", gap / 2, gap / 2)
  dock:SetPoint("RIGHT", anchor, side, -gap, 0)
  seatScrollChild(dock)
end

-- The dock's scrolling tabs: the tabs of its docked windows past the fixed ones (General and the
-- Combat Log), in the order the game lays them out.
local function scrollingTabs(dock)
  local tabs, frames = {}, dock.DOCKED_CHAT_FRAMES
  for _, frame in ipairs(type(frames) == "table" and frames or {}) do
    local tab = not frame.isStaticDocked and _G[(frame:GetName() or "") .. "Tab"]
    if type(tab) == "table" then tabs[#tabs + 1] = tab end
  end
  return tabs
end

-- The room the scrolling tabs take side by side, each as wide as its label (a hidden one at its own
-- width), with the game's unit between two.
local function roomNeeded(tabs)
  local total = 0
  for _, tab in ipairs(tabs) do total = total + (labelRoom(tab) or ns.PlainNumber(tab:GetWidth()) or 0) + CH.DOCK.step end
  return total
end

-- The dock's scrolling tabs after the game lays them out (FCFDock_UpdateTabs), each as wide as its
-- label like the fixed tabs (fitTab): the game gives them one set width, 90 at most, which cut
-- "Loot / Trade" to "Loot / Tra...". Only where they all fit its scroll room with no overflow menu,
-- because past that the game's scrolling counts in its own widths.
local function fitDockTabs(dock)
  local scroll, arrow = type(dock) == "table" and dock.scrollFrame, type(dock) == "table" and dock.overflowButton
  if type(scroll) ~= "table" or (type(arrow) == "table" and arrow:IsShown()) then return end
  local tabs = scrollingTabs(dock)
  if roomNeeded(tabs) > (ns.PlainNumber(scroll:GetWidth()) or 0) then return end
  for _, tab in ipairs(tabs) do fitTab(tab) end
end

-- The dock laid out by the game again on the next frame, once for a burst of asks (a chat windows
-- update anchors every window's tab in one go), where this client has the dock's layout function:
-- it puts each docked tab back in the row, sized for its label in the theme's font, and colours
-- it, which restyleTab follows.
local function relayoutDock(dock)
  if type(dock) ~= "table" then dock = _G.GENERAL_CHAT_DOCK end
  if type(dock) ~= "table" or type(FCFDock_UpdateTabs) ~= "function" then return end
  ns.Soon("chat dock", function() FCFDock_UpdateTabs(dock, true) end)
end

-- A window's tab after the game anchors it to the window's art (FCF_SetTabPosition, which a chat
-- windows update does to a docked window too, and the dock, not dirty, would leave it there): a
-- docked window's goes back to the dock; a floating window's sits on its own bar, centred in it,
-- at the x the player dragged it to.
local function placeFloatingTab(frame, x)
  if type(frame) ~= "table" or not (CH.frames and CH.frames[frame]) then return end
  if frame.isDocked then return relayoutDock(frame.dock) end
  local tab = _G[(frame:GetName() or "") .. "Tab"]
  if type(tab) ~= "table" then return end
  local gap = T.SPACE.tight
  tab:ClearAllPoints()
  tab:SetPoint("BOTTOMLEFT", CH.frames[frame].bar, "BOTTOMLEFT", (ns.PlainNumber(x) or 0) + gap / 2, gap / 2)
end

-- The chat frame's shared side buttons drawn as window controls with a theme
-- glyph: the chat menu and Quick Join (when this client has it). Each window's
-- minimize box and scroll-to-bottom arrow are found by name in skinIndex.
CH.GLYPH_BUTTONS = { ChatFrameMenuButton = "NavChat", QuickJoinToastButton = "Social" }

-- The side buttons that keep their own state icon (voice channel, deafen,
-- mute, text to speech), each on the theme's resting tile.
CH.ICON_BUTTONS = { "ChatFrameChannelButton", "ChatFrameToggleVoiceDeafenButton", "ChatFrameToggleVoiceMuteButton", "TextToSpeechButton" }

-- Quick Join's friend and queue counts, drawn over its glyph in the badge role.
CH.BUTTON_COUNTS = { "FriendCount", "QueueCount" }

-- Whether this is a button frame that can carry a tile (a frame with regions of its own).
local function isButton(button)
  return type(button) == "table" and type(button.CreateTexture) == "function" and type(button.GetRegions) == "function"
end

-- The side buttons whose state icon already holds its tint (a button is hooked once, however often it is skinned).
local stateTinted = ns.FrameState("ChatStateTint")

-- A state icon grey and tinted to the theme's text colour, so the state shows by the icon's shape, not the game's gold.
local function tintStateIcon(icon)
  if type(icon) ~= "table" or type(icon.SetDesaturated) ~= "function" then return end
  icon:SetDesaturated(true)
  T.Tint(icon, "text")
end

-- Keeps a state icon tinted as the game swaps its art with the button's state (a new atlas or texture): the game's
-- own call runs first, then the tint goes back on.
local function holdStateTint(icon)
  if type(hooksecurefunc) ~= "function" then return end
  for _, setter in ipairs({ "SetAtlas", "SetTexture" }) do
    if type(icon[setter]) == "function" then hooksecurefunc(icon, setter, ns.Guard("hook chat state icon", tintStateIcon)) end
  end
end

-- A side button that keeps its own state icon, in the theme's text colour: round art faded, the icon on
-- the resting tile. The game's alert flash is faded too; its animation drives
-- the flash's alpha while it plays, so the flash still shows.
local function iconButton(button)
  if not isButton(button) then return end
  T.FadeRegions(button, { [button.Icon or false] = true })
  T.ControlPlate(button)
  tintStateIcon(button.Icon)
  if button.Icon and not stateTinted[button] then
    stateTinted[button] = true
    holdStateTint(button.Icon)
  end
end

-- Quick Join's counts over its glyph: badge text (the game's colour), drawn above the glyph.
local function raiseCounts(button)
  for _, key in ipairs(CH.BUTTON_COUNTS) do
    local count = button[key]
    if type(count) == "table" and type(count.SetDrawLayer) == "function" then
      T.Text(count, "badge", false)
      count:SetDrawLayer("OVERLAY", 7)
    end
  end
end

-- Quick Join's queue art (QueueButton): the game's toast animation raises it to full alpha and
-- leaves it there while a toast is up, so a fade would not hold; it is hidden instead (the game
-- never shows it itself, only swaps its atlas). The alert flash beside it is faded like the others.
local function hideQueueArt(button)
  local art = button.QueueButton
  if type(art) == "table" and type(art.Hide) == "function" then art:Hide() end
end

-- A side button as a window control: round art faded, a theme glyph on the tile.
local function glyphButton(button, icon)
  if not isButton(button) then return end
  T.WindowControl(button, icon)
  hideQueueArt(button)
  raiseCounts(button)
end

-- A one-pixel accentText ring the size of a control's tile, centred on its button and hidden: the
-- theme's own border (a panel with no fill or sheen, its border set to accentText; round whatever the
-- Corners setting, as the tile's art is), the suite's selected-edge mark, for the scroll-to-bottom
-- tile while the game flashes it (new lines below).
local function tileRing(button)
  local ring = CreateFrame("Frame", nil, button)
  ring:SetPoint("CENTER")
  T.PixelSize(ring, T.CONTROL.tile, T.CONTROL.tile, true)
  T.Panel(ring, { noBg = true, noSheen = true, round = true })
  T.SetBorder(ring, "accentText")
  ring:Hide()
  return ring
end

-- Shows the ring while the game's flash on the button plays: hooks on the flash's animation
-- (Flash.FlashAnim, whose IsPlaying the game's own scrollbar fade reads), where this client has it.
local function watchFlash(button, ring)
  local anim = type(button.Flash) == "table" and button.Flash.FlashAnim or nil
  if type(anim) ~= "table" or type(anim.HookScript) ~= "function" then return end
  ring:SetShown(type(anim.IsPlaying) == "function" and anim:IsPlaying() == true)
  anim:HookScript("OnPlay", ns.Guard("chat scroll flash", function() ring:Show() end))
  anim:HookScript("OnStop", ns.Guard("chat scroll flash", function() ring:Hide() end))
  anim:HookScript("OnFinished", ns.Guard("chat scroll flash", function() ring:Hide() end))
end

-- Each scroll-to-bottom button's ring (button -> frame), made once (ns.FrameState).
local vgRing = ns.FrameState("vgRing")

-- The scroll-to-bottom arrow as a glyph control with its flash ring (the game shows the button only
-- when scrolled up, and flashes it while new lines arrive below).
local function scrollButton(button)
  if not isButton(button) then return end
  glyphButton(button, "Down")
  if vgRing[button] then return end
  vgRing[button] = tileRing(button)
  watchFlash(button, vgRing[button])
end

-- A window's own side buttons: the minimize box on its button column and the scroll-to-bottom arrow.
local function skinWindowButtons(frame, name)
  local column = frame.buttonFrame or _G[name .. "ButtonFrame"]
  if type(column) == "table" then glyphButton(column.minimizeButton or _G[name .. "ButtonFrameMinimizeButton"], "Minimize") end
  scrollButton(frame.ScrollToBottomButton)
end

-- The main window's side buttons in stacking order, top to bottom: the chat menu, Quick Join,
-- voice (channel, deafen, mute) and text to speech (the frame the game shows and hides; its
-- button fills it). One the game hides (no voice chat, no text to speech) is skipped, so the ones
-- shown close up.
CH.STACK = { "ChatFrameMenuButton", "QuickJoinToastButton", "ChatFrameChannelButton", "ChatFrameToggleVoiceDeafenButton", "ChatFrameToggleVoiceMuteButton", "TextToSpeechButtonFrame" }

-- Whether a side button is stacked already, so its show and hide are watched once (ns.FrameState).
local vgStacked = ns.FrameState("vgStacked")

-- Puts a side button's tile n steps down the main window's side: a gap and half a tile out from the
-- panel's edge (the left, or the right when the game put the buttons there), the first flush with the bar's top.
local function stackButton(button, bar, right, n)
  local half = T.CONTROL.tile / 2
  button:ClearAllPoints()
  button:SetPoint("CENTER", bar, right and "TOPRIGHT" or "TOPLEFT", (T.SPACE.gap + half) * (right and 1 or -1), -half - n * T.CONTROL.step)
end

-- Watches a side button's show and hide (once), so the stack closes up when one goes or comes back.
local function watchStack(button)
  if vgStacked[button] then return end
  vgStacked[button] = true
  button:HookScript("OnShow", ns.Guard("show chat button", function() CH.StackButtons() end))
  button:HookScript("OnHide", ns.Guard("hide chat button", function() CH.StackButtons() end))
end

-- Stacks the main window's shown side buttons down from its bar's top, a control step apart, on
-- the side the game keeps them (ChatFrame1.buttonSide). Run again whenever one shows or hides,
-- the game re-sides them, or its alert container re-anchors Quick Join and text to speech.
function CH.StackButtons()
  local frame = _G.ChatFrame1
  if type(frame) ~= "table" or not (CH.frames and CH.frames[frame]) then return end
  local bar, right, n = CH.frames[frame].bar, frame.buttonSide == "right", 0
  for _, name in ipairs(CH.STACK) do
    local button = _G[name]
    if isButton(button) then watchStack(button) end
    if isButton(button) and button:IsShown() then stackButton(button, bar, right, n) n = n + 1 end
  end
end

-- The chat frame's shared side buttons on this client: glyph controls and icon buttons, stacked.
function CH.SkinButtons()
  for name, icon in pairs(CH.GLYPH_BUTTONS) do glyphButton(_G[name], icon) end
  for _, name in ipairs(CH.ICON_BUTTONS) do iconButton(_G[name]) end
  CH.StackButtons()
end

-- Skins the chat window called name (and its tab, edit box and side buttons) if this client has it.
local function skinNamed(name, settings)
  local frame = _G[name]
  if not frame then
    return
  end
  skinWindow(frame, settings)
  local tab, box = _G[name .. "Tab"], _G[name .. "EditBox"]
  if tab then seedSelected(tab, frame) skinTab(tab) fitWindowTab(frame, tab) end
  if box then skinEditBox(box, CH.frames[frame].outline) end
  skinWindowButtons(frame, name)
  if type(frame.ScrollBar) == "table" then T.ScrollBar(frame.ScrollBar) end
end

-- Re-fits every floating window's tab to its label, and has the dock lay its tabs out again for
-- the font (after a font change).
function CH.RefitTabs()
  for _, name in ipairs(windowNames()) do
    local frame, tab = _G[name], _G[name .. "Tab"]
    if frame and tab then fitWindowTab(frame, tab) end
  end
  relayoutDock()
end

-- Paints the tabs again so the selected window's tab is the raised one (the theme's tab follows the
-- game's own selection; this catches a selection made while the hooks were not watching).
function CH.UpdateTabs()
  for _, name in ipairs(windowNames()) do
    local tab = _G[name .. "Tab"]
    if tab then T.Tab(tab) end
  end
end

-- The docks whose overflow arrow is dressed (ns.FrameState), so it is done once.
local vgOverflow = ns.FrameState("vgOverflow")

-- The dock's overflow arrow (shown when more tabs are docked than fit the bar) as a window control and
-- its list as a themed tooltip box, once. The arrow keeps its 16 x 16 (the game reads its width for the
-- scroll room) and sits at the dock's right end, level with the tabs.
function CH.SkinOverflow()
  local dock = _G.GENERAL_CHAT_DOCK
  local arrow = type(dock) == "table" and dock.overflowButton
  if type(arrow) ~= "table" or vgOverflow[dock] then return end
  vgOverflow[dock] = true
  T.WindowControl(arrow, "Down")
  arrow:ClearAllPoints()
  arrow:SetPoint("RIGHT", dock, "RIGHT")
  if type(arrow.list) == "table" then T.Menu(arrow.list) end
end

-- The rows of the overflow list in the theme's label font after the game fills the list (its buttons
-- are the game's, in GameFontNormalSmallLeft); a row's colour stays the game's.
local function fontOverflowRows(list)
  local rows = type(list) == "table" and list.buttons
  if type(rows) ~= "table" then return end
  for _, row in ipairs(rows) do
    local text = type(row.GetFontString) == "function" and row:GetFontString()
    if type(text) == "table" then T.Text(text, "label", false) end
  end
end

-- Skins every chat window this client has, and the chat frame's side buttons, and has the dock lay
-- its tabs out again for the theme's font.
function CH.SkinAll()
  for _, name in ipairs(windowNames()) do
    skinNamed(name, CH.settings)
  end
  CH.SkinButtons()
  CH.SkinOverflow()
  CH.UpdateTabs()
  CH.PlaceDock()
  relayoutDock()
end

-- Re-fonts every chat window (after a text size or font change) and sets its line fade again (after
-- Reduce motion), re-colors the tabs, and sets every panel's fill to the strength setting and its
-- scrim to the panel colour, its rule and edit box rail to their pixels again (after a scale change),
-- and its edit box back under the panel.
function CH.Refresh()
  for _, name in ipairs(windowNames()) do
    local frame = _G[name]
    if frame then CH.FontWindow(frame) fadeWindow(frame) end
    local parts = frame and CH.frames and CH.frames[frame]
    if parts then T.TintFill(parts.fill, "panel", CH.Strength(CH.settings)) placeRule(parts.rule, parts.bar) tintScrim(parts.scrim) end
  end
  CH.PlaceEditBoxes()
  CH.RefitTabs()
  CH.UpdateTabs()
end

-- The Chat background strength changed: the chat panels take it (CH.Refresh), and so does every panel of the HUD
-- surface beside them (the bar backing, the meter, the bags and menu bar: T.SurfaceAlpha).
function CH.ApplyStrength()
  CH.Refresh()
  T.Repaint()
end

-- Lays every window's rule and edit box rail at their pixels again, after a scale change a window's own Scale made
-- (T.OnScale; CH.Refresh does it after a theme change, but a mover Scale does not run it).
function CH.Repixel()
  for _, name in ipairs(windowNames()) do
    local parts = CH.frames and CH.frames[_G[name] or false]
    if parts then placeRule(parts.rule, parts.bar) end
  end
  CH.PlaceEditBoxes()
end

-- Keeps the main chat window where its mover put it: the game's Edit Mode
-- re-anchors it whenever a layout is applied. The offsets are in UIParent's units, so a scaled
-- window divides them by its scale, as the mover does.
local function pinChat(frame)
  ns.Pin(frame, function(f)
    local point, relPoint, x, y = ns.MoverPoint("chat")
    local scale = f:GetScale() or 1
    f:ClearAllPoints()
    ns.SetPointRaw(f, point, UIParent, relPoint, x / scale, y / scale)
  end)
end

-- Makes the main chat window a mover (default: its layout spot, bottom-left)
-- when that's switched on, and keeps it there. Done once per login.
function CH.Place()
  local frame = _G.ChatFrame1
  if not CH.settings.place or type(frame) ~= "table" then return end
  local m = ns.Mover(frame, "chat", L["Chat"], { "BOTTOMLEFT", "BOTTOMLEFT", CH.SPOT[1], CH.SPOT[2] })
  m.insets = CH.ClampInsets(frame)
  pinChat(frame)
end

-- The Chat window size choices: the default size times 1, 1.5 or 2.
CH.WINDOW_SCALES = { { 1, L["Default"] }, { 1.5, L["Larger"] }, { 2, L["Largest"] } }

-- Sets the main chat window to the default size times the Chat window size choice, keeps that size for this
-- character (CH.KeepSize) and places it again (the keep's wall may no longer leave it room in its own spot).
function CH.ApplySize()
  local frame = _G.ChatFrame1
  if type(frame) ~= "table" then return end
  local w, h = CH.DefaultSize()
  local scale = tonumber(CH.settings.windowScale) or 1
  frame:SetSize(w * scale, h * scale)
  CH.KeepSize(w * scale, h * scale)
  ns.PlaceMover("chat")
end

-- The first sizes earlier versions gave the window (0.6's 420 x 140, 0.7.0's 500 x 154 and 420 x 154,
-- and the small size before the typing box was lifted onto the screen, 372 x 144).
CH.OLD_SIZES = { { 420, 140 }, { 500, 154 }, { 420, 154 }, { 372, 144 } }

-- A profile 0.7.0 saved carries its grown flag (the window had grown to that version's first
-- size); shortened takes its place, so a window still at an earlier first size is set to the new one once.
ns.Migrate("Chat", function(saved) saved.grown = nil end)

-- This character's own window flags (VanguardCharDB.chatSize: sized once, shortened once), made on
-- first use: the game keeps each character's chat size, so one character's first size must not
-- stop another's. A character that played before the flags moved here takes the profile's (they
-- sized the window then); a new character starts with none.
local function sizeFlags()
  if type(VanguardCharDB.chatSize) ~= "table" then
    local before = ns.NewCharacter() and {} or CH.settings
    VanguardCharDB.chatSize = { sized = before.sized == true, shortened = before.shortened == true }
  end
  return VanguardCharDB.chatSize
end

-- Whether the window still has a first size that an earlier version gave it.
local function isOldDefault(frame)
  local w, h = ns.PlainNumber(frame:GetWidth()), ns.PlainNumber(frame:GetHeight())
  for _, size in ipairs(CH.OLD_SIZES) do
    if w == size[1] and h == size[2] then return true end
  end
  return false
end

-- Keeps the size Vanguard gave the main window (the first size, the Chat window size choice or the General sliders)
-- for this character, to put back after the game's Edit Mode applies its layout's size (CH.RestoreSize). Nothing
-- while the module is off (its flags read the profile).
function CH.KeepSize(width, height)
  if not CH.settings then return end
  local flags = sizeFlags()
  flags.width, flags.height = ns.PlainNumber(width), ns.PlainNumber(height)
end

-- The main window's kept size (width, height), or nil when none is kept (or the save holds something else).
local function keptSize()
  local flags = sizeFlags()
  if type(flags.width) == "number" and type(flags.height) == "number" then return flags.width, flags.height end
end

-- Puts the main window back to its kept size: the game's Edit Mode sets it to the layout's size at every UI load
-- and layout change (and Vanguard writes no Edit Mode setting). Left alone while Edit Mode is open (the player
-- sizes it there) or when the window is not Vanguard's to place.
function CH.RestoreSize()
  local frame, w, h = _G.ChatFrame1, keptSize()
  if not CH.settings.place or ns.PinsPaused() or not w or type(frame) ~= "table" then return end
  if ns.PlainNumber(frame:GetWidth()) ~= w or ns.PlainNumber(frame:GetHeight()) ~= h then frame:SetSize(w, h) end
end

-- Sizes the main chat window when entering the world (after the game's layout has been applied): the first time for
-- each character, once for a window still at an earlier version's first size, and once for a character with no
-- size kept yet (one that played before sizes were kept: Edit Mode had put the layout's size back); after a login
-- or a reload, the kept size goes back (Edit Mode may have applied its layout before Vanguard watched it).
function CH.Size(_, isInitialLogin, isReloadingUi)
  local frame = _G.ChatFrame1
  if not CH.settings.place or type(frame) ~= "table" then return end
  local flags = sizeFlags()
  local first, old = not flags.sized, not flags.shortened and isOldDefault(frame)
  flags.sized, flags.shortened = true, true
  if first or old or not keptSize() then return CH.ApplySize() end
  if isInitialLogin == true or isReloadingUi == true then CH.RestoreSize() end
end

-- Hooks a client function by name, when this client has it.
local function after(name, fn)
  if type(hooksecurefunc) == "function" and type(_G[name]) == "function" then hooksecurefunc(name, ns.Guard("hook " .. tostring(name), fn)) end
end

-- The size the player gives the main window in Edit Mode, kept only once Edit Mode saves it: the corner grip and the
-- dialog's Width and Height both reach EditModeManagerFrame:OnSystemSettingChange (Blizzard_EditMode/Shared/
-- EditModeManager.lua:400, called by EditModeSystemTemplates.lua EditMode_OnResized and EditModeDialogs.lua), never
-- UpdateSystem (not UpdateSystemSettingWidth/Height either: every layout apply calls those). Every save ends in
-- SaveLayouts (EditModeManager.lua:1655-1660: Save, a rename or delete, a new layout), and Revert Changes and every
-- exit in RevertAllChanges (:1670-1674, from ExitEditMode :116-119); a new layout (MakeNewLayout, :1567-1588) reverts,
-- then saves the copy of the layout being edited it was given. A size thrown away is not kept, but the window shows
-- the layout's size until the next layout apply or reload, as it did before sizes from Edit Mode were kept.
local watchEditMode
do
  -- The size set in Edit Mode and not saved yet ({ width, height }), and the one the last revert threw away.
  local pending, reverted

  -- Notes the size Edit Mode just gave the main window (only a window Vanguard places), and only when both numbers
  -- are plain: while its geometry is secret nothing is noted, so a save or a new layout keeps the size from before.
  local function noteSize(_, systemFrame)
    if systemFrame ~= _G.ChatFrame1 or not CH.settings.place then return end
    local width, height = ns.PlainNumber(systemFrame:GetWidth()), ns.PlainNumber(systemFrame:GetHeight())
    pending = width and height and { width, height } or nil
  end

  -- Edit Mode saved its layouts: the noted size is kept while the window still has it (a switch to another layout
  -- without saving has put that layout's size on it).
  local function keepSaved()
    local frame, size = _G.ChatFrame1, pending
    pending = nil
    if not size or ns.PlainNumber(frame:GetWidth()) ~= size[1] or ns.PlainNumber(frame:GetHeight()) ~= size[2] then return end
    CH.KeepSize(size[1], size[2])
  end

  -- Edit Mode threw its changes away: the noted size goes, remembered for a new layout made from them.
  local function dropReverted()
    reverted, pending = pending, nil
  end

  -- A new layout made from the layout being edited (not an imported one) saves the size its revert threw away.
  local function keepNewLayout(_, _, _, _, isLayoutImported)
    local size = reverted
    reverted = nil
    if size and isLayoutImported ~= true then CH.KeepSize(size[1], size[2]) end
  end

  -- The Edit Mode manager's methods watched for the main window's size, with their post-hooks.
  local MANAGER_HOOKS = { OnSystemSettingChange = noteSize, SaveLayouts = keepSaved, RevertAllChanges = dropReverted, MakeNewLayout = keepNewLayout }

  -- True when the manager has every method watched: a client missing one keeps no Edit Mode size at all.
  local function watchable(manager)
    if type(manager) ~= "table" then return false end
    for name in pairs(MANAGER_HOOKS) do
      if type(manager[name]) ~= "function" then return false end
    end
    return true
  end

  -- Puts the main window's kept size back each time the game's Edit Mode applies a layout to it: ChatFrame1 is an
  -- Edit Mode system, and EditModeChatFrameSystemMixin:UpdateSystem sets its size from the layout after placing it
  -- (EditModeSystemTemplates.lua), so a post-hook sees the layout's size set; a size saved in Edit Mode is kept.
  function watchEditMode()
    local frame, manager = _G.ChatFrame1, _G.EditModeManagerFrame
    if type(hooksecurefunc) ~= "function" or type(frame) ~= "table" or type(frame.UpdateSystem) ~= "function" then return end
    hooksecurefunc(frame, "UpdateSystem", ns.Guard("hook chat edit mode", CH.RestoreSize))
    if not watchable(manager) then return end
    for name, fn in pairs(MANAGER_HOOKS) do hooksecurefunc(manager, name, ns.Guard("hook chat edit mode " .. name, fn)) end
  end
end

-- Re-stacks the side buttons after the game's chat alert container re-anchors Quick Join and text
-- to speech (ChatAlertFrame:UpdateAnchors), when this client has it.
local function watchAlerts()
  local alerts = _G.ChatAlertFrame
  if type(hooksecurefunc) ~= "function" or type(alerts) ~= "table" or type(alerts.UpdateAnchors) ~= "function" then return end
  hooksecurefunc(alerts, "UpdateAnchors", ns.Guard("hook chat alerts", CH.StackButtons))
end

-- The game's own chat size menu re-fonts a window: put ours back (unless chat follows the game).
local function onGameSize()
  if chosenSize() then CH.Refresh() end
end

-- Follows the game's tab alert flash (FCF_StartAlertFlash and FCF_StopAlertFlash), which keeps a
-- hidden-until-hover bar while a tab alerts.
local function hookAlertFlash()
  after("FCF_StartAlertFlash", function(frame) setAlerting(frame, true) end)
  after("FCF_StopAlertFlash", function(frame) setAlerting(frame, false) end)
end

-- The game's tab colouring, followed (coloured), and its dock layout calls, followed only when they laid the dock out
-- (afterDockLayout): coloured must be the hook on FCFTab_UpdateColors for afterDockLayout to see a layout.
local coloured, afterDockLayout
do
  -- Whether the game has coloured a tab since its last dock layout call: a layout that runs colours every docked
  -- tab (FCFDock_UpdateTabs calls FCFTab_UpdateColors for each), and one with nothing to do returns before that. A
  -- colouring outside a layout (a tab's alert) makes the next call followed once, which is harmless.
  local dockColoured = false

  -- A tab coloured by the game: noted for the dock layout, and restyled.
  function coloured(tab, selected)
    dockColoured = true
    restyleTab(tab, selected)
  end

  -- After the game's dock layout call: the edit boxes and the scrolling tabs put right, only when it laid the dock out
  -- (forced, or it coloured the tabs; every call on a client without the colouring call). After the main window is
  -- resized the game asks again every frame until its scroll succeeds (FCFDock_OnUpdate), which can last the whole
  -- session, and those asks lay nothing out: following each one made garbage every frame.
  function afterDockLayout(dock, forced)
    local laid = forced or dockColoured or type(FCFTab_UpdateColors) ~= "function"
    dockColoured = false
    if not laid then return end
    CH.PlaceEditBoxes()
    fitDockTabs(dock)
  end
end

-- The dock's scrolling tabs fitted again when its scroll room changes size: its layout may run while a resize is
-- still settling (its retries are not followed, above), so the room it was fitted to can be stale.
local function refitOnResize()
  local dock = _G.GENERAL_CHAT_DOCK
  local scroll = type(dock) == "table" and dock.scrollFrame
  if type(scroll) ~= "table" or type(scroll.HookScript) ~= "function" then return end
  scroll:HookScript("OnSizeChanged", ns.Guard("chat dock size", function() fitDockTabs(dock) end))
end

-- Follows the game's anchoring of the dock, the edit boxes (its dock layout), a tab, the side
-- buttons and a window's background (the Combat Log's band), and its colouring of a tab: each is
-- put right after it.
local function hookLayout()
  after("FloatingChatFrame_UpdateBackgroundAnchors", placeFootprint)
  after("FCFDock_SetPrimary", CH.PlaceDock)
  after("FCFDock_SelectWindow", carryTiles)
  after("FCFDockOverflowList_Update", fontOverflowRows)
  after("FCFDock_UpdateTabs", afterDockLayout)
  after("FCFTab_UpdateColors", coloured)
  refitOnResize()
  after("FCF_SetTabPosition", placeFloatingTab)
  after("FCF_SetButtonSide", CH.StackButtons)
end

-- A temporary window (a whisper or a pop-out) dressed as it opens, and the bar tiles carried onto the
-- shown window: the game selects a new one before it returns, while it is not dressed yet.
local function skinTemporary()
  CH.SkinAll()
  carryToShown()
end

-- Follows the game's chat code: new windows are skinned, a tab click repaints the tabs, its size menu
-- re-fonts, its layout is put right (hookLayout), its alert flashes are watched for the
-- hidden-until-hover bar, and Edit Mode's sizing of the main window is undone (watchEditMode).
local function hookGame()
  after("FCF_OpenTemporaryWindow", skinTemporary)
  after("FCF_OpenNewWindow", CH.SkinAll)
  after("FCF_Tab_OnClick", CH.UpdateTabs)
  after("FCF_SetChatWindowFontSize", onGameSize)
  hookLayout()
  hookAlertFlash()
  watchAlerts()
  watchEditMode()
end

-- Registers once (Chat is reload-only, so Enable runs once a session): a theme change re-fonts and re-tints every
-- window, a scale change lays their pixel lines again.
local function followTheme()
  T.OnChanged(CH.Refresh)
  T.OnScale(CH.Repixel)
end

-- Module entry point (Core/Modules.lua). Chat frames aren't protected, so
-- this runs at once; temporary windows (whispers) are skinned as they open.
function CH.Enable(settings)
  CH.settings = settings
  CH.frames = {}
  CH.SkinAll()
  CH.ApplyBarHover()
  followTheme()
  CH.Place()
  ns.On("PLAYER_ENTERING_WORLD", CH.Size)
  ns.On("PLAYER_REGEN_DISABLED", CH.ApplyFades)
  ns.On("PLAYER_REGEN_ENABLED", CH.ApplyFades)
  hookGame()
end
