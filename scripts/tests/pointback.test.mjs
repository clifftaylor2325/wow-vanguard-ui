// pointback: Point back (Modules/PointBack.lua), hovering an options row lights the frames it changes, in the
// TEST-ONLY headless client.

import { expect, it } from "vitest";
import { createAddon } from "../lib/lua-harness.mjs";
import { loggedIn, SETUP_DONE, setCombat } from "./helpers.mjs";
import { lifecycleCases } from "./lifecycle-helpers.mjs";

const PB = 'ns.GetModule("PointBack")';

// Runs a script ("OnEnter", "OnLeave") of the first built options row that passes a Lua test of its row (`row`);
// false when none is built.
const hover = (addon, test, script = "OnEnter") => addon.eval(`for _, w in ipairs(__wfgStub.frames) do
  local row = w.source
  if type(row) == "table" and w:IsVisible() and (${test}) then w:GetScript("${script}")(w) return true end end return false`);

// The outlines lit now, as the keys of the movers whose frames they cover (placed on UIParent, not anchored to them).
const lit = (addon) => addon.eval(`local out, R = {}, ns.Layout.FrameRect
  local function same(a, b) return a and b and math.abs(a.left - b.left) < 0.5 and math.abs(a.bottom - b.bottom) < 0.5
    and math.abs(a.w - b.w) < 0.5 and math.abs(a.h - b.h) < 0.5 end
  for _, f in ipairs(${PB}.outlines) do
    if f:IsShown() then
      assert(select(2, f:GetPoint(1)) == UIParent, "placed on UIParent")
      for _, m in ipairs(ns.MoverList()) do if same(R(ns.MoverFrame(m.key)), R(f)) then out[#out + 1] = m.key end end end end
  table.sort(out) return table.concat(out, ",")`);

lifecycleCases("PointBack", (saved = "") => {
  const addon = createAddon({ savedVariables: SETUP_DONE + saved });
  addon.login();
  addon.advance(1);
  return addon;
});

it("point back: hovering a module's switch on the Modules page lights its frames, and leaving puts them away", () => {
  const addon = loggedIn();
  addon.eval('ns.Options.Show("modules")');
  expect(hover(addon, 'row[1] == "module" and row[7] == "Minimap"'), "the Minimap row is built").toBe(true);
  expect(lit(addon), "the minimap lights").toBe("minimap");
  hover(addon, 'row[1] == "module" and row[7] == "Minimap"', "OnLeave");
  expect(lit(addon), "put away").toBe("");
});

it("point back: a setting's row lights its module's frames that show, and a row about nothing on screen lights nothing", () => {
  const addon = loggedIn();
  addon.eval('ns.Options.Show("map")');
  expect(hover(addon, `select(1, ns.Options.SettingOf(ns.Options.GetterOf(row))) == "Minimap"`), "a Minimap setting").toBe(true);
  expect(lit(addon)).toBe("minimap");
  addon.eval('ns.Options.Show("modules")');
  expect(lit(addon), "the window's page changed under the mouse: put away").toBe("");
  hover(addon, 'row[1] == "module" and row[7] == "Merchant"');
  expect(lit(addon), "Merchant places nothing").toBe("");
  addon.eval("ns.MoverFrame('minimap'):Hide()");
  hover(addon, 'row[1] == "module" and row[7] == "Minimap"');
  expect(lit(addon), "a hidden frame does not light").toBe("");
});

it("point back: nothing lights in a fight or while the module is off, and a fight puts the outlines away", () => {
  const addon = loggedIn();
  addon.eval('ns.Options.Show("modules")');
  hover(addon, 'row[1] == "module" and row[7] == "Minimap"');
  expect(lit(addon)).toBe("minimap");
  addon.fire("PLAYER_REGEN_DISABLED");
  setCombat(addon, true);
  expect(lit(addon), "the fight put them away").toBe("");
  hover(addon, 'row[1] == "module" and row[7] == "Minimap"');
  expect(lit(addon), "none in the fight").toBe("");
  setCombat(addon, false);
  addon.eval('ns.SetModuleEnabled("PointBack", false)');
  hover(addon, 'row[1] == "module" and row[7] == "Minimap"');
  expect(lit(addon), "none while off").toBe("");
});

it("point back: moving onto a row's own control keeps the frames lit, leaving the control off the row puts them away", () => {
  const addon = loggedIn();
  addon.eval('ns.Options.Show("map")');
  const test = `select(1, ns.Options.SettingOf(ns.Options.GetterOf(row))) == "Minimap" and select("#", w:GetChildren()) > 0`;
  expect(hover(addon, test), "a Minimap row with a control").toBe(true);
  addon.eval(`for _, w in ipairs(__wfgStub.frames) do local row = w.source
    if type(row) == "table" and w:IsVisible() and (${test}) then TEST_ONLY_Row = w return end end`);
  addon.eval("TEST_ONLY_Row.__mouseOver = true; TEST_ONLY_Row:GetScript('OnLeave')(TEST_ONLY_Row)");
  expect(lit(addon), "the mouse is still on the row").toBe("minimap");
  addon.eval("TEST_ONLY_Row.__mouseOver = false; local c = TEST_ONLY_Row:GetChildren(); c:GetScript('OnLeave')(c)");
  expect(lit(addon), "off the row").toBe("");
});

it("point back: a frame the client can't place lights nothing", () => {
  const addon = loggedIn();
  addon.eval('ns.Options.Show("modules")');
  addon.eval("local f = ns.MoverFrame('minimap'); f.GetLeft = function() return nil end");
  hover(addon, 'row[1] == "module" and row[7] == "Minimap"');
  expect(lit(addon)).toBe("");
});

it("point back: a row's parts keep the mouse they had, so a click on a switch's track still reaches its row", () => {
  const addon = loggedIn();
  // Every row part's mouse ("clicks,motion") just before the row's hover is watched, against after it.
  addon.eval(`local watch = ns.Options.WatchHover
    TEST_ONLY_Changed, TEST_ONLY_Parts = {}, 0
    local function mouse(c) return tostring(c:IsMouseClickEnabled()) .. "," .. tostring(c:IsMouseMotionEnabled()) end
    ns.Options.WatchHover = function(w, row)
      local before = {}
      for _, c in ipairs(w.GetChildren and { w:GetChildren() } or {}) do before[c] = mouse(c) end
      watch(w, row)
      for c, was in pairs(before) do
        TEST_ONLY_Parts = TEST_ONLY_Parts + 1
        if mouse(c) ~= was then TEST_ONLY_Changed[#TEST_ONLY_Changed + 1] = c:GetObjectType() .. " " .. was .. " -> " .. mouse(c) end
      end
    end`);
  for (const page of ["general", "modules", "map", "clickcast", "feedback"]) addon.eval(`ns.Options.Show("${page}")`);
  expect(addon.eval("return TEST_ONLY_Parts"), "rows with parts were built").toBeGreaterThan(100);
  expect(addon.eval('return table.concat(TEST_ONLY_Changed, "; ")'), "no part's mouse changed").toBe("");
});

it("point back: hooking a part keeps out of a part whose mouse is secret, one the client refuses, and a protected one in a fight", () => {
  const addon = loggedIn();
  // Hooks OnLeave on a new plain frame after a Lua `setup` of it: "<hooked> <clicks on afterwards>".
  const hook = (setup) => addon.eval(`local f = CreateFrame("Frame", nil, UIParent)
    ${setup}
    local ok = ns.HookKeepingMouse(f, "OnLeave", function() end)
    return tostring(ok) .. " " .. tostring(f:IsMouseClickEnabled())`);
  expect(hook(""), "a plain part: hooked, its mouse still off").toBe("true false");
  expect(hook("f.IsMouseClickEnabled = function() return { __secret = true } end").startsWith("false "), "a secret mouse: not hooked").toBe(true);
  expect(hook('f.HookScript = function() error("refused") end'), "a refused hook: not hooked, no error").toBe("false false");
  setCombat(addon, true);
  expect(hook("f.IsProtected = function() return true, true end"), "a protected part in a fight keeps what the hook gave it").toBe("true true");
  setCombat(addon, false);
});
