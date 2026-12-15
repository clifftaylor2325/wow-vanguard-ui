// blackout-harness: the TEST-ONLY blackout itself (scripts/lib/wow-blackout.lua), on a plan written for these cases:
// a call the plan names answers the addon's code with secrets while one of its marks is blacked out, item by item as
// the plan marks them, and the game's and the tests' code with the plain values; a blacked-out event reaches the
// addon's frames with its payload hidden and the game's as fired; and the storm's drivers keep going past an error.
// scripts/tests/blackout.test.mjs is the run on the real plan, from Blizzard's docs.

import { expect, it } from "vitest";
import { blackoutPlanLua } from "../lib/blackout.mjs";
import { createAddon } from "../lib/lua-harness.mjs";

// TEST-ONLY calls for the plan below, defined as the client's would be, before the plan is taken.
const CLIENT = `
  function TestOnlyRead() return 5, "TEST-ONLY", true, nil, 7 end
  C_TestOnly = {
    GetInfo = function() return { id = 3, name = "TEST-ONLY", points = { 1, 2 }, frame = UIParent, onClick = print } end,
    GetList = function() return setmetatable({ 4, 5 }, { __index = { tagged = true } }) end,
    GetPlain = function() return 9 end,
  }
`;

// A plan item.
const item = (hide, type = "number", inner = null) => ({ hide, type, inner });

// The plan: one global with a plain return among hidden ones, a structure, a list, a call the world lacks, a
// namespace it lacks, and two events.
const PLAN = {
  functions: {
    TestOnlyRead: { marks: ["SecretTestOnlyA"], returns: [item(true), item(true, "string"), item(false, "bool"), item(true), item(true)] },
    "C_TestOnly.GetInfo": { marks: ["SecretTestOnlyB"], returns: [item(true, "TestOnlyInfo")] },
    "C_TestOnly.GetList": { marks: ["SecretTestOnlyA", "SecretTestOnlyB"], returns: [item(true, "table", "number")] },
    "C_TestOnly.GetMissing": { marks: ["SecretTestOnlyA"], returns: [item(true)] },
    "C_TestOnlyGone.Get": { marks: ["SecretTestOnlyA"], returns: [item(true)] },
  },
  events: {
    TEST_ONLY_EVENT: { marks: ["SecretTestOnlyA"], payload: [item(false, "UnitToken"), item(true), item(true, "TestOnlyInfo")] },
    UNIT_HEALTH: { marks: ["SecretTestOnlyB"], payload: [item(false, "UnitToken")] },
  },
  structures: { TestOnlyInfo: { id: item(false), name: item(true, "string"), points: item(true, "table", "number"), frame: item(true), onClick: item(true) } },
};

// A client with the TEST-ONLY calls and the plan taken.
const blackedOut = () => createAddon({ client: CLIENT, blackout: blackoutPlanLua(PLAN) });

// Runs Lua as if it were a line of one of the addon's files (Modules/TEST-ONLY.lua), and returns its result.
const asAddon = (addon, lua) => addon.eval(`return assert(loadstring(${JSON.stringify(lua)}, "@Modules/TEST-ONLY.lua"))()`);

// How the addon's code gets each of a call's values: "hidden", "plain" or "nil", in order.
const readAs = (addon, call) => Object.values(asAddon(addon, `local out, n = {}, select("#", ${call}) local v = { ${call} }
  for i = 1, n do
    if issecretvalue(v[i]) then out[i] = "hidden" elseif v[i] == nil then out[i] = "nil" else out[i] = "plain" end
  end
  return out`));

// Blacks out marks.
const blackout = (addon, ...marks) => addon.eval(`__wfgWorld.blackout({ ${marks.map((m) => JSON.stringify(m)).join(", ")} })`);

it("a planned call answers the addon's code with secrets only while one of its marks is blacked out, and other code always plainly", () => {
  const addon = blackedOut();
  const PLAIN = ["plain", "plain", "plain", "nil", "plain"];
  expect(readAs(addon, "TestOnlyRead()"), "nothing blacked out: plain").toEqual(PLAIN);
  blackout(addon, "SecretTestOnlyA");
  expect(readAs(addon, "TestOnlyRead()"), "its mark blacked out: each item as the plan marks it, the plain one plain, the nil a nil").toEqual(["hidden", "hidden", "plain", "nil", "hidden"]);
  const plain = addon.eval("local a, b, c, d, e = TestOnlyRead() return { a, b, c, d == nil, e }");
  expect(plain, "the tests' code still reads the plain values").toEqual([5, "TEST-ONLY", true, true, 7]);
  expect(readAs(addon, "C_TestOnly.GetPlain()"), "a call the plan does not name is never hidden").toEqual(["plain"]);
  blackout(addon, "SecretTestOnlyB");
  expect(readAs(addon, "TestOnlyRead()"), "another mark blacked out: plain again").toEqual(PLAIN);
  blackout(addon, "all");
  expect(readAs(addon, "TestOnlyRead()")[0], "all: every mark").toBe("hidden");
  addon.eval("__wfgWorld.blackout()");
  expect(readAs(addon, "TestOnlyRead()"), "no list lifts it").toEqual(PLAIN);
});

it("a structure is hidden field by field, a list item by item, and a widget, a function and the table's own metatable are left alone", () => {
  const addon = blackedOut();
  blackout(addon, "SecretTestOnlyB");
  const info = asAddon(addon, `local t = C_TestOnly.GetInfo()
    return { table = issecretvalue(t), id = t.id, name = issecretvalue(t.name), points = issecretvalue(t.points), point = issecretvalue(t.points[2]), frame = t.frame == UIParent, onClick = t.onClick == print }`);
  expect(info, "the table is a plain one; its never-hidden field is plain and the rest are secrets, a list's items each").toEqual({ table: false, id: 3, name: true, points: false, point: true, frame: true, onClick: true });
  expect(addon.eval("return C_TestOnly.GetInfo().name"), "the world's own table is not the one that was hidden").toBe("TEST-ONLY");
  const list = asAddon(addon, "local t = C_TestOnly.GetList() return { issecretvalue(t[1]), issecretvalue(t[2]), t.tagged }");
  expect(list, "a list's items are hidden and its metatable is kept").toEqual([true, true, true]);
  expect(asAddon(addon, "local ok, err = pcall(function() return C_TestOnly.GetList()[1] + 1 end) return err"), "arithmetic on a hidden item raises, as in game")
    .toBe("Modules/TEST-ONLY.lua:1: attempt to use a secret value");
});

it("the calls the world does not model are listed, and the ones the addon's code was given hidden are remembered", () => {
  const addon = blackedOut();
  expect(Object.values(addon.eval("return __wfgWorld.blackoutMissing")), "a missing function and a missing namespace, sorted").toEqual(["C_TestOnly.GetMissing", "C_TestOnlyGone.Get"]);
  blackout(addon, "all");
  addon.eval("TestOnlyRead()");
  expect(addon.eval("return next(__wfgWorld.blackoutReached)"), "a call from the tests' code reaches nothing").toBe(null);
  asAddon(addon, "TestOnlyRead()");
  expect(Object.keys(addon.eval("return __wfgWorld.blackoutReached")), "a call from the addon's code does").toEqual(["TestOnlyRead"]);
});

// Lua that makes an addon frame and a game frame listen for the two events and keep what each was handed.
const LISTENERS = `
  __got = { addon = {}, game = {} }
  local function listen(frame, into)
    frame:RegisterEvent("TEST_ONLY_EVENT")
    frame:RegisterUnitEvent("UNIT_HEALTH", "player")
    frame:SetScript("OnEvent", function(_, event, unit, amount, info) into[#into + 1] = { event = event, unit = unit, amount = amount, info = info } end)
  end
  listen(assert(loadstring("return CreateFrame('Frame')", "@Modules/TEST-ONLY.lua"))(), __got.addon)
  listen(CreateFrame("Frame"), __got.game)
`;

// What a listener was handed last, read by the tests' code: whether each item was hidden, and the plain unit.
const lastGot = (addon, who) => addon.eval(`local g = __got.${who}[#__got.${who}]
  return g and { n = #__got.${who}, event = g.event, unit = g.unit, amount = issecretvalue(g.amount), name = g.info and issecretvalue(g.info.name), id = g.info and g.info.id }`);

it("a blacked-out event hides its payload from the addon's frames, item by item, and not from the game's", () => {
  const addon = blackedOut();
  addon.eval(LISTENERS);
  addon.fire("TEST_ONLY_EVENT", "player", 12, { id: 3, name: "TEST-ONLY" });
  expect(lastGot(addon, "addon"), "nothing blacked out: as fired").toEqual({ n: 1, event: "TEST_ONLY_EVENT", unit: "player", amount: false, name: false, id: 3 });
  blackout(addon, "SecretTestOnlyA");
  addon.fire("TEST_ONLY_EVENT", "player", 12, { id: 3, name: "TEST-ONLY" });
  expect(lastGot(addon, "addon"), "the addon's frame: the unit plain, the number and the structure's hidden field secrets").toEqual({ n: 2, event: "TEST_ONLY_EVENT", unit: "player", amount: true, name: true, id: 3 });
  expect(lastGot(addon, "game"), "the game's frame: as fired").toEqual({ n: 2, event: "TEST_ONLY_EVENT", unit: "player", amount: false, name: false, id: 3 });
  expect(Object.keys(addon.eval("return __wfgWorld.blackoutReached")), "the event counts as reached").toEqual(["TEST_ONLY_EVENT"]);
});

it("a blacked-out unit event still goes only to the frames registered for its unit", () => {
  const addon = blackedOut();
  addon.eval(LISTENERS);
  blackout(addon, "SecretTestOnlyB");
  addon.fire("UNIT_HEALTH", "target");
  expect(lastGot(addon, "addon"), "another unit's event reaches neither frame").toBe(null);
  addon.fire("UNIT_HEALTH", "player");
  expect([lastGot(addon, "addon").unit, lastGot(addon, "game").unit], "the player's reaches both").toEqual(["player", "player"]);
});

it("the storm's drivers keep an escaped error and go on: events, frames and the mouse", () => {
  const addon = blackedOut();
  addon.eval(`__ran = {}
    local f = assert(loadstring("return CreateFrame('Frame', 'TestOnlyStormFrame', UIParent)", "@Modules/TEST-ONLY.lua"))()
    f:SetSize(10, 10) f:SetPoint("CENTER") f:RegisterEvent("TEST_ONLY_EVENT")
    f:SetScript("OnEvent", function() __ran.event = true error("TEST-ONLY event error", 0) end)
    f:SetScript("OnUpdate", function() __ran.updates = (__ran.updates or 0) + 1 error(__wfgWorld.secret("hidden"), 0) end)
    f:SetScript("OnEnter", function() __ran.entered = true end)
    local hidden = assert(loadstring("return CreateFrame('Frame', nil, UIParent)", "@Modules/TEST-ONLY.lua"))()
    hidden:SetScript("OnEnter", function() __ran.hiddenEntered = true end) hidden:Hide()
    CreateFrame("Frame", "TestOnlyGameFrame", UIParent):RegisterEvent("TEST_ONLY_GAME_EVENT")`);
  const events = Object.values(addon.eval("return __wfgWorld.addonEvents()"));
  expect([events.includes("TEST_ONLY_EVENT"), events.includes("TEST_ONLY_GAME_EVENT"), events.includes("PLAYER_LOGIN")], "the events the addon's frames listen for (its own core's too), not the game's").toEqual([true, false, true]);
  expect(events, "sorted").toEqual([...events].sort());
  addon.eval('__wfgWorld.stormFire("TEST_ONLY_EVENT") __wfgWorld.stormAdvance(0.5, 0.25) __wfgWorld.stormHover()');
  expect(addon.eval("return __ran"), "the event ran, two frames passed, the mouse met the shown frame and not the hidden one").toEqual({ event: true, updates: 2, entered: true });
  expect(Object.values(addon.eval("return __wfgWorld.escaped")), "each escaped error is kept, a hidden message by name").toEqual(["TEST-ONLY event error", "(a hidden error message)", "(a hidden error message)"]);
  expect(addon.eval("return __wfgStub.hovered"), "the mouse ends off every frame").toBe(null);
});
