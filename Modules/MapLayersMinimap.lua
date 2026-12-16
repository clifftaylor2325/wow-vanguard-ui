-- Map layers on the minimap (Modules/MapLayers.lua): with "On the minimap too" on, a small mark for each spot of the
-- layers switched on (flight points, dungeon doors, your places, your finds) that lies inside the minimap, in the same
-- icon and colour as its world map pin. A spot past the minimap's edge shows no mark. The marks are placed as Quest
-- spots on the minimap places its own (Modules/QuestMinimap.lua: the client's view radius and the map's size in
-- yards; without either, no marks). They are Vanguard's own textures over the minimap, nothing protected; the work
-- that repeats as you move rests in a fight and while the minimap is hidden.

local ADDON, ns = ...

local ML = ns.MapLayers

-- Seconds between redraws; seconds between reads of the spots; a mark's size (UI units); the most marks drawn.
ML.MINIMAP_DRAW, ML.MINIMAP_READ, ML.MARK, ML.MINIMAP_MAX = 0.2, 1, 10, 40

-- Reading ---------------------------------------------------------------------------------------------------------------

-- Reads the spots on the map you stand on (each second and as you change zone); none with the switch off, in a dungeon
-- or when the client won't say where you are.
function ML.ReadMinimap()
  ML.minimapSpots, ML.minimapMap = {}, nil
  if not (ML.Running() and ML.settings.minimap) or ns.Restricted("Map") then return end
  ML.minimapMap = ns.PlainNumber(ns.CallIf(C_Map, "GetBestMapForUnit", "player"))
  ML.minimapSpots = ML.Spots(ML.minimapMap)
end

-- Drawing ---------------------------------------------------------------------------------------------------------------

-- Mark i, made the first time it's needed (a texture on the marks' layer over the minimap).
local function mark(i)
  ML.marks[i] = ML.marks[i] or ML.layer:CreateTexture(nil, "OVERLAY")
  return ML.marks[i]
end

-- Puts mark i on a spot at an offset from the minimap's centre, in its kind's icon and colour.
local function place(i, spot, ox, oy)
  local m = mark(i)
  ML.Dress(m, spot)
  m:SetSize(ML.MARK, ML.MARK)
  m:ClearAllPoints()
  m:SetPoint("CENTER", ML.layer, "CENTER", ox, oy)
  m:Show()
end

-- Redraws the marks for the spots read last, those inside the minimap only, at most ML.MINIMAP_MAX.
function ML.DrawMinimap()
  local QM, n = ns.QuestMinimap, 0
  local s = #ML.minimapSpots > 0 and QM.Scale(ML.minimapMap)
  local width = ns.PlainNumber(ML.layer:GetWidth())
  for _, spot in ipairs(s and width and width > ML.MARK and ML.minimapSpots or QM.NONE) do
    local ox, oy, past = QM.Offset(s, spot.x, spot.y, width / 2)
    if not past and n < ML.MINIMAP_MAX then n = n + 1 place(n, spot, ox, oy) end
  end
  for i = n + 1, #ML.marks do ML.marks[i]:Hide() end
end

-- The read as you move. It rests in a fight.
local function tickRead()
  if not ns.InCombat() then ML.ReadMinimap() end
end

-- The redraw as you move. It rests in a fight.
local function tickDraw()
  if not ns.InCombat() then ML.DrawMinimap() end
end

-- Starts both tickers through the scope while "On the minimap too" is on, and stops them while it is off (nothing to
-- read or draw then); they rest while the minimap is hidden.
local function minimapTickers(scope)
  local on = ML.settings.minimap
  scope:Every("map layers minimap read", on and ML.MINIMAP_READ or nil, tickRead, ML.layer)
  scope:Every("map layers minimap", on and ML.MINIMAP_DRAW or nil, tickDraw, ML.layer)
end

-- A layer switch changed: the marks read and drawn again at once, the tickers following "On the minimap too".
function ML.MinimapChanged()
  if ML.Running() then minimapTickers(ML.scope) end
  ML.ReadMinimap()
  ML.DrawMinimap()
end

-- The marks' layer over the minimap, made once a session (a texture is never freed).
local function layer()
  if ML.layer then return ML.layer end
  ML.layer = CreateFrame("Frame", "Vanguard_MapLayersMinimap", Minimap)
  ML.layer:SetAllPoints(Minimap)
  ML.marks = {}
  return ML.layer
end

-- A zone change: the spots read again on the next frame.
function ML.OnZone()
  ns.Soon("map layers minimap", ML.ReadMinimap)
end

-- Starts the marks through Map layers' scope (Modules/MapLayers.lua, Enable): the layer is the scope's frame (stopping
-- hides the marks) and the owner of both tickers, which run only with "On the minimap too" on.
function ML.EnableMinimap(scope)
  scope:Frame(layer()):Show()
  scope:On("ZONE_CHANGED_NEW_AREA", ML.OnZone)
  minimapTickers(scope)
  ML.ReadMinimap()
end
