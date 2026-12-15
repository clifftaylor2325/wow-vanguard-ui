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

it("point back: a row's plain parts keep taking no mouse, so a click on a switch's track still reaches its row", () => {
  const addon = loggedIn();
  addon.eval('ns.Options.Show("modules")');
  // Each built row's switch track and own-switch note box, as "clicks,motion" of its mouse.
  const parts = addon.eval(`local out = {}
    for _, w in ipairs(__wfgStub.frames) do
      if type(w.source) == "table" and w:IsVisible() then
        for _, key in ipairs({ "track", "ownSwitchBox" }) do
          local part = w[key]
          if part and part.GetObjectType and part:GetObjectType() == "Frame" then out[#out + 1] = tostring(part:IsMouseClickEnabled()) .. "," .. tostring(part:IsMouseMotionEnabled()) end
        end
      end
    end
    return table.concat(out, " ")`);
  expect(parts.length, "rows with a track or a note box were built").toBeGreaterThan(0);
  expect(parts.split(" ").filter((p) => p !== "false,false"), "no part took the mouse").toEqual([]);
});
