-- The TEST-ONLY blackout: every value Blizzard's API docs say the client can hide from addon code, hidden on
-- demand. scripts/lib/blackout.mjs reads the calls and events from the docs' digest
-- (scripts/fixtures/forever-api-docs.json) and hands them to world.blackoutPlan before the addon's files load, so
-- the addon's own upvalues hold the wrapped calls. world.blackout(marks) then switches on the calls and events that
-- carry one of those marks ("all" for every one): the addon's code gets a secret where the docs allow one, the
-- game's and the tests' code the plain value. A worst case on purpose: the docs name the condition a value is
-- hidden under, not the units it applies to, so a mark hides its calls for every unit at once.
-- Loads after wow-taint.lua (who owns a frame, who called). Never shipped in game.

local stub = __wfgStub
local world = __wfgWorld
local type = __wfgRawType
local callerOf, byAddon = stub.callerOf, stub.byAddon
local isSecret = issecretvalue

-- What the docs mark: { functions = { [name] = { marks, returns } }, events = { [NAME] = { marks, payload } },
-- structures = { [name] = { [field] = item } } }, an item being { hide, type, inner }.
local plan = { functions = {}, events = {}, structures = {} }
-- The marks blacked out now, as a set; "all" stands for every mark.
local active = {}
-- The documented calls the world does not model, sorted: they answer nothing here, so nothing of theirs is hidden.
world.blackoutMissing = {}
-- The calls and events the addon's code was given hidden since the plan was taken, as a set of names.
world.blackoutReached = {}
-- The errors that escaped a storm call (world.contained), as text, in order.
world.escaped = {}

-- Whether a call or an event is blacked out now: one of its marks is, or all are.
local function isOn(entry)
  if active.all then return true end
  for _, mark in ipairs(entry.marks) do
    if active[mark] then return true end
  end
  return false
end

-- How deep a hidden table's contents are followed (an aura list holds auras, an aura holds its points).
local MAX_DEPTH = 4
local hideValue

-- A copy of a table with what it holds hidden: a structure's fields as the docs mark each (`fields`), any other
-- table's values all of them, as `inner` (the type the docs give its items).
local function hideTable(t, fields, inner, depth)
  local out = setmetatable({}, getmetatable(t))
  for key, value in pairs(t) do
    local item = fields and fields[key] or { hide = true, type = inner }
    out[key] = item.hide and hideValue(value, item, depth + 1) or value
  end
  return out
end

-- A value as the client hides it: a table's contents (hideTable), anything else as one secret. Nothing, a function,
-- a widget and a value already hidden stay as they are.
function hideValue(value, item, depth)
  if value == nil or isSecret(value) or type(value) == "function" then return value end
  if type(value) ~= "table" then return world.secret(value) end
  if depth >= MAX_DEPTH or rawget(value, "__id") then return value end
  return hideTable(value, plan.structures[item.type], item.inner, depth)
end

-- Values as a list and their count (a nil among them keeps its place).
local function pack(...) return { ... }, select("#", ...) end

-- The `n` values of `out` with the ones `items` marks hidden; a value past the documented ones follows the last item.
local function hideEach(items, out, n)
  for i = 1, n do
    local item = items[i] or items[#items]
    if item and item.hide then out[i] = hideValue(out[i], item, 0) end
  end
  return unpack(out, 1, n)
end

-- A documented call that hides its returns from the addon's code while one of its marks is blacked out. The game's
-- and the tests' code, and the world's own, always get the plain answer.
local function hiding(name, entry, call)
  return function(...)
    if not isOn(entry) or not byAddon(callerOf(1)) then return call(...) end
    world.blackoutReached[name] = true
    return hideEach(entry.returns, pack(call(...)))
  end
end

-- The table and key a documented name leads to ("C_Map.GetMapInfo" gives C_Map and "GetMapInfo", a global _G and
-- its name); no table when the world lacks the namespace.
local function holderOf(name)
  local space, key = name:match("^([%w_]+)%.([%w_]+)$")
  if not space then return _G, name end
  local holder = rawget(_G, space)
  return type(holder) == "table" and holder or nil, key
end

-- Wraps every planned call the world models; the rest go on world.blackoutMissing.
local function wrapCalls()
  for name, entry in pairs(plan.functions) do
    local holder, key = holderOf(name)
    local call = holder and rawget(holder, key)
    if type(call) == "function" then holder[key] = hiding(name, entry, call)
    else world.blackoutMissing[#world.blackoutMissing + 1] = name end
  end
  table.sort(world.blackoutMissing)
end

-- One frame's turn at a blacked-out event: the game's frames get the payload as fired, the addon's the hidden one.
local function deliver(frame, entry, event, ...)
  local onEvent = frame.__scripts.OnEvent
  if not (onEvent and stub.wants(frame, event, ...)) then return end
  if rawget(frame, "__byGame") then return onEvent(frame, event, ...) end
  world.blackoutReached[event] = true
  onEvent(frame, event, hideEach(entry.payload, pack(...)))
end

-- Makes stub.fire hide a blacked-out event's payload from the addon's frames. A unit event still reaches the
-- frames registered for its unit: the unit is read before anything is hidden.
local function wrapFire()
  local plainFire = stub.fire
  -- Fires an event at every frame registered for it, in creation order (stub.fire, with the payload hidden).
  stub.fire = function(event, ...)
    local entry = plan.events[event]
    if not (entry and isOn(entry)) then return plainFire(event, ...) end
    for _, frame in ipairs(stub.inOrder(stub.listeners[event] or {})) do deliver(frame, entry, event, ...) end
  end
end

-- Takes the plan (once, before the addon's files load) and wraps the calls and the event firing it names.
function world.blackoutPlan(given)
  plan = given
  wrapCalls()
  wrapFire()
end

-- Blacks out the calls and events that carry one of these marks ({ "all" }: every one); no list lifts it.
function world.blackout(marks)
  active = {}
  for _, mark in ipairs(marks or {}) do active[mark] = true end
end

-- The storm -------------------------------------------------------------------------------------------------------
-- What a blackout run drives the addon with: every event its frames listen for, the clock, and the mouse over each
-- of its frames. Each call is contained, as the client contains a script: an error that escapes one handler is
-- kept in world.escaped and the storm goes on.

-- Runs fn(...); an error that escapes is kept as text in world.escaped.
function world.contained(fn, ...)
  local ok, err = pcall(fn, ...)
  if not ok then world.escaped[#world.escaped + 1] = tostring(isSecret(err) and "(a hidden error message)" or err) end
end

-- Whether any of the addon's frames listens among these.
local function anyOfAddon(frames)
  for frame in pairs(frames) do
    if not rawget(frame, "__byGame") then return true end
  end
  return false
end

-- Every event one of the addon's frames listens for, sorted.
function world.addonEvents()
  local names = {}
  for event, frames in pairs(stub.listeners) do
    if anyOfAddon(frames) then names[#names + 1] = event end
  end
  table.sort(names)
  return names
end

-- Fires one event, contained.
function world.stormFire(event, ...) world.contained(stub.fire, event, ...) end

-- Moves the clock by `seconds` in steps of `step`, each frame's update contained.
function world.stormAdvance(seconds, step)
  for _ = 1, math.floor(seconds / step + 0.5) do world.contained(stub.update, step) end
end

-- Whether the mouse can meet a frame's OnEnter: one of the addon's frames, on screen, with that script.
local function hoverable(frame)
  return not rawget(frame, "__byGame") and frame.__scripts ~= nil and frame.__scripts.OnEnter ~= nil and frame:IsVisible() == true
end

-- Moves the mouse over each of the addon's frames that has an OnEnter and is on screen, then off them all.
function world.stormHover()
  local over = {}
  for _, frame in ipairs(stub.frames) do
    if hoverable(frame) then over[#over + 1] = frame end
  end
  for _, frame in ipairs(over) do world.contained(stub.hover, frame) end
  world.contained(stub.hover, nil)
end
