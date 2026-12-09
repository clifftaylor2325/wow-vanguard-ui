// clickcast: the spell catalog, binding records and the no-typing options page,
// in the TEST-ONLY headless client (scripts/lib/lua-harness.mjs).

import { expect, it } from "vitest";
import { CLICK_LUA, GAME_CLICKS_LUA, RAID_ENV, UNITS_ENV, chatHas, isTok, loggedIn } from "./helpers.mjs";
import { CC, CS, applies, bindings, cell, enterBinds, priestly, widget } from "./clickcast-helpers.mjs";

// A logged-in priest with the spellbook above, on the click-casting page when asked.
const priest = (extra = "", opts = {}) => priestly(loggedIn(CLICK_LUA + extra, opts));

// The visible picker row whose text reads exactly `text`.
const pickerRow = (addon, text) => widget(addon, `w.item ~= nil and w.chevron ~= nil and w:IsShown() and w.text.__text == "${text}"`);

// A picker row's rank chevron.
const chevron = (addon, row) => widget(addon, `w.__parent == __wfgStub.frames[${row}] and w.text ~= nil and type(w.text.__text) == "string" and w.text.__text:sub(1, 5) == "Ranks"`);

// The text dialog's primary button (Bind or Import), clicked.
const confirm = (addon) => addon.eval('local f = Vanguard_TextDialog f.primary:GetScript("OnClick")(f.primary)');

// The texts drawn inside a widget, as a list.
const textsIn = (addon, id) => addon.eval(`local out = {} for _, c in ipairs(__wfgStub.frames) do if c.__parent == __wfgStub.frames[${id}] and type(c.__text) == "string" and c:IsShown() then out[#out + 1] = c.__text end end return out`);

// Saved variables with click casting on the unit frames too, so bindings have frames to land on.
const WITH_FRAMES = "VanguardDB = { profiles = { Default = { ClickCast = { unitFrames = true } } } }";

it("the spell catalog folds ranks and sorts the spellbook into healer groups", () => {
  const addon = priest();
  const fh = addon.eval(`local s = ${CS}.Spell("Flash Heal") return { id = s.spellID, max = s.maxRank, ranks = #s.ranks, first = s.ranks[1].rank, icon = s.icon }`);
  expect(fh).toMatchObject({ id: 9472, max: 2, ranks: 2, first: 1, icon: "Interface\\Icons\\TEST-ONLY-FH2" });
  const groups = addon.eval(`local g, out = ${CS}.Groups(), {} for name, list in pairs(g) do out[name] = {} for i, s in ipairs(list) do out[name][i] = s.name end end return out`);
  expect(groups.heals).toEqual(["Flash Heal", "Renew", "Lesser Heal", "Heal", "Greater Heal"]);
  expect(groups.cleanse).toEqual(["Power Word: Shield", "Dispel Magic", "Cure Disease"]);
  expect(groups.buffs).toEqual(["Power Word: Fortitude"]);
  expect(groups.other).toEqual(["Resurrection"]);
  expect(addon.eval(`return ${CS}.Spell("Spirit Tap") == nil and ${CS}.Spell("Elune's Grace") == nil`), "passives and off-spec entries are not listed").toBe(true);
  addon.eval("C_Spell.IsSpellHelpful = nil");
  expect(addon.eval(`local out = {} for i, s in ipairs(${CS}.Groups().other) do out[i] = s.name end return out`), "without IsSpellHelpful the class table alone decides, and the rest is Other").toEqual(["Resurrection", "Smite"]);
  const layout = addon.eval(`local l, out = ${CS}.Layout(), {} for k, b in pairs(l) do out[k] = b.action .. ":" .. tostring(b.value) end return out`);
  expect(layout).toMatchObject({ BUTTON1: "target:nil", BUTTON2: "menu:nil", BUTTON3: "spell:Flash Heal", "alt-BUTTON2": "spell:Resurrection" });
  expect(addon.eval(`return ${CS}.HasLayout(), ${CS}.ClassName()`)).toBe(true);
  expect(addon.eval(`return ${CS}.ClassName()`)).toBe("Priest");
  addon.world.learn(596, { name: "Prayer of Healing", rank: 1, helpful: true });
  expect(addon.eval(`return #${CS}.Groups().heals`), "learning a spell rebuilds the catalog").toBe(6);
  addon.eval('C_SpellBook.GetNumSpellBookSkillLines = function() return 2 end');
  addon.fire("LEARNED_SPELL_IN_SKILL_LINE");
  expect(addon.eval(`return #${CS}.Catalog().spells`), "a skill line the client won't describe is skipped").toBe(12);
  addon.eval("C_Spell.GetSpellInfo = nil");
  addon.fire("PLAYER_ENTERING_WORLD");
  expect(addon.eval(`return #${CS}.Catalog().spells`), "without spell details nothing is listed").toBe(0);
  addon.eval("C_SpellBook = nil");
  addon.fire("SPELLS_CHANGED");
  expect(addon.eval(`return #${CS}.Catalog().spells, ${CS}.HasLayout()`), "without the spellbook API the catalog is empty").toBe(0);
  addon.eval('__wfgWorld.units.player.class = "WARRIOR" UnitClass = nil');
  expect(addon.eval(`return ${CS}.HasLayout()`)).toBe(false);
  expect(addon.eval(`return ${CS}.ClassName()`), "without UnitClass the button still has a name").toBe("Class");
  addon.eval('UnitClass = function() return nil, 42 end');
  expect(addon.eval(`return ${CS}.PlayerClass()`), "a non-string class token is ignored").toBe(null);
});

// TEST-ONLY: the priest's spellbook on a German client (names faked; only their being different matters).
const PRIEST_DE = [
  [2061, { name: "Blitzheilung", rank: 1, helpful: true }], [139, { name: "Erneuerung", rank: 1, helpful: true }],
  [17, { name: "Machtwort: Schild", rank: 1, helpful: true }], [527, { name: "Magiebannung", rank: 1, helpful: true }],
  [1243, { name: "Machtwort: Seelenstärke", rank: 1, helpful: true }], [2006, { name: "Auferstehung", rank: 1, helpful: true }],
  [2060, { name: "Große Heilung", rank: 1, helpful: true }], [528, { name: "Krankheit heilen", rank: 1, helpful: true }],
  [585, { name: "Göttliche Pein", rank: 1, helpful: false }],
];

it("on a German client the groups and the starter layout find the spells by id, under the client's names", () => {
  const addon = loggedIn(CLICK_LUA + '__wfgWorld.locale = "deDE"');
  addon.eval('__wfgWorld.units.player.class = "PRIEST" __wfgWorld.units.player.className = "Priester"');
  for (const [id, fields] of PRIEST_DE) addon.world.learn(id, fields);
  const groups = addon.eval(`local g, out = ${CS}.Groups(), {} for name, list in pairs(g) do out[name] = {} for i, s in ipairs(list) do out[name][i] = s.name end end return out`);
  expect(groups.heals, "the heals by their German names").toEqual(["Blitzheilung", "Erneuerung", "Große Heilung"]);
  expect(groups.cleanse).toEqual(["Machtwort: Schild", "Magiebannung", "Krankheit heilen"]);
  expect(groups.buffs).toEqual(["Machtwort: Seelenstärke"]);
  expect(groups.other, "Resurrection is in no class group; the damage spell is left out").toEqual(["Auferstehung"]);
  const layout = addon.eval(`local l, out = ${CS}.Layout(), {} for k, b in pairs(l) do out[k] = b.action .. ":" .. tostring(b.value) end return out`);
  expect(layout, "the layout binds the German names").toMatchObject({ BUTTON3: "spell:Blitzheilung", "shift-BUTTON1": "spell:Große Heilung", "alt-BUTTON2": "spell:Auferstehung" });
  expect(addon.eval(`return ${CS}.ClassName()`), "the button names the class as the client does").toBe("Priester");
  addon.eval(`${CC}.ApplyLayout(${CS}.Layout())`);
  expect(bindings(addon).BUTTON3, "applied, it binds the spell's German name and its id").toBe("spell:Blitzheilung:2061:nil");
});

it("a name-bound spell made in another client language casts by the name this client gives its id", () => {
  const addon = priest("__wfgWorld.spec = 1", {
    // TEST-ONLY saved bindings made on an English client: Renew by its English name and id.
    savedVariables: WITH_FRAMES + ' VanguardCharDB = { clickcast = { [1] = { { key = "shift-BUTTON2", action = "spell", value = "Renew", spellID = 139 } } } }',
  });
  // The shift-right-click spell attribute on the first click-cast frame.
  const attr = () => addon.eval(`return ${CC}.frames[1]:GetAttribute("shift-spell2")`);
  expect(attr(), "a name the client knows stays as saved").toBe("Renew");
  addon.eval(`__wfgWorld.spells[139].name = "Erneuerung" ${CC}.ApplyAll()`);
  expect(attr(), "the German client gets its own name for the id").toBe("Erneuerung");
  expect(bindings(addon)["shift-BUTTON2"], "the saved name is left as it was").toBe("spell:Renew:139:nil");
});

it("a layout spell the client can't name is left out, not bound under an English name", () => {
  const addon = priest();
  addon.eval("__wfgWorld.spells[2061] = nil");
  const layout = addon.eval(`local l, out = ${CS}.Layout(), {} for k, b in pairs(l) do out[k] = b.action .. ":" .. tostring(b.value) end return out`);
  expect([layout.BUTTON3, layout["alt-BUTTON2"]], "Flash Heal unknown: no middle-click binding; the rest stay").toEqual([undefined, "spell:Resurrection"]);
});

it("ns.SpellName: the client's name for an id through C_Spell, else the old global; nil when hidden or unknown", () => {
  const addon = priest();
  // Runs setup, then asks for Renew's name.
  const name = (setup) => addon.eval(`${setup} return ns.SpellName(139)`);
  expect(name(""), "through C_Spell").toBe("Renew");
  expect(name("C_Spell.GetSpellName = function() return __wfgWorld.secret('Renew') end"), "a hidden name is no name").toBe(null);
  expect(name("C_Spell.GetSpellName = nil"), "the old global without C_Spell's call").toBe("Renew");
  expect(name("GetSpellInfo = function() return __wfgWorld.secret('Renew') end"), "a hidden name from the old global is none either").toBe(null);
  expect(name("GetSpellInfo = nil"), "a client with neither").toBe(null);
  expect(addon.eval("C_Spell = nil return ns.SpellNames({ 139, 2061 })"), "the list form leaves out what the client can't name").toEqual({});
});

it("the spell catalog listens for new spells by an event Forever has, so login reports no error", () => {
  const addon = priest();
  expect(addon.eval('local out = "" for _, e in ipairs(ns.errors) do out = out .. e.text .. ";" end return out'), "no 'not on this client' report at login").toBe("");
  expect(addon.eval(`return #${CS}.Catalog().spells`)).toBe(11);
  addon.eval('C_SpellBook.GetNumSpellBookSkillLines = function() return 0 end');
  addon.fire("LEARNED_SPELL_IN_SKILL_LINE");
  expect(addon.eval(`return #${CS}.Catalog().spells`), "a spell learned into a skill line rebuilds the catalog").toBe(0);
});

it("bindings carry spell ids and ranks, move, copy, export and import", () => {
  const addon = priest("__wfgWorld.spec = 1", {
    // TEST-ONLY saved bindings from an older version: a spell by name only; click casting on the unit frames too.
    savedVariables: WITH_FRAMES + ' VanguardCharDB = { clickcast = { [1] = { { key = "BUTTON4", action = "spell", value = "Renew" } } } }',
  });
  expect(bindings(addon).BUTTON4, "an old name-only binding gets its spell id once").toBe("spell:Renew:139:nil");
  addon.eval(`${CC}.Add("ctrl-BUTTON2", "spell", "Flash Heal", 2061, 1) ${CC}.Add("shift-BUTTON1", "spell", "Flash Heal", 9472) ${CC}.Add("BUTTON5", "focus") ${CC}.Add("SHIFT-Q", "assist")`);
  // An attribute expression read off the first click-cast frame (f).
  const attrs = (lua) => addon.eval(`local f = ${CC}.frames[1] return ${lua}`);
  expect(attrs('f:GetAttribute("ctrl-spell2")'), "a picked rank casts by its spell id").toBe(2061);
  expect(attrs('f:GetAttribute("shift-spell1")'), "no rank casts by name, so a new rank applies by itself").toBe("Flash Heal");
  expect(attrs('f:GetAttribute("type5") .. "/" .. f:GetAttribute("*type-vg5")'), "hover keys use the * prefix so modified presses find them").toBe("focus/assist");
  expect(addon.eval(`return ${CC}.ActionText(${CC}.Binding("ctrl-BUTTON2")) .. "|" .. ${CC}.ActionText(${CC}.Binding("BUTTON5")) .. "|" .. ${CC}.ActionText(${CC}.Binding("SHIFT-Q"))`)).toBe("Flash Heal (Rank 1)|Focus|Assist");
  addon.eval(`${CC}.CopyToSpec(2)`);
  expect(addon.eval(`return #${CC}.Bindings(2), ${CC}.Bindings(2)[1].key`)).toBe(5);
  const text = addon.eval(`return ${CC}.Export()`);
  expect(/^VG1:clickcast:/.test(text)).toBe(true);
  addon.eval(`${CC}.Clear()`);
  expect(addon.eval(`return #${CC}.Bindings(), ${CC}.frames[1]:GetAttribute("type5")`)).toBe(0);
  expect(addon.eval(`return ${CC}.Import(${JSON.stringify(text)})`), "importing brings them back").toBe(5);
  expect(bindings(addon)["ctrl-BUTTON2"]).toBe("spell:Flash Heal:2061:1");
  expect(addon.eval(`local n, err = ${CC}.Import("garbage") return err`)).toBe("not a Vanguard profile string");
  expect(addon.eval(`local n, err = ${CC}.Import(ns.Serialize.Encode("profile", { a = 1 })) return err`)).toBe("not a click-casting string");
  const odd = addon.eval(`return ns.Serialize.Encode("clickcast", { bindings = { { key = 1 }, { key = "BUTTON4", action = "target" } } })`);
  expect(addon.eval(`return ${CC}.Import(${JSON.stringify(odd)})`), "malformed entries are skipped").toBe(1);
  const spoof = addon.eval(`return ns.Serialize.Encode("clickcast", { bindings = { { key = "BUTTON4", action = "macro", value = "|cffff0000Reset|r" }, { key = "BUTTON5", action = "spell", value = "|Hitem:1|h[x]|h" } } })`);
  addon.eval(`${CC}.Import(${JSON.stringify(spoof)})`);
  expect(addon.eval(`return { ${CC}.ActionText(${CC}.Binding("BUTTON4")), ${CC}.ActionText(${CC}.Binding("BUTTON5")), ${CC}.Binding("BUTTON4").value }`), "H28-3-1: an imported string's | shows as typed, never as a colour or link; the macro itself is kept").toEqual(["Macro: ||cffff0000Reset||r", "||Hitem:1||h[x]||h", "|cffff0000Reset|r"]);
  addon.eval(`${CC}.ApplyLayout(${CS}.Layout())`);
  expect(bindings(addon)).toMatchObject({ BUTTON1: "target:nil:nil:nil", BUTTON2: "menu:nil:nil:nil", "alt-BUTTON2": "spell:Resurrection:2006:nil" });
  expect(bindings(addon).BUTTON3.startsWith("spell:Flash Heal:"), "the layout's spells bind by name").toBe(true);
  addon.eval('__wfgWorld.bindings.TOGGLEGAMEMENU = { "ESCAPE" }');
  expect(addon.eval(`return ${CC}.Collision("1") .. "|" .. tostring(${CC}.Collision("SHIFT-Q")) .. "|" .. ${CC}.Collision("ESCAPE") .. "|" .. tostring(${CC}.Collision("ctrl-BUTTON2"))`)).toBe("Action bar 1 slot 1|nil|togglegamemenu|nil");
  addon.eval('__wfgWorld.bindings.MULTIACTIONBAR1BUTTON2 = { "F" }');
  expect(addon.eval(`return ${CC}.Collision("F")`)).toBe("Action bar 2 slot 2");
  addon.eval("GetBindingAction = nil");
  expect(addon.eval(`return ${CC}.Collision("1")`)).toBe(null);
  addon.eval("C_Spell.GetSpellInfo = nil");
  addon.eval(`${CC}.Add("BUTTON4", "spell", "Renew")`);
  expect(bindings(addon).BUTTON4, "the old GetSpellInfo global also answers ids").toBe("spell:Renew:139:nil");
  expect(addon.eval(`local ok, err = ${CC}.Add("BUTTON4", "spell", "") return err`)).toBe("pick a spell");
});

it("a fight closes the spell picker, so it can't hold the keyboard through combat", () => {
  const addon = priest();
  addon.eval('ns.Options.Show("clickcast")');
  addon.click(cell(addon, "ctrl-BUTTON2"));
  expect(addon.frame("Vanguard_SpellPicker").visible, "open before the fight").toBe(true);
  addon.world.combat(true);
  expect(addon.frame("Vanguard_SpellPicker").visible, "closed as the fight starts").toBe(false);
  expect(addon.eval("return Vanguard_SpellPicker.catcher:IsShown()"), "and its click catcher").toBe(false);
});

it("the hover-key rows start under the Add key box and the card's title", () => {
  const addon = priest();
  addon.eval('ns.Options.Show("clickcast")');
  expect(addon.eval(`for _, w in ipairs(__wfgStub.frames) do
    if w.add and w.view and w.rows then return w.add:GetLeft() - w.view:GetLeft() end end`)).toBe(0);
});

it("the grid picks spells from the spellbook, with ranks, drops and clears", () => {
  const addon = priest();
  addon.eval('ns.Options.Show("clickcast")');
  expect(addon.frames("w.key ~= nil and w.iconFrame ~= nil and w.empty ~= nil").length, "five mouse buttons by four modifiers").toBe(20);
  addon.click(cell(addon, "ctrl-BUTTON2"));
  expect(addon.frame("Vanguard_SpellPicker").visible, "clicking a cell opens the picker").toBe(true);
  expect(addon.texts("HEALS").length === 1 && addon.texts("ACTIONS").length === 0, "groups are headed; the actions are further down").toBe(true);
  addon.eval("Vanguard_SpellPicker.SetPropagateKeyboardInput = function(self, v) self.__passed = v end");
  addon.eval('Vanguard_SpellPicker.__scripts.OnKeyDown(Vanguard_SpellPicker, "A")');
  expect(addon.frame("Vanguard_SpellPicker").visible && addon.eval("return Vanguard_SpellPicker.__passed"), "other keys pass through").toBe(true);
  addon.eval("Vanguard_SpellPicker.__passed = nil");
  addon.world.combat(true);
  addon.eval('Vanguard_SpellPicker.__scripts.OnKeyDown(Vanguard_SpellPicker, "A")');
  expect(addon.eval("return Vanguard_SpellPicker.__passed"), "in combat the picker never calls the protected key pass-through").toBe(null);
  addon.world.combat(false);
  addon.eval('Vanguard_SpellPicker.__scripts.OnKeyDown(Vanguard_SpellPicker, "ESCAPE")');
  expect(addon.frame("Vanguard_SpellPicker").visible, "Escape closes the picker").toBe(false);
  expect(addon.eval("return Vanguard_SpellPicker.catcher:IsShown()"), "and its click catcher").toBe(false);
  addon.click(cell(addon, "ctrl-BUTTON2"));
  expect(addon.eval("return Vanguard_SpellPicker.catcher:IsShown()"), "an open picker has a catcher behind it").toBe(true);
  expect(addon.eval("return Vanguard_SpellPicker:GetParent() == UIParent"), "the picker is not reparented under its anchor (the game could move it below the catcher)").toBe(true);
  addon.eval("Vanguard_SpellPicker.catcher.__scripts.OnClick(Vanguard_SpellPicker.catcher)");
  expect(addon.frame("Vanguard_SpellPicker").visible, "clicking outside closes it").toBe(false);
  addon.click(cell(addon, "ctrl-BUTTON2"));
  addon.eval(`local c = __wfgStub.frames[${cell(addon, "ctrl-BUTTON2")}] c:Hide() c:Show()`);
  expect(addon.frame("Vanguard_SpellPicker").visible, "the picker goes when its anchor hides (page or window closed)").toBe(false);
  addon.click(cell(addon, "ctrl-BUTTON2"));
  addon.click(pickerRow(addon, "Flash Heal"));
  expect(bindings(addon)["ctrl-BUTTON2"], "picking a spell binds its highest rank by name").toBe("spell:Flash Heal:9472:nil");
  expect(addon.frame("Vanguard_SpellPicker").visible).toBe(false);
  addon.click(cell(addon, "ctrl-BUTTON2"));
  addon.click(chevron(addon, pickerRow(addon, "Flash Heal")));
  expect(addon.texts("Rank 1").length, "the chevron opens the ranks").toBe(1);
  addon.click(pickerRow(addon, "Rank 1"));
  expect(bindings(addon)["ctrl-BUTTON2"], "a rank binds by its own id").toBe("spell:Flash Heal:2061:1");
  expect(textsIn(addon, cell(addon, "ctrl-BUTTON2")), "the cell shows the spell and rank").toContain("Flash Heal (Rank 1)");
  addon.click(cell(addon, "ctrl-BUTTON2"), "RightButton");
  expect(bindings(addon)["ctrl-BUTTON2"], "right-click clears the cell").toBe(undefined);
  addon.click(cell(addon, "ctrl-BUTTON2"));
  addon.click(chevron(addon, pickerRow(addon, "Flash Heal")));
  expect(addon.texts("Rank 1").length, "the chevron closes them again").toBe(0);
  addon.type("Vanguard_SpellPicker.search", "ren");
  expect(addon.texts("Flash Heal").length === 0 && pickerRow(addon, "Renew") !== undefined, "the search narrows the list").toBe(true);
  addon.type("Vanguard_SpellPicker.search", "");
  addon.wheel("Vanguard_SpellPicker", -1);
  expect(addon.eval("return Vanguard_SpellPicker.offset"), "the wheel scrolls the list").toBe(3);
  expect(addon.texts("scroll for more").length).toBe(1);
  addon.wheel("Vanguard_SpellPicker", 5);
  expect(addon.eval("return Vanguard_SpellPicker.offset"), "and stops at the top").toBe(0);
  addon.click(widget(addon, 'w.item ~= nil and w.chevron ~= nil and w:IsShown() and w.item.header ~= nil'));
  expect(addon.frame("Vanguard_SpellPicker").visible, "a header does nothing").toBe(true);
  addon.hover(pickerRow(addon, "Renew"));
  expect(addon.eval("return GameTooltip.__spellId"), "hovering a spell shows its tooltip").toBe(139);
  addon.hover(widget(addon, 'w.item ~= nil and w.chevron ~= nil and w:IsShown() and w.item.header ~= nil'));
  addon.hover(null);
  addon.eval('__wfgWorld.cursor = { type = "spell", id = 139 }');
  addon.click(cell(addon, "alt-BUTTON1"));
  expect(bindings(addon)["alt-BUTTON1"], "a spell dropped on a cell binds it").toBe("spell:Renew:139:nil");
  expect(addon.eval("return __wfgWorld.cursor")).toBe(null);
  addon.eval('__wfgWorld.cursor = { type = "spell", id = 2061 }');
  addon.click(cell(addon, "ctrl-BUTTON1"));
  expect(bindings(addon)["ctrl-BUTTON1"], "a lower rank dropped on a cell binds that rank").toBe("spell:Flash Heal:2061:1");
  expect(addon.eval(`return ${CC}.Binding("ctrl-BUTTON1").rank and 1`), "and casts by its id").toBe(1);
  addon.eval('__wfgWorld.cursor = { type = "spell", id = 9472 }');
  addon.click(cell(addon, "ctrl-BUTTON1"));
  expect(bindings(addon)["ctrl-BUTTON1"], "the top rank still binds by name").toBe("spell:Flash Heal:9472:nil");
  addon.eval('__wfgWorld.cursor = { type = "item", id = 1 }');
  addon.eval(`local c = __wfgStub.frames[${cell(addon, "alt-BUTTON2")}] c:GetScript("OnReceiveDrag")(c)`);
  expect(bindings(addon)["alt-BUTTON2"], "an item on the cursor isn't a spell").toBe(undefined);
  addon.eval('__wfgWorld.cursor = { type = "spell", id = 99999 }');
  addon.click(cell(addon, "alt-BUTTON2"));
  expect(bindings(addon)["alt-BUTTON2"], "an unknown spell on the cursor is ignored").toBe(undefined);
  addon.eval("__wfgWorld.cursor = nil GameTooltip.__spellId = nil");
  addon.hover(cell(addon, "alt-BUTTON1"));
  expect(addon.eval("return GameTooltip.__spellId"), "hovering a cell shows its spell").toBe(139);
  addon.hover(null);
  addon.eval("GameTooltip.SetSpellByID = nil");
  addon.hover(cell(addon, "alt-BUTTON1"));
  addon.hover(null);
});

it("the picker's actions, macros and typed names; the extra modifier columns", () => {
  const addon = priest();
  addon.eval('ns.Options.Show("clickcast")');
  addon.click(cell(addon, "shift-BUTTON2"));
  addon.wheel("Vanguard_SpellPicker", -9);
  addon.click(pickerRow(addon, "Target"));
  expect(bindings(addon)["shift-BUTTON2"]).toBe("target:nil:nil:nil");
  addon.click(cell(addon, "shift-BUTTON2"));
  addon.wheel("Vanguard_SpellPicker", -9);
  addon.click(pickerRow(addon, "Macro..."));
  expect(addon.frame("Vanguard_TextDialog").visible && addon.texts("Bind").length === 1, "Macro... asks in the text dialog").toBe(true);
  addon.type("Vanguard_TextEdit", "/cast [@mouseover] TEST-ONLY Heal");
  confirm(addon);
  expect(bindings(addon)["shift-BUTTON2"]).toBe("macro:/cast [@mouseover] TEST-ONLY Heal:nil:nil");
  expect(addon.frame("Vanguard_TextDialog").visible).toBe(false);
  addon.click(cell(addon, "shift-BUTTON2"));
  addon.wheel("Vanguard_SpellPicker", -9);
  addon.click(pickerRow(addon, "Type a spell name..."));
  addon.type("Vanguard_TextEdit", "  TEST-ONLY Unknown  ");
  confirm(addon);
  expect(bindings(addon)["shift-BUTTON2"], "a typed name is trimmed and bound as it is").toBe("spell:TEST-ONLY Unknown:nil:nil");
  expect(textsIn(addon, widget(addon, `w.__parent == __wfgStub.frames[${cell(addon, "shift-BUTTON2")}] and w.letter ~= nil`)), "a spell without an icon shows its initial").toContain("T");
  addon.click(cell(addon, "shift-BUTTON2"));
  addon.wheel("Vanguard_SpellPicker", -9);
  addon.click(pickerRow(addon, "Macro..."));
  addon.type("Vanguard_TextEdit", "   ");
  confirm(addon);
  expect(addon.frame("Vanguard_TextDialog").visible, "an empty macro isn't bound and the dialog stays").toBe(true);
  addon.eval("ns.HideText()");
  addon.eval('__click("More modifiers")');
  expect(addon.frames("w.key ~= nil and w.iconFrame ~= nil and w.empty ~= nil and w:IsVisible()").length, "three more columns").toBe(35);
  expect(cell(addon, "ctrl-shift-BUTTON1") !== undefined).toBe(true);
  addon.eval('__click("Fewer modifiers")');
  expect(addon.frames("w.key ~= nil and w.iconFrame ~= nil and w.empty ~= nil and w:IsVisible()").length).toBe(20);
});

it("a starter layout, hover keys with collision notes, and the test tile", () => {
  const addon = priest();
  // The starter layout (clickcast-presets.test.mjs tests its picker) is put on before the page is built, so the
  // finders below find this page's widgets.
  addon.eval('ns.ClickCastPresets.Apply("select") ns.Options.Show("clickcast")');
  addon.eval('ns.Options.ShowTab("Keys while hovering a frame")');
  expect(bindings(addon)).toMatchObject({ BUTTON1: "target:nil:nil:nil", "ctrl-BUTTON1": "spell:Dispel Magic:527:nil" });
  expect(bindings(addon).BUTTON3.startsWith("spell:Flash Heal:")).toBe(true);
  const add = widget(addon, 'w.caption == "Add key" and w.onKey ~= nil');
  expect(addon.texts("No hover keys yet. Add one, press the key, pick the spell.").length).toBe(1);
  addon.click(add);
  addon.keys({ shift: true });
  addon.key(add, "Q");
  addon.keys({ shift: false });
  expect(addon.frame("Vanguard_SpellPicker").visible, "a pressed key opens the picker").toBe(true);
  addon.click(pickerRow(addon, "Renew"));
  expect(bindings(addon)["SHIFT-Q"]).toBe("spell:Renew:139:nil");
  expect(addon.texts("Shift + Q").length, "the row names the key without the (hover) tail").toBe(1);
  addon.eval(`${CC}.Add("1", "spell", "Greater Heal", 2060)`);
  addon.eval("ns.Options.Refresh()");
  expect(addon.texts("also Action bar 1 slot 1").length, "a key the action bar uses says so").toBe(1);
  addon.click(add);
  addon.eval(`local a = __wfgStub.frames[${add}] a:GetScript("OnMouseDown")(a, "RightButton")`);
  expect(addon.texts("That's a mouse button: it lives in the Click casting grid.").length).toBe(1);
  for (let i = 1; i <= 9; i++) addon.eval(`${CC}.Add("F${i}", "target")`);
  addon.eval("ns.Options.Refresh()");
  expect(addon.frames("w.keyText ~= nil and w.remove ~= nil and w:IsShown()").length, "H44-9-53: every key has its row, past the eight in view too").toBe(11);
  addon.eval(`${CC}.Remove("SHIFT-Q")`);
  const q = widget(addon, 'w.key == "1" and w.remove ~= nil and w.keyText ~= nil');
  addon.eval(`__wfgStub.frames[${q}].remove:GetScript("OnClick")()`);
  expect(bindings(addon)["1"], "Remove removes the row's binding").toBe(undefined);
  addon.eval("ns.Client = ns.Client or {} ns.Client.ProbeSnippets = function() return false end ns.Options.Refresh()");
  expect(addon.texts("This client can't compile the secure code hover keys need; mouse bindings still work.").length).toBe(1);
  addon.eval("ns.Client.ProbeSnippets = nil");
  const tile = widget(addon, "w.result ~= nil and w.bar ~= nil");
  addon.hover(tile);
  expect(addon.eval(`return __wfgStub.frames[${tile}].result:GetText()`)).toBe("Press a key or click...");
  addon.key(tile, "LSHIFT");
  expect(addon.eval(`return __wfgStub.frames[${tile}].result:GetText()`), "a lone modifier waits").toBe("Press a key or click...");
  addon.key(tile, "F1");
  expect(addon.eval(`return __wfgStub.frames[${tile}].result:GetText()`).replace(/\|c[0-9a-f]{8}|\|r/g, ""), "H45-19-R2: a Target hover key says the game won't run it").toBe("F1 -> Target on Tester  (does nothing: the game won't run it from a key)");
  addon.click(tile, "MiddleButton");
  expect(addon.eval(`return __wfgStub.frames[${tile}].result:GetText()`)).toBe("Middle click -> Flash Heal on Tester");
  addon.click(tile, "RightButton");
  expect(addon.eval(`return __wfgStub.frames[${tile}].result:GetText()`), "the layout's right click is the unit menu").toBe("Right click -> Unit menu on Tester");
  addon.click(tile, "Button9");
  expect(addon.eval(`return __wfgStub.frames[${tile}].result:GetText()`), "H45-19-1: a button no binding takes has nothing bound").toBe("Button 9 -> nothing bound");
  addon.wheel(tile, 1);
  expect(addon.eval(`return __wfgStub.frames[${tile}].result:GetText()`)).toBe("Wheel up -> nothing bound");
  addon.hover(null);
  addon.eval("UnitName = nil ns.Options.Refresh()");
  addon.hover(tile);
  addon.key(tile, "F2");
  expect(addon.eval(`return __wfgStub.frames[${tile}].result:GetText()`).replace(/\|c[0-9a-f]{8}|\|r/g, "")).toBe("F2 -> Target on you  (does nothing: the game won't run it from a key)");
  addon.hover(null);
  // How many bindings this spec has.
  const count = () => addon.eval(`return #${CC}.Bindings()`);
  addon.eval('return __click("Clear all")');
  expect(addon.eval("return Vanguard_Question:IsShown()"), "Clear all asks first").toBe(true);
  expect(count(), "and clears nothing yet").toBeGreaterThan(0);
  addon.click("Vanguard_Question.no");
  expect(count(), "No keeps the bindings").toBeGreaterThan(0);
  addon.eval('return __click("Clear all")');
  addon.click("Vanguard_Question.confirm");
  expect(count(), "Clear empties them").toBe(0);
});

it("the minus key can be a hover key: its name reads, with or without a modifier", () => {
  const addon = priest();
  addon.eval('ns.Options.Show("clickcast")');
  const tile = widget(addon, "w.result ~= nil and w.bar ~= nil");
  addon.hover(tile);
  addon.key(tile, "-");
  expect(addon.eval(`return __wfgStub.frames[${tile}].result:GetText()`), "pressing minus over the test tile").toBe("- -> nothing bound");
  addon.hover(null);
  addon.eval(`${CC}.Add("-", "spell", "Renew", 139) ${CC}.Add("CTRL-SHIFT--", "target")`);
  addon.eval("ns.Options.Refresh()");
  expect(addon.eval('local out = {} for _, w in ipairs(__wfgStub.frames) do if w.keyText and w.remove and w:IsShown() then out[#out + 1] = w.keyText:GetText() end end return out'),
    "both rows name their key").toEqual(["-", "Ctrl + Shift + -"]);
  expect(addon.eval(`return ${CC}.KeyText("SHIFT--") .. "|" .. ${CC}.KeyText("ALT-MOUSEWHEELUP") .. "|" .. ${CC}.KeyText("META-Q")`)).toBe("Shift + - (hover)|Alt + Wheel up (hover)|Q (hover)");
});

it("sharing: export, import, copy to another spec, and the combat notice", () => {
  const addon = priest("__wfgWorld.spec = 1 GetNumSpecializations = function() return __specs end __specs = 2", { savedVariables: WITH_FRAMES });
  addon.eval(`${CC}.Add("BUTTON2", "spell", "Renew", 139)`);
  addon.eval('ns.Options.Show("clickcast")');
  addon.eval('__click("Export")');
  expect(/^VG1:clickcast:/.test(addon.eval("return Vanguard_TextEdit:GetText()")), "Export shows the string to copy").toBe(true);
  const text = addon.eval("return Vanguard_TextEdit:GetText()");
  addon.eval("ns.HideText()");
  addon.clearChat();
  addon.eval('__click("Import")');
  addon.type("Vanguard_TextEdit", "nonsense");
  confirm(addon);
  expect(chatHas(addon, /Can't import: not a Vanguard profile string\./)).toBe(true);
  addon.type("Vanguard_TextEdit", text);
  confirm(addon);
  expect([addon.eval("return Vanguard_Question:IsShown()"), addon.texts("Replace your 1 click-casting bindings with the 1 from this string?").length, chatHas(addon, /Imported/)], "a list with bindings: it asks first, nothing replaced yet").toEqual([true, 1, false]);
  addon.click("Vanguard_Question.no");
  expect([chatHas(addon, /Imported/), addon.eval(`return #${CC}.Bindings()`)], "No keeps the list").toEqual([false, 1]);
  addon.eval('__click("Import")');
  addon.type("Vanguard_TextEdit", text);
  confirm(addon);
  addon.click("Vanguard_Question.confirm");
  expect(chatHas(addon, /Imported 1 click-casting bindings\./) && !addon.frame("Vanguard_TextDialog").visible).toBe(true);
  const copy = widget(addon, 'w.choices ~= nil and w.text ~= nil and w.text.__text == "Copy to spec..."');
  expect(addon.frame(copy).visible, "with specs, Copy to spec shows").toBe(true);
  addon.clearChat();
  addon.eval(`__wfgStub.frames[${copy}].set(2)`);
  expect(chatHas(addon, /copied to spec 2/) && addon.eval(`return #${CC}.Bindings(2)`) === 1).toBe(true);
  addon.eval("__specs = 0 ns.Options.Refresh()");
  expect(addon.frame(copy).visible, "without other specs it hides").toBe(false);
  addon.world.combat(true);
  addon.eval(`${CC}.Add("BUTTON5", "menu")`);
  addon.eval('ns.Options.Refresh() ns.Options.ShowTab("Click casting")');
  expect(addon.texts("In combat: changes are kept and apply when the fight ends.").length).toBe(1);
  expect(addon.eval(`return ${CC}.frames[1]:GetAttribute("type5")`)).toBe(null);
  addon.click(cell(addon, "alt-BUTTON3"));
  addon.world.combat(false);
  expect(addon.eval(`return ${CC}.frames[1]:GetAttribute("type5")`), "the fight ends: the change applies and the page re-reads").toBe("togglemenu");
  expect(addon.frame("Vanguard_SpellPicker").visible, "an open picker follows the bindings").toBe(true);
});

it("without specializations the page speaks of this character", () => {
  const addon = priest("", { savedVariables: "VanguardDB = { profiles = { Default = { ClickCast = { unitFrames = true } } } }" });
  addon.eval('ns.Options.Show("clickcast")');
  expect(addon.frames('w.__kind == "FontString" and w:IsVisible() and type(w.__text) == "string" and w.__text:find("Bindings for this character", 1, true)').length).toBe(1);
  expect(addon.eval(`return #${CC}.frames > 0`), "unit frames join when that setting is on").toBe(true);
  addon.eval('__click("Also on player, target and focus")');
  expect(addon.eval('return ns.Settings("ClickCast", ns.GetModule("ClickCast").defaults).unitFrames')).toBe(false);
});

it("H55-33 the unit-frame switch is a reload row: the footer notice goes when it is put back, and the row has its default", () => {
  const addon = priest("", { savedVariables: "VanguardDB = { profiles = { Default = { ClickCast = { unitFrames = true } } } }" });
  addon.eval('ns.Options.Show("clickcast")');
  // Whether the footer's reload notice shows.
  const notice = () => addon.eval("return Vanguard_Options.notice:IsShown()");
  // Whether the row's reset dot shows.
  const dot = () => addon.eval('return __find("Also on player, target and focus").reset:IsShown()');
  // The stored setting.
  const saved = () => addon.eval('return ns.Settings("ClickCast", ns.GetModule("ClickCast").defaults).unitFrames');
  expect([notice(), dot()], "built with it on: no notice, and on is not the default (off), so the dot shows").toEqual([false, true]);
  addon.eval('__click("Also on player, target and focus")');
  expect([notice(), saved(), dot()], "turning it off shows the notice; off is the default").toEqual([true, false, false]);
  addon.eval('__click("Also on player, target and focus")');
  expect([notice(), saved()], "turning it back on drops the notice").toEqual([false, true]);
  addon.eval('local d = __find("Also on player, target and focus").reset d.__scripts.OnClick(d)');
  expect([notice(), saved(), dot()], "the dot puts the default back and the notice follows").toEqual([true, false, false]);
});

it("H41-13-1: with the unit frames on, the boss frames keep their clicks to target and the menu", () => {
  const healOnLeft = '{ { key = "BUTTON1", action = "spell", value = "Flash Heal" } }';
  const addon = priest("__wfgWorld.spec = 1", {
    savedVariables: `VanguardDB = { profiles = { Default = { ClickCast = { unitFrames = true } } } } VanguardCharDB = { clickcast = { [1] = ${healOnLeft}, [2] = ${healOnLeft} } }`,
  });
  // The Left click action set on unit frame key's frame.
  const type1 = (key) => addon.eval(`return ns.GetModule("UnitFrames").frames.${key}:GetAttribute("type1")`);
  expect([type1("player"), type1("boss1"), type1("boss5")], "your frame casts the heal; a boss frame does not").toEqual(["spell", null, null]);
  expect(addon.eval(`local UF = ns.GetModule("UnitFrames") for _, f in ipairs(${CC}.frames) do if f == UF.frames.boss1 then return true end end return false`), "no boss frame is registered").toBe(false);
});

it("showing the hover keys card shows Add key and its hint at the top of its card, inside the page as it opens", () => {
  const addon = priest();
  addon.eval('ns.Options.Show("clickcast") ns.Options.ShowTab("Keys while hovering a frame")');
  const view = addon.frames('w.__kind == "ScrollFrame" and w:IsVisible()')[0].rect;
  const list = addon.frames("w.rows ~= nil and w.add ~= nil")[0].rect;
  const add = addon.frame(widget(addon, 'w.caption == "Add key" and w.onKey ~= nil'));
  const hint = addon.texts("No hover keys yet. Add one, press the key, pick the spell.")[0];
  expect([add.visible, add.rect.top <= view.top, add.rect.bottom >= view.bottom], "Add key, the card's first line, inside the page once the card is shown (it scrolls there: the card sits under Click casting's grid since the page became one column of cards)").toEqual([true, true, true]);
  expect([hint.visible, hint.rect.bottom >= view.bottom, hint.rect.right <= list.right], "the hint beside it, inside the page and the card").toEqual([true, true, true]);
  // A mouse button pressed for the new key says it lives in the grid, in the hint's spot: the hint goes, not printed over.
  const addId = widget(addon, 'w.caption == "Add key" and w.onKey ~= nil');
  addon.click(addId);
  addon.eval(`local a = __wfgStub.frames[${addId}] a:GetScript("OnMouseDown")(a, "RightButton")`);
  expect([addon.texts("No hover keys yet. Add one, press the key, pick the spell.").length, addon.texts("That's a mouse button: it lives in the Click casting grid.").length], "with no keys yet, the empty line makes room for the mouse-button line").toEqual([0, 1]);
  addon.eval(`${CC}.Add("SHIFT-Q", "target") ns.Options.Refresh()`);
  const row = addon.texts("Shift + Q")[0].rect;
  expect(row.top <= add.rect.bottom, "a hover key's row comes under the Add key line").toBe(true);
  addon.eval("ns.Client = ns.Client or {} ns.Client.ProbeSnippets = function() return false end ns.Options.Refresh()");
  const off = addon.texts("This client can't compile the secure code hover keys need; mouse bindings still work.")[0];
  expect([off.visible, off.rect.top - add.rect.top, off.rect.right <= list.right], "without snippets the note takes the top line (4 under where Add key stood), inside the card").toEqual([true, -4, true]);
  addon.eval("ns.Client.ProbeSnippets = nil");
});

// A visible font string's size and colour by its exact text, as { size, color }.
const fontOf = (addon, text) => addon.eval(`for _, w in ipairs(__wfgStub.frames) do if w.__kind == "FontString" and w:IsVisible() and w.__text == ${JSON.stringify(text)} then
  return { (select(2, w:GetFont())), w.__textColor } end end`);

it("the grid's column headers are section headers centred over their cells, and an action with no icon shows its letter in the name role", () => {
  const addon = priest();
  addon.eval('ns.ClickCastPresets.Apply("select") ns.Options.Show("clickcast")');
  const [small, name] = addon.eval("return { ns.Theme.RoleSize('small'), ns.Theme.RoleSize('name') }");
  const head = addon.eval(`for _, w in ipairs(__wfgStub.frames) do if w.text and w.__kind == "Button" and w:IsVisible() and w.text.__text == "NO MODIFIER" then
    return { w:GetHeight(), w:GetWidth(), w.text.__points.BOTTOMLEFT ~= nil and w.text.__points.BOTTOMRIGHT ~= nil, w.text.__justifyH, (select(2, w.text:GetFont())), w.text.__textColor, (w:GetCenter()) } end end`);
  const plain = addon.eval(`local c = __wfgStub.frames[${cell(addon, "BUTTON1")}] return { c:GetWidth(), (c:GetCenter()) }`);
  expect(head.slice(0, 5), "a section header two lines tall, one column wide, its text centred along its bottom in small").toEqual([28, plain[0] + 4, true, "CENTER", small]);
  expect([isTok(addon, head[5], "muted"), Math.abs(head[6] - plain[1]) < 1], "muted, and centred over its column's cells").toEqual([true, true]);
  const letter = addon.eval(`local l = __wfgStub.frames[${cell(addon, "BUTTON1")}].iconFrame.letter return { l:GetText(), (select(2, l:GetFont())), l.__textColor }`);
  expect([letter[0], letter[1], isTok(addon, letter[2], "accentText")], "the left click's Target shows a T in the name role, in the accent's text colour").toEqual(["T", name, true]);
});

it("on a Russian client an action with no icon shows its whole first letter, not half of it", () => {
  const addon = priest("", { client: '__wfgWorld.locale = "ruRU"' });
  addon.eval('ns.ClickCastPresets.Apply("select") ns.Options.Show("clickcast")');
  const letter = addon.eval(`return __wfgStub.frames[${cell(addon, "BUTTON1")}].iconFrame.letter:GetText()`);
  const action = addon.eval('return ns.GetModule("ClickCast").ActionText({ action = "target" })');
  expect([letter, letter.length], "the first letter of the translated Target, one character").toEqual([action[0], 1]);
});

it("the picker's rows are list rows (T.ROW.height) and a group's name shows in a section header on its row", () => {
  const addon = priest();
  addon.eval('ns.Options.Show("clickcast")');
  addon.click(cell(addon, "ctrl-BUTTON2"));
  const [height, small] = addon.eval("return { ns.Theme.ROW.height, ns.Theme.RoleSize('small') }");
  const row = addon.eval(`local r = __wfgStub.frames[${pickerRow(addon, "Flash Heal")}] return { r.__kind, r:GetHeight(), r.SetSelected ~= nil, r.wash ~= nil, r.section:IsShown() }`);
  expect(row, "a spell's row is a Button of the list row's height with the selected look, and no section header").toEqual(["Button", height, true, true, false]);
  const header = widget(addon, "w.item ~= nil and w.chevron ~= nil and w:IsShown() and w.item.header ~= nil");
  const section = addon.eval(`local r = __wfgStub.frames[${header}] return { r.section:IsShown(), r.section:GetHeight(), r.section.text:GetText(), (select(2, r.section.text:GetFont())), r.section.text.__textColor, r.text:GetText() }`);
  expect([section.slice(0, 5).filter((_, i) => i !== 4), isTok(addon, section[4], "muted"), section[5]], "a group's row holds an 18 high section header in small muted capitals and no text of its own").toEqual([[true, 18, "HEALS", small], true, ""]);
});

it("the hover keys card: its key rows are list rows; the empty line is label text2, the mouse-button note small text2, the off note small muted; an empty cell's mark is label disabled", () => {
  const addon = priest();
  addon.eval('ns.Options.Show("clickcast") ns.Options.ShowTab("Keys while hovering a frame")');
  const [height, label, small] = addon.eval("return { ns.Theme.ROW.height, ns.Theme.RoleSize('label'), ns.Theme.RoleSize('small') }");
  const empty = fontOf(addon, "No hover keys yet. Add one, press the key, pick the spell.");
  expect([empty[0], isTok(addon, empty[1], "text2")], "the empty-state line: label, text2").toEqual([label, true]);
  const mark = addon.eval(`local c = __wfgStub.frames[${cell(addon, "BUTTON1")}] return { (select(2, c.empty:GetFont())), c.empty.__textColor }`);
  expect([mark[0], isTok(addon, mark[1], "disabled")], "an empty cell's dash: label, disabled").toEqual([label, true]);
  addon.eval(`${CC}.Add("SHIFT-Q", "target") ns.Options.Refresh()`);
  const row = addon.eval(`local r = __wfgStub.frames[${widget(addon, 'w.key == "SHIFT-Q" and w.remove ~= nil and w.keyText ~= nil')}] return { r.__kind, r:GetHeight(), r.SetSelected ~= nil, r.wash ~= nil }`);
  expect(row, "a key row is a Button of the list row's height with the selected look").toEqual(["Button", height, true, true]);
  const add = widget(addon, 'w.caption == "Add key" and w.onKey ~= nil');
  addon.click(add);
  addon.eval(`local a = __wfgStub.frames[${add}] a:GetScript("OnMouseDown")(a, "RightButton")`);
  const note = fontOf(addon, "That's a mouse button: it lives in the Click casting grid.");
  expect([note[0], isTok(addon, note[1], "text2")], "the mouse-button note: small, text2").toEqual([small, true]);
  addon.eval("ns.Client = ns.Client or {} ns.Client.ProbeSnippets = function() return false end ns.Options.Refresh()");
  const off = fontOf(addon, "This client can't compile the secure code hover keys need; mouse bindings still work.");
  expect([off[0], isTok(addon, off[1], "muted")], "the no-snippets note: small, muted").toEqual([small, true]);
  addon.eval("ns.Client.ProbeSnippets = nil");
});

it("the page marks a bound spell rank the spellbook no longer holds, and says so; a rank you have is left alone", () => {
  const addon = priest();
  addon.eval('ns.Options.Show("clickcast")');
  addon.eval(`${CC}.Add("BUTTON3", "spell", "Flash Heal", 9472, 2) ${CC}.Add("BUTTON4", "spell", "Flash Heal", 424242, 1) ${CC}.Add("SHIFT-E", "spell", "Flash Heal", 424242, 1) ns.Options.Refresh()`);
  // A cell's name text and whether it is drawn in the warning colour.
  const name = (key) => addon.eval(`local c = __wfgStub.frames[${cell(addon, key)}] return { c.name:GetText(), c.name.__textColor }`);
  expect([isTok(addon, name("BUTTON3")[1], "text"), isTok(addon, name("BUTTON4")[1], "warn")], "the rank in the book is plain; the one that is gone is in the warning colour").toEqual([true, true]);
  addon.hover(cell(addon, "BUTTON4"));
  expect(addon.eval("local out = {} for i, l in ipairs(GameTooltip.__lines) do out[i] = l.text end return out"), "hovering it says why").toEqual(
    ["Flash Heal (Rank 1)", "Does nothing: you no longer have that spell rank."]);
  addon.hover(null);
  expect(addon.eval(`return ${CC}.WontRun({ key = "BUTTON3", action = "spell", value = "Flash Heal", spellID = 9472 })`), "a binding with no rank picked casts the best rank: nothing to flag").toBe(null);
});
it("with the game's own click bindings, the page marks a Target or Unit menu binding the game won't run, and says why", () => {
  const addon = priest(GAME_CLICKS_LUA);
  addon.eval('ns.Options.Show("clickcast")');
  addon.eval(`${CC}.ApplyLayout(ns.ClickCastSpells.Layout()) ${CC}.Add("BUTTON3", "menu") ${CC}.Add("SHIFT-Q", "menu") ${CC}.Add("SHIFT-E", "spell", "Renew", 139) ns.Options.Refresh()`);
  // A cell's name: its text and whether it is drawn in a colour token.
  const name = (key, token) => addon.eval(`local c = __wfgStub.frames[${cell(addon, key)}] return { c.name:GetText(), c.name.__textColor }`)
    .map((v, i) => (i === 1 ? isTok(addon, v, token) : v));
  expect([name("BUTTON3", "warn"), name("BUTTON1", "text"), name("BUTTON2", "text")], "the middle-click menu is in the warning colour; the layout's own Left and Right clicks (the game's) aren't").toEqual([["Unit menu", true], ["Target", true], ["Unit menu", true]]);
  addon.hover(cell(addon, "BUTTON3"));
  expect(addon.eval("local out = {} for i, l in ipairs(GameTooltip.__lines) do out[i] = l.text end return out"), "hovering it says why").toEqual(
    ["Unit menu", "Does nothing: the game runs it only on a click its own Click Casting window binds."]);
  addon.hover(null);
  // A hover-key row's note: its text and whether it is drawn in a colour token.
  const note = (key, token) => addon.eval(`local r = __wfgStub.frames[${widget(addon, `w.key == "${key}" and w.remove ~= nil and w.keyText ~= nil`)}] return { r.note:GetText(), r.note.__textColor }`)
    .map((v, i) => (i === 1 ? isTok(addon, v, token) : v));
  expect([note("SHIFT-Q", "warn"), note("SHIFT-E", "muted")], "a Unit menu hover key says why it does nothing; a spell key keeps its plain note").toEqual(
    [["does nothing: the game won't run it from a key", true], ["", true]]);
  addon.eval("GameTooltip = nil");
  addon.hover(cell(addon, "BUTTON3"));
  addon.hover(null);
});

// What the Try it tile says for a click, over a page already showing.
const tileSays = (addon, button) => {
  const tile = widget(addon, "w.result ~= nil and w.bar ~= nil");
  addon.hover(tile);
  addon.click(tile, button);
  const text = addon.eval(`return __wfgStub.frames[${tile}].result:GetText()`);
  addon.hover(null);
  return text;
};

it("H45-19-1 the test tile names a mouse button no binding takes, modifiers too, and says nothing is bound", () => {
  const addon = priest();
  addon.eval('ns.ClickCastPresets.Apply("select") ns.Options.Show("clickcast")');
  const plain = tileSays(addon, "Button9");
  addon.keys({ shift: true });
  const shifted = tileSays(addon, "Button12");
  const unnumbered = tileSays(addon, "OddButton");
  addon.keys({ shift: false });
  expect({ plain, shifted, unnumbered }).toEqual({ plain: "Button 9 -> nothing bound", shifted: "Shift + Button 12 -> nothing bound", unnumbered: "Shift + OddButton -> nothing bound" });
});

it("H45-19-R2 the test tile says a binding the game won't run does nothing, as /vg binds does; one it runs has no note", () => {
  const addon = priest(GAME_CLICKS_LUA);
  addon.eval(`${CC}.Add("BUTTON3", "menu") ${CC}.Add("BUTTON1", "target") ns.Options.Show("clickcast")`);
  const note = addon.eval(`return ns.Theme.Paint(ns.Format(ns.L["(does nothing: {why})"], { why = ${CC}.WontRun(${CC}.Binding("BUTTON3")) }), "warn")`);
  expect([tileSays(addon, "MiddleButton"), tileSays(addon, "LeftButton")]).toEqual([`Middle click -> Unit menu on Tester  ${note}`, "Left click -> Target on Tester"]);
  expect(note).toContain("(does nothing: the game runs it only on a click its own Click Casting window binds)");
});

it("H45-19-R3 with nothing bound on plain Left or Right click, the test tile says what the frame does by itself", () => {
  const addon = priest();
  addon.eval('ns.Options.Show("clickcast")');
  const plain = [tileSays(addon, "LeftButton"), tileSays(addon, "RightButton"), tileSays(addon, "MiddleButton")];
  addon.keys({ shift: true });
  const shifted = tileSays(addon, "LeftButton");
  const shiftedRight = tileSays(addon, "RightButton");
  addon.keys({ shift: false });
  expect([shifted.split("  ")[0], shiftedRight.split("  ")[0]], "the frame's own *type1 and *type2 apply under every modifier (SecureButton_GetModifiedAttribute)").toEqual(["Shift + Left click -> Target on Tester", "Shift + Right click -> Unit menu on Tester"]);
  expect({ plain }).toEqual({
    plain: ["Left click -> Target on Tester", "Right click -> Unit menu on Tester", "Middle click -> nothing bound"],
  });
});

it("H45-19-R3 the frame's own click carries the does-nothing note where the game's click bindings leave it out", () => {
  const addon = priest(GAME_CLICKS_LUA + "__gameClicks = { { type = 3, actionID = 2, button = \"RightButton\", modifiers = 0 } }");
  addon.eval('ns.Options.Show("clickcast")');
  expect(tileSays(addon, "LeftButton")).toContain("Left click -> Target on Tester  ");
  expect(tileSays(addon, "LeftButton")).toContain("(does nothing: the game runs it only on a click its own Click Casting window binds)");
  expect(tileSays(addon, "RightButton")).toBe("Right click -> Unit menu on Tester");
});

// The game's click handler runs a profile Spell, Macro or PetAction itself and returns, and for an Interaction reads
// the attribute of GetEffectiveInteractionButton's button under the held modifiers
// (/home/user/blizz/forever/Interface/AddOns/Blizzard_FrameXML/SecureTemplates.lua SecureUnitButton_OnClick).
it("H46-19-53 a click with no Vanguard binding that the game's profile binds says nothing bound, with the game's reason", () => {
  const addon = priest(GAME_CLICKS_LUA);
  addon.eval(`table.insert(__gameClicks, { type = 3, actionID = 1, button = "MiddleButton", modifiers = __wfgWorld.modifierBits.shift })
    table.insert(__gameClicks, { type = Enum.ClickBindingType.Spell, actionID = 139, button = "Button4", modifiers = 0 })
    ${CC}.Add("shift-BUTTON1", "spell", "Renew", 139) ns.Options.Show("clickcast")`);
  // The tile's line without its colour codes.
  const plain = (text) => text.replace(/\|c[0-9a-f]{8}|\|r/g, "");
  const button4 = plain(tileSays(addon, "Button4"));
  const button5 = plain(tileSays(addon, "Button5"));
  addon.keys({ shift: true });
  const shiftMiddle = plain(tileSays(addon, "MiddleButton"));
  addon.keys({ shift: false });
  expect({ button4, shiftMiddle, button5 }).toEqual({
    button4: "Button 4 -> nothing bound  (the game's own Click Casting window binds a spell or macro to this click, and that runs instead)",
    shiftMiddle: "Shift + Middle click -> nothing bound  (the game's own Click Casting window puts Target on this click, so it runs your Shift + Left click binding instead)",
    button5: "Button 5 -> nothing bound",
  });
});

it("H46-40-201 on a Chinese client the nothing-bound note sits in the same full-width brackets as the does-nothing note", () => {
  const addon = priest(GAME_CLICKS_LUA + "__gameClicks = { { type = Enum.ClickBindingType.Spell, actionID = 139, button = \"Button4\", modifiers = 0 } }", { client: 'GetLocale = function() return "zhCN" end' });
  addon.eval('ns.Options.Show("clickcast")');
  // The tile's note after its two spaces, without its colour codes.
  const note = (button) => tileSays(addon, button).replace(/\|c[0-9a-f]{8}|\|r/g, "").split("  ")[1];
  const [unbound, wontRun] = [note("Button4"), note("LeftButton")];
  expect([unbound[0], unbound.at(-1), wontRun[0], wontRun.at(-1)], "both open and close with the translation's brackets").toEqual(["（", "）", "（", "）"]);
});

it("H46-19-52 while the game's click bindings are in use, the test tile says so for a click, a key and the wheel", () => {
  const addon = priest(GAME_CLICKS_LUA);
  addon.eval(`${CC}.Add("BUTTON3", "spell", "Flash Heal", 2061) ${CC}.Add("SHIFT-Q", "spell", "Renew", 139) ${CC}.SetUseGame(true) ns.Options.Show("clickcast")`);
  const resting = "The game's click bindings are in use: these are kept for when you switch back.";
  const tile = widget(addon, "w.result ~= nil and w.bar ~= nil");
  const middle = tileSays(addon, "MiddleButton");
  addon.hover(tile);
  addon.keys({ shift: true });
  addon.key(tile, "Q");
  const key = addon.eval(`return __wfgStub.frames[${tile}].result:GetText()`);
  addon.keys({ shift: false });
  addon.wheel(tile, 1);
  const wheel = addon.eval(`return __wfgStub.frames[${tile}].result:GetText()`);
  addon.hover(null);
  expect({ middle, key, wheel }).toEqual({ middle: resting, key: resting, wheel: resting });
});

it("H46-19-54 a cell bound to a spell by name shows the top rank's tooltip, a picked rank its own", () => {
  const addon = priest();
  addon.eval(`${CC}.Add("BUTTON3", "spell", "Flash Heal", 2061) ${CC}.Add("BUTTON4", "spell", "Flash Heal", 2061, 1) ${CC}.Add("BUTTON5", "spell", "TEST-ONLY Unknown", 139) ns.Options.Show("clickcast")`);
  // The spell id the tooltip shows over a cell.
  const tip = (key) => { addon.hover(cell(addon, key)); const id = addon.eval("return GameTooltip.__spellId"); addon.hover(null); return id; };
  expect({ byName: tip("BUTTON3"), rank: tip("BUTTON4"), unknown: tip("BUTTON5") }, "the name casts its highest rank (9472); a name the catalog doesn't hold keeps its id").toEqual({ byName: 9472, rank: 2061, unknown: 139 });
});

it("H46-19-55 a saved mouse binding on modifiers the grid has no column for gets a hover-key row with Remove, and works until removed", () => {
  const addon = priest(UNITS_ENV + RAID_ENV);
  // TEST-ONLY saved binding from before Import's key check: Alt + Ctrl + Shift + Left click, which the engine builds
  // as "alt-ctrl-shift-" (Blizzard_FrameXML/SecureTemplates.lua SecureButton_GetModifierPrefix), so it casts.
  addon.eval(`table.insert(${CC}.Bindings(), { key = "alt-ctrl-shift-BUTTON1", action = "spell", value = "Renew", spellID = 139 })
    __spawn(1, "raid1") ${CC}.ApplyAll()`);
  addon.eval('ns.Options.Show("clickcast") ns.Options.ShowTab("Keys while hovering a frame")');
  const row = widget(addon, 'w.remove ~= nil and w.key == "alt-ctrl-shift-BUTTON1" and w:IsShown()');
  // The raid tile's Alt + Ctrl + Shift + Left click type, as the frame holds it.
  const attr = () => addon.eval('return Vanguard_RaidUnitButton1:GetAttribute("alt-ctrl-shift-type1")');
  const remove = row && addon.eval(`return __wfgStub.frames[${row}].remove:IsVisible()`);
  expect({ attr: attr(), texts: row && textsIn(addon, row).filter(Boolean), remove }).toEqual({ attr: "spell", texts: ["Alt + Ctrl + Shift + Left click", "Renew"], remove: true });
  addon.eval(`local b = __wfgStub.frames[${row}].remove b:GetScript("OnClick")(b)`);
  expect([bindings(addon)["alt-ctrl-shift-BUTTON1"], attr(), addon.frames('w.remove ~= nil and w.key == "alt-ctrl-shift-BUTTON1" and w:IsShown()').length], "Remove takes it off the list and the frames, and the row goes").toEqual([undefined, null, 0]);
});

// A click-casting string for a list of Lua binding tables (as written in Lua source).
const encoded = (addon, list) => addon.eval(`return ns.Serialize.Encode("clickcast", { bindings = ${list} })`);

it("import: a good string replaces the bindings and applies them once, however many it holds", () => {
  const addon = priest("", { savedVariables: WITH_FRAMES });
  addon.eval(`${CC}.Add("BUTTON4", "target")`);
  const list = Array.from({ length: 60 }, (_, i) => `{ key = "F${i}", action = "macro", value = "/cast Renew ${i}" }`).join(", ");
  const text = encoded(addon, `{ ${list}, { key = "BUTTON2", action = "spell", value = "Renew", spellID = 139, rank = 1 }, { key = "F0", action = "target" }, { key = 1 } }`);
  const [n, count] = applies(addon, () => addon.eval(`return ${CC}.Import(${JSON.stringify(text)})`));
  expect(n, "60 macros and a spell (the second F0 replaced the first; the malformed entry was skipped)").toBe(61);
  expect(count, "one pass over the frames, not two per binding").toBe(1);
  expect(Object.keys(bindings(addon)).includes("BUTTON4"), "the old bindings are replaced").toBe(false);
  expect([bindings(addon).F0, bindings(addon).BUTTON2], "the last of two for one key wins; the spell keeps its id and rank").toEqual(["target:nil:nil:nil", "spell:Renew:139:1"]);
});

it("import: a string that cannot be imported changes nothing (empty, too many, a text too long, no usable binding)", () => {
  const addon = priest("", { savedVariables: WITH_FRAMES });
  addon.eval(`${CC}.Add("BUTTON4", "target") ${CC}.Add("SHIFT-Q", "macro", "/say keep me")`);
  const before = JSON.stringify(bindings(addon));
  // A Lua list of n well-formed target bindings.
  const many = (n) => `{ ${Array.from({ length: n }, (_, i) => `{ key = "F${i}", action = "target" }`).join(", ")} }`;
  const tries = {
    empty: [encoded(addon, "{}"), "no usable bindings in it"],
    "all malformed": [encoded(addon, '{ { key = 1 }, { key = "BUTTON1", action = "teleport" }, { key = "", action = "target" }, { key = "A", action = "macro" } }'), "no usable bindings in it"],
    "201 bindings": [encoded(addon, many(201)), "more than 200 bindings"],
    "256 characters": [encoded(addon, `{ { key = "BUTTON1", action = "target" }, { key = "A", action = "macro", value = "${"x".repeat(256)}" } }`), "a text is longer than 255 characters"],
  };
  for (const [name, [text, why]] of Object.entries(tries)) {
    const [result, count] = applies(addon, () => addon.eval(`local n, err = ${CC}.Import(${JSON.stringify(text)}) return { n or false, err }`));
    expect([name, result, count], "refused with its reason, and nothing applied").toEqual([name, [false, why], 0]);
    expect(JSON.stringify(bindings(addon)), `${name}: the old bindings are still there`).toBe(before);
  }
  expect(addon.eval(`return #${CC}.Bindings()`)).toBe(2);
});

it("Macro...: a macro over 255 characters isn't bound, chat says why and the dialog stays; 255 Cyrillic letters bind", () => {
  const addon = priest();
  addon.eval('ns.Options.Show("clickcast")');
  addon.click(cell(addon, "shift-BUTTON2"));
  addon.wheel("Vanguard_SpellPicker", -9);
  addon.click(pickerRow(addon, "Macro..."));
  addon.type("Vanguard_TextEdit", "x".repeat(256));
  confirm(addon);
  expect([bindings(addon)["shift-BUTTON2"], addon.frame("Vanguard_TextDialog").visible], "not bound, and the dialog stays").toEqual([undefined, true]);
  expect(chatHas(addon, /Can't bind: a text is longer than 255 characters\./), "chat says why").toBe(true);
  addon.eval("ns.HideText()");
  const letters = addon.eval(`return { ${CC}.Add("A", "macro", ${JSON.stringify("Ж".repeat(255))}), (${CC}.Add("B", "macro", ${JSON.stringify("Ж".repeat(256))})) }`);
  expect(letters, "the limit counts letters, not bytes (255 Cyrillic letters are 510 bytes)").toEqual([true, false]);
});

it("import: a macro of 150 Cyrillic letters (300 bytes) is under the 255-character limit and imports", () => {
  const addon = priest("", { savedVariables: WITH_FRAMES });
  const text = encoded(addon, `{ { key = "A", action = "macro", value = "${"Ж".repeat(150)}" } }`);
  expect(addon.eval(`return ${CC}.Import(${JSON.stringify(text)})`), "one binding imported").toBe(1);
  expect(bindings(addon).A).toBe(`macro:${"Ж".repeat(150)}:nil:nil`);
});

it("import: the limits themselves are fine (200 bindings, a 255 character macro), and odd numbers are dropped", () => {
  const addon = priest("", { savedVariables: WITH_FRAMES });
  const list = Array.from({ length: 199 }, (_, i) => `{ key = "F${i}", action = "target" }`).join(", ");
  const text = encoded(addon, `{ ${list}, { key = "A", action = "macro", value = "${"x".repeat(255)}" } }`);
  expect(addon.eval(`return ${CC}.Import(${JSON.stringify(text)})`), "200 bindings, one with 255 characters").toBe(200);
  const odd = encoded(addon, '{ { key = "BUTTON4", action = "spell", value = "Renew", spellID = 1.5, rank = "x" }, { key = "BUTTON5", action = "spell", value = "Renew", spellID = "139", rank = 2 } }');
  addon.eval(`${CC}.Import(${JSON.stringify(odd)})`);
  expect([bindings(addon).BUTTON4, bindings(addon).BUTTON5], "a fraction and text are no spell id or rank; a number in text is one (H44-9-100: its rank is the spellbook's for 139)").toEqual(["spell:Renew:139:nil", "spell:Renew:139:1"]);
});

it("import: the options window says why a string was refused, and the layout applies in one pass", () => {
  const addon = priest("", { savedVariables: WITH_FRAMES });
  addon.eval(`${CC}.Add("BUTTON4", "target")`);
  addon.eval('ns.Options.Show("clickcast")');
  addon.clearChat();
  addon.eval('__click("Import")');
  addon.type("Vanguard_TextEdit", encoded(addon, "{}"));
  confirm(addon);
  expect([chatHas(addon, /Can't import: no usable bindings in it\./), bindings(addon).BUTTON4], "empty string: told, and BUTTON4 is still bound").toEqual([true, "target:nil:nil:nil"]);
  const [, count] = applies(addon, () => addon.eval(`${CC}.ApplyLayout(${CS}.Layout())`));
  expect(count, "a layout of many keys applies once").toBe(1);
  expect(bindings(addon).BUTTON2, "and still binds them").toBe("menu:nil:nil:nil");
});

it("the test tile keeps the keys it reads from the game, and passes Escape and modifiers on", () => {
  const addon = priest();
  addon.eval('ns.Options.Show("clickcast")');
  const tile = widget(addon, "w.result ~= nil and w.bar ~= nil");
  addon.eval(`local t = __wfgStub.frames[${tile}] t.SetPropagateKeyboardInput = function(self, v) self.__passed = v end t.EnableKeyboard = function(self, on) self.__kb = on end`);
  // Whether the tile let the key go on to the game (nil when it never said).
  const passed = (key) => { addon.eval(`__wfgStub.frames[${tile}].__passed = nil`); addon.hover(tile); addon.key(tile, key); return addon.eval(`return __wfgStub.frames[${tile}].__passed`); };
  expect([passed("F1"), passed("1")], "a key it tests is kept from the game: pressing it casts nothing").toEqual([false, false]);
  expect([passed("ESCAPE"), passed("LSHIFT")], "Escape and a lone modifier go on").toEqual([true, true]);
  addon.world.combat(true);
  expect(passed("F1"), "in a fight the call is left alone").toBe(null);
  addon.world.combat(false);
  addon.hover(null);
  addon.eval("ns.Client.has.keyPropagate = false");
  expect(passed("F1"), "a client that cannot pass keys on is left alone").toBe(null);
  expect(addon.eval(`return __wfgStub.frames[${tile}].__kb`), "the tile reads keys while the pointer is on it").toBe(true);
  addon.hover(null);
  expect(addon.eval(`return __wfgStub.frames[${tile}].__kb`), "and gives the keyboard back when it leaves").toBe(false);
});
it("the test tile does not take the keyboard in a fight, whether the pointer was on it first or arrives later", () => {
  const addon = priest();
  addon.eval('ns.Options.Show("clickcast")');
  const tile = widget(addon, "w.result ~= nil and w.bar ~= nil");
  addon.eval(`__wfgStub.frames[${tile}].EnableKeyboard = function(self, on) self.__kb = on end`);
  // Whether the tile has its keyboard on.
  const keyboard = () => addon.eval(`return __wfgStub.frames[${tile}].__kb`);
  addon.hover(tile);
  expect(keyboard(), "out of a fight it reads keys").toBe(true);
  addon.world.combat(true);
  expect(keyboard(), "a fight starting with the pointer on it lets the keyboard go").toBe(false);
  addon.hover(null);
  addon.hover(tile);
  expect(keyboard(), "entering it in the fight leaves the keyboard off").toBe(false);
  addon.world.combat(false);
  addon.hover(null);
  addon.hover(tile);
  expect(keyboard(), "and entering it after the fight reads keys again").toBe(true);
});

it("a rebuilt Click casting page's new test tile lets go of the keyboard when a fight starts", () => {
  const addon = priest();
  addon.eval('ns.Options.Show("clickcast")');
  expect(addon.eval('return __click("More modifiers")'), "the columns button rebuilds the page").toBe(true);
  const tiles = addon.frames("w.result ~= nil and w.bar ~= nil");
  expect(tiles.length, "the old tile is still around beside the new one").toBe(2);
  const tile = tiles[1].id;
  addon.eval(`__wfgStub.frames[${tile}].EnableKeyboard = function(self, on) self.__kb = on end`);
  addon.hover(tile);
  addon.world.combat(true);
  expect(addon.eval(`return __wfgStub.frames[${tile}].__kb`), "the rebuilt page's tile lets go").toBe(false);
});

// A priest's Click casting page open, its test tile's keyboard tracked in __kb; answers the tile and a reader of __kb.
function tileWithKeyboard() {
  const addon = priest();
  addon.eval('ns.Options.Show("clickcast") ns.Options.ShowTab("Try it")');
  const tile = widget(addon, "w.result ~= nil and w.bar ~= nil");
  addon.eval(`__wfgStub.frames[${tile}].EnableKeyboard = function(self, on) self.__kb = on end`);
  // Whether the tile has its keyboard on.
  const keyboard = () => addon.eval(`return __wfgStub.frames[${tile}].__kb`);
  return { addon, tile, keyboard };
}
it("the test tile reads keys again when the fight ends with the pointer still on it", () => {
  const { addon, tile, keyboard } = tileWithKeyboard();
  addon.hover(tile);
  addon.world.combat(true);
  expect(keyboard(), "the fight took the keyboard off").toBe(false);
  addon.world.combat(false);
  expect(keyboard(), "the pointer stayed on the tile, so it reads keys again").toBe(true);
});
it("the test tile stays off the keyboard when the fight ends with the pointer elsewhere", () => {
  const { addon, tile, keyboard } = tileWithKeyboard();
  addon.hover(tile);
  addon.world.combat(true);
  addon.hover(null);
  addon.world.combat(false);
  expect(keyboard(), "the pointer left in the fight").toBe(false);
});
it("a spell picker opened in a fight does not take the keyboard; one opened after it does", () => {
  const addon = priest();
  addon.eval('ns.Options.Show("clickcast")');
  addon.click(cell(addon, "ctrl-BUTTON2"));
  addon.eval("Vanguard_SpellPicker.EnableKeyboard = function(self, on) self.__kb = on end");
  // Clicks the cell open and answers whether the picker shows, and whether its keyboard is on.
  const keyboardAfterOpening = () => {
    addon.click(cell(addon, "ctrl-BUTTON2"));
    return [addon.frame("Vanguard_SpellPicker").visible, addon.eval("return Vanguard_SpellPicker.__kb")];
  };
  addon.world.combat(true);
  expect(keyboardAfterOpening(), "opened in the fight, shown with the keyboard off").toEqual([true, false]);
  addon.world.combat(false);
  addon.eval("Vanguard_SpellPicker:Hide()");
  expect(keyboardAfterOpening(), "opened after it, the keyboard is on again").toEqual([true, true]);
});
it("a spell picker opened in a fight reads keys when the fight ends, if it is still up", () => {
  const addon = priest();
  addon.eval('ns.Options.Show("clickcast")');
  addon.world.combat(true);
  addon.click(cell(addon, "ctrl-BUTTON2"));
  addon.eval("Vanguard_SpellPicker.EnableKeyboard = function(self, on) self.__kb = on end");
  addon.world.combat(false);
  expect(addon.eval("return Vanguard_SpellPicker.__kb"), "up at the end of the fight: the keyboard is on").toBe(true);
});
it("a spell picker closed during the fight it opened in stays off the keyboard", () => {
  const addon = priest();
  addon.eval('ns.Options.Show("clickcast")');
  addon.world.combat(true);
  addon.click(cell(addon, "ctrl-BUTTON2"));
  addon.eval("Vanguard_SpellPicker.EnableKeyboard = function(self, on) self.__kb = on end Vanguard_SpellPicker.__kb = false Vanguard_SpellPicker:Hide()");
  addon.world.combat(false);
  expect(addon.eval("return Vanguard_SpellPicker.__kb"), "hidden at the end of the fight: left alone").toBe(false);
});

it("the Click casting page shows one Reset this page card however often the window opened before a rebuild", () => {
  const addon = loggedIn(CLICK_LUA + "C_ClickBindings = {}");
  for (let i = 0; i < 3; i++) addon.eval('ns.Options.Show("general") ns.Options.Hide() Vanguard_Options:Hide()');
  addon.eval('ns.Options.Show("clickcast")');
  expect(addon.eval('return __click("More modifiers")'), "the columns button rebuilds the page").toBe(true);
  const shown = addon.eval(`local n = 0 for _, w in ipairs(__wfgStub.frames) do
      local fs = w.text or w.label
      if w:IsVisible() and type(fs) == "table" and fs.__text == "Reset this page" then n = n + 1 end end return n`);
  expect(shown, "one reset button").toBe(1);
});

it("the spell picker finds a Russian spell typed in small letters", () => {
  const addon = priest("", { client: '__wfgWorld.locale = "ruRU"' });
  addon.world.learn(3001, { name: "Обновление", rank: 1, helpful: true });
  addon.eval('ns.Options.Show("clickcast")');
  addon.click(cell(addon, "ctrl-BUTTON2"));
  addon.type("Vanguard_SpellPicker.search", "обновление");
  expect(pickerRow(addon, "Обновление") !== undefined, "the capital О is folded on both sides").toBe(true);
});

it("H17-2-2: the Click casting page shows its combat notice as soon as a fight starts, without a click", () => {
  const addon = priest();
  addon.eval('ns.Options.Show("clickcast")');
  // How many times the page shows the combat notice.
  const notice = () => addon.texts("In combat: changes are kept and apply when the fight ends.").length;
  expect(notice(), "out of a fight the page shows no notice").toBe(0);
  addon.world.combat(true);
  expect(notice(), "the fight's start puts it up").toBe(1);
  addon.world.combat(false);
  expect(notice(), "and its end takes it down again").toBe(0);
  addon.eval("Vanguard_Options:Hide() __reads = 0 local read = ns.Options.Refresh ns.Options.Refresh = function() __reads = __reads + 1 read() end");
  addon.world.combat(true);
  expect(addon.eval("return __reads"), "a closed window is not re-read as a fight starts").toBe(0);
});

it("H29-6-R2 a spell picker row lights under the mouse and clears when it leaves", () => {
  const addon = priest();
  addon.eval('ns.Options.Show("clickcast")');
  addon.click(cell(addon, "ctrl-BUTTON2"));
  // Whether the first picker row's hover wash shows.
  const hover = () => addon.eval("return ns.Theme.RowParts(Vanguard_SpellPicker.rows[1]).hover:IsShown()");
  addon.eval('local r = Vanguard_SpellPicker.rows[1] r:GetScript("OnEnter")(r)');
  expect(hover(), "hover wash on").toBe(true);
  addon.eval('local r = Vanguard_SpellPicker.rows[1] r:GetScript("OnLeave")(r)');
  expect(hover(), "left: the wash is off").toBe(false);
});

// Client rule (forever and live trees identical): Blizzard_RestrictedAddOnEnvironment/RestrictedExecution.lua
// BuildRestrictedClosure refuses a body when body:match("function") or body:match("[{}]"), over the whole text, quoted
// strings included, so one such key would make the whole enter snippet one the client won't run.
const refusedSnippet = (body) => /function/.test(body) || /[{}]/.test(body);

it("H44-9-R1 import: a hover key with a brace or the word function is skipped, and the enter snippet stays one the client builds", () => {
  const addon = priest("", { savedVariables: WITH_FRAMES });
  for (const key of ["SHIFT-{", "function", "SHIFT-}", "F\n1"]) {
    const text = encoded(addon, `{ { key = "SHIFT-Q", action = "spell", value = "Renew" }, { key = ${JSON.stringify(key)}, action = "spell", value = "Flash Heal" } }`);
    expect([JSON.stringify(key), addon.eval(`return (${CC}.Import(${JSON.stringify(text)}))`)], "only the good key is imported").toEqual([JSON.stringify(key), 1]);
    expect(refusedSnippet(addon.eval(`return ${CC}.frames[1].__wraps.OnEnter`)), "the snippet holds nothing the client refuses").toBe(false);
  }
  expect(enterBinds(addon, `${CC}.frames[1]`)).toEqual(["SHIFT-Q>vg1"]);
});

it("H44-9-R1 a saved hover key with a brace leaves the other hover keys in the snippet and keeps its row", () => {
  const addon = priest("", {
    // TEST-ONLY saved bindings imported before the fix: one hover key the client can't take.
    savedVariables: WITH_FRAMES + ' VanguardCharDB = { clickcast = { [0] = { { key = "SHIFT-{", action = "spell", value = "Renew" }, { key = "SHIFT-Q", action = "spell", value = "Renew" } } } }',
  });
  expect(enterBinds(addon, `${CC}.frames[1]`)).toEqual(["SHIFT-Q>vg2"]);
  addon.eval('ns.Options.Show("clickcast") ns.Options.ShowTab("Click casting")');
  expect(addon.frames('w.keyText ~= nil and w.remove ~= nil and w:IsShown()').length, "both keys keep a row with Remove").toBe(2);
});

it("H44-9-R1 an import in a fight writes no snippet until the fight ends, and then only bindable keys", () => {
  const addon = priest("", { savedVariables: WITH_FRAMES });
  addon.eval(`${CC}.Add("F1", "target")`);
  const before = enterBinds(addon, `${CC}.frames[1]`);
  addon.world.combat(true);
  const text = encoded(addon, '{ { key = "SHIFT-Q", action = "spell", value = "Renew" }, { key = "SHIFT-{", action = "spell", value = "Renew" } }');
  expect(addon.eval(`return (${CC}.Import(${JSON.stringify(text)}))`)).toBe(1);
  expect(enterBinds(addon, `${CC}.frames[1]`), "in a fight the frames keep the old keys").toEqual(before);
  addon.world.combat(false);
  expect(enterBinds(addon, `${CC}.frames[1]`), "the fight ends: the new keys, without the brace").toEqual(["SHIFT-Q>vg1"]);
});

it("H44-9-R1 import: a mouse key on a modifier set the grid has no column for is skipped; the columns are the bindable set", () => {
  const addon = priest("", { savedVariables: WITH_FRAMES });
  const text = encoded(addon, '{ { key = "alt-ctrl-shift-BUTTON1", action = "target" }, { key = "shift-ctrl-BUTTON1", action = "target" }, { key = "alt-ctrl-BUTTON1", action = "target" } }');
  expect(addon.eval(`return (${CC}.Import(${JSON.stringify(text)}))`), "only the click the grid has a column for").toBe(1);
  expect(addon.eval(`local f = ${CC}.frames[1] return { f:GetAttribute("alt-ctrl-shift-type1") or false, f:GetAttribute("alt-ctrl-type1") }`)).toEqual([false, "target"]);
  addon.eval('ns.Options.Show("clickcast") ns.Options.ShowTab("Click casting")');
  const columns = addon.eval('local out = {} for _, w in ipairs(__wfgStub.frames) do if w.key ~= nil and w.iconFrame ~= nil and w.empty ~= nil and w:IsShown() then local p, n = ns.GetModule("ClickCast").MouseParts(w.key) if n == 1 then out[#out + 1] = p end end end table.sort(out) return out');
  const prefixes = addon.eval(`local out = {} for p in pairs(${CC}.MOUSE_PREFIXES) do out[#out + 1] = p end table.sort(out) return out`);
  expect(columns, "every grid column is a bindable prefix, and every bindable prefix has a column").toEqual(prefixes);
});

it("H44-9-1 a picked rank saved under a name the client no longer uses still counts as held, found by the rank's id", () => {
  const addon = priest("__wfgWorld.spec = 1", {
    // TEST-ONLY a rank bound on an English client.
    savedVariables: 'VanguardCharDB = { clickcast = { [1] = { { key = "ctrl-BUTTON2", action = "spell", value = "Flash Heal", spellID = 2061, rank = 1 } } } }',
  });
  expect(addon.eval(`return ${CC}.WontRun(${CC}.Binding("ctrl-BUTTON2"))`), "before the language change").toBe(null);
  addon.eval(`__wfgWorld.spells[2061].name = "Blitzheilung" __wfgWorld.spells[9472].name = "Blitzheilung" ${CS}.Invalidate()`);
  expect(addon.eval(`return ${CC}.WontRun(${CC}.Binding("ctrl-BUTTON2"))`), "after it: the rank is under the client's name").toBe(null);
  addon.eval(`__wfgWorld.spells[2061] = nil ${CS}.Invalidate()`);
  expect(addon.eval(`return ${CC}.WontRun(${CC}.Binding("ctrl-BUTTON2"))`), "a rank the spellbook dropped is still gone").toBe("you no longer have that spell rank");
});

// The game names a binding command through the global BINDING_NAME_<command>, falling back to the command
// (GetBindingName, /home/user/blizz/{forever,live}/Interface/AddOns/Blizzard_SharedXML/BindingUtil.lua).
it("H44-9-2 a hover key the game binds to a command is named as the game names that command", () => {
  const addon = priest();
  addon.eval('__wfgWorld.bindings.TOGGLEGAMEMENU = { "ESCAPE" } __wfgWorld.bindings.TOGGLEWORLDMAP = { "M" } BINDING_NAME_TOGGLEGAMEMENU = "TEST-ONLY Spielmenü"');
  expect(addon.eval(`return { ${CC}.Collision("ESCAPE"), ${CC}.Collision("M") }`), "the command's name; one with no name keeps the command").toEqual(["TEST-ONLY Spielmenü", "toggleworldmap"]);
});

it("H44-9-52 import: a string with three entries for one click asks about the one binding it puts in place", () => {
  const addon = priest();
  addon.eval(`${CC}.Add("BUTTON3", "spell", "Flash Heal", 2061)`);
  const text = encoded(addon, '{ { key = "BUTTON1", action = "target" }, { key = "BUTTON1", action = "menu" }, { key = "BUTTON1", action = "focus" }, { key = "BUTTON2", action = "menu" } }');
  addon.eval('ns.Options.Show("clickcast") __click("Import")');
  addon.type("Vanguard_TextEdit", text);
  confirm(addon);
  expect(addon.texts("Replace your 1 click-casting bindings with the 2 from this string?").length, "two keys, two bindings").toBe(1);
  addon.click("Vanguard_Question.confirm");
  expect(chatHas(addon, /Imported 2 click-casting bindings\./), "the count the question gave").toBe(true);
});

it("H44-9-53 the hover-key list scrolls: a ninth key has its row and Remove, and the wheel scrolls the list only while it overflows", () => {
  const addon = priest();
  for (let i = 1; i <= 8; i++) addon.eval(`${CC}.Add("F${i}", "target")`);
  addon.eval('ns.Options.Show("clickcast") ns.Options.ShowTab("Keys while hovering a frame")');
  // The scroll view holding the hover-key rows: whether the wheel is its own, and how tall its content is.
  const view = () => addon.eval('for _, w in ipairs(__wfgStub.frames) do if w.rows ~= nil and w.view ~= nil and w.add ~= nil then return { w.view:IsMouseWheelEnabled(), w.view.child:GetHeight() } end end');
  const height = addon.eval("return ns.Theme.ROW.height");
  expect(view(), "eight keys fit: the wheel is the page's").toEqual([false, 8 * height]);
  addon.eval(`${CC}.Add("F9", "target") ns.Options.Refresh()`);
  expect(view(), "a ninth: the list scrolls").toEqual([true, 9 * height]);
  const list = widget(addon, "w.rows ~= nil and w.view ~= nil and w.add ~= nil");
  addon.wheel(widget(addon, `w == __wfgStub.frames[${list}].view`), -1);
  expect(addon.eval(`return __wfgStub.frames[${list}].view:GetVerticalScroll()`), "the wheel brings the ninth row into view").toBe(height);
  const nine = widget(addon, 'w.key == "F9" and w.remove ~= nil and w.keyText ~= nil and w:IsShown()');
  addon.eval(`__wfgStub.frames[${nine}].remove:GetScript("OnClick")()`);
  expect([bindings(addon).F9, addon.texts("+1 more (/vg binds)").length], "its Remove removes it; no count line").toEqual([undefined, 0]);
});

it("H44-9-100 import: a rank without a spell id is dropped, so the binding reads and casts by name", () => {
  const addon = priest("", { savedVariables: WITH_FRAMES });
  const text = encoded(addon, '{ { key = "BUTTON4", action = "spell", value = "Renew", rank = 3 } }');
  expect(addon.eval(`return ${CC}.Import(${JSON.stringify(text)})`)).toBe(1);
  expect(addon.eval(`local b = ${CC}.Binding("BUTTON4") return { ${CC}.ActionText(b), ${CC}.frames[1]:GetAttribute("spell4"), b.rank == nil }`), "no rank named, the name cast").toEqual(["Renew", "Renew", true]);
});

it("H44-9-100 import: a rank the spellbook lists under another number for that id reads as the spellbook's", () => {
  const addon = priest("", { savedVariables: WITH_FRAMES });
  const text = encoded(addon, '{ { key = "BUTTON4", action = "spell", value = "Flash Heal", spellID = 9472, rank = 1 }, { key = "BUTTON5", action = "spell", value = "Flash Heal", spellID = 424242, rank = 4 }, { key = "SHIFT-Q", action = "spell", value = "Flash Heal", spellID = 9472 } }');
  expect(addon.eval(`return ${CC}.Import(${JSON.stringify(text)})`)).toBe(3);
  expect(addon.eval(`return { ${CC}.ActionText(${CC}.Binding("BUTTON4")), ${CC}.frames[1]:GetAttribute("spell4") }`), "the rank it casts").toEqual(["Flash Heal (Rank 2)", 9472]);
  expect([bindings(addon).BUTTON5, bindings(addon)["SHIFT-Q"]], "a rank the book doesn't list stays as given; an id with no rank gets none").toEqual(["spell:Flash Heal:424242:4", "spell:Flash Heal:9472:nil"]);
});

it("H44-9-100 an exported rank binding imports back unchanged", () => {
  const addon = priest("", { savedVariables: WITH_FRAMES });
  addon.eval(`${CC}.Add("ctrl-BUTTON2", "spell", "Flash Heal", 2061, 1) ${CC}.Add("BUTTON3", "spell", "Flash Heal", 9472, 2)`);
  const before = JSON.stringify(bindings(addon));
  const text = addon.eval(`return ${CC}.Export()`);
  addon.eval(`${CC}.Clear()`);
  addon.eval(`${CC}.Import(${JSON.stringify(text)})`);
  expect(JSON.stringify(bindings(addon))).toBe(before);
});

it("H45-19-51 a fight's end re-reads no options row while the window is closed, and the window re-reads as it opens", () => {
  const addon = priest();
  addon.eval('for _, p in ipairs(ns.Options.PAGES or {}) do ns.Options.Show(p.key) end ns.Options.Show("clickcast") ns.Options.Hide()');
  addon.eval(`__refreshes = 0 local try = ns.Try ns.Try = function(what, ...) if what == "refresh options row" then __refreshes = __refreshes + 1 end return try(what, ...) end`);
  addon.world.combat(true);
  addon.world.combat(false);
  addon.fire("ACTIVE_TALENT_GROUP_CHANGED", 1, 2);
  const closed = addon.eval("return __refreshes");
  addon.eval('ns.Options.Show("clickcast")');
  expect([closed, addon.eval("return __refreshes") > 0]).toEqual([0, true]);
});

// A spell's rank text can load after the catalog was built (forever Blizzard_APIDocumentationGenerated/
// SpellDocumentation.lua:1144 SPELL_TEXT_UPDATE, payload spellID; SpellBookDocumentation.lua:1020 subName may be empty).
it("H45-6-R2 the catalog is rebuilt when a spell's text loads", () => {
  const addon = priest();
  const before = addon.eval(`return #${CS}.Catalog().spells`);
  addon.eval("C_SpellBook.GetNumSpellBookSkillLines = function() return 0 end");
  expect(addon.eval(`return #${CS}.Catalog().spells`), "the cached catalog is kept until an event").toBe(before);
  addon.fire("SPELL_TEXT_UPDATE", 9472);
  expect(addon.eval(`return #${CS}.Catalog().spells`)).toBe(0);
});

it("H70-p-R1 the Click casting page's sample tile is square with Corners rounded, as a raid tile is", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Theme.Settings().corners = "rounded" ns.Theme.Refresh() ns.Options.Show("clickcast")');
  const out = addon.eval(`local T, tile = ns.Theme
    for _, w in ipairs(__wfgStub.frames) do if w.tile and w.tile.bar and w.tile.result then tile = w.tile end end
    local real = CreateFrame("Button", nil, UIParent) real:SetSize(100, 48) T.HudPanel(real, { size = "square" })
    return { T.CornerAt(tile, "TOPLEFT"), T.CornerAt(real, "TOPLEFT") }`);
  expect(out, "the sample tile's corner and a raid tile's (Modules/RaidFrames.lua paints tiles square): no arc").toEqual([0, 0]);
});

it("H70-p-R2 the Click casting page's spell icon frames are square with Corners rounded, as an icon's edge is", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Theme.Settings().corners = "rounded" ns.Theme.Refresh() ns.Options.Show("clickcast")');
  const corners = addon.eval(`local out = {}
    for _, w in ipairs(__wfgStub.frames) do
      if w.letter and w.icon and w.Set and #out < 3 then out[#out + 1] = ns.Theme.CornerAt(w, "TOPLEFT") end
    end
    return out`);
  expect(corners.length, "the grid's icon frames are found").toBeGreaterThan(0);
  expect(corners, "each with no arc").toEqual(corners.map(() => 0));
});
