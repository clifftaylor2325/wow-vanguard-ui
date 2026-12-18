// setuplayouts: Vanguard's real Lua in the TEST-ONLY headless client (scripts/lib/lua-harness.mjs).

import { expect, it } from "vitest";
import { createAddon } from "../lib/lua-harness.mjs";
import { ACTIONS_ENV, CLICK_LUA, RISE, SETUP_DONE, MICRO_ENV, RAID_ENV, SPECIAL_BARS_ENV, STRIPS_ENV, STRIP_ENV, SWING_ENV, TIDY_ENV, TOOLS_ENV, UI_ENV, UNITS_ENV, UP, borderOf, chatHas, key, loggedIn, overlaps, px, setCombat, tok } from "./helpers.mjs";

// Clicks one of the setup wizard's buttons (next, back or close) as the player would.
const setupClick = (addon, which) => addon.eval(`local b = Vanguard_Setup.${which} b:GetScript("OnClick")(b, "LeftButton")`);
it("setup layouts: your specialization's role, else your group role, marks your layout", () => {
  // The layout setup marks as your role's, with this Lua run before login.
  const guess = (lua) => loggedIn(lua, { firstRun: true }).eval("return ns.Setup.GuessLayout()");
  expect(guess(""), "no role: damage").toBe("damage");
  expect(guess("__wfgWorld.units.player.role = 'TANK'"), "a tank: tanking").toBe("tank");
  expect(guess("__wfgWorld.units.player.role = __wfgWorld.secret('TANK')"), "a hidden group role counts as none: damage").toBe("damage");
  expect(guess("__wfgWorld.spec = 2 GetSpecializationRole = function(i) return i == 2 and 'HEALER' or 'DAMAGER' end"), "a healing spec: healing").toBe("healing");
  expect(guess("__wfgWorld.spec = 1 __wfgWorld.units.player.role = 'HEALER' GetSpecializationRole = function() return 'DAMAGER' end"), "the spec wins over the group role").toBe("damage");
  const healer = loggedIn("__wfgWorld.units.player.role = 'HEALER'", { firstRun: true });
  expect(healer.eval("return { Vanguard_Setup.pages.layout.hint:GetText(), Vanguard_Setup.pages.layout.choices[3].text:GetText() }"), "a new account's healer starts on Keep too, Healing marked as theirs")
    .toEqual(["Moves nothing: your frames stay where they are.", "Centered: healing  ·  your role"]);
});
it("setup layouts: Healing puts the raid frames under the character and turns click casting on", () => {
  const addon = loggedIn(CLICK_LUA + UNITS_ENV + RAID_ENV, { firstRun: true });
  const layouts = addon.eval("local out = {} for i, b in ipairs(Vanguard_Setup.pages.layout.choices) do out[i] = b.text:GetText() end return out");
  expect(layouts, "seven layouts, damage first (marked as your role's: no role says healer or tank), the HUD layouts, then Keep").toEqual(["Centered: damage  ·  your role", "Centered: tanking", "Centered: healing", "Versus deck", "Like the game's", "The keep", "Standards", "Keep my current layout"]);
  expect(addon.eval('return __click("Centered: healing")') && addon.eval("return Vanguard_Setup.pages.layout.hint:GetText()"), "picking Healing shows what it does").toMatch(/click casting on/);
  expect(addon.eval("local c = Vanguard_Setup.pages.layout.choices return { c[3].selected, c[3 == 1 and 2 or 1].selected, c[3].rail:IsShown(), c[3 == 1 and 2 or 1].rail:IsShown() }"), "the chosen layout wears the selected rail; the others rest flat").toEqual([true, false, true, false]);
  setupClick(addon, "next");
  expect(addon.eval("return { ns.MoverPoint('raid') }"), "Healing leaves the raid frames at their default spot, over your player frame").toEqual(["BOTTOM", "BOTTOM", -240, 344 + RISE.frames]);
  expect(addon.eval("return ns.ModuleEnabled('ClickCast') and ns.ModuleEnabled('RaidFrames')"), "click casting and the raid frames are on").toBe(true);
  const role = "return { ns.Settings('RaidFrames').showPower, ns.Settings('RaidFrames').sortByRole, ns.Settings('RaidAuras').hots, ns.Settings('RaidHealing').healPrediction, ns.Settings('Nameplates').debuffs, ns.Settings('Nameplates').threat }";
  expect(addon.eval(role), "Healing sets power bars, sort by role, HoTs and incoming heals on the raid frames, short debuff rows and no threat colours on nameplates").toEqual([true, true, true, true, 2, false]);
  expect(chatHas(addon, /Profile Default as it was before setup is saved as profile Default backup\./), "the profile was backed up before Healing applied").toBe(true);
  for (let i = 0; i < 8; i += 1) setupClick(addon, "next");
  addon.eval('Vanguard_Question.no:GetScript("OnClick")(Vanguard_Question.no)');
  expect(addon.eval("return Vanguard_Reload.title:GetText()"), "nothing was off, so the reload is for the layout's settings").toMatch(/^The layout's raid frame, raid aura and nameplate settings show after a reload\./);
  const off = loggedIn(CLICK_LUA, { firstRun: true, savedVariables: "VanguardDB = { profiles = { Default = { modules = { ClickCast = false, RaidFrames = false } } } }" });
  off.eval('__click("Centered: healing")');
  setupClick(off, "next");
  expect(off.eval("return VanguardDB.profiles.Default.positions.raid.point == nil and VanguardDB.profiles.Default.positions.raid.scale"), "without raid frames built, no spot is saved (the default by group size applies), only the larger size").toBe(1.15);
  expect(off.eval("return ns.ModuleEnabled('ClickCast') and ns.ModuleEnabled('RaidFrames')"), "Healing turns click casting and the raid frames on").toBe(true);
  expect(off.eval(role), "with the raid frames off, Healing still saves their settings for when they load").toEqual([true, true, true, true, 2, false]);
  for (let i = 0; i < 8; i += 1) setupClick(off, "next");
  expect(off.eval("return Vanguard_Question:IsShown() and Vanguard_Reload == nil"), "a first run's Done asks about exporting first").toBe(true);
  off.eval('Vanguard_Question.no:GetScript("OnClick")(Vanguard_Question.no)');
  expect(off.eval("return Vanguard_Reload:IsShown() and Vanguard_Reload.title:GetText()"), "a module that was off offers a reload at the end").toMatch(/Setup turned on a module that was off/);
});
it("setup layouts: Damage restores Vanguard's defaults, undoing Healing", () => {
  const addon = loggedIn(CLICK_LUA + UNITS_ENV + RAID_ENV, { firstRun: true });
  const home = addon.eval("return { ns.MoverPoint('raid') }");
  addon.eval('__click("Centered: healing")');
  for (let i = 0; i < 9; i += 1) setupClick(addon, "next");
  expect(addon.eval("return { ns.MoverPoint('raid') }"), "Healing leaves the raid frames at their default spot").toEqual(home);
  addon.slash("setup");
  expect(addon.eval("return Vanguard_Setup.pages.layout.hint:GetText()"), "running setup again picks Keep").toMatch(/^Moves nothing/);
  setupClick(addon, "next");
  expect(addon.eval("return { ns.MoverPoint('raid') }"), "and Keep leaves the raid frames where they are").toEqual(home);
  setupClick(addon, "back");
  addon.eval('__click("Centered: damage")');
  setupClick(addon, "next");
  expect(addon.eval("return { ns.MoverPoint('raid') }"), "picking Damage puts the raid frames back").toEqual(home);
  expect(addon.eval("return VanguardDB.profiles.Default.positions.raid == nil"), "and forgets the saved spot").toBe(true);
  expect(addon.eval("return { ns.Settings('RaidFrames').showPower, ns.Settings('RaidFrames').sortByRole, ns.Settings('RaidAuras').hots, ns.Settings('RaidHealing').healPrediction, ns.Settings('Nameplates').debuffs, ns.Settings('Nameplates').threat }"), "Damage takes the power bars, role sort, HoTs and incoming heals off the raid frames, longer debuff rows and threat colours on nameplates").toEqual([false, false, false, false, 6, true]);
  const off = loggedIn(CLICK_LUA, { firstRun: true, savedVariables: 'VanguardDB = { profiles = { Default = { modules = { RaidFrames = false }, positions = { raid = { point = "TOP", relPoint = "CENTER", x = 0, y = -200 } } } } }' });
  off.eval('__click("Centered: damage")');
  setupClick(off, "next");
  expect(off.eval("return VanguardDB.profiles.Default.positions.raid == nil"), "without raid frames built, the saved spot is cleared for next time").toBe(true);
});
it("setup layouts: Like the game's puts your frames at the top left; another layout puts them back", () => {
  const addon = loggedIn(CLICK_LUA + UNITS_ENV + RAID_ENV, { firstRun: true });
  // Where the player, focus, raid and boss frames are now.
  const spots = () => addon.eval("return { { ns.MoverPoint('uf_player') }, { ns.MoverPoint('uf_focus') }, { ns.MoverPoint('raid') }, { ns.MoverPoint('uf_boss1') } }");
  const home = spots();
  expect(addon.eval('return __click("Like the game\'s") and Vanguard_Setup.pages.layout.hint:GetText()'), "picking it says what it does").toMatch(/top left as the game has them/);
  setupClick(addon, "next");
  expect(spots(), "player at the top left, focus beside the target of target, party and raid down the left, bosses on the right").toEqual([["TOPLEFT", "TOPLEFT", 20, -40], ["TOPLEFT", "TOPLEFT", 540, -94], ["BOTTOMLEFT", "BOTTOMLEFT", 20, 330], ["TOPRIGHT", "TOPRIGHT", -290, -200]]);
  expect(addon.eval("return VanguardDB.profiles.Default.positions.maintanks"), "frames not built yet get their spot saved for later").toEqual({ point: "TOP", relPoint: "TOP", x: 100, y: -196 });
  for (let i = 0; i < 8; i += 1) setupClick(addon, "next");
  addon.slash("setup");
  addon.eval('__click("Centered: healing")');
  setupClick(addon, "next");
  expect(spots().slice(0, 2).concat([spots()[3]]), "Healing puts the frames back first").toEqual([home[0], home[1], home[3]]);
  expect([addon.eval("return VanguardDB.profiles.Default.positions.uf_player.point == nil"), spots()[2]], "and then places nothing: the raid frames keep their default spot").toEqual([true, home[2]]);
});
it("setup layouts: Like the game's keeps the target cast bar's interrupt mark off the focus frame (B4-5)", () => {
  const addon = loggedIn(CLICK_LUA + UNITS_ENV + RAID_ENV, { firstRun: true });
  addon.eval('__click("Like the game\'s")');
  setupClick(addon, "next");
  expect(["uf_targettarget", "cast_focus", "uf_focus"].map((key) => addon.eval(`return { ns.MoverPoint('${key}') }`)), "target of target, the focus cast bar and the focus sit 20 right of where they were")
    .toEqual([["TOPLEFT", "TOPLEFT", 540, -46], ["TOPLEFT", "TOPLEFT", 540, -76], ["TOPLEFT", "TOPLEFT", 540, -94]]);
  const [markRight, focusLeft] = addon.eval("local m = Vanguard_CastBar_target.mark return { m:GetRight(), Vanguard_focus:GetLeft() }");
  expect(markRight, "the mark ends well left of the focus frame").toBeLessThan(focusLeft - 8);
});
// Where a point name sits across and up a rect (0 = left or bottom, 1 = right or top).
const ACROSS = (point) => (/LEFT/.test(point) ? 0 : /RIGHT/.test(point) ? 1 : 0.5);
// The rect { l, b, r, t } of a w x h frame anchored at [point, relPoint, x, y] on UIParent, on an sw x sh screen.
function rectAt([point, relPoint, x, y], w, h, sw, sh) {
  const l = ACROSS(relPoint) * sw + x - ACROSS(point) * w;
  const b = UP(relPoint) * sh + y - UP(point) * h;
  return { l, b, r: l + w, t: b + h };
}
// Rows that ride on frames rather than being movers: parent mover, side, gap, w, h
// (Modules/ComboPoints.lua: 5 pips of 14 + 3; Modules/FrameAuras.lua: buffs 18, debuffs 22 with crowd control).
const ATTACHED = {
  combo: ["uf_player", "above", 2, 85, 14], targetBuffs: ["uf_target", "above", 3, 160, 18],
  targetDebuffs: ["uf_target", "below", 3, 240, 22], focusDebuffs: ["uf_focus", "below", 3, 160, 20],
};
// Every built mover's [point, relPoint, x, y, w, h, scale], read from the addon: the
// size on screen (its own size times its scale; the offsets are already in screen units).
const moverSpots = (addon) => addon.eval(`local out = {}
  for _, m in ipairs(ns.MoverList()) do
    local f, p, rp, x, y = ns.MoverFrame(m.key), ns.MoverPoint(m.key)
    if f then local s = f:GetScale() out[m.key] = { p, rp, x, y, f:GetWidth() * s, f:GetHeight() * s, s } end
  end
  return out`);
// The raid holder's spot with n players, as moverSpots gives it: the default moves with the group's
// size (RF.SpotFor), so it is read with the default for n set, then set back for a solo player.
const raidSpot = (addon, n) => addon.eval(`local RF = ns.GetModule("RaidFrames") RF.PlaceFor(${n})
  local f, p, rp, x, y = ns.MoverFrame("raid"), ns.MoverPoint("raid") local s = f:GetScale()
  RF.PlaceFor(0)
  return { p, rp, x, y, f:GetWidth() * s, f:GetHeight() * s, s }`);
// The raid grid for n players: groups of five as columns side by side (or as rows stacked up, as
// RF.LayoutFor(n) says), drawn at the compact scale, pinned to the holder's side.
function raidRect(addon, n, sw, sh) {
  const s = addon.eval(`local RF = ns.GetModule('RaidFrames') local s = RF.settings return { s.width, s.height, s.spacing, RF.LayoutFor(${n}) }`);
  const spot = raidSpot(addon, n);
  const scale = addon.eval(`local RF = ns.GetModule('RaidFrames') return RF.Scale(${n}) * RF.LookScale(${n})`);
  const groups = Math.ceil(n / 5), five = [5 * (s[0] + s[2]) - s[2], 5 * (s[1] + s[2]) - s[2]];
  const across = [groups * (s[0] + s[2]) - s[2], groups * (s[1] + s[2]) - s[2]];
  const w = (s[3] === "rows" ? five[0] : across[0]) * scale, h = (s[3] === "rows" ? across[1] : five[1]) * scale;
  const holder = rectAt(spot.slice(0, 4), spot[4], spot[5], sw, sh);
  const l = /LEFT/.test(spot[0]) ? holder.l : /RIGHT/.test(spot[0]) ? holder.r - w : (holder.l + holder.r) / 2 - w / 2;
  return { l, b: holder.b, r: l + w, t: holder.b + h };
}
// Windows that open over the HUD for a moment, so they're left out of the overlap check
// (the notice lane, "chatwatch", shows one notice at a time: the Chat watch toast for 8 s when a watched phrase is
// said, the Instance prep card at an instance's door or a ready check for 20 s, the Town run card; the boss timer spots
// hold a boss mod's bars only during boss fights, and are empty otherwise; the flight timer shows only on a taxi,
// when nothing else on the HUD is in use). The plan card (Modules/Plan.lua) shows only while a plan you pasted runs, and
// a full HUD has no spot that clears every layout, screen and group size: its default (under the quest arrow, right of
// centre) is clear in the five layouts from 1365 to 3440 wide, solo to 40-man, but for the roll tracker at its most
// lines, and you place it with /vg unlock.
const FLOATING = new Set(["questlog", "lossofcontrol", "talkinghead", "chatwatch", "bossbars", "bossbarssoon", "flighttimer", "plan"]);
// The quest dialog (at its greatest height) must clear the cluster around your character
// in the centered layouts; it may cover the group frames above it, the quest arrow on a small screen, the Watch list's
// icons, the Smart buttons' row and the plan card (none is needed mid-talk, and all are out of a fight then), while you
// talk to an NPC. Like the game's has no cluster there (your frames are at the top left), so it isn't checked there.
const DIALOG_MAY_COVER = new Set(["raid", "maintanks", "partyextras", "questarrow", "watchlist", "smartbuttons"]);
// Whether a pair is the quest dialog over a group frame.
const dialogMayCover = (a, c) => (a === "questdialog" && DIALOG_MAY_COVER.has(c)) || (c === "questdialog" && DIALOG_MAY_COVER.has(a));
// Parts that show only with some group sizes [fewest, most]: main tanks in a raid, party pets and targets in a party.
const ONLY_WITH = { maintanks: [6, 40], partyextras: [1, 5] };
// Whether a mover's part is on screen with n players (the raid grid is drawn on its own).
const onScreen = (key, n) => key !== "raid" && !FLOATING.has(key) && (!ONLY_WITH[key] || (n >= ONLY_WITH[key][0] && n <= ONLY_WITH[key][1]));
// A row riding on a part's rect p (scaled with its frame by s): above or below it.
const attachedRect = (p, s, [, side, gap, w, h]) => (side === "above"
  ? { l: p.l, b: p.t + gap * s, r: p.l + w * s, t: p.t + (gap + h) * s }
  : { l: p.l, b: p.b - (gap + h) * s, r: p.l + w * s, t: p.b - gap * s });
// Every part's rect on an sw x sh screen with n players in the group (0: solo, no grid).
function layoutRects(addon, n, sw, sh) {
  const spots = moverSpots(addon), out = {};
  for (const [key, spot] of Object.entries(spots)) if (onScreen(key, n)) out[key] = rectAt(spot.slice(0, 4), spot[4], spot[5], sw, sh);
  // At the level cap (this account's level 60) the XP bar hides and the reputation bar takes its spot.
  if (!addon.eval("return Vanguard_xpbar:IsShown()")) delete out.xpbar;
  for (const [key, row] of Object.entries(ATTACHED)) if (out[row[0]]) out[key] = attachedRect(out[row[0]], spots[row[0]][6], row);
  if (n > 0) out.raid = raidRect(addon, n, sw, sh);
  // Chat is a mover: its panel reaches a gap past the window's left, right and bottom (over the
  // scroll column on the right) and the tab bar's height above its top, its side buttons
  // stack left of the panel, and its typing box hangs a gap and its height under the panel. Its
  // first-time size depends on the screen's width.
  if (out.chat) {
    const [w, h, bar, column, gap, stack] = addon.eval(`local CH = ns.GetModule("Chat") local w, h = CH.DefaultSize(${sw}) return { w, h, CH.BAR, CH.SIDE_COLUMN, ns.Theme.SPACE.tight, CH.STACK_ROOM }`);
    out.chat = { l: out.chat.l - gap - stack, b: out.chat.b - 2 * gap - bar, r: out.chat.l + w + column + gap, t: out.chat.b + h + bar };
  }
  return out;
}
// Problems on one screen: pairs that overlap and parts off screen.
function layoutProblems(rects, sw, sh) {
  const keys = Object.keys(rects), bad = [];
  keys.forEach((a, i) => keys.slice(i + 1).forEach((c) => { if (overlaps(rects[a], rects[c]) && !dialogMayCover(a, c)) bad.push(`${a} / ${c}`); }));
  keys.forEach((k) => { const r = rects[k]; if (r.l < 0 || r.b < 0 || r.r > sw || r.t > sh) bad.push(`${k} off screen`); });
  return bad;
}
// The whole HUD logged in on a new account (on the screen `screen`'s Lua sets, else the harness's 1920 x 1080),
// party pets and targets on, the info strip at its tallest (with the leveling and DPS rows), the roll tracker at its
// most lines, the bag and menu bar at its laid-out size (404 wide, 68 tall: the bags row over the menu row's 14 slots)
// and the Watch list switched on (it starts off), so its spot is checked too.
function wholeHud(screen = "", hud = "PartyExtras = { show = true }") {
  const addon = loggedIn(screen + UI_ENV + ACTIONS_ENV + UNITS_ENV + RAID_ENV + SWING_ENV + TOOLS_ENV + TIDY_ENV + MICRO_ENV + STRIPS_ENV + SPECIAL_BARS_ENV + "TakeTaxiNode = function() end", { firstRun: true, savedVariables: `VanguardDB = { profiles = { Default = { modules = { WatchList = true }, ${hud} } } }` });
  addon.eval("Vanguard_InfoStrip:SetHeight(68)");
  addon.eval('local R = ns.GetModule("Rolls") Vanguard_Rolls:SetHeight(R.LINES * R.LINE + 2 * R.PAD)');
  addon.eval("__menuButtons(14) MicroMenuContainer:Layout() BagsBar:Layout()");
  return addon;
}
// Every part's rect in a layout preset: the quest dialog only in the centered ones.
function presetRects(addon, layout, n, sw, sh) {
  const rects = layoutRects(addon, n, sw, sh);
  if (layout === "classic") delete rects.questdialog;
  return rects;
}
// The quest arrow sits at the top centre (Cliff's spot, 2026-10-19); on a screen under 1400 wide the top
// of a 25 or 40-player raid grid reaches it (the Healing layout's 115% lifts the 25 grid's top by 6), so there it
// may cover the grid (either moves with /vg unlock).
const arrowMayCover = (p, n, sw) => p === "questarrow / raid" && n >= 25 && sw < 1400;
// The Healing layout draws a party of five at 115%, so its grid reaches 32 units into the party pets and targets column
// (off unless switched on; either moves with /vg unlock), which sits where a party drawn at 100% ends.
const petsMayMeetParty = (p, n, layout) => p === "partyextras / raid" && n === 5 && layout === "healing";
// Overlaps and parts off an sw x sh screen in a layout preset, for each raid growth and group size (solo, 5, 25, 40).
function problemsAt(addon, layout, sw, sh, label) {
  const bad = [];
  for (const grow of ["columns", "rows"]) {
    addon.eval(`ns.GetModule("RaidFrames").settings.layout = "${grow}"`);
    for (const n of [0, 5, 25, 40]) for (const p of layoutProblems(presetRects(addon, layout, n, sw, sh), sw, sh)) if (!arrowMayCover(p, n, sw) && !petsMayMeetParty(p, n, layout)) bad.push(`${label}, groups as ${grow}, ${n} players: ${p}`);
  }
  return bad;
}
// Gives the addon an sw x sh canvas (UIParent's size in its own units, as a UI scale makes it) and lets the
// frames follow it, as they do a moment after a UI scale change: the block around your character rises with its height.
const canvasAt = (addon, sw, sh) => addon.eval(`UIParent:SetSize(${sw}, ${sh}) ns.Theme.Rescale() __wfgStub.advance(0.25)`);
it("setup layouts: nothing overlaps or leaves the screen, solo to 40-man, at UI scale 1 and pixel-perfect", () => {
  const addon = wholeHud();
  expect(addon.eval("return ChatFrame1.__points.BOTTOMLEFT ~= nil"), "chat sits in its layout spot").toBe(true);
  expect(moverSpots(addon).menustrip.slice(4, 6).map((n) => Math.round(n * 10) / 10), "the bag and menu bar hugs its 14 menu slots").toEqual([412, 82]);
  expect(["bar1", "bar2", "bar3", "cast_player", "cast_target", "cast_focus", "uf_player", "uf_target", "uf_focus", "uf_pet", "swing", "raid", "xpbar", "cdm_essential", "cdm_utility", "cdm_buffs", "damagemeter", "fighthistory", "tooltip", "infostrip", "questtracker", "flighttimer", "uf_boss1", "raidtools", "maintanks", "partyextras", "petbar", "stancebar", "chat", "questdialog"].filter((k) => !moverSpots(addon)[k]), "every part of the cluster is a mover").toEqual([]);
  expect(moverSpots(addon).questdialog.slice(3, 6), "the quest dialog is checked at its greatest size, 8 px over the focus cast bar").toEqual([346 + RISE.frames, 560, 360]);
  for (const layout of ["damage", "tank", "healing", "versus", "classic"]) {
    addon.eval(`ns.Setup.ApplyLayout("${layout}")`);
    // The bags ride over the menu in one bar, so it is no wider than the menu row and clears the bars at 1365.
    for (const [sw, sh] of [[1365, 768], [1920, 1080]]) {
      canvasAt(addon, sw, sh);
      expect(problemsAt(addon, layout, sw, sh, `${layout}, ${sw}x${sh}`)).toEqual([]);
    }
  }
});
it("setup screens: with each screen preset, nothing overlaps or leaves its own screen, in every layout, solo to 40-man", () => {
  const addon = wholeHud();
  const presets = addon.eval("local out = {} for i, p in ipairs(ns.Setup.SCREENS) do out[i] = { p.key, p.w, p.h, p.ui } end return out");
  expect(presets.map((p) => p[0]), "1080p, 1440p, 4K and ultrawide").toEqual(["1080", "1440", "4k", "ultrawide"]);
  for (const [key, w, h, ui] of presets) {
    // The screen in UI units at the preset's UI scale: 768 tall at scale 1.
    const sw = (768 * w) / h / ui, sh = 768 / ui;
    for (const layout of ["damage", "tank", "healing", "versus", "classic"]) {
      addon.eval(`ns.Setup.ApplyLayout("${layout}") ns.Setup.ApplyScreen("${key}")`);
      canvasAt(addon, sw, sh);
      expect(problemsAt(addon, layout, sw, sh, `${key} (${Math.round(sw)}x${Math.round(sh)}), ${layout}`)).toEqual([]);
    }
  }
  expect(addon.eval("return { ns.GetModule('ActionBars').settings.size, ns.GetModule('RaidFrames').settings.width, ns.Theme.Settings().textScale }"), "the last preset (ultrawide) set the buttons, tiles and text").toEqual([38, 110, 1.05]);
});
// The keep puts your target's side of the wall 500 units right of centre (12 past its cast bar, with 38-unit buttons);
// the bag and menu bar's default spot is the bottom right corner, 412 wide and 16 in here, so the keep holds only where
// the two clear (ns.KeepNeed: 1856 wide). The target's aura
// rows wrap at its frame's width (Modules/FrameAuras.lua lineWidth: 200 under the keep once built there), so they are
// checked at that width, not ATTACHED's Centered 240.
const KEEP_RIGHT = ["uf_target", "uf_targettarget", "cast_target", "targetDebuffs", "targetBuffs"];
it("setup layouts: under The keep the bag and menu bar stays clear of your target's side of the wall on every canvas", () => {
  const addon = wholeHud();
  addon.eval('ns.Setup.ApplyLayout("fort")');
  for (const [sw, sh] of [[1365, 768], [1536, 864], [1600, 900], [1707, 960], [1855, 1043], [1856, 1044], [1920, 1080]]) {
    canvasAt(addon, sw, sh);
    const rects = layoutRects(addon, 0, sw, sh);
    for (const row of ["targetDebuffs", "targetBuffs"]) if (rects[row]) rects[row].r = rects[row].l + (rects.uf_target.r - rects.uf_target.l);
    const wall = addon.eval("local w = Vanguard_Keep return w and w:IsShown() and { l = w:GetLeft(), b = w:GetBottom(), r = w:GetRight(), t = w:GetTop() } or false");
    const parts = KEEP_RIGHT.filter((k) => rects[k] && overlaps(rects[k], rects.menustrip));
    expect([addon.eval("return ns.LayoutHolds()"), wall && overlaps(wall, rects.menustrip), parts], `${sw}x${sh}: the keep holds from 1856 wide, and the wall and your target's side clear the bag and menu bar`).toEqual([sw >= 1856, false, []]);
  }
});
// The HUD layouts measure themselves (H46-13-100 to 104): on each canvas a screen gives at the game's UI scale (768
// tall: 1024 for 4:3, 1365 for 16:9, 1834 for 3440 x 1440) or with Pixel-perfect (1600 x 900 to 3440 x 1440), at the
// button sizes setup's presets write (38; 43 on 1080p and 50 on 1440p with Pixel-perfect), a layout either gives way
// to Centered (whose own tests above cover it) or what it places stays clear of everything else, solo to 40-man.
const MEASURED_CANVASES = [[1024, 768], [1365, 768], [1834, 768], [1600, 900], [1920, 1080], [2560, 1440], [3440, 1440]];
const MEASURED_SIZES = [38, 43, 50];
// The movers each layout places, and the rows that ride them (read from the addon, not ATTACHED: the rows wrap at the
// layout's line and hang from a banner's name line), with the keep's wall itself.
const PLACED = {
  fort: ["uf_player", "uf_target", "uf_focus", "uf_pet", "uf_targettarget", "cast_target", "chat", "combo", "targetBuffs", "targetDebuffs", "focusDebuffs", "keep"],
  standards: ["uf_player", "uf_target", "uf_focus", "uf_pet", "uf_focustarget", "uf_targettarget", "cast_target", "combo", "targetBuffs", "targetDebuffs", "focusDebuffs"],
};
// What the wall holds or stands behind on purpose: the frames on it, the bars and the vehicle exit beside bar 1, your
// cast bar (in the gatehouse) and the rows that ride the frames on it.
const ON_THE_WALL = new Set(["uf_player", "uf_target", "uf_focus", "uf_pet", "uf_targettarget", "cast_target", "bar1", "bar2", "bar3", "vehicleexit", "cast_player", "combo", "targetBuffs", "targetDebuffs", "focusDebuffs"]);
// The rows' real reach (TEST-ONLY reads), in UIParent's units: each aura container's every icon it can show (the
// first maxFrameCount of a group's buttons: the client makes them ten at a time whatever the cap, and the cap is all
// that shows, Blizzard_CustomAuraContainer.lua:286-304) flowed from its anchor corner at the line it was built with
// (Blizzard_SharedXMLBase/AnchorUtil.lua AnchorUtil.ApplyFlowLayout: a new line when the next icon passes the line
// size), down for debuffs, up for buffs;
// the combo points' row (Modules/ComboPoints.lua: 5 pips of 14 + 3, 2 over the frame's crown); the keep's wall.
const RIDERS_LUA = `local UF, CP = ns.GetModule("UnitFrames"), ns.GetModule("ComboPoints")
  local function scale(f) return f:GetEffectiveScale() / UIParent:GetEffectiveScale() end
  local function extent(c)
    local line, x, w, h, lineH = c.__flowLine or math.huge, 0, 0, 0, 0
    for _, g in ipairs(c.__groups or {}) do
      local gap, cap = g.opts.layout.elementSpacing or 0, g.opts.maxFrameCount or math.huge
      for i, b in ipairs(g.buttons) do if i <= cap then
        if x > 0 and x + b:GetWidth() > line then h, x, lineH = h + lineH + gap, 0, 0 end
        x, lineH = x + b:GetWidth() + gap, math.max(lineH, b:GetHeight())
        w = math.max(w, x - gap)
      end end
    end
    return w, h + lineH
  end
  local function row(f, kind)
    local c = f and f[kind] and f[kind].frame
    if not (c and c.__groups and c:GetLeft()) then return nil end
    local s, w, h = scale(c), extent(c)
    if kind == "buffs" then return { l = c:GetLeft() * s, b = c:GetBottom() * s, r = (c:GetLeft() + w) * s, t = (c:GetBottom() + h) * s } end
    return { l = c:GetLeft() * s, b = (c:GetTop() - h) * s, r = (c:GetLeft() + w) * s, t = c:GetTop() * s }
  end
  local crown, s = UF.Crown(Vanguard_player), scale(Vanguard_player)
  local combo = CP and CP.bar and CP.bar:GetLeft() and { l = CP.bar:GetLeft() * s, b = CP.bar:GetBottom() * s, r = CP.bar:GetRight() * s, t = CP.bar:GetTop() * s }
    or { l = crown:GetLeft() * s, b = crown:GetTop() * s + 2, r = crown:GetLeft() * s + 85, t = crown:GetTop() * s + 16 }
  local k = Vanguard_Keep
  return { targetBuffs = row(Vanguard_target, "buffs"), targetDebuffs = row(Vanguard_target, "debuffs"), focusDebuffs = row(Vanguard_focus, "debuffs"), combo = combo,
    keep = k and k:IsShown() and { l = k:GetLeft(), b = k:GetBottom(), r = k:GetRight(), t = k:GetTop() } or nil }`;
// Every part's rect under a HUD layout: the movers as layoutRects reads them, the riders as the addon has them.
function measuredRects(addon, n, sw, sh) {
  const rects = layoutRects(addon, n, sw, sh);
  for (const key of Object.keys(ATTACHED)) delete rects[key];
  for (const [key, r] of Object.entries(addon.eval(RIDERS_LUA))) if (r) rects[key] = r;
  return rects;
}
// Whether a pair is the keep's wall over something it holds or stands behind on purpose.
const wallHolds = (a, c) => (a === "keep" && ON_THE_WALL.has(c)) || (c === "keep" && ON_THE_WALL.has(a));
// The overlapping pairs on one screen with one of a layout's parts in them (the wall against what it doesn't hold),
// and its parts off screen.
function screenProblems(rects, layout, sw, sh) {
  const mine = new Set(PLACED[layout]), keys = Object.keys(rects), bad = [];
  keys.forEach((a, i) => keys.slice(i + 1).forEach((c) => {
    if ((mine.has(a) || mine.has(c)) && overlaps(rects[a], rects[c]) && !dialogMayCover(a, c) && !wallHolds(a, c)) bad.push(`${a} / ${c}`);
  }));
  for (const k of PLACED[layout]) { const r = rects[k]; if (r && (r.l < 0 || r.b < 0 || r.r > sw || r.t > sh)) bad.push(`${k} off screen`); }
  return bad;
}
// Problems with what a layout places on one screen, solo to 40-man, each once.
function placedProblems(addon, layout, sw, sh, label) {
  const bad = new Set();
  for (const grow of ["columns", "rows"]) {
    addon.eval(`ns.GetModule("RaidFrames").settings.layout = "${grow}"`);
    for (const n of [0, 5, 25, 40]) for (const p of screenProblems(measuredRects(addon, n, sw, sh), layout, sw, sh)) bad.add(`${label}: ${p}`);
  }
  return [...bad];
}
// The keep's frames and bars that are not wholly inside its wall, in UIParent's units (a frame scaled by your role
// counts at its size on screen).
const OUTSIDE_WALL_LUA = `local w, out = Vanguard_Keep, {}
  for _, k in ipairs({ "uf_player", "uf_target", "uf_focus", "uf_pet", "uf_targettarget", "cast_target", "bar1", "bar2", "bar3" }) do
    local f = ns.MoverFrame(k)
    local s = f:GetEffectiveScale() / UIParent:GetEffectiveScale()
    if f:GetLeft() * s < w:GetLeft() or f:GetRight() * s > w:GetRight() or f:GetBottom() * s < w:GetBottom() or f:GetTop() * s > w:GetTop() then out[#out + 1] = k end
  end
  return out`;
// The keep's frames and bars outside its wall on one screen, labelled (none under another layout).
function outsideWall(addon, layout, label) {
  if (layout !== "fort") return [];
  return Object.values(addon.eval(OUTSIDE_WALL_LUA) ?? {}).map((k) => `${label}: ${k} outside the wall`);
}
// One measured canvas and button size under a layout: whether it holds, and its problems where it does (where it
// doesn't, the frames stand at their Centered spots).
function measuredCase(addon, layout, sw, sh, size) {
  addon.eval(`local AB = ns.GetModule("ActionBars") AB.settings.size = ${size} for n in pairs(AB.bars) do AB.SettingChanged(n, "size") end`);
  canvasAt(addon, sw, sh);
  // The aura rows are made again at the layout's line once the sizes settle (Modules/FrameAuras.lua FA.SETTLE).
  addon.eval("__wfgStub.advance(0.5)");
  const holds = addon.eval("return ns.LayoutHolds()"), label = `${layout} ${sw}x${sh} size ${size}`;
  return { sw, sh, size, holds, bad: holds ? placedProblems(addon, layout, sw, sh, label).concat(outsideWall(addon, layout, label)) : [] };
}
// Each measured canvas and button size under a layout.
function measuredRun(layout) {
  const out = [];
  for (const [sw, sh] of MEASURED_CANVASES) {
    const addon = wholeHud(`__wfgStub.setScreen(${sw}, ${sh}) `);
    addon.eval(`ns.Setup.ApplyLayout("${layout}")`);
    for (const size of MEASURED_SIZES) out.push(measuredCase(addon, layout, sw, sh, size));
  }
  return out;
}
// Under the keep the chat window still lands on the focus target, the pet's and focus's cast bars, the pet bar, the
// Cooldown Manager's rows, the quest dialog and the raid grid's foot (H46-13-R3, left for Cliff: its picked fix put
// the Centered chat under the wall's left end); the pairs with it are set aside here, not counted as clear.
const keepChat = (p) => /: chat \/ |\/ chat$/.test(p);
it("H46-13-100 H46-13-101 setup layouts: The keep measures itself: where it holds, its frames clear the bars and everything else and stand inside the wall, at every canvas and button size; elsewhere it gives way", () => {
  const runs = measuredRun("fort");
  expect(runs.filter((r) => r.holds).map((r) => `${r.sw}x${r.sh} ${r.size}`), "it holds where its frames, out with the bars, clear the bag and menu bar").toEqual(["1920x1080 38", "1920x1080 43", "2560x1440 38", "2560x1440 43", "2560x1440 50", "3440x1440 38", "3440x1440 43", "3440x1440 50"]);
  expect(runs.flatMap((r) => r.bad.filter((p) => !keepChat(p)))).toEqual([]);
});
// What Standards still meets, set aside here and not counted as clear: the raid grid's foot and the quest dialog over
// the big banners' tops, their name lines and what rides them (H46-13-R4, left for Cliff: lowering the banners runs
// their debuff rows into the Cooldown Manager's row); in the same band, with seven or more debuffs on your target (six
// on the focus), the rows' second line meets the Cooldown Manager's main row on a canvas 1080 tall or taller, and with
// buttons over 38 on a shorter one bar 1; the vehicle exit button (in a vehicle only) touches the target's rows by a unit.
const STANDARDS_TOP = /(raid|questdialog) \/ (uf_player|uf_target|combo|targetBuffs)|(uf_player|uf_target|combo|targetBuffs) \/ (raid|questdialog)/;
// Whether a pair on a run is one of those Standards still has.
const standardsLeft = (p, r) => STANDARDS_TOP.test(p) || (r.sh >= 1080 && /cdm_essential \/ (focus|target)Debuffs/.test(p))
  || (r.size > 38 && r.sh < 1080 && /bar1 \/ (focus|target)Debuffs/.test(p)) || /vehicleexit \/ targetDebuffs/.test(p);
// The test's model, not an overlap: the pet's cast bar ends where the focus target's banner starts (x 710 at 1920 wide),
// and pixel rounding puts the two edges a fraction of a unit into each other.
const standardsModel = (p) => /cast_pet \/ uf_focustarget/.test(p);
it("H46-13-103 H46-13-104 setup layouts: Standards measures itself: where it holds, its banners and their rows clear the bars and everything else, at every canvas and button size; elsewhere it gives way", () => {
  const runs = measuredRun("standards");
  expect(runs.filter((r) => !r.holds).map((r) => `${r.sw}x${r.sh} ${r.size}`), "it gives way only on a canvas under 1180 wide").toEqual(["1024x768 38", "1024x768 43", "1024x768 50"]);
  expect(runs.flatMap((r) => r.bad.filter((p) => !standardsLeft(p, r) && !standardsModel(p)))).toEqual([]);
});
// The frames whose default spots adapt to a canvas narrower than 1365 or shorter than 768 (P3-3 and the
// narrow-screen fixes): on the canvases below, each is on screen and clear of the rest of the centered layout.
const NARROW_FRAMES = ["uf_targettarget", "playerauras", "partyextras", "chat"];
// What the narrow canvases still have that these frames don't answer for: the raid grid's own spots (Modules/RaidFrames.lua);
// on a canvas 668 tall the quest tracker and the 360 tall quest dialog reach into the HUD; under 1020 wide your
// buffs' shortest row (five) meets the main tanks' spot, shown only in a raid; under 1229 wide even the narrowest
// default chat (296) meets the left end of action bars 1 to 3 and the XP or reputation bar (under 1020 the player's cast bar and swing timer too), and setup's Fit my screen is the answer there.
const narrowExcused = (p, sw, sh) => / raid\b|raid off screen/.test(p) || (sh < 700 && /questtracker|questdialog/.test(p))
  || (sw < 1020 && /playerauras \/ maintanks|maintanks \/ playerauras/.test(p)) || (sw < 1229 && /chat \/ (bar[123]|repbar|xpbar)|(bar[123]|repbar|xpbar) \/ chat/.test(p))
  || (sw < 1020 && /(cast_player|swing) \/ chat|chat \/ (cast_player|swing)/.test(p));
it("setup layouts: on canvases narrower than 1365 the adapted default spots stay on screen and clear, solo to 40-man", () => {
  for (const [sw, sh] of [[1280, 800], [1229, 768], [1024, 768], [835, 668]]) {
    const addon = wholeHud(`__wfgStub.setScreen(${sw}, ${sh}) `);
    expect(NARROW_FRAMES.filter((k) => !moverSpots(addon)[k]), `${sw} x ${sh}: every adapted frame is built`).toEqual([]);
    expect(addon.eval("return { ns.GetModule('Chat').DefaultSize() }"), `${sw} x ${sh}: the default chat is as wide as the room left of bar 1 (296 at 1229; 320 at 1280, where bar 1 is 482 wide after pixel rounding; never under 296), at the small height`).toEqual([{ 1280: 320, 1229: 296, 1024: 296, 835: 296 }[sw], 132]);
    for (const layout of ["damage", "tank", "healing", "versus"]) {
      addon.eval(`ns.Setup.ApplyLayout("${layout}")`);
      const mine = problemsAt(addon, layout, sw, sh, `${layout}, ${sw}x${sh}`).filter((p) => (/off screen/.test(p) || NARROW_FRAMES.some((k) => p.includes(k))) && !narrowExcused(p, sw, sh));
      expect(mine).toEqual([]);
    }
  }
});
// B3-2: with the Vanguard meter on, target of target keeps its narrow spot up to the meter's wide-spot width (1838), so the
// meter's narrow spot (BOTTOMRIGHT -16,118) leaves it alone on the common 1365 to 1833 canvases; nothing moves with the meter off.
it("setup layouts: with the meter on, target of target stays clear of it from 1365 to 1833 wide, solo to 40-man", () => {
  for (const [sw, sh] of [[1365, 768], [1440, 900], [1600, 900], [1680, 1050]]) {
    const addon = wholeHud(`__wfgStub.setScreen(${sw}, ${sh}) `, "PartyExtras = { show = true }, Meter = { on = true }");
    for (const layout of ["damage", "tank", "healing", "versus"]) {
      addon.eval(`ns.Setup.ApplyLayout("${layout}")`);
      const mine = problemsAt(addon, layout, sw, sh, `${layout}, ${sw}x${sh}`).filter((p) => /uf_targettarget/.test(p) && !/questlog/.test(p));
      expect(mine).toEqual([]);
    }
  }
});
it("meter: target of target takes its narrow spot while the meter is on and goes back when it is off, under 1838 wide only", () => {
  // Where target of target sits now.
  const spot = (addon) => addon.eval("return { ns.MoverPoint('uf_targettarget') }");
  // Both spots rise with the block around your character: 44 on a canvas 900 tall, 104 on 1080; the narrow one also
  // by the target's name plate (25), as the target's cast bar under it does.
  const home = (rise) => ["BOTTOM", "BOTTOM", 426, 196 + rise], narrow = ["BOTTOM", "BOTTOM", 180, 280 + 25 + 44];
  const addon = loggedIn(UI_ENV + UNITS_ENV + "__wfgStub.setScreen(1600, 900)");
  expect(spot(addon), "meter off: the default spot at 1600 wide").toEqual(home(44));
  addon.slash("meter on");
  expect(spot(addon), "meter on: the narrow spot, at once").toEqual(narrow);
  addon.slash("meter off");
  expect(spot(addon), "meter off again: the default spot").toEqual(home(44));
  addon.slash("meter on");
  addon.eval("__wfgStub.setScreen(1920, 1080)");
  addon.eval("ns.PlaceMover('uf_targettarget')");
  expect(spot(addon), "meter on at 1920 wide, where the meter sits at its wide spot: the default spot").toEqual(home(RISE.frames));
});
// The screen step's choices (their labels) and the hint under them.
const screenPage = (addon) => addon.eval("local p = Vanguard_Setup.pages.screen local out = {} for _, b in ipairs(p.choices) do if b:IsShown() then out[#out + 1] = b.text:GetText() end end return { out, p.hint:GetText() }");
// What the screen presets set: the UI scale settings, the shared button size, bar 1's buttons, the raid tile size, the text size and pixel-perfect scale.
const screenSizes = (addon) => addon.eval(`local AB, RF, t = ns.GetModule("ActionBars"), ns.Settings("RaidFrames"), ns.Theme.Settings()
  return { GetCVar("useUiScale") or "unset", GetCVar("uiScale") or "unset", AB.settings.size, Vanguard_Bar1Button1:GetWidth(), RF.width, RF.height, t.textScale, t.pixelScale }`);
it("setup screen: this screen's preset is picked; Keep changes nothing; a preset sets the UI scale, buttons, tiles and text", () => {
  const addon = loggedIn(ACTIONS_ENV + UNITS_ENV + RAID_ENV + CLICK_LUA + "__wfgStub.setScreen(2560, 1440)", { firstRun: true, savedVariables: "VanguardDB = { profiles = { Default = { theme = { pixelScale = true } } } }" });
  setupClick(addon, "next");
  const [labels, hint] = screenPage(addon);
  expect(labels, "four presets, this screen's marked, then Pixel-perfect and Keep").toEqual(["1080p (1920 x 1080)", "1440p (2560 x 1440)  ·  your screen", "4K (3840 x 2160)", "Ultrawide (3440 x 1440)", "Pixel-perfect (sharpest)", "Keep my current sizes"]);
  expect(addon.eval("local c = Vanguard_Setup.pages.screen.choices return { c[2].selected, c[7].selected, c[2].rail:IsShown(), c[7].rail:IsShown() }"), "a first run picks this screen's preset: it wears the selected rail; Keep rests flat").toEqual([true, false, true, false]);
  expect(hint, "a preset says what it sets, and that it moves the game's own slider").toBe("Moves the game's UI Scale slider to 70% (Vanguard's pixel-perfect scale goes off); action buttons 38 px, raid tiles 110 x 48, text 105%.");
  addon.eval('__click("Keep my current sizes")');
  expect(screenPage(addon)[1], "Keep says it changes nothing, and who sets the UI scale now").toBe("Changes nothing: your UI scale stays with Vanguard's pixel-perfect scale (General, Look), your sizes as they are.");
  addon.eval('__click("1440p")');
  const before = screenSizes(addon);
  addon.eval('__click("Keep my current sizes")');
  setupClick(addon, "next");
  expect(screenSizes(addon), "and it doesn't").toEqual(before);
  setupClick(addon, "back");
  addon.eval('__click("1440p")');
  setupClick(addon, "next");
  expect(screenSizes(addon), "1440p: UI scale 70%, 38 px buttons laid out at once (in whole screen pixels), 110 x 48 tiles, text 105%, pixel-perfect scale off").toEqual(["1", "0.7", 38, px(addon, 38), 110, 48, 1.05, false]);
  for (let i = 0; i < 7; i += 1) setupClick(addon, "next");
  addon.eval('Vanguard_Question.no:GetScript("OnClick")(Vanguard_Question.no)');
  expect(addon.eval("return Vanguard_Reload:IsShown() and Vanguard_Reload.title:GetText()"), "new tile sizes offer a reload at the end").toMatch(/^The new raid tile size shows after a reload/);
});
it("setup screen: on a canvas narrower than 1365 the step suggests the UI scale that gives the layout its room", () => {
  const addon = loggedIn(ACTIONS_ENV + UNITS_ENV + RAID_ENV + CLICK_LUA + "__wfgStub.setScreen(1229, 768)", { firstRun: true });
  setupClick(addon, "next");
  const [labels] = screenPage(addon);
  expect(labels.slice(-2), "Fit, suggested, just above Keep").toEqual(["Fit my screen: UI scale 90%  ·  suggested", "Keep my current sizes"]);
  expect(addon.eval("local c = Vanguard_Setup.pages.screen.choices return { c[#c - 1].selected, c[#c].selected }"), "a first run on a screen no preset is for opens on Fit").toEqual([true, false]);
  addon.eval('__click("Fit my screen: UI scale 90%  ·  suggested")');
  expect(screenPage(addon)[1], "it moves the game's slider and keeps every size").toBe("Moves the game's UI Scale slider to 90% (Vanguard's pixel-perfect scale goes off); action buttons 38 px, raid tiles 100 x 48, text 100%.");
  setupClick(addon, "next");
  expect(Number(addon.eval("return GetCVar('uiScale')")), "the UI scale that makes the canvas 1365 wide").toBeCloseTo(1229 / 1365, 6);
  expect(loggedIn("__wfgStub.setScreen(1365, 768)", { firstRun: true }).eval("return ns.Setup.OfferFit()"), "1365 wide: no suggestion").toBe(false);
});
it("setup screen: the account's first run opens on this screen's sizes, so Next through sets them; a run again opens on Keep", () => {
  const addon = loggedIn("__wfgStub.setScreen(1920, 1080)", { firstRun: true });
  setupClick(addon, "next");
  expect(addon.eval("local c = Vanguard_Setup.pages.screen.choices return { c[1].selected, c[#c].selected }"), "1080p is picked, not Keep").toEqual([true, false]);
  setupClick(addon, "next");
  expect(addon.eval("return { GetCVar('useUiScale'), GetCVar('uiScale') }"), "Next sets the 1080p preset's UI scale").toEqual(["1", "0.8"]);
  for (let i = 0; i < 7; i += 1) setupClick(addon, "next");
  addon.eval('Vanguard_Question.no:GetScript("OnClick")(Vanguard_Question.no) if Vanguard_Reload then Vanguard_Reload:Hide() end');
  addon.slash("setup");
  setupClick(addon, "next");
  expect(addon.eval("local c = Vanguard_Setup.pages.screen.choices return { c[1].selected, c[#c].selected }"), "setup opened again: Keep is picked").toEqual([false, true]);
  const narrow = loggedIn("__wfgStub.setScreen(1600, 900)", { firstRun: true });
  setupClick(narrow, "next");
  expect(narrow.eval("local c = Vanguard_Setup.pages.screen.choices return c[#c].selected"), "a screen under 1000 tall with room enough: no preset is for it, so Keep").toBe(true);
});
it("setup screen: a preset on a 5:4 or 4:3 screen sets a UI scale no higher than the one that keeps the canvas 1365 wide", () => {
  const addon = loggedIn("__wfgStub.setScreen(1280, 1024)", { firstRun: true });
  expect([addon.eval("return ns.Setup.DetectScreen()"), addon.eval("return ns.Setup.PresetScale(ns.Setup.ScreenPreset('1080'))")], "1280 x 1024: the 1080p preset, at 70% rather than 80%").toEqual(["1080", 768 * 1.25 / 1365]);
  addon.eval("__wfgStub.setScreen(1920, 1080)");
  expect(addon.eval("return ns.Setup.PresetScale(ns.Setup.ScreenPreset('1080'))"), "a 16:9 screen keeps the preset's 80%").toBe(0.8);
});
// What Pixel-perfect sets on a w x h screen: { ui, pixel, button, tile, textScale }.
const pixelPreset = (addon, w, h) => addon.eval(`__wfgStub.setScreen(${w}, ${h}) local p = ns.Setup.PixelPreset()
  return { math.floor(p.ui * 1e6 + 0.5) / 1e6, p.pixel, p.button, p.tile[1], p.tile[2], p.textScale }`);
it("setup screen: Pixel-perfect is a whole-pixel scale, with Vanguard's own sizes grown to make up for it (#225)", () => {
  const addon = loggedIn();
  expect(pixelPreset(addon, 1920, 1080), "1080p: 71%, 1 pixel per unit; the 1080p preset's buttons and text grown by 0.8 / 0.711, its tiles kept").toEqual([0.711111, 1, 43, 100, 48, 1.15]);
  expect(pixelPreset(addon, 2560, 1440), "1440p: 53%; text stops at the slider's 130%").toEqual([0.533333, 1, 50, 110, 48, 1.3]);
  expect(pixelPreset(addon, 3840, 2160), "4K: 2 pixels per unit (71%), so a little smaller than the 4K preset").toEqual([0.711111, 2, 35, 110, 48, 1]);
  expect(pixelPreset(addon, 1366, 768)[0], "a small screen: 100%").toBe(1);
  expect([1080, 1200, 1440, 1600, 2160, 2880].map((h) => addon.eval(`return ns.Setup.PixelMultiple(${h})`)), "one pixel per unit up to about 1600 tall, two at 4K").toEqual([1, 1, 1, 1, 2, 2]);
});
// The shared button size a login keeps after Pixel-perfect was applied on a w x h screen: { size set, size kept }.
const pixelSizeAfterLogin = (w, h) => {
  const addon = loggedIn(ACTIONS_ENV + UNITS_ENV + RAID_ENV + CLICK_LUA + `__wfgStub.setScreen(${w}, ${h})`, { firstRun: true });
  addon.eval('ns.Setup.ApplyScreen("pixel")');
  const set = addon.eval('return ns.Settings("ActionBars").size');
  const next = createAddon({ savedVariables: `${SETUP_DONE}VanguardDB.profiles = { Default = { ActionBars = { size = ${set} } } }\n` });
  next.eval(ACTIONS_ENV);
  next.login();
  return [set, next.eval('return ns.GetModule("ActionBars").settings.size')];
};
it("H45-5-1 setup screen: the button size Pixel-perfect sets survives the next login, on 1440p and on 2880x1800", () => {
  expect(pixelSizeAfterLogin(2560, 1440), "1440p: 50 kept").toEqual([50, 50]);
  expect(pixelSizeAfterLogin(2880, 1800), "2880x1800: 62 kept").toEqual([62, 62]);
});
it("H45-5-1 setup screen: Pixel-perfect never grows the buttons past the shared size's limit", () => {
  const addon = loggedIn();
  expect(pixelPreset(addon, 1920, 1889).slice(2, 3), "a 1920x1889 screen would grow 38 to 65: held at 64").toEqual([64]);
});
it("setup screen: picking Pixel-perfect turns on Vanguard's pixel-perfect scale and leaves the game's UI scale alone (#225)", () => {
  const addon = loggedIn(ACTIONS_ENV + UNITS_ENV + RAID_ENV + CLICK_LUA + "__wfgStub.setScreen(2560, 1440)", { firstRun: true });
  setupClick(addon, "next");
  addon.eval('__click("Pixel-perfect (sharpest)")');
  expect(screenPage(addon)[1], "its hint says why and what it sets").toBe("Sharpest: every line on whole screen pixels. Vanguard's pixel-perfect scale at 53%; action buttons 50 px, raid tiles 110 x 48, text 130%.");
  setupClick(addon, "next");
  expect(screenSizes(addon), "the game's UI scale untouched; 50 px buttons (whole pixels already), 110 x 48 tiles, text 130%, pixel-perfect on").toEqual(["unset", "unset", 50, 50, 110, 48, 1.3, true]);
  expect([addon.eval("return UIParent:GetScale()"), addon.eval("return ns.Theme.Settings().pixelMultiple")], "UIParent at 768 / 1440, one pixel per unit, the multiple left to the screen (0)").toEqual([768 / 1440, 0]);
});
// Setup on a w x h screen with Pixel-perfect picked, through the Screen step.
const pixelPerfectOn = (w, h) => {
  const addon = loggedIn(ACTIONS_ENV + UNITS_ENV + RAID_ENV + CLICK_LUA + `__wfgStub.setScreen(${w}, ${h})`, { firstRun: true });
  setupClick(addon, "next");
  addon.eval('__click("Pixel-perfect (sharpest)")');
  setupClick(addon, "next");
  return addon;
};
// Changes the screen to w x h as the game does, and lets the scale follow.
const changeScreen = (addon, w, h) => {
  addon.eval(`__wfgStub.setScreen(${w}, ${h})`);
  addon.fire("DISPLAY_SIZE_CHANGED");
  addon.update(0.3);
  return addon.eval("return UIParent:GetScale()");
};
it("H31-11-1: Pixel-perfect picked on a 4K screen follows a change to 1080p: one pixel per unit there, not a UI twice the size", () => {
  const addon = pixelPerfectOn(3840, 2160);
  expect(addon.eval("return UIParent:GetScale()"), "4K: two pixels per unit").toBeCloseTo((768 / 2160) * 2, 6);
  expect(changeScreen(addon, 1920, 1080), "1080p: one pixel per unit").toBeCloseTo(768 / 1080, 6);
});
it("H31-11-1: Pixel-perfect picked at 1080p follows a change to 4K: two pixels per unit there, not a UI half the size", () => {
  const addon = pixelPerfectOn(1920, 1080);
  expect(changeScreen(addon, 3840, 2160)).toBeCloseTo((768 / 2160) * 2, 6);
});
it("setup screen: with Pixel-perfect, nothing overlaps or leaves the screen, in every layout, solo to 40-man (#225)", () => {
  const addon = wholeHud();
  for (const [w, h] of [[1920, 1080], [2560, 1440], [3840, 2160], [3440, 1440]]) {
    addon.eval(`__wfgStub.setScreen(${w}, ${h})`);
    const n = addon.eval(`return ns.Setup.PixelMultiple(${h})`);
    for (const layout of ["damage", "tank", "healing", "versus", "classic"]) {
      addon.eval(`ns.Setup.ApplyLayout("${layout}") ns.Setup.ApplyScreen("pixel")`);
      canvasAt(addon, w / n, h / n);
      expect(problemsAt(addon, layout, w / n, h / n, `pixel-perfect ${w}x${h}, ${layout}`)).toEqual([]);
    }
  }
});
it("setup screen: which preset fits which screen, and the UI scale setting", () => {
  const addon = loggedIn();
  // The preset picked for a w x h screen.
  const detect = (w, h) => addon.eval(`__wfgStub.setScreen(${w}, ${h}) return ns.Setup.DetectScreen()`);
  expect([detect(1920, 1080), detect(1920, 1200), detect(2560, 1440), detect(3840, 2160), detect(3440, 1440), detect(2560, 1080), detect(1366, 768)], "by height, ultrawide by shape, small screens kept").toEqual(["1080", "1080", "1440", "4k", "ultrawide", "ultrawide", "keep"]);
  expect(addon.eval("GetPhysicalScreenSize = nil return ns.Setup.DetectScreen()"), "a client that can't say keeps the sizes").toBe("keep");
  addon.eval("ns.SetUIScale(0.5)");
  expect(addon.eval("return GetCVar('uiScale')"), "the UI scale keeps to the game's own range (65% to 115%)").toBe("0.65");
  addon.eval("ns.SetUIScale(2) ns.Setup.ApplyScreen('keep') ns.SetUIScale('big')");
  expect(addon.eval("return GetCVar('uiScale')"), "Keep and a bad value change nothing").toBe("1.15");
  setCombat(addon, true);
  addon.eval("ns.SetUIScale(0.9)");
  expect(addon.eval("return GetCVar('uiScale')"), "in combat it waits").toBe("1.15");
  setCombat(addon, false);
  expect(addon.eval("return GetCVar('uiScale')"), "and applies when combat ends").toBe("0.9");
  addon.eval("C_CVar = nil SetCVar = nil ns.SetUIScale(1)");
  expect(addon.eval("return GetCVar('uiScale')"), "a client without the setting is left alone").toBe("0.9");
});
it("setup screen: a UI scale the game refuses out of combat leaves Pixel-perfect on", () => {
  const addon = loggedIn();
  // The client answers SetCVar with a success flag (/home/user/blizz/{forever,live}/Interface/AddOns/Blizzard_APIDocumentationGenerated/CVarDocumentation.lua, SetCVar Returns).
  addon.eval("__setCVar = SetCVar SetCVar = function(name, value) if name == 'uiScale' then return false end return __setCVar(name, value) end");
  addon.eval("ns.Theme.Settings().pixelScale = true");
  // What setting the game's UI scale answers, and whether Pixel-perfect is still on.
  const result = () => addon.eval("return { ns.SetGameUIScale(0.8), ns.Theme.Settings().pixelScale }");
  expect(result(), "refused: it says so").toEqual([false, true]);
  addon.eval("ns.SetUIScale(0.8)");
  expect(addon.eval("return ns.Theme.Settings().pixelScale"), "and Pixel-perfect stays on").toBe(true);
  addon.eval("SetCVar = function(name, value) if name == 'useUiScale' then return false end return __setCVar(name, value) end");
  expect(result(), "refused for useUiScale alone: it says so too").toEqual([false, true]);
  addon.eval("SetCVar = __setCVar ns.SetUIScale(0.8)");
  expect(addon.eval("return ns.Theme.Settings().pixelScale"), "taken: Pixel-perfect goes off as before").toBe(false);
  addon.eval("SetCVar = function() return false end");
  setCombat(addon, true);
  expect(addon.eval("return ns.SetGameUIScale(0.8)"), "in combat it queues and still says it can").toBe(true);
  setCombat(addon, false);
});
it("raid frames: up to 10 sit over your player frame, a bigger raid stacks its groups as rows at the left; a saved spot wins", () => {
  const addon = loggedIn(CLICK_LUA + UNITS_ENV + RAID_ENV + "__members = 5 GetNumGroupMembers = function() return __members end");
  const RF = "ns.GetModule('RaidFrames')";
  // The raid after n players: its spot, then its layout and the header's point and column anchor.
  const state = (n) => { addon.eval(`__members = ${n}`); addon.fire("GROUP_ROSTER_UPDATE"); addon.update(0); return addon.eval(`return { ns.MoverPoint('raid') }`).concat(addon.eval(`return { ${RF}.LayoutFor(${n}), Vanguard_Raid:GetAttribute('point'), Vanguard_Raid:GetAttribute('columnAnchorPoint') }`)); };
  expect(state(5), "a party: over your player frame, groups as columns").toEqual(["BOTTOM", "BOTTOM", -240, 344 + RISE.frames, "columns", "BOTTOM", "LEFT"]);
  expect(state(10), "10 players: the same").toEqual(["BOTTOM", "BOTTOM", -240, 344 + RISE.frames, "columns", "BOTTOM", "LEFT"]);
  expect(state(25), "25: left of your character, groups stacked as rows").toEqual(["BOTTOMLEFT", "BOTTOM", -500, 344 + RISE.frames, "rows", "LEFT", "BOTTOM"]);
  expect(state(40), "40: the same").toEqual(["BOTTOMLEFT", "BOTTOM", -500, 344 + RISE.frames, "rows", "LEFT", "BOTTOM"]);
  // A roster change in combat leaves the secure header, its anchor and the holder's default alone until the fight ends.
  addon.eval("__secureSets = 0 local set = Vanguard_Raid.SetAttribute Vanguard_Raid.SetAttribute = function(...) __secureSets = __secureSets + 1 return set(...) end");
  setCombat(addon, true);
  addon.eval("__members = 5");
  addon.fire("GROUP_ROSTER_UPDATE");
  addon.update(0);
  expect([addon.eval("return __secureSets"), addon.eval("return { ns.MoverPoint('raid') }"), addon.eval("return Vanguard_Raid:GetAttribute('point')")], "in combat nothing is re-anchored or re-laid out").toEqual([0, ["BOTTOMLEFT", "BOTTOM", -500, 344 + RISE.frames], "LEFT"]);
  setCombat(addon, false);
  expect([addon.eval("return { ns.MoverPoint('raid') }"), addon.eval("return Vanguard_Raid:GetAttribute('point')")], "and it follows when combat ends").toEqual([["BOTTOM", "BOTTOM", -240, 344 + RISE.frames], "BOTTOM"]);
  expect(state(5), "and back over your player frame when the raid shrinks").toEqual(["BOTTOM", "BOTTOM", -240, 344 + RISE.frames, "columns", "BOTTOM", "LEFT"]);
  expect(addon.eval("return { Vanguard_RaidHolder:GetWidth(), Vanguard_RaidHolder:GetHeight() }"), "the holder is one group's size in the layout").toEqual([100, 256]);
  addon.eval(`${RF}.settings.stackBig = false`);
  expect(state(40), "with Stack big raids off, a raid keeps the old spot and columns").toEqual(["BOTTOM", "BOTTOM", -240, 344 + RISE.frames, "columns", "BOTTOM", "LEFT"]);
  addon.eval(`${RF}.settings.stackBig = true ${RF}.settings.layout = "rows"`);
  expect(state(5)[4], "Groups as rows is still rows for a party").toBe("rows");
  addon.eval(`${RF}.settings.layout = "columns"`);
  expect(state(40).slice(0, 4), "a raid of 40 at the left again").toEqual(["BOTTOMLEFT", "BOTTOM", -500, 344 + RISE.frames]);
  addon.eval('ns.Options.Show("raid") __click("Stack big raids at the left")');
  expect([addon.eval(`return ${RF}.settings.stackBig`), addon.eval("return { ns.MoverPoint('raid') }")], "the option turns it off at once, for the real frames").toEqual([false, ["BOTTOM", "BOTTOM", -240, 344 + RISE.frames]]);
  expect(addon.eval("return #ns.Options.ReloadWaiting()"), "and the footer does not wait for a reload for it (H44-13-51)").toBe(0);
  const moved = loggedIn(UNITS_ENV + RAID_ENV + "__members = 40 GetNumGroupMembers = function() return __members end", { savedVariables: 'VanguardDB = { profiles = { Default = { positions = { raid = { point = "BOTTOMRIGHT", relPoint = "BOTTOMRIGHT", x = -20, y = 344 } } } } }' });
  moved.fire("GROUP_ROSTER_UPDATE");
  moved.update(0);
  expect(moved.eval("return { ns.MoverPoint('raid') }"), "frames you already moved keep their spot at every size").toEqual(["BOTTOMRIGHT", "BOTTOMRIGHT", -20, 344]);
  expect(moved.eval("local p = Vanguard_Raid.__points return p.BOTTOMRIGHT ~= nil"), "the grid is pinned to the right of the holder at the saved spot").toBe(true);
  moved.eval("ns.ResetMovers('raid')");
  expect([moved.eval("return { ns.MoverPoint('raid') }"), moved.eval("local p = Vanguard_Raid.__points return p.BOTTOMLEFT ~= nil")], "a reset puts a raid of 40 at the left default, and the grid follows at once, without a roster change").toEqual([["BOTTOMLEFT", "BOTTOM", -500, 344 + RISE.frames], true]);
});
it("Centered layout: compact raid grid, one-time migrations, a strip with nothing to show", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + "__members = 5 GetNumGroupMembers = function() return __members end");
  const RF = "ns.GetModule('RaidFrames')";
  expect(addon.eval(`return { ${RF}.Scale(5), ${RF}.Scale(25), ${RF}.Scale(40), ${RF}.Scale(60) }`), "full size up to 10, 80% up to 25, 72% above").toEqual([1, 0.8, 0.72, 0.72]);
  // The grid's scale and the point it's pinned to on the holder.
  const grid = () => addon.eval("local p = Vanguard_Raid.__points return { Vanguard_Raid:GetScale(), p.BOTTOMLEFT and 'left' or p.BOTTOMRIGHT and 'right' or p.BOTTOM and 'center' }");
  expect(grid(), "a party is full size, growing up from just above the player frame").toEqual([1, "center"]);
  addon.eval("__members = 40");
  addon.fire("GROUP_ROSTER_UPDATE");
  addon.update(0);
  expect(grid(), "a 40-man raid is drawn at 72%, pinned at its left (it stacks as rows, left of your character)").toEqual([0.72, "left"]);
  addon.eval('ns.SetMoverPoint("raid", "BOTTOMRIGHT", "BOTTOMRIGHT", -20, 344)');
  addon.fire("GROUP_ROSTER_UPDATE");
  addon.update(0);
  expect(grid()[1], "moved to the right edge, it grows from there").toBe("right");
  addon.eval("ns.Setup.ApplyLayout('healing')");
  expect(grid()[1], "the healing layout puts the default back: a 40-man still sits at the left").toBe("left");
  addon.eval(`${RF}.settings.compact = false`);
  addon.fire("GROUP_ROSTER_UPDATE");
  addon.update(0);
  expect(grid()[0], "compact off: always full size").toBe(1);
  const old = loggedIn(ACTIONS_ENV, { savedVariables: "VanguardDB = { profiles = { Default = { ActionBars = { size = 36, spacing = 4 }, DataBars = { width = 476, height = 10 } } } }" });
  expect(old.eval("local p = VanguardDB.profiles.Default return { p.ActionBars.size, p.ActionBars.spacing, p.DataBars.width, p.DataBars.height }"), "a profile saved with the old sizes moves to the new ones, buttons too").toEqual([38, 2, 478, 6]);
  old.eval("local p = VanguardDB.profiles.Default p.ActionBars.size = 36 p.ActionBars.spacing = 4 p.DataBars.width = 476 p.DataBars.height = 10");
  expect(old.eval("local s = ns.Settings('ActionBars', ns.GetModule('ActionBars').defaults) local d = ns.Settings('DataBars', ns.GetModule('DataBars').defaults) return { s.size, s.spacing, d.width, d.height }"), "but only once: picking those sizes again keeps them").toEqual([36, 4, 476, 10]);
  const strip = loggedIn(UNITS_ENV + STRIP_ENV, { savedVariables: "VanguardDB.profiles = { Default = { InfoStrip = { durability = false, bags = false, system = false, gold = false, ammo = false, clock = false, date = false } } }" });
  expect(strip.eval("return Vanguard_InfoStrip:IsShown()"), "a strip with every block off isn't drawn as an empty box").toBe(false);
  const chatFree = loggedIn(UI_ENV, { savedVariables: "VanguardDB.profiles = { Default = { Chat = { place = false } } }" });
  expect(chatFree.eval("return ChatFrame1.__points.BOTTOMLEFT == nil"), "with Keep chat in its spot off, chat stays where the game puts it").toBe(true);
});
it("default sizes for a 1080p screen: 240 x 36 unit frames with 12 px names, 38 px buttons; a saved profile keeps its sizes", () => {
  const addon = loggedIn(ACTIONS_ENV + UNITS_ENV);
  // The player frame's size, the focus's name size (yours sits on its plate, larger), bar 1's button size, the XP bar's
  // width and the 1080p preset's buttons.
  const sizes = (a) => a.eval(`return { Vanguard_player:GetWidth(), Vanguard_player:GetHeight(), select(2, Vanguard_focus.name:GetFont()),
    Vanguard_Bar1Button1:GetWidth(), ns.Settings("DataBars").width, ns.Setup.ScreenPreset("1080").button }`);
  expect(sizes(addon), "a new profile: the plan's 1080p sizes (frames in whole screen pixels), and the 1080p preset agrees").toEqual([px(addon, 240), px(addon, 36), 12, px(addon, 38), 478, 38]);
  const old = loggedIn(ACTIONS_ENV + UNITS_ENV, { savedVariables: 'VanguardDB = { profiles = { Default = { ActionBars = { size = 36, layout = 2 }, DataBars = { width = 454, layout = 2 }, positions = { uf_player = { point = "BOTTOM", relPoint = "BOTTOM", x = -250, y = 180 } } } } }' });
  expect(sizes(old).slice(3, 5), "a profile that saved the old button size and bar width keeps them").toEqual([px(old, 36), 454]);
  expect(old.eval("return { ns.MoverPoint('uf_player') }"), "and a frame it moved stays put").toEqual(["BOTTOM", "BOTTOM", -250, 180]);
});
// Every status bar with a fill, by its fill texture: how many use each (a window meter, T.Meter, has its own flat look).
const BAR_MATERIALS = `local out = {}
  for _, w in ipairs(__wfgStub.frames) do
    local t = w.__kind == "StatusBar" and not ns.Theme.meters[w] and w.__barTexture and w.__barTexture.__texture
    if t then out[t] = (out[t] or 0) + 1 end
  end
  return out`;
it("one bar material (#234): every Vanguard bar on the whole HUD uses the theme's bar texture, and a new pick reaches them all", () => {
  const addon = wholeHud();
  const used = addon.eval(BAR_MATERIALS);
  expect([Object.keys(used), Object.values(used).reduce((a, b) => a + b, 0) > 20], "one texture, on every bar on screen (unit frames, raid tiles, cast bars, XP, ...)").toEqual([[addon.eval("return ns.Theme.BarTexture()")], true]);
  const soft = loggedIn(UI_ENV + ACTIONS_ENV + UNITS_ENV + RAID_ENV + SWING_ENV + TOOLS_ENV, { savedVariables: 'VanguardDB = { profiles = { Default = { theme = { barTexture = "soft" } } } }' });
  expect(Object.keys(soft.eval(BAR_MATERIALS)), "the Soft material on all of them").toEqual([soft.eval('return ns.Theme.Texture("BarSoft")')]);
});

it("setup layouts: each role sizes the frames its own way: a taller target for damage and more for tanking, a larger raid and smaller own frames for healing", () => {
  const addon = loggedIn(CLICK_LUA + UNITS_ENV + RAID_ENV, { firstRun: true });
  // The target frame's height (to the whole unit; it snaps to screen pixels), the player, target and raid scales, and the nameplates' buff row.
  const sizes = () => addon.eval("local f = ns.GetModule('UnitFrames').frames return { math.floor(f.target:GetHeight() + 0.5), f.player:GetScale(), f.target:GetScale(), Vanguard_RaidHolder:GetScale(), ns.Settings('Nameplates').buffs, ns.GetModule('RaidFrames').header:GetEffectiveScale() }");
  expect(sizes().slice(0, 4), "Vanguard's defaults").toEqual([36, 1, 1, 1]);
  addon.eval("ns.Setup.ApplyLayout('damage')");
  expect(sizes(), "damage: a taller target").toEqual([40, 1, 1, 1, 0, 1]);
  addon.eval("ns.Setup.ApplyLayout('tank')");
  expect(sizes(), "tanking: the tallest target and the Tank preset (buff rows on nameplates)").toEqual([44, 1, 1, 1, 3, 1]);
  addon.eval("ns.Setup.ApplyLayout('healing')");
  expect(sizes().slice(0, 4), "healing: the target back to 36, your frames smaller, the raid larger").toEqual([36, 0.9, 0.9, 1.15]);
  expect(sizes()[5], "the raid's tiles are drawn larger too (115%), not only its holder").toBe(1.15);
  expect(addon.eval("local RF = ns.GetModule('RaidFrames') return { RF.LookScale(25), RF.LookScale(40) }"), "the larger raid grows the grid up to 25 players; a 40 grid keeps its compact size").toEqual([1.15, 1]);
  addon.eval("ns.Setup.ApplyLayout('versus')");
  expect(sizes().slice(0, 4), "Versus deck after Healing (no role says healer): your frame and your target's one size and height again").toEqual([36, 1, 1, 1]);
  addon.eval("ns.Setup.ApplyLayout('classic')");
  expect(sizes().slice(0, 4), "Like the game's puts every size back").toEqual([36, 1, 1, 1]);
  setCombat(addon, true);
  addon.eval("ns.Setup.ApplyLayout('tank')");
  expect(sizes()[0], "in a fight the target frame waits").toBe(36);
  setCombat(addon, false);
  expect(sizes()[0], "and grows when it ends").toBe(44);
  const healer = loggedIn(CLICK_LUA + UNITS_ENV + RAID_ENV + "__wfgWorld.spec = 2 GetSpecializationRole = function() return 'HEALER' end", { firstRun: true });
  healer.eval("ns.Setup.ApplyLayout('versus')");
  expect(healer.eval("local f = ns.GetModule('UnitFrames').frames return { f.player:GetScale(), f.target:GetScale(), Vanguard_RaidHolder:GetScale(), VanguardDB.profiles.Default.positions.uf_player.scale == nil }"), "a healer's Versus deck: the raid larger, the duel frames one size").toEqual([1, 1, 1.15, true]);
  const bare = loggedIn(CLICK_LUA, { firstRun: true, savedVariables: "VanguardDB = { profiles = { Default = { modules = { UnitFrames = false } } } }" });
  bare.eval("ns.Setup.ApplyLayout('tank')");
  expect(bare.eval("return { VanguardDB.profiles.Default.UnitFrames.targetHeight, #ns.errors }"), "without unit frames built, the height is saved for later").toEqual([44, 0]);
});
it("setup layouts: Versus deck is your role's centered layout with the deck on; another layout takes it off", () => {
  const addon = loggedIn(CLICK_LUA + UNITS_ENV + RAID_ENV, { firstRun: true });
  expect(addon.eval('return __click("Versus deck")') && addon.eval("return Vanguard_Setup.pages.layout.hint:GetText()"), "picking it says what it does").toMatch(/crest between them/);
  setupClick(addon, "next");
  const deck = "return { ns.Settings('UnitFrames').deck, ns.GetModule('UnitFrames').deck:IsShown(), ns.Settings('RaidFrames').showPower }";
  expect(addon.eval(deck), "the deck on and shown, with the damage settings (no role says healer)").toEqual([true, true, false]);
  addon.eval("ns.Setup.ApplyLayout('classic')");
  expect(addon.eval(deck).slice(0, 2), "another layout takes the deck off").toEqual([false, false]);
  const healer = loggedIn(CLICK_LUA + UNITS_ENV + RAID_ENV + "__wfgWorld.spec = 2 GetSpecializationRole = function() return 'HEALER' end", { firstRun: true });
  healer.eval("ns.Setup.ApplyLayout('versus')");
  expect(healer.eval("return { ns.Settings('UnitFrames').deck, ns.Settings('RaidFrames').showPower, ns.ModuleEnabled('ClickCast') }"), "a healer: the deck with the Healing layout (its settings, click casting on)").toEqual([true, true, true]);
});
it("setup screen: opened again after a screen change, the rows name the screen now and Fit shows or hides with it", () => {
  const addon = loggedIn(ACTIONS_ENV + UNITS_ENV + RAID_ENV + CLICK_LUA + "__wfgStub.setScreen(1920, 1080)", { firstRun: true });
  setupClick(addon, "next");
  expect(screenPage(addon)[0], "16:9: your screen is 1080p, and Fit is not offered").toContain("1080p (1920 x 1080)  ·  your screen");
  expect(screenPage(addon)[0], "no Fit row on 16:9").toHaveLength(6);
  addon.eval("Vanguard_Setup:Hide() __wfgStub.setScreen(1229, 768)");
  addon.slash("setup");
  setupClick(addon, "next");
  const [labels] = screenPage(addon);
  expect(labels.filter((t) => t.includes("your screen")), "the mark moved off 1080p").not.toContain("1080p (1920 x 1080)  ·  your screen");
  expect(labels.slice(-2), "Fit now shows above Keep").toEqual(["Fit my screen: UI scale 90%  ·  suggested", "Keep my current sizes"]);
  addon.eval('__click("Pixel-perfect (sharpest)")');
  expect(screenPage(addon)[1], "Pixel-perfect's hint follows the screen now").toContain(`scale at ${addon.eval("return math.floor(ns.Setup.PresetScale(ns.Setup.PixelPreset()) * 100 + 0.5)")}%`);
  addon.eval("Vanguard_Setup:Hide() __wfgStub.setScreen(1920, 1080)");
  addon.slash("setup");
  setupClick(addon, "next");
  expect(screenPage(addon)[0], "back on 16:9 Fit hides again").toHaveLength(6);
  expect(addon.eval("local c = Vanguard_Setup.pages.screen.choices local keep = c[#c] local _, rel = keep:GetPoint() return rel == c[#c - 2]"), "Keep hangs under Pixel-perfect then").toBe(true);
});
it("setup layout: opened again with a group role set, the row for your role is the one marked", () => {
  const addon = loggedIn(CLICK_LUA, { firstRun: true });
  expect(addon.eval("return Vanguard_Setup.pages.layout.choices[3].text:GetText()"), "no role at first login").toBe("Centered: healing");
  addon.eval("Vanguard_Setup:Hide() __wfgWorld.units.player.role = 'HEALER'");
  addon.slash("setup");
  expect(addon.eval("return Vanguard_Setup.pages.layout.choices[3].text:GetText()"), "Healing now marked").toBe("Centered: healing  ·  your role");
});
