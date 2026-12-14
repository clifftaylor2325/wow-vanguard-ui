-- `/vg probe inspect`: one run that asks whether Best use's "better for <name> in your party" verdict (a later step)
-- can read a party member's equipped items, for Cliff to run in a party before that verdict is built. Out of combat
-- and in a party only. For each party member: whether it exists and is connected, CanInspect, CheckInteractDistance
-- (inspect's distance) and how many equipped slots give a link before an inspect; then, one member at a time (those
-- the client doesn't plainly say are out of reach), NotifyInspect, whether INSPECT_READY came back for that member
-- within P.INSPECT_WAIT seconds, and how many slots give a link after it; ClearInspectPlayer at the end. These are
-- older calls Forever's API docs don't list (its own unit menu uses them), and the game may hide them in a dungeon:
-- each goes through P.Row (Modules/Probe.lua: missing, an error, or what it gave; a secret printed as "hidden" and
-- never compared). A fight that starts during the run ends it with what it has. It changes nothing; the lines go to
-- the copy box and to SavedVariables (VanguardDB.probe.inspect).

local ADDON, ns = ...
local L = ns.L

local P = ns.Probe

-- Seconds one member's inspect is waited for; the equipped slots read (head to tabard); CheckInteractDistance's
-- index for inspect's distance.
P.INSPECT_WAIT, P.INSPECT_SLOTS, P.INSPECT_DISTANCE = 3, 19, 1

-- What one slot's link read gives, as a word: "link", "hidden", "error" or "none".
local function linkKind(get, unit, slot)
  local ok, link = pcall(get, unit, slot)
  if not ok then return "error" end
  if ns.IsSecret(link) then return "hidden" end
  return type(link) == "string" and "link" or "none"
end

-- "party1 links before: 3 of 19 slots (0 hidden, 0 errors)": how many equipped slots give a link now.
local function linkLine(unit, moment)
  local get = ns.GuideData.Find("GetInventoryItemLink")
  if not get then return unit .. " links " .. moment .. ": GetInventoryItemLink missing" end
  local n = { link = 0, hidden = 0, error = 0, none = 0 }
  for slot = 1, P.INSPECT_SLOTS do
    local kind = linkKind(get, unit, slot)
    n[kind] = n[kind] + 1
  end
  return string.format("%s links %s: %d of %d slots (%d hidden, %d errors)", unit, moment, n.link, P.INSPECT_SLOTS, n.hidden, n.error)
end

-- Whether a read's answer is plainly the given value (a missing call, an error or a secret is not).
local function plainly(value, name, ...)
  local fn = ns.GuideData.Find(name)
  if not fn then return false end
  local ok, answer = pcall(fn, ...)
  return ok and not ns.IsSecret(answer) and answer == value
end

-- Whether a member is worth an inspect: it plainly exists, and the client doesn't plainly say it is out of reach.
local function inspectable(unit)
  return plainly(true, "UnitExists", unit) and not plainly(false, "CheckInteractDistance", unit, P.INSPECT_DISTANCE)
end

-- One member's reads before any inspect.
local function memberLines(unit)
  return { P.Row("UnitExists", unit), P.Row("UnitIsConnected", unit), P.Row("CanInspect", unit),
    P.Row("CheckInteractDistance", unit, P.INSPECT_DISTANCE), linkLine(unit, "before") }
end

-- A line to the run's report.
local function add(run, line)
  run.lines[#run.lines + 1] = "  " .. line
end

-- The run as it starts: the header, each member's reads, and the members to inspect, in order.
local function startRun()
  local run = { lines = { "Vanguard inspect probe", "in combat: false", P.Row("IsInInstance"), P.Row("GetNumGroupMembers"),
    P.Has("NotifyInspect"), P.Has("ClearInspectPlayer") }, queue = {}, asked = 0 }
  local notify = ns.GuideData.Find("NotifyInspect") ~= nil
  for _, unit in ipairs(P.PARTY_UNITS) do
    for _, line in ipairs(memberLines(unit)) do add(run, line) end
    if notify and inspectable(unit) then run.queue[#run.queue + 1] = unit end
  end
  return run
end

local nextMember

-- The run is over: the inspect cleared, the report in the copy box, kept in SavedVariables, and the tally in chat.
local function finish(run)
  P.inspecting = nil
  ns.Off("INSPECT_READY", P.InspectReady)
  add(run, P.Row("ClearInspectPlayer"))
  VanguardDB.probe = type(VanguardDB.probe) == "table" and VanguardDB.probe or {}
  VanguardDB.probe.inspect = run.lines
  ns.ShowText(L["Vanguard inspect probe  Ctrl+C to copy"], table.concat(run.lines, "\n"))
  ns.Chat(ns.Format(L["Inspect probe done: {tally}. Saved in Vanguard.lua (SavedVariables) as probe.inspect."], { tally = P.Tally(run.lines) }))
  ns.Witness("33.1223", run.asked > 0 or nil)
end

-- The member asked about answered (how: a line), or its wait ran out: its links after, then the next member.
local function answered(run, how)
  local unit = run.unit
  run.unit = nil
  add(run, unit .. " INSPECT_READY: " .. how)
  add(run, linkLine(unit, "after"))
  nextMember(run)
end

-- The wait for a member's answer, P.INSPECT_WAIT seconds on: nothing came, if the run still waits for that member.
local function waitOver(run, unit)
  return function()
    if P.inspecting == run and run.unit == unit then answered(run, "none in " .. P.INSPECT_WAIT .. " s") end
  end
end

-- Asks the client for the next member's items (NotifyInspect) and waits for its answer; past the last member, or once
-- a fight has started, the run ends with what it has.
nextMember = function(run)
  local unit = table.remove(run.queue, 1)
  if ns.InCombat() and unit then add(run, "stopped: a fight started") end
  if not unit or ns.InCombat() then return finish(run) end
  run.unit, run.at, run.asked = unit, GetTime(), run.asked + 1
  add(run, P.Row("NotifyInspect", unit))
  C_Timer.After(P.INSPECT_WAIT, ns.Guard("timer probe inspect", waitOver(run, unit)))
end

-- Whether INSPECT_READY's player is the one asked about: "same" or "other" when both GUIDs are plain, else "hidden".
local function whose(guid, unit)
  local asked, came = ns.PlainText(ns.Client.Call("UnitGUID", unit)), ns.PlainText(guid)
  if not (asked and came) then return "hidden" end
  return asked == came and "same" or "other"
end

-- INSPECT_READY while the run waits: the answer for the member asked about (one for another player, someone else's
-- inspect, is left to its owner).
function P.InspectReady(_, guid)
  local run = P.inspecting
  local who = run and run.unit and whose(guid, run.unit)
  if not who or who == "other" then return end
  answered(run, string.format("after %.1f s, player %s", GetTime() - run.at, who))
end

-- /vg probe inspect: out of combat and in a party, the reads for each member, then an inspect of each in reach.
function P.Inspect()
  if ns.InCombat() then return ns.Chat(L["The inspect probe waits until the fight is over. Type it again after it."]) end
  if ns.PlainCall("IsInGroup") ~= true then return ns.Chat(L["The inspect probe needs a party: join one and type it again."]) end
  if P.inspecting then return ns.Chat(L["The inspect probe is already running."]) end
  if not ns.HasTimer() then return ns.Chat(L["The inspect probe needs the game's timer, which this client lacks."]) end
  P.inspecting = startRun()
  ns.On("INSPECT_READY", P.InspectReady)
  nextMember(P.inspecting)
end
