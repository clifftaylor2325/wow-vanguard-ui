// auras: Vanguard's real Lua in the TEST-ONLY headless client (scripts/lib/lua-harness.mjs).

import { expect, it } from "vitest";
import { createAddon, RETAIL_CLIENT } from "../lib/lua-harness.mjs";
import { AURA_FALLBACK, CLICK_LUA, ENGINE_ENV, NO_RAID, RAID_ENV, SETUP_DONE, UNITS_ENV, button, chatHas, expectErrors, indexedNil, isTok, key, lacking, loggedIn, putAway, px, setCombat, tooltip, unitEvents } from "./helpers.mjs";

// One notice: its label, then the error indexing the missing style enum (its brackets escaped for the pattern).
const noDispel = (label) => new RegExp(`^${label}: Core/AuraEngine\\.lua:\\d+: ${indexedNil("field", "CustomAuraButtonDispelTypeTextureStyle").replace(/[()]/g, "\\$&")}$`);
// The notices a client without the dispel-highlight style leaves: the engine's calls into it are wrapped
// (Core/AuraEngine.lua), so only the extra is lost. Only the line number of the error varies.
const NO_DISPEL_STYLE = noDispel("debuff type colors");
const NO_DISPEL_BADGE = noDispel("debuff type badge");
const NO_DISPEL_EXTRAS = noDispel("aura icon extras");

// TEST-ONLY auras by unit and filter. raid1: a Magic debuff and two of your HoTs.
const AURA_ENV = `
  __auras = {
    raid1 = {
      ["HARMFUL|RAID"] = { { icon = "TEST-ONLY-CURSE", dispelName = "Magic", auraInstanceID = 21 } },
      ["HARMFUL|!RAID"] = { { icon = "TEST-ONLY-BOSS", auraInstanceID = 22 } },
      HARMFUL = { { icon = "TEST-ONLY-CURSE", dispelName = "Magic", auraInstanceID = 21 }, { icon = "TEST-ONLY-BOSS", auraInstanceID = 22 } },
      ["HELPFUL|PLAYER|RAID"] = { { icon = "TEST-ONLY-HOT-A", expirationTime = 1030, duration = 12, applications = 2 },
        { icon = "TEST-ONLY-HOT-B", expirationTime = { __secret = true }, duration = { __secret = true } } },
    },
  }
  C_UnitAuras = { GetAuraDataByIndex = function(unit, i, filter) return ((__auras[unit] or {})[filter] or {})[i] end }
`;

// Raid button 1's aura rows as the client's containers hold them.
const indicators = (addon) => addon.eval(`local b = Vanguard_RaidUnitButton1
  local d, h = b.debuffRow.frame, b.hotRow.frame
  local first = d.__groups[1].buttons[1]
  local out = { dispel = { filter = d.__groups[1].filter, max = d.__groups[1].opts.maxFrameCount, shown = first.__shown, icon = first.__icon.__texture,
      regs = #first.__dispel, edge = first.__dispel[7].texture.__vertexColor, edgeAlpha = first.__dispel[7].texture:GetAlpha(), edgeShown = first.__dispel[7].texture.__shown },
    others = { filter = d.__groups[2].filter, max = d.__groups[2].opts.maxFrameCount, icon = d.__groups[2].buttons[1].__shown and d.__groups[2].buttons[1].__icon.__texture },
    hots = { filter = h.__groups[1].filter, max = h.__groups[1].opts.maxFrameCount, icon = h.__groups[1].buttons[1].__icon.__texture,
      count = h.__groups[1].buttons[1].__count:GetText(), sort = h.__groups[1].opts.sortMethod, pandemic = #h.__groups[1].buttons[1].__pandemic, timer = h.__groups[1].buttons[1].__durationText },
    mouse = first.__mouse, unit = d.__unit, rowsShown = d.__shown and h.__shown,
    dPoint = { d.__points.BOTTOMLEFT.x, d.__points.BOTTOMLEFT.y }, hPoint = { h.__points.BOTTOMRIGHT.x, h.__points.BOTTOMRIGHT.y } }
  return out`);

it("raid auras: a roster change that gives a tile's token to someone else clears the last member's icons", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + AURA_ENV + ENGINE_ENV + `
    __auras.raid1["HARMFUL|CROWD_CONTROL"] = { { icon = "TEST-ONLY-SHEEP", auraInstanceID = 23 } }`);
  addon.eval('__spawn(1, "raid1")');
  // The icons tile 1 shows now, in its debuff, HoT and indicator rows.
  const shown = () => addon.eval(`local b, n = Vanguard_RaidUnitButton1, 0
    local rows = { b.debuffRow, b.hotRow, unpack(b.indRows) }
    for _, row in ipairs(rows) do for _, g in ipairs(row.frame.__groups) do for _, x in ipairs(g.buttons) do if x.__shown then n = n + 1 end end end end
    return n`);
  expect(shown(), "the last member's two debuffs, two HoTs and crowd control show").toBe(5);
  addon.eval('__auras.raid1 = {} Vanguard_RaidUnitButton1:SetAttribute("unit", "raid1")');
  expect(shown(), "raid1 now names a member with no auras: nothing of the last one stays").toBe(0);
});

it("raid HoTs: WoW Retail reads the client's raid-frame flag, which WoW Forever's spell ranks lack", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + AURA_ENV + ENGINE_ENV + `
    __auras.raid1["HELPFUL|PLAYER|RAID_IN_COMBAT"] = { { icon = "TEST-ONLY-RETAIL-HOT" } }`, { client: RETAIL_CLIENT });
  addon.eval('__spawn(1, "raid1")');
  const hots = addon.eval(`local g = Vanguard_RaidUnitButton1.hotRow.frame.__groups[1]
    return { g.filter, g.buttons[1].__icon.__texture }`);
  expect(hots, "the flagged HoT shows").toEqual(["HELPFUL|PLAYER|RAID_IN_COMBAT", "TEST-ONLY-RETAIL-HOT"]);
});

it("raid indicators", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + AURA_ENV + ENGINE_ENV);
  addon.eval('__spawn(1, "raid1"); __spawn(3, "raid3")');
  const i = indicators(addon);
  expect(i.dispel.filter === "HARMFUL|RAID" && i.dispel.max === 1 && i.dispel.icon === "TEST-ONLY-CURSE", "the first debuff shown is one you can dispel").toBeTruthy();
  expect(i.others.filter === "HARMFUL|!RAID" && i.others.max === 2 && i.others.icon === "TEST-ONLY-BOSS", "then up to two others (a boss debuff shows too)").toBeTruthy();
  expect(i.dispel.regs === 10 && i.dispel.edgeShown && isTok(addon, i.dispel.edge, "magic"),
    "the client colors the tile's four edges by the debuff's type (after the icon's edge and badge), with no wash over the bar").toBeTruthy();
  expect(i.hots.filter === "HELPFUL|PLAYER|RAID" && i.hots.max === 3 && i.hots.icon === "TEST-ONLY-HOT-A" && i.hots.count === "2", "your HoTs, with stacks").toBeTruthy();
  expect(i.hots.sort, "soonest to end first, so a HoT comes before a long buff you cast").toBe(addon.eval("return AuraContainerSortMethod.ExpirationOnly"));
  expect(i.hots.pandemic === 1 && i.hots.timer == null, "HoTs light in their refresh window; no timer numbers on raid icons").toBeTruthy();
  expect(i.mouse === false && i.unit === "raid1" && i.rowsShown, "icons let clicks through to the tile, and follow its unit").toBeTruthy();
  expect(i.dPoint[0] === 2 && i.dPoint[1] === 5 && i.hPoint[0] === -2 && i.hPoint[1] === 5, "debuffs sit bottom left and HoTs bottom right, above the power bar (5 up from the tile's bottom, so a new height moves them)").toBeTruthy();
  expect(addon.eval("return Vanguard_RaidUnitButton3.debuffRow.frame.__shown") === false, "the offline show no auras").toBeTruthy();
  addon.eval('Vanguard_RaidUnitButton1:SetAttribute("unit", "raid2")');
  expect(addon.eval("return Vanguard_RaidUnitButton1.debuffRow.frame.__unit") === "raid2", "a roster change points the rows at the new unit").toBeTruthy();
  // A tile's rows: their unit, the hot row's, whether on, and whether any icon shows.
  const rows = (i) => addon.eval(`local b = Vanguard_RaidUnitButton${i} local any = false
    for _, row in ipairs({ b.debuffRow, b.hotRow }) do for _, g in ipairs(row.frame.__groups) do for _, x in ipairs(g.buttons) do any = any or x.__shown end end end
    return { unit = b.debuffRow.frame.__unit, hot = b.hotRow.frame.__unit, on = b.debuffRow.frame.__enabled, any = any }`);
  const none = { unit: "none", hot: "none", on: false, any: false };
  addon.eval('Vanguard_RaidUnitButton1:SetAttribute("unit", nil)');
  expect(rows(1), "an emptied tile's rows are bound to the null unit and show nothing").toEqual(none);
  addon.eval('__spawn(4, nil)');
  expect(addon.eval("return Vanguard_RaidUnitButton4.debuffRow == nil"), "a tile made with no unit has no rows yet: they are built when it first shows one").toBe(true);
  addon.eval('Vanguard_RaidUnitButton1:SetAttribute("unit", "raid2")');
  const b1 = "Vanguard_RaidUnitButton1";
  addon.eval(`${b1}:GetScript("OnEnter")(${b1})`);
  const hover = addon.eval(`return ${b1}.hover:IsShown()`);
  addon.eval(`${b1}:GetScript("OnLeave")(${b1})`);
  expect(hover === true && addon.eval(`return ${b1}.hover:IsShown()`) === false, "a faint wash while the mouse is over a tile").toBeTruthy();
  // Tile 1's target ring (T.CueRing "target"): shown, and the colour of its first line.
  const ringOf = () => addon.eval(`local h = ns.Theme.CueRing(${b1}, "target")[1]
    for _, w in ipairs(__wfgStub.frames) do if w.__parent == h and w.__kind == "Texture" then return { h:IsShown(), w.__vertexColor } end end`);
  addon.eval("UnitIsUnit = function(a, b) return a == 'raid2' and b == 'target' end");
  addon.fire("PLAYER_TARGET_CHANGED");
  expect(ringOf()[0] && isTok(addon, ringOf()[1], "accent"), "your target's tile gets an accent ring outside its edge").toBeTruthy();
  addon.eval("UnitIsUnit = function() return false end");
  addon.fire("PLAYER_TARGET_CHANGED");
  expect(ringOf()[0], "and loses it when you target someone else").toBe(false);
  expect(isTok(addon, addon.eval("return Vanguard_RaidUnitButton3.health.__barColor"), "darkBar"), "the offline get a dark bar").toBeTruthy();
});

it("raid aura rows are built when a tile needs them, not at login", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + AURA_ENV + ENGINE_ENV);
  for (let i = 1; i <= 7; i++) addon.eval(`__spawn(${i}, nil)`);
  // Which of tiles 1 to 7 have their rows.
  const builtTiles = () => addon.eval(`local out = {} for i = 1, 7 do out[i] = _G["Vanguard_RaidUnitButton" .. i].debuffRow ~= nil end return out`);
  addon.update(0.016);
  expect(builtTiles(), "alone: no tile has rows").toEqual([false, false, false, false, false, false, false]);
  addon.eval("IsInGroup = function() return true end");
  addon.fire("GROUP_ROSTER_UPDATE");
  addon.update(0.016);
  expect(builtTiles(), "in a party, one tile a frame from the next").toEqual([true, false, false, false, false, false, false]);
  for (let i = 0; i < 8; i++) addon.update(0.016);
  expect(builtTiles(), "the party's group of five, and no more").toEqual([true, true, true, true, true, false, false]);
  expect(addon.eval("return #Vanguard_RaidUnitButton1.indRows"), "with their indicators").toBe(2);
  addon.eval("IsInRaid = function() return true end");
  addon.fire("GROUP_ROSTER_UPDATE");
  setCombat(addon, true);
  for (let i = 0; i < 4; i++) addon.update(0.016);
  expect(builtTiles()[5], "a fight pauses the building ahead").toBe(false);
  setCombat(addon, false);
  for (let i = 0; i < 4; i++) addon.update(0.016);
  expect(builtTiles(), "in a raid, every tile once the fight is over").toEqual([true, true, true, true, true, true, true]);
});

// Tile 1's debuff row: its first icon's side and the row's wrap width, then the zones' icon side and strip width now.
const debuffLook = (addon) => addon.eval(`local z = ns.GetModule("RaidFrames").TileZones() local f = Vanguard_RaidUnitButton1.debuffRow.frame
  return { f.__groups[1].buttons[1]:GetWidth(), f.__flowLine, z.icon, z.debuffs[3] + 1 }`);

// Sets the raid tiles' width and height as the sliders do.
const resizeTiles = (addon, width, height) => addon.eval(`local RF = ns.GetModule("RaidFrames")
  RF.settings.width, RF.settings.height = ${width}, ${height} RF.ApplySize()`);

it("H44-5-1 raid auras: a new tile size makes the rows again for the new zones once the sliders settle, once per drag", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + AURA_ENV + ENGINE_ENV);
  addon.eval('__spawn(1, "raid1")');
  addon.eval("__made = 0 local make = ns.Auras.Container ns.Auras.Container = function(...) __made = __made + 1 return make(...) end");
  resizeTiles(addon, 86, 42);
  addon.update(0.1);
  resizeTiles(addon, 72, 36);
  addon.update(0.1);
  expect(addon.eval("return __made"), "nothing is made while the sliders move").toBe(0);
  for (let i = 0; i < 4; i++) addon.update(0.1);
  const [icon, line, zoneIcon, zoneLine] = debuffLook(addon);
  expect([icon, line], "the rows follow the new zones").toEqual([zoneIcon, zoneLine]);
  expect(addon.eval("return { __made, 2 + #Vanguard_RaidUnitButton1.indRows }"), "the tile's rows are made once: debuffs, HoTs and the indicators that fit").toEqual([2, 2]);
  expect(addon.eval("return Vanguard_RaidUnitButton1.debuffRow.frame.__unit"), "and show the tile's unit again").toBe("raid1");
});

it("H44-5-2 raid auras: switching the module off stops the building ahead, and on again builds the rest", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + AURA_ENV + ENGINE_ENV);
  for (let i = 1; i <= 7; i++) addon.eval(`__spawn(${i}, nil)`);
  // How many of tiles 1 to 7 have their rows.
  const built = () => addon.eval(`local n = 0 for i = 1, 7 do if _G["Vanguard_RaidUnitButton" .. i].debuffRow then n = n + 1 end end return n`);
  addon.eval("IsInGroup = function() return true end IsInRaid = function() return true end");
  addon.fire("GROUP_ROSTER_UPDATE");
  addon.update(0.016);
  expect(built(), "one tile a frame").toBe(1);
  addon.eval('ns.SetModuleEnabled("RaidAuras", false)');
  for (let i = 0; i < 10; i++) addon.update(0.016);
  expect(built(), "no tile gets rows while the module is off").toBe(1);
  addon.eval('ns.SetModuleEnabled("RaidAuras", true)');
  for (let i = 0; i < 10; i++) addon.update(0.016);
  expect(built(), "on again, the rest are built").toBe(7);
});

it("a login or a join that fills many raid tiles at once builds two tiles' aura rows that frame, then one a frame", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + AURA_ENV + ENGINE_ENV);
  addon.eval('__spawn(1, "raid1") __spawn(2, "raid2") __spawn(3, "raid3") __spawn(4, "raid1")');
  // Which of tiles 1 to 4 have their rows, and the unit tile 4's rows follow.
  const state = () => addon.eval(`local out = {} for i = 1, 4 do out[i] = _G["Vanguard_RaidUnitButton" .. i].debuffRow ~= nil end
    local b = Vanguard_RaidUnitButton4 out[5] = b.debuffRow and b.debuffRow.frame.__unit or false return out`);
  expect(state(), "the first two at once").toEqual([true, true, false, false, false]);
  addon.update(0.016);
  addon.update(0.016);
  expect(state(), "then one a frame, each refreshed to show its unit").toEqual([true, true, true, true, "raid1"]);
});

it("a raid tile first given a unit in a fight gets its aura rows when the fight ends", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + AURA_ENV + ENGINE_ENV);
  addon.eval("__spawn(1, nil)");
  setCombat(addon, true);
  addon.eval('Vanguard_RaidUnitButton1:SetAttribute("unit", "raid1")');
  expect(addon.eval("return Vanguard_RaidUnitButton1.debuffRow == nil"), "no container is made in a fight").toBe(true);
  setCombat(addon, false);
  expect(addon.eval("local b = Vanguard_RaidUnitButton1 return { b.debuffRow.frame.__unit, b.hotRow.frame.__unit, b.indRows[1].frame.__unit }"),
    "after it the rows are built and follow the tile's unit").toEqual(["raid1", "raid1", "raid1"]);
});

it("a client that won't drive the dispel highlight never shows it uncolored", () => {
  expectErrors(NO_DISPEL_STYLE, NO_DISPEL_BADGE, NO_DISPEL_EXTRAS);
  const addon = loggedIn(UNITS_ENV + RAID_ENV + AURA_ENV + "Enum.CustomAuraButtonDispelTypeTextureStyle = nil");
  addon.eval('__spawn(1, "raid1")');
  const out = addon.eval(`local first = Vanguard_RaidUnitButton1.debuffRow.frame.__groups[1].buttons[1]
    local shown = 0 for _, w in ipairs(__wfgStub.frames) do if w.__parent == first and w.__kind == "Texture" and w.__texture and w.__texture:find("Fade") and w.__shown then shown = shown + 1 end end
    return { regs = #first.__dispel, icon = first.__shown, washes = shown }`);
  expect(out.icon === true && out.regs === 0 && out.washes === 0, "the debuff icon still shows; nothing unregistered is left showing").toBeTruthy();
});

it("raid auras listen for UNIT_AURA only on the fallback, where they paint the highlight themselves", () => {
  expectErrors(AURA_FALLBACK);
  const noHealing = { savedVariables: "VanguardDB.profiles = { Default = { modules = { RaidHealing = false } } }" };
  const engine = loggedIn(UNITS_ENV + RAID_ENV + AURA_ENV, noHealing);
  engine.eval('__spawn(1, "raid1")');
  expect(unitEvents(engine, "UNIT_AURA").plain, "on the client's engine nothing takes every unit's UNIT_AURA").toBe(0);
  const fallback = loggedIn(UNITS_ENV + RAID_ENV + AURA_ENV + "__wfgStub.noAuraContainer = true", noHealing);
  fallback.eval('__spawn(1, "raid1") __spawn(2, "raid2")');
  const heard = unitEvents(fallback, "UNIT_AURA");
  expect([heard.plain, /raid1/.test(heard.subs) && /raid2/.test(heard.subs)], "A1-6: on the fallback too nothing takes every unit's UNIT_AURA; each tile hears its own unit's").toEqual([0, true]);
  // H45-15-52: switched off, no tile hears its unit's UNIT_AURA (RF.PauseTileUnit); back on, each hears it once again.
  const tiles = () => (unitEvents(fallback, "UNIT_AURA").subs.match(/raid\d/g) || []).length;
  const on = tiles();
  fallback.eval('ns.SetModuleEnabled("RaidAuras", false)');
  const off = tiles();
  fallback.eval('ns.SetModuleEnabled("RaidAuras", true)');
  expect({ off, again: tiles() }, "off: none; on again: as many as before").toEqual({ off: 0, again: on });
});

it("H45-15-4 a target or raid aura count that is not a whole number is rounded, as the client's aura container takes only whole ones", () => {
  const sv = "VanguardDB.profiles = { Default = { FrameAuras = { debuffs = 2.5 }, RaidAuras = { debuffs = 2.4, maxHots = 1.5 }, modules = { RaidHealing = false } } }";
  const addon = loggedIn(UNITS_ENV + RAID_ENV + AURA_ENV + ENGINE_ENV, { savedVariables: sv });
  addon.eval('__spawn(1, "raid1")');
  addon.fire("PLAYER_TARGET_CHANGED");
  // Each group's count in an aura row, in order.
  const counts = (row) => addon.eval(`local out = {} for i, g in ipairs(${row}.frame.__groups) do out[i] = g.opts.maxFrameCount end return out`);
  expect(counts("Vanguard_target.debuffs"), "the target's crowd control, then three of yours (the client asserts a whole count)").toEqual([1, 3]);
  expect([counts("Vanguard_RaidUnitButton1.debuffRow"), counts("Vanguard_RaidUnitButton1.hotRow")], "a tile's dispellable one and one other, two HoTs").toEqual([[1, 1], [2]]);
});

it("H28-2-2: on the fallback an offline player's tile drops the dispel wash with its icons, in an aura event too", () => {
  expectErrors(AURA_FALLBACK);
  const addon = loggedIn(UNITS_ENV + RAID_ENV + AURA_ENV + "__wfgStub.noAuraContainer = true");
  addon.eval('__spawn(1, "raid1")');
  expect(addon.eval("return Vanguard_RaidUnitButton1.dispel:IsShown()"), "online with a dispellable debuff: washed").toBe(true);
  addon.eval("__units.raid1.offline = true");
  addon.fire("UNIT_CONNECTION", "raid1");
  addon.fire("UNIT_AURA", "raid1");
  expect(addon.eval("local b = Vanguard_RaidUnitButton1 return { b.down == true, b.dispel:IsShown() }"), "offline: no wash, as no icon").toEqual([true, false]);
});

it("H47-7-2: the fallback's HoT row takes the soonest to end, not the first cast", () => {
  expectErrors(AURA_FALLBACK);
  // Client rule: AuraUtil.ExpirationOnlyAuraCompare (forever Blizzard_FrameXMLUtil/AuraUtil.lua): timed auras by end, permanent last.
  const addon = loggedIn(UNITS_ENV + RAID_ENV + `
    __auras = { raid1 = { ["HELPFUL|PLAYER|RAID"] = {
      { icon = "MOTW", expirationTime = 2800, duration = 1800, auraInstanceID = 31 },
      { icon = "PERM", expirationTime = 0, duration = 0, auraInstanceID = 35 },
      { icon = "THORNS", expirationTime = 1600, duration = 600, auraInstanceID = 32 },
      { icon = "REJUV", expirationTime = 1012, duration = 12, auraInstanceID = 33 },
      { icon = "HIDDEN", expirationTime = { __secret = true }, duration = 9, auraInstanceID = 36 },
      { icon = "REGROWTH", expirationTime = 1020, duration = 21, auraInstanceID = 34 } } } }
    C_UnitAuras = { GetAuraDataByIndex = function(unit, i, filter) return ((__auras[unit] or {})[filter] or {})[i] end }
    __wfgStub.noAuraContainer = true`);
  addon.eval('__spawn(1, "raid1")');
  // The textures of the HoT icons shown, in order.
  const shown = () => addon.eval(`local shown = {} for _, f in ipairs(Vanguard_RaidUnitButton1.hotRow.groups[1].icons) do if f:IsShown() then shown[#shown + 1] = f.icon:GetTexture() end end return shown`);
  expect(shown(), "soonest to end first, permanent and hidden ones last").toEqual(["REJUV", "REGROWTH", "THORNS"]);
});

it("raid indicators on the fallback", () => {
  expectErrors(AURA_FALLBACK);
  const addon = loggedIn(UNITS_ENV + RAID_ENV + AURA_ENV + "__wfgStub.noAuraContainer = true");
  addon.eval('__spawn(1, "raid1")');
  // Button 1's fallback highlight and icons.
  const state = () => addon.eval(`local b = Vanguard_RaidUnitButton1 local g = b.debuffRow.groups
    return { shown = b.dispel:IsShown(), wash = b.dispel.wash, edge = b.dispel.edges[1].__vertexColor,
      first = g[1].icons[1].icon.__texture, other = g[2].icons[1]:IsShown() and g[2].icons[1].icon.__texture, dup = g[2].icons[2]:IsShown(),
      hot = b.hotRow.groups[1].icons[1].icon.__texture, hotCd = b.hotRow.groups[1].icons[1].cooldown.__cooldown, hidden = b.hotRow.groups[1].icons[2].cooldown.__cooldown }`);
  let s1 = state();
  expect(s1.shown && s1.wash == null && isTok(addon, s1.edge, "magic"), "a debuff you can dispel edges the tile in its type's color, with no wash over the bar").toBeTruthy();
  expect(s1.first === "TEST-ONLY-CURSE" && s1.other === "TEST-ONLY-BOSS" && s1.dup === false, "the dispellable one first, the others after, none twice").toBeTruthy();
  expect(s1.hot === "TEST-ONLY-HOT-A" && s1.hotCd[0] === 1018 && s1.hidden == null, "HoTs with a sweep from plain times, none from hidden ones").toBeTruthy();
  addon.eval('Vanguard_RaidUnitButton1:SetAttribute("unit", nil)');
  expect(addon.eval("local b = Vanguard_RaidUnitButton1 return { b.dispel:IsShown(), b.debuffRow.unit == nil, b.hotRow.unit == nil }"), "an emptied tile drops its highlight and its unit").toEqual([false, true, true]);
  addon.eval('Vanguard_RaidUnitButton1:SetAttribute("unit", "raid1")');
  addon.eval('__auras.raid1["HARMFUL|RAID"][1].dispelName = { __secret = true }');
  addon.fire("UNIT_AURA", "raid1");
  expect(isTok(addon, state().edge, "bad"), "a hidden type the client can't color for us shows as a plain warning").toBeTruthy();
  addon.eval('__auras.raid1["HARMFUL|RAID"] = {}');
  addon.fire("UNIT_AURA", "raid1");
  expect(state().shown === false, "the highlight goes when the debuff does").toBeTruthy();
});

// Every indicator slot that crosses another zone of its tile, at each width and height the sliders allow (72 to 120,
// 36 to 56), both text sizes and the grid's scales: the name, a status at the name row's right (a centred status
// is shared with them, as indicators are hidden on the dead and offline), the missing-buff mark and the icon strips.
const INDICATOR_CLASHES = `local RF, RA, out = ns.GetModule("RaidFrames"), ns.GetModule("RaidAuras"), {}
  local tile = { GetFrameLevel = function() return 1 end }
  local function hit(a, b) return a[1] < b[1] + b[3] and b[1] < a[1] + a[3] and a[2] < b[2] + b[4] and b[2] < a[2] + a[4] end
  local saved = { RA.settings.indicator1, RA.settings.indicator2, RA.settings.indicator3 }
  RA.settings.indicator1, RA.settings.indicator2, RA.settings.indicator3 = "cc", "cc", "cc"
  for _, scale in ipairs({ 1, 1.2 }) do
    ns.Theme.Settings().textScale = scale
    for w = 72, 120, 4 do for h = 36, 56 do for _, grid in ipairs({ 1, 0.8, 0.72 }) do
      local z = RF.Zones(w, h, grid)
      local others = { name = z.name, missing = z.missing, debuffs = z.debuffs, hots = z.hots, status = z.status[5] == "RIGHT" and z.status or nil }
      for n = 1, RA.IND_SLOTS do
        local spec = RA.IndicatorSpec(tile, z, n)
        local r = spec and { w + spec.point[4] - RA.IND_SIZE, -spec.point[5], RA.IND_SIZE, RA.IND_SIZE }
        for zone, other in pairs(r and others or {}) do
          if hit(r, other) then out[#out + 1] = "slot " .. n .. "/" .. zone .. " at " .. w .. "x" .. h .. " text scale " .. scale .. " grid " .. grid end
        end
      end
    end end end
  end
  ns.Theme.Settings().textScale = 1
  RA.settings.indicator1, RA.settings.indicator2, RA.settings.indicator3 = saved[1], saved[2], saved[3]
  table.sort(out)
  return table.concat(out, "; ")`;

// Runs INDICATOR_CLASHES on the addon: every clash as one line, or "" when there is none.
const indicatorClashes = (addon) => addon.eval(INDICATOR_CLASHES);

it("raid tile zones never overlap", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV);
  const clashes = addon.eval(`local RF, out = ns.GetModule("RaidFrames"), {}
    local names = { "name", "status", "missing", "debuffs", "hots", "power" }
    local function hit(a, b) return a[1] < b[1] + b[3] and b[1] < a[1] + a[3] and a[2] < b[2] + b[4] and b[2] < a[2] + a[4] end
    local function inside(r, w, h) return r[1] >= 0 and r[2] >= 0 and r[1] + r[3] <= w and r[2] + r[4] <= h end
    for _, scale in ipairs({ 1, 1.2 }) do
      ns.Theme.Settings().textScale = scale
      for _, size in ipairs({ { 72, 36 }, { 90, 40 }, { 100, 48 }, { 125, 60 } }) do
        for _, grid in ipairs({ 1, 0.8, 0.72 }) do
          local z, at = RF.Zones(size[1], size[2], grid), size[1] .. "x" .. size[2] .. " text scale " .. scale .. " grid " .. grid
          for i, a in ipairs(names) do
            if not inside(z[a], size[1], size[2]) then out[#out + 1] = a .. " leaves the tile at " .. at end
            for j = i + 1, #names do
              if hit(z[a], z[names[j]]) then out[#out + 1] = a .. "/" .. names[j] .. " at " .. at end
            end
          end
        end
      end
    end
    ns.Theme.Settings().textScale = 1
    return table.concat(out, "; ")`);
  expect(clashes, "name, status, missing-buff mark, debuffs, HoTs and power bar each keep their own space").toBe("");
  expect(indicatorClashes(addon), "and so do the indicator icons, at every width and height the sliders allow (H46-15-3)").toBe("");
  const z = addon.eval('local z = ns.GetModule("RaidFrames").Zones(100, 48) return { icon = z.icon, per = z.per, status = z.status[5] }');
  expect(z.icon === 14 && z.per === 3 && z.status === "CENTER", "at the default 100x48: 14 px icons, three a side, status under the name").toBeTruthy();
  expect(addon.eval('return ns.GetModule("RaidFrames").Zones(72, 36).status[5]') === "RIGHT", "a short tile puts the status at the name row's right").toBeTruthy();
});

// TEST-ONLY auras on the target and focus: a sheep, your dot, someone else's debuff, two buffs.
const FRAME_AURAS = `
  __units.focus = { name = "TEST-ONLY Focus", hp = 1, maxhp = 2, power = 0, maxpower = 0, ptype = "MANA", reaction = 5 }
  __frameAuras = { ["HARMFUL|CROWD_CONTROL|INCLUDE_NAME_PLATE_ONLY"] = { { icon = "SHEEP" } }, ["HARMFUL|PLAYER|!CROWD_CONTROL|INCLUDE_NAME_PLATE_ONLY"] = { { icon = "MY-DOT", applications = 3 } },
    ["HARMFUL|!PLAYER|!CROWD_CONTROL|INCLUDE_NAME_PLATE_ONLY"] = { { icon = "ANY-DEBUFF" } }, HELPFUL = { { icon = "BUFF-A" }, { icon = "BUFF-B" } } }
  C_UnitAuras = { GetAuraDataByIndex = function(unit, i, filter) return (__frameAuras[filter] or {})[i] end }
`;

// A frame's aura rows, as the client's containers hold them.
const frameRows = (addon, key) => addon.eval(`local f = Vanguard_${key}
  local function row(c) if not c then return nil end local p = c.frame.__points[c.frame.__flowAnchor] local out = { point = { point = p.point, relPoint = p.relPoint }, groups = {} }
    for g, grp in ipairs(c.frame.__groups) do local b = grp.buttons[1]
      out.groups[g] = { filter = grp.filter, max = grp.opts.maxFrameCount, icon = b and b.__shown and b.__icon.__texture or false,
        count = b and b.__count:GetText(), dim = b and b.__icon.__desaturated, timer = b and b.__durationText ~= nil } end
    return out end
  return { debuffs = row(f.debuffs), buffs = row(f.buffs) }`);

it("target and focus auras", () => {
  const addon = loggedIn(UNITS_ENV + FRAME_AURAS, NO_RAID);
  addon.fire("PLAYER_TARGET_CHANGED");
  const t = frameRows(addon, "target");
  expect(t.debuffs.point.point === "TOPLEFT" && t.debuffs.point.relPoint === "BOTTOMLEFT", "debuffs sit under the target frame").toBeTruthy();
  expect(t.buffs.point.point === "BOTTOMLEFT" && t.buffs.point.relPoint === "TOPLEFT", "buffs sit above it, so neither row floats").toBeTruthy();
  expect(t.debuffs.groups[0].icon === "SHEEP" && t.debuffs.groups[1].icon === "MY-DOT" && t.debuffs.groups[1].count === "3", "crowd control first, then your debuffs, with stacks").toBeTruthy();
  expect(t.debuffs.groups.length, "only your debuffs by default: the others' group, with no icons, is not added").toBe(2);
  expect(t.debuffs.groups.map((g) => g.filter.includes("INCLUDE_NAME_PLATE_ONLY")), "every debuff group also reads the debuffs the game flags for nameplates").toEqual([true, true]);
  expect(t.buffs.groups[0].icon === "BUFF-A" && t.debuffs.groups[1].timer === false, "buffs above; no timer numbers by default (the sweep shows time left)").toBeTruthy();
  const f = frameRows(addon, "focus");
  expect(f.buffs == null && f.debuffs.groups[1].icon === "MY-DOT", "the focus shows your debuffs only").toBeTruthy();
  expect(addon.eval("return Vanguard_target.debuffs.frame.__flowLine"), "the row wraps at the frame's width (240, in whole screen pixels)").toBe(px(addon, 240));
  addon.eval('__frameAuras.HELPFUL = {}');
  addon.fire("PLAYER_TARGET_CHANGED");
  expect(frameRows(addon, "target").buffs.groups[0].icon === false, "a new target reads its auras again").toBeTruthy();
  const all = loggedIn(UNITS_ENV + FRAME_AURAS, { savedVariables: "VanguardDB = { profiles = { Default = { modules = { RaidFrames = false }, FrameAuras = { onlyMine = false, timers = true } } } }" });
  all.fire("PLAYER_FOCUS_CHANGED");
  const others = frameRows(all, "focus").debuffs.groups[2];
  expect(others.icon === "ANY-DEBUFF" && others.dim === true && others.max === 8, "with onlyMine off, others' debuffs show too, dimmed").toBeTruthy();
  expect(frameRows(all, "focus").debuffs.groups[1].timer === true, "timer numbers can be turned on").toBeTruthy();
});

it("aura duration objects and power colors the theme does not name", () => {
  const addon = loggedIn(UNITS_ENV);
  const swept = addon.eval(`
    C_UnitAuras = C_UnitAuras or {}
    -- TEST-ONLY duration object the client would return for this aura.
    C_UnitAuras.GetAuraDuration = function() return { __duration = true } end
    local cd = CreateFrame("Cooldown", nil, UIParent)
    -- TEST-ONLY cooldown that records a duration-object sweep.
    cd.SetCooldownFromDurationObject = function() __swept = true return true end
    -- TEST-ONLY aura row: instance id, expiry and duration.
    ns.Auras.Sweep(cd, "player", { auraInstanceID = 7, expirationTime = 20, duration = 5 })
    return __swept == true
  `);
  expect(swept === true, "a duration object is handed to the cooldown when the client offers one").toBeTruthy();
  const runic = addon.eval(`
    __units.player.ptype = "RUNIC_POWER"
    -- TEST-ONLY client power color the theme does not name.
    PowerBarColor.RUNIC_POWER = { r = 0.2, g = 0.3, b = 0.4 }
    return { ns.GetModule("UnitFrames").PowerColor("player") }
  `);
  expect(runic[0] === 0.2 && runic[1] === 0.3 && runic[2] === 0.4, "an unnamed power type uses the client's PowerBarColor").toBeTruthy();
  const mana = addon.eval(`
    PowerBarColor.RUNIC_POWER = nil
    return { ns.GetModule("UnitFrames").PowerColor("player") }
  `);
  expect(isTok(addon, mana, "mana"), "with no client color, power falls back to mana").toBeTruthy();
  const text = addon.eval(`
    AbbreviateNumbers = function() error("TEST-ONLY") end
    return ns.GetModule("UnitFrames").HealthText("player")
  `);
  expect(text === "900", "if the client's number formatter errors, a plain number is shown as text").toBeTruthy();
});

// TEST-ONLY auras on the target: two of yours, one of someone else's, one buff.
const CONTAINER_AURAS = `
  __ca = {
    ["HARMFUL|PLAYER"] = { { icon = "MY-DOT", auraInstanceID = 1, dispelName = "Magic", applications = 3 }, { icon = "MY-CURSE", auraInstanceID = 2, dispelName = "Curse" } },
    ["HARMFUL|!PLAYER"] = { { icon = "THEIR-DOT", auraInstanceID = 3 } },
    HARMFUL = { { icon = "MY-DOT", auraInstanceID = 1, dispelName = "Magic", applications = 3 }, { icon = "THEIR-DOT", auraInstanceID = 3 }, { icon = "MY-CURSE", auraInstanceID = 2, dispelName = "Curse" } },
  }
  C_UnitAuras = { GetAuraDataByIndex = function(unit, i, filter) return (__ca[filter] or {})[i] end }
  __spec = { point = { "TOPLEFT", UIParent, "BOTTOMLEFT", 0, -3 }, grow = "RIGHT", growY = "DOWN", lineSize = 60, gap = 2, timer = true, mouse = false,
    groups = { { filter = "HARMFUL|PLAYER", max = 3, size = 20, debuff = true, pandemic = true, sort = "ExpirationOnly" },
      { filter = "HARMFUL|!PLAYER", max = 2, size = 16, debuff = true, dim = true, newLine = true } } }
`;

it("aura containers on the client's engine", () => {
  const addon = loggedIn(UNITS_ENV + ENGINE_ENV + CONTAINER_AURAS);
  const c = addon.eval(`__c = ns.Auras.Container(UIParent, __spec, "target")
    local f = __c.frame local g1, g2 = f.__groups[1], f.__groups[2] local b = g1.buttons[1]
    return { backend = ns.Auras.BackendName(), kind = f.__kind, anchor = f.__flowAnchor, grow = f.__flowGrow, line = f.__flowLine,
      filters = { g1.filter, g2.filter }, max = g1.opts.maxFrameCount, sort = g1.opts.sortMethod, newLine = g2.opts.layout.forceNewLine,
      icon = b.__icon.__texture, shown = b.__shown, count = b.__count:GetText(), cd = b.__durationCooldown ~= nil, mouse = b.__mouse,
      dim = g2.buttons[1].__icon.__desaturated, mine = b.__icon.__desaturated, rings = #b.__dispel, ringStyle = b.__dispel[1].opts.style,
      ringShown = b.__dispel[1].texture.__shown, ringColor = b.__dispel[1].texture.__vertexColor, pandemic = #b.__pandemic,
      timer = b.__durationText.opts.textFormatter.points[3].format, color = b.__durationText.opts.textColor.curve.points[1][1],
      swipe = b.__durationCooldown.__swipeColor, hideNumbers = b.__durationCooldown.__hideNumbers, third = g1.buttons[3].__shown,
      second = g2.buttons[1].__points.TOPLEFT.y }`);
  expect(c.backend === "engine" && c.kind === "AuraContainer", "the client's AuraContainer is used when it has one").toBeTruthy();
  expect(c.anchor === "TOPLEFT" && c.grow[0] === 1 && c.grow[1] === -1 && c.line === 60, "it flows from the anchored corner, right and down, wrapping at the line size").toBeTruthy();
  expect(c.filters[0] === "HARMFUL|PLAYER" && c.filters[1] === "HARMFUL|!PLAYER" && c.max === 3 && c.sort === 5, "the client gets the filters as written, with counts and sort").toBeTruthy();
  expect(c.newLine === true && c.second < 0, "a group asked to start a new row does").toBeTruthy();
  expect(c.icon === "MY-DOT" && c.shown && c.count === "3" && c.third === false, "the client fills the icons, stacks and all").toBeTruthy();
  expect(c.cd && c.hideNumbers === true && c.swipe[3] === 0.65, "a dark sweep with no countdown numbers on it").toBeTruthy();
  expect(c.mouse === false, "icons can let clicks through (raid frames)").toBeTruthy();
  expect(c.dim === true && c.mine === false, "others' auras are dimmed, yours are not").toBeTruthy();
  expect(c.rings === 6 && c.ringStyle === 3 && c.ringShown && isTok(addon, c.ringColor, "magic"), "a debuff's edge (and its badge) is handed to the client, colored by its type").toBeTruthy();
  expect(c.pandemic === 1, "the refresh-window wash is handed to the client").toBeTruthy();
  expect(c.timer === "%dm" && c.color === 0, "the timer text gets the theme's formatter and time-left colors").toBeTruthy();
  addon.eval("__c:SetUnit(nil)");
  expect(addon.eval("return __c.frame.__enabled == false and __c.frame.__groups[1].buttons[1].__shown == false"), "no unit: the container turns off").toBeTruthy();
  expect(addon.eval("__wfgStub.inCombat = true local legacy = ns.Auras.Backend() == ns.AuraLegacy __wfgStub.inCombat = false return legacy"), "a container needed in combat (a new nameplate) gets the fallback").toBe(true);
  addon.eval('__c:SetUnit("target") __ca["HARMFUL|PLAYER"] = {} __c:Refresh()');
  expect(addon.eval("return __c.frame.__groups[1].buttons[1].__shown") === false, "Refresh reads the auras again").toBeTruthy();
});

it("H45-15-51 /vg status in a fight names the aura engine the session uses", () => {
  const addon = loggedIn(UNITS_ENV + ENGINE_ENV);
  setCombat(addon, true);
  addon.slash("status");
  expect([chatHas(addon, /auras on the engine/), addon.eval("return ns.Auras.Backend() == ns.AuraLegacy")], "the engine, though a container made now gets the fallback").toEqual([true, true]);
});

// TEST-ONLY weapons: a shaman's imbue on the main hand (30 minutes left), nothing on the off hand.
const WEAPONS_ENV = `
  __enchants = __wfgWorld.enchants
  __enchants[0] = { { hasEnchant = true, enchantType = 2, timeLeft = 1800000, enchantIconID = "TEST-ONLY-ICON-Imbue" } }
  GetInventoryItemTexture = function(unit, slot) return "TEST-ONLY-ICON-Weapon" .. slot end
  BuffFrame = CreateFrame("Frame", "BuffFrame", UIParent) BuffFrame:RegisterEvent("UNIT_AURA")
  DebuffFrame = CreateFrame("Frame", "DebuffFrame", UIParent)
  GameTooltip = CreateFrame("Frame", "GameTooltip", UIParent)
  function GameTooltip:SetOwner(owner) self.__owner = owner end
  function GameTooltip:SetInventoryItem(unit, slot) self.__item = slot end
`;

// The player aura holder's state: the container's groups and point, and the enchant cells.
const playerAuras = (addon) => addon.eval(`local PA = ns.GetModule("PlayerAuras") local f = PA.auras.frame
  local cells = {} for i, c in ipairs(PA.cells) do cells[i] = { shown = c:IsShown(), icon = c.icon.__texture, sweep = c.cooldown.__cooldown, inv = c.inv } end
  return { unit = f.__unit, filters = { f.__groups[1].filter, f.__groups[2].filter }, newLine = f.__groups[2].opts.layout.forceNewLine,
    cancel = f.__groups[1].buttons[1].__cancelButtons, x = f.__points.TOPRIGHT.x, cells = cells,
    padReach = PA.holder.vgHoverArea:GetWidth() - PA.holder:GetWidth() }`);

it("your buffs and debuffs replace the game's, with weapon enchants in front", () => {
  const addon = loggedIn(UNITS_ENV + ENGINE_ENV + WEAPONS_ENV + "GetTime = function() return 1000 end");
  expect(addon.eval("return { BuffFrame:IsShown(), BuffFrame:IsEventRegistered('UNIT_AURA'), DebuffFrame:IsShown() }"), "the game's buff frames are put away").toEqual([false, false, false]);
  const pa = playerAuras(addon);
  expect(pa, "one container on you: buffs, then debuffs from a new row; right-click cancels").toMatchObject({ unit: "player", filters: ["HELPFUL", "HARMFUL"], newLine: true, cancel: "RightButtonUp" });
  expect(pa.cells[0], "the main hand's imbue shows first, its sweep full").toMatchObject({ shown: true, icon: "TEST-ONLY-ICON-Imbue", sweep: [1000, 1800], inv: 16 });
  expect(pa.cells[1].shown === false && pa.x === -34, "no off-hand enchant, and the buffs move over by one cell").toBe(true);
  expect(pa.padReach, "the Calm HUD's hover pad reaches one cell further left with them (CR-2)").toBe(34);
  expect(addon.eval('return { ns.MoverPoint("playerauras") }'), "the holder is movable, left of the minimap").toEqual(["TOPRIGHT", "TOPRIGHT", -210, -14]);
  addon.eval("__enchants[0][1].timeLeft = 1200000 __enchants[1] = { { hasEnchant = true, timeLeft = 600000, enchantIconID = 0 } }");
  addon.fire("UNIT_INVENTORY_CHANGED", "party1");
  expect(playerAuras(addon).cells[1].shown, "another unit's inventory changes nothing").toBe(false);
  addon.fire("UNIT_INVENTORY_CHANGED", "player");
  const two = playerAuras(addon);
  expect(two.cells[0].sweep, "time passing keeps the sweep's full length, so it empties").toEqual([400, 1800]);
  expect(two.cells[1], "an oil on the off hand, drawn with the weapon's icon").toMatchObject({ shown: true, icon: "TEST-ONLY-ICON-Weapon17", sweep: [1000, 600] });
  expect([two.x, two.padReach], "and the buffs move over by two cells, the hover pad still under their last column").toEqual([-68, 68]);
  // A1-15 (L14): the container may be protected, so it is not re-anchored in a fight, nor when nothing changed.
  addon.eval("__moves = 0 local f = ns.GetModule('PlayerAuras').auras.frame local set = f.SetPoint f.SetPoint = function(...) __moves = __moves + 1 return set(...) end");
  addon.fire("UNIT_INVENTORY_CHANGED", "player");
  expect([playerAuras(addon).x, addon.eval("return __moves")], "the same two enchants: nothing moves").toEqual([-68, 0]);
  addon.world.combat(true);
  addon.eval("__kept = __enchants[1] __enchants[1] = nil");
  addon.fire("UNIT_INVENTORY_CHANGED", "player");
  const fight = playerAuras(addon);
  expect([fight.cells[1].shown, fight.x, fight.padReach, addon.eval("return __moves")], "an enchant run out in a fight: its cell goes, the container and the hover pad under it stay (H46-15-50)").toEqual([false, -68, 68, 0]);
  addon.world.combat(false);
  const after = playerAuras(addon);
  expect([after.x, after.padReach, addon.eval("return __moves")], "after the fight: moved back by one cell, once, the hover pad with it").toEqual([-34, 34, 1]);
  addon.eval("__enchants[1] = __kept");
  addon.fire("UNIT_INVENTORY_CHANGED", "player");
  addon.eval("__enchants[1] = { { hasEnchant = { __secret = true }, timeLeft = 600000 } } local c = ns.GetModule('PlayerAuras').cells[1] c.cooldown:GetScript('OnCooldownDone')(c.cooldown)");
  expect(playerAuras(addon).cells[1].shown, "a hidden answer shows no cell").toBe(false);
  addon.eval("local c = ns.GetModule('PlayerAuras').cells[1] c:GetScript('OnEnter')(c)");
  expect(addon.eval("return { GameTooltip.__owner == ns.GetModule('PlayerAuras').cells[1], GameTooltip.__item, GameTooltip:IsShown() }"), "hovering a cell shows the weapon").toEqual([true, 16, true]);
  addon.eval("local c = ns.GetModule('PlayerAuras').cells[1] c:GetScript('OnLeave')(c) c = ns.GetModule('PlayerAuras').cells[2] c:GetScript('OnEnter')(c)");
  expect(addon.eval("return GameTooltip:IsShown()"), "and leaving hides it; an empty cell shows nothing").toBe(false);
});

// TEST-ONLY retail's way of asking: by inventory slot, one TemporaryItemEnchantInfo (or nothing) each.
it("H44-5-50 your buffs: an enchant that runs out and is put on again in one fight leaves the buffs one cell over", () => {
  const addon = loggedIn(UNITS_ENV + ENGINE_ENV + WEAPONS_ENV);
  // Where the buffs sit, whether the first enchant cell shows, and the room the module noted.
  const state = () => addon.eval(`local PA = ns.GetModule("PlayerAuras")
    return { x = PA.auras.frame.__points.TOPRIGHT.x, cell = PA.cells[1]:IsShown(), placed = PA.placed }`);
  const before = state();
  setCombat(addon, true);
  addon.eval("__kept = __enchants[0] __enchants[0] = nil");
  addon.fire("UNIT_INVENTORY_CHANGED", "player");
  addon.eval("__enchants[0] = __kept");
  addon.fire("UNIT_INVENTORY_CHANGED", "player");
  setCombat(addon, false);
  expect(state(), "after the fight the enchant is on and the buffs still one cell over").toEqual(before);
  expect(before.cell && before.x < 0, "one enchant cell to start with").toBe(true);
});

it("H45-15-2 your buffs: entering the world refreshes the enchant cells", () => {
  const addon = loggedIn(UNITS_ENV + ENGINE_ENV + WEAPONS_ENV + "__enchants[0] = nil");
  // Whether the first enchant cell shows.
  const shown = () => addon.eval("return ns.GetModule('PlayerAuras').cells[1]:IsShown()");
  expect(shown(), "no enchant at login").toBe(false);
  addon.eval(`__enchants[0] = { { hasEnchant = true, timeLeft = 1800000, enchantIconID = "TEST-ONLY-ICON-Imbue" } }`);
  // PLAYER_ENTERING_WORLD carries isInitialLogin, isReloadingUi (Blizzard_APIDocumentationGenerated/SystemDocumentation.lua).
  addon.fire("PLAYER_ENTERING_WORLD", false, false);
  expect(shown(), "the enchant the client lists by the loading screen's end shows").toBe(true);
});

it("H45-15-3 your buffs: numbers out of range in a crafted profile are kept inside, as whole numbers", () => {
  const sv = "VanguardDB = { profiles = { Default = { PlayerAuras = { perRow = 0, buffs = 2.5, size = -4 } } }, chars = {} }";
  const addon = loggedIn(UNITS_ENV + ENGINE_ENV + WEAPONS_ENV, { savedVariables: sv });
  const block = addon.eval(`local PA = ns.GetModule("PlayerAuras") local g = PA.auras.frame.__groups
    return { lineSize = PA.lineSize, width = PA.holder:GetWidth(), pad = PA.holder.vgHoverArea:GetHeight(), buffs = g[1].opts.maxFrameCount,
      size = g[1].buttons[1]:GetWidth(), cell = PA.cells[1]:GetWidth() }`);
  expect(block, "one 16 icon to a row (20 with its gap), three buffs and 16 debuffs: 19 rows").toEqual({ lineSize: 20, width: 20, pad: 380, buffs: 3, size: 16, cell: 16 });
});

const RETAIL_ENCHANTS_ENV = `
  C_Item.GetWeaponEnchantInfo = nil
  __temp = { [16] = { enchantID = 5, remainingTimeMs = 1800000, chargesRemaining = 0, hasExpirationTime = true } }
  C_PaperDollInfo = { GetTemporaryEnchantmentInfo = function(slot) return __temp[slot] end }
`;

it("your buffs: on retail, which asks C_PaperDollInfo by inventory slot, enchants show in front too", () => {
  const addon = loggedIn(UNITS_ENV + ENGINE_ENV + WEAPONS_ENV + RETAIL_ENCHANTS_ENV + "GetTime = function() return 1000 end");
  expect(playerAuras(addon).cells[0], "the main hand's poison: the weapon's icon and a sweep of its time left").toMatchObject({ shown: true, icon: "TEST-ONLY-ICON-Weapon16", sweep: [1000, 1800], inv: 16 });
  addon.eval(`__temp[17] = { enchantID = 6, remainingTimeMs = 0, chargesRemaining = 0, hasExpirationTime = true }
    __temp[18] = { enchantID = 7, remainingTimeMs = 5000, chargesRemaining = 3, hasExpirationTime = false }`);
  addon.fire("UNIT_INVENTORY_CHANGED", "player");
  expect(playerAuras(addon).cells.map((c) => c.shown), "an enchant with no time left, or without a timer, shows nothing").toEqual([true, false, false]);
  addon.eval("__temp[17] = { remainingTimeMs = 5000, hasExpirationTime = { __secret = true } }");
  addon.fire("UNIT_INVENTORY_CHANGED", "player");
  expect(playerAuras(addon).cells[1].shown, "a hidden answer shows nothing").toBe(false);
  addon.eval("__temp[17] = { __secret = true }");
  addon.fire("UNIT_INVENTORY_CHANGED", "player");
  expect(playerAuras(addon).cells[1].shown, "nor does a hidden answer for the whole slot").toBe(false);
  expect(addon.eval("return ns.GetModule('PlayerAuras').CanListEnchants()"), "the client can list them").toBe(true);
});

it("your buffs: an enchant's sweep keeps its full length when it moves to another cell", () => {
  const addon = loggedIn(UNITS_ENV + ENGINE_ENV + WEAPONS_ENV + `GetTime = function() return 1000 end
    __enchants[1] = { { hasEnchant = true, timeLeft = 1800000, enchantIconID = "TEST-ONLY-ICON-Oil" } }`);
  addon.eval("__enchants[0][1].timeLeft = 300000 __enchants[1][1].timeLeft = 1200000");
  addon.fire("UNIT_INVENTORY_CHANGED", "player");
  expect(playerAuras(addon).cells[1], "the off hand, second: 1200 of 1800 seconds left").toMatchObject({ inv: 17, sweep: [400, 1800] });
  addon.eval("__enchants[0] = nil");
  addon.fire("UNIT_INVENTORY_CHANGED", "player");
  expect(playerAuras(addon).cells[0], "the main hand's ends: the off hand moves to the first cell and keeps its 1800 s length").toMatchObject({ inv: 17, sweep: [400, 1800] });
  addon.eval("__enchants[1][1].timeLeft = 1800000");
  addon.fire("UNIT_INVENTORY_CHANGED", "player");
  expect(playerAuras(addon).cells[0].sweep, "put on again: the sweep starts full").toEqual([1000, 1800]);
});

it("your buffs: the game's external defensives and deadly debuff frames go with its buff frames", () => {
  // TEST-ONLY the newer companions of the buff frames (Blizzard_BuffFrame on camelot and retail clients).
  const addon = loggedIn(UNITS_ENV + ENGINE_ENV + WEAPONS_ENV + `
    ExternalDefensivesFrame = CreateFrame("Frame", "ExternalDefensivesFrame", UIParent) ExternalDefensivesFrame:RegisterEvent("UNIT_AURA")
    DeadlyDebuffFrame = CreateFrame("Frame", "DeadlyDebuffFrame", UIParent)`);
  expect([putAway(addon, "ExternalDefensivesFrame"), putAway(addon, "DeadlyDebuffFrame"), addon.eval("return ExternalDefensivesFrame:IsEventRegistered('UNIT_AURA')")], "both put away, with no events").toEqual([true, true, false]);
  const older = loggedIn(UNITS_ENV + ENGINE_ENV + WEAPONS_ENV);
  expect([putAway(older, "BuffFrame"), older.eval("return #ns.errors")], "a client without them hides its buff frames and loads cleanly").toEqual([true, 0]);
});

it("your buffs: the enchant switch, and clients without enchant info", () => {
  expectErrors(AURA_FALLBACK, "event WEAPON_ENCHANT_CHANGED: not on this client");
  const addon = loggedIn(UNITS_ENV + ENGINE_ENV + WEAPONS_ENV + CLICK_LUA);
  addon.slash("");
  expect(addon.eval('for _, p in ipairs(ns.Options.PAGES) do if p.key == "map" then for _, r in ipairs(p.rows()) do if r[2] == "Your buffs and debuffs are on the Unit frames page." then return true end end end end'), "the Map page, where they were, points to the Unit frames page").toBe(true);
  addon.eval('ns.Options.Show("unitframes")');
  expect(addon.eval('return __click("Weapon enchants in front")') && playerAuras(addon).cells[0].shown, "turning enchants off hides them at once").toBe(false);
  expect(playerAuras(addon).x, "and the buffs take the corner").toBe(0);
  expect(addon.eval('return __click("Icon size") and VanguardDB.profiles.Default.PlayerAuras.size'), "the icon size is on the page").toBe(36);
  const bare = loggedIn(UNITS_ENV + ENGINE_ENV + "GameTooltip = nil");
  expect(bare.eval("local PA = ns.GetModule('PlayerAuras') local c = PA.cells[1] c:GetScript('OnEnter')(c) c:GetScript('OnLeave')(c) return #PA.Enchants()"), "no enchant info on this client: no cells, and no tooltip to show").toBe(0);
  const old = loggedIn(UNITS_ENV + WEAPONS_ENV + "__wfgStub.noAuraContainer = true");
  expect(old.eval('return ns.GetModule("PlayerAuras").auras.frame.__kind'), "without the client's containers, Vanguard's own icons").toBe("Frame");
  const combat = createAddon({ savedVariables: SETUP_DONE });
  combat.eval(UNITS_ENV + WEAPONS_ENV + `C_EventUtils = { IsEventValid = function(e) return e ~= "WEAPON_ENCHANT_CHANGED" end }
    __caught = {} local keep = ns.Report ns.Report = function(where, err) __caught[#__caught + 1] = where .. ": " .. err keep(where, err) end`);
  setCombat(combat, true);
  combat.login();
  expect(combat.eval('return { ns.GetModule("PlayerAuras").cells == nil, BuffFrame:IsShown(), BuffFrame:IsEventRegistered("UNIT_AURA") }'), "logging in during a fight leaves the game's buff frame up and waits to build").toEqual([true, true, true]);
  setCombat(combat, false);
  expect(combat.eval('return { BuffFrame:IsShown(), BuffFrame:IsEventRegistered("UNIT_AURA") }'), "after the fight the game's frame is put away").toEqual([false, false]);
  expect(combat.eval("return ns.GetModule('PlayerAuras').cells[1]:IsShown() and table.concat(__caught, '\\n')"), "an event this client lacks is skipped and noted").toMatch(/event WEAPON_ENCHANT_CHANGED: not on this client/);
});

it("aura container timer options a client refuses, and the engine probe", () => {
  const addon = loggedIn(UNITS_ENV + ENGINE_ENV + CONTAINER_AURAS);
  // The timer options a fresh container's first icon got, with `refuse` refused by the client.
  const opts = (refuse) => addon.eval(`__wfgStub.refuseDurationOptions = ${refuse}
    local c = ns.Auras.Container(UIParent, __spec, "target") local o = c.frame.__groups[1].buttons[1].__durationText.opts
    return { formatter = o.textFormatter ~= nil, color = o.textColor ~= nil }`);
  const noColor = opts("{ textColor = true }");
  expect(noColor.formatter && !noColor.color, "a refused color keeps the formatter").toBeTruthy();
  const bare = opts("{ textColor = true, textFormatter = true }");
  expect(!bare.formatter && !bare.color, "a refused formatter falls back to the client's own text").toBeTruthy();
  const fresh = loggedIn(UNITS_ENV, { savedVariables: "VanguardDB = { profiles = { Default = { modules = { FrameAuras = false, PlayerAuras = false } } } }" });
  expect(fresh.eval("__wfgStub.inCombat = true return ns.AuraEngine.Available()") === false, "the probe waits for the end of combat").toBeTruthy();
  expect(fresh.eval("__wfgStub.inCombat = false return ns.AuraEngine.Available()") === true, "then asks once").toBeTruthy();
  // The default world's formatter is the client's (StringUtilDocumentation.lua, NumericRuleFormatterAPIDocumentation.lua), so
  // a client without one is made by taking it away.
  const bareClient = loggedIn(UNITS_ENV + CONTAINER_AURAS + "C_StringUtil.CreateNumericRuleFormatter = nil");
  expect(bareClient.eval('local c = ns.Auras.Container(UIParent, __spec, "target") return c.frame.__groups[1].buttons[1].__durationText.opts.textFormatter') === null, "a client without formatters or curves still gets its timer text").toBeTruthy();
});

it("aura containers without the engine (the fallback)", () => {
  expectErrors(AURA_FALLBACK);
  const addon = loggedIn(UNITS_ENV + CONTAINER_AURAS + `__wfgStub.noAuraContainer = true
    C_UnitAuras.GetAuraApplicationDisplayCount = function(unit, id) return id == 1 and "3*" or "" end`);
  const c = addon.eval(`__c = ns.Auras.Container(UIParent, __spec, "target")
    local g1, g2 = __c.groups[1], __c.groups[2]
    local function pos(icon) local p = icon.__points.TOPLEFT return p and { p.x, p.y } end
    return { backend = ns.Auras.BackendName(), filter = g2.filter, mine = { g1.icons[1].icon.__texture, g1.icons[2].icon.__texture },
      theirs = g2.icons[1]:IsShown() and g2.icons[1].icon.__texture, dup = g2.icons[2]:IsShown(), count = g1.icons[1].count:GetText(),
      ring = g1.icons[2].ring[1].__vertexColor, ringShown = g1.icons[2].ring[1].__shown, dim = g2.icons[1].icon.__desaturated,
      numbers = g1.icons[1].cooldown.__hideNumbers, font = g1.icons[1].cooldown.__countdown.__font ~= nil,
      p1 = pos(g1.icons[1]), p2 = pos(g1.icons[2]), p3 = pos(g2.icons[1]), events = __c.events.__unitEvents.UNIT_AURA[1] }`);
  expect(c.backend === "fallback", "without AuraContainer, Vanguard's own icons are used").toBeTruthy();
  expect(c.filter === "HARMFUL|!PLAYER", "the filter is read as written, '!' words and all (the client's reads take them: AuraUtil.lua:294-296)").toBeTruthy();
  expect(c.mine[0] === "MY-DOT" && c.mine[1] === "MY-CURSE" && c.theirs === "THEIR-DOT" && c.dup === false, "an aura an earlier group shows isn't shown twice").toBeTruthy();
  expect(c.count === "3*", "stacks use the client's display count (it formats hidden counts)").toBeTruthy();
  expect(c.ringShown && isTok(addon, c.ring, "curse") && c.dim === true, "debuff edges in their type's color; others' auras dimmed").toBeTruthy();
  expect(c.numbers === false && c.font, "timer icons show the client's countdown numbers in the theme's font").toBeTruthy();
  expect(c.p1[0] === 0 && c.p2[0] === 22 && c.p3[0] === 0 && c.p3[1] === -22, "icons flow right, and the second group starts a new row below").toBeTruthy();
  expect(c.events === "target", "the container follows its unit's UNIT_AURA").toBeTruthy();
  addon.eval('__ca["HARMFUL|PLAYER"] = { { icon = "A", auraInstanceID = 10 }, { icon = "B", auraInstanceID = 11 }, { icon = "C", auraInstanceID = 12 } }');
  addon.fire("UNIT_AURA", "target");
  const wrapped = addon.eval("local p = __c.groups[1].icons[3].__points.TOPLEFT return { p.x, p.y }");
  expect(wrapped[0] === 0 && wrapped[1] === -22, "a row wraps at the line size").toBeTruthy();
  addon.eval("__c:SetUnit(nil)");
  expect(addon.eval("return __c.groups[1].icons[1]:IsShown()") === false, "no unit: nothing shows").toBeTruthy();
});

it("fallback containers skip a UNIT_AURA that changes nothing they show, and re-anchor only when what shows moves", () => {
  expectErrors(AURA_FALLBACK);
  const addon = loggedIn(UNITS_ENV + CONTAINER_AURAS + "__wfgStub.noAuraContainer = true");
  addon.eval(`__c = ns.Auras.Container(UIParent, __spec, "target")
    __reads, __anchors = 0, 0
    local get = ns.Auras.Get
    -- TEST-ONLY spies: aura reads, and icons re-anchored.
    ns.Auras.Get = function(...) __reads = __reads + 1 return get(...) end
    for _, g in ipairs(__c.groups) do for _, icon in ipairs(g.icons) do
      local clear = icon.ClearAllPoints
      icon.ClearAllPoints = function(self) __anchors = __anchors + 1 return clear(self) end
    end end`);
  // UNIT_AURA on the target with this update info (Lua), then the reads and re-anchors it caused.
  const aura = (info) => addon.eval(`__reads, __anchors = 0, 0 __wfgStub.fire("UNIT_AURA", "target", ${info}) return { __reads, __anchors }`);
  expect(aura("{ updatedAuraInstanceIDs = { 99 }, removedAuraInstanceIDs = { 98 } }"), "auras it doesn't show changed: nothing read").toEqual([0, 0]);
  expect(aura("{ updatedAuraInstanceIDs = {}, addedAuras = {} }"), "an empty update: nothing read").toEqual([0, 0]);
  expect(aura("{ updatedAuraInstanceIDs = { 1 } }")[1], "one it shows changed: read again, nothing moves").toBe(0);
  // A fight in a dungeon hides the full-update flag (the client's secret boolean, which addon code may not test for
  // truth: Cliff's bug log, 2026-12-11): hidden, it counts as a full update, whichever answer it hides.
  for (const info of ["nil", "{ isFullUpdate = true }", "{ isFullUpdate = __wfgWorld.secret(true) }", "{ isFullUpdate = __wfgWorld.secret(false) }", "{ addedAuras = { {} } }", "{ removedAuraInstanceIDs = { 3 } }", "{ updatedAuraInstanceIDs = { { __secret = true } } }"]) {
    expect(aura(info)[0] > 0, `read again: ${info}`).toBe(true);
  }
  addon.eval('table.insert(__ca["HARMFUL|PLAYER"], { icon = "MY-THIRD", auraInstanceID = 5 })');
  const moved = aura("{ addedAuras = { { auraInstanceID = 5 } } }");
  const third = addon.eval("local p = __c.groups[1].icons[3].__points.TOPLEFT return { __c.groups[1].icons[3].icon.__texture, p.x, p.y }");
  expect([moved[1] > 0, third], "a new aura that shows: the icons are laid out again").toEqual([true, ["MY-THIRD", 0, -22]]);
  addon.eval('__ca["HARMFUL|PLAYER"][3].auraInstanceID = { __secret = true }');
  aura("nil");
  expect(aura("{ updatedAuraInstanceIDs = { 99 } }")[0] > 0, "while it shows an aura whose id is hidden, every update reads again").toBe(true);
});
it("fallback containers read in full after a boss fight, keystone or PvP match starts, when the client draws aura ids anew", () => {
  expectErrors(AURA_FALLBACK);
  const addon = loggedIn(UNITS_ENV + CONTAINER_AURAS + "__wfgStub.noAuraContainer = true");
  addon.eval(`__c = ns.Auras.Container(UIParent, __spec, "target") __reads = 0
    local get = ns.Auras.Get
    -- TEST-ONLY spy: aura reads.
    ns.Auras.Get = function(...) __reads = __reads + 1 return get(...) end`);
  // UNIT_AURA on the target for an aura it doesn't show, after `event` fired (none: nothing first); how many reads it caused.
  const after = (event) => addon.eval(`${event ? `__wfgStub.fire("${event}")` : ""} __reads = 0
    __wfgStub.fire("UNIT_AURA", "target", { updatedAuraInstanceIDs = { 99 } }) return __reads`);
  expect(after(null), "before: an aura it doesn't show changing reads nothing").toBe(0);
  for (const event of ["ENCOUNTER_START", "CHALLENGE_MODE_START", "PVP_MATCH_ACTIVE"]) {
    expect(after(event) > 0, `after ${event}: the old ids may name other auras, so it reads again`).toBe(true);
    expect(after(null), `then, with this round's ids noted, it skips again (${event})`).toBe(0);
  }
});

it("a fallback row steps over an aura the client refuses to read and still shows the ones after it", () => {
  expectErrors(AURA_FALLBACK);
  // TEST-ONLY: on the target, index 1 names an aura the client hides (its read raises, as the client's does) and index 2 a plain one.
  const addon = loggedIn(UNITS_ENV + `__wfgStub.noAuraContainer = true
    __ca = { ["HARMFUL|PLAYER"] = { { icon = "SECRET-DOT", auraInstanceID = 1 }, { icon = "MY-CURSE", auraInstanceID = 2 } } }
    __reads = 0
    C_UnitAuras = { GetAuraDataByIndex = function(unit, i, filter)
      local a = (__ca[filter] or {})[i]
      if unit ~= "player" then __reads = __reads + 1 end
      if unit ~= "player" and ((a and a.icon == "SECRET-DOT") or __refuseAll) then error("TEST-ONLY: Auras cannot be accessed when secret while tainted") end
      return a
    end }`);
  // The row's first two icons: shown and texture.
  const row = () => addon.eval(`local g = ns.Auras.Container(UIParent, { point = { "TOPLEFT", UIParent, "BOTTOMLEFT", 0, -3 }, grow = "RIGHT", growY = "DOWN", lineSize = 60,
      groups = { { filter = "HARMFUL|PLAYER", max = 3, size = 20, debuff = true } } }, "target").groups[1]
    return { g.icons[1]:IsShown() and g.icons[1].icon.__texture, g.icons[2]:IsShown() }`);
  expect(row(), "the plain aura at index 2 takes the first icon").toEqual(["MY-CURSE", false]);
  const errors = addon.eval("__refuseAll = true __reads = 0 return #ns.errors");
  expect([row(), addon.eval("return #ns.errors")], "every read refused: no icons, no error").toEqual([[false, false], errors]);
  expect(addon.eval("return __reads"), "and the pass gives up after 16 refusals").toBe(17);
});

// TEST-ONLY client whose aura read errors on the words CROWD_CONTROL and RAID_IN_COMBAT, as a client that doesn't know them would.
const REJECTING_AURAS = `__wfgStub.noAuraContainer = true
  __reads = {}
  __auras = { HARMFUL = { { icon = "FIRST-HARMFUL", auraInstanceID = 1 } }, ["HARMFUL|PLAYER"] = { { icon = "MY-DOT", auraInstanceID = 2 } },
    ["HARMFUL|RAID"] = { { icon = "CURSE", dispelName = "Magic", auraInstanceID = 3 } }, ["HELPFUL|PLAYER"] = { { icon = "HOT", auraInstanceID = 4 } } }
  C_UnitAuras = { GetAuraDataByIndex = function(unit, i, filter)
    __reads[#__reads + 1] = unit .. " " .. filter
    if filter:find("CROWD_CONTROL") or filter:find("RAID_IN_COMBAT") then error("TEST-ONLY: unknown aura filter " .. filter) end
    return (__auras[filter] or {})[i]
  end }
  function __n(s) local k = 0 for _, r in ipairs(__reads) do if r == s then k = k + 1 end end return k end
  function __errs(s) local k = 0 for _, e in ipairs(ns.errors) do if e.text:find(s, 1, true) then k = k + 1 end end return k end
`;

it("aura filter words this client rejects are dropped for the session", () => {
  expectErrors(AURA_FALLBACK, "aura filter HARMFUL|CROWD_CONTROL: this client rejects it; reading HARMFUL", "aura filter HELPFUL|PLAYER|RAID_IN_COMBAT: this client rejects it; reading HELPFUL|PLAYER",
    "aura filter HARMFUL|PLAYER|!CROWD_CONTROL: this client rejects it; reading HARMFUL|PLAYER");
  const addon = loggedIn(UNITS_ENV + REJECTING_AURAS);
  expect(addon.eval('return ns.Auras.Filter("HARMFUL|CROWD_CONTROL")'), "the unknown word goes").toBe("HARMFUL");
  expect(addon.eval('return ns.Auras.Filter("HELPFUL|PLAYER|RAID_IN_COMBAT")'), "a known qualifier stays").toBe("HELPFUL|PLAYER");
  expect(addon.eval('return ns.Auras.Filter("HARMFUL|RAID")'), "an accepted filter is unchanged").toBe("HARMFUL|RAID");
  addon.eval(`__spec = { point = { "TOPLEFT", UIParent, "BOTTOMLEFT", 0, -3 }, grow = "RIGHT", growY = "UP", lineSize = 60,
    groups = { { filter = "HARMFUL|CROWD_CONTROL", max = 1, size = 20, debuff = true }, { filter = "HARMFUL|PLAYER|!CROWD_CONTROL", max = 2, size = 20, debuff = true },
      { filter = "HELPFUL|PLAYER|RAID_IN_COMBAT", max = 1, size = 20 } } }
    __c = ns.Auras.Container(UIParent, __spec, "target")`);
  expect(addon.eval("local g = __c.groups return { g[1].icons[1].icon.__texture, g[2].icons[1].icon.__texture, g[3].icons[1].icon.__texture }"),
    "the crowd-control slot shows the first debuff; the other groups read what they asked for").toEqual(["FIRST-HARMFUL", "MY-DOT", "HOT"]);
  addon.eval('__c:Refresh() __c:Refresh() ns.Auras.Container(UIParent, __spec, "target") ns.Auras.Filter("HARMFUL|RAID") ns.Auras.Filter("HARMFUL|RAID")');
  expect(addon.eval('return __n("player HARMFUL|CROWD_CONTROL")'), "the whole filter is probed once").toBe(1);
  expect(addon.eval('return __n("player HELPFUL|PLAYER|RAID_IN_COMBAT")'), "the other rejected filter is probed once").toBe(1);
  expect(addon.eval('return __n("player HARMFUL|RAID")'), "an accepted filter is probed once").toBe(1);
  expect(addon.eval('return __n("target HARMFUL|CROWD_CONTROL")'), "no real read uses the rejected filter").toBe(0);
  expect(addon.eval('return __errs("aura filter HARMFUL|CROWD_CONTROL")'), "one report per rejected filter").toBe(1);
  expect(addon.eval('return __errs("aura filter HELPFUL|PLAYER|RAID_IN_COMBAT")')).toBe(1);
  expect(addon.eval('return __errs("aura filter HARMFUL|RAID")'), "nothing is reported for an accepted filter").toBe(0);
  expect(addon.eval('for _, e in ipairs(ns.errors) do if e.text:find("aura filter HARMFUL|CROWD_CONTROL", 1, true) then return e.text end end'),
    "the entry says what is read instead").toBe("aura filter HARMFUL|CROWD_CONTROL: this client rejects it; reading HARMFUL");
  expect(addon.chat().filter((l) => l.includes("aura filter HARMFUL|CROWD_CONTROL")).length, "and chat says so once").toBe(1);
});

it("a client that rejects every aura filter word keeps the filter and shows no auras", () => {
  expectErrors(AURA_FALLBACK, "aura filter HARMFUL|CROWD_CONTROL: no part of it is known to this client",
    "aura filter HARMFUL|CROWD_CONTROL|INCLUDE_NAME_PLATE_ONLY: no part of it is known to this client", "aura filter HARMFUL|PLAYER|!CROWD_CONTROL|INCLUDE_NAME_PLATE_ONLY: no part of it is known to this client",
    "aura filter HARMFUL|!PLAYER|!CROWD_CONTROL|INCLUDE_NAME_PLATE_ONLY: no part of it is known to this client",
    "aura filter HARMFUL: no part of it is known to this client", "aura filter HELPFUL: no part of it is known to this client");
  const addon = loggedIn(UNITS_ENV + `__wfgStub.noAuraContainer = true
    C_UnitAuras = { GetAuraDataByIndex = function() error("TEST-ONLY: no filters") end }`);
  expect(addon.eval('return ns.Auras.Filter("HARMFUL|CROWD_CONTROL")'), "nothing better to read: the filter is kept").toBe("HARMFUL|CROWD_CONTROL");
  expect(addon.eval('return ns.Auras.Get("target", 1, "HARMFUL|CROWD_CONTROL")'), "and the read gives no aura").toBe(null);
  expect(addon.eval('local k, text = 0 for _, e in ipairs(ns.errors) do if e.text:find("aura filter HARMFUL|CROWD_CONTROL: no", 1, true) then k, text = k + 1, e.text end end return { k, text }'))
    .toEqual([1, "aura filter HARMFUL|CROWD_CONTROL: no part of it is known to this client"]);
});

it("an aura filter first asked for while the client hides auras is probed once they can be read, with no false report", () => {
  expectErrors("aura filter HARMFUL|CROWD_CONTROL: this client rejects it; reading HARMFUL");
  const addon = loggedIn(UNITS_ENV + REJECTING_AURAS + `
    local read = C_UnitAuras.GetAuraDataByIndex
    C_UnitAuras.GetAuraDataByIndex = function(...)
      if __wfgWorld.aurasSecret then error("TEST-ONLY: Auras cannot be accessed when secret while tainted") end
      return read(...)
    end`);
  addon.eval("__wfgWorld.aurasSecret = true");
  expect(addon.eval('return { ns.Auras.Filter("HARMFUL|RAID"), ns.Auras.Filter("HARMFUL|CROWD_CONTROL") }'), "auras hidden: both pass through as they are").toEqual(["HARMFUL|RAID", "HARMFUL|CROWD_CONTROL"]);
  expect(addon.eval('return __errs("aura filter")'), "and nothing is reported").toBe(0);
  addon.eval("__wfgWorld.aurasSecret = false");
  expect(addon.eval('return { ns.Auras.Filter("HARMFUL|RAID"), ns.Auras.Filter("HARMFUL|CROWD_CONTROL") }'), "readable again: probed then, the unknown word alone dropped").toEqual(["HARMFUL|RAID", "HARMFUL"]);
});

it("aura filters pass through on a client without the aura read", () => {
  const bare = loggedIn();
  expect(bare.eval('return ns.Auras.Filter("HARMFUL")'), "no C_UnitAuras: unchanged").toBe("HARMFUL");
  expect(bare.eval("return ns.Auras.Filter(nil)"), "no filter: none").toBe(null);
  expect(bare.eval('return ns.Auras.Get("target", 1, "HARMFUL")')).toBe(null);
  expect(bare.eval('local k = 0 for _, e in ipairs(ns.errors) do if e.text:find("aura filter", 1, true) then k = k + 1 end end return k'), "nothing is reported").toBe(0);
});

it("the raid dispel highlight reads through the stripped filter on the fallback", () => {
  expectErrors(AURA_FALLBACK, "aura filter HARMFUL|RAID: this client rejects it; reading HARMFUL", "aura filter HELPFUL|PLAYER|RAID: this client rejects it; reading HELPFUL|PLAYER",
    "aura filter HARMFUL|!RAID: this client rejects it; reading HARMFUL");
  const addon = loggedIn(UNITS_ENV + RAID_ENV + `__wfgStub.noAuraContainer = true
    __errors = 0
    C_UnitAuras = { GetAuraDataByIndex = function(unit, i, filter)
      if filter:find("RAID") then error("TEST-ONLY: unknown aura filter " .. filter) end
      return unit == "raid1" and filter == "HARMFUL" and i == 1 and { icon = "CURSE", dispelName = "Magic", auraInstanceID = 21 } or nil
    end }`);
  addon.eval('__spawn(1, "raid1")');
  setCombat(addon, true);
  addon.fire("UNIT_AURA", "raid1");
  expect(addon.eval("return Vanguard_RaidUnitButton1.dispel:IsShown()"), "the highlight is painted from the HARMFUL read").toBe(true);
  expect(isTok(addon, addon.eval("return Vanguard_RaidUnitButton1.dispel.edges[1].__vertexColor"), "magic")).toBe(true);
  expect(addon.eval('return ns.Auras.Filter("HARMFUL|RAID")')).toBe("HARMFUL");
  expect(addon.eval('local k = 0 for _, e in ipairs(ns.errors) do if e.text:find("aura filter HARMFUL|RAID", 1, true) then k = k + e.count end end return k'), "one report").toBe(1);
});

const PROBE_WHERE = "aura containers (using Vanguard's own icons)";

// The number of caught errors whose text holds `text`, and the count of the first of them.
const errorsWith = (addon, text) => addon.eval(`local n, count = 0, 0
  for _, e in ipairs(ns.errors) do if e.text:find(${JSON.stringify(text)}, 1, true) then n, count = n + 1, count == 0 and e.count or count end end
  return { n, count }`);

// TEST-ONLY client whose AuraContainer template gives a plain frame: one without the engine's methods.
const BAD_TEMPLATE_ENV = `
  local real = CreateFrame
  CreateFrame = function(kind, name, parent, template) if kind == "AuraContainer" then return real("Frame", name, parent) end return real(kind, name, parent, template) end
  __wfgStub.transparent[CreateFrame] = true
`;

it("the engine probe refuses an AuraContainer without AddAuraGroup", () => {
  expectErrors("aura containers (using Vanguard's own icons): the client's AuraContainer has no AddAuraGroup");
  const addon = loggedIn(UNITS_ENV + CONTAINER_AURAS + BAD_TEMPLATE_ENV);
  expect(addon.eval("return ns.AuraEngine.Available()"), "a frame without the engine's methods is no engine").toBe(false);
  const c = addon.eval(`__c = ns.Auras.Container(UIParent, __spec, "target") local other = ns.Auras.Container(UIParent, __spec, "target")
    return { kind = __c.frame.__kind, backend = ns.Auras.BackendName(), icon = __c.groups[1].icons[1].icon.__texture, otherKind = other.frame.__kind }`);
  expect(c, "the fallback builds the containers, and reads the auras").toEqual({ kind: "Frame", backend: "fallback", icon: "MY-DOT", otherKind: "Frame" });
  expect(errorsWith(addon, PROBE_WHERE), "the probe answered once, in one entry").toEqual([1, 1]);
  expect(addon.eval(`for _, e in ipairs(ns.errors) do if e.text:find("${PROBE_WHERE}", 1, true) then return e.text end end`), "which names the missing method").toMatch(/: the client's AuraContainer has no AddAuraGroup$/);
  addon.slash("status");
  expect(chatHas(addon, /auras on the fallback/), "/vg status says so").toBe(true);
});

const REFUSED_WHERE = "aura container (switching to Vanguard's own icons)";

// TEST-ONLY client whose AuraContainer has every method, but whose SetUnit errors.
const REFUSING_ENV = `
  local real = CreateFrame
  CreateFrame = function(kind, ...) local f = real(kind, ...) if kind == "AuraContainer" then f.SetUnit = function() error("TEST-ONLY: SetUnit refused") end end return f end
  __wfgStub.transparent[CreateFrame] = true
`;

it("a container the client refuses after the probe retires the engine for the session", () => {
  expectErrors(/^aura container \(switching to Vanguard's own icons\): eval:\d+: TEST-ONLY: SetUnit refused$/, /^aura container \(switching to Vanguard's own icons\): eval:\d+: TEST-ONLY: no more containers$/);
  const off = { savedVariables: "VanguardDB = { profiles = { Default = { modules = { FrameAuras = false, PlayerAuras = false } } } }" };
  const addon = loggedIn(UNITS_ENV + ENGINE_ENV + CONTAINER_AURAS + REFUSING_ENV, off);
  expect(addon.eval("return ns.AuraEngine.Available()"), "the probe sees the methods, so the engine is in").toBe(true);
  const c = addon.eval(`__c = ns.Auras.Container(UIParent, __spec, "target")
    local hidden = true for _, w in ipairs(__wfgStub.frames) do if w.__kind == "AuraContainer" and w.__shown then hidden = false end end
    return { kind = __c.frame.__kind, available = ns.AuraEngine.Available(), backend = ns.Auras.BackendName(), icon = __c.groups[1].icons[1].icon.__texture, hidden = hidden }`);
  expect(c, "the refused container is built by the fallback, and the engine is retired").toEqual({ kind: "Frame", available: false, backend: "fallback", icon: "MY-DOT", hidden: true });
  expect(addon.eval("return ns.Client.has.auraContainer"), "a retired engine no longer counts as a capability of the client").toBe(false);
  addon.slash("status");
  expect(chatHas(addon, /Client has: [^·]*· {2}lacks: auraContainer(,|$)/), "/vg status lists the aura container as lacking").toBe(true);
  expect(chatHas(addon, /Client has: [^·]*auraContainer[^·]*·/), "and no longer under what the client has").toBe(false);
  expect(addon.eval("return ns.errors[#ns.errors].text"), "the refusal is kept under its own label").toMatch(/^aura container \(switching to Vanguard's own icons\): .*TEST-ONLY: SetUnit refused$/);
  expect(addon.eval('return ns.Auras.Container(UIParent, __spec, "target").frame.__kind'), "the next container goes straight to the fallback").toBe("Frame");
  expect(errorsWith(addon, REFUSED_WHERE), "and the engine is never tried again: one entry, seen once").toEqual([1, 1]);
  addon.eval("__c:SetUnit(nil) __c:Refresh()");
  expect(addon.eval("return __c.groups[1].icons[1]:IsShown()"), "the fallback container is fully usable").toBe(false);
  const noMore = loggedIn(UNITS_ENV + ENGINE_ENV + CONTAINER_AURAS + `local n, real = 0, CreateFrame
    CreateFrame = function(kind, ...) if kind == "AuraContainer" then n = n + 1 if n > 1 then error("TEST-ONLY: no more containers") end end return real(kind, ...) end
    __wfgStub.transparent[CreateFrame] = true`, off);
  expect(noMore.eval("return ns.AuraEngine.Available()"), "the probe's container is the first and only one the client makes").toBe(true);
  expect(noMore.eval('local c = ns.Auras.Container(UIParent, __spec, "target") return { c.frame.__kind, ns.AuraEngine.Available(), ns.errors[#ns.errors].text }'),
    "a CreateFrame that errors retires the engine the same way").toEqual(["Frame", false, expect.stringMatching(/^aura container \(switching.*TEST-ONLY: no more containers$/)]);
});

it("raid tiles built after the engine retires get the fallback highlight", () => {
  expectErrors(/^aura container \(switching to Vanguard's own icons\): eval:\d+: TEST-ONLY: SetUnit refused$/);
  const addon = loggedIn(UNITS_ENV + RAID_ENV + AURA_ENV + ENGINE_ENV + REFUSING_ENV);
  addon.eval('__spawn(1, "raid1")');
  const b = addon.eval(`local b = Vanguard_RaidUnitButton1
    return { legacy = b.debuffRow.groups ~= nil, highlight = b.dispel ~= nil, backend = ns.Auras.BackendName(), first = b.debuffRow.groups[1].icons[1].icon.__texture }`);
  expect(b, "the tile's rows are fallback containers with the fallback's dispel highlight").toEqual({ legacy: true, highlight: true, backend: "fallback", first: "TEST-ONLY-CURSE" });
  expect(errorsWith(addon, REFUSED_WHERE), "one refusal at login, and no other container tried the engine").toEqual([1, 1]);
});

// TEST-ONLY client whose AuraContainer anchored at the bottom right (the raid HoT row) refuses its layout.
const HOT_REFUSING_ENV = `
  local real = CreateFrame
  CreateFrame = function(kind, ...) local f = real(kind, ...)
    if kind == "AuraContainer" then
      local anchor = f.SetFlowLayoutAnchorPoint
      f.SetFlowLayoutAnchorPoint = function(self, point, ...) if point == "BOTTOMRIGHT" then self.SetFlowLayoutMaximumLineSize = function() error("TEST-ONLY: HoT row refused") end end return anchor(self, point, ...) end
    end
    return f
  end
  __wfgStub.transparent[CreateFrame] = true
`;

it("a raid tile whose second container is refused keeps one dispel highlight", () => {
  expectErrors(/^aura container \(switching to Vanguard's own icons\): eval:\d+: TEST-ONLY: HoT row refused$/);
  const addon = loggedIn(UNITS_ENV + RAID_ENV + AURA_ENV + ENGINE_ENV + HOT_REFUSING_ENV);
  addon.eval('__spawn(1, "raid1")');
  const b = addon.eval(`local b = Vanguard_RaidUnitButton1
    return { debuffs = b.debuffRow.frame.__kind, hots = b.hotRow.groups ~= nil, highlight = b.dispel ~= nil, available = ns.AuraEngine.Available(),
      registered = #b.debuffRow.frame.__groups[1].buttons[1].__dispel }`);
  expect(b, "the debuff row stays on the engine with the client's highlight, and the tile adds no second one").toEqual({ debuffs: "AuraContainer", hots: true, highlight: false, available: false, registered: 10 });
  expect(errorsWith(addon, REFUSED_WHERE), "the HoT row was refused once").toEqual([1, 1]);
  addon.eval('__spawn(2, "raid1")');
  expect(addon.eval("return Vanguard_RaidUnitButton2.dispel ~= nil"), "tiles built after the retirement use the fallback highlight").toBe(true);
});

it("aura colors and stacks when the client hides the values", () => {
  expectErrors(/^aura stack text: eval:\d+: TEST-ONLY$/);
  const addon = loggedIn(UNITS_ENV + ENGINE_ENV + `
    C_UnitAuras = { GetAuraDispelTypeColor = function(unit, id, curve) __curve = curve return CreateColor(0.1, 0.2, 0.3) end,
      GetAuraApplicationDisplayCount = function() error("TEST-ONLY") end }`);
  const out = addon.eval(`local A = ns.Auras
    local r, g, b = A.DispelColor("target", { auraInstanceID = 5, dispelName = { __secret = true } })
    return { color = { r, g, b }, points = #__curve.points, step = __curve.type, plain = { A.DispelColor("target", { dispelName = "Poison" }) },
      typeless = A.DispelToken(nil), unknown = A.DispelToken("Enrage"), stacks = A.StackText("target", { auraInstanceID = 5, applications = 4 }),
      one = A.StackText("target", { applications = 1 }), hidden = A.StackText("target", { applications = { __secret = true } }) }`);
  expect(out.color[0] === 0.1 && out.points === 7 && out.step === 1, "a hidden type is colored by the client through the theme's curve").toBeTruthy();
  expect(isTok(addon, out.plain, "poison") && out.typeless === "bad" && out.unknown === "bad", "plain types use their token; none or unknown is 'bad'").toBeTruthy();
  expect(out.stacks === "4" && out.one === "" && out.hidden === "", "stacks: plain counts above 1 when the client's formatter fails; nothing when hidden").toBeTruthy();
  expect(addon.eval("return ns.errors[#ns.errors].count") === 1 && !chatHas(addon, /aura stack text/), "the formatter's failure is kept for /vg errors, never printed").toBe(true);
  const noCurve = loggedIn(UNITS_ENV + `C_UnitAuras = { GetAuraDispelTypeColor = function() return nil end }`);
  expect(noCurve.eval('return ns.Auras.DispelToken("Magic")') === "magic" && isTok(noCurve, noCurve.eval('return { ns.Auras.DispelColor("target", { dispelName = { __secret = true } }) }'), "bad"), "no curve support: a hidden type shows as 'bad'").toBeTruthy();
});

it("a hidden debuff type follows the Safer colours a High contrast variant turns on, as a plain type does", () => {
  const addon = loggedIn(UNITS_ENV + `
    C_UnitAuras = { GetAuraDispelTypeColor = function(unit, id, curve) return curve:Evaluate(1) end }`);
  // The Magic color of a hidden-type aura and of a plain one, as a hex.
  const magic = () => addon.eval(`local A = ns.Auras
    local hidden = { A.DispelColor("target", { auraInstanceID = 5, dispelName = { __secret = true } }) }
    return { hidden = ns.Theme.Hex("magic"), curve = string.format("%02x%02x%02x", hidden[1] * 255 + 0.5, hidden[2] * 255 + 0.5, hidden[3] * 255 + 0.5) }`);
  const before = magic();
  expect(before.curve, "before: the curve holds the plain Magic color").toBe(before.hidden.slice(2, 8));
  addon.slash("variant contrast");
  const after = magic();
  expect([after.curve, after.hidden === before.hidden], "after High contrast: the hidden type takes the new Magic color at once").toEqual([after.hidden.slice(2, 8), false]);
});

it("H36-1-2: the test client's stack text is the game's: text, empty under two stacks, '*' over the cap, a hidden count kept hidden", () => {
  const addon = loggedIn(`__wfgWorld.units.player.auras = { { auraInstanceID = 1, applications = 1 }, { auraInstanceID = 2, applications = 3 },
    { auraInstanceID = 3, applications = 120 }, { auraInstanceID = 4, applications = __wfgWorld.secret(5) } }`);
  const out = addon.eval(`local A = ns.Auras
    local text = function(id) return A.StackText("player", { auraInstanceID = id }) end
    return { text(1), text(2), text(3), text(9) == nil, select("#", C_UnitAuras.GetAuraApplicationDisplayCount("player", 9, 2, 99)),
      ns.IsSecret(text(4)), C_UnitAuras.GetAuraApplicationDisplayCount("player", 1, 1) }`);
  // No aura answers nothing: UnitAuraDocumentation.lua:128-148 GetAuraApplicationDisplayCount is
  // RequiresValidUnitAuraInstance, whose FailureMode is ReturnNothing (UnitAuraSharedDocumentation.lua:39-41).
  expect(out, "one stack '', three '3', past 99 '*', no aura nothing, hidden stays hidden, a minimum of 1 shows '1'").toEqual(["", "3", "*", true, 0, true, "1"]);
});

it("a hidden aura id is never handed to the client's color, stack or duration calls (it refuses one from addons); the plain fallbacks show", () => {
  const addon = loggedIn(UNITS_ENV + ENGINE_ENV + `__asked = 0
    C_UnitAuras = { GetAuraDispelTypeColor = function() __asked = __asked + 1 return CreateColor(0.1, 0.2, 0.3) end,
      GetAuraApplicationDisplayCount = function() __asked = __asked + 1 return "9" end,
      GetAuraDuration = function() __asked = __asked + 1 end }`);
  const out = addon.eval(`local A, id = ns.Auras, { __secret = true }
    local cd = CreateFrame("Cooldown")
    A.Sweep(cd, "target", { auraInstanceID = id, duration = 10, expirationTime = 20 })
    return { stacks = A.StackText("target", { auraInstanceID = id, applications = 3 }), color = { A.DispelColor("target", { auraInstanceID = id, dispelName = { __secret = true } }) },
      swept = cd.__durationObject == nil, asked = __asked }`);
  expect([out.stacks, out.swept, out.asked], "plain stacks, the numbers' sweep, and the client never asked").toEqual(["3", true, 0]);
  expect(isTok(addon, out.color, "bad"), "a hidden type with a hidden id shows as 'bad'").toBe(true);
});

// A debuff button's badge as the client drew it: { back = [shown, alpha, r, g, b, the texture's own alpha],
// letter = [shown, glyph or false, alpha, r, g, b] } (the badge is the last two textures it was handed).
const badgeOf = (addon, lua) => addon.eval(`local d = (${lua}).__dispel
  local back, letter = d[#d - 1].texture, d[#d].texture
  local bc, lc = back.__vertexColor or {}, letter.__vertexColor or {}
  return { back = { back:IsShown(), bc[4], bc[1], bc[2], bc[3], back:GetAlpha() },
    letter = { letter:IsShown(), (letter.__texture or ""):match("(Dispel%a+)$") or false, lc[4], lc[1], lc[2], lc[3] } }`);

it("dispel badges (#235): a debuff icon carries its type's letter on a dark backing, handed to the client so hidden types keep theirs", () => {
  const addon = loggedIn(UNITS_ENV + ENGINE_ENV + CONTAINER_AURAS);
  addon.eval('__c = ns.Auras.Container(UIParent, __spec, "target") __g = __c.frame.__groups[1]');
  const magic = badgeOf(addon, "__g.buttons[1]");
  expect([magic.back.slice(0, 2), magic.back[5], magic.letter.slice(0, 3), isTok(addon, magic.letter.slice(3), "magic")], "a Magic debuff: the backing at 0.8 (its own alpha) and one M at full strength in the magic color").toEqual([[true, 1], 0.8, [true, "DispelMagic", 1], true]);
  const curse = badgeOf(addon, "__g.buttons[2]");
  expect([curse.letter.slice(0, 2), isTok(addon, curse.letter.slice(3), "curse")], "a Curse debuff: the same letter texture shows a C in the curse color").toEqual([[true, "DispelCurse"], true]);
  expect(addon.eval("return #__g.buttons[1].__dispel"), "four edge strips, the backing and one letter").toBe(6);
  expect(addon.eval("local b = __g.buttons[1].__dispel[5].texture return { b:GetWidth(), b.__points.TOPLEFT ~= nil }"), "0.45 of the icon (8 at the least), in its top-left corner").toEqual([Math.max(8, addon.eval("return __spec.groups[1].size") * 0.45), true]);
});

it("H36-1-1: a raid tile's engine edge keeps its full color when the client drops color-map alpha", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + AURA_ENV + ENGINE_ENV + " __wfgStub.dispelColorRGB = true");
  addon.eval('__spawn(1, "raid1")');
  const i = indicators(addon);
  expect([i.dispel.edgeShown, isTok(addon, i.dispel.edge, "magic"), i.dispel.edgeAlpha], "the type's color, the texture opaque").toEqual([true, true, 1]);
});

it("H36-1-1: the engine's badge never leans on color alpha, so a client that drops it still shows one letter per debuff", () => {
  const addon = loggedIn(UNITS_ENV + ENGINE_ENV + CONTAINER_AURAS + " __wfgStub.dispelColorRGB = true");
  addon.eval('__c = ns.Auras.Container(UIParent, __spec, "target") __g = __c.frame.__groups[1]');
  const alphas = addon.eval(`local out = {} for i = 5, 6 do for _, c in pairs(__g.buttons[1].__dispel[i].opts.customDispelColorMap) do out[#out + 1] = c.a end end return out`);
  expect(alphas.every((a) => a === 1), "no badge color carries an alpha below 1").toBe(true);
  const magic = badgeOf(addon, "__g.buttons[1]");
  expect([magic.back[0], magic.back[5], magic.letter.slice(0, 2)], "a Magic debuff: the backing still at 0.8 and its M alone").toEqual([true, 0.8, [true, "DispelMagic"]]);
  addon.eval('__ca["HARMFUL|PLAYER"][1].dispelName = "Bleed" __c:Refresh()');
  const bleed = badgeOf(addon, "__g.buttons[1]");
  expect([bleed.back[0], addon.eval("return __g.buttons[1].__dispel[5].texture.__texture"), bleed.letter[1]], "a Bleed: the client clears the backing's and the letter's art, so no badge draws").toEqual([true, null, false]);
});

it("dispel badges on Vanguard's own icons: shown for a type it can read, never for none or a hidden one (#235)", () => {
  const addon = loggedIn('__f = ns.Auras.Icon(UIParent, 12, { size = 12, debuff = true })');
  // The badge parts shown on __f: { back, the letters shown }.
  const shown = () => addon.eval(`local b, out = __f.badge, {} for k, t in pairs(__f.badge.letters) do if t:IsShown() then out[#out + 1] = k end end return { b.back:IsShown(), out[1] or false, #out }`);
  expect(addon.eval("return __f.badge.back:GetWidth()"), "never smaller than 8 units").toBe(8);
  addon.eval('ns.Auras.Show(__f, "player", { icon = "P", dispelName = "Poison" })');
  expect(shown(), "a Poison debuff: the backing and its P").toEqual([true, "Poison", 1]);
  for (const kind of ["nil", "{ __secret = true }", '"Enrage"']) {
    addon.eval(`ns.Auras.Show(__f, "player", { icon = "X", dispelName = ${kind} })`);
    expect(shown(), `no badge for ${kind}`).toEqual([false, false, 0]);
  }
});

it("aura icons: the timer sits on the bottom edge, the stack count top right, the type badge smaller, none over another on a 30 icon (B4-2)", () => {
  const addon = loggedIn(`__f = CreateFrame("Frame", nil, UIParent) __f:SetPoint("CENTER")
    __p = ns.Auras.Dress(__f, { size = 30, debuff = true, timer = true })
    __p.timer:SetText("29m") __p.count:SetText("5")
    __p.badge.back:Show()`);
  // The first anchor of one of the icon's texts: { point, x, y }.
  const point = (part) => addon.eval(`local p = __p.${part}.__points local name = next(p) local q = p[name] return { name, q.x, q.y }`);
  expect(point("timer"), "the timer on the icon's bottom edge").toEqual(["BOTTOM", 0, 1]);
  expect(point("count"), "the stack count in the top right corner").toEqual(["TOPRIGHT", -1, -1]);
  // A part's rect: { left, bottom, right, top }.
  const box = (part) => addon.eval(`local r = __p.${part} return { r:GetLeft(), r:GetBottom(), r:GetRight(), r:GetTop() }`);
  const [badge, timer, count] = [box("badge.back"), box("timer"), box("count")];
  // Whether two rects share no area.
  const apart = (a, b) => a[2] <= b[0] || b[2] <= a[0] || a[3] <= b[1] || b[3] <= a[1];
  expect([apart(badge, timer), apart(badge, count), apart(timer, count)], "the badge, the timer and the count do not overlap").toEqual([true, true, true]);
  expect(badge[2] - badge[0], "a 30 icon's badge is 0.45 of it").toBeCloseTo(13.5, 5);
  const fallback = loggedIn('__i = ns.Auras.Icon(UIParent, 30, { size = 30, debuff = true, timer = true })');
  expect(fallback.eval("local fs = __i.cooldown:GetCountdownFontString() local q = fs.__points.BOTTOM return { q.x, q.y }"), "the fallback icons' countdown numbers go to the bottom edge too").toEqual([0, 1]);
});

it("raid indicators: small icons down the tile's right edge, from the client's own filters", () => {
  const sv = 'VanguardDB = { profiles = { Default = { RaidAuras = { indicator1 = "defensive", indicator2 = "dispel", indicator3 = "bogus" } } }, chars = {} }';
  const addon = loggedIn(UNITS_ENV + RAID_ENV + AURA_ENV + ENGINE_ENV, { savedVariables: sv });
  addon.eval('__spawn(1, "raid1"); __spawn(3, "raid3")');
  const rows = addon.eval(`local b = Vanguard_RaidUnitButton1 local out = { n = #b.indRows }
    for i, row in ipairs(b.indRows) do local g = row.frame.__groups[1] out[i] = { g.filter, g.opts.maxFrameCount, row.frame.__unit, row.frame.__points.TOPRIGHT.x, row.frame.__points.TOPRIGHT.y } end
    return out`);
  expect(rows.n, "an unknown source gets no slot").toBe(2);
  expect([rows[1][0], rows[1][1], rows[1][2], rows[2][0]], "one icon per slot, on the chosen filters, following the tile's unit").toEqual(["HELPFUL|BIG_DEFENSIVE", 1, "raid1", "HARMFUL|RAID"]);
  expect([rows[1][3], rows[1][4], rows[2][3] < rows[1][3]], "the first slot is on the right edge under the missing-buff mark; a short tile fills a second column").toEqual([-2, -14, true]);
  expect(addon.eval("return Vanguard_RaidUnitButton3.indRows[1].frame.__shown"), "the offline show no indicators").toBe(false);
  addon.eval('Vanguard_RaidUnitButton1:SetAttribute("unit", nil)');
  expect(addon.eval("local b = Vanguard_RaidUnitButton1 return { tostring(b.indRows[1].frame.__unit), b.indUnit == nil }"), "an emptied tile lets go of its unit").toEqual(["none", true]);
  expect(addon.eval("local RA = ns.GetModule('RaidAuras') return RA.IndicatorSpec(Vanguard_RaidUnitButton1, { missing = { 0, 3, 10, 10 }, debuffs = { 2, 20 } }, 1)"), "a tile too short for any slot leaves them out").toBeNull();
});

// Where each indicator slot sits on a w x h tile at 100% text size, as [x in from the right, y down from the top],
// or false when it is left out.
const indicatorSlots = (addon, w, h) => Object.values(addon.eval(`local RF, RA = ns.GetModule("RaidFrames"), ns.GetModule("RaidAuras")
  local z, tile, out = RF.Zones(${w}, ${h}, 1), { GetFrameLevel = function() return 1 end }, {}
  local saved = { RA.settings.indicator1, RA.settings.indicator2, RA.settings.indicator3 }
  RA.settings.indicator1, RA.settings.indicator2, RA.settings.indicator3 = "cc", "cc", "cc"
  for n = 1, RA.IND_SLOTS do local spec = RA.IndicatorSpec(tile, z, n) out[n] = spec and { -spec.point[4], -spec.point[5] } or false end
  RA.settings.indicator1, RA.settings.indicator2, RA.settings.indicator3 = saved[1], saved[2], saved[3]
  return out`)).map((s) => (s ? Object.values(s) : s));

it("H46-15-3 raid indicators: a second and third icon in a column to the left start under the name row, or are left out", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV);
  expect(indicatorSlots(addon, 100, 48), "the default tile: the first under the missing-buff mark, the others under the name").toEqual([[2, 14], [12, 18], [22, 18]]);
  expect(indicatorSlots(addon, 100, 44), "a tile with the status at the name row's right and no room under it: only the first").toEqual([[2, 14], false, false]);
  expect(indicatorSlots(addon, 100, 46), "46 high: room under the name row and status for one row").toEqual([[2, 14], [12, 18], [22, 18]]);
  expect(indicatorSlots(addon, 120, 56), "56 high: two down the edge, the third under the name").toEqual([[2, 14], [2, 24], [12, 18]]);
});

it("H81-S4-2 an aura icon dressed at a hidden scale keeps no scale, so the next plain one refits it without an error", () => {
  const addon = loggedIn(`__f = CreateFrame("Frame", nil, UIParent) __wfgWorld.holdSecret(__f, "Scale")
    __p = ns.Auras.Dress(__f, { size = 30 })`);
  expect(addon.eval("return { __p.scale == nil, issecretvalue(__p.scale) }"), "no hidden scale stored").toEqual([true, false]);
  expect(addon.eval("return ns.Auras.SameScale(1, __p.scale)"), "a plain scale after it is not the one placed").toBe(false);
  expect(addon.eval("return ns.Auras.SameScale(1, __wfgWorld.secret(1))"), "a hidden placed scale counts as none").toBe(false);
});

it("H17-10-1: the debuff type badge's backing is black in the Classic look, so the dispel letter keeps its contrast", () => {
  const addon = loggedIn(`ns.Theme.Settings().variant = "classic" ns.Theme.Refresh()
    __f = CreateFrame("Frame", nil, UIParent) __p = ns.Auras.Dress(__f, { size = 30, debuff = true })`);
  const back = addon.eval("local b = __p.badge.back local c = b.__vertexColor return { c[1], c[2], c[3], b:GetAlpha() }");
  expect(back, "the backing is black at 0.8, not Classic's bronze edge").toEqual([0, 0, 0, 0.8]);
});

it("H17-10-1: on the client's aura engine the type badge's backing is black in the Classic look too", () => {
  const addon = loggedIn(UNITS_ENV + ENGINE_ENV + CONTAINER_AURAS + ` ns.Theme.Settings().variant = "classic" ns.Theme.Refresh()`);
  addon.eval('__c = ns.Auras.Container(UIParent, __spec, "target") __g = __c.frame.__groups[1]');
  expect(badgeOf(addon, "__g.buttons[1]").back.slice(2), "a Magic debuff's backing: black at 0.8, not Classic's bronze edge").toEqual([0, 0, 0, 0.8]);
});

it("H27-3-4: the aura timer's colour curve is refilled in place when the look changes", () => {
  const addon = loggedIn(UNITS_ENV + ENGINE_ENV + CONTAINER_AURAS);
  addon.eval('__c = ns.Auras.Container(UIParent, __spec, "target")');
  const curve = "__c.frame.__groups[1].buttons[1].__durationText.opts.textColor.curve";
  addon.eval(`__curve = ${curve}`);
  addon.slash("variant classic");
  const steps = addon.eval(`return { __curve == ${curve}, #__curve.points, __curve.points[3][2].r == (ns.Theme.RGB("text")) }`);
  expect(steps, "the same curve the timers hold, still three steps, the last in the new text colour").toEqual([true, 3, true]);
});

// TEST-ONLY: a fallback aura container on a frame the client then closes to addons (a nameplate handed to a friendly
// unit): the frame above answers IsForbidden yes, while the container and its icons still answer no and refuse
// every other call, as the client does to regions under a closed frame. __touches counts the refused calls.
const CLOSED_ABOVE = `
  __plate = CreateFrame("Frame", nil, UIParent)
  __c = ns.AuraLegacy.Create(__plate, { point = { "CENTER" }, lineSize = 100, groups = { { filter = "HARMFUL", max = 2, size = 20 } } }, "target")
  __touches = 0
  local closed = { __c.frame, __c.frame:GetChildren() }
  for _, w in ipairs(closed) do
    for name in pairs(__wfgWidgetApi.methods[w:GetObjectType()]) do
      if name ~= "IsForbidden" and name ~= "GetParent" then w[name] = function() __touches = __touches + 1 error("Attempt to access forbidden object from code tainted by an AddOn") end end
    end
  end
  __plate.IsForbidden = function() return true end
`;

// Code review: a retired container leaves the follow set, so scale changes stop refitting it.
it("a retired container's icons no longer follow the scale", () => {
  const addon = loggedIn();
  const out = addon.eval(`local A = ns.Auras
    local plate = CreateFrame("Frame", nil, UIParent)
    local c = ns.AuraLegacy.Create(plate, { point = { "CENTER" }, lineSize = 100, groups = { { filter = "HARMFUL", max = 2, size = 20 } } }, "target")
    A.Follow(c.frame)
    local followed = A.followed[c.frame] == true
    return { followed, A.Retire(c), A.followed[c.frame] == nil }`);
  expect(out).toEqual([true, true, true]);
});

it("a retired container's frames leave the theme's repaint walks, and a forget that fails does not stop Retire", () => {
  const addon = loggedIn();
  const out = addon.eval(`local A = ns.Auras
    local plate = CreateFrame("Frame", nil, UIParent)
    local c = ns.AuraLegacy.Create(plate, { point = { "CENTER" }, lineSize = 100, groups = { { filter = "HARMFUL", max = 2, size = 20 } } }, "target")
    local before = ns.Theme.PaintedCount()
    local put = A.Retire(c)
    return { before - ns.Theme.PaintedCount() > 0, put }`);
  expect(out, "dressed frames drop out of the painted registry").toEqual([true, true]);
  const held = addon.eval(`local plate = CreateFrame("Frame", nil, UIParent)
    local c = ns.AuraLegacy.Create(plate, { point = { "CENTER" }, lineSize = 100, groups = { { filter = "HARMFUL", max = 1, size = 20 } } }, "target")
    local real = ns.Theme.Forget
    ns.Theme.Forget = function() error("refused") end
    local ok, put = pcall(ns.Auras.Retire, c)
    ns.Theme.Forget = real
    return { ok, put, #ns.errors > 0 }`);
  expectErrors("aura retire forget: eval:5: refused");
  expect(held, "Retire still returns true; the failure is reported, not raised").toEqual([true, true, true]);
});

it("a container under a frame the client has closed is kept by Retire and never asked its scale by Refit, though it answers no itself", () => {
  const addon = loggedIn(CLOSED_ABOVE);
  expect(addon.eval("return { pcall(ns.Auras.Retire, __c) }"), "Retire keeps it (false), touching nothing").toEqual([true, false]);
  expect(addon.eval("return { pcall(ns.Auras.Refit, __c.frame, function() return false end) }"), "Refit leaves it alone").toEqual([true]);
  expect(addon.eval("return __touches"), "no refused call made").toBe(0);
});

// TEST-ONLY: a fallback aura container whose holder was dressed at scale 1 and has grown to 2. __placed(...) runs
// one Refit and returns the scale each remembered icon was last placed at (none once an icon is forgotten).
const HELD_ROW = `
  __c = ns.AuraLegacy.Create(UIParent, { point = { "CENTER" }, lineSize = 100, groups = { { filter = "HARMFUL", max = 1, size = 20 } } }, "target")
  __c.frame:SetScale(2)
  function __placed()
    local seen = {}
    local ok = pcall(ns.Auras.Refit, __c.frame, function(_, placed) seen[#seen + 1] = placed return false end)
    return { ok, unpack(seen) }
  end
`;

it("an aura row the client holds back in a fight (not forbidden, every call refused) is left alone, kept, and refit when let go", () => {
  const addon = loggedIn(HELD_ROW);
  addon.eval("__wfgWorld.holdAccess(__c.frame)");
  expect(addon.eval("return { pcall(ns.Auras.Retire, __c) }"), "Retire keeps it (false) and raises nothing").toEqual([true, false]);
  expect(addon.eval("return __placed()"), "Refit asks nothing of it").toEqual([true]);
  addon.eval("__wfgWorld.releaseAccess(__c.frame)");
  expect([addon.eval("return __placed()"), addon.eval("return __placed()")], "let go: its icon is placed again, at the new scale").toEqual([[true, 1], [true, 2]]);
  expect(addon.eval("return #ns.errors"), "nothing caught").toBe(0);
});

it("an aura icon held back under a holder that is open is skipped for now, not forgotten", () => {
  const addon = loggedIn(HELD_ROW);
  addon.eval("__icon = __c.frame:GetChildren() __wfgWorld.holdAccess(__icon)");
  expect(addon.eval("return __placed()"), "held: asked about, left at its old scale").toEqual([true, 1]);
  addon.eval("__wfgWorld.releaseAccess(__icon)");
  expect([addon.eval("return __placed()"), addon.eval("return __placed()")], "let go: still remembered, then placed").toEqual([[true, 1], [true, 2]]);
});

it("a client without CanBeAccessedInContext: a refused GetParent reads as held, with no error", () => {
  const addon = loggedIn(HELD_ROW);
  addon.eval("__wfgWorld.holdAccess(__c.frame) __c.frame.CanBeAccessedInContext = false");
  expect([addon.eval("return ns.Auras.ShutFrom(__c.frame)"), addon.eval("return __placed()")], "held, and Refit leaves it").toEqual(["held", [true]]);
});

// An aura button's icon inset (its icon texture's TOPLEFT x) and one pixel at the button's effective scale now.
const insetOf = (addon, lua) => addon.eval(`local b = ${lua} local p = b.__icon.__points.TOPLEFT
  return { p.x, ns.Theme.PixelAtScale(b:GetEffectiveScale()) }`);

// Whether an inset is one pixel at its button's scale.
const onPixel = ([x, px]) => Math.abs(x - px) < 1e-6;

it("H44-5-3 auras: your buffs', the target's and a raid tile's icons go back on whole pixels after a scale change", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + AURA_ENV + ENGINE_ENV);
  addon.eval('__spawn(1, "raid1")');
  addon.fire("PLAYER_TARGET_CHANGED");
  const buttons = ["ns.GetModule('PlayerAuras').auras.frame.__groups[1].buttons[1]", "Vanguard_target.debuffs.frame.__groups[2].buttons[1]",
    "Vanguard_RaidUnitButton1.debuffRow.frame.__groups[1].buttons[1]"];
  addon.eval("ns.GetModule('PlayerAuras').holder:SetScale(1.6) Vanguard_target:SetScale(1.6) Vanguard_RaidUnitButton1:SetScale(1.6) ns.Theme.Rescale()");
  for (let i = 0; i < 4; i++) addon.update(0.016);
  expect(buttons.map((b) => onPixel(insetOf(addon, b))), "each icon's inset is one pixel at the new scale").toEqual([true, true, true]);
});

it("H45-15-50 auras: your weapon enchant cells go back on whole pixels after a scale change, as the buffs beside them", () => {
  const addon = loggedIn(UNITS_ENV + ENGINE_ENV + WEAPONS_ENV);
  // The first enchant cell's icon inset and one pixel at the cell's scale.
  const cell = () => addon.eval(`local c = ns.GetModule('PlayerAuras').cells[1] local p = c.icon.__points.TOPLEFT
    return { p.x, ns.Theme.PixelAtScale(c:GetEffectiveScale()) }`);
  addon.eval("ns.GetModule('PlayerAuras').holder:SetScale(1.6) ns.Theme.Rescale()");
  for (let i = 0; i < 4; i++) addon.update(0.016);
  expect(onPixel(cell()), "the main hand's cell: its inset is one pixel at the new scale").toBe(true);
});

it("H44-5-7 auras: an icon the client holds back at a scale change goes on whole pixels once it lets go and aura information is plain", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + AURA_ENV + ENGINE_ENV);
  addon.eval('__spawn(1, "raid1") __b = Vanguard_RaidUnitButton1.debuffRow.frame.__groups[1].buttons[1]');
  addon.eval("__wfgWorld.aurasSecret = true __wfgWorld.holdAccess(__b)");
  addon.eval("Vanguard_RaidUnitButton1:SetScale(1.6) ns.Theme.Rescale()");
  for (let i = 0; i < 4; i++) addon.update(0.016);
  addon.eval("__wfgWorld.releaseAccess(__b)");
  addon.fire("ADDON_RESTRICTION_STATE_CHANGED", 0, 0);
  addon.update(0.016);
  expect(onPixel(insetOf(addon, "__b")), "let go while aura information is still hidden: left for now").toBe(false);
  addon.eval("__wfgWorld.aurasSecret = false");
  addon.fire("ADDON_RESTRICTION_STATE_CHANGED", 0, 0);
  addon.update(0.016);
  expect(onPixel(insetOf(addon, "__b")), "plain again: the inset is one pixel at the new scale").toBe(true);
  expect(addon.eval("return #ns.errors"), "nothing caught").toBe(0);
});

// The first icon a container's first group shows, or false when it shows none.
const firstIcon = (addon, lua) => addon.eval(`local b = (${lua}).__groups[1].buttons[1] return b.__shown and b.__aura.icon`);

it("H44-5-4 aura containers turn the client's Edit Mode preview off, so a row keeps the unit's auras while Edit Mode is open", () => {
  const addon = loggedIn(UNITS_ENV + ENGINE_ENV + CONTAINER_AURAS);
  addon.eval(`__raw = CreateFrame("AuraContainer", nil, UIParent, "CustomAuraContainerTemplate")
    __raw:AddAuraGroup("x", "HARMFUL|PLAYER", { maxFrameCount = 1, layout = {}, initializeFrame = function(b) b:SetSize(20, 20) end }) __raw:SetUnit("target") __raw:SetEnabled(true)
    __c = ns.Auras.Container(UIParent, __spec, "target")
    __wfgStub.editMode = true __raw:UpdateAllAuras() __c.frame:UpdateAllAuras()`);
  expect(firstIcon(addon, "__raw"), "the template's own preview shows the client's samples in Edit Mode").toBe("TEST-ONLY-EDIT-MODE-SAMPLE");
  expect(firstIcon(addon, "__c.frame"), "Vanguard's row keeps the unit's auras").toBe("MY-DOT");
  expect(addon.eval("return #ns.errors"), "nothing caught").toBe(0);
});

it("H44-5-5 aura containers leave out a group with no icons, which the client would make ten buttons for, and keep the others' keys", () => {
  const addon = loggedIn(UNITS_ENV + ENGINE_ENV + CONTAINER_AURAS);
  const groups = addon.eval(`__spec.groups[1].max = 0 local c = ns.Auras.Container(UIParent, __spec, "target")
    local out = {} for _, g in ipairs(c.frame.__groups) do out[#out + 1] = g.key .. " " .. g.filter end return out`);
  expect(groups, "only the second group is added, under its own key").toEqual(["vg2 HARMFUL|!PLAYER"]);
});

it("H44-5-6 raid auras: with Debuff icons at none and the highlight on, the dispellable debuff keeps its icon, and the switch's tip says so", () => {
  const sv = "VanguardDB = { profiles = { Default = { RaidAuras = { debuffs = 0, dispel = true } } }, chars = {} }";
  const addon = loggedIn(UNITS_ENV + RAID_ENV + AURA_ENV + ENGINE_ENV, { savedVariables: sv });
  addon.eval('__spawn(1, "raid1")');
  const row = addon.eval(`local f = Vanguard_RaidUnitButton1.debuffRow.frame local g = f.__groups[1] local b = g.buttons[1]
    return { groups = #f.__groups, filter = g.filter, max = g.opts.maxFrameCount, shown = b.__shown, icon = b.__icon.__texture, edge = b.__dispel[7].texture.__shown }`);
  expect(row, "one icon, the debuff you can dispel, carrying the tile's edge").toEqual({ groups: 1, filter: "HARMFUL|RAID", max: 1, shown: true, icon: "TEST-ONLY-CURSE", edge: true });
  const tip = addon.eval(`for _, p in ipairs(ns.Options.PAGES) do if p.key == "raid" then for _, r in ipairs(p.rows()) do
    if r[2] == ns.L["Highlight debuffs you can dispel (reload)"] then return r.tip end end end end`);
  expect(tip, "the switch's tip").toMatch(/^With Debuff icons at none, a debuff you can dispel still shows its icon/);
});

// TEST-ONLY aura read keyed by the exact filter string: your sheep is crowd control, your dot is not. __asked notes
// every filter read. __legacyRow() makes a fallback row of your debuffs (not crowd control), then a crowd-control
// slot, as a plate first drawn in a fight has, and returns the icons each group shows.
const NOT_FILTER_ENV = `__wfgStub.noAuraContainer = true
  local sheep, dot = { icon = "MY-SHEEP", auraInstanceID = 1 }, { icon = "MY-DOT", auraInstanceID = 2 }
  __read = { ["HARMFUL|PLAYER|!CROWD_CONTROL"] = { dot }, ["HARMFUL|PLAYER|CROWD_CONTROL"] = { sheep }, ["HARMFUL|PLAYER"] = { sheep, dot } }
  __asked = {}
  C_UnitAuras = { GetAuraDataByIndex = function(unit, i, filter) __asked[filter] = true return (__read[filter] or {})[i] end }
  function __legacyRow()
    local c = ns.AuraLegacy.Create(UIParent, { point = { "CENTER" }, lineSize = 200, groups = {
      { filter = "HARMFUL|PLAYER|!CROWD_CONTROL", max = 4, size = 20, debuff = true }, { filter = "HARMFUL|PLAYER|CROWD_CONTROL", max = 1, size = 20, debuff = true } } }, "target")
    local out = {}
    for g, grp in ipairs(c.groups) do out[g] = {} for _, i in ipairs(grp.icons) do if i:IsShown() then out[g][#out[g] + 1] = i.icon.__texture end end end
    return out
  end`;

it("H44-5-51 fallback rows read a filter with a '!' word as written, so your sheep shows once, in the crowd-control slot", () => {
  const addon = loggedIn(UNITS_ENV + NOT_FILTER_ENV);
  expect(addon.eval("return __legacyRow()"), "your dot in the debuff row, the sheep in its slot").toEqual([["MY-DOT"], ["MY-SHEEP"]]);
  expect(addon.eval('return __asked["HARMFUL|PLAYER|!CROWD_CONTROL"] == true'), "the '!' filter is what is read").toBe(true);
});

it("H44-5-51 with hidden aura ids, a fallback row still shows your sheep once", () => {
  const addon = loggedIn(UNITS_ENV + NOT_FILTER_ENV + `
    for _, list in pairs(__read) do for _, a in ipairs(list) do a.auraInstanceID = { __secret = true } end end`);
  expect(addon.eval("return __legacyRow()"), "the groups don't overlap, so no id is needed to skip a repeat").toEqual([["MY-DOT"], ["MY-SHEEP"]]);
});

it("H44-5-51 a fallback row probes its filters when it is made, so a first read in a fight is of a filter this client takes", () => {
  expectErrors("aura filter HARMFUL|PLAYER|!CROWD_CONTROL: this client rejects it; reading HARMFUL|PLAYER");
  const addon = loggedIn(UNITS_ENV + NOT_FILTER_ENV + `
    local read = C_UnitAuras.GetAuraDataByIndex
    C_UnitAuras.GetAuraDataByIndex = function(unit, i, filter) if filter:find("!", 1, true) then error("TEST-ONLY: unknown word") end return read(unit, i, filter) end`);
  addon.eval(`ns.AuraLegacy.Create(UIParent, { point = { "CENTER" }, lineSize = 200, groups = { { filter = "HARMFUL|PLAYER|!CROWD_CONTROL", max = 1, size = 20 } } }, nil)`);
  addon.eval("C_Secrets = { ShouldAurasBeSecret = function() return true end }");
  expect(addon.eval('return ns.Auras.Filter("HARMFUL|PLAYER|!CROWD_CONTROL")'), "probed when made, with no unit to read yet").toBe("HARMFUL|PLAYER");
});

// Tile 1's indicator rows: where each sits now (TOPRIGHT offsets), and where the zones say slot n goes.
const indicatorSpots = (addon) => addon.eval(`local RF, RA = ns.GetModule("RaidFrames"), ns.GetModule("RaidAuras")
  local b, z, out = Vanguard_RaidUnitButton1, RF.TileZones(), {}
  for n, row in ipairs(b.indRows) do
    local p, spec = row.frame.__points.TOPRIGHT, RA.IndicatorSpec(b, z, n)
    out[n] = { p.x, p.y, spec.point[4], spec.point[5] }
  end
  return out`);

it("H45-5-2 raid auras: a Height change that keeps the icon size still moves the indicators to the new tile's corners", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + AURA_ENV + ENGINE_ENV, {
    savedVariables: SETUP_DONE + 'VanguardDB.profiles = { Default = { RaidFrames = { height = 54 }, RaidAuras = { indicator3 = "mine" } } }' });
  addon.eval('__spawn(1, "raid1")');
  for (const height of [56, 54]) {
    addon.eval(`local RF = ns.GetModule("RaidFrames") RF.settings.height = ${height} RF.ApplySize()`);
    for (let i = 0; i < 6; i++) addon.update(0.1);
    const spots = indicatorSpots(addon);
    expect(spots.length, `height ${height}: the indicator rows are there`).toBeGreaterThan(0);
    expect(spots.map((s) => s.slice(0, 2)), `height ${height}: every slot at the spot the zones give`).toEqual(spots.map((s) => s.slice(2, 4)));
  }
});

// H47-6-2: the weapon enchant cell follows the buffs' Timer numbers switch, its number on the bottom edge.
it("H47-6-2 the weapon enchant cell shows its countdown only with the buffs' timers on, on the icon's bottom edge", () => {
  // The first enchant cell's countdown state under a Timer numbers setting.
  const cell = (timers) => loggedIn(UNITS_ENV + ENGINE_ENV + WEAPONS_ENV + "GetTime = function() return 1000 end",
    { savedVariables: `VanguardDB.profiles = { Default = { PlayerAuras = { timers = ${timers} } } }` })
    .eval(`local cd = ns.GetModule("PlayerAuras").cells[1].cooldown
      return { hidden = cd.__hideNumbers, edge = cd:GetCountdownFontString().__points.BOTTOM ~= nil }`);
  expect(cell(false), "timers off: no number").toMatchObject({ hidden: true, edge: false });
  expect(cell(true), "timers on: the number sits on the bottom edge").toMatchObject({ hidden: false, edge: true });
});

// H47-6-103: the smallest aura icons draw their stack count in the smaller role, so two digits stay inside the icon.
it("H47-6-103 an aura icon under 14 wide draws its stack count in the smaller role", () => {
  const addon = loggedIn(UNITS_ENV);
  // The font size of a dressed icon's stack count.
  const countSize = (size) => addon.eval(`local f = CreateFrame("Frame", nil, UIParent)
    local _, px = ns.Auras.Dress(f, { size = ${size} }).count:GetFont() return px`);
  expect([countSize(12), countSize(13), countSize(14), countSize(20)], "8 under 14, the role's own 10 from 14").toEqual([8, 8, 10, 10]);
});

// H49-61: the buffs' row count follows the canvas, not the one at login. 1024 wide fits 5 of 34 to a row; 1920 wide,
// the setting's 12.
// The buffs block as it stands: the container's row width, the holder and hover pad sizes, and the module's remembered width.
const rowState = (addon) => addon.eval(`local PA = ns.GetModule("PlayerAuras")
  return { line = PA.auras.frame.__flowLine or PA.auras.flow.line, holder = PA.holder:GetWidth(), pad = PA.holder.vgHoverArea:GetWidth(), padHigh = PA.holder.vgHoverArea:GetHeight(), lineSize = PA.lineSize }`);
// The window grows to 1920 x 1080 and the client says so.
const widenScreen = (addon) => {
  addon.eval("__wfgStub.setScreen(1920, 1080)");
  addon.fire("DISPLAY_SIZE_CHANGED");
  addon.advance(1);
};

it("H49-61 your buffs: a wider screen than at login gives the setting's row count, the container, holder and hover pad together", () => {
  const addon = loggedIn(UNITS_ENV + ENGINE_ENV + WEAPONS_ENV + "__wfgStub.setScreen(1024, 768)");
  expect(rowState(addon), "5 to a row on the narrow screen").toMatchObject({ line: 5 * 34, holder: 5 * 34, pad: 6 * 34, lineSize: 5 * 34 });
  widenScreen(addon);
  const state = rowState(addon);
  expect(state, "12 to a row once it is wide").toMatchObject({ line: 12 * 34, holder: 12 * 34, pad: 13 * 34, lineSize: 12 * 34 });
  expect(state.padHigh, "the pad is as high as the 3 buff rows and 2 debuff rows now need").toBe(5 * 34);
});

it("H49-61 your buffs: the same on the client without aura containers, whose own icons wrap at the new width", () => {
  expectErrors(AURA_FALLBACK);
  const addon = loggedIn(UNITS_ENV + WEAPONS_ENV + "__wfgStub.noAuraContainer = true __wfgStub.setScreen(1024, 768)");
  expect(rowState(addon).line, "5 to a row on the narrow screen").toBe(5 * 34);
  widenScreen(addon);
  expect(rowState(addon), "12 to a row once it is wide").toMatchObject({ line: 12 * 34, holder: 12 * 34 });
});

it("H49-61 your buffs: a count that did not change leaves the container alone", () => {
  const addon = loggedIn(UNITS_ENV + ENGINE_ENV + WEAPONS_ENV);
  addon.eval("__lines = 0 local f = ns.GetModule('PlayerAuras').auras.frame local set = f.SetFlowLayoutMaximumLineSize f.SetFlowLayoutMaximumLineSize = function(...) __lines = __lines + 1 return set(...) end");
  addon.fire("DISPLAY_SIZE_CHANGED");
  addon.advance(1);
  expect(addon.eval("return __lines"), "no new line size").toBe(0);
});

// A container with one row of buttons; its buttons are held as the client holds them while aura information is secret
// (Interface/AddOns/Blizzard_AuraContainer/Blizzard_AuraContainerFrameProviders.lua:79-86 and Blizzard_AuraContainerUtil.lua:403-419:
// the restriction goes on each button, never on the container, so the container's own check passes).
const HELD_BUTTONS = `
  __c = ns.Auras.Container(UIParent, { point = { "CENTER", UIParent, "CENTER", 0, 0 }, lineSize = 200,
    groups = { { filter = "HELPFUL", max = 4, size = 20 } } }, "player")
  __buttons = {}
  for _, f in ipairs({ __c.frame:GetChildren() }) do if f.__kind == "AuraButton" then __buttons[#__buttons + 1] = f end end
  function __holdAll() __wfgWorld.aurasSecret = true for _, f in ipairs(__buttons) do __wfgWorld.holdAccess(f) end end
  function __releaseAll() __wfgWorld.aurasSecret = false for _, f in ipairs(__buttons) do __wfgWorld.releaseAccess(f) end end
  -- How many of the buttons and their regions the theme has been told to forget (a forgetter of the test's own).
  __forgotten = {}
  ns.Theme.forgetters[#ns.Theme.forgetters + 1] = function(r) __forgotten[r] = true end
  function __told()
    local n = 0
    for _, f in ipairs(__buttons) do
      if __forgotten[f] then n = n + 1 end
      for _, r in ipairs({ f:GetRegions() }) do if __forgotten[r] then n = n + 1 end end
    end
    return n
  end
`;

it("H63-2-2 auras: retiring a container whose buttons the client holds back raises nothing, and the theme forgets them once let go", () => {
  const addon = loggedIn(UNITS_ENV + ENGINE_ENV);
  addon.eval(HELD_BUTTONS);
  expect(addon.eval("return #__buttons"), "the container has buttons").toBeGreaterThan(0);
  addon.eval("__holdAll()");
  expect(addon.eval("return { pcall(ns.Auras.Retire, __c) }"), "Retire still works").toEqual([true, true]);
  expect(addon.eval("return #ns.errors"), "nothing caught").toBe(0);
  expect(addon.eval("return __told()"), "held: not walked").toBe(0);
  addon.eval("__releaseAll()");
  addon.fire("ADDON_RESTRICTION_STATE_CHANGED", 0, 0);
  addon.update(0.016);
  expect(addon.eval("return __told()"), "let go: every button is forgotten").toBeGreaterThanOrEqual(addon.eval("return #__buttons"));
  expect(addon.eval("return #ns.errors"), "still nothing caught").toBe(0);
});

it("H63-2-2 auras: a button still held at the next restriction change is kept for the one after", () => {
  const addon = loggedIn(UNITS_ENV + ENGINE_ENV);
  addon.eval(HELD_BUTTONS);
  addon.eval("__holdAll() ns.Auras.Retire(__c)");
  addon.fire("ADDON_RESTRICTION_STATE_CHANGED", 0, 0);
  addon.update(0.016);
  expect(addon.eval("return __told()"), "aura information still secret: left for the next one").toBe(0);
  addon.eval("__releaseAll()");
  addon.fire("ADDON_RESTRICTION_STATE_CHANGED", 0, 0);
  addon.update(0.016);
  expect(addon.eval("return __told()"), "plain again: forgotten").toBeGreaterThan(0);
});

it("H63-2-2 auras: a frame the client closed for good is forgotten itself, not walked, and nothing is kept for later", () => {
  const addon = loggedIn(UNITS_ENV + ENGINE_ENV);
  const out = addon.eval(`local f = CreateFrame("Frame", nil, UIParent)
    __wfgWorld.forbid(f)
    local gone
    ns.Theme.forgetters[#ns.Theme.forgetters + 1] = function(r) if r == f then gone = true end end
    ns.Theme.Forget(f)
    return { f:IsForbidden(), gone == true, next(ns.Theme.forgetLater) == nil, #ns.errors }`);
  expect(out, "closed, forgotten, none waiting, no error").toEqual([true, true, true, 0]);
});
