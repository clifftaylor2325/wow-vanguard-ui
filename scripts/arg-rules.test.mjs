// The argument rules planned from the docs' digest (scripts/lib/arg-rules.mjs); scripts/tests/args-harness.test.mjs
// runs them in the test client.

import { expect, it } from "vitest";
import { argRules, argRulesLua, kindOf, usageLine } from "./lib/arg-rules.mjs";

// A TEST-ONLY digest: calls of each shape, and one structure.
const DIGEST = {
  functions: {
    "C_TestOnly.GetThing": { args: "unit:UnitToken, count:number?[Default], shape:TestOnlyShape, mode:TestOnlyEnum", returns: "thing:table, note:cstring?", marks: [] },
    "C_TestOnly.Reset": { args: "", returns: "", marks: [] },
    "C_TestOnly.Unused": { args: "id:number", returns: "", marks: [] },
    TestOnlyLook: { args: "value:LuaValueReference, spell:SpellIdentifier, done:TimerCallback, ids:table<number>?", returns: "", marks: [] },
  },
  events: {},
  structures: { TestOnlyShape: "id:number" },
};
const SOURCE = "C_TestOnly.GetThing('player') C_TestOnly.Reset() TestOnlyLook(nil, 1, print)";

it("a docs type is held to a kind: numbers, text, an id or a name, tables, callbacks; an unknown type is only checked for being there", () => {
  // The kind of each of a list of docs types.
  const kinds = (types) => types.map((type) => kindOf(type, DIGEST.structures));
  expect(kinds(["number", "luaIndex", "WOWMONEY", "fileID"])).toEqual(["number", "number", "number", "number"]);
  expect(kinds(["cstring", "WOWGUID", "UnitToken", "UnitTokenRestrictedForAddOns"])).toEqual(["string", "string", "string", "string"]);
  expect(kinds(["SpellIdentifier", "ItemInfo", "uiAddon"])).toEqual(["either", "either", "either"]);
  expect(kinds(["table", "ItemLocation", "EmptiableItemLocation", "table<number>", "TestOnlyShape"])).toEqual(["table", "table", "table", "table", "table"]);
  expect(kinds(["TimerCallback", "LuaValueReference", "bool", "TestOnlyEnum"])).toEqual(["function", "free", "any", "any"]);
});

it("a usage line reads as the client words it: returns, the name, and each optional argument in brackets", () => {
  expect(usageLine("C_TestOnly.GetThing", DIGEST.functions["C_TestOnly.GetThing"])).toBe("local thing, note = C_TestOnly.GetThing(unit [, count], shape, mode)");
  expect(usageLine("C_TestOnly.Unused", DIGEST.functions["C_TestOnly.Unused"]), "nothing returned").toBe("C_TestOnly.Unused(id)");
  expect(usageLine("TestOnlyFirst", { args: "a:number?, b:number", returns: "" }), "an optional first argument").toBe("TestOnlyFirst([a], b)");
});

it("the rules cover each documented call the addon's Lua names that takes an argument, with what may be left out", () => {
  const rules = argRules(DIGEST, SOURCE);
  expect(Object.keys(rules).sort(), "a call with no arguments and one the addon never names have no rule").toEqual(["C_TestOnly.GetThing", "TestOnlyLook"]);
  expect(rules["C_TestOnly.GetThing"].args).toEqual([
    { name: "unit", kind: "string", optional: false }, { name: "count", kind: "number", optional: true },
    { name: "shape", kind: "table", optional: false }, { name: "mode", kind: "any", optional: false },
  ]);
  expect(rules.TestOnlyLook.args.map((arg) => [arg.kind, arg.optional]), "any Lua value may be nil").toEqual([["free", true], ["either", false], ["function", false], ["table", true]]);
});

it("the game's reference corrects the docs: a call it answered when asked with nothing takes nothing, and no other call moves", () => {
  const rules = argRules(DIGEST, SOURCE, { corrections: { "C_TestOnly.GetThing": "optional", "C_TestOnly.Unused": "optional", TestOnlyLook: "TEST-ONLY unknown word" } });
  expect(rules["C_TestOnly.GetThing"].args.map((arg) => arg.optional), "every argument, not only the first").toEqual([true, true, true, true]);
  expect(rules["C_TestOnly.GetThing"].args.map((arg) => arg.kind), "what is handed in is still held to its kind").toEqual(["string", "number", "table", "any"]);
  expect(rules.TestOnlyLook).toEqual(argRules(DIGEST, SOURCE).TestOnlyLook);
  expect(argRules(DIGEST, SOURCE, {}), "a reference with no corrections").toEqual(argRules(DIGEST, SOURCE));
});

it("the rules go to the test client as one Lua table", () => {
  const lua = argRulesLua(argRules(DIGEST, "C_TestOnly.Unused(1)"));
  expect(lua).toContain('["C_TestOnly.Unused"]');
  expect(lua).toMatch(/usage\W+C_TestOnly\.Unused\(id\)/);
  expect(lua).toMatch(/kind\W+number/);
});
