// Tests for scripts/lib/blackout.mjs: what a blackout hides (the plan), the payloads its storm fires, and how an
// error becomes a finding. TEST-ONLY digests and sources apart from the case that plans the addon itself. The run
// is scripts/tests/blackout.test.mjs; the Lua that hides is tested in scripts/tests/blackout-harness.test.mjs.

import fs from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";
import { addonSource, root } from "./forever-only-api.mjs";
import { hidesValues } from "./lib/api-docs.mjs";
import { BASELINE, DIGEST, ITEM_MARK, NEVER_FIRED, blackoutPlan, blackoutPlanLua, findingOf, functionAt, judgeBaseline, passFindings, planMarks, stormPayloads } from "./lib/blackout.mjs";

// A digest with one call of each kind: marked whole, marked on one return, taking secrets only, and plain.
const digest = {
  functions: {
    "C_TestOnly.Whole": { args: "unit:UnitToken", returns: "who:UnitToken, things:table<TestOnlyThing>, sure:bool[NeverSecret]", marks: ["SecretWhenUnitIdentityRestricted", "SecretArguments=AllowedWhenUntainted"] },
    TestOnlyItem: { args: "", returns: "n:number, text:cstring?[ConditionalSecret]", marks: [] },
    TestOnlyTakes: { args: "n:number", returns: "n:number", marks: ["SecretArguments=AllowedWhenUntainted"] },
    TestOnlyPlain: { args: "", returns: "n:number", marks: [] },
    TestOnlyUnused: { args: "", returns: "n:number", marks: ["SecretReturns"] },
  },
  events: {
    TEST_ONLY_HIT: { payload: "unitTarget:UnitToken, info:TestOnlyInfo, guid:WOWGUID, ids:table<number>, flag:bool, other:table", marks: ["SecretPayloads"] },
    TEST_ONLY_CALM: { payload: "n:number", marks: [] },
  },
  structures: {
    TestOnlyThing: "id:number, inner:TestOnlyInner?",
    TestOnlyInner: "name:cstring[NeverSecret]",
    TestOnlyInfo: "isFullUpdate:bool, added:table<TestOnlyThing>",
    TestOnlyLoop: "next:TestOnlyLoop",
  },
};
const SOURCE = 'C_TestOnly.Whole("player") TestOnlyItem() TestOnlyTakes(1) TestOnlyPlain() ns.On("TEST_ONLY_HIT", f) ns.On("TEST_ONLY_CALM", f)';

it("a mark hides values unless it is about what a call takes", () => {
  expect(["SecretReturns", "SecretWhenUnitAuraRestricted", "SecretInChatMessagingLockdown", "SecretPayloads"].every(hidesValues)).toBe(true);
  expect(["SecretArguments=AllowedWhenUntainted", "NeverSecret", "MayReturnNothing"].some(hidesValues)).toBe(false);
});

it("the plan holds the calls and events the source uses that can be hidden, each under its marks", () => {
  const plan = blackoutPlan(digest, SOURCE);
  expect(Object.keys(plan.functions)).toEqual(["C_TestOnly.Whole", "TestOnlyItem"]);
  expect(plan.functions["C_TestOnly.Whole"].marks).toEqual(["SecretWhenUnitIdentityRestricted"]);
  expect(plan.functions.TestOnlyItem.marks).toEqual([ITEM_MARK]);
  expect(Object.keys(plan.events)).toEqual(["TEST_ONLY_HIT"]);
  expect(planMarks(plan)).toEqual([ITEM_MARK, "SecretPayloads", "SecretWhenUnitIdentityRestricted"]);
});

it("a marked call hides every return but a unit token and one the docs call never secret; an unmarked one hides only its marked return", () => {
  const plan = blackoutPlan(digest, SOURCE);
  expect(plan.functions["C_TestOnly.Whole"].returns).toEqual([
    { hide: false, type: "UnitToken", inner: null },
    { hide: true, type: "table", inner: "TestOnlyThing" },
    { hide: false, type: "bool", inner: null },
  ]);
  expect(plan.functions.TestOnlyItem.returns.map((item) => item.hide)).toEqual([false, true]);
  expect(plan.events.TEST_ONLY_HIT.payload.map((item) => item.hide)).toEqual([false, true, true, true, true, true]);
});

it("the plan carries every structure its entries reach, through their fields too, and no other", () => {
  const plan = blackoutPlan(digest, SOURCE);
  expect(Object.keys(plan.structures)).toEqual(["TestOnlyInfo", "TestOnlyInner", "TestOnlyThing"]);
  expect(plan.structures.TestOnlyInner).toEqual({ name: { hide: false, type: "cstring", inner: null } });
  expect(plan.structures.TestOnlyInfo.isFullUpdate.hide).toBe(true);
});

it("the plan becomes a Lua table", () => {
  const lua = blackoutPlanLua(blackoutPlan(digest, "TestOnlyItem()"));
  expect(lua).toContain('["TestOnlyItem"]');
  expect(lua).toContain('"ConditionalSecret"');
});

it("the addon's own plan is not empty, and holds the aura reads and events a dungeon hides", () => {
  const plan = blackoutPlan(JSON.parse(fs.readFileSync(path.join(root, DIGEST), "utf8")), addonSource(root));
  expect(plan.functions["C_UnitAuras.GetAuraDataByIndex"].marks).toContain("SecretWhenUnitAuraRestricted");
  expect(plan.events.UNIT_AURA.marks.length).toBeGreaterThan(0);
  expect(plan.structures.UnitAuraUpdateInfo.isFullUpdate.hide).toBe(true);
  expect(planMarks(plan).length).toBeGreaterThan(10);
  expect(Object.keys(JSON.parse(fs.readFileSync(path.join(root, BASELINE), "utf8")))).toEqual(expect.arrayContaining([...planMarks(plan), "all", "unmodelled", "unreached"]));
});

it("a storm fires a unit event once per unit, each item filled in by its documented type", () => {
  const payloads = stormPayloads(digest, "TEST_ONLY_HIT", ["player", "party1"]);
  expect(payloads.map((payload) => payload[0])).toEqual(["player", "party1"]);
  // A structure three tables down is left empty (SAMPLE_DEPTH).
  const thing = { id: 1, inner: {} };
  expect(payloads[0].slice(1)).toEqual([{ isFullUpdate: true, added: [thing] }, "TEST-ONLY", [1], true, {}]);
});

it("a storm fires an event with no unit once, an undocumented one bare, and a structure of itself only so deep", () => {
  expect(stormPayloads(digest, "TEST_ONLY_CALM", ["player", "pet"])).toEqual([[1]]);
  expect(stormPayloads(digest, "TEST_ONLY_UNDOCUMENTED", ["player"])).toEqual([[]]);
  const looped = { ...digest, events: { TEST_ONLY_LOOP: { payload: "loop:TestOnlyLoop", marks: [] } } };
  expect(stormPayloads(looped, "TEST_ONLY_LOOP", [])).toEqual([[{ next: { next: { next: {} } } }]]);
  expect(NEVER_FIRED.has("PLAYER_LOGIN")).toBe(true);
});

// A file of TEST-ONLY Lua: a named function over lines 2 to 6 with a nested callback, then a field function.
const LUA = ["-- TEST-ONLY", "local function outer(a)", "  local t = C_Timer.After(1, function()", "    return a", "  end)", "end", "", "-- A field.", "function M.Field(b)", "  return b", "end", "return M"].join("\n");

it("a line of Lua belongs to the innermost named function around it, or to the main chunk", () => {
  expect([2, 4, 6].map((line) => functionAt(LUA, line))).toEqual(["outer", "outer", "outer"]);
  expect(functionAt(LUA, 10)).toBe("M.Field");
  expect(functionAt(LUA, 12)).toBe("the main chunk");
});

// A file's text for a finding: the TEST-ONLY Lua above, whatever the file.
const readSource = () => LUA;

it("an error becomes a finding named by file and function, with no line numbers in it", () => {
  const entry = { text: "event UNIT_AURA: Core/TestOnly.lua:4: attempt to compare   a secret value (scripts/lib/wow-world.lua:2915)", stack: "" };
  expect(findingOf(entry, readSource)).toBe("Core/TestOnly.lua outer: attempt to compare a secret value (scripts/lib/wow-world.lua)");
  const viaStack = { text: "attempt to index a secret value", stack: "[string \"@Modules/TestOnly.lua\"]: in Modules/TestOnly.lua:10" };
  expect(findingOf(viaStack, readSource)).toBe("Modules/TestOnly.lua M.Field: attempt to index a secret value");
  expect(findingOf({ text: "wow-world.lua:7: TEST-ONLY nowhere" }, readSource)).toBe("(no addon line) wow-world.lua: TEST-ONLY nowhere");
});

it("a pass's findings are the errors the calm pass did not have, each once and sorted", () => {
  // An error at a line of the TEST-ONLY file.
  const at = (line, what) => ({ text: `Core/TestOnly.lua:${line}: ${what}`, stack: "" });
  const calm = [at(3, "calm trouble")];
  const caught = [at(10, "z hidden"), at(4, "calm trouble"), at(5, "a hidden"), at(2, "a hidden")];
  expect(passFindings(caught, calm, readSource)).toEqual(["Core/TestOnly.lua M.Field: z hidden", "Core/TestOnly.lua outer: a hidden"]);
});

it("a baseline is judged both ways: what is new, and what it still lists that is gone", () => {
  expect(judgeBaseline(["a", "b"], ["b", "c"])).toEqual({ fresh: ["c"], fixed: ["a"] });
  expect(judgeBaseline([], [])).toEqual({ fresh: [], fixed: [] });
});
