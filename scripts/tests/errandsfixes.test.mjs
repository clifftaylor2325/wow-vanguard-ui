// errandsfixes: the H44 wave 23 fixes to Errands (Train all, Keep stocked) in the TEST-ONLY headless client.

import { expect, it } from "vitest";
import { CLICK_LUA, chatHas, loggedIn } from "./helpers.mjs";

// Client rule: Forever's GetTrainerServiceInfo returns five values (the fifth is the rank text), forever
// Interface/AddOns/Blizzard_TrainerUI/Mainline/Blizzard_TrainerUI.lua:618; live Mainline reads four, same file :205.
// TEST-ONLY trainer as WoW Forever reports it (name, kind, texture, level, rank text); buying only asks, the
// test plays the server's answer by changing __services.
const RANK_TRAINER = `
  __services = { { "TEST-ONLY Fireball", "available", 500, "Rank 1" }, { "TEST-ONLY Fireball", "unavailable", 900, "Rank 2" } }
  __money, __learned = 100000, {}
  GetMoney = function() return __money end
  GetNumTrainerServices = function() return #__services end
  GetTrainerServiceInfo = function(i) local s = __services[i] return s[1], s[2], 134400, 1, s[4] end
  GetTrainerServiceCost = function(i) return __services[i][3] end
  BuyTrainerService = function(i) __learned[#__learned + 1] = i end
  Enum.TrainerType = { General = 0, Tradeskills = 2, Pet = 3 }
  C_Trainer = { GetTrainerType = function() return 0 end }
  ClassTrainerFrame = CreateFrame("Frame", "ClassTrainerFrame", UIParent)
`;
// Presses the Train all button.
const trainAll = (addon) => addon.eval('ns.GetModule("Errands").trainButton.__scripts.OnClick()');

it("H44-23-100: Train all counts a rank as learned when the next rank of the same name opens up", () => {
  const addon = loggedIn(RANK_TRAINER);
  addon.fire("TRAINER_SHOW");
  trainAll(addon);
  addon.eval("__services[1][2] = 'used' __services[2][2] = 'available'");
  addon.advance(1.1);
  expect(chatHas(addon, /Trained 1 skill\(s\) for 5s 0c\./), "rank 1 is gone from the list though rank 2 shares its name").toBe(true);
});

// TEST-ONLY merchant selling bread (90011) in purchases of 5; the bags take a purchase at once, timers are the client's.
const BREAD_MERCHANT = `
  __goods = { { id = 90011, price = 5, stack = 1, left = -1, max = 5 } }
  __have, __buys, __money = { [90011] = 5 }, {}, 100000
  GetMoney = function() return __money end
  GetMerchantNumItems = function() return #__goods end
  GetMerchantItemLink = function(i) return "|cffffffff|Hitem:" .. __goods[i].id .. "::|h[TEST-ONLY Bread]|h|r" end
  GetMerchantItemMaxStack = function(i) return __goods[i].max end
  C_MerchantFrame = { GetItemInfo = function(i) local g = __goods[i] return { price = g.price, stackCount = g.stack, numAvailable = g.left } end }
  BuyMerchantItem = function(i, n) local g = __goods[i] __buys[#__buys + 1] = n __have[g.id] = (__have[g.id] or 0) + n __money = __money - g.price * n end
  C_Item = { GetItemCount = function(id) return __have[id] or 0 end, GetItemInfo = function() return "TEST-ONLY Bread" end }
`;
// A Keep stocked run for 20 bread (5 carried) with the first chunk bought, then the list changed by `change` (Lua).
const runThenChange = (change) => {
  const addon = loggedIn(BREAD_MERCHANT, { savedVariables: "VanguardDB.profiles = { Default = { Errands = { stockList = { [90011] = 20 } } } }" });
  addon.eval("VanguardCharDB.stockList = { [90011] = 20 }");
  addon.fire("MERCHANT_SHOW");
  addon.eval(change);
  addon.advance(3);
  return addon;
};

it("H44-23-101: clearing the Keep stocked list during a run stops the buying", () => {
  const addon = runThenChange("ns.GetModule('Errands').ClearStock()");
  expect(addon.eval("return __buys"), "the chunk already asked for arrived, nothing after the list went empty").toEqual([5]);
});

it("H44-23-101: lowering an amount during a run caps the buying at the new amount", () => {
  const addon = runThenChange("VanguardCharDB.stockList[90011] = 12");
  expect(addon.eval("return { __have[90011], __buys }"), "5 carried, 5 bought, then only 2 more to reach 12").toEqual([12, [5, 2]]);
});

// Opens the Keep stocked window with bread at 20 and puts the cursor in its amount box.
const openStockWindow = () => {
  const addon = loggedIn("");
  addon.eval("VanguardCharDB.stockList = { [90011] = 20 } ns.GetModule('Errands').StockWindow.Open() Vanguard_StockList.rows[1].amount:SetFocus()");
  return addon;
};
// Types text into the first row's amount box as the player would.
const typeAmount = (addon, text) => addon.eval(`local b = Vanguard_StockList.rows[1].amount b:SetText(${JSON.stringify(text)}) b.__scripts.OnTextChanged(b, true)`);

it("a Keep stocked amount sits in the middle of its box, as every number alone in a box does", () => {
  expect(openStockWindow().eval("return Vanguard_StockList.rows[1].amount.__justifyH"), "centred").toBe("CENTER");
});

it("H44-23-R1: an item's data arriving while you retype a Keep stocked amount leaves the box alone", () => {
  const addon = openStockWindow();
  typeAmount(addon, "");
  addon.fire("GET_ITEM_INFO_RECEIVED", 4242, true);
  addon.advance(0.1);
  expect(addon.eval("return Vanguard_StockList.rows[1].amount:GetText()"), "the box the player emptied stays empty").toBe("");
  typeAmount(addon, "5");
  expect(addon.eval("return VanguardCharDB.stockList[90011]"), "the next digit is the whole amount").toBe(5);
});

it("H44-23-R1: the repaint that waited for the amount box runs when you leave it", () => {
  const addon = openStockWindow();
  addon.eval("C_Item.GetItemInfo = function() return 'TEST-ONLY Bread' end");
  addon.fire("GET_ITEM_INFO_RECEIVED", 90011, true);
  addon.advance(0.1);
  expect(addon.eval("return Vanguard_StockList.rows[1].name:GetText()"), "still the placeholder while the box is in use").not.toBe("TEST-ONLY Bread");
  addon.eval("local b = Vanguard_StockList.rows[1].amount b:ClearFocus() b.__scripts.OnEditFocusLost(b)");
  addon.advance(0.1);
  expect(addon.eval("return Vanguard_StockList.rows[1].name:GetText()"), "the name that arrived meanwhile is painted").toBe("TEST-ONLY Bread");
});

it("H44-23-R2: Errands switched off inside Train all's settle second raises no error", () => {
  const addon = loggedIn(RANK_TRAINER);
  addon.fire("TRAINER_SHOW");
  trainAll(addon);
  const before = addon.eval("return #ns.errors");
  addon.eval('ns.SetModuleEnabled("Errands", false)');
  addon.advance(1.1);
  expect(addon.eval("return #ns.errors") - before, "no error from the summary of a module that is off").toBe(0);
  expect(chatHas(addon, /Trained 1 skill\(s\) for 5s 0c\./), "the summary still says what was spent").toBe(true);
});

it("H44-23-150: a second click on Train all before the trainer has answered buys nothing and says nothing", () => {
  const addon = loggedIn(RANK_TRAINER.replace('{ "TEST-ONLY Fireball", "unavailable", 900, "Rank 2" }', '{ "TEST-ONLY Blast", "available", 2000, "Rank 1" }'));
  addon.fire("TRAINER_SHOW");
  trainAll(addon);
  // Whether the Train all button can be pressed.
  const button = () => addon.eval('local b = ns.GetModule("Errands").trainButton return b:IsEnabled()');
  expect(button(), "greyed out while the trainer has not answered").toBe(false);
  trainAll(addon);
  expect(addon.eval("return __learned"), "each skill asked for once").toEqual([1, 2]);
  addon.eval("__services[1][2] = 'used' __services[2][2] = 'used'");
  addon.advance(1.1);
  const lines = Array.from(addon.chat()).filter((l) => /Trained/.test(l));
  expect(lines.length, "one summary line").toBe(1);
  addon.eval("__services[1][2] = 'available'");
  addon.fire("TRAINER_UPDATE");
  expect(button(), "the button works again once the answer is in").toBe(true);
});

it("H44-23-150: switching Errands off during the wait clears it, so Train all works after it is on again", () => {
  const addon = loggedIn(RANK_TRAINER);
  addon.fire("TRAINER_SHOW");
  trainAll(addon);
  addon.eval('ns.SetModuleEnabled("Errands", false)');
  addon.eval('ns.SetModuleEnabled("Errands", true)');
  addon.fire("TRAINER_SHOW");
  trainAll(addon);
  expect(addon.eval("return #__learned"), "the new session trains again at once").toBe(2);
});

it("H46-33-R1: the Train all switch hides and shows the button at an open trainer", () => {
  const addon = loggedIn(RANK_TRAINER + CLICK_LUA);
  addon.fire("TRAINER_SHOW");
  addon.eval('ns.Options.Show("town")');
  // Whether the Train all button shows.
  const shown = () => addon.eval('return ns.GetModule("Errands").trainButton:IsShown()');
  addon.eval('__click("Train all button at trainers")');
  expect(shown(), "switched off: the button goes at once").toBe(false);
  addon.eval('__click("Train all button at trainers")');
  expect(shown(), "switched on: it comes back with no new TRAINER_SHOW").toBe(true);
});

// Client rule (H47-20-52), forever Interface/AddOns/Blizzard_TrainerUI/Mainline/Blizzard_TrainerUI.xml: the window is 338 wide
// (Blizzard_SharedXML/Mainline/SharedUIPanelTemplates.xml PortraitFrameBaseTemplate), its Train button 80 wide at the bottom
// right, and the money line's copper coin ends 148 from the window's left.
const WIDE_TRAINER = `
  __services = {}
  for i = 1, 12 do __services[i] = { "TEST-ONLY Spell " .. i, "available", 100 } end
  GetMoney = function() return 10000000 end
  GetNumTrainerServices = function() return #__services end
  GetTrainerServiceInfo = function(i) local s = __services[i] return s[1], s[2], 134400, 1, "" end
  GetTrainerServiceCost = function(i) return __services[i][3] end
  Enum.TrainerType = { General = 0, Tradeskills = 2, Pet = 3 }
  C_Trainer = { GetTrainerType = function() return 0 end }
  ClassTrainerFrame = CreateFrame("Frame", "ClassTrainerFrame", UIParent)
  ClassTrainerFrame:SetSize(338, 424)
  ClassTrainerFrame:SetPoint("TOPLEFT", 16, -116)
  ClassTrainerTrainButton = CreateFrame("Button", "ClassTrainerTrainButton", ClassTrainerFrame)
  ClassTrainerTrainButton:SetSize(80, 22)
  ClassTrainerTrainButton:SetPoint("BOTTOMRIGHT")
`;

it("H47-20-52 Train all stays right of the money line in long languages, and narrows again as the count drops", () => {
  for (const locale of ["deDE", "frFR", "ruRU", "esES"]) {
    const addon = loggedIn(WIDE_TRAINER, { client: `__wfgWorld.locale = "${locale}"` });
    addon.fire("TRAINER_SHOW");
    const left = 'local b = ns.GetModule("Errands").trainButton return b:GetLeft() - ClassTrainerFrame:GetLeft()';
    expect(addon.eval(left), `${locale}: left of the button past the money line`).toBeGreaterThanOrEqual(148);
    const width = 'return ns.GetModule("Errands").trainButton:GetWidth()';
    const twelve = addon.eval(width);
    addon.eval(`__services = { __services[1] } ns.GetModule("Errands").UpdateTrainButton()`);
    expect(addon.eval(width), `${locale}: no wider with one skill than with twelve`).toBeLessThanOrEqual(twelve);
    addon.eval(`__services = { __services[1], __services[1] } ns.GetModule("Errands").UpdateTrainButton()`);
    expect(addon.eval(width), `${locale}: two skills never need more than the room`).toBeLessThanOrEqual(106);
  }
});

// H48-3-R1: Fill checks a table's type, never its entries, so a crafted or damaged string (or a hand-edited file) could
// leave a flight or boat time that is not a number, or a last boat's destination that is not a name. Errands' upgrade
// (ns.Migrate) drops those entries; a time that is a number still counts down.
const DAMAGED_TIMES = `{ flights = { ["A > B"] = "x", ["C > D"] = 40 }, boats = { ["Here > There"] = "y", ["Dock > Pier"] = 90 }, boatLast = { Here = {}, Dock = "Pier" } }`;
it("H48-3-R1 errands: saved flight and boat times that are not numbers are dropped at login, and the bars still count down", () => {
  const addon = loggedIn("", { savedVariables: `VanguardDB.profiles = { Default = { Errands = ${DAMAGED_TIMES} } }` });
  const read = addon.eval(`local ER = ns.GetModule("Errands")
    local s = ER.settings
    local ok = pcall(ER.BoatGuess, "Here")
    local to, seconds = ER.BoatGuess("Dock")
    return { s.flights["A > B"] or false, s.flights["C > D"], s.boats["Here > There"] or false, s.boats["Dock > Pier"], s.boatLast.Here or false, ok, to, seconds, #ns.errors }`);
  expect(read, "the wrong entries are gone, the numbers and the name stay, nothing raised").toEqual([false, 40, false, 90, false, true, "Pier", 90, 0]);
});
it("H48-3-R1 errands: a string with wrong-shaped times is saved clean", () => {
  const addon = loggedIn();
  addon.eval(`ns.ImportProfile(ns.Serialize.Encode("profile", ns.StampPayload({ Errands = ${DAMAGED_TIMES} })))`);
  const saved = addon.eval(`local e = VanguardDB.profiles.Imported.Errands return { e.flights["A > B"] or false, e.flights["C > D"], e.boats["Here > There"] or false, e.boats["Dock > Pier"], e.boatLast.Here or false, e.boatLast.Dock }`);
  expect(saved).toEqual([false, 40, false, 90, false, "Pier"]);
});
