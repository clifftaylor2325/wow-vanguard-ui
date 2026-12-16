// places: Places (Modules/Places.lua), Where to get it (Modules/WhereToGet.lua), Item rules (Modules/ItemRules.lua) and
// What Vanguard remembers (Core/OptionsRemembers.lua), round three's phase B, in the TEST-ONLY headless client.

import { expect, it } from "vitest";
import { RETAIL_CLIENT } from "../lib/lua-harness.mjs";
import { BAG_FRAME, ITEMS_ENV, chatHas, expectErrors, loggedIn, setCombat } from "./helpers.mjs";

// TEST-ONLY: a wall clock, map waypoints that are recorded, and an item tooltip the Tooltips module fills.
const ENV = `
  __now = 1000000
  time = function() return __now end
  __set = {}
  C_Map.CanSetUserWaypointOnMap = function(id) return id ~= 99 end
  C_Map.SetUserWaypoint = function(p) __set[#__set + 1] = p end
  C_Map.GetUserWaypoint = function() return nil end
  C_Map.GetMapInfo = function(id) return { name = "TEST-ONLY Map " .. id } end
  UiMapPoint = { CreateFromCoordinates = function(id, x, y) return { id, x, y } end }
  __wfgWorld.items[4540] = { name = "TEST-ONLY Bread", stackCount = 20 }
  __wfgWorld.items[2589] = { name = "TEST-ONLY Linen" }
`;

// Trainer memory on (Town run's trainer reason and /vg trainers next read it).
const TRAINERS_ON = "VanguardDB.profiles = { Default = { SpellRanks = { trainerMemory = true } } }";

// Talks to a TEST-ONLY npc (`name`) and opens a window with `event`, then lets the burst settle.
function visit(addon, name, event, extra = "") {
  addon.eval(`__wfgWorld.units.npc = ${name ? `{ name = "${name}" }` : "nil"} ${extra}`);
  addon.fire(event);
  addon.advance(0.25);
}

// The spots kept, as [kind, name, zone, map, x, y], sorted.
const spots = (addon) => Object.values(addon.eval(`local out = {}
  for id, s in pairs(VanguardDB.places.spots) do out[#out + 1] = { s.k, s.n or false, s.z or false, s.m, s.x, s.y } end
  table.sort(out, function(a, b) return a[1] .. tostring(a[2]) < b[1] .. tostring(b[2]) end)
  return out`));

// Bread at Thomas Miller's: the merchant remembered by vendor memory, at the player's spot.
const BREAD = "__wfgWorld.merchant = { items = { { itemID = 4540, name = 'TEST-ONLY Bread' } } }";

// Places ------------------------------------------------------------------------------------------

it("each town service you use is remembered where you stood: merchant, trainer, bank, auction house, flight master, mailbox", () => {
  const addon = loggedIn(ENV);
  visit(addon, "Thomas Miller", "MERCHANT_SHOW", BREAD);
  visit(addon, "Archmage Test", "TRAINER_SHOW");
  visit(addon, "Banker Bob", "BANKFRAME_OPENED");
  visit(addon, "Auctioneer Ann", "AUCTION_HOUSE_SHOW");
  visit(addon, "Flight Fred", "TAXIMAP_OPENED");
  visit(addon, null, "MAIL_SHOW");
  const at = ["Elwynn Forest", 37, 0.4567, 0.123];
  expect(spots(addon), "one spot per service; a mailbox has no name").toEqual([
    ["auction", "Auctioneer Ann", ...at], ["bank", "Banker Bob", ...at], ["flight", "Flight Fred", ...at],
    ["mailbox", false, ...at], ["trainer", "Archmage Test", ...at], ["vendor", "Thomas Miller", ...at],
  ]);
  addon.eval("__wfgWorld.zone.x = 0.5");
  visit(addon, "Thomas Miller", "MERCHANT_SHOW", BREAD);
  expect([spots(addon).length, spots(addon)[5][4]], "a second visit moves the spot, it doesn't add one").toEqual([6, 0.5]);
});

it("no spot is kept inside a dungeon, for a hidden name or zone, for a window opened and closed in a fight, or with the module off", () => {
  const addon = loggedIn(ENV);
  addon.eval("local real = C_Map.GetPlayerMapPosition C_Map.GetPlayerMapPosition = function() return nil end __real = real");
  visit(addon, "Thomas Miller", "MERCHANT_SHOW", BREAD);
  addon.eval("C_Map.GetPlayerMapPosition = __real C_Map.GetBestMapForUnit = function() return nil end");
  visit(addon, "Thomas Miller", "MERCHANT_SHOW", BREAD);
  addon.eval("C_Map.GetBestMapForUnit = function() return 37 end");
  visit(addon, null, "TRAINER_SHOW");
  addon.eval("__realZone = GetZoneText GetZoneText = function() return nil end");
  visit(addon, "Thomas Miller", "MERCHANT_SHOW", BREAD);
  addon.eval("GetZoneText = __realZone");
  setCombat(addon, true);
  visit(addon, "Thomas Miller", "MERCHANT_SHOW", BREAD);
  addon.eval("__wfgWorld.units.npc = nil");
  setCombat(addon, false);
  addon.eval("ns.SetModuleEnabled('Places', false)");
  visit(addon, "Thomas Miller", "MERCHANT_SHOW", BREAD);
  expect(spots(addon), "nothing kept").toEqual([]);
});

it("a window opened in a fight is kept when the fight ends, where you stand, while its npc is still there; a mailbox is not", () => {
  const addon = loggedIn(ENV);
  setCombat(addon, true);
  visit(addon, "Thomas Miller", "MERCHANT_SHOW", BREAD);
  visit(addon, null, "MAIL_SHOW");
  expect(spots(addon), "nothing in the fight: Places sleeps in fights").toEqual([]);
  addon.eval("__wfgWorld.units.npc = { name = 'Thomas Miller' }");
  setCombat(addon, false);
  const at = ["Elwynn Forest", 37, 0.4567, 0.123];
  expect(spots(addon), "the merchant once it ended; the mailbox has no npc to show you stayed").toEqual([["vendor", "Thomas Miller", ...at]]);
});

it("H79-c-2 a merchant and then a trainer in one fight: no merchant is kept under the npc there when it ends", () => {
  const addon = loggedIn(ENV);
  setCombat(addon, true);
  visit(addon, "Thomas Miller", "MERCHANT_SHOW", BREAD);
  visit(addon, null, "MERCHANT_CLOSED");
  visit(addon, "Archmage Test", "TRAINER_SHOW");
  setCombat(addon, false);
  const at = ["Elwynn Forest", 37, 0.4567, 0.123];
  expect(spots(addon), "the merchant closed in the fight; the trainer still open is kept").toEqual([["trainer", "Archmage Test", ...at]]);
});

it("H79-c-2 two service windows still open at a fight's end: neither is kept under the npc there", () => {
  const addon = loggedIn(ENV);
  setCombat(addon, true);
  visit(addon, "Thomas Miller", "MERCHANT_SHOW", BREAD);
  visit(addon, "Archmage Test", "TRAINER_SHOW");
  setCombat(addon, false);
  expect(spots(addon), "the npc read now is only the last one's").toEqual([]);
});

it("H84-R1-1 a merchant opened and closed in a fight, then a quest giver talked to: no merchant spot under the quest giver's name", () => {
  const addon = loggedIn(ENV);
  setCombat(addon, true);
  visit(addon, "Thomas Miller", "MERCHANT_SHOW", BREAD);
  visit(addon, null, "MERCHANT_CLOSED");
  visit(addon, "TEST-ONLY Quest Giver", "GOSSIP_SHOW");
  setCombat(addon, false);
  expect(spots(addon), "the merchant's window closed in the fight: the npc read now may be anyone").toEqual([]);
  visit(addon, null, "MERCHANT_CLOSED");
  expect(spots(addon), "a close out of a fight notes nothing").toEqual([]);
});

it("Show puts the game's arrow on a spot and says where; a spot gone or a map without waypoints says why", () => {
  const addon = loggedIn(ENV);
  visit(addon, "Thomas Miller", "MERCHANT_SHOW", BREAD);
  const id = addon.eval("return ns.Places.Find('vendor', 'Thomas Miller')");
  addon.clearChat();
  addon.eval(`ns.Links.Open("place:${id}")`);
  expect(addon.eval("return __set[1]"), "the waypoint on the spot").toEqual([37, 0.4567, 0.123]);
  expect(chatHas(addon, /Waypoint: TEST-ONLY Map 37 45\.7, 12\.3 \(Thomas Miller \(Elwynn Forest, Goldshire\)\)\./), "chat says where").toBe(true);
  addon.eval(`VanguardDB.places.spots[${id}].m = 99`);
  addon.eval(`ns.Places.Show(${id})`);
  expect(chatHas(addon, /Can't put a waypoint on Thomas Miller \(Elwynn Forest, Goldshire\)\./), "that map can't hold one").toBe(true);
  addon.eval("ns.Places.Show(12345)");
  expect(chatHas(addon, /doesn't know where that is any more/), "a spot that's gone").toBe(true);
});

it("past the cap, the spots seen longest ago are forgotten; Forget empties them", () => {
  const addon = loggedIn(ENV);
  addon.eval("ns.Places.MAX = 10");
  for (let i = 1; i <= 11; i++) addon.eval(`__now = ${1000000 + i} ns.Places.Remember({ k = "vendor", n = "TEST-ONLY ${i}", m = 37, x = 0.1, y = 0.1, t = __now })`);
  expect(addon.eval("return { (ns.Places.Count()) }")[0], "pruned to nine").toBe(9);
  expect(addon.eval("return ns.Places.Find('vendor', 'TEST-ONLY 1') == nil and ns.Places.Find('vendor', 'TEST-ONLY 11') ~= nil"), "the oldest went").toBe(true);
  addon.eval("VanguardDB.places.spots.bad = { k = 'vendor' } VanguardDB.places.spots.untimed = { k = 'vendor', n = 'TEST-ONLY 11', m = 37, x = 0.1, y = 0.1 }");
  expect(addon.eval("return ns.Places.Find('vendor', 'TEST-ONLY 11') ~= 'untimed' and (ns.Places.Count())"), "a damaged spot is passed over").toBe(9);
  addon.eval("ns.Places.Prune()");
  addon.eval("ns.Places.Forget()");
  expect(addon.eval("return { ns.Places.Count() }"), "none left").toEqual([0, 0]);
});

it("chat lines that name a merchant or trainer end in Show: /vg stock, /vg trainers next and the options search", () => {
  const addon = loggedIn(ENV, { savedVariables: TRAINERS_ON });
  visit(addon, "Thomas Miller", "MERCHANT_SHOW", BREAD);
  addon.eval(`VanguardCharDB.stockList = { [4540] = 5 }
    __wfgWorld.trainer = { services = { { name = "TEST-ONLY Blink", rank = "Rank 1", level = 62, cost = 100, available = false } } }`);
  visit(addon, "Archmage Test", "TRAINER_SHOW");
  addon.clearChat();
  addon.slash("stock");
  addon.slash("trainers next");
  const raw = addon.chatRaw().join("\n");
  expect(raw, "the stock line's Show").toMatch(/Keep 5 × TEST-ONLY Bread — sold by Thomas Miller \(Elwynn Forest, Goldshire\) .*addon:Vanguard:go:place:\d+\|hShow/);
  expect(raw, "the trainer line's Show").toMatch(/TEST-ONLY Blink Rank 1 \(Archmage Test, Elwynn Forest, Goldshire\) .*place:\d+\|hShow/);
  addon.clearChat();
  addon.eval("ns.Options.AddMemoryHits({}, 'bread', 10)");
  addon.eval("local hits = {} ns.Options.AddMemoryHits(hits, 'bread', 10) hits[1].memory()");
  expect(addon.chatRaw().join("\n"), "the options search's Sold by line").toMatch(/Sold by Thomas Miller .*place:\d+\|hShow/);
});

it("a merchant's tooltip says you used them and when, and the Keep stocked items they sell that you're short of", () => {
  const addon = loggedIn(ENV);
  visit(addon, "Thomas Miller", "MERCHANT_SHOW", BREAD);
  addon.eval("VanguardCharDB.stockList = { [4540] = 5, [2589] = 3 } __now = __now + 3 * 86400");
  addon.world.setUnit("mouseover", { name: "Thomas Miller", reaction: 5 });
  // The tooltip's lines for the mouseover.
  const lines = () => Object.values(addon.eval("GameTooltip.__lines = {} ns.Places.UnitLines(GameTooltip, 'mouseover') local out = {} for i, l in ipairs(GameTooltip.__lines) do out[i] = l.text end return out"));
  expect(lines(), "what you use them for, and the bread you're short of").toEqual(["Your merchant · last here 3 days ago", "You buy here: TEST-ONLY Bread (5 short)"]);
  addon.world.setUnit("mouseover", { name: "TEST-ONLY Stranger", reaction: 5 });
  expect(lines(), "someone you never used").toEqual([]);
  addon.world.setUnit("mouseover", { name: "Thomas Miller", reaction: 5, isPlayer: true });
  expect(lines(), "a player of that name").toEqual([]);
  addon.eval("ns.GetModule('Places').settings.tooltip = false");
  addon.world.setUnit("mouseover", { name: "Thomas Miller", reaction: 5 });
  expect(lines(), "the switch").toEqual([]);
  addon.eval("ns.GetModule('Places').settings.tooltip = true");
  setCombat(addon, true);
  expect(lines(), "not in a fight").toEqual([]);
});

it("the Tooltips module runs the unit lines other modules add", () => {
  const addon = loggedIn(ENV);
  addon.eval(`GameTooltip.GetUnit = function() return "TEST-ONLY", "mouseover" end
    ns.GetModule("Tooltips").AddUnitLines(function(tt) tt:AddLine("TEST-ONLY added") end)`);
  addon.world.setUnit("mouseover", { name: "TEST-ONLY Boar", reaction: 2 });
  addon.eval("GameTooltip.__lines = {} ns.GetModule('Tooltips').OnUnit(GameTooltip)");
  expect(addon.eval("local out = {} for i, l in ipairs(GameTooltip.__lines) do out[i] = l.text end return out"), "the added line").toContain("TEST-ONLY added");
});

it("on WoW Retail Places keeps spots too, with no trainer memory there", () => {
  const addon = loggedIn(ENV, { client: RETAIL_CLIENT });
  visit(addon, "Thomas Miller", "MERCHANT_SHOW", BREAD);
  expect(spots(addon).map((s) => s[0]), "the merchant").toEqual(["vendor"]);
});

// Where to get it ---------------------------------------------------------------------------------

// A TEST-ONLY world short of linen: 3 in the bags, 12 in the bank (read a day ago), 20 on Thane and 5 on Ann (read two
// days ago), a merchant who sells it and an auction price.
const LINEN = `
  __wfgWorld.bags[0][1] = { itemID = 2589, count = 3 }
  local IV = ns.GetModule("Inventory")
  IV.Mine().bank, IV.Mine().bankRead = { [2589] = 12 }, __now - 86400
  IV.Characters().Thane = { class = "WARRIOR", bags = { [2589] = 20 }, updated = __now - 2 * 86400 }
  IV.Characters().Ann = { class = "PRIEST", bags = {}, bank = { [2589] = 5 } }
  ns.GetModule("VendorMemory").Remember(2589, { n = "Wynne Larson", z = "Stormwind City", t = __now })
  ns.Places.Remember({ k = "vendor", n = "Wynne Larson", z = "Stormwind City", m = 84, x = 0.5, y = 0.5, t = __now })
  ns.AuctionPrices.House().prices[2589] = { min = 210, t = __now }
`;

// The ladder's rungs for linen, as their texts.
const rungs = (addon, want = 40) => Object.values(addon.eval(`local out = {} for i, r in ipairs(ns.WhereToGet.Ladder(2589, ${want})) do out[i] = r.text end return out`));

// A tooltip's line texts, as the stub keeps them.
const tipLines = (addon) => Object.values(addon.eval("local out = {} for i, l in ipairs(GameTooltip.__lines or {}) do out[i] = l.text end return out"));

it("the shortage ladder goes bags, bank, other characters, merchant, auction, each with when it was read", () => {
  const addon = loggedIn(ENV + LINEN);
  addon.advance(1);
  expect(rungs(addon).join(" | "), "every rung").toEqual([
    "3 in your bags", "12 in your bank, read yesterday", "20 on Thane, read 2 days ago", "5 on Ann",
    "Sold by Wynne Larson (Stormwind City)", "Auction: about 2s 10c each, read today",
  ].join(" | "));
  addon.eval("ns.WhereToGet.ALTS = 1 ns.SetModuleEnabled('Inventory', false)");
  expect(rungs(addon), "Inventory off: no bank or alts").toEqual(["3 in your bags", "Sold by Wynne Larson (Stormwind City)", "Auction: about 2s 10c each, read today"]);
  expect(rungs(addon).length, "nothing known of another item").toBe(3);
  expect(Object.values(addon.eval("return ns.WhereToGet.Ladder(1, 1)")).length, "an item nobody knows").toBe(0);
});

it("the ladder in chat has its buttons as links, and /vg where asks for an item", () => {
  const addon = loggedIn(ENV + LINEN);
  addon.advance(1);
  addon.clearChat();
  addon.slash("where item:2589");
  const raw = addon.chatRaw().join("\n");
  expect(raw, "the heading: one more than you carry when it isn't on Keep stocked").toMatch(/TEST-ONLY Linen · need 1/);
  for (const link of ["bankrun|hBank run", "note:Thane:2589:1|hLeave a note", "place:\\d+|hShow", "run:ah restock|hBuy list"]) expect(raw, link).toMatch(new RegExp(link.replace(/\|/g, "\\|")));
  addon.clearChat();
  addon.slash("where");
  expect(chatHas(addon, /Usage: \/vg where <shift-click an item>/), "usage").toBe(true);
  addon.slash("where 1");
  expect(chatHas(addon, /Nowhere Vanguard knows of yet\./), "an item nobody knows").toBe(true);
  addon.eval("VanguardCharDB.stockList = { [2589] = 10 }");
  addon.clearChat();
  addon.slash("where 2589");
  expect(chatHas(addon, /TEST-ONLY Linen · need 7/), "on Keep stocked: what the list still wants").toBe(true);
  addon.eval("GameTooltip.__lines = {} ns.WhereToGet.AddLines(GameTooltip, 2589, 0)");
  expect(tipLines(addon)[0], "a tooltip for an item you carry enough of").toBe("TEST-ONLY Linen · you carry enough");
  addon.clearChat();
  addon.eval("ns.WhereToGet.MOST = 1 ns.WhereToGet.SayAll({ { id = 2589, short = 5 }, { id = 1, short = 2 } })");
  expect(chatHas(addon, /\+1 more/), "past the most, how many more").toBe(true);
});

it("the bank rung's link runs Bank run at the bank, and says where to go elsewhere", () => {
  const addon = loggedIn(ENV + LINEN);
  addon.clearChat();
  addon.eval('ns.Links.Open("bankrun")');
  expect(chatHas(addon, /Open the bank: Bank run, under its window/), "away from the bank").toBe(true);
  addon.eval("ns.GetModule('Errands').bankOpen = true __ran = 0 ns.GetModule('Errands').BankRun = function() __ran = __ran + 1 end");
  addon.eval('ns.Links.Open("bankrun")');
  expect(addon.eval("return __ran"), "at the bank").toBe(1);
});

it("a note for another character shows on their Town run until they hold that many fewer", () => {
  const addon = loggedIn(ENV + LINEN);
  addon.clearChat();
  addon.eval('ns.Links.Open("note:Thane:2589:15")');
  expect(chatHas(addon, /Note left for Thane: send 15 TEST-ONLY Linen to Tester\. It shows on their Town run\./), "chat says so").toBe(true);
  addon.eval('ns.Links.Open("note:bad")');
  expect(addon.eval("return { ns.WhereToGet.NoteCount() }")[0], "one note").toBe(1);
  addon.eval('__wfgWorld.units.player.name = "Thane" __wfgWorld.bags[0][1] = { itemID = 2589, count = 20 }');
  // The Town run's note reason, as text and where.
  const reason = () => addon.eval("local TR = ns.GetModule('TownRun') TR.Refresh() for _, r in ipairs(TR.reasons) do if r.text:find('note') then return r.text .. ' | ' .. r.where end end return false");
  expect(reason(), "Thane's Town run").toBe("1 note from your characters: send by mail | 15 TEST-ONLY Linen to Tester");
  addon.eval("__wfgWorld.bags[0][1] = { itemID = 2589, count = 5 }");
  expect(reason(), "a low count Inventory has not read yet (bags still loading at login) keeps the note").toContain("1 note");
  addon.eval("__now = __now + 60 ns.GetModule('Inventory').Scan()");
  expect(reason(), "sent, and read after the note: the note is done").toBe(false);
  expect(addon.eval("return { ns.WhereToGet.NoteCount() }")[0], "and gone").toBe(0);
  addon.eval('ns.WhereToGet.LeaveNote("Thane", 2589, 1) ns.WhereToGet.ForgetNotes()');
  expect(addon.eval("return { ns.WhereToGet.NoteCount() }")[0], "Forget").toBe(0);
});

it("the Keep stocked window's rows show the ladder on hover and Show the merchant", () => {
  const addon = loggedIn(ENV + LINEN);
  addon.eval("VanguardCharDB.stockList = { [2589] = 10, [4540] = 2 } ns.GetModule('Errands').StockWindow.Open()");
  const row = "ns.GetModule('Errands').StockWindow.frame.rows[1]";
  expect(addon.eval(`local r = ${row} return { r.id, r.show:IsShown(), ns.GetModule('Errands').StockWindow.frame.rows[2].show:IsShown() }`), "linen's Show; bread's merchant has no spot").toEqual([2589, true, false]);
  addon.hover(row);
  expect(tipLines(addon).slice(0, 2), "the ladder for 7 more").toEqual(["TEST-ONLY Linen · need 7", "  3 in your bags"]);
  addon.hover(null);
  addon.eval(`${row}.id = nil ${row}:GetScript("OnEnter")(${row})`);
  addon.click(`${row}.show`);
  expect(addon.eval("return __set[1]"), "Show puts the arrow on the merchant").toEqual([84, 0.5, 0.5]);
});

it("the craft queue's note shows the ladder for each reagent short, and a click says it in chat", () => {
  const addon = loggedIn(ENV + LINEN);
  addon.eval(`local CQ = ns.GetModule("CraftQueue") CQ.Build() __short = { { id = 2589, short = 40 } } CQ.Short = function() return __short end`);
  addon.hover("ns.GetModule('CraftQueue').frame.noteHit");
  expect(tipLines(addon).slice(0, 3), "where to get it").toEqual(["Where to get it", "TEST-ONLY Linen · need 40", "  3 in your bags"]);
  addon.hover(null);
  addon.clearChat();
  addon.click("ns.GetModule('CraftQueue').frame.noteHit");
  expect(chatHas(addon, /TEST-ONLY Linen · need 40/), "in chat").toBe(true);
  addon.eval("__short = {} GameTooltip.__lines = {}");
  addon.hover("ns.GetModule('CraftQueue').frame.noteHit");
  expect(tipLines(addon), "nothing short: no tooltip").toEqual([]);
});

it("Instance prep's door card rows show the ladder on hover", () => {
  const addon = loggedIn(ENV + LINEN);
  addon.eval("VanguardCharDB.stockList = { [2589] = 10 }");
  addon.slash("prep");
  addon.advance(0.5);
  addon.eval("for _, r in ipairs(ns.GetModule('InstancePrep').card.rows) do if r.id == 2589 then ns.__row = r end end");
  const row = "ns.__row";
  addon.hover(row);
  expect(tipLines(addon).slice(0, 2), "the ladder").toEqual(["TEST-ONLY Linen · need 7", "  3 in your bags"]);
  addon.hover(null);
  addon.eval(`local r = ${row} r.id = nil r:GetScript("OnEnter")(r)`);
});

it("the Town run card's reasons Show the trainer and the mailbox you used here", () => {
  const addon = loggedIn(ENV, { savedVariables: TRAINERS_ON });
  addon.eval(`__wfgWorld.trainer = { services = { { name = "TEST-ONLY Blink", rank = "Rank 1", level = 60, cost = 100 } } }`);
  visit(addon, "Archmage Test", "TRAINER_SHOW");
  visit(addon, null, "MAIL_SHOW");
  addon.eval("__wfgWorld.trainer = nil __wfgWorld.newMail = true");
  addon.slash("town");
  // Each Town run Show button's place, or false when hidden.
  const shows = () => Object.values(addon.eval("local out = {} for i, b in ipairs(Vanguard_TownRun.shows) do out[i] = b:IsShown() and b.place or false end return out"));
  const shown = shows().filter(Boolean);
  expect(shown.length, "the trainer's where line and the mail line").toBe(2);
  addon.eval("for i = #Vanguard_TownRun.shows, 1, -1 do local b = Vanguard_TownRun.shows[i] if b:IsShown() then ns.__show = b end end");
  addon.click("ns.__show");
  expect(addon.eval("return __set[1]"), "the arrow on the trainer").toEqual([37, 0.4567, 0.123]);
  expect(addon.textFit("Vanguard_TownRun"), "nothing cut or drawn over").toEqual([]);
});

// Item rules --------------------------------------------------------------------------------------

// A table from Lua with its warnings as a list (an empty one comes back as an object).
const withList = (t) => ({ ...t, warnings: Object.values(t.warnings) });

// The Item rules window's switches (caption and state), lines and shown warnings.
const rules = (addon) => withList(addon.eval(`local f = Vanguard_ItemRules local out = { name = f.name:GetText(), switches = {}, lines = {}, warnings = {} }
  for i, r in ipairs(f.switches) do out.switches[i] = r.label:GetText() .. (r.get() and " [on]" or " [off]") end
  for i, fs in ipairs(f.lines) do out.lines[i] = fs:GetText() end
  for _, fs in ipairs(f.warnings) do if fs:IsShown() then out.warnings[#out.warnings + 1] = fs:GetText() end end
  return out`));

// A mail preset that takes linen to Thane, a bag group holding it and a price alert on it.
const RULES_ENV = `
  ns.Settings("MailTools", ns.GetModule("MailTools").defaults).presets = { { name = "Cloth", to = "Thane", words = "linen" } }
  ns.Settings("Bags", ns.GetModule("Bags").defaults).categories = { { name = "Tailoring", items = { [2589] = true } } }
  ns.AuctionPrices.Store().lists.Mats = { { term = 2589, alert = true, maxPrice = 150 } }
`;

it("Item rules shows every rule on an item, whose each is, and warns when two pull against each other", () => {
  const addon = loggedIn(ENV + RULES_ENV);
  addon.slash("rules item:2589");
  expect(rules(addon), "nothing switched on yet").toEqual({ name: "TEST-ONLY Linen", switches: [
    "On your sell list · this character [off]", "Not for sale at the auction house · the account [off]", "Keep stocked · this character [off]",
    "Goes to the bank · this character [off]", "On your wanted list · this character [off]",
  ], lines: ["Mail: preset Cloth (to Thane) · the profile", "Bag group: Tailoring · the profile", "Price alert at 1s 50c or less · the account"], warnings: [] });
  addon.eval("ns.__sw = Vanguard_ItemRules.switches[1]"); addon.click("ns.__sw");
  addon.eval("ns.__sw = Vanguard_ItemRules.switches[3]"); addon.click("ns.__sw");
  addon.eval("ns.__sw = Vanguard_ItemRules.switches[2]"); addon.click("ns.__sw");
  addon.eval("ns.__sw = Vanguard_ItemRules.switches[4]"); addon.click("ns.__sw");
  const now = rules(addon);
  expect(now.switches, "the switches put it on the lists").toEqual([
    "On your sell list · this character [on]", "Not for sale at the auction house · the account [on]", "Keep stocked (20) · this character [on]",
    "Goes to the bank · this character [on]", "On your wanted list · this character [off]",
  ]);
  expect(addon.eval("return { VanguardCharDB.sellList[2589], VanguardCharDB.stockList[2589], ns.GetModule('AuctionHelper').IsNotForSale(2589), VanguardCharDB.bankList[2589] }"), "the lists themselves").toEqual([true, 20, true, true]);
  addon.eval("ns.__sw = Vanguard_ItemRules.switches[4]"); addon.click("ns.__sw");
  expect(addon.eval("return VanguardCharDB.bankList[2589] or false"), "off the bank list again").toBe(false);
  expect(now.warnings, "three clashes").toEqual([
    "Sold and kept stocked: a merchant sells what Keep stocked buys back.", "Sold and mailed: a mail preset sends what your sell list sells.",
    "Kept stocked and mailed: a mail preset sends away what Keep stocked buys.",
  ]);
  addon.eval("ns.__sw = Vanguard_ItemRules.switches[1]"); addon.click("ns.__sw");
  expect(rules(addon).warnings.length, "off the sell list: one clash left").toBe(1);
  expect(addon.textFit("Vanguard_ItemRules"), "nothing cut or drawn over").toEqual([]);
  addon.click("Vanguard_ItemRules.done");
  expect(addon.frame("Vanguard_ItemRules").visible, "Done closes it").toBe(false);
});

it("Item rules with nothing set says so, and opens from the bag's Groups menu with an item held, or a drop on its slot", () => {
  const addon = loggedIn(ENV);
  addon.eval("__wfgWorld.cursor = nil");
  addon.eval("ns.ItemRules.OpenHeld()");
  expect(chatHas(addon, /Pick up an item in your bags first/), "nothing held").toBe(true);
  addon.eval("GetCursorInfo = function() return 'item', 4540 end ClearCursor = function() GetCursorInfo = function() end end");
  addon.eval("ns.ItemRules.OpenHeld()");
  expect(rules(addon).lines, "bread: no rules").toEqual(["Mail: no preset takes it · the profile", "Bag group: none · the profile", "Price alert: none · the account"]);
  addon.eval("GetCursorInfo = function() return 'item', 2589 end");
  addon.click("Vanguard_ItemRules.slot");
  expect(rules(addon).name, "a drop on the slot").toBe("TEST-ONLY Linen");
  addon.eval("Vanguard_ItemRules.slot:GetScript('OnReceiveDrag')(Vanguard_ItemRules.slot)");
  addon.slash("rules");
  expect(chatHas(addon, /Usage: \/vg rules <shift-click an item>/), "usage").toBe(true);
  addon.eval("__wfgWorld.items[2589] = nil __wfgWorld.items[2589] = { }");
  expect(Object.values(addon.eval("return ns.ItemRules.MailPresets(77777)")), "an item the client hasn't named").toEqual([]);
});

it("the bag's Groups menu has Rules for held item", () => {
  const addon = loggedIn(ITEMS_ENV + BAG_FRAME + ENV);
  addon.eval("__openBag() GetCursorInfo = function() return 'item', 4540 end ClearCursor = function() GetCursorInfo = function() end end");
  addon.eval('ns.GetModule("Bags").tools.groups:Click()');
  addon.eval("for _, b in ipairs(Vanguard_Menu.items) do if b:IsShown() and b.text:GetText() == 'Rules for held item' then ns.__rules = b end end");
  addon.click("ns.__rules");
  expect([addon.frame("Vanguard_ItemRules").visible, addon.eval("return Vanguard_ItemRules.id")], "the held bread's rules").toEqual([true, 4540]);
});

// What Vanguard remembers -------------------------------------------------------------------------

// The tab's memory rows: label and detail.
const memories = (addon) => Object.values(addon.eval(`local out = {}
  for _, row in ipairs(ns.Options.Remembers.Rows()) do if row[1] == "memory" then out[#out + 1] = row[2] .. " | " .. ns.Options.Remembers.Detail(row.line) end end
  return out`));

it("What Vanguard remembers lists each memory with whose it is and how fresh, and Forget asks, then empties it", () => {
  const addon = loggedIn(ENV + LINEN, { savedVariables: TRAINERS_ON });
  visit(addon, "Thomas Miller", "MERCHANT_SHOW", BREAD);
  addon.eval("VanguardCharDB.sellList = { [2589] = true } ns.WhereToGet.LeaveNote('Thane', 2589, 3) __now = __now + 3 * 86400");
  expect(memories(addon), "every memory").toEqual([
    "Merchants: 2 · items they sell: 2 | the account · 3 days ago", "Spells your trainers teach: 0 | the account",
    "Places you used: 2 | the account · 3 days ago", "Herbs, ore and chests you found: 0 | the account",
    "Items seen drop in dungeons: 0 | the account", "Your characters' bags and banks: 3 | this realm and side · 3 days ago",
    "Quests turned in: 0 | the account", "Items with an auction price: 1 | this realm and side · 3 days ago",
    "Auction ledger entries: 0 | this realm and side", "Items not for sale: 0 | the account", "Items on your sell list: 1 | this character",
    "Items on Keep stocked: 0 | this character", "Items on your wanted list: 0 | this character", "Notes for your characters: 1 | this realm and side · 3 days ago", "Recent waypoints: 0 | the profile",
  ]);
  expect(Object.values(addon.eval("local out = {} for _, row in ipairs(ns.Options.Remembers.Rows()) do if row[1] == 'subhead' then out[#out + 1] = row[2] end end return out")), "in four groups").toEqual(["Places and people", "Your characters", "The auction house", "Your lists"]);
  addon.slash("remembers");
  expect(addon.eval("return ns.Options.current"), "the General page").toBe("general");
  expect(addon.textFit(null).filter((f) => /Merchants|Forget|account/.test(f.text)), "the rows fit").toEqual([]);
  addon.eval("local rows = ns.Options.Remembers.Lines() ns.Options.Remembers.AskForget(rows[1])");
  addon.click("Vanguard_Question.confirm");
  expect(memories(addon)[0], "merchants forgotten").toBe("Merchants: 0 · items they sell: 0 | the account");
  addon.eval("for _, line in ipairs(ns.Options.Remembers.Lines()) do line[4]() end");
  expect(memories(addon).map((m) => m.match(/: (\d+)/)[1]), "everything forgotten").toEqual(Array(15).fill("0"));
});

it("the ledger's memory opens the ledger anywhere, and a memory that fails to read is skipped", () => {
  expectErrors(/^what Vanguard remembers: eval:\d+: TEST-ONLY broken memory$/);
  const addon = loggedIn(ENV);
  addon.eval("for _, line in ipairs(ns.Options.Remembers.Lines()) do if line[5] then line[5]() end end");
  expect(addon.frame("Vanguard_LedgerWindow").visible, "the ledger").toBe(true);
  addon.eval("table.insert(ns.Options.Remembers.MEMORIES, function() error('TEST-ONLY broken memory') end)");
  expect(memories(addon).length, "the rest still show").toBe(15);
  addon.eval("ns.Options.Remembers.ForgetLedger()");
});

it("on WoW Retail there is no trainer memory line", () => {
  const addon = loggedIn(ENV, { client: RETAIL_CLIENT });
  expect(memories(addon).some((m) => m.startsWith("Trainers")), "no trainers").toBe(false);
});
