// hudlayout: Vanguard's real Lua in the TEST-ONLY headless client (scripts/lib/lua-harness.mjs). The HUD layouts
// (Core/HudLayout.lua): the keep's wall and gatehouse and the Standards banners (Modules/UnitFrameLayouts.lua).

import { expect, it } from "vitest";
import { ACTIONS_ENV, CLICK_LUA, MICRO_ENV, RISE, STRIPS_ENV, SWING_ENV, TICKS_ENV, TIDY_ENV, TOTEMS_ENV, UI_ENV, UNITS_ENV, loggedIn, setCombat } from "./helpers.mjs";

// A 1920 x 1080 canvas with the client's percent curve, so a banner can show its percent.
const WIDE = "__wfgStub.setScreen(1920, 1080) CurveConstants = { ScaleTo100 = { Evaluate = function(_, x) return x * 100 end } }";

// A profile saved on a HUD layout, the raid frames off (so the unit frames alone stand around your character).
const onLayout = (layout) => ({ savedVariables: `VanguardDB = { profiles = { Default = { modules = { RaidFrames = false }, hudLayout = "${layout}" } } }` });

// Where a frame's point is pinned (TEST-ONLY reads): the frame it follows, that frame's point and the offsets.
const PIN_LUA = `local q = (%FRAME%).__points["%POINT%"]
  if not q then return "none" end
  local rel = q.rel and q.rel.GetName and q.rel:GetName() or tostring(q.rel)
  return rel .. " " .. q.relPoint .. " " .. math.floor(q.x * 100 + 0.5) / 100 .. " " .. math.floor(q.y * 100 + 0.5) / 100`;

// The pin of `frame`'s `point`.
const pin = (addon, frame, point) => addon.eval(PIN_LUA.replace("%FRAME%", frame).replace("%POINT%", point));

// A frame's width and height in whole units (a pixel-perfect size rounds).
const size = (addon, name) => addon.eval(`return { math.floor(${name}:GetWidth() + 0.5), math.floor(${name}:GetHeight() + 0.5) }`);

// Puts the canvas at w x h and lets the addon refit to it.
const canvas = (addon, w, h) => {
  addon.eval(`__wfgStub.setScreen(${w}, ${h})`);
  addon.fire("UI_SCALE_CHANGED"); addon.fire("DISPLAY_SIZE_CHANGED"); addon.advance(1);
};

// The game's bag and menu bar laid out with its 14 menu buttons (TEST-ONLY), as setuplayouts' whole HUD has it: 412
// units wide, 16 in from the bottom right corner.
const MENU_LUA = "__menuButtons(14) MicroMenuContainer:Layout() BagsBar:Layout()";

it("HUD layouts: a layout's spots win over the modules' defaults, a saved spot over both, a change forgets the saved spots of the layouts it leaves and enters, and the keep holds on wide canvases only", () => {
  const addon = loggedIn(WIDE + UNITS_ENV + UI_ENV + TIDY_ENV + MICRO_ENV + STRIPS_ENV);
  const got = [];
  addon.eval("ns.OnLayoutChanged(function(layout) __layouts = (__layouts or '') .. layout .. ' ' end)");
  expect([addon.eval("return ns.HudLayout()"), addon.eval("return ns.HudLayoutChoices()"), addon.eval("return { ns.MoverPoint('uf_player') }")], "Centered by default: the modules' own spots, risen with the block").toEqual(["centered", [["centered", "Centered"], ["fort", "The keep"], ["standards", "Standards"]], ["BOTTOM", "BOTTOM", -240, 196 + RISE.frames]]);
  addon.eval("ns.SetHudLayout('fort')");
  got.push(addon.eval("return { VanguardDB.profiles.Default.hudLayout, ns.MoverPoint('uf_player') }"), addon.eval("return { ns.MoverPoint('chat') }"), addon.eval("return { ns.LayoutSize('uf_player') }"), addon.eval("return ns.LayoutSize('cast_target') == nil"));
  expect(got, "the keep: saved on the profile, your frame at the wall's left end (risen with the bars) and the chat over it (risen), a 200 x 40 frame, the cast bar its own size").toEqual([["fort", "BOTTOM", "BOTTOM", -378, 86 + RISE.under], ["BOTTOM", "BOTTOM", -392, 150 + RISE.frames], [200, 40], true]);
  addon.eval("ns.SetMoverPoint('uf_player', 'BOTTOM', 'BOTTOM', -300, 300)");
  expect(addon.eval("return { ns.MoverSaved('uf_player'), ns.MoverPoint('uf_player') }"), "a frame you moved stays put").toEqual([true, "BOTTOM", "BOTTOM", -300, 300]);
  addon.eval("ns.SetHudLayout('standards')");
  expect(addon.eval("return { ns.HudLayout(), ns.MoverSaved('uf_player'), ns.MoverPoint('uf_player') }"), "Standards: the saved spot is forgotten with the layout it was moved under; the banner's spot applies").toEqual(["standards", false, "BOTTOM", "BOTTOM", -143, 196 + RISE.frames]);
  addon.eval("ns.SetHudLayout('TEST-ONLY nowhere')");
  expect([addon.eval("return { ns.HudLayout(), tostring(VanguardDB.profiles.Default.hudLayout), ns.MoverPoint('uf_player') }"), addon.eval("return __layouts")], "a layout no release knows is Centered (nothing saved); every change told the listeners").toEqual([["centered", "nil", "BOTTOM", "BOTTOM", -240, 196 + RISE.frames], "fort standards centered "]);
  addon.eval("ns.SetHudLayout('fort')");
  canvas(addon, 1024, 768);
  expect([addon.eval("return ns.LayoutHolds()"), addon.eval("return { ns.MoverPoint('uf_player') }"), addon.eval("return ns.LayoutSize('uf_player') == nil")], "on a canvas too narrow for the keep it doesn't hold: the modules' spots and sizes").toEqual([false, ["BOTTOM", "BOTTOM", -240, 196], true]);
  addon.eval(MENU_LUA);
  canvas(addon, 1855, 768);
  expect([addon.eval("return ns.KeepNeed(1855)"), addon.eval("return ns.LayoutHolds()")], "the wall's right end (500 out) must clear the bag and menu bar's 428 in the corner: 1856 wide, so 1855 doesn't hold").toEqual([1856, false]);
  expect(addon.eval("local s = ns.MoverFrame('menustrip') s.GetLeft = function() return __wfgWorld.secret(1427) end local need = ns.KeepNeed(1855) s.GetLeft = nil return need"), "a bag and menu bar whose edge the client hides takes no room").toBe(1100);
  canvas(addon, 1856, 768);
  expect([addon.eval("return ns.LayoutHolds()"), addon.eval("return { ns.MoverPoint('uf_player') }")], "1856 wide holds it").toEqual([true, ["BOTTOM", "BOTTOM", -378, 86]]);
  addon.eval("ns.SetMoverPoint('menustrip', 'TOPRIGHT', 'TOPRIGHT', -16, -200)");
  canvas(addon, 1365, 768);
  expect([addon.eval("return ns.KeepNeed(1365)"), addon.eval("return ns.LayoutHolds()")], "the bag and menu bar dragged out of the corner: the keep holds on a 16:9 screen at the game's UI scale again").toEqual([1100, true]);
  canvas(addon, 1099, 768);
  expect(addon.eval("return ns.LayoutHolds()"), "but never under 1100 wide").toBe(false);
  addon.eval("__wfgStub.setScreen(1920, 1080) ns.SetHudLayout('standards')");
  expect(addon.eval("UIParent.GetWidth = function() return __wfgWorld.secret(1920) end local holds, w = ns.LayoutHolds(), ns.LayoutSize('uf_player') UIParent.GetWidth = nil return { holds, w }"), "Standards on a canvas the client hides: wide enough").toEqual([true, 46]);
  canvas(addon, 1179, 768);
  expect([addon.eval("return ns.LayoutHolds()"), addon.eval("return ns.LayoutSize('uf_player') == nil"), addon.eval("return { ns.MoverPoint('uf_focus') }")], "Standards under 1180 wide (a 4:3 or 5:4 screen at the game's UI scale): the Centered spots and sizes").toEqual([false, true, ["BOTTOM", "BOTTOM", -270, 290]]);
  canvas(addon, 1180, 768);
  expect([addon.eval("return ns.LayoutHolds()"), addon.eval("return { ns.MoverPoint('uf_focus') }")], "1180 wide holds it").toEqual([true, ["BOTTOM", "BOTTOM", -210, 196]]);
});

it("the keep leaves the chat in its own bottom-left spot where it clears the wall's left end, and lifts it over that end only where it would run into the wall; Centered gives the spot back", () => {
  const addon = loggedIn("__wfgStub.setScreen(2560, 1440)" + UNITS_ENV + UI_ENV + TIDY_ENV + MICRO_ENV + STRIPS_ENV, onLayout("centered"));
  // Where the chat's mover puts it now.
  const chat = () => addon.eval("return { ns.MoverPoint('chat') }");
  const own = chat();
  addon.eval("ns.SetHudLayout('fort')");
  expect([own, addon.eval("return ns.LayoutHolds()"), chat()], "2560 wide: the 524-wide chat's panel ends 600 in, short of the wall's left end 780 in, so it stays put").toEqual([["BOTTOMLEFT", "BOTTOMLEFT", 40, 32], true, own]);
  addon.eval("ns.GetModule('Chat').settings.windowScale = 1.5 ns.GetModule('Chat').ApplySize()");
  expect(chat().slice(0, 3), "the Larger window (786 wide) would reach the wall: placed again over its left end (risen with the block on the tall canvas)").toEqual(["BOTTOM", "BOTTOM", -392]);
  addon.eval("ns.GetModule('Chat').settings.windowScale = 1 ns.GetModule('Chat').ApplySize()");
  canvas(addon, 1920, 1080);
  expect(chat(), "1920 wide: the wall's left end is 460 in, so the chat stands over it").toEqual(["BOTTOM", "BOTTOM", -392, 150 + RISE.frames]);
  addon.eval("ns.SetHudLayout('centered')");
  expect(chat(), "back to Centered: its own spot").toEqual(own);
  addon.eval("ns.SetHudLayout('fort')");
  // The keep's chat spot's x ("own" for its own spot) with `stub` hiding a width for one read.
  const hidden = (stub) => addon.eval(`${stub} local spot = ns.KeepChat() ChatFrame1.GetWidth = nil UIParent.GetWidth = nil return spot and spot[3] or "own"`);
  canvas(addon, 2560, 1440);
  expect([hidden("ChatFrame1.GetWidth = function() return __wfgWorld.secret(900) end"), hidden("UIParent.GetWidth = function() return __wfgWorld.secret(2560) end")], "a chat width the client hides counts as its first-time width (it clears); a hidden canvas width lifts it").toEqual(["own", -392]);
});

it("HUD layouts: picking one forgets where a placed frame stood and what it was anchored to, and keeps its scale, opacity and matched size", () => {
  const addon = loggedIn(WIDE + UNITS_ENV);
  const set = addon.eval(`ns.SetMoverScale("cast_target", 1.2) ns.SetMoverAlpha("cast_target", 0.6)
    return { ns.SetMoverMatch("cast_target", "width", "uf_target"), ns.SetMoverAnchor("cast_target", "uf_target", "BOTTOM") }`);
  addon.eval("ns.SetMoverPoint('uf_player', 'BOTTOM', 'BOTTOM', -300, 300)");
  expect([set, addon.eval("return ns.MoverSaved('cast_target')")], "the target's cast bar matched to the target's width and anchored under it").toEqual([[true, true], true]);
  addon.eval("ns.SetHudLayout('fort')");
  expect(addon.eval(`local p = VanguardDB.profiles.Default.positions.cast_target
    return { ns.MoverSaved('cast_target'), p.rel == nil, p.match.width, p.scale, p.alpha, { ns.MoverPoint('cast_target') } }`),
  "the keep: its spot and its anchor link forgotten (the keep's spot applies), its scale, opacity and matched width kept").toEqual([false, true, "uf_target", 1.2, 0.6, ["BOTTOM", "BOTTOM", 368, 37 + RISE.under]]);
  expect(addon.eval("return { ns.MoverLook('cast_target') }"), "still drawn at its scale and opacity").toEqual([1.2, 0.6]);
  expect(addon.eval("return VanguardDB.profiles.Default.positions.uf_player == nil"), "a frame that had only a spot keeps no entry").toBe(true);
});

// How many shown one-pixel lines a frame draws (TEST-ONLY reads): its edges and its hairline's.
const thin = (addon, name) => addon.eval(`local f, T, n = ${name}, ns.Theme, 0
  for _, t in ipairs({ f:GetRegions() }) do if t:IsShown() and (t:GetWidth() == T.Pixel(f) or t:GetHeight() == T.Pixel(f)) then n = n + 1 end end
  return n`);

// The shown one-pixel lines pinned to a frame's bottom corners (TEST-ONLY reads): its bottom edge and hairline.
const bottoms = (addon, name) => addon.eval(`local f, T, n = ${name}, ns.Theme, 0
  for _, t in ipairs({ f:GetRegions() }) do if t:IsShown() and t:GetHeight() == T.Pixel(f) and t.__points.BOTTOMLEFT and t.__points.BOTTOMRIGHT then n = n + 1 end end
  return n`);

it("the keep: one wall on the background strata from the focus to your target's cast bar, the bars' top to the target of target's foot, the brass parapet along its top, the gatehouse round your cast bar open where it meets the wall; the deck and keystone step aside; it goes on a narrow canvas and under Centered", () => {
  const addon = loggedIn(WIDE + UNITS_ENV + CLICK_LUA, onLayout("fort"));
  expect(addon.eval("return { Vanguard_Keep:IsShown(), Vanguard_Keep.__strata, Vanguard_Keep.gate:IsShown() }"), "the wall and gatehouse show").toEqual([true, "BACKGROUND", true]);
  expect([pin(addon, "Vanguard_Keep", "LEFT"), pin(addon, "Vanguard_Keep", "RIGHT"), pin(addon, "Vanguard_Keep", "TOP"), pin(addon, "Vanguard_Keep", "BOTTOM")], "the wall reaches 12 past the outermost and lowest frames it holds: the focus's left, the target's cast bar's right, the first bar's top and the target of target's bottom").toEqual(["Vanguard_focus LEFT -12 0", "Vanguard_CastBar_target RIGHT 12 0", "Vanguard_Bar1 TOP 0 12", "Vanguard_targettarget BOTTOM 0 -12"]);
  const px = addon.eval("return math.floor(ns.Theme.Pixel(Vanguard_Keep) * 100 + 0.5) / 100");
  expect([pin(addon, "Vanguard_Keep.gate", "RIGHT"), pin(addon, "Vanguard_Keep.gate", "TOP"), pin(addon, "Vanguard_Keep.gate", "BOTTOM")], "the gatehouse reaches 12 past your cast bar's right side and top (its left follows the icon), its foot two pixels down over the wall's top border and parapet hairline").toEqual(["Vanguard_CastBar_player RIGHT 12 0", "Vanguard_CastBar_player TOP 0 12", `Vanguard_Keep TOP 0 ${-2 * px}`]);
  expect(addon.eval("local g, T = Vanguard_Keep.gate, ns.Theme return { tostring(T.CornerLook(g, 'BOTTOMLEFT')), tostring(T.CornerLook(g, 'BOTTOMRIGHT')) }"), "the gatehouse's open foot meets the wall with square corners").toEqual(["nil", "nil"]);
  expect([thin(addon, "Vanguard_Keep"), bottoms(addon, "Vanguard_Keep"), thin(addon, "Vanguard_Keep.gate"), bottoms(addon, "Vanguard_Keep.gate")], "the wall draws four edges and one hairline (the parapet along the top); the gatehouse three edges and its parapet, nothing along its open foot").toEqual([5, 1, 4, 0]);
  expect(addon.eval("local g = Vanguard_Keep.gate return { g.crest ~= nil and g.crest:IsShown(), g.crest.__points.CENTER.relPoint }"), "the crest on the gatehouse's peak").toEqual([true, "TOP"]);
  expect([size(addon, "Vanguard_player"), size(addon, "Vanguard_target"), size(addon, "Vanguard_focus"), size(addon, "Vanguard_pet"), size(addon, "Vanguard_targettarget")], "the wall holds 200 x 40 frames for you and your target over 96 x 24 ones").toEqual([[200, 40], [200, 40], [96, 24], [96, 24], [96, 24]]);
  expect(addon.eval("return Vanguard_Keystone == nil or not Vanguard_Keystone:IsShown()"), "the keystone steps aside for the wall").toBe(true);
  addon.eval("local UF = ns.GetModule('UnitFrames') UF.settings.deck = true UF.ApplyDeck()");
  expect(addon.eval("return { ns.GetModule('UnitFrames').deck == nil, Vanguard_player:GetHeight() > 39 }"), "the deck stays off under the keep (no panel made, the frames at the wall's sizes)").toEqual([true, true]);
  canvas(addon, 1024, 768);
  expect([addon.eval("return Vanguard_Keep:IsShown()"), size(addon, "Vanguard_player"), addon.eval("return { ns.MoverPoint('uf_player') }")], "on a canvas too narrow for the keep the wall goes and the frames take their own sizes and spots").toEqual([false, [240, 36], ["BOTTOM", "BOTTOM", -240, 196]]);
  canvas(addon, 1920, 1080);
  expect([addon.eval("return Vanguard_Keep:IsShown()"), size(addon, "Vanguard_player")], "back on a wide one the wall returns").toEqual([true, [200, 40]]);
  addon.eval("ns.GetModule('UnitFrames').settings.deck = false ns.SetHudLayout(nil)");
  expect([addon.eval("return Vanguard_Keep:IsShown()"), size(addon, "Vanguard_player"), size(addon, "Vanguard_target"), addon.eval("return Vanguard_Keystone ~= nil and Vanguard_Keystone:IsShown()")], "Centered: the wall goes, the frames their own sizes, the keystone back").toEqual([false, [240, 36], [240, 36], true]);
  addon.eval("ns.SetHudLayout('fort')");
  expect(addon.eval("return Vanguard_Keep:IsShown() and Vanguard_player:GetHeight() > 39"), "and back again").toBe(true);
});

// Under the keep, the frames the wall holds rise with the bars (underFrames, Core/Layout.lua L.HudLift), so on a
// tall canvas the wall still stands behind them, as it does at the game's own UI scale.
// The keep's trim as drawn (TEST-ONLY reads), in whole screen pixels: each tower's rise over the wall's top, width,
// reach past the wall's end and finial on its top's middle; the merlons shown, whether every one stands between the
// towers and off the gatehouse with its foot two pixels down over the wall's top; the studs' x along the wall, and
// whether the foot shows.
const TRIM_LUA = `local w = Vanguard_Keep local t, px = w.trim, ns.Theme.Pixel(w)
  local function n(x) return math.floor(x / px + 0.5) end
  local towers = {}
  for side, tw in pairs(t.towers) do towers[side] = { n(tw:GetTop() - w:GetTop()), n(tw:GetWidth()), side == "LEFT" and n(w:GetLeft() - tw:GetLeft()) or n(tw:GetRight() - w:GetRight()), n((tw.finial:GetTop() + tw.finial:GetBottom()) / 2 - tw:GetTop()) } end
  local shown, inside = 0, true
  for _, m in ipairs(t.merlons) do
    if m:IsShown() then shown = shown + 1
      local offGate = not w.gate:IsShown() or m:GetRight() <= w.gate:GetLeft() or m:GetLeft() >= w.gate:GetRight()
      inside = inside and offGate and m:GetLeft() >= t.towers.LEFT:GetRight() and m:GetRight() <= t.towers.RIGHT:GetLeft() and n(w:GetTop() - m:GetBottom()) == 1 end
  end
  local studs = {}
  for i, d in ipairs(t.studs) do studs[i] = math.floor(((d:GetLeft() + d:GetRight()) / 2 - w:GetLeft()) / w:GetWidth() * 1000 + 0.5) / 1000 end
  return { towers = towers, merlons = shown, inside = inside, studs = studs, foot = t.foot:IsShown() }`;

it("the keep's trim: a tower at each end of the wall rising over the parapet with its finial, merlons along the parapet between the towers and clear of the gatehouse, four studs spread along the foot; the merlons fill the middle while the gatehouse is gone, and a wall whose width the client hides keeps its towers alone", () => {
  const addon = loggedIn(WIDE + UNITS_ENV + CLICK_LUA, onLayout("fort"));
  // The wall's trim now.
  const trim = () => addon.eval(TRIM_LUA);
  const keep = trim();
  expect([keep.towers, keep.inside, keep.studs, keep.foot], "towers 17 pixels (12 units) over the top, 14 wide, flush with the wall's ends, a finial on each top; every merlon placed right; studs at an eighth, three, five and seven eighths").toEqual([{ LEFT: [17, 14, 0, 0], RIGHT: [17, 14, 0, 0] }, true, [0.125, 0.375, 0.625, 0.875], true]);
  expect(keep.merlons > 20, "merlons run along both stretches of the parapet").toBe(true);
  addon.eval("ns.SetMoverPoint('cast_player', 'CENTER', 'CENTER', 0, 0)");
  const open = trim();
  expect([open.inside, open.merlons > keep.merlons], "your cast bar dragged away hides the gatehouse: merlons along its stretch too").toEqual([true, true]);
  addon.eval("ns.ResetMovers('cast_player')");
  expect(trim().merlons, "reset: the gatehouse back, the merlons along it hide again").toBe(keep.merlons);
  addon.eval("Vanguard_Keep.GetWidth = function() return __wfgWorld.secret(1000) end ns.GetModule('UnitFrames').Layouts.ApplyKeep() Vanguard_Keep.GetWidth = nil");
  const hidden = trim();
  expect([hidden.merlons, hidden.foot, hidden.towers.LEFT[0]], "a width the client hides: no merlons or studs, the towers stay").toEqual([0, false, 17]);
});

it("the heraldic dress lying across: under Centered your frame and your target's wear the plate, the crossbar with its finials and tassels, a shaded band at the inner end round the health percent with a brass line at its edge, a brass line over the power bar and a diamond on the shield's point; the band follows the health text", () => {
  const addon = loggedIn(WIDE + UNITS_ENV + CLICK_LUA);
  // The lying dress of the unit frame `key` (TEST-ONLY reads), in whole screen pixels.
  const lying = (key) => addon.eval(`local f = Vanguard_${key} local b, px = f.banner, ns.Theme.Pixel(f)
    local function n(x) return math.floor(x / px + 0.5) end
    local left = f.outer == "RIGHT"
    return { shown = { b.trim:IsShown(), b.plate:IsShown(), b.tassels.LEFT.weight:IsShown(), b.stud:IsShown(), b.tip:IsShown() },
      band = { left and n(b.chief:GetLeft() - f.health:GetLeft()) or n(f.health:GetRight() - b.chief:GetRight()), n(b.chief:GetTop() - f.health:GetTop()), n(b.chief:GetBottom() - f.health:GetBottom()),
        left and n(b.chief:GetRight() - f.healthText:GetRight()) or n(f.healthText:GetLeft() - b.chief:GetLeft()), n(b.chiefLine:GetWidth()), left and n(b.chiefLine:GetLeft() - b.chief:GetRight()) or n(b.chief:GetLeft() - b.chiefLine:GetRight()) },
      hem = { n(b.hemLine:GetBottom() - f.health:GetBottom()), n(b.hemLine:GetHeight()), n(b.hemLine:GetWidth() - f.health:GetWidth()) },
      tip = left and n(f:GetRight() - b.tip:GetRight()) or n(b.tip:GetLeft() - f:GetLeft()) }`);
  for (const key of ["player", "target"]) {
    expect(lying(key), `${key}: trim, plate and tassels shown, no stud, the tip on the point; the band flush with the health bar's inner end, top and foot, 8 pixels (6 units) past the percent, a one-pixel line along its edge; the lower line along the health bar's foot`)
      .toEqual({ shown: [true, true, true, false, true], band: [0, 0, 0, 8, 1, 0], hem: [0, 1, 0], tip: 0 });
  }
  const UFL = "local UF = ns.GetModule('UnitFrames') local f = Vanguard_player ";
  // The end band's width after `lua` runs and the band is fitted.
  const width = (lua) => addon.eval(`${UFL} ${lua} UF.Banner.FitChief(f) return math.floor(f.banner.chief:GetWidth() * 100 + 0.5) / 100`);
  const long = width('f.healthText:SetText("TEST-ONLY 12345 / 67890")');
  expect(long, "a longer health text widens the band: its room, the text and 6").toBe(addon.eval(`${UFL} return math.floor((f.vgTextRoom + f.healthText:GetUnboundedStringWidth() + 6) * 100 + 0.5) / 100`));
  expect(width('f.healthText.GetUnboundedStringWidth = function() return __wfgWorld.secret(5) end'), "a width the client hides keeps the last").toBe(long);
  expect(width('f.healthText.GetUnboundedStringWidth = nil f.healthText:SetText("")'), "no text: the band's least width, 30").toBe(30);
  addon.eval('ns.Theme.Settings().hudLook = "hairline" ns.Theme.Refresh()');
  expect(addon.eval("return { Vanguard_player.banner.trim:IsShown(), Vanguard_player.name.__justifyH }"), "the Hairline look draws the frame bare: no dress, the name back over the lines").toEqual([false, "LEFT"]);
});

it("the keep rises with the bars as one block: on every canvas your frame and your target's stand inside the wall with the first two bars", () => {
  for (const [w, h] of [[1840, 768], [1920, 1080], [2560, 1440]]) {
    const addon = loggedIn(`__wfgStub.setScreen(${w}, ${h}) ` + UNITS_ENV, onLayout("fort"));
    const inside = addon.eval(`local wall = Vanguard_Keep
      local function within(f) return f:GetLeft() >= wall:GetLeft() and f:GetRight() <= wall:GetRight() and f:GetBottom() >= wall:GetBottom() and f:GetTop() <= wall:GetTop() end
      return { wall:IsShown(), within(Vanguard_player), within(Vanguard_target), within(ns.MoverFrame("bar1")), within(ns.MoverFrame("bar2")) }`);
    expect(inside, `${w}x${h}: the wall holds your frame, your target's and the bars`).toEqual([true, true, true, true, true]);
  }
});

// The keep measures itself (H46-13-101): the bar stack's first bar is 12 x size + 11 x 2 wide; the spots were drawn
// round 38-unit buttons (half the bar 239), so a wider bar moves the keep's frames out on each side by the difference.
const SIZE_LUA = (size) => `local AB = ns.GetModule("ActionBars") AB.settings.size = ${size} for n in pairs(AB.bars) do AB.SettingChanged(n, "size") end`;
// Where the keep's frames stand now (their left edges) and the wall's ends, in whole units.
const KEEP_EDGES_LUA = `local out = {}
  for _, k in ipairs({ "uf_focus", "uf_player", "uf_pet", "uf_targettarget", "uf_target", "cast_target" }) do out[#out + 1] = math.floor(ns.MoverFrame(k):GetLeft() + 0.5) end
  out[#out + 1] = math.floor(Vanguard_Keep:GetLeft() + 0.5) out[#out + 1] = math.floor(Vanguard_Keep:GetRight() + 0.5)
  return out`;

it("H46-13-101 the keep's frames move out with the bars' width, after the fight when the size changes in one, and the canvas it needs grows with them", () => {
  const addon = loggedIn(WIDE + UNITS_ENV + ACTIONS_ENV + UI_ENV + TIDY_ENV + MICRO_ENV + STRIPS_ENV, onLayout("fort"));
  addon.eval(MENU_LUA);
  canvas(addon, 1920, 1080);
  const drawn = addon.eval(KEEP_EDGES_LUA), need = addon.eval("return ns.KeepNeed(1920)");
  expect([addon.eval("return ns.KeepSpread()"), drawn], "38-unit buttons: the spots as drawn (focus 960 - 478, your frame 960 - 478, the pet 960 - 374, the target of target 960 + 278, your target's 960 + 278, its cast bar 960 + 248), the wall 12 past the focus and the cast bar").toEqual([0, [482, 482, 586, 1238, 1238, 1208, 470, 1460]]);
  setCombat(addon, true);
  addon.eval(SIZE_LUA(43));
  addon.advance(1);
  expect(addon.eval(KEEP_EDGES_LUA), "43 in a fight: nothing moves (secure frames)").toEqual(drawn);
  setCombat(addon, false);
  addon.advance(1);
  const spread = addon.eval("return ns.KeepSpread()");
  expect([spread, addon.eval("return ns.GetModule('ActionBars').Bar1HalfWidth()") - 239], "43 after the fight: the spread is half the bar less the drawn 239").toEqual([spread, spread]);
  expect(addon.eval(KEEP_EDGES_LUA), "every frame out by the spread on its side, the wall with them").toEqual(drawn.map((x, i) => Math.round(x + ([0, 1, 2, 6].includes(i) ? -spread : spread))));
  expect([need, addon.eval("return ns.KeepNeed(1920)") - need], "and the canvas the keep needs (1856 at 38: 500 out, clear of the bag and menu bar's 428) grows by twice the spread").toEqual([1856, 2 * spread]);
});

// H46-B-G3-2: the keep's need reads the bag and menu bar's left edge, and the bar is built after the unit frames
// (Vanguard.toc: Modules/MenuStrip.lua loads after Modules/UnitFrames.lua) and widens when the game lays its menu out.
// Where the keep's frames stand against the layout's judgement now (TEST-ONLY reads): whether it holds, the wall
// shown, your frame's point against ns.MoverPoint's, and your frame's width against its own layout's size.
const JUDGED_LUA = `local q, want = Vanguard_player.__points.BOTTOM, { ns.MoverPoint("uf_player") }
  local w = ns.LayoutSize("uf_player") or ns.GetModule("UnitFrames").FrameSize("player")
  return { ns.LayoutHolds(), Vanguard_Keep ~= nil and Vanguard_Keep:IsShown(), q ~= nil and math.floor(q.x + 0.5) == math.floor(want[3] + 0.5), math.floor(Vanguard_player:GetWidth() + 0.5) == math.floor(w + 0.5) }`;

it("H67-l-1: the bag and menu bar dragged a little inside the bottom right corner still counts, and one dragged clear of the wall does not", () => {
  const addon = loggedIn("__wfgStub.setScreen(1365, 768) " + UNITS_ENV + UI_ENV + TIDY_ENV + MICRO_ENV + STRIPS_ENV + MENU_LUA, onLayout("fort"));
  addon.advance(1);
  addon.eval("ns.SetMoverPoint('menustrip', 'BOTTOMRIGHT', 'BOTTOMRIGHT', -30, 20)");
  addon.advance(1);
  expect(addon.eval("return ns.KeepNeed(1365)"), "dragged 14 units left in the corner, it is measured where it stands").toBeGreaterThan(1100);
  expect(addon.eval("return ns.LayoutHolds()"), "so the keep still does not hold on a screen too narrow for it").toBe(false);
  addon.eval("ns.SetMoverPoint('menustrip', 'BOTTOMRIGHT', 'BOTTOMRIGHT', -30, 400)");
  expect(addon.eval("return ns.KeepNeed(1365)"), "dragged up the side above the wall, it takes no room").toBe(1100);
});
it("H67-CR-2: on a tall canvas the wall rises with the keep's frames, so a bag and menu bar dragged up the corner under the risen wall's top still counts", () => {
  const addon = loggedIn("__wfgStub.setScreen(1365, 1100) " + UNITS_ENV + UI_ENV + TIDY_ENV + MICRO_ENV + STRIPS_ENV + MENU_LUA, onLayout("fort"));
  addon.advance(1);
  addon.eval("ns.SetMoverPoint('menustrip', 'BOTTOMRIGHT', 'BOTTOMRIGHT', -30, 150)");
  addon.advance(1);
  expect(addon.eval("return ns.KeepNeed(1365)"), "150 up: above the wall's top at its lowest (140), under the risen one").toBeGreaterThan(1100);
});
it("H46-B-G3-2 the keep is judged again when the bag and menu bar is built, widens or is moved: at 1365 wide your frame stands at its Centered spot and size with no wall, and dragged away the keep holds", () => {
  const addon = loggedIn("__wfgStub.setScreen(1365, 768) " + UNITS_ENV + UI_ENV + TIDY_ENV + MICRO_ENV + STRIPS_ENV + MENU_LUA, onLayout("fort"));
  addon.advance(1);
  expect(addon.eval(JUDGED_LUA), "logged in with the game's menu laid out: the keep doesn't hold, your frame at its Centered spot and size, no wall").toEqual([false, false, true, true]);
  addon.eval("ns.SetMoverPoint('menustrip', 'TOPRIGHT', 'TOPRIGHT', -16, -200)");
  addon.advance(1);
  expect(addon.eval(JUDGED_LUA), "the bar dragged out of the corner: the keep holds, your frame at its spot and size, the wall up").toEqual([true, true, true, true]);
  addon.eval("ns.ResetMovers('menustrip')");
  addon.advance(1);
  expect(addon.eval(JUDGED_LUA), "reset into the corner: Centered again").toEqual([false, false, true, true]);
});

it("H46-B-G3-2 the keep is judged again when the game lays its menu out after login, and not in a fight", () => {
  const addon = loggedIn("__wfgStub.setScreen(1365, 768) " + UNITS_ENV + UI_ENV + TIDY_ENV + MICRO_ENV + STRIPS_ENV + "__menuButtons(2)", onLayout("fort"));
  addon.advance(1);
  expect(addon.eval(JUDGED_LUA), "a short menu: the keep holds").toEqual([true, true, true, true]);
  setCombat(addon, true);
  addon.eval(MENU_LUA);
  addon.advance(1);
  expect(addon.eval("return Vanguard_player.__points.BOTTOM.x < -360"), "the menu laid out in a fight: your frame waits (secure)").toBe(true);
  setCombat(addon, false);
  addon.advance(1);
  expect(addon.eval(JUDGED_LUA), "after the fight: your frame at its Centered spot and size, no wall").toEqual([false, false, true, true]);
});

// H46-B-G3-7: the keep's frames stand clear of the bottom stack's bars that stand in their own spots, so a bar dragged
// away takes its width with it, and a wider bar left in the stack (a bar's own button size) spreads them.
const BAR_SIZE_LUA = (n, size) => `local AB = ns.GetModule("ActionBars") AB.settings.bars[${n}].size = ${size} AB.SettingChanged(${n}, "size")`;
// Whether the keep's frames stand out (a spread over 70: 72 at 50-unit buttons, less the pixel rounding) and your
// frame's left edge moved back in by the spread (its drawn spot, 960 - 478, while it follows the spread), in whole units.
const SPREAD_LUA = `local s = ns.KeepSpread() return { s > 70 and "out" or s, math.floor(Vanguard_player:GetLeft() + s + 0.5) }`;

it("H46-B-G3-7 the keep's spread follows the widest bar of the stack standing in its spot: bar 1 dragged away takes its width with it, a reset brings it back", () => {
  const addon = loggedIn(WIDE + UNITS_ENV + ACTIONS_ENV, onLayout("fort"));
  addon.eval(BAR_SIZE_LUA(1, 50));
  addon.advance(1);
  expect(addon.eval(SPREAD_LUA), "bar 1 at 50 (bars 2 and 3 at 38): your frame out by the spread").toEqual(["out", 482]);
  addon.eval('ns.SetMoverPoint("bar1", "TOP", "TOP", 0, -40)');
  addon.advance(1);
  expect([addon.eval(SPREAD_LUA), addon.eval("return ns.KeepNeed(1920) == 1100")], "bar 1 dragged to the top: no spread, your frame at its drawn spot, the need down with it").toEqual([[0, 482], true]);
  addon.eval('ns.ResetMovers("bar1")');
  addon.advance(1);
  expect(addon.eval(SPREAD_LUA), "bar 1 reset: out again").toEqual(["out", 482]);
  addon.eval(BAR_SIZE_LUA(1, "nil") + "\n" + BAR_SIZE_LUA(2, 50));
  addon.advance(1);
  expect(addon.eval(SPREAD_LUA), "bar 1 at 38 and bar 2 at 50: the frames clear bar 2").toEqual(["out", 482]);
});

// H46-B-G3-4: the action bars remember the stack's width from the login build, so a bar change that leaves it as it
// is (bar 3's buttons) places no HUD layout frame again; one that changes it (bar 1's button size) does.
it("H46-B-G3-4 a bar change that keeps the stack's width refits no HUD layout, from the first one in a session", () => {
  const addon = loggedIn(WIDE + UNITS_ENV + ACTIONS_ENV, onLayout("fort"));
  addon.eval("__refits = 0 local refit = ns.RefitHudLayout ns.RefitHudLayout = function() __refits = __refits + 1 return refit() end");
  addon.eval('local AB = ns.GetModule("ActionBars") AB.settings.bars[3].buttons = 10 AB.SettingChanged(3, "buttons")');
  expect(addon.eval("return __refits"), "bar 3 down to 10 buttons: bar 1 still the widest, nothing to refit").toBe(0);
  addon.eval(BAR_SIZE_LUA(1, 50));
  expect(addon.eval("return __refits"), "bar 1 at 50: the keep refits once").toBe(1);
});

// H46-13-100: the wall grows to hold what stands on it, at the game's UI scale and with your role's scale on your
// frame and your target's (setup's Centered: healing gives both 0.9, so they stand inside the focus and the cast bar).
it("H46-13-100 the keep's wall holds every frame on it and the bars, at the game's UI scale and with your frames scaled down", () => {
  const addon = loggedIn("__wfgStub.setScreen(1365, 768) " + UNITS_ENV, onLayout("fort"));
  // The keep's frames and bars not wholly inside the wall (TEST-ONLY reads, in UIParent's units).
  const outside = () => addon.eval(`local w, out = Vanguard_Keep, {}
    for _, k in ipairs({ "uf_player", "uf_target", "uf_focus", "uf_pet", "uf_targettarget", "cast_target", "bar1", "bar2", "bar3" }) do
      local f = ns.MoverFrame(k) local s = f:GetEffectiveScale() / UIParent:GetEffectiveScale()
      if f:GetLeft() * s < w:GetLeft() or f:GetRight() * s > w:GetRight() or f:GetBottom() * s < w:GetBottom() or f:GetTop() * s > w:GetTop() then out[#out + 1] = k end
    end
    return { w:IsShown(), #out, math.floor(w:GetBottom() + 0.5) }`);
  addon.eval("ns.SetMoverPoint('menustrip', 'TOPRIGHT', 'TOPRIGHT', -16, -200)");
  addon.advance(1);
  expect(outside(), "1365 x 768 with the bag and menu bar dragged out of the corner: the wall holds them all, its foot on the screen's edge under the target of target").toEqual([true, 0, 0]);
  addon.eval("ns.SetMoverScale('uf_player', 0.9) ns.SetMoverScale('uf_target', 0.9)");
  addon.advance(1);
  expect(outside(), "your frame and your target's at 0.9: still all inside").toEqual([true, 0, 0]);
});

it("the keep answers a frame you dragged per edge: bar 1 moved puts the wall's top on your frame, your cast bar moved hides the gatehouse, your frame, your target's, the focus, the target of target or the target's cast bar moved hides the wall; a reset brings each back", () => {
  const addon = loggedIn(WIDE + UNITS_ENV, onLayout("fort"));
  // The wall's shown state, what its top is pinned to, and the gatehouse's shown state.
  const keep = () => [addon.eval("return Vanguard_Keep:IsShown()"), pin(addon, "Vanguard_Keep", "TOP"), addon.eval("return Vanguard_Keep.gate:IsShown()")];
  expect(keep(), "in the layout's spots: the wall on the first bar's top, the gatehouse round your cast bar").toEqual([true, "Vanguard_Bar1 TOP 0 12", true]);
  addon.eval('ns.SetMoverPoint("bar1", "TOP", "TOP", 0, -40)');
  expect(keep(), "bar 1 dragged to the top: the wall's top stays on your frame, the gatehouse (which stands on the bar) hides").toEqual([true, "Vanguard_player TOP 0 12", false]);
  addon.eval('ns.ResetMovers("bar1")');
  expect(keep(), "bar 1 reset: back on the bar").toEqual([true, "Vanguard_Bar1 TOP 0 12", true]);
  addon.eval('ns.SetMoverPoint("cast_player", "TOP", "TOP", 0, -100)');
  expect(keep(), "your cast bar dragged up the middle: the gatehouse hides, the wall stays").toEqual([true, "Vanguard_Bar1 TOP 0 12", false]);
  addon.eval('ns.ResetMovers("cast_player")');
  expect(keep()[2], "your cast bar reset: the gatehouse is back").toBe(true);
  for (const [key, point] of [["uf_focus", '"TOPLEFT", "TOPLEFT", 300, -200'], ["uf_target", '"TOPRIGHT", "TOPRIGHT", -40, -300'], ["uf_player", '"BOTTOMLEFT", "BOTTOMLEFT", 300, 20'], ["uf_targettarget", '"TOPLEFT", "TOPLEFT", 600, -300'], ["cast_target", '"TOP", "TOP", 0, -300']]) {
    addon.eval(`ns.SetMoverPoint("${key}", ${point})`);
    expect(addon.eval("return { Vanguard_Keep:IsShown(), Vanguard_Keep.gate:IsVisible() }"), `${key} dragged: the wall and gatehouse hide`).toEqual([false, false]);
    addon.eval(`ns.ResetMovers("${key}")`);
    expect(keep(), `${key} reset: the keep is back`).toEqual([true, "Vanguard_Bar1 TOP 0 12", true]);
  }
});

// H66-h-12: each tower stops a pixel over the wall's foot, so the wall's bottom border runs unbroken to its corners.
it("H66-h-12 the keep: the towers' feet stand a pixel above the wall's bottom edge", () => {
  const addon = loggedIn(WIDE + UNITS_ENV + CLICK_LUA, onLayout("fort"));
  const feet = addon.eval(`local w = Vanguard_Keep local px = ns.Theme.Pixel(w)
    return { math.floor((w.trim.towers.LEFT:GetBottom() - w:GetBottom()) / px + 0.5), math.floor((w.trim.towers.RIGHT:GetBottom() - w:GetBottom()) / px + 0.5) }`);
  expect(feet, "both towers' feet one pixel over the wall's foot").toEqual([1, 1]);
});

// H66-h-11: your cast bar's spell icon stands 3 units outside the bar's left end, so the gatehouse's left side follows
// the icon (12 past it), not the bar.
it("H66-h-11 the keep: the gatehouse's left side stands the pad past your cast bar's spell icon, so the icon sits inside it", () => {
  const addon = loggedIn(WIDE + UNITS_ENV + CLICK_LUA, onLayout("fort"));
  const edges = addon.eval(`local g, icon = Vanguard_Keep.gate, ns.MoverFrame("cast_player").icon
    return { g.__points.LEFT.rel == icon, math.floor(icon:GetLeft() - g:GetLeft() + 0.5) }`);
  expect(edges, "the gate's left is pinned to the icon, 12 units out from it").toEqual([true, 12]);
});

// H46-13-102: on WoW Forever the swing timer's rows stand SW.ABOVE_CAST (11) over your cast bar, inside the 12 the
// gatehouse reaches over it, so while the timer is built for you the gatehouse stops a unit under them and wears no crest.
it("H46-13-102 the keep under the swing timer: the gatehouse stops under its rows and carries no crest; the timer dragged away gives both back", () => {
  const addon = loggedIn(WIDE + UNITS_ENV + SWING_ENV, onLayout("fort"));
  // The gatehouse's top over your cast bar's, the swing holder's foot over the gatehouse's top, and whether the crest shows.
  const gate = () => addon.eval(`local g, cast, swing = Vanguard_Keep.gate, ns.MoverFrame("cast_player"), ns.MoverFrame("swing")
    return { math.floor(g:GetTop() - cast:GetTop() + 0.5), math.floor(swing:GetBottom() - g:GetTop() + 0.5), g.crest:IsShown() }`);
  expect(gate(), "the gatehouse's top 10 over your cast bar, a unit under the swing rows, no crest").toEqual([10, 1, false]);
  addon.eval('ns.SetMoverPoint("swing", "TOP", "TOP", 0, -200)');
  expect(gate().filter((_, i) => i !== 1), "the swing timer dragged up the screen: 12 over your cast bar again, the crest on its peak").toEqual([12, true]);
  addon.eval('ns.ResetMovers("swing")');
  expect(gate(), "reset: under the rows again").toEqual([10, 1, false]);
});

// A banner as drawn (TEST-ONLY reads): the bars' orientation, the power line's width and pins, the health bar's pins,
// the corners in pixels and look, the health bar's masks, the shown edges' sizes, and the texts.
const BANNER_LUA = `local f, T, UF = Vanguard_%KEY%, ns.Theme, ns.GetModule("UnitFrames")
  local px, corners, masks, edges = T.Pixel(f), {}, {}, {}
  for _, p in ipairs({ "TOPLEFT", "TOPRIGHT", "BOTTOMLEFT", "BOTTOMRIGHT" }) do corners[#corners + 1] = math.floor(T.CornerAt(f, p) / px + 0.5) .. " " .. tostring(T.CornerLook(f, p)) end
  for i, m in ipairs(f.health:GetStatusBarTexture().__masks or {}) do masks[i] = next(m.__points) .. " " .. tostring(m.__texture):match("[^\\\\]+$") end
  table.sort(masks)
  for _, t in ipairs({ f:GetRegions() }) do
    if t:IsShown() and tostring(t.__texture):find("WHITE8X8") and (t:GetWidth() == px or t:GetHeight() == px) then
      edges[#edges + 1] = (t.__points.TOPLEFT and "L" or "") .. (t.__points.TOPRIGHT and "R" or "") .. (t.__points.BOTTOMLEFT and "B" or "") .. math.floor(math.max(t:GetWidth(), t:GetHeight()) / px + 0.5)
    end
  end
  table.sort(edges)
  local function pinOf(w, p) local q = w.__points[p] if not q then return "none" end return (q.rel == f and "frame" or (q.rel == f.power and "power" or (q.rel == f.health and "health" or (q.rel == f.name and "name" or (q.rel == f.level and "level" or (f.banner and q.rel == f.banner.band and "band" or "?")))))) .. " " .. q.relPoint .. " " .. math.floor(q.x / px + 0.5) .. " " .. math.floor(q.y / px + 0.5) end
  local function pinAny(w) local p = next(w.__points) return p and (p .. " " .. pinOf(w, p)) or "none" end
  return { orient = f.health:GetOrientation() .. " " .. f.power:GetOrientation(), reverse = f.health:GetReverseFill() or f.power:GetReverseFill(), powerWidth = f.power:GetWidth(),
    power = { pinOf(f.power, "TOPLEFT"), pinOf(f.power, "BOTTOMLEFT"), pinOf(f.power, "TOPRIGHT") }, health = { pinOf(f.health, "TOPRIGHT"), pinOf(f.health, "TOPLEFT"), pinOf(f.health, "BOTTOMLEFT"), pinOf(f.health, "BOTTOMRIGHT") },
    corners = corners, masks = masks, edges = edges, name = f.name:IsShown() and (pinAny(f.name) .. " " .. f.name.__justifyH) or "hidden", level = f.level and f.level:IsShown() and pinAny(f.level) or "hidden",
    number = f.healthText:IsShown() and pinAny(f.healthText) or "hidden", text = f.healthText:GetText(), outlined = f.name.__font[3] == "OUTLINE" and f.healthText.__font[3] == "OUTLINE",
    crown = f.banner and f.banner.band and f.banner.band:IsShown() and UF.Crown(f):GetTop() == f.banner.band:GetTop() and "band" or (UF.Crown(f):GetTop() == f:GetTop() and "frame" or "?"), hair = tostring(T.HairlineOf(f)), tab = f.tab:IsShown(),
    icon = pinAny(f.raidIcon), nameSize = math.floor(select(2, f.name:GetFont()) + 0.5), line = f.debuffs and (f.debuffs.frame.__flowLine or f.debuffs.frame.line) }`;

// The banner of the unit frame `key`.
const banner = (addon, key) => addon.eval(BANNER_LUA.replace("%KEY%", key));

it("Standards: your frame and your target's stand as 46 x 192 banners, health rising from the foot to a pointed hem, power a line down the outer side, the level and name centred on the plate's band and the percent in the header band; the small banners carry bars alone", () => {
  const addon = loggedIn(WIDE + UNITS_ENV + CLICK_LUA, onLayout("standards"));
  expect([size(addon, "Vanguard_player"), size(addon, "Vanguard_target"), size(addon, "Vanguard_focus"), size(addon, "Vanguard_pet"), size(addon, "Vanguard_targettarget")], "46 x 192 banners for you and your target, 24 x 100 for the rest").toEqual([[46, 192], [46, 192], [24, 100], [24, 100], [24, 100]]);
  const player = banner(addon, "player");
  expect([player.orient, player.reverse, player.powerWidth, player.power, player.health], "your bars stand on end rising from the foot: the power line 4 wide down the left (outer) side a pixel in, the health bar filling the rest").toEqual(["VERTICAL VERTICAL", false, 4, ["frame TOPLEFT 1 -1", "frame BOTTOMLEFT 1 1", "none"], ["frame TOPRIGHT -1 -1", "none", "power BOTTOMRIGHT 1 0", "none"]]);
  // In pixels, 0.711 of a unit on this canvas: the hem is half the 46-unit width (32 pixels), the frame 270 tall.
  expect([player.corners, player.masks, player.edges], "the hem: both bottom corners cut half the width deep to a point, the health bar masked on them, the edges and hairline (a pixel in) stopping short of the cuts with none along the bottom").toEqual([["0 nil", "0 nil", "32 point", "32 point"], ["BOTTOMLEFT PointMaskBL", "BOTTOMRIGHT PointMaskBR"], ["LB236", "LB238", "LR63", "LR65", "R236", "R238"]]);
  expect([player.name, player.level, player.number, player.outlined, player.nameSize, player.crown, player.hair, player.tab, player.icon], "the name on the band's middle line, half the level's width and gap (8 units, 11 pixels) right of its middle so the two read centred, the level 4 units before it, the number 4 units under the top, outlined, the name at 14, the crown risen to the band's top, brass hairline, no tab, the raid icon 14 units past the level's left end (the plate's outer end and 4 more)").toEqual(["CENTER band CENTER 11 0 CENTER", "RIGHT name LEFT -6 0", "TOP health TOP 0 -6", true, 14, "band", "accentDim", false, "RIGHT level LEFT -20 0"]);
  expect(player.text, "the percent at the top (900 of 1000 health)").toMatch(/^(89|90)%$/);
  const target = banner(addon, "target");
  expect([target.power[2], target.health[1], target.health[3], target.line, banner(addon, "focus").line], "your target's power line runs down its right (outer) side, the health bar from the left; its aura rows wrap at 160, the focus's (a small banner) at 100").toEqual(["frame TOPRIGHT -1 -1", "frame TOPLEFT 1 -1", "power BOTTOMLEFT -1 0", 160, 100]);
  const focus = banner(addon, "focus");
  expect([focus.name, focus.level, focus.number, focus.corners, focus.crown, focus.hair, focus.icon], "a small banner: no name, level or number, a hem half its 24 units deep, the crown on the frame, no hairline, the raid icon over its crossbar (12 units up)").toEqual(["hidden", "hidden", "hidden", ["0 nil", "0 nil", "16 point", "16 point"], "frame", "nil", "CENTER frame TOP 0 17"]);
  addon.eval("__units.player.hp = 0 __units.player.dead = true ns.GetModule('UnitFrames').UpdateHealth(Vanguard_player)");
  expect(addon.eval("return Vanguard_player.healthText:GetText()"), "a down word still").toBe("Dead");
  addon.eval("__units.player.hp = 900 __units.player.dead = nil ns.GetModule('UnitFrames').UpdateHealth(Vanguard_player)");
  addon.eval('ns.Theme.Settings().hudLook = "tabs" ns.Theme.Refresh()');
  expect([banner(addon, "player").tab, banner(addon, "player").name, banner(addon, "focus").tab], "the Tabs look gives a standing frame no tab").toEqual([false, "CENTER band CENTER 11 0 CENTER", false]);
  addon.eval('ns.Theme.Settings().hudLook = "shield" ns.Theme.Refresh()');
  addon.eval("ns.SetHudLayout(nil)");
  const across = banner(addon, "player");
  expect([size(addon, "Vanguard_player"), across.orient, across.corners, across.masks, across.name !== "hidden", banner(addon, "focus").name !== "hidden", banner(addon, "focus").number, across.crown], "Centered: the frames lie across again, 240 x 36, the shield point back, every name and number shown (the number at the right end), the crown on your frame's plate band (dressed lying across)").toEqual([[240, 36], "HORIZONTAL HORIZONTAL", ["25 point", "0 nil", "25 point", "0 nil"], ["BOTTOMLEFT PointMaskBL", "TOPLEFT PointMask"], true, true, "RIGHT health RIGHT -14 0", "band"]);
});

it("Standards: switching to it hides the power number on the banners (as a login under it does), and lying across again shows it", () => {
  const power = { savedVariables: "VanguardDB = { profiles = { Default = { modules = { RaidFrames = false }, UnitFrames = { powerFormat = 'value' } } } }" };
  const addon = loggedIn(WIDE + UNITS_ENV, power);
  // Whether your frame and your target's show their power text.
  const shown = () => addon.eval("return { Vanguard_player.powerText:IsShown(), Vanguard_target.powerText:IsShown() }");
  expect(shown(), "Centered with power text on: the number shows").toEqual([true, true]);
  addon.eval("ns.SetHudLayout('standards')");
  expect(shown(), "switched to Standards: no power number on a banner").toEqual([false, false]);
  addon.eval("ns.SetHudLayout('centered')");
  expect(shown(), "back across: the number shows again").toEqual([true, true]);
});

// Each frame's rectangle (left, bottom, right, top), by unit frame key.
const rects = (addon, keys) => addon.eval(`local out = {}
  for _, k in ipairs({ "${keys.join('", "')}" }) do local f = _G["Vanguard_" .. k] out[k] = { f:GetLeft(), f:GetBottom(), f:GetRight(), f:GetTop() } end
  return out`);
// Whether two rectangles overlap.
const overlap = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];

it("Standards: the focus target stands as a small banner beside the focus, clear of your banner, the focus and the pet; Centered gives it its own size back", () => {
  const addon = loggedIn(WIDE + UNITS_ENV, onLayout("standards"));
  expect([size(addon, "Vanguard_focustarget"), banner(addon, "focustarget").name], "24 x 100, bars alone").toEqual([[24, 100], "hidden"]);
  const r = rects(addon, ["focustarget", "player", "focus", "pet"]);
  expect([overlap(r.focustarget, r.player), overlap(r.focustarget, r.focus), overlap(r.focustarget, r.pet), r.focustarget[2] <= r.focus[0]], "beside the focus, on its outer side, clear of every banner").toEqual([false, false, false, true]);
  const big = rects(addon, ["target", "targettarget"]), mid = addon.eval("return UIParent:GetWidth()") / 2;
  expect(Math.abs(Math.round(r.focustarget[0] - addon.eval("return ns.MoverFrame('cast_pet'):GetRight()"))), "the pet's cast bar ends where the focus target's banner starts").toBe(0);
  expect([r.player[0] - r.pet[2], big.targettarget[0] - big.target[2], mid - r.player[0], big.target[2] - mid].map(Math.round), "the small banners stand 4 units (to the pixel) out from the big ones beside them, the big banners' outer edges 166 from the middle").toEqual([4, 4, 166, 166]);
  addon.eval("ns.SetHudLayout('centered')");
  expect(size(addon, "Vanguard_focustarget"), "Centered: its own 80 x 24").toEqual([80, 24]);
});

// A banner's dress as drawn (TEST-ONLY reads), lengths in whole screen pixels: the trim's level over the health bar,
// the crossbar (its reach past each side, height, foot under the banner's top, the bar's inset), the finials (width,
// outline, how far each centre is from its bar end), the tassels, the cloth's parts, the plate and its band, and each
// part's colour token.
const DRESS_LUA = `local f, T = Vanguard_%KEY%, ns.Theme
  local b, px = f.banner, T.Pixel(f)
  if not b then return "none" end
  local function n(x) return math.floor(x / px + 0.5) end
  local function tok(t) local c = t.__vertexColor
    for _, name in ipairs({ "accent", "accentDim", "edge", "shade", "bad", "void", "white" }) do
      local r, g, bl, a = T.RGB(name) if c and c[1] == r and c[2] == g and c[3] == bl and (c[4] or 1) == (a or 1) then return name end end
    return "?" end
  local L, R = b.finials.LEFT, b.finials.RIGHT
  local out = { shown = b.trim:IsShown(), level = b.trim:GetFrameLevel() - f.health:GetFrameLevel(),
    bar = { n(f:GetLeft() - b.barEdge:GetLeft()), n(b.barEdge:GetRight() - f:GetRight()), n(b.barEdge:GetHeight()), n(b.barEdge:GetBottom() - f:GetTop()), n(b.bar:GetLeft() - b.barEdge:GetLeft()), n(b.bar:GetHeight()), tok(b.barEdge), tok(b.bar) },
    finials = { n(L:GetWidth()), n(L.back:GetWidth()), n((L:GetLeft() + L:GetRight()) / 2 - b.barEdge:GetLeft()), n((R:GetLeft() + R:GetRight()) / 2 - b.barEdge:GetRight()), tok(L), tok(L.back), tostring(L.__texture):match("[^\\\\]+$") } }
  if not b.plate then return out end
  local t = b.tassels.LEFT
  out.tassel = { n(t.cord:GetWidth()), n(t.cord:GetHeight()), n((L:GetTop() + L:GetBottom()) / 2 - t.cord:GetTop()), n(t.weight:GetWidth()), n((t.weight:GetTop() + t.weight:GetBottom()) / 2 - t.cord:GetBottom()), tok(t.cord), tok(t.weight) }
  out.cloth = { n(f:GetTop() - b.chief:GetTop()), n(b.chief:GetHeight()), n(b.chief:GetLeft() - f:GetLeft()), n(b.chief:GetBottom() - b.chiefLine:GetTop()), n(b.chiefLine:GetHeight()), n(b.hemLine:GetBottom() - f:GetBottom()), n(b.hemLine:GetHeight()),
    b.stud:IsShown() and n(b.stud:GetWidth()) or "hidden", b.stud:IsShown() and n((b.stud:GetTop() + b.stud:GetBottom()) / 2 - (b.hemLine:GetTop() + b.hemLine:GetBottom()) / 2) or "hidden", n(b.tip:GetWidth()), n((b.tip:GetTop() + b.tip:GetBottom()) / 2 - f:GetBottom()), tok(b.chief), tok(b.chiefLine), tok(b.hemLine), tok(b.stud), tok(b.tip) }
  local corners = {}
  for _, p in ipairs({ "TOPLEFT", "TOPRIGHT", "BOTTOMLEFT", "BOTTOMRIGHT" }) do corners[#corners + 1] = n(T.CornerAt(b.plate, p)) .. " " .. tostring(T.CornerLook(b.plate, p)) end
  local first = f.level or f.name
  out.plate = { shown = b.plate:IsShown(), band = b.band:IsShown(), lift = n(b.band:GetBottom() - f:GetTop()), height = n(b.plate:GetHeight()), bandHeight = n(b.band:GetHeight()), corners = corners,
    reach = { math.floor(first:GetLeft() - b.plate:GetLeft() + 0.5), math.floor(b.plate:GetRight() - f.name:GetRight() + 0.5) }, hair = tostring(T.HairlineOf(b.plate)),
    centred = math.abs((first:GetLeft() + f.name:GetRight()) / 2 - (f:GetLeft() + f:GetRight()) / 2) < 0.01, onBand = math.abs((b.plate:GetTop() + b.plate:GetBottom()) / 2 - (b.band:GetTop() + b.band:GetBottom()) / 2) < 0.01 }
  return out`;

// The dress of the unit frame `key`'s banner.
const dress = (addon, key) => addon.eval(DRESS_LUA.replace("%KEY%", key));

it("Standards dress: a big banner hangs from a brass crossbar with a finial and a tassel at each end, a shaded header band and two brass lines on the cloth, a stud and a diamond capping the hem's point, and a plate pointed at both ends round the level and name; a small banner has a short crossbar alone; none of it is masked", () => {
  const addon = loggedIn(WIDE + UNITS_ENV + CLICK_LUA, onLayout("standards"));
  const player = dress(addon, "player");
  // In pixels, 0.711 of a unit on this canvas: 6 units are 8, 3 are 4, 9 are 13, 20 are 28, 18 are 25, 7 are 10.
  expect([player.shown, player.level], "the trim shows, two levels over the health fill (under the texts' five)").toEqual([true, 2]);
  expect(player.bar, "the crossbar: 8 pixels past each side, 4 tall inside a pixel of edge, its foot a pixel down over the banner's top border, brass on the edge colour").toEqual([8, 8, 6, -1, 1, 4, "edge", "accent"]);
  expect(player.finials, "a 13-pixel brass diamond centred on each end of the bar, outlined two pixels past it in the edge colour").toEqual([13, 17, 0, 0, "accent", "edge", "Diamond"]);
  expect(player.tassel, "a tassel under each finial: a one-pixel dim brass cord 13 long from the finial's middle, an 8-pixel brass weight centred on its foot").toEqual([1, 13, 0, 8, 0, "accentDim", "accent"]);
  expect(player.cloth, "the cloth: the header band's shade 28 tall under the top border, a pixel inside the sides, a dim brass pixel line under it; the lower line 7 pixels over the hem's 32-pixel shoulders with an 8-pixel stud on its middle; an 8-pixel diamond capping the hem's point from inside, its foot on the point").toEqual([1, 28, 1, 0, 1, 39, 1, 8, 0, 8, 4, "shade", "accentDim", "accentDim", "accent", "accent"]);
  expect(player.plate, "the plate: shown on its band 10 pixels over the banner, 25 tall, each corner cut 12 deep to a point, 10 units past the level's left end and the name's right, the dim brass line inside its border, the level and name centred over the banner as one line").toEqual({ shown: true, band: true, lift: 10, height: 25, bandHeight: 25, corners: ["12 point", "12 point", "12 point", "12 point"], reach: [10, 10], hair: "accentDim", centred: true, onBand: true });
  const focus = dress(addon, "focus");
  expect([focus.shown, focus.bar.slice(0, 4), focus.finials.slice(0, 2), focus.tassel ?? null, focus.plate ?? null], "a small banner: a crossbar 3 pixels (2 units) past each side with 7-pixel finials, no tassels, cloth parts or plate").toEqual([true, [3, 3, 6, -1], [7, 11], null, null]);
  const masks = addon.eval(`local most = 0
    for _, key in ipairs({ "player", "target", "focus" }) do local f = _G["Vanguard_" .. key]
      for _, owner in ipairs({ f, f.banner.trim, f.banner.plate, f.health, f.power }) do
        for _, t in ipairs({ owner:GetRegions() }) do most = math.max(most, #(t.__masks or {})) end end
      most = math.max(most, #(f.health:GetStatusBarTexture().__masks or {})) end
    return most`);
  expect(masks, "no texture of a dressed banner carries more than the hem's two masks").toBe(2);
});

it("Standards dress: only the layout dresses a frame (a layout named but not yet laid out, as in a fight, leaves a new name's frame alone), it comes off when the frames lie across again, and the Hairline look leaves the plate off", () => {
  const addon = loggedIn(WIDE + UNITS_ENV + CLICK_LUA, { savedVariables: `VanguardDB = { profiles = { Default = { theme = { hudLook = "tabs" } } } }` });
  const UFL = "local UF = ns.GetModule('UnitFrames') ";
  expect([dress(addon, "player"), addon.eval(UFL + "return UF.Banner.Band(Vanguard_player) == nil and UF.Banner.Rise(Vanguard_player) == nil")], "Centered under the Tabs look (its tab holds the name): nothing is made, and there is no band").toEqual(["none", true]);
  addon.eval("ns.Profile().hudLayout = 'standards' " + UFL + "UF.UpdateName(Vanguard_target)");
  expect([dress(addon, "target"), addon.eval("return Vanguard_target.name.__points.CENTER == nil")], "the layout named but the frames not laid out for it: a new name dresses nothing and stays across the frame").toEqual(["none", true]);
  addon.eval("ns.Profile().hudLayout = nil ns.SetHudLayout('standards')");
  expect([dress(addon, "player").shown, dress(addon, "player").plate.shown, dress(addon, "focus").shown], "Standards: every banner dressed").toEqual([true, true, true]);
  addon.eval('ns.Theme.Settings().hudLook = "hairline" ns.Theme.Refresh()');
  expect([dress(addon, "player").shown, dress(addon, "player").plate.shown, dress(addon, "player").plate.band], "Hairline draws the frames bare: the trim and the band stay, the plate goes").toEqual([true, false, true]);
  addon.eval('ns.Theme.Settings().hudLook = "shield" ns.Theme.Refresh()');
  expect(dress(addon, "player").plate.shown, "Shield: the plate is back").toBe(true);
  addon.eval("ns.SetHudLayout('centered')");
  const off = dress(addon, "player");
  expect([off.shown, off.plate.shown, off.plate.band, dress(addon, "focus").shown, banner(addon, "player").crown, banner(addon, "player").nameSize], "Centered again under Shield: your frame keeps its dress lying across, the small banners' trim goes, the crown on the plate's band, the name at 14").toEqual([true, true, true, false, "band", 14]);
  addon.eval('ns.Theme.Settings().hudLook = "tabs" ns.Theme.Refresh()');
  expect([dress(addon, "player").shown, banner(addon, "player").nameSize], "the Tabs look takes the dress off (the name on its tab, at 12)").toEqual([false, 12]);
});

it("Standards: a health update after switching to the layout in a session leaves the level and the name on the plate (the across layout's level fit stays off a banner)", () => {
  const addon = loggedIn(WIDE + UNITS_ENV + CLICK_LUA);
  addon.eval("ns.SetHudLayout('standards')");
  addon.fire("UNIT_HEALTH", "target");
  addon.eval("ns.GetModule('UnitFrames').UpdateHealth(Vanguard_target)");
  expect([banner(addon, "target").name, banner(addon, "target").level, addon.eval("return Vanguard_target.vgLevelOff == nil")], "the name still centred on the band, the level before it").toEqual(["CENTER band CENTER 11 0 CENTER", "RIGHT name LEFT -6 0", true]);
});

it("Standards: while your banner's top reads hidden, the row riding it (the totems) still stands over the plate, by the band's known rise", () => {
  const addon = loggedIn(WIDE + UNITS_ENV + TOTEMS_ENV, onLayout("standards"));
  // The totem row's height over your frame's top, as pinned (units, two places).
  const ride = () => addon.eval("return math.floor(select(5, ns.GetModule('ClassBars').totems:GetPoint()) * 100 + 0.5) / 100");
  const measured = ride();
  expect(measured, "measured: the plate's band (7 and 18 units, in whole pixels) and the row's own 3").toBeCloseTo(24.89 + 3, 1);
  addon.eval(`local top = Vanguard_player.GetTop
    Vanguard_player.GetTop = function() return { __secret = true } end
    ns.Theme.Settings().hudLook = "rimmed" ns.Theme.Refresh()
    Vanguard_player.GetTop = top`);
  expect(ride(), "hidden: the same height, from the band's known rise").toBe(measured);
});

it("Standards names: a long name is cut at the plate's widest and a short one takes its own width again, a name the client hides takes its own width, and with levels off the name stands on the banner's middle", () => {
  const addon = loggedIn(WIDE + UNITS_ENV + CLICK_LUA, onLayout("standards"));
  const UFL = "local UF = ns.GetModule('UnitFrames') ";
  // The target's name: its set width (0: its own), its pin, and whether the plate still spans it.
  const name = () => addon.eval(`local f = Vanguard_target local q = f.name.__points.CENTER
    return { f.name.__width or 0, q and q.rel == f.banner.band and math.floor(q.x * 100 + 0.5) / 100 or "?", f.banner.plate.__points.RIGHT.rel == f.name }`);
  expect(name(), "TEST-ONLY Boar (84 units at the rough 6 a character): its own width, 8 right of the band's middle for the 12-unit level and its gap").toEqual([0, 8, true]);
  addon.eval(`__units.target.name = "${"Hatecrest Myrmidon of the Deep Tides".padEnd(40, "x")}" ` + UFL + "UF.UpdateName(Vanguard_target)");
  expect(name()[0], "a 240-unit name is cut to the plate's 170").toBe(170);
  addon.eval('__units.target.name = "Ava" ' + UFL + "UF.UpdateName(Vanguard_target)");
  expect(name()[0], "a short name takes its own width again").toBe(0);
  addon.eval(`__units.target.name = "${"x".repeat(40)}" ` + UFL + "UF.UpdateName(Vanguard_target)");
  addon.world.secretGeometry("strict");
  addon.eval('__units.target.name = { __secret = true } ' + UFL + "UF.UpdateName(Vanguard_target)");
  addon.world.secretGeometry(null);
  expect(name(), "a hidden name: its own width (never a cut left from the last name), still beside the level").toEqual([0, 8, true]);
  addon.eval("ns.SetHudLayout('centered')");
  expect(addon.eval("return Vanguard_target.name.__width"), "lying across: the name's width is its anchors' again").toBe(0);
  const noLevel = loggedIn(WIDE + UNITS_ENV + CLICK_LUA, { savedVariables: 'VanguardDB = { profiles = { Default = { modules = { RaidFrames = false }, hudLayout = "standards", UnitFrames = { showLevel = false } } } }' });
  const bare = noLevel.eval(`local f = Vanguard_target local q, i = f.name.__points.CENTER, f.raidIcon.__points.LEFT
    return { f.level == nil, q.x, f.banner.plate.__points.LEFT.rel == f.name, i and i.rel == f.name and i.relPoint == "RIGHT" and i.x, Vanguard_player.raidIcon.__points.RIGHT.rel == Vanguard_player.name }`);
  expect(bare, "no level: the name on the band's middle, the plate from the name's own left end, your target's raid icon 14 past the name's right (its outer end) and yours past the name's left").toEqual([true, 0, true, 14, true]);
});

it("Standards marks: your in-combat badge stands beside the plate's inner end at 22, the target's diamond over the crossbar's inner finial and its tag mark over the outer one; lying across under Centered the dress keeps them there", () => {
  const addon = loggedIn(WIDE + UNITS_ENV + CLICK_LUA + ' UnitClassification = function(unit) return unit == "target" and "elite" or "normal" end', onLayout("standards"));
  // Where your in-combat badge, the target's diamond and its tag mark are pinned, and the badge's and its swords' widths.
  const marks = () => addon.eval(`local p, t = Vanguard_player, Vanguard_target
    local function pin(w) local point = next(w.__points) local q = w.__points[point]
      local rel = (q.rel == p.name and "name") or (q.rel == p and "frame") or (t.banner and q.rel == t.banner.finials.LEFT and "left finial") or (t.banner and q.rel == t.banner.finials.RIGHT and "right finial") or (q.rel == t and "target") or "?"
      return point .. " " .. rel .. " " .. q.relPoint .. " " .. q.x .. " " .. q.y end
    return { pin(p.combat), math.floor(p.combat:GetWidth() + 0.5), math.floor(p.combat.swords:GetWidth() * 100 + 0.5) / 100, pin(t.class), pin(t.tag) }`);
  expect(marks(), "on the banners: the badge 13 units (the plate's 10 and 3 more) past your name's right end, 22 across with 13.64-unit swords; the diamond on the target's left (inner) finial, the tag on its right").toEqual(["LEFT name RIGHT 13 0", 22, 13.64, "CENTER left finial CENTER 0 0", "CENTER right finial CENTER 0 0"]);
  const badge = addon.eval(`local b, T, out = Vanguard_player.combat, ns.Theme, {}
    for _, t in ipairs({ b:GetRegions() }) do
      local c, name = t.__vertexColor, "?"
      for _, tok in ipairs({ "edge", "bad", "void", "white" }) do local r, g, bl = T.RGB(tok) if c[1] == r and c[2] == g and c[3] == bl then name = tok break end end
      out[#out + 1] = tostring(t.__texture):match("[^\\\\]+$") .. " " .. name
    end
    table.sort(out)
    return { out, b:IsShown(), b:GetParent() == Vanguard_player.layer }`);
  expect(badge, "the badge: white swords over three discs (the edge, the vermilion ring, the dark face), hidden out of combat, on the texts' layer").toEqual([["Combat white", "RoundDisc bad", "RoundDisc edge", "RoundDisc void"], false, true]);
  addon.world.combat(true);
  expect(addon.eval("return Vanguard_player.combat:IsShown()"), "a fight: the badge shows").toBe(true);
  addon.world.combat(false);
  addon.eval("ns.SetHudLayout('centered')");
  expect(marks(), "lying across, dressed: the badge 22 across beside your plate's inner end; the diamond and the tag on the target's finials").toEqual(["LEFT name RIGHT 13 0", 22, 13.64, "CENTER left finial CENTER 0 0", "CENTER right finial CENTER 0 0"]);
});

it("the keep under Tabs: the focus, pet and target of target wear no tab (their name on the bar), your frame and your target's keep theirs; a canvas too narrow for the keep gives the small frames their tabs back", () => {
  const addon = loggedIn(WIDE + UNITS_ENV, { savedVariables: 'VanguardDB = { profiles = { Default = { modules = { RaidFrames = false }, hudLayout = "fort", theme = { hudLook = "tabs" } } } }' });
  // Whether each frame wears its tab: player, target, focus, pet, target of target.
  const tabs = () => addon.eval("local out = {} for _, k in ipairs({ 'player', 'target', 'focus', 'pet', 'targettarget' }) do out[#out + 1] = _G['Vanguard_' .. k].tab:IsShown() end return out");
  expect(tabs(), "tabs on the big frames only").toEqual([true, true, false, false, false]);
  expect(addon.eval("local f = Vanguard_focus local rel = select(2, f.name:GetPoint(1)) return rel ~= f.tab"), "the focus's name is not on a tab").toBe(true);
  canvas(addon, 1000, 768);
  expect(tabs(), "the keep gone: every frame wears its tab").toBeDefined();
});

// The shown textures among a frame's own regions, counted by image name.
const shownArt = (addon, name) => addon.eval(`local out = {}
  for _, t in ipairs({ ${name}:GetRegions() }) do
    if t:IsShown() and t.__texture then local n = tostring(t.__texture):match("[^\\\\]+$") out[n] = (out[n] or 0) + 1 end
  end
  return out`);

it("Standards under Hairline: a bare banner shows only the hairline's V at its hem, no plate wedges or border pieces; Rimmed brings the plate back", () => {
  const addon = loggedIn(WIDE + UNITS_ENV, { savedVariables: 'VanguardDB = { profiles = { Default = { modules = { RaidFrames = false }, hudLayout = "standards", theme = { hudLook = "hairline" } } } }' });
  const bare = shownArt(addon, "Vanguard_player");
  expect([bare.PointFill ?? 0, bare.PointLine30 ?? 0, bare.WHITE8X8 ?? 0], "Hairline: no fill wedges or side strips, the two hair pieces of the V alone").toEqual([0, 2, 0]);
  addon.eval('ns.Theme.Settings().hudLook = "rimmed" ns.Theme.Refresh()');
  expect(shownArt(addon, "Vanguard_player").PointFill, "Rimmed: the plate's hem wedges show again").toBe(2);
});

// Clicks one of the setup wizard's buttons (next, back or close) as the player would.
const setupClick = (addon, which) => addon.eval(`local b = Vanguard_Setup.${which} b:GetScript("OnClick")(b, "LeftButton")`);

it("Standards: on a client without the percent curve a banner shows the health text setting's form instead", () => {
  const addon = loggedIn("__wfgStub.setScreen(1920, 1080)" + UNITS_ENV + CLICK_LUA + " CurveConstants = nil", onLayout("standards"));
  addon.eval("ns.GetModule('UnitFrames').UpdateHealth(Vanguard_player)");
  const text = addon.eval("return { Vanguard_player.healthText:GetText(), ns.GetModule('UnitFrames').HealthText('player') }");
  expect(text[0], "no percent to show").not.toMatch(/%$/);
  expect(text, "the setting's own text (900 of 1000 health)").toEqual([text[1], text[1]]);
});

// The parts that ride a frame (TEST-ONLY): heals on their way, you lead, a class portrait on your frame.
const RIDERS_ENV = UNITS_ENV + `
  __units.player.incoming, __units.player.absorb, __units.player.leader = 200, 150, true
  UnitGetIncomingHeals = function(unit) return __units[unit].incoming end
  UnitGetTotalAbsorbs = function(unit) return __units[unit].absorb end
  UnitIsGroupLeader = function(unit) return __units[unit].leader == true end
`;
// Whether your frame's heal bar, shield bar, leader mark and portrait show, and its health bar's width for the riders (units, two places).
const riders = (addon) => addon.eval(`local f = Vanguard_player
  return { f.heal:IsShown(), f.shield:IsShown(), f.status.leader:IsShown(), f.portrait:IsShown(), math.floor(ns.GetModule("UnitFrames").BarWidth(f) * 100 + 0.5) / 100 }`);

it("Standards: the heal and shield bars, the status marks and the portrait stay off while a frame stands, and come back under Centered", () => {
  const addon = loggedIn("__wfgStub.setScreen(1920, 1080)" + RIDERS_ENV + CLICK_LUA, {
    savedVariables: `VanguardDB.profiles.Default = { modules = { RaidFrames = false }, hudLayout = "standards", theme = { hudLook = "hairline" }, UnitFrames = { playerPortrait = "class", statusMarks = true } }` });
  expect(riders(addon), "nothing rides a banner; its bar is the banner less its edges and the power line").toEqual([false, false, false, false, 40.58]);
  addon.eval("ns.SetHudLayout('centered')");
  expect(riders(addon).slice(0, 4), "across the frame again, the riders return").toEqual([true, true, true, true]);
});

it("setup and options: The keep and Standards are layout choices in setup (your role's spots first, then the layout), another Centered layout clears them, and the General page cycles them", () => {
  const addon = loggedIn(WIDE + UNITS_ENV + CLICK_LUA, { firstRun: true });
  addon.eval('__click("The keep")');
  expect(addon.eval("return Vanguard_Setup.pages.layout.hint:GetText()"), "picking The keep says what it does").toMatch(/^Centered for your role, then one wall at the foot of the screen/);
  setupClick(addon, "next");
  expect([addon.eval("return ns.HudLayout()"), addon.eval("return Vanguard_Keep:IsShown()"), addon.eval("return ns.Settings('UnitFrames').targetHeight")], "The keep is saved, the wall up, your role's target height set").toEqual(["fort", true, 40]);
  setupClick(addon, "back");
  addon.eval('__click("Standards")');
  setupClick(addon, "next");
  expect([addon.eval("return ns.HudLayout()"), addon.eval("return Vanguard_Keep:IsShown()"), size(addon, "Vanguard_player")], "Standards: the wall goes, the banners stand").toEqual(["standards", false, [46, 192]]);
  setupClick(addon, "back");
  addon.eval('__click("Centered: tanking")');
  setupClick(addon, "next");
  expect([addon.eval("return ns.HudLayout()"), size(addon, "Vanguard_player")], "a Centered layout puts the frames back").toEqual(["centered", [240, 36]]);
  for (let i = 0; i < 8; i += 1) setupClick(addon, "next");
  addon.eval('Vanguard_Question.no:GetScript("OnClick")(Vanguard_Question.no)');
  addon.slash("");
  expect(addon.eval('__click("Where the frames stand") return ns.HudLayout()'), "the General page's cycle row steps to The keep").toBe("fort");
  expect(addon.eval('__click("Where the frames stand") return ns.HudLayout()'), "then Standards").toBe("standards");
  expect(addon.eval('__click("Where the frames stand") return { ns.HudLayout(), tostring(VanguardDB.profiles.Default.hudLayout) }'), "then round to Centered (nothing saved)").toEqual(["centered", "nil"]);
});

// Where the power-bar spark is on a standing bar (TEST-ONLY): its centre's offset from the bar's foot and the bar's size.
const SPARK_LUA = `local PT = ns.GetModule("PowerTicks") local b, s = PT.bar, PT.spark
  return { b:GetOrientation(), s:IsShown(), s:GetLeft() + s:GetWidth() / 2 - b:GetLeft(), s:GetBottom() + s:GetHeight() / 2 - b:GetBottom(),
    b:GetWidth(), b:GetHeight(), s:GetWidth(), s:GetHeight(), s:GetRotation() }`;

it("Standards: the five-second spark rises up the power line from its foot, turned to lie across it, instead of creeping sideways", () => {
  const addon = loggedIn(WIDE + UNITS_ENV + TICKS_ENV, onLayout("standards"));
  addon.fire("UNIT_SPELLCAST_SUCCEEDED", "player", "x", 90001);
  const [orient, shown, x, y, barW, barH, sparkW, sparkH, turn] = (addon.eval("__wfgStub.advance(2.5)"), addon.eval(SPARK_LUA));
  expect([orient, shown], "the power bar stands on end and the spark shows").toEqual(["VERTICAL", true]);
  expect([x, y], "half-way through the five seconds it's centred on the line, half-way up it").toEqual([barW / 2, barH / 2]);
  expect([sparkW, sparkH, turn], "it is as wide as the line, a thin streak, turned a quarter so it lies across the line").toEqual([barW, 6, Math.PI / 2]);
  addon.eval("__wfgStub.advance(2.4)");
  expect(addon.eval(SPARK_LUA)[3], "near the end it is near the top").toBeCloseTo(barH * 0.98, 1);
});

it("Standards: a spark mid-sweep moves along the new axis when the layout changes under it", () => {
  const addon = loggedIn(WIDE + UNITS_ENV + TICKS_ENV);
  addon.fire("UNIT_SPELLCAST_SUCCEEDED", "player", "x", 90001);
  addon.eval("__wfgStub.advance(2.5) ns.SetHudLayout('standards') __wfgStub.update(0.01)");
  const [orient, , x, y, barW, barH] = addon.eval(SPARK_LUA);
  expect([orient, x, y > 0 && y < barH, barW > 0], "the spark follows the standing bar at once, on one anchor").toEqual(["VERTICAL", barW / 2, true, true]);
  expect(addon.eval(`local n = 0 for _ in pairs(ns.GetModule("PowerTicks").spark.__points) do n = n + 1 end return n`), "one anchor").toBe(1);
});

it("H46-40-102 a spark mid-sweep is shaped again for the bar when the layout turns it, both ways", () => {
  const addon = loggedIn(WIDE + UNITS_ENV + TICKS_ENV);
  addon.fire("UNIT_SPELLCAST_SUCCEEDED", "player", "x", 90001);
  addon.eval("__wfgStub.advance(2.5) ns.SetHudLayout('standards') __wfgStub.update(0.01)");
  const [, , , , barW, , sparkW, sparkH, turn] = addon.eval(SPARK_LUA);
  expect([sparkW, sparkH, turn], "standing: as wide as the line, a thin streak turned a quarter").toEqual([barW, 6, Math.PI / 2]);
  addon.eval("ns.SetHudLayout('centered') __wfgStub.update(0.01)");
  const [orient, , , , , barH, lyingW, lyingH, flat] = addon.eval(SPARK_LUA);
  expect([orient, lyingW, lyingH, flat], "lying again: a thin streak as tall as the bar, not turned").toEqual(["HORIZONTAL", 6, barH, 0]);
});

it("H47-4-104 under Standards your target's cast bar icon stands clear of the target of target banner, and of the quest tracker's foot at 1280x720", () => {
  const addon = loggedIn(WIDE + UNITS_ENV + UI_ENV + TIDY_ENV + MICRO_ENV + STRIPS_ENV, onLayout("standards"));
  canvas(addon, 1280, 720);
  const r = addon.eval(`local cb, tot, qt = ns.MoverFrame("cast_target"), ns.MoverFrame("uf_targettarget"), ns.MoverFrame("questtracker")
    return { cb:GetLeft(), cb:GetRight(), cb:GetTop(), tot:GetRight(), qt and qt:GetLeft() or 0, qt and qt:GetBottom() or 0 }`);
  // The icon is 16 wide and 3 left of the bar (Modules/CastBars.lua), so it needs 19 clear of the banner.
  expect(r[0] - r[3], "the bar's left end 19 or more past the banner's right edge").toBeGreaterThanOrEqual(19);
  expect(r[2] - r[5], "moving the bar right changes no height: it still reaches 2 units into the tracker's foot, no more").toBeLessThanOrEqual(2);
});

// Room for the HUD layout (Core/LayoutRoom.lua): Vanguard's chat lines since the last clear, without the prefix.
const roomLines = (addon) => Array.from(addon.chat()).map((line) => line.replace(/^.*Vanguard:\S*\s/, "")).filter((line) => /Centered spots/.test(line));
// The keep's whole HUD at the game's UI scale on a 1365 x 768 screen: the bag and menu bar in the corner, so it needs 1856.
const KEEP_NARROW = ["__wfgStub.setScreen(1365, 768) " + UNITS_ENV + UI_ENV + TIDY_ENV + MICRO_ENV + STRIPS_ENV + MENU_LUA + CLICK_LUA, onLayout("fort")];
// What the room note says under General → HUD layout's row, or "none".
const roomNote = (addon) => addon.eval(`for _, p in ipairs(ns.Options.PAGES) do if p.key == "general" then
  for _, r in ipairs(p.rows()) do if r[1] == "text" and type(r[2]) == "string" and r[2]:find("Centered spots", 1, true) then return r[2] end end end end return "none"`);

it("room for the layout: the keep falling back says so once a session, in chat and on the notices list, and under the layout's row while it lasts", () => {
  const addon = loggedIn(...KEEP_NARROW);
  addon.slash("");
  addon.advance(1);
  const text = "The keep needs a screen 1856 units wide; yours is 1365, so its frames stand at their Centered spots. A lower UI scale gives it room (the game's Options → Graphics → UI Scale).";
  expect([addon.eval("return ns.LayoutHolds()"), roomLines(addon)], "it falls back, and chat says why and what gives it room").toEqual([false, [text]]);
  expect(addon.eval("local e = ns.Notices.Session().list[#ns.Notices.Session().list] return { e.title, e.text, e.link }"), "on the session's list, its Show opening the layout's row").toEqual(["HUD layout", text, "page:general>Where the frames stand"]);
  expect(roomNote(addon), "the note under the layout's row").toBe(text);
  addon.clearChat();
  canvas(addon, 1920, 1080);
  expect([roomNote(addon), roomLines(addon)], "a wide canvas: it holds, the note goes, nothing said").toEqual(["none", []]);
  addon.eval("if Vanguard_Setup then Vanguard_Setup:Hide() end ns.LayoutRoom.told = nil");
  canvas(addon, 1365, 768);
  addon.eval("ns.LayoutRoom.Check()");
  expect([roomLines(addon), roomNote(addon)], "narrow again, even after a /reload (the list remembers): not said twice, the note back").toEqual([[], text]);
  addon.eval("ns.SetHudLayout('centered')");
  expect(addon.eval("return ns.LayoutRoom.Text('centered') == nil and ns.LayoutRoom.Short('fort') == 1856"), "Centered always holds").toBe(true);
});

it("room for the layout: the advice names the first fix that gives the room: Fit my screen, Pixel-perfect, a lower UI scale, or none", () => {
  const addon = loggedIn(...KEEP_NARROW);
  // The room line for the keep on a screen w x h with a canvas cw x ch (the game's UI scale), then its fix's link.
  const advice = (w, h, cw, ch) => addon.eval(`__wfgStub.setScreen(${w}, ${h}) UIParent:SetSize(${cw}, ${ch})
    local text, fix = ns.LayoutRoom.Text("fort") return { text:match("Centered spots%. (.*)$") or text, fix and fix.link or tostring(fix) }`);
  expect(advice(2560, 1440, 1365, 768), "1440p at the game's scale: its preset's 70%").toEqual(["Fit my screen gives it room (/vg > General > Fit my screen).", "page:general>Fit my screen"]);
  expect(advice(1920, 1080, 1707, 960), "1080p at its preset's 80%: Pixel-perfect's 1920").toEqual(["Pixel-perfect scale gives it room (/vg > General > Pixel-perfect scale).", "page:general>Pixel-perfect scale"]);
  expect(advice(1024, 768, 1024, 768), "a 4:3 screen: no scale gives 1856").toEqual(["No UI scale gives it room on this screen.", "false"]);
  addon.eval("ns.Theme.Settings().pixelScale = true");
  expect(advice(1920, 1080, 1707, 960)[0], "Pixel-perfect already on: the game's slider").toMatch(/^A lower UI scale/);
  addon.eval("GetPhysicalScreenSize = nil");
  expect(advice(1920, 1080, 1707, 960), "a screen size the client can't say: no advice").toEqual(["The keep needs a screen 1856 units wide; yours is 1707, so its frames stand at their Centered spots.", "nil"]);
});

it("room for the layout: Quiet puts it on the list only, setup's run keeps it back, and setup's layout step says it under Standards", () => {
  const quiet = loggedIn(KEEP_NARROW[0] + ' VanguardDB.profiles.Default.Notices = { loud = "quiet" }', KEEP_NARROW[1]);
  quiet.advance(1);
  expect([roomLines(quiet), quiet.eval("return ns.Notices.Session().list[1].title")], "Quiet: no chat line, on the list").toEqual([[], "HUD layout"]);
  const addon = loggedIn("__wfgStub.setScreen(1024, 768) " + UNITS_ENV + CLICK_LUA, { firstRun: true });
  addon.eval('__click("Standards")');
  expect(addon.eval("return Vanguard_Setup.pages.layout.hint:GetText()"), "its description, what it lacks, and the Screen step's choice that gives it room").toBe(
    "Centered for your role, then your frame and your target's stand as tall banners either side of you, the small frames beside them. On this screen now its frames stand at their Centered spots: it needs 1180 units across, and yours has 1024. The sizes for your screen on the Screen step give it room.");
  setupClick(addon, "next");
  addon.advance(1);
  expect([addon.eval("return ns.HudLayout()"), roomLines(addon)], "Standards set while setup is open: nothing said in chat").toEqual(["standards", []]);
  addon.eval("__wfgStub.setScreen(1920, 1080)");
  expect(addon.eval("return ns.LayoutRoom.Hint('standards', 'TEST-ONLY')"), "a layout that holds keeps its description alone").toBe("TEST-ONLY");
});
