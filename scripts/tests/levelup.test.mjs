// levelup: the Level-up card (Modules/LevelUpCard.lua) and the XP bar tooltip's training line, in the TEST-ONLY
// headless client.

import { expect, it } from "vitest";
import { createAddon } from "../lib/lua-harness.mjs";
import { SETUP_DONE, loggedIn, setCombat } from "./helpers.mjs";
import { lifecycleCases } from "./lifecycle-helpers.mjs";

// Trainer memory on.
const SAVED = "VanguardDB.profiles = { Default = { SpellRanks = { trainerMemory = true } } }";

// A TEST-ONLY world for a mage at level 23 with something for every line at 24: two spells at a trainer (one at 24,
// one at 25 for the tooltip), a cloak for 24 in your bags, bracers for 24 in your bank, a belt for 24 in Thane's bags
// and a bound ring in Thane's bank, gear for other levels and gear you can't wear, three talent points with a plan,
// and the fourth bag slot empty.
const WORLD = `
  __wfgWorld.setUnit("player", { level = 23 })
  VanguardDB.trainers = { MAGE = { count = 3, list = {
    ["TEST-ONLY Frost Nova\\1Rank 1"] = { name = "TEST-ONLY Frost Nova", rank = "Rank 1", level = 24, cost = 21000, trainer = "Archmage Test", zone = "Stormwind City", sub = "Old Town", t = 5, prof = false },
    ["TEST-ONLY Blink\\1"] = { name = "TEST-ONLY Blink", level = 20, cost = 5000, trainer = "Earlier Trainer", t = 1, prof = false },
    ["TEST-ONLY Later\\1"] = { name = "TEST-ONLY Later", level = 25, cost = 30000, prof = false } } } }
  local items = __wfgWorld.items
  items[9101] = { name = "TEST-ONLY Scouting Cloak", equipLoc = "INVTYPE_CLOAK", reqLevel = 24 }
  items[9102] = { name = "TEST-ONLY Ironwood Bracers", equipLoc = "INVTYPE_WRIST", reqLevel = 24 }
  items[9103] = { name = "TEST-ONLY Thane Belt", equipLoc = "INVTYPE_WAIST", reqLevel = 24 }
  items[9104] = { name = "TEST-ONLY Bound Ring", equipLoc = "INVTYPE_FINGER", reqLevel = 24, bind = 1 }
  items[9105] = { name = "TEST-ONLY Old Gloves", equipLoc = "INVTYPE_HAND", reqLevel = 20 }
  items[9106] = { name = "TEST-ONLY Plate Helm", equipLoc = "INVTYPE_HEAD", reqLevel = 24, unusable = true }
  items[9107] = { name = "TEST-ONLY Later Boots", equipLoc = "INVTYPE_FEET", reqLevel = 26 }
  items[9108] = { name = "TEST-ONLY Recipe", reqLevel = 24 }
  __wfgWorld.bags[0][1] = { itemID = 9101, count = 1 }
  __wfgWorld.bags[0][2] = { itemID = 9105, count = 1 }
  __wfgWorld.bags[0][3] = { itemID = 9106, count = 1 }
  __wfgWorld.bags[0][4] = { itemID = 9108, count = 1 }
  __wfgWorld.bagSizes[4] = 0
  local IV = ns.GetModule("Inventory")
  IV.Scan()
  IV.Mine().bank = { [9102] = 1, [9107] = 1, [9101] = 2 }
  IV.Characters()["TEST-ONLY Thane"] = { class = "WARRIOR", bags = { [9103] = 1, [9101] = 1 }, bank = { [9104] = 1 } }
`;

// TEST-ONLY trait API (the talents test's, cut down): one tree with two talents, three points unspent.
const TRAITS = `
  __nodes = { [101] = { g = 10, x = 0, y = 0, max = 3, rank = 1 }, [102] = { g = 10, x = 600, y = 0, max = 2, rank = 0 } }
  __points = 3
  __names = { [1010] = "TEST-ONLY Improved Rend", [1020] = "TEST-ONLY Cleave" }
  C_SpecializationInfo.GetActiveSpecGroup = function() return 1 end
  C_SpecializationInfo.GetCombatConfigIDForSpecGroup = function(group) return 500 + group end
  C_Spell.GetSpellName = function(id) return __names[id] end
  C_Traits = {
    GetConfigInfo = function(id) return id == 501 and { treeIDs = { 1 } } or nil end,
    GetTreeHash = function() return { 1 } end,
    GetGroupDisplayInfoByTreeID = function() return { { groupID = 10, displayName = "Arms", orderIndex = 1 } } end,
    GetTreeCurrencyInfo = function() return { { quantity = __points } } end,
    GetTreeNodes = function() return { 101, 102 } end,
    GetNodeInfo = function(_, id)
      local n = __nodes[id]
      return { posX = n.x, posY = n.y, ranksPurchased = n.rank, maxRanks = n.max, groupIDs = { n.g }, visibleEdges = {},
        conditionIDs = {}, entryIDs = { id * 10 }, isVisible = true }
    end,
    GetEntryInfo = function(_, entryID) return { definitionID = entryID } end,
    GetDefinitionInfo = function(defID) return { spellID = defID } end,
  }
`;

// A plan wanting Improved Rend to rank 3.
const PLAN = "VanguardCharDB.talentPlans = { { ranks = { [101] = 3 }, hash = '1' } }";

// A post on the group board for a dungeon, `ago` seconds old (straight onto the board: no fit alert, no notice).
const post = (name, ago = 0) => `table.insert(ns.GetModule("GroupBoard").entries, { kind = "LFM", roles = {}, text = "x",
  sender = "TEST-ONLY ${name}${ago}", time = GetTime() - ${ago}, dungeon = { name = "${name}", min = 24, max = 32 } })`;

// A logged-in mage with the world above and trainer memory on (extra: more Lua before login).
function levelling(extra = "", saved = SAVED) {
  const addon = loggedIn(TRAITS + extra, { savedVariables: saved });
  addon.eval(WORLD);
  addon.advance(0.5);
  addon.eval("Vanguard_TownRun:Hide()");
  return addon;
}

// Gains a level and waits for the card's moment.
function levelUp(addon, level = 24) {
  addon.eval(`__wfgWorld.levelUp(${level})`);
  addon.advance(2.1);
}

// The card: whether it shows, its title, its shown lines, and the labels of its shown buttons.
const card = (addon) => addon.eval(`local c, out, buttons = Vanguard_LevelUpCard, {}, {}
  for i, fs in ipairs(c.lines) do if fs:IsShown() then out[#out + 1] = fs:GetText() end end
  for _, b in ipairs(c.buttons) do if b:IsShown() then buttons[#buttons + 1] = b.text:GetText() end end
  return { shown = c:IsShown(), title = c.title:GetText(), lines = out, buttons = buttons }`);

it("a level-up out of a fight shows the card a moment later: trainer, gear, talents, dungeons and the empty bag slot", () => {
  const addon = levelling(PLAN);
  addon.eval(post("Blackfathom Deeps") + "\n" + post("The Stockade") + "\n" + post("Blackfathom Deeps", 900));
  addon.eval("__wfgWorld.levelUp(24)");
  expect(card(addon).shown, "not at once: the point lands first").toBe(false);
  addon.advance(2.1);
  expect(card(addon), "every line, each with what it says under it").toEqual({ shown: true, title: "Level 24", lines: [
    "2 spells at your trainer · 2g 60s 0c", "You have 12g 34s 56c. Your trainer: Archmage Test, Stormwind City, Old Town",
    "You can wear these now", "TEST-ONLY Scouting Cloak (your bags), TEST-ONLY Ironwood Bracers (your bank) and 1 more",
    "3 talent points unspent", "Your talent plan: TEST-ONLY Improved Rend 2 of 3",
    "In range now: Blackfathom Deeps, The Stockade", "2 posts on the group board",
    "An empty bag slot",
  ], buttons: ["Talents", "Board"] });
  addon.advance(31);
  expect(card(addon).shown, "it goes by itself").toBe(false);
});

it("the gear line counts only gear for this level you can wear, once each, and not another character's bound items", () => {
  const addon = levelling();
  const held = addon.eval(`local out = ns.GetModule("LevelUpCard").Lines(23, 24)[2] return out.detail`);
  expect(held, "names capped at two").toBe("TEST-ONLY Scouting Cloak (your bags), TEST-ONLY Ironwood Bracers (your bank) and 1 more");
  addon.eval("ns.GetModule('TownRun').NAMES = 5");
  expect(addon.eval(`return ns.GetModule("LevelUpCard").Lines(23, 24)[2].detail`), "the third is Thane's belt; no ring, helm, gloves, boots or recipe")
    .toBe("TEST-ONLY Scouting Cloak (your bags), TEST-ONLY Ironwood Bracers (your bank), TEST-ONLY Thane Belt (TEST-ONLY Thane's bags)");
  addon.eval("IV = ns.GetModule('Inventory') IV.Characters()['TEST-ONLY Thane'].bank = { [9102] = 1 } IV.Mine().bank = {}");
  expect(addon.eval(`return ns.GetModule("LevelUpCard").Lines(23, 24)[2].detail`), "in another's bank").toContain("TEST-ONLY Ironwood Bracers (TEST-ONLY Thane's bank)");
  addon.eval("__name = UnitName UnitName = function(unit) if unit == 'player' then return __wfgWorld.secret('x') end return __name(unit) end");
  const lines = addon.eval(`local out = {} for i, l in ipairs(ns.GetModule("LevelUpCard").Lines(23, 24)) do out[i] = l.text end return out`);
  expect(lines.includes("You can wear these now"), "your name hidden: your bags can't be told from another's, so no gear line").toBe(false);
});

it("a level-up in a fight: the card waits for the fight to end, and two levels in one fight make one card", () => {
  const addon = levelling(PLAN);
  addon.eval("__seen = {} local witness = ns.Witness ns.Witness = function(id, ok, why) __seen[id] = ok witness(id, ok, why) end");
  setCombat(addon, true);
  levelUp(addon, 24);
  expect(card(addon).shown, "not in the fight").toBe(false);
  addon.eval("__wfgWorld.items[9107].reqLevel = 25");
  levelUp(addon, 25);
  setCombat(addon, false);
  expect(card(addon).shown, "not at the fight's end: the talent point and the planner's spend land first").toBe(false);
  addon.advance(2.1);
  const shown = card(addon);
  expect([shown.shown, shown.title], "after it, for the last level").toEqual([true, "Level 25"]);
  expect(shown.lines[3], "both levels' gear: the boots for 25 too").toBe("TEST-ONLY Scouting Cloak (your bags), TEST-ONLY Ironwood Bracers (your bank) and 2 more");
  expect(addon.eval("return __seen['33.1213']"), "the witness").toBe(true);
});

it("H79-c-3 a level gained in a fight that ends at once: the card waits LU.WAIT, titled with the level the game named", () => {
  const addon = levelling(PLAN);
  addon.eval(`__posts = {} local LU = ns.GetModule("LevelUpCard") local post = LU.Post
    LU.Post = function(from, to, asked) __posts[#__posts + 1] = { from, to, GetTime() } return post(from, to, asked) end`);
  setCombat(addon, true);
  // PLAYER_LEVEL_UP comes before the new level is applied, and the fight ends before UnitLevel catches up.
  addon.fire("PLAYER_LEVEL_UP", 24);
  addon.advance(0.5);
  setCombat(addon, false);
  const ended = addon.eval("return GetTime()");
  addon.advance(2.1);
  const posts = addon.eval("return __posts");
  expect(posts.map((p) => [p[0], p[1]]), "one card, 23 to 24").toEqual([[23, 24]]);
  expect(posts[0][2] - ended, "LU.WAIT after the fight").toBeGreaterThanOrEqual(2);
  expect(card(addon).title, "titled with the new level").toBe("Level 24");
});

it("with nothing to say there is no card, and nothing on the notice list", () => {
  const addon = loggedIn("", { savedVariables: SAVED });
  addon.eval("__wfgWorld.setUnit('player', { level = 35 })");
  levelUp(addon, 36);
  expect(card(addon).shown, "no card").toBe(false);
  expect(addon.eval("local n = 0 for _, e in ipairs(ns.Notices.Session().list) do if e.title == 'Level 36' then n = n + 1 end end return n"), "not listed").toBe(0);
  expect(addon.eval("return ns.GetModule('LevelUpCard').from"), "the level is done with").toBe(null);
});

it("each line waits on its source: trainer memory, Inventory, the talent tree and planner, the board", () => {
  const addon = levelling(PLAN, "VanguardDB.profiles = { Default = { modules = { Inventory = false, TalentPlanner = false, GroupBoard = false } } }");
  addon.eval("__wfgWorld.bagSizes[4] = 16");
  levelUp(addon, 24);
  expect(card(addon), "no trainer line (memory off), no gear, points without the plan, dungeons with no posts or button").toEqual({
    shown: true, title: "Level 24", lines: ["3 talent points unspent", "In range now: Blackfathom Deeps, The Stockade"], buttons: ["Talents"],
  });
  addon.eval("__points = 0 C_Traits = nil");
  expect(addon.eval("local out = {} for i, l in ipairs(ns.GetModule('LevelUpCard').Lines(30, 31)) do out[i] = l.text end return out"), "nothing at 31").toEqual({});
});

it("the trainer line names what it knows: no gold when the client won't say, no trainer when none was kept", () => {
  const addon = levelling();
  addon.eval("GetMoney = nil VanguardDB.trainers.MAGE.list['TEST-ONLY Frost Nova\\1Rank 1'].trainer = nil VanguardDB.trainers.MAGE.list['TEST-ONLY Blink\\1'] = nil");
  expect(addon.eval("local l = ns.GetModule('LevelUpCard').Lines(23, 24)[1] return { l.text, l.detail or 'none' }")).toEqual(["1 spell at your trainer · 2g 10s 0c", "none"]);
});

it("the talent line has no plan pick when the plan has none left to buy", () => {
  const addon = levelling("VanguardCharDB.talentPlans = { { ranks = {}, hash = '1' } }");
  expect(addon.eval("local l = ns.GetModule('LevelUpCard').Lines(23, 24)[3] return { l.text, l.detail or 'none' }")).toEqual(["3 talent points unspent", "none"]);
  addon.eval("__points = 1");
  expect(addon.eval("return ns.GetModule('LevelUpCard').Lines(23, 24)[3].text")).toBe("1 talent point unspent");
});

it("the card's buttons open what their lines point at, and the notice list shows the last card again", () => {
  const addon = levelling(PLAN);
  levelUp(addon, 24);
  addon.eval("local b = Vanguard_LevelUpCard.buttons[5] b:GetScript('OnClick')(b, 'LeftButton')");
  expect(addon.eval("return ns.Options.current"), "Talents opens the Talents page").toBe("talents");
  addon.eval("local b = Vanguard_LevelUpCard.buttons[7] b:GetScript('OnClick')(b, 'LeftButton')");
  expect(addon.eval("local GB = ns.GetModule('GroupBoard') return GB.frame ~= nil and GB.frame:IsShown()"), "Board opens the group board").toBe(true);
  addon.eval("Vanguard_LevelUpCard:Hide()");
  addon.eval("ns.Links.Open('levelup:')");
  expect(card(addon).shown, "Show on the list: the card again").toBe(true);
  addon.eval("Vanguard_LevelUpCard:Hide() ns.GetModule('LevelUpCard').last = nil ns.Links.Open('levelup:')");
  expect(card(addon).shown, "no card yet: nothing").toBe(false);
});

it("with notices on Quiet each level's card starts at the level before it, and the list's Show shows the last one (H83-S1-5)", () => {
  const addon = levelling(PLAN);
  addon.eval('ns.Settings("Notices").loud = "quiet"');
  levelUp(addon, 24);
  expect(addon.eval("return { Vanguard_LevelUpCard:IsShown(), ns.GetModule('LevelUpCard').from == nil }"), "on the list only, its levels done with").toEqual([false, true]);
  addon.eval('__wfgWorld.setUnit("player", { level = 24 })');
  levelUp(addon, 25);
  expect(addon.eval("return ns.GetModule('LevelUpCard').last"), "the next card covers only level 25").toEqual([24, 25]);
  addon.eval("ns.Links.Open('levelup:')");
  expect([card(addon).shown, card(addon).title], "Show shows it").toEqual([true, "Level 25"]);
});

it("the module off: no card at a level-up, and a card that waited in a fight stays away", () => {
  const addon = levelling(PLAN);
  setCombat(addon, true);
  levelUp(addon, 24);
  addon.eval("ns.GetModule('LevelUpCard').scope.Running = function() return false end");
  setCombat(addon, false);
  expect(card(addon).shown, "stopped while it waited").toBe(false);
  const off = levelling(PLAN);
  off.eval("ns.SetModuleEnabled('LevelUpCard', false)");
  levelUp(off, 24);
  expect(card(off).shown, "off: none").toBe(false);
});

it("without a timer the card comes at once; a hidden level says nothing", () => {
  const addon = levelling(PLAN);
  addon.eval("__t = C_Timer C_Timer = nil");
  addon.eval("__wfgWorld.levelUp(24)");
  addon.eval("C_Timer = __t");
  expect(card(addon).shown, "at once").toBe(true);
  addon.eval("Vanguard_LevelUpCard:Hide()");
  addon.fire("PLAYER_LEVEL_UP", addon.world.secret(25));
  addon.advance(2.1);
  expect([card(addon).shown, addon.eval("return #ns.errors")], "nothing, no error").toEqual([false, 0]);
});

// The XP bar tooltip's lines, hovered.
const xpTip = (addon) => addon.eval(`ns.GetModule("DataBars").ShowXPTooltip(Vanguard_xpbar)
  local out = {} for i, l in ipairs(GameTooltip.__lines) do out[i] = l.text .. (l.right and (" | " .. l.right) or "") end GameTooltip:Hide() return out`);

it("before the level, the XP bar's tooltip says what training at the next level costs, only when trainer memory knows it", () => {
  const addon = levelling();
  expect(xpTip(addon).at(-1), "the spells first taught at 24").toBe("Training at level 24 | 2g 10s 0c");
  addon.eval("__wfgWorld.setUnit('player', { level = 30 })");
  expect(xpTip(addon).some((l) => l.startsWith("Training")), "nothing known for 31").toBe(false);
  addon.eval("__wfgWorld.setUnit('player', { level = 23 }) ns.SetModuleEnabled('LevelUpCard', false)");
  expect(xpTip(addon).some((l) => l.startsWith("Training")), "the module off").toBe(false);
});

it("the card's text fits with every string a third longer", () => {
  const addon = createAddon({ savedVariables: SETUP_DONE + SAVED, textFit: true });
  addon.eval(TRAITS + PLAN);
  addon.login();
  addon.eval(WORLD + "\n" + post("Blackfathom Deeps"));
  addon.advance(0.5);
  addon.eval("Vanguard_TownRun:Hide()");
  levelUp(addon, 24);
  expect(addon.eval("return Vanguard_LevelUpCard:IsVisible()"), "the card shows").toBe(true);
  expect(addon.textFit("Vanguard_LevelUpCard"), "nothing cut, spilling or over a button").toEqual([]);
});

it("the card's buttons line up with its close button and their lines' first rows", () => {
  const addon = createAddon({ savedVariables: SETUP_DONE + SAVED, fontMetrics: true });
  addon.eval(TRAITS + PLAN);
  addon.login();
  addon.eval(WORLD);
  addon.advance(0.5);
  addon.eval("Vanguard_TownRun:Hide()");
  levelUp(addon, 24);
  expect(addon.align("Vanguard_LevelUpCard").filter((m) => m.rule !== "uneven gap"), "no near misses").toEqual([]);
  expect(addon.eval(`local c = Vanguard_LevelUpCard local b, fs = c.buttons[5], c.lines[5]
    return { b:GetRight() == c.close:GetRight(), b:GetTop() == fs:GetTop() }`), "the close button's right edge, the line's top").toEqual([true, true]);
});

lifecycleCases("LevelUpCard", (saved = "") => {
  const addon = createAddon({ savedVariables: SETUP_DONE + saved });
  addon.login();
  addon.advance(1);
  return addon;
});
