// The game's reference record against the test client's (scripts/lib/game-reference.mjs) and the command that reads a
// saved file (scripts/game-reference.mjs), on TEST-ONLY records; scripts/tests/reference.test.mjs runs the real ones.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, expect, it } from "vitest";
import { parseArgs, run } from "./game-reference.mjs";
import { BASELINE, FIXTURE, corrections, differences, fixtureOf, judged, savedReference, shown, stamp } from "./lib/game-reference.mjs";
import { luaValue } from "./lib/lua-emit.mjs";

const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "vg-reference-"));
afterAll(() => fs.rmSync(scratch, { recursive: true, force: true }));

// A TEST-ONLY record with every part, as the run keeps it.
const RECORD = {
  version: "9.9.9", client: "1.60.1 (71427) WoW Forever", made: "2026-12-16 20:01:00", looked: 12, asked: 5,
  calls: { has: "TestOnlyA TestOnlyB", lacks: "TestOnlyC" },
  events: { valid: "TEST_ONLY_A", invalid: "TEST_ONLY_B" },
  methodNames: "SetPoint Show SetText", scriptNames: "OnShow OnClick",
  methods: { Frame: "SetPoint Show", FontString: "SetPoint Show SetText", Cooldown: "none" },
  scripts: { Frame: "OnShow", FontString: "", Cooldown: "none" },
  answers: { "TestOnlyA(0)": "nil", "TestOnlyB()": "error: bad argument #1 to '?' (Usage: TestOnlyB(id))", "TestOnlyC()": "missing", "TestOnlyD(bag 0, slot empty)": "no empty slot", "UnitTestOnly()": "0" },
  measures: {
    screen: { width: 1920, height: 1080, scale: 1 },
    text: { label: { font: "Fonts\\TestOnly.ttf", size: 12, flags: "", widths: { Vanguard: 50, Long: 200 }, wrapHeight: 36, wrapLines: 3 } },
    rig: { innerWidth: 380, bareLeft: "nil" },
    frames: { uf_player: "240 36 1" },
  },
};

// A fresh copy of the record.
const record = () => structuredClone(RECORD);

// A record changed by a function, beside the one it started as.
const changed = (change) => { const r = record(); change(r); return r; };
// The lines of the differences between the game's record and the client's.
const lines = (game, client) => differences(game, client).map(shown);
// A saved file's text holding a record.
const savedFile = (r) => `VanguardCharDB = {}\nVanguardDB = ${luaValue({ version: 2, testMode: { on: true, reference: r } })}\n`;

it("the record is read out of a saved file; a file without one, or without Vanguard's table, has none", () => {
  expect(savedReference(savedFile(record()))).toEqual(record());
  expect(savedReference("VanguardDB = { version = 2, testMode = { on = true } }\n")).toBeNull();
  expect(savedReference('VanguardDB = { testMode = { reference = "TEST-ONLY" } }\n'), "not a record").toBeNull();
  expect(savedReference("TestOnlyDB = {}\n")).toBeNull();
  expect(stamp(record())).toBe("9.9.9 on 1.60.1 (71427) WoW Forever, 2026-12-16 20:01:00");
});

it("two records that agree differ in nothing; a call, an event, a method or a script one side has and the other lacks is a line", () => {
  expect(differences(record(), record())).toEqual([]);
  const client = changed((r) => {
    Object.assign(r.calls, { has: "TestOnlyA TestOnlyC", lacks: "TestOnlyB" });
    Object.assign(r.events, { valid: "TEST_ONLY_A TEST_ONLY_B", invalid: "" });
    Object.assign(r.methods, { Frame: "SetPoint Show SetText", FontString: "SetPoint SetText" });
    r.scripts.Frame = "OnShow OnClick";
  });
  expect(lines(record(), client)).toEqual([
    "call TestOnlyB: in the game, not in the test client",
    "call TestOnlyC: not in the game, in the test client",
    "event TEST_ONLY_B: not valid in the game, valid in the test client",
    "method FontString:Show: in the game, not in the test client",
    "method Frame:SetText: not in the game, in the test client",
    "script Frame OnClick: not in the game, in the test client",
  ]);
});

it("only what both sides were asked is compared: a name one record never asked, an unknown event list and a kind one lacks are left alone", () => {
  const client = changed((r) => {
    Object.assign(r, { calls: { has: "TestOnlyA TestOnlyNew", lacks: "" }, events: { unknown: "TEST_ONLY_A TEST_ONLY_B" }, methodNames: "SetPoint Show SetText SetNew", scriptNames: "OnShow" });
    r.methods = { Frame: "SetPoint Show SetNew", Slider: "SetNew" };
    r.scripts = { Frame: "OnShow" };
  });
  expect(lines(record(), client)).toEqual([]);
  expect(lines(client, record()), "the other way round too").toEqual([]);
  expect(differences({}, {}), "two empty records").toEqual([]);
});

it("a widget kind only one side can make is one line, and its names are not compared", () => {
  const client = changed((r) => Object.assign(r, { methods: { ...r.methods, Frame: "none", Cooldown: "Show" }, scripts: { ...r.scripts, Cooldown: "OnShow" } }));
  expect(lines(record(), client)).toEqual(["kind Cooldown: made in the test client, not in the game", "kind Frame: made in the game, not in the test client"]);
});

it("answers differ by kind: an error is an error whatever its words, and a question one side could not put is not held", () => {
  const client = changed((r) => Object.assign(r.answers, { "TestOnlyA(0)": "error: TEST-ONLY", "TestOnlyB()": "error: other words", "TestOnlyC()": "nil", "TestOnlyD(bag 0, slot empty)": "false", "UnitTestOnly()": "missing", "TestOnlyNew()": "nil" }));
  expect(lines(record(), client)).toEqual(["answer TestOnlyA(0): the game answers nil, the test client an error (nil)"]);
  expect(lines(client, record())).toEqual(["answer TestOnlyA(0): the game answers an error, the test client nil (error: TEST-ONLY)"]);
});

it("a text's width may sit a pixel or a fiftieth off, its wrapped height a pixel, its lines not at all; another font is one line", () => {
  const near = changed((r) => Object.assign(r.measures.text.label, { widths: { Vanguard: 51, Long: 204, New: 9 }, wrapHeight: 37 }));
  expect(lines(record(), near)).toEqual([]);
  const far = changed((r) => Object.assign(r.measures.text.label, { widths: { Vanguard: 51.5, Long: 204.5 }, wrapHeight: 38, wrapLines: "nil" }));
  expect(lines(record(), far)).toEqual([
    'text label "Long": width (the game 200, the test client 204.5)',
    'text label "Vanguard": width (the game 50, the test client 51.5)',
    "text label: wrapped height (the game 36, the test client 38)",
    "text label: wrapped lines (the game 3, the test client nil)",
  ]);
  const other = changed((r) => Object.assign(r.measures.text.label, { size: 13, widths: { Vanguard: 99 } }));
  expect(lines(record(), other)).toEqual(["text label: drawn in another font (the game fonts\\testonly.ttf 12 , the test client fonts\\testonly.ttf 13 )"]);
  expect(lines(record(), changed((r) => { r.measures.text.label.widths.Vanguard = "hidden"; })), "a word against a number").toEqual(['text label "Vanguard": width (the game 50, the test client hidden)']);
});

it("the rig's measures may sit half a pixel off; a part a side could not make, the screen and the placed frames are not held", () => {
  expect(lines(record(), changed((r) => { r.measures.rig.innerWidth = 380.5; }))).toEqual([]);
  expect(lines(record(), changed((r) => Object.assign(r.measures.rig, { innerWidth: 381, bareLeft: 0, extra: 1 })))).toEqual(["rig bareLeft (the game nil, the test client 0)", "rig innerWidth (the game 380, the test client 381)"]);
  const broken = changed((r) => Object.assign(r.measures, { rig: { error: "TEST-ONLY" }, text: { error: "TEST-ONLY" }, screen: { width: 800 }, frames: {} }));
  expect(lines(record(), broken)).toEqual([]);
  expect(lines(broken, record())).toEqual([]);
});

it("a call asked with nothing that answered corrects the docs; an error, a missing call and a question with arguments correct nothing", () => {
  expect(corrections(record())).toEqual({ UnitTestOnly: "optional" });
  expect(corrections({})).toEqual({});
  const more = changed((r) => Object.assign(r.answers, { "C_TestOnly.Get()": "nil", "ATestOnly()": "nothing" }));
  expect(Object.keys(corrections(more)), "sorted").toEqual(["ATestOnly", "C_TestOnly.Get", "UnitTestOnly"]);
  expect(fixtureOf(record())).toEqual({ stamp: stamp(record()), corrections: { UnitTestOnly: "optional" }, record: record() });
});

it("against the known lines, a difference is fresh or known, and a known line no longer found is fixed", () => {
  const found = [{ line: "call A" }, { line: "rig b", detail: "the game 1, the test client 2" }];
  expect(judged(["call A", "call Gone"], found)).toEqual({ fixed: ["call Gone"], fresh: [found[1]] });
  expect([shown(found[0]), shown(found[1])]).toEqual(["call A", "rig b (the game 1, the test client 2)"]);
});

// A scratch repo with the folders the command writes into; returns its path.
function repo(name) {
  const dir = path.join(scratch, name);
  for (const file of [FIXTURE, BASELINE]) fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
  return dir;
}

// The JSON of a file in a scratch repo.
const read = (dir, file) => JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"));

it("the command line names a saved file, --write or --shrink; another word, or --write without a file, is refused", () => {
  expect(parseArgs(["Vanguard.lua", "--write"])).toEqual({ file: "Vanguard.lua", write: true, shrink: false });
  expect(parseArgs(["--shrink"])).toEqual({ file: null, write: false, shrink: true });
  expect(() => parseArgs(["--TEST-ONLY"])).toThrow(/unknown argument --TEST-ONLY/);
  expect(() => parseArgs(["a.lua", "b.lua"])).toThrow(/unknown argument b\.lua/);
  expect(() => parseArgs(["--write"])).toThrow(/name the saved file/);
  expect(() => parseArgs(["Vanguard.lua", "--shrink"]), "a shrink is the kept record's, never a file's").toThrow(/--shrink works on the kept record/);
});

it("with no record kept the command says so; a saved file's record is reported without writing, and --write keeps it with its list", () => {
  const dir = repo("write");
  // A test client that lacks a call the game has and lays the rig out wider.
  const client = () => changed((r) => { r.calls = { has: "TestOnlyA", lacks: "TestOnlyB TestOnlyC" }; r.measures.rig.innerWidth = 390; });
  expect(run([], dir, client)).toEqual({ lines: [`no game record kept yet (${FIXTURE}): name a saved file to read one`], changed: false });
  const saved = path.join(dir, "Vanguard.lua");
  fs.writeFileSync(saved, savedFile(record()));
  const preview = run([saved], dir, client);
  expect(preview).toEqual({ changed: false, lines: [
    "9.9.9 on 1.60.1 (71427) WoW Forever, 2026-12-16 20:01:00: 2 difference(s) between the game and the test client",
    "  new: call TestOnlyB: in the game, not in the test client", "  new: rig innerWidth (the game 380, the test client 390)",
  ] });
  expect(fs.existsSync(path.join(dir, FIXTURE)), "nothing written").toBe(false);
  expect(run([saved, "--write"], dir, client).lines.at(-1)).toBe(`kept ${FIXTURE} and 2 difference(s) in ${BASELINE}`);
  expect(read(dir, FIXTURE)).toEqual(fixtureOf(record()));
  expect(read(dir, BASELINE)).toEqual({ [stamp(record())]: ["call TestOnlyB: in the game, not in the test client", "rig innerWidth"] });
  fs.writeFileSync(saved, "VanguardDB = {}\n");
  expect(() => run([saved], dir, client)).toThrow(/holds no reference record: log in with Test mode on/);
});

it("the kept record's list must match what is found: a new difference or a fixed one fails, and --shrink takes the fixed ones off", () => {
  const dir = repo("shrink");
  fs.writeFileSync(path.join(dir, "Vanguard.lua"), savedFile(record()));
  run([path.join(dir, "Vanguard.lua"), "--write"], dir, () => changed((r) => { r.calls = { has: "TestOnlyA", lacks: "TestOnlyB TestOnlyC" }; r.measures.rig.innerWidth = 390; }));
  expect(run([], dir, (game) => (expect(game).toEqual(record()), changed((r) => { r.calls = { has: "TestOnlyA", lacks: "TestOnlyB TestOnlyC" }; r.measures.rig.innerWidth = 385; }))), "the same lines, a number moved").toMatchObject({ changed: false });
  // A test client that has the call now, lost an event and still lays the rig out wider.
  const moved = () => changed((r) => { r.events = { valid: "", invalid: "TEST_ONLY_A TEST_ONLY_B" }; r.measures.rig.innerWidth = 385; });
  const report = run([], dir, moved);
  expect(report.changed).toBe(true);
  expect(report.lines.slice(1)).toEqual(["  new: event TEST_ONLY_A: valid in the game, not valid in the test client", "  fixed: call TestOnlyB: in the game, not in the test client"]);
  expect(run(["--shrink"], dir, moved), "a new difference still fails after the shrink").toMatchObject({ changed: true });
  expect(read(dir, BASELINE)).toEqual({ [stamp(record())]: ["rig innerWidth"] });
  expect(run(["--shrink"], dir, () => changed((r) => { r.measures.rig.innerWidth = 385; }))).toEqual({ changed: false, lines: [expect.stringMatching(/1 difference/), `took 0 fixed difference(s) off ${BASELINE}`] });
  fs.rmSync(path.join(dir, BASELINE));
  expect(run([], dir, record), "no list and no difference").toMatchObject({ changed: false });
});
