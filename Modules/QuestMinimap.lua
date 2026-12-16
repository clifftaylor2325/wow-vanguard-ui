-- Quest spots on the minimap: a small mark on the minimap for each quest in your log that the client
-- puts on the map you're on (its quest spot, C_QuestLog.GetQuestsOnMap): a small dot in the accent while it
-- has objectives left (a "!" is the game's sign for a quest to take), a gold ? once it is ready to turn in,
-- drawn over the dots. The quest the arrow follows gets a mark a size larger. A spot past the minimap's edge sits on the
-- edge, faint, in its direction (the rim of a round minimap, the sides of a square one), inside it. The marks turn with the minimap when it rotates.
--
-- Client data only, never a quest database: no spot from the client, no mark. The scale comes from the
-- client's minimap view radius and the map's size in yards; without either, no marks are drawn rather
-- than guessed. Nothing here is protected (the marks are Vanguard's own textures over the minimap), but the
-- work that repeats as you move rests in a fight and while the minimap is hidden: in combat the marks stay
-- where they were and catch up within a second of the fight's end.

local ADDON, ns = ...
local L = ns.L

local T = ns.Theme

local QM = ns.Module("QuestMinimap", { defaults = { show = true }, live = true })
ns.QuestMinimap = QM

ns.Options.MODULE_INFO.QuestMinimap = { L["Quest spots on the minimap"], L["A mark on the minimap where each quest in your log has its spot on the map you're on."] }

-- Seconds between redraws; seconds between reads of the quest spots; the largest mark's size (a followed ?, UI
-- units: every mark stays inside the minimap's edge); the most marks drawn.
QM.DRAW, QM.READ, QM.SIZE, QM.MAX = 0.2, 1, 16, 25
-- The two marks: an objective's dot and a turn-in's ?, each its art, colour, size (UI units) and draw sublevel
-- (the ? over the dots); the followed quest's mark is QM.FOLLOWED larger.
QM.OBJECTIVE = { texture = T.Texture("Knob"), color = "accent", size = 8, sublevel = 1 }
QM.TURN_IN = { texture = T.Icon("QuestQuery"), color = "gold", size = 12, sublevel = 2 }
QM.FOLLOWED = 4
-- How faint a mark on the edge is (the spot is farther than the minimap shows).
QM.EDGE_ALPHA = 0.5
-- No spots: one empty list, never written, so a read or redraw with nothing to show makes no table (five a second).
QM.NONE = {}

-- Whether the module runs now: a stopped one reads and draws nothing (its scope is closed). Read on every tick, so
-- the scope's flag is read directly, without a method call.
function QM.Running()
  return QM.scope ~= nil and QM.scope.on == true
end

-- The spots ---------------------------------------------------------------------------------------

-- One quest spot from the client as { id, x, y, ready }, or nil when it isn't a quest in your log or a value is hidden.
local function spot(q)
  if type(q) ~= "table" or ns.IsSecret(q.isQuestStart) or q.isQuestStart == true then return nil end
  local id, x, y = ns.PlainNumber(q.questID), ns.PlainNumber(q.x), ns.PlainNumber(q.y)
  local QT = ns.GetModule("QuestTracker")
  local inLog = id and x and y and QT.LogIndex(id) ~= nil
  return inLog and { id = id, x = x, y = y, ready = QT.IsReady(id) } or nil
end

-- The spots of the quests in your log on a map, at most QM.MAX.
function QM.Spots(mapID)
  local out = {}
  for _, q in ipairs(ns.CallIf(C_QuestLog, "GetQuestsOnMap", mapID) or {}) do
    local s = #out < QM.MAX and spot(q)
    if s then out[#out + 1] = s end
  end
  return out
end

-- Reads the spots on the map you're on (each second and when the log or the zone changes); nothing while the marks
-- are off or the module is stopped (a read queued before the stop does nothing).
function QM.Read()
  if not QM.Running() then return end
  if not QM.settings.show then QM.spots = QM.NONE return end
  QM.mapID = not ns.Restricted("Map") and ns.PlainNumber(ns.CallIf(C_Map, "GetBestMapForUnit", "player")) or nil
  QM.spots = QM.mapID and QM.Spots(QM.mapID) or QM.NONE
end

-- Placing -----------------------------------------------------------------------------------------

-- East and north yards turned with the minimap when it rotates (the way you face is up), else as they are.
local function rotated(east, north)
  local facing = ns.CallIf(C_CVar, "GetCVar", "rotateMinimap") == "1" and ns.PlainNumber(ns.CallIf(_G, "GetPlayerFacing"))
  if not facing then return east, north end
  local c, s = math.cos(facing), math.sin(facing)
  return east * c + north * s, north * c - east * s
end

-- The table QM.Scale fills: one, used again by every redraw (five a second).
QM.scale = {}

-- The yards per minimap half-width, the map's size and your spot (in QM.scale), or nil when the client won't say one
-- of them. Map layers' minimap marks (Modules/MapLayersMinimap.lua) place theirs by it too.
function QM.Scale(mapID)
  local radius = ns.PlainNumber(ns.CallIf(C_Minimap, "GetViewRadius"))
  local w, h, known = ns.QuestArrow.WorldSize(mapID)
  local px, py = ns.QuestArrow.PlayerSpot(mapID)
  if not (radius and radius > 0 and known and px) then return nil end
  local s = QM.scale
  s.radius, s.w, s.h, s.px, s.py = radius, w, h, px, py
  return s
end

-- Whether the minimap is round: Vanguard's built round, or the game's own (round) one while Vanguard's is off.
function QM.Round()
  local map = ns.GetModule("Minimap")
  return map.round == true or not map.enabled
end

-- How far an offset reaches towards the minimap's edge: straight out on a round map, along the farther axis on a square one.
local function reach(ox, oy)
  if QM.Round() then return math.sqrt(ox * ox + oy * oy) end
  return math.max(math.abs(ox), math.abs(oy))
end

-- How far an offset reaches towards the edge, as a share of the room each way: the room is half the width less half
-- a mark, less the band the Minimap module keeps the north or south edge clear for (the marks sit under it otherwise).
local function squareReach(ox, oy, half)
  local top, bottom = ns.GetModule("Minimap").EdgeInsets()
  local room = half - QM.SIZE / 2
  return math.max(math.abs(ox) / room, oy / math.max(room - top, 1), -oy / math.max(room - bottom, 1))
end

-- Where a spot (x, y on the map, 0 to 1) sits from the minimap's centre, in UI units, given `half` its half-width:
-- x, y and true when it is past the edge (then it sits faint on the edge in its direction). A mark never
-- runs past the map's edge, nor under its bands: one that would is drawn just inside, its whole self on the map.
function QM.Offset(s, x, y, half)
  local east, north = rotated((x - s.px) * s.w, -(y - s.py) * s.h)
  local ox, oy = east / s.radius * half, north / s.radius * half
  local far, room = reach(ox, oy), half - QM.SIZE / 2
  if QM.Round() then
    if far <= room then return ox, oy, false end
    return ox * room / far, oy * room / far, far > half
  end
  local share = squareReach(ox, oy, half)
  if share <= 1 then return ox, oy, false end
  return ox / share, oy / share, far > half
end

-- Drawing -----------------------------------------------------------------------------------------

-- Mark i, made the first time it's needed (a texture on the marks' layer over the minimap).
local function mark(i)
  local m = QM.marks[i]
  if m then return m end
  m = QM.layer:CreateTexture(nil, "OVERLAY")
  QM.marks[i] = m
  return m
end

-- Dresses a mark for its spot: the dot or the ?, a size larger for the quest the arrow follows, faint on the edge.
local function dress(m, sp, edge)
  local look = sp.ready and QM.TURN_IN or QM.OBJECTIVE
  local size = look.size + (sp.id == ns.QuestArrow.Current() and QM.FOLLOWED or 0)
  m:SetTexture(look.texture)
  m:SetDrawLayer("OVERLAY", look.sublevel)
  m:SetSize(size, size)
  T.Tint(m, look.color, edge and QM.EDGE_ALPHA or 1)
end

-- Puts mark i on a spot, dressed for it.
local function place(i, sp, ox, oy, edge)
  local m = mark(i)
  dress(m, sp, edge)
  m:ClearAllPoints()
  m:SetPoint("CENTER", QM.layer, "CENTER", ox, oy)
  m:Show()
end

-- Redraws the marks for the spots read last; none when switched off, with no spots, or when the client won't give the scale or the minimap's size.
function QM.Draw()
  local s = QM.settings.show and QM.mapID and #QM.spots > 0 and QM.Scale(QM.mapID)
  local width, n = ns.PlainNumber(QM.layer:GetWidth()), 0
  -- A minimap the client has not sized yet (or one too small for a mark) has no room: dividing by its reach gave NaN offsets.
  for _, sp in ipairs(s and width and width > QM.SIZE and QM.spots or QM.NONE) do
    n = n + 1
    place(n, sp, QM.Offset(s, sp.x, sp.y, width / 2))
  end
  for i = n + 1, #QM.marks do QM.marks[i]:Hide() end
end

-- Options ----------------------------------------------------------------------------------------

-- Whether the marks show (also while the module is off, for the options).
local function getShow() return ns.Settings("QuestMinimap", QM.defaults).show end

-- The read of the spots each second as you move. It rests in a fight; the log's and the zone's events still read.
local function tickRead()
  if not ns.InCombat() then QM.Read() end
end

-- The redraw of the marks as you move. It rests in a fight.
local function tickDraw()
  if not ns.InCombat() then QM.Draw() end
end

-- Starts both tickers through the scope while the marks are switched on, and stops them while they are off (nothing
-- to read or draw then); they rest while the minimap is hidden.
local function tickers(scope)
  local on = QM.settings.show
  scope:Every("quest minimap read", on and QM.READ or nil, tickRead, QM.layer)
  scope:Every("quest minimap", on and QM.DRAW or nil, tickDraw, QM.layer)
end

-- Switches the marks, reading and redrawing them at once when the module is on, the tickers following the switch.
local function setShow(v)
  ns.Settings("QuestMinimap", QM.defaults).show = v
  if not QM.Running() then return end
  tickers(QM.scope)
  QM.Read()
  QM.Draw()
end

-- The switch on the Quests page's "Finding your way" card (Core/OptionsQuests.lua places it).
function QM.Rows()
  return { { "check", L["Quest spots on the minimap"], getShow, setShow, QM.defaults.show } }
end

-- The marks' layer over the minimap, made once a session with its marks (a texture is never freed).
local function layer()
  if QM.layer then return QM.layer end
  QM.layer = CreateFrame("Frame", "Vanguard_QuestMinimap", Minimap)
  QM.layer:SetAllPoints(Minimap)
  QM.marks = {}
  return QM.layer
end

-- The events that move the spots: the log, the zone and the quest spots.
QM.READ_EVENTS = { "QUEST_LOG_UPDATE", "ZONE_CHANGED_NEW_AREA", "QUEST_POI_UPDATE" }

-- A quest event came in: reads the spots on the next frame.
function QM.OnChange()
  ns.Soon("quest minimap", QM.Read)
end

-- Module entry point (Core/Modules.lua): the marks' layer over the minimap, the spots read each second and
-- when the log or zone changes, and the marks redrawn a few times a second as you move (both only while the
-- minimap shows, and only with the marks switched on). Everything goes through the scope, the two tickers with the
-- layer as owner frame and their rest in a fight, as before; the layer is the scope's frame, so stopping hides the marks.
function QM.Enable(settings, scope)
  QM.settings, QM.spots, QM.mapID = settings, QM.NONE, nil
  scope:Frame(layer()):Show()
  for _, event in ipairs(QM.READ_EVENTS) do scope:On(event, QM.OnChange) end
  tickers(scope)
  QM.Read()
end
