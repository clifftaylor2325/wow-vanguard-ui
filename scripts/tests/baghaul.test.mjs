// baghaul: the combined bag as a kit of cards you watch fill (Modules/BagCards.lua, BagHaul.lua, BagRibbon.lua,
// BagPouches.lua), Vanguard's real Lua in the TEST-ONLY headless client (scripts/lib/lua-harness.mjs).

import { expect, it } from "vitest";
import { RETAIL_CLIENT } from "../lib/lua-harness.mjs";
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

// TEST-ONLY bag windows the game keeps out of its combined bag, as Blizzard_UIPanels_Game Mainline/ContainerFrame.lua
// builds them: bag 5's (an herb pouch of 12 slots holding 3 herbs) and the keyring's (4 slots, 1 key), in MEDIUM strata
// under the game's holder of bag windows (ContainerFrameContainer, MEDIUM too) as ContainerFrame.xml has them, each with its title, its background art, a close button, its slots and its own grid
// (UpdateItemLayout, counted in __layouts); the game's list of the bag windows it shows; and its placing of them
// (UpdateContainerFrameAnchors, counted in __anchors), a column right of the screen, also as a window hides
// (ContainerFrame_OnHide). Then the game's bag calls over them, as that file has them with the combined bag on:
// the combined bag holds bags 0 to 4 (IsUsingCombinedBags), so OpenBag, CloseBag, IsBagOpen and ToggleBag show, hide
// or ask it for those and a window of its own for bag 5 and the keyring (a bag with no slots opens nothing);
// ToggleBackpack (the backpack key and button) and CloseBackpack touch the combined bag alone; ToggleAllBags (the
// all-bags key) closes whatever is open, and opens the combined bag and bag 5 unless every bag was open.
const POUCH_ENV = `
  __wfgWorld.items[90010] = { name = "TEST-ONLY Peacebloom", quality = 1, classID = 7, subClassID = 9 }
  __wfgWorld.items[90011] = { name = "TEST-ONLY Key", quality = 1, classID = 13 }
  __wfgWorld.bagSizes[5], __wfgWorld.bags[5] = 12, { { itemID = 90010 }, { itemID = 90010 }, { itemID = 90010 } }
  __wfgWorld.bagSizes[-2], __wfgWorld.bags[-2] = 4, { { itemID = 90011 } }
  __wfgWorld.bagNames[5], __wfgWorld.bagNames[-2] = "TEST-ONLY Herb Pouch", "TEST-ONLY Keyring"
  __layouts = 0
  ContainerFrameContainer = CreateFrame("Frame", "ContainerFrameContainer", UIParent)
  ContainerFrameContainer:SetAllPoints() ContainerFrameContainer:SetFrameStrata("MEDIUM")
  local function pouch(name, bag, size)
    local p = CreateFrame("Frame", name, ContainerFrameContainer) p:SetSize(186, 60 + 42 * math.ceil(size / 4)) p:SetFrameStrata("MEDIUM") p:EnableMouse(true) p:Hide()
    p.GetBagID = function() return bag end
    p.TitleText, p.Bg = p:CreateFontString(nil, "OVERLAY"), p:CreateTexture(nil, "BACKGROUND")
    p.CloseButton = CreateFrame("Button", nil, p) p.CloseButton:SetSize(20, 20) p.CloseButton:SetPoint("TOPRIGHT")
    p.Items = {}
    for i = 1, size do
      local b = CreateFrame("Button", nil, p) b:SetSize(37, 37) b:SetID(i)
      b.GetBagID = function() return bag end
      p.Items[size - i + 1], __slots[(bag < 0 and "k" or "p" .. bag) .. "s" .. i] = b, b
    end
    function p:EnumerateValidItems() return ipairs(self.Items) end
    function p:UpdateItemLayout()
      __layouts = __layouts + 1
      for i, b in ipairs(self.Items) do b:ClearAllPoints() b:SetPoint("TOPLEFT", self, "TOPLEFT", 8 + ((i - 1) % 4) * 42, -50 - math.floor((i - 1) / 4) * 42) end
    end
    return p
  end
  __herb, __ring = pouch("ContainerFrame2", 5, 12), pouch("ContainerFrame3", -2, 4)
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
  local combined, windows = ContainerFrameCombinedBags, { [5] = __herb, [-2] = __ring }
  for _, p in pairs(windows) do p:SetScript("OnHide", function() UpdateContainerFrameAnchors() end) end
  local function inCombined(bag) return bag >= 0 and bag <= 4 end
  local function generate(p) p:Show() p:UpdateItemLayout() UpdateContainerFrameAnchors() end
  function IsBagOpen(bag)
    if inCombined(bag) then return combined:IsShown() end
    return windows[bag]:IsShown()
  end
  function OpenBag(bag)
    if IsBagOpen(bag) then return end
    if inCombined(bag) then __openBag() return UpdateContainerFrameAnchors() end
    if C_Container.GetContainerNumSlots(bag) > 0 then generate(windows[bag]) end
  end
  function CloseBag(bag)
    local window = inCombined(bag) and combined or windows[bag]
    local wasShown = window:IsShown()
    window:Hide()
    return wasShown
  end
  function OpenBackpack() OpenBag(0) end
  function CloseBackpack() return CloseBag(0) end
  function ToggleBackpack() if combined:IsShown() then combined:Hide() else OpenBackpack() end end
  function ToggleBag(bag)
    if inCombined(bag) then return ToggleBackpack() end
    if C_Container.GetContainerNumSlots(bag) <= 0 and bag ~= -2 then return end
    if windows[bag]:IsShown() then windows[bag]:Hide() else generate(windows[bag]) end
  end
  function ToggleAllBags()
    local open, total = 0, C_Container.GetContainerNumSlots(5) > 0 and 2 or 1
    for _, bag in ipairs({ 0, -2, 5 }) do
      if IsBagOpen(bag) then open = open + 1 CloseBag(bag) end
    end
    if open < total then OpenBackpack() OpenBag(5) end
  end
`;
// Opens every bag, as the game does for the bag key: the combined bag, the two pouch windows (each laid out), then
// their placing.
const openAll = (addon) => addon.eval("__openBag() __herb:Show() __herb:UpdateItemLayout() __ring:Show() __ring:UpdateItemLayout() UpdateContainerFrameAnchors()");

// A pouch window's own look: [its strata, whether it takes clicks, its title's alpha, its close button's alpha and clicks].
const pouchLook = (addon, pouch) => Object.values(addon.eval(`local p = ${pouch}
  return { p:GetFrameStrata(), p:IsMouseEnabled() == true, p.TitleText:GetAlpha(), p.CloseButton:GetAlpha(), p.CloseButton:IsMouseEnabled() == true }`));

it("the herb pouch and keyring are cards at the foot of the left column, titled with the bag's name, their slots on them", () => {
  const addon = loggedIn(BAG_ENV + POUCH_ENV);
  openAll(addon);
  expect(cardTitles(addon).slice(2, 5), "after Consumables, the pouch and then the keyring").toEqual(["Consumables", "TEST-ONLY Herb Pouch", "TEST-ONLY Keyring"]);
  expect(addon.eval("local h = ns.GetModule('Bags').headers return { h['pouch:5'].count:GetText(), h['pouch:-2'].count:GetText() }"), "each count says what the bag holds").toEqual(["3", "1"]);
  expect(["p5s1", "p5s6", "p5s7", "ks1"].map((s) => spot(addon, `__slots["${s}"]`)), "six slots a row on its card, like any card").toEqual([[20, 354], [230, 354], [20, 396], [20, 479]]);
  expect(["p5s1", "p5s12", "ks4"].map((s) => cardOfSlot(addon, s).replace("TEST-ONLY ", "")), "every slot of each, empty ones too, on its card").toEqual(["Herb Pouch", "Herb Pouch", "Keyring"]);
  expect([spot(addon, "__herb"), addon.eval("return __herb:GetWidth()")], "the pouch's window lies under its card").toEqual([[12, 324], 263]);
  expect(pouchLook(addon, "__herb"), "raised over the bag; its own title, close button and clicks gone").toEqual(["HIGH", false, 0, 0, false]);
  expect(addon.eval("return ContainerFrameCombinedBags:GetHeight()"), "the window taller for both cards").toBe(560);
});

it("a pouch card folds like any other, and its count follows what the bag holds", () => {
  const addon = loggedIn(BAG_ENV + POUCH_ENV);
  openAll(addon);
  clickTitle(addon, "pouch:5");
  expect([cardOfSlot(addon, "p5s1"), addon.eval("return VanguardCharDB.bagFolds['pouch:5']"), spot(addon, '__slots.ks1')], "folded: its slots hidden, kept for this character, the keyring card moved up").toEqual([null, true, [20, 396]]);
  addon.eval("__wfgWorld.bags[5][4] = { itemID = 90010 }");
  addon.fire("BAG_UPDATE_DELAYED");
  expect(addon.eval("return ns.GetModule('Bags').headers['pouch:5'].count:GetText()"), "a herb picked: four").toBe("4");
});

it("a pouch closed, the bag closed or the plain grid gives the pouch window its own look back", () => {
  const addon = loggedIn(BAG_ENV + POUCH_ENV + CLICK_LUA);
  openAll(addon);
  const layouts = addon.eval("return __layouts");
  addon.eval("__ring:Hide() UpdateContainerFrameAnchors()");
  expect([cardTitles(addon).includes("TEST-ONLY Keyring"), pouchLook(addon, "__ring"), addon.eval("return __layouts") - layouts], "the keyring closed: no card; its look, clicks, strata and own grid back").toEqual([false, ["MEDIUM", true, 1, 1, true], 1]);
  expect(addon.eval("return ContainerFrameCombinedBags:GetHeight()"), "the bag shrinks to the herb pouch's card").toBe(477);
  addon.eval("ContainerFrameCombinedBags:Hide()");
  expect([cardOfSlot(addon, "p5s1"), addon.eval("return __herb.TitleText:GetAlpha()")], "the bag closed: nothing of the pouch shows").toEqual([null, 0]);
  addon.update(0.01);
  expect([addon.eval("return __herb:IsShown()"), pouchLook(addon, "__herb")], "a frame later the pouch is closed, its look back").toEqual([false, ["MEDIUM", true, 1, 1, true]]);
  openAll(addon);
  const before = addon.eval("return __anchors");
  addon.slash("");
  addon.eval('__click("Bars and bags") __click("Combined bag in sections")');
  expect([addon.eval("return __anchors") - before, pouchLook(addon, "__herb")], "sections off: the game places it again, its look back").toEqual([1, ["MEDIUM", true, 1, 1, true]]);
  expect(addon.eval("return { UIParent:GetRight() - __herb:GetRight(), __slots.p5s12:GetLeft() - __herb:GetLeft() }"), "where the game puts it, its slots in its own grid (its first, slot 12, at the top left)").toEqual([10, 8]);
});

it("a pouch the game names nothing is titled Bags; a client without the game's list of shown bag windows has no pouch cards", () => {
  const unnamed = loggedIn(BAG_ENV + POUCH_ENV + "C_Container.GetBagName = nil");
  openAll(unnamed);
  expect(unnamed.eval("return ns.GetModule('Bags').headers['pouch:5'].text:GetText()"), "the game's name call missing").toBe("Bags");
  const addon = loggedIn(BAG_ENV + POUCH_ENV + "ContainerFrameSettingsManager = nil");
  openAll(addon);
  expect([pouchLook(addon, "__herb")[0], addon.eval("return ContainerFrameCombinedBags:GetHeight()")], "the pouch stays the game's; the bag its own height").toEqual(["MEDIUM", 435]);
  const bare = loggedIn(BAG_ENV);
  bare.eval("__openBag()");
  expect(bare.eval("return #ns.errors"), "no placing call at all: nothing hooked, no error").toBe(0);
});

// Which bag windows show: [the combined bag, the herb pouch's own window, the keyring's].
const shown = (addon) => Object.values(addon.eval("return { ContainerFrameCombinedBags:IsShown(), __herb:IsShown(), __ring:IsShown() }"));
// Whether the herb pouch has its card in the bag.
const herbCard = (addon) => cardTitles(addon).includes("TEST-ONLY Herb Pouch");
// What the player does (the game's own calls, as its keys and bag bar buttons make them), then the next frame.
const act = (addon, lua) => {
  addon.eval(lua);
  addon.update(0.01);
};

it("the backpack key opens the herb pouch with the bag, so its card is always there, and closing the bag closes the pouch", () => {
  const addon = loggedIn(BAG_ENV + POUCH_ENV);
  addon.eval("ToggleBackpack()");
  expect([shown(addon), herbCard(addon), cardOfSlot(addon, "p5s1")], "the game opens the combined bag alone: the pouch opens with it at once, its herbs on its card; the keyring stays shut").toEqual([[true, true, false], true, "TEST-ONLY Herb Pouch"]);
  expect(pouchLook(addon, "__herb"), "docked under its card, not a window of its own").toEqual(["HIGH", false, 0, 0, false]);
  addon.eval("ToggleBackpack()");
  expect([shown(addon), pouchLook(addon, "__herb")[2], addon.eval("return __slots.p5s1:IsShown()")], "the bag closed: nothing of the pouch shows, though the game has not closed it").toEqual([[false, true, false], 0, false]);
  addon.update(0.01);
  expect([shown(addon), pouchLook(addon, "__herb")], "a frame later the pouch is closed with it, its own look back for the next time").toEqual([[false, false, false], ["MEDIUM", true, 1, 1, true]]);
  act(addon, "OpenBackpack() CloseBag(0)");
  expect(shown(addon), "the bag's own close button closes the pouch too").toEqual([false, false, false]);
  addon.eval("ToggleAllBags()");
  expect([shown(addon), herbCard(addon)], "the all-bags key, which opens the pouch itself: both, once").toEqual([[true, true, false], true]);
  addon.eval("ToggleAllBags()");
  expect(shown(addon), "and closes both itself, at once: Vanguard closed neither first, so the game does not open them again").toEqual([false, false, false]);
  act(addon, "ToggleBag(-2) ToggleAllBags()");
  expect([shown(addon), herbCard(addon)], "with the keyring open the all-bags key still opens the rest").toEqual([[true, true, false], true]);
  act(addon, "ToggleBackpack() ToggleBackpack()");
  expect([shown(addon), herbCard(addon)], "closed and opened again within a frame: the pouch stays a card").toEqual([[true, true, false], true]);
});

it("a click on the herb pouch on the bag bar opens the whole bag with the pouch card, and the next closes both", () => {
  const addon = loggedIn(BAG_ENV + POUCH_ENV);
  act(addon, "ToggleBag(5)");
  expect([shown(addon), herbCard(addon), pouchLook(addon, "__herb")[0]], "not the game's small pouch window alone: the bag, the pouch a card in it").toEqual([[true, true, false], true, "HIGH"]);
  act(addon, "ToggleBag(5)");
  expect([shown(addon), pouchLook(addon, "__herb")[0]], "the second click closes the bag and the pouch").toEqual([[false, false, false], "MEDIUM"]);
  act(addon, "ToggleBag(1)");
  expect([shown(addon), herbCard(addon)], "another bag's button toggles the bag as the game does, the pouch with it").toEqual([[true, true, false], true]);
  act(addon, "ToggleBag(-2) ToggleBag(-2)");
  expect(shown(addon), "the keyring's button opens and closes the keyring alone, as before").toEqual([true, true, false]);
  act(addon, "ToggleBag(1)");
  act(addon, "__wfgWorld.bagSizes[5] = 0 ToggleBackpack() ToggleBag(5)");
  expect(shown(addon), "no bag in the fifth slot: its button does nothing to an open bag").toEqual([true, false, false]);
});

it("in a fight Vanguard opens and closes no bag window: the pouch joins the open bag, or closes after it, when the fight ends", () => {
  const addon = loggedIn(BAG_ENV + POUCH_ENV);
  setCombat(addon, true);
  act(addon, "ToggleBackpack()");
  expect([shown(addon), herbCard(addon)], "opened in a fight: the bag as the game opens it, no pouch card yet").toEqual([[true, false, false], false]);
  setCombat(addon, false);
  expect([shown(addon), herbCard(addon)], "the fight over, the bag still open: the pouch card joins it").toEqual([[true, true, false], true]);
  setCombat(addon, true);
  act(addon, "ToggleBackpack()");
  expect([shown(addon), pouchLook(addon, "__herb")], "closed in a fight: the pouch stays, a game window again").toEqual([[false, true, false], ["MEDIUM", true, 1, 1, true]]);
  setCombat(addon, false);
  expect(shown(addon), "the fight over, the bag still shut: the pouch closes after it").toEqual([false, false, false]);
  setCombat(addon, true);
  act(addon, "ToggleBackpack()");
  act(addon, "ToggleBackpack()");
  act(addon, "ToggleBag(5)");
  expect(shown(addon), "the pouch's button in a fight, the bag opened and closed before it: the game's small window alone").toEqual([false, true, false]);
  setCombat(addon, false);
  expect(shown(addon), "the click stands: nothing waits for the fight's end to open the bag or to close the pouch").toEqual([false, true, false]);
  act(addon, "ToggleBackpack()");
  expect([shown(addon), pouchLook(addon, "__herb")[0]], "the bag opened next takes it as its card").toEqual([[true, true, false], "HIGH"]);
});

it("with the plain grid, the gamepad interface or on Retail the pouch stays the game's: it opens and closes by its own button only", () => {
  const plain = loggedIn(BAG_ENV + POUCH_ENV + CLICK_LUA);
  plain.slash("");
  act(plain, '__click("Bars and bags") __click("Combined bag in sections") ToggleBackpack()');
  expect(shown(plain), "sections off: the backpack key opens the combined bag alone").toEqual([true, false, false]);
  act(plain, "ToggleBag(5)");
  expect(shown(plain), "the pouch's button opens its own window beside the bag").toEqual([true, true, false]);
  act(plain, "ToggleBackpack()");
  expect(shown(plain), "and it stays when the bag closes").toEqual([false, true, false]);
  act(plain, "ToggleBag(5) ToggleBag(5)");
  expect(shown(plain), "with the bag shut its button opens the small window alone").toEqual([false, true, false]);
  const pad = loggedIn(BAG_ENV + POUCH_ENV + "InputUtil = { IsGamepadUIEnabled = function() return true end }");
  act(pad, "ToggleBag(5)");
  expect(shown(pad), "the gamepad interface: the game's own windows").toEqual([false, true, false]);
  const retail = loggedIn(BAG_ENV + POUCH_ENV, { client: RETAIL_CLIENT });
  act(retail, "ToggleBackpack()");
  expect([shown(retail), herbCard(retail)], "Retail: the reagent bag opens when the game opens it").toEqual([[true, false, false], false]);
  act(retail, "ToggleBag(5)");
  expect([shown(retail), herbCard(retail)], "by its own button, a card as before").toEqual([[true, true, false], true]);
  act(retail, "ToggleBackpack() ToggleBag(5) ToggleBag(5)");
  expect(shown(retail), "it stays when the bag closes, and its button opens it alone").toEqual([false, true, false]);
});

// The herb pouch's button pool, as ContainerFrameMixin keeps one (CreateFramePool, Blizzard_SharedXMLBase Pools.lua):
// its slots and one spare button the game made for a bigger bag and keeps hidden in the window for later
// (__spare); __refill hands the spare out as the pouch's first slot again, as the game's next fill of the window can.
const POOL_LUA = `
  __spare = CreateFrame("Button", nil, __herb) __spare:SetSize(37, 37) __spare:SetID(12) __spare:Hide()
  __spare.GetBagID = function() return 5 end
  local owned = { [__spare] = true }
  for _, b in ipairs(__herb.Items) do owned[b] = true end
  __herb.itemButtonPool = { DoesObjectBelongToPool = function(_, b) return owned[b] == true end }
  function __refill() __herb.Items[1]:Hide() __herb.Items[1] = __spare __spare:Show() __herb:UpdateItemLayout() UpdateContainerFrameAnchors() end
`;

it("a button the game keeps in the pouch's pool is never faded, so it shows once the game makes it a slot again", () => {
  const addon = loggedIn(BAG_ENV + POUCH_ENV + POOL_LUA);
  openAll(addon);
  expect([addon.eval("return __spare:GetAlpha()"), pouchLook(addon, "__herb")], "docked: the spare kept as it is, the window's own look faded").toEqual([1, ["HIGH", false, 0, 0, false]]);
  const place = spot(addon, "__slots.p5s12");
  addon.eval("__refill()");
  expect(addon.eval("return { __spare:IsVisible(), __spare:GetAlpha() }"), "the game's next fill makes it a slot: it shows on the card").toEqual([true, 1]);
  expect(spot(addon, "__spare"), "in the place of the slot it took over").toEqual(place);
});

it("a pouch window that has shut gets no card, though the game's list of open bag windows still names it", () => {
  const addon = loggedIn(BAG_ENV + POUCH_ENV);
  act(addon, "ToggleBackpack()");
  expect(herbCard(addon), "open: the pouch's card").toBe(true);
  addon.eval("local stale = ContainerFrameSettingsManager.GetBagsShown() ContainerFrameSettingsManager.GetBagsShown = function() return stale end");
  act(addon, "__herb:Hide()");
  expect([shown(addon), herbCard(addon)], "the pouch shut with the bag open: no card left standing empty").toEqual([[true, false, false], false]);
});

it("a pouch window that shuts with nothing laying the bag out after it: a frame later its card leaves", () => {
  const addon = loggedIn(BAG_ENV + POUCH_ENV + '__herb:SetScript("OnHide", nil)');
  act(addon, "ToggleBackpack()");
  addon.eval("__herb:Hide()");
  expect(herbCard(addon), "the same frame: the game has not placed its windows again").toBe(true);
  addon.update(0.01);
  expect([shown(addon), herbCard(addon)], "the next frame: the bag without the pouch's card").toEqual([[true, false, false], false]);
});

// The holder's strata now, then the herb pouch window's.
const strata = (addon) => Object.values(addon.eval("return { ContainerFrameContainer:GetFrameStrata(), __herb:GetFrameStrata() }"));

it("a docked pouch lifts the game's holder of bag windows over the bag with it, and the holder comes down with the last pouch", () => {
  const addon = loggedIn(BAG_ENV + POUCH_ENV);
  openAll(addon);
  expect(strata(addon), "docked: the game draws the pouch in its holder's strata, so both are over the bag").toEqual(["HIGH", "HIGH"]);
  addon.eval("__ring:Hide() UpdateContainerFrameAnchors()");
  expect(strata(addon), "the keyring gone, the herb pouch still docked: the holder stays up").toEqual(["HIGH", "HIGH"]);
  addon.eval("ContainerFrameCombinedBags:Hide()");
  addon.update(0.01);
  expect(strata(addon), "the bag closed: the holder and the pouch as the game made them").toEqual(["MEDIUM", "MEDIUM"]);
});

// The herb pouch window's alpha, then whether its first and last slots draw at their own alpha.
const slotAlpha = (addon) => Object.values(addon.eval(`return { __herb:GetAlpha(), __slots.p5s1:IsIgnoringParentAlpha(), __slots.p5s12:IsIgnoringParentAlpha() }`));

it("a docked pouch window shows nothing but its slots, and is as the game made it once given back", () => {
  const addon = loggedIn(BAG_ENV + POUCH_ENV);
  openAll(addon);
  expect(slotAlpha(addon), "docked: the window unseen (a shadow painted on it later too), its slots at their own alpha").toEqual([0, true, true]);
  addon.eval("ContainerFrameCombinedBags:Hide()");
  addon.update(0.01);
  expect(slotAlpha(addon), "the bag closed: the window and its slots as the game made them").toEqual([1, false, false]);
});

it("a pouch under another parent leaves that parent alone", () => {
  const addon = loggedIn(BAG_ENV + POUCH_ENV + "__herb:SetParent(UIParent) __ring:SetParent(UIParent)");
  openAll(addon);
  expect([addon.eval("return UIParent:GetFrameStrata()"), strata(addon)], "UIParent keeps its strata; the pouch still rises").toEqual(["MEDIUM", ["MEDIUM", "HIGH"]]);
});

it("a pouch window given back to the game shows every slot again, the ones its folded card hid too", () => {
  const addon = loggedIn(BAG_ENV + POUCH_ENV + CLICK_LUA);
  act(addon, "ToggleBackpack()");
  clickTitle(addon, "pouch:5");
  expect(cardOfSlot(addon, "p5s1"), "folded: its slots hidden").toBeNull();
  setCombat(addon, true);
  act(addon, "ToggleBackpack()");
  expect(addon.eval("return { __herb:IsShown(), __slots.p5s1:IsShown(), __slots.p5s12:IsShown() }"), "the bag closed in a fight: the pouch's own window is not left empty").toEqual([true, true, true]);
  setCombat(addon, false);
  act(addon, "ToggleBackpack()");
  expect(cardOfSlot(addon, "p5s1"), "open again: still folded").toBeNull();
  addon.slash("");
  addon.eval('__click("Bars and bags") __click("Combined bag in sections")');
  expect(addon.eval("return { __herb:IsShown(), __slots.p5s1:IsShown() }"), "the plain grid: the game's pouch window with its herbs").toEqual([true, true]);
});

it("where the cards fit the screen only without the pouch's the bag keeps its cards, and beside the plain grid the pouch's button closes the pouch alone", () => {
  const short = loggedIn(BAG_ENV + POUCH_ENV + "__wfgStub.setScreen(1365, 430)");
  act(short, "ToggleBackpack()");
  expect([shown(short), cardTitles(short).length, herbCard(short)], "430 px: the pouch's card would not fit, so Vanguard shuts the pouch again and the cards stay").toEqual([[true, false, false], 7, false]);
  act(short, "ToggleAllBags()");
  expect([shown(short), cardTitles(short).length], "the all-bags key opens the pouch itself: the plain grid, the game's pouch window beside it").toEqual([[true, true, false], 0]);
  act(short, "ToggleBackpack()");
  expect(shown(short), "and the pouch closes with the bag").toEqual([false, false, false]);
  const tiny = loggedIn(BAG_ENV + POUCH_ENV + "__wfgStub.setScreen(1365, 400)");
  act(tiny, "ToggleBackpack()");
  expect([shown(tiny), cardTitles(tiny).length], "400 px: no cards fit, the plain grid, and Vanguard opens no pouch").toEqual([[true, false, false], 0]);
  act(tiny, "ToggleBag(5)");
  expect(shown(tiny), "the pouch's button opens the game's window beside the plain grid").toEqual([true, true, false]);
  act(tiny, "ToggleBag(5)");
  expect(shown(tiny), "and closes it alone: the bag stays").toEqual([true, false, false]);
});

it("with the game set to a window for each bag the pouch's button stays the game's", () => {
  const addon = loggedIn(BAG_ENV + POUCH_ENV);
  act(addon, 'C_CVar.SetCVar("combinedBags", "0") ToggleBag(5)');
  expect(shown(addon), "the pouch's own window alone: Vanguard opens no backpack to go with it").toEqual([false, true, false]);
  act(addon, "ToggleBag(5)");
  expect(shown(addon), "and closes alone").toEqual([false, false, false]);
});
