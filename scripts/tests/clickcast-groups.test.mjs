// clickcast-groups: click-casting lists kept per talent group on WoW Forever (their migration, Copy to, the wording, and
// the menu-click fix across the groups), in the TEST-ONLY headless client (scripts/lib/lua-harness.mjs).

import { expect, it } from "vitest";
import { RETAIL_CLIENT } from "../lib/lua-harness.mjs";
import { CLICK_LUA, GAME_CLICKS_LUA, chatHas, loggedIn } from "./helpers.mjs";
import { CC, MENU_NOTICE, applies, bindings, priestly, widget } from "./clickcast-helpers.mjs";

// A logged-in priest with the spellbook above, on the click-casting page when asked.
const priest = (extra = "", opts = {}) => priestly(loggedIn(CLICK_LUA + extra, opts));

// TEST-ONLY saved click-casting lists from before the lists were kept per talent group: Renew and Target, under
// the key given (the specialization index, or 0 where the client has none).
const oldList = (key) => `VanguardCharDB = { clickcast = { [${key}] = { { key = "BUTTON2", action = "spell", value = "Renew", spellID = 139 }, { key = "BUTTON1", action = "target" } } } }`;

// The keys of a saved list (by its spec key), in order, or null when there is no such list.
const savedKeys = (addon, key) => addon.eval(`local l = VanguardCharDB.clickcast[${key}] if not l then return nil end local out = {} for i, b in ipairs(l) do out[i] = b.key end return out`);

// Whether the character's talent-group migration has been stamped.
const migrated = (addon) => addon.eval("return VanguardCharDB.clickcastStamps ~= nil and VanguardCharDB.clickcastStamps.talentGroups == true");

it("the talent-group migration copies the old single list to each group without one, and runs once", () => {
  const addon = priest("__wfgWorld.specGroup = 1", { savedVariables: oldList(0) });
  expect([savedKeys(addon, 1), savedKeys(addon, 2)], "both groups start from the old list").toEqual([["BUTTON2", "BUTTON1"], ["BUTTON2", "BUTTON1"]]);
  expect([savedKeys(addon, 0), migrated(addon)], "the old list stays where it was, and the step is stamped").toEqual([["BUTTON2", "BUTTON1"], true]);
  addon.eval(`${CC}.Remove("BUTTON1")`);
  expect([savedKeys(addon, 1), savedKeys(addon, 2), savedKeys(addon, 0)], "the copies are separate lists").toEqual([["BUTTON2"], ["BUTTON2", "BUTTON1"], ["BUTTON2", "BUTTON1"]]);
  addon.eval("__wfgWorld.specGroup = 2");
  addon.fire("ACTIVE_TALENT_GROUP_CHANGED", 2, 1);
  addon.eval(`${CC}.Clear()`);
  addon.eval("__wfgWorld.specGroup = 1");
  addon.fire("ACTIVE_TALENT_GROUP_CHANGED", 1, 2);
  expect([addon.eval(`return #${CC}.Bindings(2)`), savedKeys(addon, 1), savedKeys(addon, 0)], "stamped, it does not run again with the old list still there: a cleared group stays empty").toEqual([0, ["BUTTON2"], ["BUTTON2", "BUTTON1"]]);
});

it("the talent-group migration leaves a group that has its own list alone, and uses the specialization index where there is one", () => {
  const own = ' VanguardCharDB.clickcast[2] = { { key = "BUTTON4", action = "focus" } }';
  const addon = priest("__wfgWorld.specGroup = 1", { savedVariables: oldList(0) + own });
  expect([savedKeys(addon, 1), savedKeys(addon, 2)], "Secondary keeps its own; Primary gets the old list").toEqual([["BUTTON2", "BUTTON1"], ["BUTTON4"]]);
  const indexed = priest("__wfgWorld.specGroup = 1 __wfgWorld.spec = 1", { savedVariables: oldList(1) });
  expect([savedKeys(indexed, 1), savedKeys(indexed, 2), savedKeys(indexed, 0)], "the list saved under specialization 1 is Primary's, and Secondary gets a copy").toEqual([["BUTTON2", "BUTTON1"], ["BUTTON2", "BUTTON1"], null]);
});

it("the talent-group migration waits for a client that names a talent group, and does nothing without one", () => {
  const addon = priest("", { savedVariables: oldList(0) });
  expect([savedKeys(addon, 1), migrated(addon)], "no talent groups: the list stays where it was, unstamped").toEqual([null, false]);
  expect(addon.eval(`return #${CC}.Bindings()`), "and it is still the character's list").toBe(2);
  addon.eval("__wfgWorld.specGroup = 2");
  addon.fire("ACTIVE_TALENT_GROUP_CHANGED", 2, 1);
  expect([addon.eval(`return #${CC}.Bindings()`), savedKeys(addon, 1), migrated(addon)], "once the client names a group, its change event migrates").toEqual([2, ["BUTTON2", "BUTTON1"], true]);
});

it("on WoW Forever the Click casting page speaks of talent groups, and Copy to goes across them", () => {
  const addon = priest("__wfgWorld.specGroup = 1 GetNumSpecializations = function() return 3 end");
  addon.eval(`${CC}.Add("BUTTON2", "spell", "Renew", 139)`);
  addon.eval('ns.Options.Show("clickcast")');
  const sentence = " on this character. Click a cell to pick a spell, right-click to clear, or drop a spell on it.";
  expect(addon.texts(`Bindings for Primary talents${sentence}`).length, "the line over the grid names the talent group").toBe(1);
  const copy = widget(addon, 'w.choices ~= nil and w.text ~= nil and w.text.__text == "Copy to..."');
  expect(addon.eval(`return __wfgStub.frames[${copy}].choices()`), "the other talent group, not the client's specializations").toEqual([[2, "Copy to Secondary talents"]]);
  addon.clearChat();
  addon.eval(`__wfgStub.frames[${copy}].set(2)`);
  expect([chatHas(addon, /Click-casting bindings copied to Secondary talents\./), addon.eval(`return #${CC}.Bindings(2)`)], "copied across, and said").toEqual([true, 1]);
  addon.eval("__wfgWorld.specGroup = 2");
  addon.fire("ACTIVE_TALENT_GROUP_CHANGED", 2, 1);
  addon.eval("ns.Options.Refresh()");
  expect(addon.texts(`Bindings for Secondary talents${sentence}`).length, "the line follows the group").toBe(1);
  expect(addon.eval(`return __wfgStub.frames[${copy}].choices()`), "and the copy goes back to Primary").toEqual([[1, "Copy to Primary talents"]]);
});

// TEST-ONLY saved lists of a character already moved to talent groups: Flash Heal on Middle and the menu on Right in
// Primary (key 1), Smite on Right in Secondary (key 2) when asked, and the last group the client named.
const groupLists = (remembered, secondary = "") => `VanguardCharDB = { clickcastStamps = { talentGroups = true }, clickcastGroup = ${remembered}, clickcast = {
  [1] = { { key = "BUTTON2", action = "menu" }, { key = "BUTTON3", action = "spell", value = "Flash Heal", spellID = 2061 } }${secondary} } }`;

it("Copy to never copies a list onto itself, and the page names the list it shows even when the client names no group", () => {
  const addon = priest("GetNumSpecializations = function() return 1 end", { savedVariables: groupLists(1) });
  addon.eval('ns.Options.Show("clickcast")');
  const copy = widget(addon, 'w.choices ~= nil and w.text ~= nil and w.text.__text == "Copy to..."');
  expect(addon.eval(`return __wfgStub.frames[${copy}].choices()`), "the remembered group is not offered").toEqual([[2, "Copy to Secondary talents"]]);
  expect(addon.texts("Bindings for Primary talents on this character. Click a cell to pick a spell, right-click to clear, or drop a spell on it.").length, "the line names the list on screen").toBe(1);
  addon.eval(`${CC}.CopyToSpec(1)`);
  expect(savedKeys(addon, 1), "copying a list onto itself leaves it").toEqual(["BUTTON2", "BUTTON3"]);
});

it("Copy to asks before it replaces a list that has bindings, and not before it fills an empty one", () => {
  const secondary = ', [2] = { { key = "BUTTON2", action = "spell", value = "Smite" } }';
  const addon = priest("__wfgWorld.specGroup = 1", { savedVariables: groupLists(1, secondary) });
  addon.eval('ns.Options.Show("clickcast")');
  const copy = widget(addon, 'w.choices ~= nil and w.text ~= nil and w.text.__text == "Copy to..."');
  addon.clearChat();
  addon.eval(`__wfgStub.frames[${copy}].set(2)`);
  expect([addon.eval("return Vanguard_Question:IsShown()"), addon.texts("Replace the bindings of Secondary talents with these?").length], "it asks, naming the group").toEqual([true, 1]);
  expect(savedKeys(addon, 2), "and replaces nothing yet").toEqual(["BUTTON2"]);
  addon.click("Vanguard_Question.no");
  expect(savedKeys(addon, 2), "No keeps the list").toEqual(["BUTTON2"]);
  addon.eval(`__wfgStub.frames[${copy}].set(2)`);
  addon.click("Vanguard_Question.confirm");
  expect([savedKeys(addon, 2), chatHas(addon, /copied to Secondary talents\./)], "Replace copies and says so").toEqual([["BUTTON2", "BUTTON3"], true]);
  addon.eval("__wfgWorld.specGroup = 2");
  addon.eval(`${CC}.Clear()`);
  addon.eval("__wfgWorld.specGroup = 1 ns.Options.Refresh()");
  addon.clearChat();
  addon.eval(`__wfgStub.frames[${copy}].set(2)`);
  expect([addon.eval("return Vanguard_Question:IsShown()"), savedKeys(addon, 2)], "an empty list is filled without a question").toEqual([false, ["BUTTON2", "BUTTON3"]]);
});

it("H66-f-R1 a binding's spell icon sits one screen pixel (T.PixelInset) inside its frame's border", () => {
  const addon = priest("", {});
  addon.eval('ns.Options.Show("clickcast")');
  const gap = addon.eval(`local w for _, f in ipairs(__wfgStub.frames) do if f.iconFrame and f.empty then w = f.iconFrame break end end
    local px = ns.Theme.Pixel(w) return { w.icon:GetLeft() - w:GetLeft() - px, w:GetTop() - w.icon:GetTop() - px, w:GetRight() - w.icon:GetRight() - px, w.icon:GetBottom() - w:GetBottom() - px }`);
  for (const off of gap) expect(off, "one pixel in on every side").toBeCloseTo(0, 6);
});

it("H66-f-7 the buttons on the layout and share rows are as tall as the dropdowns beside them", () => {
  const addon = priest("", {});
  addon.eval('ns.Options.Show("clickcast")');
  // The height of the button labelled text on the page.
  const high = (text) => addon.eval(`local b = __find("${text}") return b and b:GetHeight()`);
  expect(["Clear all", "More modifiers", "Export", "Import"].map(high), "T.CONTROL_H each").toEqual([20, 20, 20, 20]);
});

it("on WoW Forever the Clear all question, /vg binds and the Copy caption name the talent group, not the spec", () => {
  const addon = priest("__wfgWorld.specGroup = 1", { savedVariables: groupLists(1) });
  addon.eval('ns.Options.Show("clickcast")');
  addon.eval('return __click("Clear all")');
  expect(addon.texts("Clear every click-casting binding for Primary talents? This can't be undone.").length).toBe(1);
  addon.click("Vanguard_Question.no");
  addon.clearChat();
  addon.slash("binds");
  expect(chatHas(addon, /Click casting \(Primary talents\):/), "/vg binds names the group").toBe(true);
  addon.eval(`${CC}.Clear()`);
  addon.clearChat();
  addon.slash("binds");
  expect(chatHas(addon, /No click-casting bindings for Primary talents\./), "and so does its empty line").toBe(true);
  const plain = priest("");
  plain.slash("binds");
  expect(chatHas(plain, /No click-casting bindings for this spec\./), "without talent groups it says spec").toBe(true);
  plain.eval('ns.Options.Show("clickcast") return __click("Clear all")');
  expect(plain.texts("Clear every click-casting binding for this spec? This can't be undone.").length).toBe(1);
});

it("the talent-group migration finds the old list under the specialization index, 0 or any other key, and stamps only when it has something to go by", () => {
  // The old list under a key, the client answering a specialization index (or none), and the saved lists after login.
  const after = (key, index) => {
    const addon = priest(`__wfgWorld.specGroup = 1 ${index === null ? "" : `__wfgWorld.spec = ${index}`}`, { savedVariables: oldList(key) });
    return [savedKeys(addon, 1), savedKeys(addon, 2), migrated(addon)];
  };
  const both = [["BUTTON2", "BUTTON1"], ["BUTTON2", "BUTTON1"], true];
  expect(after(0, 5), "the list at 0 while the client now answers specialization 5").toEqual(both);
  expect(after(5, null), "the list at 5 while the client now answers none").toEqual(both);
  expect(after(3, 3), "the list at the answered index").toEqual(both);
  const fresh = priest("__wfgWorld.specGroup = 1", { savedVariables: "VanguardCharDB = {}" });
  expect([savedKeys(fresh, 1), migrated(fresh)], "nothing saved and no group in use: nothing stamped").toEqual([{}, false]);
  fresh.eval(`${CC}.Add("BUTTON4", "focus")`);
  fresh.fire("ACTIVE_TALENT_GROUP_CHANGED", 1, 1);
  expect(migrated(fresh), "once a group holds bindings the character is moved over").toBe(true);
});

// TEST-ONLY saved lists of a character already moved to talent groups, holding the old layouts' shape (Flash Heal on
// Right, the menu on Middle) in Primary (key 1) and `secondary` (Lua for key 2's list, or nothing) in Secondary.
const oldShapeGroups = (secondary = "") => `VanguardCharDB = { clickcastStamps = { talentGroups = true }, clickcastGroup = 1, clickcast = {
  [1] = { { key = "BUTTON2", action = "spell", value = "Flash Heal", spellID = 2061 }, { key = "BUTTON3", action = "menu" } }${secondary ? `, [2] = ${secondary}` : ""} } }`;

// The words the notice adds when the other talent group has the old shape too.
const ALSO_SECONDARY = `${MENU_NOTICE} This also fixes Secondary talents, which have the same bindings.`;

// The page's Copy to dropdown, as its widget id.
const copyDropdown = (addon) => widget(addon, 'w.choices ~= nil and w.text ~= nil and w.text.__text == "Copy to..."');

it("Dismiss is for the character: no talent group shows the notice afterwards", () => {
  const addon = priest(GAME_CLICKS_LUA + "__wfgWorld.specGroup = 1", { savedVariables: oldShapeGroups('{ { key = "BUTTON2", action = "spell", value = "Renew" }, { key = "BUTTON3", action = "menu" } }') });
  addon.eval('ns.Options.Show("clickcast")');
  addon.eval('__click("Dismiss")');
  addon.eval("__wfgWorld.specGroup = 2");
  addon.fire("ACTIVE_TALENT_GROUP_CHANGED", 2, 1);
  expect([addon.eval(`return ${CC}.MenuClickNeedsFix()`), addon.texts(MENU_NOTICE).length], "Secondary has the shape, and no notice").toEqual([true, 0]);
});

it("Swap them fixes every talent group that has the old shape", () => {
  const addon = priest(GAME_CLICKS_LUA + "__wfgWorld.specGroup = 1", { savedVariables: 'VanguardCharDB = { clickcast = { [0] = { { key = "BUTTON2", action = "spell", value = "Flash Heal", spellID = 2061 }, { key = "BUTTON3", action = "menu" } } } }' });
  addon.eval('ns.Options.Show("clickcast")');
  expect(addon.eval('return __click("Swap them")')).toBe(true);
  // A talent group's two bindings as "Right/Middle".
  const pair = (group) => addon.eval(`local l = ${CC}.Bindings(${group}) local out = {} for _, b in ipairs(l) do out[b.key] = b.action end return out.BUTTON2 .. "/" .. out.BUTTON3`);
  expect([pair(1), pair(2)], "Primary and Secondary both have the menu on Right and the spell on Middle").toEqual(["menu/spell", "menu/spell"]);
});

it("Swap them says in chat which lists it changed, the notice says when it also fixes the other talent group, and a macro on Right click is swapped too", () => {
  const both = 'VanguardCharDB = { clickcast = { [0] = { { key = "BUTTON2", action = "macro", value = "/cast Flash Heal" }, { key = "BUTTON3", action = "menu" } } } }';
  const addon = priest(GAME_CLICKS_LUA + "__wfgWorld.specGroup = 1", { savedVariables: both });
  addon.eval('ns.Options.Show("clickcast")');
  expect(addon.texts(`${MENU_NOTICE} This also fixes Secondary talents, which have the same bindings.`).length, "the notice names the other group").toBe(1);
  addon.clearChat();
  addon.eval('__click("Swap them")');
  expect([chatHas(addon, /Unit menu moved to Right click, and what was on Right click to Middle click \(Primary talents\)\./), chatHas(addon, /\(Secondary talents\)\./)], "one line for each list changed").toEqual([true, true]);
  expect(addon.eval(`local out = {} for _, b in ipairs(${CC}.Bindings(2)) do out[b.key] = b.action end return out.BUTTON2 .. "/" .. out.BUTTON3`), "the macro went to Middle in Secondary too").toBe("menu/macro");
});

it("Copy to an empty talent group brings the old shape there, and the notice says it now fixes both", () => {
  const addon = priest(GAME_CLICKS_LUA + "__wfgWorld.specGroup = 1", { savedVariables: oldShapeGroups() });
  addon.eval('ns.Options.Show("clickcast")');
  expect(addon.texts(MENU_NOTICE).length, "to start with the notice is about Primary alone").toBe(1);
  addon.eval(`__wfgStub.frames[${copyDropdown(addon)}].set(2)`);
  expect(addon.texts(ALSO_SECONDARY).length, "the copy was shown at once").toBe(1);
});

it("Copy to a talent group that has bindings asks first, and after Replace the notice says it fixes both", () => {
  const addon = priest(GAME_CLICKS_LUA + "__wfgWorld.specGroup = 1", { savedVariables: oldShapeGroups('{ { key = "BUTTON2", action = "spell", value = "Smite" } }') });
  addon.eval('ns.Options.Show("clickcast")');
  addon.eval(`__wfgStub.frames[${copyDropdown(addon)}].set(2)`);
  addon.click("Vanguard_Question.confirm");
  expect(addon.texts(ALSO_SECONDARY).length, "the copy was shown at once").toBe(1);
});

it("a spec change applies the lists again only when it is the player's, not another group member's", () => {
  const addon = priest();
  const [, party] = applies(addon, () => addon.fire("PLAYER_SPECIALIZATION_CHANGED", "party1"));
  const [, own] = applies(addon, () => addon.fire("PLAYER_SPECIALIZATION_CHANGED", "player"));
  expect([party, own], "a party member's spec leaves the tiles' hover keys alone; yours applies once").toEqual([0, 1]);
});

// The client switches talent group (Forever: ClassTalentActiveSpecMixin:ActivateSpec starts the ApplyingTalents cast
// and calls C_SpecializationInfo.SetActiveSpecGroup, /home/user/blizz/forever/Interface/AddOns/Blizzard_PlayerSpells/
// Camelot/ClassTalents/Blizzard_ClassTalentsFrame.lua; the overlay covers only the talents window), so the switch can
// land while Vanguard's question is still open.
const switchGroup = (addon, to, from) => {
  addon.eval(`__wfgWorld.specGroup = ${to}`);
  addon.fire("ACTIVE_TALENT_GROUP_CHANGED", to, from);
};

// How many bindings a list holds.
const listSize = (addon, key) => addon.eval(`return #${CC}.Bindings(${key})`);

// The chat line an answer gives when the list it asked about is no longer shown.
const STALE = /Nothing changed: the list this asked about is no longer the one shown\. Ask again\./;

it("H44-9-50 Clear all asked on Primary and answered after a switch to Secondary changes neither list", () => {
  const addon = priest("__wfgWorld.specGroup = 1");
  addon.eval(`${CC}.Add("BUTTON3", "spell", "Flash Heal", 2061) ${CC}.CopyToSpec(2) ns.Options.Show("clickcast")`);
  addon.eval('__click("Clear all")');
  expect(addon.eval("return Vanguard_Question.title:GetText()")).toContain("Primary");
  switchGroup(addon, 2, 1);
  addon.click("Vanguard_Question.confirm");
  expect([listSize(addon, 1), listSize(addon, 2), chatHas(addon, STALE)], "both lists kept, chat says why").toEqual([1, 1, true]);
  addon.eval('__click("Clear all")');
  addon.click("Vanguard_Question.confirm");
  expect([listSize(addon, 1), listSize(addon, 2)], "asked again on Secondary, Clear empties Secondary").toEqual([1, 0]);
});

it("H44-9-50 Import's Replace asked on Primary and answered after the switch imports nowhere", () => {
  const addon = priest("__wfgWorld.specGroup = 1");
  addon.eval(`${CC}.Add("BUTTON3", "spell", "Flash Heal", 2061) ${CC}.Add("BUTTON4", "spell", "Renew", 139) ${CC}.CopyToSpec(2)`);
  const text = addon.eval('return ns.Serialize.Encode("clickcast", { bindings = { { key = "BUTTON1", action = "target" } } })');
  addon.eval('ns.Options.Show("clickcast") __click("Import")');
  addon.type("Vanguard_TextEdit", text);
  addon.click("Vanguard_TextDialog.primary");
  switchGroup(addon, 2, 1);
  addon.click("Vanguard_Question.confirm");
  expect([listSize(addon, 1), listSize(addon, 2), chatHas(addon, STALE), chatHas(addon, /Imported/)]).toEqual([2, 2, true, false]);
});

it("H44-9-50 a starter layout's Replace asked on Primary and answered after the switch leaves Secondary's own clicks", () => {
  const addon = priest("__wfgWorld.specGroup = 1");
  addon.eval(`${CC}.Add("BUTTON4", "spell", "TEST-ONLY PrimaryOwn")`);
  switchGroup(addon, 2, 1);
  addon.eval(`${CC}.Add("BUTTON5", "spell", "TEST-ONLY SecondaryOwn")`);
  switchGroup(addon, 1, 2);
  addon.eval('ns.Options.RebuildPage("clickcast") ns.Options.Show("clickcast") __click("Starter layout...") __click("Damage or tank")');
  expect(addon.eval("return Vanguard_Question:IsShown()"), "own clicks: it asks").toBe(true);
  switchGroup(addon, 2, 1);
  addon.click("Vanguard_Question.confirm");
  expect([bindings(addon).BUTTON5, chatHas(addon, STALE)], "Secondary's own click stays").toEqual(["spell:TEST-ONLY SecondaryOwn:nil:nil", true]);
  switchGroup(addon, 1, 2);
  expect(bindings(addon).BUTTON4, "and Primary's too").toBe("spell:TEST-ONLY PrimaryOwn:nil:nil");
});

it("H44-9-50 Undo asked on Primary and answered after the switch puts nothing back", () => {
  const addon = priest("__wfgWorld.specGroup = 1");
  addon.eval(`${CC}.Add("BUTTON4", "spell", "TEST-ONLY PrimaryOwn") ns.ClickCastPresets.Apply("select")`);
  switchGroup(addon, 2, 1);
  addon.eval(`${CC}.Add("BUTTON5", "spell", "TEST-ONLY SecondaryOwn") ns.ClickCastPresets.Apply("select")`);
  switchGroup(addon, 1, 2);
  addon.eval('ns.Options.RebuildPage("clickcast") ns.Options.Show("clickcast") __click("Undo")');
  const asked = addon.eval("return Vanguard_Question:IsShown()");
  switchGroup(addon, 2, 1);
  addon.click("Vanguard_Question.confirm");
  expect([asked, bindings(addon).BUTTON5, chatHas(addon, STALE)], "Secondary keeps the layout").toEqual([true, undefined, true]);
});

it("H44-9-50 a typed spell's Bind answered after the switch binds nothing", () => {
  const addon = priest("__wfgWorld.specGroup = 1");
  addon.eval('ns.Options.Show("clickcast")');
  addon.click(widget(addon, 'w.key == "shift-BUTTON2" and w.iconFrame ~= nil and w.empty ~= nil'));
  addon.wheel("Vanguard_SpellPicker", -9);
  addon.click(widget(addon, 'w.item ~= nil and w.chevron ~= nil and w:IsShown() and w.text.__text == "Type a spell name..."'));
  addon.type("Vanguard_TextEdit", "Renew");
  switchGroup(addon, 2, 1);
  addon.click("Vanguard_TextDialog.primary");
  expect([listSize(addon, 1), listSize(addon, 2), chatHas(addon, STALE)]).toEqual([0, 0, true]);
});

it("H44-9-50 Retail: Copy to spec 3 asked on spec 1 and answered on spec 2 copies nothing; a party member's spec event does not count", () => {
  const addon = priest("GetNumSpecializations = function() return 3 end __wfgSpec = 1 GetSpecialization = function() return __wfgSpec end", { client: RETAIL_CLIENT });
  addon.eval(`__wfgSpec = 3 ${CC}.Add("BUTTON4", "spell", "TEST-ONLY Three") __wfgSpec = 2 ${CC}.Add("BUTTON5", "spell", "TEST-ONLY Two")`);
  addon.eval(`__wfgSpec = 1 ${CC}.Add("BUTTON3", "spell", "TEST-ONLY One")`);
  // The keys of spec 3's list.
  const three = () => addon.eval(`local out = {} for _, b in ipairs(${CC}.Bindings(3)) do out[#out + 1] = b.key end return out`);
  addon.eval('ns.Options.Show("clickcast") __click("Copy to spec...") __click("Copy to spec 3")');
  addon.eval("__wfgSpec = 2");
  addon.fire("PLAYER_SPECIALIZATION_CHANGED", "player");
  addon.click("Vanguard_Question.confirm");
  expect([three(), chatHas(addon, STALE)], "spec 3 keeps its own").toEqual([["BUTTON4"], true]);
  addon.eval('__click("Copy to spec...") __click("Copy to spec 3")');
  addon.fire("PLAYER_SPECIALIZATION_CHANGED", "party1");
  addon.click("Vanguard_Question.confirm");
  expect(three(), "asked on spec 2: Replace copies spec 2's list").toEqual(["BUTTON5"]);
});

it("H45-6-51 a typed spell's Bind answered after a talent group switch says so, binds nothing and puts the text dialog away", () => {
  const addon = priest("__wfgWorld.specGroup = 1");
  addon.eval('ns.Options.Show("clickcast")');
  addon.click(widget(addon, 'w.key == "shift-BUTTON2" and w.iconFrame ~= nil and w.empty ~= nil'));
  addon.wheel("Vanguard_SpellPicker", -9);
  addon.click(widget(addon, 'w.item ~= nil and w.chevron ~= nil and w:IsShown() and w.text.__text == "Type a spell name..."'));
  addon.type("Vanguard_TextEdit", "Renew");
  switchGroup(addon, 2, 1);
  addon.click("Vanguard_TextDialog.primary");
  expect([chatHas(addon, STALE), addon.eval("return Vanguard_TextDialog:IsShown()"), listSize(addon, 2)]).toEqual([true, false, 0]);
});
