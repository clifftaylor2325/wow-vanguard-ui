// auctionbench: the Posting page's form (Modules/AuctionBench.lua) and the post truth for a multisell
// (Modules/AuctionSell.lua), driven the way a player drives it: a commodity lot in one press, identical items as one
// multisell with its progress, a failure part-way, a multisell cancelled by Stop, another page and closing, an
// item whose status is Unknown, the receipt and the vendor floor after the house's cut, and every restricted call from a click.

import { expect, it } from "vitest";
import { createAddon } from "../lib/lua-harness.mjs";
import { SETUP_DONE } from "./helpers.mjs";
import { loggedIn } from "./helpers.mjs";

const HELPER = "ns.GetModule('AuctionHelper')";
const CARD = `${HELPER}.sellCard`;

// TEST-ONLY bags: 45 linen (a commodity) in three slots, someone asking 2s a unit; three identical blades (items) in bag 0
// slot 2, someone asking 50s for one; the game's names for the lengths. The multisell runs by hand (world.multisellStep).
const BAGS = `__wfgWorld.items[2589].commodity = true
  __wfgWorld.items[9999] = { name = "TEST-ONLY Blade", icon = "TEST-ONLY-BLADE", level = 25, suffix = 7 }
  __wfgWorld.bags[0][3] = { itemID = 2589, count = 20 }
  __wfgWorld.bags[1][1] = { itemID = 2589, count = 20 }
  __wfgWorld.bags[1][2] = { itemID = 2589, count = 5 }
  __wfgWorld.bags[0][2] = { itemID = 9999, count = 3 }
  __wfgWorld.ah.commodities[2589] = { { unitPrice = 200, quantity = 10 } }
  __wfgWorld.ah.items[9999] = { { buyoutAmount = 5000, quantity = 1 } }
  __wfgWorld.ah.multisellManual = true
  AUCTION_DURATION_ONE, AUCTION_DURATION_TWO = "TEST-ONLY 12 Hours", "TEST-ONLY 24 Hours"`;

// A logged-in addon at the TEST-ONLY auction house, on the Posting page (extra Lua runs before login).
function atPosting(extra = "") {
  const addon = loggedIn(BAGS + extra);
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

// The restricted calls so far, as [fn, clicked, location, length, quantity, bid or price, buyout].
const posts = (addon) => {
  const list = addon.eval(`local out = {}
    for i, c in ipairs(__wfgWorld.ah.restricted) do
      local row = { c.fn, c.clicked }
      for j = 1, 5 do local a = c.args[j] row[#row + 1] = type(a) == "table" and (a.bagID .. ":" .. a.slotIndex) or (a == nil and "nil" or a) end
      out[i] = row
    end
    return out`);
  return Array.isArray(list) ? list : [];
};

// The queries sent so far, as their names.
const queries = (addon) => {
  const list = addon.eval("local out = {} for i, q in ipairs(__wfgWorld.ah.queries) do out[i] = q.fn end return out");
  return Array.isArray(list) ? list : [];
};

// The sell card: [item on it, Post on, the count line, the guide's line].
const card = (addon) => addon.eval(`local c = ${CARD} return { ${HELPER}.sell ~= nil, c.post:IsEnabled(), c.status:GetText(), c.guide:GetText() }`);

// The blades on the card, their price check answered, and one click on Post (the multisell started on the next tick).
function sendBlades(addon, quantity = "") {
  addon.world.postFromBag(0, 2);
  addon.advance(1);
  addon.fire("ITEM_SEARCH_RESULTS_UPDATED", { itemID: 9999 });
  if (quantity) addon.type(`${CARD}.qty`, quantity);
  addon.click(`${CARD}.post`);
  addon.update(0);
}

// The house makes the next auction of the multisell.
const step = (addon) => addon.eval("return __wfgWorld.multisellStep()");

it("a commodity lot goes up in one press: Quantity and a unit price, all 45 in one call, counted when listed", () => {
  const addon = atPosting("__wfgWorld.ah.throttle = true");
  addon.world.postFromBag(0, 3);
  addon.advance(1);
  addon.fire("COMMODITY_SEARCH_RESULTS_UPDATED", 2589);
  expect([card(addon), addon.eval(`return ${CARD}.qty.label:GetText()`)], "all 45, the game's count; Post on").toEqual([[true, true, "posted 0 of 45", "Click Post to list all 45."], "Quantity"]);
  addon.click(`${CARD}.post`);
  expect(posts(addon), "one PostCommodity for the whole lot, from the click").toEqual([["PostCommodity", true, "0:3", 1, 45, 100, "nil"]]);
  addon.world.finishPost(701);
  expect([card(addon), errors(addon)], "listed: all 45 counted").toEqual([[false, false, "posted 45 of 45", "Finished: posted 45 of 45. Drop the next item to sell more."], []]);
});

it("identical items are 'how many' auctions: one press posts them all as a multisell, with progress from the game's events", () => {
  const addon = atPosting();
  addon.world.postFromBag(0, 2);
  addon.advance(1);
  addon.fire("ITEM_SEARCH_RESULTS_UPDATED", { itemID: 9999 });
  expect([card(addon), addon.eval(`return ${CARD}.qty.label:GetText()`), addon.eval(`return ${CARD}.bid:IsShown()`)], "three blades: How many starts at 3, a bid box").toEqual([[true, true, "posted 0 of 3", "Click Post to list 3 auctions, one item each."], "How many", true]);
  addon.click(`${CARD}.post`);
  expect(posts(addon), "one PostItem whose quantity is the number of auctions").toEqual([["PostItem", true, "0:2", 1, 3, "nil", 4900]]);
  expect(card(addon), "sent, not counted, Post off, progress from 0").toEqual([true, false, "posted 0 of 3", "Posting 0 of 3..."]);
  addon.update(0);
  expect([card(addon), addon.eval(`return ${HELPER}.Multisell()`)], "the game's START: a multisell runs").toEqual([[true, false, "posted 0 of 3", "Posting 0 of 3..."], true]);
  step(addon);
  expect(card(addon), "one made").toEqual([true, false, "posted 0 of 3", "Posting 1 of 3..."]);
  step(addon);
  expect(card(addon)[3], "two made").toBe("Posting 2 of 3...");
  step(addon);
  expect([card(addon), addon.eval(`return ${HELPER}.Multisell()`), errors(addon)], "the update reached its total: all 3 counted once, the card finished").toEqual([[false, false, "posted 3 of 3", "Finished: posted 3 of 3. Drop the next item to sell more."], false, []]);
  expect(posts(addon).length, "one restricted call in all").toBe(1);
});

it("while a multisell runs no search is sent; the queue goes on when it ends", () => {
  const addon = atPosting();
  sendBlades(addon);
  addon.advance(2);
  const before = queries(addon).length;
  addon.eval(`${HELPER}.Queue({ sell = C_AuctionHouse.MakeItemKey(2589) })`);
  addon.advance(5);
  expect([queries(addon).length, addon.eval(`return #${HELPER}.queue`)], "queued, not sent, while the multisell runs").toEqual([before, 1]);
  step(addon);
  step(addon);
  step(addon);
  addon.advance(2);
  expect([queries(addon).length, addon.eval(`return #${HELPER}.queue`)], "sent once it is over").toEqual([before + 1, 0]);
});

it("a multisell that fails part-way counts what was made, keeps the rest on the card and says so", () => {
  const addon = atPosting("__wfgWorld.ah.multisellStop = 1");
  sendBlades(addon);
  step(addon);
  step(addon);
  expect([card(addon), errors(addon)], "one went up, the game refused the rest: counted, Post on for the other two").toEqual([[true, true, "posted 1 of 3", "Only 1 of 3 were listed: the auction house refused it."], []]);
  addon.eval("__wfgWorld.ah.multisellStop = nil");
  addon.click(`${CARD}.post`);
  addon.update(0);
  expect(posts(addon).map((p) => [p[0], p[4]]), "the next click posts only what is left: 2 auctions").toEqual([["PostItem", 3], ["PostItem", 2]]);
  step(addon);
  step(addon);
  expect(card(addon), "all 3 are up now").toEqual([false, false, "posted 3 of 3", "Finished: posted 3 of 3. Drop the next item to sell more."]);
});

it("a multisell that fails before the first auction counts nothing", () => {
  const addon = atPosting("__wfgWorld.ah.multisellStop = 0");
  sendBlades(addon);
  step(addon);
  expect([card(addon), addon.eval(`return ${HELPER}.Multisell()`)], "nothing made: nothing listed, the same sale").toEqual([[true, true, "posted 0 of 3", "Nothing was listed: the auction house refused it."], false]);
});

it("Stop cancels a multisell with CancelSell and counts what the last update reported", () => {
  const addon = atPosting();
  sendBlades(addon);
  step(addon);
  addon.click(`${CARD}.stop`);
  expect([queries(addon).filter((q) => q === "CancelSell").length, card(addon), addon.eval(`return ${CARD}.status:GetText()`), addon.eval(`return ${HELPER}.sending`)], "cancelled once, one counted, the card empty").toEqual([1, [false, false, "posted 1 of 3", "Finished: posted 1 of 3. Drop the next item to sell more."], "posted 1 of 3", null]);
  expect(step(addon), "the house makes no more").toBe(false);
  addon.advance(30);
  expect([card(addon)[2], errors(addon), posts(addon).length], "the wait's timer finds nothing to settle; no further call").toEqual(["posted 1 of 3", [], 1]);
});

it("another page cancels a multisell and counts what was made; the sale stays for the rest", () => {
  const addon = atPosting();
  sendBlades(addon);
  step(addon);
  step(addon);
  addon.click(`${HELPER}.tabs[1]`);
  expect([queries(addon).filter((q) => q === "CancelSell").length, addon.eval(`return ${HELPER}.sell.done`), addon.eval(`return ${HELPER}.sending`)], "cancelled once, two counted").toEqual([1, 2, null]);
  addon.click(`${HELPER}.tabs[2]`);
  expect(card(addon).slice(0, 3), "back on Posting: one auction left to post").toEqual([true, true, "posted 2 of 3"]);
});

it("the game's own page shown over the host cancels a multisell too", () => {
  const addon = atPosting();
  sendBlades(addon);
  step(addon);
  addon.eval("AuctionHouseFrame:SetDisplayMode(AuctionHouseFrameDisplayMode.Buy)");
  expect([queries(addon).filter((q) => q === "CancelSell").length, addon.eval(`return ${HELPER}.sell.done`)], "cancelled, one counted").toEqual([1, 1]);
});

it("the game's sell page shown by a bag click while a multisell runs cancels nothing and Posting stays", () => {
  const addon = atPosting();
  sendBlades(addon);
  step(addon);
  addon.eval("AuctionHouseFrame:SetDisplayMode(AuctionHouseFrameDisplayMode.ItemSell)");
  addon.eval("AuctionHouseFrame:SetDisplayMode(AuctionHouseFrameDisplayMode.CommoditiesSell)");
  expect([queries(addon).filter((q) => q === "CancelSell").length, addon.eval(`return ${HELPER}.hostPage`), card(addon)[3], addon.eval(`return ${HELPER}.sell.done`)], "still running, Posting shown, nothing counted early").toEqual([0, 2, "Posting 1 of 3...", 0]);
  step(addon);
  step(addon);
  expect([card(addon)[2], errors(addon)], "the multisell finishes as it was").toEqual(["posted 3 of 3", []]);
});

it("closing the house cancels a multisell and counts what was made", () => {
  const addon = atPosting();
  sendBlades(addon);
  step(addon);
  step(addon);
  addon.world.closeAuctionHouse();
  expect([queries(addon).filter((q) => q === "CancelSell").length, addon.eval(`return ${HELPER}.sending`), errors(addon)], "cancelled once, nothing in flight").toEqual([1, null, []]);
  addon.advance(30);
  expect([errors(addon), posts(addon).length], "the wait's timer is quiet").toEqual([[], 1]);
});

it("a multisell that goes quiet is waited for from its last word, then settled from the bags", () => {
  const addon = atPosting();
  sendBlades(addon);
  step(addon);
  addon.advance(8);
  step(addon);
  addon.advance(8);
  expect(card(addon)[3], "16 seconds in, but the last update was 8 ago: still posting").toBe("Posting 2 of 3...");
  addon.advance(6);
  expect([card(addon)[3], addon.eval(`return ${HELPER}.sell.done`)], "10 seconds of silence: the 2 made count, the rest stays on the card").toEqual(["Only 2 of 3 were listed: the game did not answer; check Your auctions before posting again.", 2]);
  expect([card(addon)[0], card(addon)[2]], "the sale is still on the card with one auction left").toEqual([true, "posted 2 of 3"]);
});

it("no more than one restricted call per press, never from a timer or an event, through a multisell", () => {
  const addon = atPosting();
  sendBlades(addon);
  step(addon);
  addon.advance(30);
  addon.fire("AUCTION_HOUSE_THROTTLED_SYSTEM_READY");
  addon.fire("BAG_UPDATE_DELAYED");
  step(addon);
  step(addon);
  addon.advance(30);
  expect([posts(addon).length, posts(addon).every((p) => p[1]), errors(addon)], "one PostItem, from the click").toEqual([1, true, []]);
});

it("an item whose status is Unknown waits and is read again; it goes on the card once the game knows", () => {
  const addon = atPosting("__wfgWorld.items[9999].unknownStatus = true");
  addon.world.postFromBag(0, 2);
  expect([card(addon).slice(0, 2), addon.eval(`return ${CARD}.guide:GetText()`), queries(addon).length], "nothing on the card, the guide says it waits, no search yet").toEqual([[false, false], "Waiting for the game to say what kind of item this is...", 0]);
  addon.advance(2);
  expect(card(addon)[0], "still unknown").toBe(false);
  addon.eval("__wfgWorld.items[9999].unknownStatus = nil");
  addon.advance(1);
  expect([card(addon)[0], addon.eval(`return ${HELPER}.statusWait`), queries(addon)[0]], "known: on the card, its price checked").toEqual([true, null, "SendSellSearchQuery"]);
});

it("a bag click on an Unknown item that left the game's Sell page up brings Posting back at once, and the item lands on it", () => {
  const addon = atPosting("__wfgWorld.items[9999].unknownStatus = true");
  addon.eval("AuctionHouseFrame:SetDisplayMode(AuctionHouseFrameDisplayMode.Buy)");
  expect(addon.eval(`return ${HELPER}.hostPage`), "the game's own page shows").toBe(null);
  addon.world.postFromBag(0, 2);
  addon.eval("AuctionHouseFrame:SetDisplayMode(AuctionHouseFrameDisplayMode.Buy)");
  addon.eval(`${HELPER}.TakeItem(ItemLocation:CreateFromBagAndSlot(0, 2))`);
  expect(addon.eval(`return ${HELPER}.hostPage`), "waiting for the status: Posting is shown again").toBe(2);
  addon.eval("__wfgWorld.items[9999].unknownStatus = nil");
  addon.advance(2);
  expect([addon.eval(`return ${HELPER}.hostPage`), card(addon)[0], errors(addon)], "known: the sale is on the Posting card").toEqual([2, true, []]);
});

it("an Unknown status that never resolves gives up with a line on the card, and another item takes the wait over", () => {
  const addon = atPosting("__wfgWorld.items[9999].unknownStatus = true");
  addon.world.postFromBag(0, 2);
  addon.advance(30);
  expect([card(addon).slice(0, 2), addon.eval(`return ${CARD}.guide:GetText()`), addon.eval(`return ${HELPER}.statusWait`)], "gave up: the game did not say").toEqual([[false, false], "The game did not say what kind of item this is.", null]);
  addon.world.postFromBag(0, 2);
  addon.world.postFromBag(0, 3);
  addon.advance(2);
  expect([addon.eval(`return ${HELPER}.sell.id`), addon.eval(`return ${HELPER}.statusWait`), errors(addon)], "the linen replaces the waiting blade; the old wait's timer does nothing").toEqual([2589, null, []]);
  addon.eval("__wfgWorld.items[9999].unknownStatus = true");
  addon.world.postFromBag(0, 2);
  addon.eval("__wfgWorld.bags[0][2] = nil");
  addon.advance(2);
  expect([card(addon)[0], addon.eval(`return ${HELPER}.statusWait`), errors(addon)], "the item left its slot while waiting: the wait ends").toEqual([false, null, []]);
});

it("the receipt works the cut out again from the price on the card; the vendor floor compares what the seller receives", () => {
  const addon = atPosting("__wfgWorld.items[2589].sellPrice = 15");
  addon.world.postFromBag(0, 3);
  addon.advance(1);
  addon.fire("COMMODITY_SEARCH_RESULTS_UPDATED", 2589);
  // The receipt's lines, whether Post is on, and the price line's value.
  const receipt = () => addon.eval(`local c = ${CARD} return { c.receipt[1]:GetText(), c.receipt[2]:GetText(), c.receipt[3]:GetText(), c.post:IsEnabled(), c.lines[4].value:GetText() }`);
  expect(receipt(), "45 at 1s: the 5% cut and what is received").toEqual(["Price for all: 45s 0c", "Cut at a faction house (5%): 2s 25c", "You receive: 42s 75c", true, "1s 0c"]);
  addon.type(`${CARD}.price`, "15c");
  expect(receipt().slice(3, 4), "15c is the vendor's price, but the cut leaves less than the vendor pays for 45: Post off").toEqual([false]);
  addon.type(`${CARD}.price`, "16c");
  expect(receipt(), "16c leaves 6s 84c, over the vendor's 6s 75c for 45: fine").toEqual(["Price for all: 7s 20c", "Cut at a faction house (5%): 36c", "You receive: 6s 84c", true, "16c"]);
  addon.eval(`${HELPER}.HOUSE_CUT = 15 ${HELPER}.PaintSell()`);
  expect(receipt().slice(1, 4), "a 15% cut: 16c is under the vendor's price again").toEqual(["Cut at a faction house (15%): 1s 8c", "You receive: 6s 12c", false]);
});

it("the game's multisell events with nothing sent change nothing, and a bag click is ignored while one runs", () => {
  const addon = atPosting();
  addon.fire("AUCTION_MULTISELL_START", 3);
  addon.fire("AUCTION_MULTISELL_UPDATE", 1, 3);
  addon.eval(`__wfgStub.fire("AUCTION_MULTISELL_UPDATE", __wfgWorld.secret(1), 3)`);
  expect([card(addon), errors(addon)], "nothing on the card, no error").toEqual([[false, false, "", "Drop an item on the slot, or click one in your bags."], []]);
  sendBlades(addon);
  addon.eval(`${HELPER}.TakeItem(ItemLocation:CreateFromBagAndSlot(0, 3))`);
  expect([addon.eval(`return ${HELPER}.sell.id`), card(addon)[3]], "the linen is not taken while the blades go up (the game's own SetPostItem refuses it then too)").toEqual([9999, "Posting 0 of 3..."]);
  addon.fire("AUCTION_MULTISELL_UPDATE", "x", 3);
  addon.fire("AUCTION_MULTISELL_START", 0);
  expect([card(addon)[3], errors(addon)], "a start with no count and an update with no number change nothing").toEqual(["Posting 0 of 3...", []]);
});

it("Stop after the multisell started but before any auction was made cancels it and counts nothing", () => {
  const addon = atPosting();
  sendBlades(addon);
  addon.click(`${CARD}.stop`);
  expect([queries(addon).filter((q) => q === "CancelSell").length, card(addon), addon.eval(`return ${HELPER}.sending`)], "cancelled, nothing counted").toEqual([1, [false, false, "posted 0 of 3", "Finished: posted 0 of 3. Drop the next item to sell more."], null]);
});

it("text fits: the form, the receipt, the progress and answer lines and the buttons, with every string a third longer", () => {
  const addon = createAddon({ savedVariables: SETUP_DONE, textFit: true });
  addon.eval(BAGS);
  addon.login();
  addon.world.openAuctionHouse();
  addon.update(0);
  addon.click(`${HELPER}.tabs[2]`);
  const findings = [];
  addon.world.postFromBag(0, 3);
  addon.advance(1);
  addon.fire("COMMODITY_SEARCH_RESULTS_UPDATED", 2589);
  findings.push(...addon.textFit(CARD));
  addon.click(`${CARD}.stop`);
  sendBlades(addon);
  step(addon);
  findings.push(...addon.textFit(CARD));
  addon.fire("AUCTION_MULTISELL_FAILURE");
  findings.push(...addon.textFit(CARD));
  expect(findings, "nothing cut, spilling or over another line").toEqual([]);
});
