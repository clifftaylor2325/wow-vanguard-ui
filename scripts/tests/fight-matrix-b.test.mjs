// fight-matrix-b: action bars and click casting (H63 wave 5, lot b) crossed with the changes that can land mid-fight, in
// the TEST-ONLY headless client. Each cell makes one change in a fight on one client and the same change out of a fight
// on a second client; both then see the same fight. Property: no error, no blocked call, no taint violation (the setup
// file's error guard judges every case), and once the fight is over the lot's frames are where and how the change made
// out of a fight leaves them (snapshot below).
//
// The client's secure state drivers are modelled here, TEST-ONLY (the harness only records the condition strings):
// Blizzard_RestrictedAddOnEnvironment/SecureStateDriver.lua resolveDriver (both clients) shows or hides a frame for
// its "visibility" state and sets "state-<name>" (or the driven attribute) otherwise, from untainted code; then
// SecureHandlers.lua SecureHandler_StateOnAttributeChanged runs the frame's "_onstate-<name>" snippet with self,
// stateid and newstate. The macro conditions are answered from the world below (SecureCmdOptionParse is the engine's,
// not in Lua source: only the conditions the lot's drivers use are modelled, an unknown one throws).

import { expect, it } from "vitest";
import { RETAIL_CLIENT, createAddon } from "../lib/lua-harness.mjs";
import { modulesOffLua } from "../lib/login-scope.mjs";
import { SETUP_DONE } from "./helpers.mjs";

// TEST-ONLY game frames the lot works on: the pet, stance and possess bars with their protected buttons (by name:
// GAME_PROTECTED in wow-taint.lua), the extra action button in its managed container (wow-managed.lua),
// and the Cooldown Manager's two rows with one icon each, for Fireball (133).
const GAME_ENV = `
  for _, bar in ipairs({ { "PetActionBar", "PetActionButton", 10 }, { "StanceBar", "StanceButton", 10 }, { "PossessActionBar", "PossessButton", 2 } }) do
    local f = CreateFrame("Frame", bar[1], UIParent) f:SetSize(300, 30) f:SetPoint("BOTTOM", UIParent, "BOTTOM", 0, 120)
    for i = 1, bar[3] do
      local b = CreateFrame("CheckButton", bar[2] .. i, f) b:SetSize(30, 30) b:SetPoint("LEFT", f, "LEFT", (i - 1) * 32, 0)
      b.icon = b:CreateTexture(nil, "ARTWORK")
    end
  end
  CreateFrame("Frame", "ExtraAbilityContainer", UIParent):SetSize(120, 60) ExtraAbilityContainer:Hide()
  CreateFrame("Button", "ExtraActionButton1", ExtraAbilityContainer, "SecureActionButtonTemplate"):SetSize(52, 52)
  for _, name in ipairs({ "EssentialCooldownViewer", "UtilityCooldownViewer" }) do
    local v = CreateFrame("Frame", name, UIParent) v:SetSize(40, 40) v:SetPoint("CENTER")
    local item = CreateFrame("Frame", nil, v) item:SetSize(32, 32) item:SetPoint("CENTER")
    item.GetSpellID = function() return 133 end
    v.items = { item }
    function v:GetItemFrames() return self.items end
  end
`;

// TEST-ONLY model of the state driver manager (see the file's head). __fm.flags holds what the macro conditions read
// that the world has no field for; the rest is read from the world (combat, pet, target, group).
const DRIVER_ENV = `
  __fm = { flags = { bar = 1, bonusbar = 0 } }
  local F = __fm.flags
  local function target(test) return UnitExists("target") == true and test() end
  local TESTS = {
    combat = function() return InCombatLockdown() == true end,
    vehicleui = function() return F.vehicleui == true end, possessbar = function() return F.possessbar == true end,
    overridebar = function() return F.overridebar == true end, shapeshift = function() return F.shapeshift == true end,
    petbattle = function() return F.petbattle == true end, canexitvehicle = function() return F.canexitvehicle == true end,
    pet = function() return UnitExists("pet") == true end, exists = function() return UnitExists("target") == true end,
    harm = function() return target(function() return (UnitReaction("target") or 5) <= 3 end) end,
    dead = function() return target(function() return __wfgWorld.units.target.dead == true end) end,
    group = function(arg) if arg == "raid" then return IsInRaid() end return IsInGroup() end,
    resting = function() return F.resting == true end,
    bonusbar = function(arg) return tostring(F.bonusbar) == arg end, bar = function(arg) return tostring(F.bar) == arg end,
  }
  local function test(c)
    if c:sub(1, 1) == "@" then return true end
    local name, arg = c:match("^([%a@]+):?(.*)$")
    if TESTS[name] then return TESTS[name](arg) end
    local base = name:sub(3)
    if name:sub(1, 2) == "no" and TESTS[base] then return not TESTS[base](arg) end
    error("TEST-ONLY driver condition not modelled: " .. c)
  end
  local function groupHolds(g)
    for c in (g .. ","):gmatch("([^,]*),") do
      c = c:match("^%s*(.-)%s*$")
      if c ~= "" and not test(c) then return false end
    end
    return true
  end
  local function clauseValue(clause)
    local groups = {}
    local rest = clause:gsub("%b[]", function(g) groups[#groups + 1] = g:sub(2, -2) return "" end)
    local hit = #groups == 0
    for _, g in ipairs(groups) do hit = hit or groupHolds(g) end
    return hit, rest:match("^%s*(.-)%s*$")
  end
  function __fm.parse(s)
    for clause in (s .. ";"):gmatch("([^;]*);") do
      local hit, value = clauseValue(clause)
      if hit and value ~= "" then return value end
    end
  end
  local function proxyFor(w)
    local kids = {}
    for _, c in ipairs(__wfgStub.frames) do if c.__parent == w and c.__kind ~= "Texture" and c.__kind ~= "FontString" then kids[#kids + 1] = c end end
    local own = { GetFrameRef = function(_, label) return w.__frameRefs and w.__frameRefs[label] end, GetChildren = function() return unpack(kids) end,
      SetBindingClick = function(_, prio, key, f, button) SetOverrideBindingClick(w, prio, key, f:GetName(), button) end,
      ClearBindings = function() ClearOverrideBindings(w) end }
    return setmetatable(own, { __index = function(_, k) return function(_, ...) return w[k](w, ...) end end })
  end
  function __fm.run(w, body, args)
    local env = { self = proxyFor(w), newtable = function(...) return { ... } end, ipairs = ipairs, pairs = pairs, tonumber = tonumber, HasAction = C_ActionBar.HasAction }
    for k, v in pairs(args or {}) do env[k] = v end
    local fn = setfenv and setfenv(assert(loadstring(body, "=fm-snippet")), env) or assert(load(body, "=fm-snippet", "t", env))
    fn()
  end
  local function resolve(w, attr, driver, state)
    local v = __fm.parse(driver)
    if attr == "state-visibility" then
      if v == "show" then w:Show() w:SetAttribute("statehidden", nil) elseif v == "hide" then w:Hide() w:SetAttribute("statehidden", true) end
      return
    end
    if v == nil then return end
    if v == "nil" then v = nil else v = tonumber(v) or v end
    if w:GetAttribute(attr) == v then return end
    w:SetAttribute(attr, v)
    local body = state and w:GetAttribute("_onstate-" .. state)
    if body then __fm.run(w, body, { stateid = state, newstate = v }) end
  end
  function __fm.drive()
    local jobs = {}
    for _, w in ipairs(__wfgStub.frames) do
      for state, driver in pairs(w.__states or {}) do jobs[#jobs + 1] = { w, "state-" .. state, driver, state } end
      for attr, driver in pairs(w.__drivers or {}) do jobs[#jobs + 1] = { w, attr, driver } end
    end
    for _, j in ipairs(jobs) do resolve(j[1], j[2], j[3], j[4]) end
  end
  function __fm.spawn(i, unit)
    local h = Vanguard_Raid
    local b = CreateFrame("Button", "Vanguard_RaidUnitButton" .. i, h, "SecureUnitButtonTemplate")
    b:SetSize(h:GetAttribute("vg-width"), h:GetAttribute("vg-height"))
    b:SetPoint("TOPLEFT", h, "TOPLEFT", 0, -(i - 1) * h:GetAttribute("vg-height"))
    b:SetAttribute("*type1", "target") b:SetAttribute("*type2", "togglemenu")
    h.initialConfigFunction(h, b:GetName())
    b:SetAttribute("unit", unit)
  end
  function __fm.hover(w)
    __wfgWorld.mouseFoci = { w }
    local body = w.__wraps and w.__wraps.OnEnter
    if body then __fm.run(w, body) end
  end
`;

// TEST-ONLY snapshot of the lot's frames: every widget under one of the lot's frames (bars, spots, the vehicle exit,
// the flyout, the class bars, the combo row), the key text on each Cooldown Manager row's icon (an empty label and none
// look the same), each click-casting frame itself (attributes only), the game's pet, stance, possess and extra buttons (parent, place, shown), and the override bindings. Rects
// are read by the harness (stub.rectOf), so hidden geometry does not change them.
const SNAP_LUA = `
  local stub, out = __wfgStub, {}
  local function r2(v) return v and math.floor(v * 100 + 0.5) / 100 end
  local function sorted(t, fmt) local o = {} for k, v in pairs(t or {}) do local kind = __wfgRawType(v) if kind ~= "function" and kind ~= "table" and not tostring(k):match("^_") then o[#o + 1] = tostring(k) .. "=" .. tostring(v) end end table.sort(o) return table.concat(o, ",") end
  local function rect(w) local r = stub.rectOf(w) return r and (r2(r.left) .. "," .. r2(r.bottom) .. "," .. r2(r.width) .. "," .. r2(r.height)) or "-" end
  local function region(w) return w.__kind == "Texture" or w.__kind == "FontString" end
  local function rec(w) return table.concat({ tostring(w.__shown), tostring(r2(w.__alpha or 1)), tostring(w.__mouse == true), region(w) and (w.__text or "") or rect(w), sorted(w.__attributes), sorted(w.__states), sorted(w.__drivers), w.__parent and (w.__parent.__name or w.__parent.__kind) or "-" }, "|") end
  local CB, CP, AB, CC = ns.GetModule("ClassBars"), ns.GetModule("ComboPoints"), ns.GetModule("ActionBars"), ns.GetModule("ClickCast")
  local roots = { Vanguard_VehicleExit or 0, Vanguard_PetActionBarSpot or 0, Vanguard_StanceBarSpot or 0, Vanguard_Flyout or 0, CB.totems or 0, CB.manaHolder or 0, CP.bar or 0, CB.altFrame or 0 }
  for _, bar in pairs(AB.bars) do roots[#roots + 1] = bar end
  for _, f in pairs(CB.resourceFrames or {}) do roots[#roots + 1] = f end
  local isRoot = {} for _, r in ipairs(roots) do isRoot[r] = true end
  local function rooted(w) local p = w while p do if isRoot[p] then return true end p = p.__parent end return false end
  local seen = {}
  local function label(w)
    local p = w.__parent
    local base = p and (p.__name or "?") or "-"
    local key = base .. "/" .. w.__kind
    seen[key] = (seen[key] or 0) + 1
    return w.__name or (key .. "#" .. seen[key])
  end
  for _, w in ipairs(stub.frames) do if rooted(w) then out[#out + 1] = label(w) .. "|" .. rec(w) end end
  for i, f in ipairs(CC.frames) do out[#out + 1] = "click#" .. i .. "|" .. sorted(f.__attributes) .. "|" .. tostring(f.__wraps ~= nil) end
  for _, prefix in ipairs({ "PetActionButton", "StanceButton", "PossessButton", "ExtraActionButton" }) do
    for i = 1, 10 do local b = _G[prefix .. i] if b then out[#out + 1] = prefix .. i .. "|" .. tostring(b.__shown) .. "|" .. rect(b) .. "|" .. (b.__parent and b.__parent.__name or "-") end end
  end
  for _, v in ipairs({ EssentialCooldownViewer, UtilityCooldownViewer }) do
    local fs = ns.FrameState("vgKey")[v.items[1]]
    out[#out + 1] = v:GetName() .. "|" .. (fs and fs:IsShown() and fs:GetText() or "")
  end
  local keys = {} for k, o in pairs(__wfgWorld.overrides) do keys[#keys + 1] = k .. "=" .. o.target end table.sort(keys)
  out[#out + 1] = "overrides|" .. table.concat(keys, ",")
  return out
`;

// The modules this file keeps on: the lot's, the frames click casting binds (unit and raid frames, main tanks, party
// pets) and the cast bars the bar stack places (AB.Restack). The rest are off, for speed.
const KEEP = ["ActionBars", "SpecialBars", "ClassBars", "ComboPoints", "CooldownKeys", "CooldownGlow", "ClickCast",
  "UnitFrames", "RaidFrames", "MainTanks", "PartyExtras", "CastBars"];
const ALL = `ActionBars AfkScreen AuctionHelper AutoAccept Bags BrokerStrip CastBars CharacterExtras Chat ChatBubbles ChatExtras ChatFilter
  ChatHistory ChatWatch ChatWindows ClassBars ClickCast Coexist ComboPoints CooldownGaps CooldownGlow CooldownKeys CraftQueue DataBars Errands
  FightHistory FrameAuras GameAlerts GameTools GroupBoard GroupThreat HudText InfoStrip InstancePrep Inventory MailTools MainTanks MenuStrip
  Merchant Meter Minimap MinimapButtons Nameplates OfficerLoot PartyExtras PlayerAuras PowerTicks QuestArrow QuestAuto QuestDialog QuestGuide
  QuestHistory QuestLog QuestMinimap QuestTracker Quiet RaidAuras RaidFrames RaidHealing RaidStatus RaidTools Rolls Situations SpecialBars
  SpellRanks SwingTimer TalentPlanner Tooltips UnitExtras UnitFrames Upgrades VendorMemory Waypoints Windows`.split(/\s+/);
const OFF = modulesOffLua(ALL.filter((name) => !KEEP.includes(name)));

// Saved settings every cell starts from: click casting on the unit frames too, both Cooldown Manager switches on, bar 2
// on mouseover and bar 3 in combat (conditional drivers), and a Ctrl+Left click heal and a hover key on talent group 1,
// a Right click heal on group 2.
const SAVED = `${SETUP_DONE}${OFF}
VanguardDB.profiles.Default.ClickCast = { unitFrames = true }
VanguardDB.profiles.Default.CooldownKeys = { keys = true }
VanguardDB.profiles.Default.CooldownGlow = { glow = true }
VanguardDB.profiles.Default.ActionBars = { bars = { [2] = { enabled = true, buttons = 12, perRow = 12, visibility = "mouseover" }, [3] = { enabled = true, buttons = 12, perRow = 12, visibility = "combat" } } }
VanguardCharDB.clickcastStamps = { talentGroups = true, menuNoticeTold = true }
VanguardCharDB.clickcast = { [1] = { { key = "ctrl-BUTTON1", action = "spell", value = "Fireball" }, { key = "F", action = "target" } }, [2] = { { key = "BUTTON2", action = "spell", value = "Frostbolt" } } }
`;

// TEST-ONLY character Lua by class: a druid (mana bar in a form, combo points), a shaman (totems), a Retail monk.
const CLASSES = {
  DRUID: `__wfgWorld.units.player.class = "DRUID" __wfgWorld.units.player.className = "Druid"`,
  SHAMAN: `__wfgWorld.units.player.class = "SHAMAN" __wfgWorld.units.player.className = "Shaman"
    GetTotemInfo = function(slot) local t = (__fm.totems or {})[slot] if t then return true, "TEST-ONLY Totem", t, 120, "TEST-ONLY-ICON-Totem" end return false, "", 0, 0, nil end
    GetTotemDuration = nil`,
  MONK: `__wfgWorld.units.player.class = "MONK" __wfgWorld.units.player.className = "Monk" __wfgWorld.spec = 1
    GetSpecialization = function() return __wfgWorld.spec end UnitStagger = function() return 0 end`,
};

// Actions on bar 1's pages: 1 (Fireball on 1, a macro on 2), 7 (cat form), the vehicle's 16 and the override's 18.
const ACTIONS_LUA = `
  local w = __wfgWorld
  w.actions[1] = { type = "spell", id = 133, usable = true, icon = "TEST-ONLY-ICON-1" }
  w.actions[2] = { type = "macro", id = 3, usable = true, icon = "TEST-ONLY-ICON-2", macro = "TEST-ONLY" }
  w.actions[73] = { type = "spell", id = 1459, usable = true, icon = "TEST-ONLY-ICON-73" }
  w.actions[181] = { type = "spell", id = 116, usable = true, icon = "TEST-ONLY-ICON-181" }
  w.actions[205] = { type = "spell", id = 118, usable = true, icon = "TEST-ONLY-ICON-205" }
  w.learnt = true
`;

// A logged-in addon for a cell: the class, the game's frames and the driver model before login, then the drivers run
// once as the client's manager does. With inFight, the login itself is in a fight (a /reload in combat).
function login({ cls = "DRUID", retail = false, saved = "", env = "", inFight = false } = {}) {
  const addon = createAddon({ savedVariables: SAVED + saved, client: retail ? RETAIL_CLIENT : "" });
  addon.eval(GAME_ENV + DRIVER_ENV + CLASSES[cls] + ACTIONS_LUA + env);
  if (inFight) addon.eval("__wfgStub.inCombat = true");
  addon.login();
  drive(addon);
  return addon;
}

// The state driver manager's pass, then a short wait (the client re-resolves on events and on a 0.2 s throttle).
function drive(addon) {
  addon.eval("__fm.drive()");
  addon.advance(0.3);
  addon.eval("__fm.drive()");
}

// A fight starts or ends, and the drivers follow.
function fight(addon, on) {
  addon.world.combat(on);
  drive(addon);
}

// The lot's frames now (SNAP_LUA), as a map from each frame's label to its line.
const snap = (addon) => Object.fromEntries(addon.eval(SNAP_LUA).map((line) => [line.slice(0, line.indexOf("|")), line.slice(line.indexOf("|") + 1)]));

// The labels whose lines differ between two snapshots, each as "label: in a fight / out of one".
function differences(a, b) {
  const labels = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort();
  return labels.filter((k) => a[k] !== b[k]).map((k) => `${k}: ${a[k] ?? "(none)"} / ${b[k] ?? "(none)"}`);
}

// Lua that sets a driver flag and fires the client's events for a bar state.
const flag = (fields, events) => `
  for k, v in pairs(${fields}) do __fm.flags[k] = v end
  for _, e in ipairs(${events}) do __wfgStub.fire(e[1], e[2]) end`;

// The changes. Each takes the addon and makes the change as the client would.
const CHANGES = {
  // A vehicle with its own bar: bar 1 pages to the vehicle page and the exit button may show.
  enterVehicle: (a) => a.eval(flag("{ vehicleui = true, canexitvehicle = true }", `{ { "UNIT_ENTERED_VEHICLE", "player" }, { "UPDATE_VEHICLE_ACTIONBAR" }, { "ACTIONBAR_PAGE_CHANGED" } }`)),
  // Out of the vehicle again.
  leaveVehicle: (a) => a.eval(flag("{ vehicleui = false, canexitvehicle = false }", `{ { "UNIT_EXITED_VEHICLE", "player" }, { "UPDATE_VEHICLE_ACTIONBAR" }, { "ACTIONBAR_PAGE_CHANGED" } }`)),
  // Mind control: the possessed creature is your pet and the possess bar is up.
  possess: (a) => { a.world.setUnit("pet", { name: "TEST-ONLY Thrall", controlled: true }); a.eval(flag("{ possessbar = true }", `{ { "UPDATE_POSSESS_BAR" }, { "ACTIONBAR_PAGE_CHANGED" } }`)); },
  // An override bar (a quest vehicle with no skin).
  override: (a) => a.eval(flag("{ overridebar = true }", `{ { "UPDATE_OVERRIDE_ACTIONBAR" }, { "ACTIONBAR_PAGE_CHANGED" } }`)),
  // A pet summoned: the pet spot's driver shows it.
  petUp: (a) => a.world.setUnit("pet", { name: "TEST-ONLY Wolf", controlled: true }),
  // Cat form: two forms known, bar 1 on bonus bar 1 (page 7), energy in place of mana.
  catForm: (a) => {
    a.eval(`__wfgWorld.setStances({ { icon = "TEST-ONLY-ICON-Bear", spellID = 5487, active = false, castable = true }, { icon = "TEST-ONLY-ICON-Cat", spellID = 768, active = true, castable = true } })`);
    a.world.setUnit("player", { ptype: 3, ptypeName: "ENERGY" });
    a.eval(flag("{ bonusbar = 1 }", `{ { "UPDATE_SHAPESHIFT_FORM" }, { "UPDATE_BONUS_ACTIONBAR" }, { "ACTIONBAR_PAGE_CHANGED" } }`));
  },
  // WoW Forever's dual spec: talent group 2, another spell on slot 1, and the events the swap sends.
  talentSwap: (a) => {
    a.eval(`__wfgWorld.specGroup = 2 __wfgWorld.actions[1] = { type = "spell", id = 116, usable = true, icon = "TEST-ONLY-ICON-swap" }`);
    a.fire("ACTIVE_TALENT_GROUP_CHANGED", 2, 1);
    a.eval(`for slot = 1, 12 do __wfgStub.fire("ACTIONBAR_SLOT_CHANGED", slot) end __wfgStub.fire("SPELLS_CHANGED") __wfgStub.fire("UPDATE_SHAPESHIFT_FORMS")`);
  },
  // A Retail monk from Brewmaster (stagger) to Windwalker (chi).
  retailSpec: (a) => { a.eval("__wfgWorld.spec = 3"); a.fire("PLAYER_SPECIALIZATION_CHANGED", "player"); a.fire("SPELLS_CHANGED"); },
  // The options page: bar 1 shows 8 buttons.
  barButtons: (a) => a.eval(`local AB = ns.GetModule("ActionBars") AB.settings.bars[1].buttons = 8 AB.SettingChanged(1, "buttons")`),
  // The options page: bar 2 shown in combat only.
  barVisibility: (a) => a.eval(`local AB = ns.GetModule("ActionBars") AB.settings.bars[2].visibility = "combat" AB.SettingChanged(2, "visibility")`),
  // The options page: the button spacing.
  barSpacing: (a) => a.eval(`local AB = ns.GetModule("ActionBars") AB.settings.spacing = 6 AB.SpacingChanged()`),
  // The Click casting page: Shift + Right click casts Frostbolt.
  clickAdd: (a) => a.eval(`ns.GetModule("ClickCast").Add("shift-BUTTON2", "spell", "Frostbolt")`),
  // The Click casting page: use the game's own click bindings.
  clickUseGame: (a) => a.eval(`ns.GetModule("ClickCast").SetUseGame(true)`),
  // The UI scale and display size change.
  uiScale: (a) => { a.eval("UIParent:SetScale(0.8)"); a.fire("UI_SCALE_CHANGED"); a.fire("DISPLAY_SIZE_CHANGED"); a.advance(0.1); },
  // An instance where the client hides values: auras, combo points, power, a cooldown and a range answer.
  hidden: (a) => {
    a.eval(`local w = __wfgWorld w.aurasSecret = true w.units.player.combo = w.secret(2) w.units.player.power = w.secret(40)
      w.actions[1].cooldown = { w.secret(100), w.secret(8) }`);
    a.fire("UNIT_POWER_UPDATE", "player", "COMBO_POINTS");
    a.fire("ACTIONBAR_UPDATE_COOLDOWN");
    a.fire("ACTION_RANGE_CHECK_UPDATE", 1, a.eval("return __wfgWorld.secret(false)"), true);
    a.advance(0.1);
  },
  // A hostile target outside the group, its name hidden (SecretWhenUnitIdentityRestricted, UnitDocumentation.lua), three points on it.
  target: (a) => {
    a.world.setUnit("target", { name: "TEST-ONLY Boar", reaction: 2, combo: 3 });
    a.eval(`__wfgWorld.units.target.name = __wfgWorld.secret("TEST-ONLY Boar")`);
    a.world.setUnit("player", { combo: 3 });
  },
  // A totem dropped in slot 2.
  totemDown: (a) => { a.eval("__fm.totems = { [2] = 100 }"); a.fire("PLAYER_TOTEM_UPDATE", 2); },
};

// The lot's live modules switched off, then on again.
CHANGES.toggleModules = (a) => a.eval(`for _, name in ipairs({ "ClassBars", "ComboPoints", "CooldownKeys", "CooldownGlow" }) do
  ns.SetModuleEnabled(name, false) ns.SetModuleEnabled(name, true) end`);
// A spell picked up (the drag's grid up).
CHANGES.gridUp = (a) => a.fire("ACTIONBAR_SHOWGRID");
// The drag's grid down.
CHANGES.gridDown = (a) => a.fire("ACTIONBAR_HIDEGRID");
// Keybind mode opened from the bars' options, and closed again.
CHANGES.keybindOn = (a) => a.eval(`ns.GetModule("ActionBars").KeybindMode(true)`);
// Nothing: the fight itself is the change.
CHANGES.noChange = () => {};
// A raid: two members and the raid header's first two tiles, made out of a fight as the header makes them (RF.INIT's
// attributes, then its initialConfigFunction; Modules/RaidFrames.lua precreate makes all 40 before any fight), from
// untainted code; the second waits with no unit.
CHANGES.raid = (a) => {
  a.world.setUnit("raid1", { name: "TEST-ONLY Healer", isPlayer: true, class: "PRIEST" });
  a.world.setUnit("raid2", { name: "TEST-ONLY Tank", isPlayer: true, class: "WARRIOR" });
  a.eval("__fm.spawn(1, 'raid1') __fm.spawn(2, nil)");
};
// A third member joins: the header points its waiting tile at the unit (SecureGroupHeaders.lua configureChildren
// sets each child's "unit" attribute, in a fight too).
CHANGES.joins = (a) => { a.world.setUnit("raid3", { name: "TEST-ONLY Mage", isPlayer: true, class: "MAGE" }); a.eval("Vanguard_RaidUnitButton2:SetAttribute('unit', 'raid3')"); };
// The mouse onto the first raid tile: the tile has the mouse's motion focus, and its wrapped OnEnter snippet binds the
// hover keys (RestrictedFrames.lua HANDLE:SetBindingClick and HANDLE:ClearBindings own the bindings by the frame,
// both clients; SecureHandlers.lua runs the wrap on OnEnter only).
CHANGES.hoverTile = (a) => a.eval("__fm.hover(Vanguard_RaidUnitButton1)");

// The Click casting page: G focuses the unit under the mouse (a hover key).
CHANGES.hoverKey = (a) => a.eval(`ns.GetModule("ClickCast").Add("G", "focus")`);

// The Calm HUD on, its bars faded away out of a fight (V.CALM, Core/Visibility.lua).
const CALM = "\nVanguardDB.profiles.Default.UnitFrames = { calm = true, calmBars = 'hide' }";

// The cells: a change (or changes, in order) on a character and client, with what is set up before the fight.
const CELLS = [
  { name: "a vehicle entered", change: ["enterVehicle"] },
  { name: "a vehicle entered and left", change: ["enterVehicle", "leaveVehicle"] },
  { name: "a vehicle left", before: ["enterVehicle"], change: ["leaveVehicle"] },
  { name: "a possess bar", change: ["possess"] },
  { name: "an override bar", change: ["override"] },
  { name: "a pet summoned", change: ["petUp"] },
  { name: "cat form (a bonus bar page, energy)", change: ["catForm"] },
  { name: "a talent group swap", change: ["talentSwap"] },
  { name: "a spec swap (Retail monk)", cls: "MONK", retail: true, change: ["retailSpec"] },
  { name: "bar 1's button count changed", change: ["barButtons"] },
  { name: "bar 2's visibility changed", change: ["barVisibility"] },
  { name: "the button spacing changed", change: ["barSpacing"] },
  { name: "a click-casting binding added", change: ["clickAdd"] },
  { name: "the game's click bindings switched on", change: ["clickUseGame"] },
  { name: "the lot's live modules off and on", change: ["toggleModules"] },
  { name: "a UI scale change", change: ["uiScale"] },
  { name: "values turning hidden (an instance)", change: ["hidden"] },
  { name: "a target with combo points", change: ["target"] },
  { name: "a totem dropped (shaman)", cls: "SHAMAN", change: ["totemDown"] },
  { name: "a drag that started before it, dropped", before: ["gridUp"], change: ["gridDown"] },
  { name: "keybind mode open as it starts", before: ["keybindOn"], change: ["noChange"], calmChange: ["keybindOff"] },
  { name: "a raid member joining (click casting on the new tile)", before: ["raid"], change: ["joins"] },
  { name: "the mouse onto a raid tile (hover keys)", before: ["raid"], change: ["hoverTile"] },
  { name: "a hover key added on the Click casting page, then the mouse onto a raid tile", before: ["raid"], change: ["hoverKey", "hoverTile"] },
  { name: "the Calm HUD: a vehicle entered", saved: CALM, change: ["enterVehicle"] },
  { name: "hidden geometry: bar 1's button count changed", geometry: "strict", change: ["barButtons"] },
  { name: "auras hidden from the start: cat form", before: ["hidden"], change: ["catForm"] },
];
// Keybind mode closed (what the fight's start does to it).
CHANGES.keybindOff = (a) => a.eval(`ns.GetModule("ActionBars").KeybindMode(false)`);

// Makes each named change in order.
const make = (addon, names) => { for (const n of names) { CHANGES[n](addon); drive(addon); } };

// Two clients for a cell, logged in and set up alike (hidden geometry where the cell asks, then its `before` changes).
function clientsFor(cell) {
  const pair = [login(cell), login(cell)];
  for (const a of pair) {
    if (cell.geometry) a.world.secretGeometry(cell.geometry);
    make(a, cell.before ?? []);
  }
  return pair;
}

// The cell in a fight, and the same change out of one before the same fight; both snapshots after the fight.
function runCell(cell) {
  const [inFight, calm] = clientsFor(cell);
  fight(inFight, true);
  make(inFight, cell.change);
  fight(inFight, false);
  make(calm, cell.calmChange ?? cell.change);
  fight(calm, true);
  fight(calm, false);
  return [snap(inFight), snap(calm)];
}

for (const cell of CELLS) {
  it(`fight matrix (lot b): ${cell.name} in a fight ends as it does out of one`, () => {
    const [inFight, calm] = runCell(cell);
    expect(differences(inFight, calm)).toEqual([]);
  });
}

// The talent group swapped to 2 and back to 1, with the bindings applied after each (out of a fight).
function swapAndBack(addon) {
  addon.eval(`__wfgWorld.specGroup = 2`);
  addon.fire("ACTIVE_TALENT_GROUP_CHANGED", 2, 1);
  addon.eval(`__wfgWorld.specGroup = 1`);
  addon.fire("ACTIVE_TALENT_GROUP_CHANGED", 1, 2);
}

// H63-5-31: an apply while the mouse rests on a tile gives that tile its hover keys again (no OnEnter comes).
it("click casting: an apply while the mouse rests on a raid tile keeps its hover keys", () => {
  const addon = login({});
  make(addon, ["raid", "hoverTile"]);
  const before = snap(addon).overrides;
  swapAndBack(addon);
  expect(before).toContain("F=Vanguard_RaidUnitButton1:vg2");
  expect(snap(addon).overrides).toBe(before);
});

// H63-5-31: a tile that lies under the mouse behind a window (the Click casting page) never had an OnEnter, so an
// apply binds no key on it: no OnLeave would ever clear one.
it("click casting: an apply while a window covers the tile under the mouse binds nothing on it", () => {
  const addon = login({});
  make(addon, ["raid"]);
  addon.eval(`Vanguard_RaidUnitButton1.__mouseOver = true __wfgWorld.mouseFoci = { UIParent }`);
  swapAndBack(addon);
  expect(snap(addon).overrides).not.toContain("Vanguard_RaidUnitButton1");
});

// A /reload in a fight: the login runs in combat, then the fight ends; against a login out of combat and a fight. The
// third is a /reload while in a vehicle, in cat form with combo points on a target (driver flags set before the login).
const IN_VEHICLE = `__fm.flags.vehicleui, __fm.flags.canexitvehicle, __fm.flags.bonusbar = true, true, 1
  __wfgWorld.units.player.ptype, __wfgWorld.units.player.ptypeName, __wfgWorld.units.player.combo = 3, "ENERGY", 2
  __wfgWorld.units.target = { name = "TEST-ONLY Boar", hp = 100, maxhp = 100, reaction = 2, level = 60, connected = true }`;
for (const [label, opts] of [["Forever", {}], ["Retail", { retail: true }], ["Forever, in a vehicle", { env: IN_VEHICLE }]]) {
  it(`fight matrix (lot b): a /reload in a fight ends as a login out of one (${label})`, () => {
    const reloaded = login({ ...opts, inFight: true }), calm = login(opts);
    fight(reloaded, false);
    fight(calm, true);
    fight(calm, false);
    expect(differences(snap(reloaded), snap(calm))).toEqual([]);
  });
}
