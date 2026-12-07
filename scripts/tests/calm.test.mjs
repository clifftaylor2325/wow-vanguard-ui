// calm: Vanguard's real Lua in the TEST-ONLY headless client (scripts/lib/lua-harness.mjs).
// The Calm HUD (Core/Visibility.lua): one switch that quiets the whole HUD out of combat, each
// part dimmed, faded away until the mouse is over it, or left as it is.

import { expect, it } from "vitest";
import { ACTIONS_ENV, DATA_ENV, STRIP_ENV, UNITS_ENV, loggedIn, setCombat } from "./helpers.mjs";

const ENV = UNITS_ENV + ACTIONS_ENV + STRIP_ENV + DATA_ENV;
const SWITCH = "Calm HUD out of combat";
const DIM = "[combat] show; [harm,nodead] show; dim";
const HIDE = "[combat] show; [harm,nodead] show; fade";
// The action bars' wake clause: they also come back in a vehicle, a possess or an override bar.
const WAKE = "[vehicleui][possessbar][overridebar] show; ";

// TEST-ONLY: runs the setter of the General page's row `label` (a check row's is its 4th field, a cycle's its 5th) with a Lua value.
const setRow = (addon, label, lua, field = 5) => addon.eval(`
  for _, p in ipairs(ns.Options.PAGES) do
    if p.key == "general" then
      for _, row in ipairs(p.rows()) do if row[2] == "${label}" then row[${field}](${lua}) return true end end
    end
  end
  return false`);

// Turns the Calm HUD on or off from its switch on the General page.
const calmOn = (addon, on = true) => setRow(addon, SWITCH, String(on), 4);

// A frame's Calm HUD: its state driver, its alpha to the hundredth, and whether it feels the mouse without taking clicks.
const calm = (addon, name) => addon.eval(`local f = ${name}
  return { state = f.__states and f.__states.vgvis or "none", alpha = math.floor(f:GetAlpha() * 100 + 0.5) / 100,
    feels = f.__mouseMotion == true and f.__mouseClick == false }`);

it("Calm HUD: one switch quiets the whole HUD out of combat, each part as its default, back for a fight or the mouse", () => {
  const addon = loggedIn(ENV);
  expect(["Vanguard_player", "Vanguard_PlayerAuras", "Vanguard_Minimap", "Vanguard_BrokerStrip"].map((f) => calm(addon, f).state), "off by default: no part is calm")
    .toEqual(["none", "none", "none", "none"]);
  expect(calm(addon, "Vanguard_Bar1"), "a bar keeps its own Always").toMatchObject({ state: "show", alpha: 1 });
  expect(calmOn(addon), "the General page has the switch").toBe(true);
  expect(addon.eval("return VanguardDB.profiles.Default.UnitFrames.calm"), "it is the Calm HUD's own setting").toBe(true);
  expect(calm(addon, "Vanguard_player"), "your frames dim, and keep their clicks").toEqual({ state: DIM, alpha: 0.35, feels: false });
  expect(calm(addon, "Vanguard_Bar1"), "the action bars dim, and come back in a vehicle").toMatchObject({ state: WAKE + DIM, alpha: 0.35 });
  expect(addon.eval("return Vanguard_Bar1.__states.visibility"), "a dimmed bar stays shown, so its keys and clicks work").toBe("show");
  expect(calm(addon, "Vanguard_PlayerAuras"), "your buffs dim, and feel the mouse").toEqual({ state: DIM, alpha: 0.35, feels: true });
  expect(calm(addon, "Vanguard_InfoStrip"), "the info strip dims").toMatchObject({ state: DIM, alpha: 0.35 });
  expect(calm(addon, "Vanguard_BrokerStrip"), "the broker strip dims").toMatchObject({ state: DIM, alpha: 0.35 });
  expect(calm(addon, "Vanguard_xpbar"), "the XP bar hides until the mouse is over it").toMatchObject({ state: HIDE, alpha: 0 });
  expect(calm(addon, "Vanguard_Minimap"), "the minimap is left as it is").toEqual({ state: "none", alpha: 1, feels: false });
  addon.hover("Vanguard_PlayerAuras");
  expect(calm(addon, "Vanguard_PlayerAuras").alpha, "under the mouse a part is at full strength").toBe(1);
  addon.hover(null);
  expect(calm(addon, "Vanguard_PlayerAuras").alpha, "and quiet again when it leaves").toBe(0.35);
  addon.eval('Vanguard_Bar1:SetAttribute("state-vgvis", "show") Vanguard_xpbar:SetAttribute("state-vgvis", "show")');
  expect([calm(addon, "Vanguard_Bar1").alpha, calm(addon, "Vanguard_xpbar").alpha], "a fight or a hostile target: the client says show").toEqual([1, 1]);
});

it("Calm HUD: a pad over every row of your buffs and debuffs brings the whole block back from any row", () => {
  const addon = loggedIn(ENV);
  calmOn(addon);
  const pad = "Vanguard_PlayerAuras.vgHoverArea";
  expect(addon.eval(`local p, h = ${pad}, Vanguard_PlayerAuras
    return { p:GetHeight() > h:GetHeight(), p:GetWidth() == h:GetWidth(), p.__mouseMotion == true, p.__mouseClick == false }`),
    "taller than the one-row holder, as wide, feeling the mouse without taking clicks").toEqual([true, true, true, true]);
  addon.hover(pad);
  expect(calm(addon, "Vanguard_PlayerAuras").alpha, "the pointer on a lower row: the block is at full strength").toBe(1);
  addon.hover(null);
  expect(calm(addon, "Vanguard_PlayerAuras").alpha, "and quiet again when it leaves").toBe(0.35);
  addon.hover("Vanguard_PlayerAuras");
  addon.eval(`${pad}.__mouseOver = true`);
  addon.hover(null);
  expect(calm(addon, "Vanguard_PlayerAuras").alpha, "moving off the first row onto a lower one (a buff the client keeps unhooked) keeps it back").toBe(1);
});

it("Calm HUD: each part's choice applies at once, a part's own Visibility wins, and a change in combat waits", () => {
  const addon = loggedIn(ENV);
  calmOn(addon);
  expect(setRow(addon, "Action bars", '"hide"'), "the General page has a row per part").toBe(true);
  expect(calm(addon, "Vanguard_Bar1"), "Hide: the bar fades away until the mouse is over it, and comes back in a vehicle").toMatchObject({ state: WAKE + HIDE, alpha: 0 });
  expect(calm(addon, "Vanguard_PlayerAuras").state, "only the action bars wake in a vehicle: your buffs stay calm").toBe(DIM);
  setRow(addon, "Minimap", '"dim"');
  expect(calm(addon, "Vanguard_Minimap"), "Dim: the minimap dims, its holder feeling the mouse").toEqual({ state: DIM, alpha: 0.35, feels: true });
  setRow(addon, "Unit frames", '"leave"');
  expect(calm(addon, "Vanguard_player"), "Leave as is: your frames come back").toMatchObject({ state: "show", alpha: 1 });
  addon.eval('VanguardDB.profiles.Default.InfoStrip.visibility = "combat" ns.GetModule("InfoStrip").ApplyVisibility()');
  expect(calm(addon, "Vanguard_InfoStrip").state, "a strip shown In combat keeps its own setting").toBe("[combat] show; hide");
  setCombat(addon, true);
  calmOn(addon, false);
  expect(calm(addon, "Vanguard_Bar1").state, "switching it off in combat waits").toBe(WAKE + HIDE);
  setCombat(addon, false);
  expect(["Vanguard_Bar1", "Vanguard_Minimap", "Vanguard_PlayerAuras", "Vanguard_xpbar"].map((f) => calm(addon, f)), "and brings every part back when the fight ends")
    .toEqual([{ state: "show", alpha: 1, feels: false }, { state: "show", alpha: 1, feels: true }, { state: "show", alpha: 1, feels: true }, { state: "show", alpha: 1, feels: false }]);
});

it("Calm HUD: a profile that had it on keeps it on your frames only, and your frames never fade away", () => {
  const before = loggedIn(ENV, { savedVariables: "VanguardDB.profiles.Default = { UnitFrames = { calm = true } }" });
  expect(before.eval("local s = VanguardDB.profiles.Default.UnitFrames return { s.calmFrames, s.calmBars, s.calmAuras, s.calmXP, s.calmMinimap }"), "the rest of the HUD is left as it is")
    .toEqual(["dim", "leave", "leave", "leave", "leave"]);
  expect([calm(before, "Vanguard_player").state, calm(before, "Vanguard_Bar1").state], "so only your frames dim").toEqual([DIM, "show"]);
  const picked = loggedIn(ENV, { savedVariables: 'VanguardDB.profiles.Default = { UnitFrames = { calm = true, calmBars = "dim", calmFrames = "hide" } }' });
  expect(picked.eval("return VanguardDB.profiles.Default.UnitFrames.calmBars"), "choices already made stay").toBe("dim");
  expect([calm(picked, "Vanguard_player").state, calm(picked, "Vanguard_Bar1").state], "Hide isn't a choice for your frames: left as they are").toEqual(["none", WAKE + DIM]);
});

it("Calm HUD: a Versus deck turned on in a fight joins it when the fight ends", () => {
  const addon = loggedIn(ENV);
  calmOn(addon);
  setCombat(addon, true);
  addon.eval('local UF = ns.GetModule("UnitFrames") UF.settings.deck = true UF.ApplyDeck()');
  expect(addon.eval('return ns.GetModule("UnitFrames").deck == nil'), "nothing is built in the fight").toBe(true);
  setCombat(addon, false);
  expect(calm(addon, 'ns.GetModule("UnitFrames").deck').state, "built after it, and dimmed with your frames").toBe(DIM);
});

it("Calm HUD: a frame the client keeps from addons inside a part is left unhooked, so switching it on catches no error", () => {
  const addon = loggedIn(ENV);
  addon.eval(`local box = CreateFrame("Frame", nil, Vanguard_PlayerAuras)
    TEST_Forbidden = CreateFrame("Button", nil, box)
    TEST_Forbidden.IsForbidden = function() return true end`);
  calmOn(addon);
  expect(calm(addon, "Vanguard_PlayerAuras").state, "your buffs still dim").toBe(DIM);
  expect(addon.eval('return ns.FrameState("vgHoverOf")[TEST_Forbidden] == nil'), "the forbidden button is not hooked").toBe(true);
});

it("Calm HUD: the client's aura buttons, whose tooltip handlers it keeps, are left unhooked, so your buffs join it with no error", () => {
  const addon = loggedIn(ENV);
  calmOn(addon);
  expect(calm(addon, "Vanguard_PlayerAuras").state, "your buffs still dim").toBe(DIM);
  const hooked = addon.eval(`local n, hooked = 0, 0
    for _, f in ipairs(__wfgStub.frames) do
      if f.__kind == "AuraButton" and f.__forbiddenScripts then n = n + 1 hooked = hooked + (ns.FrameState("vgHoverOf")[f] and 1 or 0) end
    end
    return { n > 0, hooked, #ns.errors }`);
  expect(hooked, "the aura buttons are there, none is hooked, and nothing was caught").toEqual([true, 0, 0]);
});

// Which parts of a frame take the mouse, by name (TEST-ONLY): the frame itself and every frame inside it, each as
// "click" (clicks land on it), "motion" (the mouse over it only) or "none".
const MOUSE_LUA = `local out = {}
  local top = %FRAME%
  local named = { [top.health] = "health", [top.power] = "power", [top.layer] = "layer" }
  local function walk(f, name)
    local click, motion = f:IsMouseClickEnabled(), f:IsMouseMotionEnabled()
    out[name] = click and "click" or (motion and "motion" or "none")
    for i, child in ipairs({ f:GetChildren() }) do walk(child, name .. "." .. (named[child] or i)) end
  end
  walk(top, "frame")
  return out`;

it("harness: setting or hooking a mouse script takes the mouse for a plain frame, clicks too, as the client does", () => {
  const addon = loggedIn(ENV);
  const got = addon.eval(`local a, b, c = CreateFrame("Frame"), CreateFrame("Frame"), CreateFrame("Frame")
    a:HookScript("OnEnter", function() end) b:SetScript("OnLeave", function() end) c:SetScript("OnEnter", nil)
    return { a:IsMouseClickEnabled(), a:IsMouseMotionEnabled(), b:IsMouseClickEnabled(), c:IsMouseClickEnabled() }`);
  expect(got, "a hook and a handler each take the mouse; clearing a handler takes none").toEqual([true, true, true, false]);
});

it("Calm HUD: watching the mouse over your frames leaves their bars and text layer click-through, so a click anywhere on a frame reaches it", () => {
  const addon = loggedIn(ENV);
  const frames = ["Vanguard_player", "Vanguard_target"];
  // Which parts of each frame take the mouse now.
  const mouse = () => frames.map((name) => addon.eval(MOUSE_LUA.replace("%FRAME%", name)));
  const before = mouse();
  calmOn(addon);
  const after = mouse();
  expect(after, "no part of either frame takes the mouse it didn't before (the target's aura buttons keep theirs)").toEqual(before);
  for (const parts of after) {
    expect([parts.frame, parts["frame.health"], parts["frame.power"], parts["frame.health.layer"]], "the frame takes the clicks; its bars and the layer over its health bar take none").toEqual(["click", "none", "none", "none"]);
  }
  expect(calm(addon, "Vanguard_PlayerAuras"), "a part's own holder feels the mouse without taking clicks").toMatchObject({ state: DIM, feels: true });
});

it("Calm HUD: a protected frame watched in a fight is hooked once it ends, its mouse as it was", () => {
  const addon = loggedIn(ENV);
  const band = "Vanguard_Keystone.inner";
  addon.eval(`${band}.IsProtected = function() return true end`);
  setCombat(addon, true);
  addon.eval(`ns.Visibility.WatchHover(${band})`);
  // Whether the band is hooked, and whether it takes clicks.
  const hooked = () => addon.eval(`return { ns.FrameState("vgHoverOf")[${band}] ~= nil, ${band}:IsMouseClickEnabled() }`);
  expect(hooked(), "in the fight: not hooked yet, and it takes no clicks").toEqual([false, false]);
  setCombat(addon, false);
  expect(hooked(), "after it: hooked, and still no clicks").toEqual([true, false]);
});

it("Calm HUD: a protected part inside a watched frame, hooked in a fight, is left as the client made it, where a change would be refused", () => {
  const addon = loggedIn(ENV);
  addon.eval("Vanguard_Keystone.inner.IsProtected = function() return true end");
  setCombat(addon, true);
  addon.eval("ns.Visibility.WatchHover(Vanguard_Keystone)");
  expect(addon.eval("return { Vanguard_Keystone:IsMouseClickEnabled(), Vanguard_Keystone.inner:IsMouseClickEnabled() }"), "the frame gets its mouse back; the protected part keeps what the hook gave it").toEqual([false, true]);
  setCombat(addon, false);
});

// TEST-ONLY: makes a frame's mouse reads (clicks, motion) secret, as the client can on a frame of its own; `after` keeps
// them plain until the frame's first mouse hook.
const SECRET_MOUSE = (name, after = false) => `local f, hidden = ${name}, ${!after}
  local hook = f.HookScript
  f.HookScript = function(...) hidden = true return hook(...) end
  local secret = __wfgStub.world.secret
  local click, motion = f.IsMouseClickEnabled, f.IsMouseMotionEnabled
  f.IsMouseClickEnabled = function(self) if hidden then return secret(click(self)) end return click(self) end
  f.IsMouseMotionEnabled = function(self) if hidden then return secret(motion(self)) end return motion(self) end`;

it("Calm HUD: a part whose mouse the client holds secret is left unhooked, with no error, and the rest of the frame is still watched", () => {
  const addon = loggedIn(ENV);
  addon.eval(SECRET_MOUSE("Vanguard_player.power"));
  calmOn(addon);
  const got = addon.eval(`local hover = ns.FrameState("vgHoverOf")
    return { #ns.errors, hover[Vanguard_player.power] ~= nil, hover[Vanguard_player.health] ~= nil, rawget(Vanguard_player.power, "__mouseClick") or false }`);
  expect(got, "nothing caught; the secret part is left out and keeps its mouse; its sibling is watched").toEqual([0, false, true, false]);
});

it("Calm HUD: a part whose mouse turns secret once hooked gets back the mouse it had, with no error", () => {
  const addon = loggedIn(ENV);
  addon.eval(SECRET_MOUSE("Vanguard_player.power", true));
  calmOn(addon);
  const got = addon.eval(`return { #ns.errors, ns.FrameState("vgHoverOf")[Vanguard_player.power] ~= nil,
    rawget(Vanguard_player.power, "__mouseClick"), rawget(Vanguard_player.power, "__mouseMotion") }`);
  expect(got, "nothing caught; hooked, and its clicks and motion set back off").toEqual([0, true, false, false]);
});

it("Calm HUD: a fading part whose mouse the client holds secret is left as it is rather than made to feel the mouse", () => {
  const addon = loggedIn(ENV);
  addon.eval(SECRET_MOUSE("Vanguard_PlayerAuras"));
  calmOn(addon);
  expect(addon.eval("return #ns.errors"), "nothing caught").toBe(0);
  expect(calm(addon, "Vanguard_PlayerAuras"), "it still dims, and its mouse is left alone").toMatchObject({ state: DIM, feels: false });
});

it("H46-21-54 the keystone band dims with the Calm HUD without ever feeling the mouse", () => {
  const addon = loggedIn(ENV);
  calmOn(addon);
  expect(calm(addon, "Vanguard_Keystone.inner"), "it takes the dim state and does not feel the mouse").toEqual({ state: DIM, alpha: 0.35, feels: false });
  addon.hover("Vanguard_Keystone.inner");
  expect(addon.eval("return math.floor(Vanguard_Keystone.inner:GetAlpha() * 100 + 0.5) / 100"), "pointing at it leaves it at the calm alpha").toBe(0.35);
});

it("calm HUD rows: the unit frames' Dim and Leave as is sit in the columns the other rows use, with Hide's place left empty", () => {
  const addon = loggedIn(ENV);
  addon.eval("__wfgStub.textMetrics = 'font'");
  addon.eval('ns.Options.Show("general") ns.Options.ShowTab("Calm HUD")');
  // Every shown choice row of the page under the options window: its caption, and each segment's text, left edge and shown state.
  const rows = addon.eval(`local out = {} local function w(f) for _, c in ipairs({ f:GetChildren() }) do
    if c:IsVisible() and c.segments then local s = {} for _, g in ipairs(c.segments) do s[#s + 1] = { g.text:GetText(), math.floor(g:GetLeft()), g:IsShown() } end out[c.label:GetText()] = s end w(c) end end
    w(Vanguard_Options) return out`);
  const bars = rows["Action bars"], frames = rows["Unit frames"];
  expect(bars.length, "the other rows have three segments").toBe(3);
  expect([frames[0][1], frames[2][1]], "Dim and Leave as is line up with the bars row").toEqual([bars[0][1], bars[2][1]]);
  expect(frames.map((s) => s[2]), "Hide's place on the unit frames row is not drawn").toEqual([true, false, true]);
});

// TEST-ONLY: holds every engine aura button back from addon code, as the client does while aura information is secret
// (Interface/AddOns/Blizzard_AuraContainer/Blizzard_AuraContainerFrameProviders.lua:79-86 applies
// AuraContainerUtil.ApplyAccessRestrictions to each button it makes, never to the container;
// Blizzard_AuraContainerShared.lua AccessRestrictionFlags = DenyTaintedAccessWhenAurasAreSecret;
// Blizzard_APIDocumentationGenerated/SimpleFrameScriptObjectAPIDocumentation.lua IsForbidden stays false).
const holdButtons = (addon) => addon.eval(`__wfgWorld.aurasSecret = true
  local n = 0
  for _, f in ipairs(__wfgStub.frames) do if f.__kind == "AuraButton" then __wfgWorld.holdAccess(f) n = n + 1 end end
  return n`);

it("H63-2-1 Calm HUD: your buffs dim while the client holds their aura buttons back, with no error", () => {
  const addon = loggedIn(ENV);
  expect(holdButtons(addon), "the buffs have aura buttons to hold").toBeGreaterThan(0);
  expect(calmOn(addon)).toBe(true);
  expect(addon.eval("return #ns.errors"), "nothing raised").toBe(0);
  expect(calm(addon, "Vanguard_PlayerAuras").state, "the block dims").toBe(DIM);
});

it("H63-2-1 Calm HUD: once the buttons are let go, the block still dims and wakes over its hover pad", () => {
  const addon = loggedIn(ENV);
  holdButtons(addon);
  calmOn(addon);
  addon.eval("__wfgWorld.aurasSecret = false for _, f in ipairs(__wfgStub.frames) do if f.__kind == 'AuraButton' then __wfgWorld.releaseAccess(f) end end");
  expect(calm(addon, "Vanguard_PlayerAuras").alpha, "dimmed").toBe(0.35);
  addon.hover("Vanguard_PlayerAuras.vgHoverArea");
  expect(calm(addon, "Vanguard_PlayerAuras").alpha, "the mouse over the pad wakes the block").toBe(1);
  addon.hover(null);
  expect(calm(addon, "Vanguard_PlayerAuras").alpha, "and it dims again").toBe(0.35);
});
