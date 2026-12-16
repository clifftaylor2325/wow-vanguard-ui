// The names Test mode's reference run asks the game about (Core/TestModeReference.lua): every game call and event
// the addon's own Lua names, every widget method and script the test client allows (scripts/lib/wow-widget-api.lua),
// and the read-only calls it asks with nothing, to see whether the client refuses a missing argument as the docs
// say. scripts/reference-names.mjs writes them to Core/ReferenceNames.lua, so the list is never typed by hand and a
// call the addon starts using is asked about on the next run in the game. Everything here is pure.

import { DEFAULT_MARK, mentionedEvents, mentionedNames, parseItems } from "./api-docs.mjs";

// The generated file, which is left out of the source the names are read from: it names every call it lists.
export const NAMES_FILE = "Core/ReferenceNames.lua";

// The widget kinds the run does not make: the client's aura container and its buttons come from a template whose
// frames do things when made, and the run only makes plain, hidden widgets.
export const KINDS_SKIPPED = new Set(["AuraContainer", "AuraButton"]);

// A call that only reads, by its name: a read verb, then a capital ("CanInspect", not "CancelAuction").
const READS = /^(?:C_\w+\.)?(?:Get|Is|Has|Does|Can|Should|Are|Find|Unit)(?=[A-Z])/;

// The marks that keep a documented call off the asked list: the client restricts who may call it.
const RESTRICTED = /^(HasRestrictions|RestrictedFor)/;

// The read-only calls the run never asks, each with its reason: { "C_Some.GetThing": "why not" }. Strike a call
// from the run by adding it here and running node scripts/reference-names.mjs --write.
export const STRUCK = {
  GetQuestReward: "an action, whatever its name says: it hands the quest in",
  UnitSetRole: "sets a group role",
};

// Sorted, each once.
const sortedSet = (names) => [...new Set(names)].sort();

// The calls the addon names that are a documented function or one the test client has, sorted.
export function calledNames(source, digest, clientFunctions) {
  const known = new Set([...Object.keys(digest.functions), ...clientFunctions]);
  return sortedSet([...mentionedNames(source)].filter((name) => known.has(name)));
}

// The events the addon names that the docs list or one of its frames listens for after a login, sorted.
export function eventNames(source, digest, listened) {
  const mentioned = mentionedEvents(source);
  return sortedSet([...Object.keys(digest.events).filter((name) => mentioned.has(name)), ...listened]);
}

// Every name any kind of a widget API list holds ({ [kind]: names }), sorted.
const everyName = (byKind) => sortedSet(Object.values(byKind).flat());

// Whether a documented call's first argument is required: there is one, with no nil allowed and no default.
function firstRequired(entry) {
  const first = parseItems(entry.args)[0];
  return first !== undefined && !first.nilable && !first.marks.includes(DEFAULT_MARK) && !/^LuaValue/.test(first.type);
}

// Whether the run asks a documented call with nothing: it only reads, anyone may call it, its first argument is
// required, and it is not struck.
function asked(name, entry) {
  return READS.test(name) && !(name in STRUCK) && !entry.marks.some((mark) => RESTRICTED.test(mark)) && firstRequired(entry);
}

// The documented calls among `calls` that the run asks with nothing, sorted as given.
export const askedNames = (calls, digest) => calls.filter((name) => name in digest.functions && asked(name, digest.functions[name]));

// The names for an addon whose Lua is `source` (the generated file left out): { calls, events, kinds, methods,
// scripts, asks }, each a sorted list. `client` is what the test client has: { functions, listened, widgets }.
export function referenceNames(source, digest, client) {
  const calls = calledNames(source, digest, client.functions);
  const kinds = Object.keys(client.widgets.methods).filter((kind) => !KINDS_SKIPPED.has(kind)).sort();
  return {
    calls, events: eventNames(source, digest, client.listened), kinds,
    methods: everyName({ ...client.widgets.methods, backdrop: client.widgets.backdrop }), scripts: everyName(client.widgets.scripts),
    asks: askedNames(calls, digest),
  };
}

// The most characters on a line of the generated file's lists.
const WIDTH = 150;

// A list of names as lines of words, none wider than WIDTH.
function wrapped(names) {
  const lines = [""];
  for (const name of names) {
    const at = lines.length - 1;
    if (lines[at] && lines[at].length + name.length + 1 > WIDTH) lines.push(name);
    else lines[at] += (lines[at] ? " " : "") + name;
  }
  return lines.join("\n");
}

// What each list is, in the generated file's order.
const GROUPS = [
  ["calls", "The game calls the addon's own Lua names: there or not (looked up, never called)."],
  ["events", "The events it names: valid on this client or not."],
  ["kinds", "The widget kinds asked about."],
  ["methods", "The widget methods the test client allows for any kind: which kinds have each."],
  ["scripts", "The scripts the test client allows for any kind: which kinds take each."],
  ["asks", "The read-only calls asked with nothing, to see whether the client refuses a missing argument."],
];

// The comment the generated file opens with.
const HEADER = `-- GENERATED by node scripts/reference-names.mjs --write: do not edit. The names Test mode's reference run asks the
-- game about (Core/TestModeReference.lua), read from the addon's own Lua, Blizzard's API docs and the test
-- client's widget list (scripts/lib/reference-names.mjs). Each list is words in one text, so it costs one string.`;

// The generated file's text for the names.
export function namesFile(names) {
  const lists = GROUPS.map(([key, what]) => `  -- ${what}\n  ${key} = [[\n${wrapped(names[key])}\n]],`);
  return `${HEADER}\n\nlocal _, ns = ...\n\nns.ReferenceNames = {\n${lists.join("\n")}\n}\n`;
}
