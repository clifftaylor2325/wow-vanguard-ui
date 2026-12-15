// The blackout run (scripts/tests/blackout.test.mjs): every value Blizzard's API docs say the WoW Forever client can
// hide from addon code, hidden in a fight inside an instance, and what the addon then gets wrong. The calls and
// events come from the docs' digest (scripts/fixtures/forever-api-docs.json, written by scripts/patch-watch.mjs),
// kept to the ones the addon's own Lua uses, so nothing is typed by hand and a call the addon starts using is
// hidden from its first test run. scripts/lib/wow-blackout.lua does the hiding; this file plans it, drives the
// storm's events and names what broke. scripts/tests/blackout-baseline.json lists the known findings and only shrinks.

import { parseItems, usedApi } from "./api-docs.mjs";
import { luaFunctions } from "./code-quality.mjs";
import { luaValue } from "./lua-emit.mjs";

export const DIGEST = "scripts/fixtures/forever-api-docs.json";
export const BASELINE = "scripts/tests/blackout-baseline.json";

// The plan ---------------------------------------------------------------------------------------------------------

// Whether a mark on a call or an event says the client can hide its values (SecretReturns, SecretWhenUnitAuraRestricted,
// SecretInChatMessagingLockdown, SecretPayloads). SecretArguments is the other direction: what a call takes.
export const hidesValues = (mark) => /^Secret(?!Arguments)/.test(mark);

// The marks on one return, payload item or field that hide it though its call carries no mark.
const ITEM_HIDES = new Set(["ConditionalSecret", "SecretValue", "ConditionalSecretContents"]);
// The mark the plan files such a call under.
export const ITEM_MARK = "ConditionalSecret";

// Whether a documented item is hidden on its own account.
const hidesItself = (item) => item.marks.some((mark) => ITEM_HIDES.has(mark));

// Whether a documented item is never hidden: the docs say so, or it is a unit token, which names a slot ("party2"),
// not a value (the client's own unit events are filtered by it).
const neverHidden = (item) => item.marks.includes("NeverSecret") || item.marks.includes("NeverSecretContents") || /^UnitToken/.test(item.type);

// One item for the Lua side: { hide, type, inner }. `whole`: its call or event is marked, so every item is hidden.
const planItem = (item, whole) => ({ hide: !neverHidden(item) && (whole || hidesItself(item)), type: item.type, inner: item.inner });

// The marks a call or an event is filed under and its items, null when nothing of it can be hidden.
function planEntry(marks, line) {
  const items = parseItems(line);
  const own = marks.filter(hidesValues);
  const filed = own.length ? own : items.some(hidesItself) ? [ITEM_MARK] : [];
  return filed.length ? { marks: filed, items: items.map((item) => planItem(item, own.length > 0)) } : null;
}

// The entries of `list` that can be hidden, by name, each { marks, [key]: items } (key "returns" or "payload").
function planEntries(list, line, key) {
  const out = {};
  for (const [name, entry] of Object.entries(list)) {
    const planned = planEntry(entry.marks, entry[line]);
    if (planned) out[name] = { marks: planned.marks, [key]: planned.items };
  }
  return out;
}

// The structure names the items of some entries reach, through their fields too: a Set.
function reachedStructures(digest, entries, key) {
  const found = new Set();
  const queue = entries.flatMap((entry) => entry[key]);
  for (let item = queue.pop(); item; item = queue.pop()) {
    for (const name of [item.type, item.inner]) {
      if (!name || found.has(name) || !(name in digest.structures)) continue;
      found.add(name);
      queue.push(...parseItems(digest.structures[name]).map((field) => planItem(field, true)));
    }
  }
  return found;
}

// A structure for the Lua side: its fields by name.
const planStructure = (line) => Object.fromEntries(parseItems(line).map((field) => [field.name, planItem(field, true)]));

// What a blackout hides for an addon whose Lua is `source`: { functions, events, structures } (wow-blackout.lua's plan).
export function blackoutPlan(digest, source) {
  const used = usedApi(digest, source);
  const functions = planEntries(used.functions, "returns", "returns");
  const events = planEntries(used.events, "payload", "payload");
  const reached = new Set([...reachedStructures(digest, Object.values(functions), "returns"), ...reachedStructures(digest, Object.values(events), "payload")]);
  const structures = Object.fromEntries([...reached].sort().map((name) => [name, planStructure(digest.structures[name])]));
  return { functions, events, structures };
}

// The plan as the Lua table createAddon({ blackout }) takes.
export const blackoutPlanLua = (plan) => luaValue(plan);

// Every mark a plan files something under, sorted: one pass of the run each.
export function planMarks(plan) {
  const entries = [...Object.values(plan.functions), ...Object.values(plan.events)];
  return [...new Set(entries.flatMap((entry) => entry.marks))].sort();
}

// The storm --------------------------------------------------------------------------------------------------------

// The events a storm never fires: the client fires them once in a session, or the world's own combat switch does.
export const NEVER_FIRED = new Set(["ADDON_LOADED", "PLAYER_LOGIN", "PLAYER_LOGOUT", "VARIABLES_LOADED", "PLAYER_REGEN_DISABLED", "PLAYER_REGEN_ENABLED", "ADDONS_UNLOADING"]);

// How deep a stand-in structure's own structures are filled in.
const SAMPLE_DEPTH = 3;

// A stand-in structure: each documented field filled in by its type, so a handler that reads one finds it (and, in a
// blackout, finds it hidden).
function sampleStructure(name, ctx, depth) {
  const fields = parseItems(ctx.structures[name]);
  return Object.fromEntries(fields.map((field) => [field.name, sampleValue(field, ctx, depth + 1)]));
}

// A stand-in table: a structure by its fields, a list by one item of its documented type, else empty.
function sampleTable(item, ctx, depth) {
  if (depth >= SAMPLE_DEPTH) return {};
  if (item.type in ctx.structures) return sampleStructure(item.type, ctx, depth);
  return item.inner ? [sampleValue({ type: item.inner, inner: null }, ctx, depth + 1)] : {};
}

// A stand-in for a payload item by its documented type: the unit for a unit token, text for a string, true for a
// yes/no, a table for a structure or a list, 1 for a number or anything the docs count (an id, an enum).
function sampleValue(item, ctx, depth = 0) {
  if (/^UnitToken/.test(item.type)) return ctx.unit;
  if (/string|GUID/i.test(item.type)) return "TEST-ONLY";
  if (item.type === "bool") return true;
  return item.type === "table" || item.type in ctx.structures ? sampleTable(item, ctx, depth) : 1;
}

// The payloads a storm fires one event with: one per unit when its payload has a unit token, else one. An event the
// docs lack fires bare.
export function stormPayloads(digest, event, units) {
  const items = parseItems(digest.events[event]?.payload ?? "");
  const perUnit = items.some((item) => /^UnitToken/.test(item.type)) ? units : [null];
  return perUnit.map((unit) => items.map((item) => sampleValue(item, { unit, structures: digest.structures })));
}

// Findings ---------------------------------------------------------------------------------------------------------

// The first place in the addon's own Lua an error text names: { file, line }, or null.
function addonSite(text) {
  const m = /((?:Core|Modules)\/[\w./-]+\.lua):(\d+)/.exec(text);
  return m ? { file: m[1], line: Number(m[2]) } : null;
}

// The name of the innermost named function around a line of Lua source, "the main chunk" outside any.
export function functionAt(source, line) {
  const around = luaFunctions(source).filter((fn) => fn.start <= line && line <= fn.end && (fn.name || fn.field));
  const inner = around.sort((a, b) => b.start - a.start)[0];
  return inner ? inner.name || inner.field.label : "the main chunk";
}

// A text with every Lua line number taken out ("wow-world.lua:2915" reads "wow-world.lua") and its white space
// folded, so an edit elsewhere in a file does not rename a finding.
const unnumbered = (text) => text.replace(/\.lua:\d+/g, ".lua").replace(/\s+/g, " ").trim();

// What went wrong, without where: the text after the place when the text names it ("file:line: message"), else all of it.
function complaint(text, site) {
  const place = `${site.file}:${site.line}:`;
  const at = text.indexOf(place);
  return unnumbered(at < 0 ? text : text.slice(at + place.length));
}

// One caught error as a finding: "Core/X.lua functionName: what went wrong", the place read from the error's text
// (its stack when the text names none), or "(no addon line) text" for an error that names no file of the addon's.
// readSource(file) gives a file's text.
export function findingOf(entry, readSource) {
  const site = addonSite(entry.text) ?? addonSite(`${entry.stack ?? ""}`);
  if (!site) return `(no addon line) ${unnumbered(entry.text)}`;
  return `${site.file} ${functionAt(readSource(site.file), site.line)}: ${complaint(entry.text, site)}`;
}

// The findings of a pass, sorted and each once: every error it caught that the calm pass (nothing hidden) did not.
export function passFindings(caught, calm, readSource) {
  const quiet = new Set(calm.map((entry) => findingOf(entry, readSource)));
  const found = caught.map((entry) => findingOf(entry, readSource));
  return [...new Set(found.filter((finding) => !quiet.has(finding)))].sort();
}

// A baseline against what a run found: { fresh, fixed }, the findings the baseline lacks and the ones it still lists
// that the run no longer finds.
export function judgeBaseline(known, found) {
  return { fresh: found.filter((finding) => !known.includes(finding)), fixed: known.filter((finding) => !found.includes(finding)) };
}
