// cooldownglow: the Cooldown Manager refresh-window glow (Modules/CooldownGlow.lua) in the TEST-ONLY headless client.

import { expect, it } from "vitest";
import { CLICK_LUA, TOOLS_ENV, UNITS_ENV, chatHas, loggedIn } from "./helpers.mjs";

const ON = "VanguardDB.profiles = { Default = { CooldownGlow = { glow = true } } }";

// TEST-ONLY: the buff row's first item tracks aura 77 on the player.
const ITEM = "BuffIconCooldownViewer.items[1].auraInstanceID = 77\n";

// TEST-ONLY curves: a step curve, and a duration object (a userdata, as the client's) that evaluates itself against one (a hidden answer with __hidden).
const CURVE_ENV = `
  Enum = Enum or {}
  Enum.LuaCurveType = { Step = 1 }
  C_CurveUtil.CreateCurve = function()
    local c = { pts = {} }
    function c:SetType(t) self.kind = t end
    function c:AddPoint(x, y) self.pts[#self.pts + 1] = { x = x, y = y } end
    function c:Evaluate(x) local y for _, p in ipairs(self.pts) do if p.x <= x then y = p.y end end return y end
    return c
  end
  local get = C_UnitAuras.GetAuraDuration
  C_UnitAuras.GetAuraDuration = function(unit, id)
    local d = get(unit, id)
    if d == nil then return nil end
    return __wfgUserdata({ EvaluateRemainingPercent = function(_, curve)
      local y = curve:Evaluate(d:GetRemainingDuration() / d:GetTotalDuration())
      return __hidden and { __secret = true, n = y } or y
    end })
  end
`;

// Whether the glow's look runs: its job on the shared ticker (scope:Every, Core/ModuleScope.lua and Core/Ticker.lua).
const looking = (addon) => addon.eval("return ns.ticker.vgJobs['cooldown glow'] ~= nil");

// The glow ring state of the buff row's first item: shown and its opacity.
const ring = (addon) => addon.eval("local g = ns.FrameState('vgGlow')[BuffIconCooldownViewer.items[1]] return g and { g[1]:IsShown(), g[1]:GetAlpha() } or false");

// Whether the ring is lit.
const lit = (addon) => { const r = ring(addon); return Boolean(r && r[0]); };

// A player buff of 20 seconds with `left` seconds still to run.
const buff = (addon, left) => {
  addon.world.addAura("player", { name: "TEST-ONLY Rejuvenation", duration: 20, auraInstanceID: 77 });
  addon.advance(20 - left);
};

it("cooldown glow: off by default, nothing looks at the buffs", () => {
  const addon = loggedIn(UNITS_ENV + TOOLS_ENV + ITEM);
  buff(addon, 2);
  addon.advance(1);
  expect([ring(addon), looking(addon)], "no ring, no timer").toEqual([false, false]);
});

it("cooldown glow: plain numbers light the ring under the share and put it out above it or when the aura ends", () => {
  const addon = loggedIn(UNITS_ENV + TOOLS_ENV + ITEM, { savedVariables: ON });
  buff(addon, 15);
  expect(lit(addon), "15 of 20 seconds left: dark").toBe(false);
  addon.advance(10);
  expect(lit(addon), "5 of 20 left (25 %): lit").toBe(true);
  addon.world.removeAura("player", "TEST-ONLY Rejuvenation");
  addon.advance(1);
  expect(lit(addon), "the aura gone: dark").toBe(false);
  addon.eval("BuffIconCooldownViewer.items[1].auraInstanceID = nil");
  addon.advance(1);
  expect(lit(addon), "an item with no aura: dark").toBe(false);
});

it("cooldown glow: secret times show no glow and no error; a hidden item has none", () => {
  const addon = loggedIn(UNITS_ENV + TOOLS_ENV + ITEM, { savedVariables: ON });
  addon.world.addAura("player", { name: "TEST-ONLY Hidden", duration: { __secret: true }, expirationTime: { __secret: true }, auraInstanceID: 77 });
  addon.advance(2);
  expect(lit(addon), "hidden times: no glow").toBe(false);
  addon.eval("BuffIconCooldownViewer.items[1].auraInstanceID = { __secret = true }");
  addon.advance(1);
  expect(lit(addon), "a hidden aura id: still no glow").toBe(false);
  addon.eval("C_UnitAuras.GetAuraDataByAuraInstanceID = nil");
  addon.advance(1);
  expect(lit(addon), "a client without aura data: no glow").toBe(false);
});

it("cooldown glow: where the client has curves, the duration object goes to the game and a hidden answer lights the ring", () => {
  const addon = loggedIn(UNITS_ENV + TOOLS_ENV + CURVE_ENV + ITEM, { savedVariables: ON });
  buff(addon, 15);
  expect(lit(addon), "above the share: curve says 0, ring dark").toBe(false);
  addon.advance(10);
  expect(ring(addon), "under the share: curve says 1, ring lit at full strength").toEqual([true, 1]);
  addon.eval("__hidden = true");
  addon.advance(1);
  expect(lit(addon), "a hidden answer is handed to the ring as it is").toBe(true);
  addon.eval("BuffIconCooldownViewer.items[1].IsShown = function() return { __secret = true } end");
  addon.advance(1);
  expect(lit(addon), "the item's shown state is never read (the client may hide it), so the ring stays lit").toBe(true);
  addon.eval("BuffIconCooldownViewer.items[1].IsShown = nil BuffIconCooldownViewer.items[1]:Hide()");
  addon.advance(1);
  expect(addon.eval("return ns.FrameState('vgGlow')[BuffIconCooldownViewer.items[1]][1]:IsVisible()"), "a hidden item hides its ring with it").toBe(false);
});

it("cooldown glow: an aura whose times are hidden still lights through the client's duration object, a userdata", () => {
  const HIDDEN_TIMES = `C_UnitAuras.GetAuraDuration = function()
    return __wfgUserdata({ EvaluateRemainingPercent = function() return __wfgWorld.secret(__answer) end })
  end
`;
  const addon = loggedIn(UNITS_ENV + TOOLS_ENV + CURVE_ENV + HIDDEN_TIMES + ITEM, { savedVariables: ON });
  addon.world.addAura("player", { name: "TEST-ONLY Hidden", duration: { __secret: true }, expirationTime: { __secret: true }, auraInstanceID: 77 });
  expect(addon.eval("return type(C_UnitAuras.GetAuraDuration('player', 77))"), "the client's duration object").toBe("userdata");
  addon.eval("__answer = 1");
  addon.advance(1);
  expect(lit(addon), "the curve's hidden answer goes to the ring, which shows").toBe(true);
  addon.eval("C_UnitAuras.GetAuraDuration = function() return __wfgUserdata({}) end");
  addon.advance(1);
  expect([lit(addon), addon.eval("return #ns.errors")], "an object without the method: dark, no error").toEqual([false, 0]);
});

it("cooldown glow: a hidden aura id or unit is never handed to the client (it refuses one from addons), so the ring stays dark with no error", () => {
  const ASKED = `__secretAsks = 0
    local duration = C_UnitAuras.GetAuraDuration
    C_UnitAuras.GetAuraDuration = function(unit, id)
      if issecretvalue(id) or issecretvalue(unit) then __secretAsks = __secretAsks + 1 end
      return duration(unit, id)
    end
  `;
  const addon = loggedIn(UNITS_ENV + TOOLS_ENV + CURVE_ENV + ASKED + ITEM, { savedVariables: ON });
  buff(addon, 5);
  addon.advance(1);
  expect(lit(addon), "a plain id under the share: lit").toBe(true);
  addon.eval("BuffIconCooldownViewer.items[1].auraInstanceID = __wfgWorld.secret(77)");
  addon.advance(1);
  expect([lit(addon), addon.eval("return __secretAsks")], "a hidden id: dark, and never passed on").toEqual([false, 0]);
  addon.eval("BuffIconCooldownViewer.items[1].auraInstanceID = 77 BuffIconCooldownViewer.items[1].auraDataUnit = __wfgWorld.secret('player')");
  addon.advance(1);
  expect([lit(addon), addon.eval("return __secretAsks")], "a hidden unit: the same").toEqual([false, 0]);
});

it("cooldown glow: plain numbers are read only when the client says the aura's values are not hidden", () => {
  const addon = loggedIn(UNITS_ENV + TOOLS_ENV + ITEM + "C_CurveUtil = nil", { savedVariables: ON });
  buff(addon, 5);
  addon.advance(1);
  expect(lit(addon), "readable: lit").toBe(true);
  addon.eval("__readAura = C_UnitAuras.GetAuraDataByAuraInstanceID C_Secrets.ShouldUnitAuraInstanceBeSecret = function() return true end");
  addon.eval("C_UnitAuras.GetAuraDataByAuraInstanceID = function() error('TEST-ONLY: a hidden aura was read') end");
  addon.advance(1);
  expect(lit(addon), "the client says hidden: dark, and the data is not asked for").toBe(false);
  addon.eval("C_Secrets.ShouldUnitAuraInstanceBeSecret = function() error('TEST-ONLY') end");
  addon.advance(1);
  expect(lit(addon), "an error counts as hidden").toBe(false);
  addon.eval("C_Secrets.ShouldUnitAuraInstanceBeSecret = function() return __wfgWorld.secret(false) end");
  addon.advance(1);
  expect(lit(addon), "so does a hidden answer").toBe(false);
  addon.eval("C_Secrets.ShouldUnitAuraInstanceBeSecret = nil C_UnitAuras.GetAuraDataByAuraInstanceID = __readAura");
  addon.advance(1);
  expect(lit(addon), "a client without the question: read while auras are readable").toBe(true);
  addon.eval("__wfgWorld.aurasSecret = true");
  addon.advance(1);
  expect(lit(addon), "and not while they are hidden").toBe(false);
});

it("cooldown glow: a curve the client can't evaluate falls back to plain numbers", () => {
  const addon = loggedIn(UNITS_ENV + TOOLS_ENV + CURVE_ENV + ITEM + "Enum.LuaCurveType = nil\nC_UnitAuras.GetAuraDuration = nil", { savedVariables: ON });
  buff(addon, 5);
  addon.advance(1);
  expect(lit(addon), "plain numbers still light it").toBe(true);
  const none = loggedIn(UNITS_ENV + TOOLS_ENV + ITEM + "C_CurveUtil = nil", { savedVariables: ON });
  buff(none, 5);
  none.advance(1);
  expect(lit(none), "no curves: plain numbers").toBe(true);
});

it("cooldown glow: /vg cdmglow and the options switch it at once, and the share is kept to 10 to 60", () => {
  const addon = loggedIn(UNITS_ENV + TOOLS_ENV + ITEM + CLICK_LUA);
  buff(addon, 5);
  addon.slash("cdmglow on");
  expect([lit(addon), chatHas(addon, /Cooldown Manager glow on: under 30 percent left/), looking(addon)], "on lights it now and keeps looking").toEqual([true, true, true]);
  addon.slash("cdmglow 80");
  expect(addon.eval("return VanguardDB.profiles.Default.CooldownGlow.percent"), "the share stops at 60").toBe(60);
  addon.slash("cdmglow 1");
  expect(addon.eval("return VanguardDB.profiles.Default.CooldownGlow.percent"), "and at 10").toBe(10);
  addon.slash("cdmglow off");
  expect([lit(addon), chatHas(addon, /Cooldown Manager glow off/), looking(addon)], "off puts it out and stops looking").toEqual([false, true, false]);
  addon.slash("cdmglow");
  expect(addon.eval("return ns.GetModule('CooldownGlow').settings.glow"), "no word toggles").toBe(true);
  addon.slash("");
  addon.eval('ns.Options.Show("cooldowns")');
  addon.eval('__click("Glow a buff near its end")');
  expect(addon.eval("return ns.GetModule('CooldownGlow').settings.glow"), "the options switch turns it off again").toBe(false);
});

it("cooldown glow: /vg cdmglow with the module switched off says so and does not error", () => {
  const addon = loggedIn(UNITS_ENV + TOOLS_ENV + ITEM + CLICK_LUA, { savedVariables: "VanguardDB.profiles = { Default = { modules = { CooldownGlow = false } } }" });
  for (const rest of ["on", "off", "40", ""]) addon.slash(`cdmglow ${rest}`.trim());
  expect([chatHas(addon, /Cooldown Manager glow is off: turn the module on in the options first\./), addon.eval("return #ns.errors")], "the player is told, nothing is recorded").toEqual([true, 0]);
});

it("cooldown glow: a client without timers or without the Cooldown Manager loads cleanly", () => {
  const plain = loggedIn(ITEM.replace(/.*/, "") + "C_Timer = nil", { savedVariables: ON });
  expect([plain.eval("return #ns.errors"), looking(plain)], "no error, and the glow still looks: the ticker is a frame's, not C_Timer").toEqual([0, true]);
  const noTools = loggedIn("", { savedVariables: ON });
  expect(noTools.eval("return #ns.GetModule('CooldownGlow').Items()"), "no rows, no items").toBe(0);
});

// The client raises when aura access is refused: GetAuraDataByAuraInstanceID carries RequiresUnitAuraAccess, whose
// FailureMode is "Error" (/home/user/blizz/forever/Interface/AddOns/Blizzard_APIDocumentationGenerated/
// UnitAuraDocumentation.lua and SecretPredicatesDocumentation.lua; the same on the live tree).
it("H44-8-50 glow: one icon's refused aura read leaves the other icons' glow on and raises no error", () => {
  const env = `
    __item(BuffIconCooldownViewer)
    BuffIconCooldownViewer.items[1].auraInstanceID = 66
    BuffIconCooldownViewer.items[1].auraDataUnit = "target"
    BuffIconCooldownViewer.items[2].auraInstanceID = 77
    C_CurveUtil = nil
    C_Secrets.ShouldUnitAuraInstanceBeSecret = function() return false end
    local read = C_UnitAuras.GetAuraDataByAuraInstanceID
    C_UnitAuras.GetAuraDataByAuraInstanceID = function(unit, id)
      if unit == "target" then error("TEST-ONLY RequiresUnitAuraAccess refused", 0) end
      return read(unit, id)
    end
  `;
  const addon = loggedIn(UNITS_ENV + TOOLS_ENV + env, { savedVariables: ON });
  addon.world.addAura("player", { name: "TEST-ONLY Rejuvenation", duration: 20, auraInstanceID: 77 });
  addon.advance(18);
  const second = addon.eval("local g = ns.FrameState('vgGlow')[BuffIconCooldownViewer.items[2]] return g and g[1]:IsShown() or false");
  expect([second, addon.eval("return #ns.errors")], "item 2 lit, no error").toEqual([true, 0]);
});

it("H55-32 cooldown glow: a share outside 10 to 60 from an edited profile is kept in range, and a non-number is the default", () => {
  // Saved variables with the glow on at a share.
  const saved = (percent) => ({ savedVariables: `VanguardDB.profiles = { Default = { CooldownGlow = { glow = true, percent = ${percent} } } }` });
  const big = loggedIn(UNITS_ENV + TOOLS_ENV + ITEM, saved(500));
  buff(big, 15);
  expect(lit(big), "500 acts as 60: 75 percent left is dark").toBe(false);
  big.advance(5);
  expect(lit(big), "and 50 percent left is lit").toBe(true);
  const small = loggedIn(UNITS_ENV + TOOLS_ENV + ITEM, saved(5));
  buff(small, 5);
  expect(lit(small), "5 acts as 10: 25 percent left is dark").toBe(false);
  small.advance(3.4);
  expect(lit(small), "and 8 percent left (1.6 of 20 seconds) is lit, which a raw 5 would leave dark").toBe(true);
  const text = loggedIn(UNITS_ENV + TOOLS_ENV + ITEM, saved('"x"'));
  buff(text, 5);
  expect(lit(text), "a word acts as the default 30: 25 percent left is lit").toBe(true);
});

it("cooldown glow: the rows are asked for their items once a second, not at every look (the game builds a new list each ask)", () => {
  const COUNT = "__asks = 0 local get = BuffIconCooldownViewer.GetItemFrames function BuffIconCooldownViewer:GetItemFrames() __asks = __asks + 1 return get(self) end\n";
  const addon = loggedIn(UNITS_ENV + TOOLS_ENV + ITEM + COUNT, { savedVariables: ON });
  addon.eval("__asks = 0");
  addon.advance(0.9);
  expect(addon.eval("return __asks"), "three looks inside the second share the list from the last ask").toBe(0);
  addon.advance(0.2);
  expect(addon.eval("return __asks"), "a second on, the rows are asked again").toBe(1);
  addon.eval("local item = __item(BuffIconCooldownViewer) item.auraInstanceID = 78");
  addon.world.addAura("player", { name: "TEST-ONLY Renew", duration: 20, auraInstanceID: 78 });
  addon.advance(19);
  const late = addon.eval("local g = ns.FrameState('vgGlow')[BuffIconCooldownViewer.items[2]] return g and g[1]:IsShown() or false");
  expect(late, "an item that joins the row is picked up at the next ask, and lit").toBe(true);
});
