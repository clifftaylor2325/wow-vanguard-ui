// fight-matrix-h: H63 wave 5, lot h (the Calm HUD, movers, bags, the minimap and the game windows) in the TEST-ONLY
// headless client. Each cell makes one change in a fight and the same change out of one, on two clients, and asks
// that the fight's client breaks no rule (no error, no blocked call, no taint: the setup's error guard) and that,
// once the fight is over, every frame this lot places sits where and how the other client left it (it converges).

import { expect, it } from "vitest";
import { FOREVER_CLIENT, RETAIL_CLIENT, createAddon } from "../lib/lua-harness.mjs";
import { HEAVY, modulesOffLua } from "../lib/login-scope.mjs";
import { SETUP_DONE, TOOLS_ENV, WINDOWS_ENV } from "./helpers.mjs";

// TEST-ONLY game. The extra action button in its own managed container (a protected frame through the secure
// button: Interface/AddOns/Blizzard_ActionBar/Shared/ExtraAbilityContainer.xml, wow-managed.lua lays the bottom
// container out). The talking head as TalkingHeadUI.lua plays it: TALKINGHEAD_REQUESTED sets isPlaying and
// UpdateShownState does SetShown(isInEditMode or isPlaying). Edit Mode's window: its OnShow refreshes the head with
// the "Talking Head" check box ticked (EditModeManagerOverrides.lua EditModeFrameSetup -> RefreshTalkingHeadFrame),
// its OnHide clears it (EditModeTalkingHeadFrameSystemMixin:OnEditModeExit). Loss of control, the Cooldown Manager's
// rows and the damage meter (TOOLS_ENV). The character pane and the combined bag, placed by the game's own calls
// (UpdateUIPanelPositions, UpdateContainerFrameAnchors), opened by __open as ShowUIPanel does: placed, then shown.
const GAME_ENV = `${TOOLS_ENV}${WINDOWS_ENV}
  for _, name in ipairs({ "ExtraAbilityContainer", "TalkingHeadFrame", "LossOfControlFrame" }) do
    CreateFrame("Frame", name, UIParent):SetSize(120, 30) _G[name]:Hide()
  end
  CreateFrame("Button", "ExtraActionButton1", ExtraAbilityContainer, "SecureActionButtonTemplate")
  TalkingHeadFrame:SetSize(570, 155)
  if not _G.QueueStatusButton then CreateFrame("Button", "QueueStatusButton", UIParent):SetSize(32, 32) end
  TalkingHeadFrame:RegisterEvent("TALKINGHEAD_REQUESTED")
  function TalkingHeadFrame:UpdateShownState() self:SetShown(self.isInEditMode or self.isPlaying) end
  TalkingHeadFrame:SetScript("OnEvent", function(self) self.isPlaying = true self:UpdateShownState() end)
  function __play() __wfgStub.fire("TALKINGHEAD_REQUESTED") end
  local edit = CreateFrame("Frame", "EditModeManagerFrame", UIParent) edit:Hide()
  edit:SetScript("OnShow", function() TalkingHeadFrame.isInEditMode = __headBox TalkingHeadFrame:UpdateShownState() end)
  edit:SetScript("OnHide", function() TalkingHeadFrame.isInEditMode = false TalkingHeadFrame:UpdateShownState() end)
  local c = __window("CharacterFrame") c:SetSize(384, 512)
  local b = CreateFrame("Frame", "ContainerFrameCombinedBags", UIParent) b:SetSize(400, 300) b:Hide()
  function UpdateUIPanelPositions() CharacterFrame:ClearAllPoints() CharacterFrame:SetPoint("TOPLEFT", UIParent, "TOPLEFT", 16, -116) end
  function UpdateContainerFrameAnchors() local bag = ContainerFrameCombinedBags bag:ClearAllPoints() bag:SetPoint("BOTTOMRIGHT", UIParent, "BOTTOMRIGHT", -20, 40) end
  function __open(f) if f == ContainerFrameCombinedBags then UpdateContainerFrameAnchors() else UpdateUIPanelPositions() end f:Show() end
`;

// Saved places for the two game windows (as a drag saves them, Modules/WindowsMove.lua GW.SavePlace).
const MOVED = `
VanguardDB.profiles = VanguardDB.profiles or {}
VanguardDB.profiles.Default = VanguardDB.profiles.Default or {}
VanguardDB.profiles.Default.Windows = { moved = { CharacterFrame = { x = 500, y = 700 }, ContainerFrameCombinedBags = { x = 1200, y = 600 } } }`;

// The talking head set to Hidden (Combat tools).
const HEAD_HIDDEN = `
VanguardDB.profiles = VanguardDB.profiles or {}
VanguardDB.profiles.Default = VanguardDB.profiles.Default or {}
VanguardDB.profiles.Default.GameAlerts = { talkingHead = 'hide' }`;

// What this lot places, as test code reads it: each frame's parent, anchors (offsets to a tenth), scale, shown and
// alpha; every mover's frame the same way; whether the frames are unlocked, the pins paused, and the work still
// waiting for a fight to end.
const STATE = `
  local function r(v) return v and math.floor(v * 10 + 0.5) / 10 end
  local function name(f) return f and (f:GetName() or "?") or "nil" end
  local function look(f)
    local pts = {}
    for i = 1, f:GetNumPoints() do local p, rel, rp, x, y = f:GetPoint(i) pts[i] = { p, name(rel), rp, r(x), r(y) } end
    return { parent = name(f:GetParent()), points = pts, scale = r(f:GetScale()), shown = f:IsShown(), alpha = r(f:GetAlpha()) }
  end
  local out = { frames = {}, movers = {} }
  for _, n in ipairs(__frames) do if _G[n] then out.frames[n] = look(_G[n]) end end
  for _, m in ipairs(ns.MoverList()) do local f = ns.MoverFrame(m.key) if f then out.movers[m.key] = look(f) end end
  out.unlocked, out.paused, out.queued = ns.Unlocked(), ns.PinsPaused(), ns.QueuedCount()
  return out`;

// The game's frames the lot places or that share their containers.
const FRAMES = `__frames = { "TalkingHeadFrame", "LossOfControlFrame", "EssentialCooldownViewer", "UtilityCooldownViewer",
  "BuffIconCooldownViewer", "DamageMeter", "ExtraAbilityContainer", "BottomManagedFrameContainer", "CharacterFrame",
  "ContainerFrameCombinedBags", "Minimap", "MinimapCluster", "QueueStatusButton" }`;

// A client logged in with the game above: saved is appended to the saved variables, the six heavy modules are off,
// the extra action button is up. With fighting, the login (a /reload) is in a fight; before is game Lua run before it.
function client(which, saved, fighting = false, before = "") {
  const addon = createAddon({ client: which, savedVariables: SETUP_DONE + saved + modulesOffLua(HEAVY) });
  addon.eval(`${GAME_ENV}\n${FRAMES}\n__headBox = true\n${before}`);
  if (fighting) addon.eval("__wfgStub.inCombat = true");
  addon.login();
  addon.eval("ExtraAbilityContainer:Show()");
  addon.advance(0.5);
  return addon;
}

// Ends a fight (the client's order: lockdown off, then PLAYER_REGEN_ENABLED) and lets the next frames pass.
function endFight(addon) {
  addon.world.combat(false);
  addon.advance(0.5);
}

// Ends a fight on the calm client after its change, so both clients have had one.
function calmFight(addon) {
  addon.advance(0.5);
  addon.world.combat(true);
  endFight(addon);
}

// Runs a cell's change in a fight on one client and out of one on another (then a fight, so both have had one), and
// returns both states. setup runs before the fight on both; outside is the out-of-fight change when it differs;
// after runs on both once the fight is over.
function cell(which, { saved = "", setup = nothing, change, outside = change, after = nothing }) {
  const inFight = client(which, saved), calm = client(which, saved);
  for (const addon of [inFight, calm]) setup(addon);
  inFight.world.combat(true);
  change(inFight);
  inFight.advance(0.5);
  endFight(inFight);
  outside(calm);
  calmFight(calm);
  for (const addon of [inFight, calm]) after(addon);
  return [inFight.eval(STATE), calm.eval(STATE)];
}

// Runs Lua as the game would (test code is the game's).
const game = (lua) => (addon) => addon.eval(lua);

// No change (the out-of-fight side of a change the fight refuses).
function nothing() {}

// Types /vg unlock, and /vg lock.
const unlock = (addon) => addon.slash("unlock");
const lock = (addon) => addon.slash("lock");

// A smaller display: the screen changes size and the client says so, with the game laying its open panel out again.
function smallerScreen(addon) {
  addon.eval("__wfgStub.setScreen(1365, 768) UpdateUIPanelPositions()");
  addon.fire("DISPLAY_SIZE_CHANGED");
  addon.advance(0.5);
}

// The UI scale changes and the client says so.
function uiScale(addon) {
  addon.eval("UIParent:SetScale(0.8)");
  addon.fire("UI_SCALE_CHANGED");
  addon.advance(0.5);
}

// A boss encounter on the world's own units, with aura information hidden: the boss comes, the player gains an aura,
// the encounter starts, the game plays a head, the encounter ends and the boss goes.
function encounter(addon) {
  addon.world.setUnit("boss1", { name: "TEST-ONLY Boss", hp: 100, maxhp: 100, reaction: 2, level: 63 });
  addon.eval("__wfgWorld.aurasSecret = true");
  addon.world.addAura("player", { name: "TEST-ONLY Ward", duration: 10, spellId: 11426 });
  addon.fire("ENCOUNTER_START", 1, "TEST-ONLY Boss", 1, 5);
  addon.eval("__play()");
  addon.fire("ENCOUNTER_END", 1, "TEST-ONLY Boss", 1, 5, 1);
  addon.world.removeUnit("boss1");
  addon.eval("__wfgWorld.aurasSecret = false");
}

// Hidden geometry (every game frame's, "strict") while the game plays a head and lays a row out.
function hiddenGeometry(addon) {
  addon.world.secretGeometry("strict");
  addon.eval("__play() EssentialCooldownViewer:RefreshLayout()");
  addon.world.secretGeometry(null);
}

// The cells: name, the clients to run on, and the cell (setup, change, outside, after, saved).
const CELLS = [
  ["the game plays a talking head (placed on its spot)", "both", { change: game("__play()") }],
  ["the game closes a talking head that was playing", "forever", {
    setup: game("__play()"),
    change: game("TalkingHeadFrame.isPlaying = false TalkingHeadFrame:UpdateShownState()") }],
  ["the game plays a talking head that is set to Hidden", "both", { saved: HEAD_HIDDEN, change: game("__play()") }],
  ["the game hides a Cooldown Manager row", "both", { change: game("UtilityCooldownViewer:Hide()") }],
  ["the game shows a Cooldown Manager row again", "forever", { setup: game("UtilityCooldownViewer:Hide()"), change: game("UtilityCooldownViewer:Show()") }],
  ["the game lays a row out again, wider", "forever", { change: game("EssentialCooldownViewer:SetSize(472, 40) EssentialCooldownViewer:RefreshLayout()") }],
  // TEST-ONLY: a secure child makes the row protected, the case ns.PinLive's live pin waits for (ns.FrameWaits).
  ["the game lays out a row the client protects", "forever", {
    setup: game("CreateFrame('Button', nil, EssentialCooldownViewer, 'SecureActionButtonTemplate')"),
    change: game("EssentialCooldownViewer:SetSize(472, 40) EssentialCooldownViewer:RefreshLayout()") }],
  // The game re-anchors the queue eye, a plain pin's frame (QueueStatusButtonMixin:UpdateDefaultAnchor,
  // Blizzard_QueueStatusFrame/Mainline/QueueStatusFrameOverrides.lua: ClearAllPoints, then a BOTTOMLEFT point; run on
  // Minimap.OnScaleUpdated and by Edit Mode). The point it is given here is TEST-ONLY.
  ["the game moves a pinned minimap button (the queue eye)", "forever", {
    change: game("QueueStatusButton:ClearAllPoints() QueueStatusButton:SetPoint('BOTTOMLEFT', UIParent, 'BOTTOMLEFT', 0, 0)") }],
  ["loss of control shows and hides", "forever", { change: game("LossOfControlFrame:Show() LossOfControlFrame:ClearAllPoints() LossOfControlFrame:SetPoint('CENTER') LossOfControlFrame:Hide()") }],
  ["Edit Mode closes (opened before the fight)", "both", { setup: game("EditModeManagerFrame:Show()"), change: game("EditModeManagerFrame:Hide()") }],
  ["Edit Mode opens and closes, the head box unticked", "forever", { setup: game("__headBox = false"), change: game("EditModeManagerFrame:Show() EssentialCooldownViewer:ClearAllPoints() EssentialCooldownViewer:SetPoint('TOP', UIParent, 'TOP', 0, -50) EditModeManagerFrame:Hide()") }],
  ["Edit Mode open while a talking head plays, then closed", "forever", {
    setup: game("EditModeManagerFrame:Show()"),
    change: game("__play() EditModeManagerFrame:Hide()") }],
  ["Edit Mode opens in the fight (the head box ticked) and closes", "both", { change: game("EditModeManagerFrame:Show() EditModeManagerFrame:Hide()") }],
  ["Edit Mode opens in the fight (the head box ticked), the talking head set to Hidden, closed after it", "both", {
    saved: HEAD_HIDDEN, change: game("EditModeManagerFrame:Show()"), after: game("EditModeManagerFrame:Hide()") }],
  ["Edit Mode opens and closes in the fight, the talking head set to Hidden", "forever", { saved: HEAD_HIDDEN, change: game("EditModeManagerFrame:Show() EditModeManagerFrame:Hide()") }],
  ["the game hides the minimap (Toggle Minimap)", "forever", { change: game("Minimap:Hide()") }],
  ["the game hides the minimap and shows it again", "forever", { change: game("Minimap:Hide() Minimap:Show()") }],
  ["the screen size changes (a smaller display)", "both", { change: smallerScreen }],
  ["the UI scale changes", "forever", { change: uiScale }],
  ["the frames are unlocked when the fight starts", "forever", {
    setup: unlock, change: nothing, outside: lock }],
  ["unlock asked for in the fight is refused", "forever", { change: unlock, outside: nothing }],
  ["a profile picked in the fight waits for the reload", "forever", {
    saved: "\nVanguardDB.profiles = VanguardDB.profiles or {} VanguardDB.profiles.Other = { GameTools = { place = false } }",
    change: game("ns.PickProfile('Other')"), outside: nothing }],
  ["the XP bars module (live) switched off and on", "both", { change: game("ns.SetModuleEnabled('DataBars', false) ns.SetModuleEnabled('DataBars', true)") }],
  ["the XP bars module switched off", "forever", { change: game("ns.SetModuleEnabled('DataBars', false)") }],
  ["the character pane opened by the game, a saved place", "both", { saved: MOVED, change: game("__open(CharacterFrame)") }],
  ["the combined bag opened by the game, a saved place", "forever", { saved: MOVED, change: game("__open(ContainerFrameCombinedBags)") }],
  ["the character pane open, the screen size changes", "forever", {
    saved: MOVED, setup: game("__open(CharacterFrame)"),
    change: smallerScreen }],
  ["a boss encounter starts and ends, auras hidden", "forever", { change: encounter }],
  ["hidden geometry while the game plays a head and lays a row out", "both", { change: hiddenGeometry }],
];

// The clients a cell runs on.
const CLIENTS = { both: [["Forever", FOREVER_CLIENT], ["Retail", RETAIL_CLIENT]], forever: [["Forever", FOREVER_CLIENT]] };

for (const [title, clients, spec] of CELLS) {
  for (const [label, which] of CLIENTS[clients]) {
    it(`fight matrix h (${label}): ${title}: no rule broken, and it ends as out of a fight`, () => {
      const [inFight, calm] = cell(which, spec);
      expect(inFight.queued, "nothing left waiting").toBe(0);
      expect(inFight).toEqual(calm);
    });
  }
}

// A /reload in a fight: the login runs in the fight, which then ends; it ends as a login out of one (the same fight after).
for (const [label, which] of CLIENTS.both) {
  it(`fight matrix h (${label}): a /reload in a fight, the game playing a head in it: it ends as a login out of one`, () => {
    const inFight = client(which, MOVED, true), calm = client(which, MOVED);
    for (const addon of [inFight, calm]) addon.eval("__play() __open(CharacterFrame)");
    endFight(inFight);
    calm.world.combat(true);
    endFight(calm);
    expect(inFight.eval(STATE)).toEqual(calm.eval(STATE));
  });
}

// H63-5-91: a /reload in a fight while a head plays, the head set to Hidden, the extra action button up: the head the
// addon finds showing is hidden once the fight ends (hiding it in the fight would lay the bottom container out).
for (const [label, which] of CLIENTS.both) {
  it(`fight matrix h (${label}): a /reload in a fight while a Hidden talking head plays: it ends as a login out of one`, () => {
    const playing = "ExtraAbilityContainer:Show() __play()";
    const inFight = client(which, HEAD_HIDDEN, true, playing), calm = client(which, HEAD_HIDDEN, false, playing);
    expect(inFight.eval("return TalkingHeadFrame:IsShown()"), "up for the fight").toBe(true);
    endFight(inFight);
    calm.world.combat(true);
    endFight(calm);
    expect(inFight.eval(STATE)).toEqual(calm.eval(STATE));
  });
}

// H63-5-91: the game's XP bar, which no managed container holds, is still hidden at once when the game shows it in a fight.
it("fight matrix h (Forever): the game shows its XP bar in a fight: hidden at once", () => {
  const addon = client(FOREVER_CLIENT, "", false, 'CreateFrame("Frame", "StatusTrackingBarManager", UIParent)');
  addon.world.combat(true);
  addon.eval("StatusTrackingBarManager:Show()");
  expect(addon.eval("return StatusTrackingBarManager:IsShown()")).toBe(false);
  endFight(addon);
});
