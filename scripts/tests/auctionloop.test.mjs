// auctionloop: the posting loop of the Posting page (round four's PR A): Refresh prices (Modules/AuctionRefresh.lua), the
// priced bag list with its ticks and ledger notes (Modules/AuctionBags.lua), the page's views (Modules/AuctionBench.lua),
// Skip the bait and Ahead of you (Modules/AuctionSell.lua, Modules/AuctionOwned.lua), the seven-day strip, what sells in the
// Ledger, and the small fixes (quality colours, the scan line's "1 day ago"); driven the way a player drives them.

import { expect, it } from "vitest";
import { createAddon } from "../lib/lua-harness.mjs";
import { SETUP_DONE, chatHas, loggedIn } from "./helpers.mjs";

const HELPER = "ns.GetModule('AuctionHelper')";
const CARD = `${HELPER}.sellCard`;
const BAGS_CARD = `${HELPER}.bagsCard`;
const TABLE = `${BAGS_CARD}.table`;

// TEST-ONLY bags: 45 linen (a commodity), a rare blade (an item, quality 3), 20 potions (a commodity) and a trinket with no
// price; the house asks 2s for linen.
const BAGS = `__wfgWorld.items[2589].commodity = true
  __wfgWorld.items[9999] = { name = "TEST-ONLY Blade", icon = "TEST-ONLY-BLADE", level = 25, quality = 3 }
  __wfgWorld.items[6666] = { name = "TEST-ONLY Potion", icon = "TEST-ONLY-POTION", commodity = true }
  __wfgWorld.items[7777] = { name = "TEST-ONLY Trinket", icon = "TEST-ONLY-TRINKET" }
  __wfgWorld.bags[0][1] = { itemID = 2589, count = 45 }
  __wfgWorld.bags[0][2] = { itemID = 9999, count = 1 }
  __wfgWorld.bags[0][3] = { itemID = 6666, count = 20 }
  __wfgWorld.bags[0][4] = { itemID = 7777, count = 1 }
  __wfgWorld.ah.commodities[2589] = { { unitPrice = 200, quantity = 10 } }`;
// Stored prices: each item's 7-day low (none for the trinket).
const STORED = `local AP = ns.AuctionPrices
  local now = AP.Now()
  AP.Record(9999, 5000, now - 7200) AP.Record(2589, 200, now - 7200) AP.Record(6666, 50, now - 7200)`;

// A logged-in addon at the TEST-ONLY house, on the Posting page (extra Lua runs before login, then the stored prices).
function atBench(extra = "") {
  const addon = loggedIn(BAGS + extra);
  addon.eval(STORED);
  addon.world.openAuctionHouse();
  addon.update(0);
  addon.click(`${HELPER}.tabs[2]`);
  return addon;
}

// The caught errors' texts, so far.
const errors = (addon) => {
  const list = addon.eval("local out = {} for i, e in ipairs(ns.errors) do out[i] = e.text end return out");
  return Array.isArray(list) ? list : [];
};
// The bag list's shown rows: [item ID, name, note, price each, total].
const rows = (addon) => addon.eval(`local out = {}
  for _, r in ipairs(${TABLE}.rows) do
    if r:IsShown() then out[#out + 1] = { r.item.id, r.name:GetText(), r.cells.note:GetText(), r.cells.each:GetText(), r.cells.total:GetText() } end
  end
  return out`);
// The index of the shown row of an item in the bag list.
const rowOf = (addon, id) => addon.eval(`for i, r in ipairs(${TABLE}.rows) do if r:IsShown() and r.item.id == ${id} then return i end end return 0`);
// The SearchForItemKeys questions sent, as the item IDs each asked about.
const refreshQuestions = (addon) => {
  const list = addon.eval(`local out = {}
    for _, q in ipairs(__wfgWorld.ah.queries) do
      if q.fn == "SearchForItemKeys" and #q.args[1] > 1 then
        local ids = {} for i, k in ipairs(q.args[1]) do ids[i] = k.itemID end
        out[#out + 1] = ids
      end
    end
    return out`);
  return Array.isArray(list) ? list : [];
};
// The tooltip's lines, as their texts.
const tipLines = (addon) => addon.eval("local out = {} for i, l in ipairs(GameTooltip.__lines or {}) do out[i] = l.text end return out");

// Refresh prices --------------------------------------------------------------------------------------

// TEST-ONLY: 24 more commodities in bag 4, an item on a shopping list and one on Keep stocked: 30 items to ask about.
const MANY = `__wfgWorld.bagSizes[4] = 24
  for i = 1, 24 do
    __wfgWorld.items[7000 + i] = { name = "TEST-ONLY Herb " .. i, icon = "TEST-ONLY-HERB", commodity = true }
    __wfgWorld.bags[4][i] = { itemID = 7000 + i, count = 2 }
  end
  __wfgWorld.items[8001] = { name = "TEST-ONLY Listed Ore", icon = "TEST-ONLY-ORE", commodity = true }
  __wfgWorld.items[8002] = { name = "TEST-ONLY Stocked Arrow", icon = "TEST-ONLY-ARROW", commodity = true }
  VanguardCharDB.stockList = { [8002] = 200 }`;

it("Refresh prices asks about the bags, the lists, Keep stocked and your auctions in batches, one question at a time, and the list takes the fresh prices", () => {
  const addon = atBench(MANY);
  addon.eval(`VanguardDB.ah.lists.Ore = { 8001 }
    __wfgWorld.ah.owned = { { auctionID = 1, itemKey = { itemID = 2589 }, status = 0, quantity = 5, buyoutAmount = 300 } }
    ${HELPER}.owned = ${HELPER}.ReadOwned()`);
  expect(addon.eval(`return ${HELPER}.RefreshIDs()`).length, "the 28 bag offers, the listed ore and the stocked arrows; the linen of your auction is in the bags").toBe(30);
  addon.click(`${BAGS_CARD}.refresh`);
  expect(refreshQuestions(addon).map((q) => q.length), "the first question of 20 item keys goes at once").toEqual([20]);
  expect(addon.eval(`local b = ${BAGS_CARD}.refresh return { b.text:GetText(), b:IsEnabled() }`), "the button shows how far it is, and is off").toEqual(["Refreshing 0 of 2...", false]);
  addon.eval(`${HELPER}.Refresh()`);
  expect(refreshQuestions(addon).length, "a second press while one runs asks nothing").toBe(1);
  addon.eval(`__wfgWorld.ah.browse = { { itemKey = { itemID = 2589, itemLevel = 0, itemSuffix = 0 }, minPrice = 400, totalQuantity = 60, containsOwnerItem = false } }`);
  addon.fire("AUCTION_HOUSE_BROWSE_RESULTS_UPDATED");
  expect(addon.eval(`return ${BAGS_CARD}.refresh.text:GetText()`), "one answered").toBe("Refreshing 1 of 2...");
  addon.advance(1.1);
  expect(refreshQuestions(addon).map((q) => q.length), "the second question, a second later").toEqual([20, 10]);
  addon.eval("__wfgWorld.ah.browse = {}");
  addon.fire("AUCTION_HOUSE_BROWSE_RESULTS_UPDATED");
  expect(chatHas(addon, /Prices refreshed: 1 of 30 items have a price now\./), "chat says it is done, counting only the items that got a price").toBe(true);
  expect(addon.eval(`local b = ${BAGS_CARD}.refresh return { b.text:GetText(), b:IsEnabled() }`)).toEqual(["Refresh prices", true]);
  expect(rows(addon).find((r) => r[0] === 2589).slice(3), "the linen at the price seen now (4s), less the silver rule, each and for all 45").toEqual(["3s 0c", "1g 35s"]);
  addon.hover(`${TABLE}.rows[${rowOf(addon, 2589)}]`);
  expect(tipLines(addon).at(-1), "the tooltip says where the price comes from").toBe("Cheapest, 0 min ago");
  addon.hover(`${BAGS_CARD}.refresh`);
  expect(tipLines(addon).at(-1), "the button's tooltip says when it last refreshed").toBe("Refreshed 0 min ago");
  expect(errors(addon)).toEqual([]);
});

it("Refresh prices says when there is nothing to ask about, asks nothing with the house closed, and a question the house never answers gives up", () => {
  const addon = loggedIn("");
  addon.world.openAuctionHouse();
  addon.update(0);
  addon.click(`${HELPER}.tabs[2]`);
  addon.hover(`${BAGS_CARD}.refresh`);
  expect(tipLines(addon).length, "the button's tooltip before any refresh: what it does").toBe(2);
  addon.click(`${BAGS_CARD}.refresh`);
  expect(chatHas(addon, /Nothing to refresh: no items in your bags, lists, Keep stocked or auctions\./), "nothing to ask about").toBe(true);
  addon.eval(`__wfgWorld.items[2589].commodity = true __wfgWorld.bags[0][1] = { itemID = 2589, count = 5 }`);
  addon.click(`${BAGS_CARD}.refresh`);
  addon.advance(2.1);
  expect([chatHas(addon, /Prices refreshed: 0 of 1 items have a price now\./), addon.eval(`return ${HELPER}.refresh == nil`)], "the question gave up after the fallback wait, and the refresh ended").toEqual([true, true]);
  addon.click(`${BAGS_CARD}.refresh`);
  addon.world.closeAuctionHouse();
  expect(addon.eval(`return ${HELPER}.refresh == nil`), "closing the house ends a refresh").toBe(true);
  addon.eval(`${HELPER}.Refresh()`);
  expect(refreshQuestions(addon).length, "nothing asked with the house closed").toBe(0);
  expect(errors(addon)).toEqual([]);
});

it("a refresh question waits while an item opened in the game's own list shows there", () => {
  const addon = atBench();
  addon.eval(`${HELPER}.heldForGame = true ${HELPER}.Refresh()`);
  expect(refreshQuestions(addon).length + addon.eval("local n = 0 for _, q in ipairs(__wfgWorld.ah.queries) do if q.fn == 'SearchForItemKeys' then n = n + 1 end end return n"), "held").toBe(0);
  addon.eval(`${HELPER}.ReleaseHeld()`);
  expect(addon.eval("local n = 0 for _, q in ipairs(__wfgWorld.ah.queries) do if q.fn == 'SearchForItemKeys' then n = n + 1 end end return n"), "sent once the player leaves that list").toBe(1);
});

// Price the bag ---------------------------------------------------------------------------------------

// TEST-ONLY ledger: the blade came back unsold, linen sold once before, potions were bought at 2s each.
const LEDGER = `local AL, now = ns.AuctionLedger, ns.AuctionPrices.Now()
  AL.Note({ kind = "sold", id = 2589, name = "Linen Cloth", qty = 10, amount = 1000, t = now - 300 })
  AL.Note({ kind = "expired", id = 9999, name = "TEST-ONLY Blade", qty = 1, t = now - 200 })
  AL.Note({ kind = "bought", name = "TEST-ONLY Potion", qty = 10, amount = 2000, t = now - 100 })`;

it("Price the bag: each row's price each and total, the ledger's note, the quality colour, and what came back unsold first", () => {
  const addon = atBench();
  addon.eval(`${LEDGER} ${HELPER}.PaintBags()`);
  expect(rows(addon), "the blade first (it came back unsold), then by total; the potions under what you paid; the trinket has no price").toEqual([
    [9999, "TEST-ONLY Blade x 1", "came back unsold", "49s 0c", "49s 0c"],
    [2589, "Linen Cloth x 45", "sold 1 of 1", "1s 0c", "45s 0c"],
    [6666, "TEST-ONLY Potion x 20", "under your cost", "50c", "10s 0c"],
    [7777, "TEST-ONLY Trinket x 1", "", "no price", ""],
  ]);
  const [blade, linen] = [rowOf(addon, 9999), rowOf(addon, 2589)];
  expect(addon.eval(`return { ${TABLE}.rows[${blade}].name:GetTextColor() }`).slice(0, 3), "the rare blade in the game's rare colour").toEqual(addon.eval("return { C_Item.GetItemQualityColor(3) }").slice(0, 3));
  expect(addon.eval(`return { ${TABLE}.rows[${linen}].name:GetTextColor() }`).slice(0, 3), "common linen in the theme's text").toEqual(addon.eval('return { ns.Theme.RGB("text") }').slice(0, 3));
  expect(addon.eval(`return { ${TABLE}.rows[3].cells.note:GetTextColor() }`).slice(0, 3), "under what you paid in the warning colour").toEqual(addon.eval('return { ns.Theme.RGB("warn") }').slice(0, 3));
  expect(addon.eval(`return ${TABLE}.foot:GetText()`), "all four ticked, and what they bring after the 5% cut").toBe("4 ticked · about 98s 80c after the cut");
  addon.hover(`${TABLE}.rows[4]`);
  expect(tipLines(addon).at(-1), "the trinket's tooltip: no price known").toBe("No price known");
  addon.hover(`${TABLE}.rows[${linen}]`);
  expect(tipLines(addon).at(-1), "the linen's: the 7-day low").toBe("7-day low");
  addon.hover(null);
  expect(errors(addon)).toEqual([]);
});

it("ticks: a row taken off is left out of the run and of the total, all off turns Posting run off, and the next visit ticks them all again", () => {
  const addon = atBench();
  const linen = rowOf(addon, 2589);
  addon.click(`${TABLE}.rows[${linen}].tick`);
  expect(addon.eval(`return { ${TABLE}.rows[${linen}].tick.mark:IsShown(), ${TABLE}.foot:GetText() }`), "the linen's check gone, the total without it").toEqual([false, "3 ticked · about 56s 5c after the cut"]);
  addon.click(`${BAGS_CARD}.run`);
  expect(addon.eval(`local out = {} for i, e in ipairs(${HELPER}.run.queue) do out[i] = e.id end return out`), "the run walks the ticked rows only").toEqual([9999, 6666, 7777]);
  expect(addon.eval(`return { ${TABLE}.rows[1].tick:IsEnabled(), ${TABLE}.foot:GetText() }`), "ticks hold still during a run, and the card has the run's line").toEqual([false, ""]);
  addon.click(`${HELPER}.sellCard.stop`);
  expect(addon.eval(`${HELPER}.ToggleTick({ key = "u:4242:0:0", id = 4242 }) return ${HELPER}.Ticked({ key = "c:4242", id = 4242 })`), "an untick holds when the game later says the item's kind").toBe(false);
  for (const id of [9999, 6666, 7777]) addon.click(`${TABLE}.rows[${rowOf(addon, id)}].tick`);
  expect(addon.eval(`return { ${BAGS_CARD}.run:IsEnabled(), ${TABLE}.foot:GetText() }`), "nothing ticked: Posting run is off").toEqual([false, "0 ticked · about 0c after the cut"]);
  addon.world.closeAuctionHouse();
  addon.world.openAuctionHouse();
  addon.update(0);
  addon.click(`${HELPER}.tabs[2]`);
  expect(addon.eval(`return ${TABLE}.foot:GetText()`), "a new visit: every row ticked again").toBe("4 ticked · about 98s 80c after the cut");
  expect(errors(addon)).toEqual([]);
});

it("during a run each row shows what became of it, the row on offer lit, and its tooltip says so", () => {
  const addon = atBench();
  addon.click(`${BAGS_CARD}.run`);
  const first = rowOf(addon, addon.eval(`return ${HELPER}.run.offer.id`));
  expect(addon.eval(`return ${TABLE}.rows[${first}].tick.mark:IsShown()`), "the offer's mark shows in its tick's place").toBe(true);
  addon.hover(`${TABLE}.rows[${first}]`);
  expect(tipLines(addon).at(-1), "the offer is next").toBe("Next");
  expect(errors(addon)).toEqual([]);
});

// The views -------------------------------------------------------------------------------------------

it("the Posting page's views: the bag list first, Up now and Your auctions one at a time in the same place, and the choice kept", () => {
  const addon = atBench();
  // Which views show: [bags, up now, your auctions].
  const shown = () => addon.eval(`local v = ${HELPER}.views return { v.bags:IsShown(), v.up:IsShown(), v.owned:IsShown() }`);
  expect(shown(), "the bag list first").toEqual([true, false, false]);
  addon.eval(`${HELPER}.viewSwitch.segments[2]:Click()`);
  expect(shown(), "Up now").toEqual([false, true, false]);
  addon.eval(`${HELPER}.ShowView("owned")`);
  expect([shown(), addon.eval(`return ${HELPER}.viewSwitch.get()`)], "your auctions, the switch says so").toEqual([[false, false, true], "owned"]);
  expect(errors(addon)).toEqual([]);
});

// Skip the bait ---------------------------------------------------------------------------------------

it("Skip the bait: one tiny cheap lot of a commodity does not set the price; the source line says how many units were skipped", () => {
  const addon = atBench(`__wfgWorld.ah.commodities[2589] = { { unitPrice = 10, quantity = 1 }, { unitPrice = 500, quantity = 40 }, { unitPrice = 600, quantity = 30 } }`);
  addon.click(`${TABLE}.rows[${rowOf(addon, 2589)}]`);
  addon.advance(1.1);
  addon.fire("COMMODITY_SEARCH_RESULTS_UPDATED", 2589);
  expect(addon.eval(`local c = ${CARD} return { c.lines[1].value:GetText(), c.lines[4].value:GetText(), c.source:GetText() }`), "cheapest now still says 10c; the price is 1 silver under 5s").toEqual(["10c", "4s 0c", "Cheapest real lot, 1 bait units skipped"]);
  expect(errors(addon)).toEqual([]);
});

it("Skip the bait's rule: real quantity is a share of the units read; cheap lots that add up to it are the price; an item's listings and no listing keep the cheapest", () => {
  const addon = atBench();
  // AH.PastBait for listings given as { unit, qty, own } triples.
  const past = (list, cheapest, commodity) => addon.eval(`local rows = {} for i, l in ipairs(${list}) do rows[i] = { unit = l[1], qty = l[2], own = l[3] } end
    return { ${HELPER}.PastBait(rows, ${cheapest}, ${commodity}) }`);
  expect(past("{ { 10, 1 }, { 20, 2 }, { 500, 100 } }", 10, true), "two tiny lots skipped").toEqual([500, 3]);
  expect(past("{ { 5, 50, true }, { 10, 1 }, { 500, 100 } }", 10, true), "your own lot is not counted").toEqual([500, 1]);
  expect(past("{ { 10, 2 }, { 11, 2 }, { 12, 2 }, { 500, 100 } }", 10, true), "cheap lots that add up to real quantity are the price").toEqual([10, 0]);
  expect(past("{ { 10, 1 }, { 20, 1 } }", 10, true), "no level holds real quantity: the cheapest").toEqual([10, 0]);
  expect(past("{ { 10, 1 }, { 500, 100 } }", 10, false), "an item's listings: the cheapest").toEqual([10, 0]);
  expect(past("{}", "nil", true), "no listing: nothing").toEqual({ 2: 0 });
});

// Ahead of you ----------------------------------------------------------------------------------------

it("Ahead of you: after Check undercuts each undercut auction says how many units are cheaper, and its Cancel says how far under yours", () => {
  const addon = atBench(`__wfgWorld.ah.owned = { { auctionID = 701, itemKey = { itemID = 2589, itemLevel = 0, itemSuffix = 0 }, status = 0, quantity = 5, buyoutAmount = 300 } }
    __wfgWorld.ah.commodities[2589] = { { unitPrice = 120, quantity = 7 }, { unitPrice = 250, quantity = 5 }, { unitPrice = 300, quantity = 5, containsOwnerItem = true, numOwnerItems = 5 } }`);
  addon.eval(`${HELPER}.ShowView("owned")`);
  addon.click(`${HELPER}.ownedCard.check`);
  addon.fire("OWNED_AUCTIONS_UPDATED");
  addon.advance(1.1);
  addon.fire("COMMODITY_SEARCH_RESULTS_UPDATED", 2589);
  expect(addon.eval(`return ${HELPER}.ownedCard.table.rows[1].cells.ahead:GetText()`), "12 units ahead").toBe("12 ahead");
  addon.hover(`${HELPER}.ownedCard.table.rows[1].cancel`);
  expect(tipLines(addon), "two listings, the cheapest 1s 80c under yours, numbers only").toEqual(["Cancel this auction", "Ahead of you: 12 units in 2 listings, the cheapest 1s 80c under yours", "Costs 0c"]);
  addon.world.closeAuctionHouse();
  expect(addon.eval(`return ${HELPER}.owned[1].ahead == nil`), "forgotten with the undercut marks when the house closes").toBe(true);
  expect(errors(addon)).toEqual([]);
});

// The seven-day strip ---------------------------------------------------------------------------------

it("the seven-day strip on the Sell card: a bar for each day with a low, today's in the accent, and each day's low on hover", () => {
  const addon = atBench();
  addon.eval(`local AP, now = ns.AuctionPrices, ns.AuctionPrices.Now()
    AP.House().prices[2589].days = {}
    AP.Record(2589, 400, now - 3 * 86400) AP.Record(2589, 300, now - 86400) AP.Record(2589, 200, now)`);
  addon.click(`${TABLE}.rows[${rowOf(addon, 2589)}]`);
  const bars = addon.eval(`local out = {} for i, b in ipairs(${CARD}.strip.bars) do out[i] = b:IsShown() and math.floor(b:GetHeight()) or 0 end return out`);
  expect([addon.eval(`return ${CARD}.strip:IsShown()`), bars.map((h) => h > 0)], "shown, with bars for 3 days ago, yesterday and today").toEqual([true, [false, false, false, true, false, true, true]]);
  expect(bars, "the dearer day the taller bar, the week's highest low as tall as the card's buttons").toEqual([0, 0, 0, 20, 0, 15, 10]);
  addon.hover(`${CARD}.strip`);
  expect(tipLines(addon), "newest first, a day with none says so").toEqual(["Lowest price each day (UTC days)", "today", "yesterday", "2 days ago", "3 days ago", "4 days ago", "5 days ago", "6 days ago"]);
  expect(addon.eval("return GameTooltip.__lines[2].right .. ' / ' .. GameTooltip.__lines[4].right"), "today's low and a day without one").toBe("2s 0c / not seen");
  addon.hover(null);
  addon.click(`${TABLE}.rows[${rowOf(addon, 7777)}]`);
  expect(addon.eval(`return ${CARD}.strip:IsShown()`), "an item with no low kept: no strip").toBe(false);
  expect(errors(addon)).toEqual([]);
});

// Small fixes ----------------------------------------------------------------------------------------

it("the scan line says 1 day ago, not 1 days ago", () => {
  const addon = atBench();
  addon.eval("local AP = ns.AuctionPrices AP.House().lastScan = AP.Now() - 90000");
  addon.click(`${HELPER}.tabs[1]`);
  addon.eval(`${HELPER}.PaintScan()`);
  expect(addon.eval(`return ${HELPER}.scanCard.last:GetText()`)).toMatch(/^Scanned 1 day ago · /);
});

it("Ledger: an item's header says what sells and the deposits it paid", () => {
  const addon = atBench();
  addon.eval(`local AL, now = ns.AuctionLedger, ns.AuctionPrices.Now()
    AL.Note({ kind = "posted", id = 2589, name = "Linen Cloth", qty = 10, amount = 30, t = now - 400 })
    AL.Note({ kind = "sold", id = 2589, name = "Linen Cloth", qty = 10, amount = 1000, t = now - 300 })
    AL.Note({ kind = "expired", id = 2589, name = "Linen Cloth", qty = 10, t = now - 200 })
    ${HELPER}.bookView = "item"`);
  addon.click(`${HELPER}.tabs[3]`);
  expect(addon.eval(`return ${HELPER}.bookPage.table.rows[1].name:GetText()`)).toBe("LINEN CLOTH · SOLD 1 OF 2 · DEPOSITS 30C");
});

it("the bag list's ledger facts join an item's ID-only and name-only records once one record names both", () => {
  const addon = atBench();
  expect(addon.eval(`local AL, now = ns.AuctionLedger, ns.AuctionPrices.Now()
    AL.Book().records = {}
    AL.Note({ kind = "expired", id = 2589, name = "Linen Cloth", qty = 10, t = now - 400 })
    for i = 1, 3 do AL.Note({ kind = "sold", name = "Linen Cloth", qty = 10, amount = 1000, t = now - 300 + i }) end
    AL.Note({ kind = "sold", id = 2589, qty = 10, amount = 1000, t = now - 100 })
    local f = AL.FactsFor(AL.Facts(), 2589) return { f.sold, f.expired, f.last }`)).toEqual([4, 1, "sold"]);
});

it("text fits: the bag list with its notes, ticks, footer and buttons, with every string a third longer", () => {
  const addon = createAddon({ textFit: true, savedVariables: SETUP_DONE });
  addon.eval(BAGS);
  addon.login();
  addon.eval(STORED);
  addon.eval(LEDGER);
  addon.world.openAuctionHouse();
  addon.update(0);
  addon.click(`${HELPER}.tabs[2]`);
  // An item's own name is the game's text, not a string of ours.
  const ours = (list) => list.filter((f) => !/Blade|Linen|Potion|Trinket/.test(f.text));
  expect(ours(addon.textFit(BAGS_CARD)).map((f) => `${f.kind}: ${f.text}`), "nothing cut, spilling or over another text").toEqual([]);
});
