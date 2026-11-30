// keys-machine-c (H63 wave 7, lot c): the Click casting page's questions and its spell picker as state machines,
// crossed with what can happen while one is open, in the TEST-ONLY headless client (scripts/lib/lua-harness.mjs).
//
// The property, for every cell: no error and no blocked call (the harness fails a test on either), and after the
// answer (and the fight's end, when it came in one) the saved lists are exactly what the question named done to the
// lists as they stood at the click, or, when the list shown changed under the question, both lists are as they were
// and chat says "Ask again"; the first frame click casting holds (a unit frame: the switch for them is on) carries the
// list shown in its attributes and hover keys, or none of Vanguard's while the game's click bindings are in use.
//
// Client rules the cells rely on, from Blizzard's source:
// - A talent group switch can land while a Vanguard question is open: Forever's ClassTalentActiveSpecMixin:ActivateSpec
//   calls C_SpecializationInfo.SetActiveSpecGroup with only the talents window covered
//   (/home/user/blizz/forever/Interface/AddOns/Blizzard_PlayerSpells/Camelot/ClassTalents/Blizzard_ClassTalentsFrame.lua).
// - SetAttribute on a secure frame is refused to addon code in a fight (the harness's standing combat rule,
//   scripts/lib/wow-taint.lua), so a change made in a fight reaches the frames when it ends.

import { expect, it } from "vitest";
import { CLICK_LUA, GAME_CLICKS_LUA, chatHas, loggedIn } from "./helpers.mjs";
import { priestly, widget } from "./clickcast-helpers.mjs";

// TEST-ONLY click casting on the unit frames too (so a tile is registered with the module's login scope) and lists of
// a character on talent groups: Primary holds an own click (Focus on Button 4), a spell on
// Shift + Left and a hover key; Secondary holds one spell click.
const ACCOUNT = "VanguardDB = { profiles = { Default = { ClickCast = { unitFrames = true } } } }";
const SAVED = `${ACCOUNT} VanguardCharDB = { clickcastStamps = { talentGroups = true, menuNoticeTold = true }, clickcastGroup = 1, clickcast = {
  [1] = { { key = "BUTTON4", action = "focus" }, { key = "shift-BUTTON1", action = "spell", value = "Renew", spellID = 139 },
    { key = "SHIFT-Q", action = "spell", value = "Power Word: Shield", spellID = 17 } },
  [2] = { { key = "BUTTON5", action = "spell", value = "TEST-ONLY Smite", spellID = 585 } } } }`;

// TEST-ONLY Lua: a list as sorted "key=action:value:rank" text, the tile's attributes against the list shown, and
// each question's answer as the lists it should leave, from the lists as they stand now.
const MACHINE_LUA = `
  local CC = ns.GetModule("ClickCast")
  function __snap(k)
    local out = {}
    for _, b in ipairs(CC.Bindings(k)) do out[#out + 1] = b.key .. "=" .. b.action .. ":" .. tostring(b.value) .. ":" .. tostring(b.rank) end
    table.sort(out)
    return table.concat(out, ";")
  end
  local TYPES = { spell = "spell", macro = "macro", target = "target", menu = "togglemenu", focus = "focus", assist = "assist" }
  local PREFIXES = { "", "shift-", "ctrl-", "alt-", "ctrl-shift-", "alt-shift-", "alt-ctrl-", "alt-ctrl-shift-" }
  local function wanted()
    local want, keys = {}, {}
    if CC.UsesGame() then return want, keys end
    for i, b in ipairs(CC.Bindings()) do
      local p, n = CC.MouseParts(b.key)
      if p then want[p .. "type" .. n] = TYPES[b.action] else want["*type-vg" .. i], keys[i] = TYPES[b.action], b.key end
    end
    return want, keys
  end
  function __tileMismatch()
    local f, bad = CC.frames[1], {}
    local want, keys = wanted()
    for _, p in ipairs(PREFIXES) do
      for n = 1, 5 do
        local name = p .. "type" .. n
        if f:GetAttribute(name) ~= want[name] then bad[#bad + 1] = name end
      end
    end
    for i = 1, 12 do
      if f:GetAttribute("*type-vg" .. i) ~= want["*type-vg" .. i] then bad[#bad + 1] = "*type-vg" .. i end
      if f:GetAttribute("vg-key" .. i) ~= keys[i] then bad[#bad + 1] = "vg-key" .. i end
    end
    return table.concat(bad, ",")
  end
  local function replaceIn(k, entries, keepHover)
    local out = {}
    for _, b in ipairs(CC.Bindings(k)) do
      if keepHover and not CC.MouseParts(b.key) then out[#out + 1] = b.key .. "=" .. b.action .. ":" .. tostring(b.value) .. ":" .. tostring(b.rank) end
    end
    for _, e in ipairs(entries) do out[#out + 1] = e end
    table.sort(out)
    return table.concat(out, ";")
  end
  local function resolved(id)
    local out = {}
    for _, b in ipairs(ns.ClickCastPresets.Resolve(id)) do out[#out + 1] = b.key .. "=" .. b.action .. ":" .. tostring(b.value) .. ":nil" end
    return out
  end
  local function withKey(k, key, entry)
    local out = {}
    for _, b in ipairs(CC.Bindings(k)) do
      if b.key ~= key then out[#out + 1] = b.key .. "=" .. b.action .. ":" .. tostring(b.value) .. ":" .. tostring(b.rank) end
    end
    out[#out + 1] = entry
    table.sort(out)
    return table.concat(out, ";")
  end
  __answers = {
    clear = function(k) return k, "" end,
    import = function(k) return k, "BUTTON1=target:nil:nil" end,
    copy = function() return 2, __snap(1) end,
    preset = function(k) return k, replaceIn(k, resolved("other"), true) end,
    undo = function(k) return k, __undoTo end,
    typed = function(k) return k, withKey(k, "shift-BUTTON2", "shift-BUTTON2=spell:Renew:nil") end,
    picker = function(k) return k, withKey(k, "shift-BUTTON2", "shift-BUTTON2=spell:Renew:nil") end,
    guide = function(k) return k, replaceIn(k, resolved("heal"), true) end,
    offer = function(k) return k, withKey(k, "BUTTON3", "BUTTON3=spell:Flash Heal:nil") end,
  }
  local function dump(v)
    if type(v) == "string" then return string.format("%q", v) end
    if type(v) ~= "table" then return tostring(v) end
    local out = {}
    for key, value in pairs(v) do out[#out + 1] = "[" .. dump(key) .. "] = " .. dump(value) end
    return "{ " .. table.concat(out, ", ") .. " }"
  end
  function __charDB() return "VanguardCharDB = " .. dump(VanguardCharDB) end
  function __expected(q, k)
    local lists = { [1] = __snap(1), [2] = __snap(2) }
    local key, text = __answers[q](k)
    lists[key] = text
    return lists
  end
`;

// A logged-in priest on Primary talents with SAVED and the game's default click bindings, on the Click casting page.
// saved replaces the character's saved table (a /reload), and inFight logs in during a fight.
const priest = (saved = SAVED, inFight = false) => {
  const fight = inFight ? " __wfgStub.inCombat = true" : "";
  const addon = priestly(loggedIn(CLICK_LUA + GAME_CLICKS_LUA + MACHINE_LUA + "__wfgWorld.specGroup = 1" + fight, { savedVariables: saved }));
  addon.eval('ns.Options.Show("clickcast")');
  return addon;
};

// The visible picker row whose text reads exactly `text`.
const pickerRow = (addon, text) => widget(addon, `w.item ~= nil and w.chevron ~= nil and w:IsShown() and w.text.__text == "${text}"`);

// The client switches talent group.
const switchGroup = (addon, to, from) => {
  addon.eval(`__wfgWorld.specGroup = ${to}`);
  addon.fire("ACTIVE_TALENT_GROUP_CHANGED", to, from);
};

// The grid cell for a binding key on the page shown (a page built again leaves its old cells hidden).
const visibleCell = (addon, key) => widget(addon, `w.key == "${key}" and w.iconFrame ~= nil and w.empty ~= nil and w:IsVisible()`);

// The grid cell for a binding key on the newest build of the page, its tab brought forward (a question asked from
// the Share tab leaves the grid's tab behind it; the question doesn't hold the window).
const revealedCell = (addon, key) => {
  const ids = addon.frames(`w.key == "${key}" and w.iconFrame ~= nil and w.empty ~= nil`);
  const id = ids[ids.length - 1].id;
  addon.eval(`local row = __wfgStub.frames[${id}] while row and not row.card do row = row.__parent end if row then ns.Options.RevealRow(row) end`);
  return id;
};

// The page's dropdown whose caption reads `caption`, as its widget id.
const dropdown = (addon, caption) => widget(addon, `w.choices ~= nil and w.text ~= nil and w.text.__text == "${caption}"`);

// A string that imports Target on Left click.
const IMPORT = 'return ns.Serialize.Encode("clickcast", { bindings = { { key = "BUTTON1", action = "target" } } })';

// Clicks Yes on the question.
const yes = (a) => a.click("Vanguard_Question.confirm");

// Whether the question is up.
const asking = (a) => a.eval("return Vanguard_Question:IsShown()");

// Opens Clear all's question.
const openClear = (a) => a.eval('return __click("Clear all")');

// Pastes a string over a list that has bindings: Import's Replace question.
const openImport = (a) => {
  a.eval('__click("Import")');
  a.type("Vanguard_TextEdit", a.eval(IMPORT));
  a.click("Vanguard_TextDialog.primary");
  return asking(a);
};

// Copy to Secondary talents, which has bindings: its Replace question.
const openCopy = (a) => {
  a.eval(`__wfgStub.frames[${dropdown(a, "Copy to...")}].set(2)`);
  return asking(a);
};

// Damage or tank over Primary's own clicks: the starter layout's Replace question.
const openPreset = (a) => {
  a.eval('__click("Starter layout...") __click("Damage or tank")');
  return asking(a);
};

// Click to select put on (the list before it kept for Undo), then Undo's question.
const openUndo = (a) => {
  a.eval('__undoTo = __snap(1) ns.ClickCastPresets.Apply("select") ns.Options.RebuildPage("clickcast")');
  a.eval('__click("Undo")');
  return asking(a);
};

// A typed spell name for Shift + Right click, waiting on Bind.
const openTyped = (a) => {
  a.click(visibleCell(a, "shift-BUTTON2"));
  a.wheel("Vanguard_SpellPicker", -9);
  a.click(pickerRow(a, "Type a spell name..."));
  a.type("Vanguard_TextEdit", "Renew");
  return a.eval("return Vanguard_TextDialog:IsShown()");
};

// Clicks Bind in the text dialog.
const bind = (a) => a.click("Vanguard_TextDialog.primary");

// The spell picker for Shift + Right click.
const openPicker = (a) => {
  a.click(visibleCell(a, "shift-BUTTON2"));
  return a.frame("Vanguard_SpellPicker").visible;
};

// Picks Renew while the picker still shows it: a closed picker answers nothing (false).
const pick = (a) => {
  const row = a.frame("Vanguard_SpellPicker").visible && pickerRow(a, "Renew");
  if (row) a.click(row);
  return Boolean(row);
};

// Click to heal's guide (the game's default click bindings don't cover its Shift clicks).
const openGuide = (a) => {
  a.eval('__click("Starter layout...") __click("Healer: click to heal")');
  return a.eval('return __find("Put heals on Left and Right") ~= nil');
};

// The guide's Put heals on Left and Right, then Replace (Primary has its own clicks); a guide no longer shown answers
// nothing (false).
const putHeals = (a) => {
  if (!a.eval('return __click("Put heals on Left and Right")')) return false;
  if (asking(a)) yes(a);
  return true;
};

// A better spell's offer: Click to select put on while Flash Heal was unknown (Heal went on Middle), then Flash Heal
// learned and the page read again.
const openOffer = (a) => {
  a.eval('for i = #__wfgWorld.book, 1, -1 do local id = __wfgWorld.book[i].id if id == 2061 or id == 9472 then table.remove(__wfgWorld.book, i) end end __wfgStub.fire("SPELLS_CHANGED")');
  a.eval('ns.ClickCastPresets.Apply("select")');
  a.world.learn(2061, { name: "Flash Heal", rank: 1, helpful: true });
  a.update(0.1);
  a.update(0.1);
  a.eval('ns.Options.RebuildPage("clickcast")');
  return a.eval('return __find("Use Flash Heal") ~= nil');
};

// The offer's Use Flash Heal; an offer no longer shown answers nothing (false).
const useOffer = (a) => a.eval('return __click("Use Flash Heal")');

// The page's windows that wait on an answer: how each opens on Primary (false when it did not open as the cell
// needs), and how it is answered.
const WINDOWS = {
  clear: { open: openClear, answer: yes },
  import: { open: openImport, answer: yes },
  copy: { open: openCopy, answer: yes },
  preset: { open: openPreset, answer: yes },
  undo: { open: openUndo, answer: yes },
  typed: { open: openTyped, answer: bind },
  picker: { open: openPicker, answer: pick },
  guide: { open: openGuide, answer: putHeals },
  offer: { open: openOffer, answer: useOffer },
};

// The windows that are questions: a Yes after the list shown changed says so in chat.
const QUESTIONS = new Set(["clear", "import", "copy", "preset", "undo", "typed"]);

// The first mouse binding of the list shown that has a grid cell, as its key.
const FIRST_CLICK = 'local CC = ns.GetModule("ClickCast") for _, b in ipairs(CC.Bindings()) do local p = CC.MouseParts(b.key) if p and CC.MOUSE_PREFIXES[p] then return b.key end end';

// Nothing happens.
const nothing = () => {};

// A fight starts.
const fightStarts = (a) => a.world.combat(true);

// The client switches to Secondary talents.
const toSecondary = (a) => switchGroup(a, 2, 1);

// The client switches to Secondary talents and back.
const thereAndBack = (a) => {
  switchGroup(a, 2, 1);
  switchGroup(a, 1, 2);
};

// A rank of a spell is learned.
const learnRank = (a) => a.world.learn(9473, { name: "Flash Heal", rank: 3, helpful: true });

// Power Word: Shield leaves the spellbook.
const unlearnShield = (a) => a.eval('for i = #__wfgWorld.book, 1, -1 do if __wfgWorld.book[i].id == 17 then table.remove(__wfgWorld.book, i) end end __wfgStub.fire("SPELLS_CHANGED")');

// The game's click bindings switched on.
const gameBindingsOn = (a) => a.eval('ns.GetModule("ClickCast").SetUseGame(true)');

// The grid's right-click on the first click of the list shown.
const clearFirstClick = (a) => a.click(revealedCell(a, a.eval(FIRST_CLICK)), "RightButton");

// A click filled on the list shown.
const fillClick = (a) => a.eval('ns.GetModule("ClickCast").Add("ctrl-BUTTON3", "spell", "Power Word: Shield", 17)');

// Another profile picked (ClickCast reads its settings at login and declares no rebinds, so Core/ProfileSwitch.lua
// stages the switch for the reload; the lists are the character's either way).
const pickProfile = (a) => a.eval('ns.NewProfile("TEST-ONLY Two") if not ns.SwitchProfileNow("TEST-ONLY Two") then ns.UseProfile("TEST-ONLY Two") end');

// What can happen while a window is open: apply(addon) makes the change; fight answers inside a fight; stale is true
// when the list shown is no longer the one the window was opened on; reload answers in a fight, then /reloads in it
// (the next login runs in combat with the saved lists) and ends the fight after.
const EVENTS = {
  nothing: { apply: nothing },
  fight: { apply: fightStarts, fight: true },
  groupSwitch: { apply: toSecondary, stale: true },
  groupThereAndBack: { apply: thereAndBack },
  spellLearned: { apply: learnRank },
  spellUnlearned: { apply: unlearnShield },
  gameBindingsOn: { apply: gameBindingsOn },
  buttonCleared: { apply: clearFirstClick },
  buttonFilled: { apply: fillClick },
  profileSwitch: { apply: pickProfile },
  reloadInFight: { apply: fightStarts, reload: true },
};

// Primary's and Secondary's lists, as [text, text].
const lists = (a) => [a.eval("return __snap(1)"), a.eval("return __snap(2)")];

// The lists are want, chat says Ask again only for a question answered on a list no longer shown, and the tile
// carries the list shown.
const settled = (a, want, toldStale) => {
  expect(lists(a), "the lists are what the answer named, done to the lists at the click").toEqual(want);
  expect(chatHas(a, /no longer the one shown\. Ask again\./), "chat says Ask again only when the list changed").toBe(toldStale);
  expect(a.eval("return __tileMismatch()"), "the tile carries the list shown").toBe("");
};

// After a /reload in the fight the answer came in: the lists the answer left came through, and the tile carries the
// list shown once the fight ends.
const reloaded = (a, want) => {
  const b = priest(`${ACCOUNT} ${a.eval("return __charDB()")}`, true);
  b.world.combat(false);
  settled(b, want, false);
};

// One cell: opens the window on Primary, makes the change, answers, then (a /reload in the fight, or the fight's end)
// checks the lists and the first tile.
const run = (name, event) => {
  const a = priest();
  expect(WINDOWS[name].open(a), "the window opened").toBe(true);
  a.clearChat();
  event.apply(a);
  const before = lists(a);
  const want = event.stale ? before : a.eval(`return __expected("${name}", 1)`);
  const result = WINDOWS[name].answer(a) === false ? before : want;
  if (event.reload) return reloaded(a, result);
  if (event.fight) a.world.combat(false);
  settled(a, result, Boolean(event.stale) && QUESTIONS.has(name));
};

// The cells, picked by risk (the rest are listed in hunt-c.json's matrix.leftOut).
const CELLS = {
  clear: ["nothing", "fight", "groupSwitch", "groupThereAndBack", "gameBindingsOn", "reloadInFight", "profileSwitch"],
  import: ["fight", "groupSwitch", "buttonCleared"],
  copy: ["fight", "groupSwitch", "buttonFilled"],
  preset: ["nothing", "fight", "reloadInFight", "profileSwitch", "groupSwitch", "spellLearned", "spellUnlearned", "buttonCleared"],
  undo: ["fight", "groupSwitch", "groupThereAndBack", "buttonCleared"],
  typed: ["fight", "groupSwitch", "spellUnlearned", "gameBindingsOn"],
  picker: ["fight", "groupSwitch"],
  guide: ["nothing", "fight", "groupSwitch", "groupThereAndBack", "buttonCleared"],
  offer: ["nothing", "fight", "groupSwitch", "groupThereAndBack", "buttonCleared"],
};

for (const [name, events] of Object.entries(CELLS)) {
  for (const what of events) it(`${name} answered after ${what}`, () => run(name, EVENTS[what]));
}

// The starter layout's record: whether the list shown can Undo.
const canUndo = (a) => a.eval("return ns.ClickCastPresets.CanUndo()");

// A list copied over another talent group's list is not a starter layout's any more: that group's Undo is gone, so it
// cannot throw the copied list away.
const copyOverLayout = () => {
  const a = priest();
  switchGroup(a, 2, 1);
  a.eval('ns.ClickCastPresets.Apply("select")');
  switchGroup(a, 1, 2);
  expect(openCopy(a), "the question opened").toBe(true);
  yes(a);
  switchGroup(a, 2, 1);
  expect(canUndo(a), "the copied list has no Undo").toBe(false);
};

// A second layout's Undo goes back to the list before the first, and the record goes after it.
const undoAfterTwoLayouts = () => {
  const a = priest();
  const first = a.eval("return __snap(1)");
  a.eval('ns.ClickCastPresets.Apply("select") ns.ClickCastPresets.Apply("other")');
  expect(canUndo(a), "a layout is on").toBe(true);
  a.eval("ns.ClickCastPresets.Undo()");
  expect([a.eval("return __snap(1)"), canUndo(a)], "back to before the first layout, with no Undo left").toEqual([first, false]);
};

it("a list copied over a starter layout's group leaves that group no Undo", copyOverLayout);
it("Undo after two layouts goes back to before the first and leaves no record", undoAfterTwoLayouts);
