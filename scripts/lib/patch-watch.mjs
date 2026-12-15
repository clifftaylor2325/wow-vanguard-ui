// Patch watch: what a new copy of Blizzard's API docs for the WoW Forever client changes for Vanguard. The digest in
// scripts/fixtures/forever-api-docs.json is the last copy read; scripts/patch-watch.mjs reads the docs again (the
// scheduled workflow .github/workflows/patch-watch.yml does, daily) and this file compares the two, kept to the calls
// and events the addon's own Lua uses: one that went away, a value newly marked as hidden, a new restriction, a
// changed signature, a structure it hands the addon that changed, or one the docs did not list before that arrives
// with a mark. Each finding names where the addon uses it. Everything here is pure.

import { hidesItself, hidesValues, mentionedEvents, mentionedNames, parseItems } from "./api-docs.mjs";

// The most places a finding names; the rest are counted.
const USES_SHOWN = 3;

// Where the addon uses each name ----------------------------------------------------------------------------------

// Adds a place to a name's list in a Map of name -> ["Core/X.lua:12", ...].
function addUse(uses, name, place) {
  if (!uses.has(name)) uses.set(name, []);
  uses.get(name).push(place);
}

// Where each function name and each event name is written in the addon's Lua (files: [{ file, text }]):
// { functions, events }, each a Map of name -> ["Core/X.lua:12", ...] in file and line order.
export function usesOf(files) {
  const [functions, events] = [new Map(), new Map()];
  for (const { file, text } of files) {
    text.split("\n").forEach((line, i) => {
      for (const name of mentionedNames(line)) addUse(functions, name, `${file}:${i + 1}`);
      for (const name of mentionedEvents(line)) addUse(events, name, `${file}:${i + 1}`);
    });
  }
  return { functions, events };
}

// What changed in one entry ----------------------------------------------------------------------------------------

// Text from the docs made safe for the report, which a workflow posts as an issue: the docs are someone else's words,
// so nothing in them may close a code span, mention a user, open a tag or make a link.
export const plain = (text) => String(text).replace(/[`@<]/g, "").replace(/\]\(/g, "] (");

// The marks that hide values on a digest entry: its own, and each item's own as "returnName:Mark".
function hideMarks(entry, key) {
  const items = parseItems(entry[key]).filter(hidesItself);
  return [...entry.marks.filter(hidesValues), ...items.flatMap((item) => item.marks.map((mark) => `${item.name}:${mark}`))];
}

// The members of `now` that `was` lacks.
const fresh = (was, now) => now.filter((mark) => !was.includes(mark));

// The marks on an entry that restrict it without hiding values (HasRestrictions, SecretArguments=...).
const otherMarks = (entry) => entry.marks.filter((mark) => !hidesValues(mark));

// The signature lines of an entry as one text, for a function (args and returns) or an event (payload).
const signature = (entry) => ("payload" in entry ? `(${entry.payload})` : `(${entry.args}) -> ${entry.returns}`);

// What changed between two copies of one entry, as notes: { kind: "hidden" | "restricted" | "changed", text } each.
// `key` is "returns" for a function and "payload" for an event.
function entryNotes(was, now, key) {
  const notes = [];
  const hidden = fresh(hideMarks(was, key), hideMarks(now, key));
  const restricted = fresh(otherMarks(was), otherMarks(now));
  if (hidden.length) notes.push({ kind: "hidden", text: `newly marked ${plain(hidden.join(", "))}` });
  if (restricted.length) notes.push({ kind: "restricted", text: `new mark ${plain(restricted.join(", "))}` });
  if (signature(was) !== signature(now)) notes.push({ kind: "changed", text: `was \`${plain(signature(was))}\`, now \`${plain(signature(now))}\`` });
  return notes;
}

// The notes for an entry the last copy did not list (a call the addon looks for before it uses it, now documented):
// only its marks are news, since a call that is merely new changes nothing for the addon.
function arrivalNotes(now, key) {
  const [hidden, restricted] = [hideMarks(now, key), otherMarks(now)];
  const notes = [];
  if (hidden.length) notes.push({ kind: "hidden", text: `new in the docs, marked ${plain(hidden.join(", "))}` });
  if (restricted.length) notes.push({ kind: "restricted", text: `new in the docs, with ${plain(restricted.join(", "))}` });
  return notes;
}

// Structures ---------------------------------------------------------------------------------------------------------

// The structure names an entry's items reach in a digest, through their fields too: a Set.
function reached(digest, line) {
  const found = new Set();
  const queue = parseItems(line);
  for (let item = queue.pop(); item; item = queue.pop()) {
    for (const name of [item.type, item.inner]) {
      if (!name || found.has(name) || !(name in digest.structures)) continue;
      found.add(name);
      queue.push(...parseItems(digest.structures[name]));
    }
  }
  return found;
}

// The structures whose fields differ between two digests, or that the new one lacks: a Set of names.
function changedStructures(was, now) {
  return new Set(Object.keys(was.structures).filter((name) => was.structures[name] !== now.structures[name]));
}

// The note for the changed structures an entry hands the addon, null when it reaches none of them.
function structureNote(now, line, changed) {
  const names = [...reached(now, line)].filter((name) => changed.has(name)).sort();
  return names.length ? { kind: "changed", text: `its structure ${plain(names.join(", "))} changed` } : null;
}

// Findings ---------------------------------------------------------------------------------------------------------

// A list's own entry for a name (a name such as "constructor" is no entry).
const own = (list, name) => (Object.hasOwn(list, name) ? list[name] : undefined);

// The notes for one name between two copies: gone, arrived with a mark, or what changed in it and under it.
function notesFor(ctx, was, now) {
  if (!was) return now ? arrivalNotes(now, ctx.key) : [];
  if (!now) return [{ kind: "gone", text: "no longer in the docs" }];
  const extra = structureNote(ctx.now, now[ctx.key], ctx.changed);
  return [...entryNotes(was, now, ctx.key), ...(extra ? [extra] : [])];
}

// One used name of one list, compared: null when nothing about it changed, else { type, name, notes, uses }.
function findingFor(ctx, name, places) {
  const notes = notesFor(ctx, own(ctx.was[ctx.list], name), own(ctx.now[ctx.list], name));
  return notes.length ? { type: ctx.type, name, notes, uses: places } : null;
}

// The findings of one list ("functions" or "events") for the names the addon uses, sorted by name.
function listFindings(ctx, uses) {
  const names = [...uses.keys()].sort();
  return names.map((name) => findingFor(ctx, name, uses.get(name))).filter(Boolean);
}

// What a new digest changes for the addon: every call and event it uses that went away, gained a mark or changed.
// `uses` is usesOf's answer. Returns [{ type: "function" | "event", name, notes: [{ kind, text }], uses }].
export function patchFindings(was, now, uses) {
  const changed = changedStructures(was, now);
  const functions = listFindings({ was, now, changed, list: "functions", key: "returns", type: "function" }, uses.functions);
  const events = listFindings({ was, now, changed, list: "events", key: "payload", type: "event" }, uses.events);
  return [...functions, ...events];
}

// How many entries of each list differ between two digests at all, used by the addon or not: "12 functions, 3 events,
// 4 structures".
export function changeCounts(was, now) {
  // How many names of one list were added, removed or changed.
  const count = (list) => new Set([...Object.keys(was[list]), ...Object.keys(now[list])].filter((name) => JSON.stringify(was[list][name]) !== JSON.stringify(now[list][name]))).size;
  return `${count("functions")} functions, ${count("events")} events, ${count("structures")} structures`;
}

// The report -------------------------------------------------------------------------------------------------------

// The sections of the report, worst first: the kind a finding is filed under is the first of these it has a note of.
const SECTIONS = [["gone", "Gone"], ["hidden", "Newly hidden"], ["restricted", "Newly restricted"], ["changed", "Changed"]];

// Where a finding is used, as text: the first USES_SHOWN places, then how many more.
function usesText(uses) {
  const more = uses.length - USES_SHOWN;
  return uses.slice(0, USES_SHOWN).join(", ") + (more > 0 ? ` (+${more} more)` : "");
}

// One finding as a list line.
const findingLine = (f) => `- \`${plain(f.name)}\` (${f.type}): ${f.notes.map((note) => note.text).join("; ")}. Used at ${usesText(f.uses)}`;

// The section a finding is filed under.
const sectionOf = (finding) => SECTIONS.find(([kind]) => finding.notes.some((note) => note.kind === kind))[0];

// A docs copy as text: its build and the first seven characters of its commit.
const copyText = (source) => `${plain(source.build)} (${plain(source.commit).slice(0, 7)})`;

// The report's sections for some findings, each a heading and its lines; a section with none is left out.
function sectionLines(findings) {
  return SECTIONS.flatMap(([kind, title]) => {
    const lines = findings.filter((finding) => sectionOf(finding) === kind).map(findingLine);
    return lines.length ? [`### ${title}`, "", ...lines, ""] : [];
  });
}

// The report's first lines: which copies were compared and how much changed, or that nothing did.
function headLines(was, now, findings) {
  if (was.source.commit === now.source.commit) return [`Blizzard's API docs for the WoW Forever client are unchanged: ${copyText(now.source)}.`, ""];
  return [
    `Blizzard's API docs for the WoW Forever client changed: ${copyText(was.source)} to ${copyText(now.source)}.`,
    `${findings.length} of the calls and events Vanguard uses are touched (${changeCounts(was, now)} differ in all).`,
    "",
  ];
}

// What to do once the findings are fixed, none without findings.
const FOOT = ["After the fixes, run `node scripts/patch-watch.mjs --write` and commit the digest; the blackout run then hides the new marks.", ""];

// The report as Markdown: which copies were compared, how much changed in all, and the findings by section.
export function patchReport(was, now, findings) {
  return [...headLines(was, now, findings), ...sectionLines(findings), ...(findings.length ? FOOT : [])].join("\n");
}
