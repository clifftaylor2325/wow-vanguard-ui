// bankrun: Errands' bank run (Modules/ErrandsBank.lua): at the TEST-ONLY bank, Bank run takes what Keep stocked, the
// craft queue and Instance prep are short of from the bank into the bags, and Put back takes it back.

import { expect, it } from "vitest";
import { chatHas, loggedIn } from "./helpers.mjs";

// TEST-ONLY bank: two bought tabs (containers 6 and 7, 8 slots each), the bank window, and item names. Container 6
// starts with 30 Linen Cloth in slot 1; __open() opens the bank.
const BANK_ENV = `
  Enum.BankType = { Character = 0, Account = 2 }
  C_Bank = { FetchPurchasedBankTabData = function(kind) if kind == 0 then return { { ID = 6 }, { ID = 7 } } end end }
  __wfgWorld.bagSizes[6], __wfgWorld.bagSizes[7] = 8, 8
  __wfgWorld.bags[6], __wfgWorld.bags[7] = { [1] = { itemID = 2589, count = 30 } }, {}
  __wfgWorld.items[2589].stack = 40
  __wfgWorld.items[2320] = { name = "TEST-ONLY Coarse Thread" }
  __wfgWorld.items[17031] = { name = "TEST-ONLY Rune of Teleportation" }
  BankFrame = CreateFrame("Frame", "BankFrame", UIParent) BankFrame:SetSize(400, 400) BankFrame:SetPoint("CENTER") BankFrame:Hide()
  function __open() BankFrame:Show() __wfgStub.fire("BANKFRAME_OPENED") end
  function __close() BankFrame:Hide() __wfgStub.fire("BANKFRAME_CLOSED") end
  function __count(bag, slot) local it = __wfgWorld.bags[bag][slot] return it and it.count or 0 end
`;
const ER = "ns.GetModule('Errands')";
const RUN = `${ER}.bankButton`;
const BACK = `${ER}.putBackButton`;

// A character at the bank with a Keep stocked list (item ID -> count) and Lua run before login.
function atBank(stock = { 2589: 20 }, extra = "", savedVariables = "") {
  const list = Object.entries(stock).map(([id, n]) => `[${id}] = ${n}`).join(", ");
  const addon = loggedIn(`${BANK_ENV}\n${extra}`, { savedVariables: `${savedVariables}\nVanguardCharDB = { stockList = { ${list} } }` });
  addon.eval("__open()");
  return addon;
}
// Runs the bank run (or Put back) to its end: the click, then its steps.
const press = (addon, ref) => (addon.click(ref), addon.advance(3, 0.1));
// The default tooltip's lines over a frame.
const tipOver = (addon, ref) => (addon.hover(null), addon.hover(ref), addon.eval("local out = {} for i, l in ipairs(GameTooltip.__lines or {}) do out[i] = l.text end return out"));
// What the bags (0 to 4) hold of an item.
const inBags = (addon, id) => addon.eval(`return C_Item.GetItemCount(${id})`);

it("bank run: a Keep stocked item short in the bags is split off its bank stack, only the amount short", () => {
  const addon = atBank({ 2589: 20 }, "__wfgWorld.bags[0][1] = { itemID = 2589, count = 5 }");
  expect(addon.eval(`return { ${RUN}:IsShown(), ${RUN}:IsEnabled(), ${BACK}:IsShown() }`), "under the bank: on, nothing to put back yet").toEqual([true, true, false]);
  expect(tipOver(addon, RUN), "the tooltip says what it would take").toEqual(["Bank run", "Takes from the bank:", "15 × Linen Cloth"]);
  press(addon, RUN);
  expect([inBags(addon, 2589), addon.eval("return __count(6, 1)")], "15 taken, 15 left in the bank").toEqual([20, 15]);
  expect(addon.eval("local m = __wfgWorld.containerMoves[1] return { m.call, m.bag, m.slot, m.count }"), "split off the stack").toEqual(["SplitContainerItem", 6, 1, 15]);
  expect(chatHas(addon, /Bank run took 15 × Linen Cloth\.$/), "chat says what moved").toBe(true);
  expect(addon.eval(`return { ${RUN}:IsEnabled(), ${BACK}:IsShown() }`), "nothing short now; Put back offered").toEqual([false, true]);
  expect(tipOver(addon, RUN)[1], "the greyed button says why").toBe("Nothing is short on Keep stocked, the craft queue or Instance prep.");
});

it("bank run: a whole stack is lifted when all of it is wanted, and a slot from a herb bag is passed over", () => {
  const addon = atBank({ 2589: 40 }, "__wfgWorld.bagFamilies[0] = 32 __wfgWorld.bagSizes[0] = 1");
  press(addon, RUN);
  expect(addon.eval("local m = __wfgWorld.containerMoves[1] return { m.call, m.bag, m.slot }"), "the whole stack picked up").toEqual(["PickupContainerItem", 6, 1]);
  expect(addon.eval("return { __wfgWorld.bags[0][1] == nil, __count(1, 1) }"), "into the first general bag, not the herb bag").toEqual([true, 30]);
});

it("bank run: the craft queue's reagents short in the bags are taken, and another character's holding of what is still short is named", () => {
  const recipes = `
    local function slot(id, qty) return { reagents = { { itemID = id } }, quantityRequired = qty, reagentType = 1 } end
    __wfgWorld.recipes = { [100] = { recipeID = 100, name = "TEST-ONLY Bag", outputItemID = 4238, quantityMin = 1, quantityMax = 1, reagentSlotSchematics = { slot(2589, 18), slot(2320, 1) } } }
    __wfgWorld.bags[6][1].count = 4
    __wfgWorld.bags[7][3] = { itemID = 2320, count = 5 }`;
  const saved = `VanguardDB.profiles = { Default = { CraftQueue = { on = true } } }
    VanguardDB.inventory = { ["ForeverTest-Alliance"] = { Thane = { class = "WARRIOR", bags = { [2589] = 12 }, bank = {} }, Ada = { class = "MAGE", bags = { [2589] = 3 }, bank = {} } } }`;
  const addon = atBank({}, recipes, saved);
  addon.eval("ns.GetModule('CraftQueue').Add(100, 2)");
  expect(tipOver(addon, RUN), "36 linen and 2 thread wanted; the bank has 4 linen").toEqual(["Bank run", "Takes from the bank:", "4 × Linen Cloth", "2 × TEST-ONLY Coarse Thread", "Thane holds 12 more Linen Cloth."]);
  press(addon, RUN);
  expect([inBags(addon, 2589), inBags(addon, 2320), addon.eval("return __count(7, 3)")], "taken").toEqual([4, 2, 3]);
  expect(["Bank run took 4 × Linen Cloth, 2 × TEST-ONLY Coarse Thread\\.$", "Thane holds 12 more Linen Cloth\\.$"].map((re) => chatHas(addon, new RegExp(re))), "what moved, and who holds more").toEqual([true, true]);
  addon.eval('ns.SetModuleEnabled("Inventory", false)');
  expect(addon.eval(`return #${ER}.AltLines({ [2589] = 5 })`), "Inventory off: no alt lines").toBe(0);
});

it("bank run: Instance prep's class reagents short at the door are taken", () => {
  const addon = atBank({}, "__wfgWorld.bags[7][2] = { itemID = 17031, count = 20 }");
  expect(addon.eval("return ns.GetModule('InstancePrep').Running()"), "full login: Instance prep runs").toBe(true);
  press(addon, RUN);
  expect(inBags(addon, 17031), "the mage's 10 runes, from a stack of 20").toBe(10);
});

it("bank run: nothing short, or nothing short in the bank, greys the button with the reason", () => {
  const none = atBank({});
  expect(none.eval(`return ${RUN}:IsEnabled()`)).toBe(false);
  none.eval(`${ER}.BankRun()`);
  expect(chatHas(none, /Nothing is short on Keep stocked/), "a call anyway says why").toBe(true);
  const empty = atBank({ 2320: 5 });
  expect(tipOver(empty, RUN), "short, but none of it banked").toEqual(["Bank run", "Nothing you are short of is in the bank."]);
  const off = atBank({ 2589: 50 }, "", "VanguardDB.profiles = { Default = { Errands = { stock = false } } }");
  expect(off.eval(`return ${RUN}:IsEnabled()`), "Keep stocked switched off: its list wants nothing").toBe(false);
});

it("bank run: full bags stop the run, saying what moved before", () => {
  const addon = atBank({ 2589: 30, 2320: 5 }, `__wfgWorld.bags[7][1] = { itemID = 2320, count = 5 }
    __wfgWorld.bagSizes = { [0] = 1, 0, 0, 0, 0, [6] = 8, [7] = 8 }`);
  press(addon, RUN);
  expect(["Bank run stopped: your bags are full\\.$", "Bank run took 30 × Linen Cloth\\.$"].map((re) => chatHas(addon, new RegExp(re)))).toEqual([true, true]);
  expect(addon.eval("return __count(7, 1)"), "the thread stays").toBe(5);
  const none = atBank({ 2589: 30 }, "__wfgWorld.bagSizes = { [0] = 0, 0, 0, 0, 0, [6] = 8, [7] = 8 }");
  press(none, RUN);
  expect(chatHas(none, /Nothing moved\.$/), "nothing fits: nothing moved").toBe(true);
});

it("bank run: Put back returns the items to the bank slots they came from, while the bank is open", () => {
  const addon = atBank({ 2589: 20, 2320: 5 }, "__wfgWorld.bags[7][1] = { itemID = 2320, count = 5 }");
  press(addon, RUN);
  expect(tipOver(addon, BACK), "it lists what goes back").toEqual(["Put back", "Puts back in the bank:", "20 × Linen Cloth", "5 × TEST-ONLY Coarse Thread"]);
  addon.eval("__wfgWorld.bags[7][1] = { itemID = 118, count = 1 }");
  press(addon, BACK);
  expect([inBags(addon, 2589), inBags(addon, 2320), addon.eval("return { __count(6, 1), __count(6, 2) }")], "linen merged back; thread to a free slot, its own taken").toEqual([0, 0, [30, 5]]);
  expect(chatHas(addon, /Put back in the bank: 5 × TEST-ONLY Coarse Thread, 20 × Linen Cloth\.$/), "chat says so").toBe(true);
  expect(addon.eval(`return { ${BACK}:IsShown(), ${ER}.lastRun == nil }`), "nothing more to put back").toEqual([false, true]);
  addon.eval(`${ER}.PutBack()`);
  expect(addon.eval("return #ns.errors"), "a second call does nothing").toBe(0);
});

it("bank run: Put back stops when the bank has no room", () => {
  const addon = atBank({ 2589: 20 });
  press(addon, RUN);
  addon.eval("__wfgWorld.bags[6][1] = { itemID = 118, count = 1 } for slot = 2, 8 do __wfgWorld.bags[6][slot] = { itemID = 118, count = 1 } __wfgWorld.bags[7][slot] = { itemID = 118, count = 1 } end __wfgWorld.bags[7][1] = { itemID = 118, count = 1 }");
  press(addon, BACK);
  expect(chatHas(addon, /Put back stopped: the bank is full\.$/)).toBe(true);
});

it("bank run: the bank closing mid-run stops it, and its moves can't be put back at the next visit", () => {
  const addon = atBank({ 2589: 40, 2320: 5 }, "__wfgWorld.bags[7][1] = { itemID = 2320, count = 5 }");
  addon.click(RUN);
  addon.advance(0.05, 0.05);
  expect(inBags(addon, 2589), "the first move made").toBe(30);
  addon.eval("__close()");
  expect(chatHas(addon, /Bank run stopped: the bank closed\.$/), "stopped at once").toBe(true);
  addon.advance(1, 0.1);
  addon.eval("__open()");
  expect(addon.eval(`return { ${BACK}:IsShown(), ${ER}.bankRun == nil, __count(7, 1) }`), "nothing to put back; the thread stayed").toEqual([false, true, 5]);
});

it("bank run: a fight refuses the button and stops a run under way; a held item refuses it too", () => {
  const addon = atBank({ 2589: 40, 2320: 5 }, "__wfgWorld.bags[7][1] = { itemID = 2320, count = 5 }");
  addon.eval("__wfgWorld.cursor = { type = 'spell', id = 133 }");
  addon.click(RUN);
  expect(chatHas(addon, /Put down what the cursor holds first\.$/)).toBe(true);
  addon.eval("ClearCursor()");
  addon.world.combat(true);
  addon.eval(`${ER}.BankRun()`);
  expect(chatHas(addon, /Bank run can't start in a fight\. Try again after it\.$/)).toBe(true);
  addon.world.combat(false);
  addon.click(RUN);
  addon.advance(0.05, 0.05);
  addon.world.combat(true);
  addon.advance(1, 0.1);
  expect([chatHas(addon, /Bank run stopped: a fight started\.$/), addon.eval("return __count(7, 1)")]).toEqual([true, 5]);
  addon.eval(`${ER}.PutBack()`);
  expect(chatHas(addon, /Put back can't start in a fight\. Try again after it\.$/)).toBe(true);
});

it("bank run: a locked slot is waited for, and a slot that changed since the plan is passed over", () => {
  const addon = atBank({ 2589: 40, 2320: 5 }, "__wfgWorld.bags[6][1].locked = true __wfgWorld.bags[7][1] = { itemID = 2320, count = 5 }");
  addon.click(RUN);
  addon.advance(0.5, 0.1);
  expect(inBags(addon, 2589), "waiting on the locked linen").toBe(0);
  addon.eval("__wfgWorld.bags[6][1].locked = nil __wfgWorld.bags[7][1] = nil");
  addon.advance(1, 0.1);
  expect([inBags(addon, 2589), chatHas(addon, /Bank run took 30 × Linen Cloth\.$/)], "the linen once free; the gone thread passed over").toEqual([30, true]);
  const stuck = atBank({ 2589: 40 }, "__wfgWorld.bags[6][1].locked = true");
  stuck.click(RUN);
  stuck.advance(5, 0.1);
  expect(chatHas(stuck, /Nothing moved\.$/), "locked too long: passed over").toBe(true);
});

it("bank run: Errands switched off hides the buttons; on with the bank open shows them again", () => {
  const addon = atBank({ 2589: 20 });
  addon.eval('ns.SetModuleEnabled("Errands", false)');
  expect(addon.eval(`return ${RUN}:IsShown()`)).toBe(false);
  addon.eval("__wfgStub.fire('BAG_UPDATE_DELAYED')");
  addon.eval('ns.SetModuleEnabled("Errands", true)');
  addon.advance(0.1, 0.05);
  expect(addon.eval(`return { ${RUN}:IsShown(), ${RUN}:IsEnabled() }`), "the bank is still open").toEqual([true, true]);
  addon.eval("__close() __wfgStub.fire('BAG_UPDATE_DELAYED')");
  expect(addon.eval(`return ${RUN}:IsShown()`)).toBe(false);
});
