// baghaul: the combined bag as a kit of cards you watch fill (Modules/BagCards.lua, BagHaul.lua, BagRibbon.lua,
// BagPouches.lua), Vanguard's real Lua in the TEST-ONLY headless client (scripts/lib/lua-harness.mjs).

import { expect, it } from "vitest";
import { BAG_FRAME, CLICK_LUA, ITEMS_ENV, cardOfSlot, cardTitles, clickTitle, loggedIn, setCombat } from "./helpers.mjs";

const BAG_ENV = ITEMS_ENV + BAG_FRAME;

// Where a widget sits: [px from the bag window's left, px down from its top].
const spot = (addon, ref) => addon.eval(`local f, w = ContainerFrameCombinedBags, ${ref}
  return { w:GetLeft() - f:GetLeft(), f:GetTop() - w:GetTop() }`);

// Clicks a button made by the module (by its Lua path).
const press = (addon, ref) => addon.eval(`local b = ${ref} b:GetScript("OnClick")(b)`);

it("fresh loot: the items the game marks new gather on a card of their own at the top of the left column", () => {
  const addon = loggedIn(BAG_ENV);
  addon.eval(`__wfgWorld.newItems["0:2"], __wfgWorld.newItems["0:4"] = true, true __openBag()`);
  expect(cardTitles(addon).slice(0, 2), "Fresh loot first, then the rest of the left column").toEqual(["Fresh loot", "Quest items"]);
  expect(["b0s2", "b0s4", "b0s3"].map((s) => cardOfSlot(addon, s)), "the water and the sword on it; the linen on its own card").toEqual(["Fresh loot", "Fresh loot", "Trade goods"]);
  addon.eval(`__wfgWorld.newItems["0:2"] = nil ContainerFrameCombinedBags:UpdateItems()`);
  expect(cardOfSlot(addon, "b0s2"), "the game clearing its mark (the mouse passed over it): the item stays put").toBe("Fresh loot");
  addon.eval(`__wfgWorld.bags[0][4], __wfgWorld.newItems["0:4"] = { itemID = 159 }, nil ContainerFrameCombinedBags:UpdateItems()`);
  expect(cardOfSlot(addon, "b0s4"), "another item in a fresh slot, not marked new: it goes to its own card").toBe("Consumables");
});

it("Put away clears the game's new marks and sends the fresh loot to its cards; the band leaves the button room", () => {
  const addon = loggedIn(BAG_ENV);
  addon.eval(`__wfgWorld.newItems["0:2"], __wfgWorld.newItems["0:4"] = true, true __openBag()`);
  const room = addon.eval(`local BG = ns.GetModule("Bags") local c = BG.cards.fresh
    return { c.putAway:IsShown(), BG.headers.fresh:GetWidth() + c.extraWidth, BG.headers.quest:GetWidth(), c:GetRight() - c.putAway:GetRight() }`);
  expect([...Object.values(room), addon.texts("Put away").length], "Put away at the band's right, the card's padding in; the band as much narrower").toEqual([true, 247, 247, 8, 1]);
  press(addon, `ns.GetModule("Bags").cards.fresh.putAway`);
  expect(["b0s2", "b0s4"].map((s) => cardOfSlot(addon, s)), "back on their cards").toEqual(["Consumables", "Equipment"]);
  expect([addon.eval("return next(__wfgWorld.newItems)"), cardTitles(addon).includes("Fresh loot")], "the game's marks cleared; no Fresh loot card").toEqual([null, false]);
});

it("closing the bag puts the fresh loot away, as the game clears its own marks then", () => {
  const addon = loggedIn(BAG_ENV);
  addon.eval(`__wfgWorld.newItems["0:3"] = true __openBag()`);
  expect(cardOfSlot(addon, "b0s3"), "fresh while the bag shows").toBe("Fresh loot");
  addon.eval("ContainerFrameCombinedBags:Hide() C_NewItems.ClearAll() __openBag()");
  expect(cardOfSlot(addon, "b0s3"), "seen: on its card at the next opening").toBe("Trade goods");
});

it("every card opens while the search box has words or a spell waits for an item to target, and folds back after", () => {
  const addon = loggedIn(BAG_ENV);
  addon.eval("__openBag()");
  clickTitle(addon, "quest");
  expect(cardOfSlot(addon, "b0s6"), "folded").toBeNull();
  addon.eval("BagItemSearchBox:SetText('letter')");
  expect(cardOfSlot(addon, "b0s6"), "words in the search box: open, so a match can't hide").toBe("Quest items");
  addon.eval("BagItemSearchBox:SetText('letters')");
  addon.eval("BagItemSearchBox:SetText('')");
  expect(cardOfSlot(addon, "b0s6"), "the words gone: folded again").toBeNull();
  addon.eval("__wfgWorld.spellTargetsItem = true");
  addon.fire("CURRENT_SPELL_CAST_CHANGED");
  expect(cardOfSlot(addon, "b0s6"), "a poison waiting for its target: open").toBe("Quest items");
  addon.eval("__wfgWorld.spellTargetsItem = false");
  addon.fire("CURRENT_SPELL_CAST_CHANGED");
  expect(cardOfSlot(addon, "b0s6"), "cast or cancelled: folded again").toBeNull();
});

it("a character's folds start clean when what was saved is not a list", () => {
  const addon = loggedIn(BAG_ENV);
  addon.eval("VanguardCharDB.bagFolds = 'TEST-ONLY broken' __openBag()");
  expect([cardOfSlot(addon, "b0s6"), addon.eval("return type(VanguardCharDB.bagFolds)")], "every card open, the folds a list again").toEqual(["Quest items", "table"]);
});

// The capacity meter: [shown, its value, its colour token, its words].
const meter = (addon) => addon.eval(`local m = ns.GetModule("Bags").meter
  return { m:IsShown(), math.floor(m:GetValue() * 100 + 0.5) / 100, ns.Theme.barColored[m].token, m.words:GetText() }`);

it("the capacity meter on the money line fills as the general bags do, warns near full and says Bags full", () => {
  const addon = loggedIn(BAG_ENV);
  addon.eval("__openBag()");
  expect(meter(addon), "7 of 12 slots used, 5 free: the warning colour, the words saying it too").toEqual([true, 0.58, "warn", "5 free"]);
  expect(spot(addon, "ns.GetModule('Bags').meter")[0], "at the money line's left, the padding in").toBe(12);
  addon.eval("__wfgWorld.bagSizes[2], __wfgWorld.bags[2] = 10, {} ContainerFrameCombinedBags:Hide() __openBag()");
  expect(meter(addon), "a bigger bag: 15 free, the accent").toEqual([true, 0.32, "accent", "15 free"]);
  addon.eval("__wfgWorld.bagSizes[2] = 0 for s = 1, 4 do __wfgWorld.bags[1][s] = { itemID = 2589 } end __wfgWorld.bags[0][8] = { itemID = 2589 } ContainerFrameCombinedBags:UpdateItems()");
  expect(meter(addon), "every slot used: the danger colour and Bags full").toEqual([true, 1, "bad", "Bags full"]);
});

it("a herb bag's slots are left out of the meter, as loot can't go there", () => {
  const addon = loggedIn(BAG_ENV);
  addon.eval("__wfgWorld.bagFamilies[1] = 32 __openBag()");
  expect(meter(addon), "the backpack alone: 7 of 8 used, 1 free").toEqual([true, 0.88, "warn", "1 free"]);
});

it("the meter's tooltip says how full the bags are and this session's haul", () => {
  const addon = loggedIn(BAG_ENV);
  addon.eval("__openBag()");
  addon.hover("ns.GetModule('Bags').meter");
  const lines = addon.eval("local out = {} for i, l in ipairs(GameTooltip.__lines) do out[i] = l.text end return out");
  expect(lines, "slots used, then the session").toEqual(["7 of 12 slots used", "This session: 0 gained, worth 0c at a vendor"]);
  addon.hover(null);
  expect(addon.eval("return GameTooltip:IsShown()"), "gone with the mouse").toBe(false);
});

it("with the sections off the meter goes with the cards", () => {
  const addon = loggedIn(BAG_ENV + CLICK_LUA);
  addon.eval("__openBag()");
  addon.slash("");
  addon.eval('__click("Bars and bags") __click("Combined bag in sections")');
  expect(addon.eval("return ns.GetModule('Bags').meter:IsShown()"), "the game's plain grid has no meter").toBe(false);
});

// Loot arriving: so many of an item put into bag 1's free slots, then the game's settled bag event.
const loot = (addon, itemID, count) => {
  addon.eval(`local bag = __wfgWorld.bags[1]
    for s = 1, __wfgWorld.bagSizes[1] do if not bag[s] then bag[s] = { itemID = ${itemID}, count = ${count} } break end end`);
  addon.fire("BAG_UPDATE_DELAYED");
};

// A fresh login a while back, the bags read once (as the game sends them loading).
const settled = (env = "") => {
  const addon = loggedIn(BAG_ENV + env);
  addon.fire("BAG_UPDATE_DELAYED");
  addon.advance(11);
  return addon;
};

it("what comes into your bags counts toward the session, read from the bags' counts", () => {
  const addon = settled();
  loot(addon, 159, 3);
  loot(addon, 90002, 2);
  expect(addon.eval("local h = ns.GetModule('Bags').haul return { h.gained, h.value }"), "five items: three waters at 5c and two grays at 3c").toEqual([5, 21]);
  addon.eval("__wfgWorld.bags[1][1] = nil");
  addon.fire("BAG_UPDATE_DELAYED");
  expect(addon.eval("return ns.GetModule('Bags').haul.gained"), "something leaving your bags takes nothing off").toBe(5);
});

it("nothing counts while the bags are loading after login or while a window that moves items shows", () => {
  const early = loggedIn(BAG_ENV);
  early.fire("BAG_UPDATE_DELAYED");
  loot(early, 159, 3);
  expect(early.eval("return ns.GetModule('Bags').haul.gained"), "the first seconds after login: the bags loading").toBe(0);
  const shop = settled("MerchantFrame = CreateFrame('Frame', 'MerchantFrame', UIParent)");
  loot(shop, 159, 3);
  expect(shop.eval("return ns.GetModule('Bags').haul.gained"), "the merchant open: bought, not gained").toBe(0);
  shop.eval("MerchantFrame:Hide()");
  loot(shop, 90002, 1);
  expect(shop.eval("return ns.GetModule('Bags').haul.gained"), "the merchant closed: loot again").toBe(1);
});

it("the bags the haul counts are the general bags, the fifth bag slot and the keyring", () => {
  const addon = loggedIn(BAG_ENV);
  expect(addon.eval("return ns.GetModule('Bags').HaulBags()"), "bags 0 to 5 on a client with no keyring").toEqual([0, 1, 2, 3, 4, 5]);
  addon.eval("Enum.BagIndex = { Keyring = -2 }");
  expect(addon.eval("return ns.GetModule('Bags').HaulBags()")[6], "and the keyring where it has one").toBe(-2);
});

// The Gained ribbon: [shown, its names line, the icons it shows].
const ribbon = (addon) => addon.eval(`local r = VanguardGainedRibbon
  local n = 0 for _, icon in ipairs(r.icons) do if icon:IsShown() then n = n + 1 end end
  return { r:IsShown(), r.names:GetText(), n }`);

it("the Gained ribbon lists a burst of loot a moment after it ends, beside the open bag, then fades", () => {
  const addon = settled();
  addon.eval("__openBag()");
  loot(addon, 159, 3);
  loot(addon, 90002, 2);
  expect(addon.eval("return VanguardGainedRibbon"), "nothing while the burst goes on").toBeNull();
  addon.advance(1.5);
  expect(ribbon(addon), "one ribbon for the burst: an icon each, names with how many").toEqual([true, "Refreshing Spring Water x3, TEST-ONLY Gray x2", 2]);
  const at = addon.eval("local r, f = VanguardGainedRibbon, ContainerFrameCombinedBags return { f:GetLeft() - r:GetRight(), f:GetTop() - r:GetTop() }");
  expect(at, "left of the bag, along its top").toEqual([8, 0]);
  addon.advance(4);
  expect(addon.eval("return VanguardGainedRibbon:IsShown()"), "gone a few seconds later").toBe(false);
});

it("the ribbon shows at most four icons, names only the items the client knows, and stands over the backpack button when the bag is shut", () => {
  const addon = settled("MainMenuBarBackpackButton = CreateFrame('Button', 'MainMenuBarBackpackButton', UIParent) MainMenuBarBackpackButton:SetPoint('BOTTOMRIGHT', -40, 40) MainMenuBarBackpackButton:SetSize(30, 30)");
  addon.eval("__wfgWorld.bagSizes[1] = 6 __wfgWorld.items[90777] = { name = 'TEST-ONLY Unseen' }");
  for (const id of [159, 2589, 6948, 90001, 90002]) loot(addon, id, 1);
  addon.eval("__wfgWorld.items[90777] = nil __wfgWorld.bags[1][6] = { itemID = 90778 }");
  addon.fire("BAG_UPDATE_DELAYED");
  addon.advance(1.5);
  const [shown, names, icons] = ribbon(addon);
  expect([shown, icons, names.includes("TEST-ONLY Sword x1"), names.includes("90778")], "four icons; an unknown item has no name to show").toEqual([true, 4, true, false]);
  const at = addon.eval("local r, b = VanguardGainedRibbon, MainMenuBarBackpackButton return { r:GetRight() - b:GetRight(), r:GetBottom() - b:GetTop() }");
  expect(at, "over the backpack button").toEqual([0, 8]);
});

it("the ribbon stands near the screen's corner when there is no bag or backpack button to stand by", () => {
  const addon = settled();
  loot(addon, 159, 1);
  addon.advance(1.5);
  expect(addon.eval("local r = VanguardGainedRibbon return { UIParent:GetRight() - r:GetRight(), r:GetBottom() }"), "24 px in, over where the bags open").toEqual([24, 192]);
});

it("no ribbon in a fight or with its switch off; the loot still counts, and switching it off hides one showing", () => {
  const addon = settled(CLICK_LUA);
  setCombat(addon, true);
  loot(addon, 159, 1);
  addon.advance(1.5);
  expect([addon.eval("return VanguardGainedRibbon"), addon.eval("return ns.GetModule('Bags').haul.gained")], "in a fight: none, counted").toEqual([null, 1]);
  setCombat(addon, false);
  loot(addon, 90002, 1);
  addon.advance(1.5);
  expect(ribbon(addon)[1], "out of the fight: the new burst alone").toBe("TEST-ONLY Gray x1");
  addon.slash("");
  addon.eval('__click("Bars and bags") __click("Gained ribbon beside the bag")');
  expect([addon.eval("return VanguardGainedRibbon:IsShown()"), addon.eval("return ns.Settings('Bags').ribbon")], "the switch under Bars and bags: off, the ribbon gone").toEqual([false, false]);
  loot(addon, 2589, 1);
  addon.advance(1.5);
  expect([addon.eval("return VanguardGainedRibbon:IsShown()"), addon.eval("return ns.GetModule('Bags').haul.gained")], "off: no ribbon, still counted").toEqual([false, 3]);
  addon.eval('__click("Gained ribbon beside the bag")');
  expect(addon.eval("return VanguardGainedRibbon:IsShown()"), "on again: nothing shows until the next loot").toBe(false);
});

// TEST-ONLY bag windows the game keeps out of its combined bag: bag 5's (a herb pouch) and the keyring's, in MEDIUM
// strata as ContainerFrame.xml has them; the game's list of the bag windows it shows; and its placing of them
// (UpdateContainerFrameAnchors, counted in __anchors), a column right of the screen.
const POUCH_ENV = `
  local function pouch(name, h) local p = CreateFrame("Frame", name, UIParent) p:SetSize(186, h) p:SetFrameStrata("MEDIUM") return p end
  __herb, __ring = pouch("ContainerFrame2", 120), pouch("ContainerFrame3", 80)
  ContainerFrameSettingsManager = { GetBagsShown = function()
    local out = { ContainerFrameCombinedBags }
    for _, p in ipairs({ __herb, __ring }) do if p:IsShown() then out[#out + 1] = p end end
    return out
  end }
  __anchors = 0
  function UpdateContainerFrameAnchors()
    __anchors = __anchors + 1
    for i, p in ipairs({ __herb, __ring }) do p:ClearAllPoints() p:SetPoint("BOTTOMRIGHT", UIParent, "BOTTOMRIGHT", -10, i * 200) end
  end
`;
// Opens every bag, as the game does for the bag key: the combined bag, the two pouch windows, then their placing.
const openAll = (addon) => addon.eval("__openBag() __herb:Show() __ring:Show() UpdateContainerFrameAnchors()");

it("the herb pouch and keyring windows dock in the left column under its cards, above the bag", () => {
  const addon = loggedIn(POUCH_ENV + BAG_ENV);
  openAll(addon);
  expect([spot(addon, "__herb"), spot(addon, "__ring")], "under Consumables, 8 px apart, the padding in").toEqual([[12, 324], [12, 452]]);
  expect([addon.eval("return __herb:GetFrameStrata()"), addon.eval("return ContainerFrameCombinedBags:GetHeight()")], "raised over the bag; the window taller for them").toEqual(["HIGH", 568]);
  addon.eval("UpdateContainerFrameAnchors()");
  expect(spot(addon, "__herb"), "the game placing its windows again: docked again").toEqual([12, 324]);
  addon.eval("__ring:Hide() UpdateContainerFrameAnchors()");
  expect(addon.eval("return ContainerFrameCombinedBags:GetHeight()"), "the keyring closed: the bag shrinks to the herb pouch").toBe(480);
});

it("closing the bag gives the pouch windows their strata back; the plain grid gives them back to the game", () => {
  const addon = loggedIn(POUCH_ENV + BAG_ENV + CLICK_LUA);
  openAll(addon);
  addon.eval("ContainerFrameCombinedBags:Hide()");
  expect(addon.eval("return __herb:GetFrameStrata()"), "the bag closed: MEDIUM again").toBe("MEDIUM");
  openAll(addon);
  const before = addon.eval("return __anchors");
  addon.slash("");
  addon.eval('__click("Bars and bags") __click("Combined bag in sections")');
  expect([addon.eval("return __anchors") - before, addon.eval("return __herb:GetFrameStrata()")], "sections off: the game places them again, MEDIUM").toEqual([1, "MEDIUM"]);
  expect(addon.eval("return UIParent:GetRight() - __herb:GetRight()"), "where the game puts them").toBe(10);
});

it("a client without the game's list of shown bag windows docks nothing", () => {
  const addon = loggedIn(POUCH_ENV + BAG_ENV + "ContainerFrameSettingsManager = nil");
  openAll(addon);
  expect([addon.eval("return __herb:GetFrameStrata()"), addon.eval("return ContainerFrameCombinedBags:GetHeight()")], "the pouch stays the game's; the bag its own height").toEqual(["MEDIUM", 435]);
  const bare = loggedIn(BAG_ENV);
  bare.eval("__openBag()");
  expect(bare.eval("return #ns.errors"), "no placing call at all: nothing hooked, no error").toBe(0);
});
