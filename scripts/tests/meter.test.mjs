// meter: Vanguard's own damage and healing meter (Modules/Meter.lua), in the TEST-ONLY headless client.

import { expect, it } from "vitest";
import { CLICK_LUA, chatHas, expectErrors, isTok, loggedIn, setCombat } from "./helpers.mjs";

// TEST-ONLY: the client's damage meter enums (the world has the meter but not these), a warrior's class color.
const METER_ENV = `Enum.DamageMeterSessionType = { Current = 1 } Enum.DamageMeterType = { Dps = 1, Hps = 3 }
  RAID_CLASS_COLORS.WARRIOR = { r = 0.78, g = 0.61, b = 0.43 }\n`;
// A profile with the meter switched on.
const METER_ON = { savedVariables: "VanguardDB.profiles = { Default = { Meter = { on = true } } }" };

// Sets the meter's session to TEST-ONLY lines given as a Lua list expression, for the kind asked (any kind by default).
// Like the client, every read hands out new tables.
function setLines(addon, lines, kind = "nil") {
  addon.eval(`local function list() return ${lines} end
    C_DamageMeter.GetCombatSessionFromType = function(session, what)
      if ${kind} == nil or what == ${kind} then return { combatSources = list() } end
      return nil
    end`);
}

// The rows the player sees: [shown, name text, value text, bar value, bar max], top first.
const rows = (addon) => addon.eval(`local out = {}
  for i, row in ipairs(Vanguard_Meter.rows) do out[i] = { row:IsShown(), row.name.__text or false, row.value.__text or false, row.__value or false, row.__max or false } end
  return out`);

// The title's text and the "No damage yet this fight" note's visibility.
const heads = (addon) => addon.eval("return { Vanguard_Meter.title.__text, Vanguard_Meter.empty:IsShown() }");

it("the meter is off by default and /vg meter on shows it", () => {
  const addon = loggedIn(METER_ENV);
  setLines(addon, "{ { name = 'Tess', classFilename = 'WARRIOR', amountPerSecond = 300 } }");
  expect(addon.eval("return Vanguard_Meter == nil"), "off until you turn it on: not even built, so no mover").toBe(true);
  addon.slash("meter on");
  expect(addon.frame("Vanguard_Meter").visible, "on at once").toBe(true);
  expect(chatHas(addon, /Vanguard's meter is on, showing Damage per second/), "chat says how it stands").toBe(true);
  addon.slash("meter dps");
  addon.slash("meter off");
  expect([addon.frame("Vanguard_Meter").visible, chatHas(addon, /Vanguard's meter is off/)], "and off again").toEqual([false, true]);
});

it("each line is a class-colored bar scaled to the top line, with a name and a short figure; yours is in the accent", () => {
  const addon = loggedIn(METER_ENV, METER_ON);
  setLines(addon, `{ { name = 'Tess', classFilename = 'WARRIOR', amountPerSecond = 12300, isLocalPlayer = true },
    { name = 'Bo', classFilename = 'NOPE', amountPerSecond = 6150, isLocalPlayer = false } }`);
  addon.advance(1);
  const seen = rows(addon);
  expect(seen.slice(0, 3), "two lines then an empty row").toEqual([[true, "Tess", "12.3K", 12300, 12300], [true, "Bo", "6.15K", 6150, 12300], [false, false, false, false, false]]);
  const warrior = addon.eval("return Vanguard_Meter.rows[1].__barColor");
  expect(warrior.slice(0, 3).map((c) => Math.round(c * 100)), "a known class in its color").toEqual([78, 61, 43]);
  expect(isTok(addon, addon.eval("return Vanguard_Meter.rows[2].__barColor"), "accent"), "the accent for an unknown class").toBe(true);
  expect(isTok(addon, addon.eval("return Vanguard_Meter.rows[1].name.__textColor"), "accentText"), "your name in the accent text color").toBe(true);
  expect(isTok(addon, addon.eval("return Vanguard_Meter.rows[2].name.__textColor"), "text"), "another's in the text color").toBe(true);
});

it("the name and figure on a meter row and a spell row are the outlined small bar text, not plain text on the bar", () => {
  const addon = loggedIn(METER_ENV, METER_ON);
  // A font string's size and flags.
  const font = (path) => addon.eval(`local f = ${path}.__font return { f[2], f[3] }`);
  const want = [addon.eval('return ns.Theme.RoleSize("barSmall")'), "OUTLINE"];
  expect(font("Vanguard_Meter.rows[1].name"), "name").toEqual(want);
  expect(font("Vanguard_Meter.rows[1].value"), "figure").toEqual(want);
  addon.eval("ns.GetModule('Meter').OpenDetail({ name = 'Tess' })");
  expect(font("Vanguard_MeterDetail.rows[1].name"), "a spell row's name").toEqual(want);
});

it("the figures follow the fight, in combat too, and a fight with no damage still has a one-unit scale", () => {
  const addon = loggedIn(METER_ENV, METER_ON);
  setLines(addon, "{ { name = 'Tess', amountPerSecond = 0 } }");
  addon.advance(1);
  expect(rows(addon)[0].slice(3), "a zero top line scales to 1").toEqual([0, 1]);
  expect(rows(addon)[0][2], "zero shows as 0").toBe("0");
  setLines(addon, "{ { name = 'Tess', amountPerSecond = 0.31 } }");
  addon.advance(1);
  expect(rows(addon)[0].slice(2), "a lone small figure still fills its bar").toEqual(["0.31", 0.31, 0.31]);
  setLines(addon, "{ { name = 'Tess', amountPerSecond = 2.5263157894737 }, { name = 'Bo', amountPerSecond = 1500000 } }");
  addon.advance(1);
  expect(rows(addon).slice(0, 2).map((r) => r[2]), "rounded to two decimals, no trailing zeros").toEqual(["2.53", "1.5M"]);
  setLines(addon, "{ { name = 'Tess', amountPerSecond = 0 } }");
  addon.advance(1);
  addon.world.combat(true);
  setLines(addon, "{ { name = 'Tess', amountPerSecond = 400 } }");
  addon.advance(1);
  expect([rows(addon)[0][2], addon.eval("return #ns.errors")], "read in combat, no error").toEqual(["400", 0]);
});

it("hidden figures go straight into the bars and texts and are never compared", () => {
  const addon = loggedIn(METER_ENV, METER_ON);
  setLines(addon, `{ { name = __wfgWorld.secret('Hidden'), classFilename = __wfgWorld.secret('MAGE'), amountPerSecond = __wfgWorld.secret(900), isLocalPlayer = __wfgWorld.secret(true) },
    { name = 'Plain', amountPerSecond = __wfgWorld.secret(450) } }`);
  addon.advance(1);
  expect(addon.eval("return #ns.errors"), "no error from any hidden field").toBe(0);
  const seen = rows(addon);
  expect([seen[0][0], seen[1][0]], "both lines are drawn").toEqual([true, true]);
  expect(addon.eval("return { issecretvalue(Vanguard_Meter.rows[1].__value), issecretvalue(Vanguard_Meter.rows[1].__max), issecretvalue(Vanguard_Meter.rows[1].name.__text) }"), "the hidden figure, the hidden scale and the hidden name were handed to the widgets as they are").toEqual([true, true, true]);
  expect(isTok(addon, addon.eval("return Vanguard_Meter.rows[1].__barColor"), "accent"), "a hidden class falls back to the accent").toBe(true);
});

it("a hidden figure's short text is the game's answer, handed back without a truth test; a refusal is empty", () => {
  const addon = loggedIn(METER_ENV, METER_ON);
  // MT.Short of a hidden figure while the game's formatter answers `answer` (Lua), as text.
  const short = (answer) => addon.eval(`local real = AbbreviateNumbers AbbreviateNumbers = function() ${answer} end
    local text = ns.GetModule('Meter').Short(__wfgWorld.secret(5)) AbbreviateNumbers = real return tostring(text)`);
  // A harness secret is always truthy, so a falsy answer stands in: `ok and text or ""` would turn it into "".
  expect(short("return false"), "the answer goes back as it is, never tested").toBe("false");
  expect(short("error('refused')"), "a refusal is empty").toBe("");
});

it("a plain figure that rounds up to a thousand reads in the next unit", () => {
  const addon = loggedIn(METER_ENV, METER_ON);
  // MT.Short of a plain number, as text.
  const short = (n) => addon.eval(`return ns.GetModule('Meter').Short(${n})`);
  expect([short(999.996), short(999999), short(1500), short(12)], "1000 never shows before K or M").toEqual(["1K", "1M", "1.5K", "12"]);
});

it("a widget that refuses a hidden value leaves the row as it was, with no error", () => {
  const addon = loggedIn(METER_ENV, METER_ON);
  addon.eval("local row = Vanguard_Meter.rows[1] row.SetValue = function() error('refused') end row.name.SetText = function() error('refused') end");
  setLines(addon, "{ { name = 'Tess', amountPerSecond = 5 } }");
  addon.advance(1);
  expect([rows(addon)[0][0], addon.eval("return #ns.errors")], "the row is drawn, the refusals are not errors").toEqual([true, 0]);
});

it("a client without the meter, the kind or a readable list shows the empty-state line and no error", () => {
  const addon = loggedIn(METER_ENV, METER_ON);
  addon.advance(1);
  expect(heads(addon), "no lines in the world's session").toEqual(["Damage per second", true]);
  setLines(addon, "{ { name = 'Tess', amountPerSecond = 1 } }");
  addon.advance(1);
  expect(heads(addon)[1], "lines: no note").toBe(false);
  addon.eval("C_DamageMeter.GetCombatSessionFromType = function() return __wfgWorld.secret(1) end");
  addon.advance(1);
  expect(heads(addon)[1], "a hidden session").toBe(true);
  addon.eval("C_DamageMeter.GetCombatSessionFromType = function() return { combatSources = __wfgWorld.secret(1) } end");
  addon.advance(1);
  expect(heads(addon)[1], "a hidden list").toBe(true);
  addon.eval("C_DamageMeter.GetCombatSessionFromType = function() error('no') end");
  addon.advance(1);
  expect(heads(addon)[1], "a call that errors counts as hidden").toBe(true);
  addon.eval("Enum.DamageMeterType.Dps = nil");
  addon.advance(1);
  expect(heads(addon)[1], "a client without the kind").toBe(true);
  addon.eval("C_DamageMeter = nil");
  addon.advance(1);
  expect([heads(addon)[1], addon.eval("return #ns.errors")], "a client without a meter").toEqual([true, 0]);
});

it("the title and /vg meter hps switch to healing and back; the lines come from that kind", () => {
  const addon = loggedIn(METER_ENV + CLICK_LUA, METER_ON);
  setLines(addon, "{ { name = 'Dmg', amountPerSecond = 10 } }", "1");
  addon.eval("local hps = C_DamageMeter.GetCombatSessionFromType local f = hps C_DamageMeter.GetCombatSessionFromType = function(s, what) if what == 3 then return { combatSources = { { name = 'Heal', amountPerSecond = 20 } } } end return f(s, what) end");
  addon.advance(1);
  expect([heads(addon)[0], rows(addon)[0][1]], "damage first").toEqual(["Damage per second", "Dmg"]);
  addon.eval("Vanguard_Meter.title:GetParent() local t for _, w in ipairs(__wfgStub.frames) do if w.__scripts and w.__scripts.OnClick and w == Vanguard_Meter.title:GetParent() then t = w end end t.__scripts.OnClick(t, 'LeftButton')");
  expect([heads(addon)[0], rows(addon)[0][1]], "a click on the title shows healing").toEqual(["Healing per second", "Heal"]);
  addon.slash("meter dps");
  expect([heads(addon)[0], rows(addon)[0][1]], "/vg meter dps goes back").toEqual(["Damage per second", "Dmg"]);
  addon.slash("meter hps");
  expect(heads(addon)[0], "/vg meter hps").toBe("Healing per second");
  expect(addon.eval("return Vanguard_Meter.empty.__text"), "the empty-state line follows the kind").toBe("No healing yet this fight");
});

it("the lines setting limits the rows, and the switch and the options apply at once", () => {
  const addon = loggedIn(METER_ENV + CLICK_LUA);
  setLines(addon, "{ { name = 'A', amountPerSecond = 8 }, { name = 'B', amountPerSecond = 7 }, { name = 'C', amountPerSecond = 6 }, { name = 'D', amountPerSecond = 5 }, { name = 'E', amountPerSecond = 4 }, { name = 'F', amountPerSecond = 3 } }");
  addon.slash("");
  addon.eval('ns.Options.Show("tools")');
  expect(addon.eval('return __click("Vanguard\'s own meter")'), "the switch is on the meter's section").toBe(true);
  expect(addon.frame("Vanguard_Meter").visible, "on at once").toBe(true);
  expect(rows(addon).filter((r) => r[0]).length, "every line the fight has, up to eight by default").toBe(6);
  addon.eval("ns.GetModule('Meter').settings.rows = 3 ns.GetModule('Meter').Paint()");
  const head = addon.eval("local T = ns.Theme return T.SPACE.gap + T.CONTROL_H");
  expect([rows(addon).filter((r) => r[0]).length, addon.eval("return Vanguard_Meter:GetHeight()")], "three lines, a shorter panel: the title's room (a gap and a control's height), three bars with their gaps, one more gap").toEqual([3, head + 3 * 19 + 1]);
});

it("a line that is hidden or not a table is skipped, and a switched-off meter reads nothing", () => {
  const addon = loggedIn(METER_ENV, METER_ON);
  setLines(addon, "{ __wfgWorld.secret(1), 7, { name = 'Tess', amountPerSecond = 5 } }");
  addon.advance(1);
  expect(rows(addon).slice(0, 3).map((r) => r[0]), "the two unusable lines draw nothing, no error").toEqual([false, false, true]);
  expect(addon.eval("return #ns.errors"), "no error").toBe(0);
  addon.eval("__reads = 0 local get = C_DamageMeter.GetCombatSessionFromType C_DamageMeter.GetCombatSessionFromType = function(...) __reads = __reads + 1 return get(...) end");
  addon.slash("meter off");
  addon.advance(2);
  expect(addon.eval("return __reads"), "off: the game's meter is not asked").toBe(0);
});

it("with the Meter module switched off, /vg meter says so instead of failing", () => {
  const addon = loggedIn(METER_ENV, { savedVariables: "VanguardDB.profiles = { Default = { modules = { Meter = false } } }" });
  addon.slash("meter on");
  expect([chatHas(addon, /meter is switched off under Modules/), addon.eval("return #ns.errors"), addon.eval("return Vanguard_Meter == nil")], "a message, no error, no panel").toEqual([true, 0, true]);
  addon.clearChat();
  addon.eval("ns.SetModuleEnabled('Meter', true)");
  addon.slash("meter on");
  expect([addon.eval("return ns.GetModule('Meter').Running()"), chatHas(addon, /meter (starts|couldn't start)|switched off/), addon.eval("return #ns.errors")], "switched on under Modules it starts at once (a live module), so the command works").toEqual([true, false, 0]);
});

// H54-61: a live module switched on in a fight starts when the fight ends (no reload), and one whose start failed
// is tried again by switching it off and on; /vg meter says which.
it("/vg meter says it starts when the fight ends after Meter is switched on in a fight, and it does", () => {
  const addon = loggedIn(METER_ENV, METER_ON);
  addon.eval("ns.SetModuleEnabled('Meter', false)");
  addon.advance(1);
  setCombat(addon, true);
  addon.eval("ns.SetModuleEnabled('Meter', true)");
  addon.slash("meter");
  expect([chatHas(addon, /meter waits until the fight is over\./), chatHas(addon, /reload|couldn't start/)], "the wait is for the fight, not a reload").toEqual([true, false]);
  setCombat(addon, false);
  expect(addon.eval("return ns.GetModule('Meter').Running()"), "running once the fight is over").toBe(true);
});

it("/vg meter says the start failed, and to switch it off and on, when Meter raised on its way up", () => {
  expectErrors("module Meter: eval:2: TEST-ONLY boom");
  const addon = loggedIn(METER_ENV, { savedVariables: "VanguardDB.profiles = { Default = { modules = { Meter = false } } }" });
  addon.eval("local MT = ns.GetModule('Meter') local enable = MT.Enable MT.Enable = function() MT.Enable = enable error('TEST-ONLY boom') end ns.SetModuleEnabled('Meter', true)");
  addon.slash("meter");
  expect([chatHas(addon, /meter couldn't start: switch it off and on under Modules/), chatHas(addon, /reload|waits until the fight is over/)], "a failed start is not a reload or a fight").toEqual([true, false]);
  addon.eval("ns.SetModuleEnabled('Meter', false) ns.SetModuleEnabled('Meter', true)");
  expect(addon.eval("return ns.GetModule('Meter').Running()"), "switched off and on it starts").toBe(true);
});

it("the title is a card's heading on the click-to-switch button, the room above the bars fits it, and the empty line is label text2", () => {
  const addon = loggedIn(METER_ENV, METER_ON);
  addon.advance(1);
  const [gap, head, headingSize, labelSize] = addon.eval(`local T = ns.Theme return { T.SPACE.gap, T.SPACE.gap + T.CONTROL_H, T.RoleSize("heading"), T.RoleSize("label") }`);
  const [title, empty, panel, bar] = ["title", "empty", "", "rows[1]"].map((part) => addon.frame(`Vanguard_Meter${part && "."}${part}`));
  expect([title.text, title.font.size, isTok(addon, title.textColor, "text"), title.rect.left - panel.rect.left, panel.rect.top - title.rect.top],
    "the heading role in text, T.SPACE.gap in and down from the card's corner").toEqual(["Damage per second", headingSize, true, gap, gap]);
  const button = addon.eval(`local b = Vanguard_Meter.title:GetParent() return { b:GetObjectType(), b:GetHeight(), b:GetWidth(), b.__scripts.OnClick ~= nil }`);
  expect(button, "the string rides a button head tall, as wide as the panel less the Report and Reset buttons, that takes the click").toEqual(["Button", head, 300 - 2 * 52 - 4 - 4 - gap, true]);
  expect([title.rect.bottom >= bar.rect.top, panel.rect.top - bar.rect.top], "the heading ends above the first bar, which starts a head down").toEqual([true, head]);
  expect([empty.visible, empty.text, empty.font.size, isTok(addon, empty.textColor, "muted")], "the empty-state line: label muted").toEqual([true, "No damage yet this fight", labelSize, true]);
});

// TEST-ONLY: every kind and segment key the meter can ask the client for.
const FULL_ENV = `Enum.DamageMeterSessionType = { Overall = 0, Current = 1, Expired = 2 }
  Enum.DamageMeterType = { DamageDone = 0, Dps = 1, HealingDone = 2, Hps = 3, Interrupts = 5, Dispels = 6, DamageTaken = 7, Deaths = 9 }
  RAID_CLASS_COLORS.WARRIOR = { r = 0.78, g = 0.61, b = 0.43 }\n`;

it("the title steps through every kind, a right click through the segments, and totals show for the non-rate kinds", () => {
  const addon = loggedIn(FULL_ENV, METER_ON);
  addon.eval(`__asked = {}
    C_DamageMeter.GetCombatSessionFromType = function(session, what)
      __asked[#__asked + 1] = session .. ":" .. what
      return { combatSources = { { name = 'Tess', classFilename = 'WARRIOR', amountPerSecond = 10, totalAmount = 4500, isLocalPlayer = true } } }
    end`);
  const titles = [];
  for (let i = 0; i < 9; i++) { addon.advance(1); titles.push(heads(addon)[0]); addon.eval("Vanguard_Meter.title:GetParent():GetScript('OnClick')(nil, 'LeftButton')"); }
  expect(titles, "left clicks walk the kinds and wrap").toEqual(["Damage per second", "Healing per second", "Damage done", "Healing done", "Damage taken", "Interrupts", "Dispels", "Deaths", "Damage per second"]);
  addon.advance(1);
  addon.eval("Vanguard_Meter.title:GetParent():GetScript('OnClick')(nil, 'RightButton')");
  addon.slash("meter taken");
  addon.advance(1);
  expect([heads(addon)[0], rows(addon)[0][2], addon.eval("return __asked[#__asked]")], "overall segment, damage taken: the total, asked with both keys").toEqual(["Damage taken · Overall", "4.5K", "0:7"]);
  addon.slash("meter previous");
  addon.slash("meter nonsense");
  expect(chatHas(addon, /showing Damage taken · Previous fight/), "words pick the segment; an unknown one only reports").toBe(true);
  addon.slash("meter this");
  addon.slash("meter overall");
  addon.slash("meter current");
  addon.eval("ns.GetModule('Meter').SetKind('Gone') ns.GetModule('Meter').SetSession('Gone')");
  addon.eval("ns.GetModule('Meter').ToggleKind() ns.GetModule('Meter').ToggleSession()");
  expect(addon.eval("return ns.GetModule('Meter').settings.kind"), "stepping from an unknown kind starts at the first").toBe("Dps");
  addon.eval("ns.GetModule('Meter').SetKind('Gone') ns.GetModule('Meter').SetSession('Gone')");
  addon.advance(1);
  expect(heads(addon)[0], "an unknown kind or segment falls back to the default words").toBe("Damage per second");
  expect(addon.eval("return ns.GetModule('Meter').EmptyText()"), "and an unnamed kind says Nothing yet").toBe("Nothing yet");
});

it("reset clears the game's segments out of combat only", () => {
  const addon = loggedIn(FULL_ENV, METER_ON);
  addon.eval("C_DamageMeter.ResetAllCombatSessions = function() __reset = true end");
  addon.slash("meter reset");
  expect([addon.eval("return __reset"), chatHas(addon, /meter was reset/)], "asks the client and says so").toEqual([true, true]);
  addon.world.combat(true);
  addon.clearChat();
  addon.slash("meter reset");
  expect(chatHas(addon, /can't be reset now/), "not in combat").toBe(true);
  addon.world.combat(false);
  addon.eval("C_DamageMeter.ResetAllCombatSessions = nil");
  addon.clearChat();
  addon.slash("meter reset");
  expect(chatHas(addon, /can't be reset now/), "a client without the call").toBe(true);
  addon.eval("C_DamageMeter.ResetAllCombatSessions = function() error('no') end");
  addon.clearChat();
  addon.slash("meter reset");
  expect(chatHas(addon, /can't be reset now/), "a refusal is caught").toBe(true);
});

// The spell panel's shown state after clicking meter line 1 twice, a repaint between, for one source line's fields.
// The game's own source window matches a line by GUID, then by creature ID (Blizzard_DamageMeter/DamageMeterSourceWindow.lua:233-243).
function clickedTwice(fields) {
  const addon = loggedIn(FULL_ENV, METER_ON);
  setLines(addon, `{ { name = 'Pet', amountPerSecond = 300, ${fields} } }`);
  addon.eval(`C_Spell.GetSpellName = function(id) return 'Spell' .. id end
    C_DamageMeter.GetCombatSessionSourceFromType = function() return { combatSpells = { { spellID = 1, totalAmount = 900 } } } end`);
  addon.advance(1);
  // Clicks meter line 1.
  const click = () => addon.eval("Vanguard_Meter.rows[1]:GetScript('OnMouseUp')(Vanguard_Meter.rows[1])");
  click();
  addon.advance(1);
  click();
  return addon.eval("return Vanguard_MeterDetail:IsShown()");
}
it("a line with no GUID is matched by its creature ID; a fully hidden line by the row clicked", () => {
  expect(clickedTwice("sourceCreatureID = 7"), "a creature line clicked again closes").toBe(false);
  expect(clickedTwice("sourceGUID = __wfgWorld.secret('Player-1'), sourceCreatureID = 7"), "a hidden GUID in a fight: the row is the key").toBe(false);
  expect(clickedTwice("name = __wfgWorld.secret('x')"), "nothing plain on the line: the row").toBe(false);
});

it("in a fight, a click on another row switches the panel, and Deaths lines are keyed by their recap ID", () => {
  const addon = loggedIn(FULL_ENV, METER_ON);
  const hidden = "sourceGUID = __wfgWorld.secret('Player-1')";
  setLines(addon, `{ { name = 'Tess', amountPerSecond = 300, ${hidden} }, { name = 'Bo', amountPerSecond = 100, ${hidden}, deathRecapID = 8 } }`);
  addon.eval(`C_Spell.GetSpellName = function(id) return 'Spell' .. id end
    C_DeathRecap = { GetRecapLink = function(id) return '[recap' .. id .. ']' end }
    C_DamageMeter.GetCombatSessionSourceFromType = function() return { combatSpells = { { spellID = 1, totalAmount = 900 } } } end`);
  addon.advance(1);
  // Clicks meter line i.
  const click = (i) => addon.eval(`Vanguard_Meter.rows[${i}]:GetScript('OnMouseUp')(Vanguard_Meter.rows[${i}])`);
  // Whether the spell panel is shown.
  const shown = () => addon.eval("return Vanguard_MeterDetail:IsShown()");
  click(1);
  addon.advance(1);
  click(2);
  expect([shown(), addon.eval("return Vanguard_MeterDetail.title.__text")], "another row switches").toEqual([true, "Bo"]);
  addon.advance(1);
  click(1);
  expect(addon.eval("return Vanguard_MeterDetail.title.__text"), "a keyless line is not the open keyed one").toBe("Tess");
  addon.slash("meter deaths");
  addon.advance(1);
  addon.clearChat();
  click(2);
  addon.advance(1);
  click(2);
  expect(shown(), "the same death again closes").toBe(false);
  expect(Array.from(addon.chat()).filter((l) => /Death recap/.test(l)).length, "and says its recap once").toBe(1);
  expect(addon.eval("return #ns.errors"), "no errors").toBe(0);
});

it("a click on a line opens that player's spells, in the game's order; again or the title closes it", () => {
  const addon = loggedIn(FULL_ENV, METER_ON);
  setLines(addon, "{ { name = 'Tess', classFilename = 'WARRIOR', amountPerSecond = 300, sourceGUID = 'g1' }, { name = 'Bo', amountPerSecond = 100, sourceGUID = 'g2' } }");
  addon.eval(`C_Spell.GetSpellName = function(id) return 'Spell' .. id end
    C_DamageMeter.GetCombatSessionSourceFromType = function(session, what, guid)
      __guid = guid
      return { combatSpells = { { spellID = 1, totalAmount = 900 }, { spellID = 2, totalAmount = 300 } } }
    end`);
  addon.advance(1);
  // Clicks meter line i.
  const click = (i) => addon.eval(`Vanguard_Meter.rows[${i}]:GetScript('OnMouseUp')(Vanguard_Meter.rows[${i}])`);
  click(1);
  // The spell panel's state.
  const panel = () => addon.eval(`local d = Vanguard_MeterDetail
    return { d:IsShown(), d.title.__text, d.rows[1].name.__text, d.rows[1].value.__text, d.rows[2].name.__text, d.rows[3]:IsShown(), d.empty:IsShown() }`);
  expect([panel(), addon.eval("return __guid")], "Tess's spells, asked by her GUID").toEqual([[true, "Tess", "Spell1", "900", "Spell2", false, false], "g1"]);
  click(2);
  expect(panel()[1], "another line switches the panel").toBe("Bo");
  addon.advance(1);
  click(2);
  expect(panel()[0], "the same line again, after the meter has repainted, closes it").toBe(false);
  click(1);
  addon.eval("Vanguard_MeterDetail.title:GetParent():GetScript('OnClick')()");
  expect(panel()[0], "the panel's title closes it").toBe(false);
  click(1);
  addon.eval("for _, name in ipairs(UISpecialFrames) do if _G[name] and _G[name]:IsShown() then _G[name]:Hide() end end");
  expect(panel()[0], "Escape closes it (the game hides every listed special frame)").toBe(false);
  expect(addon.eval("local n = 0 for _, name in ipairs(UISpecialFrames) do if name == 'Vanguard_MeterDetail' then n = n + 1 end end return n"), "listed once").toBe(1);
  addon.eval("ns.GetModule('Meter').CloseDetail()");
  addon.eval("C_DamageMeter.GetCombatSessionSourceFromType = function() return nil end");
  click(1);
  addon.advance(1);
  expect(panel()[6], "a list the client keeps back shows the empty note").toBe(true);
  addon.eval("Vanguard_Meter.rows[1].src = nil");
  addon.eval("Vanguard_Meter.rows[1]:GetScript('OnMouseUp')(Vanguard_Meter.rows[1])");
  addon.eval("C_DamageMeter.GetCombatSessionSourceFromType = function() error('x') end");
  addon.advance(1);
  expect(addon.eval("return #ns.errors"), "no error from a refused call").toBe(0);
  click(2);
  expect(panel()[0], "a line opens the panel again").toBe(true);
  addon.slash("meter off");
  expect(panel()[0], "turning the meter off closes the panel too").toBe(false);
});

it("spell lists fall back safely: no call, hidden list, hidden spells, unknown names", () => {
  const addon = loggedIn(FULL_ENV, METER_ON);
  const MT = "ns.GetModule('Meter')";
  expect(addon.eval(`${MT}.CloseDetail() return ${MT}.SpellList({}) == nil`), "no spell call: nil").toBe(true);
  addon.eval("C_DamageMeter.GetCombatSessionSourceFromType = function() return __wfgWorld.secret({}) end");
  expect(addon.eval(`return ${MT}.SpellList({}) == nil`), "a hidden answer: nil").toBe(true);
  addon.eval("C_DamageMeter.GetCombatSessionSourceFromType = function() return { combatSpells = __wfgWorld.secret({}) } end");
  expect(addon.eval(`return ${MT}.SpellList({}) == nil`), "hidden spells: nil").toBe(true);
  addon.eval("Enum.DamageMeterType.Hps = nil ns.GetModule('Meter').settings.kind = 'Hps'");
  expect(addon.eval(`return ${MT}.SpellList({}) == nil`), "a kind the client lacks: nil").toBe(true);
  addon.eval("ns.GetModule('Meter').settings.kind = 'Dps' C_Spell.GetSpellName = nil");
  addon.eval("C_DamageMeter.GetCombatSessionSourceFromType = function() return { combatSpells = { { spellID = 7, totalAmount = __wfgWorld.secret(5) } } } end");
  addon.eval(`${MT}.OpenDetail({ name = 'Tess' })`);
  expect(addon.eval("return Vanguard_MeterDetail.rows[1].name.__text"), "without a name call the ID stands in").toBe("7");
  expect(addon.eval("return #ns.errors"), "hidden totals raise nothing").toBe(0);
});

it("the spell panel opens on the meter's side away from the screen's middle, else on the other side above the action bars", () => {
  // The panel's and the meter's edges, the panel's bottom, bar 1's top and whether the panel overlaps bars 1 to 3 or the menu bar,
  // on a w x h canvas with the meter put at `x` from the left (nil: where it is) and opened.
  const open = (w, h, x = "nil") => {
    const addon = loggedIn(METER_ENV + `__wfgStub.setScreen(${w}, ${h})`, METER_ON);
    return addon.eval(`local MT = ns.GetModule("Meter") MT.CloseDetail()
      if ${x} then MT.frame:ClearAllPoints() MT.frame:SetPoint("BOTTOMLEFT", UIParent, "BOTTOMLEFT", ${x}, 14) end
      MT.OpenDetail({ name = "TEST-ONLY" })
      local d, hit = Vanguard_MeterDetail, {}
      for _, key in ipairs({ "bar1", "bar2", "bar3", "menustrip" }) do
        local f = ns.MoverFrame(key)
        if f and d:GetLeft() < f:GetRight() and f:GetLeft() < d:GetRight() and d:GetBottom() < f:GetTop() and f:GetBottom() < d:GetTop() then hit[#hit + 1] = key end
      end
      return { d:GetLeft(), d:GetRight(), MT.frame:GetLeft(), MT.frame:GetRight(), d:GetBottom(), ns.MoverFrame("bar1"):GetTop(), table.concat(hit, ",") }`);
  };
  const [left1920, right1920, meterLeft1920, meterRight1920, bottom1920, , hit1920] = open(1920, 1080);
  expect([left1920, hit1920], "1920: on the meter's right (it sits right of the middle), 4 apart, clear of the bars").toEqual([meterRight1920 + 4, ""]);
  expect([right1920 <= 1920, bottom1920], "and on screen, level with the meter's bottom").toEqual([true, 14]);
  expect(meterLeft1920, "the meter is where it always was").toBe(1248);
  const [left1365, right1365, meterLeft1365, , bottom1365, barsTop, hit1365] = open(1365, 768);
  expect([right1365, hit1365], "1365: no room on the right, so on the meter's left, 4 apart, clear of the bars").toEqual([meterLeft1365 - 4, ""]);
  expect([left1365 >= 0, bottom1365], "on screen, lifted to bar 1's top and a gap").toEqual([true, barsTop + 4]);
  const [edgeLeft, , , meterRight] = open(1920, 1080, 10);
  expect(edgeLeft, "a meter at the left edge: its far side has no room, so on its right, 4 apart").toBe(meterRight + 4);
});

it("a spell row's name is the game's answer, handed on without a truth test; a refused one is empty", () => {
  const addon = loggedIn(FULL_ENV, METER_ON);
  addon.eval("C_DamageMeter.GetCombatSessionSourceFromType = function() return { combatSpells = { { spellID = 7, totalAmount = 5 } } } end");
  // The first spell row's name text after opening the panel with the name call answering `answer` (Lua).
  const name = (answer) => addon.eval(`local MT = ns.GetModule('Meter') MT.CloseDetail()
    __names = {}
    C_Spell.GetSpellName = function() ${answer} end
    if MT.detail then MT.detail.rows[1].name.SetText = function(_, text) __names[#__names + 1] = tostring(text) end end
    MT.OpenDetail({ name = 'Tess' }) return __names[#__names]`);
  name("return 'Spell7'"); // builds the panel, so the next opens record what its row is given
  // A harness secret is always truthy, so a falsy answer stands in: `ok and name or ""` would turn it into "".
  expect(name("return false"), "the answer goes on as it is, never tested").toBe("false");
  expect(name("error('refused')"), "a refusal is empty").toBe("");
});

it("a report holds plain names and figures only, out of combat, to chat or a channel", () => {
  const addon = loggedIn(FULL_ENV, METER_ON);
  setLines(addon, `{ { name = 'Tess', amountPerSecond = 12300 }, { name = __wfgWorld.secret('Hid'), amountPerSecond = 500 }, { name = 'Bo', amountPerSecond = __wfgWorld.secret(9) }, { name = 'Cy', amountPerSecond = 40 } }`);
  addon.slash("meter report");
  expect(chatHas(addon, /Damage per second: 1\. Tess 12\.3K {2}4\. Cy 40$/), "hidden lines are left out, plain ones keep their place").toBe(true);
  addon.slash("meter report party 1");
  addon.slash("meter report guild 99");
  expect(addon.eval("local out = {} for i, m in ipairs(__wfgWorld.sentChat) do out[i] = m[2] .. ': ' .. m[1] end return out"), "to a channel, at most ten lines").toEqual(["PARTY: Damage per second: 1. Tess 12.3K", "GUILD: Damage per second: 1. Tess 12.3K  4. Cy 40"]);
  addon.clearChat();
  addon.slash("meter report bogus");
  addon.slash("meter report say 0");
  expect([chatHas(addon, /Send the report to say/), chatHas(addon, /No report to show/)], "an unknown channel and zero lines").toEqual([true, true]);
  setLines(addon, "{}");
  addon.clearChat();
  addon.slash("meter report");
  addon.world.combat(true);
  addon.slash("meter report");
  expect([chatHas(addon, /No report to show/), chatHas(addon, /Not in a fight: the game's damage meter/)], "an empty meter, and no report in combat").toEqual([true, true]);
});

it("H44-20-1 a report to a channel is cut between names into lines of at most 255 bytes; a short one stays one line", () => {
  const addon = loggedIn(FULL_ENV, METER_ON);
  // The nth test player name, long enough to fill a report line.
  const name = (i) => `Testplayer${String.fromCharCode(96 + i)}-Argentdawnrealm`;
  setLines(addon, `{ ${Array.from({ length: 10 }, (_, i) => `{ name = '${name(i + 1)}', amountPerSecond = 1234567 }`).join(", ")} }`);
  addon.slash("meter report raid 10");
  const sent = addon.eval("return __wfgWorld.sentChat");
  expect(sent.length, "ten long cross-realm names do not fit one line").toBeGreaterThan(1);
  expect(sent.every(([text, to]) => text.length <= 255 && to === "RAID"), "every line is at most 255 bytes, to the raid").toBe(true);
  const joined = sent.map(([text]) => text).join("  ");
  expect(Array.from({ length: 10 }, (_, i) => joined.indexOf(`${i + 1}. ${name(i + 1)} 1.23M`)).every((at, i, all) => at >= 0 && (i === 0 || at > all[i - 1])), "every name is whole and in order").toBe(true);
  expect(sent[0][0].startsWith("Damage per second: 1. "), "the first line starts with the title").toBe(true);
  addon.eval("__wfgWorld.sentChat = {}");
  addon.slash("meter report raid");
  expect(addon.eval("return #__wfgWorld.sentChat"), "the default five lines are one send").toBe(1);
});

it("H44-20-1 a report to a channel the game restricts says so once, not once per line", () => {
  const addon = loggedIn(FULL_ENV, METER_ON);
  setLines(addon, `{ ${Array.from({ length: 10 }, (_, i) => `{ name = 'Testplayer${i}-Argentdawnrealm', amountPerSecond = 1234567 }`).join(", ")} }`);
  addon.eval("ns.Restricted = function() return true end");
  addon.slash("meter report raid 10");
  expect([addon.eval("return #__wfgWorld.sentChat"), Array.from(addon.chat()).filter((l) => /can't send to chat/.test(l)).length], "nothing sent, one refusal line").toEqual([0, 1]);
});

it("on the Deaths view a report sends each death's time as the panel shows it, names only for the overall session", () => {
  const addon = loggedIn(FULL_ENV, METER_ON);
  setLines(addon, "{ { name = 'Tess', totalAmount = 5, deathTimeSeconds = 202 }, { name = 'Bo', totalAmount = 1, deathTimeSeconds = -1 } }");
  addon.slash("meter deaths");
  addon.slash("meter report raid 5");
  expect(addon.eval("return __wfgWorld.sentChat"), "the time of death, not the amount").toEqual([["Deaths: 1. Tess 3m 22s  2. Bo", "RAID"]]);
});

it("the options page has buttons for the report and the reset", () => {
  const addon = loggedIn(FULL_ENV, METER_ON);
  setLines(addon, "{ { name = 'Tess', amountPerSecond = 300 } }");
  addon.eval("C_DamageMeter.ResetAllCombatSessions = function() __reset = true end");
  addon.slash("");
  addon.eval(CLICK_LUA + "__click(\"Combat tools\")");
  addon.eval("__click(\"Report the meter's top lines\")");
  addon.eval("__click(\"Reset the game's damage meter\")");
  expect([chatHas(addon, /Damage per second: 1\. Tess 300/), addon.eval("return __reset")], "both buttons do what the commands do").toEqual([true, true]);
});

it("the meter's title row has Report and Reset buttons; Report goes where the options say", () => {
  const addon = loggedIn(FULL_ENV, METER_ON);
  setLines(addon, "{ { name = 'Tess', amountPerSecond = 300 } }");
  addon.eval("C_DamageMeter.ResetAllCombatSessions = function() __reset = true end");
  // Presses a header button of the meter.
  const press = (name) => addon.eval(`Vanguard_Meter.${name}:GetScript('OnClick')(Vanguard_Meter.${name})`);
  press("report");
  press("reset");
  expect([chatHas(addon, /Damage per second: 1\. Tess 300/), addon.eval("return __reset"), addon.eval("return #__wfgWorld.sentChat")], "to your chat by default").toEqual([true, true, 0]);
  addon.eval("ns.GetModule('Meter').settings.reportTo = 'party'");
  press("report");
  expect(addon.eval("local out = {} for i, m in ipairs(__wfgWorld.sentChat) do out[i] = m[2] end return out"), "then to the party").toEqual(["PARTY"]);
});

it("the Deaths view shows a full bar and the time of death, empty for the overall session or a hidden time", () => {
  const addon = loggedIn(FULL_ENV, METER_ON);
  setLines(addon, "{ { name = 'Tess', totalAmount = 5, deathTimeSeconds = 202 }, { name = 'Bo', totalAmount = 1, deathTimeSeconds = -1 }, { name = 'Al', totalAmount = 1, deathTimeSeconds = __wfgWorld.secret(9) } }");
  addon.slash("meter deaths");
  addon.advance(1);
  const rows = addon.eval("local out = {} for i = 1, 3 do local r = Vanguard_Meter.rows[i] local lo, hi = r:GetMinMaxValues() out[i] = { r:GetValue() / hi, r.value.__text } end return out");
  expect(rows, "full bars; 3m 22s, then nothing for the overall session and a hidden time").toEqual([[1, "3m 22s"], [1, ""], [1, ""]]);
});

it("on the Deaths view a click puts the game's death recap link in chat", () => {
  const addon = loggedIn(FULL_ENV, METER_ON);
  const MT = "ns.GetModule('Meter')";
  expect(addon.eval(`return ${MT}.RecapLink({ deathRecapID = 5 }) == nil`), "no recap call: nil").toBe(true);
  addon.eval("C_DeathRecap = { GetRecapLink = function(id) if id == 7 then return '[recap7]' end if id == 8 then error('x') end return '' end }");
  expect(addon.eval(`return ${MT}.RecapLink({ deathRecapID = 7 })`), "a plain ID gives the link").toBe("[recap7]");
  const none = addon.eval(`return { ${MT}.RecapLink({ deathRecapID = 0 }) == nil, ${MT}.RecapLink({ deathRecapID = __wfgWorld.secret(7) }) == nil, ${MT}.RecapLink({ deathRecapID = 8 }) == nil, ${MT}.RecapLink({ deathRecapID = 9 }) == nil, ${MT}.RecapLink({}) == nil }`);
  expect(none, "no ID, a hidden ID, a refusal, an empty link: nil").toEqual([true, true, true, true, true]);
  setLines(addon, "{ { name = 'Tess', classFilename = 'WARRIOR', totalAmount = 1, deathRecapID = 7 } }");
  addon.slash("meter deaths");
  addon.advance(1);
  addon.eval("Vanguard_Meter.rows[1]:GetScript('OnMouseUp')(Vanguard_Meter.rows[1])");
  expect(chatHas(addon, /Death recap: \[recap7\]/), "Deaths view: the link is said").toBe(true);
  addon.clearChat();
  addon.eval("Vanguard_Meter.rows[1]:GetScript('OnMouseUp')(Vanguard_Meter.rows[1])");
  addon.slash("meter dps");
  addon.eval("Vanguard_Meter.rows[1]:GetScript('OnMouseUp')(Vanguard_Meter.rows[1])");
  expect(chatHas(addon, /Death recap/), "closing the panel, or another view: nothing said").toBe(false);
});

it("a line shows its share of the total when the figures are plain, and not when hidden or switched off", () => {
  const addon = loggedIn(FULL_ENV, METER_ON);
  addon.eval(`C_DamageMeter.GetCombatSessionFromType = function()
    return { totalAmount = 400, combatSources = { { name = 'Tess', amountPerSecond = 100, totalAmount = 300 }, { name = 'Bo', amountPerSecond = __wfgWorld.secret(50), totalAmount = __wfgWorld.secret(100) } } }
  end
  C_DamageMeter.GetCombatSessionSourceFromType = function()
    return { totalAmount = 200, combatSpells = { { spellID = 1, totalAmount = 50 }, { spellID = 2, totalAmount = 0 } } }
  end`);
  addon.advance(1);
  expect(rows(addon).slice(0, 2).map((r) => r[2]), "plain: 'figure  share'; hidden: the game's figure only").toEqual(["100  75%", addon.eval("return Vanguard_Meter.rows[2].value.__text")]);
  addon.eval("Vanguard_Meter.rows[1]:GetScript('OnMouseUp')(Vanguard_Meter.rows[1])");
  expect(addon.eval("return Vanguard_MeterDetail.rows[1].value.__text"), "the spell panel too").toBe("50  25%");
  addon.eval("ns.GetModule('Meter').settings.percent = false");
  addon.advance(1);
  expect(rows(addon)[0][2], "switched off: just the figure").toBe("100");
  addon.eval("ns.GetModule('Meter').settings.percent = true C_DamageMeter.GetCombatSessionFromType = function() return { totalAmount = 0, combatSources = { { name = 'Tess', amountPerSecond = 100, totalAmount = 0 } } } end");
  addon.advance(1);
  expect(rows(addon)[0][2], "a total of 0: just the figure").toBe("100");
});

it("the panel's width can be set, and its lines follow", () => {
  const addon = loggedIn(FULL_ENV, METER_ON);
  setLines(addon, "{ { name = 'Tess', amountPerSecond = 300 } }");
  addon.advance(1);
  addon.eval("ns.SetMoverSize('meter', 'width', 450)");
  expect(addon.eval("return { Vanguard_Meter:GetWidth(), Vanguard_Meter.rows[1]:GetWidth() }"), "the panel and its lines take the width").toEqual([450, 448]);
  addon.eval("ns.SetMoverSize('meter', 'width', 50)");
  expect(addon.eval("return Vanguard_Meter:GetWidth()"), "kept within the range").toBe(200);
  addon.eval("ns.GetModule('Meter').Resized({})");
});

it("with the meter module off, the Combat tools Report button is greyed out", () => {
  const addon = loggedIn(CLICK_LUA, { savedVariables: "VanguardDB.profiles = { Default = { modules = { Meter = false } } }" });
  addon.eval('ns.Options.Show("tools")');
  const enabled = addon.eval(`for _, w in ipairs(__wfgStub.frames) do
      local fs = w.label or w.text
      if w.IsEnabled and type(fs) == "table" and fs.__text == "Report the meter's top lines" then return w:IsEnabled() end
    end`);
  expect(enabled, "nothing to report from: the button can't be pressed").toBe(false);
});

it("changing the meter's visibility while its panel is off saves the choice without an error, and the panel uses it once it is switched on", () => {
  const addon = loggedIn(METER_ENV + CLICK_LUA);
  addon.eval('ns.Options.Show("tools")');
  expect(addon.eval('return ns.GetModule("Meter").frame == nil'), "the default profile has the module on and the panel not built").toBe(true);
  expect(addon.eval('return __click("Vanguard meter visibility")'), "the visibility row is on the meter's tab").toBe(true);
  expect(addon.eval("return #ns.errors"), "choosing a visibility with no panel raises nothing").toBe(0);
  const chosen = addon.eval('return ns.GetModule("Meter").settings.visibility');
  expect(chosen, "the choice is saved").not.toBe("always");
  addon.eval("ns.GetModule('Meter').settings.on = true ns.GetModule('Meter').Refresh()");
  expect(addon.eval("return { #ns.errors, ns.GetModule('Meter').settings.visibility == " + JSON.stringify(chosen) + ", ns.Visibility.Fades(Vanguard_Meter) }"), "switching the meter on builds the panel with it, fading as On mouseover says").toEqual([0, true, true]);
});

it("a client without C_ChatInfo.SendChatMessage sends the report through the old SendChatMessage global", () => {
  const addon = loggedIn(FULL_ENV + "C_ChatInfo.SendChatMessage = nil SendChatMessage = function(text, channel) __sent = channel .. ': ' .. text end", METER_ON);
  setLines(addon, "{ { name = 'Tess', amountPerSecond = 300 } }");
  addon.advance(1);
  addon.slash("meter report raid 1");
  expect(addon.eval("return __sent"), "sent to the raid").toBe("RAID: Damage per second: 1. Tess 300");
});

it("the meter's default spot clears the action bars on any canvas 1110 wide or more: today's spot where it fits, the game meter's spot where it does not", () => {
  // The meter's spot and whether its panel overlaps bar 1, 2 or 3 or the bags and menu bar, on a w x h canvas.
  const onCanvas = (w, h) => {
    const addon = loggedIn(METER_ENV + `__wfgStub.setScreen(${w}, ${h})`, METER_ON);
    const hit = addon.eval(`local m = Vanguard_Meter local out = {}
      for _, key in ipairs({ "bar1", "bar2", "bar3", "menustrip" }) do
        local f = ns.MoverFrame(key)
        if f and m:GetLeft() < f:GetRight() and f:GetLeft() < m:GetRight() and m:GetBottom() < f:GetTop() and f:GetBottom() < m:GetTop() then out[#out + 1] = key end
      end
      return { table.concat(out, ","), m:GetRight() <= UIParent:GetWidth() and m:GetTop() <= UIParent:GetHeight() }`);
    return [addon.eval("return { ns.MoverPoint('meter') }"), hit];
  };
  for (const [w, h] of [[1229, 768], [1280, 800], [1365, 768], [1600, 900]]) {
    const [spot, [hit, onScreen]] = onCanvas(w, h);
    expect(spot, `${w}x${h}: the game meter's spot, above the bags and menu bar`).toEqual(["BOTTOMRIGHT", "BOTTOMRIGHT", -16, 118]);
    expect([hit, onScreen], `${w}x${h}: clear of the action bars, and on screen`).toEqual(["", true]);
  }
  // Under 1110 wide the bars' right end reaches the meter's column (sw / 2 + 239 > sw - 316), which is accepted:
  // setup's Fit my screen is the answer there, so the meter is on screen and meets bar 1 and nothing else.
  for (const [w, h] of [[835, 668], [1024, 768]]) {
    const [spot, [hit, onScreen]] = onCanvas(w, h);
    expect([spot, hit, onScreen], `${w}x${h}: the same spot, meeting bar 1 only`).toEqual([["BOTTOMRIGHT", "BOTTOMRIGHT", -16, 118], "bar1", true]);
  }
  for (const [w, h] of [[1920, 1080], [2560, 1440]]) {
    const [spot, [hit]] = onCanvas(w, h);
    expect([spot, hit.replace(/,?menustrip/, "")], `${w}x${h}: where it always was, left of the bags and menu bar, clear of the bars`).toEqual([["BOTTOMRIGHT", "BOTTOMRIGHT", -372, 14], ""]);
  }
});

it("a meter or a spell panel whose only line is hidden shows its empty-state line, never comparing the hidden line", () => {
  const addon = loggedIn(FULL_ENV, METER_ON);
  addon.eval(`C_DamageMeter.GetCombatSessionFromType = function() return { combatSources = { __wfgWorld.secret({}) } } end
    C_DamageMeter.GetCombatSessionSourceFromType = function() return { combatSpells = { __wfgWorld.secret({}) } } end`);
  addon.advance(1);
  expect([heads(addon)[1], rows(addon)[0][0]], "the meter: the note, no row").toEqual([true, false]);
  addon.eval("ns.GetModule('Meter').OpenDetail({ name = 'Tess' })");
  expect([addon.eval("return Vanguard_MeterDetail.empty:IsShown()"), addon.eval("return #ns.errors")], "the spell panel: the note, no error").toEqual([true, 0]);
});

it("a hidden figure beside a plain share is joined by the client's own string call, never by Lua's join", () => {
  const addon = loggedIn(METER_ENV, METER_ON);
  addon.eval("ns.GetModule('Meter').total = 400");
  const text = addon.eval("local t = ns.GetModule('Meter').WithShare(__wfgWorld.secret(900), 100, 400) return { issecretvalue(t), rawget(t, 'n') }");
  expect([text, addon.eval("return #ns.errors")], "a hidden text that holds the figure and the share").toEqual([[true, "900  25%"], 0]);
  const bare = addon.eval("C_StringUtil = nil return ns.GetModule('Meter').WithShare(__wfgWorld.secret(900), 100, 400) ~= nil");
  expect([bare, addon.eval("return #ns.errors")], "a client without the call: the figure alone, no error").toEqual([true, 0]);
});

// The words the "Meter shows" row of the options window shows now (its dropdown's text).
const kindRow = (addon) => addon.eval(`for _, w in ipairs(__wfgStub.frames) do
  if w.dropdown and w.caption == "Meter shows" then return w.dropdown.text:GetText() end end return "nofind"`);

it("H55-61 a click on the meter's title shows in the open options window's Meter shows row, left and right", () => {
  const addon = loggedIn(METER_ENV + CLICK_LUA, METER_ON);
  addon.slash("");
  addon.eval('ns.Options.Show("tools")');
  expect(kindRow(addon), "starts on damage per second").toBe("Damage per second");
  addon.eval('local t = Vanguard_Meter.titleBar t.__scripts.OnClick(t, "LeftButton")');
  expect(kindRow(addon), "the title click stepped the kind and the row follows").toBe("Healing per second");
  addon.eval('local t = Vanguard_Meter.titleBar t.__scripts.OnClick(t, "RightButton")');
  expect(addon.eval("return ns.GetModule('Meter').settings.session"), "a right click steps the segment").toBe("Overall");
});

it("H55-R2 a Meter rows value outside 3 to 10 sizes the panel as the slider's end, and a non-number as the default", () => {
  const addon = loggedIn(METER_ENV, METER_ON);
  // The panel height after the setting is set to a Lua value.
  const height = (rowsValue) => addon.eval(`local MT = ns.GetModule("Meter") MT.settings.rows = ${rowsValue} MT.Paint() return Vanguard_Meter:GetHeight()`);
  const [head, row, gap] = addon.eval('local MT = ns.GetModule("Meter") return { MT.HEAD, MT.ROW, MT.GAP }');
  // The panel height for n rows.
  const tall = (n) => head + n * (row + gap) + gap;
  expect([height(5), height(40), height(0), height(-3), height('"x"')], "kept within 3 to 10; 'x' is the default 8").toEqual([tall(5), tall(10), tall(3), tall(3), tall(8)]);
});

it("H55-G2 a Meter rows value outside 3 to 10 draws as many lines as the panel is sized for", () => {
  const addon = loggedIn(METER_ENV, METER_ON);
  setLines(addon, "(function() local t = {} for i = 1, 12 do t[i] = { name = 'P' .. i, classFilename = 'WARRIOR', amountPerSecond = 100 - i } end return t end)()");
  // How many line rows show after the setting is set to a Lua value.
  const shown = (rowsValue) => {
    addon.eval(`ns.GetModule("Meter").settings.rows = ${rowsValue} ns.GetModule("Meter").Paint()`);
    return rows(addon).filter((r) => r[0]).length;
  };
  expect([shown(0), shown(-3), shown(40), shown(5), shown('"x"')], "3, 3, 10, 5 and the default 8 lines").toEqual([3, 3, 10, 5, 8]);
});

// H57-65: a plain frame takes no mouse in the game, so a click on an empty part of the window reached the world behind it;
// the game's own windows opt in (/home/user/blizz/{forever,live}/Interface/AddOns/Blizzard_UIPanels_Game/*/QuestFrame.xml QuestFrame
// and Blizzard_MailFrame/MailFrame.xml MailFrame: enableMouse="true").
it("H57-65 the meter's spell panel takes the mouse, so a click on a gap does not reach the world behind", () => {
  const addon = loggedIn(FULL_ENV, METER_ON);
  setLines(addon, "{ { name = 'Pet', amountPerSecond = 300, sourceCreatureID = 7 } }");
  addon.eval(`C_Spell.GetSpellName = function(id) return 'Spell' .. id end
    C_DamageMeter.GetCombatSessionSourceFromType = function() return { combatSpells = { { spellID = 1, totalAmount = 900 } } } end`);
  addon.advance(1);
  addon.eval("Vanguard_Meter.rows[1]:GetScript('OnMouseUp')(Vanguard_Meter.rows[1])");
  expect(addon.eval("return Vanguard_MeterDetail:IsMouseClickEnabled()")).toBe(true);
});

// The client side of a fight, as Lua: a meter line whose GUID the game hides in the fight (DamageMeterCombatSource.sourceGUID
// is ConditionalSecret) and a spell call that refuses a hidden argument (GetCombatSessionSourceFromType has SecretArguments =
// "AllowedWhenUntainted"; Interface/AddOns/Blizzard_APIDocumentationGenerated/DamageMeterDocumentation.lua, both clients).
// `fields` is the line's Lua fields beyond its name.
const fightLua = (fields) => `__fight = true
  C_DamageMeter.GetCombatSessionFromType = function()
    local guid = __fight and __wfgWorld.secret('Player-1') or 'Player-1'
    return { combatSources = { { name = 'Tess', amountPerSecond = 300, totalAmount = 900, sourceGUID = guid, ${fields} } } }
  end
  C_Spell.GetSpellName = function(id) return 'Spell' .. id end
  C_DamageMeter.GetCombatSessionSourceFromType = function(session, what, guid)
    if issecretvalue(guid) then error('secret argument') end
    return { totalAmount = 900, combatSpells = { { spellID = 1, totalAmount = 900 } } }
  end`;

// Opens the meter in a fight (on the kind given) and clicks its line.
function openInFight(fields, kind) {
  const addon = loggedIn(FULL_ENV, METER_ON);
  addon.eval(fightLua(fields));
  if (kind) addon.slash(`meter ${kind}`);
  addon.eval("__wfgStub.inCombat = true");
  addon.advance(1);
  addon.eval("Vanguard_Meter.rows[1]:GetScript('OnMouseUp')(Vanguard_Meter.rows[1])");
  return addon;
}

// Ends the fight and lets the meter repaint.
function endFight(addon) {
  addon.eval("__fight = false __wfgStub.inCombat = false");
  addon.fire("PLAYER_REGEN_ENABLED");
  addon.advance(2);
}

// The spell panel: [shown, empty note shown, first spell row shown, its name, the title].
const spellPanel = (addon) => addon.eval("local d = Vanguard_MeterDetail return { d:IsShown(), d.empty:IsShown(), d.rows[1]:IsShown(), d.rows[1].name.__text or false, d.title.__text }");

it("H65-m-1 (decide, pick b) your own line opened in a fight fills with your spells when the fight ends", () => {
  const addon = openInFight("isLocalPlayer = true");
  expect(spellPanel(addon), "in the fight: open, empty").toEqual([true, true, false, false, "Tess"]);
  endFight(addon);
  expect(spellPanel(addon), "after the fight: the spells show").toEqual([true, false, true, "Spell1", "Tess"]);
});

it("H65-m-1 (decide, pick b) a Deaths line opened in a fight fills when the fight ends, found again by its death recap ID", () => {
  const addon = openInFight("deathRecapID = 7", "deaths");
  expect(spellPanel(addon), "in the fight: open, empty").toEqual([true, true, false, false, "Tess"]);
  endFight(addon);
  expect(spellPanel(addon), "after the fight: the spells show").toEqual([true, false, true, "Spell1", "Tess"]);
});

it("H65-m-1 (decide, pick b) another player's line opened in a fight closes when the fight ends, since nothing plain finds it again", () => {
  const addon = openInFight("isLocalPlayer = false");
  expect(spellPanel(addon)[0], "in the fight: open").toBe(true);
  endFight(addon);
  expect(spellPanel(addon)[0], "after the fight: closed").toBe(false);
  expect(addon.eval("return #ns.errors"), "no errors").toBe(0);
});

it("H65-m-1 a panel opened out of the fight, with plain figures, is left as it is", () => {
  const addon = openInFight("isLocalPlayer = false");
  endFight(addon);
  addon.eval("Vanguard_Meter.rows[1]:GetScript('OnMouseUp')(Vanguard_Meter.rows[1])");
  addon.advance(1);
  expect(spellPanel(addon), "opened after the fight: its spells show and stay").toEqual([true, false, true, "Spell1", "Tess"]);
});

it("H66-h-3 the meter's header buttons stand a tight margin in from the corner, inline-control tall, and its rows draw no border of their own", () => {
  const addon = loggedIn(METER_ENV + CLICK_LUA, METER_ON);
  const margins = addon.eval(`local f = Vanguard_Meter
    return { f:GetRight() - f.reset:GetRight(), f:GetTop() - f.reset:GetTop(), f.reset:GetLeft() - f.report:GetRight(), f.reset:GetHeight(), f.report:GetHeight() }`);
  expect(margins, "Reset T.SPACE.tight (4) from the right and the top, Report 4 left of it, both T.CONTROL_H (20) tall").toEqual([4, 4, 4, 20, 20]);
  expect(addon.eval(`local row = Vanguard_Meter.rows[1] local shown = 0
    for _, t in ipairs({ row:GetRegions() }) do if t.__layer == "BORDER" and t:IsShown() then shown = shown + 1 end end return shown`), "a row draws no border edge").toBe(0);
});

it("H73-p-1 with Vanguard's own meter off, Meter shows and Meter segment stay free (the Report button reports them) and only the panel's rows grey", () => {
  const addon = loggedIn(METER_ENV + CLICK_LUA);
  addon.eval('ns.Options.Show("tools")');
  // Each meter row on the page: [greyed, enabled, the switch it hangs on (false for none)].
  const state = addon.eval(`local out = {}
    for _, caption in ipairs({ "Meter shows", "Meter segment", "Lines in the meter", "Show each line's share" }) do
      for _, w in ipairs(__wfgStub.frames) do
        if w.label and w.label.__text == caption and ns.Options.RevealRow(w) then out[#out + 1] = { w.greyed == true, w:IsEnabled(), w.parent and w.parent.caption or false } break end
      end
    end
    return out`);
  expect(addon.eval("return ns.GetModule('Meter').settings.on == true"), "the panel is off by default").toBe(false);
  expect(state, "the two picks the report reads are free; the panel's lines and share hang on the panel's switch").toEqual([
    [false, true, false], [false, true, false], [true, false, "Vanguard's own meter"], [true, false, "Vanguard's own meter"],
  ]);
});
