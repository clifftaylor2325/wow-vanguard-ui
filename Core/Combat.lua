-- Combat lockdown and secret values. Protected (secure) frames can't be
-- moved, shown, hidden or re-attributed in combat; work that touches them
-- waits until combat ends. Midnight also hides some values from addons
-- ("secrets"): they can be handed to widgets but not compared or computed with.

local ADDON, ns = ...
local L = ns.L

-- The work waiting for combat to end, in order; keyed maps a key to its slot in queue.
local queue, keyed = {}, {}

-- True while the client forbids changes to protected frames.
---@return boolean
function ns.InCombat()
  return type(InCombatLockdown) == "function" and InCombatLockdown() == true
end

-- True while a fight is on and the client protects the frame (itself or through a frame inside it), so a call
-- it refuses on protected frames must wait for the fight to end. Asked at each call, as a frame can gain a
-- protected child; a hidden answer waits too (IsProtected is secret for the ObjectSecurity aspect:
-- Blizzard_APIDocumentationGenerated/SimpleScriptRegionAPIDocumentation.lua, both clients).
---@param frame Frame
---@return boolean
function ns.FrameWaits(frame)
  if not ns.InCombat() then return false end
  local protected = frame:IsProtected()
  return ns.IsSecret(protected) or protected ~= false
end

-- Queues fn: a new key (or none) takes the next slot, a key already queued
-- gets its slot's function replaced, so the order of first calls holds.
local function enqueue(fn, key)
  local slot = key ~= nil and keyed[key]
  if not slot then
    slot = #queue + 1
    if key ~= nil then keyed[key] = slot end
  end
  queue[slot] = fn
end

-- Runs fn now, or right after combat ends. Queued work runs in order, once; a
-- call with a key replaces the work queued under that key, in its place (the
-- latest wins, the first call's position stays). A key is held until combat ends.
---@param fn function
---@param key any|nil  later calls with the same key replace the queued fn
function ns.OutOfCombat(fn, key)
  if ns.InCombat() then
    enqueue(fn, key)
  else
    fn()
  end
end

-- Runs fn once the fight that is starting or under way ends (PLAYER_REGEN_ENABLED),
-- in the same queue as ns.OutOfCombat: for a PLAYER_REGEN_DISABLED handler, which
-- runs before the client's lockdown starts, so ns.OutOfCombat there would run fn at once.
---@param fn function
---@param key any|nil
function ns.AfterCombat(fn, key)
  enqueue(fn, key)
end

-- True, after a chat line, while a fight is on: the game's panel manager (ShowUIPanel and HideUIPanel,
-- behind ToggleWorldMap, ToggleCalendar and the like) refuses addon code in combat, so a Vanguard
-- button that opens a game window says so and asks for nothing instead of setting off the block.
---@param window string  the window, as a sentence starts it ("The world map")
---@return boolean
function ns.WindowWaitsForCombat(window)
  if not ns.InCombat() then return false end
  ns.Chat(ns.Format(L["{window} doesn't open from Vanguard in a fight. Try again after it."], { window = window }))
  return true
end

-- The client's check for a hidden value, or one that says no on a client
-- without it. It never throws, so it is called bare, not under pcall.
local isSecret

-- Never hidden (a client without issecretvalue).
local function never()
  return false
end

-- Picks the check: at load, and again as addons load (the client defines it first).
local function resolveSecret()
  isSecret = type(issecretvalue) == "function" and issecretvalue or never
end
resolveSecret()
ns.On("ADDON_LOADED", resolveSecret)

-- True for a value Midnight hides from addons.
---@param value any
---@return boolean
function ns.IsSecret(value)
  return isSecret(value) == true
end

-- The value if it's a plain (non-secret) number; nil otherwise.
---@param value any
---@return number|nil
function ns.PlainNumber(value)
  if ns.IsSecret(value) or type(value) ~= "number" then
    return nil
  end
  return value
end

-- One anchor of a region as SetPoint takes it, by index (GetPoint) or by point name (GetPointByName), with plain
-- offsets (nil where hidden). Nothing at all when the client holds the region's anchoring secret: every GetPoint
-- value is then a secret, relativeTo too (SimpleScriptRegionResizingAPIDocumentation.lua GetPoint, GetPointByName,
-- SecretWhenAnchoringSecret), so a caller may compare what comes back.
---@param region table
---@param which number|string
---@return string|nil point
---@return table|nil relativeTo
---@return string|nil relativePoint
---@return number|nil x
---@return number|nil y
function ns.PlainPoint(region, which)
  local read = type(which) == "string" and region.GetPointByName or region.GetPoint
  local point, rel, relPoint, x, y = read(region, which)
  if ns.IsSecret(point) or ns.IsSecret(rel) or ns.IsSecret(relPoint) then return end
  return point, rel, relPoint, ns.PlainNumber(x), ns.PlainNumber(y)
end

-- A threat level (1 to 3) from UnitThreatSituation with these arguments, or nil when there is no
-- aggro, the client hides threat (the raw result may be secret, so it is never truth-tested) or the
-- client lacks the call.
---@return number|nil
function ns.ThreatLevel(...)
  if type(UnitThreatSituation) ~= "function" then return nil end
  local status = ns.PlainNumber(UnitThreatSituation(...))
  if status == nil or status < 1 then return nil end
  return math.min(status, 3)
end

-- The value if it's a plain, non-empty string; nil for a hidden value, a non-string or "".
---@param value any
---@return string|nil
function ns.PlainText(value)
  if ns.IsSecret(value) or type(value) ~= "string" or value == "" then return nil end
  return value
end

-- The value if it's a table the client gives plainly; nil for a hidden table or anything else.
---@param value any
---@return table|nil
function ns.PlainTable(value)
  if ns.IsSecret(value) or type(value) ~= "table" then return nil end
  return value
end

-- A spell's name from its id, in the client's own language (C_Spell, else the old global), or nil when the
-- client doesn't know the id or hides the name. Match game spells and auras through this, never by an
-- English name: a German client calls Power Word: Fortitude "Machtwort: Seelenstärke".
---@param id number
---@return string|nil
function ns.SpellName(id)
  if C_Spell and type(C_Spell.GetSpellName) == "function" then return ns.PlainText(C_Spell.GetSpellName(id)) end
  return type(GetSpellInfo) == "function" and ns.PlainText((GetSpellInfo(id))) or nil
end

-- The client's names for a list of spell ids, in order, leaving out the ids it doesn't know.
---@param ids number[]
---@return string[]
function ns.SpellNames(ids)
  local names = {}
  for _, id in ipairs(ids) do
    local name = ns.SpellName(id)
    if name then names[#names + 1] = name end
  end
  return names
end

-- Whether the game lights a spell now (a proc: the glow the game's own buttons get), from C_SpellActivationOverlay,
-- else the older global. Nil when the client has neither or hides the answer, false when it says no.
---@param spell number|nil
---@return boolean|nil
function ns.SpellLit(spell)
  local api = _G.C_SpellActivationOverlay
  local check = type(api) == "table" and api.IsSpellOverlayed or _G.IsSpellOverlayed
  if not spell or type(check) ~= "function" then return nil end
  local lit = check(spell)
  if ns.IsSecret(lit) then return nil end
  return lit == true
end

-- True only for a plain true from the client; a hidden value counts as no.
---@param value any
---@return boolean
function ns.IsTrue(value)
  return not ns.IsSecret(value) and value == true
end

-- Whether a spell waits on the cursor for its target (Disenchant, an enchant, a weapon stone, a poison). A bag item
-- used then takes the spell, not the attach, sale or deposit meant: the game's own bag click targets the spell under
-- SpellCanTargetItem and its gamepad use under SpellIsTargeting (Blizzard_UIPanels_Game Mainline/ContainerFrame.lua,
-- ContainerFrameItemButton_OnClick and Gamepad_UseItemAction, forever and live).
---@return boolean
function ns.SpellWaitsForTarget()
  return ns.IsTrue(ns.CallIf(_G, "SpellIsTargeting")) or ns.IsTrue(ns.CallIf(_G, "SpellCanTargetItem"))
end

-- A frame's mouse as plain booleans: whether clicks land on it, and whether the mouse moving over it does. Nothing
-- when the client holds either one secret (it can on a frame of its own): addon code can't compare a secret, test it
-- or hand it back to SetMouseClickEnabled.
---@param f table
---@return boolean|nil click
---@return boolean|nil hover
function ns.PlainMouse(f)
  local click, hover = f:IsMouseClickEnabled(), f:IsMouseMotionEnabled()
  if ns.IsSecret(click) or ns.IsSecret(hover) then return end
  return click, hover
end

-- Hooks one of a frame's mouse scripts and gives the frame back the mouse it had. The client turns a frame's mouse on
-- (clicks and motion) when a mouse script is hooked on it, so a plain part (a switch's track inside its options row)
-- would catch the clicks meant for the frame under it. False, with nothing hooked, when the client holds the frame's
-- mouse secret (what it had could not be given back) or refuses the hook (a forbidden frame, a handler it keeps). A
-- protected frame in a fight keeps what the hook gave it, as the client refuses the change there. Calm HUD's hover
-- (Core/Visibility.lua, hookMouse) follows the same rule with its own copy.
---@param f table
---@param script string  "OnEnter", "OnLeave" and the like
---@param fn function
---@return boolean
function ns.HookKeepingMouse(f, script, fn)
  local click, hover = ns.PlainMouse(f)
  if click == nil or not pcall(f.HookScript, f, script, fn) then return false end
  local nowClick, nowHover = ns.PlainMouse(f)
  if (nowClick ~= click or nowHover ~= hover) and not ns.FrameWaits(f) then
    f:SetMouseClickEnabled(click)
    f:SetMouseMotionEnabled(hover)
  end
  return true
end

-- Calls t[name](...) if the client has it, else returns nil. Pass _G as t for a global function.
---@param t table|nil
---@param name string
---@return any
function ns.CallIf(t, name, ...)
  local fn = type(t) == "table" and t[name]
  if type(fn) == "function" then return fn(...) end
end

-- Calls a client function by name and gives back its first value, or nil when the client lacks it or
-- the value is secret. Test the result only after this: a truth test on a secret value is an error.
---@param name string
---@return any
function ns.PlainCall(name, ...)
  local answer = ns.Client.Call(name, ...)
  if ns.IsSecret(answer) then return nil end
  return answer
end

-- True on the WoW Forever client (game type "camelot"): the 12.1 engine with
-- vanilla content, reporting a 1.x interface number (16001). A build that
-- reports the 12.x number instead still counts when its project is Forever's
-- (WOW_PROJECT_CAMELOT, 18). Never by whether a call exists: a Retail build
-- may gain any of Forever's calls.
---@return boolean
function ns.IsForever()
  local iface = type(GetBuildInfo) == "function" and select(4, GetBuildInfo())
  if type(iface) == "number" and iface >= 16000 and iface < 20000 then return true end
  return WOW_PROJECT_CAMELOT ~= nil and WOW_PROJECT_ID == WOW_PROJECT_CAMELOT
end

-- True while the client hides aura values from addons (instanced combat).
-- An error or a hidden answer counts as hidden: unknown is never "readable".
---@return boolean
function ns.AurasSecret()
  local ask = C_Secrets and C_Secrets.ShouldAurasBeSecret
  if type(ask) ~= "function" then return false end
  local ok, secret = pcall(ask)
  return not ok or ns.IsSecret(secret) or secret == true
end

-- True when one aura's values are hidden from addons, or the client can't say
-- (as ns.AurasSecret). `id` must be a plain aura instance id.
---@param unit string
---@param id number
---@return boolean
function ns.AuraInstanceSecret(unit, id)
  local ask = C_Secrets and C_Secrets.ShouldUnitAuraInstanceBeSecret
  if type(ask) ~= "function" then return ns.AurasSecret() end
  local ok, secret = pcall(ask, unit, id)
  return not ok or ns.IsSecret(secret) or secret == true or ns.AurasSecret()
end

-- Add-on restrictions ------------------------------------------------------------------------

-- The restriction kinds the client names (Enum.AddOnRestrictionType), in the order /vg status lists them.
ns.RESTRICTIONS = { "Combat", "Encounter", "ChallengeMode", "PvPMatch", "Map", "Chat" }

-- The client's state number for a restriction kind; nil when the client lacks the call, the kind, or answers plainly with nothing.
local function restrictionState(kind)
  local api, kinds = C_RestrictedActions, _G.Enum and _G.Enum.AddOnRestrictionType
  if type(api) ~= "table" or type(api.GetAddOnRestrictionState) ~= "function" or type(kinds) ~= "table" or kinds[kind] == nil then return nil end
  local ok, state = pcall(api.GetAddOnRestrictionState, kinds[kind])
  return ok and ns.PlainNumber(state) or nil
end

-- Whether the chat lockdown flag is plainly on (the game hides chat text from add-ons while it is).
local function chatLockdown()
  local info = C_ChatInfo
  if type(info) ~= "table" or type(info.InChatMessagingLockdown) ~= "function" then return false end
  local ok, locked = pcall(info.InChatMessagingLockdown)
  return ok and not ns.IsSecret(locked) and locked == true
end

-- The client's number for "no restriction" (Enum.AddOnRestrictionState.Inactive), 0 when it doesn't say. Read
-- without a fallback table, as this runs on every restricted-mode check.
local function inactiveState()
  local states = _G.Enum and _G.Enum.AddOnRestrictionState
  return type(states) == "table" and states.Inactive or 0
end

-- True while the client restricts add-ons for this kind ("Combat", "Encounter", "ChallengeMode", "PvPMatch",
-- "Map" or "Chat"), also while the restriction is starting. False when the client doesn't say: a client
-- without these calls, or one that errors or hides its answer, is treated as unrestricted and each read
-- still checks its own value. "Chat" also counts the chat messaging lockdown.
---@param kind string
---@return boolean
function ns.Restricted(kind)
  local state = restrictionState(kind)
  if state ~= nil and state ~= inactiveState() then return true end
  return kind == "Chat" and chatLockdown()
end

-- The restriction kinds active right now, in /vg status order.
---@return string[]
function ns.ActiveRestrictions()
  local out = {}
  for _, kind in ipairs(ns.RESTRICTIONS) do
    if ns.Restricted(kind) then out[#out + 1] = kind end
  end
  return out
end

-- How many distinct pieces of work are waiting for combat to end.
function ns.QueuedCount()
  return #queue
end

-- True from a fight's PLAYER_REGEN_DISABLED, which comes just before the client's combat lockdown
-- starts, until the work queued for its end begins to run.
local fighting = false
ns.On("PLAYER_REGEN_DISABLED", function() fighting = true end)

-- True during a fight, so fades are capped and windows open without motion. Work queued for the
-- end of a fight already sees false.
---@return boolean
function ns.Fighting()
  return fighting or ns.InCombat()
end

-- Runs queued work; one failing function is reported (see ns.Report) and the rest still run.
local function flush()
  fighting = false
  local pending = queue
  queue, keyed = {}, {}
  for _, fn in ipairs(pending) do
    ns.Try("after-combat update", fn)
  end
end

ns.On("PLAYER_REGEN_ENABLED", flush)

-- Next frame ---------------------------------------------------------------------------------

-- The work waiting for the next frame, by key (see ns.Soon).
local soon = {}

-- Runs the work last asked for under key, freeing the key first; a failure is reported.
local function runSoon(key)
  local fn = soon[key]
  soon[key] = nil
  ns.Try(key, fn)
end

-- The timer callback for each key, made once: a burst of events every frame (a fight's cooldown and usable
-- events) would otherwise make a new closure each time.
local runners = {}

-- Makes and keeps key's timer callback, which calls run(key).
local function newRunner(key, run)
  -- Runs key's waiting work.
  local runner = function() run(key) end
  runners[key] = runner
  return runner
end

-- Runs fn on the next frame, once however often it is asked for before then
-- (a burst of events in one frame becomes one refresh): a call with a key
-- already waiting replaces its work. Without the client's timer it runs now.
---@param key string
---@param fn function
function ns.Soon(key, fn)
  if type(C_Timer) ~= "table" or type(C_Timer.After) ~= "function" then return fn() end
  local waiting = soon[key] ~= nil
  soon[key] = fn
  if not waiting then C_Timer.After(0, runners[key] or newRunner(key, runSoon)) end
end

-- Runs step() once a frame, from the next one, while it returns true: work too big for one frame (frames
-- built ahead at login) spread over the frames after it. A fight pauses it (no container or secure frame
-- can be made then) until the fight ends. Asked again while it runs, it still runs one step a frame.
---@param key string
---@param step fun(): boolean  does one frame's share; true while more is left
function ns.Spread(key, step)
  ns.Soon(key, function()
    if ns.InCombat() then return ns.OutOfCombat(function() ns.Spread(key, step) end, key) end
    if step() then ns.Spread(key, step) end
  end)
end
