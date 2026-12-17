// strips: Vanguard's real Lua in the TEST-ONLY headless client (scripts/lib/lua-harness.mjs).

import { expect, it } from "vitest";
import { createAddon } from "../lib/lua-harness.mjs";
import { luaValue } from "../lib/lua-emit.mjs";
import { CLICK_LUA, chatHas, expectErrors, HEALING_ENV, MICRO_ENV, PANEL_OPENERS, PLATE_ENV, RAID_ENV, STRIPS_ENV, STRIP_ENV, TIDY_ENV, UI_ENV, UNITS_ENV, block, borderOf, button, isTok, later, loggedIn, pinned, putAway, SETUP_DONE, setCombat, strips } from "./helpers.mjs";

// TEST-ONLY damage meter: someone else's line, then yours at 1234.5 per second.
const DPS_ENV = `
  __dps = { combatSources = { { isLocalPlayer = false, amountPerSecond = 999 }, { isLocalPlayer = true, amountPerSecond = 1234.5 } } }
  Enum = Enum or {} Enum.DamageMeterSessionType = { Current = 1 } Enum.DamageMeterType = { Dps = 1 }
  C_DamageMeter = { GetCombatSessionFromType = function(kind, what) __asked = { kind, what } return __dps end }
`;
it("the info strip and the quest tracker start under a round minimap's band; under a square map the strip joins on at its foot (B6-1)", () => {
  // The strip's top, the map holder's bottom, and the tracker's default spot, for a profile's minimap shape.
  const spots = (shape) => loggedIn(UI_ENV + TIDY_ENV + UNITS_ENV, { savedVariables: `VanguardDB.profiles = { Default = { Minimap = { shape = "${shape}" } } }` })
    .eval("return { Vanguard_InfoStrip:GetTop(), Vanguard_Minimap:GetBottom(), ns.GetModule('InfoStrip').TrackerPoint()[4], { ns.MoverPoint('infostrip') } }");
  const [stripTop, mapBottom, tracker, spot] = spots("round");
  expect(stripTop, "round: the strip starts at or under the holder's bottom, band included").toBeLessThanOrEqual(mapBottom);
  expect([spot[3], tracker], "round: the strip's home and the tracker's default spot drop by the 20-unit band").toEqual([-220, -220 - 18 * 7 - 4 - 6]);
  const square = spots("square");
  expect(square[0] - square[1], "square: the strip's top on the map's foot, so the two read as one card").toBeCloseTo(0, 6);
  expect(square[2] - square[3][3], "square: the tracker's default spot 6 under the strip's seventh row").toBeCloseTo(-18 * 7 - 4 - 6, 6);
});
it("H47-10-4 a /reload in a fight with a round minimap still puts the strip's home under the band", () => {
  const sv = 'VanguardDB.profiles = { Default = { Minimap = { shape = "round" } } }';
  const addon = loggedIn("__wfgStub.inCombat = true\n" + UI_ENV + TIDY_ENV + UNITS_ENV, { savedVariables: sv });
  expect(addon.eval("return { ns.MoverPoint('infostrip') }")[3], "in the fight, before the map is built").toBe(-220);
  setCombat(addon, false);
  expect(addon.eval("return Vanguard_InfoStrip:GetTop() <= Vanguard_Minimap:GetBottom()"), "after it, clear of the map").toBe(true);
});
it("the info strip: your DPS in the last fight, from the game's damage meter", () => {
  const addon = loggedIn(UNITS_ENV + DPS_ENV + CLICK_LUA);
  const before = addon.eval("return Vanguard_InfoStrip:GetHeight()");
  expect(block(addon, "dps").shown, "off until you turn it on").toBe(false);
  addon.slash("");
  addon.eval('ns.Options.Show("map")');
  addon.eval(`__click("Your DPS in the last fight")`);
  expect([block(addon, "dps").text, addon.eval("return __asked"), addon.eval("return Vanguard_InfoStrip:GetHeight()")], "your line's figure, the current fight's DPS, on a row of its own (the rows close up, so one more than before)").toEqual(["1.2K dps", [1, 1], before + 18]);
  setCombat(addon, true);
  addon.eval("__dps.combatSources[2].amountPerSecond = 2500");
  addon.fire("DAMAGE_METER_RESET");
  expect(addon.eval("return ns.GetModule('InfoStrip').DPS()"), "in a fight it isn't read (the client hides it)").toBe(null);
  setCombat(addon, false);
  expect(block(addon, "dps").text, "when the fight ends it shows that fight's").toBe("2.5K dps");
  // Runs lua, ends a fight, and says whether the DPS block shows.
  const hidden = (lua) => { addon.eval(lua); addon.fire("PLAYER_REGEN_ENABLED"); return block(addon, "dps").shown; };
  expect([hidden("__dps.combatSources[2].amountPerSecond = { __secret = true }"), hidden("__dps = { __secret = true }"), hidden("__dps = {}"), hidden("__dps = nil")], "hidden figures, a hidden fight, no fight: nothing shows").toEqual([false, false, false, false]);
  expect(addon.eval("return Vanguard_InfoStrip:GetHeight()"), "and the fourth row goes").toBe(before);
  addon.eval("Enum = Enum or {} Enum.DamageMeterSessionType = { Current = 1 } Enum.DamageMeterType = { Dps = 1 } __dps = { combatSources = { { isLocalPlayer = true, amountPerSecond = 0 } } }");
  expect(hidden(""), "no damage done: nothing shows").toBe(false);
  addon.eval("__asked = nil Enum.DamageMeterSessionType = nil Enum.DamageMeterType = nil");
  expect([addon.eval("return ns.GetModule('InfoStrip').DPS()"), addon.eval("return __asked")], "without the client's enums the meter is not asked with guessed numbers").toEqual([null, null]);
  const bare = loggedIn(UNITS_ENV, { savedVariables: "VanguardDB.profiles = { Default = { InfoStrip = { dps = true } } }" });
  bare.fire("PLAYER_REGEN_ENABLED");
  expect(block(bare, "dps").shown, "a client without the damage meter shows nothing").toBe(false);
});
it("the info strip: your place in the last fight's DPS, in a group", () => {
  const addon = loggedIn(UNITS_ENV + DPS_ENV + CLICK_LUA);
  const before = addon.eval("return Vanguard_InfoStrip:GetHeight()");
  expect(block(addon, "rank").shown, "off until you turn it on").toBe(false);
  addon.slash("");
  addon.eval('ns.Options.Show("map")');
  addon.eval(`__click("Your DPS place in the group")`);
  expect([block(addon, "rank").text, isTok(addon, block(addon, "rank").color, "text2"), addon.eval("return Vanguard_InfoStrip:GetHeight()")], "second of two, on a row of its own (the rows close up, so one more than before)").toEqual(["#2 of 2", true, before + 18]);
  addon.eval("__dps.combatSources = { __dps.combatSources[2], __dps.combatSources[1], { isLocalPlayer = false } }");
  addon.fire("PLAYER_REGEN_ENABLED");
  expect([block(addon, "rank").text, isTok(addon, block(addon, "rank").color, "gold")], "at the top of three, in gold").toEqual(["#1 of 3", true]);
  // Ends a fight after lua and says whether the place shows.
  const shown = (lua) => { addon.eval(lua); addon.fire("DAMAGE_METER_RESET"); return block(addon, "rank").shown; };
  expect([shown("__dps.combatSources = { __dps.combatSources[1] }"), shown("__dps.combatSources = { { isLocalPlayer = false }, { isLocalPlayer = false } }"), shown("__dps = { __secret = true }")],
    "alone, not in the list, or a hidden fight: nothing shows").toEqual([false, false, false]);
  const bare = loggedIn(UNITS_ENV, { savedVariables: "VanguardDB.profiles = { Default = { InfoStrip = { rank = true } } }" });
  bare.eval("Enum = Enum or {} Enum.DamageMeterSessionType = { Current = 1 } Enum.DamageMeterType = { Dps = 1 } C_DamageMeter = { GetCombatSessionFromType = function() __asked = true return { combatSources = { { isLocalPlayer = true }, {} } } end }");
  bare.fire("PLAYER_REGEN_ENABLED");
  expect([block(bare, "rank").shown, bare.eval("return __asked == nil")], "a client whose meter had no enums at login is not asked").toEqual([false, true]);
});
it("the info strip's fight reads, shared with Fight history: your line and the fight's length", () => {
  const addon = loggedIn("Enum.DamageMeterSessionType = { Current = 1 } Enum.DamageMeterType = { Dps = 1 }");
  // Your line's DPS, its place and the list's length, and the fight's seconds (false for none).
  const read = () => addon.eval("local IS = ns.GetModule('InfoStrip') local line, place, count = IS.MyLine() return { line and line.amountPerSecond or false, place or false, count or false, IS.FightSeconds() or false }");
  expect(read(), "no fight yet: nothing").toEqual([false, false, false, false]);
  addon.eval("__wfgWorld.damageSession = { combatSources = { { isLocalPlayer = false, amountPerSecond = 500 }, { isLocalPlayer = true, amountPerSecond = 412 } }, durationSeconds = 83 }");
  expect(read(), "second of two at 412, in an 83 s fight").toEqual([412, 2, 2, 83]);
  addon.eval("__wfgWorld.damageSession.durationSeconds = nil __wfgWorld.damageSeconds = 61");
  expect(read()[3], "the meter's own figure when the session has none").toBe(61);
  addon.eval("__wfgWorld.damageSession.durationSeconds = __wfgWorld.secret(83) __wfgWorld.damageSeconds = __wfgWorld.secret(83)");
  expect(read()[3], "a hidden length is not read").toBe(false);
  addon.eval("__wfgWorld.damageSession.durationSeconds = nil C_DamageMeter.GetSessionDurationSeconds = nil");
  expect(read()[3], "a client without the meter's figure").toBe(false);
  setCombat(addon, true);
  expect(read(), "in a fight nothing is read").toEqual([false, false, false, false]);
});
// The joined card's look: joined, the map's own foot diamonds shown, the strip's foot diamonds shown, the map's bottom
// left and the strip's top right corner looks, and whether the strip is the map's width.
const CARD_LOOK = `local M, T = ns.GetModule("Minimap"), ns.Theme
  local strip = M.stripFoot or {}
  return { M.StripDocked(), M.foot[1]:IsShown(), M.foot[2]:IsShown(), strip[1] ~= nil and strip[1]:IsShown(), strip[2] ~= nil and strip[2]:IsShown(),
    tostring(T.CornerLook(Vanguard_Minimap, "BOTTOMLEFT")), tostring(T.CornerLook(Vanguard_InfoStrip, "TOPRIGHT")),
    math.abs(Vanguard_InfoStrip:GetWidth() - Vanguard_Minimap:GetWidth()) < 0.001 }`;
// The Standard dress: whether the plate and the strip's trim show, the top corner diamonds, the hem's corner look, the
// strip's height, and how far the crossbar reaches past the strip's right edge.
const DRESS = `local MS = ns.GetModule("Minimap").Standard
  local corners = ns.GetModule("Minimap").corners
  local f = Vanguard_InfoStrip
  return { MS.plate ~= nil and MS.plate:IsShown(), MS.trim ~= nil and MS.trim:IsShown(), corners[1]:IsShown(), corners[2]:IsShown(),
    tostring(ns.Theme.CornerLook(f, "BOTTOMLEFT")), f:GetHeight(), MS.barEdge and math.floor(MS.barEdge:GetRight() - f:GetRight() + 0.5),
    MS.hemFill and MS.hemFill:IsVisible() and math.floor(MS.hemFill:GetHeight() + 0.5) }`;
it("the info strip joins on under a square minimap as one card in the Standard dress: square where they meet, the map's width", () => {
  const addon = loggedIn(UI_ENV + TIDY_ENV + UNITS_ENV + STRIP_ENV);
  addon.advance(0.1);
  expect(addon.eval(CARD_LOOK), "joined: no corner diamonds under the dress, the seam's corners square, one width").toEqual([true, false, false, false, false, "nil", "nil", true]);
  expect(addon.eval("return Vanguard_InfoStrip:GetTop() - Vanguard_Minimap:GetBottom()"), "the strip's top on the map's foot").toBeCloseTo(0, 6);
  expect(addon.eval(DRESS), "dressed: the zone plate and the trim, no top diamonds, the strip's corners square over its pointed hem (16 deep), 4 more over its rows (under the rod), the rod 3 past the side (in whole pixels)").toEqual([true, true, false, false, "nil", 80, 3, 16]);
  expect(isTok(addon, addon.eval("return ns.GetModule('Minimap').Standard.bar.__vertexColor"), "accent"), "the crossbar wears the accent").toBe(true);
  addon.eval('ns.Theme.Settings().variant = "contrast" ns.Theme.Refresh()');
  expect(addon.eval(CARD_LOOK).slice(0, 5), "High contrast drops the dress: the bottom diamonds on the strip's foot").toEqual([true, false, false, true, true]);
  expect(addon.eval(DRESS).slice(0, 6), "and the plate, the trim and the hem go, the top diamonds come back").toEqual([false, false, true, true, "rounded", 76]);
  expect(isTok(addon, addon.eval("return ns.GetModule('Minimap').stripFoot[1].__vertexColor"), "accent"), "the strip's foot diamonds wear the accent").toBe(true);
  addon.eval('ns.Theme.Settings().variant = "default" ns.Theme.Refresh()');
  expect(addon.eval(DRESS).slice(0, 2), "the default look dresses it again").toEqual([true, true]);
  addon.eval('ns.SetMoverPoint("infostrip", "TOPRIGHT", "TOPRIGHT", -40, -500)');
  expect(addon.eval(CARD_LOOK), "dragged away: the map's own foot back, the strip's gone, round corners, its own width").toEqual([false, true, true, false, false, "rounded", "rounded", false]);
  expect(addon.eval(DRESS).slice(0, 6), "and undressed: the strip's own corners and height").toEqual([false, false, true, true, "rounded", 76]);
  expect(addon.eval("return Vanguard_InfoStrip:GetWidth()"), "the strip's own width again").toBe(182);
});
// Whether the zone name stands on the plate, how far the plate's top rises over the map's, and the zone button's top
// click inset.
const ZONE_SPOT = `local M = ns.GetModule("Minimap") local MS = M.Standard
  local _, to = M.zone:GetPoint()
  return { to == MS.plate, math.floor(MS.plate:GetTop() - M.holder:GetTop() + 0.5), math.floor(M.zoneButton.__hitInsets[3] + 0.5) }`;
it("the Standard dress: with all seven rows the hem steps aside, so it never hangs over the quest tracker under them", () => {
  const addon = loggedIn(UI_ENV + TIDY_ENV + UNITS_ENV + STRIP_ENV);
  addon.advance(0.1);
  // Whether the hem shows, and whether the strip's bottom edge is drawn (the shape leaves it open under the hem).
  const hem = (rows) => addon.eval(`local IS = ns.GetModule("InfoStrip") IS.rows = ${rows} IS.FitHem()
    local f, drawn = IS.frame, false
    for _, r in ipairs({ f:GetRegions() }) do
      if r:IsShown() and r:GetObjectType() == "Texture" and r:GetHeight() < 2 and r:GetWidth() > 100 and math.abs(r:GetBottom() - f:GetBottom()) < 0.01 then drawn = true end
    end
    return { ns.GetModule("Minimap").Standard.hem:IsShown(), drawn }`);
  expect(hem(7), "seven rows: no hem, the strip's own bottom edge").toEqual([false, true]);
  expect(hem(4), "four rows: the hem hangs under an open bottom").toEqual([true, false]);
});
it("the Standard dress: the hem's outline art keeps its lines a pixel and the hem near 16 deep at every UI scale", () => {
  const addon = loggedIn(UI_ENV + TIDY_ENV + UNITS_ENV + STRIP_ENV);
  addon.advance(0.1);
  // The outline art's name and the hem's depth, in whole units, for a pixel that many units wide.
  const pick = (px) => addon.eval(`local art, depth = ns.GetModule("Minimap").Standard.HemLine(${px}) return { art:match("HemLine%d+"), math.floor(depth + 0.5) }`);
  expect([1, 0.711, 0.5, 0.36].map(pick), "a unit a pixel, 1080p at scale 1, 4K at scale 1.4 and at 1")
    .toEqual([["HemLine16", 15], ["HemLine24", 16], ["HemLine32", 16], ["HemLine48", 17]]);
});
it("the Standard dress: the zone plate spans the zone name and its pads, the name shrinking to fit the zone button's room", () => {
  const addon = loggedIn(UI_ENV + TIDY_ENV + UNITS_ENV + STRIP_ENV);
  addon.advance(0.1);
  // The plate's width less its two pads, the zone name's text scale and how much narrower than the zone button it is.
  const plate = () => addon.eval(`local M = ns.GetModule('Minimap') local MS = M.Standard
    return { MS.plate:GetWidth() - 2 * MS.PLATE.pad, M.zone:GetTextScale(), M.zoneButton:GetWidth() - MS.plate:GetWidth() }`);
  // Stands in a zone of that name.
  const zone = (name) => addon.eval(`GetMinimapZoneText = function() return '${name}' end ns.GetModule('Minimap').UpdateZone()`);
  zone("Elwynn");
  const short = plate();
  expect(short[0], "a short name: the plate is its width").toBeCloseTo(addon.eval("return ns.GetModule('Minimap').zone:GetUnboundedStringWidth()"), 0);
  expect(short[1], "at its full size").toBe(1);
  zone("TEST-ONLY Featherton Hold");
  const longer = plate();
  expect(longer[1], "a longer name shrinks, no smaller than the small text (10 of the zone's 13)").toBeLessThan(1);
  expect(longer[1]).toBeGreaterThanOrEqual(10 / 13 - 1e-9);
  expect(longer[0], "and fills the room").toBeCloseTo(addon.eval("return ns.GetModule('Minimap').Standard.NameRoom()"), 0);
  zone(`${"TEST-ONLY Long".repeat(8)}`);
  const longest = plate();
  expect(longest[1], "a very long name stops at the floor and is cut short").toBe(10 / 13);
  expect(longest[2], "the plate no wider than the zone button (to a pixel), clear of the top corners' slots").toBeGreaterThan(-1);
  expect(addon.eval(ZONE_SPOT), "the name on the plate, which rises 6 over the map's top, and the zone button's clicks reach up over it")
    .toEqual([true, 6, -6]);
  addon.eval('ns.SetMoverPoint("infostrip", "TOPRIGHT", "TOPRIGHT", -40, -500)');
  expect(addon.eval(ZONE_SPOT), "undressed: the name back on the top band, the clicks on it alone").toEqual([false, 6, 0]);
  expect(addon.eval("local M = ns.GetModule('Minimap') return { M.zone:GetTextScale(), M.zone:GetWidth() }"),
    "at its full size and the band's width again").toEqual([1, addon.eval("local M = ns.GetModule('Minimap') return M.ZoneWidth(M.size)")]);
});
it("the joined card: a hidden strip gives the map its foot back, and a UI scale change keeps the strip on the map's foot", () => {
  const addon = loggedIn(UI_ENV + TIDY_ENV + UNITS_ENV + STRIP_ENV);
  addon.advance(0.1);
  const IS = "ns.GetModule('InfoStrip')";
  addon.eval(`${IS}.settings.visibility = "hidden" ${IS}.ApplyVisibility()`);
  expect(addon.eval(CARD_LOOK).slice(0, 3), "the strip hidden: the map's own foot diamonds").toEqual([false, true, true]);
  addon.eval(`${IS}.settings.visibility = "always" ${IS}.ApplyVisibility()`);
  expect(addon.eval(CARD_LOOK)[0], "shown again: joined again").toBe(true);
  const spot = "return { Vanguard_InfoStrip:GetHeight(), Vanguard_QuestTracker.__points.TOPRIGHT.y }";
  const before = addon.eval(spot);
  addon.eval("Vanguard_InfoStrip:SetAlpha(0)");
  expect([addon.eval(CARD_LOOK)[0], addon.eval(spot)], "faded to nothing (On mouseover, the Calm HUD): still joined, the strip's height and the tracker's spot kept").toEqual([true, before]);
  addon.eval("Vanguard_InfoStrip:SetAlpha(1)");
  expect(addon.eval(CARD_LOOK)[0], "back in sight: joined").toBe(true);
  addon.eval("UIParent:SetScale(0.8)");
  addon.fire("UI_SCALE_CHANGED");
  expect(addon.eval("return Vanguard_InfoStrip:GetTop() - Vanguard_Minimap:GetBottom()"), "after a scale change the strip's top is still on the map's foot").toBeCloseTo(0, 6);
  expect(addon.eval(CARD_LOOK)[0], "and still joined").toBe(true);
});
it("the info strip under the minimap", () => {
  const addon = loggedIn(UNITS_ENV + STRIP_ENV + CLICK_LUA);
  const dur = block(addon, "durability");
  expect(dur.text === "9% durability" && isTok(addon, dur.color, "bad"), "your most worn item, red at 10% or less").toBe(true);
  addon.eval("__dur[7] = { 50, 100 } __dur[1] = { 20, 100 }");
  addon.fire("UPDATE_INVENTORY_DURABILITY");
  expect(isTok(addon, block(addon, "durability").color, "warn"), "orange at 25% or less").toBe(true);
  addon.eval("__dur[1] = { 90, 100 }");
  addon.fire("UPDATE_INVENTORY_DURABILITY");
  expect(block(addon, "durability").text === "50% durability" && isTok(addon, block(addon, "durability").color, "text"), "plain above that").toBe(true);
  expect(block(addon, "bags").text, "free slots across the five bags").toBe("12 free");
  expect([block(addon, "system").text, block(addon, "gold").text, block(addon, "clock").text], "fps and latency, gold, the time").toEqual(["58 fps · 64 ms", "12g 34s 7c", "21:04"]);
  expect(block(addon, "ammo").shown, "a mage carries no ammo").toBe(false);
  addon.eval("__fps = 30 __money = 507 __wfgStub.advance(1.1)");
  expect(block(addon, "system").text, "fps waits for the third second").toBe("58 fps · 64 ms");
  addon.eval("__wfgStub.advance(2.2)");
  addon.fire("PLAYER_MONEY");
  expect([block(addon, "system").text, block(addon, "gold").text], "then updates; under a gold, no gold part").toEqual(["30 fps · 64 ms", "5s 7c"]);
  addon.eval("C_Container.GetContainerNumFreeSlots = function() return 0 end");
  addon.fire("BAG_UPDATE_DELAYED");
  expect(isTok(addon, block(addon, "bags").color, "bad"), "full bags are red").toBe(true);
  addon.slash("");
  addon.eval('ns.Options.Show("map")');
  addon.eval('__click("Gold")');
  expect(block(addon, "gold").shown, "a block turns off at once").toBe(false);
  expect(addon.eval('local M = ns.GetModule("Minimap") local p, r, x, y = ns.MoverPoint("infostrip") return { p, r, x, y == M.FootY(M.settings) }'),
    "the strip is movable, joined on under the minimap").toEqual(["TOPRIGHT", "TOPRIGHT", -12, true]);
});
it("the info strip lays its blocks out again only when a block's text width or shown state changed, not on every tick", () => {
  const addon = loggedIn(UNITS_ENV + STRIP_ENV + CLICK_LUA);
  // Town run counts its reasons a moment after login (one block may appear then): the quiet seconds start after it.
  addon.advance(0.5);
  addon.eval(`__moves = 0 for _, fs in pairs(ns.GetModule("InfoStrip").fonts) do
    local clear = fs.ClearAllPoints fs.ClearAllPoints = function(self) __moves = __moves + 1 return clear(self) end end`);
  addon.eval("__wfgStub.advance(10)");
  expect(addon.eval("return __moves"), "ten quiet seconds leave every anchor alone").toBe(0);
  addon.eval("__fps = 130 __wfgStub.advance(3.1)");
  expect(addon.eval("return __moves") > 0, "a text that changed width lays the strip out once more").toBe(true);
  addon.eval("__moves = 0 ns.GetModule('InfoStrip').UpdateAll()");
  expect(addon.eval("return __moves") > 0, "UpdateAll always lands a full fit").toBe(true);
});

it("the info strip: the day and date with a calendar button", () => {
  const addon = loggedIn(UNITS_ENV + STRIP_ENV + 'date = function(f) return f == "%a %d %b" and "Tue 13 Oct" or "21:04" end __opened = 0 ToggleCalendar = function() __opened = __opened + 1 end');
  const button = "Vanguard_InfoStripCalendar";
  const dateAnchor = 'local p = ns.GetModule("InfoStrip").fonts.date.__points.LEFT return { p.rel == ns.GetModule("InfoStrip").fonts.clock, p.relPoint, p.x }';
  expect(addon.eval(dateAnchor), "the date sits right after the time").toEqual([true, "RIGHT", 8]);
  addon.eval('ns.Settings("InfoStrip").clock = false ns.GetModule("InfoStrip").atLogin.clock = false ns.GetModule("InfoStrip").UpdateAll()');
  expect(addon.eval(dateAnchor), "with the time off, the date takes the row's left edge").toEqual([false, "TOPLEFT", 6]);
  addon.eval('ns.Settings("InfoStrip").clock = true ns.GetModule("InfoStrip").UpdateAll()');
  expect([block(addon, "date").text, addon.eval(`return ${button}:IsShown()`)], "the day and date, with the button beside them").toEqual(["Tue 13 Oct", true]);
  expect(addon.eval(`return { ${button}:GetWidth(), ns.FrameState("vgGlyph")[${button}].__texture:match("(%a+)$") }`), "the button is an 18-unit slot with the calendar icon").toEqual([18, "Calendar"]);
  addon.eval(`${button}.__scripts.OnClick(${button}) ${button}.__scripts.OnEnter(${button}) ${button}.__scripts.OnLeave(${button})`);
  expect(addon.eval("return __opened"), "a click opens the calendar").toBe(1);
  addon.eval("ToggleCalendar = nil");
  addon.eval(`${button}.__scripts.OnClick(${button})`);
  expect(addon.eval("return #ns.errors"), "a client without it does nothing, without an error").toBe(0);
  addon.eval('ns.Settings("InfoStrip").date = false ns.GetModule("InfoStrip").UpdateAll()');
  expect([block(addon, "date").shown, addon.eval(`return ${button}:IsShown()`)], "turned off, the date and its button go").toEqual([false, false]);
  addon.eval('ns.Settings("InfoStrip").date = true __wfgStub.advance(60)');
  expect(block(addon, "date").shown, "and come back on the next minute's tick").toBe(true);
});
it("the info strip's free slots leave out a soul bag's, as the menu bar's backpack does: full general bags read 0 free, in red", () => {
  const addon = loggedIn(STRIP_ENV + `
    __space = { [0] = { 16, 0, 0 }, [1] = { 10, 0, 0 }, [2] = { 10, 0, 0 }, [3] = { 20, 18, 256 }, [4] = { 10, 0, 0 } }
    C_Container.GetContainerNumSlots = function(bag) return (__space[bag] or { 0 })[1] end
    C_Container.GetContainerNumFreeSlots = function(bag) local s = __space[bag] or { 0, 0 } return s[2], s[3] end`);
  addon.fire("BAG_UPDATE_DELAYED");
  const bags = block(addon, "bags");
  expect([bags.text, isTok(addon, bags.color, "bad")], "the soul bag's 18 free slots don't count").toEqual(["0 free", true]);
});
// TEST-ONLY: the game's reminder line and the system chat colour.
const ALARM_ENV = `CALENDAR_EVENT_ALARM_MESSAGE = "%s is about to begin." ChatTypeInfo = { SYSTEM = { r = 1, g = 1, b = 0 } }`;
it("with the strip's clock putting the calendar button away, a calendar event's reminder still comes up in chat", () => {
  const addon = loggedIn(STRIP_ENV + ALARM_ENV);
  addon.fire("CALENDAR_EVENT_ALARM", "TEST-ONLY Molten Core", 20, 0);
  addon.fire("CALENDAR_EVENT_ALARM", { __secret: true }, 20, 0);
  expect(addon.chat().filter((l) => /is about to begin/.test(l)), "the game's line, once (a hidden title is left out)").toEqual(["TEST-ONLY Molten Core is about to begin."]);
  const ruled = loggedIn(STRIP_ENV + ALARM_ENV + "Enum.GameRule = { IngameCalendarDisabled = 7 } C_GameRules = { IsGameRuleActive = function(rule) return rule == 7 end }");
  ruled.fire("CALENDAR_EVENT_ALARM", "TEST-ONLY Molten Core", 20, 0);
  const off = loggedIn(STRIP_ENV + ALARM_ENV, { savedVariables: "VanguardDB.profiles = { Default = { InfoStrip = { clock = false } } }" });
  off.fire("CALENDAR_EVENT_ALARM", "TEST-ONLY Molten Core", 20, 0);
  expect([ruled, off].map((a) => a.chat().filter((l) => /is about to begin/.test(l)).length), "none where the realm has no calendar, or with the clock block off (the game's button prints it)").toEqual([0, 0]);
});
it("a click on the info strip's time opens the game's clock window, or turns off its alarm while it rings", () => {
  const addon = loggedIn(STRIP_ENV + `__calls = {}
    ToggleTimeManager = function() __calls[#__calls + 1] = "window" end
    TimeManager_IsAlarmFiring = function() return __ringing == true end
    TimeManager_TurnOffAlarm = function() __calls[#__calls + 1] = "alarm off" __ringing = false end`);
  // Clicks the strip's time.
  const click = () => addon.eval("Vanguard_InfoStripClock.__scripts.OnClick(Vanguard_InfoStripClock)");
  click();
  addon.eval("__ringing = true");
  click();
  expect(addon.eval("return { __calls, Vanguard_InfoStripClock:IsShown(), Vanguard_InfoStripClock.__points.TOPLEFT.rel == ns.GetModule('InfoStrip').fonts.clock }"), "the window, then the ringing alarm off; the hit area covers the time")
    .toEqual([["window", "alarm off"], true, true]);
  addon.eval('ns.Settings("InfoStrip").clock = false ns.GetModule("InfoStrip").atLogin.clock = false ns.GetModule("InfoStrip").Paint("clock")');
  expect(addon.eval("return Vanguard_InfoStripClock:IsShown()"), "with the time off, nothing takes its clicks").toBe(false);
});
it("the info strip's time follows the game's clock (realm or local, 12 or 24 hours), and its tooltip shows both", () => {
  const addon = loggedIn(STRIP_ENV + `__wanted = {}
    GameTime_GetTime = function(ampm) __wanted[#__wanted + 1] = ampm return __twelve and "9:04 PM" or "21:04" end
    GameTime_GetGameTime = function(ampm) return ampm and "9:04 PM" end
    GameTime_GetLocalTime = function() return nil end`);
  addon.eval("__twelve = true __wfgStub.advance(1.1)");
  expect([block(addon, "clock").text, addon.eval("return __wanted[#__wanted]")], "the game's own clock text, asked with AM/PM").toEqual(["9:04 PM", true]);
  addon.eval("Vanguard_InfoStripClock.__scripts.OnEnter(Vanguard_InfoStripClock)");
  const tip = addon.eval("local out = {} for i, l in ipairs(GameTooltip.__lines) do out[i] = l.text .. '|' .. (l.right or '') end return out");
  expect(tip, "the realm time (a time the client can't give is left out) and the click").toEqual(["Time|", "Realm time|9:04 PM", "Click: the game's clock and alarm|"]);
  addon.eval("Vanguard_InfoStripClock.__scripts.OnLeave(Vanguard_InfoStripClock)");
  expect(addon.eval("return GameTooltip:IsShown()"), "and goes with the mouse").toBe(false);
});
it("the info strip's date is the day of the time beside it: the realm's date while the game's clock shows realm time", () => {
  const addon = loggedIn(STRIP_ENV + `GameTime_GetTime = function() return "23:30" end
    date = function(f) return f == "%a %d %b" and "Tue 14 Oct" or "05:30" end
    __local = false GetCVarBool = function(name) return name == "timeMgrUseLocalTime" and __local end
    C_DateAndTime = { GetCurrentCalendarTime = function() return __realm end }
    __realm = { weekday = 2, monthDay = 3, month = 10, year = 2026 }`);
  // The date block's text after the minute's tick, with lua run first.
  const dateNow = (lua) => { addon.eval(lua + " ns.GetModule('InfoStrip').Paint('date')"); return block(addon, "date").text; };
  expect(dateNow(""), "realm time: the realm's Monday, not the computer's Tuesday").toBe("Mon 03 Oct");
  expect(dateNow("__local = true"), "local time: the computer's date").toBe("Tue 14 Oct");
  expect(dateNow("__local = false __realm = { weekday = { __secret = true }, monthDay = 3, month = 10 }"), "a realm date the client hides: the computer's").toBe("Tue 14 Oct");
});
it("the info strip's date is read again only when the time moves on, not every second (each realm date read is a new table)", () => {
  const addon = loggedIn(STRIP_ENV + `__time, __reads = "23:30", 0 GameTime_GetTime = function() return __time end
    GetCVarBool = function() return false end
    C_DateAndTime = { GetCurrentCalendarTime = function() __reads = __reads + 1 return { weekday = 2, monthDay = 3, month = 10 } end }`);
  addon.eval("__reads = 0 __wfgStub.advance(5)");
  expect(addon.eval("return __reads"), "five seconds in one minute: no read").toBe(0);
  addon.eval("__time = '23:31' __wfgStub.advance(1)");
  expect([addon.eval("return __reads"), block(addon, "date").text], "a new minute: read").toEqual([1, "Mon 03 Oct"]);
  addon.eval("__wfgStub.advance(3)");
  expect(addon.eval("return __reads"), "and once more on the next second, in case the date's clock turns over a moment later").toBe(2);
});
it("the info strip's calendar button counts the invites waiting, and is absent where the realm has no calendar", () => {
  const addon = loggedIn(STRIP_ENV + "__invites = 0 C_Calendar = { GetNumPendingInvites = function() return __invites end }");
  // The badge's text and whether its backing shows, after the game says the invites changed to n (Lua).
  const badge = (n) => { addon.eval(`__invites = ${n}`); addon.fire("CALENDAR_UPDATE_PENDING_INVITES"); return addon.eval("local IS = ns.GetModule('InfoStrip') return { IS.invites:GetText(), IS.invitesBack:IsShown() }"); };
  expect([badge("0"), badge("2"), badge("{ __secret = true }")], "none, two waiting, a hidden count").toEqual([["", false], ["2", true], ["", false]]);
  // The calendar button's tooltip lines with n invites waiting.
  const tip = (n) => addon.eval(`__invites = ${n} Vanguard_InfoStripCalendar.__scripts.OnEnter(Vanguard_InfoStripCalendar) local out = {} for i, l in ipairs(GameTooltip.__lines) do out[i] = l.text end return out`);
  expect([tip(0), tip(1), tip(3)], "the tooltip says how many wait").toEqual([["Calendar"], ["Calendar", "1 invite waiting"], ["Calendar", "3 invites waiting"]]);
  const ruled = loggedIn(STRIP_ENV + "Enum.GameRule = { IngameCalendarDisabled = 7 } C_GameRules = { IsGameRuleActive = function(rule) return rule == 7 end }");
  expect(ruled.eval("return { Vanguard_InfoStripCalendar == nil, #ns.errors }"), "no calendar button under the calendar-off rule, and no error").toEqual([true, 0]);
  ruled.fire("CALENDAR_UPDATE_PENDING_INVITES");
  expect(ruled.eval("return #ns.errors"), "nor on the invites event").toBe(0);
  const bare = loggedIn(STRIP_ENV);
  expect(bare.eval("return ns.GetModule('InfoStrip').invites:GetText()"), "a client without the calendar API shows no count").toBe("");
});
it("the info strip at Text size 130 %: wider and taller rows, every block placed again, and the longest texts still fit", () => {
  const addon = loggedIn(UNITS_ENV + STRIP_ENV + `GameTime_GetTime = function() return "12:59 PM" end
    date = function(f) return f == "%a %d %b" and "Wed 30 Sep" or "23:59" end
    __fps, __ammo, __money = 144, 1000, 9999999 __dur = { [1] = { 100, 100 } } GetNetStats = function() return 0, 0, 999, 999 end
    C_Container = { GetContainerNumFreeSlots = function() return 26 end } UnitClass = function() return "Hunter", "HUNTER" end`);
  addon.eval("ns.Theme.Settings().textScale = 1.3 ns.Theme.Refresh() __wfgStub.advance(1.1)");
  // The strip's width and height, a block's anchor offset down from the top, and the calendar button's.
  const layout = addon.eval(`local IS = ns.GetModule("InfoStrip")
    return { Vanguard_InfoStrip:GetWidth(), Vanguard_InfoStrip:GetHeight(), IS.fonts.gold.__points.LEFT.y, Vanguard_InfoStripCalendar.__points.RIGHT.y }`);
  const mapWidth = addon.eval("return Vanguard_Minimap:GetWidth()");
  expect(layout[0], "13-point text: joined on under the map, 1.3 times the map's width").toBeCloseTo(mapWidth * 1.3, 6);
  expect(layout.slice(1), "23-tall rows (four shown) under the rod's 4, each row's middle a row lower").toEqual([100, -38.5, -84.5]);
  // Text widths as the client draws them at 13 points: the harness's 6 units a letter at 10, grown by 1.3.
  const drawn = (key) => block(addon, key).text.length * 6 * 1.3;
  const width = layout[0];
  const pairs = [["durability", "bags"], ["system", "ammo"]];
  for (const [left, right] of pairs) expect(drawn(left) + drawn(right) + 12 + 8, `${block(addon, left).text} | ${block(addon, right).text}`).toBeLessThan(width);
  expect([block(addon, "clock").text, drawn("clock") + 8 + drawn("date") + 6 + 18 + 3 + 4 < width], "a 12-hour time, the date and the calendar button share the fourth row").toEqual(["12:59 PM", true]);
  addon.eval("ns.Theme.Settings().textScale = 0.8 ns.Theme.Refresh()");
  expect(addon.eval("return { Vanguard_InfoStrip:GetWidth(), Vanguard_InfoStrip:GetHeight() }"), "smaller text keeps today's strip, the map's width").toEqual([mapWidth, 80]);
});
it("the quest tracker's spot moves down with the info strip's taller rows, after a fight, unless it was moved", () => {
  const addon = loggedIn(UNITS_ENV + STRIP_ENV);
  addon.update(0);
  const foot = addon.eval('local M = ns.GetModule("Minimap") return M.FootY(M.settings)');
  // How far down the quest tracker's spot sits under the map's foot.
  const trackerY = () => addon.eval("return Vanguard_QuestTracker.__points.TOPRIGHT.y") - foot;
  expect(trackerY(), "at 100 % it sits 6 under the seventh row (the map's foot + 7 x 18 + 4)").toBeCloseTo(-136, 6);
  setCombat(addon, true);
  addon.eval("ns.Theme.Settings().textScale = 1.3 ns.Theme.Refresh()");
  expect(trackerY(), "in a fight it waits: the game's tracker is pinned to it").toBeCloseTo(-136, 6);
  setCombat(addon, false);
  expect(trackerY(), "after it, 7 rows of 23 lower down").toBeCloseTo(-171, 6);
  addon.eval('ns.SetMoverPoint("questtracker", "TOPRIGHT", "TOPRIGHT", -40, -500) ns.Theme.Settings().textScale = 1 ns.Theme.Refresh()');
  expect(trackerY() + foot, "a spot the player picked stays").toBe(-500);
});
it("the Bars and bags page's two tracker switches name the game's tracker, the one they change", () => {
  const addon = loggedIn(UI_ENV);
  const labels = addon.eval(`local out = {}
    for _, p in ipairs(ns.Options.PAGES) do if p.key == "bars" then for _, r in ipairs(p.rows()) do if type(r[2]) == "string" and r[2]:find("game's tracker") then out[#out + 1] = r[2] end end end end
    return out`);
  expect(labels, "each switch says it is the game's tracker's").toEqual(["The game's tracker under the info strip (reload)", "The game's tracker in the Vanguard look (reload)"]);
});
it("in a fight the info strip's calendar button says the calendar waits, and asks the game for nothing", () => {
  const addon = loggedIn(UNITS_ENV + STRIP_ENV + PANEL_OPENERS);
  setCombat(addon, true);
  addon.eval("Vanguard_InfoStripCalendar.__scripts.OnClick(Vanguard_InfoStripCalendar)");
  expect([chatHas(addon, /The calendar doesn't open from Vanguard in a fight/), addon.eval("return CalendarFrame == nil")], "a chat line, and no refused panel call").toEqual([true, true]);
});
it("in a fight the minimap's zone name says the world map waits, and asks the game for nothing", () => {
  const addon = loggedIn(UNITS_ENV + PANEL_OPENERS);
  setCombat(addon, true);
  addon.eval("Vanguard_MinimapZone.__scripts.OnClick(Vanguard_MinimapZone)");
  expect([chatHas(addon, /The world map doesn't open from Vanguard in a fight/), addon.eval("return WorldMapFrame == nil or not WorldMapFrame:IsShown()")], "a chat line, and the map stays shut").toEqual([true, true]);
  setCombat(addon, false);
  addon.eval("Vanguard_MinimapZone.__scripts.OnClick(Vanguard_MinimapZone)");
  expect(addon.eval("return WorldMapFrame:IsShown()"), "after the fight the click opens it").toBe(true);
});
it("the info strip: ammo, and clients that can't answer", () => {
  const hunter = loggedIn(UNITS_ENV + STRIP_ENV + '__units.player.class = "HUNTER"');
  expect(block(hunter, "ammo").text, "a hunter's ammo").toBe("ammo 412");
  hunter.eval("__ammo = 0");
  hunter.fire("UNIT_INVENTORY_CHANGED", "player");
  expect(block(hunter, "ammo").text === "ammo 0" && isTok(hunter, block(hunter, "ammo").color, "bad"), "out of ammo is red").toBe(true);
  hunter.eval('__units.player.class = "WARRIOR"');
  hunter.fire("BAG_UPDATE_DELAYED");
  expect(block(hunter, "ammo").shown, "a warrior with none shows nothing").toBe(false);
  hunter.eval("__needed = true C_PaperDollInfo = { AmmoNeeded = function() return __needed end }");
  hunter.fire("BAG_UPDATE_DELAYED");
  expect(block(hunter, "ammo").text, "a warrior whose gun needs ammo sees it, at 0").toBe("ammo 0");
  hunter.eval('__needed = false __units.player.class = "HUNTER"');
  hunter.fire("BAG_UPDATE_DELAYED");
  expect(block(hunter, "ammo").shown, "a hunter whose weapon needs none shows nothing").toBe(false);
  hunter.eval('__needed = "x"');
  hunter.fire("BAG_UPDATE_DELAYED");
  expect(block(hunter, "ammo").text, "an answer that isn't a yes or no falls back to the class").toBe("ammo 0");
  hunter.eval('C_PaperDollInfo = nil __units.player.class = "WARRIOR"');
  hunter.fire("BAG_UPDATE_DELAYED");
  hunter.eval('UnitClass = function() return "x", { __secret = true } end');
  hunter.fire("BAG_UPDATE_DELAYED");
  expect(block(hunter, "ammo").shown, "a hidden class shows nothing").toBe(false);
  const bare = loggedIn(UNITS_ENV + "GetMoney = function() return { __secret = true } end GetInventoryItemDurability = nil C_Container = nil GetFramerate = nil GetNetStats = nil");
  expect(["durability", "bags", "system", "gold", "clock"].map((k) => block(bare, k).shown), "no answer, no block").toEqual([false, false, false, false, false]);
});
it("the info strip: a warlock's soul shards, across the bags and the reagent bag", () => {
  const SHARDS = `__units.player.class = "WARLOCK" issecretvalue = function(v) return __wfgRawType(v) == "table" and rawget(v, "__secret") == true end
    __wfgWorld.bags[1][3] = { itemID = 6265 } __wfgWorld.bags[2][1] = { itemID = 2589, count = 5 }
    __wfgWorld.bags[5], __wfgWorld.bagSizes[5] = { [2] = { itemID = 6265, count = 2 } }, 4
`;
  const addon = loggedIn(UNITS_ENV + SHARDS + CLICK_LUA);
  expect([block(addon, "shards").text, block(addon, "ammo").shown], "three shards (one in a bag, two in the reagent bag), where ammo would be").toEqual(["shards 3", false]);
  addon.eval("__wfgWorld.bags[1][3] = nil __wfgWorld.bags[5][2] = nil");
  addon.fire("BAG_UPDATE_DELAYED");
  expect(block(addon, "shards").text === "shards 0" && isTok(addon, block(addon, "shards").color, "bad"), "none left is red").toBe(true);
  addon.eval("__wfgWorld.bags[1][3] = { itemID = { __secret = true } }");
  addon.fire("BAG_UPDATE_DELAYED");
  expect(block(addon, "shards").text, "a hidden item doesn't count").toBe("shards 0");
  addon.slash("");
  addon.eval('ns.Options.Show("map")');
  expect(addon.eval('return __click("Soul shards (warlocks)")') && block(addon, "shards").shown, "a switch turns it off at once").toBe(false);
  expect(block(loggedIn(UNITS_ENV + SHARDS + "C_Container.GetContainerItemInfo = nil"), "shards").shown, "a client that can't list bag items shows nothing").toBe(false);
  expect(block(loggedIn(UNITS_ENV), "shards").shown, "a mage carries no shards").toBe(false);
  expect(block(loggedIn(UNITS_ENV + 'UnitClass = function() return "x", { __secret = true } end'), "shards").shown, "a hidden class shows nothing").toBe(false);
});
// TEST-ONLY flight points: you stand at node 1, node 2 is a destination.
const TAXI_ENV = `
  __onTaxi = false
  hooksecurefunc = function(name, fn) local orig = _G[name] _G[name] = function(...) orig(...) fn(...) end end
  NumTaxiNodes = function() return 2 end
  TaxiNodeGetType = function(i) return i == 1 and "CURRENT" or "REACHABLE" end
  TaxiNodeName = function(i) return i == 1 and "TEST-ONLY Landing" or "TEST-ONLY Outpost" end
  TakeTaxiNode = function() end
  UnitOnTaxi = function() return __onTaxi end
`;
// The flight bar: shown, its text, value and max.
const flightBar = (addon) => addon.eval("local b = Vanguard_FlightTimer return { shown = b:IsShown(), text = b.text:GetText(), value = b:GetValue(), max = select(2, b:GetMinMaxValues()) }");
it("flight timer: the first flight is timed, the next counts down", () => {
  const addon = loggedIn(UNITS_ENV + TAXI_ENV);
  expect(flightBar(addon).shown, "no bar until a flight").toBe(false);
  addon.eval("TakeTaxiNode(2) __onTaxi = true __wfgStub.advance(1)");
  expect(flightBar(addon), "a route never flown: timing it").toMatchObject({ shown: true, text: "Timing this flight to TEST-ONLY Outpost" });
  addon.eval("__wfgStub.advance(90) __onTaxi = false __wfgStub.advance(1)");
  expect([flightBar(addon).shown, addon.eval('return VanguardDB.profiles.Default.Errands.flights["TEST-ONLY Landing > TEST-ONLY Outpost"]')], "landing saves the time and hides the bar").toEqual([false, 91]);
  addon.eval("TakeTaxiNode(2) __onTaxi = true __wfgStub.advance(1)");
  addon.eval("__wfgStub.advance(30)");
  expect(flightBar(addon), "the same route again counts down").toMatchObject({ shown: true, text: "TEST-ONLY Outpost  1:01", max: 91 });
  addon.eval("__onTaxi = false __wfgStub.advance(1)");
  addon.eval("TakeTaxiNode(2) __wfgStub.advance(12)");
  expect(addon.eval('return ns.GetModule("Errands").flight'), "a flight that never takes off is forgotten").toBe(null);
  addon.eval('TaxiNodeGetType = function() return { __secret = true } end TakeTaxiNode(2)');
  expect(addon.eval('return ns.GetModule("Errands").flight'), "no route when the start is hidden").toBe(null);
  addon.eval('TaxiNodeGetType = function(i) return i == 1 and "CURRENT" or "REACHABLE" end TaxiNodeName = function(i) return i == 1 and "TEST-ONLY Landing" or "TEST-ONLY Hidden" end');
  addon.eval('local is = issecretvalue issecretvalue = function(v) return v == "TEST-ONLY Hidden" or (is ~= nil and is(v)) end');
  addon.fire("ADDON_LOADED", "TEST-ONLY");
  addon.eval("TakeTaxiNode(2)");
  expect(addon.eval('return ns.GetModule("Errands").flight'), "nor when the destination's name is a hidden string").toBe(null);
  expect(addon.eval("return { ns.MoverPoint('flighttimer') }"), "the bar is movable, at the top centre under the quest arrow, clear of the cluster").toEqual(["TOP", "TOP", 0, -198]);
  const bare = loggedIn("");
  expect(bare.eval("return Vanguard_FlightTimer == nil and ns.GetModule('Errands').settings ~= nil"), "a client without taxi calls loads cleanly").toBe(true);
});
it("flight timer: a flight landed early with the exit button does not shorten the route's saved time", () => {
  const addon = loggedIn(UNITS_ENV + TAXI_ENV + "TaxiRequestEarlyLanding = function() end");
  // The seconds saved for the route.
  const saved = () => addon.eval('return VanguardDB.profiles.Default.Errands.flights["TEST-ONLY Landing > TEST-ONLY Outpost"]');
  addon.eval("TakeTaxiNode(2) __onTaxi = true __wfgStub.advance(1) __wfgStub.advance(90) __onTaxi = false __wfgStub.advance(1)");
  expect(saved(), "the full flight is saved").toBe(91);
  addon.eval("TakeTaxiNode(2) __onTaxi = true __wfgStub.advance(1) __wfgStub.advance(20) TaxiRequestEarlyLanding() __onTaxi = false __wfgStub.advance(1)");
  expect([saved(), flightBar(addon).shown], "landing early keeps the old time and puts the bar away").toEqual([91, false]);
  addon.eval("TakeTaxiNode(2) __onTaxi = true __wfgStub.advance(1) __wfgStub.advance(30) __onTaxi = false __wfgStub.advance(1)");
  expect(saved(), "the next flight to its end is saved again, the early mark gone with the old flight").toBe(31);
  const bare = loggedIn(UNITS_ENV + TAXI_ENV);
  expect(bare.eval("return Vanguard_FlightTimer ~= nil"), "a client without the early landing call still times flights").toBe(true);
});
// The boat bar: shown, its text and max.
const boatBar = (addon) => addon.eval("local b = Vanguard_BoatTimer return { shown = b:IsShown(), text = b.text:GetText(), max = select(2, b:GetMinMaxValues()) }");
// TEST-ONLY: no map position while __pos is false (on a boat); the sub-zone is __sub.
const BOAT_ENV = "__pos, __sub = true, 'TEST-ONLY Dock' C_Map.GetPlayerMapPosition = function() if __pos then return { GetXY = function() return 0.5, 0.5 end } end end GetSubZoneText = function() return __sub end";
const BOATS_ON = { savedVariables: "VanguardDB.profiles = { Default = { Errands = { boatTimer = true } } }" };
// Runs the Lua, then lets seconds pass.
const wait = (addon, lua, seconds) => addon.eval(`${lua} __wfgStub.advance(${seconds})`);
it("boat timer: the first ride is timed, the next from that dock counts down", () => {
  const addon = loggedIn(BOAT_ENV, BOATS_ON);
  expect(boatBar(addon).shown, "no bar on land").toBe(false);
  wait(addon, "", 2);
  wait(addon, "__pos = false", 2);
  expect(boatBar(addon).shown, "two checks are not yet a ride").toBe(false);
  wait(addon, "", 1);
  expect(boatBar(addon), "three are: an unknown route is timed").toMatchObject({ shown: true, text: "Timing this ride" });
  wait(addon, "", 80);
  wait(addon, "__pos = true __sub = 'TEST-ONLY Quay'", 1);
  expect([boatBar(addon).shown, addon.eval('return VanguardDB.profiles.Default.Errands.boats["TEST-ONLY Dock > TEST-ONLY Quay"]')], "landing saves the time and hides the bar").toEqual([false, 83]);
  wait(addon, "__sub = 'TEST-ONLY Dock'", 2);
  wait(addon, "__pos = false", 3);
  wait(addon, "", 30);
  expect(boatBar(addon), "the same dock again counts down").toMatchObject({ shown: true, text: "TEST-ONLY Quay  0:51", max: 83 });
  wait(addon, "__pos = true", 1);
  wait(addon, "__pos = false", 4);
  wait(addon, "__pos = true", 1);
  expect(addon.eval("local n = 0 for _ in pairs(VanguardDB.profiles.Default.Errands.boats) do n = n + 1 end return n"), "a ride that lands where it began saves nothing").toBe(1);
  wait(addon, "__pos = false", 25);
  wait(addon, "__pos = true __sub = ''", 1);
  expect(addon.eval('return VanguardDB.profiles.Default.Errands.boats["TEST-ONLY Dock > Elwynn Forest"]'), "a place with no sub-zone is named by its zone").toBe(25);
  expect(addon.eval("return { ns.MoverPoint('boattimer') }"), "the bar is movable, on the flight bar's spot (you never ride both at once)").toEqual(["TOP", "TOP", 0, -198]);
});
it("boat timer: off by default, and quiet where a ride can't be judged", () => {
  const off = loggedIn(BOAT_ENV);
  expect([off.eval("return Vanguard_BoatTimer == nil"), off.eval("return ns.GetModule('Errands').settings.boatTimer")], "off until switched on").toEqual([true, false]);
  const on = loggedIn(BOAT_ENV, BOATS_ON);
  // Runs the Lua, lets six seconds pass, and says whether the bar shows.
  const quiet = (setup) => {
    on.eval(`__pos = false ${setup} __wfgStub.advance(6)`);
    return boatBar(on).shown;
  };
  expect(quiet("UnitOnTaxi = function() return true end"), "a flight is not a boat").toBe(false);
  expect(quiet("UnitOnTaxi = function() return false end IsInInstance = function() return true end"), "an instance is not a boat").toBe(false);
  expect(quiet("IsInInstance = function() return false end UnitIsDeadOrGhost = function() return true end"), "a ghost is not a boat").toBe(false);
  // (No hidden map: C_Map.GetBestMapForUnit carries no SecretReturns on either client,
  // Interface/AddOns/Blizzard_APIDocumentationGenerated/MapDocumentation.lua, and the game refuses a secret map id to
  // GetPlayerMapPosition from addon code, wow-taint.lua.)
  expect(quiet("C_Map.GetBestMapForUnit = function() return 37 end IsInInstance = function() return false end UnitIsDeadOrGhost = function() return false end UnitOnTaxi = function() return { __secret = true } end"), "a hidden flight answer is not judged").toBe(false);
  expect(quiet("UnitOnTaxi = function() return false end UnitIsDeadOrGhost = function() return { __secret = true } end"), "a hidden death answer is not judged").toBe(false);
  expect(quiet("UnitIsDeadOrGhost = function() return false end C_Map.GetPlayerMapPosition = function() return { __secret = true } end"), "a hidden position is not judged").toBe(false);
  expect(quiet("C_Map.GetBestMapForUnit = function() return 37 end ns.InCombat = function() return true end"), "nothing is read in combat").toBe(false);
  const bare = loggedIn("C_Map = nil", BOATS_ON);
  expect(bare.eval("return Vanguard_BoatTimer == nil"), "a client without the map calls loads cleanly").toBe(true);
});
it("boat timer: standing still where the map placed you, it is asked only every sixth second (each answer is a new table)", () => {
  // TEST-ONLY: the boat check's own asks for a map position are counted (the minimap's are not); __y is where you stand.
  const MOVES = BOAT_ENV + ` __asks, __y = 0, 100 local get = C_Map.GetPlayerMapPosition
    C_Map.GetPlayerMapPosition = function(...)
      if debug.traceback():find("ErrandsBoats") then __asks = __asks + 1 end
      return get(...)
    end
    UnitPosition = function() return __y, 50, 0, 0 end`;
  const addon = loggedIn(MOVES, BOATS_ON);
  wait(addon, "", 1);
  wait(addon, "__asks = 0", 5);
  expect(addon.eval("return __asks"), "five checks standing at a bank: skipped").toBe(0);
  wait(addon, "", 1);
  expect(addon.eval("return __asks"), "the sixth asks again").toBe(1);
  wait(addon, "__y = 101", 1);
  expect(addon.eval("return __asks"), "a step: asked again").toBe(2);
  wait(addon, "__y = 102 __pos = false", 1);
  wait(addon, "__pos = true", 4);
  expect(boatBar(addon).shown, "a stray answer is checked again at once, so it is no ride").toBe(false);
  for (let i = 0; i < 4; i++) wait(addon, `__pos = false __y = ${103 + i}`, 1);
  expect(boatBar(addon), "a ship that sails you along is seen").toMatchObject({ shown: true, text: "Timing this ride" });
  wait(addon, "__pos = true __y = 120", 2);
  wait(addon, "__pos = false", 10);
  expect(boatBar(addon).shown, "and one the client doesn't count as moving you, within a few seconds").toBe(true);
  wait(addon, "__pos = true __y = { __secret = true } __asks = 0", 3);
  expect(addon.eval("return __asks"), "a hidden position is no answer: the map is asked every check").toBe(3);
});
// TEST-ONLY model of the Forever game menu: pooled buttons numbered from 1 by InitButtons on every
// show, then a layout that orders the shown children by layoutIndex (LayoutFrame.lua).
const FOREVER_MENU_ENV = `
  HideUIPanel = function(f) f:Hide() end
  local hookAll = hooksecurefunc
  hooksecurefunc = function(t, ...) if t == GameMenuFrame then __hooked = true end return hookAll(t, ...) end
  __calls = { AddButton = 0, AddSection = 0, MarkDirty = 0 }
  GameMenuFrame = CreateFrame("Frame", "GameMenuFrame", UIParent) GameMenuFrame:Hide()
  GameMenuFrame.buttonTemplate = "GameMenuFrameButtonTemplate"
  function GameMenuFrame:Reset()
    self.nextLayoutIndex = 1
    for _, c in ipairs({ self:GetChildren() }) do
      if c.layoutIndex and c.layoutIndex >= 1 then c:Hide() c.layoutIndex = nil end
    end
  end
  function GameMenuFrame:AddButton(text, fn)
    __calls.AddButton = __calls.AddButton + 1
    local b = CreateFrame("Button", nil, self, self.buttonTemplate)
    b:SetText(text) b:SetScript("OnClick", fn)
    b.layoutIndex = self.nextLayoutIndex self.nextLayoutIndex = self.nextLayoutIndex + 1
    return b
  end
  function GameMenuFrame:AddSection() __calls.AddSection = __calls.AddSection + 1 end
  function GameMenuFrame:InitButtons()
    self:Reset() self:AddButton("Options", function() end) self:AddSection() self:AddButton("Return to Game", function() end)
  end
  function GameMenuFrame:MarkDirty() __calls.MarkDirty = __calls.MarkDirty + 1 end
  function GameMenuFrame:Layout()
    local kids = {}
    for _, c in ipairs({ self:GetChildren() }) do if c:IsShown() and c.layoutIndex then kids[#kids + 1] = c end end
    table.sort(kids, function(a, b) return a.layoutIndex < b.layoutIndex end)
    self.order = {}
    for i, c in ipairs(kids) do self.order[i] = c:GetText() or c.text:GetText() end
  end
  GameMenuFrame:SetScript("OnShow", function(self) self:InitButtons() self:Layout() end)
`;
it("a Vanguard button on the game menu opens the options", () => {
  const addon = loggedIn(FOREVER_MENU_ENV);
  expect(addon.eval("return { __calls.AddButton, __calls.AddSection, __calls.MarkDirty, __hooked == true }"), "no AddButton, AddSection or MarkDirty from the addon (MarkDirty would set a field and OnUpdate on the game's menu from addon code; OnShow lays it out anyway); the one InitButtons hook is the Windows skin's").toEqual([0, 0, 0, true]);
  expect(addon.eval("local b = ns.gameMenuButton return { b.layoutIndex, b.bottomPadding, b:GetParent() == GameMenuFrame, b.__template, b:GetText(), b:IsShown() }"), "the menu's own template, first index, section gap under it").toEqual([0, 20, true, "GameMenuFrameButtonTemplate", "Vanguard", true]);
  addon.eval("GameMenuFrame:Show()");
  expect(addon.eval("return GameMenuFrame.order"), "first in the menu, above Options").toEqual(["Vanguard", "Options", "Return to Game"]);
  expect(addon.eval("local m = math.huge for _, c in ipairs({ GameMenuFrame:GetChildren() }) do if c ~= ns.gameMenuButton and c.layoutIndex then m = math.min(m, c.layoutIndex) end end return ns.gameMenuButton.layoutIndex < m"), "lower than every pooled button's layoutIndex").toBe(true);
  addon.eval("GameMenuFrame:Hide() GameMenuFrame:Show()");
  expect(addon.eval("local n = 0 for _, c in ipairs({ GameMenuFrame:GetChildren() }) do if c.GetText and c:GetText() == 'Vanguard' then n = n + 1 end end return { GameMenuFrame.order[1], n, __calls.AddButton }"), "still first on the next open, one button, AddButton only from the game").toEqual(["Vanguard", 1, 4]);
  addon.eval("ns.gameMenuButton:GetScript('OnClick')(ns.gameMenuButton)");
  expect(addon.eval("return { GameMenuFrame:IsShown(), Vanguard_Options and Vanguard_Options:IsShown() or ns.Options.current ~= nil }"), "clicking it closes the menu and opens the options").toEqual([false, true]);
  const old = loggedIn("GameMenuFrame = CreateFrame('Frame', 'GameMenuFrame', UIParent)");
  expect(old.eval("local b = ns.gameMenuButton return { b.text:GetText(), b.__points.TOP.rel == GameMenuFrame, b.layoutIndex == nil }"), "an older menu gets a themed button just under it, not laid out").toEqual(["Vanguard", true, true]);
  old.eval("HideUIPanel = function(f) f:Hide() end ns.gameMenuButton.__scripts.OnClick()");
  expect(old.eval("return GameMenuFrame:IsShown()"), "which closes the menu too").toBe(false);
  expect(loggedIn("").eval("return ns.gameMenuButton == nil"), "no game menu, nothing added").toBe(true);
});
// A1-2 (M12): the panel manager refuses addon code in a fight, so the button must not ask it to close the menu there.
it("A1-2: in a fight the Vanguard button on the game menu opens the options and leaves the menu to the game", () => {
  const addon = loggedIn("GameMenuFrame = CreateFrame('Frame', 'GameMenuFrame', UIParent)");
  // Shows the menu, clicks the Vanguard button, and answers whether the menu and the options show.
  const click = () => addon.eval("GameMenuFrame:Show() ns.Options.Hide() ns.gameMenuButton.__scripts.OnClick() return { GameMenuFrame:IsShown(), Vanguard_Options:IsShown() }");
  addon.world.combat(true);
  expect(click(), "in a fight: the options open, the menu stays (Escape closes it)").toEqual([true, true]);
  addon.world.combat(false);
  expect(click(), "out of a fight: the menu closes through the panel manager and the options open").toEqual([false, true]);
});
// TEST-ONLY the game menu's button pool (AddButton takes a released button from it or makes one, and sets its OnEnter
// and OnLeave, nil for an enabled button; Reset releases them all; each button has template art) and its header
// plate, as MainMenuFrameTemplates.lua and DialogHeaderTemplate make them.
const MENU_POOL_ENV = `
  GameMenuFrame.buttonPool = { __active = {}, __free = {} }
  function GameMenuFrame.buttonPool:EnumerateActive() return next, self.__active end
  local add, reset = GameMenuFrame.AddButton, GameMenuFrame.Reset
  function GameMenuFrame:AddButton(text, fn)
    local pool = self.buttonPool
    local b = table.remove(pool.__free)
    if b then
      b:SetText(text) b:SetScript("OnClick", fn) b.layoutIndex = self.nextLayoutIndex self.nextLayoutIndex = self.nextLayoutIndex + 1 b:Show()
    else
      b = add(self, text, fn) b.Left = b:CreateTexture(nil, "BACKGROUND")
    end
    b:SetScript("OnEnter", nil) b:SetScript("OnLeave", nil)
    pool.__active[b] = true
    return b
  end
  function GameMenuFrame:Reset()
    reset(self)
    for b in pairs(self.buttonPool.__active) do table.insert(self.buttonPool.__free, b) end
    self.buttonPool.__active = {}
  end
  local header = CreateFrame("Frame", nil, GameMenuFrame)
  header.LeftBG, header.RightBG, header.CenterBG = header:CreateTexture(), header:CreateTexture(), header:CreateTexture()
  header.Text = header:CreateFontString()
  GameMenuFrame.Header = header
`;
it("game menu: buttons made after the skin ran are skinned once, Vanguard's matches, the header plate is faded", () => {
  const addon = loggedIn(FOREVER_MENU_ENV + MENU_POOL_ENV);
  addon.eval("__spy = 0 local real = ns.Theme.Button ns.Theme.Button = function(...) __spy = __spy + 1 return real(...) end");
  addon.eval("GameMenuFrame:Show()");
  // The alpha of a menu button's template art.
  const look = (path) => addon.eval(`local b = ${path} return { b.Left and b.Left.__alpha }`);
  expect(addon.eval("return __spy"), "Vanguard's button and the two pooled ones are skinned when the menu opens").toBe(3);
  expect(borderOf(addon, "ns.gameMenuButton"), "Vanguard's button is painted like a pooled one").toEqual(borderOf(addon, "next(GameMenuFrame.buttonPool.__active)"));
  expect(look("next(GameMenuFrame.buttonPool.__active)"), "a pooled button's template art is faded").toEqual([0]);
  addon.eval("GameMenuFrame:Hide() GameMenuFrame:Show()");
  expect(addon.eval("return __spy"), "the next open reuses the two pooled buttons: nothing is skinned again").toBe(3);
  addon.eval("GameMenuFrame:Hide() GameMenuFrame.buttonPool.__active = {} GameMenuFrame.buttonPool.__free = {} GameMenuFrame:Show()");
  expect(addon.eval("local n = 0 for b in GameMenuFrame.buttonPool:EnumerateActive() do if ns.FrameState('vgMenuSkinned')[b] then n = n + 1 end end return n"), "every active button carries the skin").toBe(2);
  const head = addon.eval("local h = GameMenuFrame.Header local p = h.__points.TOP return { h.LeftBG.__alpha, h.RightBG.__alpha, h.CenterBG.__alpha, select(2, h.Text:GetFont()) == ns.Theme.RoleSize('heading'), h.Text.__textColor[1] == (ns.Theme.RGB('text')), p.rel == GameMenuFrame, p.y }");
  expect(head, "the header plate is faded, its title in the heading role (a game window's title) and the text colour, inside the panel").toEqual([0, 0, 0, true, true, true, -8]);
  expect(addon.eval("local h = GameMenuFrame.Header return h.LeftBG:IsShown() and h.RightBG:IsShown() and h.CenterBG:IsShown()"), "the plate is faded, not hidden: it stays shown as the game left it").toBe(true);
  const off = loggedIn(FOREVER_MENU_ENV + MENU_POOL_ENV, { savedVariables: "VanguardDB.profiles = { Default = { Windows = { windows = false } } }" });
  off.eval("GameMenuFrame:Show()");
  expect([borderOf(off, "ns.gameMenuButton") == null, off.eval("return GameMenuFrame.Header.LeftBG:IsShown() and GameMenuFrame.Header.LeftBG.__alpha ~= 0")], "with the windows switched off the menu stays the game's").toEqual([true, true]);
});
it("game menu: no button is lit on the first open, only the one under the mouse", () => {
  const addon = loggedIn(FOREVER_MENU_ENV + MENU_POOL_ENV);
  addon.eval("GameMenuFrame:Show()");
  // A button's hover look: its fill's alpha and its top line's alpha.
  const lit = (path) => addon.eval(`local h = ns.Theme.HoverParts(${path}) return { h.fill.bg:GetAlpha(), h[2]:GetAlpha() }`);
  const first = "next(GameMenuFrame.buttonPool.__active)";
  addon.eval(`local b = ${first} b:GetScript("OnEnter")(b) b:GetScript("OnShow")(b)`);
  expect(lit(first), "the game calling OnEnter with the mouse elsewhere lights nothing").toEqual([0, 0]);
  addon.eval(`local b = ${first} b.__mouseOver = true b:GetScript("OnEnter")(b)`);
  expect(lit(first), "the mouse really over the button lights it").toEqual([1, 1]);
  addon.eval(`local b = ${first} b.__mouseOver = false b:GetScript("OnShow")(b)`);
  expect(lit(first), "shown again with the mouse gone, it is clear at once").toEqual([0, 0]);
});
it("game menu: a reused button lights under the mouse after the menu cleared its scripts, and stacked buttons keep a gap", () => {
  const addon = loggedIn(FOREVER_MENU_ENV + MENU_POOL_ENV);
  addon.eval("GameMenuFrame:Show() GameMenuFrame:Hide() GameMenuFrame:Show() GameMenuFrame:Hide() GameMenuFrame:Show()");
  // Hovers a button with the mouse over it, then answers its hover fill's alpha; then leaves it and answers again.
  const hover = (path) => addon.eval(`local b = ${path} b.__mouseOver = true b:GetScript("OnEnter")(b) local on = ns.Theme.HoverParts(b).fill.bg:GetAlpha() b.__mouseOver = false b:GetScript("OnLeave")(b) return { on, ns.Theme.HoverParts(b).fill.bg:GetAlpha() }`);
  expect(hover("next(GameMenuFrame.buttonPool.__active)"), "a pooled button on its third open: lit under the mouse, clear after").toEqual([1, 0]);
  expect(hover("ns.gameMenuButton"), "Vanguard's own button: the same").toEqual([1, 0]);
  expect(addon.eval("return ns.Theme.Padding(next(GameMenuFrame.buttonPool.__active))"), "drawn 2 units inside its frame: two stacked buttons keep 4 apart").toBe(-2);
});
it("game menu button: falls back, or goes without what the menu lacks", () => {
  expectErrors(/^GameMenu: wow-world\.lua:\d+: CreateFrame: unknown template NoSuchTemplate$/);
  const broken = loggedIn(FOREVER_MENU_ENV + 'GameMenuFrame.buttonTemplate = "NoSuchTemplate"');
  expect(broken.eval("local b = ns.gameMenuButton return { b.text:GetText(), b.__points.TOP.rel == GameMenuFrame, ns.errors[#ns.errors].text:match('^GameMenu:') ~= nil }"), "a template that can't be built: themed button under the menu, one logged error").toEqual(["Vanguard", true, true]);
  const plain = loggedIn(FOREVER_MENU_ENV + "GameMenuFrame.buttonTemplate = nil");
  expect(plain.eval("GameMenuFrame:Show() local b = ns.gameMenuButton return { b.text:GetText(), b.layoutIndex, b:GetWidth(), GameMenuFrame.order[1] }"), "a layout menu without a template gets a themed button, still first").toEqual(["Vanguard", 0, 200, "Vanguard"]);
  const clean = loggedIn(FOREVER_MENU_ENV + "GameMenuFrame.MarkDirty = nil");
  expect(clean.eval("GameMenuFrame:Show() local n = 0 for _, e in ipairs(ns.errors) do if e.text:match('^GameMenu:') then n = n + 1 end end return { GameMenuFrame.order[1], n }"), "a layout menu without MarkDirty still gets the button first, no GameMenu error").toEqual(["Vanguard", 0]);
});
// TEST-ONLY leveling numbers: level 10 of 60, 1000 of 5000 XP into the level.
const LEVEL_ENV = `
  __xp, __xpmax, __rested, __level = 1000, 5000, 2500, 10
  UnitXP = function() return __xp end
  UnitXPMax = function() return __xpmax end
  GetXPExhaustion = function() return __rested end
  UnitLevel = function() return __level end
  GetMaxPlayerLevel = function() return 60 end
  GameRulesUtil = { IsPlayerAtEffectiveMaxLevel = function() return __level >= 60 end }
`;
it("the info strip: XP and gold per hour, and time to level", () => {
  const addon = loggedIn(UNITS_ENV + STRIP_ENV + LEVEL_ENV);
  addon.update(0);
  // Whether each leveling block shows.
  const rates = () => ["xprate", "leveltime", "goldrate"].map((k) => block(addon, k).shown);
  // The strip's height (four rows with the date, or six with the two leveling rows).
  const height = () => addon.eval("return Vanguard_InfoStrip:GetHeight()");
  expect([rates(), height()], "nothing to say yet: four rows and the room under the rod").toEqual([[false, false, false], 80]);
  addon.eval("__xp = 1900");
  addon.fire("PLAYER_XP_UPDATE", "player");
  later(addon, 10);
  addon.fire("PLAYER_XP_UPDATE", "player");
  expect(rates(), "the first minute's numbers jump about, so they wait").toEqual([false, false, false]);
  later(addon, 1790);
  addon.fire("PLAYER_XP_UPDATE", "player");
  expect([block(addon, "xprate").text, block(addon, "leveltime").text, height()], "900 XP in half an hour; the strip grows a row").toEqual(["1.8K xp/h", "lvl 1h 44m", 98]);
  addon.eval("__xp, __xpmax, __rested = 200, 6000, nil");
  addon.fire("PLAYER_XP_UPDATE", "player");
  expect([block(addon, "xprate").text, block(addon, "leveltime").text], "a level-up counts the old level's rest too").toEqual(["8.4K xp/h", "lvl 42m"]);
  addon.eval("__money = 128407");
  addon.fire("PLAYER_MONEY");
  const gold = block(addon, "goldrate");
  expect(gold.text === "+1g 0s/h" && isTok(addon, gold.color, "gold"), "gold earned per hour").toBe(true);
  addon.eval("__money = 123207 __wfgStub.advance(5)");
  const spent = block(addon, "goldrate");
  expect(/^-3s 9\dc\/h$/.test(spent.text) && isTok(addon, spent.color, "bad"), "the timer repaints the rates; spending shows red").toBe(true);
  addon.eval("__level = 60");
  addon.fire("PLAYER_LEVEL_UP");
  expect(rates(), "no XP numbers at the level cap").toEqual([false, false, true]);
  addon.eval("__money = 123407");
  addon.fire("PLAYER_MONEY");
  expect([rates(), height()], "no change in gold, no gold rate; back to four rows").toEqual([[false, false, false], 80]);
  addon.eval('__level = 20 __xp = { __secret = true }');
  addon.fire("PLAYER_XP_UPDATE", "player");
  expect(rates(), "hidden XP: the rate so far stays, the time to level hides").toEqual([true, false, false]);
  expect(addon.eval('local IS = ns.GetModule("InfoStrip") return { IS.ShortMoney(5), IS.ShortMoney(507), IS.Duration(30) }'), "short money and times").toEqual(["5c", "5s 7c", "1m"]);
});
it("the info strip: the XP rate and time to level hide while XP gain is locked, as the XP bar does (H15-5-R1)", () => {
  const addon = loggedIn(UNITS_ENV + STRIP_ENV + LEVEL_ENV);
  addon.eval("__xp = 1900");
  addon.fire("PLAYER_XP_UPDATE", "player");
  later(addon, 10);
  addon.fire("PLAYER_XP_UPDATE", "player");
  later(addon, 1790);
  addon.fire("PLAYER_XP_UPDATE", "player");
  expect(block(addon, "xprate").shown, "levelling: the rate shows").toBe(true);
  addon.eval("IsXPUserDisabled = function() return true end");
  addon.fire("PLAYER_XP_UPDATE", "player");
  expect([block(addon, "xprate").shown, block(addon, "leveltime").shown], "XP gain locked: both XP rows hide").toEqual([false, false]);
});
it("the info strip: a hidden middle block leaves no empty row (gold per hour sits right under the time at the level cap)", () => {
  const addon = loggedIn(UNITS_ENV + STRIP_ENV + LEVEL_ENV);
  // The vertical middle of a block's text on the strip, measured down from the strip's top.
  const middle = (key) => addon.eval(`local IS = ns.GetModule("InfoStrip") local fs = IS.fonts.${key} return IS.frame:GetTop() - (fs:GetTop() + fs:GetBottom()) / 2`);
  addon.eval("__xp = 1900");
  addon.fire("PLAYER_XP_UPDATE", "player");
  later(addon, 10);
  addon.fire("PLAYER_XP_UPDATE", "player");
  later(addon, 1790);
  addon.fire("PLAYER_XP_UPDATE", "player");
  addon.eval("__money = 128407");
  addon.fire("PLAYER_MONEY");
  const row = addon.eval('return ns.GetModule("InfoStrip").Row()');
  expect(middle("goldrate") - middle("clock"), "levelling: the XP rows between the time and gold per hour").toBeCloseTo(2 * row, 0);
  addon.eval("__level = 60");
  addon.fire("PLAYER_LEVEL_UP");
  expect(block(addon, "xprate").shown, "at the cap the XP rows are gone").toBe(false);
  expect(middle("goldrate") - middle("clock"), "and gold per hour moves up to the row under the time").toBeCloseTo(row, 0);
  expect(addon.eval("return Vanguard_InfoStrip:GetHeight()"), "the strip is one row shorter than with the XP rows (and the room under the rod)").toBe(row * 5 + 4 + 4);
});
it("the info strip counts a whole level gained in one update, landing at or above the old XP", () => {
  const addon = loggedIn(UNITS_ENV + STRIP_ENV + LEVEL_ENV);
  addon.eval("__xp, __xpmax = 1200, 6000");
  addon.fire("PLAYER_XP_UPDATE", "player");
  expect(addon.eval('return ns.GetModule("InfoStrip").session.gained'), "4000 to finish level 10, then 1200 into level 11").toBe(5200);
});
it("the info strip's rates carry on through a /reload, start again on a new login, and can be started again from now", () => {
  const addon = loggedIn(UNITS_ENV + STRIP_ENV + LEVEL_ENV);
  addon.eval("__xp = 1900");
  addon.fire("PLAYER_XP_UPDATE", "player");
  later(addon, 1800);
  addon.fire("PLAYER_XP_UPDATE", "player");
  expect(block(addon, "xprate").text, "900 XP in half an hour").toBe("1.8K xp/h");
  addon.fire("PLAYER_LOGOUT");
  const sv = addon.savedVariables(), now = addon.eval("return __wfgStub.now");
  // The same character's UI started again a second later, with the game's PLAYER_ENTERING_WORLD flags (login, reload).
  const again = (login, reload, wait = 1) => {
    const next = createAddon({ savedVariables: `VanguardDB = ${luaValue(sv.account)}\nVanguardCharDB = ${luaValue(sv.char)}\n` });
    next.eval(UNITS_ENV + STRIP_ENV + LEVEL_ENV + `__xp = 1900 __wfgStub.now = ${now + wait}`);
    for (const [event, ...args] of [["ADDON_LOADED", "Vanguard"], ["PLAYER_LOGIN"], ["PLAYER_ENTERING_WORLD", login, reload]]) next.fire(event, ...args);
    return next;
  };
  const reloaded = again(false, true);
  expect(block(reloaded, "xprate").text, "a /reload carries the session on").toBe("1.8K xp/h");
  reloaded.fire("PLAYER_ENTERING_WORLD", false, false);
  expect(block(reloaded, "xprate").text, "and a zone change leaves it alone").toBe("1.8K xp/h");
  expect(block(again(true, false), "xprate").shown, "a new login starts fresh").toBe(false);
  expect(block(again(false, true, 600), "xprate").shown, "a session the game saved ten minutes ago belongs to an earlier login").toBe(false);
  const blank = createAddon({ savedVariables: SETUP_DONE + "VanguardCharDB.infoSession = { start = 1, saved = 1000, gained = 900, earned = 0, spent = 0, xp = 'TEST-ONLY not a number', max = 2000 }" });
  blank.eval(UNITS_ENV + STRIP_ENV + LEVEL_ENV);
  blank.fire("ADDON_LOADED", "Vanguard");
  blank.fire("PLAYER_LOGIN");
  blank.fire("PLAYER_ENTERING_WORLD", false, true);
  expect([block(blank, "xprate").shown, blank.eval("return VanguardCharDB.infoSession.gained")], "a reload with a broken saved session (its XP not a number) starts a new one").toEqual([false, 0]);
  reloaded.eval("ns.GetModule('InfoStrip').RestartSession()");
  expect([block(reloaded, "xprate").shown, reloaded.eval("return VanguardCharDB.infoSession.gained")], "started again from now: nothing gained, the rates wait to settle").toEqual([false, 0]);
});
it("H45-9-101 the info strip: just after midnight the date changes with the time", () => {
  const addon = loggedIn(UNITS_ENV + STRIP_ENV + `__t, __d = "23:59", "Mon 12 Oct"
    date = function(f) return f == "%a %d %b" and __d or __t end`);
  addon.eval(`__t, __d = "00:00", "Tue 13 Oct"`);
  addon.advance(2);
  expect([block(addon, "clock").text, block(addon, "date").text], "the new time beside the new date").toEqual(["00:00", "Tue 13 Oct"]);
});

it("H45-9-102 the info strip: a right-click restart starts the auction total again too", () => {
  const addon = loggedIn(UNITS_ENV + STRIP_ENV, { savedVariables: "VanguardDB.profiles = { Default = { InfoStrip = { ahgold = true } } }" });
  addon.eval(`__sold = 50000
    ns.AuctionLedger.SessionSales = function(since) return since and since < ns.AuctionPrices.Now() - 1 and __sold or 0 end`);
  later(addon, 120);
  addon.eval("ns.GetModule('InfoStrip').Paint('ahgold')");
  expect(block(addon, "ahgold").shown, "this session's sales show").toBe(true);
  addon.eval("local IS = ns.GetModule('InfoStrip') IS.Click(IS.hits.goldrate, 'RightButton')");
  expect(block(addon, "ahgold").shown, "started again from now: no sales yet, so no total").toBe(false);
});

// A block's tooltip on hover, each line "label|value", and whether it goes with the mouse.
const blockTip = (addon, key) => addon.eval(`local hit = ns.GetModule("InfoStrip").hits.${key} hit.__scripts.OnEnter(hit)
  local out = {} for i, l in ipairs(GameTooltip.__lines) do out[i] = l.text .. (l.right and "|" .. l.right or "") end
  hit.__scripts.OnLeave(hit) out[#out + 1] = GameTooltip:IsShown() and "still shown" or "hidden" return out`);
it("the info strip's numbers explain themselves on hover", () => {
  const addon = loggedIn(UNITS_ENV + STRIP_ENV + LEVEL_ENV + DPS_ENV + `
    __dur = { [5] = { 23, 100 }, [7] = { 50, 100 }, [10] = { 50, 100 }, [1] = { 100, 100 } }
    __space = { [0] = { 16, 4, 0 }, [3] = { 20, 18, 4 }, [4] = { 10, 0, 1 } }
    C_Container.GetContainerNumSlots = function(bag) return (__space[bag] or { 0 })[1] end
    C_Container.GetContainerNumFreeSlots = function(bag) local s = __space[bag] or { 0, 0 } return s[2], s[3] end
    __memReads = 0 UpdateAddOnMemoryUsage = function() __memReads = __memReads + 1 end
    GetAddOnMemoryUsage = function() return 12800 end`, { savedVariables: "VanguardDB.profiles = { Default = { InfoStrip = { dps = true, rank = true } } }" });
  expect(blockTip(addon, "durability"), "each worn item under 100 %, most worn first").toEqual(["Durability", "Chest|23%", "Hands|50%", "Legs|50%", "Click: the character window", "hidden"]);
  expect(blockTip(addon, "bags"), "each bag's slots used, a soul bag and quiver named").toEqual(["Bag space", "Backpack|12 / 16 used", "Bag 3 (soul bag)|2 / 20 used", "Bag 4 (quiver)|10 / 10 used", "Click: the bag window", "hidden"]);
  addon.eval("__money = 133407");
  addon.fire("PLAYER_MONEY");
  addon.eval("__money = 128407");
  addon.fire("PLAYER_MONEY");
  expect(blockTip(addon, "gold"), "what came in and went out since login").toEqual(["Gold", "Earned this session|1g 0s 0c", "Spent this session|50s 0c", "Click: the bag window", "hidden"]);
  expect(blockTip(addon, "system"), "both latencies and Vanguard's memory").toEqual(["Frame rate and latency", "Home latency|40 ms", "World latency|64 ms", "Vanguard's memory|12.5 MB", "hidden"]);
  blockTip(addon, "system");
  expect(addon.eval("return __memReads"), "a second hover within 10 s reuses the reading").toBe(1);
  later(addon, 11);
  setCombat(addon, true);
  expect([blockTip(addon, "system").length, addon.eval("return __memReads")], "in a fight the memory isn't read").toEqual([4, 1]);
  expect(blockTip(addon, "dps").slice(1, 2), "the last fight's figure waits for this one to end").toEqual(["Updates when this fight ends"]);
  setCombat(addon, false);
  addon.eval("__xp = 1900");
  addon.fire("PLAYER_XP_UPDATE", "player");
  later(addon, 3889);
  addon.fire("PLAYER_XP_UPDATE", "player");
  expect(blockTip(addon, "xprate"), "the session's length, XP gained and gold made").toEqual(["This session", "Session|1h 05m", "XP gained|900", "Gold|+50s 0c", "Right-click: start counting again", "hidden"]);
  addon.eval("__money = 100");
  addon.fire("PLAYER_MONEY");
  expect(blockTip(addon, "goldrate")[3], "or spent").toBe("Gold|-12g 33s");
  addon.eval("__dps.durationSeconds = 65");
  addon.fire("PLAYER_REGEN_ENABLED");
  expect([blockTip(addon, "dps"), blockTip(addon, "rank")[1]], "the last fight's length").toEqual([["Last fight", "Fight length|1m 05s", "hidden"], "Fight length|1m 05s"]);
  addon.eval("__dps.durationSeconds = 41.6");
  expect(blockTip(addon, "dps")[1], "a short one in seconds").toBe("Fight length|42s");
  addon.eval("__dur = { [5] = { 100, 100 } }");
  addon.fire("UPDATE_INVENTORY_DURABILITY");
  expect(blockTip(addon, "durability"), "nothing worn").toEqual(["Durability", "Everything at 100%", "Click: the character window", "hidden"]);
  addon.eval('ns.Settings("InfoStrip").gold = false ns.GetModule("InfoStrip").Paint("gold")');
  expect(addon.eval("return ns.GetModule('InfoStrip').hits.gold:IsShown()"), "a block turned off takes no mouse").toBe(false);
});
it("a click on the info strip's durability opens the character window, on free space or gold the bags, out of a fight; a right-click on a rate starts it again", () => {
  const addon = loggedIn(UNITS_ENV + STRIP_ENV + LEVEL_ENV + `__opened = {}
    ToggleCharacter = function(tab) __opened[#__opened + 1] = "character " .. tab end
    ToggleAllBags = function() __opened[#__opened + 1] = "bags" end`);
  // Clicks a block with a mouse button.
  const click = (key, button = "LeftButton") => addon.eval(`local hit = ns.GetModule("InfoStrip").hits.${key} hit.__scripts.OnClick(hit, "${button}")`);
  for (const key of ["durability", "bags", "gold", "system"]) click(key);
  click("durability", "RightButton");
  expect(addon.eval("return __opened"), "each its window; fps has none, and a right-click opens nothing").toEqual(["character PaperDollFrame", "bags", "bags"]);
  expect(blockTip(addon, "durability").slice(-2), "the tooltip says what a click does").toEqual(["Click: the character window", "hidden"]);
  setCombat(addon, true);
  click("bags");
  expect([addon.eval("return #__opened"), chatHas(addon, /The bag window doesn't open from Vanguard in a fight/), blockTip(addon, "gold").slice(-2)[0]], "in a fight nothing opens, chat says it waits, the hint says so").toEqual([3, true, "Click: the bag window (not in a fight)"]);
  setCombat(addon, false);
  addon.eval("__xp = 1900");
  addon.fire("PLAYER_XP_UPDATE", "player");
  later(addon, 1800);
  addon.fire("PLAYER_XP_UPDATE", "player");
  expect([block(addon, "xprate").shown, blockTip(addon, "xprate").slice(-2)[0]], "a rate shows, and says a right-click restarts it").toEqual([true, "Right-click: start counting again"]);
  click("xprate", "LeftButton");
  expect(block(addon, "xprate").shown, "a left-click leaves it").toBe(true);
  addon.eval("__money = __money + 500");
  addon.fire("PLAYER_MONEY");
  click("goldrate", "RightButton");
  expect(block(addon, "xprate").shown, "a right-click starts again from now: nothing to show until it settles").toBe(false);
  expect(blockTip(addon, "gold")[1], "the gold tooltip still counts from the login").toBe("Earned this session|5s 0c");
});
it("flight timer: the taxi check runs only from picking a flight until it lands", () => {
  const addon = loggedIn(UNITS_ENV + TAXI_ENV + "__asked = 0 local real = UnitOnTaxi UnitOnTaxi = function(...) __asked = __asked + 1 return real(...) end");
  // How often the taxi state was asked so far, then reset.
  const asked = () => addon.eval("local n = __asked __asked = 0 return n");
  addon.advance(60);
  expect([asked(), addon.eval('return ns.ticker.vgJobs["flight poll"] ~= nil')], "a minute on the ground with no flight picked: never asked").toEqual([0, false]);
  addon.eval("TakeTaxiNode(2) __onTaxi = true");
  addon.advance(5);
  expect([asked(), flightBar(addon).shown], "in the air: asked twice a second, the bar up").toEqual([10, true]);
  addon.eval("__onTaxi = false");
  addon.advance(1);
  expect([addon.eval('return ns.ticker.vgJobs["flight poll"] ~= nil'), flightBar(addon).shown], "landed: the check stops").toEqual([false, false]);
  asked();
  addon.advance(30);
  expect(asked(), "and stays stopped").toBe(0);
});
// The bag and menu bar's rows' scales: each puts its buttons one 24-unit slot and a 4-unit gap apart.
const MENU = 28 / 27, BAGS = 28 / 47;
// A number to three places (sizes worked out in fractions of a unit).
const r3 = (n) => Math.round(n * 1000) / 1000;
// The bag and menu bar's width and height.
const barSize = (addon) => addon.eval("return { Vanguard_MenuStrip:GetWidth(), Vanguard_MenuStrip:GetHeight() }").map(r3);
// The bar's width around a longer row of n slots: the slots, their 4-pixel gaps, and a 12-pixel margin each side.
const barW = (n) => (n > 0 ? n * 28 - 4 : 0) + 24;
// The bar's height: a 24-pixel bags row, a 4-pixel gap and a 30-pixel menu row, inside the margins.
const BAR_H = 24 + 4 + 30 + 24;
it("the game's extras: duplicates hidden, minimap buttons on the map, menu strip, quest tracker", () => {
  const addon = loggedIn(UI_ENV + TIDY_ENV);
  expect(["DurabilityFrame", "TimeManagerClockButton", "GameTimeFrame"].map((n) => putAway(addon, n)), "the game's durability figure, clock and calendar button are put away").toEqual([true, true, true]);
  // The game's XP bar: still under its own parent (Edit Mode calls methods on it), and hidden.
  const xpBar = () => addon.eval("local f = StatusTrackingBarManager return { f:GetParent() == UIParent, f:IsShown() }");
  expect(xpBar(), "the game's XP bar is hidden where it is, not moved").toEqual([true, false]);
  addon.eval("StatusTrackingBarManager:Show()");
  expect(xpBar(), "when the game shows it, it's hidden again").toEqual([true, false]);
  addon.eval("StatusTrackingBarManager:SetShown(true)");
  expect(xpBar(), "however it's shown").toEqual([true, false]);
  expect(addon.eval("local M = ns.GetModule('Minimap') M.overlay:Layout() return M.overlay.Layout == M.NoLayout"), "the map's overlay answers a moved button's Layout call (the mail icon makes one when mail arrives)").toBe(true);
  const overlay = "ns.GetModule('Minimap').overlay";
  expect([pinned(addon, "MinimapCluster.Tracking", overlay), pinned(addon, "MinimapCluster.IndicatorFrame.MailFrame", overlay), pinned(addon, "AddonCompartmentFrame", overlay), pinned(addon, "MinimapCluster.IndicatorFrame.CraftingOrderFrame", overlay)],
    "tracking, mail, the addon compartment and the crafting-order icon sit on the map's corners").toEqual([[true, "BOTTOMLEFT"], [true, "TOPRIGHT"], [true, "BOTTOMRIGHT"], [true, "TOPRIGHT"]]);
  addon.eval('MinimapCluster.Tracking:ClearAllPoints() MinimapCluster.Tracking:SetPoint("CENTER", UIParent, "CENTER", 0, 0)');
  expect(pinned(addon, "MinimapCluster.Tracking", overlay), "when the game moves one back, it returns to its corner").toEqual([true, "BOTTOMLEFT"]);
  const slots = addon.eval(`local t, a = MinimapCluster.Tracking, AddonCompartmentFrame
    return { t:GetWidth(), t:GetScale(), ns.FrameState('vgGlyph')[t].__texture:match("(%a+)$"), ns.FrameState('vgGlyph')[a].__texture:match("(%a+)$"), ns.FrameState('vgSlot')[t] ~= nil }`);
  expect(slots, "tracking and the addon compartment are 18-unit slot buttons with the theme's icons (unscaled)").toEqual([18, 1, "MinimapTracking", "MinimapAddons", true]);
  expect(addon.eval("local a = AddonCompartmentFrame a.Text = a:CreateFontString() ns.GetModule('Minimap').SlotButton(a, 'MinimapAddons') return a.Text:GetAlpha()"), "the compartment's count is faded, not left hanging off the slot").toBe(0);
  addon.eval("local a = AddonCompartmentFrame a.__scripts.OnEnter(a)");
  expect(isTok(addon, addon.eval("return ns.FrameState('vgGlyph')[AddonCompartmentFrame].__vertexColor"), "accent"), "a slot button's icon lights in the accent under the mouse").toBe(true);
  expect([pinned(addon, "BagsBar", "Vanguard_MenuStrip"), pinned(addon, "MicroMenuContainer", "Vanguard_MenuStrip")], "the bag bar and the micro menu ride in one bar, each at its row's right end").toEqual([[true, "RIGHT"], [true, "RIGHT"]]);
  expect(addon.eval("for _, e in ipairs(ns.errors) do if e.text:find('pin ') then return e.text end end return 'none'"), "pinning the first row fits both rows with no error: every row's anchor is made first").toBe("none");
  addon.eval("CreateFrame('Button', 'CharacterBag0Slot', BagsBar) CreateFrame('Button', 'CharacterBag1Slot', BagsBar) for i = 1, 11 do CreateFrame('Button', nil, BagsBar) end ns.PausePins(false)");
  expect(barSize(addon), "the bags row counts the bag buttons on the bar, not its other frames: the bar hugs their two slots inside a 12-unit margin (two rows tall)").toEqual([barW(2), BAR_H]);
  addon.eval("CharacterBag1Slot:Hide() ns.PausePins(false)");
  expect([...barSize(addon), addon.eval("return Vanguard_BagStrip == nil")], "one bag: the bar shrinks to hug its one slot, and there is no separate bag strip").toEqual([barW(1), BAR_H, true]);
  expect(addon.eval("local s = Vanguard_MenuStrip return { s:GetAlpha(), not s:IsMouseMotionEnabled() }"), "the bar is always shown by default (P2.18), nothing watching the mouse").toEqual([1, true]);
  expect(addon.eval("return { Vanguard_QuestTracker:GetWidth(), Vanguard_QuestTracker:GetHeight(), next(ObjectiveTrackerFrame.__points) == nil }"), "Vanguard's tracker is on: its spot is made (260 by 174) and the game's tracker is not pinned").toEqual([260, 174, true]);
});
it("menu strip: the game's tracker is pinned into the spot only while Vanguard's own tracker is off", () => {
  // Where the game's tracker is anchored: whether on the spot, and its height.
  const pinned = (addon) => addon.eval("local p = ObjectiveTrackerFrame.__points.TOPRIGHT return { p ~= nil and p.rel == Vanguard_QuestTracker, ObjectiveTrackerFrame:GetHeight() }");
  const saved = (profile) => ({ savedVariables: `VanguardDB.profiles.Default = ${profile}` });
  expect(pinned(loggedIn(UI_ENV + TIDY_ENV, saved("{ QuestTracker = { own = false } }"))), "Vanguard's tracker off: the game's sits under the info strip, no taller than its spot").toEqual([true, 174]);
  expect(pinned(loggedIn(UI_ENV + TIDY_ENV, saved("{ QuestTracker = { own = true } }"))), "Vanguard's tracker on: one owner only, the game's is not pinned").toEqual([false, 0]);
  expect(pinned(loggedIn(UI_ENV + TIDY_ENV, saved("{ modules = { QuestTracker = false } }"))), "the tracker module switched off altogether: the game's is pinned again").toEqual([true, 174]);
});
it("H31-13-1: menu strip: the game's tracker stays at its spot's height when the game sizes it again, after a fight if in one", () => {
  // TEST-ONLY: the game's UpdateHeight stretches the tracker to its managed container, as on both clients.
  const env = UI_ENV + TIDY_ENV + "function ObjectiveTrackerFrame:UpdateHeight() self:SetHeight(450) end";
  const addon = loggedIn(env, { savedVariables: "VanguardDB.profiles.Default = { QuestTracker = { own = false } }" });
  // Whether the tracker's TOPRIGHT sits on Vanguard's spot, and its height.
  const height = () => addon.eval("local p = ObjectiveTrackerFrame.__points.TOPRIGHT return { p ~= nil and p.rel == Vanguard_QuestTracker, ObjectiveTrackerFrame:GetHeight() }");
  addon.eval("ObjectiveTrackerFrame:ClearAllPoints() ObjectiveTrackerFrame:SetPoint('TOPRIGHT', UIParent, 'TOPRIGHT', 0, 0) ObjectiveTrackerFrame:UpdateHeight()");
  expect(height(), "the game's layout then its UpdateHeight: back on the spot, 174 tall").toEqual([true, 174]);
  addon.eval("ObjectiveTrackerFrame:UpdateHeight()");
  expect(height(), "a bare UpdateHeight (the tracker's OnShow)").toEqual([true, 174]);
  setCombat(addon, true);
  addon.eval("ObjectiveTrackerFrame:UpdateHeight()");
  expect(height(), "in combat the game's height stands").toEqual([true, 450]);
  setCombat(addon, false);
  expect([...height(), addon.eval("return #ns.errors")], "and the spot's height comes back after the fight").toEqual([true, 174, 0]);
});
it("H31-13-1: menu strip: without hooksecurefunc the game's tracker is still pinned, its later resizes left to the game", () => {
  const env = UI_ENV + TIDY_ENV + "function ObjectiveTrackerFrame:UpdateHeight() self:SetHeight(450) end hooksecurefunc = nil";
  const addon = loggedIn(env, { savedVariables: "VanguardDB.profiles.Default = { QuestTracker = { own = false } }" });
  expect(addon.eval("return ObjectiveTrackerFrame:GetHeight()"), "pinned at login").toBe(174);
  addon.eval("ObjectiveTrackerFrame:UpdateHeight()");
  expect(addon.eval("return { ObjectiveTrackerFrame:GetHeight(), #ns.errors }"), "no hook to keep it, and no error").toEqual([450, 0]);
});
it("the game's extras: a protected frame is hidden once, out of combat, with no Show hook", () => {
  const addon = loggedIn(UI_ENV + TIDY_ENV + "ProtectedBar = CreateFrame('Frame', 'ProtectedBar', UIParent) ProtectedBar.IsProtected = function() return true, false end __wfgStub.inCombat = true");
  // Shown, still under UIParent, and without a raw Show or SetShown hook.
  const state = () => addon.eval("local f = ProtectedBar return { f:IsShown(), f:GetParent() == UIParent, __wfgStub.ownField(f, 'Show') == nil and __wfgStub.ownField(f, 'SetShown') == nil }");
  addon.eval("ns.GetModule('DataBars').Suppress('ProtectedBar')");
  expect(state(), "in combat it is left alone, with no hook").toEqual([true, true, true]);
  setCombat(addon, false);
  expect(state(), "after combat it is hidden where it is, still with no hook").toEqual([false, true, true]);
  addon.eval("ProtectedBar:Show() ns.GetModule('DataBars').Suppress('ProtectedBar')");
  expect(state(), "hidden once: shown again when the game shows it, and a second Suppress does nothing").toEqual([true, true, true]);
});
it("the game's extras: each switch off leaves the game's frame alone, and missing frames are fine", () => {
  const off = loggedIn(UI_ENV + TIDY_ENV, { savedVariables: `VanguardDB.profiles = { Default = { DataBars = { xp = false, reputation = false },
    InfoStrip = { durability = false, clock = false }, Minimap = { icons = false }, MenuStrip = { menu = "always", tracker = false }, QuestTracker = { own = false } } }` });
  expect(["StatusTrackingBarManager", "TimeManagerClockButton"].map((n) => putAway(off, n)), "replacements off: the game's own stay").toEqual([false, false]);
  expect(putAway(off, "DurabilityFrame"), "the durability block off: the game's armoured man is still put away while the strip is on (R1.9)").toBe(true);
  const noStrip = loggedIn(UI_ENV + TIDY_ENV, { savedVariables: "VanguardDB.profiles = { Default = { modules = { InfoStrip = false } } }" });
  // (Shown at login, the figure is in the game's right container: wow-managed.lua.)
  expect([putAway(noStrip, "DurabilityFrame"), noStrip.eval("return DurabilityFrame:IsShown() and DurabilityFrame:GetParent() == RightManagedFrameContainer")], "the info strip module off: the game's durability figure is left where it was").toEqual([false, true]);
  expect(off.eval("return MinimapCluster.Tracking:GetParent() == MinimapCluster"), "minimap buttons off: tracking stays where the game put it").toBe(true);
  expect(off.eval("return { Vanguard_MenuStrip:GetAlpha(), Vanguard_MenuStrip.__scripts.OnUpdate == nil }"), "menu strip set to Always: always shown, nothing polling").toEqual([1, true]);
  expect(off.eval("local p = ObjectiveTrackerFrame.__points.TOPRIGHT return p ~= nil and p.rel == RightManagedFrameContainer and Vanguard_QuestTracker == nil"), "tracker off: the game's tracker is left alone, in the game's right container").toBe(true);
  const bare = loggedIn(UI_ENV);
  expect(bare.eval("return Vanguard_MenuStrip ~= nil and Vanguard_QuestTracker ~= nil"), "a client without these frames still gets the strip and the spot, with nothing to pin").toBe(true);
});
it("a menu button takes clicks while the game's notification badge is shown (#243)", () => {
  // TEST-ONLY badge, shaped like the game's NotificationOverlay: a hidden child frame over the whole button, high
  // above it; and a mouse-taking alert frame. The badge turns the mouse back on whenever it is shown.
  const BADGE_ENV = `__badge = CreateFrame("Frame", nil, CharacterMicroButton) __badge:SetAllPoints() __badge:SetFrameLevel(100) __badge:Hide()
    __badge:HookScript("OnShow", function(self) self:EnableMouse(true) self:SetHitRectInsets(0, 0, 0, 0) end)
    __alert = CreateFrame("Frame", nil, CharacterMicroButton) __alert:EnableMouse(true)`;
  const addon = loggedIn(UI_ENV + TIDY_ENV + MICRO_ENV + BADGE_ENV);
  // Whether a frame takes the mouse (clicks or motion), and its hit area's left inset.
  const state = (f) => addon.eval(`return { (${f}:IsMouseClickEnabled() or ${f}:IsMouseMotionEnabled()) and 1 or 0, ${f}.__hitInsets[1] }`);
  expect([state("__badge"), state("__alert")], "both frames take no mouse and have no place to hit").toEqual([[0, 512], [0, 512]]);
  addon.eval("__badge:Show()");
  expect(state("__badge"), "a badge shown later is made click-through again").toEqual([0, 512]);
  expect(addon.eval("return (ns.FrameState('vgSlot')[CharacterMicroButton].__hitInsets or {})[1] ~= 512"), "our own slot is left alone").toBe(true);
  addon.eval("local clicked = 0 CharacterMicroButton:HookScript('OnClick', function() clicked = clicked + 1 end) CharacterMicroButton:Click() __clicked = clicked");
  expect(addon.eval("return __clicked"), "a click reaches the button").toBe(1);
});
it("badges shown on two menu buttons in one fight both let clicks through once it ends (#243)", () => {
  // TEST-ONLY badges like the one above, on two menu buttons, each turning the mouse back on when shown.
  const BADGES_ENV = `local function badge(parent)
      local b = CreateFrame("Frame", nil, parent) b:SetAllPoints() b:SetFrameLevel(100) b:Hide()
      b:HookScript("OnShow", function(self) self:EnableMouse(true) self:SetHitRectInsets(0, 0, 0, 0) end)
      return b
    end
    __b1, __b2 = badge(CharacterMicroButton), badge(MainMenuMicroButton)`;
  const addon = loggedIn(UI_ENV + TIDY_ENV + MICRO_ENV + BADGES_ENV);
  setCombat(addon, true);
  addon.eval("__b1:Show() __b2:Show()");
  setCombat(addon, false);
  expect(addon.eval("return { __b1.__mouse and 1 or 0, __b1.__hitInsets[1], __b2.__mouse and 1 or 0, __b2.__hitInsets[1] }"), "both badges: no mouse, no place to hit").toEqual([0, 512, 0, 512]);
});
it("a frame the client keeps from addons on a menu button is left as it is", () => {
  // TEST-ONLY forbidden child on a menu button: the client refuses a hook on it.
  const FORBIDDEN_ENV = `__locked = CreateFrame("Frame", nil, CharacterMicroButton) __locked:EnableMouse(true)
    __locked.IsForbidden = function() return true end`;
  const addon = loggedIn(UI_ENV + TIDY_ENV + MICRO_ENV + FORBIDDEN_ENV);
  expect(addon.eval("return __locked.__mouse == true and __locked.__hitInsets == nil"), "no hook and no change: it keeps the mouse").toBe(true);
});
it("Round Four leftovers: menu glyphs, a target diamond, raid names above incoming heals", () => {
  const addon = loggedIn(UI_ENV + TIDY_ENV + MICRO_ENV + CLICK_LUA, { savedVariables: "VanguardDB.profiles.Default = { MenuStrip = { glyphs = true } }" });
  // A menu button's state: its icon, the icon's color, its faded art and kept flash, the icon's width.
  const glyph = (name) => addon.eval(`local b = ${name} local art
    for _, r in ipairs({ b:GetRegions() }) do if r.__texture == "TEST-ONLY-ART" then art = r.__alpha end end
    return { tex = ns.FrameState('vgGlyph')[b] and ns.FrameState('vgGlyph')[b].__texture, color = ns.FrameState('vgGlyph')[b] and ns.FrameState('vgGlyph')[b].__vertexColor, art = art, normal = b.normal.__alpha, flash = b.Flash.__alpha or 1, w = ns.FrameState('vgGlyph')[b] and ns.FrameState('vgGlyph')[b].__width }`);
  const char = glyph("CharacterMicroButton");
  expect(/Icons\\Character$/.test(char.tex) && /Icons\\MenuCog$/.test(glyph("MainMenuMicroButton").tex), "switched on, each menu button gets its Vanguard icon (a client without the rest is fine)").toBeTruthy();
  expect([char.art, char.normal, char.flash, r3(char.w * MENU)], "the game's art is faded but its alert flash stays; the icon is 20 screen pixels").toEqual([0, 0, 1, 20]);
  expect(isTok(addon, char.color, "text"), "the icon is text").toBeTruthy();
  const slot = addon.eval("local s = ns.FrameState('vgSlot')[CharacterMicroButton] return { s.__width, s.__height, s.__points.CENTER ~= nil, ns.FrameState('vgGlyph')[CharacterMicroButton]:GetParent() == s }");
  expect([r3(slot[0] * MENU), r3(slot[1] * MENU), slot[2], slot[3]], "each button sits on a centered slot 24 pixels wide and 30 tall (a 4-pixel gap to its neighbors), the icon on it").toEqual([24, 30, true, true]);
  const bag = addon.eval(`local b = MainMenuBarBackpackButton local art
    for _, r in ipairs({ b:GetRegions() }) do if r.__texture == "TEST-ONLY-ART" then art = r.__alpha end end
    return { art, b.icon.__alpha, b.icon.__texCoord[1] > 0, b.icon.__points.TOPLEFT.rel == ns.FrameState('vgSlot')[b], b.icon.__points.TOPLEFT.x }`);
  expect([...bag.slice(0, 4), r3(bag[4] * BAGS)], "bag buttons: the game's art faded, the bag icon kept, cropped and inset 3 pixels in its slot").toEqual([0, 1, true, true, 3]);
  addon.eval("CharacterMicroButton:Disable()");
  expect(isTok(addon, glyph("CharacterMicroButton").color, "disabled"), "and in the disabled tier while the button is disabled").toBeTruthy();
  addon.eval("CharacterMicroButton:Enable()");
  expect(isTok(addon, glyph("CharacterMicroButton").color, "text"), "back to text when it's enabled again").toBeTruthy();
  addon.eval('ns.Options.Show("bars")');
  expect(addon.eval('return __click("Vanguard icons on the menu buttons") and VanguardDB.profiles.Default.MenuStrip.glyphs'), "the switch is on the page").toBe(false);
  const plain = loggedIn(UI_ENV + TIDY_ENV + MICRO_ENV);
  expect(plain.eval("return { ns.FrameState('vgGlyph')[CharacterMicroButton] ~= nil, CharacterMicroButton.normal.__alpha, ns.FrameState('vgSlot')[CharacterMicroButton] ~= nil }"), "by default Vanguard's icon stands on the slot, the game's faded").toEqual([true, 0, true]);
  const off = loggedIn(UI_ENV + TIDY_ENV + MICRO_ENV, { savedVariables: "VanguardDB.profiles.Default = { MenuStrip = { glyphs = false } }" });
  expect(off.eval("return { ns.FrameState('vgGlyph')[CharacterMicroButton] == nil, CharacterMicroButton.normal.__alpha == nil, ns.FrameState('vgSlot')[CharacterMicroButton] ~= nil }"), "switched off, the game's own icon stays, on its slot").toEqual([true, true, true]);

  const plates = loggedIn(UNITS_ENV + CLICK_LUA + PLATE_ENV);
  plates.fire("NAME_PLATE_UNIT_ADDED", "nameplate1");
  plates.fire("PLAYER_ENTERING_WORLD");
  // A plate's target marker: shown, texture, color and where it's anchored.
  const marker = (unit) => plates.eval(`local m = ns.FrameState('vgPlate')[__plates.${unit}].marker return { m:IsShown(), m.__texture, m.__vertexColor, m.__points.LEFT.relPoint }`);
  const target = marker("nameplate1");
  expect(target[0] === true && /Textures\\Diamond$/.test(target[1]) && isTok(plates, target[2], "accent") && target[3] === "RIGHT", "your target's plate gets an accent diamond at its right").toBeTruthy();
  // Whether a plate's target marker shows.
  const shown = (unit) => plates.eval(`return ns.FrameState('vgPlate')[__plates.${unit}].marker:IsShown()`);
  expect(shown("nameplate2"), "other plates don't").toBe(false);
  plates.eval('VanguardDB.profiles.Default.Nameplates.targetBorder = false ns.GetModule("Nameplates").Update(ns.FrameState("vgPlate")[__plates.nameplate1], "nameplate1")');
  expect(shown("nameplate1"), "and it goes with the target border switch").toBe(false);

  const raid = loggedIn(UNITS_ENV + RAID_ENV + HEALING_ENV);
  raid.eval('__spawn(1, "raid1")');
  const layers = raid.eval(`local b = Vanguard_RaidUnitButton1
    return { b.name:GetParent() == b.texts and b.status:GetParent() == b.texts and b.role:GetParent() == b.texts and b.roleShadow:GetParent() == b.texts,
      b.texts:GetFrameLevel() > b.heal:GetFrameLevel() and b.texts:GetFrameLevel() > b.shield:GetFrameLevel(), b.texts:GetFrameLevel() < b.overlay:GetFrameLevel() }`);
  expect(layers, "a tile's name, role and status sit above the incoming-heal and shield bars, under the status marks").toEqual([true, true, true]);
});
// TEST-ONLY the game's state textures on a menu button and the backpack, and the methods and script that set their
// alpha back (MainMenuBarMicroButtonMixin OnLeave, SetPushed, SetNormal; BaseBagSlotButtonMixin:UpdateTextures).
const ALPHA_RESET_ENV = `
  local function states(b)
    b.pushed, b.highlight = b:CreateTexture(), b:CreateTexture()
    b.normal = b.normal or b:CreateTexture()
    b.GetNormalTexture = function(self) return self.normal end
    b.GetPushedTexture = function(self) return self.pushed end
    b.GetHighlightTexture = function(self) return self.highlight end
  end
  states(CharacterMicroButton) states(MainMenuBarBackpackButton)
  CharacterMicroButton:SetScript("OnLeave", function(self) self.normal:SetAlpha(1) end)
  function CharacterMicroButton:SetPushed() self.highlight:SetAlpha(0.5) end
  function CharacterMicroButton:SetNormal() self.highlight:SetAlpha(1) end
  function MainMenuBarBackpackButton:UpdateTextures() self.highlight:SetAlpha(0.4) self.normal:SetAlpha(1) self.pushed:SetAlpha(1) end
`;
it("menu strip: the game's own icon and highlight stay faded after it sets their alpha back (K6-2)", () => {
  const addon = loggedIn(UI_ENV + TIDY_ENV + MICRO_ENV + ALPHA_RESET_ENV, { savedVariables: "VanguardDB.profiles.Default = { MenuStrip = { glyphs = true } }" });
  // The alpha of a button's normal, pushed and highlight textures.
  const states = (name) => addon.eval(`local b = ${name} return { b.normal.__alpha, b.pushed.__alpha, b.highlight.__alpha }`);
  expect(states("CharacterMicroButton"), "skinned: the game's state art is faded").toEqual([0, 0, 0]);
  addon.hover("CharacterMicroButton");
  addon.hover(null);
  expect(states("CharacterMicroButton"), "after the game's mouse-leave put the icon back, it is faded again").toEqual([0, 0, 0]);
  addon.eval("CharacterMicroButton:SetPushed()");
  expect(states("CharacterMicroButton"), "after SetPushed's highlight alpha").toEqual([0, 0, 0]);
  addon.eval("CharacterMicroButton:SetNormal()");
  expect(states("CharacterMicroButton"), "after SetNormal's highlight alpha").toEqual([0, 0, 0]);
  addon.eval("MainMenuBarBackpackButton:UpdateTextures()");
  expect(states("MainMenuBarBackpackButton"), "a bag button after the game redrew its textures").toEqual([0, 0, 0]);
});
it("menu strip: set to mouseover, shown by the mouse entering and leaving it and its buttons, with nothing polling", () => {
  const addon = loggedIn(UI_ENV + TIDY_ENV + MICRO_ENV + STRIPS_ENV, { savedVariables: 'VanguardDB.profiles.Default = { MenuStrip = { menu = "mouseover" } }' });
  // The menu strip's alpha.
  const alpha = () => addon.eval("return Vanguard_MenuStrip:GetAlpha()");
  expect(addon.eval("local s = Vanguard_MenuStrip return { s:GetScript('OnUpdate') == nil, s.__mouseMotion, s.__mouseClick }"), "no OnUpdate; the strip feels the mouse but lets clicks through").toEqual([true, true, false]);
  addon.hover("CharacterMicroButton");
  expect(alpha(), "straight onto a button: the strip shows").toBe(1);
  addon.hover("Vanguard_MenuStrip");
  expect(alpha(), "from the button onto the strip between buttons: still shown").toBe(1);
  addon.hover("EJMicroButton");
  addon.hover(null);
  expect(alpha(), "off the strip: hidden").toBe(0);
  addon.hover("MainMenuMicroButton");
  addon.eval("Vanguard_MenuStrip.__mouseOver = true");
  addon.hover(null);
  expect(alpha(), "leaving a button while still over the strip keeps it shown").toBe(1);
});
it("bag and menu bar: the bars' own frame art is hidden, the key ring gets a full slot and no fill", () => {
  const addon = strips();
  expect(addon.eval("return { MicroMenu.BorderArt.__alpha, MicroMenu.BackgroundArt.__alpha, BagsBar.BorderArt.__alpha }"), "the brass box is faded").toEqual([0, 0, 0]);
  const ring = addon.eval("local b = KeyRingButton return { b.icon.__alpha, b.icon.__points.TOPLEFT.rel == ns.FrameState('vgSlot')[b], b.icon.__texCoord[1] > 0, ns.FrameState('vgSlot')[b].__width, ns.FrameState('vgFill')[b] == nil, b:GetWidth() }");
  expect([ring[0], ring[1], ring[2], r3(ring[3] * BAGS), ring[4], ring[5]], "the key ring: widened from 33 to a bag's 45 units, its icon cropped in a full 24-pixel slot, no fill").toEqual([1, true, true, 24, true, 45]);
  const off = loggedIn(UI_ENV + TIDY_ENV + MICRO_ENV + STRIPS_ENV, { savedVariables: "VanguardDB.profiles.Default = { MenuStrip = { glyphs = true } }" });
  expect(off.eval("return { MicroMenu.BorderArt.__alpha, ns.FrameState('vgSlot')[KeyRingButton] ~= nil }"), "with or without the line icons, the frame art goes and the key ring is framed").toEqual([0, true]);
});
it("bag and menu bar: every row's anchor has a size, so the bars get a rect to draw in", () => {
  const addon = strips("BagsBar:SetSize(315, 45) MicroMenuContainer:SetSize(226.5, 30) __menuButtons(8)");
  // The client gives a zero-sized frame no rect and draws nothing anchored to one: the bar showed its panel and divider with nothing in it (seen in game).
  const rects = (names) => addon.eval(`local out = {} for _, n in ipairs({ ${names.map((n) => JSON.stringify(n)).join(", ")} }) do out[#out + 1] = _G[n]:IsRectValid() end return out`);
  expect(addon.eval("local MS = ns.GetModule('MenuStrip') local out = {} for i, row in ipairs(MS.ROWS) do out[i] = { row.anchor:GetWidth(), row.anchor:GetHeight(), row.anchor:IsRectValid() } end return out"),
    "each row's anchor is its row's box: as wide as the row, a slot tall, with a rect").toEqual([[2 * 28 - 4, 24, true], [8 * 28 - 4, 24, true]]);
  expect(rects(["Vanguard_MenuStrip", "BagsBar", "MicroMenuContainer"]), "the bar and both of the game's bars have rects").toEqual([true, true, true]);
  addon.eval("local MS = ns.GetModule('MenuStrip') Probe = CreateFrame('Frame', 'Probe', UIParent) Probe:SetSize(10, 10) Probe:SetPoint('RIGHT', MS.ROWS[1].anchor, 'TOPRIGHT') Empty = CreateFrame('Frame', 'Empty', UIParent) Empty:SetPoint('CENTER')");
  expect(rects(["Probe"]), "the harness lays out what hangs on a row's anchor").toEqual([true]);
  addon.eval("Probe:SetPoint('RIGHT', Empty, 'TOPRIGHT')");
  expect(rects(["Empty", "Probe"]), "and, like the client, gives nothing hung on a zero-sized frame a rect").toEqual([false, false]);
  addon.eval("MainMenuBarBackpackButton:Hide() KeyRingButton:Hide() MicroMenuContainer:SetSize(0, 30) __menuButtons(0) ns.PausePins(false)");
  expect(addon.eval("local MS = ns.GetModule('MenuStrip') return { MS.ROWS[1].anchor:GetWidth(), MS.ROWS[2].anchor:GetWidth(), Vanguard_MenuStrip:GetWidth() }"),
    "rows with no buttons keep a unit-wide anchor (the bar hugs its margins)").toEqual([1, 1, 24]);
});
it("bag and menu bar: the bags and menu the game hides on an input switch come back, after combat", () => {
  const addon = strips();
  // Whether the bag bar and the micro menu are shown themselves.
  const shown = () => addon.eval("return { BagsBar:IsShown(), MicroMenu:IsShown() }");
  addon.eval("MicroMenu:Hide() BagsBar:Hide()");
  expect(shown(), "the game's gamepad switch hides both: shown again at once").toEqual([true, true]);
  addon.eval("Vanguard_MenuStrip:Hide()");
  expect(shown(), "hidden only with the bar, they keep their own shown state").toEqual([true, true]);
  addon.eval("Vanguard_MenuStrip:Show()");
  setCombat(addon, true);
  addon.eval("MicroMenu:Hide()");
  expect(shown(), "in combat it waits").toEqual([true, false]);
  setCombat(addon, false);
  expect(shown(), "and shows it when combat ends").toEqual([true, true]);
});
it("H31-14-1: bag and menu bar: the menu the game leaves in its pet battle bar comes back when the battle ends, after combat", () => {
  const addon = strips(`__menuButtons(8) CharacterMicroButton:SetParent(MicroMenu) MainMenuMicroButton:SetParent(MicroMenu)
    __battleBar = CreateFrame("Frame", "TEST_ONLY_BattleBar", UIParent) __battleBar:Hide() __resets = 0
    function MicroMenu:ResetMicroMenuPosition() __resets = __resets + 1 self:SetParent(MicroMenuContainer) end`);
  // Whether the menu is back under MicroMenuContainer, whether its Character button shows, and how often the game's reset ran.
  const home = () => addon.eval("return { MicroMenu:GetParent() == MicroMenuContainer, CharacterMicroButton:IsVisible(), __resets }");
  addon.fire("PET_BATTLE_CLOSE");
  expect(home(), "already home: the game's reset is not called").toEqual([true, true, 0]);
  addon.eval("MicroMenu:SetParent(__battleBar)");
  expect(home(), "the battle bar holds the menu, hidden with it").toEqual([false, false, 0]);
  setCombat(addon, true);
  addon.fire("PET_BATTLE_CLOSE");
  expect(home(), "in combat it waits").toEqual([false, false, 0]);
  setCombat(addon, false);
  expect(home(), "and the game's own reset puts it back when the fight ends").toEqual([true, true, 1]);
});
it("H31-14-1: bag and menu bar: a client whose menu has no reset, or no menu, is left alone when a pet battle ends", () => {
  const addon = strips(`__other = CreateFrame("Frame", nil, UIParent) MicroMenu:SetParent(__other)`);
  addon.fire("PET_BATTLE_CLOSE");
  expect(addon.eval("return MicroMenu:GetParent() == __other"), "no ResetMicroMenuPosition: nothing moves").toBe(true);
  addon.eval("MicroMenu = nil");
  addon.fire("PET_BATTLE_CLOSE");
  expect(addon.eval("return #ns.errors"), "no menu at all: no error").toBe(0);
});
// Where a seated bar's RIGHT point sits on its row's anchor (row k of the bar): { x, y } in screen units.
const seatOf = (addon, bar, k, scale) => addon.eval(`local p = ${bar}.__points.RIGHT return { p.rel == ns.GetModule("MenuStrip").ROWS[${k}].anchor, p.relPoint, p.x, p.y }`).map((v, i) => (i > 1 ? r3(v * scale) : v));
it("bag and menu bar: the rows re-fit when the game lays the bars out or resizes them", () => {
  const addon = strips("__menuButtons(0)");
  expect(barSize(addon), "before the game lays the menu out, the bar hugs the bags row's two slots, a bags row, a gap and a menu row tall").toEqual([barW(2), BAR_H]);
  addon.eval("__menuButtons(14) MicroMenuContainer:Layout()");
  expect(barSize(addon), "the bar grows around the laid-out micro menu").toEqual([barW(14), BAR_H]);
  // Each row's last slot sits at its anchor (its button reaches past it by half the difference), its middle on the row's.
  expect(seatOf(addon, "MicroMenuContainer", 2, MENU), "the menu: the lower row, its middle 55 pixels below the top (the 12-pixel margin, the bags row, the gap and half a 30-pixel slot)").toEqual([true, "TOPRIGHT", r3((32 * MENU - 24) / 2), -55]);
  expect(seatOf(addon, "BagsBar", 1, BAGS), "the bags: the upper row, its middle 24 pixels below the top").toEqual([true, "TOPRIGHT", r3((45 * BAGS - 24) / 2), -24]);
  addon.eval("BagsBar:SetScale(1) BagsBar:Layout()");
  expect([barSize(addon)[0], r3(addon.eval("return BagsBar:GetScale()"))], "a narrower bag row leaves the bar as wide as the menu, and the game's reset of the bag bar's scale is undone").toEqual([barW(14), r3(BAGS)]);
  addon.eval("__menuButtons(17) MicroMenuContainer:SetSize(500, 40) MicroMenuContainer.__scripts.OnSizeChanged(MicroMenuContainer, 500, 40)");
  expect(barSize(addon)[0], "a size change alone re-fits the bar").toBe(barW(17));
  expect(addon.eval("local d = ns.GetModule('MenuStrip').divider local p = d.__points.LEFT return { p.relPoint, p.x, p.y, d.__points.RIGHT.x, d:GetHeight() }"), "a one-pixel accent line between the rows, across the bar inside its margins").toEqual(["TOPLEFT", 12, -38, -12, addon.eval("return ns.Theme.Pixel(Vanguard_MenuStrip)")]);
  expect(isTok(addon, addon.eval("return ns.GetModule('MenuStrip').divider.__vertexColor"), "accent"), "in the accent").toBe(true);
  addon.eval("ns.Theme.SetAccent(0.1, 0.9, 0.2)");
  expect(addon.eval("return ns.GetModule('MenuStrip').divider.__vertexColor"), "which it follows").toEqual([0.1, 0.9, 0.2, 1]);
});
it("bag and menu bar: retail's queue eye, which the micro menu container counts in its width, is no slot", () => {
  // TEST-ONLY retail shape: the eye is a child of the container (scale 0.6, 45 wide, 1.2 in), so the container is that much wider than its 12 buttons.
  const addon = strips(`__menuW = 12 * 27 + 5 + 45 * 0.6 + 1.2
    QueueStatusButton = CreateFrame("Button", "QueueStatusButton", MicroMenuContainer) QueueStatusButton:SetSize(45, 45) QueueStatusButton:SetScale(0.6) __menuButtons(12)`);
  addon.eval("MicroMenuContainer:Layout()");
  expect([addon.eval("return MicroMenuContainer:GetWidth()") > 12 * 27 + 5, barSize(addon)], "twelve micro buttons are twelve slots, however wide the container").toEqual([true, [barW(12), BAR_H]]);
});
// TEST-ONLY Forever bag bar: its Layout sets the key ring back to its own 33 units and, last, draws two pooled dividers
// anew by method, as the game does (Blizzard_MainMenuBarBagButtons/Shared/BagsBar.lua BagsBarMixin:Layout, useDividers
// true in Camelot/MainMenuBarBagButtons.xml). OnLoad hands its Layout to EventRegistry by value (BagsBarMixin:OnLoad),
// so a layout from an item pickup's expand change never goes through the frame's Layout key.
const FOREVER_BAGS_ENV = `
  BagsBar.bagPadding = 2
  BagsBar.useDividers = true
  BagsBar.HorizontalDividersPool = { active = {} }
  function BagsBar.HorizontalDividersPool:ReleaseAll() for d in pairs(self.active) do d:Hide() end self.active = {} end
  function BagsBar.HorizontalDividersPool:EnumerateActive() return pairs(self.active) end
  function BagsBar:UpdateDividers()
    self.HorizontalDividersPool:ReleaseAll()
    for i = 1, 2 do local d = CreateFrame("Frame", nil, self) d:Show() self.HorizontalDividersPool.active[d] = true end
  end
  function BagsBar:Layout()
    self:SetSize(266, 45) KeyRingButton:SetSize(33, 45)
    if self.useDividers then self:UpdateDividers() end
  end
  EventRegistry:RegisterCallback("MainMenuBarManager.OnExpandChanged", BagsBar.Layout, BagsBar)
  BagsBar:Layout()
`;
it("bag and menu bar: after each layout the game's key ring is a bag's size again and its brass dividers stay faded", () => {
  const addon = strips(FOREVER_BAGS_ENV);
  // The alpha of each divider the game has drawn.
  const dividers = () => addon.eval("local out = {} for d in BagsBar.HorizontalDividersPool:EnumerateActive() do out[#out + 1] = d:GetAlpha() end return out");
  expect([addon.eval("return KeyRingButton:GetWidth()"), dividers()], "the dividers the game drew at login are faded, the key ring a full slot").toEqual([45, [0, 0]]);
  addon.eval("BagsBar:Layout()");
  expect([addon.eval("return KeyRingButton:GetWidth()"), dividers()], "a layout resets the key ring to 33 and draws new dividers: both put right again").toEqual([45, [0, 0]]);
  setCombat(addon, true);
  addon.eval("BagsBar:Layout()");
  expect(addon.eval("return KeyRingButton:GetWidth()"), "in combat the key ring waits").toBe(33);
  setCombat(addon, false);
  expect(addon.eval("return KeyRingButton:GetWidth()"), "and is put right when combat ends").toBe(45);
});
it("bag and menu bar: a layout the game runs from its expand callback (picking up an item) is put right too", () => {
  const addon = strips(FOREVER_BAGS_ENV);
  // The key ring's width and the alpha of each divider the game has drawn.
  const state = () => addon.eval("local out = {} for d in BagsBar.HorizontalDividersPool:EnumerateActive() do out[#out + 1] = d:GetAlpha() end return { KeyRingButton:GetWidth(), out }");
  addon.eval('EventRegistry:TriggerEvent("MainMenuBarManager.OnExpandChanged")');
  expect(state(), "the key ring is a full slot again and the new dividers are faded").toEqual([45, [0, 0]]);
});
it("bag and menu bar: a bag padding changed in Edit Mode is read again at the next layout", () => {
  const addon = strips(FOREVER_BAGS_ENV);
  expect(r3(addon.eval("return BagsBar:GetScale()")), "the bags are laid out with the game's 2 units between them").toBe(r3(28 / 47));
  addon.eval("BagsBar.bagPadding = 6 BagsBar:Layout()");
  expect(r3(addon.eval("return BagsBar:GetScale()")), "a wider padding scales the bar so the bags still sit one slot and a gap apart").toBe(r3(28 / 51));
});
it("bag and menu bar: the game's menu icons are drawn larger than their slots, so the icon fills the slot, uncropped", () => {
  // TEST-ONLY quest log button showing one of the game's menu icons; the character button's art has no atlas,
  // and the guild button's is a menu atlas in no button state (a shine, not an icon).
  const addon = strips(`
    local b = __micro("QuestLogMicroButton")
    b.normal:SetAtlas("UI-HUD-MicroMenu-Questlog-Up")
    __micro("GuildMicroButton").normal:SetAtlas("UI-HUD-MicroMenu-Shine")
  `, { savedVariables: "VanguardDB.profiles.Default = { MenuStrip = { glyphs = false } }" });
  // A button's normal texture: its two corners' offsets from the slot's, the slot's size, the inset, and its texture coordinates.
  const place = (name) => addon.eval(`local b = ${name} local p = b.normal.__points
    return { p.TOPLEFT.x, p.TOPLEFT.y, p.BOTTOMRIGHT.x, p.BOTTOMRIGHT.y, ns.FrameState('vgSlot')[b].__width, ns.FrameState('vgSlot')[b].__height, ns.FrameState('vgInset')[b], b.normal.__texCoord == nil }`);
  const { left: l, right: r, top: t, bottom: btm } = addon.eval("return ns.GetModule('MenuStrip').ICON_BOX");
  const [x0, y0, x1, y1, w, h, d, uncropped] = place("QuestLogMicroButton");
  const fw = (w - 2 * d) / (r - l), fh = (h - 2 * d) / (btm - t);
  expect([x0 + fw * l, y0 - fh * t, x1 - fw * (1 - r), y1 + fh * (1 - btm)].map(r3), "so the icon's box lands exactly on its place, the inset in from the slot's edge").toEqual([d, -d, -d, d].map(r3));
  expect(uncropped, "and nothing is cropped (the client counts an atlas's coordinates its own way)").toBe(true);
  const [cx0, cy0, cx1, cy1, , , cd] = place("CharacterMicroButton");
  expect([cx0, cy0, cx1, cy1].map(r3), "art that isn't one of the game's menu icons fits inside the inset").toEqual([cd, -cd, -cd, cd].map(r3));
  const [gx0, gy0, gx1, gy1, , , gd] = place("GuildMicroButton");
  expect([gx0, gy0, gx1, gy1].map(r3), "and so does a menu atlas in no button state").toEqual([gd, -gd, -gd, gd].map(r3));
});
// TEST-ONLY bars laid out as the game lays them out: nine menu buttons 27 units apart (32 wide,
// overlapping by 5) from the micro menu's left, and the bags right to left from the bag bar's
// right edge, 2 units apart, the key ring last at its 33 units.
const GAME_BARS_ENV = `
  MicroMenuContainer:SetSize(9 * 27 + 5, 40)
  for i, name in ipairs({ "Character", "PlayerSpells", "Talent", "Achievement", "QuestLog", "Guild", "LFD", "Collections", "MainMenu" }) do
    local b = CreateFrame("Button", name .. "MicroButton", MicroMenuContainer) b:SetSize(32, 40) b:SetPoint("LEFT", MicroMenuContainer, "LEFT", (i - 1) * 27, 0)
  end
  BagsBar:SetSize(5 * 47 + 33, 45)
  local prev
  for i, name in ipairs({ "MainMenuBarBackpackButton", "CharacterBag0Slot", "CharacterBag1Slot", "CharacterBag2Slot", "CharacterBag3Slot", "KeyRingButton" }) do
    local b = CreateFrame("Button", name, BagsBar) b:SetSize(i == 6 and 33 or 45, 45) b.icon = b:CreateTexture()
    if prev then b:SetPoint("RIGHT", prev, "LEFT", -2, 0) else b:SetPoint("RIGHT", BagsBar, "RIGHT") end
    prev = b
  end
`;
// Every slot's screen rect (left, bottom, right, top, to three places) in a row (1 bags, 2 menu), left to right.
const slotRects = (addon, k) => addon.eval(`local MS, out = ns.GetModule("MenuStrip"), {}
  for i, b in ipairs(MS.slotted) do if ns.FrameState('vgRow')[b] == MS.ROWS[${k}] then out[#out + 1] = i end end return out`)
  .map((i) => addon.frame(`ns.FrameState("vgSlot")[ns.GetModule("MenuStrip").slotted[${i}]]`).rect)
  .map((r) => [r.left, r.bottom, r.right, r.top].map(r3)).sort((a, b) => a[0] - b[0]);
it("bag and menu bar: the bar hugs its slots, one size, one baseline per row, one pair of edges", () => {
  const addon = loggedIn(UI_ENV + TIDY_ENV + GAME_BARS_ENV);
  const bar = addon.frame("Vanguard_MenuStrip").rect;
  const bags = slotRects(addon, 1), menu = slotRects(addon, 2);
  expect([bags.length, menu.length], "six bag slots (the key ring with them) over nine menu slots").toEqual([6, 9]);
  expect([bags.every((r) => r3(r[2] - r[0]) === 24 && r3(r[3] - r[1]) === 24), menu.every((r) => r3(r[2] - r[0]) === 24 && r3(r[3] - r[1]) === 30)],
    "every bag slot is 24 pixels square, the key ring's too; every menu slot is 24 wide and 30 tall").toEqual([true, true]);
  // The left edges' steps along a row.
  const steps = (row) => row.slice(1).map((r, i) => r3(r[0] - row[i][0]));
  expect([steps(bags), steps(menu)], "each row steps one slot and a 4-pixel gap at a time").toEqual([Array(5).fill(28), Array(8).fill(28)]);
  expect([new Set(bags.map((r) => r[1])).size, new Set(menu.map((r) => r[1])).size], "each row on one baseline").toEqual([1, 1]);
  const pad = [r3(menu[0][0] - bar.left), r3(bar.right - menu[8][2]), r3(menu[0][1] - bar.bottom), r3(bar.top - bags[0][3])];
  expect(pad, "the same 12-pixel padding on all four sides: the menu row spans the bar, the bags sit on top").toEqual([12, 12, 12, 12]);
  expect([r3(bags[0][0] - menu[0][0]), r3(menu[8][2] - bags[5][2])], "the shorter bag row is centered over the menu row (3 slots' room each side)").toEqual([42, 42]);
  expect(r3(bags[0][1] - menu[0][3]), "a 4-pixel gap between the rows").toBe(4);
  const line = addon.frame("ns.GetModule('MenuStrip').divider").rect;
  expect([r3(line.left), r3(line.right)], "the divider runs under the slots only, edge to edge with the longer row").toEqual([menu[0][0], menu[8][2]]);
  expect(line.bottom >= menu[0][3] && line.top <= bags[0][1], "between the rows").toBe(true);
  expect([r3(bar.right), r3(bar.bottom), r3(bar.right - bar.left)], "the bar keeps its bottom-right corner, 16 and 20 in from the screen's").toEqual([1904, 20, barW(9)]);
  addon.eval(`for _, name in ipairs({ "Help", "Store", "EJ", "Housing", "Profession" }) do CreateFrame("Button", name .. "MicroButton", MicroMenuContainer):SetSize(32, 40) end
    MicroMenuContainer:SetSize(14 * 27 + 5, 40) MicroMenuContainer.__scripts.OnSizeChanged(MicroMenuContainer)`);
  const wide = addon.frame("Vanguard_MenuStrip").rect;
  expect([r3(wide.right), r3(wide.right - wide.left)], "fourteen menu buttons: the bar grows to the left only").toEqual([1904, barW(14)]);
});
it("bag and menu bar: one mover keeps the menu strip's saved spot; the bag strip's spot and the line icons are dropped once", () => {
  const spots = 'positions = { menustrip = { point = "BOTTOMLEFT", relPoint = "BOTTOMLEFT", x = 400, y = 20 }, bagstrip = { point = "BOTTOMLEFT", relPoint = "BOTTOMLEFT", x = 10, y = 10 } }';
  const old = loggedIn(UI_ENV + TIDY_ENV + MICRO_ENV + STRIPS_ENV, { firstRun: true, savedVariables: `VanguardDB = { version = 1, setupDone = true, profiles = { Default = { MenuStrip = { glyphs = true }, ${spots} } } }` });
  const saved = old.eval("local p = VanguardDB.profiles.Default return { VanguardDB.version, p.MenuStrip.glyphs, p.positions.bagstrip == nil, p.positions.menustrip.x }");
  expect(saved, "an older file: the game's icons again and the bag strip's spot gone, the menu strip's kept").toEqual([2, false, true, 400]);
  expect(old.eval("local p = Vanguard_MenuStrip.__points.BOTTOMLEFT return { p.x, p.y, ns.FrameState('vgGlyph')[CharacterMicroButton] == nil }"), "the bar stands where the menu strip was, with the game's icons").toEqual([400, 20, true]);
  expect(old.eval("local keys = {} for _, m in ipairs(ns.MoverList()) do keys[m.key] = m.label end return { keys.menustrip, keys.bagstrip == nil }"), "one mover for the bar").toEqual(["Bags and game menu", true]);
  const now = loggedIn(UI_ENV + TIDY_ENV + MICRO_ENV + STRIPS_ENV, { savedVariables: "VanguardDB.profiles.Default = { MenuStrip = { glyphs = true } }" });
  expect(now.eval("return ns.FrameState('vgGlyph')[CharacterMicroButton] ~= nil"), "line icons switched on after the upgrade stay on").toBe(true);
});
it("bag and menu bar: no re-fit while pins are paused or in combat, and one queued entry per bar", () => {
  const addon = strips("__menuButtons(0)");
  addon.eval("ns.PausePins(true) __menuButtons(17) MicroMenuContainer:Layout()");
  expect(barSize(addon)[0], "Edit Mode open: the bar waits").toBe(barW(2));
  addon.eval("ns.PausePins(false)");
  expect(barSize(addon)[0], "and fits when it closes").toBe(barW(17));
  setCombat(addon, true);
  addon.eval("__menuButtons(9) MicroMenuContainer:Layout()");
  const queued = addon.eval("return ns.QueuedCount()");
  addon.eval("for _ = 1, 50 do MicroMenuContainer:Layout() end");
  expect([barSize(addon)[0], addon.eval("return ns.QueuedCount()")], "in combat nothing changes, and 50 more Layout calls queue nothing more").toEqual([barW(17), queued]);
  setCombat(addon, false);
  expect(barSize(addon)[0], "after combat the bar fits").toBe(barW(9));
  const plain = loggedIn(UI_ENV + 'CreateFrame("Frame", "MicroMenuContainer", UIParent) function MicroMenuContainer:Layout() end');
  expect(plain.eval("return { MicroMenuContainer:GetParent() == Vanguard_MenuStrip, MicroMenuContainer.__scripts.OnSizeChanged ~= nil }"), "a client without hooksecurefunc still pins and watches the size").toEqual([true, true]);
});
it("bag and menu bar: slots are 24 screen pixels wide, take the clicks, and light up under the mouse only", () => {
  const addon = strips("", { savedVariables: "VanguardDB.profiles.Default = { MenuStrip = { glyphs = false } }" });
  // A button's slot: its side and the button's hit insets in screen pixels, its frame level against the button's, and its accent edge's color.
  const slot = (name, scale) => addon.eval(`local b = ${name} local s = ns.FrameState('vgSlot')[b] local e
    for _, w in ipairs(__wfgStub.frames) do if w.__parent == s and w.__layer == "BORDER" and w.__sublevel == 0 and w.__vertexColor and w.__vertexColor[1] > 0 then e = w.__vertexColor end end
    return { s.__width, b.__hitInsets and b.__hitInsets[3] or 0, s:GetFrameLevel() < b:GetFrameLevel(), e }`).map((v, i) => (i < 2 ? r3(v * scale) : v));
  const char = slot("CharacterMicroButton", MENU);
  expect(char.slice(0, 3), "a menu slot: 24 pixels wide and 30 tall, the 40-unit button taking clicks on the slot only, drawn under the button").toEqual([24, r3((40 * MENU - 30) / 2), true]);
  expect(char[3][3], "its accent edge is hidden while nothing touches it (a quiet slot)").toBe(0);
  expect(slot("MainMenuBarBackpackButton", BAGS).slice(0, 3), "a bag slot: the same 24 pixels").toEqual([24, r3((45 * BAGS - 24) / 2), true]);
  const accent = addon.eval("return { ns.Theme.Accent() }");
  addon.eval("CharacterMicroButton.__scripts.OnEnter(CharacterMicroButton)");
  const lit = slot("CharacterMicroButton", MENU)[3];
  expect([0, 1, 2].every((i) => lit[i] > accent[i]) && lit[3] === 1, "the mouse over it: the edge shows, brighter than the accent").toBe(true);
  addon.eval("CharacterMicroButton.__scripts.OnMouseDown(CharacterMicroButton)");
  const held = slot("CharacterMicroButton", MENU)[3];
  expect([0, 1, 2].every((i) => held[i] < accent[i]), "held down: it darkens").toBe(true);
  addon.eval("CharacterMicroButton.__mouseOver = true CharacterMicroButton.__scripts.OnMouseUp(CharacterMicroButton)");
  expect(slot("CharacterMicroButton", MENU)[3], "let go over it: bright again").toEqual(lit);
  addon.eval("CharacterMicroButton.__mouseOver = false CharacterMicroButton.__scripts.OnMouseUp(CharacterMicroButton)");
  expect(slot("CharacterMicroButton", MENU)[3][3], "let go elsewhere: hidden again").toBe(0);
  addon.eval("CharacterMicroButton.__scripts.OnLeave(CharacterMicroButton)");
  expect(slot("CharacterMicroButton", MENU)[3][3], "and when the mouse leaves").toBe(0);
  addon.eval("ns.Theme.SetAccent(0.2, 0.4, 0.6)");
  expect(slot("CharacterMicroButton", MENU)[3], "the edge follows a new accent (still hidden)").toEqual([0.2, 0.4, 0.6, 0]);
  addon.eval("CharacterMicroButton.__scripts.OnEnter(CharacterMicroButton)");
  expect(slot("CharacterMicroButton", MENU)[3][3], "and shows in it under the mouse").toBe(1);
  addon.eval("CharacterMicroButton.__scripts.OnLeave(CharacterMicroButton)");
  const well = addon.eval(`local s, out = ns.FrameState('vgSlot')[CharacterMicroButton], { bevel = {}, colors = {} }
    for _, w in ipairs(__wfgStub.frames) do if w.__parent == s and w.__vertexColor then
      if w.__layer == "BORDER" and w.__sublevel == 1 then out.bevel[#out.bevel + 1] = w.__vertexColor[4] end
      out.colors[#out.colors + 1] = w.__vertexColor
    end end
    return out`);
  expect(well.bevel, "a dark well: its bevel lines don't show").toEqual([0, 0]);
  expect(["void", "darkBar"].map((t) => well.colors.some((c) => isTok(addon, c, t))), "filled with the void color, ringed in a lighter line").toEqual([true, true]);
  expect(addon.eval("return { CharacterMicroButton.Background.__alpha, CharacterMicroButton.normal.__alpha == nil, CharacterMicroButton.Flash.__alpha == nil }"), "the game's background plate goes; its icon and alert flash stay").toEqual([0, true, true]);
  addon.eval("CharacterMicroButton:Disable()");
  expect(addon.eval("return CharacterMicroButton.normal.__desaturated"), "a disabled button's icon is grey").toBe(true);
  addon.eval("CharacterMicroButton:Enable()");
  expect(addon.eval("return CharacterMicroButton.normal.__desaturated"), "and in color again when enabled").toBe(false);
  addon.eval("CharacterMicroButton:SetScale(0.5) MicroMenuContainer:Layout()");
  expect(r3(addon.eval("return ns.FrameState('vgSlot')[CharacterMicroButton].__width") * MENU * 0.5), "a smaller button: its slot shrinks to its place in the row, re-sized by the re-fit").toBe(r3(27 * MENU * 0.5 - 4));
  expect(r3(addon.eval("return ns.FrameState('vgSlot')[EJMicroButton].__width") * MENU), "a button with no size yet gets a full slot").toBe(24);
});
it("bag and menu bar: a micro menu Size set in Edit Mode leaves the buttons one slot and a gap apart", () => {
  const addon = strips("", { savedVariables: "VanguardDB.profiles.Default = { MenuStrip = { glyphs = false } }" });
  // The menu button's scale on screen (28/27 puts its 27-unit pitch on 28 pixels) and its slot's width in screen pixels.
  const look = () => addon.eval(`local b = CharacterMicroButton return { b:GetEffectiveScale() / UIParent:GetEffectiveScale(), ns.FrameState('vgSlot')[b].__width * b:GetEffectiveScale() / UIParent:GetEffectiveScale() }`).map(r3);
  addon.eval("CharacterMicroButton:SetParent(MicroMenu) MicroMenu:SetScale(0.85) MicroMenuContainer:Layout()");
  expect(look(), "the game's Size at 85%: the buttons are drawn at the row's scale again, the 24-pixel slot unchanged").toEqual([r3(MENU), 24]);
  addon.eval("MicroMenu:SetScale(0) MicroMenuContainer:Layout()");
  expect(addon.eval("return MicroMenuContainer:GetScale()"), "a scale the client can't use leaves the row's own").toBe(MENU);
  addon.eval("MicroMenu:SetScale(1) MicroMenuContainer:Layout()");
  expect(addon.eval("return MicroMenuContainer:GetScale()"), "at 100% nothing changes").toBe(MENU);
});
it("bag and menu bar: line icons are 20 screen pixels on their slot, accent under the mouse", () => {
  const addon = loggedIn(UI_ENV + TIDY_ENV + MICRO_ENV + STRIPS_ENV, { savedVariables: "VanguardDB.profiles.Default = { MenuStrip = { glyphs = true } }" });
  // The line icon's screen size and whether it is square and centered on the slot.
  const look = () => addon.eval(`local b = CharacterMicroButton local rel = b:GetEffectiveScale() / UIParent:GetEffectiveScale()
    return { ns.FrameState('vgGlyph')[b].__width * rel, ns.FrameState('vgGlyph')[b].__height == ns.FrameState('vgGlyph')[b].__width, ns.FrameState('vgGlyph')[b].__points.CENTER.rel == ns.FrameState('vgSlot')[b] }`);
  expect([r3(look()[0]), look()[1], look()[2]], "20 screen pixels, square, centered on the slot").toEqual([20, true, true]);
  addon.eval("CharacterMicroButton:SetScale(0.5) MicroMenuContainer:Layout()");
  expect(r3(look()[0]), "a smaller menu: the icon stays inside its smaller slot").toBe(r3(27 * MENU * 0.5 - 4 - 4));
  // The line icon's current color.
  const color = () => addon.eval("return ns.FrameState('vgGlyph')[CharacterMicroButton].__vertexColor");
  expect(isTok(addon, color(), "text"), "text at rest").toBe(true);
  addon.eval("CharacterMicroButton.__scripts.OnEnter(CharacterMicroButton)");
  expect(isTok(addon, color(), "accent"), "accent under the mouse").toBe(true);
  addon.eval("CharacterMicroButton:Disable()");
  expect(isTok(addon, color(), "disabled"), "the disabled tier while disabled, even under the mouse").toBe(true);
  addon.eval("CharacterMicroButton:Enable()");
  expect(isTok(addon, color(), "accent"), "enabled again under the mouse: accent").toBe(true);
  addon.eval("CharacterMicroButton.__scripts.OnLeave(CharacterMicroButton)");
  expect(isTok(addon, color(), "text"), "text once the mouse leaves").toBe(true);
  expect(r3(addon.eval("return MainMenuBarBackpackButton:GetWidth() * BagsBar:GetEffectiveScale() / UIParent:GetEffectiveScale()")), "bag buttons sit one slot and a gap apart (28 screen pixels with their padding)").toBe(r3(45 * BAGS));
});
// TEST-ONLY retail bag bar (Blizzard_MainMenuBarBagButtons, Mainline): a 48-unit backpack with its own
// free count and no icon (its art is a button texture), the fold arrow left of it, and 30-unit bags
// with no padding between them.
const RETAIL_BAGS_ENV = `
  BagsBar.bagPadding = nil
  BagsBar:SetSize(48 + 10 + 5 * 30, 47)
  local pack = CreateFrame("Button", "MainMenuBarBackpackButton", BagsBar) pack:SetSize(48, 48) pack:SetPoint("RIGHT", BagsBar, "RIGHT")
  pack.icon = pack:CreateTexture() pack.Count = pack:CreateFontString() function pack:GetBagID() return 0 end
  local fold = CreateFrame("Button", "BagBarExpandToggle", BagsBar) fold:SetSize(10, 16) fold:SetPoint("RIGHT", pack, "LEFT")
  local prev = fold
  for _, name in ipairs({ "CharacterBag0Slot", "CharacterBag1Slot", "CharacterBag2Slot", "CharacterBag3Slot", "CharacterReagentBag0Slot" }) do
    local b = CreateFrame("Button", name, BagsBar) b:SetSize(30, 30) b:SetPoint("RIGHT", prev, "LEFT") b.icon = b:CreateTexture() b.icon:SetTexture("TEST-ONLY-BAG")
    prev = b
  end
`;
// TEST-ONLY retail fold arrow art as BagBarExpandToggleMixin leaves it
// (Interface/AddOns/Blizzard_MainMenuBarBagButtons/Shared/MainMenuBarBagButtons.lua): the normal texture turned by UpdateOrientation.
const FOLD_ART_ENV = `
  __turn = 0
  local fold = BagBarExpandToggle
  fold:SetNormalTexture("TEST-ONLY-bag-arrow")
  function fold:UpdateOrientation() self:GetNormalTexture():SetRotation(__turn) end
`;
it("H66-h-5 bag bar on retail: the fold arrow is the theme's arrow, its game art faded, turned as the game turns it", () => {
  const addon = loggedIn(UI_ENV + TIDY_ENV + RETAIL_BAGS_ENV + FOLD_ART_ENV);
  // The arrow glyph's texture coordinates (left, right, top, bottom) and the game art's alpha.
  const arrow = () => addon.eval(`local a = ns.Theme.ArrowParts(BagBarExpandToggle) return { a.glyph.__texCoord, BagBarExpandToggle:GetNormalTexture():GetAlpha() }`);
  expect(arrow(), "pointing left at rest (the art's own way), the game's gold arrow invisible").toEqual([[1, 0, 0, 1], 0]);
  addon.eval("__turn = math.pi BagBarExpandToggle:UpdateOrientation()");
  expect(arrow()[0], "the game turned it half a turn: the arrow points right").toEqual([0, 1, 0, 1]);
  addon.eval("__turn = 3 * math.pi / 2 BagBarExpandToggle:UpdateOrientation()");
  expect(arrow()[0], "three quarters: up").toEqual([0, 1, 1, 0]);
  expect(addon.eval("return #ns.errors"), "nothing failed").toBe(0);
});
it("bag and menu bar on retail: every bag a bag's square, one slot pitch, the backpack's icon and one free count", () => {
  const addon = loggedIn(UI_ENV + TIDY_ENV + RETAIL_BAGS_ENV);
  const sizes = addon.eval(`local out = {} for _, n in ipairs({ "MainMenuBarBackpackButton", "CharacterBag0Slot", "CharacterReagentBag0Slot" }) do out[#out + 1] = _G[n]:GetWidth() .. "x" .. _G[n]:GetHeight() end return out`);
  expect(sizes, "the 48-unit backpack and the 30-unit bags are all a bag's 45").toEqual(["45x45", "45x45", "45x45"]);
  expect(r3(addon.eval("return MainMenuBarBackpackButton:GetWidth() * BagsBar:GetEffectiveScale() / UIParent:GetEffectiveScale()")), "with no padding the bar's scale puts them one slot and a gap apart").toBe(28);
  expect(barSize(addon)[0], "the row holds six slots and the fold arrow between the backpack and the bags").toBe(r3(barW(6) + 10 * 28 / 45));
  const pack = addon.eval("local b = MainMenuBarBackpackButton return { b.icon:GetTexture(), b.Count:GetAlpha(), ns.FrameState('vgFree')[b] ~= nil }");
  expect(pack, "the blank backpack gets the game's backpack icon, and its own count fades under Vanguard's").toEqual(["Interface\\Icons\\INV_Misc_Bag_08", 0, true]);
  expect(addon.eval("return CharacterBag0Slot.icon:GetTexture()"), "a bag keeps its own icon").toBe("TEST-ONLY-BAG");
});
// TEST-ONLY bags: the backpack (16 slots, 4 free), bag 1 empty (no bag in it), bag 2 full,
// bag 3 a soul bag (20 slots, 5 free, family 256); their buttons, with the game's bag IDs.
const BAGS_ENV = `
  __space = { [0] = { 16, 4, 0 }, [1] = { 0, 0 }, [2] = { 10, 0, 0 }, [3] = { 20, 5, 256 }, [4] = { 0, 0 } }
  C_Container.GetContainerNumSlots = function(bag) return (__space[bag] or { 0 })[1] end
  C_Container.GetContainerNumFreeSlots = function(bag) local s = __space[bag] or { 0, 0 } return s[2], s[3] end
  for i = 0, 2 do
    local b = CreateFrame("Button", "CharacterBag" .. i .. "Slot", BagsBar) b:SetSize(45, 45)
    b.icon = b:CreateTexture() b.bag = i + 1
    function b:GetBagID() return self.bag end
  end
`;
it("bag and menu bar: each bag's slot shows how full it is, the backpack how many slots are free", () => {
  const addon = loggedIn(UI_ENV + TIDY_ENV + MICRO_ENV + STRIPS_ENV + BAGS_ENV);
  // A bag button's fill (shown, width in screen pixels, color), its icon's alpha and greyness, and the backpack's count and its size on screen.
  const bag = (name) => addon.eval(`local b = ${name} local f = ns.FrameState('vgFill')[b]
    return { f:IsShown(), (f.__width or 0) * ${BAGS}, f.__vertexColor or false, ns.FrameState('vgIcon')[b].__alpha, ns.FrameState('vgIcon')[b].__desaturated == true }`).map((v, i) => (i === 1 ? r3(v) : v));
  const pack = bag("MainMenuBarBackpackButton");
  expect([pack[0], pack[1], isTok(addon, pack[2], "accent")], "the backpack, 12 of 16 slots used: a fill three quarters of the 18-pixel icon wide, in the accent").toEqual([true, 13.5, true]);
  const empty = bag("CharacterBag0Slot");
  expect([empty[0], empty[3], empty[4]], "no bag in the slot: no fill, the game's empty-slot art faint and grey").toEqual([false, 0.35, true]);
  const full = bag("CharacterBag1Slot");
  expect([full[0], full[1], isTok(addon, full[2], "bad"), full[3], full[4]], "a full bag: a full-width fill in red").toEqual([true, 18, true, 1, false]);
  expect(r3(bag("CharacterBag2Slot")[1]), "a soul bag fills by its own slots (15 of 20)").toBe(13.5);
  // The backpack's free count and its font size on screen.
  const count = () => addon.eval("local fs = ns.GetModule('MenuStrip').free local _, size = fs:GetFont() return { fs:GetText(), size * MainMenuBarBackpackButton:GetEffectiveScale() / UIParent:GetEffectiveScale() }");
  expect([count()[0], r3(count()[1])], "the backpack: 4 free (the soul bag's free slots hold only shards), at the theme's badge size on screen (9, the one role under 10)").toEqual(["4", addon.eval('return ns.Theme.RoleSize("badge")')]);
  addon.eval("__space[0][2] = 0 __space[1] = { 12, 12, 0 }");
  addon.fire("BAG_UPDATE_DELAYED");
  expect([bag("MainMenuBarBackpackButton")[1], bag("CharacterBag0Slot").slice(0, 1), bag("CharacterBag0Slot")[3], count()[0]], "the bags change: the backpack's fill is full, a new empty bag shows in color with no fill, 12 free").toEqual([18, [false], 1, "12"]);
  const bare = loggedIn(UI_ENV + TIDY_ENV + MICRO_ENV + STRIPS_ENV + "C_Container = nil");
  expect(bare.eval("return { ns.GetModule('MenuStrip').free:GetText(), ns.FrameState('vgFill')[MainMenuBarBackpackButton]:IsShown() }"), "a client that can't count bag slots shows no count and no fill").toEqual(["", false]);
});

it("bags nearly full: the backpack's count and the strip's free count turn amber at 4 or fewer and red at none, and a bag's tooltip says how many of its slots are free", () => {
  const addon = loggedIn(UI_ENV + TIDY_ENV + MICRO_ENV + STRIPS_ENV + BAGS_ENV);
  // The backpack count's and the strip's free count's tokens, after the bags change (Lua).
  const tones = (lua) => { addon.eval(lua); addon.fire("BAG_UPDATE_DELAYED"); const color = addon.eval("return ns.GetModule('MenuStrip').free.__textColor"); return ["text", "warn", "bad"].filter((t) => isTok(addon, color, t) && isTok(addon, block(addon, "bags").color, t)); };
  expect([tones("__space[0][2] = 5"), tones("__space[0][2] = 4"), tones("__space[0][2] = 0")], "5 free plain, 4 amber, none red (the soul bag's free slots don't count)").toEqual([["text"], ["warn"], ["bad"]]);
  // The lines Vanguard adds to the item tooltip shown over the button named, joined.
  const tip = (name) => addon.eval(`GameTooltip:SetOwner(${name}, "ANCHOR_NONE") GameTooltip.__itemLink = "|Hitem:5765|h[TEST-ONLY Bag]|h" ns.GetModule("Tooltips").OnItem(GameTooltip)
    local out = {} for i, l in ipairs(GameTooltip.__lines) do out[i] = l.text end return table.concat(out, "; ")`);
  expect([tip("CharacterBag1Slot"), tip("CharacterBag2Slot"), tip("CharacterBag0Slot"), tip("MainMenuBarBackpackButton"), tip("UIParent")], "a bag, a soul bag: their own free slots; an empty slot, the backpack and anything else: no line")
    .toEqual(["0 of 10 free", "5 of 20 free", "", "", ""]);
});
it("the minimap's zone name is the zone role: a bold 13 in Fira Sans that the faction look's display font does not reach", () => {
  const addon = loggedIn(UI_ENV + 'UnitFactionGroup = function() return "Alliance" end GetLocale = function() return "enUS" end');
  addon.eval('ns.Theme.Settings().faction = "auto" ns.Theme.Refresh() __heading = ns.Theme.Text(UIParent:CreateFontString(), "heading")');
  // A font string's file name and size.
  const font = (ref) => {
    const f = addon.frame(ref).font;
    return [f.path.match(/[^\\]+$/)[0], f.size];
  };
  expect(font("__heading"), "the faction look is on: a heading takes Cinzel").toEqual(["Cinzel-SemiBold.ttf", 13]);
  expect(font("ns.GetModule('Minimap').zone"), "the zone name keeps Fira Sans SemiBold at the zone role's 13").toEqual(["FiraSansCondensed-SemiBold.ttf", addon.eval("return ns.Theme.RoleSize('zone')")]);
  expect(isTok(addon, addon.eval("return ns.GetModule('Minimap').zone.__textColor"), "zoneContested"), "and the PvP colour is still its colour").toBe(true);
});

it("H17-10-R1: the backpack's free count and the calendar's invite count sit on a black backing in every look, so a red 0 stays readable", () => {
  const addon = loggedIn(UI_ENV + TIDY_ENV + MICRO_ENV + STRIPS_ENV + BAGS_ENV + "C_Calendar = { GetNumPendingInvites = function() return 1 end }");
  addon.eval('ns.Theme.Settings().variant = "classic" ns.Theme.Refresh()');
  const backs = addon.eval("return { ns.GetModule('MenuStrip').freeBack.__vertexColor, ns.GetModule('InfoStrip').invitesBack.__vertexColor }");
  expect(backs.map((c) => [c[0], c[1], c[2]]), "Classic's bronze edge does not tint either backing").toEqual([[0, 0, 0], [0, 0, 0]]);
});
it("the info strip's clock is a reload switch: the game's clock stays put away and the strip's clock stays until the reload", () => {
  const addon = loggedIn(STRIP_ENV + UNITS_ENV + CLICK_LUA);
  addon.slash("");
  addon.eval('ns.Options.Show("map")');
  const away = "return ns.GetModule('InfoStrip').fonts.clock:IsShown()";
  expect(addon.eval(away), "the strip's clock shows at login").toBe(true);
  addon.eval('__click("Clock")');
  expect(addon.eval("return ns.Settings('InfoStrip').clock"), "the setting is off").toBe(false);
  addon.eval("__wfgStub.advance(1.1)");
  expect(addon.eval(away), "nothing changes until the reload, so no clock goes missing").toBe(true);
  expect(addon.eval("return Vanguard_Options.reload:IsShown()"), "the reload button lights").toBe(true);
  expect(addon.eval("local keys = ns.GetModule('Situations').LIVE.InfoStrip.keys for _, k in ipairs(keys) do if k == 'clock' then return true end end return false"), "a Situations override can't hold it").toBe(false);
});

// H49-R2: the menu strip's divider and the minimap's band rules are one screen pixel tall after a UI scale change.
it("H49-R2 the menu strip divider and the minimap rules stay one pixel tall after a UI scale change", () => {
  const addon = strips();
  addon.eval("UIParent:SetScale(0.8) ns.Theme.Rescale()");
  addon.advance(1);
  const r = addon.eval(`local MM = ns.GetModule("Minimap") local T = ns.Theme
    return { ns.GetModule("MenuStrip").divider:GetHeight() - T.Pixel(Vanguard_MenuStrip), MM.rules[1]:GetHeight() - T.Pixel(MM.overlay) }`);
  expect(r[0]).toBeCloseTo(0, 5);
  expect(r[1]).toBeCloseTo(0, 5);
});
// H66-h-16: the minimap stands a screen pixel in from its holder's edges, not a unit, and follows a scale change.
it("H66-h-16 the minimap sits a whole screen pixel inside its holder, at the new scale too", () => {
  const addon = loggedIn(UI_ENV + TIDY_ENV);
  // How far the map stands over the holder's bottom, and how much wider the holder is than the map, in screen pixels.
  const inset = () => addon.eval(`local px = ns.Theme.Pixel(Vanguard_Minimap)
    return { (Minimap:GetBottom() - Vanguard_Minimap:GetBottom()) / px, (Vanguard_Minimap:GetWidth() - Minimap:GetWidth()) / px }`);
  const first = inset();
  expect(first.map((n) => Math.round(n * 100) / 100), "one pixel from the bottom, one on each side").toEqual([1, 2]);
  addon.eval("UIParent:SetScale(0.6)");
  addon.fire("UI_SCALE_CHANGED");
  addon.advance(0.1);
  expect(inset().map((n) => Math.round(n * 100) / 100), "still one pixel at another scale").toEqual([1, 2]);
});

it("H75-z-1 the info strip refits only when a block's width changes, not for every new figure", () => {
  const addon = loggedIn(STRIP_ENV);
  addon.advance(1.1, 0.1);
  // TEST-ONLY counters on the strip's own frame and font strings: re-anchors and re-sizes.
  addon.eval(`local IS = ns.GetModule("InfoStrip") __anchors, __sizes = 0, 0
    for _, fs in pairs(IS.fonts) do local clear = fs.ClearAllPoints fs.ClearAllPoints = function(self) __anchors = __anchors + 1 return clear(self) end end
    local size = IS.frame.SetSize IS.frame.SetSize = function(self, ...) __sizes = __sizes + 1 return size(self, ...) end`);
  // The frame rate and latency block's text.
  const system = () => addon.eval("return ns.GetModule('InfoStrip').fonts.system:GetText()");
  const before = system();
  for (let i = 0; i < 9; i++) {
    addon.eval(`__fps = ${40 + i}`);
    addon.advance(1, 0.1);
  }
  expect(system(), "the figure moved").not.toBe(before);
  expect(addon.eval("return { __anchors, __sizes }"), "a figure of the same width moves nothing").toEqual([0, 0]);
  addon.eval("__fps = 100");
  addon.advance(4, 0.1);
  expect([system(), addon.eval("return __sizes")], "a wider figure refits the strip").toEqual(["100 fps · 64 ms", 1]);
});
