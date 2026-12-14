// bars: Vanguard's real Lua in the TEST-ONLY headless client (scripts/lib/lua-harness.mjs).

import { expect, it } from "vitest";
import { RETAIL_CLIENT, createAddon } from "../lib/lua-harness.mjs";
import { ACTIONS_ENV, SETUP_DONE, UNITS_ENV, bars, button, chatHas, expectErrors, key, loggedIn, overlaps, pageBar1, px, setCombat } from "./helpers.mjs";

it("action bars", () => {
  const addon = loggedIn(ACTIONS_ENV);
  const bars = addon.eval("local out = {} for n = 1, 8 do out[n] = _G['Vanguard_Bar' .. n] ~= nil end return out");
  expect(JSON.stringify(bars) === JSON.stringify([true, true, true, false, false, false, false, false]), "bars 1-3 on by default; the right-edge bars 4-5 and bars 6-8 off").toBeTruthy();
  const b1 = button(addon, 1, 1);
  expect(b1.type === "action" && b1.action === 1 && b1.icon === "TEST-ONLY-A", "bar 1 button 1 is secure action slot 1 with its icon").toBeTruthy();
  expect(b1.hotkey === "1" && b1.checked === true, "hotkey text; the current action is checked").toBeTruthy();
  const b2 = button(addon, 1, 2);
  expect(b2.hotkey === "S2" && b2.count === "5", "SHIFT-2 shows as S2; counts above 1 show").toBeTruthy();
  expect(b2.color[2] === 1 && b2.color[0] === 0.4, "out of power tints blue").toBeTruthy();
  const b3 = button(addon, 1, 3);
  expect(b3.color[0] === 0.4 && b3.color[2] === 0.4, "unusable dims gray").toBeTruthy();
  expect(b3.cooldown, "a secret cooldown is never handed to SetCooldown, which refuses the addon's secrets: no sweep").toBeUndefined();
  expect(button(addon, 1, 4).shown === false, "an empty slot hides its icon").toBeTruthy();
  expect(button(addon, 2, 1).action === 61 && button(addon, 2, 1).hotkey === "CM4", "bar 2 is slots 61-72 on MULTIACTIONBAR1; CTRL-BUTTON4 shows CM4").toBeTruthy();
  const o = addon.eval("return __overrides");
  expect(o["1"] === "Vanguard_Bar1Button1:Keybind" && o["SHIFT-2"] === "Vanguard_Bar1Button2:Keybind", "default bindings click the Vanguard buttons").toBeTruthy();
  expect(o["CTRL-BUTTON4"] === "Vanguard_Bar2Button1:Keybind", "bar 2 bindings too").toBeTruthy();
  expect(/\[vehicleui\]/.test(addon.eval("return Vanguard_Bar1.__states.page")), "bar 1 has a secure page driver").toBeTruthy();
  expect(addon.eval("return Vanguard_Bar2.__states.page") === null, "other bars don't page").toBeTruthy();
  expect(addon.eval("return MainMenuBar:GetParent():IsShown()") === false, "the default main bar is hidden").toBeTruthy();
  const movers = addon.eval("local out = {} for _, m in ipairs(ns.MoverList()) do out[#out + 1] = m.key end return out");
  expect(["bar1", "bar2", "bar3"].every((k) => movers.includes(k)), "every bar is movable").toBeTruthy();
});

// TEST-ONLY: the action bars' client with the game's vehicle bar (Blizzard_OverrideActionBar's OverrideActionBar).
const VEHICLE_ENV = `${ACTIONS_ENV}\nOverrideActionBar = CreateFrame("Frame", "OverrideActionBar", UIParent)`;
// Whether the game's vehicle bar sits on the hidden frame the main bar was put on.
const vehicleBarHidden = (addon) => addon.eval("return OverrideActionBar:GetParent() == MainMenuBar:GetParent() and not OverrideActionBar:GetParent():IsShown()");

it("the game's vehicle bar is hidden with its other bars while bar 1 and Vanguard's exit button stand in for it", () => {
  expect(vehicleBarHidden(loggedIn(VEHICLE_ENV))).toBe(true);
});

it("the game's vehicle bar stays when Vanguard's exit button is off or bar 1 is off, so a vehicle keeps its abilities and a way out", () => {
  const noExit = loggedIn(VEHICLE_ENV, { savedVariables: "VanguardDB.profiles = { Default = { SpecialBars = { vehicleExit = false } } }" });
  const noBar1 = loggedIn(VEHICLE_ENV, { savedVariables: "VanguardDB.profiles = { Default = { ActionBars = { bars = { [1] = { enabled = false } } } } }" });
  expect([noExit, noBar1].map((a) => a.eval("return MainMenuBar:GetParent() ~= UIParent")), "the game's main bar is still hidden").toEqual([true, true]);
  expect([vehicleBarHidden(noExit), vehicleBarHidden(noBar1), noExit.eval("return OverrideActionBar:GetParent() == UIParent")], "its vehicle bar is left where the game put it").toEqual([false, false, true]);
});

// Each action bar's default y offset (bottom-center stack), bars 1-8; null when off or not stacked.
const stackY = (addon) => addon.eval(`local out = {}
  for n = 1, 8 do
    local point, _, _, y = ns.MoverPoint("bar" .. n)
    out[n] = point == "BOTTOM" and y or false
  end
  return out`);
// The stack tests' client on a 768-tall screen, where one UI unit is one screen pixel, so the bars' heights
// (rounded to whole pixels) and the stack's offsets are the whole numbers below.
const STACK_ENV = ACTIONS_ENV + " __wfgStub.setScreen(1366, 768)";

it("reagent and item counts show even at 0 and 1", () => {
  const addon = loggedIn(ACTIONS_ENV + `
    __actions[1].count = 0 __actions[1].reagent = true
    __actions[2].count = 1 __actions[2].stack = true
    __actions[3].count = 1
    __actions[4] = { tex = "TEST-ONLY-D", count = 0, usable = true, reagent = { __secret = true } }
    IsConsumableAction = function(slot) return (__actions[slot] or {}).reagent end
    IsStackableAction = function(slot) return (__actions[slot] or {}).stack == true end`);
  // The count text on bar 1's button n.
  const count = (n) => addon.eval(`return Vanguard_Bar1Button${n}.count:GetText()`);
  expect(count(1), "a spell out of its reagent shows 0").toBe("0");
  expect(count(2), "the last potion shows 1").toBe("1");
  expect(count(3), "a plain action with one charge shows nothing").toBe("");
  expect(count(4), "a hidden answer counts as not used up").toBe("");
});

it("counts show on a client without the deprecated GetActionCount (C_ActionBar.GetActionUseCount)", () => {
  const addon = loggedIn(ACTIONS_ENV + "GetActionCount = nil C_ActionBar.GetActionUseCount = function(slot) return (__actions[slot] or {}).count or 0 end");
  expect([button(addon, 1, 2).count, button(addon, 1, 1).count], "a stack of 5 shows 5; nothing to count shows nothing").toEqual(["5", ""]);
});

it("action bars stack with bar 1 on top", () => {
  const addon = loggedIn(STACK_ENV);
  expect(JSON.stringify(stackY(addon)) === JSON.stringify([100, 62, 24, false, false, false, false, false]), `bar 3 at the bottom, bar 1 on top, no gap between the rows (got ${JSON.stringify(stackY(addon))})`).toBeTruthy();
  const six = loggedIn(STACK_ENV, { savedVariables: "VanguardDB = { profiles = { Default = { ActionBars = { bars = { [6] = { enabled = true } } } } } }" });
  const y6 = stackY(six);
  expect(y6[5] === 24 && y6[2] === 62 && y6[0] === 138, `turning on bar 6 puts it underneath; bar 1 stays on top (got ${JSON.stringify(y6)})`).toBeTruthy();
  const half = loggedIn(STACK_ENV, { savedVariables: "VanguardDB = { profiles = { Default = { positions = { bar2 = { scale = 0.5 } } } } }" });
  expect([stackY(half).slice(0, 3), half.eval("return Vanguard_Bar2:GetScale()")], "a bar you scaled to half takes half a row of the stack: bar 1 comes down onto it").toEqual([[81, 62, 24], 0.5]);
});

it("action bar stack follows button size and rows", () => {
  const big = loggedIn(STACK_ENV, { savedVariables: "VanguardDB = { profiles = { Default = { ActionBars = { size = 44 } } } }" });
  expect(JSON.stringify(stackY(big).slice(0, 3)) === JSON.stringify([112, 68, 24]), "bigger buttons stack without overlapping").toBeTruthy();
  const two = loggedIn(STACK_ENV, { savedVariables: "VanguardDB = { profiles = { Default = { ActionBars = { bars = { [3] = { perRow = 6 } } } } } }" });
  expect(JSON.stringify(stackY(two).slice(0, 3)) === JSON.stringify([140, 102, 24]), "a two-row bar pushes the bars above it up by its height").toBeTruthy();
});

it("a moved action bar keeps its spot until reset", () => {
  const moved = loggedIn(STACK_ENV, { savedVariables: 'VanguardDB = { profiles = { Default = { positions = { bar1 = { point = "BOTTOM", relPoint = "BOTTOM", x = 0, y = 40 } } } } }' });
  expect(stackY(moved)[0] === 40, "a position you saved wins").toBeTruthy();
  moved.slash("reset all");
  expect(stackY(moved)[0] === 100, "/vg reset all puts bar 1 back on top").toBeTruthy();
});

it("the bottom stack follows per-bar size and rows, live", () => {
  const addon = loggedIn(STACK_ENV, { savedVariables: "VanguardDB = { profiles = { Default = { ActionBars = { bars = { [2] = { size = 48 } } } } } }" });
  expect(JSON.stringify(stackY(addon).slice(0, 3)) === JSON.stringify([110, 62, 24]), `a bar's own button size sets its row height (got ${JSON.stringify(stackY(addon))})`).toBeTruthy();
  // Bar n's frame: its bottom offset on screen.
  const frameY = (n) => addon.eval(`return Vanguard_Bar${n}.__points.BOTTOM.y`);
  addon.eval('local AB = ns.GetModule("ActionBars") AB.settings.bars[3].perRow = 6 AB.SettingChanged(3, "perRow")');
  expect(JSON.stringify(stackY(addon).slice(0, 3)) === JSON.stringify([150, 102, 24]) && frameY(1) === 150 && frameY(2) === 102, "changing a bar's buttons per row re-stacks at once: bar 1 stays on top, nothing overlaps").toBeTruthy();
  setCombat(addon, true);
  addon.eval('local AB = ns.GetModule("ActionBars") AB.settings.bars[3].size = 48 AB.SettingChanged(3, "size")');
  expect(frameY(1) === 150, "in combat the stack waits (secure frames don't move)").toBeTruthy();
  setCombat(addon, false);
  expect(frameY(2) === 122 && frameY(1) === 170, "and re-stacks when combat ends").toBeTruthy();
  addon.eval('ns.SetMoverPoint("bar1", "BOTTOM", "BOTTOM", 0, 300) ns.Unlock() local AB = ns.GetModule("ActionBars") AB.settings.bars[3].perRow = 12 AB.SettingChanged(3, "perRow") ns.SetMoverDefault("TEST-ONLY missing", { "CENTER", "CENTER", 0, 0 })');
  expect(frameY(1) === 300 && frameY(2) === 72, "a bar you dragged keeps its spot; the others re-stack (with unlock mode on)").toBeTruthy();
  addon.eval("ns.Lock()");
  addon.eval('ns.SetMoverScale("bar3", 0.5)');
  addon.update(0.1);
  expect([frameY(2), frameY(1)], "scaling bar 3 to half pulls bar 2 down onto it once the pixel sizes are rounded again; the dragged bar 1 stays").toEqual([48, 300]);
});

it("the bars touch at a UI scale where a button rounds up to a whole pixel (the 1440p preset), and re-stack when the scale changes", () => {
  const addon = loggedIn(ACTIONS_ENV + " __wfgStub.setScreen(2560, 1440) UIParent:SetScale(0.7)");
  // Bar n's bottom and top edges in UIParent's units (TEST-ONLY reads), and the seam between bar n and the bar under it.
  const edges = (n) => addon.eval(`local b = Vanguard_Bar${n} return { b:GetBottom(), b:GetTop() }`);
  const seam = (n) => edges(n)[0] - edges(n + 1)[1];
  const pixel = 768 / 1440 / 0.7;
  expect(addon.eval("return UIParent:GetScale()"), "the preset's scale holds").toBe(0.7);
  expect(edges(3)[1] - edges(3)[0], "bar 3 is 50 whole pixels tall: 38 units rounds up at this scale").toBeCloseTo(50 * pixel, 9);
  expect([seam(2), seam(1)], "bars 2 and 1 start exactly where the bar under each ends: no overlap, no gap").toEqual([expect.closeTo(0, 9), expect.closeTo(0, 9)]);
  addon.eval("UIParent:SetScale(1)");
  addon.fire("UI_SCALE_CHANGED");
  addon.update(0.1);
  expect(edges(3)[1] - edges(3)[0], "at scale 1 a bar is 71 pixels tall: 38 units rounds down").toBeCloseTo(71 * (768 / 1440), 9);
  expect([seam(2), seam(1)], "the stack follows the bars' new heights").toEqual([expect.closeTo(0, 9), expect.closeTo(0, 9)]);
});

it("action bar paging and events", () => {
  const addon = loggedIn(ACTIONS_ENV);
  // Run the secure page snippet the way the client would, with a minimal restricted env.
  addon.eval(`
    local bar = Vanguard_Bar1
    local snippet = assert(loadstring and loadstring(ns.GetModule("ActionBars").ON_PAGE) or load(ns.GetModule("ActionBars").ON_PAGE, "page", "t", setmetatable({}, { __index = _G })))
    local kids = {}
    for _, w in ipairs(__wfgStub.frames) do if w.__parent == bar then kids[#kids + 1] = w end end
    local env = { self = { SetAttribute = function() end, GetChildren = function() return unpack(kids) end, GetFrameRef = function() end }, newstate = 7, ipairs = ipairs, newtable = function(...) return { ... } end, HasAction = C_ActionBar.HasAction }
    if setfenv then setfenv(snippet, env) else snippet = load(ns.GetModule("ActionBars").ON_PAGE, "page", "t", env) end
    snippet()`);
  const paged = button(addon, 1, 1);
  expect(paged.action === 73 && paged.icon === "TEST-ONLY-PAGE7", "page 7 re-points button 1 to slot 73 and it refreshes").toBeTruthy();
  addon.eval('__actions[61] = { tex = "TEST-ONLY-NEW", count = 0, usable = true }');
  addon.fire("ACTIONBAR_SLOT_CHANGED", 61);
  expect(button(addon, 2, 1).icon === "TEST-ONLY-NEW", "ACTIONBAR_SLOT_CHANGED refreshes that slot").toBeTruthy();
  addon.eval('__binds.ACTIONBUTTON3 = { "Q" }');
  addon.eval("__wfgStub.inCombat = true");
  addon.fire("UPDATE_BINDINGS");
  expect(addon.eval("return __overrides.Q") === null, "binding changes wait for combat to end").toBeTruthy();
  addon.eval("__wfgStub.inCombat = false");
  addon.fire("PLAYER_REGEN_ENABLED");
  expect(addon.eval("return __overrides.Q") === "Vanguard_Bar1Button3:Keybind" && button(addon, 1, 3).hotkey === "Q", "then they apply").toBeTruthy();
});

it("action bar dragging", () => {
  const addon = loggedIn(ACTIONS_ENV);
  // Starts a drag on bar 1 button 2; returns the slot picked up, if any.
  const drag = () => addon.eval("local b = Vanguard_Bar1Button2; b:GetScript('OnDragStart')(b); return __picked");
  expect(drag() === null, "locked buttons don't drag without Shift").toBeTruthy();
  addon.eval("IsShiftKeyDown = function() return true end");
  expect(drag() === 2, "Shift-drag picks the action up").toBeTruthy();
  addon.eval("PickupAction = function(slot, copy) __picked, __copy = slot, copy end IsAnyIconSelectorPopupFrameShown = function() return true end");
  expect([drag(), addon.eval("return __copy")], "with a macro's icon picker open, the drag only copies the action, as the game's buttons do").toEqual([2, true]);
  addon.eval("local b = Vanguard_Bar2Button5; b:GetScript('OnReceiveDrag')(b)");
  expect(addon.eval("return __placed") === 65, "dropping onto a button places the action in its slot").toBeTruthy();
});
it("action bar dragging waits out a fight: no pick-up and no drop in combat", () => {
  const addon = loggedIn(ACTIONS_ENV + "IsShiftKeyDown = function() return true end");
  setCombat(addon, true);
  addon.eval("local b = Vanguard_Bar1Button2 b:GetScript('OnDragStart')(b) b = Vanguard_Bar2Button5 b:GetScript('OnReceiveDrag')(b)");
  expect(addon.eval("return { __picked or false, __placed or false }"), "neither call reaches the client").toEqual([false, false]);
  setCombat(addon, false);
  addon.eval("local b = Vanguard_Bar1Button2 b:GetScript('OnDragStart')(b)");
  expect(addon.eval("return __picked"), "after the fight, the drag works").toBe(2);
});
it("a client with cooldown duration objects never hands the numbers to SetCooldown", () => {
  expectErrors("bar cooldown: TEST-ONLY refused");
  const addon = loggedIn(ACTIONS_ENV);
  addon.eval(`GetActionCooldownDuration = function() return nil end GetActionCooldown = function() return 5, 2 end
    local cd = Vanguard_Bar1Button1.cooldown cd.__cooldown = { 1, 1 } cd.SetCooldown = function() __numbers = true end`);
  addon.fire("ACTIONBAR_UPDATE_COOLDOWN");
  addon.update(0);
  expect(addon.eval("return { __numbers or false, Vanguard_Bar1Button1.cooldown.__cooldown == nil }"), "no duration object: the sweep is cleared, the numbers unused").toEqual([false, true]);
  addon.eval(`GetActionCooldownDuration = function() return { __duration = true } end
    Vanguard_Bar1Button1.cooldown.SetCooldownFromDurationObject = function() error("TEST-ONLY refused", 0) end`);
  addon.clearChat();
  addon.fire("ACTIONBAR_UPDATE_COOLDOWN");
  addon.update(0);
  expect([addon.eval("return ns.errors[#ns.errors].text"), chatHas(addon, /bar cooldown/)], "a refused object is kept for /vg errors, not printed").toEqual(["bar cooldown: TEST-ONLY refused", false]);
});

// TEST-ONLY: runs the setter of bar n's row `label` on the action bar options page,
// as its control would, with a Lua value; false when there is no such row. The setter is the
// row's last function (a row may end with its default after it).
const setBarOption = (addon, n, label, lua) => addon.eval(`
  local page, card
  for _, p in ipairs(ns.Options.PAGES) do if p.key == "actionbars" then page = p end end
  for _, row in ipairs(page.rows()) do
    if row[1] == "header" then card = row[2] end
    if card and card:match("^Bar ${n}") and row[2] == ${JSON.stringify(label)} then
      local i = #row
      while type(row[i]) ~= "function" do i = i - 1 end
      row[i](${lua}) return true
    end
  end
  return false`);

// TEST-ONLY: what the getter of bar n's row `label` on the action bar options page says (the function
// just before its setter).
const getBarOption = (addon, n, label) => addon.eval(`
  local page, card
  for _, p in ipairs(ns.Options.PAGES) do if p.key == "actionbars" then page = p end end
  for _, row in ipairs(page.rows()) do
    if row[1] == "header" then card = row[2] end
    if card and card:match("^Bar ${n}") and row[2] == ${JSON.stringify(label)} then
      local i = #row
      while type(row[i]) ~= "function" do i = i - 1 end
      return row[i - 1]()
    end
  end`);

// Bar 2's secure visibility driver (without the pet battle clause a retail bar's begins with; `raw` keeps it),
// alpha, whether it takes the mouse, and whether clicks land on it.
const barVis = (addon, n = 2) => addon.eval(`local bar = Vanguard_Bar${n}
  local raw = bar.__states.visibility
  return { driver = raw:gsub("^%[petbattle%] hide; ", ""), raw = raw, alpha = bar:GetAlpha(), mouse = bar.__mouse, click = bar:IsMouseClickEnabled() }`);

// Bar 1 pages to a vehicle, possess or override bar and holds the only buttons for it (Modules/ActionBars.lua
// AB.BuildPageDriver), so every visibility choice but Always and Hidden shows it there. The macro conditions are
// the client's (game-only: no "[vehicleui]" string exists in Blizzard's source), so this checks the compiled text.
it("H53-2 action bar 1 wakes in a vehicle, a possess or an override bar on any visibility but Hidden; other bars keep their choice", () => {
  const addon = loggedIn(ACTIONS_ENV);
  const wake = "[vehicleui][possessbar][overridebar] show; ";
  // Bar n's secure visibility driver and its alpha state, without the pet battle clause.
  const states = (n) => addon.eval(`local s = Vanguard_Bar${n}.__states return { (s.visibility:gsub("^%[petbattle%] hide; ", "")), s.vgvis }`);
  const modes = { always: ["show", "show"], combat: [wake + "[combat] show; hide", wake + "[combat] show; hide"], hidden: ["hide", "hide"], mouseover: ["show", wake + "fade"] };
  for (const [mode, expected] of Object.entries(modes)) {
    setBarOption(addon, 1, "Visibility", JSON.stringify(mode));
    expect(states(1), `bar 1 on ${mode}`).toEqual(expected);
  }
  setBarOption(addon, 1, "Visibility", '"combat"');
  setBarOption(addon, 2, "Visibility", '"combat"');
  expect(states(2), "bar 2 on In combat has no wake clause").toEqual(["[combat] show; hide", "[combat] show; hide"]);
  addon.eval('VanguardDB.profiles.Default.ActionBars.bars[1].visibility = "custom" VanguardDB.profiles.Default.ActionBars.bars[1].showWhen = { group = true } ns.GetModule("ActionBars").ApplyVisibility(1)');
  expect(states(1), "a checklist without Vehicle wakes too").toEqual([wake + "[group] show; hide", wake + "[group] show; hide"]);
});

it("action bar visibility: each mode's state driver and mouseover alpha", () => {
  const addon = loggedIn(ACTIONS_ENV);
  const start = barVis(addon);
  expect(start.driver === "show" && start.alpha === 1 && start.mouse === false && start.click === false, "a bar shown always: driver show, full alpha, doesn't take the mouse").toBeTruthy();
  const modes = { mouseover: "show", combat: "[combat] show; hide", hidden: "hide", always: "show" };
  for (const [mode, driver] of Object.entries(modes)) {
    expect(setBarOption(addon, 2, "Visibility", JSON.stringify(mode)), `the Visibility row sets ${mode}`).toBeTruthy();
    expect(barVis(addon).driver === driver, `${mode} registers the secure state driver "${driver}" (got ${barVis(addon).driver})`).toBeTruthy();
  }
  setBarOption(addon, 2, "Visibility", '"mouseover"');
  expect(barVis(addon).alpha === 0 && barVis(addon).mouse === true, "a mouseover bar starts faded out and takes the mouse").toBeTruthy();
  // The motion-only idiom of Blizzard_UIWidgets/Blizzard_UIWidgetTemplateBase.lua UIWidgetTemplateTooltipFrameMixin:SetMouse
  // (/home/user/blizz/{forever,live}/Interface/AddOns): EnableMouse, then SetMouseClickEnabled(false).
  expect(barVis(addon).click, "but takes no clicks, so clicks over its empty slots reach the world").toBe(false);
  // TEST-ONLY: count every Show, Hide and SetShown on bar 2 from here on.
  addon.eval("__shows = 0 local bar = Vanguard_Bar2 bar.Show = function() __shows = __shows + 1 end bar.Hide = bar.Show bar.SetShown = bar.Show");
  setCombat(addon, true);
  addon.eval("local b = Vanguard_Bar2Button3 b:GetScript('OnEnter')(b)");
  expect(barVis(addon).alpha === 1, "hovering a button fades the bar in, in combat too").toBeTruthy();
  addon.eval("Vanguard_Bar2.__mouseOver = true local b = Vanguard_Bar2Button3 b:GetScript('OnLeave')(b)");
  expect(barVis(addon).alpha === 1, "moving off a button while still over the bar keeps it shown").toBeTruthy();
  addon.eval("Vanguard_Bar2.__mouseOver = false local bar = Vanguard_Bar2 bar:GetScript('OnLeave')(bar)");
  expect(barVis(addon).alpha === 0, "leaving the bar fades it out").toBeTruthy();
  addon.eval("local bar = Vanguard_Bar2 bar:GetScript('OnEnter')(bar)");
  expect(barVis(addon).alpha === 1 && addon.eval("return __shows") === 0, "mouseover only changes alpha: never Show, Hide or SetShown").toBeTruthy();
  setBarOption(addon, 2, "Visibility", '"combat"');
  expect(barVis(addon).driver === "show", "a visibility change made in combat waits").toBeTruthy();
  setCombat(addon, false);
  expect(barVis(addon).driver === "[combat] show; hide", "and applies when combat ends").toBeTruthy();
  addon.eval('VanguardDB.profiles.Default.ActionBars.bars[2].visibility = "TEST-ONLY-unknown" ns.GetModule("ActionBars").ApplyVisibility(2)');
  expect(barVis(addon).driver === "show" && barVis(addon).alpha === 1, "an unknown visibility counts as Always").toBeTruthy();
});

it("action bar empty slots hide until the grid shows", () => {
  const addon = loggedIn(ACTIONS_ENV + '__actions[5] = { tex = { __secret = true }, count = 0, usable = true }');
  // Button i of bar n's alpha.
  const alpha = (n, i) => addon.eval(`return Vanguard_Bar${n}Button${i}:GetAlpha()`);
  expect(alpha(1, 1) === 1 && alpha(1, 4) === 0 && alpha(2, 2) === 0, "buttons with an action show; empty slots are invisible (no empty squares at level 1)").toBeTruthy();
  expect(alpha(1, 5) === 1, "a secret icon counts as an action").toBeTruthy();
  addon.fire("ACTIONBAR_SHOWGRID");
  expect(alpha(1, 4) === 1 && alpha(2, 2) === 1, "picking up a spell or item (ACTIONBAR_SHOWGRID) shows the empty slots").toBeTruthy();
  addon.eval('__actions[4] = { tex = "TEST-ONLY-DROPPED", count = 0, usable = true }');
  addon.fire("ACTIONBAR_SLOT_CHANGED", 4);
  addon.fire("ACTIONBAR_HIDEGRID");
  expect(alpha(1, 4) === 1 && alpha(1, 6) === 0 && alpha(2, 2) === 0, "dropping it (ACTIONBAR_HIDEGRID) hides the empty slots again; the filled one stays").toBeTruthy();
  setCombat(addon, true);
  addon.eval("Vanguard_Bar1Button2:SetAttribute('action', 74)");
  expect(alpha(1, 2) === 0, "a slot that turns empty when bar 1 pages in combat hides at once (alpha, no waiting)").toBeTruthy();
});

it("the right-edge bars start off and show on mouseover when turned on", () => {
  const addon = loggedIn(ACTIONS_ENV);
  const s = addon.eval("local b = VanguardDB.profiles.Default.ActionBars.bars return { b[4].enabled, b[5].enabled, b[4].visibility, b[5].visibility }");
  expect(s[0] === false && s[1] === false && addon.eval("return Vanguard_Bar4 == nil and Vanguard_Bar5 == nil") === true, "bars 4 and 5 start off; nothing is built for them").toBeTruthy();
  expect(s[2] === "mouseover" && s[3] === "mouseover" && getBarOption(addon, 4, "Visibility") === "mouseover", "and are set to On mouseover for when they are turned on").toBeTruthy();
  const titles = addon.eval('local out = {} for _, p in ipairs(ns.Options.PAGES) do if p.key == "actionbars" then for _, r in ipairs(p.rows()) do if r[1] == "header" then out[#out + 1] = r[2] end end end end return out');
  expect(titles.includes("Bar 4, right edge") && titles.includes("Bar 5, right edge") && titles.includes("Bar 1"), `each bar has its own card; the right-edge ones say so (got ${titles})`).toBeTruthy();
  expect(setBarOption(addon, 4, "Show bar 4", "true") && addon.eval("return VanguardDB.profiles.Default.ActionBars.bars[4].enabled") === true, "Show bar 4 turns it on (after a reload)").toBeTruthy();
  const saved4 = addon.eval("local b = VanguardDB.profiles.Default.ActionBars.bars[4] return { b.enabled, b.visibility, b.buttons, b.perRow }");
  expect(JSON.stringify(saved4) === JSON.stringify([true, "mouseover", 12, 1]), `a fresh enable is saved with On mouseover (got ${JSON.stringify(saved4)})`).toBeTruthy();
  const on = loggedIn(ACTIONS_ENV, { savedVariables: 'VanguardDB = { profiles = { Default = { ActionBars = { bars = { [4] = { enabled = true, visibility = "mouseover", buttons = 12, perRow = 1 } } } } } }' });
  const bar4 = barVis(on, 4);
  expect(bar4.driver === "show" && bar4.alpha === 0 && bar4.mouse === true && bar4.click === false, "turned on, bar 4 is faded out until the mouse is over it, and takes no clicks").toBeTruthy();
  const second = on.eval("local _, _, _, x, y = Vanguard_Bar4Button2:GetPoint(1) return { x, y }");
  expect(second, "one button per row, as before (38 + 2 apart, each in whole screen pixels)").toEqual([0, -(px(on, 38) + px(on, 2))]);
});

it("hotkey short names: modifiers, then the key by its whole name, so no key is named inside another", () => {
  const addon = loggedIn();
  const keys = { "SHIFT-1": "S1", "ALT-CTRL-SHIFT-Q": "ACSQ", BACKSPACE: "Bs", "SHIFT-BACKSPACE": "SBs", SPACE: "Sp", NUMPADPLUS: "N+", NUMPADMINUS: "N-",
    NUMPADMULTIPLY: "N*", NUMPADDIVIDE: "N/", NUMPADDECIMAL: "N.", NUMPAD1: "N1", BUTTON4: "M4", "CTRL-BUTTON4": "CM4", "META-4": "Cmd4",
    MOUSEWHEELUP: "WU", "SHIFT-MOUSEWHEELDOWN": "SWD", MINUS: "MINUS", "SHIFT-MINUS": "SMINUS", F12: "F12",
    PAGEUP: "PU", PAGEDOWN: "PD", INSERT: "Ins", DELETE: "Del", HOME: "Hm", END: "End", "SHIFT-END": "SEnd", CAPSLOCK: "Cap" };
  const names = Object.keys(keys);
  const got = addon.eval(`local AB, out = ns.GetModule("ActionBars"), {} for i, k in ipairs({ ${names.map((k) => JSON.stringify(k)).join(", ")} }) do out[i] = AB.ShortKey(k) end out[#out + 1] = AB.ShortKey(nil) return out`);
  expect(got, "each key's label, and nothing for no key").toEqual([...Object.values(keys), ""]);
});

// TEST-ONLY profile saved before bars had a visibility setting: bar 4 was on
// (the old default), bar 5 had been turned off.
const OLD_BARS_PROFILE = `VanguardDB = { profiles = { Default = { ActionBars = { size = 36, spacing = 4, bars = {
  { enabled = true, buttons = 12, perRow = 12 }, { enabled = true, buttons = 12, perRow = 12 }, { enabled = true, buttons = 12, perRow = 12 },
  { enabled = true, buttons = 12, perRow = 1 }, { enabled = false, buttons = 12, perRow = 1 },
  { enabled = false, buttons = 12, perRow = 12 }, { enabled = false, buttons = 12, perRow = 12 }, { enabled = false, buttons = 12, perRow = 12 } } } } } }`;

it("an old profile keeps its right-edge bar on Always; a fresh enable gets On mouseover", () => {
  const old = loggedIn(ACTIONS_ENV, { savedVariables: OLD_BARS_PROFILE });
  const bar4 = barVis(old, 4);
  expect(bar4.driver === "show" && bar4.alpha === 1 && bar4.mouse === false, "bar 4, already on in the old profile, still shows always").toBeTruthy();
  expect(getBarOption(old, 4, "Visibility") === "always" && getBarOption(old, 2, "Visibility") === "always", "its Visibility reads Always; so do the other bars").toBeTruthy();
  expect(getBarOption(old, 5, "Visibility") === "mouseover", "bar 5, off in the old profile, is set to On mouseover for when it is turned on").toBeTruthy();
  setBarOption(old, 5, "Show bar 5", "true");
  // Each read goes through ns.Settings, so the upgrade runs again on what is now saved.
  const saved5 = old.eval("local b = VanguardDB.profiles.Default.ActionBars.bars[5] return { b.enabled, b.visibility }");
  expect(saved5[0] === true && saved5[1] === "mouseover" && getBarOption(old, 5, "Visibility") === "mouseover", "turning bar 5 on fresh saves On mouseover, and the upgrade leaves it (it has a saved visibility)").toBeTruthy();
  expect(getBarOption(old, 4, "Visibility") === "always", "bar 4 stays Always").toBeTruthy();
  // A new profile's fresh enable is checked in "the right-edge bars start off and show on mouseover when turned on".
});

// ACTIONS_ENV's three bars of twelve buttons hold three actions: the other 33 slots are empty.
const EMPTY_SLOTS = 33;

it("In combat bars show during a drag out of combat; a drag that starts in combat leaves secure visibility alone", () => {
  const addon = loggedIn(ACTIONS_ENV);
  setBarOption(addon, 2, "Visibility", '"combat"');
  // TEST-ONLY: count every state driver registration from here on.
  addon.eval("__regs = 0 local register = RegisterStateDriver RegisterStateDriver = function(...) __regs = __regs + 1 return register(...) end");
  addon.fire("ACTIONBAR_SHOWGRID");
  expect(barVis(addon).driver === "show" && barVis(addon, 3).driver === "show", "picking up a spell out of combat shows the In combat bar").toBeTruthy();
  expect(addon.eval("return __regs") === 1, "only the In combat bar's driver changes").toBeTruthy();
  addon.fire("ACTIONBAR_HIDEGRID");
  expect(barVis(addon).driver === "[combat] show; hide", "dropping it restores the bar's own driver").toBeTruthy();
  addon.eval("__regs = 0");
  setCombat(addon, true);
  addon.fire("ACTIONBAR_SHOWGRID");
  addon.fire("ACTIONBAR_HIDEGRID");
  expect(addon.eval("return __regs") === 0 && addon.eval("return ns.QueuedCount()") === EMPTY_SLOTS, "a drag that starts in combat changes no driver and queues only the empty slots' mouse, one entry each").toBeTruthy();
  setCombat(addon, false);
  expect(addon.eval("return __regs") === 0 && barVis(addon).driver === "[combat] show; hide", "not even after combat ends").toBeTruthy();
  addon.fire("ACTIONBAR_SHOWGRID");
  setCombat(addon, true);
  addon.fire("ACTIONBAR_HIDEGRID");
  expect(barVis(addon).driver === "show" && addon.eval("return ns.QueuedCount()") === EMPTY_SLOTS + 1, "a drag that ends after combat starts restores the driver once combat ends (and the empty slots' mouse)").toBeTruthy();
  setCombat(addon, false);
  expect(barVis(addon).driver === "[combat] show; hide", "and then it does").toBeTruthy();
});

it("mouseover bars are revealed during a drag and restored after", () => {
  const addon = loggedIn(ACTIONS_ENV);
  setBarOption(addon, 2, "Visibility", '"mouseover"');
  // TEST-ONLY: count every Show, Hide and SetShown on bar 2 from here on.
  addon.eval("__shows = 0 local bar = Vanguard_Bar2 bar.Show = function() __shows = __shows + 1 end bar.Hide = bar.Show bar.SetShown = bar.Show");
  setCombat(addon, true);
  addon.fire("ACTIONBAR_SHOWGRID");
  expect(barVis(addon).alpha === 1, "picking up a spell reveals the mouseover bar, in combat too").toBeTruthy();
  addon.fire("ACTIONBAR_HIDEGRID");
  expect(barVis(addon).alpha === 0, "dropping it fades the bar out again").toBeTruthy();
  addon.fire("ACTIONBAR_SHOWGRID");
  addon.eval("Vanguard_Bar2.__mouseOver = true");
  addon.fire("ACTIONBAR_HIDEGRID");
  expect(barVis(addon).alpha === 1, "unless the mouse is still over the bar").toBeTruthy();
  expect(addon.eval("return __shows") === 0 && addon.eval("return ns.QueuedCount()") === EMPTY_SLOTS && barVis(addon).driver === "show", "alpha only: no Show or Hide, driver unchanged; only the empty slots' mouse waits").toBeTruthy();
});

it("Hidden bar bindings stay intact", () => {
  const addon = loggedIn(ACTIONS_ENV);
  setBarOption(addon, 2, "Visibility", '"hidden"');
  expect(barVis(addon).driver === "hide", "a Hidden bar isn't drawn").toBeTruthy();
  expect(addon.eval("return __overrides['CTRL-BUTTON4']") === "Vanguard_Bar2Button1:Keybind", "but its key still clicks its button").toBeTruthy();
  addon.fire("UPDATE_BINDINGS");
  expect(addon.eval("return __overrides['CTRL-BUTTON4']") === "Vanguard_Bar2Button1:Keybind", "also after the bindings are rebuilt").toBeTruthy();
  const help = addon.eval('local page for _, p in ipairs(ns.Options.PAGES) do if p.key == "actionbars" then page = p end end local rows = page.rows() for i, r in ipairs(rows) do if r[2] == "Visibility" then return { rows[i + 1][1], rows[i + 1][2] } end end');
  expect(help[0] === "text" && /keys.*still casts/.test(help[1]), `the Visibility row's help text says so (got ${JSON.stringify(help)})`).toBeTruthy();
});

// H47-8-7 (decide: option 1, built): keybind mode shows a Hidden bar, so its buttons can be hovered and bound.
it("H47-8-7 keybind mode shows a Hidden bar while it is on, and the bar hides again after", () => {
  const addon = loggedIn(ACTIONS_ENV);
  setBarOption(addon, 2, "Visibility", '"hidden"');
  addon.slash("keybind");
  addon.update(0);
  expect(barVis(addon).driver, "keybind mode on: its driver says show").toBe("show");
  addon.slash("keybind");
  addon.update(0);
  expect(barVis(addon).driver, "keybind mode off: hidden again").toBe("hide");
  addon.eval("ns.GetModule('ActionBars').binding = true");
  expect(addon.eval("return ns.GetModule('ActionBars').Driver(2)"), "(the driver follows the mode)").toBe("show");
});

it("a pet battle hands the number keys back to the game and hides the bars, then everything returns", () => {
  const addon = loggedIn(ACTIONS_ENV, { client: RETAIL_CLIENT });
  // What key 1 is bound to click (nil: nothing of Vanguard's).
  const keyOne = () => addon.eval("return __overrides['1']");
  expect([keyOne(), barVis(addon).raw], "outside a battle: key 1 clicks Vanguard's button, and the bar's driver hides it in a pet battle").toEqual(["Vanguard_Bar1Button1:Keybind", "[petbattle] hide; show"]);
  setBarOption(addon, 2, "Visibility", '"combat"');
  expect(barVis(addon).raw, "a conditional bar keeps its own conditions behind the clause").toBe("[petbattle] hide; [combat] show; hide");
  addon.eval("C_PetBattles = { IsInBattle = function() return true end }");
  addon.fire("PET_BATTLE_OPENING_START");
  expect(keyOne(), "in a pet battle no key of Vanguard's is set, so the pet battle bar gets them").toBe(null);
  addon.eval("C_PetBattles.IsInBattle = function() return false end");
  addon.fire("PET_BATTLE_CLOSE");
  expect(keyOne(), "when it closes the keys return").toBe("Vanguard_Bar1Button1:Keybind");
});

it("Forever's bars carry no pet battle clause (its vanilla content has none)", () => {
  expect(barVis(loggedIn(ACTIONS_ENV), 1).raw).toBe("show");
});

it("a pet battle's opening alone takes the keys away, and its end waits for a fight to finish", () => {
  const addon = loggedIn(ACTIONS_ENV + "C_PetBattles = nil");
  addon.fire("PET_BATTLE_OPENING_START");
  expect(addon.eval("return __overrides['1']"), "a client that has not flagged the battle yet: the event is enough").toBe(null);
  setCombat(addon, true);
  addon.fire("PET_BATTLE_CLOSE");
  expect(addon.eval("return __overrides['1']"), "a fight in progress: the keys wait (they are protected)").toBe(null);
  setCombat(addon, false);
  expect(addon.eval("return __overrides['1']"), "and return when it ends").toBe("Vanguard_Bar1Button1:Keybind");
});

it("a button prints the client's own count text, such as spell charges, and keeps the use count where it has none", () => {
  const addon = loggedIn(ACTIONS_ENV);
  addon.eval("C_ActionBar.GetActionDisplayCount = function(slot) if slot == 1 then return '2' elseif slot == 3 then return { __secret = true } end return nil end");
  addon.fire("SPELL_UPDATE_CHARGES");
  expect(button(addon, 1, 1).count, "a spell with charges: the client's text, though the use count is 0").toBe("2");
  expect(button(addon, 1, 3).count.__secret, "a hidden text goes to the label as it is").toBe(true);
  expect(button(addon, 1, 2).count, "an answer of nothing keeps the use count").toBe("5");
  addon.eval("C_ActionBar.GetActionDisplayCount = function() return '' end");
  addon.fire("SPELL_UPDATE_CHARGES");
  expect(button(addon, 1, 2).count, "an empty text from the client falls back to the use count (a hunter's ammo)").toBe("5");
  expect(button(addon, 1, 1).count, "and where the use count is 0 and nothing uses up, nothing shows").toBe("");
  addon.eval("C_ActionBar.GetActionDisplayCount = function() return { __secret = true } end");
  addon.fire("SPELL_UPDATE_CHARGES");
  expect(button(addon, 1, 2).count.__secret, "a hidden text still wins over the use count").toBe(true);
});

it("an edited macro repaints its button's cooldown and usable state, and no other button's", () => {
  const addon = loggedIn(ACTIONS_ENV);
  addon.eval("GetActionInfo = function(slot) if slot == 1 then return 'macro', 7 end return 'spell', 9 end");
  addon.eval("__actions[1].cd = { 5, 2 } __actions[1].usable = false __actions[2].cd = { 6, 3 }");
  addon.fire("UPDATE_MACROS");
  // Button n of bar 1's cooldown sweep.
  const sweep = (n) => button(addon, 1, n).cooldown;
  expect(sweep(1), "the macro button shows the new spell's sweep").toEqual([5, 2]);
  expect(button(addon, 1, 1).color.slice(0, 3), "and its new usable state").not.toEqual([1, 1, 1]);
  expect(sweep(2), "a spell button waits for its own events").not.toEqual([6, 3]);
  addon.eval("GetActionInfo = function() return { __secret = true } end");
  addon.eval("__actions[1].cd = { 8, 4 }");
  addon.fire("UPDATE_MACROS");
  expect(sweep(1), "a hidden kind is not taken for a macro").toEqual([5, 2]);
});

it("action bar layout: per-bar buttons, rows and size, deferred in combat", () => {
  const addon = loggedIn(ACTIONS_ENV + '__binds.MULTIACTIONBAR1BUTTON12 = { "F12" }');
  // Bar 2's size, button 7's offset and size, and whether button 12 shows.
  const lay = () => addon.eval(`local bar, b7 = Vanguard_Bar2, Vanguard_Bar2Button7
    local _, _, _, x, y = b7:GetPoint(1)
    return { w = bar:GetWidth(), h = bar:GetHeight(), x7 = x, y7 = y, size = b7:GetWidth(), shown12 = Vanguard_Bar2Button12:IsShown() }`);
  const before = lay();
  // Button sizes and the gap are whole screen pixels at the bar's scale (38, 40 and 2 units rounded).
  const [s38, s40, g] = [px(addon, 38), px(addon, 40), px(addon, 2)];
  expect(before, "bar 2 starts as one row of 12 at the shared 38 px").toEqual({ w: 12 * (s38 + g) - g, h: s38, x7: 6 * (s38 + g), y7: 0, size: s38, shown12: true });
  expect(getBarOption(addon, 2, "Button size") === 38 && addon.eval("return __overrides.F12") === "Vanguard_Bar2Button12:Keybind", "its size row reads the shared size; button 12 has its key").toBeTruthy();
  setCombat(addon, true);
  setBarOption(addon, 2, "Buttons per row", 6);
  setBarOption(addon, 2, "Buttons", 10);
  setBarOption(addon, 2, "Button size", 40);
  expect(JSON.stringify(lay()) === JSON.stringify(before) && addon.eval("return ns.QueuedCount()") === 1, "layout changes made in combat wait for it to end (secure frames), once for the bar however many changes (H75-m-1)").toBeTruthy();
  setCombat(addon, false);
  const after = lay();
  expect(after, "then bar 2 is two rows of 6 at 40 px, showing 10 buttons").toEqual({ w: 6 * (s40 + g) - g, h: 2 * (s40 + g) - g, x7: 0, y7: -(s40 + g), size: s40, shown12: false });
  expect(addon.eval("return __overrides.F12") === null && getBarOption(addon, 2, "Button size") === 40, "a hidden button's key goes back to the game's command; the bar keeps its own size").toBeTruthy();
  expect(addon.eval("return Vanguard_Bar3Button1:GetWidth()"), "other bars keep theirs").toBe(s38);
});

it("action button cooldowns, the C_ActionBar API and range polling", () => {
  const addon = loggedIn(ACTIONS_ENV + `
    -- TEST-ONLY: no range events, and no unit exists, so range polling does not mark buttons red.
    C_ActionBar = nil
    UnitExists = function() return false end`);
  addon.update(0.25);
  expect(addon.eval("return Vanguard_Bar1Button1.outOfRange") === false, "without range events, buttons are polled and an unknown range is not red").toBeTruthy();
  addon.eval(`
    C_ActionBar = { GetActionTexture = function() return "TEST-ONLY-CAPI" end }
    ns.GetModule("ActionBars").UpdateButton(Vanguard_Bar1Button1)
  `);
  expect(addon.eval("return Vanguard_Bar1Button1.icon.__texture") === "TEST-ONLY-CAPI", "C_ActionBar is used when it has the call").toBeTruthy();
  addon.eval(`
    -- TEST-ONLY cooldown duration object.
    GetActionCooldownDuration = function() return { __duration = true } end
    -- TEST-ONLY sweep that records the duration object.
    Vanguard_Bar1Button1.cooldown.SetCooldownFromDurationObject = function() __obj = true return true end
  `);
  addon.fire("ACTIONBAR_UPDATE_COOLDOWN");
  addon.update(0);
  expect(addon.eval("return __obj") === true, "a cooldown duration object is passed straight to the sweep").toBeTruthy();
  addon.eval(`
    GetActionCooldownDuration = nil
    -- TEST-ONLY cooldown given as a table of start and duration.
    GetActionCooldown = function() return { startTime = 5, duration = 2 } end
  `);
  addon.fire("ACTIONBAR_UPDATE_COOLDOWN");
  addon.update(0);
  const cd = addon.eval("return Vanguard_Bar1Button1.cooldown.__cooldown");
  expect(cd[0] === 5 && cd[1] === 2, "a cooldown given as a table uses its start and duration").toBeTruthy();
  // Red when out of range turned on after a login with it off: polling starts then (no reload), and stops when off.
  const off = loggedIn(ACTIONS_ENV + `
    C_ActionBar = nil
    __rangeAsks = 0
    IsActionInRange = function() __rangeAsks = __rangeAsks + 1 return nil end`, { savedVariables: "VanguardDB.profiles = { Default = { ActionBars = { rangeTint = false } } }" });
  // How many range questions the bars asked since the last call.
  const asks = () => off.eval("local n = __rangeAsks __rangeAsks = 0 return n");
  asks();
  off.update(0.25);
  expect(asks(), "off at login: no polling").toBe(0);
  setSharedOption(off, "Red when out of range", "true");
  asks();
  off.update(0.25);
  expect(asks() > 0, "turned on: the buttons are polled at once, without a reload").toBe(true);
  setSharedOption(off, "Red when out of range", "false");
  asks();
  off.update(0.25);
  expect(asks(), "turned off again: polling stops").toBe(0);
});

it("a dropped spell named by GetSpellInfo", () => {
  const addon = loggedIn(`
    -- TEST-ONLY: C_Spell is absent, so the name comes from GetSpellInfo.
    C_Spell = nil
    -- TEST-ONLY spell id on the cursor.
    GetSpellInfo = function(id) return id == 90001 and "TEST-ONLY Spark" or nil end
    GetCursorInfo = function() return "spell", nil, nil, 90001 end
    -- TEST-ONLY cursor clear, so the drop can finish.
    ClearCursor = function() __cleared = true end
  `);
  addon.eval('ns.Options.Show("clickcast")');
  addon.eval('for _, w in ipairs(__wfgStub.frames) do if w.key == "BUTTON4" and w.iconFrame then w:GetScript("OnReceiveDrag")(w) end end');
  expect(addon.eval('local b = ns.GetModule("ClickCast").Binding("BUTTON4") return b and b.value') === "TEST-ONLY Spark", "without C_Spell.GetSpellName, a spell dropped on a cell is named by GetSpellInfo").toBeTruthy();
  expect(addon.eval("return __cleared"), "and the cursor is cleared").toBe(true);
});

it("action bar cooldown numbers in the theme's font", () => {
  const addon = loggedIn(UNITS_ENV + ACTIONS_ENV);
  const cd = addon.eval(`local cd = Vanguard_Bar1Button1.cooldown local fs = cd:GetCountdownFontString() return { font = fs.__font, color = fs.__textColor }`);
  expect(cd.font[0].includes("SemiBold") && cd.font[1] === 14, "the client's countdown numbers use the theme's bold font").toBeTruthy();
  const small = loggedIn(UNITS_ENV + ACTIONS_ENV, { savedVariables: "VanguardDB.profiles = { Default = { ActionBars = { size = 24 } } }" });
  expect(small.eval("return Vanguard_Bar1Button1.cooldown:GetCountdownFontString().__font[2]"), "and on a 24 button, the aura timers' small 10 size").toBe(10);
  small.eval('local AB = ns.GetModule("ActionBars") AB.settings.size = 36 AB.Layout(1)');
  expect(small.eval("return Vanguard_Bar1Button1.cooldown:GetCountdownFontString().__font[2]"), "a bigger size puts the 14 back").toBe(14);
});

// TEST-ONLY: a client whose secure snippets fail to compile (the probe's call throws).
const NO_SNIPPETS = 'SecureHandlerExecute = function() error("TEST-ONLY: snippets do not compile") end\n';
// The slot bar 1's button i shows (its action attribute keeps page 1's slot without snippets).
const shownSlot = (addon, i) => addon.eval(`return Vanguard_Bar1Button${i}.action`);

it("bar 1 pages without secure snippets: the driver sets the bar's own actionpage, the buttons read it", () => {
  const addon = loggedIn(ACTIONS_ENV + NO_SNIPPETS);
  const PAGE_DRIVER = addon.eval('return ns.GetModule("ActionBars").PAGE_DRIVER');
  expect(addon.eval("local b = Vanguard_Bar1 return { b.__drivers.actionpage, b.__states == nil or b.__states.page == nil, b:GetAttribute('_onstate-page') == nil }"),
    "an attribute driver on actionpage replaces the state driver and its snippet").toEqual([PAGE_DRIVER, true, true]);
  expect(addon.eval("local b = Vanguard_Bar1Button3 return { b:GetID(), b:GetAttribute('useparent-actionpage') }"), "each button has its index as its ID and reads the page from the bar").toEqual([3, true]);
  expect(shownSlot(addon, 1), "until the driver sets a page, the button shows its own slot").toBe(1);
  addon.eval("Vanguard_Bar1:SetAttribute('actionpage', '7')");
  expect([shownSlot(addon, 1), button(addon, 1, 1).icon, shownSlot(addon, 3)], "page 7 (a stance): the buttons show slots 73 and 75").toEqual([73, "TEST-ONLY-PAGE7", 75]);
  addon.eval("Vanguard_Bar1:SetAttribute('TEST-ONLY', 1)");
  expect(shownSlot(addon, 1), "another attribute changes nothing").toBe(73);
  expect(addon.eval("local b = Vanguard_Bar2Button3 return { b:GetID(), Vanguard_Bar2.__drivers == nil or Vanguard_Bar2.__drivers.actionpage == nil }"), "the other bars keep their fixed slots").toEqual([0, true]);
  addon.eval('ns.GetModule("ActionBars").PageWithoutSnippets(Vanguard_Bar1)');
  const refreshes = addon.eval(`local AB = ns.GetModule("ActionBars") local n, update = 0, AB.UpdateButton
    AB.UpdateButton = function(b) n = n + 1 return update(b) end
    Vanguard_Bar1:SetAttribute("actionpage", "8") AB.UpdateButton = update return n`);
  expect(refreshes, "switching twice hooks the bar once: a page change refreshes each of the 12 buttons once").toBe(12);
});

it("bar 1 without secure snippets, found out after a login in a fight: the snippet paging is undone when it ends", () => {
  const addon = createAddon({ savedVariables: SETUP_DONE });
  addon.eval(ACTIONS_ENV + NO_SNIPPETS);
  setCombat(addon, true);
  addon.login();
  setCombat(addon, false);
  expect(addon.eval("return ns.Client.has.secureSnippets"), "the probe answered after the fight").toBe(false);
  expect(addon.eval("local b = Vanguard_Bar1 return { b.__drivers and b.__drivers.actionpage ~= nil, b.__states == nil or b.__states.page == nil, b:GetAttribute('_onstate-page') == nil, Vanguard_Bar1Button1:GetID() }"),
    "bar 1 then pages without the snippet").toEqual([true, true, true, 1]);
});

it("bar 1 with secure snippets keeps the snippet paging", () => {
  const addon = loggedIn(ACTIONS_ENV);
  expect(addon.eval("local b = Vanguard_Bar1 return { b.__states.page ~= nil, b:GetAttribute('_onstate-page') ~= nil, b.__drivers == nil or b.__drivers.actionpage == nil, Vanguard_Bar1Button1:GetID() }"),
    "the state driver and its snippet, buttons without IDs").toEqual([true, true, true, 0]);
});

it("one cooldown event refreshes the sweeps", () => {
  const addon = loggedIn(ACTIONS_ENV);
  addon.eval("__cooldowns = 0 local get = GetActionCooldown GetActionCooldown = function(...) __cooldowns = __cooldowns + 1 return get(...) end");
  addon.fire("SPELL_UPDATE_COOLDOWN");
  expect(addon.eval("return __cooldowns"), "SPELL_UPDATE_COOLDOWN no longer re-reads every button's cooldown").toBe(0);
  addon.eval("__actions[1].cd = { 10, 30 }");
  addon.fire("ACTIONBAR_UPDATE_COOLDOWN");
  addon.update(0);
  expect([addon.eval("return __cooldowns > 0"), addon.eval("return Vanguard_Bar1Button1.cooldown.__cooldown")], "ACTIONBAR_UPDATE_COOLDOWN does, and the sweep shows it").toEqual([true, [10, 30]]);
});

// The tooltip's owner name, the slot it shows, its first line, and whether it is up.
const tip = (addon) => addon.eval("local o = GameTooltip:GetOwner() return { owner = o and o:GetName(), action = GameTooltip.__action, line = GameTooltip.__lines and GameTooltip.__lines[1].text, shown = GameTooltip:IsShown() }");

it("action buttons show their action's tooltip on hover and hide it on leave", () => {
  const addon = loggedIn();
  addon.world.setAction(1, { id: 133 });
  addon.hover("Vanguard_Bar1Button1");
  expect(tip(addon), "hovering slot 1 shows Fireball's tooltip, owned by the button").toEqual({ owner: "Vanguard_Bar1Button1", action: 1, line: "Fireball", shown: true });
  expect(addon.eval("return type(Vanguard_Bar1Button1.UpdateTooltip)"), "the client can refresh it through UpdateTooltip").toBe("function");
  addon.world.setAction(1, { id: 116 });
  addon.eval("Vanguard_Bar1Button1:UpdateTooltip()");
  expect(tip(addon), "the refresh shows what is in the slot now").toEqual({ owner: "Vanguard_Bar1Button1", action: 1, line: "Frostbolt", shown: true });
  addon.hover(null);
  expect([tip(addon).shown, addon.eval("return Vanguard_Bar1Button1.UpdateTooltip")], "leaving hides the tooltip and drops the refresh").toEqual([false, null]);
  addon.hover("Vanguard_Bar1Button2");
  expect([tip(addon).action, tip(addon).shown, addon.eval("return Vanguard_Bar1Button2.UpdateTooltip")], "an empty slot shows no tooltip").toEqual([2, false, null]);
});

it("a paged bar 1 button's tooltip is for the slot it shows now, not its action attribute", () => {
  const addon = loggedIn(NO_SNIPPETS);
  addon.world.setAction(1, { id: 133 });
  addon.world.setAction(73, { id: 118 });
  addon.eval("Vanguard_Bar1:SetAttribute('actionpage', '7')");
  addon.hover("Vanguard_Bar1Button1");
  expect([addon.eval("return Vanguard_Bar1Button1:GetAttribute('action')"), tip(addon)], "page 7 shows slot 73's Polymorph though the attribute still says 1").toEqual([1, { owner: "Vanguard_Bar1Button1", action: 73, line: "Polymorph", shown: true }]);
});

it("the mouseover fade still follows hovering an action button", () => {
  const addon = loggedIn();
  addon.world.setAction(61, { id: 133 });
  addon.eval("local AB = ns.GetModule('ActionBars') ns.Settings('ActionBars').bars[2].visibility = 'mouseover' AB.ApplyVisibility(2)");
  expect(addon.eval("return Vanguard_Bar2:GetAlpha()"), "bar 2 starts faded out").toBe(0);
  addon.hover("Vanguard_Bar2Button1");
  expect([addon.eval("return Vanguard_Bar2:GetAlpha()"), tip(addon).owner], "hovering one of its buttons shows the bar and a tooltip").toEqual([1, "Vanguard_Bar2Button1"]);
});

it("action buttons cast on yourself, your focus or the mouseover with the game's modifiers", () => {
  const addon = loggedIn();
  const attrs = addon.eval(`local out = {}
    for _, name in ipairs({ "Vanguard_Bar1Button1", "Vanguard_Bar1Button12", "Vanguard_Bar3Button7" }) do
      local b = _G[name]
      out[#out + 1] = { b:GetAttribute("checkselfcast"), b:GetAttribute("checkfocuscast"), b:GetAttribute("checkmouseovercast"), b:GetAttribute("type") }
    end
    return out`);
  expect(attrs, "every button turns the three cast checks on, as the game's buttons do, and still uses its action").toEqual(Array(3).fill([true, true, true, "action"]));
});

it("bag, equipment, form, macro and charge events refresh the buttons they change", () => {
  const addon = loggedIn(ACTIONS_ENV);
  addon.eval("__actions[2].count = 9 __actions[3].usable = true");
  addon.fire("BAG_UPDATE_DELAYED");
  expect([button(addon, 1, 2).count, button(addon, 1, 3).color.slice(0, 3)], "BAG_UPDATE_DELAYED re-counts and re-checks usability").toEqual(["9", [1, 1, 1]]);
  addon.eval("__actions[2].count = 7");
  addon.fire("UNIT_INVENTORY_CHANGED", "target");
  expect(button(addon, 1, 2).count, "another unit's inventory changes nothing").toBe("9");
  addon.fire("UNIT_INVENTORY_CHANGED", "player");
  expect(button(addon, 1, 2).count, "your own inventory re-counts").toBe("7");
  addon.eval("__actions[2].count = 6 __actions[1].tex = 'TEST-ONLY-EQUIPPED'");
  addon.fire("PLAYER_EQUIPMENT_CHANGED", 13, false);
  expect([button(addon, 1, 2).count, button(addon, 1, 1).icon], "an equipment change re-counts and repaints icons").toEqual(["6", "TEST-ONLY-EQUIPPED"]);
  for (const [event, tex] of [["UPDATE_SHAPESHIFT_FORM", "TEST-ONLY-FORM"], ["UPDATE_MACROS", "TEST-ONLY-MACRO"], ["SPELL_UPDATE_ICON", "TEST-ONLY-MORPH"]]) {
    addon.eval(`__actions[1].tex = '${tex}'`);
    addon.fire(event);
    expect(button(addon, 1, 1).icon, `${event} repaints the icon`).toBe(tex);
  }
  addon.eval("__actions[2].count = 2");
  addon.fire("SPELL_UPDATE_CHARGES");
  expect(button(addon, 1, 2).count, "SPELL_UPDATE_CHARGES re-counts").toBe("2");
});

// Whether button i of bar 1 takes the mouse, and its alpha.
const takesMouse = (addon, i) => addon.eval(`return Vanguard_Bar1Button${i}.__mouse`);
const alphaOf = (addon, i) => addon.eval(`return Vanguard_Bar1Button${i}:GetAlpha()`);

it("empty slots take no mouse, so blank bar space passes clicks through; a drag turns it back on", () => {
  const addon = loggedIn(ACTIONS_ENV);
  expect([takesMouse(addon, 1), takesMouse(addon, 4)], "a slot with an action takes the mouse; an empty one doesn't").toEqual([true, false]);
  addon.fire("ACTIONBAR_SHOWGRID");
  expect([takesMouse(addon, 4), alphaOf(addon, 4)], "picking up a spell or item shows the empty slots and lets you drop onto them").toEqual([true, 1]);
  addon.fire("ACTIONBAR_HIDEGRID");
  expect([takesMouse(addon, 4), alphaOf(addon, 4), takesMouse(addon, 1)], "dropping it hides them and takes the mouse off again").toEqual([false, 0, true]);
  addon.eval('__actions[4] = { tex = "TEST-ONLY-DROPPED", count = 0, usable = true }');
  addon.fire("ACTIONBAR_SLOT_CHANGED", 4);
  expect(takesMouse(addon, 4), "a slot that gets an action takes the mouse").toBe(true);
  addon.eval("__actions[4] = nil");
  addon.fire("ACTIONBAR_SLOT_CHANGED", 4);
  expect(takesMouse(addon, 4), "and loses it when the action is taken away").toBe(false);
});

it("in combat an empty slot's mouse waits for the fight to end, one entry per button, the last state winning", () => {
  const addon = loggedIn(ACTIONS_ENV);
  setCombat(addon, true);
  addon.eval('__actions[4] = { tex = "TEST-ONLY-DROPPED", count = 0, usable = true }');
  addon.fire("ACTIONBAR_SLOT_CHANGED", 4);
  const queued = addon.eval("return ns.QueuedCount()");
  expect([alphaOf(addon, 4), takesMouse(addon, 4)], "a slot filled in combat shows at once (alpha is allowed); its mouse waits").toEqual([1, false]);
  addon.eval("__actions[4] = nil");
  addon.fire("ACTIONBAR_SLOT_CHANGED", 4);
  addon.eval('__actions[4] = { tex = "TEST-ONLY-AGAIN", count = 0, usable = true }');
  addon.fire("ACTIONBAR_SLOT_CHANGED", 4);
  expect(addon.eval("return ns.QueuedCount()"), "emptied and filled again, the button still has one queued entry").toBe(queued);
  setCombat(addon, false);
  expect(takesMouse(addon, 4), "after the fight the last state applies: filled, so it takes the mouse").toBe(true);
  setCombat(addon, true);
  addon.eval("__actions[4] = nil");
  addon.fire("ACTIONBAR_SLOT_CHANGED", 4);
  expect([alphaOf(addon, 4), takesMouse(addon, 4)], "a slot emptied in combat hides at once and keeps its mouse until the fight ends").toEqual([0, true]);
  setCombat(addon, false);
  expect(takesMouse(addon, 4), "then it lets clicks through").toBe(false);
});

// The page change runs in the secure snippet, which may call EnableMouse in a fight: the restricted frame handle
// has it (HANDLE:EnableMouse, Blizzard_RestrictedAddOnEnvironment/RestrictedFrames.lua:631) and the environment has
// HasAction (RestrictedEnvironment.lua:148); both trees, forever and live.
it("a slot that gets an action by a page change in combat takes the mouse at once, not when the fight ends", () => {
  const addon = loggedIn(ACTIONS_ENV);
  addon.eval('__actions[76] = { tex = "TEST-ONLY-FORM", count = 0, usable = true }');
  expect(takesMouse(addon, 4), "slot 4 is empty on page 1: no mouse").toBe(false);
  setCombat(addon, true);
  pageBar1(addon, 7);
  expect([alphaOf(addon, 4), takesMouse(addon, 4), takesMouse(addon, 5)], "the form's slot shows and can be clicked in the fight; a slot empty on both pages stays pass-through").toEqual([1, true, false]);
  setCombat(addon, false);
  expect([takesMouse(addon, 4), takesMouse(addon, 5)], "the end of the fight leaves the same state").toEqual([true, false]);
});

it("a page change out of combat keeps the mouse on the empty slots while a drag shows them", () => {
  const addon = loggedIn(ACTIONS_ENV);
  addon.fire("ACTIONBAR_SHOWGRID");
  pageBar1(addon, 7);
  expect([takesMouse(addon, 4), takesMouse(addon, 5)], "the snippet never takes the mouse off, so a drop lands on any slot").toEqual([true, true]);
});

// TEST-ONLY key bindings the game keeps (in the world's table): SetBinding moves a key to a
// command (nil unbinds it), SaveBindings records the set it saved, and the keybind banner
// records whether a key goes on to the game.
const BIND_ENV = `
  SetBinding = function(key, command)
    for _, keys in pairs(__wfgWorld.bindings) do for i = #keys, 1, -1 do if keys[i] == key then table.remove(keys, i) end end end
    if command then __wfgWorld.bindings[command] = __wfgWorld.bindings[command] or {} table.insert(__wfgWorld.bindings[command], key) end
    return true
  end
  GetCurrentBindingSet = function() return 2 end
  SaveBindings = function(set) __savedSet = set end
`;

// The keybind banner: shown, whether the last key went on to the game, and whether the wash
// shows on the button under the mouse (its catcher, the frame that takes the mouse while the mode is on).
const binder = (addon) => addon.eval(`local f, AB = Vanguard_KeybindMode, ns.GetModule("ActionBars")
  return { shown = f:IsShown(), passed = f.__passed == true, mark = AB.bindHover ~= nil and AB.bindHover.vgCatcher.wash:IsShown() }`);

// The banner's result line: its text, and whether it shows in the given theme colour.
const resultLine = (addon, token) => addon.eval(`local r, T = Vanguard_KeybindMode.result, ns.Theme
  local a, b, c = r:GetTextColor() local x, y, z = T.RGB("${token}")
  return { r:GetText(), a == x and b == y and c == z }`);

// The tooltip's lines while it shows (its text only), or null when hidden.
const tipLines = (addon) => addon.eval(`if not GameTooltip:IsShown() then return nil end
  local out = {} for _, l in ipairs(GameTooltip.__lines) do out[#out + 1] = l.text end return out`);

// The keys bound to a command.
const boundTo = (addon, command) => addon.eval(`return table.concat(__wfgWorld.bindings.${command} or {}, ",")`);

it("keybind mode: hover a button and press a key to bind it; a modifier alone waits; Escape leaves", () => {
  const addon = loggedIn(BIND_ENV);
  addon.slash("keybind");
  addon.eval("Vanguard_KeybindMode.SetPropagateKeyboardInput = function(self, v) self.__passed = v end");
  expect(binder(addon), "/vg keybind shows the banner").toMatchObject({ shown: true, mark: false });
  expect(resultLine(addon, "text2"), "its result line starts empty-handed").toEqual(["Nothing bound yet.", true]);
  expect(addon.eval("return Vanguard_Bar1Button4:GetAlpha()"), "empty slots show, so they can be bound").toBe(1);
  addon.key("Vanguard_KeybindMode", "Q");
  expect([binder(addon).passed, boundTo(addon, "ACTIONBUTTON4")], "a key with no button under the mouse goes on to the game").toEqual([true, ""]);
  expect(addon.eval("return Vanguard_Bar1Button4.vgCatcher:IsShown()"), "a catcher sits over every button, taking the mouse").toBe(true);
  addon.hover("Vanguard_Bar1Button4.vgCatcher");
  expect([binder(addon).mark, addon.eval("return Vanguard_Bar1Button3.vgCatcher.wash:IsShown()")], "the button under the mouse is marked, the others not").toEqual([true, false]);
  expect(tipLines(addon), "and its tooltip names it, its keys (none yet) and what to do").toEqual(["Bar 1 button 4", "Keys: no key", expect.stringMatching(/^Press a key, the middle or a side mouse button, or roll the wheel.*Backspace clears\.$/)]);
  addon.key("Vanguard_KeybindMode", "LSHIFT");
  expect([binder(addon).passed, boundTo(addon, "ACTIONBUTTON4")], "Shift alone binds nothing (and stays with the mode)").toEqual([false, ""]);
  addon.keys({ shift: true });
  addon.key("Vanguard_KeybindMode", "Q");
  addon.keys({ shift: false });
  expect([boundTo(addon, "ACTIONBUTTON4"), addon.eval("return __savedSet")], "Shift-Q is bound to the button's command and saved in the set in use").toEqual(["SHIFT-Q", 2]);
  expect([addon.eval("return Vanguard_Bar1Button4.hotkey:GetText()"), addon.eval("return __wfgWorld.overrides['SHIFT-Q'].target")], "the hotkey shows it, and the key clicks the button").toEqual(["SQ", "Vanguard_Bar1Button4:Keybind"]);
  expect([chatHas(addon, /SHIFT-Q bound to Bar 1 button 4\.$/), tipLines(addon)[1]], "chat says so (the key was free), and the tooltip follows").toEqual([true, "Keys: SHIFT-Q"]);
  expect(resultLine(addon, "text2"), "and so does the banner, in its quiet colour").toEqual(["SHIFT-Q bound to Bar 1 button 4.", true]);
  addon.hover("Vanguard_Bar1Button1.vgCatcher");
  addon.keys({ alt: true, ctrl: true });
  addon.key("Vanguard_KeybindMode", "F");
  addon.keys({ alt: false, ctrl: false });
  expect([boundTo(addon, "ACTIONBUTTON1"), addon.eval("return GetBindingAction('1')")], "the new key replaces the button's old one").toEqual(["ALT-CTRL-F", ""]);
  addon.hover(null);
  expect([binder(addon).mark, tipLines(addon)], "leaving the button drops the mark and the tooltip").toEqual([false, null]);
  addon.hover("Vanguard_Bar1Button2.vgCatcher");
  addon.key("Vanguard_KeybindMode", "ESCAPE");
  expect([binder(addon).shown, binder(addon).passed, addon.eval("return Vanguard_Bar1Button5:GetAlpha()")], "Escape leaves (and doesn't open the game menu); empty slots hide again").toEqual([false, false, 0]);
  expect([tipLines(addon), addon.eval("return Vanguard_Bar1Button2.vgCatcher:IsShown()")], "the tooltip and the catchers go with it").toEqual([null, false]);
});

it("keybind mode: the game's stance and pet buttons bind to their own commands, with no field on the game's buttons", () => {
  const addon = loggedIn(BIND_ENV + `
    for i = 1, 2 do CreateFrame("CheckButton", "StanceButton" .. i, UIParent) end
    CreateFrame("CheckButton", "PetActionButton1", UIParent)`);
  addon.slash("keybind");
  // The catcher over the game's button that the mode lists at position i.
  const game = (i) => `ns.GetModule("ActionBars").gameTargets[${i}].vgCatcher`;
  expect(addon.eval(`return { ${game(1)}:IsShown(), ${game(1)}:GetParent():GetName(), ${game(3)}:GetParent():GetName() }`), "a catcher over each stance and pet button").toEqual([true, "StanceButton1", "PetActionButton1"]);
  addon.hover(game(2));
  expect(tipLines(addon)[0], "the tooltip names the stance").toBe("Stance 2");
  addon.key("Vanguard_KeybindMode", "F2");
  expect([boundTo(addon, "SHAPESHIFTBUTTON2"), chatHas(addon, /F2 bound to Stance 2\.$/)], "the key runs the game's second stance command").toEqual(["F2", true]);
  addon.hover(game(3));
  addon.key("Vanguard_KeybindMode", "F2");
  expect([boundTo(addon, "BONUSACTIONBUTTON1"), chatHas(addon, /F2 bound to Pet button 1, taken from Stance 2\.$/)], "the pet button takes it, and says from where").toEqual(["F2", true]);
  addon.key("Vanguard_KeybindMode", "ESCAPE");
  expect(addon.eval(`return ${game(1)}:IsShown()`), "the catchers go with the mode").toBe(false);
});

it("keybind mode: a drag that ends keeps the empty slots shown", () => {
  const addon = loggedIn(BIND_ENV);
  // The alpha of the empty bar 1 slot 4.
  const alpha = () => addon.eval("return Vanguard_Bar1Button4:GetAlpha()");
  addon.slash("keybind");
  addon.eval("ns.GetModule('ActionBars').SetGrid(true) ns.GetModule('ActionBars').SetGrid(false)");
  expect(alpha(), "the mode's grid stays after the drag").toBe(1);
  addon.key("Vanguard_KeybindMode", "ESCAPE");
  expect(alpha(), "leaving the mode hides the empty slots").toBe(0);
});

it("keybind mode: the mouse's side buttons and wheel bind too; Backspace clears; a taken key says whose it was", () => {
  const addon = loggedIn(BIND_ENV + `
    __wfgWorld.bindings.MOVEFORWARD = { "W" }
    __wfgWorld.bindings.JUMP = { "SPACE" }
    __wfgWorld.bindings.SCREENSHOT = { "PRINTSCREEN" }
    BINDING_NAME_MOVEFORWARD = "Move Forward"
  `);
  addon.slash("keybind");
  addon.hover("Vanguard_Bar1Button4.vgCatcher");
  addon.click("Vanguard_Bar1Button4.vgCatcher", "LeftButton");
  addon.click("Vanguard_Bar1Button4.vgCatcher", "RightButton");
  expect([boundTo(addon, "ACTIONBUTTON4"), chatHas(addon, /bound to Bar 1 button 4/)], "left and right click bind nothing").toEqual(["", false]);
  addon.keys({ ctrl: true });
  addon.click("Vanguard_Bar1Button4.vgCatcher", "Button4");
  addon.keys({ ctrl: false });
  expect([boundTo(addon, "ACTIONBUTTON4"), addon.eval("return Vanguard_Bar1Button4.hotkey:GetText()")], "a side button binds, with the modifiers held").toEqual(["CTRL-BUTTON4", "CM4"]);
  addon.click("Vanguard_Bar1Button4.vgCatcher", "MiddleButton");
  expect(boundTo(addon, "ACTIONBUTTON4"), "the middle button too").toBe("BUTTON3");
  addon.wheel("Vanguard_Bar1Button4.vgCatcher", 1);
  expect(boundTo(addon, "ACTIONBUTTON4"), "wheel up").toBe("MOUSEWHEELUP");
  addon.wheel("Vanguard_Bar1Button4.vgCatcher", -1);
  expect([boundTo(addon, "ACTIONBUTTON4"), addon.eval("return Vanguard_Bar1Button4.hotkey:GetText()")], "wheel down").toEqual(["MOUSEWHEELDOWN", "WD"]);
  addon.key("Vanguard_KeybindMode", "BACKSPACE");
  expect([boundTo(addon, "ACTIONBUTTON4"), addon.eval("return Vanguard_Bar1Button4.hotkey:GetText()"), tipLines(addon)[1]], "Backspace clears the button's keys").toEqual(["", "", "Keys: no key"]);
  expect(chatHas(addon, /Bar 1 button 4 unbound \(was MOUSEWHEELDOWN\)\.$/), "and says what it had").toBe(true);
  addon.key("Vanguard_KeybindMode", "DELETE");
  expect(chatHas(addon, /Bar 1 button 4 has no key\.$/), "Delete clears too; with no key it only says so").toBe(true);
  expect(resultLine(addon, "text2"), "the banner shows the last result").toEqual(["Bar 1 button 4 has no key.", true]);
  addon.key("Vanguard_KeybindMode", "W");
  expect([boundTo(addon, "ACTIONBUTTON4"), boundTo(addon, "MOVEFORWARD"), chatHas(addon, /W bound to Bar 1 button 4, taken from Move Forward\.$/)], "a key the game used is taken, and chat says from what").toEqual(["W", "", true]);
  expect(resultLine(addon, "warn"), "the banner says it too, in the warning colour").toEqual(["W bound to Bar 1 button 4, taken from Move Forward.", true]);
  addon.key("Vanguard_KeybindMode", "SPACE");
  expect(chatHas(addon, /SPACE bound to Bar 1 button 4, taken from JUMP\.$/), "a command with no name is named as is").toBe(true);
  addon.eval("Vanguard_KeybindMode.SetPropagateKeyboardInput = function(self, v) self.__passed = v end");
  addon.key("Vanguard_KeybindMode", "PRINTSCREEN");
  expect([boundTo(addon, "ACTIONBUTTON4"), boundTo(addon, "SCREENSHOT"), binder(addon).passed], "the Screenshot key goes on to the game and binds nothing, as the game's own binder does").toEqual(["SPACE", "PRINTSCREEN", true]);
  addon.key("Vanguard_KeybindMode", "1");
  expect([boundTo(addon, "ACTIONBUTTON1"), chatHas(addon, /1 bound to Bar 1 button 4, taken from Bar 1 button 1\.$/)], "a key from another Vanguard button names that button").toEqual(["", true]);
  addon.key("Vanguard_KeybindMode", "1");
  expect(chatHas(addon, /1 bound to Bar 1 button 4\.$/), "binding the button's own key again is not a take").toBe(true);
  addon.hover("Vanguard_Bar1Button1.vgCatcher");
  setCombat(addon, true);
  expect(addon.eval("return ns.GetModule('ActionBars').ClearKeys(Vanguard_Bar1Button4)"), "no clearing in combat").toBe(false);
  addon.fire("PLAYER_REGEN_DISABLED");
  expect([addon.eval("return Vanguard_KeybindMode:IsShown()"), tipLines(addon), binder(addon).mark], "a fight ends the mode, with its tooltip and mark").toEqual([false, null, false]);
});

it("keybind mode: a key the game refuses leaves the button's keys as they were; a key with no name is ignored", () => {
  const addon = loggedIn(BIND_ENV + `
    __wfgWorld.bindings.ACTIONBUTTON4 = { "F4" }
    local set = SetBinding
    SetBinding = function(key, command) if key == "F9" then return false end return set(key, command) end
  `);
  addon.slash("keybind");
  addon.hover("Vanguard_Bar1Button4.vgCatcher");
  addon.key("Vanguard_KeybindMode", "F9");
  expect(boundTo(addon, "ACTIONBUTTON4"), "the refused key is not bound and the old key is back").toBe("F4");
  expect([chatHas(addon, /F9 can't be bound\.$/), addon.eval("return __savedSet")], "chat says so, and nothing was saved").toEqual([true, null]);
  expect(resultLine(addon, "warn"), "the banner says it too, in the warning colour").toEqual(["F9 can't be bound.", true]);
  addon.key("Vanguard_KeybindMode", "UNKNOWN");
  expect([boundTo(addon, "ACTIONBUTTON4"), chatHas(addon, /UNKNOWN/)], "a key named UNKNOWN binds nothing and says nothing").toEqual(["F4", false]);
  addon.key("Vanguard_KeybindMode", "F5");
  expect(boundTo(addon, "ACTIONBUTTON4"), "a key the game takes still replaces the old one").toBe("F5");
});

it("keybind mode: Cmd on a Mac is part of the key, after Shift in the game's order", () => {
  const addon = loggedIn(BIND_ENV);
  addon.slash("keybind");
  addon.hover("Vanguard_Bar1Button4.vgCatcher");
  addon.keys({ meta: true });
  addon.key("Vanguard_KeybindMode", "Q");
  expect(boundTo(addon, "ACTIONBUTTON4"), "Cmd-Q is bound as META-Q, not plain Q").toBe("META-Q");
  addon.keys({ shift: true });
  addon.key("Vanguard_KeybindMode", "Q");
  addon.keys({ shift: false, meta: false });
  expect(boundTo(addon, "ACTIONBUTTON4"), "with Shift too, in the game's order").toBe("SHIFT-META-Q");
  addon.eval("IsMetaKeyDown = nil");
  addon.key("Vanguard_KeybindMode", "Q");
  expect(boundTo(addon, "ACTIONBUTTON4"), "a client without the call binds the plain key").toBe("Q");
});

it("keybind mode: out of combat only, ends when a fight starts; from the options; needs the bars", () => {
  const addon = loggedIn(BIND_ENV);
  addon.slash("keybind");
  addon.slash("keybind");
  expect(addon.eval("return Vanguard_KeybindMode:IsShown()"), "/vg keybind again leaves").toBe(false);
  addon.slash("keybind");
  setCombat(addon, true);
  addon.fire("PLAYER_REGEN_DISABLED");
  expect(addon.eval("return Vanguard_KeybindMode:IsShown()"), "a fight ends it").toBe(false);
  addon.slash("keybind");
  expect([addon.eval("return Vanguard_KeybindMode:IsShown()"), chatHas(addon, /Keybind mode waits until you're out of combat\.$/)], "and it can't start in one").toEqual([false, true]);
  expect(addon.eval("return ns.GetModule('ActionBars').BindKey(Vanguard_Bar1Button2, 'TEST-ONLY-K')"), "no binding changes in combat").toBe(false);
  addon.key("Vanguard_KeybindMode", "Q");
  setCombat(addon, false);
  addon.eval('for _, p in ipairs(ns.Options.PAGES) do if p.key == "actionbars" then for _, r in ipairs(p.rows()) do if r[2] == "Keybind mode" then r[3]() end end end end');
  expect(addon.eval("return Vanguard_KeybindMode:IsShown()"), "the Keybind mode button on the Action bars page starts it").toBe(true);
  addon.click("Vanguard_KeybindMode.done");
  expect([addon.eval("return Vanguard_KeybindMode:IsShown()"), resultLine(addon, "text2")[0]], "the banner's Done button leaves, and clears the result line").toEqual([false, ""]);
  const off = loggedIn(BIND_ENV, { savedVariables: "VanguardDB = { profiles = { Default = { modules = { ActionBars = false } } } }" });
  off.slash("keybind");
  expect([off.eval("return Vanguard_KeybindMode == nil"), chatHas(off, /Keybind mode needs Vanguard.s action bars/)], "without the bars it says why").toEqual([true, true]);
});

it("hunt H44-13-52: the Keybind mode button keeps the options window open when keybind mode refuses to start", () => {
  const addon = loggedIn(BIND_ENV);
  const press = 'for _, p in ipairs(ns.Options.PAGES) do if p.key == "actionbars" then for _, r in ipairs(p.rows()) do if r[2] == "Keybind mode" then r[3]() end end end end';
  // Whether the options window shows and keybind mode runs.
  const state = () => addon.eval('return { Vanguard_Options:IsShown(), ns.GetModule("ActionBars").binding == true }');
  addon.eval('ns.Options.Show("actionbars")');
  setCombat(addon, true);
  addon.eval(press);
  expect(state(), "in a fight the window stays and nothing starts").toEqual([true, false]);
  setCombat(addon, false);
  addon.eval(press);
  expect(state(), "out of a fight the window steps aside for it").toEqual([false, true]);
});

// TEST-ONLY reading of a macro-conditional driver, as the client reads it: the value of the first
// clause one of whose [...] groups has every condition in `holds` (a clause with no group always matches).
const driverValue = (driver, holds) => {
  for (const clause of driver.split(";")) {
    const groups = clause.match(/\[[^\]]*\]/g) || [];
    const met = groups.length === 0 || groups.some((g) => g.slice(1, -1).split(",").every((c) => holds.includes(c.trim())));
    if (met) return clause.replace(/\[[^\]]*\]/g, "").trim();
  }
  return null;
};

it("bar 1 pages like the game's main bar: a Shift+number page wins over a stance, form or stealth bar", () => {
  const driver = loggedIn(ACTIONS_ENV).eval('return ns.GetModule("ActionBars").PAGE_DRIVER');
  expect([driverValue(driver, []), driverValue(driver, ["bonusbar:1"]), driverValue(driver, ["bonusbar:3"])], "page 1, and on page 1 a stance's or form's own page").toEqual(["1", "7", "9"]);
  expect([driverValue(driver, ["bonusbar:1", "bar:2"]), driverValue(driver, ["bonusbar:3", "bar:6"])], "in a stance or form, Shift+2 and Shift+6 show pages 2 and 6, as the game's main bar does").toEqual(["2", "6"]);
  expect([driverValue(driver, ["vehicleui", "bar:2"]), driverValue(driver, ["overridebar", "bar:3"]), driverValue(driver, ["shapeshift", "bar:4", "bonusbar:1"])], "a vehicle, override or temporary shapeshift bar still wins").toEqual(["16", "18", "17"]);
});

it("bar 1's special pages come from the client's bar indexes, so they never land on bars 6 and 7 (pages 13 and 14)", () => {
  const addon = loggedIn(ACTIONS_ENV);
  // The page driver after running `lua` (which may change the C_ActionBar getters).
  const driver = (lua) => addon.eval(lua + ' return ns.GetModule("ActionBars").BuildPageDriver()');
  const built = driver("C_ActionBar.GetVehicleBarIndex = function() return 21 end C_ActionBar.GetOverrideBarIndex = function() return 23 end C_ActionBar.GetTempShapeshiftBarIndex = function() return 22 end");
  expect([driverValue(built, ["vehicleui"]), driverValue(built, ["possessbar"]), driverValue(built, ["overridebar"]), driverValue(built, ["shapeshift"])], "the vehicle, possess, override and shapeshift pages follow the getters").toEqual(["21", "21", "23", "22"]);
});

it("bar 1's special pages fall back to 16, 18 and 17 when the client has no getter or hides the answer", () => {
  const addon = loggedIn(ACTIONS_ENV);
  // The page driver after running `lua` (which may change the C_ActionBar getters).
  const driver = (lua) => addon.eval(lua + ' return ns.GetModule("ActionBars").BuildPageDriver()');
  // The pages a driver text gives the vehicle, override and shapeshift states.
  const pages = (text) => [driverValue(text, ["vehicleui"]), driverValue(text, ["overridebar"]), driverValue(text, ["shapeshift"])];
  expect(pages(driver("C_ActionBar = nil")), "no C_ActionBar").toEqual(["16", "18", "17"]);
  expect(pages(driver("C_ActionBar = {}")), "no getters").toEqual(["16", "18", "17"]);
  const secret = driver("C_ActionBar = { GetVehicleBarIndex = function() return { __secret = true } end, GetOverrideBarIndex = function() return nil end, GetTempShapeshiftBarIndex = function() return 0 end }");
  expect(pages(secret), "a secret, a missing and a zero answer").toEqual(["16", "18", "17"]);
});

it("bar backing: a flat panel under each bar's buttons on Classic look or when asked for, live with the setting and the theme", () => {
  // Bar 1's backing as [shown, child of the bar, left offset, bottom offset], or false when it was never made.
  const backing = (addon) => addon.eval("local f = Vanguard_Bar1.vgBacking return f and { f:IsShown(), f:GetParent() == Vanguard_Bar1, f.__points.TOPLEFT.x, f.__points.BOTTOMRIGHT.y } or false");
  // On the Plain HUD look: Shield's Auto puts a plinth under the bars (hudlook.test.mjs).
  const plain = loggedIn(ACTIONS_ENV, { savedVariables: 'VanguardDB = { profiles = { Default = { theme = { hudLook = "plain" } } } }' });
  expect(backing(plain), "the default theme on Plain has no backing").toBe(false);
  plain.eval('ns.Theme.Settings().variant = "classic" ns.Theme.Refresh()');
  expect(backing(plain), "switching to Classic look puts one under the bar, a unit and a half out past the buttons' edge, no reload").toEqual([true, true, -4, -4]);
  plain.eval('ns.GetModule("ActionBars").settings.backing = "off" ns.GetModule("ActionBars").UpdateBackings()');
  expect(backing(plain)[0], "Never hides it even on Classic look").toBe(false);
  plain.eval('ns.GetModule("ActionBars").settings.backing = "auto" ns.Theme.Settings().variant = "default" ns.Theme.Refresh()');
  expect(backing(plain)[0], "Follow the theme hides it again on the default theme").toBe(false);
  const on = loggedIn(ACTIONS_ENV, { savedVariables: 'VanguardDB = { profiles = { Default = { ActionBars = { backing = "on" } } } }' });
  expect(backing(on)[0], "Always shows it on the default theme").toBe(true);
});

// The shown bar backings as { bar, l, b, r, t } (screen rects, to a tenth of a unit).
const shownBackings = (addon) => Object.values(addon.eval(`local out = {}
  local function at(v) return math.floor(v * 10 + 0.5) / 10 end
  for n = 1, 8 do
    local f = _G["Vanguard_Bar" .. n] and _G["Vanguard_Bar" .. n].vgBacking
    if f and f:IsVisible() then out[#out + 1] = { bar = n, l = at(f:GetLeft()), b = at(f:GetBottom()), r = at(f:GetRight()), t = at(f:GetTop()) } end
  end
  return out`) || {});

// Bar n's screen rect, as shownBackings gives a backing's.
const barRect = (addon, n) => addon.eval(`local f = Vanguard_Bar${n} local function at(v) return math.floor(v * 10 + 0.5) / 10 end
  return { l = at(f:GetLeft()), b = at(f:GetBottom()), r = at(f:GetRight()), t = at(f:GetTop()) }`);

it("bar backing: the touching bars of the bottom stack share one plinth under Shield, no plate over another", () => {
  const addon = loggedIn(ACTIONS_ENV);
  const plates = shownBackings(addon);
  const [top, bottom] = [barRect(addon, 1), barRect(addon, 3)];
  expect(plates.map((p) => p.bar), "one plinth, on the top bar, for the three stacked bars").toEqual([1]);
  expect(plates[0], "it reaches the pad past bar 1's top and bar 3's bottom").toEqual({ bar: 1, l: top.l - 4, b: bottom.b - 4, r: top.r + 4, t: top.t + 4 });
});

it("bar backing: a stacked bar dragged away keeps a plate of its own, and no two plates overlap", () => {
  const addon = loggedIn(ACTIONS_ENV, { savedVariables: 'VanguardDB.profiles = { Default = { positions = { bar2 = { point = "CENTER", relPoint = "CENTER", x = 0, y = 200 } } } }' });
  const plates = shownBackings(addon);
  expect(plates.map((p) => p.bar), "bar 2 left the stack, so bars 1 and 3 no longer touch").toEqual([1, 2, 3]);
  const pairs = plates.flatMap((a, i) => plates.slice(i + 1).map((c) => [a.bar, c.bar, overlaps(a, c)]));
  expect(pairs.filter((p) => p[2]), "no plate overlaps another").toEqual([]);
  addon.eval('ns.ResetMovers("bar2")');
  expect(shownBackings(addon).map((p) => p.bar), "reset into the stack, it joins the plinth again at once").toEqual([1]);
  setBarOption(addon, 2, "Visibility", '"mouseover"');
  expect(shownBackings(addon).map((p) => p.bar), "a bar that fades on its own keeps its own plate").toEqual([1, 2, 3]);
});

// A bar's backing in a bar's own units, as the offsets from the bar's corners: { l, t } of the top left and { r, b } of the
// bottom right corner (the bar it runs down to), read from its anchors.
const backingPads = (addon, n) => addon.eval(`local f = Vanguard_Bar${n}.vgBacking
  return { l = f.__points.TOPLEFT.x, t = f.__points.TOPLEFT.y, r = f.__points.BOTTOMRIGHT.x, b = f.__points.BOTTOMRIGHT.y, px = ns.Theme.Pixel(Vanguard_Bar${n}) }`);

it("bar backing: stacked bars that touch keep their own plates from overlapping: the upper stops at its bar, the lower reaches one pixel up (H66-h-7)", () => {
  const addon = loggedIn(ACTIONS_ENV);
  setBarOption(addon, 2, "Visibility", '"mouseover"');
  const [one, two, three] = [1, 2, 3].map((n) => backingPads(addon, n));
  expect([one.t, one.b], "bar 1: the pad above, none below (bar 2's plate starts there)").toEqual([4, 0]);
  expect([two.t - two.px, two.b], "bar 2: one pixel up over bar 1's plate, none below").toEqual([0, 0]);
  expect([three.t - three.px, three.b], "bar 3: one pixel up, the pad below").toEqual([0, -4]);
  expect([one.l, one.r, three.l, three.r], "the sides keep the pad").toEqual([-4, 4, -4, 4]);
});

it("bar backing: bars 4 and 5, a gap apart, split it: bar 5's plate stops half a gap out, bar 4's reaches half a gap and a pixel (H66-h-7)", () => {
  const addon = loggedIn(ACTIONS_ENV, { savedVariables: 'VanguardDB.profiles = { Default = { ActionBars = { backing = "on", bars = { [4] = { enabled = true }, [5] = { enabled = true } } } } }' });
  const [four, five] = [4, 5].map((n) => backingPads(addon, n));
  expect([four.l, five.r], "each plate stops half the 4-unit gap from its bar, bar 4's a pixel further").toEqual([-(2 + four.px), 2]);
  expect([four.r, five.l], "the other sides keep the pad").toEqual([4, -4]);
});

it("bar backing: under the Calm HUD's Hide each bar carries its own plate; Dim and Calm off share the plinth", () => {
  const addon = loggedIn(ACTIONS_ENV, { savedVariables: 'VanguardDB.profiles.Default = { UnitFrames = { calm = true, calmBars = "hide" } }' });
  // The bars (of 1 to 3) whose backing is shown; a faded bar's plate is drawn at the bar's alpha.
  const owners = () => Object.values(addon.eval(`local out = {}
  for n = 1, 3 do
    local f = _G["Vanguard_Bar" .. n].vgBacking
    if f and f:IsShown() then out[#out + 1] = n end
  end
  return out`) || {});
  // Sets the Calm HUD's switch and its Action bars choice, and re-applies every calm frame.
  const calmBars = (on, choice) => addon.eval(`local s = VanguardDB.profiles.Default.UnitFrames s.calm = ${on} s.calmBars = "${choice}" ns.Visibility.ApplyCalm()`);
  expect(owners(), "each bar fades under its own mouse, so each has its own plate").toEqual([1, 2, 3]);
  calmBars(true, "dim");
  expect(owners(), "Dim keeps the one plinth (the bars dim together)").toEqual([1]);
  calmBars(true, "hide");
  expect(owners(), "Hide again: one plate each").toEqual([1, 2, 3]);
  calmBars(false, "hide");
  expect(owners(), "Calm HUD off: one plinth on bar 1").toEqual([1]);
});

it("hotkey text stays on one line inside the button, right-aligned", () => {
  const addon = loggedIn(ACTIONS_ENV);
  const hk = addon.eval(`local h = Vanguard_Bar1Button1.hotkey
    return { left = h.__points.TOPLEFT.rel == Vanguard_Bar1Button1, right = h.__points.TOPRIGHT.rel == Vanguard_Bar1Button1, justify = h.__justifyH, noWrap = h.__noWrap }`);
  expect(hk, "pinned to both top corners, so a long name is cut at the button's edge").toEqual({ left: true, right: true, justify: "RIGHT", noWrap: true });
});

it("an action button marks an item you wear with a thin ring, and drops it when the item comes off", () => {
  // Stricter than the client on purpose: an empty slot is refused, so asking about one shows.
  const addon = loggedIn(ACTIONS_ENV + ` __actions[1].equipped = true
    C_ActionBar.IsEquippedAction = function(slot) if not __actions[slot] then error("TEST-ONLY invalid slot") end return __actions[slot].equipped end`);
  // Whether each edge of bar 1 button n's equipped ring shows.
  const ring = (n) => addon.eval(`local out = {} for side, e in pairs(Vanguard_Bar1Button${n}.equipped) do out[side] = e:IsShown() end return out`);
  expect(ring(1), "a worn trinket's button: every edge").toEqual({ top: true, bottom: true, left: true, right: true });
  expect(Object.values(ring(2)).includes(true), "another action: none").toBe(false);
  const edge = addon.eval("local e, b = Vanguard_Bar1Button1.equipped.top, Vanguard_Bar1Button1 return { e.__layer, e.__vertexColor, e:GetHeight() == ns.Theme.Pixel(b) }");
  expect([edge[0], edge[1].slice(0, 3), edge[2]], "over the icon, in the good colour, one screen pixel thick").toEqual(["OVERLAY", addon.eval('return { ns.Theme.RGB("good") }').slice(0, 3), true]);
  expect(addon.eval("return #ns.errors"), "no slot was refused").toBe(0);
  addon.eval("__actions[1].equipped = false");
  addon.fire("PLAYER_EQUIPMENT_CHANGED", 13, true);
  expect(Object.values(ring(1)).includes(true), "taken off: the ring goes").toBe(false);
  expect(Object.values(ring(4)).includes(true), "an empty slot is never asked").toBe(false);
  addon.eval("__actions[2].equipped = { __secret = true } ns.GetModule('ActionBars').UpdateButton(Vanguard_Bar1Button2)");
  expect(Object.values(ring(2)).includes(true), "a hidden answer counts as no").toBe(false);
});

it("Y2-4 bars: a usable event repaints only the buttons whose state changed", () => {
  const addon = loggedIn(ACTIONS_ENV);
  addon.eval("Vanguard_Bar1Button3.icon:SetVertexColor(1, 0, 0, 1)");
  addon.fire("ACTIONBAR_UPDATE_USABLE");
  addon.fire("SPELL_UPDATE_USABLE");
  addon.update(0);
  expect(button(addon, 1, 3).color.slice(0, 3), "still unusable: the icon not painted again").toEqual([1, 0, 0]);
  addon.eval("__actions[3].usable = true");
  addon.fire("ACTIONBAR_UPDATE_USABLE");
  addon.update(0);
  expect(button(addon, 1, 3).color[0] === 1 && button(addon, 1, 3).color[1] === 1, "usable now: painted, no longer dimmed").toBe(true);
});

// A full login (the bars built: createAddon is never scoped) whose saved bar 1 holds `bar` (Lua source).
function loggedInWithBarOne(bar) {
  const addon = createAddon({ savedVariables: `${SETUP_DONE}VanguardDB.profiles = { Default = { ActionBars = { bars = { [1] = ${bar} } } } }\n` });
  addon.eval(ACTIONS_ENV);
  addon.login();
  return addon;
}

it("a bar size that isn't a number, or rows of 0, are dropped at login: the bars build at the shared size, 12 per row", () => {
  for (const bar of ["{ size = 'big' }", "{ size = {} }", "{ size = 0 }", "{ size = -5 }", "{ size = 1/0 }", "{ size = 0/0 }", "{ perRow = 0, buttons = 'x' }", "{ buttons = 200 }", "{ buttons = 13 }", "{ perRow = 2.5 }", "{ size = 5000 }"]) {
    const addon = loggedInWithBarOne(bar);
    expect(addon.eval("return #ns.errors"), `${bar}: no error`).toBe(0);
    const shape = addon.eval('local b = ns.GetModule("ActionBars").settings.bars[1] return { b.size == nil, b.perRow, b.buttons }');
    expect(shape, `${bar}: the defaults fill it in`).toEqual([true, 12, 12]);
    expect(addon.eval("return Vanguard_Bar1Button1:GetWidth()"), `${bar}: the shared size`).toBe(px(addon, 38));
  }
});

// A full login whose saved bars settings hold `fields` (Lua source), returning the shared size and spacing it keeps.
function sharedAfterLogin(fields) {
  const addon = createAddon({ savedVariables: `${SETUP_DONE}VanguardDB.profiles = { Default = { ActionBars = { ${fields} } } }\n` });
  addon.eval(ACTIONS_ENV);
  addon.login();
  return addon.eval('local s = ns.GetModule("ActionBars").settings return { s.size, s.spacing, #ns.errors }');
}

it("H44-8-2 bars: a shared size or spacing outside the sliders' limits is dropped at login, so the defaults fill in", () => {
  for (const field of ["size = 0", "size = -5", "size = 1/0", "size = 0/0", "size = 100000", "size = 20"]) {
    expect(sharedAfterLogin(field), field).toEqual([38, 2, 0]);
  }
  expect(sharedAfterLogin("spacing = 100000"), "spacing 100000").toEqual([38, 2, 0]);
  expect(sharedAfterLogin("size = 44, spacing = 6"), "values inside the limits stay").toEqual([44, 6, 0]);
});

it("H45-5-1 bars: the shared size keeps what setup's screen presets write (to 64), though a bar's own slider ends at 48", () => {
  for (const kept of [50, 55, 62, 64]) expect(sharedAfterLogin(`size = ${kept}, layout = 2`), `size ${kept}`).toEqual([kept, 2, 0]);
  expect(sharedAfterLogin("size = 65, layout = 2"), "65 is past the shared limit").toEqual([38, 2, 0]);
  const bar = loggedInWithBarOne("{ size = 50 }");
  expect(bar.eval('return ns.GetModule("ActionBars").settings.bars[1].size == nil'), "a bar's own size of 50 is still dropped").toBe(true);
});

it("H45-5-51 bars: a saved layout stamp that is not a number is treated as an old profile, at login and in an import", () => {
  for (const stamp of ['"x"', "{}", "0/0"]) {
    const addon = createAddon({ savedVariables: `${SETUP_DONE}VanguardDB.profiles = { Default = { ActionBars = { layout = ${stamp} } } }\n` });
    addon.eval(ACTIONS_ENV);
    addon.login();
    expect(addon.eval('return { #ns.errors, Vanguard_Bar1 ~= nil, ns.GetModule("ActionBars").settings.layout }'), `login with layout ${stamp}`).toEqual([0, true, 2]);
    const read = addon.eval(`local ok, kind, data = pcall(ns.ReadPayload, "parts", { format = ns.PROFILE_FORMAT, ActionBars = { layout = ${stamp} } })
      return { ok, kind, ok and data.ActionBars.layout }`);
    expect(read, `import with layout ${stamp}`).toEqual([true, "parts", 2]);
  }
});

it("an imported string's bar size that isn't a number is dropped before it is saved", () => {
  const addon = loggedIn(ACTIONS_ENV);
  const size = addon.eval(`local kind, data = ns.ReadPayload("parts", { format = ns.PROFILE_FORMAT, ActionBars = { bars = { { size = "big", perRow = 0, buttons = 200 } } } })
    return { kind, data.ActionBars.bars[1].size == nil, data.ActionBars.bars[1].perRow == nil, data.ActionBars.bars[1].buttons == nil }`);
  expect(size, "the payload is cleaned by the migration").toEqual(["parts", true, true, true]);
});

// TEST-ONLY: runs the setter of the shared Action bars card's row `label` with a Lua value, as its control would.
const setSharedOption = (addon, label, lua) => addon.eval(`
  for _, p in ipairs(ns.Options.PAGES) do
    for _, row in ipairs(p.key == "actionbars" and p.rows() or {}) do
      if row[2] == ${JSON.stringify(label)} then
        local i = #row
        while type(row[i]) ~= "function" do i = i - 1 end
        row[i](${lua}) return true
      end
    end
  end
  return false`);

it("A3-2 bars: a burst of usable, cooldown and state events repaints each button once, on the next frame", () => {
  const addon = loggedIn(ACTIONS_ENV);
  const buttons = addon.eval('return #ns.GetModule("ActionBars").buttons');
  // With no buttons every count below is 0 = 0 and the case could not fail (H46-35-101).
  expect(buttons, "the bars are built").toBeGreaterThan(0);
  addon.eval(`__reads = { usable = 0, cooldown = 0, current = 0 }
    local usable, cooldown, current = IsUsableAction, GetActionCooldown, IsCurrentAction
    IsUsableAction = function(...) __reads.usable = __reads.usable + 1 return usable(...) end
    GetActionCooldown = function(...) __reads.cooldown = __reads.cooldown + 1 return cooldown(...) end
    IsCurrentAction = function(...) __reads.current = __reads.current + 1 return current(...) end`);
  for (const event of ["ACTIONBAR_UPDATE_USABLE", "SPELL_UPDATE_USABLE", "ACTIONBAR_UPDATE_COOLDOWN", "ACTIONBAR_UPDATE_COOLDOWN", "ACTIONBAR_UPDATE_STATE", "START_AUTOREPEAT_SPELL"]) addon.fire(event);
  expect(addon.eval("return __reads"), "nothing is read while the burst comes in").toEqual({ usable: 0, cooldown: 0, current: 0 });
  addon.update(0);
  // A state repaint asks IsCurrentAction once a button, for the checked highlight (the flash asks it only of an attack).
  expect(addon.eval("return __reads"), "then each button is read once per part").toEqual({ usable: buttons, cooldown: buttons, current: buttons });
  addon.update(0);
  expect(addon.eval("return __reads.usable"), "and not again on the frame after").toBe(buttons);
});

it("A3-2 bars: a macro's name shows along the bottom of its button, live with Macro names", () => {
  const addon = loggedIn(ACTIONS_ENV + `
    __actions[1].macro = "TEST-ONLY Burst" __actions[3].macro = { __secret = true } __actions[2].macro = "TEST-ONLY Potion"
    -- While __falseIsSecret is on, a false is a hidden value: the harness's secrets are tables (always true), so this is
    -- how a case sees a truth test (\`x and name or ""\`) misread a hidden name the client would raise on.
    local plain = issecretvalue
    __falseIsSecret = false
    issecretvalue = function(v) return (__falseIsSecret and v == false) or plain(v) end
    C_ActionBar.UsesActionText = function(slot) return slot ~= 2 end
    C_ActionBar.GetActionText = function(slot) if __falseIsSecret then return false end return (__actions[slot] or {}).macro end`);
  // Bar 1 button n's macro name text.
  const name = (n) => addon.eval(`return Vanguard_Bar1Button${n}.macroName:GetText()`);
  expect([name(1), name(2), name(4)], "a macro's name; none where the game prints none (a potion's count); none on an empty slot").toEqual(["TEST-ONLY Burst", "", ""]);
  expect(addon.eval("return Vanguard_Bar1Button3.macroName:GetText().__secret"), "a hidden name goes to the label as it is").toBe(true);
  addon.eval("__falseIsSecret = true");
  addon.fire("UPDATE_MACROS");
  expect(addon.eval("local text = Vanguard_Bar1Button1.macroName:GetText() __falseIsSecret = false return text == false"),
    "a hidden name is handed on, never truth-tested (a false hidden value is not read as no name)").toBe(true);
  addon.fire("UPDATE_MACROS");
  expect(addon.eval("local t = Vanguard_Bar1Button1.macroName return { t.__points.BOTTOMLEFT.rel == Vanguard_Bar1Button1, t.__points.BOTTOMRIGHT.rel == Vanguard_Bar1Button1, t.__noWrap }"),
    "one line pinned to both bottom corners, so a long name is cut at the button's edge").toEqual([true, true, true]);
  addon.eval('__actions[1].macro = "TEST-ONLY Renamed"');
  addon.fire("UPDATE_MACROS");
  expect(name(1), "editing the macro renames the button").toBe("TEST-ONLY Renamed");
  setCombat(addon, true);
  expect(setSharedOption(addon, "Macro names", "false") && name(1), "turned off, in combat too: no name").toBe("");
  setSharedOption(addon, "Macro names", "true");
  expect(name(1), "turned on again: the name is back").toBe("TEST-ONLY Renamed");
});

it("A3-2 bars: a client that cannot say whether an action prints its name still shows a macro's", () => {
  const addon = loggedIn(ACTIONS_ENV + '__actions[1].macro = "TEST-ONLY Burst" GetActionText = function(slot) return (__actions[slot] or {}).macro end C_ActionBar.GetActionText = nil');
  expect([addon.eval("return Vanguard_Bar1Button1.macroName:GetText()"), addon.eval("return Vanguard_Bar1Button2.macroName:GetText()")], "the global's answer; nothing for no text").toEqual(["TEST-ONLY Burst", ""]);
});

it("A3-2 bars: Key text off takes the key off every button at once, and on puts it back", () => {
  const addon = loggedIn(ACTIONS_ENV);
  setCombat(addon, true);
  expect(setSharedOption(addon, "Key text", "false") && [button(addon, 1, 1).hotkey, button(addon, 2, 1).hotkey], "off, in combat too: no key text").toEqual(["", ""]);
  expect(addon.eval("return __overrides['1']"), "the key still clicks the button").toBe("Vanguard_Bar1Button1:Keybind");
  addon.fire("UPDATE_BINDINGS");
  setCombat(addon, false);
  expect(button(addon, 1, 1).hotkey, "and stays off when the bindings are applied again").toBe("");
  setSharedOption(addon, "Key text", "true");
  expect([button(addon, 1, 1).hotkey, button(addon, 2, 1).hotkey], "on: the keys are back").toEqual(["1", "CM4"]);
});

it("A3-2 bars: Button spacing lays every bar out again without a reload, after the fight in one", () => {
  const addon = loggedIn(STACK_ENV);
  // Bar 2 button 2's x offset, bar 2's width, and the stack's default y offsets of bars 1 to 3.
  const shape = () => [addon.eval("local _, _, _, x = Vanguard_Bar2Button2:GetPoint(1) return x"), addon.eval("return Vanguard_Bar2:GetWidth()"), stackY(addon).slice(0, 3)];
  expect(shape(), "the default 2 px").toEqual([40, 12 * 40 - 2, [100, 62, 24]]);
  setCombat(addon, true);
  setSharedOption(addon, "Button spacing", 6);
  setSharedOption(addon, "Button spacing", 8);
  expect([shape()[0], addon.eval("return ns.QueuedCount()")], "in combat the bars wait (secure frames), one entry however often the slider moves").toEqual([40, 1]);
  setCombat(addon, false);
  expect(shape(), "then 8 px between the buttons, and the stack follows the bars' new heights").toEqual([46, 12 * 46 - 8, [100, 62, 24]]);
  setSharedOption(addon, "Button spacing", 0);
  expect(shape()[0], "0: the buttons touch, at once out of combat").toBe(38);
});

it("A3-2 bars: a saved spacing that is not a number of 0 or more is dropped at login", () => {
  for (const spacing of ["'wide'", "-1", "1/0", "0/0"]) {
    const addon = loggedIn(ACTIONS_ENV, { savedVariables: `VanguardDB = { profiles = { Default = { ActionBars = { spacing = ${spacing} } } } }` });
    expect([addon.eval("return #ns.errors"), addon.eval('return ns.GetModule("ActionBars").settings.spacing')], `${spacing}: the default`).toEqual([0, 2]);
  }
});

// TEST-ONLY: slot 1 (current in ACTIONS_ENV) is the attack action; slot 2 repeats while __repeat is set.
const ATTACK_ENV = ACTIONS_ENV + `
  C_ActionBar.IsAttackAction = function(slot) return slot == 1 end
  IsAutoRepeatAction = function(slot) return slot == 2 and __repeat == true end`;
// Whether bar 1 button n's attack flash shows, and whether the flash ticker runs.
const flash = (addon, n) => addon.eval(`return Vanguard_Bar1Button${n}.flash:IsShown()`);
const ticking = (addon) => addon.eval('return ns.ticker.vgJobs["action bar flash"] ~= nil');

it("A3-2 bars: auto-attack flashes its button on and off every 0.4 s, and the flash stops with it", () => {
  const addon = loggedIn(ATTACK_ENV);
  expect([flash(addon, 1), flash(addon, 2), ticking(addon)], "auto-attack on: its button lights at once; other buttons don't").toEqual([true, false, true]);
  addon.update(0.4);
  expect(flash(addon, 1), "0.4 s later it goes dark").toBe(false);
  addon.update(0.4);
  expect(flash(addon, 1), "and lights again").toBe(true);
  addon.eval("__actions[1].current = false");
  addon.fire("PLAYER_LEAVE_COMBAT");
  addon.update(0);
  expect(flash(addon, 1), "auto-attack off: dark at once").toBe(false);
  addon.update(0.4);
  expect(ticking(addon), "and the ticker stops on its next beat").toBe(false);
  expect(addon.eval("local f, b = Vanguard_Bar1Button1.flash, Vanguard_Bar1Button1 return { f.__layer, f.__points.TOPLEFT.rel == b.icon, f.__points.BOTTOMRIGHT.rel == b.icon }"),
    "a wash over the icon, under the texts").toEqual(["ARTWORK", true, true]);
});

it("A3-2 bars: Auto Shot flashes while it repeats, and a hidden answer flashes nothing", () => {
  const addon = loggedIn(ATTACK_ENV);
  addon.eval("__repeat = true");
  addon.fire("START_AUTOREPEAT_SPELL");
  addon.update(0);
  expect(flash(addon, 2), "auto-repeat on: its button lights").toBe(true);
  addon.eval("__repeat = false");
  addon.fire("STOP_AUTOREPEAT_SPELL");
  addon.update(0);
  expect(flash(addon, 2), "off: dark").toBe(false);
  addon.eval("C_ActionBar.IsAttackAction = function() return { __secret = true } end IsAutoRepeatAction = function() return { __secret = true } end");
  addon.fire("PLAYER_ENTER_COMBAT");
  addon.update(0);
  expect([flash(addon, 1), flash(addon, 2)], "the client hides the answers: no flash").toEqual([false, false]);
});

it("A3-2 bars: with Reduce motion the attack flash stays lit instead of blinking", () => {
  const addon = loggedIn(ATTACK_ENV);
  addon.eval("ns.Theme.Settings().reduceMotion = true");
  addon.update(0.4);
  expect(flash(addon, 1), "a beat later it is still lit").toBe(true);
  addon.update(0.4);
  expect(flash(addon, 1), "and the next").toBe(true);
});

it("H45-22-80 bars: a DataBars layout stamp that is not a number is migrated, not an error that stops the module", () => {
  for (const layout of ["'x'", "{}"]) {
    const addon = loggedIn(ACTIONS_ENV, { savedVariables: `VanguardDB.profiles = { Default = { DataBars = { layout = ${layout}, width = 476 } } }` });
    expect(addon.eval("return { ns.GetModule('DataBars').enabled, ns.GetModule('DataBars').settings.layout, ns.GetModule('DataBars').settings.width }"), `layout ${layout}`).toEqual([true, 2, 478]);
  }
});

// TEST-ONLY: one click edge on bar 1 button 2. The stub flips an enabled CheckButton's check before OnClick, as the
// client does (Blizzard_Transmog.lua:1961-1967 reads the flipped state in OnClick), so the check a case reads is
// only right when PostClick puts it back to the truth. Returns it.
const clickEdge = (addon, down) => addon.eval(`local b = Vanguard_Bar1Button2 b:Click("LeftButton", ${down}) return b:GetChecked()`);

// The game's action buttons put the check right after every click (/home/user/blizz/forever/Interface/AddOns/
// Blizzard_ActionBar/Mainline/ActionButtonTemplate.xml:178 PostClick ->
// Shared/ActionButton.lua:1567-1569 -> UpdateState :715-719); Vanguard's do the same.
it("H46-18-1 bars: a key held through the start of a cast keeps the button lit after the release", () => {
  const addon = loggedIn(ACTIONS_ENV);
  clickEdge(addon, "true");
  addon.eval("__actions[2].current = true");
  addon.fire("ACTIONBAR_UPDATE_STATE");
  addon.update(0);
  expect(clickEdge(addon, "false"), "the release leaves the current action lit").toBe(true);
  addon.update(1);
  expect(addon.eval("return Vanguard_Bar1Button2:GetChecked()"), "and it stays lit while it is current").toBe(true);
});

it("H46-18-1 bars: a press slid off the button leaves a not-current action unlit", () => {
  const addon = loggedIn(ACTIONS_ENV);
  expect(clickEdge(addon, "true"), "the press does not light it").toBe(false);
  addon.update(1);
  expect(addon.eval("return Vanguard_Bar1Button2:GetChecked()"), "nor does anything later").toBe(false);
});

// H49-31: a button's icon sits one screen pixel inside its border at the bar's Scale, also for a Scale saved in the
// profile (applied after the buttons are built) and after a later UI scale change.
const ICON_INSET = `
  local b = Vanguard_Bar1.vgButtons[1]
  return { x = b.icon.__points.TOPLEFT.x, px = ns.Theme.Pixel(b), scale = Vanguard_Bar1:GetScale() }`;

it("a button icon is one pixel inside at a bar Scale saved in the profile", () => {
  const addon = loggedIn(ACTIONS_ENV + "\n__wfgStub.setScreen(1920, 1080)", { savedVariables: "VanguardDB.profiles.Default = { positions = { bar1 = { scale = 1.25 } } }\n" });
  addon.advance(1);
  const r = addon.eval(ICON_INSET);
  expect(r.scale).toBe(1.25);
  expect(r.x).toBeCloseTo(r.px, 5);
});

it("a button icon stays one pixel inside after a bar Scale or UI scale change", () => {
  const addon = loggedIn(ACTIONS_ENV + "\n__wfgStub.setScreen(1920, 1080)");
  addon.eval("Vanguard_Bar1:SetScale(1.5) UIParent:SetScale(0.8) ns.Theme.Rescale()");
  addon.advance(1);
  const r = addon.eval(ICON_INSET);
  expect(r.x).toBeCloseTo(r.px, 5);
});

// H49-R1: with Pixel-perfect scale on, the pixel scale is applied after the modules build at login, so an inset
// taken while building must be placed again for it.
it("a button icon is one pixel inside once Pixel-perfect scale is applied at login", () => {
  const addon = loggedIn(ACTIONS_ENV + "\n__wfgStub.setScreen(1920, 1080)", { savedVariables: "VanguardDB.profiles.Default = { theme = { pixelScale = true } }\n" });
  addon.advance(1);
  const r = addon.eval(ICON_INSET);
  expect(addon.eval("return UIParent:GetScale()")).toBeCloseTo(768 / 1080, 5);
  expect(r.x).toBeCloseTo(r.px, 5);
});

// The game's own bar buttons act on a mouse click's release: ActionBarActionButtonMixin:TriggerSecureClick passes
// isSecureAction for the mouse (Interface/AddOns/Blizzard_ActionBar/Shared/ActionButton.lua, both clients). An addon
// button's SecureActionButton_OnClick never gets it, so it goes by the useOnKeyDown attribute, read before the
// ActionButtonUseKeyDown setting (SecureActionButton_ShouldUseOnKeyDown, Interface/AddOns/Blizzard_FrameXML/
// SecureTemplates.lua), which Vanguard's click wrap sets for each click (stub.secureActs runs the wrap first).
it("H65-b-1 a mouse click on a bar button acts on release; a key follows Cast action keybinds on key down", () => {
  const addon = loggedIn(ACTIONS_ENV);
  // The button each phase of a click of `click` on bar 1's second button runs its action with: [press, release], false
  // for a phase that does nothing (stub.secureActs passes on the button the wrap's snippet returns, as Wrapped_Click does).
  const acts = (click) => Object.values(addon.eval(`local b = Vanguard_Bar1Button2
    return { __wfgStub.secureActs(b, "${click}", true), __wfgStub.secureActs(b, "${click}", false) }`));
  expect([acts("LeftButton"), acts("RightButton"), acts("Keybind")], "key down on (the default): the mouse on release, a key on its press, as LeftButton on a plain slot").toEqual([[false, "LeftButton"], [false, "RightButton"], ["LeftButton", false]]);
  addon.eval('SetCVar("ActionButtonUseKeyDown", "0")');
  expect([acts("LeftButton"), acts("Keybind")], "key down off: both on release").toEqual([[false, "LeftButton"], [false, "LeftButton"]]);
  expect(addon.eval("return __overrides['1']"), "a key clicks the button with the key's own button").toBe("Vanguard_Bar1Button1:Keybind");
});

it("H65-b-1 a Shift-drag off a locked bar button picks the action up without using it", () => {
  const addon = loggedIn(ACTIONS_ENV + "IsShiftKeyDown = function() return true end");
  const out = addon.eval(`local b = Vanguard_Bar1Button2
    local acts = __wfgStub.secureActs(b, "LeftButton", true)
    b:GetScript("OnDragStart")(b)
    return { acts, __picked, ns.Settings("ActionBars").lockButtons }`);
  expect(out, "the press that starts the drag runs nothing; the drag picks slot 2 up from the locked bar").toEqual([false, 2, true]);
});
