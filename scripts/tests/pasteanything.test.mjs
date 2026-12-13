// pasteanything: Paste anything (Core/PasteAnything.lua), Vanguard's real Lua in the TEST-ONLY headless client
// (scripts/lib/lua-harness.mjs): the import box sends a click-casting list, a talent plan or a weights string to that
// feature's own import, says so when the feature is off or missing, and opens Safe try on anything else.

import { expect, it } from "vitest";
import { CLICK_LUA, chatHas, loggedIn } from "./helpers.mjs";

// Pastes text into /vg import's box and presses Import.
const paste = (addon, text) => {
  addon.slash("import");
  addon.eval(`Vanguard_TextEdit:SetText(${JSON.stringify(text)}) Vanguard_TextDialog.primary:GetScript("OnClick")(Vanguard_TextDialog.primary)`);
};

// A logged-in client whose three feature imports only note what reached them.
const ready = () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval(`__got = {}
    for _, name in ipairs({ "ClickCast", "TalentPlanner", "Upgrades" }) do
      ns.GetModule(name).ImportText = function(text) table.insert(__got, name) end
    end`);
  return addon;
};

// Whether Safe try's panel is open.
const safeTryShown = (addon) => addon.eval("return Vanguard_SafeTryDialog ~= nil and Vanguard_SafeTryDialog:IsShown()");

it("paste anything: each feature's string goes to that feature's import, and Safe try stays shut", () => {
  const addon = ready();
  paste(addon, addon.eval("return ns.Serialize.Encode('clickcast', { bindings = {} })"));
  paste(addon, addon.eval("return ns.Serialize.Encode('talents', { ranks = {} })").replace(/^VG1:/, "FUI1:"));
  paste(addon, ` ${addon.eval("return ns.Serialize.Encode('weights', { kind = 'TEST-ONLY', weights = {} })")}`);
  addon.eval("ns.UpgradeStrings.Parse = function() return { weights = {} } end");
  paste(addon, "TEST-ONLY guide string");
  expect(addon.eval("return __got"), "click casting, talents (an old header too), weights, a guide site's weights").toEqual(["ClickCast", "TalentPlanner", "Upgrades", "Upgrades"]);
  expect(safeTryShown(addon), "no Safe try for them").toBe(false);
});

it("paste anything: a feature that is off, or that this client lacks, says so; a profile string still opens Safe try", () => {
  const addon = ready();
  addon.eval("local live = ns.ModuleLive ns.ModuleLive = function(name) return name ~= 'Upgrades' and live(name) end");
  paste(addon, addon.eval("return ns.Serialize.Encode('weights', { kind = 'TEST-ONLY', weights = {} })"));
  expect(chatHas(addon, /That is a Gear upgrades string: switch Gear upgrades on \(\/vg > Modules\) to import it\./), "off").toBeTruthy();
  addon.eval("ns.PasteAnything.SCOPES.testonly = 'TEST-ONLY missing'");
  paste(addon, "VG1:testonly:abcd:xyz");
  expect(chatHas(addon, /That string is for a part of Vanguard this client doesn't have\./), "missing").toBeTruthy();
  expect(addon.eval("return #__got"), "nothing imported").toBe(0);
  paste(addon, addon.eval("return ns.ExportProfile({ 'RaidFrames' })"));
  expect(safeTryShown(addon), "a profile string: Safe try").toBe(true);
});
