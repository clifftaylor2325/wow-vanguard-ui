-- The TEST-ONLY argument rules: a documented game call checks what it is handed before it runs, as the client does.
-- scripts/lib/arg-rules.mjs reads each call's arguments from the docs' digest (scripts/fixtures/forever-api-docs.json)
-- and hands them to world.argRules before the addon's files load, so the addon's own upvalues hold the checked
-- calls. Addon code that leaves a required argument out, or hands one of the wrong kind, gets the client's usage
-- error at its own line; a pcall around the call only hides it, as in the game. The game's and the tests' code
-- may call anything any way. The rules are the WoW Forever client's: a Retail world takes none.
-- Loads after wow-taint.lua (who called). Never shipped in game.

local stub = __wfgStub
local world = __wfgWorld
local type = __wfgRawType
local callerOf, byAddon, where = stub.callerOf, stub.byAddon, stub.where
local isSecret = issecretvalue

-- The rules by call name: { usage, args = { { name, kind, optional } } }.
local rules = {}
-- The calls a rule already wraps, so a second run adds nothing.
local checked = setmetatable({}, { __mode = "k" })

-- Whether text reads as a number, as the client's own number arguments take it.
local function numeric(value) return type(value) == "number" or (type(value) == "string" and tonumber(value) ~= nil) end

-- Whether a value is text or a number, which the client turns into text.
local function textual(value) return type(value) == "string" or type(value) == "number" end

-- Whether a value is a table.
local function isTable(value) return type(value) == "table" end

-- Whether a value is a function.
local function isFunction(value) return type(value) == "function" end

-- Whether a value passes for each kind of argument. A kind with no entry ("any") takes whatever is there.
local FITS = { number = numeric, string = textual, either = textual, table = isTable, ["function"] = isFunction }

-- Whether one argument breaks its rule: a required one that is nil, or one of the wrong kind. A hidden value is
-- left to the secret rules (wow-taint.lua).
local function breaks(arg, value)
  if value == nil then return not arg.optional end
  if isSecret(value) then return false end
  local fits = FITS[arg.kind]
  return fits ~= nil and not fits(value)
end

-- The position of the first argument that breaks its rule, or nil.
local function firstBroken(args, ...)
  for i = 1, #args do
    if breaks(args[i], (select(i, ...))) then return i end
  end
end

-- Raises the client's usage error at the addon's line, when it was the addon's code that called.
local function refuse(rule, i)
  local at = callerOf(2)
  if byAddon(at) then error(string.format("%s: bad argument #%d to '?' (Usage: %s)", where(at), i, rule.usage), 0) end
end

-- A documented call that raises the client's usage error at the addon's line for an argument that breaks its rule.
local function checking(rule, call)
  -- The call as the client runs it.
  local wrapped = function(...)
    local i = firstBroken(rule.args, ...)
    if i then refuse(rule, i) end
    return call(...)
  end
  stub.transparent[wrapped] = true
  checked[wrapped] = true
  return stub.ruled(wrapped)
end

-- The table and key a documented name leads to ("C_Map.GetMapInfo" gives C_Map and "GetMapInfo", a global _G and
-- its name); no table when the world lacks the namespace.
local function holderOf(name)
  local space, key = name:match("^([%w_]+)%.([%w_]+)$")
  if not space then return _G, name end
  local holder = rawget(_G, space)
  return type(holder) == "table" and holder or nil, key
end

-- Wraps every ruled call the world models that is not wrapped yet.
local function wrapCalls()
  for name, rule in pairs(rules) do
    local holder, key = holderOf(name)
    local call = holder and rawget(holder, key)
    if type(call) == "function" and not checked[call] then rawset(holder, key, checking(rule, call)) end
  end
end

-- Takes the rules (before the addon's files load) and wraps the calls they name. With no list it wraps again, over
-- any stand-in a test's env put in a ruled call's place since: lua-harness.mjs runs that at login.
function world.argRules(given)
  rules = given or rules
  if world.client == "forever" then wrapCalls() end
end
