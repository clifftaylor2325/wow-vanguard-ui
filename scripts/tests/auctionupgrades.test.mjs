// auctionupgrades: the Auction helper's Upgrades list (Modules/AuctionUpgrades.lua): the armor and
// weapons a scan or an item search saw that beat what you wear, by Gear upgrades' weights
// (Modules/Upgrades.lua), at the TEST-ONLY auction house of the headless client.

import { expect, it } from "vitest";
import { CLICK_LUA, chatHas, isTok, loggedIn } from "./helpers.mjs";

// TEST-ONLY: a wall clock, and gear for a warrior (strength weights: STR 1, STA 0.2, DPS 2.5):
// bracers 101 (STR 10, worn), 102 and 111 (STR 12), 103 (STR 5) and 108 (STR 20, but not usable);
// helms 104 (STA 5), 105, 109 and 110 (STA 10) for the empty head; a two-hander 107 (10 DPS) for
// the empty hands; a potion 106. __link(id) is an item's link as the client builds them.
const GEAR_ENV = `
  __now = 1790000000
  time = function() return __now end
  local items = __wfgWorld.items
  local function gear(id, name, loc, stats, class)
    items[id] = { name = "TEST-ONLY " .. name, icon = "TEST-ONLY-" .. id, classID = class or 4, equipLoc = loc, stats = stats }
  end
  gear(101, "Worn Bracers", "INVTYPE_WRIST", { ITEM_MOD_STRENGTH_SHORT = 10 })
  gear(102, "Better Bracers", "INVTYPE_WRIST", { ITEM_MOD_STRENGTH_SHORT = 12 })
  gear(103, "Worse Bracers", "INVTYPE_WRIST", { ITEM_MOD_STRENGTH_SHORT = 5 })
  gear(104, "Plain Helm", "INVTYPE_HEAD", { ITEM_MOD_STAMINA_SHORT = 5 })
  gear(105, "Sturdy Helm", "INVTYPE_HEAD", { ITEM_MOD_STAMINA_SHORT = 10 })
  gear(107, "Greatsword", "INVTYPE_2HWEAPON", { ITEM_MOD_DAMAGE_PER_SECOND_SHORT = 10 }, 2)
  gear(108, "Forbidden Bracers", "INVTYPE_WRIST", { ITEM_MOD_STRENGTH_SHORT = 20 })
  gear(109, "Cheap Helm", "INVTYPE_HEAD", { ITEM_MOD_STAMINA_SHORT = 10 })
  gear(110, "Cheap Helm Too", "INVTYPE_HEAD", { ITEM_MOD_STAMINA_SHORT = 10 })
  gear(111, "Better Bracers Too", "INVTYPE_WRIST", { ITEM_MOD_STRENGTH_SHORT = 12 })
  items[108].unusable = true
  items[106] = { name = "TEST-ONLY Potion", classID = 0, subClassID = 1 }
  function __link(id) return (select(2, C_Item.GetItemInfo(id))) end
  __wfgWorld.worn[9] = __link(101)
`;

const HELPER = "ns.GetModule('AuctionHelper')";
const SCAN_BUTTON = `${HELPER}.scanCard.scan`;
const TABLE = `${HELPER}.shopCard.body.table`;

// A warrior at the TEST-ONLY auction house, on the Lists tab with Upgrades picked.
function warrior(extra = "", opts) {
  const addon = loggedIn(GEAR_ENV + extra, opts);
  addon.world.setUnit("player", { class: "WARRIOR" });
  addon.world.openAuctionHouse();
  addon.update(0);
  addon.click("ns.GetModule('AuctionHelper').tabs[1]");
  addon.eval(`${HELPER}.PickEntry(${HELPER}.UPGRADES)`);
  return addon;
}

// The replicate list (a Lua list of rows), the scan card painted (as its countdown is while it shows), a
// click on Scan, the list arriving, and frames until the walks end.
function scan(addon, rows) {
  addon.eval(`__wfgWorld.ah.replicate = ${rows} ${HELPER}.PaintScan()`);
  addon.click(SCAN_BUTTON);
  addon.fire("REPLICATE_ITEM_LIST_UPDATE");
  for (let i = 0; i < 10; i++) addon.update(0.01);
}

// Upgrade row i: [shown, name, slot, gain, price].
const row = (addon, i) => addon.eval(`local r = ${TABLE}.rows[${i}]
  return { r:IsShown(), r.name:GetText() or false, r.cells.slot:GetText() or false, r.cells.gain:GetText() or false, r.cells.price:GetText() or false }`);

// The Upgrades entry: [in the pane, its count there, the card's heading and count, the status line].
const card = (addon) => addon.eval(`local AH, e = ${HELPER}, nil
  for _, x in ipairs(AH.PaneEntries()) do if x.key == AH.UPGRADES then e = x end end
  return { e ~= nil, e and e.count or false, AH.shopCard.title:GetText(), AH.shopCard.progress:GetText(), ${TABLE}.status:GetText() }`);

// The queries sent, as "fn:what".
const sent = (addon) => addon.eval(`local out = {}
  for i, q in ipairs(__wfgWorld.ah.queries) do local a = q.args[1] or {} out[i] = q.fn .. ":" .. tostring(a.itemID or (a[1] and a[1].itemID) or a.searchString) end
  return out`);

// A scan with the gear and the potion up: the bracers (the better one twice), the helms, the
// sword, the forbidden bracers.
const SCAN = `{ { itemID = 102, count = 1, buyoutPrice = 500 }, { itemID = 103, count = 1, buyoutPrice = 100 },
  { itemID = 104, count = 1, buyoutPrice = 50 }, { itemID = 105, count = 1, buyoutPrice = 80 }, { itemID = 106, count = 5, buyoutPrice = 500 },
  { itemID = 102, count = 1, buyoutPrice = 400 }, { itemID = 107, count = 1, buyoutPrice = 2000 }, { itemID = 108, count = 1, buyoutPrice = 10 },
  { itemID = 109, count = 1, buyoutPrice = 70 }, { itemID = 110, count = 1, buyoutPrice = 70 }, { itemID = 111, count = 1, buyoutPrice = 400 } }`;

it("upgrades: a scan lists the gear that beats what you wear, the biggest gain first, one listing for an empty slot", () => {
  const addon = warrior();
  expect([card(addon), row(addon, 1)[0]], "the entry, none yet").toEqual([[true, 0, "Upgrades", "", "None yet: a scan or an item search finds armor and weapons that beat what you wear."], false]);
  scan(addon, SCAN);
  expect([1, 2, 3, 4, 5].map((i) => row(addon, i)), "the better bracers (+20 %, at the cheaper of their two listings; equals by link), then one listing per empty slot (the best helm, the cheapest of them, the first by link) and the sword; the worse, the forbidden and the potion are no upgrade").toEqual([
    [true, "TEST-ONLY Better Bracers", "Wrist", "+20 %", "4s 0c"], [true, "TEST-ONLY Better Bracers Too", "Wrist", "+20 %", "4s 0c"],
    [true, "TEST-ONLY Cheap Helm", "Head", "empty slot", "70c"], [true, "TEST-ONLY Greatsword", "Two-Hand", "empty slot", "20s 0c"], [false, false, false, false, false]]);
  expect([card(addon), addon.eval("return __wfgWorld.ah.linkReads"), isTok(addon, addon.eval(`return ${TABLE}.rows[1].cells.gain.__textColor`), "good")], "the count; a link read for each gear listing, none for the potion; the gain in good").toEqual([[true, 4, "Upgrades", "4 found", ""], 10, true]);
  addon.hover(`${TABLE}.rows[1]`);
  expect(addon.eval("local t = GameTooltip return { t.__link, t.__lines[1].text, t.__lines[2].text, t:IsShown() }"), "the item's own tooltip, when it was found, and what a click does").toEqual([addon.eval("return __link(102)"), "Found 0 min ago.", "Click to show it in the auction house's list.", true]);
  addon.hover(null);
  addon.click(`${TABLE}.rows[1]`);
  expect([sent(addon).at(-1), addon.eval("return #__wfgWorld.ah.restricted"), addon.eval("return AuctionHouseFrame.selectedTab")], "a click shows it in the game's own list, on its Buy tab; nothing is bought").toEqual(["SearchForItemKeys:102", 0, 1]);
});

// TEST-ONLY weapons and off-hand items for H46-31-101.
const HANDS = `local d, items = "ITEM_MOD_DAMAGE_PER_SECOND_SHORT", __wfgWorld.items
  items[120] = { name = "TEST-ONLY Hand Axe", classID = 2, equipLoc = "INVTYPE_WEAPON", stats = { [d] = 6 } }
  items[121] = { name = "TEST-ONLY Main Mace", classID = 2, equipLoc = "INVTYPE_WEAPONMAINHAND", stats = { [d] = 7 } }
  items[130] = { name = "TEST-ONLY Buckler", classID = 4, equipLoc = "INVTYPE_SHIELD", stats = { ITEM_MOD_STAMINA_SHORT = 5 } }
  items[131] = { name = "TEST-ONLY Orb", classID = 4, equipLoc = "INVTYPE_HOLDABLE", stats = { ITEM_MOD_STAMINA_SHORT = 10 } }`;
it("H46-31-101 the empty main hand is one slot: one row, whatever the equip types for it are called", () => {
  const addon = warrior(HANDS);
  scan(addon, "{ { itemID = 107, count = 1, buyoutPrice = 2000 }, { itemID = 120, count = 1, buyoutPrice = 500 }, { itemID = 121, count = 1, buyoutPrice = 600 } }");
  expect([1, 2, 3].map((i) => row(addon, i)[0]), "one row").toEqual([true, false, false]);
  expect([row(addon, 1)[1], card(addon)[1]], "the one with the best score, and the pane counts one").toEqual(["TEST-ONLY Greatsword", 1]);
});
it("H46-31-101 the empty off hand is one slot too", () => {
  const addon = warrior(HANDS);
  scan(addon, "{ { itemID = 130, count = 1, buyoutPrice = 300 }, { itemID = 131, count = 1, buyoutPrice = 400 } }");
  expect([row(addon, 1)[1], row(addon, 2)[0]], "the better of shield and held item, alone").toEqual(["TEST-ONLY Orb", false]);
});
it("upgrades: an item search's results are judged too, bids only skipped, a listing seen again at its new price", () => {
  const addon = warrior();
  addon.eval(`__wfgWorld.ah.items[102] = { { buyoutAmount = 300, quantity = 1, itemLink = __link(102) }, { minBid = 5, quantity = 1, itemLink = __link(102) },
    { buyoutAmount = 1000, quantity = 1, itemLink = __link(102) } }`);
  addon.fire("ITEM_SEARCH_RESULTS_UPDATED", { itemID: 102 });
  addon.update(0.01);
  expect(row(addon, 1), "the cheapest listing with a buyout").toEqual([true, "TEST-ONLY Better Bracers", "Wrist", "+20 %", "3s 0c"]);
  addon.eval("__wfgWorld.ah.items[102] = { { buyoutAmount = 1000, quantity = 2, itemLink = __link(102) } }");
  addon.fire("ITEM_SEARCH_RESULTS_ADDED", { itemID: 102 });
  addon.update(0.01);
  expect([row(addon, 1)[4], card(addon)[1]], "seen again dearer, per unit").toEqual(["5s 0c", 1]);
  addon.eval("__wfgWorld.ah.items[106] = { { buyoutAmount = 100, quantity = 1, itemLink = __link(106) } }");
  addon.fire("ITEM_SEARCH_RESULTS_UPDATED", { itemID: 106 });
  addon.fire("ITEM_SEARCH_RESULTS_UPDATED", 106);
  addon.update(0.01);
  expect([card(addon)[1], addon.eval("return #ns.errors")], "a potion's results, and a key the client hides, are left alone").toEqual([1, 0]);
});

it("upgrades: your own listings in an item search are left out, so a real seller's dearer listing is the row", () => {
  const addon = warrior();
  addon.eval(`__wfgWorld.ah.items[102] = { { buyoutAmount = 300, quantity = 1, itemLink = __link(102), containsOwnerItem = true },
    { buyoutAmount = 400, quantity = 1, itemLink = __link(102), containsOwnerItem = __wfgWorld.secret(false) },
    { buyoutAmount = 900, quantity = 1, itemLink = __link(102), containsOwnerItem = false } }`);
  addon.fire("ITEM_SEARCH_RESULTS_UPDATED", { itemID: 102 });
  addon.update(0.01);
  expect([card(addon)[1], row(addon, 1)[4]], "only the other seller's listing, at its price").toEqual([1, "9s 0c"]);
});

it("upgrades: the same item and suffix at another unique ID is one row at the cheapest price; another suffix stays its own", () => {
  const addon = warrior();
  addon.eval(`function __variant(unique, suffix) return "|cffffffff|Hitem:102:0:0:0:0:0:" .. suffix .. ":" .. unique .. ":60|h[TEST-ONLY Better Bracers]|h|r" end
    __wfgWorld.ah.items[102] = { { buyoutAmount = 900, quantity = 1, itemLink = __variant(111, 5) }, { buyoutAmount = 700, quantity = 1, itemLink = __variant(222, 5) },
      { buyoutAmount = 800, quantity = 1, itemLink = __variant(333, 5) }, { buyoutAmount = 950, quantity = 1, itemLink = __variant(444, 6) } }`);
  addon.fire("ITEM_SEARCH_RESULTS_UPDATED", { itemID: 102 });
  addon.update(0.01);
  expect([card(addon)[1], row(addon, 1)[4], row(addon, 2)[4], row(addon, 3)[0]], "two suffixes, not four listings: the first at its cheapest, the second alone").toEqual([2, "7s 0c", "9s 50c", false]);
  expect(addon.eval(`return ${HELPER}.GearKey("not a link")`), "text that is no item link is its own key").toBe("not a link");
});

// Item string field order: live Blizzard_PTRFeedback/Blizzard_Reports.lua GetBonusListFromID
// (item:itemID:enchant:gem1..4:suffix:unique:linkLevel:spec:upgradeType:difficulty:numBonusIDs[:bonusIDs]).
it("H61-31 upgrades: bonus IDs keep two item levels of one item apart; unique ID and link level do not", () => {
  const addon = warrior();
  // The key of a Retail link of item 102 with one bonus ID.
  const key = (unique, level, bonus) => addon.eval(`return ${HELPER}.GearKey("|cffa335ee|Hitem:102:0:0:0:0:0:0:${unique}:${level}:0:0:0:1:${bonus}|h[x]|h|r")`);
  expect(key(111, 60, 4000), "another bonus ID is another key").not.toBe(key(111, 60, 4100));
  expect(key(111, 60, 4000), "the same bonus IDs at another unique ID and link level are one key").toBe(key(222, 70, 4000));
  expect(addon.eval(`return ${HELPER}.GearKey("item:102:0:0:0:0:0:0:5:60")`), "a link with no bonus block keys on its first seven fields").toBe("102:0:0:0:0:0:0");
});

// Past the bonus IDs: numModifiers[:type:value...], relic bonus lists, crafterGUID, extraEnchantID (same source).
it("H61-31 upgrades: modifiers and the crafter after the bonus IDs do not split one item into two keys", () => {
  const addon = warrior();
  // The key of a Retail link of item 102 with two bonus IDs, one modifier and a crafter.
  const key = (mod, crafter) => addon.eval(`return ${HELPER}.GearKey("|Hitem:102:0:0:0:0:0:0:1:60:0:0:0:2:4000:4100:1:9:${mod}:::${crafter}:|h[x]|h")`);
  expect(key(60, "Player-1-A"), "another looted level and crafter is the same item").toBe(key(70, "Player-1-B"));
  expect(key(60, "Player-1-A"), "the key keeps the two bonus IDs").toBe("102:0:0:0:0:0:0:2:4000:4100");
  expect(addon.eval(`return ${HELPER}.GearKey("item:102:0:0:0:0:0:0:1:60:0:0:0:0")`), "a zero bonus count adds nothing").toBe("102:0:0:0:0:0:0");
  expect(addon.eval(`return ${HELPER}.GearKey("item:102:0:0:0:0:0:0:1:60:0:0:0:99:1")`), "a count no real link has keeps the tail whole").toBe("102:0:0:0:0:0:0:99:1");
  expect(addon.eval(`return ${HELPER}.GearKey("item:102:0:0:0:0:0:0:1:60:0:0:0:3:7")`), "a block shorter than its count keeps the tail whole").toBe("102:0:0:0:0:0:0:3:7");
});

it("upgrades: what you wear and the weights change the judgement; kept after closing until what you wear changes", () => {
  const addon = warrior();
  scan(addon, SCAN);
  addon.eval("__wfgWorld.worn[9] = __link(102)");
  addon.fire("PLAYER_EQUIPMENT_CHANGED", 9);
  addon.update(0.01);
  expect([card(addon)[1], row(addon, 1)[1]], "the better bracers worn now: no longer an upgrade, the rest judged again").toEqual([2, "TEST-ONLY Cheap Helm"]);
  addon.eval("__wfgWorld.worn[9] = __link(103)");
  addon.fire("PLAYER_EQUIPMENT_CHANGED", 9);
  addon.update(0.01);
  expect([card(addon)[1], row(addon, 1).slice(1, 4)], "the worse bracers worn: the better ones gain 140 %").toEqual([4, ["TEST-ONLY Better Bracers", "Wrist", "+140 %"]]);
  addon.slash("weights set STR 0");
  for (let i = 0; i < 10; i++) addon.update(0.01);
  expect([card(addon)[1], row(addon, 1)[1]], "strength worth nothing: the bracers are no gain; the helm and the sword still fill their slots").toEqual([2, "TEST-ONLY Cheap Helm"]);
  addon.world.closeAuctionHouse();
  addon.world.openAuctionHouse();
  addon.update(0);
  addon.click("ns.GetModule('AuctionHelper').tabs[1]");
  expect(card(addon)[1], "back soon after: the upgrades are kept").toBe(2);
  addon.world.closeAuctionHouse();
  addon.fire("PLAYER_EQUIPMENT_CHANGED", 9);
  addon.world.openAuctionHouse();
  addon.update(0);
  addon.click("ns.GetModule('AuctionHelper').tabs[1]");
  expect(card(addon), "gear changed while away: the kept upgrades are gone").toEqual([true, 0, "Upgrades", "", "None yet: a scan or an item search finds armor and weapons that beat what you wear."]);
  addon.fire("PLAYER_EQUIPMENT_CHANGED", 9);
  expect(addon.eval("return #ns.errors"), "gear changing with nothing seen: no error").toBe(0);
});

it("H46-31-102 Gear upgrades switched off at the house empties the list", () => {
  const addon = warrior();
  scan(addon, SCAN);
  addon.eval("ns.SetModuleEnabled('Upgrades', false)");
  for (let i = 0; i < 10; i++) addon.update(0.01);
  expect([card(addon)[1], row(addon, 1)[0]], "nothing judged any more").toEqual([0, false]);
});
it("H46-31-102 weights changed away from the house are judged at the next visit", () => {
  const addon = warrior();
  scan(addon, SCAN);
  addon.world.closeAuctionHouse();
  addon.slash("weights set STR 0");
  addon.world.openAuctionHouse();
  for (let i = 0; i < 10; i++) addon.update(0.01);
  addon.click("ns.GetModule('AuctionHelper').tabs[1]");
  expect(row(addon, 1)[1], "the bracers are no gain at the next visit").toBe("TEST-ONLY Cheap Helm");
});
it("upgrades: a big scan is judged a hundred listings a frame, and closing the house pauses it", () => {
  const addon = warrior(`__rows = {}
    for i = 1, 150 do
      __wfgWorld.items[1000 + i] = { name = "TEST-ONLY Bracers " .. i, classID = 4, equipLoc = "INVTYPE_WRIST", stats = { ITEM_MOD_STRENGTH_SHORT = 11 } }
      __rows[i] = { itemID = 1000 + i, count = 1, buyoutPrice = 100 + i }
    end
    __wfgWorld.ah.replicate = __rows`);
  addon.click(SCAN_BUTTON);
  addon.fire("REPLICATE_ITEM_LIST_UPDATE");
  addon.update(0.01);
  expect([addon.eval(`return ${HELPER}.scan == nil`), addon.eval(`return ${HELPER}.judging ~= nil`), card(addon)[1]], "the scan read in one frame, and a hundred of its listings judged in the same, the rest still to go").toEqual([true, true, 100]);
  addon.world.closeAuctionHouse();
  addon.update(0.01);
  expect([addon.eval(`return ${HELPER}.judging == nil`), addon.eval(`return next(${HELPER}.upgrades) == nil`), addon.eval(`return ${HELPER}.judge:IsShown()`)], "closed: the walk is paused (kept, not running), the listings judged are kept").toEqual([false, false, false]);
  addon.world.openAuctionHouse();
  addon.update(0);
  addon.eval("__now = __now + 1000");
  scan(addon, "__rows");
  expect([card(addon)[1], row(addon, 1).slice(1, 5), row(addon, 19)[1]], "all 150 in, the cheapest first among equal gains, on the rows there are").toEqual([150, ["TEST-ONLY Bracers 1", "Wrist", "+10 %", "1s 1c"], "TEST-ONLY Bracers 19"]);
});

it("upgrades: a scan holds one link per item, the cheapest (the smaller link on a tie), whatever the unique IDs", () => {
  const addon = warrior(`local function link(id, unique) return "|cffffffff|Hitem:" .. id .. ":0:0:0:0:0:0:" .. unique .. ":60|h[x]|h|r" end
    __wfgWorld.ah.replicate = { { itemID = 102, count = 1, buyoutPrice = 300, link = link(102, 5) }, { itemID = 102, count = 1, buyoutPrice = 200, link = link(102, 9) },
      { itemID = 102, count = 1, buyoutPrice = 200, link = link(102, 7) }, { itemID = 102, count = 1, buyoutPrice = 250, link = link(102, 1) },
      { itemID = 111, count = 1, buyoutPrice = 400, link = link(111, 3) }, { itemID = 111, count = 1, buyoutPrice = 400, link = link(111, 3) },
      { itemID = 111, count = 1, buyoutPrice = 450, link = link(111, 3) }, { itemID = 106, count = 1, buyoutPrice = 10, link = "no key" } }
    __link = link`);
  const held = addon.eval(`local s = { gear = {}, keys = {} }
    for i = 0, 7 do ${HELPER}.ScanGear(s, i, __wfgWorld.ah.replicate[i + 1].itemID, __wfgWorld.ah.replicate[i + 1].buyoutPrice) end
    local out, n = {}, 0
    for l, price in pairs(s.gear) do n = n + 1 out[#out + 1] = price .. ":" .. l:match("item:%d+:%d+:%d+:%d+:%d+:%d+:%d+:(%d+)") end
    table.sort(out) return { n, out }`);
  expect(held, "two items, one link each: 102 at 200 (the unique ID 7 of the tie), 111 at 400").toEqual([2, ["200:7", "400:3"]]);
});

it("upgrades: the switch under Auction house, the Gear upgrades module off, and a client without listing links", () => {
  const addon = warrior(CLICK_LUA);
  addon.eval('ns.Options.Show("town") __click("Upgrades list")');
  scan(addon, SCAN);
  expect([addon.eval("return ns.Settings('AuctionHelper').upgrades"), card(addon).slice(0, 3), addon.eval("return __wfgWorld.ah.linkReads")], "switched off: the entry goes and gives way to the search, no link is read").toEqual([false, [false, false, "Search"], 0]);
  const off = warrior("", { savedVariables: "VanguardDB.profiles = { Default = { modules = { Upgrades = false } } }" });
  scan(off, SCAN);
  expect(card(off), "Gear upgrades off: nothing judged, and the line says what to turn on").toEqual([true, 0, "Upgrades", "", "Turn on Gear upgrades (Town and gear) to judge gear."]);
  const bare = warrior("C_AuctionHouse.GetReplicateItemLink = nil");
  scan(bare, SCAN);
  expect([card(bare)[1], addon.eval("return #ns.errors"), chatHas(bare, /Auction house scanned: 11 listings/)], "no links to judge by: the scan still records prices").toEqual([0, 0, true]);
});

it("upgrades: a login with the entry left shown by another character, its switch off here, opens on the search", () => {
  const addon = loggedIn("");
  addon.eval(`local AH = ${HELPER} AH.settings.upgrades = false VanguardDB.ah.list = AH.UPGRADES
    VanguardDB.ah.lists.Mats = { "Strange Dust" }`);
  addon.world.openAuctionHouse();
  addon.update(0);
  expect(addon.eval(`local AH = ${HELPER}
    return { AH.shopCard.title:GetText(), AH.shopCard.add:IsShown(), AH.Source() == AH.Sources[AH.SEARCH] }`)).toEqual(["Search", false, true]);
});

it("Z1-2 the pane's Upgrades count is counted without sorting, and still equals the rows the list shows", () => {
  const addon = warrior();
  scan(addon, SCAN);
  addon.eval(`__sorts = 0 local AH = ${HELPER} local sorted = AH.SortedUpgrades
    AH.SortedUpgrades = function() __sorts = __sorts + 1 return sorted() end`);
  const counted = card(addon)[1];
  expect([counted, addon.eval("return __sorts"), addon.eval(`return #${HELPER}.Sources[${HELPER}.UPGRADES].items()`)], "gains and one fill per empty slot; the pane sorted nothing").toEqual([4, 0, 4]);
});

// H4-6-6: a listing for an empty slot whose stats the client hasn't loaded yet has no score; it is still listed,
// ranked below one that has, and the list is drawn without an error.
it("upgrades: an empty-slot listing whose stats haven't loaded is listed after one that has, with no error", () => {
  const addon = warrior("gear(112, 'Unloaded Helm', 'INVTYPE_HEAD', nil)");
  scan(addon, "{ { itemID = 112, count = 1, buyoutPrice = 10 }, { itemID = 105, count = 1, buyoutPrice = 80 } }");
  expect([row(addon, 1)[1], addon.eval("return #ns.errors")], "the helm with stats fills the slot; no error").toEqual(["TEST-ONLY Sturdy Helm", 0]);
});

// TEST-ONLY: 150 wrist pieces (STR 11) over the worn STR 10 ones, found by a scan.
const BRACERS_150 = `__rows = {}
  for i = 1, 150 do
    __wfgWorld.items[1000 + i] = { name = "TEST-ONLY Bracers " .. i, classID = 4, equipLoc = "INVTYPE_WRIST", stats = { ITEM_MOD_STRENGTH_SHORT = 11 } }
    __rows[i] = { itemID = 1000 + i, count = 1, buyoutPrice = 100 + i }
  end
  __wfgWorld.ah.replicate = __rows`;
// Counts the AH.Upgrade calls from now on (read with judgedCount).
const countJudging = (addon) => addon.eval(`__judged = 0 local AH = ${HELPER} local up = AH.Upgrade
  AH.Upgrade = function(...) __judged = __judged + 1 return up(...) end`);
// How many AH.Upgrade calls countJudging has seen.
const judgedCount = (addon) => addon.eval("return __judged");
it("H44-21-154: a gear change judges the listings seen on the walker, AH.JUDGE_ROWS a frame, keeping when each was found", () => {
  const addon = warrior(BRACERS_150);
  scan(addon, "__rows");
  for (let i = 0; i < 3; i++) addon.update(0.01);
  const found = addon.eval(`local f = {} for l, u in pairs(${HELPER}.upgrades) do f[#f + 1] = u.found end return f`);
  addon.eval("__now = __now + 1000");
  countJudging(addon);
  addon.fire("PLAYER_EQUIPMENT_CHANGED", 9);
  const inEvent = judgedCount(addon);
  expect(inEvent, "at most a frame's rows in the event's own frame").toBeLessThanOrEqual(100);
  addon.update(0.01);
  addon.update(0.01);
  expect([judgedCount(addon), addon.eval(`return ${HELPER}.judging == nil`)], "all 150, within two more frames").toEqual([150, true]);
  const after = addon.eval(`local f = {} for l, u in pairs(${HELPER}.upgrades) do f[#f + 1] = u.found end return f`);
  expect(after.every((t) => found.includes(t)), "found times kept, not reset to the later clock").toBe(true);
});
it("H44-21-154: a gear change while a scan is still being judged loses none of its listings, and raises no error", () => {
  const addon = warrior(BRACERS_150);
  addon.click(SCAN_BUTTON);
  addon.fire("REPLICATE_ITEM_LIST_UPDATE");
  addon.update(0.01);
  addon.fire("PLAYER_EQUIPMENT_CHANGED", 9);
  for (let i = 0; i < 4; i++) addon.update(0.01);
  expect([card(addon)[1], addon.eval("return #ns.errors")], "all 150 judged in the end").toEqual([150, 0]);
});
it("H44-G3-1: a scan finishing while a gear change's walk runs drops none of the listings still to judge again", () => {
  const addon = warrior(BRACERS_150 + `
    __wfgWorld.items[113] = { name = "TEST-ONLY Best Bracers", classID = 4, equipLoc = "INVTYPE_WRIST", stats = { ITEM_MOD_STRENGTH_SHORT = 20 } }`);
  scan(addon, "__rows");
  addon.eval("__now = __now + 1000 __wfgWorld.worn[9] = __link(113)");
  addon.fire("PLAYER_EQUIPMENT_CHANGED", 9);
  scan(addon, "{ { itemID = 105, count = 1, buyoutPrice = 80 } }");
  const kept = addon.eval(`local n = 0 for link in pairs(${HELPER}.upgrades) do n = n + 1 end return n`);
  expect([kept, row(addon, 1)[1], addon.eval("return #ns.errors")], "the best bracers worn: every bracers judged again and gone, the helm alone").toEqual([1, "TEST-ONLY Sturdy Helm", 0]);
});
it("H44-G3-2: after a gear change no upgrade judged against the old gear is listed while the walk runs", () => {
  const addon = warrior(BRACERS_150 + `
    __wfgWorld.items[113] = { name = "TEST-ONLY Best Bracers", classID = 4, equipLoc = "INVTYPE_WRIST", stats = { ITEM_MOD_STRENGTH_SHORT = 20 } }`);
  scan(addon, "__rows");
  addon.eval("__wfgWorld.worn[9] = __link(113)");
  addon.fire("PLAYER_EQUIPMENT_CHANGED", 9);
  expect([card(addon)[1], row(addon, 1)[0]], "the best bracers worn: none of the 150 is shown before it is judged again").toEqual([0, false]);
  addon.update(0.01);
  expect([card(addon)[1], addon.eval(`return ${HELPER}.judging ~= nil`)], "a hundred judged, the rest still to go: still none").toEqual([0, true]);
});
// H45-10-1: reopen the house on the Upgrades list and run frames.
const reopen = (addon) => {
  addon.world.openAuctionHouse();
  addon.update(0);
  addon.click("ns.GetModule('AuctionHelper').tabs[1]");
  for (let i = 0; i < 10; i++) addon.update(0.01);
};
it("H45-10-1: a gear change's walk cut short by closing the house goes on at the next visit", () => {
  const addon = warrior(BRACERS_150);
  scan(addon, "__rows");
  addon.eval("__wfgWorld.worn[9] = __link(103)");
  addon.fire("PLAYER_EQUIPMENT_CHANGED", 9);
  addon.update(0.01);
  addon.world.closeAuctionHouse();
  addon.update(0.01);
  reopen(addon);
  expect([card(addon)[1], addon.eval(`return ${HELPER}.judging == nil`)], "all 150 judged again").toEqual([150, true]);
});
it("H45-10-1: the Upgrades switch turned off mid-walk and on again judges the rest", () => {
  const addon = warrior(BRACERS_150);
  scan(addon, "__rows");
  addon.eval("__wfgWorld.worn[9] = __link(103)");
  addon.fire("PLAYER_EQUIPMENT_CHANGED", 9);
  addon.update(0.01);
  addon.eval(`${HELPER}.settings.upgrades = false`);
  addon.update(0.01);
  addon.eval(`${HELPER}.settings.upgrades = true ${HELPER}.PaintUpgrades()`);
  for (let i = 0; i < 5; i++) addon.update(0.01);
  expect(card(addon)[1], "all 150 listed again").toBe(150);
});
it("H45-10-1: a gear change while the house is closed ends the walk and forgets the listings", () => {
  const addon = warrior(BRACERS_150);
  scan(addon, "__rows");
  addon.eval("__wfgWorld.worn[9] = __link(103)");
  addon.fire("PLAYER_EQUIPMENT_CHANGED", 9);
  addon.update(0.01);
  addon.world.closeAuctionHouse();
  addon.fire("PLAYER_EQUIPMENT_CHANGED", 9);
  expect(addon.eval(`return ${HELPER}.judging == nil and next(${HELPER}.upgrades) == nil`)).toBe(true);
});
