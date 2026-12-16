// Wander: seeded, repeatable random walks over Vanguard's UI in the TEST-ONLY headless client. A walk logs in, then
// takes moves a restless player would (open the options and flip any row, unlock and drag frames, start and end a
// fight, hide what the client may hide, reload with the saved variables carried over, switch profile, change the
// screen size and the language), each only when its condition holds. After every step the error guard's view of the
// addon (ns.errors, what ns.ClearErrors forgot, and the rules the harness saw broken: scripts/lib/error-guard.mjs) must
// be clean. A failing walk shrinks to the fewest steps that still fail (shrink), and scripts/wander.mjs saves it as a
// case that scripts/tests/wander-cases.test.mjs replays. A false alarm goes in FALSE_ALARMS_FILE with its reason.
//
// A step is { move, args }: the args are plain JSON, fixed when the step was first taken, so a step replays without
// the random source. A step whose condition fails on a replay, or whose target is gone, is skipped and left out of what
// the replay reports, which is how a shrunk case loses the steps it no longer needs.

import fs from "node:fs";
import path from "node:path";
import { addonSource } from "../forever-only-api.mjs";
import { DIGEST, blackoutPlan, blackoutPlanLua } from "./blackout.mjs";
import { caught } from "./error-guard.mjs";
import { RETAIL_CLIENT, createAddon, createdAddons, root } from "./lua-harness.mjs";
import { luaString } from "./lua-emit.mjs";
import { SERIALIZE_SV } from "./sv-serialize.mjs";

export const CASES_DIR = "scripts/tests/wander-cases";
export const FALSE_ALARMS_FILE = "scripts/tests/wander-false-alarms.json";

// The account a walk starts on: setup finished, and a second profile to switch to.
export const ACCOUNT = "VanguardDB = { version = 2, setupDone = true, profiles = { Default = {}, Wander = {} } }\nVanguardCharDB = { profile = \"Default\" }\n";
// The screens a walk moves between (the first is where it starts) and the client languages it reloads into.
export const SCREENS = [[1920, 1080], [2560, 1440], [1280, 720], [3440, 1440], [1024, 768]];
export const LOCALES = ["enUS", "deDE", "frFR", "esES", "ruRU", "koKR", "zhCN"];
// The /vg words that open a window of Vanguard's (docs/COMMANDS.md).
export const WINDOWS = ["setup", "fix", "whatsnew", "help", "changes", "quests", "town", "notices", "alts", "cooldowns", "binds", "preview 25", "preview off", "errors"];

// Test Lua each client gets: the options rows a click can flip on a page, a click on one (true once the row was found
// and revealed, which may switch the tab, though it may not show), a drag handle by its key, the Escape key, and the
// facts the moves' conditions read. Test code, so the taint rules count none of it as the addon's.
const HELPERS = `
local FLIPS = { check = true, cycle = true, slider = true }
local function liveRow(w, page)
  local row, card = rawget(w, "row"), rawget(w, "card")
  return type(row) == "table" and FLIPS[row[1]] and type(card) == "table" and card.child and card.child.pageKey == page and w.__scripts.OnClick ~= nil
end
function __wanderRows(page)
  local out = {}
  for _, w in ipairs(__wfgStub.frames) do
    if liveRow(w, page) then out[#out + 1] = w end
  end
  return out
end
function __wanderCaptions(page)
  local out = {}
  for i, w in ipairs(__wanderRows(page)) do out[i] = w.row.english or tostring(w.row[2]) end
  return out
end
function __wanderFlip(page, caption, n)
  local seen = 0
  for _, w in ipairs(__wanderRows(page)) do
    if (w.row.english or tostring(w.row[2])) == caption then seen = seen + 1 end
    if seen == n then
      if ns.Options.RevealRow(w) then __wfgStub.click(w, "LeftButton", false) end
      return true
    end
  end
  return false
end
function __wanderHandle(key)
  for _, w in ipairs(__wfgStub.frames) do
    if type(rawget(w, "mover")) == "table" and w.mover.key == key and w:IsVisible() then return w end
  end
end
function __wanderEscape()
  for _, name in ipairs(UISpecialFrames) do
    local f = _G[name]
    if f and f.IsShown and f:IsShown() then f:Hide() end
  end
end
function __wanderFacts()
  local names = {}
  for name in pairs(VanguardDB.profiles or {}) do names[#names + 1] = name end
  table.sort(names)
  local movers = {}
  for i, m in ipairs(ns.MoverList()) do movers[i] = m.key end
  table.sort(movers)
  return { options = Vanguard_Options ~= nil and Vanguard_Options:IsShown() == true, page = ns.Options.current,
    fight = InCombatLockdown() == true, unlocked = ns.Unlocked() == true, reloads = __wfgWorld.reloads or 0,
    profile = VanguardCharDB.profile, profiles = names, movers = movers, target = UnitExists("target") == true }
end
`;

// A random source from a seed (mulberry32): the same seed gives the same numbers on every machine.
export function randomFrom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// One item of a list, picked by the random source.
const pickOne = (random, list) => list[Math.floor(random() * list.length)];

// A number from lo to hi, rounded to hundredths so a saved case reads cleanly.
const between = (random, lo, hi) => Math.round((lo + random() * (hi - lo)) * 100) / 100;

// The blackout plan (scripts/lib/blackout.mjs) as Lua, made once: every client of a walk carries it so the hide move
// can switch it on.
let planLua;
// The plan, read from the docs digest and the addon's source the first time it is needed.
function blackoutLua() {
  planLua ??= blackoutPlanLua(blackoutPlan(JSON.parse(fs.readFileSync(path.join(root, DIGEST), "utf8")), addonSource(root)));
  return planLua;
}

// The Lua a client of this session runs before the addon loads: the game client, then its language.
function clientLua(s) {
  const base = s.client === "retail" ? RETAIL_CLIENT : "";
  return s.locale === "enUS" ? base : `${base}\nGetLocale = function() return ${luaString(s.locale)} end`;
}

// A logged-in client on the session's screen and language, with the saved variables given and the helpers loaded.
function startClient(s, saved) {
  const addon = createAddon({ savedVariables: saved, client: clientLua(s), blackout: s.client === "retail" ? "" : blackoutLua() });
  addon.eval(`__wfgStub.setScreen(${s.screen[0]}, ${s.screen[1]})`);
  if (s.env) addon.eval(s.env);
  addon.login();
  addon.eval(HELPERS);
  return addon;
}

// What the addon's state is now, read back after every step so the conditions never trust a model of it.
function readFacts(s) {
  const f = s.addon.eval("return __wanderFacts()");
  s.facts = { ...f, profiles: Object.values(f.profiles ?? {}), movers: Object.values(f.movers ?? {}) };
}

// A new session: a client logged in on the account, at the first screen, in the language asked for. alarms are the
// false alarms it walks past (the file's by default); env is TEST-ONLY Lua each of its clients runs before login.
export function startSession({ client = "forever", locale = "enUS", account = ACCOUNT, env = "", alarms = falseAlarms() } = {}) {
  const s = { client, locale, env, alarms, start: { client, locale }, screen: SCREENS[0], hidden: false, retired: [], places: { ah: false, mail: false } };
  s.addon = startClient(s, account);
  readFacts(s);
  return s;
}

// The player logs out (the saved variables are written) and back in on a new client, in this language: a /reload,
// or a restart in another language. The old client is judged with the new one after the step, then let go.
function reload(s, locale = s.locale) {
  s.addon.fire("PLAYER_LOGOUT");
  const saved = s.addon.eval(SERIALIZE_SV);
  s.retired.push(s.addon);
  s.locale = locale;
  s.hidden = false;
  s.places = { ah: false, mail: false };
  s.addon = startClient(s, saved);
}

// Enters or leaves a fight. Leaving lifts whatever was hidden first, as the client stops hiding when the fight ends, and
// leaves the instance the hide move stood in.
function setFight(s, on) {
  if (!on && s.hidden) s.addon.eval("__wfgWorld.blackout() __wfgWorld.secretGeometry(nil) __wfgWorld.instance = false");
  if (!on) s.hidden = false;
  s.addon.world.combat(on);
}

// The moves' conditions: what must hold for a move to be taken.
const always = () => true;
const optionsShut = (s) => !s.facts.options;
const optionsOpen = (s) => s.facts.options;
const locked = (s) => !s.facts.unlocked;
const unlocked = (s) => s.facts.unlocked;
const canDrag = (s) => s.facts.unlocked && !s.facts.fight && s.facts.movers.length > 0;
const calm = (s) => !s.facts.fight;
const fighting = (s) => s.facts.fight;
const twoProfiles = (s) => s.facts.profiles.length > 1;
const canMail = (s) => s.places.mail || (!s.facts.fight && !s.hidden);
const canAuction = (s) => s.places.ah || (!s.facts.fight && !s.hidden);

// The moves' args, picked by the random source (pickRow, pickDrag, pickProfile and pickScreen below pick the rest).
const nothing = () => ({});
const pickPage = (s, random) => ({ page: pickOne(random, s.pages) });
const pickWindow = (s, random) => ({ words: pickOne(random, WINDOWS) });
const pickWait = (s, random) => ({ seconds: between(random, 0.25, 3) });
const pickLocale = (s, random) => ({ locale: pickOne(random, LOCALES.filter((l) => l !== s.locale)) });

// The moves' actions, each true once done (drag, hide and the toggles below are the longer ones).
const openOptions = (s) => s.addon.slash("") !== false;
const flipRow = (s, a) => s.addon.eval(`return __wanderFlip(${luaString(a.page)}, ${luaString(a.caption)}, ${a.n})`) === true;
const escape = (s) => s.addon.eval("__wanderEscape() return true");
const slash = (s, a) => s.addon.slash(a.words) !== false;
const unlock = (s) => s.addon.slash("unlock") !== false;
const lock = (s) => s.addon.slash("lock") !== false;
const startFight = (s) => setFight(s, true) !== false;
const endFight = (s) => setFight(s, false) !== false;
const wait = (s, a) => s.addon.advance(a.seconds) !== false;
const reloadUi = (s) => reload(s) !== false;
const restartIn = (s, a) => reload(s, a.locale) !== false;
const switchProfile = (s, a) => s.addon.slash(`profile ${a.name}`) !== false;
const showPageOf = (s, a) => showPage(s, a.page);

// The moves: weight (how often it is picked among those whose condition holds), when(s) (its condition), pick(s,
// random) (its args, or null when there is nothing to act on) and run(s, args) (false when its target is gone).
export const MOVES = {
  options: { weight: 3, when: optionsShut, pick: nothing, run: openOptions },
  page: { weight: 4, when: optionsOpen, pick: pickPage, run: showPageOf },
  row: { weight: 12, when: optionsOpen, pick: pickRow, run: flipRow },
  escape: { weight: 2, when: always, pick: nothing, run: escape },
  window: { weight: 3, when: always, pick: pickWindow, run: slash },
  unlock: { weight: 2, when: locked, pick: nothing, run: unlock },
  lock: { weight: 2, when: unlocked, pick: nothing, run: lock },
  drag: { weight: 5, when: canDrag, pick: pickDrag, run: drag },
  fight: { weight: 3, when: calm, pick: nothing, run: startFight },
  peace: { weight: 3, when: fighting, pick: nothing, run: endFight },
  hide: { weight: 2, when: canHide, pick: nothing, run: hide },
  target: { weight: 2, when: always, pick: nothing, run: toggleTarget },
  wait: { weight: 3, when: always, pick: pickWait, run: wait },
  reload: { weight: 1, when: always, pick: nothing, run: reloadUi },
  language: { weight: 1, when: always, pick: pickLocale, run: restartIn },
  profile: { weight: 2, when: twoProfiles, pick: pickProfile, run: switchProfile },
  screen: { weight: 1, when: always, pick: pickScreen, run: resize },
  mailbox: { weight: 1, when: canMail, pick: nothing, run: toggleMailbox },
  auction: { weight: 1, when: canAuction, pick: nothing, run: toggleAuction },
};

// Whether the client may hide values now: in a fight, which this walk puts in an instance, so not at the auction house
// or the mailbox (neither is in one). Forever only: the docs digest is Forever's.
function canHide(s) {
  return s.facts.fight && !s.hidden && !s.places.ah && !s.places.mail && s.client !== "retail";
}

// Shows an options page through its button in the window's nav (ns.Options.Show where a page has none). False, having
// done nothing, when the window lists no such page; true once it has acted, whichever page it ends on.
function showPage(s, page) {
  return s.addon.eval(`local key, known = ${luaString(page)}, false
    for _, p in ipairs(ns.Options.PAGES) do known = known or p.key == key end
    if not known then return false end
    local b = Vanguard_Options.nav and Vanguard_Options.nav[key]
    if b and b.__scripts.OnClick then __wfgStub.click(b, "LeftButton", false) else ns.Options.Show(key) end
    return true`);
}

// A row on the shown page: its caption, and which of the rows with that caption it is (1 for the first).
function pickRow(s, random) {
  const page = s.facts.page;
  const captions = page ? Object.values(s.addon.eval(`return __wanderCaptions(${luaString(page)})`) ?? {}) : [];
  if (!captions.length) return null;
  const at = Math.floor(random() * captions.length);
  return { page, caption: captions[at], n: captions.slice(0, at + 1).filter((c) => c === captions[at]).length };
}

// A frame to drag, and where to drop it as shares of the screen (so it replays on any screen size).
function pickDrag(s, random) {
  return { key: pickOne(random, s.facts.movers), x: between(random, 0.05, 0.95), y: between(random, 0.05, 0.95) };
}

// Drags a frame's handle to its spot: false when the frame has no handle showing.
function drag(s, a) {
  if (!s.addon.eval(`__wanderPick = __wanderHandle(${luaString(a.key)}) return __wanderPick ~= nil`)) return false;
  s.addon.drag("__wanderPick", "CENTER", Math.round((a.x - 0.5) * s.screen[0]), Math.round((a.y - 0.5) * s.screen[1]));
  return true;
}

// Hides every value the docs let the client hide, and the client's own frames' geometry, in an instance's fight.
function hide(s) {
  s.addon.world.set("instance", true);
  s.addon.eval('__wfgWorld.blackout({ "all" }) __wfgWorld.secretGeometry("strict")');
  s.hidden = true;
  return true;
}

// Targets a hostile mob, or clears the target when there is one.
function toggleTarget(s) {
  if (s.facts.target) s.addon.world.removeUnit("target");
  else s.addon.world.setUnit("target", { name: "TEST-ONLY Wander Mob", hp: 640, maxhp: 800, reaction: 2, level: 60 });
  return true;
}

// Another profile of the account's to switch to.
function pickProfile(s, random) {
  const others = s.facts.profiles.filter((name) => name !== s.facts.profile);
  return others.length ? { name: pickOne(random, others) } : null;
}

// Another screen size.
function pickScreen(s, random) {
  return { size: pickOne(random, SCREENS.filter((size) => size.join("x") !== s.screen.join("x"))) };
}

// The screen changes size, and the client says so.
function resize(s, a) {
  s.screen = a.size;
  s.addon.eval(`__wfgStub.setScreen(${a.size[0]}, ${a.size[1]})`);
  s.addon.fire("DISPLAY_SIZE_CHANGED");
  return true;
}

// Walks up to the mailbox, or away from it.
function toggleMailbox(s) {
  if (s.places.mail) s.addon.world.closeMailWindow();
  else s.addon.world.openMailbox();
  s.places.mail = !s.places.mail;
  return true;
}

// Walks up to the auction house, or away from it.
function toggleAuction(s) {
  if (s.places.ah) s.addon.world.closeAuctionHouse();
  else s.addon.world.openAuctionHouse();
  s.places.ah = !s.places.ah;
  return true;
}

// The false alarms (FALSE_ALARMS_FILE): { error, reason } each, an error text a walk found that no player can meet.
export function falseAlarms() {
  const file = path.join(root, FALSE_ALARMS_FILE);
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : [];
}

// An error text as a pattern that lets its digits vary (line numbers, counts), anchored, in the shape expectErrors
// takes (scripts/lib/error-guard.mjs), so a saved case or a false alarm outlives an edit higher up its file.
export function digitsPattern(text) {
  const escaped = String(text).replace(/[\\^$.*+?()[\]{}|/-]/g, "\\$&").replace(/\d+/g, "\\d+");
  return new RegExp(`^${escaped}$`);
}

// Lua that forgets the entries whose text is in the set __wanderDrop names: from ns.errors, what ns.ClearErrors forgot
// (the harness keeps them in __wfgCleared) and the rule breaks the harness recorded.
const DROP_LUA = `for _, list in ipairs({ ns.errors, __wfgCleared or {}, __wfgStub.violations or {} }) do
  for i = #list, 1, -1 do if __wanderDrop[list[i].text] then table.remove(list, i) end end
end`;

// The errors a client holds that no false alarm names. Those a false alarm names are taken off the client, so the
// suite's error guard, which knows no false alarm, does not judge them either.
function findings(addon, alarms) {
  // Whether a false alarm names this entry.
  const named = (e) => alarms.some((a) => digitsPattern(a.error).test(e.text));
  const all = caught(addon);
  const drop = all.filter(named).map((e) => `[${luaString(e.text)}] = true`);
  if (drop.length) addon.eval(`__wanderDrop = { ${drop.join(", ")} }\n${DROP_LUA}`);
  return all.filter((e) => !named(e));
}

// What this step left: the findings of the client in use and of any it retired. A retired client found clean is let go.
function judgeStep(s, alarms) {
  const found = [...s.retired, s.addon].flatMap((addon) => findings(addon, alarms));
  if (!found.length) for (const old of s.retired.splice(0)) untrack(old);
  return found;
}

// Lets a client go: the suite's error guard no longer judges it, and its memory can be freed.
function untrack(addon) {
  const at = createdAddons.indexOf(addon);
  if (at >= 0) createdAddons.splice(at, 1);
}

// Takes one step: "skipped" when its condition fails or its target is gone, else the findings it left (none: clean).
// An error thrown out of the addon into the test is a finding too. A step that asked the client to reload gets one.
function act(s, step, alarms) {
  const move = MOVES[step.move];
  if (!move || !move.when(s)) return "skipped";
  let done;
  try {
    done = move.run(s, step.args);
    if (done && s.addon.eval("return __wfgWorld.reloads or 0") > 0) reload(s);
  } catch (e) {
    return [{ text: `thrown: ${String(e?.message ?? e).split("\n")[0]}`, count: 1, stack: String(e?.stack ?? "") }];
  }
  return done ? judgeStep(s, alarms) : "skipped";
}

// After a step that ran: the facts again, and the pages the options window lists (once it has been opened).
function afterStep(s) {
  readFacts(s);
  if (s.facts.options && !s.pages) s.pages = Object.values(s.addon.eval("local o = {} for i, p in ipairs(ns.Options.NavOrder()) do o[i] = p.key end return o"));
}

// Picks the next step: a move whose condition holds (and that the walk does not leave out), by weight, with its args;
// null when none has anything to act on.
function nextStep(s, random, without) {
  for (let tries = 0; tries < 20; tries++) {
    const open = Object.entries(MOVES).filter(([name, m]) => !without.includes(name) && m.when(s));
    let roll = random() * open.reduce((sum, [, m]) => sum + m.weight, 0);
    const [name, move] = open.find(([, m]) => (roll -= m.weight) < 0) ?? open[open.length - 1];
    const args = move.pick(s, random);
    if (args) return { move: name, args };
  }
  return null;
}

// Ends a session: every client it made is let go unless keep (the suite's guard then judges them).
function endSession(s, keep) {
  if (keep) return;
  for (const old of s.retired) untrack(old);
  untrack(s.addon);
}

// Takes steps from next() until it gives none, `limit` have been tried or one fails: { steps (those that ran),
// failure? { at, errors } }.
function takeSteps(s, next, limit) {
  const ran = [];
  for (let i = 0, step; i < limit && (step = next(i)); i++) {
    const found = act(s, step, s.alarms);
    if (found !== "skipped") ran.push(step);
    if (found !== "skipped" && found.length) return { steps: ran, failure: { at: ran.length, errors: found } };
    if (found !== "skipped") afterStep(s);
  }
  return { steps: ran };
}

// A walk of up to `steps` steps from a seed: { seed, client, locale, steps (those taken), failure? { at, errors } }.
// without names moves the walk never takes (to look past a known bug). keep leaves every client the walk made to the
// suite's error guard; without it they are let go.
export function walk({ seed, steps = 100, keep = false, without = [], ...options }) {
  const random = randomFrom(seed);
  const s = startSession(options);
  const record = takeSteps(s, () => nextStep(s, random, without), steps);
  endSession(s, keep);
  return { seed, ...s.start, ...record };
}

// Replays a list of steps on a new session: { client, locale, steps (those that ran), failure? } as walk gives it.
export function replay({ steps, keep = false, ...options }) {
  const s = startSession(options);
  const record = takeSteps(s, (i) => steps[i], steps.length);
  endSession(s, keep);
  return { ...s.start, ...record };
}

// Splits a list into n runs of near-equal length.
function chunks(list, n) {
  const size = Math.ceil(list.length / n);
  const out = [];
  for (let at = 0; at < list.length; at += size) out.push(list.slice(at, at + size));
  return out;
}

// One round of delta debugging: the first complement of a chunk that still fails (what fails returns), else null.
function dropChunk(list, n, fails) {
  const parts = chunks(list, n);
  for (let i = 0; i < parts.length; i++) {
    const kept = fails(parts.filter((_, j) => j !== i).flat());
    if (kept) return kept;
  }
  return null;
}

// Shrinks a failing list of steps to one where no single step, and no pair of steps, can go: delta debugging, then
// one at a time, then two at a time (a door opened and shut again only goes as a pair) while the list is short.
// fails(candidate) replays a candidate and returns the steps that ran up to the failure when it still fails the same
// way, else null; it is called at most `budget` times. Returns the smallest failing list found.
export function shrink(list, fails, budget = 150) {
  let tries = 0;
  // fails, counted against the budget: null once the budget is spent.
  const counted = (candidate) => (tries++ < budget ? fails(candidate) : null);
  const spent = () => tries >= budget;
  return polish(halve(list, counted, spent), counted, spent);
}

// Delta debugging: drops ever smaller runs of steps while the rest still fails.
function halve(list, fails, spent) {
  let cur = list, n = 2;
  while (cur.length >= 2 && !spent()) {
    const kept = dropChunk(cur, Math.min(n, cur.length), fails);
    if (kept) [cur, n] = [kept, Math.max(n - 1, 2)];
    else if (n >= cur.length) break;
    else n = Math.min(n * 2, cur.length);
  }
  return cur;
}

// Drops single steps, then pairs, until neither takes another step out.
function polish(list, fails, spent) {
  let cur = list, before;
  do {
    before = cur.length;
    cur = dropPairs(dropOneByOne(cur, fails), fails);
  } while (cur.length < before && !spent());
  return cur;
}

// Takes single steps out, from the end, while the list still fails without them.
function dropOneByOne(list, fails) {
  let cur = list;
  for (let i = cur.length - 1; i >= 0; i--) {
    const kept = cur.length > 1 ? fails(cur.filter((_, j) => j !== i)) : null;
    if (kept) [cur, i] = [kept, Math.min(i, kept.length)];
  }
  return cur;
}

// The most steps a list may have for dropPairs to try every pair (66 replays at most).
export const PAIRS_UP_TO = 12;

// Takes the first pair of steps out whose going together leaves the list still failing; the list as it was if none.
function dropPairs(list, fails) {
  if (list.length > PAIRS_UP_TO) return list;
  for (let i = list.length - 1; i > 0; i--) {
    for (let j = i - 1; j >= 0; j--) {
      const kept = list.length > 2 ? fails(list.filter((_, k) => k !== i && k !== j)) : null;
      if (kept) return kept;
    }
  }
  return list;
}

// Whether two findings lists share an error (digits may differ).
const sameFailure = (a, b) => a.some((x) => b.some((y) => digitsPattern(x.text).test(y.text)));

// Shrinks a failed walk: the fewest steps that still fail with one of its errors, as { steps, errors, replays, shrunk }.
// When the shrunk steps do not fail that way again on a last replay (a failure that hangs on something no step
// records), the walk's own steps and errors come back with shrunk false.
export function shrinkWalk(record, { budget = 150, account, env } = {}) {
  const r = replayer(record, account, env);
  const last = r.run(shrink(record.steps, r.fails, budget));
  const kept = r.same(last) ? last : record;
  return { steps: kept.steps, errors: kept.failure.errors.map((e) => e.text), replays: r.count, shrunk: kept === last };
}

// Replays for a failed walk, counted: run(steps) on the walk's client, same(run) whether it failed as the walk did, and
// fails(candidate), the shrinker's test, the steps that ran when it failed that way, else null.
function replayer(record, account, env) {
  const r = { count: 0 };
  // The three, in that order.
  r.run = (steps) => ++r.count && replay({ steps, client: record.client, locale: record.locale, account, env });
  r.same = (run) => Boolean(run.failure) && sameFailure(record.failure.errors, run.failure.errors);
  r.fails = (candidate) => [r.run(candidate)].map((run) => (r.same(run) ? run.steps : null))[0];
  return r;
}

// A step as one line for a person: what the player did.
export function describe(step) {
  const a = step.args ?? {};
  const words = { page: `show the ${a.page} page`, row: `flip "${a.caption}" on ${a.page}${a.n > 1 ? ` (#${a.n})` : ""}`, window: `/vg ${a.words}`,
    drag: `drag ${a.key} to ${a.x}, ${a.y} of the screen`, wait: `wait ${a.seconds} s`, language: `reload in ${a.locale}`,
    profile: `/vg profile ${a.name}`, screen: `screen ${a.size?.join("x")}` };
  return words[step.move] ?? step.move;
}
