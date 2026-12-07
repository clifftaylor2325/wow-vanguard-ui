// windows-all: every game window Vanguard reskins (Modules/Windows*.lua), opened once each in the TEST-ONLY
// headless client, with the skin found applied to it. The roadmap's success criterion for Phase 8 ("A harness
// check opens every window Vanguard reskins and finds the skin applied to each"). The list is read from the
// registry itself (GW.ORDER, GW.ON_DEMAND), so a window registered later is checked with no change here.

import { expect, it } from "vitest";
import { createAddon } from "../lib/lua-harness.mjs";
import { WINDOWS_ENV, loggedIn } from "./helpers.mjs";

// The groups of game windows (GW.GROUPS in Modules/Windows.lua), one login each.
const GROUPS = ["windows", "popups", "timers", "social", "town", "system", "map", "menus", "tabs", "pvp"];

// Windows whose skin deliberately paints no panel on the window itself, each with why. hooked: whether the
// window is watched at all (the quest windows are not while Vanguard's quest dialog stands in for them).
const EXCEPTIONS = {
  QuestFrame: { hooked: false, why: "Vanguard's quest dialog stands in for it, so it is never hooked" },
  GossipFrame: { hooked: false, why: "Vanguard's quest dialog stands in for it, so it is never hooked" },
  RaidFrame: { hooked: true, why: "a tab inside the friends window (which has the panel): its group boxes and buttons are dressed" },
  AddonDialog: { hooked: true, why: "a full-screen click catcher: the dialog inside it (AddonDialogBackground) gets the panel" },
  SplashFrame: { hooked: true, why: "its panel is on a child one level below, so it draws under the splash art" },
  QuestMapFrame: { hooked: true, why: "the world map's quest panel, left to Vanguard's own quest log while that is on" },
  QuestLogPopupDetailFrame: { hooked: true, why: "left to Vanguard's own quest log while that is on" },
  BattlefieldMapFrame: { hooked: true, why: "its border frame gets an edge and shadow over the map, not a panel" },
  LFGListingFrame: { hooked: true, why: "a page inside the group finder (which has the panel): its Inset is panelled" },
  LFGBrowseFrame: { hooked: true, why: "a page inside the group finder (which has the panel): its Inset is panelled" },
  LFGWhoListFrame: { hooked: true, why: "a page inside the group finder (which has the panel): its Inset is panelled" },
  PVPReadyPopup: { hooked: true, why: "it draws itself on its ReadyStatus child, which gets the panel" },
  UIWidgetTopCenterContainerFrame: { hooked: true, why: "a HUD widget box: its panel is on a backdrop of its own, shown only while it has widgets" },
  UIWidgetBelowMinimapContainerFrame: { hooked: true, why: "a HUD widget box: its panel is on a backdrop of its own, shown only while it has widgets" },
  TimerTracker: { hooked: true, why: "a full-screen holder: each countdown bar it makes gets the panel" },
  MirrorTimerContainer: { hooked: true, why: "the breath and fatigue bars' holder: each timer it holds gets the panel" },
  PvPObjectiveBannerFrame: { hooked: true, why: "a banner whose art is its animation: only its fonts change" },
  PVPRankFrame: { hooked: true, why: "a tab inside the character pane (which has the panel): its details pane is dressed" },
};

// Builds, before login, a stub window (WINDOWS_ENV's __window: a ButtonFrameTemplate-shaped frame) for every
// window of the group the client loads at login that the stub world doesn't already have, with what its skin declares
// it needs (__needs, GW.Needs); the on-demand ones
// wait for their part of the game (__lazy). __panel(f): whether Vanguard painted a texture on the frame itself.
const groupEnv = (group) => WINDOWS_ENV + `
  local GW = ns.GetModule("Windows")
  __lazy = {}
  for addon, names in pairs(GW.ON_DEMAND) do for _, n in ipairs(names) do __lazy[n] = addon end end
  for _, name in ipairs(GW.ORDER) do
    if GW.REGISTERED[name].group == "${group}" and not __lazy[name] then _G[name] = _G[name] or __window(name) __needs(name) end
  end
  function __panel(f)
    for _, r in ipairs({ f:GetRegions() }) do if r.__kind == "Texture" and r.__texture ~= "TEST-ONLY-ART" and r.__alpha ~= 0 then return true end end
    return false
  end
`;

// After login: the group's on-demand windows built and their parts of the game loaded (ADDON_LOADED), then every
// window of the group shown once.
const openAll = (group) => `
  local GW, loaded = ns.GetModule("Windows"), {}
  for _, name in ipairs(GW.ORDER) do
    local addon = __lazy[name]
    if GW.REGISTERED[name].group == "${group}" and addon and not _G[name] then __window(name) __needs(name) loaded[addon] = true end
  end
  for addon in pairs(loaded) do __wfgStub.fire("ADDON_LOADED", addon) end
  for _, name in ipairs(GW.ORDER) do
    if GW.REGISTERED[name].group == "${group}" then _G[name]:Show() end
  end
`;

// Every window of the group, by name: { hooked (the skin watches it), panel (a Vanguard texture on it, or on its
// backdrop for a window the game lays out from its parts) }.
const results = (addon, group) => addon.eval(`local GW, out = ns.GetModule("Windows"), {}
  for _, name in ipairs(GW.ORDER) do
    local f = _G[name]
    if GW.REGISTERED[name].group == "${group}" then out[name] = { hooked = ns.FrameState('vgWindow')[f] == true, panel = __panel(__panelHost(f)) } end
  end
  return out`);

// The windows whose result is not what they should show: hooked and panelled, or as their exception says.
const wrong = (got) => Object.entries(got)
  .filter(([name, r]) => (EXCEPTIONS[name] ? r.hooked !== EXCEPTIONS[name].hooked : !(r.hooked && r.panel)))
  .map(([name, r]) => `${name} ${JSON.stringify(r)}`);

it("the groups and exceptions here match the registry", () => {
  const addon = createAddon();
  expect(addon.eval("return ns.GetModule('Windows').GROUPS"), "the same groups as GW.GROUPS").toEqual(GROUPS);
  expect(addon.eval(`local GW, missing = ns.GetModule("Windows"), {}
    for _, name in ipairs({ "${Object.keys(EXCEPTIONS).join('", "')}" }) do if not GW.REGISTERED[name] then missing[#missing + 1] = name end end
    return table.concat(missing, ", ")`), "every exception is a registered window").toBe("");
});

for (const group of GROUPS) {
  it(`${group}: each window is skinned when it shows`, () => {
    const addon = loggedIn(groupEnv(group));
    addon.eval(openAll(group));
    const got = results(addon, group);
    expect(wrong(got), "windows not skinned as expected").toEqual([]);
    if (group === "tabs") expect(Object.keys(got), "the tabs group dresses the other groups' windows and registers none").toEqual([]);
    else expect(Object.keys(got).length, "the group has windows").toBeGreaterThan(0);
  });
}

// S6-1: the windows the game lays out from their own children and regions (GW.LAYOUT_WINDOWS: the popups, Edit Mode's
// windows, the report window) read every child's and region's ignoreInLayout, so a value of Vanguard's there taints
// the game's code. Each one, shown and skinned, holds nothing of Vanguard's: its panel is on a backdrop of Vanguard's
// own on UIParent, filling it.
for (const group of ["popups", "system"]) {
  it(`${group}: a window the game lays out from its parts holds nothing of Vanguard's, its panel on a backdrop of its own`, () => {
    const addon = loggedIn(groupEnv(group));
    addon.eval(openAll(group));
    const got = addon.eval(`local GW, out = ns.GetModule("Windows"), {}
      for name in pairs(GW.LAYOUT_WINDOWS) do
        local f, back = _G[name], ns.FrameState("vgBackdrop")[_G[name]]
        if GW.REGISTERED[name].group == "${group}" then
          out[name] = { __vanguardPieces(f), back:GetParent() == UIParent, back.__points.TOPLEFT.rel == f, __panel(back) }
        end
      end
      return out`);
    expect(Object.keys(got).length, "the group has such windows").toBeGreaterThan(0);
    for (const [name, r] of Object.entries(got)) expect(r, `${name}: no Vanguard piece in it; the backdrop on UIParent, filling it, painted`).toEqual([0, true, true, true]);
  });
}

// Dependency tables (GW.Needs): what a skin is written against, checked when its window is first watched.
it("every window a skin declares needs for is a registered window, and each need names parts, methods or game functions", () => {
  const addon = createAddon();
  expect(addon.eval(`local GW, odd = ns.GetModule("Windows"), {}
    for name, needs in pairs(GW.NEEDS) do
      if not GW.REGISTERED[name] then odd[#odd + 1] = name .. " (not registered)" end
      for key in pairs(needs) do if key ~= "parts" and key ~= "methods" and key ~= "game" then odd[#odd + 1] = name .. " (" .. key .. ")" end end
    end
    table.sort(odd) return table.concat(odd, ", ")`), "no typo in a window's name or a need's kind").toBe("");
});

it("a window the game reshaped keeps the game's look, said once under Left off in /vg errors and /vg report; the rest of its group is skinned", () => {
  const addon = loggedIn(groupEnv("social") + `
    ChannelFrame.ChannelRoster = nil  -- TEST-ONLY: a patch renamed the part the channels window's skin dresses
    SocialUIFrame.RefreshTabs = 1  -- TEST-ONLY: and one a value that is no method`);
  addon.eval(openAll("social"));
  addon.eval("ChannelFrame:Hide() ChannelFrame:Show()");
  const got = results(addon, "social");
  expect([got.ChannelFrame, got.SocialUIFrame], "both left as the game draws them").toEqual([{ hooked: false, panel: false }, { hooked: false, panel: false }]);
  expect(wrong(got).sort(), "every other window of the group is skinned").toEqual([`ChannelFrame ${JSON.stringify(got.ChannelFrame)}`, `SocialUIFrame ${JSON.stringify(got.SocialUIFrame)}`].sort());
  const lines = ["window ChannelFrame: skin left off, the game's window has no ChannelRoster", "window SocialUIFrame: skin left off, the game's window has no RefreshTabs()"];
  expect([addon.eval("return ns.notes"), addon.eval("return #ns.errors")], "one line each however often it shows, and no error").toEqual([lines, 0]);
  addon.eval("ns.ShowErrors = function(title, text) __shown = text end");
  addon.slash("errors");
  expect(addon.eval("return __shown"), "/vg errors opens with no error caught, the lines under Left off").toContain(`Left off this session:\n  ${lines[0]}\n  ${lines[1]}`);
  expect(addon.eval("return ns.ReportText()"), "/vg report carries them on one line").toContain(`Left off: ${lines[0]}; ${lines[1]}`);
  expect(addon.eval("return ns.GetModule('Windows').SKIPPED"), "and the module keeps what each lacks").toEqual({ ChannelFrame: "ChannelRoster", SocialUIFrame: "RefreshTabs()" });
});

it("a window whose part of the game loads later is checked then: a missing game function leaves it off, the report says none were left off before", () => {
  const addon = loggedIn(groupEnv("map"));
  expect(addon.eval("return ns.ReportText()"), "nothing left off yet").toContain("Left off: none");
  addon.eval(`local give = __needs
    function __needs(name) give(name) if name == "CalendarFrame" then CalendarFrame_SetToday = nil end end  -- TEST-ONLY: the client lacks it
    ${openAll("map")}`);
  expect([results(addon, "map").CalendarFrame, addon.eval("return ns.notes")], "the calendar keeps the game's look").toEqual([
    { hooked: false, panel: false }, ["window CalendarFrame: skin left off, the game's window has no CalendarFrame_SetToday()"]]);
});

// Interface/AddOns/Blizzard_MirrorTimer/Mainline/MirrorTimer.xml (both clients): a 206 x 32 holder of a 195 x 13 bar,
// placed by Edit Mode as a HUD bar (the container inherits EditModeTimerBarsSystemTemplate). The style guide gives
// the HUD radius 4 and the black edge.
it("H71-w-6 breath and fatigue bars: a HUD panel (4-unit corners, black edge, opaque), not a window's 8-unit", () => {
  const addon = loggedIn(WINDOWS_ENV + `for _, t in ipairs({ MirrorTimerContainer:GetChildren() }) do t:SetSize(206, 32) end`);
  addon.eval("MirrorTimerContainer:Show() MirrorTimerContainer:SetupTimer(1)");
  const out = addon.eval(`local T, t = ns.Theme, (select(1, MirrorTimerContainer:GetChildren()))
    local c = {} for _, p in ipairs({ "TOPLEFT", "TOPRIGHT", "BOTTOMLEFT", "BOTTOMRIGHT" }) do c[#c + 1] = math.floor(T.CornerAt(t, p) / T.Pixel(t) + 0.5) end
    local edge, fill
    for _, r in ipairs({ t:GetRegions() }) do
      if r.__layer == "BORDER" and r.__vertexColor and not edge then edge = r.__vertexColor end
      if r.__layer == "BACKGROUND" and r.__vertexColor and not fill then fill = r.__vertexColor[4] end
    end
    return { c, edge, fill, t.Border.__alpha }`);
  const black = addon.eval('return { ns.Theme.RGB("edge") }');
  expect(out, "control corners (4 units: the 6 px arc at the harness scale), the black edge, an opaque fill, the game's frame art faded").toEqual([[6, 6, 6, 6], black, 1, 0]);
});
