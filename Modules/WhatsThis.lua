-- What's this?: one press (the button under General → Layout, its key under Vanguard in the game's Key Bindings
-- window, or /vg what) and, out of combat, the mouse points instead of clicking: hover a frame Vanguard places, or a
-- game window it restyles, and an accent outline goes round it while a card beside the pointer says what it is and
-- which part of Vanguard draws it. A click opens Vanguard's options at that part's settings, a right-click unlocks
-- the frames to move it, and Escape, a second press of the key or a click on nothing ends it. A fight ends it at once.
-- Nothing is changed by pointing: the screen is covered by one plain frame of Vanguard's own that takes the clicks,
-- and what lies under the pointer is found by asking each frame whether the mouse is over it.

local ADDON, ns = ...

local L = ns.L
local T, O = ns.Theme, ns.Options

local WT = ns.Module("WhatsThis", { defaults = {}, live = true })

O.MODULE_INFO.WhatsThis = { L["What's this?"], L["Point at anything on screen to see what it is and open its settings."] }

-- How often the card follows the pointer (seconds), the card's width, and how far it sits from the pointer (units).
WT.EVERY, WT.WIDTH, WT.OFFSET = 0.05, 280, 16
-- The button the key in the game's Key Bindings window clicks (Bindings.xml names it).
WT.KEY = "Vanguard_WhatsThisKey"

BINDING_HEADER_VANGUARD = "Vanguard"
_G["BINDING_NAME_CLICK " .. WT.KEY .. ":LeftButton"] = L["What's this?"]

-- Whether the mouse is over a frame that shows. A game frame's answers may be secret (its anchoring held by the
-- client): such a frame counts as not under the mouse, and a forbidden one is never asked.
local function under(f)
  if type(f) ~= "table" or type(f.IsMouseOver) ~= "function" then return false end
  if type(f.IsForbidden) == "function" and ns.IsTrue(f:IsForbidden()) then return false end
  return ns.IsTrue(f:IsVisible()) and ns.IsTrue(f:IsMouseOver())
end

-- A frame's size on screen (its area at its scale), or nil when the client hides it.
local function area(f)
  local w, h = ns.PlainNumber(f:GetWidth()), ns.PlainNumber(f:GetHeight())
  local s = ns.PlainNumber(f:GetEffectiveScale())
  if not (w and h and s) then return nil end
  return w * h * s * s
end

-- The movable frame under the mouse, as a hit: the smallest of them, so a bar wins over the strip it sits on.
local function moverHit()
  local best, bestArea
  for _, m in ipairs(ns.MoverList()) do
    local f = ns.MoverFrame(m.key)
    local a = under(f) and area(f)
    if a and (not bestArea or a < bestArea) then best, bestArea = { key = m.key, label = m.label, frame = f }, a end
  end
  return best
end

-- The game window Vanguard restyles (Modules/Windows.lua's registry) under the mouse, as a hit, or nil.
local function windowHit()
  local GW = ns.GetModule("Windows")
  for _, name in ipairs(GW and GW.ORDER or {}) do
    local f = _G[name]
    if under(f) then return { window = name, frame = f } end
  end
end

-- What lies under the mouse: an open game window first (it stands over the HUD), else a movable frame, else nil.
function WT.Hit()
  return windowHit() or moverHit()
end

-- The words for a hit: { title, what it is, who draws it, what a click does }.
function WT.Words(hit)
  if hit.window then
    return { L["A game window"], L["The game's own window, restyled by Vanguard."], L["Its look: Game windows."], L["Click: its settings · Escape: done"] }
  end
  local owner = ns.MoverOwner(hit.key)
  local info = owner and O.MODULE_INFO[owner]
  local who = owner and ns.Format(L["Drawn by Vanguard: {module}."], { module = O.ModuleTitle(owner) }) or L["Drawn by Vanguard."]
  return { hit.label, info and info[2] or "", who, L["Click: its settings · Right-click: move it"] }
end

-- One line of the card, under `above` (the card's top when nil), wrapping in the card's width.
local function cardLine(card, above, role, color)
  local fs = T.Text(card:CreateFontString(nil, "OVERLAY"), role, color)
  fs:SetWidth(WT.WIDTH - 2 * T.SPACE.col)
  fs:SetJustifyH("LEFT")
  if above then fs:SetPoint("TOPLEFT", above, "BOTTOMLEFT", 0, -T.SPACE.tight) else fs:SetPoint("TOPLEFT", T.SPACE.col, -T.SPACE.col) end
  return fs
end

-- The card that follows the pointer: a raised panel with the title, what it is, who draws it, and the click hint.
local function buildCard(cover)
  local card = T.Panel(CreateFrame("Frame", nil, cover), { raised = true, shadow = true })
  card:SetWidth(WT.WIDTH)
  card.lines = { cardLine(card, nil, "title") }
  card.lines[2] = cardLine(card, card.lines[1], "label", "text")
  card.lines[3] = cardLine(card, card.lines[2], "label", "muted")
  card.lines[4] = cardLine(card, card.lines[3], "small", "accent")
  card:Hide()
  return card
end

-- The line across the top that says how the mode works.
local function buildHint(cover)
  local hint = T.Panel(CreateFrame("Frame", nil, cover), { raised = true })
  hint.text = T.Text(hint:CreateFontString(nil, "OVERLAY"), "label", "text")
  hint.text:SetPoint("CENTER")
  hint.text:SetText(L["What's this? Point at anything. Click opens its settings, right-click moves it, Escape ends."])
  hint:SetSize(hint.text:GetStringWidth() + 2 * T.SPACE.pad, T.ROW.height + T.SPACE.gap)
  hint:SetPoint("TOP", 0, -T.SPACE.section * 2)
  return hint
end

-- The cover's clicks, and its ends: a hide (Escape closes it as the game's windows close, ns.CloseOnEscape) ends pointing.
local function takeClicks(cover)
  cover:EnableMouse(true)
  cover:SetScript("OnMouseUp", ns.Guard("click what's this", function(_, button) WT.Click(button) end))
  cover:SetScript("OnHide", ns.Guard("hide what's this", function() WT.Ended() end))
  ns.CloseOnEscape(cover)
end

-- The cover over the whole screen that takes the clicks while pointing, with its outline, card and hint; made once.
local function buildCover()
  local cover = CreateFrame("Frame", "Vanguard_WhatsThis", UIParent)
  cover:SetAllPoints(UIParent)
  cover:SetFrameStrata("FULLSCREEN_DIALOG")
  takeClicks(cover)
  cover.outline = T.Panel(CreateFrame("Frame", nil, cover), { accent = true, noBg = true })
  cover.card, cover.hint = buildCard(cover), buildHint(cover)
  cover:Hide()
  return cover
end

-- Puts the card beside the pointer, on the side with room, kept on the screen.
local function placeCard(card)
  local x, y = GetCursorPosition()
  local scale = UIParent:GetEffectiveScale()
  x, y = x / scale, y / scale
  local left = x + WT.OFFSET + WT.WIDTH > UIParent:GetWidth()
  card:ClearAllPoints()
  card:SetPoint(left and "TOPRIGHT" or "TOPLEFT", UIParent, "BOTTOMLEFT", left and x - WT.OFFSET or x + WT.OFFSET, math.max(y - WT.OFFSET, card:GetHeight()))
end

-- Fills the card with a hit's words, sized to them.
local function fillCard(card, words)
  local height = 2 * T.SPACE.col
  for i, fs in ipairs(card.lines) do
    fs:SetText(words[i])
    height = height + fs:GetStringHeight() + (i > 1 and T.SPACE.tight or 0)
  end
  card:SetHeight(height)
end

-- Shows what is under the pointer now: the outline round it and the card, or neither over nothing.
local function show(hit)
  local cover = WT.cover
  cover.outline:SetShown(hit ~= nil)
  cover.card:SetShown(hit ~= nil)
  if not hit then return end
  cover.outline:ClearAllPoints()
  cover.outline:SetAllPoints(hit.frame)
  fillCard(cover.card, WT.Words(hit))
  placeCard(cover.card)
end

-- The ticker's work while pointing: what is under the mouse now.
function WT.Tick()
  if not WT.active then return end
  WT.hit = WT.Hit()
  show(WT.hit)
end

-- Starts pointing: refused in a fight (the cover would take the clicks the fight needs) and while the module is off.
function WT.Start()
  if not ns.ModuleLive("WhatsThis") then return ns.Chat(L["What's this? is off (Modules page)."]) end
  if ns.InCombat() then return ns.Chat(L["What's this? waits until the fight is over."]) end
  O.Hide()
  WT.cover = WT.cover or buildCover()
  WT.active = true
  WT.cover:Show()
  WT.Tick()
end

-- Ends pointing (the cover's hide runs WT.Ended).
function WT.Stop()
  if WT.cover then WT.cover:Hide() end
end

-- The cover went (Escape, a click, a fight): nothing is pointed at.
function WT.Ended()
  WT.active, WT.hit = false, nil
end

-- The key's press: starts pointing, or ends it.
function WT.Toggle()
  if WT.active then return WT.Stop() end
  WT.Start()
end

-- Opens the options at a hit's settings: a game window's page, else the first setting of the module that draws it,
-- else that module's switch on the Modules page, else the Layout part of General (where frames are moved).
function WT.OpenFor(hit)
  if hit.window then return O.Show("windows") end
  local owner = ns.MoverOwner(hit.key)
  local found = owner and O.ModuleHit(owner)
  if found then return O.OpenHit(found) end
  O.Show(owner and "modules" or "general")
  if owner then O.JumpToModule(owner) else O.JumpTo(L["Move frames"]) end
end

-- A click while pointing: left opens the settings of what is under the pointer, right unlocks the frames to move it;
-- either ends pointing, as does a click on nothing.
function WT.Click(button)
  local hit = WT.Hit()
  WT.Stop()
  if not hit then return end
  if button == "RightButton" and not hit.window then return ns.Unlock() end
  WT.OpenFor(hit)
end

-- The button the key clicks; made once, at load, so the key works from the first frame.
do
  local key = CreateFrame("Button", WT.KEY, UIParent)
  key:SetScript("OnClick", ns.Guard("key what's this", function() WT.Toggle() end))
end

-- Module entry point (Core/Modules.lua): the cover is made at the first press; a fight ends it, and so does the module
-- going off (the scope stops the ticker; WT.Disable hides the cover).
function WT.Enable(_, scope)
  scope:Every("what's this", WT.EVERY, WT.Tick)
  scope:On("PLAYER_REGEN_DISABLED", WT.Stop)
end

-- The module going off mid-session: pointing ends.
function WT.Disable()
  WT.Stop()
end
