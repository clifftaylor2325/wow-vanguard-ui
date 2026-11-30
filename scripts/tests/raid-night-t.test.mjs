// raid-night-t: raid night for click casting on tiles, the raid tools, officer loot, the roll tracker and the boss
// timer spots (H63 wave 6, lot t), in the TEST-ONLY headless client. Generated cases at 10, 20 and 40 players, in and
// out of a fight, with values hidden or not. The setup file's error guard fails any case that errors, makes a blocked
// call or breaks the taint rules.
//
// Click casting's property: every tile (the 40 raid tiles, the main tank tiles, the party pet tiles) carries exactly
// the bindings the list shows, as attributes and as the hover keys its enter snippet binds, none left without them and
// none with a removed one. In a fight the list changes at once and the tiles take it when the fight ends
// (docs/features/raid-frames.md, Click casting), so in a fight a tile carries the list as it stood when the fight began.
//
// The group header is test code, as the client's secure header is: Modules/RaidFrames.lua and MainTanks.lua precreate
// every tile out of a fight (startingIndex 1 - MAX), and Blizzard_RestrictedAddOnEnvironment/SecureGroupHeaders.lua
// configureChildren then only points each child's "unit" attribute and shows or hides it, in a fight too.

import { expect, it } from "vitest";
import { RETAIL_CLIENT, createAddon } from "../lib/lua-harness.mjs";
import { modulesOffLua } from "../lib/login-scope.mjs";
import { SETUP_DONE } from "./helpers.mjs";

// The modules this file keeps on; the rest are off, for speed.
const KEEP = ["ClickCast", "RaidFrames", "MainTanks", "PartyExtras", "UnitFrames", "RaidTools", "RaidStatus", "Rolls", "OfficerLoot"];
const ALL = `ActionBars AfkScreen AuctionHelper AutoAccept Bags BrokerStrip CastBars CharacterExtras Chat ChatBubbles ChatExtras ChatFilter
  ChatHistory ChatWatch ChatWindows ClassBars ClickCast Coexist ComboPoints CooldownGaps CooldownGlow CooldownKeys CraftQueue DataBars Errands
  FightHistory FrameAuras GameAlerts GameTools GroupBoard GroupThreat HudText InfoStrip InstancePrep Inventory MailTools MainTanks MenuStrip
  Merchant Meter Minimap MinimapButtons Nameplates OfficerLoot PartyExtras PlayerAuras PowerTicks QuestArrow QuestAuto QuestDialog QuestGuide
  QuestHistory QuestLog QuestMinimap QuestTracker Quiet RaidAuras RaidFrames RaidHealing RaidStatus RaidTools Rolls Situations SpecialBars
  SpellRanks SwingTimer TalentPlanner Tooltips UnitExtras UnitFrames Upgrades VendorMemory Waypoints Windows`.split(/\s+/);
const OFF = modulesOffLua(ALL.filter((name) => !KEEP.includes(name)));

// Saved settings: the party pet tiles on, the officer loot tools on, talent group 1's list (a heal on Left, Renew on
// Ctrl + Left, a shield on Right, a macro on Middle, two hover keys) and group 2's (one heal, one hover key).
const SAVED = `${SETUP_DONE}${OFF}
VanguardDB.profiles.Default.PartyExtras = { show = true }
VanguardDB.profiles.Default.OfficerLoot = { on = true }
VanguardCharDB.clickcastStamps = { talentGroups = true, menuNoticeTold = true }
VanguardCharDB.clickcast = {
  [1] = { { key = "BUTTON1", action = "spell", value = "Flash Heal" }, { key = "ctrl-BUTTON1", action = "spell", value = "Renew" },
    { key = "BUTTON2", action = "spell", value = "Power Word: Shield" }, { key = "BUTTON3", action = "macro", value = "/cast Dispel Magic" },
    { key = "F", action = "target" }, { key = "SHIFT-Q", action = "spell", value = "Renew" } },
  [2] = { { key = "BUTTON1", action = "spell", value = "Greater Heal" }, { key = "E", action = "spell", value = "Flash Heal" } },
}
`;

// TEST-ONLY world: a priest's spells, the header's part (__rn.precreate makes every tile as the headers do; __rn.roster
// points them at a group), the hidden values of an instance, and the click-casting checker (__rn.check).
const WORLD = `
  local W = __wfgWorld
  W.units.player.class, W.units.player.className, W.specGroup = "PRIEST", "Priest", 1
  for id, name in pairs({ [2061] = "Flash Heal", [139] = "Renew", [17] = "Power Word: Shield", [527] = "Dispel Magic", [2060] = "Greater Heal", [585] = "Smite" }) do
    W.learn(id, { name = name, rank = 1, helpful = id ~= 585 })
  end
  __rn = { people = {}, order = {} }
  local CLASSES = { "WARRIOR", "PRIEST", "MAGE", "ROGUE", "DRUID", "HUNTER", "WARLOCK", "PALADIN" }
  local function person(i)
    local p = __rn.people[i] or { name = "TEST-ONLY P" .. i, class = CLASSES[i % 8 + 1], hp = 500, maxhp = 500, isPlayer = true, connected = true, level = 60 }
    __rn.people[i] = p
    return p
  end
  local function spawn(h, name, i)
    if _G[name] then return _G[name] end
    local b = CreateFrame("Button", name, h, "SecureUnitButtonTemplate")
    local w, height = h:GetAttribute("vg-width"), h:GetAttribute("vg-height")
    b:SetSize(w, height) b:SetPoint("TOPLEFT", h, "TOPLEFT", 0, -(i - 1) * height)
    b:SetAttribute("*type1", "target") b:SetAttribute("*type2", "togglemenu")
    h.initialConfigFunction(h, name)
    b:Hide()
    return b
  end
  function __rn.precreate()
    if Vanguard_Raid then for i = 1, 40 do spawn(Vanguard_Raid, "Vanguard_RaidUnitButton" .. i, i) end end
    if Vanguard_MainTanks then for i = 1, ns.GetModule("MainTanks").MAX do spawn(Vanguard_MainTanks, "Vanguard_MainTanksUnitButton" .. i, i) end end
  end
  local function point(b, unit)
    if not b then return end
    b:SetAttribute("unit", unit)
    if unit then b:Show() else b:Hide() end
  end
  local function clearGroup()
    for k in pairs(W.units) do if k:match("^raid%d+$") or k:match("^party%d$") or k:match("^partypet%d$") then W.units[k] = nil end end
  end
  local function fill(n, kind)
    local members = { kind == "raid" and "raid1" or "player" }
    if kind == "raid" then W.units.raid1 = W.units.player end
    for i = 2, n do
      local token = kind == "raid" and ("raid" .. i) or ("party" .. (i - 1))
      W.units[token] = person(i)
      members[i] = token
      if kind == "party" then W.units["partypet" .. (i - 1)] = { name = "TEST-ONLY Pet" .. i, hp = 100, maxhp = 100, connected = true, level = 60 } end
    end
    return members
  end
  function __rn.roster(n, kind)
    clearGroup()
    local members = n > 1 and fill(n, kind) or {}
    if __rn.hidden then __rn.hide() end
    for i = 1, 40 do point(_G["Vanguard_RaidUnitButton" .. i], members[__rn.order[i] or i]) end
    local tank = kind == "raid" and n > 1 and W.units.raid2
    if tank then tank.assignment = "MAINTANK" end
    point(_G.Vanguard_MainTanksUnitButton1, tank and "raid2" or nil)
    W.setUnit("player", {})
    __wfgStub.fire("GROUP_ROSTER_UPDATE")
  end
  function __rn.hide()
    W.aurasSecret, W.instance = true, true
    for token, u in pairs(W.units) do
      if token ~= "player" and __wfgRawType(u.hp) == "number" then u.hp, u.maxhp = W.secret(u.hp), W.secret(u.maxhp) end
    end
  end
  local TYPES = { spell = "spell", macro = "macro", target = "target", menu = "togglemenu", focus = "focus", assist = "assist" }
  local function wanted(list)
    local out, keys, CC = {}, {}, ns.GetModule("ClickCast")
    for i, b in ipairs(list) do
      local prefix, n = CC.MouseParts(b.key)
      if not prefix then prefix, n, keys[#keys + 1] = "*", "-vg" .. i, b.key .. ">vg" .. i out["vg-key" .. i] = b.key end
      out[prefix .. "type" .. n] = TYPES[b.action]
      if b.action == "spell" then out[prefix .. "spell" .. n] = b.value end
      if b.action == "macro" then out[prefix .. "macrotext" .. n] = b.value end
    end
    if not __rn.none then out["vg-count"] = tostring(#list) end
    return out, keys
  end
  local function carried(f)
    local out = {}
    for k, v in pairs(f.__attributes or {}) do
      if k ~= "*type1" and k ~= "*type2" and (k:find("type") or k:find("spell") or k:find("macrotext") or k:find("^vg%-")) then out[k] = tostring(v) end
    end
    return out
  end
  local function enterKeys(f)
    local out = {}
    if not (f.__wraps and f.__wraps.OnEnter) then return out end
    local h = { GetAttribute = function(_, name) return f:GetAttribute(name) end, ClearBindings = function() out = {} end,
      SetBindingClick = function(_, _, key, _, button) out[#out + 1] = key .. ">" .. button end }
    local env = { self = h }
    local fn = setfenv and setfenv(assert(loadstring(f.__wraps.OnEnter, "=enter")), env) or assert(load(f.__wraps.OnEnter, "=enter", "t", env))
    fn()
    return out
  end
  function __rn.keep()
    __rn.want = {}
    for i, b in ipairs(__rn.none and {} or ns.GetModule("ClickCast").Bindings()) do __rn.want[i] = { key = b.key, action = b.action, value = b.value } end
  end
  function __rn.tiles()
    local out = {}
    for _, b in ipairs(ns.GetModule("RaidFrames").buttons) do out[#out + 1] = b end
    for _, b in ipairs(ns.GetModule("MainTanks").tiles or {}) do out[#out + 1] = b end
    for _, b in ipairs(ns.GetModule("PartyExtras").pets or {}) do out[#out + 1] = b end
    return out
  end
  local function differs(a, b)
    for k, v in pairs(a) do if b[k] ~= v then return k .. "=" .. tostring(b[k]) .. " (want " .. v .. ")" end end
    for k, v in pairs(b) do if a[k] == nil then return k .. "=" .. v .. " (want none)" end end
  end
  function __rn.check()
    local want, keys = wanted(__rn.want)
    local bad, keyText = {}, table.concat(keys, ",")
    for _, f in ipairs(__rn.tiles()) do
      local why = differs(want, carried(f))
      local bound = table.concat(enterKeys(f), ",")
      if not why and bound ~= keyText then why = "hover " .. bound .. " (want " .. keyText .. ")" end
      if why then bad[#bad + 1] = f:GetName() .. ": " .. why end
    end
    return { count = #__rn.tiles(), bad = bad }
  end
`;

// A logged-in addon: Forever (or Retail), the world above, its tiles made out of a fight as the headers make them.
// With inFight the login itself is in a fight (a /reload in combat): the tiles come once it ends.
function login({ retail = false, saved = "", inFight = false, env = "" } = {}) {
  const addon = createAddon({ savedVariables: SAVED + saved, client: retail ? RETAIL_CLIENT : "" });
  addon.eval(WORLD + env);
  if (inFight) addon.eval("__wfgStub.inCombat = true");
  addon.login();
  if (!inFight) addon.eval("__rn.precreate() __rn.keep()");
  return addon;
}

// A fight starts or ends; out of one, the tiles are made if missing and the list they should carry is the list now.
function fight(addon, on) {
  addon.world.combat(on);
  addon.advance(0.1);
  if (!on) addon.eval("__rn.precreate() __rn.keep()");
}

// Every tile checked now (__rn.check): how many tiles, and each problem as "tile: why".
function tiles(addon) {
  const r = addon.eval("return __rn.check()");
  return { count: r.count, bad: Object.values(r.bad) };
}

// The steps a chain makes, by name: roster churn, binding changes, a talent group swap, modules off and on.
const STEPS = {
  // A raid of n (you are raid1), in group order.
  raid: (a, n) => a.eval(`__rn.order = {} __rn.roster(${n}, "raid")`),
  // A party of five, with its pets: the raid tiles show the party, the pet tiles their pets.
  party: (a) => a.eval(`__rn.order = {} __rn.roster(5, "party")`),
  // One more member joins (40 stays 40).
  join: (a, n) => a.eval(`__rn.roster(${Math.min(n + 1, 40)}, "raid")`),
  // One member leaves.
  leave: (a, n) => a.eval(`__rn.roster(${n - 1}, "raid")`),
  // Members move group: tiles 1 and 6, 2 and the last swap players (the header points them anew).
  moveGroup: (a, n) => a.eval(`__rn.order = { [1] = 6, [6] = 1, [2] = ${n}, [${n}] = 2 } __rn.roster(${n}, "raid")`),
  // The raid goes past 10 (the grid's size changes).
  pastTen: (a) => a.eval(`__rn.roster(11, "raid")`),
  // And back to 10.
  backToTen: (a) => a.eval(`__rn.roster(10, "raid")`),
  // The Click casting page: Shift + Right click casts Dispel Magic.
  addBinding: (a) => a.eval(`ns.GetModule("ClickCast").Add("shift-BUTTON2", "spell", "Dispel Magic")`),
  // The Click casting page: a hover key, Ctrl-R, casts Flash Heal.
  addHover: (a) => a.eval(`ns.GetModule("ClickCast").Add("CTRL-R", "spell", "Flash Heal")`),
  // The Click casting page: Ctrl + Left click removed.
  removeBinding: (a) => a.eval(`ns.GetModule("ClickCast").Remove("ctrl-BUTTON1")`),
  // The Click casting page: the F hover key removed.
  removeHover: (a) => a.eval(`ns.GetModule("ClickCast").Remove("F")`),
  // A starter layout over the mouse bindings (hover keys kept).
  starter: (a) => a.eval(`ns.GetModule("ClickCast").ReplaceMouse({ { key = "BUTTON1", action = "spell", value = "Renew" }, { key = "BUTTON2", action = "menu" } })`),
  // WoW Forever's dual spec: talent group 2 (out of a fight: the game refuses a swap in one).
  talentSwap: (a) => { a.eval("__wfgWorld.specGroup = 2"); a.fire("ACTIVE_TALENT_GROUP_CHANGED", 2, 1); },
  // Back to talent group 1.
  talentBack: (a) => { a.eval("__wfgWorld.specGroup = 1"); a.fire("ACTIVE_TALENT_GROUP_CHANGED", 1, 2); },
  // The main tank and party pet modules switched off and on (live).
  tilesOffOn: (a) => a.eval(`for _, name in ipairs({ "MainTanks", "PartyExtras" }) do ns.SetModuleEnabled(name, false) ns.SetModuleEnabled(name, true) end`),
  // Click casting switched off and on (it applies after a reload: the tiles keep their bindings).
  clickOffOn: (a) => a.eval(`ns.SetModuleEnabled("ClickCast", false) ns.SetModuleEnabled("ClickCast", true)`),
};

// A chain's steps, each made out of a fight and in one: churn, pets and tanks, binding changes, a swap, toggles.
const CHAIN = ["party", "raid", "join", "leave", "moveGroup", "pastTen", "backToTen", "addBinding", "removeBinding", "addHover",
  "removeHover", "starter", "tilesOffOn", "clickOffOn"];

// Makes one step in a fight (`inFight`) or out of one, checking the tiles at each point; returns the problems seen.
function cellProblems(addon, step, n, inFight) {
  const seen = [];
  // Checks every tile now; notes each problem with the step and when.
  const look = (when) => { const r = tiles(addon); for (const b of r.bad) seen.push(`${step} ${when}: ${b}`); return r.count; };
  if (inFight) fight(addon, true);
  STEPS[step](addon, n);
  addon.advance(0.1);
  if (!inFight) addon.eval("__rn.keep()");
  look(inFight ? "in the fight" : "out of a fight");
  if (inFight) { fight(addon, false); look("after the fight"); }
  return seen;
}

// The cases: each raid size, with values hidden or not; each runs the chain out of a fight, then in one.
for (const n of [10, 20, 40]) {
  for (const hidden of [false, true]) {
    it(`raid night (lot t): click casting at ${n}${hidden ? ", values hidden" : ""}: every tile carries the list, after each change out of a fight and in one`, () => {
      const addon = login();
      if (hidden) addon.eval("__rn.hidden = true");
      STEPS.raid(addon, n);
      expect(tiles(addon), "at the start").toEqual({ count: 40 + addon.eval("return #ns.GetModule('MainTanks').tiles + #ns.GetModule('PartyExtras').pets"), bad: [] });
      const problems = [];
      for (const inFight of [false, true]) for (const step of CHAIN) problems.push(...cellProblems(addon, step, n, inFight));
      expect(problems).toEqual([]);
    });
  }
}

// A talent group swap (WoW Forever's dual spec), out of a fight and back; the hidden-values case at 40.
it("raid night (lot t): click casting at 40 after a talent group swap and back: every tile carries the shown list", () => {
  const addon = login();
  STEPS.raid(addon, 40);
  const problems = [];
  for (const step of ["talentSwap", "addBinding", "talentBack"]) problems.push(...cellProblems(addon, step, 40, false));
  for (const step of ["addHover", "removeBinding"]) problems.push(...cellProblems(addon, step, 40, true));
  problems.push(...cellProblems(addon, "talentSwap", 40, false));
  expect(problems).toEqual([]);
  expect(addon.eval("return #ns.GetModule('ClickCast').Bindings()"), "group 2's list, with the binding added in the fight before").toBe(3);
});

// A Retail spec change, and the game's own click bindings switched on in a fight and off again.
it("raid night (lot t): click casting at 20 on Retail: a spec change, and the game's click bindings on in a fight and off", () => {
  const addon = login({ retail: true });
  addon.eval("GetSpecialization = function() return __wfgWorld.spec end __wfgWorld.spec = 1");
  STEPS.raid(addon, 20);
  const problems = cellProblems(addon, "addBinding", 20, false);
  addon.eval("__wfgWorld.spec = 2");
  addon.fire("PLAYER_SPECIALIZATION_CHANGED", "player");
  addon.eval("__rn.keep()");
  problems.push(...tiles(addon).bad);
  fight(addon, true);
  addon.eval(`ns.GetModule("ClickCast").SetUseGame(true)`);
  problems.push(...tiles(addon).bad);
  addon.eval("__rn.none = true");
  fight(addon, false);
  problems.push(...tiles(addon).bad);
  expect(problems).toEqual([]);
});

// A /reload in a fight at 40: the tiles come when it ends, each with the list; a login with click casting off: none.
it("raid night (lot t): a /reload in a fight at 40 gives every tile the list when it ends; with click casting off at login, none", () => {
  const reloaded = login({ inFight: true });
  fight(reloaded, false);
  STEPS.raid(reloaded, 40);
  expect(tiles(reloaded).bad).toEqual([]);
  const off = login({ saved: "\nVanguardDB.profiles.Default.modules.ClickCast = false" });
  off.eval("__rn.none = true __rn.keep()");
  STEPS.raid(off, 40);
  expect(tiles(off).bad, "no tile carries a binding").toEqual([]);
});

// The checker is not blind: a tile that loses one of its bindings, or keeps a removed one, is named.
it("raid night (lot t): the click-casting check names a tile left without a binding or with a removed one", () => {
  const addon = login();
  STEPS.raid(addon, 10);
  addon.eval(`Vanguard_RaidUnitButton3:SetAttribute("ctrl-type1", nil) Vanguard_RaidUnitButton7:SetAttribute("alt-type3", "spell")`);
  expect(tiles(addon).bad).toEqual(["Vanguard_RaidUnitButton3: ctrl-type1=nil (want spell)", "Vanguard_RaidUnitButton7: alt-type3=spell (want none)"]);
});

// TEST-ONLY raid tool calls this client lacks, recorded (DoReadyCheck, the role poll); C_PartyInfo.ConvertToRaid is the
// world's. Then the bar's state: shown, Raid shown.
const TOOLS = `
  __rt = { calls = {} }
  C_PartyInfo.DoReadyCheck = function() __rt.calls[#__rt.calls + 1] = "ready" end
  InitiateRolePoll = function() __rt.calls[#__rt.calls + 1] = "roles" return true end
  function __rt.bar() local b = Vanguard_RaidTools return { b:IsShown(), b.actions.ConvertToRaid:IsShown() } end
  function __rt.click(name) local b = Vanguard_RaidTools.actions[name] b.__scripts.OnClick(b, "LeftButton") end
`;

// The raid tools steps: who you are in the group, and the group's kind. Each sets the world, then fires the event.
const TOOL_STEPS = {
  // Promoted to assistant in the raid.
  assist: (a) => { a.eval("__wfgWorld.units.player.assistant = true"); a.fire("GROUP_ROSTER_UPDATE"); },
  // Demoted again.
  demote: (a) => { a.eval("__wfgWorld.units.player.assistant = false"); a.fire("GROUP_ROSTER_UPDATE"); },
  // Made the leader.
  lead: (a) => { a.eval("__wfgWorld.units.player.leader = true"); a.fire("PARTY_LEADER_CHANGED"); },
  // The lead handed to another.
  unlead: (a) => { a.eval("__wfgWorld.units.player.leader = false"); a.fire("PARTY_LEADER_CHANGED"); },
  // The raid shrinks to a party of five (the leader's Convert to party), and grows back to n by Raid.
  toParty: (a) => a.eval(`__rn.roster(5, "party")`),
  // Raid clicked in a party (the world converts), then the raid is n.
  toRaid: (a, n) => { a.eval(`__rt.click("ConvertToRaid")`); a.eval(`__rn.roster(${n}, "raid")`); },
  // Roles clicked (a role poll) and the module switched off and on.
  rolesAndToggle: (a) => a.eval(`__rt.click("InitiateRolePoll") ns.SetModuleEnabled("RaidTools", false) ns.SetModuleEnabled("RaidTools", true)`),
};

// The steps in order: each made in a fight on one client and out of one on another.
const TOOL_CHAIN = ["assist", "demote", "lead", "toParty", "toRaid", "rolesAndToggle", "unlead", "assist"];

// The bar's state as text: shown, Raid shown.
const barNow = (addon) => JSON.stringify(addon.eval("return __rt.bar()"));

// One step on both clients (in a fight on hot, out of one on calm); what went wrong, if anything.
function toolStep(hot, calm, step, n) {
  fight(hot, true);
  const before = barNow(hot);
  TOOL_STEPS[step](hot, n);
  const held = barNow(hot) === before ? [] : [`${step}: the bar changed in the fight`];
  fight(hot, false);
  TOOL_STEPS[step](calm, n);
  const ended = barNow(hot) === barNow(calm) ? held : [...held, `${step}: after the fight ${barNow(hot)} / ${barNow(calm)}`];
  return [...ended, `${step} ${barNow(calm)}`];
}

// Two clients in a raid of n, one making each step in a fight, the other out of one; problems where they differ.
function toolProblems(n) {
  const [hot, calm] = [login({ env: TOOLS }), login({ env: TOOLS })];
  for (const a of [hot, calm]) STEPS.raid(a, n);
  const seen = TOOL_CHAIN.flatMap((step) => toolStep(hot, calm, step, n));
  return [seen, hot.eval("return __rt.calls"), calm.eval("return __rt.calls")];
}

// The raid tools at each size: what waits for the fight waits, and ends as the same change out of one leaves it.
for (const n of [10, 20, 40]) {
  it(`raid night (lot t): raid tools at ${n}: leader, assistant, party and raid changes in a fight wait and end as out of one`, () => {
    const [problems, hotCalls, calmCalls] = toolProblems(n);
    const states = ["assist [true,false]", "demote [false,false]", "lead [true,false]", "toParty [true,true]", "toRaid [true,false]",
      "rolesAndToggle [true,false]", "unlead [false,false]", "assist [true,false]"];
    expect(problems, "no difference, and the bar each step leaves out of a fight").toEqual(states);
    expect(hotCalls, "a role poll clicked in a fight is the game's call at once, as out of one").toEqual(calmCalls);
  });
}

// TEST-ONLY roll lines in the game's English format, and the loot history as Forever documents it
// (Blizzard_APIDocumentationGenerated/LootHistoryDocumentation.lua): one encounter, one drop rolled for by the raid
// (__lh.rolls: { name, state, roll } each; a hidden name a secret), not yet won; no encounter before the first roll.
const ROLLS = `
  RANDOM_ROLL_RESULT = "%s rolls %d (%d-%d)"
  __lh = { rolls = {}, link = "|cffa335ee|Hitem:19019::::::::60:::::|h[Thunderfury]|h|r" }
  C_LootHistory = {
    GetAllEncounterInfos = function() return __lh.rolls[1] and { { encounterID = 672, startTime = 100 } } or {} end,
    GetSortedDropsForEncounter = function()
      local infos = {}
      for i, r in ipairs(__lh.rolls) do infos[i] = { playerName = r[1], state = r[2], roll = r[3], isWinner = false } end
      return { { lootListKey = 1, itemHyperlink = __lh.link, startTime = 100, allPassed = false, rollInfos = infos } }
    end,
  }
  function __lh.panel()
    local out = {}
    for _, row in ipairs(Vanguard_Rolls.rows) do if row.left:IsShown() then out[#out + 1] = row.left:GetText() .. "|" .. row.right:GetText() end end
    return out
  end
`;

// Roller i's /roll: a tie at the top (rollers 1 and 2 roll 100), the rest spread, the last two tied too.
const rollOf = (i, n) => (i <= 2 ? 100 : i >= n - 1 ? 7 : ((i * 37) % 97) + 1);

// The panel the tracker should draw for n rollers, reserves on Roller3 and Roller5: the heading, then the highest
// first (an earlier roll first on a tie), as many as the panel's 14 lines hold under the heading.
function expectedRolls(n) {
  const rolls = Array.from({ length: n }, (_, k) => ({ name: `Roller${k + 1}`, roll: rollOf(k + 1, n), seq: k }));
  rolls.sort((a, b) => b.roll - a.roll || a.seq - b.seq);
  // The reserve mark in front of a name.
  const flag = (name) => (name === "Roller3" || name === "Roller5" ? "[SR] " : "");
  return ["Rolls 1-100|", ...rolls.slice(0, 13).map((r) => `${flag(r.name)}${r.name}|${r.roll}`)];
}

// n rollers roll in chat (in a fight or not); a hidden roll line and a roller leaving the group come in between.
function rollRound(addon, n, inFight) {
  if (inFight) fight(addon, true);
  for (let i = 1; i <= n; i++) {
    addon.fire("CHAT_MSG_SYSTEM", `Roller${i} rolls ${rollOf(i, n)} (1-100)`);
    if (i === 4) addon.eval(`__wfgStub.fire("CHAT_MSG_SYSTEM", __wfgWorld.secret("Hidden rolls 99 (1-100)")) __rn.roster(${n - 1}, "raid")`);
  }
  const panel = addon.eval("return __lh.panel()");
  if (inFight) fight(addon, false);
  return Object.values(panel);
}

// The officer loot tools hold reserves on the item being rolled for, by link, for Roller3 and Roller5 (one with a realm).
const RESERVES = `local OL = ns.GetModule("OfficerLoot") OL.Add("Roller3", __lh.link) OL.Add("roller5-ForeverTest", "Thunderfury") OL.CmdFocus(__lh.link)`;

// The next item, 5 s after a round of n: the last three rollers roll again (Roller{n} 50, Roller{n-1} 70,
// Roller{n-2} 30). A name rolling again starts a new round (Modules/Rolls.lua R.Round), so the panel lists only these.
function nextItemRound(addon, n) {
  addon.advance(5);
  for (const [i, roll] of [[n, 50], [n - 1, 70], [n - 2, 30]]) addon.fire("CHAT_MSG_SYSTEM", `Roller${i} rolls ${roll} (1-100)`);
  return Object.values(addon.eval("return __lh.panel()"));
}

// Each raid size: the round out of a fight and in one draws the same panel, ties and reserves flagged; the next item's
// rolls right after make a round of their own (H63-6-R4).
for (const n of [10, 20, 40]) {
  it(`raid night (lot t): ${n} rollers, ties, a roller who leaves and a hidden line: the panel lists the round, in a fight as out of one`, () => {
    const addon = login({ env: ROLLS });
    STEPS.raid(addon, n);
    addon.eval(RESERVES);
    const calm = rollRound(addon, n, false);
    addon.slash("rolls clear");
    addon.advance(31);
    expect([calm, rollRound(addon, n, true)]).toEqual([expectedRolls(n), expectedRolls(n)]);
    expect(nextItemRound(addon, n), "only the next item's rolls").toEqual(["Rolls 1-100|", `Roller${n - 1}|70`, `Roller${n}|50`, `Roller${n - 2}|30`]);
  });
}

// The loot history at 40: 40 rolls on one drop, names hidden for some (an encounter's restrictions); the item, who
// reserved it and the plain names only, cut to the panel's 14 lines; the officer tools off and on drop and bring back the flags.
it("raid night (lot t): the loot history with 40 rollers, hidden names among them, and the officer tools off and on", () => {
  const addon = login({ env: ROLLS });
  STEPS.raid(addon, 40);
  addon.eval(`${RESERVES} for i = 1, 40 do __lh.rolls[i] = { i % 5 == 0 and __wfgWorld.secret("Roller" .. i) or ("Roller" .. i), 0, i } end`);
  addon.fire("LOOT_HISTORY_UPDATE_DROP", 672, 1);
  const players = [1, 2, 3, 4, 6, 7, 8, 9, 11, 12, 13, 14].map((i) => `${i === 3 ? "[SR] " : ""}Roller${i}|Need ${i}`);
  const head = ["|cffa335ee|Hitem:19019::::::::60:::::|h[Thunderfury]|h|r|rolling", "Reserved: Roller3, roller5-ForeverTest|"];
  expect(Object.values(addon.eval("return __lh.panel()"))).toEqual([...head, ...players]);
  addon.eval(`ns.SetModuleEnabled("OfficerLoot", false)`);
  expect(Object.values(addon.eval("return __lh.panel()"))[3], "off: no flag").toBe("Roller3|Need 3");
  addon.eval(`ns.SetModuleEnabled("OfficerLoot", true)`);
  addon.advance(0.1);
  expect(Object.values(addon.eval("return __lh.panel()"))[1], "on again: the reserves are back").toBe(head[1]);
});

// The boss timer spots: where and how they are (placed, size, shown), and the mover list.
const SPOTS = `local out = {}
  for _, name in ipairs({ "Vanguard_bossbars", "Vanguard_bossbarssoon" }) do
    local f = _G[name] local l, b, w, h = f:GetRect()
    out[#out + 1] = name .. " " .. tostring(f:IsShown()) .. " " .. math.floor(l) .. "," .. math.floor(b) .. "," .. w .. "," .. h
  end
  return out`;

// A pull, a wipe, a second pull and a kill, with the loot history read between; then a /reload in a fight at 40.
it("raid night (lot t): boss timer spots across a pull, a wipe, a second pull and a /reload in a fight", () => {
  const addon = login({ env: ROLLS });
  STEPS.raid(addon, 40);
  const start = addon.eval(SPOTS);
  for (const success of [0, 1]) {
    fight(addon, true);
    addon.fire("ENCOUNTER_START", 672, "TEST-ONLY Ragnaros", 9, 40);
    addon.fire("ENCOUNTER_END", 672, "TEST-ONLY Ragnaros", 9, 40, success);
    addon.fire("LOOT_HISTORY_UPDATE_ENCOUNTER", 672);
    fight(addon, false);
  }
  const reloaded = login({ env: ROLLS, inFight: true });
  reloaded.fire("ENCOUNTER_START", 672, "TEST-ONLY Ragnaros", 9, 40);
  fight(reloaded, false);
  expect([addon.eval(SPOTS), reloaded.eval(SPOTS)]).toEqual([start, start]);
});
