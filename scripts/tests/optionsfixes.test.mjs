// optionsfixes: the Common problems tab of the General page (Core/OptionsFixes.lua, docs/design/PLAYER-NEEDS.md E1),
// Vanguard's real Lua in the TEST-ONLY headless client (scripts/lib/lua-harness.mjs): every problem points to a row
// both clients have, a click opens that row, /vg fix opens the tab, and setup's All set step points to it.

import { expect, it } from "vitest";
import { createAddon, FOREVER_CLIENT, RETAIL_CLIENT } from "../lib/lua-harness.mjs";
import { CLICK_LUA, SETUP_DONE, loggedIn } from "./helpers.mjs";

// Lua: the shown options page's view.
const VIEW = `local view for _, c in ipairs({ Vanguard_Options:GetChildren() }) do if c.cards and c:IsShown() then view = c end end`;

// Every fix as "problem|page|caption|found": whether this client has the row it points to.
const FIXES = `local out = {}
  for _, g in ipairs(ns.Options.Fixes.GROUPS) do for _, f in ipairs(g[2]) do
    out[#out + 1] = table.concat({ f[1], f[2], f[3], tostring(ns.Options.FindRow(f[2], f[3]) ~= nil) }, "|")
  end end
  return out`;

// The shown problem rows: { problem, fix name } each, in order.
const problemRows = (addon) => Object.values(addon.eval(`${VIEW} local out = {}
  for _, w in ipairs(__wfgStub.frames) do if w.source and w.source[1] == "fix" and w:IsVisible() then out[#out + 1] = { w.label:GetText(), w.fix:GetText() } end end
  return out`));

// Clicks the problem row whose problem is `problem`.
const clickProblem = (addon, problem) => addon.eval(`for _, w in ipairs(__wfgStub.frames) do
  if w.source and w.source[1] == "fix" and w.source[2] == "${problem}" and w:IsVisible() then w:GetScript("OnClick")(w, "LeftButton") return end end`);

// The marked row's caption, the page shown and the tab shown.
const landed = (addon) => addon.eval(`${VIEW} local marked
  for _, w in ipairs(__wfgStub.frames) do if w.found and w.found == Vanguard_Options.found and w.found:IsShown() then marked = w.caption end end
  local tab for _, s in ipairs(view.sheets) do if s:IsShown() then tab = s.tabName end end
  return { marked or "none", ns.Options.current, tab or "none" }`);

it("common problems: every problem points to a row both clients have, in 40 characters or fewer, 5 to a group at most", () => {
  for (const client of [FOREVER_CLIENT, RETAIL_CLIENT]) {
    const addon = createAddon({ client, savedVariables: SETUP_DONE });
    addon.login();
    const fixes = Object.values(addon.eval(FIXES)).map((line) => line.split("|"));
    expect(fixes.filter((f) => f[3] !== "true").map((f) => f[2]), "a fix whose row this client lacks").toEqual([]);
    expect(fixes.filter((f) => f[0].length > 40).map((f) => f[0]), "a problem is a caption: 40 characters at most").toEqual([]);
    expect(fixes.length, "sixteen problems").toBe(16);
    expect(Object.values(addon.eval("local n = {} for i, g in ipairs(ns.Options.Fixes.GROUPS) do n[i] = #g[2] end return n")).every((n) => n <= 5), "five at most under a label").toBe(true);
  }
});

it("common problems: /vg fix opens General on its Common problems tab, each problem with its fix's name", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.slash("fix");
  expect(addon.eval(`${VIEW} local names = {} for i, s in ipairs(view.sheets) do names[i] = s.tabName end return { ns.Options.current, names, view.sheets[4]:IsShown() }`),
    "General, the Common problems tab shown (What Vanguard remembers comes after it)").toEqual(["general", ["Look", "HUD", "Layout", "Common problems", "Remembered"], true]);
  const shown = problemRows(addon);
  expect(shown.length, "sixteen rows").toBe(16);
  expect(shown[0], "the first: everything too big, fixed by Fit my screen").toEqual(["Everything is too big", "Fit my screen"]);
  expect(shown.find((r) => r[0] === "Chat is full of gold sellers"), "a problem names its fix").toEqual(["Chat is full of gold sellers", "Filter chat"]);
});

it("common problems: a click opens the fix's page and tab, scrolled to its row and marked", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.slash("fix");
  clickProblem(addon, "Chat is full of gold sellers");
  expect(landed(addon), "the Chat page, its Chat watch tab, Filter chat marked").toEqual(["Filter chat", "chat", "Chat watch"]);
  addon.slash("fix");
  clickProblem(addon, "Text is hard to read");
  expect(landed(addon), "a fix on General itself: its Look tab, Text size marked").toEqual(["Text size", "general", "Look"]);
  addon.slash("fix");
  clickProblem(addon, "How long is this flight?");
  expect(landed(addon), "a row that applies on reload is found by its name").toEqual(["Flight timer", "town", "Trade"]);
  addon.slash("fix");
  clickProblem(addon, "Everything is too big");
  expect(landed(addon), "Fit my screen, under Graphics on the Layout tab").toEqual(["Fit my screen", "general", "Layout"]);
});

it("common problems: a fix whose row is gone opens its page", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval(`ns.Options.Fixes.Open({ "TEST-ONLY", "chat", "TEST-ONLY no such row" })`);
  expect(addon.eval("return { Vanguard_Options:IsShown(), ns.Options.current }"), "the Chat page").toEqual([true, "chat"]);
});

it("common problems: a row's tip says what the fix does", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.slash("fix");
  const tip = addon.eval(`for _, w in ipairs(__wfgStub.frames) do if w.source and w.source[1] == "fix" and w.source[2] == "Everything is too big" then
    w:GetScript("OnEnter")(w) return GameTooltip.__lines[1].text end end`);
  expect(tip, "the tip").toMatch(/^Sets the UI scale, action buttons, raid tiles and text setup suggests for your screen/);
});

it("common problems: /vg help lists /vg fix", () => {
  const addon = loggedIn();
  addon.slash("help");
  expect(addon.chat().some((line) => /fix +common problems/.test(line)), "the help line").toBe(true);
});

it("common problems: setup's All set step points to the tab, under its list, inside the page", () => {
  const addon = loggedIn("", { firstRun: true });
  for (let i = 0; i < 8; i += 1) addon.eval('local b = Vanguard_Setup.next b:GetScript("OnClick")(b, "LeftButton")');
  const later = addon.eval(`local p = Vanguard_Setup.pages.done
    return { p.later:IsShown(), p.later:GetText(), p.later:GetTop() < p.question:GetBottom(), p.later:GetBottom() >= p:GetBottom() - 0.01 }`);
  expect(later, "the line shows under the list, inside the page").toEqual([true, "Something not right later? Common problems, a tab of General in /vg, points to the setting that fixes it (/vg fix).", true, true]);
});
