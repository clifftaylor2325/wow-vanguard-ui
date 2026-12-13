// themeparts: the theme's shared parts (T.FillParts, T.Tint's memory, the layout constants and the zone
// role) in the TEST-ONLY headless client (scripts/lib/lua-harness.mjs).

import { expect, it } from "vitest";
import { FAKE_FADES, SQUARE_SAVED, isTok, loggedIn, px, tok } from "./helpers.mjs";

// The harness draws 1.41 screen pixels a unit, so a radius in units (style guide review finding 4) lands on a larger
// bake than its number: a control's 4 units on 6 px, a card's 6 on 8, a window's 8 on 12.
// An 80 x 24 button painted as a control-sized panel (its corners follow the corners setting, at 4 units) with an accent
// fill on its ARTWORK layer, and a reader for a fill's state:
// { how many textures, how many shown, the centre's TOPLEFT x and y, its BOTTOMRIGHT x and y }.
const FILL_ENV = `__b = ns.Theme.Panel(CreateFrame("Button", "TEST_FillBtn", UIParent), { inset = true, size = "control" }) __b:SetSize(80, 24)
  __fill = ns.Theme.FillParts(__b, "ARTWORK", 1, "accent")
  function __fillState(fill)
    local shown = 0
    for _, t in ipairs(fill.textures) do if t:IsShown() then shown = shown + 1 end end
    local p = fill.bg.__points
    return { #fill.textures, shown, p.TOPLEFT.x + 0, p.TOPLEFT.y + 0, p.BOTTOMRIGHT.x + 0, p.BOTTOMRIGHT.y + 0 }
  end`;

// The vertex colours of every texture of a fill (a Lua expression), as a list.
const fillColors = (addon, fill) => addon.eval(`local out = {} for i, t in ipairs(${fill}.textures) do out[i] = t.__vertexColor end return out`);

// The alphas of every texture of a fill, as a list.
const fillAlphas = (addon, fill) => addon.eval(`local out = {} for i, t in ipairs(${fill}.textures) do out[i] = t:GetAlpha() end return out`);

// Turns rounded corners on (or off) and repaints.
const corners = (addon, on) => addon.eval(`ns.Theme.Settings().corners = "${on ? "rounded" : "square"}" ns.Theme.Refresh()`);

it("fills: one texture on a square button; rounded, seven parts placed inside the frame's arcs, re-tinted on every repaint; square again hides the extras", () => {
  const addon = loggedIn(FILL_ENV, { savedVariables: SQUARE_SAVED });
  expect(addon.eval("return __fillState(__fill)"), "square: the one texture covers the button").toEqual([1, 1, 0, 0, 0, 0]);
  expect(isTok(addon, fillColors(addon, "__fill")[0], "accent"), "in the accent").toBe(true);
  corners(addon, true);
  const r = addon.eval("return ns.Theme.ControlRadius(__b)");
  expect(addon.eval("return __fillState(__fill)"), "rounded: seven parts, the centre pulled in r on each side").toEqual([7, 7, r, 0, -r, 0]);
  const sides = addon.eval("local l, rt = __fill.roundSides[1], __fill.roundSides[2] return { l:GetWidth(), l.__points.TOPLEFT.y, l.__points.BOTTOMLEFT.y, rt:GetWidth(), rt.__points.TOPRIGHT.x }");
  expect(sides, "an r-wide strip down each side, between the corners").toEqual([r, -r, r, r, 0]);
  const disc = addon.eval("local t = __fill.roundFill.BOTTOMRIGHT return { t:GetWidth(), t:GetHeight(), t.__points.BOTTOMRIGHT.x + 0, t.__points.BOTTOMRIGHT.y + 0, tostring(t.__texture):match('[^\\\\]+$'), t.__texCoord, (t:GetDrawLayer()) }");
  expect(disc, "an r square quarter disc in each corner, flipped for it, on the fill's layer").toEqual([r, r, 0, 0, "CornerFill", [1, 0, 1, 0], "ARTWORK"]);
  expect(addon.eval("local n = 0 for _, t in ipairs(__fill.textures) do local _, sub = t:GetDrawLayer() if sub == 1 then n = n + 1 end end return n"), "every part on the fill's sublevel").toBe(7);
  expect(fillColors(addon, "__fill").every((c) => isTok(addon, c, "accent")), "every part in the accent").toBe(true);
  addon.slash("accent arcane");
  expect([fillColors(addon, "__fill").every((c) => isTok(addon, c, "accent")), tok(addon, "accent")[0] === addon.eval("return ns.Theme.PRESETS.arcane[1]")], "a new accent (arcane) reaches every part").toEqual([true, true]);
  addon.eval('ns.Theme.TintFill(__fill, "bad", 0.5)');
  expect(fillColors(addon, "__fill").every((c) => isTok(addon, c, "bad") && c[3] === 0.5), "TintFill recolours every part at the alpha given").toBe(true);
  addon.eval("ns.Theme.Refresh()");
  expect(fillColors(addon, "__fill").every((c) => isTok(addon, c, "bad") && c[3] === 0.5), "and a repaint keeps that").toBe(true);
  addon.eval("ns.Theme.FillAlpha(__fill, 0.3)");
  expect(fillAlphas(addon, "__fill"), "FillAlpha sets every part").toEqual([0.3, 0.3, 0.3, 0.3, 0.3, 0.3, 0.3]);
  addon.eval("ns.Theme.ShowFill(__fill, false)");
  expect(addon.eval("return __fillState(__fill)")[1], "ShowFill hides every part").toBe(0);
  addon.eval("ns.Theme.ShowFill(__fill, true)");
  expect(addon.eval("return __fillState(__fill)")[1], "and shows them again").toBe(7);
  corners(addon, false);
  expect(addon.eval("return __fillState(__fill)"), "square again: only the centre shows, back at the corners").toEqual([7, 1, 0, 0, 0, 0]);
  addon.eval("ns.Theme.FillAlpha(__fill, 1) ns.Theme.FadeRegions(__b)");
  expect(fillAlphas(addon, "__fill"), "fading the button's template art leaves its fills alone").toEqual([1, 1, 1, 1, 1, 1, 1]);
});

it("fills: a padded panel's fill reaches out with it; a frame never painted gets one plain texture that nothing re-places", () => {
  const addon = loggedIn('__p = ns.Theme.Panel(CreateFrame("Frame", nil, UIParent), { pad = 6 }) __p:SetSize(100, 40) __pf = ns.Theme.FillParts(__p, "ARTWORK", nil, "hover") __plain = ns.Theme.FillParts(CreateFrame("Frame", nil, UIParent), "ARTWORK", nil, "hover")');
  corners(addon, false);
  const out = px(addon, 6);
  expect(addon.eval("local p = __pf.bg.__points return { p.TOPLEFT.x, p.TOPLEFT.y, p.BOTTOMRIGHT.x, p.BOTTOMRIGHT.y }"), "square: out past the frame by the panel's padding, in whole pixels").toEqual([-out, out, out, -out]);
  corners(addon, true);
  const r = addon.eval("return 8 * ns.Theme.Pixel(__p)");
  expect(addon.eval("local p = __pf.bg.__points local c = __pf.roundFill.TOPLEFT.__points.TOPLEFT return { #__pf.textures, p.TOPLEFT.x, c.x, c.y }"), "rounded: the centre pulled in r from the padded edge, the discs at the padded corners").toEqual([7, r - out, -out, out]);
  expect(addon.eval("local p = __plain.bg.__points return { #__plain.textures, __plain.radius, p.TOPLEFT.x + 0, p.BOTTOMRIGHT.x + 0 }"), "an unpainted frame: the plain texture, still square").toEqual([1, 0, 0, 0]);
});

it("fills: a button's hover fill and press overlay follow its rounded corners, and ease or show every part (#257)", () => {
  // A push button: a control, rounded whatever the panels' corners setting.
  const addon = loggedIn(FAKE_FADES + FILL_ENV.replace('ns.Theme.Panel(CreateFrame("Button", "TEST_FillBtn", UIParent), { inset = true, size = "control" })', 'ns.Theme.Button(CreateFrame("Button", "TEST_FillBtn", UIParent))'));
  corners(addon, false);
  expect(addon.eval("local h = ns.Theme.HoverParts(__b) return { h[1] == h.fill.bg, ns.Theme.PressOverlay(__b):IsShown() }"), "the hover parts' first texture is the fill's centre; the press overlay hidden").toEqual([true, false]);
  const hover = addon.eval("local h = ns.Theme.HoverParts(__b) return { #h.fill.textures, h[1].__vertexColor, h[1]:GetAlpha() }");
  expect([hover[0], isTok(addon, hover[1], "controlHover"), hover[2]], "rounded with the panels square: the hover fill has seven parts in controlHover, still clear").toEqual([7, true, 0]);
  expect(fillAlphas(addon, "ns.Theme.HoverParts(__b).fill"), "every part clear").toEqual([0, 0, 0, 0, 0, 0, 0]);
  addon.eval("for _, t in ipairs(ns.Theme.HoverParts(__b).fill.textures) do __fakeFader(t) end __fakeFader(ns.Theme.HoverParts(__b)[2]) __b.__mouseOver = true __b:GetScript('OnEnter')(__b)");
  expect(addon.eval("local n = 0 for _, g in ipairs(__fades) do if g.playing and g.to == 1 then n = n + 1 end end return n"), "the mouse comes over: eight fades, one per part and one for the line").toBe(8);
  addon.eval("__finishFades() ns.Theme.Settings().reduceMotion = true __b:GetScript('OnLeave')(__b)");
  expect(fillAlphas(addon, "ns.Theme.HoverParts(__b).fill"), "leaving with Reduce motion clears every part at once").toEqual([0, 0, 0, 0, 0, 0, 0]);
  addon.eval("__b:GetScript('OnEnter')(__b)");
  expect([...fillAlphas(addon, "ns.Theme.HoverParts(__b).fill"), addon.eval("return ns.Theme.HoverParts(__b)[2]:GetAlpha()")], "and back on at once").toEqual([1, 1, 1, 1, 1, 1, 1, 1]);
  // The press fill's textures: the button's BACKGROUND textures on sublevel 3 (the overlay's layer, over the hover fill), with the centre first.
  addon.eval(`__pressFill = { textures = { ns.Theme.PressOverlay(__b) } }
    for _, t in ipairs({ __b:GetRegions() }) do local _, sub = t:GetDrawLayer() if t.__layer == "BACKGROUND" and sub == 3 and t ~= __pressFill.textures[1] then table.insert(__pressFill.textures, t) end end`);
  // The press fill's state: { the overlay shown, how many of its textures are shown, how many it has }.
  const press = () => addon.eval("local shown = 0 for _, t in ipairs(__pressFill.textures) do if t:IsShown() then shown = shown + 1 end end return { ns.Theme.PressOverlay(__b):IsShown(), shown, #__pressFill.textures }");
  expect(press(), "at rest: the press overlay and its six rounded parts are hidden").toEqual([false, 0, 7]);
  addon.eval("__b:GetScript('OnMouseDown')(__b)");
  expect(press(), "mouse down: every part shows").toEqual([true, 7, 7]);
  expect(fillColors(addon, "__pressFill").every((c) => isTok(addon, c, "shade") && c[3] === 0.3), "all in shade at 0.3").toBe(true);
  addon.eval("__b:GetScript('OnMouseUp')(__b)");
  expect(press(), "mouse up: every part hidden").toEqual([false, 0, 7]);
  addon.eval("ns.Theme.EaseHover(CreateFrame('Button'), true)");
});

it("T.Tint remembers its token: a new accent or variant re-tints every tinted region on T.Refresh, a region recoloured by hand since is left alone", () => {
  const addon = loggedIn(`__t = ns.Theme.Tint(UIParent:CreateTexture(), "accent") __h = ns.Theme.Tint(UIParent:CreateTexture(), "accent", 0.5)
    __text = ns.Theme.Tint(UIParent:CreateTexture(), "text2") __hand = ns.Theme.Tint(UIParent:CreateTexture(), "accent") __hand:SetVertexColor(1, 0, 0)
    __bare = { SetVertexColor = function(self, ...) self.c = { ... } end } ns.Theme.Tint(__bare, "accent")`);
  // A test texture's vertex colour, by its global name.
  const colorOf = (name) => addon.eval(`return ${name}.__vertexColor`);
  expect([isTok(addon, colorOf("__t"), "accent"), colorOf("__h")[3], isTok(addon, colorOf("__hand"), "accent")], "tinted brass; the hand-recoloured one is red").toEqual([true, 0.5, false]);
  addon.slash("accent arcane");
  expect([isTok(addon, colorOf("__t"), "accent"), isTok(addon, colorOf("__h"), "accent"), colorOf("__h")[3]], "arcane now, the alpha kept").toEqual([true, true, 0.5]);
  expect(colorOf("__hand"), "the hand-recoloured one stays red").toEqual([1, 0, 0, 1]);
  const before = tok(addon, "text2");
  addon.slash("variant contrast");
  expect([isTok(addon, colorOf("__text"), "text2"), tok(addon, "text2")[0] !== before[0]], "a variant switch reaches a text2 tint too").toEqual([true, true]);
  addon.eval("__t:SetVertexColor(0, 1, 0) ns.Theme.Refresh()");
  expect(colorOf("__t"), "a second hand recolour is left alone as well").toEqual([0, 1, 0, 1]);
  addon.slash("accent jade");
  expect([colorOf("__t"), colorOf("__hand"), addon.eval("return __bare.c[1] == ns.Theme.PRESETS.brass[1]")], "forgotten: neither follows the accent any more; a region that can't say its colour is forgotten at the first refresh").toEqual([[0, 1, 0, 1], [1, 0, 0, 1], true]);
});

it("T.Refresh never compares a hidden vertex colour: a region the client colours from hidden data (a debuff badge's dispel colour) is forgotten, not re-tinted or raised on", () => {
  // The client's hidden number keeps the type "number" (the harness's is a table), so the case marks one plain number hidden
  // through issecretvalue, which ns.IsSecret asks: it is the badge's red channel, a hair off the accent's, close enough that
  // a compare would call it unchanged and re-tint it.
  const addon = loggedIn(`local asked = issecretvalue issecretvalue = function(v) return v == __hidden or asked(v) end
    -- A region that reports the colour it was given, and one that reports it a hair off (the badge).
    local function region(drift) return { SetVertexColor = function(self, ...) self.c = { ... } end,
      GetVertexColor = function(self) return self.c[1] + drift, self.c[2], self.c[3], self.c[4] end } end
    __plain, __badge, __veiled = region(0), region(0.001), region(0)
    ns.Theme.Tint(__plain, "accent") ns.Theme.Tint(__badge, "accent") ns.Theme.Tint(__veiled, "accent")
    __hidden = __badge.c[1] + 0.001
    __veiled.GetVertexColor = function() return __wfgWorld.secret(0.5), 0, 0, 1 end`);
  expect(addon.eval("return { ns.IsSecret(__hidden), ns.IsSecret(__badge.c[1]) }"), "only that number reads as hidden").toEqual([true, false]);
  addon.slash("accent arcane");
  expect(addon.eval("return { __plain.c[1] == ns.Theme.PRESETS.arcane[1], __badge.c[1] == ns.Theme.PRESETS.brass[1], __veiled.c[1] == ns.Theme.PRESETS.brass[1] }"), "the plain region follows the accent; the hidden ones are forgotten and keep theirs, with no error").toEqual([true, true, true]);
});

it("the layout constants: T.SPACE, T.ALPHA, T.CREST, T.ROW, T.SCROLL and the control heights, with the three title roles", () => {
  const addon = loggedIn();
  expect(addon.eval("return { ns.Theme.SPACE, ns.Theme.ALPHA, ns.Theme.CREST, ns.Theme.ROW, ns.Theme.SCROLL, { ns.Theme.CONTROL_H, ns.Theme.BUTTON_H }, ns.Theme.HEADING_ROLES }")).toEqual([
    { tight: 4, gap: 8, col: 12, pad: 16, section: 24 },
    { opaque: 1, dialog: 0.98, overlay: 0.94, alert: 0.92, calm: 0.35, found: 0.18, unavailable: 0.4 },
    { title: 20, footer: 20, card: 44, watermark: 96, wash: 0.1 },
    { height: 28 },
    { track: 8, thumb: 4, gutter: 2, rest: 0.5, lit: 1, fill: "meterTrack", line: "softEdge" },
    [20, 26],
    { display: true, title: true, heading: true },
  ]);
});

it("the zone role: a bold 13 that keeps Fira Sans while the faction look gives titles and headings Cinzel", () => {
  const addon = loggedIn('UnitFactionGroup = function() return "Alliance" end GetLocale = function() return "enUS" end');
  addon.eval('ns.Theme.Settings().faction = "auto" ns.Theme.Refresh()');
  // A new string of a role: its font file and size.
  const look = (role) => addon.eval(`local fs = ns.Theme.Text(UIParent:CreateFontString(), "${role}") return { fs.__font[1]:match("[^\\\\]+$"), fs.__font[2] }`);
  expect(addon.eval("local r = ns.Theme.ROLES.zone return { r.size, r.bold }"), "13, bold").toEqual([13, true]);
  expect(look("title"), "a title takes the display font").toEqual(["Cinzel-SemiBold.ttf", 15]);
  expect(look("zone"), "the zone text keeps Fira Sans SemiBold at 13").toEqual(["FiraSansCondensed-SemiBold.ttf", 13]);
  expect(addon.eval('return ns.Theme.RoleSize("zone")'), "RoleSize knows it").toBe(13);
});

it("H68-b-3 a check box's press shade follows the box's rounded corners while the mouse is held", () => {
  const addon = loggedIn();
  // The box's corner in pixels, the shade's centre inset from the box's top left in pixels, and how many of the
  // shade's parts show at rest and while pressed.
  const out = addon.eval(`local T = ns.Theme
    local b = CreateFrame("CheckButton", nil, UIParent) b:SetSize(24, 24)
    T.CheckBox(b)
    local box, press = T.CheckParts(b).box, T.PressOverlay(b)
    local function shown() local n = 0 for _, r in ipairs({ box:GetRegions() }) do if r.__layer == "BACKGROUND" and r.__sublevel == 2 and r:IsShown() then n = n + 1 end end return n end
    local rest = shown()
    T.PressButton(b, true)
    return { T.CornerAt(box, "TOPLEFT") / T.Pixel(box), press.__points.TOPLEFT.x / T.Pixel(box), rest, shown() }`);
  expect(out, "a control's corner (6 px here), the centre pulled in by it, nothing at rest, the centre, two strips and four quarter discs pressed").toEqual([6, 6, 0, 7]);
});

it("H68-b-4 a tab's hover wash follows its rounded corners", () => {
  const addon = loggedIn();
  // The tab's corner in pixels, the wash's centre inset from the tab's left in pixels, and how many wash parts show.
  const out = addon.eval(`local T = ns.Theme
    local b = CreateFrame("Button", nil, UIParent) b:SetSize(80, 24)
    T.Tab(b)
    local centre, parts
    for _, r in ipairs({ b:GetRegions() }) do
      if r.__layer == "HIGHLIGHT" and r:IsShown() then parts = (parts or 0) + 1 centre = centre or (r.__points.TOPLEFT and r) end
    end
    return { T.CornerAt(b, "BOTTOMLEFT") / T.Pixel(b), centre.__points.TOPLEFT.x / T.Pixel(b), parts }`);
  expect(out, "a control's corner (6 px here), the wash's centre pulled in by it, a centre, two strips and four quarter discs").toEqual([6, 6, 7]);
});

it("H68-a-4 a game window's tab hung below it keeps the black outer edge; a tab inside a bar keeps the soft tint", () => {
  const addon = loggedIn();
  // Whether a tab's straight edge is in softEdge, and its alpha.
  const edge = (joined) => addon.eval(`local tab = CreateFrame("Button", nil, UIParent) tab:SetSize(80, 24) tab:SetText("Tab")
    ns.Theme.Tab(tab, { joined = ${joined} })
    for _, r in ipairs({ tab:GetRegions() }) do
      if r.__layer == "BORDER" and not tostring(r.__texture or ""):find("Corner") then return r.__vertexColor end
    end`);
  const joined = edge("true");
  const inside = edge("nil");
  expect([isTok(addon, joined, "softEdge"), joined[3]], "joined: the black edge, opaque").toEqual([false, 1]);
  expect(isTok(addon, inside, "softEdge"), "inside: the soft tint").toBe(true);
});

// A painted frame's left edge: where its top and bottom ends sit, in screen pixels, and its alpha.
const LEFT_EDGE = (name) => `local T, f = ns.Theme, ${name}
  local px = T.Pixel(f)
  for _, w in ipairs({ f:GetRegions() }) do
    local p = w.__points
    if w.__layer == "BORDER" and w.__sublevel == 0 and p and p.TOPLEFT and p.BOTTOMLEFT and not tostring(w.__texture or ""):find("Corner") then
      return { p.TOPLEFT.y / px, p.BOTTOMLEFT.y / px, w.__vertexColor[4] }
    end
  end`;

it("H68-a-R1 a soft-edged card with square corners draws each corner pixel once: its side edges stop one pixel short", () => {
  const addon = loggedIn(`ns.Theme.Settings().corners = "square"
    __card = ns.Theme.Panel(CreateFrame("Frame", nil, UIParent), { inset = true }) __card:SetSize(120, 60)
    __open = ns.Theme.Panel(CreateFrame("Frame", nil, UIParent), { inset = true, open = { top = true } }) __open:SetSize(120, 60)
    __window = ns.Theme.Panel(CreateFrame("Frame", nil, UIParent), { shadow = true }) __window:SetSize(120, 60)
    ns.Theme.Refresh()`);
  const [top, bottom, alpha] = addon.eval(LEFT_EDGE("__card"));
  expect([top, bottom, alpha < 1], "the soft tint stops a pixel in at both ends").toEqual([-1, 1, true]);
  expect(addon.eval(LEFT_EDGE("__open")).slice(0, 2), "an open top: the side edge still runs to the top corner").toEqual([0, 1]);
  expect(addon.eval(LEFT_EDGE("__window")), "an opaque black edge is left as it was").toEqual([0, 0, 1]);
  addon.slash("corners rounded");
  expect(addon.eval(LEFT_EDGE("__card")).slice(0, 2), "rounded: the edge stops at the card's arc (8 px here), as before").toEqual([-8, 8]);
});

// The shown CornerWedge pieces of a painted frame: each one's size in screen pixels, its layer and sublevel, and its
// corner point.
const WEDGES = (name) => `local T, f, out = ns.Theme, ${name}, {}
  for _, r in ipairs({ f:GetRegions() }) do
    if tostring(r.__texture or ""):find("CornerWedge$") and r:IsShown() then
      local point = next(r.__points)
      out[#out + 1] = { point, r:GetWidth() / T.Pixel(f), r.__layer, r.__sublevel }
    end
  end
  table.sort(out, function(a, b) return a[1] < b[1] end)
  return out`;

// The wedges as a list (an empty Lua table comes back as an object).
const listed = (addon, name) => Object.values(addon.eval(WEDGES(name)));

it("H72-CR-8 a ringed see-through border (no frame has one today: High contrast makes the soft tints opaque) trims its square ends by the ring's thickness", () => {
  const addon = loggedIn(`ns.Theme.Settings().corners = "square" ns.Theme.Settings().variant = "contrast"
    __ring = ns.Theme.Panel(CreateFrame("Frame", nil, UIParent), { accent = true, border = "shade" }) __ring:SetSize(120, 60)
    ns.Theme.Refresh()`);
  const [top, bottom, alpha] = addon.eval(LEFT_EDGE("__ring"));
  expect([top, bottom, alpha < 1], "High contrast's 2 px ring: the side edges stop 2 px in at both ends").toEqual([-2, 2, true]);
});

it("H68-a-3 a rounded window's shadow reaches into each corner outside its arc; a square one and a sliced ring need none", () => {
  const addon = loggedIn('__w = ns.Theme.Panel(CreateFrame("Frame", nil, UIParent), { shadow = true }) __w:SetSize(300, 200) __card = ns.Theme.Panel(CreateFrame("Frame", nil, UIParent)) ns.Theme.Refresh()');
  // One wedge as listed: its corner, a window's corner (12 px here), on the shadow's layer.
  const wedge = (point) => [point, 12, "BACKGROUND", -8];
  expect(listed(addon, "__w"), "four wedges the window's corner big, on the shadow's layer").toEqual(["BOTTOMLEFT", "BOTTOMRIGHT", "TOPLEFT", "TOPRIGHT"].map(wedge));
  expect(listed(addon, "__card"), "a card with no shadow has none").toEqual([]);
  addon.slash("corners square");
  expect(listed(addon, "__w"), "square corners: hidden").toEqual([]);
  const sliced = loggedIn('ns.Theme.Settings().sliceRings = true __w = ns.Theme.Panel(CreateFrame("Frame", nil, UIParent), { shadow = true }) __w:SetSize(300, 200) ns.Theme.Refresh()');
  expect(listed(sliced, "__w"), "a sliced ring covers the whole frame: none").toEqual([]);
});

// A focus ring set's top edge's left end and its shown corner arcs ({ point, art, size in pixels }), in screen pixels.
const FOCUS = (name, key) => `local T, f = ns.Theme, ${name}
  local parts, px, arcs = T.FocusParts(f), T.Pixel(f), {}
  for point, t in pairs(parts.arcs.${key}) do
    if t:IsShown() then arcs[#arcs + 1] = { point, tostring(t.__texture):match("[^\\\\]+$"), t:GetWidth() / px } end
  end
  table.sort(arcs, function(a, b) return a[1] < b[1] end)
  return { math.floor(parts.${key}.top.__points.TOPLEFT.x / px + 0.5), arcs }`;

it("H68-a-2 a focus ring round a rounded button follows its arcs; round a square frame it stays square", () => {
  const addon = loggedIn('__b = ns.DialogButton(UIParent, "Go") __sq = CreateFrame("Button", nil, UIParent) __sq:SetSize(100, 20) ns.Theme.FocusRing(__b, true) ns.Theme.FocusRing(__sq, true)');
  const [ringX, ringArcs] = addon.eval(FOCUS("__b", "ring"));
  const [gapX, gapArcs] = addon.eval(FOCUS("__b", "gap"));
  // Four arcs of one bake and size in pixels, as listed.
  const arcs = (art, size) => ["BOTTOMLEFT", "BOTTOMRIGHT", "TOPLEFT", "TOPRIGHT"].map((p) => [p, art, size]);
  const [ring2X, ring2Arcs] = addon.eval(FOCUS("__b", "ring2"));
  expect([ringX, Object.values(ringArcs)], "the ring's first pixel: 2 px out, its top edge from its arcs' tangent point 6 px in (radius 8 from 2 out round the button's 6), four arcs of radius 8").toEqual([6, arcs("CornerLine8", 8)]);
  expect([ring2X, Object.values(ring2Arcs)], "its second (1.5 units is 2 px here): 3 px out, four arcs of radius 9 on the 10 px bake").toEqual([6, arcs("CornerLine10", 9)]);
  expect([gapX, Object.values(gapArcs)], "the gap: 1 px out, its top edge from the same tangent point, four arcs of radius 7").toEqual([6, arcs("CornerLine8", 7)]);
  const [sqX, sqArcs] = addon.eval(FOCUS("__sq", "ring"));
  expect([sqX, Object.values(sqArcs)], "a frame never painted: the square ring into its corners").toEqual([-2, []]);
  addon.eval("ns.Theme.FocusRing(__b, false)");
  expect(Object.values(addon.eval(FOCUS("__b", "ring"))[1]), "hidden: no arc shows").toEqual([]);
});

it("H68-a-5 a selected row is a rounded pill 4 in from its sides, its rail stopping 4 short of the top and bottom", () => {
  const addon = loggedIn('__row = CreateFrame("Button", nil, UIParent) __row:SetSize(180, 28) ns.Theme.Row(__row)');
  // The row's shown pill parts (CornerFill discs and strips on ARTWORK -1), the left strip's x, a disc's size in
  // pixels, the centre's left x in pixels past the pad, and the rail's x, top and bottom offsets.
  const state = () => addon.eval(`local T, s = ns.Theme, ns.Theme.RowParts(__row)
    local px, shown = T.Pixel(__row), 0
    for _, r in ipairs({ __row:GetRegions() }) do if r.__layer == "ARTWORK" and r.__sublevel == -1 and r:IsShown() then shown = shown + 1 end end
    local rp = s.rail.__points
    return { shown, s.pillLEFT and s.pillLEFT.__points.TOPLEFT.x or false, s.pillTOPLEFT and s.pillTOPLEFT:GetWidth() / px or false,
      math.floor((s.fill.__points.TOPLEFT.x - T.SELECT.pad) / px + 0.5), rp.TOPLEFT.x, rp.TOPLEFT.y, rp.BOTTOMLEFT.y }`);
  const before = state();
  expect(before.slice(0, 3), "never selected: no pill made, nothing shown").toEqual([0, false, false]);
  addon.eval("ns.Theme.SelectRow(__row, true)");
  expect(state(), "selected: the centre, two strips and four discs a control's corner big (6 px here), 4 in; the rail 4 in, 4 (T.SPACE.tight) short of top and bottom").toEqual([7, 4, 6, 6, 4, -4, 4]);
  addon.eval('ns.Theme.SelectRow(__row, false) __row.art = __row:CreateTexture() ns.Theme.Row(__row, { fade = true }) ns.Theme.SelectRow(__row, true)');
  expect(addon.eval("local s = ns.Theme.RowParts(__row) return { __row.art:GetAlpha(), s.pillTOPLEFT:GetAlpha(), s.fill:GetAlpha() }"), "a fade of the row's art keeps the pill").toEqual([0, 1, 1]);
});
