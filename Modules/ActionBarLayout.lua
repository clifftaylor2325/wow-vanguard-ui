-- Action bar layout and visibility (UX round two). Each bar shows its own
-- number of buttons, wraps them into rows, sizes them, and is seen always,
-- on mouseover, only in combat, never, or while any condition of a checklist
-- holds (Core/Visibility.lua). Empty slots stay invisible unless
-- you are dragging a spell or item, so a new character sees no empty squares,
-- and they take no mouse, so blank bar space doesn't eat clicks.
-- While you drag, bars that fade on mouseover are revealed and bars shown on
-- conditions (In combat, a checklist) are shown (the latter only when the drag
-- starts out of combat), so every bar you can drop onto is visible. A Hidden
-- bar is not drawn but its keys still cast.
--
-- Secure frames: showing, hiding, sizing and placing bars and buttons happen
-- out of combat only (ns.OutOfCombat), and visibility is a secure state
-- driver the client runs itself, in combat too. Mouseover and empty slots
-- only change alpha, which is allowed in combat, and never animate, so
-- nothing moves when Reduce motion is on. An empty slot's mouse is the one
-- secure change on that path, and waits for combat to end.

local ADDON, ns = ...

-- Per-frame state kept off the game's frames (Core/Events.lua, ns.FrameState).
local vgHover = ns.FrameState("vgHover")

local AB = ns.GetModule("ActionBars")
local T, V = ns.Theme, ns.Visibility

-- True while you drag a spell or item (ACTIONBAR_SHOWGRID until HIDEGRID).
AB.grid = false
-- True while In combat bars are shown for a drag that started out of combat.
AB.dragShown = false

-- Layout ------------------------------------------------------------------------------

-- Bar n's button size in `settings`: its own when it is a number, else the shared size older profiles set.
function AB.BarSize(settings, n)
  local own = settings.bars[n].size
  return type(own) == "number" and own or settings.size
end

-- Bar n's button size with the settings in use.
function AB.ButtonSize(n)
  return AB.BarSize(AB.settings, n)
end

-- Places button i in a grid of perRow columns, step px apart.
local function placeButton(b, i, perRow, step)
  b:ClearAllPoints()
  b:SetPoint("TOPLEFT", ((i - 1) % perRow) * step, -math.floor((i - 1) / perRow) * step)
end

-- Sizes a bar to fit count buttons of size px, gap apart, in rows of perRow.
local function sizeBar(bar, count, perRow, size, gap)
  local cols, rows = math.min(count, perRow), math.ceil(count / perRow)
  bar:SetSize(cols * (size + gap) - gap, rows * (size + gap) - gap)
end

-- Sizes and places every button, gap apart; shows the first `buttons`, hides the rest.
local function layoutButtons(bar, s, size, gap)
  for i, b in ipairs(bar.vgButtons) do
    b:SetSize(size, size)
    AB.ThemeCountdown(b, size)
    placeButton(b, i, s.perRow, size + gap)
    b:SetShown(i <= s.buttons)
  end
end

-- Lays bar n out from its settings right now, its button size and gap rounded to whole
-- screen pixels at the bar's scale, so every button edge lands on a pixel. Only call out of combat. A bar
-- with more than one button to a row counts as horizontal, one button to a row as vertical: the attribute
-- tells a flyout's secure snippet which way to open (see AB.FLYOUT_PRE).
function AB.LayoutBar(n)
  local bar, s = AB.bars[n], AB.settings.bars[n]
  if not bar then return end
  local size, gap = T.PixelRound(bar, AB.ButtonSize(n)), T.PixelRound(bar, AB.settings.spacing)
  layoutButtons(bar, s, size, gap)
  sizeBar(bar, s.buttons, s.perRow, size, gap)
  bar:SetAttribute("orientation", s.perRow > 1 and "horizontal" or "vertical")
end

-- Lays every built bar out again after a scale change, then re-stacks what their heights, rounded to
-- the new pixel size, moved (T.OnScale runs it out of combat).
local function relayoutAll()
  for n in pairs(AB.bars) do AB.LayoutBar(n) end
  AB.RestackMoved()
end
T.OnScale(relayoutAll)

-- Lays bar n out again after a settings change, re-stacks the bottom bars
-- (bar 1 stays on top) and re-points the key bindings at the buttons it now
-- shows: now, or when combat ends (once per bar however many changes asked in the fight: a slider dragged there).
function AB.Layout(n)
  ns.OutOfCombat(function()
    AB.LayoutBar(n)
    AB.Restack()
    AB.ApplyBindings()
    AB.UpdateBackings()
  end, "action bar layout " .. tostring(n))
end

-- Visibility --------------------------------------------------------------------------

-- Bar n's visibility setting ("always" when it is unset or unknown).
function AB.Visibility(n)
  return V.Mode(AB.settings.bars[n].visibility)
end

-- Bar n's own secure visibility driver, from its setting and checklist; bar 1 also shows in a vehicle, a possess
-- or an override bar (V.Wake), where it holds the only buttons.
function AB.OwnDriver(n)
  local mode = AB.Visibility(n)
  return V.Driver(V.Wake(AB.bars[n], mode, V.State(mode, AB.settings.bars[n].showWhen)))
end

-- Alpha 0 for a bar that fades on mouseover while the mouse isn't over it
-- (unless you are dragging a spell or item), else 1. Alpha only, so it is safe in combat.
function AB.UpdateAlpha(n)
  local bar = AB.bars[n]
  if not bar then return end
  bar.vgReveal = AB.grid
  bar:SetAlpha(V.Alpha(bar))
end

-- Whether a driver hides its bar for good (a Hidden bar).
local function alwaysHides(driver)
  return driver == "hide"
end

-- Bar n's state driver: its own, or "show" for a bar shown on conditions while a drag that started out of
-- combat is under way, and for a Hidden bar while keybind mode is on (a bar can't be bound while it is undrawn).
function AB.Driver(n)
  local own = AB.OwnDriver(n)
  if AB.dragShown and V.Conditional(own) then return "show" end
  if AB.binding and alwaysHides(own) then return "show" end
  return own
end

-- The clause that hides a bar in a pet battle (the game's own bars hide then, and the pet battle bar
-- takes the bottom of the screen). Forever's vanilla content has no pet battles, so its bars go without it.
AB.PET_BATTLE_CLAUSE = "[petbattle] hide; "

-- What bar n's secure driver says: hidden in a pet battle on a client that has them, else the bar's own driver.
function AB.BarDriver(n)
  return (ns.IsForever() and "" or AB.PET_BATTLE_CLAUSE) .. AB.Driver(n)
end

-- Registers bar n's secure visibility driver, its state and mouse watching right now. A fading bar feels the
-- mouse move (to fade in) but takes no clicks, so clicks over its gaps and empty slots reach the world.
local function visibilityNow(n)
  local bar = AB.bars[n]
  if not bar then return end
  RegisterStateDriver(bar, "visibility", AB.BarDriver(n))
  V.ApplyNow(bar, AB.Visibility(n), AB.settings.bars[n].showWhen)
  bar:EnableMouse(V.Fades(bar))
  bar:SetMouseClickEnabled(false)
  AB.UpdateAlpha(n)
  AB.UpdateBackings()
end

-- Re-registers the visibility driver of every bar shown on conditions, and every Hidden bar (keybind mode shows
-- those), right now (out of combat only).
local function conditionalBarsNow()
  for n, bar in pairs(AB.bars) do
    local own = AB.OwnDriver(n)
    if V.Conditional(own) or alwaysHides(own) then RegisterStateDriver(bar, "visibility", AB.BarDriver(n)) end
  end
end

-- Applies bar n's visibility setting: now, or when combat ends (also on every
-- zone change while it checks In an instance).
function AB.ApplyVisibility(n)
  local bar = AB.bars[n]
  if bar then V.Track(bar, function() visibilityNow(n) end) end
  ns.OutOfCombat(function() visibilityNow(n) end)
end

-- Mouseover ---------------------------------------------------------------------------

-- The mouse came over a bar or one of its buttons: show it if it fades.
local function onEnter(frame)
  local bar = frame.vgBar or frame
  vgHover[bar] = true
  AB.UpdateAlpha(bar.vgIndex)
end

-- The mouse left a bar or button: fade the bar unless the mouse is still
-- over it (moving between buttons crosses the bar itself).
local function onLeave(frame)
  local bar = frame.vgBar or frame
  vgHover[bar] = bar:IsMouseOver() == true
  AB.UpdateAlpha(bar.vgIndex)
end

-- Watches the mouse over a bar and its buttons for mouseover fading.
function AB.WatchHover(bar)
  bar:SetScript("OnEnter", onEnter)
  bar:SetScript("OnLeave", onLeave)
  for _, b in ipairs(bar.vgButtons) do
    b:HookScript("OnEnter", onEnter)
    b:HookScript("OnLeave", onLeave)
  end
end

-- Empty slots -------------------------------------------------------------------------

-- A button is seen when it holds an action or the grid is up (while you
-- drag a spell or item). Seen changes its alpha, which paging in combat can
-- do, and takes the mouse, which a blank slot doesn't, so a click or a
-- right-drag camera turn over blank bar space reaches the world. The mouse is
-- a secure change: out of combat only, the latest state kept (one entry per button).
function AB.UpdateEmpty(b)
  local seen = (b.hasAction or AB.grid) and true or false
  b:SetAlpha(seen and 1 or 0)
  if b.vgSeen == seen then return end
  b.vgSeen = seen
  ns.OutOfCombat(function() b:EnableMouse(seen) end, b)
end

-- A drag started: out of combat, bars shown on conditions show (through the
-- out-of-combat path). A drag that starts in combat leaves secure
-- visibility alone.
local function showCombatBars()
  if ns.InCombat() then return end
  AB.dragShown = true
  ns.OutOfCombat(conditionalBarsNow)
end

-- The drag ended: bars shown for it get their own driver back
-- (after combat if it started meanwhile). Otherwise nothing secure changes.
local function restoreCombatBars()
  if not AB.dragShown then return end
  AB.dragShown = false
  ns.OutOfCombat(conditionalBarsNow)
end

-- Re-reads whether the mouse is over each bar and repaints its alpha, so a
-- mouseover bar revealed for a drag stays shown only if the mouse is on it.
local function refreshBarAlpha()
  for n, bar in pairs(AB.bars) do
    vgHover[bar] = bar:IsMouseOver() == true
    AB.UpdateAlpha(n)
  end
end

-- ACTIONBAR_SHOWGRID (on) and ACTIONBAR_HIDEGRID (off): shows or hides the
-- empty slots and reveals or restores the mouseover and In combat bars. Keybind mode keeps
-- the grid up, so a drag that ends during it hides nothing.
function AB.SetGrid(on)
  local shown = on or AB.binding == true
  AB.grid = shown
  for _, b in ipairs(AB.buttons) do
    AB.UpdateEmpty(b)
  end
  refreshBarAlpha()
  if shown then showCombatBars() else restoreCombatBars() end
end

-- Settings changes --------------------------------------------------------------------

-- Keys whose change re-lays a bar out; "visibility" (and its checklist) re-applies its driver.
local LAYOUT_KEYS = { buttons = true, perRow = true, size = true }

-- Applies a change to bar n's setting `key` from the options (deferred in combat).
function AB.SettingChanged(n, key)
  if LAYOUT_KEYS[key] then
    AB.Layout(n)
  elseif key == "visibility" or key == "showWhen" then
    AB.ApplyVisibility(n)
    ns.OutOfCombat(AB.UpdateBackings, "action bar backings")
  end
end

-- Bar backing ---------------------------------------------------------------------------------

-- How far (units) a bar's backing reaches out past its buttons.
AB.BACKING_PAD = T.SPACE.tight

-- Whether the bars wear a backing: the setting says "on", or says "auto" (the default) and the theme variant
-- (Classic look) or the Shield HUD look asks for it (the plinth under the bars).
function AB.WantsBacking()
  local mode = AB.settings.backing
  if mode == "on" or mode == "off" then return mode == "on" end
  return (T.Variant() or T.NO_VARIANT).barBacking == true or T.HudBacking()
end

-- Makes a bar's backing: a flat panel in the HUD look a level under the buttons, taking no mouse; a tool of the
-- look, so under Shield its corners take the shield cuts; the HUD surface, as the chat panel beside it. AB.PlaceBacking
-- anchors it.
local function makeBacking(bar)
  local f = CreateFrame("Frame", nil, bar)
  f:SetFrameLevel(math.max(0, bar:GetFrameLevel() - 1))
  f:SetAllPoints(bar)
  T.HudPanel(f, { role = "tool", surface = true })
  bar.vgBacking = f
  return f
end

-- The enabled stacked bar right under bar n (the next one with a higher number, as AB.StackPoint stacks them), or nil.
local function barBelow(n)
  for k = n + 1, #AB.settings.bars do
    local s = AB.settings.bars[k]
    if AB.InStack(k) and s and s.enabled then return k end
  end
end

-- Whether bar n stands at its spot in the stack, always shown: built, stacked, never dragged away, and not faded on
-- its own (the Calm HUD's Hide fades each bar under its own mouse, so each needs its own plate).
local function standsInStack(n)
  local bar = AB.bars[n]
  local placed = bar ~= nil and AB.InStack(n) and not ns.MoverSaved("bar" .. n)
  return placed and AB.Visibility(n) == "always" and not V.Fades(bar)
end

-- Bar n's width on the screen's units, or nil while the client hides it.
local function spanOf(n)
  local w = ns.PlainNumber(AB.bars[n]:GetWidth())
  return w and w * AB.bars[n]:GetScale()
end

-- Whether bar n's backing runs on under bar k: k is the stacked bar right under it (the two touch), both stand in
-- the stack and they are as wide, so one plinth covers both with no seam and no plate over another.
local function joins(n, k)
  if barBelow(n) ~= k or not (standsInStack(n) and standsInStack(k)) then return false end
  local a, b = spanOf(n), spanOf(k)
  return a ~= nil and b ~= nil and math.abs(a - b) < 0.01
end

-- Each built bar that carries a backing -> the last bar its backing covers: touching stacked bars share the top
-- one's (the bars under it carry none); every other bar covers itself.
local function backingRuns()
  local ends, owner = {}, nil
  for n = 1, #AB.settings.bars do
    if AB.bars[n] and owner and AB.InStack(n) and joins(ends[owner], n) then ends[owner] = n
    elseif AB.bars[n] then ends[n] = n
      if AB.InStack(n) then owner = n end
    end
  end
  return ends
end

-- The enabled stacked bar right above bar n (the next one with a lower number), or nil.
local function barAbove(n)
  for k = n - 1, 1, -1 do
    local s = AB.settings.bars[k]
    if AB.InStack(k) and s and s.enabled then return k end
  end
end

-- Whether bar n stands at its default spot: built and never dragged away.
local function atHome(n)
  return n ~= nil and AB.bars[n] ~= nil and not ns.MoverSaved("bar" .. n)
end

-- Whether stacked bars a and b touch: both stand at their spots in the stack (BAR_GAP is 0 there).
local function stackTouches(a, b)
  return atHome(a) and atHome(b) and AB.InStack(a) and AB.InStack(b)
end

-- Whether bars 4 and 5 stand side by side, AB.RIGHT_GAP apart, as the right edge gives them (bar 5 inside bar 4).
local function sideBySide()
  local bar4 = AB.settings.bars[4]
  return atHome(4) and atHome(5) and bar4 ~= nil and bar4.enabled == true
end

-- How far (units) the backing of bar n, which runs down to bar `last`, reaches past the bars on each side: AB.BACKING_PAD
-- all round, except where another bar's plate meets it. Touching stacked bars (unequal in width, or each its own plate)
-- keep their plates from overlapping: the upper plate stops at its bar's bottom and the lower plate's top one screen
-- pixel above its own, so their two edges are one line. Bars 4 and 5 split their gap, the right one's plate over the
-- left one's by a pixel.
local function backingPads(n, last)
  local pad, px = AB.BACKING_PAD, T.Pixel(AB.bars[n])
  local pads = { top = pad, bottom = pad, left = pad, right = pad }
  if stackTouches(last, barBelow(last)) then pads.bottom = 0 end
  if stackTouches(n, barAbove(n)) then pads.top = px end
  if n == 5 and sideBySide() then pads.right = AB.RIGHT_GAP / 2 end
  if n == 4 and sideBySide() then pads.left = AB.RIGHT_GAP / 2 + px end
  return pads
end

-- Shows bar n's backing (made when first wanted) from the top of bar n to the bottom of bar `last`, its pads out all
-- round (backingPads), or hides it.
local function placeBacking(n, last, shown)
  local bar, pads = AB.bars[n], backingPads(n, last)
  local f = bar.vgBacking or makeBacking(bar)
  f:ClearAllPoints()
  f:SetPoint("TOPLEFT", bar, "TOPLEFT", -pads.left, pads.top)
  f:SetPoint("BOTTOMRIGHT", AB.bars[last], "BOTTOMRIGHT", pads.right, -pads.bottom)
  f:SetShown(shown)
end

-- Shows or hides every bar's backing to match the setting and the theme: one plinth under each run of touching
-- stacked bars. Out of combat, since the bars are secure frames.
function AB.UpdateBackings()
  local on, ends = AB.WantsBacking(), backingRuns()
  for n, bar in pairs(AB.bars) do
    local last = ends[n]
    if (on and last) or bar.vgBacking then placeBacking(n, last or n, on and last ~= nil) end
  end
end
