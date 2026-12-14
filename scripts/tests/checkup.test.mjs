// checkup: Check my setup on General → Common problems (Core/OptionsCheckup.lua), Vanguard's real Lua in the TEST-ONLY
// headless client (scripts/lib/lua-harness.mjs): the button runs the checks, the tab lists only what they found, each
// with its fix, and a click runs that fix.

import { expect, it } from "vitest";
import { CLICK_LUA, expectErrors, loggedIn } from "./helpers.mjs";

// The found rows on screen: { problem, fix name } each.
const foundRows = (addon) => Object.values(addon.eval(`local out = {}
  for _, w in ipairs(__wfgStub.frames) do if w.source and w.source[1] == "fix" and w.source.open and w:IsVisible() then out[#out + 1] = { w.label:GetText(), w.fix:GetText() } end end
  return out`));

// Clicks the found row whose problem is `problem`.
const clickFound = (addon, problem) => addon.eval(`for _, w in ipairs(__wfgStub.frames) do
  if w.source and w.source.open and w.source[2] == ${JSON.stringify(problem)} and w:IsVisible() then w:GetScript("OnClick")(w, "LeftButton") return end end`);

// Opens Common problems and presses Check my setup.
const check = (addon) => {
  addon.slash("fix");
  addon.eval('__click("Check my setup")');
};

// Lua: the first two movable frames that show, a and b.
const TWO = "local shown = {} for _, m in ipairs(ns.MoverList()) do local f = ns.MoverFrame(m.key) if f and f:IsVisible() then shown[#shown + 1] = { f = f, label = m.label } end end local a, b = shown[1], shown[2]";

it("check-up: with nothing wrong it says so; the list waits for the first press", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.slash("fix");
  expect(addon.texts("Nothing found: your setup looks fine.").length, "nothing listed before the check").toBe(0);
  addon.eval('__click("Check my setup")');
  expect(addon.texts("Nothing found: your setup looks fine.").length, "after it, all is well").toBe(1);
});

it("check-up: two overlapping frames and one off screen are found, and Move frames unlocks them", () => {
  const addon = loggedIn(CLICK_LUA);
  const names = addon.eval(`${TWO}
    a.f:ClearAllPoints() a.f:SetPoint("CENTER", UIParent, "CENTER", 0, 0)
    b.f:ClearAllPoints() b.f:SetPoint("CENTER", UIParent, "CENTER", a.f:GetWidth() / 2, 0)
    return { a.label, b.label }`);
  check(addon);
  expect(foundRows(addon)[0], "the two named, with their fix").toEqual([`${names[0]} and ${names[1]} overlap`, "Move frames"]);
  addon.eval(`${TWO} a.f:ClearAllPoints() a.f:SetPoint("CENTER", UIParent, "CENTER", -5000, 0)`);
  check(addon);
  expect(foundRows(addon).map((r) => r[0]), "a frame off the screen").toContain(`${names[0]} is partly off screen`);
  clickFound(addon, `${names[0]} is partly off screen`);
  expect(addon.eval("return ns.Unlocked()"), "Move frames unlocks them").toBe(true);
});

it("check-up: each check found names its fix, and a click runs it", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval(`ns.Setup.OfferFit = function() return true end
    ns.GetModule("Coexist").Pending = function() return { { what = "bags" } } end
    ns.LoudErrorCount = function() return 2 end
    ns.paused = { { where = "TEST-ONLY", count = 10 } }
    ns.Options.ReloadWaiting = function() return { "Chat" } end`);
  check(addon);
  expect(foundRows(addon), "every finding with its fix").toEqual([
    ["Your UI is larger than this screen needs", "Fit my screen"],
    ["Another addon also draws bags", "Choose"],
    ["2 errors caught this session", "Show errors"],
    ["1 parts paused after errors", "Resume"],
    ["Some changes wait for a reload", "Reload"],
  ]);
  expect(addon.eval("for _, w in ipairs(__wfgStub.frames) do if w.source and w.source[1] == 'subhead' and w.source[2] == '5 things found' and w:IsVisible() then return true end end return false"), "how many, over them").toBe(true);
  clickFound(addon, "Some changes wait for a reload");
  expect(addon.eval("return Vanguard_Reload:IsShown() and Vanguard_Reload.title:GetText()"), "Reload offers the reload, naming what waits").toMatch(/^Waiting for a reload: Chat/);
  clickFound(addon, "1 parts paused after errors");
  expect(addon.eval("return #ns.paused"), "Resume runs them again").toBe(0);
  addon.slash("fix");
  clickFound(addon, "Another addon also draws bags");
  expect(addon.eval("return ns.Options.current"), "Choose opens the Modules page").toBe("modules");
  addon.slash("fix");
  clickFound(addon, "Your UI is larger than this screen needs");
  expect(addon.eval("local marked for _, w in ipairs(__wfgStub.frames) do if w.found and w.found == Vanguard_Options.found and w.found:IsShown() then marked = w.caption end end return { ns.Options.current, marked or 'none' }"),
    "Fit my screen's row, on General, marked").toEqual(["general", "Fit my screen"]);
  addon.slash("fix");
  addon.eval("SlashCmdList.VANGUARD = function(m) __ran = m end");
  clickFound(addon, "2 errors caught this session");
  expect(addon.eval("return __ran"), "Show errors opens /vg errors").toBe("errors");
});

it("check-up: bar buttons that hold something but have no key are counted, and the fix only opens key setup's page", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.world.setAction(1, { id: 133 });
  addon.world.setAction(2, { id: 116 });
  addon.eval("__wfgStub.world.bindings = {}");
  addon.advance(0.5);
  check(addon);
  const row = foundRows(addon).find((r) => / bar buttons have no key$/.test(r[0]));
  expect(row, "counted, with Key setup as the fix").toEqual(["2 bar buttons have no key", "Key setup"]);
  clickFound(addon, row[0]);
  expect([addon.eval("return ns.Options.current"), addon.eval("return __wfgStub.world.bindings")], "the bar page, and nothing bound").toEqual(["actionbars", {}]);
});

it("check-up: a check that fails is skipped and kept in the errors", () => {
  expectErrors(/^check my setup: eval:\d+: TEST-ONLY check failure$/);
  const addon = loggedIn(CLICK_LUA);
  addon.eval('table.insert(ns.Checkup.CHECKS, 1, function() error("TEST-ONLY check failure") end) ns.Checkup.Run()');
  expect(addon.eval("return #ns.Checkup.found"), "the rest still ran, and its own failure is not a finding").toBe(0);
  addon.eval("ns.Checkup.Run()");
  expect(addon.eval("local out = {} for i, f in ipairs(ns.Checkup.found) do out[i] = f[1] end return out"), "the next check-up lists that error").toEqual(["1 errors caught this session"]);
});
