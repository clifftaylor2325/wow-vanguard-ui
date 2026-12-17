// situations: Vanguard's real Lua in the TEST-ONLY headless client (scripts/lib/lua-harness.mjs).
// Modules/Situations.lua: a different layout and settings for solo, party, raid,
// PvP, instance and resting, recorded with the frames' and settings' own
// controls and applied out of combat as you move between situations.

import fs from "node:fs";
import { expect, it } from "vitest";
import { CLICK_LUA, chatHas, isTok, loggedIn, setCombat } from "./helpers.mjs";

// TEST-ONLY instance and resting state, set by the cases.
const SIT_ENV = `
  __inside, __kind, __resting = false, "none", false
  IsInInstance = function() return __inside, __kind end
  IsResting = function() return __resting end
`;

// TEST-ONLY saved profile: Default's raid override moves and shrinks the info
// strip, turns its DPS block on, and holds two keys no override may set.
const RAID_OVERRIDE = `{ positions = { infostrip = { point = "TOP", relPoint = "TOP", x = 0, y = -60, scale = 0.8 } },
  settings = { InfoStrip = { dps = true }, Nameplates = { width = 300, castBar = false } } }`;

// Saved variables whose profile `name` (Default unless given) has the raid override; more Lua after it.
const saved = (more = "", name = "Default") =>
  `VanguardDB = { version = 2, setupDone = true, profiles = { ${name} = { Situations = { overrides = { raid = ${RAID_OVERRIDE} } } } } }\n${more}`;

// A logged-in addon with SIT_ENV, the click helper and saved variables; the first apply has run.
function situated(savedVariables = "", extra = "") {
  const addon = loggedIn(SIT_ENV + CLICK_LUA + extra, { savedVariables });
  addon.advance(0.5);
  return addon;
}

// Joins (or leaves) a raid: GROUP_ROSTER_UPDATE, then the next frames.
function raid(addon, on = true) {
  if (on) addon.world.setUnit("raid1", { name: "TEST-ONLY Ally" });
  else addon.world.removeUnit("raid1");
  addon.advance(0.5);
}

// The info strip mover's [point, relPoint, x, y], its y "home" when it is the strip's default height (on the map's foot).
const spot = (addon) => addon.eval(`local p, r, x, y = ns.MoverPoint('infostrip')
  return { p, r, x, y == ns.GetModule('InfoStrip').HomeY() and "home" or y }`);
// The info strip's saved entry in the active profile's positions (null when it has none).
const savedSpot = (addon) => addon.eval("return ns.Settings('positions').infostrip");
// The info strip's own DPS setting, as the module reads it.
const dps = (addon) => addon.eval("return ns.GetModule('InfoStrip').settings.dps");
// The raid override's only setting, as [module, key, value] (nil when it has another).
const ONLY_SETTING = `local settings, out = ns.Settings('Situations').overrides.raid.settings, nil
  for module, values in pairs(settings) do for key, v in pairs(values) do if out then return nil end out = { module, key, v } end end
  return out`;
// The default spot of the info strip.
const HOME = ["TOPRIGHT", "TOPRIGHT", -12, "home"];

it("situations: joining a raid applies its override; leaving puts the base back without saving the override", () => {
  const addon = situated(saved());
  expect(spot(addon), "solo: the info strip at its default spot").toEqual(HOME);
  raid(addon);
  expect(spot(addon), "in a raid: the raid's spot").toEqual(["TOP", "TOP", 0, -60]);
  expect(addon.eval("return Vanguard_InfoStrip:GetScale()"), "and its scale").toBe(0.8);
  expect(dps(addon), "the DPS block switched on").toBe(true);
  expect(addon.eval("return ns.GetModule('InfoStrip').fonts.dps ~= nil"), "the strip repainted its blocks").toBe(true);
  expect(addon.eval("return { ns.GetModule('Nameplates').settings.width, ns.GetModule('Nameplates').settings.castBar }"), "keys outside the allowlist are not applied").toEqual([130, true]);
  raid(addon, false);
  expect(spot(addon), "out of the raid: back at the default spot").toEqual(HOME);
  expect(addon.eval("return Vanguard_InfoStrip:GetScale()"), "at its own scale").toBe(1);
  expect([savedSpot(addon), dps(addon)], "the profile holds its own values, not the override's").toEqual([null, false]);
  expect(addon.eval("return ns.Settings('Situations').overrides.raid.positions.infostrip.point"), "the override is kept for next time").toBe("TOP");
});

it("situations: the profile on disk never holds an override (logout puts the base back first)", () => {
  const addon = situated(saved());
  raid(addon);
  expect(savedSpot(addon), "while the override is on, the mover's setter holds its spot").toMatchObject({ point: "TOP", scale: 0.8 });
  addon.fire("PLAYER_LOGOUT");
  const profile = addon.eval("return VanguardDB.profiles.Default");
  expect([profile.positions.infostrip ?? null, profile.InfoStrip.dps], "at logout the profile gets its own values back").toEqual([null, false]);
  expect(profile.Situations.overrides.raid.settings.InfoStrip.dps, "with the override still saved as an override").toBe(true);
});

it("situations: an export made while an override is on carries the profile's own values", () => {
  const addon = situated(saved());
  raid(addon);
  // The export of scope, decoded: [its info strip spot's point or false, the DPS setting, the override's DPS].
  const exported = (scope) => addon.eval(`local _, data = ns.Serialize.Decode(ns.ExportProfile(${scope}))
    local positions, strip = data.positions or data, data.InfoStrip or {}
    return { positions.infostrip and positions.infostrip.point or false, strip.dps == true, data.Situations and data.Situations.overrides.raid.settings.InfoStrip.dps or false }`);
  expect(exported("nil"), "the whole profile: its own spot and setting, the override kept as an override").toEqual([false, false, true]);
  expect(exported("'positions'")[0], "one module's settings too").toBe(false);
  expect([spot(addon), savedSpot(addon).point, dps(addon)], "the override is still on afterwards").toEqual([["TOP", "TOP", 0, -60], "TOP", true]);
  expect(addon.eval("return select('#', ns.ExportProfile('nosuch'))"), "a refusal still says why").toBe(2);
  addon.eval("ns.OwnValues = nil");
  expect(exported("'positions'")[0], "without Situations the tables are exported as they are").toBe("TOP");
});

it("situations: forking or copying the profile while an override is on gives the other profile its own values", () => {
  const addon = situated(saved());
  raid(addon);
  // A profile's info strip spot (or false) and DPS setting.
  const own = (name) => addon.eval(`local p = VanguardDB.profiles[${JSON.stringify(name)}] return { p.positions ~= nil and p.positions.infostrip ~= nil, p.InfoStrip ~= nil and p.InfoStrip.dps == true }`);
  addon.eval('VanguardDB.profiles["TEST-ONLY Next"] = {} ns.UseProfile("TEST-ONLY Next") ns.CopyProfile("Default")');
  expect(own("TEST-ONLY Next"), "a copy of the profile in use holds its own values, not the raid's").toEqual([false, false]);
  addon.eval('ns.UseProfile("Default") ns.ForkProfile("TEST-ONLY Alt")');
  expect(own("Default"), "after a fork the shared profile keeps its own values").toEqual([false, false]);
  expect([spot(addon), dps(addon)], "and the override is still on, now in this character's profile").toEqual([["TOP", "TOP", 0, -60], true]);
  addon.fire("PLAYER_LOGOUT");
  expect(own("TEST-ONLY Alt"), "which gets its own values back at logout").toEqual([false, false]);
  addon.eval('ns.OwnValues = nil VanguardDB.profiles["TEST-ONLY Next"] = {} ns.UseProfile("TEST-ONLY Next") ns.CopyProfile("Default")');
  expect(addon.eval('return VanguardDB.profiles["TEST-ONLY Next"].Situations ~= nil'), "without Situations a copy is the profile as it is").toBe(true);
});

it("situations: which situation holds, the first of pvp, instance, raid, party, resting, solo", () => {
  const addon = situated();
  // SI.Where() after setting the instance type and resting.
  const where = (inside, kind, resting) => addon.eval(`__inside, __kind, __resting = ${inside}, "${kind}", ${resting} return ns.GetModule("Situations").Where()`);
  expect(where(false, "none", false), "nothing: solo").toBe("solo");
  expect(where(false, "none", true), "in a city: resting").toBe("resting");
  addon.world.setUnit("party1", { name: "TEST-ONLY Friend" });
  expect(where(false, "none", true), "a party beats resting").toBe("party");
  addon.world.setUnit("raid1", { name: "TEST-ONLY Ally" });
  expect(where(false, "none", true), "a raid beats a party and resting").toBe("raid");
  expect(where(true, "party", true), "a dungeon: instance").toBe("instance");
  expect(where(true, "raid", true), "a raid instance: instance").toBe("instance");
  expect(where(true, "pvp", true), "a battleground beats the raid group and resting").toBe("pvp");
  expect(where(true, "arena", false), "an arena: pvp").toBe("pvp");
  expect(where(true, "scenario", false), "another instance type counts as the group you're in").toBe("raid");
  expect(addon.eval("IsInInstance, IsResting, IsInRaid, IsInGroup = nil, nil, nil, nil return ns.GetModule('Situations').Where()"), "a client that can't say: solo").toBe("solo");
});

it("situations: /vg help and the Modules page name the Mythic+ and delve situations Retail offers", () => {
  const addon = situated();
  addon.slash("help");
  expect(chatHas(addon, /Situations: record a layout and settings for solo, party, raid, pvp, instance or resting \(on Retail also mythicplus or delve\)/), "the help line").toBe(true);
  expect(addon.eval("return ns.Options.MODULE_INFO.Situations[2]"), "the Modules page").toMatch(/\(on Retail also Mythic\+ and delves\), applied out of combat\.$/);
});

it("situations: recording keeps only what the player changed, with the frames' and settings' own controls", () => {
  const addon = situated();
  addon.slash("situation record raid");
  expect(chatHas(addon, /Recording for Raid/), "recording starts").toBe(true);
  addon.slash("unlock");
  addon.eval(`function __handle(k) for _, w in ipairs(__wfgStub.frames) do if w.mover and w.mover.key == k then return w end end end`);
  expect(addon.eval("return __handle('infostrip').label:GetText()"), "the handles say what's being recorded").toBe("Info strip · recording Raid");
  expect(addon.eval("return __handle('vehicleexit').label:GetText()"), "a small handle keeps just its name, the banner names the situation").toBe("Vehicle exit");
  addon.eval("local h = __handle('infostrip') h.__left, h.__bottom = 700, 600 h:GetScript('OnDragStop')(h)");
  addon.eval("ns.SetMoverAlpha('infostrip', 0.66)");
  const dropped = savedSpot(addon);
  addon.slash("");
  addon.eval('__click("Map") __click("Your DPS in the last fight")');
  addon.eval('__click("Nameplates") __click("Cast bar")');
  expect(dps(addon), "the strip's own option switched the block on").toBe(true);
  addon.slash("situation stop");
  expect(addon.eval("return ns.Settings('Situations').overrides.raid.positions"), "the override: the dragged spot exactly as the drop saved it").toEqual({ infostrip: dropped });
  expect(addon.eval(ONLY_SETTING), "and the one allowlisted setting").toEqual(["InfoStrip", "dps", true]);
  expect(dropped.alpha, "with the opacity set while recording").toBe(0.66);
  expect(chatHas(addon, /Raid: 2 overrides \(1 frame, info strip\) saved\.$/), "stopping says what was kept").toBe(true);
  expect([spot(addon), savedSpot(addon), dps(addon)], "solo again: the base is back, and the profile holds it").toEqual([HOME, null, false]);
  expect(addon.eval("return ns.GetModule('Nameplates').settings.castBar"), "a setting outside the allowlist stays the player's own change").toBe(false);
  expect(addon.eval("return __handle('infostrip').label:GetText()"), "the handles' labels lose the suffix").toBe("Info strip");
  raid(addon);
  expect([spot(addon)[0], dps(addon), addon.eval("return Vanguard_InfoStrip:GetAlpha()")], "joining a raid applies the recording").toEqual([dropped.point, true, 0.66]);
});

it("situations: recording over an override starts from it; nothing changed clears it; refusals", () => {
  const addon = situated(saved());
  raid(addon);
  addon.slash("situation record raid");
  expect(spot(addon), "recording the active situation shows its override").toEqual(["TOP", "TOP", 0, -60]);
  addon.eval("ns.ResetMovers('infostrip')");
  addon.slash("situation record solo");
  expect(addon.eval("return ns.Settings('Situations').overrides.raid.positions"), "a frame put back at its base spot is no longer overridden").toBe(null);
  expect(addon.eval(ONLY_SETTING), "the setting it showed is kept").toEqual(["InfoStrip", "dps", true]);
  expect(addon.eval("return ns.GetModule('Situations').recording"), "recording another situation stops the first").toBe("solo");
  addon.slash("situation stop");
  expect(addon.eval("return ns.Settings('Situations').overrides.solo"), "a recording with no change keeps no override").toBe(null);
  expect(chatHas(addon, /Solo: no overrides saved\.$/), "and says so").toBe(true);
  addon.slash("situation stop");
  expect(chatHas(addon, /Not recording\.$/), "stop without a recording").toBe(true);
  addon.slash("situation record moon");
  expect(chatHas(addon, /Situations: solo, party, raid, pvp, instance or resting\.$/), "an unknown situation").toBe(true);
  setCombat(addon, true);
  addon.slash("situation record raid");
  expect([chatHas(addon, /Recording can't start in a fight\. Try again after it\.$/), addon.eval("return ns.GetModule('Situations').recording")], "refused in combat").toEqual([true, null]);
});

it("situations: in combat the apply waits for combat to end", () => {
  const addon = situated(saved());
  setCombat(addon, true);
  raid(addon);
  expect(spot(addon), "joined mid-fight: nothing moves yet").toEqual(HOME);
  setCombat(addon, false);
  expect(spot(addon), "after the fight the override applies").toEqual(["TOP", "TOP", 0, -60]);
});

it("situations: a profile change puts the base back into its tables, forgets it and applies the new profile's override", () => {
  const other = `VanguardDB.profiles.Other = { Situations = { overrides = { raid = { positions = { infostrip = { point = "CENTER", relPoint = "CENTER", x = 10, y = 20 } }, settings = { MenuStrip = { menu = "hidden" } } } } } }`;
  const addon = situated(saved(other));
  raid(addon);
  addon.eval("__oldPositions, __oldStrip = ns.Settings('positions'), ns.Settings('InfoStrip')");
  addon.eval("ns.CopyProfile('Other')");
  addon.advance(0.5);
  expect(addon.eval("return { __oldPositions.infostrip == nil, __oldStrip.dps }"), "the old tables got their own values back").toEqual([true, false]);
  expect(spot(addon), "the new profile's raid override applies").toEqual(["CENTER", "CENTER", 10, 20]);
  expect(addon.eval("return ns.Settings('MenuStrip').menu"), "with its settings").toBe("hidden");
  raid(addon, false);
  expect([spot(addon), savedSpot(addon)], "leaving restores the new profile's base").toEqual([HOME, null]);
  expect(addon.eval("return ns.Settings('MenuStrip').menu"), "its menu setting too").toBe("always");
});

it("situations: the same tables told of a change get their base back and the override again", () => {
  const addon = situated(saved());
  raid(addon);
  addon.slash("situation record party");
  addon.eval("ns.SetMoverPoint('infostrip', 'LEFT', 'LEFT', 5, 5) ns.ProfileChanged()");
  addon.advance(0.5);
  expect(addon.eval("return ns.GetModule('Situations').recording"), "a recording stops unsaved").toBe(null);
  expect(addon.eval("return ns.Settings('Situations').overrides.party"), "nothing saved for it").toBe(null);
  expect([spot(addon), dps(addon)], "the raid's override is on again").toEqual([["TOP", "TOP", 0, -60], true]);
  raid(addon, false);
  expect([spot(addon), dps(addon)], "and comes off when you leave").toEqual([HOME, false]);
});

it("situations: the staged profile switch applies the other profile's override at the next login", () => {
  const addon = situated(saved(`VanguardDB.profiles.Other = {}`));
  raid(addon);
  addon.slash("profile Other");
  expect(spot(addon), "a staged switch changes nothing until the reload").toEqual(["TOP", "TOP", 0, -60]);
  addon.fire("PLAYER_LOGOUT");
  expect(addon.eval("return { VanguardDB.profiles.Default.positions.infostrip == nil, VanguardCharDB.pendingProfile }"), "Default is saved with its own spot; Other waits").toEqual([true, "Other"]);
  const next = situated(saved(`VanguardCharDB = { profile = "Default", pendingProfile = "Other" }`, "Other"), "__wfgWorld.units.raid1 = { name = 'TEST-ONLY Ally' }");
  expect([next.eval("return ns.ProfileName()"), spot(next)], "the next login: Other, in a raid, with its override").toEqual(["Other", ["TOP", "TOP", 0, -60]]);
});

it("situations: a frame reset to its default while recording is overridden back to the default", () => {
  const addon = situated(`VanguardDB = { version = 2, setupDone = true, profiles = { Default = { positions = { infostrip = { point = "LEFT", relPoint = "LEFT", x = 20, y = 0 } } } } }`);
  addon.slash("situation record raid");
  addon.slash("reset infostrip");
  addon.slash("situation stop");
  expect(addon.eval("return next(ns.Settings('Situations').overrides.raid.positions.infostrip) == nil"), "the override says: at the default").toBe(true);
  expect(spot(addon), "solo: the player's own spot").toEqual(["LEFT", "LEFT", 20, 0]);
  raid(addon);
  expect(spot(addon), "in a raid: the default").toEqual(HOME);
  raid(addon, false);
  expect([spot(addon), savedSpot(addon)], "and the player's spot comes back, saved as it was").toEqual([["LEFT", "LEFT", 20, 0], { point: "LEFT", relPoint: "LEFT", x: 20, y: 0 }]);
});

it("situations: a frame's links (anchored to another frame, matched sizes, its own size) are recorded and applied", () => {
  const addon = situated();
  // The XP bar's link and width, and the reputation bar's height: [anchored to, side, x, y, matched width, xp width, rep height].
  const links = () => addon.eval(`local to, side, x, y = ns.MoverAnchor("xpbar")
    return { to or "none", side or "none", x or 0, y or 0, ns.MoverMatch("xpbar", "width") or "none", Vanguard_xpbar:GetWidth(), Vanguard_repbar:GetHeight() }`);
  const own = links();
  addon.slash("situation record raid");
  addon.eval("ns.SetMoverAnchor('xpbar', 'infostrip', 'BOTTOM', 0, -6) ns.SetMoverMatch('xpbar', 'width', 'infostrip') ns.SetMoverSize('repbar', 'height', 12)");
  const recorded = addon.eval("local p = ns.Settings('positions') return { xpbar = p.xpbar, repbar = p.repbar }");
  const linked = links();
  expect(linked.slice(0, 5), "while recording: the XP bar under the info strip, as wide as it").toEqual(["infostrip", "BOTTOM", 0, -6, "infostrip"]);
  addon.slash("situation stop");
  expect(addon.eval("return ns.Settings('Situations').overrides.raid.positions"), "the override holds each frame's links with its spot").toEqual(recorded);
  expect(links(), "solo: the bars as they were").toEqual(own);
  raid(addon);
  expect(links(), "in a raid: anchored, matched and sized again").toEqual(linked);
  raid(addon, false);
  expect([links(), addon.eval("return ns.Settings('positions').xpbar == nil")], "out of it: the player's own layout, with nothing linked in the profile").toEqual([own, true]);
});

it("situations: a recording in progress at logout is saved, and the profile keeps its base", () => {
  const addon = situated();
  addon.slash("situation record raid");
  addon.eval("ns.SetMoverScale('infostrip', 1.25)");
  addon.fire("PLAYER_LOGOUT");
  expect(addon.eval("return { next(VanguardDB.profiles.Default.positions.infostrip or {}) == nil, ns.Settings('Situations').overrides.raid.positions.infostrip.scale }"), "the scale is the override's, not the profile's").toEqual([true, 1.25]);
});

it("situations: switched off, clearing, unknown frames and modules that aren't running", () => {
  const extra = `VanguardDB.profiles.Default.modules = { DataBars = false }
    VanguardDB.profiles.Default.Situations.overrides.party = { positions = { nosuch = { point = "TOP" } }, settings = { DataBars = { visibility = "hidden" }, Chat = { background = false } } }`;
  const addon = situated(saved(extra));
  addon.world.setUnit("party1", { name: "TEST-ONLY Friend" });
  addon.advance(0.5);
  expect(addon.eval("return { ns.GetModule('Situations').applied, ns.Settings('DataBars').visibility == nil, ns.Settings('Chat').background }"), "a frame not on screen and a module not running are skipped").toEqual(["party", true, true]);
  addon.slash("situation clear");
  expect([addon.eval("return ns.Settings('Situations').overrides.party"), chatHas(addon, /Cleared the overrides for Party\.$/)], "/vg situation clear: the active one").toEqual([null, true]);
  addon.slash("situation clear moon");
  expect(chatHas(addon, /Situations: solo, party/), "an unknown one").toBe(true);
  addon.world.removeUnit("party1");
  addon.eval("ns.Settings('Situations').enabled = false");
  raid(addon);
  expect(spot(addon), "switched off: no override").toEqual(HOME);
});

it("situations: /vg situation list prints where you are and every override", () => {
  const addon = situated(saved());
  addon.slash("situation list");
  expect(chatHas(addon, /Now: Solo · no overrides$/), "where you are").toBe(true);
  expect(chatHas(addon, /Raid: 2 overrides \(1 frame, info strip\)$/), "the raid's override, counting only what it may set").toBe(true);
  addon.slash("situation");
  addon.slash("situation dance");
  expect(chatHas(addon, /Usage: \/vg situation/), "anything else: usage").toBe(true);
  addon.slash("help");
  expect(chatHas(addon, /situation \[record/), "the help lists it").toBe(true);
});

it("situations: the options page records, stops, clears and switches overrides off", () => {
  const addon = situated(saved());
  raid(addon);
  addon.slash("");
  addon.eval('__click("Situations")');
  expect(addon.texts("Now: Raid · 2 overrides (1 frame, info strip)").length, "the page says where you are and what applies").toBe(1);
  // Stop recording and save: whether it can be clicked, and whether its label is in the disabled tier.
  const stopButton = () => {
    const b = addon.frames('w.text ~= nil and w.text.__text == "Stop recording and save"').at(-1); // the page is built again: the newest
    return [b.enabled, isTok(addon, addon.eval(`return __wfgStub.frames[${b.id}].text.__textColor`), "disabled")];
  };
  expect(stopButton(), "Record for is Off: Stop recording and save is greyed out").toEqual([false, true]);
  addon.eval('__click("Record for")');
  expect(addon.eval("return ns.GetModule('Situations').recording"), "Record for: the next choice, Solo").toBe("solo");
  expect(addon.find("^Recording for Solo") !== null, "the status line says so").toBe(true);
  expect(stopButton(), "recording: it can be clicked").toEqual([true, false]);
  addon.eval('__click("Record for")');
  addon.eval("ns.SetMoverPoint('infostrip', 'BOTTOM', 'BOTTOM', 0, 300)");
  addon.eval('__click("Stop recording and save")');
  expect(addon.eval("return ns.Settings('Situations').overrides.party.positions.infostrip.point"), "the party's override is saved").toBe("BOTTOM");
  expect(stopButton(), "stopped: greyed out again").toEqual([false, true]);
  addon.eval('__click("Clear Raid")');
  expect([addon.eval("return ns.Settings('Situations').overrides.raid"), spot(addon)], "the raid's override is gone and so is its spot").toEqual([null, HOME]);
  addon.eval('__click("Apply situation overrides")');
  addon.advance(0.5);
  expect([addon.eval("return ns.Settings('Situations').enabled"), addon.texts("Now: Raid · no overrides").length], "switched off from the page").toEqual([false, 1]);
  for (let i = 0; i < 6; i++) addon.eval('__click("Record for")');
  expect(addon.eval("return ns.GetModule('Situations').recording"), "the choices run to Resting").toBe("resting");
  addon.eval('__click("Record for")');
  expect(addon.eval("return ns.GetModule('Situations').recording"), "then Off, which stops recording").toBe(null);
});

// TEST-ONLY: __row(text) is the options row whose caption starts with text, on the open page (its tab shown);
// __point(text) keeps it in __hovered.
const ROW_LUA = `
  function __row(text)
    for _, w in ipairs(__wfgStub.frames) do
      local fs = w.label
      if type(fs) == "table" and type(fs.__text) == "string" and fs.__text:sub(1, #text) == text and w.__scripts.OnClick and ns.Options.RevealRow(w) then return w end
    end
  end
  function __point(text) __hovered = __row(text) end
`;
// The banner's text while recording for Raid.
const RAID_BANNER = "Editing as: Raid · changes apply only in Raid";
// What a setting an override can't hold says while recording for Raid.
const NOT_RECORDED = "Not recorded for Raid: this setting changes your base profile.";
// The banner strips: the one over the options window and the one on the screen.
const OPTIONS_STRIP = "ns.GetModule('Situations').Banner.options";
const SCREEN_STRIP = "ns.GetModule('Situations').Banner.screen";
// Whether a banner strip is on screen (false while it hasn't been made).
const stripShown = (addon, ref) => addon.eval(`local f = ${ref} return f ~= nil and f:IsVisible()`);

it("situations: while recording, a banner over the options window and the unlocked screen says what you're editing", () => {
  const addon = situated();
  addon.slash("situation record raid");
  addon.slash("");
  expect(addon.texts(RAID_BANNER).length, "recording, with the options open: the banner over the window").toBe(1);
  const window = addon.frame("Vanguard_Options").rect;
  const options = addon.frame(OPTIONS_STRIP).rect;
  expect([options.bottom >= window.top, options.left, options.right], "along the window's top edge, as wide as it").toEqual([true, window.left, window.right]);
  expect(addon.eval(`return ${OPTIONS_STRIP}.button.text:GetText()`), "its button stops and saves").toBe("Stop and save");
  addon.slash("unlock");
  const screen = addon.frame(SCREEN_STRIP).rect;
  expect([addon.texts(RAID_BANNER).length, (screen.left + screen.right) / 2, screen.top], "unlocked: a second banner at the top center of the screen").toEqual([2, 960, 1072]);
  expect(screen.width > RAID_BANNER.length * 6, "wide enough for its text and button").toBe(true);
  addon.eval("ns.SetMoverPoint('infostrip', 'BOTTOM', 'BOTTOM', 0, 300)");
  addon.click(SCREEN_STRIP + ".button");
  expect(addon.eval("return ns.GetModule('Situations').recording"), "the button ends the edit").toBe(null);
  expect(chatHas(addon, /Raid: 1 override \(1 frame\) saved\.$/), "the recording is saved, and the chat says what was kept").toBe(true);
  expect([spot(addon), addon.texts(RAID_BANNER).length], "back on the base profile; both banners gone").toEqual([HOME, 0]);
  expect(addon.eval("return ns.Unlocked()"), "the frames stay unlocked").toBe(true);
  addon.slash("situation record party");
  expect(addon.texts("Editing as: Party · changes apply only in Party").length, "another recording: both banners name it").toBe(2);
  addon.click(OPTIONS_STRIP + ".button");
  expect([addon.eval("return ns.GetModule('Situations').recording"), stripShown(addon, SCREEN_STRIP)], "the window's button ends it too").toEqual([null, false]);
});

it("situations: the Stop and save button widens to its German label on both strips, so the label is not cut", () => {
  const addon = situated();
  const line = fs.readFileSync(new URL("../../Locales/deDE.lua", import.meta.url), "utf8").split("\n").find((l) => l.startsWith('L["Stop and save"] = '));
  addon.eval(`ns.L["Stop and save"] = ${line.slice(line.indexOf("] = ") + 4)}`);
  addon.slash("situation record raid");
  addon.slash("");
  addon.slash("unlock");
  for (const strip of [OPTIONS_STRIP, SCREEN_STRIP]) {
    const button = addon.eval(`local b = ${strip}.button return { b.text:GetText(), b:GetWidth(), ns.Theme.FullWidth(b.text), b.text:GetTextScale() }`);
    expect(button[0], "the German label").toBe("Beenden und speichern");
    expect([button[1] >= button[2] + 16, button[3]], "the button holds the whole label with air each side, at full size").toEqual([true, 1]);
  }
  const screen = addon.eval(`local f = ${SCREEN_STRIP} return { f:GetWidth(), f.text:GetStringWidth() + f.button:GetWidth() + 24 }`);
  expect(screen[0], "and the screen strip grows with the button").toBe(screen[1]);
});

it("situations: the banner clears when the frames lock (by hand or for combat), on a profile change and at logout", () => {
  const addon = situated();
  addon.slash("situation record raid");
  addon.slash("unlock");
  expect([stripShown(addon, SCREEN_STRIP), stripShown(addon, OPTIONS_STRIP)], "unlocked, options never opened: only the screen banner").toEqual([true, false]);
  addon.world.combat(true);
  expect(stripShown(addon, SCREEN_STRIP), "combat locks the handles, and the banner goes with them").toBe(false);
  addon.click(SCREEN_STRIP + ".button");
  expect(addon.eval("return ns.GetModule('Situations').recording"), "a click in combat waits for combat to end").toBe("raid");
  addon.world.combat(false);
  expect(addon.eval("return ns.GetModule('Situations').recording"), "then stops and saves").toBe(null);
  addon.slash("situation record raid");
  addon.slash("unlock");
  addon.slash("lock");
  expect(stripShown(addon, SCREEN_STRIP), "/vg lock clears it").toBe(false);
  addon.slash("");
  expect(stripShown(addon, OPTIONS_STRIP), "opening the options while recording shows the window's banner").toBe(true);
  addon.eval("ns.ProfileChanged()");
  expect(stripShown(addon, OPTIONS_STRIP), "a profile change stops the recording, and the banner").toBe(false);
  addon.slash("situation record raid");
  addon.fire("PLAYER_LOGOUT");
  expect([stripShown(addon, OPTIONS_STRIP), addon.eval("return ns.GetModule('Situations').recording")], "logout saves the recording and clears the banner").toEqual([false, null]);
});

it("situations: while recording, a setting an override can't hold is dimmed and says so when you point at it", () => {
  const addon = situated("", ROW_LUA);
  // The tooltip's last line while it shows (the note comes after a row's own tip), else false.
  const tip = () => addon.eval("return GameTooltip ~= nil and GameTooltip:IsShown() and GameTooltip.__lines[#GameTooltip.__lines].text or false");
  // Points at a row, then away: [the tooltip it showed, whether its caption is muted].
  const point = (caption) => {
    addon.eval(`__point(${JSON.stringify(caption)})`);
    addon.hover("__hovered");
    const muted = JSON.stringify(addon.frame("__hovered.label").textColor) === JSON.stringify(addon.eval("return { ns.Theme.RGB('muted') }"));
    const out = [tip(), muted];
    addon.hover(null);
    return out;
  };
  addon.slash("");
  expect(point("Soft shadows under frames"), "not recording: no note, only when it takes effect (the reload tag's line)").toEqual(["Takes effect after /reload.", false]);
  addon.slash("situation record raid");
  expect(point("Soft shadows under frames"), "recording: a theme setting changes the base profile").toEqual([NOT_RECORDED, true]);
  expect(tip(), "the note goes when the mouse leaves").toBe(false);
  addon.eval('__click("Nameplates")');
  expect(point("Cast bar"), "a nameplate setting outside the allowlist").toEqual([NOT_RECORDED, true]);
  expect(point("Threat colors while you have aggro"), "one an override holds: no note").toEqual([false, false]);
  addon.eval('__click("Bars and bags")');
  expect(point("Experience bar"), "the XP bars' parts need a reload").toEqual([NOT_RECORDED, true]);
  expect(point("XP and reputation bars"), "their visibility is held").toEqual([false, false]);
  addon.eval('__click("Map")');
  expect(point("Durability"), "so are the info strip's blocks").toEqual([false, false]);
  addon.eval('__click("Action bars")');
  expect(point("Show bar 1"), "an action bar setting").toEqual([NOT_RECORDED, true]);
  expect(point("Visibility"), "and an action bar's visibility").toEqual([NOT_RECORDED, true]);
  addon.slash("situation stop");
  addon.eval('__click("Nameplates")');
  expect(point("Cast bar"), "recording stopped: the note and the dimming go").toEqual([false, false]);
  addon.eval("GameTooltip = nil");
  addon.slash("situation record raid");
  expect(point("Cast bar"), "without a tooltip the row is still dimmed").toEqual([false, true]);
});

it("situations: while recording, a dimmed row with a hint or a reload tip keeps that tip, the note added under it (H70-p-5)", () => {
  const addon = situated("", ROW_LUA);
  // Points at a row: the tooltip's lines.
  const lines = (caption) => {
    addon.eval(`__point(${JSON.stringify(caption)})`);
    addon.hover("__hovered");
    const out = addon.eval("local out = {} for i, l in ipairs(GameTooltip.__lines) do out[i] = l.text end return out");
    addon.hover(null);
    return out;
  };
  addon.slash("situation record raid");
  addon.slash("");
  expect(lines("Window ornaments"), "the caption, its hint, then the note").toEqual(["Window ornaments", "A brass rule or corners on large windows.", NOT_RECORDED]);
  expect(lines("Soft shadows under frames"), "a reload tip, then the note").toEqual(["Takes effect after /reload.", NOT_RECORDED]);
});

it("situations: the page lists what an override can hold and says everything else changes the base profile", () => {
  const addon = situated("", CLICK_LUA);
  addon.slash("");
  addon.eval('__click("Situations") ns.Options.ShowTab("What an override holds")');
  expect(addon.texts("Frame spots, scale and opacity (move frames with /vg unlock).").length, "frames first").toBe(1);
  const holds = addon.eval("local SI, out = ns.GetModule('Situations'), {} for _, m in ipairs(SI.ORDER) do out[#out + 1] = SI.HOLDS[m] end return out");
  expect(holds.length, "a line for every module an override can set").toBe(addon.eval("local n = 0 for _ in pairs(ns.GetModule('Situations').LIVE) do n = n + 1 end return n"));
  for (const line of holds) expect(addon.texts(line).length, line).toBe(1);
  expect(addon.find("^Everything else, including any setting that needs a reload, changes your base profile") !== null, "and everything else changes the base profile").toBe(true);
});

it("situations: Stop and save pressed in a fight still stops after a roster change in the fight", () => {
  const addon = situated();
  addon.slash("situation record raid");
  addon.slash("");
  addon.world.combat(true);
  addon.click(OPTIONS_STRIP + ".button");
  addon.world.setUnit("party1", { name: "TEST-ONLY Ally" });
  addon.advance(0.5);
  addon.world.combat(false);
  addon.advance(0.5);
  expect([addon.eval("return ns.GetModule('Situations').recording"), stripShown(addon, OPTIONS_STRIP)], "stopped and saved when the fight ends; the banner gone").toEqual([null, false]);
});

it("with the Situations module off under Modules, its page's Apply switch applies nothing and the page says why", () => {
  const sv = `VanguardDB.profiles = { Default = { modules = { Situations = false },
    Situations = { enabled = false, overrides = { party = { settings = { InfoStrip = { gold = false } } } } } } }\n`;
  const addon = loggedIn("IsInGroup = function() return true end", { savedVariables: sv });
  addon.eval('for _, row in ipairs(ns.GetModule("Situations").Rows()) do if row[2] == "Apply situation overrides" then row[4](true) end end');
  addon.advance(1);
  expect(addon.eval('return ns.GetModule("InfoStrip").settings.gold'), "the Party override is not applied").toBe(true);
  expect(addon.eval('return ns.GetModule("Situations").StatusText()'), "the status line says the module is off").toBe("Situations is off under Modules: overrides don't apply.");
});

it("A-11 situations: Your situations lists every override with Clear on each, (now) on the active one, and says when there are none", () => {
  const addon = situated(saved());
  raid(addon);
  addon.slash("");
  addon.eval('__click("Situations")');
  addon.eval('__click("Record for") __click("Record for")');
  addon.eval("ns.SetMoverPoint('infostrip', 'BOTTOM', 'BOTTOM', 0, 300)");
  addon.eval('__click("Stop recording and save") ns.Options.ShowTab("Your situations")');
  expect([addon.texts("Raid (now): 2 overrides (1 frame, info strip)").length, addon.texts("Party: 1 override (1 frame)").length], "both, the one you're in marked").toEqual([1, 1]);
  // Whether the named Clear button can be clicked.
  const clearable = (name) => addon.frames(`w.text ~= nil and w.text.__text == "Clear ${name}"`).at(-1).enabled;
  expect([clearable("Raid"), clearable("Party")], "each can be cleared").toEqual([true, true]);
  addon.eval("ns.Unlock()");
  addon.eval("ns.Options.Refresh()");
  expect(clearable("Party"), "not while the frames are unlocked").toBe(false);
  addon.eval("ns.Lock() ns.Options.Refresh()");
  addon.eval('__click("Clear Party")');
  expect([addon.eval("return ns.Settings('Situations').overrides.party"), addon.texts("Party: 1 override (1 frame)").length, chatHas(addon, /Cleared the overrides for Party\./)], "the party's override gone from the profile, the page and with a chat line").toEqual([null, 0, true]);
  addon.slash("situation clear raid");
  expect(addon.texts("No overrides yet. Pick Record for to make one.").length, "cleared by the command: the card says how to make one").toBe(1);
  addon.slash("situation record party");
  addon.eval("ns.SetMoverPoint('infostrip', 'BOTTOM', 'BOTTOM', 0, 280)");
  addon.slash("situation stop");
  expect(addon.texts("Party: 1 override (1 frame)").length, "recorded by command: on the card").toBe(1);
  raid(addon, false);
  addon.world.setUnit("party1", { name: "TEST-ONLY Friend" });
  addon.advance(0.5);
  expect(addon.texts("Party (now): 1 override (1 frame)").length, "recorded by command, then you moved into a party: the card follows").toBe(1);
});

it("every apply function an override runs for a module is one that module has", () => {
  const addon = loggedIn();
  const missing = addon.eval(`local out = {}
    for module, live in pairs(ns.GetModule("Situations").LIVE) do
      for _, fn in ipairs(live.apply) do
        if type(ns.GetModule(module)[fn]) ~= "function" then out[#out + 1] = module .. "." .. fn end
      end
    end
    return table.concat(out, " ")`);
  expect(missing, "a misspelt apply name would fail only when an override applies").toBe("");
});

it("Y6-1 situations: a roster change re-reads the options widgets only while the window is open, and the page still says where you are", () => {
  const addon = situated(saved());
  addon.slash("");
  addon.eval('__click("Situations")');
  addon.eval(`__refreshes = 0
    local refresh = ns.Options.Refresh
    ns.Options.Refresh = function() __refreshes = __refreshes + 1 refresh() end
    ns.Options.Frame():Hide()`);
  raid(addon);
  expect(addon.eval("return __refreshes"), "closed: nothing re-read").toBe(0);
  addon.slash("");
  addon.eval('__click("Situations") ns.Options.ShowTab("Your situations")');
  expect(addon.texts("Raid (now): 2 overrides (1 frame, info strip)").length, "opened again: the raid is the situation marked now").toBe(1);
  addon.eval("__refreshes = 0");
  raid(addon, false);
  expect(addon.eval("return __refreshes"), "open: re-read").toBeGreaterThan(0);
});

it("situations: Exit without saving after leaving a raid while unlocked keeps the override out of the base profile", () => {
  const addon = situated(saved());
  raid(addon);
  addon.slash("unlock");
  raid(addon, false);
  addon.eval("ns.ExitWithoutSaving()");
  expect([spot(addon), savedSpot(addon)], "the base spot, and nothing saved for the strip").toEqual([HOME, null]);
});

it("situations: Exit without saving after a recording stopped while unlocked keeps the recording out of the base profile", () => {
  const addon = situated(saved());
  addon.slash("situation record raid");
  addon.slash("unlock");
  addon.slash("situation stop");
  addon.eval("ns.ExitWithoutSaving()");
  expect([spot(addon), savedSpot(addon)], "the base spot, and nothing saved for the strip").toEqual([HOME, null]);
});

it("situations: Exit without saving after joining a raid while unlocked leaves the raid's layout on screen", () => {
  const addon = situated(saved());
  addon.slash("unlock");
  raid(addon);
  addon.eval("ns.ExitWithoutSaving()");
  addon.advance(1);
  expect(spot(addon), "the raid's spot stays through later frames").toEqual(["TOP", "TOP", 0, -60]);
  raid(addon, false);
  expect([spot(addon), savedSpot(addon)], "leaving puts the base back").toEqual([HOME, null]);
});

// A raid override that moves the XP bar and hides both bars (DataBars goes on and off live).
const BARS_OVERRIDE = `VanguardDB.profiles.Default.Situations.overrides.raid = { positions = { xpbar = { point = "TOP", relPoint = "TOP", x = 0, y = -90 } },
  settings = { DataBars = { visibility = "hidden" } } }`;

it("situations: a module switched off while its override holds gets its own values back in the profile when the situation ends", () => {
  const addon = situated(saved(BARS_OVERRIDE));
  const own = addon.eval("return { ns.Settings('positions').xpbar == nil, ns.Settings('DataBars').visibility }");
  raid(addon);
  expect(addon.eval("return { ns.Settings('positions').xpbar.point, ns.Settings('DataBars').visibility }"), "in the raid: the override's values").toEqual(["TOP", "hidden"]);
  addon.eval('ns.SetModuleEnabled("DataBars", false)');
  raid(addon, false);
  expect(addon.eval("return { ns.Settings('positions').xpbar == nil, ns.Settings('DataBars').visibility }"), "left with the bars off: the profile's own").toEqual(own);
  addon.fire("PLAYER_LOGOUT");
  expect(addon.eval("return { VanguardDB.profiles.Default.positions.xpbar == nil, VanguardDB.profiles.Default.DataBars.visibility }"), "and so on disk").toEqual(own);
  addon.eval('ns.SetModuleEnabled("DataBars", true)');
  expect(addon.eval("return ns.MoverPoint('xpbar')"), "switched on again: at its own spot").not.toBe("TOP");
});

it("situations: a module switched on while an override names it comes up with its own values, which stay its own afterwards", () => {
  const addon = situated(saved(BARS_OVERRIDE), "");
  addon.eval('ns.SetModuleEnabled("DataBars", false)');
  const own = addon.eval("return { ns.Settings('positions').xpbar == nil, ns.Settings('DataBars').visibility }");
  raid(addon);
  addon.eval('ns.SetModuleEnabled("DataBars", true)');
  raid(addon, false);
  expect(addon.eval("return { ns.Settings('positions').xpbar == nil, ns.Settings('DataBars').visibility }")).toEqual(own);
});

it("situations: a call made with the profile's own values that raises still gets the override's values put back", () => {
  const addon = situated(saved());
  raid(addon);
  const raised = addon.eval("local ok, err = pcall(ns.OwnValues, function() error('TEST-ONLY export failed', 0) end) return { ok, err }");
  expect(raised, "the error reaches the caller as it was").toEqual([false, "TEST-ONLY export failed"]);
  expect([savedSpot(addon).point, dps(addon)], "the override's spot and setting are back in the tables").toEqual(["TOP", true]);
  raid(addon, false);
  expect([savedSpot(addon), dps(addon)], "leaving the raid still puts the base back").toEqual([null, false]);
});

it("H46-30-1 situations: with the module off under Modules, Record for refuses and a logout leaves the profile as an ordinary change", () => {
  const off = `VanguardDB = { version = 2, setupDone = true, profiles = { Default = { modules = { Situations = false } } } }\n`;
  const addon = loggedIn("", { savedVariables: off });
  addon.advance(0.5);
  addon.slash("situation record raid");
  expect(addon.eval("return ns.GetModule('Situations').recording"), "no recording starts").toBe(null);
  expect(chatHas(addon, /Situations is off under Modules/), "the chat says why").toBe(true);
  addon.eval("ns.SetMoverScale('infostrip', 1.25)");
  addon.fire("PLAYER_LOGOUT");
  expect(addon.eval("local p = VanguardDB.profiles.Default return { p.positions.infostrip.scale, tostring(p.Situations and p.Situations.overrides and p.Situations.overrides.raid) }"), "an ordinary profile change, no override").toEqual([1.25, "nil"]);
});

it("H46-30-1 situations: switched off live, the same refusal holds", () => {
  const addon = situated();
  addon.eval('ns.SetModuleEnabled("Situations", false)');
  addon.advance(0.5);
  expect(addon.eval("return ns.GetModule('Situations').StartRecording('raid')"), "StartRecording refuses").toBe(false);
  addon.slash("situation record raid");
  expect(addon.eval("return ns.GetModule('Situations').recording")).toBe(null);
});

// TEST-ONLY saved profile: the party override holds a meter spot and a bars setting, and the meter and the bars are off.
const PASS_THROUGH = `VanguardDB = { version = 2, setupDone = true, profiles = { Default = { modules = { DataBars = false },
  Situations = { overrides = { party = { positions = { meter = { point = 'TOP', relPoint = 'TOP', x = 0, y = -40 },
  infostrip = { point = 'TOP', relPoint = 'TOP', x = 0, y = -60 } },
  settings = { DataBars = { visibility = 'hidden' }, InfoStrip = { dps = true } } } } } } } }\n`;

it("H46-30-2 situations: passing through a situation keeps the spots and settings of what was not there to record", () => {
  const addon = situated(PASS_THROUGH);
  const before = addon.eval("return ns.Settings('Situations').overrides.party");
  addon.slash("situation record party");
  addon.slash("situation record raid");
  addon.slash("situation stop");
  expect(addon.eval("return ns.Settings('Situations').overrides.party"), "nothing changed, so nothing was lost").toEqual(before);
});

it("H46-30-2 situations: a part kept for a frame that was not there is cleared by /vg situation clear typed while recording", () => {
  const addon = situated(PASS_THROUGH);
  addon.slash("situation record party");
  addon.slash("situation clear party");
  addon.slash("situation stop");
  expect(addon.eval("local o = ns.Settings('Situations').overrides.party return { tostring(o.positions.meter), tostring(o.settings.DataBars) }"), "nothing is carried over a clear").toEqual(["nil", "nil"]);
});

it("H46-30-3 situations: a frame that first appears while recording is not recorded until it is changed", () => {
  const sv = "VanguardDB = { version = 2, setupDone = true, profiles = { Default = { positions = { meter = { point = 'CENTER', relPoint = 'CENTER', x = 5, y = 5 } } } } }\n";
  const addon = loggedIn("", { savedVariables: sv });
  addon.advance(0.5);
  addon.slash("situation record raid");
  addon.slash("meter on");
  addon.slash("situation stop");
  expect(addon.eval("return tostring(ns.Settings('Situations').overrides.raid)"), "a frame that merely came up is unchanged").toBe("nil");
  expect(chatHas(addon, /Raid: no overrides saved\./), "and the chat says nothing was saved").toBe(true);
  addon.slash("situation record raid");
  addon.eval("ns.SetMoverScale('meter', 1.5)");
  addon.slash("situation stop");
  expect(addon.eval("return ns.Settings('Situations').overrides.raid.positions.meter.scale"), "one the player then changes is recorded").toBe(1.5);
});

it("H46-30-3 situations: a setting changed in a module switched on while recording is not recorded", () => {
  const sv = "VanguardDB = { version = 2, setupDone = true, profiles = { Default = { modules = { DataBars = false } } } }\n";
  const addon = loggedIn("", { savedVariables: sv });
  addon.advance(0.5);
  addon.slash("situation record raid");
  addon.eval('ns.SetModuleEnabled("DataBars", true)');
  addon.eval("ns.GetModule('DataBars').settings.visibility = 'hidden'");
  addon.slash("situation stop");
  expect(addon.eval("return tostring(ns.Settings('Situations').overrides.raid)")).toBe("nil");
});

// H48-7-R1: the page is built again only when the situation it names changes.
it("H48-7-R1: roster events inside one situation leave the open Situations page alone; moving to another situation builds it again", () => {
  const addon = situated(saved());
  addon.slash("");
  addon.eval('__click("Situations")');
  addon.update(0.02);
  // How many widgets the client has made so far.
  const widgets = () => addon.eval("return #__wfgStub.frames");
  const built = widgets();
  addon.world.setUnit("raid1", { name: "TEST-ONLY Ally" });
  addon.advance(0.5);
  expect(addon.eval("return ns.GetModule('Situations').pageFor"), "solo to raid: the page is built for the new situation").toBe("raid");
  const inRaid = widgets();
  expect(inRaid, "and was built again").toBeGreaterThan(built);
  for (let i = 2; i <= 6; i++) {
    addon.world.setUnit(`raid${i}`, { name: `TEST-ONLY Ally ${i}` });
    addon.advance(0.1);
  }
  expect(widgets(), "five more players in the same raid build nothing").toBe(inRaid);
  for (let i = 1; i <= 6; i++) addon.world.removeUnit(`raid${i}`);
  addon.advance(0.5);
  expect(widgets(), "leaving the raid builds the page again").toBeGreaterThan(inRaid);
  expect(addon.eval("return ns.GetModule('Situations').pageFor"), "for the old one again").toBe("solo");
});

it("H48-7-R1: a profile change builds the open Situations page again even in the same situation", () => {
  const addon = situated(saved());
  addon.slash("");
  addon.eval('__click("Situations")');
  addon.update(0.02);
  // How many times the options window was asked to build a page again.
  const rebuilds = () => addon.eval("return ns.Options.__rebuilds or 0");
  addon.eval('local o = ns.Options local rebuild = o.RebuildPage ns.Options.__rebuilds = 0 o.RebuildPage = function(...) o.__rebuilds = o.__rebuilds + 1 return rebuild(...) end');
  addon.eval("ns.GetModule('Situations').Refresh()");
  addon.update(0.02);
  expect(rebuilds(), "an unchanged situation: no rebuild").toBe(0);
  addon.eval("ns.GetModule('Situations').ProfileChanged()");
  addon.update(0.02);
  expect(rebuilds(), "a profile change: rebuilt").toBe(1);
});

// H50-62: a frame or module that comes up after the override was applied takes it, and leaving puts it back.
const METER_RAID = `VanguardDB = { version = 2, setupDone = true, profiles = { Default = { Situations = { overrides = { raid = {
  positions = { meter = { point = 'TOP', relPoint = 'TOP', x = 0, y = -40 } } } } } } } }\n`;
// The meter mover's [point, relPoint, x, y].
const meterSpot = (addon) => addon.eval("return { ns.MoverPoint('meter') }");

it("H50-62 situations: the meter switched on inside a raid takes the raid's spot at once, and leaving puts its own back", () => {
  const addon = situated(METER_RAID);
  raid(addon);
  addon.slash("meter on");
  addon.advance(0.5);
  expect(meterSpot(addon), "the frame came up after the override: the raid's spot").toEqual(["TOP", "TOP", 0, -40]);
  addon.eval("ns.SetMoverScale('meter', 1.5)");
  addon.fire("GROUP_ROSTER_UPDATE");
  addon.advance(0.5);
  expect(addon.eval("return ns.Settings('positions').meter.scale"), "a change made during the stay is left alone by the next event").toBe(1.5);
  raid(addon, false);
  expect(addon.eval("return ns.Settings('positions').meter == nil or ns.Settings('positions').meter.point == nil"), "out of the raid the profile holds none of the override's spot").toBe(true);
  expect(meterSpot(addon), "and the meter is back at its own spot").toEqual(["BOTTOMRIGHT", "BOTTOMRIGHT", -372, 14]);
});

it("H50-62 situations: a module switched on inside a raid takes the raid's settings at once, and leaving puts its own back", () => {
  const sv = `VanguardDB = { version = 2, setupDone = true, profiles = { Default = { modules = { DataBars = false },
    Situations = { overrides = { raid = { settings = { DataBars = { visibility = "hidden" } } } } } } } }\n`;
  const addon = situated(sv);
  raid(addon);
  expect(addon.eval("return ns.Settings('DataBars').visibility"), "the module is off: nothing to write").toBe(null);
  addon.eval("ns.SetModuleEnabled('DataBars', true)");
  addon.advance(0.5);
  expect(addon.eval("return ns.Settings('DataBars').visibility"), "switched on in the raid: the raid's value").toBe("hidden");
  raid(addon, false);
  expect(addon.eval("return ns.Settings('DataBars').visibility"), "out of the raid: its own value again").not.toBe("hidden");
});
// H67-l-2: an override that turns a link round (base: B anchored to A; override: A anchored to B, B on the screen) keeps
// A's link whichever frame the table walk reaches first; the walk's order is not fixed, so both orders are tried.
it("H67-l-2: a situation that turns a link round keeps the turned link, in either order of the pair", () => {
  const addon = loggedIn();
  // Applies the turned-link override for the pair and reads the links while it is on and after the base comes back.
  const turned = (a, b) => addon.eval(`
    local SI = ns.GetModule("Situations")
    ns.ResetMovers("all")
    ns.SetMoverAnchor("${b}", "${a}", "RIGHT", 10, 0)
    SI.ApplyOverride({ positions = {
      ["${a}"] = { point = "CENTER", relPoint = "CENTER", x = 0, y = 0, rel = { to = "${b}", side = "LEFT", x = -10, y = 0 } },
      ["${b}"] = { point = "CENTER", relPoint = "CENTER", x = 300, y = 100 },
    }, settings = {} })
    local linked = { tostring(ns.MoverAnchor("${a}")), tostring(ns.MoverAnchor("${b}")) }
    SI.RestoreBase()
    return { linked[1], linked[2], tostring(ns.MoverAnchor("${b}")) }`);
  expect(turned("infostrip", "xpbar"), "A anchored to B, B on the screen, then the base's link back").toEqual(["xpbar", "nil", "infostrip"]);
  expect(turned("xpbar", "infostrip"), "the other way round").toEqual(["infostrip", "nil", "xpbar"]);
});

// Style guide review: keyboard focus shows what hover shows, a setting's note as well as its tip.
it("situations: while recording, Tab onto a setting an override can't hold shows its note too", () => {
  const addon = situated("", ROW_LUA);
  addon.slash("situation record raid");
  addon.slash("");
  addon.eval('__point("Soft shadows under frames")');
  let caption = null;
  for (let i = 0; i < 80 && caption !== "Soft shadows under frames"; i++) {
    addon.key("Vanguard_Options", "TAB");
    caption = addon.eval("local w = Vanguard_Options.focusRow return w and w.label and w.label.__text or false");
  }
  expect(caption, "Tab reaches the row").toBe("Soft shadows under frames");
  const tip = addon.eval("return { GameTooltip:IsShown(), GameTooltip:GetOwner() == Vanguard_Options.focusRow, GameTooltip.__lines[#GameTooltip.__lines].text }");
  expect(tip, "its tooltip, owned by the row, ends with the note").toEqual([true, true, NOT_RECORDED]);
});
