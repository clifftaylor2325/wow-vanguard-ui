// auctionbags: the Posting page's bag view (Modules/AuctionBags.lua): what in the bags counts as sellable and how it is
// grouped and ordered, the click that puts an item on the card, and the Not for sale list (shown in the view's place, saved
// for the account, each entry removable), driven the way a player drives it.

import { expect, it } from "vitest";
import { createAddon } from "../lib/lua-harness.mjs";
import { SETUP_DONE, loggedIn } from "./helpers.mjs";

const HELPER = "ns.GetModule('AuctionHelper')";
const BAGS_CARD = `${HELPER}.bagsCard`;

// TEST-ONLY bags: 45 linen (a commodity) in three slots; three identical blades and one blade of another suffix (items);
// 20 potions (a commodity) with 15 kept; a grey item; a locked stack; a bound one the house won't take; an item on the
// Not for sale list; an item whose status is Unknown. Stored prices (the 7-day low) make the order: blades, linen, potions.
const BAGS = `__wfgWorld.items[2589].commodity = true
  __wfgWorld.items[9999] = { name = "TEST-ONLY Blade", icon = "TEST-ONLY-BLADE", level = 25, suffix = 7 }
  __wfgWorld.items[9998] = { name = "TEST-ONLY Cloak", icon = "TEST-ONLY-CLOAK", level = 30 }
  __wfgWorld.items[6666] = { name = "TEST-ONLY Potion", icon = "TEST-ONLY-POTION", commodity = true }
  __wfgWorld.items[5555] = { name = "TEST-ONLY Grey Fang", icon = "TEST-ONLY-FANG", quality = 0 }
  __wfgWorld.items[4444] = { name = "TEST-ONLY Locked Ore", icon = "TEST-ONLY-ORE", commodity = true }
  __wfgWorld.items[3333] = { name = "TEST-ONLY Bound Ring", icon = "TEST-ONLY-RING", noAuction = true }
  __wfgWorld.items[2222] = { name = "TEST-ONLY Skipped Gem", icon = "TEST-ONLY-GEM", commodity = true }
  __wfgWorld.items[1111] = { name = "TEST-ONLY Slow Item", icon = "TEST-ONLY-SLOW", unknownStatus = true }
  __wfgWorld.bags[0][1] = { itemID = 2589, count = 20 }
  __wfgWorld.bags[1][1] = { itemID = 2589, count = 20 }
  __wfgWorld.bags[1][2] = { itemID = 2589, count = 5 }
  __wfgWorld.bags[0][2] = { itemID = 9999, count = 1 }
  __wfgWorld.bags[0][3] = { itemID = 9999, count = 1 }
  __wfgWorld.bags[0][4] = { itemID = 9999, count = 1 }
  __wfgWorld.bags[0][5] = { itemID = 9998, count = 1 }
  __wfgWorld.bags[2][1] = { itemID = 6666, count = 20 }
  __wfgWorld.bags[2][2] = { itemID = 5555, count = 1 }
  __wfgWorld.bags[2][3] = { itemID = 4444, count = 10, locked = true }
  __wfgWorld.bags[2][4] = { itemID = 3333, count = 1 }
  __wfgWorld.bags[2][5] = { itemID = 2222, count = 3 }
  __wfgWorld.bags[3][1] = { itemID = 1111, count = 1 }`;
const PRICES = `local AP = ns.AuctionPrices
  AP.Record(9999, 5000, AP.Now()) AP.Record(2589, 200, AP.Now()) AP.Record(6666, 50, AP.Now()) AP.Record(9998, 1, AP.Now())`;

// A logged-in addon at the TEST-ONLY house, on the Posting page.
function atBench(extra = "") {
  const addon = loggedIn(BAGS + extra);
  addon.eval(PRICES);
  addon.world.openAuctionHouse();
  addon.update(0);
  addon.click(`${HELPER}.tabs[2]`);
  return addon;
}

// The offers the bags make now, as "id x offered".
const offers = (addon) => addon.eval(`local out = {} for i, o in ipairs(${HELPER}.BagQueue()) do out[i] = o.id .. "x" .. o.offer end return out`);
// The bag view's cells: [name, "x count" or what the run made of it].
const rows = (addon) => addon.eval(`local out = {} for i, c in ipairs(${BAGS_CARD}.grid.cells) do if c:IsShown() then local e = c.item out[#out + 1] = { ${HELPER}.ItemName(e.id), e.state == "queued" and ("x " .. e.offer) or e.state } end end return out`);
// The caught errors' texts, so far.
const errors = (addon) => {
  const list = addon.eval("local out = {} for i, e in ipairs(ns.errors) do out[i] = e.text end return out");
  return Array.isArray(list) ? list : [];
};

it("sellable: the game's own test, not locked, not grey, not on the Not for sale list; one offer per commodity and per group of identical items, Unknown last", () => {
  const addon = atBench();
  addon.eval(`${HELPER}.SetNotForSale(2222, true)`);
  expect(offers(addon), "blades (3 identical, one offer), linen (all 45 in three stacks), potions, the other blade, the Unknown one last; no grey, locked, bound or not-for-sale item").toEqual(["9999x3", "2589x45", "6666x20", "9998x1", "1111x1"]);
  expect(errors(addon)).toEqual([]);
});

it("Keep stocked items are offered only above the count kept", () => {
  const addon = atBench();
  addon.eval("VanguardCharDB.stockList = { [6666] = 15, [2589] = 45 }");
  expect(offers(addon), "5 potions above the 15 kept; the linen all kept, so none").toEqual(["9999x3", "6666x5", "9998x1", "2222x3", "1111x1"]);
});

it("the bag view lists the offers with their counts, and a click puts the item on the card as a bag click does", () => {
  const addon = atBench();
  expect(rows(addon)[0], "the largest stored total first: three blades").toEqual(["TEST-ONLY Blade", "x 3"]);
  expect(addon.eval(`return ${BAGS_CARD}.count:GetText()`), "the heading counts the offers").toBe(String(offers(addon).length));
  addon.click(`${BAGS_CARD}.grid.cells[2]`);
  expect(addon.eval(`local s = ${HELPER}.sell return { s.id, s.qty, s.commodity }`), "the linen is on the card with all 45").toEqual([2589, 45, true]);
  expect(addon.eval(`return ${HELPER}.run == nil`), "no run was started by a click").toBe(true);
});

it("the bag view repaints when the bags change", () => {
  const addon = atBench();
  addon.eval("__wfgWorld.bags[0][2], __wfgWorld.bags[0][3], __wfgWorld.bags[0][4] = nil, nil, nil");
  addon.fire("BAG_UPDATE_DELAYED");
  expect(rows(addon).map((r) => r[0]), "the blades are gone from the view").not.toContain("TEST-ONLY Blade");
});

// TEST-ONLY: 60 more items, each of its own kind, in bag 4, so the offers run past the view's rows.
const MANY = `__wfgWorld.bagSizes[4] = 60
  for i = 1, 60 do
    __wfgWorld.items[7000 + i] = { name = "TEST-ONLY Trinket " .. i, icon = "TEST-ONLY-TRINKET" }
    __wfgWorld.bags[4][i] = { itemID = 7000 + i, count = 1 }
  end`;

it("the wheel over the bag view scrolls it a row at a time, and never past its first or last row", () => {
  const addon = atBench(MANY);
  // The item in the view's first cell.
  const first = () => addon.eval(`return ${BAGS_CARD}.grid.cells[1].item.id`);
  // The view's scroll offset, in rows.
  const offset = () => addon.eval(`return ${BAGS_CARD}.grid.offset`);
  // One turn of the wheel over the view (negative: down).
  const wheel = (delta) => addon.eval(`local g = ${BAGS_CARD}.grid g.__scripts.OnMouseWheel(g, ${delta})`);
  const top = first();
  wheel(-1);
  expect(offset(), "down one row").toBe(1);
  expect(first(), "the first cell shows the fourth offer").toBe(addon.eval(`return ${HELPER}.BagQueue()[4].id`));
  wheel(1);
  wheel(1);
  expect([offset(), first()], "up past the top stays on the first row").toEqual([0, top]);
  for (let i = 0; i < 40; i += 1) wheel(-1);
  const last = addon.eval(`local g = ${BAGS_CARD}.grid return math.ceil(#g.items / 3) - g.rows`);
  expect(offset(), "down past the end stops on the last row").toBe(last);
  expect(errors(addon)).toEqual([]);
});

it("the Not for sale list shows in the bag view's place, is saved for the account, and each entry can be removed", () => {
  const addon = atBench();
  addon.eval(`${HELPER}.SetNotForSale(9999, true) ${HELPER}.SetNotForSale(2222, true) ${HELPER}.PaintBags()`);
  expect(addon.eval(`return ${BAGS_CARD}.toggle.text:GetText()`), "the toggle names the list's size").toBe("Not for sale (2)");
  expect(rows(addon).map((r) => r[0]), "the offers without them").not.toContain("TEST-ONLY Blade");
  addon.click(`${BAGS_CARD}.toggle`);
  expect([addon.eval(`return ${BAGS_CARD}.toggle.text:GetText()`), rows(addon).map((r) => r[0])], "the list in the view's place, sorted by item ID, no count or mark").toEqual(["Bags", ["TEST-ONLY Skipped Gem", "TEST-ONLY Blade"]]);
  expect(addon.eval("return VanguardDB.ah.notForSale[9999] == true and VanguardDB.ah.notForSale[2222] == true"), "kept for the account").toBe(true);
  addon.hover(`${BAGS_CARD}.grid.cells[2]`);
  expect(addon.eval("return { GameTooltip:IsShown(), GameTooltip.__lines and #GameTooltip.__lines or 0 }")[0], "a tooltip names the entry").toBe(true);
  addon.click(`${BAGS_CARD}.grid.cells[2]`);
  expect(addon.eval(`return { ${HELPER}.IsNotForSale(9999), ${HELPER}.IsNotForSale(2222), ${BAGS_CARD}.grid.cells[2]:IsShown() }`), "a click removes the blade: it is offered again; the gem stays").toEqual([false, true, false]);
  addon.click(`${BAGS_CARD}.grid.cells[1]`);
  expect(addon.eval(`return ${BAGS_CARD}.status:GetText()`), "an empty list says so").toBe("Nothing is on the Not for sale list.");
  addon.click(`${BAGS_CARD}.toggle`);
  expect(rows(addon).map((r) => r[0]), "back to the bags, with both again").toContain("TEST-ONLY Skipped Gem");
});

it("a damaged saved Not for sale list is replaced by an empty one, and closing the house puts the view back on the bags", () => {
  const addon = atBench();
  addon.eval("VanguardDB.ah.notForSale = 5");
  expect(addon.eval(`return next(${HELPER}.NotForSale()) == nil`)).toBe(true);
  addon.click(`${BAGS_CARD}.toggle`);
  addon.world.closeAuctionHouse();
  expect(addon.eval(`return ${HELPER}.showNotForSale == nil`), "the list view is not kept").toBe(true);
});

it("text fits: the bag view, its toggle and both of its views, with every string a third longer", () => {
  const addon = createAddon({ textFit: true, savedVariables: SETUP_DONE });
  addon.eval(BAGS);
  addon.login();
  addon.eval(PRICES);
  addon.world.openAuctionHouse();
  addon.update(0);
  addon.click(`${HELPER}.tabs[2]`);
  // An item's own name is the game's text, not a string of ours, and is cut with an ellipsis in a narrow column as it is in every table.
  const ours = (list) => list.filter((f) => !/Blade|Linen|Potion|Cloak|Gem|Slow/.test(f.text));
  const findings = ours(addon.textFit(BAGS_CARD));
  addon.eval(`${HELPER}.SetNotForSale(9999, true) ${HELPER}.ToggleNotForSale()`);
  findings.push(...ours(addon.textFit(BAGS_CARD)));
  expect(findings.map((f) => `${f.kind}: ${f.text}`), "nothing cut, spilling or over another text").toEqual([]);
});
