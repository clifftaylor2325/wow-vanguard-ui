// bagtown: Sorted for town, the combined bag's cards by destination in town (Modules/BagTown.lua), in the TEST-ONLY
// headless client.

import { expect, it } from "vitest";
import { BAG_FRAME, ITEMS_ENV, cardOfSlot, cardTitles, chatHas, loggedIn, setCombat } from "./helpers.mjs";

// TEST-ONLY items, one for each card: a herb on Keep stocked, a hide on the sell list, a gem on the bank list, an iron
// bar a mail preset to Thane takes, a cloth worth more at auction, a stone worth more at a merchant, an ore worth more
// at auction but Not for sale; and the gray and the quest letter, which keep their own cards. Backpack slots 1 to 9.
const TOWN_ENV = `
  local items = __wfgWorld.items
  items[9301] = { name = "TEST-ONLY Herb", quality = 1, classID = 7, sellPrice = 10 }
  items[9302] = { name = "TEST-ONLY Hide", quality = 1, classID = 7, sellPrice = 10 }
  items[9303] = { name = "TEST-ONLY Gem", quality = 2, classID = 7, sellPrice = 10 }
  items[9304] = { name = "TEST-ONLY Iron Bar", quality = 1, classID = 7, sellPrice = 10 }
  items[9305] = { name = "TEST-ONLY Cloth", quality = 1, classID = 7, sellPrice = 100 }
  items[9306] = { name = "TEST-ONLY Stone", quality = 1, classID = 7, sellPrice = 100 }
  items[9307] = { name = "TEST-ONLY Ore", quality = 1, classID = 7, sellPrice = 100 }
  __wfgWorld.bags[0] = { { itemID = 9301, count = 5 }, { itemID = 9302 }, { itemID = 9303 }, { itemID = 9304, count = 4 },
    { itemID = 9305 }, { itemID = 9306 }, { itemID = 9307 }, { itemID = 90002 }, { itemID = 90003 } }
  VanguardCharDB.stockList = { [9301] = 5 }
  VanguardCharDB.sellList = { [9302] = true }
  VanguardCharDB.bankList = { [9303] = true }
  ns.AuctionPrices.House().prices[9305] = { min = 1000 }
  ns.AuctionPrices.House().prices[9306] = { min = 10 }
  ns.AuctionPrices.House().prices[9307] = { min = 1000 }
  ns.GetModule("AuctionHelper").SetNotForSale(9307, true)
  local mail = ns.Settings("MailTools")
  mail.on, mail.presets = true, { { name = "Bars", to = "TEST-ONLY Thane", words = "bar" }, { name = "All", to = "TEST-ONLY Ann", words = "" } }
`;

// Logged in with the town items in the bag (extra: more Lua before the bag opens); resting in a city unless told not.
function inTown(extra = "", { resting = true } = {}) {
  const addon = loggedIn([ITEMS_ENV, "__wfgWorld.bagSizes = { [0] = 10, 0, 0, 0, 0 }", BAG_FRAME].join("\n"));
  addon.eval(TOWN_ENV + extra);
  addon.eval(`__wfgWorld.resting = ${resting}`);
  addon.eval("__openBag()");
  return addon;
}

// The card's slot sits on, for backpack slots 1 to 9.
const slots = (addon) => [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => cardOfSlot(addon, `b0s${n}`));

// A shown town card's button: its label, or null when it shows none.
const townButton = (addon, key) => addon.eval(`local card = ns.GetModule("Bags").cards["${key}"]
  local b = card and card.townButton return b and b:IsVisible() and b.text:GetText() or false`);

// Clicks a town card's button.
const clickTown = (addon, key) => addon.eval(`local b = ns.GetModule("Bags").cards["${key}"].townButton b:GetScript("OnClick")(b)`);

// Opens a town window by the game's frame name, with its event; the cards are laid out again a frame later.
const openWindow = (addon, name, event) => {
  addon.eval(`local f = _G["${name}"] or CreateFrame("Frame", "${name}", UIParent) f:Show()`);
  addon.fire(event);
  addon.advance(0.01);
};

it("in a city the bag's cards are where things go: your rules first, then Best use; grays and quest items keep theirs", () => {
  const addon = inTown();
  expect(slots(addon), "one card each; the ore is Not for sale, so it stays a trade good").toEqual([
    "Keep", "Sell", "Bank", "Mail to TEST-ONLY Thane", "Post", "Sell", "Trade goods", "Junk", "Quest items"]);
  expect(cardTitles(addon).slice(0, 5), "the town cards lead the left column; a preset with no words makes no card").toEqual([
    "Keep", "Sell", "Bank", "Mail to TEST-ONLY Thane", "Post"]);
  expect(townButton(addon, "town:sell"), "no window open: no buttons").toBe(false);
});

it("out of town, in a fight, or with the switch off, the cards are by kind again", () => {
  const addon = inTown("", { resting: false });
  expect(slots(addon)[0], "away from town").toBe("Trade goods");
  addon.eval("__wfgWorld.resting = true");
  addon.fire("PLAYER_UPDATE_RESTING");
  addon.advance(0.01);
  expect(slots(addon)[0], "into a city").toBe("Keep");
  setCombat(addon, true);
  addon.fire("PLAYER_REGEN_DISABLED");
  addon.advance(0.01);
  expect(slots(addon)[0], "a fight starts").toBe("Trade goods");
  setCombat(addon, false);
  addon.advance(0.01);
  expect(slots(addon)[0], "it ends").toBe("Keep");
  addon.eval('ns.Settings("Bags").town = false ns.GetModule("Bags").SectionsChanged()');
  expect(slots(addon)[0], "switched off").toBe("Trade goods");
});

it("a town window also sorts for town away from a city, and a card's button acts on that card alone", () => {
  const addon = inTown("", { resting: false });
  openWindow(addon, "MerchantFrame", "MERCHANT_SHOW");
  expect([slots(addon)[1], townButton(addon, "town:sell"), townButton(addon, "town:post")], "at a merchant: Sell gets its button").toEqual(["Sell", "Sell", false]);
  clickTown(addon, "town:sell");
  expect(addon.eval("return Vanguard_Question.title:GetText()"), "the sell list's question, for the card's two items").toMatch(/\n1 × TEST-ONLY Stone\n1 × TEST-ONLY Hide$/);
  addon.click("Vanguard_Question.confirm");
  expect(addon.eval("local out = {} for _, u in ipairs(__wfgWorld.usedItems) do out[#out + 1] = u[2] end return out"), "slots 6 and 2 only, in the bag's button order").toEqual([6, 2]);
});

it("Bank puts the Bank card's stacks into the bank one at a time, only while the bank alone is open", () => {
  const addon = inTown("__wfgWorld.bags[0][10] = { itemID = 9303 }");
  openWindow(addon, "BankFrame", "BANKFRAME_OPENED");
  expect(townButton(addon, "town:bank"), "at the bank").toBe("Bank");
  addon.eval("__wfgWorld.bankRoom = 5");
  clickTown(addon, "town:bank");
  expect(addon.eval("return #__wfgWorld.usedItems"), "one stack at once").toBe(1);
  addon.advance(0.5);
  expect([addon.eval("return #__wfgWorld.usedItems"), chatHas(addon, /Banked 2 stacks\./)], "the other, then the line").toEqual([2, true]);
  openWindow(addon, "TradeFrame", "TRADE_SHOW");
  expect(townButton(addon, "town:bank"), "a trade open too: using an item would offer it").toBe(false);
});

it("Bank puts the Bank card's stacks into the bank tab that is open, as a right-click would; a refundable stack stays and isn't counted", () => {
  const addon = inTown("__wfgWorld.bags[0][10] = { itemID = 9303 }");
  addon.eval("function BankUtil_IsAccountBankDepositRefundable(loc) local _, slot = loc:GetBagAndSlot() return slot == 10 end");
  openWindow(addon, "BankFrame", "BANKFRAME_OPENED");
  addon.eval("BankFrame.GetActiveBankType = function() return 2 end __wfgWorld.bankRoom = 5");
  clickTown(addon, "town:bank");
  addon.advance(0.5);
  expect(addon.eval("return __wfgWorld.usedBankTypes"), "the Warband tab is open: the one stack sent there").toEqual([2]);
  expect([chatHas(addon, /Banked 1 stack\./), addon.eval("return __wfgWorld.bags[0][10] ~= nil")], "the refundable one stays in the bag, not counted").toEqual([true, true]);
});

it("Attach sends the Mail card through its preset from that card's slots; Post runs the Post card alone", () => {
  const addon = inTown(`__wfgWorld.items[9308] = { name = "TEST-ONLY Copper Bar", quality = 1, classID = 7, sellPrice = 10 }
    __wfgWorld.bags[0][10] = { itemID = 9308, count = 2 } VanguardCharDB.stockList[9308] = 2`);
  expect(cardOfSlot(addon, "b0s10"), "a bar you keep stocked stays in Keep, though the preset's words take it").toBe("Keep");
  addon.eval(`SendMailFrame = CreateFrame("Frame", "SendMailFrame", UIParent) SendMailNameEditBox = CreateFrame("EditBox", nil, UIParent)
    HasSendMailItem = function() return false end`);
  openWindow(addon, "MailFrame", "MAIL_SHOW");
  expect(townButton(addon, "town:mail:1"), "with the mailbox open").toBe("Attach");
  clickTown(addon, "town:mail:1");
  expect(addon.eval("local out = {} for _, u in ipairs(__wfgWorld.usedItems) do out[#out + 1] = u[2] end return out"), "the card's bar, not the kept one").toEqual([4]);
  addon.eval(`local AH = ns.GetModule('AuctionHelper') __run, __busy = nil, true AH.unticked = { [9306] = true }
    AH.CanStartRun = function() return not __busy end AH.StartRun = function() __run = AH.TickedQueue() end`);
  openWindow(addon, "AuctionHouseFrame", "AUCTION_HOUSE_SHOW");
  expect(townButton(addon, "town:post"), "the house is open, whatever it is doing").toBe("Post");
  clickTown(addon, "town:post");
  expect([addon.eval("return __run or false"), chatHas(addon, /The auction house is busy/)], "a busy house says so").toEqual([false, true]);
  addon.eval("__busy = false");
  clickTown(addon, "town:post");
  expect(addon.eval("local out = {} for _, e in ipairs(__run) do out[#out + 1] = e.id end return out"), "the cloth alone is ticked").toEqual([9305]);
  expect(addon.eval("local u = ns.GetModule('AuctionHelper').unticked return { u[9305] or false, u[9306] or false }"), "the player's own ticks come back").toEqual([false, true]);
});

it("Best use's kind of an item: keep, wear, the value choice, or none", () => {
  const addon = inTown();
  // Best use's kind for an item id, or false.
  const kind = (id, more = "") => addon.eval(`return ns.GetModule("BestUse").Kind((select(2, C_Item.GetItemInfo(${id})))${more}) or false`);
  expect([kind(9305), kind(9306), kind(9301)], "auction, merchant, and keep (Keep stocked wants it)").toEqual(["auction", "merchant", false]);
  addon.eval("VanguardCharDB.stockList[9302] = 9");
  expect(kind(9302), "the stock list wants more").toBe("keep");
  addon.eval("ns.GetModule('Upgrades').IsUpgrade = function() return true end");
  expect(kind(9306), "an upgrade").toBe("wear");
  expect(addon.eval("return ns.GetModule('BestUse').Kind(nil) or false"), "no link").toBe(false);
});
