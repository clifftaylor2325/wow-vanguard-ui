// plates: Vanguard's real Lua in the TEST-ONLY headless client (scripts/lib/lua-harness.mjs).

import { expect, it } from "vitest";
import { AURA_FALLBACK, CLICK_LUA, UI_ENV, PLATE_ENV, UNITS_ENV, expectErrors, isTok, loggedIn, plate, setCombat, unitEvents } from "./helpers.mjs";

it("a nameplate first drawn in combat gets the client's aura container after the fight", () => {
  // The client built last (noAuraContainer) has no AuraContainer: its probe leaves the D-06 notice.
  expectErrors(AURA_FALLBACK);
  // No plate frames built ahead, so the plate is drawn in the fight.
  const addon = loggedIn(UNITS_ENV + PLATE_ENV + "__units.nameplate2 = nil ns.GetModule('Nameplates').POOL = 0");
  setCombat(addon, true);
  addon.eval("__units.nameplate2 = __units.party1");
  addon.fire("NAME_PLATE_UNIT_ADDED", "nameplate2");
  // nameplate2's debuff row: on the engine, its frame kind, and its unit.
  const row = () => addon.eval("local f = ns.FrameState('vgPlate')[__plates.nameplate2] return { engine = f.debuffsOnEngine, kind = f.debuffs.frame.__kind, unit = f.debuffs.unit or f.debuffs.frame.__unit }");
  expect(row(), "in combat a container can't be made, so the plate gets the fallback icons").toMatchObject({ engine: false, kind: "Frame", unit: "nameplate2" });
  addon.eval("__old = ns.FrameState('vgPlate')[__plates.nameplate2].debuffs.frame");
  setCombat(addon, false);
  addon.update(0.016);
  expect(row(), "after the fight it gets the client's own container, on the same unit").toMatchObject({ engine: true, kind: "AuraContainer", unit: "nameplate2" });
  expect(addon.eval("return __old:IsShown()"), "and the fallback row is put away").toBe(false);
  const old = loggedIn(UNITS_ENV + PLATE_ENV + "__wfgStub.noAuraContainer = true");
  setCombat(old, true);
  old.fire("NAME_PLATE_UNIT_ADDED", "nameplate2");
  setCombat(old, false);
  expect(old.eval("return ns.FrameState('vgPlate')[__plates.nameplate2].debuffsOnEngine"), "a client without the container keeps the fallback").toBe(false);
});
// TEST-ONLY plates nameplate<from>..nameplate<to>, each a hostile like the target.
const morePlates = (from, to) => `for i = ${from}, ${to} do
    local p = CreateFrame("Frame", nil, UIParent)
    p.UnitFrame, p.IsForbidden = CreateFrame("Frame", nil, p), function() return false end
    __plates["nameplate" .. i], __units["nameplate" .. i] = p, __units.target
  end`;
it("nameplate frames are built ahead after login, two a frame, so a pull of 30 plates builds none", () => {
  const addon = loggedIn(UNITS_ENV + PLATE_ENV);
  // How many frames are built ahead and not yet taken.
  const pool = () => addon.eval("return #ns.GetModule('Nameplates').pool");
  expect(pool(), "none built at login itself").toBe(0);
  addon.update(0.016);
  expect(pool(), "two on the first frame after").toBe(2);
  setCombat(addon, true);
  for (let i = 0; i < 5; i++) addon.update(0.016);
  expect(pool(), "a fight pauses the building").toBe(2);
  setCombat(addon, false);
  for (let i = 0; i < 25; i++) addon.update(0.016);
  expect(pool(), "40 built ahead once the fight is over").toBe(40);
  addon.eval(morePlates(4, 33));
  const before = addon.eval("return #__wfgStub.frames");
  for (let i = 4; i <= 33; i++) addon.fire("NAME_PLATE_UNIT_ADDED", `nameplate${i}`);
  expect(addon.eval("return #__wfgStub.frames") - before, "30 plates added: no new frame").toBe(0);
  const p = addon.eval(`local plate = __plates.nameplate20 local f = ns.FrameState('vgPlate')[plate] local at = f.__points.CENTER
    return { f:IsVisible(), f:GetParent() == plate, at.rel == plate, f.events.__unitEvents.UNIT_HEALTH[1], #ns.GetModule('Nameplates').pool }`);
  expect(p, "each frame moved onto its plate, shown, listening for its unit").toEqual([true, true, true, "nameplate20", 10]);
  addon.eval(morePlates(34, 44));
  for (let i = 34; i <= 44; i++) addon.fire("NAME_PLATE_UNIT_ADDED", `nameplate${i}`);
  expect(addon.eval("return { #ns.GetModule('Nameplates').pool, ns.FrameState('vgPlate')[__plates.nameplate44]:IsVisible() }"), "past the pool, a plate still gets a frame").toEqual([0, true]);
  expect(loggedIn(UNITS_ENV).eval("return #ns.GetModule('Nameplates').pool"), "a client without addon nameplates builds none").toBe(0);
});
it("a fallback debuff row put away after a fight is reused by the next plate drawn in one", () => {
  const addon = loggedIn(UNITS_ENV + PLATE_ENV + "ns.GetModule('Nameplates').POOL = 0");
  addon.eval(morePlates(5, 6));
  setCombat(addon, true);
  addon.fire("NAME_PLATE_UNIT_ADDED", "nameplate5");
  addon.eval("__row = ns.FrameState('vgPlate')[__plates.nameplate5].debuffs");
  setCombat(addon, false);
  addon.update(0.016);
  expect(addon.eval("return { #ns.GetModule('Nameplates').spare.debuffs, ns.FrameState('vgPlate')[__plates.nameplate5].debuffsOnEngine }"), "after the fight the plate gets the engine row and the fallback row is kept").toEqual([1, true]);
  setCombat(addon, true);
  addon.fire("NAME_PLATE_UNIT_ADDED", "nameplate6");
  const row = addon.eval(`local f = ns.FrameState('vgPlate')[__plates.nameplate6] local at = __row.frame.__points.BOTTOMLEFT
    return { f.debuffs == __row, __row.frame:GetParent() == f, at.rel == f, at.relPoint, __row.frame:IsShown(), __row.unit, #ns.GetModule('Nameplates').spare.debuffs }`);
  expect(row, "the next plate drawn in a fight takes it, over its own frame, on its unit").toEqual([true, true, true, "TOPLEFT", true, "nameplate6", 0]);
});
it("nameplates", () => {
  const addon = loggedIn(UNITS_ENV + CLICK_LUA + PLATE_ENV);
  const accent = addon.eval("return { ns.Theme.Accent() }");
  // Whether two colors have the same r, g, b.
  const same = (a, b) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
  addon.fire("NAME_PLATE_UNIT_ADDED", "nameplate1");
  addon.fire("NAME_PLATE_UNIT_ADDED", "nameplate3");
  let one = plate(addon, "nameplate1");
  expect(one.drawn && one.default === false, "our frame is drawn and the default one hidden").toBeTruthy();
  expect(one.hp?.__secret, "hidden health goes to the bar untouched").toBeTruthy();
  expect(isTok(addon, one.color, "hostile") && one.name === "TEST-ONLY Boar", "reaction color and name").toBeTruthy();
  expect(one.dot === "TEST-ONLY-DOT", "your debuffs show over the name").toBeTruthy();
  const row = addon.eval(`local c = ns.FrameState('vgPlate')[__plates.nameplate1].debuffs.frame local b = c.__groups[1].buttons[1]
    return { unit = c.__unit, timer = b.__durationText ~= nil, mouse = b.__mouse, sort = c.__groups[1].opts.sortMethod, point = c.__points.BOTTOMLEFT.relPoint }`);
  expect(row.unit === "nameplate1" && row.timer && row.mouse === false && row.point === "TOPLEFT", "a row over the plate that follows its unit, with timers, letting clicks through").toBeTruthy();
  expect(same(one.edge, accent), "your target gets an accent border (over the fill)").toBeTruthy();
  expect(addon.eval("return ns.FrameState('vgPlate')[__plates.nameplate1].glow[1]:IsShown()"), "and an accent glow around it").toBe(true);
  expect(plate(addon, "nameplate3").drawn === false && plate(addon, "nameplate3").default === true, "a plate kept from addons is left alone").toBeTruthy();
  addon.eval("__plates.nameplate1.UnitFrame:Show()");
  expect(plate(addon, "nameplate1").default === false, "the default frame stays hidden").toBeTruthy();
  addon.eval("__threat.nameplate1 = 3");
  addon.fire("UNIT_THREAT_LIST_UPDATE", "nameplate1");
  expect(isTok(addon, plate(addon, "nameplate1").color, "threat3"), "red while you have aggro").toBeTruthy();
  addon.eval("__threat.nameplate1 = { __secret = true }");
  addon.fire("UNIT_THREAT_LIST_UPDATE", "nameplate1");
  expect(isTok(addon, plate(addon, "nameplate1").color, "hostile"), "hidden threat: back to the reaction color").toBeTruthy();
  addon.eval("__cast.nameplate1 = true");
  addon.fire("UNIT_SPELLCAST_START", "nameplate1");
  expect(plate(addon, "nameplate1").cast === "TEST-ONLY Spell", "casts show under the plate").toBeTruthy();
  addon.fire("NAME_PLATE_UNIT_REMOVED", "nameplate1");
  expect(plate(addon, "nameplate1").drawn === false, "a removed plate is hidden until reused").toBeTruthy();
  addon.fire("PLAYER_ENTERING_WORLD");
  const two = plate(addon, "nameplate2");
  expect(two.drawn && two.color[0] === 1 && two.color[1] === 0.96, "after a reload, plates on screen are picked up (class color)").toBeTruthy();
  expect(!same(two.edge, accent), "only your target has the accent border").toBeTruthy();
  addon.eval('ns.Options.Show("nameplates")');
  expect(addon.eval('return __click("Threat colors while you have aggro")') && addon.eval("return VanguardDB.profiles.Default.Nameplates.threat") === false, "the options page works").toBeTruthy();
});
it("each nameplate asks the client for its own unit's events, once", () => {
  // The health subscriptions of the plates alone: the low-health cue (Modules/GameAlerts.lua) listens to the player's.
  const plateHealth = () => unitEvents(addon, "UNIT_HEALTH").subs.split(" ").filter((unit) => unit.startsWith("nameplate")).join(" ");
  const addon = loggedIn(UNITS_ENV + PLATE_ENV);
  addon.fire("NAME_PLATE_UNIT_ADDED", "nameplate1");
  addon.fire("NAME_PLATE_UNIT_ADDED", "nameplate2");
  expect(plateHealth(), "health: one subscription per plate, for its unit").toBe("nameplate1 nameplate2");
  expect(unitEvents(addon, "UNIT_SPELLCAST_START"), "casts: each plate's own, beside the cast bars' units; nothing takes every unit's").toEqual({ subs: "nameplate1 nameplate2 pet player,target,focus", plain: 0 });
  addon.eval("__units.party1 = { name = 'TEST-ONLY Friend', hp = 120, maxhp = 500, reaction = 5 } __units.nameplate2 = __units.party1");
  addon.fire("UNIT_HEALTH", "nameplate2");
  expect(addon.eval("return ns.FrameState('vgPlate')[__plates.nameplate2]:GetValue()"), "a plate's own unit event repaints it").toBe(120);
  addon.fire("NAME_PLATE_UNIT_REMOVED", "nameplate1");
  expect(plateHealth(), "a removed plate stops listening").toBe("nameplate2");
  addon.eval("__plates.nameplate5, __units.nameplate5 = __plates.nameplate1, __units.target");
  addon.fire("NAME_PLATE_UNIT_ADDED", "nameplate5");
  expect(unitEvents(addon, "UNIT_FACTION").subs, "the client reuses a plate for another unit: it listens for that one").toBe("nameplate2 nameplate5");
});
it("H44-6-2 a plate whose update keeps failing is paused alone: the other plates keep repainting", () => {
  expectErrors(/^event UNIT_HEALTH: eval:\d+: TEST-ONLY bad plate$/, /^event PLAYER_ENTERING_WORLD: eval:\d+: TEST-ONLY bad plate$/);
  const addon = loggedIn(UNITS_ENV + PLATE_ENV + `
    __units.target.hp, __units.target.maxhp = 100, 1000
    __bad = { nameplate2 = true }
    local max = UnitHealthMax
    UnitHealthMax = function(unit) if __bad[unit] then error("TEST-ONLY bad plate") end return max(unit) end`);
  addon.fire("NAME_PLATE_UNIT_ADDED", "nameplate1");
  for (let i = 0; i < 10; i++) addon.fire("UNIT_HEALTH", "nameplate2");
  addon.eval("__units.target.hp = 700");
  addon.fire("UNIT_HEALTH", "nameplate1");
  expect([addon.eval("return ns.FrameState('vgPlate')[__plates.nameplate1]:GetValue()"), addon.eval("return #ns.paused")], "the healthy plate follows its health; one site paused").toEqual([700, 1]);
  addon.eval("__bad.nameplate1 = true");
  for (let i = 0; i < 10; i++) addon.fire("UNIT_HEALTH", "nameplate1");
  expect(addon.eval("return #ns.paused"), "a second plate failing ten times is paused after its own ten").toBe(2);
});

it("/vg plates reports the game's plate settings and sets the enemy one, out of combat", () => {
  const addon = loggedIn(UNITS_ENV + PLATE_ENV + "UnitCanAttack = function(_, unit) return unit == 'nameplate1' end SetCVar('nameplateShowFriendlyPlayers', 1) SetCVar('nameplateShowFriendlyNPCs', 0)");
  addon.eval("SetCVar('nameplateShowEnemies', 0)");
  addon.slash("plates");
  expect(addon.chat().join("\n"), "counts, the four settings and the hint").toMatch(/Plates: 2 drawn, 1 of them units you can attack\. .*Enemy nameplates off, Friendly players on, Friendly NPCs off, Show all unknown\.[\s\S]*The game draws no enemy plates/);
  addon.slash("plates enemies on");
  expect(addon.eval("return GetCVar('nameplateShowEnemies')"), "switched on").toBe("1");
  setCombat(addon, true);
  addon.slash("plates enemies off");
  expect(addon.eval("return GetCVar('nameplateShowEnemies')"), "not changed in a fight").toBe("1");
  setCombat(addon, false);
  expect(addon.eval("return GetCVar('nameplateShowEnemies')"), "changed once the fight ends").toBe("0");
});
it("/vg plates reads enemies on and off in any case and with extra spaces between the words", () => {
  const addon = loggedIn(UNITS_ENV + PLATE_ENV + "UnitCanAttack = function() return true end");
  addon.eval("SetCVar('nameplateShowEnemies', 0)");
  addon.slash("plates Enemies On");
  expect(addon.eval("return GetCVar('nameplateShowEnemies')"), "capital letters still switch it on").toBe("1");
  addon.slash("plates enemies  off");
  expect(addon.eval("return GetCVar('nameplateShowEnemies')"), "two spaces still switch it off").toBe("0");
  addon.clearChat();
  addon.slash("plates enemies maybe");
  expect(addon.chat().join("\n"), "another word falls back to the count line").toMatch(/Plates: /);
});
it("the Nameplates page switches the game's enemy and friendly plates, out of combat", () => {
  const addon = loggedIn(UI_ENV + CLICK_LUA + "SetCVar('nameplateShowFriendlyPlayers', 1) SetCVar('nameplateShowFriendlyNPCs', 0)");
  addon.eval("SetCVar('nameplateShowEnemies', 0)");
  addon.eval('ns.Options.Show("nameplates")');
  addon.eval('__click("Enemy nameplates")');
  addon.eval('__click("Friendly players\' nameplates")');
  addon.eval('__click("Friendly NPCs\' nameplates")');
  expect(addon.eval("return { GetCVar('nameplateShowEnemies'), GetCVar('nameplateShowFriendlyPlayers'), GetCVar('nameplateShowFriendlyNPCs') }"), "each row flips the game's own setting").toEqual(["1", "0", "1"]);
  setCombat(addon, true);
  addon.eval('__click("Enemy nameplates")');
  expect(addon.eval("return GetCVar('nameplateShowEnemies')"), "not in a fight").toBe("1");
  setCombat(addon, false);
  expect(addon.eval("return GetCVar('nameplateShowEnemies')"), "once the fight ends").toBe("0");
});
it("the Nameplates page switches the game's names-only mode for friendly players, the one look that reaches their plates in dungeons", () => {
  const addon = loggedIn(UI_ENV + CLICK_LUA + "SetCVar('nameplateShowOnlyNameForFriendlyPlayerUnits', 0)");
  addon.eval('ns.Options.Show("nameplates")');
  addon.eval('__click("Friendly players as names only")');
  expect(addon.eval("return GetCVar('nameplateShowOnlyNameForFriendlyPlayerUnits')"), "ticking the row sets the game's setting").toBe("1");
  setCombat(addon, true);
  addon.eval('__click("Friendly players as names only")');
  expect(addon.eval("return GetCVar('nameplateShowOnlyNameForFriendlyPlayerUnits')"), "not in a fight").toBe("1");
  setCombat(addon, false);
  expect(addon.eval("return GetCVar('nameplateShowOnlyNameForFriendlyPlayerUnits')"), "once the fight ends").toBe("0");
  expect(addon.eval("return ns.GetModule('Nameplates').FriendNamesRow().tip"), "its tip says why: the game keeps those plates in dungeons").toMatch(/^In dungeons and raids the game draws friendly players' plates itself/);
});
// The question dialog: whether it shows, and its question.
const question = (addon) => addon.eval("local f = Vanguard_Question return { f ~= nil and f:IsShown(), f and f.title:GetText() or false }");
it("enemy plates off: Vanguard offers once per character to turn them on, and only a yes changes the game's setting", () => {
  const addon = loggedIn("SetCVar('nameplateShowEnemies', 0)");
  expect(question(addon), "asked at the first login").toEqual([true, expect.stringMatching(/enemy nameplates are off/)]);
  expect(addon.eval("return { GetCVar('nameplateShowEnemies'), VanguardCharDB.enemyPlatesSet == nil }"), "nothing changed or marked before the answer").toEqual(["0", true]);
  addon.click("Vanguard_Question.confirm");
  expect(addon.eval("return GetCVar('nameplateShowEnemies')"), "Turn on: on").toBe("1");
  addon.eval("SetCVar('nameplateShowEnemies', 0) ns.GetModule('Nameplates').EnemyPlatesOnce()");
  expect([addon.eval("return GetCVar('nameplateShowEnemies')"), question(addon)[0]], "the player turned them off: they stay off, unasked").toEqual(["0", false]);
  const declined = loggedIn("SetCVar('nameplateShowEnemies', 0)");
  declined.click("Vanguard_Question.no");
  expect(declined.eval("return { GetCVar('nameplateShowEnemies'), VanguardCharDB.enemyPlatesSet }"), "No: they stay off, and the offer is not made again").toEqual(["0", true]);
  expect(question(loggedIn())[0], "already on: nothing to ask").toBe(false);
  expect(declined.eval("VanguardCharDB = nil ns.GetModule('Nameplates').EnemyPlatesOnce() return GetCVar('nameplateShowEnemies')"), "no saved settings yet: nothing changes").toBe("0");
});
it("the enemy plates offer waits while setup is owed or another question is open", () => {
  const owed = loggedIn("SetCVar('nameplateShowEnemies', 0)", { firstRun: true });
  expect(owed.eval("return VanguardCharDB.enemyPlatesSet"), "setup owed: not asked, kept for a later login").toBe(null);
  const busy = loggedIn("SetCVar('nameplateShowEnemies', 0)");
  busy.click("Vanguard_Question.no");
  busy.eval("VanguardCharDB.enemyPlatesSet = nil ns.Ask('TEST-ONLY other', 'TEST-ONLY', function() end) ns.GetModule('Nameplates').EnemyPlatesOnce()");
  expect([busy.eval("return VanguardCharDB.enemyPlatesSet"), question(busy)[1]], "another question open: it stays, the offer waits").toEqual([null, "TEST-ONLY other"]);
  const replaced = loggedIn("SetCVar('nameplateShowEnemies', 0)");
  replaced.eval("ns.Ask('TEST-ONLY later', 'TEST-ONLY', function() end)");
  expect(replaced.eval("return VanguardCharDB.enemyPlatesSet"), "a later question replaced it before an answer: asked again at a later login").toBe(null);
});
// TEST-ONLY the game's personal resource display (Blizzard_PersonalResourceDisplay.xml): the health, power and
// alternate power bars, each with a backdrop texture, a heal prediction texture and the three value texts.
const PRD_ENV = `
  PersonalResourceDisplayFrame = CreateFrame("Frame", "PersonalResourceDisplayFrame", UIParent)
  PersonalResourceDisplayFrame:SetSize(200, 75) PersonalResourceDisplayFrame:SetPoint("BOTTOM", UIParent, "CENTER", 0, -120) PersonalResourceDisplayFrame:Hide()
  local function bar(parent, key)
    local b = CreateFrame("StatusBar", nil, parent)
    b:SetSize(200, 12) b:SetPoint("TOP") b:SetStatusBarTexture("TEST-ONLY-BAR") b:SetStatusBarColor(0, 0, 1)
    b.bg = b:CreateTexture(nil, "BACKGROUND") b.bg:SetTexture("TEST-ONLY-BG")
    b.myHealPrediction = b:CreateTexture(nil, "BORDER") b.myHealPrediction:SetTexture("TEST-ONLY-HEAL")
    for _, k in ipairs({ "TextString", "LeftText", "RightText" }) do b[k] = b:CreateFontString(nil, "OVERLAY") b[k]:SetFont("TEST-ONLY-FRIZQT", 10, "") end
    parent[key] = b
  end
  PersonalResourceDisplayFrame.HealthBarsContainer = CreateFrame("Frame", nil, PersonalResourceDisplayFrame)
  bar(PersonalResourceDisplayFrame.HealthBarsContainer, "healthBar") bar(PersonalResourceDisplayFrame, "PowerBar") bar(PersonalResourceDisplayFrame, "AlternatePowerBar")
`;
// One of the display's bars: its backdrop's and heal prediction's alpha, its fill texture and colour, whether
// Vanguard painted a panel on it, and its value text's font (true when the theme's bold face) and flags.
const resourceBar = (addon, path) => addon.eval(`local b = PersonalResourceDisplayFrame.${path}
  local panel = 0 for _, r in ipairs({ b:GetRegions() }) do if r.__kind == "Texture" and r ~= b.bg and r ~= b.myHealPrediction and r ~= b:GetStatusBarTexture() and r:GetAlpha() ~= 0 then panel = panel + 1 end end
  local path, _, flags = b.TextString:GetFont()
  return { bg = b.bg:GetAlpha(), heal = b.myHealPrediction:GetAlpha(), fill = b:GetStatusBarTexture().__texture, color = b.__barColor, panel = panel > 0, font = path == ns.Theme.Font(true), flags = flags }`);
it("the game's personal resource display takes the plate look, and keeps its colours, values and place", () => {
  const addon = loggedIn(PRD_ENV);
  addon.eval("PersonalResourceDisplayFrame:Show()");
  const health = resourceBar(addon, "HealthBarsContainer.healthBar");
  expect(health, "the health bar: backdrop faded, the heal prediction kept, the theme's fill on a panel, the plate font").toMatchObject({ bg: 0, heal: 1, fill: addon.eval("return ns.Theme.BarTexture()"), color: [0, 0, 1, 1], panel: true, font: true, flags: "OUTLINE" });
  expect([resourceBar(addon, "PowerBar").bg, resourceBar(addon, "AlternatePowerBar").fill === health.fill], "the power and alternate power bars too").toEqual([0, true]);
  expect(addon.frame("PersonalResourceDisplayFrame").rect, "the display is neither moved nor resized").toMatchObject({ width: 200, height: 75 });
  expect(addon.eval("return PersonalResourceDisplayFrame.__points.BOTTOM.relPoint"), "it keeps the game's anchor").toBe("CENTER");
  const painted = addon.eval("return ns.Theme.PaintedCount()");
  addon.eval("PersonalResourceDisplayFrame.PowerBar.bg:SetAlpha(1) PersonalResourceDisplayFrame:Hide() PersonalResourceDisplayFrame:Show()");
  expect([resourceBar(addon, "PowerBar").bg, addon.eval("return ns.Theme.PaintedCount()")], "shown again: the art faded again, nothing painted twice").toEqual([0, painted]);
  const off = loggedIn(PRD_ENV, { savedVariables: "VanguardDB.profiles = { Default = { modules = { Nameplates = false } } }" });
  off.eval("PersonalResourceDisplayFrame:Show()");
  expect(resourceBar(off, "PowerBar"), "with the module off the game's bars are left alone").toMatchObject({ bg: 1, fill: "TEST-ONLY-BAR", panel: false, font: false, flags: "" });
  const bare = loggedIn('PersonalResourceDisplayFrame = CreateFrame("Frame", "PersonalResourceDisplayFrame", UIParent)');
  bare.eval("PersonalResourceDisplayFrame:Show()");
  expect(bare.eval("return #ns.errors"), "a display without those bars: nothing to dress, no error").toBe(0);
});
// TEST-ONLY: the target, a hostile creature in combat with you that nobody else has tagged.
const TAGGED = `UnitCanAttack = function() return true end
  UnitIsTapDenied = function(unit) return __units[unit].tapDenied end
  UnitAffectingCombat = function(unit) return __units[unit].inCombat end
  __units.target.inCombat, __units.target.tapDenied = true, false`;
// TEST-ONLY: what a tag mark shows, as "<icon> <colour token>" or "hidden"; `bar` names the plate bar's colour too.
const LOOK_LUA = `
  function __is(r, g, b, token) local tr, tg, tb = ns.Theme.RGB(token) return r == tr and g == tg and b == tb end
  function __colour(r, g, b) for _, t in ipairs({ "good", "tapped", "threat3", "hostile" }) do if __is(r, g, b, t) then return t end end return "other" end
  function __mark(tex) if not tex:IsShown() then return "hidden" end
    local icon = tex:GetTexture() == ns.Theme.Icon("Check") and "check" or tex:GetTexture() == ns.Theme.Icon("Close") and "x" or "other"
    return icon .. " " .. __colour(tex:GetVertexColor()) end
  function __look() local f = ns.FrameState('vgPlate')[__plates.nameplate1]
    return { __mark(f.tag), __colour(unpack(f.__barColor)), __mark(Vanguard_target.tag) } end`;
it("tag marks: a green check on a mob you tagged, a grey X and a grey plate bar on another player's, none on an untouched one", () => {
  const addon = loggedIn(UNITS_ENV + PLATE_ENV + TAGGED + LOOK_LUA);
  addon.fire("NAME_PLATE_UNIT_ADDED", "nameplate1");
  addon.fire("PLAYER_TARGET_CHANGED");
  // The plate's mark, the plate's bar colour and the target frame's mark, after the client says the unit changed.
  const look = (event) => { addon.fire(event, "nameplate1"); addon.fire(event, "target"); return addon.eval("return __look()"); };
  addon.eval("__threat.nameplate1 = 3");
  expect(look("UNIT_THREAT_LIST_UPDATE"), "yours, in combat: a green check on both, the bar keeps its threat colour").toEqual(["check good", "threat3", "check good"]);
  addon.eval("__units.target.tapDenied = true");
  expect(look("UNIT_FLAGS"), "another player's: a grey X on both and a grey bar, over the threat colour").toEqual(["x tapped", "tapped", "x tapped"]);
  addon.eval("__units.target.tapDenied, __units.target.inCombat, __threat.nameplate1 = false, false, nil");
  expect(look("UNIT_FLAGS"), "untouched: no mark, the reaction colour").toEqual(["hidden", "hostile", "hidden"]);
});
it("tag marks follow a tap change the client sends as UNIT_FACTION, or a group change, on the plate and the target", () => {
  const addon = loggedIn(UNITS_ENV + PLATE_ENV + TAGGED + LOOK_LUA);
  addon.fire("NAME_PLATE_UNIT_ADDED", "nameplate1");
  addon.fire("PLAYER_TARGET_CHANGED");
  addon.eval("__units.target.tapDenied = true");
  addon.fire("UNIT_FACTION", "nameplate1");
  addon.fire("UNIT_FACTION", "target");
  expect(addon.eval("return __look()"), "UNIT_FACTION: the grey X on both marks with the grey bar").toEqual(["x tapped", "tapped", "x tapped"]);
  addon.eval("__units.target.tapDenied = false");
  addon.fire("GROUP_ROSTER_UPDATE");
  expect(addon.eval("return __look()"), "you joined the tagger's group: the green check on both, the bar back").toEqual(["check good", "hostile", "check good"]);
});
it("the tag state skips players and their pets, units you cannot attack, and answers that are missing or hidden", () => {
  const addon = loggedIn(UNITS_ENV + TAGGED);
  // Whose tag the addon says the target carries ("yours", "theirs" or none).
  const state = () => addon.eval("return ns.GetModule('UnitFrames').TagState('target') or 'none'");
  expect(state(), "a creature in combat that is not tap denied").toBe("yours");
  addon.eval("__units.target.tapDenied = true");
  expect(state(), "tap denied").toBe("theirs");
  addon.eval("__units.target.player = true");
  expect(state(), "a player").toBe("none");
  addon.eval("__units.target.player = nil __units.target.tapDenied = false UnitPlayerControlled = function(unit) return __units[unit].controlled == true end __units.target.controlled = true");
  expect(state(), "an enemy player's pet in a fight").toBe("none");
  addon.eval("__units.target.controlled = nil UnitCanAttack = function() return false end");
  expect(state(), "a friendly").toBe("none");
  addon.eval("UnitCanAttack = function() return true end UnitIsTapDenied = function() return { __secret = true } end");
  expect(state(), "a hidden tap answer").toBe("none");
  addon.eval("UnitIsTapDenied = nil");
  expect(state(), "a client without the call").toBe("none");
});
it("the Nameplates and Unit frames pages switch the tag marks and the grey bar", () => {
  const addon = loggedIn(UI_ENV + CLICK_LUA + UNITS_ENV + PLATE_ENV + TAGGED + LOOK_LUA + " __units.target.tapDenied = true");
  addon.fire("NAME_PLATE_UNIT_ADDED", "nameplate1");
  addon.fire("PLAYER_TARGET_CHANGED");
  expect(addon.eval("return __look()"), "another player's mob, switches on").toEqual(["x tapped", "tapped", "x tapped"]);
  addon.eval('ns.Options.Show("nameplates")');
  addon.eval('__click("Tag marks")');
  addon.eval('ns.Options.Show("unitframes")');
  addon.eval('__click("Tag mark on your target")');
  expect(addon.eval("return __look()"), "both off, at once: no marks, the plate back to its reaction colour").toEqual(["hidden", "hostile", "hidden"]);
});

// TEST-ONLY: nameplate1 (the target) is an enemy at 840 of 1000 health, nameplate2 a friend, with the
// client's bitfield CVars (a UI_ENV C_CVar keeps them) and percent over __units; __numbers(unit)
// gives a plate's health percent and value as { shown, text } and where the value is anchored.
const NUMBERS = `UnitCanAttack = function(_, unit) return unit == 'nameplate1' end
  __units.target.hp, __units.target.maxhp = 840, 1000
  for name, fn in pairs(__wfgWorld.cvarBitfield) do C_CVar[name] = fn end
  CurveConstants = { ScaleTo100 = { Evaluate = function(_, x) return x * 100 end } }
  UnitHealthPercent = function(unit, _, curve)
    local u = __units[unit]
    if issecretvalue(u.hp) then return u.hp end
    return curve:Evaluate(u.hp / u.maxhp)
  end
  function __numbers(unit)
    local f = ns.FrameState('vgPlate')[__plates[unit]]
    local at = f.healthValue.__points.RIGHT
    return { percent = { f.healthPercent:IsShown(), f.healthPercent:GetText() }, value = { f.healthValue:IsShown(), f.healthValue:GetText() },
      valueBy = at and (at.rel == f and "bar" or at.rel == f.healthPercent and "percent") }
  end
  function __info(percent, value)
    C_CVar.SetCVarBitfield("nameplateInfoDisplay", Enum.NamePlateInfoDisplay.CurrentHealthPercent, percent)
    C_CVar.SetCVarBitfield("nameplateInfoDisplay", Enum.NamePlateInfoDisplay.CurrentHealthValue, value)
  end`;
it("plate health numbers follow the game's Info display, on enemy plates only", () => {
  const addon = loggedIn(UNITS_ENV + PLATE_ENV + NUMBERS);
  // A plate's numbers.
  const numbers = (unit) => addon.eval(`return __numbers("${unit}")`);
  expect(numbers("nameplate1"), "the game's boxes start unticked: no numbers").toMatchObject({ percent: [false], value: [false] });
  addon.eval("__info(true, false)");
  addon.fire("CVAR_UPDATE", "nameplateInfoDisplay", "1");
  expect(numbers("nameplate1"), "Health percent ticked: the enemy's plate shows it").toMatchObject({ percent: [true, "84%"], value: [false] });
  expect(numbers("nameplate2"), "a friend's plate shows none").toMatchObject({ percent: [false], value: [false] });
  addon.eval("__info(true, true)");
  addon.fire("CVAR_UPDATE", "nameplateInfoDisplay", "3");
  expect(numbers("nameplate1"), "both ticked: the value left of the percent").toEqual({ percent: [true, "84%"], value: [true, "840"], valueBy: "percent" });
  addon.eval("__units.target.hp = 500");
  addon.fire("UNIT_HEALTH", "nameplate1");
  expect(numbers("nameplate1"), "a health change refills them").toMatchObject({ percent: [true, "50%"], value: [true, "500"] });
  addon.eval("__info(false, true)");
  addon.fire("CVAR_UPDATE", "nameplateInfoDisplay", "2");
  const valueOnly = numbers("nameplate1");
  expect([valueOnly.percent[0], valueOnly.value, valueOnly.valueBy], "only the value: at the bar's right end").toEqual([false, [true, "500"], "bar"]);
  addon.eval("UnitCanAttack = function() return true end");
  addon.fire("UNIT_FACTION", "nameplate2");
  expect(numbers("nameplate2").value[0], "a unit that turns hostile gets them").toBe(true);
  addon.eval("UnitCanAttack = function(_, unit) return unit == 'nameplate1' end");
  addon.fire("UNIT_FLAGS", "nameplate2");
  expect(numbers("nameplate2").value[0], "and loses them when a flag change makes it friendly").toBe(false);
  addon.eval("__info(true, true)");
  addon.fire("CVAR_UPDATE", "cameraDistanceMaxZoomFactor", "2");
  expect(numbers("nameplate1").percent[0], "another setting's change leaves the plates alone").toBe(false);
  addon.fire("CVAR_UPDATE", "NAMEPLATEINFODISPLAY", "3");
  expect(numbers("nameplate1").percent[0], "the Info display's, by any case, repaints them").toBe(true);
});
it("plate health numbers: none on the smallest plates or a client without the setting, and a failing percent is left blank", () => {
  const short = loggedIn(UNITS_ENV + PLATE_ENV + NUMBERS + " __info(true, true) ns.Settings('Nameplates').height = 8");
  expect(short.eval('return __numbers("nameplate1")'), "an 8-high plate has no room").toMatchObject({ percent: [false], value: [false] });
  const old = loggedIn(UNITS_ENV + PLATE_ENV + NUMBERS + " __info(true, true) C_CVar.GetCVarBitfield = nil");
  expect(old.eval('return __numbers("nameplate1")'), "a client that can't read the bits shows none").toMatchObject({ percent: [false], value: [false] });
  const failing = loggedIn(UNITS_ENV + PLATE_ENV + NUMBERS + " __info(true, false) UnitHealthPercent = function() error('TEST-ONLY') end");
  expect(failing.eval('return __numbers("nameplate1").percent'), "a percent the client can't give is blank").toEqual([true]);
  const noCurve = loggedIn(UNITS_ENV + PLATE_ENV + NUMBERS + " __info(true, false) CurveConstants = nil");
  expect(noCurve.eval('return __numbers("nameplate1").percent'), "so is one without the client's curve").toEqual([true]);
});
it("plate health numbers on hidden health go to the text untouched and are never measured", () => {
  const addon = loggedIn(UNITS_ENV + PLATE_ENV + NUMBERS + " __units.target.hp, __units.target.maxhp = { __secret = true, n = 300 }, { __secret = true, n = 1000 } __info(true, true)");
  addon.world.secretGeometry("derived");
  addon.fire("NAME_PLATE_UNIT_ADDED", "nameplate1");
  addon.fire("UNIT_HEALTH", "nameplate1");
  const text = addon.eval("local f = ns.FrameState('vgPlate')[__plates.nameplate1] return { value = issecretvalue(f.healthValue:GetText()), percent = f.healthPercent:IsShown() }");
  expect(text, "the hidden value goes to the text as the client's formatter gave it").toEqual({ value: true, percent: true });
});
it("the Nameplates page mirrors the game's health number boxes and writes them out of combat", () => {
  const addon = loggedIn(UI_ENV + CLICK_LUA + UNITS_ENV + PLATE_ENV + NUMBERS);
  addon.fire("NAME_PLATE_UNIT_ADDED", "nameplate1");
  addon.eval('ns.Options.Show("nameplates")');
  addon.eval('__click("Health percent on enemy plates")');
  expect(addon.eval('return { C_CVar.GetCVarBitfield("nameplateInfoDisplay", 1), __numbers("nameplate1").percent[1] }'), "ticking the row sets the game's bit, and the plate follows").toEqual([true, true]);
  setCombat(addon, true);
  addon.eval('__click("Health value on enemy plates")');
  expect(addon.eval('return C_CVar.GetCVarBitfield("nameplateInfoDisplay", 2)'), "in a fight it waits").toBe(false);
  setCombat(addon, false);
  expect(addon.eval('return { C_CVar.GetCVarBitfield("nameplateInfoDisplay", 2), __numbers("nameplate1").value[1] }'), "and is written after it").toEqual([true, true]);
  // How many rows the game settings part of the page has, on a client set up by `lua`.
  const rows = (lua) => loggedIn(UNITS_ENV + lua).eval('local n = 0 for _, row in ipairs(ns.GetModule("Nameplates").GameRows()) do n = n + 1 end return n');
  expect(rows("__wfgWorld.cvarBits.nameplateInfoDisplay = nil"), "a client without the setting gets no rows for it").toBe(4);
  expect(rows(""), "the full list where it has it").toBe(6);
  const unwritable = loggedIn(UNITS_ENV + "C_CVar.SetCVarBitfield = nil");
  unwritable.eval("local _, set = ns.GetModule('Nameplates').InfoSetting('CurrentHealthValue') set(true)");
  expect(unwritable.eval('return C_CVar.GetCVarBitfield("nameplateInfoDisplay", 2)'), "a client that can't write the bit is left as it is").toBe(false);
});
it("the debuffs and buffs sliders reach every count a role preset saves", () => {
  const addon = loggedIn(UNITS_ENV + PLATE_ENV);
  const missing = addon.eval(`local out = {}
    local want = { [ns.L["Your debuffs shown"]] = "debuffs", [ns.L["Buffs on players"]] = "buffs" }
    for _, row in ipairs(ns.GetModule("Nameplates").OptionRows()) do
      local key = want[row[2]]
      for role, parts in pairs(key and ns.ROLE_SETTINGS or {}) do
        local value, range = parts.Nameplates[key], row[3]
        local reached = value == nil or (value >= range.min and value <= range.max and (value - range.min) % range.step == 0)
        if not reached then out[#out + 1] = role .. " " .. key .. "=" .. value end
      end
      want[row[2] or ""] = nil
    end
    for _, key in pairs(want) do out[#out + 1] = "no row for " .. key end
    return out`);
  // The Healer preset (and setup's Healing layout) saves two debuffs: the slider must be able to show it.
  expect(Object.values(missing ?? {})).toEqual([]);
});

it("after a fight, a plate the client has since closed keeps its fallback rows untouched, and the other plates still get the client's containers", () => {
  const addon = loggedIn(UNITS_ENV + PLATE_ENV + "__units.nameplate2 = nil ns.GetModule('Nameplates').POOL = 0");
  setCombat(addon, true);
  addon.eval("__units.nameplate2 = __units.party1");
  addon.fire("NAME_PLATE_UNIT_ADDED", "nameplate2");
  addon.fire("NAME_PLATE_UNIT_ADDED", "nameplate1");
  // TEST-ONLY: nameplate2 put away and its plate closed; the row under it still answers no for itself, but is touched.
  addon.eval(`local fs = ns.FrameState('vgPlate')
    __closedRow = fs[__plates.nameplate2].debuffs.frame __touches = 0
    for _, name in ipairs({ "SetUnit", "Hide", "ClearAllPoints" }) do __closedRow[name] = function() __touches = __touches + 1 end end`);
  addon.fire("NAME_PLATE_UNIT_REMOVED", "nameplate2");
  addon.eval("__touches = 0 __plates.nameplate2.IsForbidden = function() return true end");
  setCombat(addon, false);
  addon.update(0.016);
  const out = addon.eval("local fs = ns.FrameState('vgPlate') return { __touches, fs[__plates.nameplate2].debuffs.frame == __closedRow, fs[__plates.nameplate1].debuffsOnEngine }");
  expect(out, "the closed plate's row is left as it was, and the open plate is upgraded").toEqual([0, true, true]);
});

it("/vg plates prints its count line in the client's language, settings words included (H44-25-R3)", () => {
  const addon = loggedIn(UNITS_ENV + PLATE_ENV + "UnitCanAttack = function(_, unit) return unit == 'nameplate1' end SetCVar('nameplateShowFriendlyPlayers', 1)", { client: '__wfgWorld.locale = "deDE"' });
  addon.eval("SetCVar('nameplateShowEnemies', 0)");
  addon.slash("plates");
  expect(addon.chat().join("\n")).toMatch(/Namensplaketten: 2 gezeichnet, davon 1 Einheiten, die du angreifen kannst\. .*Gegnerische Namensplaketten aus, Freundliche Spieler an, .*Alle anzeigen unbekannt\./);
});

// KB of Lua garbage 2000 plate scale polls leave with the collector stopped, for a profile with `debuffs` debuff icons.
const scalePollGarbage = (debuffs) => {
  const addon = loggedIn(UNITS_ENV + PLATE_ENV, { savedVariables: `VanguardDB.profiles.Default = { Nameplates = { debuffs = ${debuffs}, buffs = 0 } }\n` });
  for (let i = 0; i < 30; i++) addon.update(0.016);
  addon.fire("NAME_PLATE_UNIT_ADDED", "nameplate1");
  return addon.eval(`local NP = ns.GetModule('Nameplates')
    local n = 0 for _ in pairs(NP.plates) do n = n + 1 end
    collectgarbage('collect') collectgarbage('stop')
    local before = collectgarbage('count')
    for _ = 1, 2000 do NP.CheckScales() end
    local kb = collectgarbage('count') - before collectgarbage('restart')
    return { n, NP.layout.debuffs, math.floor(kb) }`);
};

it("H79-p-2: the plate scale poll makes no garbage, with no debuff icons shown as with four", () => {
  expect([scalePollGarbage(0), scalePollGarbage(4)], "[plates, debuffs, KB of garbage per 2000 polls]").toEqual([[2, 0, 0], [2, 4, 0]]);
});

it("H79-p-1: after a fight, plates first drawn in it get the client's containers a few a frame, not all in the frame the fight ends", () => {
  const addon = loggedIn(UNITS_ENV + PLATE_ENV + "ns.GetModule('Nameplates').POOL = 0");
  setCombat(addon, true);
  addon.eval(morePlates(5, 24));
  for (let i = 5; i <= 24; i++) addon.fire("NAME_PLATE_UNIT_ADDED", `nameplate${i}`);
  // How many client aura containers have been made.
  const containers = () => addon.eval("local c = 0 for _, f in ipairs(__wfgStub.frames) do if f.__kind == 'AuraContainer' then c = c + 1 end end return c");
  // How many of the 20 plates have their debuff row on a client container.
  const onEngine = () => addon.eval("local n = 0 for i = 5, 24 do if ns.FrameState('vgPlate')[__plates['nameplate' .. i]].debuffsOnEngine then n = n + 1 end end return n");
  const before = containers();
  setCombat(addon, false);
  addon.update(0.016);
  expect(containers() - before, "the first frame after the fight makes NP.POOL_STEP plates' rows (2 plates, 2 rows each)").toBe(4);
  setCombat(addon, true);
  for (let i = 0; i < 5; i++) addon.update(0.016);
  expect(onEngine(), "a new fight pauses the rest").toBe(2);
  setCombat(addon, false);
  for (let i = 0; i < 12; i++) addon.update(0.016);
  expect(onEngine(), "and when it ends every plate is upgraded, a few a frame").toBe(20);
});
