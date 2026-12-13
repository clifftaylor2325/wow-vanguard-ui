// auctionrun: the Posting run (Modules/AuctionRun.lua): one press queues the bags' offers and each is offered on the Sell card
// with its suggested price and quantity; every post is one Post press the player makes, Skip and Not for sale move on, Stop
// ends it. Driven the way a player drives it: a run of mixed items end to end, the dwell, a fight, the throttle, a refusal,
// a multisell, the bags changing under it, a click in the bag view, the house closing, and text fit.

import { expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { RETAIL_CLIENT, createAddon } from "../lib/lua-harness.mjs";
import { SETUP_DONE, chatHas, loggedIn } from "./helpers.mjs";

const HELPER = "ns.GetModule('AuctionHelper')";
const CARD = `${HELPER}.sellCard`;
const BAGS_CARD = `${HELPER}.bagsCard`;

// TEST-ONLY bags, in the order a run offers them: three identical blades (items; someone asks 50s), 45 linen (a commodity in
// three stacks; someone asks 2s), 10 gems (a commodity with a market value of 2 days ago and nobody selling), 20 potions of
// which 15 are kept (7-day low only), a trinket with no price at all, and an item the client has not loaded yet. A grey
// item and an item on the Not for sale list are never offered.
const BAGS = `__wfgWorld.items[2589].commodity = true
  __wfgWorld.items[9999] = { name = "TEST-ONLY Blade", icon = "TEST-ONLY-BLADE", level = 25 }
  __wfgWorld.items[8888] = { name = "TEST-ONLY Gem", icon = "TEST-ONLY-GEM", commodity = true }
  __wfgWorld.items[6666] = { name = "TEST-ONLY Potion", icon = "TEST-ONLY-POTION", commodity = true }
  __wfgWorld.items[7777] = { name = "TEST-ONLY Trinket", icon = "TEST-ONLY-TRINKET" }
  __wfgWorld.items[1111] = { name = "TEST-ONLY Slow Item", icon = "TEST-ONLY-SLOW", unknownStatus = true }
  __wfgWorld.items[5555] = { name = "TEST-ONLY Grey Fang", icon = "TEST-ONLY-FANG", quality = 0 }
  __wfgWorld.items[4444] = { name = "TEST-ONLY Hidden Ore", icon = "TEST-ONLY-ORE", commodity = true }
  __wfgWorld.bags[0][1] = { itemID = 2589, count = 20 }
  __wfgWorld.bags[1][1] = { itemID = 2589, count = 20 }
  __wfgWorld.bags[1][2] = { itemID = 2589, count = 5 }
  __wfgWorld.bags[0][2] = { itemID = 9999, count = 1 }
  __wfgWorld.bags[0][3] = { itemID = 9999, count = 1 }
  __wfgWorld.bags[0][4] = { itemID = 9999, count = 1 }
  __wfgWorld.bags[2][1] = { itemID = 6666, count = 20 }
  __wfgWorld.bags[2][2] = { itemID = 8888, count = 10 }
  __wfgWorld.bags[2][3] = { itemID = 7777, count = 1 }
  __wfgWorld.bags[2][4] = { itemID = 1111, count = 1 }
  __wfgWorld.bags[3][1] = { itemID = 5555, count = 1 }
  __wfgWorld.bags[3][2] = { itemID = 4444, count = 4 }
  __wfgWorld.ah.items[9999] = { { buyoutAmount = 5000, quantity = 1 } }
  __wfgWorld.ah.commodities[2589] = { { unitPrice = 200, quantity = 10 } }`;
// The stored prices (the order's worth and the sources' fallbacks): blades and linen and potions by their 7-day low, the gem
// by a market value seen two days ago; the hidden ore is on the Not for sale list.
const STORED = `local AP = ns.AuctionPrices
  local now = AP.Now()
  AP.Record(9999, 5000, now) AP.Record(2589, 200, now) AP.Record(6666, 50, now)
  AP.Record(8888, 100, now - 2 * 86400)
  AP.House().prices[8888].markets = { [AP.Day(now - 2 * 86400)] = 150 }
  ns.GetModule("AuctionHelper").SetNotForSale(4444, true)
  VanguardCharDB.stockList = { [6666] = 15 }`;

// A logged-in addon at the TEST-ONLY house, on the Posting page (extra Lua runs before login, then the stored prices).
function atBench(extra = "", opts) {
  const addon = loggedIn(BAGS + extra, opts);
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
// The restricted calls so far, as [fn, clicked, location, quantity, unit price].
const posts = (addon) => {
  const list = addon.eval(`local out = {}
    for i, c in ipairs(__wfgWorld.ah.restricted) do
      local loc = c.args[1]
      out[i] = { c.fn, c.clicked, loc.bagID .. ":" .. loc.slotIndex, c.fn == "PostItem" and c.args[3] or c.args[3], c.fn == "PostItem" and c.args[5] or c.args[4] }
    end
    return out`);
  return Array.isArray(list) ? list : [];
};
// The sell searches sent so far.
const sellSearches = (addon) => addon.eval("local n = 0 for _, q in ipairs(__wfgWorld.ah.queries) do if q.fn == 'SendSellSearchQuery' then n = n + 1 end end return n");
// The card: [item on it, Post on, progress line, guide line, price source line].
const card = (addon) => addon.eval(`local c, s = ${CARD}, ${HELPER}.sell return { s and s.id or 0, c.post:IsEnabled(), c.runLine:GetText(), c.guide:GetText(), c.source:GetText() }`);
// The bag view's cells: [name, "x count" or what the run made of it].
const rows = (addon) => addon.eval(`local out = {} for i, c in ipairs(${BAGS_CARD}.table.rows) do if c:IsShown() then local e = c.item out[#out + 1] = { ${HELPER}.ItemName(e.id), e.state == "queued" and ("x " .. e.offer) or e.state } end end return out`);
// The house answers the sell search of the item on the card (once the queue has sent it), and the dwell has passed.
function answer(addon) {
  addon.advance(1.1);
  const [id, commodity] = addon.eval(`local s = ${HELPER}.sell return { s.id, s.commodity }`);
  addon.fire(commodity ? "COMMODITY_SEARCH_RESULTS_UPDATED" : "ITEM_SEARCH_RESULTS_UPDATED", commodity ? id : { itemID: id });
}
// One click on Post, and the house's answer on the next tick.
function post(addon) {
  addon.click(`${CARD}.post`);
  addon.advance(0.1);
}
// One click on the bag list's Posting run button.
const start = (addon) => addon.click(`${BAGS_CARD}.run`);

it("a run of mixed items end to end: each offered in turn with its price, one Post press each, Skip, Not for sale, an item not loaded yet, and the end line", () => {
  const addon = atBench();
  expect(addon.eval(`return { ${BAGS_CARD}.run:IsShown(), ${BAGS_CARD}.run:IsEnabled(), ${CARD}.skip:IsShown() }`), "before a run: Posting run on the bag list, no Skip").toEqual([true, true, false]);
  start(addon);
  expect(card(addon).slice(0, 3), "the blades first (the largest stored total), all three, Post off for the dwell").toEqual([9999, false, "Item 1 of 6 · 0 listed · 0 skipped"]);
  expect(addon.eval(`return { ${HELPER}.sell.qty, ${HELPER}.sell.entry.state, ${CARD}.skip:IsShown(), ${CARD}.notButton:IsShown(), ${BAGS_CARD}.run:IsEnabled() }`), "the offer is the card's sale; Skip and Not for sale show; Posting run is off").toEqual([3, "next", true, true, false]);
  expect(rows(addon).map((r) => r[0]), "the bag view is the run's queue, in order").toEqual(["TEST-ONLY Blade", "Linen Cloth", "TEST-ONLY Gem", "TEST-ONLY Potion", "TEST-ONLY Trinket", "TEST-ONLY Slow Item"]);
  answer(addon);
  expect(card(addon).slice(1), "the cheapest now less the silver rule, and the source says so").toEqual([true, "Item 1 of 6 · 0 listed · 0 skipped", "Click Post to list 3 auctions, one item each.", "Cheapest now"]);
  post(addon);
  expect(card(addon).slice(0, 3), "listed: the linen is next").toEqual([2589, false, "Item 2 of 6 · 1 listed · 0 skipped"]);
  answer(addon);
  expect(addon.eval(`return ${HELPER}.sell.qty`), "all 45 linen, in three stacks, one offer").toBe(45);
  post(addon);
  answer(addon);
  expect(card(addon), "the gem: nobody is selling, so the market value from two days ago").toEqual([8888, true, "Item 3 of 6 · 2 listed · 0 skipped", "Click Post to list all 10.", "market, 2 days ago"]);
  expect(addon.eval(`return ${CARD}.lines[4].value:GetText()`), "asked as it stands: 150 copper, no undercut").toBe("1s 50c");
  addon.click(`${CARD}.skip`);
  expect(card(addon).slice(0, 3), "skipped: the potions next").toEqual([6666, false, "Item 4 of 6 · 2 listed · 1 skipped"]);
  answer(addon);
  expect(addon.eval(`return ${HELPER}.sell.qty`), "only the 5 above the 15 kept").toBe(5);
  expect(card(addon)[4], "no listing and no market: the 7-day low").toBe("7-day low");
  post(addon);
  answer(addon);
  expect(card(addon), "the trinket: nothing known, Post off until a price is typed").toEqual([7777, false, "Item 5 of 6 · 3 listed · 1 skipped", "No price found: type one in Price.", "No price known"]);
  expect(addon.eval(`return ${CARD}.price:HasFocus()`), "the price box has the cursor").toBe(true);
  addon.click(`${CARD}.notButton`);
  expect(addon.eval(`return { ${HELPER}.IsNotForSale(7777), ${HELPER}.sell == nil, ${HELPER}.statusWait ~= nil }`), "never offered again; the card waits for the last item's kind").toEqual([true, true, true]);
  addon.eval("__wfgWorld.items[1111].unknownStatus = nil");
  addon.advance(0.6);
  answer(addon);
  expect(card(addon).slice(0, 3), "the item the client had not loaded is offered once it is, with no price").toEqual([1111, false, "Item 6 of 6 · 3 listed · 1 skipped"]);
  addon.type(`${CARD}.price`, "5s");
  addon.advance(0.6);
  post(addon);
  expect(card(addon), "the run is done, the card empty").toEqual([0, false, "Run done: 4 listed, 1 skipped, 1 not for sale", "Finished: posted 1 of 1. Drop the next item to sell more.", ""]);
  expect(posts(addon), "four posts, each from a click, the first of each kind with the game's own quantity and price").toEqual([
    ["PostItem", true, "0:2", 3, 4900], ["PostCommodity", true, "0:1", 45, 100], ["PostCommodity", true, "2:1", 5, 50], ["PostItem", true, "2:4", 1, 500]]);
  expect(sellSearches(addon), "one sell search for each of the six offers, none ahead").toBe(6);
  expect(addon.eval(`return { ${BAGS_CARD}.run:IsShown(), ${BAGS_CARD}.run:IsEnabled(), ${CARD}.skip:IsShown() }`), "the card is ready for another run").toEqual([true, true, false]);
  expect(errors(addon)).toEqual([]);
});

it("the Not for sale list holds what the run was told, and a Remove brings the item back into the bags' offers", () => {
  const addon = atBench();
  start(addon);
  addon.click(`${CARD}.notButton`);
  expect(addon.eval(`return { ${HELPER}.IsNotForSale(9999), ${HELPER}.run.notSale, ${HELPER}.sell.id }`), "the blades are not for sale; the linen is next").toEqual([true, 1, 2589]);
  addon.click(`${CARD}.stop`);
  addon.click(`${BAGS_CARD}.toggle`);
  expect(rows(addon).map((r) => r[0]), "listed by item ID: the blade and the ore from before").toEqual(["TEST-ONLY Hidden Ore", "TEST-ONLY Blade"]);
  addon.click(`${BAGS_CARD}.table.rows[1]`);
  addon.click(`${BAGS_CARD}.table.rows[1]`);
  addon.click(`${BAGS_CARD}.toggle`);
  expect(rows(addon).map((r) => r[0]), "both are offered again").toContain("TEST-ONLY Blade");
});

it("no post without a click: a run waits at its offer for as long as it is left, whatever the house sends", () => {
  const addon = atBench();
  start(addon);
  answer(addon);
  addon.advance(120);
  addon.fire("AUCTION_HOUSE_THROTTLED_SYSTEM_READY");
  addon.fire("BAG_UPDATE_DELAYED");
  addon.fire("ITEM_SEARCH_RESULTS_UPDATED", { itemID: 9999 });
  expect([posts(addon), card(addon)[1]], "Post is on and nothing was sent").toEqual([[], true]);
});

it("the dwell: Post stays off for each new offer until the constant has passed, then comes on", () => {
  const addon = atBench();
  start(addon);
  addon.fire("ITEM_SEARCH_RESULTS_UPDATED", { itemID: 9999 });
  expect(card(addon).slice(1, 4), "answered at once, Post still off with its reason").toEqual([false, "Item 1 of 6 · 0 listed · 0 skipped", "Look it over: Post comes on in a moment."]);
  addon.click(`${CARD}.post`);
  expect(posts(addon), "a click in the dwell sends nothing").toEqual([]);
  addon.advance(addon.eval(`return ${HELPER}.RUN_DWELL`) - 0.05);
  expect(card(addon)[1], "not yet").toBe(false);
  addon.advance(0.1);
  expect(card(addon)[1], "on").toBe(true);
});

it("a fight pauses the run: Post is off with the reason and nothing posts; it resumes after the fight with the dwell again", () => {
  const addon = atBench();
  start(addon);
  answer(addon);
  expect(card(addon)[1]).toBe(true);
  addon.world.combat(true);
  expect(card(addon).slice(1, 4), "off, with the reason").toEqual([false, "Item 1 of 6 · 0 listed · 0 skipped", "Paused: a fight is on. Post comes back when it ends."]);
  addon.click(`${CARD}.post`);
  addon.advance(1);
  expect(posts(addon), "no post in a fight").toEqual([]);
  addon.world.combat(false);
  expect(card(addon)[1], "back, but the dwell runs again first").toBe(false);
  addon.advance(0.6);
  expect(card(addon)[1], "then on").toBe(true);
  expect(errors(addon)).toEqual([]);
});

it("the throttle: Post is off while the game's messages are busy and comes back with its ready event; a press is never replayed", () => {
  const addon = atBench();
  start(addon);
  answer(addon);
  addon.eval("__wfgWorld.ah.ready = false");
  addon.fire("AUCTION_HOUSE_THROTTLED_MESSAGE_SENT");
  expect(card(addon).slice(1, 4), "off, saying why").toEqual([false, "Item 1 of 6 · 0 listed · 0 skipped", "Waiting for the auction house to be ready..."]);
  addon.click(`${CARD}.post`);
  expect(posts(addon), "a press now is refused, not remembered").toEqual([]);
  addon.eval("__wfgWorld.ah.ready = true");
  addon.fire("AUCTION_HOUSE_THROTTLED_SYSTEM_READY");
  expect([card(addon)[1], posts(addon)], "ready: on, and still nothing sent").toEqual([true, []]);
});

it("a refusal keeps the offer: the reason shows beside Vanguard's sentence, nothing is counted and nothing is sent again", () => {
  const addon = atBench("__wfgWorld.ah.refuse = 'error'");
  start(addon);
  answer(addon);
  post(addon);
  addon.advance(0.1);
  expect(card(addon).slice(0, 4), "the same blades, Post on again, the refusal on the card").toEqual([9999, true, "Item 1 of 6 · 0 listed · 0 skipped", "Nothing was listed: the auction house refused it."]);
  expect(posts(addon).length, "one call so far").toBe(1);
  addon.eval("__wfgWorld.ah.refuse = nil");
  addon.advance(1);
  post(addon);
  expect([posts(addon).length, card(addon)[2]], "a new press posts them, and the next item arrives").toEqual([2, "Item 2 of 6 · 1 listed · 0 skipped"]);
});

it("a multisell: Skip cancels it and counts what it made; no search is sent while it runs; one search for each offer", () => {
  const addon = atBench("__wfgWorld.ah.multisellManual = true");
  start(addon);
  answer(addon);
  addon.click(`${CARD}.post`);
  addon.update(0);
  const before = sellSearches(addon);
  expect(addon.eval(`return ${HELPER}.Multisell()`), "the multisell runs").toBe(true);
  addon.advance(5);
  expect(sellSearches(addon), "no search while it runs").toBe(before);
  addon.eval("__wfgWorld.multisellStep()");
  addon.click(`${CARD}.skip`);
  expect(addon.eval("local n = 0 for _, q in ipairs(__wfgWorld.ah.queries) do if q.fn == 'CancelSell' then n = n + 1 end end return n"), "the game is told to stop selling").toBe(1);
  expect(card(addon).slice(0, 3), "skipped with one made: the linen is next").toEqual([2589, false, "Item 2 of 6 · 0 listed · 1 skipped"]);
  expect(addon.eval(`return ${HELPER}.run.queue[1].state`)).toBe("skipped");
});

it("the bags change under it: the offer's item gone is dropped with a line, its count changing moves the quantity and the dwell, new items join the end and vanished ones leave", () => {
  const addon = atBench();
  start(addon);
  answer(addon);
  addon.eval("__wfgWorld.bags[0][4] = nil");
  addon.fire("BAG_UPDATE_DELAYED");
  expect(addon.eval(`return { ${HELPER}.sell.qty, ${HELPER}.sell.max, ${CARD}.post:IsEnabled() }`), "two blades now: the quantity follows and Post is off for the dwell").toEqual([2, 2, false]);
  addon.advance(0.6);
  expect(card(addon)[1]).toBe(true);
  addon.eval(`__wfgWorld.items[3000] = { name = "TEST-ONLY Dust", icon = "TEST-ONLY-DUST", commodity = true }
    __wfgWorld.bags[3][3] = { itemID = 3000, count = 7 }
    __wfgWorld.bags[2][2] = nil`);
  addon.fire("BAG_UPDATE_DELAYED");
  expect(rows(addon).map((r) => r[0]), "the dust joins the end; the gem left").toEqual(["TEST-ONLY Blade", "Linen Cloth", "TEST-ONLY Potion", "TEST-ONLY Trinket", "TEST-ONLY Slow Item", "TEST-ONLY Dust"]);
  expect(card(addon)[2], "the run's total follows: still the first item").toBe("Item 1 of 6 · 0 listed · 0 skipped");
  addon.eval("__wfgWorld.bags[0][2], __wfgWorld.bags[0][3] = nil, nil");
  addon.fire("BAG_UPDATE_DELAYED");
  expect(card(addon).slice(0, 3), "every blade gone: the offer is dropped, the linen is next").toEqual([2589, false, "An item left your bags, so it was dropped."]);
  expect(errors(addon)).toEqual([]);
});

it("an item gone from the bags before its turn (the bags' event not in yet) is dropped with a line, and the next is offered", () => {
  const addon = atBench();
  start(addon);
  addon.eval("__wfgWorld.bags[0][1], __wfgWorld.bags[1][1], __wfgWorld.bags[1][2] = nil, nil, nil");
  addon.click(`${CARD}.skip`);
  expect(card(addon).slice(0, 3), "the linen is gone, so the gem is offered, and the card's line says why").toEqual([8888, false, "An item left your bags, so it was dropped."]);
  expect(addon.eval(`return ${HELPER}.run.total`), "five left to offer").toBe(5);
  expect(errors(addon)).toEqual([]);
});

it("an item the house refuses as it is put on the card (its sell check fails on its turn) is dropped, and the next is offered", () => {
  const addon = atBench();
  start(addon);
  addon.eval(`local valid = C_AuctionHouse.IsSellItemValid
    C_AuctionHouse.IsSellItemValid = function(loc, ...)
      local offer = ${HELPER}.run and ${HELPER}.run.offer
      if offer and offer.id == 2589 and C_Item.GetItemID(loc) == 2589 then return false end
      return valid(loc, ...)
    end`);
  addon.click(`${CARD}.skip`);
  expect(card(addon)[0], "the linen was not put on the card; the gem is").toBe(8888);
  expect(addon.eval(`local out = {} for i, e in ipairs(${HELPER}.run.queue) do out[i] = e.id end return out`), "the linen left the queue").not.toContain(2589);
  expect(errors(addon)).toEqual([]);
});

it("a price or quantity typed on the card is what Post sends, and the run waits", () => {
  const addon = atBench();
  start(addon);
  answer(addon);
  addon.type(`${CARD}.price`, "9c");
  addon.type(`${CARD}.qty`, "2");
  addon.advance(30);
  expect([card(addon)[2], posts(addon)], "still the first item, nothing sent").toEqual(["Item 1 of 6 · 0 listed · 0 skipped", []]);
  post(addon);
  expect(posts(addon).map((p) => [p[3], p[4]]), "two auctions at 9 copper each").toEqual([[2, 9]]);
});

it("a click on an item in the bag view brings it to the card ahead of its turn, the offer it replaces goes back, and the run goes on from there", () => {
  const addon = atBench();
  start(addon);
  addon.click(`${BAGS_CARD}.table.rows[3]`);
  addon.advance(2.2);
  expect(card(addon).slice(0, 3), "the gem is on the card").toEqual([8888, false, "Item 1 of 6 · 0 listed · 0 skipped"]);
  expect(rows(addon).slice(0, 4).map((r) => r[1]), "the blades wait again, the gem is next").toEqual(["x 3", "x 45", "next", "x 5"]);
  answer(addon);
  post(addon);
  expect(card(addon).slice(0, 3), "the gem is listed; the run goes on with the first one waiting: the blades").toEqual([9999, false, "Item 2 of 6 · 1 listed · 0 skipped"]);
  addon.click(`${BAGS_CARD}.table.rows[3]`);
  expect(card(addon)[0], "a listed item is not offered again by a click").toBe(9999);
});

it("a click in the game's own bags ends the run and takes that item; Stop ends it and says what it did", () => {
  const addon = atBench();
  start(addon);
  addon.world.postFromBag(0, 2);
  expect(addon.eval(`return { ${HELPER}.run == nil, ${HELPER}.sell.id, ${HELPER}.sell.entry == nil, ${CARD}.runLine:GetText() }`), "no run; the blade is on the card as a plain sale").toEqual([true, 9999, true, "Run stopped: 0 listed, 0 skipped, 0 not for sale"]);
  addon.click(`${CARD}.stop`);
  start(addon);
  addon.click(`${CARD}.skip`);
  addon.click(`${CARD}.stop`);
  expect(card(addon).slice(0, 3), "Stop: the card is empty and the line says what happened").toEqual([0, false, "Run stopped: 0 listed, 1 skipped, 0 not for sale"]);
  expect(addon.eval(`return { ${HELPER}.run == nil, ${BAGS_CARD}.run:IsShown() }`)).toEqual([true, true]);
});

it("another page pauses the run and cancels a multisell on its way; the Posting page shows the same offer again", () => {
  const addon = atBench("__wfgWorld.ah.multisellManual = true");
  start(addon);
  answer(addon);
  addon.click(`${CARD}.post`);
  addon.update(0);
  addon.click(`${HELPER}.tabs[1]`);
  expect(addon.eval(`return { ${HELPER}.Multisell(), ${HELPER}.run ~= nil }`), "the multisell was cancelled; the run is still there").toEqual([false, true]);
  addon.click(`${HELPER}.tabs[2]`);
  expect(card(addon)[0], "the blades are still on the card").toBe(9999);
});

it("the house closing ends the run with one chat line of its totals; the Not for sale list is kept and nothing of the queue is", () => {
  const addon = atBench();
  start(addon);
  addon.click(`${CARD}.notButton`);
  addon.world.closeAuctionHouse();
  expect(chatHas(addon, /Run stopped: 0 listed, 0 skipped, 1 not for sale/), "the totals in chat").toBe(true);
  addon.world.openAuctionHouse();
  addon.update(0);
  addon.click(`${HELPER}.tabs[2]`);
  expect(addon.eval(`return { ${HELPER}.run == nil, ${HELPER}.IsNotForSale(9999), ${CARD}.runLine:GetText() }`), "no run, the list kept").toEqual([true, true, ""]);
});

it("H75-v-4: a post from a stopped run that the house lists after a new run starts is not counted in the new run", () => {
  const addon = atBench();
  start(addon);
  answer(addon);
  addon.click(`${CARD}.skip`);
  answer(addon);
  expect(addon.eval(`return ${HELPER}.sell.id`), "the linen is offered").toBe(2589);
  addon.eval("__wfgWorld.ah.refuse = 'silent'");
  post(addon);
  expect(addon.eval(`return ${HELPER}.sending ~= nil`), "the linen post is sent and unanswered").toBe(true);
  addon.click(`${CARD}.stop`);
  start(addon);
  expect(addon.eval(`return { ${HELPER}.run ~= nil, ${HELPER}.run.listed }`), "a new run, nothing listed in it").toEqual([true, 0]);
  addon.eval("__wfgWorld.ah.refuse = nil");
  addon.fire("AUCTION_HOUSE_AUCTION_CREATED", 77);
  addon.update(0.01);
  expect(addon.eval(`return { ${HELPER}.run and ${HELPER}.run.listed, ${CARD}.runLine:GetText() }`), "the old run's linen is not this run's").toEqual([0, "Item 1 of 6 · 0 listed · 0 skipped"]);
});

it("a run with nothing to offer says so and starts nothing", () => {
  const addon = atBench();
  addon.eval("for bag = 0, 4 do __wfgWorld.bags[bag] = {} end");
  addon.fire("BAG_UPDATE_DELAYED");
  expect(addon.eval(`return { ${BAGS_CARD}.run:IsEnabled(), ${BAGS_CARD}.table.status:GetText() }`), "Posting run is off, and the list says why").toEqual([false, "Nothing in your bags can be sold."]);
  addon.eval(`${HELPER}.StartRun()`);
  expect(addon.eval(`return { ${HELPER}.run == nil, ${CARD}.runLine:GetText() }`), "started another way (its key): the card says so").toEqual([true, "Nothing in your bags to offer."]);
});

it("the price source: the player's last sale from the ledger when nothing else is known, with when it was", () => {
  const addon = atBench();
  addon.eval(`local now = ns.AuctionPrices.Now()
    table.insert(ns.AuctionLedger.Book().records, { kind = "sold", id = 7777, name = "TEST-ONLY Trinket", qty = 2, amount = 600, t = now - 3 * 86400 })`);
  addon.click(`${BAGS_CARD}.table.rows[5]`);
  answer(addon);
  expect([card(addon)[4], addon.eval(`return ${CARD}.lines[4].value:GetText()`)], "300 copper each, 3 days ago").toEqual(["You last sold it for 3s 0c, 3 days ago", "3s 0c"]);
});

it("both clients: the run works on Retail, with whole-silver prices where copper prices are not supported", () => {
  const addon = atBench("", { client: RETAIL_CLIENT });
  addon.eval("C_AuctionHouse.SupportsCopperValues = function() return false end");
  start(addon);
  answer(addon);
  addon.advance(0.6);
  expect([addon.eval(`return ${HELPER}.sell.id`), addon.eval(`return ${CARD}.lines[4].value:GetText()`)], "49s a blade: the silver rule on whole silver").toEqual([9999, "49s 0c"]);
  post(addon);
  expect([posts(addon).length, errors(addon)]).toEqual([1, []]);
});

it("text fits: the run's lines and buttons, the end line, the note and the longest source line, with every string a third longer", () => {
  const addon = createAddon({ textFit: true, savedVariables: SETUP_DONE });
  addon.eval(BAGS);
  addon.login();
  addon.eval(STORED);
  addon.world.openAuctionHouse();
  addon.update(0);
  addon.click(`${HELPER}.tabs[2]`);
  const findings = [];
  start(addon);
  findings.push(...addon.textFit(CARD));
  answer(addon);
  addon.advance(0.6);
  findings.push(...addon.textFit(CARD));
  addon.eval(`${HELPER}.run.note = ns.L["An item left your bags, so it was dropped."]  ${HELPER}.PaintSell()`);
  findings.push(...addon.textFit(CARD));
  addon.eval(`table.insert(ns.AuctionLedger.Book().records, { kind = "sold", id = 9999, name = "TEST-ONLY Blade", qty = 1, amount = 4000, t = ns.AuctionPrices.Now() - 3 * 86400 })
    ${HELPER}.sell.cheapest = nil ${HELPER}.sell.unit = nil ${HELPER}.PaintSell()`);
  findings.push(...addon.textFit(CARD));
  addon.click(`${CARD}.stop`);
  findings.push(...addon.textFit(CARD));
  expect(findings.map((f) => `${f.kind}: ${f.text}`), "nothing cut, spilling or over another text").toEqual([]);
});

// The key bindings (B4b): a key press is a click on one of Vanguard's own buttons, as the game's CLICK bindings make it.
const POST_KEY = "Vanguard_AuctionRunPost";
const SKIP_KEY = "Vanguard_AuctionRunSkip";

it("keys: Post and Skip are in the Key Bindings window under Vanguard as CLICK bindings, with no key set", () => {
  const xml = readFileSync(new URL("../../Bindings.xml", import.meta.url), "utf8");
  for (const name of [POST_KEY, SKIP_KEY]) expect(xml, `${name} is declared in Bindings.xml under the Vanguard header`).toMatch(new RegExp(`<Binding name="CLICK ${name}:LeftButton" header="VANGUARD"`));
  const addon = atBench();
  start(addon);
  expect(addon.eval(`return { BINDING_HEADER_VANGUARD, _G["BINDING_NAME_CLICK ${POST_KEY}:LeftButton"], _G["BINDING_NAME_CLICK ${SKIP_KEY}:LeftButton"] }`), "named for the window").toEqual(["Vanguard", "Posting run: Post", "Posting run: Skip"]);
  expect(addon.eval(`return select("#", GetBindingKey("CLICK ${POST_KEY}:LeftButton")) + select("#", GetBindingKey("CLICK ${SKIP_KEY}:LeftButton"))`), "no default key: Enter is chat and Space is jump").toBe(0);
});

it("keys: a press of the Post key posts once, through the card's own button, and does nothing while that button is off", () => {
  const addon = atBench();
  start(addon);
  answer(addon);
  addon.click(POST_KEY);
  expect(posts(addon), "one restricted call, made in the click the key is").toEqual([["PostItem", true, "0:2", 3, 4900]]);
  addon.click(POST_KEY);
  expect(posts(addon).length, "the button is off while the post waits: a second press sends nothing").toBe(1);
  addon.advance(0.1);
  addon.click(POST_KEY);
  expect(posts(addon).length, "the next offer is in its dwell: still nothing").toBe(1);
  expect(errors(addon)).toEqual([]);
});

it("keys: a press of the Skip key skips the offer; no key acts without a run, on another page, in a fight or in the dwell", () => {
  const addon = atBench();
  addon.click(POST_KEY);
  addon.click(SKIP_KEY);
  expect(posts(addon), "no run: nothing").toEqual([]);
  start(addon);
  answer(addon);
  addon.click(`${HELPER}.tabs[1]`);
  addon.click(POST_KEY);
  expect(posts(addon), "the Search page is showing: nothing").toEqual([]);
  addon.click(`${HELPER}.tabs[2]`);
  addon.world.combat(true);
  addon.click(POST_KEY);
  addon.click(SKIP_KEY);
  expect([posts(addon), card(addon)[2]], "in a fight neither key acts").toEqual([[], "Item 1 of 6 · 0 listed · 0 skipped"]);
  addon.world.combat(false);
  addon.click(SKIP_KEY);
  expect(card(addon)[2], "after the fight a Skip press skips").toBe("Item 2 of 6 · 0 listed · 1 skipped");
  addon.click(POST_KEY);
  expect(posts(addon), "and the new offer's dwell holds Post").toEqual([]);
});
