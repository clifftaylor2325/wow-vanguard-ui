// Fight core, read from the source (docs/design/MODULE-LIFECYCLE.md, 2.11). A module that declares fight = "asleep"
// does nothing in a fight: its scope holds its events, unit events, ticker jobs, gates and scope timers until the
// fight ends (Core/ModuleScope.lua). This file finds those modules and the files that belong to them, fails a
// sleeping module's file that holds fight-time work (the rule below, run by scripts/check-code-quality.mjs and the
// edit-time check), and works out a change's risk tier from what it touches (scripts/risk-tier.mjs): a change to
// sleeping modules only cannot run in a fight, so the scanner, not a judgement, calls it low. Everything here is pure.

import { SECURE_CALLS, SECURE_METHODS, bareSubscriptions, callText, codeTokens, lineIndex } from "./code-quality.mjs";

// Who the rule names a finding after.
export const SLEEPER_RULE = "asleep-fight-work";

// Modules defined in a source and the fight they declare ----------------------------------------------------------

// Each ns.Module("X", { ... }) call in a source as { name, def } (def: the call's text).
export function moduleCalls(src) {
  const calls = [...src.matchAll(/\bns\.Module(\()\s*"([A-Za-z0-9_]+)"/g)];
  return calls.map((m) => ({ name: m[2], def: callText(src, m.index + m[0].indexOf("(")) }));
}

// The names of the modules a source defines with fight = "asleep".
export function sleepingModulesIn(src) {
  return moduleCalls(src).filter((m) => /\bfight\s*=\s*"asleep"/.test(m.def)).map((m) => m.name);
}

// The modules a file belongs to: those it defines, and those it adds functions to through a top-level local bound to
// ns.GetModule("X") (Modules/MerchantBulk.lua writes `function MC.Sell...` on Merchant). A file that only reads
// another module (a GetModule with no function written on it) does not belong to it.
export function ownersIn(src) {
  const owned = new Set(moduleCalls(src).map((m) => m.name));
  for (const m of src.matchAll(/^local\s+([A-Za-z_]\w*)\s*=\s*ns\.GetModule\("([A-Za-z0-9_]+)"\)/gm)) {
    const writes = new RegExp(`^(?:function\\s+${m[1]}[.:]|${m[1]}\\.\\w+\\s*=\\s*function\\b)`, "m");
    if (writes.test(src)) owned.add(m[2]);
  }
  return [...owned];
}

// What the sources hold: { sleeping: Set of module names asleep in fights, owners: Map file -> [module names],
// callers: Map sleeping module -> [files awake in fights that call into it] }. sources: [{ file, src }], the addon's
// Lua; only files under Modules/ own modules, and files under Core/ and Modules/ can be callers.
export function fightMap(sources) {
  const sleeping = new Set();
  const owners = new Map();
  for (const { file, src } of sources.filter((s) => /^Modules\/.+\.lua$/.test(s.file))) {
    sleepingModulesIn(src).forEach((name) => sleeping.add(name));
    owners.set(file, ownersIn(src));
  }
  const map = { sleeping, owners };
  return { ...map, callers: callersOf(sources, map) };
}

// The ns tables a module file hands out (`ns.Places = PL`), through which other files call it.
const exportsIn = (src) => [...src.matchAll(/^ns\.([A-Za-z_]\w*)\s*=\s*[A-Za-z_]\w*\s*$/gm)].map((m) => m[1]);

// Whether a source reaches a module: by ns.GetModule("X"), or through a table the module's files hand out.
function reaches(src, name, exported) {
  if (src.includes(`GetModule("${name}")`)) return true;
  return exported.some((e) => new RegExp(`\\bns\\.${e}\\b`).test(src));
}

// For each sleeping module, the files of the addon awake in fights (not its own, not another sleeper's) that call
// into it: their calls run whenever they do, a fight included, since the scope holds only what the module registered.
function callersOf(sources, map) {
  const code = sources.filter((s) => /^(Core|Modules)\/.+\.lua$/.test(s.file) && !fileSleeps(map, s.file));
  const callers = new Map();
  for (const name of map.sleeping) {
    const own = sources.filter((s) => (map.owners.get(s.file) ?? []).includes(name));
    const exported = own.flatMap((s) => exportsIn(s.src));
    callers.set(name, code.filter((s) => reaches(s.src, name, exported)).map((s) => s.file).sort());
  }
  return callers;
}

// Whether a file belongs to a sleeping module and to no module awake in fights.
export function fileSleeps(map, file) {
  const owners = map.owners.get(file) ?? [];
  return owners.length > 0 && owners.every((name) => map.sleeping.has(name));
}

// The rule ---------------------------------------------------------------------------------------------------------
// A file of a sleeping module holds no fight-time work. Its scope keeps it from running in a fight, so these could
// only be a mistake: an event whose job is the fight (the scope would hold the very thing it reads), work queued for
// a fight's end (ns.AfterCombat), anything protected or secure (a call the game refuses in combat, a secure frame), or
// a timer, hook or subscription that does not go through the scope (the scope can't hold it: use scope:After,
// scope:Soon, scope:On, scope:Gate).

// The events a fight is made of. A sleeping module never sees them, so registering one is fight-time work.
export const FIGHT_EVENTS = /^(PLAYER_REGEN_DISABLED|PLAYER_(ENTER|LEAVE)_COMBAT|ENCOUNTER_(START|END)|COMBAT_LOG_EVENT\w*|UNIT_COMBAT|UNIT_THREAT_\w+|UNIT_SPELLCAST_\w+|UNIT_HEALTH\w*|UNIT_POWER\w*|UNIT_AURA|UNIT_ABSORB_AMOUNT_CHANGED|ACTIONBAR_\w+|SPELL_UPDATE_\w+|LOSS_OF_CONTROL_\w+|NAME_PLATE_\w+|PLAYER_TARGET_CHANGED|PLAYER_FOCUS_CHANGED)$/;

// What each kind of finding says; {t} is the token found.
const SAYS = {
  event: "{t} is an event of the fight: a module asleep in fights never sees it (keep the module awake, or read it after the fight in Woke)",
  after: "ns.AfterCombat in a module asleep in fights: its Woke already runs when the fight ends",
  secure: "{t}() is protected in combat: a module asleep in fights holds nothing protected (keep the module awake)",
  template: "a secure template in a module asleep in fights: a secure frame belongs to a module awake in fights",
  timer: "{t} in a module asleep in fights: use scope:After or scope:Soon, which wait for the fight's end",
  bare: "{t}() in a module asleep in fights: register it through the module's scope (scope:On, scope:OnUnit, scope:Every, scope:Gate)",
  raw: "{t} on a frame of a module asleep in fights runs in a fight, outside the scope's hold: use scope:On, scope:OnUnit or scope:Every",
};

// The frame methods that make a frame run code on the client's events or every frame, which the scope can't hold.
const RAW_EVENTS = new Set(["RegisterEvent", "RegisterUnitEvent", "RegisterAllEvents"]);
const RAW_SCRIPTS = new Set(["OnEvent", "OnUpdate"]);

// The finding a :Method( token is when it makes a frame run code the scope can't hold (H79-j-6): :RegisterEvent,
// :RegisterUnitEvent, :RegisterAllEvents, :SetScript("OnEvent" | "OnUpdate", ...) with a handler, the script's name
// read without its quotes (either kind; H84-R3-11); else null.
function rawFrameWork(tokens, i) {
  const name = tokens[i].text;
  if (at(tokens, i - 1) !== ":" || at(tokens, i + 1) !== "(") return null;
  if (RAW_EVENTS.has(name)) return { kind: "raw", text: `:${name}()` };
  const handler = tokens[i + 2]?.kind === "string" ? tokens[i + 2].text.slice(1, -1) : null;
  const script = name === "SetScript" && RAW_SCRIPTS.has(handler) && at(tokens, i + 4) !== "nil";
  return script ? { kind: "raw", text: `:SetScript("${handler}")` } : null;
}

// A finding's message.
const says = (kind, text) => SAYS[kind].replace("{t}", text);

// Text of the token at k, or undefined.
const at = (tokens, k) => tokens[k]?.text;

// The finding a token starts, as { kind, text }, or null: a fight event's name, ns.AfterCombat, a secure call, a secure
// template's name, a timer that does not go through the scope (C_Timer.After/NewTimer/NewTicker, ns.Soon, ns.Spread),
// or a frame's own event or OnUpdate handler (rawFrameWork).
function fightWorkAt(tokens, i) {
  const t = tokens[i];
  if (t.kind === "string" && FIGHT_EVENTS.test(t.text.slice(1, -1))) return { kind: "event", text: t.text.slice(1, -1) };
  if (t.kind === "string" && /Secure\w*Template/.test(t.text)) return { kind: "template", text: t.text };
  if (at(tokens, i - 1) === "." && at(tokens, i - 2) === "ns" && at(tokens, i + 1) === "(") return nsWork(t.text);
  if (t.text === "C_Timer" && at(tokens, i + 1) === ".") return { kind: "timer", text: `C_Timer.${at(tokens, i + 2)}` };
  const secure = at(tokens, i + 1) === "(" && at(tokens, i - 1) !== "function";
  if (secure && (SECURE_CALLS.has(t.text) || (SECURE_METHODS.has(t.text) && at(tokens, i - 1) === ":"))) return { kind: "secure", text: t.text };
  return rawFrameWork(tokens, i);
}

// The finding an ns.<name>( call is: ns.AfterCombat, or ns.Soon / ns.Spread (timers the scope can't hold); else null.
function nsWork(name) {
  if (name === "AfterCombat") return { kind: "after", text: name };
  return name === "Soon" || name === "Spread" ? { kind: "timer", text: `ns.${name}` } : null;
}

// The rule's problems in a file that belongs to a sleeping module: [{ rule, line, message }].
export function sleeperProblems(src) {
  const tokens = codeTokens(src);
  const line = lineIndex(src);
  const found = tokens.flatMap((t, i) => {
    const hit = fightWorkAt(tokens, i);
    return hit ? [{ rule: SLEEPER_RULE, line: line(t.start), message: says(hit.kind, hit.text) }] : [];
  });
  const bare = bareSubscriptions(src).map((b) => ({ rule: SLEEPER_RULE, line: line(b.start), message: says("bare", b.call) }));
  return found.concat(bare).sort((a, b) => a.line - b.line);
}

// The rule over every source: [{ file, line, rule, message }] for the files of sleeping modules.
export function fightCoreProblems(sources) {
  const map = fightMap(sources);
  return sources.filter((s) => fileSleeps(map, s.file)).flatMap((s) => sleeperProblems(s.src).map((p) => ({ file: s.file, ...p })));
}

// The risk tier of a change (CLAUDE.md, Risk and approval) ---------------------------------------------------------
// The scanner names three tiers. "high": the change touches a path CLAUDE.md always counts as high (the fight core
// itself, combat and secret handling, the harness's taint and secret rules, release and CI workflows, the release gate's
// inputs, CLAUDE.md; SMOKE-TEST.md only where the gate reads it: its Core path, or a step heading removed). "low": every file it touches is words (docs, Markdown), tests, translations (string entries only),
// or a file of a module asleep in fights both before
// and after the change, so nothing it changes can run in a fight. "judgement": anything else, read as before.

// Paths that are high risk whatever the change, each with the reason the tier gives.
export const HIGH_PATHS = [
  [/^\.github\/workflows\//, "a CI or release workflow"],
  [/^scripts\/(release[-\w]*|lib\/release-lanes)\.mjs$/, "the release scripts"],
  [/^Core\/(Combat|ModuleScope|Modules|Events)\.lua$/, "the fight core: what runs in a fight and what waits"],
  [/^scripts\/lib\/(wow-taint|wow-blackout|wow-aspects)\.lua$|^scripts\/lib\/lua-secret-ops\.mjs$|^tools\/lua51\//, "the harness's taint and secret rules"],
  [/^docs\/(smoke-results\.json|SMOKE-TEST\.md)$|^scripts\/tests\/frozen-surface\.json$|^\.claude\/skills\/release\//, "the release gate's inputs: what lets a version out (SMOKE-TEST.md: its Core path or a step heading removed)"],
  [/^CLAUDE\.md$/, "the rules for risk, approval and attribution"],
];

// Paths that hold no game code, each with what they are.
export const WORDS_PATHS = [
  [/^docs\/|\.md$/, "words"],
  [/^scripts\/tests\//, "tests"],
  [/^Locales\//, "translations"],
];

// A Locales/ line that is one string table entry and nothing else: L["English"] = "translation".
const STRING_ENTRY = /^\s*L\["(?:[^"\\]|\\.)*"\]\s*=\s*"(?:[^"\\]|\\.)*"\s*$/;

// Whether a Locales/ file's changed lines (added and removed, or undefined when not known) are all string table
// entries or blank: the file is Lua the TOC loads, so any other line can be any code (H79-j-2).
const onlyStrings = (changed) => Array.isArray(changed) && changed.every((l) => l.trim() === "" || STRING_ENTRY.test(l));

// The smoke test the release gate reads: its "## Core path" section (the gate's steps) and its "### <id>" step ids.
export const SMOKE_TEST = "docs/SMOKE-TEST.md";

// The lines (1-based, [first, last]) of a SMOKE-TEST.md's "## Core path" section, or null when it has none.
function coreRange(md) {
  const lines = md.split("\n");
  const first = lines.findIndex((l) => /^## Core path/.test(l));
  const next = lines.findIndex((l, n) => n > first && /^## /.test(l));
  return first < 0 ? null : [first + 1, next < 0 ? lines.length : next];
}

// Whether a change to SMOKE-TEST.md touches what the release gate reads (H84-R3-1): a changed line inside "## Core
// path", before or after, or a removed "### <id>" step heading. diff: the file's `git diff -U0`; old, now: its text.
export function smokeGateTouched(diff, old, now) {
  const [before, after] = [coreRange(old), coreRange(now)];
  // Whether `count` lines from line `at` meet a range.
  const meets = (range, at, count) => Boolean(range) && count > 0 && at <= range[1] && at + count - 1 >= range[0];
  const hunks = [...diff.matchAll(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/gm)].map((m) => m.slice(1).map((v) => Number(v ?? 1)));
  return hunks.some(([a, b, c, d]) => meets(before, a, b) || meets(after, c, d)) || /^-### \d/m.test(diff);
}

// What one changed file is for the tier: { file, kind: "high"|"words"|"sleeping"|"judgement", why }.
// map: fightMap of the change's head; sleptBefore: Set of the modules asleep before the change; changed: Map of a
// Locales/ file to its changed lines (a translation file is words only when they are all string entries), and of
// SMOKE-TEST.md to { gate } (smokeGateTouched: words when false, high when true or not known).
export function classifyFile(file, map, sleptBefore, changed = new Map()) {
  const high = HIGH_PATHS.find(([re]) => re.test(file));
  if (high && !(file === SMOKE_TEST && changed.get(file)?.gate === false)) return { file, kind: "high", why: high[1] };
  const words = WORDS_PATHS.find(([re]) => re.test(file));
  if (words?.[1] === "translations" && !onlyStrings(changed.get(file))) return { file, kind: "judgement", why: "a translation file whose change is not only L[\"...\"] = \"...\" lines: Lua that runs at load" };
  if (words) return { file, kind: "words", why: words[1] };
  if (!fileSleeps(map, file)) return { file, kind: "judgement", why: judgementWhy(file) };
  return sleepingRow(file, map, sleptBefore);
}

// classifyFile for a file of a module asleep in fights: "sleeping" only when it slept before the change too and no
// file awake in fights calls into it (such a call runs in a fight; the scope does not hold it).
function sleepingRow(file, map, sleptBefore) {
  const owners = map.owners.get(file);
  if (!owners.every((name) => sleptBefore.has(name))) {
    return { file, kind: "judgement", why: `this change puts ${owners.join(", ")} to sleep in fights, which changes what runs in one` };
  }
  const callers = [...new Set(owners.flatMap((name) => map.callers?.get(name) ?? []))];
  if (callers.length === 0) return { file, kind: "sleeping", why: `asleep in fights: ${owners.join(", ")}` };
  return { file, kind: "judgement", why: `asleep in fights, but code awake in them calls into ${owners.join(", ")} (${callers.join(", ")})` };
}

// Why a file that is neither high, words nor asleep needs reading: addon code that can run in a fight, or a file
// outside the addon (tooling, configuration) that the scanner doesn't judge.
function judgementWhy(file) {
  return /^(Core|Modules)\/.+\.lua$/.test(file) ? "addon code that can run in a fight" : "not addon code: the scanner doesn't judge it";
}

// The tier of a change from its changed files: { tier: "high"|"low"|"judgement", files: classifyFile rows }.
// changed: Map of each changed Locales/ file to its changed lines (classifyFile).
export function riskTier(files, map, sleptBefore, changed = new Map()) {
  const rows = files.map((file) => classifyFile(file, map, sleptBefore, changed));
  if (rows.some((r) => r.kind === "high")) return { tier: "high", files: rows };
  const low = rows.length > 0 && rows.every((r) => r.kind === "words" || r.kind === "sleeping");
  return { tier: low ? "low" : "judgement", files: rows };
}
