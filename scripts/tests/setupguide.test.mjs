// setupguide: the guided steps of first-run setup (Core/SetupGuide.lua), Vanguard's real Lua in the TEST-ONLY headless
// client (scripts/lib/lua-harness.mjs): Comfort, Game settings, Helpers and Combat, their recommended marks and picks,
// Use recommended, the All set list and Undo setup.

import { expect, it } from "vitest";
import { RETAIL_CLIENT } from "../lib/lua-harness.mjs";
import { ACTIONS_ENV, CLICK_LUA, RAID_ENV, UNITS_ENV, chatHas, loggedIn, setCombat } from "./helpers.mjs";

// Clicks one of the setup wizard's buttons (next, back or close) as the player would.
const setupClick = (addon, which) => addon.eval(`local b = Vanguard_Setup.${which} b:GetScript("OnClick")(b, "LeftButton")`);
// Picks Keep my current sizes on the screen step (its last row), for a first run whose story is not about the screen.
const keepSizes = (addon) => addon.eval("local c = Vanguard_Setup.pages.screen.choices local b = c[#c] b:GetScript('OnClick')(b)");
// Clicks Next n times.
const nexts = (addon, n) => { for (let i = 0; i < n; i += 1) setupClick(addon, "next"); };
// Clicks a guided step's switch row (by its 1-based place), staging its pick.
const flip = (addon, step, i) => addon.eval(`local r = Vanguard_Setup.pages.${step}.rows[${i}] r:GetScript("OnClick")(r)`);
// A guided step's rows: each row's key, its pick and whether its caption carries the recommended mark.
const rows = (addon, step) => addon.eval(`local out = {} for i, r in ipairs(Vanguard_Setup.pages.${step}.rows) do
  out[i] = { r.spec.key, r.get(), r.label:GetText():find("recommended", 1, true) ~= nil } end return out`);
// The All set step's text: its line and the change lines shown, and whether Undo setup shows.
const allSet = (addon) => addon.eval(`local p = Vanguard_Setup.pages.done local out = { p.question:GetText() }
  for _, l in ipairs(p.lines) do if l:IsShown() then out[#out + 1] = l:GetText() end end return { out, p.undo:IsShown() }`);
// The settings the helpers and combat steps set.
const applied = (addon) => addon.eval(`local s, AB = ns.Settings, ns.Settings("ActionBars")
  return { s("AutoAccept").loot, s("ChatFilter").on, s("ChatHistory").on, s("SpellRanks").barNotice, s("SpellRanks").trainerMemory, s("MailTools").on,
    s("QuestAuto").accept, s("GameTools").essential, s("CooldownGlow").glow, s("FrameAuras").timers, s("GroupThreat").show, AB.bars[4].enabled, AB.bars[5].enabled }`);

it("guided setup: the four guided steps come after Look, each with its rows, the recommended ones marked", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV, { firstRun: true });
  nexts(addon, 3);
  expect(addon.eval("return Vanguard_Setup.caption:GetText()"), "Comfort is step 4").toBe("Step 4 of 9 · Comfort");
  expect(rows(addon, "comfort"), "five comfort rows: four offered (no controller, so Larger text isn't recommended), all off, and the Shield HUD look recommended and on").toEqual([["larger", false, false], ["assist", false, false], ["calm", false, false], ["motion", false, false], ["hud", true, true]]);
  flip(addon, "comfort", 5);
  setupClick(addon, "next");
  expect(addon.eval("return { Vanguard_Setup.caption:GetText(), ns.Theme.Settings().hudLook }"), "then the game's settings; the HUD look row switched off left Plain behind").toEqual(["Step 5 of 9 · Game settings", "plain"]);
  expect(rows(addon, "game").map((r) => [r[0], r[2]]), "three game rows, all recommended").toEqual([["plates", true], ["camera", true], ["classNames", true]]);
  setupClick(addon, "next");
  expect(rows(addon, "helpers"), "a first run starts the helpers on their recommendation: all but the chat filter (A1-4: offered, not recommended) and quest automation").toEqual([["loot", true, true], ["filter", false, false], ["history", true, true], ["ranks", true, true], ["mail", true, true], ["quests", false, false]]);
  setupClick(addon, "next");
  expect(rows(addon, "combat"), "combat: the manager, the glow, the timers and the two bars on; the threat panel is for tanks; key setup (WoW Forever) is offered and starts off (A1-4)").toEqual([["manager", true, true], ["glow", true, true], ["timers", true, true], ["threat", false, false], ["bars", true, true], ["keys", false, false]]);
  expect(addon.eval("return { Vanguard_Setup.pages.helpers.use.text:GetText(), Vanguard_Setup.pages.helpers.use:IsShown() }"), "each step has Use recommended").toEqual(["Use recommended", true]);
});
it("guided setup: picks apply when a step is left, after the profile backup; nothing is set while the step shows", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV, { firstRun: true });
  keepSizes(addon);
  nexts(addon, 5);
  expect(applied(addon), "on the helpers step nothing has changed yet").toEqual([false, false, false, false, false, false, false, false, false, false, false, false, false]);
  expect(addon.eval("return VanguardDB.profiles['Default backup'] == nil"), "and no backup was made").toBe(true);
  flip(addon, "helpers", 6);
  setupClick(addon, "next");
  expect(applied(addon).slice(0, 7), "leaving Helpers switches on the four recommended ones (five settings) and the quest automation picked; the chat filter stays off").toEqual([true, false, true, true, true, true, true]);
  expect(chatHas(addon, /Profile Default as it was before setup is saved as profile Default backup/), "the profile was backed up first").toBe(true);
  setupClick(addon, "next");
  expect(applied(addon).slice(7), "leaving Combat: the manager, the glow, the timers and bars 4 and 5, not the threat panel").toEqual([true, true, true, false, true, true]);
  expect(addon.eval("return Vanguard_Setup.caption:GetText()"), "Move things follows").toBe("Step 8 of 9 · Move things");
  setupClick(addon, "next");
  const [lines, undo] = allSet(addon);
  expect(lines, "All set lists every change, with On or Off").toEqual(["All set. Done closes setup. This run changed:", "Faster auto-loot: On",
    "Keep chat history across reloads: On", "Spell ranks: notice older ranks, remember trainers: On", "Inbox search and send-to-alt presets: On", "Accept and turn in quests (hold Shift to skip): On",
    "Show the game's Cooldown Manager: On", "Glow a buff near its end: On", "Timer numbers on target and focus auras: On", "Two more bars at the right edge (bars 4 and 5): On"]);
  expect(undo, "and offers Undo setup").toBe(true);
  expect(addon.eval("local p = Vanguard_Setup.pages.done return p.undo:GetTop() < p.lines[9]:GetBottom() and p.undo:GetBottom() >= p:GetBottom() - 0.01"), "Undo setup sits under the last line, inside the page").toBe(true);
});
it("guided setup: Undo setup asks, then puts every row and the profile back and ends setup with a reload offer", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + CLICK_LUA, { firstRun: true });
  addon.eval('__click("Centered: healing")');
  nexts(addon, 8);
  expect(allSet(addon)[0].slice(0, 4), "setup's own changes lead the list (a first run's Next applied this screen's preset)").toEqual(["All set. Done closes setup. This run changed:", "Layout: Centered: healing", "Screen: 1080p", "Faster auto-loot: On"]);
  addon.eval("local b = Vanguard_Setup.pages.done.undo b:GetScript('OnClick')(b)");
  expect(addon.eval("return Vanguard_Question:IsShown() and Vanguard_Question.title:GetText()"), "it asks first").toBe("Undo everything this setup changed and put the profile back as it was? Setup then ends and offers the reload that applies it.");
  addon.eval('Vanguard_Question.confirm:GetScript("OnClick")(Vanguard_Question.confirm)');
  expect(applied(addon), "every guided row is back as it was").toEqual([false, false, false, false, false, false, false, false, false, false, false, false, false]);
  expect(addon.eval("return { ns.Setup.Step() or 0, VanguardDB.setupDone, ns.Settings('RaidFrames').sortByRole, ns.Settings('positions').uf_player == nil }"), "setup ended as Done, with the profile from before Healing back (no role sort, your frame at its default size)").toEqual([0, true, false, true]);
  expect(addon.eval("return Vanguard_Reload:IsShown() and Vanguard_Reload.title:GetText()"), "then the reload that shows the restored profile, with no export question first (nothing new to keep)").toBe("Setup was undone: the profile as it was is back. Reload the UI now to apply it?");
});

it("hunt H44-14-1: closing setup while the Undo question is open takes the question away without undoing anything", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + CLICK_LUA, { firstRun: true });
  addon.eval('__click("Centered: healing")');
  nexts(addon, 8);
  addon.eval("local b = Vanguard_Setup.pages.done.undo b:GetScript('OnClick')(b)");
  setupClick(addon, "close");
  expect(addon.eval("return { Vanguard_Question:IsShown(), ns.Settings('RaidFrames').sortByRole, VanguardDB.setupDone == true }"), "the question is gone, nothing was undone and setup is not marked done").toEqual([false, true, false]);
});

it("hunt H44-14-1: answering No to the Undo question leaves setup and the profile alone", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + CLICK_LUA, { firstRun: true });
  addon.eval('__click("Centered: healing")');
  nexts(addon, 8);
  addon.eval("local b = Vanguard_Setup.pages.done.undo b:GetScript('OnClick')(b)");
  addon.eval("Vanguard_Question.no:GetScript('OnClick')(Vanguard_Question.no)");
  expect(addon.eval("return { Vanguard_Question:IsShown(), Vanguard_Setup:IsShown(), ns.Settings('RaidFrames').sortByRole }"), "No closes the question only").toEqual([false, true, true]);
});

// The game's UI scale settings, as the Graphics options hold them.
const gameScale = (addon) => addon.eval("return { GetCVar('useUiScale'), GetCVar('uiScale') }");
// A first run on a screen where the game's UI scale was set (useUiScale 0, uiScale 1), a preset picked, then Undo setup, Yes.
const undoAfterPreset = (preset, screen = "") => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + CLICK_LUA + screen, { firstRun: true });
  addon.eval("SetCVar('useUiScale', '0') SetCVar('uiScale', '1')");
  setupClick(addon, "next");
  addon.eval(`__click(${JSON.stringify(preset)})`);
  nexts(addon, 7);
  const applied = gameScale(addon);
  addon.eval("local b = Vanguard_Setup.pages.done.undo b:GetScript('OnClick')(b) Vanguard_Question.confirm:GetScript('OnClick')(Vanguard_Question.confirm)");
  return [applied, gameScale(addon)];
};

it("hunt H44-14-R1: Undo setup puts the game's UI scale back after a screen preset", () => {
  const [applied, after] = undoAfterPreset("1440p");
  expect(applied, "the preset set the game's scale").toEqual(["1", "0.7"]);
  expect(after, "Undo gives the game's own scale settings back").toEqual(["0", "1"]);
});

it("hunt H44-14-R1: Undo setup puts the game's UI scale back after Fit my screen", () => {
  const [, after] = undoAfterPreset("Fit my screen: UI scale 90%  ·  suggested", "__wfgStub.setScreen(1229, 768)");
  expect(after, "Fit my screen is undone too").toEqual(["0", "1"]);
});

it("hunt H44-14-R1: a later run's Undo setup leaves the game's UI scale as that run found it", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + CLICK_LUA, { firstRun: true });
  addon.eval("SetCVar('useUiScale', '0') SetCVar('uiScale', '1')");
  setupClick(addon, "next");
  addon.eval('__click("1440p")');
  nexts(addon, 8);
  addon.eval("SetCVar('uiScale', '0.9')");
  addon.slash("setup");
  addon.eval('__click("Centered: healing")');
  nexts(addon, 8);
  addon.eval("local b = Vanguard_Setup.pages.done.undo b:GetScript('OnClick')(b) Vanguard_Question.confirm:GetScript('OnClick')(Vanguard_Question.confirm)");
  expect(gameScale(addon), "the second run set no scale, so its Undo puts back none from the first run").toEqual(["1", "0.9"]);
});

it("hunt setup: Undo setup puts back the profile it backed up, not one staged for the reload since (a spec change or /vg profile mid-setup)", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + CLICK_LUA, { firstRun: true });
  addon.eval('__click("Centered: healing")');
  nexts(addon, 8);
  addon.eval("VanguardDB.profiles.Other = { marker = 1 } ns.UseProfile('Other')");
  addon.eval("local b = Vanguard_Setup.pages.done.undo b:GetScript('OnClick')(b) Vanguard_Question.confirm:GetScript('OnClick')(Vanguard_Question.confirm)");
  expect(addon.eval("return { VanguardDB.profiles.Other.marker, VanguardDB.profiles.Other.RaidFrames == nil, ns.Settings('RaidFrames').sortByRole }"), "the staged profile keeps its own settings, and the running one has Healing's taken out").toEqual([1, true, false]);
});

it("hunt setup: a fight starting while the Undo question is open leaves setup's end whole, whenever Yes is answered", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + CLICK_LUA, { firstRun: true });
  addon.eval('__click("Centered: healing")');
  nexts(addon, 8);
  addon.eval("local b = Vanguard_Setup.pages.done.undo b:GetScript('OnClick')(b)");
  addon.eval("__wfgStub.inCombat = true");
  addon.fire("PLAYER_REGEN_DISABLED");
  addon.eval('Vanguard_Question.confirm:GetScript("OnClick")(Vanguard_Question.confirm)');
  setCombat(addon, false);
  expect(addon.eval("return { ns.Setup.Step() or 0, VanguardDB.setupDone, ns.Settings('RaidFrames').sortByRole }"), "after the fight setup has ended as Done with the profile back, not reopened on a stale step").toEqual([0, true, false]);
});

it("guided setup: Undo setup with the backup profile gone still puts the guided rows back, says so in chat, and ends as an ordinary Done", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + CLICK_LUA, { firstRun: true });
  addon.eval('__click("Centered: healing")');
  nexts(addon, 8);
  addon.eval("VanguardDB.profiles['Default backup'] = nil local b = Vanguard_Setup.pages.done.undo b:GetScript('OnClick')(b) Vanguard_Question.confirm:GetScript('OnClick')(Vanguard_Question.confirm)");
  expect(applied(addon), "every guided row is back as it was").toEqual(Array(13).fill(false));
  expect(chatHas(addon, /The backup profile is gone, so only the guided steps' settings went back\./), "chat says the profile couldn't come back").toBe(true);
  expect(addon.eval("return { ns.Setup.Step() or 0, VanguardDB.setupDone, ns.Settings('RaidFrames').sortByRole }"), "setup ended as Done and Healing's settings stay").toEqual([0, true, true]);
});
it("guided setup: the game's own rows start on what the game has, Use recommended takes them, and Undo puts the game's values back", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + "__wfgWorld.cvars.nameplateShowEnemies = '0'", { firstRun: true });
  keepSizes(addon);
  nexts(addon, 4);
  expect(rows(addon, "game").map((r) => r[1]), "enemy plates off in the game: the row starts off, though recommended").toEqual([false, false, false]);
  addon.eval("local b = Vanguard_Setup.pages.game.use b:GetScript('OnClick')(b)");
  expect(rows(addon, "game").map((r) => r[1]), "Use recommended picks all three").toEqual([true, true, true]);
  setupClick(addon, "next");
  // The game's enemy plates, the furthest-zoom setting and class-coloured names, as they stand now.
  const game = () => addon.eval("return { GetCVar('nameplateShowEnemies'), ns.Settings('Quiet').camera, GetCVar('chatClassColorOverride') }");
  expect(game(), "leaving the step sets the game's plates, the furthest zoom and class-coloured names").toEqual(["1", 2.6, "0"]);
  expect(addon.eval("return VanguardDB.profiles['Default backup'] ~= nil and VanguardDB.profiles['Default backup'].Quiet.camera"), "the profile was backed up first, with the camera as it was").toBe(0);
  nexts(addon, 3);
  expect(allSet(addon)[0].slice(1, 4), "the list names them").toEqual(["Enemy nameplates (the V key): On", "Camera zooms out furthest (2.6 x): On", "Class-coloured names in chat: On"]);
  addon.eval("local b = Vanguard_Setup.pages.done.undo b:GetScript('OnClick')(b)");
  addon.eval('Vanguard_Question.confirm:GetScript("OnClick")(Vanguard_Question.confirm)');
  expect(game(), "Undo puts the game's values back").toEqual(["0", 0, "2"]);
});
it("guided setup: the threat panel follows the layout picked, a controller recommends Larger text, and a touched row keeps its pick", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + CLICK_LUA + "InputUtil = { IsGamepadUIEnabled = function() return true end }", { firstRun: true });
  addon.eval('__click("Centered: tanking")');
  nexts(addon, 3);
  expect(rows(addon, "comfort")[0], "with the gamepad on, Larger text is recommended and starts on").toEqual(["larger", true, true]);
  flip(addon, "comfort", 1);
  nexts(addon, 3);
  expect(rows(addon, "combat")[3], "a tank's run marks and picks the threat panel").toEqual(["threat", true, true]);
  for (let i = 0; i < 6; i += 1) setupClick(addon, "back");
  addon.eval('__click("Centered: damage")');
  nexts(addon, 3);
  expect(rows(addon, "comfort")[0], "Larger text, turned off by hand, stays off").toEqual(["larger", false, true]);
  nexts(addon, 3);
  expect(rows(addon, "combat")[3], "for damage the threat panel is neither marked nor picked").toEqual(["threat", false, false]);
  expect(addon.eval("return ns.Setup.ChosenRole()"), "the role the guided steps read").toBe("damage");
});
it("guided setup: a run again starts every row on what is set, so Next through to Done changes nothing and All set says so", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV);
  addon.slash("setup");
  nexts(addon, 5);
  expect(rows(addon, "helpers").map((r) => r[1]), "the helpers start off, as they are set, though recommended").toEqual([false, false, false, false, false, false]);
  nexts(addon, 3);
  expect(allSet(addon), "All set: nothing changed, no Undo").toEqual([["All set. This run changed nothing: Done closes setup."], false]);
  setupClick(addon, "next");
  expect([addon.eval("return ns.Setup.Step() or 0"), addon.eval("return Vanguard_Reload == nil or not Vanguard_Reload:IsShown()")], "Done ends it with no reload").toEqual([0, true]);
  addon.slash("setup");
  nexts(addon, 5);
  flip(addon, "helpers", 6);
  addon.eval("local b = Vanguard_Setup.pages.helpers.use b:GetScript('OnClick')(b)");
  expect(rows(addon, "helpers").map((r) => r[1]), "Use recommended turns the recommended rows on and leaves the offered ones as picked: quest automation on, the chat filter off").toEqual([true, false, true, true, true, true]);
  setupClick(addon, "next");
  expect(applied(addon).slice(0, 7), "leaving applies them").toEqual([true, false, true, true, true, true, true]);
});
it("H66-v-10 guided setup: the question, every switch caption and Use recommended start on one left edge, the switches end on the Next button's", () => {
  const addon = loggedIn("", { firstRun: true });
  nexts(addon, 1);
  const edges = addon.eval(`local p = Vanguard_Setup.pages.comfort local r = p.rows[1]
    return { p.question:GetLeft(), p.use:GetLeft(), r.label:GetLeft(), r:GetRight() - 8, Vanguard_Setup.next:GetRight(), r:GetLeft(), p.rows[2]:GetLeft() }`);
  expect([edges[2], edges[1]], "the caption (8 in from its row, which stands 8 out) starts where the question and Use recommended do").toEqual([edges[0], edges[0]]);
  expect(Math.abs(edges[3] - edges[4]) < 1, "the switch (8 in from the row's right) ends on the Next button's edge, within the pixel rounding of the page").toBe(true);
  expect(edges[6], "the next row stands in the same column").toBe(edges[5]);
});
it("guided setup on Retail: the WoW Forever rows (spell ranks, key setup) aren't built, and the rest stand", () => {
  const addon = loggedIn("", { firstRun: true, client: RETAIL_CLIENT });
  nexts(addon, 5);
  expect(rows(addon, "helpers").map((r) => r[0]), "five helper rows").toEqual(["loot", "filter", "history", "mail", "quests"]);
  setupClick(addon, "next");
  expect(rows(addon, "combat").map((r) => r[0]), "five combat rows").toEqual(["manager", "glow", "timers", "threat", "bars"]);
  expect(addon.eval("local p = Vanguard_Setup.pages.combat return p.use:GetTop() < p.rows[5]:GetBottom()"), "Use recommended sits under the last row built").toBe(true);
});
it("A1-4 guided setup: key setup's next-login note is the Combat step's last row on WoW Forever, off unless you tick it", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV, { firstRun: true });
  nexts(addon, 9);
  expect(addon.eval("return VanguardCharDB.keysOffer == nil"), "Next through a first run: Done leaves no note for key setup").toBe(true);
  const ticked = loggedIn(UNITS_ENV + RAID_ENV, { firstRun: true });
  nexts(ticked, 6);
  flip(ticked, "combat", 6);
  ticked.eval("local b = Vanguard_Setup.pages.combat.use b:GetScript('OnClick')(b)");
  expect(rows(ticked, "combat")[5], "ticked, and Use recommended leaves an offered row as picked").toEqual(["keys", true, false]);
  nexts(ticked, 3);
  expect(ticked.eval("return VanguardCharDB.keysOffer"), "ticked, Done leaves the note for the next login").toBe(true);
  const again = loggedIn(UNITS_ENV + RAID_ENV);
  again.eval("VanguardCharDB.keysOffer = true");
  again.slash("setup");
  nexts(again, 6);
  expect(rows(again, "combat")[5][1], "a run again shows a note still waiting as on").toBe(true);
  flip(again, "combat", 6);
  nexts(again, 3);
  expect(again.eval("return VanguardCharDB.keysOffer"), "switched off, leaving the step takes the note away").toBe(false);
});
it("A1-4 guided setup: on a first run the chat filter is offered, not switched on, and All set does not list it", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV, { firstRun: true });
  nexts(addon, 8);
  expect([addon.eval("return ns.Settings('ChatFilter').on"), allSet(addon)[0].some((line) => /Filter chat/.test(line))], "Next through every step: the filter is still off and not among the changes").toEqual([false, false]);
  const picked = loggedIn(UNITS_ENV + RAID_ENV, { firstRun: true });
  nexts(picked, 5);
  flip(picked, "helpers", 2);
  setupClick(picked, "next");
  expect(picked.eval("return ns.Settings('ChatFilter').on"), "ticked by the player, leaving the step switches it on").toBe(true);
});
it("guided setup: All set names a screen preset, Pixel-perfect or Fit, and the look, after the layout", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + CLICK_LUA + "__wfgStub.setScreen(2560, 1440)", { firstRun: true });
  setupClick(addon, "next");
  addon.eval('__click("Pixel-perfect (sharpest)")');
  nexts(addon, 2);
  addon.eval("local b = Vanguard_Setup.pages.look.styles[2] b:GetScript('OnClick')(b)");
  nexts(addon, 5);
  expect(allSet(addon)[0].slice(1, 3), "the screen and the look lead the list").toEqual(["Screen: Pixel-perfect (sharpest)", "Accent or raid frame style"]);
  const narrow = loggedIn(UNITS_ENV + RAID_ENV + CLICK_LUA + "__wfgStub.setScreen(1229, 768)", { firstRun: true });
  setupClick(narrow, "next");
  narrow.eval('__click("Fit my screen: UI scale 90%  ·  suggested")');
  nexts(narrow, 7);
  expect(allSet(narrow)[0][1], "Fit by its short name").toBe("Screen: Fit my screen");
  const preset = loggedIn(UNITS_ENV + RAID_ENV + CLICK_LUA + "__wfgStub.setScreen(2560, 1440)", { firstRun: true });
  setupClick(preset, "next");
  preset.eval('__click("1440p")');
  nexts(preset, 7);
  expect(allSet(preset)[0][1], "a preset by its name").toBe("Screen: 1440p");
  // TEST-ONLY: the layout list loses the picked layout before All set, as a client that dropped a layout would stand.
  const dropped = loggedIn(UNITS_ENV + RAID_ENV + CLICK_LUA, { firstRun: true });
  dropped.eval('__click("Centered: tanking") table.remove(ns.Setup.LAYOUTS, 2)');
  nexts(dropped, 8);
  expect(allSet(dropped)[0][1], "a layout the list no longer has is named by its key").toBe("Layout: tank");
});
it("guided setup: a game row switched off again gets the value the game counts as off, not a plain false", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV, { firstRun: true });
  nexts(addon, 4);
  addon.eval("local b = Vanguard_Setup.pages.game.use b:GetScript('OnClick')(b)");
  setupClick(addon, "next");
  // The furthest-zoom setting and the game's class-coloured names setting, as they stand now.
  const game = () => addon.eval("return { ns.Settings('Quiet').camera, GetCVar('chatClassColorOverride') }");
  expect(game(), "Use recommended and Next switch both on").toEqual([2.6, "0"]);
  setupClick(addon, "back");
  flip(addon, "game", 2);
  flip(addon, "game", 3);
  setupClick(addon, "next");
  expect(game(), "picked off and left again: the camera's 0 and the game's own value for names").toEqual([0, "2"]);
});
it("guided setup: All set names a picked layout by its key when the list holds no name for it", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + CLICK_LUA, { firstRun: true });
  addon.eval('__click("Like the game\'s")');
  addon.eval("for _, l in ipairs(ns.Setup.LAYOUTS) do if l.key == 'classic' then l.key = 'TEST-ONLY gone' end end");
  nexts(addon, 8);
  expect(allSet(addon)[0][1], "the key stands in for the missing name").toBe("Layout: classic");
});

it("hunt H44-14-20: a layout applied by Next stays on All set after Back and Keep, with Undo setup, and Undo puts it back", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + CLICK_LUA, { firstRun: true });
  addon.eval('__click("Centered: healing")');
  setupClick(addon, "next");
  setupClick(addon, "back");
  addon.eval('__click("Keep my current layout")');
  nexts(addon, 8);
  const [lines, undo] = allSet(addon);
  expect(lines.slice(0, 2), "All set names the layout this run applied, not the Keep pick now showing").toEqual(["All set. Done closes setup. This run changed:", "Layout: Centered: healing"]);
  expect(undo, "and offers Undo setup").toBe(true);
  addon.eval("local b = Vanguard_Setup.pages.done.undo b:GetScript('OnClick')(b) Vanguard_Question.confirm:GetScript('OnClick')(Vanguard_Question.confirm)");
  expect(addon.eval("return ns.Settings('RaidFrames').sortByRole"), "Undo puts the profile from before the layout back").toBe(false);
});

it("hunt H44-14-20: a screen preset applied by Next stays on All set after Back and Keep, and a new run starts clean", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + CLICK_LUA + "__wfgStub.setScreen(2560, 1440)", { firstRun: true });
  setupClick(addon, "next");
  addon.eval('__click("1440p")');
  setupClick(addon, "next");
  setupClick(addon, "back");
  addon.eval('__click("Keep my current sizes")');
  nexts(addon, 7);
  const [lines, undo] = allSet(addon);
  expect(lines.slice(0, 2), "All set names the preset").toEqual(["All set. Done closes setup. This run changed:", "Screen: 1440p"]);
  expect(undo, "and shows Undo").toBe(true);
  setupClick(addon, "next");
  addon.slash("setup");
  nexts(addon, 8);
  expect(allSet(addon), "a second run that changes nothing says so").toEqual([["All set. This run changed nothing: Done closes setup."], false]);
});

it("H45-7-52: a guided switch applied and switched back leaves All set with no change line and no Undo setup", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + CLICK_LUA);
  addon.slash("setup");
  nexts(addon, 3);
  flip(addon, "comfort", 3);
  setupClick(addon, "next");
  expect(addon.eval("return ns.Setup.Calm()"), "the switch applied").toBe(true);
  setupClick(addon, "back");
  flip(addon, "comfort", 3);
  setupClick(addon, "next");
  nexts(addon, 4);
  expect([addon.eval("return ns.Setup.Calm()"), allSet(addon)], "back where it was: changed nothing, nothing to undo").toEqual([false, [["All set. This run changed nothing: Done closes setup."], false]]);
});

// A second run to the Move things step (step 8), one frame moved there, then Next to All set.
const movedOnAllSet = (setup, steps = 7) => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + CLICK_LUA);
  addon.slash("setup");
  setup(addon);
  nexts(addon, steps);
  addon.eval('ns.SetMoverPoint("uf_player", "CENTER", "CENTER", 10, 10)');
  setupClick(addon, "next");
  return allSet(addon);
};

it("hunt H44-14-21: a frame dragged on Move things is named on All set, with no Undo setup while setup took no backup", () => {
  expect(movedOnAllSet(() => {}), "named, and nothing to put back").toEqual([["All set. Done closes setup. This run changed:", "Frames moved"], false]);
});

it("hunt H44-14-21: frames moved after a screen preset keep Undo setup, and a layout applied by the run covers the move", () => {
  const preset = movedOnAllSet((addon) => { setupClick(addon, "next"); addon.eval('__click("1440p")'); setupClick(addon, "next"); }, 5);
  expect(preset[1], "the preset took a backup, so Undo shows").toBe(true);
  const layout = movedOnAllSet((addon) => { addon.eval('__click("Centered: healing")'); setupClick(addon, "next"); setupClick(addon, "back"); });
  expect(layout[0].filter((line) => line === "Frames moved"), "the layout's own line stands instead").toEqual([]);
});

// Takes Pixel-perfect on the Screen step of a first run at the given screen size and walks to All set.
const pixelPerfectToAllSet = (addon) => {
  setupClick(addon, "next");
  addon.eval('__click("Pixel-perfect (sharpest)")');
  nexts(addon, 7);
  return allSet(addon)[0];
};

it("H46-24-2: a screen preset's text size is not listed on All set as a Larger text change", () => {
  const env = ACTIONS_ENV + UNITS_ENV + RAID_ENV + CLICK_LUA;
  const addon = loggedIn(env + "__wfgStub.setScreen(1920, 1080)", { firstRun: true });
  expect(pixelPerfectToAllSet(addon), "Pixel-perfect alone, the Comfort row never touched").not.toContain("Larger text (115%): On");
  const big = loggedIn(env + "__wfgStub.setScreen(3840, 2160)", { firstRun: true, savedVariables: "VanguardDB = { version = 2, profiles = { Default = { theme = { textScale = 1.15 } } } }" });
  expect(pixelPerfectToAllSet(big).join("|"), "and the mirror: Larger on, then a 4K preset at 100%, no Off line either").not.toContain("Larger text");
  expect(big.eval("return ns.Theme.Settings().textScale"), "the preset did take the text back to 100%").toBe(1);
});

// Presses a guided step's Use recommended button.
const useRecommended = (addon, step) => addon.eval(`local b = Vanguard_Setup.pages.${step}.use b:GetScript("OnClick")(b)`);
// A profile that has finished setup, with the given settings.
const setUp = (profile) => `VanguardDB = { setupDone = true, version = 2, profiles = { Default = { ${profile} } } }\nVanguardCharDB = { profile = 'Default' }`;

it("H46-24-1: Use recommended leaves Larger text alone when no controller recommends it", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV, { savedVariables: setUp("theme = { textScale = 1.15 }") });
  addon.slash("setup");
  nexts(addon, 3);
  useRecommended(addon, "comfort");
  setupClick(addon, "next");
  expect(addon.eval("return ns.Theme.Settings().textScale"), "an offered row stays as set").toBe(1.15);
});

it("H46-24-1: Use recommended leaves a damage dealer's Group threat panel on, and still switches it on for a tank", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV, { savedVariables: setUp("GroupThreat = { show = true }") });
  addon.slash("setup");
  nexts(addon, 6);
  useRecommended(addon, "combat");
  setupClick(addon, "next");
  expect(addon.eval("return ns.Settings('GroupThreat').show"), "the panel the player had on stays on").toBe(true);
  const tank = loggedIn(UNITS_ENV + RAID_ENV + CLICK_LUA, { firstRun: true });
  tank.eval('__click("Centered: tanking")');
  nexts(tank, 6);
  useRecommended(tank, "combat");
  expect(rows(tank, "combat")[3], "a tank's Use recommended picks the panel").toEqual(["threat", true, true]);
});

it("H46-24-1: Pixel-perfect's larger text survives Use recommended on Comfort", () => {
  const addon = loggedIn(ACTIONS_ENV + UNITS_ENV + RAID_ENV + CLICK_LUA + "__wfgStub.setScreen(2560, 1440)", { firstRun: true });
  setupClick(addon, "next");
  addon.eval('__click("Pixel-perfect (sharpest)")');
  nexts(addon, 2);
  useRecommended(addon, "comfort");
  setupClick(addon, "next");
  expect(addon.eval("return ns.Theme.Settings().textScale"), "Pixel-perfect's 130% at 1440p stays").toBe(1.3);
});

it("H46-24-4: a first run's Next keeps the HUD look the profile already picked; Use recommended sets Shield", () => {
  for (const look of ["plain", "rimmed"]) {
    const addon = loggedIn(UNITS_ENV + RAID_ENV, { firstRun: true, savedVariables: `VanguardDB = { version = 2, profiles = { Default = { theme = { hudLook = "${look}" } } } }` });
    nexts(addon, 4);
    expect(addon.eval("return ns.Theme.Settings().hudLook"), `${look} stays through Next`).toBe(look);
  }
  const addon = loggedIn(UNITS_ENV + RAID_ENV, { firstRun: true, savedVariables: 'VanguardDB = { version = 2, profiles = { Default = { theme = { hudLook = "rimmed" } } } }' });
  nexts(addon, 3);
  useRecommended(addon, "comfort");
  setupClick(addon, "next");
  expect(addon.eval("return ns.Theme.Settings().hudLook"), "Use recommended sets Shield").toBe("shield");
});

it("guided setup: the Combat step builds its bars 4 and 5 row on a translated client (the row is found by its English caption)", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV, { firstRun: true, client: '__wfgWorld.locale = "deDE"' });
  nexts(addon, 6);
  expect(rows(addon, "combat").map((r) => r[0]), "every combat row, bars included").toContain("bars");
});

// Every reload-only module off in every profile, so a profile pick applies at once (as movers.test.mjs's LIVE_OFF).
const H65O_LIVE_OFF = `for _, name in ipairs(ns.ModuleNames()) do
  if not ns.GetModule(name).live then for _, p in pairs(VanguardDB.profiles) do p.modules = p.modules or {} p.modules[name] = false end end
end`;
const H65O_SAVED = "VanguardDB.profiles = { Default = {}, Raid = { theme = { reduceMotion = true } } }\n";

// Opens setup on Default, ticks Reduce motion on Comfort and leaves the step (Default gets it, after its backup).
function h65oTickMotion() {
  const addon = loggedIn(CLICK_LUA + H65O_LIVE_OFF, { savedVariables: H65O_SAVED });
  addon.eval("ns.Setup.Open()");
  nexts(addon, 3);
  expect(addon.eval("return Vanguard_Setup.pages.comfort.rows[4].spec.key"), "the motion row").toBe("motion");
  flip(addon, "comfort", 4);
  setupClick(addon, "next");
  expect(addon.eval("return { tostring(VanguardDB.profiles.Default.theme.reduceMotion), VanguardDB.profiles['Default backup'] ~= nil }"), "Default got it").toEqual(["true", true]);
  return addon;
}

it("H65-o-2 (decide, pick c) a profile switch during a run starts it over on the new profile, and Undo setup leaves the new profile's own settings alone", () => {
  const addon = h65oTickMotion();
  expect(addon.eval('return ns.PickProfile("Raid")'), "a live switch (the header picker, /vg profile or a spec change)").toBe(true);
  expect(chatHas(addon, /The profile in use changed: setup starts over on Raid\. What it changed on Default stays, with its copy Default backup\./), "chat says what happened").toBe(true);
  nexts(addon, 4);
  expect(allSet(addon), "All set lists nothing and offers no Undo: nothing was changed on Raid").toEqual([["All set. This run changed nothing: Done closes setup."], false]);
  expect(addon.eval("return { tostring(VanguardDB.profiles.Raid.theme.reduceMotion), tostring(VanguardDB.profiles.Default.theme.reduceMotion), VanguardDB.profiles['Default backup'] ~= nil }"), "Raid keeps its own, Default keeps setup's, the copy stays").toEqual(["true", "true", true]);
});

it("H65-o-2 after a switch, the next change takes the new profile's own backup and Undo setup restores only that profile", () => {
  const addon = h65oTickMotion();
  addon.eval('ns.PickProfile("Raid")');
  expect(addon.eval("return VanguardDB.profiles['Raid backup'] == nil"), "no copy of Raid yet").toBe(true);
  flip(addon, "game", 1);
  setupClick(addon, "next");
  expect(addon.eval("return VanguardDB.profiles['Raid backup'] ~= nil"), "Raid's first change took its own backup").toBe(true);
  nexts(addon, 3);
  expect(allSet(addon)[0].length, "All set lists Raid's change").toBeGreaterThan(1);
  addon.eval('local u = Vanguard_Setup.pages.done.undo u:GetScript("OnClick")(u)');
  addon.eval("local q = Vanguard_Question q.confirm:GetScript('OnClick')(q.confirm)");
  expect(addon.eval("return { tostring(VanguardDB.profiles.Raid.theme.reduceMotion), tostring(VanguardDB.profiles.Default.theme.reduceMotion), ns.ProfileName() }"), "Raid as it was, Default untouched").toEqual(["true", "true", "Raid"]);
});

it("H65-o-2 a profile switch while setup is closed, or one that keeps the name, does not restart a run", () => {
  const addon = loggedIn(CLICK_LUA + H65O_LIVE_OFF, { savedVariables: H65O_SAVED });
  addon.eval('ns.PickProfile("Raid")');
  expect(chatHas(addon, /setup starts over/), "setup was closed: nothing said").toBe(false);
  addon.eval("ns.Setup.Open() ns.ProfileChanged()");
  expect(chatHas(addon, /setup starts over/), "the same profile: nothing said").toBe(false);
});

it("H65-o-2 a switch before setup changed anything says it starts over without naming a copy", () => {
  const addon = loggedIn(CLICK_LUA + H65O_LIVE_OFF, { savedVariables: H65O_SAVED });
  addon.eval("ns.Setup.Open()");
  addon.eval('ns.PickProfile("Raid")');
  expect(chatHas(addon, /setup starts over on Raid\. What it changed on Default stays\.$/), "chat says so, no copy named").toBe(true);
});

it("H65-G1 a run that leaves a profile and comes back keeps that profile's copy from before setup until the run ends", () => {
  const addon = h65oTickMotion();
  const copy = "return VanguardDB.profiles['Default backup'].theme == nil or VanguardDB.profiles['Default backup'].theme.reduceMotion ~= true";
  expect(addon.eval(copy), "the copy holds Default as it was").toBe(true);
  addon.eval('ns.PickProfile("Raid") ns.PickProfile("Default")');
  flip(addon, "game", 1);
  setupClick(addon, "next");
  expect(addon.eval(copy), "the copy from before setup is not overwritten by the next change").toBe(true);
  expect(addon.eval("return VanguardDB.profiles['Default backup 2'] ~= nil"), "the next change backed up elsewhere").toBe(true);
});

it("H65-CR-1 a switch to a profile not used this session, then Done with nothing changed, offers no reload", () => {
  const addon = loggedIn(CLICK_LUA + H65O_LIVE_OFF, { savedVariables: H65O_SAVED });
  addon.eval("ns.Setup.Open()");
  addon.eval('ns.PickProfile("Raid")');
  addon.update(0.01);
  nexts(addon, 8);
  expect(allSet(addon)[0], "All set: nothing changed on Raid").toEqual(["All set. This run changed nothing: Done closes setup."]);
  setupClick(addon, "next");
  expect(addon.eval("return { Vanguard_Setup:IsShown(), Vanguard_Reload ~= nil and Vanguard_Reload:IsShown() }"), "setup closed, no reload offer").toEqual([false, false]);
});

it("H65-CR-2 an owed run closed after a profile switch keeps the first profile's copy from before setup on record and held", () => {
  const saved = "VanguardDB = { version = 2, profiles = { Default = {}, Raid = { theme = { reduceMotion = true } } } }\nVanguardCharDB = {}\n";
  const addon = loggedIn(CLICK_LUA + H65O_LIVE_OFF, { firstRun: true, savedVariables: saved });
  nexts(addon, 3);
  flip(addon, "comfort", 4);
  setupClick(addon, "next");
  expect(addon.eval("return { VanguardCharDB.setupBackup, ns.PickProfile('Raid') }"), "Default's copy on record, then a live switch").toEqual(["Default backup", true]);
  setupClick(addon, "close");
  expect(addon.eval("return { Vanguard_Setup:IsShown(), VanguardCharDB.setupBackup }"), "closed early: the next run (after a reload too) still finds Default's copy").toEqual([false, "Default backup"]);
  addon.eval('ns.PickProfile("Default")');
  expect(addon.eval("return ns.BackupProfile()"), "held for the session: a rolling backup of Default goes elsewhere").toBe("Default backup 2");
});

// An owed run that leaves Default and comes back, with or without a change on Raid between: Default's copy from before
// setup is neither taken again as this visit's backup nor let go, so the change backs up elsewhere.
for (const [label, onRaid] of [["with no change on Raid", ""], ["after a change on Raid", 'local r = Vanguard_Setup.pages.game.rows[1] r:GetScript("OnClick")(r) local b = Vanguard_Setup.next b:GetScript("OnClick")(b, "LeftButton")']]) {
  it(`H65-CR-2 an owed run back on the profile it left, ${label}, keeps that profile's copy from before setup`, () => {
    const saved = "VanguardDB = { version = 2, profiles = { Default = {}, Raid = { theme = { reduceMotion = true } } } }\nVanguardCharDB = {}\n";
    const addon = loggedIn(CLICK_LUA + H65O_LIVE_OFF, { firstRun: true, savedVariables: saved });
    nexts(addon, 3);
    flip(addon, "comfort", 4);
    setupClick(addon, "next");
    addon.eval(`ns.PickProfile("Raid") ${onRaid} ns.PickProfile("Default")`);
    flip(addon, onRaid ? "helpers" : "game", 1);
    setupClick(addon, "next");
    expect(addon.eval("local c = VanguardDB.profiles['Default backup'] return { c.theme == nil or c.theme.reduceMotion ~= true, VanguardCharDB.setupBackup }"), "the copy holds Default as it was; this visit's change backed up elsewhere").toEqual([true, "Default backup 2"]);
  });
}

// Clicks Use recommended for my role on the layout step.
const oneClick = (addon) => addon.eval("local b = Vanguard_Setup.pages.layout.oneClick b:GetScript('OnClick')(b, 'LeftButton')");

it("1.0 one-click setup: Use recommended for my role applies your role's layout, your screen's sizes and every recommended switch, then shows All set", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + ACTIONS_ENV + "__wfgStub.setScreen(2560, 1440) __wfgWorld.cvars.nameplateShowEnemies = '0'", { firstRun: true });
  expect(addon.eval("local b = Vanguard_Setup.pages.layout.oneClick return { b.text:GetText(), b:IsVisible() }"), "the layout step shows the button").toEqual(["Use recommended for my role", true]);
  oneClick(addon);
  expect(addon.eval("return Vanguard_Setup.caption:GetText()"), "it goes straight to All set").toBe("Step 9 of 9 · All set");
  expect(addon.eval("return { GetCVar('nameplateShowEnemies'), ns.Settings('Quiet').camera, ns.Theme.Settings().hudLook }"), "the game's rows and the Shield look are set").toEqual(["1", 2.6, "shield"]);
  expect(applied(addon), "the recommended helpers and combat rows are on; the chat filter, quest automation and a damage dealer's threat panel stay off").toEqual([true, false, true, true, true, true, false, true, true, true, false, true, true]);
  const [lines, undo] = allSet(addon);
  expect(lines.slice(0, 3), "All set names the layout for your role and your screen's preset first").toEqual(["All set. Done closes setup. This run changed:", "Layout: Centered: damage", "Screen: 1440p"]);
  expect([lines.includes("Enemy nameplates (the V key): On"), undo], "then the switches it turned on, with Undo setup").toEqual([true, true]);
  expect(chatHas(addon, /as it was before setup is saved as profile Default backup/), "the profile was backed up first").toBe(true);
  setupClick(addon, "next");
  expect(addon.eval("return { VanguardDB.setupDone == true, ns.Setup.Step() or 0 }"), "Done ends setup").toEqual([true, 0]);
});

it("H73-s-1 one-click setup leaves what the player set in /vg alone, as the walk does, and the text size follows the screen preset", () => {
  const saved = "VanguardDB = { version = 2, profiles = { Default = { theme = { textScale = 1.25 } } } }\nVanguardCharDB = {}\n";
  const env = UNITS_ENV + RAID_ENV + "__wfgStub.setScreen(1920, 1080)";
  const addon = loggedIn(env, { firstRun: true, savedVariables: saved });
  // Two offered rows the player turned on after setup opened.
  addon.eval("ns.SetupGuide.ROWS.comfort[4].access[1].set(true) ns.SetupGuide.ROWS.helpers[2].access[1].set(true)");
  oneClick(addon);
  expect(addon.eval("return { ns.SetupGuide.ROWS.comfort[4].access[1].get(), ns.SetupGuide.ROWS.helpers[2].access[1].get() }"), "offered rows stay as they are now").toEqual([true, true]);
  const walk = loggedIn(env, { firstRun: true, savedVariables: saved });
  walk.eval("local c = Vanguard_Setup.pages.layout.choices[1] c:GetScript('OnClick')(c)");
  walk.eval("for _, b in ipairs(Vanguard_Setup.pages.screen.choices) do if b.value == '1080' then b:GetScript('OnClick')(b) end end");
  for (let i = 0; i < 8; i += 1) walk.eval("local b = Vanguard_Setup.next b:GetScript('OnClick')(b, 'LeftButton')");
  expect(addon.eval("return ns.Theme.Settings().textScale"), "the text size is the walk's").toBe(walk.eval("return ns.Theme.Settings().textScale"));
  expect(allSet(addon)[0].some((l) => /Larger text/.test(l)), "All set shows no Larger text line the player never asked for").toBe(false);
});

it("1.0 one-click setup: a tank gets the tanking layout and the threat panel, and Undo setup puts it all back", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV + "\n__wfgWorld.spec = 1 GetSpecializationRole = function() return 'TANK' end", { firstRun: true });
  oneClick(addon);
  expect([allSet(addon)[0][1], ...addon.eval("return { ns.Settings('GroupThreat').show, ns.Settings('UnitFrames').targetHeight }")], "Centered: tanking (its 44 tall target frame), with the group threat panel").toEqual(["Layout: Centered: tanking", true, 44]);
  addon.eval("local b = Vanguard_Setup.pages.done.undo b:GetScript('OnClick')(b) Vanguard_Question.confirm:GetScript('OnClick')(Vanguard_Question.confirm)");
  expect(addon.eval("return { ns.Settings('GroupThreat').show == true, ns.Settings('UnitFrames').targetHeight }"), "Undo takes the panel and the tall target frame (44) back to the default 36").toEqual([false, 36]);
});

it("1.0 one-click setup: a narrow screen gets Fit my screen, a small one keeps its sizes", () => {
  const narrow = loggedIn(UNITS_ENV + RAID_ENV + "__wfgStub.setScreen(1229, 768)", { firstRun: true });
  oneClick(narrow);
  expect(allSet(narrow)[0][2], "Fit is the screen choice it takes").toBe("Screen: Fit my screen");
  const small = loggedIn(UNITS_ENV + RAID_ENV + "__wfgStub.setScreen(1366, 768)", { firstRun: true });
  oneClick(small);
  expect(allSet(small)[0].some((l) => l.startsWith("Screen:")), "a screen too small for a preset, already wide enough, keeps its sizes").toBe(false);
});

it("1.0 one-click setup: the button stands a gap under the tallest layout hint and above the footer, inside the window", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV, { firstRun: true });
  const room = addon.eval(`local f, page = Vanguard_Setup, Vanguard_Setup.pages.layout
    local tallest = 0
    for _, b in ipairs(page.choices) do page.hint:SetText(b.hint) tallest = math.max(tallest, page.hint:GetStringHeight()) end
    local hintBottom = page.hint:GetTop() - tallest
    return { hintBottom - page.oneClick:GetTop() >= ns.Theme.SPACE.gap - 0.5, page.oneClick:GetBottom() >= f.next:GetTop(), page.oneClick:GetLeft() >= f:GetLeft(), page.oneClick:GetRight() <= f:GetRight() }`);
  expect(room, "under the tallest hint by a gap, over the footer, inside the window's sides").toEqual([true, true, true, true]);
});
