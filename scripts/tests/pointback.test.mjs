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

// The outlines lit now, as the names of the frames they sit on (the mover's key when the frame has none).
const lit = (addon) => addon.eval(`local out = {}
  for _, f in ipairs(${PB}.outlines) do
    if f:IsShown() then local _, to = f:GetPoint(1)
      for _, m in ipairs(ns.MoverList()) do if ns.MoverFrame(m.key) == to then out[#out + 1] = m.key end end end end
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
