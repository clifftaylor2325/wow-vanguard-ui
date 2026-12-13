// whatsthis: What's this? (Modules/WhatsThis.lua), pointing at a frame to see what it is and open its settings, in the
// TEST-ONLY headless client.

import { expect, it } from "vitest";
import { createAddon } from "../lib/lua-harness.mjs";
import { chatHas, loggedIn, SETUP_DONE, setCombat } from "./helpers.mjs";
import { lifecycleCases } from "./lifecycle-helpers.mjs";
import { pressEscape } from "./dialogs.mjs";

const WT = 'ns.GetModule("WhatsThis")';

// What the pointing shows now: the cover, the card's lines, and the frame the outline is pinned to.
const state = (addon) => addon.eval(`local c = Vanguard_WhatsThis
  if not c then return { shown = false } end
  local lines = {} for i, fs in ipairs(c.card.lines) do lines[i] = fs:GetText() end
  local _, to = c.outline:GetPoint(1)
  return { shown = c:IsShown(), card = c.card:IsShown(), outline = c.outline:IsShown(), lines = lines,
    on = to and to:GetName() or nil, hint = c.hint.text:GetText() }`);

// The mouse over a movable frame (by its mover key) and the ticker run.
const point = (addon, key) => {
  addon.eval(`ns.MoverFrame("${key}").__mouseOver = true`);
  addon.advance(0.1);
};

// Lua that makes a TEST-ONLY movable frame of a width, outside any module's start (so it has no owner).
const thing = (name, key, width = 50) => `local f = CreateFrame("Frame", "${name}", UIParent) f:SetSize(${width}, 50) f:SetPoint("CENTER")
  ns.Mover(f, "${key}", "TEST-ONLY ${key}", { "CENTER", "CENTER", 0, 0 })`;

// A game window Vanguard restyles (the TEST-ONLY client has none until a test makes one), open over the HUD.
const gameWindow = (addon) => addon.eval(`local f = CharacterFrame or CreateFrame("Frame", "CharacterFrame", UIParent)
  f:SetSize(300, 400) f:SetPoint("CENTER") f:Show() return "CharacterFrame"`);

// A logged-in character pointing (started with /vg what).
function pointing(extra = "") {
  const addon = loggedIn(extra);
  addon.slash("what");
  return addon;
}

lifecycleCases("WhatsThis", (saved = "") => {
  const addon = createAddon({ savedVariables: SETUP_DONE + saved });
  addon.login();
  addon.advance(1);
  return addon;
});

it("what's this: the button under General → Layout closes the options and covers the screen with its hint", () => {
  const addon = loggedIn();
  addon.eval('ns.Options.Show("general")');
  addon.eval(`${WT}.Start()`);
  const s = state(addon);
  expect(s.shown, "the cover is up").toBe(true);
  expect(s.hint).toMatch(/Point at anything/);
  expect(s.card, "no card over nothing").toBe(false);
  expect(addon.eval("return ns.Options.Frame():IsShown()"), "the options window went").toBe(false);
});

it("what's this: the options button runs it and is greyed while the module is off", () => {
  const addon = loggedIn();
  const row = addon.eval(`for _, page in ipairs(ns.Options.NavOrder()) do
    for _, row in ipairs(ns.Options.RowsOf(page)) do
      if row[1] == "button" and row[2] == ns.L["What's this?"] then row[3]() return { on = row[4](), why = row.why() } end
    end end`);
  expect(row.on).toBe(true);
  expect(row.why).toMatch(/Modules page/);
  expect(state(addon).shown).toBe(true);
});

it("what's this: an action bar under the pointer is outlined, named and said to be drawn by Action bars", () => {
  const addon = pointing();
  point(addon, "bar1");
  const s = state(addon);
  expect(s.outline && s.card).toBe(true);
  expect(s.on).toBe(addon.eval('return ns.MoverFrame("bar1"):GetName()'));
  expect(s.lines[0]).toBe("Action bar 1");
  expect(s.lines[1], "the Modules page's line for the part").toBe(addon.eval("return ns.Options.MODULE_INFO.ActionBars[2]"));
  expect(s.lines[2]).toBe("Drawn by Vanguard: Action bars.");
  expect(s.lines[3]).toMatch(/Right-click: move it/);
});

it("what's this: where two frames overlap the smaller wins, and pointing at nothing hides the card", () => {
  const addon = pointing();
  addon.eval(`${thing("TEST_ONLY_Big", "testbig", 400)} ${thing("TEST_ONLY_Small", "testsmall", 200)}`);
  point(addon, "testbig");
  point(addon, "testsmall");
  expect(state(addon).lines[0]).toBe("TEST-ONLY testsmall");
  addon.eval('ns.MoverFrame("testbig").__mouseOver = false ns.MoverFrame("testsmall").__mouseOver = false');
  addon.advance(0.1);
  expect(state(addon).card).toBe(false);
});

it("what's this: a click opens the options at the part's first setting, marked, and ends pointing", () => {
  const addon = pointing();
  point(addon, "bar1");
  addon.click("Vanguard_WhatsThis", "LeftButton");
  expect(state(addon).shown).toBe(false);
  expect(addon.eval("return ns.Options.current")).toBe("actionbars");
  expect(addon.eval("return ns.Options.Frame().found ~= nil and ns.Options.Frame().found:IsShown()"), "a row is marked").toBe(true);
});

it("what's this: a right-click unlocks the frames to move it; a click on nothing just ends", () => {
  const addon = pointing();
  point(addon, "bar1");
  addon.click("Vanguard_WhatsThis", "RightButton");
  expect(addon.eval("return ns.Unlocked()")).toBe(true);
  addon.eval("ns.Lock()");
  addon.slash("what");
  addon.eval('ns.MoverFrame("bar1").__mouseOver = false');
  addon.click("Vanguard_WhatsThis", "LeftButton");
  expect(state(addon).shown).toBe(false);
  expect(addon.eval("return ns.Options.Frame() ~= nil and ns.Options.Frame():IsShown()")).toBe(false);
});

it("what's this: an open game window wins over the frame under it, and a click opens Game windows", () => {
  const addon = pointing();
  const name = gameWindow(addon);
  addon.eval(`local f = _G["${name}"] f:Show() f.__mouseOver = true`);
  point(addon, "bar1");
  const s = state(addon);
  expect(s.lines[0]).toBe("A game window");
  expect(s.lines[1]).toMatch(/restyled by Vanguard/);
  expect(s.on).toBe(name);
  addon.click("Vanguard_WhatsThis", "RightButton");
  expect(addon.eval("return ns.Options.current")).toBe("windows");
  expect(addon.eval("return ns.Unlocked()"), "a right-click on a window opens its settings too").toBe(false);
});

it("what's this: a frame the client hides from addons, or whose size it holds, is never pointed at", () => {
  const addon = pointing();
  const name = gameWindow(addon);
  addon.eval(`local f = _G["${name}"] f:Show() f.__mouseOver = true __wfgWorld.holdSecret(f, "Anchoring")`);
  addon.eval('local f = ns.MoverFrame("bar2") f.__mouseOver = true f.IsForbidden = function() return true end');
  addon.eval('local f = ns.MoverFrame("bar3") f.__mouseOver = true f.GetWidth = function() return __wfgWorld.secret(5) end');
  addon.advance(0.1);
  expect(state(addon).card).toBe(false);
  point(addon, "bar1");
  expect(state(addon).lines[0]).toBe("Action bar 1");
});

it("what's this: a frame made movable outside its module's start says only Vanguard draws it, and opens Layout", () => {
  const addon = pointing();
  addon.eval(thing("TEST_ONLY_Thing", "testonly"));
  point(addon, "testonly");
  const s = state(addon);
  expect(s.lines[0]).toBe("TEST-ONLY testonly");
  expect(s.lines[1]).toBe("");
  expect(s.lines[2]).toBe("Drawn by Vanguard.");
  addon.click("Vanguard_WhatsThis", "LeftButton");
  expect(addon.eval("return ns.Options.current")).toBe("general");
});

it("what's this: a part with no setting of its own opens its switch on the Modules page", () => {
  const addon = pointing();
  addon.eval(`${thing("TEST_ONLY_Own", "testown")}.owner = "WhatsThis"`);
  point(addon, "testown");
  addon.click("Vanguard_WhatsThis", "LeftButton");
  expect(addon.eval("return ns.Options.current")).toBe("modules");
});

it("what's this: the card sits right of the pointer, and left of it near the screen's right edge", () => {
  const addon = pointing();
  addon.mouse(100, 500);
  point(addon, "bar1");
  expect(addon.eval("return (Vanguard_WhatsThis.card:GetPoint(1))")).toBe("TOPLEFT");
  addon.mouse(addon.eval("return UIParent:GetWidth() * UIParent:GetEffectiveScale() - 10"), 500);
  addon.advance(0.1);
  expect(addon.eval("return (Vanguard_WhatsThis.card:GetPoint(1))")).toBe("TOPRIGHT");
});

it("what's this: refused in a fight, and a fight that starts while pointing ends it", () => {
  const addon = loggedIn();
  setCombat(addon, true);
  addon.slash("what");
  expect(chatHas(addon, /waits until the fight is over/)).toBe(true);
  expect(state(addon).shown).toBe(false);
  setCombat(addon, false);
  addon.slash("what");
  expect(state(addon).shown).toBe(true);
  setCombat(addon, true);
  addon.fire("PLAYER_REGEN_DISABLED");
  expect(state(addon).shown).toBe(false);
});

it("what's this: its key starts and ends pointing, and with the module off it says so", () => {
  const addon = loggedIn();
  expect(addon.eval('return GetBindingText and _G["BINDING_NAME_CLICK Vanguard_WhatsThisKey:LeftButton"]')).toBe("What's this?");
  addon.click("Vanguard_WhatsThisKey", "LeftButton");
  expect(state(addon).shown).toBe(true);
  addon.click("Vanguard_WhatsThisKey", "LeftButton");
  expect(state(addon).shown).toBe(false);
  addon.slash("what");
  addon.eval('ns.SetModuleEnabled("WhatsThis", false)');
  addon.advance(0.1);
  expect(state(addon).shown, "the module going off ends pointing").toBe(false);
  addon.slash("what");
  expect(chatHas(addon, /What's this\? is off/)).toBe(true);
});

it("what's this: Escape ends pointing, as the game's windows close", () => {
  const addon = pointing();
  expect(state(addon).shown).toBe(true);
  pressEscape(addon);
  expect(state(addon).shown, "Escape hides the cover").toBe(false);
  addon.slash("what");
  expect(state(addon).shown, "and it starts again").toBe(true);
});

it("what's this: the notice lane's spot (Core/Notices.lua) is Vanguard's own, no module's", () => {
  const addon = pointing();
  addon.eval('ns.GetModule("ChatWatch").Notify("TEST-ONLY", "TEST-ONLY line")');
  expect([addon.eval('return ns.MoverFrame("chatwatch") == Vanguard_Notices'), addon.eval('return ns.MoverOwner("chatwatch")')]).toEqual([true, null]);
});
