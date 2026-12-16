// The argument rules: what Blizzard's API docs say each game call takes, for the calls the addon's own Lua names.
// The WoW Forever client checks a documented call's arguments before it runs it and raises its usage error
// (`bad argument #1 to '?' (Usage: local info = C_Map.GetMapInfo(uiMapID))`) for a required one left out or one
// of the wrong kind; the test client's stand-ins were written by hand and mostly answer nil instead, so a call
// that errors in the game passed here. This file plans the check from the docs' digest
// (scripts/fixtures/forever-api-docs.json), so nothing is typed by hand and a call the addon starts using is
// checked on its first test run; scripts/lib/wow-args.lua does the checking. What the game itself answered
// (scripts/fixtures/game-reference.json, scripts/lib/game-reference.mjs) corrects the docs where the two differ.
// Everything here is pure.

import { DEFAULT_MARK, parseItems, usedApi } from "./api-docs.mjs";
import { luaValue } from "./lua-emit.mjs";

// The kinds an argument is held to. A docs type this file does not know is "any": only whether it is there is checked.
const KINDS = {
  number: ["number", "luaIndex", "BigUInteger", "BigInteger", "WOWMONEY", "time_t", "fileID"],
  string: ["cstring", "string", "stringView", "WOWGUID", "textureAtlas"],
  // An id or a name: a spell or an item by number, name or link, an addon by its index or folder name.
  either: ["SpellIdentifier", "ItemInfo", "uiAddon"],
  table: ["table", "ItemLocation", "EmptiableItemLocation", "PlayerLocation", "colorRGB", "colorRGBA"],
  function: ["TimerCallback", "TickerCallback"],
  // Any Lua value, nil among them (issecretvalue(nil) is a fair question): nothing to check.
  free: ["LuaValueReference", "LuaValueVariant"],
};

// Each known docs type's kind, by type name.
const KIND_OF = Object.fromEntries(Object.entries(KINDS).flatMap(([kind, types]) => types.map((type) => [type, kind])));

// The kind a documented argument is held to: a unit token is text, a list ("table<number>") or a structure a table.
export function kindOf(type, structures) {
  if (/^UnitToken/.test(type)) return "string";
  if (/^table</.test(type)) return "table";
  return KIND_OF[type] ?? (type in structures ? "table" : "any");
}

// Whether a call may leave a documented argument out: the docs mark it nilable or give it a default.
const optional = (item) => item.nilable || item.marks.includes(DEFAULT_MARK);

// The argument list of a usage line as the client words it: "unit [, usePredicted]".
function usageArgs(items) {
  return items.map((item, i) => (optional(item) ? ` [${i ? ", " : ""}${item.name}]` : `${i ? ", " : ""}${item.name}`)).join("").trim();
}

// The usage line of a documented call as the client words it: "local result = UnitHealth(unit [, usePredicted])".
export function usageLine(name, entry) {
  const returns = parseItems(entry.returns).map((item) => item.name);
  return `${returns.length ? `local ${returns.join(", ")} = ` : ""}${name}(${usageArgs(parseItems(entry.args))})`;
}

// One argument for the Lua side: { name, kind, optional }. One that takes any Lua value is optional: nil is a value.
function ruleItem(item, structures) {
  const kind = kindOf(item.type, structures);
  return { name: item.name, kind, optional: optional(item) || kind === "free" };
}

// The corrections the game made to the docs for one call ({ [position]: "optional" }), none without a reference.
const correctionsOf = (reference, name) => reference?.corrections?.[name] ?? {};

// One call's rule: { usage, args }, each argument as the docs give it unless the game corrected it.
function ruleOf(name, entry, structures, reference) {
  const fixed = correctionsOf(reference, name);
  const args = parseItems(entry.args).map((item, i) => ({ ...ruleItem(item, structures), ...(fixed[i + 1] === "optional" ? { optional: true } : {}) }));
  return { usage: usageLine(name, entry), args };
}

// The rules for an addon whose Lua is `source`: every documented call it names that takes an argument, by name.
// `reference` is the game's own answers (scripts/fixtures/game-reference.json) or null before the first one.
export function argRules(digest, source, reference = null) {
  const used = Object.entries(usedApi(digest, source).functions).filter(([, entry]) => entry.args !== "");
  return Object.fromEntries(used.map(([name, entry]) => [name, ruleOf(name, entry, digest.structures, reference)]));
}

// The rules as the Lua table createAddon({ argRules }) takes.
export const argRulesLua = (rules) => luaValue(rules);
