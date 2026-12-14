// noticed: Noticed (Modules/Noticed.lua), Vanguard offering one of its switches once when it sees you do that job by
// hand, in the TEST-ONLY headless client: it counts the game's own calls (hooked the safe way), offers through the
// notice lane at a watch's count, once ever and once a session, never in a fight, and Turn it on writes the setting.

import { expect, it } from "vitest";
import { createAddon } from "../lib/lua-harness.mjs";
import { CLICK_LUA, chatHas, loggedIn, SETUP_DONE, setCombat } from "./helpers.mjs";
import { lifecycleCases } from "./lifecycle-helpers.mjs";

const NO = 'ns.GetModule("Noticed")';

// The calls the TEST-ONLY client lacks that Noticed watches, as the game's own (GameDialogDefs.lua), recording nothing.
const CALLS = "DeclineGroup = function() end DeclineGuild = function() end RepopMe = function() end";

// A logged-in character with the watched calls and the click helper.
const ready = (extra = "") => loggedIn(`${CLICK_LUA} ${CALLS} ${extra}`);

// The card as it shows now.
const card = (addon) => addon.eval(`local c = Vanguard_Noticed
  if not c then return { shown = false } end
  return { shown = c:IsShown(), did = c.did:GetText(), can = c.can:GetText(), key = c.key }`);

// Repairs by hand n times (the game's own call).
const repair = (addon, n) => {
  for (let i = 0; i < n; i++) addon.eval("RepairAllItems()");
};

lifecycleCases("Noticed", (saved = "") => {
  const addon = createAddon({ savedVariables: SETUP_DONE + saved });
  addon.eval(CALLS);
  addon.login();
  addon.advance(1);
  return addon;
});

it("noticed: three repairs by hand with Repair at merchants off offer it once, on a card through the notice lane", () => {
  const addon = ready();
  addon.eval('ns.Settings("Merchant").repair = false');
  repair(addon, 2);
  expect(card(addon).shown, "not yet at two").toBe(false);
  repair(addon, 1);
  const c = card(addon);
  expect(c.shown, "offered at three").toBe(true);
  expect(c.did).toBe("You repaired by hand 3 times.");
  expect(c.can).toMatch(/repair as a merchant's window opens/);
  expect(addon.eval("return ns.Notices.Session().list[#ns.Notices.Session().list].link"), "on the session's list with its Show").toBe("noticed:repair");
  addon.eval("Vanguard_Noticed:Hide()");
  repair(addon, 5);
  expect(card(addon).shown, "offered once").toBe(false);
  expect(addon.eval("return VanguardDB.noticed.offered.repair"), "kept as offered").toBe(true);
});

it("noticed: Turn it on switches the setting on in the profile and says so; Show me opens the options at its row", () => {
  const addon = ready();
  addon.eval('ns.Settings("Merchant").repair = false');
  repair(addon, 3);
  addon.eval('__click("Show me")');
  expect(addon.eval("return ns.Options.Frame():IsShown() and ns.Options.current"), "the options at the merchant's page").toBeTruthy();
  addon.eval(`${NO}.TurnOn("repair")`);
  expect(addon.eval('return ns.Settings("Merchant").repair'), "on").toBe(true);
  expect(chatHas(addon, /Repair at merchants: on\. Undo puts it back/), "said so").toBe(true);
});

it("noticed: nothing is counted while the switch is on or its module is off, and nothing is offered a second time a session", () => {
  const addon = ready();
  repair(addon, 5);
  expect(addon.eval("return VanguardDB.noticed and VanguardDB.noticed.counts.repair"), "repair is on by default: not counted").toBeFalsy();
  addon.eval('ns.Settings("Quiet").duels = false ns.SetModuleEnabled("Quiet", false)');
  addon.fire("DUEL_REQUESTED", "TEST-ONLY Duelist");
  addon.eval("CancelDuel()");
  expect(addon.eval("return VanguardDB.noticed.counts.duels"), "Quiet off: not counted").toBeFalsy();
  addon.eval('ns.SetModuleEnabled("Quiet", true) ns.Settings("Merchant").repair = false');
  repair(addon, 3);
  addon.eval("Vanguard_Noticed:Hide()");
  for (let i = 0; i < 4; i++) {
    addon.fire("DUEL_REQUESTED", "TEST-ONLY Duelist");
    addon.eval("CancelDuel()");
  }
  expect(addon.eval("return VanguardDB.noticed.counts.duels"), "counted").toBe(4);
  expect(addon.eval("return VanguardDB.noticed.offered.duels"), "but one offer a session").toBeFalsy();
});

it("noticed: a decline counts only after a duel request; a forfeit or an accepted duel does not", () => {
  const addon = ready('ns.Settings("Quiet").duels = false');
  addon.eval("CancelDuel()");
  addon.fire("DUEL_REQUESTED", "TEST-ONLY Duelist");
  addon.eval("AcceptDuel() CancelDuel()");
  expect(addon.eval("return VanguardDB.noticed and VanguardDB.noticed.counts.duels"), "no request answered by a decline").toBeFalsy();
  addon.fire("DUEL_REQUESTED", "TEST-ONLY Duelist");
  addon.fire("DUEL_FINISHED");
  addon.eval("CancelDuel()");
  addon.fire("DUEL_REQUESTED", "TEST-ONLY Duelist");
  addon.eval("CancelDuel()");
  expect(addon.eval("return VanguardDB.noticed.counts.duels"), "one decline by hand").toBe(1);
});

it("noticed: a release counts only in a battleground, and a merchant visit that sold grays counts once", () => {
  const addon = ready('ns.Settings("Quiet").pvpRelease = false ns.Settings("Merchant").junk = false');
  addon.eval("RepopMe()");
  expect(addon.eval("return VanguardDB.noticed and VanguardDB.noticed.counts.pvpRelease"), "not in a battleground").toBeFalsy();
  addon.eval('IsInInstance = function() return true, "pvp" end RepopMe()');
  expect(addon.eval("return VanguardDB.noticed.counts.pvpRelease")).toBe(1);
  addon.eval('__grays = 3 ns.GetModule("Merchant").Junk = function() local t = {} for i = 1, __grays do t[i] = {} end return t end');
  addon.fire("MERCHANT_SHOW");
  addon.eval("__grays = 0");
  addon.fire("MERCHANT_CLOSED");
  addon.fire("MERCHANT_CLOSED");
  addon.fire("MERCHANT_SHOW");
  addon.fire("MERCHANT_CLOSED");
  expect(addon.eval("return VanguardDB.noticed.counts.junk"), "one visit sold them, the next had none").toBe(1);
});

it("noticed: an offer that comes in a fight waits for its end, and the list under Notices keeps it with its Turn on", () => {
  const addon = ready('ns.Settings("QuestAuto").accept = false');
  setCombat(addon, true);
  addon.fire("PLAYER_REGEN_DISABLED");
  for (let i = 0; i < 10; i++) addon.eval("AcceptQuest()");
  expect(card(addon).shown, "not in the fight").toBe(false);
  setCombat(addon, false);
  expect(card(addon).key, "after it").toBe("accept");
  addon.eval('ns.Options.Show("general") ns.Options.JumpTo("Noticed")');
  addon.eval('__click("Turn on: Accept quests")');
  expect(addon.eval('return ns.Settings("QuestAuto").accept'), "the list's button turns it on").toBe(true);
});

it("noticed: the card goes when the module is switched off, and a client without a watched call is left alone", () => {
  const addon = loggedIn("RepopMe = nil");
  addon.eval('ns.Settings("Merchant").repair = false');
  repair(addon, 3);
  expect(card(addon).shown).toBe(true);
  addon.eval('ns.SetModuleEnabled("Noticed", false)');
  expect(card(addon).shown, "gone").toBe(false);
  expect(addon.eval(`return ${NO}.TurnOn("nonsense") == nil and ${NO}.ShowMe("nonsense") == nil`), "an unknown key does nothing").toBe(true);
});

it("noticed: quests Quest automation accepts itself (shared ones) are not counted as accepted by hand", () => {
  const addon = ready('ns.Settings("QuestAuto").accept = false');
  addon.eval(`local QA = ns.GetModule("QuestAuto") for _ = 1, 10 do QA.accepting = true AcceptQuest() QA.accepting = false end`);
  expect(addon.eval(`return ${NO}.Store().counts.accept or 0`), "none counted").toBe(0);
  expect(card(addon).shown).toBe(false);
});

it("noticed: an offer held through a fight while the module stops is not kept as offered, and the session may offer again", () => {
  const addon = ready('ns.Settings("Merchant").repair = false');
  setCombat(addon, true);
  addon.fire("PLAYER_REGEN_DISABLED");
  repair(addon, 3);
  addon.eval('ns.SetModuleEnabled("Noticed", false)');
  setCombat(addon, false);
  addon.fire("PLAYER_REGEN_ENABLED");
  addon.advance(1);
  expect(addon.eval(`return ${NO}.Store().offered.repair == true`), "not kept").toBe(false);
  addon.eval('ns.SetModuleEnabled("Noticed", true)');
  repair(addon, 1);
  expect(card(addon).key, "offered again").toBe("repair");
});

it("noticed: a taken offer's Turn on button is greyed and says why, and Show me without a row opens the Modules page", () => {
  const addon = ready('ns.Settings("Merchant").repair = false');
  repair(addon, 3);
  addon.eval(`${NO}.TurnOn("repair")`);
  addon.eval('ns.Options.Show("general") ns.Options.JumpTo("Noticed")');
  expect(addon.eval(`for _, w in ipairs(__wfgStub.frames) do local fs = w.text
    if w.IsEnabled and w.source and type(fs) == "table" and fs.__text == "Turn on: Repair at merchants" then
      return ns.Options.WhyGreyed(w) end end`), "why it is greyed").toBe("It's on.");
  addon.eval(`ns.Options.SettingHit = function() return nil end ns.Options.ModuleHit = function() return nil end ${NO}.ShowMe("repair")`);
  expect(addon.eval("return ns.Options.current"), "the Modules page").toBe("modules");
});
