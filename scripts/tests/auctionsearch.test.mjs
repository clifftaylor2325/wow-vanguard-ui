// auctionsearch: the Auction helper's search page (Modules/AuctionSearch.lua), B2 of the workbench plan
// (docs/design/AUCTION-HOUSE.md, 5.2), driven at the TEST-ONLY auction house with B0's browse model (world.ah.browseAll,
// answered in pages): the name, level and category search, paging, gear's columns, the sort's footer, stored prices, the
// shared table's scroll bar and tooltip, a list row's Filters button, and the text fit of the new controls.

import { expect, it } from "vitest";
import { chatHas, isTok, loggedIn } from "./helpers.mjs";
import { createAddon } from "../lib/lua-harness.mjs";
import { SETUP_DONE } from "./helpers.mjs";

const HELPER = "ns.GetModule('AuctionHelper')";
// The cloak's name as its row shows it among gear (the slot and gain columns): the name column is too narrow for "TEST-ONLY
// Cloak of the Bear", so the item's own name is cut and its suffix, the part that tells one cloak from another, is kept
// whole. Among other items (Up and Usual, narrower) the whole name fits.
const CLOAK_FULL = "TEST-ONLY Cloak of the Bear";
const CLOAK_ROW = `${CLOAK_FULL.slice(0, 8)}… of the Bear`;
const FINDER = `${HELPER}.shopCard.finder`;
const TABLE = `${FINDER}.table`;
const LISTS = `${HELPER}.shopCard.body.table`;

// TEST-ONLY items: Strange Dust (a commodity), a cloak "of the Bear" (required level 28, the suffix -5 and item level 31),
// a plain sword (required level 40), and a pending one (its data has not loaded). The game's category table is the shape
// Blizzard_AuctionData.lua builds: Weapons (One-Handed under it), and Consumables with an implicit filter. A wall clock a test moves.
const ENV = `
  __now = 1790000000
  time = function() return __now end
  local W = __wfgWorld
  W.items[10940] = { name = "Strange Dust", icon = "TEST-ONLY-DUST", commodity = true }
  W.items[20001] = { name = "TEST-ONLY Cloak", icon = "TEST-ONLY-CLOAK", equipment = true, reqLevel = 28, suffixes = { [-5] = "of the Bear" }, equipLoc = "INVTYPE_CLOAK" }
  W.items[20002] = { name = "TEST-ONLY Sword", icon = "TEST-ONLY-SWORD", equipment = true, reqLevel = 40, equipLoc = "INVTYPE_WEAPON" }
  W.items[20003] = { name = "TEST-ONLY Late", icon = "TEST-ONLY-LATE", pending = true }
  W.items[20004] = { name = "TEST-ONLY Shield", icon = "TEST-ONLY-SHIELD", equipment = true }
  AuctionCategories = {
    { name = "Weapons", filters = { { classID = 2 } }, subCategories = { { name = "One-Handed", filters = { { classID = 2, subClassID = 0 } } } } },
    { name = "Consumables", filters = { { classID = 0 } }, implicitFilter = 7 },
  }
  local function row(id, level, suffix, price, qty)
    return { itemKey = C_AuctionHouse.MakeItemKey(id, level, suffix), minPrice = price, totalQuantity = qty, containsOwnerItem = false }
  end
  HOUSE = { row(10940, 0, 0, 1250, 240), row(20001, 31, -5, 90000, 2), row(20002, 45, 0, 40000, 1), row(20004, 12, 0, 700, 5) }
`;

// A logged-in addon at the house, which has `rows` (a Lua list expression) as its whole answer, `pageSize` rows to a page.
function atHouse(rows = "HOUSE", pageSize = 500, extra = "") {
  const addon = loggedIn(ENV + extra);
  addon.eval(`__wfgWorld.ah.browseAll = ${rows} __wfgWorld.ah.pageSize = ${pageSize}`);
  addon.world.openAuctionHouse();
  addon.update(0);
  return addon;
}
// The queries sent, as "fn:what" (a browse's text, else a key's item); an empty list as [].
const sent = (addon) => [].concat(addon.eval(`local out = {}
  for i, q in ipairs(__wfgWorld.ah.queries) do
    local a = q.args[1]
    out[i] = q.fn .. ":" .. tostring(type(a) == "table" and (a.searchString or a.itemID or (a[1] and a[1].itemID)) or "")
  end
  return out`)).filter((q) => typeof q === "string");
// Types a name in the bar and presses Search, then lets the house answer (the next tick).
function search(addon, name = "") {
  addon.type(`${FINDER}.name`, name);
  addon.click(`${FINDER}.go`);
  addon.update(0.01);
}
// Result row i of the search table: [shown, name, level, item level, price, up (the slot on gear), against the usual price
// (the gain on gear)].
const row = (addon, i) => addon.eval(`local r = ${TABLE}.rows[${i}] local c = r.cells
  return { r:IsShown(), r.name:GetText() or false, c.level:GetText(), c.ilvl:GetText(), c.price:GetText(), (c.qty or c.slot):GetText(), (c.usual or c.gain):GetText() }`);
// The table's footer line and status line.
const foot = (addon) => addon.eval(`return ${TABLE}.foot:GetText()`);
const status = (addon) => addon.eval(`return ${TABLE}.status:GetText()`);

it("the window opens on the Search page, the lists at its left; the game's tabs stay", () => {
  const addon = atHouse();
  expect(addon.eval(`return { ${HELPER}.hostPage, ${HELPER}.shopCard.title:GetText(), ${HELPER}.PaneEntries()[1].name, ${FINDER}:IsShown(), ${HELPER}.shopCard.body.table:IsShown(), #AuctionHouseFrame.Tabs }`), "the Search page, with the search shown and the list's table away").toEqual([1, "Search", "Search", true, false, 3]);
  expect([status(addon), foot(addon)], "nothing searched: how to start").toEqual(["Type a name, a level range or a category, then Search.", ""]);
});

it("a name search goes out through the queue as the game's browse query and shows the answer's rows, no scan needed", () => {
  const addon = atHouse();
  search(addon, "Dust");
  expect(sent(addon), "one browse query, with the text").toEqual(["SendBrowseQuery:Dust"]);
  const query = addon.eval("local q = __wfgWorld.ah.queries[1].args[1] return { q.searchString, q.minLevel == nil, q.maxLevel == nil, #q.filters, #q.itemClassFilters, q.sorts[1].sortOrder, q.sorts[1].reverseSort }");
  expect(query, "no level range, no category, cheapest first").toEqual(["Dust", true, true, 0, 0, 0, false]);
  expect(row(addon, 1), "the commodity: its lowest price and how many are up; no usual price before today").toEqual([true, "Strange Dust", "", "", "12s 50c", "240", ""]);
  expect([row(addon, 4)[0], row(addon, 5)[0], foot(addon), status(addon)], "four rows, all of the answer").toEqual([true, false, "4 found", ""]);
  expect(addon.eval("return { __wfgWorld.ah.reads, #__wfgWorld.ah.replicate, ns.GetModule('AuctionHelper').scan == nil }"), "no scan was made or asked for").toEqual([0, 0, true]);
  expect(sent(addon).some((q) => q.startsWith("ReplicateItems")), "no replicate request").toBe(false);
});

it("Enter in the name box and in a level box searches; a search waits its turn behind the one in flight (one a second)", () => {
  const addon = atHouse();
  addon.type(`${FINDER}.name`, "Cloak");
  addon.enter(`${FINDER}.name`);
  addon.type(`${FINDER}.minLevel`, "20");
  addon.enter(`${FINDER}.minLevel`);
  addon.type(`${FINDER}.maxLevel`, "30");
  addon.enter(`${FINDER}.maxLevel`);
  expect(sent(addon), "the first is sent; the rest wait for its answer and a second").toEqual(["SendBrowseQuery:Cloak"]);
  addon.update(1.1);
  expect(sent(addon).length, "the answer came, a second passed: the next search went").toBeGreaterThan(1);
  expect(addon.eval(`local q = __wfgWorld.ah.queries[#__wfgWorld.ah.queries].args[1] return { q.searchString, q.minLevel, q.maxLevel }`), "the last typed range went out with it").toEqual(["Cloak", 20, 30]);
});

it("a level range goes in the query as whole numbers; text that is not a level is no limit", () => {
  const addon = atHouse();
  addon.type(`${FINDER}.minLevel`, "10");
  addon.type(`${FINDER}.maxLevel`, "ten");
  addon.click(`${FINDER}.go`);
  expect(addon.eval("local q = __wfgWorld.ah.queries[1].args[1] return { q.minLevel, q.maxLevel == nil }"), "10 to nothing").toEqual([10, true]);
});

// Picks category choice i in the category dropdown's menu.
function pickCategory(addon, i) {
  addon.click(`${FINDER}.category`);
  addon.click(`Vanguard_Menu.items[${i}]`);
}
it("the category list is the game's own table (a category and its sub-categories), and the query carries its filters", () => {
  const addon = atHouse();
  expect(addon.eval(`local out = {} for i, c in ipairs(${HELPER}.CategoryChoices()) do out[i] = c[2] end return out`), "All, then each category and each sub-category").toEqual(["All categories", "Weapons", "Weapons: One-Handed", "Consumables"]);
  expect(addon.eval(`return ${FINDER}.category.text:GetText()`), "All categories to begin with").toBe("All categories");
  pickCategory(addon, 3);
  expect(addon.eval(`return ${FINDER}.category.text:GetText()`), "the dropdown shows the pick").toBe("Weapons: One-Handed");
  addon.click(`${FINDER}.go`);
  expect(addon.eval("local q = __wfgWorld.ah.queries[1].args[1] return { #q.itemClassFilters, q.itemClassFilters[1].classID, q.itemClassFilters[1].subClassID, #q.filters }"), "its class filter").toEqual([1, 2, 0, 0]);
  addon.update(1.1);
  pickCategory(addon, 4);
  addon.click(`${FINDER}.go`);
  addon.update(1.1);
  expect(addon.eval("local q = __wfgWorld.ah.queries[2].args[1] return { q.itemClassFilters[1].classID, q.filters[1] }"), "a category with an implicit filter adds it to the query's filters").toEqual([0, 7]);
  addon.eval(`${HELPER}.searchCategory = "9.9"`);
  addon.click(`${FINDER}.go`);
  addon.update(1.1);
  expect(addon.eval("local q = __wfgWorld.ah.queries[3].args[1] return { #q.itemClassFilters, #q.filters }"), "a category the game's table no longer has is all").toEqual([0, 0]);
});

it("the game's table not loaded: the category is All and nothing breaks", () => {
  const addon = atHouse("HOUSE", 500, "AuctionCategories = nil");
  expect(addon.eval(`local c = ${HELPER}.CategoryChoices() return #c`), "only All").toBe(1);
  search(addon, "x");
  expect([addon.eval("return #ns.errors"), sent(addon)], "searches as always").toEqual([0, ["SendBrowseQuery:x"]]);
});

it("paging: more rows are asked for near the end of those loaded, one request at a time, and stop at the last page", () => {
  const rows = "(function() local out = {} for i = 1, 7 do out[i] = { itemKey = C_AuctionHouse.MakeItemKey(10940), minPrice = 100 + i, totalQuantity = i, containsOwnerItem = false } end return out end)()";
  const addon = atHouse(rows, 3);
  // How many more-results requests were sent.
  const asked = () => sent(addon).filter((q) => q.startsWith("RequestMore")).length;
  // A scroll, a second for the queue's gap, and the house's answer on its next tick.
  const scrollAndWait = () => {
    addon.wheel(`${TABLE}.rows[1]`, -1);
    addon.update(1.1);
    addon.update(0.01);
  };
  search(addon, "");
  expect([addon.eval(`return #${HELPER}.search.rows`), foot(addon), asked()], "the first page: 3 of 7 so far, nothing asked for yet").toEqual([3, "3 found so far", 0]);
  addon.wheel(`${TABLE}.rows[1]`, -1);
  addon.wheel(`${TABLE}.rows[1]`, -1);
  expect([asked(), addon.eval(`return #${HELPER}.queue`)], "scrolled near the end twice: one request waits in the queue, not two").toEqual([0, 1]);
  addon.update(1.1);
  expect(asked(), "sent after the second").toBe(1);
  addon.update(0.01);
  expect([addon.eval(`return #${HELPER}.search.rows`), foot(addon)], "the second page came").toEqual([6, "6 found so far"]);
  scrollAndWait();
  expect([addon.eval(`return { #${HELPER}.search.rows, ${HELPER}.search.full }`), foot(addon)], "the last page: all 7, the house has no more").toEqual([[7, true], "7 found"]);
  scrollAndWait();
  scrollAndWait();
  expect(asked(), "full: no further request, however far it is scrolled").toBe(2);
});

// Seven rows in pages of three: the search page has the first three of them after a search for "".
const SEVEN = "(function() local out = {} for i = 1, 7 do out[i] = { itemKey = C_AuctionHouse.MakeItemKey(10940), minPrice = 100 + i, totalQuantity = i, containsOwnerItem = false } end return out end)()";
const STALE = "Another search replaced these results: press Search to run it again.";

it("paging stops when another search replaced the client's browse results: an item opened in the game's list, or the game's own Buy tab", () => {
  for (const other of [`${HELPER}.QueueFirst({ open = C_AuctionHouse.MakeItemKey(10940) })`, "AuctionHouseFrame:SendBrowseQuery('x')"]) {
    const addon = atHouse(SEVEN, 3);
    // How many more-results requests were sent.
    const asked = () => sent(addon).filter((q) => q.startsWith("RequestMore")).length;
    search(addon, "");
    addon.eval(other);
    addon.advance(3);
    addon.wheel(`${TABLE}.rows[1]`, -1);
    addon.update(1.1);
    expect([asked(), foot(addon), addon.eval(`return #${HELPER}.search.rows`), addon.eval(`return ${HELPER}.pending == nil`), addon.eval("return #ns.errors")], `${other}: no request for more, the foot says to search again`).toEqual([0, STALE, 3, true, 0]);
    search(addon, "");
    expect([foot(addon), addon.eval(`return ${HELPER}.search.stale`)], "Search again: a fresh search, paged as before").toEqual(["3 found so far", null]);
  }
});

it("a request for more that waits in the queue is dropped when another search goes out first", () => {
  const addon = atHouse(SEVEN, 3);
  search(addon, "");
  addon.wheel(`${TABLE}.rows[1]`, -1);
  addon.eval("AuctionHouseFrame:SendBrowseQuery('x')");
  addon.update(1.1);
  expect([sent(addon).filter((q) => q.startsWith("RequestMore")).length, foot(addon), addon.eval(`return ${HELPER}.pending == nil`)], "never sent; the page says so; the queue is free").toEqual([0, STALE, true]);
});

it("an answer to a request for more that finds no search in hand, a stale answer and an ADDED event with nothing asked do nothing", () => {
  const addon = atHouse();
  addon.fire("AUCTION_HOUSE_BROWSE_RESULTS_ADDED", {});
  addon.eval(`${HELPER}.Queue({ moreBrowse = true })`);
  addon.fire("AUCTION_HOUSE_BROWSE_RESULTS_ADDED", {});
  addon.eval(`${HELPER}.Queue({ browse = { searchString = "old" } })`);
  addon.update(1.1);
  addon.fire("AUCTION_HOUSE_BROWSE_RESULTS_UPDATED");
  expect([addon.eval(`return ${HELPER}.search`), addon.eval(`return ${HELPER}.pending == nil`), addon.eval("return #ns.errors")], "nothing read, nothing waiting, no error").toEqual([null, true, 0]);
});

it("a search with no answer gives up after two seconds: nothing found, and a request for more may go again", () => {
  const addon = atHouse(`nil`);
  search(addon, "Nope");
  expect(status(addon), "waiting").toBe("searching...");
  addon.advance(2.1);
  expect([status(addon), addon.eval(`return ${HELPER}.search.answered`)], "gave up: said so").toEqual(["Nothing found.", true]);
  expect(addon.eval(`return ${HELPER}.pending == nil`), "the queue is free").toBe(true);
});

it("a row's price or count the client hides is left out of the rows", () => {
  const addon = atHouse(`{ { itemKey = C_AuctionHouse.MakeItemKey(10940), totalQuantity = 3, containsOwnerItem = false }, HOUSE[2] }`);
  search(addon, "");
  expect([row(addon, 1)[1], row(addon, 2)[0], foot(addon)], "only the readable row").toEqual([CLOAK_ROW, false, "1 found"]);
});

it("gear: the full suffixed name, the required level, the item level; an item the client lacks reads item <id>", () => {
  const addon = atHouse(`{ HOUSE[2], HOUSE[3], HOUSE[4], { itemKey = C_AuctionHouse.MakeItemKey(20003, 5, -9), minPrice = 5, totalQuantity = 1 } }`);
  search(addon, "");
  addon.eval("ns.AuctionPrices.House().prices = {}");
  addon.eval(`${HELPER}.PaintShop()`);
  expect(row(addon, 1), "the cloak: its suffix in the name, level 28, item level 31, its slot, and a slot you wear nothing in").toEqual([true, CLOAK_ROW, "28", "31", "9g 0s 0c", "Back", "empty slot"]);
  expect(row(addon, 2).slice(1, 5), "a sword: its level and item level").toEqual(["TEST-ONLY Sword", "40", "45", "4g 0s 0c"]);
  expect(row(addon, 3).slice(1, 4), "an item the game gave no level: blank").toEqual(["TEST-ONLY Shield", "", "12"]);
  expect(row(addon, 4).slice(1, 5), "an item the client has not loaded: its number, no levels but the key's").toEqual(["item 20003", "", "5", "5c"]);
  addon.eval("__wfgWorld.items[20001].suffixes = nil");
  addon.eval(`${HELPER}.PaintShop()`);
  expect(row(addon, 1)[1], "a suffix the client has no name for: the key's name").toBe("TEST-ONLY Cloak");
});

it("a client without GetItemKeyRequiredLevel: levels blank, no error", () => {
  const addon = atHouse("HOUSE", 500, "C_AuctionHouse.GetItemKeyRequiredLevel = nil");
  search(addon, "");
  expect([row(addon, 2)[2], addon.eval("return #ns.errors")], "blank").toEqual(["", 0]);
});

it("a heading click sorts the rows loaded, and the footer says the sort covers them, not the house", () => {
  const rows = "{ HOUSE[1], HOUSE[2], HOUSE[3], HOUSE[4], { itemKey = C_AuctionHouse.MakeItemKey(10940, 3, 0), minPrice = 5, totalQuantity = 9, containsOwnerItem = false } }";
  const addon = atHouse(rows, 4);
  search(addon, "");
  expect(foot(addon), "unsorted: the game's order, and more to come").toBe("4 found so far");
  // The first four row names.
  const names = () => [1, 2, 3, 4].map((i) => row(addon, i)[1]);
  addon.eval(`${TABLE}.heads[2]:GetScript("OnClick")(${TABLE}.heads[2])`);
  expect([names(), foot(addon)], "by item level (head 2): lowest first (the dust has none), and what it covers").toEqual([["Strange Dust", "TEST-ONLY Shield", CLOAK_FULL, "TEST-ONLY Sword"], "Sorted by Item level: the 4 rows loaded, not the whole house"]);
  expect(addon.eval(`return { ${TABLE}.sort, ${TABLE}.reverse }`), "the table marks it").toEqual(["ilvl", false]);
  addon.eval(`${TABLE}.heads[2]:GetScript("OnClick")(${TABLE}.heads[2])`);
  expect(names()[0], "again: highest first").toBe("TEST-ONLY Sword");
  addon.eval(`${TABLE}.heads[1]:GetScript("OnClick")(${TABLE}.heads[1])`);
  expect(names(), "by required level (head 1): none (0) first, then 28, 40").toEqual(["Strange Dust", "TEST-ONLY Shield", CLOAK_FULL, "TEST-ONLY Sword"]);
  addon.eval(`${TABLE}.heads[3]:GetScript("OnClick")(${TABLE}.heads[3])`);
  expect([names()[0], foot(addon)], "by price: the cheapest first").toEqual(["TEST-ONLY Shield", "Sorted by Price: the 4 rows loaded, not the whole house"]);
  addon.eval(`${TABLE}.heads[4]:GetScript("OnClick")(${TABLE}.heads[4])`);
  expect(names()[0], "by how many are up: the fewest first").toBe("TEST-ONLY Sword");
  addon.eval(`${TABLE}.heads[5]:GetScript("OnClick")(${TABLE}.heads[5])`);
  expect(foot(addon), "by the usual price").toBe("Sorted by Against the usual price: the 4 rows loaded, not the whole house");
  addon.eval(`${TABLE}.onNear()`);
  addon.update(1.1);
  addon.update(0.01);
  expect([addon.eval(`return #${HELPER}.search.rows`), foot(addon)], "the next page is sorted in with the rest, and the whole house is covered").toEqual([5, "Sorted by Against the usual price: all 5 rows"]);
});

it("a sort asked for when there is no search, or by a column it does not know, does nothing", () => {
  const addon = atHouse();
  addon.eval(`${HELPER}.SortSearch("price")`);
  search(addon, "");
  addon.eval(`${HELPER}.SortSearch("name")`);
  expect([addon.eval(`return ${HELPER}.search.sort`), addon.eval("return #ns.errors")], "no sort set, no error").toEqual([null, 0]);
});

it("Usual says how a row's price stands against the item's usual one: the 7-day market's middle, else the low before today", () => {
  const addon = atHouse();
  search(addon, "");
  addon.eval(`local house, today = ns.AuctionPrices.House(), ns.AuctionPrices.Day(__now)
    house.prices[10940].markets = { [today - 1] = 2500, [today - 2] = 2500 }
    local sword = house.prices[20002]
    sword.days = sword.days or {}
    sword.days[today - 3] = 32000
    house.prices[20004] = nil
    ${HELPER}.PaintShop()`);
  expect([1, 2, 3, 4].map((i) => row(addon, i)[6]), "the dust half its market; the cloak priced only today; the sword a quarter over its low; the shield never priced").toEqual(["-50 %", "", "+25 %", ""]);
  // Whether row i's Usual cell is in the good colour.
  const tint = (i) => isTok(addon, addon.frame(`${TABLE}.rows[${i}].cells.usual`).textColor, "good");
  expect([tint(1), tint(3)], "under the usual price in the good colour, over it plain").toEqual([true, false]);
});

it("an item's tooltip shows on a row's hover, with the suffix in its link, and goes with the mouse", () => {
  const addon = atHouse();
  search(addon, "");
  addon.hover(`${TABLE}.rows[2]`);
  expect(addon.eval("return { GameTooltip:IsShown(), GameTooltip.__link, GameTooltip:GetOwner() == ns.GetModule('AuctionHelper').shopCard.finder.table.rows[2] }"), "the cloak's link, with its suffix, shown at the row").toEqual([true, "item:20001:0:0:0:0:0:-5", true]);
  addon.hover(null);
  expect(addon.eval("return GameTooltip:IsShown()"), "gone").toBe(false);
});

it("a click on a row opens the item's listings (the right button does nothing); Back returns to the rows", () => {
  const addon = atHouse();
  search(addon, "");
  addon.click(`${TABLE}.rows[1]`, "RightButton");
  expect(addon.eval(`return ${HELPER}.view == nil`), "right: nothing").toBe(true);
  addon.advance(1);
  addon.click(`${TABLE}.rows[1]`);
  expect(sent(addon).at(-1), "left: the listings of the row's key are searched").toBe("SendSearchQuery:10940");
  addon.fire("COMMODITY_SEARCH_RESULTS_UPDATED", 10940);
  addon.click(`${HELPER}.shopCard.view.back`);
  expect([row(addon, 2)[1], addon.eval(`return ${HELPER}.shopCard.view:IsShown()`)], "back: the rows are as they were").toEqual([CLOAK_FULL, false]);
});

it("a new search forgets the old rows; closing the house forgets the search; the search is picked by its entry", () => {
  const addon = atHouse();
  search(addon, "a");
  addon.update(1.1);
  addon.click(`${HELPER}.pane.rows[2]`);
  expect(addon.eval(`return { ${HELPER}.ListKey() == nil, ${HELPER}.shopCard.title:GetText() }`), "the first list entry (Deals): not the search").toEqual([false, "Deals"]);
  addon.click(`${HELPER}.pane.rows[1]`);
  expect(addon.eval(`return { ${HELPER}.ListKey() == nil, ${HELPER}.shopCard.title:GetText(), ${HELPER}.pane.rows[1].selected }`), "the Search entry: the search again, its rows kept").toEqual([true, "Search", true]);
  expect(row(addon, 1)[1], "kept").toBe("Strange Dust");
  addon.eval(`${TABLE}.offset = 2`);
  search(addon, "b");
  expect(addon.eval(`return ${TABLE}.offset`), "a new search starts at the top").toBe(0);
  addon.world.closeAuctionHouse();
  expect(addon.eval(`return ${HELPER}.search == nil`), "closing forgets it").toBe(true);
});

// Rows that say more, the List menu, pins and items brought in ---------------------------------------------

it("Usable only adds the game's usable filter to the next search, and a pick of the switch sends nothing by itself", () => {
  const addon = atHouse();
  addon.click(`${FINDER}.usable`);
  expect([addon.eval(`return ${HELPER}.searchUsable`), sent(addon)], "on; nothing sent yet").toEqual([true, []]);
  pickCategory(addon, 4);
  search(addon, "Cloak");
  expect(addon.eval("local q = __wfgWorld.ah.queries[1].args[1] return q.filters"), "the category's implicit filter, then Enum.AuctionHouseFilter.UsableOnly").toEqual([7, 2]);
});

it("a search that finds only gear trades Up and Usual for the slot and the gain; a sort on a column the rows no longer have is dropped", () => {
  const addon = atHouse();
  search(addon, "");
  addon.eval(`${HELPER}.SortSearch("usual")`);
  expect(addon.eval(`local out = {} for i, h in ipairs(${TABLE}.heads) do out[i] = h:IsShown() and h.text:GetText() or false end return out`), "mixed rows: Up and Usual").toEqual(["Lvl", "iLvl", "Price", "Up", "Usual"]);
  addon.update(1.1);
  search(addon, "x");
  addon.eval(`__wfgWorld.ah.browseAll = { HOUSE[2], HOUSE[3] } ${HELPER}.StartSearch()`);
  addon.update(1.1);
  addon.update(0.01);
  expect(addon.eval(`local out = {} for i, h in ipairs(${TABLE}.heads) do out[i] = h:IsShown() and h.text:GetText() or false end return out`), "only gear: the slot and the gain").toEqual(["Lvl", "iLvl", "Slot", "Gain", "Price"]);
  expect([row(addon, 1).slice(5), row(addon, 2).slice(5)], "the cloak's slot and the sword's, each filling a slot you wear nothing in").toEqual([["Back", "empty slot"], ["One-Hand", "empty slot"]]);
  addon.eval(`${HELPER}.SortSearch("slot")`);
  expect([row(addon, 1)[1], foot(addon)], "by slot: Back before One-Hand").toEqual([CLOAK_ROW, "Sorted by Slot: all 2 rows"]);
  addon.eval(`local UP = ns.GetModule("Upgrades") UP.Compare = function(link) if link:find("20002") then return 9, false end end`);
  addon.eval(`${HELPER}.SortSearch("gain")`);
  expect([foot(addon), row(addon, 1)[1]], "by gain, named in full; the biggest gain on top, above no gain at all").toEqual(["Sorted by Gain over what you wear: all 2 rows", "TEST-ONLY Sword"]);
});

it("rows that turn all gear under a sort the gear columns lack drop that sort", () => {
  const addon = atHouse();
  search(addon, "");
  addon.eval(`${HELPER}.SortSearch("usual")`);
  addon.eval(`local st = ${HELPER}.search st.rows = { st.rows[2] } ${HELPER}.PaintShop()`);
  expect([addon.eval(`return ${HELPER}.search.sort`), addon.eval(`return ${HELPER}.search.reverse`)], "Usual is gone, so its sort is").toEqual([null, false]);
});

it("a gear row's gain is the per cent Gear upgrades gives over what you wear, in the good colour; blank when it is no better or it can't judge", () => {
  const addon = atHouse();
  search(addon, "");
  addon.eval(`${HELPER}.search.rows = { ${HELPER}.search.rows[2] }`);
  // The Gain cell when Upgrades compares the row as pct better (empty: nothing worn there).
  const gain = (pct, empty) => addon.eval(`local UP = ns.GetModule("Upgrades") UP.Compare = function() return ${pct}, ${empty} end
    ${HELPER}.PaintShop()
    local fs = ${TABLE}.rows[1].cells.gain return { fs:GetText(), fs.__textColor }`);
  const [up, down, none] = [gain(12.4, false), gain(-5, false), gain("nil", false)];
  expect([up[0], down[0], none[0]], "+12 %, then blank for a loss and for no answer").toEqual(["+12 %", "", ""]);
  expect(isTok(addon, up[1], "good"), "a gain in the good colour").toBe(true);
  addon.eval(`ns.GetModule("Upgrades").settings = nil ${HELPER}.PaintShop()`);
  expect(row(addon, 1)[6], "Gear upgrades off: blank").toBe("");
});

it("the List menu offers only what works now, keeps its caption after a pick, and runs the pick", () => {
  const addon = atHouse();
  addon.click(`${HELPER}.pane.actions`);
  const items = addon.eval("local out = {} for _, b in ipairs(Vanguard_Menu.items) do if b:IsShown() then out[#out + 1] = b.text:GetText() end end return out");
  expect([addon.eval(`return ${HELPER}.pane.actions.text:GetText()`), items], "no list: New list and Import").toEqual(["List actions", ["New list", "Import"]]);
  addon.click("Vanguard_Menu.items[1]");
  expect([addon.frame("Vanguard_TextDialog").visible, addon.eval(`return ${HELPER}.pane.actions.text:GetText()`)], "New list asks for a name; the caption stays").toEqual([true, "List actions"]);
});

it("Pin keeps the search on the bar in the Lists pane under Search: a click runs it again, the same one pins once, the right button unpins", () => {
  const addon = atHouse();
  addon.type(`${FINDER}.name`, "Cloak");
  addon.type(`${FINDER}.minLevel`, "20");
  addon.click(`${FINDER}.usable`);
  addon.click(`${FINDER}.pin`);
  // The Lists pane entries' names, in order.
  const names = () => addon.eval(`local out = {} for i, e in ipairs(${HELPER}.PaneEntries()) do out[i] = e.name end return out`);
  expect([names().slice(0, 2), chatHas(addon, /Pinned Cloak 20-999 in the Lists pane/)], "under Search, named by its text and levels").toEqual([["Search", "Cloak 20-999"], true]);
  addon.click(`${FINDER}.pin`);
  expect([names().length, chatHas(addon, /Cloak 20-999 is pinned already\./)], "pinned once: Search, the pin, Deals, Vendor finds and Upgrades").toEqual([5, true]);
  addon.type(`${FINDER}.name`, "");
  addon.type(`${FINDER}.minLevel`, "");
  addon.eval(`${HELPER}.searchUsable = false`);
  pickCategory(addon, 2);
  addon.click(`${FINDER}.pin`);
  expect(names()[2], "a pin with no text is named by its category").toBe("Weapons");
  addon.click(`${HELPER}.pane.rows[2]`);
  const q = addon.eval("local q = __wfgWorld.ah.queries[#__wfgWorld.ah.queries].args[1] return { q.searchString, q.minLevel, #q.itemClassFilters, q.filters[1] }");
  expect([q, addon.eval(`return { ${FINDER}.name:GetText(), ${HELPER}.searchUsable, ${HELPER}.ListKey() == nil }`)], "a click: the pin on the bar and searched").toEqual([["Cloak", 20, 0, 2], ["Cloak", true, true]]);
  addon.click(`${HELPER}.pane.rows[2]`, "RightButton");
  expect([names().slice(1, 3), chatHas(addon, /Unpinned Cloak 20-999\./)], "unpinned").toEqual([["Weapons", "Deals"], true]);
  expect(addon.eval("return #VanguardDB.ah.pins"), "kept for the account").toBe(1);
});

it("at most ten pins; an unpin of a place with no pin does nothing", () => {
  const addon = atHouse();
  for (let i = 1; i <= 11; i++) {
    addon.type(`${FINDER}.name`, `TEST-ONLY ${i}`);
    addon.click(`${FINDER}.pin`);
  }
  addon.eval(`${HELPER}.Unpin(40) ${HELPER}.RunPin(40)`);
  expect([addon.eval("return #VanguardDB.ah.pins"), chatHas(addon, /at most 10 pinned searches/), addon.eval("return #ns.errors")], "ten, said; no error").toEqual([10, true, 0]);
});

// An item link as the game writes one.
const SWORD_LINK = "|cffffffff|Hitem:20002::::::::|h[TEST-ONLY Sword]|h|r";

it("an item shift-clicked while the Search page shows is searched by name; with a chat box open it stays chat's", () => {
  const addon = atHouse();
  addon.eval(`__wfgWorld.chatBox = "ChatFrame1EditBox" ChatFrameUtil.InsertLink("${SWORD_LINK}")`);
  expect([sent(addon), addon.eval("return #__wfgWorld.chatInserts")], "chat open: into chat, nothing searched").toEqual([[], 1]);
  addon.eval(`__wfgWorld.chatBox = nil ChatFrameUtil.InsertLink("${SWORD_LINK}")`);
  expect([sent(addon), addon.eval(`return ${FINDER}.name:GetText()`)], "no chat box: the sword's name searched").toEqual([["SendBrowseQuery:TEST-ONLY Sword"], "TEST-ONLY Sword"]);
  addon.eval(`GetCurrentKeyBoardFocus = function() return AuctionHouseFrame end ChatFrameUtil.InsertLink("${SWORD_LINK}")`);
  addon.update(1.1);
  expect(sent(addon).length, "another box has the typing: not taken").toBe(1);
  addon.eval(`GetCurrentKeyBoardFocus = function() return ${FINDER}.name end ChatFrameUtil.InsertLink("[TEST-ONLY Note]")`);
  addon.update(1.1);
  expect(sent(addon).length, "no item in the text: not taken").toBe(1);
});

it("an item brought to the search clears the bar's level range, category and Usable only, which could hide it", () => {
  const addon = atHouse();
  addon.eval(`local AH, bar = ${HELPER}, ${FINDER} bar.minLevel:SetText("10") bar.maxLevel:SetText("20")
    AH.searchCategory, AH.searchUsable = 1, true`);
  addon.eval(`ChatFrameUtil.InsertLink("${SWORD_LINK}")`);
  expect(addon.eval(`local AH, bar = ${HELPER}, ${FINDER}
    return { bar.minLevel:GetText(), bar.maxLevel:GetText(), AH.searchCategory == AH.ALL_CATEGORIES, AH.searchUsable }`), "cleared before the search").toEqual(["", "", true, false]);
  expect(sent(addon), "the sword's name searched").toEqual(["SendBrowseQuery:TEST-ONLY Sword"]);
});

it("an item shift-clicked onto a shopping list is added to it; on the Posting page it is not taken", () => {
  const addon = atHouse();
  addon.eval(`${HELPER}.NewList("TEST-ONLY Mats") ChatFrameUtil.InsertLink("${SWORD_LINK}")`);
  expect([addon.eval(`return VanguardDB.ah.lists["TEST-ONLY Mats"]`), chatHas(addon, /Added TEST-ONLY Sword to TEST-ONLY Mats\./)], "added by its item ID").toEqual([[20002], true]);
  addon.eval(`__wfgStub.click(${HELPER}.tabs[2]) ChatFrameUtil.InsertLink("${SWORD_LINK}")`);
  expect(addon.eval(`return #VanguardDB.ah.lists["TEST-ONLY Mats"]`), "Posting: nothing added").toBe(1);
});

it("an item dropped on the Lists pane, the card or a row comes to the page; anything else on the cursor stays", () => {
  const addon = atHouse();
  // Drops the cursor on the frame at path; true when the cursor is empty after.
  const drop = (path) => addon.eval(`local f = ${path} f:GetScript("OnReceiveDrag")(f) return __wfgWorld.cursor == nil`);
  addon.eval(`__wfgWorld.cursor = { type = "spell", id = 133 }`);
  expect([drop(`${HELPER}.pane`), sent(addon)], "a spell: left on the cursor").toEqual([false, []]);
  addon.eval(`__wfgWorld.cursor = { type = "item", id = 20002, link = "${SWORD_LINK}" }`);
  expect([drop(`${HELPER}.pane.rows[1]`), sent(addon)], "the sword on a pane row: back to its bag, searched").toEqual([true, ["SendBrowseQuery:TEST-ONLY Sword"]]);
  addon.eval(`${HELPER}.NewList("TEST-ONLY Mats") __wfgWorld.cursor = { type = "item", id = 20002, link = "${SWORD_LINK}" }`);
  drop(`${HELPER}.shopCard.body.table.rows[1]`);
  expect(addon.eval(`return VanguardDB.ah.lists["TEST-ONLY Mats"]`), "on a list's row: added").toEqual([20002]);
  expect(addon.eval(`return { ${HELPER}.pane:IsMouseEnabled(), ${HELPER}.shopCard:IsMouseEnabled() }`), "the pane and the card take the mouse, so a drop reaches them").toEqual([true, true]);
});

it("an item held on the cursor and clicked onto a row comes to the page instead of the row's click", () => {
  const addon = atHouse();
  addon.eval(`${HELPER}.NewList("TEST-ONLY Mats") ${HELPER}.PickEntry("TEST-ONLY Mats") __wfgWorld.cursor = { type = "item", id = 20002, link = "${SWORD_LINK}" }`);
  addon.click(`${HELPER}.pane.rows[1]`);
  expect([addon.eval(`return VanguardDB.ah.lists["TEST-ONLY Mats"]`), addon.eval(`return __wfgWorld.cursor == nil`), addon.eval(`return ${HELPER}.ListInUse()`)], "added to the list shown, the cursor emptied, the Search row's click not run").toEqual([[20002], true, "TEST-ONLY Mats"]);
  addon.click(`${HELPER}.pane.rows[1]`);
  expect(addon.eval(`return ${HELPER}.ListInUse()`), "with nothing held the row's click runs: Search").toBe(null);
});

it("a list name that no longer exists in the store opens the search, not an empty list", () => {
  const addon = atHouse("HOUSE", 500, "VanguardDB.ah = { list = 'gone', lists = {} }");
  expect(addon.eval(`return { ${HELPER}.ListKey() == nil, ${HELPER}.Source() == ${HELPER}.Sources[${HELPER}.SEARCH] }`)).toEqual([true, true]);
});

it("the queue holds a browse while an item is open in the game's own list, and sends other searches meanwhile", () => {
  const addon = atHouse();
  addon.eval(`local AH = ${HELPER} AH.heldForGame = true AH.queue = { { browse = {} }, { moreBrowse = true }, { entry = "x" }, { owned = true } } AH.pending = nil`);
  expect(addon.eval(`local AH = ${HELPER} AH.lastSent = -10 AH.Next() return { AH.pending.owned == true, #AH.queue }`), "only the owned-auctions search is sent; three wait").toEqual([true, 3]);
});

// A list row's Filters button and its mark ------------------------------------------------------------

it("a list row has a Filters button, and a check mark beside it when the entry has filters; right-click still opens its menu", () => {
  const addon = atHouse();
  addon.eval(`local AH = ${HELPER} AH.NewList("TEST-ONLY Mats") AH.AddEntry("Strange Dust") AH.AddEntry("Soul Dust")
    VanguardDB.ah.lists["TEST-ONLY Mats"][2] = { term = "Soul Dust", maxPrice = 500 } AH.PaintShop()`);
  // The Filters button's shown state, text and the row's mark shown state.
  const mark = (i) => addon.eval(`local r = ${LISTS}.rows[${i}] return { r.filters:IsShown(), r.filters.text:GetText(), r.filterMark:IsShown() }`);
  expect([mark(1), mark(2)], "the button on each row; the mark only on the entry with a max price").toEqual([[true, "Filters", false], [true, "Filters", true]]);
  addon.click(`${LISTS}.rows[2].filters`);
  expect(addon.eval("return { Vanguard_AuctionFilters:IsShown(), Vanguard_AuctionFilters.title:GetText() }"), "it opens the entry's filters dialog").toEqual([true, "Filters: Soul Dust"]);
  addon.click("Vanguard_AuctionFilters.cancel");
  addon.click(`${LISTS}.rows[1]`, "RightButton");
  expect(addon.eval("local out = {} for i, b in ipairs(Vanguard_Menu.items) do if b:IsShown() then out[i] = b.text:GetText() end end return out"), "the row's menu is still there").toEqual(["Filters...", "Remove"]);
  addon.eval(`${HELPER}.PickEntry(${HELPER}.DEALS)`);
  expect(addon.eval(`return { ${LISTS}.rows[1].filters:IsShown(), ${LISTS}.rows[1].filterMark:IsShown() }`), "Deals' rows have neither").toEqual([false, false]);
});

// The shared table: scroll bar -----------------------------------------------------------------------

it("the table's scroll bar: a thumb for the rows' share, down the track as far as it is scrolled, a drag moves it, none when everything fits", () => {
  const rows = "(function() local out = {} for i = 1, 30 do out[i] = { itemKey = C_AuctionHouse.MakeItemKey(10940), minPrice = i, totalQuantity = i, containsOwnerItem = false } end return out end)()";
  const addon = atHouse(rows, 30);
  search(addon, "");
  // The scroll thumb and grip state.
  const bar = () => addon.eval(`local t = ${TABLE} return { t.thumb:IsShown(), t.thumb:GetHeight(), t.thumb:GetTop() - t:GetTop(), t.grip:IsShown(), t.offset }`);
  const [shown, h, top, gripShown, offset] = bar();
  const n = addon.eval(`return #${TABLE}.rows`);
  expect([shown, gripShown, offset, Math.round(h), top], "at the top: the thumb as tall as the rows' share of 30").toEqual([true, true, 0, Math.round(n * 20 * n / 30), -16]);
  addon.wheel(`${TABLE}.rows[1]`, -100);
  const end = bar();
  expect([end[4], Math.round(end[2] - end[1])], "at the end: the thumb's foot at the track's foot").toEqual([30 - n, -(16 + n * 20)]);
  // The grip's mouse: the button down (a click runs both, so the scripts are run one at a time).
  const grip = (script, button = "LeftButton") => addon.eval(`local g = ${TABLE}.grip g:GetScript("${script}")(g, "${button}")`);
  addon.mouse(100, 500);
  grip("OnMouseDown");
  expect(addon.eval(`return ${TABLE}.thumb:GetAlpha()`), "lit while dragged").toBe(addon.eval("return ns.Theme.SCROLL.lit"));
  addon.mouse(100, 500 + 10000);
  addon.update(0.01);
  expect(addon.eval(`return ${TABLE}.offset`), "dragged up as far as the screen goes: the top").toBe(0);
  addon.mouse(100, 500 - 10000);
  addon.update(0.01);
  expect(addon.eval(`return ${TABLE}.offset`), "dragged down: the end").toBe(30 - n);
  grip("OnMouseUp");
  addon.mouse(100, 100);
  addon.update(0.01);
  expect([addon.eval(`return ${TABLE}.thumb:GetAlpha()`), addon.eval(`return ${TABLE}.drag == nil`)], "let go: at rest, and the cursor moves nothing").toEqual([addon.eval("return ns.Theme.SCROLL.rest"), true]);
  grip("OnMouseDown", "RightButton");
  expect(addon.eval(`return ${TABLE}.drag == nil`), "the right button starts no drag").toBe(true);
  addon.eval(`__wfgWorld.ah.browseAll = { HOUSE[1] }`);
  addon.update(1.1);
  search(addon, "again");
  expect(addon.eval(`return { ${TABLE}.thumb:IsShown(), ${TABLE}.grip:IsShown() }`), "one row: no thumb").toEqual([false, false]);
});

it("a drag with nothing to scroll does nothing", () => {
  const addon = atHouse();
  search(addon, "");
  addon.eval(`${TABLE}.grip:Show()`);
  addon.mouse(100, 500);
  addon.eval(`local g = ${TABLE}.grip g:GetScript("OnMouseDown")(g, "LeftButton") ${TABLE}.thumb:SetHeight(#${TABLE}.rows * 20 + 5)`);
  addon.mouse(100, 300);
  addon.update(0.01);
  expect(addon.eval(`return ${TABLE}.offset`), "no travel: no move").toBe(0);
});

// Text fit ------------------------------------------------------------------------------------------

it("text fits: the search bar, the table's headings, rows and footer with every string a third longer", () => {
  const addon = createAddon({ savedVariables: SETUP_DONE, textFit: true });
  addon.eval(ENV);
  addon.login();
  addon.eval(`__wfgWorld.ah.browseAll = { HOUSE[1], HOUSE[4], HOUSE[1], HOUSE[4] } __wfgWorld.ah.pageSize = 3`);
  addon.world.openAuctionHouse();
  addon.update(0);
  addon.eval(`ns.AuctionPrices.RecordSeen(20001, 70000, __now - 3 * 86400)`);
  search(addon, "Cloak");
  addon.eval(`${TABLE}.onSort("ilvl")`);
  const findings = addon.textFit("Vanguard_AuctionShopping");
  addon.eval("AuctionHouseFrame:SendBrowseQuery('x')");
  addon.eval(`${HELPER}.MarkSearchStale()`);
  findings.push(...addon.textFit("Vanguard_AuctionShopping"));
  expect(findings.map((f) => `${f.kind}: ${f.text}`), "no cut, no overlap in the page, nor with the stale sentence").toEqual([]);
  const widths = addon.eval(`local f = ${FINDER} return { f.name:GetWidth() > 40, f.go:GetLeft() > f.category:GetRight(), f.category:GetLeft() > f.maxLevel:GetRight(), f.levelCaption:GetRight() <= f.minLevel:GetLeft(), f.name:GetRight() <= f.levelCaption:GetLeft(), f.go:GetRight() <= ${HELPER}.shopCard.body:GetRight() }`);
  expect(widths, "the name box has room, and the controls sit in order inside the card").toEqual([true, true, true, true, true, true]);
  expect(addon.eval(`return ${TABLE}.foot:GetText()`).length > "Sorted by Item level".length, "the footer is the pseudo-locale's longer text").toBe(true);
});

it("text fits: at the largest Text size the bar's controls and a list row's Filters button keep their labels whole, and the button's column widens to its label", () => {
  const addon = createAddon({ savedVariables: SETUP_DONE, textFit: true });
  addon.eval(ENV);
  addon.login();
  addon.eval("ns.Theme.Settings().textScale = ns.Theme.TEXT_SCALE.max ns.Theme.Refresh()");
  addon.world.openAuctionHouse();
  addon.update(0);
  addon.eval(`local AH = ${HELPER} AH.NewList("TEST-ONLY Mats") AH.AddEntry("Strange Dust") VanguardDB.ah.lists["TEST-ONLY Mats"][1] = { term = "Strange Dust", maxPrice = 500 } AH.PaintShop()`);
  const controls = ["Search", "Name", "Level", "to", "All categories", "Filters"];
  // The text-fit problems that name one of the controls.
  const audit = () => addon.textFit("Vanguard_AuctionShopping").filter((f) => controls.some((c) => String(f.text).startsWith(c))).map((f) => `${f.kind}: ${f.text}`);
  const onList = audit();
  addon.eval(`${HELPER}.PickEntry(${HELPER}.SEARCH)`);
  expect([onList, audit()], "no control's label is cut or overlapped, on the list or on the search").toEqual([[], []]);
  addon.eval(`${HELPER}.PickEntry("TEST-ONLY Mats")`);
  expect(addon.eval(`local c = ${HELPER}.LIST_COLUMNS[4] return c.width > ${HELPER}.FILTERS_W`), "a longer Filters label widens its column").toBe(true);
  const row = addon.eval(`local r = ${LISTS}.rows[1] return { r.filters:GetLeft() >= r.cells.max:GetRight(), r.filterMark:GetLeft() >= r.cells.max:GetRight(), r.filters:GetRight() <= r:GetRight() }`);
  expect(row, "the button and its mark sit right of the Max cell, inside the row").toEqual([true, true, true]);
});
