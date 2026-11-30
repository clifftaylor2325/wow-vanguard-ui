// H63 wave 5, lot p: the fight matrix for nameplates, cast bars and auras (Modules/Nameplates.lua, CastBars.lua,
// PlayerAuras.lua, RetailAuras.lua, SwingTimer.lua, PowerTicks.lua, with Core/Auras.lua and the aura paths of
// Core/Theme.lua and Core/Visibility.lua). Each cell makes one change in a fight on one client and the same change on
// a second client out of a fight. In both runs nothing may error, be blocked or break a taint rule (the setup file
// fails the case on any of those), and once the fight is over the first client's frames must be where and how the
// second's are: the change converges.
//
// The cells build on the world's own units (world.setUnit, world.addAura), so the secret-argument refusal and the
// driver block reach every call (wow-taint.lua, H63-4-3, H63-4-31), with aura information secret in the fight and out
// of it where the cell says so (world.aurasSecret: the engine's aura buttons refuse addon code then, H63-4-33).
// The only stand-in is the client's plate lookup (C_NamePlate.GetNamePlateForUnit), which the world does not have:
// it hands back a plate frame of the game's for a nameplate token the world holds, as the client's does.

import { expect, it } from "vitest";
import { createAddon, FOREVER_CLIENT, RETAIL_CLIENT } from "../lib/lua-harness.mjs";
import { SETUP_DONE } from "./helpers.mjs";
import { footprint } from "./lifecycle-helpers.mjs";

// The client's plates, one game frame per nameplate token with the client's own unit frame on it, and the extra
// action button up in the game's bottom container (ExtraAbilityContainer.xml: a BottomManagedFrameTemplate frame
// holding the secure ExtraActionButton1, so laying that container out is protected in a fight).
const WORLD = `
  __plates = {}
  C_NamePlate = C_NamePlate or {}
  C_NamePlate.GetNamePlateForUnit = function(unit) if __wfgWorld.units[unit] then return __plates[unit] end end
  function __addPlate(unit, fields)
    local p = __plates[unit]
    if not p then
      p = CreateFrame("Frame", nil, UIParent) p:SetSize(110, 45) p:SetPoint("CENTER")
      p.UnitFrame = CreateFrame("Frame", nil, p) __plates[unit] = p
      __hitPoints(p)
    end
    p.assignedAt = GetTime()
    __wfgWorld.setUnit(unit, fields or { name = "TEST-ONLY Boar", reaction = 2 })
  end
  -- A plate's hit-test calls (FrameAPINamePlateDocumentation.lua, both clients): CanChangeHitTestPoints is "normally
  -- blocked for tainted code during combat, except on the tick a unit is first assigned", and the setters carry
  -- RequiresCanChangeHitTestPoints with FailureMode Error. The tick is the clock's moment the plate got its unit.
  function __hitPoints(p)
    function p:CanChangeHitTestPoints() return not InCombatLockdown() or GetTime() == self.assignedAt end
    local function guarded(set) return function(self, ...) if not self:CanChangeHitTestPoints() then error("TEST-ONLY: hit-test points locked") end set(self, ...) end end
    p.SetAllHitTestPoints = guarded(function(self, region) self.hitTo = region end)
    p.ClearAllHitTestPoints = guarded(function(self) self.hitTo = false end)
    function p:SetStackingBoundsFrame(frame) self.stackBy = frame end
  end
  -- Whether you can attack a unit, which the world lacks: by its reaction (hostile and neutral, 4 and under).
  UnitCanAttack = function(_, unit) local u = __wfgWorld.unit(unit) if u then return (u.reaction or 4) <= 4 end return false end
  function __dot(unit) __wfgWorld.addAura(unit, { name = "TEST-ONLY Dot", duration = 12, isHarmful = true, sourceUnit = "player" }) end
  if not _G.ExtraAbilityContainer then CreateFrame("Frame", "ExtraAbilityContainer", UIParent):SetSize(120, 30) end
  if not _G.ExtraActionButton1 then CreateFrame("Button", "ExtraActionButton1", ExtraAbilityContainer, "SecureActionButtonTemplate") end
  ExtraAbilityContainer:Hide()
`;

// Aura information secret (a battleground, a keystone, an encounter: C_Secrets.ShouldAurasBeSecret), as the client
// says so (ADDON_RESTRICTION_STATE_CHANGED).
const SECRET_AURAS = `__wfgWorld.aurasSecret = true __wfgStub.fire("ADDON_RESTRICTION_STATE_CHANGED", 0, 1)`;
// And plain again.
const PLAIN_AURAS = `__wfgWorld.aurasSecret = false __wfgStub.fire("ADDON_RESTRICTION_STATE_CHANGED", 0, 0)`;

// Four plate frames built ahead instead of forty, so a cell's clock runs fast: the pool's size changes no rule a
// cell checks (a plate past the pool gets a frame of its own, the cell for more plates than were built ahead).
const POOL = `\nns.GetModule("Nameplates").POOL = 4`;

// What the lot's modules show, as plain data, read by test code (it reaches held frames).
const STATE = `
  local out, stub = {}, __wfgStub
  local function rect(f) return f and { math.floor((f:GetLeft() or -1) + 0.5), math.floor((f:GetBottom() or -1) + 0.5), math.floor(f:GetWidth() + 0.5), math.floor(f:GetHeight() + 0.5) } or false end
  local function icons(holder) local n = 0 for _, w in ipairs(stub.frames) do if w.__parent == holder and w.__shown then n = n + 1 end end return n end
  local NP = ns.GetModule("Nameplates")
  out.plates = {}
  for unit, f in pairs(NP.plates or {}) do
    local p = { shown = f:IsShown(), onPlate = f:GetParent() == __plates[unit], size = { f:GetWidth(), f:GetHeight() }, current = f.version == NP.version,
      scale = f:GetScale(), mark = f.vgTarget or false, hit = __plates[unit].hitTo == f.hit and "ours" or __plates[unit].hitTo == false and "cleared" or "none", nameOnly = f.vgNameOnly == true, name = __wfgRawType(f.name.__text) == 'table' and 'secret' or tostring(f.name.__text) }
    for _, key in ipairs(NP.ROWS) do
      local r = f[key]
      p[key] = r and { sig = r.sig, engine = f[key .. "OnEngine"] == true, shown = r.frame.__shown == true, unit = r.unit or false, onFrame = r.frame.__parent == f, icons = icons(r.frame) } or false
    end
    out.plates[unit] = p
  end
  out.layoutVersion = NP.layout and NP.layout.width or false
  local p = PlayerCastingBarFrame
  out.gameCast = { underUI = p.__parent == UIParent, managed = p.__parent == BottomManagedFrameContainer, visible = p:IsVisible() and (p.__alpha or 1) > 0,
    listens = p:IsEventRegistered("UNIT_SPELLCAST_START") == true }
  out.extra = rect(ExtraAbilityContainer)
  out.bottom = { BottomManagedFrameContainer:GetWidth(), BottomManagedFrameContainer:GetHeight() }
  local CB = ns.GetModule("CastBars")
  out.bars = {}
  for unit, b in pairs(CB.bars or {}) do out.bars[unit] = { shown = b.__shown == true, rect = rect(b) } end
  local PA = ns.GetModule("PlayerAuras")
  out.auras = PA.holder and { rect = rect(PA.holder), placed = PA.placed or 0, line = PA.lineSize, shown = PA.auras.frame.__shown == true, kind = PA.auras.frame.__kind,
    pad = rect(PA.holder.vgHoverArea), buffFrame = BuffFrame and BuffFrame.__parent ~= UIParent or false } or false
  local SW = ns.GetModule("SwingTimer")
  out.swing = SW and SW.holder and rect(SW.holder) or false
  local PT = ns.GetModule("PowerTicks")
  out.ticks = PT and { spark = PT.spark ~= nil, mode = PT.mode or false } or false
  if __wfgWorld.privateAnchors then
    local units = {}
    for _, a in pairs(__wfgWorld.privateAnchors) do units[#units + 1] = a.unitToken .. ":" .. a.auraIndex end
    table.sort(units)
    out.privateAuras = units
  end
  out.heldBack = ns.Theme.heldBack == true
  return out
`;

// The lot's modules: every other module is switched off for the cells (a cell's `on` adds the ones it needs), so the
// clock runs fast and a difference another lot owns does not show here.
const LOT = ["Nameplates", "CastBars", "SwingTimer", "PowerTicks"];

// The addon logged in on `client` with only the lot's modules and `on`, the world above and `env` run before the
// login; `fighting` logs in inside a fight (a /reload in one).
function login(cell, fighting) {
  const keep = LOT.concat(cell.on || []).map((name) => `["${name}"] = true`).join(", ");
  const addon = createAddon({ savedVariables: SETUP_DONE + (cell.saved || ""), client: cell.client || FOREVER_CLIENT });
  addon.eval(`local keep = { ${keep} } VanguardDB.profiles.Default = VanguardDB.profiles.Default or { modules = {} }
    VanguardDB.profiles.Default.modules = VanguardDB.profiles.Default.modules or {}
    for _, name in ipairs(ns.ModuleNames()) do if not keep[name] then VanguardDB.profiles.Default.modules[name] = false end end`);
  addon.eval(WORLD + POOL + "\n" + (cell.env || "") + (fighting ? "\n__wfgStub.inCombat = true" : ""));
  addon.login();
  return addon;
}

// What the lot's modules show now, and the addon's footprint without its shown frames and running updaters: other
// lots' frames differ there (the receipts say which), and the lot's own frames are in STATE.
function readBack(addon) {
  const { shown, updaters, ...rest } = footprint(addon);
  return { state: addon.eval(STATE), footprint: rest };
}

// Runs a cell's change on a fresh client, in a fight or out of one, and gives back what the lot's modules show after.
function run(cell, inFight) {
  const addon = login(cell, inFight && cell.reload);
  if (cell.before) addon.eval(cell.before);
  addon.advance(0.25);
  if (inFight && !cell.reload) addon.world.combat(true);
  if (cell.change) addon.eval(cell.change);
  addon.advance(0.25);
  if (inFight) addon.world.combat(false);
  if (cell.after) addon.eval(cell.after);
  addon.advance(1, 0.5);
  return readBack(addon);
}

// A cast the client hides (SecretWhenUnitSpellCastRestricted, UnitDocumentation.lua UnitCastingInfo, both clients).
const HIDDEN_CAST = "{ name = __wfgWorld.secret('TEST-ONLY Bolt'), icon = __wfgWorld.secret(136), startMs = __wfgWorld.secret(999000), endMs = __wfgWorld.secret(1003000), interruptible = __wfgWorld.secret(true) }";

// A warrior (the swing timer is on for the classes that live by auto-attack) and the client's attack speeds, which
// the world lacks (UnitAttackSpeed: main hand, off hand).
const SWINGS = "__wfgWorld.units.player.class = 'WARRIOR' UnitAttackSpeed = function() return 2.6, 1.4 end";

// The cells: [label, cell]. reload: the login itself is the change, inside the fight.
const CELLS = [
  // Nameplates
  ["plates: a /reload in a fight with aura information secret", { reload: true, env: "__addPlate('nameplate1') __dot('nameplate1') " + SECRET_AURAS }],
  ["plates: a plate added and removed with aura information secret, in the fight and after it", { before: SECRET_AURAS, change: "__addPlate('nameplate1') __dot('nameplate1') __wfgWorld.removeUnit('nameplate1') __addPlate('nameplate2') __dot('nameplate2')" }],
  ["plates: a plate reused for another unit while aura information is secret", { before: "__addPlate('nameplate1') __dot('nameplate1') " + SECRET_AURAS, change: "__wfgWorld.removeUnit('nameplate1') __addPlate('nameplate1', { name = 'TEST-ONLY Wolf', reaction = 2 }) __dot('nameplate1')" }],
  ["plates: more plates than were built ahead, with aura information secret", { before: SECRET_AURAS, change: "for i = 1, 6 do __addPlate('nameplate' .. i) end __dot('nameplate6')" }],
  ["plates: the debuff count and icon size changed with aura information secret", { before: "__addPlate('nameplate1') __dot('nameplate1') " + SECRET_AURAS, change: "local s = ns.Settings('Nameplates') s.debuffs, s.auraSize, s.buffs = 6, 22, 0 ns.GetModule('Nameplates').ApplyLayout()" }],
  ["plates: a theme change with aura information secret", { before: "__addPlate('nameplate1') __dot('nameplate1') " + SECRET_AURAS, change: "ns.Theme.SetAccent(1, 0, 0)" }],
  ["plates: a theme change in an encounter that ends with the fight", { before: "__addPlate('nameplate1') __dot('nameplate1')", change: SECRET_AURAS + " ns.Theme.SetAccent(1, 0, 0) " + PLAIN_AURAS }],
  ["plates: a UI scale change with aura information secret", { before: "__addPlate('nameplate1') __dot('nameplate1') " + SECRET_AURAS, change: "__plates.nameplate1:SetScale(0.6) UIParent:SetScale(0.8) __wfgStub.fire('UI_SCALE_CHANGED')" }],
  ["plates: an instance's friendly plate given back closed to addons, with a theme and layout change", { before: "__addPlate('nameplate2', { name = 'TEST-ONLY Friend', reaction = 5, isPlayer = true }) __wfgWorld.instance = true " + SECRET_AURAS,
    change: "__wfgWorld.removeUnit('nameplate2') __wfgWorld.forbid(__plates.nameplate2) __addPlate('nameplate2', { name = 'TEST-ONLY Friend', reaction = 5, isPlayer = true }) ns.Theme.Refresh() ns.Settings('Nameplates').width = 150 ns.GetModule('Nameplates').ApplyLayout()" }],
  ["plates: units whose identity and comparisons are hidden (outside the group), and a target change", { before: "__wfgWorld.unitComparisonSecret = true", after: "__wfgWorld.unitComparisonSecret = false",
    change: "__addPlate('nameplate1', { name = __wfgWorld.secret('TEST-ONLY Boar'), class = __wfgWorld.secret('WARRIOR'), isPlayer = __wfgWorld.secret(true), reaction = 2 }) __wfgStub.fire('UNIT_NAME_UPDATE', 'nameplate1') __wfgWorld.units.target = __wfgWorld.units.nameplate1 __wfgStub.fire('PLAYER_TARGET_CHANGED') __wfgStub.fire('UPDATE_MOUSEOVER_UNIT') ns.Theme.Refresh()" }],
  ["plates: names only on friendly plates switched on (the click area follows after the fight)", { before: "__addPlate('nameplate1', { name = 'TEST-ONLY Friend', reaction = 5 }) __addPlate('nameplate2')", change: "ns.Settings('Nameplates').friendlyNames = true ns.GetModule('Nameplates').RefreshAll()" }],
  ["plates: secret geometry and aspects, plates and dots, a target, a scale and a theme change", { before: "__wfgWorld.secretGeometry('strict') __wfgWorld.secretAspects('strict')",
    change: "__addPlate('nameplate1') __dot('nameplate1') __addPlate('nameplate2') __dot('nameplate2') __wfgWorld.holdSecret(__plates.nameplate1, 'Scale') __plates.nameplate1:SetScale(0.6) __wfgWorld.units.target = __wfgWorld.units.nameplate1 __wfgStub.fire('PLAYER_TARGET_CHANGED') __wfgStub.fire('UI_SCALE_CHANGED') ns.Theme.Refresh()",
    after: "__wfgWorld.secretGeometry(nil) __wfgWorld.secretAspects(nil)" }],
  ["plates: a plate's unit casts with its cast hidden, then is interrupted", { before: "__addPlate('nameplate1')", change: "__wfgWorld.setUnit('nameplate1', { cast = " + HIDDEN_CAST + " }) __wfgWorld.units.nameplate1.cast = nil __wfgStub.fire('UNIT_SPELLCAST_INTERRUPTED', 'nameplate1')" }],
  ["plates (Retail): a plate added and removed with aura information secret", { client: RETAIL_CLIENT, before: SECRET_AURAS, change: "__addPlate('nameplate1') __dot('nameplate1') __wfgWorld.removeUnit('nameplate1') __addPlate('nameplate2') __dot('nameplate2')" }],
  // Cast bars
  // TEST-ONLY state: the game's bar showing in the bottom container when the addon loads in the fight, so parking it
  // lays the container out (a showing managed frame that hides: ManagedFrameSystem.lua RemoveManagedFrame -> Layout).
  ["cast bars: a /reload in a fight with the extra action button up", { reload: true, env: "ExtraAbilityContainer:Show() PlayerCastingBarFrame:Hide() PlayerCastingBarFrame:Show()" }],
  // The game's order when Edit Mode puts a system back in its default place: the frame already shown, then handed to its
  // container (EditModeSystemTemplates.lua ApplySystemAnchor -> frameContainer:AddManagedFrame; its OnShow script is
  // ManagedFrameMixin:OnShow, the same AddManagedFrame).
  ["cast bars: the game brings its parked bar back in a fight with the extra action button up", { before: "ExtraAbilityContainer:Show()", change: "PlayerCastingBarFrame:Show() PlayerCastingBarFrame:SetAlpha(1) PlayerCastingBarFrame:GetScript('OnShow')(PlayerCastingBarFrame)" }],
  ["cast bars: Edit Mode's layout apply shows the parked bar, extra action button up", { env: "function PlayerCastingBarFrame:UpdateShownState() self:SetParent(UIParent) self:Show() end", before: "ExtraAbilityContainer:Show()", change: "PlayerCastingBarFrame:UpdateShownState()" }],
  ["cast bars: a theme and UI scale change", { change: "ns.Theme.SetAccent(1, 0, 0) UIParent:SetScale(0.8) __wfgStub.fire('UI_SCALE_CHANGED')" }],
  // Your buffs and debuffs
  ["player auras: a /reload in a fight with aura information secret", { on: ["PlayerAuras"], reload: true, env: "__wfgWorld.addAura('player', { name = 'TEST-ONLY Buff', duration = 60 }) " + SECRET_AURAS }],
  ["player auras: a UI scale change with aura information secret", { on: ["PlayerAuras"], before: "__wfgWorld.addAura('player', { name = 'TEST-ONLY Buff', duration = 60 }) " + SECRET_AURAS, change: "UIParent:SetScale(0.7) __wfgStub.fire('UI_SCALE_CHANGED')" }],
  ["player auras: a theme change with aura information secret", { on: ["PlayerAuras"], before: "__wfgWorld.addAura('player', { name = 'TEST-ONLY Buff', duration = 60 }) " + SECRET_AURAS, change: "ns.Theme.SetAccent(1, 0, 0)" }],
  // Swing timer and power ticks (WoW Forever)
  ["swing timer: a /reload in a fight", { reload: true, env: SWINGS }],
  ["power ticks: a /reload in a fight", { on: ["UnitFrames"], reload: true }],
  ["power ticks: switched off and on", { on: ["UnitFrames"], change: "ns.SetModuleEnabled('PowerTicks', false) ns.SetModuleEnabled('PowerTicks', true)" }],
  // Private auras (Retail)
  ["private auras (Retail): a target change", { client: RETAIL_CLIENT, on: ["UnitFrames", "FrameAuras"], change: "__wfgWorld.setUnit('target', { name = 'TEST-ONLY Boss', reaction = 2 }) __wfgWorld.setUnit('target', { name = 'TEST-ONLY Add' })" }],
  ["private auras (Retail): a /reload in a fight", { client: RETAIL_CLIENT, on: ["PlayerAuras"], reload: true }],
];

for (const [label, cell] of CELLS) {
  it(`fight matrix p: ${label} converges`, () => {
    const outside = run(cell, false);
    const inside = run(cell, true);
    expect(inside.state, "the frames, once the fight is over").toEqual(outside.state);
    expect(inside.footprint, "handlers, timers, events, drivers, movers and gates").toEqual(outside.footprint);
  });
}
