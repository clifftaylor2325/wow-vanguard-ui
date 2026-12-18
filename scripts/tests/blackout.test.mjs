// blackout: the blackout run. The addon logs in on WoW Forever, steps into an instance with a party, a target, a
// focus, a pet, auras and a quest, and a fight starts; then every value Blizzard's API docs say the client can hide
// from addon code is hidden (scripts/lib/wow-blackout.lua, from scripts/fixtures/forever-api-docs.json) while a
// storm runs: every event the addon listens for, three seconds of frames, the mouse over each of its frames, and
// the fight's end. One pass hides the calls and events of one mark of the docs (a condition the client hides values
// under: auras restricted, unit identity restricted, a chat lockdown), and a last one hides them all at once. What
// the addon gets wrong that a calm pass (nothing hidden) did not is a finding, named by file and function.
// scripts/tests/blackout-baseline.json lists the known ones and only shrinks: a new finding fails, and so does a
// fixed one still listed. VG_BLACKOUT_WRITE=1 rewrites the file from a run (a new finding is refused there too).
// The run is a worst case on purpose (see wow-blackout.lua); a finding the game can never produce is fixed by
// guarding the read anyway (ns.IsSecret, ns.PlainNumber), which costs nothing where the value is plain.

import fs from "node:fs";
import path from "node:path";
import { afterAll, expect, it } from "vitest";
import { addonSource } from "../forever-only-api.mjs";
import { BASELINE, DIGEST, NEVER_FIRED, blackoutPlan, blackoutPlanLua, judgeBaseline, passFindings, planMarks, stormPayloads } from "../lib/blackout.mjs";
import { caught } from "../lib/error-guard.mjs";
import { luaValue } from "../lib/lua-emit.mjs";
import { createdAddons, root } from "../lib/lua-harness.mjs";
import { loggedIn } from "./helpers.mjs";
import { moduleOn } from "./lifecycle-helpers.mjs";

const digest = JSON.parse(fs.readFileSync(path.join(root, DIGEST), "utf8"));
const plan = blackoutPlan(digest, addonSource(root));
const PLAN_LUA = blackoutPlanLua(plan);
const known = JSON.parse(fs.readFileSync(path.join(root, BASELINE), "utf8"));
// The pass that hides every mark at once, and the baseline's key for the same pass on a client with aura containers.
const ALL = "all";
const WITH_CONTAINERS = "all, with aura containers";
// What to do about a new line under a key of the baseline.
const ADVICE = {
  finding: "guard the read: ns.IsSecret, ns.PlainNumber, docs/PATTERNS.md",
  unmodelled: "the world lacks the call: model it in scripts/lib/wow-world.lua, the add-game-api skill, so the blackout can hide it",
  unreached: "the storm never gave the addon this one hidden: add what reaches it to the scene in this file",
};
// The units the scene holds, the ones a unit event is fired for.
const UNITS = ["player", "target", "focus", "pet", "party1", "party2"];

// A file of the addon as text, read once.
const sources = new Map();
// A file's text from the checkout.
const readSource = (file) => sources.get(file) ?? sources.set(file, fs.readFileSync(path.join(root, file), "utf8")).get(file);

// The scene's units: a party of two, a pet, a hostile target and a focus.
function sceneUnits(w) {
  w.setUnit("party1", { name: "TEST-ONLY Tank", hp: 700, maxhp: 1000, power: 30, maxpower: 100, class: "WARRIOR", isPlayer: true, role: "TANK", level: 60 });
  w.setUnit("party2", { name: "TEST-ONLY Healer", hp: 400, maxhp: 800, power: 500, maxpower: 900, class: "PRIEST", isPlayer: true, role: "HEALER", level: 60 });
  w.setUnit("pet", { name: "TEST-ONLY Pet", hp: 300, maxhp: 300, controlled: true, level: 60 });
  w.setUnit("target", { name: "TEST-ONLY Boss", hp: 6400, maxhp: 8000, power: 10, maxpower: 100, reaction: 2, level: 62 });
  w.setUnit("focus", { name: "TEST-ONLY Add", hp: 640, maxhp: 800, reaction: 2, level: 60 });
}

// The scene: inside an instance with those units, auras on three of them, a cooldown running, a watched quest, and a
// Watch list line of each part two kind (a proc, a cooldown, the curse on the target).
function scene(addon) {
  const w = addon.world;
  w.set("instance", true);
  sceneUnits(w);
  w.addAura("player", { name: "TEST-ONLY Buff", duration: 300, spellId: 1459 });
  w.addAura("target", { name: "TEST-ONLY Curse", duration: 12, isHarmful: true, dispelName: "Curse", sourceUnit: "player", applications: 2 });
  w.addAura("party1", { name: "TEST-ONLY Poison", duration: 8, isHarmful: true, dispelName: "Poison" });
  w.setAction(1, { id: 133, cooldown: { start: 0, duration: 8 } });
  w.addQuest({ questID: 9001, title: "TEST-ONLY Quest", level: 60, watched: true, objectives: [{ text: "TEST-ONLY objective 0/4", finished: false, type: "monster" }] });
  addon.eval('__wfgWorld.learn(980, { name = "TEST-ONLY Curse" }) local WL = ns.GetModule("WatchList") WL.Add(133, "proc") WL.Add(133, "cooldown") WL.Add(980, "debuff")');
  addon.advance(1);
}

// Fires every event the addon listens for, with the payload shapes the docs give each.
function fireEvents(addon) {
  const events = Object.values(addon.eval("return __wfgWorld.addonEvents()")).filter((event) => !NEVER_FIRED.has(event));
  const lines = events.flatMap((event) => stormPayloads(digest, event, UNITS).map((payload) => `__wfgWorld.stormFire(${[event, ...payload].map((v) => luaValue(v)).join(", ")})`));
  addon.eval(lines.join("\n"));
}

// The storm: the fight starts, every event fires, three seconds pass, the mouse visits every frame, the fight ends,
// and the character is copied as text (Copy character as text, which reads who and where you are).
function storm(addon) {
  addon.eval("__wfgWorld.contained(__wfgWorld.combat, true)");
  fireEvents(addon);
  addon.eval("__wfgWorld.stormAdvance(3, 0.25) __wfgWorld.stormHover() __wfgWorld.contained(__wfgWorld.combat, false) __wfgWorld.stormAdvance(1, 0.25)");
  addon.eval("ns.PlainExport.CharacterText()");
}

// Everything a pass's addon caught or let escape, as { text, stack } each. The pass's addon then leaves the error
// guard's list: the run reads these errors itself, and the baseline is their judge.
function takeErrors(addon) {
  const escaped = Object.values(addon.eval("return __wfgWorld.escaped")).map((text) => ({ text: String(text), stack: "" }));
  createdAddons.splice(createdAddons.indexOf(addon), 1);
  return [...caught(addon), ...escaped];
}

// The client the live game is: it has no AuraContainer frame, so Vanguard draws auras with its own icons (the
// 2026-12-11 bug log's errors were in that code, Core/AuraLegacy.lua).
const NO_CONTAINERS = "__wfgStub.noAuraContainer = true";

// The pass that hides what the docs let the client hide of its own frames: where they are, their size, and whether
// they show, their alpha, text and bar value (wow-taint.lua's secret geometry, wow-aspects.lua's secret aspects).
const WIDGETS = "widgets";
// Lua that holds every frame of the game's secret that way.
const WIDGETS_LUA = '__wfgWorld.secretGeometry("strict") __wfgWorld.secretAspects("strict")';

// One pass: login, the scene, the marks hidden (none for the calm pass), the storm. Returns what went wrong
// (errors), the planned calls the world lacks (missing) and the planned calls and events the addon was given hidden
// (reached).
function runPass(marks, client = NO_CONTAINERS) {
  const addon = loggedIn(client, { blackout: PLAN_LUA, savedVariables: moduleOn("WatchList") });
  scene(addon);
  addon.eval(`__wfgWorld.blackout(${luaValue(marks.filter((mark) => mark !== WIDGETS))})`);
  if (marks.includes(WIDGETS) || marks.includes(ALL)) addon.eval(WIDGETS_LUA);
  storm(addon);
  const [missing, reached] = ["blackoutMissing", "blackoutReached"].map((key) => addon.eval(`return __wfgWorld.${key}`));
  return { errors: takeErrors(addon), missing: Object.values(missing), reached: Object.keys(reached) };
}

// The calm pass's errors on each client, run once: what the storm alone shakes loose, which no pass counts.
const calm = new Map();
// The calm errors for a client.
const control = (client) => calm.get(client) ?? calm.set(client, runPass([], client).errors).get(client);

// What the run found under each key of the baseline, for VG_BLACKOUT_WRITE.
const found = {};

// The message for a list that does not match the baseline's: each new line, each line that is gone but still listed.
function mismatch(key, { fresh, fixed }) {
  const lines = [];
  if (fresh.length) lines.push(`${fresh.length} new under "${key}" (${ADVICE[key] ?? ADVICE.finding}):`, ...fresh.map((f) => `  + ${f}`));
  if (fixed.length) lines.push(`${fixed.length} under "${key}" no longer found; take them out of ${BASELINE} (VG_BLACKOUT_WRITE=1 rewrites it):`, ...fixed.map((f) => `  - ${f}`));
  return lines.join("\n");
}

// Holds what a run found under one key to the baseline's list for it.
function judge(key, list) {
  found[key] = list;
  const judged = judgeBaseline(known[key] ?? [], list);
  expect(judged.fresh.length + judged.fixed.length, mismatch(key, judged)).toBe(0);
}

// Runs one pass and judges its findings.
function judgePass(key, marks, client = NO_CONTAINERS) {
  judge(key, passFindings(runPass(marks, client).errors, control(client), readSource));
}

it.each([...planMarks(plan), WIDGETS, ALL])("with %s hidden through a fight in an instance, nothing new breaks", (mark) => {
  judgePass(mark, [mark]);
});

it("with all of it hidden on a client that has aura containers, nothing new breaks", () => {
  judgePass(WITH_CONTAINERS, [ALL], "");
});

it("the world models every call the plan hides, and the storm reaches each, but the known few", () => {
  const passes = [runPass([ALL]), runPass([ALL], "")];
  const reached = new Set(passes.flatMap((pass) => pass.reached));
  const planned = [...Object.keys(plan.functions), ...Object.keys(plan.events)].sort();
  found.unreached = planned.filter((name) => !reached.has(name) && !passes[0].missing.includes(name));
  judge("unmodelled", passes[0].missing);
  judge("unreached", found.unreached);
});

afterAll(() => {
  if (process.env.VG_BLACKOUT_WRITE !== "1") return;
  const fresh = Object.entries(found).flatMap(([key, list]) => (key in known ? judgeBaseline(known[key], list).fresh.map((line) => `${key}: ${line}`) : []));
  if (fresh.length) throw new Error(`VG_BLACKOUT_WRITE refuses ${fresh.length} new line(s); fix them:\n  ${fresh.join("\n  ")}`);
  fs.writeFileSync(path.join(root, BASELINE), `${JSON.stringify({ ...known, ...found }, null, 2)}\n`);
});
