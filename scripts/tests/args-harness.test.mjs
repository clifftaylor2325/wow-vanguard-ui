// args-harness: the TEST-ONLY client's argument rules (scripts/lib/wow-args.lua, planned by scripts/lib/arg-rules.mjs
// from the docs' digest): a documented call raises the client's usage error for addon code that leaves a required
// argument out or hands one of the wrong kind, as the WoW Forever client does.

import { expect, it } from "vitest";
import { RETAIL_CLIENT, argRulesSource, createAddon } from "../lib/lua-harness.mjs";

// Runs Lua as if it were a line of one of the addon's files (Modules/TEST-ONLY.lua): what it returned.
const asAddon = (addon, lua) => addon.eval(`return assert(loadstring(${JSON.stringify(lua)}, "@Modules/TEST-ONLY.lua"))()`);

// Runs one call as the addon, in a pcall: "ok" or the error's words.
const tried = (addon, call) => asAddon(addon, `local ok, err = pcall(function() return ${call} end) return ok and "ok" or err`);

// The usage line of the call most cases ask.
const COMPLETE = "local isComplete = C_QuestLog.IsComplete(questID)";

// The usage error the client words for a call's argument.
const usage = (i, line) => `Modules/TEST-ONLY.lua:1: bad argument #${i} to '?' (Usage: ${line})`;

it("addon code that leaves a required argument out gets the client's usage error at its own line", () => {
  const addon = createAddon();
  expect(tried(addon, "C_QuestLog.IsComplete()")).toBe(usage(1, COMPLETE));
  expect(tried(addon, "C_QuestLog.IsComplete(0)")).toBe("ok");
  expect(tried(addon, "C_TradeSkillUI.GetRecipeSchematic(100)"), "the second of three, the third being optional").toBe(usage(2, "local schematic = C_TradeSkillUI.GetRecipeSchematic(recipeSpellID, isRecraft [, recipeLevel])"));
  expect(tried(addon, "C_TradeSkillUI.GetRecipeSchematic(100, false)"), "false is an answer, not a gap").toBe("ok");
  expect(() => asAddon(addon, "return C_QuestLog.IsComplete()"), "outside a pcall it stops the addon's code").toThrow(/bad argument #1 to '\?'/);
});

it("an argument of the wrong kind is refused; a number where text is wanted and a numeric text where a number is wanted pass", () => {
  const addon = createAddon();
  expect(tried(addon, 'C_QuestLog.IsComplete("TEST-ONLY")')).toBe(usage(1, COMPLETE));
  expect(tried(addon, 'C_QuestLog.IsComplete("0")'), "the client reads a numeric text as a number").toBe("ok");
  expect(tried(addon, "C_QuestLog.IsComplete({})")).toMatch(/bad argument #1/);
  expect(tried(addon, "UnitHealth({})"), "a unit is text").toMatch(/bad argument #1 to '\?' \(Usage: local result = UnitHealth\(unit \[, usePredicted\]\)\)/);
  expect(tried(addon, "UnitHealth(12)"), "a number turns into text").toBe("ok");
  expect(tried(addon, 'C_Timer.After(0, "TEST-ONLY")'), "a callback is a function").toMatch(/bad argument #2/);
  expect(tried(addon, 'C_Item.DoesItemExist("TEST-ONLY")'), "an item location is a table").toMatch(/bad argument #1/);
  expect(tried(addon, "C_Item.GetItemInfo(6948)"), "an item goes by number, name or link").toBe("ok");
  expect(tried(addon, 'C_Item.GetItemInfo("TEST-ONLY Stone")')).toBe("ok");
});

it("an optional argument, one with a default and one that takes any value may be left out", () => {
  const addon = createAddon();
  expect(tried(addon, 'UnitHealth("player")'), "usePredicted has a default").toBe("ok");
  expect(tried(addon, "issecretvalue(nil)"), "nil is a value to ask about").toBe("ok");
  expect(tried(addon, 'C_UnitAuras.GetAuraDataByIndex("player", 1)'), "the filter is optional").toBe("ok");
});

it("the game's and the tests' own code may call anything any way, and a hidden value is left to the secret rules", () => {
  const addon = createAddon();
  expect(addon.eval("return (pcall(C_QuestLog.IsComplete))"), "test code is not checked").toBe(true);
  expect(tried(addon, "C_QuestLog.IsComplete(__wfgSecret({}))"), "a secret is not judged by its kind").not.toMatch(/Usage: local isComplete/);
});

it("a stand-in a test's env puts in a ruled call's place, or adds to a world without the call, is checked from login on, once", () => {
  const addon = createAddon();
  expect(addon.eval("return C_Map.GetMapInfo"), "the plain world has no such call").toBeFalsy();
  addon.eval("C_Map.GetMapInfo = function(id) __seen = (__seen or 0) + 1 return { mapID = id } end");
  expect(tried(addon, "C_Map.GetMapInfo()"), "before login the stand-in answers as written").toBe("ok");
  addon.login();
  addon.eval("__wfgWorld.argRules() __seen = 0");
  expect(tried(addon, "C_Map.GetMapInfo()")).toBe(usage(1, "local info = C_Map.GetMapInfo(uiMapID)"));
  expect([tried(addon, "C_Map.GetMapInfo(7)"), addon.eval("return __seen")], "wrapped once: one call reaches the stand-in").toEqual(["ok", 1]);
});

it("the rules are the WoW Forever client's: a Retail world takes none, and argRules: false leaves them out", () => {
  expect(tried(createAddon({ client: RETAIL_CLIENT }), "C_QuestLog.IsComplete()")).toBe("ok");
  expect(tried(createAddon({ argRules: false }), "C_QuestLog.IsComplete()")).toBe("ok");
});

it("a game reference's corrections run in place of the kept record's: a call the game answered with nothing takes nothing", () => {
  const addon = createAddon({ argRules: { corrections: { "C_QuestLog.IsComplete": "optional", UnitIsUnit: "optional" } } });
  expect(tried(addon, "C_QuestLog.IsComplete()"), "the game answered, so the test client answers").toBe("ok");
  expect(tried(addon, "UnitIsUnit()"), "every argument of it, not only the first").toBe("ok");
  expect(tried(addon, "UnitIsUnit({})"), "what is handed in is still held to its kind").toMatch(/bad argument #1/);
  expect(tried(addon, "C_QuestLog.IsFailed()"), "another call keeps the docs' rule").toMatch(/bad argument #1/);
  expect(argRulesSource({ corrections: {} }), "the same rules as with no record").toBe(argRulesSource(null));
  expect(argRulesSource(), "the kept record's rules are made once").toBe(argRulesSource());
});
