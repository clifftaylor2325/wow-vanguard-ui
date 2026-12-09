-- Raid tools for the group's leader and assistants, in one small bar:
--   * Ready check, a 10-second pull countdown (right-click cancels it), a role
--     check, and "Raid" to turn your party into a raid while you lead one;
--   * the eight raid target icons (click one to mark your target; the last
--     button clears it);
--   * the eight world markers (click to place or remove one where you aim; the
--     last button clears them all).
-- Both icon rows are the game's own secure buttons (SetRaidTarget and the world
-- marker calls are reserved for secure code), so they work in combat too.
-- The bar shows while you're in a group and lead it or assist (or everyone
-- assists). It holds secure buttons, so it only shows or hides out of combat.

local ADDON, ns = ...

local T = ns.Theme
local L = ns.L

local RT = ns.Module("RaidTools", { defaults = {}, live = true })

RT.ICON, RT.GAP, RT.PAD = 18, 2, T.SPACE.tight
-- A text button's usual width, and the width of the bar's icon rows (nine icons).
RT.ACTION_W = 44
RT.ROW_W = 2 * RT.PAD + 9 * RT.ICON + 8 * RT.GAP
-- The raid icon that matches each world marker's color (blue square, green
-- triangle, purple diamond, red cross, yellow star, orange circle, silver moon, white skull).
RT.MARKER_ICONS = { 6, 4, 3, 7, 1, 2, 5, 8 }
-- The clear button's mark.
RT.CLEAR = T.Icon("Close")

-- Calls a function from C_PartyInfo, else the global of that name; nil when neither exists. Only for a call
-- the game lets addon code make: Ready and Pull run as macros instead (RT.ACTIONS), as the client reserves
-- C_PartyInfo.DoReadyCheck and DoCountdown for secure code.
local function party(name, ...)
  local fn = C_PartyInfo and C_PartyInfo[name]
  if type(fn) ~= "function" then fn = _G[name] end
  if type(fn) == "function" then return fn(...) end
end

-- A plain true from a global client call (hidden values count as false).
local function globalTrue(name, ...)
  return ns.IsTrue(ns.CallIf(_G, name, ...))
end

-- Who may use the tools: the leader, an assistant, or anyone when everyone assists.
function RT.CanLead()
  if not globalTrue("IsInGroup") then return false end
  return globalTrue("UnitIsGroupLeader", "player") or (globalTrue("IsInRaid") and (globalTrue("UnitIsGroupAssistant", "player") or globalTrue("IsEveryoneAssistant")))
end

-- The text buttons -----------------------------------------------------------------------

-- The pull countdown in seconds (a right-click sends 0 instead).
RT.PULL_SECONDS = 10

-- Each text button: label, what a click does, the client call it needs (the button shows only where the
-- client has it), and for a secure button the macro attributes it runs on a click instead of a handler
-- (the game's own /readycheck and /countdown; a right-click on Pull cancels its countdown), and its tooltip.
RT.ACTIONS = {
  { L["Ready"], false, "DoReadyCheck", { macrotext = "/readycheck" }, L["Start a ready check"] },
  { L["Pull"], false, "DoCountdown", { macrotext = "/countdown " .. RT.PULL_SECONDS, macrotext2 = "/countdown 0" },
    L["Start the pull timer. Right-click: cancel it"] },
  { L["Roles"], function() _G.InitiateRolePoll() end, "InitiateRolePoll", nil, L["Start a role check"] },
  { L["Raid"], function() party("ConvertToRaid") end, "ConvertToRaid", nil, L["Convert the party to a raid"] },
}

-- A one line tooltip on a bar button while the mouse is over it (hooked through the module's scope, so a secure
-- click stays the game's and the hook does nothing while the module is off).
local function addTip(b, text)
  local key = "tip " .. tostring(b)
  RT.scope:Gate(key .. " enter", function(self)
    GameTooltip:SetOwner(self, "ANCHOR_RIGHT")
    GameTooltip:SetText(text)
    GameTooltip:Show()
  end, function(gate) b:HookScript("OnEnter", ns.Guard("raid tools tip", gate)) end)
  RT.scope:Gate(key .. " leave", function() GameTooltip:Hide() end, function(gate) b:HookScript("OnLeave", ns.Guard("raid tools tip", gate)) end)
end

-- True when this client has the call a button needs.
local function hasCall(name)
  return type(C_PartyInfo and C_PartyInfo[name]) == "function" or type(_G[name]) == "function"
end

-- Makes a secure button run the macro attributes in `macros` on a click's release, whatever the
-- key-down casting setting says. Out of combat: the attributes of a secure frame are fixed in a fight.
local function runMacros(b, macros)
  b:SetAttribute("type", "macro")
  b:SetAttribute("useOnKeyDown", false)
  for name, text in pairs(macros) do b:SetAttribute(name, text) end
end

-- One text button { label, click, call, macros } on the first row, kept by its call's name: a secure
-- button running its macros, else a plain one calling its click.
local function actionButton(bar, spec)
  local b = ns.DialogButton(bar, spec[1], RT.ACTION_W, nil, spec[4] and "SecureActionButtonTemplate")
  b:SetHeight(RT.ICON)
  b:RegisterForClicks("AnyUp")
  addTip(b, spec[5])
  if spec[4] then runMacros(b, spec[4]) else b:SetScript("OnClick", ns.Guard("click raid tools button", spec[2])) end
  bar.actions[spec[3]] = b
  RT.Place(bar, b, 1, #bar.list)
end

-- The text buttons showing now, in their order (Raid hides in a raid).
local function shownActions(bar)
  local shown = {}
  for _, spec in ipairs(RT.ACTIONS) do
    local b = bar.actions[spec[3]]
    if b and b:IsShown() then shown[#shown + 1] = b end
  end
  return shown
end

-- The icon rows' gap for the text row's room: RT.GAP, or wider (whole units) so the nine icons span what the text
-- buttons need, and the room that leaves inside the bar.
local function iconSpan(need)
  local gap = math.max(RT.GAP, math.ceil((need - 9 * RT.ICON) / 8))
  return gap, 9 * RT.ICON + 8 * gap
end

-- Puts the text buttons showing now side by side across the room (the first ones a unit wider when it doesn't
-- divide), so the text row and the icon rows start and end on the same two lines.
local function fillActions(bar, shown, room)
  local width = math.floor((room - (#shown - 1) * RT.GAP) / #shown)
  local spare, x = room - (#shown - 1) * RT.GAP - #shown * width, RT.PAD
  for i, b in ipairs(shown) do
    b:SetWidth(width + (i <= spare and 1 or 0))
    b:SetPoint("TOPLEFT", bar, "TOPLEFT", x, -RT.PAD)
    x = x + b:GetWidth() + RT.GAP
  end
end

-- Gives the text buttons showing now the room their widest label needs (their usual width at least; a translation
-- often runs longer than the English), then lays them and the icon rows across one shared width: the icons spread
-- when the text row needs more than their nine. Runs again when a button hides or shows, so a hidden label asks for
-- no room.
function RT.WidenActions(bar)
  local shown, width = shownActions(bar), RT.ACTION_W
  for _, b in ipairs(shown) do
    b:SetWidth(RT.ACTION_W)
    width = math.max(width, ns.WidenToLabel(b):GetWidth())
  end
  local gap, room = iconSpan(#shown * (width + RT.GAP) - RT.GAP)
  if #shown > 0 then fillActions(bar, shown, room) end
  bar.iconGap = gap
  for _, b in ipairs(bar.icons or {}) do RT.PlaceIcon(bar, b) end
  bar:SetWidth(2 * RT.PAD + room)
end

-- The row of text buttons this client can use, as wide as their labels need.
local function addActions(bar)
  bar.actions = {}
  for _, spec in ipairs(RT.ACTIONS) do
    if hasCall(spec[3]) then actionButton(bar, spec) end
  end
  RT.WidenActions(bar)
end

-- Icon buttons ---------------------------------------------------------------------------

-- Puts a button at column `col` (0-based) of row `row` (1-3), and keeps it in the bar's list; an icon (row 2 or 3)
-- also in the bar's icons, placed again with them when the text row changes the icons' gap (RT.WidenActions).
function RT.Place(bar, b, row, col)
  b.place = { row = row, col = col }
  bar.list[#bar.list + 1] = b
  if row == 1 then
    b:SetPoint("TOPLEFT", bar, "TOPLEFT", RT.PAD + col * (b:GetWidth() + RT.GAP), -RT.PAD)
    return
  end
  bar.icons = bar.icons or {}
  bar.icons[#bar.icons + 1] = b
  RT.PlaceIcon(bar, b)
end

-- Puts an icon at its column of its row, at the bar's icon gap (RT.GAP until the text row widens it).
function RT.PlaceIcon(bar, b)
  local step, row = RT.ICON + (bar.iconGap or RT.GAP), b.place.row
  b:SetPoint("TOPLEFT", bar, "TOPLEFT", RT.PAD + b.place.col * step, -RT.PAD - (row - 1) * (RT.ICON + RT.GAP))
end

-- An icon button showing raid icon `index` (or the clear mark for nil). A secure one acts on the
-- click's release whatever the key-down casting setting says, since it only listens for releases.
local function iconButton(bar, template, index, tip)
  local b = T.Button(CreateFrame("Button", nil, bar, template), "icon")
  b:SetSize(RT.ICON, RT.ICON)
  b.icon = b:CreateTexture(nil, "OVERLAY")
  b.icon:SetPoint("TOPLEFT", 2, -2)
  b.icon:SetPoint("BOTTOMRIGHT", -2, 2)
  if index then ns.GetModule("RaidStatus").PaintIcon(b.icon, index) else b.icon:SetTexture(RT.CLEAR) end
  b:RegisterForClicks("AnyUp")
  addTip(b, tip)
  if template then b:SetAttribute("useOnKeyDown", false) end
  return b
end

-- One secure raid target button: a click marks your target with raid icon i (the game's own
-- "raidtarget" action, as SetRaidTarget is reserved for secure code; a missing target is a no-op).
local function targetButton(bar, i)
  local b = iconButton(bar, "SecureActionButtonTemplate", i, L["Mark your target"])
  b:SetAttribute("type", "raidtarget")
  b:SetAttribute("marker", i)
  b:SetAttribute("action", "set")
  return b
end

-- The row of raid target icons, then a secure button that clears your target's.
local function addTargetIcons(bar)
  for i = 1, 8 do RT.Place(bar, targetButton(bar, i), 2, i - 1) end
  local clear = iconButton(bar, "SecureActionButtonTemplate", nil, L["Clear your target's mark"])
  clear:SetAttribute("type", "raidtarget")
  clear:SetAttribute("action", "clear")
  RT.Place(bar, clear, 2, 8)
end

-- One secure world marker button: left places or removes marker i, right clears it.
local function markerButton(bar, i)
  local b = iconButton(bar, "SecureActionButtonTemplate", RT.MARKER_ICONS[i], L["Place or remove this world marker. Right-click: clear it"])
  b:SetAttribute("type", "worldmarker")
  b:SetAttribute("marker", i)
  b:SetAttribute("action1", "toggle")
  b:SetAttribute("action2", "clear")
  return b
end

-- The row of world markers, then a secure button that clears them all.
local function addMarkers(bar)
  for i = 1, 8 do RT.Place(bar, markerButton(bar, i), 3, i - 1) end
  local clear = iconButton(bar, "SecureActionButtonTemplate", nil, L["Clear every world marker"])
  clear:SetAttribute("type", "worldmarker")
  clear:SetAttribute("action", "clear")
  RT.Place(bar, clear, 3, 8)
end

-- Showing --------------------------------------------------------------------------------

-- Shows the bar to the leader and assistants in a group (and "Raid" only to a
-- party's leader). Waits for the end of combat (the bar holds secure buttons),
-- once however many group events come in the fight.
function RT.Update()
  ns.OutOfCombat(function()
    if not RT.scope:Running() then return end
    local raid = RT.bar.actions.ConvertToRaid
    RT.bar:SetShown(RT.CanLead())
    if raid then raid:SetShown(not globalTrue("IsInRaid") and globalTrue("UnitIsGroupLeader", "player")) end
    RT.WidenActions(RT.bar)
  end, "raidtools")
end

-- The bar's spot (its mover's default).
RT.SPOT = { "TOPLEFT", "TOPLEFT", 186, -20 }

-- The bar: three rows (calls, target icons, world markers); made once a session.
local function build()
  local bar = T.HudPanel(CreateFrame("Frame", "Vanguard_RaidTools", UIParent))
  bar.list = {}
  bar:SetSize(RT.ROW_W, 2 * RT.PAD + 3 * RT.ICON + 2 * RT.GAP)
  addActions(bar)
  addTargetIcons(bar)
  addMarkers(bar)
  return bar
end

-- The movable bar handed to the scope (hidden on stop, its mover out of unlock mode), and shown to who may use it.
local function show(scope)
  if not scope:Running() then return end
  RT.bar = RT.bar or build()
  scope:Mover(RT.bar, "raidtools", L["Raid tools"], RT.SPOT)
  RT.Update()
end

-- Module entry point (Core/Modules.lua): build out of combat, then follow the group, and the roster (Modules/RaidRoster.lua).
function RT.Enable(_, scope)
  RT.scope = scope
  ns.OutOfCombat(function() show(scope) end)
  for _, e in ipairs({ "GROUP_ROSTER_UPDATE", "PARTY_LEADER_CHANGED", "PLAYER_ENTERING_WORLD" }) do scope:On(e, RT.Update) end
  RT.EnableRoster(scope)
end

-- Switched off: the roster closes with the bar (the frames, handlers and movers go with the scope).
function RT.Disable()
  RT.rosterOpen = false
end
