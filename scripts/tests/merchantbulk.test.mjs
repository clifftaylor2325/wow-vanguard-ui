// merchantbulk: the sell list, sell-all and the Stack/Max buttons at a merchant (Modules/MerchantBulk.lua), in the TEST-ONLY headless client.

import { expect, it } from "vitest";
import { FOREVER_CLIENT, RETAIL_CLIENT } from "../lib/lua-harness.mjs";
import { chatHas, isTok, loggedIn, setCombat } from "./helpers.mjs";

// TEST-ONLY bags: slot 1 holds 5 of item 159 (listed), 2 holds item 4540 (not listed), 3 a set item (listed),
// 4 a locked listed stack, 5 a hidden item, 6 another stack of item 159, and 7 seven more listed items.
// An equipment set keeps item 6948 (shown by name only). Selling is recorded and "sticky" once.
const BULK_ENV = `
  C_MerchantFrame = nil
  __gold, __used, __sticky = 100000, {}, 0
  __wfgWorld.items[159] = { name = "TEST-ONLY Water", sellPrice = 10 }
  __wfgWorld.items[4540] = { name = "TEST-ONLY Bread", sellPrice = 5 }
  __wfgWorld.items[6948] = { name = "TEST-ONLY Stone", sellPrice = 1, stack = 20 }
  GetMoney = function() return __gold end
  C_EquipmentSet = { GetEquipmentSetIDs = function() return { 1 } end, GetItemIDs = function() return { [16] = 6948 } end }
  __bag = { { itemID = 159, stackCount = 5 }, { itemID = 4540 }, { itemID = 6948 }, { itemID = 159, isLocked = true },
    { itemID = { __secret = true } }, { itemID = 159, stackCount = 2 } }
  for n = 1, 7 do __bag[#__bag + 1] = { itemID = 1000 + n } __wfgWorld.items[1000 + n] = { name = "TEST-ONLY Extra " .. n, sellPrice = 1 } end
  C_Container = { GetContainerNumSlots = function(bag) return bag == 0 and #__bag or 0 end,
    GetContainerItemInfo = function(bag, slot) return __bag[slot] or nil end,
    GetContainerNumFreeSlots = function(bag) return bag == 1 and 3 or 0 end,
    UseContainerItem = function(bag, slot)
      __used[#__used + 1] = slot
      -- A sold slot holds false, not nil, so the bag keeps its size (# on a table with a gap may give either end of it).
      if __sticky > 0 then __sticky = __sticky - 1 else __bag[slot] = false end
    end }
  C_Timer = { After = function(_, fn) fn() end }
`;

// Settings of the Merchant module (s) and this character's sell list (j), set from the test.
const set = (addon, lua) => addon.eval(`local s, j = ns.GetModule("Merchant").settings, ns.GetModule("Merchant").SellList() ${lua}`);
const ask = (addon) => addon.eval("local f = Vanguard_Question return f and { f:IsShown(), f.title:GetText() } or { false }");
const used = (addon) => addon.eval("return __used");

it("the sell list: /vg junk adds, lists, removes and clears; the merchant asks first and sells with retries", () => {
  const addon = loggedIn(BULK_ENV);
  addon.slash("junk");
  expect(chatHas(addon, /Your sell list is empty/), "empty list says so").toBe(true);
  addon.slash("junk |Hitem:159::|h[TEST-ONLY Water]|h");
  expect(chatHas(addon, /TEST-ONLY Water is on your sell list\. Switch it on under Town and gear, Merchants/), "added, with a hint while the switch is off").toBe(true);
  addon.slash("junk 6948");
  addon.slash("junk");
  expect(chatHas(addon, /Sell list: TEST-ONLY Water/), "the list names its items").toBe(true);
  addon.slash("junk nonsense");
  expect(chatHas(addon, /Usage: \/vg junk/), "a non-item gets the usage line").toBe(true);
  addon.fire("MERCHANT_SHOW");
  expect(ask(addon)[0], "the switch is off: no question at a merchant").toBe(false);
  set(addon, "s.listSell = true");
  addon.slash("junk 1001");
  expect(chatHas(addon, /TEST-ONLY Extra 1 is on your sell list\.$/), "no hint once switched on").toBe(true);
  addon.fire("MERCHANT_SHOW");
  const [shown, title] = ask(addon);
  expect([shown, title], "one question: 7 water in two stacks and one extra, the set item left out").toEqual([true, "Sell for 0s 71c?\n7 × TEST-ONLY Water\n1 × TEST-ONLY Extra 1"]);
  addon.click("Vanguard_Question.confirm");
  expect(used(addon), "answering Sell sells each listed stack once; locked, hidden and set items stay").toEqual([1, 6, 7]);
  expect(chatHas(addon, /Selling 3 stack\(s\) for 0s 71c\. The merchant's Buyback tab gets them back/), "and says where the undo is").toBe(true);
  addon.slash("junk remove 159");
  addon.slash("junk clear");
  expect(chatHas(addon, /Your sell list is empty\.$/), "cleared").toBe(true);
});

it("a sale of more than 12 stacks warns that the Buyback tab keeps only the last 12; 12 or fewer say nothing", () => {
  const addon = loggedIn(BULK_ENV);
  set(addon, "s.listSell = true for n = 1, 7 do j[1000 + n] = true end j[159] = true");
  addon.eval("for n = 1, 6 do __bag[#__bag + 1] = { itemID = 4540 } end local j = ns.GetModule('Merchant').SellList() j[4540] = true");
  addon.fire("MERCHANT_SHOW");
  expect(ask(addon)[1], "13 or more stacks: the question names the limit").toMatch(/\nOnly the last 12 stacks can be bought back\.$/);
  addon.click("Vanguard_Question.confirm");
  expect(chatHas(addon, /Buyback tab gets the last 12 back/), "and so does the chat line").toBe(true);
});

it("a sale of 12 or fewer stacks keeps the plain Buyback promise", () => {
  const addon = loggedIn(BULK_ENV);
  set(addon, "s.listSell = true j[159] = true");
  addon.fire("MERCHANT_SHOW");
  expect(ask(addon)[1], "no limit line").not.toMatch(/Only the last/);
  addon.click("Vanguard_Question.confirm");
  expect(chatHas(addon, /Buyback tab gets them back/), "the plain line").toBe(true);
});

it("the question says 'and N more' past five items; a sale retries what is left and stops without a merchant or in a fight", () => {
  const addon = loggedIn(BULK_ENV);
  set(addon, "s.listSell = true for n = 1, 7 do j[1000 + n] = true end");
  addon.eval("__sticky = 3");
  addon.fire("MERCHANT_SHOW");
  expect(ask(addon)[1], "five names, then a count of the rest").toMatch(/\nand 2 more$/);
  addon.click("Vanguard_Question.confirm");
  expect(used(addon).length, "all seven tried, the three that stuck tried again").toBe(10);
  addon.fire("MERCHANT_CLOSED");
  addon.eval("__used = {}");
  addon.eval("ns.GetModule('Merchant').SellRows(function() return { { bag = 0, slot = 1 } } end, 3)");
  expect(used(addon), "no merchant open: nothing is used (that would use the item)").toEqual({});
  addon.fire("MERCHANT_SHOW");
  setCombat(addon, true);
  addon.eval("ns.GetModule('Merchant').OfferList()");
  addon.eval("ns.GetModule('Merchant').SellRows(function() return { { bag = 0, slot = 1 } } end, 3)");
  expect(used(addon), "in combat: nothing is used").toEqual({});
});

it("the sell offer is a danger question (Enter never answers it) and sells only the rows it showed, still holding what was shown", () => {
  const addon = loggedIn(BULK_ENV);
  set(addon, "s.listSell = true j[159] = true j[1001] = true");
  addon.fire("MERCHANT_SHOW");
  expect(addon.eval("return { Vanguard_Question.confirm == Vanguard_Question.sure, Vanguard_Question.confirm.kind }"), "a danger button: Enter never presses it").toEqual([true, "danger"]);
  addon.eval("__bag[8] = { itemID = 159, stackCount = 3 } __bag[6].stackCount = 9 __bag[7] = { itemID = 4540 }");
  addon.click("Vanguard_Question.confirm");
  expect(used(addon), "the new stack, the stack that grew and the slot that holds something else are not sold; the shown stack is").toEqual([1]);
});

// An account file from before the sell list moved to each character: the profile's list, and this character's own.
const OLD_LIST = "VanguardDB.profiles = { Default = { Merchant = { listSell = true, junkList = { [159] = true, [1001] = 'x' } } } } VanguardCharDB.sellList = { [4540] = true }";

it("an old profile's sell list moves to the first character that logs in, beside its own, and the profile drops it", () => {
  const addon = loggedIn(BULK_ENV, { savedVariables: OLD_LIST });
  expect(addon.eval("local j = VanguardCharDB.sellList return { j[159], j[4540], j[1001] or false }"), "the profile's items join the character's own; a hand-edited entry is left out").toEqual([true, true, false]);
  expect(addon.eval("return VanguardDB.profiles.Default.Merchant.junkList == nil"), "the profile keeps no list").toBe(true);
  expect(addon.eval("return ns.WithoutClientState({ Merchant = { junkList = { [159] = true }, listSell = true } }).Merchant.junkList == nil"), "a profile string never carries one").toBe(true);
});

it("the sell list is each character's own: another character on the same profile is not offered what one listed", () => {
  const lister = loggedIn(BULK_ENV, { savedVariables: "VanguardDB.profiles = { Default = { Merchant = { listSell = true } } } VanguardCharDB.sellList = { [159] = true }" });
  lister.fire("MERCHANT_SHOW");
  expect(ask(lister)[0], "the character that listed the item is asked").toBe(true);
  const alt = loggedIn(BULK_ENV, { savedVariables: "VanguardDB.profiles = { Default = { Merchant = { listSell = true } } }" });
  alt.fire("MERCHANT_SHOW");
  expect(ask(alt)[0], "its alt on the same profile is not").toBe(false);
});

it("a hand-edited sell list that isn't a table starts empty, without an error", () => {
  const addon = loggedIn(BULK_ENV, { savedVariables: "VanguardDB.profiles = { Default = { Merchant = { junkList = 'oops' } } } VanguardCharDB.sellList = 7" });
  addon.slash("junk");
  expect([chatHas(addon, /Your sell list is empty/), addon.eval("return VanguardDB.profiles.Default.Merchant.junkList == nil")], "empty, and the profile's damaged list gone").toEqual([true, true]);
});

it("/vg sell sells every stack of one item after a question, only at a merchant", () => {
  const addon = loggedIn(BULK_ENV);
  addon.slash("sell");
  expect(chatHas(addon, /Usage: \/vg sell/), "needs an item").toBe(true);
  addon.slash("sell 159");
  expect(chatHas(addon, /Open a merchant first/), "needs a merchant").toBe(true);
  addon.fire("MERCHANT_SHOW");
  addon.slash("sell 999");
  expect(chatHas(addon, /You have no item 999 to sell/), "an item you don't hold").toBe(true);
  addon.slash("sell 159");
  expect(ask(addon)[1], "7 water in two stacks (the locked one stays)").toMatch(/^Sell for 0s 70c\?\n7 × TEST-ONLY Water$/);
  addon.click("Vanguard_Question.no");
  expect(used(addon), "No sells nothing").toEqual({});
  addon.slash("sell 159");
  addon.fire("MERCHANT_CLOSED");
  addon.click("Vanguard_Question.confirm");
  expect([used(addon), chatHas(addon, /Nothing sold: the merchant is closed/)], "answered after the merchant closed: nothing is used").toEqual([{}, true]);
  addon.fire("MERCHANT_SHOW");
  addon.slash("sell 159");
  addon.click("Vanguard_Question.confirm");
  expect(used(addon), "Sell uses each stack").toEqual([1, 6]);
});

it("H19-1-3 /vg sell never offers a purchase the merchant would still refund, as the game's bag click asks about it first", () => {
  // The game's test before CONFIRM_REFUND_TOKEN_ITEM: a refund time and a cost (ContainerFrame_GetExtendedPriceString,
  // /home/user/blizz/forever/Interface/AddOns/Blizzard_UIPanels_Game/Mainline/ContainerFrame.lua:1425-1433).
  const addon = loggedIn(BULK_ENV + `C_Container.GetContainerItemPurchaseInfo = function(bag, slot)
    if slot == 1 then return { money = 0, itemCount = 0, refundSeconds = 7000, currencyCount = 50 } end
    if slot == 6 then return { money = 0, itemCount = 0, refundSeconds = 7000, currencyCount = 0 } end
  end`);
  addon.fire("MERCHANT_SHOW");
  addon.slash("sell 159");
  expect(ask(addon)[1], "only the stack of 2 with no cost to refund").toMatch(/^Sell for 0s 20c\?\n2 × TEST-ONLY Water$/);
  addon.click("Vanguard_Question.confirm");
  expect(used(addon), "the refundable stack stays").toEqual([6]);
  addon.eval("C_Container.GetContainerItemPurchaseInfo = function(bag, slot) if slot == 1 then return { money = { __secret = true }, itemCount = 0, refundSeconds = { __secret = true }, currencyCount = 0 } end end");
  addon.slash("sell 159");
  expect(ask(addon)[0], "a hidden refund counts as refundable: nothing is left to offer").toBe(false);
  addon.eval("C_Container.GetContainerItemPurchaseInfo = function(bag, slot) if slot == 1 then return { __secret = true } end end");
  addon.slash("sell 159");
  expect(ask(addon)[0], "a wholly hidden answer counts as refundable too").toBe(false);
});

it("H19-1-3 a sale answered while the merchant shows its Buyback tab sells nothing, as the game's bag click does", () => {
  const addon = loggedIn(BULK_ENV + "MerchantFrame = { selectedTab = 1, IsShown = function() return true end }");
  addon.fire("MERCHANT_SHOW");
  addon.slash("sell 159");
  addon.eval("MerchantFrame.selectedTab = 2");
  addon.click("Vanguard_Question.confirm");
  expect(used(addon), "nothing used on the Buyback tab").toEqual({});
  expect([chatHas(addon, /Selling 2 stack/), chatHas(addon, /Nothing sold: the merchant shows its Buyback tab\./)], "H45-10-51: no sale is claimed, the Buyback line says why").toEqual([false, true]);
  addon.eval("MerchantFrame.selectedTab = 1");
  addon.slash("sell 159");
  addon.click("Vanguard_Question.confirm");
  expect(used(addon), "the merchant tab sells").toEqual([1, 6]);
});

it("H45-10-51 answering Sell after the merchant closed keeps the closed line, and claims no sale", () => {
  const addon = loggedIn(BULK_ENV);
  addon.fire("MERCHANT_SHOW");
  addon.slash("sell 159");
  addon.fire("MERCHANT_CLOSED");
  addon.click("Vanguard_Question.confirm");
  expect([chatHas(addon, /Selling 2 stack/), chatHas(addon, /Nothing sold: the merchant is closed\./)]).toEqual([false, true]);
});

it("H45-32-R1 Sell answered after a listed stack left the bags counts and prices only what sold", () => {
  const addon = loggedIn(BULK_ENV);
  addon.fire("MERCHANT_SHOW");
  addon.slash("sell 159");
  addon.eval("__bag[6] = false");
  addon.click("Vanguard_Question.confirm");
  expect(used(addon), "only the stack still there is used").toEqual([1]);
  expect([chatHas(addon, /Selling 1 stack\(s\) for 0s 50c/), chatHas(addon, /Selling 2 stack/)]).toEqual([true, false]);
});

it("H45-32-R1 Sell answered after every listed stack left the bags sells nothing and claims no sale", () => {
  const addon = loggedIn(BULK_ENV);
  addon.fire("MERCHANT_SHOW");
  addon.slash("sell 159");
  addon.eval("__bag[1] = false __bag[6] = false");
  addon.click("Vanguard_Question.confirm");
  expect(used(addon), "nothing used").toEqual({});
  expect([chatHas(addon, /Selling \d/), chatHas(addon, /Nothing sold: those items are no longer in your bags\./)]).toEqual([false, true]);
});

it("/vg sell with a random-suffix link sells only that variant; an item ID sells every one", () => {
  const addon = loggedIn(BULK_ENV + `
    __wfgWorld.items[15001] = { name = "TEST-ONLY Heavy Cloak", sellPrice = 50 }
    __bag[14] = { itemID = 15001, hyperlink = "|cff1eff00|Hitem:15001::::::-17:::::::|h[TEST-ONLY Heavy Cloak of the Bear]|h|r" }
    __bag[15] = { itemID = 15001, hyperlink = "|cff1eff00|Hitem:15001::::::-15:::::::|h[TEST-ONLY Heavy Cloak of the Owl]|h|r" }`);
  addon.fire("MERCHANT_SHOW");
  addon.slash("sell |cff1eff00|Hitem:15001::::::-17:::::::|h[TEST-ONLY Heavy Cloak of the Bear]|h|r");
  addon.click("Vanguard_Question.confirm");
  expect(used(addon), "the Bear cloak only").toEqual([14]);
  addon.slash("sell 15001");
  addon.click("Vanguard_Question.confirm");
  expect(used(addon), "an item ID: the rest of them").toEqual([14, 15]);
});

// TEST-ONLY cloaks of one item, a Bear one (suffix -17) in slot 14 and an Owl one (-15) in slot 15.
const CLOAKS = `
    __wfgWorld.items[15001] = { name = "TEST-ONLY Heavy Cloak", sellPrice = 50 }
    __bear = { itemID = 15001, hyperlink = "|cff1eff00|Hitem:15001::::::-17:::::::|h[TEST-ONLY Heavy Cloak of the Bear]|h|r" }
    __owl = { itemID = 15001, hyperlink = "|cff1eff00|Hitem:15001::::::-15:::::::|h[TEST-ONLY Heavy Cloak of the Owl]|h|r" }
    __bag[14], __bag[15] = __bear, __owl`;
const BEAR = "sell |cff1eff00|Hitem:15001::::::-17:::::::|h[TEST-ONLY Heavy Cloak of the Bear]|h|r";

it("H63-8-62 /vg sell of one variant never sells the other variant that took its slot on Yes", () => {
  const addon = loggedIn(BULK_ENV + CLOAKS);
  addon.fire("MERCHANT_SHOW");
  addon.slash(BEAR);
  addon.eval("__bag[14], __bag[15] = __owl, __bear");
  addon.click("Vanguard_Question.confirm");
  expect([used(addon), chatHas(addon, /Nothing sold: those items are no longer in your bags/)], "the Owl cloak in slot 14 is not sold").toEqual([{}, true]);
});

it("H63-8-62 a slot whose link cannot be read counts as changed and is not sold", () => {
  const addon = loggedIn(BULK_ENV + CLOAKS);
  addon.fire("MERCHANT_SHOW");
  addon.slash(BEAR);
  addon.eval("__bag[14] = { itemID = 15001, hyperlink = __wfgWorld.secret('x') }");
  addon.click("Vanguard_Question.confirm");
  expect([used(addon), chatHas(addon, /Nothing sold: those items are no longer in your bags/)]).toEqual([{}, true]);
});

it("the helpers are off when the Merchant module is", () => {
  const addon = loggedIn(BULK_ENV, { savedVariables: "VanguardDB.profiles = { Default = { modules = { Merchant = false } } }" });
  addon.slash("junk");
  addon.slash("sell 159");
  expect(Array.from(addon.chat()).filter((l) => /Merchant helpers are off/.test(l)).length, "both commands say so").toBe(2);
});

// TEST-ONLY merchant: item 1 is 20 water at 2 copper each, sold 5 to a pack at 10 (stock 100 packs), item 2
// costs honor, item 3 is limited (2 left). The quantity window belongs to the first merchant item's button.
const BUY_ENV = `
  __wfgWorld.items[159] = { name = "TEST-ONLY Water", stack = 20, sellPrice = 1 }
  __wfgWorld.merchant = { items = {
    { itemID = 159, name = "TEST-ONLY Water", price = 10, stack = 5, maxStack = 20 },
    { itemID = 160, name = "TEST-ONLY Medal", price = 10, stack = 1 },
    { itemID = 159, name = "TEST-ONLY Limited", price = 10, stack = 1, left = 2 },
    { itemID = 159, name = "TEST-ONLY Hidden", price = { __secret = true }, stack = 1 } } }
  GetMerchantItemCostInfo = function(i) return i == 2 and 1 or 0 end
  __bought = {}
  BuyMerchantItem = function(i, n) __bought[#__bought + 1] = { i, n } end
  __gold = 10000
  GetMoney = function() return __gold end
  C_Container = { GetContainerNumFreeSlots = function(bag) return bag == 0 and 2 or 0 end }
  C_Timer = { After = function(_, fn) fn() end }
  StackSplitFrame = CreateFrame("Frame", "StackSplitFrame", UIParent)
  StackSplitFrame:SetSize(100, 60) StackSplitFrame:SetPoint("CENTER") StackSplitFrame:Hide()
  __owner = function(name, id) StackSplitFrame.owner = { GetName = function() return name end, GetID = function() return id end } end
  __owner("MerchantItem1ItemButton", 1)
  StackSplitFrame.OpenStackSplitFrame = function(self, _, parent) self.owner = parent self:Show() end
  __button = function(name, id) return { GetName = function() return name end, GetID = function() return id end } end
`;

// What the quantity window's extras show: the Stack and Max buttons, the cost line and its text (false before they exist).
const split = (addon) => addon.eval(`local MC = ns.GetModule("Merchant") local e = MC.OnSplitShow and ns.FrameState("vgSplitBulk")[StackSplitFrame]
  return e and { e.stack:IsShown(), e.max:IsShown(), e.line:IsShown(), e.line:GetText() } or false`);
// The merchant items bought so far, as { index, count }.
const bought = (addon) => addon.eval("return __bought");

it("the quantity window of a merchant's item gets Stack, Max and a cost line; any other item gets nothing", () => {
  const addon = loggedIn(BUY_ENV);
  addon.fire("MERCHANT_SHOW");
  addon.eval("StackSplitFrame:Show()");
  expect(split(addon), "40 would fit (2 free slots of 20, 8 packs of 5) and cost 80 copper: gold allows 1000 packs").toEqual([true, true, true, "Max 40 for 0s 80c"]);
  addon.eval("__owner('MerchantItem2ItemButton', 2) StackSplitFrame:Hide() StackSplitFrame:Show()");
  expect(split(addon)[0], "an item that costs honor: no buttons").toBe(false);
  addon.eval("__owner('ContainerFrame1Item1', 1) StackSplitFrame:Hide() StackSplitFrame:Show()");
  expect(split(addon)[0], "an item in your bags: no buttons").toBe(false);
  addon.eval("StackSplitFrame.owner = nil StackSplitFrame:Hide() StackSplitFrame:Show()");
  expect(split(addon)[0], "no owner: no buttons").toBe(false);
  addon.eval("__owner('MerchantItem3ItemButton', 3) __gold = 5 StackSplitFrame:Hide() StackSplitFrame:Show()");
  expect(split(addon)[3], "can't pay for one").toBe("Can't afford one");
  addon.eval("__owner('MerchantItem4ItemButton', 4) StackSplitFrame:Hide() StackSplitFrame:Show()");
  expect(split(addon)[0], "a price the client hides is not read: no buttons").toBe(false);
  set(addon, "s.bulkBuy = false");
  addon.eval("__owner('MerchantItem1ItemButton', 1) StackSplitFrame:Hide() StackSplitFrame:Show()");
  expect(split(addon)[0], "switched off: hidden").toBe(false);
});

it("the merchant helpers switched off live take the drawer off the open quantity window; on again it comes back", () => {
  const addon = loggedIn(BUY_ENV);
  addon.fire("MERCHANT_SHOW");
  addon.eval("StackSplitFrame:Show()");
  expect(split(addon)[0], "Stack shows on the merchant's item").toBe(true);
  addon.eval('ns.SetModuleEnabled("Merchant", false)');
  expect([split(addon), addon.eval("return ns.FrameState('vgSplitBulk')[StackSplitFrame].drawer:IsShown()")], "off: the drawer and its buttons and line hidden").toEqual([[false, false, false, "Max 40 for 0s 80c"], false]);
  // MERCHANT_SHOW opens the merchant interaction (forever/Interface/AddOns/Blizzard_APIDocumentationGenerated/
  // MerchantFrameDocumentation.lua:112; the window opens through MerchantFrame_MerchantShow, Blizzard_UIPanels_Game/
  // Mainline/MerchantFrame.lua:89). That no second one comes while the window stays up is game-only.
  addon.eval('MerchantFrame = { selectedTab = 1, IsShown = function() return true end }');
  addon.eval('ns.SetModuleEnabled("Merchant", true)');
  addon.eval("StackSplitFrame:Hide() StackSplitFrame:Show()");
  expect(split(addon)[0], "H46-32-1 on again at the still-open merchant, no second MERCHANT_SHOW: the next opening has it").toBe(true);
});

it("H46-32-1 the merchant helpers switched on away from a merchant are not open, and /vg sell says to open one", () => {
  const addon = loggedIn(BUY_ENV);
  addon.eval('ns.SetModuleEnabled("Merchant", false)');
  addon.eval('MerchantFrame = { selectedTab = 1, IsShown = function() return false end }');
  addon.eval('ns.SetModuleEnabled("Merchant", true)');
  expect(addon.eval("return ns.GetModule('Merchant').open"), "a hidden window is no merchant").toBe(false);
  addon.slash("sell 159");
  expect(chatHas(addon, /Open a merchant first/)).toBe(true);
  addon.eval("MerchantFrame = nil");
  addon.eval('ns.SetModuleEnabled("Merchant", false)');
  addon.eval('ns.SetModuleEnabled("Merchant", true)');
  expect(addon.eval("return ns.GetModule('Merchant').open"), "no MerchantFrame global at all: closed").toBe(false);
});

it("opening the quantity window for another item while it is open refreshes the drawer, and a stale press buys nothing", () => {
  const addon = loggedIn(BUY_ENV);
  addon.fire("MERCHANT_SHOW");
  addon.eval("StackSplitFrame:OpenStackSplitFrame(40, __button('MerchantItem3ItemButton', 3))");
  expect(addon.eval("return ns.FrameState('vgSplitBulk')[StackSplitFrame].index"), "the second item, with no Hide between").toBe(3);
  addon.eval("StackSplitFrame:OpenStackSplitFrame(40, __button('ContainerFrame1Item1', 1))");
  expect(split(addon)[0], "re-opened on a bag item: the drawer goes").toBe(false);
  addon.eval("StackSplitFrame:OpenStackSplitFrame(40, __button('MerchantItem1ItemButton', 1))");
  addon.eval("StackSplitFrame.owner = __button('MerchantItem3ItemButton', 3) __bought = {}");
  press(addon, "max");
  expect(Object.keys(bought(addon)).length, "the window moved to another item without a refresh: nothing bought").toBe(0);
});

// Z5-1: bag 4 is an empty specialty bag of family `bagFamily` with 3 free slots; the general bags are full. The merchant's
// item 1 (water, 20 to a stack, 5 to a pack) has item family `family` (nil: the client has not cached it).
const maxPacks = (addon, family, bagFamily) => addon.eval(`__family, __bagFamily = ${family}, ${bagFamily}
  return ns.GetModule("Merchant").MaxPacks(1)`);
const SPECIALTY_ENV = BUY_ENV + `
  C_Container = { GetContainerNumFreeSlots = function(bag) if bag == 4 then return 3, __bagFamily end return 0, 0 end }
  C_Item.GetItemFamily = function() return __family end
`;
it("Max and Stack count a quiver's or soul bag's free slots only for an item that fits it", () => {
  const addon = loggedIn(SPECIALTY_ENV);
  addon.fire("MERCHANT_SHOW");
  expect(maxPacks(addon, 0, 1), "water does not go in a quiver: no room").toBe(0);
  expect(maxPacks(addon, 1, 1), "arrows do: 3 slots of 20 in packs of 5").toBe(12);
  expect(maxPacks(addon, 1, 4), "arrows do not go in a soul bag").toBe(0);
  expect(maxPacks(addon, 3, 2), "an item of two families (bits 1 and 2) goes in an ammo pouch (2)").toBe(12);
  expect(maxPacks(addon, "nil", 1), "an item the client has not cached: general bags only").toBe(0);
  expect(maxPacks(addon, 0, 0), "a general bag takes anything").toBe(12);
  addon.eval("ns.GetModule('Merchant').CONTAINER_CLASS = select(6, C_Item.GetItemInfoInstant(GetMerchantItemLink(1)))");
  expect(maxPacks(addon, 1, 1), "a bag for sale (the item's class stands in for a bag's) never goes in a quiver").toBe(0);
  addon.eval("ns.GetModule('Merchant').CONTAINER_CLASS = 1");
  addon.eval("StackSplitFrame:Show()");
  addon.eval("__family, __bagFamily = 0, 1");
  addon.eval("StackSplitFrame:Hide() StackSplitFrame:Show()");
  expect(split(addon)[3], "the cost line follows: no room for water in a quiver").toBe("No room in your bags");
});

// Presses one of the quantity window's buttons.
const press = (addon, which) => addon.eval(`local b = ns.FrameState("vgSplitBulk")[StackSplitFrame].${which} b:GetScript("OnClick")(b)`);

it("with every bag full and gold to spare the line says no room, and Stack and Max say so in chat and buy nothing", () => {
  const addon = loggedIn(BUY_ENV);
  addon.fire("MERCHANT_SHOW");
  addon.eval("C_Container.GetContainerNumFreeSlots = function() return 0 end StackSplitFrame:Show()");
  expect(split(addon)[3], "gold is plenty, so the line names the room").toBe("No room in your bags");
  press(addon, "max");
  press(addon, "stack");
  const said = addon.chat().filter((l) => /No room in your bags/.test(l)).length;
  expect([Object.keys(bought(addon)).length, said], "nothing bought; one chat line for each press").toEqual([0, 2]);
});

it("an item with none left says sold out, and no gold says can't afford one", () => {
  const addon = loggedIn(BUY_ENV);
  addon.fire("MERCHANT_SHOW");
  addon.eval("__wfgWorld.merchant.items[3].left = 0 __owner('MerchantItem3ItemButton', 3) StackSplitFrame:Show()");
  expect(split(addon)[3], "stock at 0").toBe("Sold out");
  addon.eval("__gold = 5 __owner('MerchantItem1ItemButton', 1) StackSplitFrame:Hide() StackSplitFrame:Show()");
  expect(split(addon)[3], "5 copper for a 10 copper pack").toBe("Can't afford one");
});

it("Stack buys one merchant stack; Max asks first when it is more, then buys in chunks and says what it bought", () => {
  const addon = loggedIn(BUY_ENV);
  addon.fire("MERCHANT_SHOW");
  addon.eval("StackSplitFrame:Show()");
  press(addon, "stack");
  expect([bought(addon), addon.eval("return StackSplitFrame:IsShown()")], "one stack of 20 (4 packs), and the window closes").toEqual([[[1, 20]], false]);
  expect(chatHas(addon, /Bought 20 × TEST-ONLY Water for 0s 40c\./), "and says what it cost").toBe(true);
  addon.eval("__bought = {} StackSplitFrame:Show()");
  press(addon, "max");
  expect(ask(addon)[1], "more than a stack: asks first").toBe("Buy 40 × TEST-ONLY Water for 0s 80c?");
  expect(bought(addon), "nothing bought before the answer").toEqual({});
  addon.click("Vanguard_Question.confirm");
  expect(bought(addon), "two chunks of one stack").toEqual([[1, 20], [1, 20]]);
  expect(chatHas(addon, /Bought 40 × TEST-ONLY Water for 0s 80c\./), "and says so").toBe(true);
});

// H82-S1-1: the game's quantity window runs each held key's binding up half in its OnHide (forever and live
// Blizzard_FrameXML/Mainline/StackSplitFrame.lua StackSplitMixin:OnHide, its `down` list filled by OnKeyDown); hidden
// from Vanguard's click, that protected binding would run from addon code. So with a key held the window stays open.
it("Stack and Max buy nothing while a key is held down in the quantity window, and say to let go first", () => {
  const addon = loggedIn(BUY_ENV);
  addon.fire("MERCHANT_SHOW");
  addon.eval("StackSplitFrame.down = { W = true } StackSplitFrame:Show()");
  press(addon, "stack");
  press(addon, "max");
  expect([bought(addon), addon.eval("return StackSplitFrame:IsShown()"), addon.chat().filter((l) => /Let go of the key you're holding, then press it again\./.test(l)).length],
    "nothing bought, the window left as it is (its Okay can't buy a second time), one line for each press").toEqual([{}, true, 2]);
  addon.eval("StackSplitFrame.down = {}");
  press(addon, "stack");
  expect([bought(addon), addon.eval("return StackSplitFrame:IsShown()")], "the key let go: bought, and the window closes").toEqual([[[1, 20]], false]);
});

// TEST-ONLY: a fifth merchant item, one pack at 150g, marked non-refundable (refundable) or not, and gold for 60 of them.
const HEIRLOOM = (refundable) => `__gold = 90000000 table.insert(__wfgWorld.merchant.items, { itemID = 159, name = "TEST-ONLY Water", price = 1500000, stack = 1, maxStack = 20, refundable = ${refundable} })`;
it("Stack asks first for a pack of 150g or more the merchant marks non-refundable, as the game's window does", () => {
  const addon = loggedIn(BUY_ENV + HEIRLOOM(false));
  addon.fire("MERCHANT_SHOW");
  addon.eval("__owner('MerchantItem5ItemButton', 5) StackSplitFrame:Show()");
  press(addon, "stack");
  expect([ask(addon), bought(addon)], "non-refundable at 150g: the Buy question, nothing bought before the answer").toEqual([[true, "Buy 20 × TEST-ONLY Water for 3000g 0s 0c?"], {}]);
  addon.click("Vanguard_Question.confirm");
  expect(bought(addon), "Yes buys the stack").toEqual([[5, 20]]);
});
it("Stack buys at once a refundable pack of 150g, and a non-refundable one under 150g", () => {
  const refundable = loggedIn(BUY_ENV + HEIRLOOM(true));
  refundable.fire("MERCHANT_SHOW");
  refundable.eval("__owner('MerchantItem5ItemButton', 5) StackSplitFrame:Show()");
  press(refundable, "stack");
  expect([ask(refundable)[0], bought(refundable)], "refundable: no question").toEqual([false, [[5, 20]]]);
  const cheap = loggedIn(BUY_ENV + HEIRLOOM(false).replace("1500000", "1499999"));
  cheap.fire("MERCHANT_SHOW");
  cheap.eval("__owner('MerchantItem5ItemButton', 5) StackSplitFrame:Show()");
  press(cheap, "stack");
  expect([ask(cheap)[0], bought(cheap)], "non-refundable at 1499999: no question").toEqual([false, [[5, 20]]]);
  cheap.eval("__wfgWorld.merchant.items[5].price = 1500000 __wfgWorld.merchant.items[5].refundable = __wfgWorld.secret(false)");
  expect(cheap.eval("return ns.GetModule('Merchant').AsksFirst(5)"), "a secret answer counts as refundable").toBe(false);
});
// The quantity window of item 1 open at 20 copper (two packs), and its cost line.
function windowAtTwoPacks() {
  const addon = loggedIn(BUY_ENV + "__gold = 20");
  addon.fire("MERCHANT_SHOW");
  addon.eval("StackSplitFrame:Show()");
  expect(split(addon)[3], "20 copper buys 2 packs").toBe("Max 10 for 0s 20c");
  return addon;
}
const NOT_SAME_COUNT = /Nothing bought: your gold, bag room or stock changed/;

it("H63-8-61 the cost line follows gold while the quantity window is open (StackSplitFrame.lua registers no event and hides only on its own buttons)", () => {
  const addon = windowAtTwoPacks();
  addon.eval("__gold = 10000");
  addon.fire("PLAYER_MONEY");
  expect(split(addon)[3], "the line says what Max buys now").toBe("Max 40 for 0s 80c");
  press(addon, "max");
  expect([ask(addon)[1], bought(addon)], "Max asks for the 40 the line named (more than a stack), buying nothing yet").toEqual(["Buy 40 × TEST-ONLY Water for 0s 80c?", {}]);
});

it("H63-8-61 the line also follows the bags and the merchant's stock", () => {
  const addon = windowAtTwoPacks();
  addon.eval("__gold = 10000 C_Container.GetContainerNumFreeSlots = function(bag) return bag == 0 and 1 or 0 end");
  addon.fire("BAG_UPDATE_DELAYED");
  expect(split(addon)[3], "one free slot: 4 packs").toBe("Max 20 for 0s 40c");
  addon.eval("__wfgWorld.merchant.items[1].left = 1");
  addon.fire("MERCHANT_UPDATE");
  expect(split(addon)[3], "one pack left in stock").toBe("Max 5 for 0s 10c");
});

it("H63-8-61 a click that would buy a count other than the line's buys nothing, says why and writes the line again", () => {
  for (const which of ["max", "stack"]) {
    const addon = windowAtTwoPacks();
    addon.eval("__gold = 10000");
    press(addon, which);
    expect([bought(addon), chatHas(addon, NOT_SAME_COUNT), ask(addon)[0], split(addon)[3]], `${which}: nothing bought or asked, said, and the line is the new one`).toEqual([{}, true, false, "Max 40 for 0s 80c"]);
    press(addon, which);
    expect([bought(addon), ask(addon)[0]], "the next click goes on what the line shows now: Stack buys a stack, Max asks for more than one").toEqual(which === "stack" ? [[[1, 20]], false] : [{}, true]);
  }
});

it("H63-8-61 a list that shifted under the open window leaves the line alone and the click refuses it", () => {
  const addon = windowAtTwoPacks();
  addon.eval("__wfgWorld.merchant.items[1].price = 5");
  addon.fire("MERCHANT_UPDATE");
  expect(split(addon)[3], "another price: the line stays for the item it was written for").toBe("Max 10 for 0s 20c");
  press(addon, "max");
  expect([bought(addon), chatHas(addon, /Nothing bought: the merchant closed or changed what it sells/)]).toEqual([{}, true]);
});

it("an item the client says cannot be bought gets no Stack or Max, and a run on it buys nothing and says nothing", () => {
  const addon = loggedIn(BUY_ENV + "__wfgWorld.merchant.items[1].purchasable = false");
  addon.fire("MERCHANT_SHOW");
  addon.eval("StackSplitFrame:Show()");
  expect([split(addon), addon.eval("return ns.GetModule('Merchant').MaxPacks(1)")], "a red row: no drawer, nothing to buy").toEqual([false, 0]);
  addon.eval("ns.GetModule('Merchant').Buy(1, 4)");
  expect([bought(addon), chatHas(addon, /Bought/)], "a forced buy goes nowhere and says nothing").toEqual([{}, false]);
  addon.eval("__wfgWorld.merchant.items[1].purchasable = true StackSplitFrame:Hide() StackSplitFrame:Show()");
  expect(split(addon)[0], "buyable again: the drawer is back").toBe(true);
});
it("a run stops when the merchant closes, combat starts or the gold runs out; one run at a time; nothing for zero", () => {
  const addon = loggedIn(BUY_ENV + "__later = {} C_Timer = { After = function(s, fn) if s == 0.2 then __later[#__later + 1] = fn end end }");
  const MC = "ns.GetModule('Merchant')";
  addon.fire("MERCHANT_SHOW");
  addon.eval(`${MC}.Buy(1, 8)`);
  addon.eval(`${MC}.Buy(1, 8)`);
  expect(bought(addon), "the first chunk went at once; a second run didn't start beside it").toEqual([[1, 20]]);
  expect(chatHas(addon, /Nothing bought: still buying the last order; try again when it is done\./), "and chat says why").toBe(true);
  addon.fire("MERCHANT_CLOSED");
  addon.eval("__later[1]()");
  expect([bought(addon).length, chatHas(addon, /Bought 20 × TEST-ONLY Water for 0s 40c\./)], "closed merchant: the run ends and says what it did").toEqual([1, true]);
  addon.fire("MERCHANT_SHOW");
  addon.eval(`${MC}.Buy(1, 8) __gold = 30`);
  addon.eval("__later[#__later]()");
  expect(bought(addon).length, "not enough gold for the next chunk (40 for the chunk, 30 left)").toBe(2);
  addon.eval(`${MC}.Buy(1, 0) ${MC}.Order(1, 0)`);
  addon.eval(`__gold = 10000 ${MC}.Buy(1, 8)`);
  setCombat(addon, true);
  addon.eval("__later[#__later]()");
  expect(bought(addon).length, "combat: no more").toBe(3);
  addon.eval(`${MC}.Buy(2, 1)`);
  expect(bought(addon).length, "in combat nothing starts").toBe(3);
  setCombat(addon, false);
  addon.eval(`__gold = 10000 ${MC}.Buy(2, 1) ${MC}.Buy(9, 1)`);
  expect(bought(addon).length, "an item that costs honor, and one that isn't there, aren't bought").toBe(3);
  addon.eval(`C_Timer = nil __bought = {} __gold = 10000 ${MC}.Buy(1, 8)`);
  expect(bought(addon), "a client without timers buys the chunks one after another").toEqual([[1, 20], [1, 20]]);
});

it("Stack and Max buy nothing when the row changed item or price under the open quantity window", () => {
  const addon = loggedIn(BUY_ENV);
  addon.fire("MERCHANT_SHOW");
  addon.eval("StackSplitFrame:Show()");
  addon.eval(`__wfgWorld.items[161] = { name = "TEST-ONLY Elixir", stack = 20 }
    table.remove(__wfgWorld.merchant.items, 1) table.insert(__wfgWorld.merchant.items, 1, { itemID = 161, name = "TEST-ONLY Elixir", price = 10, stack = 5, maxStack = 20 })`);
  addon.fire("MERCHANT_UPDATE");
  press(addon, "stack");
  expect([bought(addon), chatHas(addon, /Nothing bought: the merchant closed or changed what it sells\./)], "another item moved into the row: nothing bought, and chat says why").toEqual([{}, true]);
  addon.eval(`__wfgWorld.merchant.items[1] = { itemID = 159, name = "TEST-ONLY Water", price = 20, stack = 5, maxStack = 20 }`);
  press(addon, "max");
  expect(bought(addon), "the same item at a new price: nothing bought either").toEqual({});
  addon.eval("StackSplitFrame:Hide() StackSplitFrame:Show()");
  press(addon, "stack");
  expect(bought(addon), "a window opened afterwards reads the new price and buys").toEqual([[1, 20]]);
});

it("a Buy question answered after the merchant closed, or at another merchant, buys nothing and says so", () => {
  const addon = loggedIn(BUY_ENV);
  addon.fire("MERCHANT_SHOW");
  addon.eval("StackSplitFrame:Show()");
  press(addon, "max");
  addon.fire("MERCHANT_CLOSED");
  addon.click("Vanguard_Question.confirm");
  expect([bought(addon), chatHas(addon, /Nothing bought: the merchant closed or changed what it sells\./)], "closed: nothing, and chat says why").toEqual([{}, true]);
  addon.fire("MERCHANT_SHOW");
  addon.eval("StackSplitFrame:Show()");
  press(addon, "max");
  addon.fire("MERCHANT_CLOSED");
  addon.eval(`__wfgWorld.items[777] = { name = "TEST-ONLY Pricey", stack = 20 }
    __wfgWorld.merchant = { items = { { itemID = 777, name = "TEST-ONLY Pricey", price = 50000, stack = 1, maxStack = 20 } } }`);
  addon.fire("MERCHANT_SHOW");
  addon.click("Vanguard_Question.confirm");
  expect(bought(addon), "the next merchant's item at that place is never bought").toEqual({});
});

it("a confirmed Max buy stops when its merchant closes, even when the next merchant opens before its next chunk", () => {
  const addon = loggedIn(BUY_ENV + "__later = {} C_Timer = { After = function(s, fn) if s == 0.2 then __later[#__later + 1] = fn end end }");
  const MC = "ns.GetModule('Merchant')";
  addon.fire("MERCHANT_SHOW");
  addon.eval(`${MC}.Order(1, 8)`);
  addon.click("Vanguard_Question.confirm");
  addon.fire("MERCHANT_CLOSED");
  addon.eval(`__wfgWorld.items[777] = { name = "TEST-ONLY Pricey", stack = 20 }
    __wfgWorld.merchant = { items = { { itemID = 777, name = "TEST-ONLY Pricey", price = 50, stack = 1, maxStack = 20 } } }`);
  addon.fire("MERCHANT_SHOW");
  addon.eval(`${MC}.Buy(1, 2)`);
  addon.eval("__later[1]()");
  expect(bought(addon), "one chunk at the first merchant, then only the run started at the second").toEqual([[1, 20], [1, 2]]);
  expect(addon.eval(`return ${MC}.buying ~= nil`), "the old run's timer leaves the new run's guard alone").toBe(true);
});

it("a running buy stops when the merchant swaps what it sells at that place", () => {
  const addon = loggedIn(BUY_ENV + "__later = {} C_Timer = { After = function(s, fn) if s == 0.2 then __later[#__later + 1] = fn end end }");
  addon.fire("MERCHANT_SHOW");
  addon.eval("ns.GetModule('Merchant').Buy(1, 8)");
  addon.eval("__wfgWorld.merchant.items[1].itemID = 160");
  addon.eval("__later[1]()");
  expect([bought(addon), chatHas(addon, /Bought 20 × TEST-ONLY Water/)], "the first chunk only, and it says what it bought").toEqual([[[1, 20]], true]);
});

it("Stack, Max and the cost line sit on a panel under the quantity window, wide enough for both buttons (B10-10)", () => {
  const addon = loggedIn(BUY_ENV);
  addon.fire("MERCHANT_SHOW");
  addon.eval("StackSplitFrame:Show()");
  const place = addon.eval(`local e = ns.FrameState("vgSplitBulk")[StackSplitFrame] local d = e.drawer
    return { d:GetParent() == StackSplitFrame, d:IsShown(), d:GetTop() == StackSplitFrame:GetBottom() - ns.Theme.Padding(StackSplitFrame) + math.max(ns.Theme.CornerAt(StackSplitFrame, "BOTTOMLEFT"), ns.Theme.Pixel(StackSplitFrame)), d:GetLeft() == StackSplitFrame:GetLeft() - ns.Theme.Padding(StackSplitFrame),
      e.stack:GetParent() == d, e.max:GetParent() == d, e.stack:GetLeft() >= d:GetLeft(), e.max:GetRight() <= d:GetRight(), e.line:GetRight() <= d:GetRight(),
      e.line:GetBottom() >= d:GetBottom(), e.stack:GetTop() <= d:GetTop(), d:GetWidth() >= ns.GetModule("Merchant").DRAWER_W,
      e.line:GetTop() <= e.stack:GetBottom() - ns.Theme.SPACE.gap, e.line:GetTop() <= e.max:GetBottom() - ns.Theme.SPACE.gap }`);
  expect(place, "the panel hangs from the window panel's bottom left; the buttons and the line are children of it, inside it, the line under both buttons (H47-9-101)").toEqual(Array(14).fill(true));
  addon.eval("__owner('ContainerFrame1Item1', 1) StackSplitFrame:Hide() StackSplitFrame:Show()");
  expect(addon.eval(`return ns.FrameState("vgSplitBulk")[StackSplitFrame].drawer:IsShown()`), "an item in your bags: the panel goes too").toBe(false);
});

// H66-f-4: the game's quantity window is 172 wide (Interface/AddOns/Blizzard_FrameXML/Mainline/StackSplitFrame.xml); the skin's
// panel reaches T.Padding out past it (Windows GW.Skin, pad 12).
it("H66-f-4 the drawer is the window's panel continued: sides on the panel's sides, its top on the panel's bottom edge", () => {
  const addon = loggedIn(BUY_ENV + "ns.Theme.Panel(StackSplitFrame, { pad = 12, alpha = 1 }) StackSplitFrame:SetWidth(172)");
  addon.fire("MERCHANT_SHOW");
  addon.eval("StackSplitFrame:Show()");
  const rect = addon.eval(`local w, d = StackSplitFrame, ns.FrameState("vgSplitBulk")[StackSplitFrame].drawer
    return { w:GetLeft() - d:GetLeft(), d:GetRight() - w:GetRight(), (w:GetBottom() - 12) - (d:GetTop() - ns.Theme.CornerAt(w, "BOTTOMLEFT")), d:GetWidth(), ns.Theme.Padding(w) }`);
  expect(rect, "12 out on each side, the top over the window panel's bottom edge by its corner (H71-g-1), the window and its padding wide").toEqual([12, 12, 0, 196, 12]);
});

// The quantity window is a window (Windows GW.Skin: a shadow, 8 px corners since rounded became the default). The drawer
// is its child, so it draws over the window's panel: its square top, one window corner up, covers the window's two
// rounded bottom corners and is the one line between them.
it("H71-g-1 the drawer squares its top and covers the quantity window's rounded bottom corners", () => {
  const addon = loggedIn(BUY_ENV + "ns.Theme.Panel(StackSplitFrame, { pad = 12, alpha = 1, shadow = true }) StackSplitFrame:SetWidth(172)");
  addon.fire("MERCHANT_SHOW");
  addon.eval("StackSplitFrame:Show()");
  const out = addon.eval(`local T, w, d = ns.Theme, StackSplitFrame, ns.FrameState("vgSplitBulk")[StackSplitFrame].drawer
    local px = T.Pixel(w)
    return { T.CornerAt(d, "TOPLEFT"), T.CornerAt(d, "TOPRIGHT"), math.floor(T.CornerAt(w, "BOTTOMLEFT") / px + 0.5),
      d:GetTop() - (w:GetBottom() - 12) >= T.CornerAt(w, "BOTTOMLEFT") - 0.001, T.CornerAt(d, "BOTTOMLEFT") > 0 }`);
  expect(out, "the drawer's top square, the window's corners (8 units: 12 px at the harness's scale), the drawer's top that far above the panel's bottom, its own foot round").toEqual([0, 0, 12, true, true]);
});

it("the cost line is a status on the drawer's panel: small text2, not the outlined bar role (H27-9-1)", () => {
  const addon = loggedIn(BUY_ENV);
  addon.fire("MERCHANT_SHOW");
  addon.eval("StackSplitFrame:Show()");
  const [color, , size, flags] = addon.eval(`local l = ns.FrameState("vgSplitBulk")[StackSplitFrame].line local f, z, fl = l:GetFont() return { l.__textColor, f, z, fl }`);
  expect([isTok(addon, color, "text2"), size, String(flags || "").includes("OUTLINE")], "status colour, small size, no outline").toEqual([true, addon.eval('return ns.Theme.RoleSize("small")'), false]);
});

it("the tenth item on a merchant page gets Stack and Max too", () => {
  const water = `{ itemID = 159, name = "TEST-ONLY Water", price = 10, stack = 5, maxStack = 20 }`;
  const addon = loggedIn(BUY_ENV + `__wfgWorld.merchant = { items = { ${Array(10).fill(water).join(", ")} } } __owner("MerchantItem10ItemButton", 10)`);
  addon.fire("MERCHANT_SHOW");
  addon.eval("StackSplitFrame:Show()");
  expect([addon.eval("return ns.GetModule('Merchant').SplitIndex(StackSplitFrame)"), split(addon)], "MerchantItem10ItemButton is item 10").toEqual([10, [true, true, true, "Max 40 for 0s 80c"]]);
});

it("bulk buy reads the 12.x merchant table: Stack, Max and the cost line without the old GetMerchantItemInfo, on Forever and retail (V3-R1)", () => {
  for (const client of [FOREVER_CLIENT, RETAIL_CLIENT]) {
    const addon = loggedIn(BUY_ENV, { client });
    addon.world.without("GetMerchantItemInfo");
    addon.fire("MERCHANT_SHOW");
    addon.eval("StackSplitFrame:Show()");
    expect(split(addon), "C_MerchantFrame.GetItemInfo alone: the same buttons and cost line").toEqual([true, true, true, "Max 40 for 0s 80c"]);
    expect(addon.eval("local MC = ns.GetModule('Merchant') return { MC.MaxPacks(1), MC.StackPacks(1) }"), "8 packs fit; Stack is 4 packs of 5").toEqual([8, 4]);
  }
  const old = loggedIn(BUY_ENV + "C_MerchantFrame = nil");
  old.fire("MERCHANT_SHOW");
  old.eval("StackSplitFrame:Show()");
  expect(split(old), "a client with only the old call: read from it").toEqual([true, true, true, "Max 40 for 0s 80c"]);
});

it("the reagent bag (bag 5) is scanned for the sell list and for junk", () => {
  const addon = loggedIn(BULK_ENV + `
    __reagent = { { itemID = 159, stackCount = 3 }, { itemID = 1, quality = 0 } }
    local n, i = C_Container.GetContainerNumSlots, C_Container.GetContainerItemInfo
    C_Container.GetContainerNumSlots = function(bag) return bag == 5 and #__reagent or n(bag) end
    C_Container.GetContainerItemInfo = function(bag, slot) if bag == 5 then return __reagent[slot] end return i(bag, slot) end
  `);
  const bags = addon.eval(`
    local MC = ns.GetModule("Merchant")
    local found = {}
    for _, spot in ipairs(MC.Listed(159)) do if spot.bag == 5 then found[#found + 1] = spot.slot end end
    local junk = {}
    for _, spot in ipairs(MC.Junk()) do if spot[1] == 5 then junk[#junk + 1] = spot[2] end end
    return { found, junk }`);
  expect(bags, "the listed stack and the gray item in bag 5 are both found").toEqual([[1], [2]]);
});

it("an irreversible move answered after a fight began moves nothing, and one answered out of combat is recorded as a move", () => {
  const addon = loggedIn(BULK_ENV);
  addon.fire("MERCHANT_SHOW");
  addon.slash("sell 159");
  addon.world.combat(true);
  addon.click("Vanguard_Question.confirm");
  expect([addon.world.get("moves"), chatHas(addon, /Nothing moved: a fight began/)], "Yes in a fight: no gold or item call at all").toEqual([{}, true]);
  addon.slash("sell 159");
  expect(addon.eval("return Vanguard_Question:IsShown()"), "in a fight no question is asked").toBe(false);
  addon.world.combat(false);
  addon.slash("sell 159");
  addon.click("Vanguard_Question.confirm");
  expect(addon.eval("local out = {} for _, m in ipairs(__wfgWorld.moves) do out[#out + 1] = m.call .. ' ' .. m.at:match('^[^:]+') end return out"), "the sale's two stacks, from the module")
    .toEqual(["C_Container.UseContainerItem Modules/MerchantBulk.lua", "C_Container.UseContainerItem Modules/MerchantBulk.lua"]);
});

it("an irreversible move started in a fight is refused before any question, with a line saying so", () => {
  const addon = loggedIn(BULK_ENV);
  addon.world.combat(true);
  addon.eval(`ns.Irreversible({ question = "TEST-ONLY?", yes = "TEST-ONLY", act = function() __acted = true end })`);
  expect([addon.eval("return Vanguard_Question and Vanguard_Question:IsShown() or false"), addon.eval("return __acted == true"), chatHas(addon, /Not in a fight: try again after it/)]).toEqual([false, false, true]);
});

it("/vg junk reads clear and remove in any case, as the other /vg words are read", () => {
  const addon = loggedIn(BULK_ENV);
  set(addon, "j[159] = true j[4540] = true");
  addon.slash("junk Remove |Hitem:159::|h[TEST-ONLY Water]|h");
  expect([chatHas(addon, /TEST-ONLY Water is off your sell list\.$/), addon.eval("return ns.GetModule('Merchant').SellList()[159] == nil")], "Remove takes the item off").toEqual([true, true]);
  addon.slash("junk CLEAR");
  expect([chatHas(addon, /Your sell list is empty\.$/), addon.eval("return next(ns.GetModule('Merchant').SellList()) == nil")], "CLEAR empties the list").toEqual([true, true]);
});

it("H75-w-1 Sell answered while a spell waits for its target sells nothing and says to finish the spell", () => {
  const addon = loggedIn(BULK_ENV);
  addon.fire("MERCHANT_SHOW");
  addon.slash("sell 159");
  addon.eval("__wfgWorld.spellTargetsItem = true");
  addon.click("Vanguard_Question.confirm");
  expect(used(addon), "no stack takes the spell").toEqual({});
  expect([chatHas(addon, /Selling 2 stack/), chatHas(addon, /Finish or cancel the spell waiting for a target first/)]).toEqual([false, true]);
});

it("H75-w-1 the junk sale's retries stop while a spell waits for its target", () => {
  const addon = loggedIn(BULK_ENV + "__wfgWorld.spellTargetsItem = true __bag = { { itemID = 4540, quality = 0 } }");
  addon.fire("MERCHANT_SHOW");
  addon.eval("ns.GetModule('Merchant').SellJunk(3)");
  expect(used(addon), "the junk stays in the bags").toEqual({});
  expect(chatHas(addon, /Finish or cancel the spell waiting for a target first/), "and chat says why").toBe(true);
  addon.eval("__wfgWorld.spellTargetsItem = false ns.GetModule('Merchant').SellJunk(3)");
  expect(used(addon), "the spell gone, the junk sells").toEqual([1]);
});

it("H79-c-1 a bag stack split in a fight after a merchant's quantity window shows no Stack, Max or cost line, in it or after it", () => {
  const addon = loggedIn(BUY_ENV);
  addon.fire("MERCHANT_SHOW");
  addon.eval("StackSplitFrame:Show()");
  expect(split(addon)[0], "a merchant's item out of a fight: Stack shows").toBe(true);
  addon.eval("StackSplitFrame:Hide()");
  setCombat(addon, true);
  // A shift-click on a bag stack opens the window in a fight (ContainerFrameItemButtonMixin:OnModifiedClick, no combat check).
  addon.eval("__owner('ContainerFrame1Item1', 1) StackSplitFrame:Show()");
  expect(split(addon)[0], "in the fight: the drawer went with the window").toBe(false);
  setCombat(addon, false);
  expect(split(addon)[0], "after it").toBe(false);
});

it("H79-c-1 the quantity window opened again on a bag item in a fight is read again when the fight ends", () => {
  const addon = loggedIn(BUY_ENV);
  addon.fire("MERCHANT_SHOW");
  addon.eval("StackSplitFrame:Show()");
  setCombat(addon, true);
  addon.eval("StackSplitFrame:OpenStackSplitFrame(40, __button('ContainerFrame1Item1', 1))");
  setCombat(addon, false);
  expect(split(addon)[0], "the bag item's window: no drawer").toBe(false);
  addon.eval("StackSplitFrame:Hide()");
  setCombat(addon, true);
  addon.eval("StackSplitFrame:Show() StackSplitFrame:Hide()");
  setCombat(addon, false);
  expect(split(addon)[0], "shown and hidden in a fight: nothing to read").toBe(false);
});

it("H80-S1-2 the quantity window closed in a fight and still closed when it ends keeps no drawer for the next fight's bag split", () => {
  const addon = loggedIn(BUY_ENV);
  addon.fire("MERCHANT_SHOW");
  addon.eval("StackSplitFrame:Show()");
  expect(split(addon)[0], "a merchant's item out of a fight: Stack shows").toBe(true);
  setCombat(addon, true);
  addon.eval("StackSplitFrame:Hide()");
  addon.fire("MERCHANT_CLOSED");
  setCombat(addon, false);
  setCombat(addon, true);
  addon.eval("__owner('ContainerFrame1Item1', 1) StackSplitFrame:Show()");
  expect(split(addon).slice(0, 3), "a bag stack's window in the next fight: no Stack, Max or cost line").toEqual([false, false, false]);
});
