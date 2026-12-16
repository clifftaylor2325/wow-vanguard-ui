// The fight core read from the source (scripts/lib/fight-core.mjs): which modules sleep in fights, which files belong
// to them, the rule that keeps fight-time work out of those files, and the risk tier a change gets from what it
// touches (scripts/risk-tier.mjs).

import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, it } from "vitest";
import { sourceFiles } from "./lib/code-quality.mjs";
import { classifyFile, fightCoreProblems, fightMap, ownersIn, riskTier, sleeperProblems, sleepingModulesIn, smokeGateTouched } from "./lib/fight-core.mjs";

// Every Lua source of the repo, as the quality scan reads it.
const repoSources = () => sourceFiles(".").filter((f) => f.endsWith(".lua")).map((file) => ({ file, src: fs.readFileSync(file, "utf8") }));

// A TEST-ONLY module file that sleeps in fights, with `body` inside its Enable.
const sleeper = (body) => `local X = ns.Module("TestX", { defaults = {}, live = true, fight = "asleep" })\nfunction X.Enable(settings, scope)\n${body}\nend\n`;

// The messages the rule gives for a sleeper with `body`.
const says = (body) => sleeperProblems(sleeper(body)).map((p) => p.message);

it("a module declares it sleeps with fight = \"asleep\" in its definition", () => {
  expect(sleepingModulesIn(sleeper(""))).toEqual(["TestX"]);
  expect(sleepingModulesIn('local Y = ns.Module("TestY", { live = true })\n-- fight = "asleep" in a comment')).toEqual([]);
});

it("a file belongs to the modules it defines and to those it writes functions on; reading another is not belonging", () => {
  expect(ownersIn('local MC = ns.GetModule("Merchant")\nlocal IS = ns.GetModule("InfoStrip")\nfunction MC.Sell() end\nIS.Money(1)')).toEqual(["Merchant"]);
  expect(ownersIn('local A = ns.GetModule("Alpha")\nA.Go = function() end')).toEqual(["Alpha"]);
  expect(ownersIn(sleeper(""))).toEqual(["TestX"]);
});

it("the repo: Merchant's second file belongs to it, and every file of a sleeping module passes the rule", () => {
  const map = fightMap(repoSources());
  expect(map.owners.get("Modules/MerchantBulk.lua")).toEqual(["Merchant"]);
  expect(map.sleeping.has("Merchant")).toBe(true);
  expect(fightCoreProblems(repoSources())).toEqual([]);
});

it("the rule passes what goes through a sleeping module's scope", () => {
  expect(says('scope:On("MERCHANT_SHOW", f)\nscope:After("k", 1, f)\nscope:Soon("k", f)\nscope:Gate("g", f, function(gate) hooksecurefunc("X", gate) end)')).toEqual([]);
});

it("the rule fails an event of the fight, work queued for its end, and anything protected or secure", () => {
  expect(says('scope:On("PLAYER_REGEN_DISABLED", f)')[0]).toMatch(/PLAYER_REGEN_DISABLED is an event of the fight/);
  expect(says('scope:OnUnit("UNIT_AURA", f, "player")')[0]).toMatch(/UNIT_AURA is an event of the fight/);
  expect(says("ns.AfterCombat(f)")[0]).toMatch(/ns\.AfterCombat/);
  expect(says('b:SetAttribute("type", "spell")')[0]).toMatch(/SetAttribute\(\) is protected/);
  expect(says('f:WrapScript(b, "OnClick", "")')[0]).toMatch(/WrapScript\(\) is protected/);
  expect(says('CreateFrame("Button", nil, UIParent, "SecureActionButtonTemplate")')[0]).toMatch(/secure template/);
});

it("the rule fails a timer, hook or subscription the scope can't hold", () => {
  expect(says("C_Timer.After(1, f)")[0]).toMatch(/C_Timer\.After .*scope:After or scope:Soon/);
  expect(says('ns.Soon("k", f)')[0]).toMatch(/ns\.Soon/);
  expect(says('ns.Spread("k", f)')[0]).toMatch(/ns\.Spread/);
  expect(says('ns.On("BAG_UPDATE", f)')[0]).toMatch(/ns\.On\(\) .*through the module's scope/);
  expect(says('hooksecurefunc("X", f)')[0]).toMatch(/hooksecurefunc\(\)/);
});

it("H79-j-6 the rule fails a frame's own event or OnUpdate handler, which runs in a fight outside the scope's hold", () => {
  expect(says('local w = CreateFrame("Frame")\nw:RegisterEvent("BAG_UPDATE")')[0]).toMatch(/:RegisterEvent\(\) on a frame .*scope:On/);
  expect(says('w:RegisterUnitEvent("UNIT_MAXHEALTH", "player")')[0]).toMatch(/:RegisterUnitEvent\(\)/);
  expect(says("w:RegisterAllEvents()")[0]).toMatch(/:RegisterAllEvents\(\)/);
  expect(says('w:SetScript("OnEvent", f)')[0]).toMatch(/:SetScript\("OnEvent"\)/);
  expect(says('w:SetScript("OnUpdate", f)')[0]).toMatch(/:SetScript\("OnUpdate"\)/);
  expect(says('w:SetScript("OnUpdate", nil)\nw:SetScript("OnClick", f)\nw:UnregisterEvent("BAG_UPDATE")'), "clearing, a click, unregistering").toEqual([]);
});

it("H84-R3-11 the rule fails a frame's OnUpdate or OnEvent handler set with a single-quoted script name", () => {
  expect(says("w:SetScript('OnUpdate', tick)")[0]).toMatch(/:SetScript\("OnUpdate"\)/);
  expect(says("w:SetScript('OnEvent', f)")[0]).toMatch(/:SetScript\("OnEvent"\)/);
  expect(says("w:SetScript('OnUpdate', nil)"), "clearing").toEqual([]);
});

it("the rule names the line, in order", () => {
  expect(sleeperProblems(sleeper('ns.AfterCombat(f)\nscope:On("ENCOUNTER_START", f)')).map((p) => p.line)).toEqual([3, 4]);
});

// A map of TEST-ONLY files: Sleepy.lua and SleepyMore.lua belong to Sleepy (asleep), Busy.lua to Busy (awake).
const map = {
  sleeping: new Set(["Sleepy"]),
  owners: new Map([["Modules/Sleepy.lua", ["Sleepy"]], ["Modules/SleepyMore.lua", ["Sleepy"]], ["Modules/Busy.lua", ["Busy"]], ["Modules/Both.lua", ["Sleepy", "Busy"]]]),
};
const before = new Set(["Sleepy"]);

it("risk tier low: words, tests, translations and files of modules asleep before and after", () => {
  const strings = new Map([["Locales/deDE.lua", ['L["Hello"] = "Hallo"', 'L["Say \\"hi\\""] = "Sag \\"hallo\\""', ""]]]);
  const result = riskTier(["docs/features/town.md", "scripts/tests/places.test.mjs", "Locales/deDE.lua", "Modules/Sleepy.lua", "Modules/SleepyMore.lua"], map, before, strings);
  expect(result.tier).toBe("low");
  expect(result.files.map((r) => r.why)).toEqual(["words", "tests", "translations", "asleep in fights: Sleepy", "asleep in fights: Sleepy"]);
});

it("risk tier judgement: a module awake in fights, a file shared with one, tooling, or a module put to sleep by this change", () => {
  expect(riskTier(["Modules/Busy.lua"], map, before).tier).toBe("judgement");
  expect(riskTier(["Modules/Both.lua"], map, before).tier).toBe("judgement");
  expect(riskTier(["scripts/wander.mjs"], map, before).tier).toBe("judgement");
  expect(classifyFile("Modules/Sleepy.lua", map, new Set()).why).toMatch(/this change puts Sleepy to sleep/);
  expect(riskTier([], map, before).tier, "nothing changed is not low by construction").toBe("judgement");
});

it("risk tier judgement: a sleeping module that code awake in fights calls into, the callers named", () => {
  const called = { ...map, callers: new Map([["Sleepy", ["Modules/Busy.lua", "Core/Slash.lua"]]]) };
  expect(riskTier(["Modules/Sleepy.lua"], called, before).tier).toBe("judgement");
  expect(classifyFile("Modules/SleepyMore.lua", called, before).why).toBe("asleep in fights, but code awake in them calls into Sleepy (Modules/Busy.lua, Core/Slash.lua)");
});

it("the callers: by ns.GetModule or a table the module hands out, not its own files nor another sleeper's", () => {
  const sources = [
    { file: "Modules/Nap.lua", src: 'local N = ns.Module("Nap", { live = true, fight = "asleep" })\nns.Nap = N\n' },
    { file: "Modules/Doze.lua", src: 'local D = ns.Module("Doze", { live = true, fight = "asleep" })\nlocal x = ns.Nap.Go\n' },
    { file: "Modules/Busy.lua", src: 'local B = ns.Module("Busy", { live = true })\nlocal n = ns.Nap\n' },
    { file: "Core/Slash.lua", src: 'ns.GetModule("Doze").Go()\n' },
    { file: "Core/Other.lua", src: "-- ns.Napkin is another table\nlocal y = ns.Napkin\n" },
  ];
  expect(Object.fromEntries(fightMap(sources).callers)).toEqual({ Nap: ["Modules/Busy.lua"], Doze: ["Core/Slash.lua"] });
});

it("risk tier high: the fight core, combat, the harness's taint and secret rules, release scripts and workflows", () => {
  for (const file of ["docs/smoke-results.json", "docs/SMOKE-TEST.md", "CLAUDE.md", ".claude/skills/release/SKILL.md", "scripts/tests/frozen-surface.json", "Core/Combat.lua", "Core/ModuleScope.lua", "Core/Modules.lua", "Core/Events.lua", "scripts/lib/wow-taint.lua", "scripts/lib/lua-secret-ops.mjs", "tools/lua51/shim.c", "scripts/release-local.mjs", "scripts/lib/release-lanes.mjs", ".github/workflows/verify.yml"]) {
    expect(riskTier(["Modules/Sleepy.lua", file], map, before).tier, file).toBe("high");
  }
});

it("H79-j-2 a translation file is low only when every changed line is a string entry: other Lua there runs at load", () => {
  // The tier of a change to deDE.lua whose changed lines are `lines`.
  const tier = (lines) => riskTier(["Locales/deDE.lua"], map, before, new Map([["Locales/deDE.lua", lines]])).tier;
  expect(tier(['L["Hello"] = "Hallo"'])).toBe("low");
  expect(tier(['L["Hello"] = "Hallo" .. os.date()']), "a string joined to a call").toBe("judgement");
  expect(tier(['L["Hello"] = "Hallo"', "ns.PlainNumber = tonumber"]), "code beside the strings").toBe("judgement");
  expect(tier(["if not L then return end"]), "a removed or changed guard").toBe("judgement");
  expect(riskTier(["Locales/deDE.lua"], map, before).tier, "lines not known").toBe("judgement");
  expect(classifyFile("Locales/deDE.lua", map, before).why).toMatch(/not only L\["\.\.\."\] = "\.\.\." lines/);
});

it("H79-j-3 risk-tier fails naming the base when it cannot read it, instead of tiering the untracked files alone", () => {
  const run = spawnSync("node", ["scripts/risk-tier.mjs", "--base", "no-such-ref-h79"], { encoding: "utf8" });
  expect(run.status).toBe(1);
  expect(run.stderr).toMatch(/cannot read the base no-such-ref-h79/);
  expect(run.stdout).toBe("");
});

// A TEST-ONLY scratch clone of the repo whose last commit holds this working tree's tier scripts, and a git there.
function scratchClone() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vg-tier-"));
  // git in the clone, as a TEST-ONLY committer.
  const git = (...args) => execFileSync("git", ["-c", "user.name=test", "-c", "user.email=test@example.invalid", ...args], { cwd: dir });
  execFileSync("git", ["clone", "-q", "--shared", path.resolve("."), dir]);
  fs.symlinkSync(path.resolve("node_modules"), path.join(dir, "node_modules"));
  const scripts = ["scripts/risk-tier.mjs", ...fs.readdirSync("scripts/lib").filter((f) => f.endsWith(".mjs")).map((f) => `scripts/lib/${f}`)];
  scripts.forEach((file) => fs.copyFileSync(file, path.join(dir, file)));
  git("add", "-A");
  git("commit", "-q", "--allow-empty", "-m", "TEST-ONLY tier scripts");
  return { dir, git };
}

// What scripts/risk-tier.mjs prints for a change `change(dir, git)` makes in a scratch clone, against its last commit.
function tierOfChange(change) {
  const { dir, git } = scratchClone();
  try {
    change(dir, git);
    return spawnSync("node", ["scripts/risk-tier.mjs", "--base", "HEAD"], { cwd: dir, encoding: "utf8" }).stdout;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

it("H84-R3-2 risk-tier names a move's old path too: moving an always-high file to a words path is high", () => {
  expect(tierOfChange((dir, git) => git("mv", ".github/workflows/verify.yml", "docs/verify-old.md"))).toMatch(/High.*\n.*\.github\/workflows\/verify\.yml: high/s);
});

it("H84-R3-1 SMOKE-TEST.md is high only when its Core path changes or a step heading goes: an added step is words", () => {
  const old = "# Smoke\n\n## Core path (the 1.0 gate)\n\n- `1.1` Link\n\n## 1. Install\n\n### 1.1 Link the addon\n\nDo: link.\n";
  const added = "@@ -11,0 +12,3 @@\n+\n+### 1.2 Probe\n+Do: open the bag.\n";
  expect(smokeGateTouched(added, old, `${old}\n### 1.2 Probe\nDo: open the bag.\n`), "a new step").toBe(false);
  expect(smokeGateTouched("@@ -11 +11 @@\n-Do: link.\n+Do: link it.\n", old, old), "a step's words").toBe(false);
  expect(smokeGateTouched("@@ -5,0 +6 @@\n+- `1.2` Probe\n", old, old), "a line added to the Core path").toBe(true);
  expect(smokeGateTouched("@@ -5 +4,0 @@\n-- `1.1` Link\n", old, old), "a line taken from the Core path").toBe(true);
  expect(smokeGateTouched("@@ -9 +9 @@\n-### 1.1 Link the addon\n+Link the addon\n", old, old), "a step heading removed").toBe(true);
  // The tier of a change to SMOKE-TEST.md whose gate answer is `gate` (undefined: not known).
  const tier = (gate) => riskTier(["docs/SMOKE-TEST.md"], map, before, new Map([["docs/SMOKE-TEST.md", { gate }]])).tier;
  expect([tier(false), tier(true), tier(undefined)]).toEqual(["low", "high", "high"]);
  const appended = tierOfChange((dir) => fs.appendFileSync(path.join(dir, "docs/SMOKE-TEST.md"), "\n### 99.1a Probe step\n\nDo: open the bag. Expect: the border is brass.\n"));
  expect(appended).toMatch(/Low by construction/);
});
