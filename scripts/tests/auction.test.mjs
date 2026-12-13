// auction: the Auction helper (Modules/AuctionHelper.lua) and its price store
// (Modules/AuctionPrices.lua), at the TEST-ONLY auction house of the headless client.

import { expect, it } from "vitest";
import { CLICK_LUA, borderOf, chatHas, expectErrors, isTok, loggedIn, setCombat } from "./helpers.mjs";

// TEST-ONLY: a wall clock (a test moves __now), the tooltip data API the Tooltips module
// hooks, and a way to show an item's tooltip (the client's own price shown, so only the added
// lines are left), as [text, color] per line.
const AH_ENV = `
  __now = 1790000000
  time = function() return __now end
  __post = {}
  TooltipDataProcessor = { AddTooltipPostCall = function(kind, fn) __post[kind] = fn end }
  GameTooltip.GetItem = function(self) return "TEST-ONLY Item", self.__link end
  function __showItem(link)
    local tt = GameTooltip
    tt.__link, tt.__lines, tt.shownMoneyFrames = link, {}, 1
    __post[Enum.TooltipDataType.Item](tt)
    local out = {}
    for i, l in ipairs(tt.__lines) do out[i] = { l.text, { l.r, l.g, l.b } } end
    return out
  end
`;
const HELPER = "ns.GetModule('AuctionHelper')";
const SCAN_BUTTON = `${HELPER}.scanCard.scan`;
// A logged-in addon at the TEST-ONLY auction house (extra Lua runs before login).
function atAuctionHouse(extra = "", opts) {
  const addon = loggedIn(AH_ENV + extra, opts);
  addon.world.openAuctionHouse();
  addon.update(0);
  return addon;
}
// The replicate list (a Lua list of rows), the scan card painted (as its countdown is while it shows), a click
// on Scan, the list arriving, and frames until the walk ends.
function scan(addon, rows) {
  addon.eval(`__wfgWorld.ah.replicate = ${rows} ${HELPER}.PaintScan()`);
  addon.click(SCAN_BUTTON);
  addon.fire("REPLICATE_ITEM_LIST_UPDATE");
  for (let i = 0; i < 10; i++) addon.update(0.01);
}
// Two listings of Linen Cloth (5 for 500, 1 for 90) and one of water with no buyout.
const LINEN = "{ { itemID = 2589, count = 5, buyoutPrice = 500 }, { itemID = 2589, count = 1, buyoutPrice = 90 }, { itemID = 159, count = 1, buyoutPrice = 0, minBid = 5 } }";
// The scan card's "last scan" line.
const lastLine = (addon) => addon.eval(`return ${HELPER}.scanCard.last:GetText()`);
it("a scan records each item's cheapest unit price and the day's low", () => {
  const addon = atAuctionHouse();
  scan(addon, LINEN);
  const p = addon.eval("local p = ns.AuctionPrices.House().prices[2589] return { p.min, p.t, p.days[math.floor(__now / 86400)] }");
  expect(p, "90 a unit beats 500 for 5, today").toEqual([90, 1790000000, 90]);
  expect(addon.eval("return { ns.AuctionPrices.House().prices[159] == nil, ns.AuctionPrices.House().count }"), "a listing without a buyout is skipped").toEqual([true, 1]);
  expect(chatHas(addon, /Auction house scanned: 3 listings, prices for 1 items\./), "says what it read").toBe(true);
  expect(addon.eval("return __wfgWorld.ah.queries[1].fn"), "one whole-house query").toBe("ReplicateItems");
  expect(lastLine(addon), "the line under the button: when, and how many items are priced").toBe("Scanned 0 min ago · 1 items");
});
// The scan button: [its label, whether it can be clicked].
const scanButton = (addon) => addon.eval(`local b = ${SCAN_BUTTON} return { b.text:GetText(), b:IsEnabled() }`);
it("scans are 15 minutes apart: the button is greyed and counts down until then", () => {
  const addon = atAuctionHouse();
  addon.click("ns.GetModule('AuctionHelper').tabs[1]");
  scan(addon, LINEN);
  addon.eval("__now = __now + 600");
  addon.update(15);
  expect(scanButton(addon), "greyed, with the minutes left").toEqual(["Next scan in 5 min", false]);
  addon.click(SCAN_BUTTON);
  addon.slash("ah scan");
  expect([addon.eval("return #__wfgWorld.ah.queries"), chatHas(addon, /One auction house scan every 15 minutes: the next in 5 min\./)], "too soon: nothing sent; the command says when").toEqual([1, true]);
  expect(lastLine(addon), "the line counts the minutes").toBe("Scanned 10 min ago · 1 items");
  addon.eval("__now = __now + 240");
  addon.update(15);
  expect(scanButton(addon), "the countdown repaints while the card shows").toEqual(["Next scan in 1 min", false]);
  addon.eval("__now = __now + 60");
  addon.update(15);
  expect(scanButton(addon), "15 minutes on: ready").toEqual(["Scan the auction house", true]);
  addon.click(SCAN_BUTTON);
  expect([addon.eval("return #__wfgWorld.ah.queries"), lastLine(addon)], "after 15 minutes a new scan starts").toEqual([2, "scanning 0 of 0"]);
  addon.click(SCAN_BUTTON);
  expect([addon.eval("return #__wfgWorld.ah.queries"), chatHas(addon, /Already scanning: 0 of 0 read\./)], "not while one runs, and chat says it is running").toEqual([2, true]);
});
it("a second Scan click while the first scan runs says it is scanning, never a time to wait", () => {
  const addon = atAuctionHouse();
  addon.eval(`${HELPER}.StartScan() ${HELPER}.StartScan()`);
  const lines = Array.from(addon.chat()).filter((l) => /scan/i.test(l));
  expect([lines.some((l) => /next in/.test(l)), chatHas(addon, /Already scanning: 0 of 0 read\./)], "no first scan yet: no \"next in -29 million min\"").toEqual([false, true]);
});
it("the 15 minutes are the account's: a scan on one side greys the button on the other", () => {
  const addon = atAuctionHouse();
  scan(addon, LINEN);
  addon.eval(`__wfgWorld.units.player.faction = 'Horde' __now = __now + 120 ${HELPER}.PaintScan()`);
  expect([scanButton(addon), lastLine(addon)], "another house, no prices of its own yet, but the account's last scan counts").toEqual([["Next scan in 13 min", false], "no scan yet"]);
});
it("a scan the house doesn't answer is given up after 90 s, says why and counts down from the try; a list that still comes is read", () => {
  const addon = atAuctionHouse("__wfgWorld.ah.replicate = { { itemID = 2589, count = 1, buyoutPrice = 90 } }");
  addon.click(SCAN_BUTTON);
  addon.update(89);
  expect(lastLine(addon), "waiting").toBe("scanning 0 of 0");
  addon.update(1);
  expect([addon.eval(`return ${HELPER}.scan == nil`), lastLine(addon), scanButton(addon)], "given up on: no scan running, the button counts down from the try").toEqual([true, "no scan yet", ["Next scan in 15 min", false]]);
  expect(chatHas(addon, /hasn't answered the scan: another character or auction addon may have scanned in the last 15 minutes/), "chat says why").toBe(true);
  addon.fire("REPLICATE_ITEM_LIST_UPDATE");
  addon.update(0.01);
  expect([addon.eval("return ns.AuctionPrices.House().prices[2589].min"), chatHas(addon, /Auction house scanned: 1 listings/)], "the late list is read all the same").toEqual([90, true]);
  addon.fire("REPLICATE_ITEM_LIST_UPDATE");
  addon.update(0.01);
  expect(addon.eval("return #__wfgWorld.ah.queries"), "a second list event with no scan waiting does nothing").toBe(1);
});
it("a scan answered in time is not given up on, and closing the house forgets one given up on", () => {
  const addon = atAuctionHouse();
  scan(addon, LINEN);
  addon.update(90);
  expect(chatHas(addon, /hasn't answered/), "answered: no message").toBe(false);
  addon.eval("__now = __now + 900");
  addon.click("ns.GetModule('AuctionHelper').tabs[1]");
  addon.click(SCAN_BUTTON);
  addon.update(90);
  addon.world.closeAuctionHouse();
  addon.fire("REPLICATE_ITEM_LIST_UPDATE");
  addon.update(0.01);
  expect(addon.eval(`return { ${HELPER}.scan == nil, ${HELPER}.lateScan == nil }`), "closed: nothing waits for a list").toEqual([true, true]);
});
it("H58-31 the last scan's line groups the count with the client's thousands mark", () => {
  const addon = atAuctionHouse();
  scan(addon, LINEN);
  addon.eval(`LARGE_NUMBER_SEPERATOR = "." ns.AuctionPrices.House().count = 8412 __now = __now + 7200 ${HELPER}.PaintScan()`);
  expect(lastLine(addon), "a client that groups with a point").toBe("Scanned 2 h ago · 8.412 items");
  addon.eval(`LARGE_NUMBER_SEPERATOR = " " ${HELPER}.PaintScan()`);
  expect(lastLine(addon), "or a space").toBe("Scanned 2 h ago · 8 412 items");
});
it("the last scan's line counts in hours and days, the thousands apart, and turns the warning colour after a day", () => {
  const addon = atAuctionHouse();
  scan(addon, LINEN);
  addon.eval(`ns.AuctionPrices.House().count = 8412 __now = __now + 7200 ${HELPER}.PaintScan()`);
  // The line's text, and whether it is in the warning colour.
  const line = () => [lastLine(addon), isTok(addon, addon.eval(`return ${HELPER}.scanCard.last.__textColor`), "warn")];
  expect(line(), "two hours: plain").toEqual(["Scanned 2 h ago · 8,412 items", false]);
  addon.eval(`__now = __now + 2 * 86400 ${HELPER}.PaintScan()`);
  expect(line(), "two days: the warning colour").toEqual(["Scanned 2 days ago · 8,412 items", true]);
  addon.click(SCAN_BUTTON);
  expect(line(), "a new scan's progress is plain").toEqual(["scanning 0 of 0", false]);
});
it("one frame of a scan reads at most 400 listings", () => {
  const addon = atAuctionHouse();
  addon.eval("__rows = {} for i = 1, 1000 do __rows[i] = { itemID = 90000 + i % 7, count = 1, buyoutPrice = 1000 + i } end __wfgWorld.ah.replicate = __rows");
  addon.click(SCAN_BUTTON);
  addon.fire("REPLICATE_ITEM_LIST_UPDATE");
  const reads = [];
  for (let i = 0; i < 4; i++) {
    addon.eval("__wfgWorld.ah.reads = 0");
    addon.update(0.01);
    reads.push([addon.world.get("ah.reads"), lastLine(addon)]);
  }
  expect(reads, "400, 400, then the last 200; the line counts them").toEqual([[400, "scanning 400 of 1000"], [400, "scanning 800 of 1000"], [200, "Scanned 0 min ago · 7 items"], [0, "Scanned 0 min ago · 7 items"]]);
  expect(addon.eval("return { ns.AuctionPrices.House().count, ns.AuctionPrices.House().prices[90001].min }"), "7 items, each at its cheapest").toEqual([7, 1001]);
});
it("the tooltip line says what an item went for, and when", () => {
  const addon = atAuctionHouse();
  scan(addon, LINEN);
  const [line] = addon.eval('return __showItem("item:2589")');
  expect([line[0], isTok(addon, line[1], "text2")], "the cheapest unit price, in text2").toEqual(["AH: 90c (today)", true]);
  expect(addon.eval('return #__showItem("item:159")'), "no line for an item no scan priced").toBe(0);
  addon.eval("__now = __now + 86400");
  expect(addon.eval('return __showItem("item:2589")[1][1]')).toBe("AH: 90c (yesterday)");
  addon.eval("__now = __now + 2 * 86400 ns.AuctionPrices.House().prices[2589].min = 123456 ns.AuctionPrices.House().prices[2589].markets = {}");
  expect(addon.eval('return __showItem("item:2589")[1][1]'), "gold, silver and copper").toBe("AH: 12g 34s 56c (3 days ago)");
  addon.eval("ns.AuctionPrices.House().prices[2589].min = 1250");
  expect(addon.eval('return __showItem("item:2589")[1][1]'), "silver and copper").toBe("AH: 12s 50c (3 days ago)");
  addon.eval("ns.Settings('AuctionHelper').tooltip = false");
  expect(addon.eval('local l = __showItem("item:2589") return { #l, l[1][1] }'), "the switch turns it off (Best use's verdict is its own)").toEqual([1, "Best use: auction it (~11s 87c)"]);
});
it("pruning and caps: old prices go at login, and past the cap the oldest items go", () => {
  const day = 86400;
  const saved = `VanguardDB.ah = { count = 2, prices = {
    [1] = { min = 5, t = 1790000000 - 31 * ${day}, days = {} },
    [2] = { min = 6, t = 1790000000 - ${day}, days = { [math.floor(1790000000 / ${day}) - 30] = 1, [math.floor(1790000000 / ${day}) - 1] = 6 } } } }`;
  const addon = loggedIn(AH_ENV, { savedVariables: saved });
  const kept = addon.eval("local p = ns.AuctionPrices.House().prices local n = 0 for _ in pairs(p[2].days) do n = n + 1 end return { p[1] == nil, n, ns.AuctionPrices.House().count }");
  expect(kept, "the 31-day-old price is gone, and the other's 30-day-old low").toEqual([true, 1, 1]);
  expect(addon.eval("return ns.AuctionPrices.Low7(2)"), "the 7-day low").toBe(6);
  addon.eval("ns.AuctionPrices.House().prices, ns.AuctionPrices.House().count = {}, 0 local AP = ns.AuctionPrices AP.MAX_ITEMS = 10 for i = 1, 10 do AP.Record(100 + i, i, 1790000000 + i) end");
  expect(addon.eval("return ns.AuctionPrices.House().count"), "at the cap").toBe(10);
  addon.eval("ns.AuctionPrices.Record(200, 7, 1790000100)");
  const after = addon.eval("local p = ns.AuctionPrices.House().prices return { ns.AuctionPrices.House().count, p[101] == nil, p[102] == nil, p[103] ~= nil, p[200] ~= nil }");
  expect(after, "the 11th item keeps the newest 9: the two oldest go").toEqual([9, true, true, true, true]);
});
it("a failing price listener doesn't stop the others or the recording", () => {
  expectErrors("auction price seen: eval:2: TEST-ONLY listener");
  const addon = loggedIn(AH_ENV);
  addon.eval("local AP = ns.AuctionPrices AP.OnSeen(function() error('TEST-ONLY listener') end) HEARD = 0 AP.OnSeen(function() HEARD = HEARD + 1 end) AP.Record(7001, 5, __now) AP.Record(7002, 6, __now)");
  expect(addon.eval("return { HEARD, ns.AuctionPrices.House().prices[7002].min }"), "both items recorded, the later listener heard both").toEqual([2, 6]);
});
// History ------------------------------------------------------------------------------------

// 100 Linen Cloth up: 5 at 1s, 3 at 1s 20c and 92 at 2s a unit.
const LINEN_100 = "{ { itemID = 2589, count = 5, buyoutPrice = 500 }, { itemID = 2589, count = 3, buyoutPrice = 360 }, { itemID = 2589, count = 92, buyoutPrice = 18400 } }";
// Item 2589's values for the day `ago` days before __now: [low, units, market value] (false for none).
const dayOf = (addon, ago = 0) => addon.eval(`local p, d = ns.AuctionPrices.House().prices[2589], math.floor(__now / 86400) - ${ago}
  return { p.days[d] or false, p.qtys[d] or false, p.markets[d] or false }`);
it("a scan keeps each day's low, units up and market value (the cheapest 15 % of the units)", () => {
  const addon = atAuctionHouse();
  scan(addon, LINEN_100);
  expect(dayOf(addon), "15 cheapest units: 5 at 100, 3 at 120, 7 at 200 average 150").toEqual([100, 100, 150]);
  expect(addon.eval('return __showItem("item:2589")[1][1]'), "the low and the market").toBe("AH: 1s 0c · market 1s 50c (today)");
  addon.eval("GameTooltip.__owner = { count = 20 }");
  expect(addon.eval('local l = __showItem("item:2589") return { #l, l[2][1] }'), "over a stack of 20, what it comes to").toEqual([3, "AH x20: 20s 0c · market 30s 0c"]);
  addon.eval("GameTooltip.__owner = { count = __wfgWorld.secret(20) }");
  expect(addon.eval('return #__showItem("item:2589")'), "a hidden stack size: no stack line (the price and Best use's verdict)").toBe(2);
  addon.eval("__now = __now + 900");
  scan(addon, "{ { itemID = 2589, count = 4, buyoutPrice = 480 } }");
  expect([dayOf(addon), addon.eval("return ns.AuctionPrices.House().prices[2589].min")], "later the same day: the day's low stays, units and market are the latest").toEqual([[100, 4, 120], 120]);
  addon.eval("__now = __now + 86400 ns.AuctionPrices.Record(2589, 300, __now)");
  expect([dayOf(addon), dayOf(addon, 1), addon.eval("return ns.AuctionPrices.Low7(2589)")], "a price without units or market: the next day has its low only; the 7-day low spans both").toEqual([[300, false, false], [100, 4, 120], 100]);
  expect(addon.eval('return __showItem("item:2589")[1][1]'), "no market known that day: the low alone").toBe("AH: 3s 0c (today)");
});
it("the market value is quantity-weighted over at least one unit, rounded down", () => {
  const addon = loggedIn(AH_ENV);
  // AP.Summary of a Lua table of { [unit price] = units }: [low, units, market].
  const summary = (prices) => addon.eval(`return { ns.AuctionPrices.Summary(${prices}) }`);
  expect(summary("{ [90] = 1 }"), "one unit: itself").toEqual([90, 1, 90]);
  expect(summary("{ [10] = 1, [20] = 9 }"), "10 units: 15 % is 1.5, so the cheapest 2").toEqual([10, 10, 15]);
  expect(summary("{ [7] = 2, [5] = 1, [100] = 17 }"), "20 units: the cheapest 3, (5 + 7 + 7) / 3 rounded down").toEqual([5, 20, 6]);
});
it("history: 7 days of values are kept, older ones go at login, and older versions' prices still read", () => {
  const today = Math.floor(1790000000 / 86400);
  // A by-day table with value v 6, 7 and 45 days back.
  const byDay = (v) => `{ [${today - 6}] = ${v}, [${today - 7}] = ${v}, [${today - 45}] = ${v} }`;
  const saved = `VanguardDB.ah = { houses = { ["ForeverTest-Alliance"] = { count = 2, lastScan = 0, prices = {
    [2589] = { min = 90, t = 1790000000, days = ${byDay(90)}, qtys = ${byDay(4)}, markets = ${byDay(95)} },
    [2592] = { min = 70, t = 1790000000, days = { [${today}] = 70 } } } } } }`;
  const addon = atAuctionHouse("", { savedVariables: saved });
  const left = addon.eval(`local p = ns.AuctionPrices.House().prices[2589] local out = {}
    for _, m in ipairs({ p.days, p.qtys, p.markets }) do local n = 0 for _ in pairs(m) do n = n + 1 end out[#out + 1] = n end return out`);
  expect(left, "each kind keeps only the day 6 days back").toEqual([1, 1, 1]);
  expect(addon.eval('return __showItem("item:2592")[1][1]'), "an older version's price: the low alone").toBe("AH: 70c (today)");
  addon.eval("ns.AuctionPrices.Record(2592, 60, __now, { units = 3, market = 65 })");
  expect(addon.eval("local p = ns.AuctionPrices.House().prices[2592] local d = math.floor(__now / 86400) return { p.days[d], p.qtys[d], p.markets[d] }"), "and it takes the new values").toEqual([60, 3, 65]);
});
// Realms and factions ------------------------------------------------------------------------

// The saved houses, as "key:count" sorted by key.
const houses = (addon) => addon.eval(`local out = {}
  for key, h in pairs(VanguardDB.ah.houses) do out[#out + 1] = key .. ":" .. h.count end
  table.sort(out) return out`);
// An older version's account-wide store: Linen Cloth at 90c, a scan 10 minutes ago, and a list.
const ACCOUNT_WIDE = `VanguardDB.ah = { count = 1, lastScan = 1790000000 - 600, list = "Shopping", lists = { Shopping = { 2589 } },
  prices = { [2589] = { min = 90, t = 1790000000, days = { [math.floor(1790000000 / 86400)] = 90 } } } }`;
it("the account-wide prices move into this realm and faction once; the lists stay account-wide", () => {
  const addon = atAuctionHouse("", { savedVariables: ACCOUNT_WIDE });
  expect(houses(addon), "one house: the realm's normalized name and the faction").toEqual(["ForeverTest-Alliance:1"]);
  expect(addon.eval("local ah = VanguardDB.ah return { ah.prices == nil, ah.count == nil, ah.lastScan == nil, ah.lists.Shopping[1] }"), "the old fields are gone, the list is where it was").toEqual([true, true, true, 2589]);
  expect([addon.eval('return __showItem("item:2589")[1][1]'), lastLine(addon)], "the tooltip and the last scan carry over").toEqual(["AH: 90c (today)", "Scanned 10 min ago · 1 items"]);
  addon.eval("ns.AuctionPrices.Migrate() ns.AuctionPrices.Prune(__now)");
  expect(houses(addon), "a second run moves nothing more").toEqual(["ForeverTest-Alliance:1"]);
  addon.eval("__wfgWorld.realm = 'Other-Realm Two'");
  expect([addon.eval('return #__showItem("item:2589")'), addon.eval("return ns.AuctionPrices.Low7(2589)")], "another realm has no price for it").toEqual([0, null]);
  addon.eval(`${HELPER}.PaintScan()`);
  addon.click(SCAN_BUTTON);
  expect(addon.eval("return #__wfgWorld.ah.queries"), "a scan kept from before the account-wide time counts only for its own house: it scans at once").toBe(1);
});
it("past the cap on all houses together, login drops the houses with the oldest prices, never this one", () => {
  const addon = atAuctionHouse();
  addon.eval(`local AP = ns.AuctionPrices AP.MAX_ITEMS = 10 AP.MAX_ALL_ITEMS = 12
    local function fill(realm, n, at) __wfgWorld.realm = realm for i = 1, n do AP.Record(100 + i, i, at) end end
    fill("Oldest Realm", 5, __now - 300) fill("Older Realm", 5, __now - 200) fill("Newer Realm", 5, __now - 100)
    __wfgWorld.realm = "Forever Test" fill("Forever Test", 1, __now - 400)`);
  addon.eval("ns.AuctionPrices.Prune(__now)");
  expect(houses(addon), "16 items over a cap of 12: the oldest other house goes, this one stays though it is older").toEqual(["ForeverTest-Alliance:1", "NewerRealm-Alliance:5", "OlderRealm-Alliance:5"]);
  addon.eval("ns.AuctionPrices.Prune(__now)");
  expect(houses(addon).length, "11 items: under the cap, nothing more goes").toBe(3);
});
it("each realm and faction keeps its own prices and its own cap", () => {
  const addon = atAuctionHouse();
  scan(addon, LINEN);
  addon.eval(`__wfgWorld.units.player.faction = 'Horde' ${HELPER}.PaintScan()`);
  expect([addon.eval('return #__showItem("item:2589")'), lastLine(addon)], "a Horde character on the realm sees none of it").toEqual([0, "no scan yet"]);
  addon.eval("__now = __now + 900");
  scan(addon, "{ { itemID = 2589, count = 1, buyoutPrice = 40 } }");
  addon.eval("__wfgWorld.realm = 'Second Realm'");
  addon.eval("local AP = ns.AuctionPrices AP.MAX_ITEMS = 10 for i = 1, 11 do AP.Record(100 + i, i, __now + i) end");
  expect(houses(addon), "the cap holds per house; the others keep theirs").toEqual(["ForeverTest-Alliance:1", "ForeverTest-Horde:1", "SecondRealm-Horde:9"]);
  addon.eval("__wfgWorld.realm = 'Forever Test'");
  expect(addon.eval('return __showItem("item:2589")[1][1]'), "the Horde price").toBe("AH: 40c (today)");
  addon.eval("__wfgWorld.units.player.faction = 'Alliance'");
  expect(addon.eval('return __showItem("item:2589")[1][1]'), "back on the Alliance side: its own").toBe("AH: 90c (today)");
  addon.slash("ah prices clear");
  expect(list(houses(addon)), "prices clear forgets every house").toEqual([]);
});
it("a full price store forgets the least listed items of one scan, keeping the busiest, not an arbitrary half", () => {
  const addon = atAuctionHouse();
  addon.eval("local AP = ns.AuctionPrices AP.MAX_ITEMS = 100 for i = 1, 101 do AP.Record(1000 + i, 5, __now, { listings = i }) end AP.Cap()");
  const kept = addon.eval("local AP = ns.AuctionPrices local keep = math.floor(AP.MAX_ITEMS * AP.KEEP) local out = { keep, ns.AuctionPrices.House().count } for i = 1, 101 do out[#out + 1] = AP.House().prices[1000 + i] and i or 0 end return out");
  const [keep, count, ...ids] = kept;
  const present = ids.filter((i) => i > 0);
  expect([count, present.length, Math.min(...present), Math.max(...present)], "the busiest `keep` items stay: the listing counts 101 down to 101 - keep + 1").toEqual([keep, keep, 101 - keep + 1, 101]);
});
it("migration keeps the newer price of each item; login forgets stale and broken houses", () => {
  const t = 1790000000;
  const saved = `VanguardDB.ah = { houses = {
      ["ForeverTest-Alliance"] = { count = 2, lastScan = ${t}, prices = { [1] = { min = 5, t = ${t}, days = {} }, [2] = { min = 6, t = ${t - 100}, days = {} } } },
      ["Old-Horde"] = { count = 1, lastScan = 0, prices = { [1] = { min = 1, t = ${t - 31 * 86400}, days = {} } } },
      ["Broken-Alliance"] = { prices = 7 }, ["Junk"] = 5 },
    lastScan = ${t - 600}, prices = { [1] = { min = 50, t = ${t - 100}, days = {} }, [2] = { min = 60, t = ${t}, days = {} }, [3] = "junk" } }`;
  const addon = loggedIn(AH_ENV, { savedVariables: saved });
  const p = addon.eval("local p = ns.AuctionPrices.House().prices return { p[1].min, p[2].min, p[3] == nil, ns.AuctionPrices.House().lastScan }");
  expect(p, "the house's newer 5, the old store's newer 60, no junk; the later scan time").toEqual([5, 60, true, t]);
  expect(houses(addon), "a house not seen for 30 days and the broken ones are gone").toEqual(["ForeverTest-Alliance:2"]);
  const neutral = loggedIn(AH_ENV + "__wfgWorld.units.player.faction = 'Neutral' GetNormalizedRealmName = function() return nil end", { savedVariables: ACCOUNT_WIDE });
  expect(houses(neutral), "no side yet, and no normalized name: the realm's own name without its spaces, and 'none'").toEqual(["ForeverTest-none:1"]);
});
it("a login with the computer's clock far behind the realm's keeps the prices and their day lows", () => {
  const t = 1790000000;
  const saved = `VanguardDB.ah = { houses = { ["ForeverTest-Alliance"] = { count = 1, lastScan = ${t - 3600}, prices = {
    [1] = { min = 5, t = ${t - 3600}, listings = 3, days = { [math.floor(${t} / 86400)] = 5, [math.floor(${t} / 86400) - 2] = 4 } } } } } }`;
  const kept = "local p = ns.AuctionPrices.House().prices[1] local n = 0 for _ in pairs(p.days) do n = n + 1 end return { p.t, n }";
  const behind = loggedIn(AH_ENV + `time = function() return 946684800 end GetServerTime = function() return ${t} end`, { savedVariables: saved });
  expect(behind.eval(kept), "the clock in 2000, the realm's right: the time and both day lows untouched").toEqual([t - 3600, 2]);
  const alone = loggedIn(AH_ENV + "time = function() return 946684800 end", { savedVariables: saved });
  expect(alone.eval(kept), "no realm clock to check by: pruned by the computer's, as before").toEqual([946684800, 0]);
  const zero = loggedIn(AH_ENV + `time = function() return 0 end GetServerTime = function() return ${t} end`, { savedVariables: saved });
  expect(zero.eval(kept), "a clock that reads 0: not pruned").toEqual([t - 3600, 2]);
  const unsynced = loggedIn(AH_ENV + "time = function() return 946684800 end GetServerTime = function() return 0 end", { savedVariables: saved });
  expect(unsynced.eval(kept), "a realm clock not known yet (0): pruned by the computer's, as without one").toEqual([946684800, 0]);
});
it("a damaged saved price row is dropped at login and the helper stays on, whatever shape the row has", () => {
  const t = 1790000000;
  const shapes = {
    "a number": "5",
    "a row without a time": "{ min = 5 }",
    "a row whose days is a number": `{ min = 5, t = ${t}, days = 7 }`,
    "a row whose time is text": '{ min = 5, t = "soon", days = {} }',
  };
  for (const [shape, row] of Object.entries(shapes)) {
    const saved = `VanguardDB.ah = { houses = { ["ForeverTest-Alliance"] = { count = 2, lastScan = ${t}, prices = { [100] = ${row}, [101] = { min = 7, t = ${t}, days = {} } } } } }`;
    const addon = loggedIn(AH_ENV, { savedVariables: saved });
    const state = addon.eval("local p = ns.AuctionPrices.House().prices return { p[101] ~= nil, #ns.errors, ns.GetModule('AuctionHelper').settings ~= nil, ns.AuctionPrices.House().count }");
    const kept = shape === "a row whose days is a number" ? [true, 0, true, 2] : [true, 0, true, 1];
    expect(state, shape + ": no error, the helper on, the good row kept").toEqual(kept);
    expect(addon.eval("return ns.AuctionPrices.House().prices[100] == nil or type(ns.AuctionPrices.House().prices[100].days) == 'table'"), shape + ": the damaged row is gone or whole").toBe(true);
  }
  const old = loggedIn(AH_ENV, { savedVariables: `VanguardDB.ah = { prices = { [100] = { min = 5 }, [101] = { min = 6, t = ${t}, days = {} } }, lastScan = 5 }` });
  expect(old.eval("local p = ns.AuctionPrices.House().prices return { p[100] == nil, p[101].min, #ns.errors }"), "an old account-wide row with no time migrates without an error and is pruned").toEqual([true, 6, 0]);
});
it("a price noted under a clock set ahead stops counting once the clock is right, and a login clamps the time and drops the future days", () => {
  const addon = atAuctionHouse();
  addon.eval("local AP = ns.AuctionPrices AP.Record(2589, 9, __now + 3 * 86400) AP.Record(2589, 40, __now)");
  expect(addon.eval("return ns.AuctionPrices.Low7(2589, __now)"), "the low of the last 7 days ignores the day still to come").toBe(40);
  const t = 1790000000;
  const day = addon.eval("return ns.AuctionPrices.Day(__now)") + 3;
  const saved = `VanguardDB.ah = { houses = { ["ForeverTest-Alliance"] = { count = 1, lastScan = ${t}, prices = { [100] = { min = 5, t = ${t + 3 * 86400}, days = { [${day}] = 5, [${day - 3}] = 6 } } } } } }`;
  const login = loggedIn(AH_ENV, { savedVariables: saved });
  expect(login.eval("local p = ns.AuctionPrices.House().prices[100] local out = { p.t == __now, p.days[" + day + "] == nil } for _ in pairs(p.days) do out[#out + 1] = true end return out"), "the time is clamped to now, the future day is gone and today's stays").toEqual([true, true, true]);
});
it("a hidden number skips its listing without an error", () => {
  const addon = atAuctionHouse();
  scan(addon, "{ { itemID = 2589, count = __wfgWorld.secret(1), buyoutPrice = 90 }, { itemID = 2589, count = 2, buyoutPrice = 300 } }");
  expect(addon.eval("return { ns.AuctionPrices.House().prices[2589].min, #ns.errors }"), "only the plain listing counts").toEqual([150, 0]);
});
it("our Search, Posting and Ledger tabs are sized to their names, so the labels aren't cut off", () => {
  const addon = atAuctionHouse();
  const sizes = addon.eval(`local out = {} for i, t in ipairs(${HELPER}.tabs) do out[i] = { t:GetWidth(), #t.label:GetText() * 6 } end return out`);
  expect([sizes.length, sizes.every(([w, text]) => w >= text + 16)], "three tabs, each with 8 px of air each side of its name").toEqual([3, true]);
});
// Each Vanguard page tab as [its box's alpha (the BACKGROUND fill), its height, its top] beside the game's last tab's height and top.
const pageTabLooks = (addon) => addon.eval(`local last, out = AuctionHouseFrame.Tabs[3], {}
  for i, t in ipairs(${HELPER}.tabs) do
    local box = 0
    for _, r in ipairs({ t:GetRegions() }) do if r:GetObjectType() == "Texture" and r:GetDrawLayer() == "BACKGROUND" then box = r:GetAlpha() end end
    out[i] = { box, t:GetHeight(), t:GetTop() }
  end
  return { out, last:GetHeight(), last:GetTop() }`);

it("the page tabs read as tabs: each a box as tall as the game's tabs, tops level, with a game tab open too (Cliff, 0.9.16)", () => {
  const addon = atAuctionHouse();
  addon.click("AuctionHouseFrame.Tabs[2]");
  const [tabs, height, top] = pageTabLooks(addon);
  expect(tabs.map(([box]) => box > 0), "none picked: each still has its box").toEqual([true, true, true]);
  expect(tabs.map(([, h, t]) => [h, t]), "as tall as the game's tabs, tops level with theirs").toEqual([[height, top], [height, top], [height, top]]);
  expect(addon.eval("return #ns.errors")).toBe(0);
});

// Each tab on the window, the game's three then the page row's, as [its width, its caption's font size (0 for the game's,
// which the TEST-ONLY window gives no caption), whether it takes a click].
const allTabs = (addon) => addon.eval(`local out = {}
  local function add(t, label) out[#out + 1] = { t:GetWidth(), label and select(2, label:GetFont()) or 0, t:IsEnabled() } end
  for _, t in ipairs(AuctionHouseFrame.Tabs) do add(t) end
  for _, t in ipairs(${HELPER}.tabs) do add(t, t.label) end
  return out`);
it("the page tabs match the game's: its small text, and none narrower than the narrowest of its tabs (Cliff, 0.9.17)", () => {
  const addon = atAuctionHouse();
  const tabs = allTabs(addon);
  const narrowest = Math.min(...tabs.slice(0, 3).map(([w]) => w));
  const small = addon.eval("return ns.Theme.ScaledSize(ns.Theme.ROLES.small.size)");
  expect(tabs.slice(3).map(([w, size]) => [w >= narrowest, size]), "each page tab at least the game's width, in the small text").toEqual([[true, small], [true, small], [true, small]]);
});

it("one tab is lit at a time: over a page the game's picked tab reads as not picked and a click on it goes back to its page (Cliff, 0.9.17)", () => {
  const addon = atAuctionHouse();
  // Whether each of the six tabs takes a click.
  const takesClick = () => allTabs(addon).map(([, , on]) => on);
  expect(takesClick(), "the Search page over Buy: Buy freed, so it takes a click").toEqual([true, true, true, true, true, true]);
  pickTab(addon, 1);
  expect([addon.frame("Vanguard_AuctionShopping").visible, title(addon), takesClick()], "Buy again: the page put away, the game's Buy page and its tab picked again (disabled, as the game leaves it)").toEqual([false, "Browse Auctions", [false, true, true, true, true, true]]);
  pickTab(addon, 6);
  pickTab(addon, 2);
  expect([addon.frame("Vanguard_AuctionBook").visible, title(addon), takesClick()], "from the Ledger to Sell: the game's Sell tab picked, Buy free").toEqual([false, "Sell", [true, false, true, true, true, true]]);
  expect(addon.eval("return #ns.errors")).toBe(0);
});

it("the Auction house card opens with the helper's own switch, the Modules page's, and it turns the module off for the next reload", () => {
  const addon = atAuctionHouse(CLICK_LUA);
  addon.eval('ns.Options.Show("town")');
  addon.eval('__click("Auction helper")');
  expect(addon.eval("return { ns.ModuleEnabled('AuctionHelper'), Vanguard_Options.reload:IsShown() }"), "off, and the footer asks for a reload").toEqual([false, true]);
});

// The window's title text.
const title = (addon) => addon.eval("return AuctionHouseFrame.TitleContainer.TitleText:GetText()");
// Picks a tab: 1-3 the game's own on the window, 4 Lists and 5 Posting on Vanguard's page row.
const pickTab = (addon, i) => addon.click(i > 3 ? `${HELPER}.tabs[${i - 3}]` : `AuctionHouseFrame.Tabs[${i}]`);
it("three tabs on the page row beside the game's three; each shows its page on the host over the content area and names the title", () => {
  const addon = atAuctionHouse();
  const window = addon.frame("AuctionHouseFrame");
  const tabs = addon.eval("local out = {} for i, t in ipairs(AuctionHouseFrame.Tabs) do out[i] = t:GetText() end return out");
  expect([tabs, addon.eval("return AuctionHouseFrame.numTabs"), addon.eval(`local out = {} for i, t in ipairs(${HELPER}.tabs) do out[i] = t.label:GetText() end return out`)], "the game's three tabs alone; Search, Posting and Ledger on the row").toEqual([["Buy", "Sell", "Auctions"], 3, ["Search", "Posting", "Ledger"]]);
  expect(addon.eval(`local row, last = ${HELPER}.tabs[1]:GetParent(), AuctionHouseFrame.Tabs[3] return { row:GetLeft() > last:GetRight(), row:GetParent() == AuctionHouseFrame, select(2, row:GetPoint()) == last }`), "the row beside the game's last tab, on the window, anchored to it").toEqual([true, true, true]);
  expect([addon.frame("Vanguard_AuctionShopping").visible, addon.frame("Vanguard_AuctionSelling").visible, title(addon)], "the window opens on the Search page (the game's own tabs stay)").toEqual([true, false, "Search"]);
  pickTab(addon, 1);
  expect([addon.frame("Vanguard_AuctionShopping").visible, addon.frame("Vanguard_AuctionSelling").visible, title(addon)], "both pages hidden on the game's Buy page").toEqual([false, false, "Browse Auctions"]);
  pickTab(addon, 4);
  const page = addon.frame("Vanguard_AuctionShopping");
  expect([page.visible, page.rect.left, page.rect.top, page.rect.width, page.rect.height, title(addon), addon.eval("return AuctionHouseFrame.selectedTab")], "Search: its page over the content area (under the title, above the money line), the title named, the game's own selected tab untouched").toEqual([true, window.rect.left + 4, window.rect.top - 30, 792, 478, "Search", 1]);
  const rows = addon.eval(`local AH = ${HELPER} return { AH.SHOP_ROWS, AH.VIEW_ROWS, AH.PANE_ROWS, AH.LIST_ROWS, AH.OWNED_ROWS }`);
  expect(rows, "the rows fill the room their boxes leave: 19 list and view rows (a row less than the card holds: the Buy strip is under them), 12 pane entries (three rows of action buttons under them), 18 listings up now and 17 of your auctions, each a view as tall as the Sell card less the view switch's row (a row less on your auctions: Cancel next undercut sits under them)").toEqual([19, 19, 12, 18, 17]);
  const fits = addon.eval(`local AH, out = ${HELPER}, {}
    for i, c in ipairs({ AH.pane, AH.scanCard, AH.shopCard, AH.sellCard, AH.ownedCard, AH.shopCard.body.table, AH.pane.actions[6], AH.upCard, AH.upCard.table, AH.ownedCard.table }) do out[i] = { c:GetLeft(), c:GetRight(), c:GetTop(), c:GetBottom() } end return out`);
  const [l, r, t, b] = [page.rect.left, page.rect.right, page.rect.top, page.rect.bottom];
  expect(fits.every(([cl, cr, ct, cb]) => cl >= l && cr <= r && ct <= t && cb >= b), "every card inside its page, the tables and the last action button too").toBe(true);
  expect([fits[0][1] <= fits[2][0], fits[0][3] > fits[1][2], fits[3][1] <= fits[4][0], fits[3][1] <= fits[7][0], fits[7][2] === fits[4][2], fits[0][1] - fits[0][0], fits[3][1] - fits[3][0]], "the pane left of the list, the scan under the pane; Sell left of Up now and your auctions, which are views in one place; the pane 240 and the Sell card 300 wide less the padding and the boxes' insets").toEqual([true, true, true, true, true, 208, 268]);
  const boxes = addon.eval(`local AH, out = ${HELPER}, {}
    for i, c in ipairs({ AH.pane, AH.scanCard, AH.shopCard, AH.sellCard, AH.upCard, AH.ownedCard }) do
      local b = c.box
      out[i] = { c:GetLeft() - b:GetLeft(), b:GetTop() - c:GetTop(), b:GetRight() - c:GetRight(), c:GetBottom() - b:GetBottom(), select("#", b:GetRegions()) > 0, b:GetLeft(), b:GetRight(), b:GetTop(), b:GetBottom() }
    end return out`);
  expect(boxes.map((b) => b.slice(0, 5)), "every card in its own box (a painted panel), 8 in from its border all round").toEqual(Array(6).fill([8, 8, 8, 8, true]));
  // H66-f-5 (decide, pick A): the cards are wells (GW.WELL), as the game's lists in the same window: the edge in the inset colour.
  const tokenRGB = (name) => addon.eval(`return { ns.Theme.RGB("${name}") }`);
  expect(borderOf(addon, `${HELPER}.pane.box`), "a card's box is a well: its soft edge, no raised line").toEqual(tokenRGB("softEdge"));
  // Whether two boxes (as the rows above: left at 5, right 6, top 7, bottom 8) don't overlap.
  const apart = (a, c) => a[6] <= c[5] || c[6] <= a[5] || a[8] >= c[7] || c[8] >= a[7];
  expect([apart(boxes[0], boxes[1]), apart(boxes[0], boxes[2]), apart(boxes[3], boxes[4]), apart(boxes[3], boxes[5])], "no two boxes on a page overlap (Up now and your auctions are views, one shown at a time)").toEqual([true, true, true, true]);
  expect(addon.eval(`local AH = ${HELPER} return { AH.shopCard.body.table.nameHead:GetText(), AH.upCard.table.nameHead:GetText(), AH.ownedCard.table.nameHead:GetText(), AH.pane.rows[1].name.__justifyH, AH.shopCard.body.table.rows[1].name.__justifyH }`), "the name column headed where rows name an item; names kept to the left").toEqual(["Item", "", "Item", "LEFT", "LEFT"]);
  expect(addon.eval(`local c = ${HELPER}.sellCard return { c.bid:GetTop() < c.price:GetBottom(), c.bid:GetLeft() == c.price:GetLeft(), c.bid:GetRight() <= c:GetRight(), c.undercut:GetRight() <= c.box:GetRight(), c.length:GetRight() <= c.box:GetRight() }`), "the bid under the price, and the form inside its box").toEqual([true, true, true, true, true]);
  // The undercut and length rows sit flush with the card's text: the caption on its left edge, the last segment on its
  // right edge (level with Post); every form row ends there too (Max, the price, the bid), Max as wide as the labels.
  expect(addon.eval(`local c = ${HELPER}.sellCard
    local function last(r) local s for _, x in ipairs(r.segments) do if x:IsShown() then s = x end end return s:GetRight() end
    return { c.undercut.label:GetLeft() - c:GetLeft(), c:GetRight() - last(c.undercut), c:GetRight() - last(c.length),
      c:GetRight() - c.qtyMax:GetRight(), c:GetRight() - c.price:GetRight(), c:GetRight() - c.bid:GetRight(), c.qtyMax:GetWidth() - 60 }`),
  "caption on the card's edge; segments, Max, price and bid ending on its right edge").toEqual([0, 0, 0, 0, 0, 0, 0]);
  expect(addon.eval(`local p = ${HELPER}.pane return { p.actions[3]:GetRight() <= p:GetRight(), p.rows[1]:GetTop() - #p.rows * 20 > p.actions[1]:GetTop(), p.actions[6]:GetBottom() >= p:GetBottom() }`), "the action buttons inside the pane's box, under its last row").toEqual([true, true, true]);
  expect(addon.eval(`local c = ${HELPER}.sellCard return { c.post:GetBottom() - 40 >= c:GetBottom(), c.length:GetBottom() > c.receipt[1]:GetTop(), c.receipt[3]:GetBottom() > c.post:GetTop(), c.price:GetBottom() > c.length:GetTop() or c.bid:GetBottom() > c.price:GetTop(), c.price:GetLeft() == c.qty:GetLeft() }`), "the sell form fits its card with room for the two lines under Post, one field a row, the receipt between the length and Post").toEqual([true, true, true, true, true]);
  expect(addon.eval(`local c = ${HELPER}.ownedCard return { c.cancelNext:GetLeft() == c:GetLeft(), c.check:GetRight() == c:GetRight(), c.table.rows[#c.table.rows]:GetBottom() >= c.cancelNext:GetTop(), c.count:GetLeft() > c.cancelNext:GetRight() }`), "Check undercuts on the heading line, Cancel next undercut at the card's foot under the rows, the count after it").toEqual([true, true, true, true]);
  expect(addon.eval(`local c = ${HELPER}.ownedCard local b = c.cancelNext
    return (c.count:GetTop() + c.count:GetBottom()) / 2 - (b:GetTop() + b:GetBottom()) / 2`), "the count centred on Cancel next undercut's label").toBe(0);
  pickTab(addon, 5);
  expect([addon.frame("Vanguard_AuctionShopping").visible, addon.frame("Vanguard_AuctionSelling").visible, title(addon)], "Posting").toEqual([false, true, "Posting"]);
  pickTab(addon, 1);
  expect([addon.frame("Vanguard_AuctionSelling").visible, title(addon)], "back to the game's Buy: ours hide, the game's title").toEqual([false, "Browse Auctions"]);
  pickTab(addon, 5);
  addon.world.closeAuctionHouse();
  expect(addon.frame("Vanguard_AuctionSelling").visible, "hidden with the window").toBe(false);
  addon.world.openAuctionHouse();
  addon.update(0);
  expect([addon.frame("Vanguard_AuctionSelling").visible, addon.eval("return #AuctionHouseFrame.Tabs"), title(addon)], "open again on the Search page: built once, the game's three tabs still").toEqual([false, 3, "Search"]);
  expect(lastLine(addon), "before any scan").toBe("no scan yet");
});
it("every card wears the card chrome (a heading title in its box's corner, the scan line a status), and its controls the control scale", () => {
  const addon = atAuctionHouse();
  pickTab(addon, 4);
  const [heading, small, gap, tight, buttonH, controlH] = addon.eval("local T = ns.Theme return { T.RoleSize('heading'), T.RoleSize('small'), T.SPACE.gap, T.SPACE.tight, T.BUTTON_H, T.CONTROL_H }");
  const cards = { pane: "Lists", scanCard: "Scan", shopCard: "Search", sellCard: "Sell", upCard: "Up now", ownedCard: "Your auctions" };
  // A card's title: [its text, the heading role's size, the text colour, on the card's box, how far in from the box's left and down from its top].
  const titleOf = (key) => {
    const t = addon.frame(`${HELPER}.${key}.title`);
    const at = addon.eval(`local c = ${HELPER}.${key} local t, b = c.title, c.box return { t:GetParent() == b, t:GetLeft() - b:GetLeft(), b:GetTop() - t:GetTop() }`);
    return [t.text, t.font.size, isTok(addon, t.textColor, "text"), ...at];
  };
  expect(Object.keys(cards).map(titleOf), "ns.WindowTitle kind card: the heading role in the text colour, T.SPACE.gap in from the box's corner").toEqual(Object.values(cards).map((name) => [name, heading, true, true, gap, gap]));
  expect(addon.eval(`return { ${HELPER}.PAD, ${HELPER}.INSET, ${HELPER}.PAGE_X }`), "the boxes' insets are the HUD card's gap; the page's, the tight one").toEqual([gap, gap, tight]);
  const last = addon.frame(`${HELPER}.scanCard.last`);
  expect([last.font.size, isTok(addon, last.textColor, "text2")], "the last-scan line is a status: small, text2").toEqual([small, true]);
  const heights = addon.eval(`local AH = ${HELPER} local c, p, o = AH.sellCard, AH.pane, AH.ownedCard
    return { { AH.scanCard.scan:GetHeight(), p.actions[1]:GetHeight(), p.actions[6]:GetHeight(), c.post:GetHeight(), c.stop:GetHeight(), c.stop:GetHeight() },
      { AH.shopCard.add:GetHeight(), AH.shopCard.search:GetHeight(), AH.shopCard.restock:GetHeight(), o.check:GetHeight(), o.cancelNext:GetHeight(), o.table.rows[1].cancel:GetHeight(),
        o.table.rows[1].relist:GetHeight(), AH.shopCard.view.back:GetHeight(), c.qty:GetHeight(), c.price:GetHeight(), c.qtyMax:GetHeight(), c.bid:GetHeight() },
      { AH.ROW_H, AH.shopCard.body.table.rows[1]:GetHeight() } }`);
  expect(heights, "standalone buttons T.BUTTON_H, inline controls (toolbar and in-row buttons, the form's boxes and Max) T.CONTROL_H, a row as tall as one").toEqual([
    Array(6).fill(buttonH), Array(12).fill(controlH), [controlH, controlH]]);
  const gaps = addon.eval(`local a = ${HELPER}.pane.actions return { a[1]:GetBottom() - a[4]:GetTop(), a[2]:GetLeft() - a[1]:GetRight() }`);
  expect(gaps, "the action buttons T.SPACE.tight apart across and down").toEqual([tight, tight]);
});
it("closing the auction house stops a scan", () => {
  const addon = atAuctionHouse();
  addon.eval("__rows = {} for i = 1, 1000 do __rows[i] = { itemID = 2589, count = 1, buyoutPrice = 50 } end __wfgWorld.ah.replicate = __rows");
  addon.click(SCAN_BUTTON);
  addon.fire("REPLICATE_ITEM_LIST_UPDATE");
  addon.update(0.01);
  addon.world.closeAuctionHouse();
  addon.update(0.01);
  addon.fire("REPLICATE_ITEM_LIST_UPDATE");
  expect(addon.eval(`return { ${HELPER}.scan == nil, ns.AuctionPrices.House().prices[2589] == nil, __wfgWorld.ah.reads }`), "nothing recorded, no more reads").toEqual([true, true, 400]);
  addon.world.openAuctionHouse();
  addon.update(0);
  expect(lastLine(addon), "the cut-short scan doesn't count").toBe("no scan yet");
  addon.click(SCAN_BUTTON);
  expect(addon.eval("return #__wfgWorld.ah.queries"), "so a new one starts at once").toBe(2);
});
it("a finished scan spends the 15 minutes from its start, and your own listings are left out", () => {
  const addon = atAuctionHouse();
  addon.eval(`__wfgWorld.ah.replicate = { { itemID = 2589, count = 1, buyoutPrice = 50, owner = "Tester" },
    { itemID = 2589, count = 2, buyoutPrice = 60, ownerFullName = "Tester-ForeverTest" },
    { itemID = 2589, count = 1, buyoutPrice = 70, owner = __wfgWorld.secret("Tester") },
    { itemID = 2589, count = 4, buyoutPrice = 400, owner = "TEST-ONLY Rival", ownerFullName = "TEST-ONLY Rival-ForeverTest" },
    { itemID = 2589, count = 1, buyoutPrice = 90 }, { itemID = 2592, count = 1, buyoutPrice = 30, owner = "Tester" } }`);
  addon.click(SCAN_BUTTON);
  addon.eval("__now = __now + 120");
  addon.fire("REPLICATE_ITEM_LIST_UPDATE");
  addon.update(0.01);
  const p = addon.eval("local p = ns.AuctionPrices.House().prices return { p[2589].min, p[2589].listings, p[2589].qtys[math.floor(__now / 86400)], p[2592] == nil }");
  expect(p, "yours (by name, by full name) left out; a hidden seller and an unnamed one count").toEqual([70, 3, 6, true]);
  expect(chatHas(addon, /Auction house scanned: 6 listings, prices for 1 items\. 3 of them were yours and are left out\./), "says so").toBe(true);
  expect([addon.eval("return ns.AuctionPrices.House().lastScan"), lastLine(addon)], "the 15 minutes run from the start").toEqual([1790000000, "Scanned 2 min ago · 1 items"]);
});
// Closes the house, puts both scan stamps `ahead` seconds past the clock, and opens it again.
function reopenWithStamps(addon, ahead) {
  addon.world.closeAuctionHouse();
  addon.eval(`ns.AuctionPrices.House().lastScan = __now + ${ahead} ns.AuctionPrices.Store().scannedAt = __now + ${ahead}`);
  addon.world.openAuctionHouse();
  addon.update(0);
}
it("Y6-2 a scan stamped in the future (the clock was ahead, then put right) waits one gap at most", () => {
  const addon = atAuctionHouse();
  reopenWithStamps(addon, 86400);
  expect(addon.eval(`return ${HELPER}.NextScanIn()`), "15 minutes, not a day and 15 minutes").toBe(900);
});
it("Z10-1 the wait after a stamp from the future runs down from the day the house opened", () => {
  const addon = atAuctionHouse();
  reopenWithStamps(addon, 3600);
  addon.eval("__now = __now + 600");
  expect(addon.eval(`return ${HELPER}.NextScanIn()`), "600 s later, 300 left (not 900 until the stamp passes)").toBe(300);
  addon.eval("__now = __now + 300");
  expect(addon.eval(`return ${HELPER}.NextScanIn()`), "the full gap later, the scan is open").toBe(0);
});
it("Z10-1 a clock set back while the house is open still waits one gap at most", () => {
  const addon = atAuctionHouse();
  addon.eval("ns.AuctionPrices.House().lastScan = __now ns.AuctionPrices.Store().scannedAt = __now __now = __now - 3600");
  expect(addon.eval(`return ${HELPER}.NextScanIn()`), "15 minutes, not an hour and 15 minutes").toBe(900);
});
it("Z10-1 a scan stamped in the past is left alone, and so is any stamp while the client can't say the time", () => {
  const addon = atAuctionHouse();
  reopenWithStamps(addon, -300);
  expect(addon.eval("return { ns.AuctionPrices.House().lastScan - __now, ns.AuctionPrices.Store().scannedAt - __now }"), "a real stamp stays where it was").toEqual([-300, -300]);
  addon.eval("time = nil");
  reopenWithStamps(addon, 3600);
  expect(addon.eval("return { ns.AuctionPrices.House().lastScan - __now, #ns.errors }"), "no clock: nothing to clamp to, nothing wiped").toEqual([3600, 0]);
});
it("switches: no tabs, no scan button", () => {
  const off = atAuctionHouse("", { savedVariables: "VanguardDB.profiles = { Default = { AuctionHelper = { panel = false } } }" });
  expect([off.frame("Vanguard_AuctionShopping"), off.eval("return #AuctionHouseFrame.Tabs")], "no pages, the game's three tabs alone").toEqual([null, 3]);
  const noButton = atAuctionHouse("", { savedVariables: "VanguardDB.profiles = { Default = { AuctionHelper = { scanButton = false } } }" });
  expect(noButton.eval(`return ${SCAN_BUTTON}:IsShown()`), "no scan button").toBe(false);
});
it("a house opened in combat still gets its pages", () => {
  const fight = loggedIn(AH_ENV);
  setCombat(fight, true);
  fight.world.openAuctionHouse();
  fight.update(0);
  expect([fight.eval("return #AuctionHouseFrame.Tabs"), fight.eval(`return #${HELPER}.tabs`), fight.eval("return #ns.errors")], "built in the fight: the game's three tabs alone and our page row's three, no error").toEqual([3, 3, 0]);
});
it("a scan's list that arrives during a fight is still read", () => {
  const fight = atAuctionHouse(`__wfgWorld.ah.replicate = ${LINEN}`);
  fight.slash("ah scan");
  setCombat(fight, true);
  fight.fire("REPLICATE_ITEM_LIST_UPDATE");
  fight.update(0.01);
  setCombat(fight, false);
  fight.advance(91);
  expect([fight.eval("return ns.AuctionPrices.House().lastScan"), chatHas(fight, /hasn't answered/)], "the list was read, not given up on").toEqual([1790000000, false]);
});
it("/vg ah says what it knows, scans at the auction house, and forgets prices", () => {
  const addon = loggedIn(AH_ENV);
  addon.slash("ah scan");
  expect(chatHas(addon, /Open the auction house to scan it\./), "away from the auction house").toBe(true);
  addon.world.openAuctionHouse();
  addon.update(0);
  addon.eval(`__wfgWorld.ah.replicate = ${LINEN}`);
  addon.slash("ah scan");
  addon.fire("REPLICATE_ITEM_LIST_UPDATE");
  addon.update(0.01);
  addon.slash("ah");
  expect(chatHas(addon, /Auction prices for 1 item\(s\); last scan: today\./), "the status").toBe(true);
  addon.clearChat();
  addon.slash("ah prices");
  expect(chatHas(addon, /Auction prices for 1 item\(s\)/), "prices alone: the status").toBe(true);
  addon.slash("ah prices clear");
  addon.slash("ah");
  expect([chatHas(addon, /Forgot every auction price\./), chatHas(addon, /Auction prices for 0 item\(s\)/)], "forgotten").toEqual([true, true]);
  const off = loggedIn(AH_ENV, { savedVariables: "VanguardDB.profiles = { Default = { modules = { AuctionHelper = false } } }" });
  off.slash("ah");
  expect(chatHas(off, /The auction helper is off/), "module off").toBe(true);
  const fresh = loggedIn(AH_ENV);
  fresh.slash("ah");
  expect(chatHas(fresh, /last scan: never\./), "never scanned").toBe(true);
});
it("no auction house on this client: the module still starts, builds nothing and doesn't fail", () => {
  const addon = loggedIn(AH_ENV + "C_AuctionHouse = nil", { savedVariables: "VanguardDB.ah = { prices = { [2589] = { min = 90, t = 1790000000, days = {} } }, count = 1 }" });
  addon.world.openAuctionHouse();
  addon.update(0);
  expect([addon.frame("Vanguard_AuctionShopping"), addon.eval("return #ns.errors")], "no tabs, no error").toEqual([null, 0]);
  expect(addon.eval('return __showItem("item:2589")[1][1]'), "saved prices still in tooltips").toBe("AH: 90c (today)");
});
it("a window without the tab row this client knows: nothing is built, and chat says so once", () => {
  const addon = loggedIn(AH_ENV);
  addon.world.openAuctionHouse();
  addon.eval("AuctionHouseFrame.Tabs = nil");
  addon.update(0);
  addon.world.closeAuctionHouse();
  addon.world.openAuctionHouse();
  addon.eval("AuctionHouseFrame.Tabs = nil");
  addon.update(0);
  const said = addon.chat().filter((l) => /no tab row this client knows/.test(l)).length;
  expect([addon.frame("Vanguard_AuctionShopping"), said, addon.eval("return #ns.errors")], "no pages, said once, no error").toEqual([null, 1, 0]);
});
// A Lua list as a JS array (an empty Lua table comes back as {}).
const list = (v) => (Array.isArray(v) ? v : []);

// TEST-ONLY date("*t", t) of a computer `offset` hours from UTC, for the times given (the harness has no date()).
const dateStub = (offset, times) => {
  const rows = times.map((t) => {
    const d = new Date((t + offset * 3600) * 1000);
    const [year, month, day] = [d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()];
    const yday = (Date.UTC(year, month, day) - Date.UTC(year, 0, 1)) / 86400000 + 1;
    return `[${t}] = { year = ${year}, month = ${month + 1}, day = ${day}, yday = ${yday} }`;
  });
  return `local dates = { ${rows.join(", ")} } date = function(_, t) return dates[t] end`;
};
it("'today' and 'yesterday' go by the computer's day: an hour before 19:30 in New York is today, across UTC midnight", () => {
  const now = Date.UTC(2026, 10, 10, 0, 30) / 1000;
  const [hourAgo, lastNight] = [now - 3600, now - 20 * 3600];
  const addon = loggedIn(`time = function() return ${now} end ` + dateStub(-5, [now, hourAgo, lastNight]));
  // What a price's and a quest's "ago" say for time t.
  const ago = (t) => addon.eval(`return { ns.AuctionPrices.Ago(${t}), ns.GetModule("QuestHistory").Ago(${t}) }`);
  expect([ago(hourAgo), ago(lastNight)], "price, scan, sale and turn-in times alike").toEqual([["today", "today"], ["yesterday", "yesterday"]]);
});
it("the computer's day counts every day since 1970, over year ends and leap years; a client without date() counts UTC days", () => {
  const times = [0, 951782400, 951868800, 1735603200, 1735689600, 1798675200, 1798761600 - 1];
  const addon = loggedIn(dateStub(0, times));
  const days = addon.eval(`local out = {} for i, t in ipairs({ ${times.join(", ")} }) do out[i] = ns.AuctionPrices.LocalDay(t) - ns.AuctionPrices.Day(t) end return out`);
  expect(days, "at UTC the computer's day is the UTC day").toEqual(times.map(() => 0));
  const bare = loggedIn("");
  expect(bare.eval("return ns.AuctionPrices.LocalDay(1798675200)"), "no date(): the UTC day").toBe(20818);
});

it("auction money wears the client's coin letters, and a typed price reads them back", () => {
  for (const [locale, price, copper] of [["deDE", "AH: 90k (heute)", "90k"], ["ruRU", "Аук: 90м (сегодня)", "90м"]]) {
    const addon = atAuctionHouse("", { client: `__wfgWorld.locale = "${locale}"` });
    scan(addon, LINEN);
    expect(addon.eval('return __showItem("item:2589")[1][1]'), `${locale}: the tooltip line`).toBe(price);
    expect(addon.eval(`return ns.AuctionPrices.Money(90)`), `${locale}: copper`).toBe(copper);
    expect(addon.eval(`local AH = ns.GetModule("AuctionHelper")
      return { AH.ParseMoney(ns.AuctionPrices.Money(123456)), AH.ParseMoney(ns.AuctionPrices.Money(5)), AH.ParseMoney("12g 34s 56c"), AH.ParseMoney("5x") or false }`),
    `${locale}: Money round-trips through the price box; English letters and unknown ones behave`).toEqual([123456, 5, 123456, false]);
    expect(addon.eval("return ns.AuctionPrices.Money(-500) == '-' .. ns.AuctionPrices.Money(500) and ns.AuctionPrices.Rough(123456) == ns.Format(ns.L['{gold}g {silver}s'], { gold = 12, silver = 34 })"), `${locale}: sign and rough figure`).toBe(true);
  }
  const spanish = atAuctionHouse("", { client: '__wfgWorld.locale = "esES"' });
  expect(spanish.eval(`local AH = ns.GetModule("AuctionHelper")
    return AH.ParseMoney(ns.AuctionPrices.Money(123456))`), "esES: a coin pair with spaces still round-trips").toBe(123456);
});

it("a typed price keeps the thousands mark before the client's own coin letters: 1.500o in Spanish", () => {
  const addon = atAuctionHouse('DECIMAL_SEPERATOR, LARGE_NUMBER_SEPERATOR = ",", "."', { client: '__wfgWorld.locale = "esES"' });
  expect(addon.eval(`local AH = ns.GetModule("AuctionHelper") return { AH.ParseMoney("1.500o"), AH.ParseMoney("1.500 o 20 p"), AH.ParseMoney("1.500g") }`),
    "the Spanish letter reads like the English one").toEqual([15000000, 15002000, 15000000]);
});
it("H44-21-100: a scan larger than the cap ranks all its items together, so a late 1-listing item does not outlive busier ones", () => {
  const addon = atAuctionHouse();
  addon.eval(`local rows = {}
    for i = 1, 10 do for k = 1, 3 do rows[#rows + 1] = { itemID = 1000 + i, count = 1, buyoutPrice = 100 + k } end end
    rows[#rows + 1] = { itemID = 1011, count = 1, buyoutPrice = 50 }
    rows[#rows + 1] = { itemID = 1012, count = 1, buyoutPrice = 50 }
    __wfgWorld.ah.replicate = rows
    ns.AuctionPrices.MAX_ITEMS = 10`);
  addon.eval("ns.GetModule('AuctionHelper').StartScan()");
  addon.fire("REPLICATE_ITEM_LIST_UPDATE");
  for (let i = 0; i < 5; i++) addon.update(0.01);
  const kept = addon.eval("local out = {} for id, p in pairs(ns.AuctionPrices.House().prices) do out[#out + 1] = id .. ':' .. tostring(p.listings) end table.sort(out) return out");
  expect(kept.length, "down to the cap's keep (9 of 10)").toBe(9);
  expect(kept.every((k) => k.endsWith(":3")), "the busiest nine stay; both 1-listing items go").toBe(true);
});
// TEST-ONLY: a client that names a ruleset (so this home's key gains "hardcore"), and two saved houses: this
// character's under the key from before the ruleset (the older prices), another realm's (newer).
const RULESET_ENV = `__now = 1790000000 time = function() return __now end
  C_GameRules = C_GameRules or {} C_GameRules.IsHardcoreActive = function() return true end`;
const RULESET_SAVED = (() => {
  // A saved price row of one listing, priced at time t.
  const row = (t) => `{ min = 5, t = ${t}, listings = 1, days = {} }`;
  // A saved house of three items priced at time t.
  const house = (t) => `{ count = 3, lastScan = 0, prices = { [1] = ${row(t)}, [2] = ${row(t)}, [3] = ${row(t)} } }`;
  return `VanguardDB.ah = { houses = { ["ForeverTest-Alliance"] = ${house(1790000000 - 864000)}, ["Other-Horde"] = ${house(1790000000 - 86400)} } }`;
})();
it("H44-21-101: the all-houses cap at login keeps this character's house when its key gained a ruleset", () => {
  const addon = loggedIn(RULESET_ENV + "\nns.AuctionPrices.MAX_ALL_ITEMS = 4", { savedVariables: RULESET_SAVED });
  const keys = addon.eval("local keys = {} for k in pairs(VanguardDB.ah.houses) do keys[#keys + 1] = k end table.sort(keys) return table.concat(keys, ',')");
  expect(keys, "the older key's house moved to the ruleset key and stayed; the other realm's went").toBe("ForeverTest-hardcore-Alliance");
});
it("H44-21-101: making room in the saved file drops other homes first, not the one that holds this character's prices", () => {
  const addon = loggedIn(RULESET_ENV, { savedVariables: RULESET_SAVED });
  const out = addon.eval("local n = ns.AuctionPrices.DropOldestHomes(1, function() return 1 end) local keys = {} for k in pairs(VanguardDB.ah.houses) do keys[#keys + 1] = k end return { n, table.concat(keys, ',') }");
  expect(out).toEqual([1, "ForeverTest-hardcore-Alliance"]);
});

it("H46-31-201 the Search, Posting and Ledger pages switch is a reload row; tabs already built keep working until then", () => {
  const addon = atAuctionHouse(CLICK_LUA);
  addon.eval('ns.Options.Show("town")');
  addon.eval('__click("Search, Posting and Ledger pages")');
  expect([addon.eval("return ns.Settings('AuctionHelper').panel"), addon.eval("return Vanguard_Options.reload:IsShown()")], "off, and the footer asks for a reload").toEqual([false, true]);
  addon.world.closeAuctionHouse();
  addon.eval(`__paints, __paint = 0, ${HELPER}.PaintScan ${HELPER}.PaintScan = function(...) __paints = __paints + 1 return __paint(...) end`);
  addon.world.openAuctionHouse();
  addon.update(0);
  expect(addon.eval(`return { #${HELPER}.tabs, __paints > 0 }`), "the built page row is still painted at the next opening").toEqual([3, true]);
});

// TEST-ONLY: a house of 1000 items, two listings each, and a count of the price records made in each frame.
const BIG_HOUSE = `local rows = {}
  for i = 1, 1000 do
    rows[#rows + 1] = { itemID = 5000 + i, count = 1, buyoutPrice = 100 + i % 50 }
    rows[#rows + 1] = { itemID = 5000 + i, count = 2, buyoutPrice = 300 + i % 70 }
  end
  __wfgWorld.ah.replicate = rows`;
// Starts a scan of BIG_HOUSE with its list in and every AP.Record counted (in __made).
function startBigScan(addon) {
  addon.eval(`${BIG_HOUSE} ${HELPER}.PaintScan() __made = 0
    local record = ns.AuctionPrices.Record
    ns.AuctionPrices.Record = function(...) __made = __made + 1 return record(...) end`);
  addon.click(SCAN_BUTTON);
  addon.fire("REPLICATE_ITEM_LIST_UPDATE");
}
// Runs frames until the scan ends; the records made in each frame that made any.
function bigScan(addon, afterFrame = () => {}) {
  startBigScan(addon);
  const frames = [];
  for (let i = 0; i < 20 && addon.eval(`return ${HELPER}.scan ~= nil`); i++) {
    addon.update(0.016);
    frames.push(addon.eval("local n = __made __made = 0 return n"));
    afterFrame(i);
  }
  return frames.filter((n) => n > 0);
}

it("H48-7-52: a scan records at most AH.SCAN_ROWS items a frame, all with the scan's moment, and then finishes as before", () => {
  const addon = atAuctionHouse();
  const frames = bigScan(addon);
  expect(frames.reduce((a, b) => a + b, 0), "every item recorded").toBe(1000);
  expect(Math.max(...frames), "none of the frames records more than the walk reads").toBeLessThanOrEqual(400);
  expect(addon.eval("local p = ns.AuctionPrices.House().prices return { p[5001].t == p[6000].t, p[5001].min, p[5001].listings, ns.AuctionPrices.House().count }"), "one moment for all").toEqual([true, 101, 2, 1000]);
  expect(chatHas(addon, /Auction house scanned: 2000 listings, prices for 1000 items\./), "the same line").toBe(true);
  expect([lastLine(addon), addon.eval(`return ${HELPER}.scan == nil and ${HELPER}.walker:IsShown()`)], "stamped, the walker stopped").toEqual(["Scanned 0 min ago · 1,000 items", false]);
});

it("H48-7-52: the house closing while the prices are recorded still records them all and stamps the scan", () => {
  const addon = atAuctionHouse();
  let closed = false;
  const frames = bigScan(addon, () => {
    if (closed || addon.eval(`return ${HELPER}.scan == nil or ${HELPER}.scan.ids == nil`)) return;
    closed = true;
    addon.world.closeAuctionHouse();
  });
  expect([closed, frames.reduce((a, b) => a + b, 0)], "closed after the walk, in the recording").toEqual([true, 1000]);
  expect(addon.eval(`return { ${HELPER}.scan == nil, ${HELPER}.walker:IsShown(), ns.AuctionPrices.House().count, ns.AuctionPrices.House().lastScan > 0, #ns.errors }`), "finished, stamped and stopped").toEqual([true, false, 1000, true, 0]);
});

it("H48-10-7: a logout while the prices are recorded records the rest and stamps the scan", () => {
  const addon = atAuctionHouse();
  let atLogout = null;
  bigScan(addon, () => {
    if (atLogout || addon.eval(`return ${HELPER}.scan == nil or ${HELPER}.scan.ids == nil`)) return;
    addon.fire("PLAYER_LOGOUT");
    atLogout = addon.eval(`return { ${HELPER}.scan == nil, ns.AuctionPrices.House().count, ns.AuctionPrices.House().lastScan > 0, #ns.errors }`);
  });
  expect(atLogout, "by the end of the logout: finished, all recorded, stamped").toEqual([true, 1000, true, 0]);
  addon.fire("PLAYER_LOGOUT");
  expect(addon.eval("return #ns.errors"), "a logout with no scan does nothing").toBe(0);
});

it("H48-7-52: recording a price a row already has makes no tables for its days", () => {
  const addon = atAuctionHouse();
  addon.eval(`ns.AuctionPrices.Record(2589, 90, __now) __fills = 0 local fill = ns.Fill ns.Fill = function(t, defaults) if defaults.days then __fills = __fills + 1 end return fill(t, defaults) end`);
  addon.eval("ns.AuctionPrices.Record(2589, 80, __now + 1) ns.AuctionPrices.Record(2589, 70, __now + 2)");
  expect(addon.eval("return { __fills, ns.AuctionPrices.House().prices[2589].min }"), "none filled, the price still noted").toEqual([0, 70]);
  addon.eval("ns.AuctionPrices.House().prices[2589].qtys = 'broken' ns.AuctionPrices.Record(2589, 60, __now + 3)");
  expect(addon.eval("return { __fills, type(ns.AuctionPrices.House().prices[2589].qtys) }"), "a damaged row is mended").toEqual([1, "table"]);
});

it("H48-8-2 /vg ah prices reads clear in any case", () => {
  const addon = atAuctionHouse();
  addon.eval("ns.AuctionPrices.Record(2589, 90, __now)");
  addon.slash("ah prices CLEAR");
  expect(list(houses(addon)), "CLEAR forgot every house").toEqual([]);
});

// The game's window as Vanguard's tabs find it: its own fields (by value), the entries of its Tabs list and
// of its tabsForDisplayMode lookup, copied into __before or __after.
const SNAPSHOT = (name) => `local w = AuctionHouseFrame
  local own, tabs, modes = {}, {}, {}
  for k, v in pairs(__wfgStub.gameFields[w]) do own[k] = v end
  for i, t in ipairs(w.Tabs) do tabs[i] = t end
  for k, v in pairs(w.tabsForDisplayMode) do modes[k] = v end
  ${name} = { own = own, tabs = tabs, modes = modes }`;
// What changed between the two snapshots, as plain lists: "write:numTabs" for a field of the window that is new or
// changed, "hook:SetDisplayMode" for a method that hooksecurefunc stood a hook in for, the Tabs entries added at the
// end and any earlier entry changed, the display-mode entries added and any earlier one changed.
const SNAPSHOT_DIFF = `local out, before, after = { fields = {}, tabsAdded = {}, tabsChanged = {}, modesAdded = {}, modesChanged = {} }, __before, __after
  for k, v in pairs(after.own) do
    if before.own[k] ~= v then out.fields[#out.fields + 1] = (__wfgStub.transparent[v] and "hook:" or "write:") .. tostring(k) end
  end
  for k in pairs(before.own) do if after.own[k] == nil then out.fields[#out.fields + 1] = "removed:" .. tostring(k) end end
  table.sort(out.fields)
  for i, t in ipairs(after.tabs) do
    if i > #before.tabs then out.tabsAdded[#out.tabsAdded + 1] = i elseif before.tabs[i] ~= t then out.tabsChanged[#out.tabsChanged + 1] = i end
  end
  for k, v in pairs(after.modes) do
    if before.modes[k] == nil then out.modesAdded[#out.modesAdded + 1] = v elseif before.modes[k] ~= v then out.modesChanged[#out.modesChanged + 1] = v end
  end
  for k in pairs(before.modes) do if after.modes[k] == nil then out.modesChanged[#out.modesChanged + 1] = -1 end end
  table.sort(out.modesAdded)
  return { out.fields, out.tabsAdded, out.tabsChanged, out.modesAdded, out.modesChanged, #before.tabs, after.own.numTabs, #after.tabs }`;
it("the game's window gets no write from Vanguard's pages: no field, no entry in its Tabs list or its tabsForDisplayMode lookup, no tab count", () => {
  const addon = loggedIn(AH_ENV);
  addon.world.openAuctionHouse();
  addon.eval(SNAPSHOT("__before"));
  addon.update(0);
  addon.eval(SNAPSHOT("__after"));
  const [fields, tabsAdded, tabsChanged, modesAdded, modesChanged, tabsBefore, numTabs, tabsAfter] = addon.eval(SNAPSHOT_DIFF);
  // A Lua list as a JS array (an empty Lua table comes back as {}).
  const list = (v) => (Array.isArray(v) ? v : []);
  expect(tabsBefore, "the window's own Buy, Sell and Auctions were there before").toBe(3);
  expect(fields, "the window's own fields: only the four post-hooks (each runs the game's method first), and no write").toEqual(["hook:SendBrowseQuery", "hook:SetDisplayMode", "hook:SetPostItem", "hook:UpdateTitle"]);
  expect([list(tabsAdded), list(tabsChanged), tabsAfter], "Tabs: none added, none of the game's changed").toEqual([[], [], 3]);
  expect([list(modesAdded), list(modesChanged)], "tabsForDisplayMode: no new entry, none of the game's changed").toEqual([[], []]);
  expect(numTabs, "numTabs is still the game's three").toBe(3);
  addon.eval(`${HELPER}.ShowPage(2) ${HELPER}.ShowPage(1) AuctionHouseFrame:SetDisplayMode(AuctionHouseFrameDisplayMode.Auctions) ${HELPER}.ShowPage(2) AuctionHouseFrame:SetDisplayMode(AuctionHouseFrameDisplayMode.Buy)`);
  addon.eval(SNAPSHOT("__after"));
  expect(addon.eval(SNAPSHOT_DIFF)[0], "after the pages were shown, switched and put away, still no write").toEqual(["hook:SendBrowseQuery", "hook:SetDisplayMode", "hook:SetPostItem", "hook:UpdateTitle"]);
  expect(addon.eval("return #ns.errors"), "no error").toBe(0);
});

// The name of what a click at (dx from the window's left, dy down from its top) lands on: "host" for the host or
// anything on it, "game" for a page frame of the game's, "star" for a list row's favorite star, "window" for the
// window itself or "other" (Vanguard's dressing of it, the page row), "nothing" for none.
const landsOn = (addon, dx, dy) => {
  const window = addon.frame("AuctionHouseFrame").rect;
  return addon.eval(`local w = __wfgWorld.frameAt(${window.left + dx}, ${window.top - dy})
    if not w then return "nothing" end
    local f = AuctionHouseFrame
    local game = { f.BrowseResultsFrame, f.ItemSellFrame, f.ItemSellList, f.CommoditiesSellFrame, f.CommoditiesSellList, f.AuctionsFrame, f.ItemBuyFrame, f.CommoditiesBuyFrame }
    if w == f.BrowseResultsFrame.FavoriteButton then return "star" end
    for _, page in ipairs(game) do if w == page then return "game" end end
    local up = w
    while up do if up == Vanguard_AuctionHost then return "host" end up = up:GetParent() end
    return w == f and "window" or "other"`);
};
it("no click reaches the game's page under the host: the whole content area is the host's, over every page and star of the game's", () => {
  const addon = atAuctionHouse();
  const points = [[400, 200], [15, 40], [395, 250], [5, 35], [790, 505], [400, 500]];
  expect(points.map(([x, y]) => landsOn(addon, x, y)), "the window opens on the host: every point is its").toEqual(Array(6).fill("host"));
  pickTab(addon, 1);
  // The center, the star's place, and the content area's corners and edges (4 in from the sides, 30 below the top, 30 above the bottom).
  expect(points.map(([x, y]) => landsOn(addon, x, y)), "the game's Buy page and its star take the clicks while the host is away").toEqual(["game", "star", "game", "game", "game", "game"]);
  pickTab(addon, 4);
  expect(points.map(([x, y]) => landsOn(addon, x, y)), "Search on the host over the Buy page: every point is the host's").toEqual(Array(6).fill("host"));
  addon.eval("AuctionHouseFrame:SendBrowseQuery('', 0, 0, {})");
  pickTab(addon, 5);
  for (const mode of ["ItemSell", "CommoditiesSell", "Auctions", "ItemBuy", "CommoditiesBuy"]) {
    addon.eval(`AuctionHouseFrame:SetDisplayMode(AuctionHouseFrameDisplayMode.${mode})`);
    pickTab(addon, 5);
    expect(points.map(([x, y]) => landsOn(addon, x, y)), `Posting over the game's ${mode} page: every point is the host's`).toEqual(Array(6).fill("host"));
  }
  expect([landsOn(addon, 400, 10), landsOn(addon, -50, 200)], "above the content area the window's own or its dressing, beyond it nothing").toEqual(["other", "nothing"]);
  addon.eval("local h = Vanguard_AuctionHost h.__scripts.OnMouseWheel(h, -1)");
  expect(addon.eval("return { Vanguard_AuctionHost:GetFrameStrata(), Vanguard_AuctionHost:IsMouseClickEnabled(), #ns.errors }"), "the host is in the strata of the game's stars, takes the mouse, and the wheel over it goes nowhere").toEqual(["HIGH", true, 0]);
  pickTab(addon, 2);
  expect([landsOn(addon, 400, 200), addon.frame("Vanguard_AuctionHost").visible], "the game's Sell tab puts the host away: its page takes the clicks again").toEqual(["game", false]);
});
it("a bag click with Posting open keeps Posting on the host over the game's sell page; with Lists open it shows the game's", () => {
  const addon = atAuctionHouse("__wfgWorld.items[9001] = { name = 'TEST-ONLY Blade', icon = 'TEST-ONLY-BLADE' } __wfgWorld.bags[0][2] = { itemID = 9001, count = 1 }");
  pickTab(addon, 5);
  addon.world.postFromBag(0, 2);
  expect([addon.eval("return AuctionHouseFrame.displayMode == AuctionHouseFrameDisplayMode.ItemSell"), addon.frame("Vanguard_AuctionSelling").visible, title(addon), landsOn(addon, 400, 200), addon.eval(`return ${HELPER}.sell ~= nil`)], "the game's sell page has the item beneath; Posting is shown, titled and has it too").toEqual([true, true, "Posting", "host", true]);
  addon.eval("AuctionHouseFrame:SetDisplayMode(AuctionHouseFrameDisplayMode.Buy)");
  pickTab(addon, 4);
  addon.world.postFromBag(0, 2);
  expect([addon.frame("Vanguard_AuctionShopping").visible, title(addon), landsOn(addon, 400, 200)], "from Search: the game's own sell page shows, not Posting").toEqual([false, "Sell", "game"]);
});
it("a fight with the host open: pages switch, the game's tabs put it away, and the house closes and opens, with nothing protected touched and no error", () => {
  const addon = atAuctionHouse();
  pickTab(addon, 4);
  setCombat(addon, true);
  pickTab(addon, 5);
  pickTab(addon, 4);
  expect([addon.frame("Vanguard_AuctionHost").visible, addon.eval(`return ${HELPER}.hostPage`), title(addon)], "pages switch in the fight").toEqual([true, 1, "Search"]);
  pickTab(addon, 3);
  expect([addon.frame("Vanguard_AuctionHost").visible, title(addon)], "the game's Auctions tab in the fight: the host away, the game's title").toEqual([false, "Auctions"]);
  pickTab(addon, 4);
  addon.world.closeAuctionHouse();
  addon.world.openAuctionHouse();
  addon.update(0);
  pickTab(addon, 5);
  setCombat(addon, false);
  expect([addon.eval("return #__wfgWorld.ah.restricted"), addon.eval("return #ns.errors"), addon.frame("Vanguard_AuctionHost").visible], "no restricted call, no error").toEqual([0, 0, true]);
});
it("each page registers what closing the house forgets: they run in order, one that fails is reported and the rest still run, and the host is put away", () => {
  expectErrors("auction house closed: TEST-ONLY: a page that cannot forget");
  const addon = atAuctionHouse();
  addon.eval(`__closed = {} local AH = ${HELPER}
    AH.OnClose(function() table.insert(__closed, "first") end)
    AH.OnClose(function() error("TEST-ONLY: a page that cannot forget", 0) end)
    AH.OnClose(function() table.insert(__closed, "last") end)`);
  pickTab(addon, 5);
  addon.eval(`${HELPER}.sell = { id = 1 }`);
  addon.world.closeAuctionHouse();
  expect([addon.eval("return __closed"), addon.eval(`return { ${HELPER}.hostPage == nil, ${HELPER}.lastPage == nil, ${HELPER}.sell == nil, Vanguard_AuctionHost:IsShown() }`), title(addon)], "the registered ones ran, the sale is forgotten, the host away, the game's title back").toEqual([["first", "last"], [true, true, true, false], "Browse Auctions"]);
  expect(addon.eval("return #ns.errors"), "the failing one is reported, once").toBe(1);
});

// The saved-data size at the price store's caps (A2, design D7): 12000 items over two houses (AP.MAX_ITEMS in
// each, so AP.MAX_ALL_ITEMS in all), each with a price row of AP.DAYS days of lows, units and market values, with
// numbers of the size a busy house has (prices up to 50g, units up to 5000, listing counts up to 300, 10-digit
// times, 5-digit days). Two sizes: Vanguard's own estimate (SettingsGuard.Bytes, what /vg mem and the size audit
// use) and a faithful SavedVariables text (tab-indented `["key"] = value,` lines, as the game writes the file).
// The prices may take at most this share of SettingsGuard.BUDGET (the 16 MB the audit keeps the account file
// under), which leaves the rest for everything else the account file holds and for the audit's own estimate error.
// Measured with this fixture (2026-12-08): the estimate 6,993,012 bytes (41.7%), the text 7,941,051 bytes (47.3%): the
// estimate reads about 12% under the text, so the text is the one to watch.
const PRICES_BUDGET_SHARE = 0.5;
const FULL_STORE = `local AP, G = ns.AuctionPrices, ns.SettingsGuard
  local today = math.floor(__now / 86400)
  local function row(i)
    local p = { min = 1 + (i * 7919) % 500000, t = __now - (i * 31) % 86400, listings = 1 + (i * 17) % 300, days = {}, qtys = {}, markets = {} }
    for d = 0, AP.DAYS - 1 do
      local day, wobble = today - d, 1 + (i * (d + 3)) % 97
      p.days[day], p.qtys[day], p.markets[day] = p.min + wobble, 1 + (i * (d + 5)) % 5000, p.min + wobble * 3
    end
    return p
  end
  local function house(first)
    local prices = {}
    for i = first, first + AP.MAX_ITEMS - 1 do prices[10000 + i] = row(i) end
    return { prices = prices, count = AP.MAX_ITEMS, lastScan = __now }
  end
  VanguardDB.ah = { lists = {}, houses = { ["ForeverTest-Alliance"] = house(1), ["OtherRealm-Alliance"] = house(AP.MAX_ITEMS + 1) } }
  -- The game's text for a value: indented one tab a level.
  local function text(v, indent)
    if type(v) == "string" then return string.format("%q", v) end
    if type(v) ~= "table" then return tostring(v) end
    local out = { "{\\n" }
    for k, x in pairs(v) do
      out[#out + 1] = indent .. "\\t[" .. (type(k) == "string" and string.format("%q", k) or tostring(k)) .. "] = " .. text(x, indent .. "\\t") .. ",\\n"
    end
    out[#out + 1] = indent .. "}"
    return table.concat(out)
  end`;
it("a price store full to its caps (12000 items, 7 days each, two houses) stays under half of the saved-file budget", () => {
  const addon = atAuctionHouse();
  const sizes = addon.eval(`${FULL_STORE}
    local items = 0 for _, h in pairs(VanguardDB.ah.houses) do items = items + h.count end
    return { items, AP.MAX_ALL_ITEMS, G.Bytes(VanguardDB.ah), #text(VanguardDB.ah, ""), G.BUDGET }`);
  const [items, cap, estimate, written, budget] = sizes;
  expect([items, cap, budget], "the fixture holds the most the store allows, against the 16 MB budget").toEqual([12000, 12000, 16 * 1024 * 1024]);
  expect(estimate, `Vanguard's estimate is under ${PRICES_BUDGET_SHARE * 100}% of the budget`).toBeLessThan(PRICES_BUDGET_SHARE * budget);
  expect(written, `the SavedVariables text is under ${PRICES_BUDGET_SHARE * 100}% of the budget`).toBeLessThan(PRICES_BUDGET_SHARE * budget);
  expect(addon.eval("return #ns.errors"), "no error").toBe(0);
});

// A house over its cap (AP.MAX_ITEMS 100, so a prune keeps 90) of items 1001 to 1101, priced one second apart,
// 1001 the longest ago, with `extra` Lua run first (the protections); the IDs that are left, as a sorted list.
function pruned(extra, count = 101, max = 100) {
  const addon = atAuctionHouse();
  addon.eval(`local AP = ns.AuctionPrices AP.MAX_ITEMS = ${max} ${extra}
    for i = 1, ${count} do AP.Record(1000 + i, 5, __now + i, { listings = 1 }) end AP.Cap()`);
  const left = addon.eval("local out = {} for id in pairs(ns.AuctionPrices.House().prices) do out[#out + 1] = id end table.sort(out) return { ns.AuctionPrices.House().count, out }");
  return { addon, count: left[0], ids: left[1] };
}
// The IDs from `from` to `to`, as the list a house has.
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
it("a prune never drops an item on a shopping list, on Keep stocked or in your bags, though they are the oldest; the rest goes by the old rule", () => {
  const { addon, count, ids } = pruned(`AP.Store().lists.Shopping = { 1001, { term = 1005, exact = false }, "TEST-ONLY Linen" }
    ns.GetModule("Errands").StockList()[1002] = 3
    __wfgWorld.bags[0][1] = { itemID = 1003, count = 1 } __wfgWorld.bags[5] = { { itemID = 1004, count = 1 } } __wfgWorld.bagSizes[5] = 1`);
  // 5 protected oldest: 1001 to 1005 (a list, a list entry with filters, Keep stocked, a bag, the reagent bag). The other 96 keep
  // the 85 priced last (1017 to 1101), which with the 5 make the 90 a prune keeps; 1006 to 1016 go, the oldest of the rest.
  expect([count, ids], "90 kept: the five protected and the 85 newest of the others").toEqual([90, [...range(1001, 1005), ...range(1017, 1101)]]);
  expect(addon.eval("return #ns.errors"), "a name on a list is no item ID: kept by nothing, and no error").toBe(0);
});
it("with nothing protected a prune is the old rule: the 90 priced last stay", () => {
  const { count, ids } = pruned("");
  expect([count, ids], "1001 to 1011 go").toEqual([90, range(1012, 1101)]);
});
it("when the protected items alone are over the target, a prune keeps them all and drops only the rest", () => {
  const { addon, count, ids } = pruned(`AP.MAX_ITEMS = 10 local list = {} for id = 1001, 1012 do list[#list + 1] = id end AP.Store().lists.Shopping = list`, 20, 10);
  expect([count, ids], "12 protected, over the 9 a prune keeps: all 12 stay, all 8 others go").toEqual([12, range(1001, 1012)]);
  expect(addon.eval("return #ns.errors"), "no error").toBe(0);
});
it("a protector that fails stops the prune, reported, so nothing it should keep is dropped", () => {
  expectErrors("auction price protectors: eval:2: TEST-ONLY protector");
  const { addon, count } = pruned("AP.Protect(function() error('TEST-ONLY protector') end)");
  expect([count, addon.eval("return #ns.errors")], "all 101 kept, one error").toEqual([101, 1]);
});
