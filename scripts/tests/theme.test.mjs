// theme: Vanguard's real Lua in the TEST-ONLY headless client (scripts/lib/lua-harness.mjs).

import { expect, it } from "vitest";
import { FOREVER_CLIENT, RETAIL_CLIENT, createAddon } from "../lib/lua-harness.mjs";
import { SURFACE_MAX_ALPHA } from "../lib/media-surfaces.mjs";
import { CLICK_LUA, SQUARE_SAVED, squareCorners, expectErrors, MICRO_ENV, PLATE_ENV, TIDY_ENV, UI_ENV, WINDOWS_ENV, borderOf, button, chatHas, isTok, loggedIn, px, setCombat, tok, UNITS_ENV } from "./helpers.mjs";

it("theme", () => {
  const addon = loggedIn();
  squareCorners(addon);
  const colors = addon.eval(`
    local f = ns.Theme.Panel(CreateFrame("Frame", "TestPanel", UIParent), { accent = true })
    ns.Theme.Panel(f, { accent = true })
    local out = {}
    for _, w in ipairs(__wfgStub.frames) do
      if w.__parent == f and w.__kind == "Texture" then out[#out + 1] = w.__vertexColor end
    end
    return out`);
  expect(colors.length === 6, `a panel is one background, four edges and a sheen, painted once (got ${colors.length})`).toBeTruthy();
  expect(colors.some((c) => isTok(addon, c, "accent")), "an accent panel's border uses the accent").toBeTruthy();
  addon.slash("accent ff8000");
  const edge = addon.eval(`
    for _, w in ipairs(__wfgStub.frames) do
      if w.__parent == TestPanel and w.__layer == "BORDER" then return w.__vertexColor end
    end`);
  expect(edge[0] === 1 && Math.abs(edge[1] - 128 / 255) < 1e-9 && edge[2] === 0, "/vg accent repaints painted frames live").toBeTruthy();
  addon.slash("accent nope");
  expect(chatHas(addon, /Usage: \/vg accent/), "a bad accent shows usage").toBeTruthy();
  addon.slash("theme reset");
  expect(addon.eval("return select(1, ns.Theme.Accent()) == ns.Theme.PRESETS.brass[1]") === true, "/vg theme reset restores the default accent (brass)").toBeTruthy();
});

it("T.Upper writes the German sharp s as SS, since no font Vanguard ships has the capital sharp s", () => {
  const addon = loggedIn();
  expect(addon.eval(`return ns.Theme.Upper("Gr\u{f6}\u{df}e")`)).toBe("GR\u00d6SSE");
  expect(addon.eval(`return ns.Theme.Upper("Fenstergr\u{f6}\u{df}en")`)).toBe("FENSTERGR\u00d6SSEN");
});

it("widgets", () => {
  const addon = loggedIn();
  const out = addon.eval(`
    local before = ns.Theme.PaintedCount()
    local b = ns.Theme.Button(CreateFrame("Button", nil, UIParent, "UIPanelButtonTemplate"))
    local e = ns.Theme.EditBox(CreateFrame("EditBox", nil, UIParent))
    local c = ns.Theme.CloseButton(CreateFrame("Button", nil, UIParent, "UIPanelCloseButton"))
    local glyph
    for _, w in ipairs(__wfgStub.frames) do
      if w.__parent == c and w.__kind == "Texture" and w.__layer == "OVERLAY" and (w.__texture or ""):find("CloseMark") then glyph = w.__texture end
    end
    return { painted = ns.Theme.PaintedCount() - before, glyph = glyph }`);
  expect(out.painted === 3, "button, edit box and close button are painted").toBeTruthy();
  expect(/Media\\Icons\\CloseMark$/.test(out.glyph || ""), "the close button draws the theme's cross").toBeTruthy();
});

// A window control's regions by layer: its tile's fill (BACKGROUND), line (BORDER) and glyph (OVERLAY).
const CONTROL_PARTS = `local function parts(b)
  local p = {}
  for _, r in ipairs({ b:GetRegions() }) do p[r.__layer] = r end
  return p.BACKGROUND, p.BORDER, p.OVERLAY
end`;

it("window controls at rest: sized when the caller gave no size, a plain glyph in text2 with no tile behind it", () => {
  const addon = loggedIn();
  const out = addon.eval(`${CONTROL_PARTS}
    local c = ns.Theme.CloseButton(CreateFrame("Button", nil, UIParent))
    local m = CreateFrame("Button", nil, UIParent)
    m:SetSize(30, 30) ns.Theme.WindowControl(m, "Maximize")
    local tile, line, glyph = parts(c)
    return { c:GetWidth(), tile:IsShown(), line:IsShown(), glyph.__vertexColor, tile:GetWidth(), (glyph.__texture or ""):match("(%a+)$"), (tile.__texture or ""):match("(%a+)$"), m:GetWidth() }`);
  expect([out[0], out[1], out[2], isTok(addon, out[3], "text2"), out[4], out[5], out[6], out[7]],
    "an unsized close button takes the 20-unit tile's size in whole, even screen pixels (a sized one keeps its own); at rest its rounded tile is hidden under a plain cross in text2").toEqual([px(addon, 20, true), false, false, true, px(addon, 20, true), "CloseMark", "ControlTile", 30]);
});

it("window controls on a game button whose width the client hides: it keeps the size the game gave it and still gets its glyph, with no error", () => {
  const addon = loggedIn();
  addon.world.secretGeometry("strict");
  // Made from outside the addon, so the harness owns them to the game: the dock's 16 x 16 overflow arrow, and one with no size yet.
  addon.eval('__arrow = CreateFrame("Button", nil, UIParent) __arrow:SetSize(16, 16) __bare = CreateFrame("Button", nil, UIParent)');
  expect(addon.eval("return ns.IsSecret(__arrow:GetWidth())"), "the game button's width is hidden").toBe(true);
  expect(addon.eval('return { pcall(ns.Theme.WindowControl, __arrow, "Down") }')[0], "skinned with no error").toBe(true);
  addon.eval('ns.Theme.WindowControl(__bare, "Down")');
  addon.world.secretGeometry(null);
  const out = addon.eval("return { __arrow:GetWidth(), __bare:GetWidth(), ns.Theme.ControlGlyph(__arrow) ~= nil, ns.Theme.ControlGlyph(__bare) ~= nil }");
  expect(out, "the arrow keeps its 16 (the game reads it for the dock's scroll room), the unsized one is left as it was; both drawn").toEqual([16, 0, true, true]);
});

it("window controls under the mouse: a grey rounded tile with a borderHi line; close's cross turns vermilion, the others' glyph text", () => {
  const addon = loggedIn();
  const out = addon.eval(`${CONTROL_PARTS}
    local c = ns.Theme.CloseButton(CreateFrame("Button", nil, UIParent))
    local m = ns.Theme.WindowControl(CreateFrame("Button", nil, UIParent), "Maximize")
    c.__scripts.OnEnter(c) m.__scripts.OnEnter(m)
    local tile, line, glyph = parts(c)
    local _, _, mGlyph = parts(m)
    return { tile:IsShown(), tile.__vertexColor, line.__vertexColor, glyph.__vertexColor, mGlyph.__vertexColor }`);
  expect([out[0], isTok(addon, out[1], "raisedHover"), isTok(addon, out[2], "borderHi"), isTok(addon, out[3], "bad"), isTok(addon, out[4], "text")],
    "lit: the tile shows in raisedHover with its borderHi line, close's mark is the state vermilion and its tile stays grey; maximize's glyph is text").toEqual([true, true, true, true, true]);
});

it("window controls pressed: an inset tile with a divider line, the glyph one pixel down; hiding puts it back to rest", () => {
  const addon = loggedIn();
  const out = addon.eval(`${CONTROL_PARTS}
    local c = ns.Theme.CloseButton(CreateFrame("Button", nil, UIParent))
    local tile, line, glyph = parts(c)
    c.__scripts.OnEnter(c) c.__scripts.OnMouseDown(c)
    local held = { tile.__vertexColor, line.__vertexColor, glyph.__points.CENTER.y, ns.Theme.Pixel(c) }
    c.__scripts.OnMouseUp(c)
    local up = glyph.__points.CENTER.y
    c.__scripts.OnMouseDown(c) c.__scripts.OnHide(c)
    return { held = held, up = up, after = { tile:IsShown(), glyph.__points.CENTER.y, glyph.__vertexColor } }`);
  expect([isTok(addon, out.held[0], "inset"), isTok(addon, out.held[1], "divider"), out.held[2], out.up], "held: inset with a divider line, the cross a pixel lower, back up on release").toEqual([true, true, -out.held[3], 0]);
  expect([out.after[0], out.after[1], isTok(addon, out.after[2], "text2")], "hidden while held (no OnLeave or OnMouseUp comes): back to rest").toEqual([false, 0, true]);
});

it("control plates: the tile and its states behind a button's own icon, with no glyph of their own", () => {
  const addon = loggedIn();
  const out = addon.eval(`${CONTROL_PARTS}
    local b = CreateFrame("Button", nil, UIParent)
    b:SetSize(20, 20)
    ns.Theme.ControlPlate(ns.Theme.ControlPlate(b))
    local tile, line, glyph = parts(b)
    local rest = tile:IsShown()
    b.__scripts.OnEnter(b)
    return { rest, tile:IsShown(), tile.__vertexColor, glyph == nil, ns.Theme.ControlGlyph(b) == nil }`);
  expect([out[0], out[1], isTok(addon, out[2], "raisedHover"), out[3], out[4]], "hidden at rest, the grey tile under the mouse; no glyph, and ControlGlyph says so; safe to run twice").toEqual([false, true, true, true, true]);
});

it("panels with padding: the fill, border and shadow reach out past the frame, the frame itself stays put", () => {
  const addon = loggedIn();
  squareCorners(addon);
  const out = addon.eval(`
    local f = ns.Theme.Panel(CreateFrame("Frame", nil, UIParent), { pad = 6, shadow = true })
    local bg, top
    for _, r in ipairs({ f:GetRegions() }) do
      if r.__layer == "BACKGROUND" and r.__texture == ns.Theme.WHITE then bg = r end
      if r.__layer == "BORDER" and r.__points.TOPLEFT and r.__points.TOPRIGHT and not top then top = r end
    end
    local p = bg.__points
    return { p.TOPLEFT.x, p.TOPLEFT.y, p.BOTTOMRIGHT.x, p.BOTTOMRIGHT.y, top.__points.TOPLEFT.y, ns.Theme.Padding(f), ns.Theme.Padding(UIParent) }`);
  const six = px(addon, 6);
  expect(out, "6 units out on every side, in whole screen pixels; Padding says how far (0 for a frame never painted)").toEqual([-six, six, six, -six, six, 6, 0]);
});

// A TEST-ONLY PixelUtil for a screen `height` pixels tall, as Blizzard writes it:
// the factor is 768 / height and GetNearestPixelSize rounds to whole pixels.
function pixelUtilLua(height) {
  return `PixelUtil = {
    GetPixelToUIUnitFactor = function() __pu = true return 768 / ${height} end,
    GetNearestPixelSize = function(size, s, min)
      local f = 768 / ${height}
      local n = math.floor(size * s / f + 0.5)
      if min and n < min then n = min end
      return n * f / s
    end }`;
}

// The top border of a fresh panel at a UI scale on a screen `height` pixels tall
// (optionally with a TEST-ONLY PixelUtil): { h, pixelUtil }.
function borderAt(scale, height, pixelUtil = false) {
  const pu = pixelUtil ? pixelUtilLua(height) : "";
  const addon = loggedIn(`GetPhysicalScreenSize = function() return 1920, ${height} end ${pu}`);
  return addon.eval(`UIParent:SetScale(${scale})
    local f = ns.Theme.Panel(CreateFrame("Frame", nil, UIParent))
    for _, w in ipairs(__wfgStub.frames) do
      if w.__parent == f and w.__layer == "BORDER" and w.__height then return { h = w.__height, pixelUtil = __pu == true } end
    end`);
}

it("theme tokens and pixel-perfect borders", () => {
  for (const scale of [0.64, 0.71, 1]) {
    const px = borderAt(scale, 1080).h * scale * 1080 / 768;
    expect(Math.abs(px - 1) < 1e-9, `at UI scale ${scale} a border is one screen pixel (got ${px})`).toBeTruthy();
  }
  expect(borderAt(0.71, 1440, true).pixelUtil === true, "the client's PixelUtil sizes borders where it exists").toBeTruthy();
  const addon = loggedIn(CLICK_LUA + "GetPhysicalScreenSize = function() return 2560, 1440 end");
  expect(addon.eval('return (pcall(ns.Theme.RGB, "TEST-ONLY-nope"))') === false, "an unknown color name is an error, not a silent default").toBeTruthy();
  expect(addon.eval("local fs = UIParent:CreateFontString() ns.Theme.Color(fs, 1, 0, 0) return fs.__textColor[1]") === 1, "Color still takes r, g, b (skin API)").toBeTruthy();
  expect(isTok(addon, addon.eval("local t = UIParent:CreateTexture() ns.Theme.Tint(t, 'magic') return t.__vertexColor"), "magic"), "Tint colors a texture by name").toBeTruthy();
  expect(addon.eval('return ns.Theme.Hex("white")') === "ffffffff", "Hex gives the escape-code form").toBeTruthy();
  addon.eval('ns.Chat("TEST-ONLY line")');
  const last = addon.chat().at(-1);
  expect(last.startsWith("|c" + addon.eval('return ns.Theme.Hex("accentText")') + "Vanguard:|r"), `chat lines start with Vanguard: in the accent's text colour (got ${last})`).toBeTruthy();
  addon.eval('ns.Options.Show("general")');
  setCombat(addon, true);
  addon.eval('__click("Pixel-perfect scale")');
  expect(addon.eval("return UIParent:GetScale()") === 1, "the pixel-perfect scale waits for combat to end").toBeTruthy();
  setCombat(addon, false);
  expect(Math.abs(addon.eval("return UIParent:GetScale()") - 768 / 1440) < 1e-9, "then UIParent gets 768 / screen height").toBeTruthy();
  addon.eval('__click("Pixel-perfect scale")');
  expect(addon.eval("return Vanguard_Options.reload:IsShown()") === true, "turning it off offers a reload (the client's scale comes back)").toBeTruthy();
});

it("one-pixel borders at every resolution and UI scale", () => {
  // One addon; each case swaps the globals Theme reads (it looks them up on every call).
  const addon = loggedIn("");
  // T.Pixel(UIParent) in screen pixels for a screen `h` tall, a UI scale, and a PixelUtil source (Lua text or "nil").
  const pixels = (h, scale, util) => addon.eval(`GetPhysicalScreenSize = function() return 1920, ${h} end
    ${util === "nil" ? "PixelUtil = nil" : util}
    UIParent:SetScale(${scale}) return ns.Theme.Pixel(UIParent) * UIParent:GetEffectiveScale() * ${h} / 768`);
  for (const h of [1080, 1440, 2160]) {
    for (const scale of [1, 768 / h]) {
      expect(pixels(h, scale, "nil"), `${h}p, UI scale ${scale}, no PixelUtil`).toBeCloseTo(1, 9);
      expect(pixels(h, scale, pixelUtilLua(h)), `${h}p, UI scale ${scale}, PixelUtil`).toBeCloseTo(1, 9);
    }
  }
  // The client's rounding gives whole pixels (2 at 1440p, 3 at 2160p); a border must not.
  for (const [h, rounded] of [[1440, 2], [2160, 3]]) {
    pixels(h, 1, pixelUtilLua(h));
    expect(addon.eval(`return PixelUtil.GetNearestPixelSize(1, 1, 1) * ${h} / 768`), `GetNearestPixelSize at ${h}p`).toBeCloseTo(rounded, 9);
    expect(borderAt(1, h, true).h * h / 768, `a panel border at ${h}p`).toBeCloseTo(1, 9);
  }
  pixels(1440, 1, pixelUtilLua(1440));
  expect(addon.eval('UIParent:SetScale(0.71) local f = CreateFrame("Frame", nil, UIParent) f:SetScale(0.5) return ns.Theme.Pixel(f) * f:GetEffectiveScale() * 1440 / 768'), "a frame at its own scale").toBeCloseTo(1, 9);
  expect(pixels(1440, 1, "PixelUtil = { GetNearestPixelSize = function() return 999 end }"), "a PixelUtil without the factor falls back to the screen height").toBeCloseTo(1, 9);
  expect(pixels(1080, 1, "PixelUtil = { GetPixelToUIUnitFactor = function() return nil end }"), "a factor that is not a number falls back too").toBeCloseTo(1, 9);
  expect(pixels(1440, 1, "PixelUtil = { GetPixelToUIUnitFactor = function() return 0 end }"), "a factor of zero falls back too").toBeCloseTo(1, 9);
  expect(pixels(1440, 1, "PixelUtil = { GetPixelToUIUnitFactor = function() return -1 end }"), "a negative factor falls back too").toBeCloseTo(1, 9);
});

it("bundled font and logo", () => {
  const FIRA = "Interface\\AddOns\\Vanguard\\Media\\Fonts\\FiraSansCondensed-";
  const addon = loggedIn(CLICK_LUA);
  expect(addon.eval("return (ns.Theme.Font())") === FIRA + "Medium.ttf", "the bundled Fira Sans Condensed is the default font").toBeTruthy();
  expect(addon.eval("return (ns.Theme.Font(true))") === FIRA + "SemiBold.ttf", "bold asks for its SemiBold weight").toBeTruthy();
  addon.eval('ns.Options.Show("general")');
  expect(addon.eval('return __click("Font")') && addon.eval("return (ns.Theme.Font())") === "Fonts\\FRIZQT__.TTF", "the Font option switches to the game's font").toBeTruthy();
  expect([addon.eval("return Vanguard_Options.version:GetFont()"), addon.eval("return Vanguard_Options.reload:IsShown()")], "a font change re-fonts the text already on screen, with no reload").toEqual(["Fonts\\FRIZQT__.TTF", false]);
  const korean = loggedIn('GetLocale = function() return "koKR" end');
  expect(korean.eval("return (ns.Theme.Font())") === "Fonts\\FRIZQT__.TTF", "Korean and Chinese clients keep the game's font (Fira has no Hangul or Han)").toBeTruthy();
  const logo = addon.eval(`local l = Vanguard_Options.logo
    local out = {}
    for _, w in ipairs(__wfgStub.frames) do if w.__parent == l then out[#out + 1] = w.__texture end end
    return out`);
  expect(logo.length === 1 && /Media\\Art\\banner-crest$/.test(logo[0]), "the options header shows the crest from the 256 px painting the addons-list icon was made from").toBeTruthy();
  expect(addon.eval(`local f = ns.Theme.Logo(UIParent, 28) return f.art.__texture`), "any other crest (T.Logo) keeps the 64 px icon").toMatch(/Media\\Textures\\Icon$/);
});

it("text roles, sheen and shadows", () => {
  const addon = loggedIn(CLICK_LUA);
  squareCorners(addon);
  // A fresh font string styled for a role: its font, shadow offset and color.
  const fs = (role, color) => addon.eval(`local fs = ns.Theme.Text(UIParent:CreateFontString(), "${role}"${color ? `, "${color}"` : ""})
    return { font = { fs:GetFont() }, shadow = fs.__shadowOffset, color = fs.__textColor }`);
  const title = fs("title");
  expect(/SemiBold\.ttf$/.test(title.font[0]) && title.font[1] === 15, "the title role is SemiBold 15").toBeTruthy();
  expect(/Medium\.ttf$/.test(fs("label").font[0]) && fs("label").font[1] === 12, "the label role is Medium 12").toBeTruthy();
  expect(isTok(addon, fs("label").color, "text") && isTok(addon, fs("small", "muted").color, "muted"), "roles color text by name (text by default)").toBeTruthy();
  const world = fs("world");
  expect(world.font[2] === "OUTLINE" && world.shadow?.[0] === 0, "world text is outlined without a shadow").toBeTruthy();
  expect(fs("label").shadow?.[0] === 1 && fs("label").shadow?.[1] === -1, "other text gets a one-pixel shadow").toBeTruthy();
  expect(addon.eval('return (pcall(ns.Theme.Text, UIParent:CreateFontString(), "TEST-ONLY-nope"))') === false, "an unknown role is an error").toBeTruthy();
  addon.eval('__old = ns.Theme.Text(UIParent:CreateFontString(), "label", "muted") ns.Options.Show("general")');
  addon.eval('__click("Text size")');
  expect(fs("label").font[1] === 13 && addon.eval("return Vanguard_Options.reload:IsShown()") === false, "Text size scales every role (110%: 12 -> 13) at once, no reload").toBeTruthy();
  expect(addon.eval("return { select(2, __old:GetFont()), __old.__textColor == nil }"), "text already on screen is re-sized too, its color kept").toEqual([13, false]);
  const parts = addon.eval(`local f = ns.Theme.Panel(CreateFrame("Frame", nil, UIParent), { shadow = true })
    local out = { shadow = 0, sheen = 0 }
    for _, w in ipairs(__wfgStub.frames) do
      if w.__parent == f and w.__texture and w.__texture:find("Shadow") then out.shadow = out.shadow + 1 out.tc = out.tc or w.__texCoord
        for _, p in pairs(w.__points) do if p.y ~= 0 or p.x ~= 0 then out.shifted = true end end
        out.snapped = (out.snapped or true) and w.__snapToPixelGrid == false end
      if w.__parent == f and w.__layer == "BORDER" and w.__points.TOPLEFT and w.__points.TOPLEFT.y ~= 0 then out.sheen = out.sheen + 1 out.sheenColor = w.__vertexColor end
    end
    return out`);
  expect(parts.shadow === 8 && parts.tc?.length === 4, "a shadowed panel gets eight shadow pieces cut from Media/Textures/Shadow").toBeTruthy();
  expect([parts.shifted ?? false, parts.snapped], "the shadow sits flush around the panel (no drop, so no gap under it), pixel-snapped").toEqual([false, true]);
  expect(parts.sheen === 1 && isTok(addon, parts.sheenColor, "sheen"), "and a sheen one pixel inside its top edge").toBeTruthy();
  expect(addon.eval("local n = 0 for _, w in ipairs(__wfgStub.frames) do if w.__parent == Vanguard_Options and w.__texture and w.__texture:find('Shadow') then n = n + 1 end end return n") === 8, "the options window casts a shadow").toBeTruthy();
});

it("fading a frame's art: template textures go, Vanguard's own parts and kept ones stay, call after call", () => {
  const addon = loggedIn();
  const out = addon.eval(`local T = ns.Theme
    local a = CreateFrame("Frame", nil, UIParent)
    local art1, art2, keep, label = a:CreateTexture(), a:CreateTexture(), a:CreateTexture(), a:CreateFontString()
    T.Panel(a)
    T.FadeRegions(a, { [keep] = true })
    local faded = 0 for _, r in ipairs({ a:GetRegions() }) do if r:GetAlpha() == 0 then faded = faded + 1 end end
    art1:SetAlpha(1)
    local b = CreateFrame("Frame", nil, UIParent)
    local other = b:CreateTexture()
    T.FadeRegions(b)
    T.FadeRegions(CreateFrame("Frame", nil, UIParent))
    return { faded, art2:GetAlpha(), keep:GetAlpha(), label:GetAlpha(), other:GetAlpha(), art1:GetAlpha() }`);
  expect(out, "only the two template textures fade; a later call on another frame touches only that frame's").toEqual([2, 0, 1, 1, 0, 1]);
});

it("fading a shadowed panel's frame keeps its panel texture lit (H45-4-1)", () => {
  const addon = loggedIn();
  const out = addon.eval(`local T = ns.Theme
    T.Settings().panelTexture = "grain" T.Refresh()
    local f = CreateFrame("Frame", nil, UIParent)
    T.Panel(f, { shadow = true })
    local path = T.PANEL_TEXTURES.grain.path
    local function surfaceAlpha()
      for _, r in ipairs({ f:GetRegions() }) do if r.GetTexture and r:GetTexture() == path then return r:GetAlpha() end end
    end
    local before = surfaceAlpha()
    T.FadeRegions(f)
    return { before, surfaceAlpha() }`);
  expect(out[0], "the texture was drawn").toBeGreaterThan(0);
  expect(out[1], "T.FadeRegions leaves it as painted").toBe(out[0]);
});

// TEST-ONLY: opens the options row's dropdown with this caption (its tab shown), and reads what its menu shows.
const DROPDOWN_LUA = `
  function __dropdown(caption)
    for _, w in ipairs(__wfgStub.frames) do
      if w.dropdown and w.label:GetText() == caption and ns.Options.RevealRow(w) then w.dropdown:GetScript("OnClick")(w.dropdown) return w end
    end
  end
  function __menuTexts()
    local out = {}
    for _, b in ipairs(Vanguard_Menu.items) do if b:IsShown() then out[#out + 1] = b.text:GetText() end end
    return out
  end
  function __pick(text)
    for _, b in ipairs(Vanguard_Menu.items) do if b:IsShown() and b.text:GetText() == text then b:GetScript("OnClick")(b) return true end end
  end
`;
// TEST-ONLY media another addon shares through LibSharedMedia-3.0.
const SHARED_LUA = `local lsm = LibStub("LibSharedMedia-3.0")
  lsm:Register("font", "TEST-ONLY Font", [[Interface\\AddOns\\TestOnly\\Font.ttf]])
  lsm:Register("statusbar", "TEST-ONLY Bar", [[Interface\\AddOns\\TestOnly\\Bar]])`;

it("a font path the client can't load falls back to Fira, so text still sets (N7-1)", () => {
  const FIRA = "Interface\\AddOns\\Vanguard\\Media\\Fonts\\FiraSansCondensed-";
  const addon = loggedIn(CLICK_LUA + SHARED_LUA + `__wfgStub.missingFonts[ [[Interface\\AddOns\\Gone\\f.ttf]] ] = true __wfgStub.missingFonts[ [[Interface\\AddOns\\TestOnly\\Font.ttf]] ] = true
    LibStub("LibSharedMedia-3.0"):Register("font", "TEST-ONLY Pathless", [[Interface\\AddOns\\Gone\\f.ttf]])`);
  // The two weights the theme gives for a chosen font name.
  const font = (name) => addon.eval(`ns.Theme.Settings().font = [[${name}]] return { (ns.Theme.Font()), (ns.Theme.Font(true)) }`);
  expect(font("Interface\\AddOns\\Gone\\f.ttf"), "a missing path: Fira, both weights").toEqual([FIRA + "Medium.ttf", FIRA + "SemiBold.ttf"]);
  expect(font("TEST-ONLY Pathless")[0], "a font another addon shares at a missing file: Fira").toBe(FIRA + "Medium.ttf");
  expect(font("TEST-ONLY Font")[0], "a shared font whose file is missing: Fira").toBe(FIRA + "Medium.ttf");
  expect(font("Fonts\\Here.ttf")[0], "a path the client loads is kept").toBe("Fonts\\Here.ttf");
  expect(addon.eval("return pcall(function() local fs = UIParent:CreateFontString(nil, 'OVERLAY') fs:SetFont((ns.Theme.Font()), 12, '') ns.Theme.Settings().font = [[Interface\\AddOns\\Gone\\f.ttf]] fs:SetFont((ns.Theme.Font()), 12, '') fs:SetText('x') end)"), "text sets on a string given the fallback").toBe(true);
});

it("shared media: the bundled LibSharedMedia-3.0 carries Vanguard's font and bars, and the pickers offer what other addons share", () => {
  const FIRA = "Interface\\AddOns\\Vanguard\\Media\\Fonts\\FiraSansCondensed-";
  const addon = loggedIn(CLICK_LUA + DROPDOWN_LUA + SHARED_LUA);
  expect(addon.eval(`local lsm = LibStub("LibSharedMedia-3.0")
    return { LibStub.minors["LibSharedMedia-3.0"], LibStub.minors["CallbackHandler-1.0"], lsm:Fetch("font", "Vanguard Fira Sans"), lsm:Fetch("font", "Vanguard Fira Sans SemiBold"),
      lsm:Fetch("statusbar", "Vanguard"), lsm:Fetch("statusbar", "Vanguard Soft"), lsm:Fetch("statusbar", "Vanguard Flat") }`), "the libraries load, and Vanguard shares its font's two weights and its three bar textures")
    .toEqual([8020003, 8, FIRA + "Medium.ttf", FIRA + "SemiBold.ttf", "Interface\\AddOns\\Vanguard\\Media\\Textures\\Bar", "Interface\\AddOns\\Vanguard\\Media\\Textures\\BarSoft", "Interface\\Buttons\\WHITE8X8"]);
  addon.eval('ns.Options.Show("general") __dropdown("Font")');
  const fonts = addon.eval("return __menuTexts()");
  expect(fonts, "the Font picker: Vanguard's own two fonts only (other addons' fonts are not listed)").toEqual(["Fira Sans Condensed", "the game's font"]);
  addon.eval('ns.Theme.Settings().font = "TEST-ONLY Font" ns.Theme.Refresh()');
  expect(addon.eval("return { (ns.Theme.Font()), (ns.Theme.Font(true)), (Vanguard_Options.version:GetFont()) }"), "a font another addon shares, once in use, is used for all text at once")
    .toEqual(["Interface\\AddOns\\TestOnly\\Font.ttf", "Interface\\AddOns\\TestOnly\\Font.ttf", "Interface\\AddOns\\TestOnly\\Font.ttf"]);
  addon.eval('__dropdown("Bar texture")');
  const bars = addon.eval("return __menuTexts()");
  expect([bars.slice(0, 3), bars.includes("TEST-ONLY Bar"), bars.includes("Blizzard"), bars.slice(3).some((b) => /^Vanguard/.test(b))], "the Bar texture picker: Vanguard, Soft, Flat, then every shared bar texture but Vanguard's own")
    .toEqual([["Vanguard", "Soft", "Flat"], true, true, false]);
  addon.eval('__pick("TEST-ONLY Bar")');
  expect(addon.eval("return { ns.Theme.BarTexture(), Vanguard_Options.reload:IsShown() }"), "picking a shared bar texture uses it (on reload, as the built-ins)").toEqual(["Interface\\AddOns\\TestOnly\\Bar", true]);
  expect(addon.eval('ns.Theme.Settings().barTexture = "Blizzard" return ns.Theme.BarTexture()'), "the game's bars LibSharedMedia lists work too").toBe("Interface\\TargetingFrame\\UI-StatusBar");
});

it("shared media: a name no longer shared, or no LibSharedMedia at all, falls back to the built-ins", () => {
  const FIRA = "Interface\\AddOns\\Vanguard\\Media\\Fonts\\FiraSansCondensed-";
  const addon = loggedIn(CLICK_LUA + DROPDOWN_LUA);
  addon.eval('ns.Theme.Settings().font = "TEST-ONLY Gone" ns.Theme.Settings().barTexture = "TEST-ONLY Gone" ns.Options.Show("general")');
  expect(addon.eval("return { (ns.Theme.Font()), (ns.Theme.Font(true)), ns.Theme.BarTexture(), __dropdown('Font').dropdown.text:GetText() }"), "a font or bar whose addon is gone: Fira Sans Condensed and the Vanguard bars, and the picker says so")
    .toEqual([FIRA + "Medium.ttf", FIRA + "SemiBold.ttf", "Interface\\AddOns\\Vanguard\\Media\\Textures\\Bar", "Fira Sans Condensed"]);
  const bare = loggedIn('LibStub = nil');
  expect(bare.eval(`local T = ns.Theme
    T.Settings().font = "Friz Quadrata TT" T.Settings().barTexture = "Blizzard"
    local out = { T.SharedMedia() == nil, #T.SharedChoices("font", { { "", "TEST-ONLY" } }), (T.Font()), T.BarTexture() }
    T.Settings().font = [[Interface\\AddOns\\TestOnly\\Old.ttf]]
    out[5] = (T.Font())
    return out`), "without the library: only the built-ins, shared names fall back, and a font path from older settings still works")
    .toEqual([true, 1, FIRA + "Medium.ttf", "Interface\\AddOns\\Vanguard\\Media\\Textures\\Bar", "Interface\\AddOns\\TestOnly\\Old.ttf"]);
});

it("a long dropdown shows 16 choices at once, scrolls with the wheel and opens at the current choice", () => {
  const addon = loggedIn(CLICK_LUA + DROPDOWN_LUA + `local lsm = LibStub("LibSharedMedia-3.0")
    for i = 1, 40 do lsm:Register("statusbar", string.format("TEST-ONLY Bar %02d", i), [[Interface\\AddOns\\TestOnly\\Bar.tga]]) end`);
  addon.eval('ns.Options.Show("general") __dropdown("Bar texture")');
  const total = addon.eval('return #ns.Theme.SharedChoices("statusbar", { {}, {}, {} })');
  // The first choice the menu shows.
  const first = () => addon.eval("return __menuTexts()[1]");
  expect([addon.eval("return #__menuTexts()"), addon.eval("return Vanguard_Menu:GetHeight()"), first()], "16 of the choices, from the top, each an inline control tall, in the menu's padding").toEqual([16, 16 * addon.eval("return ns.Theme.CONTROL_H") + 2 * addon.eval("return ns.Theme.SPACE.tight"), "Vanguard"]);
  addon.wheel("Vanguard_Menu", -3);
  expect(first(), "the wheel scrolls down a choice per step").toBe(addon.eval(`return ns.Theme.SharedChoices("statusbar", { {}, {}, {} })[4][2]`));
  addon.wheel("Vanguard_Menu", -100);
  expect([first(), addon.eval("return __menuTexts()[16]")], "and stops at the end of the list").toEqual([addon.eval(`return ns.Theme.SharedChoices("statusbar", { {}, {}, {} })[${total - 15}][2]`), "TEST-ONLY Bar 40"]);
  addon.wheel("Vanguard_Menu", 100);
  expect(first(), "and at the top").toBe("Vanguard");
  addon.eval('ns.Theme.Settings().barTexture = "TEST-ONLY Bar 10" ns.Widgets.CloseMenu() __dropdown("Bar texture")');
  expect(addon.eval("local t = __menuTexts() return { t[16], Vanguard_Menu.items[16].check:IsShown() }"), "a menu opens scrolled to show the current choice, checked").toEqual(["TEST-ONLY Bar 10", true]);
});

it("the font picker lists Vanguard's two fonts and the one in use, not every font another addon shares", () => {
  const addon = loggedIn(CLICK_LUA + DROPDOWN_LUA + `local lsm = LibStub("LibSharedMedia-3.0")
    lsm:Register("font", "TEST-ONLY Shared", [[Interface\\AddOns\\TestOnly\\Font.ttf]])`);
  addon.eval('ns.Options.Show("general") __dropdown("Font")');
  expect(addon.eval("return __menuTexts()"), "Vanguard's two fonts only").toEqual(["Fira Sans Condensed", "the game's font"]);
  // A profile that uses the shared font loads before the window is built, so its list starts with it.
  const used = loggedIn(CLICK_LUA + DROPDOWN_LUA + `LibStub("LibSharedMedia-3.0"):Register("font", "TEST-ONLY Shared", [[Interface\\AddOns\\TestOnly\\Font.ttf]])
    ns.Theme.Settings().font = "TEST-ONLY Shared"`);
  used.eval('ns.Options.Show("general") __dropdown("Font")');
  expect(used.eval("return __menuTexts()"), "a font from another addon that is in use is listed after them").toEqual(["Fira Sans Condensed", "the game's font", "TEST-ONLY Shared"]);
  used.eval('ns.Theme.Settings().font = "Fira Sans Condensed" ns.Theme.Refresh() __pick("TEST-ONLY Shared")');
  expect(used.eval("return { (ns.Theme.Font()), Vanguard_Options.reload:IsShown() }"), "picking it from the row applies it at once, no reload").toEqual(["Interface\\AddOns\\TestOnly\\Font.ttf", false]);
});

it("the faction look on a Russian client keeps Fira Sans for headings (the faction fonts have no Cyrillic); the crest stays", () => {
  const faction = 'UnitFactionGroup = function() return __faction end __faction = "Alliance" ';
  const addon = loggedIn(faction + 'GetLocale = function() return "ruRU" end');
  // A new heading string's font file, and whether the options window's crest shows.
  const look = (a) => a.eval(`ns.Options.Show("general") local fs = ns.Theme.Text(UIParent:CreateFontString(), "heading")
    return { fs.__font[1]:match("[^\\\\]+$"), Vanguard_Options.crest:IsShown() }`);
  expect(look(addon), "Alliance on ruRU: Fira Sans SemiBold headings, the crest shown").toEqual(["FiraSansCondensed-SemiBold.ttf", true]);
  addon.eval('__faction = "Horde" ns.Theme.Refresh()');
  expect(look(addon)[0], "Horde on ruRU too").toBe("FiraSansCondensed-SemiBold.ttf");
  const german = loggedIn(faction + 'GetLocale = function() return "deDE" end');
  german.eval('ns.Theme.Settings().faction = "auto" ns.Theme.Refresh()');
  expect(look(german)[0], "a German client gets Cinzel (it has the Latin accents)").toBe("Cinzel-SemiBold.ttf");
});

it("the display tier: 18 at Text size 100%, scaled with Text size, and a title role (the faction look's heading font)", () => {
  const addon = loggedIn('UnitFactionGroup = function() return "Horde" end');
  // A new display string's font file and size.
  const display = () => addon.eval('local fs = ns.Theme.Text(UIParent:CreateFontString(), "display") return { fs.__font[1]:match("[^\\\\]+$"), fs.__font[2] }');
  expect(display(), "Fira Sans SemiBold at 18").toEqual(["FiraSansCondensed-SemiBold.ttf", 18]);
  addon.eval('ns.Theme.Settings().textScale = 1.3 ns.Theme.Settings().faction = "auto" ns.Theme.Refresh()');
  expect(display(), "the Horde heading font with the faction look on auto, 23 at 130%").toEqual(["Metamorphous-Regular.ttf", 23]);
  expect(addon.eval("local T = ns.Theme return T.RoleSize('display') > T.RoleSize('title') and T.RoleSize('title') > T.RoleSize('heading')"), "display above title above heading").toBe(true);
});

// TEST-ONLY game tab buttons shaped like the game's three tab templates, and readers for a
// tab's art alpha and its fill: the selected tab is raised (the theme's raised colour), the
// others inset. The fill is the last BACKGROUND texture T.Tab tints.
const TABS_LUA = `
  function __tab(keys, kind)
    local b = CreateFrame(kind or "Button", nil, UIParent)
    for _, k in ipairs(keys) do b[k] = b:CreateTexture(nil, "BACKGROUND") end
    b.Icon = b:CreateTexture(nil, "ARTWORK")
    return b
  end
  function __tabBg(b)
    local bg
    for _, r in ipairs({ b:GetRegions() }) do if r.__layer == "BACKGROUND" and r.__vertexColor then bg = r end end
    return bg
  end
  function __raised(b)
    local c = __tabBg(b).__vertexColor
    local r, g, bl = ns.Theme.RGB("raised")
    return c[1] == r and c[2] == g and c[3] == bl
  end
`;

it("game tabs: art faded, icon kept, a panel, and the selected tab raised while the game has it selected", () => {
  const addon = loggedIn(TABS_LUA);
  const panelTab = addon.eval(`
    local tab = __tab({ "Left", "Middle", "Right", "LeftActive", "MiddleActive", "RightActive" })
    ns.Theme.Tab(tab) ns.Theme.Tab(tab) __panelTab = tab
    local before = __raised(tab)
    tab:Disable() local selected = __raised(tab)
    tab:Enable() local after = __raised(tab)
    return { tab.Left.__alpha, tab.RightActive.__alpha, tab.Icon.__alpha == nil, before, selected, after }`);
  expect(panelTab, "a panel tab: art faded, icon left, raised only while the game has it disabled (selected)").toEqual([0, 0, true, false, true, false]);
  const greyedTab = addon.eval(`
    local tab = __tab({ "Left", "Middle", "Right" })
    tab.__fontString = tab:CreateFontString(nil, "OVERLAY")
    ns.Theme.Tab(tab)
    tab.isDisabled = 1 tab:Disable() local greyed, greyLabel = __raised(tab), ns.Theme.ColorToken(tab.__fontString)
    tab.isDisabled = nil tab:Enable() local openLabel = ns.Theme.ColorToken(tab.__fontString)
    tab:Disable() local selected, selectedLabel = __raised(tab), ns.Theme.ColorToken(tab.__fontString)
    tab:Enable() tab.isDisabled = 1 tab:Disable() tab.isDisabled = nil tab:Enable()
    return { greyed, selected, __raised(tab), greyLabel, openLabel, selectedLabel, ns.Theme.ColorToken(tab.__fontString) }`);
  expect(greyedTab, "a tab the game disabled with PanelTemplates_DisableTab (isDisabled set) is not raised and its label is the disabled grey, the selected one is raised in the text colour, and it is inset in text2 again once enabled").toEqual([false, true, false, "disabled", "text2", "text", "text2"]);
  const sideTab = addon.eval(`
    local tab = __tab({ "Background", "SelectedTexture", "HighlightTexture" })
    function tab:SetChecked(on) self.SelectedTexture:SetShown(on) end
    ns.Theme.Tab(tab)
    tab:SetChecked(true) local on = __raised(tab)
    tab:SetChecked(false)
    return { tab.Background.__alpha, tab.SelectedTexture.__alpha, on, __raised(tab) }`);
  expect(sideTab, "a side tab follows SetChecked").toEqual([0, 0, true, false]);
  const systemTab = addon.eval(`
    local tab = __tab({ "Left", "Middle", "Right" })
    function tab:SetTabSelected(on) self.isSelected = on end
    ns.Theme.Tab(tab)
    tab:SetTabSelected(true) local on = __raised(tab)
    tab:Disable()
    tab:SetTabSelected(false)
    return { on, __raised(tab) }`);
  expect(systemTab, "a tab-system tab follows SetTabSelected, not its enabled state").toEqual([true, false]);
  const frameTab = addon.eval(`
    local tab = __tab({ "Background", "SelectedTexture" }, "Frame")
    function tab:HookScript(name, fn) if name == "OnEnable" or name == "OnDisable" then error("Frame doesn't have a " .. name .. " script") end end
    function tab:SetChecked(on) end
    ns.Theme.Tab(tab) tab:SetChecked(true)
    return __raised(tab)`);
  expect(frameTab, "a side tab that is a Frame (no OnEnable script) still follows SetChecked").toBe(true);
  expect(addon.eval("return #ns.errors"), "and nothing is reported").toBe(0);
  const bare = addon.eval("local b = CreateFrame('Button', nil, UIParent) ns.Theme.Tab(b) return __tabBg(b) ~= nil");
  expect(bare, "a button with none of the parts is panelled, nothing errors").toBe(true);
  addon.eval('__panelTab:Disable() ns.Theme.Settings().variant = "midnight" ns.Theme.Refresh()');
  expect(addon.eval("return __raised(__panelTab)"), "a theme variant change repaints the selected tab in the variant's raised colour").toBe(true);
});

it("a flat tab's soft edge keeps its own alpha when selected: the client reads SetAlpha and the colour's alpha as one", () => {
  const addon = loggedIn(TABS_LUA);
  const edges = addon.eval(`
    -- TEST-ONLY the client's texture alpha: SetAlpha writes the alpha of the colour (the last of the two set wins).
    local m = __wfgStub.methods local setAlpha = m.SetAlpha
    m.SetAlpha = function(self, a) setAlpha(self, a) if self.__kind == "Texture" and self.__vertexColor then self.__vertexColor[4] = a end end
    local tab = __tab({ "Left", "Middle", "Right" })
    ns.Theme.Tab(tab, { flat = true, fill = "controlHover" })
    -- The highest alpha any of the tab's white edge and corner pieces is drawn at (the colour's alpha times the
    -- region's, as the client multiplies them), in hundredths, and how many there are.
    local function drawn()
      local most, n = 0, 0
      for _, w in ipairs(__wfgStub.frames) do
        local c = w.__parent == tab and w.__kind == "Texture" and w.__layer ~= "HIGHLIGHT" and w.__vertexColor
        if c and c[1] == 1 and c[2] == 1 and c[3] == 1 then n = n + 1 most = math.max(most, c[4] * w:GetAlpha()) end
      end
      return math.floor(most * 100 + 0.5), n
    end
    tab:Disable() local on, pieces = drawn()
    tab:Enable() local off = drawn()
    m.SetAlpha = setAlpha
    return { on, off, pieces >= 4 }`);
  const soft = Math.round(addon.eval("return select(4, ns.Theme.RGB('softEdge'))") * 100);
  expect(edges, "selected: the soft edge at its own 7 %, never full white; not selected: no edge").toEqual([soft, 0, true]);
});

it("tooltip-like frames: a panel with a shadow and the game's NineSlice faded, once", () => {
  const addon = loggedIn();
  const out = addon.eval(`
    local f = CreateFrame("Frame", nil, UIParent)
    f.NineSlice = CreateFrame("Frame", nil, f)
    ns.Theme.Tooltip(f)
    local n = ns.Theme.PaintedCount()
    ns.Theme.Tooltip(f)
    ns.Theme.Tooltip(CreateFrame("Frame", nil, UIParent))
    return { f.NineSlice.__alpha, ns.Theme.PaintedCount() - n, select("#", f:GetRegions()) > 0 }`);
  expect(out, "faded, painted once, and a frame without a NineSlice works too").toEqual([0, 1, true]);
});

it("a repaint never reads an edge's shown state back: the client can hold it secret, and a secret passed to SetShown raises", () => {
  const addon = loggedIn();
  const [asked, shown, bareShown] = addon.eval(`local T = ns.Theme
    local f = CreateFrame("Frame", nil, UIParent) f:SetSize(100, 40) f:SetPoint("CENTER")
    T.Panel(f)
    local asked, edges = 0, {}
    for _, owner in ipairs({ f, f:GetChildren() }) do
      for _, r in ipairs({ owner:GetRegions() }) do
        if r.__height and not r.__width or r.__width and not r.__height then edges[#edges + 1] = r end
      end
    end
    for _, r in ipairs(edges) do r.IsShown = function() asked = asked + 1 return { __secret = true } end end
    T.RepaintFrame(f)
    local shown = 0
    for _, r in ipairs(edges) do r.IsShown = nil if r:IsShown() then shown = shown + 1 end end
    return { asked, shown, #edges }`);
  expect(bareShown, "the panel has its four edges").toBeGreaterThanOrEqual(4);
  expect([asked, shown], "no edge was asked whether it is shown, and a shown plate left them as painted").toEqual([0, bareShown]);
  expect(addon.eval("return #ns.errors"), "and nothing raised").toBe(0);
});

it("one painted frame whose repaint fails leaves every other frame repainted and the rest of a theme change done", () => {
  const addon = loggedIn();
  expectErrors("repaint: eval:11: TEST-ONLY refused", "re-tint: eval:11: TEST-ONLY refused");
  const out = addon.eval(`local T = ns.Theme
    local function edgesOf(f)
      local out = {}
      for _, w in ipairs(__wfgStub.frames) do if w.__parent == f and w.__layer == "BORDER" and w.__kind == "Texture" then out[#out + 1] = w end end
      return out
    end
    local good = {}
    for i = 1, 12 do good[i] = T.Panel(CreateFrame("Frame", nil, UIParent), { accent = true }) end
    local bad = T.Panel(CreateFrame("Frame", nil, UIParent), { accent = true })
    for _, e in ipairs(edgesOf(bad)) do e.SetVertexColor = function() error("TEST-ONLY refused") end end
    local fs = T.Text(UIParent:CreateFontString(nil, "OVERLAY"), "label", "accentText")
    local heard = false
    T.OnChanged(function() heard = true end)
    T.Settings().accent = { 1, 0, 0 }
    local ok = pcall(T.Refresh)
    local repainted = 0
    for _, f in ipairs(good) do if edgesOf(f)[1].__vertexColor[1] == 1 and edgesOf(f)[1].__vertexColor[2] == 0 then repainted = repainted + 1 end end
    return { ok, repainted, heard, fs.__textColor and fs.__textColor[2] < 0.5 }`);
  expect(out, "the refresh finished, all twelve good frames took the new accent, the listeners ran and text was recoloured").toEqual([true, 12, true, true]);
});

it("a frame whose scale the client hides is painted at the screen's pixel, the hidden scale never compared", () => {
  const addon = loggedIn();
  squareCorners(addon);
  const out = addon.eval(`local T = ns.Theme
    local f = T.Panel(CreateFrame("Frame", nil, UIParent), { inset = true, noSheen = true })
    f:SetSize(40, 40)
    f.GetEffectiveScale = function() return __wfgWorld.secret(1) end
    local ok = pcall(T.RepaintFrame, f)
    local thick
    for _, w in ipairs(__wfgStub.frames) do if w.__parent == f and w.__layer == "BORDER" and w.__kind == "Texture" then thick = math.min(w.__width or 1e9, w.__height or 1e9) end end
    return { ok, math.abs(thick - T.Pixel(UIParent)) < 1e-9, T.DrawnScale(__wfgWorld.secret(1)) == UIParent:GetEffectiveScale() }`);
  expect(out, "the repaint went through, each edge is one screen pixel, and a hidden scale reads as the screen's").toEqual([true, true, true]);
});

it("a game divider whose shown state the client hides never hands the secret to its line, and a press never reads its shade back", () => {
  const addon = loggedIn();
  const divider = addon.eval(`local T = ns.Theme
    local host = CreateFrame("Frame", nil, UIParent)
    local tex = host:CreateTexture()
    T.Divider(tex)
    local holder, handed = T.DividerParts(tex).holder, {}
    local set = holder.SetShown
    holder.SetShown = function(self, v) handed[#handed + 1] = issecretvalue(v) and "secret" or tostring(v) return set(self, v) end
    tex.IsShown = function() return __wfgWorld.secret(true) end
    tex:Show()
    tex.IsShown = nil
    tex:Hide()
    return handed`);
  expect(divider, "a hidden shown state is not passed on; a plain one still is").toEqual(["false"]);
  const press = addon.eval(`local T = ns.Theme
    local b = T.Button(CreateFrame("Button", nil, UIParent))
    local shade, asked = T.PressOverlay(b), 0
    shade.IsShown = function() asked = asked + 1 return __wfgWorld.secret(true) end
    T.PressButton(b, true)
    shade.IsShown = nil
    local down = shade:IsShown()
    T.PressButton(b, false)
    return { asked, down, shade:IsShown() }`);
  expect(press, "the shade was never asked whether it is shown, and it shows while held and hides after").toEqual([0, true, false]);
});

it("a press on a game button whose label's anchoring the client hides leaves the label where it is, with no error", () => {
  const addon = loggedIn();
  const out = addon.eval(`local T = ns.Theme
    local b = T.Button(CreateFrame("Button", nil, UIParent))
    b.text = b:CreateFontString(nil, "OVERLAY") b.text:SetPoint("CENTER", b, "CENTER", 0, 2)
    __wfgWorld.holdSecret(b.text, "Anchoring")
    T.PressButton(b, true)
    local held = b.text.__points.CENTER.y
    T.PressButton(b, false)
    return { held, b.text.__points.CENTER.y, T.PlainPoints(b.text) == nil }`);
  expect(out, "not dropped while held, nor after (the old code counted with the hidden offset and raised)").toEqual([2, 2, true]);
});

it("fitted text on a box whose width the client hides keeps its size, with no error", () => {
  const addon = loggedIn();
  const out = addon.eval(`local T = ns.Theme
    local box = CreateFrame("Button", nil, UIParent) box:SetSize(40, 20) box:SetPoint("CENTER")
    local fs = box:CreateFontString(nil, "OVERLAY") fs:SetFont(STANDARD_TEXT_FONT, 12) fs:SetText("TEST-ONLY a label far wider than its box")
    __wfgWorld.holdSecret(box, "Anchoring")
    T.FitText(fs, box)
    return fs:GetTextScale()`);
  expect(out, "left at full size (the old code counted with the hidden width and raised)").toBe(1);
});

it("a scale change sizes every rail and divider again, and forgets a row or divider the client has closed", () => {
  const addon = loggedIn();
  addon.eval(`local T = ns.Theme
    __rows = { T.Row(CreateFrame("Button", nil, UIParent)), T.Row(CreateFrame("Button", nil, UIParent)) }
    local host = CreateFrame("Frame", nil, UIParent)
    __divs = { host:CreateTexture(), host:CreateTexture() }
    for _, d in ipairs(__divs) do T.Divider(d) end
    __wfgWorld.forbid(__rows[2]) __wfgWorld.forbid(__divs[2])
    UIParent:SetScale(0.8)`);
  addon.fire("UI_SCALE_CHANGED");
  addon.update(0.1);
  expect(addon.eval(`local T = ns.Theme
    return { T.RowParts(__rows[1]).rail:GetWidth() == T.SELECT.rail * T.Pixel(__rows[1]), T.RowParts(__rows[2]) == nil,
      T.DividerParts(__divs[1]).line:GetHeight() == T.Pixel(UIParent), T.DividerParts(__divs[2]) == nil, #ns.errors }`),
  "the open ones at the new pixel, the closed ones forgotten, nothing raised (the old walk raised on the closed row)").toEqual([true, true, true, true, 0]);
});

it("a repaint with every region's Shown held secret by the client raises nothing: the #838 line read an edge's back into SetShown", () => {
  const addon = loggedIn();
  addon.eval(`local T = ns.Theme
    local f = CreateFrame("Frame", nil, UIParent) f:SetSize(100, 40) f:SetPoint("CENTER")
    T.Panel(f)
    for _, owner in ipairs({ f, f:GetChildren() }) do
      for _, r in ipairs({ owner:GetRegions() }) do __wfgWorld.holdSecret(r, "Shown") end
    end
    T.RepaintFrame(f)`);
  expect(addon.eval("return #ns.errors"), "nothing raised (the old line raised: bad argument #1 to 'SetShown')").toBe(0);
});

it("T.RepaintFrame repaints one painted frame at its new scale, and leaves a frame that was never painted alone", () => {
  const addon = loggedIn();
  const out = addon.eval(`
    local f = ns.Theme.Panel(CreateFrame("Frame", nil, UIParent), { inset = true, noSheen = true })
    f:SetSize(40, 40)
    local function edge() for _, w in ipairs(__wfgStub.frames) do if w.__parent == f and w.__layer == "BORDER" and w.__kind == "Texture" then return math.min(w:GetWidth(), w:GetHeight()) end end end
    local before = edge()
    f:SetScale(0.5)
    local stale = edge()
    ns.Theme.RepaintFrame(f)
    ns.Theme.RepaintFrame(CreateFrame("Frame", nil, UIParent))
    return { before, stale, edge() }`);
  expect([out[1], out[2]], "a scale change leaves the border as it was until the frame is repainted, then it is twice as many units").toEqual([out[0], out[0] * 2]);
});

// TEST-ONLY scroll bar shaped like the game's MinimalScrollBar (thumb inside the
// track) or WowTrimScrollBar (with a background and backplate).
const SCROLL_LUA = `
  function __bar(trim)
    local bar = CreateFrame("Frame", nil, UIParent)
    bar.Track = CreateFrame("Frame", nil, bar)
    bar.Track.Begin, bar.Track.Middle = bar.Track:CreateTexture(), bar.Track:CreateTexture()
    bar.Track.Thumb = CreateFrame("Button", nil, bar.Track)
    bar.Track.Thumb.Middle = bar.Track.Thumb:CreateTexture()
    bar.Back, bar.Forward = CreateFrame("Button", nil, bar), CreateFrame("Button", nil, bar)
    bar.Back.Texture = bar.Back:CreateTexture()
    if trim then bar.Background, bar.Backplate = bar:CreateTexture(), CreateFrame("Frame", nil, bar) end
    return bar
  end
`;

it("the game's scroll bars: track art faded, the T.SCROLL track down the game's Track and the capsule thumb on the thumb (lit under the mouse), the arrows faded away", () => {
  const addon = loggedIn(SCROLL_LUA);
  const minimal = addon.eval(`
    local bar = __bar() ns.Theme.ScrollBar(bar) ns.Theme.ScrollBar(bar)
    local thumb = bar.Track.Thumb
    local line = ns.FrameState('vgThumb')[thumb].bar
    local rest = line:GetAlpha()
    thumb.__scripts.OnEnter(thumb)
    local lit = line:GetAlpha()
    thumb.__scripts.OnLeave(thumb)
    local track = ns.FrameState('vgThumb')[thumb].track
    return { bar.Track.Begin.__alpha, thumb.Middle.__alpha, bar.Back:GetAlpha(), bar.Back.__mouse, line:GetWidth(), rest, lit, line:GetAlpha(),
      ns.FrameState('vgArrow')[bar.Back] ~= nil, ns.FrameState('vgArrow')[bar.Forward] ~= nil,
      track:GetParent() == bar, track.__points.TOP.rel == bar.Track, track.__points.BOTTOM.rel == bar.Track, line:GetParent() == thumb, line.__points.TOP.rel == thumb }`);
  expect(minimal, "faded; the thumb as wide as the track at the rest alpha, lit under the mouse; the arrows at alpha 0 without the mouse, marked once; the track on the bar down the game's Track, the thumb on the game's thumb")
    .toEqual([0, 0, 0, false, 8, 0.5, 1, 0.5, true, true, true, true, true, true, true]);
  const trim = addon.eval("local bar = __bar(true) ns.Theme.ScrollBar(bar) return { bar.Background.__alpha, bar.Track.Thumb.Middle.__alpha }");
  expect(trim, "the trim bar's background goes too").toEqual([0, 0]);
  const bare = addon.eval("local bar = CreateFrame('Frame', nil, UIParent) bar.Thumb = CreateFrame('Button', nil, bar) ns.Theme.ScrollBar(bar) return ns.FrameState('vgThumb')[bar.Thumb].track.__points.TOP.rel == bar");
  expect(bare, "a bar whose thumb is its own (no Track): the track runs down the bar").toBe(true);
  expect(addon.eval("local f = CreateFrame('Frame', nil, UIParent) f.Back = CreateFrame('Button', nil, f) ns.Theme.ScrollBar(f) return ns.FrameState('vgArrow')[f.Back] == nil"), "a frame without a thumb is left alone").toBe(true);
});

it("the game's old scroll bar (UIPanelScrollFrameTemplate): its art and thumb texture faded, the T.SCROLL track down the slider and the thumb along the thumb texture, the up and down buttons faded away", () => {
  const addon = loggedIn(`
    local bar = CreateFrame("Frame", "TEST_OldScroll", UIParent) bar.Top = bar:CreateTexture() bar.ThumbTexture = bar:CreateTexture()
    bar.ScrollUpButton = CreateFrame("Button", nil, bar) CreateFrame("Button", "TEST_OldScrollScrollDownButton", bar)
    ns.Theme.ScrollBar(bar) ns.Theme.ScrollBar(bar)`);
  const out = addon.eval(`local bar = TEST_OldScroll local line = ns.FrameState('vgThumb')[bar].bar
    local rest = line:GetAlpha() bar.__scripts.OnMouseDown(bar) local held = line:GetAlpha() bar.__scripts.OnMouseUp(bar)
    return { bar.Top.__alpha, bar.ThumbTexture.__alpha, line:GetAlpha(), line.__points.TOP.rel == bar.ThumbTexture, line.__points.BOTTOM.rel == bar.ThumbTexture,
      rest, held, line:GetAlpha(), bar.ScrollUpButton:GetAlpha(), TEST_OldScrollScrollDownButton:GetAlpha(), select("#", bar:GetChildren()), ns.FrameState('vgThumb')[bar].track.__points.TOP.rel == bar }`);
  expect(out, "faded; the thumb along the thumb texture at the rest alpha, lit while held; the up button (by key) and down button (by name) at alpha 0; one track and thumb (with the two buttons), the track down the slider")
    .toEqual([0, 0, 0.5, true, true, 0.5, 1, 0.5, 0, 0, 4, true]);
});

it("the game's font objects: the theme font at Text size, kept after a theme change", () => {
  const addon = loggedIn(`
    __FontA = CreateFrame("Frame"):CreateFontString()
  `);
  addon.eval(`ns.Theme.FontObjects({ __FontA = { 14, true }, __NoSuchFont = { 12 } })`);
  const before = addon.eval("return { __FontA:GetFont() }");
  expect(before[0], "the bold theme font").toBe(addon.eval("return (ns.Theme.Font(true))"));
  expect(before[1], "at the size given").toBe(14);
  addon.eval("ns.Theme.Settings().textScale = 1.3 ns.Theme.Refresh()");
  expect(addon.eval("return select(2, __FontA:GetFont())"), "re-applied at the new Text size").toBe(18);
});

// TEST-ONLY game font objects of the standard family (font strings the stub can read back), made before login: three in
// the game's standard face at their own sizes and flags, one in a number face, one whose values the client hides; and a
// count of every SetFont the addon makes on them.
const STANDARD_FONTS = `
  __fontSets = 0
  local holder = CreateFrame("Frame")
  local function font(name, path, size, flags)
    local fs = holder:CreateFontString() fs:SetFont(path, size, flags)
    local set = fs.SetFont
    fs.SetFont = function(...) __fontSets = __fontSets + 1 return set(...) end
    _G[name] = fs
  end
  font("SystemFont_Small", "Fonts\\\\FRIZQT__.TTF", 10, "") font("SystemFont_Outline", "fonts/frizqt__.ttf", 13, "OUTLINE") font("Game18Font", "Fonts\\\\FRIZQT__.TTF", 18, "")
  font("SystemFont_Med1", "Fonts\\\\ARIALN.TTF", 12, "")
  font("SystemFont_Large", "Fonts\\\\FRIZQT__.TTF", 16, "") SystemFont_Large.GetFont = function() return __wfgWorld.secret("Fonts\\\\FRIZQT__.TTF"), 16, "" end
`;
// The five fonts as they are now: { face file, size, flags } each, then how many SetFont calls were made.
const standardFonts = (addon) => addon.eval(`local out = {}
  for _, name in ipairs({ "SystemFont_Small", "SystemFont_Outline", "Game18Font", "SystemFont_Med1" }) do
    local path, size, flags = _G[name]:GetFont() out[#out + 1] = { path:match("[^\\\\/]+$"), size, flags }
  end
  out[#out + 1] = __fontSets return out`);

it("the global font pass: the game's standard font family takes the theme font at its own sizes and flags; other faces and hidden ones are left", () => {
  const addon = loggedIn(STANDARD_FONTS);
  expect(standardFonts(addon), "three re-faced at the game's sizes and flags, the number face untouched, three SetFont calls in all")
    .toEqual([["FiraSansCondensed-Medium.ttf", 10, ""], ["FiraSansCondensed-Medium.ttf", 13, "OUTLINE"], ["FiraSansCondensed-Medium.ttf", 18, ""], ["ARIALN.TTF", 12, ""], 3]);
  addon.eval("ns.Theme.Settings().textScale = 1.3 ns.Theme.Refresh() ns.Theme.SetAccent(1, 0, 0)");
  expect(standardFonts(addon).slice(0, 3).map((f) => f[1]).concat(standardFonts(addon)[4]), "Text size and an accent change leave the game's sizes alone and set no font again").toEqual([10, 13, 18, 3]);
  addon.slash("status");
  expect([chatHas(addon, /Game fonts: 3 of \d+ standard font objects in the theme font$/), addon.eval("return #ns.errors")], "/vg status counts them; no errors").toEqual([true, 0]);
  expect(addon.eval('for _, name in ipairs(ns.Theme.FONT_OBJECTS.standard) do if name:find("Tooltip") or name:find("NamePlate") or name:find("Chat") then return name end end return "none"'), "the tooltip, nameplate and chat fonts are not on the list").toBe("none");
});

it("the global font pass follows the Font setting: the game's font puts the game's faces back, and a Korean client is never touched", () => {
  const addon = loggedIn(STANDARD_FONTS);
  addon.eval('ns.Theme.Settings().font = "client" ns.Theme.Refresh()');
  expect(standardFonts(addon), "the game's font: each face as the game had it, spelled as it was").toEqual([["FRIZQT__.TTF", 10, ""], ["frizqt__.ttf", 13, "OUTLINE"], ["FRIZQT__.TTF", 18, ""], ["ARIALN.TTF", 12, ""], 6]);
  expect(addon.eval("return (ns.Theme.StandardFontCount())"), "none counted as themed").toBe(0);
  addon.eval('ns.Theme.Settings().font = "" ns.Theme.Refresh()');
  expect(standardFonts(addon)[0], "Fira Sans again").toEqual(["FiraSansCondensed-Medium.ttf", 10, ""]);
  const korean = loggedIn(STANDARD_FONTS + 'GetLocale = function() return "koKR" end');
  korean.eval("ns.Theme.Refresh()");
  expect(standardFonts(korean), "a Korean client: the game's fonts as they were, and not one SetFont").toEqual([["FRIZQT__.TTF", 10, ""], ["frizqt__.ttf", 13, "OUTLINE"], ["FRIZQT__.TTF", 18, ""], ["ARIALN.TTF", 12, ""], 0]);
  const always = loggedIn(STANDARD_FONTS, { savedVariables: 'VanguardDB.profiles = { Default = { theme = { font = "client" } } }' });
  expect(standardFonts(always)[4], "a profile on the game's font from the start sets none either").toBe(0);
});

it("a Text size outside the slider's range from a hand-edited profile is kept inside it: no font size of 0, below 1 or enormous", () => {
  // The label role's size, and whether no font is below 1, with this saved Text size.
  const sizes = (textScale) => {
    const addon = loggedIn("", { savedVariables: `VanguardDB.profiles = { Default = { theme = { textScale = ${textScale} } } }` });
    addon.eval("ns.Theme.Refresh()");
    return addon.eval("local low = math.huge for _, w in ipairs(__wfgStub.frames) do if w.__font and w.__font[2] < low then low = w.__font[2] end end return { ns.Theme.RoleSize('label'), low >= 1 }");
  };
  expect(sizes(0), "0 counts as the smallest size on the slider (70%)").toEqual([8, true]);
  expect(sizes(-2), "a negative one too").toEqual([8, true]);
  expect(sizes(40), "a huge one as the largest (130%)").toEqual([16, true]);
  expect(sizes(1.1), "a size inside the range is used as it is").toEqual([13, true]);
});

it("pixel rounding: sizes and offsets land on whole screen pixels, centred ones on an even count (#225)", () => {
  const addon = loggedIn();
  // Screen pixels a length covers at UIParent's scale now (1080p, scale 1: 1080 / 768 per unit).
  const pixels = (lua) => addon.eval(`return (${lua}) * UIParent:GetEffectiveScale() * 1080 / 768`);
  expect(pixels("ns.Theme.PixelRound(UIParent, 38)"), "38 units at 1080p and scale 1 are 53.4 pixels: 53").toBeCloseTo(53, 9);
  expect(pixels("ns.Theme.PixelRound(UIParent, 21, true)"), "21 units, centred: 29.5 pixels become an even 30").toBeCloseTo(30, 9);
  expect(pixels("ns.Theme.PixelRound(UIParent, 0)"), "nothing stays nothing").toBe(0);
  addon.eval(`UIParent:SetScale(768 / 1080)`);
  expect(addon.eval("return ns.Theme.PixelRound(UIParent, 38)"), "at pixel-perfect scale a whole unit is already a whole pixel").toBeCloseTo(38, 9);
});

it("pixel sizes are rounded again after a UI scale, screen or frame scale change, out of combat (#225)", () => {
  const addon = loggedIn("__scaled = 0 ns.Theme.OnScale(function() __scaled = __scaled + 1 end)");
  addon.eval(`TEST_Sized = ns.Theme.PixelSize(CreateFrame("Frame", nil, UIParent), 100, 40)`);
  // TEST_Sized's width and height in screen pixels at UIParent's scale now.
  const size = () => addon.eval("local k = UIParent:GetEffectiveScale() * 1080 / 768 return { TEST_Sized:GetWidth() * k, TEST_Sized:GetHeight() * k }");
  expect(size().map((n) => Math.round(n * 1e6) / 1e6), "100 x 40 units at 1080p and scale 1: 140.6 x 56.3 pixels become 141 x 56").toEqual([141, 56]);
  setCombat(addon, true);
  addon.eval("UIParent:SetScale(0.8)");
  addon.fire("UI_SCALE_CHANGED");
  addon.update(0.1);
  expect([addon.eval("return __scaled"), addon.eval("return ns.QueuedCount()") > 0], "in combat the rounding waits (sizes on secure frames are protected)").toEqual([0, true]);
  setCombat(addon, false);
  expect(size().map((n) => Math.round(n * 1e6) / 1e6), "then at scale 0.8: 112.5 x 45 pixels become 113 x 45").toEqual([113, 45]);
  expect(addon.eval("return __scaled"), "and the OnScale listeners run once").toBe(1);
  // How many roundings `act` caused in the two frames after it (a screen change rounds on the frame after its own). The
  // frames before let an earlier rounding's follow-up pass: its listeners place the movers again, which rounds once more.
  const rounded = (act) => {
    addon.update(0.1);
    addon.update(0.1);
    const before = addon.eval("return __scaled");
    act();
    addon.update(0.1);
    addon.update(0.1);
    return addon.eval("return __scaled") - before;
  };
  // The client says the screen changed twice in one frame.
  const burst = () => ["DISPLAY_SIZE_CHANGED", "DISPLAY_SIZE_CHANGED"].forEach((event) => addon.fire(event));
  expect(rounded(() => { addon.eval("UIParent:SetScale(0.9)"); burst(); }), "a burst of changes rounds once").toBe(1);
  expect(rounded(burst), "the same events with the screen as it was round nothing").toBe(0);
  expect(rounded(() => addon.eval("ns.SetMoverScale('minimap', 1.5)")), "a frame's own scale (unlock mode) rounds once too").toBe(1);
});

it("a screen size and a UI scale change in one frame repaint the theme once, and only when the screen did change; pixel-perfect scale's own repaint is the only one", () => {
  const addon = loggedIn("__repaints = 0 ns.Theme.OnChanged(function() __repaints = __repaints + 1 end)");
  // Runs `change` (Lua: what the client did to the screen), fires both events, lets the frame pass and says how many
  // repaints the theme did since.
  const repaints = (change = "") => {
    addon.eval(`__repaints = 0 ${change}`);
    addon.fire("DISPLAY_SIZE_CHANGED");
    addon.fire("UI_SCALE_CHANGED");
    expect(addon.eval("return __repaints"), "nothing repaints before the frame ends").toBe(0);
    addon.update(0.1);
    return addon.eval("return __repaints");
  };
  expect(repaints(), "the screen as it was (the events of a login or a loading screen): none").toBe(0);
  expect(repaints("UIParent:SetScale(0.9)"), "the client's own scale changed: one repaint").toBe(1);
  expect(repaints("UIParent:SetSize(1600, 1080)"), "the screen's size changed: one").toBe(1);
  addon.eval("ns.Theme.Settings().pixelScale = true");
  expect(repaints(), "with pixel-perfect scale on: one, from setting the scale").toBe(1);
  addon.eval("UIParent:SetScale(0.9)");
  addon.fire("UI_SCALE_CHANGED");
  expect(addon.eval("return UIParent:GetScale() == ns.Theme.PixelScale()"), "the client put its own scale back: ours is set again at once, so nothing built this frame is sized for the client's").toBe(true);
  expect(repaints("UIParent:SetScale(0.9)"), "and that leaves everything sized as it was: no repaint").toBe(0);
  addon.eval("__repaints = 0");
  addon.fire("UI_SCALE_CHANGED");
  addon.eval("UIParent:SetScale(0.9)");
  addon.update(0.1);
  expect([addon.eval("return __repaints"), addon.eval("return UIParent:GetScale() == ns.Theme.PixelScale()")], "the client's scale put back after ours was held: what was built meanwhile is sized again, once ours is back").toEqual([1, true]);
  setCombat(addon, true);
  expect(repaints("UIParent:SetScale(0.9)"), "in a fight the scale waits, so the repaint is for the client's scale: one").toBe(1);
  addon.eval("__repaints = 0");
  setCombat(addon, false);
  expect([addon.eval("return __repaints"), addon.eval("return UIParent:GetScale() == ns.Theme.PixelScale()")], "after it ours is set and everything sized for it: one more").toEqual([1, true]);
});

// Cliff's bug log, 2026-12-10 to 12-14: "screen change: Core/Theme.lua: script ran too long" four times, each a second
// after a login or a reload inside a dungeon. The client sends its screen and scale events then with nothing changed,
// and the walk over every painted frame they started ran past the client's time limit for one script there.
it("the screen and scale events a login sends, with the screen as it loaded, walk no painted frame, with pixel-perfect scale on or off", () => {
  for (const pixelScale of [false, true]) {
    const addon = loggedIn(`ns.Theme.Settings().pixelScale = ${pixelScale}
      __walks = 0
      local repaint = ns.Theme.Repaint
      -- TEST-ONLY spy: every walk over the painted frames (T.Refresh's and T.Rescale's) goes through T.Repaint.
      ns.Theme.Repaint = function() __walks = __walks + 1 return repaint() end`);
    // The login's own work settles first (placing the movers rounds the pixel sizes once).
    addon.update(0.1);
    addon.update(0.1);
    expect(addon.eval("return UIParent:GetScale() == ns.Theme.PixelScale()"), `pixel-perfect scale ${pixelScale}: the login set it`).toBe(pixelScale);
    addon.eval("__walks = 0");
    addon.fire("DISPLAY_SIZE_CHANGED");
    addon.fire("UI_SCALE_CHANGED");
    addon.update(0.1);
    addon.update(0.1);
    expect(addon.eval("return __walks"), `pixel-perfect scale ${pixelScale}: the login's events walk nothing`).toBe(0);
  }
});

it("a client that settles its scale between the addon's load and login has everything sized for it at login, and the login's events then walk nothing", () => {
  // Before login: a frame sized at the scale the file loaded on, then the client's scale settles at another.
  const addon = loggedIn(`__walks = 0
    local repaint = ns.Theme.Repaint
    -- TEST-ONLY spy, as above.
    ns.Theme.Repaint = function() __walks = __walks + 1 return repaint() end
    TEST_Early = ns.Theme.PixelSize(CreateFrame("Frame", nil, UIParent), 100, 40)
    UIParent:SetScale(0.8)`);
  expect(addon.eval("return __walks") > 0, "the login sizes again what the load painted").toBe(true);
  addon.update(0.1);
  addon.update(0.1);
  expect(addon.eval("local k = UIParent:GetEffectiveScale() * 1080 / 768 return TEST_Early:GetWidth() * k"), "100 units at scale 0.8: 112.5 pixels become 113").toBeCloseTo(113, 6);
  addon.eval("__walks = 0");
  addon.fire("DISPLAY_SIZE_CHANGED");
  addon.fire("UI_SCALE_CHANGED");
  addon.update(0.1);
  addon.update(0.1);
  expect(addon.eval("return __walks"), "the login's events walk nothing").toBe(0);
});

it("screen, scale and key changes in a fight queue their after-fight work once, however often they fire", () => {
  const addon = loggedIn("ns.Theme.Settings().pixelScale = true");
  setCombat(addon, true);
  // One screen change, one UI scale change and one key change, each given a frame to settle.
  const burst = () => {
    for (const event of ["DISPLAY_SIZE_CHANGED", "UI_SCALE_CHANGED", "UPDATE_BINDINGS"]) addon.fire(event);
    addon.update(0.1);
  };
  burst();
  const once = addon.eval("return ns.QueuedCount()");
  for (let i = 0; i < 10; i++) burst();
  expect(addon.eval("return ns.QueuedCount()"), "ten more of each add nothing to the queue").toBe(once);
  setCombat(addon, false);
  expect([addon.eval("return ns.QueuedCount()"), addon.eval("return #ns.errors")], "it all runs when the fight ends").toEqual([0, 0]);
});

it("pixel scale switched on and off again in a fight leaves the UI scale alone when it ends", () => {
  const addon = loggedIn();
  setCombat(addon, true);
  addon.eval("UIParent:SetScale(0.9) ns.Theme.Settings().pixelScale = true ns.Theme.ApplyScale() ns.Theme.Settings().pixelScale = false");
  setCombat(addon, false);
  expect(addon.eval("return UIParent:GetScale()"), "the queued pixel scale sees the switch is off").toBe(0.9);
});

it("a painted frame's border stays one screen pixel after the frame's own scale changes (P1-1)", () => {
  const addon = loggedIn("GetPhysicalScreenSize = function() return 2560, 1440 end");
  addon.eval(`TEST_Scaled = ns.Theme.Panel(CreateFrame("Frame", nil, UIParent))`);
  // The height of TEST_Scaled's first border line in screen pixels.
  const edgePixels = () => addon.eval(`local k = TEST_Scaled:GetEffectiveScale() * 1440 / 768
    for _, w in ipairs(__wfgStub.frames) do
      if w.__parent == TEST_Scaled and w.__layer == "BORDER" and w.__height then return w.__height * k end
    end`);
  for (const scale of [0.6, 1.5]) {
    addon.eval(`TEST_Scaled:SetScale(${scale}) ns.Theme.Rescale()`);
    addon.update(0.1);
    expect(edgePixels(), `at frame scale ${scale} the border is repainted to one pixel`).toBeCloseTo(1, 9);
  }
});

it("pixel-perfect scale takes a whole multiple: 2 makes one UI unit two screen pixels (#225)", () => {
  const addon = loggedIn("GetPhysicalScreenSize = function() return 3840, 2160 end");
  addon.eval("ns.Theme.Settings().pixelMultiple = 2 ns.Theme.SetPixelScale(true)");
  expect(addon.eval("return UIParent:GetScale()"), "4K at 2x: 2 x 768 / 2160").toBeCloseTo((2 * 768) / 2160, 9);
  addon.eval("ns.Theme.Settings().pixelMultiple = 0.5");
  expect(addon.eval("return ns.Theme.PixelScale()"), "never less than one pixel per unit").toBeCloseTo(768 / 2160, 9);
});

it("pixel-perfect scale with no multiple set picks one for the screen: 2 at 4K, 1 at 1080p", () => {
  const big = loggedIn("GetPhysicalScreenSize = function() return 3840, 2160 end");
  big.eval("ns.Theme.SetPixelScale(true)");
  expect(big.eval("return UIParent:GetScale()"), "4K turned on by the switch alone is two pixels per unit").toBeCloseTo((2 * 768) / 2160, 9);
  const small = loggedIn("GetPhysicalScreenSize = function() return 1920, 1080 end");
  expect(small.eval("return ns.Theme.PixelScale()"), "1080p stays one pixel per unit").toBeCloseTo(768 / 1080, 9);
});

// Snapping of one texture of each class on a panel, a bar and a button: { class: [snaps, bias] }.
const snapping = (addon) => addon.eval(`local T = ns.Theme
  __snapPanel = __snapPanel or T.Panel(CreateFrame("Frame", nil, UIParent))
  __snapBar = __snapBar or T.StyleBar(CreateFrame("StatusBar", nil, UIParent))
  __snapSpark = __snapSpark or T.Spark(__snapBar, 8)
  __snapIcon, __snapLine = __snapIcon or T.Snap(UIParent:CreateTexture()), __snapLine or T.Snap(UIParent:CreateTexture(), "divider")
  local out = {}
  for _, w in ipairs(__wfgStub.frames) do
    if w.__parent == __snapPanel and w.__layer == "BACKGROUND" then out.fill = { w.__snapToPixelGrid, w.__texelBias } end
    if w.__parent == __snapPanel and w.__layer == "BORDER" and w.__points.TOPLEFT and w.__points.TOPLEFT.y ~= 0 then out.sheen = { w.__snapToPixelGrid, w.__texelBias } end
  end
  for name, t in pairs({ bar = __snapBar:GetStatusBarTexture(), spark = __snapSpark, icon = __snapIcon, divider = __snapLine }) do out[name] = { t.__snapToPixelGrid, t.__texelBias } end
  return out`);

it("texel snapping (#226): off by default; /vg texelsnap snaps still borders, fills, dividers and sheens, never bars, sparks or icons", () => {
  const addon = loggedIn();
  const off = [false, 0];
  expect(snapping(addon), "off by default: nothing snaps, as before").toEqual({ fill: off, sheen: off, bar: off, spark: off, icon: off, divider: off });
  addon.slash("texelsnap on");
  const on = [true, 1];
  expect(snapping(addon), "on: still classes snap with bias 1, moving ones and art don't").toEqual({ fill: on, sheen: on, bar: off, spark: off, icon: off, divider: on });
  expect([addon.eval("return ns.Theme.Settings().texelSnap"), chatHas(addon, /Texel snapping on/)], "saved in the profile, and said in chat").toEqual([true, true]);
  expect(addon.eval('return ns.Theme.Snap(UIParent:CreateTexture(), "border").__snapToPixelGrid'), "a texture made while it's on follows the policy").toBe(true);
  addon.slash("texelsnap");
  expect([snapping(addon).fill, addon.eval("return ns.Theme.Settings().texelSnap"), chatHas(addon, /Texel snapping off/)], "with nothing after it, it toggles back off").toEqual([off, false, true]);
  addon.slash("texelsnap");
  addon.slash("texelsnap off");
  expect(snapping(addon).sheen, "off turns it off").toEqual(off);
});

it("texel snapping (#226): a profile saved with it on snaps still textures from login", () => {
  const addon = loggedIn("", { savedVariables: "VanguardDB = { profiles = { Default = { theme = { texelSnap = true } } } }" });
  expect(addon.eval("local n = 0 for _, w in ipairs(__wfgStub.frames) do if w.__snapToPixelGrid == true and w.__texelBias == 1 then n = n + 1 end end return n") > 0, "textures made during login snap").toBe(true);
  const s = snapping(addon);
  expect([s.fill, s.bar], "a panel's fill snaps, a bar's fill doesn't").toEqual([[true, 1], [false, 0]]);
});

// WCAG relative luminance of an { r, g, b } colour (0-1 channels).
const lum = (c) => c.slice(0, 3).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);

// WCAG contrast of a token's colour over the panel colour.
const contrast = (addon, name) => {
  const [a, b] = [lum(tok(addon, name)) + 0.05, lum(tok(addon, "panel")) + 0.05];
  return Math.round((Math.max(a, b) / Math.min(a, b)) * 10) / 10;
};

it("text tiers (#227): text, text2, muted, then disabled, each readable on a panel; a search box's hint is in the disabled tier", () => {
  const addon = loggedIn();
  expect(["text", "text2", "muted", "disabled"].map((n) => contrast(addon, n)), "brightest first; every tier, disabled too, clears 4.5:1").toEqual([15, 11.4, 8, 5.5]);
  const hint = addon.eval('local e = ns.Widgets.Search(UIParent, 200, "Search", function() end) return { e.hint.__textColor[1], e.hint.__textColor[2], e.hint.__textColor[3] }');
  expect(isTok(addon, hint, "disabled"), "the search hint is placeholder text").toBe(true);
});

it("slate surfaces (#229): inset, panel, raised, raisedHover, divider, borderHi step up evenly; a profile keeps a panel colour it saved", () => {
  const addon = loggedIn();
  const steps = ["inset", "panel", "raised", "raisedHover", "divider", "borderHi"].map((n) => lum(tok(addon, n)));
  expect(steps.every((l, i) => i === 0 || l > steps[i - 1]), "each lighter than the one before").toBe(true);
  expect(isTok(addon, addon.eval("return { ns.Theme.PanelColor() }"), "panel"), "a new profile's panels use the new panel colour").toBe(true);
  const old = loggedIn("", { savedVariables: 'VanguardDB = { profiles = { Default = { theme = { panel = { 0x12 / 255, 0x15 / 255, 0x1b / 255, 0.94 } } } } }' });
  expect(old.eval("return { ns.Theme.PanelColor() }")[0], "a profile that saved the old panel keeps it (no migration)").toBeCloseTo(0x12 / 255, 6);
});

// An accent variant as rrggbb.
const hexOf = (addon, name) => addon.eval(`return ns.Theme.Hex("${name}")`).slice(2);

// Style guide review, finding 6: Retail's darkest class colours (Shaman 0070dd, Death Knight c41e3a, Demon Hunter a330c9)
// and the rest. RAID_CLASS_COLORS hex, as the class accent reads them.
const CLASS_ACCENTS = ["c69b6d", "f48cba", "aad372", "fff468", "ffffff", "c41e3a", "0070dd", "3fc7eb", "8788ee", "00ff98", "ff7c0a", "a330c9", "33937f"];

it("H73-a2-3 a primary button's label keeps 3:1 on its hover fill for every class accent and a dark custom one", () => {
  const addon = loggedIn();
  const worst = [...CLASS_ACCENTS, "203070"].map((hex) => {
    addon.slash(`accent ${hex}`);
    return addon.eval(`local T = ns.Theme local label = { T.RGB("onAccent") }
      return { T.Contrast(label, { T.RGB("accent") }), T.Contrast(label, { T.RGB("onAccentHover") }) }`);
  });
  expect(worst.filter(([rest, hover]) => rest < 3 || hover < 3), "the label clears 3:1 on the rest fill and on the hover fill").toEqual([]);
});

it("finding 6: any accent's accentText clears 4.5:1 on controlHover, a primary label takes void or text by contrast", () => {
  const addon = loggedIn();
  const ratios = CLASS_ACCENTS.map((hex) => {
    addon.slash(`accent ${hex}`);
    return addon.eval(`local T = ns.Theme local a = { T.RGB("accent") }
      return { T.Contrast({ T.RGB("accentText") }, { T.RGB("controlHover") }), T.Contrast({ T.RGB("onAccent") }, a), math.max(T.Contrast({ T.RGB("void") }, a), T.Contrast({ T.RGB("text") }, a)) }`);
  });
  expect(ratios.filter(([text]) => text < 4.5), "every class accent's text clears 4.5:1 on controlHover").toEqual([]);
  expect(ratios.filter(([, label, best]) => label !== best || label < 3), "a label on its fill takes the better of void and text (3:1 at least: a mid-tone fill reaches no more)").toEqual([]);
  addon.slash("accent 203070");
  expect(addon.eval(`return ns.Theme.Hex("onAccent") == ns.Theme.Hex("text")`), "on a dark custom blue the label is text").toBe(true);
  addon.slash("accent d9a441");
  expect(addon.eval(`return ns.Theme.Hex("onAccent") == ns.Theme.Hex("void")`), "on brass it stays void").toBe(true);
  addon.slash("variant contrast");
  expect(addon.eval(`local T = ns.Theme return T.Contrast({ T.RGB("accentText") }, { T.RGB("controlHover") }) >= 4.5`), "the floor follows the look's controlHover").toBe(true);
});

it("accent variants (#230): accentText and accentDim are made from any accent in OKLCH and follow /vg accent", () => {
  const addon = loggedIn();
  expect([hexOf(addon, "accent"), hexOf(addon, "accentText"), hexOf(addon, "accentDim")], "brass: fill, a lighter text, a darker dim").toEqual(["d9a441", "e6b45b", "8a6a2f"]);
  addon.slash("accent 5aa2f0");
  expect([hexOf(addon, "accentText"), hexOf(addon, "accentDim")], "a new accent gives new variants at once").toEqual(["6eb1fb", "386493"]);
  addon.slash("accent ff0000");
  expect([hexOf(addon, "accentText"), hexOf(addon, "accentDim")], "a variant outside the screen's colours is clamped, accentText then lifted to its 4.5:1 floor").toEqual(["ff6854", "950000"]);
  addon.slash("accent ffffff");
  expect(hexOf(addon, "accentText"), "white can't get lighter").toBe("ffffff");
  expect(contrast(addon, "accentText") > contrast(addon, "accent") || hexOf(addon, "accent") === "ffffff", "text is never dimmer than the fill").toBe(true);
  addon.slash("accent reset");
  expect(addon.eval('local fs = UIParent:CreateFontString() ns.Theme.Color(fs) return ns.Theme.Hex("accentText") == string.format("ff%02x%02x%02x", fs.__textColor[1] * 255 + 0.5, fs.__textColor[2] * 255 + 0.5, fs.__textColor[3] * 255 + 0.5)'), "T.Color with no colour uses the text variant").toBe(true);
});

it("type sizes (#258): no role under 10 but badge and auraCountSmall; the error badge uses it", () => {
  const addon = loggedIn();
  const small = addon.eval("local out = {} for name, r in pairs(ns.Theme.ROLES) do if r.size < 10 then out[#out + 1] = name end end table.sort(out) return out");
  expect(small, "only badge and the smallest aura icons' stack count are under 10").toEqual(["auraCountSmall", "badge"]);
  expect(addon.eval("return { ns.Theme.RoleSize('tiny'), ns.Theme.RoleSize('auraTimerSmall'), ns.Theme.RoleSize('badge') }"), "tiny and the small aura timer at 10, badge 9").toEqual([10, 10, 9]);
});

// A painted frame's one-pixel lines on BORDER sublevel 1 or 2 and its sheen: { y offset in pixels, colour } of each, top to bottom.
const lines = (addon, lua) => addon.eval(`local f, px = ${lua}, ns.Theme.Pixel(${lua}) local out = {}
  for _, w in ipairs(__wfgStub.frames) do
    if w.__parent == f and w.__kind == "Texture" and w.__layer == "BORDER" and math.abs((w:GetHeight() or 0) - px) < 1e-9 and (w.__points.TOPLEFT or w.__points.BOTTOMLEFT) then
      local p = w.__points.TOPLEFT or w.__points.BOTTOMLEFT
      out[#out + 1] = { p.point, math.floor(p.y / px + 0.5), w.__vertexColor }
    end
  end
  table.sort(out, function(a, b) return a[1] .. a[2] < b[1] .. b[2] end)
  return out`);

it("inner bevel (#234): raised panels get a borderHi line inside the top and a dark one inside the bottom, the sheen one row down; a button is lifted by its fill alone", () => {
  const addon = loggedIn();
  // Whether colour c is the token `name` at alpha a.
  const near = (c, name, a) => isTok(addon, c, name) && Math.abs(c[3] - a) < 1e-6;
  addon.eval('__btn = ns.Theme.Button(CreateFrame("Button", nil, UIParent)) __btn:SetSize(80, 22)');
  addon.eval('__raised = ns.Theme.Panel(CreateFrame("Frame", nil, UIParent), { raised = true })');
  addon.eval('__flat = ns.Theme.Panel(CreateFrame("Frame", nil, UIParent))');
  addon.eval('__slot = ns.Theme.Slot(CreateFrame("Frame", nil, UIParent))');
  const btn = lines(addon, "__btn").filter((x) => x[1] !== 0);
  expect(btn.some((x) => near(x[2], "borderHi", 0.35) || near(x[2], "shade", 0.35) || isTok(addon, x[2], "sheen")), "a button (style guide review decision 6): no bevel, foot shade or sheen").toBe(false);
  for (const which of ["__raised"]) {
    const l = lines(addon, which);
    const bottom = l.find((x) => x[0] === "BOTTOMLEFT" && x[1] === 1), top = l.find((x) => x[0] === "TOPLEFT" && x[1] === -1 && near(x[2], "borderHi", 0.35)), sheen = l.find((x) => x[0] === "TOPLEFT" && x[1] === -2);
    expect([bottom?.[1], near(bottom?.[2], "shade", 0.35), top !== undefined, isTok(addon, sheen?.[2], "sheen")], `${which}: bottom line on the first row up, dark at 35%; top line on the first row down in borderHi at 35%; the sheen on the second row`).toEqual([1, true, true, true]);
  }
  const flat = lines(addon, "__flat").filter((x) => x[1] !== 0);
  expect([flat.length, flat[0][1], isTok(addon, flat[0][2], "sheen")], "a plain panel: no bevel, its sheen on the first row").toEqual([1, -1, true]);
  expect(lines(addon, "__slot").some((x) => near(x[2], "borderHi", 0.35)), "a slot keeps its own bevel, not this one").toBe(false);
});

// The Shadow or Glow textures on a frame: { count, the first one's slice margins, its TOPLEFT x and y }.
const ringOf = (addon, lua, art) => addon.eval(`local f, n, first = ${lua}, 0, nil
  for _, w in ipairs(__wfgStub.frames) do if w.__parent == f and (w.__texture or ""):find("${art}$") then n = n + 1 first = first or w end end
  local p = first and first.__points.TOPLEFT
  return { n, first and first.__sliceMargins or false, p and p.x or false, p and p.y or false }`);

it("nine-slice rings (#236): off by default; /vg nineslice draws each shadow and glow as one sliced texture after a reload, eight pieces where the client can't", () => {
  const addon = loggedIn();
  expect(ringOf(addon, 'ns.Theme.Panel(CreateFrame("Frame", nil, UIParent), { shadow = true })', "Shadow")[0], "off by default: eight pieces").toBe(8);
  addon.slash("nineslice");
  expect([addon.eval("return ns.Theme.Settings().sliceRings"), chatHas(addon, /Nine-slice shadows on after a \/reload/)], "the switch, saved, says it needs a reload").toEqual([true, true]);
  addon.slash("nineslice off");
  expect([addon.eval("return ns.Theme.Settings().sliceRings"), chatHas(addon, /Nine-slice shadows off after a \/reload/)], "and off").toEqual([false, true]);
  const on = loggedIn("", { savedVariables: "VanguardDB = { profiles = { Default = { theme = { sliceRings = true } } } }" });
  const ten = px(on, 10), pixel = on.eval("return ns.Theme.Pixel(UIParent)");
  expect(ringOf(on, 'ns.Theme.Panel(CreateFrame("Frame", nil, UIParent), { shadow = true })', "Shadow"), "on: one texture, 16-pixel margins, 10 units out on every side").toEqual([1, [16, 16, 16, 16], -ten, ten]);
  expect(on.eval("local g for _, w in ipairs(__wfgStub.frames) do if (w.__texture or ''):find('Shadow$') and w.__gradient then g = w.__gradient end end return { g[1], g[2][4], g[3][4] }"), "lit from above: strong at its bottom, faint at its top").toEqual(["VERTICAL", 0.75, 0.25]);
  on.eval('__g = CreateFrame("Frame", nil, UIParent) __glow = ns.Theme.Glow(__g, 6) ns.Theme.SizeGlow(__glow, __g, 2) ns.Theme.ShowGlow(__glow, true)');
  expect([ringOf(on, "__g", "Glow"), on.eval("return __glow[1]:IsShown()")], "a glow is one texture too, sized to whole pixels and shown").toEqual([[1, [16, 16, 16, 16], -2 * pixel, 2 * pixel], true]);
  on.eval('__old = CreateFrame("Frame", nil, UIParent) local real = __old.CreateTexture __old.CreateTexture = function(...) local t = real(...) t.SetTextureSliceMargins = false return t end ns.Theme.Panel(__old, { shadow = true })');
  expect(ringOf(on, "__old", "Shadow")[0], "a client that can't slice gets the eight pieces").toBe(8);
});

// A painted frame's fill (the white BACKGROUND texture over it): { its colour, its gradient or false }.
const fillOf = (addon, lua) => addon.eval(`local f = ${lua}
  for _, r in ipairs({ f:GetRegions() }) do if r.__layer == "BACKGROUND" and r.__texture == ns.Theme.WHITE and r.__points.BOTTOMRIGHT then return { r.__vertexColor, r.__gradient or false } end end`);

it("panel gradient (#259): off by default; /vg gradient runs a floating window's fill a shade lighter toward the top, at once", () => {
  const addon = loggedIn('__win = ns.Theme.Panel(CreateFrame("Frame", nil, UIParent), { shadow = true }) __flat = ns.Theme.Panel(CreateFrame("Frame", nil, UIParent))');
  // The gradient shades only a square fill (the corner pieces can't follow it).
  squareCorners(addon);
  expect(fillOf(addon, "__win")[1], "off by default: one colour").toBe(false);
  addon.slash("gradient");
  const [base, gradient] = fillOf(addon, "__win");
  const [orientation, bottom, top] = gradient;
  expect([orientation, bottom[3], top[3], chatHas(addon, /Panel gradient on/)], "on at once: VERTICAL (bottom to top), the fill's alpha kept at both ends").toEqual(["VERTICAL", base[3], base[3], true]);
  // A colour's rough brightness (r + g + b).
  const lum = (c) => c[0] + c[1] + c[2];
  expect([lum(bottom) < lum(base), lum(base) < lum(top), [0, 1, 2].every((i) => top[i] - bottom[i] < 0.025)], "darker at the bottom, lighter at the top, and only a shade apart (under 7 of 255 levels)").toEqual([true, true, true]);
  expect(fillOf(addon, "__flat")[1], "a panel that isn't a floating window stays flat").toBe(false);
  addon.eval('__asked = ns.Theme.Panel(CreateFrame("Frame", nil, UIParent), { gradient = true })');
  expect(fillOf(addon, "__asked")[1][0], "unless it asks for the gradient").toBe("VERTICAL");
  addon.slash("gradient off");
  expect([fillOf(addon, "__win")[1], addon.eval("return ns.Theme.Settings().panelGradient"), chatHas(addon, /Panel gradient off/)], "off again: one colour, saved").toEqual([false, false, true]);
});

it("icon crop (#259): the bevel off every edge of a square slot; a slot that isn't square crops its long axis further", () => {
  const addon = loggedIn();
  // The tex coords T.Crop gives a texture for a slot of w by h (nil: unknown).
  const crop = (w, h) => addon.eval(`return ns.Theme.Crop(UIParent:CreateTexture(), ${w}, ${h}).__texCoord`);
  expect([crop("nil", "nil"), crop(30, 30), crop(0, 20)], "square or unknown: 0.08 to 0.92 both ways").toEqual([[0.08, 0.92, 0.08, 0.92], [0.08, 0.92, 0.08, 0.92], [0.08, 0.92, 0.08, 0.92]]);
  const wide = crop(40, 20), tall = crop(20, 40);
  expect([wide[0], wide[1], wide[2], wide[3]].map((v) => +v.toFixed(6)), "twice as wide: the height keeps half as much").toEqual([0.08, 0.92, 0.29, 0.71]);
  expect([tall[0], tall[1], tall[2], tall[3]].map((v) => +v.toFixed(6)), "twice as tall: the width does").toEqual([0.29, 0.71, 0.08, 0.92]);
});

it("state colors and Color assist (#235): states off the red-green axis; the switch moves reactions to blue, yellow and vermilion", () => {
  const addon = loggedIn(CLICK_LUA);
  // A token's color as rrggbb.
  const hex = (name) => addon.eval(`return ns.Theme.Hex("${name}")`).slice(2);
  expect(["good", "warn", "bad"].map(hex), "good, warn and bad").toEqual(["3fbf9a", "f0b43c", "e8663f"]);
  expect(addon.eval("return ns.Theme.STATE_GLYPHS"), "each with a glyph where it stands alone").toEqual({ good: "Check", warn: "Warn", bad: "Close" });
  addon.world.setUnit("target", { name: "TEST-ONLY Wolf", hp: 1, maxhp: 1, reaction: 2 });
  // The target's health bar color as rrggbb.
  const bar = () => addon.eval(`local r, g, b = ns.GetModule("UnitFrames").HealthColor("target") return string.format("%02x%02x%02x", r * 255 + 0.5, g * 255 + 0.5, b * 255 + 0.5)`);
  expect([["friendly", "neutral", "hostile"].map(hex), bar()], "off by default: the usual reactions").toEqual([["4db86a", "e0c24e", "cc4b45"], "cc4b45"]);
  addon.slash("");
  addon.eval('__click("General")');
  expect(addon.eval('return __click("Safer colours")') !== false, "the switch is under General, Look").toBe(true);
  expect([addon.eval("return ns.Theme.Settings().colorAssist"), ["friendly", "neutral", "hostile"].map(hex), bar()], "on: friendly blue, neutral yellow, hostile vermilion, health bars too").toEqual([true, ["4a9be8", "e8d25a", "e0663a"], "e0663a"]);
  expect(hex("bad"), "other colors stay as they are").toBe("e8663f");
});

// The visible textures under a frame (on it, or on a frame of its own such as the brackets' holder) that use a given art file.
const artShown = (addon, frame, art) => addon.eval(`local n = 0 for _, w in ipairs(__wfgStub.frames) do
  local on = w.__parent == ${frame} or (w.__parent and w.__parent:GetParent() == ${frame})
  if w.__kind == "Texture" and on and w:IsShown() and tostring(w.__texture):find("${art}") then n = n + 1 end end return n`);

it("ornaments (#238): off by default; /vg ornaments puts a rule on the options window and brackets on the quest log and setup, in the accent's dim variant", () => {
  const addon = loggedIn("", { firstRun: true });
  addon.eval('ns.Options.Show("general") ns.GetModule("QuestLog").Toggle()');
  // How many ornament pieces each window shows: the options rule motif, the quest log and setup brackets.
  const shown = () => [artShown(addon, "Vanguard_Options.header", "OrnamentRule"), artShown(addon, "Vanguard_QuestLog", "OrnamentCorner"), artShown(addon, "Vanguard_Setup", "OrnamentCorner")];
  expect(shown(), "off by default: nothing drawn").toEqual([0, 0, 0]);
  addon.slash("ornaments");
  expect([shown(), chatHas(addon, /Window ornaments on/)], "on at once: the rule motif, four brackets each").toEqual([[1, 4, 4], true]);
  const dim = tok(addon, "accentDim");
  expect(addon.eval(`for _, w in ipairs(__wfgStub.frames) do if w.__parent and w.__parent:GetParent() == Vanguard_QuestLog and tostring(w.__texture):find("OrnamentCorner") then return w.__vertexColor end end`).slice(0, 3), "tinted in the accent's dim variant").toEqual(dim.slice(0, 3));
  addon.eval('ns.Theme.Ornament(Vanguard_QuestLog, "corners")');
  expect(artShown(addon, "Vanguard_QuestLog", "OrnamentCorner"), "asking again adds nothing").toBe(4);
  addon.eval('ns.Theme.Settings().accent = { 0.2, 0.9, 0.4 } ns.Theme.Refresh()');
  expect(addon.eval(`for _, w in ipairs(__wfgStub.frames) do if w.__parent and w.__parent:GetParent() == Vanguard_QuestLog and tostring(w.__texture):find("OrnamentCorner") then return w.__vertexColor end end`)[1], "follows the accent").not.toBeCloseTo(dim[0], 2);
  addon.slash("ornaments off");
  expect([shown(), chatHas(addon, /Window ornaments off/)]).toEqual([[0, 0, 0], true]);
});

// A cue ring on a frame the HUD look does not shape is still the soft glow: made once, tinted with its token, and
// T.CueColor colours every piece of it.
it("cue rings: a frame without a HUD role gets the glow ring, made once and coloured as one", () => {
  const addon = loggedIn();
  const out = addon.eval(`local T = ns.Theme
    local f = CreateFrame("Frame", nil, UIParent) f:SetSize(100, 40) f:SetPoint("CENTER")
    local ring = T.CueRing(f, "edge", "accent", 6)
    local same = T.CueRing(f, "edge", "accent", 6) == ring
    T.CueColor(ring, 0.1, 0.2, 0.3, 0.4)
    local coloured = #ring > 0
    for _, tex in ipairs(ring) do local c = tex.__vertexColor if not (c and c[1] == 0.1 and c[4] == 0.4) then coloured = false end end
    return { #ring > 0, same, coloured }`);
  expect(out, "a list of glow pieces, the same list again, every piece coloured").toEqual([true, true, true]);
});

// A game window's frame level can be secret (the client's own code may have set it from one): the brackets' holder
// must not do arithmetic on it. TEST-ONLY: the test window stands in for a game window.
it("ornaments: a window whose frame level the client hides still gets its brackets, and nothing raises", () => {
  const addon = loggedIn("", { firstRun: true });
  addon.slash("ornaments");
  const out = addon.eval(`local f = CreateFrame("Frame", "TestHiddenLevelWindow", UIParent)
    f:SetSize(300, 200) f:SetPoint("CENTER")
    f.GetFrameLevel = function() return __wfgWorld.secret(5) end
    local ok = pcall(ns.Theme.Ornament, f, "corners")
    return { ok, #ns.errors }`);
  expect(out, "no raise, nothing reported").toEqual([true, 0]);
  expect(artShown(addon, "TestHiddenLevelWindow", "OrnamentCorner"), "four brackets drawn").toBe(4);
});

it("ornaments (H1): High contrast shows no ornament even with Window ornaments on, and they come back with another variant", () => {
  const addon = loggedIn("", { firstRun: true });
  addon.eval('ns.Options.Show("general") ns.GetModule("QuestLog").Toggle()');
  // The ornament pieces shown on the options window (rule) and the quest log (brackets).
  const shown = () => [artShown(addon, "Vanguard_Options.header", "OrnamentRule"), artShown(addon, "Vanguard_QuestLog", "OrnamentCorner")];
  addon.slash("ornaments");
  addon.slash("variant contrast");
  expect(shown(), "ornaments setting on, High contrast: none drawn").toEqual([0, 0]);
  addon.slash("variant midnight");
  expect(shown(), "another variant: the rule and the brackets are back").toEqual([1, 4]);
});

it("ornaments (A1): each corner has its own bracket file, and the 64-texel bake comes in from 1.5 screen pixels per unit", () => {
  const addon = loggedIn("GetPhysicalScreenSize = function() return 1920, 1080 end", { firstRun: true });
  addon.eval('ns.GetModule("QuestLog").Toggle()');
  addon.slash("ornaments");
  // The bracket files the quest log shows, sorted.
  const files = () => addon.eval(`local out = {}
    for _, w in ipairs(__wfgStub.frames) do
      if w.__kind == "Texture" and w.__parent and w.__parent:GetParent() == Vanguard_QuestLog and w:IsShown() and tostring(w.__texture):find("OrnamentCorner") then out[#out + 1] = tostring(w.__texture):match("OrnamentCorner%d+%a+") end
    end
    table.sort(out) return out`);
  addon.eval("UIParent:SetScale(0.71)");
  addon.eval("ns.Theme.Refresh()");
  expect(files(), "about 1 pixel per unit: the 32-texel bake, one file for each corner").toEqual(["OrnamentCorner32BL", "OrnamentCorner32BR", "OrnamentCorner32TL", "OrnamentCorner32TR"]);
  addon.eval("GetPhysicalScreenSize = function() return 2560, 1440 end UIParent:SetScale(1)");
  addon.fire("DISPLAY_SIZE_CHANGED");
  addon.update(0.1);
  expect(files(), "2560 x 1440 at scale 1 is 1.9 pixels per unit: the 64-texel bake comes in without a reload").toEqual(["OrnamentCorner64BL", "OrnamentCorner64BR", "OrnamentCorner64TL", "OrnamentCorner64TR"]);
});

it("ornaments: every Vanguard window and every game window Vanguard skins gets the corner brackets, on its panel's corners and above its content; parts of a window and pad-less boxes get none", () => {
  const addon = loggedIn(`${WINDOWS_ENV} __window("MerchantFrame") MerchantFrame:Hide()`, { firstRun: true });
  addon.slash("ornaments");
  addon.eval(`MerchantFrame:Show()
    __part = CreateFrame("Frame", nil, MerchantFrame) ns.GetModule("Windows").Skin(__part)
    __box = CreateFrame("Frame", nil, UIParent) ns.GetModule("Windows").Skin(__box, 0)`);
  addon.eval('ns.GetModule("QuestLog").Toggle()');
  const counts = ["MerchantFrame", "__part", "__box", "Vanguard_QuestLog"].map((f) => artShown(addon, f, "OrnamentCorner"));
  expect(counts, "the merchant window and Vanguard's quest log (its brackets come with its window title): four each; a part of a window and a pad-less box: none").toEqual([4, 0, 0, 4]);
  // The brackets' holder on the merchant window: its top-left offset (the panel's pad out past the window) and how far above the window it sits.
  const holder = addon.eval(`for _, w in ipairs(__wfgStub.frames) do
      if w.__kind == "Texture" and w.__parent and w.__parent:GetParent() == MerchantFrame and tostring(w.__texture):find("OrnamentCorner") then
        local h = w.__parent return { h.__points.TOPLEFT.x, h.__points.TOPLEFT.y, h:GetFrameLevel() - MerchantFrame:GetFrameLevel() }
      end
    end`);
  expect(holder, "over the panel (12 units out past the window) and 20 levels above it").toEqual([-12, 12, 20]);
});

it("ornaments (A2): the rule's motif is a 64 x 16 diamond between two lines that stop at its tips, drawn on the header so the header never hides it, and its 128-texel bake comes in from 1.5 screen pixels per unit", () => {
  const addon = loggedIn("GetPhysicalScreenSize = function() return 1920, 1080 end", { firstRun: true });
  addon.eval('ns.Options.Show("general")');
  addon.slash("ornaments");
  // The options window's rule motif (its file, width and height) and where the lines stop beside it (units from the middle).
  const motif = () => addon.eval(`local m, left, right
    for _, w in ipairs(__wfgStub.frames) do
      if w.__kind == "Texture" and w.__parent == Vanguard_Options.header and w:IsShown() then
        local p = w.__points or {}
        if tostring(w.__texture):find("OrnamentRule") then m = w end
        if p.BOTTOMRIGHT and p.BOTTOMRIGHT.rel == Vanguard_Options.header and p.BOTTOMRIGHT.relPoint == "BOTTOM" then left = p.BOTTOMRIGHT.x end
        if p.BOTTOMLEFT and p.BOTTOMLEFT.rel == Vanguard_Options.header and p.BOTTOMLEFT.relPoint == "BOTTOM" then right = p.BOTTOMLEFT.x end
      end
    end
    return { tostring(m.__texture):match("OrnamentRule%d+"), m.__width, m.__height, left, right }`);
  addon.eval("UIParent:SetScale(0.71)");
  addon.eval("ns.Theme.Refresh()");
  expect(motif(), "about 1 pixel per unit: the 64-texel bake, 64 x 16 units, the lines stopping 30 units either side of the middle").toEqual(["OrnamentRule64", 64, 16, -30, 30]);
  addon.eval("GetPhysicalScreenSize = function() return 2560, 1440 end UIParent:SetScale(1)");
  addon.fire("DISPLAY_SIZE_CHANGED");
  addon.update(0.1);
  expect(motif()[0], "1.9 pixels per unit: the 128-texel bake comes in without a reload").toBe("OrnamentRule128");
});

it("T.BarColor (14th hunt M6-4): a bar follows the accent and the variant, one recoloured by hand is left alone and forgotten", () => {
  const addon = loggedIn("");
  addon.eval(`local T = ns.Theme
    __bar, __hand, __dark = CreateFrame("StatusBar", nil, UIParent), CreateFrame("StatusBar", nil, UIParent), CreateFrame("StatusBar", nil, UIParent)
    T.BarColor(__bar, "accentDim") T.BarColor(__hand, "accentDim") T.BarColor(__dark, "darkBar")
    __hand:SetStatusBarColor(0.9, 0.1, 0.1, 1)
    T.Settings().accent = { 0.2, 0.9, 0.4 } T.Refresh()`);
  const dim = tok(addon, "accentDim");
  // A bar's fill colour (r, g, b, a) from its global name.
  const color = (name) => addon.eval(`return { _G.${name}:GetStatusBarColor() }`);
  expect(color("__bar").slice(0, 3), "the bar took the new dim accent").toEqual(dim.slice(0, 3));
  expect(color("__hand"), "the bar recoloured by hand kept its colour").toEqual([0.9, 0.1, 0.1, 1]);
  expect(color("__dark").slice(0, 3), "a bar of a fixed token is unchanged").toEqual(tok(addon, "darkBar").slice(0, 3));
  addon.eval('ns.Theme.Settings().accent = { 0.9, 0.2, 0.2 } ns.Theme.Refresh()');
  expect(color("__hand"), "and was forgotten, so a second change leaves it alone too").toEqual([0.9, 0.1, 0.1, 1]);
  expect(color("__bar").slice(0, 3), "the other bar follows again").toEqual(tok(addon, "accentDim").slice(0, 3));
  expect(addon.eval("ns.Theme.BarColor({ SetStatusBarColor = function() end }, 'accent') ns.Theme.Refresh() return #ns.errors"), "a bar that cannot say its colour is dropped, not an error").toBe(0);
});

// The border thickness of a painted frame, in screen pixels: its thickest thin BORDER-layer line (the sheen is one pixel).
const edgeThickness = (addon, name) => addon.eval(`local f = ${name} local least
  for _, r in ipairs({ f:GetRegions() }) do
    local w, h = r:GetWidth(), r:GetHeight()
    local t = r.__layer == "BORDER" and (w > 0 and h > 0 and math.min(w, h) or math.max(w, h))
    if t and t > 0 and t < 10 and (not least or t > least) then least = t end
  end
  return least and least / ns.Theme.Pixel(f)`);

it("Safer colours (#235): dispel colours stay apart, and the game's colour-blind mode turns them on unless the follow switch is off", () => {
  const addon = loggedIn("");
  // A token's colour as rrggbb.
  const hex = (name) => addon.eval(`return ns.Theme.Hex("${name}")`).slice(2);
  // The state of the game's colour-blind CVar, forgetting what was read before.
  const gameMode = (v) => addon.eval(`SetCVar("colorblindMode", "${v}") ns.Theme.gameColorBlind = nil`);
  const types = ["magic", "curse", "disease", "poison"];
  expect([types.map(hex), hex("hostile")], "off: the usual dispel colours and reactions").toEqual([["3c8cf0", "9a55e0", "b08a3a", "3fa34d"], "cc4b45"]);
  gameMode("1");
  expect([addon.eval("return ns.Theme.ColorAssist()"), types.map(hex), hex("hostile")], "game mode on: Safer colours, dispel types included").toEqual([true, ["2f7fe0", "d86ac0", "e8b030", "7ad0b0"], "e0663a"]);
  addon.eval("ns.Theme.Settings().colorAssistGame = false");
  expect([addon.eval("return ns.Theme.ColorAssist()"), hex("hostile")], "the follow switch off: the game's mode is ignored").toEqual([false, "cc4b45"]);
  addon.eval("ns.Theme.Settings().colorAssist = true");
  expect(addon.eval("return ns.Theme.ColorAssist()"), "the switch on: Safer colours whatever the game says").toBe(true);
  addon.eval("ns.Theme.Settings().colorAssist = false ns.Theme.Settings().colorAssistGame = true");
  gameMode("0");
  expect(addon.eval("return ns.Theme.ColorAssist()"), "game mode off: nothing changes").toBe(false);
  addon.eval("GetCVar = function() error('no such CVar') end ns.Theme.gameColorBlind = nil");
  expect(addon.eval("return ns.Theme.ColorAssist()"), "a client without that CVar: off").toBe(false);
});

it("theme variants (#237): default unchanged; High contrast and Vellum and ink swap surface and text tokens, repaint at once and ride the profile", () => {
  const addon = loggedIn('__win = ns.Theme.Panel(CreateFrame("Frame", nil, UIParent), { shadow = true }) __ring = ns.Theme.Panel(CreateFrame("Frame", nil, UIParent), { accent = true })', { savedVariables: SQUARE_SAVED });
  const base = { text: tok(addon, "text"), panel: tok(addon, "panel"), hostile: tok(addon, "hostile") };
  expect([addon.eval("return ns.Theme.Variant()"), addon.eval("return ns.Theme.Settings().variant"), edgeThickness(addon, "__ring")], "off by default: no variant, a 1 px accent border").toEqual([null, "default", 1]);
  addon.slash("variant contrast");
  expect([tok(addon, "text").slice(0, 3), tok(addon, "panel"), tok(addon, "sheen")[3], chatHas(addon, /Theme variant: High contrast/)], "white text, an opaque panel, no sheen").toEqual([[1, 1, 1], [10 / 255, 11 / 255, 14 / 255, 1], 0, true]);
  expect([tok(addon, "hostile"), edgeThickness(addon, "__ring")], "Color assist on with it, and a 2 px accent ring").toEqual([addon.eval("return { ns.Theme.RGB('hostile') }"), 2]);
  expect(tok(addon, "hostile")[0], "the reaction colors are the assist set").not.toBeCloseTo(base.hostile[0], 3);
  expect(fillOf(addon, "__win")[0].slice(0, 3), "a painted window follows at once").toEqual(tok(addon, "panel").slice(0, 3));
  addon.slash("gradient on");
  expect(fillOf(addon, "__win")[1], "no gradient, even with the setting on").toBe(false);
  addon.slash("gradient off");
  addon.slash("variant vellum");
  expect([tok(addon, "text").slice(0, 3), tok(addon, "raised").slice(0, 3), tok(addon, "hostile")[0] === base.hostile[0], edgeThickness(addon, "__ring")], "warm text and raised, normal reactions, a 1 px border").toEqual([[239 / 255, 230 / 255, 210 / 255], [36 / 255, 31 / 255, 25 / 255], true, 1]);
  expect(addon.eval("return VanguardDB.profiles.Default.theme.variant"), "kept in the profile").toBe("vellum");
  addon.slash("variant nope");
  expect([chatHas(addon, /Usage: \/vg variant/), addon.eval("return ns.Theme.Settings().variant")], "a bad name shows usage and changes nothing").toEqual([true, "vellum"]);
  addon.slash("variant");
  addon.slash("variant default");
  expect([tok(addon, "text"), tok(addon, "panel"), chatHas(addon, /Theme variant: Slate and brass/)], "back to the default look").toEqual([base.text, base.panel, true]);
  addon.slash("variant contrast");
  addon.slash("theme reset");
  expect(addon.eval("return ns.Theme.Variant()"), "Reset theme clears it").toBeNull();
});

it("SLUG text (#239): off by default; /vg slug adds the SLUG flag to outlined world text only, at once", () => {
  const addon = loggedIn('__world = UIParent:CreateFontString() ns.Theme.Text(__world, "world") __plain = UIParent:CreateFontString() ns.Theme.Text(__plain, "label")');
  // The font flags set on a test font string.
  const flags = (name) => addon.eval(`return ${name}.__font[3]`);
  expect([flags("__world"), flags("__plain")], "off by default").toEqual(["OUTLINE", ""]);
  addon.slash("slug");
  expect([flags("__world"), flags("__plain"), chatHas(addon, /SLUG text on/)], "world text gains SLUG, panel text does not").toEqual(["OUTLINE,SLUG", "", true]);
  expect(addon.eval('return ns.Theme.FontFlags(nil, true), ns.Theme.FontFlags("", true)'), "with no flags it is just SLUG").toBe("SLUG");
  addon.slash("slug off");
  expect([flags("__world"), addon.eval("return ns.Theme.Settings().slugText"), chatHas(addon, /SLUG text off/)]).toEqual(["OUTLINE", false, true]);
});

it("sized icons (#232): off by default; /vg icons makes T.Icon pick the baked size for a sized icon, and only for one", () => {
  const addon = loggedIn("");
  // The path T.Icon gives for a name and a size.
  const icon = (args) => addon.eval(`return ns.Theme.Icon(${args})`);
  expect([icon('"Quests", 20'), icon('"Quests"')], "off: the plain file").toEqual([expect.stringMatching(/Icons\\Quests$/), expect.stringMatching(/Icons\\Quests$/)]);
  addon.slash("icons");
  expect(chatHas(addon, /Sized icons on after a \/reload/)).toBe(true);
  expect([icon('"Quests", 20'), icon('"Quests", 18'), icon('"Quests", 40'), icon('"Quests"')], "on: the size at or above, the largest past the top, the plain file with no size").toEqual([expect.stringMatching(/Quests20$/), expect.stringMatching(/Quests20$/), expect.stringMatching(/Quests32$/), expect.stringMatching(/Quests$/)]);
  expect(icon('"LogoMark", 20'), "an icon with no sized copy stays plain").toMatch(/LogoMark$/);
  addon.slash("icons maybe");
  expect(chatHas(addon, /Usage: \/vg icons/), "a typo keeps the setting and shows the usage").toBe(true);
  addon.slash("icons off");
  expect([addon.eval("return ns.Theme.Settings().sizedIcons"), chatHas(addon, /Sized icons off/)]).toEqual([false, true]);
});

it("classic look (#218): a variant with a bronze border, gold-cream text and the window ornaments on without their setting", () => {
  const addon = loggedIn("", { firstRun: true });
  addon.eval('ns.GetModule("QuestLog").Toggle() __win = ns.Theme.Panel(CreateFrame("Frame", nil, UIParent), { shadow = true })');
  // The colour of the test window's border.
  const edge = () => addon.eval(`for _, w in ipairs(__wfgStub.frames) do if w.__parent == __win and w.__layer == "BORDER" and w.__vertexColor then return w.__vertexColor end end`);
  const base = edge();
  expect(artShown(addon, "Vanguard_QuestLog", "OrnamentCorner"), "off by default").toBe(0);
  addon.slash("variant classic");
  expect([tok(addon, "text").slice(0, 3), chatHas(addon, /Theme variant: Classic look/)], "gold-cream text").toEqual([[242 / 255, 226 / 255, 182 / 255], true]);
  expect([edge()[2] < edge()[0], edge()[0] > base[0], artShown(addon, "Vanguard_QuestLog", "OrnamentCorner")], "a bronze border (warm, not black) and the brackets on").toEqual([true, true, 4]);
  addon.slash("variant default");
  expect([edge()[0], artShown(addon, "Vanguard_QuestLog", "OrnamentCorner")], "back to the black border, no brackets").toEqual([base[0], 0]);
});

it("more variants: Midnight, Obsidian, Moss and Ash and ember swap surfaces and text, and every variant keeps its text tiers readable", () => {
  const addon = loggedIn();
  const base = { text: tok(addon, "text"), edge: tok(addon, "edge") };
  addon.slash("variant midnight");
  expect([tok(addon, "panel").slice(0, 3), chatHas(addon, /Theme variant: Midnight/)], "navy-black panels").toEqual([[13 / 255, 18 / 255, 32 / 255], true]);
  addon.slash("variant obsidian");
  expect([tok(addon, "panel")[0] === tok(addon, "panel")[2], tok(addon, "edge")[0] > base.edge[0]], "a neutral grey and a lighter edge").toEqual([true, true]);
  addon.slash("variant moss");
  expect(tok(addon, "panel")[1] > tok(addon, "panel")[0], "green leads").toBe(true);
  addon.slash("variant ember");
  expect([tok(addon, "divider")[0] > tok(addon, "divider")[2], chatHas(addon, /Theme variant: Ash and ember/)], "a rust divider").toEqual([true, true]);
  for (const name of addon.eval("return ns.Theme.VARIANT_ORDER")) {
    addon.slash(`variant ${name}`);
    expect(["text", "text2", "muted"].map((n) => contrast(addon, n) >= 4.5), `${name}: text, text2 and muted clear 4.5:1`).toEqual([true, true, true]);
  }
  expect(addon.eval("return #ns.Theme.VARIANT_ORDER"), "eight entries, default included").toBe(8);
  addon.slash("variant default");
  expect(tok(addon, "text"), "back to the default").toEqual(base.text);
});

// Whether a frame has a visible texture of a Media/Textures file, and how many.
const artCount = (addon, name, art) => addon.eval(`local n = 0 for _, r in ipairs({ ${name}:GetRegions() }) do if tostring(r.__texture):find("${art}") and r:IsShown() then n = n + 1 end end return n`);

it("a removed variant (Frost): /vg variant frost is refused, and a profile that saved it comes back on the default look", () => {
  const addon = loggedIn(undefined, { savedVariables: 'VanguardDB = { profiles = { Default = { theme = { variant = "frost" } } } }' });
  expect([addon.eval("return ns.Theme.Settings().variant"), addon.eval("return ns.Theme.VARIANTS.frost == nil"), tok(addon, "text").slice(0, 3)], "the saved frost is migrated away; the default text colour").toEqual(["default", true, [232 / 255, 234 / 255, 238 / 255]]);
  addon.slash("variant frost");
  expect([chatHas(addon, /Usage: \/vg variant default\|\|contrast\|\|vellum\|\|classic\|\|midnight\|\|obsidian\|\|moss\|\|ember$/), addon.eval("return ns.Theme.Settings().variant")], "refused, and the setting is left alone").toEqual([true, "default"]);
  expect(addon.eval("return ns.Theme.VARIANT_ORDER")).toEqual(["default", "contrast", "vellum", "classic", "midnight", "obsidian", "moss", "ember"]);
});

// The harness draws 1.41 screen pixels a unit, so the radius scale in units (8 a window, 6 a card, 4 a control; style
// guide review finding 4) lands on the 12, 8 and 6 px bakes.
it("rounded corners: on by default at the style guide's radius scale in units (8 on a window, 6 on a card, 4 on a button), the fill and lines pulled in; /vg corners square hides it all and rounded brings it back", () => {
  const addon = loggedIn('__win = ns.Theme.Panel(CreateFrame("Frame", nil, UIParent), { shadow = true }) __card = ns.Theme.Panel(CreateFrame("Frame", nil, UIParent), { raised = true }) __btn = ns.Theme.Button(CreateFrame("Button", nil, UIParent)) __bar = ns.Theme.Panel(CreateFrame("StatusBar", nil, UIParent)) __bare = ns.Theme.Panel(CreateFrame("Frame", nil, UIParent), { noBorder = true }) __icon = ns.Theme.Panel(CreateFrame("Frame", nil, UIParent), { noBg = true, size = "square" })');
  const r = addon.eval("return 12 * ns.Theme.Pixel(__win)");
  expect([addon.eval("return ns.Theme.Settings().corners"), artCount(addon, "__win", "CornerLine12"), artCount(addon, "__win", "CornerFill")], "rounded by default: four 12 px arcs (8 units) and four discs on a window").toEqual(["rounded", 4, 4]);
  expect([artCount(addon, "__card", "CornerLine8"), artCount(addon, "__btn", "CornerLine6"), artCount(addon, "__bar", "CornerLine"), artCount(addon, "__bare", "CornerLine"), artCount(addon, "__bare", "CornerFill"), artCount(addon, "__icon", "CornerLine")], "a card's 8 px arcs (6 units), a button's 6 (4 units); a status bar and an icon's edge stay square; a borderless panel rounds only its fill").toEqual([4, 4, 0, 0, 4, 0]);
  expect([addon.eval('return ns.Theme.CornerAt(__card, "TOPLEFT") / ns.Theme.Pixel(__card)'), addon.eval('return ns.Theme.CornerAt(__btn, "TOPLEFT") / ns.Theme.Pixel(__btn)')], "8 and 6 screen pixels").toEqual([8, 6]);
  const corner = addon.eval(`for _, t in ipairs({ __win:GetRegions() }) do if tostring(t.__texture):find("CornerLine") and t.__points.TOPRIGHT then return { t:GetWidth(), t.__texCoord } end end`);
  expect(corner, "an r square, flipped for its corner").toEqual([r, [1, 0, 0, 1]]);
  const top = addon.eval(`for _, t in ipairs({ __win:GetRegions() }) do if t.__layer == "BORDER" and t.__points.TOPLEFT and t.__points.TOPRIGHT and t:GetHeight() == ns.Theme.Pixel(__win) then return { t.__points.TOPLEFT.x, t.__points.TOPRIGHT.x } end end`);
  expect(top, "the top edge stops r short of each corner").toEqual([r, -r]);
  expect(fillOf(addon, "__win")[0].slice(0, 3), "the fill keeps the panel colour").toEqual(tok(addon, "panel").slice(0, 3));
  expect(addon.eval("local f = __win for _, t in ipairs({ f:GetRegions() }) do if t.__layer == 'BACKGROUND' and t.__texture == ns.Theme.WHITE and t.__points.BOTTOMRIGHT then return t.__points.TOPLEFT.x end end"), "the main fill is pulled in r").toBe(r);
  addon.slash("gradient on");
  expect(fillOf(addon, "__win")[1], "no gradient while rounded (the corner pieces can't follow it)").toBe(false);
  addon.slash("gradient off");
  addon.slash("corners oval");
  expect([chatHas(addon, /Usage: \/vg corners/), addon.eval("return ns.Theme.Settings().corners")], "a bad name shows usage").toEqual([true, "rounded"]);
  addon.slash("corners");
  addon.slash("corners square");
  expect([artCount(addon, "__win", "CornerLine"), artCount(addon, "__win", "CornerFill"), artCount(addon, "__btn", "CornerLine"), addon.eval("local f = __win for _, t in ipairs({ f:GetRegions() }) do if t.__layer == 'BACKGROUND' and t.__texture == ns.Theme.WHITE and t.__points.BOTTOMRIGHT then return t.__points.TOPLEFT.x end end")], "square: the panels' art hidden and the fill back to the corners; a button, a control, keeps its 4 px arcs").toEqual([0, 0, 4, 0]);
  expect(addon.eval("return VanguardDB.profiles.Default.theme.corners"), "kept in the profile").toBe("square");
  addon.slash("corners rounded");
  expect([artCount(addon, "__win", "CornerLine12"), chatHas(addon, /Corners: rounded/)], "rounded again").toEqual([4, true]);
});

it("rounded corners: a profile saved before the move holds square, and comes over to rounded once; a Square picked after stays", () => {
  const addon = loggedIn(undefined, { savedVariables: 'VanguardDB = { profiles = { Default = { theme = { corners = "square" } } } }' });
  expect([addon.eval("return ns.Theme.Settings().corners"), addon.eval("return VanguardDB.profiles.Default.theme.roundedDefault")], "moved to rounded, and marked").toEqual(["rounded", true]);
  expect(addon.eval('local t = { corners = "square", roundedDefault = true } ns.MigrateTable("theme", t) return t.corners'), "a Square picked after the move is never undone").toBe("square");
});

it("H66-v-13 rounded corners: an edit box rounds with the buttons and dropdowns beside it, whatever the panels' corners setting", () => {
  const addon = loggedIn('__box = ns.Theme.EditBox(CreateFrame("EditBox", nil, UIParent)) __box:SetSize(120, 20)');
  // The box's top-left corner look and its bottom-right corner's size.
  const looks = () => addon.eval('return { tostring(ns.Theme.CornerLook(__box, "TOPLEFT")), ns.Theme.CornerAt(__box, "BOTTOMRIGHT") }');
  const arc = ["rounded", addon.eval("return ns.Theme.ControlRadius(__box)")];
  expect(looks(), "a control's arc (4 units at the nearest bake) on every corner with the panels square (the default)").toEqual(arc);
  addon.slash("corners rounded");
  expect(looks(), "and with them rounded").toEqual(arc);
  expect(isTok(addon, borderOf(addon, "__box"), "borderHi"), "an input's edge: borderHi (style guide review finding 1), not the black edge").toBe(true);
});

it("H66-v-14 rounded corners: a panel's opts.square corners (and the ends of its open sides) stay square; the others round", () => {
  const addon = loggedIn(`__bar = ns.Theme.Panel(CreateFrame("Frame", nil, UIParent), { raised = true, square = { BOTTOMLEFT = true, BOTTOMRIGHT = true } })
    __foot = ns.Theme.Panel(CreateFrame("Frame", nil, UIParent), { open = { bottom = true } }) __bar:SetSize(200, 30) __foot:SetSize(200, 30)`);
  addon.slash("corners rounded");
  // Which of a frame's four corners are rounded, in the order top left, top right, bottom left, bottom right.
  const rounded = (name) => addon.eval(`local out = {} for _, p in ipairs({ "TOPLEFT", "TOPRIGHT", "BOTTOMLEFT", "BOTTOMRIGHT" }) do out[#out + 1] = tostring(ns.Theme.CornerLook(${name}, p)) end return out`);
  expect(rounded("__bar"), "a header-like bar: round on top, square under").toEqual(["rounded", "rounded", "nil", "nil"]);
  expect(rounded("__foot"), "a panel open at its foot squares both foot corners").toEqual(["rounded", "rounded", "nil", "nil"]);
  addon.slash("corners square");
  expect(rounded("__bar"), "square look: nothing to square").toEqual(["nil", "nil", "nil", "nil"]);
});

// The masks on a texture: how many, and the first one's art, size, wrap and corner (TEST-ONLY reads).
const masks = (addon, region) => addon.eval(`local t = ${region} local m = t.__masks and t.__masks[1]
  return { n = t.__masks and #t.__masks or 0, art = m and tostring(m.__texture):match("[^\\\\/]+$") or "none", w = m and m:GetWidth() or 0, wrap = m and m.__wrap or {} }`);

it("shield corners: a shield frame's corners are cut on by default, its bars masked to the cut, and the switch puts it all back square", () => {
  const addon = loggedIn('__shield = ns.Theme.HudPanel(CreateFrame("Frame", nil, UIParent), { shield = true }) __shield:SetSize(200, 30) __plain = ns.Theme.HudPanel(CreateFrame("Frame", nil, UIParent)) __sb = CreateFrame("StatusBar", nil, __shield) __sb:SetStatusBarTexture(ns.Theme.WHITE) __sb:SetAllPoints() ns.Theme.ShieldMask(__shield, { __sb:GetStatusBarTexture() }, "TOP") ns.Theme.ShieldMask(__shield, { __sb:GetStatusBarTexture() }, "TOP") ns.Theme.ShieldMask(CreateFrame("Frame"), {}, "TOP")');
  squareCorners(addon);
  const cut = addon.eval("return ns.Theme.CORNER_CUT * ns.Theme.Pixel(__shield)");
  expect([artCount(addon, "__shield", "CornerCutLine"), artCount(addon, "__shield", "CornerCutFill"), artCount(addon, "__plain", "CornerCutLine")], "four cut lines and fills on the shield frame, none on a plain HUD panel").toEqual([4, 4, 0]);
  expect(masks(addon, "__sb:GetStatusBarTexture()"), "its bar is cut at its two top corners (asked twice, masked once), each mask clamped to white past it").toEqual({ n: 2, art: "CornerCutMask", w: cut, wrap: ["CLAMPTOWHITE", "CLAMPTOWHITE"] });
  addon.eval("for i = 1, 5 do ns.Theme.Refresh() ns.Theme.Settings().shield = i % 2 == 0 end ns.Theme.Settings().shield = true ns.Theme.Refresh()");
  expect(masks(addon, "__sb:GetStatusBarTexture()").n, "repaints and switching it off and on again never put a mask on twice (the client allows three)").toBe(2);
  addon.eval("ns.Theme.Settings().shield = false ns.Theme.Refresh()");
  expect([artCount(addon, "__shield", "CornerCutLine"), masks(addon, "__sb:GetStatusBarTexture()").n], "the switch off: square corners and no masks").toEqual([0, 0]);
  addon.eval('ns.Theme.Settings().shield = true ns.Theme.Settings().corners = "rounded" ns.Theme.Refresh()');
  expect([artCount(addon, "__shield", "CornerCutLine"), artCount(addon, "__plain", "CornerLine")], "with rounded corners on, the shield frame stays cut and the rest round").toEqual([4, 4]);
  addon.eval('ns.Theme.Settings().shield = false ns.Theme.Refresh()');
  expect([artCount(addon, "__shield", "CornerLine"), artCount(addon, "__shield", "CornerCutLine")], "and with the switch off it rounds like the rest").toEqual([4, 0]);
});

// The corner each mask on a texture sits on (TEST-ONLY read).
const maskCorners = (addon, region) => addon.eval(`local out = {} for i, m in ipairs(${region}.__masks or {}) do out[i] = next(m.__points) .. " " .. tostring(m.__texture):match("[^\\\\]+$") end table.sort(out) return out`);

it("shield corners: unit frames are shield frames, their health cut at the top and power at the bottom; cast bars stay square", () => {
  // On the Plain HUD look (a profile that kept it): under Shield the frames are points, not cuts (hudlook.test.mjs).
  const addon = loggedIn(UNITS_ENV + CLICK_LUA, { savedVariables: 'VanguardDB = { profiles = { Default = { theme = { hudLook = "plain" } } } }' });
  expect([artCount(addon, "Vanguard_player", "CornerCutLine"), artCount(addon, "Vanguard_CastBar_player", "CornerCutLine")], "the player frame is cut, its cast bar is not").toEqual([4, 0]);
  expect([maskCorners(addon, "Vanguard_player.health:GetStatusBarTexture()"), maskCorners(addon, "Vanguard_player.power.bg"), masks(addon, "Vanguard_CastBar_player:GetStatusBarTexture()").n], "health is cut at its top corners, power at its bottom ones, each corner with its own mask image (the client ignores a mask's tex coords), no more than two masks each")
    .toEqual([["TOPLEFT CornerCutMask", "TOPRIGHT CornerCutMaskTR"], ["BOTTOMLEFT CornerCutMaskBL", "BOTTOMRIGHT CornerCutMaskBR"], 0]);
  addon.eval("for _ = 1, 4 do ns.Theme.Refresh() end");
  expect(masks(addon, "Vanguard_player.health.bg").n, "repaints add none").toBe(2);
  addon.slash("");
  addon.eval('__click("Shield corners on unit frames")');
  expect([addon.eval("return VanguardDB.profiles.Default.theme.shield"), artCount(addon, "Vanguard_player", "CornerCutLine")], "the switch under Look turns them square at once").toEqual([false, 0]);
});

it("rounded corners: High contrast's 2 px ring rounds at twice the radius, and a reset returns to rounded", () => {
  const addon = loggedIn('__ring = ns.Theme.Panel(CreateFrame("Frame", nil, UIParent), { accent = true })');
  addon.slash("corners rounded");
  addon.slash("variant contrast");
  const px = addon.eval("return ns.Theme.Pixel(__ring)");
  expect(addon.eval(`for _, t in ipairs({ __ring:GetRegions() }) do if tostring(t.__texture):find("CornerLine") then return t:GetWidth() end end`) / px, "16 px arcs: a card's 8 at the harness's scale (6 units), twice").toBe(16);
  addon.slash("corners square");
  addon.slash("theme reset");
  expect(addon.eval("return ns.Theme.Settings().corners"), "reset gives rounded corners, the default").toBe("rounded");
});

// The WCAG contrast of `fg` over `bg`, both { r, g, b } with 0-1 channels (unrounded).
const ratioOf = (fg, bg) => (Math.max(lum(fg), lum(bg)) + 0.05) / (Math.min(lum(fg), lum(bg)) + 0.05);

// A colour `c` ({ r, g, b, a }) laid over an opaque ground.
const over = (c, ground) => ground.map((g, i) => c[i] * (c[3] ?? 1) + g * (1 - (c[3] ?? 1)));

// The panel's fill with a surface at `alpha` over it, over a world of one colour (what raised and inset sit on).
const surfaced = (addon, world, alpha) => over([1, 1, 1, alpha], over(tok(addon, "panel"), world));

// The worst contrast of a text tier on the panel, on an inset well (translucent, so it shows the surface a little)
// and on a raised button (opaque, so it hides the surface), with a surface at `alpha` over a world of one colour.
const worstOver = (addon, tier, world, alpha) => {
  const ground = surfaced(addon, world, alpha);
  const grounds = [ground, over(tok(addon, "inset"), ground), over(tok(addon, "raised"), ground)];
  return Math.min(...grounds.map((g) => ratioOf(tok(addon, tier), g)));
};

it("panel surfaces (M2): at the written alpha ceiling every variant's text tiers keep 4.5:1 over a dark world, and over a bright one but disabled", () => {
  const addon = loggedIn();
  const alpha = Math.round(SURFACE_MAX_ALPHA * 255) / 255;
  const failures = [];
  for (const name of addon.eval("return ns.Theme.VARIANT_ORDER")) {
    addon.slash(`variant ${name}`);
    for (const tier of ["text", "text2", "muted", "disabled"]) {
      if (worstOver(addon, tier, [0, 0, 0], alpha) < 4.5) failures.push(`${name} ${tier} over black`);
      if (tier !== "disabled" && worstOver(addon, tier, [1, 1, 1], alpha) < 4.5) failures.push(`${name} ${tier} over white`);
    }
  }
  expect(failures, "no tier under 4.5:1 on the panel, an inset well or a raised button").toEqual([]);
});

// WCAG contrast of an { r, g, b } colour against another.
const contrastOf = (a, b) => Math.round(((Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05)) * 10) / 10;

it("a variant switch recolours text drawn before it: with the options window open, Classic look leaves no text in the default look's grey", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Options.Show("general")');
  const before = [tok(addon, "text").slice(0, 3), tok(addon, "text2").slice(0, 3)];
  addon.slash("variant classic");
  // Every shown font string inside the options window: its text and colour.
  const texts = addon.eval(`local out = {}
    for _, w in ipairs(__wfgStub.frames) do
      if type(w.__text) == "string" and #w.__text > 0 and w.__textColor then
        local shown, inWin, f = true, false, w
        while f do if f.__shown == false then shown = false end if f == Vanguard_Options then inWin = true end f = f.__parent end
        if shown and inWin then out[#out + 1] = { w.__text, w.__textColor[1], w.__textColor[2], w.__textColor[3] } end
      end
    end return out`);
  // Whether a colour is the given r, g, b (within a rounding step).
  const same = (c, [r, g, b]) => Math.abs(c[0] - r) < 0.002 && Math.abs(c[1] - g) < 0.002 && Math.abs(c[2] - b) < 0.002;
  const stale = texts.filter(([, r, g, b]) => before.some((c) => same(c, [r, g, b]))).map(([t]) => t);
  expect(texts.length > 40, "the window has text to check").toBe(true);
  expect(stale, "no label, value, header or dropdown keeps the default look's text colours").toEqual([]);
  expect(texts.some(([, r, g, b]) => same(tok(addon, "text").slice(0, 3), [r, g, b])), "labels wear Classic's gold-cream").toBe(true);
  addon.eval('__hand = UIParent:CreateFontString() ns.Theme.Color(__hand, 0.5, 0.5, 0.5)');
  addon.slash("variant default");
  expect([tok(addon, "text").slice(0, 3), addon.eval("return { __hand:GetTextColor() }").slice(0, 3)], "back to the default; text coloured by hand is left alone").toEqual([[232 / 255, 234 / 255, 238 / 255], [0.5, 0.5, 0.5]]);
});

// One of the game's check buttons: template art, a label, checked; returns nothing.
const CHECK_BUTTON = `local b = CreateFrame("CheckButton", "TEST_Check", UIParent) b:SetSize(24, 24)
  b.Art = b:CreateTexture() b:SetCheckedTexture(b:CreateTexture()) b:SetFontString(b:CreateFontString()) b.text = b:GetFontString() b.text:SetPoint("LEFT", b, "RIGHT", 2, 0) b:SetChecked(true) ns.Theme.CheckBox(b)`;

it("theme: a game check button skinned while the game has it greyed out gets the text tier once enabled, not the game's grey back", () => {
  const addon = loggedIn(`local b = CreateFrame("CheckButton", "TEST_Greyed", UIParent) b:SetFontString(b:CreateFontString())
    b.text = b:GetFontString() b.text:SetTextColor(0.5, 0.5, 0.5) b:Disable() ns.Theme.CheckBox(b)`);
  // The label's colour token as the theme set it.
  const label = () => addon.eval("return ns.Theme.ColorToken(TEST_Greyed.text)");
  expect(label(), "greyed out: the disabled tier").toBe("disabled");
  addon.eval("TEST_Greyed:Enable()");
  expect(label(), "enabled: the text tier, though its colour before the skin was the game's grey").toBe("text");
  addon.eval('ns.Theme.Color(TEST_Greyed.text, "accentText") TEST_Greyed:Disable() TEST_Greyed:Enable()');
  expect(label(), "a label the theme coloured gets its own token back").toBe("accentText");
});

it("theme: a game check button becomes a 16 px inset box with the Check glyph in accentText while checked, following the game's state and the mouse (DESIGN-PRINCIPLES 2.6)", () => {
  const addon = loggedIn(CHECK_BUTTON);
  // The check button's state: { art faded, box width, mark shown, mark colour, mark size, press shown, fill shown, box regions, label colour }.
  const state = () => addon.eval(`local c = ns.Theme.CheckParts(TEST_Check)
    return { TEST_Check.Art.__alpha, c.box:GetWidth(), c.mark:IsShown(), c.mark.__vertexColor, c.mark:GetWidth(), ns.Theme.PressOverlay(TEST_Check):IsShown(), c.fill:IsShown(), select("#", c.box:GetRegions()), TEST_Check:GetFontString().__textColor }`);
  let s = state();
  expect([s[0], s[1], s[2], isTok(addon, s[3], "accentText"), s[5], s[6]], "art faded; the box 16 px; the mark shown in accentText; no press, no fill").toEqual([0, addon.eval("return ns.Theme.PixelRound(UIParent, 16, true)"), true, true, false, false]);
  expect([s[4], addon.eval("return ns.Theme.CheckParts(TEST_Check).mark.__texture")], "the Check glyph at 12 px").toEqual([addon.eval("return ns.Theme.PixelRound(UIParent, 12, true)"), addon.eval('return ns.Theme.Icon("Check")')]);
  addon.eval("TEST_Check:SetChecked(false)");
  expect(state()[2], "SetChecked(false): the mark goes").toBe(false);
  addon.eval('TEST_Check:SetChecked(true) TEST_Check:GetScript("OnClick")(TEST_Check)');
  expect(state()[2], "a click (the client flips the state first): the mark is back").toBe(true);
  addon.eval('TEST_Check:GetScript("OnEnter")(TEST_Check)');
  expect(isTok(addon, borderOf(addon, "ns.Theme.CheckParts(TEST_Check).box"), "text2"), "under the mouse the box's border is text2").toBe(true);
  addon.eval('TEST_Check:GetScript("OnLeave")(TEST_Check)');
  expect(isTok(addon, borderOf(addon, "ns.Theme.CheckParts(TEST_Check).box"), "borderHi"), "and back to the input edge (borderHi)").toBe(true);
  addon.eval('TEST_Check:GetScript("OnMouseDown")(TEST_Check)');
  expect([state()[5], addon.eval("return select(5, TEST_Check.text:GetPoint(1))"), addon.eval("return { ns.Theme.PressOverlay(TEST_Check):GetDrawLayer() }")], "held: the shade shows above the fill and under the border, the label stays put").toEqual([true, 0, ["BACKGROUND", 2]]);
  addon.eval('TEST_Check:GetScript("OnMouseUp")(TEST_Check)');
  expect(state()[5], "let go: it hides").toBe(false);
  addon.eval('TEST_Check:GetScript("OnEnter")(TEST_Check) TEST_Check:Disable()');
  s = state();
  expect([isTok(addon, s[3], "disabled"), isTok(addon, s[8], "disabled"), isTok(addon, borderOf(addon, "ns.Theme.CheckParts(TEST_Check).box"), "borderHi")], "disabled under the mouse: the mark and the label in the disabled tier, the hover border let go").toEqual([true, true, true]);
  addon.eval("TEST_Check:Enable()");
  expect(isTok(addon, state()[3], "accentText"), "enabled: the mark's colour back").toBe(true);
  addon.eval('TEST_Check:GetScript("OnEnter")(TEST_Check) TEST_Check:GetScript("OnHide")(TEST_Check)');
  expect(isTok(addon, borderOf(addon, "ns.Theme.CheckParts(TEST_Check).box"), "borderHi"), "hidden under the mouse: the hover border let go").toBe(true);
  const n = state()[7];
  addon.eval("ns.Theme.CheckBox(TEST_Check)");
  expect(state()[7], "painting again adds nothing").toBe(n);
  addon.eval('ns.Theme.CHECK.fill = "accent" ns.Theme.CHECK.markColor = "void" ns.Theme.Refresh()');
  s = state();
  expect([s[6], isTok(addon, addon.eval("return ns.Theme.CheckParts(TEST_Check).fill.__vertexColor"), "accent"), isTok(addon, s[3], "void")], "the filled look ([DECIDE] 6.8) is two values in T.CHECK, reaching a painted box on refresh").toEqual([true, true, true]);
  addon.eval('Vanguard.RegisterSkin("TEST-ONLY-check", function(S) __skinned = S.CheckBox(CreateFrame("CheckButton", nil, UIParent)) __plain = S.CheckBox(CreateFrame("Frame", nil, UIParent)) end)');
  expect(addon.eval("return { ns.Theme.CheckParts(__skinned) ~= nil, ns.Theme.CheckParts(__plain) ~= nil }"), "other addons get it as S.CheckBox, on a plain frame without click scripts too").toEqual([true, true]);
});

it("theme: a plain frame whose check mark the game shows and hides (QuestLogTrackCheckboxTemplate) gets the check box look, following that mark", () => {
  const addon = loggedIn(`local f = CreateFrame("Frame", "TEST_Track", UIParent) f:SetSize(16, 16) f.Bg = f:CreateTexture() f.CheckMark = f:CreateTexture() f.CheckMark:Hide()
    ns.Theme.CheckBox(f) ns.Theme.CheckBox(f, { mark = f.CheckMark })`);
  // The frame's state: { its art's alpha, the game mark's alpha, Vanguard's mark shown }.
  const state = () => addon.eval("local c = ns.Theme.CheckParts(TEST_Track) return { TEST_Track.Bg.__alpha, TEST_Track.CheckMark.__alpha, c.mark:IsShown() }");
  expect(state(), "painted plain first, then given its mark: the art and the game's mark faded; not tracked, no mark").toEqual([0, 0, false]);
  addon.eval("TEST_Track.CheckMark:Show()");
  expect(state()[2], "the game shows its mark: the Check glyph shows").toBe(true);
  addon.eval("TEST_Track.CheckMark:SetShown(false)");
  expect(state()[2], "and hides it again").toBe(false);
});

// One of the game's radio buttons: template art, a label, checked; returns nothing.
const RADIO = `local b = CreateFrame("CheckButton", "TEST_Radio", UIParent) b:SetSize(16, 16)
  b.Art = b:CreateTexture() b:SetCheckedTexture(b:CreateTexture()) b:SetFontString(b:CreateFontString()) b.text = b:GetFontString() b:SetChecked(true) ns.Theme.Radio(b)`;

it("theme: a game radio button becomes a dark 16 px ring with an accentText dot while checked, following the game's state and the mouse", () => {
  const addon = loggedIn(RADIO);
  // The radio's state: { art faded, ring width, dot shown, dot colour, ring colour, press shown, holder regions, label colour, well width }.
  const state = () => addon.eval(`local r = ns.Theme.CheckParts(TEST_Radio)
    return { TEST_Radio.Art.__alpha, r.ring:GetWidth(), r.mark:IsShown(), r.mark.__vertexColor, r.ring.__vertexColor, ns.Theme.PressOverlay(TEST_Radio):IsShown(), select("#", r.holder:GetRegions()), TEST_Radio.text.__textColor or false, r.well:GetWidth() }`);
  let s = state();
  expect([s[0], s[1], s[8], s[2], isTok(addon, s[3], "accentText"), isTok(addon, s[4], "borderHi"), s[5]], "art faded; a borderHi ring 16 px round a 14 px well; the dot in accentText; no press").toEqual([0, px(addon, 16, true), px(addon, 14, true), true, true, true, false]);
  expect(addon.eval('return ns.Theme.CheckParts(TEST_Radio).ring.__texture == ns.Theme.Texture("Knob")'), "the ring is the round Knob art").toBe(true);
  addon.eval("TEST_Radio:SetChecked(false)");
  expect(state()[2], "SetChecked(false): the dot goes").toBe(false);
  addon.eval('TEST_Radio:GetScript("OnEnter")(TEST_Radio)');
  expect(isTok(addon, state()[4], "text2"), "under the mouse the ring is text2").toBe(true);
  addon.eval('TEST_Radio:GetScript("OnMouseDown")(TEST_Radio)');
  expect(state()[5], "held: the shade shows").toBe(true);
  addon.eval('TEST_Radio:GetScript("OnMouseUp")(TEST_Radio) TEST_Radio:SetChecked(true) TEST_Radio:Disable()');
  s = state();
  expect([s[5], isTok(addon, s[3], "disabled"), isTok(addon, s[7], "disabled"), isTok(addon, s[4], "borderHi")], "let go, then disabled under the mouse: the dot and label disabled, the ring back to the input edge").toEqual([false, true, true, true]);
  const n = state()[6];
  addon.eval("TEST_Radio:Enable()");
  expect(isTok(addon, state()[4], "borderHi"), "enabled after the mouse left while it was disabled (no OnLeave): no stuck hover ring").toBe(true);
  addon.eval("ns.Theme.Radio(TEST_Radio)");
  s = state();
  expect([s[6], isTok(addon, s[3], "accentText")], "painting again adds nothing; enabled, the dot's colour is back").toEqual([n, true]);
  addon.eval('ns.Theme.RADIO.dotColor = "accent" ns.Theme.Refresh()');
  expect(isTok(addon, state()[3], "accent"), "T.RADIO reaches a painted radio on refresh").toBe(true);
  addon.eval('Vanguard.RegisterSkin("TEST-ONLY-radio", function(S) __radio = S.Radio(CreateFrame("CheckButton", nil, UIParent)) end)');
  expect(addon.eval("return ns.Theme.CheckParts(__radio) ~= nil"), "other addons get it as S.Radio").toBe(true);
});

it("theme: a game divider becomes one pixel of divider along it, the game's art faded, following the game showing it", () => {
  const addon = loggedIn(`local f = CreateFrame("Frame", "TEST_DivHost", UIParent) f:SetSize(200, 100)
    f.Bar = f:CreateTexture() f.Bar:SetPoint("TOPLEFT") f.Bar:SetPoint("TOPRIGHT") f.Bar:SetHeight(4) ns.Theme.Divider(f.Bar)
    f.Sep = CreateFrame("Frame", nil, f) f.Sep.Art = f.Sep:CreateTexture() ns.Theme.Divider(f.Sep, { vertical = true })`);
  // A divider's state: { its art's alpha, the line's thickness, colour, shown, the holder's anchor }.
  const state = (d, art, thick) => addon.eval(`local d = ns.Theme.DividerParts(${d}) local l = d.line
    return { ${art}.__alpha, l:${thick}(), l.__vertexColor, d.holder:IsShown(), d.holder.__points.TOPLEFT.rel == ${d} }`);
  let s = state("TEST_DivHost.Bar", "TEST_DivHost.Bar", "GetHeight");
  expect([s[0], s[1], isTok(addon, s[2], "divider"), s[3], s[4]], "the texture faded; a line one screen pixel high in divider, over it").toEqual([0, addon.eval("return ns.Theme.Pixel(UIParent)"), true, true, true]);
  addon.eval("TEST_DivHost.Bar:Hide()");
  expect(state("TEST_DivHost.Bar", "TEST_DivHost.Bar", "GetHeight")[3], "the game hides the texture: the line goes").toBe(false);
  addon.eval("TEST_DivHost.Bar:Show() ns.Theme.Divider(TEST_DivHost.Bar)");
  expect([state("TEST_DivHost.Bar", "TEST_DivHost.Bar", "GetHeight")[3], addon.eval("return select('#', TEST_DivHost:GetChildren())")], "shown again; painting again adds no frame").toEqual([true, 2]);
  expect(addon.eval("local l = ns.Theme.DividerParts(TEST_DivHost.Bar).line return { l.__points.TOPLEFT ~= nil, l.__points.TOPRIGHT ~= nil }"), "the line runs along the divider's top edge, on whole pixels").toEqual([true, true]);
  addon.eval("UIParent:SetScale(0.8)");
  addon.fire("UI_SCALE_CHANGED");
  addon.update(0.1);
  expect(state("TEST_DivHost.Bar", "TEST_DivHost.Bar", "GetHeight")[1], "after a UI scale change the line is one screen pixel again").toBe(addon.eval("return ns.Theme.Pixel(UIParent)"));
  s = state("TEST_DivHost.Sep", "TEST_DivHost.Sep.Art", "GetWidth");
  expect([s[0], s[1], s[4]], "a frame of divider art: its art faded, a vertical line one pixel wide over it").toEqual([0, addon.eval("return ns.Theme.Pixel(UIParent)"), true]);
  addon.eval('ns.Theme.DIVIDER.color = "accent" ns.Theme.Refresh()');
  expect(isTok(addon, state("TEST_DivHost.Sep", "TEST_DivHost.Sep.Art", "GetWidth")[2], "accent"), "T.DIVIDER reaches it on refresh").toBe(true);
  addon.eval('Vanguard.RegisterSkin("TEST-ONLY-divider", function(S) __div = S.Divider(UIParent:CreateTexture()) end)');
  expect(addon.eval("return ns.Theme.DividerParts(__div) ~= nil"), "other addons get it as S.Divider").toBe(true);
});

it("theme: a game arrow button shows the theme's arrow glyph turned its way, in text2, text under the mouse, disabled while disabled", () => {
  const addon = loggedIn(`for _, n in ipairs({ "Up", "Left", "Flat" }) do local b = CreateFrame("Button", "TEST_Arrow" .. n, UIParent) b:SetSize(20, 20) b.Art = b:CreateTexture() end
    ns.Theme.ArrowButton(TEST_ArrowUp, "up") ns.Theme.ArrowButton(TEST_ArrowLeft, "left") ns.Theme.ArrowButton(TEST_ArrowFlat, "sideways", { flat = true })`);
  // An arrow's state: { glyph texture, texture coordinates, colour, art alpha, has a button panel }.
  const state = (n) => addon.eval(`local g = ns.Theme.ArrowParts(TEST_Arrow${n}).glyph
    return { g.__texture, g.__texCoord, g.__vertexColor, TEST_Arrow${n}.Art.__alpha, ns.Theme.PressOverlay(TEST_Arrow${n}) ~= nil }`);
  // The path of a theme icon.
  const icon = (n) => addon.eval(`return ns.Theme.Icon("${n}")`);
  let s = state("Up");
  expect([s[0], s[1], isTok(addon, s[2], "text2"), s[3], s[4]], "up: the Down glyph flipped, in text2, on a flat button panel").toEqual([icon("Down"), [0, 1, 1, 0], true, 0, true]);
  s = state("Left");
  expect([s[0], s[1]], "left: the Right glyph mirrored").toEqual([icon("Right"), [1, 0, 0, 1]]);
  s = state("Flat");
  expect([s[0], s[1], s[3], s[4]], "an unknown direction points down; flat: no panel, just the art faded").toEqual([icon("Down"), [0, 1, 0, 1], 0, false]);
  addon.eval('TEST_ArrowUp:GetScript("OnEnter")(TEST_ArrowUp)');
  expect(isTok(addon, state("Up")[2], "text"), "under the mouse: text").toBe(true);
  addon.eval('TEST_ArrowUp:Disable()');
  expect(isTok(addon, state("Up")[2], "disabled"), "disabled: the disabled tier").toBe(true);
  addon.eval('TEST_ArrowUp:Enable()');
  expect(isTok(addon, state("Up")[2], "text2"), "enabled after the mouse left while it was disabled (no OnLeave): text2, no stuck hover").toBe(true);
  addon.eval('TEST_ArrowUp:GetScript("OnEnter")(TEST_ArrowUp) TEST_ArrowUp:GetScript("OnHide")(TEST_ArrowUp)');
  expect(isTok(addon, state("Up")[2], "text2"), "hidden under the mouse: the hover ends").toBe(true);
  addon.eval('ns.Theme.ArrowButton(TEST_ArrowFlat, "down")');
  expect(state("Flat")[4], "flat is kept on a later call without it").toBe(false);
  addon.eval('ns.Theme.ARROW.color = "accent" ns.Theme.Refresh()');
  expect(isTok(addon, state("Up")[2], "accent"), "enabled and left: T.ARROW's resting colour, reaching it on refresh").toBe(true);
  addon.eval('Vanguard.RegisterSkin("TEST-ONLY-arrow", function(S) __arrow = S.ArrowButton(CreateFrame("Button", nil, UIParent), "right") end)');
  expect(addon.eval("return ns.Theme.ArrowParts(__arrow) ~= nil"), "other addons get it as S.ArrowButton").toBe(true);
});

// OKLCH lightness of an { r, g, b } colour (0-1 channels).
const oklchL = ([r, g, b]) => {
  const [lr, lg, lb] = [r, g, b].map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  return 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
};

it("surfaces keep their order in every variant: inset < panel < raised < control < raisedHover < controlHover < divider < borderHi in OKLCH lightness (8.1, H68-a-1)", () => {
  const addon = loggedIn();
  const order = ["inset", "panel", "raised", "control", "raisedHover", "controlHover", "divider", "borderHi"];
  for (const name of addon.eval("return ns.Theme.VARIANT_ORDER")) {
    addon.slash(`variant ${name}`);
    const lightness = order.map((n) => oklchL(tok(addon, n)));
    expect(lightness.every((v, i) => i === 0 || v > lightness[i - 1]), `${name}: ${lightness.map((v) => v.toFixed(3)).join(" < ")}`).toBe(true);
  }
});

it("T.Capsule: a fill of the tier and a 1 px outline in three parts, round ends half the height wide, the middle between; the outline is optional (8.1)", () => {
  const addon = loggedIn();
  const out = addon.eval(`
    local f = CreateFrame("Frame", nil, UIParent)
    f:SetSize(60, 14)
    local c = ns.Theme.Capsule(f, 14, "raised")
    local bare = ns.Theme.Capsule(CreateFrame("Frame", nil, UIParent), 12, "inset", { line = false, layer = "ARTWORK" })
    return { #c.fill, #c.line, c.fill[1]:GetWidth(), c.fill[3]:GetWidth(), c.fill[1].__layer, c.line[2].__layer, bare.line == nil, bare.fill[2].__layer,
      c.fill[2].__texture, c.line[2].__texture }`);
  expect(out.slice(0, 7), "three parts each, ends 7 wide at a height of 14, fill under outline, no outline when asked").toEqual([3, 3, 7, 7, "BORDER", "OVERLAY", true]);
  expect([out[7], /Pill$/.test(out[8]), /PillLine$/.test(out[9])], "layer option and the textures").toEqual(["ARTWORK", true, true]);
  addon.slash("variant midnight");
  expect(isTok(addon, addon.eval("return ({ ns.Theme.Capsule(CreateFrame('Frame'), 8, 'inset').fill[1]:GetVertexColor() })"), "inset"), "a capsule's fill follows the variant").toBe(true);
});

it("T.SetText: a role with the upper flag (section) shows capitals, any other role shows the text as given", () => {
  const addon = loggedIn();
  const out = addon.eval(`
    local T = ns.Theme
    local head = T.Text(UIParent:CreateFontString(nil, "OVERLAY"), "section", "muted")
    local plain = T.Text(UIParent:CreateFontString(nil, "OVERLAY"), "small", "muted")
    T.SetText(head, "Quest items") T.SetText(plain, "Quest items")
    return { head.__text, plain.__text, T.RoleSize("section") == T.RoleSize("small") }`);
  expect(out, "capitals only for the section role, which is the small size").toEqual(["QUEST ITEMS", "Quest items", true]);
});

it("T.SetText: a section header's capitals reach the Latin-1 and Cyrillic letters too, and leave ÷ and other scripts alone (P10-12)", () => {
  const addon = loggedIn();
  // A section header's text after T.SetText, for this text.
  const upper = (text) => addon.eval(`local T = ns.Theme
    local head = T.Text(UIParent:CreateFontString(nil, "OVERLAY"), "section", "muted")
    T.SetText(head, ${JSON.stringify(text)}) return head.__text`);
  expect(upper("Questgegenstände"), "German: ä").toBe("QUESTGEGENSTÄNDE");
  expect(upper("Verbrauchsgüter und Maß"), "German: ü, and ß becomes SS (H52-2)").toBe("VERBRAUCHSGÜTER UND MASS");
  expect(upper("Équipement à vendre"), "French: É and à").toBe("ÉQUIPEMENT À VENDRE");
  expect(upper("Baño y niño"), "Spanish: ñ").toBe("BAÑO Y NIÑO");
  expect(upper("Предметы для заданий"), "Russian: а-п and р-я").toBe("ПРЕДМЕТЫ ДЛЯ ЗАДАНИЙ");
  expect(upper("Всё ёлка їжак"), "ё, and Ukrainian ї").toBe("ВСЁ ЁЛКА ЇЖАК");
  expect(upper("a ÷ b × c 品质"), "the division sign, × and Chinese stay").toBe("A ÷ B × C 品质");
  expect(upper("ÀÉ Ж"), "capitals stay capitals").toBe("ÀÉ Ж");
});

it("variants keep one hue: a variant with its own raised also has its own raisedHover, borderHi and darkBar, and text clears 4.5:1 on the hover fill (H47-1-103)", () => {
  const addon = loggedIn();
  const shared = ["raisedHover", "borderHi", "darkBar"].map((n) => tok(addon, n).join(","));
  const failures = [];
  for (const name of addon.eval("return ns.Theme.VARIANT_ORDER")) {
    addon.slash(`variant ${name}`);
    if (name === "default" || name === "contrast") continue;
    ["raisedHover", "borderHi", "darkBar"].forEach((n, i) => { if (tok(addon, n).join(",") === shared[i]) failures.push(`${name} ${n} is the default's`); });
    for (const tier of ["text", "text2", "muted"]) {
      if (contrastOf(tok(addon, tier), tok(addon, "raisedHover")) < 4.5) failures.push(`${name} ${tier} on raisedHover`);
    }
    // A control's labels (a button's text, a dropdown's value) under the mouse, a step lighter (H68-a-1).
    for (const tier of ["text", "text2"]) {
      if (contrastOf(tok(addon, tier), tok(addon, "controlHover")) < 4.5) failures.push(`${name} ${tier} on controlHover`);
    }
  }
  expect(failures, "every named variant tints its hover fill, bevel line and well edge, and keeps its text readable on the hover fills (a control's too, H68-a-1)").toEqual([]);
});
it("T.Slider: a game slider gets the pill look on its own geometry, a fill to the thumb, a knob on the thumb, a grey knob while disabled; vertical runs down; steppers become arrows", () => {
  const addon = loggedIn(`
    local function make(name, orientation)
      local s = CreateFrame("Slider", name, UIParent)
      s:SetSize(120, 16) s:SetOrientation(orientation) s:SetThumbTexture("Interface/Buttons/UI-SliderBar-Button-Horizontal")
      s.Art = s:CreateTexture()
      return s
    end
    make("TEST_SlH", "HORIZONTAL") make("TEST_SlV", "VERTICAL")
    local m = CreateFrame("Frame", "TEST_SlMin", UIParent)
    m.Slider, m.Back, m.Forward = make("TEST_SlMinS", "HORIZONTAL"), CreateFrame("Button", nil, m), CreateFrame("Button", nil, m)
    ns.Theme.Slider(TEST_SlH) ns.Theme.Slider(TEST_SlH) ns.Theme.Slider(TEST_SlV) ns.Theme.Slider(m)`);
  const out = addon.eval(`
    local h, v = ns.Theme.SliderParts(TEST_SlH), ns.Theme.SliderParts(TEST_SlV)
    local bare = CreateFrame("Slider", nil, UIParent)
    return { #h.track, #h.fill, #h.line, h.bar:GetHeight(), v.bar:GetWidth(), TEST_SlH.Art.__alpha, TEST_SlH:GetThumbTexture().__alpha,
      ns.Theme.SliderParts(TEST_SlMinS) ~= nil, ns.Theme.ArrowParts(TEST_SlMin.Back) ~= nil, ns.Theme.ArrowParts(TEST_SlMin.Forward) ~= nil,
      ns.Theme.Slider(bare) == bare and ns.Theme.SliderParts(bare) == nil, ns.Theme.SliderParts(TEST_SlH) == h }`);
  out[3] = Math.abs(out[3] - 8) < 1;
  out[4] = Math.abs(out[4] - 8) < 1;
  expect(out, "three slices a layer, the track about 8 thick (the width on a vertical one), the game's art and thumb faded, minimal frames dressed, a thumbless slider left alone, repeat calls keep the parts")
    .toEqual([3, 2, 3, true, true, 0, 0, true, true, true, true, true]);
  // The horizontal slider's knob colour.
  const knob = () => addon.eval("return ns.Theme.SliderParts(TEST_SlH).knob.__vertexColor");
  expect(isTok(addon, knob(), "white"), "the knob is white").toBe(true);
  addon.eval("TEST_SlH:Disable()");
  expect(isTok(addon, knob(), "disabled"), "disabled: the knob takes thumbOff").toBe(true);
  addon.eval("TEST_SlH:Enable()");
  expect(isTok(addon, knob(), "white"), "and white again when enabled").toBe(true);
  addon.eval('Vanguard.RegisterSkin("TEST-ONLY-slider", function(S) __sl = S.Slider(CreateFrame("Slider", nil, UIParent)) end)');
  expect(addon.eval("return __sl ~= nil"), "other addons get it as S.Slider").toBe(true);
});
it("T.Slider: the game's SetEnabled on a stepped slider (it sets the thumb's alpha back) leaves the thumb faded", () => {
  // MinimalSlider.lua ConfigureSlider (Blizzard_SharedXML/Shared/Slider, both clients): Slider.Thumb:SetAlpha(1.0 or .7).
  const addon = loggedIn(`
    local m = CreateFrame("Frame", "TEST_SlSet", UIParent)
    local s = CreateFrame("Slider", nil, m)
    s:SetSize(120, 16) s:SetOrientation("HORIZONTAL") s:SetThumbTexture("TEST-ONLY-THUMB")
    s.Thumb = s:GetThumbTexture()
    m.Slider = s
    function m:SetEnabled(on) self.Slider.Thumb:SetAlpha(on and 1.0 or 0.7) end
    ns.Theme.Slider(m) ns.Theme.Slider(m)`);
  const alphas = [true, false].map((on) => addon.eval(`TEST_SlSet:SetEnabled(${on}) return TEST_SlSet.Slider.Thumb.__alpha`));
  expect(alphas, "faded after SetEnabled(true) and (false)").toEqual([0, 0]);
});
it("High contrast: only an accent-bordered frame wears the thick ring; a check box keeps its edge width across hover and a slot well stays thin", () => {
  const addon = loggedIn(`
    local b = CreateFrame("CheckButton", "TEST_RingCheck", UIParent) b:SetSize(32, 32)
    b:SetCheckedTexture(b:CreateTexture()) ns.Theme.CheckBox(b)
    function TEST_RingEdge(f)
      local px = ns.Theme.Pixel(f)
      for _, r in ipairs({ f:GetRegions() }) do
        local _, sub = r:GetDrawLayer()
        if r:GetObjectType() == "Texture" and r:GetDrawLayer() == "BORDER" and sub == 0 and r:GetPoint(2) then
          if select(1, r:GetPoint(1)) == "TOPLEFT" and select(1, r:GetPoint(2)) == "TOPRIGHT" then return r:GetHeight() / px end
        end
      end
    end`);
  addon.slash("variant contrast");
  // The top edge of the check box, in screen pixels.
  const edge = () => addon.eval("return TEST_RingEdge(ns.Theme.CheckParts(TEST_RingCheck).box)");
  const rest = edge();
  addon.hover("TEST_RingCheck");
  const hovered = edge();
  addon.hover(null);
  const well = addon.eval('return TEST_RingEdge(ns.Theme.Slot(CreateFrame("Button", nil, UIParent), { well = true }))');
  expect([rest, hovered, well], "1 px at rest, hovered and in a well").toEqual([1, 1, 1]);
});
it("switch commands: on and off in any case set the switch, a mistyped word changes nothing and shows the usage", () => {
  const addon = loggedIn();
  const toggles = { ornaments: "ornaments", gradient: "panelGradient", slug: "slugText", framebuffer: "frameBuffer", texelsnap: "texelSnap", nineslice: "sliceRings", icons: "sizedIcons" };
  const wrong = [];
  for (const [cmd, key] of Object.entries(toggles)) {
    addon.eval(`ns.Theme.Settings().${key} = false`);
    addon.slash(`${cmd} ON`);
    addon.slash(`${cmd} On`);
    if (addon.eval(`return ns.Theme.Settings().${key}`) !== true) wrong.push(`${cmd} ON twice is not on`);
    addon.slash(`${cmd} yes`);
    if (addon.eval(`return ns.Theme.Settings().${key}`) !== true || !chatHas(addon, new RegExp(`Usage: /vg ${cmd} \\[on\\|\\|off\\]`))) wrong.push(`${cmd} yes is not refused`);
    addon.slash(`${cmd} OFF`);
    if (addon.eval(`return ns.Theme.Settings().${key}`) !== false) wrong.push(`${cmd} OFF is not off`);
  }
  addon.eval("ns.MoverOptions().snap = true");
  addon.slash("snap On");
  addon.slash("snap of");
  if (addon.eval("return ns.MoverOptions().snap") !== true || !chatHas(addon, /Usage: \/vg snap \[on\|\|off\]/)) wrong.push("snap");
  expect(wrong).toEqual([]);
});
it("switch commands: cdmglow and cdmkeys take on and off in any case and refuse a mistyped word", () => {
  const addon = loggedIn();
  // The Cooldown Manager glow switch as saved.
  const glow = () => addon.eval('return ns.GetModule("CooldownGlow").settings.glow');
  // The Cooldown Manager key text switch as saved.
  const keys = () => addon.eval('return ns.GetModule("CooldownKeys").settings.keys');
  addon.slash("cdmglow OFF");
  addon.slash("cdmkeys OFF");
  addon.slash("cdmglow ON");
  addon.slash("cdmkeys On");
  expect([glow(), keys()], "on in capitals").toEqual([true, true]);
  addon.slash("cdmglow x");
  addon.slash("cdmkeys x");
  expect([glow(), keys(), chatHas(addon, /Usage: \/vg cdmglow \[on\|\|off\|\|<percent>\]/), chatHas(addon, /Usage: \/vg cdmkeys \[on\|\|off\]/)], "a mistyped word changes nothing").toEqual([true, true, true, true]);
});

// The panel texture surface on a painted frame (TEST-ONLY read): its art's file name, alpha, inset from the
// top left, wrap and draw layer, or false when it has none showing.
const surfaceOf = (addon, name) => addon.eval(`for _, r in ipairs({ ${name}:GetRegions() }) do
  if r.__layer == "BACKGROUND" and r.__sublevel == ns.Theme.PANEL_SURFACE.sublevel and r:IsShown() then
    return { tostring(r.__texture):match("[^\\\\]+$"), r:GetAlpha(), r.__points.TOPLEFT.x, r.__wrap or false } end end return false`);

it("panel texture (#647): flat by default; a pick draws its surface over floating windows only, at once, and Flat hides it", () => {
  const addon = loggedIn(CLICK_LUA + '__win = ns.Theme.Panel(CreateFrame("Frame", nil, UIParent), { shadow = true }) __plain = ns.Theme.Panel(CreateFrame("Frame", nil, UIParent)) __faint = ns.Theme.Panel(CreateFrame("Frame", nil, UIParent), { gradient = true, alpha = 0.5, pad = 2 })');
  squareCorners(addon);
  expect([addon.eval("return ns.Theme.Settings().panelTexture"), surfaceOf(addon, "__win")], "flat by default: no surface made").toEqual(["flat", false]);
  addon.eval('ns.Options.Show("general")');
  addon.eval(`for _, w in ipairs(__wfgStub.frames) do if w.dropdown and w.caption == "Panel texture" and w:IsVisible() then w.dropdown.set("stone") end end`);
  expect([surfaceOf(addon, "__win"), surfaceOf(addon, "__plain")], "the options row draws Carved stone, whole and tiled, on a window at once; a plain panel stays flat")
    .toEqual([["PanelStone", 1, 0, ["REPEAT", "REPEAT"]], false]);
  expect(surfaceOf(addon, "__faint").slice(0, 3), "a panel asking for the gradient takes it too, at its own alpha, out to its pad rounded to whole pixels, as the fill is")
    .toEqual(["PanelStone", 0.5, -addon.eval("return ns.Theme.PixelRound(__faint, 2)")]);
  expect(surfaceOf(addon, "Vanguard_Options")[0], "the options window shows it").toBe("PanelStone");
  addon.eval('ns.Theme.Settings().panelTexture = "rock" ns.Theme.Refresh()');
  expect(surfaceOf(addon, "__win").slice(0, 2), "the game's rock, drawn faint").toEqual(["UI-Background-Rock", 0.25]);
  addon.slash("corners rounded");
  expect(surfaceOf(addon, "__win")[2], "rounded: a window's 12 px corner (8 units here) pulls it in four screen pixels, so its square corner stays inside the arc (H66-v-12, H68-b-2)").toBe(4 * addon.eval("return ns.Theme.Pixel(__win)"));
  addon.slash("variant contrast");
  expect(surfaceOf(addon, "__win"), "High contrast keeps windows flat").toBe(false);
  addon.slash("variant default");
  addon.eval('ns.Theme.Settings().panelTexture = "flat" ns.Theme.Refresh()');
  expect([surfaceOf(addon, "__win"), addon.eval("return VanguardDB.profiles.Default.theme.panelTexture")], "Flat hides it again; the pick is kept in the profile").toEqual([false, "flat"]);
});

it("H68-b-2 a panel texture stops inside each rounded corner's arc: two pixels in at radius 6 and 8, four at 12", () => {
  const addon = loggedIn(`ns.Theme.Settings().corners = "rounded" ns.Theme.Settings().panelTexture = "stone"
    for _, size in ipairs({ "control", "card", "window" }) do _G["__" .. size] = ns.Theme.Panel(CreateFrame("Frame", nil, UIParent), { gradient = true, size = size }) end
    ns.Theme.Refresh()`);
  // Each panel's corner and its surface's inset, in screen pixels, and how many of the surface's pixels in the
  // top-left corner square have their centres past the arc.
  const inset = (name) => addon.eval(`local T, f = ns.Theme, ${name}
    local px = T.Pixel(f) local r = T.CornerAt(f, "TOPLEFT") / px
    local d, outside = ${surfaceOf(addon, name)[2]} / px, 0
    for x = 0, r - 1 do for y = 0, r - 1 do
      if x >= d and y >= d and math.sqrt((r - x - 0.5) ^ 2 + (r - y - 0.5) ^ 2) > r then outside = outside + 1 end
    end end
    return { r, d, outside }`);
  expect([inset("__control"), inset("__card"), inset("__window")], "radius (4, 6 and 8 units at the harness's 1.41 px a unit), inset and pixels past the arc").toEqual([[6, 2, 0], [8, 2, 0], [12, 4, 0]]);
});

it("panel texture: never on the HUD: a HUD panel with Soft shadows under frames on, and a HUD slot, stay flat", () => {
  const addon = loggedIn(`ns.Theme.Settings().hudShadow = true ns.Theme.Settings().panelTexture = "stone"
    __hud = ns.Theme.HudPanel(CreateFrame("Frame", nil, UIParent)) __hudSlot = ns.Theme.Slot(CreateFrame("Frame", nil, UIParent), { noSurface = true })
    __slot = ns.Theme.Slot(CreateFrame("Frame", nil, UIParent)) ns.Theme.Refresh()`);
  expect(addon.eval("return ns.Theme.Settings().hudShadow"), "Soft shadows under frames is on").toBe(true);
  expect([surfaceOf(addon, "__hud"), surfaceOf(addon, "__hudSlot")], "the HUD panel and the HUD slot draw no surface").toEqual([false, false]);
  expect(surfaceOf(addon, "__slot")[0], "a slot inside a window keeps it").toBe("PanelStone");
});

it("panel texture: the minimap's button slots and the menu strip's wells stay flat under a pick", () => {
  const addon = loggedIn(UI_ENV + TIDY_ENV + MICRO_ENV);
  addon.eval('ns.Theme.Settings().panelTexture = "stone" ns.Theme.Refresh() __mapSlot = ns.FrameState("vgSlot")[MinimapCluster.Tracking] __well = ns.FrameState("vgSlot")[CharacterMicroButton]');
  expect([surfaceOf(addon, "__mapSlot"), surfaceOf(addon, "__well")], "no surface on either").toEqual([false, false]);
});

it("panel texture: the picker lists Vanguard's, the game's and other addons' backgrounds, and a name no longer shared draws flat", () => {
  const addon = loggedIn('LibStub("LibSharedMedia-3.0"):Register("background", "TEST-ONLY Cloth", [[Interface\\AddOns\\TestOnly\\Cloth]]) __win = ns.Theme.Panel(CreateFrame("Frame", nil, UIParent), { shadow = true })');
  const values = addon.eval("local out = {} for i, c in ipairs(ns.Theme.PanelTextureChoices()) do out[i] = c[1] end return out");
  expect(values.slice(0, 9), "the built-ins first, in order").toEqual(["flat", "grain", "stone", "leather", "slate", "vellum", "rock", "marble", "dialog"]);
  expect([values.includes("TEST-ONLY Cloth"), values.includes("None"), values.includes("Solid"), values.includes("Blizzard Rock"), values.includes("Blizzard Low Health"), values.includes("Vanguard Stone"), values.includes("Vanguard Slate"), values.includes("Vanguard Vellum")],
    "another addon's background is offered; no-texture, solid, full-screen effects, built-in duplicates and Vanguard's own shared names are not").toEqual([true, false, false, false, false, false, false, false]);
  expect(addon.eval('return LibStub("LibSharedMedia-3.0"):Fetch("background", "Vanguard Stone", true)'), "Vanguard shares its own surfaces").toBe("Interface\\AddOns\\Vanguard\\Media\\Textures\\PanelStone");
  expect(["Slate", "Vellum"].map((name) => addon.eval(`return LibStub("LibSharedMedia-3.0"):Fetch("background", "Vanguard ${name}", true)`)), "and the painted two").toEqual(["Slate", "Vellum"].map((name) => `Interface\\AddOns\\Vanguard\\Media\\Textures\\Panel${name}`));
  for (const pick of ["slate", "vellum"]) {
    addon.eval(`ns.Theme.Settings().panelTexture = "${pick}" ns.Theme.Refresh()`);
    expect(surfaceOf(addon, "__win").slice(0, 2), `${pick} is drawn whole`).toEqual([`Panel${pick === "slate" ? "Slate" : "Vellum"}`, 1]);
  }
  addon.eval('ns.Theme.Settings().panelTexture = "TEST-ONLY Cloth" ns.Theme.Refresh()');
  expect(surfaceOf(addon, "__win").slice(0, 2), "a shared background is drawn faint").toEqual(["Cloth", addon.eval("return ns.Theme.PANEL_SURFACE.sharedAlpha")]);
  addon.eval('ns.Theme.Settings().panelTexture = "TEST-ONLY Gone" ns.Theme.Refresh()');
  expect(surfaceOf(addon, "__win"), "a name nothing shares any more draws flat").toBe(false);
});

it("theme: a fitted label (every dialog button's) shrinks to fit its button, no smaller than the floor, and grows back", () => {
  const addon = createAddon({ textFit: true });
  // The label's text scale after some Lua (`__b` is the button).
  const scale = (lua) => addon.eval(`${lua} return __b.text:GetTextScale()`);
  const floor = addon.eval("return ns.Theme.FIT_FLOOR");
  expect(scale('__b = ns.DialogButton(UIParent, "OK", 120) __b:SetPoint("CENTER")'), "a short caption keeps its size").toBe(1);
  const shrunk = scale('__b.text:SetText("A longer caption here")');
  expect(shrunk > floor && shrunk < 1, "a caption a little too wide shrinks just enough").toBe(true);
  expect(addon.eval("return __wfgTextFit(__b)"), "and then fits").toEqual({});
  expect(scale('__b.text:SetText("A caption far too long for any button of this width")'), "a much longer one stops at the floor").toBe(floor);
  expect(scale("__b:SetWidth(600) __b.__scripts.OnSizeChanged(__b, 600, 26)"), "a wider button gives it its size back").toBe(1);
  expect(scale("__b:SetWidth(120) ns.Theme.RefreshText()"), "a text size change fits it again").toBe(floor);
});

it("a button disabled and enabled again keeps its colour token: its label follows a variant change and a primary's has no shadow (B1-2)", () => {
  const addon = loggedIn();
  addon.eval(`
    local function make(kind)
      local b = ns.DialogButton(CreateFrame("Button", nil, UIParent), "Go", 100, kind)
      b:Disable() b:Enable()
      return b
    end
    TEST_Plain, TEST_Primary = make(), make("primary")`);
  addon.eval('ns.Theme.Settings().variant = "vellum" ns.Theme.Refresh()');
  const vellumText = tok(addon, "text").slice(0, 3);
  expect(addon.eval("return { TEST_Plain.text:GetTextColor() }").slice(0, 3), "the label follows the variant's text").toEqual(vellumText);
  expect(addon.eval("return TEST_Primary.text.__shadowColor[4]"), "a primary's void label has no shadow after the cycle").toBe(0);
  expect(addon.eval("return ns.Theme.ColorToken(TEST_Plain.text)"), "the token is remembered again").toBe("text");
});

it("a selected row's rail is sized again after a UI scale change: 1.5 units in whole screen pixels, two at least (B1-4, style guide review finding 4)", () => {
  const addon = loggedIn("GetPhysicalScreenSize = function() return 2560, 1440 end");
  addon.eval(`TEST_Row = ns.Widgets.Row(CreateFrame("Frame", nil, UIParent), nil, { width = 300 }) ns.Theme.SelectRow(TEST_Row, true)`);
  // The rail's width in screen pixels now.
  const railPixels = () => addon.eval("return ns.Theme.RowParts(TEST_Row).rail:GetWidth() * TEST_Row:GetEffectiveScale() * 1440 / 768");
  expect(railPixels(), "three pixels at UI scale 1 (1.5 units at 1.875 pixels a unit)").toBeCloseTo(3, 9);
  addon.eval("UIParent:SetScale(0.533)");
  addon.fire("UI_SCALE_CHANGED");
  addon.update(0.1);
  expect(railPixels(), "two after the UI scale drops to a pixel a unit (the floor)").toBeCloseTo(2, 9);
});

it("a disabled primary drops its accent fill and takes it back when enabled, through a theme refresh too (B1-1)", () => {
  const addon = loggedIn();
  addon.eval('TEST_Go = ns.DialogButton(CreateFrame("Button", nil, UIParent), "Go", 100, "primary") TEST_Plain = ns.DialogButton(CreateFrame("Button", nil, UIParent), "Plain", 100)');
  // Whether the primary button's accent fill is drawn.
  const fillShown = () => addon.eval("return TEST_Go.fill.bg:IsShown()");
  expect(fillShown(), "enabled: the brass fill").toBe(true);
  addon.eval("TEST_Go:Disable() ns.Theme.Refresh()");
  expect(fillShown(), "disabled: the fill is gone, a refresh does not bring it back").toBe(false);
  addon.eval("TEST_Go:Enable()");
  expect(fillShown(), "enabled again: the brass fill is back").toBe(true);
  expect(addon.eval("return TEST_Plain.fill"), "a secondary never had one").toBe(null);
});

it("H27-4-2: with Safer colours the reputation bar and the zone name leave the red-green axis, and sanctuary stays apart from the blue", () => {
  const addon = loggedIn("");
  // A token's colour as rrggbb.
  const hex = (name) => addon.eval(`return ns.Theme.Hex("${name}")`).slice(2);
  const names = ["repHostile", "repUnfriendly", "repNeutral", "repFriendly", "zoneHostile", "zoneFriendly", "zoneSanctuary"];
  addon.eval("ns.Theme.Settings().colorAssist = true");
  expect(names.map(hex), "on: the reactions' vermilion, yellow and blue, an amber unfriendly, and a light violet sanctuary").toEqual(["e0663a", "f5a623", "e8d25a", "4a9be8", "e0663a", "4a9be8", "dcc8ff"]);
  expect(hex("zoneContested"), "contested keeps its colour").toBe("ffb300");
  // The sanctuary violet's smallest CIELAB distance from the other zone colours under normal sight, protanopia, deuteranopia and tritanopia (Vienot simulations).
  const lin = (h) => [0, 2, 4].map((i) => { const c = parseInt(h.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  // Linear RGB to CIELAB (D65).
  const lab = (rgb) => {
    const xyz = [[0.4124, 0.3576, 0.1805, 0.9505], [0.2126, 0.7152, 0.0722, 1], [0.0193, 0.1192, 0.9505, 1.089]].map((r) => (r[0] * rgb[0] + r[1] * rgb[1] + r[2] * rgb[2]) / r[3]);
    const f = xyz.map((v) => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116));
    return [116 * f[1] - 16, 500 * (f[0] - f[1]), 200 * (f[1] - f[2])];
  };
  // Normal sight, then protanopia, deuteranopia and tritanopia, as linear RGB matrices.
  const eyes = [[[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
    [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]], [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]]];
  // A colour in CIELAB as one eye sees it.
  const seen = (eye, h) => lab(eye.map((r) => Math.min(1, Math.max(0, r[0] * lin(h)[0] + r[1] * lin(h)[1] + r[2] * lin(h)[2]))));
  const apart = eyes.flatMap((eye) => ["4a9be8", "e8d25a", "e0663a", "ffb300"].map((h) => Math.hypot(...seen(eye, "dcc8ff").map((v, i) => v - seen(eye, h)[i]))));
  expect(Math.min(...apart) >= 18, `sanctuary stays at least 18 apart (got ${Math.min(...apart).toFixed(1)})`).toBe(true);
  const unfriendly = eyes.flatMap((eye) => ["e0663a", "e8d25a"].map((h) => Math.hypot(...seen(eye, "f5a623").map((v, i) => v - seen(eye, h)[i]))));
  expect(Math.min(...unfriendly) >= 14, `unfriendly stays apart from hostile and neutral (got ${Math.min(...unfriendly).toFixed(1)})`).toBe(true);
});

it("theme listeners run guarded: one that errors is reported and the listeners after it still run", () => {
  const addon = loggedIn("");
  addon.eval('ns.Theme.OnChanged(function() error("TEST-ONLY listener") end) ns.Theme.OnChanged(function() __afterBad = true end)');
  expectErrors("theme change: eval:2: TEST-ONLY listener");
  addon.slash("accent jade");
  expect(addon.eval("return __afterBad"), "the next listener ran").toBe(true);
});

// A plate whose aura rows the client holds back in a fight (aura information secret: Blizzard_AuraContainerShared.lua:108
// AccessRestrictionFlags, Blizzard_AuraContainerUtil.lua:403 ApplyAccessRestrictions; IsForbidden says no while
// CanBeAccessedInContext says false, SimpleFrameScriptObjectAPIDocumentation.lua:45), with the errors so far noted.
function heldPlate(client) {
  const addon = loggedIn(UNITS_ENV + PLATE_ENV, { client });
  addon.fire("NAME_PLATE_UNIT_ADDED", "nameplate1");
  addon.eval(`__rows = {} local plates = ns.GetModule("Nameplates")
    for _, key in ipairs(plates.ROWS) do local row = plates.plates.nameplate1[key] if row then __rows[#__rows + 1] = row.frame end end`);
  addon.eval('__wfgWorld.aurasSecret = true __wfgWorld.combat(true) for _, row in ipairs(__rows) do __wfgWorld.holdAccess(row) end __wfgStub.fire("UNIT_AURA", "nameplate1")');
  addon.advance(1);
  addon.eval("__before = #ns.errors");
  return addon;
}

// The errors caught since heldPlate noted the count, one per line.
const newErrors = (addon) => addon.eval("local texts = {} for i = __before + 1, #ns.errors do texts[#texts + 1] = tostring(ns.errors[i].text) end return table.concat(texts, '\\n')");

// Counts the theme's refreshes from here on in __refreshes.
const COUNT_REFRESH = "__refreshes = 0 local refresh = ns.Theme.Refresh ns.Theme.Refresh = function() __refreshes = __refreshes + 1 return refresh() end";

for (const [name, client] of [["Forever", FOREVER_CLIENT], ["Retail", RETAIL_CLIENT]]) {
  it(`held aura icons (${name}): a theme or scale change in a fight leaves them alone without an error, and keeps them`, () => {
    const addon = heldPlate(client);
    expect(addon.eval("return #__rows > 0"), "the plate has aura rows to hold").toBe(true);
    addon.eval("ns.Theme.SetAccent(1, 0, 0) ns.Theme.SetTexelSnap(true)");
    addon.fire("UI_SCALE_CHANGED");
    addon.advance(1);
    expect(newErrors(addon), "no forbidden-object errors").toBe("");
    expect(addon.eval("return ns.Theme.heldBack"), "the walks noted what they left").toBe(true);
  });

  it(`held aura icons (${name}): they take the new look once, when aura information is plain again`, () => {
    const addon = heldPlate(client);
    addon.eval("ns.Theme.SetAccent(1, 0, 0) __wfgWorld.combat(false) " + COUNT_REFRESH);
    addon.fire("ADDON_RESTRICTION_STATE_CHANGED", 0, 0);
    addon.advance(1);
    expect(addon.eval("return { __refreshes, ns.Theme.heldBack }"), "out of combat in a key, auras still secret: no refresh yet").toEqual([0, true]);
    addon.eval("__wfgWorld.aurasSecret = false for _, row in ipairs(__rows) do __wfgWorld.releaseAccess(row) end");
    addon.fire("ADDON_RESTRICTION_STATE_CHANGED", 0, 0);
    addon.advance(1);
    expect(addon.eval("return { __refreshes, ns.Theme.heldBack == nil }"), "let go: one refresh, nothing held back").toEqual([1, true]);
    addon.fire("ADDON_RESTRICTION_STATE_CHANGED", 0, 0);
    addon.advance(1);
    expect(addon.eval("return __refreshes"), "nothing held back: no more refreshes").toBe(1);
    expect(newErrors(addon), "and no errors").toBe("");
  });

  it(`held aura icons (${name}): one still held when the others are let go is noted again for the next catch-up`, () => {
    const addon = heldPlate(client);
    addon.eval("ns.Theme.SetAccent(1, 0, 0) __wfgWorld.combat(false) " + COUNT_REFRESH);
    addon.eval("__wfgWorld.aurasSecret = false for i = 2, #__rows do __wfgWorld.releaseAccess(__rows[i]) end");
    expect(addon.eval("ns.Theme.heldBack = true ns.Theme.CatchUpHeld() return { __refreshes, ns.Theme.heldBack }"), "one refresh, and the row still held is noted").toEqual([1, true]);
  });
}

it("held aura icons: a region the client closed for good is still forgotten, not kept as held", () => {
  const addon = loggedIn();
  const out = addon.eval(`local T = ns.Theme
    __f = CreateFrame("Frame", nil, UIParent) T.Panel(__f)
    __f.IsForbidden = function() return true end
    __f.CanBeAccessedInContext = function() return false end
    T.heldBack = nil
    T.Repaint()
    return { T.Held(__f), T.heldBack == nil }`);
  expect(out).toEqual([false, true]);
});

// H45-14-1: a padded square panel's fill, edges, surface and shadow are placed again at the scale of the repaint.
const PAD_OFFSETS = `local k = __p:GetEffectiveScale() * 1080 / 768 local out = {}
  for _, r in ipairs({ __p:GetRegions() }) do
    for _, pt in pairs(r.__points or {}) do out[#out + 1] = { pt.x * k, pt.y * k } end
  end return out`;
// The offsets with an x or y between screen pixels.
const offPixel = (offsets) => offsets.filter((o) => o.some((v) => Math.abs(v - Math.round(v)) > 1e-6));

it("a padded square panel's fill, edges, surface and shadow land on whole pixels after a UI scale change (H45-14-1)", () => {
  const addon = loggedIn("GetPhysicalScreenSize = function() return 1920, 1080 end");
  addon.eval('__p = ns.Theme.Panel(CreateFrame("Frame", nil, UIParent), { pad = 12, shadow = true })');
  addon.eval("UIParent:SetScale(0.8)");
  addon.fire("UI_SCALE_CHANGED");
  addon.update(0.1);
  const after = addon.eval(PAD_OFFSETS);
  expect(after.length, "the panel's parts are anchored").toBeGreaterThan(10);
  expect(offPixel(after), "no offset between screen pixels").toEqual([]);
});

it("a padded square panel stays on whole pixels when Pixel-perfect scale goes on, with the sliced shadow too (H45-14-1)", () => {
  const saved = "VanguardDB = { profiles = { Default = { theme = { sliceRings = true } } } }";
  const addon = loggedIn("GetPhysicalScreenSize = function() return 1920, 1080 end", { savedVariables: saved });
  addon.eval('__p = ns.Theme.Panel(CreateFrame("Frame", nil, UIParent), { pad = 12, shadow = true }) ns.Theme.SetPixelScale(true)');
  addon.update(0.1);
  const after = addon.eval(PAD_OFFSETS);
  expect(after.length, "the panel's parts are anchored").toBeGreaterThan(4);
  expect(offPixel(after), "no offset between screen pixels").toEqual([]);
});

it("H48-5-1 the standard font list names the 15 point shadow font as the game does, Game15Font_Shadow", () => {
  const addon = loggedIn();
  // Blizzard_Fonts_Shared/Shared/Fonts.xml:1477 declares Game15Font_Shadow (both clients); no Game15FontShadow exists.
  const names = addon.eval("return ns.Theme.FONT_OBJECTS.standard");
  expect([names.includes("Game15Font_Shadow"), names.includes("Game15FontShadow")], "the real name is listed, the misspelling is not").toEqual([true, false]);
});

it("a window meter sizes its track and round ends to its height, and again when its height changes", () => {
  const addon = loggedIn();
  // The meter's left and right end widths and its track's height, after sizing the bar to h.
  const ends = (h) => addon.eval(`__meter:SetHeight(${h}) ns.Theme.PlaceMeter(__meter)
    local m = ns.Theme.meters[__meter] return { m.left:GetWidth(), m.right:GetWidth() }`);
  addon.eval('__meter = CreateFrame("StatusBar", nil, UIParent) __meter:SetSize(120, 6) ns.Theme.Meter(__meter)');
  expect(ends(6), "each end half the height").toEqual([3, 3]);
  expect(ends(10), "a taller bar, wider ends").toEqual([5, 5]);
  expect(addon.eval("return ns.Theme.Meter(__meter) == __meter and ns.Theme.meters[__meter] ~= nil"), "made once, safe to run again").toBe(true);
});

it("H68-b-1 a window meter skinned again (a window shown a second time) keeps its capsule track", () => {
  const addon = loggedIn();
  // The alphas of the meter's three track parts after each skin; GW.SkinProgress fades the bar's regions every time.
  const out = addon.eval(`local T, GW = ns.Theme, ns.GetModule("Windows")
    local bar = CreateFrame("StatusBar", nil, UIParent)
    bar:SetSize(200, 12)
    bar:SetStatusBarTexture("TEST-ONLY-GAME-FILL")
    local function alphas() local t = T.meters[bar].track return { t[1]:GetAlpha(), t[2]:GetAlpha(), t[3]:GetAlpha() } end
    GW.SkinProgress(bar)
    local first = alphas()
    GW.SkinProgress(bar)
    return { first, alphas(), bar:GetStatusBarTexture():GetAlpha() }`);
  expect(out, "the track and the fill stay drawn after the second skin").toEqual([[1, 1, 1], [1, 1, 1], 1]);
});

it("H68-b-6 an edit box's text sits 8 in from its sides (the style guide's edit box)", () => {
  const addon = loggedIn();
  expect(addon.eval("return ns.Widgets.Input(UIParent).__textInsets"), "left, right, top, bottom").toEqual([8, 8, 0, 0]);
});

it("H68-b-5 a dropdown menu's rows sit 4 in from its edges (the style guide's padding), clear of its rounded corners", () => {
  const addon = loggedIn();
  // The first row's top-left offsets, the menu's height for three rows, and its corner in pixels.
  const out = addon.eval(`local W, T = ns.Widgets, ns.Theme
    local d = W.Dropdown(UIParent, { { "a", "A" }, { "b", "B" }, { "c", "C" } }, function() return "a" end, print)
    d:GetScript("OnClick")(d)
    local p = Vanguard_Menu.items[1].__points.TOPLEFT
    return { p.x, p.y, Vanguard_Menu:GetHeight(), T.CornerAt(Vanguard_Menu, "TOPLEFT") / T.Pixel(Vanguard_Menu) }`);
  expect(out, "rows 4 in, three rows of 20 and the padding top and bottom, a card's corner (8 px here: 6 units)").toEqual([4, -4, 68, 8]);
});

// Cliff (2026-12-06): "make sure all buttons get those changes if applicable": the stacked gap, for every button the
// game set flush against another (the mail window's Reply, Delete and Cancel: RIGHT on the next one's LEFT, 0, 0).
it("theme: a button set flush against another stands T.SPACE.tight off it, in a row or a column; others keep their place", () => {
  const addon = loggedIn();
  const out = addon.eval(`
    local T = ns.Theme
    local cancel = CreateFrame("Button", nil, UIParent)
    cancel:SetPoint("BOTTOMRIGHT", UIParent, "BOTTOMRIGHT", -10, 10)
    local delete = CreateFrame("Button", nil, UIParent)
    delete:SetPoint("RIGHT", cancel, "LEFT", 0, 0)
    local below = CreateFrame("Button", nil, UIParent)
    below:SetPoint("TOPLEFT", cancel, "BOTTOMLEFT", 0, -1)
    below:SetPoint("TOPRIGHT", cancel, "BOTTOMRIGHT", 0, -1)
    local apart = CreateFrame("Button", nil, UIParent)
    apart:SetPoint("LEFT", cancel, "RIGHT", 6, 0)
    local onText = CreateFrame("Button", nil, UIParent)
    onText:SetPoint("LEFT", CreateFrame("Frame", nil, UIParent), "RIGHT", 0, 0)
    local icon = CreateFrame("Button", nil, UIParent)
    icon:SetPoint("LEFT", cancel, "RIGHT", 0, 0)
    local protected = CreateFrame("Button", nil, UIParent, "SecureActionButtonTemplate")
    protected:SetPoint("LEFT", cancel, "RIGHT", 0, 0)
    for _, b in ipairs({ cancel, delete, below, apart, onText, protected }) do T.Button(b) end
    T.Button(icon, "icon")
    local function at(b, i) local p, _, rp, x, y = b:GetPoint(i) return { p, rp, x, y } end
    return { at(delete, 1), at(below, 1), at(below, 2), at(apart, 1), at(onText, 1), at(icon, 1), at(protected, 1), at(cancel, 1),
      T.NeighbourShift(nil, cancel, "LEFT", 0, 0) == nil }`);
  const tight = 4;
  expect(out[0], "beside: moved left, a tight gap from the one it was flush against").toEqual(["RIGHT", "LEFT", -tight, 0]);
  expect([out[1], out[2]], "under, by both top corners: moved down at both").toEqual([["TOPLEFT", "BOTTOMLEFT", 0, -tight], ["TOPRIGHT", "BOTTOMRIGHT", 0, -tight]]);
  expect(out[3], "already apart: left where the game put it").toEqual(["LEFT", "RIGHT", 6, 0]);
  expect(out[4], "flush against a frame that is no button: left alone").toEqual(["LEFT", "RIGHT", 0, 0]);
  expect([out[5], out[6]], "a HUD icon and a protected button: never moved").toEqual([["LEFT", "RIGHT", 0, 0], ["LEFT", "RIGHT", 0, 0]]);
  expect(out[7], "a button anchored to the screen keeps its place").toEqual(["BOTTOMRIGHT", "BOTTOMRIGHT", -10, 10]);
  expect(out[8], "an anchor the client hides (a secret point) is no neighbour").toBe(true);
});

// Style guide review, a nit: the label colour on an accent is read without building tables, and names its token.
it("theme: onAccent names the better of void and text on the accent", () => {
  const addon = loggedIn();
  expect(addon.eval(`return ns.Theme.OnAccent()`), "brass: void").toBe("void");
  addon.slash("accent 203070");
  expect(addon.eval(`return ns.Theme.OnAccent()`), "a dark blue: text").toBe("text");
});

it("Shadows around windows: off hides a floating panel's shadow ring and corner wedges at once; slots, menus and the HUD keep theirs", () => {
  const addon = loggedIn(CLICK_LUA + `ns.Theme.Settings().hudShadow = true ns.Theme.Settings().corners = "rounded"
    __win = ns.Theme.Panel(CreateFrame("Frame", nil, UIParent), { shadow = true })
    __hud = ns.Theme.HudPanel(CreateFrame("Frame", nil, UIParent))
    __slot = ns.Theme.Slot(CreateFrame("Frame", nil, UIParent))
    __menu = ns.Theme.Menu(CreateFrame("Frame", nil, UIParent))`);
  // Shown shadow ring pieces and shown corner wedges on a frame.
  const shadows = (name) => addon.eval(`local ring, wedges = 0, 0
    for _, w in ipairs(__wfgStub.frames) do
      if w.__parent == ${name} and w.__texture and w:IsShown() then
        if w.__texture:find("Shadow") then ring = ring + 1 elseif w.__texture:find("CornerWedge") then wedges = wedges + 1 end
      end
    end
    return { ring, wedges }`);
  expect(addon.eval("return ns.Theme.Settings().windowShadow"), "on by default").toBe(true);
  expect(shadows("__win"), "a window wears its eight-piece ring and four wedges").toEqual([8, 4]);
  addon.eval('ns.Options.Show("general")');
  expect(addon.eval('return __click("Shadows around windows") and ns.Theme.Settings().windowShadow'), "the switch turns it off").toBe(false);
  expect(addon.eval("return Vanguard_Options.reload:IsShown()"), "at once, no reload").toBe(false);
  expect([shadows("__win"), shadows("Vanguard_Options")], "the window and the options window lose ring and wedges").toEqual([[0, 0], [0, 0]]);
  expect([shadows("__hud")[0], shadows("__slot")[0], shadows("__menu")[0]], "the HUD's shadow (Soft shadows under frames), a slot's and a menu's (all that parts it from the window under it) stay").toEqual([8, 8, 8]);
  addon.eval('__click("Shadows around windows")');
  expect(shadows("__win"), "on again, ring and wedges come back").toEqual([8, 4]);
  // Each shadow texture's gradient alpha at its bottom and top, by texture name and tex coord.
  const light = (name) => addon.eval(`local out = {}
    for _, w in ipairs(__wfgStub.frames) do
      if w.__parent == ${name} and w.__texture and (w.__texture:find("Shadow") or w.__texture:find("CornerWedge")) then
        local g, tc = w.__gradient, w.__texCoord
        out[#out + 1] = { w.__texture:match("[^\\\\]+$"), tc[1], tc[3], g and g[2][4] or false, g and g[3][4] or false }
      end
    end
    return out`);
  const lit = light("__win");
  // One window texture's [bottom, top] gradient alpha, by its art and the left and top of its tex coord.
  const pick = (art, l, t) => lit.find((e) => e[0] === art && e[1] === l && e[2] === t).slice(3);
  expect([pick("Shadow", 0.25, 0), pick("Shadow", 0, 0), pick("Shadow", 0.25, 0.75), pick("Shadow", 0, 0.75)], "lit from above: top edge and corner faint, bottom ones strong").toEqual([[0.25, 0.25], [0.25, 0.25], [0.75, 0.75], [0.75, 0.75]]);
  expect(pick("Shadow", 0, 0.25), "the sides run from strong at the bottom to faint at the top, meeting the corners").toEqual([0.75, 0.25]);
  expect(lit.filter((e) => e[0] === "CornerWedge").map((e) => e[3]).sort(), "the rounded corners' wedges match the ring beside them").toEqual([0.25, 0.25, 0.75, 0.75]);
  expect(light("__slot").every((e) => e[3] === false), "a slot's small shadow stays even").toBe(true);
  const off = loggedIn('__win = ns.Theme.Panel(CreateFrame("Frame", nil, UIParent), { shadow = true })', { savedVariables: "VanguardDB.profiles = { Default = { theme = { windowShadow = false } } }" });
  expect(off.eval("local n = 0 for _, w in ipairs(__wfgStub.frames) do if w.__parent == __win and w.__texture and w.__texture:find('Shadow') and w:IsShown() then n = n + 1 end end return n"), "saved off, a window is drawn without one").toBe(0);
});
