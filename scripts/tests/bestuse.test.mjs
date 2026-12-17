// bestuse: Best use (Modules/BestUse.lua), one verdict per item on its tooltip and for a loot roll, in the TEST-ONLY
// headless client. Gear upgrades and disenchant values have their own tests; here they are stood in for.

import { expect, it } from "vitest";
import { chatHas, loggedIn, setCombat } from "./helpers.mjs";
import { lifecycleCases } from "./lifecycle-helpers.mjs";

// TEST-ONLY items: 9201 a cloth that sells for 1s and is worth 10s at auction; 9202 a ring that binds when picked up;
// 9203 gear worn in slot 11. __link(id) is the client's link for an item.
const ITEMS = `
  __wfgWorld.items[9201] = { name = "TEST-ONLY Cloth", sellPrice = 100 }
  __wfgWorld.items[9202] = { name = "TEST-ONLY Ring", sellPrice = 300, bind = 1 }
  __wfgWorld.items[9203] = { name = "TEST-ONLY Worn", sellPrice = 50 }
  function __link(id) return (select(2, C_Item.GetItemInfo(id))) end
  __wfgWorld.worn[11] = __link(9203)
  ns.AuctionPrices.House().prices[9201] = { min = 1000 }
  ns.AuctionPrices.House().prices[9202] = { min = 5000 }
  local UP = ns.GetModule("Upgrades")
  UP.IsUpgrade = function(link) return __upgrade ~= nil end
  UP.Compare = function(link) if __upgrade then return __upgrade[1], __upgrade[2], __upgrade[3] end end
`;

// A logged-in character with the TEST-ONLY items.
function player() {
  const addon = loggedIn();
  addon.eval(ITEMS);
  addon.advance(0.5);
  return addon;
}

// The verdict and its colour for a Lua expression's link, as [verdict, color] (false for none).
const verdict = (addon, link, more = "") => addon.eval(`local v, c = ns.GetModule("BestUse").Verdict(${link}${more}) return { v or false, v and c or false }`);

it("an item worth more at auction than at a merchant gets 'auction it', less the house's cut, for the whole stack", () => {
  const addon = player();
  expect(verdict(addon, "__link(9201)"), "10s less 5 %").toEqual(["auction it (~9s 50c)", "text2"]);
  expect(verdict(addon, "__link(9201)", ", 3"), "three of them").toEqual(["auction it (~28s 50c)", "text2"]);
  addon.eval("ns.AuctionPrices.House().prices[9201] = { min = 50 }");
  expect(verdict(addon, "__link(9201)"), "worth less at auction: sell it").toEqual(["sell it to a merchant (1s 0c)", "text2"]);
  expect(verdict(addon, "__link(9201)", ", 1, true"), "a bound copy has one choice only: no verdict").toEqual([false, false]);
  expect(verdict(addon, "__link(9202)"), "an item that binds when picked up can't be auctioned: no choice").toEqual([false, false]);
});

it("a disenchant value joins the choices while those show for you", () => {
  const addon = player();
  addon.eval("ns.Settings('AuctionHelper').disenchant = true ns.AuctionPrices.Disenchant = function() return 20000 end");
  expect(verdict(addon, "__link(9201)"), "2g beats 9s 50c").toEqual(["disenchant it (~2g 0s 0c)", "text2"]);
  expect(verdict(addon, "__link(9202)"), "a soulbound ring: disenchant or sell").toEqual(["disenchant it (~2g 0s 0c)", "text2"]);
});

it("keep it, when the stock list or the craft queue wants more, comes before anything else", () => {
  const addon = player();
  addon.eval("VanguardCharDB.stockList = { [9201] = 5 } __wfgWorld.bags[0][1] = { itemID = 9201, count = 1 }");
  expect(verdict(addon, "__link(9201)"), "four more wanted").toEqual(["keep it: your stock list wants 4 more", "text"]);
  addon.eval(`ns.Settings("Errands").stock = false
    local CQ = ns.GetModule("CraftQueue") CQ.Active = function() return true end
    CQ.Short = function() return { { id = 1, short = 9 }, { id = 9201, short = 3 } } end`);
  expect(verdict(addon, "__link(9201)"), "the queue's shortfall").toEqual(["keep it: your craft queue needs 3 more", "text"]);
  addon.eval("ns.GetModule('CraftQueue').Short = function() return { { id = 1, short = 9 } } end VanguardCharDB.stockList = { [9201] = 1 } ns.Settings('Errands').stock = true");
  expect(verdict(addon, "__link(9201)"), "neither wants it (one carried, one asked): the value verdict").toEqual(["auction it (~9s 50c)", "text2"]);
});

it("wear it, when Gear upgrades says it beats what you wear, with how much and over what", () => {
  const addon = player();
  addon.eval('__upgrade = { 12.4, false, "|Hitem:1|h[TEST-ONLY Old Bracers]|h" }');
  expect(verdict(addon, "__link(9201)"), "the change and the worn item").toEqual(["wear it (+12% over TEST-ONLY Old Bracers)", "good"]);
  addon.eval("__upgrade = { nil, true }");
  expect(verdict(addon, "__link(9201)"), "an empty slot").toEqual(["wear it (fills an empty slot)", "good"]);
  addon.eval("__upgrade = { 5, false, 'no link' }");
  expect(verdict(addon, "__link(9201)"), "a worn item it can't name").toEqual(["wear it (fills an empty slot)", "good"]);
});

it("no verdict for what you wear, an item the client hasn't loaded, or no link", () => {
  const addon = player();
  expect([verdict(addon, "__link(9203)"), verdict(addon, '"|Hitem:9999|h[TEST-ONLY Unknown]|h"'), verdict(addon, "nil"), verdict(addon, '"Hearthstone"')], "none").toEqual([
    [false, false], [false, false], [false, false], [false, false],
  ]);
});

// A tooltip whose owner is bag 0's slot 1 (holding `count`), as a bag button is.
const TIP = `__tip = { lines = {} }
  function __tip:AddLine(text) self.lines[#self.lines + 1] = text end
  function __tip:GetOwner() return __owner end
  __owner = { count = 2, GetBagID = function() return 0 end, GetID = function() return 1 end }`;

it("the tooltip line reads the stack and whether the bag's copy is bound", () => {
  const addon = player();
  addon.eval(TIP);
  addon.eval("__wfgWorld.bags[0][1] = { itemID = 9201, count = 2 }");
  // The tooltip's Best use line for the cloth, or false.
  const line = () => addon.eval("__tip.lines = {} ns.GetModule('BestUse').AddLine(__tip, __link(9201)) return __tip.lines[1] or false");
  expect(line(), "two at auction").toBe("Best use: auction it (~19s 0c)");
  addon.eval("__wfgWorld.bags[0][1].bound = true");
  expect(line(), "a bound copy: no choice, no line").toBe(false);
  addon.eval("__owner = { count = 1 }");
  expect(line(), "an owner that is no bag slot").toBe("Best use: auction it (~9s 50c)");
  addon.eval("__tip.GetOwner = nil");
  expect(line(), "a tooltip with no owner").toBe("Best use: auction it (~9s 50c)");
  addon.eval(`function __tip:GetOwner() return __owner end
    __owner = setmetatable({ IsForbidden = function() return true end }, { __index = function(_, k) error("TEST-ONLY forbidden " .. k) end })`);
  expect(line(), "H77-6: an owner the client keeps from addons is not read").toBe("Best use: auction it (~9s 50c)");
});

it("a bag-bar button or any owner that isn't a real bag slot gives no error and reads no other slot", () => {
  const addon = player();
  addon.eval(TIP);
  addon.eval("__wfgWorld.bags[1] = { [4] = { itemID = 9202, bound = true } }");
  // The tooltip's Best use line for the cloth, or false.
  const line = () => addon.eval("__tip.lines = {} ns.GetModule('BestUse').AddLine(__tip, __link(9201)) return __tip.lines[1] or false");
  const owners = {
    "a bag-bar button: bag 1, its inventory slot ID 20": "__owner = { GetBagID = function() return 1 end, GetID = function() return 20 end }",
    "a slot 0": "__owner = { GetBagID = function() return 0 end, GetID = function() return 0 end }",
    "a bag the client doesn't have": "__owner = { GetBagID = function() return 9 end, GetID = function() return 1 end }",
    "a hidden slot ID": "__owner = { GetBagID = function() return 1 end, GetID = function() return __wfgWorld.secret(4) end }",
    "no GetID": "__owner = { GetBagID = function() return 1 end }",
    "an owner the client keeps from addons": "__owner = { IsForbidden = function() return true end, GetBagID = function() error('forbidden') end }",
    "a bound copy of another item in that slot": "__owner = { GetBagID = function() return 1 end, GetID = function() return 4 end }",
  };
  for (const [what, owner] of Object.entries(owners)) {
    addon.eval(owner);
    expect(line(), what).toBe("Best use: auction it (~9s 50c)");
  }
  expect(addon.eval("return #ns.errors"), "nothing reported").toBe(0);
  addon.eval("VanguardDB.testMode = { on = true }");
  addon.eval(owners["a bag-bar button: bag 1, its inventory slot ID 20"]);
  line();
  addon.eval(TIP);
  line();
  // How often Test mode saw a step on this build.
  const seen = (id) => addon.eval(`local s = ns.TestMode.Build().steps["${id}"] return s and s.seen or 0`);
  expect([seen("33.1192"), seen("33.1161")], "with Test mode on, the bag-bar button is 33.1192 once, and both lines are 33.1161").toEqual([1, 2]);
  const refused = addon.eval("return (pcall(C_Item.DoesItemExist, ItemLocation:CreateFromBagAndSlot(1, 20)))");
  expect(refused, "the client refuses such a place to C_Item, so it is never asked").toBe(false);
});

// TEST-ONLY roll windows standing in for the game's GroupLootFrame1 and 2 (GroupLootFrame.xml: 277 x 67, stacked 100
// apart up from the bottom of the screen, as GroupLootContainer_Update does; the first with the template's 34 x 34
// item icon 10 in and 11 down), and __roll(i, rollID), which shows window i for a roll as the game's
// GroupLootContainer_OpenNewFrame does: its rollID set, then Show.
const ROLLS = `
  for i = 1, 2 do
    local f = CreateFrame("Frame", "GroupLootFrame" .. i, UIParent)
    f:SetSize(277, 67) f:SetPoint("BOTTOM", UIParent, "BOTTOM", 0, 100 * i) f:Hide()
  end
  GroupLootFrame1.IconFrame = CreateFrame("Button", nil, GroupLootFrame1)
  GroupLootFrame1.IconFrame:SetSize(34, 34) GroupLootFrame1.IconFrame:SetPoint("TOPLEFT", 10, -11)
  function __roll(i, rollID) local f = _G["GroupLootFrame" .. i] f:Hide() f.rollID = rollID f:Show() end
`;

// The line on roll window i: its text, whether it shows, and, once it has been placed, where it sits ("band": centred
// on the window's top edge inside the panel's top band, clear of its border; "above": over the window by the gap at
// least, for the game's own art) and how far in from the window's left and right edges it runs.
const rollLine = (addon, i) => addon.eval(`local roll = _G["GroupLootFrame${i}"]
  local f = ns.FrameState("vgBestUseRoll")[roll]
  if not f then return false end
  local fs, pad, gap = f.text, ns.GetModule("Windows").PanelPad(roll), ns.GetModule("BestUse").ROLL_GAP
  local top, bottom = fs:GetTop(), fs:GetBottom()
  if not top then return { text = fs:GetText(), shown = fs:IsVisible() and true or false } end
  local band = pad > 0 and math.abs((top + bottom) / 2 - roll:GetTop()) < 0.01 and top < roll:GetTop() + pad
  local above = bottom >= roll:GetTop() + gap - 0.01
  local spot = band and "band" or (above and "above") or "off"
  return { text = fs:GetText(), shown = fs:IsVisible() and true or false, spot = spot,
    inset = { fs:GetLeft() - roll:GetLeft(), roll:GetRight() - fs:GetRight() } }`);

// A logged-in character with the TEST-ONLY items and roll windows.
function roller(saved) {
  const addon = loggedIn(ROLLS, saved ? { savedVariables: saved } : undefined);
  addon.eval(ITEMS);
  addon.advance(0.5);
  addon.eval("__wfgWorld.lootRolls[4] = { link = __link(9201) } __wfgWorld.lootRolls[6] = { link = __link(9203) }");
  return addon;
}

it("a loot roll shows the rolled item's verdict as one line on its roll window, not in chat", () => {
  const addon = roller();
  addon.clearChat();
  addon.eval("__roll(1, 4)");
  expect(rollLine(addon, 1), "the line, on the panel's top band, lined up with the item icon").toEqual({ text: "Best use: auction it (~9s 50c)", shown: true, spot: "band", inset: [10, 10] });
  const clear = addon.eval(`local fs, icon = ns.FrameState("vgBestUseRoll")[GroupLootFrame1].text, GroupLootFrame1.IconFrame
    return fs:GetBottom() > icon:GetTop()`);
  expect(clear, "and above the icon").toBe(true);
  const oneLine = addon.eval(`local fs = ns.FrameState("vgBestUseRoll")[GroupLootFrame1].text
    fs:SetText(string.rep("On your wanted list · Best use: wear it ", 4))
    return { fs:CanWordWrap(), fs:GetTextScale() < 1 }`);
  expect(oneLine, "a long line stays on one line and shrinks, never wrapping onto the icon or the border").toEqual([false, true]);
  expect(chatHas(addon, /Best use/), "no chat line").toBe(false);
  addon.eval("GroupLootFrame1:Hide()");
  expect(rollLine(addon, 1).shown, "it goes with its window").toBe(false);
  addon.eval("__roll(1, 6)");
  expect(rollLine(addon, 1).shown, "an item you wear: no line on the window's next roll").toBe(false);
  addon.eval("__roll(2, 5)");
  addon.eval("__roll(1, __wfgWorld.secret(4))");
  expect([rollLine(addon, 2).shown, rollLine(addon, 1).shown, addon.eval("return #ns.errors")], "no link, or a hidden roll: no line, no error").toEqual([false, false, 0]);
});

it("the roll line shows in a fight too, and goes when Best use is switched off", () => {
  const addon = roller();
  setCombat(addon, true);
  addon.eval("__roll(2, 4)");
  expect(rollLine(addon, 2).shown, "a plain window: shown in the fight").toBe(true);
  setCombat(addon, false);
  addon.eval("ns.SetModuleEnabled('BestUse', false)");
  expect(rollLine(addon, 2).shown, "off: the line goes").toBe(false);
  addon.eval("__roll(1, 4)");
  expect(rollLine(addon, 1), "and a new roll gets none").toBe(false);
});

it("a roll window with no item icon keeps the line a gap in; with Game windows' skin off it sits just above the window", () => {
  const skinned = roller();
  skinned.eval("__roll(2, 4)");
  expect(rollLine(skinned, 2), "no icon: a gap in, on the panel's band").toMatchObject({ shown: true, spot: "band", inset: [8, 8] });
  const plain = roller("VanguardDB.profiles = { Default = { modules = { Windows = false } } }");
  plain.eval("__roll(1, 4)");
  expect(rollLine(plain, 1), "the game's own art: above the window, lined up with the icon").toMatchObject({ shown: true, spot: "above", inset: [10, 10] });
});

it("with Best use off, no tooltip line and no roll line", () => {
  const addon = roller("VanguardDB.profiles = { Default = { modules = { BestUse = false } } }");
  addon.eval("__roll(1, 4)");
  expect([chatHas(addon, /Best use/), rollLine(addon, 1)], "nothing said, no line").toEqual([false, false]);
});

// Fair trade (Modules/FairTrade.lua): a TEST-ONLY trade window (the game's TradeFrame: a plain frame here) and the
// TEST-ONLY items above (9201 worth 10s at auction, 9203 a merchant's 50c only); 9204 has no price at all.
const TRADE = `
  CreateFrame("Frame", "TradeFrame", UIParent):SetSize(344, 446)
  TradeFrame:SetPoint("TOPLEFT", UIParent, "TOPLEFT", 20, -100)
`;
// A character with the items, in a trade: your three cloths and 50s for the other player's two worn pieces.
function trader(env = "", saved = "") {
  const addon = loggedIn(TRADE + env, { savedVariables: saved });
  addon.eval(`${ITEMS}
    __wfgWorld.items[9204] = { name = "TEST-ONLY Pebble", sellPrice = 0 }
    local trade = __wfgWorld.trade
    trade.player[1], trade.player[7], trade.playerMoney = { id = 9201, count = 3 }, { id = 9203, count = 1 }, 5000
    trade.target[2] = { id = 9203, count = 2 }
    TradeFrame:Show()`);
  addon.fire("TRADE_SHOW");
  return addon;
}
// The Fair trade line: whether it shows, and its lines with the theme's colour codes taken out.
const tradeLine = (addon) => {
  const out = addon.eval("local f = ns.GetModule('FairTrade').frame return { f:IsVisible(), f.text:GetText() or '' }");
  return [out[0], out[1].replace(/\|c[0-9a-f]{8}|\|r/g, "").split("\n")];
};
it("fair trade: a line under the trade window says what each side is worth at your prices, gold included", () => {
  const addon = trader();
  expect(tradeLine(addon), "three cloths at 10s and 50s given; two pieces at a merchant's 50c got; the enchant slot left out").toEqual([true, ["You give: 80s 0c · You get: 1s 0c"]]);
  const spot = addon.eval("local f, w = ns.GetModule('FairTrade').frame, TradeFrame return { f:GetTop() < w:GetBottom(), f:GetLeft() < w:GetLeft(), f:GetRight() > w:GetRight() }");
  expect(spot, "under the window, as wide as its panel").toEqual([true, true, true]);
  addon.eval("__wfgWorld.trade.player[2] = { id = 9201, count = 1 }");
  addon.fire("TRADE_PLAYER_ITEM_CHANGED", 2);
  expect(tradeLine(addon)[1], "your own change counts, with no mark").toEqual(["You give: 90s 0c · You get: 1s 0c"]);
  addon.eval("__wfgWorld.trade.playerMoney = 105000");
  addon.fire("PLAYER_TRADE_MONEY");
  expect(tradeLine(addon)[1], "your gold").toEqual(["You give: 10g 90s 0c · You get: 1s 0c"]);
  addon.fire("TRADE_MONEY_CHANGED");
  expect(tradeLine(addon)[1], "the gold event with only your gold changed: no mark").toEqual(["You give: 10g 90s 0c · You get: 1s 0c"]);
  expect(addon.eval("return #ns.errors"), "no errors").toBe(0);
});
it("fair trade: items with no price are counted under the line", () => {
  const addon = trader();
  addon.eval("__wfgWorld.trade.target[3] = { id = 9204, count = 4 }");
  addon.fire("TRADE_ACCEPT_UPDATE", 0, 0);
  expect(tradeLine(addon)[1], "one").toEqual(["You give: 80s 0c · You get: 1s 0c", "1 item has no price"]);
  addon.eval("__wfgWorld.trade.player[3] = { id = 9204, count = 1 }");
  addon.fire("TRADE_PLAYER_ITEM_CHANGED", 3);
  expect(tradeLine(addon)[1], "two, muted").toEqual(["You give: 80s 0c · You get: 1s 0c", "2 items have no price"]);
  expect(addon.eval("return ns.GetModule('FairTrade').frame.text:GetText():find(ns.Theme.Hex('muted'), 1, true) ~= nil"), "in the muted colour").toBe(true);
});
it("fair trade: when the other side changes an item or their gold, a mark shows for five seconds", () => {
  const addon = trader();
  addon.eval("__wfgWorld.trade.targetMoney = 12345");
  addon.fire("TRADE_MONEY_CHANGED");
  expect(tradeLine(addon)[1], "their gold, and the mark").toEqual(["You give: 80s 0c · You get: 1g 24s 45c", "Changed just now"]);
  expect(addon.eval("return ns.GetModule('FairTrade').frame.text:GetText():find(ns.Theme.Hex('warn'), 1, true) ~= nil"), "in the warning colour").toBe(true);
  addon.advance(2.2);
  expect(tradeLine(addon)[1][1], "it counts up each second").toBe("Changed 2 s ago");
  addon.advance(3);
  expect(tradeLine(addon)[1], "five seconds on: gone").toEqual(["You give: 80s 0c · You get: 1g 24s 45c"]);
  addon.eval("__wfgWorld.trade.target[2] = nil");
  addon.fire("TRADE_TARGET_ITEM_CHANGED", 2);
  expect(tradeLine(addon)[1], "an item taken out: the mark again").toEqual(["You give: 80s 0c · You get: 1g 23s 45c", "Changed just now"]);
});
it("fair trade: the trade closing takes the line and the mark away; the next trade starts without a mark", () => {
  const addon = trader();
  addon.fire("TRADE_TARGET_ITEM_CHANGED", 2);
  addon.fire("TRADE_CLOSED");
  expect(addon.eval("return ns.GetModule('FairTrade').frame:IsShown()"), "closed: no line").toBe(false);
  addon.fire("TRADE_SHOW");
  expect(tradeLine(addon), "a new trade: no mark").toEqual([true, ["You give: 80s 0c · You get: 1s 0c"]]);
});
it("fair trade: a client without one of the trade calls, or one that hides a value, shows no line", () => {
  const missing = trader("GetTargetTradeMoney = nil");
  expect(tradeLine(missing)[0], "a call missing: no line").toBe(false);
  const addon = trader();
  addon.eval("GetTargetTradeMoney = function() return __wfgWorld.secret(5) end");
  addon.fire("TRADE_MONEY_CHANGED");
  expect(tradeLine(addon)[0], "their gold hidden: no line").toBe(false);
  addon.eval("GetTargetTradeMoney = function() return 0 end GetTradeTargetItemLink = function() return __wfgWorld.secret('x') end");
  addon.fire("TRADE_TARGET_ITEM_CHANGED", 1);
  expect(tradeLine(addon)[0], "an item hidden: no line").toBe(false);
  expect(addon.eval("return #ns.errors"), "no errors").toBe(0);
});
it("fair trade: off on the Modules page, no line; a client without the trade window loads cleanly", () => {
  const off = trader("", "VanguardDB.profiles = { Default = { modules = { FairTrade = false } } }");
  expect(off.eval("return ns.GetModule('FairTrade').frame == nil"), "off: nothing built").toBe(true);
  const bare = loggedIn();
  bare.fire("TRADE_SHOW");
  expect(bare.eval("return { ns.GetModule('FairTrade').frame == nil, #ns.errors }"), "no trade window: nothing built, no errors").toEqual([true, 0]);
});
lifecycleCases("FairTrade", (saved = "") => loggedIn(TRADE, { savedVariables: saved }));
