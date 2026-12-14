// upgrades: gear compared with what you wear (Modules/Upgrades.lua) in the TEST-ONLY headless client.

import { expect, it } from "vitest";
import { RETAIL_CLIENT } from "../lib/lua-harness.mjs";
import { CLICK_LUA, chatHas, expectErrors, isTok, loggedIn, px, setCombat } from "./helpers.mjs";
import { alphaOf, buttonOf, closeOf, escapes, insets, pressEscape, thumbOf, titleOf, titleSize } from "./dialogs.mjs";

// TEST-ONLY gear for a warrior with no group role (strength weights: STR 1, DPS 2.5; SPI is worth
// nothing). Worn: bracers 1 (STR 10), rings 5 (STR 4) and 6 (STR 8), main hand 8 (3 DPS), off hand 9
// (STR 2), feet 14 (SPI only), waist 16 (STR 7); the head is empty. __link(n) is item n's link.
const GEAR_ENV = `
  __wfgWorld.units.player.class = "WARRIOR"
  __gear = {
    [1] = { "INVTYPE_WRIST", { ITEM_MOD_STRENGTH_SHORT = 10 } }, [2] = { "INVTYPE_WRIST", { ITEM_MOD_STRENGTH_SHORT = 12 } },
    [3] = { "INVTYPE_WRIST", { ITEM_MOD_STRENGTH_SHORT = 5 } }, [4] = { "INVTYPE_FINGER", { ITEM_MOD_STRENGTH_SHORT = 6 } },
    [5] = { "INVTYPE_FINGER", { ITEM_MOD_STRENGTH_SHORT = 4 } }, [6] = { "INVTYPE_FINGER", { ITEM_MOD_STRENGTH_SHORT = 8 } },
    [7] = { "INVTYPE_2HWEAPON", { ITEM_MOD_DAMAGE_PER_SECOND_SHORT = 10 } }, [8] = { "INVTYPE_WEAPONMAINHAND", { ITEM_MOD_DAMAGE_PER_SECOND_SHORT = 3 } },
    [9] = { "INVTYPE_SHIELD", { ITEM_MOD_STRENGTH_SHORT = 2 } }, [10] = { "INVTYPE_HEAD", { ITEM_MOD_STAMINA_SHORT = 5 } },
    [11] = { "INVTYPE_CLOAK", { ITEM_MOD_STRENGTH_SHORT = 50 } }, [12] = { "INVTYPE_NON_EQUIP", {} },
    [13] = { "INVTYPE_FEET", { ITEM_MOD_STRENGTH_SHORT = 3 } }, [14] = { "INVTYPE_FEET", { ITEM_MOD_SPIRIT_SHORT = 9 } },
    [15] = { "INVTYPE_WAIST", { ITEM_MOD_STRENGTH_SHORT = 7 } }, [16] = { "INVTYPE_WAIST", { ITEM_MOD_STRENGTH_SHORT = 7, ITEM_MOD_SPIRIT_SHORT = { __secret = true } } },
    [17] = { "INVTYPE_HAND", { ITEM_MOD_STRENGTH_SHORT = 9 } },
  }
  function __link(n) return "|cff1eff00|Hitem:" .. n .. "::|h[TEST-ONLY Item " .. n .. "]|h|r" end
  local function gear(link) return __gear[tonumber(tostring(link):match("item:(%d+)"))] end
  local instant = C_Item.GetItemInfoInstant
  C_Item.GetItemInfoInstant = function(link) local g = gear(link) if g then return tonumber(link:match("item:(%d+)")), "Armor", "Plate", g[1] end return instant(link) end
  C_Item.GetItemStats = function(link) local g = gear(link) return g and g[2] end
  C_Item.IsEquippableItem = function(link) local g = gear(link) return g ~= nil and g[1] ~= "INVTYPE_NON_EQUIP" and g[1] ~= "INVTYPE_HAND" end
  C_PlayerInfo = { CanUseItem = function(id) return id ~= 11 end }
  __worn = { [9] = __link(1), [11] = __link(5), [12] = __link(6), [16] = __link(8), [17] = __link(9), [8] = __link(14), [6] = __link(16) }
  GetInventoryItemLink = function(unit, slot) return __worn[slot] end
  __tt = {}
  function __tt:AddLine(text, r, g, b) self.lines[#self.lines + 1] = text end
  function __line(n) __tt.lines = {} ns.GetModule("Upgrades").AddLine(__tt, __link(n)) return __tt.lines[1] or false end
`;

it("upgrades: tooltips compare gear with what you wear, by your class's weights", () => {
  const addon = loggedIn(GEAR_ENV);
  expect([addon.eval("return __line(2)"), addon.eval("return __line(3)")], "better and worse bracers, against the pair you wear").toEqual(["Upgrade +20% (estimate) vs TEST-ONLY Item 1", "Downgrade -50% (estimate) vs TEST-ONLY Item 1"]);
  expect(addon.eval("return __line(4)"), "a ring against the weaker ring you wear").toBe("Upgrade +50% (estimate) vs TEST-ONLY Item 5");
  expect(addon.eval("return __line(7)"), "a two-hander against both hands (3 DPS x 2.5 + 2 STR)").toBe("Upgrade +163% (estimate) vs TEST-ONLY Item 8");
  expect(addon.eval("return __line(10)"), "an empty slot").toBe("Upgrade: fills an empty slot");
  expect(addon.eval("return __line(13)"), "against worn gear worth nothing to you").toBe("Upgrade +100% (estimate) vs TEST-ONLY Item 14");
  expect(addon.eval("return { __line(11), __line(12), __line(17), __line(15) }"), "gear you can't use, can't wear, isn't equippable, or that's the same: no line").toEqual([false, false, false, false]);
  expect(addon.eval("return { __line(6), __line(5), __line(8), __line(9) }"), "an item you wear, a pair's better ring too, gets no line against another worn item").toEqual([false, false, false, false]);
  expect(addon.eval("return math.floor(ns.GetModule('Upgrades').Compare(__link(6)))"), "the bag arrows and the auction house still compare it: the better ring against the weaker").toBe(100);
  expect(addon.eval("local up, good = __tt, { ns.Theme.RGB('good') } __tt.AddLine = function(self, text, r) self.lines[1] = r == good[1] end return __line(2)"), "an upgrade in the good color").toBe(true);
  addon.eval("ns.GetModule('Upgrades').settings.tooltip = false");
  expect(addon.eval("return __line(2)"), "switched off").toBe(false);
  const bare = loggedIn("__tt = {} function __tt:AddLine(t) self.lines[#self.lines + 1] = t end");
  expect(bare.eval('__tt.lines = {} ns.GetModule("Upgrades").AddLine(__tt, "item:2") return #__tt.lines'), "a client without item stats: no line").toBe(0);
});

it("upgrades: the role picks the weights, and /vg weights shows and changes them", () => {
  const addon = loggedIn(GEAR_ENV);
  addon.slash("weights");
  expect(chatHas(addon, /Weights for strength \(role damage\): AGI 0\.6, AP 0\.5, ARMOR 0\.01, ARP 0\.4, CRIT 0\.8, DPS 2\.5, EXP 0\.7, HASTE 0\.6, HIT 0\.9, STA 0\.2, STR 1/), "the kind, the role and every weight").toBe(true);
  addon.slash("weights set str 2");
  expect([chatHas(addon, /STR is worth 2 for strength now\./), addon.eval("return (ns.GetModule('Upgrades').Current()).STR")], "one weight changed, and used").toEqual([true, 2]);
  addon.slash("weights set luck 1");
  expect(chatHas(addon, /Use \/vg weights set <stat> <number>; stats: AGI, AP, ARMOR, ARP, BLOCK, BLOCKVALUE, CRIT, DEF, DODGE, DPS, EXP, HASTE, HIT, INT, MP5, PARRY, RAP, SP, SPI, STA, STR\./), "an unknown stat lists the ones there are").toBe(true);
  // How many usage lines chat has had.
  const usage = () => Array.from(addon.chat()).filter((line) => /Use \/vg weights set <stat> <number>/.test(line)).length;
  const before = usage();
  addon.slash("weights set str nan");
  addon.slash("weights set str 1e400");
  expect([usage() - before, addon.eval("return (ns.GetModule('Upgrades').Current()).STR")], "nan and an overflow to inf are refused with the usage line; STR stays").toEqual([2, 2]);
  addon.slash("weights reset");
  expect([chatHas(addon, /back to the defaults/), addon.eval("return (ns.GetModule('Upgrades').Current()).STR")], "reset").toEqual([true, 1]);
  addon.eval("__wfgWorld.units.player.role = 'TANK'");
  addon.fire("PLAYER_ROLES_ASSIGNED");
  expect(addon.eval("local UP = ns.GetModule('Upgrades') return { select(2, UP.Current()), UP.Role() }"), "a tank role: the tank weights").toEqual(["tank", "tank"]);
  addon.eval("__wfgWorld.units.player.role = 'NONE'");
  addon.fire("GROUP_LEFT");
  expect(addon.eval("return select(2, ns.GetModule('Upgrades').Current())"), "G2-2 out of the group: the damage weights again").toBe("strength");
  addon.eval("__wfgWorld.units.player.role = __wfgWorld.secret('TANK')");
  expect(addon.eval("return ns.GetModule('Upgrades').Role()"), "a hidden group role counts as none: damage").toBe("damage");
  addon.eval("ns.GetModule('Upgrades').settings.role = 'healer' ns.GetModule('Upgrades').Changed()");
  expect(addon.eval("return select(2, ns.GetModule('Upgrades').Current())"), "a role the class doesn't have: its damage weights").toBe("strength");
  expect(addon.eval("local W = ns.UpgradeWeights return { W.Kind('DRUID', 'healer'), W.Kind('TEST-ONLY', 'tank') }"), "a druid healer; a class not listed").toEqual(["healer", "caster"]);
  const off = loggedIn(GEAR_ENV, { savedVariables: "VanguardDB.profiles = { Default = { modules = { Upgrades = false } } }" });
  expect(off.eval("local UP = ns.GetModule('Upgrades') UP.Changed() UP.MarkBag({}) return UP.current == nil"), "switched off: the role switch and a bag without items do nothing").toBe(true);
});

it("upgrades: weights go out and come back as a string", () => {
  const addon = loggedIn(GEAR_ENV);
  addon.slash("weights set hit 3");
  addon.slash("weights export");
  const text = addon.eval("return Vanguard_TextEdit:GetText()");
  expect(/^VG1:weights:/.test(text), "export shows a weights string").toBe(true);
  addon.slash("weights reset");
  addon.slash("weights import");
  addon.eval(`Vanguard_TextEdit:SetText(${JSON.stringify(text)}) Vanguard_TextDialog.primary:GetScript("OnClick")(Vanguard_TextDialog.primary)`);
  expect([chatHas(addon, /Imported weights for strength\./), addon.eval("return (ns.GetModule('Upgrades').Current()).HIT")], "import puts them back").toEqual([true, 3]);
  // UP.Import of a Lua string expression: { ok, why }.
  const bad = (lua) => addon.eval(`local ok, why = ns.GetModule("Upgrades").Import(${lua}) return { ok, why }`);
  expect(bad('"garbage"'), "not a string at all").toEqual([false, "not a Vanguard profile string"]);
  expect(bad('ns.Serialize.Encode("profile", {})'), "a profile string").toEqual([false, "not a weights string"]);
  expect(bad('ns.Serialize.Encode("weights", { kind = "strength", weights = { STR = 4, LUCK = 9, HIT = "x" } })'), "unknown stats and non-numbers are dropped").toEqual([true, "strength"]);
  expect(addon.eval("local c = ns.GetModule('Upgrades').Current() return { str = c.STR, noLuck = c.LUCK == nil, hit = c.HIT }"), "only STR came through").toEqual({ str: 4, noLuck: true, hit: 0.9 });
  addon.slash("weights import");
  addon.eval('Vanguard_TextEdit:SetText("garbage") Vanguard_TextDialog.primary:GetScript("OnClick")(Vanguard_TextDialog.primary)');
  expect(chatHas(addon, /Import failed: not a Vanguard profile string\./), "a failed paste says why").toBe(true);
});

it("upgrades: a cap set to 0 (none) goes out and comes back as 0, not the kind's own cap", () => {
  const addon = loggedIn(GEAR_ENV);
  // The strength kind's hit cap in use.
  const cap = () => addon.eval("return ns.GetModule('Upgrades').Cap('strength', 'HIT')");
  expect(cap(), "a warrior's hit cap starts at the kind's own").toBe(8);
  addon.eval("ns.GetModule('Upgrades').SetCap('strength', 'HIT', 0)");
  addon.slash("weights export");
  const text = addon.eval("return Vanguard_TextEdit:GetText()");
  addon.eval("ns.GetModule('Upgrades').ResetCaps('strength')");
  addon.eval(`ns.GetModule("Upgrades").Import(${JSON.stringify(text)})`);
  expect(cap(), "the no-cap choice survives the string").toBe(0);
});

it("upgrades: a guide string parses, and a long hostile paste is refused quickly", () => {
  const addon = loggedIn(GEAR_ENV);
  // Whether a Lua string expression parses as a guide string.
  const parse = (lua) => addon.eval(`return ns.UpgradeStrings.Parse(${lua}) ~= nil`);
  expect(parse('\'(Pawn:v1:"Mine":Class=Warrior,Strength=1)\''), "a real guide string still parses").toBe(true);
  expect(parse('\'(Pawn:v1:"My "odd" name":Class=Warrior,Strength=1)\''), "a name holding quotes still parses").toBe(true);
  const start = Date.now();
  expect(parse('\'(a:v1:"\' .. string.rep(\'":\', 16000)'), "no closing bracket: not a guide string").toBe(false);
  expect(Date.now() - start, "and it takes no time").toBeLessThan(1000);
});

it("upgrades: switching Gear upgrades off closes the wizard, and an import box left open says it is off (H45-33-101)", () => {
  const addon = loggedIn(GEAR_ENV);
  addon.slash("weights wizard");
  addon.eval("ns.SetModuleEnabled('Upgrades', false)");
  expect(addon.eval("return Vanguard_WeightsWizard:IsShown()"), "the wizard goes with the module").toBe(false);
  addon.eval("ns.SetModuleEnabled('Upgrades', true)");
  addon.slash("weights import");
  addon.eval("ns.SetModuleEnabled('Upgrades', false)");
  addon.eval(`Vanguard_TextEdit:SetText('( Tool: v1: "TEST-ONLY": Strength=1 )') Vanguard_TextDialog.primary:GetScript("OnClick")(Vanguard_TextDialog.primary)`);
  expect([addon.eval("return #ns.errors"), addon.eval("return Vanguard_TextDialog:IsShown()"), chatHas(addon, /Gear upgrades is switched off/)], "Import says it is off, no error, the box closes").toEqual([0, false, true]);
});

it("H75-x-1 Replace answered on the import question after Gear upgrades went off imports nothing and says it is off", () => {
  const addon = loggedIn(GEAR_ENV);
  addon.slash("weights set STR 1.5");
  addon.slash("weights import");
  addon.eval(`Vanguard_TextEdit:SetText('( Tool: v1: "TEST-ONLY": Class=Warrior, Strength=1 )') Vanguard_TextDialog.primary:GetScript("OnClick")(Vanguard_TextDialog.primary)`);
  expect(addon.eval("return Vanguard_Question:IsShown()"), "the Replace question is up").toBe(true);
  addon.eval("ns.SetModuleEnabled('Upgrades', false)");
  addon.click("Vanguard_Question.confirm");
  expect([addon.eval("return #ns.errors"), chatHas(addon, /Gear upgrades is switched off/)], "no error, chat says it is off").toEqual([0, true]);
});

it("upgrades: the weights wizard has a slider for every stat, and saves only on Save", () => {
  const addon = loggedIn(GEAR_ENV);
  // Runs Lua in the client.
  const lua = (code) => addon.eval(code);
  // Clicks the button the Lua expression names.
  const click = (expr) => lua(`local b = ${expr} b:GetScript("OnClick")(b)`);
  // The strength weight in use.
  const stat = () => lua("return (ns.GetModule('Upgrades').Current()).STR");
  addon.slash("weights set hit 1.5");
  addon.slash("weights wizard");
  expect(lua("return { Vanguard_WeightsWizard:IsShown(), Vanguard_WeightsWizard.caption:GetText() }"), "it opens and says who the weights are for").toEqual([true, "Weights for strength (role damage). The Weigh stats for choice under Gear upgrades picks the role; 0 makes a stat worthless."]);
  // Each slider as "label weight", in order.
  const rows = () => lua("local out = {} for _, r in ipairs(Vanguard_WeightsWizard.rows) do out[#out + 1] = r.label:GetText() .. ' ' .. r.get() end return out");
  const opened = rows();
  expect(opened.length, "a slider for every stat").toBe(21);
  expect(opened.slice(0, 4), "what the kind values first, starting from this profile's weights").toEqual(["Weapon damage per second 2.5", "Strength 1", "Hit rating 1.5", "Crit rating 0.8"]);
  expect(opened.slice(-2), "then the stats it doesn't, by name").toEqual(["Spell power 0", "Spirit 0"]);
  const wizard = "Vanguard_WeightsWizard";
  expect(titleOf(addon, wizard), "a window title: the display role in the text colour, T.SPACE.pad in, on the close button's line").toEqual({ size: titleSize(addon), text: true, left: 16, mid: -24 });
  expect(closeOf(addon, wizard), "with the X where every window has it").toEqual([px(addon, 24), px(addon, 24), true]);
  expect([escapes(addon, wizard), alphaOf(addon, wizard)], "Escape closes it; the dialog alpha").toEqual([true, 0.98]);
  const caption = addon.frame(`${wizard}.caption`);
  expect([caption.font.size, isTok(addon, caption.textColor, "muted"), insets(addon, `${wizard}.caption`, wizard).slice(0, 2)], "the caption is a note: small muted, T.SPACE.pad in, under the head").toEqual([addon.eval("return ns.Theme.RoleSize('small')"), true, [16, 40]]);
  expect(insets(addon, `${wizard}.view`, wizard), "the list is T.SPACE.pad in, a gap (8) under the caption and the three cap rows (20 and a gap each), a thumb's gutter (12) more on the right, over the foot (50)").toEqual([16, 40 + lua(`return ${wizard}.caption:GetHeight()`) + 8 + 3 * 28, 28, 50]);
  expect(lua(`local r = ${wizard}.rows[1] return { r:GetWidth(), r:GetHeight(), r.box:GetWidth(), r.box:GetHeight(), r.box:GetLeft() - r:GetRight(), ${wizard}.view:GetRight() - r.box:GetRight() }`), "a stat's slider (348) and its box (60 by 20, a gap of 8 on) fill the list's width (416)").toEqual([348, 28, 60, 20, 8, 0]);
  expect(thumbOf(addon, `${wizard}.view`, wizard), "21 stats are more than fit: the thumb shows, in the right pad").toEqual([true, true, 16]);
  lua(`${wizard}.view:Fit(100)`);
  expect(thumbOf(addon, `${wizard}.view`, wizard)[0], "a list that fits has no thumb").toBe(false);
  expect([buttonOf(addon, `${wizard}.save`), buttonOf(addon, `${wizard}.cancel`), buttonOf(addon, `${wizard}.defaults`)], "Save is the one accent button; Cancel and Defaults are plain; all standalone, 120 wide").toEqual([[true, "Save", 26, 120], [false, "Cancel", 26, 120], [false, "Defaults", 26, 120]]);
  expect(insets(addon, `${wizard}.save`, wizard).slice(2), "Save a pad from the corner").toEqual([16, 16]);
  addon.click(`${wizard}.chrome.close`);
  expect(lua(`return ${wizard}:IsShown()`), "the X closes it").toBe(false);
  addon.slash("weights wizard");
  pressEscape(addon);
  expect([lua(`return ${wizard}:IsShown()`), stat()], "so does Escape, and nothing is saved").toEqual([false, 1]);
  addon.slash("weights wizard");
  lua("Vanguard_WeightsWizard.rows[2].set(2) Vanguard_WeightsWizard.rows[21].set(0.5)");
  expect(stat(), "nothing is saved before Save").toBe(1);
  click("Vanguard_WeightsWizard.cancel");
  expect([lua("return Vanguard_WeightsWizard:IsShown()"), stat()], "Cancel changes nothing").toEqual([false, 1]);
  addon.slash("weights wizard");
  lua("Vanguard_WeightsWizard.rows[2].set(2)");
  click("Vanguard_WeightsWizard.defaults");
  expect(rows().slice(1, 3), "Defaults put the kind's defaults back").toEqual(["Strength 1", "Hit rating 0.9"]);
  lua("Vanguard_WeightsWizard.rows[2].set(2) Vanguard_WeightsWizard.rows[21].set(0.5)");
  lua("local r = Vanguard_WeightsWizard.rows[3] r.box:SetText('4.25') r.box:GetScript('OnEnterPressed')(r.box)");
  lua("local r = Vanguard_WeightsWizard.rows[4] r.box:SetText('lots') r.box:GetScript('OnEditFocusLost')(r.box)");
  expect(lua("local f = Vanguard_WeightsWizard return { f.rows[3].get(), f.rows[3].box:GetText(), f.rows[4].box:GetText() }"), "a box takes an exact weight past the slider's end; anything else puts it back").toEqual([4.25, "4.25", "0.8"]);
  lua("local r = Vanguard_WeightsWizard.rows[4] r.box:SetText('1e400') r.box:GetScript('OnEnterPressed')(r.box)");
  expect(lua("local r = Vanguard_WeightsWizard.rows[4] return { r.get(), r.box:GetText() }"), "a number too big to be finite puts it back too").toEqual([0.8, "0.8"]);
  click("Vanguard_WeightsWizard.save");
  expect([lua("return Vanguard_WeightsWizard:IsShown()"), stat(), chatHas(addon, /Stat weights saved for strength \(role damage\)\./)], "Save keeps the change and closes").toEqual([false, 2, true]);
  expect(lua("return ns.GetModule('Upgrades').settings.weights.WARRIOR.strength"), "only what differs from the defaults is kept, for the class").toEqual({ STR: 2, SPI: 0.5, HIT: 4.25 });
  addon.slash("weights wizard");
  click("Vanguard_WeightsWizard.defaults");
  click("Vanguard_WeightsWizard.save");
  expect(lua("return ns.GetModule('Upgrades').settings.weights.WARRIOR.strength == nil"), "saving the defaults keeps nothing").toBe(true);
  addon.slash("weights wizard");
  lua("local r = Vanguard_WeightsWizard.rows[5] r.exact(0.005) r:Refresh() r.box:GetScript('OnEditFocusLost')(r.box)");
  expect(lua("return Vanguard_WeightsWizard.rows[5].get()"), "clicking in and out of a box leaves a weight the slider could not make as it is").toBe(0.005);
  lua("local r = Vanguard_WeightsWizard.rows[5] r.box:SetText('0.714') r.box:GetScript('OnEnterPressed')(r.box)");
  expect(lua("return Vanguard_WeightsWizard.rows[5].get()"), "a typed weight is kept to the digit").toBe(0.714);
  click("Vanguard_WeightsWizard.cancel");
});

it("upgrades: the wizard names every stat, and says when Gear upgrades is off", () => {
  const addon = loggedIn(GEAR_ENV);
  expect(addon.eval("local missing = {} for short in pairs(ns.UpgradeWeights.STATS) do if not ns.GetModule('Upgrades').Wizard.LABELS[short] then missing[#missing + 1] = short end end return missing"), "every stat has a name").toEqual({});
  const off = loggedIn(GEAR_ENV, { savedVariables: "VanguardDB.profiles = { Default = { modules = { Upgrades = false } } }" });
  off.slash("weights wizard");
  expect(chatHas(off, /Gear upgrades is switched off/), "with the module off it says so").toBe(true);
  off.clearChat();
  off.slash("weights");
  expect(chatHas(off, /Gear upgrades is switched off/), "and so does /vg weights").toBe(true);
  off.clearChat();
  off.eval("ns.SetModuleEnabled('Upgrades', true)");
  off.slash("weights wizard");
  expect([off.eval("return ns.GetModule('Upgrades').settings ~= nil"), chatHas(off, /Gear upgrades (starts|couldn't start)|switched off/)], "switched on under Modules it starts at once (a live module), so the wizard opens").toEqual([true, false]);
});

// H54-61: Gear upgrades is live: switched on in a fight it starts when the fight ends, and a failed start is tried
// again by switching it off and on; the wizard says which.
it("upgrades: the wizard says Gear upgrades starts when the fight ends after a switch-on in a fight, and it does", () => {
  const addon = loggedIn(GEAR_ENV);
  addon.eval("ns.SetModuleEnabled('Upgrades', false)");
  addon.advance(1);
  setCombat(addon, true);
  addon.eval("ns.SetModuleEnabled('Upgrades', true)");
  addon.eval("ns.GetModule('Upgrades').Wizard.Open()");
  expect([chatHas(addon, /Gear upgrades waits until the fight is over\./), chatHas(addon, /reload|couldn't start/)], "the wait is for the fight, not a reload").toEqual([true, false]);
  setCombat(addon, false);
  expect(addon.eval("return ns.GetModule('Upgrades').settings ~= nil"), "running once the fight is over").toBe(true);
});

it("upgrades: the wizard says the start failed, and to switch it off and on, when Gear upgrades raised on its way up", () => {
  expectErrors("module Upgrades: eval:2: TEST-ONLY boom");
  const addon = loggedIn(GEAR_ENV, { savedVariables: "VanguardDB.profiles = { Default = { modules = { Upgrades = false } } }" });
  addon.eval("local UP = ns.GetModule('Upgrades') local enable = UP.Enable UP.Enable = function() UP.Enable = enable error('TEST-ONLY boom') end ns.SetModuleEnabled('Upgrades', true)");
  addon.eval("ns.GetModule('Upgrades').Wizard.Open()");
  expect([chatHas(addon, /Gear upgrades couldn't start: switch it off and on under Modules/), chatHas(addon, /reload|waits until the fight is over/)], "a failed start is not a reload or a fight").toEqual([true, false]);
  addon.eval("ns.SetModuleEnabled('Upgrades', false) ns.SetModuleEnabled('Upgrades', true)");
  expect(addon.eval("return ns.GetModule('Upgrades').settings ~= nil"), "switched off and on it starts").toBe(true);
});

// TEST-ONLY combined bag holding better bracers (2) and worse ones (3), and a slot that isn't a bag button.
const BAG_ENV = `
  local f = CreateFrame("Frame", "ContainerFrameCombinedBags", UIParent)
  __buttons = {}
  for slot = 1, 2 do local b = CreateFrame("Button", nil, f) b.GetBagID = function() return 0 end b.GetID = function() return slot end __buttons[slot] = b end
  __buttons[3] = CreateFrame("Button", nil, f)
  function f:EnumerateValidItems() return ipairs(__buttons) end
  function f:UpdateItems() end
  __wfgWorld.bags[0] = { [1] = { itemID = 2, link = __link(2) }, [2] = { itemID = 3, link = __link(3) } }
`;

it("upgrades: an item whose stats arrive late gets its arrow when the client sends them, and only that item re-marks", () => {
  const addon = loggedIn(GEAR_ENV + BAG_ENV, { savedVariables: "VanguardDB.profiles = { Default = { modules = { Bags = false } } }" });
  // Whether each of the two bag buttons shows its upgrade arrow.
  const arrows = () => addon.eval("local out = {} for i = 1, 2 do local a = ns.FrameState('vgUpgrade')[__buttons[i]] out[i] = a ~= nil and a:IsShown() end return out");
  addon.eval("__stats = C_Item.GetItemStats __asked = {} C_Item.RequestLoadItemDataByID = function(id) __asked[#__asked + 1] = id end C_Item.GetItemStats = function(link) if __loaded then return __stats(link) end end");
  addon.eval("ContainerFrameCombinedBags:UpdateItems() ContainerFrameCombinedBags:UpdateItems()");
  expect([arrows(), addon.eval("local n = 0 for _, id in ipairs(__asked) do if id == 2 then n = n + 1 end end return n")], "stats not in: no arrow, the data asked for once per item").toEqual([[false, false], 1]);
  addon.eval("__loaded = true");
  addon.fire("GET_ITEM_INFO_RECEIVED", 999, true);
  expect(arrows(), "an item nobody waited for: nothing re-marked").toEqual([false, false]);
  addon.fire("GET_ITEM_INFO_RECEIVED", 2, true);
  expect(arrows(), "the waited item arrives: the better bracers get their arrow").toEqual([true, false]);
});

// GET_ITEM_INFO_RECEIVED(itemID, success): forever Blizzard_APIDocumentationGenerated/ItemDocumentation.lua:1815-1820.
it("H50-64 upgrades: an item whose data fails to load is not asked for again and again, and a later success still marks", () => {
  const addon = loggedIn(GEAR_ENV + BAG_ENV, { savedVariables: "VanguardDB.profiles = { Default = { modules = { Bags = false } } }" });
  addon.eval("__stats = C_Item.GetItemStats __asked = {} C_Item.RequestLoadItemDataByID = function(id) __asked[#__asked + 1] = id end C_Item.GetItemStats = function(link) if __loaded then return __stats(link) end end");
  addon.eval("ContainerFrameCombinedBags:UpdateItems()");
  // How many times the bracers (item 2) were asked for.
  const asked = () => addon.eval("local n = 0 for _, id in ipairs(__asked) do if id == 2 then n = n + 1 end end return n");
  for (let i = 0; i < 5; i++) addon.fire("GET_ITEM_INFO_RECEIVED", 2, false);
  expect(asked(), "five failed loads: the bag is not marked, so the item is not asked for again").toBe(1);
  addon.eval("ContainerFrameCombinedBags:UpdateItems()");
  expect(asked(), "the next look at the bag asks once more").toBe(2);
  addon.eval("__loaded = true");
  addon.fire("GET_ITEM_INFO_RECEIVED", 2, true);
  expect(addon.eval("local a = ns.FrameState('vgUpgrade')[__buttons[1]] return a ~= nil and a:IsShown()"), "a later success still marks the bag").toBe(true);
});

it("upgrades: changed weights and the bag switch mark the open combined bag at once (H46-33-102)", () => {
  const addon = loggedIn(GEAR_ENV + BAG_ENV + CLICK_LUA, { savedVariables: "VanguardDB.profiles = { Default = { modules = { Bags = false } } }" });
  // Whether the better bracers' slot shows its arrow.
  const arrow = () => addon.eval("local a = ns.FrameState('vgUpgrade')[__buttons[1]] return a ~= nil and a:IsShown()");
  addon.eval("ContainerFrameCombinedBags:UpdateItems()");
  expect(arrow(), "the better bracers have the arrow").toBe(true);
  addon.slash("weights set str 0");
  expect(arrow(), "strength worth nothing: they are no upgrade, and the arrow goes at once").toBe(false);
  addon.slash("weights reset");
  expect(arrow(), "the weights back: it returns").toBe(true);
  addon.eval('ns.Options.Show("town")');
  addon.eval('__click("Arrow on upgrades in the combined bag")');
  expect(arrow(), "the bag switch off: the arrow goes at once").toBe(false);
  addon.eval('__click("Arrow on upgrades in the combined bag")');
  expect(arrow(), "on again: it returns").toBe(true);
  addon.eval("ns.SetModuleEnabled('Upgrades', false)");
  expect(arrow(), "Gear upgrades off: the arrow stays gone").toBe(false);
});

it("upgrades: arrows on upgrades in the combined bag and on quest rewards", () => {
  const addon = loggedIn(GEAR_ENV + BAG_ENV, { savedVariables: "VanguardDB.profiles = { Default = { modules = { Bags = false } } }" });
  // Whether each of the three bag buttons shows its arrow.
  const arrows = () => addon.eval("local out = {} for i = 1, 3 do local a = ns.FrameState('vgUpgrade')[__buttons[i]] out[i] = a ~= nil and a:IsShown() end return out");
  addon.eval("ContainerFrameCombinedBags:UpdateItems()");
  expect(arrows(), "the better bracers only").toEqual([true, false, false]);
  addon.eval("__worn[9] = __link(2)");
  addon.fire("PLAYER_EQUIPMENT_CHANGED", 9);
  expect(arrows(), "wearing them now: no arrow").toEqual([false, false, false]);
  addon.eval("__worn[9] = nil ContainerFrameCombinedBags:Hide()");
  addon.fire("PLAYER_EQUIPMENT_CHANGED", 9);
  expect(arrows(), "a closed bag isn't marked until it updates").toEqual([false, false, false]);
  addon.eval("ns.GetModule('Upgrades').settings.bags = false ContainerFrameCombinedBags:UpdateItems()");
  expect(arrows(), "switched off").toEqual([false, false, false]);
  // Paints a reward card for a link (a Lua expression); whether its arrow shows.
  const card = (link) => addon.eval(`local QP = ns.QuestParts local c = __card or QP.Card(UIParent) __card = c
    QP.PaintCard(c, { name = "TEST-ONLY Reward", texture = 1, count = 1, quality = 2, link = ${link} }) return ns.FrameState('vgUpgrade')[c] ~= nil and ns.FrameState('vgUpgrade')[c]:IsShown()`);
  expect([card("__link(2)"), card("nil")], "a reward that's an upgrade gets the arrow; one with no link doesn't").toEqual([true, false]);
  addon.eval("ns.GetModule('Upgrades').settings.quests = false");
  expect(card("__link(2)"), "switched off").toBe(false);
});

// H4-6-6: a reward whose stats the client hasn't loaded yet gets no verdict, and none is remembered.
it("upgrades: an item whose stats haven't loaded gets no arrow or line, then both once they arrive", () => {
  const addon = loggedIn(GEAR_ENV + BAG_ENV, { savedVariables: "VanguardDB.profiles = { Default = { modules = { Bags = false } } }" });
  addon.eval("__unloaded = true local real = C_Item.GetItemStats C_Item.GetItemStats = function(link) if __unloaded and tostring(link):find('item:2:') then return nil end return real(link) end");
  // Whether the reward card shows its upgrade arrow.
  const card = () => addon.eval(`local QP = ns.QuestParts local c = __card or QP.Card(UIParent) __card = c
    QP.PaintCard(c, { name = "TEST-ONLY Reward", texture = 1, count = 1, quality = 2, link = __link(2) }) return ns.FrameState('vgUpgrade')[c] ~= nil and ns.FrameState('vgUpgrade')[c]:IsShown()`);
  expect([card(), addon.eval("return __line(2)")], "no stats yet: no arrow, no Downgrade line").toEqual([false, false]);
  addon.eval("__unloaded = false");
  expect([card(), addon.eval("return __line(2) ~= false")], "the stats arrived: the arrow and the Upgrade line").toEqual([true, true]);
});

// CR-1: a worn item whose stats haven't loaded is no 0 to beat: the candidate gets no verdict until it loads.
it("upgrades: against a worn item whose stats haven't loaded, nothing is judged, then it is once they arrive", () => {
  const addon = loggedIn(GEAR_ENV);
  addon.eval("__unloaded = {} local real = C_Item.GetItemStats C_Item.GetItemStats = function(link) if __unloaded[tonumber(tostring(link):match('item:(%d+)'))] then return nil end return real(link) end");
  // UP.Compare's per cent for item n, as a whole number, or false for no verdict.
  const pct = (n) => addon.eval(`local p = ns.GetModule("Upgrades").Compare(__link(${n})) return p and math.floor(p + 0.5) or false`);
  addon.eval("__unloaded = { [1] = true, [5] = true, [9] = true }");
  expect([pct(2), pct(4), pct(7), addon.eval("return __line(2)")], "worn bracers, a worn ring, the worn off hand unloaded: no verdict, no line").toEqual([false, false, false, false]);
  addon.eval("__unloaded = { [8] = true } ns.GetModule(\"Upgrades\").scores = {}");
  expect(pct(7), "the worn main hand unloaded: no verdict for a two-hander").toBe(false);
  addon.eval("__unloaded = {}");
  expect([pct(2), pct(4), pct(7)], "the worn stats arrived: the real changes").toEqual([20, 50, 163]);
});
// Bows (equip location INVTYPE_RANGED) in the bags: item 18 is strong, item 19 weak.
const BOW_ENV = GEAR_ENV + `__gear[18] = { "INVTYPE_RANGED", { ITEM_MOD_STRENGTH_SHORT = 20 } } __gear[19] = { "INVTYPE_RANGED", { ITEM_MOD_STRENGTH_SHORT = 1 } }`;

it("upgrades: on Retail a ranged weapon is judged against both hands, where Forever keeps its ranged slot", () => {
  const retail = loggedIn(BOW_ENV, { client: RETAIL_CLIENT });
  expect(retail.eval("return __line(18)"), "a strong bow against the weapons worn in the hands").toMatch(/^Upgrade \+\d+% \(estimate\) vs TEST-ONLY Item 8$/);
  expect(retail.eval("return __line(19)"), "a weak bow is a downgrade, not an empty slot").toMatch(/^Downgrade -\d+% \(estimate\)/);
  const forever = loggedIn(BOW_ENV);
  expect(forever.eval("return __line(19)"), "Forever: the empty ranged slot 18").toBe("Upgrade: fills an empty slot");
});

// Retail counts item level as a weight (ILVL 1 per item). Worn: main hand 31 and off hand 32 (20 STR, level 250 each);
// in the bags two-handers 33 (40 STR, level 250) and 34 (40 STR, level 280).
const PAIR_ENV = GEAR_ENV + `
  __gear[31] = { "INVTYPE_WEAPONMAINHAND", { ITEM_MOD_STRENGTH_SHORT = 20 }, 250 } __gear[32] = { "INVTYPE_WEAPONOFFHAND", { ITEM_MOD_STRENGTH_SHORT = 20 }, 250 }
  __gear[33] = { "INVTYPE_2HWEAPON", { ITEM_MOD_STRENGTH_SHORT = 40 }, 250 } __gear[34] = { "INVTYPE_2HWEAPON", { ITEM_MOD_STRENGTH_SHORT = 40 }, 280 }
  C_Item.GetDetailedItemLevelInfo = function(link) local g = __gear[tonumber(tostring(link):match("item:(%d+)"))] return g and g[3] end
  __worn[16], __worn[17] = __link(31), __link(32)
  function __cmp(n) return ns.GetModule("Upgrades").Compare(__link(n)) end
`;

it("upgrades: on Retail a two-hander's item level is weighed once against the pair it replaces (H46-33-103)", () => {
  const retail = loggedIn(PAIR_ENV, { client: RETAIL_CLIENT });
  expect(retail.eval("return math.floor(__cmp(33) + 0.5)"), "the same stats and level as the pair: no change").toBe(0);
  expect(retail.eval("return __cmp(34) > 0"), "thirty levels more is an upgrade").toBe(true);
  const forever = loggedIn(PAIR_ENV);
  expect(forever.eval("return math.floor(__cmp(34) + 0.5)"), "Forever has no item level weight: equal stats, no change whatever the level").toBe(0);
});

// Sets the player's class, specialization (its role and primary stat as the client names them) and group role, and
// answers the weights' kind and role.
const specKind = (addon, class_, spec, role) => {
  addon.eval(`__wfgWorld.units.player.class = "${class_}" __wfgWorld.spec = ${spec ? 1 : "nil"} __wfgWorld.specInfo[1] = ${spec || "nil"}
    UnitGroupRolesAssigned = function() return "${role}" end ns.GetModule("Upgrades").Changed()`);
  return addon.eval("local UP = ns.GetModule('Upgrades') local _, kind = UP.Current() return { kind, UP.Role() }");
};

it("upgrades: on Retail the specialization's main stat picks the damage kind, and its role stands in for none", () => {
  const retail = loggedIn(GEAR_ENV, { client: RETAIL_CLIENT });
  expect(specKind(retail, "DRUID", "{ role = 'DAMAGER', primaryStat = LE_UNIT_STAT_INTELLECT }", "DAMAGER"), "Balance is an Intellect user").toEqual(["caster", "damage"]);
  expect(specKind(retail, "SHAMAN", "{ role = 'DAMAGER', primaryStat = LE_UNIT_STAT_AGILITY }", "DAMAGER"), "Enhancement is an Agility user").toEqual(["agility", "damage"]);
  expect(specKind(retail, "PALADIN", "{ role = 'HEALER', primaryStat = LE_UNIT_STAT_INTELLECT }", "NONE"), "a solo Holy paladin is a healer").toEqual(["healer", "healer"]);
  expect(specKind(retail, "DRUID", "{ role = 'DAMAGER', primaryStat = LE_UNIT_STAT_STRENGTH }", "NONE"), "any other main stat").toEqual(["strength", "damage"]);
  expect(specKind(retail, "DRUID", "{ role = 'DAMAGER', primaryStat = 99 }", "NONE"), "an unknown main stat falls back to the class").toEqual(["agility", "damage"]);
  expect(specKind(retail, "DRUID", null, "NONE"), "no specialization: the class and damage").toEqual(["agility", "damage"]);
  retail.eval("C_SpecializationInfo.GetSpecializationInfo = nil");
  expect(specKind(retail, "DRUID", "{ role = 'HEALER' }", "NONE"), "a client with no spec info").toEqual(["agility", "damage"]);
});

it("upgrades: a new specialization on Retail scores gear afresh; Forever ignores specialization", () => {
  const retail = loggedIn(GEAR_ENV, { client: RETAIL_CLIENT });
  specKind(retail, "SHAMAN", "{ role = 'DAMAGER', primaryStat = LE_UNIT_STAT_INTELLECT }", "NONE");
  retail.eval("__wfgWorld.specInfo[1] = { role = 'DAMAGER', primaryStat = LE_UNIT_STAT_AGILITY }");
  retail.fire("ACTIVE_PLAYER_SPECIALIZATION_CHANGED");
  expect(retail.eval("return select(2, ns.GetModule('Upgrades').Current())"), "the kind follows the new spec").toBe("agility");
  const forever = loggedIn(GEAR_ENV);
  forever.eval("__wfgWorld.spec = 1 ns.GetModule('Upgrades').Changed()");
  expect(forever.eval("return { select(2, ns.GetModule('Upgrades').Current()), ns.GetModule('Upgrades').Role() }"), "Forever: the warrior's class and damage").toEqual(["strength", "damage"]);
});

it("H40-8-1: a one-hand weapon is compared with the weaker hand while a weapon is worn in each, else with the main hand", () => {
  const addon = loggedIn(GEAR_ENV + `
    __gear[20] = { "INVTYPE_WEAPON", { ITEM_MOD_DAMAGE_PER_SECOND_SHORT = 10 } } __gear[21] = { "INVTYPE_WEAPON", { ITEM_MOD_DAMAGE_PER_SECOND_SHORT = 4 } }
    __gear[22] = { "INVTYPE_WEAPON", { ITEM_MOD_DAMAGE_PER_SECOND_SHORT = 6 } }
    __worn[16] = __link(20)
  `);
  expect(addon.eval("return __line(22)"), "a shield in the off hand: the main hand").toBe("Downgrade -40% (estimate) vs TEST-ONLY Item 20");
  addon.eval("__worn[17] = nil");
  expect(addon.eval("return __line(22)"), "an empty off hand: the main hand").toBe("Downgrade -40% (estimate) vs TEST-ONLY Item 20");
  addon.eval("__worn[17] = __link(21)");
  expect(addon.eval("return __line(22)"), "a weapon in each hand: the weaker one").toBe("Upgrade +50% (estimate) vs TEST-ONLY Item 21");
});

// A1-1 (M11): a two-hander worn alone leaves the off-hand slot empty, and nothing can go in beside it.
// Item 7 is the two-hander; 9 a shield, 23 a held item, 24 an off-hand weapon, 25 a one-hand main-hand weapon.
const TWO_HANDER_ENV = GEAR_ENV + BAG_ENV + `
  __gear[23] = { "INVTYPE_HOLDABLE", { ITEM_MOD_STRENGTH_SHORT = 6 } } __gear[24] = { "INVTYPE_WEAPONOFFHAND", { ITEM_MOD_DAMAGE_PER_SECOND_SHORT = 4 } }
  __gear[25] = { "INVTYPE_WEAPONMAINHAND", { ITEM_MOD_DAMAGE_PER_SECOND_SHORT = 4 } }
  __worn[16], __worn[17] = __link(7), nil
`;

it("A1-1: with a two-hander worn, a shield, a held item and an off-hand weapon get no upgrade line and no arrow", () => {
  const addon = loggedIn(TWO_HANDER_ENV, { savedVariables: "VanguardDB.profiles = { Default = { modules = { Bags = false } } }" });
  expect(addon.eval("return { __line(9), __line(23), __line(24) }"), "no 'fills an empty slot' line beside a two-hander").toEqual([false, false, false]);
  expect(addon.eval("local pct, empty, worn = ns.GetModule('Upgrades').Compare(__link(9)) return { pct == nil, empty, worn == nil }"), "no verdict: not a change, not an empty slot, nothing named").toEqual([true, false, true]);
  addon.eval("__wfgWorld.bags[0][1] = { itemID = 9, link = __link(9) } ContainerFrameCombinedBags:UpdateItems()");
  expect(addon.eval("local a = ns.FrameState('vgUpgrade')[__buttons[1]] return a ~= nil and a:IsShown()"), "the shield in the bag gets no arrow").toBe(false);
  expect(addon.eval("return __line(25)"), "a main-hand weapon is still judged against the two-hander").toBe("Downgrade -60% (estimate) vs TEST-ONLY Item 7");
  addon.eval("__worn[16] = __link(25)");
  expect(addon.eval("return { __line(9), __line(23) }"), "a one-hander worn with the off hand empty: an off-hand item fills the slot").toEqual(["Upgrade: fills an empty slot", "Upgrade: fills an empty slot"]);
  addon.eval("__worn[16] = nil");
  expect(addon.eval("return __line(9)"), "both hands empty: it fills the slot").toBe("Upgrade: fills an empty slot");
});

it("A1-1: on Retail a bow worn alone gives an off-hand item no verdict; a one-hand ranged weapon leaves the slot open", () => {
  const retail = loggedIn(TWO_HANDER_ENV + `__gear[26] = { "INVTYPE_RANGED", { ITEM_MOD_DAMAGE_PER_SECOND_SHORT = 9 } } __gear[27] = { "INVTYPE_RANGEDRIGHT", { ITEM_MOD_DAMAGE_PER_SECOND_SHORT = 5 } }
    __worn[16] = __link(26)`, { client: RETAIL_CLIENT });
  expect(retail.eval("return __line(23)"), "a held item beside a bow: no line").toBe(false);
  retail.eval("__worn[16] = __link(27)");
  expect(retail.eval("return __line(23)"), "a gun-less INVTYPE_RANGEDRIGHT the client gives no subclass for: still two-handed, no line").toBe(false);
});

// H45-33-102: Retail's INVTYPE_RANGEDRIGHT is shared by guns, crossbows and wands; the weapon subclass (the 7th answer of
// GetItemInfoInstant, ItemDocumentation.lua; Enum.ItemWeaponSubclass in ItemConstantsDocumentation.lua) tells a wand (19, one hand).
it("H45-33-102: on Retail a wand is one-handed and a gun is two-handed, by the item's weapon subclass", () => {
  const retail = loggedIn(TWO_HANDER_ENV + `__gear[27] = { "INVTYPE_RANGEDRIGHT", { ITEM_MOD_DAMAGE_PER_SECOND_SHORT = 5 } } __gear[28] = { "INVTYPE_RANGEDRIGHT", { ITEM_MOD_DAMAGE_PER_SECOND_SHORT = 6 } }
    __sub = { [27] = 19, [28] = 3 }
    local base = C_Item.GetItemInfoInstant
    C_Item.GetItemInfoInstant = function(link) local id, a, b, loc, icon = base(link) local n = tonumber(tostring(link):match("item:(%d+)")) return id, a, b, loc, icon, 2, __sub[n] end`, { client: RETAIL_CLIENT });
  retail.eval("__worn[16], __worn[17] = __link(27), nil");
  expect(retail.eval("return __line(23)"), "a wand worn alone leaves the off hand open").toBe("Upgrade: fills an empty slot");
  retail.eval("__worn[16] = __link(28)");
  expect(retail.eval("return __line(23)"), "a gun worn alone does not").toBe(false);
  retail.eval("__worn[16], __worn[17] = __link(8), __link(9)");
  // The percent an item is over what is worn, rounded.
  const pct = (n) => retail.eval(`local p = ns.GetModule('Upgrades').Compare(__link(${n})) return p and math.floor(p + 0.5) or false`);
  expect([pct(27), pct(28)], "a wand (5 dps) against the main hand alone (3 dps); a gun (6 dps) against both hands (3 dps and a 2 str shield); Retail weighs dps at 0.5").toEqual([67, -14]);
});

it("H45-22-81 upgrades: per-kind weights next to a class key that is not a table still move to the class", () => {
  const addon = loggedIn(GEAR_ENV, { savedVariables: "VanguardDB.profiles = { Default = { Upgrades = { weights = { strength = { STR = 2 }, WARRIOR = 'x' } } } }" });
  expect(addon.eval("local w = ns.GetModule('Upgrades').settings.weights return { tostring(w.strength), w.WARRIOR.strength.STR }"), "the class key is rebuilt, the kind moved").toEqual(["nil", 2]);
});

// H45-40-204 and H45-40-R1: a saved weights or caps table with a non-table at the class or the kind level (a hand-edited
// file or a crafted profile string) is cleaned on load, so every reader answers and the defaults stand in.
it("H45-40-204 upgrades: wrong-shaped saved weights and caps do not break the readers", () => {
  // Whether each reader answered (did not raise) for a warrior on a profile with these Upgrades settings.
  const run = (saved) => {
    const addon = loggedIn('__wfgWorld.units.player.class = "WARRIOR"', { savedVariables: `VanguardDB.profiles = { Default = { Upgrades = ${saved} } }` });
    return addon.eval(`local UP = ns.GetModule('Upgrades') local out = {}
      for _, f in ipairs({ function() return UP.Current() end, function() return UP.Cap('strength', 'HIT') end, function() return UP.SetCap('strength', 'HIT', 5) end, function() return UP.Own('strength') and 1 end, function() return UP.SetOwn('strength', { STR = 2 }) end }) do
        out[#out + 1] = pcall(f) end return out`);
  };
  const all = [true, true, true, true, true];
  expect({
    weightsClass: run("{ weights = { WARRIOR = 7 } }"),
    weightsKind: run("{ weights = { WARRIOR = { strength = 7, tank = 7 } } }"),
    capsClass: run("{ caps = { WARRIOR = 7 } }"),
    capsKind: run("{ caps = { WARRIOR = { strength = 7, tank = 7 } } }"),
  }).toEqual({ weightsClass: all, weightsKind: all, capsClass: all, capsKind: all });
});

it("H45-D-G3 upgrades: a saved cap that is not a number compares as the kind's own cap does", () => {
  // Whether the tooltip line for better bracers came, with this saved cap on strength HIT.
  const line = (cap) => {
    const addon = loggedIn(GEAR_ENV, { savedVariables: `VanguardDB.profiles = { Default = { Upgrades = { caps = { WARRIOR = { strength = { HIT = ${cap} } } } } } }` });
    return addon.eval("local ok, v = pcall(__line, 2) return { ok, v }");
  };
  expect({ text: line("'x'"), table: line("{}") }, "the tooltip line still comes").toEqual({ text: [true, "Upgrade +20% (estimate) vs TEST-ONLY Item 1"], table: [true, "Upgrade +20% (estimate) vs TEST-ONLY Item 1"] });
});
