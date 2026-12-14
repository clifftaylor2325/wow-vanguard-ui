// bestuse: Best use (Modules/BestUse.lua), one verdict per item on its tooltip and for a loot roll, in the TEST-ONLY
// headless client. Gear upgrades and disenchant values have their own tests; here they are stood in for.

import { expect, it } from "vitest";
import { chatHas, loggedIn, setCombat } from "./helpers.mjs";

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

// TEST-ONLY roll windows standing in for the game's GroupLootFrame1 and 2 (GroupLootFrame.xml: 277 x 67, stacked up
// from the bottom of the screen), and __roll(i, rollID), which shows window i for a roll as the game's
// GroupLootContainer_OpenNewFrame does: its rollID set, then Show.
const ROLLS = `
  for i = 1, 2 do
    local f = CreateFrame("Frame", "GroupLootFrame" .. i, UIParent)
    f:SetSize(277, 67) f:SetPoint("BOTTOM", UIParent, "BOTTOM", 0, 100 * i) f:Hide()
  end
  function __roll(i, rollID) local f = _G["GroupLootFrame" .. i] f:Hide() f.rollID = rollID f:Show() end
`;

// The line above roll window i: its text, whether it shows, and whether it sits on the window's top edge.
const rollLine = (addon, i) => addon.eval(`local roll = _G["GroupLootFrame${i}"]
  local f = ns.FrameState("vgBestUseRoll")[roll]
  if not f then return false end
  local fs = f.text
  return { text = fs:GetText(), shown = fs:IsVisible() and true or false, above = math.abs(fs:GetBottom() - roll:GetTop() - ns.GetModule("BestUse").ROLL_GAP) < 0.01 }`);

// A logged-in character with the TEST-ONLY items and roll windows.
function roller(saved) {
  const addon = loggedIn(ROLLS, saved ? { savedVariables: saved } : undefined);
  addon.eval(ITEMS);
  addon.advance(0.5);
  addon.eval("__wfgWorld.lootRolls[4] = { link = __link(9201) } __wfgWorld.lootRolls[6] = { link = __link(9203) }");
  return addon;
}

it("a loot roll shows the rolled item's verdict as one line above its roll window, not in chat", () => {
  const addon = roller();
  addon.clearChat();
  addon.eval("__roll(1, 4)");
  expect(rollLine(addon, 1), "the line, above the window").toEqual({ text: "Best use: auction it (~9s 50c)", shown: true, above: true });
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

it("with Best use off, no tooltip line and no roll line", () => {
  const addon = roller("VanguardDB.profiles = { Default = { modules = { BestUse = false } } }");
  addon.eval("__roll(1, 4)");
  expect([chatHas(addon, /Best use/), rollLine(addon, 1)], "nothing said, no line").toEqual([false, false]);
});
