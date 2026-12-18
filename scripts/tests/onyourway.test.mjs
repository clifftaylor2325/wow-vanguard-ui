// onyourway: On your way (Modules/GroupBoardWay.lua): the quest log's Find a group, the group board on one dungeon,
// and Instance prep's card at an invite from a player you whispered from the board, in the TEST-ONLY headless client.

import { expect, it } from "vitest";
import { chatHas, loggedIn } from "./helpers.mjs";

// TEST-ONLY log: a Shadowfang Keep header over a dungeon quest, a Deadmines quest named in its title, and an
// outdoor group quest; whisper calls recorded; three posts on the board.
const ENV = `
  __tells = {}
  ChatFrameUtil = { SendTellWithMessage = function(name, text) table.insert(__tells, name) end }
  Enum.QuestTag = { Dungeon = 81, Raid = 62, Group = 1 }
  __tags = { [1] = 81, [2] = 81, [3] = 1 }
  C_QuestLog.GetQuestTagInfo = function(id) return __tags[id] and { tagID = __tags[id] } or nil end
  __wfgWorld.quests = {
    { questID = 9, title = "Shadowfang Keep", isHeader = true, level = 1 },
    { questID = 1, title = "TEST-ONLY The Book of Ur", level = 26 },
    { questID = 8, title = "Elwynn Forest", isHeader = true, level = 1 },
    { questID = 2, title = "TEST-ONLY Deadmines run", level = 20 },
    { questID = 3, title = "TEST-ONLY Deadmines wolves", level = 20 },
  }
`;

// A post on the board for a dungeon, from a sender.
const post = (name, sender) => `table.insert(ns.GetModule("GroupBoard").entries, { kind = "LFM", roles = {}, text = "x",
  sender = "${sender}", time = GetTime(), dungeon = { name = "${name}", min = 22, max = 30 } })`;

// Logged in at level 24 with the log, the whisper calls and three posts.
function player() {
  const addon = loggedIn(ENV);
  addon.eval("__wfgWorld.units.player.level = 24");
  addon.eval(post("Shadowfang Keep", "TEST-ONLY Thane-Azjol-Nerub") + "\n" + post("The Deadmines", "TEST-ONLY Ann") + "\n" + post("Shadowfang Keep", "TEST-ONLY Bo"));
  return addon;
}

// The quest log on a quest: whether Find a group shows, and the dungeon it would open.
const findGroup = (addon, id) => addon.eval(`local QL = ns.GetModule("QuestLog") QL.Open(${id})
  local b = Vanguard_QuestLog.findGroup return { b:IsShown(), b.dungeon and b.dungeon.name or false }`);

// The board's shown senders, and its filter button's label.
const board = (addon) => addon.eval(`local f, out = Vanguard_GroupBoard, {}
  for i = 1, f.rows.used do out[i] = f.rows[i].entry.sender end table.sort(out)
  return { f:IsShown(), f.filter.text:GetText(), out }`);

it("a dungeon quest gets Find a group, which opens the board on that dungeon; the filter button goes back to every post", () => {
  const addon = player();
  expect(findGroup(addon, 1), "the zone header names it").toEqual([true, "Shadowfang Keep"]);
  expect(findGroup(addon, 2), "the title names it").toEqual([true, "The Deadmines"]);
  expect(findGroup(addon, 3), "an outdoor group quest: none").toEqual([false, false]);
  findGroup(addon, 1);
  addon.eval("ns.GetModule('GroupBoard').filter = 'role'");
  addon.click("Vanguard_QuestLog.findGroup");
  expect(board(addon), "Shadowfang Keep's posts alone").toEqual([true, "Shadowfang Keep", ["TEST-ONLY Bo", "TEST-ONLY Thane-Azjol-Nerub"]]);
  expect(addon.eval("return ns.GetModule('GroupBoard').filter"), "none dimmed for your role").toBe("all");
  addon.click("Vanguard_GroupBoard.filter");
  expect(board(addon)[1], "every post again").toBe("All posts");
  expect(board(addon)[2].length, "all three").toBe(3);
  addon.eval("ns.GetModule('GroupBoard').FindFor({ name = 'The Deadmines' }) Vanguard_GroupBoard:Hide()");
  addon.slash("lfg");
  expect(board(addon).slice(0, 2), "/vg lfg opens on every post").toEqual([true, "All posts"]);
  expect(addon.textFit("Vanguard_QuestLog"), "nothing cut or drawn over").toEqual([]);
});

// The board's and the quest log's rects as [left, bottom, w, h] in UIParent's units, and whether they overlap.
const rects = (addon) => addon.eval(`local Lay = ns.Layout
  local b, q = Lay.FrameRect(Vanguard_GroupBoard), Lay.FrameRect(Vanguard_QuestLog)
  return { { b.left, b.bottom, b.w, b.h }, { q.left, q.bottom, q.w, q.h }, Lay.Overlaps(b, q) }`);

// Whether the board is drawn over every part of the quest log (its level above theirs), and the other way round.
const inFront = (addon, top, under) => addon.eval(`local function deepest(f)
    local n = f:GetFrameLevel() for _, c in ipairs({ f:GetChildren() }) do n = math.max(n, deepest(c)) end return n end
  return ${top}:GetFrameLevel() > deepest(${under})`);

it("Find a group opens the board beside the quest log, in front of it, and leaves its saved spot alone", () => {
  const addon = player();
  findGroup(addon, 1);
  addon.click("Vanguard_QuestLog.findGroup");
  const [board, log, overlap] = rects(addon);
  expect(overlap, "side by side, not over the log").toBe(false);
  expect([board[0], board[1] + board[3]], "to its right, a gap apart, tops in line").toEqual([log[0] + log[2] + addon.eval("return ns.Theme.SPACE.gap"), log[1] + log[3]]);
  expect(inFront(addon, "Vanguard_GroupBoard", "Vanguard_QuestLog"), "the board in front").toBe(true);
  expect(addon.eval("return { Vanguard_GroupBoard:IsToplevel(), Vanguard_QuestLog:IsToplevel() }"), "a click raises either").toEqual([true, true]);
  expect(addon.eval("return ns.MoverSaved('groupboard')"), "its saved spot untouched").toBe(false);
  addon.eval("Vanguard_QuestLog:Hide() Vanguard_QuestLog:Show()");
  expect(inFront(addon, "Vanguard_QuestLog", "Vanguard_GroupBoard"), "the log opened again comes in front").toBe(true);
});

it("Find a group leaves the board where it is when it covers none of the log, or when no side has room", () => {
  const addon = player();
  findGroup(addon, 1);
  addon.eval("ns.GetModule('GroupBoard').Build() ns.SetMoverPoint('groupboard', 'TOPRIGHT', 'TOPRIGHT', -10, -10)");
  addon.click("Vanguard_QuestLog.findGroup");
  expect(rects(addon)[0], "a board clear of the log stays put").toEqual(addon.eval("local r = ns.Layout.FrameRect(UIParent) return { r.w - 10 - Vanguard_GroupBoard:GetWidth(), r.h - 10 - Vanguard_GroupBoard:GetHeight(), Vanguard_GroupBoard:GetWidth(), Vanguard_GroupBoard:GetHeight() }"));
  const narrow = loggedIn(ENV + "__wfgStub.setScreen(1000, 768)");
  narrow.eval(post("Shadowfang Keep", "TEST-ONLY Bo"));
  findGroup(narrow, 1);
  narrow.click("Vanguard_QuestLog.findGroup");
  expect(rects(narrow)[2], "on a narrow screen it stays over the log").toBe(true);
  expect(inFront(narrow, "Vanguard_GroupBoard", "Vanguard_QuestLog"), "and in front of it").toBe(true);
});

it("after Find a group, the board opens at its own spot again from /vg lfg", () => {
  const addon = player();
  findGroup(addon, 1);
  addon.click("Vanguard_QuestLog.findGroup");
  const beside = rects(addon)[0];
  addon.eval("Vanguard_GroupBoard:Hide()");
  addon.slash("lfg");
  expect(rects(addon)[0], "moved off the beside spot").not.toEqual(beside);
  expect(rects(addon)[0], "back at its default spot").toEqual(addon.eval(`local f, r = Vanguard_GroupBoard, ns.Layout.FrameRect(UIParent)
    local GB = ns.GetModule("GroupBoard") local w, h = f:GetWidth(), f:GetHeight()
    return { r.w / 2 + GB.SPOT[3] - w / 2, r.h / 2 + GB.SPOT[4] - h / 2, w, h }`));
});

it("Find a group brings an open board out from under the quest log, even when it stays where it is", () => {
  const addon = loggedIn(ENV + "__wfgStub.setScreen(1000, 768)");
  addon.eval(post("Shadowfang Keep", "TEST-ONLY Bo"));
  addon.slash("lfg");
  findGroup(addon, 1);
  expect(inFront(addon, "Vanguard_QuestLog", "Vanguard_GroupBoard"), "the log opened over the board").toBe(true);
  addon.click("Vanguard_QuestLog.findGroup");
  expect(inFront(addon, "Vanguard_GroupBoard", "Vanguard_QuestLog"), "the board in front again").toBe(true);
});

it("on the board's first open, before the client can say where it is, it moves beside the log a frame later", () => {
  const addon = player();
  findGroup(addon, 1);
  addon.eval(`local real, asked = ns.Layout.FrameRect, 0
    ns.Layout.FrameRect = function(f) asked = asked + 1 if asked == 1 then return nil end return real(f) end`);
  addon.click("Vanguard_QuestLog.findGroup");
  expect(rects(addon)[2], "over the log at first").toBe(true);
  addon.advance(0.1);
  expect(rects(addon)[2], "beside it a frame later").toBe(false);
});

it("an invite from a player whispered from the board brings the door card now, for that dungeon", () => {
  const addon = player();
  addon.eval("ns.GetModule('GroupBoard').Toggle() for i = 1, Vanguard_GroupBoard.rows.used do local b = Vanguard_GroupBoard.rows[i] if b.entry.sender == 'TEST-ONLY Thane-Azjol-Nerub' then b.__scripts.OnClick(b, 'LeftButton') end end");
  expect(addon.eval("return __tells"), "the whisper to Thane").toEqual(["TEST-ONLY Thane-Azjol-Nerub"]);
  addon.fire("PARTY_INVITE_REQUEST", "TEST-ONLY Someone", false, false, false);
  expect(addon.frame("Vanguard_PrepCard").visible, "a stranger's invite: nothing").toBe(false);
  addon.fire("PARTY_INVITE_REQUEST", "TEST-ONLY Thane", false, false, false);
  const info = addon.eval("local out = {} for _, fs in ipairs(Vanguard_PrepCard.info) do if fs:IsShown() then out[#out + 1] = fs:GetText() end end return out");
  expect([addon.frame("Vanguard_PrepCard").visible, info], "the card, with who and where").toEqual([true, ["SHADOWFANG KEEP", "Invited by TEST-ONLY Thane", "Levels 22-30"]]);
  addon.eval("Vanguard_PrepCard:Hide()");
  addon.fire("PARTY_INVITE_REQUEST", "TEST-ONLY Thane", false, false, false);
  expect(addon.frame("Vanguard_PrepCard").visible, "once per whisper").toBe(false);
});

it("a whisper older than half an hour, or a post naming no dungeon, brings no card", () => {
  const addon = player();
  addon.eval(`local GB = ns.GetModule("GroupBoard")
    GB.NoteWhisper({ sender = "TEST-ONLY Old", dungeon = { name = "Shadowfang Keep", min = 22, max = 30 } })
    GB.NoteWhisper({ sender = "TEST-ONLY Any" })`);
  addon.advance(1801);
  addon.fire("PARTY_INVITE_REQUEST", "TEST-ONLY Old", false, false, false);
  addon.fire("PARTY_INVITE_REQUEST", "TEST-ONLY Any", false, false, false);
  expect(addon.frame("Vanguard_PrepCard").visible, "neither").toBe(false);
  expect(chatHas(addon, /Invited/), "and nothing in chat").toBe(false);
});
