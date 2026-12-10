-- Instance prep, the raid list (on until you switch it off; docs/design/PLAYER-NEEDS.md, E3): in a raid instance or a
-- raid group the checklist card grows what a raid asks for on top of the supplies, reagents and worn gear it always
-- checks:
--   * on a ready check or /vg prep, a flask or elixir and a food buff (Well Fed), read from your own buffs out of
--     combat only and never while the client hides aura values (with the buff checks on, theirs stand instead, the
--     flask check counting elixirs too);
--   * inside a raid the list knows, the item a raider carries in when it is not in your bags or worn;
--   * inside a raid the list knows, a line with your resistance to the school its bosses hit with (the client's own
--     figure, as the character pane shows it: no amount is called enough, so it is a line, not a red row).
-- Repair gold is not on it: the client gives the repair cost only at a merchant who repairs; the durability row stands
-- for it.
-- UNVERIFIED: the raids' ids, schools and items are from the classic database, not checked in the Forever client;
-- /vg prep inside one shows what the list reads.

local ADDON, ns = ...

local L = ns.L

local PR = ns.GetModule("InstancePrep")

-- Where the client's answers sit: the instance id is GetInstanceInfo's eighth value, the effective resistance
-- UnitResistance's third; and fire's damage class (Enum.Damageclass).
PR.RAID_KEYS = { instanceIdAt = 8, effectiveResistanceAt = 3, fire = 2 }
local K = PR.RAID_KEYS

-- Raids by instance id (GetInstanceInfo's eighth value): the damage class (Enum.Damageclass) of the school its bosses
-- hit with, and the item a raider carries in ({ id, English name }: the row is counted by the id and named by the client,
-- the English name only until the client has the item's data, as a class reagent's row is), per client (ns.ClientData).
-- Retail's old raids ask for neither, and resistances are gone there.
PR.RAIDS = ns.ClientData({
  forever = {
    -- Molten Core and Onyxia's Lair: fire.
    [409] = { school = K.fire },
    [249] = { school = K.fire },
    -- Blackwing Lair: fire, and the Onyxia Scale Cloak against Nefarian's shadow flame.
    [469] = { school = K.fire, item = { 15138, "Onyxia Scale Cloak" } },
  },
  retail = {},
})

-- The resistance line's words, by damage class.
PR.RESISTANCE = { [K.fire] = L["Fire resistance: {value}"] }

-- Calls a client function by name (ns.Client.Call); nil when this client doesn't have it.
local ask = ns.Client.Call

-- Whether the raid list applies now: its switch is on and you are in a raid instance or a raid group.
function PR.RaidListOn()
  return PR.settings.raidList == true and (ns.Where() == "raid" or IsInRaid() == true)
end

-- The raid you stand in, as PR.RAIDS knows it, or nil (outside a raid, or one the list doesn't know).
local function thisRaid()
  if ns.Where() ~= "raid" then return nil end
  return PR.RAIDS[ns.PlainNumber((select(K.instanceIdAt, ask("GetInstanceInfo"))))]
end

-- A "missing" row for the raid's item when you carry none of it (a count the client hides makes no row), or nil.
local function itemRow(raid)
  local item = raid and raid.item
  if not (item and PR.Count(item[1]) == 0) then return nil end
  return { label = PR.ClientName(item[1]) or item[2], value = L["missing"] }
end

-- Whether your buffs can be read now: out of combat, and while the client shows aura values.
local function buffsReadable()
  return not ns.InCombat() and not ns.AurasSecret()
end

-- Appends a row to the list, unless there is none.
local function push(rows, row)
  if row then rows[#rows + 1] = row end
end

-- The raid list's rows: the raid's item when you lack it, then, on demand (a ready check, /vg prep) and while the buff
-- checks are off, a flask or elixir and a food buff you lack. None while the list doesn't apply.
function PR.RaidRows(onDemand)
  if not PR.RaidListOn() then return {} end
  local rows = {}
  push(rows, itemRow(thisRaid()))
  if not (onDemand and not PR.settings.buffs and buffsReadable()) then return rows end
  push(rows, PR.Missing(unpack(PR.FlaskCheck())))
  push(rows, PR.Missing(L["Food buff"], PR.FOOD))
  return rows
end

-- Your resistance to a damage class (the client's effective figure), or nil when the client can't or won't say.
local function resistance(class)
  return ns.PlainNumber((select(K.effectiveResistanceAt, ask("UnitResistance", "player", class))))
end

-- The raid list's lines under the rows: your resistance to the school of the raid you stand in, when the list knows it.
function PR.RaidLines()
  local raid = PR.RaidListOn() and thisRaid()
  local words = raid and PR.RESISTANCE[raid.school]
  local value = words and resistance(raid.school)
  if not value then return {} end
  return { { ns.Format(words, { value = value }), "line" } }
end
