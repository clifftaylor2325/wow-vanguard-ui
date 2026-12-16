-- Postcard: one press takes a clean picture into the game's Screenshots folder (on by default; its switch is on the
-- Modules page). Take a postcard hides the whole UI for the moment of the shot and lays a slim caption along the
-- bottom of the screen: your name, level, class, zone and the date. Clean UI shot keeps your UI with the same caption
-- but blanks chat, your gold on the info strip and the names on your unit frames. The buttons are under General →
-- Layout, the keys under Vanguard in the game's Key Bindings window, and /vg postcard [ui] does the same. Out of combat
-- only: a fight that starts brings everything back at once, and so does the shot finishing (or PC.WAIT seconds, if the
-- game never says it finished).

local ADDON, ns = ...

local L = ns.L
local T, O = ns.Theme, ns.Options

local PC = ns.Module("Postcard", { defaults = {}, live = true })

O.MODULE_INFO.Postcard = { L["Postcard"], L["One press takes a clean picture with a caption, or your UI with chat, gold and names hidden."] }

-- The longest the UI stays hidden waiting for the game to say the shot is taken (seconds), and the caption's height
-- (units).
PC.WAIT, PC.HEIGHT = 2, 28
-- The buttons the keys in the game's Key Bindings window click (Bindings.xml names them).
PC.KEY, PC.UI_KEY = "Vanguard_PostcardKey", "Vanguard_PostcardUIKey"

_G["BINDING_NAME_CLICK " .. PC.KEY .. ":LeftButton"] = L["Take a postcard"]
_G["BINDING_NAME_CLICK " .. PC.UI_KEY .. ":LeftButton"] = L["Clean UI shot"]

-- The caption -------------------------------------------------------------------------------------------

-- The date in the computer's time ("13 Dec 2026"), or "" on a client without date().
local function today()
  return type(_G.date) == "function" and tostring(_G.date("%d %b %Y")) or ""
end

-- The caption's words: name, level, class, zone and date, those the client gives.
function PC.CaptionText()
  local level, class = ns.PlainNumber(UnitLevel("player")), ns.PlainText(UnitClass("player"))
  local who = ns.Format(L["Level {level} {class}"], { level = level or "?", class = class or "" })
  local parts = { ns.PlainText(UnitName("player")) or "", who, GetZoneText() or "", today() }
  local out = {}
  for _, part in ipairs(parts) do
    if not ns.IsSecret(part) and part ~= "" then out[#out + 1] = ns.Literal(part) end
  end
  return table.concat(out, "  ·  ")
end

-- The caption strip along the bottom of the screen, made once. It has no parent, so it still shows while the UI is
-- hidden, at the UI's scale.
local function build()
  local cap = T.Panel(CreateFrame("Frame", "Vanguard_Postcard"), { accent = true })
  cap:SetFrameStrata("FULLSCREEN_DIALOG")
  cap.text = T.Text(cap:CreateFontString(nil, "OVERLAY"), "label", "gold")
  cap.text:SetPoint("CENTER")
  cap:Hide()
  return cap
end

-- Sets the caption's words, size and place for the shot.
local function dress(cap)
  cap:SetScale(ns.PlainNumber(UIParent:GetEffectiveScale()) or 1)
  cap.text:SetText(PC.CaptionText())
  cap:SetSize(cap.text:GetStringWidth() + 2 * T.SPACE.section, PC.HEIGHT)
  cap:ClearAllPoints()
  cap:SetPoint("BOTTOM", UIParent, "BOTTOM", 0, T.SPACE.section)
end

-- What a clean UI shot blanks ------------------------------------------------------------------------------

-- Adds the names on Vanguard's unit frames and raid tiles to out.
local function addNames(out)
  local UF, RF = ns.GetModule("UnitFrames"), ns.GetModule("RaidFrames")
  for _, f in pairs(UF and UF.frames or {}) do out[#out + 1] = f.name end
  for _, b in ipairs(RF and RF.buttons or {}) do out[#out + 1] = b.name end
end

-- The regions that carry private words: the chat windows (their text, tabs and boxes), the info strip's gold
-- blocks and the names on Vanguard's unit frames and raid tiles.
local function privateRegions()
  local out = {}
  for i = 1, ns.PlainNumber(_G.NUM_CHAT_WINDOWS) or 0 do
    for _, part in ipairs({ "", "Tab", "EditBox" }) do out[#out + 1] = _G["ChatFrame" .. i .. part] end
  end
  local IS = ns.GetModule("InfoStrip")
  for _, key in ipairs({ "gold", "goldrate", "ahgold" }) do out[#out + 1] = IS and IS.fonts and IS.fonts[key] end
  addNames(out)
  return out
end

-- Blanks the private regions, keeping each one's opacity to give back (in PC.blanked, never on the frame).
local function blank()
  PC.blanked = {}
  for _, region in pairs(privateRegions()) do
    PC.blanked[region] = region:GetAlpha()
    region:SetAlpha(0)
  end
end

-- Gives every blanked region its opacity back.
local function unblank()
  for region, alpha in pairs(PC.blanked or {}) do region:SetAlpha(alpha) end
  PC.blanked = nil
end

-- Taking the shot --------------------------------------------------------------------------------------

-- Brings everything back after a shot (or at a fight): the UI's opacity, the blanked regions, the caption hidden.
function PC.Restore()
  if not PC.busy then return end
  if PC.busy == "world" then UIParent:SetAlpha(PC.uiAlpha or 1) end
  unblank()
  PC.caption:Hide()
  PC.busy = nil
end

-- The shot itself, a frame after the UI is out of the way (the game draws the change first); if the game never says
-- it finished, everything comes back after PC.WAIT seconds, unless a later shot has begun by then (PC.shot counts them).
local function snap()
  if not PC.busy then return end
  local shot = PC.shot
  Screenshot()
  ns.Witness("33.1171")
  C_Timer.After(PC.WAIT, ns.Guard("postcard wait", function()
    if PC.shot == shot then PC.Restore() end
  end))
end

-- Takes the UI out of the shot by its opacity, never by hiding it: UIParent:Hide() from addon code would run every
-- shown game window's OnHide with Vanguard's taint on it (and is refused in a fight); a fade to 0 runs no script.
function PC.HideUI()
  PC.uiAlpha = ns.PlainNumber(UIParent:GetAlpha()) or 1
  UIParent:SetAlpha(0)
end

-- Takes a postcard: "world" (the UI hidden) or "ui" (chat, gold and names blanked), with the caption; the options
-- window closes first. Refused in a fight, while another is being taken, and while the module is off.
function PC.Take(mode)
  if not ns.ModuleLive("Postcard") then return ns.Chat(L["Postcard is off (/vg > Modules)."]) end
  if ns.InCombat() then return ns.Chat(L["Postcards wait until the fight is over."]) end
  if PC.busy then return end
  O.Hide()
  PC.shot = (PC.shot or 0) + 1
  PC.busy, PC.caption = mode, PC.caption or build()
  dress(PC.caption)
  PC.caption:Show()
  if mode == "world" then PC.HideUI() else blank() end
  C_Timer.After(0, ns.Guard("postcard shot", snap))
end

-- /vg postcard [ui]: a postcard, or with ui a clean UI shot.
function PC.Command(rest)
  PC.Take(rest:lower():match("^ui") and "ui" or "world")
end

-- The buttons the keys click; made once, at load, so the keys work from the first frame.
do
  local world = CreateFrame("Button", PC.KEY, UIParent)
  world:SetScript("OnClick", ns.Guard("key postcard", function() PC.Take("world") end))
  local ui = CreateFrame("Button", PC.UI_KEY, UIParent)
  ui:SetScript("OnClick", ns.Guard("key clean ui shot", function() PC.Take("ui") end))
end

-- Module entry point (Core/Modules.lua): the shot finishing, failing, or a fight starting brings everything back.
function PC.Enable(_, scope)
  scope:On("SCREENSHOT_SUCCEEDED", PC.Restore)
  scope:On("SCREENSHOT_FAILED", PC.Restore)
  scope:On("PLAYER_REGEN_DISABLED", PC.Restore)
end

-- The module going off mid-session: anything hidden comes back.
function PC.Disable()
  PC.Restore()
end
