// fightcore: modules asleep in fights (Core/ModuleScope.lua "Asleep in a fight", Core/Modules.lua, docs/design/
// MODULE-LIFECYCLE.md 2.11), with TEST-ONLY modules registered before login and the real modules that sleep, in the
// TEST-ONLY headless client.

import fs from "node:fs";
import { expect, it } from "vitest";
import { createAddon } from "../lib/lua-harness.mjs";
import { fightMap } from "../lib/fight-core.mjs";
import { HEAVY, modulesOffLua } from "../lib/login-scope.mjs";
import { SETUP_DONE, chatHas, expectErrors, setCombat } from "./helpers.mjs";

// Runs Lua as a file of the addon's (the taint rules count its frames as the addon's, as a module's are).
const asAddon = (addon, lua) => addon.eval(`assert(loadstring(${JSON.stringify(`local ADDON, ns = ...\n${lua}`)}, "@Modules/TEST-ONLY.lua"))("Vanguard", ns)`);

// TEST-ONLY TestAsleep (asleep in fights) and TestAwake (the default), each counting into __fc.calls[name] what reaches
// it through its scope: an event, a unit event, a ticker job, a gate on a TEST-ONLY hook list (__fc.hooks[name]),
// PLAYER_LOGOUT, and timers. TestAsleep's Woke keeps what it missed in __fc.woke.
const MODULES = `
  __fc = { calls = { TestAsleep = {}, TestAwake = {} }, hooks = {}, woke = {}, timers = {} }
  local function count(name, what) local c = __fc.calls[name] c[what] = (c[what] or 0) + 1 end
  local function mod(name, def)
    local m = ns.Module(name, def)
    function m.Enable(_, scope)
      m.scope = scope
      scope:On("BAG_UPDATE_DELAYED", function(_, arg) count(name, "event") __fc.last = arg end)
      scope:On("PLAYER_LOGOUT", function() count(name, "logout") end)
      scope:OnUnit("UNIT_INVENTORY_CHANGED", function() count(name, "unit") end, "player")
      scope:Every(name .. " tick", 0.5, function() count(name, "tick") end)
      scope:Gate("hook", function() count(name, "gate") end, function(gate) __fc.hooks[name] = gate end)
    end
    return m
  end
  local A = mod("TestAsleep", { defaults = { mark = 7 }, live = true, fight = "asleep" })
  function A.Woke(settings, missed) table.insert(__fc.woke, { mark = settings.mark, missed = missed }) end
  mod("TestAwake", { defaults = {}, live = true })
`;

// The addon logged in with the heavy modules off and the TEST-ONLY modules registered; `extra` Lua runs as an addon
// file before login.
function fightAddon(extra = MODULES, saved = "") {
  const addon = createAddon({ savedVariables: SETUP_DONE + modulesOffLua(HEAVY) + saved });
  asAddon(addon, extra);
  addon.login();
  return addon;
}

// Fires each thing the TEST-ONLY modules listen to, lets a second pass, and gives each module's counts (emptied).
function poke(addon) {
  addon.eval("__fc.calls = { TestAsleep = {}, TestAwake = {} } __fc.hooks.TestAsleep() __fc.hooks.TestAwake()");
  addon.fire("BAG_UPDATE_DELAYED", 3);
  addon.fire("UNIT_INVENTORY_CHANGED", "player");
  addon.advance(1);
  return addon.eval("return __fc.calls");
}

it("fight core: out of a fight a module asleep in fights runs as any other", () => {
  const counts = poke(fightAddon());
  expect(counts.TestAsleep).toEqual(counts.TestAwake);
  expect(counts.TestAsleep).toMatchObject({ event: 1, unit: 1, gate: 1 });
  expect(counts.TestAsleep.tick).toBeGreaterThanOrEqual(1);
});

it("fight core: in a fight nothing reaches a module asleep in fights; one awake in fights is untouched", () => {
  const addon = fightAddon();
  setCombat(addon, true);
  const counts = poke(addon);
  expect(counts.TestAsleep, "the event, the unit event, the ticker and the gate all wait").toEqual({});
  expect(counts.TestAwake).toMatchObject({ event: 1, unit: 1, gate: 1 });
  expect(addon.eval("return #__fc.woke"), "no Woke while the fight is on").toBe(0);
});

it("fight core: when the fight ends, Woke runs once with its settings and what it missed, with the first arguments", () => {
  const addon = fightAddon();
  setCombat(addon, true);
  poke(addon);
  addon.fire("BAG_UPDATE_DELAYED", 9);
  setCombat(addon, false);
  const woke = addon.eval("return __fc.woke");
  expect(woke.length).toBe(1);
  expect(woke[0].mark).toBe(7);
  expect(Object.keys(woke[0].missed).sort()).toEqual(["BAG_UPDATE_DELAYED", "UNIT_INVENTORY_CHANGED", "gate hook", "tick TestAsleep tick"]);
  expect(woke[0].missed.BAG_UPDATE_DELAYED, "the first time's arguments").toEqual({ n: 1, 1: 3 });
  expect(woke[0].missed.UNIT_INVENTORY_CHANGED).toEqual({ n: 1, 1: "player" });
  setCombat(addon, true);
  setCombat(addon, false);
  expect(addon.eval("return #__fc.woke"), "a fight that missed nothing calls no Woke").toBe(1);
  expect(poke(addon).TestAsleep, "after the fight it runs again").toMatchObject({ event: 1, unit: 1, gate: 1 });
});

it("fight core: PLAYER_LOGOUT is never held, so a reload in a fight still saves", () => {
  const addon = fightAddon();
  setCombat(addon, true);
  addon.fire("PLAYER_LOGOUT");
  expect(addon.eval("return __fc.calls.TestAsleep.logout")).toBe(1);
});

// TEST-ONLY TestTimers, asleep in fights: scope:After and scope:Soon, each counting into __fc.timers[key].
const TIMERS = `${MODULES}
  local T = ns.Module("TestTimers", { defaults = {}, live = true, fight = "asleep" })
  function T.Enable(_, scope) T.scope = scope end
  function T.Start(key, seconds)
    local fn = function() __fc.timers[key] = (__fc.timers[key] or 0) + 1 end
    if seconds then T.scope:After(key, seconds, fn) else T.scope:Soon(key, fn) end
  end
`;

it("fight core: a scope timer that comes due in a fight runs once when it ends; a stopped module's never runs", () => {
  const addon = fightAddon(TIMERS);
  const T = 'ns.GetModule("TestTimers")';
  addon.eval(`${T}.Start("after", 1) ${T}.Start("soon")`);
  addon.advance(1.5);
  expect(addon.eval("return __fc.timers"), "out of a fight both run").toEqual({ after: 1, soon: 1 });
  addon.eval(`__fc.timers = {} ${T}.Start("after", 1) ${T}.Start("soon") ${T}.Start("soon")`);
  setCombat(addon, true);
  addon.advance(1.5);
  expect(addon.eval("return __fc.timers"), "nothing in the fight").toEqual({});
  setCombat(addon, false);
  expect(addon.eval("return __fc.timers"), "each once when it ends").toEqual({ after: 1, soon: 1 });
  addon.eval(`__fc.timers = {} ${T}.Start("after", 1) ns.SetModuleEnabled("TestTimers", false)`);
  addon.advance(1.5);
  expect(addon.eval("return __fc.timers"), "a stopped module's timer does nothing").toEqual({});
});

it("fight core: without the client's timer a scope timer runs at once", () => {
  const addon = fightAddon(TIMERS);
  addon.eval('C_Timer = nil ns.GetModule("TestTimers").Start("after", 1)');
  expect(addon.eval("return __fc.timers.after")).toBe(1);
});

it("fight core: a module stopped while asleep misses nothing more, and its Woke does not run", () => {
  const addon = fightAddon();
  setCombat(addon, true);
  poke(addon);
  addon.eval('ns.SetModuleEnabled("TestAsleep", false)');
  setCombat(addon, false);
  expect(addon.eval('return { #__fc.woke, ns.ModuleLive("TestAsleep") }'), "the switch settles first, then nothing wakes").toEqual([0, false]);
});

it("fight core: a Woke that fails is reported and the others still wake", () => {
  const addon = fightAddon(`${MODULES}
    local B = ns.Module("TestBroken", { defaults = {}, live = true, fight = "asleep" })
    function B.Enable(_, scope) scope:On("BAG_UPDATE_DELAYED", function() end) end
    function B.Woke() error("TEST-ONLY woke fails") end`);
  expectErrors(/^woke TestBroken: Modules\/TEST-ONLY\.lua:\d+: TEST-ONLY woke fails$/);
  setCombat(addon, true);
  addon.fire("BAG_UPDATE_DELAYED", 1);
  setCombat(addon, false);
  expect(addon.eval("return #__fc.woke")).toBe(1);
});

it("fight core: fight = \"asleep\" on a module that isn't live is reported and it stays awake; so is any other value", () => {
  const addon = fightAddon(`${MODULES}
    ns.Module("TestReloadAsleep", { defaults = {}, reload = "TEST-ONLY", fight = "asleep" })
    ns.Module("TestOdd", { defaults = {}, live = true, fight = "sometimes" })`);
  expectErrors('module TestReloadAsleep: fight = asleep needs live = true and the value "asleep"; it stays awake', 'module TestOdd: fight = sometimes needs live = true and the value "asleep"; it stays awake');
  expect(addon.eval('return { ns.GetModule("TestReloadAsleep").fight == nil, ns.GetModule("TestOdd").fight == nil }')).toEqual([true, true]);
  expect(addon.eval("return ns.SleepingModules()")).toContain("TestAsleep");
  expect(addon.eval("return ns.SleepingModules()")).not.toContain("TestOdd");
});

// The real modules ---------------------------------------------------------------------------------------------------

// The addon's module sources as the scanner reads them.
const moduleSources = () => fs.readdirSync("Modules").filter((f) => f.endsWith(".lua")).map((f) => ({ file: `Modules/${f}`, src: fs.readFileSync(`Modules/${f}`, "utf8") }));

it("fight core: the modules the scanner reads as asleep are the ones the registry puts to sleep", () => {
  const addon = fightAddon();
  const running = addon.eval("return ns.SleepingModules()").filter((n) => !n.startsWith("Test"));
  expect([...fightMap(moduleSources()).sleeping].sort()).toEqual([...running].sort());
  expect(running.sort()).toEqual(["ChangeHistory", "LevelUpCard", "Merchant", "Places", "VendorMemory"]);
});

// A merchant who repairs, with one grey item in the bags and a window that is shown while __shown (TEST-ONLY).
const MERCHANT = `
  C_MerchantFrame = nil
  __repaired, __used, __shown = 0, {}, true
  CanMerchantRepair = function() return true end
  GetRepairAllCost = function() return 250, true end
  GetMoney = function() return 10000 end
  RepairAllItems = function() __repaired = __repaired + 1 end
  __bag = { { quality = 0 } }
  C_Container = { GetContainerNumSlots = function(bag) return bag == 0 and #__bag or 0 end,
    GetContainerItemInfo = function(bag, slot) return bag == 0 and __bag[slot] or nil end,
    UseContainerItem = function(_, slot) __used[#__used + 1] = slot __bag[slot] = nil end }
  MerchantFrame = { selectedTab = 1, IsShown = function() return __shown end }
`;

it("fight core: Merchant: a merchant opened in a fight repairs and sells junk when it ends, if still open", () => {
  const addon = fightAddon(MODULES);
  addon.eval(MERCHANT);
  setCombat(addon, true);
  addon.fire("MERCHANT_SHOW");
  addon.advance(1);
  expect(addon.eval("return { __repaired, #__used }"), "nothing in the fight").toEqual([0, 0]);
  setCombat(addon, false);
  addon.advance(1);
  expect(addon.eval("return { __repaired, #__used }"), "repaired and sold once it ended").toEqual([1, 1]);
  expect(chatHas(addon, /Repaired for/)).toBe(true);
});

it("fight core: Merchant: a merchant closed before the fight ends gets nothing", () => {
  const addon = fightAddon(MODULES);
  addon.eval(MERCHANT);
  setCombat(addon, true);
  addon.fire("MERCHANT_SHOW");
  addon.eval("__shown = false");
  addon.fire("MERCHANT_CLOSED");
  setCombat(addon, false);
  expect(addon.eval('return { __repaired, #__used, ns.GetModule("Merchant").open }')).toEqual([0, 0, false]);
});

it("fight core: Merchant: a buy running when the fight began, whose merchant closed in it, never resumes after it", () => {
  const addon = fightAddon(MODULES);
  addon.eval(MERCHANT);
  addon.eval('local MC = ns.GetModule("Merchant") MC.buying = { left = 5 } __run = MC.buying MC.open = true');
  setCombat(addon, true);
  addon.eval('ns.GetModule("Merchant").scope:After("merchant bulk", 0.2, function() __resumed = ns.GetModule("Merchant").buying ~= nil end)');
  addon.advance(1);
  addon.fire("MERCHANT_CLOSED");
  addon.fire("MERCHANT_SHOW");
  setCombat(addon, false);
  expect(addon.eval("return { __run.stopped == true, __resumed }"), "the close ended the buy before the held chunk ran").toEqual([true, false]);
});

it("fight core: when the fight ends Woke runs before the timers the fight held", () => {
  const addon = fightAddon(`${MODULES}\nlocal A = ns.GetModule("TestAsleep") function A.Woke() __fc.order = { "woke" } end`);
  addon.eval('ns.GetModule("TestAsleep").scope:After("late", 0.1, function() table.insert(__fc.order or {}, "timer") end)');
  setCombat(addon, true);
  addon.fire("BAG_UPDATE_DELAYED", 1);
  addon.advance(1);
  setCombat(addon, false);
  expect(addon.eval("return __fc.order")).toEqual(["woke", "timer"]);
});

it("fight core: Vendor memory reads a merchant opened in a fight when it ends; Change history looks once", () => {
  const addon = fightAddon(MODULES);
  addon.eval(`__reads, __looks = 0, 0
    ns.GetModule("VendorMemory").Record = function() __reads = __reads + 1 end
    ns.GetModule("ChangeHistory").Check = function() __looks = __looks + 1 end`);
  setCombat(addon, true);
  addon.fire("MERCHANT_SHOW");
  addon.fire("MERCHANT_UPDATE");
  addon.advance(3);
  expect(addon.eval("return { __reads, __looks }"), "nothing in the fight").toEqual([0, 0]);
  setCombat(addon, false);
  addon.advance(0.1);
  expect(addon.eval("return { __reads, __looks }"), "one read and one look as it ends").toEqual([1, 1]);
});
