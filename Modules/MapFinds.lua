-- Your finds, for Map layers (Modules/MapLayers.lua): where you gathered herbs, mined ore and opened chests,
-- remembered for the whole account, so every character sees every character's finds. A find is noted when your own
-- Herb Gathering, Mining or Opening cast on something named succeeds, at the spot you stand on (outdoors and in
-- cities: the game gives no position inside a dungeon); the same thing found again close by counts up instead of
-- adding a spot. Which casts count is told by the spell's name in the client's language. Nothing is read in a fight,
-- and a cast whose target or spell the client hides is skipped. An Opening cast on a box in your bags is not a chest.
-- Needs a look in game: that a gathering cast names its node as the cast's target.

local ADDON, ns = ...

local MF = {}
ns.MapFinds = MF

-- The casts that note a find, by kind: Herb Gathering, Mining and Opening (their names are read from the client).
MF.SPELLS = { herb = 2366, ore = 2575, chest = 3365 }
-- Finds kept; the share a prune keeps; how close (a share of the map) the same thing found again is the same spot.
MF.MAX, MF.KEEP, MF.NEAR = 1500, 0.9, 0.01

-- The store ---------------------------------------------------------------------------------------

-- The account-wide store: VanguardDB.finds = { spots = { { k = kind, n = name, m = map ID, x, y = 0 to 1, c = times
-- found, t = when last } } }.
function MF.Store()
  VanguardDB.finds = ns.Fill(type(VanguardDB.finds) == "table" and VanguardDB.finds or {}, { spots = {} })
  return VanguardDB.finds
end

-- Whether a saved find can be used: a known kind, a name, a map, plain coordinates, a count and a time.
function MF.Sound(f)
  local placed = type(f) == "table" and type(f.m) == "number" and type(f.x) == "number" and type(f.y) == "number"
  return placed and MF.SPELLS[f.k] ~= nil and type(f.n) == "string" and type(f.c) == "number" and type(f.t) == "number"
end

-- The finds on a map.
function MF.On(mapID)
  local out = {}
  for _, f in ipairs(MF.Store().spots) do
    if MF.Sound(f) and f.m == mapID then out[#out + 1] = f end
  end
  return out
end

-- How many finds are kept, and the newest one's time (0 with none).
function MF.Count()
  local n, newest = 0, 0
  for _, f in ipairs(MF.Store().spots) do
    if MF.Sound(f) then n, newest = n + 1, math.max(newest, f.t) end
  end
  return n, newest
end

-- Forgets every find.
function MF.Forget()
  VanguardDB.finds = nil
end

-- Keeps the finds made most lately, down to MF.KEEP of MF.MAX (a damaged entry goes first).
function MF.Prune()
  local spots = MF.Store().spots
  table.sort(spots, function(a, b) return (MF.Sound(a) and a.t or 0) > (MF.Sound(b) and b.t or 0) end)
  for i = #spots, math.floor(MF.MAX * MF.KEEP) + 1, -1 do spots[i] = nil end
end

-- Noting ------------------------------------------------------------------------------------------

-- The kept find of the same kind and name close to a spot, or nil.
local function sameFind(find)
  for _, f in ipairs(MF.Store().spots) do
    local close = MF.Sound(f) and f.m == find.m and math.abs(f.x - find.x) <= MF.NEAR and math.abs(f.y - find.y) <= MF.NEAR
    if close and f.k == find.k and f.n == find.n then return f end
  end
end

-- Keeps a find: the same one close by counts up and moves to the new spot's time, else it is added (past MF.MAX, pruned).
function MF.Remember(find)
  local kept = sameFind(find)
  if kept then kept.c, kept.t = kept.c + 1, find.t return kept end
  local spots = MF.Store().spots
  spots[#spots + 1] = find
  if #spots > MF.MAX then MF.Prune() end
  return find
end

-- The kind a cast's spell is (herb, ore or chest), by its name in the client's language; nil for any other.
function MF.Kind(spellID)
  local name = spellID and ns.SpellName(spellID)
  for kind, id in pairs(name and MF.SPELLS or {}) do
    if ns.SpellName(id) == name then return kind end
  end
end

-- What a cast's target names: a node's name; nil when hidden or empty, or for a box you carry (an Opening on an item).
local function targetName(kind, target)
  local name = ns.PlainText(target)
  if kind == "chest" and name and (ns.PlainNumber(ns.CallIf(C_Item, "GetItemCount", name)) or 0) > 0 then return nil end
  return name
end

-- Your cast was sent: a gathering one is held, with what it names, until it succeeds (UNIT_SPELLCAST_SUCCEEDED).
function MF.OnSent(_, _, target, castGUID, spellID)
  if ns.InCombat() or ns.IsSecret(castGUID) then return end
  local kind = MF.Kind(ns.PlainNumber(spellID))
  local name = kind and targetName(kind, target)
  MF.pending = name and { kind = kind, name = name, guid = castGUID } or nil
end

-- Your held gathering cast succeeded: noted where you stand (nothing when the client won't say where, or it is another cast).
function MF.OnSucceeded(_, _, castGUID)
  local held = MF.pending
  if not held or ns.IsSecret(castGUID) or castGUID ~= held.guid then return end
  MF.pending = nil
  local map, x, y = ns.Places.Here()
  if not map then return end
  MF.Remember({ k = held.kind, n = held.name, m = map, x = x, y = y, c = 1, t = ns.PlainNumber(ns.Client.Call("time")) or 0 })
  ns.Witness("33.1279")
end

-- Starts noting your finds through Map layers' scope (Modules/MapLayers.lua, Enable).
function MF.Enable(scope)
  MF.pending = nil
  scope:OnUnit("UNIT_SPELLCAST_SENT", MF.OnSent, "player")
  scope:OnUnit("UNIT_SPELLCAST_SUCCEEDED", MF.OnSucceeded, "player")
end
