// Test mode's reference run (Core/TestModeReference.lua, Core/TestModeMeasures.lua, the generated
// Core/ReferenceNames.lua): what it keeps, when it runs and when it refuses, its line and button on the Test mode tab;
// and the test client held to the game's own record (scripts/game-reference.mjs, scripts/lib/game-reference.mjs),
// but for the differences scripts/tests/reference-baseline.json keeps, a list that only shrinks.

import fs from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";
import { chatHas, loggedIn, setCombat } from "./helpers.mjs";
import { root } from "../check-zip.mjs";
import { clientReference } from "../game-reference.mjs";
import { BASELINE, FIXTURE, differences, judged, shown } from "../lib/game-reference.mjs";
import { NAMES_FILE, namesFile } from "../lib/reference-names.mjs";
import { currentNames } from "../reference-names.mjs";

// Test mode switched on for the account, with no screenshots.
const ON = "VanguardDB = { testMode = { on = true, shots = false } }";
const R = "ns.TestMode.Reference";
// The record the store keeps, or nil.
const kept = (addon) => addon.eval("return VanguardDB.testMode.reference");
// A logged-in addon with Test mode on.
const testing = (extra = "") => loggedIn(extra, { savedVariables: ON });
// A JSON file of the repo, or null when it is not there.
const json = (file) => (fs.existsSync(path.join(root, file)) ? JSON.parse(fs.readFileSync(path.join(root, file), "utf8")) : null);
// The names a text of a record lists.
const words = (text) => String(text).split(" ");

// TEST-ONLY calls that answer with each kind of thing, and the questions that ask them.
const KINDS = `
  function TestOnlyPlain() return true, nil, 0, 5, "past the fourth" end
  function TestOnlyTexts() return "", "TEST-ONLY", {}, { 1 } end
  function TestOnlyOdd() return print, __wfgWorld.secret(7) end
  function TestOnlyNothing() end
  function TestOnlyArgs(a, b) return a == "a" and b == 2 end
  function TestOnlyError() error("TEST-ONLY first line\\n   second   line " .. string.rep("x", 200)) end
  function TestOnlyTableError() error({}) end
  ${R}.EDGES = { { "TestOnlyPlain" }, { "TestOnlyTexts" }, { "TestOnlyOdd" }, { "TestOnlyNothing" }, { "TestOnlyArgs", "a", 2 },
    { "TestOnlyError" }, { "TestOnlyTableError" }, { "C_TestOnly.Missing", 1 }, { "TestOnlyMissing" } }
  ${R}.LOCATIONS = {}
  ns.ReferenceNames.asks = "TestOnlyNothing"
`;

it("Core/ReferenceNames.lua lists what the addon's Lua, the docs and the test client's widget list give now", () => {
  const file = fs.readFileSync(path.join(root, NAMES_FILE), "utf8");
  expect(file === namesFile(currentNames()), `${NAMES_FILE} is out of date: run node scripts/reference-names.mjs --write`).toBe(true);
});

it("the run keeps what exists: each call, event, widget method and script the code names, looked up and never called", () => {
  const addon = testing("__called = 0 local health = UnitHealth UnitHealth = function(...) __called = __called + 1 return health(...) end");
  addon.eval(`${R}.EDGES, ${R}.LOCATIONS = {}, {} ns.ReferenceNames.asks = "" __called = 0`);
  const record = addon.eval(`return ${R}.Run()`);
  expect([record.version, record.client]).toEqual([addon.eval("return ns.AddonVersion()"), "1.16.0 (65000) WoW Forever"]);
  expect(words(record.calls.has)).toEqual(expect.arrayContaining(["UnitHealth", "C_Item.GetItemInfo", "CreateFrame"]));
  expect(words(record.calls.lacks), "a call the plain world does not model").toContain("C_Map.GetMapInfo");
  expect(addon.eval("return __called"), "looked up, not called").toBe(0);
  expect(words(record.events.valid)).toEqual(expect.arrayContaining(["PLAYER_LOGIN", "UNIT_HEALTH"]));
  expect([words(record.methods.Frame).includes("SetPoint"), words(record.methods.Frame).includes("SetText"), words(record.methods.FontString).includes("SetText")]).toEqual([true, false, true]);
  expect([words(record.scripts.Frame).includes("OnShow"), words(record.scripts.Button).includes("OnClick")]).toEqual([true, true]);
  expect([record.methodNames, record.scriptNames], "the lists every kind was asked").toEqual([addon.eval("return ns.ReferenceNames.methods"), addon.eval("return ns.ReferenceNames.scripts")]);
  // How many names one of the generated lists holds.
  const count = (group) => addon.eval(`return #${R}.Names("${group}")`);
  expect([record.looked, record.asked]).toEqual([count("calls") + count("events") + count("kinds") * (count("methods") + count("scripts")), 0]);
});

it("the run leaves nothing behind: no error, no broken rule, nothing on screen, no edit box with the keyboard", () => {
  const addon = testing();
  const record = addon.eval(`return ${R}.Run()`);
  expect(record.asked, "the awkward questions, the item locations and each read asked with nothing").toBeGreaterThan(200);
  expect(kept(addon).made, "kept in the store").toBe(record.made);
  expect(addon.eval("return { #ns.errors, #__wfgStub.violations }")).toEqual([0, 0]);
  expect(addon.eval(`return { ${R}.holder:IsShown(), ${R}.rig.base:IsShown(), ${R}.rig.base:GetAlpha(), ${R}.Widget("EditBox"):IsVisible() }`)).toEqual([false, false, 0, false]);
  expect(addon.eval(`return ${R}.Widget("Frame") == ${R}.Widget("Frame")`), "each scratch widget is made once").toBe(true);
  expect(addon.eval(`return VanguardDB.testMode.builds[ns.AddonVersion()].steps["33.1296"].checked`), "the step is witnessed").toBe(1);
  expect(addon.eval(`return ${R}.Names("TEST-ONLY no such list")`), "a list the names file lacks is empty").toEqual({});
});

it("an answer is kept as the kind of each thing it gave, an error as its words on one line, and never as a value", () => {
  const addon = testing(KINDS);
  const { answers, asked } = addon.eval(`return ${R}.Run()`);
  expect(answers["TestOnlyPlain()"], "the first four returns").toBe("true, nil, 0, number");
  expect(answers["TestOnlyTexts()"]).toBe("'', string, {}, table");
  expect(answers["TestOnlyOdd()"], "a hidden value is only called hidden").toBe("function, hidden");
  expect(answers["TestOnlyNothing()"], "asked once though it is on two lists").toBe("nothing");
  expect(answers['TestOnlyArgs("a", 2)'], "the arguments reach the call, and the label shows them").toBe("true");
  expect(answers["TestOnlyError()"], "on one line, cut at 120 characters").toBe(`error: ${`eval:8: TEST-ONLY first line second line ${"x".repeat(200)}`.slice(0, 120)}`);
  expect(answers["TestOnlyTableError()"], "an error that is not text").toBe("error: ?");
  expect([answers["C_TestOnly.Missing(1)"], answers["TestOnlyMissing()"]], "a call this client lacks, in a namespace or bare").toEqual(["missing", "missing"]);
  expect(asked).toBe(9);
});

it("item questions are asked at an empty backpack slot and past the end; with no empty slot or no item locations it says so", () => {
  const addon = testing();
  // The answers of a run that asks only the item locations.
  const answers = () => addon.eval(`${R}.EDGES = {} ns.ReferenceNames.asks = "" return ${R}.Run().answers`);
  const first = answers();
  expect(first["C_Item.DoesItemExist(bag 0, slot empty)"], "an empty slot is a fair question").toBe("false");
  expect(first["C_Item.DoesItemExist(bag 0, slot 999)"], "a slot past the bag's end is refused, as the game was seen to").toMatch(/^error: bad argument #1 to '\?'/);
  addon.eval("C_Container.GetContainerItemInfo = function() return { itemID = 6948 } end");
  expect(answers()["C_Item.GetItemID(bag 0, slot empty)"], "a full backpack").toBe("no empty slot");
  addon.eval("C_Container.GetContainerItemInfo = function() error('TEST-ONLY no bags') end");
  expect(answers()["C_Item.GetItemID(bag 0, slot empty)"], "a slot the client cannot answer for is not empty").toBe("no empty slot");
  addon.world.without("C_Container.GetContainerNumSlots");
  expect(answers()["C_Item.IsBound(bag 0, slot empty)"], "a client that cannot count the slots").toBe("no empty slot");
  addon.world.without("ItemLocation");
  expect(answers()["C_Item.DoesItemExist(bag 0, slot 999)"], "a client without item locations").toBe("missing");
  expect(addon.eval("return #ns.errors")).toBe(0);
});

it("events are asked through the client's own validity call, each in a pcall; a client without it leaves them unknown", () => {
  const addon = testing();
  addon.eval('C_EventUtils.IsEventValid = function(name) if name == "PLAYER_LOGIN" then error("TEST-ONLY") end return name ~= "UNIT_HEALTH" end');
  // The events part of a run that asks nothing else.
  const events = () => addon.eval(`${R}.EDGES, ${R}.LOCATIONS = {}, {} ns.ReferenceNames.asks = "" return ${R}.Run().events`);
  const asked = events();
  expect(words(asked.invalid), "a no and an error both count as not valid").toEqual(expect.arrayContaining(["UNIT_HEALTH", "PLAYER_LOGIN"]));
  expect(words(asked.valid)).toContain("PLAYER_LOGOUT");
  addon.world.without("C_EventUtils.IsEventValid");
  expect(words(events().unknown), "every name, with no verdict").toEqual(expect.arrayContaining(["UNIT_HEALTH", "PLAYER_LOGIN", "PLAYER_LOGOUT"]));
});

it("a widget kind this client cannot make is kept as none, a font object is asked without making one, and the rest are still asked", () => {
  const addon = testing(`ns.ReferenceNames.kinds = "Frame Font Minimap TestOnlyKind" ${R}.EDGES, ${R}.LOCATIONS = {}, {} ns.ReferenceNames.asks = ""`);
  expect(addon.eval(`return ${R}.Run().methods.Font`), "this client has no such font object").toBe("none");
  addon.eval(`GameFontNormal = { GetFont = function() end } ${R}.widgets = nil`);
  const record = addon.eval(`return ${R}.Run()`);
  expect([record.methods.TestOnlyKind, record.scripts.TestOnlyKind]).toEqual(["none", "none"]);
  expect([record.methods.Font, record.scripts.Font], "the game's own font object: its methods, and no script since it has no HasScript to ask").toEqual(["GetFont", ""]);
  expect(addon.eval(`return ${R}.Widget("Minimap") == Minimap`), "the game's own minimap is looked at, not made").toBe(true);
  expect(words(record.methods.Frame)).toContain("SetPoint");
  expect(addon.eval("return #ns.errors")).toBe(0);
});

it("the measures: the screen, text in three roles with the font it was drawn in, a rig of plain frames, and the placed frames", () => {
  const addon = testing();
  const { screen, text, rig, frames } = addon.eval(`return ${R}.Measures()`);
  expect(screen).toEqual({ width: 1920, height: 1080, scale: 1 });
  expect(Object.keys(text).sort()).toEqual(["label", "small", "title"]);
  expect(text.label).toMatchObject({ font: expect.stringMatching(/FiraSansCondensed/), size: 12, flags: "" });
  expect(Object.keys(text.label.widths).sort()).toEqual(["0123456789", "The quick brown fox jumps over the lazy dog", "Vanguard"]);
  expect(text.title.widths.Vanguard).toBeGreaterThan(0);
  expect(text.title, "the paragraph wrapped at the rig's width").toMatchObject({ size: 15, wrapHeight: expect.any(Number) });
  expect(rig).toMatchObject({ innerWidth: 380, innerHeight: 280, innerLeft: 10, innerBottom: 10, scaledWidth: 760, scaledLeft: 2, scaledScale: 0.5, barTop: -4, barLeft: 140, partLeft: 4, fillWidth: 380, fillHeight: 280, paraWidth: 200, bareWidth: 0 });
  expect(rig.bareLeft, "a frame with a point and no size has no left edge to measure").toBe("nil");
  expect(frames.uf_player, "a placed frame's width, height and scale").toMatch(/^[\d.]+ [\d.]+ 1$/);
  addon.eval('local s = ns.Theme.Settings() s.textScale, s.outline, s.font = 1.3, true, "client" ns.Theme.Refresh()');
  expect(addon.eval(`return ${R}.Measures().text`), "the player's Text size, Font and Outline settings move nothing").toEqual(text);
});

it("a measure the game hides or cannot give is kept as a word, and a part that cannot be made keeps the error instead", () => {
  const addon = testing();
  addon.eval(`${R}.Measures()`);
  addon.eval(`${R}.Widget("FontString").GetStringWidth = function() return __wfgWorld.secret(40) end
    ${R}.rig.scaled.GetLeft = function() return nil end
    ${R}.rig.fill.GetWidth = function() return "TEST-ONLY wide" end
    ns.MoverList = function() error("TEST-ONLY no movers") end`);
  const { text, rig, frames, screen } = addon.eval(`return ${R}.Measures()`);
  expect(text.label.widths.Vanguard).toBe("hidden");
  expect([rig.scaledLeft, rig.fillWidth, rig.innerWidth], "the other measures are still taken").toEqual(["nil", "TEST-ONLY wide", 380]);
  expect(frames.error).toMatch(/TEST-ONLY no movers$/);
  expect(screen.width).toBe(1920);
});

it("the run is refused in a fight, inside an instance and with Test mode off, and keeps nothing then", () => {
  const off = loggedIn();
  expect([off.eval(`return ${R}.Run()`), kept(off)], "Test mode off").toEqual([null, null]);
  const addon = testing();
  setCombat(addon, true);
  expect([addon.eval(`return ${R}.Run()`), addon.eval(`return ${R}.Refused()`)]).toEqual([null, "Not in a fight: try again after it."]);
  setCombat(addon, false);
  addon.world.set("instance", true);
  expect([addon.eval(`return ${R}.Run()`), addon.eval(`return ${R}.Refused()`)]).toEqual([null, "Not inside an instance: try again outside."]);
  expect(kept(addon)).toBeNull();
  addon.world.set("instance", false);
  expect(addon.eval(`return ${R}.Refused()`)).toBeNull();
});

it("a login with Test mode on makes the run by itself a little later, once for a version on a build", () => {
  const addon = testing();
  expect(kept(addon), "not at the login itself").toBeNull();
  addon.advance(addon.eval(`return ${R}.DELAY`) + 1);
  expect(kept(addon).asked).toBeGreaterThan(200);
  addon.eval('VanguardDB.testMode.reference.made = "TEST-ONLY kept"');
  addon.fire("PLAYER_ENTERING_WORLD", false, true);
  addon.advance(10);
  expect(kept(addon).made, "this build's run is kept, not made again").toBe("TEST-ONLY kept");
  addon.eval('VanguardDB.testMode.reference.version = "0.0.1"');
  addon.fire("PLAYER_ENTERING_WORLD", false, true);
  addon.advance(10);
  expect(kept(addon).version, "another version's run is replaced").toBe(addon.eval("return ns.AddonVersion()"));
  const off = loggedIn();
  off.advance(10);
  expect(kept(off), "nothing with Test mode off").toBeNull();
});

it("a login into a fight waits for its end, and one inside an instance makes no run until the next loading screen outside", () => {
  const addon = testing();
  setCombat(addon, true);
  addon.advance(10);
  expect(kept(addon), "nothing during the fight").toBeNull();
  setCombat(addon, false);
  expect(kept(addon).asked, "made when the fight ends").toBeGreaterThan(200);
  const inside = testing("__wfgWorld.instance = true");
  inside.advance(10);
  expect(kept(inside), "inside an instance").toBeNull();
  inside.world.set("instance", false);
  inside.fire("PLAYER_ENTERING_WORLD", false, false);
  inside.advance(10);
  expect(kept(inside).asked).toBeGreaterThan(200);
});

it("the Test mode tab says when this version's run was made and has a button that makes it now, or says why not", () => {
  const addon = testing('date = function() return "2026-12-16 20:01:00" end');
  // The tab's rows of a kind: the text of each.
  const rows = (kind) => addon.eval(`local out = {} for _, row in ipairs(ns.TestMode.Rows()) do if row[1] == "${kind}" then out[#out + 1] = row[2] end end return out`);
  expect(rows("text")).toContain("Reference check: not made on this version yet. It runs by itself after a login outside an instance.");
  expect(rows("button")).toContain("Run the reference check");
  const press = 'for _, row in ipairs(ns.TestMode.Rows()) do if row[2] == "Run the reference check" then row[3]() end end';
  setCombat(addon, true);
  addon.eval(press);
  expect([chatHas(addon, /Not in a fight: try again after it\./), kept(addon)]).toEqual([true, null]);
  setCombat(addon, false);
  addon.eval(press);
  expect(chatHas(addon, /Reference check kept\. The game writes it to the saved file when you log out or \/reload\./)).toBe(true);
  const { looked, asked } = kept(addon);
  expect(rows("text")).toContain(`Reference check 2026-12-16 20:01:00: ${looked} names looked up, ${asked} questions asked.`);
});

it("the same run made twice in the test client differs in nothing, and a planted change of each kind is found", () => {
  const [game, client] = [clientReference(), clientReference()];
  expect(differences(game, client)).toEqual([]);
  game.calls.has = game.calls.has.replace("UnitHealth ", "");
  game.calls.lacks += " UnitHealth";
  game.answers['UnitExists("nosuchunit")'] = "error: TEST-ONLY";
  game.measures.rig.innerWidth += 1;
  game.methods.Frame = game.methods.Frame.replace("SetPoint ", "");
  expect(differences(game, client).map(shown)).toEqual([
    'answer UnitExists("nosuchunit"): the game answers an error, the test client false (error: TEST-ONLY)',
    "call UnitHealth: not in the game, in the test client",
    "method Frame:SetPoint: not in the game, in the test client",
    "rig innerWidth (the game 381, the test client 380)",
  ]);
});

it("the test client answers as the game's own record does, but for the differences the list keeps", () => {
  const [fixture, baseline] = [json(FIXTURE), json(BASELINE)];
  if (!fixture) return expect(baseline, "no game record is kept yet, so the list is empty: the first one read in starts it").toEqual({});
  const { fresh, fixed } = judged(baseline[fixture.stamp] ?? [], differences(fixture.record, clientReference(fixture.record)));
  expect(Object.keys(baseline), "the list is the kept record's alone").toEqual([fixture.stamp]);
  expect(fresh.map(shown), "the test client moved away from the game: fix it, or the code that leans on it").toEqual([]);
  return expect(fixed, "fixed: take them off the list with node scripts/game-reference.mjs --shrink").toEqual([]);
});
