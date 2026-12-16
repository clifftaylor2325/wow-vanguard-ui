// plan: Paste a plan (Modules/Plan.lua, Modules/PlanSteps.lua), Vanguard's real Lua in the TEST-ONLY headless client
// (scripts/lib/lua-harness.mjs): a plan of plain lines pasted into the import box runs on a card, each step ticked
// when the game shows it done (or by hand), the arrow pointed at the step you are on, kept per character.

import { expect, it } from "vitest";
import { CLICK_LUA, chatHas, loggedIn, setCombat } from "./helpers.mjs";
import { lifecycleCases } from "./lifecycle-helpers.mjs";

// TEST-ONLY maps and waypoints: the player on Elwynn Forest (37) at 45.67, 12.3; every waypoint set is recorded.
const WORLD = `
  __set = {}
  C_Map.GetMapInfo = function(id) if id == 37 then return { mapID = 37, name = "TEST-ONLY Elwynn", parentMapID = 13 } end end
  C_Map.GetMapChildrenInfo = function() return { { mapID = 37, name = "TEST-ONLY Elwynn" } } end
  C_Map.CanSetUserWaypointOnMap = function() return true end
  C_Map.SetUserWaypoint = function(p) table.insert(__set, p) end
  UiMapPoint = { CreateFromCoordinates = function(id, x, y) return { id, x, y } end }
  C_SuperTrack = { SetSuperTrackedUserWaypoint = function(on) __tracked = on end }
`;

// A logged-in client with the TEST-ONLY maps and the click helper; saved adds saved variables.
const ready = (saved = "") => loggedIn(`${CLICK_LUA} ${WORLD}`, { savedVariables: saved });

// Pastes text into /vg import's box and presses Import.
const paste = (addon, text) => {
  addon.slash("import");
  addon.eval(`Vanguard_TextEdit:SetText(${JSON.stringify(text)}) Vanguard_TextDialog.primary:GetScript("OnClick")(Vanguard_TextDialog.primary)`);
};

// The card: shown, its title and its shown lines.
const card = (addon) => addon.eval(`local c, out = Vanguard_PlanCard, {}
  for _, fs in ipairs(c.lines) do if fs:IsShown() then table.insert(out, fs:GetText()) end end
  return { shown = c:IsShown(), title = c.title:GetText(), lines = out }`);

// The card's shown buttons' labels, top down.
const buttons = (addon) => addon.eval(`local out = {}
  for _, b in ipairs(Vanguard_PlanCard.buttons) do if b:IsShown() then table.insert(out, b.text:GetText()) end end
  return out`);

// Presses the card's button labelled `label`.
const press = (addon, label) => addon.eval(`for _, b in ipairs(Vanguard_PlanCard.buttons) do
  if b:IsShown() and b.text:GetText() == ${JSON.stringify(label)} then b:GetScript("OnClick")(b) return true end end`);

// The waypoints set so far, as "map x y" with x and y in map percent.
const spots = (addon) => Object.values(addon.eval("local out = {} for i, p in ipairs(__set) do out[i] = string.format('%d %.1f %.1f', p[1], p[2] * 100, p[3] * 100) end return out"));

// Moves the player to x, y on map 37 and lets the spot's look run.
const walk = (addon, x, y) => {
  addon.eval(`__wfgWorld.zone.x, __wfgWorld.zone.y = ${x}, ${y}`);
  addon.advance(1.5);
};

const PLAN = [
  "# Session plan",
  "1. Go to TEST-ONLY Elwynn 42.1 65.9",
  "2. take Wolves Across the Border",
  "3. do quest 33",
  "4. train  # at the trainer",
  "- hand in [33] at 40 60",
  "* reach level 61",
  "stock 5 TEST-ONLY Water",
].join("\n");

it("plan: a pasted plan shows on a card with the step you are on, and the arrow points at its spot", () => {
  const addon = ready();
  paste(addon, PLAN);
  const c = card(addon);
  expect([c.shown, c.title], "the card, counting the steps").toEqual([true, "Plan · 0 of 7 done"]);
  expect(c.lines.slice(0, 4)).toEqual([
    "Now: Go to TEST-ONLY Elwynn 42.1 65.9",
    "The game ticks this one. The arrow can point here.",
    "take Wolves Across the Border",
    "The game ticks this one.",
  ]);
  expect(c.lines, "a step only you can tick says so").toContain("You tick this one: the game can't show it.");
  expect(c.lines.at(-1)).toBe("Vanguard didn't write this plan: it ticks what the game shows and leaves the rest to you.");
  expect(c.lines.length, "five steps and the note").toBe(11);
  expect(spots(addon), "the arrow points at the first step's spot").toEqual(["37 42.1 65.9"]);
  expect(chatHas(addon, /Waypoint: TEST-ONLY Elwynn 42\.1, 65\.9 \(Plan step 1\)\./)).toBe(true);
  expect(chatHas(addon, /Plan of 7 steps: the card shows the step you are on\./)).toBe(true);
  expect(addon.eval("return { Vanguard_TextDialog:IsShown(), VanguardCharDB.plan.lines[4] }"), "the box goes; lines are kept bare").toEqual([false, "train"]);
  expect(buttons(addon), "Done on the step you are on, Show on a later one with a spot").toEqual(["Done", "Show"]);
});

it("plan: steps tick as the game shows them done, a spot only for the step you are on, and the card follows", () => {
  const addon = ready();
  paste(addon, PLAN);
  walk(addon, 0.40, 0.60);
  expect(addon.eval("return VanguardCharDB.plan.ticked[5] == nil"), "walking past a later step's spot doesn't tick it").toBe(true);
  walk(addon, 0.421, 0.659);
  expect(card(addon).title, "standing at the spot ticks it").toBe("Plan · 1 of 7 done");
  addon.eval(`__wfgWorld.quests = { { questID = 33, title = "Wolves Across the Border" } }`);
  addon.fire("QUEST_ACCEPTED");
  addon.advance(0.1);
  expect(addon.eval("local p = VanguardCharDB.plan return { p.ticked[2], p.ids[2] }"), "the quest in the log ticks the take, its id learned").toEqual([true, 33]);
  addon.eval("__wfgWorld.quests[1].isComplete = true");
  addon.fire("QUEST_LOG_UPDATE");
  addon.advance(0.1);
  expect(card(addon).lines[0], "objectives done tick the do; the train step waits").toBe("Now: train");
  expect(spots(addon).length, "no spot on train: the arrow stays").toBe(1);
  press(addon, "Done");
  expect(spots(addon)[1], "Done ticks it; the hand-in's spot gets the arrow").toBe("37 40.0 60.0");
  addon.fire("QUEST_TURNED_IN", 33);
  expect(card(addon).lines[0], "the turn-in ticks at once").toBe("Now: reach level 61");
  addon.eval("__wfgWorld.items[9001] = { name = 'TEST-ONLY Water' } __wfgWorld.bags[0] = { { itemID = 9001, count = 5 } }");
  addon.fire("BAG_UPDATE_DELAYED");
  addon.advance(0.1);
  expect(card(addon).title, "five in your bags tick the stock, out of order").toBe("Plan · 6 of 7 done");
  addon.eval("UnitLevel = function() return 61 end");
  addon.fire("PLAYER_LEVEL_UP");
  addon.advance(0.1);
  expect(card(addon).lines.slice(0, 1)).toEqual(["Every step is done."]);
  expect(buttons(addon)).toEqual(["Clear"]);
  press(addon, "Clear");
  expect(addon.eval("return { VanguardCharDB.plan == nil, Vanguard_PlanCard:IsShown() }"), "Clear throws it away").toEqual([true, false]);
  expect(chatHas(addon, /Plan cleared\./)).toBe(true);
});

it("plan: a quest by name is learned from the log, so its hand-in ticks once it is turned in", () => {
  const addon = ready();
  paste(addon, "take the quest TEST-ONLY Boars\nhand in TEST-ONLY Boars\ntrain");
  addon.eval(`__wfgWorld.quests = { { questID = 77, title = "test-only boars" } }`);
  addon.fire("QUEST_LOG_UPDATE");
  addon.advance(0.1);
  expect(addon.eval("local p = VanguardCharDB.plan return { p.ticked[1], p.ids[1], p.ticked[2] == nil, p.ids[2] }"), "the take ticks; both learn the id").toEqual([true, 77, true, 77]);
  addon.eval("__wfgWorld.quests = {} __wfgWorld.questFacts[77] = { done = true }");
  addon.fire("QUEST_LOG_UPDATE");
  addon.advance(0.1);
  expect(card(addon).lines[0], "flagged done, the hand-in ticks").toBe("Now: train");
});

it("plan: the plan is kept per character and its card comes back at login; ticks and ids are kept", () => {
  const saved = `VanguardCharDB.plan = { lines = { "hand in Gone quest", "go to TEST-ONLY Elwynn 10 10", "train" }, ticked = {}, ids = { 55 } }
    __wfgWorld.questFacts[55] = { done = true }`;
  const addon = ready(saved);
  addon.advance(0.1);
  expect(card(addon).title, "shown at login, the hand-in ticked by its kept id").toBe("Plan · 1 of 3 done");
  expect(spots(addon), "the arrow points at the step you are on").toEqual(["37 10.0 10.0"]);
  addon.eval("ns.Plan.card:Hide()");
  addon.slash("plan");
  expect(card(addon).shown, "/vg plan shows it").toBe(true);
  press(addon, "Show");
  expect(addon.eval("return #__set"), "a later step's Show isn't there (no spot); the arrow stays").toBe(1);
  addon.slash("plan clear");
  expect(addon.eval("return VanguardCharDB.plan == nil"), "/vg plan clear").toBe(true);
  addon.slash("plan");
  expect(chatHas(addon, /No plan yet: paste one into the import box/)).toBe(true);
});

it("plan: a spot written without a map keeps the map it was pasted on, after a reload too", () => {
  const addon = ready();
  paste(addon, "go to 10 10\ntrain");
  expect(addon.eval("return VanguardCharDB.plan.maps[1]"), "the map you stood on").toBe(37);
  const saved = 'VanguardCharDB.plan = { lines = { "go to 10 10", "train" }, ticked = {}, ids = {}, maps = { 37 } }';
  const later = loggedIn(`${CLICK_LUA} ${WORLD} C_Map.GetBestMapForUnit = function() return 38 end`, { savedVariables: saved });
  later.advance(0.1);
  expect(spots(later), "still on map 37, wherever you log in").toEqual(["37 10.0 10.0"]);
});

it("H79-e-1 plan: with no plan the quest log is never read, and the steps asked for each second make no new table", () => {
  const addon = ready();
  addon.eval("__logs = 0 local log = ns.PlanSteps.Log ns.PlanSteps.Log = function(...) __logs = __logs + 1 return log(...) end");
  setCombat(addon, true);
  for (let i = 0; i < 10; i++) { addon.fire("QUEST_LOG_UPDATE"); addon.advance(0.2); }
  for (let i = 0; i < 10; i++) { addon.fire("BAG_UPDATE_DELAYED"); addon.advance(0.2); }
  setCombat(addon, false);
  expect(addon.eval("return __logs"), "no plan: no quest log walk").toBe(0);
  expect(addon.eval("return ns.Plan.Steps() == ns.Plan.Steps() and #ns.Plan.Steps() == 0"), "one shared empty list").toBe(true);
  paste(addon, "take [33]\ntrain");
  expect(addon.eval("return __logs") > 0, "a plan: the log is read").toBe(true);
});

it("H79-e-2 plan: steps read at a login where the game names no map yet get their spots once it names one", () => {
  const saved = 'VanguardCharDB.plan = { lines = { "go to 10 10", "go to TEST-ONLY Elwynn 20 20", "train" }, ticked = {}, ids = {}, maps = { 37, 37 } }';
  const addon = loggedIn(`${CLICK_LUA} ${WORLD} __noMap = true
    local real = C_Map.GetBestMapForUnit
    C_Map.GetBestMapForUnit = function(u) if __noMap then return nil end return real(u) end`, { savedVariables: saved });
  addon.advance(0.1);
  // Each step's kind, in order.
  const kinds = () => addon.eval("local out = {} for i, s in ipairs(ns.Plan.Steps()) do out[i] = s.kind end return out");
  expect(kinds(), "no map: nothing to read a spot against").toEqual(["tick", "tick", "tick"]);
  addon.eval("__noMap = false");
  addon.advance(1.5);
  expect(kinds(), "read again once the game names the map").toEqual(["go", "go", "tick"]);
  expect(spots(addon), "the arrow on the step you are on, on the map it was pasted on").toEqual(["37 10.0 10.0"]);
  walk(addon, 0.1, 0.1);
  expect(card(addon).title, "it ticks at its spot").toBe("Plan · 1 of 3 done");
});

it("plan: the step you are on ticks by its spot only out of a fight", () => {
  const addon = ready();
  paste(addon, "go to TEST-ONLY Elwynn 50 50\ntrain");
  setCombat(addon, true);
  walk(addon, 0.5, 0.5);
  expect(card(addon).title, "not in a fight").toBe("Plan · 0 of 2 done");
  setCombat(addon, false);
  addon.advance(1.5);
  expect(card(addon).title, "after it").toBe("Plan · 1 of 2 done");
});

it("plan: Show points the arrow at a later step's spot; the arrow switch off leaves it to Show", () => {
  const addon = ready();
  addon.eval("ns.Settings('Plan').arrow = false");
  paste(addon, "train\ngo to TEST-ONLY Elwynn 20 20 The inn\nsell grey items at 30 30");
  expect(addon.eval("return #__set"), "the switch off: no arrow by itself").toBe(0);
  expect(buttons(addon)).toEqual(["Done", "Show", "Show"]);
  press(addon, "Show");
  expect(spots(addon), "Show on the go step").toEqual(["37 20.0 20.0"]);
  expect(chatHas(addon, /\(The inn\)\./), "its title").toBe(true);
  addon.eval("ns.Links.Open('plan:show:9')");
  expect(addon.eval("return #__set"), "a step that isn't there points nowhere").toBe(1);
  addon.eval("ns.Plan.card:Hide() ns.Links.Open('plan:TEST-ONLY')");
  expect(card(addon).shown, "any other plan link shows the card").toBe(true);
});

it("plan: steps that can't be read are ticked by hand, and nothing is guessed", () => {
  const addon = ready();
  const steps = addon.eval(`local out = {}
    for i, line in ipairs({ "go to the inn", "reach level twelve", "stock some water", "take", "go", "Wolves (33)", "level 4",
      "get to level 9", "buy Water x20", "buy 20x [Water]", "stock 3 4536", "complete #12", "turn in Quest 33 at TEST-ONLY Elwynn 50 50", "take Attack at Dawn",
      "turn in Trouble at the Docks at 27 77" }) do
      local s = ns.PlanSteps.Read(line)
      local parts = { s.kind, s.level, s.count, s.item, s.quest and s.quest.id, s.quest and s.quest.name, s.spot and s.spot.x }
      for k = 1, 7 do parts[k] = tostring(parts[k]) end
      out[i] = table.concat(parts, " ")
    end
    return out`);
  expect(steps).toEqual([
    "tick nil nil nil nil nil nil", "tick nil nil nil nil nil nil", "tick nil nil nil nil nil nil", "tick nil nil nil nil nil nil",
    "tick nil nil nil nil nil nil", "tick nil nil nil nil nil nil", "level 4 nil nil nil nil nil", "level 9 nil nil nil nil nil",
    "stock nil 20 Water nil nil nil", "stock nil 20 Water nil nil nil", "stock nil 3 4536 nil nil nil", "finish nil nil nil 12 nil nil",
    "handin nil nil nil 33 nil 0.5", "take nil nil nil nil Attack at Dawn nil",
    "handin nil nil nil nil Trouble at the Docks 0.27",
  ]);
});

it("plan: a spot on a map the client gives no size for counts within a share of the map; another map or no spot never ticks", () => {
  const addon = ready();
  addon.eval("ns.GetModule('QuestArrow').WorldSize = function() return 1, 1, false end");
  paste(addon, "go to TEST-ONLY Elwynn 50 50\ntrain");
  walk(addon, 0.51, 0.5);
  expect(card(addon).title, "within 2% of the map").toBe("Plan · 1 of 2 done");
  addon.eval("ns.Plan.Clear()");
  paste(addon, "go to #38 50 50\ntrain");
  walk(addon, 0.5, 0.5);
  expect(card(addon).title, "another map").toBe("Plan · 0 of 2 done");
  addon.eval("C_Map.GetBestMapForUnit = function() return nil end");
  walk(addon, 0.5, 0.5);
  expect(card(addon).title, "the client won't say where").toBe("Plan · 0 of 2 done");
});

it("plan: the Quests page has the Plan card: the arrow switch, Paste, Show, Clear (asked first) and Copy character as text", () => {
  const addon = ready();
  addon.eval('ns.Options.Show("quests")');
  expect(addon.eval('return __click("Paste a plan")') && addon.eval("return Vanguard_TextDialog.title:GetText()"), "Paste opens the import box").toBe("Paste a Vanguard string, setting lines or a plan, then Import");
  paste(addon, "train\nreach level 70");
  addon.eval("Vanguard_PlanCard:Hide()");
  addon.eval('ns.Options.Show("quests") __click("Show the plan")');
  expect(card(addon).shown).toBe(true);
  addon.eval('__click("Clear the plan")');
  expect(addon.eval("return VanguardCharDB.plan ~= nil"), "Clear asks first").toBe(true);
  expect(addon.eval("return Vanguard_Question.title:GetText()")).toBe("Throw this plan away? What is ticked goes with it.");
  addon.click("Vanguard_Question.confirm");
  expect(addon.eval("return VanguardCharDB.plan == nil"), "and its yes clears").toBe(true);
  addon.eval('ns.Options.Show("quests") __click("Copy character as text")');
  expect(addon.eval("return Vanguard_TextDialog.title:GetText()")).toBe("Your character as text  Ctrl+C to copy");
});

it("plan: with Plan off a pasted plan, a card link and /vg plan say so; text that is no plan is read as before", () => {
  const addon = ready();
  addon.eval("ns.SetModuleEnabled('Plan', false)");
  paste(addon, "go to TEST-ONLY Elwynn 10 10");
  expect(chatHas(addon, /That is a Plan string: switch Plan on/), "the plan is refused").toBe(true);
  addon.eval("ns.Links.Open('plan:done')");
  expect(chatHas(addon, /Plan is off\. Switch it on under Modules > Quests\./), "a link says Plan is off").toBe(true);
  expect(addon.eval("return { ns.Plan.Looks('# note\\n'), ns.Plan.Looks(nil), ns.Plan.Looks('fight the boss') }")).toEqual([false, false, false]);
  addon.eval("ns.SetModuleEnabled('Plan', true)");
  addon.eval("ns.Plan.Tick()");
  expect(addon.eval("return VanguardCharDB.plan == nil"), "Done with no plan does nothing").toBe(true);
  addon.eval("ns.Plan.TurnedIn('QUEST_TURNED_IN', 5) ns.Plan.Check() ns.Plan.Paint()");
  setCombat(addon, true);
  paste(addon, Array.from({ length: 205 }, () => "reach level 70").join("\n"));
  expect(addon.eval("return #VanguardCharDB.plan.lines"), "a plan is kept to 200 lines, in a fight too").toBe(200);
});

lifecycleCases("Plan", (extra) => loggedIn(WORLD, { savedVariables: extra }));
