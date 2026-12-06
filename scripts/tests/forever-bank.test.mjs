// forever-bank: the bank window's WoW Forever parts (Modules/ForeverBank.lua), on the TEST-ONLY WoW Forever client.

import { expect, it } from "vitest";
import { RETAIL_CLIENT } from "../lib/lua-harness.mjs";
import { INSIDES_LUA, loggedIn } from "./helpers.mjs";

// TEST-ONLY bank, as Camelot BankFrame.xml/.lua builds it: the page tabs and the bank bag slots in pools on the
// window (made again by RefreshPageTabs and RefreshBagButtons), and the Costs line, the money and the Purchase
// button for buying a bag slot.
const BANK_ENV = `
  local function tex(f, key) f[key] = f:CreateTexture() return f[key] end
  BankFrame = CreateFrame("Frame", "BankFrame", UIParent) BankFrame:Hide()
  BankPanel = CreateFrame("Frame", "BankPanel", BankFrame)
  BankItemSearchBox = CreateFrame("EditBox", "BankItemSearchBox", BankFrame)
  BankFrame.BagCost = BankFrame:CreateFontString()
  BankFrame.BagText = BankFrame:CreateFontString()
  BankPanel.MoneyDisplay = CreateFrame("Frame", nil, BankPanel)
  BankPanel.MoneyDisplay.GoldButton = CreateFrame("Button", nil, BankPanel.MoneyDisplay)
  BankPanel.MoneyDisplay.GoldButton.Text = BankPanel.MoneyDisplay.GoldButton:CreateFontString()
  BankPanel.PurchaseButton = CreateFrame("Button", nil, BankPanel)
  __pageTabs, __bagSlots = {}, {}
  local function pool(list) return { EnumerateActive = function() local t = {} for _, b in ipairs(list) do t[b] = true end return pairs(t) end } end
  BankFrame.bankPageTabPool, BankFrame.itemButtonBagPool = pool(__pageTabs), pool(__bagSlots)
  function BankFrame:RefreshPageTabs()
    local t = CreateFrame("Frame", nil, BankFrame) tex(t, "Background") tex(t, "Icon") tex(t, "SelectedTexture") __pageTabs[#__pageTabs + 1] = t
    for i, tab in ipairs(__pageTabs) do
      tab:ClearAllPoints()
      if i == 1 then tab:SetPoint("TOPLEFT", BankFrame, "TOPRIGHT", 0, -60) else tab:SetPoint("TOPLEFT", __pageTabs[i - 1], "BOTTOMLEFT", 0, -2) end
    end
  end
  function BankFrame:RefreshBagButtons()
    local b = CreateFrame("Button", nil, BankFrame) tex(b, "IconBorder") tex(b, "icon") __bagSlots[#__bagSlots + 1] = b
  end
  BankFrame:RefreshPageTabs() BankFrame:RefreshBagButtons()
`;

// Whether Vanguard dressed a part of the bank (its own record of the parts it dressed once).
const dressed = (addon, part) => addon.eval(`return ns.FrameState("vgForeverBank")[${part}] == true`);

it("forever bank: the page tabs, bag slots, Costs line, money and Purchase button are dressed as the bank opens and again when the game remakes them", () => {
  const addon = loggedIn(BANK_ENV);
  addon.eval("BankFrame:Show()");
  const parts = ["__pageTabs[1]", "__bagSlots[1]", "BankFrame.BagText", "BankFrame.BagCost", "BankPanel.MoneyDisplay", "BankPanel.PurchaseButton"];
  expect(parts.map((p) => dressed(addon, p)), "every part dressed on show").toEqual(parts.map(() => true));
  expect(addon.eval("return { __pageTabs[1].Background.__alpha, __pageTabs[1].Icon.__alpha ~= 0 }"), "a page tab: a side tab in the theme, its plate faded and its icon kept (greyed while another page shows)").toEqual([0, true]);
  // The first page tab's offset from the window's right edge, and how far the panel's padding reaches past it.
  const firstTab = () => addon.eval("local _, rel, _, x = __pageTabs[1]:GetPoint(1) return { rel == BankFrame, x, ns.GetModule('Windows').TabPad(BankFrame) }");
  const [onWindow, x, pad] = firstTab();
  expect([onWindow, pad > 0, x], "the first page tab sits out past the panel's padding").toEqual([true, true, pad]);
  addon.eval("BankFrame:RefreshPageTabs() BankFrame:RefreshBagButtons()");
  expect([dressed(addon, "__pageTabs[2]"), dressed(addon, "__bagSlots[2]")], "tabs and slots the game makes again are dressed after it").toEqual([true, true]);
  expect(firstTab()[1], "the game anchored the first tab afresh: out past the padding again").toBe(pad);
  addon.eval("BankFrame:Hide() BankFrame:Show()");
  expect(addon.eval("return #ns.errors"), "showing it again dresses nothing twice, and nothing errors").toBe(0);
});

it("forever bank: a bank without the parts, the bank switch off and a Retail client leave things alone", () => {
  const bare = loggedIn("BankFrame = CreateFrame('Frame', 'BankFrame', UIParent) BankFrame:Hide() BankPanel = CreateFrame('Frame', 'BankPanel', BankFrame) BankFrame:Show()");
  expect(bare.eval("return #ns.errors"), "no pools, no purchase line: nothing to dress, no errors").toBe(0);
  const off = loggedIn(BANK_ENV, { savedVariables: "VanguardDB.profiles = { Default = { Bags = { bank = false } } }" });
  off.eval("BankFrame:Show()");
  expect(dressed(off, "BankPanel.PurchaseButton"), "bank switch off: nothing dressed").toBe(false);
  const tabsOff = loggedIn(BANK_ENV, { savedVariables: "VanguardDB.profiles = { Default = { Windows = { tabs = false } } }" });
  tabsOff.eval("BankFrame:Show()");
  expect([dressed(tabsOff, "__pageTabs[1]"), dressed(tabsOff, "BankPanel.PurchaseButton")], "game window tabs switched off: the page tabs stay the game's").toEqual([false, true]);
  const retail = loggedIn(BANK_ENV, { client: RETAIL_CLIENT });
  expect(retail.eval("return ns.ForeverBank == nil"), "Retail never loads the Forever parts").toBe(true);
});

// TEST-ONLY bank panel art, as Mainline BankFrameTemplates.xml BankPanelTemplate builds it on both clients: the inset
// border round the slot grid, the shadow painted inside it, the game's sort button and the two prompts (guild-bank
// corner art, a title, and the purchase prompt's cost line).
const PANEL_ART = `${INSIDES_LUA}
  BankPanel.NineSlice = CreateFrame("Frame", nil, BankPanel) __art(BankPanel.NineSlice)
  BankPanel.NineSlice:SetPoint("TOPLEFT", BankPanel, "TOPLEFT", 0, -20) BankPanel.NineSlice:SetPoint("BOTTOMRIGHT", BankPanel, "BOTTOMRIGHT", 0, 30)
  BankPanel.EdgeShadows = CreateFrame("Frame", nil, BankPanel) __art(BankPanel.EdgeShadows)
  BankPanel.AutoSortButton = CreateFrame("Button", nil, BankPanel)
  BankPanel.Prompts = {}
  for i = 1, 2 do
    local p = CreateFrame("Frame", nil, BankPanel) __art(p) p.Title = __text(p, "Bank locked") BankPanel.Prompts[i] = p
  end
  local cost = CreateFrame("Frame", nil, BankPanel.Prompts[2]) BankPanel.Prompts[2].TabCostFrame = cost
  cost.TabCost, cost.MoneyDisplay, cost.PurchaseButton = __text(cost, "Cost:"), __moneyLine(nil, cost), CreateFrame("Button", nil, cost)
`;

it("bank panel: its border and shadow faded for one well behind the grid, the sort button on a control tile and the prompts in the theme", () => {
  const addon = loggedIn(BANK_ENV + PANEL_ART);
  addon.eval("BankFrame:Show()");
  const out = addon.eval(`local p, well = BankPanel, ns.FrameState("vgBankWell")[BankPanel]
    local prompt, cost = p.Prompts[2], p.Prompts[2].TabCostFrame
    return { __faded(p.NineSlice), __faded(p.EdgeShadows), well ~= nil and __sunk(well), well and well:GetFrameLevel() == p:GetFrameLevel(),
      well and select(2, well:GetPointByName("TOPLEFT")) == p.NineSlice, __faded(p.Prompts[1]) and __faded(prompt), __themed(p.Prompts[1].Title),
      __themed(cost.TabCost) and __themed(cost.MoneyDisplay.GoldButton.Text), select("#", p.AutoSortButton:GetRegions()) > 0, #ns.errors }`);
  expect(out, "border and shadow faded, one well at the panel's level where the border was, both prompts' art faded and titles themed, the cost line themed, no errors").toEqual([true, true, true, true, true, true, true, true, true, 0]);
  // How many frames the theme has painted.
  const painted = () => addon.eval("return ns.Theme.PaintedCount()");
  const before = painted();
  addon.eval("BankFrame:Hide() BankFrame:Show()");
  expect(painted(), "showing it again paints nothing twice").toBe(before);
});
