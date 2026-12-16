// wanted: the Wanted list (Modules/Wanted.lua), the items you want and every place that watches for them, in the
// TEST-ONLY headless client. The dungeon lines it feeds have their own test (dungeondrops.test.mjs).

import { expect, it } from "vitest";
import { chatHas, loggedIn, setCombat } from "./helpers.mjs";

// TEST-ONLY items: 9201 a cloth last seen at 10s 50.4c at the auction house, 9202 a ring that binds when picked up,
// 9203 a cloak never priced. __link(id) is the client's link for an item; __rang records the chat alerts; the clock
// (time) moves a second each time it is read.
const ITEMS = `
  __clock = 1000
  time = function() __clock = __clock + 1 return __clock end
  __wfgWorld.items[9201] = { name = "TEST-ONLY Cloth", sellPrice = 100 }
  __wfgWorld.items[9202] = { name = "TEST-ONLY Ring", sellPrice = 300, bind = 1 }
  __wfgWorld.items[9203] = { name = "TEST-ONLY Cloak", sellPrice = 50 }
  function __link(id) return (select(2, C_Item.GetItemInfo(id))) end
  ns.AuctionPrices.House().prices[9201] = { min = 1050.4 }
  __rang, __tells = {}, {}
  ChatFrameUtil.SendTell = function(name) table.insert(__tells, name) end
  ns.GetModule("ChatWatch").Notify = function(title, text, price, onClick, key, link)
    __rang[#__rang + 1] = { title = title, text = text, key = key, link = link } __click = onClick
  end
`;

// A logged-in character with the TEST-ONLY items.
function player(savedVariables = "") {
  const addon = loggedIn("", { savedVariables });
  addon.eval(ITEMS);
  addon.advance(0.5);
  return addon;
}

// The list's item IDs, newest first.
const ids = (addon) => Object.values(addon.eval("return ns.Wanted.Ids()"));
// The Wanted shopping list's entries ({ term, maxPrice } each), or false when there is no such list.
const alerts = (addon) => addon.eval(`local list = ns.AuctionPrices.Store().lists["Wanted"] if not list then return false end
  local out = {} for i, e in ipairs(list) do out[i] = { term = e.term, alert = e.alert, maxPrice = e.maxPrice or false } end return out`);
// Points at an item (the game's tooltip shows it), or at nothing.
const point = (addon, id) => addon.eval(id ? `GameTooltip.__itemLink = __link(${id}) GameTooltip:Show()` : "GameTooltip.__itemLink = nil GameTooltip:Hide()");
// Presses the Want key (Bindings.xml clicks its button).
const press = (addon) => addon.eval("Vanguard_WantKey:GetScript('OnClick')(Vanguard_WantKey, 'LeftButton')");
// The card: whether it shows, its title, its shown lines and the labels of its shown buttons.
const cardRaw = (addon) => addon.eval(`local c, out, buttons = Vanguard_WantedCard, {}, {}
  for _, fs in ipairs(c.lines) do if fs:IsShown() then out[#out + 1] = fs:GetText() end end
  for _, b in ipairs(c.buttons) do if b:IsShown() then buttons[#buttons + 1] = b.text:GetText() end end
  return { shown = c:IsShown(), title = c.title:GetText(), lines = out, buttons = buttons }`);
// The card, its lists as arrays (an empty Lua table comes back as an object).
const card = (addon) => { const c = cardRaw(addon); return { ...c, lines: Object.values(c.lines), buttons: Object.values(c.buttons) }; };
// A trade chat line from a sender.
const post = (addon, text, sender) => addon.fire("CHAT_MSG_CHANNEL", text, sender, "Common", "2. Trade", "", "", 2, 2, "Trade", 7, 1, "g");

it("the Want key puts the item under the mouse on the list and takes it off again, and says so", () => {
  const addon = player();
  addon.clearChat();
  press(addon);
  expect(chatHas(addon, /Point at an item first/), "nothing under the mouse: how to use it").toBe(true);
  point(addon, 9203);
  press(addon);
  expect([ids(addon), chatHas(addon, /Wanted: TEST-ONLY Cloak\. It is on the Wanted shopping list; set its alert price in Filters\./)],
    "on the list; never priced, so its alert waits for a price").toEqual([[9203], true]);
  press(addon);
  expect([ids(addon), chatHas(addon, /No longer wanted: TEST-ONLY Cloak\./), alerts(addon)], "off again, and its empty list goes").toEqual([[], true, false]);
  expect(addon.eval('return _G["BINDING_NAME_CLICK Vanguard_WantKey:LeftButton"]'), "the key's name in Key Bindings").toBe("Want the item under the mouse");
});

it("an item seen at the auction house gets a price alert at that price; one that binds when picked up gets none", () => {
  const addon = player();
  addon.clearChat();
  addon.slash("want " + addon.eval("return __link(9201)"));
  addon.slash("want 9202");
  expect(alerts(addon), "the cloth's alert at the price seen, the ring none").toEqual([{ term: 9201, alert: true, maxPrice: 1050 }]);
  expect(chatHas(addon, /Wanted: TEST-ONLY Cloth\. Price alert at 10s 50c or less \(Wanted shopping list\)\./), "said with the price").toBe(true);
  addon.clearChat();
  addon.slash("want 9999");
  expect([alerts(addon).length, chatHas(addon, /^.*Wanted: item 9999\.$/)], "an item the client hasn't loaded: listed, no alert it could never ring").toEqual([1, true]);
  addon.slash("want 9999");
  addon.eval('ns.AuctionPrices.Store().lists["Wanted"][2] = "TEST-ONLY a hand-made entry"');
  addon.slash("want 9201");
  expect(alerts(addon), "the list's own entry goes, the player's stays with its list").toEqual([{ term: undefined, alert: undefined, maxPrice: false }]);
  addon.eval('ns.Settings("Wanted").alert = false');
  addon.slash("want 9201");
  expect([ids(addon).sort(), alerts(addon).length], "the switch off: on the list, no alert").toEqual([[9201, 9202], 1]);
});

it("no alert when the shopping lists or the Wanted list are full, and the list holds at most 100 items", () => {
  const addon = player();
  addon.eval(`local lists = ns.AuctionPrices.Store().lists for i = 1, 20 do lists["TEST-ONLY " .. i] = {} end`);
  addon.slash("want 9201");
  expect([ids(addon), alerts(addon)], "twenty lists already: listed, no alert").toEqual([[9201], false]);
  addon.eval(`local lists = ns.AuctionPrices.Store().lists lists["TEST-ONLY 1"] = nil lists["Wanted"] = {}
    for i = 1, 50 do lists["Wanted"][i] = { term = "TEST-ONLY " .. i } end`);
  addon.slash("want 9203");
  expect(alerts(addon).length, "a full Wanted list: no more entries").toBe(50);
  addon.eval("for id = 1, 98 do VanguardCharDB.wanted[100000 + id] = { t = 1 } end");
  addon.clearChat();
  addon.slash("want 9202");
  expect([ids(addon).length, chatHas(addon, /holds at most 100 items/)], "the hundred-and-first is refused").toEqual([100, true]);
});

it("the tooltip says an item is on the list; the roll line says it first", () => {
  const addon = player();
  addon.slash("want 9201");
  // The lines Tooltips adds under an item's own.
  const lines = (id) => addon.eval(`local tip = { lines = {} } function tip:AddLine(text) self.lines[#self.lines + 1] = text end
    ns.Wanted.AddLine(tip, __link(${id})) return tip.lines[1] or false`);
  expect([lines(9201), lines(9203)], "only the wanted one").toEqual(["On your wanted list", false]);
  expect(addon.eval("return ns.GetModule('BestUse').RollText(__link(9201))"), "the roll line leads with it").toMatch(/^On your wanted list/);
  addon.eval("ns.SetModuleEnabled('Wanted', false)");
  expect([lines(9201), addon.eval("return ns.Wanted.Has(9201)")], "off: no line, nothing wanted, the list kept").toEqual([false, false]);
  addon.clearChat();
  press(addon);
  addon.slash("want 9203");
  expect([chatHas(addon, /The wanted list is off/), ids(addon)], "the key and the command say it is off").toEqual([true, [9201]]);
});

it("a trade chat line that links a wanted item rings once per sender and item for ten minutes; a click whispers", () => {
  const addon = player();
  addon.slash("want 9201");
  const link = addon.eval("return __link(9201)");
  post(addon, "WTS " + addon.eval("return __link(9203)"), "Seller-Realm");
  post(addon, "WTS " + link + " cheap", "Seller-Realm");
  post(addon, "WTS " + link, "Seller-Realm");
  post(addon, "WTS " + link, "Other");
  expect(addon.eval("return __rang"), "one ring each from two senders").toEqual([
    { title: "Wanted item in chat: TEST-ONLY Cloth", text: "Seller: WTS " + link + " cheap", key: "wanted\u00019201", link: "run:want" },
    { title: "Wanted item in chat: TEST-ONLY Cloth", text: "Other: WTS " + link, key: "wanted\u00019201", link: "run:want" },
  ]);
  addon.eval("__click()");
  expect(addon.eval("return __tells"), "a whisper to the sender, to send yourself").toEqual(["Other"]);
  addon.advance(601);
  post(addon, "WTS " + link, "Other");
  post(addon, "WTS " + link, addon.eval("return UnitName('player')"));
  post(addon, addon.eval("return __wfgWorld.secret('x')"), "Other");
  addon.eval('ns.Settings("Wanted").chat = false');
  post(addon, "WTS " + link, "Third");
  expect(addon.eval("return #__rang"), "ten minutes on it rings again; yours, hidden and switched off don't").toBe(3);
});

it("the card lists the newest eight with where each comes from and Remove, then how many more", () => {
  const addon = player();
  addon.slash("want");
  expect(card(addon), "empty: how to add one").toEqual({ shown: true, title: "Wanted · 0", buttons: [],
    lines: ["Nothing yet. Point at an item and press the Want key (Key Bindings, Vanguard), or use Item rules."] });
  addon.eval(`ns.DungeonDrops.Store()["test-only ragefire chasm"] = { name = "TEST-ONLY Ragefire Chasm", items = { [9203] = { t = 1, boss = "TEST-ONLY Bazzalan" } } }
    __wfgWorld.bags[0][1] = { itemID = 9201, count = 2 }`);
  addon.slash("want 9201");
  addon.advance(1);
  addon.slash("want 9203");
  addon.advance(1);
  addon.slash("want 9202");
  addon.advance(0.5);
  const c = card(addon);
  expect([c.title, c.lines, c.buttons], "newest first: the ring known nowhere, the cloak's dungeon, the cloth in your bags").toEqual([
    "Wanted · 3", ["TEST-ONLY Ring", "Nowhere Vanguard knows of yet.", "TEST-ONLY Cloak", "Drops in TEST-ONLY Ragefire Chasm · TEST-ONLY Bazzalan",
      "TEST-ONLY Cloth", c.lines[5]], ["Remove", "Remove", "Remove"]]);
  expect(c.lines[5], "Where to get it's first rung").toMatch(/2/);
  addon.eval("for _, b in ipairs(Vanguard_WantedCard.buttons) do if b:IsShown() then b:GetScript('OnClick')(b) return end end");
  addon.advance(0.5);
  expect([card(addon).title, ids(addon)], "Remove takes the ring off, and the card repaints").toEqual(["Wanted · 2", [9203, 9201]]);
  addon.eval("for id = 1, 8 do VanguardCharDB.wanted[100000 + id] = { t = 1 } end ns.Wanted.Paint()");
  expect(card(addon).lines.slice(-1), "past eight").toEqual(["and 2 more"]);
});

it("Item rules' switch, the Town and gear rows and What Vanguard remembers reach the same list", () => {
  const addon = player();
  addon.eval("ns.ItemRules.Open(9201)");
  addon.eval("ns.Wanted.Set(9201, true)");
  expect(addon.eval("return ns.ItemRules.frame:IsShown()"), "the rules window stays up and repaints").toBe(true);
  const rows = addon.eval("local out = {} for i, r in ipairs(ns.Wanted.Rows()) do out[i] = r[2] or r.label or false end return out");
  expect(rows[0], "the Town and gear rows start with a header").toBe("Wanted list");
  addon.eval("ns.Wanted.Rows()[5][3]()");
  expect(card(addon).shown, "the button shows the card").toBe(true);
  addon.eval("ns.Links.Open('want:')");
  addon.eval("ns.Wanted.Forget()");
  expect([ids(addon), alerts(addon)], "forgotten with its alert").toEqual([[], false]);
  expect(addon.eval("VanguardCharDB = nil local n = ns.Wanted.Count() VanguardCharDB = {} return n"), "no saved table yet").toBe(0);
  expect(addon.eval("return { ns.Wanted.IdOf(nil) or false, ns.Wanted.IdOf(' 42 '), ns.Wanted.IdOf('TEST-ONLY none') or false }"), "IDs read").toEqual([false, 42, false]);
});

it("the key reads no hidden tooltip item, and nothing runs protected in a fight", () => {
  const addon = player();
  addon.eval("GameTooltip.__itemLink = __wfgWorld.secret(__link(9201)) GameTooltip:Show()");
  setCombat(addon, true);
  press(addon);
  setCombat(addon, false);
  expect([ids(addon), addon.eval("return #ns.errors")], "a hidden link is no item").toEqual([[], 0]);
});

it("two characters wanting one item share its price alert, and it goes only when neither wants it (H83-S2-2)", () => {
  const addon = player();
  // Plays as another character: its name (a Lua expression) and its own wanted list; the account file stays shared.
  const as = (name, list) => addon.eval(`local name = ${name} UnitName = function(unit) if unit == "player" then return name, nil end end VanguardCharDB.wanted = ${list}`);
  addon.slash("want 9201");
  addon.eval("__ava, __avaName = VanguardCharDB.wanted, UnitName('player')");
  as('"TEST-ONLY Bo"', "nil");
  addon.clearChat();
  addon.slash("want 9201");
  expect([alerts(addon), chatHas(addon, /Price alert at 10s 50c or less \(Wanted shopping list\)\./)], "Bo shares Ava's alert, no second copy").toEqual([[{ term: 9201, alert: true, maxPrice: 1050 }], true]);
  addon.slash("want 9201");
  expect(alerts(addon), "Bo no longer wants it: Ava's alert stays").toEqual([{ term: 9201, alert: true, maxPrice: 1050 }]);
  as("__avaName", "__ava");
  expect(addon.eval("return ns.Wanted.Has(9201)"), "Ava still wants it").toBe(true);
  addon.slash("want 9201");
  expect(alerts(addon), "nobody wants it: the alert and its list go").toBe(false);
  addon.eval('ns.AuctionPrices.Store().lists["Wanted"] = { { term = 9201, alert = true, maxPrice = 900, wanted = true } }');
  addon.slash("want 9201");
  expect(alerts(addon), "an alert from before is anyone's: not copied").toEqual([{ term: 9201, alert: true, maxPrice: 900 }]);
  addon.slash("want 9201");
  expect(alerts(addon), "and it stays until taken off by hand (H84-R2-1)").toEqual([{ term: 9201, alert: true, maxPrice: 900 }]);
});

it("an alert from before the update stays when a character who shared it takes the item off, so its first wanter keeps it (H84-R2-1)", () => {
  const addon = player();
  // Plays as another character: its name (a Lua expression) and its own wanted list; the account file stays shared.
  const as = (name, list) => addon.eval(`local name = ${name} UnitName = function(unit) if unit == "player" then return name, nil end end VanguardCharDB.wanted = ${list}`);
  addon.eval(`VanguardCharDB.wanted = { [9201] = { t = 1 } } ns.AuctionPrices.Store().lists["Wanted"] = { { term = 9201, alert = true, maxPrice = 1050, wanted = true } }`);
  addon.eval("__ava, __avaName = VanguardCharDB.wanted, UnitName('player')");
  as('"TEST-ONLY Bo"', "nil");
  addon.slash("want 9201");
  addon.slash("want 9201");
  as("__avaName", "__ava");
  expect([addon.eval("return ns.Wanted.Has(9201)"), alerts(addon)], "Ava still wants it, with its alert").toEqual([true, [{ term: 9201, alert: true, maxPrice: 1050 }]]);
});

it("two copies of an alert from before the update: one character taking the item off leaves both (H84-R2-1)", () => {
  const addon = player();
  addon.eval(`VanguardCharDB.wanted = { [9201] = { t = 1 } } ns.AuctionPrices.Store().lists["Wanted"] = {
    { term = 9201, alert = true, maxPrice = 1050, wanted = true }, { term = 9201, alert = true, maxPrice = 1050, wanted = true } }`);
  addon.slash("want 9201");
  const copy = { term: 9201, alert: true, maxPrice: 1050 };
  expect(alerts(addon), "the other character's copy stays").toEqual([copy, copy]);
});

it("saving Filters on a Wanted alert keeps who wants it, so it is still shared and still goes when nobody does (H84-R2-1)", () => {
  const addon = player();
  addon.slash("want 9201");
  const AH = 'ns.GetModule("AuctionHelper")';
  addon.eval(`${AH}.EditFilters("Wanted", 1) ${AH}.filterDialog.price:SetText("12s") ${AH}.SaveFilters()`);
  expect(alerts(addon), "the new price").toEqual([{ term: 9201, alert: true, maxPrice: 1200 }]);
  expect(addon.eval('local e = ns.AuctionPrices.Store().lists["Wanted"][1] return { e.wanted == true, next(e.wantedBy) ~= nil }'), "still the list's, with its wanter").toEqual([true, true]);
  addon.slash("want 9201");
  expect(alerts(addon), "nobody wants it: the alert and its list go").toBe(false);
});
