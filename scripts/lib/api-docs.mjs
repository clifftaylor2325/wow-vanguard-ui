// Blizzard's generated API docs (Blizzard_APIDocumentationGenerated, one Lua table per file) read outside the game and
// boiled down to a digest: every documented function and event of a client with its signature and its marks (the
// Secret* ones say when the client hides a value from addon code). scripts/fixtures/forever-api-docs.json is the digest
// of the WoW Forever client, written by scripts/patch-watch.mjs; the blackout run (scripts/lib/blackout.mjs) and Patch
// watch both read it, so the list of calls that can be hidden is never typed by hand. Everything here is pure.

// Lua table literals -----------------------------------------------------------------------------------------------

// Each reader takes the state { text, i } and moves i past what it read.

// Skips white space and comments.
function skip(s) {
  for (;;) {
    while (s.i < s.text.length && /\s/.test(s.text[s.i])) s.i++;
    if (!s.text.startsWith("--", s.i)) return;
    while (s.i < s.text.length && s.text[s.i] !== "\n") s.i++;
  }
}

// The escapes a doc string uses, by the letter after the backslash.
const ESCAPES = { n: "\n", t: "\t", r: "\r" };

// Reads a quoted string.
function readString(s) {
  const quote = s.text[s.i++];
  let out = "";
  for (; s.text[s.i] !== quote; s.i++) {
    if (s.i >= s.text.length) throw new Error("a string runs to the end of the file");
    if (s.text[s.i] === "\\") s.i++, out += ESCAPES[s.text[s.i]] ?? s.text[s.i];
    else out += s.text[s.i];
  }
  s.i++;
  return out;
}

// The Lua words that stand for a value.
const WORDS = { true: true, false: false, nil: null };

// Where a bare value ends: the next "," ";" or "}" outside brackets (a doc value can be a sum of constants or a call).
function wordEnd(s) {
  let depth = 0;
  for (let i = s.i; i < s.text.length; i++) {
    const c = s.text[i];
    if (c === "(") depth++;
    else if (c === ")") depth--;
    else if (depth === 0 && (c === "," || c === ";" || c === "}")) return i;
  }
  throw new Error("a value runs to the end of the file");
}

// Reads a bare value: a number, a word (true, false, nil), or anything else kept as its text (Enum.SecretAspect.Text,
// Constants.A - 1).
function readWord(s) {
  const end = wordEnd(s);
  const raw = s.text.slice(s.i, end).trim();
  s.i = end;
  if (raw in WORDS) return WORDS[raw];
  return raw !== "" && !Number.isNaN(Number(raw)) ? Number(raw) : raw;
}

// Reads a value: a table, a string, or a word.
function readValue(s) {
  skip(s);
  if (s.text[s.i] === "{") return readTable(s);
  if (s.text[s.i] === '"' || s.text[s.i] === "'") return readString(s);
  return readWord(s);
}

// The key of a keyed table entry at i (Name = ..., ["Name"] = ...), moving past its "="; null for a positional one.
function readKey(s) {
  const m = /^(?:([A-Za-z_]\w*)|\[\s*"([^"]*)"\s*\])\s*=(?!=)/.exec(s.text.slice(s.i, s.i + 200));
  if (!m) return null;
  s.i += m[0].length;
  return m[1] ?? m[2];
}

// Reads one entry of a table into `list` (a positional one) or `keyed`, and moves past its separator.
function readEntry(s, list, keyed) {
  const key = readKey(s);
  const value = readValue(s);
  if (key === null) list.push(value);
  else keyed[key] = value;
  skip(s);
  if (s.text[s.i] === "," || s.text[s.i] === ";") s.i++;
}

// Reads a table: an array when no entry has a key, else an object (a positional entry beside keys is dropped).
function readTable(s) {
  const [list, keyed] = [[], {}];
  s.i++;
  for (skip(s); s.text[s.i] !== "}"; skip(s)) {
    if (s.i >= s.text.length) throw new Error("a table runs to the end of the file");
    readEntry(s, list, keyed);
  }
  s.i++;
  return Object.keys(keyed).length ? keyed : list;
}

// The table a doc file hands APIDocumentation (the first "{" after its "local Name ="), or null for a file with none.
export function readDocTable(text) {
  const at = /^local\s+\w+\s*=\s*\{/m.exec(text);
  return at ? readTable({ text, i: at.index + at[0].length - 1 }) : null;
}

// The digest ---------------------------------------------------------------------------------------------------------

// The keys of a function, event, argument or field that are not marks: its name, kind, text and parts.
const NOT_MARKS = new Set(["Name", "Type", "Namespace", "Documentation", "Arguments", "Returns", "Payload", "LiteralName", "Nilable", "InnerType", "Default", "Mixin", "StrideIndex", "Environment"]);

// A value of a mark as text: true is left out, a list is joined (SecretReturnsForAspect = { Enum.SecretAspect.Text }).
const markValue = (value) => (value === true ? "" : `=${Array.isArray(value) ? value.join("+") : value}`);

// The marks of a documented thing, sorted: "SecretReturns", "SecretArguments=AllowedWhenUntainted".
export function marksOf(entry) {
  return Object.entries(entry).filter(([key, value]) => !NOT_MARKS.has(key) && value !== false).map(([key, value]) => key + markValue(value)).sort();
}

// The mark an item with a default value carries: the client fills it in, so a call may leave the argument out
// (the argument rules read it, scripts/lib/arg-rules.mjs). The value itself is left out: it can hold any text.
export const DEFAULT_MARK = "Default";

// One argument, return, payload item or field as text: "unit:UnitToken", "auras:table<AuraData>?[NeverSecret]",
// "usePredicted:bool[Default]".
function itemText(item) {
  const type = item.InnerType ? `${item.Type}<${item.InnerType}>` : item.Type;
  const marks = [...marksOf(item), ...("Default" in item ? [DEFAULT_MARK] : [])].sort();
  return `${item.Name}:${type}${item.Nilable ? "?" : ""}${marks.length ? `[${marks.join(" ")}]` : ""}`;
}

// A list of them as one line.
const itemsText = (items) => (Array.isArray(items) ? items.map(itemText).join(", ") : "");

// A function's digest entry: { args, returns, marks }.
const functionEntry = (fn) => ({ args: itemsText(fn.Arguments), returns: itemsText(fn.Returns), marks: marksOf(fn) });

// An event's digest entry: { payload, marks }.
const eventEntry = (event) => ({ payload: itemsText(event.Payload), marks: marksOf(event) });

// The items of a doc table's list (Functions, Events, Tables) that carry a name, an empty list when it has none.
const named = (list) => (Array.isArray(list) ? list.filter((item) => item && typeof item.Name === "string") : []);

// Adds one doc table to a digest: a system's functions by their whole name (C_Map.GetMapInfo, or the bare name of a
// global one), its events by the name the client fires, and its structures by name. A widget's methods (a
// ScriptObject) are left out: the secret aspects model them (scripts/lib/wow-aspects.lua).
function addDocTable(digest, table) {
  const prefix = table.Namespace ? `${table.Namespace}.` : "";
  if (table.Type !== "ScriptObject") for (const fn of named(table.Functions)) digest.functions[prefix + fn.Name] = functionEntry(fn);
  for (const event of named(table.Events)) digest.events[event.LiteralName] = eventEntry(event);
  for (const t of named(table.Tables)) if (t.Type === "Structure") digest.structures[t.Name] = itemsText(t.Fields);
}

// An object with its keys in order, so the written file only changes where the docs did.
const sorted = (object) => Object.fromEntries(Object.entries(object).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));

// The digest of a client's docs from the texts of its doc files: { functions, events, structures }, each sorted.
export function docDigest(texts) {
  const digest = { functions: {}, events: {}, structures: {} };
  for (const text of texts) {
    const table = readDocTable(text);
    if (table && !Array.isArray(table)) addDocTable(digest, table);
  }
  return { functions: sorted(digest.functions), events: sorted(digest.events), structures: sorted(digest.structures) };
}

// Reading a digest line back ------------------------------------------------------------------------------------------

// One item of a digest line as { name, type, inner, nilable, marks }.
function parseItem(text) {
  const m = /^([^:]+):([^<?[]+)(?:<([^>]+)>)?(\?)?(?:\[([^\]]*)\])?$/.exec(text.trim());
  if (!m) throw new Error(`not a digest item: ${text}`);
  return { name: m[1], type: m[2], inner: m[3] ?? null, nilable: m[4] === "?", marks: m[5] ? m[5].split(" ") : [] };
}

// The items of a digest line (an args, returns, payload or structure text), none for an empty one.
export const parseItems = (line) => (line ? line.split(", ").map(parseItem) : []);

// The marks that hide values ------------------------------------------------------------------------------------------

// Whether a mark on a call or an event says the client can hide its values (SecretReturns, SecretWhenUnitAuraRestricted,
// SecretInChatMessagingLockdown, SecretPayloads). SecretArguments is the other direction: what a call takes.
export const hidesValues = (mark) => /^Secret(?!Arguments)/.test(mark);

// The marks on one return, payload item or field that hide it though its call carries no mark.
const ITEM_HIDES = new Set(["ConditionalSecret", "SecretValue", "ConditionalSecretContents"]);

// Whether a documented item (parseItems) is hidden on its own account.
export const hidesItself = (item) => item.marks.some((mark) => ITEM_HIDES.has(mark));

// Which documented names Lua source uses ---------------------------------------------------------------------------

// Every name Lua source mentions as a call would write it: each dotted pair ("C_Map.GetMapInfo") and each bare name
// that is not a field or method of something else ("UnitHealth", not "x.UnitHealth" or "x:UnitHealth"), as a Set.
export function mentionedNames(source) {
  const names = new Set();
  for (const m of source.matchAll(/(?<![\w.:])([A-Za-z_]\w*)(?:\.([A-Za-z_]\w*))?/g)) {
    names.add(m[1]);
    if (m[2]) names.add(`${m[1]}.${m[2]}`);
  }
  return names;
}

// Every event name Lua source writes: each quoted string in the client's event spelling ("UNIT_AURA"), as a Set.
export function mentionedEvents(source) {
  return new Set([...source.matchAll(/["']([A-Z][A-Z0-9_]+)["']/g)].map((m) => m[1]));
}

// The part of a digest the source uses: { functions, events }, each the digest's entries for the names it mentions.
// A namespace's function looked up by its name in a string (C_ActionBar[name], "GetActionCooldown") counts too.
export function usedApi(digest, source) {
  const [names, events] = [mentionedNames(source), mentionedEvents(source)];
  const quoted = new Set([...source.matchAll(/["'](\w+)["']/g)].map((m) => m[1]));
  const indexed = new Set([...source.matchAll(/(?<![\w.:])(C_\w+)\[/g)].map((m) => m[1]));
  // Whether the source mentions a function: by its name, or its own name quoted and its namespace indexed (H81-S3-1).
  const used = (name) => names.has(name) || (indexed.has(name.split(".")[0]) && quoted.has(name.split(".").pop()));
  // The entries of one digest list whose name passes a test.
  const kept = (list, test) => Object.fromEntries(Object.entries(list).filter(([name]) => test(name)));
  return { functions: kept(digest.functions, used), events: kept(digest.events, (name) => events.has(name)) };
}

// The digest as a file ---------------------------------------------------------------------------------------------

// One digest list as JSON, an entry a line, so a diff of the file shows the calls that changed.
const listText = (list) => `{\n${Object.entries(list).map(([name, entry]) => `    ${JSON.stringify(name)}: ${JSON.stringify(entry)}`).join(",\n")}\n  }`;

// The digest file's text: where the docs came from (source: { repo, branch, commit, build }), then the three lists.
export function digestText(source, digest) {
  const lists = ["functions", "events", "structures"].map((key) => `  ${JSON.stringify(key)}: ${listText(digest[key])}`);
  return `{\n  "source": ${JSON.stringify(source)},\n${lists.join(",\n")}\n}\n`;
}
