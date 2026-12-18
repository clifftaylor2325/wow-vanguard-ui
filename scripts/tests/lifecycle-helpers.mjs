// TEST-ONLY helpers for the module lifecycle (Core/Modules.lua, docs/design/MODULE-LIFECYCLE.md 4.3): the addon's
// footprint (what it has registered and shows), and the three cases every live module gets: switched off it leaves
// what a login with it off leaves, switched on late it equals a login with it on, and toggled three times it makes
// nothing new and writes nothing to the saved variables. A conversion batch calls lifecycleCases once per module it converts.

import { expect, it } from "vitest";

// Lua run in the addon's state: handler counts per event (ns.HandlerCounts), ticker keys, the events each addon frame
// listens for, the addon frames shown under a parent (by name or kind; a parentless unit event frame kept as a
// spare draws nothing), frames with a state driver, mover keys, open gates, and how many frames and hooks (hooksecurefunc, HookScript) there are.
// Also the work that keeps running by itself: the addon frames whose OnUpdate the client runs (visible ones, by name or
// kind) and the C_Timer tickers still going (world.runningTickers; a pending one-shot ends by itself and is not counted).
const FOOTPRINT = `
  local stub = __wfgStub
  local out = { handlers = ns.HandlerCounts(), tickers = {}, events = {}, shown = {}, updaters = {}, drivers = 0, movers = {}, gates = 0 }
  out.timers = __wfgWorld.runningTickers()
  for key in pairs(ns.ticker.vgJobs) do out.tickers[#out.tickers + 1] = type(key) == "table" and "table" or tostring(key) end
  for _, w in ipairs(stub.frames) do
    if stub.addonMade(w) then
      for event in pairs(w.__events) do out.events[#out.events + 1] = event end
      if w.__parent and w:IsVisible() then out.shown[#out.shown + 1] = w.__name or w.__kind end
      if w.__scripts.OnUpdate and w:IsVisible() then out.updaters[#out.updaters + 1] = w.__name or w.__kind end
      if w.__states and next(w.__states) then out.drivers = out.drivers + 1 end
    end
  end
  for i, m in ipairs(ns.MoverList()) do out.movers[i] = m.key end
  for _, list in ipairs({ out.tickers, out.events, out.shown, out.updaters, out.movers }) do table.sort(list) end
  for _, name in ipairs(ns.ModuleNames()) do
    local scope = ns.GetModule(name).scope
    if scope and scope.on then out.gates = out.gates + scope.gateCount end
  end
  out.frames, out.hooks = #stub.frames, stub.hooks or 0
  return out
`;

// The addon's footprint now; without the frame and hook counts unless asked (a stopped module's frames and its
// installed hooks stay: the client never frees a frame or takes a hook off; they count for growth, not for off).
export function footprint(addon, { frames = false } = {}) {
  const f = addon.eval(FOOTPRINT);
  if (!frames) delete f.frames;
  if (!frames) delete f.hooks;
  return f;
}

// The saved variables now (the account's and the character's), as plain data.
export const savedNow = (addon) => addon.eval("return { account = VanguardDB, character = VanguardCharDB }");

// Lua for a saved-variables tail that sets `name`'s switch in the Default profile (`on` is "true" or "false").
const moduleSwitch = (name, on) => `\nVanguardDB = VanguardDB or {}
VanguardDB.profiles = VanguardDB.profiles or {}
VanguardDB.profiles.Default = VanguardDB.profiles.Default or {}
VanguardDB.profiles.Default.modules = VanguardDB.profiles.Default.modules or {}
VanguardDB.profiles.Default.modules.${name} = ${on}`;

// Lua for a saved-variables tail that switches `name` off in the Default profile.
export const moduleOff = (name) => moduleSwitch(name, "false");
// The same, switching it on: for a module that starts off (def.off) until the player asks for it.
export const moduleOn = (name) => moduleSwitch(name, "true");

// Lua that switches a module off and on.
const toggle = (name) => `ns.SetModuleEnabled("${name}", false) ns.SetModuleEnabled("${name}", true)`;

// Switched off, `name` leaves what a login with it off leaves: no handler, ticker, subscription, shown frame,
// driver, mover or gate of its own.
function offCase(name, login) {
  it(`lifecycle: ${name} switched off leaves what a login with it off leaves`, () => {
    const offAtLogin = footprint(login(moduleOff(name)));
    const addon = login("");
    addon.eval(`ns.SetModuleEnabled("${name}", false)`);
    expect(footprint(addon)).toEqual(offAtLogin);
  });
}

// Switched on late, `name` has the footprint of a login with it on, frames included.
function lateCase(name, login) {
  it(`lifecycle: ${name} switched on late equals a login with it on`, () => {
    const onAtLogin = footprint(login(""), { frames: true });
    const addon = login(moduleOff(name));
    addon.eval(`ns.SetModuleEnabled("${name}", true)`);
    expect(footprint(addon, { frames: true })).toEqual(onAtLogin);
  });
}

// Toggled three times, `name` makes no new frame, handler or gate (the build-once rule), and leaves the saved variables
// as they were, its own switch written on (a stop or start writes nothing of the player's: settings, spots, data).
function toggleCase(name, login) {
  it(`lifecycle: ${name} toggled three times makes no new frame, handler or gate`, () => {
    const addon = login("");
    addon.eval(`ns.Settings("modules")["${name}"] = true`);
    const first = footprint(addon, { frames: true }), saved = savedNow(addon);
    for (let i = 0; i < 3; i++) addon.eval(toggle(name));
    expect(footprint(addon, { frames: true })).toEqual(first);
    expect(savedNow(addon), "the saved variables as they were").toEqual(saved);
  });
}

// The three lifecycle cases for the live module `name`. login(saved) returns the addon logged in, with `saved`
// appended to its saved variables (moduleOff(name) for a login with the module off).
export function lifecycleCases(name, login) {
  offCase(name, login);
  lateCase(name, login);
  toggleCase(name, login);
}
