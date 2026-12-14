-- Room for the HUD layout: The keep and Standards hold only on a canvas wide enough for them (Core/HudLayout.lua); on a
-- narrower one their frames stand at their Centered spots. This says so, with what would give the layout its room:
-- in a note under General → HUD layout's row, after the two layouts' descriptions in setup's layout step, and once a
-- session (a /reload keeps it said) in chat and on the notices list when the layout in force falls back. The fixes,
-- tried in order: Fit my screen (General → Layout, Core/Graphics.lua), Vanguard's Pixel-perfect scale (General →
-- Look), the game's UI Scale slider at its lowest; else no UI scale gives it room on this screen.

local ADDON, ns = ...
local L = ns.L

local T = ns.Theme

local LR = {}
ns.LayoutRoom = LR

-- How tall the canvas is at UI scale 1 (units), so a UI scale's canvas width is this times the screen's shape over the
-- scale; the notice's title on the session's list; the options row its link opens when no fix does.
LR.UNITS_TALL, LR.TITLE, LR.LINK = 768, L["HUD layout"], "page:general>Where the frames stand"

-- The UI scale Fit my screen would set on this screen, or nil when it sets none (Core/Graphics.lua G.FitChoice).
local function fitScale()
  local key = ns.Graphics.FitChoice()
  return key and ns.Setup.PresetScale(ns.Setup.ScreenPreset(key))
end

-- The UI scale Vanguard's Pixel-perfect scale would set, or nil while it is on already.
local function pixelScale()
  if T.Settings().pixelScale then return nil end
  return T.PixelScale()
end

-- The lowest UI scale the game's own slider sets.
local function lowestScale()
  return ns.Setup.UI_SCALE.min
end

-- The fixes, in the order they are offered: the UI scale each would set, what the options and chat say of it, what
-- setup's layout step says of it (the game's slider is not a setup choice), and the options row its link opens.
LR.FIXES = {
  { scale = fitScale, text = L["Fit my screen gives it room (/vg > General > Fit my screen)."],
    step = L["The sizes for your screen on the Screen step give it room."], link = "page:general>Fit my screen" },
  { scale = pixelScale, text = L["Pixel-perfect scale gives it room (/vg > General > Pixel-perfect scale)."],
    step = L["Pixel-perfect on the Screen step gives it room."], link = "page:general>Pixel-perfect scale" },
  { scale = lowestScale, text = L["A lower UI scale gives it room (the game's Options → Graphics → UI Scale)."] },
}
-- What is said when no UI scale gives the layout its room on this screen.
LR.NO_ROOM = L["No UI scale gives it room on this screen."]

-- What this canvas lacks for a HUD layout: the width it needs and the canvas's width, in whole units; nil while it
-- holds here (or always holds, or the client hides the canvas's width).
---@param layout string a HUD layout key
---@return number|nil need
---@return number|nil width
function LR.Short(layout)
  local need, width = ns.LayoutNeed(layout)
  if not need or width >= need then return nil end
  return math.ceil(need), math.floor(width)
end

-- Whether a UI scale gives a layout its room: the canvas it makes on a screen w x h pixels is as wide as the layout
-- needs there (the keep measured on that canvas, the bag and menu bar kept in its corner).
local function roomAt(layout, scale, w, h)
  local need, width = ns.LayoutNeed(layout, LR.UNITS_TALL * w / h / scale)
  return need ~= nil and width >= need
end

-- The first fix (an LR.FIXES entry) whose UI scale gives the layout its room, false when none does, nil while the
-- client can't say the screen's size.
---@param layout string a HUD layout key
---@return table|boolean|nil
function LR.Fix(layout)
  local w, h = ns.Graphics.ScreenSize()
  if w <= 0 or h <= 0 then return nil end
  for _, fix in ipairs(LR.FIXES) do
    local scale = fix.scale()
    if scale and roomAt(layout, scale, w, h) then return fix end
  end
  return false
end

-- A line with the advice of a fix after it (its `field`: text or step), the no-room sentence when no fix gives the
-- room, or nothing more when the screen's size is unknown or the fix has nothing to say there.
local function advised(line, fix, field)
  local advice = fix == false and LR.NO_ROOM or (fix and fix[field])
  if not advice then return line end
  return line .. " " .. advice
end

-- What the layout lacks here, for General → HUD layout's note and the chat line: what it needs, this canvas's width
-- and the fix, then the fix itself (for its link); nil while it holds.
---@param layout string a HUD layout key
---@return string|nil text
---@return table|boolean|nil fix
function LR.Text(layout)
  local need, width = LR.Short(layout)
  if not need then return nil end
  local line = ns.Format(L["{layout} needs a screen {need} units wide; yours is {width}, so its frames stand at their Centered spots."],
    { layout = ns.HUD_LAYOUT_LABELS[layout], need = need, width = width })
  local fix = LR.Fix(layout)
  return advised(line, fix, "text"), fix
end

-- Setup's layout step: a layout's description, then (while this canvas is too narrow for it) what it lacks and which
-- Screen step choice gives it room.
---@param layout string a HUD layout key
---@param hint string the layout's description
---@return string
function LR.Hint(layout, hint)
  local need, width = LR.Short(layout)
  if not need then return hint end
  local line = ns.Format(L["On this screen now its frames stand at their Centered spots: it needs {need} units across, and yours has {width}."],
    { need = need, width = width })
  return advised(hint .. " " .. line, LR.Fix(layout), "step")
end

-- Whether the layout's notice is on this session's list already (a /reload keeps the list; a new login starts it).
local function toldThisSession()
  for _, entry in ipairs(ns.Notices.Session().list) do
    if entry.title == LR.TITLE then return true end
  end
  return false
end

-- Tells the player once a session that the layout in force falls back: on the notices list, its Show opening the fix's
-- row, and in chat unless How much Vanguard tells you is Quiet. Not while setup is open: its layout step says it.
local function tell(text, fix)
  if LR.told or ns.Setup.Step() or toldThisSession() then return end
  LR.told = true
  ns.Notices.Note({ key = "layoutroom", title = LR.TITLE, text = text, link = fix and fix.link or LR.LINK })
  if ns.Notices.Settings().loud ~= "quiet" then ns.Chat(text) end
end

-- Builds General again (when the options window was ever opened), so its HUD layout note says what holds now.
local function rebuildGeneral()
  if ns.Options.Frame() then ns.Options.RebuildPage("general") end
end

-- Looks at the HUD layout's room now: General's note follows it (the page is built again, on the next frame, when it
-- changed), and a layout that falls back is told once a session.
function LR.Check()
  local text, fix = LR.Text(ns.HudLayout())
  if text ~= LR.shown then
    LR.shown = text
    ns.Soon("hud layout room page", rebuildGeneral)
  end
  if text then tell(text, fix) end
end

-- Looked at again after a login or reload (once the frames are placed), when the layout changes or is refitted, and
-- after a UI scale or screen change.
ns.On("PLAYER_ENTERING_WORLD", function() ns.Soon("hud layout room", LR.Check) end)
ns.OnLayoutChanged(function() LR.Check() end)
T.OnScale(LR.Check)
