// The game's reference against the test client's. Test mode's reference run (Core/TestModeReference.lua) keeps the
// game's own answers in the saved file: which calls, events, widget methods and scripts exist, how the read-only calls
// answer an awkward question, and what the game measures. The same run made in the test client gives the same record
// from the stand-ins. This file reads the game's record out of a saved file, lists where the two differ as plain
// lines (the list scripts/tests/reference-baseline.json keeps, which only shrinks), and works out the corrections the
// game makes to the docs' argument rules (scripts/lib/arg-rules.mjs). scripts/game-reference.mjs is the command;
// everything here is pure.

import { TAKES_NOTHING } from "./arg-rules.mjs";
import { savedGlobal } from "./test-mode.mjs";

// The game's record as the repo keeps it, and the list of known differences.
export const FIXTURE = "scripts/fixtures/game-reference.json";
export const BASELINE = "scripts/tests/reference-baseline.json";

// How far a measure may sit from the game's and still agree: a text's width by a pixel or a fiftieth of itself,
// a frame's place or size by half a pixel.
export const TOLERANCE = { text: 1, textShare: 0.02, rig: 0.5 };

// The answers that say a question could not be put, which nothing is held to.
const NOT_ASKED = new Set(["missing", "no empty slot"]);

// The reference record a saved file holds (VanguardDB.testMode.reference), or null when it has none.
export function savedReference(text) {
  const record = savedGlobal(text, "VanguardDB")?.testMode?.reference;
  return record && typeof record === "object" ? record : null;
}

// The name a record goes by: the addon version, the client build and when the run was made.
export const stamp = (record) => `${record.version} on ${record.client}, ${record.made}`;

// The words of one text of a record, as a list.
const words = (text) => (typeof text === "string" ? text.split(/\s+/).filter(Boolean) : []);

// A yes-or-no answer by name, from the two texts of a record's part: the names that have it, the names that lack it.
function verdicts(yes, no) {
  return new Map([...words(yes).map((name) => [name, true]), ...words(no).map((name) => [name, false])]);
}

// One line for each name both sides answered and answered differently. `wording` is [the name as the line shows it,
// has it, lacks it].
function disagreements(game, client, wording) {
  const [named, has, lacks] = wording;
  // The words for one side's answer.
  const side = (yes) => (yes ? has : lacks);
  return [...game].filter(([name, yes]) => client.has(name) && client.get(name) !== yes)
    .map(([name, yes]) => ({ line: `${named(name)}: ${side(yes)} the game, ${side(client.get(name))} the test client` }));
}

// The calls one side has and the other lacks.
function callLines(game, client) {
  return disagreements(verdicts(game.calls?.has, game.calls?.lacks), verdicts(client.calls?.has, client.calls?.lacks), [(name) => `call ${name}`, "in", "not in"]);
}

// The events one side calls valid and the other does not; nothing where a side could not say.
function eventLines(game, client) {
  return disagreements(verdicts(game.events?.valid, game.events?.invalid), verdicts(client.events?.valid, client.events?.invalid), [(name) => `event ${name}`, "valid in", "not valid in"]);
}

// One kind's verdict on each name a record asked every kind about, from the names the kind has.
function kindVerdicts(asked, has) {
  const held = new Set(words(has));
  return new Map(words(asked).map((name) => [name, held.has(name)]));
}

// Whether a record could make a widget kind: it has a list for it, and the list is not "none".
const made = (byKind, kind) => typeof byKind?.[kind] === "string" && byKind[kind] !== "none";

// The line for a widget kind only one side could make.
const kindLine = (kind, inGame) => ({ line: `kind ${kind}: ${inGame ? "made in the game, not in the test client" : "made in the test client, not in the game"}` });

// The lines for one widget part of a record ("methods" or "scripts"), kind by kind: a kind only one side can make,
// then each name the two answer differently ("method Frame:SetPoint", "script Frame OnShow").
function widgetLines(game, client, part, named) {
  const names = `${part.slice(0, -1)}Names`;
  return Object.keys(game[part] ?? {}).filter((kind) => kind in (client[part] ?? {})).flatMap((kind) => {
    if (made(game[part], kind) !== made(client[part], kind)) return [kindLine(kind, made(game[part], kind))];
    if (!made(game[part], kind)) return [];
    return disagreements(kindVerdicts(game[names], game[part][kind]), kindVerdicts(client[names], client[part][kind]), [(name) => named(kind, name), "in", "not in"]);
  });
}

// An answer as the list words it: an error is "an error" whatever its words, anything else is itself.
const answerClass = (answer) => (String(answer).startsWith("error:") ? "an error" : String(answer));

// Each question both sides were asked and answered differently, an error counting as one answer whatever it says.
function answerLines(game, client) {
  return Object.entries(game.answers ?? {}).filter(([label, answer]) => {
    const other = client.answers?.[label];
    return other !== undefined && !NOT_ASKED.has(answer) && !NOT_ASKED.has(other) && answerClass(answer) !== answerClass(other);
  }).map(([label, answer]) => ({ line: `answer ${label}: the game answers ${answerClass(answer)}, the test client ${answerClass(client.answers[label])}`, detail: String(answer) }));
}

// Whether two measures agree: two numbers within the allowance, or the same word.
function agree(a, b, allowance) {
  if (typeof a === "number" && typeof b === "number") return Math.abs(a - b) <= allowance;
  return a === b;
}

// A line for a measure the two sides disagree on, or nothing: the numbers go in the detail, so the line stays the
// same while the test client only moves closer.
function measureLine(line, a, b, allowance) {
  return agree(a, b, allowance) ? [] : [{ line, detail: `the game ${a}, the test client ${b}` }];
}

// The allowance for a text's width: a pixel, or a share of the game's width when that is more.
const textAllowance = (width) => Math.max(TOLERANCE.text, typeof width === "number" ? width * TOLERANCE.textShare : 0);

// The font a side says it drew a role in, as one text: its file, size and flags.
const fontOf = (side) => `${side.font} ${side.size} ${side.flags}`.toLowerCase();

// One text role's lines: nothing held when the two drew it in different fonts but that, else each width, then the
// wrapped paragraph's height and lines.
function roleLines(role, game, client) {
  if (fontOf(game) !== fontOf(client)) return [{ line: `text ${role}: drawn in another font`, detail: `the game ${fontOf(game)}, the test client ${fontOf(client)}` }];
  const widths = Object.entries(game.widths ?? {}).filter(([text]) => text in (client.widths ?? {}))
    .flatMap(([text, width]) => measureLine(`text ${role} "${text}": width`, width, client.widths[text], textAllowance(width)));
  return [...widths, ...measureLine(`text ${role}: wrapped height`, game.wrapHeight, client.wrapHeight, TOLERANCE.text), ...measureLine(`text ${role}: wrapped lines`, game.wrapLines, client.wrapLines, 0)];
}

// A part of a record's measures, or an empty one when the run could not make it (it kept the error instead).
const measuresOf = (record, part) => (record.measures?.[part] && !("error" in record.measures[part]) ? record.measures[part] : {});

// The text lines for every role both sides measured.
function textLines(game, client) {
  const [mine, theirs] = [measuresOf(game, "text"), measuresOf(client, "text")];
  return Object.keys(mine).filter((role) => role in theirs).flatMap((role) => roleLines(role, mine[role], theirs[role]));
}

// The lines for the rig of plain frames: each measure both sides took and disagree on.
function rigLines(game, client) {
  const [mine, theirs] = [measuresOf(game, "rig"), measuresOf(client, "rig")];
  return Object.keys(mine).filter((key) => key in theirs).flatMap((key) => measureLine(`rig ${key}`, mine[key], theirs[key], TOLERANCE.rig));
}

// Every difference between the game's record and the test client's, each line once, sorted: { line, detail? } each. Only
// what both were asked is compared, so a record made by an older version still holds the names it knew.
export function differences(game, client) {
  const all = [callLines, eventLines, answerLines, textLines, rigLines].flatMap((lines) => lines(game, client))
    .concat(widgetLines(game, client, "methods", (kind, name) => `method ${kind}:${name}`), widgetLines(game, client, "scripts", (kind, name) => `script ${kind} ${name}`));
  const once = all.filter((d, i) => all.findIndex((other) => other.line === d.line) === i);
  return once.sort((a, b) => (a.line < b.line ? -1 : 1));
}

// The corrections the game makes to the docs' argument rules: a call asked with nothing that answered instead of
// refusing takes nothing, so every argument of it is optional whatever the docs say. { [call]: "optional" }.
export function corrections(game) {
  const answered = Object.entries(game.answers ?? {}).filter(([label, answer]) => /^[\w.]+\(\)$/.test(label) && !NOT_ASKED.has(answer) && !String(answer).startsWith("error:"));
  return Object.fromEntries(answered.map(([label]) => [label.slice(0, -2), TAKES_NOTHING]).sort(([a], [b]) => (a < b ? -1 : 1)));
}

// The fixture the repo keeps for a game record: its stamp, the corrections it makes, and the record itself.
export const fixtureOf = (record) => ({ stamp: stamp(record), corrections: corrections(record), record });

// What a list of differences leaves of a baseline's known lines, and what it adds: { fixed, fresh }, the known lines
// no longer found and the found lines not yet known.
export function judged(known, found) {
  const lines = found.map((d) => d.line);
  return { fixed: known.filter((line) => !lines.includes(line)), fresh: found.filter((d) => !known.includes(d.line)) };
}

// One difference as a report shows it: the line, then its detail in brackets.
export const shown = (d) => (d.detail ? `${d.line} (${d.detail})` : d.line);
