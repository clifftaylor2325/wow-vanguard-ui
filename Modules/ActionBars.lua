-- Action bars: up to eight bars of secure action buttons in the theme.
-- Bar 1 pages like the default main bar (stances, vehicles, bonus bars,
-- Shift+number pages) through a secure state driver, so paging works in
-- combat. The default key bindings (ACTIONBUTTON1, MULTIACTIONBAR1BUTTON1,
-- ...) are pointed at these buttons, so your keys keep working.
--
-- Values the client may hide (Midnight secrets), like cooldown times, are
-- handed straight to the widgets and never compared or computed with.
--
-- Each bar has its own button count, row length, button size and
-- visibility; empty slots stay invisible unless you are dragging a spell
-- or item (Modules/ActionBarLayout.lua). The right-edge bars start off.
-- With the skinning library loaded, it skins the buttons instead (Core/Masque.lua).

local ADDON, ns = ...

local T = ns.Theme
local L = ns.L

local AB = ns.Module("ActionBars", {
  defaults = {
    hideBlizzard = true,
    lockButtons = true,
    backing = "auto",
    rangeTint = true,
    size = 38,
    spacing = 2,
    -- A macro's name along the bottom of its button, and the key text in the top corner (both live).
    macroNames = true,
    hotkeys = true,
    -- The letter layout of the Your keys picture: "auto" (the client locale's), "qwerty", "qwertz" or "azerty".
    keyLayout = "auto",
    -- Per bar: on/off, buttons shown, buttons per row, and visibility
    -- (always, mouseover, combat or hidden). A bar's own `size` wins over
    -- the shared size above once the player sets one. The right-edge bars
    -- (4 and 5) start off and show on mouseover when turned on (profiles
-- that already had them on keep Always: see keepOldRightBars).
    bars = {
      { enabled = true, buttons = 12, perRow = 12, visibility = "always" },
      { enabled = true, buttons = 12, perRow = 12, visibility = "always" },
      { enabled = true, buttons = 12, perRow = 12, visibility = "always" },
      { enabled = false, buttons = 12, perRow = 1, visibility = "mouseover" },
      { enabled = false, buttons = 12, perRow = 1, visibility = "mouseover" },
      { enabled = false, buttons = 12, perRow = 12, visibility = "always" },
      { enabled = false, buttons = 12, perRow = 12, visibility = "always" },
      { enabled = false, buttons = 12, perRow = 12, visibility = "always" },
    },
  },
})

-- Per bar: first action slot (bar 1 is paged instead), key binding prefix, and
-- either a default point or `stack` (stacked at the bottom center; see StackPoint).
local BARS = {
  { slot = 1, bind = "ACTIONBUTTON", stack = true },
  { slot = 61, bind = "MULTIACTIONBAR1BUTTON", stack = true },
  { slot = 49, bind = "MULTIACTIONBAR2BUTTON", stack = true },
  { slot = 25, bind = "MULTIACTIONBAR3BUTTON", point = { "RIGHT", "RIGHT", -4, 0 } },
  { slot = 37, bind = "MULTIACTIONBAR4BUTTON", point = { "RIGHT", "RIGHT", -46, 0 } },
  { slot = 145, bind = "MULTIACTIONBAR5BUTTON", stack = true },
  { slot = 157, bind = "MULTIACTIONBAR6BUTTON", stack = true },
  { slot = 169, bind = "MULTIACTIONBAR7BUTTON", stack = true },
}

-- The bottom stack starts this far up (over the data bars); the bars touch (BAR_GAP is 0, kept as the one
-- place to space the stack again).
local STACK_BASE, BAR_GAP = 24, 0

-- The page the game gives a special bar state, from the C_ActionBar getter `getter`; `fallback` (the
-- client's ActionBarType value) when the client has no such getter or it answers nothing plain.
function AB.StatePage(getter, fallback)
  local fn = C_ActionBar and C_ActionBar[getter]
  local page = type(fn) == "function" and ns.PlainNumber(fn())
  return page and page > 0 and math.floor(page) or fallback
end

-- The vehicle, override and temporary shapeshift pages on the 12.x engine (pages 13 to 15 are bars 6 to 8),
-- used when the client does not name them (AB.StatePage).
AB.FALLBACK_PAGES = { vehicle = 16, override = 18, shapeshift = 17 }

-- Bar 1's page for each state: vehicle/possess, override, shapeshift, then
-- Shift+number pages, then (on page 1 only, as the game's main bar does)
-- dragonriding and the class bonus bars (stances, stealth, forms). The vehicle, override and temporary
-- shapeshift pages are the game's own.
function AB.BuildPageDriver()
  local fallback = AB.FALLBACK_PAGES
  return "[vehicleui][possessbar] " .. AB.StatePage("GetVehicleBarIndex", fallback.vehicle)
    .. "; [overridebar] " .. AB.StatePage("GetOverrideBarIndex", fallback.override)
    .. "; [shapeshift] " .. AB.StatePage("GetTempShapeshiftBarIndex", fallback.shapeshift) .. "; "
    .. "[bar:2] 2; [bar:3] 3; [bar:4] 4; [bar:5] 5; [bar:6] 6; "
    .. "[bonusbar:5] 11; [bonusbar:1] 7; [bonusbar:2] 8; [bonusbar:3] 9; [bonusbar:4] 10; 1"
end
AB.PAGE_DRIVER = AB.BuildPageDriver()

-- Runs in the secure environment when the page changes: re-points each button, and closes a flyout's list
-- (the bar holds a frame reference to it from the flyout's wrap), as the game's does on ACTIONBAR_PAGE_CHANGED
-- (SpellFlyoutMixin:OnEvent in Blizzard_ActionBar/Shared/SpellFlyout.lua). A slot that now holds an action
-- takes the mouse here, since only secure code may do that in a fight (EnableMouse is a handle method in
-- Blizzard_RestrictedAddOnEnvironment/RestrictedFrames.lua and HasAction is in its environment, both clients).
-- It never takes the mouse off: AB.UpdateEmpty does that after the fight, so a drag's grid keeps its slots.
AB.ON_PAGE = [[
  local flyout = self:GetFrameRef("flyout")
  if flyout and flyout:IsShown() then flyout:Hide() end
  self:SetAttribute("page", newstate)
  for _, button in ipairs(newtable(self:GetChildren())) do
    local index = button:GetAttribute("index")
    if index then
      local action = (newstate - 1) * 12 + index
      button:SetAttribute("action", action)
      if HasAction(action) then button:EnableMouse(true) end
    end
  end
]]

-- The default action bar frames this module replaces (only those this client has).
local BLIZZARD_BARS = {
  "MainMenuBar", "MainActionBar", "MultiBarBottomLeft", "MultiBarBottomRight",
  "MultiBarRight", "MultiBarLeft", "MultiBar5", "MultiBar6", "MultiBar7",
}

-- Short names for the hotkey text: each modifier (Meta, the Mac's Command key, is "Cmd", since M is a mouse
-- button), a key by its whole name, and the numbered keys (BUTTON4 is M4, NUMPAD1 is N1); any other key as it is.
AB.KEY_SHORT = {
  mods = { SHIFT = "S", CTRL = "C", ALT = "A", META = "Cmd" },
  keys = {
    SPACE = "Sp", BACKSPACE = "Bs", MOUSEWHEELUP = "WU", MOUSEWHEELDOWN = "WD", CAPSLOCK = "Cap",
    PAGEUP = "PU", PAGEDOWN = "PD", INSERT = "Ins", DELETE = "Del", HOME = "Hm", END = "End",
    NUMPADPLUS = "N+", NUMPADMINUS = "N-", NUMPADMULTIPLY = "N*", NUMPADDIVIDE = "N/", NUMPADDECIMAL = "N.",
  },
  numbered = { { "^BUTTON(%d+)$", "M" }, { "^NUMPAD(%d+)$", "N" } },
}

AB.buttons = {}
AB.bars = {}
-- Where each stacked bar was last stacked (bar number -> its default y) and the stack's top then, so a
-- re-stack after a scale change moves only what the bars' new rounded heights moved (AB.RestackMoved).
AB.stacked, AB.stackedTop = {}, nil
-- The skinning group the action buttons are in, when the library is loaded.
AB.MASQUE = "Action bars"

-- Whether bar n is one of the bottom stack's bars (a bar dragged away still counts: its default spot is in the stack).
function AB.InStack(n)
  return BARS[n] ~= nil and BARS[n].stack == true
end

-- Whether bar n sits on the right edge of the screen (bars 4 and 5; the
-- stacked bottom bars have no fixed point).
function AB.RightEdge(n)
  local def = BARS[n]
  return def ~= nil and def.point ~= nil and def.point[1] == "RIGHT"
end

-- Profiles saved before bars had a visibility setting: a right-edge bar that
-- was already on keeps showing always. It is told apart by having no saved
-- visibility; a bar the player turns on later was saved with the default
-- (On mouseover) filled in, so it keeps that.
local function keepOldRightBars(saved)
  for n, barSettings in pairs(type(saved.bars) == "table" and saved.bars or {}) do
    if AB.RightEdge(n) and type(barSettings) == "table" and barSettings.enabled == true and barSettings.visibility == nil then
      barSettings.visibility = "always"
    end
  end
end
-- Profiles saved before the Centered layout hold the old button size (36) and
-- spacing (4) as values (ForeverUI 0.3.0 wrote every default in): once, put
-- them back to the new defaults, which match the data bars' new width. A stamp that is not a number (a
-- hand-edited file or a crafted string) counts as no stamp.
local function centeredSpacing(saved)
  local stamp = type(saved.layout) == "number" and saved.layout or 0
  if stamp >= 2 then return end
  if saved.size == 36 then saved.size = nil end
  if saved.spacing == 4 then saved.spacing = nil end
  saved.layout = 2
end

-- The most buttons a bar has, and the shared and per-bar limits the options sliders and the migration below
-- both read: button size and spacing in px, as { lowest, highest }.
AB.MAX_BUTTONS = 12
-- shared is the shared size's own range: the sizes setup's screen presets write (Pixel-perfect grows the
-- preset's 38 up to 62 on a 2880x1800 screen), wider than the per-bar slider's.
AB.LIMITS = { size = { 24, 48 }, shared = { 24, 64 }, spacing = { 0, 10 } }

-- Whether v is a number from lo to hi (NaN fails both comparisons, so it is out).
local function within(v, lo, hi)
  return type(v) == "number" and v >= lo and v <= hi
end

-- Whether v is a whole number of 1 up to the most buttons a bar has.
local function whole(v)
  return within(v, 1, AB.MAX_BUTTONS) and math.floor(v) == v
end

-- A bar's saved button count or buttons per row that is not a whole number of 1 to 12, or its size outside the
-- slider's limits (a hand-edited file or a crafted string), is dropped, so the defaults fill it in.
local function cleanBar(b)
  if not within(b.size, AB.LIMITS.size[1], AB.LIMITS.size[2]) then b.size = nil end
  if not whole(b.buttons) then b.buttons = nil end
  if not whole(b.perRow) then b.perRow = nil end
end

-- Cleans every saved bar. The settings may have no bars yet (before ns.Fill).
local function cleanBars(saved)
  for _, b in pairs(type(saved.bars) == "table" and saved.bars or {}) do
    if type(b) == "table" then cleanBar(b) end
  end
end

-- A saved shared button size outside the shared limits is dropped, so the default fills it in.
local function cleanSize(saved)
  local limits = AB.LIMITS.shared
  if saved.size ~= nil and not within(saved.size, limits[1], limits[2]) then saved.size = nil end
end

-- A saved spacing outside the slider's limits (a hand-edited file or a crafted string) is dropped,
-- so the default fills it in.
local function cleanSpacing(saved)
  local limits = AB.LIMITS.spacing
  if saved.spacing ~= nil and not within(saved.spacing, limits[1], limits[2]) then saved.spacing = nil end
end

-- Every upgrade of saved action bar settings, oldest first.
local function migrate(saved)
  keepOldRightBars(saved)
  centeredSpacing(saved)
  cleanBars(saved)
  cleanSize(saved)
  cleanSpacing(saved)
end
ns.Migrate("ActionBars", migrate)

-- Client API ----------------------------------------------------------------------------

-- The client's action function `name`: C_ActionBar's when it has one, else the global.
local function api(name)
  local fn = C_ActionBar and C_ActionBar[name]
  if type(fn) == "function" then
    return fn
  end
  return _G[name]
end

-- Calls an action API if the client has it; nil otherwise.
local function call(name, ...)
  local fn = api(name)
  if type(fn) == "function" then
    return fn(...)
  end
  return nil
end
-- Calls an action API by name, C_ActionBar's first, for the files that read slots (Your keys, key setup).
AB.CallAction = call

-- One key's short name, without its modifiers ("BACKSPACE" -> "Bs", "BUTTON4" -> "M4", "Q" -> "Q").
local function shortKeyName(key)
  local short = AB.KEY_SHORT
  if short.keys[key] then return short.keys[key] end
  for _, numbered in ipairs(short.numbered) do
    local n = key:match(numbered[1])
    if n then return numbered[2] .. n end
  end
  return key
end

-- A key binding shortened for the hotkey text ("SHIFT-1" -> "S1", "CTRL-BUTTON4" -> "CM4"): the modifiers
-- at its front one by one, then the key by its whole name, so a key named inside another stays whole.
function AB.ShortKey(key)
  if type(key) ~= "string" then return "" end
  local names, mods, mod, rest = AB.KEY_SHORT.mods, "", key:match("^(%u+)%-(.+)$")
  while mod and names[mod] do
    mods, key = mods .. names[mod], rest
    mod, rest = key:match("^(%u+)%-(.+)$")
  end
  return mods .. shortKeyName(key)
end

-- Updating a button ----------------------------------------------------------------------

-- Icon, or an empty slot when there is no action (see AB.UpdateEmpty).
local function updateIcon(b)
  local texture = call("GetActionTexture", b.action)
  b.hasAction = ns.IsSecret(texture) or texture ~= nil
  b.icon:SetTexture(texture)
  b.icon:SetShown(b.hasAction)
  AB.UpdateEmpty(b)
end

-- Whether an action uses up something you carry (a reagent, a potion).
local function usesUp(action)
  for _, name in ipairs({ "IsConsumableAction", "IsStackableAction" }) do
    local v = call(name, action)
    if not ns.IsSecret(v) and v == true then return true end
  end
  return false
end

-- A slot's use count: C_ActionBar.GetActionUseCount, else the older global
-- (on Forever only loaded with the game's deprecation fallbacks).
local function useCount(slot)
  local fn = C_ActionBar and C_ActionBar.GetActionUseCount
  if type(fn) == "function" then return fn(slot) end
  return call("GetActionCount", slot)
end

-- The client's own count text for a slot (charges of a spell, uses of an item), as its buttons print it;
-- false on a client without the call or when it answers nothing or an empty text (a hunter's Auto Shot, whose
-- ammo only the use count knows). The text may be secret: only SetText takes it, so a secret answer is
-- passed on untested.
local function displayCount(slot)
  local text = call("GetActionDisplayCount", slot)
  if ns.IsSecret(text) then return true, text end
  if text ~= nil and text ~= "" then return true, text end
  return false
end

-- Charges or item count: the client's own text when it has one; otherwise always for something that gets
-- used up (so running out shows 0, as the game's buttons do), else only above 1. A hidden count shows nothing.
local function updateCount(b)
  local found, text = displayCount(b.action)
  if found then return b.count:SetText(text) end
  local count = ns.PlainNumber(useCount(b.action))
  local shown = count ~= nil and (count > 1 or usesUp(b.action))
  b.count:SetText(shown and tostring(count) or "")
end

-- Whether this client sweeps action cooldowns from a duration object (12.x): then the numbers,
-- which may be hidden there, are never handed to SetCooldown, which refuses hidden values.
local function sweepsFromObject(b)
  return b.cooldown.SetCooldownFromDurationObject ~= nil and type(api("GetActionCooldownDuration")) == "function"
end

-- The cooldown sweep on an older client: plain start and duration go to the widget; hidden ones clear the sweep,
-- since SetCooldown takes no secret from the addon (FrameAPICooldownDocumentation: AllowedWhenUntainted).
local function sweepFromNumbers(b, start, length)
  if type(start) == "table" and not ns.IsSecret(start) then
    start, length = start.startTime, start.duration
  end
  if ns.IsSecret(start) or ns.IsSecret(length) then return b.cooldown:Clear() end
  ns.Quiet("bar cooldown", b.cooldown.SetCooldown, b.cooldown, start, length)
end

-- Whether the slot's cooldown info says a cooldown is running: isActive (never hidden) where the client has it,
-- else a plain duration above 0; true when it can't say, so isOnGCD decides as before.
local function sweepRunning(info)
  if type(info.isActive) == "boolean" and not ns.IsSecret(info.isActive) then return info.isActive end
  local length = ns.PlainNumber(info.duration)
  return length == nil or length > 0
end

-- Whether the sweep on the button is a real cooldown, not the global one, decided as a sweep starts: a read
-- with nothing running (the one at a global cooldown's end) keeps the answer of the sweep that is ending, so
-- its OnCooldownDone, before or after that read, never flashes a global cooldown. Only a plain isOnGCD false
-- is real; a new slot (a page, a stance) starts at no.
local function noteSweep(b, info)
  if b.sweepSlot ~= b.action then b.sweepSlot, b.realSweep = b.action, false end
  if type(info) ~= "table" or ns.IsSecret(info) then b.realSweep = false return end
  if not sweepRunning(info) then return end
  b.realSweep = not ns.IsSecret(info.isOnGCD) and info.isOnGCD == false
end

-- The cooldown sweep: the slot's duration object goes to the widget as is (no object: no sweep), or the
-- numbers on an older client. A call the client refuses leaves the sweep as it was and is kept for /vg errors.
-- The slot's cooldown is read once, for both the sweep and the ready flash.
local function updateCooldown(b)
  local start, length = call("GetActionCooldown", b.action)
  noteSweep(b, start)
  if not sweepsFromObject(b) then return sweepFromNumbers(b, start, length) end
  local duration = call("GetActionCooldownDuration", b.action)
  if duration == nil then return b.cooldown:Clear() end
  ns.Quiet("bar cooldown", b.cooldown.SetCooldownFromDurationObject, b.cooldown, duration)
end

-- Icon tint tokens, by state. Out of range wins over the others.
local TINT = { range = "outOfRange", power = "noPower", unusable = "unusable", ok = "white" }

-- Tints the icon for the button's range and usable state.
local function paintIcon(b)
  local tint = (b.outOfRange and AB.settings.rangeTint) and TINT.range or TINT[b.usable or "ok"]
  T.Tint(b.icon, tint)
end

-- "ok", "power" (not enough power) or "unusable". Secret answers count as usable.
local function usableState(slot)
  local usable, noPower = call("IsUsableAction", slot)
  if ns.IsSecret(usable) or usable then
    return "ok"
  end
  if not ns.IsSecret(noPower) and noPower then
    return "power"
  end
  return "unusable"
end

-- Dims an action that can't be used now; blue when it's for lack of power. Two usable events
-- come for most changes and each reaches every button, so an unchanged state paints nothing.
local function updateUsable(b)
  local state = usableState(b.action)
  if state == b.usable then return end
  b.usable = state
  paintIcon(b)
end

-- Range, from the client's range events where it has them (see the
-- Range section below), else asked directly: red only for a plain "out of range".
local function updateRange(b)
  local inRange = call("IsActionInRange", b.action)
  b.outOfRange = not ns.IsSecret(inRange) and inRange == false
  paintIcon(b)
end

-- True for a plain true (a secret counts as false).
local function isTrue(value)
  return not ns.IsSecret(value) and value == true
end

-- Highlights the action while it is current (casting, auto-attack...).
local function updateChecked(b)
  b:SetChecked(isTrue(call("IsCurrentAction", b.action)) or isTrue(call("IsAutoRepeatAction", b.action)))
end

-- Attack flash ----------------------------------------------------------------------------

-- How long an attacking button's flash stays on, then off (the game's ATTACK_BUTTON_FLASH_TIME), and its ticker.
AB.FLASH = { period = 0.4, key = "action bar flash" }

-- Whether a slot's action is attacking now, as the game's buttons decide: auto-attack while it is on, or an
-- auto-repeat (Auto Shot, Shoot) while it repeats. A hidden answer counts as no.
local function attacking(slot)
  local melee = isTrue(call("IsAttackAction", slot)) and isTrue(call("IsCurrentAction", slot))
  return melee or isTrue(call("IsAutoRepeatAction", slot))
end

-- Whether a flashing button's flash shows now: always with Reduce motion on (lit, not blinking), else on the lit beat.
local function flashLit()
  return T.Settings().reduceMotion == true or AB.flashOn == true
end

-- One beat: every flashing button's flash turns on or off together; the ticker stops once none flashes.
local function blink()
  AB.flashOn = not AB.flashOn
  local any = false
  for _, b in ipairs(AB.buttons) do
    any = any or b.flashing
    b.flash:SetShown(b.flashing and flashLit())
  end
  if any then return end
  AB.blinking = false
  ns.Every(AB.FLASH.key, nil)
end

-- Starts the beat, lit first, unless it is running.
local function startBlink()
  if AB.blinking then return end
  AB.blinking, AB.flashOn = true, true
  ns.Every(AB.FLASH.key, AB.FLASH.period, blink)
end

-- The attack flash over the icon while the button's action attacks (a texture of the button's own, so in combat too).
local function updateFlash(b)
  b.flashing = b.hasAction == true and attacking(b.action)
  if b.flashing then startBlink() end
  b.flash:SetShown(b.flashing and flashLit())
end

-- The checked highlight and the attack flash, which the same state events change.
local function updateState(b)
  updateChecked(b)
  updateFlash(b)
end

-- Shows the equipped-item ring (where Vanguard skins the button) while its action is an item you wear;
-- the client is asked only about a slot with an action, and a hidden answer counts as no.
local function updateEquipped(b)
  if not b.equipped then return end
  local on = b.hasAction and isTrue(call("IsEquippedAction", b.action))
  T.ShowInnerRing(b.equipped, b, "good", on)
end

-- The hotkey text from the binding this button answers to; none with Key text off.
local function updateHotkey(b)
  local key = AB.settings.hotkeys and GetBindingKey and GetBindingKey(b.binding)
  b.hotkey:SetText(AB.ShortKey(key))
end

-- The name the game prints on a slot's button (a macro's), or "" when the game says the action prints none. The
-- name may be hidden: only SetText takes it, so it is returned, never tested (`x and name or ""` tests it).
local function actionName(slot)
  local uses = call("UsesActionText", slot)
  if not ns.IsSecret(uses) and uses == false then return "" end
  local text = call("GetActionText", slot)
  if ns.IsSecret(text) or type(text) == "string" then return text end
  return ""
end

-- The macro name along the bottom: only with Macro names on and an action in the slot.
local function updateName(b)
  if AB.settings.macroNames and b.hasAction then return b.macroName:SetText(actionName(b.action)) end
  b.macroName:SetText("")
end

-- The count, macro name and hotkey texts.
local function updateLabels(b)
  updateCount(b)
  updateName(b)
  updateHotkey(b)
end

-- A button's action slot: on bar 1 without snippets, its ID on the page the
-- bar's driver last set; else the slot its action attribute names.
function AB.ActionSlot(b)
  local page = b.vgBar and b.vgBar.vgPaged and b.vgBar.vgPage
  if page then return (page - 1) * AB.MAX_BUTTONS + b:GetID() end
  return b:GetAttribute("action")
end

-- Everything on a button, for its current action slot.
function AB.UpdateButton(b)
  b.action = AB.ActionSlot(b)
  AB.UpdateGlow(b)
  updateIcon(b)
  updateLabels(b)
  updateCooldown(b)
  updateUsable(b)
  updateState(b)
  updateEquipped(b)
  AB.WatchRange(b)
end

-- Proc glow ----------------------------------------------------------------------------

-- The spell id on a button's action: a spell, or a macro the game says casts a spell (as its own
-- buttons do for the proc glow). Nil for items, other macros, empty or hidden.
function AB.ActionSpell(b)
  if type(GetActionInfo) ~= "function" or not b.action then return nil end
  local kind, id, subType = GetActionInfo(b.action)
  if ns.IsSecret(kind) or ns.IsSecret(id) or ns.IsSecret(subType) then return nil end
  if kind == "spell" or (kind == "macro" and subType == "spell") then return id end
  return nil
end

-- Whether the client says a spell is lit (proc'd) right now.
local function overlayed(spell)
  local overlayApi = _G.C_SpellActivationOverlay
  local check = type(overlayApi) == "table" and overlayApi.IsSpellOverlayed or _G.IsSpellOverlayed
  local lit = spell and type(check) == "function" and check(spell)
  return not ns.IsSecret(lit) and lit == true
end

-- Lights the accent glow on a button, breathing while it is lit (State cues; static with them off), or clears it.
local function lightGlow(b, on)
  T.ShowGlow(b.glow, on)
  T.LoopCue(b.glow, "breath", on)
end

-- Lights the accent glow while the button's spell is proc'd.
function AB.UpdateGlow(b)
  if b.glow then lightGlow(b, overlayed(AB.ActionSpell(b))) end
end

-- A proc started (on) or ended: light or clear every button with that spell.
local function onOverlay(on)
  return function(_, spell)
    for _, b in ipairs(AB.buttons) do
      if b.glow and not ns.IsSecret(spell) and AB.ActionSpell(b) == spell then lightGlow(b, on) end
    end
  end
end

-- Runs fn on every button.
local function each(fn)
  for _, b in ipairs(AB.buttons) do
    fn(b)
  end
end

-- Repaints every button's icon tint, for a change to "Red when out of range", and starts or stops the range
-- polling it needs on a client without range events.
function AB.RepaintIcons()
  each(paintIcon)
  AB.FollowRangeTint()
end

-- Repaints every button's macro name and key text, for a change to Macro names or Key text.
function AB.RepaintLabels()
  each(updateName)
  each(updateHotkey)
end

-- Lays every bar out again at the new Button spacing and re-stacks them: now, or when combat ends (secure frames).
function AB.SpacingChanged()
  ns.OutOfCombat(function()
    for n in pairs(AB.bars) do AB.LayoutBar(n) end
    AB.Restack()
  end, "action bar spacing")
end

-- Building ------------------------------------------------------------------------------

-- Whether a drag only copies the action to the cursor and leaves it on the bar: while an icon picker
-- (a new macro's) is open, as the game's own buttons do, so dragging a spell to it for its icon keeps it.
local function copiesOnly()
  return type(IsAnyIconSelectorPopupFrameShown) == "function" and IsAnyIconSelectorPopupFrameShown() == true
end

-- Drag an action off the button (Shift needed while buttons are locked); not in a fight, where the
-- client refuses moving actions from addon code.
local function onDragStart(b)
  if ns.InCombat() then return end
  if not AB.settings.lockButtons or (IsShiftKeyDown and IsShiftKeyDown()) then
    call("PickupAction", b.action, copiesOnly())
    AB.UpdateButton(b)
  end
end

-- Drop what's on the cursor onto the button (not in a fight, as above).
local function onReceiveDrag(b)
  if ns.InCombat() then return end
  call("PlaceAction", b.action)
  AB.UpdateButton(b)
end

-- The secure page driver for bar 1 re-points buttons; refresh when it does.
local function onAttributeChanged(b, name)
  if name == "action" then
    AB.UpdateButton(b)
  end
end

-- The icon, one screen pixel inside the border (set again after a scale change) and cropped past the baked-in edge.
-- With the skinning library loaded it places the icon itself, so Vanguard must not place it again.
local function addIcon(b)
  b.icon = b:CreateTexture(nil, "ARTWORK")
  if ns.Masque.Group(AB.MASQUE) then
    b.icon:SetAllPoints(b)
  else
    T.PixelInset(b.icon, b)
  end
  T.Crop(b.icon)
end

-- The macro name: along the bottom, centred, one line cut at the button's width, as the game's buttons print it.
local function addName(b)
  b.macroName = T.Text(b:CreateFontString(nil, "OVERLAY"), "small", "white")
  b.macroName:SetPoint("BOTTOMLEFT", 2, 2)
  b.macroName:SetPoint("BOTTOMRIGHT", -2, 2)
  b.macroName:SetJustifyH("CENTER")
  b.macroName:SetWordWrap(false)
end

-- The attack flash: a wash over the icon, above it and under the texts, hidden until the action attacks.
local function addFlash(b)
  b.flash = b:CreateTexture(nil, "ARTWORK", nil, 1)
  b.flash:SetAllPoints(b.icon)
  b.flash:SetTexture(T.WHITE)
  T.Tint(b.flash, "attackFlash")
  b.flash:Hide()
end

-- The count (bottom right, white) and hotkey (top right, light gray, one line cut at the button's width) texts.
local function addTexts(b)
  b.count = T.Text(b:CreateFontString(nil, "OVERLAY"), "small")
  b.count:SetPoint("BOTTOMRIGHT", -2, 2)
  T.Color(b.count, "white")
  b.hotkey = T.Text(b:CreateFontString(nil, "OVERLAY"), "small")
  b.hotkey:SetPoint("TOPLEFT", 2, -2)
  b.hotkey:SetPoint("TOPRIGHT", -2, -2)
  b.hotkey:SetJustifyH("RIGHT")
  b.hotkey:SetWordWrap(false)
  T.Color(b.hotkey, "text2")
end

-- The client's cooldown numbers keep off the last second and a half.
local function skipShortCountdown(cd)
  if ns.Client.Has("cooldownMin") then cd:SetMinimumCountdownDuration(1500) end
end

-- A button under this many units wide gets the aura timers' small countdown font: the plain one is
-- wider than its icon with minute values.
AB.SMALL_BUTTON = 30

-- The client's cooldown numbers on a button in the theme's font (they show when the game's "Show numbers
-- for cooldowns" option is on), sized to the button: the small timer font on a small one.
function AB.ThemeCountdown(b, size)
  local fs = ns.Client.Has("countdownText") and b.cooldown:GetCountdownFontString()
  if fs then T.Text(fs, size < AB.SMALL_BUTTON and "auraTimerSmall" or "cooldown", "white") end
end

-- The count, hotkey and macro name texts.
local function addLabels(b)
  addTexts(b)
  addName(b)
end

-- The cooldown sweep over the icon, and the flash when a real cooldown ends (State cues).
local function addCooldown(b)
  b.cooldown = CreateFrame("Cooldown", nil, b, "CooldownFrameTemplate")
  b.cooldown:SetAllPoints(b.icon)
  skipShortCountdown(b.cooldown)
  T.ReadyFlash(b, b.cooldown, function(button) return button.realSweep == true end)
end

-- The icon, attack flash, count, macro name, hotkey, cooldown and checked highlight on a button.
local function addRegions(b)
  addIcon(b)
  addFlash(b)
  addLabels(b)
  addCooldown(b)
  b.glow = T.Glow(b, 6)
  b:SetCheckedTexture(T.WHITE)
  T.Tint(b:GetCheckedTexture(), "checked")
  if not ns.Masque.Group(AB.MASQUE) then b.equipped = T.InnerRing(b) end
end

-- The mouse came over a button: the tooltip of the action in the slot it shows
-- now (b.action follows bar 1's page, the action attribute may not), and the
-- client's UpdateTooltip hook refreshes it while it stays up. An empty slot shows none.
local function showTooltip(b)
  GameTooltip_SetDefaultAnchor(GameTooltip, b)
  if GameTooltip:SetAction(b.action) then
    b.UpdateTooltip = showTooltip
    GameTooltip:Show()
  else
    b.UpdateTooltip = nil
    GameTooltip:Hide()
  end
end

-- The mouse left a button: its tooltip goes.
local function hideTooltip(b)
  b.UpdateTooltip = nil
  GameTooltip:Hide()
end

-- Secure attributes: click to use the action in a slot, and, as the game's own
-- buttons do, cast on yourself, your focus or the unit under the mouse while
-- the self-cast, focus-cast or mouseover-cast modifier is held.
local function wireAttributes(b, action, index)
  b:SetAttribute("type", "action")
  b:SetAttribute("action", action)
  b:SetAttribute("index", index)
  b:SetAttribute("checkselfcast", true)
  b:SetAttribute("checkfocuscast", true)
  b:SetAttribute("checkmouseovercast", true)
end

-- Scripts: click on either edge of the press (the wrap's snippet picks the edge: release for the mouse, the
-- key-down setting for a key; see AB.FLYOUT_PRE), drag to move actions, the tooltip. The client flips a
-- CheckButton's check on each click, so PostClick puts it back to the truth, as the game's own action
-- buttons do (ActionButtonTemplate.xml PostClick -> UpdateState); SetChecked is safe in a fight.
local function wireScripts(b)
  b:RegisterForClicks("AnyUp", "AnyDown")
  b:SetScript("PostClick", ns.Guard("action button check", updateChecked))
  b:RegisterForDrag("LeftButton", "RightButton")
  b:SetScript("OnDragStart", onDragStart)
  b:SetScript("OnReceiveDrag", onReceiveDrag)
  b:SetScript("OnAttributeChanged", onAttributeChanged)
  b:SetScript("OnEnter", showTooltip)
  b:SetScript("OnLeave", hideTooltip)
end

-- Secure attributes and scripts of a button.
local function wireButton(b, action, index)
  wireAttributes(b, action, index)
  wireScripts(b)
end

-- Hands a button and its regions to the skinning library, when it is loaded.
local function addToMasque(b)
  local regions = { Icon = b.icon, Flash = b.flash, Cooldown = b.cooldown, Count = b.count, Name = b.macroName, HotKey = b.hotkey,
    Checked = b:GetCheckedTexture() }
  ns.Masque.Add(AB.MASQUE, b, regions, "Action")
end

-- One secure action button on a bar (sized and placed by AB.LayoutBar), in
-- Vanguard's button skin, or the library's when it is loaded.
local function createButton(bar, n, index, def)
  local name = string.format("Vanguard_Bar%dButton%d", n, index)
  local b = CreateFrame("CheckButton", name, bar, "SecureActionButtonTemplate")
  b.binding, b.vgBar = def.bind .. index, bar
  if not ns.Masque.Group(AB.MASQUE) then T.Button(b, "icon") end
  addRegions(b)
  addToMasque(b)
  wireButton(b, def.slot + index - 1, index)
  AB.WrapFlyout(b)
  AB.buttons[#AB.buttons + 1] = b
  return b
end

-- Height of bar k's button grid in UIParent's units: its rows of its own button size (else the shared
-- size), the size and the gap rounded to whole screen pixels as AB.LayoutBar sizes the bar (against
-- the built bar, or UIParent before it is built), times the scale you gave the bar (ns.MoverLook), so
-- the bar stacked above it starts on its top edge at any UI scale and at any scale of its own.
local function barHeight(settings, barSettings, k)
  local f = AB.bars[k] or UIParent
  local size, gap = T.PixelRound(f, AB.BarSize(settings, k)), T.PixelRound(f, settings.spacing)
  local scale = ns.MoverLook("bar" .. k)
  return (math.ceil(barSettings.buttons / barSettings.perRow) * (size + gap) - gap) * scale
end

-- Width of bar k's button grid in UIParent's units, rounded and scaled as barHeight is: its columns
-- (the buttons it has, at most its buttons per row) of its own button size.
local function barWidth(settings, barSettings, k)
  local f = AB.bars[k] or UIParent
  local size, gap = T.PixelRound(f, AB.BarSize(settings, k)), T.PixelRound(f, settings.spacing)
  local columns = math.min(barSettings.buttons, barSettings.perRow)
  return (columns * (size + gap) - gap) * ns.MoverLook("bar" .. k)
end

-- Half of bar 1's width in UIParent's units (0 while bar 1 is off or the module is): the vehicle exit button
-- sits beside it.
function AB.Bar1HalfWidth()
  local bar1 = AB.settings and AB.settings.bars[1]
  if not (bar1 and bar1.enabled) then return 0 end
  return barWidth(AB.settings, bar1, 1) / 2
end

-- Half the widest bottom-stack bar's width that stands in its own spot, in UIParent's units (0 with none on, or the
-- module off): what stands between the keep's frames (Core/HudLayout.lua ns.KeepSpread). A bar you dragged away
-- takes its width with it; one left in the stack with its own bigger buttons counts.
---@return number
function AB.StackHalfWidth()
  local half = 0
  for n, barSettings in ipairs(AB.settings and AB.settings.bars or {}) do
    if AB.InStack(n) and barSettings.enabled and not ns.MoverSaved("bar" .. n) then
      half = math.max(half, barWidth(AB.settings, barSettings, n) / 2)
    end
  end
  return half
end

-- Bar 1's default height above the screen's bottom while bar 1 or the module is off: its spot in the default stack
-- (bars 1 to 3 on), as the vehicle exit's spot always assumed.
AB.BAR1_DEFAULT_Y = 100

-- Bar 1's default height above the screen's bottom in UIParent's units, as the bottom stack places it (the bars
-- under it lift it): the vehicle exit button rises with it.
function AB.Bar1Y()
  local bar1 = AB.settings and AB.settings.bars[1]
  if not (bar1 and bar1.enabled) then return AB.BAR1_DEFAULT_Y end
  return AB.StackPoint(1, AB.settings)[4]
end

-- The width of the bottom stack's first bar in UIParent's units (0 before the module has its
-- settings), for frames that keep clear of it.
---@return number
function AB.StackWidth()
  local bar1 = AB.settings and AB.settings.bars[1]
  return bar1 and barWidth(AB.settings, bar1, 1) or 0
end

-- Moves the vehicle exit button's default spot to clear bar 1's current width, beside its current height.
local function fitVehicleExit()
  ns.GetModule("SpecialBars").FitExit(AB.Bar1HalfWidth(), AB.Bar1Y())
end

-- The room between the right-edge bars and the screen's edge, and between the two.
AB.RIGHT_GAP = 4

-- The default point of a bar that is not in the bottom stack: its own spot, except bar 5, which sits
-- one bar 4's width (and a gap) inside bar 4 while that bar is on, whatever its button size or rows.
local function rightPoint(n, settings)
  local bar4 = settings.bars[4]
  if n ~= 5 or not (bar4 and bar4.enabled) then return BARS[n].point end
  return { "RIGHT", "RIGHT", -(2 * AB.RIGHT_GAP + barWidth(settings, bar4, 4)), 0 }
end

-- Default point for stacked bar n: every enabled stacked bar with a higher
-- number sits below it, so bar 1 is always the top row. The stack is part of the
-- block under your frames (Core/Layout.lua, HudLift).
function AB.StackPoint(n, settings)
  local y = STACK_BASE
  for k = #BARS, n + 1, -1 do
    local barSettings = settings.bars[k]
    if BARS[k].stack and barSettings and barSettings.enabled then
      y = y + barHeight(settings, barSettings, k) + BAR_GAP
    end
  end
  return { "BOTTOM", "BOTTOM", 0, y, underFrames = true }
end

-- Where the bottom stack ends: the top edge of its highest bar (bar 1 while it is on), in units
-- up from the screen's bottom, or the stack's base with no stacked bar on.
---@param settings table the ActionBars settings
---@return number
function AB.StackTop(settings)
  return AB.StackPoint(0, settings)[4] - BAR_GAP
end

-- The coordinate that changes when a bar's default point does: a bottom bar's y, a right-edge bar's x.
local function moveKey(point)
  return point[1] == "RIGHT" and point[3] or point[4]
end

-- Bar n's default point now: its place in the bottom stack, or its spot on the right edge.
local function defaultPoint(n, settings)
  return BARS[n].stack and AB.StackPoint(n, settings) or rightPoint(n, settings)
end

-- Gives bar n its default point now, unless that is where it was last put; says whether it moved.
-- The bar moves there unless you dragged it somewhere (a saved position wins).
local function restackBar(n)
  local point = defaultPoint(n, AB.settings)
  if moveKey(point) == AB.stacked[n] then return false end
  AB.stacked[n] = moveKey(point)
  ns.SetMoverDefault("bar" .. n, point)
  return true
end

-- Places the HUD layout's frames again when the width the keep stands its frames out with changed (AB.StackHalfWidth).
local function refitLayout()
  local half = AB.StackHalfWidth()
  if half == AB.stackedHalf then return end
  AB.stackedHalf = half
  ns.RefitHudLayout()
end

-- Re-stacks the bottom bars after a bar's buttons, rows or size changed: each stacked bar whose
-- default point moved gets it, the cast bar follows the stack's top and the HUD layout the stack's width.
-- Only call out of combat.
function AB.Restack()
  for n in pairs(AB.bars) do restackBar(n) end
  AB.stackedTop = AB.StackTop(AB.settings)
  ns.GetModule("CastBars").FitPlayer()
  fitVehicleExit()
  refitLayout()
end

-- Re-stacks after a scale change only what the bars' new rounded heights moved, the cast bar following
-- only when the stack's top did. Placing a frame (ns.SetMoverDefault) rounds every pixel-sized frame
-- again (T.Rescale), which runs T.OnScale's listeners, so a re-stack that placed something every time
-- would run this without end. The stack's width is remembered for the HUD layout's refit (AB.Restack): this runs at
-- the build and after the movers' own re-anchor (Core/Movers.lua), which put the layout's frames at spots worked out
-- for it. Nothing to do while the module is off (no settings, no bars).
function AB.RestackMoved()
  if not AB.settings then return end
  for n in pairs(AB.bars) do restackBar(n) end
  AB.stackedHalf = AB.StackHalfWidth()
  fitVehicleExit()
  local top = AB.StackTop(AB.settings)
  if top == AB.stackedTop then return end
  AB.stackedTop = top
  ns.GetModule("CastBars").FitPlayer()
end

-- The bar's actionpage changed (bar 1 without snippets): its buttons show that page's slots.
function AB.OnBarPage(bar, name, value)
  if name ~= "actionpage" then return end
  bar.vgPage = tonumber(value)
  for _, b in ipairs(bar.vgButtons) do AB.UpdateButton(b) end
end

-- Bar 1 on a client that can't run secure snippets: the driver sets the bar's
-- own actionpage (no snippet), and each button, its index as its ID, reads it
-- from the bar when clicked, so stances, forms and Shift+number still page in
-- a fight. Out of combat (ns.Client.WhenSnippetsKnown); undoes the snippet paging.
function AB.PageWithoutSnippets(bar)
  if bar.vgPaged then return end
  bar.vgPaged = true
  UnregisterStateDriver(bar, "page")
  bar:SetAttribute("_onstate-page", nil)
  for i, b in ipairs(bar.vgButtons) do b:SetID(i) b:SetAttribute("useparent-actionpage", true) end
  bar:HookScript("OnAttributeChanged", AB.OnBarPage)
  RegisterAttributeDriver(bar, "actionpage", AB.PAGE_DRIVER)
end

-- Bar 1 pages through a secure state driver and a snippet, or, on a client
-- that can't run snippets, through its own actionpage (decided once the probe answers).
local function addPaging(bar)
  ns.Client.WhenSnippetsKnown(function(worked) if worked == false then AB.PageWithoutSnippets(bar) end end)
  if bar.vgPaged then return end
  bar:SetAttribute("_onstate-page", AB.ON_PAGE)
  RegisterStateDriver(bar, "page", AB.PAGE_DRIVER)
end

-- One bar: a secure header holding all twelve buttons (the layout shows as
-- many as the bar's settings ask for), movable in unlock mode, starting at
-- `point` (its place in the bottom stack, or its fixed default).
local function createBar(n, def, point)
  local bar = CreateFrame("Frame", "Vanguard_Bar" .. n, UIParent, "SecureHandlerStateTemplate")
  bar.vgIndex, bar.vgButtons, bar.vgCalm, bar.vgWake = n, {}, "bars", n == 1
  for i = 1, AB.MAX_BUTTONS do bar.vgButtons[i] = createButton(bar, n, i, def) end
  AB.bars[n] = bar
  AB.LayoutBar(n)
  if n == 1 then addPaging(bar) end
  AB.WatchHover(bar)
  AB.ApplyVisibility(n)
  ns.Mover(bar, "bar" .. n, ns.Format(L["Action bar {n}"], { n = n }), point)
  return bar
end

-- Key bindings ------------------------------------------------------------------------

local bindingOwner

-- Whether a pet battle is on (or opening): the game's pet battle bar owns the number keys then.
local function inPetBattle()
  return AB.petBattleOpening == true or (C_PetBattles ~= nil and C_PetBattles.IsInBattle() == true)
end

-- The button a key's click names: the key's own (AB.KEY_BUTTON) once the button's click is wrapped, so its snippet
-- tells the key from the mouse; LeftButton before that, or on a client that runs no snippets.
local function keyButton(b)
  return b.vgFlyoutWrapped and AB.KEY_BUTTON or "LeftButton"
end

-- Points every default action binding at the matching Vanguard button
-- (only buttons the bar's layout shows: a button the layout hides gets no override, so its key goes back to the
-- game's own command, which still casts that slot from the game's hidden bar). Override bindings are cleared and
-- rebuilt; protected, so out of combat. In a pet battle none are set, so the
-- keys reach the game's own pet battle abilities.
function AB.ApplyBindings()
  bindingOwner = bindingOwner or CreateFrame("Frame")
  ClearOverrideBindings(bindingOwner)
  for _, b in ipairs(inPetBattle() and {} or AB.buttons) do
    for _, key in ipairs(b:IsShown() and { GetBindingKey(b.binding) } or {}) do
      SetOverrideBindingClick(bindingOwner, false, key, b:GetName(), keyButton(b))
    end
  end
  each(updateHotkey)
end

-- Blizzard bars ------------------------------------------------------------------------

local hiddenParent

-- Hides a default bar for good by parenting it to a hidden frame.
local function hideBlizzard(name)
  local f = _G[name]
  if type(f) ~= "table" or not f.SetParent then
    return
  end
  hiddenParent = hiddenParent or CreateFrame("Frame")
  hiddenParent:Hide()
  f:SetParent(hiddenParent)
  ns.EditModeReplaced(f)
end

-- Whether Vanguard stands in for the game's vehicle bar (OverrideActionBar, shown in a vehicle or on an override bar
-- with art of its own): bar 1 is on (it pages to the vehicle's abilities) and Vanguard's vehicle exit button is wanted
-- (Modules/SpecialBars.lua), so hiding the game's bar never takes its Leave button away with nothing in its place.
local function holdsVehicle(settings)
  local exit = ns.ModuleWanted("SpecialBars") and ns.Settings("SpecialBars", ns.GetModule("SpecialBars").defaults).vehicleExit == true
  return exit and settings.bars[1].enabled == true
end

-- Hides the game's bars (the buttons get their events from shared frames, which stay as they are), its vehicle bar
-- too when Vanguard stands in for it.
local function hideBlizzardBars(settings)
  for _, name in ipairs(BLIZZARD_BARS) do hideBlizzard(name) end
  if holdsVehicle(settings) then hideBlizzard("OverrideActionBar") end
end

-- Events ------------------------------------------------------------------------------

-- Refreshes buttons showing a given action slot (or all with no slot).
local function onSlotChanged(_, slot)
  for _, b in ipairs(AB.buttons) do
    if slot == nil or slot == 0 or b.action == slot then
      AB.UpdateButton(b)
    end
  end
end

-- Range ------------------------------------------------------------------------------
-- Clients with C_ActionBar.EnableActionRangeCheck push range changes as
-- ACTION_RANGE_CHECK_UPDATE; older ones are asked five times a second.

-- True when the client pushes range changes for action slots.
local function rangeEvents()
  return C_ActionBar and type(C_ActionBar.EnableActionRangeCheck) == "function"
end

-- Asks the client to report range changes for the button's slot (or checks range now). When the
-- slot changes (a page, a stance), the old slot's watch is turned off, one off for each on as
-- Blizzard's buttons do, and the tint is asked for the new slot instead of kept from the old.
function AB.WatchRange(b)
  if not rangeEvents() then return updateRange(b) end
  if b.rangeSlot == b.action then return end
  if b.rangeSlot then ns.Quiet("bar range check", C_ActionBar.EnableActionRangeCheck, b.rangeSlot, false) end
  b.rangeSlot = b.action
  ns.Quiet("bar range check", C_ActionBar.EnableActionRangeCheck, b.action, true)
  updateRange(b)
end

-- ACTION_RANGE_CHECK_UPDATE: red when the slot checks range and is out of it.
local function onRangeUpdate(_, slot, inRange, checksRange)
  for _, b in ipairs(AB.buttons) do
    if b.action == slot then
      b.outOfRange = not ns.IsSecret(checksRange) and checksRange == true and not ns.IsSecret(inRange) and inRange == false
      paintIcon(b)
    end
  end
end

-- Without range events: re-check every button five times a second.
local function pollRange()
  ns.Every("action bar range", 0.2, function() each(updateRange) end)
end

-- Polls range while "Red when out of range" is on and the client sends no range events; stops otherwise. Run at
-- enable and whenever the setting changes, so turning it on needs no reload.
function AB.FollowRangeTint()
  if AB.settings.rangeTint and not rangeEvents() then return pollRange() end
  ns.Every("action bar range", nil)
end

-- What you carry or wear changed: item counts, and whether an item can be used.
local function refreshCarried()
  each(updateCount)
  each(updateUsable)
end

-- An icon may have changed (a form's attack icon, a macro, a spell that morphs).
local function refreshIcons()
  each(updateIcon)
end

-- Whether a button's slot holds a macro (a hidden answer counts as no).
local function holdsMacro(b)
  local kind = call("GetActionInfo", b.action)
  return not ns.IsSecret(kind) and kind == "macro"
end

-- A macro button's cooldown and usable state read afresh: an edited macro may cast another spell, and
-- the sweep it had belonged to the old one, so its real-or-global answer starts again.
local function repaintMacro(b)
  if not holdsMacro(b) then return end
  b.sweepSlot = nil
  updateCooldown(b)
  updateUsable(b)
end

-- Macros were edited: their icons and names, and the cooldown and usable state of the macro buttons.
local function refreshMacros()
  refreshIcons()
  each(updateName)
  each(repaintMacro)
end

-- Repaints coalesced to one per frame ----------------------------------------------------

-- The parts asked to repaint on the next frame (AB.dirty: part -> true), and what each part repaints.
AB.dirty = {}
local REPAINTS = { cooldown = updateCooldown, usable = updateUsable, state = updateState }
-- The repaint order, fixed, so a fight's bursts (every cast) make no table: each part asked for is taken off
-- AB.dirty just before it repaints, so a part asked for again by its own repaint (or by a later part's) waits for
-- the next frame, and one asked for by an earlier part's repaint still repaints in this one.
AB.REPAINT_ORDER = { "cooldown", "usable", "state" }

-- Repaints every part asked for since the last frame, each on every button once.
local function repaint()
  local parts = AB.dirty
  for _, part in ipairs(AB.REPAINT_ORDER) do
    if parts[part] then
      parts[part] = nil
      each(REPAINTS[part])
    end
  end
end

-- An event handler that repaints `part` on the next frame: the client sends the usable, cooldown and state events
-- in bursts (two usable events for most changes), so a burst repaints each button once.
local function repaintSoon(part)
  return function()
    AB.dirty[part] = true
    ns.Soon("action bar repaint", repaint)
  end
end

-- Equipment changed: icons of equipped items, then counts and usability.
local function onEquipment()
  refreshIcons()
  refreshCarried()
  each(updateEquipped)
end

-- A pet battle opens (true) or closes (false): the keys go back to the game's pet battle bar, or to
-- Vanguard's buttons (a pet battle cannot start in a fight, so this rarely waits).
local function onPetBattle(opening)
  return function()
    AB.petBattleOpening = opening
    ns.OutOfCombat(AB.ApplyBindings, "action bar keys")
  end
end

-- Event -> what it refreshes.
local EVENTS = {
  -- One handler per event; most refresh one part of every button.
  PLAYER_ENTERING_WORLD = function() each(AB.UpdateButton) end,
  ACTIONBAR_SLOT_CHANGED = onSlotChanged,
  -- One cooldown event: the client fires both for a cast, and its own action
  -- buttons follow ACTIONBAR_UPDATE_COOLDOWN alone. These repaint on the next frame, once per burst.
  ACTIONBAR_UPDATE_COOLDOWN = repaintSoon("cooldown"),
  ACTIONBAR_UPDATE_USABLE = repaintSoon("usable"),
  SPELL_UPDATE_USABLE = repaintSoon("usable"),
  ACTIONBAR_UPDATE_STATE = repaintSoon("state"),
  -- Auto-attack and auto-repeat starting and stopping: the attack flash (and the checked highlight).
  PLAYER_ENTER_COMBAT = repaintSoon("state"),
  PLAYER_LEAVE_COMBAT = repaintSoon("state"),
  START_AUTOREPEAT_SPELL = repaintSoon("state"),
  STOP_AUTOREPEAT_SPELL = repaintSoon("state"),
  -- What the game's own buttons also follow: items you carry or wear, forms,
  -- macros, and spells whose icon or charges change.
  BAG_UPDATE_DELAYED = refreshCarried,
  PLAYER_EQUIPMENT_CHANGED = onEquipment,
  UPDATE_SHAPESHIFT_FORM = refreshIcons,
  UPDATE_MACROS = refreshMacros,
  SPELL_UPDATE_ICON = refreshIcons,
  SPELL_UPDATE_CHARGES = function() each(updateCount) end,
  UPDATE_BINDINGS = function() ns.OutOfCombat(AB.ApplyBindings, "action bar keys") end,
  PET_BATTLE_OPENING_START = onPetBattle(true),
  PET_BATTLE_CLOSE = onPetBattle(false),
  ACTION_RANGE_CHECK_UPDATE = onRangeUpdate,
  SPELL_ACTIVATION_OVERLAY_GLOW_SHOW = onOverlay(true),
  SPELL_ACTIVATION_OVERLAY_GLOW_HIDE = onOverlay(false),
  ACTIONBAR_SHOWGRID = function() AB.SetGrid(true) end,
  ACTIONBAR_HIDEGRID = function() AB.SetGrid(false) end,
}

-- Setup ---------------------------------------------------------------------------------

-- The point bar n is built at: its place in the bottom stack (remembered, so the re-stack after the
-- build moves only what the built bars' own rounding changed) or its own default spot.
local function buildPoint(n, settings)
  local point = defaultPoint(n, settings)
  AB.stacked[n] = moveKey(point)
  return point
end

-- Builds every enabled bar and takes over the default bindings. The stack is placed again once the
-- bars exist, since a scaled bar's height rounds to its own pixels only then.
local function build(settings)
  for n, def in ipairs(BARS) do
    local barSettings = settings.bars[n]
    if barSettings and barSettings.enabled then createBar(n, def, buildPoint(n, settings)) end
  end
  AB.RestackMoved()
  if settings.hideBlizzard then hideBlizzardBars(settings) end
  AB.ApplyBindings()
  each(AB.UpdateButton)
  AB.UpdateBackings()
end

-- Module entry point (Core/Modules.lua): build out of combat, then listen.
function AB.Enable(settings)
  AB.settings = settings
  ns.OutOfCombat(function() build(settings) end)
  AB.WatchFlyouts()
  for event, fn in pairs(EVENTS) do
    ns.On(event, fn)
  end
  AB.FollowRangeTint()
  ns.OnUnit("UNIT_INVENTORY_CHANGED", refreshCarried, "player")
  T.OnChanged(function() ns.OutOfCombat(AB.UpdateBackings, "action bar backings") end)
  ns.OnMoverPlaced(function(key) if key:match("^bar%d$") then ns.OutOfCombat(AB.UpdateBackings, "action bar backings") end end)
end
