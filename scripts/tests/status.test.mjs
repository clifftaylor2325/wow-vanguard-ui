// status: Vanguard's real Lua in the TEST-ONLY headless client (scripts/lib/lua-harness.mjs).

import { expect, it } from "vitest";
import { createAddon } from "../lib/lua-harness.mjs";
import { NO_RAID, RAID_ENV, SETUP_DONE, UNITS_ENV, expectErrors, isTok, loggedIn, marks, setCombat } from "./helpers.mjs";

// TEST-ONLY group status: raid icons, ready check, resurrection, leader, range.
const STATUS_ENV = `
  __status = { icon = { raid1 = 8 }, ready = {}, rez = {}, range = { raid1 = true, raid3 = false } }
  GetRaidTargetIndex = function(unit) return __status.icon[unit] end
  GetReadyCheckStatus = function(unit) return __status.ready[unit] end
  GetReadyCheckTimeLeft = function() return __status.timeLeft or 0 end
  UnitHasIncomingResurrection = function(unit) return __status.rez[unit] == true end
  UnitIsGroupLeader = function(unit) return unit == "raid1" end
  UnitIsGroupAssistant = function(unit) return unit == "raid3" end
  UnitInRange = function(unit) return __status.range[unit], true end
`;

it("raid status marks", () => {
  const addon = loggedIn("C_Timer = nil " + UNITS_ENV + RAID_ENV + STATUS_ENV);
  addon.eval('__spawn(1, "raid1"); __spawn(2, "raid2"); __spawn(3, "raid3")');
  const one = marks(addon, 1);
  expect(one.icon && one.icon[0] === 0.75 && one.icon[2] === 0.25, "the skull shows from the icon sheet's eighth cell").toBeTruthy();
  expect(/Icons\\Crown$/.test(one.leader) && /Textures\\Diamond$/.test(marks(addon, 3).leader), "leader crown and assistant diamond").toBeTruthy();
  expect(isTok(addon, one.leaderColor, "gold") && isTok(addon, marks(addon, 3).leaderColor, "text2") && one.leaderShadow === true, "in gold and text2, with a dark shadow under them").toBeTruthy();
  expect(marks(addon, 2).leader === false && marks(addon, 2).icon === false, "others get neither").toBeTruthy();
  expect(one.alpha === 1 && marks(addon, 3).alpha === 0.4 && marks(addon, 2).alpha === 1, "out of range fades; you never fade").toBeTruthy();
  addon.eval("__status.range.raid3 = true");
  addon.eval("__wfgStub.advance(0.25)");
  expect(marks(addon, 3).alpha === 1, "range is re-checked on a timer").toBeTruthy();
  addon.eval("__status.range.raid3 = { __secret = true }");
  addon.eval("__wfgStub.advance(0.25)");
  expect(addon.eval("return Vanguard_RaidUnitButton3.__alphaFromBoolean.__secret"), "a hidden range goes to the client's alpha-from-boolean").toBe(true);
  addon.eval("Vanguard_RaidUnitButton3.SetAlphaFromBoolean = false __wfgStub.advance(0.25)");
  expect(marks(addon, 3).alpha === 1, "a hidden range never fades on a client without alpha-from-boolean").toBeTruthy();
  expect(marks(addon, 1).status === true, "the status text shows while nothing covers the center").toBeTruthy();
  addon.eval('__status.ready = { raid1 = "ready", raid3 = "waiting" }');
  addon.fire("READY_CHECK");
  const ready = marks(addon, 1), waiting = marks(addon, 3);
  expect(/Icons\\Check$/.test(ready.ready) && isTok(addon, ready.readyColor, "good") && /Icons\\Waiting$/.test(waiting.ready) && isTok(addon, waiting.readyColor, "text2"), "ready check answers show in the theme's marks").toBeTruthy();
  expect(ready.status === false && waiting.status === false && marks(addon, 2).status === true, "the status text steps aside while the center mark shows").toBeTruthy();
  addon.eval('__status.ready.raid3 = "notready"');
  addon.fire("READY_CHECK_CONFIRM", "raid3");
  expect(/Icons\\Close$/.test(marks(addon, 3).ready) && isTok(addon, marks(addon, 3).readyColor, "bad"), "answers update").toBeTruthy();
  addon.fire("READY_CHECK_FINISHED");
  expect(marks(addon, 1).ready === false && marks(addon, 1).status === true, "and clear when the check ends (no timer on this client), the status text back").toBeTruthy();
  addon.eval("__status.rez.raid3 = true");
  addon.fire("INCOMING_RESURRECT_CHANGED", "raid3");
  expect(marks(addon, 3).rez === true && marks(addon, 1).rez === false && marks(addon, 3).status === false, "a resurrection on the way is marked, over the status text").toBeTruthy();
  addon.eval("__status.icon.raid1 = { __secret = true }");
  addon.fire("RAID_TARGET_UPDATE");
  expect(marks(addon, 1).icon === false, "a hidden raid icon shows nothing").toBeTruthy();
  addon.eval('VanguardDB.profiles.Default.RaidStatus.leader = false; ns.GetModule("RaidStatus").UpdateAll()');
  expect(marks(addon, 1).leader === false, "each mark can be turned off").toBeTruthy();
});

// TEST-ONLY: GUIDs by unit (UnitGUID), and an encounter that hides UnitIsUnit's answer.
const GUIDS = `UnitGUID = function(unit) local u = __units[unit] return u and "TEST-ONLY-GUID-" .. u.name end
  __status.range.raid2 = __wfgWorld.secret(false)`;
const HIDE_COMPARE = "UnitIsUnit = function() return __wfgWorld.secret(true) end";
// Tile 2's alpha, and whether it follows a hidden range.
const tile2 = (addon) => addon.eval("local b = Vanguard_RaidUnitButton2 return { alpha = b:GetAlpha(), follows = b.__alphaFromBoolean ~= nil }");
// A roster refresh in a fight: GROUP_ROSTER_UPDATE, then the queued update of every tile.
const rosterInFight = (addon) => { addon.world.combat(true); addon.fire("GROUP_ROSTER_UPDATE"); addon.eval("__wfgStub.advance(0.3)"); };

it("the raid target icon is 10 wide and sits on the tile's top edge, the leader crown's size and reach, clear of the name", () => {
  const addon = loggedIn("C_Timer = nil " + UNITS_ENV + RAID_ENV + STATUS_ENV);
  addon.eval('__spawn(1, "raid1")');
  // The icon's and the crown's size and anchor offsets on the first tile.
  const parts = (key) => addon.eval(`local t = Vanguard_RaidUnitButton1.${key} local p, _, rp, x, y = t:GetPoint() return { t:GetWidth(), t:GetHeight(), p, x, y }`);
  expect(parts("raidIcon"), "10 x 10, its middle on the top edge, 5 above it").toEqual([10, 10, "TOP", 0, 5]);
  expect(parts("leader").slice(0, 2), "the same size as the crown").toEqual([10, 10]);
  expect(parts("raidIcon")[4], "and the same reach above the tile").toBe(parts("leader")[4]);
});

it("the Raid frames page's mark switches repaint the tiles at once", () => {
  const addon = loggedIn("C_Timer = nil " + UNITS_ENV + RAID_ENV + STATUS_ENV);
  addon.eval('__spawn(1, "raid1")');
  // Unticks the Raid frames page's row captioned `cap` through its own setter.
  const untick = (cap) => addon.eval(`for _, p in ipairs(ns.Options.PAGES) do if p.key == "raid" then
    for _, row in ipairs(p.rows()) do if row[2] == "${cap}" then row[4](false) end end end end`);
  untick("Raid target icons");
  untick("Leader and assistant marks");
  const after = marks(addon, 1);
  expect([after.icon, after.leader], "both marks go as they are unticked").toEqual([false, false]);
});

it("your own tile stays opaque when an encounter hides UnitIsUnit's answer on a roster refresh", () => {
  const addon = loggedIn("C_Timer = nil " + UNITS_ENV + RAID_ENV + STATUS_ENV + GUIDS);
  addon.eval('__spawn(1, "raid1"); __spawn(2, "raid2")');
  expect(tile2(addon).alpha, "you never fade").toBe(1);
  addon.eval(HIDE_COMPARE);
  rosterInFight(addon);
  expect(tile2(addon), "your GUID still says it is you: no fade from a hidden range").toEqual({ alpha: 1, follows: false });
  addon.world.combat(false);
});

it("a tile whose token now names someone else fades by range again, even while UnitIsUnit is hidden", () => {
  const addon = loggedIn("C_Timer = nil " + UNITS_ENV + RAID_ENV + STATUS_ENV + GUIDS);
  addon.eval('__spawn(1, "raid1"); __spawn(2, "raid2")');
  addon.eval(HIDE_COMPARE + ' __units.raid2 = { name = "TEST-ONLY Moved Up", hp = 500, maxhp = 1000, power = 0, maxpower = 0, ptype = "MANA", player = true, class = "MAGE" }');
  rosterInFight(addon);
  expect(tile2(addon).follows, "raid2 is another member now: its tile follows the hidden range").toBe(true);
  addon.world.combat(false);
});

it("with UnitIsUnit and the GUIDs both hidden, a tile is not taken for you", () => {
  const addon = loggedIn("C_Timer = nil " + UNITS_ENV + RAID_ENV + STATUS_ENV + GUIDS);
  addon.eval('__spawn(1, "raid1"); __spawn(2, "raid2")');
  addon.eval(HIDE_COMPARE + " UnitGUID = function() return __wfgWorld.secret('g') end");
  rosterInFight(addon);
  expect(tile2(addon).follows, "nothing plain says who it is: no remembered answer").toBe(true);
  addon.world.combat(false);
});

// TEST-ONLY counters for the range ticker: UnitInRange and UnitIsUnit calls, and each tile's SetAlpha calls.
const RANGE_COUNT = `__rangeCalls, __isUnitCalls, __alphaCalls = 0, 0, 0
  local inRange, isUnit = UnitInRange, UnitIsUnit
  UnitInRange = function(...) __rangeCalls = __rangeCalls + 1 return inRange(...) end
  UnitIsUnit = function(...) __isUnitCalls = __isUnitCalls + 1 return isUnit(...) end
  for i = 1, 3 do local b = _G["Vanguard_RaidUnitButton" .. i] local set = b.SetAlpha b.SetAlpha = function(...) __alphaCalls = __alphaCalls + 1 return set(...) end end`;

// The range ticker's calls since the last look (then forgets them): { range, isUnit, alpha }.
const rangeCalls = (addon) => addon.eval("local c = { range = __rangeCalls, isUnit = __isUnitCalls, alpha = __alphaCalls } __rangeCalls, __isUnitCalls, __alphaCalls = 0, 0, 0 return c");

it("range ticker: only while the raid frames show, no repeat questions, no repaint when nothing changed", () => {
  const addon = loggedIn("C_Timer = nil " + UNITS_ENV + RAID_ENV + STATUS_ENV);
  addon.eval('__spawn(1, "raid1"); __spawn(2, "raid2"); __spawn(3, "raid3")');
  addon.eval(RANGE_COUNT);
  addon.eval("__wfgStub.advance(0.25)");
  expect(rangeCalls(addon), "a tick asks the range of the two others, never asks again who you are, and repaints nothing unchanged").toEqual({ range: 2, isUnit: 0, alpha: 0 });
  addon.eval("__status.range.raid1 = false __wfgStub.advance(0.25)");
  expect([rangeCalls(addon).alpha, marks(addon, 1).alpha], "a change of range repaints that tile only").toEqual([1, 0.4]);
  addon.eval("Vanguard_Raid:Hide() __wfgStub.advance(1)");
  expect(rangeCalls(addon), "while the raid frames are hidden, no range checks at all").toEqual({ range: 0, isUnit: 0, alpha: 0 });
  addon.eval("Vanguard_Raid:Show()");
  rangeCalls(addon); // the tiles repaint as they come back into view
  addon.eval("__wfgStub.advance(0.25)");
  expect(rangeCalls(addon).range, "shown again, the checks resume").toBe(2);
});

it("H80-S3-1 range ticker: with 'Fade players out of range' off no range job runs and every tile is opaque; ticked, it runs again", () => {
  const addon = loggedIn("C_Timer = nil " + UNITS_ENV + RAID_ENV + STATUS_ENV);
  addon.eval('__spawn(1, "raid1"); __spawn(2, "raid2"); __spawn(3, "raid3")');
  addon.eval("__wfgStub.advance(0.25)");
  expect(marks(addon, 3).alpha, "raid3 out of range: faded").toBe(0.4);
  // Ticks or unticks "Fade players out of range" through the Raid frames page's own setter.
  const fade = (on) => addon.eval(`for _, p in ipairs(ns.Options.PAGES) do if p.key == "raid" then
    for _, row in ipairs(p.rows()) do if row[2] == "Fade players out of range" then row[4](${on}) end end end end`);
  // Whether the range job runs.
  const job = () => addon.eval('return ns.ticker.vgJobs["raid range"] ~= nil');
  fade(false);
  addon.eval(RANGE_COUNT);
  addon.eval("__wfgStub.advance(1)");
  expect([job(), rangeCalls(addon).range, marks(addon, 3).alpha], "off: no job, no range asked, raid3 opaque at once").toEqual([false, 0, 1]);
  fade(true);
  addon.eval("__wfgStub.advance(0.25)");
  expect([job(), marks(addon, 3).alpha], "on again: the job runs and raid3 fades").toEqual([true, 0.4]);
});

it("range ticker: with the raid frames off there is no header to follow, so no range job runs", () => {
  const addon = loggedIn("", NO_RAID);
  expect(addon.eval('return { ns.GetModule("RaidStatus").enabled == true, ns.ticker.vgJobs["raid range"] ~= nil }'), "raid status needs the raid frames (requires), so it is off too, and no range job runs").toEqual([false, false]);
});

it("ready check: a new check started while the last one's answers linger keeps its answers up", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + STATUS_ENV);
  addon.eval('__spawn(1, "raid1"); __spawn(3, "raid3")');
  addon.eval('__status.ready = { raid1 = "ready", raid3 = "ready" }');
  addon.fire("READY_CHECK");
  addon.fire("READY_CHECK_FINISHED");
  addon.eval("__wfgStub.advance(2)");
  expect(marks(addon, 1).ready !== false, "the answers linger after the check ends").toBe(true);
  addon.eval('__status.ready = { raid1 = "ready", raid3 = "waiting" }');
  addon.fire("READY_CHECK");
  addon.eval("__wfgStub.advance(5)");
  expect([/Icons\\Waiting$/.test(marks(addon, 3).ready), marks(addon, 3).status], "the old check's timer doesn't clear the new check").toEqual([true, false]);
  addon.fire("READY_CHECK_FINISHED");
  addon.eval("__wfgStub.advance(6.5)");
  expect([marks(addon, 3).ready, marks(addon, 3).status], "the new check's answers go a few seconds after it ends").toEqual([false, true]);
});

it("ready check: a player who never answered gets the cross when the check ends, even if the client then says nothing", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + STATUS_ENV);
  addon.eval('__spawn(1, "raid1"); __spawn(3, "raid3")');
  addon.eval('__status.ready = { raid1 = "ready", raid3 = "waiting" }');
  addon.fire("READY_CHECK");
  expect(/Icons\\Waiting$/.test(marks(addon, 3).ready), "while the check runs, the dots").toBe(true);
  addon.fire("READY_CHECK_FINISHED");
  expect([/Icons\\Close$/.test(marks(addon, 3).ready), isTok(addon, marks(addon, 3).readyColor, "bad"), /Icons\\Waiting$/.test(marks(addon, 1).ready)], "at the end: the cross in red, and the answer given stays").toEqual([true, true, false]);
  addon.eval("__status.ready = {} ns.GetModule('RaidStatus').UpdateAll()");
  expect(/Icons\\Close$/.test(marks(addon, 3).ready), "the client no longer says: the cross stays").toBe(true);
  addon.eval("__wfgStub.advance(6.5)");
  expect([marks(addon, 3).ready, marks(addon, 1).ready], "both clear after the linger").toEqual([false, false]);
});

it("ready check: a tile that takes another player after the check ends shows no answer from the one before", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + STATUS_ENV);
  addon.eval('__spawn(3, "raid3") __status.ready = { raid3 = "waiting" }');
  addon.fire("READY_CHECK");
  addon.fire("READY_CHECK_FINISHED");
  addon.eval("Vanguard_RaidUnitButton3:SetAttribute('unit', 'raid5') ns.GetModule('RaidStatus').UpdateAll()");
  expect(marks(addon, 3).ready, "raid5 was not in the check: no cross carried over from raid3").toBe(false);
});

it("H28-1-2: after the check ends, the player who moves into a left player's raid slot shows no answer of the one before", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + STATUS_ENV + "UnitGUID = function(unit) local p = __units[unit] return p and (p.guid or p.name) end");
  addon.eval('__spawn(3, "raid3") __status.ready = { raid3 = "waiting" }');
  addon.fire("READY_CHECK");
  addon.fire("READY_CHECK_FINISHED");
  expect(/Icons\\Close$/.test(marks(addon, 3).ready), "the one who never answered: the cross").toBe(true);
  addon.eval("__units.raid3 = __units.raid1 ns.GetModule('RaidStatus').UpdateAll()"); // raid3 left; raid3 now names someone else
  expect(marks(addon, 3).ready, "the new raid3 was not asked: no cross carried over").toBe(false);
  addon.eval("__units.raid3 = { name = 'TEST-ONLY Hidden', guid = { __secret = true }, hp = 1, maxhp = 1, player = true } ns.GetModule('RaidStatus').UpdateAll()");
  expect(addon.eval("return #ns.errors"), "a hidden GUID falls back to the unit, with no error").toBe(0);
});

// Tile i's summon mark: its atlas while shown, else false; whether the resurrection mark and the status text show.
const summonOf = (addon, i) => addon.eval(`local b = Vanguard_RaidUnitButton${i}
  return { b.summon:IsShown() and b.summon:GetAtlas(), b.rez:IsShown(), b.status:IsShown() }`);

it("raid status: a resurrection on its way waits for the ready check answer, so one center mark shows at a time", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + STATUS_ENV);
  addon.eval('__spawn(1, "raid1") __status.ready.raid1 = "ready" __status.rez.raid1 = true');
  addon.fire("READY_CHECK");
  expect(summonOf(addon, 1), "the ready mark shows alone: no resurrection arrow, no status text").toEqual([false, false, false]);
  addon.fire("READY_CHECK_FINISHED");
  addon.eval("__wfgStub.advance(6.5)");
  expect(summonOf(addon, 1)[1], "after the check clears, the resurrection arrow shows").toBe(true);
});

it("raid status: a summon on its way shows the game's summon icon, over the resurrection and the status text", () => {
  // TEST-ONLY summons by unit (Enum.SummonStatus: 1 pending, 2 accepted, 3 declined), read through the client's calls.
  const summons = `__summon = {}
    C_IncomingSummon = { HasIncomingSummon = function(unit) return __summon[unit] ~= nil end, IncomingSummonStatus = function(unit) return __summon[unit] end }`;
  const addon = loggedIn(UNITS_ENV + RAID_ENV + STATUS_ENV + summons);
  addon.eval('__spawn(1, "raid1") __spawn(3, "raid3")');
  expect(summonOf(addon, 1), "no summon: no mark, the status text shows").toEqual([false, false, true]);
  addon.eval("__summon.raid1 = 1");
  addon.fire("INCOMING_SUMMON_CHANGED", "raid1");
  expect(summonOf(addon, 1), "pending").toEqual(["RaidFrame-Icon-SummonPending", false, false]);
  addon.eval("__summon.raid1 = 2 __status.rez.raid1 = true");
  addon.fire("INCOMING_SUMMON_CHANGED", "raid1");
  expect(summonOf(addon, 1), "accepted, and it outranks a resurrection").toEqual(["RaidFrame-Icon-SummonAccepted", false, false]);
  addon.eval("__summon.raid1 = 3 __status.rez.raid1 = false");
  addon.fire("INCOMING_SUMMON_CHANGED", "raid1");
  expect(summonOf(addon, 1)[0], "declined").toBe("RaidFrame-Icon-SummonDeclined");
  expect(summonOf(addon, 3)[0], "only the tile showing that unit").toBe(false);
  addon.eval('__status.ready.raid1 = "ready"');
  addon.fire("READY_CHECK");
  expect(summonOf(addon, 1)[0], "a ready check answer goes first: one center mark at a time").toBe(false);
  addon.fire("READY_CHECK_FINISHED");
  addon.eval("ns.GetModule('RaidStatus').readyRunning = false ns.GetModule('RaidStatus').UpdateAll()");
  expect(summonOf(addon, 1)[0], "and the summon is back after it").toBe("RaidFrame-Icon-SummonDeclined");
  addon.eval("local t = Vanguard_RaidUnitButton1.summon t.SetAtlas = function() return false end ns.GetModule('RaidStatus').UpdateAll()");
  expect(summonOf(addon, 1), "an atlas the client doesn't have: no blank mark, the status text stays").toEqual([false, false, true]);
  addon.eval("Vanguard_RaidUnitButton1.summon.SetAtlas = nil");
  addon.eval("__summon.raid1 = __wfgWorld.secret(1)");
  addon.fire("INCOMING_SUMMON_CHANGED", "raid1");
  expect(summonOf(addon, 1), "a hidden status shows nothing").toEqual([false, false, true]);
  addon.eval("__summon.raid1 = 1 VanguardDB.profiles.Default.RaidStatus.resurrect = false ns.GetModule('RaidStatus').UpdateAll()");
  expect(summonOf(addon, 1)[0], "the resurrection switch turns it off too").toBe(false);
  addon.eval("VanguardDB.profiles.Default.RaidStatus.resurrect = true C_IncomingSummon.IncomingSummonStatus = nil ns.GetModule('RaidStatus').UpdateAll()");
  expect(summonOf(addon, 1)[0], "a client without the calls shows none").toBe(false);
  addon.eval("C_IncomingSummon = nil");
  expect(addon.eval("return ns.GetModule('RaidStatus').SummonAtlas('raid1')"), "nor without the namespace").toBe(null);
});

it("raid status: the center marks are never asked whether they show, so a secret answer raises nothing and every tile is painted", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + STATUS_ENV);
  addon.eval(`__spawn(1, "raid1") __spawn(3, "raid3") __asked = 0
    for _, i in ipairs({ 1, 3 }) do local b = _G["Vanguard_RaidUnitButton" .. i]
      for _, key in ipairs({ "ready", "rez", "summon" }) do b[key].IsShown = function() __asked = __asked + 1 return __wfgWorld.secret(true) end end
    end
    __status.ready.raid1 = "ready" __status.rez.raid3 = true`);
  addon.fire("READY_CHECK");
  addon.fire("INCOMING_RESURRECT_CHANGED", "raid3");
  const status = addon.eval("return { Vanguard_RaidUnitButton1.status:IsShown(), Vanguard_RaidUnitButton3.status:IsShown(), __asked, #ns.errors }");
  expect(status, "both tiles' status texts step aside for their center marks, no mark was asked, and nothing raised").toEqual([false, false, 0, 0]);
});

// TEST-ONLY status calls for the walks below: raid1 and raid3 marked and in range, both changed by the test.
const WALK_ENV = `
  __status = { icon = { raid1 = 8, raid3 = 2 }, ready = {}, rez = {}, range = { raid1 = true, raid3 = true } }
  GetRaidTargetIndex = function(unit) return __status.icon[unit] end
  GetReadyCheckStatus = function() return nil end
  UnitHasIncomingResurrection = function() return false end
  UnitIsGroupLeader = function() return false end
  UnitIsGroupAssistant = function() return false end
  UnitInRange = function(unit) return __status.range[unit], true end
`;

it("H44-7-1 raid status: a tile whose range fade fails leaves the later tiles fading, and its error is still reported", () => {
  const addon = loggedIn("C_Timer = nil " + UNITS_ENV + RAID_ENV + WALK_ENV);
  addon.eval('__spawn(1, "raid1") __spawn(2, "raid2") __spawn(3, "raid3")');
  addon.eval(`Vanguard_RaidUnitButton1.SetAlpha = function() error("TEST-ONLY tile 1 alpha fails") end
    __status.range.raid1 = false __status.range.raid3 = false`);
  addon.eval("__wfgStub.advance(0.25)");
  expect(addon.eval("return Vanguard_RaidUnitButton3:GetAlpha()"), "tile 3 is out of range and fades past the failing tile 1").toBe(0.4);
  expectErrors("ticker raid range: eval:2: TEST-ONLY tile 1 alpha fails");
});

it("H44-7-1 raid status: a tile whose raid icon fails leaves the later tiles' icons refreshed, and its error is still reported", () => {
  const addon = loggedIn("C_Timer = nil " + UNITS_ENV + RAID_ENV + WALK_ENV);
  addon.eval('__spawn(1, "raid1") __spawn(2, "raid2") __spawn(3, "raid3")');
  addon.eval(`Vanguard_RaidUnitButton1.raidIcon.SetTexCoord = function() error("TEST-ONLY tile 1 icon fails") end
    __status.icon.raid3 = 5`);
  addon.fire("RAID_TARGET_UPDATE");
  expect(addon.eval("return Vanguard_RaidUnitButton3.raidIcon.__texCoord"), "tile 3 shows icon 5 (row 2, cell 1)").toEqual([0, 0.25, 0.25, 0.5]);
  expectErrors("event RAID_TARGET_UPDATE: eval:2: TEST-ONLY tile 1 icon fails");
});

// Tile 1's center marks' widths (ready check, its shadow, resurrection, summon) and the size the zones ask for now.
function centerSizes(addon) {
  return addon.eval(`local RF, b = ns.GetModule("RaidFrames"), Vanguard_RaidUnitButton1
    return { b.ready:GetWidth(), b.ready.shadow:GetWidth(), b.rez:GetWidth(), b.summon:GetWidth(), RF.TileZones().icon + 4 }`);
}

it("H44-7-R2 raid status: the ready check, resurrection and summon marks take the size a new tile height asks for", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + WALK_ENV);
  addon.eval('__spawn(1, "raid1")');
  addon.update(0.016);
  const before = centerSizes(addon);
  addon.eval('local RF = ns.GetModule("RaidFrames") RF.settings.width, RF.settings.height = 72, 36 RF.ApplySize()');
  const after = centerSizes(addon);
  expect(after[4], "the zones ask for a smaller mark on the 36-tall tile").toBeLessThan(before[4]);
  expect(after.slice(0, 4), "every center mark takes it").toEqual([after[4], after[4], after[4], after[4]]);
});

it("H45-17-R1 raid status: switching it off and on during a ready check does not show the last check's answers", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + STATUS_ENV);
  addon.eval('__spawn(1, "raid1"); __spawn(3, "raid3")');
  addon.eval('__status.ready = { raid1 = "ready", raid3 = "notready" }');
  addon.fire("READY_CHECK");
  addon.fire("READY_CHECK_FINISHED");
  addon.eval("__wfgStub.advance(7)");
  addon.eval('ns.SetModuleEnabled("RaidStatus", false)');
  addon.eval('__status.ready = { raid1 = "waiting", raid3 = "ready" }');
  addon.fire("READY_CHECK");
  addon.eval('ns.SetModuleEnabled("RaidStatus", true)');
  addon.fire("READY_CHECK_CONFIRM", "raid3");
  expect([/Icons\\Waiting$/.test(String(marks(addon, 1).ready)), /Icons\\Check$/.test(String(marks(addon, 3).ready))], "this check's answers, not the last one's").toEqual([true, true]);
});

it("H45-5-3 raid status: switched on after a tile height change made while it was off, the center marks take the new size", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + WALK_ENV);
  addon.eval('__spawn(1, "raid1")');
  addon.update(0.016);
  addon.eval('ns.SetModuleEnabled("RaidStatus", false)');
  addon.eval('local RF = ns.GetModule("RaidFrames") RF.settings.width, RF.settings.height = 72, 36 RF.ApplySize()');
  addon.eval('ns.SetModuleEnabled("RaidStatus", true)');
  const after = centerSizes(addon);
  expect(after.slice(0, 4), "every center mark takes the size the zones ask for now").toEqual([after[4], after[4], after[4], after[4]]);
});

it("H45-5-3 raid status: a login in a fight starts it before the grid is built, with no error", () => {
  const addon = createAddon({ savedVariables: SETUP_DONE });
  addon.eval(UNITS_ENV + RAID_ENV);
  setCombat(addon, true);
  addon.login();
  expect(addon.eval('return { ns.ModuleEnabled("RaidStatus"), #ns.errors, ns.GetModule("RaidFrames").header == nil }'), "running, no error, grid not built yet").toEqual([true, 0, true]);
});

// Blizzard_UnitFrame/Shared/CompactUnitFrame.lua CompactUnitFrame_UpdateReadyCheck (forever :1366-1374,
// live :1372-1380) and Blizzard_UnitFrame/Mainline/PlayerFrame.lua PlayerFrame_UpdateReadyCheck: a nil
// GetReadyCheckStatus("player") means no check is showing.
const OFF_ENV = { savedVariables: "VanguardDB.profiles = { Default = { modules = { RaidStatus = false } } }" };

it("ready check: Raid status switched on during a check shows its answers, and the cross at the end", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + STATUS_ENV, OFF_ENV);
  addon.eval('__spawn(1, "raid1"); __spawn(3, "raid3")');
  addon.eval('__status.ready = { player = "ready", raid1 = "ready", raid3 = "waiting" } __status.timeLeft = 30');
  addon.fire("READY_CHECK");
  addon.eval('ns.SetModuleEnabled("RaidStatus", true)');
  const shown = [marks(addon, 1).ready, marks(addon, 3).ready].map((tex) => String(tex).replace(/^.*\\/, ""));
  addon.fire("READY_CHECK_FINISHED");
  const finished = [marks(addon, 1).ready, marks(addon, 3).ready].map((tex) => String(tex).replace(/^.*\\/, ""));
  expect({ shown, finished }).toEqual({ shown: ["Check", "Waiting"], finished: ["Check", "Close"] });
});

it("H46-A-C2 ready check: Raid status switched on just after a finished check (statuses still answer, no time left) does not run one", () => {
  const addon = loggedIn("C_Timer = nil " + UNITS_ENV + RAID_ENV + STATUS_ENV, OFF_ENV);
  addon.eval('__spawn(1, "raid1"); __spawn(3, "raid3")');
  addon.eval('__status.ready = { player = "ready", raid1 = "ready", raid3 = "notready" } __status.timeLeft = 0');
  addon.eval('ns.SetModuleEnabled("RaidStatus", true)');
  expect([addon.eval("return ns.GetModule('RaidStatus').readyRunning"), marks(addon, 1).ready, marks(addon, 3).status]).toEqual([false, false, true]);
});

it("ready check: Raid status switched on with no check running shows no marks", () => {
  const addon = loggedIn("C_Timer = nil " + UNITS_ENV + RAID_ENV + STATUS_ENV, OFF_ENV);
  addon.eval('__spawn(1, "raid1"); __spawn(3, "raid3")');
  addon.eval('ns.SetModuleEnabled("RaidStatus", true)');
  expect([marks(addon, 1).ready, marks(addon, 3).ready, marks(addon, 3).status]).toEqual([false, false, true]);
});
