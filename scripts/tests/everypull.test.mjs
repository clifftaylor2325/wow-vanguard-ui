// everypull: Watch list (Modules/WatchList.lua), Smart buttons (Modules/SmartButtons.lua) and Never full
// (Modules/NeverFull.lua), Vanguard's real Lua in the TEST-ONLY headless client (scripts/lib/lua-harness.mjs).

import { expect, it } from "vitest";
import { CLICK_LUA, chatHas, loggedIn, setCombat } from "./helpers.mjs";
import { lifecycleCases, moduleOn } from "./lifecycle-helpers.mjs";

// TEST-ONLY speech: the game's voices and every line said.
const SPEECH = `
  __spoken = {}
  C_VoiceChat = { GetTtsVoices = function() return { { voiceID = 7, name = "TEST-ONLY voice" } } end,
    SpeakText = function(voice, text, rate, volume, overlap) __spoken[#__spoken + 1] = { voice, text, rate, volume, overlap } end }
`;

// The watch list's icons on screen: { texture, greyed, mark } each, in order.
const ICONS = `
  local out = {}
  for _, c in ipairs(ns.GetModule("WatchList").cells) do
    if c:IsShown() then out[#out + 1] = { tostring(c.icon:GetTexture()), c.icon:IsDesaturated() == true, c.mark:GetText() } end
  end
  return out
`;

// The icons as a list (an empty Lua table reads as {}).
const icons = (addon) => { const r = addon.eval(ICONS); return Array.isArray(r) ? r : []; };

// The Watch list switched on: it starts off until the player asks for it.
const WATCH_ON = moduleOn("WatchList");

// A level 60 mage who knows Arcane Intellect, logged in with the watch list on, the list checked once.
function mage(extra = "", saved = "") {
  const addon = loggedIn(`${CLICK_LUA} ${SPEECH} ${extra}`, { savedVariables: saved + WATCH_ON });
  addon.eval('__wfgWorld.learn(1459, { name = "Arcane Intellect" })');
  addon.update(0.05);
  return addon;
}

// Arcane Intellect as the player wears it.
const INTELLECT = { name: "Arcane Intellect", spellId: 1459, duration: 1800, sourceUnit: "player", icon: "TEST-ONLY-ICON-intellect" };

it("watch list: a mage's starter line shows Arcane Intellect greyed and marked while it is missing, says so once, and goes with the buff", () => {
  const addon = mage();
  expect(icons(addon), "the missing buff, greyed with !").toEqual([["Interface\\Icons\\Spell_Holy_MagicalSentry", true, "!"]]);
  expect(chatHas(addon, /Watch list: Arcane Intellect is missing\./), "told once in chat").toBe(true);
  expect(addon.eval("local n = 0 for _, s in ipairs(__wfgStub.world.sounds) do if s == 'TELL_MESSAGE' then n = n + 1 end end return n"), "and the alert sound, once").toBe(1);
  addon.world.addAura("player", INTELLECT);
  addon.update(0.05);
  expect(icons(addon), "the buff is back: nothing shows").toEqual([]);
  addon.world.removeAura("player", "Arcane Intellect");
  addon.update(0.05);
  expect(icons(addon).length, "missing again").toBe(1);
  expect(addon.eval("local n = 0 for _, l in ipairs(ns.Notices.Session().list) do if l.title == 'Watch list' then n = n + 1 end end return n"), "told again only after it was back").toBe(2);
});

it("watch list: a missing icon stays through a fight and is not told again after it, nor when the list changes", () => {
  const addon = mage();
  const told = "local n = 0 for _, l in ipairs(ns.Notices.Session().list) do if l.text:find('Arcane Intellect') then n = n + 1 end end return n";
  setCombat(addon, true);
  addon.update(0.05);
  addon.eval('ns.GetModule("WatchList").Refresh()');
  expect(icons(addon).length, "still shown in the fight").toBe(1);
  setCombat(addon, false);
  addon.update(0.05);
  addon.eval('__wfgWorld.learn(12345, { name = "TEST-ONLY Clearcasting" }) ns.GetModule("WatchList").Add(12345)');
  expect(addon.eval(told), "Arcane Intellect told once in all (the new line is told of on its own)").toBe(1);
});

it("watch list: a starter line stays quiet until you know its spell, and a fight waits to say a buff is missing", () => {
  const addon = loggedIn(`${CLICK_LUA} ${SPEECH}`, { savedVariables: WATCH_ON });
  addon.update(0.05);
  expect(icons(addon), "a mage who knows neither spell: nothing").toEqual([]);
  addon.eval('__wfgWorld.learn(1459, { name = "Arcane Intellect" })');
  addon.world.addAura("player", INTELLECT);
  addon.update(0.05);
  setCombat(addon, true);
  addon.world.removeAura("player", "Arcane Intellect");
  addon.update(0.05);
  expect(icons(addon), "in a fight a buff that drops is not told").toEqual([]);
  setCombat(addon, false);
  addon.update(0.05);
  expect(icons(addon).length, "after the fight it is").toBe(1);
});

it("watch list: speech says the line with the game's first voice instead of the sound; nothing reads while aura values are hidden", () => {
  const addon = mage("", "VanguardDB.profiles = { Default = { WatchList = { speak = true } } }");
  expect(addon.eval("return __spoken[1]"), "said with the first voice, the default rate and volume").toEqual([7, "Arcane Intellect is missing", 0, 100, false]);
  expect(addon.eval("for _, s in ipairs(__wfgStub.world.sounds) do if s == 'TELL_MESSAGE' then return true end end return false"), "instead of the sound").toBe(false);
  addon.eval("C_Secrets = C_Secrets or {} C_Secrets.ShouldAurasBeSecret = function() return true end");
  addon.world.addAura("player", INTELLECT);
  addon.update(0.05);
  expect(icons(addon).length, "hidden values: the icon stays as it was").toBe(1);
  addon.eval("C_VoiceChat = nil C_Secrets.ShouldAurasBeSecret = function() return false end");
  expect(addon.eval('return ns.GetModule("WatchList").Speak("x")'), "no speech on this client").toBe(false);
});

it("watch list: a buff you have had can be added from the page, shown while you have it, and taken off again", () => {
  const addon = mage();
  addon.eval('__wfgWorld.learn(12345, { name = "TEST-ONLY Clearcasting" })');
  addon.world.addAura("player", { name: "TEST-ONLY Clearcasting", spellId: 12345, duration: 15, expirationTime: 115, sourceUnit: "player" });
  addon.update(0.05);
  const WL = 'local WL = ns.GetModule("WatchList")';
  expect(addon.eval(`${WL} local out = {} for _, c in ipairs(WL.Choices()) do out[#out + 1] = c[2] end return out`), "what you have had, on the menu").toEqual(["Pick something you have had", "TEST-ONLY Clearcasting (buff)"]);
  addon.eval(`${WL} WL.Add(12345) WL.Add(12345)`);
  expect(addon.eval(`${WL} return #WL.Lines()`), "added once").toBe(3);
  addon.eval(`${WL} WL.SetWhen(3, "have")`);
  expect(icons(addon)[1], "shown in colour while you have it").toEqual(["Interface\\Icons\\TEST-ONLY", false, ""]);
  addon.slash("");
  addon.eval('ns.Options.Show("tools")');
  expect(addon.texts("TEST-ONLY Clearcasting").length, "its row on the Combat tools page").toBeGreaterThan(0);
  addon.eval(`${WL} WL.Remove(3) WL.Restore()`);
  expect(addon.eval(`${WL} local out = {} for _, l in ipairs(WL.Lines()) do out[#out + 1] = WL.Name(l) end return out`), "the class's lines back").toEqual(["Arcane Intellect", "Spell 168"]);
});

it("H80-S1-3 watch list: a 'while you have it' line is not looked at on your aura changes in a fight while aura values are hidden", () => {
  const addon = loggedIn("", { savedVariables: WATCH_ON });
  addon.world.setUnit("player", { class: "WARRIOR", className: "Warrior" });
  addon.eval(`__wfgWorld.learn(12345, { name = "TEST-ONLY Enrage" })
    VanguardCharDB.watchList = { lines = { { ids = { 12345 }, when = "have" } }, seeded = true }`);
  addon.update(0.05);
  addon.eval("local WL = ns.GetModule('WatchList') __looks = 0 local refresh = WL.Refresh WL.Refresh = function() __looks = __looks + 1 return refresh() end");
  setCombat(addon, true);
  // n frames, each with a change of your auras.
  const auraChanges = (n) => { for (let i = 0; i < n; i++) { addon.fire("UNIT_AURA", "player", { isFullUpdate: false }); addon.update(1 / 60); } };
  auraChanges(3);
  expect(addon.eval("return __looks"), "values shown: each change is looked at").toBeGreaterThan(0);
  addon.eval("__looks = 0 C_Secrets = C_Secrets or {} C_Secrets.ShouldAurasBeSecret = function() return true end");
  auraChanges(60);
  expect(addon.eval("return __looks"), "values hidden: nothing a look can change").toBe(0);
});

it("watch list: a rogue's poison line waits for Poisons, then names the weapon without its oil, stone or poison", () => {
  const addon = loggedIn(`${CLICK_LUA}`, { savedVariables: WATCH_ON });
  addon.world.setUnit("player", { class: "ROGUE", className: "Rogue" });
  addon.eval("VanguardCharDB.watchList = nil");
  const WL = 'local WL = ns.GetModule("WatchList")';
  expect(addon.eval(`${WL} return { WL.Name(WL.Lines()[1]), WL.Yours(WL.Lines()[1]) }`), "a weapon line, not yet yours").toEqual(["Oil, stone or poison on your weapon", false]);
  addon.eval('__wfgWorld.learn(2842, { name = "Poisons" })');
  addon.eval('__wfgWorld.items[25] = { name = "TEST-ONLY Sword", classID = 2, icon = "TEST-ONLY-sword" } __wfgWorld.worn[16] = "|Hitem:25|h[TEST-ONLY Sword]|h" __wfgWorld.inventory[16] = { itemID = 25 }');
  addon.eval(`${WL} WL.Refresh()`);
  expect(icons(addon), "the sword, greyed").toEqual([["TEST-ONLY-sword", true, "!"]]);
});

// Where the Watch list's row stands on a canvas w x h: its mover's point, relative point, x and y.
function watchSpot(addon, w, h) {
  addon.eval(`__wfgStub.setScreen(${w}, ${h})`);
  addon.fire("UI_SCALE_CHANGED"); addon.fire("DISPLAY_SIZE_CHANGED"); addon.advance(1);
  return addon.eval('return { ns.MoverPoint("watchlist") }');
}

it("watch list: off until you switch it on, then just under the action bars (and The keep's wall) where they have risen clear of the XP bar, over your character where they have not", () => {
  const addon = loggedIn(`${CLICK_LUA}`);
  expect(addon.eval('return { ns.ModuleEnabled("WatchList"), ns.Settings("modules").WatchList == nil }'), "never set: off").toEqual([false, true]);
  expect(addon.eval("return Vanguard_WatchList == nil or not Vanguard_WatchList:IsShown()"), "no row").toBe(true);
  addon.eval('ns.SetModuleEnabled("WatchList", true)');
  expect(addon.eval('return { ns.ModuleEnabled("WatchList"), Vanguard_WatchList:IsShown() }'), "switched on").toEqual([true, true]);
  expect(watchSpot(addon, 2560, 1440), "1440 tall: 36 under the bars' base, lifted 152 with them").toEqual(["BOTTOM", "BOTTOM", 0, 116]);
  expect(watchSpot(addon, 1600, 960), "960 tall: lifted 64, room enough").toEqual(["BOTTOM", "BOTTOM", 0, 28]);
  expect(watchSpot(addon, 1920, 1080), "1080 tall: lifted only 32, over the tracked buffs risen with the block").toEqual(["BOTTOM", "BOTTOM", 0, 412]);
  expect(watchSpot(addon, 1365, 768), "768 tall: no room under the bars, over the tracked buffs").toEqual(["BOTTOM", "BOTTOM", 0, 308]);
  expect(watchSpot(addon, 1280, 1024), "1024 tall: the bars rose too little, over the tracked buffs risen with the block").toEqual(["BOTTOM", "BOTTOM", 0, 393]);
});

lifecycleCases("WatchList", (saved = "") => loggedIn("", { savedVariables: WATCH_ON + saved }));

// Smart buttons ------------------------------------------------------------------------------------

// TEST-ONLY bags: two waters (one conjured), a food too high for a level 10, a potion of each kind and a bandage.
const PANTRY = `
  local w = __wfgWorld
  w.spells[430] = { name = "Drink" } w.spells[433] = { name = "Food" } w.spells[441] = { name = "Healing Potion" } w.spells[437] = { name = "Restore Mana" }
  w.spells[746] = { name = "First Aid" }
  w.items[159].spell, w.items[159].reqLevel = 430, 5
  w.items[5350] = { name = "Conjured Water", classID = 0, subClassID = 5, spell = 430, reqLevel = 5, sellPrice = 0, icon = "TEST-ONLY-conjured" }
  w.items[8952] = { name = "Roasted Quail", classID = 0, subClassID = 5, spell = 433, reqLevel = 45, sellPrice = 200 }
  w.items[4536] = { name = "Shiny Red Apple", classID = 0, subClassID = 5, spell = 433, reqLevel = 1, sellPrice = 1, icon = "TEST-ONLY-apple" }
  w.items[929] = { name = "Healing Potion", classID = 0, subClassID = 0, spell = 441, reqLevel = 12, sellPrice = 50 }
  w.items[3385] = { name = "Lesser Mana Potion", classID = 0, subClassID = 1, spell = 437, reqLevel = 14, sellPrice = 30 }
  w.items[1251] = { name = "Linen Bandage", classID = 0, subClassID = 7, spell = 746, sellPrice = 10 }
  w.bags[0] = { { itemID = 159, count = 5 }, { itemID = 5350, count = 20 }, { itemID = 8952, count = 2 }, { itemID = 4536, count = 3 },
    { itemID = 929, count = 1 }, { itemID = 3385, count = 2 }, { itemID = 1251, count = 4 } }
`;

// What each smart button holds: its secure type and item or spell, in order.
const ARMED = `
  local out = {}
  for _, b in ipairs(ns.GetModule("SmartButtons").buttons) do out[#out + 1] = { b:GetAttribute("type") or "none", b:GetAttribute("item") or b:GetAttribute("spell") or "" } end
  return out
`;

it("smart buttons: each button holds the best you can use, the conjured water first, a potion filed as plain consumable (vanilla's data), and Go fast your usable mount", () => {
  const addon = loggedIn(`${PANTRY} C_MountJournal = { GetMountIDs = function() return { 3, 1, 2 } end,
    GetMountInfoByID = function(id) if id == 3 then return "TEST-ONLY Raptor", 999, 3, false, false, 0, true, false, nil, false, true end if id == 1 then return "Horse", 458, 1, false, true, 0, false, false, nil, false, true end return "Tiger", 10790, 2, false, true, 0, true, false, nil, false, true end }`);
  addon.world.setUnit("player", { level: 20 });
  addon.fire("BAG_UPDATE_DELAYED");
  expect(addon.eval(ARMED), "the apple (the quail asks level 45), the conjured water, each potion, the bandage, the favourite mount").toEqual([
    ["item", "item:4536"], ["item", "item:5350"], ["item", "item:929"], ["item", "item:3385"], ["item", "item:1251"], ["spell", 10790]]);
  expect(addon.eval("return { Vanguard_SmartEat.count:GetText(), Vanguard_SmartEat.icon:IsDesaturated() }"), "the count, in colour").toEqual(["3", false]);
  addon.eval("C_MountJournal.GetMountIDs = function() return { 1 } end");
  addon.fire("BAG_UPDATE_DELAYED");
  expect(addon.eval(ARMED)[5], "no favourite: the first mount you have").toEqual(["spell", 458]);
});

it("smart buttons: Go fast takes up your mount when the journal says it became usable, with nothing else changed", () => {
  const addon = loggedIn(`${PANTRY} __usable = false C_MountJournal = { GetMountIDs = function() return { 1 } end,
    GetMountInfoByID = function() return "Horse", 458, 1, false, __usable, 0, false, false, nil, false, true end }`);
  addon.update(0.05);
  expect(addon.eval(ARMED)[5], "refused at login: nothing").toEqual(["none", ""]);
  addon.eval("__usable = true");
  addon.fire("MOUNT_JOURNAL_USABILITY_CHANGED");
  expect(addon.eval(ARMED)[5], "usable again: the mount").toEqual(["spell", 458]);
});

it("smart buttons: nothing for a kind leaves its button empty and greyed; a fight waits; Go fast falls back to a class spell; the row hides and the keys stay", () => {
  const addon = loggedIn(`${CLICK_LUA}`);
  addon.update(0.05);
  expect(addon.eval(ARMED)[0], "no food: empty").toEqual(["none", ""]);
  expect(addon.eval("return Vanguard_SmartEat.icon:IsDesaturated()")).toBe(true);
  expect(addon.eval("return { _G['BINDING_NAME_CLICK Vanguard_SmartFast:LeftButton'], Vanguard_SmartButtons:IsShown() }")).toEqual(["Smart button: Go fast", true]);
  setCombat(addon, true);
  addon.eval(PANTRY);
  addon.eval('__wfgWorld.learn(783, { name = "Travel Form" })');
  addon.fire("BAG_UPDATE_DELAYED");
  expect(addon.eval(ARMED)[0], "in a fight: unchanged").toEqual(["none", ""]);
  setCombat(addon, false);
  expect(addon.eval(ARMED)[5], "after it: Travel Form").toEqual(["spell", 783]);
  addon.eval('ns.GetModule("SmartButtons").settings.show = false ns.GetModule("SmartButtons").ShowRow()');
  expect(addon.eval("return { Vanguard_SmartButtons:IsShown(), Vanguard_SmartEat:GetAttribute('type') }"), "hidden, still armed").toEqual([false, "item"]);
});

it("smart buttons: the tooltip names what a button holds, or that you have none", () => {
  const addon = loggedIn(PANTRY);
  addon.update(0.05);
  addon.eval("Vanguard_SmartEat:GetScript('OnEnter')(Vanguard_SmartEat) Vanguard_SmartFast:GetScript('OnEnter')(Vanguard_SmartFast)");
  expect(JSON.stringify(addon.eval("return GameTooltip.__lines")), "Go fast holds nothing").toContain("Go fast: nothing in your bags for it");
  addon.eval('ns.GetModule("SmartButtons").holds.fast = { spell = 133 } Vanguard_SmartFast:GetScript("OnEnter")(Vanguard_SmartFast) Vanguard_SmartFast:GetScript("OnLeave")(Vanguard_SmartFast)');
  expect(addon.eval("return GameTooltip:IsShown()")).toBe(false);
});

it("H80-S1-1: smart buttons switched off in a fight stay empty after it, though the bags changed in the fight", () => {
  const addon = loggedIn(PANTRY);
  addon.update(0.05);
  expect(addon.eval(ARMED)[0][0], "filled").toBe("item");
  setCombat(addon, true);
  addon.eval('ns.SetModuleEnabled("SmartButtons", false)');
  addon.fire("BAG_UPDATE_DELAYED");
  setCombat(addon, false);
  expect(addon.eval('return ns.ModuleLive("SmartButtons")'), "the module is off").toBe(false);
  expect(addon.eval(ARMED).map((b) => b[0]), "off: every button empty").toEqual(["none", "none", "none", "none", "none", "none"]);
});

lifecycleCases("SmartButtons", (saved = "") => loggedIn("", { savedVariables: saved }));

// Never full -------------------------------------------------------------------------------------

// TEST-ONLY bags full of: a grey, cloth, a quest item, a stocked item and the hearthstone; and a deletable cursor.
const FULL = `
  local w = __wfgWorld
  ERR_INV_FULL = "Inventory is full."
  w.items[3300] = { name = "Rabbit's Foot", quality = 0, sellPrice = 5, classID = 15 }
  w.items[2770] = { name = "Copper Ore", quality = 1, sellPrice = 5, classID = 7 }
  w.items[745] = { name = "Marshal McBride's Documents", quality = 1, sellPrice = 1, classID = 12 }
  w.items[2589].sellPrice = 13
  w.bagSizes = { [0] = 5, 0, 0, 0, 0 }
  w.bags[0] = { { itemID = 2589, count = 1 }, { itemID = 3300, count = 2 }, { itemID = 2770, count = 3 }, { itemID = 745, count = 1 }, { itemID = 6948, count = 1 } }
  __deleted = {}
  DeleteCursorItem = function() local c = w.cursor w.bags[c.bag][c.slot] = nil __deleted[#__deleted + 1] = c.id w.cursor = nil end
  __looted = {}
  GetNumLootItems = function() return 3 end
  GetLootSlotInfo = function(slot) return "TEST-ONLY icon", "x", slot == 2 and 3 or 1, nil, 1, false, false, nil, false, slot == 3 end
  GetLootSlotLink = function(slot) if slot == 1 then return "|Hitem:3300|h[Rabbit's Foot]|h" end if slot == 2 then return "|Hitem:2770|h[Copper Ore]|h" end end
  LootSlot = function(slot) __looted[#__looted + 1] = slot end
`;

const CARD = "return { Vanguard_NeverFull and Vanguard_NeverFull:IsShown() or false, Vanguard_NeverFull and Vanguard_NeverFull.line:GetText() }";

it("never full: the bags-full line offers the cheapest stack, and Drop it deletes a grey at once and takes the loot waiting", () => {
  const addon = loggedIn(`${CLICK_LUA} ${FULL}`);
  addon.fire("UI_ERROR_MESSAGE", 1, "Inventory is full.");
  expect(addon.eval(CARD), "the grey: 2 × 5c is the cheapest; the quest item and the hearthstone never count").toEqual([true, "Cheapest you carry: 2 × |cffffffff|Hitem:3300|h[Rabbit's Foot]|h|r, worth 10c."]);
  addon.fire("LOOT_OPENED");
  addon.eval('__click("Drop it")');
  expect(addon.eval("return __deleted"), "gone at once").toEqual([3300]);
  addon.fire("BAG_UPDATE_DELAYED");
  expect(addon.eval("return __looted"), "the loot taken").toEqual([1, 2, 3]);
  expect(chatHas(addon, /Dropped/), "said").toBe(true);
});

it("never full: anything better than grey asks first; a stacked item on your lists stays; Not now puts the card away", () => {
  const addon = loggedIn(`${CLICK_LUA} ${FULL}`);
  addon.eval("__wfgWorld.bags[0][2] = nil VanguardCharDB.stockList = { [2770] = 5 }");
  addon.fire("UI_ERROR_MESSAGE", 1, "Inventory is full.");
  expect(addon.eval(CARD)[1], "the cloth, the ore being stocked").toContain("Linen Cloth");
  addon.eval('__click("Not now")');
  expect(addon.eval(CARD)[0]).toBe(false);
  addon.fire("UI_ERROR_MESSAGE", 1, "Inventory is full.");
  addon.eval('__click("Drop it")');
  expect(addon.eval("return #__deleted"), "asked first").toBe(0);
  addon.eval('__click("Drop it")');
  expect(addon.eval("return __deleted"), "Yes on the question").toEqual([2589]);
});

it("never full: with the bags full, faster auto-loot takes coin and the most valuable slot first; with room, the last first", () => {
  const addon = loggedIn(FULL, { savedVariables: "VanguardDB.profiles = { Default = { AutoAccept = { loot = true } } }" });
  addon.fire("LOOT_READY", true);
  expect(addon.eval("return __looted"), "coin, the ore (3 × 5c), the foot").toEqual([3, 2, 1]);
  addon.eval("__looted = {} __wfgWorld.bagSizes[0] = 10");
  addon.eval('__wfgWorld.bagSizes[0] = 5 ns.GetModule("NeverFull").settings.bestFirst = false');
  addon.fire("LOOT_READY", true);
  expect(addon.eval("return __looted"), "switched off: the last first").toEqual([3, 2, 1]);
  addon.eval('__looted = {} ns.GetModule("NeverFull").settings.bestFirst = true local info = GetLootSlotInfo GetLootSlotInfo = function(slot) local a, b, c, d, e, f, _, h, i, j = info(slot) return a, b, c, d, e, f, slot == 1, h, i, j end');
  addon.fire("LOOT_READY", true);
  expect(addon.eval("return __looted"), "a quest item right after coin").toEqual([3, 1, 2]);
});

it("never full: a stack that moved before Yes stays, and chat says so", () => {
  const addon = loggedIn(`${CLICK_LUA} ${FULL}`);
  addon.eval("__wfgWorld.bags[0][2] = nil");
  addon.fire("UI_ERROR_MESSAGE", 1, "Inventory is full.");
  addon.eval('__click("Drop it")');
  addon.eval("__wfgWorld.bags[0][1] = nil");
  addon.eval('__click("Drop it")');
  expect([addon.eval("return #__deleted"), chatHas(addon, /Nothing dropped: that stack moved\./)]).toEqual([0, true]);
});

lifecycleCases("NeverFull", (saved = "") => loggedIn("", { savedVariables: saved }));
