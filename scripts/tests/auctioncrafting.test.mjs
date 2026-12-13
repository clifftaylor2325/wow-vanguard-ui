// auctioncrafting: the Auction helper's crafting costs (Modules/AuctionCrafting.lua): beside the
// game's profession window, the recipe on display priced from the auction prices, and Add
// reagents, at the TEST-ONLY profession window of the headless client.

import { expect, it } from "vitest";
import { RETAIL_CLIENT } from "../lib/lua-harness.mjs";
import { CLICK_LUA, chatHas, isTok, loggedIn } from "./helpers.mjs";

// TEST-ONLY: a wall clock, items, and recipes. 100 makes a TEST-ONLY bag from 3 Linen Cloth and a
// thread (plus slots left out: an optional reagent, a currency, a hidden count); 101 is an enchant
// (nothing made, one TEST-ONLY dust); 102 makes 1 to 3 TEST-ONLY bandages from a Linen Cloth.
const CRAFT_ENV = `
  __now = 1790000000
  time = function() return __now end
  local items = __wfgWorld.items
  items[2320] = { name = "TEST-ONLY Coarse Thread", icon = "TEST-ONLY-THREAD" }
  items[4238] = { name = "TEST-ONLY Linen Bag", icon = "TEST-ONLY-BAG" }
  items[10940] = { name = "TEST-ONLY Strange Dust", icon = "TEST-ONLY-DUST" }
  items[1251] = { name = "TEST-ONLY Bandage" }
  local function slot(id, qty, kind) return { reagents = { { itemID = id } }, quantityRequired = qty, reagentType = kind or 1 } end
  __wfgWorld.recipes = {
    [100] = { recipeID = 100, name = "TEST-ONLY Linen Bag", outputItemID = 4238, quantityMin = 1, quantityMax = 1,
      reagentSlotSchematics = { slot(2589, 3), slot(2320, 1), slot(9999, 1, 0), { reagents = { { currencyID = 7 } }, quantityRequired = 1, reagentType = 1 },
        slot(2592, __wfgWorld.secret(2)) } },
    [101] = { recipeID = 101, name = "TEST-ONLY Enchant Bracer", quantityMin = 1, quantityMax = 1, reagentSlotSchematics = { slot(10940, 2) } },
    [103] = { recipeID = 103, name = "TEST-ONLY Ten Reagents", reagentSlotSchematics = { slot(2589, 1), slot(2589, 1), slot(2589, 1), slot(2589, 1), slot(2589, 1), slot(2589, 1), slot(2589, 1), slot(2589, 1), slot(2589, 1), slot(2589, 1) } },
    [102] = { recipeID = 102, name = "TEST-ONLY Bandage", outputItemID = 1251, quantityMin = 1, quantityMax = 3, reagentSlotSchematics = { slot(2589, 1) } },
  }
  function __price(id, copper) ns.AuctionPrices.Record(id, copper, __now) end
`;

const CR = "ns.GetModule('AuctionHelper').Crafting";

// A logged-in warrior (no class reagents) with Linen Cloth at 10c and the bag at 5s.
function crafter(extra = "", opts) {
  const addon = loggedIn(CRAFT_ENV + extra, opts);
  addon.world.setUnit("player", { class: "WARRIOR", level: 60 });
  addon.eval("__price(2589, 10) __price(4238, 500)");
  return addon;
}

// The panel as the player sees it: [shown, title, reagent rows as [name, count, cost], totals as [label, value]].
const panel = (addon) => addon.eval(`local f = Vanguard_CraftingPanel
  if not f then return false end
  local rows, lines = {}, {}
  for _, r in ipairs(f.rows) do if r:IsShown() then rows[#rows + 1] = { r.name:GetText(), r.qty:GetText(), r.price:GetText() } end end
  for i, l in ipairs(f.lines) do lines[i] = { l.label:GetText(), l.value:GetText() } end
  return { f:IsVisible(), f.title:GetText(), rows, lines }`);

// A total line's value colour is the token `name`.
const lineIs = (addon, i, name) => isTok(addon, addon.eval(`return Vanguard_CraftingPanel.lines[${i}].value.__textColor`), name);

it("beside the profession window, a recipe's reagents, what they cost, what it sells for and the profit", () => {
  const addon = crafter();
  addon.world.openProfession(100);
  expect(panel(addon), "the thread has no price yet: the cost is at least, and no profit").toEqual([true, "TEST-ONLY Linen Bag",
    [["Linen Cloth", "x 3", "30c"], ["TEST-ONLY Coarse Thread", "x 1", "no price"]],
    [["Reagents", "at least 30c"], ["Sells for", "5s 0c"], ["Profit", "needs every price"], ["Cheapest next point", "none known"]]]);
  expect([lineIs(addon, 1, "muted"), lineIs(addon, 2, "gold"), lineIs(addon, 3, "muted")], "what's missing in muted").toEqual([true, true, true]);
  addon.eval("__price(2320, 20)");
  addon.update(0);
  expect(panel(addon)[3], "a new price repaints it").toEqual([["Reagents", "50c"], ["Sells for", "5s 0c"], ["Profit", "4s 50c"], ["Cheapest next point", "none known"]]);
  expect(lineIs(addon, 3, "good"), "a profit in green").toBe(true);
  const [p, w] = [addon.frame("Vanguard_CraftingPanel").rect, addon.frame("ProfessionsFrame").rect];
  // H66-f-6: the window's panel reaches 12 past it (GW.Skin), so the panel's top is level with that panel's top.
  expect(addon.eval("return { Vanguard_CraftingPanel.add:GetHeight(), Vanguard_CraftingPanel.crafts:GetHeight() }"), "H66-f-7: Add reagents is as tall as the Crafts box").toEqual([20, 20]);
  expect([p.left - w.right, p.top, p.width], "right of the window, past its side tabs, from the top of its panel").toEqual([52, w.top + 12, 280]);
});

it("a recipe with more reagents than the panel's first rows shows a row for each, and the totals agree", () => {
  const addon = crafter();
  addon.world.openProfession(103);
  const shown = panel(addon);
  expect([shown[2].length, shown[3][0]], "ten rows of Linen Cloth, and ten of them in the total").toEqual([10, ["Reagents", "1s 0c"]]);
  addon.world.openProfession(102);
  expect(panel(addon)[2].length, "a smaller recipe hides the extra rows again").toBe(1);
});
it("the panel is a card: its heading is the card title in its corner, its padding the HUD card's gap, its controls on the control scale", () => {
  const addon = crafter();
  addon.world.openProfession(100);
  const [heading, gap, tight, buttonH, controlH] = addon.eval("local T = ns.Theme return { T.RoleSize('heading'), T.SPACE.gap, T.SPACE.tight, T.BUTTON_H, T.CONTROL_H }");
  const t = addon.frame("Vanguard_CraftingPanel.title");
  expect([t.text, t.font.size, isTok(addon, t.textColor, "text")], "the recipe's name in the heading role and the text colour").toEqual(["TEST-ONLY Linen Bag", heading, true]);
  const at = addon.eval(`local f = Vanguard_CraftingPanel local t = f.title
    return { t:GetLeft() - f:GetLeft(), f:GetTop() - t:GetTop(), t:GetWidth(), f.add:GetHeight(), f.crafts:GetHeight(), f:GetRight() - f.add:GetRight(), f.add:GetBottom() - f:GetBottom(),
      f.crafts:GetLeft() - f.craftsLabel:GetRight(), f.add:GetLeft() - f.crafts:GetRight(), f.lines[4].label:GetBottom() - f.add:GetTop(), f.rows[1]:GetHeight(), ${CR}.PAD }`);
  expect(at.slice(0, 7), "the title at the corner (T.SPACE.gap in, one line the panel's width less the padding), the button and the box on the control scale (H66-f-7: both T.CONTROL_H), the button a gap from the corner").toEqual([gap, gap, 280 - 2 * gap, controlH, controlH, gap, gap]);
  expect(at.slice(7, 9), "the label T.SPACE.tight left of the box, the box a gap left of the button").toEqual([tight, gap]);
  expect([at[9] >= gap, at[10], at[11]], "the totals end a gap above the button; reagent rows as tall as the shop's; the padding the gap").toEqual([true, addon.eval("return ns.GetModule('AuctionHelper').ROW_H"), gap]);
});
it("another recipe repaints it: an enchant sells nothing, a recipe that makes several sells their average, a loss is red", () => {
  const addon = crafter("", {});
  addon.world.openProfession(101);
  expect(panel(addon).slice(2), "an enchant: its dust unpriced, nothing to sell").toEqual([[["TEST-ONLY Strange Dust", "x 2", "no price"]],
    [["Reagents", "at least 0c"], ["Sells for", "nothing to sell"], ["Profit", "needs every price"], ["Cheapest next point", "none known"]]]);
  addon.eval("__price(1251, 4)");
  addon.world.selectRecipe(102);
  expect(panel(addon)[3], "1 to 3 made: 2 at 4c, less 10c of linen").toEqual([["Reagents", "10c"], ["Sells for", "8c"], ["Profit", "-2c"], ["Cheapest next point", "none known"]]);
  expect(lineIs(addon, 3, "bad"), "a loss in red").toBe(true);
  addon.world.selectRecipe(999);
  expect(addon.frame("Vanguard_CraftingPanel").visible, "a recipe the client has no schematic for: hidden").toBe(false);
  addon.world.selectRecipe(100);
  addon.eval("ProfessionsFrame.CraftingPage.SchematicForm:Hide()");
  expect(addon.frame("Vanguard_CraftingPanel").visible, "another tab: hidden with the recipe form").toBe(false);
  addon.eval("ProfessionsFrame.CraftingPage.SchematicForm:Show()");
  expect(addon.frame("Vanguard_CraftingPanel").visible, "back: shown again").toBe(true);
  addon.world.closeProfession();
  expect(addon.frame("Vanguard_CraftingPanel").visible, "the window closed: hidden").toBe(false);
  addon.eval("ns.Settings('AuctionHelper').crafting = false");
  addon.world.openProfession(100);
  expect(addon.frame("Vanguard_CraftingPanel").visible, "switched off: not shown").toBe(false);
  addon.eval("ns.AuctionPrices.Record(2589, 9, __now)");
  addon.update(0);
  expect(addon.eval("return #ns.errors"), "no errors").toBe(0);
});

it("Add reagents keeps the reagents for the crafts typed in stock and makes the Restock list", () => {
  const addon = crafter();
  addon.slash("stock 2589 40");
  addon.world.openProfession(100);
  addon.type("Vanguard_CraftingPanel.crafts", "5");
  addon.click("Vanguard_CraftingPanel.add");
  expect(addon.eval("local s = VanguardCharDB.stockList return { s[2589], s[2320], s[9999] or false }"), "the larger count stays; optional reagents aren't added").toEqual([40, 5, false]);
  expect(chatHas(addon, /Keep stocked for 5 x TEST-ONLY Linen Bag: Linen Cloth x40, TEST-ONLY Coarse Thread x5\./), "chat says so").toBe(true);
  expect(addon.eval("local out = {} for i, e in ipairs(VanguardDB.ah.lists.Restock) do out[i] = { e.term, e.want } end return out"), "what's short is on the Restock list").toEqual([[2320, 5], [2589, 40]]);
  addon.type("Vanguard_CraftingPanel.crafts", "lots");
  addon.click("Vanguard_CraftingPanel.add");
  expect(chatHas(addon, /Keep stocked for 1 x TEST-ONLY Linen Bag/), "anything but a number: one craft").toBe(true);
  addon.type("Vanguard_CraftingPanel.crafts", "1e999");
  addon.click("Vanguard_CraftingPanel.add");
  expect(addon.eval("return VanguardCharDB.stockList[2320]"), "infinity: the 999-craft cap").toBe(999);
  const noErrands = crafter("", { savedVariables: "VanguardDB.profiles = { Default = { modules = { Errands = false } } }" });
  noErrands.world.openProfession(100);
  noErrands.click("Vanguard_CraftingPanel.add");
  expect(chatHas(noErrands, /Keep stocked is part of Errands, which is off/), "Errands off: said, nothing kept").toBe(true);
});

it("Add reagents on Retail takes off what the other quality ranks hold and says so when nothing is left to raise (H46-9-2)", () => {
  // live Blizzard_APIDocumentationGenerated/TradeSkillUITypesDocumentation.lua CraftingReagentSlotSchematic.reagents: one CraftingReagent per quality rank of the slot.
  const addon = crafter(`
    __wfgWorld.items[9001] = { name = "TEST-ONLY Ore rank 1" } __wfgWorld.items[9002] = { name = "TEST-ONLY Ore rank 2" }
    __wfgWorld.recipes[104] = { recipeID = 104, name = "TEST-ONLY Bar", outputItemID = 4238, quantityMin = 1, quantityMax = 1,
      reagentSlotSchematics = { { reagents = { { itemID = 9001 }, { itemID = 9002 } }, quantityRequired = 3, reagentType = 1 } } }
    C_Item.GetItemCount = function(id) return id == 9002 and 3 or 0 end`, { client: RETAIL_CLIENT });
  addon.world.openProfession(104);
  addon.click("Vanguard_CraftingPanel.add");
  expect(addon.eval("return VanguardCharDB.stockList[9001] or false"), "three of rank 2 cover the craft: nothing kept for rank 1").toBe(false);
  expect(chatHas(addon, /You have every reagent\./), "chat says so, not an empty list").toBe(true);
  expect(addon.eval("return (VanguardDB.ah.lists or {}).Restock and #VanguardDB.ah.lists.Restock or 0"), "nothing to restock").toBe(0);
  addon.eval("C_Item.GetItemCount = function(id) return id == 9002 and 1 or 0 end");
  addon.click("Vanguard_CraftingPanel.add");
  expect(addon.eval("return VanguardCharDB.stockList[9001]"), "one of rank 2 held: two more of rank 1").toBe(2);
});

it("only post-hooks: the window's fields stay the game's; the helper off hooks nothing; no client schematic API is fine", () => {
  // A frame's fields as text, but for the hooked Init, the recipe the game's own Init keeps, the
  // marks the Windows module leaves on a window it skins and makes movable, and the test client's own mouse
  // switches (a hooked mouse script turns the mouse on, as in the client, where no field is written).
  const keys = `local skip = { Init = true, currentRecipeInfo = true, vgWindow = true, __mouse = true, __mouseClick = true, __mouseMotion = true }
    local function keys(t) local out = {} for k, v in pairs(t) do if not skip[k] then out[#out + 1] = tostring(k) .. "=" .. tostring(v) end end table.sort(out) return table.concat(out, ",") end`;
  const addon = crafter(`__wfgWorld.openProfession() ${keys}
    __before = { keys(ProfessionsFrame), keys(ProfessionsFrame.CraftingPage), keys(ProfessionsFrame.CraftingPage.SchematicForm) }`);
  addon.world.openProfession(100);
  addon.eval("__price(2320, 1)");
  addon.update(0);
  const same = addon.eval(`${keys} local f = ProfessionsFrame
    return { keys(f) == __before[1], keys(f.CraftingPage) == __before[2], keys(f.CraftingPage.SchematicForm) == __before[3] }`);
  expect([panel(addon)[0], same], "shown, and nothing of the game's changed but the post-hook").toEqual([true, [true, true, true]]);
  const off = crafter("", { savedVariables: "VanguardDB.profiles = { Default = { modules = { AuctionHelper = false } } }" });
  off.world.openProfession(100);
  expect(off.eval("return Vanguard_CraftingPanel == nil"), "the helper off: no panel").toBe(true);
  const old = crafter("C_TradeSkillUI.GetRecipeSchematic = nil");
  old.world.openProfession(100);
  expect([old.eval("return Vanguard_CraftingPanel == nil"), old.eval("return #ns.errors")], "no schematic API: no panel, no error").toEqual([true, 0]);
  const late = crafter("__wfgWorld.openProfession() ns.GetModule('AuctionHelper').Crafting.hooked = nil");
  expect(late.eval(`return ${CR}.hooked`), "loaded before login: hooked when a profession opens").toBe(null);
  late.world.openProfession(100);
  expect(panel(late)[0], "hooked at TRADE_SKILL_SHOW").toBe(true);
});

it("the options have the switch", () => {
  const addon = crafter();
  addon.eval('ns.Options.Show("town")');
  expect(addon.find("^Crafting costs and profit").text, "under Auction house").toMatch(/^Crafting costs/);
});

it("the panel goes left of the profession window when the screen has no room at the right and the left has", () => {
  // The panel's left and right edges and the window's, on a w x h canvas, with the window's left edge at x (16, the default, when not given).
  const edges = (w, x) => {
    const addon = crafter(`__wfgStub.setScreen(${w}, 768)`);
    addon.world.openProfession(100);
    if (x) addon.eval(`ProfessionsFrame:ClearAllPoints() ProfessionsFrame:SetPoint("TOPLEFT", UIParent, "TOPLEFT", ${x}, -116) ${CR}.Paint()`);
    const [p, win] = [addon.frame("Vanguard_CraftingPanel").rect, addon.frame("ProfessionsFrame").rect];
    return { gapRight: p.left - win.right, gapLeft: win.left - (p.left + p.width), right: p.left + p.width };
  };
  expect(edges(1365).gapRight, "room at the right: past the side tabs, as always").toBe(52);
  expect(edges(1024).gapRight, "the narrowest canvas the right side still fits (1021)").toBe(52);
  const left = edges(1229, 450);
  expect([left.gapLeft, left.right <= 450], "no room at the right, room at the left: clear of the window panel's left edge (12 out), a gap off it (H66-f-6)").toEqual([20, true]);
  expect(edges(1229, 450).gapRight, "and it is not also at the right").toBeLessThan(0);
  const none = edges(835);
  expect([none.gapRight, none.gapLeft < 0], "no room on either side (the window is at the screen's left edge): at the right, the screen's clamp keeps it on").toEqual([52, true]);
  const back = crafter("__wfgStub.setScreen(1229, 768)");
  back.world.openProfession(100);
  back.eval(`ProfessionsFrame:ClearAllPoints() ProfessionsFrame:SetPoint("TOPLEFT", UIParent, "TOPLEFT", 450, -116) ${CR}.Paint() ProfessionsFrame:ClearAllPoints() ProfessionsFrame:SetPoint("TOPLEFT", UIParent, "TOPLEFT", 16, -116) ${CR}.Paint()`);
  const [p, w] = [back.frame("Vanguard_CraftingPanel").rect, back.frame("ProfessionsFrame").rect];
  expect(p.left - w.right, "the window moved back: the panel returns to the right").toBe(52);
});

it("H46-31-202 the Crafting costs switch in the options hides and shows the panel at once", () => {
  const addon = crafter(CLICK_LUA);
  addon.world.openProfession(100);
  addon.eval('ns.Options.Show("town")');
  addon.eval('__click("Crafting costs and profit")');
  expect(addon.eval("return Vanguard_CraftingPanel:IsVisible()"), "switched off: the panel hides").toBe(false);
  addon.eval('__click("Crafting costs and profit")');
  expect(addon.eval("return Vanguard_CraftingPanel:IsVisible()"), "switched on: it shows again for the recipe open").toBe(true);
});

it("H46-31-203 a reagent the client names after the panel was painted gets its name and icon", () => {
  const addon = crafter("__wfgWorld.recipes[100].reagentSlotSchematics[2] = { reagents = { { itemID = 7777 } }, quantityRequired = 2, reagentType = 1 }");
  addon.world.openProfession(100);
  // The second reagent row: [name, icon].
  const look = () => addon.eval("return { Vanguard_CraftingPanel.rows[2].name:GetText(), Vanguard_CraftingPanel.rows[2].icon:GetTexture() }");
  // How many times the panel was painted since it was counted.
  const paints = () => addon.eval("return __paints");
  addon.update(0.5);
  expect(look()[0], "not known yet").toBe("item 7777");
  addon.eval(`__paints, __paint = 0, ${CR}.Paint ${CR}.Paint = function() __paints = __paints + 1 return __paint() end`);
  // GET_ITEM_INFO_RECEIVED carries itemID and success: forever/Interface/AddOns/Blizzard_APIDocumentationGenerated/
  // ItemDocumentation.lua:1815-1820.
  addon.fire("GET_ITEM_INFO_RECEIVED", 5555, true);
  addon.fire("GET_ITEM_INFO_RECEIVED", 7777, false);
  addon.update(0.5);
  expect(paints(), "an item the recipe does not use, or a failed lookup, repaints nothing").toBe(0);
  addon.eval('__wfgWorld.items[7777] = { name = "TEST-ONLY Late Reagent", icon = "TEST-ONLY-LATE" }');
  addon.fire("GET_ITEM_INFO_RECEIVED", 7777, true);
  addon.fire("GET_ITEM_INFO_RECEIVED", 4238, true);
  addon.update(0.5);
  expect([paints(), look()], "the reagent and the product: one paint, the reagent named").toEqual([1, ["TEST-ONLY Late Reagent", "TEST-ONLY-LATE"]]);
});

// H57-65: a plain frame takes no mouse in the game, so a click on an empty part of the window reached the world behind it;
// the game's own windows opt in (/home/user/blizz/{forever,live}/Interface/AddOns/Blizzard_UIPanels_Game/*/QuestFrame.xml QuestFrame
// and Blizzard_MailFrame/MailFrame.xml MailFrame: enableMouse="true").
it("H57-65 the crafting cost panel takes the mouse, so a click on a gap does not reach the world behind", () => {
  const addon = crafter();
  addon.world.openProfession(100);
  expect(addon.eval("return Vanguard_CraftingPanel:IsMouseClickEnabled()")).toBe(true);
});

// TEST-ONLY recipe info as C_TradeSkillUI.GetRecipeInfo gives it: the bag orange (2 skill-ups), the bandage yellow, the
// enchant grey, and the ten-reagent recipe green.
const SKILL_UPS = `__wfgWorld.recipeInfo = {
  [100] = { recipeID = 100, canSkillUp = true, relativeDifficulty = 0, numSkillUps = 2 },
  [101] = { recipeID = 101, canSkillUp = false, relativeDifficulty = 3 },
  [102] = { recipeID = 102, canSkillUp = true, relativeDifficulty = 1 },
  [103] = { recipeID = 103, canSkillUp = true, relativeDifficulty = 2 },
}`;

// The cheapest next point's line hover: its tooltip lines.
const nextTip = (addon) => addon.eval(`local hit = Vanguard_CraftingPanel.lines[4].hit hit.__scripts.OnEnter(hit)
  local out = {} for i, l in ipairs(GameTooltip.__lines or {}) do out[i] = l.text end hit.__scripts.OnLeave(hit) return out`);

it("the cheapest next point: the known recipe that raises your skill for least a point, from its colour, and a click queues it", () => {
  const addon = crafter(SKILL_UPS, { savedVariables: "VanguardDB.profiles = { Default = { CraftQueue = { on = true } } }" });
  addon.eval("__price(2320, 20) __price(2592, 1) __price(10940, 1)");
  addon.world.openProfession(100);
  expect(addon.eval("local p = ns.GetModule('CraftQueue').NextPoint() return { p.id, p.name, p.cost }"), "the bandage: 10c a craft, 0.75 a point").toEqual([102, "TEST-ONLY Bandage", 13]);
  expect(panel(addon)[3][3], "the line").toEqual(["Cheapest next point", "~13c"]);
  expect(nextTip(addon).slice(-3), "the recipe, the estimate, the click").toEqual(["TEST-ONLY Bandage: ~13c a point", "An estimate: the game gives only the recipe's colour.", "Click: queue it"]);
  addon.eval("Vanguard_CraftingPanel.lines[4].hit.__scripts.OnClick()");
  expect(addon.eval("local q = ns.GetModule('CraftQueue').Mine().queue return { q[1].id, q[1].n }"), "one bandage queued").toEqual([102, 1]);
  addon.eval("__wfgWorld.recipeInfo[102] = nil __wfgWorld.recipeInfo[100].numSkillUps = __wfgWorld.secret(2)");
  expect(addon.eval("local p = ns.GetModule('CraftQueue').NextPoint() return { p.id, p.cost }"), "the bag at one point a craft (its count hidden): 50c, beating ten linen at a quarter point").toEqual([100, 50]);
});

it("the cheapest next point says none is known when no priced recipe can raise your skill, and a click then does nothing", () => {
  const addon = crafter();
  addon.world.openProfession(100);
  expect(nextTip(addon).slice(-1), "why, and no click").toEqual(["No recipe you know can raise your skill at your prices."]);
  addon.eval("Vanguard_CraftingPanel.lines[4].hit.__scripts.OnClick()");
  expect(addon.eval("return #ns.GetModule('CraftQueue').Mine().queue"), "nothing queued").toBe(0);
  addon.eval(SKILL_UPS + " __wfgWorld.recipeInfo[102].relativeDifficulty = __wfgWorld.secret(1)");
  expect(addon.eval("local p = ns.GetModule('CraftQueue').NextPoint() return { p.id, p.cost }"), "a hidden colour and an unpriced bag left out: ten linen at a quarter point").toEqual([103, 400]);
  addon.eval("__wfgWorld.recipeInfo[103].learned = false");
  expect(addon.eval("return ns.GetModule('CraftQueue').NextPoint() == nil"), "a recipe the client says you haven't learned is left out").toBe(true);
});
