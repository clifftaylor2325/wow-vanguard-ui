// units: Vanguard's real Lua in the TEST-ONLY headless client (scripts/lib/lua-harness.mjs).

import { expect, it } from "vitest";
import { RETAIL_CLIENT, createAddon } from "../lib/lua-harness.mjs";
import { CLICK_LUA, FOREVER_ENV, HEALING_ENV, NO_RAID, expectErrors, SETUP_DONE, SWING_ENV, TICKS_ENV, TOTEMS_ENV, UNITS_ENV, bars, borderOf, button, isTok, key, later, loggedIn, marks, putAway, setCombat, spark, tok, totemCell, unitEvents } from "./helpers.mjs";
import { moduleOn } from "./lifecycle-helpers.mjs";

// A frame's state for the unit-frame tests.
const ufState = (addon, key) => addon.eval(`
  local f = Vanguard_${key}
  return { shown = f:IsShown(), watched = f.__watched == true, unit = f:GetAttribute("unit"),
    type1 = f:GetAttribute("*type1"), type2 = f:GetAttribute("*type2"),
    hp = f.health.__value, max = f.health.__max, color = f.health.__barColor,
    power = f.power.__value, powerColor = f.power.__barColor,
    name = f.name:GetText(), text = f.healthText:GetText() }`);

it("unit frames", () => {
  const addon = loggedIn(UNITS_ENV, NO_RAID);
  const player = ufState(addon, "player");
  expect(player.unit === "player" && player.type1 === "target" && player.type2 === "togglemenu", "player frame is a secure unit button").toBeTruthy();
  expect(player.hp === 900 && player.max === 1000 && player.text === "90%", "player health bar and text (Forever's default form is the percent)").toBeTruthy();
  expect(player.color[0] === 0.25 && player.color[2] === 0.92, "players get their class color").toBeTruthy();
  expect(player.power === 50 && isTok(addon, player.powerColor, "mana"), "power bar value and mana color").toBeTruthy();
  expect(player.name === "<name>" && !player.watched, "player name; player frame is always shown").toBeTruthy();
  const target = ufState(addon, "target");
  expect(target.watched, "target frame shows and hides with its unit").toBeTruthy();
  expect(target.hp?.__secret && target.max?.__secret, "secret health goes to the bar untouched").toBeTruthy();
  expect(target.text?.__secret, "secret health text comes from the client's formatter").toBeTruthy();
  expect(isTok(addon, target.color, "hostile"), "hostile units are red").toBeTruthy();
  expect(ufState(addon, "party1").text === "Dead", "dead units say Dead").toBeTruthy();
  const hidden = addon.eval("return { parentShown = PlayerFrame:GetParent():IsShown(), events = PlayerFrame:IsEventRegistered('UNIT_HEALTH') }");
  expect(hidden.parentShown === false && hidden.events === false, "the Blizzard player frame is hidden and silenced").toBeTruthy();
  const movers = addon.eval("local out = {} for _, m in ipairs(ns.MoverList()) do out[#out + 1] = m.key end return out");
  expect(["uf_player", "uf_target", "uf_targettarget", "uf_focus", "uf_pet", "uf_party1"].every((k) => movers.includes(k)), "every frame group is movable").toBeTruthy();
});

it("unit frame events", () => {
  const addon = loggedIn(UNITS_ENV);
  addon.eval("__units.player.hp = 400");
  addon.fire("UNIT_HEALTH", "player");
  expect(ufState(addon, "player").hp === 400, "UNIT_HEALTH updates the bar").toBeTruthy();
  addon.eval('__units.focus = { name = "TEST-ONLY Focus", hp = 10, maxhp = 20, power = 0, maxpower = 0, ptype = "MANA", reaction = 5 }');
  addon.fire("PLAYER_FOCUS_CHANGED");
  const focus = ufState(addon, "focus");
  expect(focus.name === "TEST-ONLY Focus" && isTok(addon, focus.color, "friendly"), "focus change fills the focus frame; friendly is green").toBeTruthy();
  addon.eval('__units.targettarget = { name = "TEST-ONLY ToT", hp = 1, maxhp = 2, power = 0, maxpower = 0, ptype = "MANA" }');
  addon.update(0.25);
  expect(ufState(addon, "targettarget").name === "TEST-ONLY ToT", "target of target refreshes on a timer").toBeTruthy();
});

it("target of target: health and power on every look, its name only when it's someone else", () => {
  // TEST-ONLY GUIDs from the units table, and a counter of target-of-target name updates.
  const addon = loggedIn(UNITS_ENV + "UnitGUID = function(unit) return __units[unit] and __units[unit].guid end");
  addon.eval(`__names = 0 local UF = ns.GetModule("UnitFrames") local real = UF.UpdateName
    UF.UpdateName = function(f) if f.unit == "targettarget" then __names = __names + 1 end return real(f) end
    __units.targettarget = { guid = "TEST-ONLY-1", name = "TEST-ONLY ToT", hp = 1, maxhp = 2, power = 0, maxpower = 0, ptype = "MANA" }`);
  // Target-of-target name updates so far, then reset.
  const names = () => addon.eval("local n = __names __names = 0 return n");
  addon.advance(1);
  expect([names(), ufState(addon, "targettarget").name], "a second of looks: the name is set once").toEqual([1, "TEST-ONLY ToT"]);
  addon.eval("__units.targettarget.hp = 2");
  addon.advance(0.5);
  expect([names(), ufState(addon, "targettarget").hp], "its health still follows, with no name update").toEqual([0, 2]);
  addon.eval('__units.targettarget = { guid = "TEST-ONLY-2", name = "TEST-ONLY Other", hp = 5, maxhp = 5, power = 0, maxpower = 0, ptype = "MANA" }');
  addon.advance(0.5);
  expect([names(), ufState(addon, "targettarget").name], "someone else: the name follows once").toEqual([1, "TEST-ONLY Other"]);
  addon.eval('__units.targettarget.name = "TEST-ONLY Renamed"');
  addon.advance(0.5);
  expect([names(), ufState(addon, "targettarget").name], "the same unit with a new name: the name follows").toEqual([1, "TEST-ONLY Renamed"]);
  addon.eval("__units.targettarget.guid = { __secret = true }");
  addon.advance(1);
  expect(names(), "a hidden GUID can't be compared: every look updates the name").toBe(4);
});

it("unit frames wait for combat", () => {
  const addon = createAddon();
  addon.eval(UNITS_ENV + "__wfgStub.inCombat = true");
  addon.login();
  expect(addon.eval("return Vanguard_player") === null, "no secure frames are built in combat").toBeTruthy();
  addon.eval("__wfgStub.inCombat = false");
  addon.fire("PLAYER_REGEN_ENABLED");
  expect(addon.eval("return Vanguard_player ~= nil") === true, "they are built when combat ends").toBeTruthy();
});

it("unit frame health text settings apply at once", () => {
  const addon = loggedIn(UNITS_ENV + CLICK_LUA + "UnitHealthPercent = function() return 90 end CurveConstants = { ScaleTo100 = 1 }", { client: RETAIL_CLIENT });
  addon.slash("");
  addon.eval('__click("Unit frames")');
  expect(addon.eval('return __click("Show health numbers") and Vanguard_player.healthText:GetText()'), "turning health numbers off clears them at once").toBe("");
  expect(addon.eval("return Vanguard_Options.reload:IsShown()"), "with no reload").toBe(false);
  addon.eval('__click("Show health numbers")');
  expect(addon.eval('return __click("Health as") and Vanguard_player.healthText:GetText()'), "switching to percent shows it at once").toMatch(/%$/);
  expect(addon.eval('return __click("Shaman totems") and VanguardDB.profiles.Default.ClassBars.totems'), "the totem switch is on the page (after a reload)").toBe(false);
  expect(addon.eval('return __click("Druid mana") and VanguardDB.profiles.Default.ClassBars.druidMana'), "and the druid mana switch").toBe(false);
});

it("class bars: the totem row sits above the player frame, clear of the chat's tab bar and its tiles at 1365 and 1440 wide (B4-1)", () => {
  for (const [w, h] of [[1365, 768], [1440, 900]]) {
    const addon = loggedIn(`__wfgStub.setScreen(${w}, ${h}) ` + UNITS_ENV + TOTEMS_ENV);
    const [rowBottom, playerTop, chatTop, chatLeft, chatRight, rowLeft, rowRight] = addon.eval(`local CB, CH = ns.GetModule("ClassBars"), ns.GetModule("Chat")
      local chat = ns.MoverFrame("chat")
      return { CB.totems:GetBottom(), Vanguard_player:GetTop(), chat:GetTop() + CH.BAR, chat:GetLeft(), chat:GetRight(), CB.totems:GetLeft(), CB.totems:GetRight() }`);
    expect(rowBottom, `${w} wide: the row stands just above the player frame's name plate (its band 7 over the frame, 18 tall, each in whole pixels)`).toBeCloseTo(playerTop + 25 + 3, 0);
    const clearOfChat = rowBottom >= chatTop || rowLeft >= chatRight || rowRight <= chatLeft;
    expect(clearOfChat, `${w} wide: the row is off the chat panel and its tab bar`).toBe(true);
  }
});

// The totem row's bottom against the player frame's crown top (TEST-ONLY read): the gap in units, and what the row is
// anchored to.
const TOTEM_RIDE_LUA = `local CB, UF = ns.GetModule("ClassBars"), ns.GetModule("UnitFrames")
  local rel = select(2, CB.totems:GetPoint())
  return { math.floor((CB.totems:GetBottom() - UF.Crown(Vanguard_player):GetTop()) * 100 + 0.5) / 100, rel == Vanguard_player }`;

it("class bars: the totem row stands over the player frame's crown under every look and layout, anchored to the frame itself, and a look change in a fight moves it when the fight ends", () => {
  const addon = loggedIn("__wfgStub.setScreen(1920, 1080) " + UNITS_ENV + TOTEMS_ENV);
  // Switches the HUD look.
  const look = (name) => addon.eval(`ns.Theme.Settings().hudLook = "${name}" ns.Theme.Refresh()`);
  expect(addon.eval(TOTEM_RIDE_LUA), "Shield: 3 units over the frame").toEqual([3, true]);
  look("tabs");
  expect(addon.eval(TOTEM_RIDE_LUA), "Tabs: 3 units over the tab, still on the frame").toEqual([3, true]);
  addon.eval("ns.SetHudLayout('standards')");
  expect(addon.eval(TOTEM_RIDE_LUA), "Standards: 3 units over the name line").toEqual([3, true]);
  addon.eval("ns.SetHudLayout('centered')");
  setCombat(addon, true);
  addon.eval("Vanguard_player.tab:SetWidth(60)");
  look("plain");
  expect(addon.eval("return select(5, ns.GetModule('ClassBars').totems:GetPoint())"), "in a fight the secure row stays where it was").toBeGreaterThan(10);
  setCombat(addon, false);
  expect(addon.eval(TOTEM_RIDE_LUA), "after the fight: Plain, 3 units over the frame").toEqual([3, true]);
});

it("class bars: while the player frame's top reads hidden, the totem row stands a tab's height up under Tabs, and on the frame without one", () => {
  const addon = loggedIn("__wfgStub.setScreen(1920, 1080) " + UNITS_ENV + TOTEMS_ENV);
  // Switches the HUD look with the player frame's top answering a secret, then puts the real top back.
  const hiddenTopLook = (name) => addon.eval(`local top = Vanguard_player.GetTop
    Vanguard_player.GetTop = function() return { __secret = true } end
    ns.Theme.Settings().hudLook = "${name}" ns.Theme.Refresh()
    Vanguard_player.GetTop = top`);
  hiddenTopLook("tabs");
  const [gap, onFrame] = addon.eval(TOTEM_RIDE_LUA);
  expect(onFrame, "Tabs: still anchored to the frame itself").toBe(true);
  expect(gap, "Tabs: the tab's height stands in for the measured rise, so the row clears the tab").toBeGreaterThanOrEqual(3);
  expect(gap, "and stays within a unit of where the measured rise puts it").toBeLessThan(4);
  hiddenTopLook("plain");
  expect(addon.eval(TOTEM_RIDE_LUA), "Plain: no tab, the row sits on the frame").toEqual([3, true]);
});

it("class bars: totems for shamans, mana in forms for druids", () => {
  const addon = loggedIn(UNITS_ENV + TOTEMS_ENV);
  expect(addon.eval('local CB, UF = ns.GetModule("ClassBars"), ns.GetModule("UnitFrames") return { #CB.cells, select(2, CB.totems:GetPoint()) == Vanguard_player }'), "a shaman gets four totem cells above the player frame (anchored to the frame itself, over its crown)").toEqual([4, true]);
  expect(totemCell(addon, 1), "a totem that is down shows its icon, its sweep and the client's numbers").toMatchObject({ alpha: 1, icon: "TEST-ONLY-ICON-Totem", sweep: [100, 120], numbers: true, type2: "destroytotem", slot: 1 });
  expect(totemCell(addon, 2).alpha, "an empty slot is see-through (cells are secure, so alpha, not Hide)").toBe(0);
  addon.eval('GetTotemDuration = function(slot) return { __duration = slot } end __totems[2] = { true, "TEST-ONLY Totem 2", 200, 60, "TEST-ONLY-ICON-Two" }');
  addon.fire("PLAYER_TOTEM_UPDATE");
  expect(totemCell(addon, 2), "a new totem shows, timed by the client's duration object").toMatchObject({ alpha: 1, icon: "TEST-ONLY-ICON-Two", object: { __duration: 2 } });
  addon.eval('ns.GetModule("ClassBars").cells[2].cooldown.__durationObject = "TEST-ONLY-stale" GetTotemDuration = function() return nil end');
  addon.fire("PLAYER_TOTEM_UPDATE");
  expect(totemCell(addon, 2), "a client that has no duration object to give: the plain start and length, the old object untouched").toMatchObject({ sweep: [200, 60], object: "TEST-ONLY-stale" });
  addon.eval('GetTotemDuration = function(slot) return { __duration = slot } end');
  addon.eval("__totems[1] = { { __secret = true }, 'x', { __secret = true }, { __secret = true }, 'TEST-ONLY-ICON-Totem' }");
  addon.fire("PLAYER_TOTEM_UPDATE");
  expect(totemCell(addon, 1), "a hidden answer goes to the client's alpha-from-boolean; the cell keeps its alpha").toMatchObject({ alpha: 1, follows: { __secret: true } });
  const off = loggedIn(UNITS_ENV + TOTEMS_ENV, { savedVariables: "VanguardDB.profiles = { Default = { ClassBars = { totems = false } } }" });
  expect(off.eval('return ns.GetModule("ClassBars").cells == nil'), "totems can be turned off").toBe(true);
  const noFrames = loggedIn(UNITS_ENV + TOTEMS_ENV, { savedVariables: "VanguardDB.profiles = { Default = { modules = { UnitFrames = false } } }" });
  expect(noFrames.eval('return ns.GetModule("ClassBars").cells == nil'), "no player frame (the game's own shows its totems), no row").toBe(true);
  const early = loggedIn(UNITS_ENV + TOTEMS_ENV + "GetTotemInfo = nil");
  expect(early.eval('ns.GetModule("ClassBars").UpdateTotems() return ns.GetModule("ClassBars").cells[1].__alpha'), "no totem call on this client: cells stay as built").toBe(null);
});

it("class bars: an empty totem cell lets clicks through out of combat, and every cell takes clicks in a fight", () => {
  const addon = loggedIn(UNITS_ENV + TOTEMS_ENV);
  // Whether a totem cell takes clicks.
  const clicks = (slot) => addon.eval(`return ns.GetModule("ClassBars").cells[${slot}]:IsMouseClickEnabled()`);
  expect([clicks(1), clicks(2)], "out of combat: the totem that is down takes clicks, the empty slot doesn't").toEqual([true, false]);
  addon.fire("PLAYER_REGEN_DISABLED");
  expect(clicks(2), "a fight is starting: the empty cell takes clicks, for a totem dropped in it").toBe(true);
  setCombat(addon, true);
  addon.fire("PLAYER_TOTEM_UPDATE");
  expect(clicks(2), "in the fight a repaint leaves the secure cell as it is").toBe(true);
  setCombat(addon, false);
  expect(clicks(2), "after the fight the empty cell lets clicks through again").toBe(false);
});

it("class bars: a right-click on a totem cell destroys it, with key-down casting on or off", () => {
  const addon = loggedIn(UNITS_ENV + TOTEMS_ENV);
  // Which phases of a right-click run the cell's secure action: [press, release].
  const acts = () => addon.eval('local c = ns.GetModule("ClassBars").cells[1] return { __wfgStub.secureActs(c, "RightButton", true) ~= false, __wfgStub.secureActs(c, "RightButton", false) ~= false }');
  expect(acts(), "key-down casting on (the game's default): the release acts").toEqual([false, true]);
  addon.eval('SetCVar("ActionButtonUseKeyDown", "0")');
  expect(acts(), "key-down casting off: still the release").toEqual([false, true]);
});

it("class bars: druid mana while a form shows rage or energy", () => {
  const addon = loggedIn(UNITS_ENV + '__units.player.class = "DRUID" __form = 1 UnitPowerType = function() return __form end');
  // The mana bar: shown, max and value.
  const mana = () => addon.eval('local CB = ns.GetModule("ClassBars") return { CB.manaHolder:IsShown(), select(2, CB.mana:GetMinMaxValues()), CB.mana:GetValue() }');
  expect(mana(), "in bear form the mana bar shows your mana").toEqual([true, 100, 50]);
  addon.eval("__form = 0 __units.player.power = 70");
  addon.fire("UNIT_POWER_UPDATE", "target");
  expect(mana()[0], "another unit's power changes nothing").toBe(true);
  addon.fire("UPDATE_SHAPESHIFT_FORM");
  expect(mana(), "back in caster form it hides").toEqual([false, 100, 70]);
  addon.eval("__form = { __secret = true }");
  addon.fire("UNIT_DISPLAYPOWER", "player");
  expect(mana()[0], "a hidden power type counts as no form").toBe(false);
  const other = loggedIn(UNITS_ENV + 'UnitClass = function() return "x", { __secret = true } end');
  expect(other.eval('local CB = ns.GetModule("ClassBars") return CB.cells == nil and CB.mana == nil'), "a hidden or other class builds nothing").toBe(true);
  const combat = createAddon({ savedVariables: SETUP_DONE });
  combat.eval(UNITS_ENV + '__units.player.class = "DRUID" UnitPowerType = function() return 3 end');
  setCombat(combat, true);
  combat.login();
  expect(combat.eval('return ns.GetModule("ClassBars").mana == nil'), "logging in during combat waits").toBe(true);
  setCombat(combat, false);
  expect(combat.eval('return ns.GetModule("ClassBars").manaHolder:IsShown()'), "and builds the bar when combat ends").toBe(true);
});

it("unit frames on WoW Forever: levels, health percent, classification", () => {
  const addon = loggedIn(UNITS_ENV + FOREVER_ENV + `
    UnitLevel = function(unit) return ({ player = 60, target = -1, focus = { __secret = true } })[unit] or 12 end
    GetCreatureDifficultyColor = function(level) return { r = 1, g = 0.1, b = 0.1 } end
    UnitClassification = function(unit) return ({ target = "worldboss", focus = "rare" })[unit] or "normal" end
    CurveConstants = { ScaleTo100 = { __curve = true } }
    UnitHealthPercent = function(unit, predicted, curve) return 84 end
    __units.focus = { name = "TEST-ONLY Focus", hp = 1, maxhp = 2, power = 0, maxpower = 0, ptype = "MANA", reaction = 5 }`, NO_RAID);
  addon.fire("PLAYER_TARGET_CHANGED");
  addon.fire("PLAYER_FOCUS_CHANGED");
  const f = addon.eval(`local p, t, fo = Vanguard_player, Vanguard_target, Vanguard_focus
    return { level = p.level:GetText(), color = p.level.__textColor, boss = t.level:GetText(), hidden = fo.level:GetText(), hiddenColor = fo.level.__textColor,
      health = p.healthText:GetText(), mark = t.class:IsShown() and t.class.__vertexColor, rare = fo.class.__vertexColor, playerMark = p.class }`);
  expect(f.level === "60" && f.color[1] === 0.1 && f.boss === "??" && f.hidden === "", "the level left of the name, colored by difficulty; ?? for a boss; nothing when hidden").toBeTruthy();
  expect(isTok(addon, f.hiddenColor, "text2"), "a hidden level falls back to the plain text color").toBeTruthy();
  expect(f.health === "84%", "health as a percent from the client's own percent").toBeTruthy();
  expect(isTok(addon, f.mark, "bad") && isTok(addon, f.rare, "text2") && f.playerMark == null, "a diamond marks bosses, rares and elites on the target and focus").toBeTruthy();
  addon.eval("UnitLevel = function(unit) return unit == 'player' and 61 or 12 end");
  addon.fire("UNIT_LEVEL", "player");
  expect(addon.eval("return Vanguard_player.level:GetText()"), "when you level, your frame shows the new level").toBe("61");
  // A ding as the client sends it: PLAYER_LEVEL_UP while the old level still applies, then PLAYER_LEVEL_CHANGED once
  // the new one does (/home/user/blizz/forever/Interface/AddOns/Blizzard_MicroMenu/Shared/MicroMenuContainer.lua
  // OnLoad: "PLAYER_LEVEL_UP fires before the new level is applied"; Blizzard_UnitFrame/Shared/CompactUnitFrame.lua
  // repaints the level difference on PLAYER_LEVEL_CHANGED).
  addon.eval("UnitLevel = function(unit) return unit == 'player' and 61 or 14 end");
  addon.fire("PLAYER_LEVEL_UP", 62);
  addon.eval("UnitLevel = function(unit) return unit == 'player' and 62 or 14 end");
  addon.fire("PLAYER_LEVEL_CHANGED", 61, 62, true);
  expect(addon.eval("return { Vanguard_player.level:GetText(), Vanguard_target.level:GetText() }"), "a level-up refreshes every frame (their level colors are relative to yours)").toEqual(["62", "14"]);
  addon.eval("UnitHealthPercent = function() error('TEST-ONLY') end");
  addon.fire("UNIT_HEALTH", "player");
  expect(addon.eval("return Vanguard_player.healthText:GetText()") === "900", "if the client's percent fails, the value shows").toBeTruthy();
  const retail = loggedIn(UNITS_ENV, { ...NO_RAID, client: RETAIL_CLIENT });
  expect(retail.eval("return Vanguard_player.level == nil") === true && retail.eval("return Vanguard_player.healthText:GetText()") === "900", "elsewhere: no level, health as a value").toBeTruthy();
});

// The client sends PLAYER_LEVEL_UP before it applies the new level and PLAYER_LEVEL_CHANGED after
// (/home/user/blizz/forever/Interface/AddOns/Blizzard_MicroMenu/Shared/MicroMenuContainer.lua MicroMenuContainerMixin:OnLoad;
// Blizzard_UnitFrame/Shared/CompactUnitFrame.lua: PLAYER_LEVEL_UP hands on the event's level, PLAYER_LEVEL_CHANGED repaints the difference).
it("unit frames: after a ding the target's level colour is the one for your new level, without a retarget", () => {
  const addon = loggedIn(UNITS_ENV + FOREVER_ENV + `
    __lv = { player = 60, target = 63 }
    UnitLevel = function(unit) return __lv[unit] or 12 end
    CurveConstants = { ScaleTo100 = { __curve = true } }
    UnitHealthPercent = function() return 84 end`, NO_RAID);
  addon.fire("PLAYER_TARGET_CHANGED");
  addon.fire("PLAYER_LEVEL_UP", 61, 0, 0);
  addon.eval("__lv.player = 61");
  addon.fire("UNIT_LEVEL", "player");
  addon.fire("PLAYER_LEVEL_CHANGED", 60, 61, true);
  const [color, fresh] = addon.eval("local c = GetCreatureDifficultyColor(63) return { Vanguard_target.level.__textColor, { c.r, c.g, c.b } }");
  expect(color.slice(0, 3), "the target's level reads in the colour for level 61 (+2)").toEqual(fresh);
});

it("unit frames: a party member who goes offline or dies loses the power text, and gets it back on return", () => {
  const addon = loggedIn("", { savedVariables: "VanguardDB = { profiles = { Default = { modules = { RaidFrames = false }, UnitFrames = { powerFormat = 'value' } } } }" });
  addon.world.setUnit("party1", { name: "TEST-ONLY Friend", hp: 400, maxhp: 500, power: 300, maxpower: 1000, isPlayer: true, connected: true });
  addon.fire("GROUP_ROSTER_UPDATE");
  // The power text's shown state and text, and the health text, of party1's frame.
  const read = () => addon.eval("local f = Vanguard_party1 return { f.powerText:IsShown(), f.powerText:GetText(), f.healthText:GetText() }");
  expect(read(), "alive: the power number shows").toEqual([true, "300", "80%"]);
  addon.world.setUnit("party1", { connected: false });
  expect(read().slice(1), "offline: health says Offline, the power text is empty").toEqual(["", "Offline"]);
  addon.world.setUnit("party1", { connected: true, dead: true, hp: 0 });
  expect(read().slice(1), "dead: health says Dead, the power text is empty").toEqual(["", "Dead"]);
  addon.world.setUnit("party1", { dead: false, hp: 400 });
  expect(read()[1], "back alive: the power number returns").toBe("300");
});

it("unit frames: with power text on, the target's tag mark sits clear of its health number on the top line", () => {
  const addon = loggedIn(UNITS_ENV + `__units.target.hp = 42800 __units.target.maxhp = 50000
    UnitCanAttack = function() return true end UnitIsTapDenied = function(u) return u == "target" end UnitPlayerControlled = function() return false end`,
  { savedVariables: "VanguardDB.profiles = { Default = { modules = { RaidFrames = false }, UnitFrames = { powerFormat = 'value' } } }" });
  addon.fire("PLAYER_TARGET_CHANGED");
  // A region's rectangle: left, bottom, right, top.
  const rect = (path) => addon.eval(`local r = ${path} return { r:GetLeft(), r:GetBottom(), r:GetRight(), r:GetTop() }`);
  const tag = rect("Vanguard_target.tag"), text = rect("Vanguard_target.healthText");
  expect(addon.eval("return { Vanguard_target.tag:IsShown(), Vanguard_target.powerText:IsShown() }"), "the grey X and the power text both show").toEqual([true, true]);
  expect(text[2] <= tag[0] || tag[2] <= text[0], "the health number ends short of the tag mark").toBe(true);
});

// H45-13-4: the target's health number against its tag mark, in a look and at a height, power text on or off.
const tagClear = (look, height, power) => {
  const powerFormat = power ? ", powerFormat = 'value'" : "";
  const addon = loggedIn(UNITS_ENV + `__units.target.hp = 42800 __units.target.maxhp = 50000
    UnitCanAttack = function() return true end UnitIsTapDenied = function(u) return u == "target" end UnitPlayerControlled = function() return false end`,
  { savedVariables: `VanguardDB.profiles = { Default = { modules = { RaidFrames = false }, theme = { hudLook = "${look}" }, UnitFrames = { targetHeight = ${height}${powerFormat} } } }` });
  addon.fire("PLAYER_TARGET_CHANGED");
  // A region's rectangle: left, bottom, right, top.
  const rect = (path) => addon.eval(`local r = ${path} return { r:GetLeft(), r:GetBottom(), r:GetRight(), r:GetTop() }`);
  const tag = rect("Vanguard_target.tag"), text = rect("Vanguard_target.healthText");
  return [addon.eval("return Vanguard_target.tag:IsShown()"), text[2] <= tag[0] || tag[2] <= text[0]];
};

it("H45-13-4: the target's health number stays clear of the tag mark in every look, at 36 and 24 units, power text on or off", () => {
  for (const [look, height, power] of [["hairline", 36, false], ["hairline", 36, true], ["hairline", 24, false], ["rimmed", 24, false], ["shield", 24, false]]) {
    expect(tagClear(look, height, power), `${look} at ${height}, power text ${power ? "on" : "off"}: tag shown, number short of it`).toEqual([true, true]);
  }
});

it("unit frames: a hidden percent text is handed on as it is, Dead wins over it, a plain percent still shows", () => {
  const addon = loggedIn(UNITS_ENV + FOREVER_ENV + "CurveConstants = { ScaleTo100 = { __curve = true } } UnitHealthPercent = function() return 84 end UnitClassification = function() return 'normal' end", NO_RAID);
  // HealthText with the percent format on, and string.format answering the percent's "%d%%" with `format` (a Lua value) when given.
  const text = (setup, format) => addon.eval(`local UF = ns.GetModule("UnitFrames") UF.settings.healthFormat = "percent" ${setup}
    __s = __wfgWorld.secret() local real = string.format
    string.format = function(f, ...) if f == "%d%%" and ${format ? "true" : "false"} then return ${format || "nil"} end return real(f, ...) end
    local ok, t = pcall(UF.HealthText, "player") string.format = real
    return { ok, t == __s, tostring(t) }`);
  expect(text("", "__s"), "a percent the client hides comes back as it is, with no error").toEqual([true, true, expect.any(String)]);
  expect(text("", ""), "a plain percent").toEqual([true, false, "84%"]);
  expect(text("UnitIsDeadOrGhost = function() return true end", "__s"), "Dead wins over the percent").toEqual([true, false, "Dead"]);
});

it("unit frames: a hidden health text goes to the text as it is, and with health numbers off it is never asked for", () => {
  const addon = loggedIn(UNITS_ENV, NO_RAID);
  // The target's health text after a health event with HealthText answering `answer`: [the text is that answer, HealthText calls].
  const shown = (setup) => addon.eval(`local UF = ns.GetModule("UnitFrames") ${setup}
    __asked = 0 __s = __wfgWorld.secret() local real = UF.HealthText
    UF.HealthText = function() __asked = __asked + 1 return __s end
    __wfgStub.fire("UNIT_HEALTH", "target") UF.HealthText = real
    return { Vanguard_target.healthText:GetText() == __s, __asked, Vanguard_target.healthText:GetText() == "" }`);
  expect(shown(""), "health numbers on: the hidden text is shown untouched").toEqual([true, 1, false]);
  expect(shown("UF.settings.healthText = false"), "off: empty, and the text is never read").toEqual([false, 0, true]);
});

it("a ?? (boss or far higher) level reads in the hardest difficulty color, not the easiest", () => {
  const addon = loggedIn(FOREVER_ENV, NO_RAID);
  addon.world.setUnit("target", { name: "TEST-ONLY Skull", hp: 1, maxhp: 1, reaction: 2, level: -1 });
  addon.world.setUnit("focus", { name: "TEST-ONLY Big", hp: 1, maxhp: 1, reaction: 2, level: 70 });
  addon.fire("PLAYER_FOCUS_CHANGED");
  const t = addon.eval("local t, f = Vanguard_target.level, Vanguard_focus.level return { t:GetText(), t.__textColor, f.__textColor }");
  expect(t[0], "the level reads ??").toBe("??");
  expect(t[1], "in the color the client gives a unit five or more levels above you").toEqual(t[2]);
});

it("combo points for rogues and druids", () => {
  const addon = loggedIn(UNITS_ENV + `__units.player.class = "ROGUE" __cp = 3
    GetComboPoints = function(unit, target) return __cp end`, NO_RAID);
  // The pips' state: shown, how many lit, how many in all.
  const pips = () => addon.eval(`local CP = ns.GetModule("ComboPoints") local lit = 0
    for _, p in ipairs(CP.pips) do if p.fill:IsShown() then lit = lit + 1 end end
    return { shown = CP.bar:IsShown(), lit = lit, n = #CP.pips }`);
  let p = pips();
  expect(p.shown && p.lit === 3 && p.n === 5, "five pips above the player frame, one lit per point").toBeTruthy();
  addon.eval("__cp = 0");
  addon.fire("UNIT_POWER_UPDATE", "player", "COMBO_POINTS");
  expect(pips().shown === false, "hidden while you have no points").toBeTruthy();
  addon.eval("__cp = { __secret = true }");
  addon.fire("PLAYER_TARGET_CHANGED");
  expect(pips().shown === false, "a hidden count shows nothing").toBeTruthy();
  expect(addon.eval('Enum = Enum or {} Enum.PowerType = { ComboPoints = 4 } UnitPower = function() return 2 end return ns.GetModule("ComboPoints").Count()'), "a hidden count is never tested or swapped for your power: 0").toBe(0);
  const druid = loggedIn(UNITS_ENV + `__units.player.class = "DRUID"
    GetComboPoints = nil Enum = Enum or {} Enum.PowerType = { ComboPoints = 4 } UnitPower = function(unit, kind) return kind == 4 and 2 or 0 end`, NO_RAID);
  expect(druid.eval('local CP = ns.GetModule("ComboPoints") return CP.bar:IsShown() and CP.Count()') === 2, "without the older call, your combo-point power is read").toBeTruthy();
  const mage = loggedIn(UNITS_ENV, NO_RAID);
  expect(mage.eval('return ns.GetModule("ComboPoints").bar') === null, "other classes build nothing").toBeTruthy();
  const noFrames = loggedIn(UNITS_ENV + '__units.player.class = "ROGUE"', { savedVariables: "VanguardDB = { profiles = { Default = { modules = { UnitFrames = false, RaidFrames = false } } } }" });
  expect(noFrames.eval('local CP = ns.GetModule("ComboPoints") CP.Update() return CP.bar') === null, "no player frame, no pips").toBeTruthy();
});

it("combo points on retail grow to your maximum, and WoW Forever stays at five", () => {
  const retail = loggedIn(UNITS_ENV + `__units.player.class = "ROGUE" __cp, __max = 6, 7
    GetComboPoints = nil Enum = Enum or {} Enum.PowerType = { ComboPoints = 4 } UnitPower = function(unit, kind) return kind == 4 and __cp or 0 end
    UnitPowerMax = function(unit, kind) return kind == 4 and __max or 0 end`, { ...NO_RAID, client: RETAIL_CLIENT });
  // The row's width, how many pips show, and how many are lit.
  const row = () => retail.eval(`local CP = ns.GetModule("ComboPoints") local shown, lit = 0, 0
    for _, p in ipairs(CP.pips) do if p:IsShown() then shown = shown + 1 end if p.fill:IsShown() then lit = lit + 1 end end
    return { w = CP.bar:GetWidth(), shown = shown, lit = lit, made = #CP.pips }`);
  expect(row(), "seven combo points possible: seven pips (14 + 3 each), six lit").toEqual({ w: 7 * 17, shown: 7, lit: 6, made: 7 });
  retail.eval("__max, __cp = 5, 2");
  retail.fire("UNIT_MAXPOWER", "player");
  expect(row(), "the maximum falls back to five: the row shrinks, the extra pips are kept hidden").toEqual({ w: 5 * 17, shown: 5, lit: 2, made: 7 });
  retail.eval("__max, __cp = 12, 7");
  retail.fire("UNIT_MAXPOWER", "player");
  expect(row().shown, "never more than the cap of seven").toBe(7);
  retail.eval("__max = 0");
  retail.fire("UNIT_MAXPOWER", "player");
  expect(row().shown, "a maximum the client cannot give counts as five").toBe(5);
  retail.eval("__max = nil");
  retail.fire("UNIT_MAXPOWER", "player");
  expect(row().shown, "so does an answer of nothing").toBe(5);
  const forever = loggedIn(UNITS_ENV + `__units.player.class = "ROGUE" __cp = 3
    UnitPowerMax = function() return 7 end GetComboPoints = function() return __cp end`, NO_RAID);
  expect(forever.eval('local CP = ns.GetModule("ComboPoints") return { #CP.pips, CP.Max() }'), "WoW Forever: five, whatever the power says").toEqual([5, 5]);
});

// A1-11 (L13): an energy or mana tick is not a combo point change.
it("A1-11 combo points: a power event that names another power repaints nothing; combo points, an unnamed or a hidden type do", () => {
  // Combo points need the unit frames (requires), which this file's scoped login switches off: on again for this case.
  const addon = loggedIn(UNITS_ENV + 'UnitClass = function() return "Rogue", "ROGUE" end __combo = 2 VanguardDB.profiles.Default.modules.UnitFrames = nil');
  addon.eval("__updates = 0 local CP = ns.GetModule('ComboPoints') local update = CP.Update CP.Update = function() __updates = __updates + 1 return update() end");
  // Fires your power event with a power type (Lua) and answers how many repaints it caused.
  const power = (event, type) => { addon.eval("__updates = 0"); addon.eval(`__wfgStub.fire("${event}", "player", ${type})`); return addon.eval("return __updates"); };
  expect([power("UNIT_POWER_FREQUENT", '"ENERGY"'), power("UNIT_POWER_UPDATE", '"MANA"')], "energy and mana ticks: nothing").toEqual([0, 0]);
  expect([power("UNIT_POWER_UPDATE", '"COMBO_POINTS"'), power("UNIT_POWER_FREQUENT", "nil"), power("UNIT_POWER_UPDATE", "{ __secret = true }"), power("UNIT_MAXPOWER", '"ENERGY"')],
    "combo points, no type, a hidden type, and a new maximum of any power: repainted").toEqual([1, 1, 1, 1]);
  expect(addon.eval("local CP = ns.GetModule('ComboPoints') return CP.Charged() == CP.Charged()"), "the charged set is one table, used again").toBe(true);
});
it("combo points that follow you to a new target at the same count show at once", () => {
  const addon = loggedIn(UNITS_ENV + `__units.player.class = "ROGUE" __cp = 0
    GetComboPoints = function() return __cp end`, NO_RAID);
  // How many pips are lit.
  const lit = () => addon.eval(`local CP = ns.GetModule("ComboPoints") local n = 0 for _, p in ipairs(CP.pips) do if p.fill:IsShown() then n = n + 1 end end return n`);
  addon.eval("__cp = 1");
  addon.fire("COMBO_TARGET_CHANGED");
  expect(lit(), "the points moved to the new target: no power event fires, the pip still lights").toBe(1);
});

// Where the spark sits a fraction of the way along the power bar. The bar is anchored on both sides, so its width is
// the laid-out one, as the client's GetWidth answers (Blizzard_SharedXMLBase/AnchorUtil.lua's "calculated size").
const along = (addon, fraction) => fraction * addon.eval("return ns.GetModule('PowerTicks').bar:GetWidth()");

it("power ticks: the five-second rule after a mana spell", () => {
  const addon = loggedIn(UNITS_ENV + TICKS_ENV);
  expect(addon.eval("local PT = ns.GetModule('PowerTicks') return { PT.mode, PT.spark:GetParent() == Vanguard_player.power }"), "a mana user gets the mana spark on the player frame's power bar").toEqual(["mana", true]);
  expect(spark(addon), "no spark before a cast").toEqual([false, -1, false]);
  addon.fire("UNIT_SPELLCAST_SUCCEEDED", "target", "x", 90001);
  addon.fire("UNIT_SPELLCAST_SUCCEEDED", "player", "x", 90002);
  addon.fire("UNIT_SPELLCAST_SUCCEEDED", "player", "x", { __secret: true });
  expect(spark(addon)[0], "another unit's cast, a free spell or a hidden spell starts nothing").toBe(false);
  addon.fire("UNIT_SPELLCAST_SUCCEEDED", "player", "x", 90001);
  expect(spark(addon), "a mana spell starts the spark at the left").toEqual([true, 0, true]);
  addon.eval("__wfgStub.advance(2.5)");
  expect(along(addon, 1), "the bar is laid out with a width").toBeGreaterThan(0);
  expect(spark(addon)[1], "halfway through the five seconds it's halfway along").toBe(along(addon, 0.5));
  addon.eval("__wfgStub.advance(3)");
  expect([spark(addon)[0], spark(addon)[2]], "after five seconds it hides and its timer stops").toEqual([false, false]);
  addon.fire("UNIT_POWER_FREQUENT", "player", "MANA");
  expect(spark(addon)[0], "mana going up is not an energy tick").toBe(false);
  addon.eval("C_Spell.GetSpellPowerCost = nil");
  addon.fire("UNIT_SPELLCAST_SUCCEEDED", "player", "x", 90001);
  expect(spark(addon)[0], "a client that can't say what a spell costs: no spark").toBe(false);
});

it("power ticks: the spark moves on one anchor, as tall as the bar, with no anchors cleared per frame", () => {
  const addon = loggedIn(UNITS_ENV + TICKS_ENV);
  addon.eval(`local PT = ns.GetModule('PowerTicks')
    __clears, __sets = 0, 0
    local set = PT.spark.SetPoint
    -- TEST-ONLY spies: the spark's anchor calls.
    PT.spark.ClearAllPoints = function() __clears = __clears + 1 end
    PT.spark.SetPoint = function(...) __sets = __sets + 1 return set(...) end`);
  addon.fire("UNIT_SPELLCAST_SUCCEEDED", "player", "x", 90001);
  addon.eval("for i = 1, 10 do __wfgStub.update(0.25) end");
  const out = addon.eval(`local PT = ns.GetModule('PowerTicks') local n = 0 for _ in pairs(PT.spark.__points) do n = n + 1 end
    return { __clears, __sets, n, PT.spark:GetHeight() == PT.bar:GetHeight() and PT.bar:GetHeight() > 0 }`);
  expect(out, "the start and 10 frames: 11 moves of its one anchor, none cleared; as tall as the bar").toEqual([0, 11, 1, true]);
  expect(spark(addon), "and it is where the sweep is (halfway after 2.5 s)").toEqual([true, along(addon, 0.5), true]);
});

it("H46-B-G5 power ticks: a bar answering nil or an unknown orientation still sweeps along a lying bar", () => {
  for (const answer of ["nil", '"horizontal"']) {
    // The spark needs the unit frames, which this file's scoped login switches off: on again for this case.
    const addon = loggedIn(UNITS_ENV + TICKS_ENV + "VanguardDB.profiles.Default.modules.UnitFrames = nil");
    addon.fire("UNIT_SPELLCAST_SUCCEEDED", "player", "x", 90001);
    addon.eval(`ns.GetModule('PowerTicks').bar.GetOrientation = function() return ${answer} end`);
    addon.eval("__wfgStub.advance(2.5)");
    expect(addon.eval("return #ns.errors"), `no error for ${answer}`).toBe(0);
    expect(spark(addon), `${answer}: halfway along`).toEqual([true, along(addon, 0.5), true]);
  }
});

it("power ticks: energy every two seconds, and forms switch", () => {
  const addon = loggedIn(UNITS_ENV + TICKS_ENV + "__ptype = 3");
  addon.fire("UNIT_POWER_FREQUENT", "player", "ENERGY");
  expect(spark(addon)[0], "the first reading is only a starting point").toBe(false);
  addon.eval("__units.player.power = 70");
  addon.fire("UNIT_POWER_FREQUENT", "target", "ENERGY");
  addon.fire("UNIT_POWER_FREQUENT", "player", "ENERGY");
  expect(spark(addon), "energy going up is a tick: the spark starts").toEqual([true, 0, true]);
  addon.eval("__wfgStub.advance(2.5)");
  expect(spark(addon), "and keeps crossing every two seconds").toEqual([true, along(addon, 0.25), true]);
  addon.eval("__units.player.power = { __secret = true }");
  addon.fire("UNIT_POWER_FREQUENT", "player", "ENERGY");
  addon.eval("__units.player.power = 10");
  addon.fire("UNIT_POWER_FREQUENT", "player", "ENERGY");
  expect(spark(addon)[1], "a hidden value and a drop (an ability) don't restart it").toBe(along(addon, 0.25));
  addon.fire("UNIT_SPELLCAST_SUCCEEDED", "player", "x", 90001);
  expect(spark(addon)[1], "casts don't move the energy spark").toBe(along(addon, 0.25));
  addon.fire("UNIT_DISPLAYPOWER", "player");
  expect(spark(addon)[0], "the same power type keeps it").toBe(true);
  addon.eval("__ptype = 1");
  addon.fire("UPDATE_SHAPESHIFT_FORM");
  expect([addon.eval("return ns.GetModule('PowerTicks').mode"), ...spark(addon)], "rage (bear form) has no spark").toEqual([null, false, along(addon, 0.25), false]);
});

it("power ticks: the energy spark stops its timer when no tick comes (full energy)", () => {
  const addon = loggedIn(UNITS_ENV + TICKS_ENV + "__ptype = 3");
  addon.fire("UNIT_POWER_FREQUENT", "player", "ENERGY");
  addon.eval("__units.player.power = 70");
  addon.fire("UNIT_POWER_FREQUENT", "player", "ENERGY");
  addon.eval("__wfgStub.advance(5.5)");
  expect(spark(addon), "two missed sweeps on, the spark still crosses").toEqual([true, along(addon, 0.75), true]);
  addon.eval("__wfgStub.advance(1)");
  expect([spark(addon)[0], spark(addon)[2]], "after three sweeps with no tick it hides and its timer stops").toEqual([false, false]);
  addon.eval("__units.player.power = 90");
  addon.fire("UNIT_POWER_FREQUENT", "player", "ENERGY");
  expect(spark(addon), "the next tick starts it again").toEqual([true, 0, true]);
});

it("power ticks: switches, and no player frame", () => {
  const addon = loggedIn(UNITS_ENV + TICKS_ENV + CLICK_LUA);
  addon.slash("");
  addon.eval('__click("Unit frames")');
  expect(addon.eval('return __click("Five-second rule") and ns.GetModule("PowerTicks").mode'), "the mana spark switches off at once").toBe(null);
  expect(addon.eval('return __click("Energy tick") and VanguardDB.profiles.Default.PowerTicks.energy'), "the energy switch is on the page").toBe(false);
  const off = loggedIn(UNITS_ENV + TICKS_ENV + "__ptype = 3", { savedVariables: "VanguardDB.profiles = { Default = { PowerTicks = { energy = false } } }" });
  expect(off.eval("return ns.GetModule('PowerTicks').mode"), "energy switched off: no spark").toBe(null);
  const noFrames = loggedIn(UNITS_ENV + TICKS_ENV + CLICK_LUA, { savedVariables: "VanguardDB.profiles = { Default = { modules = { UnitFrames = false } } }" });
  expect(noFrames.eval("return ns.GetModule('PowerTicks').spark == nil"), "no player frame, no spark").toBe(true);
  noFrames.slash("");
  noFrames.eval('__click("Unit frames")');
  expect(noFrames.eval('return __click("Five-second rule") and VanguardDB.profiles.Default.PowerTicks.mana'), "the switch still saves").toBe(false);
});

// Each swing row: shown, its fill (value of max) and its seconds left.
const swings = (addon) => addon.eval(`local SW = ns.GetModule("SwingTimer") local out = {}
  for id = 0, 2 do local r = SW.rows[id] out[id + 1] = { r:IsShown(), r:GetValue(), select(2, r:GetMinMaxValues()), r.time:GetText() } end
  return out`);

it("swing timer: a row per hand, from the client's own swings", () => {
  const addon = loggedIn(UNITS_ENV + SWING_ENV);
  expect(swings(addon).map((r) => r[0]), "nothing shows before you swing").toEqual([false, false, false]);
  addon.fire("PLAYER_SWING", 2.6, 0);
  addon.fire("PLAYER_SWING", 1.4, 1);
  expect(swings(addon).slice(0, 2), "main hand and off hand start empty, timed by the client").toEqual([[true, 0, 2.6, "2.6"], [true, 0, 1.4, "1.4"]]);
  addon.eval("__wfgStub.advance(1)");
  expect(swings(addon)[0], "a second later the main hand has filled that much").toEqual([true, 1, 2.6, "1.6"]);
  addon.eval("__wfgStub.advance(0.5)");
  expect(swings(addon)[1][0], "the off hand hides once its swing lands").toBe(false);
  addon.fire("PLAYER_SWING", { __secret: true }, 0);
  addon.fire("PLAYER_SWING", 0, 0);
  addon.fire("PLAYER_SWING", 2, 7);
  expect(swings(addon)[0][1], "a hidden or empty length, or an unknown hand, changes nothing").toBe(1.5);
  addon.eval("__wfgStub.advance(2)");
  expect([swings(addon)[0][0], addon.eval('return ns.ticker.vgJobs["swing timer"] == nil')], "once every swing has landed the timer stops").toEqual([false, true]);
  addon.fire("PLAYER_SWING", 2, 2);
  addon.fire("PLAYER_DEAD");
  expect(swings(addon)[2][0], "dying clears the rows").toBe(false);
});

it("swing timer: a weapon swap restarts a swing under way at the new weapon's speed", () => {
  // TEST-ONLY weapon speeds: main hand, off hand, ranged.
  const addon = loggedIn(UNITS_ENV + SWING_ENV + "__speeds = { 2.6, 1.4 } UnitAttackSpeed = function() return unpack(__speeds) end");
  addon.fire("PLAYER_SWING", 2.6, 0);
  addon.fire("PLAYER_SWING", 1.4, 1);
  addon.eval("__wfgStub.advance(1) __speeds = { 3.8 }");
  addon.fire("WEAPON_SLOT_CHANGED");
  const after = swings(addon);
  expect(after[0], "the main hand starts over, timed by the new two-hander (as the game's own swing timer does)").toEqual([true, 0, 3.8, "3.8"]);
  expect(after[1][0], "the off hand, now empty, stops").toBe(false);
  expect(after[2][0], "a hand that wasn't swinging stays hidden").toBe(false);
  addon.eval("__speeds = { { __secret = true } }");
  addon.fire("WEAPON_SLOT_CHANGED");
  expect(swings(addon)[0][0], "a speed the client hides: no guess, the row stops").toBe(false);
});

// A swing login on the client's own range model (scripts/lib/wow-world.lua), not SWING_ENV's empty C_SwingTimer,
// with the target out of the main hand's reach.
const RANGE_ENV = UNITS_ENV + SWING_ENV.replace("C_SwingTimer = {}", "") + "__wfgWorld.swingRange = { [0] = false } UnitAttackSpeed = function() return 2.6 end";
// Each swing row's opacity, main hand first.
const swingAlphas = (addon) => addon.eval(`local SW = ns.GetModule("SwingTimer") return { SW.rows[0]:GetAlpha(), SW.rows[1]:GetAlpha(), SW.rows[2]:GetAlpha() }`);

it("swing timer: at login it asks for every hand's reach and dims the one out of reach", () => {
  const addon = loggedIn(RANGE_ENV);
  expect(addon.eval("local c = __wfgWorld.swingRangeChecks return { c[0], c[1], c[2] }"), "it asks the client to report every hand's reach").toEqual([true, true, true]);
  expect(unitEvents(addon, "PLAYER_SWING_RANGE_UPDATE").plain, "it hears the client's range event").toBe(1);
  expect(swingAlphas(addon), "only the main hand, which the client reports out of reach, dims to 0.4; the others stay full because no check for them is not out of range").toEqual([0.4, 1, 1]);
});

it("swing timer: the client's range event dims and restores a row", () => {
  const addon = loggedIn(RANGE_ENV);
  addon.fire("PLAYER_SWING_RANGE_UPDATE", 0, true, true);
  expect(swingAlphas(addon)[0], "stepping in brings it back").toBe(1);
  addon.fire("PLAYER_SWING_RANGE_UPDATE", 0, false, true);
  addon.fire("PLAYER_SWING_RANGE_UPDATE", 1, false, false);
  expect(swingAlphas(addon).slice(0, 2), "out again dims it; an answer with no check made does not").toEqual([0.4, 1]);
  addon.fire("PLAYER_SWING_RANGE_UPDATE", 0, { __secret: true }, true);
  addon.fire("PLAYER_SWING_RANGE_UPDATE", 7, false, true);
  expect(swingAlphas(addon)[0], "a hidden answer counts as in reach, and an unknown hand changes nothing").toBe(1);
});

it("swing timer: a new target reads the reach, and a weapon swap asks for the checks again", () => {
  const addon = loggedIn(RANGE_ENV);
  addon.eval("__wfgWorld.swingRange = {} __wfgWorld.swingRangeChecks = {}");
  addon.fire("PLAYER_TARGET_CHANGED");
  expect([swingAlphas(addon)[0], addon.eval("return __wfgWorld.swingRangeChecks[0]")], "no target to check (nil): never dim, and no new ask").toEqual([1, null]);
  addon.eval("__wfgWorld.swingRange = { [0] = false }");
  addon.fire("WEAPON_SLOT_CHANGED");
  expect([swingAlphas(addon)[0], addon.eval("return __wfgWorld.swingRangeChecks[0]")], "a weapon swap asks again and reads the reach now").toEqual([0.4, true]);
});

it("swing timer: a client without the range calls keeps rows at full strength and hears no range event", () => {
  const addon = loggedIn(UNITS_ENV + SWING_ENV);
  expect(addon.eval("return ns.GetModule('SwingTimer').rows[0]:GetAlpha()"), "full strength").toBe(1);
  expect(unitEvents(addon, "PLAYER_SWING_RANGE_UPDATE").plain, "the event isn't asked for").toBe(0);
});

it("swing timer: who sees it", () => {
  // Whether a login with this setup and these saved settings builds the swing rows.
  const wanted = (env, saved) => loggedIn(UNITS_ENV + env, saved ? { savedVariables: saved } : undefined).eval("return ns.GetModule('SwingTimer').rows ~= nil");
  expect(wanted(SWING_ENV.replace("WARRIOR", "MAGE")), "a mage doesn't, by default").toBe(false);
  for (const cls of ["PALADIN", "SHAMAN", "DRUID"]) expect(wanted(SWING_ENV.replace("WARRIOR", cls)), `a ${cls.toLowerCase()} does: they swing too`).toBe(true);
  expect(wanted(SWING_ENV.replace("WARRIOR", "MAGE"), "VanguardDB.profiles = { Default = { SwingTimer = { show = 'always' } } }"), "unless it's set to always").toBe(true);
  expect(wanted(SWING_ENV, "VanguardDB.profiles = { Default = { SwingTimer = { show = 'never' } } }"), "never is never").toBe(false);
  expect(wanted(SWING_ENV.replace('"WARRIOR"', '{ __secret = true }')), "a hidden class: no timer").toBe(false);
  expect(wanted(SWING_ENV.replace("C_SwingTimer = {}", "C_SwingTimer = nil")), "a client without swings: no timer").toBe(false);
  expect(wanted(SWING_ENV + "Enum.PlayerSwingType = nil"), "or without swing types").toBe(false);
  const partial = loggedIn(UNITS_ENV + SWING_ENV + "Enum.PlayerSwingType = { MainHand = 0 }");
  expect(partial.eval("local n = 0 for _ in pairs(ns.GetModule('SwingTimer').rows) do n = n + 1 end return n"), "a row only for each hand the client names").toBe(1);
  const addon = loggedIn(UNITS_ENV + SWING_ENV + CLICK_LUA);
  addon.slash("");
  addon.eval('__click("Unit frames")');
  expect(addon.eval('return __click("Swing timer") and VanguardDB.profiles.Default.SwingTimer.show'), "the switch is on the page").toBe("always");
});

// TEST-ONLY the game's own swing bars (Blizzard_SwingTimer.xml): background and frame art, a fill
// with its two labels and the label's shadow, and the range look that sets the art's alpha again.
const GAME_SWING_ENV = `
  for _, hand in ipairs({ "MainHand", "OffHand", "Ranged" }) do
    local f = CreateFrame("Frame", "SwingTimer" .. hand .. "Frame", UIParent)
    f.Background, f.Border = f:CreateTexture(nil, "BACKGROUND"), f:CreateTexture(nil, "BACKGROUND")
    f.StatusBar = CreateFrame("StatusBar", nil, f)
    f.StatusBar.TypeLabelShadow = f.StatusBar:CreateTexture(nil, "OVERLAY")
    f.StatusBar.TypeLabel, f.StatusBar.TimeLabel = f.StatusBar:CreateFontString(nil, "OVERLAY"), f.StatusBar:CreateFontString(nil, "OVERLAY")
    f.ApplyRangePresentation = function(self) self.Background:SetAlpha(0.4) self.Border:SetAlpha(0.4) end
    f:RegisterEvent("PLAYER_ENTERING_WORLD")
  end
`;

// One game swing bar as drawn: art alphas, fill texture and color, label font, shadow shown, panel.
const gameSwing = (addon, hand) => addon.eval(`local f = SwingTimer${hand}Frame local bar = f.StatusBar
  return { bg = f.Background.__alpha, border = f.Border.__alpha, texture = bar:GetStatusBarTexture() and bar:GetStatusBarTexture().__texture,
    color = bar.__barColor, font = bar.TimeLabel:GetFont() == ns.Theme.Font(), shadow = bar.TypeLabelShadow:IsShown(), painted = ns.Theme.PaintedCount() }`);

it("swing timer: the game's own bars are put away while Vanguard's is on, out of combat", () => {
  const addon = loggedIn(UNITS_ENV + SWING_ENV + GAME_SWING_ENV);
  expect(["MainHand", "OffHand", "Ranged"].map((h) => putAway(addon, `SwingTimer${h}Frame`)), "all three hidden, as the game's unit frames are").toEqual([true, true, true]);
  expect(addon.eval("return SwingTimerMainHandFrame:IsEventRegistered('PLAYER_ENTERING_WORLD') or ns.FrameState('vgSkinned')[SwingTimerMainHandFrame] == true"), "no events, and not dressed").toBe(false);
  const fight = createAddon({ savedVariables: SETUP_DONE });
  fight.eval(UNITS_ENV + SWING_ENV + GAME_SWING_ENV);
  setCombat(fight, true);
  fight.login();
  expect(putAway(fight, "SwingTimerMainHandFrame"), "in a fight they wait").toBe(false);
  fight.fire("PLAYER_SWING", 2.6, 0);
  expect(fight.eval("return { SwingTimerMainHandFrame:GetAlpha(), SwingTimerOffHandFrame:GetAlpha(), SwingTimerRangedFrame:GetAlpha() }"), "H75-e-1 but they are clear at once, so only Vanguard's is drawn").toEqual([0, 0, 0]);
  setCombat(fight, false);
  expect(putAway(fight, "SwingTimerMainHandFrame"), "and go when it ends").toBe(true);
  expect(fight.eval("return #ns.errors"), "nothing errors").toBe(0);
});

it("swing timer: with Vanguard's off, the game's own bars are drawn in the theme", () => {
  const addon = loggedIn(UNITS_ENV + SWING_ENV + GAME_SWING_ENV, { savedVariables: "VanguardDB.profiles = { Default = { SwingTimer = { show = 'never' } } }" });
  const main = gameSwing(addon, "MainHand");
  expect([main.bg, main.border, main.texture, main.font, main.shadow], "art faded, the theme's bar and font, the label's shadow gone").toEqual([0, 0, addon.eval("return ns.Theme.BarTexture()"), true, false]);
  expect(isTok(addon, main.color, "accent") && isTok(addon, gameSwing(addon, "OffHand").color, "text2") && isTok(addon, gameSwing(addon, "Ranged").color, "focus"), "each hand in its row's color, as Vanguard's rows").toBe(true);
  expect(putAway(addon, "SwingTimerMainHandFrame"), "the game's bars stay the game's").toBe(false);
  addon.eval("SwingTimerMainHandFrame:ApplyRangePresentation() SwingTimerMainHandFrame:Hide() SwingTimerMainHandFrame:Show()");
  const again = gameSwing(addon, "MainHand");
  expect([again.bg, again.border, again.painted], "the range look and a second show fade the art again, painting nothing more").toEqual([0, 0, main.painted]);
  const bare = loggedIn(UNITS_ENV + SWING_ENV + 'CreateFrame("Frame", "SwingTimerMainHandFrame", UIParent) SwingTimerOffHandFrame = CreateFrame("Frame", nil, UIParent) SwingTimerOffHandFrame.StatusBar = CreateFrame("StatusBar", nil, SwingTimerOffHandFrame)', { savedVariables: "VanguardDB.profiles = { Default = { SwingTimer = { show = 'never' } } }" });
  expect([bare.eval("return ns.FrameState('vgSkinned')[SwingTimerMainHandFrame] == nil and ns.FrameState('vgSkinned')[SwingTimerOffHandFrame]"), bare.eval("return #ns.errors")], "a bar without its fill is left alone; one without labels, art or range look is still dressed").toEqual([true, 0]);
  expect(loggedIn(UNITS_ENV, { savedVariables: "VanguardDB.profiles = { Default = { SwingTimer = { show = 'never' } } }" }).eval("return #ns.errors"), "a client without the game's swing timer loads cleanly").toBe(0);
});

// TEST-ONLY threat and pet: threat on the target and your pet's mood.
const EXTRAS_ENV = `
  __threatInfo = { false, 0, 42 }
  UnitDetailedThreatSituation = function(a, b) return __threatInfo[1], __threatInfo[2], __threatInfo[3], 0, 0 end
  __happy = 3
  GetPetHappiness = function() return __happy, 0, 0 end
  __grouped = true
  IsInGroup = function() return __grouped end
`;

it("threat on your target and your pet's happiness", () => {
  const addon = loggedIn(UNITS_ENV + EXTRAS_ENV + CLICK_LUA);
  // The threat text above the target frame: its text and color.
  const threat = () => addon.eval("local UX, UF = ns.GetModule('UnitExtras'), ns.GetModule('UnitFrames') return { UX.threat:GetText(), UX.threat.__textColor, select(2, UX.threat:GetPoint()) == UF.Crown(Vanguard_target) }");
  expect(threat(), "under aggro, your share shows above the target frame in the secondary color").toEqual(["42%", tok(addon, "text2"), true]);
  addon.eval("__threatInfo = { true, 3, 100 }");
  addon.fire("UNIT_THREAT_SITUATION_UPDATE", "player");
  expect(threat().slice(0, 2), "with aggro it turns the threat color").toEqual(["100%", tok(addon, "threat3")]);
  addon.eval("__threatInfo = { false, 7, 99.6 }");
  addon.fire("UNIT_THREAT_LIST_UPDATE", "target");
  expect(threat().slice(0, 2), "rounded, and the color caps at the top threat color").toEqual(["100%", tok(addon, "threat3")]);
  for (const info of ["{ false, { __secret = true }, 50 }", "{ false, 0, 0 }", "{ nil, nil, nil }"]) {
    addon.eval(`__threatInfo = ${info}`);
    addon.fire("PLAYER_TARGET_CHANGED");
    expect(threat()[0], `no threat to show (${info}): the text clears`).toBe("");
  }
  // The pet's mood glyph: shown, its color, its glyph.
  const dot = () => addon.eval("local d = ns.GetModule('UnitExtras').happy return { d:IsShown(), d.__vertexColor, (d.__texture or ''):match('[^\\\\]+$') }");
  expect(dot(), "a happy pet gets a check in the good color").toEqual([true, tok(addon, "good"), "Check"]);
  addon.eval("__happy = 2");
  addon.fire("UNIT_HAPPINESS", "pet");
  expect(dot(), "a content one, a triangle in warn").toEqual([true, tok(addon, "warn"), "Warn"]);
  addon.eval("__happy = 1");
  addon.fire("UNIT_HAPPINESS", "pet");
  expect(dot(), "an unhappy one, a cross in bad").toEqual([true, tok(addon, "bad"), "Close"]);
  addon.eval("__happy = nil");
  addon.fire("UNIT_PET", "player");
  expect(dot()[0], "no pet with moods: no dot").toBe(false);
  addon.eval("GetPetHappiness = nil");
  expect(addon.eval("return ns.GetModule('UnitExtras').Happiness()"), "a client without moods has none").toBe(null);
  addon.slash("");
  addon.eval('__click("Unit frames")');
  expect(addon.eval('return __click("Your threat on your target") and VanguardDB.profiles.Default.UnitExtras.threat'), "the threat switch is on the page").toBe(false);
  expect(addon.eval('return __click("happiness") and VanguardDB.profiles.Default.UnitExtras.happiness'), "and the pet's").toBe(false);
});

it("the pet's health text stays clear of its mood glyph after the frames are laid out again", () => {
  const addon = loggedIn(UNITS_ENV + EXTRAS_ENV);
  // Where the pet's health text ends: its anchor point and how far in from the health bar's end.
  const end = () => addon.eval("local p, _, rp, x = Vanguard_pet.healthText:GetPoint(1) return { p, rp, x }");
  const built = end();
  expect(built, "the number ends left of the glyph").toEqual(["RIGHT", "RIGHT", -17]);
  addon.eval("ns.GetModule('UnitFrames').ApplyLook()");
  expect(end(), "a look change keeps that room").toEqual(built);
  addon.eval("ns.GetModule('UnitFrames').ApplySizes()");
  expect([end(), addon.eval("return #ns.errors")], "and so does a size or scale change").toEqual([built, 0]);
});

it("a creature someone else tagged is grey on the unit frames, as on the game's frames", () => {
  const addon = loggedIn(UNITS_ENV + `__tapped = { target = true }
    UnitIsTapDenied = function(unit) return __tapped[unit] end
    UnitPlayerControlled = function(unit) return __units[unit] and __units[unit].controlled end`);
  expect(isTok(addon, ufState(addon, "target").color, "tapped"), "another player's mob is grey").toBe(true);
  addon.eval("__tapped.target = false");
  addon.fire("UNIT_FACTION", "target");
  expect(isTok(addon, ufState(addon, "target").color, "hostile"), "let go, it is red again on the faction change the game re-greys on").toBe(true);
  addon.eval("__tapped.target = true __units.target.controlled = true");
  addon.fire("UNIT_FACTION", "target");
  expect(isTok(addon, ufState(addon, "target").color, "hostile"), "a player's pet or demon is never tagged").toBe(true);
  addon.eval("__units.target.controlled = nil __tapped.target = { __secret = true }");
  addon.fire("UNIT_FACTION", "target");
  expect(isTok(addon, ufState(addon, "target").color, "hostile"), "a hidden answer counts as untagged").toBe(true);
  addon.eval("__tapped.player = true");
  expect(ufState(addon, "player").color[0], "players keep their class color").toBe(0.25);
});

it("a released player reads Ghost and a feigning hunter reads alive", () => {
  const addon = loggedIn(UNITS_ENV + `UnitIsGhost = function(unit) return __units[unit].ghost end
    UnitIsFeignDeath = function(unit) return __units[unit].feign end`, NO_RAID);
  // The party frame's health text.
  const text = () => ufState(addon, "party1").text;
  expect(text(), "dead and not released: Dead").toBe("Dead");
  addon.eval("__units.party1.ghost = true");
  addon.fire("UNIT_HEALTH", "party1");
  expect(text(), "released: Ghost").toBe("Ghost");
  addon.eval("__units.party1.ghost = { __secret = true }");
  addon.fire("UNIT_HEALTH", "party1");
  expect(text(), "a hidden ghost answer: Dead").toBe("Dead");
  addon.eval("__units.party1.ghost = nil __units.party1.feign = true");
  addon.fire("UNIT_HEALTH", "party1");
  expect(text(), "feigning (the client calls it dead): the health shows").toBe("0%");
});

it("an offline or dead unit's health bar goes dark, an online one keeps its class colour", () => {
  const addon = loggedIn(UNITS_ENV + "__units.party1.dead = nil __units.party1.hp = 500 UnitIsConnected = function(unit) return unit ~= 'party1' end", NO_RAID);
  // The party frame's health bar colour.
  const color = () => ufState(addon, "party1").color;
  expect(isTok(addon, color(), "darkBar"), "offline: the dark bar").toBe(true);
  addon.eval("UnitIsConnected = function() return true end");
  addon.fire("UNIT_CONNECTION", "party1");
  expect(color()[0], "back online: the rogue's colour").toBe(1);
  addon.eval("__units.party1.dead = true");
  addon.fire("UNIT_HEALTH", "party1");
  expect(isTok(addon, color(), "darkBar"), "dead: the dark bar").toBe(true);
});

it("a raid target icon sits on every unit frame's top edge, following the Raid target icons switch", () => {
  const addon = loggedIn(CLICK_LUA + UNITS_ENV + "__marks = { target = 8, party1 = 1 } GetRaidTargetIndex = function(unit) return __marks[unit] end", NO_RAID);
  // The raid icon on a unit frame: shown, its sheet cell, and where it sits.
  const icon = (key) => addon.eval(`local t = Vanguard_${key}.raidIcon local p, rel, rp = t:GetPoint()
    return { t:IsShown(), t:IsShown() and t.__texCoord or false, p, rel == Vanguard_${key}, rp }`);
  expect(icon("target"), "skull on the target: the last cell, beside its name plate's outer end (the dress)").toEqual([true, [0.75, 1, 0.25, 0.5], "LEFT", false, "RIGHT"]);
  expect(icon("party1").slice(0, 2), "star on a party member").toEqual([true, [0, 0.25, 0, 0.25]]);
  expect(icon("player")[0], "no mark: none").toBe(false);
  addon.eval("__marks = { player = 2, target = { __secret = true } }");
  addon.fire("RAID_TARGET_UPDATE");
  expect([icon("player")[0], icon("target")[0], icon("party1")[0]], "a new mark shows at once, a hidden one shows nothing, a cleared one goes").toEqual([true, false, false]);
  addon.eval('__units.targettarget = { name = "TEST-ONLY ToT", hp = 1, maxhp = 2, power = 0, maxpower = 0, ptype = "MANA" } __marks.targettarget = 3');
  addon.update(0.25);
  expect(icon("targettarget")[0], "the target of target's mark follows its timer").toBe(true);
  addon.slash("");
  addon.eval('ns.Options.Show("raid") __click("Raid target icons")');
  expect([addon.eval("return ns.Settings('RaidStatus').raidIcons"), icon("player")[0]], "the switch on the Raid frames page, off: no marks, at once").toEqual([false, false]);
});

it("a raid target icon on a short frame (target of target, pet) is lifted so its bottom clears the name; boss frames keep it centred", () => {
  const addon = loggedIn(CLICK_LUA + UNITS_ENV, NO_RAID);
  // A frame's raid icon: how far its centre sits above the frame's top, and whether its bottom clears the name's top.
  const icon = (key) => addon.eval(`local f = Vanguard_${key} local _, _, _, _, y = f.raidIcon:GetPoint()
    local nameTop = (f.health:GetTop() + f.health:GetBottom()) / 2 + f.name:GetLineHeight() / 2
    return { y, f:GetTop() + y - f.raidIcon:GetHeight() / 2 >= nameTop - 0.01 }`);
  expect([icon("target")[0], icon("focus")[0]], "the 36 tall target and 30 tall focus: centred on their top edge").toEqual([0, 0]);
  for (const key of ["targettarget", "pet"]) {
    const [lift, clear] = icon(key);
    expect([lift > 0, clear], `${key}: lifted, its bottom over the name`).toEqual([true, true]);
  }
  // Boss frames stack 6 apart: a lifted mark would cover the power bar of the frame above (B4-3).
  expect(["boss1", "boss2", "boss5"].map((key) => icon(key)[0]), "boss frames keep the mark centred on their top edge").toEqual([0, 0, 0]);
});
it("threat is quiet solo: it shows in a group or with a pet", () => {
  const addon = loggedIn(UNITS_ENV + EXTRAS_ENV + "__grouped = false");
  // The threat text above the target frame.
  const threat = () => addon.eval("return ns.GetModule('UnitExtras').threat:GetText()");
  expect(threat(), "solo with no pet, every mob is on you at 100%: nothing shows").toBe("");
  addon.eval('__units.pet = { name = "TEST-ONLY Wolf", hp = 1, maxhp = 1, power = 0, maxpower = 0, ptype = "FOCUS" }');
  addon.fire("UNIT_PET", "player");
  expect(threat(), "a pet can pull aggro off you: it shows").toBe("42%");
  addon.eval("__units.pet = nil __grouped = true");
  addon.fire("GROUP_ROSTER_UPDATE");
  expect(threat(), "so can a group").toBe("42%");
  addon.eval("__grouped = { __secret = true }");
  addon.fire("GROUP_ROSTER_UPDATE");
  expect(threat(), "a hidden answer counts as solo").toBe("");
});

// The tooltip's owner, unit, shown state and lines, after hovering (or leaving) a unit frame.
const hover = (addon, key, script = "OnEnter") => addon.eval(`
  local f = Vanguard_${key}
  f:GetScript("${script}")(f)
  local lines = {}
  for i, l in ipairs(GameTooltip.__lines or {}) do lines[i] = l.text end
  return { owned = GameTooltip:GetOwner() == f, unit = GameTooltip.__unit, shown = GameTooltip:IsShown(), lines = lines }`);

it("hovering a unit frame shows its unit's tooltip, as the game's frames do", () => {
  const addon = loggedIn(UNITS_ENV + EXTRAS_ENV, NO_RAID);
  for (const key of ["player", "target", "party1"]) {
    const t = hover(addon, key);
    expect([t.owned, t.unit, t.shown], `${key}: the frame owns the tooltip, showing its unit`).toEqual([true, key, true]);
  }
  expect(addon.eval("return Vanguard_target.UpdateTooltip ~= nil"), "the tooltip can keep it fresh while the mouse stays").toBe(true);
  hover(addon, "target");
  expect(hover(addon, "target", "OnLeave").shown, "leaving hides it").toBe(false);
  hover(addon, "player");
  addon.eval("GameTooltip:SetOwner(UIParent)");
  expect(hover(addon, "target", "OnLeave").shown, "but a tooltip something else took over is left alone").toBe(true);
  addon.eval("GameTooltip:Hide() GameTooltip.IsForbidden = function() return true end");
  const forbidden = hover(addon, "target");
  expect(forbidden.shown, "a forbidden tooltip is never touched").toBe(false);
  expect(hover(addon, "target", "OnLeave").shown, "on leave either").toBe(false);
});

it("the pet frame's tooltip adds your hunter pet's mood", () => {
  const addon = loggedIn(UNITS_ENV + EXTRAS_ENV + `__units.pet = { name = "TEST-ONLY Wolf", hp = 1, maxhp = 1, power = 0, maxpower = 0, ptype = "FOCUS" }
    GetPetHappiness = function() return __happy, __damage, 0 end __damage = 125`);
  // The pet tooltip's lines and the mood line's red.
  const pet = () => addon.eval(`Vanguard_pet:GetScript("OnEnter")(Vanguard_pet)
    local lines = GameTooltip.__lines return { lines[1].text, lines[2] and lines[2].text or false, lines[2] and lines[2].r or false }`);
  expect(pet(), "a happy pet: its mood and the damage it gives, in the good color").toEqual(["TEST-ONLY Wolf", "Happy: 125% damage", addon.eval("return (ns.Theme.RGB('good'))")]);
  addon.eval("__happy, __damage = 1, { __secret = true }");
  expect(pet().slice(0, 2), "a hidden damage figure leaves just the mood").toEqual(["TEST-ONLY Wolf", "Unhappy"]);
  addon.eval("__happy = nil");
  expect(pet()[1], "a pet without moods: no line").toBe(false);
  addon.eval("ns.GetModule('Tooltips').settings.hideInCombat = true __wfgStub.inCombat = true __happy = 3");
  addon.eval("GameTooltip.SetUnit = function(self, unit) self.__lines = { { text = unit } } self:Hide() end");
  expect([pet()[1], addon.eval("return GameTooltip:IsShown()")], "a tooltip hidden for the fight stays hidden, with no line added").toEqual([false, false]);
});

it("a unit tooltip whose shown state the client hides gets no extra line and raises nothing", () => {
  const addon = loggedIn(UNITS_ENV + EXTRAS_ENV + `__units.pet = { name = "TEST-ONLY Wolf", hp = 1, maxhp = 1, power = 0, maxpower = 0, ptype = "FOCUS" }
    GetPetHappiness = function() return __happy, 125, 0 end`);
  addon.eval("GameTooltip.IsShown = function() return __wfgStub.world.secret(true) end");
  const lines = addon.eval("Vanguard_pet:GetScript('OnEnter')(Vanguard_pet) return #GameTooltip.__lines");
  expect([lines, addon.eval("return #ns.errors")], "a hidden answer counts as not shown: the unit's own line alone").toEqual([1, 0]);
});

it("unit events: combo points, the druid's mana, power ticks and threat ask the client for your own units only", () => {
  const addon = loggedIn(UNITS_ENV + EXTRAS_ENV + TICKS_ENV + `__units.player.class = "DRUID" __cp = 2
    GetComboPoints = function() return __cp end`, { savedVariables: NO_RAID.savedVariables + moduleOn("WatchList") });
  // Who hears the event (see unitEvents).
  const heard = (event) => unitEvents(addon, event);
  const frameUnits = ["boss1", "boss2", "boss3", "boss4", "boss5", "focus", "focustarget", "party1", "party2", "party3", "party4", "pet", "player", "target", "targettarget"];
  // The unit frames' subscriptions (one per frame, for its unit) sorted in with `own`, as unitEvents lists them.
  const withFrames = (...own) => [...frameUnits, ...own].sort().join(" ");
  expect(heard("UNIT_HEALTH"), "the unit frames: one subscription per frame, for its own unit, and the low-health cue's for the player").toEqual({ subs: withFrames("player"), plain: 0 });
  expect(heard("UNIT_POWER_UPDATE"), "combo points and the mana bar: your power only, nothing takes every unit's").toEqual({ subs: withFrames("player", "player"), plain: 0 });
  expect(heard("UNIT_POWER_FREQUENT"), "the energy tick too").toEqual({ subs: "player player player", plain: 0 });
  expect(heard("UNIT_MAXPOWER")).toEqual({ subs: withFrames("player", "player"), plain: 0 });
  expect(heard("UNIT_DISPLAYPOWER"), "a form's power type: the mana bar and the spark").toEqual({ subs: withFrames("player", "player"), plain: 0 });
  expect(heard("UNIT_SPELLCAST_SUCCEEDED"), "the five-second rule, the craft queue, Map layers' finds and the Watch list's cooldowns: your casts").toEqual({ subs: "player player player player", plain: 0 });
  expect([heard("UNIT_THREAT_LIST_UPDATE").subs, heard("UNIT_THREAT_SITUATION_UPDATE").subs], "threat: your target's list (the threat panel, and the target frame's tag mark), and your own situation").toEqual(["target target", "player"]);
  // How many combo-point pips are lit.
  const lit = () => addon.eval('local n = 0 for _, p in ipairs(ns.GetModule("ComboPoints").pips) do if p.fill:IsShown() then n = n + 1 end end return n');
  addon.eval("__cp = 4");
  addon.fire("UNIT_POWER_UPDATE", "target", "COMBO_POINTS");
  expect(lit(), "another unit's power event repaints nothing").toBe(2);
  addon.fire("UNIT_POWER_FREQUENT", "player", "COMBO_POINTS");
  expect(lit(), "yours does").toBe(4);
});

it("threat and happiness only where the client and settings allow", () => {
  // Whether a login with this setup and these saved settings builds the threat text and the mood dot.
  const built = (env, saved) => loggedIn(UNITS_ENV + env, saved ? { savedVariables: saved } : undefined)
    .eval("local UX = ns.GetModule('UnitExtras') return { UX.threat ~= nil, UX.happy ~= nil }");
  expect(built("UnitThreatSituation = nil UnitDetailedThreatSituation = nil C_PetInfo = nil GetPetHappiness = nil"), "a client without either builds neither").toEqual([false, false]);
  expect(built(EXTRAS_ENV, "VanguardDB.profiles = { Default = { UnitExtras = { threat = false, happiness = false } } }"), "both can be switched off").toEqual([false, false]);
  expect(built(EXTRAS_ENV, "VanguardDB.profiles = { Default = { modules = { UnitFrames = false } } }"), "no unit frames, nothing to add to").toEqual([false, false]);
  expect(loggedIn(UNITS_ENV + EXTRAS_ENV).eval("return ns.GetModule('UnitExtras').Threat ~= nil"), "the module loads").toBe(true);
});

// The player frame's Calm HUD state: its state driver, the state now and its alpha (to the hundredth).
const calm = (addon, key = "player") => addon.eval(`local f = Vanguard_${key}
  return { driver = f.__states and f.__states.vgvis or "none", now = f.vgState or "none", alpha = math.floor(f:GetAlpha() * 100 + 0.5) / 100 }`);

it("Calm HUD: frames dim out of combat, come back for a fight, a hostile target or the mouse, and stay clickable", () => {
  const addon = loggedIn(UNITS_ENV + CLICK_LUA, NO_RAID);
  expect(calm(addon), "off by default: no state driver, full strength").toEqual({ driver: "none", now: "none", alpha: 1 });
  addon.slash("");
  addon.eval('__click("General") __click("Calm HUD")');
  expect(addon.eval("return VanguardDB.profiles.Default.UnitFrames.calm"), "the switch saves it").toBe(true);
  expect(calm(addon), "on: the client's state dims the frame").toEqual({ driver: "[combat] show; [harm,nodead] show; dim", now: "dim", alpha: 0.35 });
  expect(calm(addon, "focus").driver, "the focus frame dims too").toBe("[combat] show; [harm,nodead] show; dim");
  expect(addon.eval("return Vanguard_player:GetAttribute('*type1')"), "still a clickable unit button").toBe("target");
  addon.eval("local f = Vanguard_player f:GetScript('OnEnter')(f)");
  expect(calm(addon).alpha, "under the mouse it is at full strength").toBe(1);
  addon.eval("local f = Vanguard_player f:GetScript('OnLeave')(f)");
  expect(calm(addon).alpha, "and dims again when the mouse leaves").toBe(0.35);
  addon.eval('Vanguard_player:SetAttribute("state-vgvis", "show")');
  expect(calm(addon).alpha, "a fight or a hostile target: the client says show").toBe(1);
  addon.eval('Vanguard_player:SetAttribute("state-vgvis", "dim")');
  setCombat(addon, true);
  addon.eval('__click("Calm HUD")');
  expect(calm(addon).driver, "switching it off in combat waits").toBe("[combat] show; [harm,nodead] show; dim");
  setCombat(addon, false);
  expect(calm(addon), "and brings the frame back when the fight ends").toEqual({ driver: "show", now: "show", alpha: 1 });
});

it("Calm HUD: setup's comfort step and the situations offer it", () => {
  const addon = loggedIn(UNITS_ENV, NO_RAID);
  addon.eval("ns.Setup.Open() ns.Setup.Next() ns.Setup.Next() ns.Setup.Next()");
  expect(addon.eval("return Vanguard_Setup.pages.comfort.rows[3].spec.key == 'calm' and ns.Setup.Calm()"), "the comfort step has the switch, off").toBe(false);
  addon.eval("local r = Vanguard_Setup.pages.comfort.rows[3] r:GetScript('OnClick')(r) ns.Setup.Next()");
  expect(addon.eval("return ns.Setup.Calm()") && calm(addon).alpha === 0.35, "turning it on there and leaving the step dims the frames").toBe(true);
  expect(addon.eval('return VanguardDB.profiles["Default backup"] ~= nil'), "after the usual backup").toBe(true);
  expect(addon.eval('return ns.GetModule("Situations").Holds("UnitFrames", "calm")'), "a situation can hold it").toBe(true);
});

// The Versus deck as drawn: shown, its two anchors, the crest's anchor, and whether the target's bars fill from the right.
const deck = (addon) => addon.eval(`local d, t = ns.GetModule("UnitFrames").deck, Vanguard_target
  local fills = t.health:GetReverseFill() and t.power:GetReverseFill()
  if not d then return { shown = false, fills = fills } end
  return { shown = d:IsShown(), left = d.__points.TOPLEFT.rel == Vanguard_player, right = d.__points.BOTTOMRIGHT.rel == Vanguard_target,
    crest = d.crest.__points.CENTER.relPoint, strata = d.__strata, fills = fills }`);

// How many shown corner pieces of an art a frame has, and the art of each mask on a texture by corner (TEST-ONLY reads).
const corners = (addon, name, art) => addon.eval(`local n = 0 for _, r in ipairs({ ${name}:GetRegions() }) do if tostring(r.__texture):find("${art}") and r:IsShown() then n = n + 1 end end return n`);
const maskArt = (addon, region) => addon.eval(`local out = {} for i, m in ipairs(${region}.__masks or {}) do out[i] = next(m.__points) .. " " .. tostring(m.__texture):match("[^\\\\]+$") end table.sort(out) return out`);

// Clicks the Versus deck switch on the Unit frames page (setup, open on this account, has a Versus deck layout too).
const DECK_SWITCH = `for _, w in ipairs(__wfgStub.frames) do
  if w.source and w.source[2] == "Versus deck" and ns.Options.RevealRow(w) then w.__scripts.OnClick(w, "LeftButton") end end`;

it("Versus deck: one rounded panel behind the player and target, the crest at the seam, the target's bars mirrored", () => {
  // On the Plain HUD look: the shield corners this test watches are Plain's cuts (Shield's points are hudlook.test.mjs's).
  const addon = loggedIn(UNITS_ENV + CLICK_LUA, { savedVariables: 'VanguardDB = { profiles = { Default = { modules = { RaidFrames = false }, theme = { hudLook = "plain" } } } }' });
  expect(deck(addon), "off by default: no panel, bars fill from the left").toEqual({ shown: false, fills: false });
  addon.slash("");
  addon.eval(`__click("Unit frames") ${DECK_SWITCH}`);
  expect(addon.eval("return VanguardDB.profiles.Default.UnitFrames.deck"), "the switch saves it").toBe(true);
  expect(deck(addon), "on: the panel spans both frames, under everything (background strata), the crest on its top edge, the target fills from the right")
    .toEqual({ shown: true, left: true, right: true, crest: "TOP", strata: "BACKGROUND", fills: true });
  expect(borderOf(addon, "ns.GetModule('UnitFrames').deck"), "an accent border round the panel").toEqual(tok(addon, "accent").slice(0, 3).concat(1));
  expect(["ns.GetModule('UnitFrames').deck", "Vanguard_player", "Vanguard_target"].map((f) => [corners(addon, f, "CornerLine"), corners(addon, f, "CornerCut")]), "the panel and both frames round their corners, none cut").toEqual([[4, 0], [4, 0], [4, 0]]);
  expect([maskArt(addon, "Vanguard_target.health:GetStatusBarTexture()"), maskArt(addon, "Vanguard_player.power.bg")], "their bars are rounded inside the arcs, still two masks each")
    .toEqual([["TOPLEFT CornerRoundMask", "TOPRIGHT CornerRoundMaskTR"], ["BOTTOMLEFT CornerRoundMaskBL", "BOTTOMRIGHT CornerRoundMaskBR"]]);
  expect(corners(addon, "Vanguard_focus", "CornerCutLine"), "frames outside the deck keep their shield corners").toBe(4);
  expect(addon.eval("return { select(2, Vanguard_player.name:GetFont()), select(2, Vanguard_target.healthText:GetFont()) }"), "names and health in the title size")
    .toEqual(addon.eval("return { select(2, ns.Theme.Text(UIParent:CreateFontString(), 'title'):GetFont()), select(2, ns.Theme.Text(UIParent:CreateFontString(), 'title'):GetFont()) }"));
  addon.eval('__click("General") __click("Calm HUD") __click("Unit frames")');
  expect(addon.eval("return ns.GetModule('UnitFrames').deck.vgStateString"), "the deck dims with the Calm HUD").toBe("[combat] show; [harm,nodead] show; dim");
  setCombat(addon, true);
  addon.eval(DECK_SWITCH);
  expect(deck(addon).shown, "switching it off in combat waits").toBe(true);
  setCombat(addon, false);
  expect(deck(addon), "and takes it away when the fight ends").toMatchObject({ shown: false, fills: false });
  expect([corners(addon, "Vanguard_player", "CornerCutLine"), maskArt(addon, "Vanguard_target.health.bg")], "the two frames get their shield corners back, bars too").toEqual([4, ["TOPLEFT CornerCutMask", "TOPRIGHT CornerCutMaskTR"]]);
  expect(addon.eval("return { select(2, Vanguard_player.name:GetFont()), select(2, Vanguard_target.healthText:GetFont()) }"), "the texts back in the dress's sizes (the name on its plate)")
    .toEqual(addon.eval("return { select(2, ns.Theme.Text(UIParent:CreateFontString(), 'bannerName'):GetFont()), select(2, ns.Theme.Text(UIParent:CreateFontString(), 'hudNumber'):GetFont()) }"));
});

// The deck's top and bottom against the rows the player frame carries, as [deck top, deck bottom, row top, row bottom] (TEST-ONLY reads).
const deckAgainst = (addon, rowA, rowB) => {
  addon.slash("");
  addon.eval(`__click("Unit frames") ${DECK_SWITCH}`);
  return addon.eval(`local panel, first, second = ns.GetModule("UnitFrames").deck, ${rowA}, ${rowB}
    return { panel:GetTop(), panel:GetBottom(), first:GetTop(), first:GetBottom(), second:GetTop(), second:GetBottom() }`);
};

it("H37-5-1: the Versus deck grows to wrap a druid's mana bar and combo points, so neither lies on its border", () => {
  const addon = loggedIn(UNITS_ENV + CLICK_LUA + `__units.player.class = "DRUID" UnitPowerType = function() return 3 end
    GetComboPoints = function() return 3 end`, NO_RAID);
  const [dTop, dBottom, comboTop, , , manaBottom] = deckAgainst(addon, "ns.GetModule('ComboPoints').bar", "ns.GetModule('ClassBars').manaHolder");
  expect(dTop, "the panel's top edge clears the pips").toBeGreaterThan(comboTop);
  expect(dBottom, "the panel's bottom edge clears the mana bar").toBeLessThan(manaBottom);
  expect(addon.eval("return ns.GetModule('UnitFrames').deck.__points.BOTTOMRIGHT.rel == Vanguard_target"), "still anchored to the target").toBe(true);
});

it("H37-5-1: the deck wraps a shaman's totem row, and a row built after the deck moves the live panel", () => {
  const addon = loggedIn(UNITS_ENV + CLICK_LUA + TOTEMS_ENV + '__units.player.class = "SHAMAN"', NO_RAID);
  const [dTop, , totemTop] = deckAgainst(addon, "ns.GetModule('ClassBars').totems", "Vanguard_player");
  expect(dTop, "the panel's top edge clears the totem cells").toBeGreaterThan(totemTop);
  const before = addon.eval("return ns.GetModule('UnitFrames').deck:GetTop()");
  addon.eval("ns.GetModule('UnitFrames').RaiseDeckReach('ClassBars', 'top', 1)");
  expect(addon.eval("return ns.GetModule('UnitFrames').deck:GetTop()"), "a smaller reach changes nothing").toBe(before);
  addon.eval("ns.GetModule('UnitFrames').RaiseDeckReach('ClassBars', 'top', 60)");
  expect(addon.eval("return ns.GetModule('UnitFrames').deck:GetTop()"), "a taller row lifts the panel").toBeGreaterThan(before);
});

// Each party frame's visibility driver and whether it has a unit watch, with `savedVariables` (UnitFrames builds them).
const partyWatch = (savedVariables) => loggedIn(UNITS_ENV, { savedVariables }).eval(`local out = {}
  for i = 1, 4 do local f = _G["Vanguard_party" .. i] out[i] = { f.__drivers and f.__drivers["state-visibility"] or false, f.__watched or false } end
  return out`);
// What partyWatch should find: each frame hides in a raid and shows while its unit exists, by one driver.
const PARTY_DRIVERS = [1, 2, 3, 4].map((i) => [`[group:raid] hide; [@party${i},exists] show; hide`, false]);

it("separate party frames hide in a raid: one visibility driver, no unit watch", () => {
  expect(partyWatch("VanguardDB.profiles = { Default = { RaidFrames = { showInParty = false } } }")).toEqual(PARTY_DRIVERS);
});

it("separate party frames hide in a raid with the raid frames module off too", () => {
  expect(partyWatch(NO_RAID.savedVariables)).toEqual(PARTY_DRIVERS);
});

// TEST-ONLY: the game's PetFrame with the UpdateShownState Edit Mode runs on exit: it moves the frame to UIParent and shows it.
const PET_SHOWN_ENV = `
function PetFrame:UpdateShownState() self:SetParent(UIParent) self:Show() end`;
it("Edit Mode closing does not bring the game's pet frame back: it is parked again", () => {
  const addon = loggedIn(UNITS_ENV + PET_SHOWN_ENV, NO_RAID);
  expect(addon.eval("return PetFrame:IsShown()"), "parked at login").toBe(false);
  addon.eval("PetFrame:UpdateShownState()");
  expect(addon.eval("return { PetFrame:IsShown(), PetFrame:GetParent() ~= UIParent }"), "the game's re-show is undone").toEqual([false, true]);
  addon.eval("ns.GetModule('UnitFrames').HideBlizzard('PetFrame') PetFrame:UpdateShownState()");
  expect(addon.eval("return PetFrame:IsShown()"), "hooking a frame twice still parks it").toBe(false);
});
// TEST-ONLY: the managed-frame system and Edit Mode giving a shown tracker back to UIParent.
it("Edit Mode re-parenting the game's objective tracker parks it again", () => {
  const addon = loggedIn(UNITS_ENV + '\nObjectiveTrackerFrame = CreateFrame("Frame", "ObjectiveTrackerFrame", UIParent)', NO_RAID);
  addon.eval("ns.GetModule('UnitFrames').HideBlizzard('ObjectiveTrackerFrame') ns.GetModule('UnitFrames').HideBlizzard('ObjectiveTrackerFrame')");
  addon.eval("ObjectiveTrackerFrame:Show() ObjectiveTrackerFrame:SetParent(UIParent)");
  expect(addon.eval("return { ObjectiveTrackerFrame:IsShown(), ObjectiveTrackerFrame:GetParent() == UIParent }"), "hidden and parked again").toEqual([false, false]);
  const plain = loggedIn(UNITS_ENV + '\nObjectiveTrackerFrame = CreateFrame("Frame", "ObjectiveTrackerFrame", UIParent)\nhooksecurefunc = nil', NO_RAID);
  expect(plain.eval("return ObjectiveTrackerFrame:IsShown()"), "no hook where hooksecurefunc is missing").toBe(false);
});
// TEST-ONLY: a listed frame that also has UpdateShownState, so keepParked hooks it first.
it("a re-parented game frame with UpdateShownState is parked again after SetParent too", () => {
  const addon = loggedIn(UNITS_ENV + '\nBothFrame = CreateFrame("Frame", "BothFrame", UIParent)\nfunction BothFrame:UpdateShownState() end', NO_RAID);
  addon.eval("ns.GetModule('UnitFrames').HideBlizzard('BothFrame')");
  addon.eval("BothFrame:Show() BothFrame:SetParent(UIParent)");
  expect(addon.eval("return { BothFrame:IsShown(), BothFrame:GetParent() == UIParent }"), "hidden and parked again").toEqual([false, false]);
});
// TEST-ONLY: the managed-frame container bringing a parked frame back in a fight, as ManagedFrameSystem.lua's UpdateFrame
// and AnimInManagedFrames do (a new parent, then alpha 1).
it("a parked game frame the game brings back in a fight stays clear until the fight ends, then is parked again", () => {
  const addon = loggedIn(UNITS_ENV, NO_RAID);
  setCombat(addon, true);
  addon.eval("PetFrame:Show() PlayerCastingBarFrame:Show() for _, f in ipairs({ PetFrame, PlayerCastingBarFrame }) do f:SetParent(UIParent) f:SetAlpha(1) end");
  // Each parked frame's alpha, whether the game re-parented it, and whether it is shown.
  const state = () => addon.eval("local out = {} for i, f in ipairs({ PetFrame, PlayerCastingBarFrame }) do out[i] = { f:GetAlpha(), f:GetParent() == UIParent, f:IsShown() } end return out");
  expect(state(), "in the fight: re-parented and shown by the game, but clear").toEqual([[0, true, true], [0, true, true]]);
  setCombat(addon, false);
  expect(state(), "after it: hidden and parked again").toEqual([[0, false, false], [0, false, false]]);
  expect(addon.eval("return #ns.errors"), "nothing raised").toBe(0);
});
it("a parked game frame without UpdateShownState, or on a client without hooksecurefunc, is left alone", () => {
  const addon = loggedIn(UNITS_ENV, NO_RAID);
  expect(addon.eval("return PetFrame.UpdateShownState"), "no method, no hook").toBe(null);
  const plain = loggedIn(UNITS_ENV + PET_SHOWN_ENV + "\nhooksecurefunc = nil", NO_RAID);
  expect(plain.eval("return PetFrame:IsShown()"), "still hidden at login").toBe(false);
});

// TEST-ONLY: who is fighting comes from __units, and what a frame's in-combat mark shows: its edge's colour token
// ("bad" in a fight, else "theme") and, on the player frame, whether the swords show and in which colour.
const FIGHT_LUA = `UnitAffectingCombat = function(unit) return __units[unit] and __units[unit].inCombat end
  function __edge(f) for _, w in ipairs(__wfgStub.frames) do
    if w.__parent == f and w.__layer == "BORDER" and w.__kind == "Texture" then
      local r, g, b = unpack(w.__vertexColor) local br, bg, bb = ns.Theme.RGB("bad")
      return (r == br and g == bg and b == bb) and "bad" or "theme" end end end
  function __fight() local s = Vanguard_player.combat
    return { __edge(Vanguard_player), s:IsShown() and "swords" or "none", __edge(Vanguard_target) } end
`;
it("in-combat mark: crossed swords and a vermilion edge on your frame from the fight's start to its end", () => {
  const addon = loggedIn(UNITS_ENV + FIGHT_LUA);
  const swords = addon.eval("local s = Vanguard_player.combat return { s.swords:GetTexture() == ns.Theme.Icon('Combat'), math.floor(s:GetWidth() + 0.5), math.floor(s.swords:GetWidth() * 100 + 0.5) / 100, select(2, s:GetPoint()) == Vanguard_player }");
  expect(swords, "the badge, 22 across (in whole pixels) with the swords icon 13.64 inside it, beside the player frame's name plate").toEqual([true, 22, 13.64, false]);
  expect(addon.eval("return __fight()"), "out of combat: the theme's edge, no swords").toEqual(["theme", "none", "theme"]);
  addon.world.combat(true);
  expect(addon.eval("return __fight()"), "the fight starts: swords and the vermilion edge on yours at once").toEqual(["bad", "swords", "theme"]);
  addon.slash("variant contrast");
  expect(addon.eval("return __fight()[1]"), "a look change mid-fight: the edge is the new variant's bad").toBe("bad");
  addon.world.combat(false);
  expect(addon.eval("return __fight()"), "it ends: both gone").toEqual(["theme", "none", "theme"]);
});
it("in-combat mark: your target's edge follows the client's answer, a hidden one counting as no", () => {
  const addon = loggedIn(UNITS_ENV + FIGHT_LUA);
  // Runs lua (who fights), sends UNIT_FLAGS for the target as the client does, and reads the target's edge.
  const look = (lua) => { addon.eval(lua); addon.fire("UNIT_FLAGS", "target"); return addon.eval("return __fight()[3]"); };
  expect(look("__units.target.inCombat = true"), "a target in a fight: the vermilion edge").toBe("bad");
  expect(look("__units.target.inCombat = { __secret = true }"), "a hidden answer: the theme's").toBe("theme");
  addon.eval("__units.target.inCombat = true");
  addon.fire("PLAYER_TARGET_CHANGED");
  expect(addon.eval("return __fight()[3]"), "a new target already fighting").toBe("bad");
  expect(look("__units.target.inCombat = false"), "out of its fight").toBe("theme");
  addon.eval("__units.player.inCombat = true");
  addon.fire("UNIT_FLAGS", "player");
  expect(addon.eval("return __fight()"), "you in combat by the client's answer, heard as UNIT_FLAGS on you").toEqual(["bad", "swords", "theme"]);
});
it("in-combat mark: the Unit frames page switches it at once, and the health text ends clear of the swords", () => {
  const addon = loggedIn(UNITS_ENV + CLICK_LUA + FIGHT_LUA + "__units.target.inCombat = true");
  addon.fire("PLAYER_TARGET_CHANGED");
  addon.world.combat(true);
  addon.slash("");
  addon.eval('__click("Unit frames")');
  addon.eval('__click("In-combat mark")');
  expect(addon.eval("return __fight()"), "off, in the fight: both marks go").toEqual(["theme", "none", "theme"]);
  expect(addon.eval("return VanguardDB.profiles.Default.UnitFrames.combatMark"), "the switch saves it").toBe(false);
  addon.eval('__click("In-combat mark")');
  expect(addon.eval("return __fight()"), "on again: back at once").toEqual(["bad", "swords", "bad"]);
  const room = addon.eval("return { select(4, Vanguard_player.healthText:GetPoint()) }");
  expect(room, "the health text ends left of the swords").toEqual([-addon.eval("return ns.GetModule('UnitFrames').CLASS_MARK_ROOM"), 0]);
});

it("H27-3-1: a difficulty-coloured level keeps its colour through a look, accent and text-size change", () => {
  const addon = loggedIn(UNITS_ENV + FOREVER_ENV + `
    UnitLevel = function(unit) return 60 end
    GetCreatureDifficultyColor = function(level) return { r = 1, g = 0.1, b = 0.1 } end`, NO_RAID);
  addon.slash("variant classic");
  addon.slash("accent jade");
  addon.eval("ns.Theme.Settings().textScale = 1.1 ns.Theme.Refresh()");
  expect(addon.eval("return Vanguard_player.level.__textColor").slice(0, 3), "still the difficulty colour, not the text colour").toEqual([1, 0.1, 0.1]);
});

it("H27-4-3: a combo point's fill is drawn in the bar texture, like the other class-resource pips", () => {
  const addon = loggedIn(UNITS_ENV + `__units.player.class = "ROGUE" GetComboPoints = function() return 3 end`, NO_RAID);
  expect(addon.eval('return ns.GetModule("ComboPoints").pips[1].fill.__texture == ns.Theme.BarTexture()'), "not the flat white").toBe(true);
});

it("H27-3-3: the Dead, Ghost and Offline words are coloured as on the raid tiles, and keep it when the Versus deck restyles the text", () => {
  const addon = loggedIn(UNITS_ENV + "__units.party1.dead = nil __units.party1.hp = 500 UnitIsConnected = function(unit) return unit ~= 'party1' end", NO_RAID);
  // The party frame's health text colour token.
  const token = () => addon.eval("return ns.Theme.ColorToken(Vanguard_party1.healthText)");
  expect(token(), "offline: the secondary text colour").toBe("text2");
  addon.eval("UnitIsConnected = function() return true end __units.party1.dead = true");
  addon.fire("UNIT_HEALTH", "party1");
  expect(token(), "dead: the bad state colour").toBe("bad");
  addon.eval("__units.party1.dead = nil");
  addon.fire("UNIT_HEALTH", "party1");
  expect(token(), "alive again: the plain text colour").toBe("text");
});

it("H27-3-3: the Versus deck's restyle of the target's text keeps the Dead and Offline colours", () => {
  const addon = loggedIn(UNITS_ENV + "__units.target.dead = true", NO_RAID);
  addon.eval("local UF = ns.GetModule('UnitFrames') UF.settings.deck = true UF.ApplyDeck()");
  // The target's health text colour token and role.
  const text = () => addon.eval("local f = Vanguard_target return { ns.Theme.ColorToken(f.healthText), f.healthText.__textRole }");
  expect(addon.eval("return ns.GetModule('UnitFrames').Decked(Vanguard_target)"), "the deck holds the target").toBe(true);
  expect(text()[0], "dead under the deck: the bad state colour").toBe("bad");
  addon.eval("__units.target.dead = nil __units.target.player = true UnitIsConnected = function() return false end");
  addon.fire("PLAYER_TARGET_CHANGED");
  expect(text()[0], "offline under the deck: the secondary text colour").toBe("text2");
});

it("H45-13-3: a short Hairline frame keeps its health line at least as tall as its power line; Plain and tall frames keep the setting", () => {
  // Each frame's health and power bar heights.
  const heights = (addon) => addon.eval("local o = {} for _, k in ipairs({ 'pet', 'targettarget', 'player' }) do local f = _G['Vanguard_' .. k] o[k] = { f.health:GetHeight(), f.power:GetHeight() } end return o");
  const hairline = heights(loggedIn(UNITS_ENV, { savedVariables: 'VanguardDB.profiles.Default = { modules = { RaidFrames = false }, theme = { hudLook = "hairline" } }' }));
  expect(hairline.pet[0] >= hairline.pet[1], "pet: health keeps its room").toBe(true);
  expect(hairline.targettarget[0] >= hairline.targettarget[1], "target of target too").toBe(true);
  expect(hairline.pet[1] < 6, "the power line is thinner there").toBe(true);
  expect(hairline.player[1], "a 36-unit frame is unchanged").toBe(6);
  const plain = heights(loggedIn(UNITS_ENV, { savedVariables: 'VanguardDB.profiles.Default = { modules = { RaidFrames = false }, theme = { hudLook = "plain" } }' }));
  expect([plain.pet[1], plain.pet[0] > 10], "Plain: the setting and a healthy health line").toEqual([6, true]);
});

it("one unit frame that fails to paint or lay out is reported, and every other frame still does", () => {
  const addon = loggedIn(UNITS_ENV, NO_RAID);
  // The first frame with a unit that the loops reach breaks; the player frame (or the party's first, when the player is that one) must still paint.
  const watched = addon.eval(`local UF = ns.GetModule("UnitFrames") local paint, place = UF.UpdateHealth, UF.PlaceParts
    for key, f in pairs(UF.frames) do if not __broken and ns.IsTrue(UnitExists(f.unit)) then __broken = key end end
    UF.UpdateHealth = function(f) if f.key == __broken then error("TEST-ONLY broken frame") end return paint(f) end
    UF.PlaceParts = function(f) if f.key == __broken then error("TEST-ONLY broken layout") end return place(f) end
    __units.player.hp, __units.party1.hp = 500, 7
    return __broken == "player" and "party1" or "player"`);
  addon.eval('ns.GetModule("UnitFrames").Refresh() ns.GetModule("UnitFrames").ApplyLook()');
  expect(ufState(addon, watched).hp, "a frame past the broken one still paints").toBe(watched === "player" ? 500 : 7);
  expectErrors(/^unit frame refresh: eval:4: TEST-ONLY broken frame$/, /^unit frame layout: eval:5: TEST-ONLY broken layout$/);
});

// H47-5-3: with power text on, a long target name ends before the power number, on the bar's middle line.
it("the target's name stops short of the power text when it is wider than the health text", () => {
  const addon = createAddon({ textFit: true, savedVariables: SETUP_DONE + `VanguardDB.profiles.Default = { modules = { RaidFrames = false }, UnitFrames = { powerFormat = 'both', healthFormat = 'deficit' }, theme = { hudLook = "rimmed" } }` });
  addon.login();
  addon.world.setUnit("target", { name: "Grizzled Thunderhoof Matriarch-Argent Dawn", hp: 5000, maxhp: 5000, power: 12345, maxpower: 20000, ptypeName: "MANA", reaction: 2, level: 60 });
  const fit = addon.textFit("Vanguard_target").filter((x) => x.kind === "overlap");
  expect(fit, "the name does not run over the power number").toEqual([]);
  const ys = addon.eval(`local f = Vanguard_target local n = f.name:GetNumPoints() local out = {} for i = 1, n do local _, _, _, _, y = f.name:GetPoint(i) out[#out + 1] = y end return out`);
  expect(new Set(ys).size, "the name's anchors share one height").toBe(1);
});

// H47-5-104: a shield past a full bar shows the raid tiles' overshield mark on the player, target and party frames.
it("a shield past a full health bar lights the overshield mark on the unit frames, a hidden answer to its opacity", () => {
  const addon = createAddon({ savedVariables: SETUP_DONE + "VanguardDB.profiles.Default = { modules = { RaidFrames = false } }" });
  addon.eval(UNITS_ENV + HEALING_ENV);
  addon.login();
  addon.eval(`__pred.player = { max = 1000, heals = 0, shields = 150, over = true }
    __pred.target = { max = 1000, heals = 0, shields = 150, over = { __secret = true } }`);
  addon.fire("UNIT_ABSORB_AMOUNT_CHANGED", "player");
  addon.fire("UNIT_ABSORB_AMOUNT_CHANGED", "target");
  // A frame's overshield mark: shown, opacity, width, its first point and the side its fill runs from.
  const mark = (key) => addon.eval(`local m = Vanguard_${key}.overshield return { m:IsShown(), m:GetAlpha(), m:GetWidth(), (m:GetPoint(1)), ns.GetModule("UnitFrames").FillsFromRight(Vanguard_${key}) }`);
  const [shown, opacity, width, point, fromRight] = mark("player");
  expect([shown, opacity, width, point.endsWith(fromRight ? "LEFT" : "RIGHT")], "shields past a full bar: a lit mark of the raid tiles' width at the end the fill runs toward").toEqual([true, 1, 2, true]);
  expect(addon.eval("return Vanguard_target.overshield.__alphaFromBoolean ~= nil"), "a hidden answer goes to its opacity untouched").toBe(true);
  addon.eval("__pred.player.over = false");
  addon.fire("UNIT_ABSORB_AMOUNT_CHANGED", "player");
  expect(mark("player").slice(0, 2), "shields within the bar: unlit").toEqual([true, 0]);
  addon.eval("ns.GetModule('UnitFrames').settings.absorbs = false ns.GetModule('UnitFrames').ApplyPrediction()");
  expect(mark("player")[0], "shields turned off: no mark").toBe(false);
});

// A leader and PvP-flagged player of a class, a target and 3 combo points: the left and right edges of the frame, the
// two marks and the class row (the combo points, else the totems) on the Tabs look.
const statusRects = (cls) => {
  const addon = createAddon({ savedVariables: SETUP_DONE + `VanguardDB.profiles.Default = { modules = { RaidFrames = false }, theme = { hudLook = "tabs" } }` });
  addon.eval(`__wfgWorld.units.player.class = "${cls}" __wfgWorld.units.player.leader = true __wfgWorld.units.player.raidTarget = 8 UnitIsPVP = function(u) return u == "player" end`);
  addon.login();
  addon.world.setUnit("target", { name: "Boar", hp: 50, maxhp: 100, reaction: 2 });
  addon.world.setUnit("player", { combo: 3 });
  for (const event of ["PLAYER_FLAGS_CHANGED", "PARTY_LEADER_CHANGED", "RAID_TARGET_UPDATE"]) addon.fire(event, "player");
  addon.update(0.3);
  return addon.eval(`local function r(x) return { x:GetLeft(), x:GetRight() } end local CP, CB, f = ns.GetModule("ComboPoints"), ns.GetModule("ClassBars"), Vanguard_player
    return { player = r(f), leader = r(f.status.leader), pvp = r(f.status.pvp), row = r(CP.bar or CB.totems or f), icon = f.raidIcon:IsShown() and r(f.raidIcon) or false }`);
};

// H47-5-1: the status row stands on the player frame's inner top corner while a class row is built on the outer one.
it("the status marks clear the combo points and the totems on your frame; a class with no row keeps them at the outer corner", () => {
  for (const cls of ["ROGUE", "SHAMAN"]) {
    const { player, leader, pvp, row, icon } = statusRects(cls);
    expect(Math.min(leader[0], pvp[0]) >= row[1], `${cls}: the crown and the PvP tag stand past the class row's end`).toBe(true);
    expect(Math.max(leader[1], pvp[1]) <= player[1] + 0.01, `${cls}: and inside the frame's width`).toBe(true);
    expect(icon && [leader, pvp].every((m) => m[1] <= icon[0] || m[0] >= icon[1]), `${cls}: and clear of your raid target icon (H47-22-3)`).toBe(true);
  }
  const mage = statusRects("MAGE");
  expect(mage.leader[0] - mage.player[0], "no class row: the crown stays at the outer corner (a couple of units in)").toBeLessThan(5);
});

// H47-5-2: a frame too narrow for the level beside the number hides the level, so the name and the number stay readable.
it("a narrow target frame with Health as Both hides the level instead of squeezing the name or overlapping the number", () => {
  // A booted client with the target frame this wide, a 62 elite target and Health as Both.
  const boot = (width) => {
    const addon = createAddon({ textFit: true, savedVariables: SETUP_DONE + `VanguardDB.profiles.Default = { modules = { RaidFrames = false }, UnitFrames = { targetWidth = ${width}, targetHeight = 24, healthFormat = 'both' } }` });
    addon.login();
    addon.world.setUnit("target", { name: "Archmage Arugal", hp: 45678, maxhp: 98765, reaction: 2, level: 62, classification: "elite" });
    return addon;
  };
  const narrow = boot(100);
  const problems = narrow.textFit("Vanguard_target").filter((x) => x.kind === "overlap" || /squeezed/.test(x.other ?? ""));
  expect([problems, narrow.eval("return Vanguard_target.level:IsShown()")], "100 wide: the name plate holds the level and the cut name, nothing overlaps or is squeezed").toEqual([[], true]);
  expect(boot(240).eval("return Vanguard_target.level:IsShown()"), "240 wide: the level stays").toBe(true);
  narrow.eval("ns.Theme.Settings().hudLook = 'tabs' ns.Theme.Refresh()");
  narrow.update(0.3);
  expect(narrow.eval("return { Vanguard_target.tab:IsShown(), Vanguard_target.level:IsShown() }"), "the Tabs look gives the name a tab: the level shows again (H47-22-2)").toEqual([true, true]);
});

// H47-5-101: under the Tabs look the pet and focus frames wear no tab at their Like the game's spots, where they stand
// under your frame and the focus's cast bar; the other frames keep theirs, and a Centered layout gives the tabs back.
it("Like the game's layout: no name tab on the pet and focus frames under the Tabs look", () => {
  const addon = createAddon({ savedVariables: SETUP_DONE + `VanguardDB.profiles.Default = { modules = { RaidFrames = false }, theme = { hudLook = "tabs" } }` });
  addon.login();
  // Whether the pet, focus, player and target frames show their tab.
  const tabs = () => addon.eval("return { Vanguard_pet.tab:IsShown(), Vanguard_focus.tab:IsShown(), Vanguard_player.tab:IsShown(), Vanguard_target.tab:IsShown() }");
  expect(tabs(), "Centered: every frame wears its tab").toEqual([true, true, true, true]);
  addon.eval("ns.Setup.ApplyLayout('classic')");
  expect(tabs(), "Like the game's: the pet and the focus have none, your frame and the target keep theirs").toEqual([false, false, true, true]);
  addon.eval("ns.Setup.ApplyLayout('damage')");
  expect(tabs(), "a Centered layout gives them back").toEqual([true, true, true, true]);
});

// H47-5-103: under the Tabs look a name tab grows past half its frame, up to where the marks at the inner corner begin.
it("a long name on a party frame's tab is shown whole, the tab clear of the inner corner's marks", () => {
  const addon = createAddon({ textFit: true, savedVariables: SETUP_DONE + `VanguardDB.profiles.Default = { modules = { RaidFrames = false }, theme = { hudLook = "tabs" } }` });
  addon.login();
  addon.world.setUnit("party1", { name: "Thunderhoofx", hp: 4567, maxhp: 9876, isPlayer: true, connected: true, level: 60, class: "DRUID" });
  addon.fire("GROUP_ROSTER_UPDATE");
  addon.update(0.3);
  const cut = addon.textFit("Vanguard_party1").filter((x) => x.kind === "cut" && x.text === "Thunderhoofx");
  const tab = addon.eval("local f = Vanguard_party1 return { f.tab:GetWidth(), f:GetWidth() }");
  expect([cut, tab[0] > tab[1] / 2, tab[0] <= tab[1] - 42], "the name whole on a tab wider than half the frame, short of the inner corner").toEqual([[], true, true]);
});

// H49-32: a combo point pip's fill sits one screen pixel inside the pip, also after the UI scale changes.
it("a combo point pip's fill stays one pixel inside after a UI scale change", () => {
  const addon = loggedIn(UNITS_ENV + `__units.player.class = "ROGUE" __cp = 3
    GetComboPoints = function(unit, target) return __cp end`, NO_RAID);
  addon.eval("UIParent:SetScale(0.8) ns.Theme.Rescale()");
  addon.advance(1);
  const r = addon.eval('local p = ns.GetModule("ComboPoints").pips[1] return { x = p.fill.__points.TOPLEFT.x, px = ns.Theme.Pixel(p) }');
  expect(r.x).toBeCloseTo(r.px, 5);
});

// H49-33: the druid mana strip sits one screen pixel inside its holder, also after the UI scale changes.
it("the druid mana strip stays one pixel inside its holder after a UI scale change", () => {
  const addon = loggedIn(UNITS_ENV + '__units.player.class = "DRUID" __form = 1 UnitPowerType = function() return __form end');
  addon.eval("UIParent:SetScale(0.8) ns.Theme.Rescale()");
  addon.advance(1);
  const r = addon.eval('local CB = ns.GetModule("ClassBars") return { x = CB.mana.__points.TOPLEFT.x, px = ns.Theme.Pixel(CB.manaHolder) }');
  expect(r.x).toBeCloseTo(r.px, 5);
});
// H66-h-17: the druid mana strip's outer end is pulled in by the player frame's outer bottom corner and follows a look change.
it("H66-h-17 the druid mana strip stays under the player frame's point: pulled in at its outer end by the corner, level again on Hairline", () => {
  const addon = loggedIn(UNITS_ENV + '__units.player.class = "DRUID" __form = 1 UnitPowerType = function() return __form end');
  // The strip's two top pins' x offsets, and the player frame's outer (left) bottom corner.
  const ends = () => addon.eval(`local CB, T = ns.GetModule("ClassBars"), ns.Theme
    return { CB.manaHolder.__points.TOPLEFT.x, CB.manaHolder.__points.TOPRIGHT.x, T.CornerAt(Vanguard_player, "BOTTOM" .. Vanguard_player.outer) }`);
  addon.advance(1);
  const shield = ends();
  expect(shield[2], "Shield points the outer corner and pulls the strip's left end in by it, the right end stays").toBeGreaterThan(0);
  expect([shield[0], shield[1]], "the left end pulled by the corner, the right end flush").toEqual([shield[2], 0]);
  addon.eval('ns.Theme.Settings().hudLook = "hairline" ns.Theme.Refresh()');
  expect(ends(), "Hairline squares the corner: both ends flush").toEqual([0, 0, 0]);
});
// H72-u-2: a Standards banner's hem points both bottom corners; only a one-sided point (the Shield) pulls the strip in.
it("H72-u-2 under a Standards banner the druid mana strip takes the banner's full width, back under the Shield's point", () => {
  const addon = loggedIn(UNITS_ENV + '__units.player.class = "DRUID" __form = 1 UnitPowerType = function() return __form end');
  addon.advance(1);
  // The layout, the player frame's two bottom corner looks, and the strip's two top pins' x offsets.
  const ends = () => addon.eval(`local CB, T, f = ns.GetModule("ClassBars"), ns.Theme, Vanguard_player
    return { ns.HudLayout(), tostring(T.CornerLook(f, "BOTTOMLEFT")), tostring(T.CornerLook(f, "BOTTOMRIGHT")),
      CB.manaHolder.__points.TOPLEFT.x, CB.manaHolder.__points.TOPRIGHT.x }`);
  addon.eval("ns.SetHudLayout('standards')");
  expect(ends(), "the hem points both bottom corners; the strip runs flush at both ends").toEqual(["standards", "point", "point", 0, 0]);
  addon.eval("ns.SetHudLayout('centered')");
  const shield = ends();
  expect([shield[1], shield[2]], "Centered: the Shield points only the outer corner").toEqual(["point", "nil"]);
  expect(shield[3], "which pulls the strip's outer end in again").toBeGreaterThan(0);
});
// H66-CR-1: only a pointed corner pulls the strip in; a rounded one (the Rimmed look) leaves both ends flush.
it("H66-CR-1 the druid mana strip stays flush under a rounded outer corner", () => {
  const addon = loggedIn(UNITS_ENV + '__units.player.class = "DRUID" __form = 1 UnitPowerType = function() return __form end');
  addon.advance(1);
  addon.eval('ns.Theme.Settings().hudLook = "rimmed" ns.Theme.Refresh()');
  const r = addon.eval(`local CB, T = ns.GetModule("ClassBars"), ns.Theme
    local corner = "BOTTOM" .. Vanguard_player.outer
    return { CB.manaHolder.__points.TOPLEFT.x, CB.manaHolder.__points.TOPRIGHT.x, tostring(T.CornerLook(Vanguard_player, corner)) }`);
  expect(r, "a rounded corner pulls nothing").toEqual([0, 0, "rounded"]);
});
