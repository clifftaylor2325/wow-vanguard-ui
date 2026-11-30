// Raid night for the raid frames (H63 wave 6, lot g): generated chains of the changes a raid night brings, at 10, 20
// and 40 players, each change made in a fight on one client and out of one on another, first with values plain and
// then with them hidden as an instance hides them. After every change, two frames into its fight on the client where
// it came in one (H63-6-R2) as well as after the fights:
//   * no error, blocked call or taint break (the error guard judges every client);
//   * every shown tile shows the unit the group header gave it, and nothing left from the unit that held it before:
//     its name, class colour, role mark, down word, aura icons (only that unit's, its HoTs shown, its dispel wash),
//     raid icon, ready check and resurrection marks, range fade, threat strip and incoming heals; the tile filed as
//     you (RF.byUnit.player, RaidStatus's isPlayer) is the one showing you (H59-R1); each main tank tile names its unit;
//     the party pet tiles name their pets; the group threat panel lists nobody twice, and you and the tank after a pull;
//   * a tile that has had aura rows keeps them (only one first given a unit in a fight waits for them, H63-6-R1);
//   * the lot's frames converge: once the fight is over they are where and how the same change made out of a fight
//     leaves them (a second client makes it before the same fight).
// The raid is the world's own units (world.units: the secret-argument refusal and the driver block in force). The
// client's secure group header is not modelled (W05/hunt-u.json harnessGaps): its part is test code (__rnApply),
// which orders the raid by group then raid index as configureChildren does with groupBy GROUP
// (Blizzard_RestrictedAddOnEnvironment/SecureGroupHeaders.lua), and sets a tile's unit only when it changes, so a tile
// whose token now names someone else (raid tokens close up when a player leaves) gets no attribute change: the
// harder case.

import { describe, expect, it } from "vitest";
import { createAddon } from "../lib/lua-harness.mjs";
import { modulesOffLua } from "../lib/login-scope.mjs";
import { SETUP_DONE } from "./helpers.mjs";

// Saved variables: the lot's modules on (the party pets and the group threat panel switched on), the heavy modules
// outside the lot off.
const SAVED = `${SETUP_DONE}${modulesOffLua(["ActionBars", "PlayerAuras", "InstancePrep", "RaidTools", "FrameAuras"])}
VanguardDB.profiles.Default.PartyExtras = { show = true }
VanguardDB.profiles.Default.GroupThreat = { show = true }
`;

// TEST-ONLY world: the roster (RN.members in raid index order, you among them), the header's part (__rnApply), the
// changes a raid night brings (each a __rn* function), the hidden values of an instance (__rnHidden) and the check of
// every tile against its unit (__rnCheck).
const WORLD = String.raw`
  local W = __wfgWorld
  RN = { members = {}, mode = "raid", hidden = false, made = 0 }
  local P = W.units.player
  local CLASSES = { "WARRIOR", "PRIEST", "MAGE", "DRUID", "ROGUE", "PALADIN", "HUNTER", "WARLOCK" }
  local ROLES = { WARRIOR = "TANK", PRIEST = "HEALER", DRUID = "HEALER", PALADIN = "HEALER" }

  -- A new member of class number k, in group g.
  function __rnMember(k, g)
    RN.made = RN.made + 1
    local class = CLASSES[(k - 1) % #CLASSES + 1]
    local m = { name = "TEST-ONLY P" .. RN.made, class = class, hp = 400 + RN.made, maxhp = 1000, power = 10, maxpower = 100,
      ptype = 0, ptypeName = "MANA", isPlayer = true, connected = true, role = ROLES[class] or "DAMAGER", level = 60, subgroup = g }
    if RN.hidden then m.hp, m.maxhp = W.secret(m.hp), W.secret(m.maxhp) end
    return m
  end

  -- Every token that names a member now: its raid or party token, and "player" for you.
  function __rnTokens(m)
    local out = {}
    for token, u in pairs(W.units) do
      if u == m and (token:match("^raid%d+$") or token:match("^party%d$") or token == "player") then out[#out + 1] = token end
    end
    table.sort(out)
    return out
  end

  -- Fires a unit event for every token that names the member, as the client sends one per token.
  function __rnFire(m, event)
    for _, token in ipairs(__rnTokens(m)) do __wfgStub.fire(event, token) end
  end

  -- The raid tiles 1 to 40 and the main tank tiles 1 to 4, made at login out of a fight as the addon's precreate has
  -- the client's header make them (test code here, the header not being modelled).
  local function spawn(h, name, index)
    local b = _G[name]
    if b then return b end
    b = CreateFrame("Button", name, h, "SecureUnitButtonTemplate")
    local w, height = h:GetAttribute("vg-width"), h:GetAttribute("vg-height")
    b:SetSize(w, height)
    b:SetPoint("TOPLEFT", h, "TOPLEFT", 0, -(index - 1) * height)
    h:SetSize(w, math.max(h:GetHeight(), index * height))
    h.initialConfigFunction(h, name)
    b:Hide()
    return b
  end
  function __rnSpawn()
    for i = 1, 40 do spawn(Vanguard_Raid, "Vanguard_RaidUnitButton" .. i, i) end
    if Vanguard_MainTanks then for i = 1, 4 do spawn(Vanguard_MainTanks, "Vanguard_MainTanksUnitButton" .. i, i) end end
  end

  -- The header points a tile at a unit (nil hides it); the unit attribute is set only when it changes.
  local function point(b, unit)
    if not b then return end
    if b:GetAttribute("unit") ~= unit then b:SetAttribute("unit", unit) end
    if unit then b:Show() else b:Hide() end
  end

  -- The raid header's order: by group, then raid index (groupBy GROUP); in a party you first, then party1 to 4.
  local function order()
    local out = {}
    if #RN.members < 2 then return out end
    if RN.mode == "party" then
      out[1] = "player"
      for i = 1, #RN.members - 1 do out[#out + 1] = "party" .. i end
      return out
    end
    local idx = {}
    for i = 1, #RN.members do idx[i] = i end
    table.sort(idx, function(a, b)
      local ga, gb = RN.members[a].subgroup or 1, RN.members[b].subgroup or 1
      if ga ~= gb then return ga < gb end
      return a < b
    end)
    for _, i in ipairs(idx) do out[#out + 1] = "raid" .. i end
    return out
  end

  -- The group tokens written again from RN.members: raid1.. in a raid, party1.. (everyone but you) in a party.
  local function tokens()
    for i = 1, 40 do W.units["raid" .. i] = nil end
    for i = 1, 4 do W.units["party" .. i] = nil end
    if #RN.members < 2 then return end
    local j = 0
    for i, m in ipairs(RN.members) do
      if RN.mode == "raid" then W.units["raid" .. i] = m
      elseif m ~= P then j = j + 1 W.units["party" .. j] = m end
    end
  end

  -- The main tank header (groupFilter MAINTANK,MAINASSIST; raid only): the assigned members, in raid index order.
  local function tanks()
    local n = 0
    for i, m in ipairs(RN.members) do
      if RN.mode == "raid" and m.assignment and n < 4 then n = n + 1 point(_G["Vanguard_MainTanksUnitButton" .. n], "raid" .. i) end
    end
    for k = n + 1, 4 do point(_G["Vanguard_MainTanksUnitButton" .. k], nil) end
  end

  -- The roster changed: tokens rewritten, the headers point their tiles (in a fight too: the client's header is
  -- secure code), and GROUP_ROSTER_UPDATE.
  function __rnApply()
    tokens()
    local list = order()
    for i = 1, 40 do point(_G["Vanguard_RaidUnitButton" .. i], list[i]) end
    tanks()
    __wfgStub.fire("GROUP_ROSTER_UPDATE")
  end

  -- A raid of n with you in group 1 at raid index 2 (a party of n when party is set).
  function __rnStart(n, party)
    RN.mode = party and "party" or "raid"
    RN.members = {}
    for i = 1, n do RN.members[i] = i == 2 and P or __rnMember(i, math.floor((i - 1) / 5) + 1) end
    P.subgroup = 1
    __rnApply()
  end

  -- Roster changes ------------------------------------------------------------------------
  -- count players join, each into the first group with room (the last when all are full).
  function __rnJoin(count)
    for _ = 1, count do
      local sizes = {}
      for _, m in ipairs(RN.members) do sizes[m.subgroup or 1] = (sizes[m.subgroup or 1] or 0) + 1 end
      local g = 1
      while (sizes[g] or 0) >= 5 and g < 8 do g = g + 1 end
      if #RN.members < 40 then table.insert(RN.members, __rnMember(RN.made + 1, g)) end
    end
    __rnApply()
  end
  -- Players join until the group is k strong.
  function __rnFillTo(k)
    if #RN.members < k then __rnJoin(k - #RN.members) end
  end
  -- The member at raid index i leaves (the tokens after it close up); you never leave: the one after you does.
  function __rnLeave(i)
    i = math.min(i, #RN.members)
    if RN.members[i] == P then i = i < #RN.members and i + 1 or i - 1 end
    table.remove(RN.members, i)
    __rnApply()
  end
  -- Everyone after the first n leaves at once (you stay).
  function __rnShrink(n)
    local kept = {}
    for i, m in ipairs(RN.members) do if i <= n or m == P then kept[#kept + 1] = m end end
    RN.members = kept
    __rnApply()
  end
  -- The member at raid index i moves to group g.
  function __rnMove(i, g)
    RN.members[math.min(i, #RN.members)].subgroup = g
    __rnApply()
  end
  -- You move to group g.
  function __rnMoveYou(g)
    P.subgroup = g
    __rnApply()
  end
  -- The party becomes a raid, or the raid a party (at most five kept).
  function __rnConvert(mode)
    RN.mode = mode
    if mode == "party" then __rnShrink(5) else __rnApply() end
  end

  -- Unit changes ----------------------------------------------------------------------------
  -- The member at raid index i (the last one when the group is smaller now).
  local function at(i) return RN.members[math.min(i, #RN.members)] end
  -- Your HoT (a buff you cast and can apply: RAID; on Retail the client's RAID_IN_COMBAT flag too) on member i.
  function __rnHot(i, name)
    local m = at(i)
    local token = __rnTokens(m)[1]
    W.addAura(token, { name = "TEST-ONLY " .. name, duration = 15, spellId = 774, sourceUnit = "player", isRaid = true, __words = { RAID_IN_COMBAT = true } })
  end
  -- A Magic debuff you can dispel (RAID) on member i, and a curse you cannot.
  function __rnDebuff(i)
    local token = __rnTokens(at(i))[1]
    W.addAura(token, { name = "TEST-ONLY Shadow Word", duration = 20, isHarmful = true, dispelName = "Magic", isRaid = true, spellId = 589 })
    W.addAura(token, { name = "TEST-ONLY Curse", duration = 20, isHarmful = true, dispelName = "Curse", spellId = 980 })
  end
  -- Member i dies (ghost: released), with someone resurrecting it when rez is set.
  function __rnDie(i, ghost, rez)
    local m = at(i)
    m.hp, m.dead, m.ghost, m.incomingRes = RN.hidden and W.secret(0) or 0, true, ghost or nil, rez or nil
    __rnFire(m, "UNIT_HEALTH")
    if rez then __rnFire(m, "INCOMING_RESURRECT_CHANGED") end
  end
  -- Member i goes offline.
  function __rnOffline(i)
    local m = at(i)
    m.connected = false
    __rnFire(m, "UNIT_CONNECTION")
  end
  -- A ready check: everyone waiting, odd raid indices answer ready and member 3 not ready, then it ends.
  function __rnReady()
    for i, m in ipairs(RN.members) do m.readyCheck = "waiting" end
    __wfgStub.fire("READY_CHECK", "TEST-ONLY Leader", 30)
    for i, m in ipairs(RN.members) do
      if i % 2 == 1 then m.readyCheck = i == 3 and "notready" or "ready" __rnFire(m, "READY_CHECK_CONFIRM") end
    end
    __wfgStub.fire("READY_CHECK_FINISHED")
  end
  -- Members from..to out of range (you among them when you are), as UnitInRange answers.
  function __rnRange(from, to)
    for i = from, math.min(to, #RN.members) do RN.members[i].inRange = RN.hidden and W.secret(false) or false end
  end
  -- A skull on member i (RAID_TARGET_UPDATE).
  function __rnIcon(i)
    at(i).raidTarget = 8
    __wfgStub.fire("RAID_TARGET_UPDATE")
  end
  -- Member i has aggro, member j incoming heals.
  function __rnThreatHeals(i, j)
    at(i).threat = 3
    __rnFire(at(i), "UNIT_THREAT_SITUATION_UPDATE")
    at(j).incomingHeals = 250
    __rnFire(at(j), "UNIT_HEAL_PREDICTION")
  end
  -- Member i made main tank (the main tank header shows it).
  function __rnTank(i)
    at(i).assignment = "MAINTANK"
    __rnApply()
  end
  -- You pull a hostile non-boss unit: member i (the tank) holds it at 100%, you at 60%; the group threat panel lists
  -- you both (RN.pulled names the tank while your target is that unit).
  function __rnPull(i)
    W.setUnit("target", { name = "TEST-ONLY Core Hound", hp = 5000, maxhp = 5000, reaction = 2 })
    at(i).threat, at(i).threatPct, P.threat, P.threatPct = 3, 100, 1, 60
    RN.pulled = __wfgRawType(at(i).name) == "string" and at(i).name or nil
    __rnFire(P, "UNIT_THREAT_SITUATION_UPDATE")
    __wfgStub.fire("UNIT_THREAT_LIST_UPDATE", "target")
  end
  -- You target member i.
  function __rnTarget(i)
    RN.pulled = nil
    W.units.target = at(i)
    __wfgStub.fire("PLAYER_TARGET_CHANGED")
  end
  -- You target a player outside the group whose identity the client hides (UnitDocumentation.lua,
  -- SecretWhenUnitIdentityRestricted / SecretWhenUnitNameIdentityRestricted).
  function __rnOutsider()
    RN.pulled = nil
    W.units.target = { name = W.secret("TEST-ONLY Rogue"), guid = W.secret("TEST-ONLY-GUID"), class = W.secret("ROGUE"), className = W.secret("Rogue"),
      role = W.secret("NONE"), hp = W.secret(100), maxhp = W.secret(100), reaction = 2, isPlayer = true }
    __wfgStub.fire("PLAYER_TARGET_CHANGED")
  end
  -- Party member j summons a pet, or dismisses it (nil).
  function __rnPet(j, name)
    local m = W.units["party" .. j]
    if name then m.pet = "partypet" .. j W.setUnit("partypet" .. j, { name = "TEST-ONLY " .. name, hp = 200, maxhp = 200, controlled = true })
    else m.pet = nil W.removeUnit("partypet" .. j) end
    __wfgStub.fire("UNIT_PET", "party" .. j)
  end

  -- Out of the instance (a loading screen: PLAYER_ENTERING_WORLD): every value plain again (health, range), geometry plain.
  function __rnPlain()
    RN.hidden, RN.threatToggled = false, true
    W.aurasSecret, W.threatSecret, W.instance = false, false, false
    for _, m in ipairs(RN.members) do
      if __wfgRawType(m.hp) == "table" then m.hp, m.maxhp = rawget(m.hp, "n"), rawget(m.maxhp, "n") end
      if __wfgRawType(m.inRange) == "table" then m.inRange = false end
    end
    W.secretGeometry(nil)
    __wfgStub.fire("PLAYER_ENTERING_WORLD", false, false)
    __wfgStub.fire("ZONE_CHANGED_NEW_AREA")
  end
  -- An instance: aura information, health, threat and range hidden from addons (every unit's health secret; new
  -- members join with it secret), and derived secret geometry.
  function __rnHidden()
    RN.hidden, RN.threatToggled = true, true
    W.aurasSecret, W.threatSecret, W.instance = true, true, true
    for _, m in ipairs(RN.members) do
      if __wfgRawType(m.hp) == "number" then m.hp, m.maxhp = W.secret(m.hp), W.secret(m.maxhp) end
      if m.inRange == false then m.inRange = W.secret(false) end
    end
    W.secretGeometry("derived")
    __wfgStub.fire("ZONE_CHANGED_NEW_AREA")
  end
`;

// The check of every shown tile against the unit the header gave it; returns a list of problems.
const CHECK = String.raw`
  local W, RF, RS, RH = __wfgWorld, ns.GetModule("RaidFrames"), ns.GetModule("RaidStatus"), ns.GetModule("RaidHealing")
  local UF = ns.GetModule("UnitFrames")
  local out = {}
  RN.everRows = RN.everRows or {}
  local function raw(v) return __wfgRawType(v) == "table" and getmetatable(v) and rawget(v, "n") or v end
  local function bad(b, what, got, want) out[#out + 1] = b:GetName() .. " (" .. tostring(b:GetAttribute("unit")) .. ") " .. what .. ": " .. tostring(got) .. ", want " .. tostring(want) end
  local function visible(w) return w and w:IsVisible() end
  local function owns(u, aura) for _, a in ipairs(u.auras or {}) do if a == aura then return true end end end
  local hotWord = ns.IsForever() and "isRaid" or "RAID_IN_COMBAT"
  local function myHot(a) return not a.isHarmful and a.sourceUnit == "player" and (hotWord == "isRaid" and a.isRaid or (a.__words or {}).RAID_IN_COMBAT) end
  local function rows(b) local r = { b.debuffRow, b.hotRow } for _, x in ipairs(b.indRows or {}) do r[#r + 1] = x end return r end
  local function downWord(u)
    if u.connected == false then return "Offline" end
    if u.ghost then return "Ghost" end
    if u.dead then return "Dead" end
  end
  local function checkAuras(b, u, down)
    for _, row in ipairs(rows(b)) do
      local c = row.frame
      if c:IsVisible() and W.unit(c.__unit) ~= u then bad(b, "aura row unit", c.__unit, "the tile's") end
      for _, g in ipairs(c.__groups or {}) do
        for _, btn in ipairs(g.buttons) do
          if btn:IsVisible() and btn.__aura and not owns(u, btn.__aura) then bad(b, "aura of another unit", btn.__aura.name, "none") end
        end
      end
    end
    if down or not b.hotRow then return end
    local want, shown = 0, 0
    for _, a in ipairs(u.auras or {}) do if myHot(a) then want = want + 1 end end
    for _, g in ipairs(b.hotRow.frame.__groups or {}) do for _, btn in ipairs(g.buttons) do if btn:IsVisible() and btn.__aura then shown = shown + 1 end end end
    if math.min(want, 3) ~= shown then bad(b, "HoTs shown", shown, math.min(want, 3)) end
    local dispel
    for _, a in ipairs(u.auras or {}) do if a.isHarmful and a.isRaid then dispel = true end end
    local washed = false
    for _, g in ipairs(b.debuffRow.frame.__groups or {}) do
      for _, btn in ipairs(g.buttons) do for _, d in ipairs(btn.__dispel or {}) do if d.texture:IsVisible() and btn.__aura and btn.__aura.isRaid then washed = true end end end
    end
    if (dispel or false) ~= washed then bad(b, "dispel wash", washed, dispel or false) end
  end
  local function checkMarks(b, u)
    if not b.raidIcon then return end
    local you = u == W.units.player
    if b.isPlayer ~= you then bad(b, "isPlayer", b.isPlayer, you) end
    if (b.raidIcon:IsShown() == true) ~= (u.raidTarget ~= nil) then bad(b, "raid icon", b.raidIcon:IsShown(), u.raidTarget ~= nil) end
    local answer = u.readyCheck
    if RS.readyFinished and answer == "waiting" then answer = "notready" end
    local spec = RS.readyRunning and answer and RS.READY[answer]
    local ready = b.ready:IsShown() and b.ready.__texture
    if (ready or nil) ~= (spec and spec[1] or nil) then bad(b, "ready mark", ready, spec and spec[1]) end
    local rez = u.incomingRes == true and not spec
    if (b.rez:IsShown() == true) ~= rez then bad(b, "resurrection mark", b.rez:IsShown(), rez) end
    local range = u.inRange
    if you or range == nil or range == true then
      if raw(b.__alpha or 1) ~= 1 then bad(b, "alpha", raw(b.__alpha), 1) end
    elseif range == false then
      if raw(b.__alpha) ~= RS.settings.fadeAlpha then bad(b, "alpha", raw(b.__alpha), RS.settings.fadeAlpha) end
    elseif b.__alphaFromBoolean ~= range then bad(b, "alpha from the hidden range", tostring(b.__alphaFromBoolean), "its unit's")
    end
  end
  local function checkHealing(b, u, down)
    if not b.heal then return end
    -- In a fight whose change hides or shows threat, a strip keeps its last state until its unit's next threat event
    -- (RH.TILE_EVENTS has none for the restriction changing; not held as a finding, H63-6-R2); the fight's end redraws it.
    if RN.judgingFight and RN.threatToggled then return end
    local threat = not W.threatSecret and __wfgRawType(u.threat) == "number" and u.threat >= 1
    if (b.threat:IsShown() == true) ~= (threat or false) then bad(b, "threat strip", b.threat:IsShown(), threat or false) end
    if b.heal:IsShown() and raw(b.heal.__value) ~= (u.incomingHeals or 0) then bad(b, "incoming heals", raw(b.heal.__value), u.incomingHeals or 0) end
  end
  for i, b in ipairs(RF.buttons) do
    local unit = b:GetAttribute("unit")
    local u = unit and W.unit(unit)
    if b:IsShown() and unit then
      if not u then bad(b, "unit", "none", "a unit")
      else
        if raw(b.name.__text) ~= raw(u.name) then bad(b, "name", raw(b.name.__text), raw(u.name)) end
        local r, g, bl = UF.HealthColor(unit)
        local c = b.topLine.__vertexColor or {}
        if b.topLine:IsShown() and (raw(c[1]) ~= r or raw(c[2]) ~= g or raw(c[3]) ~= bl) then bad(b, "class line", raw(c[1]) .. "," .. raw(c[2]) .. "," .. raw(c[3]), r .. "," .. g .. "," .. bl) end
        local mark = (u.assignment == "MAINTANK" or u.role == "TANK") and RF.ROLE_MARKS.TANK or u.role == "HEALER" and RF.ROLE_MARKS.HEALER or nil
        local roleShown = b.role:IsShown() and b.role.__texture or nil
        if roleShown ~= mark then bad(b, "role mark", roleShown, mark) end
        local down = downWord(u)
        if down and raw(b.status.__text) ~= ns.L[down] then bad(b, "down word", raw(b.status.__text), down) end
        if not down and (raw(b.status.__text) == ns.L.Dead or raw(b.status.__text) == ns.L.Offline or raw(b.status.__text) == ns.L.Ghost) then bad(b, "down word", raw(b.status.__text), "none") end
        if (RF.byUnit[unit] == b) ~= true then bad(b, "byUnit", tostring(RF.byUnit[unit] and RF.byUnit[unit]:GetName()), "this tile") end
        local you = u == W.units.player
        if (RF.byUnit.player == b) ~= you then bad(b, "filed as you", RF.byUnit.player == b, you) end
        if RN.everRows[b] and not b.debuffRow then bad(b, "aura rows", "none", "the ones it had (only a tile first given a unit in a fight waits for them)") end
        if b.debuffRow then checkAuras(b, u, down) end
        checkMarks(b, u)
        checkHealing(b, u, down)
      end
    end
  end
  for i = 1, 4 do
    local b = _G["Vanguard_MainTanksUnitButton" .. i]
    local unit = b and b:IsShown() and b:GetAttribute("unit")
    if unit and b.name and raw(b.name.__text) ~= raw(W.unit(unit).name) then bad(b, "main tank name", raw(b.name.__text), raw(W.unit(unit).name)) end
  end
  for i = 1, 4 do
    local b = _G["Vanguard_partypet" .. i]
    if b and b:IsShown() and b.name and raw(b.name.__text) ~= raw(W.unit("partypet" .. i).name) then bad(b, "pet name", raw(b.name.__text), raw(W.unit("partypet" .. i).name)) end
  end
  local panel, seen = Vanguard_GroupThreat, {}
  for _, r in ipairs(panel and panel:IsShown() and panel.rows or {}) do
    local name = r:IsShown() and raw(r.name.__text)
    if name and seen[name] then out[#out + 1] = "group threat lists " .. name .. " twice" end
    if name then seen[name] = true end
  end
  local pulled = RN.pulled and not W.threatSecret
  if pulled and not (seen[RN.pulled] and seen[raw(W.units.player.name)]) then out[#out + 1] = "group threat does not list you and " .. RN.pulled end
  for _, b in ipairs(RF.buttons) do if b.debuffRow then RN.everRows[b] = true end end
  return out
`;

// The lot's top frames, by the Lua pattern of the name after "Vanguard_".
const LOT = ["Raid", "RaidHolder", "RaidUnitButton%d+", "MainTanks", "MainTanksHolder", "MainTanksUnitButton%d+", "GroupThreat",
  "PartyExtras", "partypet%d", "party%dtarget"];

// What the player sees of the lot's frames (fight matrix u's view, narrowed to the lot; the lot's widgets are listed
// once as they are made, RNSNAP): each visible widget and each top frame, numbered under its top frame in creation order
// (an aura container under its tile instead: a tile's rows are made again one tile a frame after the grid's scale
// changes, in another order when a fight paused it; H63-6-R2): shown, alpha, scale, anchors, size, text, bar value,
// texture and their colours, a hidden value written as <secret>.
const SNAP = `
  local stub, out, label, count, list, auras = __wfgStub, {}, {}, {}, {}, {}
  local LOT = { ${LOT.map((x) => JSON.stringify(x)).join(", ")} }
  local function root(w) local r = w while r.__parent and r.__parent ~= UIParent do r = r.__parent end return r end
  local function plain(v) if __wfgRawType(v) == "table" then return "<secret>" end if __wfgRawType(v) == "number" then return math.floor(v * 100 + 0.5) / 100 end return v end
  local function colour(c) if not c then return "" end local o = {} for i = 1, 4 do o[i] = tostring(plain(c[i])) end return "(" .. table.concat(o, ",") .. ")" end
  local function inLot(name) for _, p in ipairs(LOT) do if name and name:match("^Vanguard_" .. p .. "$") then return true end end end
  local function anchors(w)
    local pts = {}
    for p, a in pairs(w.__points or {}) do
      local rel = a.rel and (label[a.rel] or a.rel.__name or (a.rel == w.__parent and "parent") or "other") or "nil"
      pts[#pts + 1] = p .. ">" .. tostring(rel) .. "." .. tostring(a.relPoint) .. "(" .. tostring(plain(a.x)) .. "," .. tostring(plain(a.y)) .. ")"
    end
    table.sort(pts)
    return table.concat(pts, " ")
  end
  RNSNAP = RNSNAP or { scanned = 0, lot = {} }
  for i = RNSNAP.scanned + 1, #stub.frames do
    local w = stub.frames[i]
    if stub.addonMade(w) and inLot(root(w).__name) then RNSNAP.lot[#RNSNAP.lot + 1] = w end
  end
  RNSNAP.scanned = #stub.frames
  for _, w in ipairs(RNSNAP.lot) do
    local top = root(w)
    if inLot(top.__name) and (top == w or w:IsVisible()) then
      if w.__kind == "AuraContainer" and label[w.__parent] then
        auras[w.__parent] = (auras[w.__parent] or 0) + 1
        label[w] = label[w.__parent] .. ">aura" .. auras[w.__parent]
      else
        count[top.__name] = (count[top.__name] or 0) + 1
        label[w] = top.__name .. "#" .. count[top.__name]
      end
      list[#list + 1] = w
    end
  end
  for _, w in ipairs(list) do
    local parts = { w.__kind, w.__shown and "shown" or "hidden", w:IsVisible() and "visible" or "unseen", "a" .. tostring(plain(w.__alpha or 1)), "s" .. tostring(plain(w.__scale or 1)), anchors(w), "w" .. tostring(plain(w.__width)) .. "h" .. tostring(plain(w.__height)) }
    if w.__kind == "FontString" then parts[#parts + 1] = "t=" .. tostring(plain(w.__text)) .. " " .. colour(w.__textColor) end
    if w.__kind == "StatusBar" then parts[#parts + 1] = "v=" .. tostring(plain(w.__value)) .. "/" .. tostring(plain(w.__max)) .. " " .. colour(w.__barColor) end
    if w.__kind == "Texture" then parts[#parts + 1] = "tex=" .. tostring(w.__texture) .. " " .. colour(w.__vertexColor) .. colour(w.__color) end
    if root(w) == w then parts[#parts + 1] = "unit=" .. tostring(w.__attributes and w.__attributes.unit) end
    out[#out + 1] = label[w] .. "\\t" .. table.concat(parts, " ")
    if w.auraStale then out[#out + 1] = label[w] .. ">stale\\tyes" end
  end
  table.sort(out)
  return table.concat(out, "\\n")
`;

// Lua: whether every tile the raid aura module keeps built ahead has its rows, made for the zones now (RA.TilesAhead,
// one tile a frame; a stale tile keeps its old rows until then).
const BUILT = `local RF, RA = ns.GetModule("RaidFrames"), ns.GetModule("RaidAuras")
  for i = 1, RA.TilesAhead() do if not RF.buttons[i].debuffRow or RF.buttons[i].auraStale then return false end end
  return true`;

// Lets a client finish building its aura rows ahead (one tile a frame, at most 60 frames). A new grid scale makes
// every tile's rows again (H63-5-1): a client part-way through that is not yet where it ends, and the tile it has
// reached depends on how many tiles a fight made wait.
function buildAhead(addon) {
  for (let frame = 0; frame < 60 && !addon.eval(BUILT); frame++) addon.advance(0.25);
}

// A client logged in out of a fight with the lot's modules on, its tiles made, and the group of `start` (Lua) on
// them; the aura rows built ahead (one tile a frame) before the night starts.
function client(start, clientLua = "") {
  const addon = createAddon({ savedVariables: SAVED, client: clientLua });
  addon.eval(WORLD);
  addon.login();
  addon.eval(`__rnSpawn() ${start}`);
  buildAhead(addon);
  addon.advance(0.5);
  return addon;
}

// One fight on a client, with `lua` (a change) run inside it when given, judged two frames in by the tile check
// (whatever a tile shows wrongly in the fight is repaired when it ends, RaidHealing's PLAYER_REGEN_ENABLED). Nothing
// waits for the aura rows after it (H63-6-R2): the next change's fight may start while they are being made, as the
// next pull can after the raid crossed ten or 25. Returns the in-fight check's problems.
function fight(addon, lua = "") {
  addon.world.combat(true);
  addon.eval("RN.threatToggled = nil");
  if (lua) addon.eval(lua);
  addon.advance(0.5);
  const problems = Object.values(addon.eval(`RN.judgingFight = true local out = (function() ${CHECK} end)() RN.judgingFight = nil return out`) || {});
  addon.world.combat(false);
  addon.advance(1);
  return problems;
}

// The view of a client's lot frames (SNAP, one line per widget) as { label: reading }.
function view(addon) {
  return Object.fromEntries(addon.eval(SNAP).split("\n").map((line) => line.split("\t")));
}

// One change on both clients of a pair: in a fight on one, before the same fight on the other. Returns, for each,
// the tile check's problems and the view of the lot's frames.
function step(pair, lua) {
  const during = fight(pair.fight, lua).map((p) => `during it: ${p}`);
  pair.calm.eval(lua);
  fight(pair.calm);
  const [inFight, calm] = [pair.fight, pair.calm].map((addon) => ({ problems: Object.values(addon.eval(CHECK) || {}), view: view(addon) }));
  inFight.problems.unshift(...during);
  return [inFight, calm];
}

// Whether a view line is a tile's aura row, or its stale mark, for a tile that is stale on either client: its rows are
// made again for the grid's new scale one tile a frame, and a fight pauses that (Modules/RaidAuras.lua), so the
// client whose change came in a fight may be a few tiles behind; till then the tile keeps its old rows, which the
// tile check judges (they show its unit).
function rebuilding(key, staleTiles) {
  return staleTiles.some((tile) => key === `${tile}>stale` || key.startsWith(`${tile}>aura`));
}

// The lines where two views differ, each with both readings (a tile still being made again on either client aside).
function differences(inFight, calm) {
  const keys = [...new Set([...Object.keys(inFight), ...Object.keys(calm)])].sort();
  const staleTiles = keys.filter((k) => k.endsWith(">stale")).map((k) => k.slice(0, -">stale".length));
  return keys.filter((k) => inFight[k] !== calm[k] && !rebuilding(k, staleTiles))
    .map((k) => `${k}\n    in a fight: ${inFight[k]}\n    out of one: ${calm[k]}`);
}

// One change of a chain: nothing when both clients pass the tile check and converge, else its name and what failed.
function failures(pair, cell) {
  const [inFight, calm] = step(pair, cell.lua);
  const lines = [...inFight.problems.map((p) => `in a fight: ${p}`), ...calm.problems.map((p) => `out of one: ${p}`),
    ...differences(inFight.view, calm.view)];
  return lines.length ? [`${cell.id}:\n  ${lines.slice(0, 8).join("\n  ")}`] : [];
}

// The changes a raid night brings to a raid of n with values plain: churn around you (H59-R1), your HoTs (#894) and
// the dispel wash with the tile reused under them, the ready check and resurrection marks with the tiles reused under
// them, dead, ghost, offline, range and a raid icon, main tanks, threat and heals, targets.
const PLAIN = [
  (n) => ({ id: `${n}: a player ahead of you leaves (you take their token)`, lua: "__rnLeave(1)" }),
  (n) => ({ id: `${n}: one more leaves, then the raid fills back up`, lua: `__rnLeave(5) __rnFillTo(${n})` }),
  (n) => ({ id: `${n}: your HoTs on you and a member (#894), a debuff you can dispel, the one before it leaves`,
    lua: "__rnHot(1, 'Rejuvenation') __rnHot(3, 'Renew') __rnHot(3, 'Regrowth') __rnDebuff(4) __rnLeave(3)" }),
  (n) => ({ id: `${n}: you move to the last group`, lua: `__rnMoveYou(${Math.min(8, Math.ceil(n / 5) + 1)})` }),
  (n) => ({ id: `${n}: a ready check, then a player ahead leaves while the answers linger`, lua: "__rnReady() __rnLeave(2)" }),
  (n) => ({ id: `${n}: a member dies with a resurrection coming, another releases, one goes offline`, lua: "__rnDie(5, false, true) __rnDie(6, true) __rnOffline(7)" }),
  (n) => ({ id: `${n}: the resurrected member's tile reused, half the raid out of range (you among them), a skull`,
    lua: `__rnLeave(4) __rnRange(1, ${Math.floor(n / 2)}) __rnIcon(6)` }),
  (n) => ({ id: `${n}: a main tank assigned, aggro on it, heals coming to another, a member moves group, a pull: the threat panel lists the tank and you`,
    lua: "__rnTank(7) __rnThreatHeals(7, 8) __rnMove(8, 1) __rnPull(7)" }),
  (n) => ({ id: `${n}: the main tank leaves, you target a member, then an outsider whose identity is hidden`, lua: "__rnLeave(6) __rnTarget(4) __rnOutsider()" }),
];
// The plain night's changes for a raid of n.
const plainNight = (n) => PLAIN.map((cell) => cell(n));

// The same night's churn once an instance hides the values (the toggle itself first when `enter`).
function hiddenNight(n, enter = true) {
  return [
    ...(enter ? [{ id: `${n}: instance: auras, health, threat and range hidden, geometry derived`, lua: "__rnHidden()" }] : []),
    { id: `${n} hidden: a player ahead of you leaves, the raid fills back up, the last ones out of range`,
      lua: `__rnLeave(1) __rnFillTo(${n}) __rnRange(${n - 3}, ${n})` },
    { id: `${n} hidden: HoTs and a dispellable debuff, then that tile reused, aggro and heals`,
      lua: "__rnHot(2, 'Rejuvenation') __rnDebuff(3) __rnLeave(2) __rnThreatHeals(3, 4)" },
    { id: `${n} hidden: a member dies with a resurrection coming, you move group`, lua: "__rnDie(4, false, true) __rnMoveYou(2)" },
  ];
}

// A party's night that becomes a raid of ten: pets come and go, HoTs, a debuff and a death; it becomes a raid and
// fills to ten in one moment; the raid's night, past ten and back, hidden; then back to five and a party again.
const TEN_NIGHT = [
  { id: "party: a pet summoned", lua: "__rnPet(1, 'Imp')" },
  { id: "party: HoTs, a debuff, a death with a resurrection coming", lua: "__rnHot(2, 'Renew') __rnDebuff(3) __rnDie(4, false, true)" },
  { id: "party: the pet dismissed, another summoned", lua: "__rnPet(1, nil) __rnPet(2, 'Wolf')" },
  { id: "party to raid, filled to ten in the same moment, HoTs and a debuff on the newcomers", lua: "__rnConvert('raid') __rnJoin(5) __rnHot(8, 'Renew') __rnDebuff(9)" },
  ...plainNight(10),
  { id: "10: the raid goes past ten", lua: "__rnFillTo(11)" },
  { id: "10: the next pull right after the raid went past ten", lua: "" },
  { id: "10: and back to ten", lua: "__rnShrink(10)" },
  { id: "10: the next pull right after it came back to ten", lua: "" },
  ...hiddenNight(10),
  { id: "10 hidden: back to five", lua: "__rnShrink(5)" },
  { id: "10 hidden: raid to party", lua: "__rnConvert('party')" },
];

// A raid of 40's night, plain then hidden; it drops to 20 in the instance, leaves it, and at the end drops to five.
const FORTY_NIGHT = [
  ...plainNight(40),
  ...hiddenNight(40),
  { id: "40 hidden: the raid drops to 20", lua: "__rnShrink(20)" },
  { id: "40 hidden: the next pull right after the raid dropped to 20", lua: "" },
  ...hiddenNight(20, false),
  { id: "20: out of the instance, values plain again", lua: "__rnPlain()" },
  ...plainNight(20).slice(1, 5),
  { id: "20: the raid drops to five", lua: "__rnShrink(5)" },
];

// A chain plays 20 to 30 changes on two clients: on a busy machine that outlasts the local 30 s default
// (vitest.config.mjs), so each long case gets the CI timeout's room and more (H63-6-R3).
const LONG = 240_000;

// Runs a chain on two fresh clients that start from `start`: every change passes the tile check and converges.
function nightCase(title, start, cells, clientLua) {
  it(title, { timeout: LONG }, () => {
    const pair = { fight: client(start, clientLua), calm: client(start, clientLua) };
    expect(cells.flatMap((cell) => failures(pair, cell)), "every change passes the tile check and converges").toEqual([]);
  });
}

// A frame of the client, 1/60 s.
const FRAME = 1 / 60;

// Lua: how many tiles show a unit, and how many of those have no aura rows.
const BARE = `local RF = ns.GetModule("RaidFrames")
  local shown, bare = 0, 0
  for _, b in ipairs(RF.buttons) do
    if b:IsShown() and b:GetAttribute("unit") then shown = shown + 1 if not b.debuffRow then bare = bare + 1 end end
  end
  return shown .. " shown, " .. bare .. " bare"`;

// Lua: a debuff you can dispel and your HoT on the member the last shown tile holds; how many aura icons it shows.
const AURAS_ON_LAST = `local RF, W = ns.GetModule("RaidFrames"), __wfgWorld
  local last
  for _, b in ipairs(RF.buttons) do if b:IsShown() and b:GetAttribute("unit") then last = b end end
  local token = last:GetAttribute("unit")
  W.addAura(token, { name = "TEST-ONLY Shadow Word", duration = 300, isHarmful = true, dispelName = "Magic", isRaid = true, spellId = 589 })
  W.addAura(token, { name = "TEST-ONLY Renew", duration = 300, spellId = 774, sourceUnit = "player", isRaid = true })
  __wfgStub.fire("UNIT_AURA", token)
  __wfgStub.advance(0.5, 1 / 60)
  local icons = 0
  for _, row in ipairs({ last.debuffRow, last.hotRow }) do
    for _, g in ipairs(row.frame.__groups or {}) do for _, btn in ipairs(g.buttons) do if btn:IsVisible() and btn.__aura then icons = icons + 1 end end end
  end
  return icons`;

// H63-6-R1: a raid of `from` goes to `to` players in a fight (the grid's scale changes once it ends), and the next
// fight starts `delay` seconds after, mid-way through the tiles' rows being made for the new scale. 20 s into it:
// the tiles that show a unit and how many lack rows, the icons a dispellable debuff and a HoT on the last tile show,
// and the tile check's problems.
function pullAfterCrossing(from, to, delay) {
  const addon = client(`__rnStart(${from})`);
  addon.world.combat(true);
  addon.eval(to > from ? `__rnFillTo(${to})` : `__rnShrink(${to})`);
  addon.advance(2, FRAME);
  addon.world.combat(false);
  addon.advance(delay, FRAME);
  addon.world.combat(true);
  addon.advance(20, 0.25);
  return { tiles: addon.eval(BARE), icons: addon.eval(AURAS_ON_LAST), problems: Object.values(addon.eval(CHECK) || {}) };
}

// Lua: the aura containers the client has made so far.
const CONTAINERS = `local n = 0
  for _, w in ipairs(__wfgStub.frames) do if w.__kind == "AuraContainer" then n = n + 1 end end
  return n`;

// A raid of 10 that goes to 11, 10 and 11 out of a fight: the aura containers the client has made since login, after
// each crossing (its rows built ahead).
function containersAcrossTen() {
  const addon = client("__rnStart(10)");
  const atLogin = addon.eval(CONTAINERS);
  return ["__rnFillTo(11)", "__rnShrink(10)", "__rnFillTo(11)"].map((lua) => {
    addon.eval(lua);
    addon.advance(1, FRAME);
    buildAhead(addon);
    return addon.eval(CONTAINERS) - atLogin;
  });
}

// The tiles of a raid of 10 that goes to 11, and of one of 11 that goes back to 10, and the tile check's problems, in
// a fight 0.36 s after each crossing.
const acrossTen = () => [pullAfterCrossing(10, 11, 0.36), pullAfterCrossing(11, 10, 0.36)].map((run) => [run.tiles, run.problems]);

describe("raid night, the fight right after the raid crosses ten or 25 (H63-6-R1)", () => {
  it("a fight 0.4 s after the raid passed 25 keeps every tile's debuffs, dispel wash and HoTs", { timeout: LONG }, () => {
    expect(pullAfterCrossing(25, 26, 0.4)).toEqual({ tiles: "26 shown, 0 bare", icons: 2, problems: [] });
  });

  it("a fight 0.36 s after the raid passed ten, or came back to ten, keeps every tile's rows", { timeout: LONG }, () => {
    expect(acrossTen()).toEqual([["11 shown, 0 bare", []], ["10 shown, 0 bare", []]]);
  });

  it("a raid going 10, 11, 10, 11 out of a fight makes no new aura containers", { timeout: LONG }, () => {
    expect(containersAcrossTen(), "containers made since login, after each crossing").toEqual([0, 0, 0]);
  });
});

describe("raid night, raid frames", () => {
  nightCase(`WoW Forever, a party of five that becomes a raid of 10: ${TEN_NIGHT.length} changes`, "__rnStart(5, true)", TEN_NIGHT, "");
  nightCase(`WoW Forever, a raid of 40 that drops to 20 and to 5: ${FORTY_NIGHT.length} changes`, "__rnStart(40)", FORTY_NIGHT, "");
});
