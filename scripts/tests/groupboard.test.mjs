// groupboard: Vanguard's real Lua in the TEST-ONLY headless client (scripts/lib/lua-harness.mjs).
// Modules/GroupBoard.lua and GroupBoardView.lua: looking-for-more and looking-for-group posts from
// chat on one board by dungeon, role and level; a click opens a whisper that the player sends.

import { expect, it } from "vitest";
import { createAddon } from "../lib/lua-harness.mjs";
import { CLICK_LUA, SETUP_DONE, chatHas, isTok, loggedIn } from "./helpers.mjs";
import { alphaOf, closeOf, escapes, insets, pressEscape, titleOf } from "./dialogs.mjs";

// TEST-ONLY whisper calls, recorded: the game's whisper-with-message call and the plain one.
const WHISPER_ENV = `
  __tells = {}
  ChatFrameUtil = {
    SendTellWithMessage = function(name, text) table.insert(__tells, name .. " | " .. text) end,
    SendTell = function(name) table.insert(__tells, name) end,
  }
`;

// A logged-in addon at level `level` (a level 24 mage by default), with the whisper calls recorded.
function board(level = 24) {
  const addon = loggedIn(WHISPER_ENV + CLICK_LUA);
  addon.eval(`__wfgWorld.units.player.level = ${level}`);
  return addon;
}

// A chat line as the client sends it: the event, then text and sender.
const post = (addon, text, sender, event = "CHANNEL") => addon.fire(`CHAT_MSG_${event}`, text, sender, "Common", "4. LookingForGroup", "", "", 4, 4, "LookingForGroup", 7, 1, "g");

// What GB.Parse makes of a line: [kind, dungeon name, roles], or null.
const parse = (addon, text) => addon.eval(`local e = ns.GetModule("GroupBoard").Parse(${JSON.stringify(text)})
  if not e then return nil end
  return { e.kind, e.dungeon and e.dungeon.name or "none", table.concat(e.roles, ",") }`);

// The board's visible rows: [kind, dungeon, roles, sender, age] each.
const rows = (addon) => addon.eval(`local f, out = Vanguard_GroupBoard, {}
  for i = 1, f.rows.used do local b = f.rows[i] out[i] = { b.kind:GetText(), b.dungeon:GetText() .. (b.range:GetText() ~= "" and " " .. b.range:GetText() or ""), b.roles:GetText(), b.sender:GetText(), b.age:GetText() } end
  return out`);

// The board's count and the line under its rows.
const status = (addon) => addon.eval("return { Vanguard_GroupBoard.count:GetText(), Vanguard_GroupBoard.note:GetText() }");

it("group board: lines are read as looking for more or for a group, with the dungeon and roles", () => {
  const addon = board();
  expect(parse(addon, "LFM SFK need heals and a tank"), "LFM, a short name, two roles").toEqual(["LFM", "Shadowfang Keep", "tank,healer"]);
  expect(parse(addon, "lvl 24 rogue LFG BFD"), "LFG").toEqual(["LFG", "Blackfathom Deeps", ""]);
  expect(parse(addon, "LF1M dps DM east tribute"), "Dire Maul's short names before the Deadmines' dm").toEqual(["LFM", "Dire Maul", "dps"]);
  expect(parse(addon, "LF2M DM, need dps"), "plain dm is the Deadmines").toEqual(["LFM", "The Deadmines", "dps"]);
  expect(parse(addon, "LFG anything, healer"), "no dungeon named").toEqual(["LFG", "none", "healer"]);
  expect(parse(addon, "60 arms warrior LFG strat"), "a dungeon named beats Scarlet Monastery's wing words").toEqual(["LFG", "Stratholme", ""]);
  expect(parse(addon, "LFM arms, need tank"), "a wing word alone is Scarlet Monastery").toEqual(["LFM", "Scarlet Monastery", "tank"]);
  expect(parse(addon, "lfg or lfm? |cff1eff00|Hitem:1::::::::|h[Zul'Farrak Key]|h|r"), "LFM wins; a link's name is read as words").toEqual(["LFM", "Zul'Farrak", ""]);
  expect(parse(addon, "WTS Devilsaur Leggings"), "neither").toBe(null);
  expect(parse(addon, "1st stop sfk? no"), "a short name only as a whole word, and no kind: not a post").toBe(null);
});

it("group board: the board lists each sender's latest post, newest first, with its age", () => {
  const addon = board();
  post(addon, "LFM SFK need heals", "Lightmend-Ruleset");
  addon.advance(70);
  post(addon, "LFG WC dps", "Rogue");
  post(addon, "LF2M BRD tank", "Brd", "YELL");
  addon.slash("lfg");
  expect(addon.eval("return Vanguard_GroupBoard:IsShown()"), "/vg lfg opens it").toBe(true);
  expect(rows(addon), "newest first, BRD left out (off your level); names without their realm part; ages").toEqual([
    ["LFG", "Wailing Caverns 17-24", "DPS", "Rogue", "now"],
    ["LFM", "Shadowfang Keep 22-30", "Healer", "Lightmend", "1m"],
  ]);
  expect(status(addon), "BRD is off your level: two posts, no note").toEqual(["2 posts", ""]);
  post(addon, "LFM SFK need a tank now", "Lightmend-Ruleset");
  addon.update(0);
  expect(rows(addon)[0], "the sender's new post replaces the old one, on top").toEqual(["LFM", "Shadowfang Keep 22-30", "Tank", "Lightmend", "now"]);
  expect(addon.eval("return #ns.GetModule('GroupBoard').entries"), "three senders").toBe(3);
});

it("group board: a fresh post's age fits its cell in French ('maintenant'), and each cell ends before the next starts", () => {
  const addon = createAddon({ textFit: true, client: '__wfgWorld.locale = "frFR"', savedVariables: SETUP_DONE });
  addon.eval(WHISPER_ENV + CLICK_LUA);
  addon.login();
  addon.eval("__wfgWorld.units.player.level = 24");
  post(addon, "LFG WC dps", "Rogue");
  addon.slash("lfg");
  const cells = addon.eval(`local b, out = Vanguard_GroupBoard.rows[1], {}
    for i, name in ipairs({ "kind", "dungeon", "roles", "sender", "age" }) do
      local fs = b[name] out[i] = { fs:GetText(), fs:GetUnboundedStringWidth(), fs:GetWidth(), fs:GetLeft(), fs:GetRight() }
    end
    return out`);
  expect(cells[4][0], "the age reads 'maintenant'").toBe("maintenant");
  expect(cells[4][1], "and fits its cell").toBeLessThanOrEqual(cells[4][2]);
  for (let i = 1; i < cells.length; i++) expect(cells[i - 1][4], `cell ${i} ends before cell ${i + 1}`).toBeLessThanOrEqual(cells[i][3]);
});

it("group board: hidden chat, your own lines and channels you don't read are skipped", () => {
  const addon = board();
  addon.eval('__wfgStub.fire("CHAT_MSG_CHANNEL", __wfgWorld.secret(), "Hidden")');
  addon.eval('__wfgStub.fire("CHAT_MSG_CHANNEL", "LFM SFK", __wfgWorld.secret())');
  post(addon, "LFM SFK", "Tester");
  post(addon, "LFM SFK", "Tester-ForeverTest");
  post(addon, "LFM SFK", "Tester-Ruleset");
  post(addon, "LFM SFK", "Saying", "SAY");
  post(addon, "LFM SFK", "Guildie", "GUILD");
  addon.eval("__wfgWorld.units.player.name = __wfgWorld.secret()");
  post(addon, "LFM SFK", "Tester");
  expect(addon.eval("local out = {} for _, e in ipairs(ns.GetModule('GroupBoard').entries) do out[#out + 1] = e.sender end return out"), "your own line with or without your realm is skipped; the same name from another realm, and any name while yours is hidden, is kept").toEqual(["Tester", "Tester-Ruleset"]);
  expect(addon.eval("return #ns.errors"), "no errors").toBe(0);
});

it("group board: while chat is restricted a post is not read", () => {
  const addon = board();
  addon.eval(`Enum.AddOnRestrictionType = { Combat = 0, Encounter = 1, ChallengeMode = 2, PvPMatch = 3, Map = 4, Chat = 5 }
  Enum.AddOnRestrictionState = { Inactive = 0, Activating = 1, Active = 2 }
  __restricted = {}
  C_RestrictedActions = { GetAddOnRestrictionState = function(t) return __restricted[t] or 0 end }
`);
  addon.eval("__restricted[5] = 2");
  post(addon, "LFM SFK", "Lightmend");
  expect(addon.eval("return #ns.GetModule('GroupBoard').entries"), "restricted: no entry").toBe(0);
  addon.eval("__restricted[5] = 0");
  post(addon, "LFM SFK", "Lightmend");
  expect(addon.eval("return #ns.GetModule('GroupBoard').entries"), "unrestricted: listed").toBe(1);
});

it("group board: a click opens a whisper with the message filled in, never sends it", () => {
  const addon = board();
  post(addon, "LFM SFK need heals", "Lightmend-Ruleset");
  post(addon, "LFG SFK", "Seeker");
  post(addon, "LFM need dps", "Anyone");
  addon.slash("lfg");
  addon.eval('ns.Settings("GroupBoard").role = "healer"');
  for (const i of [3, 2, 1]) addon.eval(`local b = Vanguard_GroupBoard.rows[${i}] b.__scripts.OnClick(b, "LeftButton")`);
  expect(addon.eval("return __tells"), "LFM: you and your role; LFG: an invitation; no dungeon: your group").toEqual([
    "Lightmend-Ruleset | Hi! Level 24 Mage (Healer) for Shadowfang Keep, if you still need one.",
    "Seeker | Hi! We're forming Shadowfang Keep, want to join?",
    "Anyone | Hi! Level 24 Mage (Healer) for your group, if you still need one.",
  ]);
  addon.eval('__tells = {} ns.Settings("GroupBoard").role = "TEST-ONLY" __wfgWorld.units.player.level = __wfgWorld.secret()');
  addon.eval("UnitClass = function() return __wfgWorld.secret() end");
  addon.eval("local GB = ns.GetModule('GroupBoard') __tells[1] = GB.Template(GB.entries[3]) __tells[2] = GB.Template({ kind = 'LFG', roles = {} })");
  expect(addon.eval("return __tells"), "nothing plain to say about you; an unknown role says DPS; no dungeon: a group").toEqual([
    "Hi! A player (DPS) for Shadowfang Keep, if you still need one.", "Hi! We're forming a group, want to join?"]);
  addon.eval("ChatFrameUtil.SendTellWithMessage = nil local b = Vanguard_GroupBoard.rows[1] b.__scripts.OnClick(b, 'LeftButton')");
  expect(addon.eval("return __tells[3]"), "without the call: a plain whisper to them").toBe("Anyone");
});

// TEST-ONLY client code that makes the string table (the first table whose lookup returns its key) translate
// the Deadmines, as a German client's Locales file would, before the module reads its names.
const GERMAN_DEADMINES = `
  local real = setmetatable
  setmetatable = function(t, mt)
    local found = mt and type(mt.__index) == "function" and mt.__index(t, "probe") == "probe"
    if not found then return real(t, mt) end
    setmetatable = real
    return real(t, { __index = function(_, key) return key == "The Deadmines" and "Die Todesminen" or key end })
  end
`;

it("group board: dungeon names go through the string table, on the row's data and in the whisper", () => {
  const addon = loggedIn(WHISPER_ENV + CLICK_LUA, { client: GERMAN_DEADMINES });
  addon.eval("__wfgWorld.units.player.level = 24");
  expect(parse(addon, "LFM dm need tank")[1], "the translated name").toBe("Die Todesminen");
  expect(addon.eval("local GB = ns.GetModule('GroupBoard') return GB.Template(GB.Parse('LFG dm'))"), "the whisper carries it").toBe("Hi! We're forming Die Todesminen, want to join?");
  expect(parse(addon, "LFM sfk need heals")[1], "an untranslated name reads as its English key").toBe("Shadowfang Keep");
});

it("group board: the whisper role is Automatic by default, your group role else DPS, and a hidden role counts as none", () => {
  const addon = board();
  post(addon, "LFM SFK need heals", "Lightmend-Ruleset");
  // The whisper for the first post.
  const template = () => addon.eval("local GB = ns.GetModule('GroupBoard') return GB.Template(GB.entries[1])");
  expect(addon.eval('return ns.Settings("GroupBoard").role'), "the default").toBe("auto");
  expect(template(), "no group role: DPS").toBe("Hi! Level 24 Mage (DPS) for Shadowfang Keep, if you still need one.");
  addon.eval("__wfgWorld.units.player.role = 'HEALER'");
  expect(template(), "a healer: Healer").toBe("Hi! Level 24 Mage (Healer) for Shadowfang Keep, if you still need one.");
  addon.eval("__wfgWorld.units.player.role = 'TANK'");
  expect(template(), "a tank: Tank").toBe("Hi! Level 24 Mage (Tank) for Shadowfang Keep, if you still need one.");
  addon.eval("__wfgWorld.units.player.role = __wfgWorld.secret('HEALER')");
  expect(template(), "a hidden role is read as none: DPS").toBe("Hi! Level 24 Mage (DPS) for Shadowfang Keep, if you still need one.");
  const choices = addon.eval(`for _, row in ipairs(ns.GetModule("GroupBoard").Rows()) do
    if row[2] == "Your role, for the whisper" then local out = {} for i, c in ipairs(row[3]) do out[i] = c[2] end return out end end`);
  expect(choices, "the Chat page's row: Automatic first").toEqual(["Automatic", "Tank", "Healer", "DPS"]);
});

it("group board: a profile saved with the old dps default becomes Automatic once; a picked role stays", () => {
  // The whisper role a profile saved with `role` (and `extra`) reads after login.
  const saved = (role, extra = "") => loggedIn(WHISPER_ENV, { savedVariables: `VanguardDB.profiles = { Default = { GroupBoard = { role = "${role}"${extra} } } }` })
    .eval('return ns.Settings("GroupBoard").role');
  expect(saved("dps"), "the old default: Automatic").toBe("auto");
  expect(saved("healer"), "a picked role stays").toBe("healer");
  expect(saved("dps", ", autoRole = true"), "DPS picked after the change stays DPS").toBe("dps");
});

it("group board: Needs my role puts the posts that need you (or name no role) first and dims the rest", () => {
  const addon = board();
  post(addon, "LFG SFK healer", "Seeker");
  post(addon, "LFM BFD need tank", "Tanky");
  post(addon, "LFM WC", "Anyone");
  post(addon, "LFM SFK need heals", "Lightmend");
  addon.eval('ns.Settings("GroupBoard").role = "healer"');
  addon.slash("lfg");
  for (const caption of ["All posts", "Looking for more", "Looking for a group"]) addon.eval(`__click("${caption}")`);
  expect(rows(addon).map((r) => r[3]), "healer posts and posts naming no role first, then the rest, each newest first").toEqual(["Lightmend", "Anyone", "Tanky", "Seeker"]);
  // Row i's kind and sender colours.
  const colors = (i) => addon.eval(`local b = Vanguard_GroupBoard.rows[${i}] return { { b.kind:GetTextColor() }, { b.sender:GetTextColor() } }`);
  expect([isTok(addon, colors(1)[0], "accentText"), isTok(addon, colors(1)[1], "text")], "a post that needs you keeps its colors").toEqual([true, true]);
  expect([isTok(addon, colors(3)[0], "muted"), isTok(addon, colors(3)[1], "muted"), isTok(addon, colors(4)[0], "muted")], "the rest are muted, still listed").toEqual([true, true, true]);
  addon.eval('__click("Needs my role")');
  expect([isTok(addon, colors(1)[0], "accentText"), isTok(addon, colors(4)[1], "text")], "All posts again: no row stays muted").toEqual([true, true]);
  addon.eval('ns.Settings("GroupBoard").role = "auto" __wfgWorld.units.player.role = "TANK"');
  expect(addon.eval("local GB = ns.GetModule('GroupBoard') GB.filter = 'role' local out = {} for i, e in ipairs(GB.Shown()) do out[i] = e.sender end return out"), "Automatic: your group role").toEqual(["Anyone", "Tanky", "Lightmend", "Seeker"]);
});

it("group board: a row's dungeon is in its difficulty color, or muted when the row dims", () => {
  const addon = board();
  addon.eval("GetQuestDifficultyColor = function() return { r = 0.25, g = 0.75, b = 0.25 } end");
  post(addon, "LFM SFK need heals", "Lightmend");
  post(addon, "LFM BFD need tank", "Tanky");
  addon.eval('ns.Settings("GroupBoard").role = "healer"');
  addon.slash("lfg");
  for (const caption of ["All posts", "Looking for more", "Looking for a group"]) addon.eval(`__click("${caption}")`);
  // The text colour of row i's dungeon cell, as [r, g, b, a].
  const dungeon = (i) => addon.eval(`local b = Vanguard_GroupBoard.rows[${i}] return { b.dungeon:GetTextColor() }`);
  expect(rows(addon).map((r) => r[3]), "the healer post first, the tank post dimmed").toEqual(["Lightmend", "Tanky"]);
  expect(dungeon(1).slice(0, 3), "all three channels of the difficulty color").toEqual([0.25, 0.75, 0.25]);
  expect(isTok(addon, dungeon(2), "muted"), "a dimmed row's dungeon is muted").toBe(true);
});

it("group board: the filter, the level switch, the note, more posts than rows, and old posts going", () => {
  const addon = board(60);
  addon.slash("lfg");
  expect(status(addon), "empty").toEqual(["0 posts", "No posts yet. No chat lines reached the board since login. More: /vg lfg probe."]);
  post(addon, "LFM SFK heals", "Low");
  addon.update(0);
  expect(status(addon), "a post below your level hides").toEqual(["0 posts", "No posts match. Show all posts, or turn off Only dungeons for my level."]);
  addon.eval('__click("Only dungeons for my level")');
  expect(rows(addon).length, "the switch off shows it").toBe(1);
  for (let i = 1; i <= 12; i++) post(addon, `LFG MC ${i}`, `Raider${i}`);
  addon.update(0);
  expect([rows(addon).length, status(addon)], "a row for every post, none cut off; a raid shows one level").toEqual([13, ["13 posts", ""]]);
  expect(addon.eval(`local v = Vanguard_GroupBoard.body return { v.child:GetHeight(), v:GetHeight(), v.thumb:IsShown() }`), "the content is taller than the view, so the thumb shows").toEqual([13 * 28, 12 * 28, true]);
  expect(addon.eval(`local f, v = Vanguard_GroupBoard, Vanguard_GroupBoard.body return { f:GetRight() - v.thumb:GetRight(), ns.Theme.SPACE.pad }`), "H66-f-9: the thumb ends on the right pad line, not 4 units from the edge").toEqual([16, 16]);
  addon.eval("local v = Vanguard_GroupBoard.body v.__scripts.OnMouseWheel(v, -1)");
  expect(addon.eval("return Vanguard_GroupBoard.body:GetVerticalScroll()"), "the wheel scrolls toward the posts past the tenth").toBeGreaterThan(0);
  addon.eval("Vanguard_GroupBoard.body:ScrollTo(10000)");
  expect(addon.eval("local v = Vanguard_GroupBoard.body return v:GetVerticalScroll() == v.child:GetHeight() - v:GetHeight()"), "the last post is reachable").toBe(true);
  expect(rows(addon)[0][1], "a raid's single level").toBe("Molten Core 60");
  addon.eval('__click("All posts")');
  expect([addon.eval("return Vanguard_GroupBoard.filter.text:GetText()"), status(addon)[0]], "looking for more only").toEqual(["Looking for more", "1 posts"]);
  addon.eval('__click("Looking for more")');
  expect(status(addon)[0], "looking for a group only").toBe("12 posts");
  addon.eval('__click("Looking for a group")');
  expect([addon.eval("return Vanguard_GroupBoard.filter.text:GetText()"), status(addon)[0]], "needs my role: every post").toEqual(["Needs my role", "13 posts"]);
  addon.eval('__click("Needs my role")');
  expect(status(addon)[0], "all again").toBe("13 posts");
  addon.advance(601);
  expect(status(addon)[0], "after ten minutes the posts are gone (the board's tick)").toBe("0 posts");
  addon.eval("local GB = ns.GetModule('GroupBoard') GB.MAX = 2 for i = 1, 3 do GB.Add({ kind = 'LFG', roles = {}, sender = 'S' .. i, time = GetTime(), text = '' }) end");
  expect(addon.eval("return #ns.GetModule('GroupBoard').entries"), "at most GB.MAX posts").toBe(2);
});

// The senders on the board's rows, top to bottom, comma separated.
const senders = (addon) => rows(addon).map((r) => r[3]).join(", ");
it("group board: it holds still while the mouse is on a row, so a click opens the post that was read, and catches up soon after the mouse leaves", () => {
  const addon = board();
  post(addon, "LFM SFK need heals", "Healseeker");
  post(addon, "LFM WC need dps", "Wcleader");
  addon.slash("lfg");
  expect(senders(addon), "the newest post first").toBe("Wcleader, Healseeker");
  addon.hover('Vanguard_GroupBoard.rows[1]');
  post(addon, "LFM BFD need tank", "Bfdtank");
  addon.advance(1);
  expect(senders(addon), "a new post waits while the mouse is on a row").toBe("Wcleader, Healseeker");
  addon.eval('local b = Vanguard_GroupBoard.rows[1] b.__scripts.OnClick(b, "LeftButton")');
  expect(addon.eval("return __tells[1]"), "the click opens the post under the mouse, the one that was read").toMatch(/^Wcleader \|/);
  addon.hover(null);
  addon.advance(0.6);
  expect(senders(addon), "within half a second of leaving, the board catches up (the WC post fits a level 24 mage, so it stays on top)").toBe("Wcleader, Bfdtank, Healseeker");
  expect(addon.eval("return #ns.errors"), "no errors").toBe(0);
});
it("group board: with the mouse off the rows a new post shows on the next frame, as before", () => {
  const addon = board();
  post(addon, "LFM SFK need heals", "Healseeker");
  addon.slash("lfg");
  post(addon, "LFM WC need dps", "Wcleader");
  addon.update(0);
  expect(senders(addon)).toBe("Wcleader, Healseeker");
});
it("group board: the tooltip, closing, the module off, and its options card", () => {
  const addon = board();
  post(addon, "LFM SFK need heals", "Lightmend-Ruleset");
  addon.slash("lfg");
  addon.eval("local b = Vanguard_GroupBoard.rows[1] b.__scripts.OnEnter(b)");
  expect(addon.eval("local out = {} for i, l in ipairs(GameTooltip.__lines) do out[i] = l.text end return out"), "the full name, the whole line, what a click does").toEqual([
    "Lightmend-Ruleset", "LFM SFK need heals", addon.eval('return ns.Theme.Paint("Click: whisper with a message filled in", "text2")')]);
  expect(addon.eval("local l = GameTooltip.__lines[2] return { l.r, l.g, l.b }").map((c) => Math.round(c * 1000)), "the post's line is in the text color, not white").toEqual(addon.eval('return { ns.Theme.RGB("text") }').slice(0, 3).map((c) => Math.round(c * 1000)));
  addon.eval("local b = Vanguard_GroupBoard.rows[1] b.__scripts.OnLeave(b) b.entry = nil b.__scripts.OnEnter(b)");
  expect(addon.eval("return GameTooltip:IsShown()"), "hidden on leave; no post, no tooltip").toBe(false);
  addon.eval("local c = Vanguard_GroupBoard.close c.__scripts.OnClick(c)");
  expect(addon.eval("return Vanguard_GroupBoard:IsShown()"), "the close button").toBe(false);
  addon.eval('ns.Options.Show("chat") __click("Open the group board")');
  expect(addon.eval("return Vanguard_GroupBoard:IsShown()"), "the options button opens it").toBe(true);
  addon.slash("lfg");
  post(addon, "LFG WC", "Later");
  expect(addon.eval("return Vanguard_GroupBoard.rows.used"), "a post while it's closed waits for the next open").toBe(1);
  const off = loggedIn(WHISPER_ENV, { savedVariables: "VanguardDB.profiles = { Default = { modules = { GroupBoard = false } } }" });
  off.clearChat();
  off.slash("lfg");
  expect(chatHas(off, /The group board is off \(\/vg > Modules\)\./), "module off: says so").toBe(true);
});

it("group board: /vg lfg probe with the module off says the board is off instead of raising", () => {
  const off = loggedIn(WHISPER_ENV, { savedVariables: "VanguardDB.profiles = { Default = { modules = { GroupBoard = false } } }" });
  off.clearChat();
  off.slash("lfg probe");
  expect(chatHas(off, /The group board is off \(\/vg > Modules\)\./), "module off: says so").toBe(true);
});

it("group board: the empty board and /vg lfg probe say what chat was heard and why lines were skipped", () => {
  const addon = board();
  addon.eval("GetChannelList = function() return 1, 'General', false, 2, 'Trade', false end");
  post(addon, "WTS Devilsaur Leggings", "Seller");
  post(addon, "LFM SFK", "Said", "SAY");
  post(addon, "LFM SFK", "Mage");
  post(addon, "LFM SFK", "Tester");
  addon.eval("GetChannelList = nil");
  addon.slash("lfg");
  expect(status(addon)).toEqual(["1 posts", ""]);
  addon.eval("local f = Vanguard_GroupBoard f:Hide() ns.GetModule('GroupBoard').entries = {} ns.GetModule('GroupBoard').Refresh()");
  expect(status(addon)[1]).toBe("No posts yet. 4 chat lines since login: 1 posts, 1 other, 0 hidden by the game, 1 from channels that are off, 1 yours. More: /vg lfg probe.");
  addon.slash("lfg probe");
  expect(chatHas(addon, /Group board: 4 chat lines since login/), "the summary").toBe(true);
  expect(chatHas(addon, /You are in channels: unknown/), "no channel list on this client").toBe(true);
  addon.eval("GetChannelList = function() return 1, 'General', false, 2, 'Trade', false end");
  addon.slash("lfg probe");
  expect(chatHas(addon, /1 General, 2 Trade/), "the channels").toBe(true);
  expect(chatHas(addon, /Posts kept: 0/), "kept and shown").toBe(true);
});

it("group board: a Trade line naming a dungeon the list lacks still shows as 'Any dungeon' under the level filter", () => {
  const addon = board();
  post(addon, "LFG HoT - Can tank or DPS", "Bon Figgy-Ruleset");
  post(addon, "LFW \u2014 your mats + tip", "Crafty-Ruleset");
  addon.slash("lfg");
  expect(rows(addon), "the LFG line is a post with no dungeon, the LFW line is not a post").toEqual([["LFG", "Any dungeon", "Tank, DPS", "Bon Figgy", "now"]]);
  addon.slash("lfg probe");
  expect(chatHas(addon, /Last line that was not a post: LFW/), "the probe quotes the last miss").toBe(true);
});

it("group board: the probe's last line keeps its first 80 characters whole, never half of one", () => {
  const addon = board();
  post(addon, "a" + "é".repeat(100), "Crafty-Ruleset");
  addon.slash("lfg probe");
  expect(chatHas(addon, new RegExp("Last line that was not a post: aé{79}$")), "79 whole é after the a, no stray byte").toBe(true);
});

it("H61-R2 group board: the probe's last line has its colour and link codes taken out before it is cut, so no link is cut in half", () => {
  const addon = board();
  post(addon, "selling cheap stuff right now, whisper me for details please ok |cff1eff00|Hitem:1::::::::|h[TEST-ONLY Key]|h|r", "Crafty-Ruleset");
  addon.slash("lfg probe");
  expect(chatHas(addon, /Last line that was not a post: selling cheap stuff right now, whisper me for details please ok \[TEST-ONLY Key\]$/), "the words and the link's name, no codes").toBe(true);
});

it("group board: a line's texture, atlas and protected-name codes are taken out with its colours and links", () => {
  const addon = board();
  const plain = addon.eval(`return ns.GetModule("GroupBoard").Plain("a |TInterface\\\\Icons\\\\x:0|t b |A:raid-icon:0:0|a c |Kq1|k d")`);
  expect(plain, "only the words are left").toBe("a  b  c  d");
});

// The theme numbers the board is laid out with: pad, gap, row height, button height, dialog alpha, the close
// button's inset, and the display (a window title's) and small role sizes.
const tokens = (addon) => addon.eval(`local T = ns.Theme
  return { T.SPACE.pad, T.SPACE.gap, T.ROW.height, T.BUTTON_H, T.ALPHA.dialog, T.CONTROL.inset, T.RoleSize("display"), T.RoleSize("small") }`);

// A W.Row's look, from a Lua expression for it: its height, its hover wash (the vertex colour of its T.Row hover layer), and whether the selected look is there and hidden.
const rowLook = (addon, row) => addon.eval(`local r = ${row}
  local hover = ns.Theme.RowParts(r).hover.__vertexColor
  return { r:GetHeight(), hover, r.rail ~= nil and r.wash ~= nil, r.rail:IsShown() or r.wash:IsShown() }`);

it("group board: a window title with its count and X, opaque, T.SPACE.pad in from every edge, Escape closes it", () => {
  const addon = board();
  post(addon, "LFM SFK need heals", "Lightmend-Ruleset");
  addon.slash("lfg");
  const [pad, , , , , inset, titleSize, smallSize] = tokens(addon);
  expect(titleOf(addon, "Vanguard_GroupBoard"), "the display role in text, T.SPACE.pad in, on the X's line").toEqual({ size: titleSize, text: true, left: pad, mid: -inset });
  const count = addon.frame("Vanguard_GroupBoard.count");
  expect([count.text, count.font.size, isTok(addon, count.textColor, "text2")], "the count beside it, small text2").toEqual(["1 posts", smallSize, true]);
  const px = addon.eval("return ns.Theme.PixelRound(Vanguard_GroupBoard, ns.Theme.CONTROL.inset)");
  expect(closeOf(addon, "Vanguard_GroupBoard", "close"), "the X where every window has it").toEqual([px, px, true]);
  expect(alphaOf(addon, "Vanguard_GroupBoard"), "opaque, so the Where next card under it never shows through (it was T.ALPHA.dialog)").toBe(1);
  const [filter, body, hint] = ["filter", "body", "hint"].map((part) => insets(addon, `Vanguard_GroupBoard.${part}`, "Vanguard_GroupBoard"));
  const col = addon.eval("return ns.Theme.SPACE.col");
  expect([filter[0], body[0], body[2], hint[0], hint[3]], "buttons, rows and hint T.SPACE.pad in from the edges; the rows' right side leaves the scroll thumb its column (H66-f-9)").toEqual([pad, pad, pad + col, pad, pad]);
  expect(escapes(addon, "Vanguard_GroupBoard"), "Escape is wired").toBe(true);
  pressEscape(addon);
  expect(addon.eval("return Vanguard_GroupBoard:IsShown()"), "and closes it").toBe(false);
});

it("group board: the rows are W.Rows T.ROW.height tall, the buttons T.BUTTON_H, and the hint is a note while the line under the rows is a status", () => {
  const addon = board();
  post(addon, "LFM SFK need heals", "Lightmend-Ruleset");
  addon.slash("lfg");
  const [pad, gap, rowH, buttonH, , , , smallSize] = tokens(addon);
  const look = rowLook(addon, "Vanguard_GroupBoard.rows[1]");
  expect([look[0], isTok(addon, look[1], "hover"), look[2], look[3]], "T.ROW.height, the hover wash, the selected look made and hidden").toEqual([rowH, true, true, false]);
  addon.eval("Vanguard_GroupBoard.rows[1]:SetSelected(true)");
  expect(rowLook(addon, "Vanguard_GroupBoard.rows[1]")[3], "W.Row's own selected look").toBe(true);
  const [row, panel, body] = ["rows[1]", "", "body"].map((part) => addon.frame(`Vanguard_GroupBoard${part && "."}${part}`).rect);
  expect(panel.width - row.width, "a row runs the board's width less the padding on both sides and the scroll thumb's column (H66-f-9)").toBe(2 * pad + addon.eval("return ns.Theme.SPACE.col"));
  expect(addon.eval("return Vanguard_GroupBoard.filter:GetHeight()"), "the filter button is T.BUTTON_H").toBe(buttonH);
  expect(addon.eval("return Vanguard_GroupBoard.mine:GetLeft() - Vanguard_GroupBoard.filter:GetRight()"), "T.SPACE.gap between the controls").toBe(gap);
  const [hint, note] = ["hint", "note"].map((part) => addon.frame(`Vanguard_GroupBoard.${part}`));
  expect([hint.font.size, isTok(addon, hint.textColor, "muted"), note.font.size, isTok(addon, note.textColor, "text2")], "the hint small muted, the note small text2").toEqual([smallSize, true, smallSize, true]);
  expect(hint.rect.top < body.bottom, "the hint sits under the rows").toBe(true);
});

it("group board: the note's two lines, the two buttons and the hint's two lines fit the board's height, a gap between each and a tight gap under the rows", () => {
  const addon = board();
  addon.slash("lfg");
  const [, gap, , , , , , smallSize] = tokens(addon);
  const tight = addon.eval("return ns.Theme.SPACE.tight");
  // The harness measures a line at 14; the game's small text is two units taller than its size, and the board reserves
  // two lines for the note (an empty board says why, in two lines at most) and two for the hint (a translation wraps).
  const [note, hint] = ["note", "hint"].map((part) => addon.frame(`Vanguard_GroupBoard.${part}`).id);
  addon.eval(`__wfgStub.stringHeights = { [${note}] = ${2 * (smallSize + 2)}, [${hint}] = ${2 * (smallSize + 2)} } __wfgStub.layoutGen = __wfgStub.layoutGen + 1`);
  const [n, h, body, search, mine] = ["note", "hint", "body", "search", "listMine"].map((part) => addon.frame(`Vanguard_GroupBoard.${part}`).rect);
  expect([body.bottom - n.top, n.bottom - search.top, search.bottom - h.top, mine.top - search.top], "the note a tight gap under the rows; a gap to the buttons and from them to the hint, so the board is tall enough").toEqual([tight, gap, gap, 0]);
  addon.eval("__wfgStub.stringHeights = nil");
});

it("H29-6-R1 a post row lights under the mouse and its tooltip script still runs", () => {
  const addon = board();
  post(addon, "LFM SFK need heals", "Lightmend-Ruleset");
  addon.slash("lfg");
  addon.eval(`local f = Vanguard_GroupBoard
    for _, w in ipairs({ f.body.child:GetChildren() }) do if w.kind and w.dungeon then __row = w end end
    __tips = 0 local show = GameTooltip.Show GameTooltip.Show = function(...) __tips = __tips + 1 return show(...) end
    __row:GetScript("OnEnter")(__row)`);
  expect(addon.eval("return { ns.Theme.RowParts(__row).hover:IsShown(), __tips > 0 }"), "hover wash on, tooltip shown").toEqual([true, true]);
  addon.eval(`__row:GetScript("OnLeave")(__row)`);
  expect(addon.eval("return ns.Theme.RowParts(__row).hover:IsShown()"), "left: the wash is off").toBe(false);
});

// A logged-in addon on a client of this locale.
const boardIn = (locale) => loggedIn(`GetLocale = function() return "${locale}" end`);

it("group board words: a German client reads German looking-for-more and looking-for-group lines, with the shared acronyms and role words", () => {
  const addon = boardIn("deDE");
  expect(parse(addon, "Suche Tank und Heiler für SFK"), "looking for more").toEqual(["LFM", "Shadowfang Keep", "tank,healer"]);
  expect(parse(addon, "Suche Gruppe für BRD"), "looking for group").toEqual(["LFG", "Blackrock Depths", ""]);
  expect(parse(addon, "LFM Strat dd"), "the shared acronyms").toEqual(["LFM", "Stratholme", "dps"]);
});

it("group board words: Russian lines are read, Cyrillic capitals and all", () => {
  const addon = boardIn("ruRU");
  expect(parse(addon, "Ищем Хила и ДД в SFK")?.slice(0, 1), "looking for more").toEqual(["LFM"]);
  expect(parse(addon, "ищу группу в ЛФМ")?.[0], "looking for group").toBe("LFG");
});

it("H58-R1 punctuation of other languages (guillemets, an ellipsis, a dash) does not glue to the words of a post", () => {
  const ru = boardIn("ruRU");
  expect(parse(ru, "SFK ищем танка…"), "an ellipsis typed without a space").toEqual(["LFM", "Shadowfang Keep", "tank"]);
  expect(parse(ru, "«ищем танка» SFK"), "guillemets").toEqual(["LFM", "Shadowfang Keep", "tank"]);
  expect(parse(ru, "SFK — ищем танка"), "a spaced dash").toEqual(["LFM", "Shadowfang Keep", "tank"]);
  expect(parse(boardIn("enUS"), "LFM BRD—tank"), "an unspaced em dash").toEqual(["LFM", "Blackrock Depths", "tank"]);
  expect(parse(boardIn("frFR"), "«besoin de tank» SFK"), "French guillemets").toEqual(["LFM", "Shadowfang Keep", "tank"]);
});

it("H58-34 a Chinese post written without spaces is read: LFM glued to the dungeon, the full-width comma", () => {
  const zh = boardIn("zhCN");
  zh.eval("local GB = ns.GetModule('GroupBoard') GB.DUNGEONS[1][1] = '怒焰裂谷' GB.LoadWords()");
  expect(parse(zh, "LFM 怒焰裂谷 tank"), "spaced, as before").toEqual(["LFM", "怒焰裂谷", "tank"]);
  expect(parse(zh, "LFM怒焰裂谷tank"), "glued to the shared word and to a role").toEqual(["LFM", "怒焰裂谷", "tank"]);
  expect(parse(zh, "LFM 怒焰裂谷，缺坦克")?.slice(0, 2), "a full-width comma").toEqual(["LFM", "怒焰裂谷"]);
  expect(parse(zh, "LFM（怒焰裂谷）")?.slice(0, 2), "full-width brackets").toEqual(["LFM", "怒焰裂谷"]);
  expect(zh.eval(`return ns.GetModule("GroupBoard").Words("lfm㐀豈tank")`), "an Extension A and a compatibility ideograph are set apart too").toBe(" lfm 㐀 豈 tank ");
  expect(parse(boardIn("koKR"), "LFM SFK tank"), "Korean is as before").toEqual(["LFM", "Shadowfang Keep", "tank"]);
});

it("group board words: a locale's own dungeon name is read from the name the board shows", () => {
  const addon = boardIn("deDE");
  addon.eval("local GB = ns.GetModule('GroupBoard') GB.DUNGEONS[5][1] = 'Burg Schattenfang' GB.LoadWords()");
  expect(parse(addon, "LFM Burg Schattenfang tank")?.[1], "the translated full name").toBe("Burg Schattenfang");
});

it("group board words: a Korean or Chinese client reads the shared acronyms, and English phrases are not its words", () => {
  for (const locale of ["koKR", "zhCN", "zhTW"]) {
    const addon = boardIn(locale);
    expect(parse(addon, "LFM SFK tank"), `${locale} acronyms`).toEqual(["LFM", "Shadowfang Keep", "tank"]);
    expect(parse(addon, "looking for more heals"), `${locale} no English phrases`).toBe(null);
  }
});

it("group board words: an English client keeps the English phrases, and an enGB client too", () => {
  for (const locale of ["enUS", "enGB"]) {
    expect(parse(boardIn(locale), "looking for more heals for the deadmines"), locale).toEqual(["LFM", "The Deadmines", "healer"]);
  }
});

it("group board words: a client of a locale with no list reads the shared acronyms", () => {
  expect(parse(boardIn("xxXX"), "LFG ubrs"), "shared acronyms only").toEqual(["LFG", "Upper Blackrock Spire", ""]);
});

it("H46-34-105 /vg lfg probe: names the channels and the filter by the options' words, in a fixed order", () => {
  const addon = board();
  addon.eval("GetChannelList = nil");
  addon.slash("lfg probe");
  expect(chatHas(addon, /Reading: Numbered channels, Yell\. You are in channels: unknown/), "the options' own labels, channel first").toBe(true);
  expect(chatHas(addon, /\(filter All posts, only my level on\)/), "the button's caption and on/off").toBe(true);
});

it("H46-34-105 /vg lfg probe: a German client's lines hold no English word of the board's own", () => {
  const addon = createAddon({ client: '__wfgWorld.locale = "deDE"', savedVariables: SETUP_DONE });
  addon.eval(WHISPER_ENV + CLICK_LUA);
  addon.login();
  addon.eval("GetChannelList = nil ns.GetModule('GroupBoard').settings.mine = false");
  addon.slash("lfg probe");
  const lines = Array.from(addon.chat()).filter((l) => /Lesend|Beiträge gespeichert/.test(l));
  expect(lines, "channels, filter and the switch in German").toEqual([
    expect.stringContaining("Lesend: Nummerierte Kanäle, Schreien. Du bist in den Kanälen: unbekannt"),
    expect.stringContaining("(Filter Alle Beiträge, nur meine Stufe aus)"),
  ]);
});

it("H46-G2-5 the probe's channel words are the options' check captions, in the options' order", () => {
  const addon = board();
  const pair = addon.eval(`local GB, captions, names = ns.GetModule("GroupBoard"), {}, {}
    local channels = false
    for _, row in ipairs(GB.Rows()) do
      channels = channels or row[1] == "subhead"
      if channels and row[1] == "check" then captions[#captions + 1] = row[2] end
    end
    for i, key in ipairs(GB.CHANNEL_ORDER) do names[i] = GB.CHANNEL_NAMES[key] end
    return { captions, names }`);
  expect(pair[0], "four channel switches, Numbered channels first").toEqual(["Numbered channels", "Yell", "Say", "Guild"]);
  expect(pair[1], "GB.CHANNEL_NAMES in GB.CHANNEL_ORDER").toEqual(pair[0]);
});

// A board at Text size 130% in a shipped language, with three long-named senders posting (H47-20-104).
function wideBoard(locale) {
  const saved = "VanguardDB = { version = 2, profiles = { Default = { theme = { textScale = 1.3 } } }, setupDone = true }\nVanguardCharDB = {}\n";
  const addon = createAddon({ savedVariables: saved, textFit: true, client: `__wfgWorld.locale = "${locale}"` });
  addon.login();
  addon.eval("__wfgWorld.units.player.level = 58 ns.GetModule('GroupBoard').settings.mine = false");
  for (const name of ["Thrallmarine", "Tyrandewhisp", "Bloodhoofer"]) post(addon, "LFM LBRS need tank healer dps", name);
  addon.slash("lfg");
  return addon;
}

it("H47-20-104 at Text size 130% the board's sender names and its level switch are whole, on one line", () => {
  for (const locale of ["deDE", "frFR", "ruRU", "esES"]) {
    const addon = wideBoard(locale);
    const mine = addon.eval("return ns.L['Only dungeons for my level']");
    const findings = addon.textFit("Vanguard_GroupBoard").filter((f) => f.text === mine || ["Thrallmarine", "Tyrandewhisp", "Bloodhoofer"].includes(f.text));
    expect(findings.map((f) => `${f.kind} | ${f.text}`), `${locale}: cut or crowded text`).toEqual([]);
    const height = addon.eval("return Vanguard_GroupBoard.mine.label:GetStringHeight()");
    expect(height, `${locale}: the switch's label is one line`).toBeLessThanOrEqual(20);
  }
});

it("H47-20-53 a long dungeon name shrinks before its level range, and the three roles keep their words", () => {
  for (const locale of ["enUS", "deDE", "frFR"]) {
    const addon = wideBoard(locale);
    post(addon, "LFM UBRS need tank healer dps", "Stormbringer");
    post(addon, "LFM LBRS need tank healer dps", "Abcdefghijkl");
    addon.slash("lfg");
    const cut = addon.textFit("Vanguard_GroupBoard").filter((f) => f.kind === "cut" && !/^[A-Z]\w+$/.test(f.text));
    expect(cut.map((f) => f.text), `${locale}: nothing cut but a name's tail`).toEqual([]);
    const bad = addon.eval(`local f, out = Vanguard_GroupBoard, 0
      for i = 1, f.rows.used do local b = f.rows[i]
        if b.range:GetText() ~= "" and ns.Theme.FullWidth(b.range) > b.range:GetWidth() then out = out + 1 end
        if b.dungeon:GetRight() > b.range:GetLeft() + 1 and b.range:GetText() ~= "" then out = out + 1 end
      end return out`);
    expect(bad, `${locale}: the range is whole and the name ends before it`).toBe(0);
  }
});

// H57-65: a plain frame takes no mouse in the game, so a click on an empty part of the window reached the world behind it;
// the game's own windows opt in (/home/user/blizz/{forever,live}/Interface/AddOns/Blizzard_UIPanels_Game/*/QuestFrame.xml QuestFrame
// and Blizzard_MailFrame/MailFrame.xml MailFrame: enableMouse="true").
it("H57-65 the group board takes the mouse, so a click on a gap does not reach the world behind", () => {
  const addon = board();
  addon.slash("lfg");
  expect(addon.eval("return Vanguard_GroupBoard:IsMouseClickEnabled()")).toBe(true);
});

// The board's mover spot as saved ([point, x, y]), or null when it was never moved.
const savedSpot = (addon) => addon.eval(`local p = ns.Settings("positions").groupboard
  if type(p) ~= "table" then return nil end return { p.point, p.x, p.y }`);

it("group board: dragged by its free space, kept where it is dropped, and opened there again", () => {
  const addon = board();
  addon.slash("lfg");
  // Runs one of the board's drag scripts, as the game does when the left button drags it.
  const drag = (event) => addon.eval(`local f = Vanguard_GroupBoard f:GetScript("${event}")(f, "LeftButton")`);
  // Where the mouse carried it: its top-left corner that far from the screen's.
  const moveTo = (x, y) => addon.eval(`Vanguard_GroupBoard:ClearAllPoints() Vanguard_GroupBoard:SetPoint("TOPLEFT", UIParent, "TOPLEFT", ${x}, ${y})`);
  expect(addon.eval("local f = Vanguard_GroupBoard return { f:GetScript('OnDragStart') ~= nil, f:IsMouseEnabled() }"), "it takes a drag").toEqual([true, true]);
  drag("OnDragStart");
  expect(addon.eval("return Vanguard_GroupBoard.__moving"), "a drag moves it").toBe(true);
  moveTo(100, -100);
  drag("OnDragStop");
  expect([addon.eval("return Vanguard_GroupBoard.__moving"), savedSpot(addon)], "dropped: it stops, and the spot is its mover's").toEqual([false, ["TOPLEFT", 100, -100]]);
  addon.slash("lfg");
  addon.slash("lfg");
  // Its top-left corner from the screen's: [left, top].
  const corner = () => addon.eval("return { Vanguard_GroupBoard:GetLeft(), Vanguard_GroupBoard:GetTop() - UIParent:GetTop() }");
  expect(corner(), "it opens where it was dropped").toEqual([100, -100]);
  drag("OnDragStart");
  moveTo(200, -150);
  addon.slash("lfg");
  expect(addon.eval("return Vanguard_GroupBoard.__moving"), "closed while held: it lets go").toBe(false);
  addon.slash("lfg");
  expect(corner(), "and opens where it was let go (its spot held to the nearer edge, as unlock mode keeps one)").toEqual([200, -150]);
});

it("group board: closing it without a drag saves no spot", () => {
  const addon = board();
  addon.slash("lfg");
  addon.slash("lfg");
  expect(savedSpot(addon), "never moved, it keeps its default").toBe(null);
});
