// The fight matrix for the unit and raid frames (H63 wave 5, lot u): each change that can land mid-fight, made in a
// fight on one client and out of one on another, then the lot's frames compared once the fight is over. Each cell
// must leave no error, blocked call or taint break (the error guard judges every client), and converge: the frames
// where and how the same change leaves them out of a fight. A chain runs its cells one after another on the same two
// clients (the fight client makes each change in its own fight; the calm one makes it, then has the same fight), so
// a cell starts from what the cells before it left on both. The raid is the world's own units (world.units, the
// secret-argument refusal and the driver block in force), and the group headers' part is test code, as the client's
// secure header is.

import { describe, expect, it } from "vitest";
import { RETAIL_CLIENT, createAddon } from "../lib/lua-harness.mjs";
import { modulesOffLua } from "../lib/login-scope.mjs";
import { SETUP_DONE } from "./helpers.mjs";

// Saved variables: the lot's modules on (the party pets and the group threat panel switched on too), the other heavy
// modules off, and a second profile a talent group can name.
const SAVED = `${SETUP_DONE}${modulesOffLua(["ActionBars", "PlayerAuras", "InstancePrep", "RaidTools"])}
VanguardDB.profiles.Default.PartyExtras = { show = true }
VanguardDB.profiles.Default.GroupThreat = { show = true }
VanguardDB.profiles.Healer = { modules = { ActionBars = false, PlayerAuras = false, InstancePrep = false, RaidTools = false } }
`;

// TEST-ONLY game frames made before the addon loads: Edit Mode's manager, and the boss holder (a right managed frame,
// scripts/lib/wow-managed.lua) with its first secure button, which Vanguard parks.
const GAME_FRAMES = `
  EditModeManagerFrame = CreateFrame("Frame", "EditModeManagerFrame", UIParent)
  EditModeManagerFrame:Hide()
  BossTargetFrameContainer = CreateFrame("Frame", "BossTargetFrameContainer", UIParent)
  BossTargetFrameContainer:SetSize(200, 60)
  BossTargetFrameContainer:Hide()
  Boss1TargetFrame = CreateFrame("Button", "Boss1TargetFrame", BossTargetFrameContainer, "SecureUnitButtonTemplate")
  Boss1TargetFrame:SetSize(200, 60)
  Boss1TargetFrame:SetPoint("TOP")
  -- The game's BossTargetFrameMixin:UpdateShownState, SetShown(ShouldShow()), with a boss up (Blizzard_UnitFrame/
  -- Mainline/TargetFrame.lua): what the boss holder's frames do when an encounter brings them in.
  function Boss1TargetFrame:UpdateShownState() self:SetShown(true) end
`;

// TEST-ONLY world: a raid of three in world.units (raid2 is you, raid1 the main tank), the headers' part
// (__mxTile(i, unit): the raid header shows tile i for a unit, nil hides it; __mxTank: the main tank header's first
// tile), the hidden values of an instance (__mxHidden), and the events that follow a fight (__mxSettle).
const WORLD = `
  local W = __wfgWorld
  W.units.raid1 = { name = "TEST-ONLY Tank", class = "WARRIOR", hp = 300, maxhp = 1000, power = 10, maxpower = 100, ptype = 1, ptypeName = "RAGE", isPlayer = true, connected = true, role = "TANK", level = 60, assignment = "MAINTANK" }
  W.units.raid2 = W.units.player
  W.units.raid3 = { name = "TEST-ONLY Mage", class = "MAGE", hp = 800, maxhp = 800, power = 10, maxpower = 100, ptype = 0, ptypeName = "MANA", isPlayer = true, connected = true, role = "DAMAGER", level = 60 }
  local function spawn(h, name, index)
    local b = _G[name]
    if b then return b end
    b = CreateFrame("Button", name, h, "SecureUnitButtonTemplate")
    local w, height = h:GetAttribute("vg-width"), h:GetAttribute("vg-height")
    b:SetSize(w, height)
    b:SetPoint("TOPLEFT", h, "TOPLEFT", 0, -(index - 1) * height)
    h:SetSize(w, math.max(h:GetHeight(), index * height))
    h.initialConfigFunction(h, name)
    return b
  end
  local function point(b, unit)
    b:SetAttribute("unit", unit)
    if unit then b:Show() else b:Hide() end
  end
  function __mxTile(i, unit) point(spawn(Vanguard_Raid, "Vanguard_RaidUnitButton" .. i, i), unit) end
  function __mxTank(unit) if Vanguard_MainTanks then point(spawn(Vanguard_MainTanks, "Vanguard_MainTanksUnitButton1", 1), unit) end end
  function __mxJoin(i, class, role)
    W.units["raid" .. i] = { name = "TEST-ONLY P" .. i, class = class, hp = 500, maxhp = 500, isPlayer = true, connected = true, role = role, level = 60 }
    __mxTile(i, "raid" .. i)
    __wfgStub.fire("GROUP_ROSTER_UPDATE")
  end
  function __mxHidden()
    W.aurasSecret, W.threatSecret, W.instance = true, true, true
    for _, u in pairs(W.units) do
      if __wfgRawType(u.hp) == "number" then u.hp, u.maxhp = W.secret(u.hp), W.secret(u.maxhp) end
    end
    W.addAura("raid1", { name = "TEST-ONLY Renew", duration = 15, spellId = 139, sourceUnit = "player" })
    W.addAura("raid3", { name = "TEST-ONLY Curse", duration = 10, isHarmful = true, dispelName = "Curse", spellId = 980 })
    __wfgStub.fire("ZONE_CHANGED_NEW_AREA")
  end
  function __mxSettle()
    for _, t in ipairs({ "player", "raid1", "raid3", "target", "focus", "pet" }) do
      if UnitExists(t) then __wfgStub.fire("UNIT_HEALTH", t) __wfgStub.fire("UNIT_AURA", t) end
    end
  end
`;

// The headers show the raid: tiles 1 to 3 hold it, 4 to 12 are made and hidden (the addon makes all 40 out of a fight
// and the header only points them later), and the main tank header shows the tank.
const TILES = 'for i = 1, 12 do __mxTile(i, i <= 3 and "raid" .. i or nil) end __mxTank("raid1") __wfgStub.fire("GROUP_ROSTER_UPDATE")';

// The lot's top frames, by the Lua pattern of the name after "Vanguard_".
const LOT = ["player", "target", "focus", "pet", "targettarget", "focustarget", "party%d", "Raid", "RaidHolder", "RaidUnitButton%d+",
  "MainTanks", "MainTanksHolder", "MainTanksUnitButton%d+", "GroupThreat", "PartyExtras", "partypet%d", "party%dtarget", "StatusChip", "boss%d", "RaidRoster"];

// The game's frames the lot parks or hides.
const PARKED = ["PlayerFrame", "TargetFrame", "FocusFrame", "PetFrame", "BossTargetFrameContainer", "Boss1TargetFrame", "CompactRaidFrameContainer"];

// What the player sees of the lot's frames: each visible widget, and each top frame seen or not (with its attributes
// and mouse), numbered under its top frame in creation order: shown, alpha, scale, anchors, size, text, bar value, texture
// and their colours, a hidden value written as <secret>. Then the parked game frames' parent, shown and alpha.
const SNAP = `
  local stub, out, label, count, list = __wfgStub, {}, {}, {}, {}
  local LOT, PARKED = { ${LOT.map((x) => JSON.stringify(x)).join(", ")} }, { ${PARKED.map((x) => JSON.stringify(x)).join(", ")} }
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
  local function attributes(w)
    local keys = {}
    for k, v in pairs(w.__attributes or {}) do if __wfgRawType(v) ~= "function" and __wfgRawType(v) ~= "table" then keys[#keys + 1] = k .. "=" .. tostring(v) end end
    table.sort(keys)
    return table.concat(keys, ",") .. (w.__mouse and " mouse" or "")
  end
  for _, w in ipairs(stub.frames) do
    local top = root(w)
    if stub.addonMade(w) and inLot(top.__name) and (top == w or w:IsVisible()) then
      count[top.__name] = (count[top.__name] or 0) + 1
      label[w] = top.__name .. "#" .. count[top.__name]
      list[#list + 1] = w
    end
  end
  for _, w in ipairs(list) do
    local parts = { w.__kind, w.__shown and "shown" or "hidden", w:IsVisible() and "visible" or "unseen", "a" .. tostring(plain(w.__alpha or 1)), "s" .. tostring(plain(w.__scale or 1)), anchors(w), "w" .. tostring(plain(w.__width)) .. "h" .. tostring(plain(w.__height)) }
    if w.__kind == "FontString" then parts[#parts + 1] = "t=" .. tostring(plain(w.__text)) .. " " .. colour(w.__textColor) end
    if w.__kind == "StatusBar" then parts[#parts + 1] = "v=" .. tostring(plain(w.__value)) .. "/" .. tostring(plain(w.__max)) .. " " .. colour(w.__barColor) end
    if w.__kind == "Texture" then parts[#parts + 1] = "tex=" .. tostring(w.__texture) .. " " .. colour(w.__vertexColor) .. colour(w.__color) end
    if root(w) == w then parts[#parts + 1] = attributes(w) end
    out[label[w]] = table.concat(parts, " ")
  end
  for _, name in ipairs(PARKED) do
    local f = _G[name]
    if f then out["game:" .. name] = (f.__parent == UIParent and "UIParent" or f.__parent and (f.__parent.__name or "hidden") or "none") .. " " .. (f.__shown and "shown" or "hidden") .. " a" .. tostring(plain(f.__alpha or 1)) end
  end
  return out
`;

// A client logged in with the lot's modules on and the raid on its tiles; with reloadInFight, logged in (a /reload)
// in a fight, the tiles shown once the fight is over (the headers are built then).
function client({ reloadInFight = false, clientLua = "" } = {}) {
  const addon = createAddon({ savedVariables: SAVED, client: clientLua });
  addon.eval(GAME_FRAMES + WORLD);
  if (reloadInFight) addon.eval("__wfgStub.inCombat = true");
  addon.login();
  if (!reloadInFight) addon.eval(TILES);
  addon.advance(0.5);
  return addon;
}

// The world going on after the fight: every frame hears a health and an aura event for its unit, and half a second passes.
function settle(addon) {
  addon.eval("__mxSettle()");
  addon.advance(0.5);
}

// One fight on a client, with `lua` (a cell's change) run inside it when given.
function fight(addon, lua = "") {
  addon.world.combat(true);
  if (lua) addon.eval(lua);
  addon.advance(0.25);
  addon.world.combat(false);
  addon.advance(0.5);
}

// Cell `cell` on both clients of a chain: its `before` on both outside a fight, then the change in a fight on one and
// before the same fight on the other; both settle. Returns each client's view of the lot's frames.
function step(pair, cell) {
  for (const addon of [pair.fight, pair.calm]) if (cell.before) addon.eval(cell.before);
  fight(pair.fight, cell.lua);
  pair.calm.eval(cell.lua);
  fight(pair.calm);
  for (const addon of [pair.fight, pair.calm]) settle(addon);
  return [pair.fight.eval(SNAP), pair.calm.eval(SNAP)];
}

// The lines where two views differ, each with both readings.
function differences(inFight, calm) {
  const keys = [...new Set([...Object.keys(inFight), ...Object.keys(calm)])].sort();
  return keys.filter((k) => inFight[k] !== calm[k]).map((k) => `${k}\n    in a fight: ${inFight[k]}\n    out of one: ${calm[k]}`);
}

// Lua that switches a live module off and on again.
const toggle = (name) => `ns.SetModuleEnabled("${name}", false) ns.SetModuleEnabled("${name}", true)`;

// Lua that changes a setting as its options row does: saved, then the module's own apply call.
const setting = (module, key, value, apply) => `ns.Settings("${module}").${key} = ${value} ns.GetModule("${module}").${apply}()`;

// Lua that changes a live module's setting the options row rebuilds it for (O.RestartSetting).
const restart = (module, key, value) => `ns.Settings("${module}").${key} = ${value} ns.RestartModule("${module}")`;

// Lua: a hostile target with a debuff of yours and a buff of its own on it.
const TARGET_AURAS = '__wfgWorld.setUnit("target", { name = "TEST-ONLY Boar", hp = 200, maxhp = 400, reaction = 2 }) __wfgWorld.addAura("target", { name = "TEST-ONLY Sunder", duration = 30, isHarmful = true, sourceUnit = "player", spellId = 7386 }) __wfgWorld.addAura("target", { name = "TEST-ONLY Rage", duration = 30, spellId = 1000 })';

// The cells of the Forever chain, in the order they run; each change starts from what the ones before it left.
const CHAIN = [
  { id: "roster: a fourth player joins", lua: '__mxJoin(4, "PRIEST", "HEALER")' },
  { id: "roster: you move to another tile", lua: '__mxTile(1, "raid2") __mxTile(2, "raid1") __wfgStub.fire("GROUP_ROSTER_UPDATE")' },
  { id: "target: a raid member", lua: '__wfgWorld.units.target = __wfgWorld.units.raid1 __wfgStub.fire("PLAYER_TARGET_CHANGED")' },
  { id: "target and focus: hostile units", lua: '__wfgWorld.setUnit("target", { name = "TEST-ONLY Boar", hp = 200, maxhp = 400, reaction = 2, level = 58 }) __wfgWorld.setUnit("focus", { name = "TEST-ONLY Wolf", hp = 100, maxhp = 300, reaction = 2 })' },
  { id: "roster: the main tank is unassigned", lua: '__wfgWorld.units.raid1.assignment = nil __mxTank(nil) __wfgStub.fire("GROUP_ROSTER_UPDATE")' },
  { id: "roster: a main tank assigned", lua: '__wfgWorld.units.raid3.assignment = "MAINTANK" __mxTank("raid3") __wfgStub.fire("GROUP_ROSTER_UPDATE")' },
  { id: "roster: one leaves", lua: '__wfgWorld.units.raid4 = nil __mxTile(4, nil) __wfgStub.fire("GROUP_ROSTER_UPDATE")' },
  { id: "pet: summoned", lua: '__wfgWorld.setUnit("pet", { name = "TEST-ONLY Imp", hp = 300, maxhp = 300, controlled = true })' },
  { id: "pet: dismissed", lua: '__wfgWorld.removeUnit("pet")' },
  { id: "setting: raid tile width", lua: setting("RaidFrames", "width", 110, "ApplySize") },
  { id: "setting: raid groups as rows", lua: setting("RaidFrames", "layout", '"rows"', "ApplyLayout") },
  { id: "setting: player frame width", lua: setting("UnitFrames", "playerWidth", 260, "ApplySizes") },
  { id: "target: debuffed, then the aura icon size changed", before: TARGET_AURAS, lua: 'ns.Settings("FrameAuras").size = 26 ns.GetModule("FrameAuras").Apply()' },
  { id: "setting: heal prediction off", lua: setting("UnitFrames", "healPrediction", false, "ApplyPrediction") },
  { id: "setting: versus deck", lua: setting("UnitFrames", "deck", true, "ApplyDeck") },
  { id: "setting: raid debuff icons (rebuild)", lua: restart("RaidAuras", "debuffs", 2) },
  ...["RaidAuras", "RaidHealing", "MainTanks"].map((m) => ({ id: `${m}: off and on`, lua: toggle(m) })),
  { id: "UI scale and display size", lua: '__wfgStub.setScreen(2560, 1440) __wfgStub.fire("DISPLAY_SIZE_CHANGED") __wfgStub.fire("UI_SCALE_CHANGED")' },
  { id: "Edit Mode closes", before: "EditModeManagerFrame:Show()", lua: "EditModeManagerFrame:Hide()" },
  { id: "boss encounter starts (the game shows its parked boss holder)", lua: '__wfgStub.fire("ENCOUNTER_START", 610, "TEST-ONLY Boss", 9, 40) __wfgWorld.setUnit("boss1", { name = "TEST-ONLY Boss", hp = 9000, maxhp = 10000, reaction = 2, classification = "worldboss" }) BossTargetFrameContainer:Show() Boss1TargetFrame:UpdateShownState()' },
  { id: "boss encounter ends", lua: '__wfgWorld.removeUnit("boss1") __wfgStub.fire("ENCOUNTER_END", 610, "TEST-ONLY Boss", 9, 40, 1)' },
  { id: "instance: aura information, health and threat turn hidden", lua: "__mxHidden()" },
  { id: "hidden: a player joins", lua: '__mxJoin(4, "DRUID", "HEALER")' },
  { id: "hidden: a tile shows someone else", lua: '__mxTile(3, "raid4") __mxTile(4, "raid3") __wfgStub.fire("GROUP_ROSTER_UPDATE")' },
  { id: "hidden: raid auras off and on", lua: toggle("RaidAuras") },
  { id: "hidden: raid healing off and on", lua: toggle("RaidHealing") },
  { id: "hidden: frame auras off and on", lua: toggle("FrameAuras") },
  { id: "hidden: an outsider targeted, identity restricted", lua: `local W = __wfgWorld W.units.target = { name = W.secret("TEST-ONLY Rogue"), guid = W.secret("TEST-ONLY-GUID"), class = W.secret("ROGUE"), className = W.secret("Rogue"), role = W.secret("NONE"), hp = W.secret(100), maxhp = W.secret(100), reaction = 2, isPlayer = true }
    __wfgStub.fire("PLAYER_TARGET_CHANGED")` },
  { id: "hidden: geometry hidden too, the raid tile width changed", before: '__wfgWorld.secretGeometry("derived")', lua: setting("RaidFrames", "width", 100, "ApplySize") },
  ...["MainTanks"].map((m) => ({ id: `${m}: off`, lua: `ns.SetModuleEnabled("${m}", false)` })),
];

// The cells of the Retail chain (12.1.5): the changes whose code differs there.
const RETAIL_CHAIN = [
  { id: "roster: a fourth player joins", lua: '__mxJoin(4, "PRIEST", "HEALER")' },
  { id: "setting: raid tile width", lua: setting("RaidFrames", "width", 110, "ApplySize") },
  { id: "instance: aura information, health and threat turn hidden", lua: "__mxHidden()" },
  { id: "hidden: a tile shows someone else", lua: '__mxTile(3, "raid4") __mxTile(4, "raid3") __wfgStub.fire("GROUP_ROSTER_UPDATE")' },
  { id: "hidden: raid auras off and on", lua: toggle("RaidAuras") },
];

// One cell of a chain on its pair: nothing when it converges, else its name and the first lines that differ.
function unconverged(pair, cell) {
  const lines = differences(...step(pair, cell));
  return lines.length ? [`${cell.id}:\n  ${lines.slice(0, 6).join("\n  ")}`] : [];
}

// How long one chain may run: the 32-change chain takes about 18 s alone under coverage and passed 30 s with every
// worker busy in the full run.
const CHAIN_TIMEOUT = 60_000;

// Runs a chain on two fresh clients: every cell must converge.
function chainCase(title, cells, clientLua) {
  it(title, () => {
    const pair = { fight: client({ clientLua }), calm: client({ clientLua }) };
    expect(cells.flatMap((cell) => unconverged(pair, cell)), "every cell converges").toEqual([]);
  }, CHAIN_TIMEOUT);
}

// A /reload in a fight, then the fight ends: the frames the login out of a fight shows (same fight, after it).
function reloadCase() {
  const inFight = client({ reloadInFight: true });
  inFight.world.combat(false);
  inFight.eval(TILES);
  inFight.advance(0.5);
  const calm = client();
  fight(calm);
  for (const addon of [inFight, calm]) settle(addon);
  expect(differences(inFight.eval(SNAP), calm.eval(SNAP))).toEqual([]);
}

// A Lua list as a JS array (an empty one comes back as {}).
const asList = (v) => (Array.isArray(v) ? v : []);

// The grid's scale, each raid tile whose second indicator is off its slot at that scale (RA.IndicatorSpec) or over
// the status text's zone, and each tile whose center marks (RaidStatus) are not the size its zones ask for.
const INDICATORS = `
  local RF, RA = ns.GetModule("RaidFrames"), ns.GetModule("RaidAuras")
  local z, out = RF.TileZones(), { scale = RF.tileScale, stale = {}, overlaps = {}, marks = {} }
  local st = z.status
  for _, b in ipairs(RF.buttons) do
    local row, spec = b.indRows and b.indRows[2], RA.IndicatorSpec(b, z, 2)
    if row and spec then
      local x, y = -row.frame.__points.TOPRIGHT.x, -row.frame.__points.TOPRIGHT.y
      if y ~= -spec.point[5] then out.stale[#out.stale + 1] = b:GetName() .. " at " .. y .. ", slot " .. -spec.point[5] end
      local left = z.width - x - RA.IND_SIZE
      if left < st[1] + st[3] and left + RA.IND_SIZE > st[1] and y < st[2] + st[4] and y + RA.IND_SIZE > st[2] then out.overlaps[#out.overlaps + 1] = b:GetName() end
    end
    if b.ready and b.ready:GetWidth() ~= z.icon + 4 then out.marks[#out.marks + 1] = b:GetName() end
  end
  return out
`;

// H63-5-1: nine players join a raid of three (the grid drawn at 80%), in a fight or out of one; once things settle
// every tile's parts sit where the zones at the new scale put them.
function growthCase(inFight) {
  const addon = client();
  addon.advance(3);
  expect(asList(addon.eval(INDICATORS).stale), "at full size every indicator is on its slot").toEqual([]);
  const joins = 'for i = 4, 12 do __mxJoin(i, "PRIEST", "DAMAGER") end';
  if (inFight) fight(addon, joins); else addon.eval(joins);
  addon.advance(3);
  const after = addon.eval(INDICATORS);
  expect(after.scale, "the grid is drawn at 80%").toBeCloseTo(0.8);
  expect({ stale: asList(after.stale), overlaps: asList(after.overlaps), marks: asList(after.marks) }).toEqual({ stale: [], overlaps: [], marks: [] });
}

describe("fight matrix, unit and raid frames", () => {
  it("a /reload in a fight: once it ends, the frames are the ones a login out of it shows", reloadCase);
  it("the raid grows past ten out of a fight: the tiles' indicators move to their slots at the smaller scale", () => growthCase(false));
  it("the raid grows past ten in a fight: once it ends, the tiles' indicators move to their slots at the smaller scale", () => growthCase(true));

  chainCase(`WoW Forever: ${CHAIN.length} changes, each made in a fight, converge with the same made out of one`, CHAIN, "");
  chainCase(`Retail: ${RETAIL_CHAIN.length} changes, each made in a fight, converge with the same made out of one`, RETAIL_CHAIN, RETAIL_CLIENT);
});
