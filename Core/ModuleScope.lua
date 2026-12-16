-- A module's scope (docs/design/MODULE-LIFECYCLE.md, 2.2): the registry (Core/Modules.lua) hands one to the Enable of
-- a module that declares live or reload, and releases what the module registered through it when the module stops.
-- Events, unit events, tickers, frames, movers and visibility rules are released; what the client can't take back
-- (a hook, a theme listener, an item-line provider) gets a gate instead, installed once a session, that does nothing
-- while the module is off. One scope per module per session, kept across stops, so its gates and its spare unit
-- event frames (the client never frees a frame) are there again at the next start.
-- A module that declares fight = "asleep" gets a scope that holds its work while a fight is on (see "Asleep in a
-- fight" below).

local ADDON, ns = ...

local Scope = {}
Scope.__index = Scope

-- A new scope for the module `name`, closed until the registry opens it (scope.on); `asleep` for a module that
-- declares fight = "asleep".
---@param name string
---@param asleep boolean|nil
---@return table scope
function ns.NewScope(name, asleep)
  local scope = { name = name, on = false, handlers = {}, subs = {}, spare = {}, tickers = {}, frames = {}, movers = {} }
  scope.gates, scope.latest, scope.gateCount, scope.adopted = {}, {}, 0, {}
  scope.asleep, scope.missed, scope.later, scope.ticks, scope.soon = asleep == true, {}, {}, {}, {}
  return setmetatable(scope, Scope)
end

-- Asleep in a fight (docs/design/MODULE-LIFECYCLE.md, 2.11) -----------------------------------------------------
-- A module that declares fight = "asleep" does nothing while a fight is on (ns.Fighting: from PLAYER_REGEN_DISABLED
-- until the work queued for the fight's end runs): its events and unit events are not delivered, its ticker jobs do
-- not run and its gates do nothing. Each is noted in scope.missed with the arguments it first came with (an event by
-- its name, a ticker job as "tick <key>", a gate as "gate <key>"), and the registry hands that list to the module's
-- Woke once the fight ends. A timer it starts through the scope (Scope:After, Scope:Soon) that comes due in a fight
-- runs when the fight ends. PLAYER_LOGOUT and ADDON_LOADED are never held: a reload in a fight still saves, and a hook
-- still goes in when its window loads. A module awake in fights (the default) pays nothing for any of this.
local NEVER_HELD = { PLAYER_LOGOUT = true, ADDON_LOADED = true }

-- Whether the work named `what` waits now: the module sleeps in fights and one is on. The first time in a fight it
-- is noted in scope.missed with the arguments it came with.
---@param what string
---@return boolean held
function Scope:Held(what, ...)
  if not (self.asleep and ns.Fighting()) or NEVER_HELD[what] then return false end
  if self.missed[what] == nil then self.missed[what] = { n = select("#", ...), ... } end
  return true
end

-- fn as a unit event subscription calls it: itself for a module awake in fights, else a wrapper that holds it in one
-- (Scope:Held, by the event it is called with).
local function sleepy(self, fn)
  if not self.asleep then return fn end
  -- fn, unless a fight holds it.
  return function(event, ...) if not self:Held(event, ...) then return fn(event, ...) end end
end

-- A ticker job's fn as the ticker calls it: itself for a module awake in fights, else a wrapper that holds it in one
-- (noted as "tick <key>"), made once per job and fn so the error budget keeps its count.
local function sleepyTick(self, key, fn)
  if not (self.asleep and fn) then return fn end
  local kept = self.ticks[key]
  if kept and kept.fn == fn then return kept.wrapped end
  local name = "tick " .. key
  -- fn, unless a fight holds it.
  local wrapped = function(...) if not self:Held(name) then return fn(...) end end
  self.ticks[key] = { fn = fn, wrapped = wrapped }
  return wrapped
end

-- A timer of the scope came due: fn runs now; for a module asleep in fights, in one it runs when the fight ends
-- instead (the latest fn under key), after the module's Woke, which finds it among what it missed as "timer <key>"
-- (work the fight interrupted, such as a buy, can end there); once the module stopped, not at all.
---@param key string
---@param fn function
function Scope:Due(key, fn)
  if not self.on then return end
  if not self:Held("timer " .. key) then return fn() end
  self.later[key] = fn
end

-- Runs fn once, `seconds` from now (C_Timer.After), through Scope:Due: never once the module stopped, and for a module
-- asleep in fights not in one. Without the client's timer it runs now. A failure is reported under "timer <key>".
---@param key string
---@param seconds number
---@param fn function
function Scope:After(key, seconds, fn)
  if not ns.HasTimer() then return self:Due(key, fn) end
  C_Timer.After(seconds, ns.Guard("timer " .. key, function() self:Due(key, fn) end))
end

-- As ns.Soon (the next frame, once however often it is asked for before then), through Scope:Due. The callback is
-- made once per key, so a burst of events makes no new closure.
---@param key string
---@param fn function
function Scope:Soon(key, fn)
  local entry = self.soon[key]
  if not entry then
    entry = {}
    -- The latest fn asked for under key, through Scope:Due.
    entry.run = function() self:Due(key, entry.fn) end
    self.soon[key] = entry
  end
  entry.fn = fn
  ns.Soon(key, entry.run)
end

-- The fight ended: first woke(missed) with what the module missed in it (when it missed anything), so the module
-- reads the world again before anything held runs (a window closed in the fight ends the work it started); then the
-- timers that came due in it, each under ns.Try. Both lists start over.
---@param woke fun(missed: table)|nil  missed: what -> the arguments it first came with ({ n = count, ... })
function Scope:Wake(woke)
  local later, missed = self.later, self.missed
  self.later, self.missed = {}, {}
  if woke and next(missed) ~= nil then woke(missed) end
  for key, fn in pairs(later) do ns.Try("after fight " .. key, fn) end
end

-- Whether the module runs now (its gates call through).
---@return boolean
function Scope:Running()
  return self.on
end

-- Calls fn(event, ...) while the module runs. The scope keeps a wrapper of its own per event and fn, so taking it off
-- (Scope:Off, the stop) takes off only this module's handler, and a handler the error budget paused starts over
-- after a restart (a restart is a retry). The same fn twice for one event is one handler, as with ns.On.
---@param event string
---@param fn function
function Scope:On(event, fn)
  local key = event .. "\0" .. tostring(fn)
  if self.handlers[key] then return end
  -- This module's own handler for fn (ns.Off and the error budget tell it apart from another module's). It checks the
  -- module still runs: the event that stopped it (a switch made in a fight settles at PLAYER_REGEN_ENABLED) still
  -- walks the handler list it started with.
  local wrapped = function(...) if self.on then return fn(...) end end
  if self.asleep then
    -- The same, held while a fight is on (Scope:Held).
    wrapped = function(...) if self.on and not self:Held(...) then return fn(...) end end
  end
  self.handlers[key] = { event, wrapped }
  ns.On(event, wrapped)
end

-- Stops calling fn for the event (registered with Scope:On).
---@param event string
---@param fn function
function Scope:Off(event, fn)
  local key = event .. "\0" .. tostring(fn)
  local h = self.handlers[key]
  if not h then return end
  self.handlers[key] = nil
  ns.Off(h[1], h[2])
end

-- As ns.OnUnit, on a spare subscription frame when the scope has one from an earlier run; given back on stop.
---@param events string|string[]
---@param fn function
---@param unit1 string|nil
---@param unit2 string|nil
---@param unit3 string|nil
---@return Frame sub  for ns.SetUnits
function Scope:OnUnit(events, fn, unit1, unit2, unit3)
  local sub = ns.OnUnit(events, sleepy(self, fn), unit1, unit2, unit3, table.remove(self.spare))
  self.subs[#self.subs + 1] = sub
  return sub
end

-- As ns.Every; the job stops when the module stops (or now, with no seconds). The scope keeps the job's fn even when
-- the module stops the job itself, so the close still starts that fn's error count over (a part paused by the error
-- budget then runs again after a switch off and on).
---@param key string
---@param seconds number|nil
---@param fn function
---@param frame Frame|nil
---@param now boolean|nil
function Scope:Every(key, seconds, fn, frame, now)
  fn = sleepyTick(self, key, fn)
  self.tickers[key] = fn or self.tickers[key]
  ns.Every(key, seconds, fn, frame, now)
end

-- The gate for key of a module asleep in fights: as Scope:Gate's, and inert while a fight is on (noted as
-- "gate <key>").
local function sleepyGate(self, key)
  local name = "gate " .. key
  -- Calls through while the module runs, the key points somewhere and no fight holds it.
  return function(...)
    local target = self.on and self.latest[key]
    if target and not self:Held(name) then return target(...) end
  end
end

-- The gate for key: one function a session, which calls the latest fn while the module runs and does nothing while it
-- is off. install(gate) runs only until it installs the gate (it hooks a game function, adds a theme listener, ...),
-- so a restart never installs a hook twice; a later call only points the gate at its new fn. An install that could
-- not hook anything yet (the game window isn't loaded) returns false: the gate is not kept or counted, and the next
-- call tries again. Returns the gate.
---@param key string
---@param fn function
---@param install fun(gate: function): boolean|nil
---@return function gate
function Scope:Gate(key, fn, install)
  self.latest[key] = fn
  if self.gates[key] then return self.gates[key] end
  -- Calls through while the module runs and the key points somewhere (Scope:Point); inert otherwise.
  local gate = function(...)
    local target = self.on and self.latest[key]
    if target then return target(...) end
  end
  if self.asleep then gate = sleepyGate(self, key) end
  if install(gate) == false then return gate end
  self.gates[key], self.gateCount = gate, self.gateCount + 1
  return gate
end

-- Points the gate for key at another fn, or at nothing (nil: the hook stays installed and does nothing even while the
-- module runs, until a later Scope:Gate or Scope:Point gives it a fn again).
---@param key string
---@param fn function|nil
function Scope:Point(key, fn)
  self.latest[key] = fn
end

-- A frame of the module's own: hidden, and its visibility rules released, when the module stops (handed over twice in
-- one run, it is kept once). Returns the frame.
---@param f Frame
---@return Frame f
function Scope:Frame(f)
  for _, kept in ipairs(self.frames) do
    if kept == f then return f end
  end
  self.frames[#self.frames + 1] = f
  return f
end

-- As ns.Mover, and the frame is the scope's (Scope:Frame): its handle leaves unlock mode when the module stops, and
-- its saved spot stays in the profile, so it comes back where it was.
---@param f Frame
---@param key string
---@param label string|nil
---@param default table|nil
---@return table mover
function Scope:Mover(f, key, label, default)
  self.movers[#self.movers + 1] = key
  local m = ns.Mover(self:Frame(f), key, label, default)
  m.owner = self.name
  return m
end

-- Gives an adopted frame to the scope for this run: with its mover when it was adopted with a key.
local function own(self, entry)
  if entry.key then return self:Mover(entry.frame, entry.key, entry.label, entry.default) end
  self:Frame(entry.frame)
end

-- A frame of the module's own built after Enable (when a window first wants it), for the rest of the session: it is the
-- scope's now and again at every later start (Scope:Open), with its mover when key is given, so Enable need not hand
-- it over again. Adopting the same frame twice keeps one. Returns the frame.
---@param f Frame
---@param key string|nil
---@param label string|nil
---@param default table|nil
---@return Frame f
function Scope:Adopt(f, key, label, default)
  for _, entry in ipairs(self.adopted) do
    if entry.frame == f then return f end
  end
  local entry = { frame = f, key = key, label = label, default = default }
  self.adopted[#self.adopted + 1] = entry
  own(self, entry)
  return f
end

-- The module starts (the registry calls it before Enable): its gates call through again, and every frame it adopted
-- in an earlier run is its own again.
function Scope:Open()
  self.on = true
  for _, entry in ipairs(self.adopted) do own(self, entry) end
end

-- A restart is a retry (docs/design/MODULE-LIFECYCLE.md 5.1): each close below starts the error budget over for what
-- it takes off (ns.ForgetFailures), so a handler the budget paused runs again at the next start and leaves the
-- paused list meanwhile. The budget is keyed on the function, which a restart keeps; nothing is added per event.

-- Takes off every handler the module registered with Scope:On.
local function closeHandlers(self)
  for _, h in pairs(self.handlers) do
    ns.Off(h[1], h[2])
    ns.ForgetFailures(h[2])
  end
  self.handlers = {}
end

-- Stops every unit event subscription and keeps its frame as a spare for the next start.
local function closeSubs(self)
  for _, sub in ipairs(self.subs) do
    ns.SetUnits(sub, nil)
    ns.ForgetFailures(sub.vgHandler)
    self.spare[#self.spare + 1] = sub
  end
  self.subs = {}
end

-- Stops every ticker job.
local function closeTickers(self)
  for key, fn in pairs(self.tickers) do
    ns.Every(key, nil)
    ns.ForgetFailures(fn)
  end
  self.tickers = {}
end

-- Hides every frame with its visibility rules released, and takes every mover out of unlock mode.
local function closeFrames(self)
  for _, f in ipairs(self.frames) do
    ns.Visibility.Release(f)
    f:Hide()
  end
  for _, key in ipairs(self.movers) do ns.ReleaseMover(key) end
  self.frames, self.movers = {}, {}
end

-- The module stopped: its gates shut, its handlers off, its unit frames spare, its tickers stopped, its frames hidden
-- with their drivers released, and its movers out of unlock mode. The registry calls it out of combat only
-- (hiding a secure frame and unregistering a state driver are protected).
function Scope:Close()
  self.on, self.missed, self.later = false, {}, {}
  closeHandlers(self)
  closeSubs(self)
  closeTickers(self)
  closeFrames(self)
end
