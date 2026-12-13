// The profiles machine (H63 wave 8, lot p): a character with five profiles on WoW Forever, the states a profile
// operation can run in (unlocked, in a fight, with the options window open, during setup, with a switch staged for
// the reload) and the operations (switch, copy, reset, delete, import, a talent group swap), each driven through the
// control a player uses (the Profiles page's rows, /vg profile, the import box's reader, the question's Yes), and the
// checks every cell makes: no profile half-written, pointed at by nobody or shared by two names; a failed import
// changes nothing; a copy, delete or reset acts on the profile its question named; and the saved files load again.
//
// TEST-ONLY. Client rules the cells lean on, from Blizzard's source:
// - WoW Forever's dual spec is the talent group: C_SpecializationInfo.GetActiveSpecGroup (luaIndex, 1 Primary and
//   2 Secondary), and ACTIVE_TALENT_GROUP_CHANGED (curr, prev) announces a swap
//   (/home/user/blizz/forever/Interface/AddOns/Blizzard_APIDocumentationGenerated/SpecializationInfoDocumentation.lua,
//   GetActiveSpecGroup and ActiveTalentGroupChanged). The harness answers world.specGroup (wow-world.lua).
// - SavedVariables are written at logout and read back before ADDON_LOADED at the next load; a reload is a logout
//   and a load (the harness's createAddon runs the saved Lua after the addon files, before ADDON_LOADED).

import { expect } from "vitest";
import { createAddon } from "../lib/lua-harness.mjs";
import { HEAVY } from "../lib/login-scope.mjs";

// The heavy modules off in every profile, so a switch between profiles that agree on the rest can apply at once.
const OFF = HEAVY.map((name) => `${name} = false`).join(", ");

// The account: Default (the character's own), Twin (agrees with Default on everything a switch waits for), Raid
// (Safer colours on, a theme setting that shows only after a reload, so a switch to it waits), Heal (the Secondary
// talents' profile), Src (a profile only ever copied from) and Old (only ever deleted).
export const SAVED = `VanguardDB = { version = 2, setupDone = true, profiles = {
  Default = { modules = { ${OFF} }, theme = { accent = { 1, 0, 0 } } },
  Twin = { modules = { ${OFF} }, theme = { accent = { 1, 1, 0 } } },
  Raid = { modules = { ${OFF} }, theme = { accent = { 0, 1, 1 }, colorAssist = true } },
  Heal = { modules = { ${OFF} }, theme = { accent = { 0, 0, 1 } } },
  Src = { modules = { ${OFF} }, theme = { accent = { 0, 1, 0 } } },
  Old = { modules = { ${OFF} }, theme = { accent = { 0.5, 0.5, 0.5 } } },
} }
VanguardCharDB = { profile = "Default", setupDone = true, specProfiles = { [2] = "Heal" } }
`;

// The same account with every module off that keeps a switch from applying at once (a reload-only module that can't
// be pointed at new settings: Core/ProfileSwitch.lua's blocks), in every profile, so a switch to Twin or Heal is live.
export const SLIM = `
for _, name in ipairs(ns.ModuleNames()) do
  local def = ns.GetModule(name)
  if def.Enable and not def.live and def.rebinds ~= true then
    for _, profile in pairs(VanguardDB.profiles) do profile.modules[name] = false end
  end
end
`;

// Test Lua: a canonical dump (keys sorted, typed), the integrity check, and the question's title.
const TOOLS = `
function __key(a, b)
  local ta, tb = type(a), type(b)
  if ta ~= tb then return ta < tb end
  return a < b
end
function __dump(v, depth)
  if type(v) == "string" then return string.format("%q", v) end
  if type(v) == "number" then return string.format("%.17g", v) end
  if type(v) ~= "table" then return tostring(v) end
  if (depth or 0) > 40 then return "{...}" end
  local keys, out = {}, {}
  for k in pairs(v) do keys[#keys + 1] = k end
  table.sort(keys, __key)
  for _, k in ipairs(keys) do out[#out + 1] = "[" .. __dump(k) .. "]=" .. __dump(v[k], (depth or 0) + 1) end
  return "{" .. table.concat(out, ",") .. "}"
end
function __walk(t, name, owner, bad, depth)
  if owner[t] and owner[t] ~= name then bad[#bad + 1] = "a table shared by " .. owner[t] .. " and " .. name return end
  owner[t] = name
  for _, v in pairs(t) do
    if type(v) == "table" and depth < 40 then __walk(v, name, owner, bad, depth + 1) end
  end
end
function __names(bad)
  local P, C = VanguardDB.profiles, VanguardCharDB
  if not P[C.profile] then bad[#bad + 1] = "the profile in use is missing: " .. tostring(C.profile) end
  if C.pendingProfile ~= nil and not P[C.pendingProfile] then bad[#bad + 1] = "the staged profile is missing: " .. tostring(C.pendingProfile) end
  if P[C.profile] and ns.Profile() ~= P[C.profile] then bad[#bad + 1] = "ns.Profile() is not the saved profile in use" end
  for key in pairs(type(VanguardDB.backupOf) == "table" and VanguardDB.backupOf or {}) do
    if not P[key] then bad[#bad + 1] = "a backup record names a missing profile: " .. tostring(key) end
  end
end
function __integrity()
  local bad, owner = {}, {}
  for name, t in pairs(VanguardDB.profiles) do
    if type(t) ~= "table" then bad[#bad + 1] = "not a table: " .. tostring(name) else __walk(t, name, owner, bad, 0) end
  end
  __names(bad)
  table.sort(bad)
  return bad
end
function __profiles()
  local out = {}
  for name, t in pairs(VanguardDB.profiles) do out[name] = __dump(t) end
  return out
end
-- The saved files as text, without the change history (Modules/ChangeHistory.lua), which lists on its own clock
-- what an earlier step changed.
function __saved()
  local changes = VanguardDB.changes
  VanguardDB.changes = nil
  local text = "VanguardDB = " .. __dump(VanguardDB) .. "\\nVanguardCharDB = " .. __dump(VanguardCharDB) .. "\\n"
  VanguardDB.changes = changes
  return text
end
function __asked()
  return Vanguard_Question and Vanguard_Question:IsShown() and Vanguard_Question.title:GetText() or false
end
`;

// A logged-in character on talent group `group` (1 Primary, 2 Secondary) with the saved files `saved`; `before` is
// Lua run on them before the login (SLIM).
export function character(saved = SAVED, group = 1, before = "") {
  const addon = createAddon({ savedVariables: saved });
  addon.eval(`${TOOLS}\n__wfgWorld.spec = 1 __wfgWorld.specGroup = ${group}\n${before}`);
  addon.login();
  addon.advance(0.5);
  return addon;
}

// Swaps to talent group `group`, as the client announces it.
export function swapGroup(addon, group) {
  const previous = addon.eval("return __wfgWorld.specGroup");
  addon.eval(`__wfgWorld.specGroup = ${group}`);
  addon.fire("ACTIVE_TALENT_GROUP_CHANGED", group, previous);
  addon.advance(0.2);
}

// The account's problems as the integrity check reads them ([] when none).
export const problems = (addon) => Object.values(addon.eval("return __integrity()") ?? {});

// Every profile's settings as text, by name.
export const profiles = (addon) => addon.eval("return __profiles()") ?? {};

// The open question's title, or false.
export const asked = (addon) => addon.eval("return __asked()");

// Presses the open question's Yes.
export const yes = (addon) => addon.eval("Vanguard_Question.confirm:GetScript('OnClick')(Vanguard_Question.confirm)");

// Logs out (the saved files are written) and loads them again on talent group `group`: the next session.
export function reload(addon, group) {
  addon.fire("PLAYER_LOGOUT");
  const saved = addon.eval("return __saved()");
  return character(saved, group ?? addon.eval("return __wfgWorld.specGroup"));
}

// A row of the shown Profiles page by the profile's name (its label is the name, or the name and a mark).
const ROW = `local function __row(name)
  for _, w in ipairs(__wfgStub.frames) do
    local text = w.label and w.label.__text
    if w.card and type(text) == "string" and (text == name or text:sub(1, #name + 2) == name .. "  ") and ns.Options.RevealRow(w) then return w end
  end
end`;

// Clicks a button (use, copy or delete) on the shown Profiles page's row for `name`; false when the row has none.
export function rowButton(addon, name, button) {
  return addon.eval(`${ROW}\nlocal r = __row(${JSON.stringify(name)}) local b = r and r.${button}
    if not b then return false end b:GetScript("OnClick")(b) return true`);
}

// Whether the options window shows its Profiles page.
export const optionsShown = (addon) => addon.eval("local f = ns.Options.Frame() return f ~= nil and f:IsShown()");

// Imports a string as the import box does (ns.StartImport with the box's end, ns.ImportDone), letting its frames pass.
export function importText(addon, text) {
  addon.eval(`ns.StartImport(${JSON.stringify(text)}, function() end, ns.ImportDone)`);
  addon.advance(0.5);
}

// A whole profile string (Safer colours off, a grey-blue accent) made by this addon's own encoder.
export const wholeString = (addon) => addon.eval(`return ns.Serialize.Encode("profile",
  ns.StampPayload({ modules = { ${OFF} }, theme = { accent = { 0.2, 0.3, 0.4 } } }))`);

// A partial string that carries the theme's accent only.
export const partsString = (addon) => addon.eval(`return ns.Serialize.Encode("parts",
  ns.StampPayload({ parts = { "theme" }, theme = { accent = { 0.9, 0.8, 0.7 } } }))`);

// Picks a profile with the control the state offers: the Profiles page's Use when it is shown, else /vg profile.
function pick(addon, name) {
  if (optionsShown(addon) && rowButton(addon, name, "use")) return;
  addon.slash(`profile ${name}`);
}

// Asks to copy Src here (Copy here on the shown page, else /vg profile copy Src) and returns the profile it names.
function askCopy(addon) {
  if (!(optionsShown(addon) && rowButton(addon, "Src", "copy"))) addon.slash("profile copy Src");
  return /profile (.+) with profile Src's/.exec(asked(addon) || "")?.[1];
}

// Asks to delete Old (Delete on the shown page, else /vg profile delete Old) and returns the profile it names.
function askDelete(addon) {
  if (!(optionsShown(addon) && rowButton(addon, "Old", "delete"))) addon.slash("profile delete Old");
  return /Deletes profile (.+) for every/.exec(asked(addon) || "")?.[1];
}

// Asks to reset the profile in use (/vg profile reset, the page's Reset profile) and returns the profile it names.
function askReset(addon) {
  addon.slash("profile reset");
  return /Every setting in profile (.+) goes back/.exec(asked(addon) || "")?.[1];
}

// A profile's accent as saved, or null when it saves none.
const accent = (addon, name) => addon.eval(`local p = VanguardDB.profiles[${JSON.stringify(name)}]
  local a = p and type(p.theme) == "table" and p.theme.accent return a and { a[1], a[2], a[3] } or nil`);

// The names a cell may change besides the ones it names: the running one (its modules fill defaults in) and backups.
const LEAVE_OUT = (addon, names) => new Set([...names, addon.eval("return ns.ProfileName()"), ...Object.keys(profiles(addon)).filter((n) => / backup( \d+)?$/.test(n))]);

// Every profile not in `skip` reads as it did in `before`.
function othersKept(addon, before, names) {
  const skip = LEAVE_OUT(addon, names), after = profiles(addon);
  for (const name of Object.keys(before)) {
    if (!skip.has(name)) expect(after[name], `profile ${name} is untouched`).toBe(before[name]);
  }
}

// The operations. Each runs one through its control and checks that it did what it named; replacesRunning marks the
// ones that write new settings into the profile in use (Exit without saving then keeps what they wrote).

// A switch to a profile that agrees with the one in use: at once (the slim account) or after the reload.
function switchTwin(addon) {
  pick(addon, "Twin");
  expect(addon.eval("return ns.SelectedProfileName()"), "Twin is the profile picked").toBe("Twin");
}

// A switch that waits for the reload (Raid's Safer colours show only after one).
function switchRaid(addon) {
  pick(addon, "Raid");
  expect(addon.eval("return ns.SelectedProfileName()"), "Raid is the profile picked").toBe("Raid");
}

// Copy here from Src: Yes writes Src's settings into the profile the question named, and nowhere else.
function copySrc(addon) {
  const before = profiles(addon), into = askCopy(addon);
  yes(addon);
  expect(accent(addon, into), `the copy landed in ${into}, the profile its question named`).toEqual([0, 1, 0]);
  othersKept(addon, before, [into]);
}

// Reset profile: Yes resets the profile the question named, and the backup it named keeps what it was.
function reset(addon) {
  const name = askReset(addon), was = accent(addon, name), backup = addon.eval(`return ns.BackupName(${JSON.stringify(name)})`);
  yes(addon);
  expect(name, "the question names the profile in use").toBe(addon.eval("return ns.ProfileName()"));
  expect([accent(addon, name)?.join() === was?.join(), accent(addon, backup)], `${name} is reset and ${backup} keeps it`).toEqual([false, was]);
}

// Delete Old: Yes deletes the profile the question named, and only that one.
function deleteOld(addon) {
  const before = profiles(addon), name = askDelete(addon);
  expect(name, "the question names Old").toBe("Old");
  yes(addon);
  expect(addon.eval("return VanguardDB.profiles.Old == nil"), "Old is gone").toBe(true);
  othersKept(addon, before, ["Old"]);
}

// A whole profile string: a new profile, picked for the reload, with a copy of the profile in use kept first.
function importWhole(addon) {
  importText(addon, wholeString(addon));
  const name = addon.eval("return ns.SelectedProfileName()");
  expect(accent(addon, name), "the profile picked holds the string's settings").toEqual([0.2, 0.3, 0.4]);
}

// A partial string: it merges into the profile the reload loads.
function importParts(addon) {
  const target = addon.eval("return ns.LoadingProfileName()");
  importText(addon, partsString(addon));
  expect(accent(addon, target), `the string's accent went into ${target}`).toEqual([0.9, 0.8, 0.7]);
}

// A broken string (its checksum cut): nothing in either saved file changes.
function importBroken(addon) {
  const text = wholeString(addon).replace(/:[0-9a-f]{4}:/, ":0000:"), before = addon.eval("return __saved()");
  importText(addon, text);
  expect(addon.eval("return __saved()"), "the saved files are as they were").toBe(before);
}

// A swap to the Secondary talents, whose profile is Heal: Heal loads, at once or after the reload.
function swapTalents(addon) {
  swapGroup(addon, 2);
  expect(addon.eval("return ns.LoadingProfileName()"), "Heal is the profile that loads").toBe("Heal");
}

// /vg profile new Fresh, then a pick of it.
function newProfile(addon) {
  addon.slash("profile new Fresh");
  pick(addon, "Fresh");
  expect(addon.eval("return ns.SelectedProfileName()"), "Fresh is picked").toBe("Fresh");
}

// A whole string whose tables are damaged (text and numbers where tables go): it may import, but nothing raises an
// error now or when the profile loads after the reload (the error guard judges both sessions).
function importDamaged(addon) {
  importText(addon, addon.eval(`return ns.Serialize.Encode("profile", ns.StampPayload({ modules = "x", theme = 5,
    positions = { xpbar = 5, chat = "x", raid = { point = 7 } }, Nameplates = { debuffs = "many" }, Situations = { overrides = 7 } }))`));
}

// Delete Heal (the Secondary talents' profile, not in use), then swap to the Secondary talents: the character's own
// profile stays, and nothing points at the deleted one.
function deleteSpecProfile(addon) {
  addon.slash("profile delete Heal");
  yes(addon);
  swapGroup(addon, 2);
  expect([addon.eval("return VanguardDB.profiles.Heal == nil"), addon.eval("return ns.LoadingProfileName()")], "Heal is gone and does not load").toEqual([true, addon.eval("return ns.SelectedProfileName()")]);
}

export const OPS = {
  "switch to Twin": { run: switchTwin },
  "switch to Raid": { run: switchRaid },
  "copy Src here": { run: copySrc, replacesRunning: true },
  reset: { run: reset, replacesRunning: true },
  "delete Old": { run: deleteOld },
  "import a whole string": { run: importWhole },
  "import a partial string": { run: importParts, replacesRunning: true },
  "import a broken string": { run: importBroken },
  "swap talents": { run: swapTalents },
  "new profile": { run: newProfile },
  "import a damaged string": { run: importDamaged },
  "delete the talents' profile, then swap": { run: deleteSpecProfile },
};

// The states. enter sets one up and returns what its leave needs; leave ends it (the fight ends, the frames lock,
// setup is undone, the window closes) and checks what that state owes.

// Nothing to set up or end.
function nothing() {
  return null;
}

// Starts a fight.
function fight(addon) {
  addon.world.combat(true);
}

// Ends the fight (the client's order: lockdown off, then PLAYER_REGEN_ENABLED) and lets the queued work run.
function endFight(addon) {
  addon.world.combat(false);
  addon.advance(0.5);
}

// A profile's saved spots as text ("nil" when it has none), or null when the profile is gone.
const spots = (addon, name) => addon.eval(`local p = VanguardDB.profiles[${JSON.stringify(name)}] return p and __dump(p.positions) or nil`);

// Unlocks the frames (/vg unlock) and drags the first frame somewhere new; returns the profile it was dragged in and
// that profile's spots from before the unlock.
function unlockAndDrag(addon) {
  const name = addon.eval("return ns.ProfileName()"), before = spots(addon, name);
  addon.slash("unlock");
  const key = addon.eval("local m = ns.MoverList()[1] return m and m.key");
  expect(key, "a frame to drag").toBeTruthy();
  addon.eval(`ns.SetMoverPoint(${JSON.stringify(key)}, "CENTER", "CENTER", 123, 45)`);
  return { name, before };
}

// Exit without saving: every frame goes back where it was when unlock started, so the profile the drag landed in
// holds its spots from before the unlock again (unless the operation replaced that profile's settings itself).
function exitUnsaved(addon, ctx, op) {
  addon.eval("ns.ExitWithoutSaving()");
  if (OPS[op].replacesRunning) return;
  expect(spots(addon, ctx.name), `Exit without saving put ${ctx.name}'s spots back`).toBe(ctx.before);
}

// Opens setup (/vg setup) and applies the Centered: damage layout, its first change (setup backs the profile up first);
// returns the profile it changed and that profile's settings from before the change.
function setupLayout(addon) {
  addon.slash("setup");
  const name = addon.eval("return ns.ProfileName()"), before = profiles(addon)[name];
  addon.eval("ns.Setup.ApplyLayout('damage')");
  expect(profiles(addon)[name], "the layout changed the profile").not.toBe(before);
  return { name, before };
}

// Undo setup: the profile setup changed is put back as it was before setup's first change. After a switch that
// applied at once (H65-o-2, decide pick c), the run started over on the profile now in use: Undo covers only that
// profile, which the restart left as it was (nothing changed it since), and the first profile keeps setup's change,
// with its copy from before setup whole in its backup profile.
function undoSetup(addon, ctx) {
  const now = addon.eval("return ns.ProfileName()"), atRestart = profiles(addon)[now];
  addon.eval("ns.SetupGuide.Undo()");
  expect(addon.eval("return Vanguard_Setup:IsShown()"), "setup ended").toBe(false);
  if (now === ctx.name) {
    expect(profiles(addon)[ctx.name], `Undo setup put ${ctx.name} back as it was before setup`).toBe(ctx.before);
  } else {
    expectRestartUndone(profiles(addon), ctx, now, atRestart);
  }
}

// After a restart on profile now (H65-o-2): Undo left now as the restart found it, and ctx's profile keeps setup's
// change with its copy from before setup whole in its backup profile.
function expectRestartUndone(after, ctx, now, atRestart) {
  expect(after[now], `Undo setup left ${now} as the restart found it`).toBe(atRestart);
  expect(after[ctx.name], `${ctx.name} keeps setup's change`).not.toBe(ctx.before);
  expect(after[`${ctx.name} backup`], `${ctx.name}'s copy from before setup is whole`).toBe(ctx.before);
}

// Opens the options window on its Profiles page.
function showProfiles(addon) {
  addon.eval('ns.Options.Show("profiles")');
}

// Closes the options window.
function hideOptions(addon) {
  addon.eval("ns.Options.Hide()");
}

// Stages a switch to Raid (/vg profile Raid; Raid's Safer colours wait for the reload).
function stageRaid(addon) {
  addon.slash("profile Raid");
}

export const STATES = {
  plain: { enter: nothing, leave: nothing },
  unlocked: { enter: unlockAndDrag, leave: exitUnsaved },
  "in a fight": { enter: fight, leave: endFight },
  "options open": { enter: showProfiles, leave: hideOptions },
  "during setup": { enter: setupLayout, leave: undoSetup },
  "switch staged": { enter: stageRaid, leave: nothing },
};

// The accounts: every module as a player has it (a switch waits for the reload), and slim (a switch can apply at once).
export const ACCOUNTS = { full: "", slim: SLIM };

// The account is whole now, and a reload loads the profile this session was to load, whole too.
function reloadsWhole(addon) {
  expect(problems(addon), "before the reload").toEqual([]);
  const loading = addon.eval("return ns.LoadingProfileName()"), next = reload(addon);
  expect([next.eval("return ns.ProfileName()"), problems(next)], "the reload loads the profile it was to, whole").toEqual([loading, []]);
}

// Runs one cell on an account: a character, the state, the operation, the state's end, the integrity checks, and a reload
// that must load the profile the session was to load, whole.
export function runCell(account, state, op) {
  const addon = character(SAVED, 1, ACCOUNTS[account]);
  const ctx = STATES[state].enter(addon);
  OPS[op].run(addon);
  expect(problems(addon), "after the operation").toEqual([]);
  STATES[state].leave(addon, ctx, op);
  reloadsWhole(addon);
}

// Questions answered late: Copy here, Reset profile or Delete is asked, something else moves the profiles while the
// question is open, then Yes. The answer must act on the profile the question named, or refuse and change nothing.

// What can happen while a question is open: a pick of Twin (at once on the slim account), a switch to Raid staged, a
// swap to the Secondary talents (Heal), a fight starting, and a pick of Old (the profile a delete names).

// /vg profile Twin.
function pickTwin(addon) {
  addon.slash("profile Twin");
}

// A swap to the Secondary talents.
function toSecondary(addon) {
  swapGroup(addon, 2);
}

// /vg profile Old.
function pickOld(addon) {
  addon.slash("profile Old");
}

export const MOVES = {
  "switch to Twin": pickTwin,
  "Raid staged": stageRaid,
  "swap talents": toSecondary,
  "a fight starts": fight,
  "Old picked": pickOld,
};

// Copy here's Yes: Src's settings are in the profile the question named.
function copyAnswered(addon, named) {
  expect(accent(addon, named), `the copy went into ${named}, the profile its question named`).toEqual([0, 1, 0]);
}

// Reset's Yes: the profile named is reset when it is still the one in use, else nothing is reset and chat says so.
function resetAnswered(addon, named, was) {
  const inUse = addon.eval("return ns.ProfileName()") === named;
  expect(accent(addon, named)?.join() === was?.join(), inUse ? `${named} is reset` : `${named} is left as it was`).toBe(!inUse);
}

// Delete's Yes: Old is gone, unless it is now the profile in use, picked or loaded next (then it stays).
function deleteAnswered(addon) {
  const kept = addon.eval("local n = 'Old' return n == ns.ProfileName() or n == ns.SelectedProfileName() or n == ns.LoadingProfileName()");
  expect(accent(addon, "Old"), kept ? "Old, now in use, is kept with its settings" : "Old is deleted").toEqual(kept ? [0.5, 0.5, 0.5] : null);
}

export const QUESTIONS = {
  "Copy here": { ask: askCopy, answered: copyAnswered },
  "Reset profile": { ask: askReset, answered: resetAnswered },
  Delete: { ask: askDelete, answered: deleteAnswered },
};

// Every profile's accent by name (a profile with none left out).
const allAccents = (addon) => Object.fromEntries(Object.keys(profiles(addon)).map((name) => [name, accent(addon, name)]).filter(([, a]) => a));

// Every profile but the one named keeps the accent it had in `accents`.
function othersKeepAccents(addon, accents, named) {
  for (const name of Object.keys(accents)) {
    if (name !== named) expect(accent(addon, name), `${name}, which the question did not name, keeps its settings`).toEqual(accents[name]);
  }
}

// Runs one late answer on an account: ask, move, Yes, then the answer's check, the integrity checks and a reload.
export function runQuestion(account, question, move) {
  const addon = character(SAVED, 1, ACCOUNTS[account]);
  const named = QUESTIONS[question].ask(addon), was = accent(addon, named);
  expect(named, "the question names a profile").toBeTruthy();
  MOVES[move](addon);
  const accents = allAccents(addon);
  if (asked(addon)) yes(addon);
  QUESTIONS[question].answered(addon, named, was);
  othersKeepAccents(addon, accents, named);
  endFight(addon);
  reloadsWhole(addon);
}
