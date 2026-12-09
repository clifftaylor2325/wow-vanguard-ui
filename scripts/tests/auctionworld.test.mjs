// auctionworld: the TEST-ONLY model of the game's auction window (scripts/lib/wow-world.lua), B0 of the workbench plan
// (docs/design/AUCTION-HOUSE.md): the pages behind SetDisplayMode, a bag click, the Buy page's browse answers in pages and
// the listing pages. The model is written from Blizzard_AuctionHouseUI's source (Shared/Blizzard_AuctionHouseFrame.lua,
// ...BrowseResultsFrame.lua, ...SellFrame.lua); the page size of a browse answer is unverified until dump 11.

import { expect, it } from "vitest";
import { createAddon } from "../lib/lua-harness.mjs";
import { SETUP_DONE } from "./helpers.mjs";

// TEST-ONLY items: a boe blade (an item), a herb (a commodity), a pending one (its data has not loaded), and one of each in the bags.
const BAGS = `__wfgWorld.items[9001] = { name = "TEST-ONLY Blade", icon = "TEST-ONLY-BLADE" }
  __wfgWorld.items[9002] = { name = "TEST-ONLY Herb", icon = "TEST-ONLY-HERB", commodity = true }
  __wfgWorld.bags[0] = { [1] = { itemID = 9001, count = 1 }, [2] = { itemID = 9002, count = 20 }, [3] = { itemID = 9003, count = 1 }, [4] = { itemID = 9001, count = 1, noAuction = true } }
  __events = {}
  local f = CreateFrame("Frame")
  for _, e in ipairs({ "AUCTION_HOUSE_BROWSE_RESULTS_UPDATED", "AUCTION_HOUSE_BROWSE_RESULTS_ADDED" }) do f:RegisterEvent(e) end
  f:SetScript("OnEvent", function(_, event, added) __events[#__events + 1] = event .. (added and (":" .. #added) or "") end)`;

// A logged-in addon with the TEST-ONLY bags and the house open.
function atHouse(extra = "") {
  const addon = createAddon({ savedVariables: SETUP_DONE });
  addon.eval(BAGS + extra);
  addon.login();
  addon.world.openAuctionHouse();
  addon.update(0);
  return addon;
}
// The page frames shown, by key, sorted.
const shown = (addon) => addon.eval(`local out = {}
  for _, key in ipairs({ "CategoriesList", "SearchBar", "BrowseResultsFrame", "WoWTokenResults", "CommoditiesBuyFrame", "ItemBuyFrame", "ItemSellFrame", "ItemSellList", "CommoditiesSellFrame", "CommoditiesSellList", "WoWTokenSellFrame", "AuctionsFrame" }) do
    if AuctionHouseFrame[key]:IsShown() then out[#out + 1] = key end
  end
  table.sort(out) return out`);
// The name of the display mode the window is in.
const modeName = (addon) => addon.eval(`for k, v in pairs(AuctionHouseFrameDisplayMode) do if v == AuctionHouseFrame:GetDisplayMode() then return k end end return "none"`);
const mode = (addon, name) => addon.eval(`AuctionHouseFrame:SetDisplayMode(AuctionHouseFrameDisplayMode.${name})`);
// The events the test's frame saw since the last call.
const events = (addon) => addon.eval("local out = __events __events = {} return out");
// A Lua list as a JS array (an empty Lua table comes back as {}).
const list = (v) => (Array.isArray(v) ? v : []);
// n rows of a browse answer.
const ROWS = (n) => `(function() local rows = {} for i = 1, ${n} do rows[i] = { itemKey = C_AuctionHouse.MakeItemKey(9000 + i), totalQuantity = i, minPrice = 100 + i, containsOwnerItem = false } end return rows end)()`;

it("each display mode shows its own frames and hides the other pages, as the game's SetDisplayMode does", () => {
  const addon = atHouse();
  expect([modeName(addon), shown(addon)], "opened on Buy: the categories, the search bar and the browse list").toEqual(["Buy", ["BrowseResultsFrame", "CategoriesList", "SearchBar"]]);
  const modes = { ItemBuy: ["CategoriesList", "ItemBuyFrame", "SearchBar"], CommoditiesBuy: ["CategoriesList", "CommoditiesBuyFrame", "SearchBar"], ItemSell: ["ItemSellFrame", "ItemSellList"], CommoditiesSell: ["CommoditiesSellFrame", "CommoditiesSellList"], WoWTokenSell: ["WoWTokenSellFrame"], Auctions: ["AuctionsFrame"], Buy: ["BrowseResultsFrame", "CategoriesList", "SearchBar"] };
  for (const [name, frames] of Object.entries(modes)) {
    mode(addon, name);
    expect([modeName(addon), shown(addon)], name).toEqual([name, frames]);
  }
  expect(addon.eval("local w = AuctionHouseFrame return { w.tabsForDisplayMode[AuctionHouseFrameDisplayMode.CommoditiesSell], w.tabsForDisplayMode[AuctionHouseFrameDisplayMode.WoWTokenSell], w.tabsForDisplayMode[AuctionHouseFrameDisplayMode.WoWTokenBuy] }"), "the Sell tab answers for the commodity and token sell modes, the Buy tab for the token page").toEqual([2, 2, 1]);
});

it("the same mode again changes nothing, a mode with a tab selects it and names the title, and one with no tab leaves both", () => {
  const addon = atHouse();
  addon.eval("AuctionHouseFrame.ItemBuyFrame:Hide()");
  mode(addon, "Buy");
  expect(shown(addon), "the same mode returns early: nothing is shown again").toEqual(["BrowseResultsFrame", "CategoriesList", "SearchBar"]);
  mode(addon, "Auctions");
  expect(addon.eval("return { AuctionHouseFrame.selectedTab, AuctionHouseFrame.TitleContainer.TitleText:GetText() }"), "Auctions: tab 3 and its title").toEqual([3, "Auctions"]);
  addon.eval("AuctionHouseFrame:SetDisplayMode({ 'ItemBuyFrame' })");
  expect([addon.eval("return { AuctionHouseFrame.selectedTab, AuctionHouseFrame.TitleContainer.TitleText:GetText() }"), shown(addon)], "a mode no tab owns: the tab and the title stay, its frames show").toEqual([[3, "Auctions"], ["ItemBuyFrame"]]);
});

it("Buy becomes the token page while the token category is picked, and a sell mode becomes the page of the item put up", () => {
  const addon = atHouse();
  addon.eval("__wfgWorld.ah.tokenCategory = true");
  mode(addon, "Auctions");
  mode(addon, "Buy");
  expect([modeName(addon), shown(addon), addon.eval("return AuctionHouseFrame.selectedTab")], "the token page, on the Buy tab").toEqual(["WoWTokenBuy", ["CategoriesList", "SearchBar", "WoWTokenResults"], 1]);
  addon.eval("__wfgWorld.ah.tokenCategory = false");
  addon.world.postFromBag(0, 2);
  mode(addon, "Auctions");
  mode(addon, "ItemSell");
  expect(modeName(addon), "the Sell tab with a commodity put up shows the commodity page").toEqual("CommoditiesSell");
  addon.world.postFromBag(0, 1);
  mode(addon, "Auctions");
  mode(addon, "CommoditiesSell");
  expect([modeName(addon), addon.eval("return AuctionHouseFrame.ItemSellFrame:GetItem() ~= nil and AuctionHouseFrame.CommoditiesSellFrame:GetItem() == nil")], "a blade put up replaces the herb: its page, and only its page holds an item").toEqual(["ItemSell", true]);
});

it("a bag click puts the item up and shows its sell page; what the game won't take changes nothing but the record", () => {
  const addon = atHouse();
  addon.world.postFromBag(0, 1);
  expect([modeName(addon), shown(addon), addon.eval("return AuctionHouseFrame.ItemSellFrame:GetItem().slotIndex"), addon.eval("return AuctionHouseFrame.selectedTab")], "an item: the item sell page and its list, the Sell tab").toEqual(["ItemSell", ["ItemSellFrame", "ItemSellList"], 1, 2]);
  addon.world.postFromBag(0, 2);
  expect([modeName(addon), addon.eval("local w = AuctionHouseFrame return { w.ItemSellFrame:GetItem() == nil, w.CommoditiesSellFrame:GetItem().slotIndex, w.CommoditiesSellList.itemID }")], "a commodity: its page, the old item cleared, the list asked for its ID").toEqual(["CommoditiesSell", [true, 2, 9002]]);
  for (const slot of [3, 4]) {
    addon.world.postFromBag(0, slot);
    expect([modeName(addon), addon.eval("return AuctionHouseFrame.CommoditiesSellFrame:GetItem().slotIndex"), addon.eval("return __wfgWorld.ah.postItem.slotIndex")], `slot ${slot} (data not loaded, or one the house won't take): nothing changes, the click is recorded`).toEqual(["CommoditiesSell", 2, slot]);
  }
  addon.eval("AuctionHouseMultisellProgressFrame = CreateFrame('Frame') AuctionHouseMultisellProgressFrame:Show()");
  addon.world.postFromBag(0, 1);
  expect(modeName(addon), "no new item while a multisell shows").toEqual("CommoditiesSell");
  addon.eval("AuctionHouseMultisellProgressFrame = nil");
});

it("the sell frame keeps an item only if the house takes it, and closing the window clears the item and the browse rows", () => {
  const addon = atHouse("__wfgWorld.ah.browseAll = " + ROWS(3));
  expect(addon.eval("local loc = ItemLocation:CreateFromBagAndSlot(0, 4) return { AuctionHouseFrame.ItemSellFrame:SetItem(loc), AuctionHouseFrame.ItemSellFrame:GetItem() == nil }"), "a bound copy is refused").toEqual([false, true]);
  addon.world.postFromBag(0, 1);
  addon.eval("AuctionHouseFrame:SendBrowseQuery('', 0, 0, {})");
  addon.update(0);
  expect(addon.eval("return #AuctionHouseFrame.BrowseResultsFrame.browseResults")).toBe(3);
  addon.world.closeAuctionHouse();
  expect(addon.eval("local w = AuctionHouseFrame return { w.ItemSellFrame:GetItem() == nil, w.BrowseResultsFrame:GetNumBrowseResults(), w:IsShown() }"), "the item and the rows are gone with the window").toEqual([true, 0, false]);
  addon.world.openAuctionHouse();
  expect([modeName(addon), shown(addon)], "reopened on Buy").toEqual(["Buy", ["BrowseResultsFrame", "CategoriesList", "SearchBar"]]);
});

it("a browse answer comes in pages: the first on the query, the next as the list asks, each with its event, until every row is in", () => {
  const addon = atHouse("__wfgWorld.ah.browseAll = " + ROWS(1200));
  addon.eval("AuctionHouseFrame:SendBrowseQuery('herb', 0, 0, {})");
  expect([addon.eval("return #C_AuctionHouse.GetBrowseResults()"), events(addon), addon.eval("return __wfgWorld.ah.queries[#__wfgWorld.ah.queries].fn")], "the query is recorded and not yet answered").toEqual([0, {}, "SendBrowseQuery"]);
  addon.update(0);
  expect([addon.eval("return { #C_AuctionHouse.GetBrowseResults(), C_AuctionHouse.HasFullBrowseResults(), AuctionHouseFrame.BrowseResultsFrame:GetNumBrowseResults() }"), list(events(addon))], "500 rows and the UPDATED event; not full").toEqual([[500, false, 500], ["AUCTION_HOUSE_BROWSE_RESULTS_UPDATED"]]);
  addon.eval("AuctionHouseFrame.BrowseResultsFrame:Scrolled(100)");
  addon.update(0);
  expect(list(events(addon)), "a list scrolled to row 100 of 500 has 400 to go: no request").toEqual([]);
  addon.eval("AuctionHouseFrame.BrowseResultsFrame:Scrolled(480)");
  addon.eval("AuctionHouseFrame.BrowseResultsFrame:Scrolled(490)");
  addon.update(0);
  expect([list(events(addon)), addon.eval("return { #C_AuctionHouse.GetBrowseResults(), AuctionHouseFrame.BrowseResultsFrame:GetNumBrowseResults() }")], "near the end: one page asked for (a second request while one was out is ignored), 500 rows added").toEqual([["AUCTION_HOUSE_BROWSE_RESULTS_ADDED:500"], [1000, 1000]]);
  addon.eval("C_AuctionHouse.RequestMoreBrowseResults()");
  addon.update(0);
  expect([list(events(addon)), addon.eval("return { #C_AuctionHouse.GetBrowseResults(), C_AuctionHouse.HasFullBrowseResults(), AuctionHouseFrame.BrowseResultsFrame:GetNumBrowseResults(), AuctionHouseFrame.BrowseResultsFrame.browseResults[1200].itemKey.itemID }")], "the last 200: full, in order").toEqual([["AUCTION_HOUSE_BROWSE_RESULTS_ADDED:200"], [1200, true, 1200, 10200]]);
  addon.eval("AuctionHouseFrame.BrowseResultsFrame:Scrolled(1200) C_AuctionHouse.RequestMoreBrowseResults()");
  addon.update(0);
  expect(list(events(addon)), "nothing more to ask for").toEqual([]);
  addon.eval("AuctionHouseFrame:SendBrowseQuery('again', 0, 0, {})");
  expect([addon.eval("return AuctionHouseFrame.BrowseResultsFrame:GetNumBrowseResults()"), modeName(addon)], "a new search clears the list at once and shows the Buy page").toEqual([0, "Buy"]);
  addon.update(0);
  expect(addon.eval("return { #C_AuctionHouse.GetBrowseResults(), C_AuctionHouse.HasFullBrowseResults() }"), "and starts again at the first page").toEqual([500, false]);
});

it("the page size is the world's to set, and the rows a client was handed are a copy that later pages don't change", () => {
  const addon = atHouse("__wfgWorld.ah.browseAll = " + ROWS(70) + " __wfgWorld.ah.pageSize = 50");
  addon.eval("AuctionHouseFrame:SendBrowseQuery('', 0, 0, {})");
  addon.update(0);
  addon.eval("__first = C_AuctionHouse.GetBrowseResults() C_AuctionHouse.RequestMoreBrowseResults()");
  addon.update(0);
  expect(addon.eval("return { #__first, #C_AuctionHouse.GetBrowseResults(), C_AuctionHouse.HasFullBrowseResults() }"), "50 rows, then 20 more; the first answer is still 50").toEqual([50, 70, true]);
});

it("without a house answer set the browse queries are only recorded, as before", () => {
  const addon = atHouse("__wfgWorld.ah.browse = { { itemKey = C_AuctionHouse.MakeItemKey(1) } } __wfgWorld.ah.browseFull = false");
  addon.eval("C_AuctionHouse.SendBrowseQuery({}) C_AuctionHouse.RequestMoreBrowseResults()");
  addon.update(0);
  const calls = addon.eval("local out = {} for i, q in ipairs(__wfgWorld.ah.queries) do out[i] = q.fn end return out");
  expect([calls, addon.eval("return { #C_AuctionHouse.GetBrowseResults(), C_AuctionHouse.HasFullBrowseResults() }"), list(events(addon))], "recorded, nothing answered; full only as the test says").toEqual([["SendBrowseQuery", "RequestMoreBrowseResults"], [1, false], []]);
  addon.eval("__wfgWorld.ah.browseFull = nil");
  expect(addon.eval("return C_AuctionHouse.HasFullBrowseResults()")).toBe(true);
});

it("a picked row opens the item or the commodity listing page, which keeps what it was opened for, and Back is the Buy mode", () => {
  const addon = atHouse();
  addon.eval(`local w = AuctionHouseFrame
    w:SelectBrowseResult({ itemKey = C_AuctionHouse.MakeItemKey(9001), minPrice = 500 })`);
  expect([modeName(addon), shown(addon), addon.eval("return AuctionHouseFrame.ItemBuyFrame.itemKey.itemID")], "an item: its listing page under the search bar").toEqual(["ItemBuy", ["CategoriesList", "ItemBuyFrame", "SearchBar"], 9001]);
  addon.eval(`AuctionHouseFrame:SelectBrowseResult({ itemKey = C_AuctionHouse.MakeItemKey(9002), minPrice = 70 })`);
  expect([modeName(addon), addon.eval("local p = AuctionHouseFrame.CommoditiesBuyFrame return { p.itemID, p.price }")], "a commodity: its page, with its ID and lowest price").toEqual(["CommoditiesBuy", [9002, 70]]);
  mode(addon, "Buy");
  expect(shown(addon), "Back to the list").toEqual(["BrowseResultsFrame", "CategoriesList", "SearchBar"]);
});

it("world.frameAt names the frame a click lands on: the page shown, its HIGH-strata star above the window's own, the window outside the pages", () => {
  const addon = atHouse();
  mode(addon, "Buy");
  const rect = addon.frame("AuctionHouseFrame").rect;
  // The name of what a click at (dx from the window's left, dy down from its top) lands on.
  const at = (dx, dy) => addon.eval(`local w = __wfgWorld.frameAt(${rect.left + dx}, ${rect.top - dy})
    local names = { [AuctionHouseFrame] = "window" }
    for _, key in ipairs({ "BrowseResultsFrame", "ItemSellList", "AuctionsFrame" }) do names[AuctionHouseFrame[key]] = key end
    names[AuctionHouseFrame.BrowseResultsFrame.FavoriteButton] = "star"
    return w == nil and "nothing" or names[w] or "other"`);
  expect([at(400, 200), at(15, 40), at(-50, 200)], "the Buy page, its star above it, outside the window").toEqual(["BrowseResultsFrame", "star", "nothing"]);
  expect(at(400, 10), "the title strip: the window or its dressing, no page").toMatch(/^(window|other)$/);
  mode(addon, "Auctions");
  expect(at(400, 200), "another mode: that mode's page").toBe("AuctionsFrame");
  addon.world.postFromBag(0, 1);
  expect(at(400, 200), "an item put up: the sell page (its list made after it, so above)").toBe("ItemSellList");
  addon.eval("AuctionHouseFrame:Hide()");
  expect(at(400, 200), "a hidden window takes none").toBe("nothing");
});
