-- The game's pop-up alerts in the Vanguard look, and where they fit:
--   * loss of control (stunned, feared, silenced...): a flat panel with its
--     icon and text in the theme, centered a little above your character;
--   * the talking head (an NPC speaking during a quest): a flat panel at the
--     top left under the raid tools, or hidden if you'd rather not see it;
--   * the raid warning frame's lines in the theme font at the game's size, and
--     Hardcore death notices (the game shows them in that frame) in the theme
--     title font and its red; the centre-screen status line (screenshots) and
--     the frame rate readout in the theme font too (font only, at the game's size);
--   * a rare nearby (off until switched on): a sound and one chat line when a
--     rare's mark comes onto the minimap, out of combat, once per rare;
--   * a low-health vignette (off until switched on): a soft tint round the screen
--     edge that strengthens as your health drops. The client works out its strength
--     from your health through a curve, so it is never compared in Lua (health is
--     hidden in some fights); it is static, with no pulse and no fade.
--   * state cues on the player frame (General > Motion and sound > State cues): a pulse round its edge as a fight
--     starts and a slow one at low health, the client's own curve deciding the strength (see docs/THEME.md).
-- Both stay the game's own frames: Vanguard restyles them and gives each a
-- spot you can move with /vg unlock (Edit Mode still wins while it's open).

local ADDON, ns = ...

-- Per-frame state kept off the game's frames (Core/Events.lua, ns.FrameState).
local vgDeath = ns.FrameState("vgDeath")

local T = ns.Theme
local L = ns.L

local GA = ns.Module("GameAlerts", { defaults = { lossOfControl = true, talkingHead = "move", hardcore = true, rares = false, vignette = false } })

-- Each alert's mover: key, label, default point, and the spot's size. Loss of control sits a little above your
-- character, under the Instance prep card; the talking head at the top left under the raid tools and main tanks,
-- clear of the quest arrow, chat alert and boss timers in the top centre. On a canvas under 962 wide the talking
-- head moves left as far as it takes to keep clear of the minimap and info strip's column (182 wide at 100% Text size,
-- wider with it: see talkingHeadSpot; 12 in, and a gap).
GA.SPOTS = {
  LossOfControlFrame = { "lossofcontrol", L["Loss of control"], { "CENTER", "CENTER", 0, 96 }, 256, 58 },
  TalkingHeadFrame = { "talkinghead", L["Talking head"], { "TOPLEFT", "TOPLEFT", 186, -126, room = { right = 206 } }, 570, 155 },
}
-- The room the talking head keeps on its right besides the info strip's width: the strip's 12 in from the
-- screen's edge and a gap (the strip is 182 wide at 100% Text size, so 24 + 182 = 206 is the base value above).
GA.HEAD_ROOM = 24
-- Loss of control's art that's hidden (the black band and its red lines).
GA.LOC_ART = { "blackBg", "RedLineTop", "RedLineBottom" }

-- Placing ----------------------------------------------------------------------------------------

-- The talking head's default point at the current Text size: GA.SPOTS' point with the room on its right
-- widened to the info strip, which grows with the text (IS.Width needs no strip, so it works while it is off).
local function talkingHeadSpot()
  local point = GA.SPOTS.TalkingHeadFrame[3]
  return { point[1], point[2], point[3], point[4], room = { right = GA.HEAD_ROOM + ns.GetModule("InfoStrip").Width() } }
end

-- The scale the game's own Edit Mode Size setting gives loss of control (1 at 100%). 1 for the talking head, which
-- has no size setting, and for a client without one.
local function editModeSize(f)
  local setting = Enum and Enum.EditModeLossOfControlSetting
  if f ~= _G.LossOfControlFrame or not setting or type(f.GetSettingValue) ~= "function" then return 1 end
  return (ns.PlainNumber(f:GetSettingValue(setting.Size)) or 100) / 100
end

-- Puts an alert centered on its spot, at the spot's scale times the game's own size for it.
local function fitAlert(f, spot)
  local tools = ns.GetModule("GameTools")
  tools.FitCenter(f, spot)
  tools.ScaleWithSpot(f, spot, editModeSize(f))
  T.RepaintFrame(f)
  if f == _G.TalkingHeadFrame and type(_G.AlertFrame) == "table" then GA.ReanchorToasts(_G.AlertFrame) end
end

-- A movable spot for one of the game's alerts, with the alert kept centered on it and scaled with it.
local function place(name)
  if name == "TalkingHeadFrame" then GA.SPOTS[name][3] = talkingHeadSpot() end
  ns.GetModule("GameTools").PlaceSpot(name, GA.SPOTS[name], fitAlert)
end

-- Gives the talking head's spot the room the info strip needs at the new Text size, out of combat.
local function refitTalkingHead()
  ns.OutOfCombat(function() ns.SetMoverDefault("talkinghead", talkingHeadSpot()) end, "talking head spot")
end

-- Hides a frame's named art parts. Hidden, not faded: the frame's own
-- animation and alpha handling would bring a faded texture back.
local function hide(f, keys)
  for _, key in ipairs(keys) do
    if type(f[key]) == "table" and f[key].Hide then f[key]:Hide() end
  end
end

-- Loss of control --------------------------------------------------------------------------------

-- Loss of control in the theme: a flat panel, the icon cropped, the ability and time in the theme font.
function GA.SkinLossOfControl(f)
  hide(f, GA.LOC_ART)
  T.HudPanel(f, { alpha = 0.9 })
  if type(f.Icon) == "table" and f.Icon.SetTexCoord then T.Crop(f.Icon) end
  if type(f.AbilityName) == "table" then T.Text(f.AbilityName, "heading", false) end
  local time = f.TimeLeft
  if type(time) ~= "table" then return end
  for _, key in ipairs({ "NumberText", "SecondsText" }) do
    if type(time[key]) == "table" then T.Text(time[key], "label", false) end
  end
end

-- Talking head -----------------------------------------------------------------------------------

-- A string of the talking head, kept in a holder frame of its own (NameFrame.Name, TextFrame.Text), or nil.
local function headString(f, holder, key)
  local box = f[holder]
  return type(box) == "table" and type(box[key]) == "table" and box[key] or nil
end

-- The talking head's name in the accent and its text in the theme's text colour, the game's fade (the strings'
-- alpha) kept. The game colours both for each line from its texture kit, dark browns and black for the Horde,
-- Alliance and Neutral kits, made for the parchment that is faded here.
function GA.PaintTalkingHead(f)
  local name, text = headString(f, "NameFrame", "Name"), headString(f, "TextFrame", "Text")
  if name then T.Color(name, "accentText") end
  if text then T.Color(text, "text") end
end

-- Paints the talking head again after each line the game plays (it colours the strings anew every time).
local function watchTalkingHead(f)
  if type(f.PlayCurrent) ~= "function" or type(hooksecurefunc) ~= "function" then return end
  hooksecurefunc(f, "PlayCurrent", ns.Guard("hook PlayCurrent", GA.PaintTalkingHead))
end

-- The talking head in the theme: its parchment faded, a flat panel, the name and text in the theme font and colours.
function GA.SkinTalkingHead(f)
  if type(f.BackgroundFrame) == "table" then f.BackgroundFrame:SetAlpha(0) end
  T.Panel(f, { alpha = 0.92, shadow = true })
  local name, text = headString(f, "NameFrame", "Name"), headString(f, "TextFrame", "Text")
  if name then T.Text(name, "heading", false) end
  if text then T.Text(text, "label", false) end
  GA.PaintTalkingHead(f)
  watchTalkingHead(f)
end

-- True while the head sits on Vanguard's spot. While its move waits for a fight to end (a head the client calls
-- protected) it stays in the game's own container (and at a login in combat the spot does not exist yet): the
-- toasts then belong above it. Not while the client hides the head's anchoring.
local function headOnSpot(head)
  local _, relative = ns.PlainPoint(head, 1)
  return relative ~= nil and relative == _G["Vanguard_TalkingHeadFrameSpot"]
end

-- Lays the game's pop-up toasts out again without the talking head. The game stacks them above it while it is shown
-- and Edit Mode thinks it is still in its own spot, but Vanguard has moved it; so the toasts start from the base anchor
-- instead (the game's own chain, minus the talking head). Not while pins are paused: the head is then in the game's spot;
-- nor while the head is hidden, when the game's chain already skips it; nor while it has not reached its spot (its move waits for a fight to end).
function GA.ReanchorToasts(alerts)
  local head = _G.TalkingHeadFrame
  if ns.PinsPaused() or not (head and head:IsShown() and headOnSpot(head)) then return end
  local relative = alerts.baseAnchorFrame
  for _, sub in ipairs(alerts.alertFrameSubSystems or {}) do
    if sub.anchorFrame ~= _G.TalkingHeadFrame then
      local result = sub:AdjustAnchors(relative)
      if not result or type(result.IsInDefaultPosition) ~= "function" or result:IsInDefaultPosition() then relative = result end
    end
  end
end

-- Hooks the game's toast layout so a moved talking head does not carry the toasts to its spot.
local function watchToasts()
  local alerts = _G.AlertFrame
  if type(alerts) ~= "table" or type(alerts.UpdateAnchors) ~= "function" or type(hooksecurefunc) ~= "function" then return end
  hooksecurefunc(alerts, "UpdateAnchors", ns.Guard("hook UpdateAnchors", GA.ReanchorToasts))
end

-- Keeps the talking head from playing at all: the game shows it only from TALKINGHEAD_REQUESTED (TalkingHeadUI.lua
-- PlayCurrent), so with that event taken it never shows, in a fight too. Hiding a shown head from a hook instead would
-- lay out the game's bottom container from addon code, blocked in a fight while the extra action button is in it
-- (ManagedFrameSystem.lua OnHide). Its voice goes with it. Suppress still holds it hidden against Edit Mode's show
-- (which can come in a fight: then once the fight ends, DataBars hideHeld).
local function hideTalkingHead(f)
  f:UnregisterEvent("TALKINGHEAD_REQUESTED")
  ns.GetModule("DataBars").Suppress("TalkingHeadFrame")
end

-- The talking head, as chosen: moved and restyled, hidden, or left to the game. Done once at login:
-- on the 12.x engine the frame is part of the base UI (Blizzard_FrameXML), there from the start.
local function talkingHead(choice)
  local f = _G.TalkingHeadFrame
  if type(f) ~= "table" or choice == "game" then return end
  if choice == "hide" then return hideTalkingHead(f) end
  GA.SkinTalkingHead(f)
  ns.OutOfCombat(function() place("TalkingHeadFrame") end)
  watchToasts()
  T.OnChanged(refitTalkingHead)
end

-- Fonts and Hardcore death notices ----------------------------------------------------------

-- The game's size for a raid warning line (GameFontNormalHuge); the game scales it from there as the line comes and goes.
GA.WARNING_SIZE = T.GAME_TEXT.warning
-- The status texts the game draws in a font of its own: frame name -> font string key -> { the game's size, bold }.
-- The screenshot line (ActionStatus, GameFontNormalLarge) and the frame rate readout (FramerateFrame, SystemFont_Shadow_Med1).
GA.STATUS_TEXTS = {
  ActionStatus = { Text = { T.GAME_TEXT.status, true } },
  FramerateFrame = { Label = { T.GAME_TEXT.small }, FramerateText = { T.GAME_TEXT.small } },
}

-- Puts the theme font on a font string at the game's size (before Text size) and weight; its colour stays as the game has it.
-- Anything that is not a font string is left alone.
function GA.SetFont(fs, size, bold)
  if type(fs) ~= "table" or type(fs.SetFont) ~= "function" then return end
  local path, outline = T.Font(bold)
  fs:SetFont(path, T.ScaledSize(size), outline)
end

-- The screenshot status line and the frame rate readout in the theme font, now and after every theme change (a font or
-- Text size change); a frame the client lacks is skipped.
function GA.ThemeStatusText()
  for name, parts in pairs(GA.STATUS_TEXTS) do
    for key, spec in pairs(parts) do
      GA.SetFont(type(_G[name]) == "table" and _G[name][key], spec[1], spec[2])
    end
  end
  if not GA.watchingTheme then GA.watchingTheme = true T.OnChanged(GA.ThemeStatusText) end
end

-- The raid warning frame's newest message (the game numbers them as they come).
local function newestWarning(frame)
  local newest
  for _, fs in ipairs(frame:GetSortedMessages()) do
    if not newest or (fs.messageOrder or 0) > (newest.messageOrder or 0) then newest = fs end
  end
  return newest
end

-- A message was added: its line (the game reuses them, so also one that showed a death notice before) takes the theme
-- font at the game's size and is no longer a death notice.
function GA.OnWarning(frame)
  local fs = newestWarning(frame)
  if not fs then return end
  vgDeath[fs] = nil
  GA.SetFont(fs, GA.WARNING_SIZE, true)
end

-- The game showed a Hardcore death notice: it takes the theme's title font and its red (the
-- game still grows the line to its own height as it fades in).
function GA.OnWarningEvent(frame, event)
  local fs = event == "HARDCORE_DEATHS" and newestWarning(frame)
  if not fs then return end
  vgDeath[fs] = true
  T.ApplyRole(fs, "title")
  T.Color(fs, "bad")
end

-- Restyles the game's raid warning lines (every message), and with deaths set its Hardcore death notices
-- (HARDCORE_DEATHS, shown by the same frame). Post-hooks only: the game's own AddMessage and OnEvent still run.
local function watchWarnings(deaths)
  local f = _G.RaidWarningFrame
  if type(f) ~= "table" or type(f.GetSortedMessages) ~= "function" or type(hooksecurefunc) ~= "function" then return end
  hooksecurefunc(f, "AddMessage", ns.Guard("hook AddMessage", GA.OnWarning))
  if deaths then f:HookScript("OnEvent", ns.Guard("hook raid warning event", GA.OnWarningEvent)) end
end

-- Rares nearby -----------------------------------------------------------------------------------

-- Minimap marks of rares (and rare elites); treasures and the rest have others.
GA.RARE_ATLAS = { VignetteKill = true, VignetteKillElite = true }
-- The rares already announced this session, by their mark's GUID.
GA.seenRares = {}

-- The rare a minimap mark shows (its name), or nil for another mark, a dead one or a hidden one.
function GA.RareName(guid)
  local info = C_VignetteInfo.GetVignetteInfo(guid)
  if type(info) ~= "table" or ns.IsSecret(info.atlasName) or ns.IsSecret(info.name) or ns.IsSecret(info.isDead) then
    return nil
  end
  if GA.RARE_ATLAS[info.atlasName] and info.isDead ~= true then return info.name end
end

-- A mark came onto (or left) the minimap: a rare's, out of combat and new, is announced.
function GA.OnVignette(_, guid, onMinimap)
  if not GA.settings.rares or onMinimap ~= true or ns.IsSecret(guid) or GA.seenRares[guid] or ns.InCombat() then return end
  local name = GA.RareName(guid)
  if not name then return end
  GA.seenRares[guid] = true
  PlaySound(SOUNDKIT.RAID_WARNING)
  ns.Chat(ns.Format(L["Rare nearby: {name}"], { name = name }))
end

-- Low-health vignette ----------------------------------------------------------------------------

-- Health (0 = empty, 1 = full) and the vignette's strength there: full at 0, gone from half health up.
GA.VIGNETTE_CURVE = { { 0, 0.6 }, { 0.2, 0.4 }, { 0.5, 0 }, { 1, 0 } }

-- The events other than your health's own that move it: death, release, rising, and a new zone.
GA.VIGNETTE_EVENTS = { "PLAYER_DEAD", "PLAYER_ALIVE", "PLAYER_UNGHOST", "PLAYER_ENTERING_WORLD" }

-- A color curve that turns health (0 to 1) into a theme token's color, its opacity from `points`; nil where the client has none.
function GA.HealthCurve(points, token)
  local util = C_CurveUtil
  if type(util) ~= "table" or type(util.CreateColorCurve) ~= "function" or type(CreateColor) ~= "function" then return nil end
  local r, g, b = T.RGB(token)
  local curve = util.CreateColorCurve()
  for _, p in ipairs(points) do curve:AddPoint(p[1], CreateColor(r, g, b, p[2])) end
  return curve
end

-- The curve that turns health into the vignette's color and opacity, or nil where the client has none.
function GA.VignetteCurve()
  return GA.HealthCurve(GA.VIGNETTE_CURVE, "vignette")
end

-- The color object a curve gives for your health now (its numbers may be hidden, which a texture takes as they are), or nil where the client can't say.
function GA.HealthColor(curve)
  local get = _G.UnitHealthPercent
  if type(get) ~= "function" or not curve then return nil end
  local ok, color = pcall(get, "player", false, curve)
  if ok and type(color) == "table" and type(color.GetRGBA) == "function" then return color end
end

-- The color object for your health now through the vignette's curve.
function GA.VignetteColor()
  return GA.HealthColor(GA.curve)
end

-- The vignette's frame and its edge texture over the whole screen, made once and under the interface.
local function vignetteFrame()
  if GA.vignette then return GA.vignette end
  local f = CreateFrame("Frame", "Vanguard_LowHealthVignette", UIParent)
  f:SetAllPoints(UIParent)
  f:SetFrameStrata("BACKGROUND")
  f:EnableMouse(false)
  f.edge = f:CreateTexture(nil, "BACKGROUND")
  f.edge:SetAllPoints()
  f.edge:SetTexture(T.Texture("Vignette"))
  GA.vignette = f
  return f
end

-- Whether you are plainly dead or a ghost (a hidden answer counts as alive).
function GA.PlayerDead()
  local dead = type(UnitIsDeadOrGhost) == "function" and UnitIsDeadOrGhost("player")
  return not ns.IsSecret(dead) and dead == true
end

-- Tints the screen edge for your health now; hidden when it is off, you are dead or the client can't say.
function GA.UpdateVignette()
  local color = GA.VignetteColor()
  if not GA.settings.vignette or not color or GA.PlayerDead() then
    if GA.vignette then GA.vignette:Hide() end
    return
  end
  local f = vignetteFrame()
  f.edge:SetVertexColor(color:GetRGBA())
  f:Show()
end

-- Starts or stops the vignette after a change of its switch or of the accent colors; applied at once.
function GA.ApplyVignette()
  GA.curve = GA.settings.vignette and GA.VignetteCurve() or nil
  GA.UpdateVignette()
  GA.ApplyLowHealth()
end

-- State cues on the player frame (T.PlayCue; none with Reduce motion or the switch off) ---------------

-- Health (0 = empty, 1 = full) and the low-health ring's strength: full under 30 %, gone from 35 % up. The client
-- works it out through the curve, so a hidden health is never compared in Lua.
GA.LOW_CURVE = { { 0, 1 }, { 0.3, 1 }, { 0.35, 0 }, { 1, 0 } }

-- How far out the player frame's cue rings reach, in units.
GA.CUE_RING = 6

-- Your unit frame, or nil before it is made.
local function playerFrame()
  local frames = ns.GetModule("UnitFrames") and ns.GetModule("UnitFrames").frames
  return frames and frames.player
end

-- A fight starts: one pulse round the player frame's edge.
function GA.CombatCue()
  local f = playerFrame()
  if f then T.PlayCue(T.CueRing(f, "edge", "accent", GA.CUE_RING), "edge") end
end

-- Shows or clears the low-health ring: each piece in the client's color for your health (clear above the threshold).
local function paintLow(ring, color, on)
  for _, part in ipairs(ring) do part:SetShown(on) end
  if on then T.CueColor(ring, color:GetRGBA()) end
  T.LoopCue(ring, "slow", on)
end

-- The low-health ring breathes slowly while cues are on and you are alive. It and the combat-start ring are made
-- here, with the frame, and not in the fight.
function GA.UpdateLowHealth()
  local f = playerFrame()
  if not f then return end
  T.CueRing(f, "edge", "accent", GA.CUE_RING)
  local color = GA.HealthColor(GA.lowCurve)
  paintLow(T.CueRing(f, "low", nil, GA.CUE_RING), color, color ~= nil and T.CuesOn() and not GA.PlayerDead())
end

-- Builds the low-health curve (the "bad" color follows the theme) and looks at your health again.
function GA.ApplyLowHealth()
  GA.lowCurve = GA.HealthCurve(GA.LOW_CURVE, "bad")
  GA.UpdateLowHealth()
end

-- The vignette and the low-health ring, for your health now.
function GA.UpdateHealthViews()
  GA.UpdateVignette()
  GA.UpdateLowHealth()
end

-- Looks at the vignette and the low-health ring again whenever your health or your being alive changes; once.
function GA.WatchHealth()
  if GA.watching then return end
  GA.watching = true
  ns.OnUnit({ "UNIT_HEALTH", "UNIT_MAXHEALTH" }, GA.UpdateHealthViews, "player")
  for _, event in ipairs(GA.VIGNETTE_EVENTS) do ns.On(event, GA.UpdateHealthViews) end
end

-- Loss of control in the theme and on its spot, when the setting is on and the game has it.
local function lossOfControl(on)
  local loc = _G.LossOfControlFrame
  if not (on and type(loc) == "table") then return end
  GA.SkinLossOfControl(loc)
  ns.OutOfCombat(function() place("LossOfControlFrame") end)
end

-- Module entry point (Core/Modules.lua).
function GA.Enable(settings)
  GA.settings = settings
  GA.WatchHealth()
  ns.On("PLAYER_REGEN_DISABLED", GA.CombatCue)
  T.OnChanged(ns.Guard("low health ring", GA.ApplyLowHealth))
  GA.ApplyVignette()
  if type(C_VignetteInfo) == "table" then ns.On("VIGNETTE_MINIMAP_UPDATED", GA.OnVignette) end
  watchWarnings(settings.hardcore)
  GA.ThemeStatusText()
  lossOfControl(settings.lossOfControl)
  talkingHead(settings.talkingHead)
end
