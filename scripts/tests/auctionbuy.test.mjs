// auctionbuy: the Auction helper's buying (Modules/AuctionBuy.lua), B6 of the workbench plan (docs/design/AUCTION-HOUSE.md,
// D4), driven at the TEST-ONLY auction house with the purchase model (world.ah.buying in scripts/lib/wow-world.lua): two
// presses for everything, buyout only and never a bid, an item picked on its listing and a commodity by quantity with the
// house's quote, a listing gone or a quote that moved refused, the max price as a cap, Buy next down the Restock list,
// and nothing bought in a fight or from an event or a timer.

import { expect, it } from "vitest";
import { chatHas, loggedIn, setCombat } from "./helpers.mjs";
import { createAddon } from "../lib/lua-harness.mjs";
import { SETUP_DONE } from "./helpers.mjs";

const HELPER = "ns.GetModule('AuctionHelper')";
const VIEW = `${HELPER}.shopCard.view`;
const STRIP = `${HELPER}.shopCard.buy`;
const LISTS = `${HELPER}.shopCard.body.table`;

// TEST-ONLY: a wall clock (a warrior: no class reagents, so only Keep stocked is short); Strange Dust (a commodity, 3 in the bags and 20 on Keep stocked: 17 short), Dust of Ages (a commodity
// nobody asked to stock), and a blade (an item, 2 on Keep stocked) with three listings, the third one yours.
const ENV = `
  __now = 1790000000
  time = function() return __now end
  local W = __wfgWorld
  W.items[10940] = { name = "Strange Dust", icon = "TEST-ONLY-DUST", commodity = true }
  W.items[10941] = { name = "Dust of Ages", icon = "TEST-ONLY-AGES", commodity = true }
  W.items[9999] = { name = "TEST-ONLY Blade", icon = "TEST-ONLY-BLADE" }
  W.ah.buying = true
  local function dust(id, unit, qty) return { auctionID = id, unitPrice = unit, quantity = qty, numOwnerItems = 0, timeLeftSeconds = 3600, containsOwnerItem = false } end
  W.ah.commodities[10940] = { dust(1, 100, 5), dust(2, 120, 10), dust(3, 300, 50) }
  W.ah.commodities[10941] = { dust(4, 50, 8), dust(5, 60, 100) }
  local function blade(id, buyout, qty, mine) return { auctionID = id, buyoutAmount = buyout, quantity = qty, timeLeft = 2, containsOwnerItem = mine == true } end
  W.ah.items[9999] = { blade(501, 400, 1), blade(502, 900, 2), blade(503, 100, 1, true) }
  local bag = W.bags[0]
  bag[#bag + 1] = { itemID = 10940, count = 3 }
`;

// A logged-in addon at the house with the stock list set (17 dust and 2 blades short); `extra` Lua runs before login.
function atHouse(extra = "") {
  const addon = loggedIn(ENV + extra);
  addon.world.setUnit("player", { class: "WARRIOR", level: 60 });
  addon.slash("stock 10940 20");
  addon.slash("stock 9999 2");
  addon.world.openAuctionHouse();
  addon.update(0);
  addon.advance(2);
  return addon;
}
// Opens an item's listings and lets the house answer, as its search does (a commodity's event or an item's).
function openView(addon, id, commodity, maxPrice = "nil") {
  addon.advance(2);
  addon.eval(`local AH = ${HELPER} AH.OpenListings(C_AuctionHouse.MakeItemKey(${id}), { maxPrice = ${maxPrice} })`);
  addon.update(0.01);
  if (commodity) addon.fire("COMMODITY_SEARCH_RESULTS_UPDATED", id);
  else addon.fire("ITEM_SEARCH_RESULTS_UPDATED", { itemID: id });
  addon.update(0.01);
}
// The strip: [line, Buy shown, Confirm shown, Cancel shown, quantity shown, the quantity typed].
const strip = (addon) => addon.eval(`local s = ${STRIP}
  return { s.line:GetText() or "", s.go:IsShown(), s.confirm:IsShown(), s.cancel:IsShown(), s.qty:IsShown(), s.qty:GetText() }`);
// An array from a Lua list (an empty Lua table comes back as an object).
const list = (value) => (Array.isArray(value) ? value : []);
// The restricted calls so far, as [fn, clicked, first argument, second argument].
const calls = (addon) => list(addon.eval(`local out = {}
  for i, r in ipairs(__wfgWorld.ah.restricted) do out[i] = { r.fn, r.clicked, r.args[1], r.args[2] } end
  return out`));
// The queries sent, as the function names.
const queries = (addon) => list(addon.eval(`local out = {} for i, q in ipairs(__wfgWorld.ah.queries) do out[i] = q.fn end return out`));
// The view's row i Buy button: [shown, enabled].
const rowBuy = (addon, i) => addon.eval(`local b = ${VIEW}.table.rows[${i}].buy return { b:IsShown(), b:IsEnabled() }`);
// What the house sold, as [fn, id, amount or quantity, total].
const bought = (addon) => list(addon.eval(`local out = {} for i, b in ipairs(__wfgWorld.ah.bought) do out[i] = { b.fn, b.id, b.amount or b.quantity, b.total or false } end return out`));
const press = (addon, path) => { addon.click(path); addon.update(0.01); };

// Items -------------------------------------------------------------------------------------------------

it("an item listing: Buy picks it (no call), the confirm names item, quantity and total, and a second press buys it at its buyout", () => {
  const addon = atHouse();
  openView(addon, 9999, false);
  expect([rowBuy(addon, 1)[0], rowBuy(addon, 2), rowBuy(addon, 3)], "yours (the cheapest) has no Buy; the others have").toEqual([false, [true, true], [true, true]]);
  press(addon, `${VIEW}.table.rows[2].buy`);
  expect([calls(addon), strip(addon)], "one press: an offer to confirm, no purchase call").toEqual([[], ["Buy 1 x TEST-ONLY Blade for 4s 0c?", false, true, true, false, "2"]]);
  press(addon, `${STRIP}.confirm`);
  expect(calls(addon), "two presses: PlaceBid at the buyout, from a click").toEqual([["PlaceBid", true, 501, 400]]);
  expect([bought(addon), chatHas(addon, /Bought 1 x TEST-ONLY Blade for 4s 0c\./), strip(addon)[0]], "the house sold it; chat says so; the next blade costs more each, so Keep buying says it stops").toEqual([[["PlaceBid", 501, 400, false]], true, "Keep buying stopped: the next one costs more each than the first, so its Buy takes two presses again."]);
});

it("a stack is bought whole, its total shown, and the results are searched again after the buy", () => {
  const addon = atHouse();
  openView(addon, 9999, false);
  const before = queries(addon).length;
  press(addon, `${VIEW}.table.rows[3].buy`);
  expect(strip(addon)[0], "two in the stack: the whole buyout").toBe("Buy 2 x TEST-ONLY Blade for 9s 0c?");
  press(addon, `${STRIP}.confirm`);
  addon.advance(2);
  expect(queries(addon).slice(before).includes("SendSearchQuery"), "the listings are asked for again").toBe(true);
  addon.fire("ITEM_SEARCH_RESULTS_UPDATED", { itemID: 9999 });
  expect(addon.eval(`return #${VIEW}.table.items`), "the bought listing is gone from the view").toBe(2);
});

it("never a bid: every PlaceBid is a buyout, at the listing's own buyout amount, and nothing else buys", () => {
  const addon = atHouse();
  openView(addon, 9999, false);
  press(addon, `${VIEW}.table.rows[2].buy`);
  press(addon, `${STRIP}.confirm`);
  openView(addon, 9999, false);
  press(addon, `${VIEW}.table.rows[2].buy`);
  press(addon, `${STRIP}.confirm`);
  const fns = calls(addon).map((c) => c[0]);
  expect([fns, calls(addon).map((c) => c[3])], "PlaceBid only, at 400 then 900").toEqual([["PlaceBid", "PlaceBid"], [400, 900]]);
});

it("no purchase without two presses: Cancel, Back, another item and a stray Confirm buy nothing", () => {
  const addon = atHouse();
  openView(addon, 9999, false);
  addon.eval(`${HELPER}.PressConfirm()`);
  press(addon, `${VIEW}.table.rows[2].buy`);
  press(addon, `${STRIP}.cancel`);
  addon.eval(`${HELPER}.PressConfirm()`);
  press(addon, `${VIEW}.table.rows[2].buy`);
  press(addon, `${VIEW}.back`);
  addon.eval(`${HELPER}.PressConfirm()`);
  expect([calls(addon), strip(addon)[0], addon.eval(`return ${HELPER}.buy == nil`)], "no call, no offer").toEqual([[], "", true]);
});

it("a listing gone at the press refuses with a sentence, buys nothing and reads the results again", () => {
  const addon = atHouse();
  openView(addon, 9999, false);
  press(addon, `${VIEW}.table.rows[2].buy`);
  addon.eval("table.remove(__wfgWorld.ah.items[9999], 1)");
  const before = queries(addon).length;
  press(addon, `${STRIP}.confirm`);
  addon.advance(2);
  expect([calls(addon), strip(addon)[0], queries(addon).length > before], "no PlaceBid; the sentence; a new search").toEqual([[], "That listing has changed or is gone. The results are read again.", true]);
});

it("a listing whose buyout changed under the pick refuses too", () => {
  const addon = atHouse();
  openView(addon, 9999, false);
  press(addon, `${VIEW}.table.rows[2].buy`);
  addon.eval("__wfgWorld.ah.items[9999][1].buyoutAmount = 500");
  press(addon, `${STRIP}.confirm`);
  expect([calls(addon), chatHas(addon, /That listing has changed or is gone/)], "refused, said in chat").toEqual([[], true]);
});

it("an error from the house after the press ends the buy, named", () => {
  const addon = atHouse();
  addon.eval("__wfgWorld.ah.noAnswer = true");
  openView(addon, 9999, false);
  press(addon, `${VIEW}.table.rows[2].buy`);
  press(addon, `${STRIP}.confirm`);
  expect(strip(addon)[0], "sent, waiting").toBe("Buying...");
  addon.fire("AUCTION_HOUSE_SHOW_ERROR", 4);
  expect([strip(addon)[0], chatHas(addon, /Nothing was bought: the auction house sent error 4 \(ItemNotFound\)\./)], "ended, named on the strip and in chat").toEqual(["Nothing was bought: the auction house sent error 4 (ItemNotFound).", true]);
});

it("a purchase the house does not answer ends after the wait, telling the player to look at the game's list", () => {
  const addon = atHouse();
  addon.eval("__wfgWorld.ah.noAnswer = true");
  openView(addon, 9999, false);
  press(addon, `${VIEW}.table.rows[2].buy`);
  press(addon, `${STRIP}.confirm`);
  addon.advance(11);
  expect([strip(addon)[0], chatHas(addon, /The auction house has not answered/)], "the sentence, the offer gone").toEqual(["The auction house has not answered. Look at the game's own list before buying again.", true]);
});

it("H75-v-2: no search goes out while a purchase is sent, so a dropped message is never read as the purchase's; the queue goes on after", () => {
  const addon = atHouse();
  openView(addon, 9999, false);
  addon.eval("__wfgWorld.ah.noAnswer = true");
  press(addon, `${VIEW}.table.rows[2].buy`);
  press(addon, `${STRIP}.confirm`);
  const before = queries(addon).length;
  addon.advance(2);
  addon.eval(`${HELPER}.Queue({ owned = true })`);
  addon.update(0.01);
  expect(queries(addon).slice(before), "the search waits for the purchase's answer").toEqual([]);
  addon.fire("AUCTION_HOUSE_PURCHASE_COMPLETED", 501);
  addon.update(0.01);
  expect([chatHas(addon, /Bought 1 x TEST-ONLY Blade/), chatHas(addon, /Nothing was bought/)], "the purchase's own answer is read").toEqual([true, false]);
  addon.advance(2);
  expect(queries(addon).slice(before).includes("QueryOwnedAuctions"), "the waiting search is sent once the purchase is answered").toBe(true);
});

it("H75-v-2: no search goes out while a quote is asked for, and the queue goes on once it is quoted", () => {
  const addon = atHouse();
  openView(addon, 10940, true);
  addon.eval("__wfgWorld.ah.noAnswer = true");
  press(addon, `${STRIP}.go`);
  const before = queries(addon).length;
  addon.advance(2);
  addon.eval(`${HELPER}.Queue({ owned = true })`);
  addon.update(0.01);
  expect(queries(addon).slice(before), "the search waits for the quote").toEqual([]);
  addon.fire("COMMODITY_PRICE_UPDATED", 136, 2300);
  addon.advance(2);
  expect(queries(addon).slice(before), "sent once the quote is in").toEqual(["QueryOwnedAuctions"]);
});

it("H75-v-2 review: a quote held on Confirm lets searches go on, and their dropped messages leave the offer alone", () => {
  const addon = atHouse();
  openView(addon, 10940, true);
  press(addon, `${STRIP}.go`);
  addon.fire("COMMODITY_PRICE_UPDATED", 136, 2300);
  addon.fire("AUCTION_HOUSE_THROTTLED_MESSAGE_DROPPED");
  addon.fire("AUCTION_HOUSE_SHOW_ERROR", 1);
  expect([chatHas(addon, /Nothing was bought/), addon.eval(`return ${HELPER}.buy and ${HELPER}.buy.phase`)], "the quote stays to confirm").toEqual([false, "confirm"]);
});

it("H75-v-2 review: an offer that held nothing sends no queued search when it is replaced", () => {
  const addon = atHouse();
  openView(addon, 10940, true);
  addon.eval(`${HELPER}.pending = nil ${HELPER}.queue = { { owned = true } } ${HELPER}.lastSent = 0`);
  const before = queries(addon).length;
  addon.eval(`${HELPER}.SetOffer({ itemID = 9999, key = { itemID = 9999 }, quantity = 1, unit = 1, total = 1, preview = 1, phase = "confirm" })`);
  expect(queries(addon).slice(before), "putting an offer on the strip sends nothing").toEqual([]);
});

// Commodities --------------------------------------------------------------------------------------------

it("a commodity's quantity starts at the Keep stocked shortfall, else 1, and never at everything listed", () => {
  const addon = atHouse();
  openView(addon, 10940, true);
  expect(strip(addon), "17 short (20 wanted, 3 carried) of 65 up").toEqual(["Quantity", true, false, false, true, "17"]);
  openView(addon, 10941, true);
  expect(strip(addon)[5], "not on the list: 1 of 108 up").toBe("1");
  openView(addon, 9999, false);
  expect(strip(addon).slice(1, 5), "an item's listings have no quantity box").toEqual([false, false, false, false]);
});

it("a commodity: Buy asks the house for the price inside the click, the quote is the total shown, Confirm buys that quantity", () => {
  const addon = atHouse();
  openView(addon, 10940, true);
  press(addon, `${STRIP}.go`);
  expect([calls(addon), strip(addon)], "press one: the restricted quote call from a click; the quote is on the strip").toEqual([
    [["StartCommoditiesPurchase", true, 10940, 17]], ["Buy 17 x Strange Dust for 23s 0c?", false, true, true, false, "17"]]);
  press(addon, `${STRIP}.confirm`);
  expect(calls(addon).slice(1), "press two: the confirm, from a click").toEqual([["ConfirmCommoditiesPurchase", true, 10940, 17]]);
  expect([bought(addon), chatHas(addon, /Bought 17 x Strange Dust for 23s 0c\./), addon.eval("return #__wfgWorld.ah.commodities[10940]")], "the cheapest 17 went, two of the third lot left").toEqual([[["ConfirmCommoditiesPurchase", 10940, 17, 2300]], true, 1]);
});

it("the quantity typed is the quantity quoted; a quantity of nothing or more than is up asks nothing", () => {
  const addon = atHouse();
  openView(addon, 10941, true);
  addon.type(`${STRIP}.qty`, "0");
  press(addon, `${STRIP}.go`);
  addon.type(`${STRIP}.qty`, "500");
  press(addon, `${STRIP}.go`);
  expect([calls(addon), strip(addon)[0]], "no call; the sentence says how many are up").toEqual([[], "Only 108 are up."]);
  addon.type(`${STRIP}.qty`, "9");
  press(addon, `${STRIP}.go`);
  expect([calls(addon)[0].slice(0, 4), strip(addon)[0]], "9 asked: 8 at 50 and 1 at 60").toEqual([["StartCommoditiesPurchase", true, 10941, 9], "Buy 9 x Dust of Ages for 4s 60c?"]);
});

it("a quote more than 5 % over what the listings came to is refused, the quote cancelled and no confirm sent", () => {
  const addon = atHouse();
  addon.eval("__wfgWorld.ah.quoteFactor = 1.10");
  openView(addon, 10940, true);
  press(addon, `${STRIP}.go`);
  expect([queries(addon).includes("CancelCommoditiesPurchase"), strip(addon).slice(0, 4), chatHas(addon, /The price moved: 23s 0c became 25s 30c\./)], "cancelled, nothing offered, the sentence on the strip").toEqual([true, ["The price moved: 23s 0c became 25s 30c.", false, false, false], true]);
  expect(calls(addon).map((c) => c[0]), "only the quote was asked").toEqual(["StartCommoditiesPurchase"]);
});

it("a quote up less than 5 % shows its new total, and a later quote replaces it; one that moves far after it was shown is refused", () => {
  const addon = atHouse();
  addon.eval("__wfgWorld.ah.quoteFactor = 1.04");
  openView(addon, 10940, true);
  press(addon, `${STRIP}.go`);
  expect(strip(addon)[0], "the house's total, not the estimate").toBe("Buy 17 x Strange Dust for 23s 92c?");
  addon.fire("COMMODITY_PRICE_UPDATED", 140, 2380);
  expect(strip(addon)[0], "a later quote replaces the one shown").toBe("Buy 17 x Strange Dust for 23s 80c?");
  addon.fire("COMMODITY_PRICE_UPDATED", 160, 2700);
  expect([strip(addon)[0], addon.eval(`return ${HELPER}.buy == nil`)], "27s is over 5 % of 23s: refused").toEqual(["The price moved: 23s 0c became 27s 0c.", true]);
  press(addon, `${STRIP}.confirm`);
  expect(calls(addon).map((c) => c[0]), "no confirm was sent").toEqual(["StartCommoditiesPurchase"]);
});

it("a quote over the list's max price is refused, though within 5 %", () => {
  const addon = atHouse();
  addon.eval("__wfgWorld.ah.quoteFactor = 1.04");
  openView(addon, 10940, true, 102);
  addon.type(`${STRIP}.qty`, "5");
  press(addon, `${STRIP}.go`);
  expect([strip(addon)[0], chatHas(addon, /Over your max price of 1s 2c each\./), queries(addon).includes("CancelCommoditiesPurchase")], "refused at 1s 4c each over 1s 2c").toEqual(["Over your max price of 1s 2c each.", true, true]);
});

it("a max price leaves out what is over it: more than is up under it asks nothing", () => {
  const addon = atHouse();
  openView(addon, 10940, true, 110);
  press(addon, `${STRIP}.go`);
  expect([calls(addon), strip(addon)[0]], "17 wanted, 5 up at 1s or less").toEqual([[], "Only 5 are up."]);
});

it("no price (the house says so) and a failed purchase end the buy with a sentence and read the results again", () => {
  const addon = atHouse();
  addon.eval("__wfgWorld.ah.noQuote = true");
  openView(addon, 10940, true);
  press(addon, `${STRIP}.go`);
  expect([strip(addon)[0], chatHas(addon, /The auction house has no price for that now\./)], "no quote").toEqual(["The auction house has no price for that now.", true]);
  addon.eval("__wfgWorld.ah.noQuote = nil __wfgWorld.ah.buyFail = true");
  openView(addon, 10940, true);
  press(addon, `${STRIP}.go`);
  press(addon, `${STRIP}.confirm`);
  expect([bought(addon), chatHas(addon, /Nothing was bought: the auction house refused it\./)], "failed: nothing sold").toEqual([[], true]);
});

it("a busy house keeps the offer for another press; the quote's call waits too", () => {
  const addon = atHouse();
  openView(addon, 9999, false);
  press(addon, `${VIEW}.table.rows[2].buy`);
  addon.eval("__wfgWorld.ah.ready = false");
  press(addon, `${STRIP}.confirm`);
  expect([calls(addon), strip(addon).slice(0, 3), chatHas(addon, /The auction house is busy: press again in a moment\./)], "no call, the offer still there").toEqual([[], ["Buy 1 x TEST-ONLY Blade for 4s 0c?", false, true], true]);
  addon.eval("__wfgWorld.ah.ready = true");
  press(addon, `${STRIP}.confirm`);
  expect(calls(addon).map((c) => c[0]), "bought once the house is ready").toEqual(["PlaceBid"]);
  openView(addon, 10940, true);
  addon.eval("__wfgWorld.ah.ready = false");
  press(addon, `${STRIP}.go`);
  expect(calls(addon).length, "the quote was not asked while busy").toBe(1);
});

it("Cancel on a quoted offer cancels the quote with the game", () => {
  const addon = atHouse();
  openView(addon, 10940, true);
  press(addon, `${STRIP}.go`);
  press(addon, `${STRIP}.cancel`);
  expect([queries(addon).includes("CancelCommoditiesPurchase"), strip(addon)[0]], "cancelled; back to the quantity").toEqual([true, "Quantity"]);
});

it("H75-v-1: leaving for the game's own Buy tab gives a quoted offer up, so the game's own quote never becomes Vanguard's total", () => {
  const addon = atHouse();
  openView(addon, 10940, true);
  press(addon, `${STRIP}.go`);
  expect(strip(addon)[0], "Vanguard's own quote for 17").toBe("Buy 17 x Strange Dust for 23s 0c?");
  // The game's buy dialog asks its own quote (AuctionHouseFrameMixin:StartCommoditiesPurchase in
  // Blizzard_AuctionHouseUI/Shared/Blizzard_AuctionHouseFrame.lua); COMMODITY_PRICE_UPDATED names no item
  // (Blizzard_APIDocumentationGenerated/AuctionHouseDocumentation.lua), so it can't be told from Vanguard's.
  addon.eval("AuctionHouseFrame:SetDisplayMode(AuctionHouseFrameDisplayMode.Buy)");
  expect([addon.eval(`return ${HELPER}.buy == nil`), queries(addon).includes("CancelCommoditiesPurchase")], "the offer is given up and its quote cancelled with the game").toEqual([true, true]);
  addon.eval("C_AuctionHouse.StartCommoditiesPurchase(10940, 1)");
  addon.update(0.01);
  expect([addon.eval(`return ${HELPER}.buy == nil`), strip(addon)[0]], "the game's quote for 1 shows nowhere on the strip").toEqual([true, "Quantity"]);
});

it("H75-v-3: Confirm on a commodity quote that has run out buys nothing: the offer ends with a sentence and the results are read again", () => {
  // The game's own buy dialog gives its quote up when C_AuctionHouse.GetQuoteDurationRemaining() reaches 0
  // (AuctionHouseBuyDialogMixin:OnUpdate, Interface/AddOns/Blizzard_AuctionHouseUI/Shared/Blizzard_AuctionHouseBuyDialog.lua,
  // forever and live); the harness counts the quote down from world.ah.quoteLife seconds.
  const addon = atHouse("__wfgWorld.ah.quoteLife = 30");
  openView(addon, 10940, true);
  press(addon, `${STRIP}.go`);
  expect(strip(addon)[0], "quoted").toBe("Buy 17 x Strange Dust for 23s 0c?");
  addon.advance(31);
  const before = queries(addon).length;
  press(addon, `${STRIP}.confirm`);
  expect([calls(addon).map((c) => c[0]), bought(addon), chatHas(addon, /The auction house has no price for that now\./), addon.eval(`return ${HELPER}.buy == nil`)],
    "no purchase sent; said; the offer is gone").toEqual([["StartCommoditiesPurchase"], [], true, true]);
  addon.advance(2);
  expect(queries(addon).slice(before), "the quote cancelled and the listings read again").toEqual(["CancelCommoditiesPurchase", "SendSearchQuery"]);
});

it("H75-v-3: Confirm within the quote's time buys as before", () => {
  const addon = atHouse("__wfgWorld.ah.quoteLife = 30");
  openView(addon, 10940, true);
  press(addon, `${STRIP}.go`);
  addon.advance(20);
  press(addon, `${STRIP}.confirm`);
  expect(bought(addon), "bought at the quote").toEqual([["ConfirmCommoditiesPurchase", 10940, 17, 2300]]);
});

it("H75-v-1: an item offer stays when the host steps aside", () => {
  const addon = atHouse();
  openView(addon, 9999, false);
  press(addon, `${VIEW}.table.rows[2].buy`);
  addon.eval("AuctionHouseFrame:SetDisplayMode(AuctionHouseFrameDisplayMode.Buy)");
  expect([addon.eval(`return ${HELPER}.buy.phase`), queries(addon).includes("CancelCommoditiesPurchase")], "the item offer is kept; nothing is cancelled").toEqual(["confirm", false]);
});

// Deals and Buy next --------------------------------------------------------------------------------------

const DEAL = `local AH = ${HELPER}
  AH.deals[9999] = { id = 9999, key = C_AuctionHouse.MakeItemKey(9999), price = 400, ref = 1000, basis = "Prior 6-day low", off = 60, found = ns.AuctionPrices.Now() }
  AH.PickEntry(AH.DEALS)`;

it("Deals: Buy searches the item and offers the cheapest listing at the price it was found at, to confirm", () => {
  const addon = atHouse();
  addon.eval(DEAL);
  expect(addon.eval(`return ${LISTS}.rows[1].buy:IsShown()`), "a Buy on the deal's row").toBe(true);
  press(addon, `${LISTS}.rows[1].buy`);
  expect([calls(addon), queries(addon).at(-1)], "a search, no purchase").toEqual([[], "SendSearchQuery"]);
  addon.fire("ITEM_SEARCH_RESULTS_UPDATED", { itemID: 9999 });
  expect([strip(addon)[0], calls(addon)], "the 4s 0c listing, yours left out, still no call").toEqual(["Buy 1 x TEST-ONLY Blade for 4s 0c?", []]);
  press(addon, `${STRIP}.confirm`);
  expect([calls(addon).map((c) => c.slice(0, 2)), addon.eval(`return ${HELPER}.deals[9999] == nil`)], "bought on the second press; the deal is spent").toEqual([[["PlaceBid", true]], true]);
});

it("Deals: a price that has gone up past the deal's offers nothing", () => {
  const addon = atHouse();
  addon.eval(DEAL);
  addon.eval("__wfgWorld.ah.items[9999] = { { auctionID = 601, buyoutAmount = 450, quantity = 1, timeLeft = 2, containsOwnerItem = false } }");
  press(addon, `${LISTS}.rows[1].buy`);
  addon.fire("ITEM_SEARCH_RESULTS_UPDATED", { itemID: 9999 });
  expect([strip(addon)[0], calls(addon)], "nothing at 4s 0c or less").toEqual(["Nothing is up for TEST-ONLY Blade that you can buy.", []]);
});

it("Deals: a commodity offered at the shortfall asks for its price on the next press, and confirms on the one after", () => {
  const addon = atHouse();
  addon.eval(`local AH = ${HELPER}
    AH.deals[10940] = { id = 10940, key = C_AuctionHouse.MakeItemKey(10940), price = 130, ref = 400, basis = "Prior 6-day low", off = 60, found = ns.AuctionPrices.Now() }
    AH.PickEntry(AH.DEALS)`);
  press(addon, `${LISTS}.rows[1].buy`);
  addon.fire("COMMODITY_SEARCH_RESULTS_UPDATED", 10940);
  expect([strip(addon).slice(0, 4), calls(addon)], "15 up at 1s 30c or less, no call yet; Buy asks the price").toEqual([["15 x Strange Dust for about 17s 0c. Buy asks the house for its price.", true, false, true], []]);
  press(addon, `${STRIP}.go`);
  expect([strip(addon)[0], calls(addon).map((c) => c.slice(0, 2))], "the quote on the strip, from a click").toEqual(["Buy 15 x Strange Dust for 17s 0c?", [["StartCommoditiesPurchase", true]]]);
  press(addon, `${STRIP}.confirm`);
  expect(bought(addon), "bought").toEqual([["ConfirmCommoditiesPurchase", 10940, 15, 1700]]);
});

// The Restock list: its names are Keep stocked's, its entries the items short (17 dust, 2 blades).
function atRestock(extra = "") {
  const addon = atHouse(extra);
  addon.eval(`local AH = ${HELPER} AH.MakeRestock() AH.PickEntry(AH.RESTOCK)`);
  addon.advance(2);
  return addon;
}

it("Buy next walks the Restock list one item per press: search, offer, then the next item (the offer in hand given up); then it stops", () => {
  const addon = atRestock();
  expect(addon.eval(`return ${HELPER}.shopCard.buyNext:IsShown()`), "Buy next is on the Restock list").toBe(true);
  press(addon, `${HELPER}.shopCard.buyNext`);
  expect([strip(addon)[0], queries(addon).at(-1)], "searching the first item short, the blade").toEqual(["searching...", "SendSearchQuery"]);
  addon.fire("ITEM_SEARCH_RESULTS_UPDATED", { itemID: 9999 });
  expect([strip(addon)[0], calls(addon)], "the cheapest listing of the blade offered, nothing bought").toEqual(["Buy 1 x TEST-ONLY Blade for 4s 0c?", []]);
  addon.advance(2);
  press(addon, `${HELPER}.shopCard.buyNext`);
  addon.fire("COMMODITY_SEARCH_RESULTS_UPDATED", 10940);
  expect([strip(addon)[0], calls(addon)], "the next press gave the blade up and offers 17 dust, still no call").toEqual(["17 x Strange Dust for about 23s 0c. Buy asks the house for its price.", []]);
  press(addon, `${STRIP}.go`);
  press(addon, `${STRIP}.confirm`);
  expect(bought(addon), "the dust is bought on two more presses").toEqual([["ConfirmCommoditiesPurchase", 10940, 17, 2300]]);
  addon.advance(2);
  press(addon, `${HELPER}.shopCard.buyNext`);
  expect([strip(addon)[0], chatHas(addon, /Nothing left to buy: nothing on the list is short\./)], "both offered this walk: it ends").toEqual(["Nothing left to buy: nothing on the list is short.", true]);
  press(addon, `${HELPER}.shopCard.buyNext`);
  expect(strip(addon)[0], "the next press starts the walk again").toBe("searching...");
});

it("Buy next does not search again while a search for it is out", () => {
  const addon = atRestock();
  press(addon, `${HELPER}.shopCard.buyNext`);
  const sentSoFar = queries(addon).length;
  press(addon, `${HELPER}.shopCard.buyNext`);
  expect(queries(addon).length, "one search at a time").toBe(sentSoFar);
});

it("Buy next holds an entry's max price: nothing up under it offers nothing and the walk goes on", () => {
  const addon = atRestock();
  addon.eval(`for _, e in ipairs(VanguardDB.ah.lists.Restock) do if e.term == 9999 then e.maxPrice = 350 end end`);
  addon.eval(`${HELPER}.buyWalk[10940] = true`);
  press(addon, `${HELPER}.shopCard.buyNext`);
  addon.fire("ITEM_SEARCH_RESULTS_UPDATED", { itemID: 9999 });
  expect([strip(addon)[0], calls(addon)], "the cheapest is 4s 0c, over 3s 50c").toEqual(["Nothing is up for TEST-ONLY Blade that you can buy.", []]);
});

it("Buy next with nothing short searches nothing and says so", () => {
  const addon = atRestock();
  addon.slash("stock 10940 0");
  addon.slash("stock 9999 0");
  const before = queries(addon).length;
  press(addon, `${HELPER}.shopCard.buyNext`);
  expect([queries(addon).length, chatHas(addon, /Nothing left to buy/)], "no search; the sentence").toEqual([before, true]);
});

it("Buy next shows on any shopping list, not on the search", () => {
  const addon = atRestock();
  addon.eval(`${HELPER}.NewList("TEST-ONLY Trip")`);
  expect(addon.eval(`return ${HELPER}.shopCard.buyNext:IsShown()`), "on a list of your own").toBe(true);
  addon.eval(`${HELPER}.PickEntry(${HELPER}.SEARCH)`);
  expect(addon.eval(`return ${HELPER}.shopCard.buyNext:IsShown()`), "not on the search").toBe(false);
});

// A list of your own, TEST-ONLY Trip: 5 Strange Dust wanted (a max price of 1s 50c), a blade by its ID, and a name not searched yet.
function atTrip() {
  const addon = atHouse();
  addon.eval(`local AH = ${HELPER} AH.NewList("TEST-ONLY Trip")
    VanguardDB.ah.lists["TEST-ONLY Trip"] = { { term = 10940, want = 5, maxPrice = 150 }, 10941, { term = 9999, want = 1 }, { term = "TEST-ONLY Unsearched", want = 2 } }
    AH.PickEntry("TEST-ONLY Trip")`);
  addon.advance(2);
  return addon;
}

it("Buy next on any list walks its wanted entries in order: a commodity at its wanted count within its max price, an item's cheapest listing; one with no count and a name not searched skipped", () => {
  const addon = atTrip();
  press(addon, `${HELPER}.shopCard.buyNext`);
  addon.fire("COMMODITY_SEARCH_RESULTS_UPDATED", 10940);
  expect([strip(addon)[0], calls(addon)], "5 dust, the wanted count, at the cheapest five (5 at 1s 0c each; 1s 20c is under the cap too)").toEqual(["5 x Strange Dust for about 5s 0c. Buy asks the house for its price.", []]);
  addon.advance(2);
  press(addon, `${HELPER}.shopCard.buyNext`);
  addon.fire("ITEM_SEARCH_RESULTS_UPDATED", { itemID: 9999 });
  expect(strip(addon)[0], "then (past the dust with no Wanted count) the blade's cheapest listing that is not yours").toBe("Buy 1 x TEST-ONLY Blade for 4s 0c?");
  addon.advance(2);
  press(addon, `${HELPER}.shopCard.buyNext`);
  expect([strip(addon)[0], calls(addon)], "the name was never searched: nothing left, said for a list of your own").toEqual(["Nothing left to buy: every item on the list has been offered.", []]);
});

it("Buy next on a list with no Wanted count says how to start one, and searches nothing", () => {
  const addon = atHouse();
  addon.eval(`local AH = ${HELPER} AH.NewList("TEST-ONLY Plain")
    VanguardDB.ah.lists["TEST-ONLY Plain"] = { 10940, 9999 }
    AH.PickEntry("TEST-ONLY Plain")`);
  addon.advance(2);
  const before = queries(addon).length;
  press(addon, `${HELPER}.shopCard.buyNext`);
  expect([strip(addon)[0], queries(addon).length - before], "the sentence, no search").toEqual(["Nothing to buy yet: set a Wanted count on a row (Filters...) and search the list.", 0]);
});

it("picking another entry starts the walk over", () => {
  const addon = atTrip();
  press(addon, `${HELPER}.shopCard.buyNext`);
  expect(addon.eval(`return next(${HELPER}.buyWalk) ~= nil`), "the walk has offered the dust").toBe(true);
  addon.eval(`${HELPER}.PickEntry(${HELPER}.SEARCH) ${HELPER}.PickEntry("TEST-ONLY Trip")`);
  expect(addon.eval(`return next(${HELPER}.buyWalk) == nil`), "forgotten").toBe(true);
});

// Keep buying ---------------------------------------------------------------------------------------------

// The blade with a fourth listing at 4s 20c, close to the cheapest 4s 0c.
const FOURTH = `local function blade(id, buyout, qty) return { auctionID = id, buyoutAmount = buyout, quantity = qty, timeLeft = 2, containsOwnerItem = false } end
  table.insert(__wfgWorld.ah.items[9999], blade(504, 420, 1))`;
// Buys the cheapest blade (two presses), then lets the house answer the listings read again (a tenth of a second at a
// time, so the test sees Keep buying's offer as it comes up).
function firstBlade(addon) {
  openView(addon, 9999, false);
  press(addon, `${VIEW}.table.rows[2].buy`);
  press(addon, `${STRIP}.confirm`);
  for (let i = 0; i < 30 && addon.eval(`return ${HELPER}.buy == nil`); i++) addon.update(0.1);
}

it("Keep buying: after a blade bought from its listings, the next cheapest is named on the strip and one press, after a short pause, buys it", () => {
  const addon = atHouse(FOURTH);
  firstBlade(addon);
  expect([strip(addon).slice(0, 4), addon.eval(`return ${STRIP}.confirm:IsEnabled()`)], "the next one named, Confirm shown but not yet on").toEqual([["Keep buying: 1 x TEST-ONLY Blade for 4s 20c? One press buys it.", false, true, true], false]);
  addon.eval(`${HELPER}.PressConfirm()`);
  expect(calls(addon).length, "a press during the pause buys nothing").toBe(1);
  addon.advance(0.6);
  expect(addon.eval(`return ${STRIP}.confirm:IsEnabled()`), "on after the pause").toBe(true);
  press(addon, `${STRIP}.confirm`);
  expect([calls(addon), chatHas(addon, /Bought 1 x TEST-ONLY Blade for 4s 20c\./)], "one press: PlaceBid at that listing's buyout, from a click").toEqual([[["PlaceBid", true, 501, 400], ["PlaceBid", true, 504, 420]], true]);
  for (let i = 0; i < 30 && addon.eval(`return ${HELPER}.keepBuying ~= nil`); i++) addon.update(0.1);
  expect([strip(addon)[0], addon.eval(`return ${HELPER}.keepBuying == nil`)], "the last is 4s 50c each, over a tenth more than the first: it stops").toEqual(["Keep buying stopped: the next one costs more each than the first, so its Buy takes two presses again.", true]);
});

it("Keep buying ends at Cancel, at Back and at another item, and offers nothing in a fight", () => {
  const addon = atHouse(FOURTH);
  firstBlade(addon);
  press(addon, `${STRIP}.cancel`);
  addon.fire("ITEM_SEARCH_RESULTS_UPDATED", { itemID: 9999 });
  expect([strip(addon)[0], addon.eval(`return ${HELPER}.keepBuying == nil`)], "Cancel: off, and the listings read again offer nothing").toEqual(["", true]);
  for (const leave of [`${VIEW}.back`, null]) {
    const again = atHouse(FOURTH);
    firstBlade(again);
    if (leave) press(again, leave);
    else again.eval(`${HELPER}.OpenListings(C_AuctionHouse.MakeItemKey(10940))`);
    expect(again.eval(`return { ${HELPER}.keepBuying == nil, ${HELPER}.buy == nil }`), `${leave ? "Back" : "another item"}: off, the offer gone`).toEqual([true, true]);
  }
  const fight = atHouse(FOURTH);
  openView(fight, 9999, false);
  press(fight, `${VIEW}.table.rows[2].buy`);
  setCombat(fight, true);
  fight.eval(`${HELPER}.buy.phase = "sending"`);
  fight.fire("AUCTION_HOUSE_PURCHASE_COMPLETED", 501);
  fight.advance(3);
  expect(fight.eval(`return ${HELPER}.buy == nil`), "a fight: no offer is put up").toBe(true);
});

it("Keep buying ends in a fight and when its buy fails, so the same listing is not offered again for one press", () => {
  const fight = atHouse(FOURTH);
  firstBlade(fight);
  fight.advance(0.6);
  setCombat(fight, true);
  press(fight, `${STRIP}.confirm`);
  expect([fight.eval(`return ${HELPER}.keepBuying == nil`), calls(fight).length], "a confirm in a fight: refused, and Keep buying off").toEqual([true, 1]);
  setCombat(fight, false);
  fight.fire("ITEM_SEARCH_RESULTS_UPDATED", { itemID: 9999 });
  expect(fight.eval(`return ${HELPER}.buy == nil`), "after the fight the listings read again offer nothing by themselves").toBe(true);
  const quiet = atHouse(FOURTH);
  firstBlade(quiet);
  setCombat(quiet, true);
  quiet.eval(`${HELPER}.buy = nil`);
  quiet.fire("ITEM_SEARCH_RESULTS_UPDATED", { itemID: 9999 });
  expect([quiet.eval(`return ${HELPER}.keepBuying == nil`), quiet.eval(`return ${HELPER}.buy == nil`)], "listings read in a fight: Keep buying ends, nothing offered").toEqual([true, true]);
  const fail = atHouse(FOURTH);
  firstBlade(fail);
  fail.advance(0.6);
  fail.click(`${STRIP}.confirm`);
  fail.fire("AUCTION_HOUSE_SHOW_ERROR", 4);
  for (let i = 0; i < 30; i++) fail.update(0.1);
  expect([fail.eval(`return ${HELPER}.keepBuying == nil`), fail.eval(`return ${HELPER}.buy == nil`)], "the house refused it: off, and no one-press offer comes back").toEqual([true, true]);
});

it("Keep buying is only for an item from its listings: a commodity, a deal or Buy next turns it off", () => {
  const addon = atRestock(FOURTH);
  openView(addon, 10941, true);
  press(addon, `${STRIP}.go`);
  press(addon, `${STRIP}.confirm`);
  addon.advance(2);
  expect(addon.eval(`return ${HELPER}.keepBuying == nil`), "a commodity bought: nothing kept").toBe(true);
  press(addon, `${HELPER}.shopCard.buyNext`);
  addon.advance(2);
  addon.fire("ITEM_SEARCH_RESULTS_UPDATED", { itemID: 9999 });
  press(addon, `${STRIP}.confirm`);
  expect([calls(addon).at(-1)[0], addon.eval(`return ${HELPER}.keepBuying == nil`)], "a blade bought from Buy next: nothing kept").toEqual(["PlaceBid", true]);
});

// Combat, events and timers --------------------------------------------------------------------------------

it("nothing in a fight: a pick, a quote, a confirm and Buy next each refuse, and the offer is given up", () => {
  const addon = atRestock();
  openView(addon, 9999, false);
  setCombat(addon, true);
  press(addon, `${VIEW}.table.rows[2].buy`);
  expect([strip(addon)[0], addon.eval(`return ${HELPER}.buy == nil`)], "no pick in a fight").toEqual(["Can't buy in a fight. Try again after it.", true]);
  setCombat(addon, false);
  press(addon, `${VIEW}.table.rows[2].buy`);
  setCombat(addon, true);
  press(addon, `${STRIP}.confirm`);
  expect([calls(addon), addon.eval(`return ${HELPER}.buy == nil`)], "no confirm in a fight; the offer is gone").toEqual([[], true]);
  setCombat(addon, false);
  openView(addon, 10940, true);
  setCombat(addon, true);
  press(addon, `${STRIP}.go`);
  const before = queries(addon).length;
  press(addon, `${HELPER}.shopCard.buyNext`);
  expect([calls(addon), queries(addon).length], "no quote, no search").toEqual([[], before]);
  setCombat(addon, false);
  addon.advance(60);
  expect(calls(addon), "and the fight ending buys nothing later").toEqual([]);
});

it("nothing buys from an event or a timer: results, quotes, purchase events, the fight's end and a minute change no purchase", () => {
  const addon = atHouse();
  openView(addon, 9999, false);
  press(addon, `${VIEW}.table.rows[2].buy`);
  for (const e of ["ITEM_SEARCH_RESULTS_UPDATED", "COMMODITY_SEARCH_RESULTS_UPDATED", "BAG_UPDATE_DELAYED", "AUCTION_HOUSE_THROTTLED_SYSTEM_READY", "PLAYER_REGEN_ENABLED"]) addon.fire(e, { itemID: 9999 });
  addon.fire("COMMODITY_PRICE_UPDATED", 100, 100);
  addon.fire("COMMODITY_PURCHASE_SUCCEEDED");
  addon.advance(60);
  expect([calls(addon), bought(addon)], "an offer waited, and nothing was sent").toEqual([[], []]);
  expect(addon.eval(`return ${HELPER}.buy ~= nil and ${HELPER}.buy.phase`), "still waiting for the second press").toBe("confirm");
});

it("every restricted call came from a click, across items, commodities and Buy next", () => {
  const addon = atRestock();
  openView(addon, 9999, false);
  press(addon, `${VIEW}.table.rows[2].buy`);
  press(addon, `${STRIP}.confirm`);
  openView(addon, 10941, true);
  press(addon, `${STRIP}.go`);
  press(addon, `${STRIP}.confirm`);
  press(addon, `${HELPER}.shopCard.buyNext`);
  addon.fire("COMMODITY_SEARCH_RESULTS_UPDATED", 10940);
  press(addon, `${STRIP}.go`);
  press(addon, `${STRIP}.confirm`);
  const all = calls(addon);
  expect([all.map((c) => c[0]), all.every((c) => c[1] === true)], "PlaceBid, quote and confirm, twice over, all from a click").toEqual([["PlaceBid", "StartCommoditiesPurchase", "ConfirmCommoditiesPurchase", "StartCommoditiesPurchase", "ConfirmCommoditiesPurchase"], true]);
});

it("closing the house forgets the offer and the walk", () => {
  const addon = atRestock();
  openView(addon, 9999, false);
  press(addon, `${VIEW}.table.rows[2].buy`);
  addon.eval(`${HELPER}.buyWalk[1] = true`);
  addon.world.closeAuctionHouse();
  addon.update(0);
  expect(addon.eval(`return { ${HELPER}.buy == nil, next(${HELPER}.buyWalk) == nil }`), "both gone").toEqual([true, true]);
});

// Text fit ------------------------------------------------------------------------------------------------

it("text fits: the strip's line and buttons, and a row's Buy, with every string a third longer, in a long language too", () => {
  for (const locale of ["enUS", "deDE", "ptBR"]) {
    const addon = createAddon({ savedVariables: SETUP_DONE, textFit: true, client: `__wfgWorld.locale = "${locale}"` });
    addon.eval(ENV);
    addon.login();
    addon.slash("stock 10940 20");
    addon.world.openAuctionHouse();
    addon.update(0);
    openView(addon, 9999, false);
    press(addon, `${VIEW}.table.rows[2].buy`);
    // The text-fit problems on the Shopping page, as "kind: text".
    const audit = () => addon.textFit("Vanguard_AuctionShopping").map((f) => `${f.kind}: ${f.text}`);
    const confirm = audit();
    press(addon, `${STRIP}.cancel`);
    openView(addon, 10940, true);
    const idle = audit();
    press(addon, `${STRIP}.go`);
    expect([locale, confirm, idle, audit()], "no cut, no overlap on the offer, the quantity box and the quote").toEqual([locale, [], [], []]);
  }
});
