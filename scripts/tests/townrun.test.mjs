// townrun: Town run (Modules/TownRun.lua), its count on the info strip and its card, in the TEST-ONLY headless client.

import { expect, it } from "vitest";
import { RETAIL_CLIENT, createAddon } from "../lib/lua-harness.mjs";
import { SETUP_DONE, block, chatHas, loggedIn, setCombat } from "./helpers.mjs";

// Trainer memory on.
const SAVED = "VanguardDB.profiles = { Default = { SpellRanks = { trainerMemory = true } } }";

// A TEST-ONLY world with one of each reason: a spell waiting at a trainer, a gray to sell, a worn chest, a short
// stock item, a sold auction whose mail waits, mail, and a quest ready to turn in.
const ALL = `
  VanguardDB.trainers = { MAGE = { count = 2, list = {
    ["TEST-ONLY Blink\\1Rank 1"] = { name = "TEST-ONLY Blink", rank = "Rank 1", level = 20, cost = 1500, trainer = "Archmage Test", zone = "Stormwind City", t = 5, prof = false },
    ["TEST-ONLY Later\\1"] = { name = "TEST-ONLY Later", level = 70, cost = 1, prof = false },
    ["TEST-ONLY Old\\1"] = { name = "TEST-ONLY Old", level = 5, cost = 1 } } } }
  __wfgWorld.items[9001] = { name = "TEST-ONLY Rag", quality = 0, sellPrice = 25 }
  __wfgWorld.bags[0][1] = { itemID = 9001, count = 2 }
  __wfgWorld.inventory[5] = { itemID = 9002, durability = 20, maxDurability = 100 }
  VanguardCharDB.stockList = { [159] = 5 }
  table.insert(ns.AuctionLedger.Book().records, { kind = "sold", auction = 1, t = ns.AuctionPrices.Now() })
  table.insert(ns.AuctionLedger.Book().records, { kind = "expired", auction = 2, t = ns.AuctionPrices.Now() })
  __wfgWorld.newMail = true
`;

// The reasons' texts, as Town run works them out now.
const reasons = (addon) => Object.values(texts(addon));
// The same as Lua gives them (an empty list comes back as an object).
const texts = (addon) => addon.eval("local TR = ns.GetModule('TownRun') TR.Refresh() local out = {} for i, r in ipairs(TR.reasons) do out[i] = r.text .. (r.where and ' | ' .. r.where or '') end return out");

// A logged-in mage with every reason (a quest ready to turn in too).
function busy(saved = SAVED) {
  const addon = loggedIn("", { savedVariables: saved });
  addon.eval(ALL);
  addon.world.addQuest({ questID: 7, title: "TEST-ONLY Done", isComplete: true });
  addon.advance(0.5);
  addon.eval("Vanguard_TownRun:Hide()");
  return addon;
}

// The card's shown lines, whether it shows, and its count text.
const card = (addon) => addon.eval(`local out = {} for _, fs in ipairs(Vanguard_TownRun.lines) do if fs:IsShown() then out[#out + 1] = fs:GetText() end end
  return { shown = Vanguard_TownRun:IsShown(), lines = out }`);

it("Town run counts seven reasons on the info strip and lists them, with where each points, on the card", () => {
  const addon = busy();
  expect(reasons(addon), "each reason with its figure, in order").toEqual([
    "1 spell waiting at your trainer · 15s 0c | Your trainer: Archmage Test, Stormwind City", "0s 50c to sell: your grays and sell list",
    "Durability 20%", "Keep stocked: 1 short | Refreshing Spring Water", "2 auctions ended: 1 sold, 1 came back", "Mail is waiting",
    "1 quest ready to turn in",
  ]);
  expect([block(addon, "town").text, block(addon, "town").shown], "the count on the strip").toEqual(["Town 7", true]);
  addon.slash("town");
  expect(card(addon), "the card: reasons, and under two of them where they point").toEqual({ shown: true, lines: [
    "1 spell waiting at your trainer · 15s 0c", "Your trainer: Archmage Test, Stormwind City", "0s 50c to sell: your grays and sell list",
    "Durability 20%", "Keep stocked: 1 short", "Refreshing Spring Water", "2 auctions ended: 1 sold, 1 came back", "Mail is waiting",
    "1 quest ready to turn in",
  ] });
  addon.eval("ns.GetModule('TownRun').MOST = 3");
  expect([reasons(addon).length, block(addon, "town").text, card(addon).lines.length], "at most MOST, and the card on screen follows").toEqual([3, "Town 3", 4]);
  addon.advance(31);
  expect(card(addon).shown, "it goes by itself").toBe(false);
});

it("with no reason the strip shows no count, /vg town says so on the card, and a click on the card's close hides it", () => {
  const addon = loggedIn("", { savedVariables: SAVED });
  addon.advance(0.5);
  expect([reasons(addon).length, block(addon, "town").shown], "none").toEqual([0, false]);
  addon.slash("town");
  expect(card(addon), "the card says nothing calls you").toEqual({ shown: true, lines: ["Nothing calls you to town right now."] });
  addon.eval("ns.GetModule('TownRun').Toggle()");
  addon.advance(0.5);
  expect(card(addon).shown, "the strip's click puts it away").toBe(false);
  addon.eval("ns.GetModule('TownRun').Toggle()");
  expect(card(addon).shown, "and brings it back").toBe(true);
});

it("a gray on the sell list is counted once", () => {
  const addon = busy();
  addon.eval("ns.GetModule('Merchant').SellList()[9001] = true");
  expect(reasons(addon)[1], "two rags at 25c, once").toBe("0s 50c to sell: your grays and sell list");
});

it("full bags are a reason with the free slots, even with nothing to sell; a sale alone names only its value", () => {
  const addon = loggedIn("", { savedVariables: SAVED });
  addon.eval("for bag = 0, 4 do __wfgWorld.bagSizes[bag] = 0 end __wfgWorld.bagSizes[0] = 3 __wfgWorld.bags[0][1] = { itemID = 159, count = 1 }");
  expect(reasons(addon), "two slots free, nothing to sell").toEqual(["Bags: 2 slots free · 0s 0c to sell"]);
  addon.eval("__wfgWorld.items[9001] = { name = 'TEST-ONLY Rag', quality = 0, sellPrice = 25 } __wfgWorld.bags[0][2] = { itemID = 9001, count = 4 }");
  expect(reasons(addon), "one free, a gray to sell").toEqual(["Bags: 1 slot free · 1s 0c to sell"]);
});

it("each reason waits on its own module and switch: trainer memory, Keep stocked and the auction helper", () => {
  const addon = busy("VanguardDB.profiles = { Default = { modules = { AuctionHelper = false } } }");
  addon.eval("ns.Settings('Errands').stock = false");
  expect(reasons(addon), "no trainer line without trainer memory, no stock line, no auction line").toEqual([
    "0s 50c to sell: your grays and sell list", "Durability 20%", "Mail is waiting", "1 quest ready to turn in",
  ]);
  addon.eval("ns.SetModuleEnabled('Errands', false)");
  expect(reasons(addon).length, "Errands off: no stock line either").toBe(4);
});

it("the trainer line counts only what you can learn now and don't know (not a recipe, nor a service kept before trainers were told apart), and names the trainer you saw last", () => {
  const addon = busy();
  addon.eval(`local list = VanguardDB.trainers.MAGE.list
    list["TEST-ONLY Ward\\1"] = { name = "TEST-ONLY Ward", level = 10, cost = 500, trainer = "Later Trainer", t = 9, prof = false }
    list["TEST-ONLY Leather\\1"] = { name = "TEST-ONLY Leather", level = 5, cost = 10, prof = true }`);
  expect(reasons(addon)[0], "two spells, the later visit named (no place kept)").toBe("2 spells waiting at your trainer · 20s 0c | Your trainer: Later Trainer");
  addon.world.learn(300, { name: "TEST-ONLY Ward" });
  addon.world.learn(301, { name: "TEST-ONLY Blink", rank: 1 });
  addon.advance(0.5);
  expect(reasons(addon)[0], "both known now: no trainer line").toBe("0s 50c to sell: your grays and sell list");
  addon.eval(`VanguardDB.trainers.MAGE.list["TEST-ONLY Nameless\\1"] = { name = "TEST-ONLY Nameless", level = 1, prof = false }`);
  expect(reasons(addon)[0], "a service with no trainer or cost kept").toBe("1 spell waiting at your trainer · 0s 0c");
});

it("the stock line names two short items and counts the rest; auctions count only mail that waits, within 30 days", () => {
  const addon = busy();
  addon.eval(`__wfgWorld.items[9101] = { name = "TEST-ONLY Arrow" } __wfgWorld.items[9102] = { name = "TEST-ONLY Bread" }
    VanguardCharDB.stockList = { [159] = 5, [9101] = 200, [9102] = 10, [2589] = 1 }
    __wfgWorld.bags[1][1] = { itemID = 2589, count = 3 }
    local records = ns.AuctionLedger.Book().records
    records[#records + 1] = { kind = "sold", auction = 3, t = ns.AuctionPrices.Now() - 31 * 86400 }
    records[#records + 1] = { kind = "sold", auction = 4, mail = 1, t = ns.AuctionPrices.Now() }
    records[#records + 1] = { kind = "cancelled", auction = 5, t = ns.AuctionPrices.Now() }
    records[#records + 1] = { kind = "bought", auction = 6, t = ns.AuctionPrices.Now() }`);
  const list = reasons(addon);
  expect(list[3], "three short (Linen Cloth is stocked): two named, one more").toBe("Keep stocked: 3 short | Refreshing Spring Water, TEST-ONLY Arrow and 1 more");
  expect(list[4], "the old and the read ones are left out; a cancelled one came back").toBe("3 auctions ended: 1 sold, 2 came back");
  addon.eval("VanguardCharDB.stockList = { [9101] = 200, [9102] = 10 }");
  expect(reasons(addon)[3], "two short: both named").toBe("Keep stocked: 2 short | TEST-ONLY Arrow, TEST-ONLY Bread");
});

it("the card shows itself at login, in a resting place and on a flight, and never in a fight", () => {
  const addon = busy();
  addon.fire("PLAYER_ENTERING_WORLD", false, true);
  addon.advance(0.5);
  expect(card(addon).shown, "a reload: no card").toBe(false);
  addon.fire("PLAYER_ENTERING_WORLD", true, false);
  addon.advance(0.5);
  expect(card(addon).shown, "a login: the card").toBe(true);
  addon.eval("Vanguard_TownRun:Hide() __wfgWorld.resting = false");
  addon.fire("PLAYER_UPDATE_RESTING");
  expect(card(addon).shown, "leaving a resting place: no card").toBe(false);
  addon.eval("__wfgWorld.resting = true");
  addon.fire("PLAYER_UPDATE_RESTING");
  expect(card(addon).shown, "entering one: the card").toBe(true);
  addon.eval("Vanguard_TownRun:Hide()");
  addon.fire("PLAYER_CONTROL_LOST");
  addon.advance(1.5);
  expect(card(addon).shown, "control lost, but no flight").toBe(false);
  addon.world.setUnit("player", { taxi: true });
  addon.fire("PLAYER_CONTROL_LOST");
  addon.advance(1.5);
  expect(card(addon).shown, "on a flight: the card").toBe(true);
  addon.world.combat(true);
  addon.eval("__wfgWorld.newMail = false");
  addon.fire("UPDATE_PENDING_MAIL");
  addon.advance(0.5);
  expect([card(addon).shown, reasons(addon).length], "a fight puts it away, and the count stays as it was until the fight ends").toEqual([false, 7]);
  addon.slash("town");
  expect(card(addon).shown, "not even when asked").toBe(false);
  addon.world.combat(false);
  addon.advance(0.5);
  expect(reasons(addon).length, "after it, worked out again: no mail").toBe(6);
});

it("the card stays away with no reason, except when asked; the module off stops it, and the strip's count goes", () => {
  const addon = loggedIn("", { savedVariables: SAVED });
  addon.fire("PLAYER_ENTERING_WORLD", true, false);
  addon.advance(0.5);
  expect(card(addon).shown, "login with nothing to do: no card").toBe(false);
  const busyOne = busy();
  busyOne.eval("ns.SetModuleEnabled('TownRun', false)");
  expect([block(busyOne, "town").shown, busyOne.eval("return ns.GetModule('TownRun').Count()")], "off: no count").toEqual([false, 0]);
  busyOne.slash("town");
  expect([chatHas(busyOne, /Town run is off \(\/vg > Modules\)\./), card(busyOne).shown], "the command says so").toEqual([true, false]);
  busyOne.eval("ns.GetModule('TownRun').Show(true)");
  expect(card(busyOne).shown, "nor does anything else show it").toBe(false);
});

it("without a timer a lost control looks for no flight", () => {
  const addon = busy();
  addon.world.setUnit("player", { taxi: true });
  addon.eval("__t = C_Timer C_Timer = nil");
  addon.fire("PLAYER_CONTROL_LOST");
  addon.eval("C_Timer = __t");
  addon.advance(1.5);
  expect([card(addon).shown, addon.eval("return #ns.errors")], "no card, no error").toEqual([false, 0]);
});

it("the info strip's count lists the reasons on hover and opens the card on a click, not in a fight", () => {
  const addon = busy();
  addon.eval("ns.GetModule('TownRun').Refresh()");
  // The count's tooltip lines.
  const tip = () => addon.eval(`local hit = ns.GetModule("InfoStrip").hits.town hit.__scripts.OnEnter(hit)
    local out = {} for i, l in ipairs(GameTooltip.__lines) do out[i] = l.text end hit.__scripts.OnLeave(hit) return out`);
  expect(tip(), "the reasons, then what a click does").toEqual([
    "Town run", "1 spell waiting at your trainer · 15s 0c", "0s 50c to sell: your grays and sell list", "Durability 20%",
    "Keep stocked: 1 short", "2 auctions ended: 1 sold, 1 came back", "Mail is waiting", "1 quest ready to turn in", "Click: the town run card",
  ]);
  addon.eval("local IS = ns.GetModule('InfoStrip') IS.Click(IS.hits.town, 'LeftButton')");
  expect(card(addon).shown, "a click: the card").toBe(true);
  addon.eval("local IS = ns.GetModule('InfoStrip') IS.Click(IS.hits.town, 'LeftButton')");
  addon.advance(0.5);
  expect(card(addon).shown, "again: away").toBe(false);
  addon.eval("local IS = ns.GetModule('InfoStrip') IS.Click(IS.hits.town, 'RightButton')");
  expect(card(addon).shown, "a right-click does nothing").toBe(false);
  setCombat(addon, true);
  expect(tip().at(-1), "H77-4: in a fight the hint says it waits").toBe("Click: the town run card (not in a fight)");
  addon.eval("local IS = ns.GetModule('InfoStrip') IS.Click(IS.hits.town, 'LeftButton')");
  expect([card(addon).shown, chatHas(addon, /The town run card doesn't open from Vanguard in a fight/)], "and a click there says so, no card").toEqual([false, true]);
});

it("on Retail the count takes the ammo row, since the Great Vault line takes the gold row's right", () => {
  const forever = loggedIn();
  const retail = loggedIn("", { client: RETAIL_CLIENT });
  // The strip row the count sits on.
  const row = (addon) => addon.eval("return ns.GetModule('InfoStrip').BLOCKS.town[1]");
  expect([row(forever), row(retail)], "row 2 on WoW Forever, row 3 on Retail").toEqual([2, 3]);
});

// The texts of the card's lines that have a "Not for this reason" cross beside them.
const asides = (addon) => addon.eval(`local c, out = Vanguard_TownRun, {}
  for i, b in ipairs(c.asides) do if b:IsShown() then out[#out + 1] = c.lines[i]:GetText() end end return out`);
// Clicks the cross beside the card's line that reads `text`.
const setAside = (addon, text) => addon.eval(`for i, fs in ipairs(Vanguard_TownRun.lines) do
  if fs:IsShown() and fs:GetText() == "${text}" then Vanguard_TownRun.asides[i]:GetScript("OnClick")(Vanguard_TownRun.asides[i], "LeftButton") end end`);
// Sets the worn chest's durability (percent).
const wear = (addon, percent) => addon.eval(`__wfgWorld.inventory[5].durability = ${percent}`);

it("Not for this reason: each reason on the card has a cross, with a tooltip; one set aside leaves the card and the count", () => {
  const addon = busy();
  addon.slash("town");
  expect(asides(addon), "beside each reason, not beside where it points").toEqual([
    "1 spell waiting at your trainer · 15s 0c", "0s 50c to sell: your grays and sell list", "Durability 20%", "Keep stocked: 1 short",
    "2 auctions ended: 1 sold, 1 came back", "Mail is waiting", "1 quest ready to turn in",
  ]);
  addon.eval('local b = Vanguard_TownRun.asides[1] b:GetScript("OnEnter")(b)');
  expect(addon.eval("return { GameTooltip:IsShown(), GameTooltip.__lines[1].text }"), "what a click does").toEqual([true,
    "Not for this reason: it leaves the card until it grows, or until you log in again."]);
  addon.eval('local b = Vanguard_TownRun.asides[1] b:GetScript("OnLeave")(b)');
  expect(addon.eval("return GameTooltip:IsShown()"), "the tooltip goes with the mouse").toBe(false);
  setAside(addon, "Durability 20%");
  expect([card(addon).lines.includes("Durability 20%"), block(addon, "town").text, reasons(addon).length], "off the card and the count").toEqual([false, "Town 6", 6]);
});

it("Not for this reason: a reason set aside comes back when its figure grows, or after it went away", () => {
  const addon = busy();
  addon.slash("town");
  setAside(addon, "Durability 20%");
  wear(addon, 25);
  expect(reasons(addon).some((r) => r.startsWith("Durability")), "better than when set aside: still aside").toBe(false);
  wear(addon, 15);
  expect(reasons(addon).includes("Durability 15%"), "worse: back").toBe(true);
  setAside(addon, "Durability 15%");
  wear(addon, 100);
  expect(reasons(addon).some((r) => r.startsWith("Durability")), "repaired: no reason").toBe(false);
  wear(addon, 40);
  expect(reasons(addon).includes("Durability 40%"), "worn again, if less than before: back, since it went away").toBe(true);
  setAside(addon, "0s 50c to sell: your grays and sell list");
  expect(reasons(addon).some((r) => r.includes("to sell")), "the grays set aside").toBe(false);
  addon.eval("__wfgWorld.bags[0][1].count = 3");
  expect(reasons(addon).includes("0s 75c to sell: your grays and sell list"), "more gold of grays: back").toBe(true);
});

it("Not for this reason: full bags set aside come back as the bags fill, with nothing more to sell", () => {
  const addon = loggedIn("", { savedVariables: SAVED });
  addon.eval("for bag = 0, 4 do __wfgWorld.bagSizes[bag] = 0 end __wfgWorld.bagSizes[0] = 3 __wfgWorld.bags[0][1] = { itemID = 159, count = 1 }");
  addon.slash("town");
  setAside(addon, "Bags: 2 slots free · 0s 0c to sell");
  expect(reasons(addon), "set aside").toEqual([]);
  addon.eval("__wfgWorld.bags[0][2] = { itemID = 159, count = 1 }");
  expect(reasons(addon), "one slot fewer free: back").toEqual(["Bags: 1 slot free · 0s 0c to sell"]);
});

it("Not for this reason: the crosses leave the reasons' text room, with every string a third longer", () => {
  const addon = createAddon({ savedVariables: SETUP_DONE + SAVED, textFit: true });
  addon.login();
  addon.eval(ALL);
  addon.world.addQuest({ questID: 7, title: "TEST-ONLY Done", isComplete: true });
  addon.advance(0.5);
  addon.slash("town");
  expect(addon.eval("return Vanguard_TownRun:IsVisible()"), "the card shows").toBe(true);
  expect(addon.textFit("Vanguard_TownRun"), "nothing cut, spilling or over a cross").toEqual([]);
});

it("Not for this reason: the crosses line up with the card's close button and each reason's first row", () => {
  const addon = createAddon({ savedVariables: SETUP_DONE + SAVED, fontMetrics: true });
  addon.login();
  addon.eval(ALL);
  addon.advance(0.5);
  addon.slash("town");
  // The crosses stand where their reasons' lines start, so the gaps between them follow those lines (a muted "where"
  // line between two, or none): their spacing is the lines', not a near miss to fix.
  expect(addon.align("Vanguard_TownRun").filter((m) => m.rule !== "uneven gap"), "no other near misses").toEqual([]);
  expect(addon.eval(`local c = Vanguard_TownRun local b, fs = c.asides[1], c.lines[1]
    return { b:GetRight() == c.close:GetRight(), b:GetTop() == fs:GetTop() }`), "the close button's right edge, the line's top").toEqual([true, true]);
});

it("the card counts its reasons in plain words: 1 reason, 7 reasons", () => {
  const addon = busy();
  addon.slash("town");
  expect(addon.eval("return Vanguard_TownRun.count:GetText()"), "seven").toBe("7 reasons");
  addon.eval("ns.GetModule('TownRun').MOST = 1 ns.GetModule('TownRun').Refresh()");
  expect(addon.eval("return Vanguard_TownRun.count:GetText()"), "one").toBe("1 reason");
});

it("the card keeps clear of the quest arrow: under it when the lane's spot would cover it, in the lane's spot otherwise", () => {
  const addon = busy();
  addon.eval(`__arrow = CreateFrame("Frame", nil, UIParent) __arrow:SetSize(212, 44)
    __arrow:SetPoint("TOP", UIParent, "TOP", 0, -230) __arrow:Show() ns.GetModule("QuestArrow").frame = __arrow`);
  addon.slash("town");
  // What the card hangs from: its point, the frame (the arrow, the lane's spot) and that frame's point.
  const hung = () => addon.eval("local p, rel, rp = Vanguard_TownRun:GetPoint(1) return { p, rel == __arrow and 'arrow' or rel == ns.Notices.Anchor() and 'lane' or 'other', rp }");
  expect(hung(addon), "an arrow moved onto the lane's spot: under the arrow").toEqual(["TOP", "arrow", "BOTTOM"]);
  expect(addon.eval("return Vanguard_TownRun:GetTop() <= __arrow:GetBottom()"), "nothing covered").toBe(true);
  addon.eval('Vanguard_TownRun:Hide() __arrow:ClearAllPoints() __arrow:SetPoint("TOP", UIParent, "TOP", 0, -150)');
  addon.slash("town");
  expect(hung(addon), "the arrow at its own default spot, over the lane's: the lane's spot").toEqual(["TOP", "lane", "TOP"]);
  addon.eval("Vanguard_TownRun:Hide() __arrow:Hide()");
  addon.slash("town");
  expect(hung(addon), "no arrow on screen: the lane's spot").toEqual(["TOP", "lane", "TOP"]);
});

it("H77-2: the sell list counts only while a merchant offers it; a gray on the list counts as a gray otherwise", () => {
  const addon = busy();
  addon.eval(`__wfgWorld.items[9003] = { name = "TEST-ONLY Cloth", quality = 1, sellPrice = 100 }
    __wfgWorld.bags[0][2] = { itemID = 9003, count = 1 }
    local list = ns.GetModule('Merchant').SellList() list[9003] = true list[9001] = true`);
  expect(reasons(addon)[1], "Offer to sell your sell list off (the default): the grays alone").toBe("0s 50c to sell: your grays and sell list");
  addon.eval("ns.Settings('Merchant').listSell = true");
  expect(reasons(addon)[1], "on: the listed cloth too, the listed rags once").toBe("1s 50c to sell: your grays and sell list");
  addon.eval("ns.SetModuleEnabled('Merchant', false)");
  expect(reasons(addon)[1], "Merchant helpers off: nothing offers the list").toBe("0s 50c to sell: your grays and sell list");
});

it("H77-3: a card that waited its turn and has no reason left by then stays away; one asked for still shows", () => {
  const addon = busy();
  // A notice on screen, so the card waits behind it.
  addon.eval(`__other = CreateFrame("Frame", nil, UIParent)
    ns.Notices.Post({ key = "TEST-ONLY", frame = __other, title = "TEST-ONLY", text = "x", show = function() __other:Show() return true end })
    ns.GetModule('TownRun').Show()`);
  expect([card(addon).shown, addon.eval("return ns.Notices.Waiting()")], "the card waits").toEqual([false, 1]);
  addon.eval("ns.GetModule('TownRun').Reasons = function() return {} end __other:Hide()");
  expect([card(addon).shown, addon.eval("return ns.Notices.Waiting()")], "its turn, nothing left: no empty card").toEqual([false, 0]);
  addon.slash("town");
  expect(card(addon).lines, "asked: the card says so").toEqual(["Nothing calls you to town right now."]);
});
