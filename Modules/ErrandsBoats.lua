-- Boat and zeppelin timers, part of the errands (Modules/Errands.lua). Off until switched
-- on. A ride is spotted when the game gives no map position for you outside an instance,
-- a flight or the afterlife, three checks running. Landing saves the ride's time by route
-- (where you boarded > where you got off); the next ride from the same place counts down
-- from the time of the route you took last from there. Nothing here is read in combat.

local ADDON, ns = ...
local L = ns.L

local ER = ns.GetModule("Errands")

-- Seconds between checks, the checks that confirm a ride, and the shortest and longest ride saved.
ER.BOAT_POLL, ER.BOAT_CONFIRM, ER.BOAT_MIN, ER.BOAT_MAX = 1, 3, 20, 1800

-- The client's time now.
local function now()
  return ER.ask("GetTime") or 0
end

-- The name of the place you stand in (the sub-zone, else the zone), or nil.
local function placeName()
  local sub, zone = ER.ask("GetSubZoneText"), ER.ask("GetZoneText")
  if type(sub) == "string" and sub ~= "" then return sub end
  if type(zone) == "string" and zone ~= "" then return zone end
end

-- The client calls that rule a ride out when they answer true for you.
ER.NO_RIDE = { "UnitOnTaxi", "UnitIsDeadOrGhost" }

-- Whether nothing rules a ride out: you are not on a flight, dead or in an instance. A hidden answer rules it out
-- too (nothing is judged from what the client hides), and is never compared.
local function rideCanBe()
  for _, name in ipairs(ER.NO_RIDE) do
    local answer = ER.ask(name, "player")
    if ns.IsSecret(answer) or answer == true then return false end
  end
  local inside = ER.ask("IsInInstance")
  return not ns.IsSecret(inside) and not inside
end

-- True when the game gives no map position for you: on a boat or zeppelin, outside an
-- instance, a flight and the afterlife. A hidden map or position is no answer.
local function mapless()
  local map = C_Map
  if type(map) ~= "table" or type(map.GetBestMapForUnit) ~= "function" or type(map.GetPlayerMapPosition) ~= "function" then return false end
  local id = map.GetBestMapForUnit("player")
  if not id or ns.IsSecret(id) or not rideCanBe() then return false end
  local position = map.GetPlayerMapPosition(id, "player")
  return not ns.IsSecret(position) and position == nil
end

-- How many checks in a row may skip the map while you stand still where it placed you: a ship the client doesn't
-- count as moving you is still seen within this many seconds.
ER.STILL_SKIPS = 5

-- Where you stood at the last check (your world position), whether the map placed you there, and how many checks
-- in a row have skipped it since.
ER.spot = { skipped = 0 }

-- Your world position (two numbers), or nil when the client hides it or can't say.
local function worldSpot()
  local y, x = ER.ask("UnitPosition", "player")
  y, x = ns.PlainNumber(y), ns.PlainNumber(x)
  if y and x then return y, x end
end

-- True when you stand where the map last placed you, and fewer than ER.STILL_SKIPS checks have skipped it: no ride
-- can have started. Notes the spot.
local function stillPlaced(y, x)
  local spot = ER.spot
  local still = y ~= nil and spot.y == y and spot.x == x and spot.placed == true and spot.skipped < ER.STILL_SKIPS
  spot.skipped = still and spot.skipped + 1 or 0
  spot.y, spot.x = y, x
  return still
end

-- Whether the map gives no position for you. Standing still where it placed you, it is not asked again for a few
-- checks: the client makes a new table for each position it gives, and a bank or an auction house would make one
-- every second. While a ride may have started or is under way, it is asked at every check.
function ER.MaplessNow()
  if ER.boat == nil and stillPlaced(worldSpot()) then return false end
  local answer = mapless()
  ER.spot.placed = not answer
  return answer
end

-- The destination of the route you took last from a place, and its saved seconds (either may be nil).
function ER.BoatGuess(from)
  local to = from and ER.settings.boatLast[from]
  return to, to and ER.settings.boats[from .. " > " .. to]
end

-- The bar: a countdown on a route taken before, else "timing".
function ER.PaintBoat(b)
  local left = (b.known or 0) - (now() - b.start)
  ER.PaintRoute(ER.boatBar, b, left, L["Timing this ride"])
end

-- Off the boat: save a sane ride's time under its route, and put the bar away.
local function land(b)
  local took, to = now() - b.start, placeName()
  if b.from and to and b.from ~= to and took >= ER.BOAT_MIN and took <= ER.BOAT_MAX then
    ER.settings.boats[b.from .. " > " .. to] = math.floor(took + 0.5)
    ER.settings.boatLast[b.from] = to
  end
  ER.boat = nil
  ER.boatBar:Hide()
end

-- Still afloat: count the checks, and once enough agree, start (or go on painting) the ride.
local function afloat(b)
  b.seen = b.seen + 1
  if b.seen < ER.BOAT_CONFIRM then return end
  b.start = b.start or b.at
  ER.PaintBoat(b)
end

-- Ashore: a confirmed ride ends; a flicker is forgotten; walking about remembers where you are.
local function ashore(b)
  if b and b.start then return land(b) end
  ER.boat, ER.place = nil, placeName() or ER.place
end

-- One check, every ER.BOAT_POLL seconds (never in combat, where positions may be hidden).
function ER.PollBoat()
  if ns.InCombat() then return end
  if not ER.MaplessNow() then return ashore(ER.boat) end
  ER.boat = ER.boat or { from = ER.place, seen = 0, at = now() }
  if not ER.boat.known then ER.boat.to, ER.boat.known = ER.BoatGuess(ER.boat.from) end
  afloat(ER.boat)
end

-- The movable boat bar, hidden until a ride (made once a session).
local function buildBar()
  ER.boatBar = ER.TimerBar("Vanguard_BoatTimer", "boattimer", L["Boat timer"])
end

-- Starts watching for boat and zeppelin rides, on a client that has the map calls.
function ER.WatchBoats()
  if type(C_Map) ~= "table" then return end
  buildBar()
  ER.place = placeName()
  ER.scope:Every("boat poll", ER.BOAT_POLL, ER.PollBoat)
end
