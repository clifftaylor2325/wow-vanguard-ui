// safestart: Safe start (Core/SafeStart.lua, its hook in Core/Modules.lua's login pass and Core/SettingsGuard.lua's
// backup), with TEST-ONLY modules that fail to start, in the TEST-ONLY headless client.

import { expect, it } from "vitest";
import { createAddon } from "../lib/lua-harness.mjs";
import { luaValue } from "../lib/lua-emit.mjs";
import { HEAVY, modulesOffLua } from "../lib/login-scope.mjs";
import { CLICK_LUA, SETUP_DONE, chatHas, expectErrors } from "./helpers.mjs";

// Runs Lua as a file of the addon's (the taint rules count its frames as the addon's, as a module's are).
const asAddon = (addon, lua) => addon.eval(`assert(loadstring(${JSON.stringify(`local ADDON, ns = ...\n${lua}`)}, "@Modules/TEST-ONLY.lua"))("Vanguard", ns)`);

// TEST-ONLY modules whose Enable fails, one for each name given.
const broken = (...names) => names.map((name) => `ns.Module("${name}", { defaults = {}, live = true, Enable = function() error("TEST-ONLY ${name} fails") end })`).join("\n");

// The error a TEST-ONLY module's failed start leaves.
const failedStart = (name) => new RegExp(`^module ${name}: Modules/TEST-ONLY\\.lua:\\d+: TEST-ONLY ${name} fails$`);

// A session: the saved files given (Lua text, else a fresh account with setup done and the heavy modules off), the
// keys held as the game loads, and the TEST-ONLY modules registered before login.
function session({ saved, keys, modules = "", name } = {}) {
  const addon = createAddon({ savedVariables: saved ?? SETUP_DONE + modulesOffLua(HEAVY) });
  addon.eval(CLICK_LUA);
  if (name) addon.eval(`UnitName = function(unit) if unit == "player" then return "${name}", nil end return nil end`);
  if (modules) asAddon(addon, modules);
  if (keys) addon.keys(keys);
  addon.login();
  return addon;
}

// Logs out (Safe start judges, the guard keeps its backup) and starts the next session with what was saved.
function relog(addon, options = {}) {
  addon.fire("PLAYER_LOGOUT");
  const sv = addon.savedVariables();
  return session({ ...options, saved: `VanguardDB = ${luaValue(sv.account)}\nVanguardCharDB = ${luaValue(sv.char)}\n` });
}

// What Safe start saved, whether this session is safe, and how many modules run.
const state = (addon) => addon.eval(`
  local running = 0
  for _, name in ipairs(ns.ModuleNames()) do if ns.GetModule(name).enabled then running = running + 1 end end
  return { store = VanguardCharDB.safeStart, safe = ns.SafeStart.Active(), running = running }`);

// The safe start card's lines while it shows, else null.
const card = (addon) => addon.eval(`
  local c = Vanguard_SafeStart
  if not (c and c:IsShown()) then return nil end
  local out = { c.title:GetText() }
  for _, fs in ipairs(c.lines) do if fs:IsShown() then out[#out + 1] = fs:GetText() end end
  return out`);

// The reload dialog's line while it shows, else null.
const reload = (addon) => addon.eval("return Vanguard_Reload and Vanguard_Reload:IsShown() and Vanguard_Reload.title:GetText() or nil");

// A login that starts with two parts failing: the next login starts safe, from a clean one before it.
function afterBurst() {
  expectErrors(failedStart("TestBrokenA"), failedStart("TestBrokenB"));
  const bad = relog(session(), { modules: broken("TestBrokenA", "TestBrokenB") });
  return relog(bad, { modules: broken("TestBrokenA", "TestBrokenB") });
}

it("safe start: a clean start is judged at the window's end and the next login starts as normal", () => {
  const first = session();
  expect(state(first).store, "nothing judged before the window ends").toEqual({ rough: 0, failed: {}, seen: {}, known: {} });
  first.advance(61);
  expect(first.eval("return ns.SafeStart.judged"), "the window's end judges the start").toEqual({ errors: 0, loud: 0, failed: {} });
  const next = relog(first);
  expect([state(next).safe, state(next).running > 0, card(next)], "the next login builds the modules, no card").toEqual([false, true, null]);
});

it("safe start: a burst at login makes the next login safe: no module, the game's UI, a chat line and the card", () => {
  const safe = afterBurst();
  const s = state(safe);
  expect([s.safe, s.running, s.store.burst, s.store.failed], "safe, nothing built").toEqual([true, 0, true, ["TestBrokenA", "TestBrokenB"]]);
  expect(chatHas(safe, /Vanguard started safe: its parts are off\. Its card offers the ways on/), "chat says so").toBe(true);
  expect(card(safe)).toEqual([
    "Vanguard started safe",
    "The last login started with a burst of errors, so Vanguard's parts are off and the game's own UI shows.",
    "Go back to your last good settings", "This character's backup from its last good session.",
    "Turn off what failed: TestBrokenA, TestBrokenB", "Everything else starts again after a reload.",
    "Start as normal", "It starts safe again only if the next login goes as badly.",
  ]);
  expect(safe.eval('return ns.SettleModules() or ns.GetModule("TestBrokenA").enabled'), "a settle starts nothing either").toBe(false);
  expect(safe.eval("return { ns.Notices.current.frame == ns.SafeStart.card, ns.SafeStart.card:GetNumPoints() > 0 }"), "the lane holds the card it shows, placed").toEqual([true, true]);
});

it("safe start: a safe session stays safe reload after reload until a way on is picked, and judges nothing", () => {
  const safe = afterBurst();
  safe.advance(61);
  const again = relog(safe);
  expect([state(again).safe, state(again).store.burst, again.eval("return ns.SafeStart.judged")]).toEqual([true, true, null]);
  expect(again.eval('SlashCmdList.VANGUARD("safe") return Vanguard_SafeStart:IsShown()'), "/vg safe shows the card in one").toBe(true);
});

it("safe start: Turn off switches the failed parts off and offers the reload; the next login starts as normal", () => {
  const safe = afterBurst();
  expect(safe.eval('return __click("Turn off")')).toBe(true);
  expect(reload(safe)).toBe("Turned off TestBrokenA, TestBrokenB; the rest of Vanguard starts again. Reload the UI now to apply it?");
  expect(card(safe), "the card goes").toBe(null);
  const next = relog(safe, { modules: broken("TestBrokenA", "TestBrokenB") });
  const s = state(next);
  expect([s.safe, s.running > 0, s.store.rough, s.store.burst], "normal, the rest built").toEqual([false, true, 0, undefined]);
  expect(next.eval("return VanguardDB.profiles.Default.modules"), "both switched off").toMatchObject({ TestBrokenA: false, TestBrokenB: false });
});

it("safe start: Go back restores this character's last good backup, kept through the bad session", () => {
  const first = session();
  first.slash("accent fel");
  first.fire("PLAYER_LOGOUT");
  const good = first.savedVariables().char.guard.backup;
  expectErrors(failedStart("TestBrokenA"), failedStart("TestBrokenB"));
  const bad = relog(first, { modules: broken("TestBrokenA", "TestBrokenB") });
  bad.slash("accent arcane");
  bad.fire("PLAYER_LOGOUT");
  expect(bad.savedVariables().char.guard.backup, "the bad session's logout keeps the good backup").toBe(good);
  const safe = relog(bad);
  expect(safe.eval('return __click("Go back")')).toBe(true);
  expect(reload(safe)).toBe("Restored profile Default from this character's backup. Reload the UI now to apply it?");
  expect(state(safe).store.burst, "the safe state ends").toBe(undefined);
});

it("safe start: two rough starts in a row make the next login safe; one does not", () => {
  expectErrors(failedStart("TestBrokenA"));
  const one = relog(session({ modules: broken("TestBrokenA") }), { modules: broken("TestBrokenA") });
  expect([state(one).safe, state(one).store.rough, state(one).store.burst], "one rough start: normal").toEqual([false, 1, undefined]);
  const safe = relog(one);
  expect(state(safe).safe).toBe(true);
  expect(card(safe).slice(0, 2)).toEqual(["Vanguard started safe", "The last two logins started with errors, so Vanguard's parts are off and the game's own UI shows."]);
  expect(card(safe)[4], "the part that failed").toBe("Turn off what failed: TestBrokenA");
});

it("safe start: a module with no live or reload declaration that fails to start counts too", () => {
  expectErrors(failedStart("TestPlain"));
  const plain = 'ns.Module("TestPlain", { defaults = {}, Enable = function() error("TEST-ONLY TestPlain fails") end })';
  const bad = session({ modules: plain });
  expect(bad.eval('return ns.GetModule("TestPlain").failed')).toBe(true);
  bad.fire("PLAYER_LOGOUT");
  expect(bad.savedVariables().char.safeStart).toMatchObject({ rough: 1, failed: ["TestPlain"] });
});

it("safe start: a clean start after a rough one ends the run", () => {
  expectErrors(failedStart("TestBrokenA"));
  const clean = relog(relog(session({ modules: broken("TestBrokenA") })));
  expect([state(clean).safe, state(clean).store.rough, state(clean).store.failed]).toEqual([false, 0, {}]);
});

it("safe start: Ctrl and Shift held as the game loads start safe; Start offers the reload and the next is normal", () => {
  const first = session();
  first.fire("PLAYER_LOGOUT");
  const held = relog(first, { keys: { ctrl: true, shift: true } });
  expect(card(held).slice(0, 2)).toEqual(["Vanguard started safe", "You held Ctrl and Shift as the game loaded, so Vanguard's parts are off and the game's own UI shows."]);
  expect(card(held)).not.toContain("Turn off what failed: ");
  expect(held.eval('return __click("Start")')).toBe(true);
  expect(reload(held)).toBe("Vanguard starts as normal. Reload the UI now to apply it?");
  expect(state(relog(held)).safe).toBe(false);
  expect(state(relog(first, { keys: { shift: true } })).safe, "Shift alone is not enough").toBe(false);
});

it("safe start: the Feedback page asks for one safe start at the next reload, used up by it", () => {
  const first = session();
  first.eval('ns.Options.Show("feedback")');
  expect(first.eval('return __click("Start safe at the next reload")')).toBe(true);
  expect(reload(first)).toBe("The next start is safe: Vanguard's parts off and the game's own UI. Reload the UI now to apply it?");
  const safe = relog(first);
  expect(card(safe)[1]).toBe("You asked for a safe start, so Vanguard's parts are off and the game's own UI shows.");
  safe.eval('ns.Options.Show("feedback")');
  expect(safe.eval('return __click("Show the safe start card")'), "in one the button shows the card").toBe(true);
  expect(state(relog(safe)).safe, "once only").toBe(false);
});

it("safe start: /vg safe asks for one out of a safe session; a link with no way named shows the card", () => {
  const first = session();
  first.slash("safe");
  expect(first.eval("return VanguardCharDB.safeStart.force")).toBe(true);
  const safe = relog(first);
  safe.eval("Vanguard_SafeStart:Hide() ns.Links.Open('safestart:')");
  expect(card(safe)[0]).toBe("Vanguard started safe");
  expect(first.eval("ns.SafeStart.Show() return Vanguard_SafeStart ~= nil"), "no card outside a safe session").toBe(false);
});

it("safe start: a logout before the window ends judges the start then; a damaged saved state is made sound", () => {
  expectErrors(failedStart("TestBrokenA"), failedStart("TestBrokenB"));
  const bad = session({ saved: `${SETUP_DONE}${modulesOffLua(HEAVY)}\nVanguardCharDB.safeStart = { rough = "x", failed = 3, known = "y" }\n`, modules: broken("TestBrokenA", "TestBrokenB") });
  bad.fire("PLAYER_LOGOUT");
  expect(bad.savedVariables().char.safeStart).toMatchObject({ rough: 1, burst: true, failed: ["TestBrokenA", "TestBrokenB"], known: {} });
  expect(bad.eval("VanguardCharDB, ns.SafeStart.judged = nil, nil return { ns.SafeStart.Store() == nil, ns.SafeStart.Decide(), ns.SafeStart.Judge() == nil }"), "nothing before the saved files load").toEqual([true, false, true]);
});

it("safe start: in a safe session every options page opens without an error, and logout keeps the old backup", () => {
  const first = session();
  first.fire("PLAYER_LOGOUT");
  const backup = first.savedVariables().char.guard.backup;
  const safe = relog(first, { keys: { ctrl: true, shift: true } });
  safe.eval("for _, page in ipairs(ns.Options.PAGES) do ns.Options.Show(page.key) end");
  safe.slash("accent arcane");
  safe.fire("PLAYER_LOGOUT");
  expect(safe.savedVariables().char.guard.backup, "the backup from before the safe start").toBe(backup);
});

// The account file of a logged-out session, with another character's own file (Lua text).
const otherChar = (addon, char) => {
  addon.fire("PLAYER_LOGOUT");
  return `VanguardDB = ${luaValue(addon.savedVariables().account)}\nVanguardCharDB = ${char}\n`;
};

// Two characters on profiles of their own (Ava and Bo, each with the heavy modules off), Ava's file first.
const TWO_CHARS = `${SETUP_DONE}${modulesOffLua(HEAVY)}
for _, name in ipairs({ "Ava", "Bo" }) do
  local modules = {}
  for k, v in pairs(VanguardDB.profiles.Default.modules) do modules[k] = v end
  VanguardDB.profiles[name] = { modules = modules }
end
VanguardCharDB = { profile = "Ava" }
`;

it("safe start: one character's bad start starts no other character safe; its own next login is, and Turn off writes into its profile", () => {
  expectErrors(failedStart("TestBrokenA"), failedStart("TestBrokenB"));
  const ava = session({ saved: TWO_CHARS, name: "Ava", modules: broken("TestBrokenA", "TestBrokenB") });
  const avaChar = (ava.fire("PLAYER_LOGOUT"), luaValue(ava.savedVariables().char));
  const bo = session({ saved: otherChar(ava, '{ profile = "Bo" }'), name: "Bo" });
  expect([state(bo).safe, card(bo) === null], "Bo starts as normal, no card").toEqual([false, true]);
  const again = session({ saved: otherChar(bo, avaChar), name: "Ava" });
  expect([state(again).safe, again.eval("return ns.ProfileName()")], "Ava's next login is safe").toEqual([true, "Ava"]);
  again.eval('__click("Turn off")');
  expect(again.eval("return { VanguardDB.profiles.Ava.modules.TestBrokenA, VanguardDB.profiles.Bo.modules.TestBrokenA == nil }"), "Ava's profile, not Bo's").toEqual([false, true]);
});

it("safe start: a state an earlier version kept for the whole account is taken up once, by the next character, without an error", () => {
  const old = `${SETUP_DONE}${modulesOffLua(HEAVY)}\nVanguardDB.safeStart = { rough = 1, burst = true, failed = { "Chat" } }\n`;
  const first = session({ saved: old });
  expect([state(first).safe, first.eval("return VanguardDB.safeStart")], "safe as the old state said; the account copy gone").toEqual([true, null]);
  expect(card(first)).toContain("Turn off what failed: Chat");
  const asked = session({ saved: `${SETUP_DONE}${modulesOffLua(HEAVY)}\nVanguardDB.safeStart = { force = true }\n` });
  expect(state(asked).safe, "an asked-for safe start is kept too").toBe(true);
  const other = session({ saved: otherChar(first, "{}") });
  expect(state(other).safe, "the next character starts as normal").toBe(false);
});

// A TEST-ONLY module that starts fine but reports n errors (noisy 'from' on) every time it starts.
const noisy = (n, from = 1) => `ns.Module("TestNoisy", { defaults = {}, live = true, Enable = function() for i = ${from}, ${from + n - 1} do ns.Report("TEST-ONLY noisy " .. i, "x") end end })`;

it("safe start: errors the player started through don't count again, so the same errors at every login start no login safe; a new one still does", () => {
  expectErrors(...[1, 2, 3, 4, 5, 6, 7].map((i) => `TEST-ONLY noisy ${i}: x`));
  const first = session({ modules: noisy(5) });
  const safe = relog(first, { modules: noisy(5) });
  expect(state(safe).safe, "a burst: the next login is safe").toBe(true);
  safe.eval('__click("Start")');
  let next = relog(safe, { modules: noisy(5) });
  for (let n = 0; n < 3; n++) {
    expect([state(next).safe, next.eval("return ns.SafeStart.Judge().errors")], "the same five errors: normal, nothing counted").toEqual([false, 0]);
    next = relog(next, { modules: noisy(5) });
  }
  expect(state(next).store.known).toHaveLength(5);
  const rough = relog(next, { modules: noisy(2, 6) });
  expect(rough.eval("return ns.SafeStart.Judge().errors"), "two new errors count").toBe(2);
  expect(state(relog(relog(rough, { modules: noisy(2, 6) }), { modules: noisy(2, 6) })).safe, "two rough starts in a row: safe").toBe(true);
});

it("safe start: seven errors that come back at every login, started through once, start no later login safe (H83-S1-1)", () => {
  expectErrors(...[1, 2, 3, 4, 5, 6, 7].map((i) => `TEST-ONLY noisy ${i}: x`));
  const safe = relog(session({ modules: noisy(7) }), { modules: noisy(7) });
  expect(state(safe).safe, "a burst: the next login is safe").toBe(true);
  safe.eval('__click("Start")');
  let next = relog(safe, { modules: noisy(7) });
  for (let n = 0; n < 4; n++) {
    expect([state(next).safe, next.eval("return ns.SafeStart.Judge().errors")], "the same seven errors: normal, nothing counted").toEqual([false, 0]);
    next = relog(next, { modules: noisy(7) });
  }
  expect(state(next).store.known).toHaveLength(7);
});

it("safe start: a start through errors the player started through keeps the last good backup at logout (H84-R1-2)", () => {
  expectErrors(...[1, 2, 3, 4, 5].map((i) => `TEST-ONLY noisy ${i}: x`));
  const first = session();
  first.slash("accent fel");
  first.fire("PLAYER_LOGOUT");
  const good = first.savedVariables().char.guard.backup;
  const safe = relog(relog(first, { modules: noisy(5) }), { modules: noisy(5) });
  expect(state(safe).safe, "a burst: safe").toBe(true);
  safe.eval('__click("Start")');
  const next = relog(safe, { modules: noisy(5) });
  expect([state(next).safe, next.eval("return ns.SafeStart.Judge().errors")], "the same five errors: normal, nothing counted").toEqual([false, 0]);
  next.slash("accent arcane");
  expect(next.eval("return ns.SafeStart.KeepBackup()"), "five loud errors: logout keeps the old backup").toBe(true);
  next.fire("PLAYER_LOGOUT");
  expect(next.savedVariables().char.guard.backup, "the last good backup stays good").toBe(good);
});

it("safe start: Common problems points at Start safe at the next reload", () => {
  const addon = session();
  expect(addon.eval('return ns.Options.FindRow("feedback", "Start safe at the next reload") ~= nil')).toBe(true);
});
