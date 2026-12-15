// bagsections: Vanguard's real Lua in the TEST-ONLY headless client (scripts/lib/lua-harness.mjs).

import { expect, it } from "vitest";
import { RETAIL_CLIENT, createAddon } from "../lib/lua-harness.mjs";
import { BAG_FRAME, CLICK_LUA, ITEMS_ENV, SETUP_DONE, UI_ENV, borderOf, cardOfSlot, cardTitles as headers, clickTitle, isTok, loggedIn, setCombat } from "./helpers.mjs";

const BAG_ENV = ITEMS_ENV + BAG_FRAME;

// TEST-ONLY items of each section, by section key.
const KIND_ITEM = { quest: 90003, equipment: 90001, consumables: 159, trade: 2589, other: 6948, junk: 90002 };
// TEST-ONLY bags 0 to 4 of the given sizes, filled in order with so many items of each kind ({ trade: 20, ... }); the rest empty.
const fill = (sizes, counts) => {
  const ids = Object.entries(counts).flatMap(([kind, n]) => Array(n).fill(KIND_ITEM[kind]));
  return `__wfgWorld.bagSizes = { [0] = ${sizes.join(", ")} }
    local ids, i = { ${ids.join(", ")} }, 0
    for bag = 0, 4 do __wfgWorld.bags[bag] = {} for slot = 1, __wfgWorld.bagSizes[bag] do i = i + 1 __wfgWorld.bags[bag][slot] = ids[i] and { itemID = ids[i] } end end`;
};
// A bag of these sizes and contents, logged in and opened.
const openFilled = (sizes, counts, extra = "") => {
  const addon = loggedIn([ITEMS_ENV, fill(sizes, counts), extra, BAG_FRAME].join("\n"));
  addon.eval("__openBag()");
  return addon;
};

// The padding Vanguard keeps inside the bag window.
const PAD = 12;
// The room the Filter and Groups buttons take on the search row: their widths (each fits its label) and a 6 px gap after each.
const tools = (addon) => addon.eval(`local t = ns.GetModule("Bags").tools return t.filter:GetWidth() + t.groups:GetWidth() + 12`);
// How far inside the bag window each shown card, the search box, Sort and the money line lie, at the least:
// { left, right, top, bottom } in px (a card's slots sit inside it).
const insets = (addon) => addon.eval(`local f, BG = ContainerFrameCombinedBags, ns.GetModule("Bags")
  local list = { BagItemSearchBox, BG.sort, f.MoneyFrame }
  for _, card in pairs(BG.cards) do if card:IsShown() then list[#list + 1] = card end end
  local m = { left = 1e9, right = 1e9, top = 1e9, bottom = 1e9 }
  for _, w in ipairs(list) do
    m.left, m.right = math.min(m.left, w:GetLeft() - f:GetLeft()), math.min(m.right, f:GetRight() - w:GetRight())
    m.top, m.bottom = math.min(m.top, f:GetTop() - w:GetTop()), math.min(m.bottom, w:GetBottom() - f:GetBottom())
  end
  return m`);
// Where a slot sits: [px from the bag window's left, px down from its top].
const spot = (addon, slot) => addon.eval(`local f, b = ContainerFrameCombinedBags, __slots.${slot}
  return { b:GetLeft() - f:GetLeft(), f:GetTop() - b:GetTop() }`);

// The bag window's height.
const height = (addon) => addon.eval("return ContainerFrameCombinedBags:GetHeight()");

// The cards' titles, left column first (what you reach for), each column top to bottom.
const LABELS = ["Quest items", "Equipment", "Consumables", "Trade goods", "Other", "Junk", "Free space"];
// Counts the module's layouts (BG.Place calls) from now on; returns a reader that resets the count.
const countLayouts = (addon) => {
  addon.eval(`__places = 0 local BG = ns.GetModule("Bags") local place = BG.Place
    BG.Place = function(...) __places = __places + 1 return place(...) end`);
  return () => addon.eval("local n = __places __places = 0 return n");
};

// The combined bag's sections as the module groups them now: [label, slots] each, in order.
const sections = (addon) => addon.eval(`local out = {}
  for _, s in ipairs((ns.GetModule("Bags").Group(ContainerFrameCombinedBags.Items))) do out[#out + 1] = { s.label, #s.buttons } end
  return out`);

it("the combined bag in cards: a special bag's free slots get their own card under Free space, as only its kind of item goes there", () => {
  const addon = loggedIn(BAG_ENV);
  addon.eval("__wfgWorld.bagFamilies[1] = 32 __openBag()");
  expect(sections(addon).slice(-2), "the backpack's free slot under Free space, the herb bag's four under their own").toEqual([["Free space", 1], ["Free: herb bag", 4]]);
  expect(headers(addon).slice(-2), "both cards at the foot of the right column").toEqual(["Free space", "Free: herb bag"]);
  expect([cardOfSlot(addon, "b1s1"), addon.eval("return ns.GetModule('Bags').headers['empty:herb bag'].count:GetText()")], "the herb bag's first slot is its tile; the count says four").toEqual(["Free: herb bag", "4"]);
});

it("the combined bag in cards: with the general bags full only the special bags' free slots show, each kind by name", () => {
  const addon = openFilled([4, 2, 2, 2, 0], { trade: 4 }, "__wfgWorld.bagFamilies[1], __wfgWorld.bagFamilies[2], __wfgWorld.bagFamilies[3] = 1, 32, 4096");
  const want = [["Trade goods", 4], ["Free: herb bag", 2], ["Free: quiver", 2], ["Free: special bag", 2]];
  expect(sections(addon), "no plain Free space card; a family Vanguard has no name for reads special bag").toEqual(want);
});

it("the combined bag in cards: Free space shows one empty slot to drop on, its fold all of them, the locked slot last", () => {
  const addon = loggedIn(BAG_ENV);
  addon.eval("__slots.b0s8.IsExtended = function() return true end __openBag()");
  expect(["b1s1", "b1s2", "b0s8"].map((s) => cardOfSlot(addon, s)), "the first free slot is the tile; the rest wait").toEqual(["Free space", null, null]);
  expect(addon.eval("local h = ns.GetModule('Bags').headers.empty return { h.count:GetText(), h.collapsed }"), "the count says five; the chevron says there is more").toEqual(["5", true]);
  clickTitle(addon, "empty");
  const empties = ["b1s1", "b1s2", "b1s3", "b1s4", "b0s8"].map((s) => spot(addon, s));
  expect(empties, "unfolded: bag 1's free slots first, the locked slot last, in one row").toEqual([[295, 354], [337, 354], [379, 354], [421, 354], [463, 354]]);
  clickTitle(addon, "empty");
  expect(cardOfSlot(addon, "b1s2"), "folded again: one tile").toBeNull();
});

it("the combined bag in cards: what you reach for in the left column, the bulk and free space in the right, each kind on its card", () => {
  const addon = loggedIn(BAG_ENV);
  expect(addon.eval("return ns.Settings('Bags').sections"), "sections are on by default").toBe(true);
  addon.eval("__openBag()");
  expect(headers(addon), "every kind present gets its card").toEqual(LABELS);
  const where = Object.fromEntries(["b0s6", "b0s4", "b0s2", "b0s3", "b0s1", "b0s7", "b0s5", "b0s8", "b1s1"].map((s) => [s, cardOfSlot(addon, s)]));
  expect(where, "each item on its kind's card; Other holds the Hearthstone and the item not loaded yet; one free tile").toEqual({
    b0s6: "Quest items", b0s4: "Equipment", b0s2: "Consumables", b0s3: "Trade goods", b0s1: "Other", b0s7: "Other", b0s5: "Junk", b0s8: "Free space", b1s1: null,
  });
  expect(["b0s6", "b0s3", "b0s7", "b0s8"].map((s) => spot(addon, s)), "slots a card's padding and title band inside it: the left card at 12 px, the right at 287, rows of cards 8 px apart").toEqual([[20, 105], [295, 105], [337, 188], [295, 354]]);
  const card = addon.eval(`local f, BG = ContainerFrameCombinedBags, ns.GetModule("Bags") local c, h = BG.cards.quest, BG.headers.quest
    return { c:GetLeft() - f:GetLeft(), f:GetTop() - c:GetTop(), c:GetWidth(), c:GetHeight(), h:GetLeft() - c:GetLeft(), h:GetWidth(), h:GetHeight() }`);
  expect(card, "a card: six slots and its padding wide, its title band 8 px in and W.SectionHeader's 18 tall").toEqual([12, 75, 263, 75, 8, 247, 18]);
  expect(addon.eval("local f = ContainerFrameCombinedBags return { f:GetWidth(), f:GetHeight() }"), "the window: two cards and the gaps wide, the taller column high").toEqual([562, 435]);
  expect(addon.eval("local n = 0 for _, b in ipairs(ContainerFrameCombinedBags.Items) do if not b:IsShown() then n = n + 1 end end return n"), "only free space's other four slots are hidden").toBe(4);
});

it("card titles are the card title step with a count; a click folds the card for this character and the bag remembers it", () => {
  const addon = loggedIn(BAG_ENV);
  addon.eval("__openBag()");
  const quest = addon.texts("Quest items")[0];
  expect([quest.font.size, isTok(addon, quest.textColor, "text")], "the card title step, in the text colour").toEqual([addon.eval("return ns.Theme.RoleSize('cardTitle')"), true]);
  expect(addon.eval(`local h = ns.GetModule("Bags").headers.quest return { h.count:GetText(), h.collapsed }`), "its count; open").toEqual(["1", false]);
  clickTitle(addon, "quest");
  expect([cardOfSlot(addon, "b0s6"), addon.eval("return VanguardCharDB.bagFolds.quest"), headers(addon)[0]], "folded: its slot hidden, kept for this character, the title still there").toEqual([null, true, "Quest items"]);
  expect(spot(addon, "b0s4"), "the cards under it move up by its slots").toEqual([20, 147]);
  addon.eval("ContainerFrameCombinedBags:Hide() __openBag()");
  expect(cardOfSlot(addon, "b0s6"), "still folded when the bag opens again").toBeNull();
  clickTitle(addon, "quest");
  expect([cardOfSlot(addon, "b0s6"), addon.eval("return VanguardCharDB.bagFolds.quest")], "unfolded: back, and nothing kept").toEqual(["Quest items", null]);
  addon.slash("accent ff8000");
  expect(isTok(addon, addon.texts("Quest items")[0].textColor, "text"), "a new accent leaves the titles in the text colour").toBe(true);
});

it("bag sections follow what you carry; the same items move nothing", () => {
  const addon = loggedIn(BAG_ENV);
  addon.eval("__openBag()");
  const layouts = countLayouts(addon);
  addon.eval("ContainerFrameCombinedBags:UpdateItems()");
  expect(layouts(), "the game filling the same slots again: nothing moves").toBe(0);
  addon.eval("local bags = __wfgWorld.bags bags[1][1], bags[0][2] = bags[0][2], nil ContainerFrameCombinedBags:UpdateItems()");
  expect([layouts(), cardOfSlot(addon, "b1s1"), cardOfSlot(addon, "b0s2")], "water moved to bag 1: its slot joins Consumables, the old one is the free tile now").toEqual([1, "Consumables", "Free space"]);
  addon.eval('local b = ns.GetModule("Bags").sort b:GetScript("OnClick")(b)');
  expect(addon.eval("return __wfgWorld.sorted"), "Sort still sorts your bags").toBe(true);
  addon.eval("ContainerFrameCombinedBags:Hide()");
  addon.eval("__wfgWorld.bags[0][2] = { itemID = 159 } ContainerFrameCombinedBags:UpdateItems()");
  expect(layouts(), "a closed bag waits for its next opening").toBe(0);
});

it("in combat the sections follow your items at once (the bag's slots are not protected)", () => {
  const addon = loggedIn(BAG_ENV);
  addon.eval("__openBag()");
  setCombat(addon, true);
  addon.eval("local bags = __wfgWorld.bags bags[1][2], bags[0][5] = bags[0][5], nil ContainerFrameCombinedBags:UpdateItems()");
  expect([cardOfSlot(addon, "b1s2"), cardOfSlot(addon, "b0s5")], "the gray item's new slot is on Junk, its old one the free tile").toEqual(["Junk", "Free space"]);
});

it("opened in combat the bag shows its sections, not the game's plain grid", () => {
  const addon = loggedIn(BAG_ENV);
  addon.eval("__openBag()");
  const before = [headers(addon).length, spot(addon, "b0s6"), height(addon)];
  setCombat(addon, true);
  addon.eval("ContainerFrameCombinedBags:Hide() __openBag()");
  expect([headers(addon).length, spot(addon, "b0s6"), height(addon)], "the same sections as out of combat").toEqual(before);
  expect(before, "the cards").toEqual([7, [20, 105], 435]);
});

it("an item the client hasn't loaded yet waits under Other and moves when its info arrives", () => {
  const addon = loggedIn(BAG_ENV);
  addon.eval("__openBag()");
  const layouts = countLayouts(addon);
  addon.fire("ITEM_DATA_LOAD_RESULT", 6948, true);
  expect(layouts(), "another item's info: nothing to do").toBe(0);
  addon.eval("__wfgWorld.items[90999] = { name = 'TEST-ONLY Helm', quality = 3, classID = 4, subClassID = 2 }");
  addon.fire("ITEM_DATA_LOAD_RESULT", 90999, true);
  expect([layouts(), spot(addon, "b0s7"), addon.eval("return ns.GetModule('Bags').pending[90999] == nil")], "it joins Equipment, beside the sword").toEqual([1, [62, 188], true]);
  addon.fire("ITEM_DATA_LOAD_RESULT", 90999, true);
  expect(layouts(), "the same item again: nothing to do").toBe(0);
});

it("quality borders, search dimming and item tooltips still work inside sections", () => {
  const addon = loggedIn(BAG_ENV);
  addon.eval("__openBag()");
  expect(borderOf(addon, "__slots.b0s4"), "the sword's slot is bordered in its quality color").toEqual([0.12, 1, 0, 1]);
  expect(addon.eval("return { __slots.b0s4.ItemContextOverlay:GetAlpha(), __slots.b0s4.IconBorder:GetAlpha() }"), "the search dimming overlay is left alone, the game's border art faded").toEqual([1, 0]);
  addon.hover("__slots.b0s2");
  const lines = addon.eval("local out = {} for i, l in ipairs(GameTooltip.__lines) do out[i] = l.text end return out");
  expect(lines, "the water's tooltip: what the stack sells for, and how many you have").toEqual(["Sells for", "You have 5"]);
});

it("a common (white) item keeps the theme border, an uncommon one and a gray one their quality colour", () => {
  const addon = loggedIn(BAG_ENV);
  addon.eval("__openBag()");
  expect(borderOf(addon, "__slots.b0s6"), "the common letter's slot looks like an empty one, not a white box").toEqual(borderOf(addon, "__slots.b1s1"));
  expect([borderOf(addon, "__slots.b0s4"), borderOf(addon, "__slots.b0s5")], "the sword in green, the gray item in gray").toEqual([[0.12, 1, 0, 1], [0.62, 0.62, 0.62, 1]]);
});

it("a slot emptied after the bag opened gets the theme border back, as the game hides its border with SetShown", () => {
  const addon = loggedIn(BAG_ENV);
  addon.eval("__openBag()");
  addon.eval("__wfgWorld.bags[0][4] = nil ContainerFrameCombinedBags:UpdateItems()");
  expect(borderOf(addon, "__slots.b0s4"), "the emptied slot looks like an empty one").toEqual(borderOf(addon, "__slots.b1s1"));
  expect(borderOf(addon, "__slots.b0s4"), "and no longer the sword's quality color").not.toEqual([0.12, 1, 0, 1]);
});

it("a switch under Bars and bags gives back the plain combined bag at once, and the sections again", () => {
  const addon = loggedIn(BAG_ENV + CLICK_LUA);
  addon.eval("__openBag()");
  addon.slash("");
  addon.eval('__click("Bars and bags")');
  expect(addon.eval('return __click("Combined bag in sections") and VanguardDB.profiles.Default.Bags.sections'), "the switch is on the page").toBe(false);
  expect([headers(addon), spot(addon, "b0s1"), height(addon)], "switched off: the game's grid and height, no headers").toEqual([[], [343, 75], 186]);
  addon.eval("ContainerFrameCombinedBags:UpdateItems() ContainerFrameCombinedBags:Hide() __openBag()");
  expect([headers(addon), spot(addon, "b0s1")], "and it stays plain as the bag fills and opens").toEqual([[], [343, 75]]);
  addon.eval('__click("Combined bag in sections")');
  expect([headers(addon).length, spot(addon, "b0s1"), height(addon)], "switched on: cards at once").toEqual([7, [295, 188], 435]);
  addon.eval('ContainerFrameCombinedBags:Hide() __click("Combined bag in sections") __click("Combined bag in sections")');
  expect(addon.eval("return ns.FrameState('vgSections')[ContainerFrameCombinedBags] == nil"), "switched off and on while closed: laid out at the next opening").toBe(true);
});

it("with the game's gamepad interface on the combined bag is the game's plain grid, and the sections return when it is off", () => {
  // Forever's InputUtil.IsGamepadUIEnabled (Blizzard_SharedXML/Mainline/InputUtil.lua:11) is what BG.GamepadUI reads, on every layout.
  const addon = loggedIn(BAG_ENV + "__pad = true InputUtil = { IsGamepadUIEnabled = function() return __pad end }");
  addon.eval("__openBag()");
  expect([headers(addon), spot(addon, "b0s1"), height(addon)], "gamepad on: the game's grid and height, no headers").toEqual([[], [343, 75], 186]);
  addon.eval("ContainerFrameCombinedBags:UpdateItems() ContainerFrameCombinedBags:Hide() __openBag()");
  expect([headers(addon), spot(addon, "b0s1")], "and it stays plain as the bag fills and opens").toEqual([[], [343, 75]]);
  addon.eval("__pad = false ContainerFrameCombinedBags:Hide() __openBag()");
  expect([headers(addon).length, spot(addon, "b0s1"), height(addon)], "gamepad off again: the cards are back").toEqual([7, [295, 188], 435]);
});

it("a client without the bag window's layout calls keeps the plain combined bag", () => {
  const addon = loggedIn(UI_ENV + CLICK_LUA);
  addon.eval("ContainerFrameCombinedBags:Show()");
  addon.slash("");
  addon.eval('__click("Bars and bags") __click("Combined bag in sections")');
  expect([addon.eval("return ns.GetModule('Bags').sectionFrame == nil"), headers(addon)], "no sections, and the switch does nothing").toEqual([true, []]);
  const old = loggedIn(BAG_ENV + "C_Item.GetItemInfoInstant = nil");
  old.eval("__openBag()");
  expect([headers(old), spot(old, "b0s1")], "no instant item info: the game's grid").toEqual([[], [343, 75]]);
  const noColumns = loggedIn(BAG_ENV + "ContainerFrameCombinedBags.GetColumns = nil");
  noColumns.eval("__openBag()");
  expect([headers(noColumns), spot(noColumns, "b0s1")], "a bag window that can't say its columns: the game's grid").toEqual([[], [343, 75]]);
});

// TEST-ONLY bag contents: the owner's bag (backpack and four 10-slot bags,
// trade goods over two rows, Other and Junk side by side) and a full bag (four
// 18-slot bags, every slot taken, three sections over three rows each).
const OWNER_BAG = [[16, 10, 10, 10, 10], { quest: 2, equipment: 8, consumables: 8, trade: 20, other: 1, junk: 5 }];
const FULL_BAG = [[16, 18, 18, 18, 18], { quest: 4, equipment: 22, consumables: 21, trade: 26, other: 6, junk: 9 }];

// How far inside the bag window's right edge the slots end, at the least.
const slotsRight = (addon) => addon.eval(`local f, m = ContainerFrameCombinedBags, 1e9
  for _, b in ipairs(f.Items) do m = math.min(m, f:GetRight() - b:GetRight()) end return m`);

it("the bag's cards, search row and money line sit the padding inside the window, in bags of every size", () => {
  const inside = { left: PAD, right: PAD, top: 37, bottom: PAD };
  const small = loggedIn(BAG_ENV);
  small.eval("__openBag()");
  expect(insets(small), "a small bag: cards and money line 12 px in, Sort 12 px in from the right, the search row under the title").toEqual(inside);
  expect(small.eval("return { ns.GetModule('Bags').PAD, ns.GetModule('Bags').sort:GetHeight(), ns.Theme.SPACE.col, ns.Theme.CONTROL_H }"), "the padding is T.SPACE.col; Sort is an inline control tall (T.CONTROL_H)").toEqual([PAD, 20, PAD, 20]);
  for (const [sizes, counts] of [OWNER_BAG, FULL_BAG]) {
    const addon = openFilled(sizes, counts);
    expect([insets(addon), addon.eval("return ContainerFrameCombinedBags:GetWidth()")], `${sizes.join("+")} slots: two cards of six of the game's slots, the gap and the padding`).toEqual([inside, 562]);
  }
  const wide = openFilled(...OWNER_BAG, "__cols = 12");
  expect([insets(wide), wide.eval("return ContainerFrameCombinedBags:GetWidth()")], "a client with 12 columns: the cards keep six slots a row, the window its width").toEqual([inside, 562]);
  expect(wide.eval("return BagItemSearchBox:GetWidth()"), "the search box starts the padding in and narrows so Sort fits beside it").toBe(562 - PAD - 52 - 6 - tools(wide) - PAD);
  // H66-f-3: the game's search box is 18 tall (Interface/AddOns/Blizzard_UIPanels_Game/Mainline/ContainerFrame.xml BagItemSearchBox); Sort and the tools are T.CONTROL_H.
  expect(wide.eval("return BagItemSearchBox:GetHeight()"), "the search box is as tall as Sort and the tools beside it").toBe(20);
});

// H66-f-2: Interface/AddOns/Blizzard_TokenUI BackpackTokenFrame has a Border of ContainerFrameCurrencyBorderTemplate (gold-edged art).
const TRACKER = (parent) => `local t = CreateFrame("Frame", "BackpackTokenFrame", ${parent})
  t.Border = CreateFrame("Frame", nil, t) t.Border.edge = t.Border:CreateTexture(nil, "ARTWORK")`;
it("H66-f-2 the currency tracker's gold-edged box art is faded in the bag it sits in, and left alone in another frame", () => {
  const own = loggedIn(BAG_ENV + TRACKER("ContainerFrameCombinedBags"));
  own.eval("__openBag()");
  expect(own.eval("return BackpackTokenFrame.Border.edge:GetAlpha()"), "faded, the line rests on the window's panel").toBe(0);
  const other = loggedIn(BAG_ENV + TRACKER("UIParent"));
  other.eval("__openBag()");
  expect(other.eval("return BackpackTokenFrame.Border.edge:GetAlpha()"), "a tracker in another frame is not ours to fade").toBe(1);
  const bare = loggedIn(BAG_ENV + "BackpackTokenFrame = CreateFrame('Frame', nil, ContainerFrameCombinedBags)");
  bare.eval("__openBag()");
  expect(bare.eval("return #ns.errors"), "a tracker with no Border raises nothing").toBe(0);
});

it("cards stand 8 px apart down a column and 12 px across; a title band sits 4 px over its card's slots", () => {
  const addon = openFilled(...OWNER_BAG);
  const gaps = addon.eval(`local BG = ns.GetModule("Bags") local c = BG.cards
    return { c.quest:GetBottom() - c.equipment:GetTop(), c.trade:GetLeft() - c.quest:GetRight(), c.trade:GetBottom() - c.other:GetTop(), BG.headers.trade:GetBottom() - __slots.b1s3:GetTop() }`);
  expect(gaps, "down a column, across, down the right column, title band to slots").toEqual([8, PAD, 8, 4]);
});

it("the bag's search box keeps its magnifier after the skin (SearchBoxTemplate's searchIcon, InputBoxTemplates.xml)", () => {
  const addon = loggedIn(BAG_ENV + "BagItemSearchBox.searchIcon = BagItemSearchBox:CreateTexture(nil, 'OVERLAY')");
  addon.eval("__openBag()");
  expect(addon.eval("return { BagItemSearchBox.searchIcon:GetAlpha(), BagItemSearchBox.searchIcon:IsShown() }"), "magnifier drawn").toEqual([1, true]);
});

// With the gamepad interface on, Forever's ContainerFrameCombinedBagsMixin:SetSearchBoxPoint (Blizzard_UIPanels_Game/Mainline/
// ContainerFrame.lua:3043) anchors the box's TOPRIGHT to the window's too (-12, -37) and gives it no width.
it("with the gamepad layout's second anchor on the search box, Filter, Groups and Sort still end inside the window", () => {
  const stretch = `function ContainerFrameCombinedBags:UpdateSearchBox()
    BagItemSearchBox:SetParent(self) BagItemSearchBox:ClearAllPoints() BagItemSearchBox:SetPoint("TOPLEFT", self, "TOPLEFT", 62, -37)
    BagItemSearchBox:SetPoint("TOPRIGHT", self, "TOPRIGHT", -12, -37) BagItemSearchBox:Show()
  end`;
  const addon = loggedIn(BAG_ENV + stretch);
  addon.eval("__openBag()");
  expect(addon.eval("return ContainerFrameCombinedBags:GetRight() - ns.GetModule('Bags').sort:GetRight()"), "Sort ends the padding inside the right edge").toBe(PAD);
});

it("the window grows to fit; on a 768 px screen at UI scale 1 the game keeps even a full bag on screen", () => {
  const screen = "__wfgStub.setScreen(1365, 768)";
  // The window's height, the game's scale for it, and whether all of it is on the screen.
  const fitted = (addon) => addon.eval("local f = ContainerFrameCombinedBags local s = f:GetScale() return { f:GetHeight(), math.floor(s * 100 + 0.5) / 100, f:GetTop() * s <= 768, f:GetBottom() * s >= 0 }");
  expect(fitted(openFilled(...OWNER_BAG, screen)), "the owner's bag: at full size").toEqual([561, 1, true, true]);
  const tall = [[16, 18, 18, 18, 18], { equipment: 46, consumables: 30, trade: 12 }];
  expect(fitted(openFilled(...tall, screen)), "a bag whose left column runs long: taller than the 683 px above the game's bag offset, so the game draws it a little smaller, all of it on screen").toEqual([731, 0.93, true, true]);
});

it("a sectioned bag too tall for the screen at the game's smallest scale falls back to the game's plain grid (H47-9-102)", () => {
  const big = [[16, 36, 36, 36, 36], { equipment: 80, consumables: 60, trade: 10 }];
  const tall = openFilled(...big, "__wfgStub.setScreen(1365, 768)");
  expect([headers(tall).length, tall.eval("return ContainerFrameCombinedBags:GetHeight()")], "768 px: no headers, the game's own height").toEqual([0, 774]);
  const roomy = openFilled(...big, "__wfgStub.setScreen(1920, 1080)");
  expect(headers(roomy).length, "1080 px: the sections show").toBeGreaterThan(0);
  tall.eval("ContainerFrameCombinedBags:UpdateItems()");
  expect(headers(tall).length, "stays plain as items update").toBe(0);
});

it("the money line keeps the padding when the game puts it back, and sits on the currency tracker when that shows", () => {
  const addon = loggedIn(BAG_ENV + "__token = CreateFrame('Frame', nil, ContainerFrameCombinedBags) __token:SetHeight(17)");
  addon.eval("__openBag()");
  // The tracker's left, right and bottom insets, the money line's height over it and left inset, and the cards' height over the money line.
  const rows = () => addon.eval(`local f = ContainerFrameCombinedBags local m = f.MoneyFrame
    return { __token:GetLeft() - f:GetLeft(), f:GetRight() - __token:GetRight(), __token:GetBottom() - f:GetBottom(), m:GetBottom() - __token:GetTop(), m:GetLeft() - f:GetLeft(), ns.GetModule("Bags").cards.empty:GetBottom() - m:GetTop() }`);
  expect(rows(), "the tracker 12 px in, the money line 3 px over it as the game puts it, the taller column's last card 4 px over that").toEqual([PAD, PAD, PAD, 3, PAD, 4]);
  addon.eval("ContainerFrameCombinedBags:UpdateCurrencyFrames()");
  expect(rows(), "the game anchoring its money line again: the padding again").toEqual([PAD, PAD, PAD, 3, PAD, 4]);
});

it("with sections off the game's plain grid is as it was, and Sort fits beside the search box there too", () => {
  const addon = loggedIn(BAG_ENV, { savedVariables: "VanguardDB.profiles = { Default = { Bags = { sections = false } } }" });
  addon.eval("__openBag()");
  const money = addon.eval("local f = ContainerFrameCombinedBags return { f.MoneyFrame:GetLeft() - f:GetLeft(), f:GetWidth(), f:GetHeight() }");
  expect([headers(addon), spot(addon, "b0s1"), money], "the game's grid, money line, width and height").toEqual([[], [343, 75], [8, 430, 186]]);
  const sort = addon.eval(`local f, s = ContainerFrameCombinedBags, ns.GetModule("Bags").sort return { f:GetRight() - s:GetRight(), BagItemSearchBox:GetWidth() }`);
  expect(sort, "Sort ends 12 px inside the right edge; the search box gives it room").toEqual([PAD, 430 - PAD - 52 - 6 - tools(addon) - PAD]);
});

// TEST-ONLY gamepad bag bar, as Blizzard_MainMenuBarBagButtons builds it on Forever (Camelot
// MainMenuBarBagButtons.xml, Shared GamepadBagBarMixin:OnLoad): parented to the combined bag, its backpack
// button (37 x 37) left showing without a gamepad. In game it shows in the window's top-right corner over
// the search row (Cliff's screenshot); the spot here (5 px in, 19 px down) stands in for that.
const BACKPACK_ENV = `
  GamepadBagBar = CreateFrame("Frame", "GamepadBagBar", ContainerFrameCombinedBags) GamepadBagBar:SetSize(215, 50)
  GamepadBagBar:SetPoint("TOPRIGHT", ContainerFrameCombinedBags, "TOPRIGHT", -5, -19)
  GamepadBagBar.BackpackButton = CreateFrame("Button", "GamepadBackpackButton", GamepadBagBar)
  GamepadBagBar.BackpackButton:SetSize(37, 37) GamepadBagBar.BackpackButton:SetPoint("RIGHT", GamepadBagBar, "RIGHT")
`;

// The search row from left to right: the search box's left inset, the gap to Sort, Sort's width, the gap
// from Sort to the backpack button, and Sort's inset from the window's right edge (px).
const searchRow = (addon) => addon.eval(`local f, s, b = ContainerFrameCombinedBags, ns.GetModule("Bags").sort, GamepadBackpackButton
  return { BagItemSearchBox:GetLeft() - f:GetLeft(), s:GetLeft() - ns.GetModule("Bags").tools.groups:GetRight(), s:GetWidth(), b:GetLeft() - s:GetRight(), f:GetRight() - s:GetRight() }`);

// TEST-ONLY gamepad interface switched on (InputUtil, as the client has it).
const GAMEPAD_ENV = "InputUtil = { IsGamepadUIEnabled = function() return true end }";

it("without a gamepad the game's backpack button in the bag's top-right corner is hidden, so nothing covers Sort", () => {
  const addon = loggedIn(BAG_ENV + BACKPACK_ENV);
  addon.eval("__openBag()");
  expect([addon.eval("return GamepadBackpackButton:IsShown()"), searchRow(addon).slice(-1)[0]], "hidden at login; Sort ends 12 px inside the right edge").toEqual([false, PAD]);
  addon.eval("GamepadBackpackButton:Show() ContainerFrameCombinedBags:Update()");
  expect([addon.eval("return GamepadBackpackButton:IsShown()"), searchRow(addon).slice(-1)[0]], "the game showing it again: hidden again").toEqual([false, PAD]);
  const other = loggedIn(BAG_ENV + BACKPACK_ENV.replace('"GamepadBagBar", ContainerFrameCombinedBags', '"GamepadBagBar", UIParent'));
  other.eval("__openBag()");
  expect(other.eval("return GamepadBackpackButton:IsShown()"), "a bar on another frame: hidden as well (no gamepad)").toBe(false);
});

it("with a gamepad the backpack button stays the game's, and Sort sits beside it where the game places it in the window", () => {
  const addon = loggedIn(GAMEPAD_ENV + BAG_ENV + BACKPACK_ENV);
  addon.eval("__openBag()");
  expect([addon.eval("return GamepadBackpackButton:IsShown()"), searchRow(addon)], "shown; search box 12 px in, Sort 6 px right of it at its full 52 px, the button 6 px right of Sort").toEqual([true, [PAD, 6, 52, 6, 48]]);
  addon.eval("GamepadBackpackButton:Hide() GamepadBackpackButton:Show() ContainerFrameCombinedBags:Update()");
  expect(addon.eval("return GamepadBackpackButton:IsShown()"), "the game showing it: it stays").toBe(true);
  const other = loggedIn(GAMEPAD_ENV + BAG_ENV + BACKPACK_ENV.replace('"GamepadBagBar", ContainerFrameCombinedBags', '"GamepadBagBar", UIParent'));
  other.eval("__openBag()");
  expect([other.eval("return GamepadBackpackButton:IsShown()"), searchRow(other).slice(-1)[0]], "a bar that isn't on the bag window: Sort the padding in").toEqual([true, PAD]);
});

// TEST-ONLY backpack window of separate bags: as the game's ContainerFrameMixin:UpdateSearchBox does for a backpack
// without a gamepad, opening it takes the game's search box and sort button and shows them on it.
const BACKPACK_WINDOW_ENV = `
  local bp = CreateFrame("Frame", "ContainerFrame1", UIParent) bp:Hide() bp:SetSize(200, 200) bp:SetPoint("CENTER")
  function __openBackpack()
    bp:Show()
    BagItemSearchBox:SetParent(bp) BagItemSearchBox:ClearAllPoints() BagItemSearchBox:SetPoint("TOPLEFT", bp, "TOPLEFT", 42, -37) BagItemSearchBox:Show()
    BagItemAutoSortButton:SetParent(bp) BagItemAutoSortButton:SetPoint("TOPRIGHT", bp, "TOPRIGHT", -9, -34) BagItemAutoSortButton:Show()
  end`;

it("with separate bag windows the backpack keeps the game's sort button; on the combined bag it stays hidden (V3-1)", () => {
  const addon = loggedIn(BAG_ENV + BACKPACK_WINDOW_ENV, { savedVariables: "VanguardDB.profiles = { Default = { Bags = { combined = false } } }" });
  addon.eval("__openBackpack()");
  expect(addon.eval("return { BagItemAutoSortButton:IsShown(), BagItemAutoSortButton:GetParent() == ContainerFrame1 }"), "the backpack's own sort button shows, where the game put it").toEqual([true, true]);
  addon.eval("ContainerFrame1:Hide() __openBag()");
  expect(addon.eval("return BagItemAutoSortButton:IsShown()"), "the combined bag taking the button: hidden, Vanguard's Sort takes its place").toBe(false);
  addon.eval("ContainerFrameCombinedBags:Hide() __openBackpack()");
  expect(addon.eval("return BagItemAutoSortButton:IsShown()"), "back to separate bags without a reload: the game's button again").toBe(true);
});

it("the combined bag's money line takes the theme font and its gold coin box becomes a flat inset, each time the bag is shown", () => {
  const addon = loggedIn(BAG_ENV);
  addon.eval("__openBag()");
  addon.eval(`local m = ContainerFrameCombinedBags.MoneyFrame
    for _, key in ipairs({ "GoldButton", "SilverButton", "CopperButton" }) do
      m[key] = CreateFrame("Button", nil, m) m[key].Text = m[key]:CreateFontString(nil, "ARTWORK") m[key].Text:SetFont("TEST-ONLY-GAME", 12, "")
    end
    m.Border = CreateFrame("Frame", nil, m) m.Border:CreateTexture():SetTexture("TEST-ONLY-ART")
    ContainerFrameCombinedBags:Hide() ContainerFrameCombinedBags:Show()`);
  expect(addon.eval(`local m = ContainerFrameCombinedBags.MoneyFrame
    return { m.GoldButton.Text:GetFont() ~= "TEST-ONLY-GAME", m.CopperButton.Text:GetFont() ~= "TEST-ONLY-GAME", m.Border:GetRegions():GetAlpha(), select("#", m.Border:GetRegions()) > 1 }`), "figures in the theme font; the coin box's art faded and no panel of the theme's put in its place").toEqual([true, true, 0, false]);
});

it("bag categories: your own sections above the built-in ones, in list order, first in the list winning", () => {
  const addon = openFilled([8, 4, 0, 0, 0], { quest: 1, equipment: 1, consumables: 2, junk: 1 });
  // The chat so far, as one string.
  const chat = () => Array.from(addon.chat()).join("\n");
  addon.slash("bag add Potions |Hitem:159::|h[TEST-ONLY Water]|h");
  addon.slash("bag add Tools 90001");
  expect(addon.texts("Potions").length + addon.texts("Tools").length, "both cards show at once, without a reload").toBe(2);
  expect(addon.eval(`local h = ns.GetModule("Bags").headers
    return h["cat:potions"]:GetTop() > h.quest:GetTop() and h["cat:potions"]:GetLeft() == h.quest:GetLeft()`), "categories sit above Quest items, in the left column").toBe(true);
  addon.slash("bag add Tools 159");
  expect(addon.eval(`return ns.Settings("Bags").categories[2].items[159]`), "an item is in one category: the newer move wins").toBe(true);
  expect(addon.eval(`return ns.Settings("Bags").categories[1].items[159]`)).toBeNull();
  addon.slash("bag top Tools");
  expect(addon.eval(`return ns.Settings("Bags").categories[1].name`), "top moves it first").toBe("Tools");
  addon.slash("bag remove 159");
  expect(addon.texts("Potions").length, "an emptied category shows no card").toBe(0);
  addon.slash("bag delete tools");
  expect(addon.texts("Tools").length, "a deleted category's card goes").toBe(0);
  addon.slash("bag delete Potions");
  addon.slash("bag");
  addon.slash("bag delete Nope");
  addon.slash("bag add Tools");
  expect(chat(), "the list, a missing category and the usage line are answered").toMatch(/No bag categories[^]*No bag category called Nope[^]*Usage: \/vg bag/);
  addon.slash("bag add Mix 6948");
  addon.slash("bag");
  expect(chat(), "the list names each category and its items").toMatch(/Mix: /);
});

it("H46-32-101 bag remove takes a link whose item name holds spaces; add with a link alone is still refused", () => {
  const addon = openFilled([8, 4, 0, 0, 0], { quest: 1, equipment: 1, consumables: 2, junk: 1 });
  const link = "|cffffffff|Hitem:159::::::::60:::::|h[TEST-ONLY Spring Water]|h|r";
  // Whether the first category holds the item.
  const holds = () => addon.eval(`local c = ns.Settings("Bags").categories[1] return c ~= nil and c.items[159] == true`);
  addon.slash("bag add " + link);
  expect(addon.eval(`return #ns.Settings("Bags").categories`), "no category name: usage line, no group").toBe(0);
  addon.slash("bag add Potions " + link);
  expect(holds()).toBe(true);
  addon.slash("bag remove " + link);
  expect(holds(), "the linked item left its group").toBe(false);
  addon.slash("bag add Potions 159");
  addon.slash("bag remove Potions 159");
  expect(holds(), "a category name before the item still works").toBe(false);
});

it("bag categories saved under names that fold to one key show as one section holding both groups' items", () => {
  const addon = openFilled([8, 4, 0, 0, 0], { quest: 1, equipment: 1, consumables: 2, junk: 1 });
  addon.eval(`local c = ns.Settings("Bags").categories
    c[1] = { name = "\\208\\151\\208\\181\\208\\187\\209\\140\\209\\143", items = { [159] = true } }
    c[2] = { name = "\\208\\183\\208\\181\\208\\187\\209\\140\\209\\143", items = { [90001] = true } }
    ns.GetModule("Bags").SectionsChanged()`);
  expect(addon.eval(`local BG = ns.GetModule("Bags")
    local buttons = {}
    for _, b in ContainerFrameCombinedBags:EnumerateValidItems() do buttons[#buttons + 1] = b end
    local out = {}
    for _, s in ipairs(BG.Group(buttons)) do if s.key:find("^cat:") then out[#out + 1] = s.key .. "=" .. #s.buttons end end
    return { #BG.CategorySections(), table.concat(out, ",") }`)).toEqual([1, "cat:\u0437\u0435\u043b\u044c\u044f=3"]);
});

it("bag categories: Make first moves the category's section first at once, with the same items", () => {
  const addon = openFilled([8, 4, 0, 0, 0], { quest: 1, equipment: 1, consumables: 2, junk: 1 });
  addon.slash("bag add Potions |Hitem:159::|h[TEST-ONLY Water]|h");
  addon.slash("bag add Tools 90001");
  addon.slash("bag top Tools");
  expect(addon.eval(`local h = ns.GetModule("Bags").headers
    return h["cat:tools"]:GetTop() > h["cat:potions"]:GetTop()`), "Tools now sits above Potions").toBe(true);
});
it("bag categories ignore an item with no usable ID", () => {
  const addon = openFilled([8, 0, 0, 0, 0], { equipment: 1 });
  addon.slash("bag add Tools 90001");
  expect(addon.eval(`local BG = ns.GetModule("Bags") return { BG.CategoryOf(nil) == nil, BG.CategoryOf(90001) }`)).toEqual([true, "cat:tools"]);
});

// TEST-ONLY search: the game's search row marks each item button matching or not (SetMatchesSearch); UpdateSearchResults is its refresh.
const SEARCH_ENV = `
  local f = ContainerFrameCombinedBags
  for _, b in ipairs(f.Items) do b.SetMatchesSearch = function(self, yes) self.matches = yes end end
  function f:UpdateSearchResults() for _, b in ipairs(self.Items) do b:SetMatchesSearch(true) end end
  local items = __wfgWorld.items
  items[90001].level, items[90001].bind, items[90001].type, items[90001].subType = 30, 2, "Weapon", "Swords"
  items[159].level = 5
`;

// Types a search and has the game refresh; returns the names of the items left lit.
const lit = (addon, text) => Object.values(addon.eval(`BagItemSearchBox:SetText(${JSON.stringify(text)}) ContainerFrameCombinedBags:UpdateSearchResults()
  local out = {}
  for _, b in ipairs(ContainerFrameCombinedBags.Items) do if b.matches then out[#out + 1] = (C_Container.GetContainerItemInfo(b:GetBagID(), b:GetID()) or {}).itemID end end
  table.sort(out) return out`));

it("search operators: ilvl, quality, type, bind and category words combine with plain words; no operator leaves the game's search alone", () => {
  const addon = loggedIn(ITEMS_ENV + fill([8, 4, 0, 0, 0], { quest: 1, equipment: 1, consumables: 2, junk: 1 }) + BAG_FRAME + SEARCH_ENV);
  addon.eval("__openBag()");
  expect(lit(addon, "sword"), "a plain word: the game's own result stands (every filled slot lit in this test)").toHaveLength(5);
  expect(lit(addon, "ilvl>20"), "item level above 20").toEqual([90001]);
  expect(lit(addon, "ilvl<=5"), "at most 5 (items with no level count as 1)").toEqual([159, 159, 90002, 90003]);
  expect(lit(addon, "q:uncommon"), "a quality by name").toEqual([90001]);
  expect(lit(addon, "q>=2"), "a quality by number").toEqual([90001]);
  expect(lit(addon, "type:sword bind:boe"), "type and binding together").toEqual([90001]);
  expect(lit(addon, "TYPE:Weapon test-only"), "case does not matter; a plain word must match as well").toEqual([90001]);
  expect(lit(addon, "bind:bop"), "nothing binds on pickup here").toEqual([]);
  expect(lit(addon, "ilvl>x"), "a key with no usable value is a plain word: no such name").toHaveLength(5);
  addon.slash("bag add Water 159");
  expect(lit(addon, "cat:water"), "a category by name").toEqual([159, 159]);
  expect(lit(addon, "cat:nope"), "no such category").toEqual([]);
  expect(addon.eval(`local BG = ns.GetModule("Bags") return BG.ItemMatches(BG.ParseSearch("ilvl>1"), 1, 4)`), "an empty slot never matches").toBe(false);
});

// TEST-ONLY: the sword's slot holds an upgraded epic of level 610 over an item ID whose base is a rare of level 590.
const UPGRADED_ENV = `
  local sword = __wfgWorld.items[90001]
  sword.quality, sword.level = 3, 590
  __wfgWorld.itemLevels = __wfgWorld.itemLevels or {}
  for _, held in ipairs(__wfgWorld.bags[0]) do if held.itemID == 90001 then held.quality, held.link = 4, "|cffa335ee|Hitem:90001::::::::::::1:6652|h[Sword]|h|r" end end
  __wfgWorld.itemLevels["|cffa335ee|Hitem:90001::::::::::::1:6652|h[Sword]|h|r"] = 610
`;

it("search operators: on Retail ilvl and q read the slot's own level and quality, not the item ID's base", () => {
  const addon = loggedIn(ITEMS_ENV + fill([8, 4, 0, 0, 0], { quest: 1, equipment: 1, consumables: 2, junk: 1 }) + BAG_FRAME + SEARCH_ENV + UPGRADED_ENV, { client: RETAIL_CLIENT });
  addon.eval("__openBag()");
  expect(lit(addon, "ilvl>600"), "the copy's 610, not the base 590").toEqual([90001]);
  expect(lit(addon, "q:epic"), "the copy's quality 4, not the base 3").toEqual([90001]);
  addon.eval("C_Item.GetDetailedItemLevelInfo = nil");
  expect(lit(addon, "ilvl>580"), "without the call the base level stands").toEqual([90001]);
});

it("search operators: on WoW Forever ilvl and q keep the item ID's record", () => {
  const addon = loggedIn(ITEMS_ENV + fill([8, 4, 0, 0, 0], { quest: 1, equipment: 1, consumables: 2, junk: 1 }) + BAG_FRAME + SEARCH_ENV + UPGRADED_ENV);
  addon.eval("__openBag()");
  expect(lit(addon, "q:epic"), "the base quality 3 is not epic").toEqual([]);
  expect(lit(addon, "q:rare"), "the base quality").toEqual([90001]);
});

it("type: words name the item class, so Armor and Weapons light on a client whose type names are not English", () => {
  const addon = loggedIn(ITEMS_ENV + fill([8, 4, 0, 0, 0], { quest: 1, equipment: 1, consumables: 2, junk: 1 }) + BAG_FRAME + SEARCH_ENV);
  addon.eval(`local items = __wfgWorld.items
    items[90001].type, items[90001].subType = "Waffe", "Schwerter"
    items[90002].classID, items[90002].type, items[90002].subType = 4, "Rüstung", "Stoff"`);
  addon.eval("__openBag()");
  expect(lit(addon, "type:weapon"), "weapon is class 2 though the client says Waffe").toEqual([90001]);
  expect(lit(addon, "type:armor"), "armor is class 4 though the client says Rüstung").toEqual([90002]);
  expect(lit(addon, "type:rüstung"), "the client's own word still matches its type text").toEqual([90002]);
  expect(lit(addon, "type:key"), "no item is of that class").toEqual([]);
});

it("search operators wait for a client that has the search refresh, and skip buttons without a match call", () => {
  const addon = openFilled([8, 4, 0, 0, 0], { equipment: 1 });
  expect(addon.eval("return ContainerFrameCombinedBags.UpdateSearchResults"), "this client has none: nothing hooked, nothing broken").toBeNull();
  const other = loggedIn(ITEMS_ENV + fill([8, 4, 0, 0, 0], { equipment: 1 }) + BAG_FRAME + "function ContainerFrameCombinedBags:UpdateSearchResults() end");
  other.eval("__openBag() BagItemSearchBox:SetText('ilvl>1') ContainerFrameCombinedBags:UpdateSearchResults()");
  expect(other.eval("return ContainerFrameCombinedBags.Items[1].matches"), "buttons without SetMatchesSearch are left alone").toBeNull();
  expect(other.eval(`local BG = ns.GetModule("Bags") return BG.ParseSearch(nil) == nil`), "no text: no tests").toBe(true);
});

// TEST-ONLY bag bar buttons, each knowing its bag; the game's UpdateBagMatchesSearch lights them from its own
// text search (here: every bag filtered out, as with search words it knows nothing of).
const BAG_BUTTONS_ENV = `
  for name, bag in pairs({ MainMenuBarBackpackButton = 0, CharacterBag0Slot = 1 }) do
    local b = CreateFrame("Button", name, UIParent)
    b.GetBagID, b.SetMatchesSearch = function() return bag end, function(self, yes) self.matches = yes end
    b.UpdateBagMatchesSearch = function(self) self:SetMatchesSearch(false) end
  end
`;

it("search operators light each bag button whose bag holds a match; plain text leaves the game's answer", () => {
  const addon = loggedIn(BAG_BUTTONS_ENV + ITEMS_ENV + fill([1, 4, 0, 0, 0], { consumables: 1, equipment: 1 }) + BAG_FRAME + SEARCH_ENV);
  addon.eval("__openBag()");
  // The bag buttons' matches after the game's own refresh of each, as [backpack, bag 1].
  const buttons = () => Object.values(addon.eval("MainMenuBarBackpackButton:UpdateBagMatchesSearch() CharacterBag0Slot:UpdateBagMatchesSearch() return { MainMenuBarBackpackButton.matches, CharacterBag0Slot.matches }"));
  addon.eval("BagItemSearchBox:SetText('q:uncommon')");
  expect(buttons(), "the sword is in bag 1: its button lit, the backpack's not").toEqual([false, true]);
  addon.eval("BagItemSearchBox:SetText('sword')");
  expect(buttons(), "a plain word: the game's answer").toEqual([false, false]);
  expect(addon.eval("return #ns.errors"), "no errors").toBe(0);
});

// TEST-ONLY bag window of the game's own beside the combined bag: ContainerFrame<frame> holding bag <bag>'s one slot,
// as Blizzard_UIPanels_Game/Mainline/ContainerFrame.lua (both clients) builds ContainerFrame1 to NUM_CONTAINER_FRAMES.
// On Retail the reagent bag (bag 5) is not in the combined bag (ContainerFrameCombinedBagsMixin:MatchesBagID through
// ContainerFrame_IsGenericHeldBag, bags 0 to NumBagSlots) but in a window of its own, and with Combined bag off every
// bag has one. Its BaseContainerFrameMixin:UpdateSearchResults marks each slot from the client's own text search,
// which knows nothing of Vanguard's words (here: every slot filtered out).
const bagWindow = (frame, bag, itemID) => `
  NUM_CONTAINER_FRAMES = 7
  __wfgWorld.bagSizes[${bag}], __wfgWorld.bags[${bag}] = 1, { { itemID = ${itemID} } }
  local f = CreateFrame("Frame", "ContainerFrame${frame}", UIParent)
  local b = CreateFrame("Button", nil, f) b:SetID(1)
  b.GetBagID = function() return ${bag} end
  b.SetMatchesSearch = function(self, yes) self.matches = yes end
  f.Items = { b }
  function f:EnumerateValidItems() return ipairs(self.Items) end
  function f:UpdateSearchResults() for _, s in ipairs(self.Items) do s:SetMatchesSearch(false) end end
  f.UpdateItems = f.UpdateSearchResults
`;

// A bag window's slot after the game's search refresh, then after it fills the slots again: [lit, lit].
const windowLit = (addon, frame, text) => Object.values(addon.eval(`BagItemSearchBox:SetText(${JSON.stringify(text)})
  local f = ContainerFrame${frame} f:UpdateSearchResults() local first = f.Items[1].matches
  f:UpdateItems() return { first, f.Items[1].matches }`));

it("H65-b-2 on Retail the reagent bag's own window lights a reagent that the search words match", () => {
  const addon = loggedIn(ITEMS_ENV + bagWindow(6, 5, 2589) + BAG_FRAME + SEARCH_ENV, { client: RETAIL_CLIENT });
  addon.eval("__openBag() ContainerFrame6:Show()");
  addon.slash("bag add Cloth 2589");
  expect(windowLit(addon, 6, "cat:cloth"), "its group's word: lit after the refresh and after a refill").toEqual([true, true]);
  expect(windowLit(addon, 6, "cat:water"), "another group's word: dimmed").toEqual([false, false]);
  expect(addon.eval("return #ns.errors"), "no errors").toBe(0);
});

it("H65-b-2 with Combined bag off each bag's own window follows the search words", () => {
  const addon = loggedIn(ITEMS_ENV + bagWindow(2, 1, 90001) + BAG_FRAME + SEARCH_ENV,
    { savedVariables: "VanguardDB.profiles = { Default = { Bags = { combined = false } } }" });
  addon.eval("ContainerFrame2:Show()");
  expect(windowLit(addon, 2, "q:uncommon"), "the sword in bag 1's window: lit").toEqual([true, true]);
  expect(windowLit(addon, 2, "sword"), "a plain word: the game's answer").toEqual([false, false]);
});

// TEST-ONLY key ring button as the Forever game builds it: ID -1, and the base GetBagID arithmetic
// (its ID minus the first bag slot's ID plus one), which is not the key ring.
const KEYRING_ENV = `
  Enum.BagIndex = { Keyring = -1 }
  local first = CreateFrame("Button", "CharacterBag0Slot", UIParent)
  first.GetID = function() return 31 end
  local ring = CreateFrame("Button", "KeyRingButton", UIParent)
  ring.GetID = function() return -1 end
  ring.GetBagID = function(self) return self:GetID() - first:GetID() + 1 end
  ring.SetMatchesSearch = function(self, yes) self.matches = yes end
  ring.UpdateBagMatchesSearch = function(self) self:SetMatchesSearch(false) end
`;

it("search operators light the key ring button by the key ring, not by the game's wrong bag number", () => {
  const addon = loggedIn(KEYRING_ENV + ITEMS_ENV + fill([1, 4, 0, 0, 0], { consumables: 1 }) + BAG_FRAME + SEARCH_ENV);
  addon.eval("__wfgWorld.items[90004] = { name = 'TEST-ONLY Key', quality = 1, classID = 13 } __wfgWorld.bags[-1] = { { itemID = 90004 } } __wfgWorld.bagSizes[-1] = 1 __openBag()");
  // The key ring button's match after the game's own refresh of it.
  const ring = () => addon.eval("KeyRingButton:UpdateBagMatchesSearch() return KeyRingButton.matches");
  addon.eval("BagItemSearchBox:SetText('type:key')");
  expect(ring(), "the key is in the key ring: its button lit").toBe(true);
  addon.eval("BagItemSearchBox:SetText('q:epic')");
  expect(ring(), "no epic key: dimmed").toBe(false);
  addon.eval("BagItemSearchBox:SetText('key')");
  expect(ring(), "a plain word: the game's answer").toBe(false);
  expect(addon.eval("return #ns.errors"), "no errors").toBe(0);
});

// TEST-ONLY game whose bag refill sets each slot's match from its own search, as Mainline/ContainerFrame.lua's
// UpdateItems does (here the game's own search lights everything).
const REFILL_ENV = `
  local f, fill = ContainerFrameCombinedBags, ContainerFrameCombinedBags.UpdateItems
  function f:UpdateItems() fill(self) for _, b in ipairs(self.Items) do b:SetMatchesSearch(true) end end
`;

it("search operators hold when the game fills the bag's slots again (an item moved)", () => {
  const addon = loggedIn(ITEMS_ENV + fill([8, 4, 0, 0, 0], { equipment: 1, consumables: 2 }) + BAG_FRAME + SEARCH_ENV + REFILL_ENV);
  addon.eval("__openBag()");
  expect(lit(addon, "q:uncommon"), "the sword alone").toEqual([90001]);
  addon.eval("ContainerFrameCombinedBags:UpdateItems()");
  expect(Object.values(addon.eval("local out = {} for _, b in ipairs(ContainerFrameCombinedBags.Items) do if b.matches then out[#out + 1] = (C_Container.GetContainerItemInfo(b:GetBagID(), b:GetID()) or {}).itemID end end return out")), "still the sword alone after the refill").toEqual([90001]);
});

// TEST-ONLY bank, as Mainline/BankFrameTemplates.lua builds it (BankFrame.xml loads BankPanelTemplate): a tab
// (bag 6) holding the sword, 5 waters and the gray item; the panel's pooled slots (each knows its tab and slot,
// and its Refresh sets its match from the game's own search), walked as the pool's EnumerateActive yields them,
// (button, true); a page turn makes the slots again; the game's own search, which doesn't know the search
// words, greys every slot while its box holds any text.
const BANK_ENV = `
  __wfgWorld.bagSizes[6] = 4
  __wfgWorld.bags[6] = { { itemID = 90001 }, { itemID = 159, count = 5 }, { itemID = 90002 } }
  BankFrame = CreateFrame("Frame", "BankFrame", UIParent) BankFrame:Hide()
  BankPanel = CreateFrame("Frame", "BankPanel", BankFrame)
  BankItemSearchBox = CreateFrame("EditBox", "BankItemSearchBox", BankFrame) __letters(BankItemSearchBox)
  __bankSlots = {}
  local function gameMatch() return (BankItemSearchBox:GetText() or "") == "" end
  local function slot(i)
    local b = CreateFrame("Button", nil, BankPanel)
    b.GetBankTabID, b.GetContainerSlotID = function() return 6 end, function() return i end
    b.SetMatchesSearch = function(self, yes) self.matches = yes end
    b.Refresh = function(self) self:SetMatchesSearch(gameMatch()) end
    return b
  end
  function BankPanel:EnumerateValidItems() local t = {} for _, b in ipairs(__bankSlots) do t[b] = true end return pairs(t) end
  function BankPanel:GenerateItemSlotsForSelectedTab() for i = 1, 4 do __bankSlots[i] = __bankSlots[i] or slot(i) __bankSlots[i]:Refresh() end end
  function BankPanel:RefreshAllItemsForSelectedTab() for b in self:EnumerateValidItems() do b:Refresh() end end
  function BankPanel:UpdateSearchResults() for b in self:EnumerateValidItems() do b:SetMatchesSearch(gameMatch()) end end
`;

// The items of the bank slots left lit.
const bankLit = (addon) => Object.values(addon.eval(`local out = {}
  for _, b in ipairs(__bankSlots) do if b.matches then out[#out + 1] = (C_Container.GetContainerItemInfo(6, b:GetContainerSlotID()) or {}).itemID or "empty" end end
  return out`));

it("the bank's search box takes the search words too, and they hold through a refreshed slot, a page turn and a refresh", () => {
  const addon = loggedIn(ITEMS_ENV + BAG_FRAME + SEARCH_ENV + BANK_ENV);
  addon.eval("__openBag() BankFrame:Show() BankPanel:GenerateItemSlotsForSelectedTab()");
  expect(bankLit(addon), "no search: every slot lit").toEqual([90001, 159, 90002, "empty"]);
  addon.eval("BankItemSearchBox:SetText('q:uncommon') BankPanel:UpdateSearchResults()");
  expect(bankLit(addon), "the sword alone, not the game's all-grey bank").toEqual([90001]);
  addon.eval("__bankSlots[1]:Refresh() __bankSlots[2]:Refresh()");
  expect(bankLit(addon), "a slot the game refreshes (an item picked up or put down) keeps the words' answer").toEqual([90001]);
  addon.eval("BankPanel:GenerateItemSlotsForSelectedTab() BankPanel:RefreshAllItemsForSelectedTab()");
  expect(bankLit(addon), "a page turn and a whole refresh: the same").toEqual([90001]);
  addon.eval("BankItemSearchBox:SetText('ilvl<=5 spring') BankPanel:UpdateSearchResults()");
  expect(bankLit(addon), "words and a plain word together").toEqual([159]);
  addon.eval("BankItemSearchBox:SetText('sword') BankPanel:UpdateSearchResults()");
  expect(bankLit(addon), "a plain word alone is the game's own search").toEqual([]);
});

it("the bank's search box holds a long group's search whole", () => {
  const addon = loggedIn(ITEMS_ENV + BAG_FRAME + SEARCH_ENV + BANK_ENV);
  addon.eval("__openBag() BankFrame:Show() BankPanel:GenerateItemSlotsForSelectedTab()");
  addon.slash("bag add Profession-mats 159");
  addon.eval("BankItemSearchBox:SetText('cat:profession-mats') BankPanel:UpdateSearchResults()");
  expect([addon.eval("return BankItemSearchBox:GetText()"), bankLit(addon)], "the whole search, and the group's item lit").toEqual(["cat:profession-mats", [159]]);
});

it("the bank's item slots get the Vanguard slot look as the bank opens and as it shows another tab (V3-R2)", () => {
  const addon = loggedIn(ITEMS_ENV + BAG_FRAME + BANK_ENV);
  // How many of the bank's slots Vanguard has skinned.
  const skinned = () => addon.eval("local s, n = ns.FrameState('vgSkinned'), 0 for _, b in ipairs(__bankSlots) do if s[b] then n = n + 1 end end return n");
  addon.eval("BankPanel:GenerateItemSlotsForSelectedTab() BankFrame:Show()");
  expect([addon.eval("return #__bankSlots"), skinned()], "every slot of the open bank is skinned").toEqual([4, 4]);
  addon.eval("for i = 1, 4 do __bankSlots[i] = nil end BankPanel:GenerateItemSlotsForSelectedTab()");
  expect(skinned(), "another tab's new slots too").toBe(4);
});

it("/vg bag deposit sends a category's stacks to the open bank, out of combat only", () => {
  const addon = openFilled([8, 4, 0, 0, 0], { consumables: 2, equipment: 1 });
  // The chat so far, as one string.
  const chat = () => Array.from(addon.chat()).join("\n");
  addon.slash("bag add Water 159");
  addon.slash("bag deposit Water");
  addon.slash("bag deposit Nope");
  expect(chat(), "no bank open: told so; no such category: told so").toMatch(/Open the bank first[^]*No bag category called Nope/);
  addon.eval("BankFrame = CreateFrame('Frame', 'BankFrame', UIParent) BankFrame:Show() __wfgWorld.usedItems = nil __wfgWorld.bankRoom = 99");
  setCombat(addon, true);
  addon.slash("bag deposit Water");
  expect(addon.eval("return __wfgWorld.usedItems"), "nothing moves in a fight").toBeNull();
  setCombat(addon, false);
  addon.slash("bag deposit Water");
  expect(addon.eval("return __wfgWorld.usedItems"), "both stacks of water go, the sword stays").toEqual([[0, 1], [0, 2]]);
  addon.advance(1);
  expect(chat(), "it says how many, once the game has moved them").toMatch(/Sent 2 stack\(s\) of Water/);
  expect(chat(), "none stayed").not.toMatch(/stayed/);
});

it("H75-w-1 /vg bag deposit moves nothing while a spell waits for its target, and says to finish the spell", () => {
  const addon = openFilled([8, 4, 0, 0, 0], { consumables: 2, equipment: 1 });
  addon.slash("bag add Water 159");
  addon.eval("BankFrame = CreateFrame('Frame', 'BankFrame', UIParent) BankFrame:Show() __wfgWorld.bankRoom = 99 __wfgWorld.spellTargetsItem = true");
  addon.slash("bag deposit Water");
  expect(addon.eval("return __wfgWorld.usedItems"), "no stack takes the spell").toBeNull();
  expect(Array.from(addon.chat()).join("\n"), "chat says why").toMatch(/Finish or cancel the spell waiting for a target first/);
});

it("search bind words: an item already bound to you counts as bind on pickup (H9-3-1)", () => {
  const addon = loggedIn(ITEMS_ENV + fill([8, 4, 0, 0, 0], { equipment: 1, consumables: 2 }) + BAG_FRAME + SEARCH_ENV);
  addon.eval("__openBag() __wfgWorld.bags[0][2] = { itemID = 90001, bound = true } __wfgWorld.bags[0][3].bound = true");
  // The slots lit by a search, as bag and slot pairs.
  const slots = (text) => Object.values(addon.eval(`BagItemSearchBox:SetText(${JSON.stringify(text)}) ContainerFrameCombinedBags:UpdateSearchResults()
    local out = {}
    for _, b in ipairs(ContainerFrameCombinedBags.Items) do if b.matches and (C_Container.GetContainerItemInfo(b:GetBagID(), b:GetID()) or {}).itemID == 90001 then out[#out + 1] = b:GetID() end end
    table.sort(out) return out`));
  expect(slots("bind:boe"), "only the copy that is not bound yet").toHaveLength(1);
  expect(slots("bind:bop"), "the bound copy").toHaveLength(1);
});

it("/vg bag deposit sends the reagent bag's stacks too, and names the open bank tab (H9-6-1, H9-1-1)", () => {
  const addon = openFilled([8, 4, 0, 0, 0], { consumables: 2, equipment: 1 });
  addon.slash("bag add Water 159");
  addon.eval("__wfgWorld.bagSizes[5] = 1 __wfgWorld.bags[5] = { { itemID = 159 } } BankFrame = CreateFrame('Frame', 'BankFrame', UIParent) BankFrame:Show()");
  addon.eval("function BankFrame:GetActiveBankType() return 2 end __wfgWorld.bankRoom = 99");
  addon.slash("bag deposit Water");
  addon.advance(1);
  expect(addon.eval("return __wfgWorld.usedItems"), "the reagent bag's stack goes with the others").toEqual([[0, 1], [0, 2], [5, 1]]);
  expect(addon.eval("return __wfgWorld.usedBankTypes"), "each call says which bank is open").toEqual([2, 2, 2]);
  expect(Array.from(addon.chat()).join("\n"), "the count includes it").toMatch(/Sent 3 stack\(s\) of Water/);
});

it("/vg bag deposit leaves a stack the game would warn about in the bags and says so (H9-1-1)", () => {
  const addon = openFilled([8, 4, 0, 0, 0], { consumables: 2, equipment: 1 });
  addon.slash("bag add Water 159");
  addon.eval("BankFrame = CreateFrame('Frame', 'BankFrame', UIParent) BankFrame:Show()");
  addon.eval("function BankUtil_IsAccountBankDepositRefundable(loc) local _, slot = loc:GetBagAndSlot() return slot == 2 end __wfgWorld.bankRoom = 99");
  addon.slash("bag deposit Water");
  addon.advance(1);
  expect(addon.eval("return __wfgWorld.usedItems"), "only the stack that is not refundable goes").toEqual([[0, 1]]);
  const chat = Array.from(addon.chat()).join("\n");
  expect(chat, "the sent count is true; the kept stack is named").toMatch(/Sent 1 stack\(s\) of Water[^]*1 refundable stack\(s\) stayed in your bags/);
});

it("/vg bag deposit says which stacks stayed when the bank has no room (H19-7-2)", () => {
  const addon = openFilled([8, 4, 0, 0, 0], { consumables: 3, equipment: 1 });
  addon.slash("bag add Water 159");
  addon.eval("BankFrame = CreateFrame('Frame', 'BankFrame', UIParent) BankFrame:Show() __wfgWorld.bankRoom = 1");
  addon.slash("bag deposit Water");
  expect(Array.from(addon.chat()).join("\n"), "nothing is said before the game has answered").not.toMatch(/Sent/);
  addon.advance(1);
  expect(Array.from(addon.chat()).join("\n"), "one went, two found no room").toMatch(/Sent 1 stack\(s\) of Water[^]*2 stack\(s\) stayed in your bags: the bank has no room\./);
});

// CR-7: under latency a sent stack sits locked in its slot until the game's answer; it is never counted as "no room".
it("/vg bag deposit waits while the sent stacks are locked, and counts one still locked at the end as sent", () => {
  const addon = openFilled([8, 4, 0, 0, 0], { consumables: 3, equipment: 1 });
  addon.slash("bag add Water 159");
  addon.eval("BankFrame = CreateFrame('Frame', 'BankFrame', UIParent) BankFrame:Show() __wfgWorld.bankRoom = 0");
  addon.slash("bag deposit Water");
  addon.eval("for slot = 1, 3 do __wfgWorld.bags[0][slot].locked = true end");
  // Everything chat has said so far.
  const said = () => Array.from(addon.chat()).join("\n");
  addon.advance(1);
  expect(said(), "the stacks still on their way: nothing is said yet").not.toMatch(/Sent/);
  addon.eval("__wfgWorld.bags[0][1], __wfgWorld.bags[0][2] = nil, nil __wfgWorld.bags[0][3].locked = nil");
  addon.advance(1);
  expect(said(), "the game answered: two went, one found no room").toMatch(/Sent 2 stack\(s\) of Water[^]*1 stack\(s\) stayed in your bags: the bank has no room\./);
  addon.slash("bag deposit Water");
  addon.eval("__wfgWorld.bags[0][3].locked = true");
  addon.advance(4);
  expect(said().match(/Sent \d/g).length, "still locked after 4 s: still waiting").toBe(1);
  addon.advance(2);
  expect(said(), "after 5 s a stack still locked counts as sent, not as no room").toMatch(/Sent 1 stack\(s\) of Water to the bank\.$/);
});

// The text of the shown rows of the dropdown menu now open.
const menuRows = (addon) => Object.values(addon.eval("local out = {} for i, b in ipairs(Vanguard_Menu.items) do if b:IsShown() then out[#out + 1] = b.text:GetText() end end return out"));
// Opens one of the bag's tool buttons ("filter" or "groups").
const openTool = (addon, key) => addon.eval(`ns.GetModule("Bags").tools.${key}:Click()`);

it("the bag's Filter button fills the search box with a ready-made search and refreshes the lit items", () => {
  const addon = loggedIn(ITEMS_ENV + fill([8, 4, 0, 0, 0], { equipment: 1, consumables: 2 }) + BAG_FRAME + SEARCH_ENV);
  addon.eval("__openBag()");
  addon.slash("bag add Water 159");
  openTool(addon, "filter");
  expect(menuRows(addon), "the ready-made searches, then each group").toEqual(["Show everything", "Rare or better", "Epic or better", "Bind on equip", "Armor", "Weapons", "Group: Water"]);
  addon.click("Vanguard_Menu.items[4]");
  expect(addon.eval("return BagItemSearchBox:GetText()"), "bind on equip typed in").toBe("bind:boe");
  expect(Object.values(addon.eval("local out = {} for _, b in ipairs(ContainerFrameCombinedBags.Items) do if b.matches then out[#out + 1] = (C_Container.GetContainerItemInfo(b:GetBagID(), b:GetID()) or {}).itemID end end return out")), "and the sword lit alone").toEqual([90001]);
  openTool(addon, "filter");
  addon.click("Vanguard_Menu.items[7]");
  expect(addon.eval("return BagItemSearchBox:GetText()"), "a group is a cat: search").toBe("cat:water");
  addon.eval("ContainerFrameCombinedBags.UpdateSearchResults = nil BagItemSearchBox:SetText('x')");
  openTool(addon, "filter");
  addon.click("Vanguard_Menu.items[1]");
  expect(addon.eval("return BagItemSearchBox:GetText()"), "show everything empties the box, with no refresh call to make").toBe("");
});

it("a group with a long name: its Filter search fits the bag's search box whole, and only its items stay lit", () => {
  const addon = loggedIn(ITEMS_ENV + fill([8, 4, 0, 0, 0], { equipment: 1, consumables: 2 }) + BAG_FRAME + SEARCH_ENV);
  addon.eval("__openBag()");
  addon.slash("bag add Profession-mats 159");
  openTool(addon, "filter");
  addon.click("Vanguard_Menu.items[7]");
  expect(addon.eval("return BagItemSearchBox:GetText()"), "the whole search, not the game's 15 letters").toBe("cat:profession-mats");
  expect(lit(addon, "cat:profession-mats"), "the group's items lit").toEqual([159, 159]);
});

it("the bag's Groups button makes groups, files the held item, sends to the bank, orders and deletes", () => {
  const addon = openFilled([8, 4, 0, 0, 0], { equipment: 1, consumables: 2 });
  // The chat so far, as one string.
  const chat = () => Array.from(addon.chat()).join("\n");
  openTool(addon, "groups");
  expect(menuRows(addon), "only New group before any exists, and the held item's rules").toEqual(["New group...", "Rules for held item"]);
  addon.click("Vanguard_Menu.items[1]");
  addon.eval("Vanguard_TextEdit:SetText('Food items') Vanguard_TextDialog.primary:Click()");
  expect(addon.eval("return Vanguard_TextDialog:IsShown()"), "Create closes the name box, as the other Create buttons do").toBe(false);
  expect(addon.eval("return ns.Settings('Bags').categories[1].name"), "the typed name becomes one word").toBe("Food-items");
  addon.eval("ns.GetModule('Bags').NewGroup('food-ITEMS') ns.GetModule('Bags').NewGroup('   ')");
  expect(chat(), "the same name twice is refused").toMatch(/food-ITEMS already exists/);
  openTool(addon, "groups");
  expect(menuRows(addon), "four actions per group, then taking the held item out").toEqual(["New group...", "Put held item in Food-items", "Send Food-items to the bank", "Make Food-items first", "Delete Food-items", "Take held item out of its group", "Rules for held item"]);
  addon.click("Vanguard_Menu.items[2]");
  expect(chat(), "nothing in hand").toMatch(/Pick an item up first/);
  addon.eval("__wfgWorld.cursor = { type = 'item', id = 159 }");
  openTool(addon, "groups");
  addon.click("Vanguard_Menu.items[2]");
  expect([addon.eval("return ns.Settings('Bags').categories[1].items[159]"), addon.eval("return __wfgWorld.cursor")], "the held water is in the group and the cursor is clear").toEqual([true, null]);
  expect(addon.texts("Food-items").length, "its card shows at once").toBe(1);
  addon.eval("ns.GetModule('Bags').NewGroup('Other') __wfgWorld.cursor = { type = 'spell', id = 5 }");
  openTool(addon, "groups");
  addon.click("Vanguard_Menu.items[6]");
  expect(chat(), "something that is not an item is not filed").toMatch(/Pick an item up first[^]*Pick an item up first/);
  openTool(addon, "groups");
  addon.click("Vanguard_Menu.items[8]");
  expect(addon.eval("return ns.Settings('Bags').categories[1].name"), "Make first moves it up").toBe("Other");
  openTool(addon, "groups");
  addon.click("Vanguard_Menu.items[3]");
  expect(chat(), "Send to the bank answers (no bank open)").toMatch(/Open the bank first/);
  openTool(addon, "groups");
  addon.click("Vanguard_Menu.items[5]");
  expect(addon.eval("return #ns.Settings('Bags').categories"), "Delete removes one group").toBe(1);
});

it("the bag's Groups menu closes with the bag, so its catcher doesn't eat the next click", () => {
  const addon = loggedIn(BAG_ENV + CLICK_LUA);
  addon.eval("__openBag()");
  addon.eval('local g = ns.GetModule("Bags").tools.groups g:GetScript("OnClick")(g)');
  expect(addon.eval("return Vanguard_Menu:IsShown()"), "the menu opens").toBe(true);
  addon.eval("ContainerFrameCombinedBags:Hide()");
  addon.update(0);
  expect(addon.eval("return { Vanguard_Menu:IsShown(), Vanguard_Menu.catcher:IsShown() }"), "closing the bag closes it and its catcher").toEqual([false, false]);
});
it("the Filter and Groups buttons are as wide as their labels need, so neither is cut off", () => {
  const addon = openFilled([8, 4, 0, 0, 0], { equipment: 1 });
  const rows = Object.values(addon.eval(`local out = {} for _, key in ipairs({ "filter", "groups" }) do
    local b = ns.GetModule("Bags").tools[key]
    out[#out + 1] = { b.text:GetText(), b.text:GetStringWidth() <= b.text:GetWidth(), b.text:GetWidth() > 0 }
  end return out`)).map((r) => Object.values(r));
  expect(rows, "each label in full, with room to spare between its left inset and the arrow").toEqual([["Filter", true, true], ["Groups", true, true]]);
  expect(addon.eval("return BagItemSearchBox:GetWidth() > 100"), "and the search box keeps a usable width").toBe(true);
});

it("the bag's Groups menu takes the held item out of its group, and its header goes", () => {
  const addon = openFilled([8, 4, 0, 0, 0], { equipment: 1, consumables: 2 });
  // The chat so far, as one string.
  const chat = () => Array.from(addon.chat()).join("\n");
  addon.slash("bag add Water 159");
  expect(addon.texts("Water").length, "the group's card shows").toBe(1);
  openTool(addon, "groups");
  addon.click("Vanguard_Menu.items[6]");
  expect(chat(), "nothing in hand: told so").toMatch(/Pick an item up first, then take it out of its group\./);
  addon.eval("__wfgWorld.cursor = { type = 'item', id = 6948 }");
  openTool(addon, "groups");
  addon.click("Vanguard_Menu.items[6]");
  expect(chat(), "an item in no group: told so").toMatch(/is in no group\./);
  expect(addon.eval("return __wfgWorld.cursor.id"), "and it stays in hand").toBe(6948);
  addon.eval("__wfgWorld.cursor = { type = 'item', id = 159 }");
  openTool(addon, "groups");
  addon.click("Vanguard_Menu.items[6]");
  expect([addon.eval("return ns.Settings('Bags').categories[1].items[159]"), addon.eval("return __wfgWorld.cursor")], "the water is out of the group and the cursor is clear").toEqual([null, null]);
  expect(addon.texts("Water").length, "the empty group's card goes at once").toBe(0);
  expect(chat(), "it says so").toMatch(/Refreshing Spring Water is in no category/);
});

// The Junk header's count text.
const junkValue = (addon) => addon.eval("return ns.GetModule('Bags').headers.junk.count:GetText()");

it("the Junk card's count says what the junk sells for, kept up as a stack changes", () => {
  const addon = openFilled([8, 4, 0, 0, 0], { equipment: 1, junk: 3 });
  expect(junkValue(addon), "three gray items at 3c each").toBe("3 · 9c");
  addon.eval("__wfgWorld.bags[0][2].count = 50 ContainerFrameCombinedBags:UpdateItems()");
  expect(junkValue(addon), "one of them now a stack of 50, with no section moving").toBe("3 · 1s 56c");
  addon.eval("__wfgWorld.items[90002].sellPrice = 0 ContainerFrameCombinedBags:UpdateItems()");
  expect(junkValue(addon), "junk that sells for nothing shows its count alone").toBe("3");
  expect(addon.eval("return ns.GetModule('Bags').headers.equipment.count:GetText()"), "another card's count is its count alone").toBe("1");
});

it("the Junk value counts a gray item filed in a group, and a value too wide for the title band is left off", () => {
  const addon = openFilled([8, 4, 0, 0, 0], { equipment: 1, junk: 2 });
  addon.slash("bag add Keep " + addon.eval("return __wfgWorld.bags[0][2].itemID"));
  expect(junkValue(addon), "both grays filed (one item ID): none on Junk, yet they still sell: 3c + 3c").toBe("0 · 6c");
  addon.eval("__wfgWorld.items[90002].sellPrice = 123456 ContainerFrameCombinedBags:UpdateItems()");
  expect(junkValue(addon), "a card's band holds a big value").toBe("0 · 24g 69s");
  addon.eval("ns.GetModule('Bags').headers.junk:SetWidth(60) __wfgWorld.items[90002].sellPrice = 123457 ContainerFrameCombinedBags:UpdateItems()");
  expect(junkValue(addon), "a band too narrow for it (a long translation) keeps the count alone, not drawn past the card").toBe("0");
});

it("Sort shows its whole label in German, Russian and Portuguese, and the search box gives up the room", () => {
  for (const locale of ["deDE", "ruRU", "ptBR"]) {
    const addon = createAddon({ textFit: true, client: `__wfgWorld.locale = "${locale}"`, savedVariables: SETUP_DONE });
    addon.eval(BAG_ENV);
    addon.login();
    addon.eval("__openBag()");
    expect(addon.textFit("ns.GetModule('Bags').sort"), `${locale}: nothing cut`).toEqual([]);
    const gap = addon.eval("return ns.GetModule('Bags').sort:GetLeft() - BagItemSearchBox:GetRight()");
    expect(gap, `${locale}: the search box ends before Sort`).toBeGreaterThanOrEqual(0);
  }
});

it("a card's title band holds its translated title whole, however few items it has (B10-7)", () => {
  for (const locale of ["deDE", "ruRU"]) {
    const addon = createAddon({ textFit: true, client: `__wfgWorld.locale = "${locale}"`, savedVariables: SETUP_DONE });
    addon.eval([BAG_ENV, fill([8, 4, 0, 0, 0], { quest: 1, consumables: 1, trade: 2 })].join("\n"));
    addon.login();
    addon.eval("__openBag()");
    const cut = addon.textFit("ns.GetModule('Bags').headers.quest").concat(addon.textFit("ns.GetModule('Bags').headers.consumables"), addon.textFit("ns.GetModule('Bags').headers.trade"));
    expect(cut, `${locale}: no section header is cut`).toEqual([]);
    expect(addon.eval("local h = ns.GetModule('Bags').headers return { h.quest:GetWidth() > 79, h.other == nil }"), `${locale}: a card of one item is as wide as any`).toEqual([true, true]);
  }
});

it("Filter, Groups and Sort refit when the Text size changes while the bag is open (B10-9)", () => {
  for (const locale of ["ruRU", "deDE"]) {
    const addon = createAddon({ textFit: true, client: `__wfgWorld.locale = "${locale}"`, savedVariables: SETUP_DONE });
    addon.eval(BAG_ENV);
    addon.login();
    addon.eval("__openBag()");
    addon.eval("ns.Theme.Settings().textScale = 1.3 ns.Theme.Refresh()");
    const BG = "ns.GetModule('Bags')";
    const cut = ["filter", "groups"].flatMap((name) => addon.textFit(`${BG}.tools.${name}`)).concat(addon.textFit(`${BG}.sort`));
    expect(cut, `${locale}: Filter, Groups and Sort show their whole labels at 130%`).toEqual([]);
    const gap = addon.eval(`return ${BG}.tools.filter:GetLeft() - BagItemSearchBox:GetRight()`);
    expect(gap, `${locale}: the search box still ends before Filter`).toBeGreaterThanOrEqual(0);
  }
});

it("H44-22-50 section headers refit when the Text size changes while the bag is open", () => {
  const addon = createAddon({ textFit: true, client: `__wfgWorld.locale = "ruRU"`, savedVariables: SETUP_DONE });
  addon.eval(BAG_ENV);
  addon.login();
  addon.eval("__openBag()");
  // The quest title's width now.
  const width = () => addon.eval("return ns.GetModule('Bags').headers.quest.text:GetStringWidth()");
  const before = width();
  addon.eval("ns.Theme.Settings().textScale = 1.3 ns.Theme.Refresh()");
  const keys = ["quest", "equipment", "consumables", "trade", "other", "junk", "empty"];
  expect(keys.flatMap((k) => addon.textFit(`ns.GetModule('Bags').headers.${k}`)), "no header cut at 130%").toEqual([]);
  expect(width(), "the quest title grew with the text size").toBeGreaterThan(before);
});

it("the sectioned combined bag is clamped to the screen, so a bag taller than a short canvas keeps its title and Sort button; a plain bag is left alone", () => {
  // TEST-ONLY: frames record the clamp they are given (the stub's SetClampedToScreen keeps nothing); the game windows'
  // own clamp (Drag game windows by their title bar) is off, so only the sections' clamp is seen.
  const record = "__wfgStub.methods.SetClampedToScreen = function(self, on) self.__testClamped = on end\n";
  const unmovable = { savedVariables: "VanguardDB.profiles = { Default = { Windows = { movable = false } } }" };
  // Whether the combined bag was given a clamp to the screen, with this Lua run before login.
  const clamp = (extra) => loggedIn(record + BAG_ENV + extra, unmovable).eval("return ContainerFrameCombinedBags.__testClamped");
  expect(clamp("__wfgStub.setScreen(1188, 668)"), "clamped once the sections watch it").toBe(true);
  expect(clamp("C_Item.GetItemInfoInstant = nil"), "a client that can't section keeps the game's frame as it is").toBeNull();
});

// H63-1-32: the combined bag holds no secure template on either client (Interface/AddOns/Blizzard_UIPanels_Game/
// Mainline/ContainerFrame.xml ContainerFrameCombinedBags inherits PortraitFrameFlatTemplate), so it is clamped in a
// fight too; SetClampedToScreen is refused on a protected frame (Blizzard_APIDocumentationGenerated/
// SimpleFrameAPIDocumentation.lua, IsProtectedFunction), so a bag the client calls protected waits, with no blocked call.
it("H63-1-32 a bag sectioned in a fight is clamped to the screen at once, unless the client protects it", () => {
  // TEST-ONLY: the harness's own SetClampedToScreen still runs (so a blocked call is recorded); frames record the clamp.
  const record = "local set = __wfgStub.methods.SetClampedToScreen __wfgStub.methods.SetClampedToScreen = function(self, on) set(self, on) self.__testClamped = on end\n";
  const unmovable = { savedVariables: "VanguardDB.profiles = { Default = { Windows = { movable = false } } }" };
  // The combined bag's clamp after a login in a fight, then after the fight ends.
  const clamp = (extra) => {
    const addon = loggedIn(record + BAG_ENV + extra + " __wfgStub.inCombat = true", unmovable);
    const during = addon.eval("return ContainerFrameCombinedBags.__testClamped");
    setCombat(addon, false);
    return [during, addon.eval("return ContainerFrameCombinedBags.__testClamped")];
  };
  expect(clamp(""), "not protected: clamped in the fight").toEqual([true, true]);
  expect(clamp("__wfgStub.protect(ContainerFrameCombinedBags)"), "protected: clamped when the fight ends").toEqual([null, true]);
  expect(clamp("ContainerFrameCombinedBags.IsProtected = function() return __wfgWorld.secret(false) end"), "a hidden answer waits too").toEqual([null, true]);
});

it("search words and group names ignore the case of Russian letters, so a small-letter word finds a name and cat: finds a group", () => {
  const addon = loggedIn(ITEMS_ENV + fill([8, 4, 0, 0, 0], { quest: 1, equipment: 1, consumables: 2, junk: 1 }) + BAG_FRAME + SEARCH_ENV);
  addon.eval(`local items = __wfgWorld.items
    items[90001].name, items[90001].type = "Железный меч", "Оружие"
    items[90002].name = "Ржавый кинжал"`);
  addon.eval("__openBag()");
  expect(lit(addon, "q>=2 железный"), "an item name by a small-letter word").toEqual([90001]);
  expect(lit(addon, "type:оружие"), "the client's type word in small letters").toEqual([90001]);
  addon.slash("bag add Оружие 90001");
  expect(lit(addon, "cat:оружие"), "a group named with a capital, searched in small letters").toEqual([90001]);
  expect(addon.eval(`return { ns.GetModule("Bags").CategoryOf(90001) }`), "the group key is in small letters").toEqual(["cat:оружие"]);
});

// TEST-ONLY client that holds the search box's and the money line's anchoring secret once the game has set them: every
// GetPoint value is then a secret, relativeTo too (live Interface/AddOns/Blizzard_APIDocumentationGenerated/
// SimpleScriptRegionResizingAPIDocumentation.lua GetPoint, SecretWhenAnchoringSecret).
const HIDDEN_ANCHORS = `
  local f = ContainerFrameCombinedBags
  local search, currency = f.UpdateSearchBox, f.UpdateCurrencyFrames
  function f:UpdateSearchBox() search(self) __wfgWorld.holdSecret(BagItemSearchBox, "Anchoring") end
  function f:UpdateCurrencyFrames() currency(self) if __holdMoney then __wfgWorld.holdSecret(self.MoneyFrame, "Anchoring") end end
`;

it("H44-30-50 a search box and money line whose anchoring the client hides are read through ns.PlainPoint, with no error", () => {
  const addon = loggedIn(BAG_ENV + HIDDEN_ANCHORS + "__holdMoney = true __token = CreateFrame('Frame', nil, ContainerFrameCombinedBags) __token:SetHeight(17)");
  addon.eval("__openBag()");
  expect(addon.eval("return { BagItemSearchBox.__points.TOPLEFT.x, #ns.errors }"), "the search box left where the game set it, nothing raised").toEqual([62, 0]);
  addon.eval("__holdMoney = false ContainerFrameCombinedBags:UpdateCurrencyFrames() __holdMoney = true ContainerFrameCombinedBags:UpdateCurrencyFrames()");
  expect(addon.eval("return #ns.errors"), "the money line on the currency tracker, hidden again: nothing raised").toBe(0);
});

// H48-3-52: Fill checks a list's type, never its entries, so a crafted or damaged string (or a hand-edited file) could
// leave a category with no name, no items table, or no table at all. Bags' upgrade (ns.Migrate) drops or mends them.
const DAMAGED_CATEGORIES = `{ { name = "Odd" }, { name = "B", items = 5 }, 7, { items = {} }, { name = "Good", items = { [6948] = true } } }`;
it("H48-3-52 bag categories: a saved list with wrong-shaped entries is cleaned at login, so the readers answer", () => {
  const addon = loggedIn("", { savedVariables: `VanguardDB.profiles = { Default = { Bags = { categories = ${DAMAGED_CATEGORIES} } } }` });
  const read = addon.eval(`local BG = ns.GetModule("Bags")
    local ok, key = pcall(BG.CategoryOf, 6948)
    local sections = {} for _, s in ipairs(BG.CategorySections()) do sections[#sections + 1] = s.label end
    SlashCmdList.VANGUARD("bag")
    return { ok, key, sections, #ns.errors }`);
  expect(read, "the item is found in its category; the categories with a name stay, the others are gone; nothing raised").toEqual([true, "cat:good", ["Odd", "B", "Good"], 0]);
});
it("H48-3-52 bag categories: a string with wrong-shaped categories is saved clean", () => {
  const addon = loggedIn();
  addon.eval(`ns.ImportProfile(ns.Serialize.Encode("profile", ns.StampPayload({ Bags = { categories = ${DAMAGED_CATEGORIES} } })))`);
  const kept = addon.eval(`local out = {} for _, c in ipairs(VanguardDB.profiles.Imported.Bags.categories) do out[#out + 1] = { c.name, type(c.items) } end return out`);
  expect(kept, "only the entries with a name are saved, each with an items table").toEqual([["Odd", "table"], ["B", "table"], ["Good", "table"]]);
});
