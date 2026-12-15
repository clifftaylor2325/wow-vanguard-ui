// movein: Move in (Modules/MoveIn.lua), pointing at a frame of the old UI and putting Vanguard's piece in its place, in
// the TEST-ONLY headless client.

import { expect, it } from "vitest";
import { createAddon } from "../lib/lua-harness.mjs";
import { CLICK_LUA, chatHas, loggedIn, SETUP_DONE, setCombat } from "./helpers.mjs";
import { lifecycleCases } from "./lifecycle-helpers.mjs";

const MI = 'ns.GetModule("MoveIn")';

// Lua that makes a TEST-ONLY frame of another addon's: a button (mouse-enabled) of a size at an offset from the centre,
// with a smaller button inside it.
const OLD_UI = `local old = CreateFrame("Button", "TEST_ONLY_OldTarget", UIParent) old:SetSize(200, 50) old:SetPoint("CENTER", 300, 100)
  local inner = CreateFrame("Button", "TEST_ONLY_OldTargetName", old) inner:SetSize(120, 20) inner:SetPoint("TOPLEFT")`;

// The frame under the mouse: these frames' mouse over, the rest not, and the ticker run.
const hover = (addon, ...names) => {
  addon.eval(`for _, n in ipairs({ ${names.map((n) => `"${n}"`).join(", ")} }) do _G[n].__mouseOver = true end`);
  addon.advance(1);
};

// The run as it stands: the phase, the frame outlined, the panel's words and the chips that show.
const state = (addon) => addon.eval(`local c = Vanguard_MoveIn
  local chips = {}
  for _, b in ipairs(c and c.panel.chips or {}) do if b:IsShown() then chips[#chips + 1] = b.text:GetText() end end
  local lit = c and c.outline:IsShown() and ${MI}.hit
  if lit then assert(select(2, c.outline:GetPoint(1)) == UIParent and math.abs(c.outline:GetWidth() - ${MI}.RectOf(lit).w) < 0.5) end
  return { shown = c ~= nil and c:IsShown(), phase = ${MI}.phase, on = lit and lit:GetName() or "",
    text = c and c.panel.text:GetText() or "", chips = table.concat(chips, ",") }`);

// A Vanguard frame's centre and scale, rounded.
const placed = (addon, key) => addon.eval(`local r = ${MI}.RectOf(ns.MoverFrame("${key}"))
  local scale = ns.MoverLook("${key}")
  return { x = math.floor(r.left + r.w / 2 + 0.5), y = math.floor(r.bottom + r.h / 2 + 0.5), scale = scale }`);

// The old frame's centre.
const oldCentre = (addon) => addon.eval(`local r = ${MI}.RectOf(TEST_ONLY_OldTarget)
  return { x = math.floor(r.left + r.w / 2 + 0.5), y = math.floor(r.bottom + r.h / 2 + 0.5) }`);

// A logged-in character with the old UI's frame and the click helper, Move in started.
function moving() {
  const addon = loggedIn(CLICK_LUA);
  addon.eval(OLD_UI);
  addon.slash("movein");
  return addon;
}

lifecycleCases("MoveIn", (saved = "") => {
  const addon = createAddon({ savedVariables: SETUP_DONE + saved });
  addon.login();
  addon.advance(1);
  return addon;
});

it("move in: the old frame under the mouse is outlined, the smallest first; the wheel takes the frame round it", () => {
  const addon = moving();
  expect(state(addon).text).toMatch(/point at a piece of your old UI/);
  hover(addon, "TEST_ONLY_OldTarget", "TEST_ONLY_OldTargetName");
  expect(state(addon).on, "the inner frame first").toBe("TEST_ONLY_OldTargetName");
  addon.eval(`Vanguard_MoveIn:GetScript("OnMouseWheel")(Vanguard_MoveIn, 1)`);
  expect(state(addon).on, "the wheel up: the frame round it").toBe("TEST_ONLY_OldTarget");
  addon.eval(`Vanguard_MoveIn:GetScript("OnMouseWheel")(Vanguard_MoveIn, 1)`);
  expect(state(addon).on, "no further: its parent is the screen").toBe("TEST_ONLY_OldTarget");
  addon.eval(`Vanguard_MoveIn:GetScript("OnMouseWheel")(Vanguard_MoveIn, -1)`);
  expect(state(addon).on, "back in").toBe("TEST_ONLY_OldTargetName");
});

it("move in: Vanguard's own frames and frames too small to pick are passed over", () => {
  const addon = moving();
  addon.eval('ns.MoverFrame("uf_player").__mouseOver = true');
  addon.eval('local tiny = CreateFrame("Button", "TEST_ONLY_Tiny", UIParent) tiny:SetSize(8, 8) tiny:SetPoint("CENTER")');
  hover(addon, "TEST_ONLY_Tiny");
  expect(state(addon).on, "nothing to pick").toBe("");
  addon.eval(`Vanguard_MoveIn:GetScript("OnMouseUp")(Vanguard_MoveIn, "LeftButton")`);
  expect(state(addon).phase, "a click on nothing keeps pointing").toBe("point");
});

it("move in: a click asks This is my..., and a chip puts that piece on the old frame's centre at its size", () => {
  const addon = moving();
  hover(addon, "TEST_ONLY_OldTarget");
  addon.eval(`Vanguard_MoveIn:GetScript("OnMouseUp")(Vanguard_MoveIn, "LeftButton")`);
  const s = state(addon);
  expect(s.text).toBe("This is my...");
  expect(s.chips, "the pieces this character has").toMatch(/^Player,Target,Focus,Raid,Chat,Minimap,Action bar 1/);
  addon.eval('__click("Target")');
  expect(state(addon).text).toMatch(/Vanguard's Target now stands there/);
  expect(placed(addon, "uf_target"), "on the old centre, scaled to fit 200 x 50 (240 x 36 at 0.85)").toEqual({ ...oldCentre(addon), scale: 0.85 });
});

it("move in: Put back returns the piece to where it was; Next frame points again; Done says what moved", () => {
  const addon = moving();
  const before = placed(addon, "uf_target");
  hover(addon, "TEST_ONLY_OldTarget");
  addon.eval(`Vanguard_MoveIn:GetScript("OnMouseUp")(Vanguard_MoveIn, "LeftButton")`);
  addon.eval('__click("Target")');
  addon.eval('__click("Put back")');
  expect(placed(addon, "uf_target"), "back").toEqual(before);
  expect(addon.eval('return ns.Settings("positions").uf_target'), "no entry left").toBe(null);
  expect(state(addon).phase, "pointing again").toBe("point");
  addon.eval(`Vanguard_MoveIn:GetScript("OnMouseUp")(Vanguard_MoveIn, "LeftButton")`);
  addon.eval('__click("Chat")');
  addon.eval('__click("Next frame")');
  expect(state(addon).phase).toBe("point");
  addon.eval('__click("Done")');
  expect(state(addon).shown, "ended").toBe(false);
  expect(chatHas(addon, /Moved in: 1 frame\(s\)\. Your old ones are untouched/), "what moved").toBe(true);
});

it("move in: Point again goes back to pointing; a group lines up by its corner and keeps its scale", () => {
  const addon = moving();
  hover(addon, "TEST_ONLY_OldTarget");
  addon.eval(`Vanguard_MoveIn:GetScript("OnMouseUp")(Vanguard_MoveIn, "LeftButton")`);
  addon.eval('__click("Point again")');
  expect(state(addon).phase).toBe("point");
  addon.eval(`Vanguard_MoveIn:GetScript("OnMouseUp")(Vanguard_MoveIn, "LeftButton")`);
  addon.eval('__click("Raid")');
  const corner = addon.eval(`local a, b = ${MI}.RectOf(ns.MoverFrame("raid")), ${MI}.RectOf(TEST_ONLY_OldTarget)
    return { math.floor(a.left - b.left + 0.5), math.floor((a.bottom + a.h) - (b.bottom + b.h) + 0.5), (ns.MoverLook("raid")) }`);
  expect(corner, "top left on top left, scale kept").toEqual([0, 0, 1]);
});

it("move in: refused in a fight and while off; a fight ends a run", () => {
  const addon = loggedIn();
  setCombat(addon, true);
  addon.slash("movein");
  expect(chatHas(addon, /Move in waits until the fight is over/)).toBe(true);
  setCombat(addon, false);
  addon.slash("movein");
  expect(state(addon).shown).toBe(true);
  addon.fire("PLAYER_REGEN_DISABLED");
  expect(state(addon).shown, "the fight ended it").toBe(false);
  addon.eval('ns.SetModuleEnabled("MoveIn", false)');
  addon.slash("movein");
  expect(chatHas(addon, /Move in is off/)).toBe(true);
});

it("move in: the button under General → Layout starts it and closes the options", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Options.Show("general")');
  addon.eval(`${MI}.Start()`);
  expect(addon.eval("return { Vanguard_MoveIn:IsShown(), ns.Options.Frame():IsShown() }")).toEqual([true, false]);
});

it("move in: only the left button picks, the panel keeps its own clicks, and a second start leaves the open run alone", () => {
  const addon = moving();
  hover(addon, "TEST_ONLY_OldTarget", "TEST_ONLY_OldTargetName");
  addon.eval(`Vanguard_MoveIn:GetScript("OnMouseUp")(Vanguard_MoveIn, "RightButton")`);
  expect(state(addon).phase, "a right click picks nothing").toBe("point");
  expect(addon.eval("return Vanguard_MoveIn.panel:IsMouseEnabled()"), "the panel takes its clicks").toBe(true);
  addon.eval(`${MI}.moved = 2`);
  addon.slash("movein");
  expect(addon.eval(`return ${MI}.moved`), "the open run goes on").toBe(2);
});

it("move in: Test mode's check says a piece landed on the old frame, how far off it stands, or nothing when unknown", () => {
  const addon = moving();
  hover(addon, "TEST_ONLY_OldTarget");
  addon.eval(`Vanguard_MoveIn:GetScript("OnMouseUp")(Vanguard_MoveIn, "LeftButton")`);
  addon.eval('__click("Minimap")');
  // The check's answer for the Minimap piece on the frame picked.
  const landed = () => addon.eval(`local m = ${MI} return { m.Landed(m.PIECES[7], m.picked) }`);
  expect(landed()).toEqual([true]);
  addon.eval('local f = ns.MoverFrame("minimap") local p, rel, rp, x, y = f:GetPoint(1) f:SetPoint(p, rel, rp, x + 30, y)');
  expect(landed()[0]).toBe(false);
  expect(landed()[1]).toMatch(/^Minimap stands \d+ x 0 units away from the frame picked$/);
  addon.eval(`local m = ${MI} local rectOf = m.RectOf m.RectOf = function() return nil end __landed = { m.Landed(m.PIECES[7], m.picked) } m.RectOf = rectOf`);
  expect(addon.eval("return #__landed"), "a frame the client can't place").toBe(0);
});
