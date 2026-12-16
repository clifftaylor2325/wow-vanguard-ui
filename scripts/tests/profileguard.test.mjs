// profileguard: Vanguard's real Lua in the TEST-ONLY headless client (scripts/lib/lua-harness.mjs).

import { expect, it } from "vitest";
import { createAddon } from "../lib/lua-harness.mjs";
import { luaValue } from "../lib/lua-emit.mjs";
import { CLICK_LUA, chatHas, expectErrors, loggedIn, setCombat } from "./helpers.mjs";

// Settings-loss guard (Core/SettingsGuard.lua) -----------------------------------------------------

// Logs out (the guard leaves its stamps and backup), then logs in again with `account` and `char` Lua
// for the saved files (each defaults to what the first session saved; "nil" drops a file).
function relog(addon, { account, char, extra = CLICK_LUA } = {}) {
  addon.fire("PLAYER_LOGOUT");
  const sv = addon.savedVariables();
  const next = createAddon({ savedVariables: `VanguardDB = ${account ?? luaValue(sv.account)}\nVanguardCharDB = ${char ?? luaValue(sv.char)}\n` });
  next.eval(extra);
  next.login();
  return next;
}
// Answers the yes/no question: its yes button, or No.
const answer = (addon, yes) => addon.eval(`local b = Vanguard_Question.${yes ? "yes" : "no"} b:GetScript("OnClick")(b, "LeftButton")`);
// The question's text while it shows, else null.
const question = (addon) => addon.eval("return Vanguard_Question and Vanguard_Question:IsShown() and Vanguard_Question.title:GetText() or nil");
// Whether setup is showing.
const setupShown = (addon) => addon.eval("return Vanguard_Setup ~= nil and Vanguard_Setup:IsShown()");
it("settings-loss guard: logout leaves the same stamp in both files, the character's profile and a backup string", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.fire("PLAYER_LOGOUT");
  const sv = addon.savedVariables();
  expect(typeof sv.char.guard.stamp, "a stamp in this character's file").toBe("number");
  expect(sv.account.guard.stamp, "the same stamp in the account file").toBe(sv.char.guard.stamp);
  expect(sv.account.guard.chars["Tester-ForeverTest"], "the account notes the profile each character uses").toEqual({ profile: "Default", uses: {}, stamp: sv.char.guard.stamp });
  expect(sv.char.guard.profile, "the backup names its profile").toBe("Default");
  expect(sv.char.guard.backup.startsWith("VG1:profile:"), "and holds it as a whole-profile string").toBe(true);
  const unnamed = loggedIn("UnitName = function() return nil end");
  unnamed.eval("ns.SettingsGuard.Save()");
  expect(unnamed.eval("return { next(VanguardDB.guard.chars) == nil, type(VanguardCharDB.guard.backup) }"), "a character the client won't name gets no note, but keeps its backup").toEqual([true, "string"]);
});
it("settings-loss guard: a blank account file next to this character's stamp offers the backup, and Restore brings the profile back", () => {
  const first = loggedIn(CLICK_LUA);
  first.slash("accent arcane");
  first.eval('ns.SetMoverPoint("infostrip", "TOPLEFT", "TOPLEFT", 40, -60)');
  const lost = relog(first, { account: "nil" });
  expect(chatHas(lost, /saved settings didn't load this session \(the account file came back blank\)\. This character kept a backup\.$/), "chat says so").toBe(true);
  expect(question(lost), "a question offers the backup").toBe("Vanguard's saved settings didn't load. Restore profile Default from this character's backup?");
  expect(setupShown(lost), "setup waits: it's not a first run").toBe(false);
  lost.eval('ns.Options.Show("general")');
  expect(lost.texts("Vanguard's saved settings didn't load this session.").length, "the General page starts with the notice").toBe(1);
  expect(lost.eval('return __click("Restore the backup")'), "with Restore on it").toBe(true);
  expect(lost.eval("return { VanguardDB.profiles.Default.positions.infostrip.x, VanguardDB.setupDone, VanguardCharDB.setupDone }"), "the profile is back, and setup has run").toEqual([40, true, true]);
  expect(lost.eval("return Vanguard_Reload:IsShown() and Vanguard_Reload.title:GetText()"), "the reload that applies it is offered").toBe("Restored profile Default from this character's backup. Reload the UI now to apply it?");
  expect(lost.texts("Vanguard's saved settings didn't load this session.").length, "the notice goes").toBe(0);
  const back = relog(lost);
  expect(back.eval("return select(1, ns.Theme.Accent()) == ns.Theme.PRESETS.arcane[1]"), "after the reload the accent is back").toBe(true);
  expect([question(back), chatHas(back, /didn't load/)], "and nothing is offered again").toEqual([null, false]);
});
it("settings-loss guard: an account file older than this character's last session; Restore from the question", () => {
  const first = loggedIn(CLICK_LUA);
  first.slash("accent fel");
  first.fire("PLAYER_LOGOUT");
  const sv = first.savedVariables();
  // The account's guard block with this character's note at `stamp`, as every account file since the guard has.
  const note = (stamp) => ({ stamp, chars: { "Tester-ForeverTest": { profile: "Default", stamp } } });
  const old = { ...sv.account, guard: note(sv.char.guard.stamp - 100), profiles: { Default: {} } };
  const lost = relog(first, { account: luaValue(old) });
  expect(chatHas(lost, /the account file came back older than this character's last session/), "chat says the account file is older").toBe(true);
  answer(lost, true);
  expect(lost.eval("return VanguardDB.profiles.Default.theme.accent[1] == ns.Theme.PRESETS.fel[1]"), "Restore puts the newer profile back").toBe(true);
  const same = relog(first, { account: luaValue({ ...old, guard: note(sv.char.guard.stamp) }) });
  expect(question(same), "an account file as new as the character's stamp is fine").toBe(null);
});
it("settings-loss guard: an unanswered loss is told in chat once, stays on the pages, and Keep these settings answers it", () => {
  const first = loggedIn(CLICK_LUA);
  first.fire("PLAYER_LOGOUT");
  const sv = first.savedVariables();
  const stamp = sv.char.guard.stamp - 100;
  const old = { ...sv.account, guard: { stamp, chars: { "Tester-ForeverTest": { profile: "Default", stamp } } } };
  const lost = relog(first, { account: luaValue(old) });
  expect([chatHas(lost, /didn't load this session/), question(lost) !== null], "the first login tells it").toEqual([true, true]);
  answer(lost, false);
  expect(chatHas(lost, /or keep the settings that loaded/), "Not now names Keep").toBe(true);
  const again = relog(lost);
  expect([chatHas(again, /didn't load/), question(again)], "the next login doesn't say it again").toEqual([false, null]);
  again.eval('ns.Options.Show("general")');
  expect(again.texts("Vanguard's saved settings didn't load this session.").length, "the General page still shows it").toBe(1);
  expect(again.eval('return __click("Keep these settings")'), "with Keep these settings on it").toBe(true);
  expect([again.eval("return ns.SettingsGuard.Lost()"), chatHas(again, /keeps the settings that loaded/)], "Keep answers the loss and says so").toEqual([null, true]);
  expect(again.texts("Vanguard's saved settings didn't load this session.").length, "the notice goes").toBe(0);
  again.fire("PLAYER_LOGOUT");
  expect(again.eval("return VanguardCharDB.guard.told == nil and VanguardDB.guard.chars['Tester-ForeverTest'].stamp == VanguardCharDB.guard.stamp"), "logout stamps both files again").toBe(true);
  const fine = relog(again);
  expect([fine.eval("return ns.SettingsGuard.Lost()"), question(fine)], "so the next login finds nothing").toEqual([null, null]);
});
it("settings-loss guard: a logout where the client won't give the normalized realm still notes the same key", () => {
  const addon = loggedIn('GetNormalizedRealmName = function() return nil end');
  expect(addon.eval("return { ns.SettingsGuard.CharKey(), ns.Home.Realm() }"), "the shown name loses its spaces").toEqual(["Tester-ForeverTest", "ForeverTest"]);
});
it("settings-loss guard: notes kept under the realm's shown name fold into the normalized key, the newer winning, and report no loss", () => {
  const first = loggedIn(CLICK_LUA);
  first.fire("PLAYER_LOGOUT");
  const sv = first.savedVariables();
  const stamp = sv.char.guard.stamp;
  const chars = { "Tester-ForeverTest": { profile: "Default", stamp: stamp - 100 }, "Tester-Forever Test": { profile: "Default", stamp }, "Other-Forever Test": { profile: "Other", stamp: 7 }, "Odd-Forever Test": "TEST-ONLY" };
  const next = relog(first, { account: luaValue({ ...sv.account, guard: { stamp, chars } }) });
  expect([next.eval("return ns.SettingsGuard.Lost()"), chatHas(next, /didn't load/)], "the newer note is this character's stamp: nothing was lost").toEqual([null, false]);
  expect(next.eval("local c = VanguardDB.guard.chars return { c['Tester-ForeverTest'].stamp, c['Tester-Forever Test'] == nil, c['Other-ForeverTest'].stamp, c['Odd-ForeverTest'] == nil and c['Odd-Forever Test'] == nil }"), "each spelling folds into one key, and a damaged note is dropped").toEqual([stamp, true, 7, true]);
});
it("settings-loss guard: without a backup it offers to paste a string; Not now leaves the notice, and an unanswered loss keeps the stamps", () => {
  const lost = relog(loggedIn(CLICK_LUA), { account: "nil", char: "{ guard = { stamp = 5 } }" });
  expect(chatHas(lost, /Paste a profile string you exported to get them back\.$/), "chat says to paste a string").toBe(true);
  expect(question(lost), "the question offers it").toBe("Vanguard's saved settings didn't load. Paste a profile string you exported?");
  answer(lost, false);
  expect(chatHas(lost, /The General and Profiles pages in \/vg can still restore them/), "Not now says where the restore still is").toBe(true);
  lost.eval('ns.Options.Show("profiles")');
  expect(lost.eval('return __click("Restore the backup")'), "no Restore without a backup").toBe(false);
  expect(lost.eval('return __click("Paste a profile string")') && lost.eval("return Vanguard_TextDialog:IsShown()"), "Paste opens the import box").toBe(true);
  lost.fire("PLAYER_LOGOUT");
  expect(lost.eval("return { VanguardCharDB.guard.stamp, VanguardDB.guard == nil }"), "logout leaves the stamps as they were").toEqual([5, true]);
  const fresh = relog(loggedIn(CLICK_LUA), { account: "nil", char: "{ guard = { stamp = 5 } }" });
  fresh.eval('ns.Options.Show("profiles")');
  expect(fresh.eval('return __click("Start fresh")') && setupShown(fresh), "Start fresh runs setup").toBe(true);
  fresh.fire("PLAYER_LOGOUT");
  expect(fresh.eval("return VanguardCharDB.guard.stamp ~= 5 and VanguardDB.guard.stamp == VanguardCharDB.guard.stamp"), "once answered, logout stamps both files again").toBe(true);
});
// Takes Safe try's Import all on a pasted string, running frames until its panel opens (a string is read over frames).
const importAll = (addon) => {
  for (let frames = 0; frames < 50 && !addon.eval("return Vanguard_SafeTryDialog ~= nil and Vanguard_SafeTryDialog:IsShown()"); frames++) addon.update(0.02);
  addon.eval("Vanguard_SafeTryDialog.import:GetScript('OnClick')(Vanguard_SafeTryDialog.import)");
};
it("settings-loss guard: a pasted whole profile answers the loss at logout", () => {
  const text = loggedIn().eval('ns.Profile().positions = { uf_player = { point = "TOP", x = 3, y = 4 } } return ns.ExportProfile()');
  const lost = relog(loggedIn(CLICK_LUA), { account: "nil", char: "{ guard = { stamp = 5 } }" });
  answer(lost, true);
  lost.eval(`Vanguard_TextEdit:SetText(${JSON.stringify(text)}) Vanguard_TextDialog.primary:GetScript("OnClick")(Vanguard_TextDialog.primary)`);
  importAll(lost);
  expect(lost.eval("return VanguardCharDB.pendingProfile"), "the string became a profile this character uses after the reload").toBe("Imported");
  lost.fire("PLAYER_LOGOUT");
  expect(lost.eval("return VanguardCharDB.guard.stamp ~= 5 and VanguardDB.guard.chars['Tester-ForeverTest'].profile"), "so logout stamps both files, noting the imported profile").toBe("Imported");
});
it("settings-loss guard: a pasted whole profile that matches the profile in use answers the loss too", () => {
  const lost = relog(loggedIn(CLICK_LUA), { char: "{ guard = { stamp = 9999999999 } }" });
  expect(lost.eval("return ns.SettingsGuard.Lost()"), "the account file is older than this character's stamp").toBe("account");
  const text = lost.eval("return ns.ExportProfile()");
  answer(lost, true);
  lost.eval(`Vanguard_TextEdit:SetText(${JSON.stringify(text)}) Vanguard_TextDialog.primary:GetScript("OnClick")(Vanguard_TextDialog.primary)`);
  importAll(lost);
  expect(chatHas(lost, /matches profile Default, which this character already uses/), "the string is the profile in use: nothing is staged").toBe(true);
  expect([lost.eval("return ns.SettingsGuard.Lost()"), lost.eval("return ns.PendingProfileName()")], "the loss is answered all the same").toEqual([null, null]);
  lost.fire("PLAYER_LOGOUT");
  expect(lost.eval("return VanguardCharDB.guard.stamp ~= 9999999999 and VanguardDB.guard.chars['Tester-ForeverTest'].profile"), "so logout stamps both files").toBe("Default");
});
it("settings-loss guard: a backup that can't be read says so; a damaged guard and a name that isn't a profile name", () => {
  const broken = relog(loggedIn(CLICK_LUA), { account: '{ guard = "TEST-ONLY" }', char: '{ guard = { stamp = 5, profile = "TEST-ONLY/bad", backup = "TEST-ONLY" } }' });
  expect(question(broken), "a damaged account guard counts as blank; a bad name restores as Restored").toBe("Vanguard's saved settings didn't load. Restore profile Restored from this character's backup?");
  answer(broken, true);
  expect(chatHas(broken, /The backup can't be restored: not a Vanguard profile string\.$/), "a backup that can't be read says why").toBe(true);
  broken.eval('VanguardDB.guard = { chars = "TEST-ONLY" } ns.SettingsGuard.lost = nil ns.SettingsGuard.Save()');
  expect(broken.eval("return type(VanguardDB.guard.chars['Tester-ForeverTest'])"), "logout repairs a damaged list of characters").toBe("table");
});
it("settings-loss guard: a restore reads the backup like an import: no string keys in the profile, and a newer format is refused", () => {
  const addon = loggedIn(CLICK_LUA);
  const restored = addon.eval(`local str = ns.ExportProfile()
    VanguardCharDB.guard = { stamp = 1, profile = "Saved", backup = str }
    ns.SettingsGuard.Restore()
    local p = VanguardDB.profiles.Saved
    ns.Theme.Settings().reduceMotion = not ns.Theme.Settings().reduceMotion
    return { format = p.format, version = p.addonVersion, display = p.display, match = ns.MatchingProfile(ns.StripPayload(select(2, ns.Serialize.Decode(str)))) }`);
  expect(restored, "the string's own keys stay out, so the same string matches the restored profile").toEqual({ match: "Saved" });
  addon.clearChat();
  addon.eval(`VanguardDB.profiles.Saved = nil
    VanguardCharDB.guard.backup = ns.Serialize.Encode("profile", { format = ns.PROFILE_FORMAT + 1, theme = {} })
    ns.SettingsGuard.Restore()`);
  expect(chatHas(addon, /The backup can't be restored: it was made by a newer version of Vanguard: update Vanguard, then import it again\.$/), "a backup from a newer Vanguard says why").toBe(true);
  expect(addon.eval("return VanguardDB.profiles.Saved == nil"), "and restores nothing").toBe(true);
  addon.eval('VanguardCharDB.guard.backup = ns.ExportProfile("theme") ns.SettingsGuard.Restore()');
  expect(chatHas(addon, /The backup can't be restored: it isn't a whole profile\.$/), "nor does a partial string").toBe(true);
});
it("settings-loss guard: the backup keeps this computer's own state (combined bags, graphics undo), which a restore brings back", () => {
  const first = loggedIn(CLICK_LUA);
  first.eval('local p = ns.Profile() p.Bags = { combined = true, applied = true, prior = "0" } p.Graphics = { undo = { graphicsQuality = "6" } }');
  const lost = relog(first, { account: "nil" });
  answer(lost, true);
  expect(lost.eval("local p = VanguardDB.profiles.Default return { p.Bags.applied, p.Bags.prior, p.Graphics.undo.graphicsQuality }"), "the restored profile has them").toEqual([true, "0", "6"]);
  lost.eval("ns.OwnValues = nil ns.SettingsGuard.lost = nil ns.SettingsGuard.Save()");
  expect(lost.eval("local _, data = ns.Serialize.Decode(VanguardCharDB.guard.backup) return data.Bags.prior"), "without Situations the backup is the profile as it is").toBe("0");
});
it("settings-loss guard: this character's file came back blank, so it uses its profile again and setup stays shut", () => {
  const first = loggedIn(CLICK_LUA, { savedVariables: "VanguardDB.profiles.Alt = {}\n" });
  first.slash("profile Alt");
  const alt = relog(first);
  const lost = relog(alt, { char: "nil" });
  expect(lost.eval("return VanguardCharDB.pendingProfile"), "the profile the account file noted is staged").toBe("Alt");
  expect(chatHas(lost, /it uses profile Alt again, after a reload\.$/), "chat says so").toBe(true);
  expect(lost.eval("return Vanguard_Reload:IsShown() and Vanguard_Reload.title:GetText()"), "and the reload is offered").toBe("This character used profile Alt. Reload the UI now to apply it?");
  expect([setupShown(lost), lost.eval("return VanguardCharDB.setupDone")], "setup isn't owed again").toEqual([false, true]);
  const def = relog(loggedIn(CLICK_LUA), { char: "nil" });
  expect([chatHas(def, /it uses profile Default again\.$/), def.eval("return Vanguard_Reload == nil")], "on the profile it loaded with, no reload is needed").toEqual([true, true]);
  const gone = relog(alt, { char: "nil", account: luaValue({ ...alt.savedVariables().account, profiles: { Default: {} } }) });
  expect([gone.eval("return VanguardCharDB.pendingProfile"), chatHas(gone, /uses profile/), setupShown(gone)], "a profile deleted since is left alone").toEqual([null, false, false]);
});
it("settings-loss guard: a first run, and files saved before the guard, fire nothing", () => {
  const first = loggedIn(CLICK_LUA, { firstRun: true });
  expect([question(first), setupShown(first)], "a first run gets setup, not a restore").toEqual([null, true]);
  const old = loggedIn(CLICK_LUA, { savedVariables: "VanguardDB = { version = 2, setupDone = true, profiles = { Default = {} } }\nVanguardCharDB = { profile = 'Default' }\n" });
  expect([question(old), chatHas(old, /didn't load/)], "files without stamps are trusted").toEqual([null, false]);
  const newChar = loggedIn(CLICK_LUA, { firstRun: true, savedVariables: "VanguardDB = { version = 2, setupDone = true, profiles = { Default = {} }, guard = { stamp = 5, chars = {} } }\n" });
  expect([chatHas(newChar, /didn't load/), setupShown(newChar)], "a new character the account file doesn't know gets setup").toEqual([false, true]);
});

// Saved data size (Core/SettingsGuard.lua) ------------------------------------------------------------

// The Lua that gives the account file three price homes (the one in use, an old one and an older one),
// each with `n` priced items, under a budget of `budget` bytes.
const crowdedLua = (budget, n) => `
  local G, ah = ns.SettingsGuard, VanguardDB.ah
  G.BUDGET = ${budget}
  ah.houses = {}
  local function home(key, t)
    local prices = {}
    for i = 1, ${n} do prices[i] = { min = i * 100, t = t, days = { [1] = i } } end
    ah.houses[key] = { prices = prices, count = ${n} }
  end
  home(ns.Home.Key(), 3000) home("Old-Alliance", 2000) home("Older-Alliance", 1000)`;
// A logged-in addon with those three homes.
function crowded(budget, n = 30) {
  const addon = loggedIn(CLICK_LUA);
  addon.eval(crowdedLua(budget, n));
  return addon;
}
// Which price homes are left, sorted.
const homes = (addon) => addon.eval("local k = {} for key in pairs(VanguardDB.ah.houses) do k[#k + 1] = key end table.sort(k) return k");

it("saved data size: the estimate counts text, ends on a loop and ignores what isn't a table", () => {
  const addon = loggedIn(CLICK_LUA);
  expect(addon.eval('return { ns.SettingsGuard.Bytes("abc"), ns.SettingsGuard.Bytes(12345), ns.SettingsGuard.Bytes(true) }'), "a string counts its quotes, a number its digits").toEqual([5, 5, 4]);
  expect(addon.eval("local t = {} t.me = t return ns.SettingsGuard.Bytes(t) > 0"), "a table that holds itself is walked once").toBe(true);
  expect(addon.eval("local G = ns.SettingsGuard return G.Bytes({ a = { 'x' } }) < G.Bytes({ a = { 'x' }, b = { 'yyyyyyyy' } })"), "more data is more bytes").toBe(true);
  expect(addon.eval("return #ns.SettingsGuard.Sizes('TEST-ONLY')"), "a damaged file has no keys").toBe(0);
  expect(addon.eval("local s = ns.SettingsGuard.Sizes({ small = {}, big = { 'xxxxxxxxxxxxxxxx' } }) return { s[1].name, s[2].name }"), "keys come largest first").toEqual(["big", "small"]);
});
it("saved data size: over its budget, the oldest price homes go first and the one in use stays", () => {
  const addon = crowded(1);
  const one = addon.eval("return ns.SettingsGuard.Bytes(VanguardDB.ah.houses['Old-Alliance'], 1)");
  addon.eval(`ns.SettingsGuard.BUDGET = ns.SettingsGuard.Bytes(VanguardDB) - ${one} / 2`);
  addon.eval("ns.SettingsGuard.Audit()");
  expect(homes(addon), "the oldest home is dropped, and that was enough").toEqual([addon.eval("return ns.Home.Key()"), "Old-Alliance"].sort());
  expect(chatHas(addon, /saved data was too large: it dropped the auction prices of 1 realm and side\(s\), oldest first/), "chat says so").toBe(true);
  expect(chatHas(addon, /still large/), "it fits now").toBe(false);
  const full = crowded(1);
  full.eval("ns.SettingsGuard.Audit()");
  expect([homes(full).length, chatHas(full, /It is still large; \/vg mem lists what holds the most/)], "a budget nothing can meet keeps the home in use and says it is still large").toEqual([1, true]);
});
it("saved data size: within the budget nothing is dropped or said, and a file with only the home in use says so", () => {
  const ok = crowded(10 * 1024 * 1024);
  ok.eval("ns.SettingsGuard.Audit()");
  expect([homes(ok).length, chatHas(ok, /too large|size budget/)], "nothing happens").toEqual([3, false]);
  const lone = loggedIn(CLICK_LUA);
  lone.eval("VanguardDB.ah = nil VanguardDB.profiles.Default.junk = string.rep('x', 400) ns.SettingsGuard.BUDGET = 100 ns.SettingsGuard.Audit()");
  expect(chatHas(lone, /over its size budget; \/vg mem lists what holds the most/), "with no price home to drop it points at /vg mem").toBe(true);
});
it("saved data size: the check runs a while after login, out of combat, and a client without timers skips it", () => {
  const addon = crowded(1);
  addon.advance(14);
  expect(homes(addon).length, "not yet").toBe(3);
  setCombat(addon, true);
  addon.advance(2);
  expect(homes(addon).length, "not in combat").toBe(3);
  setCombat(addon, false);
  expect(homes(addon).length, "right after the fight").toBe(1);
  const bare = loggedIn("C_Timer = nil");
  expect(bare.eval("return ns.SettingsGuard.Bytes(VanguardDB) > 0"), "a client without timers still logs in").toBe(true);
});
it("saved data size: SAVED_VARIABLES_TOO_LARGE for Vanguard says the file will not save and what to do, and drops nothing; another addon's is ignored", () => {
  const addon = crowded(1);
  addon.fire("SAVED_VARIABLES_TOO_LARGE", "SomeOtherAddon");
  expect([homes(addon).length, chatHas(addon, /won't save it this session/)], "another addon's file is not ours").toEqual([3, false]);
  addon.fire("SAVED_VARIABLES_TOO_LARGE", "Vanguard");
  expect(homes(addon).length, "the data in memory is not the file's, so nothing is dropped").toBe(3);
  expect(chatHas(addon, /The game couldn't load Vanguard's saved file and won't save it this session, so changes made now are lost at logout\. To start fresh, log out and move Vanguard\.lua out of your account's SavedVariables folder/), "chat says what happened and what to do").toBe(true);
  expect(chatHas(addon, /dropped the auction prices|no price data left/), "and does not claim a trim").toBe(false);
});
it("saved data size: /vg mem reports the saved files, and waits out of combat", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.slash("mem");
  expect(chatHas(addon, /Saved data \(estimate\): account file [\d.]+ [KM]B of a 16\.0 MB budget; largest: \w+ /), "the account file's estimate and its largest keys").toBe(true);
  expect(chatHas(addon, /This character's file: [\d.]+ [KM]B \(/), "and this character's file").toBe(true);
  const fight = loggedIn(CLICK_LUA);
  setCombat(fight, true);
  fight.eval("ns.SettingsGuard.SizeReport()");
  expect(chatHas(fight, /Saved data sizes can't be read in a fight/), "in combat it waits").toBe(true);
});
it("settings-loss guard: after a lost account file every character is asked, not only the first to log in", () => {
  const acct0 = `{ version = 2, setupDone = true, profiles = { Alpha = { theme = { accent = { 0.9, 0.1, 0.1 } } }, Beta = { theme = { accent = { 0.1, 0.9, 0.1 } } } } }`;
  // The harness Lua that makes the player `name`.
  const as = (name) => CLICK_LUA + `__wfgWorld.units.player.name = "${name}"\n`;
  const tester = createAddon({ savedVariables: `VanguardDB = ${acct0}\nVanguardCharDB = { profile = "Alpha", setupDone = true }\n` });
  tester.eval(as("Tester"));
  tester.login();
  const bravo = relog(tester, { char: `{ profile = "Beta", setupDone = true }`, extra: as("Bravo") });
  const testerBack = relog(bravo, { account: "nil", char: luaValue(tester.savedVariables().char), extra: as("Tester") });
  testerBack.eval("ns.SettingsGuard.Restore()");
  const bravoBack = relog(testerBack, { char: luaValue(bravo.savedVariables().char), extra: as("Bravo") });
  expect(question(bravoBack), "Bravo is offered its own backup").toBe("Vanguard's saved settings didn't load. Restore profile Beta from this character's backup?");
  bravoBack.eval("ns.SettingsGuard.Restore()");
  expect(bravoBack.eval("return VanguardDB.profiles.Beta and VanguardDB.profiles.Beta.theme.accent[2]"), "Restore brings back Beta").toBe(0.9);
});
it("settings-loss guard: a backup whose profile is still missing is kept at logout in the session that found a loss, even after a fresh start", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('VanguardCharDB.guard = { stamp = 1, profile = "Beta", backup = "VG1:profile:kept" } ns.SettingsGuard.lostSeen = "account"');
  addon.eval("ns.SettingsGuard.Save()");
  expect(addon.eval("return { VanguardCharDB.guard.profile, VanguardCharDB.guard.backup }"), "Beta's backup stays").toEqual(["Beta", "VG1:profile:kept"]);
  addon.eval('VanguardDB.profiles.Beta = {} ns.SettingsGuard.Save()');
  expect(addon.eval("return VanguardCharDB.guard.profile"), "once Beta exists, the profile in use is backed up").toBe("Default");
});
// The profile name the character's backup names, after `addon` logs out.
const backupName = (addon) => (addon.fire("PLAYER_LOGOUT"), addon.eval("return VanguardCharDB.guard.profile"));
it("settings-loss guard: deleting the profile a backup names does not freeze the backup on it", () => {
  const profiles = 'VanguardDB.profiles = { Default = {}, Old = {}, Q = {} }\nVanguardCharDB.profile = "Old"\n';
  let addon = relog(loggedIn(CLICK_LUA, { savedVariables: profiles }));
  addon.eval("ns.UseProfile('Q')");
  addon = relog(addon);
  expect(addon.eval("return ns.DeleteProfile('Old')"), "Old is deleted").toBe(true);
  expect(backupName(relog(addon)), "the next logouts back up Q, not Old").toBe("Q");
});
it("settings-loss guard: a loss does not freeze the backup through later sessions that lose nothing", () => {
  let addon = relog(loggedIn(CLICK_LUA, { savedVariables: 'VanguardDB.profiles = { Default = {}, Main = {} }\nVanguardCharDB.profile = "Main"\n' }));
  addon = relog(addon, { account: "nil" });
  addon.eval("ns.NewProfile('Fresh') ns.UseProfile('Fresh')");
  expect(backupName(addon), "picking a profile without answering keeps the only copy").toBe("Main");
  addon = relog(addon);
  expect(addon.eval("return ns.SettingsGuard.Lost()"), "the next session loses nothing").toBe(null);
  expect(backupName(addon), "and backs up the profile in use again").toBe("Fresh");
});
it("settings-loss guard: a 0.7.4 profile name with a trailing space does not freeze the backup", () => {
  const addon = loggedIn(CLICK_LUA, { savedVariables: 'VanguardDB.profiles = { Default = {}, ["Raid "] = {} }\nVanguardCharDB.profile = "Raid "\n' });
  addon.fire("PLAYER_LOGOUT");
  const before = addon.eval("return VanguardCharDB.guard.backup");
  const next = relog(addon);
  next.eval("ns.Profile().marker = 'second session'");
  expect(backupName(next), "the name is kept as it is").toBe("Raid ");
  expect(next.eval("return VanguardCharDB.guard.backup") !== before, "and the backup is of the latest settings").toBe(true);
});

// The harness Lua that makes the player `name`, with the clock at `t` (each session logs out later than the last).
const playerAt = (name, t) => CLICK_LUA + `__wfgWorld.units.player.name = "${name}"\ntime = function() return ${t} end\n`;

// Two characters sharing profile Main play one after the other, each leaving its accent on it; returns
// each one's character file as Lua, and the account file the second left.
function playShared(p1, p2) {
  const acct0 = `{ version = 2, setupDone = true, profiles = { Main = { theme = { accent = { 0.5, 0.5, 0.5 } } } } }`;
  const first = createAddon({ savedVariables: `VanguardDB = ${acct0}\nVanguardCharDB = { profile = "Main", setupDone = true }\n` });
  first.eval(playerAt(p1.name, 100));
  first.login();
  first.eval(`ns.Profile().theme.accent = { ${p1.accent}, 0.5, 0.5 }`);
  const second = relog(first, { char: `{ profile = "Main", setupDone = true }`, extra: playerAt(p2.name, 200) });
  second.eval(`ns.Profile().theme.accent = { ${p2.accent}, 0.5, 0.5 }`);
  second.fire("PLAYER_LOGOUT");
  return { [p1.name]: luaValue(first.savedVariables().char), [p2.name]: luaValue(second.savedVariables().char), last: second };
}

// After playShared, the account file comes back blank, `restorer` restores Main from its backup, and `other`
// logs in (`otherPlaysLast` when its backup is the newer). Returns that last session.
function sharedRestore(restorer, other, otherPlaysLast) {
  const files = otherPlaysLast ? playShared(restorer, other) : playShared(other, restorer);
  const restoring = relog(files.last, { account: "nil", char: files[restorer.name], extra: playerAt(restorer.name, 300) });
  restoring.eval("ns.SettingsGuard.Restore()");
  return relog(restoring, { char: files[other.name], extra: playerAt(other.name, 400) + (other.lua ?? "") });
}

it("settings-loss guard: a character whose backup is older than the restore a sharer made is offered that profile, and it stays", () => {
  const bravo = sharedRestore({ name: "Tester", accent: 0.9 }, { name: "Bravo", accent: 0.1 }, false);
  expect(question(bravo), "Bravo is offered the restored profile, not its older copy").toBe("Vanguard's saved settings didn't load. Profile Main was already restored from a newer backup. Use it?");
  bravo.eval('ns.Options.Show("general")');
  expect(bravo.texts("Use the restored profile").length, "the notice card's button says the same").toBe(1);
  answer(bravo, true);
  expect(bravo.eval("return VanguardDB.profiles.Main.theme.accent[1]"), "Main keeps Tester's newer copy").toBe(0.9);
  expect([chatHas(bravo, /Using profile Main, which another character already restored from a newer backup\.$/), bravo.eval("return ns.SettingsGuard.Lost()")], "chat says so and the loss is answered").toEqual([true, null]);
});

it("settings-loss guard: using the restored profile from another profile stages it and offers the reload", () => {
  const bravo = sharedRestore({ name: "Tester", accent: 0.9 }, { name: "Bravo", accent: 0.1, lua: 'VanguardCharDB.profile = "Default"' }, false);
  bravo.eval("ns.SettingsGuard.UseRestored()");
  expect([bravo.eval("return ns.PendingProfileName()"), bravo.eval("return Vanguard_Reload:IsShown()")], "Main is staged and the reload offered").toEqual(["Main", true]);
});

it("settings-loss guard: a backup newer than the restore a sharer made still restores over it", () => {
  const tester = sharedRestore({ name: "Bravo", accent: 0.1 }, { name: "Tester", accent: 0.9 }, true);
  expect(question(tester), "the plain question").toBe("Vanguard's saved settings didn't load. Restore profile Main from this character's backup?");
  answer(tester, true);
  expect(tester.eval("return VanguardDB.profiles.Main.theme.accent[1]"), "the newer copy wins").toBe(0.9);
});

it("settings-loss guard: a backup kept through a rough session keeps its own age, so a newer restore a sharer made after a loss is offered, not overwritten", () => {
  expectErrors("TEST-ONLY a: x", "TEST-ONLY b: x");
  const files = playShared({ name: "Bravo", accent: 0.1 }, { name: "Tester", accent: 0.9 });
  const rough = relog(files.last, { char: files.Bravo, extra: playerAt("Bravo", 250) });
  rough.eval('VanguardCharDB.guard.backupStamp = nil ns.Report("TEST-ONLY a", "x") ns.Report("TEST-ONLY b", "x")');
  rough.fire("PLAYER_LOGOUT");
  const roughChar = rough.savedVariables().char;
  const kept = roughChar.guard;
  expect([kept.stamp, kept.backupStamp], "the character's stamp moves on; the kept backup's age (from a file saved before it had one) stays").toEqual([250, 100]);
  const restoring = relog(rough, { account: "nil", char: files.Tester, extra: playerAt("Tester", 300) });
  restoring.eval("ns.SettingsGuard.Restore()");
  const bravo = relog(restoring, { char: luaValue(roughChar), extra: playerAt("Bravo", 400) });
  expect(question(bravo), "Bravo is offered Tester's newer restore").toBe("Vanguard's saved settings didn't load. Profile Main was already restored from a newer backup. Use it?");
  answer(bravo, true);
  expect(bravo.eval("return VanguardDB.profiles.Main.theme.accent[1]"), "Main keeps Tester's copy").toBe(0.9);
});

it("settings-loss guard: a damaged record of restored profiles is repaired and asks the plain question", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('VanguardDB.guard = { chars = {}, restored = "oops" } VanguardCharDB.guard = { stamp = 5, profile = "Default", backup = "VG1:profile:x" } ns.SettingsGuard.lost = "account"');
  addon.eval("ns.SettingsGuard.Offer()");
  expect(question(addon), "no record to read: the plain question").toBe("Vanguard's saved settings didn't load. Restore profile Default from this character's backup?");
  addon.eval("ns.SettingsGuard.lost = nil ns.SettingsGuard.Save()");
  expect(addon.eval("return type(VanguardDB.guard.restored)"), "the record is a table again").toBe("table");
});
it("settings-loss guard: Restore, Later on the reload, logout keeps a backup of the restored profile, not the Default on screen", () => {
  const first = loggedIn(CLICK_LUA);
  first.eval('ns.NewProfile("Main") ns.UseProfile("Main")');
  const onMain = relog(first);
  onMain.eval('ns.SetMoverPoint("infostrip", "TOPLEFT", "TOPLEFT", 40, -60)');
  const lost = relog(onMain, { account: "nil" });
  lost.eval("ns.SettingsGuard.Restore()");
  expect(lost.eval("return { ns.PendingProfileName(), ns.ProfileName() }"), "Main is staged, Default still on screen").toEqual(["Main", "Default"]);
  lost.fire("PLAYER_LOGOUT");
  expect(lost.eval("return VanguardCharDB.guard.profile"), "the backup names the profile the account note names").toBe("Main");
  const again = relog(lost, { account: "nil" });
  again.eval("ns.SettingsGuard.Restore()");
  expect(again.eval("return VanguardDB.profiles.Main.positions.infostrip.x"), "and it restores Main's values").toBe(40);
});

it("settings guard: a logout while recording a situation backs up the profile with that situation's override", () => {
  const addon = loggedIn(`__inside, __kind, __resting = false, "none", false IsInInstance = function() return __inside, __kind end IsResting = function() return __resting end ${CLICK_LUA}`);
  addon.advance(0.5);
  addon.slash("situation record raid");
  addon.eval("ns.SetMoverScale('infostrip', 1.25)");
  addon.fire("PLAYER_LOGOUT");
  const scale = addon.eval(`
    local _, payload = ns.ReadPayload(ns.Serialize.Decode(VanguardCharDB.guard.backup))
    local s = ns.StripPayload(payload).Situations
    return s and s.overrides and s.overrides.raid and s.overrides.raid.positions.infostrip.scale
  `);
  expect(scale, "the backup holds the override the logout saved").toBe(1.25);
  expect(addon.eval("return #ns.errors"), "no errors").toBe(0);
});

// A1-7 (M2): a logout where the client gives no name must not move this character's stamp past the account's note.
it("A1-7 settings-loss guard: a logout where the client won't name the character reports no loss at the next login", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval("UnitName = function() return nil end");
  const next = relog(addon);
  expect([question(next), next.eval("return ns.SettingsGuard.Lost()")], "the name was known at login, so the note and the stamp moved together: no question, no notice").toEqual([null, null]);
  const sv = next.savedVariables();
  expect(sv.account.guard.chars["Tester-ForeverTest"].stamp, "the account's note carries this character's stamp").toBe(sv.char.guard.stamp);
});

it("A1-7 settings-loss guard: a character never named in a session keeps its old stamp at logout, and its backup is still renewed", () => {
  const first = loggedIn(CLICK_LUA);
  first.fire("PLAYER_LOGOUT");
  const sv = first.savedVariables();
  const nameless = createAddon({ savedVariables: `VanguardDB = ${luaValue(sv.account)}\nVanguardCharDB = ${luaValue(sv.char)}\n` });
  nameless.eval("UnitName = function() return nil end");
  nameless.login();
  nameless.eval("time = function() return 120 end VanguardCharDB.guard.backup = nil");
  nameless.fire("PLAYER_LOGOUT");
  const after = nameless.savedVariables();
  expect([after.char.guard.stamp, typeof after.char.guard.backup], "no name all session: the stamp stays where the note is, the backup is written").toEqual([sv.char.guard.stamp, "string"]);
  const named = createAddon({ savedVariables: `VanguardDB = ${luaValue(after.account)}\nVanguardCharDB = ${luaValue(after.char)}\n` });
  named.eval(CLICK_LUA);
  named.login();
  expect(question(named), "named again at the next login: no loss reported").toBe(null);
});

// H44-12-50: only the player's own pick ends an unanswered loss at logout (a spec change stages a profile too).
// TEST-ONLY: the talent group (Forever) and specialization (Retail) both read __spec.
const SPEC = "__spec = 1 C_SpecializationInfo = C_SpecializationInfo or {} C_SpecializationInfo.GetActiveSpecGroup = function() return __spec end GetSpecialization = function() return __spec end\n";
// Turns every reload-only module off in both profiles so that a pick applies at once.
const LIVE_OFF = `for _, name in ipairs(ns.ModuleNames()) do
  if not ns.GetModule(name).live then for _, p in pairs(VanguardDB.profiles) do p.modules = p.modules or {} p.modules[name] = false end end
end`;
// The saved files of a character whose account file comes back older than its own: [account Lua, char Lua, stamp].
function olderAccount(extra, saved) {
  const first = createAddon({ savedVariables: saved });
  first.eval(CLICK_LUA + extra);
  first.login();
  first.eval("ns.Profile().theme = { accent = { 0.9, 0.1, 0.1, 1 } }");
  first.fire("PLAYER_LOGOUT");
  const sv = first.savedVariables();
  const stamp = sv.char.guard.stamp;
  const note = { "Tester-ForeverTest": { profile: "Main", stamp: stamp - 100 } };
  const old = { ...sv.account, guard: { stamp: stamp - 100, chars: note }, profiles: { ...sv.account.profiles, Main: { theme: { accent: [0.5, 0.5, 0.5, 1] } } } };
  return [luaValue(old), luaValue(sv.char), stamp];
}
// That character logging in, the loss found and the question answered Not now.
function unanswered(extra, saved) {
  const [account, char, stamp] = olderAccount(extra, saved);
  const lost = createAddon({ savedVariables: `VanguardDB = ${account}\nVanguardCharDB = ${char}\n` });
  lost.eval(CLICK_LUA + extra);
  lost.login();
  expect(lost.eval("return ns.SettingsGuard.Lost()"), "the loss is found").toBe("account");
  answer(lost, false);
  return { lost, backup: lost.eval("return VanguardCharDB.guard.backup"), stamp };
}
const TWO = 'VanguardDB = { version = 2, setupDone = true, profiles = { Main = { modules = {} }, Raid = { modules = {} } } }\nVanguardCharDB = { profile = "Main", setupDone = true }\n';

it("H44-12-50: a spec change staging a profile leaves the unanswered loss, the stamps and the backup alone", () => {
  const saved = 'VanguardDB = { version = 2, setupDone = true, profiles = { Main = { theme = { accent = { 0.5, 0.5, 0.5, 1 } } }, Heal = { modules = { Minimap = false } } } }\nVanguardCharDB = { profile = "Main", setupDone = true }\n';
  const { lost, backup } = unanswered(SPEC, saved);
  lost.eval("VanguardCharDB.specProfiles = { [2] = 'Heal' } __spec = 2");
  lost.fire("ACTIVE_TALENT_GROUP_CHANGED", 2, 1);
  expect(lost.eval("return ns.PendingProfileName()"), "the spec change stages Heal; nothing was picked").toBe("Heal");
  lost.fire("PLAYER_LOGOUT");
  const after = lost.savedVariables();
  const next = createAddon({ savedVariables: `VanguardDB = ${luaValue(after.account)}\nVanguardCharDB = ${luaValue(after.char)}\n` });
  next.eval(CLICK_LUA + SPEC);
  next.login();
  expect([after.char.guard.backup === backup, next.eval("return ns.SettingsGuard.Lost()")], "the backup is kept and the loss is still on offer").toEqual([true, "account"]);
});

it("H44-12-50: a hand pick that stays staged renews both stamps at logout", () => {
  const { lost, stamp } = unanswered("", TWO);
  lost.eval("ns.UseProfile('Raid') time = function() return 9000 end");
  lost.fire("PLAYER_LOGOUT");
  const after = lost.savedVariables();
  expect([after.char.guard.stamp, after.account.guard.chars["Tester-ForeverTest"].profile], "the pick answered the loss").toEqual([9000, "Raid"]);
  expect(stamp).toBeLessThan(9000);
});

// The saved stamp and whether the backup survived a logout after `steps` ran on the unanswered character; the next login's loss.
function afterPicks(extra, saved, run) {
  const { lost, backup, stamp } = unanswered(extra, saved);
  run(lost);
  lost.eval("time = function() return 9000 end");
  lost.fire("PLAYER_LOGOUT");
  const after = lost.savedVariables();
  const next = createAddon({ savedVariables: `VanguardDB = ${luaValue(after.account)}\nVanguardCharDB = ${luaValue(after.char)}\n` });
  next.eval(CLICK_LUA + extra);
  next.login();
  return { stamp, charStamp: after.char.guard.stamp, kept: after.char.guard.backup === backup, lostNext: next.eval("return ns.SettingsGuard.Lost() or 'none'") };
}

it("H45-7-51: picking the profile already in use leaves the stamps, the backup and the offer alone", () => {
  const out = afterPicks("", TWO, (lost) => lost.slash("profile Main"));
  expect([out.charStamp === out.stamp, out.kept, out.lostNext], "nothing was picked").toEqual([true, true, "account"]);
});

it("H45-7-51: a staged pick taken back leaves the stamps, the backup and the offer alone", () => {
  const out = afterPicks("", TWO, (lost) => { lost.slash("profile Raid"); lost.slash("profile Main"); });
  expect([out.charStamp === out.stamp, out.kept, out.lostNext]).toEqual([true, true, "account"]);
});

it("H45-7-51: a live pick away and straight back leaves the stamps, the backup and the offer alone", () => {
  const out = afterPicks(LIVE_OFF, TWO, (lost) => { lost.eval("ns.PickProfile('Raid') ns.PickProfile('Main')"); });
  expect([out.charStamp === out.stamp, out.kept, out.lostNext]).toEqual([true, true, "account"]);
});

it("H45-7-51: the same pick, then a spec change that stages another profile, still keeps the backup", () => {
  const saved = 'VanguardDB = { version = 2, setupDone = true, profiles = { Main = { theme = { accent = { 0.5, 0.5, 0.5, 1 } } }, Heal = { modules = { Minimap = false } } } }\nVanguardCharDB = { profile = "Main", setupDone = true }\n';
  const out = afterPicks(SPEC, saved, (lost) => {
    lost.slash("profile Main");
    lost.eval("VanguardCharDB.specProfiles = { [2] = 'Heal' } __spec = 2");
    lost.fire("ACTIVE_TALENT_GROUP_CHANGED", 2, 1);
  });
  expect([out.kept, out.lostNext]).toEqual([true, "account"]);
});

it("H44-12-R2: a pick that applies at once also answers the loss at logout", () => {
  const { lost } = unanswered(LIVE_OFF, TWO);
  expect(lost.eval("return ns.PickProfile('Raid')"), "applied at once").toBe(true);
  lost.eval("time = function() return 9000 end");
  lost.fire("PLAYER_LOGOUT");
  const after = lost.savedVariables();
  expect([after.char.guard.stamp, after.account.guard.chars["Tester-ForeverTest"].profile], "the live pick answered the loss").toEqual([9000, "Raid"]);
});

// What is staged, and whether the reload is offered.
const stagedOffer = (addon) => addon.eval("return { ns.PendingProfileName() or false, Vanguard_Reload:IsShown() }");
it("H46-40-R2 using the restored profile, then taking the switch back, takes its reload offer back", () => {
  const bravo = sharedRestore({ name: "Tester", accent: 0.9 }, { name: "Bravo", accent: 0.1, lua: 'VanguardCharDB.profile = "Default"' }, false);
  bravo.eval("ns.SettingsGuard.UseRestored()");
  expect(stagedOffer(bravo), "Main staged and offered").toEqual(["Main", true]);
  bravo.slash("profile Default");
  expect(stagedOffer(bravo), "nothing staged, no offer").toEqual([false, false]);
});
it("H46-40-R2 a blank character file's profile, staged again, takes its reload offer back with the switch", () => {
  const first = loggedIn(CLICK_LUA, { savedVariables: "VanguardDB.profiles.Alt = {}\n" });
  first.slash("profile Alt");
  const lost = relog(relog(first), { char: "nil" });
  expect(stagedOffer(lost), "Alt staged and offered").toEqual(["Alt", true]);
  lost.slash("profile Default");
  expect(stagedOffer(lost), "nothing staged, no offer").toEqual([false, false]);
});

// H48-4-1: the guard's backup is taken after the logout work of every module, also of one started again in the session.
const LOGOUT_ENV = `__inside, __kind, __resting = false, "none", false IsInInstance = function() return __inside, __kind end IsResting = function() return __resting end ${CLICK_LUA}`;
// The scale of the recorded raid situation in the backup string the logout left, else nil.
const backedUpScale = (addon) => addon.eval(`
  local _, payload = ns.ReadPayload(ns.Serialize.Decode(VanguardCharDB.guard.backup))
  local s = ns.StripPayload(payload).Situations
  return s and s.overrides and s.overrides.raid and s.overrides.raid.positions.fighthistory.scale
`);
// Lua run before login: every reload-only module off in profiles Default and Alt, so a switch between them applies at once.
const RELOAD_ONLY_OFF = `for _, name in ipairs(ns.ModuleNames()) do
  if not ns.GetModule(name).live then
    for _, profile in ipairs({ "Default", "Alt" }) do VanguardDB.profiles[profile].modules = VanguardDB.profiles[profile].modules or {} VanguardDB.profiles[profile].modules[name] = false end
  end
end`;
// A login, `restart` (Lua that starts Situations again), a recorded situation change and a logout: the scale the backup holds.
const scaleAfterRestart = (restart) => {
  const addon = loggedIn(LOGOUT_ENV + RELOAD_ONLY_OFF, { savedVariables: "VanguardDB.profiles.Alt = {}\n" });
  addon.advance(0.5);
  addon.eval(restart);
  addon.advance(0.5);
  addon.slash("situation record raid");
  addon.eval("ns.SetMoverScale('fighthistory', 1.25)");
  addon.fire("PLAYER_LOGOUT");
  return backedUpScale(addon);
};
it("H48-4-1 a module switched off and on keeps its logout work in the backup", () => {
  expect(scaleAfterRestart('ns.SetModuleEnabled("Situations", false) ns.SetModuleEnabled("Situations", true)')).toBe(1.25);
});
it("H48-4-1 control: nothing restarted", () => {
  expect(scaleAfterRestart('')).toBe(1.25);
});
it("H48-4-1 a module restarted by a setting keeps its logout work in the backup", () => {
  expect(scaleAfterRestart('ns.RestartModule("Situations")')).toBe(1.25);
});
it("H48-4-1 a live profile switch and back keeps the modules' logout work in the backup", () => {
  expect(scaleAfterRestart('assert(ns.SwitchProfileNow("Alt") and ns.SwitchProfileNow("Default"), "the switches applied")')).toBe(1.25);
});

it("H48-6-2 answering the loss with Keep these settings puts the login question away, so Restore can't overwrite what was kept", () => {
  const first = loggedIn(CLICK_LUA);
  first.slash("accent arcane");
  const lost = relog(first, { account: "nil" });
  expect(question(lost), "the login question is up").toBe("Vanguard's saved settings didn't load. Restore profile Default from this character's backup?");
  lost.eval('ns.Options.Show("general")');
  expect(lost.eval('return __click("Keep these settings")'), "Keep these settings answers the loss").toBe(true);
  expect(question(lost), "the question is put away").toBe(null);
});

it("H48-6-5 Restore into the profile in use makes the footer say to reload before changing more", () => {
  const first = loggedIn(CLICK_LUA);
  first.slash("accent arcane");
  const lost = relog(first, { account: "nil" });
  lost.eval('ns.Options.Show("general")');
  expect(lost.eval('return __click("Restore the backup")'), "Restore puts the backup back into Default").toBe(true);
  expect(lost.eval("return { Vanguard_Options.notice:IsShown(), Vanguard_Options.notice:GetText() }"), "the footer warns").toEqual([true, "Profile replaced: reload before you change more"]);
});
