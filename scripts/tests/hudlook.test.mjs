// The HUD look (Core/HudLook.lua): Shield, the default, points every unit frame away from the character, fills its
// bars toward it, mirrors the target's texts and draws a hairline in your rim and your target's; Plain gives the
// flat frames back. The tools take the shield cuts under Shield, and the keystone (Modules/Keystone.lua) stands
// between your frame and your target's. docs/features/look-and-layout.md (HUD look) and unit-frames.md (Keystone).
import { expect, it } from "vitest";
import { CLICK_LUA, NO_RAID, TOOLS_ENV, UNITS_ENV, isTok, loggedIn, setCombat, tok } from "./helpers.mjs";

// The frames on Plain from the start (a profile that kept it), with no raid frames.
const PLAIN = { savedVariables: 'VanguardDB = { profiles = { Default = { modules = { RaidFrames = false }, theme = { hudLook = "plain" } } } }' };

// TEST-ONLY duration objects, so the keystone's ring has a global cooldown to sweep.
const GCD_ENV = `
  __gcdAsked = {}
  C_Spell.GetSpellCooldownDuration = function(id) __gcdAsked[#__gcdAsked + 1] = id return { __duration = "gcd" } end
`;

// A unit frame's shape (TEST-ONLY reads): half its height in whole pixels (a point's depth), each corner's size in
// pixels and look, which edges show (the border's and the hairline's alike), the health bar's masks by corner, whether
// the bars fill from the right, and where the name and the health text anchor on the health bar.
const SHAPE_LUA = `local f, T = Vanguard_%KEY%, ns.Theme
  local px, corners, edges = T.Pixel(f), {}, {}
  for _, p in ipairs({ "TOPLEFT", "TOPRIGHT", "BOTTOMLEFT", "BOTTOMRIGHT" }) do corners[#corners + 1] = math.floor(T.CornerAt(f, p) / px + 0.5) .. " " .. tostring(T.CornerLook(f, p)) end
  for _, r in ipairs({ f:GetRegions() }) do
    if tostring(r.__texture):find("WHITE8X8") and r:IsShown() then
      if r:GetWidth() == px and r:GetHeight() > 20 then edges[r.__points.TOPLEFT and "LEFT" or "RIGHT"] = true end
      if r:GetHeight() == px and r:GetWidth() > 20 then edges[r.__points.TOPLEFT and "TOP" or "BOTTOM"] = true end
    end
  end
  local sides = {}
  for side in pairs(edges) do sides[#sides + 1] = side end
  table.sort(sides)
  local masks = {}
  for i, m in ipairs(f.health:GetStatusBarTexture().__masks or {}) do masks[i] = next(m.__points) .. " " .. tostring(m.__texture):match("[^\\\\]+$") end
  table.sort(masks)
  local function at(fs) local p, rel, relPoint, x = fs:GetPoint(1) return p .. " " .. relPoint .. " " .. math.floor(x * 100 + 0.5) / 100 end
  return { half = math.floor(f:GetHeight() / px / 2), corners = corners, edges = sides, masks = masks, reverse = f.health:GetReverseFill() and f.power:GetReverseFill(),
    name = at(f.level or f.name), health = at(f.healthText), justify = f.name.__justifyH }`;

// The shape of the unit frame `key`.
const shape = (addon, key) => addon.eval(SHAPE_LUA.replace("%KEY%", key));

// The baked depth a point of `depth` pixels draws its line from (Core/HudLook.lua T.PointLine).
const baked = (depth) => [12, 14, 16, 18, 20, 22, 24, 30, 36].reduce((best, d) => (Math.abs(d - depth) < Math.abs(best - depth) ? d : best));

// The shown one-pixel lines on a frame in a token's colour: the hairline's edges (TEST-ONLY reads).
const hairlines = (addon, key, token) => addon.eval(`local f, T, n = Vanguard_${key}, ns.Theme, 0
  local r, g, b = T.RGB("${token}")
  for _, t in ipairs({ f:GetRegions() }) do
    local tr, tg, tb = t:GetVertexColor()
    local thin = t:GetWidth() == T.Pixel(f) or t:GetHeight() == T.Pixel(f)
    if t:IsShown() and thin and math.abs(tr - r) < 1e-6 and math.abs(tg - g) < 1e-6 and math.abs(tb - b) < 1e-6 then n = n + 1 end
  end
  return n`);

// How many shown corner pieces of an art a frame has (TEST-ONLY reads).
const pieces = (addon, name, art) => addon.eval(`local n = 0 for _, r in ipairs({ ${name}:GetRegions() }) do if tostring(r.__texture):find("${art}") and r:IsShown() then n = n + 1 end end return n`);

it("Shield (the default): the player frame points left and the target right, each point half the frame deep, with no border up the pointed end and the bars cut to it", () => {
  const addon = loggedIn(UNITS_ENV + CLICK_LUA, NO_RAID);
  expect(addon.eval("return { ns.Theme.Settings().hudLook, ns.Theme.HudLook() }"), "the setting and the look").toEqual(["shield", "shield"]);
  const player = shape(addon, "player");
  const half = player.half;
  expect(half > 12 && player.corners, "the player's two left corners are points half the frame's height deep (whole pixels), its right corners square").toEqual([`${half} point`, "0 nil", `${half} point`, "0 nil"]);
  expect(player.edges, "the border and the hairline run along the top, the bottom and the square end only").toEqual(["BOTTOM", "RIGHT", "TOP"]);
  expect(player.masks, "the health bar is cut at the two left corners with the point masks").toEqual(["BOTTOMLEFT PointMaskBL", "TOPLEFT PointMask"]);
  const target = shape(addon, "target");
  expect([target.corners, target.edges, target.masks], "the target mirrors: points on the right").toEqual([["0 nil", `${half} point`, "0 nil", `${half} point`], ["BOTTOM", "LEFT", "TOP"], ["BOTTOMRIGHT PointMaskBR", "TOPRIGHT PointMaskTR"]]);
  const tot = shape(addon, "targettarget");
  expect([tot.half < half, tot.corners], "the target of target points right too, half its own 24-unit height deep").toEqual([true, ["0 nil", `${tot.half} point`, "0 nil", `${tot.half} point`]]);
  expect([shape(addon, "focus").corners[0], shape(addon, "pet").corners[0]], "focus and pet point left with the player").toEqual([`${shape(addon, "focus").half} point`, `${tot.half} point`]);
  expect([pieces(addon, "Vanguard_focus", `PointLine${baked(shape(addon, "focus").half)}`), pieces(addon, "Vanguard_player", `PointLine${baked(half)}`), pieces(addon, "Vanguard_player", "PointFill"), pieces(addon, "Vanguard_player", "CornerCutLine")], "the point's two line pieces are the line baked nearest its depth (the player's hairline adds two), with fills under them, and no 8-pixel cuts").toEqual([2, 4, 2, 0]);
});

it("Shield: fills grow toward the character, the target's texts and marks mirror the player's, and a brass hairline runs in both rims, brighter in a fight", () => {
  const addon = loggedIn(UNITS_ENV + CLICK_LUA, NO_RAID);
  const [player, target, focus] = ["player", "target", "focus"].map((k) => shape(addon, k));
  expect([player.reverse, target.reverse, focus.reverse, shape(addon, "pet").reverse], "left-pointing frames fill from the right (the inner edge), the target from the left").toEqual([true, false, true, true]);
  expect([player.name, player.health, player.justify], "the player's level stands before its name, the two centred on the plate over the frame; the health text at the right end").toEqual(["RIGHT LEFT -4", "RIGHT RIGHT -10", "CENTER"]);
  expect([target.name, target.health, target.justify], "the target's the same on its plate, its health text at the left end").toEqual(["RIGHT LEFT -4", "LEFT LEFT 26", "CENTER"]);
  expect(addon.eval("local t = Vanguard_target return { (select(3, t.class:GetPoint(1))), (select(4, t.class:GetPoint(1))), (select(3, t.tag:GetPoint(1))), (select(4, t.tag:GetPoint(1))), (select(3, Vanguard_player.combat:GetPoint(1))) }"), "the diamond and tag mark sit on the target's crossbar finials, the badge beside the player's plate toward the character").toEqual(["CENTER", 0, "CENTER", 0, "RIGHT"]);
  expect([hairlines(addon, "player", "accentDim"), hairlines(addon, "target", "accentDim"), hairlines(addon, "focus", "accentDim")], "three hairline edges (not up the point) in the dim accent on your frame and your target's, none on the focus").toEqual([3, 3, 0]);
  setCombat(addon, true);
  addon.eval("ns.GetModule('UnitFrames').RefreshCombat()");
  expect([hairlines(addon, "player", "accent"), hairlines(addon, "player", "accentDim")], "in a fight the player's hairline steps up to the accent").toEqual([3, 0]);
  setCombat(addon, false);
  expect(hairlines(addon, "player", "accentDim"), "and back when it ends").toBe(3);
});

it("Plain: the HUD look row under Look gives the flat frames back at once, texts in their old places, the shield cuts following the switch", () => {
  const addon = loggedIn(UNITS_ENV + CLICK_LUA, NO_RAID);
  addon.slash("");
  addon.eval('__click("HUD look") __click("HUD look") __click("HUD look") __click("HUD look")');
  expect(addon.eval("return VanguardDB.profiles.Default.theme.hudLook"), "the cycle row (Shield, Hairline, Rimmed, Tabs, Plain) saves Plain").toBe("plain");
  const target = shape(addon, "target");
  expect([target.corners, target.edges, target.reverse, target.name, target.health, target.justify], "the target has 8-pixel cuts on every corner, four edges, fills from the left, its name centred on its plate and its health text at the right end")
    .toEqual([["8 cut", "8 cut", "8 cut", "8 cut"], ["BOTTOM", "LEFT", "RIGHT", "TOP"], false, "RIGHT LEFT -4", "RIGHT RIGHT -26", "CENTER"]);
  expect(shape(addon, "player").half > 12, "the frames are still as tall").toBe(true);
  expect([shape(addon, "player").reverse, hairlines(addon, "player", "accentDim"), addon.eval("return select(3, Vanguard_target.class:GetPoint(1))")], "the player fills from the left, no hairline, the target's diamond on its crossbar's finial").toEqual([false, 0, "CENTER"]);
  addon.eval('__click("Shield corners on unit frames")');
  expect(shape(addon, "target").corners, "the switch off squares them").toEqual(["0 nil", "0 nil", "0 nil", "0 nil"]);
  addon.eval('__click("HUD look")');
  expect([addon.eval("return ns.Theme.Settings().hudLook"), shape(addon, "target").corners[1]], "cycling back to Shield points them again whatever the switch says").toEqual(["shield", `${shape(addon, "target").half} point`]);
  expect(addon.eval('ns.Theme.Settings().hudLook = "pennant" return ns.Theme.HudLook()'), "a saved look no release knows reads as Plain").toBe("plain");
});

it("H45-D-G3A4 a HUD look picked in a fight is dropped when the profile changes before the fight ends", () => {
  const addon = loggedIn(UNITS_ENV + CLICK_LUA, NO_RAID);
  addon.slash("");
  setCombat(addon, true);
  addon.eval('__click("HUD look")');
  addon.eval("ns.ProfileChanged()");
  setCombat(addon, false);
  expect(addon.eval("return ns.Theme.Settings().hudLook"), "the new profile keeps its own look").toBe("shield");
});

// A theme reset in a fight (H46-4-1): the frames keep the look in use until the fight ends, then change in one step.
const LOOK_STATE = `local T = ns.Theme
  local out = { T.HudLook() }
  for _, key in ipairs({ "player", "target" }) do
    local f = _G["Vanguard_" .. key]
    local p, _, rel = f.healthText:GetPoint(1)
    out[#out + 1] = key .. " " .. tostring(T.CornerLook(f, "TOPRIGHT")) .. " reverse=" .. tostring(f.health:GetReverseFill() == true) .. " text=" .. p .. ">" .. rel
  end
  return out`;

it("H46-4-1 Reset theme in a fight keeps the look in use until the fight ends, then lands it in one step", () => {
  const addon = loggedIn(UNITS_ENV + CLICK_LUA, { savedVariables: 'VanguardDB = { profiles = { Default = { modules = { RaidFrames = false }, theme = { hudLook = "hairline", accent = { 0.1, 0.9, 0.1, 1 } } } } }' });
  const before = addon.eval(LOOK_STATE);
  setCombat(addon, true);
  addon.eval("ns.Options.ResetTheme()");
  expect(addon.eval(LOOK_STATE), "plates and bars stay together in the fight").toEqual(before);
  expect(addon.eval("return ns.Theme.Settings().accent[1]"), "the rest of the theme is reset at once").not.toBe(0.1);
  setCombat(addon, false);
  expect(addon.eval("return ns.Theme.Settings().hudLook")).toBe("shield");
  expect(addon.eval(LOOK_STATE)[0]).toBe("shield");
});

it("H46-4-1 a look picked earlier in the fight gives way to the reset's, and a reset out of a fight only drops a stale pick", () => {
  const addon = loggedIn(UNITS_ENV + CLICK_LUA, { savedVariables: 'VanguardDB = { profiles = { Default = { modules = { RaidFrames = false }, theme = { hudLook = "hairline" } } } }' });
  addon.slash("");
  setCombat(addon, true);
  addon.eval('__click("HUD look")');
  addon.eval("ns.Options.ResetTheme()");
  setCombat(addon, false);
  expect(addon.eval("return ns.Theme.Settings().hudLook"), "the reset's look, not the old pick").toBe("shield");
  addon.eval('ns.Theme.Settings().hudLook = "plain"');
  addon.eval("ns.Options.ResetTheme()");
  expect(addon.eval("return ns.Theme.HudLook()"), "out of a fight it applies at once").toBe("shield");
  setCombat(addon, true);
  addon.eval("ns.Options.ResetTheme()");
  expect(addon.eval("return ns.Theme.HudLook()"), "already the default in a fight: nothing to hold back").toBe("shield");
  setCombat(addon, false);
});

// Plain look, Shield corners off and a player portrait (H69-m-1): the player frame's top-left corner in pixels, the HUD
// look and whether the portrait shows. Modules/UnitPortrait.lua fits() drops the portrait under a cut corner.
const SHIELD_OFF = { savedVariables: 'VanguardDB.profiles.Default = { modules = { RaidFrames = false }, theme = { roundedDefault = true, hudLook = "plain", shield = false }, UnitFrames = { playerPortrait = "class" } }' };
const SHIELD_STATE = `local T = ns.Theme
  return { T.CornerAt(Vanguard_player, "TOPLEFT") / T.Pixel(Vanguard_player), T.Settings().hudLook, Vanguard_player.portrait:IsShown() }`;

it("H69-m-1 Shield corners ticked in a fight waits for its end, the row showing the pick, so the cut and the portrait change together", () => {
  const addon = loggedIn(UNITS_ENV + CLICK_LUA, SHIELD_OFF);
  addon.slash("");
  addon.eval('ns.Options.Show("general")');
  const before = addon.eval(SHIELD_STATE);
  setCombat(addon, true);
  addon.eval('__click("Shield corners on unit frames")');
  expect(addon.eval(SHIELD_STATE), "in the fight: square, the portrait kept").toEqual(before);
  expect(addon.eval('local r for _, p in ipairs(ns.Options.PAGES) do if p.rows then for _, row in ipairs(p.rows()) do if row[2] == "Shield corners on unit frames" then r = row end end end end return r[3]()'), "the row shows the pick").toBe(true);
  setCombat(addon, false);
  const after = addon.eval(SHIELD_STATE);
  expect([after[0] > 0, after[2]], "after the fight: cut, and the portrait gone with it").toEqual([true, false]);
});

it("H69-m-R2 Reset theme in a fight with Shield corners off keeps the frames square until the fight ends", () => {
  const addon = loggedIn(UNITS_ENV, SHIELD_OFF);
  const before = addon.eval(SHIELD_STATE);
  setCombat(addon, true);
  addon.eval("ns.Options.ResetTheme()");
  expect(addon.eval(SHIELD_STATE), "in the fight: the look and the switch in use kept, the portrait with them").toEqual(before);
  setCombat(addon, false);
  const after = addon.eval(SHIELD_STATE);
  expect([after[0] > 0, after[1], after[2], addon.eval("return ns.Theme.Settings().shield")], "after the fight: the reset's Shield look and switch, cut, no portrait").toEqual([true, "shield", false, true]);
});

it("the point's line is the one baked nearest its depth, cropped to that depth and flipped to its corner", () => {
  const addon = loggedIn();
  expect(addon.eval("return ns.Theme.POINT_DEPTHS")).toEqual([12, 14, 16, 18, 20, 22, 24, 30, 36]);
  expect(addon.eval('return { ns.Theme.PointLine(18, "TOPLEFT") }'), "18 on a 32 canvas: cropped to 18/32, top left as drawn").toEqual(["PointLine18", [0, 0.5625, 0, 0.5625]]);
  expect(addon.eval('return { ns.Theme.PointLine(17.3, "BOTTOMRIGHT") }'), "17.3 takes 18, flipped both ways").toEqual(["PointLine18", [0.5625, 0, 0.5625, 0]]);
  expect(addon.eval('return { ns.Theme.PointLine(13, "TOPRIGHT") }'), "13 takes 12 (a 16 canvas), flipped across").toEqual(["PointLine12", [0.75, 0, 0, 0.75]]);
  expect(addon.eval('return { ns.Theme.PointLine(80, "BOTTOMLEFT") }'), "past the largest, 36 on a 64 canvas").toEqual(["PointLine36", [0, 0.5625, 0.5625, 0]]);
});

it("a taller target frame (a role layout) deepens its point and moves its texts; a hidden height keeps the last depth", () => {
  const addon = loggedIn(UNITS_ENV, NO_RAID);
  const before = shape(addon, "target");
  addon.eval("local UF = ns.GetModule('UnitFrames') UF.settings.targetHeight = 48 UF.ApplySizes()");
  const taller = shape(addon, "target");
  expect([taller.half > before.half, taller.corners[1], addon.eval("return Vanguard_target.vgHeight")], "deeper on 48").toEqual([true, `${taller.half} point`, 48]);
  addon.eval("local t = Vanguard_target local h = t.GetHeight t.GetHeight = function() return { __secret = true } end ns.Theme.RepaintFrame(t) t.GetHeight = h");
  expect([shape(addon, "target").corners[1], addon.eval("return #ns.errors")], "a hidden height repaints at the depth it had, without an error").toEqual([`${taller.half} point`, 0]);
  expect(addon.eval("return ns.Theme.CornerLook(ns.Theme.HudPanel(CreateFrame('Frame', nil, UIParent), { role = 'unit' }), 'TOPLEFT')"), "a unit frame with no height yet is square").toBe(null);
});

it("the tools: under Shield the bar backing takes the shield cuts while the switch is on, the cast bars keep square ends (H66-h-1), and the backing's Auto comes on", () => {
  const addon = loggedIn(UNITS_ENV + CLICK_LUA, NO_RAID);
  expect([pieces(addon, "Vanguard_CastBar_player", "CornerCutLine"), addon.eval("return ns.GetModule('ActionBars').WantsBacking()")], "the player's cast bar is not cut (its fill moves and is square), the bars want their plinth").toEqual([0, true]);
  addon.eval("ns.Theme.Settings().shield = false ns.Theme.Refresh()");
  expect([pieces(addon, "Vanguard_CastBar_player", "CornerCutLine"), shape(addon, "player").corners[0]], "the switch off: the frames keep their points").toEqual([0, `${shape(addon, "player").half} point`]);
  addon.eval('ns.Theme.Settings().shield = true ns.Theme.Settings().hudLook = "plain" ns.Theme.Refresh()');
  expect([pieces(addon, "Vanguard_CastBar_player", "CornerCutLine"), addon.eval("return ns.GetModule('ActionBars').WantsBacking()")], "Plain: the cast bar is square and Auto means no plinth").toEqual([0, false]);
  addon.eval("ns.GetModule('ActionBars').settings.backing = 'on'");
  expect(addon.eval("return ns.GetModule('ActionBars').WantsBacking()"), "On is on under any look").toBe(true);
});

// The frames on a look from the start (a profile that kept it), with no raid frames.
const onLook = (look) => ({ savedVariables: `VanguardDB = { profiles = { Default = { modules = { RaidFrames = false }, theme = { hudLook = "${look}" } } } }` });

// Where a frame's bars and texts sit (TEST-ONLY reads): the health bar's top-left offsets, the power bar's bottom inset,
// the lift of the name row's first text (the level, where shown) over the health bar's middle, the raid icon's lift, and whether the name and number are outlined.
const rows = (addon, key) => addon.eval(`local f = Vanguard_${key}
  local h, p = f.health.__points.TOPLEFT, f.power.__points.BOTTOMRIGHT
  local function lift(fs) local _, _, _, _, y = fs:GetPoint(1) return math.floor(y * 100 + 0.5) / 100 end
  return { top = { math.floor(h.x * 100 + 0.5) / 100, math.floor(h.y * 100 + 0.5) / 100 }, bottom = math.floor(p.y * 100 + 0.5) / 100,
    name = lift(f.level or f.name), icon = lift(f.raidIcon), outlined = f.name.__font[3] == "OUTLINE" and f.healthText.__font[3] == "OUTLINE" }`);

it("H45-13-3: the capped power line on a short bare frame is never negative, and sits on whole pixels", () => {
  const addon = loggedIn(UNITS_ENV + CLICK_LUA, onLook("hairline"));
  // Sizes the player frame to h and returns the height it got.
  const set = (h) => addon.eval(`local UF = ns.GetModule("UnitFrames") UF.settings.playerHeight = ${h} UF.ApplySizes() return Vanguard_player.vgHeight`);
  // Whether the power line is not negative and a whole number of pixels.
  const line = () => addon.eval("local f = Vanguard_player local px = ns.Theme.Pixel(f) local y = f.health.__points.BOTTOMRIGHT.y - 2 * f.power.__points.BOTTOMRIGHT.y return { y >= 0, math.abs(y / px - math.floor(y / px + 0.5)) < 0.001 }");
  expect(set(25), "the shortest frames the slider allows").toBe(25);
  expect(line(), "a half-pixel share is rounded, and never negative").toEqual([true, true]);
});

it("H66-h-2 the tools' Shield cuts never cross on a short frame: no deeper than half its height, whole pixels", () => {
  const addon = loggedIn(UNITS_ENV + CLICK_LUA, NO_RAID);
  addon.eval(`__short = ns.Theme.HudPanel(CreateFrame("Frame", nil, UIParent), { role = "tool" }) __short:SetSize(100, 10) ns.Theme.RepaintFrame(__short)
    __tall = ns.Theme.HudPanel(CreateFrame("Frame", nil, UIParent), { role = "tool" }) __tall:SetSize(100, 40) ns.Theme.RepaintFrame(__tall)
    __bare = ns.Theme.HudPanel(CreateFrame("Frame", nil, UIParent), { role = "tool" })`);
  // A frame's top left cut in screen pixels.
  const cutOf = (name) => addon.eval(`return ns.Theme.CornerAt(${name}, "TOPLEFT") / ns.Theme.Pixel(${name})`);
  const half = addon.eval("return math.floor(10 / ns.Theme.Pixel(__short) / 2)");
  expect([Math.round(cutOf("__short")), half < 8], "a 10-unit frame's cut is half its height in pixels, short of the 8-pixel cut").toEqual([half, true]);
  expect(Math.round(cutOf("__tall")), "a tall one keeps the full 8").toBe(8);
  expect(Math.round(cutOf("__bare")), "a frame with no height yet keeps the full 8 until it has one").toBe(8);
  addon.eval("local t = __short local h = t.GetHeight t.GetHeight = function() return { __secret = true } end ns.Theme.RepaintFrame(t) t.GetHeight = h");
  expect([Math.round(cutOf("__short")), addon.eval("return #ns.errors")], "a hidden height (a fight) keeps the cut it was painted with, with no error").toEqual([half, 0]);
});

it("Hairline: the unit frames lose their plates, the name reads over the lines, one brass line closes each frame at the bottom, the texts are outlined, the cast bar keeps its plate, and High contrast brings the plates back", () => {
  const addon = loggedIn(UNITS_ENV + CLICK_LUA, onLook("hairline"));
  const px = addon.eval("return ns.Theme.Pixel(Vanguard_player)");
  // Rounded to two decimals, as the reads are.
  const r2 = (v) => Math.round(v * 100) / 100;
  expect([addon.eval("return ns.Theme.BareOf(Vanguard_player)"), shape(addon, "player").edges, shape(addon, "focus").edges], "no fill or border shows: the only line is the hairline along the bottom, on every frame").toEqual([true, ["BOTTOM"], ["BOTTOM"]]);
  expect([hairlines(addon, "player", "accentDim"), hairlines(addon, "focus", "accentDim"), hairlines(addon, "target", "accent")], "one dim brass line per frame, none in the accent at rest").toEqual([1, 1, 0]);
  const player = rows(addon, "player");
  const health = 36 - 14 - 6 - 4 * px;
  expect([player.top, player.bottom, player.name, player.icon, player.outlined], "the bars step two pixels in past the line and start under the 14-unit name row; the name sits in that row; the raid icon clears the frame; outlined text").toEqual([[r2(2 * px), -14], r2(2 * px), r2((health + 14) / 2), 8, true]);
  expect(shape(addon, "player").corners, "square: no points, no cuts").toEqual(["0 nil", "0 nil", "0 nil", "0 nil"]);
  expect([addon.eval("return ns.Theme.BareOf(Vanguard_CastBar_player)"), pieces(addon, "Vanguard_CastBar_player", "CornerCutLine"), addon.eval("return ns.GetModule('ActionBars').WantsBacking()")], "the cast bar keeps its plate, uncut; no plinth under the bars").toEqual([false, 0, false]);
  setCombat(addon, true);
  addon.fire("PLAYER_REGEN_DISABLED");
  expect([hairlines(addon, "player", "accent"), hairlines(addon, "focus", "accentDim")], "your line steps up to the accent in a fight, the focus's stays dim").toEqual([1, 1]);
  setCombat(addon, false);
  addon.slash("variant contrast");
  expect([addon.eval("return ns.Theme.BareOf(Vanguard_player)"), shape(addon, "player").edges, rows(addon, "player").top], "High contrast wins: the plates come back, the bars back under the top edge (two pixels in, past the line)").toEqual([false, ["BOTTOM", "LEFT", "RIGHT", "TOP"], [r2(2 * px), r2(-2 * px)]]);
  addon.slash("variant default");
  addon.eval('ns.Theme.Settings().hudLook = "plain" ns.Theme.Refresh()');
  expect([hairlines(addon, "player", "accentDim"), rows(addon, "player").top, rows(addon, "player").name, rows(addon, "player").outlined], "Plain: no line, the bars a pixel in, the name on its plate, outlined as the plate's text is").toEqual([0, [r2(px), r2(-px)], 0, true]);
});

it("Rimmed: every unit frame and tool rounds four pixels with a two-line rim, the border outside and brass inside; the plinth comes on; the deck's frames keep the deck's rim", () => {
  const addon = loggedIn(UNITS_ENV + CLICK_LUA, onLook("rimmed"));
  expect([shape(addon, "player").corners, shape(addon, "target").corners[1], shape(addon, "player").masks], "four-pixel rounds on every corner, the health bar masked to them").toEqual([["4 rounded", "4 rounded", "4 rounded", "4 rounded"], "4 rounded", ["TOPLEFT CornerRoundMask", "TOPRIGHT CornerRoundMaskTR"]]);
  expect([addon.eval("return { ns.Theme.CornerLook(Vanguard_CastBar_player, 'TOPLEFT'), math.floor(ns.Theme.CornerAt(Vanguard_CastBar_player, 'TOPLEFT') / ns.Theme.Pixel(Vanguard_CastBar_player) + 0.5) }"), addon.eval("return ns.GetModule('ActionBars').WantsBacking()")], "the cast bar rounds with them and the bars want their plinth").toEqual([["rounded", 4], true]);
  expect([hairlines(addon, "player", "accentDim"), hairlines(addon, "focus", "accentDim"), hairlines(addon, "CastBar_player", "accentDim"), shape(addon, "player").edges], "a dim brass line inside the border on all four sides of every frame and tool, the border still drawn").toEqual([4, 4, 4, ["BOTTOM", "LEFT", "RIGHT", "TOP"]]);
  expect([rows(addon, "player").outlined, rows(addon, "player").name, addon.eval("return ns.Theme.BareOf(Vanguard_player)")], "outlined text on the bar, plates kept").toEqual([true, 0, false]);
  setCombat(addon, true);
  addon.fire("PLAYER_REGEN_DISABLED");
  expect([hairlines(addon, "player", "accent"), hairlines(addon, "target", "accentDim")], "your rim's inner line steps up to the accent in a fight").toEqual([4, 4]);
  setCombat(addon, false);
  addon.eval("local UF = ns.GetModule('UnitFrames') UF.settings.deck = true UF.ApplyDeck()");
  expect([hairlines(addon, "player", "accentDim"), hairlines(addon, "focus", "accentDim"), shape(addon, "player").corners[0]], "the deck's pair drops the look's line and takes the deck's rounding; the focus keeps its rim").toEqual([0, 4, `${shape(addon, "player").corners[0]}`]);
});

// A frame's name tab as drawn (TEST-ONLY reads): shown, its anchor on the frame (its point, the frame's point, the y in
// pixels), its width against the width its name asks for, the edges it draws, where the name's first text is anchored,
// where the raid target icon is anchored, and whether the crown's top is the tab's (or the frame's own, without one).
const TAB_LUA = `local f, T, UF = Vanguard_%KEY%, ns.Theme, ns.GetModule("UnitFrames")
  local px, point, edges = T.Pixel(f), next(f.tab.__points), {}
  local p = f.tab.__points[point]
  for _, r in ipairs({ f.tab:GetRegions() }) do
    if tostring(r.__texture):find("WHITE8X8") and r:IsShown() then
      if r:GetWidth() == px then edges[#edges + 1] = r.__points.TOPLEFT and "LEFT" or "RIGHT" end
      if r:GetHeight() == px then edges[#edges + 1] = r.__points.TOPLEFT and "TOP" or "BOTTOM" end
    end
  end
  table.sort(edges)
  local level = f.level and f.level:GetUnboundedStringWidth() or 0
  local want = 8 + f.name:GetUnboundedStringWidth() + (level > 0 and level + 4 or 0)
  local _, home = (f.level or f.name):GetPoint(1)
  local _, _, iconPoint, iconX = f.raidIcon:GetPoint(1)
  local crown = UF.Crown(f)
  return { shown = f.tab:IsShown(), at = point .. " " .. p.relPoint .. " " .. math.floor(p.y / px + 0.5), fits = f.tab:GetWidth() == T.PixelRound(f, math.min(f.vgWidth / 2, math.max(48, want))),
    width = f.tab:GetWidth(), edges = edges, home = home == f.tab and "tab" or (home == f.health and "health" or (home == f.name and "plate" or "?")), icon = iconPoint .. " " .. iconX,
    crown = crown:GetTop() == f.tab:GetTop() and "tab" or (crown:GetTop() == f:GetTop() and "frame" or (UF.Banner.Band(f) and crown:GetTop() == UF.Banner.Band(f):GetTop() and "plate" or "?")) }`;

// The tab of the unit frame `key`.
const tab = (addon, key) => addon.eval(TAB_LUA.replace("%KEY%", key));

it("Tabs: square frames and tools, each name on a tab over the frame's outer corner joined to the body, the rows over a frame and the cast bars' spots risen by it, the deck dropping it", () => {
  const addon = loggedIn(UNITS_ENV + CLICK_LUA, onLook("tabs"));
  const player = tab(addon, "player");
  expect([player.shown, player.at, player.fits, player.width >= 48, player.edges, player.home, player.crown], "your tab stands on the frame's top-left corner a pixel down, sized to your name, open at the bottom, the name in it, the crown risen to its top").toEqual([true, "BOTTOMLEFT TOPLEFT -1", true, true, ["LEFT", "RIGHT", "TOP"], "tab", "tab"]);
  const target = tab(addon, "target");
  const body = shape(addon, "target");
  expect([target.at, target.home, target.icon, body.corners, body.edges, body.name, body.health, body.justify, body.reverse], "the target's tab sits on its right corner, the name reading from the right in it, the health text and the raid icon at the inner (left) end of a square body with four edges, filling from the left").toEqual(["BOTTOMRIGHT TOPRIGHT -1", "tab", "TOPLEFT 34", ["0 nil", "0 nil", "0 nil", "0 nil"], ["BOTTOM", "LEFT", "RIGHT", "TOP"], "RIGHT RIGHT -4", "LEFT LEFT 26", "RIGHT", false]);
  expect([addon.eval("return ns.Theme.CornerLook(Vanguard_CastBar_player, 'TOPLEFT')"), addon.eval("return ns.GetModule('ActionBars').WantsBacking()"), rows(addon, "player").outlined], "the cast bar is square, no plinth, shadowed text").toEqual([null, false, false]);
  // The cast bars' default y, less the block's rise on this canvas (Core/Layout.lua HudLift).
  const castY = () => addon.eval("local rise = ns.Layout.HudLift({ 'BOTTOM', 'BOTTOM', 0, 0 }, UIParent:GetHeight()) return { select(4, ns.MoverPoint('cast_target')) - rise, select(4, ns.MoverPoint('cast_focus')) - rise }");
  expect([castY(), addon.eval("return ns.GetModule('UnitFrames').CrownLift(Vanguard_target)")], "the target's and focus's cast bars' default spots rise by the tab's 18 units").toEqual([[262 + 18, 324 + 18], 18]);
  addon.eval('Vanguard_target.name:SetText("TEST-ONLY A very long name that no tab holds") ns.GetModule("UnitFrames").FitTab(Vanguard_target)');
  expect(addon.eval("return Vanguard_target.tab:GetWidth() <= 240 - 42 + ns.Theme.Pixel(Vanguard_target)"), "a long name's tab stops short of the inner corner's marks, 42 units in (whole pixels)").toBe(true);
  addon.eval("__wfgStub.setScreen(1229, 768)");
  addon.fire("UI_SCALE_CHANGED"); addon.fire("DISPLAY_SIZE_CHANGED"); addon.advance(1);
  expect(addon.eval("return { ns.MoverPoint('uf_targettarget') }"), "on a narrow canvas the target of target's spot over the target's cast bar rises with the bar").toEqual(["BOTTOM", "BOTTOM", 180, 280 + 18]);
  addon.eval("__wfgStub.setScreen(1920, 1080)");
  addon.fire("UI_SCALE_CHANGED"); addon.fire("DISPLAY_SIZE_CHANGED"); addon.advance(1);
  addon.eval("local UF = ns.GetModule('UnitFrames') UF.settings.deck = true UF.ApplyDeck()");
  expect([tab(addon, "player").shown, tab(addon, "player").crown, tab(addon, "focus").shown], "the deck's pair drops its tabs (the crown back on the frame); the focus keeps its tab").toEqual([false, "frame", true]);
  addon.eval("local UF = ns.GetModule('UnitFrames') UF.settings.deck = false UF.ApplyDeck()");
  addon.eval('ns.Theme.Settings().hudLook = "shield" ns.Theme.Refresh()');
  expect([tab(addon, "player").shown, tab(addon, "player").home, tab(addon, "player").crown, castY()], "Shield: the tabs go, the level and name onto the plate, the crown on the plate's band, the target's cast bar risen by the plate's 25 units instead, the focus's back down").toEqual([false, "plate", "plate", [262 + 25, 324]]);
});

// H46-13-3: the target's and focus's cast bars' default y on a 1920x1080 canvas, less the block's rise there (Core/Layout.lua HudLift).
const CAST_Y_LUA = "local rise = ns.Layout.HudLift({ 'BOTTOM', 'BOTTOM', 0, 0 }, UIParent:GetHeight()) return { select(4, ns.MoverPoint('cast_target')) - rise, select(4, ns.MoverPoint('cast_focus')) - rise }";

it("H46-13-3: under Tabs a cast bar rises only over a frame that wears its tab: the Versus deck's target drops it, and the bar comes down with it", () => {
  const addon = loggedIn("__wfgStub.setScreen(1920, 1080) " + UNITS_ENV, onLook("tabs"));
  addon.eval("local UF = ns.GetModule('UnitFrames') UF.settings.deck = true UF.ApplyDeck()");
  expect(addon.eval(CAST_Y_LUA), "deck on: the target's bar at its Plain spot, the focus's (tabbed) 18 up").toEqual([262, 324 + 18]);
  addon.eval("local UF = ns.GetModule('UnitFrames') UF.settings.deck = false UF.ApplyDeck()");
  expect(addon.eval(CAST_Y_LUA), "deck off: both 18 up again").toEqual([262 + 18, 324 + 18]);
});

it("H46-13-3: under Tabs the focus's cast bar keeps its Plain spot under The keep and Standards, whose focus wears no tab", () => {
  const addon = loggedIn("__wfgStub.setScreen(1920, 1080) " + UNITS_ENV, onLook("tabs"));
  // The focus's cast bar's default y now.
  const focusY = () => addon.eval(CAST_Y_LUA)[1];
  const centered = focusY();
  const laidOut = ["fort", "standards"].map((layout) => { addon.eval(`ns.SetHudLayout("${layout}")`); return [addon.eval("return Vanguard_focus.tab ~= nil and Vanguard_focus.tab:IsShown()"), focusY()]; });
  expect([centered, laidOut], "Centered: 18 up; the keep and Standards: no focus tab, no lift").toEqual([324 + 18, [[false, 324], [false, 324]]]);
});

// The keystone as drawn (TEST-ONLY reads): shown, its anchors, the rail, the ring and the swords.
const keystone = (addon) => addon.eval(`local f = Vanguard_Keystone
  if not f then return { made = false } end
  return { made = true, shown = f:IsShown(), left = f.__points.LEFT.rel == Vanguard_player, right = f.__points.RIGHT.rel == Vanguard_target, top = f.__points.TOP.rel == Vanguard_player,
    strata = f.__strata, mouse = f.__mouse, rails = #f.rails, crest = math.floor(f.crest:GetWidth() + 0.5), ring = f.ring ~= nil and f.ring:IsShown(), swords = f.swords:IsShown(), sweep = f.ring and f.ring.__durationObject and f.ring.__durationObject.__duration or "none" }`);

// The party and boss stacks (TEST-ONLY reads): party1's and party4's bottoms, party2's and boss2's tab tops, and the
// bottoms of the frames above them.
const STACK_LUA = `local p1, p2, p4, b1, b2 = Vanguard_party1, Vanguard_party2, Vanguard_party4, Vanguard_boss1, Vanguard_boss2
  return { foot = p4:GetBottom(), p1 = p1:GetBottom(), p2tab = p2.tab:GetTop(), p2shown = p2.tab:IsShown(), b1 = b1:GetBottom(), b2tab = b2.tab:GetTop() }`;

it("Tabs: the party and boss stacks spread by the tab's height so each tab stands in the gap, the party column's foot 12 units higher (clear of the focus's cast bar); a look change in a fight waits for it to end", () => {
  const addon = loggedIn("__wfgStub.setScreen(1920, 1080) " + UNITS_ENV, onLook("plain"));
  const plainFoot = addon.eval(STACK_LUA).foot;
  addon.eval('ns.Theme.Settings().hudLook = "tabs" ns.Theme.Refresh()');
  const tabs = addon.eval(STACK_LUA);
  expect([tabs.p2shown, tabs.p2tab <= tabs.p1, tabs.b2tab <= tabs.b1], "party2 and boss2 wear tabs that stay under the frame above").toEqual([true, true, true]);
  expect(Math.round(tabs.foot), "the party column ends 12 units higher: the focus's lifted cast bar stands under it").toBe(Math.round(plainFoot) + 12);
  expect(addon.eval("local bar = Vanguard_CastBar_focus return bar:GetTop() <= Vanguard_party4:GetBottom() + 0.01 or bar:GetLeft() >= Vanguard_party4:GetRight() or bar:GetRight() <= Vanguard_party4:GetLeft()"), "H45-3-R2: the focus's cast bar, lifted by the tab, does not cover the fourth party frame").toBe(true);
  setCombat(addon, true);
  addon.eval('ns.Theme.Settings().hudLook = "plain" ns.Theme.Refresh()');
  expect(addon.eval(STACK_LUA).p1, "in a fight the secure frames wait").toBe(tabs.p1);
  setCombat(addon, false);
  const back = addon.eval(STACK_LUA);
  expect([back.p1 < tabs.p1, Math.round(back.foot)], "after it, the Plain stack: party1 lower, the foot back to its Plain place").toEqual([true, Math.round(plainFoot)]);
});

// H46-3-1: the raid grid on the default profile (the raid frames show the party) under a look, on a 1920x1080 canvas.
const raidLogin = (look, extra = "") => loggedIn("__wfgStub.setScreen(1920, 1080) " + UNITS_ENV,
  { savedVariables: `VanguardDB = { profiles = { Default = { theme = { hudLook = "${look}" }${extra} } } }` });
// The focus cast bar's and the raid holder's rects (left, right, bottom, top) and the raid spot's y, with the grid
// arranged for n players (TEST-ONLY reads).
const raidRects = (addon, n) => addon.eval(`local RF = ns.GetModule("RaidFrames") RF.Arrange(${n})
  local c, r = Vanguard_CastBar_focus, Vanguard_RaidHolder
  return { { c:GetLeft(), c:GetRight(), c:GetBottom(), c:GetTop() }, { r:GetLeft(), r:GetRight(), r:GetBottom(), r:GetTop() }, select(4, ns.MoverPoint("raid")) }`);
// Whether two rects (left, right, bottom, top) overlap by more than a rounding hair.
const covers = (a, b) => a[0] < b[1] - 0.01 && b[0] < a[1] - 0.01 && a[2] < b[3] - 0.01 && b[2] < a[3] - 0.01;

it("H46-3-1: under the Tabs look the raid grid's spot for a party and a raid of ten rises 12 units, so the focus's lifted cast bar stays clear of its foot; a big raid keeps its spot", () => {
  const addon = raidLogin("tabs");
  const tabs = [5, 10, 25, 40].map((n) => raidRects(addon, n));
  expect(addon.eval("return Vanguard_party1 == nil"), "the raid frames show the party: no party column").toBe(true);
  expect(tabs.map(([bar, grid]) => covers(bar, grid)), "the focus's cast bar covers no tile in a party or a raid of ten; a big raid keeps the overlap (its top would meet the main tanks at 1365 x 768)").toEqual([false, false, true, true]);
  addon.eval('ns.Theme.Settings().hudLook = "plain" ns.Theme.Refresh()');
  const plain = [5, 10, 25, 40].map((n) => raidRects(addon, n));
  expect(tabs.map((t, i) => t[2] - plain[i][2]), "back to Plain, the party and ten-player spot comes down the 12 units").toEqual([12, 12, 0, 0]);
  expect(plain.map(([bar, grid]) => covers(bar, grid)), "and the Plain bar stays clear").toEqual([false, false, false, false]);
});

it("H46-3-1: the raid grid's raised spot is one table per spot and lift, so a roster change sets the mover default only when the spot changes", () => {
  const addon = raidLogin("tabs");
  addon.eval("local RF = ns.GetModule('RaidFrames') RF.Arrange(5) __sets = 0 local set = ns.SetMoverDefault ns.SetMoverDefault = function(...) __sets = __sets + 1 return set(...) end RF.Arrange(5) RF.Arrange(10) RF.Arrange(40) RF.Arrange(25)");
  expect(addon.eval("return __sets"), "none for a party again or a raid of ten, one for the big raid's spot, none for 25 after 40").toBe(1);
});

it("H46-3-1: a look change in a fight moves the raid grid when it ends (its secure header hangs on the holder), and a saved spot still wins", () => {
  const addon = raidLogin("plain");
  // The raid holder's foot now.
  const y = () => addon.eval("return Vanguard_RaidHolder:GetBottom()");
  const plain = y();
  setCombat(addon, true);
  addon.eval('ns.Theme.Settings().hudLook = "tabs" ns.Theme.Refresh()');
  expect(y(), "in a fight the holder waits").toBe(plain);
  setCombat(addon, false);
  expect(y() - plain, "after it, 12 units higher").toBe(12);
  const moved = raidLogin("plain", ', positions = { raid = { point = "BOTTOM", relPoint = "BOTTOM", x = 0, y = 500 } }');
  const savedY = moved.eval("return Vanguard_RaidHolder:GetBottom()");
  moved.eval('ns.Theme.Settings().hudLook = "tabs" ns.Theme.Refresh()');
  expect(moved.eval("return Vanguard_RaidHolder:GetBottom()"), "a dragged grid stays put under Tabs").toBe(savedY);
});

it("H46-A-G2: a HUD layout change places the raid grid and the Party pets column again, since the grid rises only while the focus wears its tab", () => {
  const addon = raidLogin("tabs", ', hudLayout = "fort", PartyExtras = { show = true }');
  // The raid spot's y and the Party pets column's y, read without arranging the grid again.
  const spot = () => addon.eval('return select(4, ns.MoverPoint("raid"))');
  const column = () => addon.eval('return select(4, ns.MoverPoint("partyextras"))');
  addon.eval('ns.GetModule("RaidFrames").Arrange(5)');
  const [keepSpot, keepColumn] = [spot(), column()];
  addon.eval("ns.SetHudLayout(nil)");
  expect(spot() - keepSpot, "Centered: the focus wears its tab, the grid's spot rises 12").toBe(12);
  expect(column(), "and the Party pets column moves with it").not.toBe(keepColumn);
  addon.eval('ns.SetHudLayout("fort")');
  expect([spot(), column()], "back under the keep: both come down again").toEqual([keepSpot, keepColumn]);
});

it("the keystone: the crest on a rail between your frame and your target's, under them, taking no mouse, swords lit in a fight, no ring until its switch", () => {
  const addon = loggedIn(UNITS_ENV + CLICK_LUA + GCD_ENV, NO_RAID);
  expect(keystone(addon), "shown by default with the Shield look").toEqual({ made: true, shown: true, left: true, right: true, top: true, strata: "BACKGROUND", mouse: false, rails: 2, crest: 36, ring: false, swords: false, sweep: "none" });
  expect(addon.eval("local r = Vanguard_Keystone.rails[1] return { r:GetHeight(), r.__points.LEFT.relPoint, r.__points.RIGHT.x }"), "a two-unit rail from the frame to the ring's edge").toEqual([2, "LEFT", -22]);
  expect(isTok(addon, addon.eval("return { Vanguard_Keystone.rails[2]:GetVertexColor() }"), "accentDim"), "in the dim accent").toBe(true);
  setCombat(addon, true);
  addon.fire("PLAYER_REGEN_DISABLED");
  expect(keystone(addon).swords, "the swords light when a fight starts").toBe(true);
  setCombat(addon, false);
  expect(keystone(addon).swords, "and go when it ends").toBe(false);
  addon.slash("");
  addon.eval('__click("Unit frames") __click("Global cooldown on the keystone")');
  expect([addon.eval("return VanguardDB.profiles.Default.UnitFrames.keystoneSweep"), keystone(addon).ring, keystone(addon).sweep, addon.eval("return __gcdAsked[1]")], "the switch shows the ring and sweeps it with the global cooldown").toEqual([true, true, "gcd", 61304]);
  addon.eval("Vanguard_Keystone.ring:Clear()");
  addon.fire("SPELL_UPDATE_COOLDOWN");
  expect(keystone(addon).sweep, "and again at each cooldown update").toBe("gcd");
  addon.eval('__click("Global cooldown on the keystone")');
  expect([keystone(addon).ring, addon.eval("return Vanguard_Keystone.ring.back:IsShown()")], "off again: the ring and its track go").toEqual([false, false]);
  addon.eval('__click("General") __click("Calm HUD")');
  expect(addon.eval("return Vanguard_Keystone.inner.vgStateString"), "it dims with your frames under the Calm HUD").toBe("[combat] show; [harm,nodead] show; dim");
});

it("the keystone steps aside: for the deck, a moved frame, the Cooldown Manager's row across it, Plain under Auto, and Never; Always shows it under Plain", () => {
  const addon = loggedIn(UNITS_ENV + CLICK_LUA, NO_RAID);
  // Whether the keystone shows now.
  const shown = () => keystone(addon).shown;
  addon.eval("local UF = ns.GetModule('UnitFrames') UF.settings.deck = true UF.ApplyDeck()");
  expect(shown(), "the deck holds the pair").toBe(false);
  addon.eval("local UF = ns.GetModule('UnitFrames') UF.settings.deck = false UF.ApplyDeck()");
  expect(shown(), "back without it").toBe(true);
  addon.eval('ns.SetMoverPoint("uf_target", "BOTTOM", "BOTTOM", 300, 196)');
  expect(shown(), "a moved target frame").toBe(false);
  addon.eval('ns.ResetMovers("uf_target")');
  expect(shown(), "back when it is reset").toBe(true);
  addon.eval('ns.Theme.Settings().hudLook = "plain" ns.Theme.Refresh()');
  expect(shown(), "Auto follows the look: off under Plain").toBe(false);
  addon.slash("");
  addon.eval('__click("Unit frames") __click("Show the keystone")');
  expect([addon.eval("return VanguardDB.profiles.Default.UnitFrames.keystone"), shown()], "the row cycles to Always, which shows it under Plain").toEqual(["on", true]);
  addon.eval('__click("Show the keystone")');
  expect([addon.eval("return VanguardDB.profiles.Default.UnitFrames.keystone"), shown()], "then Never").toEqual(["off", false]);
  addon.eval('__click("Show the keystone") ns.Theme.Settings().hudLook = "shield" ns.Theme.Refresh()');
  expect(shown(), "and round to Auto, shown again under Shield").toBe(true);
});

it("the keystone hides while the Cooldown Manager's essential row sits across it, and comes back when the row goes or moves", () => {
  const addon = loggedIn(UNITS_ENV + TOOLS_ENV + "EssentialCooldownViewer:SetSize(236, 32)", NO_RAID);
  expect([addon.eval("return EssentialCooldownViewer:IsShown()"), keystone(addon).shown], "on this tall canvas the row is placed under the frames, clear of the keystone").toEqual([true, true]);
  // The row's spot moved into the gap, where a 1080p screen (no HUD lift) has it by default: Vanguard places the row on it.
  addon.eval('ns.SetMoverPoint("cdm_essential", "BOTTOM", "BOTTOM", 0, 310)');
  expect(keystone(addon).shown, "the row across the gap: the keystone waits").toBe(false);
  addon.eval("EssentialCooldownViewer:Hide()");
  expect(keystone(addon).shown, "the row hidden: the keystone shows").toBe(true);
  addon.eval("EssentialCooldownViewer:Show()");
  expect(keystone(addon).shown, "shown again: it hides").toBe(false);
  addon.eval('ns.ResetMovers("cdm_essential")');
  expect(keystone(addon).shown, "the row back out of the way: it shows").toBe(true);
  addon.eval("local h = EssentialCooldownViewer.GetTop EssentialCooldownViewer.GetTop = function() return { __secret = true } end ns.GetModule('UnitFrames').Keystone.Apply() EssentialCooldownViewer.GetTop = h");
  expect([keystone(addon).shown, addon.eval("return #ns.errors")], "a hidden rectangle counts as no overlap, without an error").toEqual([true, 0]);
});

// GameTools shrinks the row to fit its spot, so its own edges are in its scaled units: the keystone compares screen
// units (edge times GetEffectiveScale; Blizzard_SharedXMLBase/FrameUtil.lua GetScaledCenter, both clients).
it("the keystone hides under an essential row wider than its spot, which Vanguard shrinks to fit", () => {
  const addon = loggedIn(UNITS_ENV + TOOLS_ENV + "EssentialCooldownViewer:SetSize(1200, 32)", NO_RAID);
  addon.eval('ns.SetMoverPoint("cdm_essential", "BOTTOM", "BOTTOM", 0, 310)');
  expect(addon.eval("return EssentialCooldownViewer:GetScale() < 1"), "the row runs shrunk").toBe(true);
  expect(keystone(addon).shown, "the shrunk row across the gap: the keystone waits").toBe(false);
  addon.eval('__wfgWorld.holdSecret(EssentialCooldownViewer, "Scale") ns.GetModule("UnitFrames").Keystone.Apply()');
  expect([keystone(addon).shown, addon.eval("return #ns.errors")], "a hidden scale counts as no overlap, without an error").toEqual([true, 0]);
});

it("the keystone waits for the fight to end before it changes, and is left unmade with the unit frames off", () => {
  const addon = loggedIn(UNITS_ENV, NO_RAID);
  setCombat(addon, true);
  addon.eval('ns.GetModule("UnitFrames").settings.keystone = "off" ns.GetModule("UnitFrames").Keystone.Apply()');
  expect(keystone(addon).shown, "in a fight it stays").toBe(true);
  setCombat(addon, false);
  expect(keystone(addon).shown, "and goes when it ends").toBe(false);
  const off = loggedIn("", { savedVariables: "VanguardDB = { profiles = { Default = { modules = { UnitFrames = false, RaidFrames = false } } } }" });
  expect([off.eval("return Vanguard_Keystone ~= nil and Vanguard_Keystone:IsShown()"), off.eval("return #ns.errors")], "no frames to stand between: hidden, no error").toEqual([false, 0]);
});
