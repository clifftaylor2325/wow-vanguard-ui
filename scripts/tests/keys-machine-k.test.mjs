// keys-machine-k (H63 wave 7, lot k): key setup's Ready step and Apply, and the Your keys card's put-back questions,
// as state machines in the TEST-ONLY headless client. Each state of the window is crossed with what can happen while
// it is open; for every cell, no error and no blocked call, and after Apply (or a question's Yes) the game's key
// bindings and action buttons changed exactly as the list on screen said at the click, or the window said plainly
// that the list changed (or why it changed nothing), changed nothing, and the next Apply does what the new list says.
//
// Client rules the cells rely on, from Blizzard's source (WoW Forever, /home/user/blizz/forever/Interface):
// - the game's own key binding window rebinds a key with SetBinding(key, action) and then
//   SaveBindings(GetCurrentBindingSet()) (AddOns/Blizzard_Settings_Shared/Blizzard_Keybindings.lua,
//   KeybindListener:SetBinding and the save at :144);
// - "Character Specific Keybindings" switches sets as SaveBindings(Account), LoadBindings(Character),
//   SaveBindings(Character), and back as LoadBindings(Account), SaveBindings(Account)
//   (AddOns/Blizzard_Settings_Shared/Blizzard_Settings.lua, Settings.SelectCharacterBindings and
//   Settings.SelectAccountBindings).
// Characters, spells and icons here are test-only.

import { describe, expect, it } from "vitest";
import { CLICK_LUA, chatHas, loggedIn } from "./helpers.mjs";

// TEST-ONLY spells a level-12 warrior knows, with their icons: [id, name]. Retaliation (20230) starts unlearned.
const WARRIOR_SPELLS = [[78, "Heroic Strike"], [772, "Rend"], [7384, "Overpower"], [6343, "Thunder Clap"],
  [7386, "Sunder Armor"], [72, "Shield Bash"], [1715, "Hamstring"], [2687, "Bloodrage"], [100, "Charge"],
  [6673, "Battle Shout"], [2457, "Battle Stance"], [71, "Defensive Stance"]];

// TEST-ONLY Lua: picks a choice row's value as a player would; snapshots every key and button; and reads the writes
// the list on screen was drawn from (the wizard's live plan), keyed as the snapshot is.
const MACHINE_LUA = `
  function __choose(row, value)
    if row.dropdown then row.dropdown.set(value) return end
    for _, seg in ipairs(row.segments) do if seg.value == value then seg.__scripts.OnClick(seg) end end
  end
  function __snap()
    local binds, slots = {}, {}
    for command, keys in pairs(__wfgWorld.bindings) do for _, k in ipairs(keys) do binds[k] = command end end
    for slot = 1, 120 do local t, id = GetActionInfo(slot) slots["s" .. slot] = t and (t .. ":" .. tostring(id)) or "none" end
    return { binds = binds, slots = slots, set = GetCurrentBindingSet() }
  end
  function __listed()
    local KA, binds, slots, n = ns.KeybindsApply, {}, {}, 0
    for _, row in ipairs(ns.KeybindsWizard.state.live or {}) do
      if KA.WRITES[row.kind] then
        n = n + 1
        binds[row.key] = row.command
        if row.kind == "move" then slots["s" .. row.to] = "spell:" .. row.moved end
        if row.kind == "move" or row.kind == "place" then slots["s" .. row.slot] = "spell:" .. row.spell end
      end
    end
    return { binds = binds, slots = slots, n = n }
  end
`;

// A logged-in level-12 warrior with Battle and Defensive Stance on the stance bar, past the learner's settling time.
function warrior(extra = "") {
  const addon = loggedIn(CLICK_LUA + MACHINE_LUA + extra);
  addon.eval('__wfgWorld.setUnit("player", { name = "Brakk", class = "WARRIOR", className = "Warrior", level = 12 })');
  for (const [id, name] of WARRIOR_SPELLS) addon.world.learn(id, { name, icon: `TEST-ONLY-${id}`, rank: id === 78 ? 1 : undefined });
  addon.eval('__wfgWorld.setStances({ { spellID = 2457, icon = "TEST-ONLY-BS" }, { spellID = 71, icon = "TEST-ONLY-DS" } })');
  addon.advance(4);
  addon.clearChat();
  return addon;
}

// Runs the Your keys card's row with this caption, as its button does.
const cardButton = (addon, caption) => addon.eval(`for _, p in ipairs(ns.Options.PAGES) do if p.key == "actionbars" then
  for _, r in ipairs(p.rows()) do if r[2] == "${caption}" then r[3]() return true end end end end return false`);

// The window: shown and its step.
const win = (addon) => addon.eval("local f = Vanguard_KeysWizard return { shown = f:IsShown(), step = ns.KeybindsWizard.state.step }");

// Step 3's shown rows: a change as "[x] text" or "[ ] text", a key that stays as its text.
const ready = (addon) => addon.eval(`local s = Vanguard_KeysWizard.steps.ready local out = {}
  for _, r in ipairs(s.pools.check) do if r:IsShown() then out[#out + 1] = (r.get() and "[x] " or "[ ] ") .. r.label:GetText() end end
  return out`);

// Clicks the tick box of every shown step 3 row whose text matches a Lua pattern, as a player would.
const untick = (addon, pattern) => addon.eval(`for _, r in ipairs(Vanguard_KeysWizard.steps.ready.pools.check) do
  if r:IsShown() and r.label:GetText():find(${JSON.stringify(pattern)}) then r.__scripts.OnClick(r) end end`);

// The entries of `after` that differ from `before` (a key gone reads "").
function changed(before, after) {
  const out = {};
  for (const k of new Set([...Object.keys(before), ...Object.keys(after)])) if ((before[k] ?? "") !== (after[k] ?? "")) out[k] = after[k] ?? "";
  return out;
}

// What the list's writes change from `before`: each listed key to its command, each listed button to its spell.
function listedChange(before, listed) {
  return { binds: changed(before.binds, { ...before.binds, ...listed.binds }), slots: changed(before.slots, { ...before.slots, ...listed.slots }) };
}


// The keys and buttons that differ between two snapshots.
const didChange = (before, after) => ({ binds: changed(before.binds, after.binds), slots: changed(before.slots, after.slots) });

// Presses Apply on step 3 and judges it against the list on screen: applied (closed, and the keys and buttons
// changed exactly as listed), "relisted" or "blocked" (open, nothing changed, and chat said why). Answers the outcome.
function pressApply(addon, label) {
  const before = addon.eval("return __snap()"), listed = addon.eval("return __listed()");
  expect(ready(addon).filter((r) => r.startsWith("[x]")).length, `${label}: a ticked box for every write`).toBe(listed.n);
  addon.clearChat();
  addon.eval('__click("Apply")');
  const did = didChange(before, addon.eval("return __snap()")), w = win(addon);
  const want = w.shown ? [{ binds: {}, slots: {} }, true] : [listedChange(before, listed), true];
  expect([did, w.shown ? addon.chat().length > 0 : true], `${label}: Apply changed exactly what the list showed, or nothing and said why`).toEqual(want);
  if (!w.shown) return "applied";
  return w.step === 3 ? "relisted" : "blocked";
}

// Applies until the window closes or says why it can't (at most twice: the first Apply may find the list changed).
function applyThrough(addon, label) {
  const first = pressApply(addon, label);
  if (first !== "relisted" || chatHas(addon, /Nothing is ticked/)) return first;
  return pressApply(addon, `${label}, again`);
}

// What can happen while the window is open, as the game or the player does it: Lua to run, then seconds to wait.
const EVENTS = {
  nothing: { lua: "" },
  fight: { lua: "__wfgWorld.combat(true) __wfgWorld.combat(false)", what: "a fight starts and ends" },
  rebind: { lua: 'SetBinding("F", "TOGGLEBACKPACK") SaveBindings(GetCurrentBindingSet())', what: "a listed key rebound in the game's key bindings" },
  otherKey: { lua: 'SetBinding("Q", "TOGGLEBACKPACK") SaveBindings(GetCurrentBindingSet())', what: "a key the list leaves alone rebound" },
  toChar: { lua: "SaveBindings(1) LoadBindings(2) SaveBindings(2)", what: "the key set switched to this character's own" },
  toCharAndBack: { lua: "SaveBindings(1) LoadBindings(2) SaveBindings(2) LoadBindings(1) SaveBindings(1)", what: "the key set switched to the character's and back" },
  learned: { lua: '__wfgWorld.learn(20230, { name = "Retaliation", icon = "TEST-ONLY-20230" }) __wfgStub.fire("LEARNED_SPELL_IN_SKILL_LINE", 20230, 1, false)', wait: 2, what: "a spell learned at a trainer" },
  unlearned: { lua: "for i = #__wfgWorld.book, 1, -1 do if __wfgWorld.book[i].id == 1715 then table.remove(__wfgWorld.book, i) end end __wfgStub.fire('SPELLS_CHANGED')", what: "a listed spell unlearned" },
  filled: { lua: '__wfgWorld.setAction(63, { type = "macro", id = 3 })', what: "a listed button filled with a macro" },
  spareFilled: { lua: '__wfgWorld.setAction(53, { type = "macro", id = 3 })', what: "the spare button on bar 3 filled with a macro" },
  cleared: { lua: "__wfgWorld.setAction(62, nil)", what: "a button the list uses cleared" },
  barOff: { lua: 'ns.GetModule("ActionBars").settings.bars[3].enabled = false', what: "bar 3 switched off in the settings" },
};

// The states the window can be in when something happens, with the events crossed with each (picked by risk; the
// rest are in the hunt's matrix.leftOut).
const STATES = {
  "Ready, every change ticked": { events: Object.keys(EVENTS).filter((id) => !["otherKey", "toCharAndBack", "cleared"].includes(id)) },
  "Ready, one change unticked so another key moves its spell": {
    setup: "__wfgWorld.setAction(62, { type = 'spell', id = 72 })", untick: "^F: ",
    events: ["fight", "rebind", "toChar", "unlearned", "cleared"],
  },
  "Ready, a spell on F's button moves to bar 3": {
    setup: "__wfgWorld.setAction(61, { type = 'spell', id = 772 })", events: ["spareFilled"],
  },
  "Ready, key 1 unticked on one stance page while it does something else": {
    setup: 'SetBinding("1", "TOGGLEBACKPACK") SaveBindings(1)', untick: "^1 in Battle Stance", events: ["fight", "toChar"],
  },
  "Ready, All my characters picked": { scope: "all", events: ["toChar"] },
  "Here's what changes (step 2), then Next": { preview: true, events: ["rebind"] },
};

// Opens key setup in a state: on step 2, or on Ready with a change unticked or All my characters picked.
function openIn(addon, state) {
  addon.eval(state.setup || "");
  expect(cardButton(addon, "Set up keys")).toBe(true);
  addon.eval(state.preview ? '__click("Show me")' : '__click("Show me") __click("Next")');
  if (state.untick) untick(addon, state.untick);
  if (state.scope) addon.eval(`__choose(Vanguard_KeysWizard.steps.ready.scope, "${state.scope}")`);
}

// One cell: the state, the event while the window is open, then Apply until it is done or says why it can't.
function runCell(stateName, state, event) {
  const addon = warrior();
  openIn(addon, state);
  addon.eval(event.lua);
  if (event.wait) addon.advance(event.wait);
  if (state.preview) addon.eval('__click("Next")');
  expect(win(addon), "the window is on Ready").toMatchObject({ shown: true, step: 3 });
  expect(["applied", "blocked"], "Apply ends applied, or says why it can't").toContain(applyThrough(addon, `${stateName} × ${event.what || "nothing"}`));
}

describe("keys machine (lot k): Apply changes exactly what the list showed", () => {
  for (const [stateName, state] of Object.entries(STATES)) {
    for (const id of state.events) it(`${stateName} × ${EVENTS[id].what || id}`, () => runCell(stateName, state, EVENTS[id]));
  }
});

// What key setup's record says each key it set did before ("" for nothing), in the key set it was set in.
const recorded = (addon) => addon.eval("local rec = VanguardDB.keyRestore or VanguardCharDB.keyRestore or { keys = {} } local out = {} for k, r in pairs(rec.keys) do out[k] = r.before or '' end return out");

// A Lua expression for the Your keys card's cap of a key.
const cardCap = (key) => `(function() for _, w in ipairs(__wfgStub.frames) do if w.key == "${key}" and w.entry ~= nil and w:IsVisible() then return w end end end)()`;

// The card's questions: right-click F, or Put everything back (`all`: it names every recorded key).
const QUESTIONS = {
  "Put back what F did": { ask: `local w = ${cardCap("F")} w.__scripts.OnClick(w, "RightButton")` },
  "Put back every key": { all: true },
};

// What can happen while a question is open, as Lua.
const QUESTION_EVENTS = {
  "nothing": "",
  "a fight starts, Yes in it": "__wfgWorld.combat(true)",
  "the key rebound in the game's key bindings": 'SetBinding("F", "TOGGLEBACKPACK") SaveBindings(GetCurrentBindingSet())',
  "the key set switched to the account's": "LoadBindings(1) SaveBindings(1)",
};

// The question cells cut for run time (Put back every key shares PutBack's record path with Put back what F did).
const QUESTION_CELLS = { "Put back what F did": Object.keys(QUESTION_EVENTS).filter((e) => e !== "nothing"), "Put back every key": ["the key set switched to the account's"] };

// What chat must say after the Yes, for the events that leave a key as it is: one the player rebound since stays as
// they set it, and a key Vanguard set in the other key set is not put back (the key set in use is not changed).
const QUESTION_SAYS = { "the key rebound in the game's key bindings": /Changed since, so left as you set them: F/, "the key set switched to the account's": /other key set/ };

// Applies key setup, opens the Your keys card and asks the question; answers the keys it names, with what each did.
function askAfterApply(addon, q) {
  addon.eval('__click("Show me") __click("Next") __click("Apply")');
  addon.eval('ns.Options.Show("actionbars") ns.Options.ShowTab("Your keys")');
  const rec = recorded(addon);
  if (q.all) cardButton(addon, "Put everything back"); else addon.eval(q.ask);
  return q.all ? rec : { F: rec.F };
}

// The key stays as it was and chat says why.
function expectStays(addon, event, moved) {
  expect([chatHas(addon, QUESTION_SAYS[event]), moved], "it stays as it was, and chat says why").toEqual([true, {}]);
}

// One question cell: Yes after the event changes only the keys the question named, each back to what it did or
// left with a chat line saying why.
function runQuestion(q, event) {
  const addon = warrior();
  cardButton(addon, "Set up keys");
  const named = askAfterApply(addon, q);
  addon.eval(QUESTION_EVENTS[event]);
  const mid = addon.eval("return __snap()");
  addon.clearChat(); addon.eval('__click("Put back")');
  const after = addon.eval("return __snap()"), said = chatHas(addon, /can't change in a fight|other key set|refused|Changed since/);
  expect(Object.keys(changed(mid.binds, after.binds)).filter((k) => !(k in named)), "only the keys the question named change").toEqual([]);
  expect(Object.entries(named).filter(([k, was]) => (after.binds[k] ?? "") !== was && !said), "each goes back, or chat says why not").toEqual([]);
  if (QUESTION_SAYS[event]) expectStays(addon, event, changed(mid.binds, after.binds));
}

describe("keys machine (lot k): a put-back's Yes acts on the keys the question named", () => {
  for (const [name, q] of Object.entries(QUESTIONS)) {
    for (const e of QUESTION_CELLS[name]) it(`${name} × ${e}`, () => runQuestion(q, e));
  }
});

// A trainer teaches a spell: the learned event, then the frames after it.
function learnSpell(addon, id, name, extra = "") {
  addon.eval(`__wfgWorld.learn(${id}, { name = "${name}", icon = "TEST-ONLY-${id}"${extra} }) __wfgStub.fire("LEARNED_SPELL_IN_SKILL_LINE", ${id}, 1, false)`);
  addon.advance(2);
}

const QUESTION = "Want Vanguard to put your new spells on keys? It won't ask again: you can set up keys any time from Action bars, Your keys.";
const answerQuestion = 'Vanguard_Question.confirm.__scripts.OnClick(Vanguard_Question.confirm)';

// A spell learned while key setup is open on Ready: the question is not asked over it.
function learnedOverOpenSetup() {
  const addon = warrior();
  cardButton(addon, "Set up keys");
  addon.eval('__click("Show me") __click("Next")');
  learnSpell(addon, 20230, "Retaliation");
  expect([addon.texts(QUESTION).length, win(addon)]).toEqual([0, { shown: true, step: 3 }]);
}

// The question up first, then key setup opened and taken to Ready with F unticked, then the question answered Yes.
function questionThenOpenSetup() {
  const addon = warrior();
  learnSpell(addon, 20230, "Retaliation");
  expect(addon.texts(QUESTION).length, "asked").toBe(1);
  cardButton(addon, "Set up keys");
  addon.eval('__click("Show me") __click("Next")');
  untick(addon, "^F: ");
  const before = ready(addon);
  addon.eval(answerQuestion);
  expect([win(addon), ready(addon), addon.eval("return ns.KeybindsWizard.state.placeNew")]).toEqual([{ shown: true, step: 3 }, before, true]);
}

// The question's Yes with no window open opens key setup on step 1.
function questionYesOpens() {
  const addon = warrior();
  learnSpell(addon, 20230, "Retaliation");
  addon.eval(answerQuestion);
  expect(win(addon)).toEqual({ shown: true, step: 1 });
}

describe("H63-7-2: the learner's question and an open key setup", () => {
  it("a spell learned while key setup is open does not ask the question over it", learnedOverOpenSetup);
  it("the question up first, key setup then opened to Ready: its Set up keys keeps the step and the unticks", questionThenOpenSetup);
  it("the question's Yes with no window open still opens key setup", questionYesOpens);
});

const TICK_PLACE_NEW = "local box = Vanguard_KeysWizard.steps.ready.placeNew if not box.get() then box.__scripts.OnClick(box) end";

// H63-7-1: a spell learned while Ready is open. The first Apply changes nothing and says so; the list then holds it.
function learnedWhileReady() {
  const addon = warrior();
  cardButton(addon, "Set up keys");
  addon.eval(`__click("Show me") __click("Next") ${TICK_PLACE_NEW}`);
  learnSpell(addon, 20230, "Retaliation");
  expect(pressApply(addon, "learned"), "Apply relists").toBe("relisted");
  expect(chatHas(addon, /bars or keys changed/)).toBe(true);
  expect(ready(addon), "the new spell is listed ticked").toContain("[x] X: Retaliation added to your bar");
  expect(pressApply(addon, "again")).toBe("applied");
  expect(addon.eval('return { GetBindingAction("X"), (select(2, GetActionInfo(64))) }')).toEqual(["MULTIACTIONBAR1BUTTON4", 20230]);
}

// H63-7-1: a new rank learned while Ready is open (the box unticked): Apply puts the top rank, never the old one.
function rankWhileReady() {
  const addon = warrior();
  cardButton(addon, "Set up keys");
  addon.eval('__click("Show me") __click("Next")');
  learnSpell(addon, 284, "Heroic Strike", ", rank = 2");
  expect(applyThrough(addon, "rank")).toBe("applied");
  const held = addon.eval("local out = {} for s = 1, 120 do local _, id = GetActionInfo(s) if id == 78 then out[#out + 1] = s end end return #out");
  expect(held, "no button holds rank 1 with rank 2 known").toBe(0);
}

describe("H63-7-1: a spell trained while Ready is open (decide: Apply notices the list is out of date)", () => {
  it("a spell learned: Apply relists with it ticked, the next Apply binds it", learnedWhileReady);
  it("a rank learned: Apply relists and puts the top rank", rankWhileReady);
});

// H63-7-R4: Place new spells already on, a second run listing a spell the learner had not placed, its change
// unticked, another spell learned: the learner does not make the change behind the open list.
function learnerStandsBack() {
  const addon = warrior();
  cardButton(addon, "Set up keys");
  addon.eval(`__click("Show me") __click("Next") ${TICK_PLACE_NEW} __click("Apply") ns.KeybindsLearn.SetOn(false)`);
  learnSpell(addon, 20230, "Retaliation");
  addon.eval("ns.KeybindsLearn.SetOn(true)");
  cardButton(addon, "Set up keys");
  addon.eval('__click("Show me") __click("Next")');
  untick(addon, "^X: "); learnSpell(addon, 845, "Cleave");
  expect(addon.eval('return { GetBindingAction("X"), GetActionInfo(64) == nil }'), "X stays as the list shows it").toEqual(["", true]);
}

// Place new spells on, Retaliation not yet placed, key setup on Ready with its change unticked.
function openWithRetaliationUnticked() {
  const addon = warrior();
  cardButton(addon, "Set up keys");
  addon.eval(`__click("Show me") __click("Next") ${TICK_PLACE_NEW} __click("Apply") ns.KeybindsLearn.SetOn(false)`);
  learnSpell(addon, 20230, "Retaliation");
  addon.eval("ns.KeybindsLearn.SetOn(true)");
  cardButton(addon, "Set up keys");
  addon.eval('__click("Show me") __click("Next")');
  untick(addon, "^X: ");
  return addon;
}

// H63-CR2-1: the window stepped aside for a fight is still the open list: the question's Yes in that fight ticks its
// box, and the window comes back on its step with its unticks, not on step 1.
function standsBackAcrossFight() {
  const addon = warrior();
  learnSpell(addon, 20230, "Retaliation");
  cardButton(addon, "Set up keys");
  addon.eval('__click("Show me") __click("Next")');
  untick(addon, "^F: ");
  const before = ready(addon);
  addon.eval(`__wfgWorld.combat(true) ${answerQuestion} __wfgWorld.combat(false)`);
  addon.advance(2);
  expect([win(addon), ready(addon), addon.eval("return ns.KeybindsWizard.state.placeNew")]).toEqual([{ shown: true, step: 3 }, before, true]);
}

// H63-CR2-2: closed without Apply, the look the learner stood back from runs at once (the unticks went with the list).
function closingRunsTheLook() {
  const addon = openWithRetaliationUnticked();
  learnSpell(addon, 845, "Cleave");
  addon.eval('__click("Not now")');
  addon.advance(2);
  expect(addon.eval('return { GetBindingAction("X"), (select(2, GetActionInfo(64))) }'), "Retaliation placed without another spell").toEqual(["MULTIACTIONBAR1BUTTON4", 20230]);
}

describe("H63-7-R4: the learner stands back while key setup is shown", () => {
  it("a spell learned over an open list does not make a change the player unticked", learnerStandsBack);
  it("a list stepped aside for a fight still counts as open (H63-CR2-1)", standsBackAcrossFight);
  it("closing without Apply runs the look it stood back from (H63-CR2-2)", closingRunsTheLook);
});

// H63-7-R1: key 1 does something else and its change is unticked on every page; a page that only becomes a change
// later (a macro dragged off its button) stays unticked when the list is made again, and Apply leaves key 1 alone.
function keyOneStaysUnticked() {
  const addon = warrior();
  addon.eval('SetBinding("1", "TOGGLEBACKPACK") SaveBindings(1) __wfgWorld.setAction(85, { type = "macro", id = 3 })');
  cardButton(addon, "Set up keys");
  addon.eval('__click("Show me") __click("Next")');
  untick(addon, "^1 in Battle Stance");
  addon.eval("__wfgWorld.setAction(85, nil)");
  expect(pressApply(addon, "R1 macro"), "Apply relists").toBe("relisted");
  expect(ready(addon).filter((r) => /^\[x\] 1 in /.test(r)), "no key 1 row comes back ticked").toEqual([]);
  expect(applyThrough(addon, "R1 then")).toBe("applied");
  expect(addon.eval('return GetBindingAction("1")')).toBe("TOGGLEBACKPACK");
}

// H63-7-R1: the same through a stance learned while Ready is open and a fight's end.
function keyOneStaysUntickedForNewStance() {
  const addon = warrior();
  addon.eval('SetBinding("1", "TOGGLEBACKPACK") SaveBindings(1)');
  cardButton(addon, "Set up keys");
  addon.eval('__click("Show me") __click("Next")'); untick(addon, "^1 in Battle Stance");
  addon.eval('__wfgWorld.setStances({ { spellID = 2457, icon = "a" }, { spellID = 71, icon = "b" }, { spellID = 2458, icon = "c" } })');
  learnSpell(addon, 2458, "Berserker Stance");
  addon.eval("__wfgWorld.combat(true) __wfgWorld.combat(false)");
  expect(ready(addon).filter((r) => /^\[x\] 1 in /.test(r)).length, "no key 1 row is ticked").toBe(0);
  expect(applyThrough(addon, "R1 stance")).toBe("applied");
  expect(addon.eval('return GetBindingAction("1")')).toBe("TOGGLEBACKPACK");
}

describe("H63-7-R1: an unticked key stays unticked when the list is made again", () => {
  it("a page whose row became a change later (a macro removed)", keyOneStaysUnticked);
  it("a stance page learned while Ready is open", keyOneStaysUntickedForNewStance);
});

// H63-7-R2: the question's Yes in a fight is staged in the saved file, and the window opens when the fight ends.
function yesInFightIsStaged() {
  const addon = warrior();
  learnSpell(addon, 20230, "Retaliation");
  addon.eval(`__wfgWorld.combat(true) ${answerQuestion}`);
  expect(addon.eval("return VanguardCharDB.keysOffer"), "staged for the next login").toBe(true);
  addon.eval("__wfgWorld.combat(false)");
  addon.advance(1);
  expect([win(addon).shown, addon.eval("return VanguardCharDB.keysOffer")], "opened, nothing left staged").toEqual([true, false]);
}

describe("H63-7-R2: Set up keys answered in a fight", () => {
  it("is staged in keysOffer until the window opens", yesInFightIsStaged);
});
