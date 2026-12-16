// Test mode (Core/TestMode.lua, Core/TestModeSteps.lua): the switch on the Feedback page's Test mode tab, the witnesses
// the modules call, what is kept per build and per session, the problems copied into the bug log, the screenshots, the
// tab's play panel and Copy my results; and that every watched step is a real checklist step with a witness in the code.

import fs from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";
import { CLICK_LUA, RAID_ENV, UNITS_ENV, chatHas, expectErrors, loggedIn, setCombat } from "./helpers.mjs";
import { root } from "../check-zip.mjs";
import { coreSteps, smokeSteps } from "../lib/smoke-results.mjs";
import { SERIALIZE_SV } from "../lib/sv-serialize.mjs";
import { NEEDS_A_PERSON, gradeBuild, readBuilds } from "../lib/test-mode.mjs";

// A wall clock that reads one fixed moment.
const CLOCK = `date = function(format) return format == "%Y-%m-%d %H:%M:%S" and "2026-12-14 20:01:00" or "20:01:00" end
`;
// Test mode switched on for the account, with no screenshots unless a case asks.
const ON = 'VanguardDB = { testMode = { on = true, shots = false } }';
// One step's entry on this build, or nil.
const entry = (addon, id) => addon.eval(`local b = VanguardDB.testMode.builds[ns.AddonVersion()] return b and b.steps["${id}"]`);

it("test mode is off by default: a witness keeps nothing, and the switch defaults are filled", () => {
  const addon = loggedIn();
  addon.eval('ns.Witness("7.2") ns.WitnessHidden("6.6", true)');
  expect(addon.eval("local s = ns.TestMode.Store() return { s.on, s.shots, next(s.builds) == nil }")).toEqual([false, true, true]);
  expect(addon.eval('local db = VanguardDB VanguardDB = nil local s = ns.TestMode.Store() VanguardDB = db return s == nil'), "nothing before the saved variables load").toBe(true);
  expect(chatHas(addon, /Test mode is on/), "no reminder while it is off").toBe(false);
});

it("on, a witness counts what it saw: seen, checked, hidden and in a fight, with the first and last times", () => {
  const addon = loggedIn(CLOCK, { savedVariables: ON });
  expect(chatHas(addon, /Test mode is on: Vanguard notes the checklist steps you play/), "a reminder at login while it is on").toBe(true);
  addon.eval('ns.Witness("7.2") ns.Witness("7.2", true)');
  setCombat(addon, true);
  addon.eval('ns.WitnessHidden("6.6", true) ns.Witness("TEST-ONLY not watched")');
  setCombat(addon, false);
  expect(entry(addon, "7.2")).toMatchObject({ seen: 2, checked: 1, problems: 0, hidden: 0, fights: 0, first: "2026-12-14 20:01:00", last: "2026-12-14 20:01:00", whole: false });
  expect(entry(addon, "6.6"), "a hidden value handled as the step expects is counted apart").toMatchObject({ seen: 1, checked: 1, hidden: 1, fights: 1 });
  expect(entry(addon, "1.4"), "a step not seen has no entry").toBeFalsy();
  addon.eval('ns.Witness("1.4", true)');
  expect(entry(addon, "1.4").whole, "a step whose check is its whole Expect says so").toBe(true);
  expect(addon.eval("local b = VanguardDB.testMode.builds[ns.AddonVersion()] return { b.made, b.client }")).toEqual(["2026-12-14 20:01:00", "1.16.0 (65000) WoW Forever"]);
});

it("a check that comes out wrong is counted, listed once a session, and copied into the bug log after the fight", () => {
  const addon = loggedIn(CLOCK, { savedVariables: ON });
  addon.eval("VanguardDB.bugLog.entries = {}");
  setCombat(addon, true);
  addon.eval('ns.Witness("9.2", false, "TEST-ONLY gray items stayed") ns.Witness("9.2", false, "TEST-ONLY again")');
  // The bug log's check entries: { n, [i] = { text, count, has a snapshot } }.
  const checks = () => addon.eval('local out = { n = 0 } for _, e in ipairs(VanguardDB.bugLog.entries) do if e.kind == "check" then out.n = out.n + 1 out[out.n] = { e.text, e.count, e.state ~= nil } end end return out');
  expect(checks().n, "nothing in the bug log during the fight").toBe(0);
  setCombat(addon, false);
  expect(checks()[1], "after it, one entry with the bug log's snapshot").toEqual(["Test mode 9.2: TEST-ONLY gray items stayed", 1, true]);
  expect(entry(addon, "9.2")).toMatchObject({ seen: 2, problems: 2, why: "TEST-ONLY again" });
  addon.eval('ns.BugLog.Check("Test mode 9.2: TEST-ONLY gray items stayed")');
  expect(checks()[1][1], "the same check failing again on this version counts on its entry").toBe(2);
  addon.eval('local db = VanguardDB VanguardDB = nil ns.BugLog.Check("TEST-ONLY") VanguardDB = db');
  expect(checks().n, "nothing before the saved variables load").toBe(1);
  addon.eval('ns.Witness("8.3", false)');
  expect(entry(addon, "8.3").why, "a problem with no words says so").toBe("?");
});

it("logging out counts the session for each step seen in it, and a clean one only when nothing was caught", () => {
  expectErrors("TEST-ONLY quiet: no");
  const addon = loggedIn(CLOCK, { savedVariables: ON });
  addon.eval('ns.ClearErrors() ns.Witness("8.1") ns.Witness("8.1")');
  addon.fire("PLAYER_LOGOUT");
  expect(entry(addon, "8.1")).toMatchObject({ sessions: 1, clean: 1 });
  addon.eval('ns.Quiet("TEST-ONLY quiet", error, "no")');
  addon.fire("PLAYER_LOGOUT");
  expect(entry(addon, "8.1"), "a quiet fallback is no error").toMatchObject({ sessions: 2, clean: 2 });
  addon.eval('ns.blocked[#ns.blocked + 1] = { text = "TEST-ONLY blocked", count = 1 }');
  addon.fire("PLAYER_LOGOUT");
  expect(entry(addon, "8.1"), "a blocked call is").toMatchObject({ sessions: 3, clean: 2 });
  addon.eval('ns.ClearErrors() VanguardDB.testMode.builds[ns.AddonVersion()].steps["8.1"] = nil');
  addon.fire("PLAYER_LOGOUT");
  expect(entry(addon, "8.1"), "a step cleared since it was seen is left alone").toBeFalsy();
  addon.eval("VanguardDB.testMode.on = false");
  addon.fire("PLAYER_LOGOUT");
});

it("each build keeps its own results, and past three the oldest build goes", () => {
  const addon = loggedIn(CLOCK, { savedVariables: 'VanguardDB = { testMode = { on = true, shots = false, builds = { ["0.9.1"] = { made = "2026-01-01 00:00:00", steps = {} }, ["0.9.2"] = { made = "2026-02-01 00:00:00", steps = {} }, ["0.9.3"] = { made = "2026-03-01 00:00:00", steps = {} } } } }' });
  addon.eval('ns.Witness("8.3")');
  expect(addon.eval("local out = {} for v in pairs(VanguardDB.testMode.builds) do out[#out + 1] = v end table.sort(out) return out")).toEqual(["0.9.2", "0.9.3", addon.eval("return ns.AddonVersion()")].sort());
});

it("the first time a step is seen on a build takes one screenshot, while the switch is on, ten a session at most", () => {
  const addon = loggedIn(CLOCK, { savedVariables: 'VanguardDB = { testMode = { on = true } }' });
  addon.eval("__wfgStub.world.screenshots = 0 ns.TestMode.SHOTS_MAX = 2");
  addon.eval('ns.Witness("8.3") ns.Witness("8.3") ns.Witness("8.1")');
  addon.advance(0.1);
  expect(addon.eval("return __wfgStub.world.screenshots"), "two new steps in one frame share one shot").toBe(1);
  expect(entry(addon, "8.3").shot, "the entry names the shot's time, to find its file").toBe("2026-12-14 20:01:00");
  addon.eval('ns.Witness("9.1")');
  addon.advance(0.1);
  addon.eval('ns.Witness("9.2")');
  addon.advance(0.1);
  expect([addon.eval("return __wfgStub.world.screenshots"), entry(addon, "9.2").shot], "past the cap, none").toEqual([2, undefined]);
  addon.eval('VanguardDB.testMode.shots = false ns.TestMode.SHOTS_MAX = 10 ns.Witness("9.3")');
  addon.advance(0.1);
  expect([addon.eval("return __wfgStub.world.screenshots"), entry(addon, "9.3").shot], "switched off, none").toEqual([2, undefined]);
});

// The Test mode tab's rows as [kind, words] each.
const rows = (addon) => addon.eval('local out = {} for _, r in ipairs(ns.TestMode.Rows()) do out[#out + 1] = { r[1], type(r[2]) == "string" and r[2] or "" } end return out');

it("the Test mode tab: its switch turns it on, and the play panel lists what was covered, what is left and the problems", () => {
  const addon = loggedIn(CLICK_LUA + CLOCK);
  expect(rows(addon).map((r) => r[0]), "off: what it is and the two switches").toEqual(["header", "text", "text", "check", "check"]);
  addon.slash("");
  addon.eval('__click("Feedback")');
  expect(addon.eval('return ns.Options.ShowTab("Test mode")'), "the page has a Test mode tab").toBeTruthy();
  addon.eval('__click("Screenshot each new step")');
  expect(addon.eval("return VanguardDB.testMode.shots"), "the screenshot switch").toBe(false);
  addon.eval('local r for _, row in ipairs(ns.TestMode.Rows()) do if row[1] == "check" and row[2] == "Note the checklist steps I play" then r = row end end r[4](true)');
  expect(addon.eval("return { VanguardDB.testMode.on, Vanguard_Options:IsShown() }"), "on, and the window stays on the tab").toEqual([true, true]);
  addon.eval('ns.Witness("7.2") ns.Witness("8.3") ns.Witness("9.2", false, "TEST-ONLY gray items stayed")');
  const shown = rows(addon);
  expect(shown.map((r) => r[0])).toEqual(["header", "text", "text", "check", "check", "header", "text", "text", "text", "text", "text", "button", "button", "button", "button", "text"]);
  const all = addon.eval("return #ns.TestMode.STEPS");
  expect(shown[6][1], "this version's totals, then by area").toMatch(new RegExp(`^This version: 4 of ${all} steps seen, 0 checked, 1 with a problem\\.\\nFights 1 of \\d+ {2}· {2}Groups 0 of \\d+ {2}· {2}Quests 1 of \\d+`));
  expect(shown[7][1]).toMatch(/^Covered this session: Fights 1 of \d+ {2}· {2}Groups 0 of \d+ {2}· {2}Quests 1 of \d+/);
  expect(shown[8][1]).toBe("Problems found on this version:\n9.2 (1×): TEST-ONLY gray items stayed");
  expect(shown[9][1]).toBe("Self-test: not run on this version yet.");
  expect(shown[10][1], "the reference check, not made yet").toMatch(/^Reference check: not made on this version yet\./);
  expect(shown[15][1]).toMatch(new RegExp(`^Still to see on this version \\(${all - 4}\\):\\nFights:\\n {2}fight with enemy nameplates on\\n`));
  expect(shown[15][1]).not.toContain("cast a spell that takes time to cast");
  addon.eval("ns.TestMode.Build().selftest = { at = '2026-12-14 20:01:00', views = 9, problems = 2, stopped = 'fight' }");
  expect(rows(addon)[9][1], "the last self-test, and why it stopped").toBe("Last self-test 2026-12-14 20:01:00: 9 pages and tabs, 2 problem(s). Stopped: a fight started.");
  addon.eval("for _, s in ipairs(ns.TestMode.STEPS) do ns.Witness(s[1]) end");
  expect(rows(addon)[15][1], "every step seen").toBe("Still to see on this version: nothing, every watched step was seen.");
  addon.eval("VanguardDB.testMode.builds[ns.AddonVersion()].steps['9.2'].problems = 0");
  expect(rows(addon)[8][1], "a problem cleared away").toBe("Problems found on this version: none.");
});

it("Copy my results: the build and a line per step seen, with no character, realm or place; Clear asks first", () => {
  const addon = loggedIn(CLICK_LUA + CLOCK, { savedVariables: ON });
  addon.eval('ns.Witness("8.3", true) ns.WitnessHidden("6.6", true) ns.Witness("9.2", false, "TEST-ONLY gray items stayed")');
  addon.eval("ns.TestMode.Show()");
  const text = addon.eval("return Vanguard_TextDialog.edit:GetText()");
  expect(text.split("\n")).toEqual([
    "### Vanguard test mode v1 ###",
    `Build ${addon.eval("return ns.AddonVersion()")} · 1.16.0 (65000) WoW Forever`,
    `3 of ${addon.eval("return #ns.TestMode.STEPS")} watched steps seen on this build, 2 checked, 1 with a problem.`,
    "6.6  seen=1  checked=1  hidden=1  fights=0  problems=0  sessions=0  clean=0  whole=no  first=2026-12-14T20:01:00  last=2026-12-14T20:01:00",
    "8.3  seen=1  checked=1  hidden=0  fights=0  problems=0  sessions=0  clean=0  whole=no  first=2026-12-14T20:01:00  last=2026-12-14T20:01:00",
    "9.2  seen=1  checked=0  hidden=0  fights=0  problems=1  sessions=0  clean=0  whole=no  first=2026-12-14T20:01:00  last=2026-12-14T20:01:00  why=TEST-ONLY gray items stayed",
    expect.stringMatching(/^notseen {2}7\.2 {2}7\.3 {2}.* {2}33\.1296$/),
    "session  steps=3  caught=0",
  ]);
  expect(text.split("\n")[6], "the steps seen are not in the not-seen line").not.toMatch(/ (6\.6|8\.3|9\.2)( |$)/);
  addon.eval("for _, s in ipairs(ns.TestMode.STEPS) do ns.Witness(s[1]) end");
  expect(addon.eval("return ns.TestMode.Text()"), "every step seen: no not-seen line").not.toContain("notseen");
  expect(text, "no character or place").not.toMatch(/Tester|ForeverTest|Elwynn|Goldshire/);
  addon.eval("ns.TestMode.AskClear()");
  addon.eval('__click("Clear")');
  expect([addon.eval("return next(VanguardDB.testMode.builds) == nil"), chatHas(addon, /Test mode results cleared\./)]).toEqual([true, true]);
});

it("a new step seen marks the Feedback page to be built again, unless the player is reading it", () => {
  const addon = loggedIn(CLICK_LUA, { savedVariables: ON });
  addon.eval("__dropped = 0 local drop = ns.Options.DropPage ns.Options.DropPage = function(key) if key == 'feedback' then __dropped = __dropped + 1 end return drop(key) end");
  addon.eval('ns.Witness("8.3")');
  expect(addon.eval("return __dropped"), "the window closed: dropped").toBe(1);
  addon.slash("");
  addon.eval('__click("Feedback") ns.Witness("8.1")');
  expect(addon.eval("return __dropped"), "the page on screen: left as it is").toBe(1);
  addon.eval('__click("General") ns.Witness("9.1")');
  expect(addon.eval("return __dropped"), "another page on screen: dropped").toBe(2);
  setCombat(addon, true);
  addon.eval('ns.Witness("9.2")');
  expect(addon.eval("return __dropped"), "in a fight it waits").toBe(2);
  setCombat(addon, false);
  expect(addon.eval("return __dropped"), "for the fight's end (and once more for 33.1210, the fight it noted)").toBe(4);
});

// The ids every ns.Witness and ns.WitnessHidden call in the addon names, from the source.
function witnessIds() {
  const ids = new Set();
  for (const dir of ["Core", "Modules"]) {
    for (const file of fs.readdirSync(path.join(root, dir)).filter((f) => f.endsWith(".lua"))) {
      for (const line of fs.readFileSync(path.join(root, dir, file), "utf8").split("\n")) {
        if (!/ns\.Witness\w*\("|ns\.Witness\w*\(\w/.test(line) || /^\s*--|^function ns\.Witness/.test(line)) continue;
        for (const m of line.matchAll(/"(\d+(?:\.\d+)+[a-z]?)"/g)) ids.add(m[1]);
      }
    }
  }
  return ids;
}

it("every watched step is a checklist step, named once, with a witness in the code, and every witness names a watched step", () => {
  const addon = loggedIn();
  const watched = addon.eval("local out = {} for _, s in ipairs(ns.TestMode.STEPS) do out[#out + 1] = s[1] end return out");
  const steps = smokeSteps(fs.readFileSync(path.join(root, "docs/SMOKE-TEST.md"), "utf8"));
  expect(watched.filter((id) => !steps.has(id)), "an id that is no SMOKE-TEST.md step").toEqual([]);
  expect(new Set(watched).size, "each once").toBe(watched.length);
  const witnessed = witnessIds();
  expect(watched.filter((id) => !witnessed.has(id)), "a watched step with no witness").toEqual([]);
  expect([...witnessed].filter((id) => !watched.includes(id)), "a witness for a step Test mode does not watch").toEqual([]);
  expect(addon.eval("local out = '' for _, s in ipairs(ns.TestMode.STEPS) do if not ns.TestMode.AREAS[s[2]] or s[3] == '' then out = out .. s[1] .. ' ' end end return out"), "each in an area, with what to do").toBe("");
});

// TEST-ONLY memory and profiler: Vanguard's memory in KB (__kb) and the profiler's metrics by number (__metric).
const COST = `__kb = 2048
  UpdateAddOnMemoryUsage = function() end
  GetAddOnMemoryUsage = function(name) return name == "Vanguard" and __kb or 0 end
  __metric = { [1] = 0.4, [2] = 0.3, [6] = 3, [7] = 1 }
  C_AddOnProfiler = { IsEnabled = function() return true end, GetAddOnMetric = function(name, m) return __metric[m] end }`;
// One kind of reading this build kept.
const readings = (addon, kind) => addon.eval(`local r = ns.TestMode.Readings()["${kind}"] return r or {}`);

it("readings: a minute stood still in a city, once a session, dropped when a fight starts or the rest ends", () => {
  const addon = loggedIn(CLOCK + COST, { savedVariables: ON });
  addon.eval("__wfgStub.world.resting = true");
  addon.fire("PLAYER_UPDATE_RESTING");
  addon.advance(31);
  addon.eval("__kb = 2108");
  addon.fire("PLAYER_REGEN_DISABLED");
  setCombat(addon, false);
  addon.advance(61);
  expect(readings(addon, "city"), "a fight in the minute: none").toEqual({});
  addon.fire("PLAYER_UPDATE_RESTING");
  addon.advance(31);
  addon.eval("__kb = 2168");
  addon.advance(61);
  expect(readings(addon, "city")[0], "the memory at both ends and the rise a second").toEqual({ at: "2026-12-14 20:01:00", startKB: 2108, endKB: 2168, rate: expect.closeTo(1, 1) });
  expect(entry(addon, "1.5").seen).toBe(1);
  addon.fire("PLAYER_ENTERING_WORLD");
  addon.advance(31);
  addon.advance(61);
  expect(Object.keys(readings(addon, "city")).length, "once a session").toBe(1);
  addon.eval("ns.TestMode.EndCity() __wfgStub.world.resting = false ns.TestMode.StartCity() GetAddOnMemoryUsage = function() return nil end __wfgStub.world.resting = true ns.TestMode.StartCity()");
});

it("readings: a fight's length, time a frame and slow frames; a raid's boss pull apart, with the boss-fight average", () => {
  const addon = loggedIn(CLOCK + COST, { savedVariables: ON });
  addon.fire("PLAYER_REGEN_DISABLED");
  setCombat(addon, true);
  addon.eval("__metric[6], __metric[7] = 5, 2");
  addon.advance(12);
  setCombat(addon, false);
  expect(readings(addon, "fight")[0]).toEqual({ at: "2026-12-14 20:01:00", seconds: 12, size: 0, recent: 0.4, over5: 2, over10: 1 });
  addon.eval('for i = 1, 10 do __wfgStub.world.setUnit("raid" .. i, { name = "TEST-ONLY " .. i }) end');
  addon.fire("PLAYER_REGEN_DISABLED");
  addon.fire("ENCOUNTER_START", 1, "TEST-ONLY Boss", 9, 10);
  setCombat(addon, true);
  setCombat(addon, false);
  expect(readings(addon, "raid")[0]).toMatchObject({ seconds: 0, boss: 0.3, size: expect.any(Number) });
  addon.eval("ns.TestMode.READINGS_MAX = 1 C_AddOnProfiler = nil");
  addon.fire("PLAYER_REGEN_DISABLED");
  setCombat(addon, false);
  expect(readings(addon, "fight"), "past the cap the oldest goes; without the profiler the numbers are left out").toEqual([{ at: "2026-12-14 20:01:00", seconds: 0, size: 10 }]);
  addon.fire("ENCOUNTER_START", 1, "TEST-ONLY Boss", 9, 10);
  addon.eval("VanguardDB.testMode.on = false");
  addon.fire("PLAYER_REGEN_DISABLED");
  setCombat(addon, false);
  const text = addon.eval("VanguardDB.testMode.on = true return ns.TestMode.Text()");
  expect(text).toContain("reading raid  at=2026-12-14T20:01:00  boss=0.3  over10=");
  expect(text).toContain("reading fight  at=2026-12-14T20:01:00  seconds=0  size=10");
});

it("the self-test opens every options page and tab once, checks what it drew, and says what it found", () => {
  const addon = loggedIn(CLICK_LUA + CLOCK, { savedVariables: ON });
  addon.slash("");
  addon.eval('__click("Feedback") ns.Options.ShowTab("Test mode")');
  addon.eval("local fs = Vanguard_Options:CreateFontString() ns.Theme.Text(fs, 'label') fs:SetText('TEST-ONLY a very long caption') fs:SetPoint('TOPLEFT', Vanguard_Options, 'TOPRIGHT', -4, -40) fs:SetSize(80, 14) fs.IsTruncated = function() return true end");
  addon.eval("local fs = Vanguard_Options:CreateFontString() ns.Theme.Text(fs, 'label') fs:SetText('TEST-ONLY over') fs:SetPoint('TOPLEFT', Vanguard_Options, 'TOPLEFT', 10, -2) fs:SetSize(80, 14) local fs2 = Vanguard_Options:CreateFontString() ns.Theme.Text(fs2, 'label') fs2:SetText('TEST-ONLY under') fs2:SetPoint('TOPLEFT', Vanguard_Options, 'TOPLEFT', 20, -4) fs2:SetSize(80, 14)");
  // TEST-ONLY: a text scrolled out of a scroll frame's view is drawn clipped, so it is no problem; a two-line text cut
  // short is quoted on one line.
  addon.eval("local sf = CreateFrame('ScrollFrame', nil, Vanguard_Options) sf:SetPoint('TOPLEFT', Vanguard_Options, 'TOPLEFT', 200, -100) sf:SetSize(100, 100) local c = CreateFrame('Frame', nil, sf) c:SetPoint('TOPLEFT', sf, 'TOPLEFT', 0, -2000) c:SetSize(100, 40) local fs = c:CreateFontString() ns.Theme.Text(fs, 'label') fs:SetText('TEST-ONLY scrolled away') fs:SetPoint('TOPLEFT', c, 'TOPLEFT', 0, 0) fs:SetSize(80, 14)");
  addon.eval("local fs = Vanguard_Options:CreateFontString() ns.Theme.Text(fs, 'label') fs:SetText('TEST-ONLY two\\nlines') fs:SetPoint('TOPLEFT', Vanguard_Options, 'TOPLEFT', 120, -2) fs:SetSize(80, 14) fs.IsTruncated = function() return true end");
  addon.eval('local r for _, row in ipairs(ns.TestMode.Rows()) do if row[2] == "Run the self-test" then r = row end end r[3]()');
  addon.eval("ns.TestMode.SelfTest()");
  for (let i = 0; i < 120; i++) addon.advance(0.05);
  const test = addon.eval("return ns.TestMode.Build().selftest");
  const pages = addon.eval("return #ns.Options.NavOrder()");
  expect(test.views, "every page once, and each tab of a page with tabs").toBeGreaterThan(pages);
  expect(test.problems, "what was drawn wrong on purpose, four on every view, all counted").toBe(4 * test.views);
  expect(test.lines[0]).toMatch(/^General: "TEST-ONLY a very long caption" is cut short$/);
  expect(test.lines).toContain('General: "TEST-ONLY a very long caption" runs out of the window');
  expect(test.lines).toContain('General: "TEST-ONLY over" is drawn over "TEST-ONLY under"');
  expect(test.lines).toContain('General: "TEST-ONLY two lines" is cut short');
  expect(test.lines.join("\n"), "a text scrolled out of view").not.toContain("scrolled away");
  expect(test.lines.length, "capped").toBe(20);
  expect(chatHas(addon, /Self-test done: \d+ pages and tabs checked, \d+ problem\(s\)\./)).toBe(true);
  expect(addon.eval("return { ns.Options.current, Vanguard_Options:IsShown() }"), "back on the Test mode tab").toEqual(["feedback", true]);
  expect(entry(addon, "2.1")).toMatchObject({ seen: test.views, problems: test.views });
  expect(entry(addon, "2.1").why, "the last view's own first problem").toMatch(/^[^:]+, tab \d: "TEST-ONLY a very long caption" is cut short$/);
  const text = addon.eval("return ns.TestMode.Text()");
  expect(text).toContain(`selftest  at=2026-12-14T20:01:00  views=${test.views}  problems=${test.problems}`);
  const stepLines = text.split("\n").filter((l) => /^\d+(?:\.\d+)+[a-z]? {2}/.test(l)).length;
  expect(Number(/(\d+) of \d+ watched steps seen/.exec(text)[1]), "the seen count counts step lines, not the self-test's").toBe(stepLines);
});

it("the self-test waits out a fight, runs once at a time, and needs Test mode on", () => {
  const addon = loggedIn(CLICK_LUA + CLOCK, { savedVariables: ON });
  setCombat(addon, true);
  addon.eval("ns.TestMode.SelfTest()");
  expect(chatHas(addon, /Not in a fight: try again after it\./)).toBe(true);
  setCombat(addon, false);
  addon.eval("ns.TestMode.SelfTest() ns.TestMode.SelfTest()");
  for (let i = 0; i < 120; i++) addon.advance(0.05);
  expect(Array.from(addon.chat()).filter((l) => /Self-test done/.test(l)).length, "a second press during a run starts nothing").toBe(1);
  addon.eval("UIParent.GetRect = function() return 0, 0, 10, 10 end Vanguard_Options.GetRect = function() return 0, 0, 0, 0 end VanguardDB.testMode.on = false ns.TestMode.SelfTest()");
  expect(Array.from(addon.chat()).filter((l) => /Self-test: opening/.test(l)).length, "off: nothing").toBe(1);
  addon.eval("VanguardDB.testMode.on = true ns.TestMode.SelfTest()");
  for (let i = 0; i < 120; i++) addon.advance(0.05);
  expect(addon.eval("return ns.TestMode.Build().selftest.lines[1]")).toBe("General: the window has no size");
});

it("what the game saves and what Copy my results gives both read back as the same checklist results", () => {
  const addon = loggedIn(CLOCK, { savedVariables: ON });
  addon.eval('ns.Witness("7.2", true) ns.Witness("1.4", true) ns.Witness("TEST-ONLY not watched")');
  addon.eval('ns.Witness("9.2", false, "TEST-ONLY repair left 3 gold owed")');
  addon.fire("PLAYER_LOGOUT");
  const version = addon.eval("return ns.AddonVersion()");
  const saved = readBuilds(addon.eval(SERIALIZE_SV));
  const copied = readBuilds(addon.eval("return ns.TestMode.Text()"));
  expect(saved.source).toBe("saved");
  expect(copied.source).toBe("block");
  const steps = new Set(["1.4", "7.2", "9.2"]);
  // A reading's grades for this build, as [step, result] pairs.
  const graded = (r) => gradeBuild(version, r.builds[version], "2026-12-14", steps).map((e) => [e.step, e.result]);
  expect(graded(saved)).toEqual([["1.4", "pass"], ["7.2", "partial"], ["9.2", "fail"]]);
  expect(graded(copied), "the copied block grades the same").toEqual(graded(saved));
  expect(gradeBuild(version, saved.builds[version], "2026-12-14", steps)[2].note).toContain("TEST-ONLY repair left 3 gold owed");
});

it("every core-path step is watched by Test mode or says why a person has to check it, and no step is both", () => {
  const md = fs.readFileSync(path.join(root, "docs/SMOKE-TEST.md"), "utf8");
  const addon = loggedIn();
  const watched = new Set(addon.eval("local ids = {} for id in pairs(ns.TestMode.BY_ID) do ids[#ids + 1] = id end return table.concat(ids, \" \")").split(" "));
  const core = [...coreSteps(md)];
  expect(core.filter((id) => !watched.has(id) && !NEEDS_A_PERSON[id]), "core steps with neither a witness nor a reason").toEqual([]);
  expect(core.filter((id) => watched.has(id) && NEEDS_A_PERSON[id]), "watched and marked for a person").toEqual([]);
  expect(Object.keys(NEEDS_A_PERSON).filter((id) => !core.includes(id)), "a reason for a step that left the core path").toEqual([]);
});

it("in a fight a witness only counts: no screenshot, and the fight-start lock is witnessed after the fight", () => {
  const addon = loggedIn(CLOCK, { savedVariables: 'VanguardDB = { testMode = { on = true } }' });
  addon.eval("__wfgStub.world.screenshots = 0");
  setCombat(addon, true);
  addon.eval('ns.Witness("7.2")');
  addon.advance(0.1);
  expect([addon.eval("return __wfgStub.world.screenshots"), entry(addon, "7.2").shot], "no screenshot in a fight").toEqual([0, undefined]);
  setCombat(addon, false);
  addon.eval('ns.Witness("7.2")');
  addon.advance(0.1);
  expect([addon.eval("return __wfgStub.world.screenshots"), entry(addon, "7.2").shot], "the next sight out of the fight takes it").toEqual([1, "2026-12-14 20:01:00"]);
  addon.eval("ns.Unlock()");
  addon.fire("PLAYER_REGEN_DISABLED");
  expect(entry(addon, "3.3"), "nothing yet as the fight starts").toBeFalsy();
  setCombat(addon, true);
  setCombat(addon, false);
  expect(entry(addon, "3.3"), "the lock as the fight began, witnessed once it ended").toMatchObject({ seen: 1, checked: 1, problems: 0 });
});

it("/vg probe party alone is seen, not checked: the step asks for a dungeon group", () => {
  const addon = loggedIn(CLOCK, { savedVariables: ON });
  addon.eval("ns.Probe.Party()");
  expect(entry(addon, "33.1164")).toMatchObject({ seen: 1, checked: 0 });
});

it("/vg probe inspect is checked once it asked a member, and only seen when nobody could be asked", () => {
  const addon = loggedIn(CLOCK + "NotifyInspect = function() end", { savedVariables: ON });
  addon.world.setUnit("party1", { name: "TEST-ONLY Thane" });
  addon.slash("probe inspect");
  addon.advance(3.1);
  expect(entry(addon, "33.1223")).toMatchObject({ seen: 1, checked: 1 });
  addon.eval("NotifyInspect = nil");
  addon.slash("probe inspect");
  expect(entry(addon, "33.1223")).toMatchObject({ seen: 2, checked: 1 });
});

it("in a party, Vanguard's tiles showing its members witness 6.1; a hidden or empty tile, or a raid, does not", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + "__raid = false IsInGroup = function() return true end IsInRaid = function() return __raid end", { savedVariables: ON });
  addon.eval('__spawn(1, "party1") __spawn(2, "party4")');
  addon.eval("Vanguard_RaidUnitButton1:Hide()");
  addon.fire("GROUP_ROSTER_UPDATE");
  addon.advance(0.1);
  expect(entry(addon, "6.1"), "a hidden tile, and a shown one with no member, are not seen").toBeFalsy();
  addon.eval("Vanguard_RaidUnitButton1:Show()");
  addon.fire("GROUP_ROSTER_UPDATE");
  addon.advance(0.1);
  expect(entry(addon, "6.1")).toMatchObject({ seen: 1 });
  addon.eval("__raid = true");
  addon.fire("GROUP_ROSTER_UPDATE");
  addon.advance(0.1);
  expect(entry(addon, "6.1").seen, "a raid is not the party step").toBe(1);
});

// Runs the self-test to its end (or its stop) on a logged-in client with the options window open.
const runSelfTest = (addon) => {
  addon.eval("ns.TestMode.SelfTest()");
  for (let i = 0; i < 120; i++) addon.advance(0.05);
  return addon.eval("return ns.TestMode.Build().selftest");
};

it("the self-test also finds text over a button, buttons over each other, a part taking a button's clicks and a HUD frame off the screen", () => {
  const addon = loggedIn(CLICK_LUA + CLOCK, { savedVariables: ON });
  addon.slash("");
  addon.eval('__click("Feedback") ns.Options.ShowTab("Test mode")');
  expect(runSelfTest(addon).problems, "Vanguard's own window as it is: no problem").toBe(0);
  expect(entry(addon, "33.1227")).toMatchObject({ checked: entry(addon, "2.1").seen, problems: 0 });
  expect(entry(addon, "33.1211"), "the run to its end").toMatchObject({ seen: 1, checked: 1 });
  // TEST-ONLY: the runs below look at General's tabs only, to keep the test quick.
  addon.eval("local nav = ns.Options.NavOrder ns.Options.NavOrder = function() return { nav()[1] } end");
  // TEST-ONLY: two buttons over each other with a text over both, a switch whose track takes the mouse (a hooked
  // script turns it on), a bare click area over the text (it draws nothing: no problem), and the minimap off the edge.
  addon.eval(`local W = ns.Widgets
    local a = W.Button(Vanguard_Options, "TEST-ONLY A", function() end) a:SetPoint("TOPLEFT", Vanguard_Options, "TOPLEFT", 200, -2)
    local b = W.Button(Vanguard_Options, "TEST-ONLY B", function() end) b:SetPoint("TOPLEFT", Vanguard_Options, "TOPLEFT", 210, -4)
    local fs = Vanguard_Options:CreateFontString() ns.Theme.Text(fs, 'label') fs:SetText('TEST-ONLY over a button') fs:SetPoint('TOPLEFT', a, 'TOPLEFT', 2, -2) fs:SetSize(30, 10)
    local hit = CreateFrame("Button", nil, Vanguard_Options) hit:SetAllPoints(fs)
    local sw = W.Check(Vanguard_Options, "TEST-ONLY switch", function() return true end, function() end, 200) sw:SetPoint("TOPLEFT", Vanguard_Options, "TOPLEFT", 400, -2)
    sw.track:EnableMouse(true)
    local m = ns.MoverFrame("minimap") m:SetClampedToScreen(false) m:ClearAllPoints() m:SetPoint("TOPLEFT", UIParent, "TOPLEFT", -50, 0)`);
  const test = runSelfTest(addon);
  expect(test.lines).toContain('General: "TEST-ONLY over a button" is drawn over the button "TEST-ONLY A"');
  expect(test.lines).toContain('General: the button "TEST-ONLY A" is drawn over "TEST-ONLY B"');
  expect(test.lines).toContain('General: a part of "TEST-ONLY switch" takes its clicks');
  expect(test.lines.filter((l) => l.startsWith("General: ") && /bare|"Button"/.test(l)), "the bare click area").toEqual([]);
  addon.eval("ns.TestMode.SELFTEST_MAX = 500");
  const full = runSelfTest(addon);
  expect(full.lines.at(-1), "the HUD last").toMatch(/^HUD: .+ is partly off the screen$/);
  expect(entry(addon, "33.1227").why).toMatch(/: a part of "TEST-ONLY switch" takes its clicks$/);
  addon.eval("local m = ns.MoverFrame('minimap') m:ClearAllPoints() m:SetPoint('TOPRIGHT', UIParent, 'TOPRIGHT', 0, 0) m.Hide(m)");
  expect(runSelfTest(addon).lines.filter((l) => l.startsWith("HUD")), "a frame that doesn't show is not checked").toEqual([]);
});

it("the self-test reads where a text's letters are: a module's own-switch note beside its name is drawn over nothing (1.2.1)", () => {
  const addon = loggedIn(CLICK_LUA + CLOCK, { savedVariables: ON, client: '__wfgStub.textMetrics = "font"' });
  addon.slash("");
  addon.eval('ns.SetModuleEnabled("PartyExtras", true) ns.Settings("PartyExtras").show = false');
  addon.eval('__click("Feedback") ns.Options.ShowTab("Test mode")');
  // TEST-ONLY: the Modules page alone, where the name's box runs the row's width and the note sits after its letters.
  addon.eval("local nav = ns.Options.NavOrder ns.Options.NavOrder = function() local out = {} for _, p in ipairs(nav()) do if p.key == 'modules' then out[1] = p end end return out end");
  const test = runSelfTest(addon);
  addon.eval('ns.Options.Show("modules")');
  const note = addon.eval(`for _, w in ipairs(__wfgStub.frames) do
    if w.ownSwitch and w.label.__text == "Party pets and targets" and ns.Options.RevealRow(w) then return w.ownSwitch:GetText() end end`);
  expect(note, "the note shows beside the name").toBe("On, but its own switch is off (Unit frames)");
  expect(test.problems, "no problem on the page").toBe(0);
});

it("the self-test stops when a fight starts or the window is closed, keeping what it found so far", () => {
  const addon = loggedIn(CLICK_LUA + CLOCK, { savedVariables: ON });
  addon.slash("");
  addon.eval("ns.TestMode.SelfTest()");
  for (let i = 0; i < 6; i++) addon.advance(0.05);
  addon.fire("PLAYER_REGEN_DISABLED");
  setCombat(addon, true);
  expect(chatHas(addon, /Self-test stopped: a fight started\. Run it again when you're ready\./)).toBe(true);
  for (let i = 0; i < 20; i++) addon.advance(0.05);
  setCombat(addon, false);
  for (let i = 0; i < 40; i++) addon.advance(0.05);
  const stopped = addon.eval("return ns.TestMode.Build().selftest");
  expect(stopped).toMatchObject({ stopped: "fight", problems: 0 });
  expect(stopped.views, "only the views before the fight").toBeLessThan(6);
  expect(chatHas(addon, /Self-test done/), "it does not go on after the fight").toBe(false);
  expect(addon.eval("return ns.TestMode.Text()")).toMatch(/selftest {2}at=2026-12-14T20:01:00 {2}views=\d {2}problems=0 {2}stopped=fight$/m);
  addon.eval("ns.TestMode.SelfTest()");
  for (let i = 0; i < 6; i++) addon.advance(0.05);
  addon.eval("Vanguard_Options:Hide()");
  for (let i = 0; i < 6; i++) addon.advance(0.05);
  expect(addon.eval("return { ns.TestMode.Build().selftest.stopped, Vanguard_Options:IsShown() }"), "the window closed: stopped, and left closed").toEqual(["closed", false]);
  addon.eval("ns.TestMode.SelfTest()");
  addon.fire("PLAYER_REGEN_DISABLED");
  addon.eval("ns.TestMode.SelfTest()");
  expect(Array.from(addon.chat()).filter((l) => /Self-test stopped: a fight started/.test(l)).length, "a fight before its first page stops it too, and once").toBe(2);
});

it("a frame a module just showed is checked on the next frame: shown, on the screen, its text whole and clear of its buttons", () => {
  const addon = loggedIn(CLOCK, { savedVariables: ON });
  addon.eval(`__f = CreateFrame("Frame", nil, UIParent) __f:SetSize(200, 60) __f:SetPoint("CENTER")
    __fs = __f:CreateFontString() ns.Theme.Text(__fs, "label") __fs:SetText("TEST-ONLY words") __fs:SetPoint("TOPLEFT", 4, -4) __fs:SetSize(100, 14)`);
  addon.eval('ns.WitnessFit("33.1219", __f)');
  expect(entry(addon, "33.1219"), "nothing until the frame after").toBeFalsy();
  addon.advance(0.05);
  expect(entry(addon, "33.1219")).toMatchObject({ seen: 1, checked: 1, problems: 0 });
  addon.eval('__fs.IsTruncated = function() return true end ns.WitnessFit("33.1219", __f) ns.WitnessFit("33.1219", __f)');
  addon.advance(0.05);
  expect(entry(addon, "33.1219"), "twice in a frame is checked once").toMatchObject({ seen: 2, problems: 1, why: '"TEST-ONLY words" is cut short' });
  addon.eval('__fs.IsTruncated = nil __f:ClearAllPoints() __f:SetPoint("TOPLEFT", UIParent, "TOPLEFT", -30, 0) ns.WitnessFit("33.1219", __f)');
  addon.advance(0.05);
  expect(entry(addon, "33.1219").why).toBe("it is partly off the screen");
  addon.eval('__f:Hide() ns.WitnessFit("33.1219", __f)');
  addon.advance(0.05);
  expect(entry(addon, "33.1219").why).toBe("it did not show");
  addon.eval('VanguardDB.testMode.on = false __f:Show() ns.WitnessFit("33.1219", __f)');
  addon.advance(0.05);
  expect(entry(addon, "33.1219").seen, "off: nothing").toBe(4);
});

it("the movable frames: kept at their spots after a lock, a reset, Exit without saving and a reload; one moved by hand is a problem", () => {
  const addon = loggedIn(CLOCK, { savedVariables: ON });
  addon.eval("ns.Unlock() ns.Nudge('minimap', 10, 10)");
  addon.slash("lock");
  expect(entry(addon, "3.2")).toMatchObject({ seen: 1, checked: 1 });
  addon.eval("ns.Unlock() ns.Nudge('minimap', 10, 10) ns.ExitWithoutSaving()");
  expect(entry(addon, "3.7"), "seen and checked, not the whole step: the handles going is a person's to see").toMatchObject({ seen: 1, checked: 1, whole: false });
  addon.slash("reset all");
  expect(entry(addon, "3.5")).toMatchObject({ seen: 1, checked: 1 });
  addon.slash("reset minimap");
  expect(entry(addon, "3.5").seen, "one frame reset is not the step").toBe(1);
  addon.eval("local m = ns.MoverFrame('infostrip') or ns.MoverFrame(ns.MoverList()[1].key) m:ClearAllPoints() m:SetPoint('CENTER', UIParent, 'CENTER', 7, 7)");
  expect(addon.eval("return { ns.MoversAtSpots() }"), "a frame on its default that moved since (it grew, say) is no saved spot to check").toEqual([true]);
  expect(addon.eval("return { ns.MoversPlaced() }")[0], "right after a reset every frame is checked").toBe(false);
  addon.slash("reset all");
  addon.eval("ns.TestMode.FramesKept()");
  expect(entry(addon, "3.2").seen, "after a reload with no frame dragged: not seen").toBe(1);
  addon.eval("ns.Unlock() ns.Nudge('minimap', 10, 10) ns.Lock()");
  addon.fire("PLAYER_ENTERING_WORLD", false, true);
  addon.advance(31);
  expect(entry(addon, "3.2").seen, "once the reload has settled").toBeGreaterThan(1);
  expect(entry(addon, "3.2")).toMatchObject({ checked: entry(addon, "3.2").seen, problems: 0 });
  addon.eval("local m = ns.MoverFrame('minimap') m:ClearAllPoints() m:SetPoint('CENTER', UIParent, 'CENTER', 3, 3)");
  addon.slash("lock");
  expect(entry(addon, "3.2")).toMatchObject({ problems: 1, why: expect.stringMatching(/ does not stand at its saved spot$/) });
  addon.eval("local m = ns.MoverFrame('minimap') local get = m.GetPoint m.GetPoint = function(f, i) local p, r, rp = get(f, i) return p, r, rp, nil, nil end");
  setCombat(addon, true);
  expect(addon.eval("local ok, placed = ns.MoversAtSpots(), ns.MoversPlaced() return ok == nil and placed == nil"), "nothing said in a fight").toBe(true);
  setCombat(addon, false);
  expect(addon.eval("local ok = ns.MoversAtSpots() return ok"), "offsets the client hides pass").toBe(true);
});

it("Test mode notes its own steps: switched on, a fight it counted in, a reading kept", () => {
  const addon = loggedIn(CLICK_LUA + CLOCK);
  addon.eval('local r for _, row in ipairs(ns.TestMode.Rows()) do if row[1] == "check" and row[2] == "Note the checklist steps I play" then r = row end end r[4](true) r[4](false) r[4](true)');
  expect(entry(addon, "33.1209").seen, "each time it goes on").toBe(2);
  setCombat(addon, true);
  setCombat(addon, false);
  expect(entry(addon, "33.1210"), "a fight with nothing counted in it").toBeFalsy();
  addon.fire("PLAYER_REGEN_DISABLED");
  setCombat(addon, true);
  addon.eval('ns.Witness("7.2")');
  setCombat(addon, false);
  expect(entry(addon, "33.1210")).toMatchObject({ seen: 1 });
  expect(entry(addon, "33.1212"), "the fight's reading").toMatchObject({ seen: 1 });
});
