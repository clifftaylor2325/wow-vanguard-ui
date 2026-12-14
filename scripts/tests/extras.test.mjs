// extras: Vanguard's real Lua in the TEST-ONLY headless client (scripts/lib/lua-harness.mjs).

import { expect, it } from "vitest";
import { RETAIL_CLIENT } from "../lib/lua-harness.mjs";
import { AFK_ENV, CLICK_LUA, FAKE_FADES, RAID_ENV, RISE, UNITS_ENV, chatHas, isTok, loggedIn, raidButton, setCombat } from "./helpers.mjs";

// TEST-ONLY group extras: a raid tank (raid1) targeting the boar, and a party pet targeting nothing.
const GROUP_EXTRAS_ENV = `
  __units.raid1 = { name = "TEST-ONLY Tank", hp = 300, maxhp = 1000, power = 0, maxpower = 0, ptype = "RAGE", player = true, class = "ROGUE" }
  __units.raid1target = __units.target
  __units.partypet1 = { name = "TEST-ONLY Wolf", hp = 50, maxhp = 100, power = 0, maxpower = 0, ptype = "FOCUS", reaction = 5 }
  function __mt(i, unit)
    local b = CreateFrame("Button", "Vanguard_MainTanksUnitButton" .. i, Vanguard_MainTanks, "SecureUnitButtonTemplate")
    Vanguard_MainTanks.initialConfigFunction(Vanguard_MainTanks, b:GetName())
    b:SetAttribute("unit", unit)
    return b
  end
`;
it("main tank frames: the raid's main tanks and assists, with what each is targeting", () => {
  const addon = loggedIn(UNITS_ENV + GROUP_EXTRAS_ENV);
  const header = addon.eval(`local h = Vanguard_MainTanks
    return { h:GetAttribute("groupFilter"), h:GetAttribute("showRaid"), h:GetAttribute("template"), h.__states.visibility, h:GetAttribute("initialConfigFunction") == ns.GetModule("MainTanks").INIT }`);
  expect(header, "a secure header of the raid's main tanks and assists, shown in a raid").toEqual(["MAINTANK,MAINASSIST", true, "SecureUnitButtonTemplate", "[group:raid] show; hide", true]);
  expect([addon.eval("return { ns.MoverPoint('maintanks') }"), addon.eval("return { Vanguard_MainTanksHolder:GetWidth(), Vanguard_MainTanksHolder:GetHeight() }")], "movable, at the top left beside the raid tools, room for four").toEqual([["TOPLEFT", "TOPLEFT", 400, -20], [236, 100]]);
  addon.eval('__mt(1, "raid1") __wfgStub.advance(0.5)');
  // The first tile: bar value and color, name, target line and its color.
  const tile = () => addon.eval("local b = Vanguard_MainTanksUnitButton1 return { b.bar.__value, b.bar.__barColor, b.name:GetText(), b.target:GetText(), b.target.__textColor }");
  const one = tile();
  expect([one[0], one[1].slice(0, 3), one[2], one[3], isTok(addon, one[4], "hostile")], "health in their class color, their name, and their target in its reaction color").toEqual([300, [1, 0.96, 0.41], "TEST-ONLY Tank", "TEST-ONLY Boar", true]);
  addon.eval("__units.raid1target = nil __wfgStub.advance(0.5)");
  expect(tile()[3], "no target, no line").toBe("");
  addon.eval('__units.raid1.name = "TEST-ONLY Renamed" Vanguard_MainTanksUnitButton1:SetAttribute("unit", "raid9") Vanguard_MainTanksUnitButton1:Hide() Vanguard_MainTanksUnitButton1:Show()');
  expect(tile()[2], "a unit that isn't there leaves the tile as it was").toBe("TEST-ONLY Tank");
  const off = loggedIn(UNITS_ENV, { savedVariables: "VanguardDB.profiles = { Default = { modules = { MainTanks = false } } }" });
  expect(off.eval("return Vanguard_MainTanks == nil"), "switched off under Modules, nothing is built").toBe(true);
});
it("main tank tiles: hovering one out of combat shows its unit's tooltip", () => {
  const addon = loggedIn(UNITS_ENV + GROUP_EXTRAS_ENV);
  addon.eval('__mt(1, "raid1")');
  expect(addon.eval("local b = Vanguard_MainTanksUnitButton1 b:GetScript('OnEnter')(b) return { GameTooltip:GetOwner() == b, GameTooltip.__unit }"), "the tile owns the tooltip, showing its unit").toEqual([true, "raid1"]);
});
it("main tank tiles take their handle's scale and opacity (the header sits beside its holder)", () => {
  const addon = loggedIn(UNITS_ENV + RAID_ENV);
  // The header's scale and opacity.
  const look = () => addon.eval("return { Vanguard_MainTanks:GetScale(), Vanguard_MainTanks:GetAlpha() }");
  expect(look(), "at 100% as built").toEqual([1, 1]);
  addon.eval('ns.SetMoverScale("maintanks", 2) ns.SetMoverAlpha("maintanks", 0.3)');
  expect(look(), "at the handle's scale and opacity").toEqual([2, 0.3]);
  setCombat(addon, true);
  addon.eval('ns.SetMoverScale("maintanks", 1)');
  expect(look()[0], "in combat the secure header waits").toBe(2);
  setCombat(addon, false);
  expect(look()[0], "and follows once the fight is over").toBe(1);
});

it("main tank tiles: a new holder scale pins each tile's bar one pixel inside its panel at that scale", () => {
  const addon = loggedIn(UNITS_ENV + GROUP_EXTRAS_ENV);
  addon.eval('__mt(1, "raid1")');
  // The bar's inset over one screen pixel at the tile's scale now.
  const inset = () => addon.eval("local b = Vanguard_MainTanksUnitButton1 return math.floor(b.bar.__points.TOPLEFT.x / ns.Theme.Pixel(b) * 100 + 0.5) / 100");
  expect(inset(), "built: one pixel").toBe(1);
  addon.eval('ns.SetMoverScale("maintanks", 2)');
  addon.update(0);
  expect([addon.eval("return Vanguard_MainTanks:GetScale()"), inset()], "at twice the size: still one pixel").toEqual([2, 1]);
});
it("party pets and targets: a tile's bar stays one pixel inside its panel at a saved handle scale and after a new one", () => {
  const addon = loggedIn(UNITS_ENV, { savedVariables: "VanguardDB.profiles = { Default = { PartyExtras = { show = true }, positions = { partyextras = { scale = 2 } } } }" });
  // The column's scale and the bar's inset in screen pixels.
  const at = () => addon.eval("local b = Vanguard_partypet1 return { Vanguard_PartyExtras:GetScale(), math.floor(b.bar.__points.TOPLEFT.x / ns.Theme.Pixel(b) * 100 + 0.5) / 100 }");
  expect(at(), "logged in at a saved scale of 2: one pixel").toEqual([2, 1]);
  addon.eval('ns.SetMoverScale("partyextras", 0.5)');
  addon.update(0);
  expect(at(), "the handle scaled to 0.5: still one pixel").toEqual([0.5, 1]);
});
it("main tank frames without secure snippets: the header copies the clicks; tiles are sized and set up out of combat", () => {
  const addon = loggedIn(UNITS_ENV + GROUP_EXTRAS_ENV + 'SecureHandlerExecute = function() error("TEST-ONLY: snippets do not compile") end');
  expect(addon.eval("local h = Vanguard_MainTanks return { h:GetAttribute('initialConfigFunction') == nil, h:GetAttribute('_initialAttributeNames') }"),
    "no init snippet; the header copies the clicks").toEqual([true, "*type1,*type2"]);
  addon.eval('local b = CreateFrame("Button", "Vanguard_MainTanksUnitButton1", Vanguard_MainTanks, "SecureUnitButtonTemplate") b:SetAttribute("unit", "raid1")');
  addon.fire("GROUP_ROSTER_UPDATE");
  const MT = addon.eval('local MT = ns.GetModule("MainTanks") return { MT.W, MT.H }');
  expect(addon.eval("local b = Vanguard_MainTanksUnitButton1 return { b:GetWidth(), b:GetHeight(), b:GetAttribute('*type1'), b.bar ~= nil }"),
    "the tile has its size, its click and the tile setup").toEqual([MT[0], MT[1], "target", true]);
});
it("party pets and targets: small tiles above the party, only in a party, when switched on", () => {
  expect(loggedIn(UNITS_ENV + GROUP_EXTRAS_ENV).eval("return Vanguard_PartyExtras == nil"), "off until you turn it on").toBe(true);
  const addon = loggedIn(UNITS_ENV + GROUP_EXTRAS_ENV + CLICK_LUA, { savedVariables: "VanguardDB.profiles = { Default = { PartyExtras = { show = true } } }" });
  const tiles = addon.eval(`local pet, target = Vanguard_partypet1, Vanguard_party4target
    return { #ns.GetModule("PartyExtras").tiles, pet:GetAttribute("unit"), pet.__watched, target:GetAttribute("unit"), target.__points.TOPLEFT.x, target.__points.TOPLEFT.y, Vanguard_PartyExtras.__states.visibility }`);
  expect(tiles, "a pet and a target tile per party member, each shown while its unit exists, the column only in a party").toEqual([8, "partypet1", true, "party4target", 94, -54, "[group:raid] hide; [group:party] show; hide"]);
  expect(addon.eval("return { ns.MoverPoint('partyextras') }"), "movable, just above the party, risen with the block around your character").toEqual(["BOTTOM", "BOTTOM", -240, 606 + RISE.frames]);
  addon.eval("ns.GetModule('MainTanks').Paint(Vanguard_partypet1)");
  expect(addon.eval("return { Vanguard_partypet1.name:GetText(), Vanguard_partypet1.target == nil }"), "the pet's name on its tile, no target line").toEqual(["TEST-ONLY Wolf", true]);
  addon.slash("");
  addon.eval('__click("Unit frames")');
  expect(addon.eval('return __click("Party pets and targets, above the party") and VanguardDB.profiles.Default.PartyExtras.show'), "the switch is under Unit frames").toBe(false);
});
it("H28-I1: click casting reaches the main tank tiles and the party pet tiles, not the party target tiles", () => {
  const addon = loggedIn(UNITS_ENV + GROUP_EXTRAS_ENV, { savedVariables: "VanguardDB.profiles = { Default = { PartyExtras = { show = true } } }" });
  addon.eval('ns.GetModule("ClickCast").Add("BUTTON2", "spell", "Renew", 139) __mt(1, "raid1")');
  // A tile's Right click: its type and spell.
  const right = (b) => addon.eval(`return { ${b}:GetAttribute("type2") or false, ${b}:GetAttribute("spell2") or false }`);
  expect([right("Vanguard_MainTanksUnitButton1"), right("Vanguard_partypet1"), right("Vanguard_party1target")], "a tank tile made later and a pet tile cast Renew; a target tile keeps its own clicks").toEqual([["spell", "Renew"], ["spell", "Renew"], [false, false]]);
});
it("party pets and targets: on a canvas under 676 tall the column sits right of the party, on screen", () => {
  // The column's spot and rect on a w x h canvas, with the raid frames' party column's right edge.
  const at = (w, h) => {
    const addon = loggedIn(UNITS_ENV + GROUP_EXTRAS_ENV + `__wfgStub.setScreen(${w}, ${h})`, { savedVariables: "VanguardDB.profiles = { Default = { PartyExtras = { show = true } } }" });
    const r = addon.frame("Vanguard_PartyExtras").rect, party = addon.frame("Vanguard_RaidHolder").rect;
    return { spot: addon.eval("return { ns.MoverPoint('partyextras') }"), top: r.bottom + r.height, left: r.left, partyRight: party.left + party.width };
  };
  expect(at(1365, 768).spot, "768 tall: just above the party, as before").toEqual(["BOTTOM", "BOTTOM", -240, 606]);
  const short = at(835, 668);
  expect([short.spot, short.top <= 668, short.left > short.partyRight], "668 tall (UI scale 1.15): right of the party column, its top on the screen").toEqual([["BOTTOMLEFT", "BOTTOM", -66, 396], true, true]);
});
it("/vg factionart: which of the game's own faction pictures the client has", () => {
  const addon = loggedIn(`C_Texture = { GetAtlasInfo = function(name) if name:find("MountJournal") then return { width = 64 } end end }
    UnitFactionGroup = function() return "Horde" end`);
  addon.slash("factionart");
  const lines = addon.chat().join("\n");
  expect([/you're Horde/.test(lines), /atlas MountJournalIcons-Horde\s+\|c\w+yes/.test(lines), /atlas UI-HUD-UnitFrame-Player-PVP-HordeIcon\s+\|c\w+missing/.test(lines)], "your faction, and each atlas found or missing").toEqual([true, true, true]);
  addon.eval("ns.FactionArt.tester.SetTexture = function(_, file) return file:find('Timer') ~= nil end");
  expect(addon.eval("return { ns.FactionArt.HasFile('Interface\\\\Timer\\\\Horde-Logo'), ns.FactionArt.HasFile('Interface\\\\TargetingFrame\\\\UI-PVP-Horde') }"), "a file counts when the client loads it").toEqual([true, false]);
  addon.eval("UnitFactionGroup = function() return { __secret = true } end issecretvalue = function(v) return __wfgRawType(v) == 'table' and rawget(v, '__secret') == true end");
  expect(addon.eval("return ns.FactionArt.Faction()"), "a hidden answer counts as none").toBe("none");
  const bare = loggedIn("C_Texture = nil UnitFactionGroup = nil");
  expect(bare.eval("return { ns.FactionArt.HasAtlas('MountJournalIcons-Horde'), ns.FactionArt.Faction() }"), "a client without these calls has none, and no faction").toEqual([false, "none"]);
});
it("/vg factionart: its words come from the string table, the neutral faction too", () => {
  const addon = loggedIn(`C_Texture = { GetAtlasInfo = function(name) if name:find("MountJournal") then return { width = 64 } end end }
    UnitFactionGroup = function() return "Neutral" end`, { client: '__wfgWorld.locale = "deDE"' });
  addon.eval('ns.L["atlas"], ns.L["file"], ns.L["yes"] = "TEST-ONLY Atlas", "TEST-ONLY Datei", "TEST-ONLY ja"');
  addon.slash("factionart");
  const lines = addon.chat().join("\n");
  expect([/du bist keine\)/.test(lines), /TEST-ONLY Atlas MountJournalIcons-Horde\s+\|c\w+TEST-ONLY ja/.test(lines), /TEST-ONLY Atlas UI-HUD-UnitFrame-Player-PVP-HordeIcon\s+\|c\w+fehlt/.test(lines), /TEST-ONLY Datei /.test(lines)], "no faction, found, missing and file, each in the client's words").toEqual([true, true, true, true]);
});
it("/vg factionart: your faction is named in the client's language (H47-1-56)", () => {
  // UnitFactionGroup returns factionGroupTag, localized (Blizzard_APIDocumentationGenerated/UnitDocumentation.lua, both clients).
  const addon = loggedIn(`C_Texture = { GetAtlasInfo = function() end }
    UnitFactionGroup = function() return "Horde", "Horda" end`, { client: '__wfgWorld.locale = "esES"' });
  addon.slash("factionart");
  expect(addon.chat().join("\n"), "the localized name in the line").toMatch(/Horda/);
  expect(addon.eval("return { ns.FactionArt.Faction(), ns.FactionArt.FactionName() }"), "the token for logic, the name for showing").toEqual(["Horde", "Horda"]);
});
it("the faction look: the crest only by default, the crest and heading font, and Off", () => {
  const addon = loggedIn(UNITS_ENV + CLICK_LUA + '__faction = "Alliance" UnitFactionGroup = function() return __faction end');
  addon.eval('ns.Theme.Settings().faction = "auto" ns.Theme.Refresh()');
  // A new title and label string's font file, and a new crest's texture, color and shown state.
  const look = () => addon.eval(`local T = ns.Theme
    local title, label = T.Text(UIParent:CreateFontString(), "title"), T.Text(UIParent:CreateFontString(), "label")
    local c = Vanguard_AfkScreen.crest
    return { title.__font[1]:match("[^\\\\]+$"), label.__font[1]:match("[^\\\\]+$"), c:IsShown(), (c.__texture or ""):match("[^\\\\]+$") or "", c.__vertexColor }`);
  const ally = look();
  expect(ally.slice(0, 4), "Alliance: Cinzel headings (body text stays Fira Sans), the crossed swords").toEqual(["Cinzel-SemiBold.ttf", "FiraSansCondensed-Medium.ttf", true, "lorc-crossed-swords"]);
  expect(isTok(addon, ally[4], "allianceCrest"), "in Alliance gold").toBe(true);
  expect(addon.eval("return { Vanguard_QuestDialog.crest.vgAlpha, Vanguard_QuestDialog.crest.__vertexColor[4] }"), "a faint watermark in the quest dialog").toEqual([0.1, 0.1]);
  addon.eval('__faction = "Horde"');
  addon.fire("NEUTRAL_FACTION_SELECT_RESULT");
  const horde = look();
  expect([horde[0], horde[3], isTok(addon, horde[4], "hordeCrest")], "Horde: Metamorphous and the crossed axes, in Horde red").toEqual(["Metamorphous-Regular.ttf", "lorc-crossed-axes", true]);
  addon.slash("");
  // The font file of the options page's name (a display title, so it takes the heading font).
  const pageFont = () => addon.eval(`for _, c in ipairs({ Vanguard_Options:GetChildren() }) do if c.cards and c:IsShown() then return c.bar.title.__font[1]:match("[^\\\\]+$") end end`);
  expect([addon.eval("return Vanguard_Options.crest:IsShown() and Vanguard_Options.crest:GetParent() == Vanguard_Options.footer"), pageFont()], "the crest in the options window's footer, the page's name in the Horde heading font").toEqual([true, "Metamorphous-Regular.ttf"]);
  addon.eval('__click("Faction look")');
  const off = look();
  expect([off[0], off[2], pageFont()], "Off: the usual heading font, no crests, at once").toEqual(["FiraSansCondensed-SemiBold.ttf", false, "FiraSansCondensed-SemiBold.ttf"]);
  // Off, then Crest only, then Crest and heading font: the cycle's order.
  addon.eval('__click("Faction look") __click("Faction look") __faction = "Neutral" ns.Theme.Refresh()');
  expect(look().slice(0, 3), "a neutral character keeps the usual look").toEqual(["FiraSansCondensed-SemiBold.ttf", "FiraSansCondensed-Medium.ttf", false]);
  addon.eval('__faction = "Alliance" ns.Theme.Settings().faction = "crest" ns.Theme.Refresh()');
  expect(look().slice(0, 3), "Crest only: the usual headings, the crest shown").toEqual(["FiraSansCondensed-SemiBold.ttf", "FiraSansCondensed-Medium.ttf", true]);
  addon.eval('ns.Theme.Settings().faction = "auto" ns.Theme.Refresh()');
  addon.eval('ns.Theme.Settings().font = "client" ns.Theme.Refresh()');
  expect(addon.eval("return { ns.Theme.HeadingFont() == nil, Vanguard_AfkScreen.crest:IsShown() }"), "with the game's font chosen, headings follow it (the crest stays)").toEqual([true, true]);
});
// TEST-ONLY trainer: two services you can learn (5s and 20s), one you can't yet, one learned; 22s on hand.
const TRAINER_ENV = `
  __services = { { "TEST-ONLY Bolt", "available", 500 }, { "TEST-ONLY Ward", "unavailable", 100 }, { "TEST-ONLY Blast", "available", 2000 }, { "TEST-ONLY Old", "used", 0 } }
  __money, __learned = 2200, {}
  GetMoney = function() return __money end
  GetNumTrainerServices = function() return #__services end
  GetTrainerServiceInfo = function(i) local s = __services[i] return s[1], "", s[2], false end
  GetTrainerServiceCost = function(i) return __services[i][3] end
  BuyTrainerService = function(i) __learned[#__learned + 1] = __services[i][1] __money = __money - __services[i][3] __services[i][2] = "used" end
  Enum.TrainerType = { General = 0, Tradeskills = 2, Pet = 3 }
  C_Trainer = { GetTrainerType = function() return 0 end }
  C_Timer = { After = function(_, fn) fn() end }
  function __loadTrainer(withTrain)
    ClassTrainerFrame = CreateFrame("Frame", "ClassTrainerFrame", UIParent)
    if withTrain then ClassTrainerTrainButton = CreateFrame("Button", "ClassTrainerTrainButton", ClassTrainerFrame) end
  end
`;
// The Train all button: its label, whether it's enabled, and where it sits.
const trainButton = (addon) => addon.eval(`local b = ns.GetModule("Errands").trainButton
  if not b then return false end
  local p = b.__points.RIGHT or b.__points.BOTTOMLEFT
  return { text = b.text:GetText(), enabled = b:IsEnabled(), shown = b:IsShown(), by = p.rel:GetName() }`);
it("Train all at a trainer: learns what you can afford, one at a time", () => {
  const addon = loggedIn(TRAINER_ENV);
  expect(trainButton(addon), "no trainer window yet, no button").toBe(false);
  addon.eval("__loadTrainer(true)");
  addon.fire("ADDON_LOADED", "Blizzard_TrainerUI");
  addon.fire("TRAINER_SHOW");
  expect(trainButton(addon), "on the trainer's window, beside its own Train button, with the count one click learns").toEqual({ text: "Train all (1)", enabled: true, shown: true, by: "ClassTrainerTrainButton" });
  addon.eval('ns.GetModule("Errands").trainButton.__scripts.OnClick()');
  expect(addon.eval("return __learned"), "learns what 22s pays for, then stops").toEqual(["TEST-ONLY Bolt"]);
  expect(chatHas(addon, /Trained 1 skill\(s\) for 5s 0c\./), "and says what it cost").toBe(true);
  expect(trainButton(addon).enabled, "the one left costs more than you have").toBe(false);
  addon.eval("__money = 5000");
  addon.fire("TRAINER_UPDATE");
  setCombat(addon, true);
  addon.eval('ns.GetModule("Errands").trainButton.__scripts.OnClick()');
  expect(addon.eval("return #__learned"), "nothing in combat").toBe(1);
  setCombat(addon, false);
  addon.fire("TRAINER_CLOSED");
  addon.eval('ns.GetModule("Errands").trainButton.__scripts.OnClick()');
  expect(addon.eval("return #__learned"), "nor once the trainer closed").toBe(1);
  addon.fire("TRAINER_SHOW");
  addon.eval('ns.GetModule("Errands").trainButton.__scripts.OnClick()');
  expect([addon.eval("return __learned"), trainButton(addon).text], "then the rest").toEqual([["TEST-ONLY Bolt", "TEST-ONLY Blast"], "Train all"]);
  const loaded = loggedIn(TRAINER_ENV + "__loadTrainer(false)", { savedVariables: "VanguardDB.profiles = { Default = { Errands = { trainAll = false } } }" });
  loaded.fire("TRAINER_SHOW");
  expect(trainButton(loaded), "a window already loaded gets it too; switched off it hides").toMatchObject({ shown: false, by: "ClassTrainerFrame" });
});
it("Train all: its tooltip says what the list costs and what one click buys, greyed out too", () => {
  const addon = loggedIn(TRAINER_ENV + "__loadTrainer(true)");
  addon.fire("TRAINER_SHOW");
  // The tooltip's text as the button shows it on hover.
  const tip = () => addon.eval('local b = ns.GetModule("Errands").trainButton b.__scripts.OnEnter(b) return GameTooltip.__lines[1].text');
  expect(tip(), "two skills, one affordable").toBe("2 skill(s) for 25s 0c; you can afford 1 (5s 0c).");
  addon.eval("__money = 9000");
  addon.fire("TRAINER_UPDATE");
  expect([tip(), addon.eval('return ns.GetModule("Errands").trainButton.text:GetText()')], "all of them, and the count says so").toEqual(["2 skill(s) for 25s 0c.", "Train all (2)"]);
  addon.eval("__money = 100");
  addon.fire("TRAINER_UPDATE");
  expect(tip(), "greyed out, it says why").toBe("Not enough gold for any: the cheapest is 5s 0c.");
  addon.eval('__services = {} ns.GetModule("Errands").trainButton.__scripts.OnLeave()');
  expect([tip(), addon.eval("return GameTooltip:IsShown()")], "nothing to learn").toEqual(["Nothing to learn here right now.", true]);
  addon.eval('ns.GetModule("Errands").trainButton.__scripts.OnLeave()');
  expect(addon.eval("return GameTooltip:IsShown()"), "leaving hides it").toBe(false);
});
// TEST-ONLY trainer as the game reports it: GetTrainerServiceInfo is name, kind, texture, ...; buying
// changes nothing until the server answers (money and list as they were), or removes the service from the list.
const FOREVER_TRAINER_ENV = `
  __services = { { "TEST-ONLY Bolt", "available", 500 }, { "TEST-ONLY Ward", "unavailable", 100 }, { "TEST-ONLY Blast", "available", 2000 }, { "TEST-ONLY Gust", "available", 1000 } }
  __money, __learned, __shrink = 3200, {}, false
  GetMoney = function() return __money end
  GetNumTrainerServices = function() return #__services end
  GetTrainerServiceInfo = function(i) local s = __services[i] return s[1], s[2], 134400, 1, "Rank 1" end
  GetTrainerServiceCost = function(i) return __services[i][3] end
  BuyTrainerService = function(i) __learned[#__learned + 1] = __services[i][1] if __shrink then table.remove(__services, i) end end
  Enum.TrainerType = { General = 0, Tradeskills = 2, Pet = 3 }
  C_Trainer = { GetTrainerType = function() return 0 end }
  ClassTrainerFrame = CreateFrame("Frame", "ClassTrainerFrame", UIParent)
`;
it("Train all is narrow enough to leave the player's money line clear", () => {
  const addon = loggedIn(TRAINER_ENV);
  addon.eval("__loadTrainer(true) ClassTrainerTrainButton:SetHeight(25)");
  addon.fire("ADDON_LOADED", "Blizzard_TrainerUI");
  expect(addon.eval('return ns.GetModule("Errands").trainButton:GetWidth()')).toBeLessThanOrEqual(100);
  expect(addon.eval('return { ns.GetModule("Errands").trainButton:GetHeight(), ClassTrainerTrainButton:GetHeight() }'), "same height as Train").toEqual([25, 25]);
});
it("Train all counts what the trainer took, and says when it took fewer than were asked", () => {
  const addon = loggedIn(FOREVER_TRAINER_ENV);
  addon.fire("TRAINER_SHOW");
  addon.eval('ns.GetModule("Errands").trainButton.__scripts.OnClick()');
  expect(chatHas(addon, /Trained/), "nothing is said before the trainer answers").toBe(false);
  addon.eval("__services[1][2] = 'used'");
  addon.advance(1.1);
  expect(chatHas(addon, /Trained 1 of 2 skill\(s\) for 5s 0c\./), "one of two taken: the line says so, and charges only that one").toBe(true);
  const closed = loggedIn(FOREVER_TRAINER_ENV);
  closed.fire("TRAINER_SHOW");
  closed.eval('ns.GetModule("Errands").trainButton.__scripts.OnClick()');
  closed.fire("TRAINER_CLOSED");
  closed.advance(1.1);
  expect(chatHas(closed, /Trained 2 skill\(s\) for 25s 0c\./), "a closed trainer cannot be read: what was asked").toBe(true);
});
it("Train all in one click: no purchase twice, the budget counted before the game answers, a list that re-indexes", () => {
  const addon = loggedIn(FOREVER_TRAINER_ENV);
  addon.fire("TRAINER_SHOW");
  addon.eval('ns.GetModule("Errands").trainButton.__scripts.OnClick()');
  expect(addon.eval("return __learned"), "32s on hand, game still showing everything: Bolt (5s) and Blast (20s), not Gust (10s: only 7s left), none twice").toEqual(["TEST-ONLY Bolt", "TEST-ONLY Blast"]);
  addon.eval("for _, s in ipairs(__services) do if s[1] ~= 'TEST-ONLY Gust' then s[2] = 'used' end end");
  addon.advance(1.1);
  expect(chatHas(addon, /Trained 2 skill\(s\) for 25s 0c\./), "one line for the whole click, once the trainer has answered").toBe(true);
  const shrinking = loggedIn(FOREVER_TRAINER_ENV + "__shrink = true __money = 100000");
  shrinking.fire("TRAINER_SHOW");
  shrinking.eval('ns.GetModule("Errands").trainButton.__scripts.OnClick()');
  expect(shrinking.eval("return __learned"), "the list shrinking under the buying (indexes shifting) skips and repeats nothing").toEqual(["TEST-ONLY Bolt", "TEST-ONLY Blast", "TEST-ONLY Gust"]);
  const capped = loggedIn(FOREVER_TRAINER_ENV + "__shrink = true __money = 100000 ns.GetModule('Errands').TRAIN_STEPS = 2");
  capped.fire("TRAINER_SHOW");
  capped.eval('ns.GetModule("Errands").trainButton.__scripts.OnClick()');
  expect(capped.eval("return #__learned"), "a click learns at most TRAIN_STEPS services").toBe(2);
  const plan = loggedIn(FOREVER_TRAINER_ENV + "__money = 100000 ns.GetModule('Errands').TRAIN_STEPS = 1");
  plan.fire("TRAINER_SHOW");
  expect(plan.eval("return ns.GetModule('Errands').TrainPlan().count"), "the count it shows stops at the same cap").toBe(1);
});
// Z2-1: a pet trainer's costs are the pet's training points, and the game's own Train button asks before taking up a profession.
const PET_TRAINER_ENV = FOREVER_TRAINER_ENV + `
  Enum.TrainerType = { General = 0, Tradeskills = 2, Pet = 3 }
  __trainerType = 3
  C_Trainer = { GetTrainerType = function() return __trainerType end }
`;
it("Train all does nothing at a pet trainer: the costs are training points, not gold", () => {
  const addon = loggedIn(PET_TRAINER_ENV + "__money = 100000");
  addon.fire("TRAINER_SHOW");
  addon.eval('ns.GetModule("Errands").trainButton.__scripts.OnClick()');
  expect(addon.eval("return #__learned"), "no purchase at a pet trainer, however much gold").toBe(0);
  expect(trainButton(addon), "the button has nothing to train").toMatchObject({ text: "Train all", enabled: false });
  addon.eval("__trainerType = 0");
  addon.fire("TRAINER_UPDATE");
  expect(trainButton(addon).text, "the same list at a class trainer is bought from").toBe("Train all (3)");
});
it("Train all does nothing at a trainer the Forever client cannot name the type of, and trains on Retail, which has no pet trainers", () => {
  for (const blind of ["C_Trainer = nil", "C_Trainer.GetTrainerType = function() return nil end", "Enum.TrainerType = nil"]) {
    const addon = loggedIn(FOREVER_TRAINER_ENV + "__money = 100000 " + blind);
    addon.fire("TRAINER_SHOW");
    addon.eval('ns.GetModule("Errands").trainButton.__scripts.OnClick()');
    expect(addon.eval("return #__learned"), `unknown is not "not a pet trainer" (${blind})`).toBe(0);
  }
  const retail = loggedIn(FOREVER_TRAINER_ENV + "__money = 100000 C_Trainer = nil Enum.TrainerType = nil", { client: RETAIL_CLIENT });
  retail.fire("TRAINER_SHOW");
  retail.eval('ns.GetModule("Errands").trainButton.__scripts.OnClick()');
  expect(retail.eval("return #__learned"), "Retail trains with no type call").toBe(3);
});
it("Train all skips a profession to take up: the game's own Train button asks first", () => {
  const addon = loggedIn(PET_TRAINER_ENV + "__money = 100000 __trainerType = 2 GetTrainerServiceCost = function(i) return __services[i][3], __services[i][1] == 'TEST-ONLY Blast' end");
  addon.fire("TRAINER_SHOW");
  addon.eval('ns.GetModule("Errands").trainButton.__scripts.OnClick()');
  expect(addon.eval("return __learned"), "Blast is a profession; the others are learned").toEqual(["TEST-ONLY Bolt", "TEST-ONLY Gust"]);
});
// TEST-ONLY merchant stock: 90011 sells singly (5c, stacks of 20), 90012 in fives (40c for 5), 90013 is sold out.
const STOCK_ENV = `
  __goods = { { id = 90011, price = 5, stack = 1, left = -1, max = 20 }, { id = 90012, price = 40, stack = 5, left = -1, max = 10 }, { id = 90013, price = 1, stack = 1, left = 0, max = 20 } }
  __have, __buys, __money = { [90011] = 5 }, {}, 100000
  GetMoney = function() return __money end
  GetMerchantNumItems = function() return #__goods end
  GetMerchantItemLink = function(i) return "|cffffffff|Hitem:" .. __goods[i].id .. "::|h[TEST-ONLY Good]|h|r" end
  GetMerchantItemMaxStack = function(i) return __goods[i].max end
  C_MerchantFrame = { GetItemInfo = function(i) local g = __goods[i] return { price = g.price, stackCount = g.stack, numAvailable = g.left } end }
  BuyMerchantItem = function(i, n) local g = __goods[i] __buys[#__buys + 1] = { g.id, n } __have[g.id] = (__have[g.id] or 0) + n __money = __money - math.ceil(g.price / g.stack * n) end
  C_Item = { GetItemCount = function(id) return __have[id] or 0 end, GetItemInfo = function(id) if id == 90011 then return "TEST-ONLY Bread" end end }
  C_Timer = { After = function(_, fn) fn() end }
`;
it("keep stocked: /vg stock sets the list, a merchant tops you up", () => {
  const addon = loggedIn(STOCK_ENV);
  addon.slash("stock");
  expect(chatHas(addon, /stock list is empty/), "an empty list says how to add").toBe(true);
  addon.slash("stock |cffffffff|Hitem:90011::|h[TEST-ONLY Bread]|h|r 45");
  addon.slash("stock item:90012 12");
  addon.slash("stock 90013 3");
  addon.slash("stock 90014");
  expect(chatHas(addon, /Keeping 45 × TEST-ONLY Bread\./) && chatHas(addon, /Usage: \/vg stock/), "a shift-clicked item and an amount; no amount, the usage").toBe(true);
  addon.slash("stock");
  expect(chatHas(addon, /Keep 12 × item 90012/), "the list, by name where the game knows it").toBe(true);
  addon.fire("MERCHANT_SHOW");
  expect(addon.eval("return __buys"), "40 more bread in stacks of 20, 12 of the fives rounded up to whole fives, nothing sold out").toEqual([[90011, 20], [90011, 20], [90012, 10], [90012, 5]]);
  expect(chatHas(addon, /Bought 40 × TEST-ONLY Bread for 2s 0c\./) && chatHas(addon, /Bought 15 × item 90012 for 1s 20c\./), "and says what it bought").toBe(true);
  addon.eval("__buys = {}");
  addon.fire("MERCHANT_SHOW");
  expect(addon.eval("return #__buys"), "nothing when you have enough").toBe(0);
  addon.eval("__have = {} __buys = {} __money = 150");
  addon.fire("MERCHANT_SHOW");
  expect(addon.eval("return __buys"), "it stops when you can't pay for the next stack").toEqual([[90011, 20]]);
  addon.fire("MERCHANT_CLOSED");
  addon.slash("stock item:90011 0");
  addon.slash("stock clear");
  expect(chatHas(addon, /TEST-ONLY Bread is off your stock list/) && addon.eval("return next(VanguardCharDB.stockList)") === null, "0 removes an item, clear empties the list").toBe(true);
  const old = loggedIn(STOCK_ENV + "C_Timer = nil C_MerchantFrame = nil GetMerchantItemInfo = function(i) local g = __goods[i] return 'x', '', g.price, g.stack, g.left end", { savedVariables: "VanguardDB.profiles = { Default = { Errands = { stockList = { [90012] = 5 } } } }" });
  old.fire("MERCHANT_SHOW");
  expect(old.eval("return __buys"), "a client with the old merchant call (and no timers)").toEqual([[90012, 5]]);
  const off = loggedIn(STOCK_ENV, { savedVariables: "VanguardDB.profiles = { Default = { Errands = { stock = false, stockList = { [90012] = 5 } } } }" });
  off.fire("MERCHANT_SHOW");
  expect(off.eval("return #__buys"), "switched off it buys nothing").toBe(0);
});
it("keep stocked: an item the merchant lists in two gold rows is bought once, from its cheapest row in stock", () => {
  const addon = loggedIn(STOCK_ENV + "__goods[#__goods + 1] = { id = 90011, price = 6, stack = 1, left = -1, max = 20 } __goods[1].left = 0", { savedVariables: "VanguardDB.profiles = { Default = { Errands = { stockList = { [90011] = 25 } } } }" });
  addon.fire("MERCHANT_SHOW");
  expect(addon.eval("return __buys"), "row 1 is sold out, so the goal of 20 more comes from row 4 only").toEqual([[90011, 20]]);
  const both = loggedIn(STOCK_ENV + "__goods[#__goods + 1] = { id = 90011, price = 6, stack = 1, left = -1, max = 20 }", { savedVariables: "VanguardDB.profiles = { Default = { Errands = { stockList = { [90011] = 25 } } } }" });
  both.fire("MERCHANT_SHOW");
  expect(both.eval("return __have[90011]"), "both rows in stock: the first row fills the goal and the second adds nothing").toBe(25);
  const cheaper = loggedIn(STOCK_ENV + "__goods[#__goods + 1] = { id = 90011, price = 2, stack = 1, left = -1, max = 20 }", { savedVariables: "VanguardDB.profiles = { Default = { Errands = { stockList = { [90011] = 25 } } } }" });
  cheaper.fire("MERCHANT_SHOW");
  expect(cheaper.eval("return { __have[90011], 100000 - __money }"), "a later row that is cheaper: the 20 come from it, for 2c each").toEqual([25, 40]);
});
// TEST-ONLY item details for the Keep stocked window: 90011 stacks to 20 and has an icon; 90012's info isn't cached.
const STOCK_WINDOW_ENV = STOCK_ENV + `
  C_Item.GetItemInfo = function(id) if id == 90011 then return "TEST-ONLY Bread", "", 1, 1, 1, "", "", 20 end end
  C_Item.GetItemIconByID = function(id) return "TEST-ONLY-ICON-" .. id end
`;
// The Keep stocked window's shown rows, each { name, where, amount, icon }, and whether the empty line shows.
// (An empty Lua table comes back as {}, so no rows is made [] here.)
const stockWindow = (addon) => {
  const w = addon.eval(`local f, rows = Vanguard_StockList, {}
    for i = 1, f.rows.used do local r = f.rows[i] rows[i] = { r.name:GetText(), r.where:GetText(), r.amount:GetText(), r.icon:GetTexture() or false } end
    return { shown = f:IsShown(), rows = rows, empty = f.empty:IsShown() }`);
  return { ...w, rows: Array.isArray(w.rows) ? w.rows : [] };
};
it("keep stocked: Edit list... on Town and gear opens the window, empty at first", () => {
  const addon = loggedIn(CLICK_LUA + STOCK_WINDOW_ENV);
  addon.eval('ns.Options.Show("town") ns.Options.ShowTab("Errands")');
  addon.eval('for _, w in ipairs(__wfgStub.frames) do if w.caption == "Edit list..." and w:IsVisible() then w.__scripts.OnClick(w) end end');
  expect(stockWindow(addon), "open, no rows, the line saying how to add one").toEqual({ shown: true, rows: [], empty: true });
  expect(addon.eval("return Vanguard_StockList.title:GetText()")).toBe("Keep stocked");
  const off = loggedIn(STOCK_WINDOW_ENV, { savedVariables: "VanguardDB.profiles = { Default = { modules = { Errands = false } } }" });
  off.eval("ns.GetModule('Errands').StockWindow.Open()");
  expect([chatHas(off, /Errands is off/), off.eval("return Vanguard_StockList == nil")], "Errands off: it says so and builds nothing").toEqual([true, true]);
});
it("keep stocked: the Item and Carry labels are section-heading column heads: muted capitals in the section size (H27-9-3)", () => {
  const addon = loggedIn(STOCK_WINDOW_ENV);
  addon.eval("ns.GetModule('Errands').StockWindow.Open()");
  const heads = addon.eval(`local out = {} for _, r in ipairs({ Vanguard_StockList:GetRegions() }) do
    local t = r.GetText and r:GetText() if t == "ITEM" or t == "CARRY" then out[#out + 1] = { t, r.__textColor, select(2, r:GetFont()) } end end
    return out`);
  expect(heads.map((h) => h[0]), "both labels, in capitals").toEqual(["ITEM", "CARRY"]);
  expect(heads.map((h) => isTok(addon, h[1], "muted") && h[2] === addon.eval('return ns.Theme.RoleSize("section")')), "muted, section size").toEqual([true, true]);
});
it("keep stocked: an item dragged onto the slot is added with a stack, a row shows where to buy it, and Remove takes it off", () => {
  const addon = loggedIn(STOCK_WINDOW_ENV);
  addon.eval("ns.GetModule('Errands').StockWindow.Open()");
  addon.eval("__wfgWorld.cursor = { type = 'item', id = 90011 } local s = Vanguard_StockList.slot s.__scripts.OnReceiveDrag(s)");
  addon.eval("__wfgWorld.cursor = { type = 'item', id = 90012 } local s = Vanguard_StockList.slot s.__scripts.OnClick(s)");
  expect(stockWindow(addon).rows, "one stack of Bread (20); 90012's stack unknown: 20; never seen at a merchant").toEqual([
    ["TEST-ONLY Bread", "where to buy: not seen yet", "20", "TEST-ONLY-ICON-90011"], ["item 90012", "where to buy: not seen yet", "20", "TEST-ONLY-ICON-90012"]]);
  expect(addon.eval("return { __wfgWorld.cursor == nil, VanguardCharDB.stockList[90011] }"), "the cursor is emptied; the list has it").toEqual([true, 20]);
  addon.eval("VanguardCharDB.stockList[90011] = 45 __wfgWorld.cursor = { type = 'item', id = 90011 } local s = Vanguard_StockList.slot s.__scripts.OnClick(s)");
  expect(stockWindow(addon).rows[0][2], "an item already on the list keeps its amount").toBe("45");
  addon.eval("__wfgWorld.cursor = { type = 'spell', id = 133 } local s = Vanguard_StockList.slot s.__scripts.OnClick(s)");
  addon.eval("local s = Vanguard_StockList.slot s.__scripts.OnClick(s)");
  expect(stockWindow(addon).rows.length, "a spell, or nothing held: nothing added").toBe(2);
  addon.eval("local VM = ns.GetModule('VendorMemory') VM.enabled, VM.Where, VM.Text = true, function(id) return id == 90012 and { { n = 'TEST-ONLY Thomas' } } or nil end, function(e) return e.n end");
  addon.eval("ns.GetModule('Errands').StockWindow.Refresh()");
  expect(stockWindow(addon).rows[1][1], "Vendor memory knows a merchant: sold by them").toBe("sold by TEST-ONLY Thomas");
  expect(addon.eval("return { Vanguard_StockList.rows[1].remove:GetHeight(), Vanguard_StockList.rows[1].amount:GetHeight() }"), "H66-f-7: Remove is as tall as the amount box beside it").toEqual([20, 20]);
  addon.eval("local b = Vanguard_StockList.rows[1].remove b.__scripts.OnClick(b)");
  expect([stockWindow(addon).rows.map((r) => r[0]), addon.eval("return VanguardCharDB.stockList[90011]")], "Remove: the row and the list entry go").toEqual([["item 90012"], null]);
});
it("keep stocked: an amount saves as you type, 0 or an empty box takes the item off when you leave it", () => {
  const addon = loggedIn(STOCK_WINDOW_ENV);
  addon.eval("VanguardCharDB.stockList = { [90011] = 20, [90012] = 5 } ns.GetModule('Errands').StockWindow.Open()");
  // Types text into row i's amount box, as the player would.
  const type = (i, text) => addon.eval(`local b = Vanguard_StockList.rows[${i}].amount b:SetText("${text}") b.__scripts.OnTextChanged(b, true)`);
  // Leaves row i's amount box.
  const leave = (i) => addon.eval(`local b = Vanguard_StockList.rows[${i}].amount b.__scripts.OnEditFocusLost(b)`);
  type(1, "60");
  expect(addon.eval("return VanguardCharDB.stockList[90011]"), "saved at once").toBe(60);
  type(1, "");
  expect(addon.eval("return VanguardCharDB.stockList[90011]"), "an empty box waits").toBe(60);
  leave(2);
  expect(addon.eval("return Vanguard_StockList.rows[2].amount:GetText()"), "leaving a kept amount shows it").toBe("5");
  leave(1);
  expect([addon.eval("return VanguardCharDB.stockList[90011]"), stockWindow(addon).rows.map((r) => r[0])], "left empty: off the list").toEqual([null, ["item 90012"]]);
  type(1, "0");
  leave(1);
  expect(stockWindow(addon), "0: off the list too; the list is empty").toEqual({ shown: true, rows: [], empty: true });
  addon.eval("VanguardCharDB.stockList = { [90011] = 20 } ns.GetModule('Errands').StockWindow.Refresh()");
  type(1, "");
  addon.eval("local SW, b = ns.GetModule('Errands').StockWindow, Vanguard_StockList.rows[1].amount SW.painting = true b.__scripts.OnEditFocusLost(b) SW.painting = nil");
  expect(addon.eval("return VanguardCharDB.stockList[90011]"), "a box hidden by a repaint while you type keeps the item").toBe(20);
  addon.eval("VanguardCharDB.stockList = {}");
  addon.eval("local b = Vanguard_StockList.rows[1].amount b.__scripts.OnEditFocusLost(b) b.__scripts.OnTextChanged(b, true)");
  expect(addon.eval("return next(VanguardCharDB.stockList)"), "a box whose item is gone does nothing").toBe(null);
});
it("keep stocked: Clear list asks first, and /vg stock changes show in the open window", () => {
  const addon = loggedIn(STOCK_WINDOW_ENV);
  addon.eval("ns.GetModule('Errands').StockWindow.Open()");
  addon.eval("local b = Vanguard_StockList.clear b.__scripts.OnClick(b)");
  expect(addon.eval("return Vanguard_Question == nil or not Vanguard_Question:IsShown()"), "an empty list: nothing to ask").toBe(true);
  addon.slash("stock item:90011 45");
  expect(stockWindow(addon).rows.map((r) => r[2]), "/vg stock adds it to the open window").toEqual(["45"]);
  addon.eval("local b = Vanguard_StockList.clear b.__scripts.OnClick(b)");
  expect(addon.eval("return VanguardCharDB.stockList[90011]"), "asked, not yet cleared").toBe(45);
  addon.eval("local q = ns.QuestionFrame and ns.QuestionFrame() for _, w in ipairs(__wfgStub.frames) do if w.text and w.text.__text == 'Clear list' and w:IsVisible() and w ~= Vanguard_StockList.clear then w.__scripts.OnClick(w) end end");
  expect(stockWindow(addon).rows, "yes: the list is empty").toEqual([]);
  addon.slash("stock item:90011 5");
  addon.slash("stock clear");
  expect(stockWindow(addon).rows, "/vg stock clear empties the open window").toEqual([]);
  addon.eval("local b = Vanguard_StockList.done b.__scripts.OnClick(b)");
  expect(stockWindow(addon).shown, "Done closes it").toBe(false);
});
it("keep stocked: an item's name arriving repaints the open window on the next frame", () => {
  const addon = loggedIn(STOCK_WINDOW_ENV);
  addon.eval("VanguardCharDB.stockList = { [90012] = 5 } ns.GetModule('Errands').StockWindow.Open()");
  addon.eval("local get = C_Item.GetItemInfo C_Item.GetItemInfo = function(id) if id == 90012 then return 'TEST-ONLY Water' end return get(id) end");
  addon.fire("GET_ITEM_INFO_RECEIVED", 90012);
  addon.update(0);
  expect(stockWindow(addon).rows[0][0]).toBe("TEST-ONLY Water");
  addon.eval("Vanguard_StockList:Hide()");
  addon.fire("GET_ITEM_INFO_RECEIVED", 90012);
  addon.eval("C_Item.GetItemIconByID = nil ns.GetModule('Errands').StockWindow.Open()");
  expect(stockWindow(addon).rows[0][3], "a client without the icon call: no icon").toBe(false);
});
it("keep stocked: the list is this character's own, never the shared profile's", () => {
  const hunter = loggedIn(STOCK_ENV);
  hunter.slash("stock item:90014 400");
  expect(hunter.eval("return { VanguardCharDB.stockList[90014], VanguardDB.profiles.Default.Errands.stockList == nil }"), "kept in this character's file; the profile (and its export) has no list").toEqual([400, true]);
  const alt = loggedIn(STOCK_ENV + "__goods[4] = { id = 90014, price = 100, stack = 200, left = -1, max = 200 }", { savedVariables: "VanguardDB.profiles = { Default = { Errands = {} } } VanguardCharDB = { profile = 'Default' }" });
  alt.fire("MERCHANT_SHOW");
  expect(alt.eval("return __buys"), "another character on the same profile buys nothing").toEqual({});
});
it("keep stocked: a list saved in the profile moves to the first character who logs in, and leaves the profile", () => {
  const first = loggedIn(STOCK_ENV + "__have = {}", WANT_5);
  expect(first.eval("return { VanguardCharDB.stockList[90011], VanguardDB.profiles.Default.Errands.stockList == nil }"), "this character has it now; the profile doesn't").toEqual([5, true]);
  first.fire("MERCHANT_SHOW");
  expect(first.eval("return __buys"), "and it buys from it").toEqual([[90011, 5]]);
  const own = loggedIn(STOCK_ENV, { savedVariables: "VanguardDB.profiles = { Default = { Errands = { stockList = { [90011] = 5 } } } } VanguardCharDB = { profile = 'Default', stockList = { [90012] = 3 } }" });
  expect(own.eval("return { VanguardCharDB.stockList[90011] or false, VanguardCharDB.stockList[90012], VanguardDB.profiles.Default.Errands.stockList == nil }"), "a character with its own list keeps it; the profile's goes").toEqual([false, 3, true]);
});
it("keep stocked: an item sold in stacks (ammo) is bought in whole stacks", () => {
  const addon = loggedIn(STOCK_ENV + "__goods[4] = { id = 90014, price = 100, stack = 200, left = -1, max = 200 }", { savedVariables: "VanguardDB.profiles = { Default = { Errands = { stockList = { [90014] = 450 } } } }" });
  addon.fire("MERCHANT_SHOW");
  expect(addon.eval("return __buys"), "450 wanted: two full stacks and the last 50 rounded up to a whole stack of 200").toEqual([[90014, 200], [90014, 200], [90014, 200]]);
  expect(chatHas(addon, /Bought 600 × item 90014 for 3s 0c\./), "and it says what it really bought").toBe(true);
});
it("keep stocked: a rounded-up purchase never passes the game's limit for one purchase", () => {
  const addon = loggedIn(STOCK_ENV + "__goods[4] = { id = 90015, price = 60, stack = 6, left = -1, max = 20 }", { savedVariables: "VanguardDB.profiles = { Default = { Errands = { stockList = { [90015] = 19 } } } }" });
  addon.fire("MERCHANT_SHOW");
  expect(addon.eval("return __buys"), "19 wanted in sixes, 20 at most a time: 18, then the last stack").toEqual([[90015, 18], [90015, 6]]);
});
// TEST-ONLY stock list wanting item 90011 (5 of it).
const WANT_5 = { savedVariables: "VanguardDB.profiles = { Default = { Errands = { stockList = { [90011] = 5 } } } }" };
// Stock environment with item 90011 sold for 20 marks of honor: the copper price reads 0 (the table says it has an extended cost).
const MARKS_ENV = STOCK_ENV + "__have = {} __goods[1].price = 0 __goods[1].ext = true C_MerchantFrame.GetItemInfo = function(i) local g = __goods[i] return { price = g.price, stackCount = g.stack, numAvailable = g.left, hasExtendedCost = g.ext == true } end ";
it("keep stocked never buys an item that costs honor, badges or other items as if it were free", () => {
  const marks = loggedIn(MARKS_ENV, WANT_5);
  marks.fire("MERCHANT_SHOW");
  expect(marks.eval("return __buys"), "the table says it has an extended cost").toEqual({});
  const costInfo = loggedIn(MARKS_ENV + "__goods[1].price = 5 __goods[1].ext = nil GetMerchantItemCostInfo = function(i) return 1 end", WANT_5);
  costInfo.fire("MERCHANT_SHOW");
  expect(costInfo.eval("return __buys"), "the cost call says so").toEqual({});
  const old = loggedIn(MARKS_ENV + "C_MerchantFrame = nil GetMerchantItemInfo = function(i) return 'x', '', 0, 1, -1 end", WANT_5);
  old.fire("MERCHANT_SHOW");
  expect(old.eval("return __buys"), "a copper price of 0 buys nothing").toEqual({});
  const gold = loggedIn(MARKS_ENV + "__goods[1].price = 5 __goods[1].ext = nil", WANT_5);
  gold.fire("MERCHANT_SHOW");
  expect(gold.eval("return __buys"), "the same item for gold is bought").toEqual([[90011, 5]]);
});
it("keep stocked skips an item the client says cannot be bought (a red row), on the table and the old call", () => {
  const GOLD = MARKS_ENV + "__goods[1].price = 5 __goods[1].ext = nil ";
  const table = loggedIn(GOLD + "C_MerchantFrame.GetItemInfo = function(i) local g = __goods[i] return { price = g.price, stackCount = g.stack, numAvailable = g.left, isPurchasable = false } end", WANT_5);
  table.fire("MERCHANT_SHOW");
  expect(table.eval("return __buys"), "isPurchasable false: nothing bought").toEqual({});
  const old = loggedIn(GOLD + "C_MerchantFrame = nil GetMerchantItemInfo = function(i) local g = __goods[i] return 'x', '', g.price, g.stack, g.left, false end", WANT_5);
  old.fire("MERCHANT_SHOW");
  expect(old.eval("return __buys"), "the old call's sixth value false: nothing bought").toEqual({});
  const secret = loggedIn(GOLD + "C_MerchantFrame.GetItemInfo = function(i) local g = __goods[i] return { price = g.price, stackCount = g.stack, numAvailable = g.left, isPurchasable = __wfgWorld.secret(false) } end", WANT_5);
  secret.fire("MERCHANT_SHOW");
  expect(secret.eval("return __buys"), "a secret answer is not read: bought as before").toEqual([[90011, 5]]);
});
it("keep stocked notes only what arrived: a purchase that fails ends the run and is not reported as bought", () => {
  const none = loggedIn(STOCK_ENV + "__have = {} BuyMerchantItem = function(i, n) __buys[#__buys + 1] = { __goods[i].id, n } end", WANT_5);
  none.fire("MERCHANT_SHOW");
  expect(none.eval("return __buys"), "one try, then it stops").toEqual([[90011, 5]]);
  expect([chatHas(none, /Bought /), chatHas(none, /Stopped buying TEST-ONLY Bread: the last purchase did not arrive in full/)], "nothing reported bought; says why it stopped").toEqual([false, true]);
  const part = loggedIn(STOCK_ENV + "__have = {} __goods[1].max = 4 BuyMerchantItem = function(i, n) __buys[#__buys + 1] = { __goods[i].id, n } __have[90011] = 2 end", WANT_5);
  part.fire("MERCHANT_SHOW");
  expect([part.eval("return #__buys"), chatHas(part, /Bought 2 × TEST-ONLY Bread for 0s 10c\./), chatHas(part, /Stopped buying/)], "half arrived: that half is reported, the run ends").toEqual([1, true, true]);
});
it("keep stocked waits for each purchase to arrive before the next, and trusts a client that cannot count items", () => {
  const wait = loggedIn(STOCK_ENV + "__have = {} __goods[1].max = 2 __later = {} C_Timer = { After = function(s, fn) if s == 0.2 then __later[#__later + 1] = fn end end }", WANT_5);
  wait.fire("MERCHANT_SHOW");
  expect(wait.eval("return #__buys"), "one chunk, then the wait").toBe(1);
  wait.eval("__later[1]()");
  wait.eval("__later[2]()");
  wait.eval("__later[3]()");
  expect([wait.eval("return #__buys"), chatHas(wait, /Bought 5 × TEST-ONLY Bread for 0s 25c\./)], "each next chunk after the last arrived (2, 2, 1)").toEqual([3, true]);
  const blind = loggedIn(STOCK_ENV + "__have = {} C_Item.GetItemCount = nil BuyMerchantItem = function(i, n) __buys[#__buys + 1] = { __goods[i].id, n } end", WANT_5);
  blind.fire("MERCHANT_SHOW");
  expect([blind.eval("return #__buys"), chatHas(blind, /Bought 5 × TEST-ONLY Bread for 0s 25c\./)], "no item count: the purchase is taken as made").toEqual([1, true]);
});
// TEST-ONLY slow server: a buy of item 90011 (100 wanted, 20 a click) reaches the bags `latency` seconds after it is sent, or never (nil); real timers.
const slowShop = (latency) => loggedIn("__realAfter = C_Timer.After\n" + STOCK_ENV + `
  C_Timer = { After = __realAfter }
  __goods = { { id = 90011, price = 5, stack = 1, left = -1, max = 20 } }
  __have = {}
  BuyMerchantItem = function(i, n)
    local g = __goods[i]
    __buys[#__buys + 1] = { g.id, n }
    if ${latency} ~= nil then C_Timer.After(${latency}, function() __have[g.id] = (__have[g.id] or 0) + n end) end
  end`, { savedVariables: "VanguardDB.profiles = { Default = { Errands = { stockList = { [90011] = 100 } } } }" });
it("keep stocked keeps waiting for a slow server: no second buy before the first arrives, and the whole list in the end", () => {
  const slow = slowShop(1.0);
  slow.fire("MERCHANT_SHOW");
  slow.advance(0.8);
  expect(slow.eval("return #__buys"), "the first buy has not arrived: nothing more is bought").toBe(1);
  slow.advance(20);
  expect(slow.eval("return { #__buys, __have[90011] }"), "five buys of 20, each after the last arrived").toEqual([5, 100]);
  expect([chatHas(slow, /Bought 100 × TEST-ONLY Bread/), chatHas(slow, /Stopped buying/)], "reported in full, no false stop").toEqual([true, false]);
});
it("keep stocked gives up on a purchase that never arrives, after about three seconds", () => {
  const never = slowShop("nil");
  never.fire("MERCHANT_SHOW");
  never.advance(2);
  expect(chatHas(never, /Stopped buying/), "still waiting at 2 s").toBe(false);
  never.advance(2);
  expect([never.eval("return #__buys"), chatHas(never, /Stopped buying TEST-ONLY Bread: the last purchase did not arrive in full/)], "one buy, then it says why it stopped").toEqual([1, true]);
});
it("keep stocked: closing the merchant ends the run, and the next merchant's item at that place is not bought", () => {
  const swap = loggedIn(STOCK_ENV + "__have = {} __goods[1].max = 2 __later = {} C_Timer = { After = function(s, fn) if s == 0.2 then __later[#__later + 1] = fn end end }", WANT_5);
  swap.fire("MERCHANT_SHOW");
  swap.fire("MERCHANT_CLOSED");
  expect(chatHas(swap, /Bought 2 × TEST-ONLY Bread for 0s 10c\./) && !chatHas(swap, /Stopped buying/), "the run ends and says what arrived").toBe(true);
  swap.eval("__goods = { { id = 77777, price = 50000, stack = 1, left = -1, max = 20 } }");
  swap.fire("MERCHANT_SHOW");
  swap.eval("for _, f in ipairs(__later) do f() end");
  expect([swap.eval("return #__buys"), swap.eval("return ns.GetModule('Errands').stocking")], "the old run's timer buys nothing at the new merchant").toEqual([1, null]);
  const moved = loggedIn(STOCK_ENV + "__have = {} __goods[1].max = 2 __later = {} C_Timer = { After = function(s, fn) if s == 0.2 then __later[#__later + 1] = fn end end }", WANT_5);
  moved.fire("MERCHANT_SHOW");
  moved.eval("__goods[1] = { id = 77777, price = 50000, stack = 1, left = -1, max = 20 }");
  moved.eval("__later[1]()");
  expect(moved.eval("return #__buys"), "the merchant has something else at the order's place: no buy").toBe(1);
});
// TEST-ONLY group: you lead a party; every raid tool call is recorded.
const TOOLS_GROUP_ENV = `
  __leader, __assist, __inGroup, __inRaid, __calls = true, false, true, false, {}
  local function log(text) __calls[#__calls + 1] = text end
  IsInGroup = function() return __inGroup end
  IsInRaid = function() return __inRaid end
  UnitIsGroupLeader = function() return __leader end
  UnitIsGroupAssistant = function() return __assist end
  IsEveryoneAssistant = function() return false end
  C_PartyInfo = { DoReadyCheck = function() log("ready") end, DoCountdown = function(n) log("pull " .. n) end, ConvertToRaid = function() log("raid") end }
  InitiateRolePoll = function() log("roles") end
  SetRaidTarget = function(unit, i) log("mark " .. unit .. " " .. i) end
  function __tool(i, button) local b = Vanguard_RaidTools.list[i] b.__scripts.OnClick(b, button or "LeftButton") end
`;
it("raid tools: calls, target icons and world markers for the leader and assistants", () => {
  const addon = loggedIn(UNITS_ENV + TOOLS_GROUP_ENV);
  // Whether the bar shows, and whether its Raid button does.
  const state = () => addon.eval("local a = Vanguard_RaidTools.actions return { Vanguard_RaidTools:IsShown(), a.ConvertToRaid:IsShown() }");
  expect(state(), "a party's leader sees the bar, with Raid").toEqual([true, true]);
  addon.eval("__tool(3) __tool(4)");
  expect(addon.eval("return __calls"), "roles, convert (Ready and Pull are macros, never a C_PartyInfo call from the addon)").toEqual(["roles", "raid"]);
  expect(addon.eval(`local out = {}
    for i = 1, 4 do
      local b = Vanguard_RaidTools.list[i]
      out[i] = { b:GetAttribute("type") or false, b:GetAttribute("macrotext") or false, b:GetAttribute("macrotext2") or false, b:GetAttribute("useOnKeyDown") or false, b.__scripts.OnClick ~= nil }
    end
    return out`), "Ready and Pull are secure macro buttons (left: /readycheck, /countdown 10; right on Pull: /countdown 0) with no click handler; Roles and Raid stay plain").toEqual([
    ["macro", "/readycheck", false, false, false], ["macro", "/countdown 10", "/countdown 0", false, false], [false, false, false, false, true], [false, false, false, false, true]]);
  expect(addon.eval(`local out = {}
    for i = 5, 13 do
      local b = Vanguard_RaidTools.list[i]
      out[#out + 1] = { b:GetAttribute("type"), b:GetAttribute("marker") or false, b:GetAttribute("action"), b:GetAttribute("useOnKeyDown"), b.__scripts.OnClick ~= nil }
    end
    return out`), "the raid target icons are the game's secure raidtarget buttons (set icon 1 to 8; the ninth clears) acting on the release, with no click handler: SetRaidTarget is never the addon's call").toEqual([
    ...[1, 2, 3, 4, 5, 6, 7, 8].map((i) => ["raidtarget", i, "set", false, false]), ["raidtarget", false, "clear", false, false]]);
  expect(addon.eval("return #__calls"), "no raid target call came from addon code").toBe(2);
  expect(addon.eval(`local m, c = Vanguard_RaidTools.list[14], Vanguard_RaidTools.list[22]
    return { m:GetAttribute("type"), m:GetAttribute("marker"), m:GetAttribute("action1"), m:GetAttribute("action2"), c:GetAttribute("action") }`), "world markers are the game's secure marker buttons").toEqual(["worldmarker", 1, "toggle", "clear", "clear"]);
  expect(addon.eval("return { Vanguard_RaidTools.list[14]:GetAttribute('useOnKeyDown'), Vanguard_RaidTools.list[22]:GetAttribute('useOnKeyDown') }"), "the marker buttons act on the release they listen for, even with key-down casting on").toEqual([false, false]);
  addon.eval("__inRaid, __leader, __assist = true, false, true");
  addon.fire("GROUP_ROSTER_UPDATE");
  expect(state(), "a raid assistant sees it too, without Raid").toEqual([true, false]);
  addon.eval("__assist = false");
  setCombat(addon, true);
  addon.fire("PARTY_LEADER_CHANGED");
  expect(state()[0], "in combat it waits").toBe(true);
  setCombat(addon, false);
  expect(state()[0], "then hides for a plain raid member").toBe(false);
  const bare = loggedIn(UNITS_ENV + TOOLS_GROUP_ENV + "C_PartyInfo = { DoReadyCheck = C_PartyInfo.DoReadyCheck } InitiateRolePoll = nil");
  expect(bare.eval("local out = {} for k in pairs(Vanguard_RaidTools.actions) do out[#out + 1] = k end return out"), "only the calls this client has").toEqual(["DoReadyCheck"]);
  const solo = loggedIn(UNITS_ENV + TOOLS_GROUP_ENV + "__inGroup = false");
  expect(solo.eval("return Vanguard_RaidTools:IsShown()"), "hidden out of a group").toBe(false);
});
it("H47-7-3: every raid tools button says what a click does, and the two clear buttons differ", () => {
  const addon = loggedIn(UNITS_ENV + TOOLS_GROUP_ENV);
  // The tooltip text shown over bar button i, and whether the button owns the tooltip.
  const tip = (i) => addon.eval(`local b = Vanguard_RaidTools.list[${i}] b.__scripts.OnEnter(b) local t = { GameTooltip.__lines[1].text, GameTooltip:GetOwner() == b } b.__scripts.OnLeave(b) return t`);
  expect(tip(1)[0], "Ready").toBe("Start a ready check");
  expect(tip(2)[0], "Pull says what the right click does").toBe("Start the pull timer. Right-click: cancel it");
  expect(tip(4)[0]).toBe("Convert the party to a raid");
  expect(tip(5)[0]).toBe("Mark your target");
  expect(tip(13)[0], "the first X clears your target's mark").toBe("Clear your target's mark");
  expect(tip(14)[0]).toBe("Place or remove this world marker. Right-click: clear it");
  expect(tip(22), "the second X clears every world marker, and the tip belongs to the button").toEqual(["Clear every world marker", true]);
  expect(addon.eval("__tool(3) return GameTooltip:IsShown()"), "the Roles tip hides on leave").toBe(false);
  expect(addon.eval("local b = Vanguard_RaidTools.list[3] b.__scripts.OnEnter(b) return GameTooltip.__lines[1].text")).toBe("Start a role check");
});
it("raid tools: in a raid the bar is sized by the three buttons showing, not the hidden Raid label (deDE 'Schlachtzug')", () => {
  const addon = loggedIn(UNITS_ENV + TOOLS_GROUP_ENV);
  addon.eval("Vanguard_RaidTools.actions.ConvertToRaid.text:SetText('Schlachtzug')");
  addon.fire("PLAYER_ENTERING_WORLD");
  // The bar's width, its drawn width, the Ready button's width and where the Roles button ends from the bar's left.
  const bar = () => addon.eval("local b = Vanguard_RaidTools return { b:GetWidth(), b:GetRight() - b:GetLeft(), b.actions.DoReadyCheck:GetWidth(), b.actions.InitiateRolePoll:GetRight() - b:GetLeft() }");
  const party = bar();
  expect(party[0], "in a party the long Raid label widens the buttons and the bar").toBeGreaterThan(addon.eval("return ns.GetModule('RaidTools').ROW_W"));
  addon.eval("__inRaid, __leader, __assist = true, false, true");
  addon.fire("GROUP_ROSTER_UPDATE");
  const raid = bar();
  expect(raid[0], "in a raid the bar is back at its icon rows' width").toBe(addon.eval("return ns.GetModule('RaidTools').ROW_W"));
  expect(raid[2], "and the three buttons are narrower than with Raid").toBeLessThan(party[2]);
  addon.eval("__inRaid, __leader, __assist = false, true, false");
  addon.fire("GROUP_ROSTER_UPDATE");
  expect(bar(), "back in a party it widens again").toEqual(party);
});

it("raid tools: the text row and the icon rows start and end on the same two lines, in a party and in a raid", () => {
  const addon = loggedIn(UNITS_ENV + TOOLS_GROUP_ENV);
  // The first text button's left and the last's right from the icon rows', and the bar's right from the last icon's.
  const edges = () => addon.eval(`local b, shown = Vanguard_RaidTools, {}
    for _, a in ipairs(b.list) do if a.place.row == 1 and a:IsShown() then shown[#shown + 1] = a end end
    return { shown[1]:GetLeft() - b.icons[1]:GetLeft(), shown[#shown]:GetRight() - b.icons[9]:GetRight(), b:GetRight() - b.icons[9]:GetRight() }`);
  const pad = addon.eval("return ns.GetModule('RaidTools').PAD");
  expect(edges(), "a party: four text buttons").toEqual([0, 0, pad]);
  addon.eval("__inRaid, __leader, __assist = true, false, true");
  addon.fire("GROUP_ROSTER_UPDATE");
  expect(edges(), "a raid: three").toEqual([0, 0, pad]);
});

it("raid frames: groups as rows, and the main tank's shield", () => {
  const rows = loggedIn(UNITS_ENV + RAID_ENV, { savedVariables: "VanguardDB.profiles = { Default = { RaidFrames = { layout = 'rows' } } }" });
  expect(rows.eval(`local h = Vanguard_Raid return { h:GetAttribute("point"), h:GetAttribute("columnAnchorPoint"), h:GetAttribute("xOffset"), h:GetAttribute("yOffset"), Vanguard_RaidHolder:GetWidth(), Vanguard_RaidHolder:GetHeight() }`), "each group a row of five, groups stacked up; the holder is one row").toEqual(["LEFT", "BOTTOM", 4, 0, 516, 48]);
  const addon = loggedIn(UNITS_ENV + RAID_ENV + 'GetPartyAssignment = function(kind, unit) return (unit == "raid1" and kind == "MAINTANK") or (unit == "raid2" and kind == "MAINASSIST") end');
  addon.eval('__spawn(1, "raid1") __spawn(2, "raid2") __spawn(3, "raid3")');
  // Whether tile i's role mark shows, and its color.
  const tint = (i) => addon.eval(`local b = Vanguard_RaidUnitButton${i} return { b.role:IsShown(), b.role.__vertexColor }`);
  expect(raidButton(addon, 1).role === addon.eval("return ns.Theme.Icon('RoleTank')") && isTok(addon, tint(1)[1], "accent"), "the main tank's shield in the accent").toBe(true);
  expect(raidButton(addon, 2).role === addon.eval("return ns.Theme.Icon('RoleTank')") && isTok(addon, tint(2)[1], "text2"), "the main assist's in text2").toBe(true);
  expect(tint(3)[0], "no assignment, no role: no mark").toBe(false);
  addon.eval('GetPartyAssignment = function(kind, unit) return unit == "raid1" end');
  addon.eval("Vanguard_RaidUnitButton1:SetAttribute('unit', 'raid1')");
  expect(isTok(addon, tint(1)[1], "accent"), "H28-1-1: main tank and main assist at once: the main tank's accent, every time").toBe(true);
});
// TEST-ONLY merchant: repairs for 50s; bag 0 holds a gray item, a gray with no value, and a white.
const MERCHANT_ENV = `
  C_MerchantFrame = nil
  __repairs, __used = {}, {}
  CanMerchantRepair = function() return __canRepair end
  __canRepair, __cost, __gold = true, 5000, 10000
  GetRepairAllCost = function() return __cost, true end
  GetMoney = function() return __gold end
  RepairAllItems = function(guild) __repairs[#__repairs + 1] = guild end
  __bag = { { quality = 0 }, { quality = 0, hasNoValue = true }, { quality = 1 }, { quality = { __secret = true } } }
  __sticky = 1
  C_Container = { GetContainerNumSlots = function(bag) return bag == 0 and 4 or 0 end,
    GetContainerItemInfo = function(bag, slot) return __bag[slot] end,
    UseContainerItem = function(bag, slot) __used[#__used + 1] = slot if __sticky > 0 then __sticky = __sticky - 1 else __bag[slot] = nil end end }
  C_Timer = { After = function(_, fn) fn() end }
  ERR_ABILITY_COOLDOWN = "TEST-ONLY not ready"
  -- The client's message names by type: 51 is a noisy one, 52 is not; past 60 the client refuses the index.
  GetGameMessageInfo = function(i) if i > 60 then error("bad index") end return ({ [51] = "ERR_ABILITY_COOLDOWN", [52] = "ERR_OUT_OF_RANGE" })[i] or "ERR_OTHER" end
  -- The game's own error line: its handler asks ShouldDisplayMessageType, which reads the game's blacklist
  -- (type 99 on it; SetMessageTypeEnabled adds to it), shows the message under its type as the line's ID,
  -- and plays the type's sound.
  UIErrorsFrame = CreateFrame("Frame", "UIErrorsFrame", UIParent) UIErrorsFrame:RegisterEvent("UI_ERROR_MESSAGE")
  __blacklist = { [99] = true }
  function UIErrorsFrame:SetMessageTypeEnabled(messageType, enabled) __blacklist[messageType] = not enabled end
  function UIErrorsFrame:ShouldDisplayMessageType(messageType) return not __blacklist[messageType] end
  __askGame = UIErrorsFrame.ShouldDisplayMessageType
  function UIErrorsFrame:AddMessage(text, r, g, b, a, id) self.__lines = self.__lines or {} self.__lines[#self.__lines + 1] = { text, id } end
  UIErrorsFrame:SetScript("OnEvent", function(self, event, messageType, message)
    if type(message) == "string" and self:ShouldDisplayMessageType(messageType, message) then self:AddMessage(message, 1, 0.1, 0.1, 1, messageType) __sounds = (__sounds or 0) + 1 end
  end)
`;
it("at a merchant: repair with your own gold, sell junk", () => {
  const addon = loggedIn(MERCHANT_ENV);
  addon.fire("MERCHANT_SHOW");
  expect(addon.eval("return __repairs"), "repairs with your own gold, not the guild's").toEqual([false]);
  expect(chatHas(addon, /Repaired for 50s 0c/) && chatHas(addon, /Selling 1 junk item/), "and says so").toBe(true);
  expect(addon.eval("return { __used, __bag[1] == nil }"), "the gray item is sold, tried again when the first try didn't take").toEqual([[1, 1], true]);
  addon.eval("__gold = 100 __repairs = {}");
  addon.fire("MERCHANT_SHOW");
  expect(addon.eval("return #__repairs") === 0 && chatHas(addon, /Not enough gold to repair/), "no repair you can't pay for").toBe(true);
  addon.eval("__cost = 0");
  addon.fire("MERCHANT_SHOW");
  addon.eval("__canRepair = false");
  addon.fire("MERCHANT_SHOW");
  addon.eval("C_MerchantFrame = { SellAllJunkItems = function() __all = true end, IsSellAllJunkEnabled = function() return __allOn end }");
  addon.eval("__allOn = false __used = {} __sticky = 0 __bag[1] = { quality = 0 }");
  addon.fire("MERCHANT_SHOW");
  expect(addon.eval("return { __all == true, #__used }"), "the one-step sale turned off: the item-by-item sale instead").toEqual([false, 1]);
  addon.eval("__allOn = true");
  addon.fire("MERCHANT_SHOW");
  expect(addon.eval("return __all"), "the client's own one-step sale where it has one").toBe(true);
  const off = loggedIn(MERCHANT_ENV, { savedVariables: "VanguardDB.profiles = { Default = { Merchant = { repair = false, junk = false }, Quiet = { barErrors = false } } }" });
  off.fire("MERCHANT_SHOW");
  expect(off.eval("return { #__repairs, #__used, UIErrorsFrame:IsEventRegistered('UI_ERROR_MESSAGE') }"), "each part can be turned off").toEqual([0, 0, true]);
  const bare = loggedIn("CanMerchantRepair = nil");
  bare.fire("MERCHANT_SHOW");
  expect(bare.eval("return #ns.GetModule('Quiet').NoisyTypes()"), "a client without these calls does nothing").toBe(0);
});
it("H44-22-4 a merchant opened in a fight sells no junk in one step either; out of combat it does", () => {
  const addon = loggedIn("");
  addon.world.combat(true);
  addon.fire("MERCHANT_SHOW");
  expect(addon.eval("return __wfgWorld.soldJunk == true"), "in a fight: nothing sold").toBe(false);
  addon.fire("MERCHANT_CLOSED");
  addon.world.combat(false);
  addon.fire("MERCHANT_SHOW");
  expect(addon.eval("return __wfgWorld.soldJunk == true"), "out of combat: the one-step sale").toBe(true);
});
it("selling junk leaves a gray item in an equipment set, and a locked one, alone", () => {
  const addon = loggedIn(MERCHANT_ENV);
  addon.eval(`C_EquipmentSet = { GetEquipmentSetIDs = function() return { 1 } end, GetItemIDs = function() return { [16] = 77 } end }
    __repairs, __used, __sticky = {}, {}, 0
    __bag = { { quality = 0, itemID = 77 }, { quality = 0, itemID = 78, isLocked = true }, { quality = 0, itemID = 79 } }`);
  addon.fire("MERCHANT_SHOW");
  expect(addon.eval("return __used"), "only the free gray item in slot 3 is sold").toEqual([3]);
});

it("junk selling stops when the merchant closes or a fight starts: no retry uses a bag item with no merchant open", () => {
  const addon = loggedIn(MERCHANT_ENV + "__sticky = 5 __later = {} C_Timer = { After = function(s, fn) if s == 0.3 then __later[#__later + 1] = fn end end }");
  const MC = "ns.GetModule('Merchant')";
  addon.fire("MERCHANT_SHOW");
  expect(addon.eval("return __used"), "the first pass sells at once").toEqual([1]);
  addon.fire("MERCHANT_CLOSED");
  addon.eval("local t = __later __later = {} for _, f in ipairs(t) do f() end");
  expect(addon.eval("return __used"), "the retry after the merchant closed uses nothing").toEqual([1]);
  addon.eval(`${MC}.SellJunk(3)`);
  expect(addon.eval("return __used"), "nor does a call with no merchant open").toEqual([1]);
  addon.fire("MERCHANT_SHOW");
  addon.eval("__used = {}");
  setCombat(addon, true);
  addon.eval(`${MC}.SellJunk(3)`);
  expect(addon.eval("return __used"), "nor one in combat").toEqual({});
});
it("H44-G3-4 a junk retry while the merchant shows its Buyback tab sells nothing, as the game's bag click does", () => {
  const addon = loggedIn(MERCHANT_ENV + "MerchantFrame = { selectedTab = 1, IsShown = function() return true end } __sticky = 5 __later = {} C_Timer = { After = function(s, fn) if s == 0.3 then __later[#__later + 1] = fn end end }");
  addon.fire("MERCHANT_SHOW");
  expect(addon.eval("return __used"), "the first pass sells on the merchant tab").toEqual([1]);
  addon.eval("MerchantFrame.selectedTab = 2 local t = __later __later = {} for _, f in ipairs(t) do f() end");
  expect(addon.eval("return __used"), "the retry on the Buyback tab uses nothing").toEqual([1]);
});
it("H45-10-R1 a merchant opened while the hidden window's tab still reads Buyback sells the junk", () => {
  const addon = loggedIn(MERCHANT_ENV + "MerchantFrame = { selectedTab = 2, IsShown = function() return false end }");
  addon.fire("MERCHANT_SHOW");
  expect(addon.eval("return __used[1]"), "the old tab is not showing: the gray item sells").toBe(1);
});
it("quiet the game: the error line drops what the action bar already shows, and the rest takes the game's own path", () => {
  const addon = loggedIn(MERCHANT_ENV);
  expect(addon.eval("return UIErrorsFrame:IsEventRegistered('UI_ERROR_MESSAGE')"), "the game's own handler keeps the event").toBe(true);
  addon.fire("UI_ERROR_MESSAGE", 51, "TEST-ONLY not ready");
  addon.fire("UI_ERROR_MESSAGE", 52, "TEST-ONLY Out of range");
  addon.fire("UI_ERROR_MESSAGE", 52, "TEST-ONLY Out of range");
  addon.fire("UI_ERROR_MESSAGE", 99, "TEST-ONLY Blacklisted by the game");
  addon.fire("UI_ERROR_MESSAGE", 53);
  expect(addon.eval("return UIErrorsFrame.__lines"), "noise is dropped, useful errors stay under their type as the line's ID (so repeats refresh), the game's own blacklist still applies").toEqual([["TEST-ONLY Out of range", 52], ["TEST-ONLY Out of range", 52]]);
  expect(addon.eval("return __sounds"), "and the game's handler still ran for what showed (sounds)").toBe(2);
  expect(addon.eval("return UIErrorsFrame.ShouldDisplayMessageType == __askGame"), "the game's own method is never replaced").toBe(true);
  const none = loggedIn("UIErrorsFrame = nil");
  expect(none.eval("return ns.GetModule('Quiet').settings.barErrors"), "no error line on this client: nothing to filter").toBe(true);
  const old = loggedIn(MERCHANT_ENV + "UIErrorsFrame.SetMessageTypeEnabled = nil");
  old.fire("UI_ERROR_MESSAGE", 51, "TEST-ONLY not ready");
  expect(old.eval("return UIErrorsFrame.__lines"), "an error line without the per-type switch is left alone").toEqual([["TEST-ONLY not ready", 51]]);
});
it("H46-30-52 the AFK screen: switched on while you are away it shows at once, and stays hidden when you are not", () => {
  const addon = loggedIn(UNITS_ENV + AFK_ENV);
  addon.eval('ns.SetModuleEnabled("AfkScreen", false)');
  addon.eval("__afk = true");
  addon.eval('ns.SetModuleEnabled("AfkScreen", true)');
  expect(addon.eval("return Vanguard_AfkScreen:IsShown()"), "away: the screen is up").toBe(true);
  addon.eval('ns.SetModuleEnabled("AfkScreen", false)');
  addon.eval("__afk = false");
  addon.eval('ns.SetModuleEnabled("AfkScreen", true)');
  expect(addon.eval("return Vanguard_AfkScreen:IsShown()"), "here: it stays hidden").toBe(false);
});
it("the AFK screen: a dimmed screen and a card while you're away", () => {
  const addon = loggedIn(UNITS_ENV + AFK_ENV);
  // The AFK screen and its card's texts.
  const afk = () => addon.eval(`local f = Vanguard_AfkScreen
    return { shown = f:IsShown(), name = f.name:GetText(), who = f.who:GetText(), where = f.where:GetText(), away = f.away:GetText(), clock = f.clock:GetText(), xp = f.xp:IsShown() and f.xp.__value, color = f.name.__textColor }`);
  expect(afk().shown, "hidden while you're here").toBe(false);
  addon.eval("__afk = true");
  addon.fire("PLAYER_FLAGS_CHANGED", "player");
  const card = afk();
  expect(card, "your name, level and class, where you are, the time away and the clock, your XP").toMatchObject({ shown: true, name: "<name>", who: "Level 42 Class", where: "TEST-ONLY Vale  ·  TEST-ONLY Hamlet", away: "Away 0:00", clock: "21:04", xp: 300 });
  expect(card.color.slice(0, 3), "the name in your class color").toEqual([0.25, 0.78, 0.92]);
  expect(addon.eval("return { Vanguard_AfkScreen.__strata, Vanguard_AfkScreen.dim.__vertexColor[4] }"), "over the whole UI, dimmed lightly over the scene").toEqual(["FULLSCREEN_DIALOG", 0.45]);
  addon.eval("__wfgStub.advance(65, 1)");
  expect(afk().away, "the time away ticks").toBe("Away 1:05");
  expect(addon.eval("return ns.GetModule('AfkScreen').AwayText(3725)"), "past an hour").toBe("Away 1:02:05");
  addon.fire("PLAYER_FLAGS_CHANGED", "party1");
  addon.eval("__afk = false");
  addon.fire("PLAYER_FLAGS_CHANGED", "player");
  expect(afk().shown, "back: it goes").toBe(false);
});
it("the AFK screen's passage follows a Text size change like every other title (H45-4-R1)", () => {
  const addon = loggedIn(UNITS_ENV + AFK_ENV);
  const out = addon.eval(`local AFK = ns.GetModule("AfkScreen") local T = ns.Theme
    T.Settings().textScale = 1.3 T.Refresh()
    local _, size = AFK.frame.passage:GetFont()
    return { size, T.RoleSize("title") + AFK.PASSAGE_UP }`);
  expect(out[0], "title size plus the passage's step up, at the new Text size").toBe(out[1]);
});
it("the AFK screen fades in over 0.4 s and, when a fight starts, out in 0.15 s", () => {
  const addon = loggedIn(UNITS_ENV + AFK_ENV + FAKE_FADES);
  addon.eval("__fakeFader(Vanguard_AfkScreen) __afk = true");
  addon.fire("PLAYER_FLAGS_CHANGED", "player");
  expect(addon.eval("local d = __fades[1].duration __finishFades() return d"), "away: the screen fades in slowly").toBe(0.4);
  addon.fire("PLAYER_REGEN_DISABLED");
  expect(addon.eval("return __fades[1].duration"), "a fight puts it away quickly (0.2 s outside one)").toBe(0.15);
});
it("the AFK screen: clicks, keys and fights put it away; what the client can't say is left out", () => {
  const addon = loggedIn(UNITS_ENV + AFK_ENV);
  // Marks you away (or back) and says so.
  const away = (on) => { addon.eval(`__afk = ${on}`); addon.fire("PLAYER_FLAGS_CHANGED", "player"); return addon.eval("return Vanguard_AfkScreen:IsShown()"); };
  expect(away(true), "away").toBe(true);
  addon.eval("Vanguard_AfkScreen.__scripts.OnMouseDown(Vanguard_AfkScreen)");
  expect([addon.eval("return Vanguard_AfkScreen:IsShown()"), away(true)], "a click puts it away, and it stays away while you are").toEqual([false, false]);
  away(false);
  expect(away(true), "next time you're away it's back").toBe(true);
  addon.eval("Vanguard_AfkScreen.__scripts.OnKeyDown(Vanguard_AfkScreen, 'ENTER')");
  expect(addon.eval("return Vanguard_AfkScreen:IsShown()"), "a key puts it away too").toBe(false);
  away(false);
  away(true);
  setCombat(addon, true);
  addon.fire("PLAYER_REGEN_DISABLED");
  expect([addon.eval("return Vanguard_AfkScreen:IsShown()"), away(true)], "a fight puts it away; it doesn't open in one").toEqual([false, false]);
  setCombat(addon, false);
  expect(addon.eval("return Vanguard_AfkScreen:IsShown()"), "after the fight, still away: it's back").toBe(true);
  addon.eval("__level = 60 UnitClass = function() return { __secret = true }, { __secret = true } end GetSubZoneText = function() return 'TEST-ONLY Vale' end ns.GetModule('AfkScreen').Paint()");
  const capped = addon.eval("local f = Vanguard_AfkScreen return { f.xp:IsShown(), f.who:GetText(), f.where:GetText(), f.name.__textColor }");
  expect(capped.slice(0, 3), "at the cap no XP bar; a hidden class is left out; no spot within the zone").toEqual([false, "Level 60", "TEST-ONLY Vale"]);
  expect(isTok(addon, capped[3], "accent"), "the name in the accent when the class is hidden").toBe(true);
  addon.eval("UnitIsAFK = function() return { __secret = true } end");
  addon.fire("PLAYER_FLAGS_CHANGED", "player");
  expect(addon.eval("return Vanguard_AfkScreen:IsShown()"), "a hidden away flag counts as here").toBe(false);
  // The modules that read the unit calls this client lacks are off: a client without UnitClass breaks them, and the card is the point here.
  const needUnits = ["UnitFrames", "ComboPoints", "ClassBars", "SwingTimer", "InfoStrip", "Inventory"].map((name) => name + " = false").join(", ");
  const bare = loggedIn("UnitName = nil UnitLevel = nil UnitClass = nil UnitXP = nil", { savedVariables: `VanguardDB.profiles = { Default = { modules = { ${needUnits} } } }` });
  bare.eval("ns.GetModule('AfkScreen').Paint()");
  expect(bare.eval("local f = Vanguard_AfkScreen return { f.name:GetText(), f.who:GetText(), f.xp:IsShown() }"), "a client that can't say much gets a blank card, no errors").toEqual(["", "", false]);
});
it("the AFK screen: a ready check or popup while you're at the keyboard doesn't keep it away next time", () => {
  const addon = loggedIn(UNITS_ENV + AFK_ENV);
  addon.fire("READY_CHECK", "TEST-ONLY Leader", 30);
  addon.eval("StaticPopup_Show('TEST-ONLY')");
  addon.eval("__afk = true");
  addon.fire("PLAYER_FLAGS_CHANGED", "player");
  expect(addon.eval("return Vanguard_AfkScreen:IsShown()"), "marked away after both: the screen shows").toBe(true);
  addon.fire("READY_CHECK", "TEST-ONLY Leader", 30);
  expect(addon.eval("return { Vanguard_AfkScreen:IsShown(), Vanguard_AfkScreen:GetAlpha() }"), "a ready check while away still puts it away at once").toEqual([false, 1]);
  addon.eval("__afk = false");
  addon.fire("PLAYER_FLAGS_CHANGED", "player");
  addon.eval("__afk = true");
  addon.fire("PLAYER_FLAGS_CHANGED", "player");
  addon.eval("__afk = false Vanguard_AfkScreen:Show()");
  addon.fire("READY_CHECK", "TEST-ONLY Leader", 30);
  expect(addon.eval("return Vanguard_AfkScreen:IsShown()"), "back but the screen still up (fading out): a ready check hides it at once").toBe(false);
  addon.eval("__afk = true");
  addon.fire("PLAYER_FLAGS_CHANGED", "player");
  expect(addon.eval("return Vanguard_AfkScreen:IsShown()"), "and the next time you're away it shows").toBe(true);
});
it("the AFK screen's backdrop: your faction's passage under the card, in its heading font and crest color", () => {
  const addon = loggedIn(UNITS_ENV + AFK_ENV + CLICK_LUA + '__faction = "Alliance" UnitFactionGroup = function() return __faction end');
  addon.eval('ns.Theme.Settings().faction = "auto" ns.Theme.Refresh()');
  // The passage's shown state, font file, opening words, attribution, color and wrap width.
  const passage = () => addon.eval(`local f = Vanguard_AfkScreen
    return { f.passage:IsShown(), f.passage.__font[1]:match("[^\\\\]+$"), f.passage:GetText():sub(1, 14), f.by:GetText(), f.passage.__textColor, f.passage:GetWidth() }`);
  addon.eval("__afk = true");
  addon.fire("PLAYER_FLAGS_CHANGED", "player");
  const ally = passage();
  expect(ally.slice(0, 4), "Alliance: Varian's letter, in Cinzel").toEqual([true, "Cinzel-SemiBold.ttf", "My son, a terr", "Varian Wrynn, to his son Anduin"]);
  expect([isTok(addon, ally[4], "allianceCrest"), ally[5]], "in Alliance gold, wrapped under the card").toEqual([true, 640]);
  expect(addon.eval("return Vanguard_AfkScreen.passage.__font[2] > ns.Theme.RoleSize('title')"), "a size over the title's").toBe(true);
  // The dark band behind the passage: shown, its alpha, and whether it reaches 24 past the passage's sides and 12 past its attribution.
  const band = () => addon.eval(`local f = Vanguard_AfkScreen local s = f.passageShade
    return { s:IsShown(), s.__vertexColor[4], s:GetLeft() <= f.passage:GetLeft() - 24, s:GetRight() >= f.passage:GetRight() + 24, s:GetBottom() <= f.by:GetBottom() - 12 }`);
  expect(band(), "Alliance: a band behind the passage, at the module's shade").toEqual([true, 0.7, true, true, true]);
  expect(addon.eval("return ns.GetModule('AfkScreen').PASSAGE_SHADE"), "its alpha is the module's constant").toBe(0.7);
  addon.eval('__faction = "Horde"');
  addon.fire("NEUTRAL_FACTION_SELECT_RESULT");
  expect(band().slice(0, 2), "Horde: the band too, where the red meets the canyon sand").toEqual([true, 0.7]);
  const horde = passage();
  expect([horde[0], horde[1], horde[2], horde[3], isTok(addon, horde[4], "hordeCrest")], "Horde: the Blood Oath, in Metamorphous and Horde red").toEqual([true, "Metamorphous-Regular.ttf", "Lok'tar ogar! ", "The Blood Oath of the Horde", true]);
  addon.slash("");
  addon.eval('__click("Faction look")');
  expect(addon.eval("local f = Vanguard_AfkScreen return { f.passage:IsShown(), f.by:IsShown(), f.passageShade:IsShown() }"), "the faction look off: no passage, no band").toEqual([false, false, false]);
  addon.eval('__click("Faction look") __click("Faction look") __faction = "Neutral" ns.Theme.Refresh()');
  expect(addon.eval("return Vanguard_AfkScreen.passage:IsShown()"), "a neutral character: none").toBe(false);
});
it("the AFK screen's scene: your faction's painting fills the screen; the switch under Look turns it off", () => {
  const addon = loggedIn(UNITS_ENV + AFK_ENV + CLICK_LUA + '__faction = "Alliance" UnitFactionGroup = function() return __faction end');
  // The scene's shown state, file name and crop, and the dim's alpha.
  const scene = () => addon.eval(`local f = Vanguard_AfkScreen
    return { f.scene:IsShown(), (f.scene:GetTexture() or ""):match("[^\\\\]+$"), f.scene.__texCoord or "whole", f.dim.__vertexColor[4] }`);
  addon.eval("UIParent:SetSize(1920, 1080) __afk = true");
  addon.fire("PLAYER_FLAGS_CHANGED", "player");
  const ally = scene();
  expect(ally.slice(0, 2), "Alliance: the keep, shown").toEqual([true, "afk-keep"]);
  expect(ally[2], "the whole picture, nothing cropped").toBe("whole");
  expect(ally[3], "under a lighter dim").toBe(0.45);
  addon.eval('Vanguard_AfkScreen:Hide() __faction = "Horde" UIParent:SetSize(2560, 960) ns.GetModule("AfkScreen").Paint()');
  const horde = scene();
  expect([horde[1], horde[2]], "Horde: the canyon, whole on a wider screen too").toEqual(["afk-canyon", "whole"]);
  addon.eval('__faction = "Neutral" ns.GetModule("AfkScreen").Paint()');
  expect(scene()[1], "anyone else: the night camp").toBe("afk-camp");
  addon.slash("");
  addon.eval('__click("AFK scene") ns.GetModule("AfkScreen").Paint()');
  expect([scene()[0], scene()[3]], "switched off under Look: no scene, the full dim").toEqual([false, 0.75]);
});
it("the AFK screen: after a fight while you're still away, the time away runs on from when you went away", () => {
  const addon = loggedIn(UNITS_ENV + AFK_ENV);
  addon.eval("__afk = true");
  addon.fire("PLAYER_FLAGS_CHANGED", "player");
  addon.eval("__wfgStub.advance(300, 1)");
  setCombat(addon, true);
  addon.fire("PLAYER_REGEN_DISABLED");
  addon.eval("__wfgStub.advance(10, 1)");
  setCombat(addon, false);
  addon.eval("__wfgStub.advance(1, 1)");
  expect(addon.eval("return { Vanguard_AfkScreen:IsShown(), Vanguard_AfkScreen.away:GetText() }"), "back on screen, still counting").toEqual([true, "Away 5:11"]);
  addon.eval("__afk = false");
  addon.fire("PLAYER_FLAGS_CHANGED", "player");
  addon.eval("__afk = true");
  addon.fire("PLAYER_FLAGS_CHANGED", "player");
  expect(addon.eval("return Vanguard_AfkScreen.away:GetText()"), "back, then away again: it starts over").toBe("Away 0:00");
});
// Marks you away and says whether the AFK screen shows.
const goAway = (addon) => {
  addon.eval("__afk = true");
  addon.fire("PLAYER_FLAGS_CHANGED", "player");
  return addon.eval("return Vanguard_AfkScreen:IsShown()");
};
it("A-13 the AFK screen stays shut in a dungeon, raid, battleground or arena, but not in the open world or a scenario", () => {
  const addon = loggedIn(UNITS_ENV + AFK_ENV + '__where = "party" IsInInstance = function() return __where ~= "none", __where end');
  expect(goAway(addon), "in a dungeon").toBe(false);
  for (const kind of ["raid", "pvp", "arena"]) {
    addon.eval(`__where = "${kind}"`);
    expect(goAway(addon), kind).toBe(false);
  }
  addon.eval('__where = "scenario"');
  expect(goAway(addon), "a scenario").toBe(true);
});
it("A-13 the AFK screen waits while you cast or channel, tries once more 30 s on, and a hidden cast counts as casting", () => {
  const addon = loggedIn(UNITS_ENV + AFK_ENV + "__cast, __channel = 'TEST-ONLY Hearthstone', nil UnitCastingInfo = function() return __cast end UnitChannelInfo = function() return __channel end");
  expect(goAway(addon), "casting: shut").toBe(false);
  addon.eval("__cast, __channel = nil, 'TEST-ONLY Drink'");
  addon.eval("__wfgStub.advance(30, 1)");
  expect(addon.eval("return Vanguard_AfkScreen:IsShown()"), "the retry: still channelling, still shut").toBe(false);
  addon.eval("__channel = nil");
  addon.eval("__wfgStub.advance(60, 1)");
  expect(addon.eval("return Vanguard_AfkScreen:IsShown()"), "only one retry each time you're away").toBe(false);
  addon.eval("__afk = false");
  addon.fire("PLAYER_FLAGS_CHANGED", "player");
  addon.eval("__cast = 'TEST-ONLY Hearthstone'");
  expect(goAway(addon), "away again while casting: shut").toBe(false);
  addon.eval("__cast = nil __wfgStub.advance(30, 1)");
  expect(addon.eval("return Vanguard_AfkScreen:IsShown()"), "the cast over by the retry: it opens").toBe(true);
  addon.eval("__afk = false");
  addon.fire("PLAYER_FLAGS_CHANGED", "player");
  addon.eval("__cast = { __secret = true }");
  expect(goAway(addon), "a hidden cast answer: shut").toBe(false);
});
it("H47-10-2 the AFK card's clock reads the game clock, as the info strip does", () => {
  const addon = loggedIn(UNITS_ENV + AFK_ENV + `GameTime_GetTime = function() return "9:04 PM" end`);
  addon.eval("__afk = true");
  addon.fire("PLAYER_FLAGS_CHANGED", "player");
  expect(addon.eval("return Vanguard_AfkScreen.clock:GetText()")).toBe("9:04 PM");
});

it("H47-10-3 with XP gain locked the AFK card shows no XP bar, as the XP data bar hides", () => {
  const addon = loggedIn(UNITS_ENV + AFK_ENV + "IsXPUserDisabled = function() return true end");
  addon.fire("DISABLE_XP_GAIN");
  addon.eval("__afk = true");
  addon.fire("PLAYER_FLAGS_CHANGED", "player");
  expect(addon.eval("return { Vanguard_AfkScreen:IsShown(), Vanguard_AfkScreen.xp:IsShown() }")).toEqual([true, false]);
});

it("A-13 a ready check or a popup puts the AFK screen away at once, so the first click lands on the prompt; it comes back next time you're away", () => {
  const addon = loggedIn(UNITS_ENV + AFK_ENV + FAKE_FADES);
  addon.eval("__fakeFader(Vanguard_AfkScreen)");
  goAway(addon);
  addon.eval("__finishFades()");
  addon.fire("READY_CHECK", "TEST-ONLY leader", 30);
  expect(addon.eval("return Vanguard_AfkScreen:IsShown()"), "a ready check: gone, no fade").toBe(false);
  addon.fire("PLAYER_REGEN_ENABLED");
  expect(addon.eval("return Vanguard_AfkScreen:IsShown()"), "and it stays away while the prompt may still be up").toBe(false);
  addon.eval("__afk = false");
  addon.fire("PLAYER_FLAGS_CHANGED", "player");
  goAway(addon);
  addon.eval("__finishFades()");
  addon.eval('StaticPopup_Show("TEST-ONLY_INVITE")');
  expect(addon.eval("return Vanguard_AfkScreen:IsShown()"), "a popup: gone").toBe(false);
  addon.eval("__afk = false");
  addon.fire("PLAYER_FLAGS_CHANGED", "player");
  goAway(addon);
  addon.eval("__finishFades() StaticPopupSpecial_Show(CreateFrame('Frame', 'TEST-ONLY_RolePoll', UIParent))");
  expect(addon.eval("return Vanguard_AfkScreen:IsShown()"), "a prompt frame of its own: gone").toBe(false);
});
it("the AFK screen: a long zone line wraps clear of the faction crest and above the away row", () => {
  const addon = loggedIn(UNITS_ENV + AFK_ENV + "__wfgStub.setScreen(1920, 1080) GetRealZoneText = function() return 'TEST-ONLY Östliche Pestländer' end GetSubZoneText = function() return 'TEST-ONLY Kapelle des Hoffnungsvollen Lichts' end");
  addon.eval("__afk = true");
  addon.fire("PLAYER_FLAGS_CHANGED", "player");
  const [where, crest, away] = ["where", "crest", "away"].map((key) => addon.frame(`Vanguard_AfkScreen.${key}`).rect);
  expect(where.left, "the zone line starts right of the crest").toBeGreaterThanOrEqual(crest.right);
  expect(where.bottom, "and its second line stays above the away row").toBeGreaterThanOrEqual(away.top);
  expect(addon.eval("return Vanguard_AfkScreen.where:GetMaxLines()"), "at most two lines").toBe(2);
});

it("H47-10-102 a long German passage at the largest Text size on a short screen raises the card until the band is on screen", () => {
  const addon = loggedIn(UNITS_ENV + AFK_ENV + '__faction = "Alliance" UnitFactionGroup = function() return __faction end ' + "__wfgStub.setScreen(1365, 560) ", { client: '__wfgStub.textMetrics = "font" __wfgWorld.locale = "deDE"' });
  addon.eval("ns.Theme.Settings().textScale = ns.Theme.TEXT_SCALE.max ns.Theme.Refresh() __afk = true");
  addon.fire("PLAYER_FLAGS_CHANGED", "player");
  // The band's bottom, the card's rise, and whether the card is under the screen's top.
  const read = () => addon.eval("local A = Vanguard_AfkScreen return { A.passageShade:GetBottom(), A.card.__points.CENTER.y, A.card:GetTop() <= A:GetTop() }");
  const [bottom, rise, cardOnScreen] = read();
  expect([bottom >= 0, rise > 60, cardOnScreen], "band on screen, card raised, card still under the top").toEqual([true, true, true]);
  addon.eval("ns.Theme.Settings().textScale = 1 ns.Theme.Refresh()");
  expect(read()[1], "back to its usual spot at a normal size").toBe(60);
});

it("H27-3-1: a main tank's target line keeps its reaction colour through a look change", () => {
  const addon = loggedIn(UNITS_ENV + GROUP_EXTRAS_ENV);
  addon.eval('__mt(1, "raid1") __wfgStub.advance(0.5)');
  addon.slash("variant classic");
  expect(isTok(addon, addon.eval("return Vanguard_MainTanksUnitButton1.target.__textColor"), "hostile"), "still the target's reaction colour").toBe(true);
});

it("H27-3-2: an offline main tank's bar goes dark, as on the unit frames and raid tiles", () => {
  const addon = loggedIn(UNITS_ENV + GROUP_EXTRAS_ENV + "UnitIsConnected = function(unit) return unit ~= 'raid1' end");
  addon.eval('__mt(1, "raid1") __wfgStub.advance(0.5)');
  expect(isTok(addon, addon.eval("return Vanguard_MainTanksUnitButton1.bar.__barColor"), "darkBar"), "the dark bar, not the class colour").toBe(true);
});

it("keep stocked: the add slot's accent edge follows the mouse: brighter on hover, darker held", () => {
  const addon = loggedIn(STOCK_WINDOW_ENV);
  addon.eval("ns.GetModule('Errands').StockWindow.Open()");
  const SLOT = "Vanguard_StockList.slot";
  // The slot's accent edge colours, as one string (the edge's textures sit on its BORDER layer).
  const edges = () => addon.eval(`local out = {} for _, w in ipairs(__wfgStub.frames) do
    if w.__parent == ${SLOT} and w.__kind == "Texture" and w.__layer == "BORDER" and w.__vertexColor then out[#out + 1] = table.concat(w.__vertexColor, ",") end end
    return table.concat(out, ";")`);
  const rest = edges();
  addon.hover(SLOT);
  const hover = edges();
  addon.hover(null);
  addon.eval(`__wfgStub.runScript(${SLOT}, 'OnMouseDown')`);
  const held = edges();
  addon.eval(`__wfgStub.runScript(${SLOT}, 'OnMouseUp')`);
  expect([hover !== rest, held !== rest, held !== hover, edges()], "hover and pressed repaint the accent edge, and leaving brings it back").toEqual([true, true, true, rest]);
});
// H45-3-R1 (own find of the wave 3 review): the party column's top (party1's name tab included) and the pets-and-targets
// column's foot, in screen units, under a HUD look with party frames `height` tall.
const columnGap = (look, height) => {
  const saved = `VanguardDB.profiles = { Default = { modules = { RaidFrames = false }, theme = { hudLook = "${look}" }, PartyExtras = { show = true }, UnitFrames = { partyHeight = ${height} } } }`;
  const addon = loggedIn("__wfgStub.setScreen(1920, 1080) " + UNITS_ENV, { savedVariables: saved });
  return addon.eval(`local p1 = Vanguard_party1 local top = p1.tab and p1.tab:IsShown() and p1.tab:GetTop() or p1:GetTop()
    return { Vanguard_PartyExtras:GetBottom() - top, select(4, ns.MoverPoint("partyextras")) }`);
};
it("H45-3-R1: under the Tabs look the party pets and targets column's default spot rises with the party column, so tall party frames never reach it", () => {
  const plain = columnGap("plain", 80);
  const tabs = columnGap("tabs", 80);
  expect(plain[0] >= 0 && tabs[0] >= 0, "the column's foot stays clear of the party column's top at Height 80, Plain and Tabs").toBe(true);
  expect(tabs[1] - plain[1], "the spot rises by the party column's rise: four tab heights and the 12 units the focus's cast bar needs").toBe(84);
});
// The column's default spot's y under each look in turn, changed live, on a profile whose modules part is `modules`,
// then whether the unit frames were built and Vanguard's party column with them.
const spotByLook = (modules, looks) => {
  const addon = loggedIn(UNITS_ENV, { savedVariables: `VanguardDB.profiles = { Default = { modules = { ${modules} }, PartyExtras = { show = true } } }` });
  const spots = looks.map((look) => addon.eval(`ns.Theme.Settings().hudLook = "${look}" ns.Theme.Refresh() return select(4, ns.MoverPoint("partyextras"))`));
  return [...spots, addon.eval("return { Vanguard_player ~= nil, Vanguard_party1 ~= nil }")];
};
it("H45-3-R1: the column's spot follows a change of HUD look at once", () => {
  const [shield, tabs, plain] = spotByLook("RaidFrames = false", ["shield", "tabs", "plain"]);
  expect([tabs - shield, plain], "Tabs lifts it by the party column's rise, 84; back to Plain it comes down again").toEqual([84, shield]);
});
it("H46-3-2: with the raid frames showing the party (no party column built), Tabs does not lift the column by the party column's rise", () => {
  const [shield, tabs, built] = spotByLook("", ["shield", "tabs"]);
  expect(built, "the unit frames are built, the party column is not").toEqual([true, false]);
  expect(tabs - shield, "no tabbed party column under it: no 84-unit rise, only half the raid grid's 12 (H46-3-1), touching neither the grid nor the raid tools at 1365 x 768").toBe(6);
});
// H46-13-2 (decide pick: the column grows up from its foot): party frames of any height leave the column's foot
// where the default height puts it, party1's top and the pets column over it rising by the growth.
// Whether two screen positions agree to a pixel's rounding at the harness scale.
const near = (a, b) => Math.abs(a - b) <= 2;
// Party4's bottom, party1's top and the pets column's bottom with party frames `height` tall (`extra` Lua runs after login).
const partyAt = (height, extra = "") => {
  const saved = `VanguardDB.profiles = { Default = { modules = { RaidFrames = false }, theme = { hudLook = "plain" }, PartyExtras = { show = true }, UnitFrames = { partyHeight = ${height} } } }`;
  const addon = loggedIn("__wfgStub.setScreen(1920, 1080) " + UNITS_ENV, { savedVariables: saved });
  if (extra) addon.eval(extra);
  return addon.eval(`return { Vanguard_party4:GetBottom(), Vanguard_party1:GetTop(), Vanguard_PartyExtras:GetBottom() }`);
};
it("H46-13-2: the party column grows up from its foot, and the pets column over it with it", () => {
  const [foot32, top32, extras32] = partyAt(32);
  const [foot80, top80, extras80] = partyAt(80);
  const [foot24] = partyAt(24);
  expect([near(foot80, foot32), near(top80 - top32, 192), near(extras80 - extras32, 192)], "foot stays (to a pixel's rounding); top and pets column rise by 4 x 48 = 192 (party1's own 48 and the three under it)").toEqual([true, true, true]);
  expect(near(foot24, foot32), "a shorter column keeps its foot too").toBe(true);
});
it("H46-13-2: the height goes through the range clamp, a dragged column keeps its spot, and a change out of combat re-places the default", () => {
  expect(partyAt(500), "a crafted height past the slider's 80 is held to 80").toEqual(partyAt(80));
  const dragged = partyAt(80, 'ns.SetMoverPoint("uf_party1", "BOTTOM", "BOTTOM", 100, 200) ns.GetModule("UnitFrames").ApplySizes()');
  expect(Math.abs(dragged[0] - (dragged[1] - 80 - 3 * 90)) <= 2, "party4 hangs 3 x (80 + 10) under party1's bottom at the dragged spot").toBe(true);
  const addon = loggedIn("__wfgStub.setScreen(1920, 1080) " + UNITS_ENV, { savedVariables: 'VanguardDB.profiles = { Default = { modules = { RaidFrames = false }, PartyExtras = { show = true } } }' });
  const foot = addon.eval("return Vanguard_party4:GetBottom()");
  addon.eval('ns.GetModule("UnitFrames").settings.partyHeight = 60 ns.GetModule("UnitFrames").ApplySizes()');
  expect(Math.abs(addon.eval("return Vanguard_party4:GetBottom()") - foot) <= 2, "a live change keeps the foot").toBe(true);
});

// TEST-ONLY: an item for the bag and stock words, a stock list holding it, and the mail tools on.
const ANY_CASE_ENV = `__wfgWorld.items[90021] = { name = "TEST-ONLY Linen" }
  VanguardCharDB.stockList = { [90021] = 5 }\n`;
const ANY_CASE_WORDS = ["stock Clear", "bag Add Herbs item:90021", "bag Top Herbs", "bag Remove item:90021", "bag Deposit Herbs", "bag Delete Herbs",
  "history Off", "history On", "history Nowhispers", "history Whispers", "history Clear",
  "watch Add Gold", "watch List", "watch Remove Gold", "watch Clear",
  "mail Preset Add Alts Bobalt", "mail Preset", "mail Send Alts", "mail Takeall", "mail Returnall", "mail Preset Remove Alts"];
// What each command says, typed in turn on one character, the command word as given (the rest keeps its case).
function answers(cased) {
  const addon = loggedIn(ANY_CASE_ENV, { savedVariables: "VanguardDB.profiles = { Default = { MailTools = { on = true } } }" });
  return ANY_CASE_WORDS.map((words) => {
    addon.clearChat();
    addon.slash(cased(words));
    return Array.from(addon.chat()).join(" | ");
  });
}

it("H46-40-901 H46-40-R1 the second word of stock, bag, history, watch and mail reads the same with a capital as in lower case", () => {
  // The same words with the command word (and mail preset's) in lower case.
  const lower = (words) => words.replace(/^(mail preset|\S+) (\S+)/i, (_, cmd, word) => `${cmd.toLowerCase()} ${word.toLowerCase()}`);
  const said = answers((words) => words);
  expect(said, "each answer as lower case gives it").toEqual(answers(lower));
  expect(said.filter((line) => /Usage:|No mail matches/.test(line)), "no capital falls to the usage line or to a mail search").toEqual([]);
});

// The away board on the AFK screen (Modules/AfkBoard.lua): whether it shows, and the text of each line it shows,
// top down, with the theme's colour codes taken out.
const awayBoard = (addon) => {
  const out = addon.eval(`local b = Vanguard_AfkScreen.board local out = { shown = b:IsVisible(), lines = {} }
    for _, fs in ipairs({ b.title, b.rows[1], b.rows[2], b.rows[3], b.rows[4], b.more, b.hidden }) do
      if fs:IsShown() then out.lines[#out.lines + 1] = fs:GetText() end
    end
    return out`);
  return { shown: out.shown, lines: out.lines.map((l) => l.replace(/\|c[0-9a-f]{8}|\|r/g, "")) };
};
// Marks you away (or back) and lets the screen's fade run out.
const awayFlag = (addon, on) => {
  addon.eval(`__afk = ${on}`);
  addon.fire("PLAYER_FLAGS_CHANGED", "player");
  addon.advance(1);
};
it("the away board: whispers while you're away count by sender, newest first, with the newest line; Battle.net whispers too", () => {
  const addon = loggedIn(UNITS_ENV + AFK_ENV);
  addon.fire("CHAT_MSG_WHISPER", "before you went", "TEST-ONLY Early");
  awayFlag(addon, true);
  expect(awayBoard(addon).shown, "nothing yet: no board").toBe(false);
  addon.fire("CHAT_MSG_WHISPER", "hello?", "TEST-ONLY Thrall");
  addon.fire("CHAT_MSG_BN_WHISPER", "hi", "TEST-ONLY Friend");
  addon.fire("CHAT_MSG_WHISPER", "is this |Hitem:2589|h[Linen Cloth]|h yours?", "TEST-ONLY Thrall");
  expect(awayBoard(addon), "the sender's two whispers on top with the newest line, a link as plain words; a whisper from before isn't counted").toEqual({
    shown: true, lines: ["While you were away", "2 whispers: TEST-ONLY Thrall: is this [Linen Cloth] yours?", "Whisper: TEST-ONLY Friend: hi"] });
  expect(addon.eval("local b = Vanguard_AfkScreen.board local _, size = b.rows[1]:GetFont() return { size, b:GetTop() > Vanguard_AfkScreen.card:GetTop() }"), "in large type, above the card").toEqual([addon.eval("return ns.Theme.RoleSize('away')"), true]);
  expect(addon.eval("return #ns.errors"), "no errors").toBe(0);
});
it("the away board: a watched phrase, a group that fits you and an auction sold each get a row", () => {
  const addon = loggedIn(UNITS_ENV + AFK_ENV);
  addon.eval('__level = 25 ns.GetModule("ChatWatch").Add("devilsaur")');
  awayFlag(addon, true);
  addon.fire("CHAT_MSG_CHANNEL", "WTS Devilsaur Leggings", "TEST-ONLY Seller");
  addon.fire("CHAT_MSG_CHANNEL", "LFM SFK", "TEST-ONLY Leader");
  addon.fire("CHAT_MSG_CHANNEL", "LFM Molten Core", "TEST-ONLY Raider");
  addon.eval(`local AL, now = ns.AuctionLedger, ns.AuctionPrices.Now()
    AL.Note({ kind = "sold", auction = 77, id = 2589, name = "Linen Cloth", qty = 20, amount = 12000, t = now })
    AL.Note({ kind = "sold", auction = 78, id = 2589, name = "Linen Cloth", qty = 5, amount = 3000, t = now })
    AL.Note({ kind = "sold", mail = now, id = 159, name = "Refreshing Spring Water", qty = 1, amount = 50, t = now })
    AL.Note({ kind = "sold", auction = 79, qty = 1, amount = 40, t = now })`);
  expect(awayBoard(addon).lines, "newest first: the sales (two of Linen Cloth added up, one first read from a mail left out), the group for your level, the watched line").toEqual([
    "While you were away", "Sold: an item for 0s 40c", "2 sold: Linen Cloth for 1g 50s 0c", "A group for you: Shadowfang Keep · TEST-ONLY Leader: LFM SFK", "Watched phrase: TEST-ONLY Seller: WTS Devilsaur Leggings"]);
  addon.fire("CHAT_MSG_CHANNEL", "WTS devilsaur gloves", "TEST-ONLY Other");
  expect(awayBoard(addon).lines, "a fifth row: four show, and the rest are counted").toEqual([
    "While you were away", "2 watched lines: TEST-ONLY Other: WTS devilsaur gloves", "Sold: an item for 0s 40c", "2 sold: Linen Cloth for 1g 50s 0c",
    "A group for you: Shadowfang Keep · TEST-ONLY Leader: LFM SFK"]);
  addon.fire("CHAT_MSG_WHISPER", "psst", "TEST-ONLY Rogue");
  expect(awayBoard(addon).lines.slice(-1), "past four rows: and N more").toEqual(["and 1 more"]);
});
it("the away board: chat the game hides is never read, only noted in one muted line", () => {
  const addon = loggedIn(UNITS_ENV + AFK_ENV);
  awayFlag(addon, true);
  addon.eval('__wfgStub.fire("CHAT_MSG_WHISPER", __wfgWorld.secret("hi"), "TEST-ONLY Thrall") __wfgStub.fire("CHAT_MSG_CHANNEL", "wts", __wfgWorld.secret("x"))');
  expect(awayBoard(addon), "the title and the note, no row").toEqual({ shown: true, lines: ["While you were away", "The game hid some chat while you were away."] });
  expect(isTok(addon, addon.eval("return Vanguard_AfkScreen.board.hidden.__textColor"), "muted"), "in the muted colour").toBe(true);
  addon.fire("CHAT_MSG_WHISPER", "back soon?", "TEST-ONLY Jaina");
  expect(awayBoard(addon).lines, "a readable whisper still counts, the note stays under it").toEqual(["While you were away", "Whisper: TEST-ONLY Jaina: back soon?", "The game hid some chat while you were away."]);
  expect(addon.eval("return #ns.errors"), "no errors").toBe(0);
});
it("the away board: it is cleared when the screen goes, and starts empty the next time", () => {
  const addon = loggedIn(UNITS_ENV + AFK_ENV);
  awayFlag(addon, true);
  addon.fire("CHAT_MSG_WHISPER", "are you there?", "TEST-ONLY Thrall");
  awayFlag(addon, false);
  expect(addon.eval("return ns.GetModule('AfkScreen').away == nil"), "back: forgotten").toBe(true);
  addon.fire("CHAT_MSG_WHISPER", "hello?", "TEST-ONLY Thrall");
  awayFlag(addon, true);
  expect(awayBoard(addon).shown, "away again: empty, so no board").toBe(false);
  addon.fire("CHAT_MSG_WHISPER", "again", "TEST-ONLY Thrall");
  expect(awayBoard(addon).lines, "counted from this time only").toEqual(["While you were away", "Whisper: TEST-ONLY Thrall: again"]);
  addon.eval("Vanguard_AfkScreen.__scripts.OnMouseDown(Vanguard_AfkScreen)");
  addon.advance(1);
  expect(addon.eval("return ns.GetModule('AfkScreen').away == nil"), "clicked away: forgotten too").toBe(true);
});
it("the away board: the Away board switch under Look turns it off; with the AFK screen off nothing is counted", () => {
  const addon = loggedIn(UNITS_ENV + AFK_ENV + CLICK_LUA);
  addon.slash("");
  addon.eval('__click("Away board")');
  expect(addon.eval("return ns.Settings('AfkScreen').board"), "the switch").toBe(false);
  awayFlag(addon, true);
  addon.fire("CHAT_MSG_WHISPER", "are you there?", "TEST-ONLY Thrall");
  expect([awayBoard(addon).shown, addon.eval("return ns.GetModule('AfkScreen').away == nil")], "off: no board, nothing kept").toEqual([false, true]);
  addon.eval('ns.Settings("AfkScreen").board = true ns.SetModuleEnabled("AfkScreen", false)');
  addon.eval('ns.GetModule("ChatWatch").Add("hello")');
  addon.fire("CHAT_MSG_CHANNEL", "hello there", "TEST-ONLY Thrall");
  addon.fire("CHAT_MSG_WHISPER", "hello?", "TEST-ONLY Thrall");
  expect([awayBoard(addon).shown, addon.eval("return ns.GetModule('AfkScreen').away == nil")], "the module off: no board, nothing kept").toEqual([false, true]);
});
