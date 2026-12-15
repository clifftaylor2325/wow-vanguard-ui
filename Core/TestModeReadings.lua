-- Test mode's readings: what Vanguard costs, taken by itself during ordinary play while Test mode is on, so the
-- numbers a release publishes need no session of their own. Three kinds (docs/SMOKE-TEST.md 1.5 asks for the first by
-- hand): a minute stood still in a city or an inn (memory at its start and end, out of a fight, as /vg mem reads it),
-- a fight, and a raid's boss pull (the game's always-on profiler: time a frame and the slow frames, which it counts in
-- a fight too, read only at the fight's two ends). Kept on the build's record, the newest TestMode.READINGS_MAX of each.

local ADDON, ns = ...

local TM = ns.TestMode

-- Seconds a city reading lasts, seconds it waits after a login or a zone change for the loading's garbage to settle,
-- and the most readings of each kind kept.
TM.IDLE, TM.SETTLE, TM.READINGS_MAX = 60, 30, 3

-- The build's readings of one kind ("city", "fight", "raid"), oldest first; a reading past the cap pushes the oldest out.
local function keep(kind, reading)
  local list = TM.Readings()
  list[kind] = list[kind] or {}
  table.insert(list[kind], reading)
  if #list[kind] > TM.READINGS_MAX then table.remove(list[kind], 1) end
  ns.Witness("33.1212")
end

-- The city reading ---------------------------------------------------------------------------------

-- The minute under way: { kb, at, fights } when it started, or nil; and how many fights began this session.
local idle, fights, cityTaken = nil, 0, false

-- Ends the minute: kept when no fight began, the character still rests and memory can be read; otherwise dropped
-- and tried again on the next chance.
function TM.EndCity()
  local started, kb = idle, ns.Perf.Memory()
  idle = nil
  if not (started and kb and started.fights == fights and IsResting() and TM.Active()) then return end
  local seconds = math.max(1, GetTime() - started.at)
  keep("city", { at = ns.BugLog.Stamp(), startKB = started.kb, endKB = kb, rate = (kb - started.kb) / seconds })
  cityTaken = true
  ns.Witness("1.5")
end

-- Starts the minute once a session: Test mode on, resting, out of a fight, nothing under way and memory readable.
function TM.StartCity()
  if cityTaken or idle or not TM.Active() or ns.InCombat() or not IsResting() then return end
  local kb = ns.Perf.Memory()
  if not kb then return end
  idle = { kb = kb, at = GetTime(), fights = fights }
  C_Timer.After(TM.IDLE, ns.Guard("test mode city reading", TM.EndCity))
end

-- A chance to start it, once the loading has settled.
local function soon()
  if type(C_Timer) == "table" then C_Timer.After(TM.SETTLE, ns.Guard("test mode settle", TM.StartCity)) end
end

ns.On("PLAYER_ENTERING_WORLD", soon)
ns.On("PLAYER_UPDATE_RESTING", soon)

-- Frames kept where they were left (docs/SMOKE-TEST.md 3.2): once a login or reload has settled, with a frame of this
-- profile dragged somewhere of its own, each movable frame stands at its spot (out of a fight).
function TM.FramesKept()
  if TM.Active() and next(ns.Settings("positions")) ~= nil then ns.Witness("3.2", ns.MoversAtSpots()) end
end

-- After a login or reload, once the loading has settled.
local function framesSoon()
  if type(C_Timer) == "table" then C_Timer.After(TM.SETTLE, ns.Guard("test mode frames kept", TM.FramesKept)) end
end

ns.On("PLAYER_ENTERING_WORLD", framesSoon)

-- Fights and boss pulls --------------------------------------------------------------------------------

-- The fight under way: when it began, the profiler's slow-frame counts then, the group and whether a boss was pulled.
local fight

-- One of the profiler's numbers for Vanguard by name (Core/Perf.lua's P.METRICS), or nil without the profiler.
local function metric(name)
  local p = ns.Perf.Profiler()
  if not p then return nil end
  local enum = Enum and Enum.AddOnProfilerMetric
  return ns.PlainNumber(p.GetAddOnMetric(ADDON, (enum and enum[name]) or ns.Perf.METRICS[name]))
end

-- A fight began: its start is noted (a few numbers, nothing else in the fight).
local function fightStarted()
  fights = fights + 1
  if not TM.Active() then return end
  fight = { at = GetTime(), over5 = metric("CountTimeOver5Ms"), over10 = metric("CountTimeOver10Ms"), size = GetNumGroupMembers(), raid = IsInRaid() }
end

-- A boss was pulled in this fight.
local function bossPulled()
  if fight then fight.boss = true end
end

-- The slow frames of one kind since the fight began, or nil when either count is missing.
local function since(start, name)
  local now = metric(name)
  return start and now and now - start or nil
end

-- The fight ended: its length, Vanguard's time a frame at its end and its slow frames, kept as a fight or, for a
-- boss pulled in a raid, a raid reading (with the profiler's boss-fight average).
local function fightEnded()
  local f = fight
  fight = nil
  if not (f and TM.Active()) then return end
  local reading = { at = ns.BugLog.Stamp(), seconds = math.floor(GetTime() - f.at + 0.5), size = f.size, recent = metric("RecentAverageTime"),
    over5 = since(f.over5, "CountTimeOver5Ms"), over10 = since(f.over10, "CountTimeOver10Ms") }
  if f.raid and f.boss then reading.boss = metric("EncounterAverageTime") end
  keep(f.raid and f.boss and "raid" or "fight", reading)
end

ns.On("PLAYER_REGEN_DISABLED", fightStarted)
ns.On("ENCOUNTER_START", bossPulled)
ns.On("PLAYER_REGEN_ENABLED", fightEnded)
