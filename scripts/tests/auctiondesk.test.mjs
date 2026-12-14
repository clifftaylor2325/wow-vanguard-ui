// auctiondesk: the Front desk (Modules/AuctionDesk.lua), what the auction window opens on before anything is searched,
// and the ledger anywhere (Modules/AuctionBook.lua's window): each desk line from what is kept (the ledger since the last
// visit, your auctions, the bags, Restock, deals and price alerts), each button doing its job, Front desk after a search,
// the desk in a fight, and the ledger's window away from the house with its three views and its four ways in.

import { expect, it } from "vitest";
import { CLICK_LUA, chatHas, loggedIn, setCombat } from "./helpers.mjs";

const HELPER = "ns.GetModule('AuctionHelper')";
const FINDER = `${HELPER}.shopCard.finder`;
const DESK = `${FINDER}.desk`;
const LEDGER = "ns.AuctionLedger";

// TEST-ONLY: a wall clock a test moves (__now), Strange Dust (a commodity) and a blade, and __carry(itemID, count) into bag 0.
const ENV = `
  __now = 1790000000
  time = function() return __now end
  __wfgWorld.items[10940] = { name = "Strange Dust", icon = "TEST-ONLY-DUST", commodity = true }
  __wfgWorld.items[9999] = { name = "TEST-ONLY Blade", icon = "TEST-ONLY-BLADE", level = 25 }
  function __carry(itemID, count)
    local bag = __wfgWorld.bags[0]
    bag[#bag + 1] = { itemID = itemID, count = count }
  end
`;

// TEST-ONLY auctions of yours: 5 dust at 1s 50c a unit (someone asks 1s 20c) and a blade at 40s (the cheapest).
const OWNED = `__wfgWorld.ah.owned = {
  { auctionID = 501, itemKey = { itemID = 10940, itemLevel = 0, itemSuffix = 0 }, status = 0, quantity = 5, buyoutAmount = 150 },
  { auctionID = 502, itemKey = { itemID = 9999, itemLevel = 25, itemSuffix = 0 }, status = 0, quantity = 1, buyoutAmount = 4000 } }
  __wfgWorld.ah.commodities[10940] = { { unitPrice = 120, quantity = 7 }, { unitPrice = 150, quantity = 5, containsOwnerItem = true } }
  __wfgWorld.ah.items[9999] = { { buyoutAmount = 5000, quantity = 1 } }`;

// A logged-in warrior (no class reagents to restock; extra Lua runs before login) at the TEST-ONLY auction house, unless `closed`.
function atHouse(extra = "", closed = false) {
  const addon = loggedIn(ENV + extra);
  addon.world.setUnit("player", { class: "WARRIOR", level: 60 });
  if (closed) return addon;
  addon.world.openAuctionHouse();
  addon.update(0);
  return addon;
}

// The desk's lines shown, as [text, button].
const lines = (addon) => {
  const out = addon.eval(`local out = {} for _, r in ipairs(${DESK}.rows) do if r:IsShown() then out[#out + 1] = { r.text:GetText(), r.go.text:GetText() } end end return out`);
  return Array.isArray(out) ? out : [];
};
// Whether the desk, the search's table and Front desk show, and the desk's empty line.
const shown = (addon) => addon.eval(`local f = ${FINDER} return { f.desk:IsVisible(), f.table:IsVisible(), f.toDesk:IsVisible(), f.desk.empty:IsVisible() }`);
// Presses the button of the desk line whose button reads `label`.
function press(addon, label) {
  const i = addon.eval(`for i, r in ipairs(${DESK}.rows) do if r:IsShown() and r.go.text:GetText() == "${label}" then return i end end error("no ${label}")`);
  addon.click(`${DESK}.rows[${i}].go`);
}
// The queries sent, as "fn:what".
const sent = (addon) => {
  const out = addon.eval(`local out = {} for i, q in ipairs(__wfgWorld.ah.queries) do local a = q.args[1]
    out[i] = q.fn .. ":" .. tostring(type(a) == "table" and (a.searchString or a.itemID or (a[1] and a[1].itemID)) or "") end return out`);
  return Array.isArray(out) ? out : [];
};
// Closes the house, moves the clock `seconds`, and opens it again.
function comeBack(addon, seconds, between = "") {
  addon.world.closeAuctionHouse();
  addon.eval(`__now = __now + ${seconds} ${between}`);
  addon.world.openAuctionHouse();
  addon.update(0);
}

it("the window opens on the Front desk under the search bar, which says nothing is waiting when nothing is", () => {
  const addon = atHouse();
  expect(addon.eval(`return { ${HELPER}.hostPage, ${HELPER}.shopCard.title:GetText(), ${FINDER}.name:IsVisible(), ${DESK}.head:GetText() }`), "Search, its bar and the desk's heading").toEqual([1, "Search", true, "FRONT DESK"]);
  expect(shown(addon), "the desk in the table's place, Front desk hidden, the empty line").toEqual([true, false, false, true]);
  expect(addon.eval(`return ${DESK}.empty:GetText()`)).toBe("Nothing is waiting. Type a name above and press Enter to search.");
  expect(sent(addon), "the desk asked the house nothing").toEqual([]);
});

it("a name and Enter search as before; Front desk brings the desk back and forgets the search", () => {
  const addon = atHouse();
  addon.type(`${FINDER}.name`, "Dust");
  addon.eval(`${FINDER}.name.__scripts.OnEnterPressed(${FINDER}.name)`);
  addon.update(0.01);
  expect(sent(addon), "the search went out").toEqual(["SendBrowseQuery:Dust"]);
  expect(shown(addon), "the table, with Front desk on the heading line").toEqual([false, true, true, false]);
  addon.click(`${FINDER}.toDesk`);
  expect([shown(addon), addon.eval(`return ${HELPER}.search == nil`)], "the desk again, the search forgotten").toEqual([[true, false, false, true], true]);
});

it("since your last visit: what sold (after the cut) and what came back, with Ledger opening the Ledger page", () => {
  const addon = atHouse();
  comeBack(addon, 3600, `ns.AuctionLedger.Note({ kind = "sold", id = 10940, name = "Strange Dust", qty = 5, amount = 1000, cut = 50, t = __now })
    ns.AuctionLedger.Note({ kind = "sold", id = 9999, name = "TEST-ONLY Blade", qty = 1, amount = 4000, t = __now })
    ns.AuctionLedger.Note({ kind = "expired", id = 9999, name = "TEST-ONLY Blade", qty = 1, t = __now })
    ns.AuctionLedger.Note({ kind = "cancelled", id = 9999, name = "TEST-ONLY Blade", qty = 1, t = __now })`);
  expect(lines(addon)[0], "two sales, 49s 50c after the cut, one came back; the cancel is not counted").toEqual(["Since your last visit: 2 sold for 49s 50c after the cut · 1 came back unsold", "Ledger"]);
  press(addon, "Ledger");
  expect(addon.eval(`return ${HELPER}.hostPage`), "the Ledger page").toBe(3);
});

it("nothing counts from before the first visit is stamped, nor what was noted before the house last closed", () => {
  const addon = atHouse(`VanguardDB.ah = nil`);
  addon.eval(`ns.AuctionLedger.Note({ kind = "sold", id = 10940, name = "Strange Dust", qty = 5, amount = 1000, t = __now })`);
  addon.eval(`${HELPER}.PaintDesk()`);
  expect(lines(addon), "no visit stamped yet").toEqual([]);
  comeBack(addon, 60);
  expect(lines(addon), "the sale was before the last close").toEqual([]);
});

it("your auctions: how many were up when last seen, Check undercuts from the desk, then how many are undercut with Show", () => {
  const addon = atHouse(OWNED);
  addon.eval(`${LEDGER}.Book().open[777] = { id = 10940, name = "Strange Dust", qty = 2, unit = 100, t = __now }`);
  addon.eval(`${HELPER}.PaintDesk()`);
  expect(lines(addon), "the ledger's last sight, before any list this session").toEqual([["Your auctions up when last seen: 1", "Check undercuts"]]);
  press(addon, "Check undercuts");
  expect(addon.eval(`return { ${HELPER}.hostPage, ${HELPER}.benchView }`), "Posting, on Your auctions").toEqual([2, "owned"]);
  addon.fire("OWNED_AUCTIONS_UPDATED");
  addon.advance(1);
  addon.fire("COMMODITY_SEARCH_RESULTS_UPDATED", 10940);
  addon.advance(1);
  addon.fire("ITEM_SEARCH_RESULTS_UPDATED", { itemID: 9999 });
  expect(sent(addon).slice(0, 3), "the check went through the queue").toEqual(["QueryOwnedAuctions:", "SendSellSearchQuery:10940", "SendSellSearchQuery:9999"]);
  addon.click(`${HELPER}.tabs[1]`);
  addon.update(0.1);
  expect(lines(addon), "this visit's check").toEqual([["Undercut: 1 of your 2 auctions", "Show"]]);
  press(addon, "Show");
  expect(addon.eval(`return { ${HELPER}.hostPage, ${HELPER}.benchView }`)).toEqual([2, "owned"]);
});

it("checked with nothing undercut, the line says so", () => {
  const addon = atHouse(OWNED.replace("{ unitPrice = 120, quantity = 7 }, ", ""));
  addon.eval(`${HELPER}.CheckUndercuts()`);
  addon.fire("OWNED_AUCTIONS_UPDATED");
  addon.advance(1);
  addon.fire("COMMODITY_SEARCH_RESULTS_UPDATED", 10940);
  addon.advance(1);
  addon.fire("ITEM_SEARCH_RESULTS_UPDATED", { itemID: 9999 });
  addon.update(0.1);
  expect(lines(addon)).toEqual([["None of your 2 auctions is undercut", "Show"]]);
});

it("while the check runs the line says so; an empty list after it counts none, whatever the ledger last saw", () => {
  const addon = atHouse();
  addon.eval(`${LEDGER}.Book().open[777] = { id = 10940, name = "Strange Dust", qty = 2, unit = 100, t = __now } ${HELPER}.PaintDesk()`);
  press(addon, "Check undercuts");
  addon.click(`${HELPER}.tabs[1]`);
  addon.update(0.1);
  expect(lines(addon), "asked, not answered").toEqual([["Checking your auctions...", "Show"]]);
  addon.fire("OWNED_AUCTIONS_UPDATED");
  addon.update(0.1);
  expect(lines(addon), "the house says none are up: the ledger's stale one is not counted").toEqual([]);
});

it("an empty ledger that keeps the last visit is not pruned away", () => {
  const addon = atHouse();
  comeBack(addon, 60);
  addon.eval(`${LEDGER}.Prune(__now)`);
  expect(addon.eval(`return ${LEDGER}.Book().visit`), "stamped at the close, kept by the prune").toBe(addon.eval("return __now - 60"));
});

it("the bags: how many things to sell and what they bring after the cut, what came back, and Price the bag", () => {
  const addon = atHouse(`__carry(10940, 20) __carry(9999, 1)`);
  addon.eval(`local AP = ns.AuctionPrices AP.Record(10940, 100, 50) AP.Record(9999, 5000, 1)
    ${LEDGER}.Note({ kind = "expired", id = 9999, name = "TEST-ONLY Blade", qty = 1, t = __now - 5 })`);
  addon.eval(`${HELPER}.PaintDesk()`);
  const [text, button] = lines(addon)[0];
  expect([text.replace(/about .* after/, "about X after"), button]).toEqual(["Sellable in your bags: 2, about X after the cut · 1 came back unsold", "Price the bag"]);
  expect(text, "the ticked rows' totals, less the cut").toBe(addon.eval(`local n, m = ${HELPER}.BagCounts() return ns.Format("Sellable in your bags: {count}, about {money} after the cut · 1 came back unsold", { count = n, money = ns.AuctionPrices.Money(m) })`));
  expect(addon.eval(`local a, b = ${DESK}.rows[1].go, ${DESK}.rows[2].go return a:IsShown() and b:IsShown() and a:GetWidth() == b:GetWidth() and a:GetWidth() > ${HELPER}.DESK_W`), "one column of buttons, as wide as Price the bag needs").toBe(true);
  press(addon, "Price the bag");
  expect(addon.eval(`return { ${HELPER}.hostPage, ${HELPER}.benchView }`), "Posting, on the bag list").toEqual([2, "bags"]);
});

it("Restock: how many items you are short of, and Restock makes the list and searches it", () => {
  const addon = atHouse(`__carry(10940, 3)`);
  addon.slash("stock 10940 10");
  addon.eval(`${HELPER}.PaintDesk()`);
  expect(lines(addon).find((l) => l[1] === "Restock"), "one Keep-stocked item short").toEqual(["Restock: 1 short", "Restock"]);
  press(addon, "Restock");
  addon.update(1.1);
  expect([addon.eval("return VanguardDB.ah.list"), sent(addon)[0]], "the Restock list shown and searched").toEqual(["Restock", "SearchForItemKeys:10940"]);
});

it("deals and price alerts: counted, Show opens Deals, and with only alerts the first alerted item in the game's list", () => {
  const addon = atHouse();
  addon.eval(`local AH = ${HELPER} AH.alerted[9999] = 400 AH.alerted[10940] = 90 AH.DeskChanged()`);
  addon.update(0);
  expect(lines(addon), "alerts, no deals").toEqual([["Price alerts: 2", "Show"]]);
  press(addon, "Show");
  expect(sent(addon)[0], "the alerted item first by ID searched first, for the game's list").toBe("SearchForItemKeys:9999");
  addon.eval(`local AH = ${HELPER} AH.ShowPage(AH.LISTS) AH.deals[10940] = { id = 10940, key = C_AuctionHouse.MakeItemKey(10940), price = 130, ref = 400, basis = "TEST-ONLY", off = 60, found = __now } AH.PaintShop()`);
  addon.update(0);
  expect(lines(addon)).toEqual([["Deals: 1 · Price alerts: 2", "Show"]]);
  press(addon, "Show");
  expect(addon.eval(`return VanguardDB.ah.list == ${HELPER}.DEALS`), "the Deals entry").toBe(true);
});

it("the desk opens and works in a fight: Vanguard's own frames, no protected call", () => {
  const addon = atHouse(`__carry(10940, 20)`, true);
  setCombat(addon, true);
  addon.world.openAuctionHouse();
  addon.update(0);
  expect(shown(addon)[0], "the desk shows").toBe(true);
  press(addon, "Price the bag");
  expect(addon.eval(`return ${HELPER}.hostPage`)).toBe(2);
});

// The ledger anywhere ----------------------------------------------------------------------------

// Picks the window's view i (1 by day, 2 by item, 3 your auctions as last seen), as a click on its segment does.
const view = (addon, i) => addon.eval(`local v = ns.AuctionBook.window.table:GetParent().view v.segments[${i}]:GetScript("OnClick")(v.segments[${i}])`);

const WIN = "Vanguard_LedgerWindow";
// The window's rows shown, as [name, cells...] by its columns' keys.
const winRows = (addon) => {
  const out = addon.eval(`local t, out = ${WIN}.table, {}
    for _, r in ipairs(t.rows) do if r:IsShown() then local row = { r.name:GetText() or "" } for _, c in ipairs(t.columns) do row[#row + 1] = r.cells[c.key]:GetText() or "" end out[#out + 1] = row end end
    return out`);
  return Array.isArray(out) ? out : [];
};

it("/vg ah ledger opens the ledger's window away from the house: by day, by item, and your auctions as last seen", () => {
  const addon = atHouse("", true);
  addon.eval(`${LEDGER}.Note({ kind = "sold", id = 10940, name = "Strange Dust", qty = 5, amount = 1000, cut = 50, t = __now - 60 })
    ${LEDGER}.Book().open[701] = { id = 9999, name = "TEST-ONLY Blade", qty = 1, unit = 4000, t = __now - 2 * 86400 }
    ${LEDGER}.Book().open[702] = { id = 10940, name = "Strange Dust", qty = 10, unit = 120, t = __now - 60 }`);
  addon.slash("ah ledger");
  expect(addon.eval(`return { ${WIN}:IsVisible(), ${WIN}.title:GetText(), ${WIN}.table.foot:GetText() }`), "open, with the ledger's totals").toEqual([true, "Auction ledger", "Sold 5, 9s 50c after the cut · Bought 0, 0c · Deposits 0c · Expired 0 · Cancelled 0"]);
  expect(winRows(addon).map((r) => r[0]), "by day: today's header and the sale").toEqual(["TODAY · SOLD 1 OF 1", "Strange Dust"]);
  view(addon, 3);
  expect(winRows(addon), "your auctions as last seen, newest first").toEqual([["Strange Dust", "x 10", "1s 20c", "today"], ["TEST-ONLY Blade", "x 1", "40s 0c", "2 days ago"]]);
  expect(addon.eval(`return ${WIN}.table.foot:GetText()`)).toBe("2 up when last seen, asking 52s 0c in all");
  expect(addon.eval(`return { ${HELPER}.bookView, ns.AuctionBook.windowView }`), "the window's view is its own").toEqual(["day", "up"]);
  addon.click(`${WIN}.close`);
  expect(addon.eval(`return ${WIN}:IsShown()`)).toBe(false);
});

it("the window says what its views are for when empty, follows the ledger while shown, and closes on Escape", () => {
  const addon = atHouse("", true);
  addon.eval(`${HELPER}.ToggleLedger()`);
  view(addon, 3);
  expect(addon.eval(`return ${WIN}.table.status:GetText()`)).toBe("No auctions seen up yet: Vanguard notes them when your auctions list comes in at the auction house.");
  view(addon, 2);
  expect(addon.eval(`return ${WIN}.table.status:GetText()`)).toBe("Nothing in the ledger yet. Sales and purchases are noted from the mail, and a deposit when a post goes up.");
  addon.eval(`${LEDGER}.Note({ kind = "bought", id = 10940, name = "Strange Dust", qty = 2, amount = 300, t = __now })`);
  expect(winRows(addon).map((r) => r[0]), "painted as the ledger changed").toEqual(["STRANGE DUST", "Strange Dust"]);
  view(addon, 3);
  addon.eval(`__wfgWorld.ah.owned = { { auctionID = 601, itemKey = { itemID = 10940, itemLevel = 0, itemSuffix = 0 }, status = 0, quantity = 4, buyoutAmount = 150 } }`);
  addon.fire("OWNED_AUCTIONS_UPDATED");
  expect(winRows(addon).map((r) => r[0]), "painted as your auctions list came in").toEqual(["Strange Dust"]);
  expect(addon.eval(`for _, n in ipairs(UISpecialFrames) do if n == "${WIN}" then return true end end return false`), "Escape closes it").toBe(true);
  addon.eval(`${HELPER}.ToggleLedger()`);
  expect(addon.eval(`return ${WIN}:IsShown()`), "a second toggle puts it away").toBe(false);
});

it("the window is dragged by its body and opens in a fight; with the auction helper off it says so", () => {
  const addon = atHouse("", true);
  setCombat(addon, true);
  addon.slash("ah ledger");
  expect(addon.eval(`return ${WIN}:IsShown()`)).toBe(true);
  addon.eval(`${WIN}.__scripts.OnDragStart(${WIN}) ${WIN}.__scripts.OnDragStop(${WIN})`);
  expect(addon.eval(`return ${WIN}:IsShown()`), "a drag leaves it open").toBe(true);
  const off = loggedIn(ENV, { savedVariables: "VanguardDB = { version = 2, setupDone = true, profiles = { Default = { modules = { AuctionHelper = false } } } }" });
  off.eval(`ns.GetModule('AuctionHelper').ToggleLedger()`);
  expect(chatHas(off, /The auction helper is off/)).toBe(true);
});

it("the options window's Open the ledger and the info strip's auction sales open the window too", () => {
  const addon = atHouse(CLICK_LUA, true);
  addon.slash("");
  addon.eval('ns.Options.Show("town")');
  expect(addon.eval('return __click("Open the ledger")'), "the button is on the Town page").toBe(true);
  expect(addon.eval(`return ${WIN}:IsShown()`), "from the options window").toBe(true);
  addon.eval(`${WIN}:Hide() local IS = ns.GetModule("InfoStrip") IS.Click({ key = "ahgold" }, "LeftButton")`);
  expect(addon.eval(`return ${WIN}:IsShown()`), "from the info strip").toBe(true);
});
