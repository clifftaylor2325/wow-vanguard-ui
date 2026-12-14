// auctionbook: the Ledger page (Modules/AuctionBook.lua) and what it reads from the ledger (Modules/AuctionLedger.lua): sales,
// expiries and cancels by day and by item with totals after the house's cut, purchases from the buyer's invoice, the deposit
// recorded when a post is listed, a sale seen at the house and again in the mail counted once, auction mail known by its
// invoice and subject and never by its sender, the page in the page row with its headers, scrolling and empty state, and
// its text fit.

import { expect, it } from "vitest";
import { createAddon } from "../lib/lua-harness.mjs";
import { SETUP_DONE, loggedIn } from "./helpers.mjs";

const HELPER = "ns.GetModule('AuctionHelper')";
const BOOK = `${HELPER}.bookPage`;
const TABLE = `${BOOK}.table`;
const CARD = `${HELPER}.sellCard`;

// TEST-ONLY: a wall clock a test moves (__now), Strange Dust and linen (commodities) and a blade, bags to post from, and the
// game's subject lines for an auction that ran out and one cancelled. The mail's sender is a player's name on purpose:
// the ledger must not know auction mail by it.
const ENV = `
  __now = 1790000000
  time = function() return __now end
  __wfgWorld.items[10940] = { name = "Strange Dust", icon = "TEST-ONLY-DUST", commodity = true }
  __wfgWorld.items[2589].commodity = true
  __wfgWorld.items[9999] = { name = "TEST-ONLY Blade", icon = "TEST-ONLY-BLADE", level = 25 }
  __wfgWorld.bags[0][3] = { itemID = 2589, count = 20 }
  __wfgWorld.bags[0][2] = { itemID = 9999, count = 3 }
  __wfgWorld.ah.commodities[2589] = { { unitPrice = 200, quantity = 10 } }
  __wfgWorld.ah.items[9999] = { { buyoutAmount = 5000, quantity = 1 } }
  __wfgWorld.ah.multisellManual = true
  AUCTION_EXPIRED_MAIL_SUBJECT = "TEST-ONLY Auction expired: %s"
  AUCTION_REMOVED_MAIL_SUBJECT = "TEST-ONLY Auction cancelled: %s"
`;

// A logged-in addon at the TEST-ONLY auction house on the Ledger page (extra Lua runs before login).
function atLedger(extra = "") {
  const addon = loggedIn(ENV + extra);
  addon.world.openAuctionHouse();
  addon.update(0);
  addon.click(`${HELPER}.tabs[3]`);
  return addon;
}

// A mail under a sender that is no auction house: an invoice of `type` for `count` of an item, `bid` copper, the house's
// `cut`, the other player (none for a commodity, which names no one), `days` left.
const invoice = (type, name, bid, count, cut = 0, days = 29.9, player = "nil") => `{ sender = "TEST-ONLY Some Player", subject = "TEST-ONLY invoice", daysLeft = ${days},
  invoice = { type = "${type}", itemName = "${name}", playerName = ${player}, bid = ${bid}, buyout = ${bid}, count = ${count}, deposit = 10, consignment = ${cut} } }`;
// A seller's invoice (an auction sold) from invoice().
const sale = (name, bid, count, cut, days, player) => invoice("seller", name, bid, count, cut, days, player);
// A buyer's invoice (a purchase) from invoice().
const purchase = (name, bid, count, days, player = '"TEST-ONLY Seller"') => invoice("buyer", name, bid, count, 0, days, player);
// A mail with one of the game's subject lines (`line` "expired" or "cancelled"), `qty` of the item back with it.
const ended = (line, name, qty, days = 29.5) => `{ sender = "TEST-ONLY Some Player", subject = "TEST-ONLY Auction ${line}: ${name}", daysLeft = ${days}, firstItemQuantity = ${qty} }`;

// The mailbox holds these mails, and the inbox is read.
function mailbox(addon, mails) {
  addon.eval(`__wfgWorld.mail = { ${mails.join(",\n")} }`);
  addon.world.openMailbox();
}

// The ledger's records, oldest first: [kind, name, units, amount, the house's cut, from an event, from a mail].
const records = (addon) => {
  const out = addon.eval(`local out = {}
    for i, r in ipairs(ns.AuctionLedger.Book().records) do
      out[i] = { r.kind, r.name or false, r.qty, r.amount or false, r.cut or false, r.auction ~= nil, r.mail ~= nil }
    end
    return out`);
  return Array.isArray(out) ? out : [];
};

// The page's rows as painted: a header is its text and what it sold; a record is [item, what, qty, amount, when].
const rows = (addon) => {
  const out = addon.eval(`local out, t = {}, ${TABLE}
    for i, r in ipairs(t.rows) do
      if r:IsShown() then
        local c = r.cells
        out[#out + 1] = r.item.header and { "#" .. r.name:GetText(), c.qty:GetText(), c.amount:GetText() }
          or { r.name:GetText(), c.what:GetText(), c.qty:GetText(), c.amount:GetText(), c.time:GetText() }
      end
    end
    return out`);
  return Array.isArray(out) ? out : [];
};

// The line under the table.
const footer = (addon) => addon.eval(`return ${TABLE}.foot:GetText()`);

// A record put in the ledger as the events and mail would (kind, name, units, copper, cut, seconds ago).
const note = (addon, kind, name, qty, amount, cut, ago) => addon.eval(`ns.AuctionLedger.Note({ kind = "${kind}", name = "${name}", qty = ${qty}, amount = ${amount}, cut = ${cut}, t = __now - ${ago} })`);

// How many errors the addon has caught.
const errors = (addon) => addon.eval("return #ns.errors");

it("the Ledger page is the third in the page row: its tab names the window, the others hide, and it shows with an empty state", () => {
  const addon = atLedger();
  expect(addon.eval(`return { #${HELPER}.tabs, ${HELPER}.tabs[3].label:GetText(), ${HELPER}.hostPage, ${BOOK}:IsShown(), ${HELPER}.pages[1]:IsShown(), ${HELPER}.pages[2]:IsShown() }`), "three tabs, the third picked").toEqual([3, "Ledger", 3, true, false, false]);
  expect(addon.eval("return AuctionHouseFrame.TitleContainer.TitleText:GetText()"), "the window is named for the page").toBe("Ledger");
  expect([rows(addon), footer(addon), addon.eval(`return ${TABLE}.status:GetText()`)], "no records: no rows, no totals, and what the page is for").toEqual([[], "", "Nothing in the ledger yet. Sales and purchases are noted from the mail, and a deposit when a post goes up."]);
  expect(errors(addon)).toBe(0);
});

it("by day: each day is a section header with its sales after the cut and its records under it, newest first; the totals add it all up", () => {
  const addon = atLedger();
  note(addon, "cancelled", "TEST-ONLY Blade", 1, "nil", "nil", 2 * 86400 + 600);
  note(addon, "sold", "Linen Cloth", 10, 1000, 50, 86400 + 600);
  note(addon, "sold", "Strange Dust", 20, 2000, 100, 120);
  note(addon, "sold", "TEST-ONLY Blade", 1, 4000, 200, 60);
  note(addon, "expired", "Strange Dust", 5, "nil", "nil", 30);
  expect(rows(addon), "today, yesterday, 2 days ago; each sale after its cut").toEqual([
    ["#TODAY · SOLD 2 OF 3", "x 21", "57s 0c"],
    ["Strange Dust", "Expired", "x 5", "", "today"],
    ["TEST-ONLY Blade", "Sold", "x 1", "38s 0c", "today"],
    ["Strange Dust", "Sold", "x 20", "19s 0c", "today"],
    ["#YESTERDAY · SOLD 1 OF 1", "x 10", "9s 50c"],
    ["Linen Cloth", "Sold", "x 10", "9s 50c", "yesterday"],
    ["#2 DAYS AGO", "", ""],
    ["TEST-ONLY Blade", "Cancelled", "x 1", "", "2 days ago"],
  ]);
  expect(footer(addon), "31 sold for 66s 50c after the cut; the expiry and the cancel counted as units").toBe("Sold 31, 66s 50c after the cut · Bought 0, 0c · Deposits 0c · Expired 5 · Cancelled 1");
});

it("the totals line sits under the last row, not across the middle rows (Cliff, 0.9.16)", () => {
  const addon = atLedger();
  note(addon, "sold", "Linen Cloth", 10, 1000, 50, 120);
  const [footTop, lastBottom, tableBottom] = addon.eval(`local t = ${TABLE} return { t.foot:GetTop(), t.rows[#t.rows]:GetBottom(), t:GetBottom() }`);
  expect(footTop <= lastBottom && footTop > tableBottom, "below the last row, inside the table").toBe(true);
  expect(errors(addon)).toBe(0);
});

it("by item: each item is a section header in name order with its sales after the cut", () => {
  const addon = atLedger();
  note(addon, "sold", "TEST-ONLY Blade", 1, 4200, 210, 86400 + 600);
  note(addon, "sold", "Strange Dust", 20, 2000, 100, 120);
  note(addon, "sold", "TEST-ONLY Blade", 1, 4000, 200, 60);
  addon.eval(`${HELPER}.bookView = "item" ${HELPER}.PaintBook()`);
  expect(rows(addon).map((r) => r[0]), "Strange Dust, then the blade").toEqual(["#STRANGE DUST · SOLD 1 OF 1", "Strange Dust", "#TEST-ONLY BLADE · SOLD 2 OF 2", "TEST-ONLY Blade", "TEST-ONLY Blade"]);
  expect(rows(addon)[2], "the blade's two sales after their cuts").toEqual(["#TEST-ONLY BLADE · SOLD 2 OF 2", "x 2", "77s 90c"]);
});

it("the view choice starts on the card's text edge, with the heading and the table (Cliff's Ledger, 0.9.16: it stood 64 in)", () => {
  const addon = atLedger();
  expect(addon.eval(`local t = ${TABLE} local c = t:GetParent()
    return { c.view.segments[1]:GetLeft() - c:GetLeft(), c.title:GetLeft() - c:GetLeft(), t:GetLeft() - c:GetLeft() }`)).toEqual([0, 0, 0]);
});

it("the view choice switches between the days and the items", () => {
  const addon = atLedger();
  note(addon, "sold", "Strange Dust", 20, 2000, 100, 60);
  const choice = `${BOOK}.table:GetParent().view`;
  expect(addon.eval(`local v = ${choice} return v.segments ~= nil`), "two segments").toBe(true);
  addon.eval(`local v = ${choice} v.segments[2]:GetScript("OnClick")(v.segments[2])`);
  expect(addon.eval(`return ${HELPER}.bookView`), "by item").toBe("item");
  expect(rows(addon)[0][0]).toBe("#STRANGE DUST · SOLD 1 OF 1");
});

it("a sale seen at the house and again in the mail counts once, the mail's price and cut standing, and the mail's sender is no part of knowing it", () => {
  const addon = atLedger(`__wfgWorld.ah.owned = { { auctionID = 504, itemKey = { itemID = 9999 }, status = 1, quantity = 1, buyoutAmount = 4000 } }`);
  addon.fire("OWNED_AUCTIONS_UPDATED");
  expect(records(addon), "the house's sold row: a sale before any cut is known").toEqual([["sold", "TEST-ONLY Blade", 1, 4000, false, true, false]]);
  expect(rows(addon)[0], "its day sold it whole until its mail is read").toEqual(["#TODAY · SOLD 1 OF 1", "x 1", "40s 0c"]);
  addon.eval("__now = __now + 180");
  mailbox(addon, [sale("TEST-ONLY Blade", 4000, 1, 200)]);
  addon.fire("MAIL_INBOX_UPDATE");
  expect(records(addon), "minutes later the mail joins the one record: its cut is kept").toEqual([["sold", "TEST-ONLY Blade", 1, 4000, 200, true, true]]);
  expect(rows(addon)[0], "after the cut").toEqual(["#TODAY · SOLD 1 OF 1", "x 1", "38s 0c"]);
  expect(footer(addon).startsWith("Sold 1, 38s 0c after the cut"), "the total follows").toBe(true);
  expect(errors(addon)).toBe(0);
});

it("a sale only the mail tells of, a commodity's invoice that names no buyer, and a sale under any sender name are each one record", () => {
  const addon = atLedger();
  mailbox(addon, [sale("Strange Dust", 2000, 20, 100, 29.9, "nil"), sale("TEST-ONLY Blade", 4000, 1, 200, 29.8, '"TEST-ONLY Buyer"')]);
  addon.fire("MAIL_INBOX_UPDATE");
  addon.fire("MAIL_INBOX_UPDATE");
  expect(records(addon), "both, once however often the inbox is read").toEqual([
    ["sold", "Strange Dust", 20, 2000, 100, false, true],
    ["sold", "TEST-ONLY Blade", 1, 4000, 200, false, true],
  ]);
  expect(errors(addon)).toBe(0);
});

it("a purchase is recorded from the buyer's invoice once, shown as bought, and left out of the item's history", () => {
  const addon = atLedger();
  mailbox(addon, [purchase("Strange Dust", 1500, 20, 29.9), purchase("TEST-ONLY Blade", 0, 1, 29.8).replace("buyout = 0", "buyout = 7000"), purchase("Linen Cloth", 0, 1, 29.7)]);
  addon.fire("MAIL_INBOX_UPDATE");
  addon.fire("MAIL_INBOX_UPDATE");
  expect(records(addon), "a bid's price; a buyout's when the bid says nothing; none for an invoice with no price").toEqual([
    ["bought", "Strange Dust", 20, 1500, false, false, true],
    ["bought", "TEST-ONLY Blade", 1, 7000, false, false, true],
  ]);
  expect(rows(addon).filter((r) => r[1] === "Bought").map((r) => r.slice(0, 4)), "the page says what each cost").toEqual([["TEST-ONLY Blade", "Bought", "x 1", "70s 0c"], ["Strange Dust", "Bought", "x 20", "15s 0c"]]);
  expect(footer(addon).includes("Bought 21, 85s 0c"), "and the total").toBe(true);
  expect(addon.eval("return #ns.AuctionLedger.History(10940)"), "a purchase is not how the item sold").toBe(0);
});

it("expired and cancelled mail are matched on the game's subject lines, whoever sent them, and a client without a line reads none", () => {
  const addon = atLedger();
  mailbox(addon, [ended("expired", "Strange Dust", 5, 29.5), ended("cancelled", "TEST-ONLY Blade", 1, 29.4), '{ sender = "TEST-ONLY Some Player", subject = "TEST-ONLY Hello", daysLeft = 5 }']);
  expect(records(addon), "one of each").toEqual([["expired", "Strange Dust", 5, false, false, false, true], ["cancelled", "TEST-ONLY Blade", 1, false, false, false, true]]);
  addon.eval("AUCTION_REMOVED_MAIL_SUBJECT = nil __wfgWorld.mail = { " + ended("cancelled", "Linen Cloth", 2, 20) + " }");
  addon.fire("MAIL_INBOX_UPDATE");
  expect([records(addon).length, errors(addon)], "no cancelled line, no cancelled mail").toEqual([2, 0]);
});

it("an event's cancel and the mail about it, minutes later, are one record", () => {
  const addon = atLedger(`__wfgWorld.ah.owned = { { auctionID = 502, itemKey = { itemID = 9999 }, status = 0, quantity = 1, buyoutAmount = 4000 } }`);
  addon.fire("OWNED_AUCTIONS_UPDATED");
  addon.fire("AUCTION_CANCELED", 502);
  addon.eval("__now = __now + 150");
  mailbox(addon, [ended("cancelled", "TEST-ONLY Blade", 1)]);
  expect(records(addon), "one cancel, from both").toEqual([["cancelled", "TEST-ONLY Blade", 1, false, false, true, true]]);
});

it("the deposit the game quoted is recorded when the post is listed, as paid, and a refused post records none", () => {
  const addon = atLedger("__wfgWorld.ah.throttle = true");
  addon.click(`${HELPER}.tabs[2]`);
  addon.world.postFromBag(0, 3);
  addon.advance(1);
  addon.fire("COMMODITY_SEARCH_RESULTS_UPDATED", 2589);
  addon.click(`${CARD}.post`);
  expect(records(addon), "sent, not listed: nothing yet").toEqual([]);
  addon.world.finishPost(701);
  const quoted = addon.eval(`return C_AuctionHouse.CalculateCommodityDeposit(2589, ${HELPER}.Duration and 3 or 3, 20)`);
  const [kind, name, qty, amount] = records(addon)[0];
  expect([kind, name, qty, amount > 0 && amount % 100 === 0], "a deposit for the units, whole silver as the card's figure is").toEqual(["posted", "Linen Cloth", 20, true]);
  expect(amount <= quoted * 3, "from the game's own figure").toBe(true);
  addon.click(`${HELPER}.tabs[3]`);
  expect(rows(addon).some((r) => r[1] === "Deposit"), "shown on the page as a deposit").toBe(true);
  expect(footer(addon).includes("Deposits "), "and in the totals").toBe(true);
});

it("a multisell that is stopped part-way records the deposit of the auctions that went up", () => {
  const addon = atLedger();
  addon.click(`${HELPER}.tabs[2]`);
  addon.world.postFromBag(0, 2);
  addon.advance(1);
  addon.fire("ITEM_SEARCH_RESULTS_UPDATED", { itemID: 9999 });
  addon.click(`${CARD}.post`);
  addon.update(0);
  addon.eval("__wfgWorld.multisellStep()");
  addon.click(`${CARD}.stop`);
  const posted = records(addon).filter((r) => r[0] === "posted");
  expect(posted.map((r) => [r[1], r[2]]), "one of the three").toEqual([["TEST-ONLY Blade", 1]]);
  expect(addon.eval(`return ns.AuctionLedger.Posted({ id = 9999 }, nil, 1, 1)`), "no figure from the game, no record").toBe(null);
  expect(records(addon).length, "none added").toBe(1);
});

it("the ledger keeps purchases and deposits inside their own cap, oldest first", () => {
  const addon = atLedger();
  addon.eval("ns.AuctionLedger.MAX_BOOKKEEPING = 5");
  for (let i = 1; i <= 8; i++) note(addon, i % 2 ? "bought" : "posted", "Strange Dust", i, i * 100, "nil", 100 - i);
  expect(records(addon).map((r) => r[2]), "the last five of eight").toEqual([4, 5, 6, 7, 8]);
});

it("the page scrolls: more rows than it shows give a scroll bar, the wheel moves the rows, and it is painted again when the ledger changes", () => {
  const addon = atLedger();
  for (let i = 1; i <= 40; i++) note(addon, "sold", "Strange Dust", i, 1000, 50, i * 10);
  const shown = addon.eval(`return #${TABLE}.rows`);
  expect([addon.eval(`return ${TABLE}.thumb:IsShown()`), addon.eval(`return #${TABLE}.items`)], "a header and forty sales").toEqual([true, 41]);
  addon.wheel(`${TABLE}.rows[1]`, -100);
  expect([addon.eval(`return ${TABLE}.offset`), rows(addon).length], "scrolled to the end, the rows still full").toEqual([41 - shown, shown]);
  note(addon, "sold", "Linen Cloth", 1, 100, 5, 5);
  expect(addon.eval(`return #${TABLE}.items`), "one more sale, painted at once").toBe(42);
  addon.click(`${HELPER}.tabs[1]`);
  note(addon, "sold", "Linen Cloth", 1, 100, 5, 4);
  expect(addon.eval(`return #${TABLE}.items`), "not painted while another page shows").toBe(42);
  addon.click(`${HELPER}.tabs[3]`);
  expect(addon.eval(`return #${TABLE}.items`), "painted when shown again").toBe(43);
  expect(errors(addon)).toBe(0);
});

it("text fits: the page's heading, choice, table headings, section headers, rows and totals with every string a third longer", () => {
  const addon = createAddon({ savedVariables: SETUP_DONE, textFit: true });
  addon.eval(ENV);
  addon.login();
  addon.world.openAuctionHouse();
  addon.update(0);
  addon.click(`${HELPER}.tabs[3]`);
  for (const [kind, ago] of [["sold", 60], ["bought", 90], ["expired", 100], ["cancelled", 110], ["posted", 120]]) note(addon, kind, "Strange Dust", 20, 2000, 100, ago);
  expect(addon.textFit("Vanguard_AuctionBook").map((f) => `${f.kind}: ${f.text}`), "no cut, no overlap by day").toEqual([]);
  addon.eval(`${HELPER}.bookView = "item" ${HELPER}.PaintBook()`);
  expect(addon.textFit("Vanguard_AuctionBook").map((f) => `${f.kind}: ${f.text}`), "none by item").toEqual([]);
  expect(footer(addon).length > "Sold 20, 19s 0c after the cut".length, "the totals line is the pseudo-locale's longer text").toBe(true);
});
