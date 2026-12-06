// groupthreat: Vanguard's real Lua in the TEST-ONLY headless client (scripts/lib/lua-harness.mjs).
// Modules/GroupThreat.lua: a panel of who in the group has the most threat on your target, hidden
// while the client hides threat values.

import { expect, it } from "vitest";
import { createAddon } from "../lib/lua-harness.mjs";
import { CLICK_LUA, SETUP_DONE, loggedIn, setCombat, tok } from "./helpers.mjs";
import { insets } from "./dialogs.mjs";

const ON = { savedVariables: "VanguardDB.profiles = { Default = { GroupThreat = { show = true } } }" };

// A party of you and two others, a hostile target, and threat on it as UnitDetailedThreatSituation gives it.
function party(extra = "") {
  const addon = loggedIn(CLICK_LUA + extra, ON);
  addon.world.setUnit("player", { name: "TEST-ONLY You", threat: 0, threatPct: 30 });
  addon.world.setUnit("party1", { name: "TEST-ONLY Tank", threat: 3, threatPct: 100 });
  addon.world.setUnit("party2", { name: "TEST-ONLY Mage", threat: 1, threatPct: 62.4 });
  addon.world.setUnit("target", { name: "TEST-ONLY Boar", hp: 100, maxhp: 100, reaction: 2 });
  return addon;
}

// What the panel shows: whether it is shown, and each row's [name, percent].
const panel = (addon) => {
  addon.advance(0.3);
  return addon.eval(`local GT = ns.GetModule("GroupThreat") local out = {}
    for _, r in ipairs(GT.panel.rows) do if r:IsShown() then out[#out + 1] = { r.name:GetText(), r.value:GetText() } end end
    return { GT.panel:IsShown(), out }`);
};

it("group threat: off until switched on", () => {
  const addon = loggedIn(CLICK_LUA);
  expect(addon.eval("return { Vanguard_GroupThreat == nil, ns.GetModule('GroupThreat').panel == nil }"), "nothing is built").toEqual([true, true]);
  addon.eval('ns.Options.Show("unitframes")');
  addon.eval('__click("Group threat panel")');
  expect(addon.eval("return ns.Settings('GroupThreat').show"), "the switch is under Unit frames").toBe(true);
});

it("group threat: lists the group by threat on your target, highest first, in the threat colors", () => {
  const addon = party();
  addon.fire("UNIT_THREAT_LIST_UPDATE", "target");
  expect(panel(addon), "the tank, the mage, then you").toEqual([true, [["TEST-ONLY Tank", "100%"], ["TEST-ONLY Mage", "62%"], ["TEST-ONLY You", "30%"]]]);
  expect(addon.eval("local r = ns.GetModule('GroupThreat').panel.rows return { r[1].value.__textColor, r[2].value.__textColor, r[3].value.__textColor }"), "aggro, some threat, none")
    .toEqual([tok(addon, "threat3"), tok(addon, "threat1"), tok(addon, "text2")]);
  addon.world.setUnit("party1", { threat: 3, threatPct: 10 });
  addon.fire("UNIT_THREAT_SITUATION_UPDATE", "party1");
  expect(panel(addon)[1].map((r) => r[0]), "it re-sorts when threat moves").toEqual(["TEST-ONLY Mage", "TEST-ONLY You", "TEST-ONLY Tank"]);
  addon.world.removeUnit("party2");
  addon.fire("GROUP_ROSTER_UPDATE");
  expect(panel(addon)[1].length, "a member who left is gone").toBe(2);
});

it("group threat: shows in combat, a raid is read too, and only the top five show", () => {
  const addon = party();
  setCombat(addon, true);
  addon.eval("local w = __wfgWorld for i = 1, 8 do w.setUnit('raid' .. i, { name = 'TEST-ONLY R' .. i, threat = 0, threatPct = i * 10 }) end w.setUnit('raid1', { name = 'TEST-ONLY R1', threat = 0, threatPct = 10 })");
  addon.fire("GROUP_ROSTER_UPDATE");
  const [shown, rows] = panel(addon);
  expect([shown, rows.length, rows[0]], "five rows, the highest first, in combat").toEqual([true, 5, ["TEST-ONLY R8", "80%"]]);
});

it("group threat: hides while threat is hidden, and with no group, no target or nobody with threat", () => {
  const addon = party();
  // Whether the panel shows now.
  const shown = () => panel(addon)[0];
  addon.fire("PLAYER_TARGET_CHANGED");
  expect(shown(), "readable: shown").toBe(true);
  expect(addon.eval("return { pcall(C_Secrets.ShouldUnitThreatValuesBeSecret) }")[0], "the client's call refuses to be asked with no units").toBe(false);
  addon.eval("C_Secrets.ShouldUnitThreatValuesBeSecret = function(unit, mobUnit) __asked = { unit, mobUnit } return true end");
  addon.fire("UNIT_THREAT_LIST_UPDATE", "target");
  expect(shown(), "the client says threat is hidden").toBe(false);
  expect(addon.eval("return __asked"), "asked about you against your target").toEqual(["player", "target"]);
  addon.eval("C_Secrets.ShouldUnitThreatValuesBeSecret = function() error('no') end");
  addon.fire("UNIT_THREAT_LIST_UPDATE", "target");
  expect(shown(), "an error counts as hidden").toBe(false);
  addon.eval("C_Secrets.ShouldUnitThreatValuesBeSecret = function() return __wfgWorld.secret() end");
  addon.fire("UNIT_THREAT_LIST_UPDATE", "target");
  expect(shown(), "a hidden answer counts as hidden").toBe(false);
  addon.eval("C_Secrets.ShouldUnitThreatValuesBeSecret = function() return false end");
  addon.eval("local real = UnitDetailedThreatSituation UnitDetailedThreatSituation = function(u, t) if u == 'party2' then return false, __wfgWorld.secret(1), __wfgWorld.secret(50) end return real(u, t) end");
  addon.fire("UNIT_THREAT_LIST_UPDATE", "target");
  expect([shown(), addon.eval("return #ns.errors")], "one hidden value hides the whole panel, without an error").toEqual([false, 0]);
  addon.eval("UnitDetailedThreatSituation = function(u, t) if u == 'party2' then return nil end return false, 1, 40 end");
  addon.fire("UNIT_THREAT_LIST_UPDATE", "target");
  expect(shown(), "a member with no threat is left out, the rest show").toBe(true);
  addon.eval("UnitName = function(u) return __wfgWorld.secret() end");
  addon.fire("UNIT_THREAT_LIST_UPDATE", "target");
  expect(shown(), "a hidden name hides it too").toBe(false);
  addon.eval("UnitName = nil UnitDetailedThreatSituation = function() return false, 'x', 'y' end");
  addon.eval("UnitName = function(u) return u end");
  addon.fire("UNIT_THREAT_LIST_UPDATE", "target");
  expect(shown(), "values that are not numbers: nothing to show").toBe(false);
});

it("group threat: a hidden 'exists' answer counts as no, without an error, and no 'is you' question is asked", () => {
  const addon = party();
  addon.eval("realExists, realIs = UnitExists, UnitIsUnit");
  addon.fire("UNIT_THREAT_LIST_UPDATE", "target");
  expect(panel(addon)[1].length, "all three listed").toBe(3);
  addon.eval("UnitExists = function(u) if u == 'party2' then return __wfgWorld.secret() end return realExists(u) end");
  addon.fire("UNIT_THREAT_LIST_UPDATE", "target");
  expect(panel(addon)[1].map((r) => r[0]), "a member the client won't confirm is left out").toEqual(["TEST-ONLY Tank", "TEST-ONLY You"]);
  addon.eval("UnitExists = realExists UnitIsUnit = function() return __wfgWorld.secret() end");
  addon.fire("UNIT_THREAT_LIST_UPDATE", "target");
  expect(panel(addon)[1].length, "a hidden 'is you' changes nothing: everyone is listed once").toBe(3);
  addon.eval("UnitIsUnit = realIs UnitExists = function(u) if u == 'target' then return __wfgWorld.secret() end return realExists(u) end");
  addon.fire("PLAYER_TARGET_CHANGED");
  expect([panel(addon)[0], addon.eval("return #ns.errors")], "a target the client won't confirm: no panel, no error").toEqual([false, 0]);
});

// H63-6-1: in a raid you are one of raid1..n (no separate "player"), so with unit comparisons hidden
// (world.unitComparisonSecret; UnitIsUnit is SecretWhenUnitComparisonRestricted,
// Interface/AddOns/Blizzard_APIDocumentationGenerated/UnitDocumentation.lua) you are still listed once.
it("group threat: in a raid with unit comparisons hidden you are listed once", () => {
  const addon = party();
  addon.eval(`local w = __wfgWorld
    w.removeUnit("party1") w.removeUnit("party2")
    w.setUnit("raid1", { name = "TEST-ONLY Tank", threat = 3, threatPct = 100 })
    w.units.raid2 = w.units.player
    w.setUnit("raid3", { name = "TEST-ONLY Mage", threat = 1, threatPct = 62.4 })
    w.unitComparisonSecret = true`);
  addon.fire("GROUP_ROSTER_UPDATE");
  addon.fire("UNIT_THREAT_LIST_UPDATE", "target");
  expect(panel(addon), "the tank, the mage, then you, once").toEqual([true, [["TEST-ONLY Tank", "100%"], ["TEST-ONLY Mage", "62%"], ["TEST-ONLY You", "30%"]]]);
});

// H63-CR2-5: the raid's size hidden or missing must not shrink the list to raid1.
it("group threat: a raid whose size is no plain number still lists every member, you included", () => {
  const addon = party();
  addon.eval(`local w = __wfgWorld
    w.removeUnit("party1") w.removeUnit("party2")
    w.setUnit("raid1", { name = "TEST-ONLY Tank", threat = 3, threatPct = 100 })
    w.units.raid2 = w.units.player
    w.setUnit("raid3", { name = "TEST-ONLY Mage", threat = 1, threatPct = 62.4 })
    GetNumGroupMembers = function() return w.secret() end`);
  addon.fire("GROUP_ROSTER_UPDATE");
  addon.fire("UNIT_THREAT_LIST_UPDATE", "target");
  expect(panel(addon), "the tank, the mage, then you").toEqual([true, [["TEST-ONLY Tank", "100%"], ["TEST-ONLY Mage", "62%"], ["TEST-ONLY You", "30%"]]]);
});

it("group threat: no group, no target, a friendly target or a client without the calls show nothing", () => {
  const addon = party();
  // Whether the panel shows now.
  const shown = () => panel(addon)[0];
  addon.eval("UnitCanAttack = function() return false end");
  addon.fire("PLAYER_TARGET_CHANGED");
  expect(shown(), "a friendly target").toBe(false);
  addon.eval("UnitCanAttack = function() return true end");
  addon.fire("PLAYER_TARGET_CHANGED");
  expect(shown(), "a hostile target").toBe(true);
  addon.world.removeUnit("target");
  addon.fire("PLAYER_TARGET_CHANGED");
  expect(shown(), "no target").toBe(false);
  addon.world.setUnit("target", { name: "TEST-ONLY Boar", reaction: 2 });
  addon.world.removeUnit("party1");
  addon.world.removeUnit("party2");
  addon.fire("GROUP_ROSTER_UPDATE");
  expect(shown(), "no group").toBe(false);
  addon.eval("IsInGroup = nil");
  addon.fire("GROUP_ROSTER_UPDATE");
  expect(shown(), "no group call").toBe(false);
  addon.eval("UnitDetailedThreatSituation = nil");
  addon.fire("GROUP_ROSTER_UPDATE");
  expect([shown(), addon.eval("return #ns.errors")], "no threat call").toEqual([false, 0]);
});

it("group threat: the panel is movable", () => {
  const addon = party();
  expect(addon.eval("return { ns.MoverPoint('groupthreat') }"), "a mover at the top left, under the boss frames").toEqual(["TOPLEFT", "TOPLEFT", 20, -186]);
});

it("group threat: T.SPACE.gap in from the panel's edge on every side (a HUD card's padding), and as tall as its padding and rows", () => {
  const addon = party();
  addon.fire("UNIT_THREAT_LIST_UPDATE", "target");
  panel(addon);
  const gap = addon.eval("return ns.Theme.SPACE.gap");
  const [first, last] = [1, 3].map((i) => insets(addon, `ns.GetModule("GroupThreat").panel.rows[${i}]`, "ns.GetModule('GroupThreat').panel"));
  expect([first[0], first[1], first[2], last[3]], "the first row a gap in from the left, top and right; the last row a gap above the bottom").toEqual([gap, gap, gap, gap]);
  expect(addon.eval("local GT = ns.GetModule('GroupThreat') return GT.panel:GetHeight() - 3 * GT.panel.rows[1]:GetHeight()"), "two gaps and three rows").toBe(2 * gap);
});

it("the threat panel is a HUD card: no sheen, and no shadow while Soft shadows under frames is off", () => {
  const addon = party();
  // The panel's shadow pieces and its sheen (a BORDER texture across the panel one pixel inside its top edge; not a rounded corner's arc).
  const parts = addon.eval(`local f, out = ns.GetModule("GroupThreat").panel, { shadow = 0, sheen = 0 }
    for _, w in ipairs(__wfgStub.frames) do
      if w.__parent == f and w.__texture and w.__texture:find("Shadow") then out.shadow = out.shadow + 1 end
      if w.__parent == f and w.__layer == "BORDER" and w.__points.TOPLEFT and w.__points.TOPLEFT.y ~= 0 and w.__points.TOPRIGHT and not tostring(w.__texture):find("Corner") then out.sheen = out.sheen + 1 end
    end
    return out`);
  expect(parts, "a floating window's sheen and forced shadow do not belong on a HUD list").toEqual({ shadow: 0, sheen: 0 });
});

it("group threat: the default spot stays clear of a 40-player raid grid on every canvas, top left where it always was on 1365 and wider", () => {
  // The panel at its tallest (five rows) and the 40-player grid on a w x h canvas: the panel's spot, and whether they overlap or leave the screen.
  const onCanvas = (w, h) => {
    const addon = loggedIn(CLICK_LUA + `__wfgStub.setScreen(${w}, ${h})`, ON);
    const hit = addon.eval(`local RF, GT = ns.GetModule("RaidFrames"), ns.GetModule("GroupThreat")
      RF.PlaceFor(40) GT.panel:SetHeight(2 * GT.PAD + GT.MAX * GT.ROW)
      local g, p = Vanguard_RaidHolder:GetLeft(), GT.panel
      local gridRight, gridTop = g + 516 * RF.Scale(40), 344 + (8 * 48 + 7 * 4) * RF.Scale(40)
      return { p:GetLeft() < gridRight and g < p:GetRight() and p:GetBottom() < gridTop and 344 < p:GetTop(), p:GetLeft() >= 0 and p:GetRight() <= UIParent:GetWidth() and p:GetTop() <= UIParent:GetHeight() }`);
    return [addon.eval("return { ns.MoverPoint('groupthreat') }"), hit];
  };
  for (const [w, h] of [[835, 668], [1024, 768], [1229, 768], [1280, 800]]) {
    const [spot, hit] = onCanvas(w, h);
    expect(spot, `${w}x${h}: right of the screen, left of the minimap`).toEqual(["TOPRIGHT", "TOPRIGHT", -206, -130]);
    // At 835x668 the 40-player grid (148 to 520) still meets the panel's left 41 units: the minimap leaves no room further right.
    expect(hit, `${w}x${h}: not over the grid, and on screen`).toEqual([w === 835, true]);
  }
  for (const [w, h] of [[1365, 768], [1920, 1080]]) {
    const [spot, hit] = onCanvas(w, h);
    expect([spot, hit], `${w}x${h}: top left as always, clear of the grid`).toEqual([["TOPLEFT", "TOPLEFT", 20, -186], [false, true]]);
  }
});

it("Y1-3 group threat: threat events read the group at most every quarter second; a target switch draws on the next frame", () => {
  const addon = party();
  addon.advance(0.5);
  addon.eval(`__reads = 0 local GT = ns.GetModule("GroupThreat") local update = GT.Update
    GT.Update = function(...) __reads = __reads + 1 return update(...) end`);
  for (let frame = 0; frame < 60; frame++) {
    addon.fire("UNIT_THREAT_LIST_UPDATE", "target");
    addon.fire("UNIT_THREAT_SITUATION_UPDATE", "party1");
    addon.update(1 / 60);
  }
  expect(addon.eval("return __reads"), "a second of threat events every frame: about four reads, not sixty").toBeLessThanOrEqual(5);
  addon.advance(1);
  addon.eval("__reads = 0");
  addon.fire("PLAYER_TARGET_CHANGED");
  addon.update(0.01);
  expect(addon.eval("return __reads"), "a new target: read on the next frame").toBe(1);
});

it("group threat: a hidden 'can attack' answer on your target is checked before it is compared, and shows no panel", () => {
  const addon = party();
  addon.eval(`__canAttack, __checked = __wfgWorld.secret(true), 0
    local real = issecretvalue
    issecretvalue = function(v) if rawequal(v, __canAttack) then __checked = __checked + 1 end return real(v) end
    UnitCanAttack = function() return __canAttack end`);
  addon.fire("ADDON_LOADED", "TEST-ONLY");
  addon.fire("PLAYER_TARGET_CHANGED");
  expect([panel(addon)[0], addon.eval("return __checked") > 0, addon.eval("return #ns.errors")], "no panel, the answer was asked whether it is hidden, no error").toEqual([false, true, 0]);
});

it("H45-17-51 group threat: a long player name stops short of the percent instead of drawing over it", () => {
  const addon = createAddon({ savedVariables: SETUP_DONE + "VanguardDB.profiles.Default = VanguardDB.profiles.Default or {} VanguardDB.profiles.Default.GroupThreat = { show = true }", textFit: true });
  addon.login();
  addon.world.setUnit("player", { name: "Wwwwwwwwwwww", threat: 0, threatPct: 30 });
  addon.world.setUnit("party1", { name: "Mmmmmmmmmmmm", threat: 3, threatPct: 100 });
  addon.world.setUnit("target", { name: "TEST-ONLY Boar", hp: 100, maxhp: 100, reaction: 2 });
  addon.fire("UNIT_THREAT_LIST_UPDATE", "target");
  addon.advance(0.3);
  const found = addon.textFit("Vanguard_GroupThreat");
  expect(found.filter((f) => /overlap/.test(JSON.stringify(f))), "no text over another").toEqual([]);
});
