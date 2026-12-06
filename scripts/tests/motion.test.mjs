// motion: Vanguard's real Lua in the TEST-ONLY headless client (scripts/lib/lua-harness.mjs).

import { expect, it } from "vitest";
import { CLICK_LUA, FAKE_FADES, isTok, loggedIn, px, setCombat } from "./helpers.mjs";

it("motion: fades, reduce motion, sounds", () => {
  const addon = loggedIn(CLICK_LUA + FAKE_FADES + "SOUNDKIT = { IG_MAINMENU_OPTION_CHECKBOX_ON = 856, IG_MAINMENU_OPTION_CHECKBOX_OFF = 857, IG_MAINMENU_OPEN = 850, IG_MAINMENU_CLOSE = 851, IG_CHARACTER_INFO_TAB = 841 } __sounds = {} PlaySound = function(k) table.insert(__sounds, k) end");
  addon.eval('local f = CreateFrame("Frame", "TEST_Fade", UIParent) __fakeFader(f) f:Hide() ns.Theme.FadeIn(f)');
  expect(addon.eval("return TEST_Fade:IsShown() and __fades[1].from == 0 and __fades[1].to == 1 and __fades[1].duration == 0.12") === true, "FadeIn shows the frame and fades it from 0 to 1 in 0.12 s").toBeTruthy();
  addon.eval("__finishFades() ns.Theme.FadeOut(TEST_Fade)");
  expect(addon.eval("return TEST_Fade:IsShown()") === true, "FadeOut keeps the frame up while it fades").toBeTruthy();
  addon.eval("__finishFades()");
  expect(addon.eval("return TEST_Fade:IsShown()") === false, "and hides it when the fade ends").toBeTruthy();
  addon.eval("ns.Theme.Settings().reduceMotion = true ns.Theme.FadeIn(TEST_Fade) ns.Theme.FadeOut(TEST_Fade)");
  expect(addon.eval("return #__fades == 0 and not TEST_Fade:IsShown()") === true, "Reduce motion skips fades").toBeTruthy();
  addon.eval("ns.Theme.Settings().reduceMotion = false");
  addon.eval('ns.Options.Show("general")');
  expect(addon.eval("return __sounds[#__sounds]") === 850, "opening the window plays the open sound").toBeTruthy();
  addon.eval('__click("Snap to other frames")');
  expect(addon.eval("return __sounds[#__sounds]") === 857, "switching something off plays the off click").toBeTruthy();
  addon.eval('__click("Interface sounds") __sounds = {} __click("Snap to other frames")');
  expect(addon.eval("return #__sounds") === 0, "Interface sounds can be turned off").toBeTruthy();
});

it("motion: the alert sound is the game's whisper sound, and Interface sounds turns it off", () => {
  const addon = loggedIn("SOUNDKIT = { TELL_MESSAGE = 3081 } __sounds = {} PlaySound = function(k) table.insert(__sounds, k) end");
  addon.eval('ns.Theme.Sound("alert")');
  expect(addon.eval("return __sounds"), "TELL_MESSAGE (3081)").toEqual([3081]);
  addon.eval('ns.Theme.Settings().sounds = false ns.Theme.Sound("alert")');
  expect(addon.eval("return #__sounds"), "nothing more with Interface sounds off").toBe(1);
});

it("motion: no fade lasts more than 0.15 s in combat", () => {
  const addon = loggedIn(FAKE_FADES);
  // Fades TEST_Fade in (out when out is true) over seconds and returns how long the fade was set to last.
  const fade = (seconds, out) => addon.eval(`__fades = {} TEST_Fade:Show() ns.Theme.${out ? "FadeOut" : "FadeIn"}(TEST_Fade, ${seconds}) return __fades[1].duration`);
  addon.eval('local f = CreateFrame("Frame", "TEST_Fade", UIParent) __fakeFader(f)');
  expect([fade(0.35, true), fade(0.4), fade("nil")], "out of combat a fade lasts as long as asked (0.12 s by default)").toEqual([0.35, 0.4, 0.12]);
  setCombat(addon, true);
  expect([fade(0.35, true), fade(0.4), fade("nil"), fade(0.1, true)], "in combat longer fades are cut to 0.15 s; shorter ones stay").toEqual([0.15, 0.15, 0.12, 0.1]);
  setCombat(addon, false);
  expect(fade(0.4), "after the fight, full length again").toBe(0.4);
  addon.fire("PLAYER_REGEN_DISABLED");
  expect(fade(0.35, true), "a fight counts from its first event, before the client's lockdown starts").toBe(0.15);
  addon.fire("PLAYER_REGEN_ENABLED");
  expect(addon.eval("return ns.Theme.FadeTime(0.35)"), "and stops counting when it ends").toBe(0.35);
});

it("motion: work queued for the end of a fight already sees the fight as over (N4-2)", () => {
  const addon = loggedIn(FAKE_FADES + 'local f = CreateFrame("Frame", "TEST_Late", UIParent) f:SetSize(200, 100) f:Hide() __fakeFader(f)');
  setCombat(addon, true);
  addon.fire("PLAYER_REGEN_DISABLED");
  addon.eval("ns.OutOfCombat(function() __fades = {} __inside = ns.Theme.FadeTime(0.4) ns.Theme.OpenWindow(TEST_Late) end)");
  setCombat(addon, false);
  expect(addon.eval("return { __inside, #__fades > 0 and __fades[1].anims[1].kind }"), "full-length fades and the rise play when it runs").toEqual([0.4, "Translation"]);
});

// A themed test button with fake faders on its two hover parts; returns nothing.
const HOVER_BUTTON = `local b = ns.Theme.Button(CreateFrame("Button", "TEST_Hover", UIParent)) b:SetSize(80, 22)
  for _, t in ipairs(ns.Theme.HoverParts(b)) do __fakeFader(t) end
  -- The playing fake fade on a region, or nil.
  function __playing(owner) for i = #__fades, 1, -1 do local g = __fades[i] if g.owner == owner and g.playing then return g end end end`;

// The hover parts' alphas, and the last fade each was given: { alphas, fades }.
const hoverState = (addon) => addon.eval(`local out = { {}, {} }
  for i, t in ipairs(ns.Theme.HoverParts(TEST_Hover)) do out[1][i] = t:GetAlpha() local g = __playing(t) out[2][i] = g and { g.from, g.to, g.duration, g.anims[1].smoothing } or false end
  return out`);

it("motion: a button's hover eases in (0.1 s) and out (0.13 s) to controlHover (a control: the lifted look) with a borderHi top line, never while disabled (#257)", () => {
  const addon = loggedIn(FAKE_FADES + HOVER_BUTTON);
  const [fill, line] = addon.eval("local h = ns.Theme.HoverParts(TEST_Hover) return { h[1].__vertexColor, h[2].__vertexColor }");
  expect([isTok(addon, fill, "controlHover"), isTok(addon, line, "borderHi")], "the fill in controlHover, the line in borderHi").toEqual([true, true]);
  expect(addon.eval("local p = ns.Theme.HoverParts(TEST_Hover)[2] return { p:GetHeight(), p.__points.TOPLEFT ~= nil }"), "the line is one screen pixel, along the top").toEqual([px(addon, 1), true]);
  expect(hoverState(addon), "clear at rest").toEqual([[0, 0], [false, false]]);
  addon.eval('TEST_Hover.__mouseOver = true TEST_Hover:GetScript("OnEnter")(TEST_Hover)');
  expect(hoverState(addon)[1], "the mouse comes over: both ease in from 0 to 1 in 0.1 s, eased out").toEqual([[0, 1, 0.1, "OUT"], [0, 1, 0.1, "OUT"]]);
  addon.eval('__finishFades() TEST_Hover:GetScript("OnLeave")(TEST_Hover)');
  expect(hoverState(addon), "and leaves: they ease out from 1 in 0.13 s").toEqual([[1, 1], [[1, 0, 0.13, "OUT"], [1, 0, 0.13, "OUT"]]]);
  addon.eval('__finishFades() TEST_Hover:Disable() TEST_Hover:GetScript("OnEnter")(TEST_Hover) __finishFades()');
  expect(hoverState(addon)[0], "a disabled button shows no hover").toEqual([0, 0]);
  addon.eval('TEST_Hover:Enable() TEST_Hover:GetScript("OnEnter")(TEST_Hover) TEST_Hover:Hide()');
  expect(hoverState(addon), "hiding the button clears its hover at once").toEqual([[0, 0], [false, false]]);
  addon.eval('TEST_Hover:Show() ns.Theme.Settings().reduceMotion = true TEST_Hover:GetScript("OnEnter")(TEST_Hover)');
  expect(hoverState(addon), "Reduce motion: at once, no fade").toEqual([[1, 1], [false, false]]);
});

it("motion: a window opens rising 4 px into place as it fades in, and closes in 0.1 s; at once in combat (#257)", () => {
  const addon = loggedIn(FAKE_FADES + 'local f = CreateFrame("Frame", "TEST_Window", UIParent) f:SetSize(200, 100) f:Hide() __fakeFader(f)');
  addon.eval("ns.Theme.OpenWindow(TEST_Window) __riser = __fades[1]");
  const open = addon.eval(`local g = __riser local out = {}
    for i, a in ipairs(g.anims) do out[i] = { a.kind, a.order, a.duration, a.offset and a.offset[2] or false, a.smoothing or false } end
    return { TEST_Window:IsShown(), g.playing, g.from, g.to, out }`);
  const p4 = 4 * px(addon, 1);
  expect(open, "shown at once; a drop of 4 screen pixels, then a 0.13 s rise back and fade in, eased out").toEqual([true, true, 0, 1,
    [["Translation", 1, 0, -p4, false], ["Translation", 2, 0.13, p4, "OUT"], ["Alpha", 2, 0.13, false, "OUT"]]]);
  addon.eval("__fades = {} ns.Theme.CloseWindow(TEST_Window)");
  expect(addon.eval("return { __riser.playing, __fades[1].duration, TEST_Window:IsShown() }"), "closing stops the rise and fades out in 0.1 s").toEqual([false, 0.1, true]);
  addon.eval("__finishFades()");
  expect(addon.eval("return TEST_Window:IsShown()"), "then hides it").toBe(false);
  setCombat(addon, true);
  addon.eval("__fades = {} ns.Theme.OpenWindow(TEST_Window)");
  expect(addon.eval("return { TEST_Window:IsShown(), #__fades, TEST_Window:GetAlpha() }"), "in combat it opens at once").toEqual([true, 0, 1]);
  setCombat(addon, false);
  addon.eval('__fades = {} local f = CreateFrame("Frame", "TEST_Plain", UIParent) f:Hide() ns.Theme.OpenWindow(f) ns.Theme.OpenWindow(f)');
  expect(addon.eval("return { TEST_Plain:IsShown(), #__fades, TEST_Plain:GetAlpha() }"), "a client that can't animate opens it at once, every time").toEqual([true, 0, 1]);
});

it("motion: with /vg framebuffer on, a window is drawn through a frame buffer only while it opens and closes (#239)", () => {
  const addon = loggedIn(FAKE_FADES + 'local f = CreateFrame("Frame", "TEST_Buf", UIParent) f:SetSize(200, 100) f:Hide() __fakeFader(f)');
  // Whether the window is drawn through a frame buffer now.
  const buf = () => addon.eval("return TEST_Buf.__frameBuffer");
  addon.eval("ns.Theme.OpenWindow(TEST_Buf) __finishFades()");
  expect(buf(), "off by default: never touched").toBeFalsy();
  addon.slash("framebuffer");
  expect(addon.eval("return ns.Theme.Settings().frameBuffer"), "the switch is saved").toBe(true);
  addon.eval("ns.Theme.OpenWindow(TEST_Buf)");
  expect(buf(), "on while it fades in").toBe(true);
  addon.eval("__finishFades()");
  expect(buf(), "off once it has opened").toBe(false);
  addon.eval("__fades = {} ns.Theme.CloseWindow(TEST_Buf)");
  expect(buf(), "on while it fades out").toBe(true);
  addon.eval("__finishFades()");
  expect(buf(), "off once it is hidden").toBe(false);
  addon.eval("TEST_Buf.SetIsFrameBuffer = nil ns.Theme.OpenWindow(TEST_Buf)");
  addon.slash("framebuffer off");
  expect(addon.eval("return ns.Theme.Settings().frameBuffer"), "a client without the call is left alone; off again").toBe(false);
});

it("motion: a window reopened mid-close, or with the switch turned off mid-fade, is not left in a frame buffer", () => {
  const addon = loggedIn(FAKE_FADES + 'local f = CreateFrame("Frame", "TEST_Buf", UIParent) f:SetSize(200, 100) f:Hide() __fakeFader(f)');
  // Whether the window is drawn through a frame buffer now.
  const buf = () => addon.eval("return TEST_Buf.__frameBuffer");
  addon.slash("framebuffer");
  addon.eval("ns.Theme.OpenWindow(TEST_Buf) __finishFades() ns.Theme.CloseWindow(TEST_Buf) ns.Theme.StopFade(TEST_Buf) __finishFades()");
  expect(buf(), "reopened by StopFade while closing").toBe(false);
  addon.eval("ns.Theme.CloseWindow(TEST_Buf)");
  setCombat(addon, true);
  addon.eval("ns.Theme.OpenWindow(TEST_Buf) __finishFades()");
  setCombat(addon, false);
  expect(buf(), "reopened in combat while closing").toBe(false);
  addon.eval("ns.Theme.CloseWindow(TEST_Buf)");
  addon.slash("framebuffer off");
  addon.eval("__finishFades()");
  expect(buf(), "switch turned off mid-close").toBe(false);
});

// A themed test button with its own label anchored LEFT and RIGHT 2 units down; returns nothing.
const PRESS_BUTTON = `local b = CreateFrame("Button", "TEST_Press", UIParent) b:SetSize(80, 22)
  b.text = b:CreateFontString(nil, "OVERLAY") b.text:SetPoint("LEFT", b, "LEFT", 4, -2) b.text:SetPoint("RIGHT", b, "RIGHT", -4, -2)
  ns.Theme.Button(b) ns.Theme.Text(b.text, "label", "text")`;

// The press overlay's shown state and the label's anchor ys: { shown, [leftY, rightY] }.
const pressState = (addon) => addon.eval(`local p = TEST_Press.text.__points
  return { ns.Theme.PressOverlay(TEST_Press):IsShown(), { p.LEFT.y, p.RIGHT.y } }`);

it("motion: a pressed button goes one shade darker and drops its label a pixel, at once; never while disabled (#257)", () => {
  const addon = loggedIn(PRESS_BUTTON);
  const overlay = addon.eval("local o = ns.Theme.PressOverlay(TEST_Press) return { o.__vertexColor, o:GetDrawLayer() }");
  expect([isTok(addon, overlay[0], "shade"), overlay[0][3], overlay[1]], "a shade overlay at 0.3 over the fill").toEqual([true, 0.3, "BACKGROUND"]);
  expect(pressState(addon), "hidden at rest").toEqual([false, [-2, -2]]);
  addon.eval('TEST_Press:GetScript("OnMouseDown")(TEST_Press)');
  expect(pressState(addon), "mouse down: shown, and both anchors one screen pixel lower").toEqual([true, [-2 - px(addon, 1), -2 - px(addon, 1)]]);
  addon.eval('TEST_Press:GetScript("OnMouseDown")(TEST_Press)');
  expect(pressState(addon)[1][0], "a second mouse down doesn't drop it again").toBe(-2 - px(addon, 1));
  addon.eval('TEST_Press:GetScript("OnMouseUp")(TEST_Press)');
  expect(pressState(addon), "mouse up: back where it was").toEqual([false, [-2, -2]]);
  addon.eval('TEST_Press:GetScript("OnMouseDown")(TEST_Press) TEST_Press:Hide()');
  expect(pressState(addon), "hiding a held button clears it").toEqual([false, [-2, -2]]);
  addon.eval('TEST_Press:Show() TEST_Press:Disable() TEST_Press:GetScript("OnMouseDown")(TEST_Press)');
  expect(pressState(addon), "a disabled button shows no press").toEqual([false, [-2, -2]]);
  addon.eval('ns.Theme.PressButton(CreateFrame("Button"), true) local p = CreateFrame("Button") p.IsProtected = function() return true end p.text = p:CreateFontString() p.text:SetPoint("CENTER") ns.Theme.Button(p) p:GetScript("OnMouseDown")(p) TEST_Protected = p');
  expect(addon.eval("return { ns.Theme.PressOverlay(TEST_Protected):IsShown(), TEST_Protected.text.__points.CENTER.y }"), "a protected button darkens but keeps its label still; an unthemed one is left alone").toEqual([true, 0]);
});

it("motion: a primary button's press shade sits above its accent fill and its hover fill (B1-3)", () => {
  const addon = loggedIn(PRESS_BUTTON.replace("ns.Theme.Button(b)", 'ns.Theme.Button(b, "primary")'));
  // The shade's own parts (its rounded corners and side strips: a primary is a control, always round) share its colour and are left out.
  const levels = addon.eval(`local out, shade = {}, ns.Theme.PressOverlay(TEST_Press).__vertexColor
    local function own(w) local c = w.__vertexColor return c and c[1] == shade[1] and c[2] == shade[2] and c[3] == shade[3] and c[4] == shade[4] end
    for _, w in ipairs(__wfgStub.frames) do
      if w.__parent == TEST_Press and w.__kind == "Texture" and w.__layer == "BACKGROUND" and not own(w) then out[#out + 1] = w.__sublevel or 0 end
    end
    return { select(2, ns.Theme.PressOverlay(TEST_Press):GetDrawLayer()), out }`);
  expect(levels[1].length, "the accent and hover fills are there").toBeGreaterThanOrEqual(2);
  expect(levels[0], "the shade is above every other background part").toBeGreaterThan(Math.max(...levels[1]));
});

it("motion: a disabled button's label goes to the disabled tier with no hover, and gets its colour back when enabled (#257)", () => {
  const addon = loggedIn(FAKE_FADES + PRESS_BUTTON);
  // TEST_Press's label colour, as rgb.
  const label = () => addon.eval("return TEST_Press.text.__textColor");
  expect(isTok(addon, label(), "text"), "enabled: its own colour").toBe(true);
  addon.eval('TEST_Press:GetScript("OnEnter")(TEST_Press) TEST_Press:Disable()');
  expect([isTok(addon, label(), "disabled"), addon.eval("return ns.Theme.HoverParts(TEST_Press)[1]:GetAlpha()")], "disabled: the disabled tier, the hover cleared at once").toEqual([true, 0]);
  addon.eval("ns.Theme.Button(TEST_Press)");
  expect(isTok(addon, label(), "disabled"), "repainting keeps it disabled").toBe(true);
  addon.eval("TEST_Press:Enable()");
  expect(isTok(addon, label(), "text"), "enabled again: the colour from before").toBe(true);
  addon.eval('local b = CreateFrame("Button", "TEST_Off", UIParent) b:SetFontString(b:CreateFontString()) b:Disable() ns.Theme.Button(b) ns.Theme.DisabledLook(CreateFrame("Frame"), true)');
  expect(isTok(addon, addon.eval("return TEST_Off:GetFontString().__textColor"), "disabled"), "a button painted while disabled starts disabled, its template label too").toBe(true);
  addon.eval("ns.Theme.DisabledLook(TEST_Press, false)");
  expect(isTok(addon, label(), "text"), "enabling one that wasn't disabled changes nothing").toBe(true);
});

// H63-1-2: SetNormalFontObject, SetHighlightFontObject and SetDisabledFontObject carry no IsProtectedFunction on either
// client (Interface/AddOns/Blizzard_APIDocumentationGenerated/SimpleButtonAPIDocumentation.lua :315, :381, :423), so the
// client refuses them on no frame: in a fight the copies are given at once, to a button it protects too (a stand-in).
it("a game push button's label takes the theme's text tiers from T.Button; a primary keeps its own, and in a fight the copies come at once", () => {
  const addon = loggedIn();
  // Whether TEST_Game's label colour is the theme token `name`.
  const labelIs = (name) => isTok(addon, addon.eval("return TEST_Game:GetFontString().__textColor"), name);
  addon.eval(`local gold = CreateFont("TEST_GameFontNormal") gold:SetTextColor(1, 0.82, 0)
    local b = CreateFrame("Button", "TEST_Game", UIParent) b:SetFontString(b:CreateFontString()) b:SetNormalFontObject(gold) ns.Theme.Button(b)`);
  expect(labelIs("text"), "a secondary game button: the text tier, not gold").toBe(true);
  addon.eval('local b = CreateFrame("Button", "TEST_Primary", UIParent) b:SetFontString(b:CreateFontString()) b:SetNormalFontObject(TEST_GameFontNormal) ns.Theme.Button(b, "primary")');
  expect(addon.eval("return TEST_Primary:GetNormalFontObject() == TEST_GameFontNormal"), "a primary keeps its label").toBe(true);
  setCombat(addon, true);
  addon.eval("local wait = ns.OutOfCombat __waits = 0 ns.OutOfCombat = function(...) __waits = __waits + 1 return wait(...) end");
  addon.eval('local b = CreateFrame("Button", "TEST_Own", UIParent) b:SetFontString(b:CreateFontString()) ns.Theme.Button(b)');
  expect(addon.eval("return __waits"), "a button with no font object (Vanguard's own) leaves nothing waiting on the fight").toBe(0);
  addon.eval('local b = CreateFrame("Button", "TEST_Fight", UIParent) b:SetFontString(b:CreateFontString()) b:SetNormalFontObject(TEST_GameFontNormal) __wfgStub.protect(b) ns.Theme.Button(b)');
  expect(addon.eval("return { __waits, ns.Theme.LabelFonts(TEST_Fight) ~= nil }"), "a protected game button's label: its copies at once, nothing waiting").toEqual([0, true]);
  setCombat(addon, false);
});

// IsEnabled is secret for the ButtonState aspect (Interface/AddOns/Blizzard_APIDocumentationGenerated/
// SimpleButtonAPIDocumentation.lua IsEnabled: SecretReturnsForAspect, both clients). Skinned in a fight, such a button's
// label must not test the hidden answer.
it("a game button whose enabled state the client hides is skinned in a fight without an error, its label at the text tier", () => {
  const addon = loggedIn();
  addon.eval(`CreateFont("TEST_GameFontNormal")
    local b = CreateFrame("Button", "TEST_Hidden", UIParent) b:SetFontString(b:CreateFontString()) b:SetNormalFontObject(TEST_GameFontNormal)`);
  setCombat(addon, true);
  addon.eval('__wfgWorld.holdSecret(TEST_Hidden, "ButtonState") ns.Try("skin", ns.Theme.Button, TEST_Hidden)');
  expect(addon.eval("return { #ns.errors, ns.Theme.LabelFonts(TEST_Hidden) ~= nil }"), "no error, the copies given").toEqual([0, true]);
  expect(isTok(addon, addon.eval("return TEST_Hidden:GetFontString().__textColor"), "text"), "a hidden answer counts as enabled").toBe(true);
  setCombat(addon, false);
});

// A frame with a fake fader, shown; the fade tests below set its alpha by hand to stand in for the
// client's animated alpha (Blizzard_NamePlates/Blizzard_NamePlateUnitFrame.lua reads GetAlpha mid-fade the same way).
const fadeFrame = () => loggedIn(FAKE_FADES + 'local f = CreateFrame("Frame", "TEST_F", UIParent) __fakeFader(f) f:Show()');
// The last fade started, as { from, to, duration }.
const lastFade = (addon) => addon.eval("local g = __fades[#__fades] return { g.from, g.to, g.duration }");

it("motion: a fade that turns back starts from where the frame is (H62-2)", () => {
  const addon = fadeFrame();
  addon.eval("ns.Theme.FadeOut(TEST_F, 0.6) TEST_F:SetAlpha(0.4) ns.Theme.FadeIn(TEST_F, 0.1)");
  expect(lastFade(addon), "a fade-in during a fade-out goes on from the alpha it has").toEqual([0.4, 1, 0.1]);
  addon.eval("TEST_F:SetAlpha(0.7) ns.Theme.FadeOut(TEST_F, 0.1)");
  expect(lastFade(addon), "and a fade-out during a fade-in too").toEqual([0.7, 0, 0.1]);
  addon.eval("__finishFades() TEST_F:Show() ns.Theme.FadeIn(TEST_F)");
  expect(lastFade(addon)[0], "a frame that is not fading starts from 0").toBe(0);
});

it("motion: a second fade-out leaves the first to finish, and each call's done runs once (H62-1)", () => {
  const addon = fadeFrame();
  addon.eval("__done = 0 ns.Theme.FadeOut(TEST_F, 0.2, function() __done = __done + 1 end) ns.Theme.FadeOut(TEST_F, 0.2, function() __done = __done + 10 end)");
  expect(addon.eval("return { #__fades, ns.Theme.FadingOut(TEST_F) }"), "one fade, and the frame is fading out").toEqual([1, true]);
  addon.eval("__finishFades()");
  expect(addon.eval("return { __done, TEST_F:IsShown() }"), "each call's done ran, once").toEqual([11, false]);
  addon.eval("TEST_F:Show() ns.Theme.FadeOut(TEST_F) ns.Theme.FadeIn(TEST_F)");
  expect(addon.eval("return ns.Theme.FadingOut(TEST_F)"), "a fade-in turns it back").toBe(false);
  addon.eval("__fades = {} ns.Theme.FadeOut(TEST_F) ns.Theme.StopFade(TEST_F)");
  expect(addon.eval("return ns.Theme.FadingOut(TEST_F)"), "so does StopFade").toBe(false);
  addon.eval("TEST_F:Show() ns.Theme.FadeOut(TEST_F) __finishFades()");
  expect(addon.eval("return { ns.Theme.FadingOut(TEST_F), TEST_F:IsShown() }"), "when it ends the frame is hidden and no longer fading out").toEqual([false, false]);
});

it("motion: a fade on a mover's frame runs to and from its opacity, not full (H62-R1)", () => {
  const addon = loggedIn(FAKE_FADES);
  addon.eval('__box = CreateFrame("Frame", "TESTONLY_Box", UIParent) __box:SetSize(200, 40) ns.Mover(__box, "box", "TEST-ONLY box", { "BOTTOM", "BOTTOM", 0, 100 })');
  addon.eval('ns.SetMoverAlpha("box", 0.5) __fakeFader(__box) __box:Hide() ns.Theme.FadeIn(__box)');
  expect(lastFade(addon).slice(0, 2), "fades in up to the opacity").toEqual([0, 0.5]);
  addon.eval("__finishFades()");
  expect(addon.eval("return __box:GetAlpha()"), "and rests there").toBe(0.5);
  addon.eval("ns.Theme.FadeOut(__box)");
  expect(lastFade(addon).slice(0, 2), "fades out from the opacity").toEqual([0.5, 0]);
  addon.eval("__finishFades()");
  expect(addon.eval("return { __box:GetAlpha(), __box:IsShown() }"), "hidden, ready to come back at the opacity").toEqual([0.5, false]);
});

it("motion: a fade playing when a fight starts finishes within 0.15 s (H62-R2)", () => {
  const addon = fadeFrame();
  addon.eval("ns.Theme.FadeOut(TEST_F, 0.35, function() __ended = true end) TEST_F:SetAlpha(0.8)");
  addon.fire("PLAYER_REGEN_DISABLED");
  expect(lastFade(addon), "the long fade goes on from its alpha over the combat length").toEqual([0.8, 0, 0.15]);
  expect(addon.eval("return ns.Theme.FadingOut(TEST_F)"), "still a fade-out").toBe(true);
  addon.eval("__finishFades()");
  expect(addon.eval("return { __ended, TEST_F:IsShown() }"), "with the same done").toEqual([true, false]);
  addon.eval("__fades = {} TEST_F:Show() ns.Theme.FadeIn(TEST_F, 0.1) TEST_F:Show() __fades = {}");
  addon.fire("PLAYER_REGEN_DISABLED");
  expect(addon.eval("return #__fades"), "a short fade is left alone").toBe(0);
  addon.eval("ns.Theme.FadeIn(TEST_F, 0.3) __fades = {} __fades[0] = nil ns.Theme.StopFade(TEST_F)");
  addon.fire("PLAYER_REGEN_DISABLED");
  expect(addon.eval("return #__fades"), "and a stopped fade is not replayed").toBe(0);
});

it("motion: a second fade-out's done still runs when the first fade ends, after the first one's", () => {
  const addon = fadeFrame();
  addon.eval("__order = {} ns.Theme.FadeOut(TEST_F, 0.1, function() __order[#__order + 1] = 'a' end)");
  addon.eval("ns.Theme.FadeOut(TEST_F, 0.1, function() __order[#__order + 1] = 'b' end) ns.Theme.FadeOut(TEST_F)");
  expect(addon.eval("return #__order"), "nothing runs before the fade ends").toBe(0);
  addon.eval("__finishFades()");
  expect(addon.eval("return { __order[1], __order[2], #__order, TEST_F:IsShown() }"), "both callbacks, in order, once each").toEqual(["a", "b", 2, false]);
});
