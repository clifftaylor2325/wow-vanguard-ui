// options-budget: how the options pages group their rows (real Lua in the TEST-ONLY headless client; the style guide's
// grouping rules, docs/design/STYLE-GUIDE.md, from the suggestions report's G1, G2 and G4, Cliff's pick 2026-12-06).
//
// A page is one scrolling column of cards; a tab is kept for a mode or a tool (G1): a tab holds 8 or more rows, unless
// it is a tool with its own screen or its page has a tab per mode (O.TAB_GROUPS' each). A card of more than 6 rows has
// group labels, no more than 5 rows under each (G2). A fold is kept only on a card that would pass one screen open
// (G4). The cards that break the label rule are listed in options-budget-baseline.json with their longest unlabelled
// run of rows, and the list only shrinks: a card not listed fails, a card listed with a shorter run must be lowered (or
// taken out). VG_BUDGET_WRITE=1 rewrites the list from what the cards show; use it only to take out or lower what a
// change fixed, never to let a card in. It refuses a card that is not listed yet (budgetWritten).

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { budgetWritten } from "../lib/baselines.mjs";
import { createAddon, FOREVER_CLIENT, RETAIL_CLIENT } from "../lib/lua-harness.mjs";
import { CLICK_LUA, SETUP_DONE, loggedIn } from "./helpers.mjs";

const BASELINE = path.join(path.dirname(fileURLToPath(import.meta.url)), "options-budget-baseline.json");
// A tab's fewest rows; a card's most rows with no label, and a label's most rows under it.
const TAB_ROWS = 8;
const CARD_ROWS = 6;
const GROUP_ROWS = 5;
// The tabs that are tools with a screen of their own, so they keep a tab with few rows ("page / tab").
const TOOL_TABS = ["actionbars / Your keys", "clickcast / Click casting", "clickcast / Try it", "feedback / Test mode"];

// Lua: every built page's sheets and cards, as one line per card: "page|tab|card|rows|longest run|fold|open height|view
// height|each". A row is a setting or a button: notes, group labels and list rows (a module, a buff to pick) are not
// counted; a group label ends a run.
const CARDS = `
local O = ns.Options
local SKIP = { text = true, subhead = true, module = true, buffpick = true }
local out = {}
local function emit(page, view, sheet, card)
  local rows, run, longest = 0, 0, 0
  for _, row in ipairs(card.rows) do
    if row[1] == "subhead" then run = 0 elseif not SKIP[row[1]] then rows, run = rows + 1, run + 1 longest = math.max(longest, run) end
  end
  local open = card.fold and math.floor(card.span.open) or 0
  local each = O.TAB_GROUPS[page.key] and O.TAB_GROUPS[page.key].each or false
  out[#out + 1] = table.concat({ page.key, sheet.tabName or "", ns.English(card.name or "") or card.name or "", rows, longest, tostring(card.fold ~= nil), open, math.floor(view:GetHeight()), tostring(each) }, "|")
end
for _, page in ipairs(O.PAGES) do
  O.Show(page.key)
  local view
  for _, c in ipairs({ Vanguard_Options:GetChildren() }) do if c.cards and c:IsShown() then view = c end end
  for _, sheet in ipairs(view.sheets) do for _, card in ipairs(sheet.cards) do emit(page, view, sheet, card) end end
end
return table.concat(out, "\\n")
`;

// Every card on one client (named): { client, page, tab, card, rows, run, fold, open, view, each } each.
function cardsOn(client, name) {
  const addon = createAddon({ client, savedVariables: SETUP_DONE });
  addon.login();
  return addon.eval(CARDS).split("\n").map((line) => {
    const [page, tab, card, rows, run, fold, open, view, each] = line.split("|");
    return { client: name, page, tab, card, rows: Number(rows), run: Number(run), fold: fold === "true", open: Number(open), view: Number(view), each: each === "true" };
  });
}

const CARDS_BOTH = [...cardsOn(FOREVER_CLIENT, "Forever"), ...cardsOn(RETAIL_CLIENT, "Retail")];

it("options tabs (G1): a tab holds 8 or more rows, unless it is a tool with its own screen or one mode of a page of modes", () => {
  const tabs = {};
  for (const c of CARDS_BOTH.filter((c) => c.tab !== "" && !c.each)) tabs[`${c.page} / ${c.tab}|${c.client}`] = (tabs[`${c.page} / ${c.tab}|${c.client}`] ?? 0) + c.rows;
  // A tab's rows on the client that has the most of them: a tab is laid out for WoW Forever, and Retail leaves out
  // the cards of what it lacks (Casts and timers has no Readouts or Combat timers there), so a tab may run short.
  const most = {};
  for (const [key, rows] of Object.entries(tabs)) most[key.split("|")[0]] = Math.max(most[key.split("|")[0]] ?? 0, rows);
  const short = Object.entries(most).filter(([name, rows]) => rows < TAB_ROWS && !TOOL_TABS.includes(name)).map(([name]) => name);
  expect(short, "tabs too short to be a tab: make their cards part of the page's one scroll (Core/OptionsTabs.lua)").toEqual([]);
});

// The cards that break the label rule, by "page / card", with their longest run of rows under no label (the most on
// either client).
function unlabelled() {
  const found = {};
  for (const c of CARDS_BOTH) {
    if (c.rows > CARD_ROWS && c.run > GROUP_ROWS) found[`${c.page} / ${c.card}`] = Math.max(found[`${c.page} / ${c.card}`] ?? 0, c.run);
  }
  return Object.fromEntries(Object.entries(found).sort());
}

it("options labels (G2): a card of more than 6 rows has group labels, 5 rows at most under each, or is listed in the baseline", () => {
  const found = unlabelled();
  const known = JSON.parse(fs.readFileSync(BASELINE, "utf8"));
  if (process.env.VG_BUDGET_WRITE) return void fs.writeFileSync(BASELINE, JSON.stringify(budgetWritten(known, found), null, 2) + "\n");
  const grew = Object.keys(found).filter((name) => found[name] > (known[name] ?? GROUP_ROWS));
  const fixed = Object.keys(known).filter((name) => (found[name] ?? GROUP_ROWS) < known[name]);
  expect(grew, `cards with a run of more than ${GROUP_ROWS} rows under no label: add { "subhead", L["..."] } rows`).toEqual([]);
  expect(fixed, "cards that run shorter than their baseline: lower or remove them in options-budget-baseline.json (VG_BUDGET_WRITE=1)").toEqual([]);
});

it("options fold (G4): a card folds only when its rows open would pass one screen of the page", () => {
  const roomy = CARDS_BOTH.filter((c) => c.fold && c.open <= c.view).map((c) => `${c.page} / ${c.card} (${c.open} of ${c.view})`);
  expect([...new Set(roomy)], "folds on cards that fit open: take O.Essential off their rows and label the groups instead").toEqual([]);
});

// The Raid frames page open on its first tab; the first tab's fold line and its rows, as Lua helpers.
const RAID = `
  ns.Options.Show("raid")
  local card
  for _, w in ipairs(__wfgStub.frames) do if w.foldRows and w.child.pageKey == "raid" then card = w end end
  local function visibleRows() local n = 0 for _, w in ipairs(card.foldRows) do if w:IsVisible() then n = n + 1 end end return n end
`;

it("options fold: Raid frames opens on its essential rows and a More settings line with the count", () => {
  const addon = loggedIn(CLICK_LUA);
  const state = addon.eval(`${RAID} return { card.fold.text.__text, card.fold.count.__text, #card.foldRows, visibleRows(), card.fold.collapsed, #card.rows }`);
  expect(state, "the line, 15 rows folded away of 22 (and their 5 group labels), none showing").toEqual(["MORE SETTINGS", "15", 20, 0, true, 29]);
  const shown = addon.eval(`${RAID} local n = 0 for _, w in ipairs(__wfgStub.frames) do if w.card == card and not w.folded and w.source and w:IsVisible() then n = n + 1 end end return n`);
  expect(shown, "7 rows show, under their 2 labels").toBe(9);
});

it("options fold: pressing the line opens the rest below it, and again folds it, the card growing and shrinking with it", () => {
  const addon = loggedIn(CLICK_LUA);
  const closed = addon.eval(`${RAID} return card.height`);
  const opened = addon.eval(`${RAID} card.fold.__scripts.OnClick(card.fold, "LeftButton") return { visibleRows(), card.height, card.fold.collapsed, card:GetHeight() }`);
  expect(opened.slice(0, 1).concat(opened[2]), "all 15 show, with their labels, and the chevron opens").toEqual([20, false]);
  expect(opened[1], "the card is taller by the 15 rows").toBeGreaterThan(closed + 15 * 20);
  expect(opened[3], "and the frame follows its height").toBe(opened[1]);
  const folded = addon.eval(`${RAID} card.fold.__scripts.OnClick(card.fold, "LeftButton") return { visibleRows(), card.height }`);
  expect(folded, "pressing again folds them and gives the height back").toEqual([0, closed]);
});

it("options fold: a folded row found by search, a link or OpenHit opens its fold, and the fold stays open for the session", () => {
  const addon = loggedIn(CLICK_LUA);
  const revealed = addon.eval(`${RAID} local row for _, w in ipairs(card.foldRows) do if w.caption == "Power bar" then row = w end end
    return { row:IsVisible(), ns.Options.RevealRow(row), card.fold.collapsed }`);
  expect(revealed, "Power bar sits in the fold; revealing it opens the fold").toEqual([false, true, false]);
  const again = addon.eval(`ns.Options.Show("general") ${RAID} return card.fold.collapsed`);
  expect(again, "leaving the page and coming back keeps it open").toBe(false);
  addon.eval('ns.Options.JumpTo("Leader and assistant marks")');
  expect(addon.eval("return Vanguard_Options.found:IsShown()"), "a jump to a folded row finds it").toBe(true);
});

it("options fold: an opened card is kept for this character, so it opens the same after a reload", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval(`${RAID} card.fold.__scripts.OnClick(card.fold, "LeftButton")`);
  const kept = addon.eval("local n = 0 for _ in pairs(VanguardCharDB.openFolds) do n = n + 1 end return n");
  expect(kept, "the open card is noted in the character's saved variables").toBe(1);
  const saved = `VanguardCharDB = { openFolds = { ["raid\\nRaid frames"] = true } }`;
  const after = loggedIn(CLICK_LUA, { savedVariables: saved });
  expect(after.eval(`${RAID} return { card.fold.collapsed, visibleRows() }`), "the next session opens it as it was left").toEqual([false, 20]);
});

it("H24-2-1 options fold: folding the card with the mouse lets go of a keyboard row inside it, so Enter goes on to the game and the row is unchanged", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval(`${RAID} card.fold.__scripts.OnClick(card.fold, "LeftButton")`);
  addon.eval(`${RAID} for i = 1, 60 do Vanguard_Options.__scripts.OnKeyDown(Vanguard_Options, "TAB")
    local w = Vanguard_Options.focusRow if w and w.folded and w.source then __row = w break end end`);
  expect(addon.eval("return __row ~= nil and __row:IsVisible()"), "the keyboard is on a folded row").toBe(true);
  addon.eval(`${RAID} card.fold.__scripts.OnClick(card.fold, "LeftButton")`);
  addon.key("Vanguard_Options", "ENTER");
  expect(addon.eval("return { __row:IsVisible(), ns.Options.RowChanged(__row.source), Vanguard_Options.focusRow == nil }"), "hidden, not flipped, let go").toEqual([false, false, true]);
});

it("options fold: the fold line wears the accent dot while a folded row is changed, and Tab reaches the line", () => {
  const addon = loggedIn(CLICK_LUA);
  expect(addon.eval(`${RAID} return card.fold.changed:IsShown()`), "no dot with every folded row at its default").toBe(false);
  addon.eval('__click("Power bar")');
  expect(addon.eval(`${RAID} return card.fold.changed:IsShown()`), "changing a folded row lights it").toBe(true);
  addon.eval('__click("Power bar")');
  expect(addon.eval(`${RAID} return card.fold.changed:IsShown()`), "putting it back clears it").toBe(false);
  addon.eval(`${RAID} card.fold:SetCollapsed(true) card.fold.__scripts.OnClick(card.fold) card.fold.__scripts.OnClick(card.fold)`);
  addon.eval('Vanguard_Options:Hide() ns.Options.Show("raid")');
  addon.key("Vanguard_Options", "TAB");
  addon.key("Vanguard_Options", "TAB");
  expect(addon.eval("return Vanguard_Options.focusRow ~= nil"), "Tab walks the page's rows").toBe(true);
});
