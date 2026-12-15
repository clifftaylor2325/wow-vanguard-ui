-- Waypoints: /way (and /vg way) puts a waypoint on the map and the game's own
-- navigation arrow points at it, the way guides and map sites write them:
--   /way 45.2 61.8                  on the map you're on
--   /way Elwynn Forest 42 65 Inn    a zone by name (any case, or a unique start of it), and a title
--   /way #1429 42 65                a map by its id
--   /way clear                      removes it
-- /way is Vanguard's only while no other addon (a waypoint addon, say) has it; /vg way
-- always works. While the world map is open, a line along its bottom shows
-- your coordinates and the cursor's. The floating pin and distance the game
-- draws over the world for a waypoint or a supertracked quest (SuperTrackedFrame)
-- take Vanguard's pin in the accent and the theme font; a party member's portrait
-- and the corpse's tombstone stay the game's.
--
-- Ctrl-click on the world map puts a waypoint down (the game's own); the game leaves its arrow off for it,
-- so with "Arrow to a Ctrl-clicked waypoint" on (the default) Vanguard turns the arrow on whenever a waypoint
-- appears. The last eight waypoints are kept (account-wide in this profile): the Game map options list them
-- as buttons, /way recent lists them and /way recent <n> goes back to one. A Clear waypoint button sits on
-- the world map's bottom edge while there is a waypoint, and in the options. The arrow is the game's floating
-- pin, so there is no second arrow; the quest arrow (Modules/QuestArrow.lua) stays for quests.
--
-- Written for WoW Forever: C_Map's user waypoint, UiMapPoint and
-- C_SuperTrack's arrow are in its UI source (1.60.1). Coordinates are map
-- percent, as the game's map shows them.

local ADDON, ns = ...
local L = ns.L

local T = ns.Theme

local WP = ns.Module("Waypoints", { defaults = { slash = true, mapCoords = true, pin = true, follow = true } })

-- Seconds between updates of the world map's coordinates line.
WP.MAP_INTERVAL = 0.1

-- Room the game's quest panel toggle takes in the world map's bottom right corner (Blizzard_WorldMap.lua:
-- SidePanelToggle, 32 wide, at BOTTOMRIGHT -2), left clear by the Clear waypoint button.
WP.MAP_TOGGLE_ROOM = 34

-- Parsing a /way line -------------------------------------------------------------------------

-- The words of a /way line, commas read as spaces ("45.2, 61.8" and "45,61" both work).
local function words(text)
  local out = {}
  for w in (text or ""):gsub(",", " "):gmatch("%S+") do out[#out + 1] = w end
  return out
end

-- A map percent (0 to 100) from a word, or nil.
local function percent(word)
  local n = tonumber(word)
  return n and n >= 0 and n <= 100 and n or nil
end

-- Where the coordinates start among the words: the first two in a row that
-- are percents; nil when there aren't two.
local function coordsAt(list)
  for i = 1, #list - 1 do
    if percent(list[i]) and percent(list[i + 1]) then return i end
  end
end

-- The words of a /way line, with decimal commas read as points when both coordinates have one
-- ("45,2 61,8"; only the first two, so a title keeps its own); otherwise every comma is a space
-- ("45,61", "45.2, 61.8" and "45,61 70", where 70 is the title).
local function wordsOf(text)
  text = text or ""
  if text:find("%d,%d+,?%s+%d+,%d") then return words((text:gsub("(%d),(%d)", "%1.%2", 2))) end
  return words(text)
end

-- The map the player is on, or nil.
local function playerMap()
  return C_Map.GetBestMapForUnit and C_Map.GetBestMapForUnit("player")
end

-- The top map above mapID (the world it's in), following parents.
local function rootOf(mapID)
  local info = C_Map.GetMapInfo(mapID)
  while info and info.parentMapID and info.parentMapID > 0 do
    mapID = info.parentMapID
    info = C_Map.GetMapInfo(mapID)
  end
  return mapID
end

-- A map's name in lower case, or nil when the client gives it none (or hides it).
local function lowerName(info)
  local name = info.name
  if ns.IsSecret(name) or type(name) ~= "string" then return nil end
  return ns.Lower(name)
end

-- The map called name in the player's world: the exact name (any case), else
-- the one map whose name starts with it; nil when none or several do.
local function mapNamed(name)
  local here, want, found = playerMap(), ns.Lower(name), nil
  if not here then return nil end
  for _, info in ipairs(C_Map.GetMapChildrenInfo(rootOf(here), nil, true) or {}) do
    local n = lowerName(info)
    if n == want then return info.mapID end
    if n and n:sub(1, #want) == want then found = found == nil and info.mapID or false end
  end
  return found or nil
end

-- The map a /way line names: "#<id>", a zone name, or (nothing) the player's map.
local function mapFor(zone)
  if zone == "" then return playerMap() end
  local id = zone:match("^#(%d+)$")
  return id and tonumber(id) or mapNamed(zone)
end

-- A /way line as mapID, x and y (0 to 1) and title; nil and what chat says when it can't be read.
function WP.Parse(text)
  local list = wordsOf(text)
  local at = coordsAt(list)
  if not at then return nil, L["Can't set that waypoint: give the coordinates as x y, e.g. /way 45.2 61.8."] end
  local zone = table.concat(list, " ", 1, at - 1)
  local mapID = mapFor(zone)
  if zone == "" and not mapID then return nil, L["Can't set that waypoint: the game won't say which map you're on here."] end
  if not mapID then return nil, ns.Format(L["Can't set that waypoint: no zone called {zone}."], { zone = zone }) end
  return mapID, percent(list[at]) / 100, percent(list[at + 1]) / 100, table.concat(list, " ", at + 2)
end

-- Setting it --------------------------------------------------------------------------------

-- A map's name, or "map <id>".
local function mapName(mapID)
  local info = C_Map.GetMapInfo and C_Map.GetMapInfo(mapID)
  return info and info.name or ns.Format(L["map {id}"], { id = mapID })
end

-- Puts the waypoint on mapID at x, y (0 to 1) and points the game's arrow at it; false when that map can't hold one.
function WP.Set(mapID, x, y)
  if not (C_Map.CanSetUserWaypointOnMap and C_Map.CanSetUserWaypointOnMap(mapID)) then return false end
  C_Map.SetUserWaypoint(UiMapPoint.CreateFromCoordinates(mapID, x, y))
  if C_SuperTrack and C_SuperTrack.SetSuperTrackedUserWaypoint then C_SuperTrack.SetSuperTrackedUserWaypoint(true) end
  return true
end

-- How many recent waypoints are kept.
WP.RECENT = 8

-- Remembering waypoints ------------------------------------------------------------------------

-- A waypoint's position as x and y: the game's vector answers GetXY; a position another addon set the waypoint from
-- may be a plain table with x and y fields and no methods (OpenMap's map pin, 1.0 smoke 18.4b).
local function positionXY(position)
  if type(position.GetXY) == "function" then return position:GetXY() end
  return position.x, position.y
end

-- The game's waypoint as mapID, x and y (0 to 1); nil when there is none or the client won't say.
function WP.Current()
  if not (C_Map.HasUserWaypoint and C_Map.HasUserWaypoint() and C_Map.GetUserWaypoint) then return nil end
  local point = C_Map.GetUserWaypoint()
  if type(point) ~= "table" or type(point.position) ~= "table" then return nil end
  local x, y = positionXY(point.position)
  local mapID = ns.PlainNumber(point.uiMapID)
  x, y = ns.PlainNumber(x), ns.PlainNumber(y)
  if mapID and x and y then return mapID, x, y end
end

-- Whether a remembered spot is this one (to a thousandth of the map).
local function sameSpot(w, mapID, x, y)
  return w.map == mapID and math.abs(w.x - x) < 0.001 and math.abs(w.y - y) < 0.001
end

-- A saved list's usable entries, as a new list: a table with a map and plain coordinates (a profile from an
-- older version or an import may hold anything), so one damaged entry cannot stop the list.
local function soundSpots(list)
  local out = {}
  for _, w in ipairs(type(list) == "table" and list or {}) do
    if type(w) == "table" and type(w.map) == "number" and type(w.x) == "number" and type(w.y) == "number" then out[#out + 1] = w end
  end
  return out
end

-- Puts a waypoint first among the recent ones, with its title if it has one (the same spot moves up instead of
-- repeating, keeping the newest title it had when the new one has none), keeping WP.RECENT.
function WP.Remember(mapID, x, y, title)
  local list = soundSpots(WP.settings.recent)
  WP.settings.recent = list
  for i = 1, #list do
    if sameSpot(list[i], mapID, x, y) then title = title or list[i].title end
  end
  for i = #list, 1, -1 do
    if sameSpot(list[i], mapID, x, y) then table.remove(list, i) end
  end
  table.insert(list, 1, { map = mapID, x = x, y = y, title = title })
  while #list > WP.RECENT do table.remove(list) end
end

-- The title /way gave the waypoint at this spot, taken once (the game's event carries no title); nil otherwise. A
-- pending title for another spot is kept, for an event that comes late.
local function pendingTitle(mapID, x, y)
  local pending = WP.pending
  if not (pending and sameSpot(pending, mapID, x, y)) then return nil end
  WP.pending = nil
  return pending.title
end

-- Points the arrow at the waypoint, with the switch on and a waypoint still there.
local function followNow()
  if not (WP.settings.follow and WP.Current()) then return end
  if C_SuperTrack and C_SuperTrack.SetSuperTrackedUserWaypoint then C_SuperTrack.SetSuperTrackedUserWaypoint(true) end
end

-- The game's waypoint changed (a Ctrl-click on the map, /way): remember it and, with the switch on, point the arrow
-- at it a frame later: a Ctrl-click switches the arrow off on the line after it sets the waypoint
-- (WaypointLocationDataProviderMixin:HandleClick), and the event may come in between, so the arrow goes on last.
function WP.OnWaypoint()
  local mapID, x, y = WP.Current()
  if not mapID then return end
  WP.Remember(mapID, x, y, pendingTitle(mapID, x, y))
  ns.OutOfCombat(function() ns.Options.RebuildPage("map") end, "map waypoints")
  ns.Soon("waypoint follow", followNow)
end

-- "Elwynn Forest 45.2, 61.8" for a remembered waypoint ("Inn · Elwynn Forest 45.2, 61.8" with a title).
function WP.Describe(w)
  local spot = string.format("%s %.1f, %.1f", mapName(w.map), w.x * 100, w.y * 100)
  return (type(w.title) == "string" and w.title ~= "") and (w.title .. " · " .. spot) or spot
end

-- The recent waypoints, newest first, from the profile: /vg way and the options read them while the module is off too.
local function recentList()
  return soundSpots(ns.Settings("Waypoints", WP.defaults).recent)
end

-- Goes to a remembered waypoint; says why when the map can't hold one.
function WP.Go(w)
  if not WP.Set(w.map, w.x, w.y) then return ns.Chat(ns.Format(L["Can't put a waypoint on {map}."], { map = mapName(w.map) })) end
  ns.Chat(ns.Format(L["Waypoint: {spot}."], { spot = WP.Describe(w) }))
end

-- Goes back to the nth recent waypoint; says why when there is none.
function WP.Recall(n)
  local w = recentList()[n]
  if not w then return ns.Chat(ns.Format(L["No recent waypoint {number}."], { number = n })) end
  WP.Go(w)
end

-- Takes the waypoint away and the arrow with it.
function WP.Clear()
  if type(C_Map) == "table" and C_Map.ClearUserWaypoint then C_Map.ClearUserWaypoint() end
  if C_SuperTrack and C_SuperTrack.SetSuperTrackedUserWaypoint then C_SuperTrack.SetSuperTrackedUserWaypoint(false) end
end

-- /way recent: the list, or with a number, back to that one.
function WP.RecentCommand(n)
  local list = recentList()
  if n ~= "" then return WP.Recall(tonumber(n)) end
  if #list == 0 then return ns.Chat(L["No recent waypoints yet."]) end
  for i, w in ipairs(list) do ns.Chat(i .. ". " .. WP.Describe(w)) end
end

-- Whether this client has map waypoints at all.
local function canWaypoint()
  return type(C_Map) == "table" and type(C_Map.SetUserWaypoint) == "function" and type(UiMapPoint) == "table"
end

-- Puts a /way waypoint down, its title held until the game's waypoint event so the recent list keeps it.
local function setTitled(mapID, x, y, title)
  WP.pending = title ~= "" and { map = mapID, x = x, y = y, title = title } or nil
  if WP.Set(mapID, x, y) then return true end
  WP.pending = nil
  return false
end

-- Says in chat where the waypoint went: "Waypoint: Elwynn Forest 45.2, 61.8 (Mine)."
local function sayWaypoint(mapID, x, y, title)
  local spot = string.format("%s %.1f, %.1f", mapName(mapID), x * 100, y * 100)
  if title == "" then return ns.Chat(ns.Format(L["Waypoint: {spot}."], { spot = spot })) end
  ns.Chat(ns.Format(L["Waypoint: {spot} ({title})."], { spot = spot, title = title }))
end

-- Puts a titled waypoint at a spot, points the arrow at it and says where in chat (Places' Show button); false when this
-- client or that map can't hold one.
function WP.PointAt(mapID, x, y, title)
  if not (canWaypoint() and setTitled(mapID, x, y, title)) then return false end
  sayWaypoint(mapID, x, y, title)
  return true
end

-- /way and /vg way: "clear", or [zone] x y [title]. The second value from WP.Parse is what chat says when it fails.
function WP.Command(rest)
  rest = rest or ""
  if not canWaypoint() then return ns.Chat(L["This client has no map waypoints."]) end
  if rest:lower():match("^%s*clear%s*$") then WP.Clear() return ns.Chat(L["Waypoint cleared."]) end
  local recent = rest:lower():match("^%s*recent%s*(%d*)%s*$")
  if recent then return WP.RecentCommand(recent) end
  local mapID, x, y, title = WP.Parse(rest)
  if not mapID then return ns.Chat(x) end
  if not setTitled(mapID, x, y, title) then return ns.Chat(ns.Format(L["Can't put a waypoint on {map}."], { map = mapName(mapID) })) end
  sayWaypoint(mapID, x, y, title)
end

-- Whether the slash command filed under key (its SLASH_<key>1, 2, ... words) answers to /way.
local function hasWay(key)
  local i = 1
  while type(_G["SLASH_" .. key .. i]) == "string" do
    if _G["SLASH_" .. key .. i]:upper() == "/WAY" then return true end
    i = i + 1
  end
  return false
end

-- Whether another addon has /way: in the game's table of commands, or still in the raw list the game moves into
-- that table only when a chat line is parsed (an addon that registered as it loaded is there at login).
local function wayTaken()
  if hash_SlashCmdList and hash_SlashCmdList["/WAY"] then return true end
  for key in pairs(SlashCmdList or {}) do
    if key ~= "VANGUARDWAY" and type(key) == "string" and hasWay(key) then return true end
  end
  return false
end

-- Takes /way unless another addon (a waypoint addon, or any that registered it) has it; true when it did.
local function claimWay()
  local loaded = C_AddOns and C_AddOns.IsAddOnLoaded
  if wayTaken() or (loaded and loaded("TomTom")) then return false end
  SLASH_VANGUARDWAY1 = "/way"
  SlashCmdList.VANGUARDWAY = WP.Command
  return true
end

-- The world map's coordinates line -----------------------------------------------------------

-- OpenMap (an optional dependency) draws its own seamless map inside the world map, whose canvas then isn't
-- the zone the map names, so a spot read off the canvas would be wrong. Its folder name. OpenMap is by
-- jiforever (CurseForge project owner jigrobbulus); Vanguard only checks whether it is loaded and holds none
-- of its code, data or art.
WP.OPEN_MAP = "OpenMap"
WP.OPEN_MAP_CREDIT = L["OpenMap is by jiforever (on CurseForge, jigrobbulus). Vanguard works alongside it and holds none of its code."]

-- Whether OpenMap is loaded and drawing the world map (no when the client can't say).
function WP.OpenMapDraws()
  local loaded = C_AddOns and C_AddOns.IsAddOnLoaded
  return type(loaded) == "function" and loaded(WP.OPEN_MAP) == true
end

-- The cursor's spot on the map as "x, y" in map percent, or "" when it isn't over the map.
local function cursorText(map)
  local scroll = map.ScrollContainer
  if not (scroll and scroll.GetNormalizedCursorPosition) then return "" end
  local x, y = scroll:GetNormalizedCursorPosition()
  x, y = ns.PlainNumber(x), ns.PlainNumber(y)
  if not (x and y) or x < 0 or x > 1 or y < 0 or y > 1 then return "" end
  return string.format("%.1f, %.1f", x * 100, y * 100)
end

-- "You 45.2, 61.8     Cursor 40.0, 52.3" for the map shown; a part the client won't say is left out,
-- and the cursor's while OpenMap draws the map.
function WP.MapText(map)
  local mapID = map.GetMapID and map:GetMapID()
  local you = mapID and ns.GetModule("Minimap").CoordsText(mapID) or ""
  local cursor = WP.OpenMapDraws() and "" or cursorText(map)
  local parts = {}
  if you ~= "" then parts[#parts + 1] = ns.Format(L["You {coords}"], { coords = you }) end
  if cursor ~= "" then parts[#parts + 1] = ns.Format(L["Cursor {coords}"], { coords = cursor }) end
  return table.concat(parts, "     ")
end

-- The line under the open world map, from where you and the cursor are; empty with the coordinates switched off (Map
-- layers' menu switches them while the map shows).
function WP.PaintMapLine()
  WP.mapLine:SetText(WP.settings.mapCoords and WP.MapText(_G.WorldMapFrame) or "")
  WP.clearButton:SetShown(WP.Current() ~= nil)
end

-- Adds the coordinates line along the bottom of the world map.
local function buildMapLine(map)
  local holder = CreateFrame("Frame", "Vanguard_MapCoords", map)
  holder:SetAllPoints(map.ScrollContainer or map)
  WP.mapLine = T.Text(holder:CreateFontString(nil, "OVERLAY"), "small", "text2")
  WP.mapLine:SetPoint("BOTTOM", holder, "BOTTOM", 0, 6)
  WP.clearButton = ns.WidenToLabel(ns.DialogButton(holder, L["Clear waypoint"], 110))
  WP.clearButton:SetPoint("BOTTOMRIGHT", holder, "BOTTOMRIGHT", -(WP.MAP_TOGGLE_ROOM + T.SPACE.gap), 6)
  WP.clearButton:SetScript("OnClick", ns.Guard("clear waypoint", WP.Clear))
  ns.Every("world map coords", WP.MAP_INTERVAL, WP.PaintMapLine, holder, true)
end

-- The game's world map has loaded (when it wasn't there at login).
function WP.OnLoaded(_, name)
  if name == "Blizzard_WorldMap" and _G.WorldMapFrame and not WP.mapLine then buildMapLine(_G.WorldMapFrame) end
end

-- The floating waypoint pin ---------------------------------------------------------------------
-- The game's SuperTrackedFrame (Blizzard_QuestNavigation/SuperTrackedFrame.xml: Icon, DistanceText) floats
-- over the world for a /way point or a supertracked quest. Its icon takes Vanguard's pin in the accent after
-- each time the game sets its own (SuperTrackedFrameMixin:UpdateIcon, on SUPER_TRACKING_CHANGED), its
-- distance the theme font; the frame's own placing, distance and fading stay the game's.

-- The super-tracking kinds (Enum.SuperTrackingType) whose icon the game fills with something of its own,
-- kept as it is: a party member's portrait and the corpse's tombstone.
WP.OWN_ICONS = { "PartyMember", "Corpse" }

-- Whether the game's pin shows one of WP.OWN_ICONS right now (no when the client can't say).
local function keepsOwnIcon()
  local kinds, get = Enum and Enum.SuperTrackingType, C_SuperTrack and C_SuperTrack.GetHighestPrioritySuperTrackingType
  if type(kinds) ~= "table" or type(get) ~= "function" then return false end
  local kind = get()
  for _, name in ipairs(WP.OWN_ICONS) do
    if not ns.IsSecret(kind) and kind == kinds[name] then return true end
  end
  return false
end

-- Tints the game's edge arrow (shown beside the pin when its spot is off screen) in the accent; its art, turn and
-- showing stay the game's. Nothing without the arrow.
local function paintArrow(f)
  local arrow = f.Arrow
  if type(arrow) == "table" and type(arrow.SetVertexColor) == "function" then T.Tint(arrow, "accent") end
end

-- Paints Vanguard's pin, in the accent, on the game's waypoint icon (its size stays the game's); an icon the
-- game fills itself is left as it is, untinted. The game sets its pin as an atlas, and a texture set after one
-- keeps the atlas's sub-rectangle, so the pin's whole art is asked for again.
function WP.PaintPin()
  local f = _G.SuperTrackedFrame
  local icon = type(f) == "table" and f.Icon
  if type(icon) ~= "table" or type(icon.SetTexture) ~= "function" then return end
  paintArrow(f)
  if keepsOwnIcon() then return T.Tint(icon, "white") end
  icon:SetTexture(T.Icon("Pin"))
  if type(icon.SetTexCoord) == "function" then icon:SetTexCoord(0, 1, 0, 1) end
  T.Tint(icon, "accent")
end

-- Dresses the game's floating pin: the distance in the theme font, the pin painted now and again whenever
-- the game redraws its icon or the theme changes. Nothing without the frame.
local function skinPin()
  local f = _G.SuperTrackedFrame
  if type(f) ~= "table" then return end
  if type(f.DistanceText) == "table" and type(f.DistanceText.SetFont) == "function" then T.Text(f.DistanceText, "world", "text") end
  if type(f.UpdateIcon) == "function" and type(hooksecurefunc) == "function" then hooksecurefunc(f, "UpdateIcon", ns.Guard("hook waypoint pin", WP.PaintPin)) end
  T.OnChanged(WP.PaintPin)
  WP.PaintPin()
end

-- Options -------------------------------------------------------------------------------------------

-- get/set for the "follow" switch (also while the module is off) and its default.
local function followSetting()
  return function() return ns.Settings("Waypoints", WP.defaults).follow end,
    function(v) ns.Settings("Waypoints", WP.defaults).follow = v end, WP.defaults.follow
end

-- The recent waypoints as one button each ("Go to ..."), or a line saying there are none.
local function recentRows()
  local rows = {}
  for _, w in ipairs(recentList()) do
    rows[#rows + 1] = { "button", ns.Format(L["Go to {spot}"], { spot = WP.Describe(w) }), function() WP.Go(w) end }
  end
  if #rows == 0 then rows[1] = { "text", L["No recent waypoints yet. Ctrl-click the world map or use /way to make one."] } end
  return rows
end

-- The OpenMap card at the end of the Map page: its author's credit always, and while it draws the world map, what
-- Vanguard leaves to it.
local function addOpenMapRows(rows)
  rows[#rows + 1] = { "header", "OpenMap" }
  rows[#rows + 1] = { "text", WP.OPEN_MAP_CREDIT }
  if WP.OpenMapDraws() then
    rows[#rows + 1] = { "text", L["OpenMap is drawing the world map. Vanguard keeps the map's frame in its look and leaves the cursor's coordinates and quest-start pins to OpenMap."] }
  end
end

-- The waypoint card on the Map page.
function WP.Rows()
  local rows = { { "header", L["Waypoints"] }, { "text", L["Shift-click the pin on the map to share it."] },
    { "check", L["Arrow to a Ctrl-clicked waypoint"], followSetting() },
    { "button", L["Clear waypoint"], WP.Clear }, { "header", L["Recent waypoints"] } }
  for _, row in ipairs(recentRows()) do rows[#rows + 1] = row end
  addOpenMapRows(rows)
  return rows
end
ns.Options.AddRows("map", WP.Rows)

-- Module entry point (Core/Modules.lua).
function WP.Enable(settings)
  WP.settings = settings
  ns.On("USER_WAYPOINT_UPDATED", WP.OnWaypoint)
  if settings.slash then WP.claimed = claimWay() end
  if settings.pin then skinPin() end
  if _G.WorldMapFrame then buildMapLine(_G.WorldMapFrame) else ns.On("ADDON_LOADED", WP.OnLoaded) end
end
