// Test mode's results (Core/TestMode.lua) read outside the game: from the saved file the game writes at logout
// (WTF/Account/<account>/SavedVariables/Vanguard.lua, table VanguardDB.testMode) or from the block Copy my results
// gives, and graded into docs/smoke-results.json entries. The grades never round up: a step only seen in play is
// partial; it passes only when its check is its whole Expect, came out right and a session with it caught no error;
// a check that came out wrong fails. The checks here are pure; scripts/test-mode-results.mjs is the command.

// The first line of a Copy my results block.
export const HEAD = "### Vanguard test mode v1 ###";

// The core-path steps (docs/SMOKE-TEST.md, Core path) Test mode can't witness, each with why: a person has to look,
// press something Vanguard can't watch, or play a part Vanguard doesn't run. Every other core step has a witness in
// Core/TestModeSteps.lua; scripts/tests/testmode.test.mjs holds the two lists to the core path. Steps once here that
// a witness now covers in part (1.3, 1.5a, 3.2, 3.5, 3.7, 4.8, 8.5, 9.2a, 18.1, 33.1084) still need a person for the
// rest of their Expect: a partial grade never passes them.
const LOOKS = "how it looks is the step";
const GAME = "the game's own windows and buttons, which Vanguard doesn't run";
const CHOICE = "a setting or a choice the player makes, judged by eye";
const KEYS = "key bindings and bar pages, judged by pressing them";
export const NEEDS_A_PERSON = {
  "2.1f": LOOKS, "2.1h": LOOKS, "2.1d": "Escape closing panels, a key the game handles",
  "2.2a": LOOKS, "2.3": LOOKS,
  "3.4": GAME,
  "4.7": "lost settings, which take a broken saved file",
  "12.2": GAME, "13.2": "every button pressed by hand",
  "7.1": LOOKS, "7.2i": LOOKS, "7.2o": CHOICE, "7.2p": CHOICE, "7.2q": LOOKS,
  "7.3b": LOOKS, "7.5": LOOKS, "7.4": LOOKS, "33.390": LOOKS, "33.390a": LOOKS, "33.344": LOOKS,
  "33.387": "a quest item button pressed in a fight",
  "10.3": KEYS, "33.346": LOOKS, "10.4": KEYS, "10.1": KEYS, "10.2": KEYS, "10.1h": KEYS,
  "15.6c": LOOKS, "15.6e": LOOKS, "15.6d": LOOKS, "33.386": GAME,
  "9.4a": "typing a price", "9.4b": "the game's scan timer and the mailbox",
  "14.14.2": GAME, "14.1": CHOICE, "14.4.2": GAME, "14.8.3": GAME, "14.14.3": GAME, "14.14.7": GAME, "14.10": GAME,
  "6.4": LOOKS, "18.4b": "another addon installed beside Vanguard",
  "28.1b": LOOKS,
};

// Lua saved variables --------------------------------------------------------------------------------------------

// Reading Lua as the game writes saved variables: tables, strings, numbers, booleans and nil, with "-- [1]" comments
// after array items. Each reader takes the state { text, i } and moves i past what it read.

// Skips white space and comments.
function skip(s) {
  for (;;) {
    while (s.i < s.text.length && /\s/.test(s.text[s.i])) s.i++;
    if (!s.text.startsWith("--", s.i)) return;
    while (s.i < s.text.length && s.text[s.i] !== "\n") s.i++;
  }
}

// The escapes the game writes in a string, by the letter after the backslash.
const ESCAPES = { n: "\n", t: "\t", r: "\r" };

// Reads a quoted string.
function readString(s) {
  const quote = s.text[s.i++];
  let out = "";
  while (s.text[s.i] !== quote) {
    if (s.i >= s.text.length) throw new Error("a string runs to the end of the file");
    if (s.text[s.i] === "\\") s.i++, out += ESCAPES[s.text[s.i]] ?? s.text[s.i];
    else out += s.text[s.i];
    s.i++;
  }
  s.i++;
  return out;
}

// The Lua words that are not numbers.
const WORDS = { true: true, false: false, nil: null };

// Reads a number, true, false or nil.
function readWord(s) {
  const m = /^(true|false|nil|-?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)/.exec(s.text.slice(s.i, s.i + 40));
  if (!m) throw new Error(`a value the reader does not know at character ${s.i}`);
  s.i += m[1].length;
  return m[1] in WORDS ? WORDS[m[1]] : Number(m[1]);
}

// Reads a value.
function readValue(s) {
  skip(s);
  if (s.text[s.i] === "{") return readTable(s);
  if (s.text[s.i] === '"' || s.text[s.i] === "'") return readString(s);
  return readWord(s);
}

// Reads a field's key and its "=": [value] or a bare name; null for an array item.
function readKey(s) {
  if (s.text[s.i] === "[") {
    s.i++;
    const k = readValue(s);
    s.i = s.text.indexOf("=", s.i) + 1;
    return k;
  }
  const m = /^([A-Za-z_]\w*)\s*=(?!=)/.exec(s.text.slice(s.i, s.i + 200));
  if (m) s.i += m[0].length;
  return m ? m[1] : null;
}

// An object whose keys are 1..n as an array, else the object.
function arrayOrObject(out) {
  const keys = Object.keys(out);
  return keys.length > 0 && keys.every((k, j) => k === String(j + 1)) ? keys.map((k) => out[k]) : out;
}

// Reads one field into out (an array item takes the next number, out.n counting them) and the comma after it.
function readField(s, out) {
  const k = readKey(s);
  out.fields[k ?? ++out.n] = readValue(s);
  skip(s);
  if (s.text[s.i] === "," || s.text[s.i] === ";") s.i++;
}

// Reads a table.
function readTable(s) {
  s.i++;
  const out = { fields: {}, n: 0 };
  for (skip(s); s.text[s.i] !== "}"; skip(s)) readField(s, out);
  s.i++;
  return arrayOrObject(out.fields);
}

// The value a saved file assigns to a global (`VanguardDB = { ... }`), or undefined.
export function savedGlobal(text, name) {
  const m = new RegExp(`^${name}\\s*=`, "m").exec(text);
  if (!m) return undefined;
  return readValue({ text, i: m.index + m[0].length });
}

// The Copy my results block -------------------------------------------------------------------------------------

// One "name=value" field's value as the block writes it: numbers as numbers, yes and no as booleans, a date's T as a space.
function fieldValue(v) {
  if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v);
  if (v === "yes" || v === "no") return v === "yes";
  return v.replace(/^(\d{4}-\d{2}-\d{2})T/, "$1 ");
}

// The fields of a line's tail "seen=1  checked=0  why=words here", why taking the rest of the line.
function fields(tail) {
  const out = {};
  const why = tail.indexOf("why=");
  const rest = why >= 0 ? tail.slice(0, why) : tail;
  for (const part of rest.split(/\s{2,}/).filter(Boolean)) {
    const eq = part.indexOf("=");
    if (eq > 0) out[part.slice(0, eq)] = fieldValue(part.slice(eq + 1));
  }
  if (why >= 0) out.why = tail.slice(why + 4);
  return out;
}

// A Copy my results block as the saved record of its one build: { [version] = { client, steps, readings, selftest,
// notSeen (the watched steps it had not seen), session ({ steps, caught }) } }.
export function parseBlock(text) {
  const lines = text.replace(/\r/g, "").split("\n").map((l) => l.replace(/\|\|/g, "|").trimEnd());
  const head = lines.findIndex((l) => l.trim() === HEAD);
  if (head < 0) throw new Error(`not a Test mode block: it starts with "${HEAD}"`);
  const build = /^Build (\S+) · (.*)$/.exec(lines[head + 1] ?? "");
  if (!build) throw new Error("the block has no Build line");
  const record = { client: build[2], steps: {}, readings: {}, selftest: null, notSeen: [], session: null };
  for (const line of lines.slice(head + 2)) addBlockLine(record, line);
  return { [build[1]]: record };
}

// One line of a block into its record: a step, the steps not seen, the session, a reading, the self-test or one of
// its problems; others are skipped.
function addBlockLine(record, line) {
  let m;
  if ((m = /^(\d+(?:\.\d+)+[a-z]?) {2}(.*)$/.exec(line))) record.steps[m[1]] = fields(m[2]);
  else if ((m = /^notseen {2}(.*)$/.exec(line))) record.notSeen = m[1].split(/\s+/).filter(Boolean);
  else if ((m = /^session {2}(.*)$/.exec(line))) record.session = fields(m[1]);
  else if ((m = /^reading (\w+) {2}(.*)$/.exec(line))) (record.readings[m[1]] ??= []).push(fields(m[2]));
  else if ((m = /^selftest {2}(.*)$/.exec(line))) record.selftest = { ...fields(m[1]), lines: record.selftest?.lines ?? [] };
  else if ((m = /^selftest-problem {2}(.*)$/.exec(line))) (record.selftest ??= { lines: [] }).lines.push(m[1]);
}

// Builds from either source: a block when the text has its head line, else a saved file's VanguardDB.testMode.builds.
export function readBuilds(text) {
  if (text.includes(HEAD)) return { source: "block", builds: parseBlock(text) };
  const db = savedGlobal(text, "VanguardDB");
  const builds = db && db.testMode && db.testMode.builds;
  if (!builds || typeof builds !== "object") throw new Error("no Test mode results in this file (VanguardDB.testMode.builds)");
  return { source: "saved", builds };
}

// Grading --------------------------------------------------------------------------------------------------------

// A count as words: "1 time", "3 times".
const times = (n) => `${n} time${n === 1 ? "" : "s"}`;

// What a step's entry says it saw, for every note: how often, checked, hidden and in a fight, and in which sessions.
function seenWords(e) {
  const parts = [`seen ${times(e.seen ?? 0)}`];
  if (e.checked) parts.push(`checked ${times(e.checked)}`);
  if (e.hidden) parts.push(`the game hid the value ${times(e.hidden)}`);
  if (e.fights) parts.push(`${e.fights} in a fight`);
  const sessions = e.sessions ?? 0;
  parts.push(sessions > 0 ? `in ${sessions} session(s), ${e.clean ?? 0} with no error caught` : "in a session not yet closed (no logout or reload since)");
  return parts.join(", ");
}

// One step's ledger entry for a build: { step, build, date, result, note }.
export function gradeStep(id, e, build, client, date) {
  const where = `Test mode, played on ${client || "an unnamed client"}`;
  const firstLast = e.first ? ` First ${e.first}, last ${e.last ?? e.first}.` : "";
  if ((e.problems ?? 0) > 0) {
    return { step: id, build, date, result: "fail", note: `${where}: a check came out wrong ${times(e.problems)} (${e.why ?? "no words"}); ${seenWords(e)}.${firstLast}` };
  }
  const passes = e.whole === true && (e.checked ?? 0) > 0 && (e.clean ?? 0) > 0;
  const tail = passes ? "its check is the whole step." : "seen in play, not the whole step.";
  return { step: id, build, date, result: passes ? "pass" : "partial", note: `${where}: ${seenWords(e)}; ${tail}${firstLast}` };
}

// Every step a build saw, graded, in step order; only steps the checklist has.
export function gradeBuild(build, record, date, steps) {
  const ids = Object.keys(record.steps ?? {}).filter((id) => steps.has(id));
  ids.sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
  return ids.map((id) => gradeStep(id, record.steps[id], build, record.client, date));
}

// Whether a ledger note is a person's: it doesn't start "Test mode", or words were added after Test mode's own ending.
const byHand = (note) => !String(note).startsWith("Test mode") || /last [\d-]+ [\d:]+\. \S/.test(String(note));

// The ledger with these entries in: one for a step and build replaces an earlier Test mode one, and never one recorded
// or annotated by hand, which wins. Returns { ledger, added, kept }.
export function mergeLedger(ledger, entries) {
  const out = [...ledger];
  let added = 0, kept = 0;
  for (const e of entries) {
    const at = out.findIndex((x) => x.step === e.step && x.build === e.build);
    if (at >= 0 && byHand(out[at].note)) { kept++; continue; }
    if (at >= 0) out[at] = e; else out.push(e);
    added++;
  }
  return { ledger: out, added, kept };
}

// Why a self-test stopped early, by the word the game keeps (Core/TestModeSelfTest.lua, TM.STOPPED).
const STOPPED = { fight: "a fight started", closed: "the window was closed" };

// A saved list as an array: the game writes an empty list as "{}", which the reader cannot tell from an empty map.
const listOf = (value) => (Array.isArray(value) ? value : Object.values(value ?? {}));

// The readings and the self-test of a build as plain lines for a person to read (they don't go in the ledger).
export function summaryLines(build, record) {
  const lines = [`Build ${build} (${record.client ?? "?"})`];
  for (const [kind, list] of Object.entries(record.readings ?? {})) {
    for (const r of listOf(list)) lines.push(`  ${kind}: ${Object.entries(r).map(([k, v]) => `${k} ${v}`).join(", ")}`);
  }
  const t = record.selftest;
  const stopped = t?.stopped ? `, stopped: ${STOPPED[t.stopped] ?? t.stopped}` : "";
  if (t) lines.push(`  self-test ${t.at ?? "?"}: ${t.views ?? "?"} views, ${t.problems ?? 0} problem(s)${stopped}`, ...listOf(t.lines).map((l) => `    ${l}`));
  if (record.session) lines.push(`  copied in a session that saw ${record.session.steps ?? "?"} step(s) and caught ${record.session.caught ?? "?"} error(s)`);
  if (listOf(record.notSeen).length) lines.push(`  not seen yet: ${listOf(record.notSeen).join(" ")}`);
  return lines;
}

// The ids of the steps Test mode watches, read from Core/TestModeSteps.lua's text ({ "7.2", FIGHTS, ... }).
export function watchedSteps(lua) {
  return new Set([...lua.matchAll(/^\s*\{ "(\d+(?:\.\d+)+[a-z]?)", [A-Z]+,/gm)].map((m) => m[1]));
}

// The core path's state for one build, as lines for a person: how many of its steps Test mode graded pass, partial or
// fail, how many it watches but has not seen, and how many need a person; then the ids still to play.
export function coreLines(core, entries, watched) {
  const graded = new Map(entries.map((e) => [e.step, e.result]));
  const count = { pass: 0, partial: 0, fail: 0, unseen: [], person: 0 };
  for (const id of core) {
    if (graded.has(id)) count[graded.get(id)]++;
    else if (NEEDS_A_PERSON[id] || !watched.has(id)) count.person++;
    else count.unseen.push(id);
  }
  const graded3 = `${count.pass} pass, ${count.partial} partial, ${count.fail} fail`;
  const head = `  core path (${core.length} steps): ${graded3}, ${count.unseen.length} watched but not seen yet, ${count.person} need a person`;
  return count.unseen.length ? [head, `  core steps to play: ${count.unseen.join(" ")}`] : [head];
}
