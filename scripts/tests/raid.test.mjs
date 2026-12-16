// raid: Vanguard's real Lua in the TEST-ONLY headless client (scripts/lib/lua-harness.mjs).

import { expect, it } from "vitest";
import { CLICK_LUA, ENGINE_ENV, expectErrors, HEALING_ENV, RAID_ENV, RISE, UNITS_ENV, chatHas, isTok, loggedIn, overlaps, raidButton, setCombat } from "./helpers.mjs";

it("a unit event reaches only the tile showing that unit", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV);
  addon.eval(`__spawn(1, "raid1") __spawn(2, "raid2") __spawn(3, "raid3")
    local RF = ns.GetModule("RaidFrames") local update, health, isUnit = RF.Update, RF.UpdateHealth, UnitIsUnit
    __updates, __asked = {}, 0
    RF.Update = function(b, ...) __updates[#__updates + 1] = b:GetName() return update(b, ...) end
    RF.UpdateHealth = function(b, ...) __updates[#__updates + 1] = b:GetName() return health(b, ...) end
    UnitIsUnit = function(a, b) if b ~= "target" and b ~= "player" then __asked = __asked + 1 end return isUnit(a, b) end`);
  addon.fire("UNIT_HEALTH", "raid3");
  expect(addon.eval("return { __updates, __asked }"), "one tile is updated, and the client is never asked which tile shows raid3").toEqual([["Vanguard_RaidUnitButton3"], 0]);
  expect(addon.eval("local s = Vanguard_RaidUnitButton3.unitEvents.__unitEvents return { s.UNIT_HEALTH[1], s.UNIT_POWER_UPDATE[1], s.UNIT_NAME_UPDATE[1] }"),
    "each tile asks the client for its own unit's events only").toEqual(["raid3", "raid3", "raid3"]);
  addon.eval("__updates = {}");
  addon.fire("UNIT_HEALTH", "nameplate1");
  expect(addon.eval("return #__updates"), "another unit's health reaches no tile").toBe(0);
  expect(addon.eval('local RF = ns.GetModule("RaidFrames") return RF.byUnit.player == Vanguard_RaidUnitButton2'), "the tile showing you is also found by player").toBe(true);
  addon.eval('__updates = {} Vanguard_RaidUnitButton3:SetAttribute("unit", "raid9")');
  addon.fire("UNIT_HEALTH", "raid3");
  expect(addon.eval('local RF = ns.GetModule("RaidFrames") return { RF.byUnit.raid3 == nil, RF.byUnit.raid9 == Vanguard_RaidUnitButton3, #__updates }'), "a roster change moves the tile to its new unit").toEqual([true, true, 1]);
  addon.eval('Vanguard_RaidUnitButton2:SetAttribute("unit", "raid1")');
  expect(addon.eval('local RF = ns.GetModule("RaidFrames") return RF.byUnit.player == nil'), "and the player entry goes when that tile shows someone else").toBe(true);
});

it("H75-f-1: the header setting a tile's unit to the one it already shows, for the same player, redraws nothing; a new unit or player redraws that tile", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + `
    __guid = { raid1 = "TEST-ONLY-1", raid2 = "TEST-ONLY-2" }
    UnitGUID = function(unit) return __guid[unit] end`);
  addon.eval(`__guid.raid3 = __wfgWorld.secret("TEST-ONLY-3")
    __spawn(1, "raid1") __spawn(2, "raid2") __spawn(3, "raid3")
    local RF = ns.GetModule("RaidFrames") local update = RF.Update
    __updates = {} RF.Update = function(b, ...) __updates[#__updates + 1] = b:GetName() return update(b, ...) end`);
  addon.eval('for i = 1, 3 do _G["Vanguard_RaidUnitButton" .. i]:SetAttribute("unit", "raid" .. i) end');
  expect(addon.eval("return __updates"), "the same tokens and players again: only the tile whose player the client hides redraws").toEqual(["Vanguard_RaidUnitButton3"]);
  addon.eval('__updates = {} __guid.raid1 = "TEST-ONLY-9" Vanguard_RaidUnitButton1:SetAttribute("unit", "raid1") Vanguard_RaidUnitButton2:SetAttribute("unit", "raid9")');
  expect(addon.eval("return __updates"), "a token handed to someone else, and a new token: those tiles, once each").toEqual(["Vanguard_RaidUnitButton1", "Vanguard_RaidUnitButton2"]);
});

it("H79-k-1: a header pass that leaves an empty tile empty redraws nothing; a tile that empties is let go of once", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + `
    __guid = { raid1 = "TEST-ONLY-1", raid2 = "TEST-ONLY-2", raid3 = "TEST-ONLY-3" }
    UnitGUID = function(unit) return __guid[unit] end`);
  addon.eval(`for i = 1, 3 do __spawn(i, "raid" .. i) end
    for i = 4, 40 do __spawn(i, nil) end
    local RF = ns.GetModule("RaidFrames") local update = RF.Update
    __updates = {} RF.Update = function(b, ...) __updates[#__updates + 1] = b:GetName() return update(b, ...) end`);
  const pass = 'for i = 1, 3 do _G["Vanguard_RaidUnitButton" .. i]:SetAttribute("unit", "raid" .. i) end for i = 4, 40 do _G["Vanguard_RaidUnitButton" .. i]:SetAttribute("unit", nil) end';
  addon.eval(pass);
  expect(addon.eval("return #__updates"), "the same tokens on 3 tiles and nil on 37 empty ones: no tile redraws").toBe(0);
  addon.eval('__updates = {} Vanguard_RaidUnitButton3:SetAttribute("unit", nil)');
  addon.eval(pass.replace("1, 3", "1, 2").replace("4, 40", "3, 40"));
  expect(addon.eval('return { __updates, ns.GetModule("RaidFrames").byUnit.raid3 == nil }'), "a tile that empties redraws once, then stays quiet").toEqual([["Vanguard_RaidUnitButton3"], true]);
});

it("a roster change that keeps every tile's unit still moves the player entry to the tile showing you", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV);
  addon.eval('__spawn(1, "raid1") __spawn(2, "raid2") __spawn(3, "raid3")');
  expect(addon.eval('return ns.GetModule("RaidFrames").byUnit.player == Vanguard_RaidUnitButton2')).toBe(true);
  // raid1 leaves: you become raid1, the old raid3 becomes raid2. No tile's unit attribute changes.
  addon.eval("local me, gone = __units.player, __units.raid3 __units.raid1, __units.raid2, __units.raid3 = me, gone, nil");
  addon.fire("GROUP_ROSTER_UPDATE");
  addon.update(0.05);
  const r = addon.eval(`local RF = ns.GetModule("RaidFrames")
    local s = Vanguard_RaidUnitButton2.unitEvents.__unitEvents.UNIT_HEALTH
    return { RF.byUnit.player == Vanguard_RaidUnitButton1, s[1], s[2] or "none" }`);
  expect(r, "player entry and player events follow you to the first tile").toEqual([true, "raid2", "none"]);
});

it("raid frames", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV);
  const h = addon.eval(`local h = Vanguard_Raid return { template = h:GetAttribute("template"), groupBy = h:GetAttribute("groupBy"),
    party = h:GetAttribute("showParty"), start = h:GetAttribute("startingIndex"), vis = h.__drivers["state-visibility"],
    init = h:GetAttribute("initialConfigFunction"), w = h:GetAttribute("vg-width") }`);
  expect(h.template === "SecureUnitButtonTemplate" && h.groupBy === "GROUP" && h.party === true && h.w === 100, "a secure group header, grouped by group, covering the party").toBeTruthy();
  expect(h.start === 1 && /\[group:raid\] show; \[group:party\] show; hide/.test(h.vis), "buttons are precreated, then the header shows in groups only").toBeTruthy();
  expect(/CallMethod\("initialConfigFunction"/.test(h.init) && /\*type2", "togglemenu"/.test(h.init), "each new button is sized, gets target/menu clicks, and is set up").toBeTruthy();
  addon.eval('__spawn(1, "raid1"); __spawn(2, "raid2"); __spawn(3, "raid3")');
  const tank = raidButton(addon, 1);
  expect(tank.hp === 300 && tank.max === 1000 && tank.name === "TEST-ONLY Tank" && /Icons\\RoleTank$/.test(tank.role), "health, name and a tank's shield").toBeTruthy();
  expect(tank.nameAfter && raidButton(addon, 3).role === false && raidButton(addon, 3).roleW === 1 && tank.roleW > 1, "no role, no mark: it narrows, so the name after it starts near the row's start").toBeTruthy();
  const soft = 0.78 * 0.7 + (0x13 / 255) * 0.3;
  expect(Math.abs(tank.color[0] - soft) < 1e-6, "class colors, softened into the panel color by default").toBeTruthy();
  expect(tank.status === "-700", "the second row shows missing health").toBeTruthy();
  expect(addon.eval("return Vanguard_RaidUnitButton1.name.__font[3]") === "OUTLINE", "names over the bar are outlined").toBeTruthy();
  expect(addon.eval("return Vanguard_RaidUnitButton1.power:IsShown()") === true, "a thin power bar along the bottom").toBeTruthy();
  expect([raidButton(addon, 3).down, raidButton(addon, 3).status], "offline players say so, whole in the middle of the tile, with no number").toEqual(["Offline", ""]);
  addon.eval("__units.raid3.dead = true");
  addon.fire("UNIT_HEALTH", "raid3");
  expect(raidButton(addon, 3).down, "H28-1-3: dead and then gone: Offline, as the game's raid frames say").toBe("Offline");
  expect(raidButton(addon, 2).status === "-100", "you, too, with your missing health").toBeTruthy();
  addon.eval("__units.raid1.hp = 900");
  addon.fire("UNIT_HEALTH", "raid1");
  expect(raidButton(addon, 1).hp === 900, "UNIT_HEALTH refreshes that member").toBeTruthy();
  addon.eval("__units.raid1.hp = 1000");
  addon.fire("UNIT_HEALTH", "raid1");
  expect(raidButton(addon, 1).status === "", "no text at full health").toBeTruthy();
  addon.eval("__units.raid1.hp = { __secret = true }");
  addon.fire("UNIT_HEALTH", "raid1");
  expect(addon.eval("return issecretvalue(Vanguard_RaidUnitButton1.status:GetText())"), "with secret health the client's own missing-health text goes on the tile, secret").toBe(true);
  // In combat the client's shortened health text is a secret string, and comparing
  // it errors. Raid frames must decide Dead/Offline without reading that text.
  addon.eval(`__healthTextCalls = 0
    local UF = ns.GetModule("UnitFrames") local text = UF.HealthText
    UF.HealthText = function(...) __healthTextCalls = __healthTextCalls + 1 return text(...) end`);
  addon.fire("UNIT_HEALTH", "raid1");
  expect(addon.eval("return __healthTextCalls") === 0, "raid frames never compare the (possibly secret) health text").toBeTruthy();
  expect(addon.eval("return Vanguard_RaidUnitButton1.down") === false, "secret health is not Dead or Offline").toBeTruthy();
  addon.eval("__units.raid1.hp = 900; AbbreviateNumbers = nil");
  addon.fire("UNIT_HEALTH", "raid1");
  expect(raidButton(addon, 1).status === "-100", "plain numbers without the client's formatter").toBeTruthy();
  addon.eval('local s = VanguardDB.profiles.Default.RaidFrames s.look = "class" s.showPower = false ns.GetModule("RaidFrames").UpdateAll()');
  expect(raidButton(addon, 1).color[0] === 0.78 && addon.eval("return Vanguard_RaidUnitButton1.power:IsShown()") === false, "bright class colors and no power bar, by choice").toBeTruthy();
  addon.eval("__units.player.hp = 100");
  addon.fire("UNIT_HEALTH", "player");
  expect(raidButton(addon, 2).hp === 100, "an event for you updates your raid button too").toBeTruthy();
  expect(addon.eval("return CompactRaidFrameContainer:GetParent():IsShown()") === false, "the default raid frames are hidden").toBeTruthy();
  expect(addon.eval("return Vanguard_party1") === null, "UnitFrames doesn't build party frames the raid frames cover").toBeTruthy();
  expect(addon.eval("local out = {} for _, m in ipairs(ns.MoverList()) do out[m.key] = true end return out.raid") === true, "the raid frames are movable").toBeTruthy();
});

it("a new tile size applies at once: the tiles, the header's attributes, the holder and the texts follow, out of combat", () => {
  const addon = loggedIn("C_Timer = nil " + UNITS_ENV + RAID_ENV);
  addon.eval('__spawn(1, "raid1")');
  // Tile 1's size, its name's right stop, the header's size attributes and the holder's size.
  const look = () => addon.eval(`local b, h = Vanguard_RaidUnitButton1, Vanguard_Raid
    return { b:GetWidth(), b:GetHeight(), b.name.__points.TOPRIGHT.x, h:GetAttribute("vg-width"), h:GetAttribute("vg-height"), Vanguard_RaidHolder:GetWidth(), Vanguard_RaidHolder:GetHeight() }`);
  const before = look();
  addon.eval(`ns.GetModule("RaidFrames").settings.width = 72 ns.GetModule("RaidFrames").ApplySize()`);
  const after = look();
  expect([after[0], after[3], after[5]], "the tile, the header's attribute and the holder are 72 wide").toEqual([72, 72, 72]);
  expect(after[2] < before[2], "the name stops sooner").toBe(true);
  addon.eval('ns.GetModule("RaidFrames").settings.height = 56 ns.GetModule("RaidFrames").ApplySize()');
  expect(look().slice(1, 2).concat(look()[4]), "the tile and the header's attribute are 56 tall").toEqual([56, 56]);
  setCombat(addon, true);
  addon.eval('ns.GetModule("RaidFrames").settings.width = 90 ns.GetModule("RaidFrames").ApplySize()');
  expect(look()[0], "in combat the tile keeps its width").toBe(72);
  setCombat(addon, false);
  expect(look()[0], "when the fight ends it takes the new width").toBe(90);
  expect(addon.eval("return #ns.errors"), "no error").toBe(0);
});

it("a 25 or 40 raid at its default spot on a 1365 x 768 UI clears the roll tracker at its tallest", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + "__wfgStub.setScreen(1365, 768) __members = 0 GetNumGroupMembers = function() return __members end");
  // The roll tracker with all R.LINES lines, growing up from its default spot.
  addon.eval("local R = ns.GetModule('Rolls') Vanguard_Rolls:SetHeight(R.LINES * R.LINE + 2 * R.PAD)");
  // A frame's edges on the screen.
  const rect = (name) => addon.eval(`local f = ${name} return { l = f:GetLeft(), b = f:GetBottom(), r = f:GetRight(), t = f:GetTop() }`);
  for (const n of [25, 40]) {
    addon.eval(`__members = ${n}`);
    addon.fire("GROUP_ROSTER_UPDATE");
    // The grid: groups of five as rows stacked up from the holder's left, at the compact scale.
    const { l, b } = rect("Vanguard_RaidHolder");
    const [w, h, sp, scale] = addon.eval(`local s = ns.GetModule('RaidFrames').settings return { s.width, s.height, s.spacing, ns.GetModule('RaidFrames').Scale(${n}) }`);
    const grid = { l, b, r: l + (5 * (w + sp) - sp) * scale, t: b + ((n / 5) * (h + sp) - sp) * scale };
    expect(overlaps(grid, rect("Vanguard_Rolls")), `${n} players`).toBe(false);
  }
});

it("raid frames: growing the grid within one spot (25 to 40) works the tiles' borders and health inset out again for the new scale", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + "__members = 0 GetNumGroupMembers = function() return __members end");
  addon.eval(`__spawn(1, "raid1")`);
  addon.eval("__rescales = 0 local rescale = ns.Theme.Rescale ns.Theme.Rescale = function(...) __rescales = __rescales + 1 return rescale(...) end");
  // The first tile's health inset against the screen pixel at its scale now: [offset, one pixel].
  const inset = () => addon.eval("local b = Vanguard_RaidUnitButton1 local _, _, _, x = b.health:GetPoint(1) return { math.abs(x), ns.Theme.Pixel(b) }");
  // The group grows (or shrinks) to n players, with the repaint count started again.
  const grow = (n) => {
    addon.eval(`__members, __rescales = ${n}, 0`);
    addon.fire("GROUP_ROSTER_UPDATE");
    addon.update(0);
  };
  grow(25);
  grow(40);
  const [x, pixel] = inset();
  expect([addon.eval("return Vanguard_Raid:GetScale()"), x, addon.eval("return __rescales")], "25 to 40 at one spot: scaled, the inset one screen pixel, pixel sizes worked out again once").toEqual([0.72, pixel, 1]);
  grow(40);
  expect(addon.eval("return __rescales"), "a roster change that leaves the scale alone repaints nothing").toBe(0);
});

// TEST-ONLY: a debuff on raid1, so its tile's debuff row dresses an icon.
const ONE_DEBUFF_ENV = `
  __auras = { raid1 = { ["HARMFUL|!RAID"] = { { icon = "TEST-ONLY-BOSS", auraInstanceID = 22 } } } }
  C_UnitAuras = { GetAuraDataByIndex = function(unit, i, filter) return ((__auras[unit] or {})[filter] or {})[i] end }
`;
it("raid frames: a new grid scale places the role-mark and status-mark shadows and the aura icons' insets again, on its pixel", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + ENGINE_ENV + ONE_DEBUFF_ENV + "__members = 0 GetNumGroupMembers = function() return __members end");
  addon.eval(`__spawn(1, "raid1")`);
  // Each pixel-sized offset on tile 1 over one screen pixel at its scale now: the role shadow from the role mark,
  // the ready-check and leader shadows from their marks, and the debuff icon's inset in its button.
  const offsets = () => addon.eval(`local b = Vanguard_RaidUnitButton1 local px = ns.Theme.Pixel(b)
    local function x(t) local _, _, _, ox = t:GetPoint(1) return ox end
    local icon = b.debuffRow.frame.__groups[2].buttons[1].__icon
    local function ratio(v) return math.floor(v / px * 100 + 0.5) / 100 end
    return { ratio(x(b.roleShadow) - x(b.role)), ratio(x(b.ready.shadow)), ratio(x(b.leader.shadow)), ratio(icon.__points.TOPLEFT.x) }`);
  expect(offsets(), "built: each one pixel").toEqual([1, 1, 1, 1]);
  for (const n of [25, 40]) {
    addon.eval(`__members = ${n}`);
    addon.fire("GROUP_ROSTER_UPDATE");
    addon.update(0);
    addon.update(0); // the fit on the first frame, the icons' insets worked out for its scale on the next
    expect(offsets(), `${n} players, the grid drawn smaller: each still one pixel at the new scale`).toEqual([1, 1, 1, 1]);
  }
  expect(addon.eval("return Vanguard_Raid:GetScale()"), "drawn at the 40-player size").toBe(0.72);
});

it("H47-7-103: the preview slides the options window clear of the sample tiles, and the window comes back when it stops", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + "__wfgStub.setScreen(1920, 1080)");
  addon.slash("");
  // The options window and the preview overlap on screen (their rects, in screen units).
  const covered = () => addon.eval(`local a, b = Vanguard_Options, Vanguard_RaidPreview
    local sa, sb = a:GetEffectiveScale(), b:GetEffectiveScale()
    return a:GetLeft() * sa < b:GetRight() * sb and b:GetLeft() * sb < a:GetRight() * sa and a:GetBottom() * sa < b:GetTop() * sb and b:GetBottom() * sb < a:GetTop() * sa`);
  // The options window's left edge.
  const left = () => addon.eval("return Vanguard_Options:GetLeft()");
  const before = left();
  addon.slash("preview 5");
  expect([covered(), left() !== before], "the window moved off the party preview").toEqual([false, true]);
  addon.slash("preview off");
  expect(left(), "and is back where it was").toBe(before);
  addon.slash("preview 10");
  addon.slash("preview 40");
  expect(covered(), "a 40 preview is clear of it too").toBe(false);
  addon.eval("local w = Vanguard_Options w:ClearAllPoints() w:SetPoint('TOPRIGHT', UIParent, 'TOPRIGHT', 0, 0)");
  const placed = left();
  addon.slash("preview 25");
  expect(left(), "a window the player already moved clear is left alone").toBe(placed);
});

// The words the Raid frames page's "Preview with sample players" row shows now (its dropdown's text).
const previewRow = (addon) => addon.eval(`for _, w in ipairs(__wfgStub.frames) do
  if w.caption == "Preview with sample players" and w.dropdown then return w.dropdown.text:GetText() end
end return "nofind"`);

it("H55-62 the Preview row follows the preview when joining a group or combat ends it, and when a command sets it", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + CLICK_LUA + "__grouped = false IsInGroup = function() return __grouped end");
  addon.slash("");
  addon.eval('ns.Options.Show("raid")');
  addon.slash("preview 10");
  expect(previewRow(addon), "a command sets it: the row follows").toBe("Raid (10)");
  addon.eval("__grouped = true");
  addon.fire("GROUP_ROSTER_UPDATE");
  expect([previewRow(addon), addon.eval("return ns.RaidPreview.size")], "joining a group ends it and the row says Off").toEqual(["Off", 0]);
  addon.eval("__grouped = false");
  addon.eval("ns.RaidPreview.Set(25)");
  expect(previewRow(addon), "RP.Set itself refreshes the row").toBe("Raid (25)");
  addon.world.combat(true);
  expect([previewRow(addon), addon.eval("return ns.RaidPreview.size")], "combat starting ends it and the row says Off").toEqual(["Off", 0]);
});

it("raid preview: stepping from 25 to 40 sample players works the tiles' borders out again for the new scale, once", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + CLICK_LUA);
  addon.slash("preview 25");
  addon.eval("__rescales = 0 local rescale = ns.Theme.Rescale ns.Theme.Rescale = function(...) __rescales = __rescales + 1 return rescale(...) end");
  addon.slash("preview 40");
  expect([addon.eval("return Vanguard_RaidPreview:GetScale()"), addon.eval("return __rescales")], "scaled to 72% and pixel sizes worked out again").toEqual([0.72, 1]);
  addon.slash("preview 40");
  expect(addon.eval("return __rescales"), "drawn again at the same scale, nothing more").toBe(1);
});

// The raid preview's scale, opacity, left edge and the raid mover's default spot.
const previewLook = (addon) => addon.eval("local p = Vanguard_RaidPreview return { p:GetScale(), p:GetAlpha(), p:GetLeft(), ns.GetModule('RaidFrames').spot }");

it("raid preview: it follows the raid mover's scale, opacity and reset, and a loading screen, and keeps the big raid's spot", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + CLICK_LUA);
  addon.slash("preview 40");
  const [scale, alpha, left, spot] = previewLook(addon);
  addon.eval("ns.SetMoverScale('raid', 0.5) ns.SetMoverAlpha('raid', 0.5)");
  const look = previewLook(addon);
  expect([look[0], look[1], look[3]], "scale and opacity reach the preview; the spot stays the big raid's").toEqual([scale * 0.5, 0.5, spot]);
  addon.eval("ns.ResetMovers('raid')");
  expect([previewLook(addon)[0], previewLook(addon)[3]], "reset puts the look back and keeps the big raid's spot").toEqual([scale, spot]);
  addon.fire("PLAYER_ENTERING_WORLD");
  expect([previewLook(addon)[2], previewLook(addon)[3]], "a loading screen does not move the preview to the 5-player spot").toEqual([left, spot]);
  addon.slash("preview off");
  expect(addon.eval("return ns.GetModule('RaidFrames').spot"), "stopping puts the real grid's spot back").not.toBe(spot);
  expect(alpha, "full opacity to begin with").toBe(1);
});

it("raid role mark: a hidden role shows no mark, no role call or NONE shows none, a healer gets the cross", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV);
  // The role mark RaidFrames gives raid1 after setup: [there is an icon, its color].
  const mark = (setup) => addon.eval(`local RF = ns.GetModule("RaidFrames") ${setup} local icon, color = RF.RoleMark("raid1") return { icon ~= nil, color }`);
  expect(mark('UnitGroupRolesAssigned = function() return __wfgWorld.secret() end'), "a hidden role: no mark").toEqual([false]);
  expect(mark('UnitGroupRolesAssigned = nil'), "a client without the call: no mark").toEqual([false]);
  expect(mark('UnitGroupRolesAssigned = function() return "NONE" end'), "no role: no mark").toEqual([false]);
  expect(mark('UnitGroupRolesAssigned = function() return "HEALER" end'), "a healer: the cross, in the plain text color").toEqual([true, "text2"]);
  expect(addon.eval("return #ns.errors"), "nothing errors").toBe(0);
});

// The raid header's layout now: { point, groupBy, grouping order, holder width, modules waiting for a reload }.
const gridLayout = (addon) => addon.eval(`local h = Vanguard_Raid return { h:GetAttribute("point"), h:GetAttribute("groupBy"), h:GetAttribute("groupingOrder"), Vanguard_RaidHolder:GetWidth(), #ns.Options.ReloadWaiting() }`);

// Runs the setter of the Raid frames page's row `label` with a Lua value, as its control would.
const setRaidRow = (addon, label, lua) => addon.eval(`for _, p in ipairs(ns.Options.PAGES) do if p.key == "raid" then for _, r in ipairs(p.rows()) do
  if r[2] == ${JSON.stringify(label)} then local i = #r while type(r[i]) ~= "function" do i = i - 1 end r[i](${lua}) end end end end`);

it("H45-5-53 raid frames: Groups as and Sort by role lay the grid out at once, out of combat, with no reload", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV);
  const before = gridLayout(addon);
  setRaidRow(addon, "Groups as", '"rows"');
  const rows = gridLayout(addon);
  expect([rows[0], rows[1], rows[4]], "rows: the point changes, no reload waited for").toEqual(["LEFT", "GROUP", 0]);
  expect(rows[3], "the holder is one group wide").toBeGreaterThan(before[3]);
  setRaidRow(addon, "Sort by role (tanks, healers, damage)", "true");
  expect([gridLayout(addon).slice(1, 3), gridLayout(addon)[4]], "grouped by role").toEqual([["ASSIGNEDROLE", "TANK,HEALER,DAMAGER,NONE"], 0]);
  setRaidRow(addon, "Groups as", '"columns"');
  expect(gridLayout(addon)[0], "back to columns").toBe(before[0]);
});

it("H45-5-53 raid frames: in a fight the new layout waits for the fight to end", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV);
  const before = gridLayout(addon);
  setCombat(addon, true);
  setRaidRow(addon, "Groups as", '"rows"');
  expect(gridLayout(addon).slice(0, 4), "nothing is laid out in the fight").toEqual(before.slice(0, 4));
  setCombat(addon, false);
  expect(gridLayout(addon)[0], "laid out when the fight ends").toBe("LEFT");
});

// TEST-ONLY: the client's group header, which the harness lacks (SecureGroupHeaderTemplate is a bare frame there). __anchor
// ports the anchoring half of configureChildren (/home/user/blizz/forever/Interface/AddOns/Blizzard_RestrictedAddOnEnvironment/
// SecureGroupHeaders.lua 133-260; live is the same): it calls SetPoint on every shown tile, which adds a point name beside
// the ones a tile holds, and ClearAllPoints only on the tiles past the count. The header runs it on every attribute change and
// roster event while visible (lines 60-73), so the port runs per attribute change too. Sorting and the header's size are left out.
const HEADER_PORT = `
  local OPPOSITE = { TOP = { "BOTTOM", 0, -1 }, BOTTOM = { "TOP", 0, 1 }, LEFT = { "RIGHT", 1, 0 }, RIGHT = { "LEFT", -1, 0 } }
  local function tile(i) return _G["Vanguard_RaidUnitButton" .. i] end
  function __anchor(h)
    local point, columnPoint = h:GetAttribute("point") or "TOP", nil
    local rel, xm, ym = unpack(OPPOSITE[point])
    local perColumn, columns = h:GetAttribute("unitsPerColumn"), 1
    if perColumn and __members > perColumn then columns = math.min(math.ceil(__members / perColumn), h:GetAttribute("maxColumns") or 1) else perColumn = __members end
    if columns > 1 then columnPoint = h:GetAttribute("columnAnchorPoint") end
    local columnRel, cxm, cym = unpack(OPPOSITE[columnPoint or "TOP"])
    local spacing, last = h:GetAttribute("columnSpacing") or 0, math.min(perColumn * columns, __members)
    for i = 1, last do
      local b, inColumn = tile(i), (i - 1) % perColumn + 1
      if i == 1 then
        b:SetPoint(point, h, point, 0, 0)
        if columnPoint then b:SetPoint(columnPoint, h, columnPoint, 0, 0) end
      elseif inColumn == 1 then
        b:SetPoint(columnPoint, tile(i - perColumn), columnRel, cxm * spacing, cym * spacing)
      else
        b:SetPoint(point, tile(i - 1), rel, math.abs(xm) * (h:GetAttribute("xOffset") or 0), math.abs(ym) * (h:GetAttribute("yOffset") or 0))
      end
    end
    local i = last + 1
    while tile(i) do tile(i):ClearAllPoints() i = i + 1 end
  end
  -- Tile i's anchors as "POINT>tile.RELPOINT" (the header as 0), sorted.
  function __anchors(i)
    local out = {}
    for p, a in pairs(tile(i).__points) do out[#out + 1] = p .. ">" .. (a.rel == Vanguard_Raid and "0" or a.rel:GetName():match("%d+$")) .. "." .. a.relPoint end
    table.sort(out)
    return out
  end
`;

// A group of n with 12 tiles made, laid out by the ported header, which listens as the client's does.
const headerGrid = (n) => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + `__members = ${n} GetNumGroupMembers = function() return __members end
    for i = 4, 12 do __units["raid" .. i] = { name = "TEST-ONLY M" .. i, hp = 500, maxhp = 1000, power = 0, maxpower = 0, ptype = "MANA", player = true, class = "MAGE" } end`);
  addon.eval(`${HEADER_PORT}
    for i = 1, 12 do __spawn(i, "raid" .. i):ClearAllPoints() end
    Vanguard_Raid:HookScript("OnAttributeChanged", function(self) if self:IsVisible() then __anchor(self) end end)
    __blocked = 0 ns.On("ADDON_ACTION_BLOCKED", function() __blocked = __blocked + 1 end)`);
  rosterBecomes(addon, n);
  return addon;
};

// The roster becomes n: the client's header re-anchors on the event (not in a fight), then Vanguard hears it.
function rosterBecomes(addon, n) {
  addon.eval(`__members = ${n} if not __wfgStub.inCombat then __anchor(Vanguard_Raid) end`);
  addon.fire("GROUP_ROSTER_UPDATE");
  addon.update(0.016);
}

// The anchors of the first tile, the second in its group, the next group's first and the third group's first.
const tileAnchors = (addon) => [1, 2, 6, 11].map((i) => addon.eval(`return __anchors(${i})`));

it("H46-17-1 raid frames: a raid growing past 10 and back to 10 anchors every tile in the new direction only", () => {
  const addon = headerGrid(10);
  rosterBecomes(addon, 11);
  expect(addon.eval("return __anchors(2)"), "rows: tile 2 sits right of tile 1, with no column anchor left on it").toEqual(["LEFT>1.RIGHT"]);
  expect(tileAnchors(addon), "the grown grid is anchored as one that started with 11").toEqual(tileAnchors(headerGrid(11)));
  rosterBecomes(addon, 10);
  expect(tileAnchors(addon), "back to columns: anchored as one that started with 10").toEqual(tileAnchors(headerGrid(10)));
  expect(addon.eval("return #ns.errors"), "nothing errors").toBe(0);
});

it("H46-17-1 raid frames: Groups as rows in a party, then Sort by role, leave each tile one anchor", () => {
  const addon = headerGrid(5);
  setRaidRow(addon, "Groups as", '"rows"');
  addon.update(0.016);
  expect(addon.eval("return { __anchors(1), __anchors(2) }"), "rows: tile 1 on the header's left, tile 2 right of it").toEqual([["LEFT>0.LEFT"], ["LEFT>1.RIGHT"]]);
  setRaidRow(addon, "Sort by role (tanks, healers, damage)", "true");
  addon.update(0.016);
  expect(addon.eval("return { __anchors(1), __anchors(2), Vanguard_Raid:GetAttribute('groupBy') }"), "sorted by role, the same direction: anchors kept").toEqual([["LEFT>0.LEFT"], ["LEFT>1.RIGHT"], "ASSIGNEDROLE"]);
  setRaidRow(addon, "Groups as", '"columns"');
  addon.update(0.016);
  expect(addon.eval("return __anchors(2)"), "columns again: tile 2 above tile 1").toEqual(["BOTTOM>1.TOP"]);
});

it("H46-17-1 raid frames: a raid growing past 10 in a fight touches no tile until the fight ends", () => {
  const addon = headerGrid(10);
  const columns = tileAnchors(addon);
  setCombat(addon, true);
  rosterBecomes(addon, 11);
  expect(tileAnchors(addon), "in the fight the tiles keep their columns' anchors").toEqual(columns);
  setCombat(addon, false);
  addon.update(0.016);
  expect(tileAnchors(addon), "after it, anchored as a grid that started with 11").toEqual(tileAnchors(headerGrid(11)));
  expect(addon.eval("return { __blocked, #ns.errors }"), "nothing blocked, nothing errors").toEqual([0, 0]);
});

it("H45-5-52 raid frames: a saved tile width, height or spacing outside the sliders' limits is dropped at login and in an import", () => {
  for (const field of ["width = 0", "height = 0", "height = -40", "width = 0/0", "height = 1/0", "spacing = -500", "width = 100000", "height = 4", "width = '5'"]) {
    const addon = loggedIn(UNITS_ENV + RAID_ENV, { savedVariables: `VanguardDB.profiles = { Default = { RaidFrames = { ${field} } } }\n` });
    addon.eval('__spawn(1, "raid1")');
    expect(addon.eval('local b, s = Vanguard_RaidUnitButton1, ns.GetModule("RaidFrames").settings return { b:GetWidth(), b:GetHeight(), s.spacing, #ns.errors }'), `${field}: the defaults fill in`).toEqual([100, 48, 4, 0]);
    const kept = addon.eval(`local kind, data = ns.ReadPayload("parts", { format = ns.PROFILE_FORMAT, RaidFrames = { ${field} } })
      local r = data.RaidFrames return { kind, r.width == nil, r.height == nil, r.spacing == nil }`);
    expect([kept[0], kept.slice(1).includes(true)], `${field}: an import is read and its bad value dropped`).toEqual(["parts", true]);
  }
  const inside = loggedIn(UNITS_ENV + RAID_ENV, { savedVariables: 'VanguardDB.profiles = { Default = { RaidFrames = { width = 72, height = 56, spacing = 10 } } }\n' });
  expect(inside.eval('local s = ns.GetModule("RaidFrames").settings return { s.width, s.height, s.spacing }'), "the limits themselves stay").toEqual([72, 56, 10]);
});

it("H45-5-52 raid frames: an imported width that is out of range is cleaned, and the sliders read the module's limits", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV);
  const cleaned = addon.eval(`local _, data = ns.ReadPayload("parts", { format = ns.PROFILE_FORMAT, RaidFrames = { width = 100000, height = 40, spacing = 0/0 } })
    local r = data.RaidFrames return { r.width == nil, r.height, r.spacing == nil }`);
  expect(cleaned, "width and spacing dropped, a height inside the range kept").toEqual([true, 40, true]);
  const ranges = addon.eval(`local out = {} for _, p in ipairs(ns.Options.PAGES) do if p.key == "raid" then for _, r in ipairs(p.rows()) do
    if r[2] == "Width" or r[2] == "Height" then out[#out + 1] = { r[3].min, r[3].max, r[3].step } end end end end return out`);
  expect(ranges, "Width 72 to 120, Height 36 to 56, in steps of 2").toEqual([[72, 120, 2], [36, 56, 2]]);
});

it("raid frames: a dark style chosen before 'look' carries over", () => {
  const sv = 'VanguardDB = { profiles = { Default = { RaidFrames = { style = "dark" } } }, chars = {} }';
  const addon = loggedIn(UNITS_ENV + RAID_ENV, { savedVariables: sv });
  const s = addon.eval("return VanguardDB.profiles.Default.RaidFrames");
  expect(s.look === "dark" && s.style == null, "style = dark becomes look = dark, and the old key goes").toBeTruthy();
});

// The tank's tile: its class pill (shown, color, width in screen pixels) and its
// status text (font size in tile units, size on screen, justification, text).
const TILE_LOOK = `local b = Vanguard_RaidUnitButton1 local t, fs = b.topLine, b.status local _, size = fs:GetFont()
  return { line = t:IsShown(), color = t.__vertexColor or false, px = t:GetWidth() / ns.Theme.Pixel(b), size = size,
    onScreen = size * b:GetEffectiveScale() / UIParent:GetEffectiveScale(), justify = fs.__justifyH, text = fs:GetText() }`;

it("raid tiles: a class-colored pill in the softened look, and missing health that stays readable on a 40-player grid", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + "__members = 5 GetNumGroupMembers = function() return __members end");
  addon.eval('__spawn(1, "raid1") __spawn(3, "raid3")');
  // The tank's tile now (TILE_LOOK).
  const tile = () => addon.eval(TILE_LOOK);
  // A number to three places, for sizes worked out in fractions of a pixel.
  const r3 = (n) => Math.round(n * 1000) / 1000;
  let t = tile();
  expect([t.line, t.color, t.px >= 2], "the softened look: a pill of at least 2 px in the tank's own (unsoftened) class color").toEqual([true, [0.78, 0.61, 0.43, 1], true]);
  const pill = addon.frame("Vanguard_RaidUnitButton1.topLine").rect, bar = addon.frame("Vanguard_RaidUnitButton1.health").rect;
  expect([pill.left, pill.top, pill.height], "down the health bar's left edge, its whole height").toEqual([bar.left, bar.top, bar.height]);
  expect(addon.eval("local t = Vanguard_RaidUnitButton1.topLine return { t:GetParent() == Vanguard_RaidUnitButton1.health, t.__layer, t.__sublevel }"),
    "on the health bar, one sublevel under the aggro strip").toEqual([true, "OVERLAY", -1]);
  expect([t.size, t.justify, t.text], "a 10-player grid: the missing health at its usual size, under the name").toEqual([10, "CENTER", "-700"]);
  // The grid fitted to n players: the status size in tile units and on screen, its justification, whether the pill is 2 px or more.
  const fit = (n) => { addon.eval(`__members = ${n}`); addon.fire("GROUP_ROSTER_UPDATE"); addon.update(0); t = tile(); return [r3(t.size), r3(t.onScreen), t.justify, t.px >= 2]; };
  expect(fit(25), "25 players (drawn at 80%): 10 px on screen, the floor (#258), beside the name, the pill still 2 px or more").toEqual([12.5, 10, "RIGHT", true]);
  expect(fit(40), "40 players (drawn at 72%): still 10 px on screen").toEqual([13.889, 10, "RIGHT", true]);
  expect(t.text, "with the missing health in it").toBe("-700");
  setCombat(addon, true);
  addon.eval("ns.Theme.Settings().textScale = 1.2 ns.Theme.Refresh() __units.raid1.hp = { __secret = true }");
  addon.fire("UNIT_HEALTH", "raid1");
  t = tile();
  expect([r3(t.size), t.text], "a text size change in a fight keeps the size until the fight ends; hidden health goes on as the client's secret text").toEqual([13.889, { __secret: true }]);
  setCombat(addon, false);
  expect(r3(tile().onScreen), "then the text size applies (the smallest text is 12 at 120%)").toBe(12);
  addon.eval("ns.Theme.Settings().textScale = 1 ns.Theme.Refresh()");
  expect(fit(10).slice(0, 3), "back to 10 players: full size again").toEqual([10, 10, "CENTER"]);
  for (const look of ["dark", "class"]) {
    addon.eval(`VanguardDB.profiles.Default.RaidFrames.look = "${look}" ns.GetModule("RaidFrames").UpdateAll()`);
    expect(tile().line, `no top line in the ${look} look`).toBe(false);
  }
  const tall = loggedIn(UNITS_ENV + RAID_ENV, { savedVariables: "VanguardDB = { profiles = { Default = { RaidFrames = { height = 56 } } } }" });
  tall.eval('__spawn(1, "raid1")');
  expect(tall.eval(TILE_LOOK).size, "a taller tile: bigger missing-health text").toBe(12);
  const short = loggedIn(UNITS_ENV + RAID_ENV, { savedVariables: "VanguardDB = { profiles = { Default = { RaidFrames = { height = 36 } } } }" });
  short.eval('__spawn(1, "raid1")');
  expect(short.eval(TILE_LOOK).size, "a shorter one: never under the smallest text (10, #258)").toBe(10);
});

// TEST-ONLY: a client whose secure snippets fail to compile (the probe's call throws).
const NO_SNIPPETS = 'SecureHandlerExecute = function() error("TEST-ONLY: snippets do not compile") end\n';

// A raid button made the way the header would on a client without snippets (no init call).
const headerMakes = (addon, i, unit) => addon.eval(`local b = CreateFrame("Button", "Vanguard_RaidUnitButton${i}", Vanguard_Raid, "SecureUnitButtonTemplate") b:SetAttribute("unit", "${unit}") return b:GetName()`);

it("raid frames without secure snippets: the header copies the clicks; buttons are sized and set up out of combat", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + NO_SNIPPETS);
  expect(addon.eval("local h = Vanguard_Raid return { h:GetAttribute('initialConfigFunction') == nil, h:GetAttribute('_initialAttributeNames'), h:GetAttribute('_initialAttribute-*type1'), h:GetAttribute('_initialAttribute-*type2') }"),
    "no init snippet; the header's own attribute copy carries the clicks").toEqual([true, "*type1,*type2", "target", "togglemenu"]);
  headerMakes(addon, 1, "raid1");
  addon.eval('CreateFrame("Frame", "TESTONLY_NotAButton", Vanguard_Raid)');
  setCombat(addon, true);
  addon.fire("GROUP_ROSTER_UPDATE");
  expect(addon.eval("return Vanguard_RaidUnitButton1.vgHeaderSetup == nil"), "in a fight the new button waits").toBe(true);
  setCombat(addon, false);
  const w = addon.eval('return ns.Settings("RaidFrames").width'), h = addon.eval('return ns.Settings("RaidFrames").height');
  expect(addon.eval("local b = Vanguard_RaidUnitButton1 return { b:GetWidth(), b:GetHeight(), b:GetAttribute('*type1'), b:GetAttribute('*type2'), b.health ~= nil }"),
    "after it, the button has its size, its clicks and the raid tile setup").toEqual([w, h, "target", "togglemenu", true]);
  expect(raidButton(addon, 1).name, "and shows its unit").toBe("TEST-ONLY Tank");
  expect(addon.eval("return TESTONLY_NotAButton.vgHeaderSetup == nil"), "a child that is not a unit button is left alone").toBe(true);
  addon.eval('__setups = 0 local RF = ns.GetModule("RaidFrames") local s = RF.Setup RF.Setup = function(...) __setups = __setups + 1 return s(...) end RF.SetupButtons()');
  expect(addon.eval("return __setups"), "a button is set up once").toBe(0);
});

it("raid frames with secure snippets keep the init snippet", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV);
  expect(addon.eval('local h = Vanguard_Raid return { h:GetAttribute("initialConfigFunction") == ns.GetModule("RaidFrames").INIT, h:GetAttribute("_initialAttributeNames") == nil }'),
    "the snippet, and no attribute copy").toEqual([true, true]);
  headerMakes(addon, 1, "raid1");
  addon.fire("GROUP_ROSTER_UPDATE");
  expect(addon.eval("return Vanguard_RaidUnitButton1.vgHeaderSetup == nil"), "the module leaves set-up to the snippet").toBe(true);
});

// TEST-ONLY: logs what the raid header is told, in order (its attributes, the visibility driver, Show); the driver hides the header, as it does for a player who is not in a group.
const HEADER_LOG = `__log = {}
  local create, drive = CreateFrame, RegisterAttributeDriver
  CreateFrame = function(kind, name, ...)
    local f = create(kind, name, ...)
    if name == "Vanguard_Raid" then
      local set, show = f.SetAttribute, f.Show
      f.SetAttribute = function(self, k, v) __log[#__log + 1] = k .. "=" .. tostring(v) return set(self, k, v) end
      f.Show = function(self) __log[#__log + 1] = "show" return show(self) end
    end
    return f
  end
  RegisterAttributeDriver = function(f, attr, v)
    if f:GetName() == "Vanguard_Raid" then __log[#__log + 1] = "driver " .. attr f:Hide() end
    return drive(f, attr, v)
  end
  __wfgStub.transparent[CreateFrame] = true
`;

// The header's log split at its first Show: what came before, what came after, and how many Shows there were.
const splitAtShow = (addon) => {
  const log = addon.eval("return __log");
  const first = log.indexOf("show");
  return { before: log.slice(0, first), after: log.slice(first), shows: log.filter((entry) => entry === "show").length };
};

it("the raid header is configured before the first precreate shows it, and stays hidden if the driver hid it", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + HEADER_LOG);
  const { before, after, shows } = splitAtShow(addon);
  expect(["showRaid=true", "showParty=true", "showPlayer=true", "showSolo=false", "driver state-visibility", "groupBy=GROUP", "unitsPerColumn=5"].filter((entry) => !before.includes(entry)),
    "what the header shows, how it groups and the visibility driver are all set before the first Show").toEqual([]);
  expect([before[before.length - 1], after.slice(0, 2), shows], "then it is shown once, with the negative start index, and the index goes back to 1").toEqual(["startingIndex=-39", ["show", "startingIndex=1"], 1]);
  expect(addon.eval("return { Vanguard_Raid:GetAttribute('startingIndex'), Vanguard_Raid:IsShown() }"), "the header the driver hid stays hidden").toEqual([1, false]);
});

it("without snippets the header is configured before each precreate, and the one that shows it again leaves it as it was", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + NO_SNIPPETS + HEADER_LOG);
  const { before, after, shows } = splitAtShow(addon);
  expect([before.includes("showRaid=true"), before.includes("showPlayer=true"), before.includes("driver state-visibility"), shows], "configured before the first Show, which runs again once the probe says no snippets").toEqual([true, true, true, 2]);
  expect(after.lastIndexOf("show") > after.indexOf("_initialAttributeNames=*type1,*type2"), "the second Show comes after the header copies the clicks itself").toBe(true);
  expect(addon.eval("return { Vanguard_Raid:GetAttribute('startingIndex'), Vanguard_Raid:IsShown() }"), "start index back to 1, and still hidden").toEqual([1, false]);
});

// TEST-ONLY group status calls for the marks (no icons, checks or leaders), so their reads can be counted.
const MARK_CALLS = `
  GetRaidTargetIndex = function() return nil end
  GetReadyCheckStatus = function() return nil end
  UnitHasIncomingResurrection = function() return false end
  UnitIsGroupLeader = function() return false end
  UnitIsGroupAssistant = function() return false end
  UnitInRange = function() return true, true end
`;

// The game calls counted below: every client read a raid tile's parts make.
const COUNTED = ["UnitHealth", "UnitHealthMax", "UnitName", "UnitGroupRolesAssigned", "UnitPower", "UnitPowerMax", "GetRaidTargetIndex",
  "GetReadyCheckStatus", "UnitHasIncomingResurrection", "UnitIsGroupLeader", "UnitInRange", "UnitThreatSituation", "UnitGetDetailedHealPrediction"];

// A tile's target ring (T.CueRing "target"): whether it shows, and the colour of its first line.
const targetRing = (addon, lua) => addon.eval(`local h = ns.Theme.CueRing(${lua}, "target")[1]
  for _, w in ipairs(__wfgStub.frames) do if w.__parent == h and w.__kind == "Texture" then return { shown = h:IsShown(), color = w.__vertexColor } end end`);

// TEST-ONLY counters: each named global, the theme's CueRing (the target ring) and the by-name aura lookup add to __counts[name] when called.
const COUNT_LUA = `__counts = {}
  local function count(t, key, name) local f = t[key] t[key] = function(...) __counts[name] = (__counts[name] or 0) + 1 return f(...) end end
  for _, name in ipairs({ "${COUNTED.join('", "')}" }) do count(_G, name, name) end
  count(ns.Theme, "CueRing", "CueRing") count(C_UnitAuras, "GetAuraDataBySpellName", "auras")`;

// The calls counted since the last look (then forgets them), every counted name present (0 when not called).
const counted = (addon) => {
  const c = addon.eval("local c = __counts __counts = {} return c");
  return Object.fromEntries([...COUNTED, "CueRing", "auras"].map((name) => [name, (c && c[name]) || 0]));
};

// The same counts with every call zeroed: what "nothing else was asked" looks like.
const none = (c) => Object.fromEntries(Object.keys(c).map((name) => [name, 0]));

it("raid tiles: each event refreshes only its own part of the tile", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + HEALING_ENV + MARK_CALLS);
  addon.eval('__spawn(1, "raid1"); __spawn(2, "raid2"); __spawn(3, "raid3")');
  addon.eval(COUNT_LUA);
  addon.eval("__units.raid1.hp = 650");
  addon.fire("UNIT_HEALTH", "raid1");
  const health = counted(addon);
  expect([raidButton(addon, 1).hp, raidButton(addon, 1).status, health.UnitGetDetailedHealPrediction], "a health event: the bar, the missing health and the heal bars").toEqual([650, "-350", 1]);
  expect({ ...health, UnitHealth: 0, UnitHealthMax: 0, UnitGetDetailedHealPrediction: 0 }, "and nothing else: no name, role, power, edge, marks, range, threat or buff lookups").toEqual(none(health));
  addon.eval("__units.raid1.power = 40 __units.raid1.maxpower = 100");
  addon.fire("UNIT_POWER_UPDATE", "raid1");
  const power = counted(addon);
  expect([addon.eval("return Vanguard_RaidUnitButton1.power.__value"), power.UnitPower, power.UnitPowerMax], "a power event: the power bar").toEqual([40, 1, 1]);
  expect({ ...power, UnitPower: 0, UnitPowerMax: 0 }, "only").toEqual(none(power));
  addon.eval('__units.raid1.role = "HEALER"');
  addon.fire("PLAYER_ROLES_ASSIGNED");
  const roles = counted(addon);
  expect([/RoleHealer$/.test(raidButton(addon, 1).role), roles.UnitGroupRolesAssigned], "roles assigned: the role mark on each tile").toEqual([true, 3]);
  expect({ ...roles, UnitGroupRolesAssigned: 0 }, "only").toEqual(none(roles));
  addon.eval("__units.target = __units.raid1");
  addon.fire("PLAYER_TARGET_CHANGED");
  const rings1 = counted(addon).CueRing;
  const ring1 = targetRing(addon, "Vanguard_RaidUnitButton1");
  expect([rings1, ring1.shown, isTok(addon, ring1.color, "accent")], "a new target: only the tile whose ring changes is touched, its ring shown in the accent").toEqual([1, true, true]);
  addon.eval("ns.Theme.Settings().accent = { 0.1, 0.2, 0.3, 1 } ns.Theme.Refresh()");
  expect(targetRing(addon, "Vanguard_RaidUnitButton1").color, "the target's ring follows an accent change").toEqual([0.1, 0.2, 0.3, 1]);
  addon.eval("__units.raid1.hp = 0 __units.raid1.dead = true");
  addon.fire("UNIT_HEALTH", "raid1");
  expect([raidButton(addon, 1).down, counted(addon).GetRaidTargetIndex, addon.eval("return Vanguard_RaidUnitButton1.debuffRow.frame:IsShown()")],
    "a death refreshes the whole tile: Dead, the marks read again, the aura rows hidden").toEqual(["Dead", 1, false]);
});

it("raid bursts: a roster burst is one refresh of every tile; a new target repaints edges only", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + MARK_CALLS + "__members = 5 GetNumGroupMembers = function() return __members end");
  addon.eval('__spawn(1, "raid1"); __spawn(2, "raid2"); __spawn(3, "raid3")');
  addon.update(0.016); // the third tile's aura rows, made on the frame after (two a frame at once)
  addon.eval(`__updates = 0 local RF = ns.GetModule("RaidFrames") local update = RF.Update
    RF.Update = function(...) __updates = __updates + 1 return update(...) end`);
  addon.eval(COUNT_LUA);
  addon.eval('__units.raid1.name = "TEST-ONLY Renamed"');
  for (let i = 0; i < 20; i++) addon.fire("GROUP_ROSTER_UPDATE");
  expect([addon.eval("return __updates"), raidButton(addon, 1).name], "within the burst's frame, no tile is refreshed").toEqual([0, "TEST-ONLY Tank"]);
  addon.update(0);
  expect([addon.eval("return __updates"), counted(addon).GetRaidTargetIndex, raidButton(addon, 1).name], "the next frame: each tile once, its marks once, with the news").toEqual([3, 3, "TEST-ONLY Renamed"]);
  addon.update(0);
  expect(addon.eval("return __updates"), "and no more after").toBe(3);
  setCombat(addon, true);
  addon.eval("__members = 40");
  addon.eval("__scales = 0 local set = Vanguard_Raid.SetScale Vanguard_Raid.SetScale = function(...) __scales = __scales + 1 return set(...) end");
  for (let i = 0; i < 20; i++) addon.fire("GROUP_ROSTER_UPDATE");
  addon.update(0);
  setCombat(addon, false);
  expect([addon.eval("return __scales"), addon.eval("return Vanguard_Raid:GetScale()")], "in combat the grid's fit waits once, not once per event, and fits the raid after").toEqual([1, 0.72]);
  addon.eval("__updates = 0 __units.target = __units.raid3");
  addon.fire("PLAYER_TARGET_CHANGED");
  const [updates3, rings3] = [addon.eval("return __updates"), counted(addon).CueRing];
  const ring3 = targetRing(addon, "Vanguard_RaidUnitButton3");
  expect([updates3, rings3, ring3.shown, isTok(addon, ring3.color, "accent")], "a new target: no tile refresh, one ring shown").toEqual([0, 1, true, true]);
});

it("the hidden default raid frames are silenced", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + `CompactRaidFrameContainer:RegisterEvent("GROUP_ROSTER_UPDATE")
    CompactRaidFrameManager = CreateFrame("Frame", "CompactRaidFrameManager", UIParent) CompactRaidFrameManager:RegisterEvent("GROUP_ROSTER_UPDATE")`);
  expect(addon.eval(`local out = {} for _, f in ipairs({ CompactRaidFrameContainer, CompactRaidFrameManager }) do
    out[#out + 1] = { f:IsEventRegistered("GROUP_ROSTER_UPDATE"), f:GetParent():IsShown() } end return out`),
    "the manager and the container: hidden away, and no longer listening").toEqual([[false, false], [false, false]]);
});

it("raid tools: a burst of roster events in combat queues one update of the bar, not one per event", () => {
  const addon = loggedIn(UNITS_ENV + "IsInGroup = function() return true end IsInRaid = function() return __inRaid end UnitIsGroupLeader = function() return true end __inRaid = false");
  setCombat(addon, true);
  addon.eval("__inRaid = true __shows = 0 local show = Vanguard_RaidTools.SetShown Vanguard_RaidTools.SetShown = function(...) __shows = __shows + 1 return show(...) end");
  addon.fire("GROUP_ROSTER_UPDATE");
  const once = addon.eval("return ns.QueuedCount()");
  for (let i = 0; i < 39; i++) addon.fire("GROUP_ROSTER_UPDATE");
  expect(addon.eval("return ns.QueuedCount()"), "the waiting work is no more after 40 events than after one").toBe(once);
  setCombat(addon, false);
  expect([addon.eval("return __shows"), addon.eval("return Vanguard_RaidTools.actions.ConvertToRaid:IsShown()")], "after the fight the bar is updated once, for the raid").toEqual([1, false]);
});

// TEST-ONLY: counts every attribute set on the raid header and its buttons from here on, so a test can show the preview never touches them.
const SECURE_WATCH = `__secureSets = 0
  for _, f in ipairs({ Vanguard_Raid, unpack(ns.GetModule("RaidFrames").buttons) }) do
    local set = f.SetAttribute f.SetAttribute = function(...) __secureSets = __secureSets + 1 return set(...) end
  end`;

// Preview tile i: shown, name, status (its down word when down), number, role texture, bar color, power shown and color, top line.
const previewTile = (addon, i) => addon.eval(`local b = Vanguard_RaidPreviewTile${i}
  return { shown = b:IsVisible(), name = b.name:GetText(), status = b.down and b.downText:GetText() or b.status:GetText(), number = b.status:GetText(), role = b.role:IsShown() and b.role.__texture or false,
    bar = b.health.__barColor, value = b.health.__value, power = b.power:IsShown(), powerColor = b.power.__barColor, line = b.topLine:IsShown() }`);

// How many preview tiles are visible.
const shownTiles = (addon) => addon.eval("local n = 0 for _, b in ipairs(ns.RaidPreview.tiles) do if b:IsVisible() then n = n + 1 end end return n");

it("raid preview: sample players in the raid tiles, laid out by the raid frame settings, and the secure header left alone", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + CLICK_LUA);
  addon.eval('__spawn(1, "raid1")');
  addon.eval(SECURE_WATCH);
  addon.slash("preview party");
  expect([shownTiles(addon), chatHas(addon, /Vanguard:\S*\sRaid frames preview on, with sample players/)], "a party: five sample players, and chat says how it ends").toEqual([5, true]);
  const tank = previewTile(addon, 1);
  expect([tank.name, /Icons\\RoleTank$/.test(tank.role), tank.value, tank.status, tank.line], "the tank: name, shield, health, missing health, top line").toEqual(["Aldren", true, 2560, addon.eval("return '-' .. AbbreviateNumbers(1440)"), true]);
  expect(Math.abs(tank.bar[0] - addon.eval("return (ns.GetModule('RaidFrames').Soften(0.78, 0.61, 0.43))")) < 1e-6 && isTok(addon, tank.powerColor, "rage"), "softened class color as on a real tile; rage for a warrior").toBe(true);
  expect([previewTile(addon, 4).status, isTok(addon, previewTile(addon, 4).bar, "darkBar"), previewTile(addon, 5).status, previewTile(addon, 3).role], "one dead, one offline (dark bars); no mark for damage").toEqual(["Dead", true, "Offline", false]);
  expect([previewTile(addon, 4).number, previewTile(addon, 5).number], "and no number beside the word").toEqual(["", ""]);
  // Preview tile i's rect on screen.
  const r = (i) => addon.frame(`Vanguard_RaidPreviewTile${i}`).rect;
  const holder = addon.frame("Vanguard_RaidHolder").rect;
  expect([r(1).width, r(1).height, r(2).bottom - r(1).top, r(1).bottom, r(1).left + r(1).width / 2], "100 x 48 tiles in a column growing up from the holder, 4 apart, centered on it").toEqual([100, 48, 4, holder.bottom, holder.left + holder.width / 2]);
  addon.slash("preview 40");
  expect([shownTiles(addon), addon.eval("return Vanguard_RaidPreview:GetScale()"), Math.round((r(6).bottom - r(1).top) * 1000) / 1000], "a raid of 40: drawn at 72%, groups stacked as rows (a bigger raid does)").toEqual([40, 0.72, 2.88]);
  addon.eval('ns.Options.Show("raid") __click("Sort by role") __click("Style")');
  addon.eval(`for _, p in ipairs(ns.Options.PAGES) do if p.key == "raid" then for _, r in ipairs(p.rows()) do if r[2] == "Width" then r[5](120) end end end end`);
  expect([Math.round(r(1).width / 0.72), addon.eval("return { Vanguard_RaidPreviewTile1.name:GetText(), Vanguard_RaidPreviewTile4.name:GetText(), Vanguard_RaidPreviewTile5.name:GetText() }"), addon.eval("return Vanguard_Options.reload:IsShown()")],
    "a new width and sorting by role show at once (tanks first, then healers); sorting applies at once, so no reload notice").toEqual([120, ["Aldren", "Zelda", "Brielle"], false]);
  expect([isTok(addon, previewTile(addon, 1).bar, "darkBar"), previewTile(addon, 1).line], "a new style too").toEqual([true, false]);
  addon.eval('local s = VanguardDB.profiles.Default.RaidFrames s.layout = "rows" s.showPower = false RAID_CLASS_COLORS = nil ns.Theme.Refresh()');
  expect([r(2).bottom === r(1).bottom && r(2).left > r(1).right, r(6).bottom > r(1).top, previewTile(addon, 1).power], "groups as rows; the power bar off; redrawn on a theme change").toEqual([true, true, false]);
  expect(previewTile(addon, 1).name, "with no class colors the tiles still draw").toBe("Aldren");
  expect([addon.eval("return __secureSets"), addon.eval('return #ns.GetModule("RaidFrames").buttons'), raidButton(addon, 1).name], "the preview never touches the secure buttons; the header's two size attributes are set once each, by the new width, and the nine layout attributes once, by the sorting").toEqual([11, 1, "TEST-ONLY Tank"]);
  addon.eval('__click("Preview with sample players")');
  expect([shownTiles(addon), chatHas(addon, /Vanguard:\S*\sRaid frames preview off\.$/), addon.eval("return ns.RaidPreview.size")], "the options row steps from Raid (40) to Off").toEqual([0, true, 0]);
});

it("H41-16-1: moved to the top, a big raid's rows and the preview are kept on the screen", () => {
  // TEST-ONLY: frames record the clamp they are given (the stub's SetClampedToScreen keeps nothing).
  const record = "__wfgStub.methods.SetClampedToScreen = function(self, on) self.__testClamped = on end\n";
  const addon = loggedIn(record + UNITS_ENV + RAID_ENV);
  addon.eval("ns.SetMoverPoint('raid', 'TOPLEFT', 'TOPLEFT', 20, -40)");
  addon.slash("preview 40");
  expect(addon.eval("return { Vanguard_Raid.__testClamped, Vanguard_RaidPreview.__testClamped }"), "the grid grows up from the holder, so the client slides it under the screen top").toEqual([true, true]);
});

it("raid preview: a real group or combat ends it; it won't start in a group, in combat or with the raid frames off; not saved", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + "__grouped = false IsInGroup = function() return __grouped end");
  addon.slash("preview");
  expect(shownTiles(addon), "/vg preview with nothing after it: a raid of 10").toBe(10);
  addon.fire("GROUP_ROSTER_UPDATE");
  expect(shownTiles(addon), "a roster event while you're still solo leaves it").toBe(10);
  addon.eval("__grouped = true");
  addon.fire("GROUP_ROSTER_UPDATE");
  expect([shownTiles(addon), chatHas(addon, /Vanguard:\S*\sRaid frames preview off: you joined a group\.$/)], "a real group ends it").toEqual([0, true]);
  addon.slash("preview 25");
  expect([shownTiles(addon), chatHas(addon, /Vanguard:\S*\sYou're in a group: your real party or raid frames are showing\.$/)], "and it won't start in one").toEqual([0, true]);
  addon.eval("__grouped = false");
  addon.slash("preview 25");
  addon.fire("PLAYER_REGEN_DISABLED");
  expect([shownTiles(addon), chatHas(addon, /Vanguard:\S*\sRaid frames preview off: a fight began\.$/)], "combat ends it").toEqual([0, true]);
  expect(addon.eval("return { ns.MoverPoint('raid') }"), "and the real grid isn't re-anchored at that edge, before the lockdown").toEqual(["BOTTOMLEFT", "BOTTOM", -500, 344 + RISE.frames]);
  setCombat(addon, true);
  addon.slash("preview 10");
  expect([shownTiles(addon), chatHas(addon, /Vanguard:\S*\sThe preview can't start in a fight\. Try again after it\.$/)], "and it won't start in combat").toEqual([0, true]);
  setCombat(addon, false);
  expect(addon.eval("return { ns.MoverPoint('raid') }"), "it is fitted when the fight ends").toEqual(["BOTTOM", "BOTTOM", -240, 344 + RISE.frames]);
  addon.slash("preview 10");
  addon.slash("preview");
  expect([shownTiles(addon), chatHas(addon, /Vanguard:\S*\sRaid frames preview off\.$/)], "/vg preview again turns it off").toEqual([0, true]);
  addon.clearChat();
  addon.slash("preview off");
  addon.slash("preview 7");
  expect(Array.from(addon.chat()).map((l) => l.replace(/^.*Vanguard:\S*\s/, "")), "off when off says nothing; a size it doesn't offer gets the usage").toEqual(["Usage: /vg preview [party | 10 | 25 | 40 | off]"]);
  expect(addon.eval("return VanguardDB.profiles.Default.RaidFrames.preview == nil and ns.RaidPreview.size == 0"), "nothing saved: after a reload it starts off").toBe(true);
  const off = loggedIn(UNITS_ENV, { savedVariables: "VanguardDB.profiles = { Default = { modules = { RaidFrames = false } } }" });
  off.slash("preview party");
  expect(chatHas(off, /Vanguard:\S*\sThe raid frames are off \(\/vg > Modules\), so there is nothing to preview\.$/), "with the raid frames off there is nothing to preview").toBe(true);
});

it("a softened bar is never brighter than the light name on it can be read against", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV);
  // The relative luminance of an r, g, b list.
  const luma = (c) => addon.eval(`local RF = ns.GetModule("RaidFrames") return RF.Luminance(${c.join(", ")})`);
  // The softened r, g, b of an r, g, b list.
  const soft = (c) => addon.eval(`return { ns.GetModule("RaidFrames").Soften(${c.join(", ")}) }`);
  expect([luma([0, 0, 0]), luma([1, 1, 1])], "black is 0 and white is 1").toEqual([0, 1]);
  expect(luma([0.04, 0.04, 0.04]), "the dark end of the curve is linear").toBeCloseTo(0.04 / 12.92, 6);
  const priest = soft([1, 1, 1]);
  expect(Math.abs(luma(priest) - 0.3) < 0.01, "a white Priest is dimmed to about the cap, still a light gray").toBe(true);
  expect(priest[0] > 0.5 && Math.abs(priest[0] - priest[2]) < 0.02, "gray, not dark").toBe(true);
  const warrior = soft([0.78, 0.61, 0.43]);
  expect(luma(warrior) < 0.3, "a darker class is left as the plain mix").toBe(true);
});

// Tile 1's status text: the plain text, or the text inside a secret (the harness looks; the addon never does).
const statusOf = (addon) => addon.eval(`local t = Vanguard_RaidUnitButton1.status:GetText()
  if issecretvalue(t) then return { secret = true, text = rawget(t, "n") } end
  return { secret = false, text = t }`);

it("raid frames: missing health stays in a fight, from the client's own secret number, and reads like the plain one", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV);
  addon.eval('__spawn(1, "raid1")');
  expect(statusOf(addon), "out of combat: plain").toEqual({ secret: false, text: "-700" });
  addon.eval("__units.raid1.hp = __wfgWorld.secret(300)");
  addon.fire("UNIT_HEALTH", "raid1");
  expect(statusOf(addon), "hidden health: the client's missing health, made text by its own calls").toEqual({ secret: true, text: "-700" });
  addon.eval("__units.raid1.hp = __wfgWorld.secret(1000)");
  addon.fire("UNIT_HEALTH", "raid1");
  expect(statusOf(addon), "hidden and at full health: blank").toEqual({ secret: true, text: "" });
  addon.eval("C_StringUtil.WrapString = nil");
  addon.fire("UNIT_HEALTH", "raid1");
  expect(statusOf(addon), "a client without the string calls: no text, no error").toEqual({ secret: false, text: "" });
  addon.eval("UnitHealthMissing = nil");
  expect(addon.eval('return ns.GetModule("RaidFrames").SecretDeficit("raid1")'), "nor without UnitHealthMissing").toBe("");
});

// The tooltip's owner, unit and shown state after a tile's script runs.
const hoverTile = (addon, name, script = "OnEnter") => addon.eval(`local b = ${name}
  b:GetScript("${script}")(b)
  return { owned = GameTooltip:GetOwner() == b, unit = GameTooltip.__unit, shown = GameTooltip:IsShown() }`);

it("L8 a raid tile's own scripts run under ns.Guard: an error in one goes to /vg errors", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV);
  addon.eval('__spawn(1, "raid1")');
  addon.eval('local b = Vanguard_RaidUnitButton1 b.hover.Show = function() error("TEST-ONLY hover") end b:GetScript("OnEnter")(b)');
  expect(addon.eval("return ns.errors[#ns.errors].text"), "the hover error is caught and recorded under the handler's name").toContain("raid tile hover");
  expectErrors(/^raid tile hover: eval:\d+: TEST-ONLY hover$/);
});

it("raid frames: hovering a tile out of combat shows its unit's tooltip; a fight hides it and keeps it away", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV);
  addon.eval('__spawn(1, "raid1")');
  expect(hoverTile(addon, "Vanguard_RaidUnitButton1"), "the tile owns the tooltip, showing its unit").toEqual({ owned: true, unit: "raid1", shown: true });
  expect(addon.eval("return Vanguard_RaidUnitButton1.hover:IsShown()"), "the hover wash still shows").toBe(true);
  expect(hoverTile(addon, "Vanguard_RaidUnitButton1", "OnLeave").shown, "leaving hides it").toBe(false);
  hoverTile(addon, "Vanguard_RaidUnitButton1");
  addon.eval("__wfgStub.inCombat = true");
  addon.fire("PLAYER_REGEN_DISABLED");
  expect(addon.eval("return GameTooltip:IsShown()"), "a pull hides it").toBe(false);
  expect(hoverTile(addon, "Vanguard_RaidUnitButton1").shown, "and in a fight hovering shows none").toBe(false);
  setCombat(addon, false);
  addon.eval("GameTooltip:SetOwner(UIParent) GameTooltip:Show() __wfgStub.inCombat = true");
  addon.fire("PLAYER_REGEN_DISABLED");
  expect(addon.eval("return GameTooltip:IsShown()"), "a tooltip a tile doesn't own stays up").toBe(true);
  setCombat(addon, false);
  addon.eval('GameTooltip:Hide() Vanguard_RaidUnitButton1:SetAttribute("unit", nil)');
  expect(hoverTile(addon, "Vanguard_RaidUnitButton1").shown, "a tile without a unit shows none").toBe(false);
  addon.eval("GameTooltip.IsForbidden = function() return true end");
  expect(hoverTile(addon, "Vanguard_RaidUnitButton1", "OnLeave").shown, "a forbidden tooltip is never touched").toBe(false);
  addon.fire("PLAYER_REGEN_DISABLED");
});

it("raid frames: the indicators are named by where they sit, with a note, and their choices in sentence case", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + CLICK_LUA);
  addon.eval('ns.Options.Show("raid")');
  // Whether some font string on the page has this text.
  const has = (text) => addon.eval(`for _, w in ipairs(__wfgStub.frames) do
    if w.__kind == "FontString" and w:GetText() == ${JSON.stringify(text)} then return true end
  end return false`);
  expect(["Right edge, top", "Right edge, second", "Right edge, third"].map(has), "the three captions (each with its reload tag)").toEqual([true, true, true]);
  expect(has("Small icons at each tile's right edge under the missing-buff mark; the second and third sit under the name, where they fit."), "the note").toBe(true);
  expect(addon.eval('local out = {} for i, c in ipairs(ns.GetModule("RaidAuras").SOURCE_CHOICES) do out[i] = c[2] end return out'), "sentence case").toEqual(
    ["None", "External defensive", "Big defensive", "Important buff", "Your buffs", "Crowd control", "Dispellable debuff"]);
});

it("raid frames: a big raid's default spot keeps its grid on screen and right of the roll tracker on narrow canvases, and stays put on wide ones", () => {
  // The raid holder's left edge and the grid's right edge with 40 players, on a w x h canvas.
  const edges = (w, h) => {
    const addon = loggedIn(UNITS_ENV + RAID_ENV + `__wfgStub.setScreen(${w}, ${h})`);
    addon.eval("ns.GetModule('RaidFrames').PlaceFor(40)");
    const left = addon.eval("return Vanguard_RaidHolder:GetLeft()");
    return [left, left + 516 * addon.eval("return ns.GetModule('RaidFrames').Scale(40)")];
  };
  for (const [w, h] of [[835, 668], [960, 768], [1024, 768], [1229, 768], [1280, 800]]) {
    const [left, right] = edges(w, h);
    expect(left, `${w}x${h}: the grid starts right of the roll tracker (148)`).toBeGreaterThanOrEqual(148);
    expect(right, `${w}x${h}: and ends on screen`).toBeLessThanOrEqual(w);
  }
  for (const [w, h] of [[1365, 768], [1920, 1080]]) expect(edges(w, h)[0], `${w}x${h}: the default spot is where it always was, 500 left of the middle`).toBe(w / 2 - 500);
});

it("raid frames: the narrow-canvas spot is one table per canvas, so the mover default is set once", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + "__wfgStub.setScreen(1024, 768)");
  addon.eval("local RF = ns.GetModule('RaidFrames') __sets = 0 local set = ns.SetMoverDefault ns.SetMoverDefault = function(...) __sets = __sets + 1 return set(...) end RF.PlaceFor(40) RF.PlaceFor(40) RF.PlaceFor(25)");
  expect(addon.eval("return { __sets, ns.MoverPoint('raid') }"), "one change for a raid of 40, none for a second look or for 25").toEqual([1, "BOTTOMLEFT", "BOTTOM", -364, 344]);
  addon.eval("__wfgStub.setScreen(0, 0) ns.GetModule('RaidFrames').PlaceFor(5) ns.GetModule('RaidFrames').PlaceFor(40)");
  expect(addon.eval("return { ns.MoverPoint('raid') }"), "a canvas with no size keeps the wide default").toEqual(["BOTTOMLEFT", "BOTTOM", -500, 344]);
});

it("raid frames: on a big grid the tile's status takes up to 36 units on one line and the name keeps the rest", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV);
  // The name's width, the status's left edge, width and justification in a w x h tile drawn at grid scale.
  const zones = (w, h, grid) => addon.eval(`local z = ns.GetModule("RaidFrames").Zones(${w}, ${h}, ${grid}) return { z.name[3], z.status[1], z.status[3], z.status[5] }`);
  expect(zones(100, 48, 0.8), "25 players: status 35 wide at the tile's right, 2 after the name and 2 before the missing-buff mark").toEqual([44, 50, 35, "RIGHT"]);
  expect(zones(100, 48, 0.72), "40 players: the same").toEqual([44, 50, 35, "RIGHT"]);
  expect(zones(100, 48, 0.72)[0], "the 44 unit name zone leaves 31 after the role mark and its gap: Aldren, Brielle and Jorund (30.4 units at most in the game's font) fit").toBeGreaterThanOrEqual(44);
  expect(zones(72, 36, 0.72), "H47-7-1: a 72 wide tile gives the status only what is left after the name's 31 units (7 of 72)").toEqual([44, 50, 7, "RIGHT"]);
  for (const [w, room] of [[72, 7], [80, 15], [90, 25], [100, 35], [120, 36]]) {
    const z = zones(w, 36, 0.8);
    expect(z[0] + 4 - 17, `H47-7-101: the name keeps 31 units after the role mark at ${w} wide`).toBeGreaterThanOrEqual(31);
    expect(z[2], `and the status gets ${room} at ${w} wide`).toBe(room);
  }
  expect(zones(100, 48, 1)[3], "a full-size tile keeps the status under the name").toBe("CENTER");
  addon.slash("preview 25");
  expect(addon.eval("return Vanguard_RaidPreviewTile1.status.__noWrap"), "and the status is one line, ending in an ellipsis rather than wrapping into the icon strip").toBe(true);
});

it("H47-7-102: on a short canvas a 40 player grid is put lower, so it clears the Main tanks column", () => {
  // Main tanks (Modules/MainTanks.lua): TOPLEFT 400,-20 with four 22 high tiles 4 apart: its foot is 120 below the canvas top.
  const spot = (w, h, size = "") => {
    const addon = loggedIn(UNITS_ENV + RAID_ENV + `__wfgStub.setScreen(${w}, ${h})`);
    if (size) addon.eval(size);
    return addon.eval("local y = ns.GetModule('RaidFrames').SpotFor(40)[4] return { y, (8 * (ns.GetModule('RaidFrames').settings.height + ns.GetModule('RaidFrames').settings.spacing) - ns.GetModule('RaidFrames').settings.spacing) * 0.72 }");
  };
  for (const [w, h] of [[1187, 668], [1280, 720], [1366, 768]]) {
    const [y, tall] = spot(w, h);
    expect(y + tall, `${w}x${h}: the grid's top is under the Main tanks' foot (120)`).toBeLessThanOrEqual(h - 120);
    expect(y, `${w}x${h}: never above the usual 344`).toBeLessThanOrEqual(344);
  }
  expect(spot(1920, 1080)[0], "a tall canvas keeps the usual spot").toBe(344);
  expect(spot(1187, 400)[0], "a very short canvas stops at the floor (200)").toBe(200);
  expect(spot(1366, 768, "ns.GetModule('RaidFrames').settings.height = 56")[0], "bigger tiles go lower still").toBeLessThan(spot(1366, 768)[0]);
});

it("raid frames: the raid mover's Scale and Opacity reach the tiles; a Scale above 100% grows the grid only up to 25 players", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + "__members = 0 GetNumGroupMembers = function() return __members end");
  // The tiles' size on screen (the header's effective scale: the tiles are drawn at 1 inside it) and the header's opacity with `n` players and the raid mover at `scale`, `alpha`.
  const tile = (n, scale, alpha) => addon.eval(`__members = ${n} ns.SetMoverScale("raid", ${scale}) ns.SetMoverAlpha("raid", ${alpha})
    local header = ns.GetModule('RaidFrames').header return { header:GetEffectiveScale(), header:GetAlpha() }`);
  expect(tile(0, 1.15, 1), "solo (the Healing preset's 115%): the tiles are drawn at 115%").toEqual([1.15, 1]);
  expect(tile(25, 1.15, 1), "25 players: the compact 80% times the Scale").toEqual([0.8 * 1.15, 1]);
  expect(tile(40, 1.15, 1), "40 players keep their compact 72%: the grid does not grow into the main tanks").toEqual([0.72, 1]);
  expect(tile(40, 0.5, 1), "but a smaller Scale still shrinks them").toEqual([0.36, 1]);
  expect(tile(5, 1.5, 0.5), "the popover's Scale of 150% and Opacity of 50%: the tiles follow both").toEqual([1.5, 0.5]);
  expect(addon.eval("return ns.GetModule('RaidFrames').tileScale"), "the texts are laid out for the size on screen").toBe(1.5);
  addon.eval("ns.SetMoverScale('raid', 1.5) ns.SetMoverAlpha('raid', 0.5)");
  addon.slash("preview 5");
  expect(addon.eval("return { Vanguard_RaidPreview:GetScale(), Vanguard_RaidPreview:GetAlpha() }"), "the preview is drawn at the same size and opacity").toEqual([1.5, 0.5]);
});

// TEST-ONLY float32 scales: the client keeps a widget's scale as a C float, so GetScale hands back the nearest float32.
const FLOAT32_SCALE = `
  local function f32(x)
    if type(x) ~= "number" or x == 0 then return x end
    local step = 2 ^ (math.floor(math.log(x) / math.log(2)) - 23)
    return math.floor(x / step + 0.5) * step
  end
  __wfgStub.methods.SetScale = function(self, s) self.__scale = f32(s) end
`;

it("Y1-1 raid frames: a roster change at an unchanged scale works out no pixel sizes again, though the client rounds scales", () => {
  const addon = loggedIn(FLOAT32_SCALE + UNITS_ENV + RAID_ENV + "__members = 25 GetNumGroupMembers = function() return __members end");
  addon.eval(`ns.SetMoverScale("raid", 1.15)
    __rescales = 0 local rescale = ns.Theme.Rescale ns.Theme.Rescale = function(...) __rescales = __rescales + 1 return rescale(...) end`);
  addon.fire("GROUP_ROSTER_UPDATE");
  addon.advance(0.1);
  expect(addon.eval("return { Vanguard_Raid:GetScale() ~= ns.GetModule('RaidFrames').tileScale, __rescales }"), "the header's scale reads a hair off, and nothing is worked out again").toEqual([true, 0]);
  addon.eval("__members = 40");
  addon.fire("GROUP_ROSTER_UPDATE");
  addon.advance(0.1);
  expect(addon.eval("return __rescales"), "a real change (40 players: the compact size) still is").toBe(1);
});

it("H27-3-1: a class-coloured name in the Dark look keeps its colour through a look change", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV, { savedVariables: 'VanguardDB = { profiles = { Default = { RaidFrames = { look = "dark" } } } }' });
  addon.eval('__spawn(1, "raid1")');
  const before = addon.eval("return Vanguard_RaidUnitButton1.name.__textColor");
  addon.slash("variant classic");
  expect(addon.eval("return Vanguard_RaidUnitButton1.name.__textColor"), "the class colour, not the look's text colour").toEqual(before);
});

it("H45-17-1 raid frames: in the Dark look a reused tile takes the class colour of an offline player, and a look change recolours it", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV, { savedVariables: 'VanguardDB = { profiles = { Default = { RaidFrames = { look = "dark" } } } }' });
  addon.eval('__spawn(1, "raid1")');
  const warrior = addon.eval("return Vanguard_RaidUnitButton1.name.__textColor");
  addon.eval('Vanguard_RaidUnitButton1:SetAttribute("unit", "raid3")');
  const mage = addon.eval("return { Vanguard_RaidUnitButton1.name:GetText(), Vanguard_RaidUnitButton1.name.__textColor }");
  expect([mage[0], mage[1]], "the offline mage's name is not left in the warrior's colour").not.toEqual(["TEST-ONLY Gone", warrior]);
  addon.eval('local RF = ns.GetModule("RaidFrames") RF.settings.look = "soft" RF.UpdateAll()');
  expect(addon.eval("return Vanguard_RaidUnitButton1.name.__textColor"), "a light look gives a down tile the light name").not.toEqual(mage[1]);
});

it("H44-7-1 raid frames: a tile that fails on a roster change leaves the later tiles refreshed, and its error is still reported", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + "__members = 3 GetNumGroupMembers = function() return __members end");
  addon.eval('__spawn(1, "raid1") __spawn(2, "raid2") __spawn(3, "raid3")');
  addon.update(0.016);
  // TEST-ONLY: a module's part that fails on tile 1 only (stands for any per-tile error).
  addon.eval(`local RF = ns.GetModule("RaidFrames")
    table.insert(RF.updateHooks, 1, function(b) if b == Vanguard_RaidUnitButton1 then error("TEST-ONLY tile 1 fails") end end)
    __units.raid3.name = "TEST-ONLY Renamed"`);
  addon.fire("GROUP_ROSTER_UPDATE");
  addon.update(0);
  expect(addon.eval("return Vanguard_RaidUnitButton3.name:GetText()"), "tile 3 got the news past the failing tile 1").toBe("TEST-ONLY Renamed");
  expectErrors(/^raidtiles: eval:\d+: TEST-ONLY tile 1 fails$/);
});

// The first preview tile's health inset, one screen pixel at its scale now, and the preview's scale.
function previewInset(addon) {
  return addon.eval("local b = Vanguard_RaidPreviewTile1 local _, _, _, x = b.health:GetPoint(1) return { math.abs(x), ns.Theme.Pixel(b), Vanguard_RaidPreview:GetScale() }");
}

it("H44-7-2 raid preview: a tile drawn again at a new scale keeps its health inset one screen pixel", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + CLICK_LUA);
  addon.slash("preview 40");
  const at40 = previewInset(addon);
  addon.slash("preview party");
  const atParty = previewInset(addon);
  expect(at40[2], "the 40-player preview is drawn smaller").toBeLessThan(1);
  expect(atParty[2], "the party preview at full size").toBe(1);
  expect(atParty[0], "the inset follows the new scale's pixel").toBeCloseTo(atParty[1], 6);
});

// Starts recording, for each attribute change on the raid header, its name and tile 1's size at that moment.
// The client's header sizes itself from its first tile in the update an attribute change triggers
// (/home/user/blizz/forever/Interface/AddOns/Blizzard_RestrictedAddOnEnvironment/SecureGroupHeaders.lua,
// SecureGroupHeader_OnAttributeChanged -> SecureGroupHeader_Update -> configureChildren: unitButton:GetWidth()).
function watchHeader(addon) {
  addon.eval(`__seen = {}
    Vanguard_Raid:HookScript("OnAttributeChanged", function(_, name) __seen[#__seen + 1] = { name, Vanguard_RaidUnitButton1:GetWidth(), Vanguard_RaidUnitButton1:GetHeight() } end)`);
}

// The size attribute changes recorded so far, as [name, tile width, tile height].
function sizeChanges(addon) {
  return addon.eval(`local out = {}
    for _, c in ipairs(__seen) do if c[1] == "vg-width" or c[1] == "vg-height" then out[#out + 1] = c end end
    return out`);
}

it("H44-7-R1 raid frames: a new tile size reaches the header's attributes after the tiles took it, so the header measures the new size", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV);
  addon.eval('__spawn(1, "raid1") __spawn(2, "raid2") __spawn(3, "raid3")');
  addon.update(0.016);
  watchHeader(addon);
  addon.eval('local RF = ns.GetModule("RaidFrames") RF.settings.width, RF.settings.height = 120, 56 RF.ApplySize()');
  expect(sizeChanges(addon), "both attribute changes see the 120 x 56 tile").toEqual([["vg-width", 120, 56], ["vg-height", 120, 56]]);
});

it("H44-7-R1 raid frames: a tile size set in a fight touches no secure frame until it ends, then the header measures the new size", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV);
  addon.eval('__spawn(1, "raid1") __spawn(2, "raid2") __spawn(3, "raid3")');
  addon.update(0.016);
  watchHeader(addon);
  setCombat(addon, true);
  addon.eval('local RF = ns.GetModule("RaidFrames") RF.settings.width, RF.settings.height = 72, 36 RF.ApplySize()');
  expect(addon.eval("return { #__seen, Vanguard_RaidUnitButton1:GetWidth() }"), "in the fight: no attribute change, the tile keeps its width").toEqual([0, 100]);
  setCombat(addon, false);
  expect(sizeChanges(addon), "after it, both attribute changes see the 72 x 36 tile").toEqual([["vg-width", 72, 36], ["vg-height", 72, 36]]);
  expect(addon.eval("return #ns.errors"), "no error").toBe(0);
});

// H48-7-55: roster events in one frame fit the grid once, on the next frame, and never lose the fit.
it("H48-7-55: a burst of roster events fits the grid once, before the tiles refresh, and a fight waits for it", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + "__members = 20 GetNumGroupMembers = function() return __members end");
  addon.eval(`__spawn(1, "raid1") __order = {}
    local RF = ns.GetModule("RaidFrames") local place, update = RF.PlaceAllTexts, RF.UpdateAll
    RF.PlaceAllTexts = function(...) __order[#__order + 1] = "fit" return place(...) end
    RF.UpdateAll = function(...) __order[#__order + 1] = "tiles" return update(...) end`);
  for (let i = 0; i < 25; i++) addon.fire("GROUP_ROSTER_UPDATE");
  expect(addon.eval("return #__order"), "nothing is fitted inside the frame").toBe(0);
  addon.update(0);
  expect(addon.eval("return __order"), "one fit, then the tiles, on the next frame").toEqual(["fit", "tiles"]);
  expect(addon.eval("return Vanguard_Raid:GetScale()"), "to the group's size").toBe(addon.eval("return ns.GetModule('RaidFrames').Scale(20)"));
  addon.eval("__order = {} __members = 40");
  setCombat(addon, true);
  addon.fire("GROUP_ROSTER_UPDATE");
  addon.update(0);
  addon.update(0);
  expect(addon.eval("return __order"), "in a fight the tiles refresh, the fit waits").toEqual(["tiles"]);
  setCombat(addon, false);
  expect([addon.eval("local n = 0 for _, step in ipairs(__order) do if step == 'fit' then n = n + 1 end end return n"), addon.eval("return Vanguard_Raid:GetScale()")], "and it is made once when the fight ends").toEqual([1, 0.72]);
});

// A raid tile's shape under the HUD look now (TEST-ONLY reads): each corner's size in pixels and look, and the masks on
// its health fill, its power fill and its dispel edge by corner.
const TILE_SHAPE = `local b, T = Vanguard_RaidUnitButton1, ns.Theme
  local px, corners = T.Pixel(b), {}
  for _, p in ipairs({ "TOPLEFT", "TOPRIGHT", "BOTTOMLEFT", "BOTTOMRIGHT" }) do corners[#corners + 1] = math.floor(T.CornerAt(b, p) / px + 0.5) .. " " .. tostring(T.CornerLook(b, p)) end
  local function masks(t) local out = {} for i, m in ipairs(t.__masks or {}) do out[i] = next(m.__points) .. " " .. tostring(m.__texture):match("[^\\\\]+$") end table.sort(out) return out end
  local edge = b.debuffRow.frame.__groups[1].buttons[1].__dispel[7].texture
  return { corners = corners, health = masks(b.health:GetStatusBarTexture()), power = masks(b.power:GetStatusBarTexture()), pill = #(b.topLine.__masks or {}), edge = masks(edge) }`;

it("raid tiles take the HUD look: Shield cuts the two left corners so the grid points one way, Rimmed rounds, the rest stay square; the bars and the dispel edge are cut to match", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + ENGINE_ENV);
  addon.eval('__spawn(1, "raid1")');
  // The tile's shape (TILE_SHAPE) once the HUD look is `name`.
  const look = (name) => { addon.eval(`ns.Theme.Settings().hudLook = "${name}" ns.Theme.Refresh()`); return addon.eval(TILE_SHAPE); };
  const shield = look("shield");
  expect(shield.corners, "Shield: the left corners cut, the right ones square").toEqual(["8 cut", "0 nil", "8 cut", "0 nil"]);
  const cuts = ["BOTTOMLEFT CornerCutMaskBL", "TOPLEFT CornerCutMask"];
  expect([shield.health, shield.power, shield.pill, shield.edge], "the health fill, the pill, the power fill and the client's dispel edge masked at both cuts (the edge shares the health fill's masks)")
    .toEqual([cuts, cuts, 2, cuts]);
  expect(addon.eval("return Vanguard_RaidUnitButton1.debuffRow.frame.__groups[1].buttons[1].__dispel[7].texture.__masks[1] == Vanguard_RaidUnitButton1.health:GetStatusBarTexture().__masks[1]"), "never on the client's aura button: the health fill's own masks").toBe(true);
  expect(look("rimmed").corners, "Rimmed: four rounds").toEqual(["4 rounded", "4 rounded", "4 rounded", "4 rounded"]);
  for (const name of ["hairline", "tabs", "plain"]) expect(look(name).corners, `${name}: square`).toEqual(["0 nil", "0 nil", "0 nil", "0 nil"]);
  expect(addon.eval("return #ns.errors"), "nothing caught").toBe(0);
});

// The masks (point and image) on each of the engine's four dispel edges, top, bottom, left, right (TEST-ONLY).
const EDGE_MASKS = `local b = Vanguard_RaidUnitButton1
  local function masks(t) local out = {} for i, m in ipairs(t.__masks or {}) do out[i] = next(m.__points) .. " " .. tostring(m.__texture):match("[^\\\\]+$") end table.sort(out) return out end
  local d = b.debuffRow.frame.__groups[1].buttons[1].__dispel
  return { masks(d[#d - 3].texture), masks(d[#d - 2].texture), masks(d[#d - 1].texture), masks(d[#d].texture) }`;

it("H74-r-1 raid tiles: every dispel edge is cut at the corners it runs into, the bottom and side edges too (Rimmed rounds, Shield cuts the left)", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + ENGINE_ENV);
  addon.eval('__spawn(1, "raid1")');
  addon.eval('ns.Theme.Settings().hudLook = "rimmed" ns.Theme.Refresh()');
  const art = { TOPLEFT: "", TOPRIGHT: "TR", BOTTOMLEFT: "BL", BOTTOMRIGHT: "BR" };
  // The two Rimmed round masks (point and image) the edge between corners `a` and `b` wears, sorted.
  const round = (a, b) => [a, b].map((p) => `${p} CornerRoundMask${art[p]}`).sort();
  expect(addon.eval(EDGE_MASKS), "Rimmed: top, bottom, left and right edges each masked at the two corners they run into").toEqual([
    round("TOPLEFT", "TOPRIGHT"), round("BOTTOMLEFT", "BOTTOMRIGHT"), round("TOPLEFT", "BOTTOMLEFT"), round("TOPRIGHT", "BOTTOMRIGHT")]);
  addon.eval('ns.Theme.Settings().hudLook = "shield" ns.Theme.Refresh()');
  const shield = addon.eval(EDGE_MASKS);
  const left = ["BOTTOMLEFT CornerCutMaskBL", "TOPLEFT CornerCutMask"];
  expect([shield[0], shield[1], shield[2]], "Shield: the top, bottom and left edges cut at the left corners").toEqual([left, left, left]);
  expect(shield[3].every((m) => !m.includes("CornerCut")), "the right edge is cut nowhere").toBe(true);
  expect(shield.every((e) => e.length === 2), "two masks on each, never more").toBe(true);
  expect(addon.eval("return #ns.errors")).toBe(0);
});

it("H74-r-3 raid tiles: rows made again forget their retired dispel edges, so the health fill's masks cover no more textures than at login", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + ENGINE_ENV);
  addon.eval('__spawn(1, "raid1")');
  // How many textures wear the health fill's first mask (every widget the stub made, retired rows' edges included).
  const wearing = () => addon.eval(`local m = Vanguard_RaidUnitButton1.health:GetStatusBarTexture().__masks[1] local n = 0
    for _, w in ipairs(__wfgStub.frames) do if w.__masks and w.__masks[1] == m then n = n + 1 end end return n`);
  const atLogin = wearing();
  expect(atLogin, "the fill, the pill and the edges").toBeGreaterThan(1);
  for (let i = 0; i < 4; i++) {
    addon.eval('local s = ns.GetModule("RaidAuras").settings s.debuffs = (s.debuffs == 2) and 3 or 2 ns.RestartModule("RaidAuras")');
    addon.update(0.5);
  }
  expect(wearing(), "after four rebuilds of the rows").toBe(atLogin);
  expect(addon.eval("return #ns.errors")).toBe(0);
});

it("H74-r-2 raid tiles: Shield's cut is no deeper than the room the first debuff icon and role mark leave, in whole pixels", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + "__wfgStub.setScreen(1920, 1080) __members = 0 GetNumGroupMembers = function() return __members end");
  addon.eval('ns.Theme.Settings().hudLook = "shield" ns.Theme.Refresh() __spawn(1, "raid1")');
  // The room under the first debuff icon's bottom-left corner, from the zones: its x, and 1 + power bar + 1 up.
  const room = addon.eval('local RF = ns.GetModule("RaidFrames") local z = RF.Zones(100, 48, 1) return z.debuffs[1] + 1 + RF.POWER + 1');
  expect(room, "the 7 units the cap names").toBe(7);
  for (const pixelScale of [false, true]) {
    addon.eval(`ns.Theme.SetPixelScale(${pixelScale})`);
    for (const n of [5, 25, 40]) {
      addon.eval(`__members = ${n}`);
      addon.fire("GROUP_ROSTER_UPDATE");
      addon.update(0.5);
      addon.eval("ns.Theme.Refresh()");
      const [cut, px] = addon.eval('local b, T = Vanguard_RaidUnitButton1, ns.Theme return { T.CornerAt(b, "BOTTOMLEFT"), T.Pixel(b) }');
      const label = `${n} players, pixel scale ${pixelScale}`;
      expect(cut, label).toBeLessThanOrEqual(room + 1e-6);
      expect(cut, `${label}: whole pixels`).toBeCloseTo(Math.round(cut / px) * px, 6);
      expect(cut, `${label}: not flattened`).toBeGreaterThan(0);
    }
  }
  expect(addon.eval("return #ns.errors")).toBe(0);
});

it("raid tiles: a dispel edge the client holds back keeps its masks through a look change, and takes the new shape once let go", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + ENGINE_ENV);
  addon.eval('__spawn(1, "raid1") __b = Vanguard_RaidUnitButton1.debuffRow.frame.__groups[1].buttons[1]');
  addon.eval('__wfgWorld.aurasSecret = true __wfgWorld.holdAccess(__b) ns.Theme.Settings().hudLook = "plain" ns.Theme.Refresh()');
  expect([addon.eval("return #(__b.__dispel[7].texture.__masks or {})"), addon.eval("return #ns.errors")], "held: the edge is left as it was, nothing caught").toEqual([2, 0]);
  expect(addon.eval("return #(Vanguard_RaidUnitButton1.health:GetStatusBarTexture().__masks or {})"), "the tile's own bars go square at once").toBe(0);
  addon.eval("__wfgWorld.releaseAccess(__b) __wfgWorld.aurasSecret = false");
  addon.fire("ADDON_RESTRICTION_STATE_CHANGED", 0, 0);
  addon.update(0.016);
  expect(addon.eval("return #(__b.__dispel[7].texture.__masks or {})"), "let go: the edge goes square too").toBe(0);
});

it("H74-r-R1 raid tiles: on a short tile with larger text the Dead / Offline word sits under the name row and over the power bar, never on the name", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV);
  addon.eval('__spawn(3, "raid3")');
  // Where the word's top and bottom fall, from the tile's top, in units, and the name row's bottom and the power bar's top.
  const span = (h, scale) => addon.eval(`ns.Theme.Settings().textScale = ${scale} ns.Theme.Refresh()
    local RF = ns.GetModule("RaidFrames") local z = RF.Zones(120, ${h}, 1)
    return { ${h} / 2 + z.down[1] - z.down[2] / 2, ${h} / 2 + z.down[1] + z.down[2] / 2, z.name[2] + z.name[4], ${h} - 1 - RF.POWER }`);
  for (const [h, scale] of [[36, 1.15], [36, 1.3], [38, 1.3], [40, 1.3], [48, 1.3], [36, 1]]) {
    const [top, bottom, nameBottom, powerTop] = span(h, scale);
    expect(top, `height ${h}, text ${scale}: not over the name row`).toBeGreaterThanOrEqual(nameBottom - 1e-6);
    expect(bottom, `height ${h}, text ${scale}: not onto the power bar`).toBeLessThanOrEqual(powerTop + 1e-6);
  }
  expect(span(48, 1.3).length, "the default tile keeps its place").toBe(4);
  addon.eval("ns.Theme.Settings().textScale = 1 ns.Theme.Refresh()");
  expect(addon.eval("local p = Vanguard_RaidUnitButton3.downText.__points.CENTER return p.y"), "the word is placed from its zone (4 under on the default tile)").toBe(-4);
});

it("raid tiles: Dead and Offline are said whole in the middle of the tile, and a centre mark (ready check, summon, rez) takes the middle while it shows", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV);
  addon.eval('__spawn(3, "raid3")');
  // Tile 3's down word: its text, shown, the number's text, anchored on the tile, and how far under the middle.
  const down = () => addon.eval("local b = Vanguard_RaidUnitButton3 local p = b.downText.__points.CENTER return { b.downText:GetText(), b.downText:IsShown(), b.status:GetText(), p.rel == b, p.y }");
  expect(down(), "offline: the word in the middle, 4 under it, no number").toEqual(["Offline", true, "", true, -4]);
  addon.eval('GetReadyCheckStatus = function() return "waiting" end');
  addon.fire("READY_CHECK", "raid1", 30);
  expect(addon.eval("return Vanguard_RaidUnitButton3.downText:IsShown()"), "a ready check's mark takes the middle").toBe(false);
});

// A frame's rect in UIParent units (TEST-ONLY reads): { l, r, b, t }.
const rectOf = (addon, lua) => addon.eval(`local f = ${lua} local s = f:GetEffectiveScale() / UIParent:GetEffectiveScale()
  return { l = f:GetLeft() * s, r = f:GetRight() * s, b = f:GetBottom() * s, t = f:GetTop() * s }`);

it("a big raid's grid stands over the Standards layout's tall player banner and its name plate, on every common canvas, and a layout change moves it", () => {
  for (const [w, h] of [[1366, 768], [1920, 1080], [2560, 1440]]) {
    const addon = loggedIn(`__wfgStub.setScreen(${w}, ${h})` + UNITS_ENV + RAID_ENV);
    addon.eval("ns.SetHudLayout('standards')");
    const plate = rectOf(addon, "ns.MoverFrame('uf_player')");
    // The banner with its name plate over it (Modules/UnitFrameBanners.lua BN.PLATE: 7 + 18).
    plate.t += 25;
    for (const n of [25, 40]) {
      addon.slash(`preview ${n}`);
      expect(addon.eval(`return Vanguard_RaidPreviewTile${n} ~= nil and Vanguard_RaidPreviewTile${n}:IsVisible()`), `${w}x${h}: ${n} sample tiles`).toBe(true);
      const hits = [];
      for (let i = 1; i <= n; i++) if (overlaps(rectOf(addon, `Vanguard_RaidPreviewTile${i}`), plate)) hits.push(i);
      expect(hits, `${w}x${h}, ${n} players: no tile on the banner`).toEqual([]);
    }
    addon.slash("preview off");
    addon.eval("ns.SetHudLayout('centered')");
    expect(addon.eval("return ns.GetModule('RaidFrames').SpotFor(25)[4]"), `${w}x${h}: Centered keeps the usual spot`).toBeLessThanOrEqual(344);
  }
});

it("raid tiles: the Dead / Offline word is centred in the tile", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV);
  addon.eval('__spawn(3, "raid3")');
  expect(addon.eval("return Vanguard_RaidUnitButton3.downText.__justifyH"), "centred, not left").toBe("CENTER");
});
