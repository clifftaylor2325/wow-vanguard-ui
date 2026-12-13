// auctionpost: Post on the Auction helper's Sell card (Modules/AuctionSell.lua) driven the way a
// player drives it, from the bag click to the last stack, with the client's message throttle and
// item lock modelled (world.ah.throttle, world.finishPost) and no caught error after any step.

import { expect, it } from "vitest";
import { chatHas, loggedIn } from "./helpers.mjs";

const HELPER = "ns.GetModule('AuctionHelper')";
const CARD = `${HELPER}.sellCard`;

// TEST-ONLY bags: 45 Linen Cloth (a commodity) in three slots, someone asking 2s a unit; a blade
// (an item) in bag 0 slot 2, someone asking 50s for one; the game's names for the auction lengths;
// the throttle modelled.
const BAGS = `__wfgWorld.items[2589].commodity = true
  __wfgWorld.items[9999] = { name = "TEST-ONLY Blade", icon = "TEST-ONLY-BLADE", level = 25, suffix = 7 }
  __wfgWorld.bags[0][3] = { itemID = 2589, count = 20 }
  __wfgWorld.bags[1][1] = { itemID = 2589, count = 20 }
  __wfgWorld.bags[1][2] = { itemID = 2589, count = 5 }
  __wfgWorld.bags[0][2] = { itemID = 9999, count = 1 }
  __wfgWorld.ah.commodities[2589] = { { unitPrice = 200, quantity = 10 } }
  __wfgWorld.ah.items[9999] = { { buyoutAmount = 5000, quantity = 1 } }
  __wfgWorld.ah.throttle = true
  AUCTION_DURATION_ONE, AUCTION_DURATION_TWO = "TEST-ONLY 12 Hours", "TEST-ONLY 24 Hours"`;

// A logged-in addon at the TEST-ONLY auction house, on the helper's Posting tab (extra Lua runs before login).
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

// The restricted calls so far, as [fn, clicked, args...] (an item location as "bag:slot").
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

// The sell card as the player sees it: [item on it, Post on, the count line, the guide's line].
const card = (addon) => addon.eval(`local c = ${CARD} return { ${HELPER}.sell ~= nil, c.post:IsEnabled(), c.status:GetText(), c.guide:GetText() }`);

// Bag item `slot` of bag 0 clicked (the window stays on Posting), and the price check answered
// with `event` once it is sent (searches go a second apart).
function bagClick(addon, slot, event, payload) {
  addon.world.postFromBag(0, slot);
  addon.advance(1);
  addon.fire(event, payload);
}

it("Post on a commodity, end to end: bag click, price check, the whole lot in one press through the throttle", () => {
  const addon = atPosting();
  expect([card(addon), errors(addon)], "the Posting tab: nothing on the card, no error").toEqual([[false, false, "", "Drop an item on the slot, or click one in your bags."], []]);
  addon.world.postFromBag(0, 3);
  expect(addon.eval("local q = __wfgWorld.ah.queries[#__wfgWorld.ah.queries] return { q.fn, q.args[1].itemID }"), "the bag click: the item's price check is sent").toEqual(["SendSellSearchQuery", 2589]);
  expect(card(addon)[3], "the price check not answered yet").toBe("Checking what it sells for...");
  addon.fire("COMMODITY_SEARCH_RESULTS_UPDATED", 2589);
  expect([card(addon), errors(addon)], "priced 1s under 2s: all 45 (the three slots, the game's count), Post on").toEqual([[true, true, "posted 0 of 45", "Click Post to list all 45."], []]);
  addon.click(`${CARD}.post`);
  expect([posts(addon), card(addon), errors(addon)], "one call for the whole lot; sent, not counted yet, and Post waits").toEqual([[["PostCommodity", true, "0:3", 1, 45, 100, "nil"]], [true, false, "posted 0 of 45", "Sent: waiting for the auction house..."], []]);
  addon.world.finishPost(501);
  expect([card(addon), errors(addon)], "the house listed it: all 45 counted, the card finished").toEqual([[false, false, "posted 45 of 45", "Finished: posted 45 of 45. Drop the next item to sell more."], []]);
  expect([posts(addon).length, posts(addon).every((p) => p[1]), errors(addon)], "nothing more, every post from a click, no error").toEqual([1, true, []]);
});

it("Post on an item, end to end: the bid and buyout in whole silver where the game takes no copper", () => {
  const addon = atPosting("__wfgWorld.ah.copper = false SetCVar('auctionHouseDurationDropdown', 2)");
  bagClick(addon, 2, "ITEM_SEARCH_RESULTS_UPDATED", { itemID: 9999 });
  addon.type(`${CARD}.bid`, "10s 50c");
  expect([card(addon), errors(addon)], "one blade; the bid under the buyout").toEqual([[true, true, "posted 0 of 1", "Click Post to list it."], []]);
  addon.click(`${CARD}.post`);
  expect([posts(addon), card(addon)], "the blade for the length last used, bid 10s 50c up to 11s, buyout 49s").toEqual([[["PostItem", true, "0:2", 2, 1, 1100, 4900]], [true, false, "posted 0 of 1", "Sent: waiting for the auction house..."]]);
  addon.world.finishPost(601);
  expect([addon.eval("return __wfgWorld.bags[0][2] == nil"), card(addon), errors(addon)], "the blade went up and the house said so: counted, the card finished").toEqual([true, [false, false, "posted 1 of 1", "Finished: posted 1 of 1. Drop the next item to sell more."], []]);
});

it("Post off says why on the card, and a click the game is too busy for says so in chat", () => {
  const addon = atPosting("__wfgWorld.ah.commodities[2589] = {} __wfgWorld.items[2589].sellPrice = 150");
  bagClick(addon, 3, "COMMODITY_SEARCH_RESULTS_UPDATED", 2589);
  expect(card(addon), "nothing up and no 7-day low: no price").toEqual([true, false, "posted 0 of 45", "No price found: type one in Price."]);
  addon.type(`${CARD}.price`, "1s");
  expect(card(addon)[3], "1s a unit is under the vendor's 1s 50c").toBe("Raise the price: after the house's cut it's under what a vendor pays.");
  addon.type(`${CARD}.price`, "2s");
  addon.eval("__wfgWorld.money = 10");
  addon.fire("BAG_UPDATE_DELAYED");
  expect(card(addon)[3], "10c won't pay a 3s deposit").toBe("You don't have the money for the deposit.");
  addon.eval("__wfgWorld.money = 123456 __wfgWorld.bags[0][3] = nil __wfgWorld.bags[1] = {}");
  addon.fire("BAG_UPDATE_DELAYED");
  expect(card(addon), "no linen left in the bags").toEqual([true, false, "posted 0 of 45", "It isn't in your bags now: put it on the card again."]);
  addon.eval("__wfgWorld.bags[0][3] = { itemID = 2589, count = 20 } __wfgWorld.ah.ready = false");
  addon.fire("AUCTION_HOUSE_THROTTLED_MESSAGE_SENT");
  expect(card(addon), "a message sent: the game is busy").toEqual([true, false, "posted 0 of 45", "Waiting for the auction house to be ready..."]);
  addon.eval("__wfgWorld.ah.ready = true");
  addon.fire("AUCTION_HOUSE_THROTTLED_SYSTEM_READY");
  addon.eval("__wfgWorld.ah.ready = false");
  addon.click(`${CARD}.post`);
  expect([posts(addon), chatHas(addon, /Can't post yet: waiting for the auction house\./), card(addon)[1]], "busy since the paint: no post, chat says why, Post goes off").toEqual([[], true, false]);
  bagClick(addon, 2, "ITEM_SEARCH_RESULTS_UPDATED", { itemID: 9999 });
  addon.type(`${CARD}.bid`, "60s");
  expect(card(addon)[3], "a bid over the 49s buyout").toBe("Lower the bid: it must be under the buyout.");
  addon.click(`${CARD}.stop`);
  addon.eval(`${HELPER}.Post()`);
  expect([card(addon), posts(addon), errors(addon)], "nothing on the card: Post does nothing, and no error").toEqual([[false, false, "posted 0 of 1", "Finished: posted 0 of 1. Drop the next item to sell more."], [], []]);
});

it("Post says in chat what it sends, and what the game answers within 3 seconds of the click", () => {
  const addon = atPosting();
  // What chat has said after "Post: " so far.
  const said = () => Array.from(addon.chat()).filter((line) => /Post: /.test(line)).map((line) => line.replace(/^.*Post: /, ""));
  bagClick(addon, 3, "COMMODITY_SEARCH_RESULTS_UPDATED", 2589);
  addon.fire("AUCTION_HOUSE_POST_ERROR");
  expect(said(), "an answer before any click says nothing").toEqual([]);
  addon.type(`${CARD}.qty`, "5");
  addon.click(`${CARD}.post`);
  addon.fire("UI_ERROR_MESSAGE", 1, "TEST-ONLY Internal auction error");
  addon.fire("AUCTION_HOUSE_SHOW_ERROR", 3);
  addon.fire("AUCTION_HOUSE_SHOW_ERROR", 10);
  addon.fire("AUCTION_HOUSE_SHOW_ERROR", 99);
  addon.fire("ADDON_ACTION_BLOCKED", "TEST-ONLY OtherAddon", "TEST-ONLY Other()");
  addon.fire("ADDON_ACTION_FORBIDDEN", "Vanguard", "C_AuctionHouse.PostCommodity()");
  addon.eval(`__wfgStub.fire("UI_ERROR_MESSAGE", 1, __wfgWorld.secret("TEST-ONLY hidden"))`);
  addon.fire("AUCTION_HOUSE_POST_ERROR");
  expect(said(), "the stack sent, then each answer; another addon's blocked call is not ours; a secret text is ?").toEqual([
    "sending 5 at 1s 0c each (TEST-ONLY 12 Hours).",
    "the game said \"TEST-ONLY Internal auction error\".",
    "the auction house sent error 3.",
    "the auction house sent error 10 (DatabaseError).",
    "the auction house sent error 99.",
    "the game blocked C_AuctionHouse.PostCommodity().",
    "the game said \"?\".",
    "the auction house refused it.",
  ]);
  expect(card(addon).slice(2), "the guide shows the game's last answer until the next click").toEqual(["posted 0 of 5", "The auction house refused it."]);
  addon.eval("__wfgStub.now = __wfgStub.now + 4");
  addon.fire("AUCTION_HOUSE_POST_WARNING");
  expect([said().length, errors(addon)], "4 seconds on, an answer is no longer the click's; no error").toEqual([8, []]);
});

it("a bag click while on Posting keeps the window on Posting; from the game's Buy or Sell it shows the game's sell page", () => {
  const addon = atPosting();
  // Which page shows: [Posting's page showing, the window's title, the game's mode named (under the host, while Posting shows)].
  const page = () => addon.eval(`local w = AuctionHouseFrame
    local mode = "none" for k, v in pairs(AuctionHouseFrameDisplayMode) do if v == w.displayMode then mode = k end end
    return { Vanguard_AuctionSelling:IsVisible(), w.TitleContainer.TitleText:GetText(), mode }`);
  addon.world.postFromBag(0, 3);
  const guide = addon.eval(`local c = ${CARD} return { c.guide:GetBottom() >= c:GetBottom(), c.steps[4]:GetRight() <= c:GetRight() }`);
  expect(guide, "the guide's steps and line inside the Sell card").toEqual([true, true]);
  expect([page(), card(addon)[0], errors(addon)], "the item on the card, and Posting still open (the game's own sell page beneath it)").toEqual([[true, "Posting", "CommoditiesSell"], true, []]);
  addon.eval("AuctionHouseFrame:SetDisplayMode(AuctionHouseFrameDisplayMode.Buy)");
  addon.world.postFromBag(0, 2);
  expect([page(), card(addon)[0], errors(addon)], "from Buy: the game's own sell page, and the item on the Posting card too").toEqual([[false, "Sell", "ItemSell"], true, []]);
  addon.click(`${HELPER}.tabs[2]`);
  addon.eval("AuctionHouseFrame:SetDisplayMode(AuctionHouseFrameDisplayMode.ItemSell)");
  addon.world.postFromBag(0, 3);
  expect(page(), "Posting, then the game's Sell: a bag click on a commodity stays on the game's sell page, its commodity one (B0)").toEqual([false, "Sell", "CommoditiesSell"]);
});

it("the game's own confirm box is closed when it answers a Vanguard post, and left alone outside the click's 3 seconds", () => {
  const addon = atPosting("__wfgWorld.ah.needsConfirm = true");
  bagClick(addon, 3, "COMMODITY_SEARCH_RESULTS_UPDATED", 2589);
  // The game's handler shows its box, then the event reaches us; true when the box is still up.
  const warn = () => {
    addon.eval(`StaticPopup_Show("AUCTION_HOUSE_POST_WARNING")`);
    addon.fire("AUCTION_HOUSE_POST_WARNING");
    return addon.eval(`return __wfgWorld.popups.AUCTION_HOUSE_POST_WARNING ~= nil`);
  };
  addon.click(`${CARD}.post`);
  expect(warn(), "shown until the next frame").toBe(true);
  addon.advance(0.1);
  expect([addon.eval(`return __wfgWorld.popups.AUCTION_HOUSE_POST_WARNING ~= nil`), addon.eval(`return ${CARD}.post.text:GetText()`), chatHas(addon, /the game wants it confirmed/), errors(addon)], "closed, Post reads Confirm, chat says it").toEqual([false, "Confirm", true, []]);
  addon.eval("__wfgStub.now = __wfgStub.now + 4");
  expect(warn() && (addon.advance(0.1), addon.eval(`return __wfgWorld.popups.AUCTION_HOUSE_POST_WARNING ~= nil`)), "the game's own Sell tab warning is not touched").toBe(true);
});

it("the sell card keeps its item's icon, with no error, once the item's last stack leaves the bags", () => {
  const addon = atPosting();
  bagClick(addon, 2, "ITEM_SEARCH_RESULTS_UPDATED", { itemID: 9999 });
  addon.eval("__wfgWorld.bags[0][2] = nil");
  addon.fire("BAG_UPDATE_DELAYED");
  addon.fire("AUCTION_HOUSE_THROTTLED_MESSAGE_SENT");
  const icon = addon.eval(`return ${CARD}.icon:GetTexture()`);
  expect([card(addon)[3], icon, errors(addon)], "the slot emptied: the card says so and still shows the blade").toEqual(["It isn't in your bags now: put it on the card again.", "TEST-ONLY-BLADE", []]);
});

// A sale of 5 of the 45 linen as one lot, in the world where the house answers a post itself (the next
// timer tick) unless `refuse` ("error", "drop" or "silent", as a Lua string) says it does not.
function linenSale(refuse = "nil", extra = "") {
  const addon = atPosting(`__wfgWorld.ah.throttle = false __wfgWorld.ah.refuse = ${refuse} ${extra}`);
  bagClick(addon, 3, "COMMODITY_SEARCH_RESULTS_UPDATED", 2589);
  addon.type(`${CARD}.qty`, "5");
  return addon;
}

// What a post sent and not answered shows: the count not moved, Post off, the guide waiting.
const WAITING = [true, false, "posted 0 of 5", "Sent: waiting for the auction house..."];
// The same sale with Post on again, and the sentence a refusal leaves on the card.
const again = (sentence) => [true, true, "posted 0 of 5", sentence];
// What the card shows once all 5 are listed.
const LISTED = [false, false, "posted 5 of 5", "Finished: posted 5 of 5. Drop the next item to sell more."];

it("a post is counted when the house says it was listed, not when the call returns", () => {
  const addon = linenSale();
  addon.click(`${CARD}.post`);
  expect([card(addon), posts(addon).length], "sent: nothing counted, Post off").toEqual([WAITING, 1]);
  addon.eval(`${HELPER}.Post()`);
  expect([posts(addon).length, card(addon)[2], chatHas(addon, /Can't post yet: waiting for the auction house\./)], "a second Post does nothing").toEqual([1, "posted 0 of 5", true]);
  addon.update(0);
  expect([card(addon), errors(addon)], "AUCTION_HOUSE_AUCTION_CREATED: all 5 counted, the card finished").toEqual([LISTED, []]);
  addon.advance(30);
  expect([posts(addon).length, card(addon)[2]], "the wait's timer finds nothing to settle").toEqual([1, "posted 5 of 5"]);
});

it("two AUCTION_HOUSE_AUCTION_CREATED for one post count it once", () => {
  const addon = linenSale('"silent"');
  addon.click(`${CARD}.post`);
  addon.eval(`__sale = ${HELPER}.sell`);
  addon.fire("AUCTION_HOUSE_AUCTION_CREATED", 1);
  addon.fire("AUCTION_HOUSE_AUCTION_CREATED", 2);
  expect([card(addon), addon.eval("return __sale.done"), errors(addon)], "the 5 counted once, the card finished").toEqual([LISTED, 5, []]);
  addon.fire("AUCTION_HOUSE_AUCTION_CREATED", 3);
  expect(addon.eval("return __sale.done"), "a list event with nothing sent counts nothing").toBe(5);
});

it("a refused post counts nothing: each of the game's refusals leaves the same sale with Post on and the reason on the card", () => {
  const refusals = [
    ["AUCTION_HOUSE_POST_ERROR", [], "Nothing was listed: the auction house refused it."],
    ["AUCTION_HOUSE_SHOW_ERROR", [10], "Nothing was listed: the auction house sent error 10 (DatabaseError)."],
    ["AUCTION_HOUSE_THROTTLED_MESSAGE_DROPPED", [], "Nothing was listed: the game dropped it (too many messages at once)."],
    ["AUCTION_MULTISELL_FAILURE", [], "Nothing was listed: the auction house refused it."],
    ["ADDON_ACTION_BLOCKED", ["Vanguard", "C_AuctionHouse.PostCommodity()"], "Nothing was listed: the game blocked C_AuctionHouse.PostCommodity()."],
    ["ADDON_ACTION_FORBIDDEN", ["Vanguard", "C_AuctionHouse.PostCommodity()"], "Nothing was listed: the game blocked C_AuctionHouse.PostCommodity()."],
  ];
  for (const [event, values, sentence] of refusals) {
    const addon = linenSale('"silent"');
    addon.click(`${CARD}.post`);
    addon.fire(event, ...values);
    expect([card(addon), errors(addon)], `${event}: not counted, the same sale, the reason`).toEqual([again(sentence), []]);
    addon.advance(30);
    expect([posts(addon).length, card(addon)[2]], `${event}: nothing sent again, no late count`).toEqual([1, "posted 0 of 5"]);
    addon.click(`${CARD}.post`);
    expect(posts(addon).map((p) => [p[0], p[1], p[2], p[4]]), `${event}: the next click posts the same 5 from the same slot`).toEqual([["PostCommodity", true, "0:3", 5], ["PostCommodity", true, "0:3", 5]]);
  }
});

it("what is not a refusal leaves a post waiting: another addon's blocked call, the game's error line, the confirm ask", () => {
  const addon = linenSale('"silent"');
  addon.click(`${CARD}.post`);
  addon.fire("ADDON_ACTION_BLOCKED", "TEST-ONLY OtherAddon", "TEST-ONLY Other()");
  addon.fire("UI_ERROR_MESSAGE", 1, "TEST-ONLY Internal auction error");
  addon.fire("AUCTION_HOUSE_POST_WARNING");
  expect([card(addon).slice(0, 3), addon.eval(`return ${HELPER}.sending ~= nil`), errors(addon)], "still sent, not counted, not ended").toEqual([[true, false, "posted 0 of 5"], true, []]);
});

it("the house's own refusals (world.ah.refuse) end a post the same way", () => {
  for (const [refuse, sentence] of [["error", "Nothing was listed: the auction house refused it."], ["drop", "Nothing was listed: the game dropped it (too many messages at once)."]]) {
    const addon = linenSale(`"${refuse}"`);
    addon.click(`${CARD}.post`);
    expect(card(addon), `${refuse}: waiting until the house answers`).toEqual(WAITING);
    addon.update(0);
    expect([card(addon), errors(addon)], `${refuse}: nothing counted, Post on again`).toEqual([again(sentence), []]);
  }
});

it("no answer within AH.POST_WAIT: units gone from the slot count it as listed, units still there do not", () => {
  const wait = `${HELPER}.POST_WAIT`;
  // A fresh sale, one stack sent and never answered, `change` made to the bags, and the wait run out.
  const gone = (change) => {
    const addon = linenSale('"silent"');
    addon.click(`${CARD}.post`);
    addon.eval(change);
    addon.advance(addon.eval(`return ${wait}`) - 1);
    expect(card(addon), "still waiting before the wait is over").toEqual(WAITING);
    addon.advance(2);
    return addon;
  };
  expect(card(gone("__wfgWorld.bags[0][3].count = 15")), "45 down to 40: the 5 sent left, counted").toEqual(LISTED);
  expect(card(gone("__wfgWorld.bags[0][3] = nil")), "the slot is empty: counted").toEqual(LISTED);
  const kept = gone("__wfgWorld.bags[0][3].count = 18");
  expect([card(kept), posts(kept).length, chatHas(kept, /Post: the game did not answer; check Your auctions before posting again\./), errors(kept)], "45 down to 43 is not 5 gone: not counted, the card says to check Your auctions").toEqual([again("The game did not answer; check Your auctions before posting again."), 1, true, []]);
  const untouched = gone("local x = 1");
  expect([card(untouched)[2], posts(untouched).length], "the slot unchanged: not counted, and nothing sent again").toEqual(["posted 0 of 5", 1]);
});

it("a confirmed post is sent, then counted only when the house says it was listed", () => {
  const addon = linenSale("nil", "__wfgWorld.ah.needsConfirm = true");
  addon.click(`${CARD}.post`);
  expect([card(addon), addon.eval(`return ${CARD}.post.text:GetText()`)], "the game asks: nothing sent, nothing counted, Post reads Confirm").toEqual([[true, true, "posted 0 of 5", "The game asks you to confirm this price: click Confirm."], "Confirm"]);
  addon.click(`${CARD}.post`);
  expect([posts(addon).map((p) => [p[0], p[1]]), card(addon)], "Confirm: sent, not counted").toEqual([[["PostCommodity", true], ["ConfirmPostCommodity", true]], WAITING]);
  addon.update(0);
  expect([card(addon), errors(addon)], "listed: counted").toEqual([LISTED, []]);
  const refused = linenSale('"error"', "__wfgWorld.ah.needsConfirm = true");
  refused.click(`${CARD}.post`);
  refused.click(`${CARD}.post`);
  refused.update(0);
  expect(card(refused), "a confirm the house refuses counts nothing").toEqual(again("Nothing was listed: the auction house refused it."));
});

it("a listing that comes after the card moved on counts for the sale that was posted and never touches the card's sale", () => {
  const stopped = linenSale('"silent"');
  stopped.click(`${CARD}.post`);
  stopped.eval(`__old = ${HELPER}.sell`);
  stopped.click(`${CARD}.stop`);
  stopped.fire("AUCTION_HOUSE_AUCTION_CREATED", 1);
  expect([card(stopped), stopped.eval("return __old.done"), stopped.eval(`return ${CARD}.status:GetText()`)], "Stop, then listed: the sale and the finished line count it, the card stays empty").toEqual([LISTED, 5, "posted 5 of 5"]);
  const moved = linenSale('"silent"');
  moved.click(`${CARD}.post`);
  moved.eval(`__old = ${HELPER}.sell`);
  bagClick(moved, 2, "ITEM_SEARCH_RESULTS_UPDATED", { itemID: 9999 });
  expect(card(moved).slice(0, 2), "the blade is on the card, Post off while the linen is unanswered").toEqual([true, false]);
  expect(posts(moved).length + moved.eval("local n = 0 for _, q in ipairs(__wfgWorld.ah.queries) do if q.fn == 'SendSellSearchQuery' then n = n + 1 end end return n"), "the blade's price check waits in the queue while the linen post is unanswered: only the linen's check and its post were sent").toBe(2);
  moved.fire("AUCTION_HOUSE_AUCTION_CREATED", 1);
  moved.advance(1);
  moved.fire("ITEM_SEARCH_RESULTS_UPDATED", { itemID: 9999 });
  expect([moved.eval("return __old.done"), moved.eval(`local s = ${HELPER}.sell return { s.id, s.done, s.qty }`), card(moved), errors(moved)], "the linen counted, the blade's sale as it was, Post on").toEqual([5, [9999, 0, 1], [true, true, "posted 0 of 1", "Click Post to list it."], []]);
  const refused = linenSale('"silent"');
  refused.click(`${CARD}.post`);
  bagClick(refused, 2, "ITEM_SEARCH_RESULTS_UPDATED", { itemID: 9999 });
  refused.fire("AUCTION_HOUSE_POST_ERROR");
  refused.advance(1);
  refused.fire("ITEM_SEARCH_RESULTS_UPDATED", { itemID: 9999 });
  expect([card(refused), refused.eval(`return ${HELPER}.sell.answer`)], "a refusal of the linen leaves the blade's guide alone").toEqual([[true, true, "posted 0 of 1", "Click Post to list it."], null]);
});

it("every restricted call still comes from a click: no retry after a refusal, a silence or a count", () => {
  for (const refuse of ['"error"', '"silent"', "nil"]) {
    const addon = linenSale(refuse);
    addon.click(`${CARD}.post`);
    addon.advance(30);
    addon.fire("AUCTION_HOUSE_THROTTLED_SYSTEM_READY");
    addon.fire("BAG_UPDATE_DELAYED");
    expect([posts(addon).length, posts(addon).every((p) => p[1]), errors(addon)], `${refuse}: one call, from the click`).toEqual([1, true, []]);
  }
});

it("a post waiting for the game's word when the house closes is forgotten: the next visit is not blocked, the old timer is quiet", () => {
  const addon = linenSale('"silent"');
  addon.click(`${CARD}.post`);
  addon.world.closeAuctionHouse();
  expect(addon.eval(`return ${HELPER}.sending == nil and ${HELPER}.postSale == nil and ${HELPER}.postAt == nil`), "nothing in flight after the close").toBe(true);
  addon.world.openAuctionHouse();
  addon.update(0);
  addon.advance(addon.eval(`return ${HELPER}.POST_WAIT`) + 1);
  expect([addon.eval(`return ${HELPER}.sending`), errors(addon), chatHas(addon, /the game did not answer/)], "no wait ending in the new visit").toEqual([null, [], false]);
});

it("while a post waits for the game's word no search goes out and no purchase is sent, so the next error is the post's alone", () => {
  const addon = linenSale('"silent"');
  addon.click(`${CARD}.post`);
  const before = addon.eval("return #__wfgWorld.ah.queries");
  addon.eval(`${HELPER}.Queue({ owned = true })`);
  addon.advance(2);
  expect(addon.eval("return #__wfgWorld.ah.queries"), "the commodity post holds the queue, as a multisell does").toBe(before);
  addon.eval(`${HELPER}.buy = { phase = "confirm", commodity = true, itemID = 2589, quantity = 1, unit = 1, total = 1, key = C_AuctionHouse.MakeItemKey(2589) }`);
  addon.eval("__wfgWorld.ah.quote = { itemID = 2589, quantity = 1, total = 1, at = GetTime() }");
  addon.eval(`${HELPER}.PressConfirm()`);
  expect([addon.eval(`return ${HELPER}.buy.phase`), addon.eval(`return ${HELPER}.buyNote`), posts(addon).length], "Buy is refused while the post is out: the offer stays, nothing sent").toEqual(["confirm", "The auction house is busy: press again in a moment.", 1]);
  addon.eval(`${HELPER}.buy = nil`);
  addon.fire("AUCTION_HOUSE_AUCTION_CREATED", 1);
  addon.advance(2);
  expect([addon.eval("return #__wfgWorld.ah.queries") > before, errors(addon)], "the post answered: the held search goes").toEqual([true, []]);
});

it("a post is refused while a purchase waits for the game's word", () => {
  const addon = linenSale();
  addon.eval(`${HELPER}.buy = { phase = "sending", commodity = true, itemID = 2589, quantity = 1 }`);
  addon.eval(`${HELPER}.PaintSell()`);
  addon.click(`${CARD}.post`);
  expect([posts(addon).length, card(addon)[3]], "no post is sent while the purchase is out").toEqual([0, "Waiting for the auction house to be ready..."]);
  addon.eval(`${HELPER}.buy = nil`);
  addon.eval(`${HELPER}.PaintSell()`);
  addon.click(`${CARD}.post`);
  expect(posts(addon).length, "the purchase over: the post goes").toBe(1);
});
