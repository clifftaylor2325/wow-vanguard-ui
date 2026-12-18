// watchsignals: Watch list part two (Modules/WatchListSignals.lua): procs by the game's own light, cooldowns and your
// debuffs on your target, Vanguard's real Lua in the TEST-ONLY headless client (scripts/lib/lua-harness.mjs).

import { expect, it } from "vitest";
import { loggedIn } from "./helpers.mjs";
import { moduleOn } from "./lifecycle-helpers.mjs";

// TEST-ONLY speech: every line said.
const SPEECH = `
  __spoken = {}
  C_VoiceChat = { GetTtsVoices = function() return { { voiceID = 7, name = "TEST-ONLY voice" } } end,
    SpeakText = function(voice, text) __spoken[#__spoken + 1] = text end }
`;

// The watch list's icons on screen: { texture, greyed, mark, sweeping } each, in order.
const ICONS = `
  local out = {}
  for _, c in ipairs(ns.GetModule("WatchList").cells) do
    if c:IsShown() then out[#out + 1] = { tostring(c.icon:GetTexture()), c.icon:IsDesaturated() == true, c.mark:GetText(), c.cooldown.__cooldown ~= nil } end
  end
  return out
`;

// The icons as a list (an empty Lua table reads as {}).
const icons = (addon) => { const r = addon.eval(ICONS); return Array.isArray(r) ? r : []; };
// What the game's voice said, in order.
const spoken = (addon) => { const r = addon.eval("return __spoken"); return Array.isArray(r) ? r : []; };
// The add menu's words, after its first row.
const choices = (addon) => { const r = addon.eval('local out = {} for i, c in ipairs(ns.GetModule("WatchList").Choices()) do if i > 1 then out[#out + 1] = c[2] end end return out'); return Array.isArray(r) ? r : []; };

const WL = 'local WL = ns.GetModule("WatchList")';

// A warrior with the Watch list switched on (it starts off) and Say it aloud ticked, Overpower, Recklessness and Rend learned, the list checked once.
function warrior() {
  const addon = loggedIn(SPEECH, { savedVariables: "VanguardDB.profiles = { Default = { WatchList = { speak = true } } }" + moduleOn("WatchList") });
  addon.world.setUnit("player", { class: "WARRIOR", className: "Warrior" });
  addon.eval(`__wfgWorld.learn(7384, { name = "Overpower", icon = "TEST-ONLY-overpower" })
    __wfgWorld.learn(1719, { name = "Recklessness", icon = "TEST-ONLY-reckless" })
    __wfgWorld.learn(772, { name = "Rend", icon = "TEST-ONLY-rend" })
    __wfgWorld.learn(78, { name = "Heroic Strike" })
    VanguardCharDB.watchList = { lines = {}, seeded = true }`);
  addon.update(0.05);
  return addon;
}

// Rend on the target, put there by the player, `left` seconds from now.
const rend = (addon, left) => addon.eval(`__wfgWorld.addAura("target", { name = "Rend", spellId = 772, isHarmful = true, sourceUnit = "player",
  isFromPlayerOrPlayerPet = true, duration = 15, expirationTime = GetTime() + ${left} })`);

it("watch list: a proc the game lights shows by your character and is said once; its light going takes it off", () => {
  const addon = warrior();
  addon.eval("__wfgWorld.overlayed = { [7384] = true }");
  addon.fire("SPELL_ACTIVATION_OVERLAY_GLOW_SHOW", 7384);
  addon.update(0.05);
  expect(choices(addon), "the lit spell is on the add menu").toEqual(["Overpower (proc)"]);
  addon.eval(`${WL} WL.Pick("proc:7384") WL.Pick("proc:7384") WL.Pick("nothing")`);
  expect(addon.eval(`${WL} return { #WL.Lines(), WL.Lines()[1].kind, WL.Lines()[1].when }`), "one proc line").toEqual([1, "proc", "lit"]);
  expect(icons(addon), "shown in colour").toEqual([["TEST-ONLY-overpower", false, "", false]]);
  expect(spoken(addon), "said once").toEqual(["Overpower can be used"]);
  expect(choices(addon), "not offered again").toEqual([]);
  addon.eval("__wfgWorld.overlayed = {}");
  addon.fire("SPELL_ACTIVATION_OVERLAY_GLOW_HIDE", 7384);
  addon.update(0.05);
  expect(icons(addon), "the light went").toEqual([]);
});

it("watch list: a proc line keeps what it showed while the game hides its answer, and shows nothing on a client without the call", () => {
  const addon = warrior();
  addon.eval(`${WL} WL.Add(7384, "proc") __wfgWorld.overlayed = { [7384] = true } WL.Refresh()`);
  addon.eval("C_SpellActivationOverlay.IsSpellOverlayed = function() return __wfgWorld.secret(false) end");
  addon.fire("SPELL_ACTIVATION_OVERLAY_GLOW_HIDE", 7384);
  addon.update(0.05);
  expect(icons(addon).length, "hidden: still shown").toBe(1);
  expect(addon.eval("return ns.SpellLit(7384)"), "a hidden light is unknown").toBe(null);
  addon.eval("C_SpellActivationOverlay = nil IsSpellOverlayed = nil");
  expect(addon.eval("return { ns.SpellLit(7384) == nil, ns.SpellLit(nil) == nil }"), "no call: unknown").toEqual([true, true]);
  addon.eval(`${WL} VanguardCharDB.watchList.lines = {} WL.Add(78, "proc") WL.Refresh()`);
  expect(icons(addon), "a new line on that client shows nothing").toEqual([]);
});

it("watch list: a spell you cast that goes on a cooldown is offered; its line says it is ready once it was seen cooling", () => {
  const addon = warrior();
  addon.eval("__wfgWorld.spellCooldowns[1719] = { start = GetTime(), duration = 30 } __wfgWorld.spellCooldowns[78] = { start = GetTime(), duration = 1.5, gcd = true }");
  addon.fire("UNIT_SPELLCAST_SUCCEEDED", "player", "TEST-ONLY-guid", 1719);
  addon.fire("UNIT_SPELLCAST_SUCCEEDED", "player", "TEST-ONLY-guid", 78);
  addon.update(0.05);
  expect(choices(addon), "the cooldown, not the global one").toEqual(["Recklessness (cooldown)"]);
  addon.eval(`${WL} WL.Pick("cooldown:1719")`);
  expect(icons(addon), "cooling: nothing yet").toEqual([]);
  addon.advance(31);
  expect(icons(addon), "ready: shown, told at the moment it ended").toEqual([["TEST-ONLY-reckless", false, "", false]]);
  expect(spoken(addon), "said once").toEqual(["Recklessness is ready"]);
  addon.eval(`${WL} WL.SetWhen(1, "cooling") __wfgWorld.spellCooldowns[1719] = { start = GetTime(), duration = 30 }`);
  addon.fire("SPELL_UPDATE_COOLDOWN");
  addon.update(0.05);
  expect(icons(addon), "while it cools down, with its sweep, not said").toEqual([["TEST-ONLY-reckless", false, "", true]]);
  expect(spoken(addon).length, "nothing more said").toBe(1);
});

it("watch list: a cooldown line ready at login is shown but not said, and keeps what it showed while the game hides cooldowns", () => {
  const addon = warrior();
  addon.eval(`${WL} WL.Add(1719, "cooldown")`);
  expect(icons(addon).length, "ready, shown").toBe(1);
  expect(spoken(addon), "not said: it was never seen cooling").toEqual([]);
  addon.eval("C_Spell.GetSpellCooldown = function() return { startTime = __wfgWorld.secret(5), duration = __wfgWorld.secret(30) } end");
  addon.eval(`${WL} WL.SetWhen(1, "cooling")`);
  expect(icons(addon), "hidden: it keeps the state it had (ready), so a cooling line shows nothing").toEqual([]);
  addon.fire("UNIT_SPELLCAST_SUCCEEDED", "player", "TEST-ONLY-guid", 1719);
  addon.fire("UNIT_SPELLCAST_SUCCEEDED", "player", "TEST-ONLY-guid", addon.eval("return __wfgWorld.secret(1)"));
  addon.update(0.05);
  expect(choices(addon), "a hidden cooldown or spell is not noted").toEqual([]);
});

it("watch list: your debuff on a foe you target is offered, shown in its last seconds and said once", () => {
  const addon = warrior();
  addon.world.setUnit("target", { name: "TEST-ONLY Boar", reaction: 2 });
  rend(addon, 15);
  addon.world.addAura("target", { name: "TEST-ONLY Sunder", spellId: 7386, isHarmful: true, sourceUnit: "party1" });
  addon.update(0.05);
  expect(choices(addon), "your debuff, not another's").toEqual(["Rend (on your target)"]);
  addon.eval(`${WL} WL.Pick("debuff:772")`);
  expect(icons(addon), "plenty left: nothing").toEqual([]);
  addon.advance(12.5);
  expect(icons(addon), "its last seconds, with its sweep").toEqual([["TEST-ONLY-rend", false, "", true]]);
  expect(spoken(addon), "said once").toEqual(["Rend on your target is about to end"]);
  addon.eval(`${WL} WL.SetWhen(1, "on") WL.Refresh()`);
  expect(icons(addon).length, "a line for while it is on shows its last seconds too").toBe(1);
});

it("watch list: a debuff line marks a foe that lacks it, and stays quiet for a friend, a dead foe and hidden auras", () => {
  const addon = warrior();
  addon.world.setUnit("target", { name: "TEST-ONLY Boar", reaction: 4 });
  addon.eval(`${WL} WL.Add(772, "debuff") WL.SetWhen(1, "absent")`);
  expect(icons(addon), "greyed with !").toEqual([["TEST-ONLY-rend", true, "!", false]]);
  expect(spoken(addon), "said once").toEqual(["Rend is not on your target"]);
  // Sets the target's fields, looks again and counts the icons.
  const look = (fields) => { addon.world.setUnit("target", fields); addon.fire("PLAYER_TARGET_CHANGED"); addon.update(0.05); return icons(addon).length; };
  expect(look({ reaction: 5 }), "a friend").toBe(0);
  expect(look({ reaction: 2, dead: true }), "a dead foe").toBe(0);
  addon.eval("C_Secrets = C_Secrets or {} C_Secrets.ShouldAurasBeSecret = function() return true end");
  expect(look({ dead: false }), "hidden auras").toBe(0);
  addon.world.addAura("target", { name: "Rend", spellId: 772, isHarmful: true, sourceUnit: "player", isFromPlayerOrPlayerPet: true });
  expect(choices(addon), "nothing noted while hidden").toEqual([]);
});

it("watch list: a debuff without an end shows while it is on, without a sweep; the target's events wait for a debuff line", () => {
  const addon = warrior();
  addon.world.setUnit("target", { name: "TEST-ONLY Boar", reaction: 2 });
  addon.eval(`${WL} WL.Add(772, "debuff") WL.SetWhen(1, "on")`);
  addon.world.addAura("target", { name: "Rend", spellId: 772, isHarmful: true, sourceUnit: "player", isFromPlayerOrPlayerPet: true, duration: 0 });
  addon.update(0.05);
  expect(icons(addon), "on, no sweep").toEqual([["TEST-ONLY-rend", false, "", false]]);
  addon.eval(`${WL} WL.Remove(1) WL.Refresh() __looks = 0 local refresh = WL.Refresh WL.Refresh = function() __looks = __looks + 1 refresh() end`);
  addon.fire("PLAYER_TARGET_CHANGED");
  addon.update(0.05);
  expect(addon.eval("return __looks"), "no debuff line: no look").toBe(0);
});

it("watch list: the page's rows give a debuff line its menu of three and a proc line none; the pick lists are capped", () => {
  const addon = warrior();
  addon.eval(`${WL} WL.Add(772, "debuff") WL.Add(7384, "proc") WL.Add(1719, "cooldown")`);
  addon.slash("");
  addon.eval('ns.Options.Show("tools")');
  const rows = addon.eval(`${WL} local out = {} for _, f in ipairs(__wfgStub.frames) do if f.when and f.label and f.remove then out[#out + 1] = f.label:GetText() end end return out`);
  expect(Object.values(rows).sort(), "menus on the debuff and cooldown rows").toEqual(["Recklessness", "Rend"]);
  expect(addon.texts("When it is about to end").length, "the debuff's way shown").toBeGreaterThan(0);
  expect(addon.eval(`${WL} local set = {} for id = 1, WL.SEEN_MOST + 5 do WL.Note(set, id) end WL.Note(set, nil) local n = 0 for _ in pairs(set) do n = n + 1 end return n`), "capped").toBe(60);
});

it("watch list: the next look waits for the soonest change, and at least a moment", () => {
  const addon = warrior();
  addon.eval(`${WL} WL.wakeIn = nil WL.WakeIn(-1) WL.WakeIn(5) __looks = 0 local refresh = WL.Refresh WL.Refresh = function() __looks = __looks + 1 end WL.Wake()`);
  expect(addon.eval(`${WL} return WL.wakeIn`), "the soonest wins").toBe(-1);
  addon.update(0.05);
  expect(addon.eval("return __looks"), "not before the least wait").toBe(0);
  addon.advance(0.25);
  expect(addon.eval("return __looks"), "then once").toBe(1);
});

it("watch list: a held line keeps its sweep while the client hides what it is read from", () => {
  const addon = warrior();
  addon.eval(`__wfgWorld.learn(12345, { name = "TEST-ONLY Enrage" }) ${WL} WL.Add(12345) WL.SetWhen(1, "have") WL.Add(1719, "cooldown") WL.SetWhen(2, "cooling")`);
  addon.world.addAura("player", { name: "TEST-ONLY Enrage", spellId: 12345, duration: 12, expirationTime: addon.eval("return GetTime() + 12"), sourceUnit: "player" });
  addon.eval("__wfgWorld.spellCooldowns[1719] = { start = GetTime(), duration = 30 }");
  addon.eval(`${WL} WL.Refresh()`);
  expect(icons(addon).map((i) => i[3]), "both sweeping").toEqual([true, true]);
  addon.eval("C_Secrets = C_Secrets or {} C_Secrets.ShouldAurasBeSecret = function() return true end");
  addon.eval("C_Spell.GetSpellCooldown = function() return { startTime = __wfgWorld.secret(5), duration = __wfgWorld.secret(30) } end");
  addon.eval(`${WL} WL.Refresh()`);
  expect(icons(addon).map((i) => i[3]), "hidden: both keep their sweep").toEqual([true, true]);
});

it("watch list: a saved line without a way of telling counts as its kind's first", () => {
  const addon = warrior();
  addon.eval(`${WL} VanguardCharDB.watchList.lines = { { ids = { 7384 } } } WL.Refresh()`);
  expect(icons(addon), "a buff line: missing").toEqual([["TEST-ONLY-overpower", true, "!", false]]);
  expect(spoken(addon), "and told").toEqual(["Overpower is missing"]);
});

// Counts the checks (WL.Refresh) from here on, in __looks.
const COUNT_LOOKS = `${WL} __looks = 0 local refresh = WL.Refresh WL.Refresh = function() __looks = __looks + 1 return refresh() end`;
// Fires n frames of an aura change on a unit and returns the checks they made.
const auraFrames = (addon, unit, n) => {
  addon.eval("__looks = 0");
  for (let i = 0; i < n; i++) {
    addon.fire("UNIT_AURA", unit, { isFullUpdate: false, updatedAuraInstanceIDs: [i + 1] });
    addon.update(1 / 60);
  }
  return addon.eval("return __looks");
};

it("watch list: in a fight your own auras changing look again only for a line shown while you have it", () => {
  const addon = warrior();
  addon.eval(`${WL} WL.Add(6673) ${COUNT_LOOKS}`);
  expect(auraFrames(addon, "player", 3), "out of a fight: a missing line is checked").toBe(3);
  addon.eval("__wfgStub.inCombat = true");
  expect(auraFrames(addon, "player", 30), "in a fight, no line that reads them: no look").toBe(0);
  addon.eval(`__wfgWorld.learn(12345, { name = "TEST-ONLY Enrage" }) ${WL} WL.Add(12345) WL.SetWhen(#WL.Lines(), "have")`);
  expect(auraFrames(addon, "player", 30), "a line shown while you have it: looked at each time").toBe(30);
});

it("watch list: checks in a row keep the one look already waiting for a cooldown's end", () => {
  const addon = warrior();
  addon.eval(`__wfgWorld.spellCooldowns[1719] = { start = GetTime(), duration = 30 } ${WL} WL.Add(1719, "cooldown")
    __restarts = 0 local still = ns.AfterStill
    ns.AfterStill = function(k, ...) if k == "watch list wake" then __restarts = __restarts + 1 end return still(k, ...) end`);
  for (let i = 0; i < 60; i++) { addon.eval(`${WL} WL.Refresh()`); addon.update(1 / 60); }
  expect(addon.eval("return __restarts"), "the waiting look kept").toBe(0);
  addon.eval(`${WL} __wfgWorld.spellCooldowns[1719] = { start = GetTime(), duration = 5 } WL.Refresh()`);
  expect(addon.eval("return __restarts"), "a sooner change: a new look").toBe(1);
  addon.eval("__wfgWorld.spellCooldowns[1719] = nil");
  addon.advance(6);
  expect(spoken(addon), "ready told when the look comes").toEqual(["Recklessness is ready"]);
  expect(addon.eval(`${WL} return WL.wakeAt`), "none waits after it").toBe(null);
});

it("watch list: your target's auras changing while the client hides them look once, to clear a debuff line", () => {
  const addon = warrior();
  addon.world.setUnit("target", { name: "TEST-ONLY Boar", reaction: 2 });
  addon.eval(`${WL} WL.Add(772, "debuff") WL.SetWhen(1, "absent") ${COUNT_LOOKS}`);
  expect(icons(addon).length, "absent shown").toBe(1);
  addon.eval("C_Secrets = C_Secrets or {} C_Secrets.ShouldAurasBeSecret = function() return true end");
  expect(auraFrames(addon, "target", 1), "the first look clears it").toBe(1);
  expect(icons(addon).length, "cleared").toBe(0);
  expect(auraFrames(addon, "target", 30), "then nothing to read: no look").toBe(0);
});
