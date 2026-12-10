-- A refresh-window glow on the game's Cooldown Manager (#252): when a tracked
-- aura has less than a set share of its time left (30 % unless you change it),
-- its icon gets the accent glow ring. It does not need the game's pandemic
-- flag, which many spells (heal-over-time spells especially) lack. Off by
-- default. The glow only decorates the game's own item; nothing is copied.
-- Remaining time can be secret in combat, so it is never compared: where the
-- client can evaluate the aura's duration object against a curve, the result
-- goes straight to the glow's opacity; otherwise plain numbers are used out of
-- combat, and with neither the glow stays off (no error). Static: no fade.
-- An item whose aura id is itself secret gets no glow: the client takes a
-- hidden id only from its own code and raises an error for an addon's.

local ADDON, ns = ...

local T = ns.Theme

-- The glow rings, kept off the game's items (Core/Events.lua, ns.FrameState).
local vgGlow = ns.FrameState("vgGlow")

local CG = ns.Module("CooldownGlow", { defaults = { glow = false, percent = 30 }, live = true })
-- The share (per cent) the glow can be set to: the options slider's and /vg cdmglow's limits.
CG.PERCENT = { min = 10, max = 60 }

-- The rows whose items can track an aura (the buff row, the essential and utility rows).
CG.VIEWERS = { "BuffIconCooldownViewer", "EssentialCooldownViewer", "UtilityCooldownViewer" }
-- How often the glows are looked at again (seconds).
CG.EVERY = 0.25

-- Time left ---------------------------------------------------------------------------------

-- A curve that gives 1 while less than percent of the time is left and 0 after, or nil where the client has no curves.
function CG.Curve(percent)
  local util = C_CurveUtil
  if type(util) ~= "table" or type(util.CreateCurve) ~= "function" then return nil end
  local curve = util.CreateCurve()
  if curve.SetType and Enum and Enum.LuaCurveType then curve:SetType(Enum.LuaCurveType.Step) end
  curve:AddPoint(0, 1)
  curve:AddPoint(percent / 100, 0)
  curve:AddPoint(1, 0)
  return curve
end

-- The aura a Cooldown Manager item tracks (its id and unit), or nil when it tracks none
-- the addon may ask about: none right now, or a hidden id or unit (see the top of the file).
function CG.Aura(item)
  local id, unit = ns.PlainNumber(item.auraInstanceID), item.auraDataUnit
  if not id or ns.IsSecret(unit) then return nil end
  return id, type(unit) == "string" and unit or "player"
end

-- A number or a hidden one: what the glow can take. Tests the type only, never the value.
local function isStrength(value)
  return ns.IsSecret(value) or type(value) == "number"
end

-- The last curve made, and the percent it was made for.
local cachedCurve, cachedPercent

-- The curve for a percent, made once and reused while the setting stays the same (not once per item per tick).
local function curveFor(percent)
  if cachedPercent ~= percent then cachedCurve, cachedPercent = CG.Curve(percent), percent end
  return cachedCurve
end

-- Asks a duration object for its remaining share against a curve (a helper, so pcall never indexes the object itself).
local function evaluate(duration, curve)
  return duration:EvaluateRemainingPercent(curve)
end

-- The glow's strength from the aura's duration object (a userdata in the client), handed to the
-- game's curve; nil when the client can't do that. The answer may be secret, so it is never tested.
function CG.FromCurve(id, unit, percent)
  local get = C_UnitAuras and C_UnitAuras.GetAuraDuration
  local curve = type(get) == "function" and curveFor(percent)
  if not curve then return nil end
  local ok, duration = pcall(get, unit, id)
  if not ok or duration == nil then return nil end
  local done, value = pcall(evaluate, duration, curve)
  if done and isStrength(value) then return value end
  return nil
end

-- The glow's strength from plain numbers (1 or 0); nil when the aura's times are hidden, it has none, or the
-- client refuses the read (it raises when aura access is denied, so one icon never stops the others' glow).
function CG.FromNumbers(id, unit, percent)
  local get = C_UnitAuras and C_UnitAuras.GetAuraDataByAuraInstanceID
  if type(get) ~= "function" or ns.AuraInstanceSecret(unit, id) then return nil end
  local ok, aura = pcall(get, unit, id)
  if not ok or ns.IsSecret(aura) or type(aura) ~= "table" then return nil end
  local expires, length = ns.PlainNumber(aura.expirationTime), ns.PlainNumber(aura.duration)
  if not (expires and length and length > 0) then return nil end
  return (expires - GetTime()) / length < percent / 100 and 1 or 0
end

-- How lit an item's glow is (0 to 1; maybe a hidden number the glow takes as it is), or nil for none.
function CG.Strength(item, percent)
  local id, unit = CG.Aura(item)
  if id == nil then return nil end
  local fromCurve = CG.FromCurve(id, unit, percent)
  if isStrength(fromCurve) then return fromCurve end
  return CG.FromNumbers(id, unit, percent)
end

-- Showing -----------------------------------------------------------------------------------

-- Lights an item's glow to a strength, or turns it off (nil or 0). The strength may be secret, so only its type is
-- tested. The item's own shown state is never read: the client drives it from aura data and may answer a hidden
-- value, which the glow can't test; the ring is drawn on the item, so a hidden item hides it anyway.
function CG.Light(item, strength)
  local glow, given = vgGlow[item], type(strength) ~= "nil"
  if not glow and not given then return end
  glow = glow or T.Glow(item, 6)
  vgGlow[item] = glow
  T.ShowGlow(glow, given and ns.PlainNumber(strength) ~= 0)
  for _, piece in ipairs(glow) do if given then piece:SetAlpha(strength) end end
end

-- How often the looks ask the rows for their items again (seconds): the game builds a new list each time it is
-- asked (GetItemFrames), so the four looks a second share one list for this long.
CG.LIST_EVERY = 1

-- A row that gives no item list: no items (one shared empty list, not a new one each look).
CG.NONE = {}

-- The list CG.Items fills, reused by every look, and when it was last filled (GetTime).
local items, filledAt = {}, nil

-- Every item the Cooldown Manager's rows hold right now, in a list that is filled again on the next
-- call (read it before then).
function CG.Items()
  local out = items
  for i = #out, 1, -1 do out[i] = nil end
  for _, name in ipairs(CG.VIEWERS) do
    local viewer = _G[name]
    local frames = type(viewer) == "table" and type(viewer.GetItemFrames) == "function" and viewer:GetItemFrames()
    for _, item in ipairs(type(frames) == "table" and frames or CG.NONE) do out[#out + 1] = item end
  end
  filledAt = GetTime()
  return out
end

-- The items for a look: the list from the last CG.Items while it is under CG.LIST_EVERY old, else a new one.
function CG.ItemsNow()
  if filledAt and GetTime() - filledAt < CG.LIST_EVERY then return items end
  return CG.Items()
end

-- The share (per cent) the glow looks for: the setting kept within CG.PERCENT (an imported or edited profile may
-- hold any number), the default when it is not a number.
function CG.Percent()
  local percent = tonumber(CG.settings.percent) or CG.defaults.percent
  return math.min(CG.PERCENT.max, math.max(CG.PERCENT.min, percent))
end

-- Looks at every item again.
function CG.Tick()
  local percent = CG.Percent()
  for _, item in ipairs(CG.ItemsNow()) do CG.Light(item, CG.Strength(item, percent)) end
end

-- Puts every glow out.
local function clear()
  for _, item in ipairs(CG.Items()) do CG.Light(item, nil) end
end

-- Starts looking when the glow is on (the scope's ticker), and stops (putting the glows out) when it is off. Applied
-- at once; nothing while the module is switched off.
function CG.Apply()
  local scope = CG.scope
  if not (scope and scope:Running()) then return end
  if CG.settings.glow then
    scope:Every("cooldown glow", CG.EVERY, CG.Tick)
    return CG.Tick()
  end
  scope:Every("cooldown glow", nil, CG.Tick)
  clear()
end

-- Sets the share (per cent), kept within CG.PERCENT; the glow takes it at its next look.
function CG.SetPercent(percent)
  CG.settings.percent = math.min(CG.PERCENT.max, math.max(CG.PERCENT.min, math.floor(percent)))
end

-- Turns the glow on or off, applied at once.
function CG.SetGlow(on)
  CG.settings.glow = on
  CG.Apply()
end

-- The module switched off (Core/Modules.lua): the glows on the game's items go out (the ticker goes with the scope).
function CG.Disable()
  clear()
end

-- Module entry point (Core/Modules.lua).
function CG.Enable(settings, scope)
  CG.settings, CG.scope = settings, scope
  CG.Apply()
end
