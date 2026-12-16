-- Watch list part two: three more kinds of line, each picked from what this character has had.
--   * A proc line shows while the game lights its spell: the glow the game's own buttons get (and Vanguard's action
--     bars), from SPELL_ACTIVATION_OVERLAY_GLOW_SHOW and C_SpellActivationOverlay. Its pick list holds the spells the
--     game has lit for you.
--   * A cooldown line shows while its spell cools down, or once it is ready again (told only when it was seen cooling,
--     so not at login). Its pick list holds the spells you cast that went on a cooldown longer than the global one.
--   * A debuff line reads your own debuff on your target, while the target is one you can attack and alive: on it, in
--     its last seconds, or not on it. Its pick list holds the debuffs you put on a target.
-- The game hides aura values in a fight in an instance: a debuff line shows nothing then. It can hide cooldowns too
-- (SecretWhenCooldownsRestricted), and a proc line's answer is read the same careful way: a line whose answer is
-- hidden keeps what it showed. Everything here is shown and told; nothing is cast.

local ADDON, ns = ...

local WL = ns.GetModule("WatchList")

-- Seconds left on your debuff that count as "about to end"; the longest global cooldown (a shorter cooldown is not
-- one to watch); the shortest wait before looking again.
WL.ENDING, WL.GCD, WL.WAKE_MIN = 3, 1.5, 0.1
-- The highest reaction (UnitReaction) of a target you can attack: hostile 1 to 3, neutral 4.
WL.FOE = 4
-- The spells you cast since the last look whose cooldown is still to be read (the cooldown starts with the cast).
WL.casts = {}

-- Procs ------------------------------------------------------------------------------------------

-- A proc line's state: "lit" while the game lights one of its spells; what it showed before, held (a second value,
-- true), while the game hides the answer or has no such call.
local function procState(line, was)
  local unknown = false
  for _, id in ipairs(line.ids or {}) do
    local lit = ns.SpellLit(id)
    if lit then return "lit" end
    unknown = unknown or lit == nil
  end
  if unknown then return was, true end
end

-- Cooldowns --------------------------------------------------------------------------------------

-- A spell's cooldown as plain numbers: when it started and how long it runs (0 when ready); nothing when the client
-- has none for it or hides it (SecretWhenCooldownsRestricted).
---@param id number
---@return number|nil started
---@return number|nil length
function WL.Cooldown(id)
  local info = ns.PlainTable(ns.CallIf(C_Spell, "GetSpellCooldown", id))
  local started, length = info and ns.PlainNumber(info.startTime), info and ns.PlainNumber(info.duration)
  if started and length then return started, length end
end

-- Seconds left on a spell's cooldown, 0 when it is ready or only on the global cooldown; nil when hidden.
local function cooldownLeft(id)
  local started, length = WL.Cooldown(id)
  if not started then return nil end
  if length <= WL.GCD then return 0 end
  return math.max(0, started + length - GetTime())
end

-- A cooldown line's state: "cooling" while its spell cools down (looked at again when it ends), then "ready"; what it
-- showed before, held, while the client hides the cooldown.
local function cooldownState(line, was)
  local left = cooldownLeft((line.ids or {})[1] or 0)
  if not left then return was, true end
  if left == 0 then return "ready" end
  WL.WakeIn(left)
  return "cooling"
end

-- Debuffs on your target ---------------------------------------------------------------------------

-- Whether your target is one to watch your debuffs on: there, alive and one you can attack (by its reaction; a hidden
-- answer counts as no).
local function foeTargeted()
  local reaction = ns.PlainNumber(UnitReaction("target", "player"))
  return reaction ~= nil and reaction <= WL.FOE and not ns.IsTrue(UnitIsDeadOrGhost("target"))
end

-- Your own debuff of a line on your target, as the client's aura table, or nil.
function WL.TargetAura(line)
  local filter = ns.Auras.Filter("HARMFUL|PLAYER")
  for _, name in ipairs(ns.SpellNames(line.ids or {})) do
    local aura = ns.CallIf(C_UnitAuras, "GetAuraDataBySpellName", "target", name, filter)
    if type(aura) == "table" then return aura end
  end
end

-- An aura's sweep: when it started and how long it lasts; nothing for one without an end or with hidden times.
local function auraSweep(aura)
  local ends, length = aura and ns.PlainNumber(aura.expirationTime), aura and ns.PlainNumber(aura.duration)
  if ends and length and length > 0 then return ends - length, length end
end

-- A debuff line's state on a foe you target: "on", "ending" in its last WL.ENDING seconds (looked at again when they
-- start), or "absent"; nothing without such a target or while the client hides aura values.
local function debuffState(line)
  if ns.AurasSecret() or not foeTargeted() then return nil end
  local aura = WL.TargetAura(line)
  if not aura then return "absent" end
  local started, length = auraSweep(aura)
  local left = started and started + length - GetTime()
  if left and left <= WL.ENDING then return "ending" end
  if left then WL.WakeIn(left - WL.ENDING) end
  return "on"
end

-- Each part two kind's reader: (line, what it showed before) -> its state now.
WL.Read = { proc = procState, cooldown = cooldownState, debuff = debuffState }

-- Sweeps and the next look ---------------------------------------------------------------------------

-- A buff you have's sweep.
local function haveSweep(line)
  return auraSweep(WL.Aura(line))
end

-- Your debuff on your target's sweep.
local function targetSweep(line)
  return auraSweep(WL.TargetAura(line))
end

-- A cooling spell's sweep.
local function cooldownSweep(line)
  return WL.Cooldown((line.ids or {})[1] or 0)
end

-- The states drawn with a sweep of the time left, and how each reads it.
WL.SWEEPS = { have = haveSweep, on = targetSweep, ending = targetSweep, cooling = cooldownSweep }

-- The sweep a cell of a line draws in a state: when it started and how long it runs, or nothing.
---@return number|nil started
---@return number|nil length
function WL.Sweep(line, state)
  local sweep = WL.SWEEPS[state]
  if sweep then return sweep(line) end
end

-- Asks for a look again in `seconds`: the soonest asked for in one check wins (WL.Wake).
function WL.WakeIn(seconds)
  if not WL.wakeIn or seconds < WL.wakeIn then WL.wakeIn = seconds end
end

-- The waiting look ran: none waits now (WL.wakeAt), then the check.
local function woke()
  WL.wakeAt = nil
  WL.Refresh()
end

-- Looks again when the soonest change the last check found is due (a cooldown's end, a debuff's last seconds). A look
-- already waiting for then or sooner stays as it is (WL.wakeAt, by GetTime): a fight checks on most frames.
function WL.Wake()
  if not WL.wakeIn then return end
  local wait = math.max(WL.wakeIn, WL.WAKE_MIN)
  if WL.wakeAt and WL.wakeAt <= GetTime() + wait then return end
  WL.wakeAt = GetTime() + wait
  ns.AfterStill("watch list wake", wait, woke)
end

-- Test mode's witness for each told state of part two (the checklist step it covers).
WL.WITNESS = {
  -- A proc line lit.
  lit = function() ns.Witness("33.1292") end,
  -- A cooldown line ready again.
  ready = function() ns.Witness("33.1293") end,
  -- A debuff line in its last seconds, or missing on your target.
  ending = function() ns.Witness("33.1294") end,
}
WL.WITNESS.absent = WL.WITNESS.ending

-- What you have had ---------------------------------------------------------------------------------

-- Notes your debuffs a UNIT_AURA on your target added (from its update info, so nothing more is read), while the
-- client shows aura values.
local function noteDebuffs(info)
  local plain = not ns.AurasSecret() and ns.PlainTable(info)
  local list = plain and ns.PlainTable(plain.addedAuras) or {}
  for _, entry in ipairs(list) do
    local aura = ns.PlainTable(entry) or {}
    local mine = ns.IsTrue(aura.isHarmful) and ns.IsTrue(aura.isFromPlayerOrPlayerPet)
    if mine then WL.Note(WL.Store().debuffs, ns.PlainNumber(aura.spellId)) end
  end
end

-- Notes the spells cast since the last look that went on a cooldown longer than the global one.
local function noteCasts()
  local set = WL.Store().cooldowns
  for id in pairs(WL.casts) do
    local left = cooldownLeft(id)
    if left and left > 0 then WL.Note(set, id) end
  end
  WL.casts = {}
end

-- Events -------------------------------------------------------------------------------------------

-- A handler that looks again only while the list holds a line of a kind (the events come often in a fight).
local function lookFor(kind)
  return function()
    if WL.settings and WL.Has(kind) then WL.RefreshSoon() end
  end
end

-- Whether a look could change a debuff line: the client shows aura values, or a debuff line still shows what it read
-- before they were hidden (the next look clears it).
local function debuffsReadable()
  if not ns.AurasSecret() then return true end
  for key in pairs(WL.state) do
    if key:find("^debuff:") then return true end
  end
  return false
end

-- Your target's auras changed: notes your new debuffs, then looks again for a debuff line while one could change.
local function onTargetAura(_, _, info)
  noteDebuffs(info)
  if debuffsReadable() then lookFor("debuff")() end
end

-- You cast a spell (UNIT_SPELLCAST_SUCCEEDED): its cooldown is read on the next frame.
local function onCast(_, _, _, spell)
  local id = ns.PlainNumber(spell)
  if not id then return end
  WL.casts[id] = true
  ns.Soon("watch list casts", noteCasts)
end

-- The game lit a spell: kept for the pick list, then a look again for a proc line.
local function onLit(_, spell)
  WL.Note(WL.Store().procs, ns.PlainNumber(spell))
  lookFor("proc")()
end

-- The events part two follows, in the module's scope: what the game lights, cooldowns, your casts and your target.
function WL.WatchSignals(scope)
  scope:On("SPELL_ACTIVATION_OVERLAY_GLOW_SHOW", onLit)
  scope:On("SPELL_ACTIVATION_OVERLAY_GLOW_HIDE", lookFor("proc"))
  scope:On("SPELL_UPDATE_COOLDOWN", lookFor("cooldown"))
  scope:On("PLAYER_TARGET_CHANGED", lookFor("debuff"))
  scope:OnUnit("UNIT_SPELLCAST_SUCCEEDED", onCast, "player")
  scope:OnUnit("UNIT_AURA", onTargetAura, "target")
end
