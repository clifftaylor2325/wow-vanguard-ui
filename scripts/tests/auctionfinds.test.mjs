// auctionfinds: the Auction helper's Vendor finds entry (Modules/AuctionFinds.lua): limited-stock items at merchants
// Vendor memory remembers that fetch more at auction than they cost, at the TEST-ONLY auction house.

import { expect, it } from "vitest";
import { isTok, loggedIn } from "./helpers.mjs";

// TEST-ONLY: a wall clock, items, and merchants Vendor memory remembers: bread (10c each at Thomas Miller, in limited
// stock, last in stock two days ago), cloth at two merchants (20c and 12.5c each), a pouch dearer than its price after
// the cut, water in unlimited stock, and a kit priced at a merchant but never at auction.
const FINDS_ENV = `
  __now = 1790000000
  time = function() return __now end
  local items = __wfgWorld.items
  items[4540] = { name = "TEST-ONLY Bread" }
  items[4541] = { name = "TEST-ONLY Pouch" }
  items[4542] = { name = "TEST-ONLY Kit" }
  local function at(name, p, si) return { n = name, z = "Elwynn Forest", s = "Goldshire", t = __now, l = true, p = p, si = si } end
  VanguardDB.vendors = { count = 5, items = {
    [4540] = { at("Thomas Miller", 10, __now - 2 * 86400) },
    [2589] = { at("Ada", 20, __now), at("Thane", 12.5) },
    [4541] = { at("Thomas Miller", 50, __now) },
    [159] = { { n = "Thomas Miller", z = "Elwynn Forest", t = __now } },
    [4542] = { at("Thomas Miller", 1, __now) },
  } }
`;
const HELPER = "ns.GetModule('AuctionHelper')";
const TABLE = `${HELPER}.shopCard.body.table`;

// A logged-in addon at the TEST-ONLY auction house, with your own prices recorded (item ID -> copper).
function atHouse(prices = { 4540: 100, 2589: 60, 4541: 52, 159: 500 }, savedVariables = "") {
  const addon = loggedIn(FINDS_ENV, { savedVariables });
  addon.world.openAuctionHouse();
  addon.update(0);
  for (const [id, copper] of Object.entries(prices)) addon.eval(`ns.AuctionPrices.Record(${id}, ${copper}, __now)`);
  return addon;
}
// Shows the Vendor finds entry on the card.
const pickFinds = (addon) => addon.eval(`${HELPER}.PickEntry(${HELPER}.FINDS)`);
// Row i: [shown, item, margin, price, merchant, in stock].
const row = (addon, i) => addon.eval(`local r = ${TABLE}.rows[${i}]
  return { r:IsShown(), r.name:GetText() or false, r.cells.margin:GetText() or false, r.cells.cost:GetText() or false, r.cells.where:GetText() or false, r.cells.seen:GetText() or false }`);
// Copper as the card writes money.
const money = (addon, copper) => addon.eval(`return ns.AuctionPrices.Money(${copper})`);
// The pane's entries after Search, as [name, count].
const pane = (addon) => addon.eval(`local c = {} for _, e in ipairs(${HELPER}.PaneEntries()) do if e.key ~= ${HELPER}.SEARCH then c[#c + 1] = { e.name, e.count or false } end end return c`);

it("vendor finds: limited-stock items whose price after the cut beats the merchant's, the best margin first", () => {
  const addon = atHouse();
  expect(pane(addon), "the entry sits after Deals, with its count").toEqual([["Deals", 0], ["Vendor finds", 2], ["Upgrades", 0]]);
  pickFinds(addon);
  expect(addon.eval(`return { ${HELPER}.shopCard.title:GetText(), ${HELPER}.shopCard.progress:GetText(), ${TABLE}.status:GetText() }`)).toEqual(["Vendor finds", "2 found", ""]);
  // Bread: 100c less the 5c cut is 95c, less 10c each: 85c. Cloth: 60c less 3c is 57c, less 12.5c at Thane (the cheaper): 44c.
  expect([row(addon, 1), row(addon, 2)]).toEqual([
    [true, "TEST-ONLY Bread", money(addon, 85), money(addon, 10), "Thomas Miller (Elwynn Forest, Goldshire)", "2 days ago"],
    [true, "Linen Cloth", money(addon, 44), money(addon, 12), "Thane (Elwynn Forest, Goldshire)", "not seen"],
  ]);
  expect(row(addon, 3)[0], "the pouch (49c after the cut, 50c each), water (unlimited) and the kit (no auction price) are not finds").toBe(false);
  expect(addon.eval(`local c = ${TABLE}.rows[1].cells.where return { c:GetWidth(), c:CanWordWrap() }`), "the merchant column keeps a long name and place to its width, on one line").toEqual([140 - addon.eval("return ns.Theme.SPACE.tight"), false]);
  const color = addon.eval(`return ${TABLE}.rows[1].cells.margin.__textColor`);
  expect(isTok(addon, color, "good"), "the margin in the good colour").toBe(true);
});

it("vendor finds: Deals shown after it gets its cells back unbounded", () => {
  const addon = atHouse();
  pickFinds(addon);
  addon.eval(`${HELPER}.PickEntry(${HELPER}.DEALS)`);
  expect(addon.eval(`local c = ${TABLE}.rows[1].cells[3] return { c:GetWidth() == c:GetStringWidth(), c:CanWordWrap() }`), "as wide as its text, wrapping as before").toEqual([true, true]);
});

it("vendor finds: the empty entry says it fills as you visit merchants", () => {
  const addon = atHouse({});
  pickFinds(addon);
  expect(addon.eval(`return { ${HELPER}.shopCard.progress:GetText(), ${TABLE}.status:GetText() }`)).toEqual(["", "None yet: it fills as you visit merchants with items in limited stock that sell for more here."]);
});

it("vendor finds: a row's tooltip says what it costs and brings, and a click shows the item in the game's list", () => {
  const addon = atHouse();
  pickFinds(addon);
  addon.hover(`${TABLE}.rows[1]`);
  const lines = addon.eval("local out = {} for i, l in ipairs(GameTooltip.__lines) do out[i] = l.text end return out");
  expect(lines).toEqual(["TEST-ONLY Bread", "Sold by Thomas Miller (Elwynn Forest, Goldshire)", `Merchant price: ${money(addon, 10)} each`,
    `Your price: ${money(addon, 100)} each, ${money(addon, 95)} after the cut`, "Last seen in stock: 2 days ago", "Click to show it in the auction house's list."]);
  addon.eval(`${HELPER}.OpenInGame = function(key) __opened = key.itemID end`);
  addon.click(`${TABLE}.rows[1]`);
  expect(addon.eval("return __opened")).toBe(4540);
});

it("vendor finds: the Deals switch takes the entry away with Deals", () => {
  const addon = atHouse(undefined, "VanguardDB.profiles = { Default = { AuctionHelper = { deals = false } } }");
  expect(pane(addon), "neither Deals nor Vendor finds").toEqual([["Upgrades", 0]]);
});

it("vendor finds: two finds with the same margin go by item ID", () => {
  const addon = atHouse();
  addon.eval(`VanguardDB.vendors.items[4543] = { { n = "Ada", z = "Goldshire", t = __now, l = true, p = 10 } }
    ns.AuctionPrices.Record(4543, 100, __now)`);
  expect(addon.eval(`local out = {} for i, f in ipairs(${HELPER}.VendorFinds()) do out[i] = f.id end return out`)).toEqual([4540, 4543, 2589]);
});
