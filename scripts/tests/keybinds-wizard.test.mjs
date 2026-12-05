// keybinds-wizard: key setup's window (Modules/KeybindsWizard.lua) and the Your keys card's key setup controls, in
// the TEST-ONLY headless client: the three steps, the drawn keyboard's proposed keys, pressing a key over it, the
// list of changes with tick boxes, Apply in the key set picked, the reasons it changes nothing, the fight, the offer
// after first-run setup, and putting keys back from the card. Characters and icons here are test-only.

import { expect, it } from "vitest";
import { RETAIL_CLIENT } from "../lib/lua-harness.mjs";
import { CLICK_LUA, chatHas, loggedIn } from "./helpers.mjs";

// TEST-ONLY spells a level-12 warrior knows, with their icons: { id, name }.
const WARRIOR_SPELLS = [[78, "Heroic Strike"], [772, "Rend"], [7384, "Overpower"], [6343, "Thunder Clap"],
  [7386, "Sunder Armor"], [72, "Shield Bash"], [1715, "Hamstring"], [2687, "Bloodrage"], [100, "Charge"],
  [6673, "Battle Shout"], [2457, "Battle Stance"], [71, "Defensive Stance"], [20230, "Retaliation"]];

// TEST-ONLY: picks a value on a choice row, by its dropdown or its segment, as a player would.
const CHOOSE_LUA = `
  function __choose(row, value)
    if row.dropdown then row.dropdown.set(value) return end
    for _, seg in ipairs(row.segments) do if seg.value == value then seg.__scripts.OnClick(seg) end end
  end
`;

// A logged-in level-12 warrior with the stance bar's Battle and Defensive Stance (Retaliation stays unlearned).
function warrior(extra = "", opts = {}) {
  const addon = loggedIn(CLICK_LUA + CHOOSE_LUA + extra, opts);
  addon.eval('__wfgWorld.setUnit("player", { name = "Brakk", class = "WARRIOR", className = "Warrior", level = 12 })');
  for (const [id, name] of WARRIOR_SPELLS) if (id !== 20230) addon.world.learn(id, { name, icon: `TEST-ONLY-${id}` });
  addon.eval('__wfgWorld.setStances({ { spellID = 2457, icon = "TEST-ONLY-BS" }, { spellID = 71, icon = "TEST-ONLY-DS" } })');
  addon.clearChat();
  return addon;
}

// Runs the Your keys card's row with this caption, as its button does.
const cardButton = (addon, caption) => addon.eval(`for _, p in ipairs(ns.Options.PAGES) do if p.key == "actionbars" then
  for _, r in ipairs(p.rows()) do if r[2] == "${caption}" then r[3]() return true end end end end return false`);

// Opens key setup from the Your keys card.
const open = (addon) => cardButton(addon, "Set up keys");

// The window's state: shown, step, caption and the footer's labels (a hidden button reads false).
const win = (addon) => addon.eval(`local f = Vanguard_KeysWizard
  local function label(b) return b:IsShown() and b.text:GetText() end
  return { shown = f:IsShown(), step = ns.KeybindsWizard.state.step, caption = f.caption:GetText(),
    left = label(f.notNow), back = label(f.back), main = label(f.next) }`);

// A key on the wizard's keyboard: its chord, icon (false for none), whether greyed, label colour and alpha.
const cap = (addon, key) => addon.eval(`for _, c in ipairs(Vanguard_KeysWizard.steps.preview.board.caps) do if c.key == "${key}" then
  return { chord = c.chord, icon = c.icon:IsShown() and c.icon.__texture or false, grey = c.icon.__desaturated == true,
    color = ns.Theme.ColorToken(c.label), alpha = c:GetAlpha() } end end`);

// The preview's list lines and the line about the key pressed.
const preview = (addon) => addon.eval(`local s = Vanguard_KeysWizard.steps.preview
  local out = {} for _, fs in ipairs(s.lines) do if fs:GetText() ~= "" then out[#out + 1] = fs:GetText() end end
  return { lines = out, result = s.result:GetText() }`);

// Step 3's shown rows: a change as "[x] text" or "[ ] text", a key that stays as its text.
const ready = (addon) => addon.eval(`local s = Vanguard_KeysWizard.steps.ready local out = {}
  for _, r in ipairs(s.pools.check) do if r:IsShown() then out[#out + 1] = (r.get() and "[x] " or "[ ] ") .. r.label:GetText() end end
  for _, fs in ipairs(s.pools.line) do if fs:IsShown() then out[#out + 1] = fs:GetText() end end
  return out`);

// Clicks the tick box of every shown step 3 row whose text matches a Lua pattern, as a player would.
const untick = (addon, pattern) => addon.eval(`for _, r in ipairs(Vanguard_KeysWizard.steps.ready.pools.check) do
  if r:IsShown() and r.label:GetText():find(${JSON.stringify(pattern)}) then r.__scripts.OnClick(r) end end`);

// Wraps KeybindsLearn.Applied so a test can read what the wizard handed it (__declined).
const WATCH_APPLIED = `local applied = ns.KeybindsLearn.Applied
  ns.KeybindsLearn.Applied = function(preset, placeNew, declined, ...) __declined = declined return applied(preset, placeNew, declined, ...) end`;

// The default tooltip's lines, as one text.
const tipText = (addon) => JSON.stringify(addon.eval("return GameTooltip.__lines"));

// The keyboard's frame, and its first key (the pointer on any key lets the keyboard read keys).
const BOARD = "ns.KeybindsWizard.frame.steps.preview.board";
const KEY = `${BOARD}.caps[1]`;

// The commands of some keys.
const keys = (addon, list) => addon.eval(`local out = {} for i, k in ipairs({ ${list.map((k) => `"${k}"`).join(",")} }) do out[i] = GetBindingAction(k) end return out`);

it("step 1: the question for your class, your role and your mouse; Keep my keys closes and changes nothing", () => {
  const addon = warrior();
  expect(open(addon), "the Your keys card has a Set up keys button on WoW Forever").toBe(true);
  expect(win(addon)).toEqual({ shown: true, step: 1, caption: "Step 1 of 3: Your keys", left: "Keep my keys", back: false, main: "Show me" });
  expect(addon.texts("Set up recommended keys for your Warrior?").length).toBe(1);
  expect(addon.eval("local s = Vanguard_KeysWizard.steps.start return { s.role:IsShown(), s.sides:IsShown(), s.role.get() }")).toEqual([true, true, "levelling"]);
  expect(addon.eval('return __click("Keep my keys")') && win(addon).shown).toBe(false);
  expect(chatHas(addon, /Nothing has changed\. You can open key setup again from Action bars, Your keys\.$/)).toBe(true);
  expect(keys(addon, ["F", "G"])).toEqual(["", ""]);
});

it("step 2: the keyboard shows each proposed key with its new icon, and the list says what changes", () => {
  const addon = warrior();
  open(addon);
  addon.eval('__click("Show me")');
  expect(win(addon)).toEqual({ shown: true, step: 2, caption: "Step 2 of 3: Here's what changes", left: "Not now", back: "Back", main: "Next" });
  expect(cap(addon, "F")).toEqual({ chord: "F", icon: "TEST-ONLY-72", grey: false, color: "accentText", alpha: 1 });
  expect(cap(addon, "1"), "key 1 on the Battle Stance page").toMatchObject({ icon: "TEST-ONLY-78", color: "accentText" });
  expect(cap(addon, "Q"), "a free key that doesn't change is faint and muted, as on the Your keys card").toMatchObject({ icon: false, color: "muted", alpha: 0.55 });
  expect(cap(addon, "`"), "the stance key shows the form's icon").toMatchObject({ icon: "TEST-ONLY-BS", color: "accentText" });
  expect(preview(addon).lines).toEqual(["F: Shield Bash added to your bar", "T: Hamstring added to your bar", "G: Bloodrage added to your bar",
    "Mouse Button 4: Charge added to your bar", "and 5 more"]);
});

it("step 2: the bar page shows another stance's keys, and the tabs show the Shift keys", () => {
  const addon = warrior();
  open(addon);
  addon.eval('__click("Show me") local s = Vanguard_KeysWizard.steps.preview __choose(s.page, 2) __choose(s.tabs, "shift")');
  expect(addon.eval("return Vanguard_KeysWizard.steps.preview.page:IsShown()"), "a warrior has a page per stance").toBe(true);
  expect(cap(addon, "W")).toMatchObject({ chord: "SHIFT-W", icon: "TEST-ONLY-6673", color: "accentText" });
  expect(preview(addon).lines).toEqual(["SHIFT-W: Battle Shout added to your bar", "SHIFT-`: Defensive Stance"]);
  addon.eval('__choose(Vanguard_KeysWizard.steps.preview.tabs, "none")');
  expect(cap(addon, "1"), "key 1 on the Defensive Stance page").toMatchObject({ icon: "TEST-ONLY-7386" });
  addon.eval('__choose(Vanguard_KeysWizard.steps.preview.tabs, "ctrl")');
  expect(preview(addon).lines, "nothing changes on the Ctrl tab").toEqual(["No key changes here."]);
  addon.eval('__choose(Vanguard_KeysWizard.steps.preview.page, 3)');
  expect(preview(addon).lines, "the Berserker page waits for Berserker Stance").toEqual(["You haven't learned 2458 yet."]);
});

it("step 2: a key pressed over the keyboard lights up and says what it will do, and nothing is cast", () => {
  const addon = warrior();
  open(addon);
  addon.eval('__click("Show me")');
  addon.hover(KEY);
  expect(addon.eval(`return ${KEY}:IsKeyboardEnabled()`), "the keyboard reads keys while the pointer is over it").toBe(true);
  addon.key(KEY, "F");
  expect(preview(addon).result).toBe("F: Shield Bash added to your bar");
  expect(cap(addon, "F").color, "the key pressed is lit, in accentText").toBe("accentText");
  addon.key(KEY, "Q");
  expect([cap(addon, "Q").color, cap(addon, "F").color], "a lit free key takes accentText, the one before goes back").toEqual(["accentText", "accentText"]);
  addon.key(KEY, "F");
  addon.keys({ shift: true });
  addon.key(KEY, "W");
  expect([preview(addon).result, cap(addon, "W").chord], "Shift-W shows the Shift tab").toEqual(["SHIFT-W: Battle Shout added to your bar", "SHIFT-W"]);
  addon.keys({ shift: true, ctrl: true });
  addon.key(KEY, "Q");
  expect([preview(addon).result, cap(addon, "Q").chord], "a chord no tab shows keeps the tab").toEqual(["CTRL-SHIFT-Q: stays as it is", "SHIFT-Q"]);
  addon.keys({ shift: true });
  addon.key(KEY, "-");
  expect(cap(addon, "-").chord, "Shift and the minus key show the Shift tab").toBe("SHIFT--");
  addon.keys({});
  addon.key(KEY, "ESCAPE");
  expect(addon.eval(`return ${KEY}.__propagate`), "Escape goes on to the game").toBe(true);
  addon.hover(null);
  expect(addon.eval(`return ${KEY}:IsKeyboardEnabled()`)).toBe(false);
  addon.hover(BOARD);
  expect(addon.eval(`return ${BOARD}.__mouse and ${BOARD}:IsKeyboardEnabled()`), "the gaps between keys read keys too").toBe(true);
  addon.hover(KEY);
  addon.eval("Vanguard_KeysWizard:Hide()");
  expect(addon.eval(`return ${KEY}:IsKeyboardEnabled()`), "a key hidden under the pointer lets the keyboard go").toBe(false);
});

it("step 2: Show what comes later greys in the spells the character will learn", () => {
  const addon = warrior();
  open(addon);
  addon.eval('__click("Show me")');
  expect(cap(addon, "X").icon, "Retaliation isn't learned yet").toBe(false);
  addon.eval('__click("Show what comes later")');
  expect(cap(addon, "X")).toMatchObject({ grey: true, color: "muted", alpha: 0.55 });
  addon.eval(`for _, c in ipairs(${BOARD}.caps) do if c.key == "X" then c.__scripts.OnEnter(c) end end`);
  expect(tipText(addon)).toContain("Later: 20230, once you learn it");
  addon.eval(`for _, c in ipairs(${BOARD}.caps) do if c.key == "F" then c.__scripts.OnEnter(c) end end`);
  expect(tipText(addon)).toContain("F: Shield Bash added to your bar");
});

it("step 3: every change with a tick box, the keys that stay, and Apply in this character's own keys", () => {
  const addon = warrior("ns.KeybindsWizard.onApply[1] = function(p) __applied = p.class end");
  addon.world.setAction(62, { type: "macro", id: 3 });
  addon.eval('SetBinding("G", "TOGGLEBACKPACK") SaveBindings(1)');
  open(addon);
  addon.eval('__click("Show me") __click("Next")');
  expect(win(addon)).toMatchObject({ step: 3, caption: "Step 3 of 3: Ready", main: "Apply" });
  const rows = ready(addon);
  expect(rows).toContain("[x] F: Shield Bash added to your bar");
  expect(rows, "a key bound to something else says what it does now").toContain("[x] G: Bloodrage added to your bar (now TOGGLEBACKPACK)");
  expect(rows).toContain("[x] `: Battle Stance");
  expect(rows).toContain("T: unchanged, its button holds something key setup leaves alone (a macro, an item or a mount)");
  expect(addon.texts("Your keys are shared. Only this character: it gets its own key set, and your other characters keep theirs.").length).toBe(1);
  addon.eval('__click("G: Bloodrage")');
  expect(ready(addon)).toContain("[ ] G: Bloodrage added to your bar (now TOGGLEBACKPACK)");
  addon.eval('__click("Apply")');
  expect(win(addon).shown, "Apply closes the window").toBe(false);
  expect(keys(addon, ["F", "G", "1"])).toEqual(["MULTIACTIONBAR1BUTTON1", "TOGGLEBACKPACK", "ACTIONBUTTON1"]);
  expect(addon.eval("return { GetCurrentBindingSet(), select(2, GetActionInfo(61)), select(2, GetActionInfo(73)), __applied }"),
    "Only this character, pre-picked, gives the character its own keys").toEqual([2, 72, 78, "WARRIOR"]);
});

it("step 3: All my characters keeps the account's keys; a refused Apply leaves the window open", () => {
  const addon = warrior();
  open(addon);
  addon.eval('__click("Show me") __click("Next") __choose(Vanguard_KeysWizard.steps.ready.scope, "all")');
  expect(addon.texts("Your keys are shared: these keys change on all your characters.").length).toBe(1);
  addon.eval('__wfgWorld.cursor = { type = "item", id = 6948 } __click("Apply")');
  expect([win(addon).shown, chatHas(addon, /Put down what's on your cursor first\.$/)]).toEqual([true, true]);
  addon.eval("__wfgWorld.cursor = nil __click('Apply')");
  expect([win(addon).shown, addon.eval("return GetCurrentBindingSet()"), keys(addon, ["F"])[0]]).toEqual([false, 1, "MULTIACTIONBAR1BUTTON1"]);
});

it("step 3: a character with its own keys gets no scope choice; Back goes to the steps before", () => {
  const addon = warrior("__wfgWorld.bindingSet = 2");
  addon.world.setAction(62, { type: "macro", id: 3 });
  open(addon);
  addon.eval('__click("Show me") __click("Next")');
  expect(addon.eval("return Vanguard_KeysWizard.steps.ready.scope:IsShown()")).toBe(false);
  addon.eval('for _, r in ipairs(Vanguard_KeysWizard.steps.ready.pools.check) do if r:IsShown() and r.get() then r.__scripts.OnClick(r) end end __click("Apply")');
  expect([win(addon).shown, chatHas(addon, /Nothing is ticked, so no key changes\.$/)],
    "nothing ticked (the kept macro key has no tick box): it says so and stays").toEqual([true, true]);
  addon.eval('__click("Back")');
  expect(win(addon).step).toBe(2);
  addon.eval('__click("Not now")');
  expect([win(addon).shown, chatHas(addon, /Nothing has changed\./)]).toEqual([false, true]);
});

it("step 3: a stance key whose button already has two keys is listed as staying", () => {
  // TEST-ONLY: the client's GetSpellName raises on nil (the harness stub doesn't), so the list must not ask it.
  const addon = warrior("local name = C_Spell.GetSpellName C_Spell.GetSpellName = function(id) assert(id ~= nil, 'no spell ID') return name(id) end");
  addon.eval('SetBinding("F11", "SHAPESHIFTBUTTON1") SetBinding("F12", "SHAPESHIFTBUTTON1") SaveBindings(1)');
  open(addon);
  addon.eval('__click("Show me") __click("Next")');
  expect(ready(addon).filter((r) => r.startsWith("`:"))).toEqual(["`: unchanged, its button already has two keys"]);
});

it("H45-20-50 step 3: a spell key left alone because its button has two keys says so, not that a rank swap is kept", () => {
  const addon = loggedIn(CLICK_LUA, {});
  addon.eval('__wfgWorld.setUnit("player", { name = "Ilsa", class = "MAGE", className = "Mage", level = 26 })');
  for (const [id, rank] of [[116, 1], [205, 2], [837, 3]]) addon.world.learn(id, { name: "Frostbolt", rank, icon: `TEST-ONLY-${id}` });
  addon.world.learn(133, { name: "Fireball" });
  addon.world.setAction(2, { type: "spell", id: 116 });
  addon.eval('SetBinding("2") SetBinding("NUMPAD2", "ACTIONBUTTON2") SetBinding("F9", "ACTIONBUTTON2") SaveBindings(1)');
  open(addon);
  addon.eval('__click("Show me") __click("Next")');
  expect(ready(addon).filter((r) => r.startsWith("2:"))).toEqual(["2: unchanged, its button already has two keys"]);
});

it("step 3: Place new spells as I learn them starts unticked at level 12, and a ticked one turns placing new spells on", () => {
  const addon = warrior();
  open(addon);
  addon.eval('__click("Show me") __click("Next")');
  const box = "Vanguard_KeysWizard.steps.ready.placeNew";
  expect(addon.eval(`return { ${box}:IsShown(), ${box}.get(), ns.KeybindsLearn.IsOn() }`)).toEqual([true, false, false]);
  addon.eval(`${box}.__scripts.OnClick(${box}) __click("Apply")`);
  expect(addon.eval("return { ns.KeybindsLearn.IsOn(), VanguardCharDB.keysLearn.preset.class }")).toEqual([true, "WARRIOR"]);
});

it("step 3: a spell that replaces the one on its button says so", () => {
  const addon = loggedIn(CLICK_LUA, {});
  addon.eval('__wfgWorld.setUnit("player", { name = "Ilsa", class = "MAGE", className = "Mage", level = 30 })');
  for (const [id, name] of [[7302, "Ice Armor"], [168, "Frost Armor"]]) addon.world.learn(id, { name, icon: `TEST-ONLY-${id}` });
  addon.world.setAction(50, { type: "spell", id: 168 });
  open(addon);
  addon.eval('__click("Show me") __click("Next")');
  expect(ready(addon)).toContain("[x] SHIFT-A: Ice Armor, in place of Frost Armor");
});

it("step 3: a bar that is off and a rogue without roles", () => {
  const addon = loggedIn(CLICK_LUA, { savedVariables: "VanguardDB.profiles.Default = { modules = {}, ActionBars = { bars = { [3] = { enabled = false } } } }" });
  addon.eval('__wfgWorld.setUnit("player", { class = "ROGUE", className = "Rogue", level = 10 })');
  addon.world.learn(1752, { name: "Sinister Strike" });
  open(addon);
  expect(addon.eval("return Vanguard_KeysWizard.steps.start.role:IsShown()"), "a rogue picks no role").toBe(false);
  expect(addon.eval("return select(5, Vanguard_KeysWizard.steps.start.sides:GetPoint(1))"), "the mouse switch moves up into the role's place").toBe(-92);
  addon.eval('__click("Show me")');
  expect(addon.eval("return Vanguard_KeysWizard.steps.preview.page:IsShown()"), "the stealth page shows once Stealth is known").toBe(true);
});

it("step 3 (H67-k-1): a button past the bar's button count says the bar shows fewer buttons, not that it is off", () => {
  const addon = warrior("", { savedVariables: "VanguardDB.profiles.Default = { modules = {}, ActionBars = { bars = { [1] = { enabled = true, buttons = 3 } } } }" });
  open(addon);
  addon.eval('__click("Show me") __click("Next")');
  const lines = ready(addon);
  expect(lines.some((l) => /bar 1 is off/.test(l)), "bar 1 is on").toBe(false);
  expect(lines).toContain("4 in Battle Stance: unchanged, bar 1 shows fewer buttons");
});

it("why it changes nothing: a bar addon, Vanguard's bars off, a gamepad; and retail offers nothing", () => {
  const bartender = warrior("__wfgStub.world.loaded.Bartender4 = true");
  open(bartender);
  expect(bartender.texts("You use Bartender4 for your bars, so Vanguard won't change your keys. Your keys on the Action bars page still shows what every key does.").length).toBe(1);
  expect(win(bartender)).toMatchObject({ left: "Close", main: false });
  bartender.eval('__click("Close")');
  expect([win(bartender).shown, chatHas(bartender, /Nothing has changed/)], "Close says nothing more").toEqual([false, false]);
  expect(bartender.eval("return ns.KeybindsWizard.Offered()")).toBe(false);
  const noBars = warrior("", { savedVariables: "VanguardDB.profiles.Default = { modules = { ActionBars = false } }" });
  expect(noBars.eval("return ns.KeybindsWizard.Blocked()")).toBe("Vanguard's action bars are off, so key setup has no bars to put spells on.");
  const pad = warrior("InputUtil = { IsGamepadUIEnabled = function() return true end }");
  expect(pad.eval("return ns.KeybindsWizard.Blocked()")).toBe("You play with a gamepad, so Vanguard won't change your keys.");
  const classless = warrior();
  classless.eval('__wfgWorld.setUnit("player", { class = "TEST-ONLY", className = "Tester" })');
  expect(classless.eval("return ns.KeybindsWizard.Blocked()")).toBe("Key setup has no layout for your class yet.");
  const retail = loggedIn(CLICK_LUA, { client: RETAIL_CLIENT });
  expect([open(retail), cardButton(retail, "Put everything back")], "no key setup buttons on retail").toEqual([false, false]);
  retail.eval("ns.KeybindsWizard.Open()");
  expect([retail.eval("return Vanguard_KeysWizard == nil"), chatHas(retail, /Vanguard's key setup is for WoW Forever only\.$/)]).toEqual([true, true]);
});

it("a fight: key setup steps aside and comes back on its step; opened in a fight it waits; not with the game's key windows open", () => {
  const addon = warrior();
  open(addon);
  addon.eval('__click("Show me")');
  addon.world.combat(true);
  expect([win(addon).shown, chatHas(addon, /Key setup steps aside for the fight and comes back after it\.$/)]).toEqual([false, true]);
  addon.world.combat(false);
  expect(win(addon)).toMatchObject({ shown: true, step: 2 });
  addon.eval("Vanguard_KeysWizard:Hide()");
  addon.world.combat(true);
  addon.eval("ns.KeybindsWizard.Open()");
  expect(win(addon).shown).toBe(false);
  addon.world.combat(false);
  expect(win(addon)).toMatchObject({ shown: true, step: 1 });
  addon.eval("Vanguard_KeysWizard:Hide() CreateFrame('Frame', 'QuickKeybindFrame', UIParent) ns.KeybindsWizard.Open()");
  expect([win(addon).shown, chatHas(addon, /Close the game's Settings, Quick Keybind and Click Casting windows first\.$/)]).toEqual([false, true]);
});

it("the offer: only the note first-run setup's own row leaves opens key setup, once, at the next login", () => {
  const first = loggedIn(CLICK_LUA, { firstRun: true, savedVariables: "VanguardDB = { version = 2, profiles = {} }\nVanguardCharDB = {}" });
  first.eval('__click("Skip setup")');
  expect(first.eval("return VanguardCharDB.keysOffer == nil"), "A1-4: setup skipped, or finished without ticking the row, leaves no note").toBe(true);
  const none = warrior("");
  expect(none.eval("return Vanguard_KeysWizard == nil"), "no note: key setup does not open at login").toBe(true);
  const next = warrior("", { savedVariables: "VanguardCharDB.keysOffer = true" });
  expect([win(next).shown, next.eval("return VanguardCharDB.keysOffer")]).toEqual([true, false]);
  const later = warrior("", { savedVariables: "VanguardCharDB.keysOffer = false" });
  expect(later.eval("return Vanguard_KeysWizard == nil"), "only once").toBe(true);
  const lost = warrior("ns.SettingsGuard.Lost = function() return true end", { savedVariables: "VanguardCharDB.keysOffer = true" });
  expect(lost.eval("return Vanguard_KeysWizard == nil"), "not while the settings guard asks to restore").toBe(true);
  const news = warrior("Vanguard_WhatsNew = CreateFrame('Frame') Vanguard_WhatsNew:Show()", { savedVariables: "VanguardCharDB.keysOffer = true" });
  expect([news.eval("return Vanguard_KeysWizard == nil"), news.eval("return VanguardCharDB.keysOffer")], "What's new first; the note waits").toEqual([true, true]);
});

it("the Your keys card: right-click a key key setup changed to put it back, and Put everything back", () => {
  const addon = warrior();
  open(addon);
  addon.eval('__click("Show me") __click("Next") __click("Apply")');
  addon.eval('ns.Options.Show("actionbars") ns.Options.ShowTab("Your keys")');
  // A Lua expression for the Your keys card's cap of a key.
  const cardCap = (key) => `(function() for _, w in ipairs(__wfgStub.frames) do if w.key == "${key}" and w.entry ~= nil and w:IsVisible() and w:GetParent() ~= ${BOARD} then return w end end end)()`;
  addon.eval(`local w = ${cardCap("F")} w.__scripts.OnEnter(w)`);
  expect(tipText(addon)).toContain("Right-click to put back what this key did before key setup.");
  addon.eval(`local w = ${cardCap("F")} w.__scripts.OnClick(w, "LeftButton") w.__scripts.OnClick(w, "RightButton")`);
  expect(addon.texts("Put back what F did before key setup changed it?").length).toBe(1);
  addon.eval('__click("Put back")');
  expect(keys(addon, ["F", "T"])).toEqual(["", "MULTIACTIONBAR1BUTTON2"]);
  cardButton(addon, "Put everything back");
  expect(addon.texts("Put back every key that key setup changed, and the spells it moved?").length, "Put everything back asks first").toBe(1);
  addon.eval('__click("Put back")');
  expect(keys(addon, ["T", "G"])).toEqual(["", ""]);
});

it("a warlock: the pet keys are listed by what they press", () => {
  const addon = warrior();
  addon.eval('__wfgWorld.setUnit("player", { class = "WARLOCK", className = "Warlock", level = 4 })');
  addon.world.learn(686, { name: "Shadow Bolt" });
  open(addon);
  addon.eval('__click("Show me") __click("Next")');
  expect(ready(addon)).toEqual(expect.arrayContaining(["[x] `: Pet Attack", "[x] SHIFT-`: Pet Follow", "[x] 1: Shadow Bolt added to your bar"]));
});

it("step 3: a change the player unticked reaches key setup's later updates as theirs", () => {
  const addon = warrior();
  open(addon);
  addon.eval(`__click("Show me") __click("Next")
    local applied = ns.KeybindsLearn.Applied
    ns.KeybindsLearn.Applied = function(preset, placeNew, declined) __declined = declined return applied(preset, placeNew, declined) end
    for _, r in ipairs(Vanguard_KeysWizard.steps.ready.pools.check) do if r:IsShown() then r.__scripts.OnClick(r) break end end
    __click("Apply")`);
  expect(addon.eval("return { #__declined, __declined[1].key }")).toEqual([1, "F"]);
});

it("the open Your keys tab's Place new spells switch turns off at once on Put everything back", () => {
  const addon = warrior();
  open(addon);
  addon.eval('__click("Show me") __click("Next") local box = Vanguard_KeysWizard.steps.ready.placeNew box.__scripts.OnClick(box) __click("Apply")');
  addon.eval('ns.Options.Show("actionbars") ns.Options.ShowTab("Your keys")');
  // Whether the switch is drawn on.
  const drawn = () => addon.eval(`for _, w in ipairs(__wfgStub.frames) do
    if w.track and w.label and w.label:GetText() == "Place new spells as I learn them" and w:IsVisible() then return w.fill:IsShown() end end`);
  expect(drawn()).toBe(true);
  cardButton(addon, "Put everything back");
  addon.eval('__click("Put back")');
  expect(drawn()).toBe(false);
});

it("the open Your keys tab's Place new spells switch turns off when the last changed key is put back from the card", () => {
  const addon = warrior();
  open(addon);
  addon.eval('__click("Show me") __click("Next") local box = Vanguard_KeysWizard.steps.ready.placeNew if not box.get() then box.__scripts.OnClick(box) end __click("Apply")');
  addon.eval('for _, e in ipairs(ns.KeybindsWizard.state.entries) do if e.key ~= "F" then ns.KeybindsApply.PutBack(e.key) end end');
  addon.eval('ns.Options.Show("actionbars") ns.Options.ShowTab("Your keys")');
  // Whether the switch is drawn on.
  const drawn = () => addon.eval(`for _, w in ipairs(__wfgStub.frames) do
    if w.track and w.label and w.label:GetText() == "Place new spells as I learn them" and w:IsVisible() then return w.fill:IsShown() end end`);
  expect(drawn(), "F is still key setup's, so placing is on").toBe(true);
  addon.eval(`for _, w in ipairs(__wfgStub.frames) do if w.key == "F" and w.entry ~= nil and w:IsVisible() and w:GetParent() ~= ${BOARD} then w.__scripts.OnClick(w, "RightButton") break end end`);
  addon.eval('__click("Put back")');
  expect([addon.eval("return ns.KeybindsLearn.IsOn()"), drawn()]).toEqual([false, false]);
});

it("step 3: keys 1 to 6 name the stance page they are on, so no key is listed twice unnamed", () => {
  const addon = warrior();
  open(addon);
  addon.eval('__click("Show me") __click("Next")');
  const rows = ready(addon);
  expect(rows.filter((r) => /^\[x\] 1 in /.test(r)), "key 1 once per page").toEqual(
    expect.arrayContaining([expect.stringMatching(/^\[x\] 1 in Battle Stance: .+ added to your bar$/), expect.stringMatching(/^\[x\] 1 in Defensive Stance: /)]));
  expect(rows.filter((r) => /^\[x\] 1:/.test(r)), "no unnamed key 1").toEqual([]);
  expect(rows, "a key off the bar 1 pages keeps its plain name").toContain("[x] F: Shield Bash added to your bar");
});

it("step 3: run again with nothing to change, Apply closes and keeps the Place new spells tick", () => {
  const addon = warrior();
  open(addon);
  addon.eval('__click("Show me") __click("Next") __click("Apply")');
  open(addon);
  addon.eval('__click("Show me") __click("Next") local box = Vanguard_KeysWizard.steps.ready.placeNew if not box.get() then box.__scripts.OnClick(box) end');
  addon.clearChat();
  addon.eval('__click("Apply")');
  expect([win(addon).shown, chatHas(addon, /No key needs changing\.$/), chatHas(addon, /Nothing is ticked/), addon.eval("return ns.KeybindsLearn.IsOn()")]).toEqual([false, true, false, true]);
});

it("H44-10-50 step 3: a change unticked before a fight stays unticked after it, and Apply leaves that key alone", () => {
  const addon = warrior();
  open(addon);
  addon.eval(`__click("Show me") __click("Next") ${WATCH_APPLIED}`);
  untick(addon, "^F: Shield Bash");
  addon.world.combat(true);
  addon.eval("ns.KeybindsWizard.Next()");
  expect([keys(addon, ["F"])[0], chatHas(addon, /Keys can't change in combat\. Try again after the fight\.$/)], "nothing is written in the fight").toEqual(["", true]);
  addon.world.combat(false);
  expect(win(addon)).toMatchObject({ shown: true, step: 3 });
  expect(ready(addon)).toContain("[ ] F: Shield Bash added to your bar");
  addon.eval('__click("Apply")');
  expect([keys(addon, ["F"])[0], addon.eval("return { #__declined, __declined[1].key }")]).toEqual(["", [1, "F"]]);
});

it("H44-10-R1 step 3: unticking a change lists what the others now do, and Apply does just that", () => {
  const addon = warrior();
  addon.world.setAction(62, { id: 72 });
  open(addon);
  addon.eval('__click("Show me") __click("Next")');
  // Step 3's rows for F and T.
  const ft = () => ready(addon).filter((r) => /^(\[.\] )?[FT]: /.test(r));
  expect(ft()).toEqual(["[x] F: your Shield Bash on bar 2", "T: unchanged, another key already uses that button"]);
  untick(addon, "^F: ");
  expect(ft(), "T now moves Shield Bash, and says so with its own box").toEqual(["[ ] F: your Shield Bash on bar 2", "[x] T: Hamstring, and Shield Bash moves to bar 3"]);
  addon.eval('__click("Apply")');
  expect([win(addon).shown, keys(addon, ["F", "T"]), addon.eval("return { select(2, GetActionInfo(62)), select(2, GetActionInfo(53)) }")])
    .toEqual([false, ["", "MULTIACTIONBAR1BUTTON2"], [1715, 72]]);
});

it("H44-10-R1 step 3: ticking the change back lists the plan as it was", () => {
  const addon = warrior();
  addon.world.setAction(62, { id: 72 });
  open(addon);
  addon.eval('__click("Show me") __click("Next")');
  untick(addon, "^F: ");
  untick(addon, "^F: ");
  expect(ready(addon).filter((r) => /^(\[.\] )?[FT]: /.test(r))).toEqual(["[x] F: your Shield Bash on bar 2", "T: unchanged, another key already uses that button"]);
});

it("H44-10-51 step 3: a key listed as staying is not changed when its button is cleared before Apply; the list is made again", () => {
  const addon = warrior();
  addon.world.setAction(62, { type: "macro", id: 3 });
  open(addon);
  addon.eval('__click("Show me") __click("Next")');
  expect(ready(addon)).toContain("T: unchanged, its button holds something key setup leaves alone (a macro, an item or a mount)");
  addon.world.setAction(62, null);
  addon.clearChat();
  addon.eval('__click("Apply")');
  expect(chatHas(addon, /Your bars or keys changed since this list was made, so nothing was changed\. Check the list and press Apply again\.$/)).toBe(true);
  expect([win(addon), keys(addon, ["T", "F"]), addon.eval("return { GetActionInfo(62) == nil, GetActionInfo(61) == nil, GetCurrentBindingSet() }")],
    "nothing written, the account's keys in use again, and the window stays on Ready").toEqual([expect.objectContaining({ shown: true, step: 3 }), ["", ""], [true, true, 1]]);
  expect(ready(addon), "the list now says what T will do").toContain("[x] T: Hamstring added to your bar");
  addon.eval('__click("Apply")');
  expect([win(addon).shown, keys(addon, ["T"])]).toEqual([false, ["MULTIACTIONBAR1BUTTON2"]]);
});

it("H44-10-1 step 3: a lower rank on a key's button is its own change naming both ranks; unticked, it stays", () => {
  const addon = loggedIn(CLICK_LUA, {});
  addon.eval('__wfgWorld.setUnit("player", { name = "Ilsa", class = "MAGE", className = "Mage", level = 26 })');
  for (const [id, rank] of [[116, 1], [205, 2], [837, 3]]) addon.world.learn(id, { name: "Frostbolt", rank, icon: `TEST-ONLY-${id}` });
  addon.world.learn(133, { name: "Fireball" });
  addon.world.setAction(2, { type: "spell", id: 116 });
  open(addon);
  addon.eval('__click("Show me") __click("Next")');
  expect(ready(addon)).toContain("[x] 2: Frostbolt (Rank 3), in place of Rank 1");
  untick(addon, "^2: Frostbolt");
  addon.eval('__click("Apply")');
  expect(addon.eval("return { select(2, GetActionInfo(1)), select(2, GetActionInfo(2)) }"), "Fireball placed, Rank 1 kept").toEqual([133, 116]);
});

// Step 3's key 1 rows, one per stance page.
const keyOneRows = (addon) => ready(addon).filter((r) => /^\[.\] 1 in /.test(r));

it("H44-10-100 step 3: unticking key 1 on one stance page, while it does something else, leaves key 1 alone on every page", () => {
  const addon = warrior('SetBinding("1", "TOGGLEBACKPACK") SaveBindings(1)');
  open(addon);
  addon.eval('__click("Show me") __click("Next")');
  untick(addon, "^1 in Battle Stance");
  expect(keyOneRows(addon)).toEqual(["[ ] 1 in Battle Stance: Heroic Strike added to your bar (now TOGGLEBACKPACK)",
    "[ ] 1 in Defensive Stance: Sunder Armor added to your bar (now TOGGLEBACKPACK)"]);
  addon.eval('__click("Apply")');
  expect(addon.eval('return { GetBindingAction("1"), GetActionInfo(73) == nil, GetActionInfo(85) == nil }')).toEqual(["TOGGLEBACKPACK", true, true]);
});

it("H44-10-100 step 3: ticking key 1 back on one stance page ticks it on every page", () => {
  const addon = warrior('SetBinding("1", "TOGGLEBACKPACK") SaveBindings(1)');
  open(addon);
  addon.eval('__click("Show me") __click("Next")');
  untick(addon, "^1 in Defensive Stance");
  untick(addon, "^1 in Battle Stance");
  expect(keyOneRows(addon)).toEqual(["[x] 1 in Battle Stance: Heroic Strike added to your bar (now TOGGLEBACKPACK)",
    "[x] 1 in Defensive Stance: Sunder Armor added to your bar (now TOGGLEBACKPACK)"]);
});

it("H44-10-100 step 3: with key 1 on its own button, each stance page's change keeps its own tick box", () => {
  const addon = warrior();
  open(addon);
  addon.eval('__click("Show me") __click("Next")');
  untick(addon, "^1 in Battle Stance");
  expect(keyOneRows(addon)).toEqual(["[ ] 1 in Battle Stance: Heroic Strike added to your bar", "[x] 1 in Defensive Stance: Sunder Armor added to your bar"]);
  addon.eval('__click("Apply")');
  expect(addon.eval('return { GetBindingAction("1"), GetActionInfo(73) == nil, select(2, GetActionInfo(85)) }')).toEqual(["ACTIONBUTTON1", true, 7386]);
});

it("H44-10-100 key 1 left alone on Ready stays the player's when a stance page is learned later, in a fight too", () => {
  const addon = warrior('SetBinding("1", "TOGGLEBACKPACK") SaveBindings(1)');
  addon.advance(4);
  open(addon);
  addon.eval('__click("Show me") __click("Next") local box = Vanguard_KeysWizard.steps.ready.placeNew if not box.get() then box.__scripts.OnClick(box) end');
  untick(addon, "^1 in Battle Stance");
  addon.eval('__click("Apply")');
  expect(addon.eval("return ns.KeybindsLearn.IsOn()")).toBe(true);
  addon.world.combat(true);
  addon.world.learn(2458, { name: "Berserker Stance", icon: "TEST-ONLY-2458" });
  addon.eval('__wfgWorld.setStances({ { spellID = 2457 }, { spellID = 71 }, { spellID = 2458 } })');
  addon.fire("LEARNED_SPELL_IN_SKILL_LINE", 2458, 1, false);
  addon.advance(1);
  addon.world.combat(false);
  addon.advance(1);
  expect(addon.eval('return { GetBindingAction("1"), GetActionInfo(97) == nil, GetBindingAction("CTRL-`") }'),
    "key 1 still opens the bags and Berserker Stance's page gets no key 1 spell; the new stance key is set").toEqual(["TOGGLEBACKPACK", true, "SHAPESHIFTBUTTON3"]);
});

// The chat line Apply gives when the list, made in the account's keys, does not hold in this character's own saved keys.
const OWN_KEYS_LINE = /This character has its own saved keys, which differ from the account's, so this list does not hold for them and nothing was changed\. Switch to this character's keys in the game's key bindings, then set up keys again\.$/;

// A warrior using the account's keys, with Shield Bash on bar 2 button 1 and an older character key set of its own
// (`charSet`, a Lua table of the game's saved bindings), on Ready for Only this character.
function ownKeysReady(charSet) {
  const addon = warrior(`__wfgWorld.bindingSets[2] = ${charSet}`);
  addon.world.setAction(61, { type: "spell", id: 72 });
  open(addon);
  addon.eval('__click("Show me") __click("Next")');
  return addon;
}

// The character's saved key set's keys for one command (the harness's bindingSets[2]).
const charKeys = (addon, command) => addon.eval(`return (__wfgWorld.bindingSets[2] or {})["${command}"] or {}`);

it("H44-10-51 step 3: a character key set where a row does another thing: Apply changes nothing and chat says why", () => {
  const addon = ownKeysReady('{ ACTIONBUTTON1 = { "1" }, MULTIACTIONBAR1BUTTON1 = { "F" } }');
  expect(ready(addon)).toContain("[x] F: your Shield Bash on bar 2");
  addon.clearChat();
  addon.eval('__click("Apply")');
  expect([chatHas(addon, OWN_KEYS_LINE), chatHas(addon, /Your bars or keys changed since this list was made/)]).toEqual([true, false]);
  expect([win(addon).shown, addon.eval("return GetCurrentBindingSet()"), keys(addon, ["F"])]).toEqual([true, 1, [""]]);
});

it("H44-10-51 step 3: a character key set where only what a key does now differs: Apply rebinds nothing", () => {
  const addon = ownKeysReady('{ ACTIONBUTTON1 = { "1" }, TOGGLEBACKPACK = { "F" } }');
  expect(ready(addon), "the list, made in the account's keys, has F free").toContain("[x] F: your Shield Bash on bar 2");
  addon.clearChat();
  addon.eval('__click("Apply")');
  expect(chatHas(addon, OWN_KEYS_LINE)).toBe(true);
  expect([win(addon).shown, addon.eval("return GetCurrentBindingSet()"), charKeys(addon, "TOGGLEBACKPACK")],
    "the character's F still opens the bags").toEqual([true, 1, ["F"]]);
});

it("H45-6-2 step 3: a key bound after the list was drawn, in the same key set, stops Apply and the list says (now ...)", () => {
  const addon = warrior();
  addon.world.setAction(61, { type: "spell", id: 72 });
  open(addon);
  addon.eval('__click("Show me") __click("Next")');
  expect(ready(addon)).toContain("[x] F: your Shield Bash on bar 2");
  addon.eval('SetBinding("F", "TOGGLEBACKPACK") SaveBindings(1)');
  addon.clearChat();
  addon.eval('__click("Apply")');
  expect(keys(addon, ["F"]), "the player's own key stays").toEqual(["TOGGLEBACKPACK"]);
  expect(chatHas(addon, /Your bars or keys changed since this list was made/)).toBe(true);
  expect([win(addon).shown, win(addon).step]).toEqual([true, 3]);
  expect(ready(addon).join("\n")).toMatch(/F: .*\(now /);
});

it("H45-6-R1 step 3: a change the player unticked that stops being one (the key set by hand, then a fight) no longer blocks Apply", () => {
  const addon = warrior();
  open(addon);
  addon.eval('__click("Show me") __click("Next") __click("Apply")');
  const command = keys(addon, ["F"])[0];
  addon.eval('SetBinding("F", nil) SaveBindings(1)');
  open(addon);
  addon.eval('__click("Show me") __click("Next")');
  untick(addon, "^F: ");
  addon.world.combat(true);
  addon.eval(`SetBinding("F", "${command}") SaveBindings(1)`);
  addon.world.combat(false);
  expect(Object.values(ready(addon)).filter((r) => /^\[/.test(r)), "the entry is no change now, so no box is drawn").toEqual([]);
  addon.clearChat();
  addon.eval('__click("Apply")');
  expect([win(addon).shown, chatHas(addon, /Nothing is ticked, so no key changes\./), chatHas(addon, /No key needs changing\./)]).toEqual([false, false, true]);
});

it("H46-6-1 step 3: the same with the change turned into a key that stays, with words (its button has two keys), still closes", () => {
  const addon = warrior();
  open(addon);
  addon.eval('__click("Show me") __click("Next") __click("Apply")');
  const command = keys(addon, ["F"])[0];
  addon.eval('SetBinding("F", nil) SaveBindings(1)');
  open(addon);
  addon.eval('__click("Show me") __click("Next")');
  untick(addon, "^F: ");
  addon.world.combat(true);
  addon.eval(`SetBinding("F9", "${command}") SetBinding("F10", "${command}") SaveBindings(1)`);
  addon.world.combat(false);
  addon.clearChat();
  addon.eval('__click("Apply")');
  expect([win(addon).shown, chatHas(addon, /Nothing is ticked, so no key changes\./), chatHas(addon, /No key needs changing\./)]).toEqual([false, false, true]);
});

// The positions Apply handed key setup's later updates as the player's own, as "key@slot".
const declinedIds = (addon) => addon.eval("local out = {} for i, e in ipairs(__declined or {}) do out[i] = e.key .. '@' .. tostring(e.slot) end return out");

// Ticks Place new spells as I learn them on step 3.
const TICK_NEW = 'local box = Vanguard_KeysWizard.steps.ready.placeNew if not box.get() then box.__scripts.OnClick(box) end';

// Has the character learn Berserker Stance, as a later level does (LEARNED_SPELL_IN_SKILL_LINE, forever
// Blizzard_APIDocumentationGenerated/SpellBookDocumentation.lua:851).
function learnLater(addon) {
  addon.clearChat();
  addon.world.learn(2458, { name: "Berserker Stance", icon: "TEST-ONLY-2458" });
  addon.eval('__wfgWorld.setStances({ { spellID = 2457 }, { spellID = 71 }, { spellID = 2458 } })');
  addon.fire("LEARNED_SPELL_IN_SKILL_LINE", 2458, 1, false);
  addon.advance(2);
}

// A warrior with Shield Bash on T's button (bar 2 button 2), on Ready with Place new spells ticked, F and then T
// unticked (T's change only exists once F's is left out).
function untickFThenT(extra = "") {
  const addon = warrior(WATCH_APPLIED + extra);
  addon.advance(4);
  addon.world.setAction(62, { id: 72 });
  open(addon);
  addon.eval(`__click("Show me") __click("Next") ${TICK_NEW}`);
  untick(addon, "^F: ");
  untick(addon, "^T: ");
  return addon;
}

it("H46-6-1 step 3: a change unticked after another says what ticking it back would do, and both reach later updates", () => {
  const addon = untickFThenT();
  expect(ready(addon).filter((r) => /^(\[.\] )?[FT]: /.test(r))).toEqual(["[ ] F: your Shield Bash on bar 2", "[ ] T: Hamstring, and Shield Bash moves to bar 3"]);
  addon.eval('__click("Apply")');
  expect(declinedIds(addon)).toEqual(["F@61", "T@62"]);
});

it("H46-6-1 a change unticked after another stays the player's when a spell is learned later: the key and its button", () => {
  const addon = untickFThenT(' SetBinding("T", "TOGGLECHARACTER0") SaveBindings(1)');
  addon.eval('__click("Apply")');
  learnLater(addon);
  expect([keys(addon, ["T"]), addon.eval("return { select(2, GetActionInfo(62)) }"), chatHas(addon, /Hamstring is now on T\./)])
    .toEqual([["TOGGLECHARACTER0"], [72], false]);
});

it("H46-6-R1 step 3: a change unticked after another keeps its box when the other would have made it needless", () => {
  const addon = warrior(WATCH_APPLIED);
  addon.advance(4);
  addon.eval(`SetBinding("G", "${addon.eval("return ns.KeybindsApply.CommandFor(53)")}") SaveBindings(1)`);
  addon.world.setAction(61, { id: 2687 });
  open(addon);
  addon.eval(`__click("Show me") __click("Next") ${TICK_NEW}`);
  // Step 3's rows for F and G.
  const fg = () => ready(addon).filter((r) => /^(\[.\] )?[FG]: /.test(r));
  untick(addon, "^F: ");
  expect(fg()).toEqual(["[ ] F: Shield Bash, and Bloodrage moves to bar 3", "[x] G: your Bloodrage on bar 2 (now Bar 3 button 5)"]);
  untick(addon, "^G: ");
  expect(fg(), "G's box stays, to tick it back").toEqual(["[ ] F: Shield Bash, and Bloodrage moves to bar 3", "[ ] G: your Bloodrage on bar 2 (now Bar 3 button 5)"]);
  addon.eval('__click("Apply")');
  learnLater(addon);
  expect([declinedIds(addon), keys(addon, ["G"]), chatHas(addon, /Bloodrage is now on G\./)]).toEqual([["F@61", "G@63"], ["MULTIACTIONBAR2BUTTON5"], false]);
});

// The player's own switch in the game's Settings (forever Blizzard_Settings_Shared/Blizzard_Settings.lua:636-648):
// Settings.SelectAccountBindings, and Settings.SelectCharacterBindings.
const SELECT_ACCOUNT = "LoadBindings(1) SaveBindings(1)";
const SELECT_CHARACTER = "SaveBindings(1) LoadBindings(2) SaveBindings(2)";

it("H45-6-101 step 3: switching from this character's keys to the account's while Ready is open stops Apply", () => {
  const addon = warrior("__wfgWorld.bindingSet = 2");
  open(addon);
  addon.eval('__click("Show me") __click("Next")');
  expect(addon.eval("return Vanguard_KeysWizard.steps.ready.scope:IsShown()")).toBe(false);
  addon.eval(SELECT_ACCOUNT);
  addon.clearChat();
  addon.eval('__click("Apply")');
  expect(chatHas(addon, /Your bars or keys changed since this list was made/)).toBe(true);
  expect([win(addon).shown, win(addon).step, addon.eval("return GetCurrentBindingSet()"), keys(addon, ["F"])]).toEqual([true, 3, 1, [""]]);
  expect(addon.eval("return Vanguard_KeysWizard.steps.ready.scope:IsShown()"), "Ready now offers the choice").toBe(true);
});

it("H45-6-101 step 3: All my characters picked, then switching to this character's own keys, stops Apply", () => {
  const addon = warrior();
  open(addon);
  addon.eval('__click("Show me") __click("Next") __choose(Vanguard_KeysWizard.steps.ready.scope, "all")');
  addon.eval(SELECT_CHARACTER);
  addon.clearChat();
  addon.eval('__click("Apply")');
  expect(chatHas(addon, /Your bars or keys changed since this list was made/)).toBe(true);
  expect([win(addon).shown, addon.eval("return GetCurrentBindingSet()"), keys(addon, ["F"])]).toEqual([true, 2, [""]]);
  expect(addon.eval("return Vanguard_KeysWizard.steps.ready.scope:IsShown()"), "Ready no longer offers the choice").toBe(false);
});

it("H45-6-102 step 2: a change unticked on Ready is not drawn, listed or named as a change after Back", () => {
  const addon = warrior();
  open(addon);
  addon.eval('__click("Show me") __click("Next")');
  untick(addon, "^F: Shield Bash");
  addon.eval('__click("Back")');
  expect(cap(addon, "F").color, "F is faint like a key that stays").not.toBe("accentText");
  expect(preview(addon).lines.join("|")).not.toContain("F: Shield Bash");
  addon.eval(`for _, c in ipairs(${BOARD}.caps) do if c.key == "F" then c.__scripts.OnEnter(c) end end`);
  expect(tipText(addon)).toContain("F: stays as it is");
  expect(tipText(addon)).not.toContain("Shield Bash added");
});

it("H45-6-R4 step 3: the gamepad interface switched on while Ready is open stops Apply and step 1 says why", () => {
  const addon = warrior("__pad = false InputUtil = { IsGamepadUIEnabled = function() return __pad end }");
  open(addon);
  addon.eval('__click("Show me") __click("Next")');
  addon.eval("__pad = true");
  addon.clearChat();
  addon.eval('__click("Apply")');
  expect(keys(addon, ["F"]), "no key changed").toEqual([""]);
  expect([win(addon).shown, win(addon).step, win(addon).left]).toEqual([true, 1, "Close"]);
  expect(addon.texts("You play with a gamepad, so Vanguard won't change your keys.").length).toBe(1);
});

it("H46-20-50 Show what comes later leaves a spell the character already knows on its own key", () => {
  const addon = loggedIn(CLICK_LUA, {});
  addon.eval('__wfgWorld.setUnit("player", { name = "Brakk", class = "WARRIOR", className = "Warrior", level = 6 })');
  for (const [id, name] of [[78, "Heroic Strike"], [772, "Rend"], [6343, "Thunder Clap"], [2457, "Battle Stance"]]) addon.world.learn(id, { name, icon: `TEST-ONLY-${id}` });
  addon.eval('__wfgWorld.setStances({ { spellID = 2457, icon = "TEST-ONLY-BS" } })');
  open(addon);
  addon.eval('__click("Show me") __click("Show what comes later")');
  expect(cap(addon, "4").grey, "Thunder Clap is known: key 4 is not greyed for it").toBe(false);
  addon.eval(`for _, c in ipairs(${BOARD}.caps) do if c.key == "4" then c.__scripts.OnEnter(c) end end`);
  expect(tipText(addon)).not.toContain("Later: Thunder Clap");
});
