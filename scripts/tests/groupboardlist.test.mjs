// groupboardlist: one board, both sources (Modules/GroupBoardList.lua) and List my group (Modules/GroupBoardForm.lua),
// the game's own group list beside chat on the group board, in the TEST-ONLY headless client.

import { expect, it } from "vitest";
import { CLICK_LUA, chatHas, loggedIn, setCombat } from "./helpers.mjs";

// TEST-ONLY group list: results by ID ({ leaderName, activityIDs, numMembers, ... }), members' roles by result, the
// activities (10 Shadowfang Keep, 11 Wailing Caverns, 12 Molten Core in the raids' category, 13 a questing group the
// board doesn't know, 14 Ragefire Chasm with no size), and the searches and listings asked, recorded. __accept is what CreateListing answers; __active whether a listing is up.
const LIST_ENV = `
  __tells, __opened, __searched, __listings = {}, {}, {}, {}
  ChatFrameUtil = {
    SendTellWithMessage = function(name, text) table.insert(__tells, name .. " | " .. text) end,
    SendTell = function(name) table.insert(__tells, name) end,
    OpenChat = function(text) table.insert(__opened, text) end,
  }
  __results, __members, __accept, __active = {}, {}, true, false
  __activities = {
    [10] = { fullName = "Shadowfang Keep", maxNumPlayers = 5, categoryID = 2 },
    [11] = { fullName = "Wailing Caverns", maxNumPlayers = 5, categoryID = 2 },
    [12] = { fullName = "Molten Core", maxNumPlayers = 40, categoryID = 4 },
    [13] = { fullName = "TEST-ONLY Questing", maxNumPlayers = 5, categoryID = 6 },
    [14] = { fullName = "Ragefire Chasm", categoryID = 2 },
  }
  C_LFGList = {
    GetSearchResults = function() local ids = {} for id in pairs(__results) do ids[#ids + 1] = id end table.sort(ids) return #ids, ids end,
    GetSearchResultInfo = function(id) return __results[id] end,
    GetSearchResultPlayerInfo = function(id, i) local r = (__members[id] or {})[i] if r then return { assignedRole = r } end end,
    GetActivityInfoTable = function(id) return __activities[id] end,
    Search = function(...) if __searchFails then error("TEST-ONLY") end table.insert(__searched, { ... }) end,
    CreateListing = function(info) table.insert(__listings, info.activityIDs[1]) return __accept end,
    HasActiveEntryInfo = function() return __active end,
  }
`;

// TEST-ONLY quest log: two quests under Wailing Caverns, one under Shadowfang Keep.
const QUESTS = `__wfgWorld.quests = {
  { title = "Wailing Caverns", isHeader = true }, { questID = 1, title = "TEST-ONLY Serpentbloom" }, { questID = 2, title = "TEST-ONLY Leaders" },
  { title = "Shadowfang Keep", isHeader = true }, { questID = 3, title = "TEST-ONLY Arugal" },
}`;

// A logged-in level 24 mage (role Automatic reads as DPS) with the group list above and the board open, showing every
// dungeon's posts (Only dungeons for my level off).
function board() {
  const addon = loggedIn(LIST_ENV + CLICK_LUA, { savedVariables: "VanguardDB.profiles = { Default = { GroupBoard = { mine = false } } }" });
  addon.eval("__wfgWorld.units.player.level = 24");
  addon.eval(QUESTS);
  addon.slash("lfg");
  return addon;
}

// The game hands over its results, and the board reads them a moment later.
const results = (addon, lua = "") => { addon.eval(lua); addon.fire("LFG_LIST_SEARCH_RESULTS_RECEIVED"); addon.advance(0.5); };
// The board's visible rows: [kind, dungeon, roles, sender] each.
const rows = (addon) => Object.values(addon.eval(`local f, out = Vanguard_GroupBoard, {}
  for i = 1, f.rows.used do local b = f.rows[i] out[i] = { b.kind:GetText(), b.dungeon:GetText(), b.roles:GetText(), b.sender:GetText() } end
  return out`));
// Row i's tooltip lines.
const tip = (addon, i) => Object.values(addon.eval(`local b = Vanguard_GroupBoard.rows[${i}] b.__scripts.OnEnter(b)
  local out = {} for j, l in ipairs(GameTooltip.__lines) do out[j] = l.text end return out`));
// A chat line on a numbered channel.
const post = (addon, text, sender) => addon.fire("CHAT_MSG_CHANNEL", text, sender, "Common", "4. LookingForGroup", "", "", 4, 4, "LookingForGroup", 7, 1, "g");
// Clicks a button of the board or the form by its field.
const click = (addon, frame, field) => addon.eval(`local b = ${frame}.${field} b:GetScript("OnClick")(b, "LeftButton")`);
// The form's line and status.
const form = (addon) => addon.eval("local f = Vanguard_GroupForm return { shown = f:IsShown(), line = f.line:GetText(), status = f.status:GetText() }");

it("the game's group list joins the board: its groups as looking-for-more posts with the roles they lack", () => {
  const addon = board();
  results(addon, `__results = {
    [1] = { leaderName = "Lead-Realm", activityIDs = { 10 }, numMembers = 3 },
    [2] = { leaderName = "Solo", activityIDs = { 11 }, numMembers = 1 },
    [3] = { leaderName = "Gone", activityIDs = { 10 }, numMembers = 1, isDelisted = true },
    [4] = { leaderName = "Me", activityIDs = { 10 }, numMembers = 1, hasSelf = true },
    [5] = { leaderName = __wfgWorld.secret("Hidden"), activityIDs = { 10 }, numMembers = 1 },
    [6] = { leaderName = "Raid", activityIDs = { 12 }, numMembers = 1 },
    [7] = { leaderName = "Unknown", activityIDs = { 99 }, numMembers = 1 },
    [8] = { leaderName = "Masked", activityIDs = { 11 }, numMembers = 2 },
    [9] = { leaderName = "Quester", activityIDs = { 13 }, numMembers = 1 },
    [10] = { leaderName = "Sizeless", activityIDs = { 14 }, numMembers = __wfgWorld.secret(2) },
  }
  __members = { [1] = { "TANK", "HEALER", "DAMAGER" }, [2] = { "DAMAGER" }, [8] = { "TANK", "NONE" } }`);
  const shown = rows(addon);
  expect(shown.map((r) => r[3]).sort(), "delisted, your own, a hidden leader and no dungeon the board knows are left out").toEqual(["Lead", "Masked", "Raid", "Sizeless", "Solo"]);
  const lead = shown.find((r) => r[3] === "Lead");
  const solo = shown.find((r) => r[3] === "Solo");
  expect([lead[0], lead[1], lead[2]], "Shadowfang Keep lacks two DPS").toEqual(["LFM", "Shadowfang Keep", "DPS"]);
  expect([solo[1], solo[2]], "one DPS in: tank and healer still wanted").toEqual(["Wailing Caverns", "Tank, Healer, DPS"]);
  expect(shown.find((r) => r[3] === "Masked")[2], "a member with no plain role: no roles claimed").toBe("");
  const at = shown.findIndex((r) => r[3] === "Raid") + 1;
  const raid = tip(addon, at);
  expect([shown[at - 1][2], raid[1], raid.some((l) => l.includes("From the game's group list. Click: whisper the leader."))], "a raid: no roles counted, its count of its size, where it came from").toEqual([
    "", "Listed in the game's group list: 1 of 40 in the group.", true,
  ]);
  const sizeless = shown.findIndex((r) => r[3] === "Sizeless") + 1;
  expect(tip(addon, sizeless)[1], "an activity with no size, a hidden count").toBe("Listed in the game's group list: 1 in the group.");
  expect(addon.eval("return VanguardDB.groupList"), "the activities and the dungeons' category (not the raids') are remembered").toEqual({
    activities: { "Shadowfang Keep": 10, "Wailing Caverns": 11, "Molten Core": 12, "Ragefire Chasm": 14 }, category: 2,
  });
});

it("a leader who posts in chat and lists the group too shows once: the chat row, marked as in both", () => {
  const addon = board();
  post(addon, "LFM SFK need tank", "Lead-Realm");
  results(addon, `__results = { [1] = { leaderName = "Lead-Realm", activityIDs = { 10 }, numMembers = 3 } }
    __members = { [1] = { "TANK", "HEALER", "DAMAGER" } }`);
  expect(rows(addon), "one row, with the list's count of roles").toEqual([["LFM", "Shadowfang Keep", "DPS", "Lead"]]);
  expect(tip(addon, 1).some((l) => /In chat and in the game's group list\./.test(l)), "the tooltip says both").toBe(true);
  post(addon, "LFM SFK need dps", "Lead-Realm");
  expect(addon.eval("return ns.GetModule('GroupBoard').entries[1].both"), "a new chat post keeps the mark").toBe(true);
  results(addon, "__results = {}");
  expect([rows(addon).length, addon.eval("return ns.GetModule('GroupBoard').entries[1].both or false")], "delisted: the chat row stays, unmarked").toEqual([1, false]);
  results(addon, `__results = { [2] = { leaderName = "Other", activityIDs = { 11 }, numMembers = 1 } }`);
  post(addon, "LFM WC", "Other");
  expect(addon.eval("local e = ns.GetModule('GroupBoard').entries[1] return { e.sender, e.both }"), "a chat post in place of a listed row is in both").toEqual(["Other", true]);
});

it("a group seen in the last read keeps its time; the read waits for the end of a fight", () => {
  const addon = board();
  const one = `__results = { [1] = { leaderName = "Lead", activityIDs = { 10 }, numMembers = 1 } }`;
  results(addon, one);
  const first = addon.eval("return ns.GetModule('GroupBoard').entries[1].time");
  addon.advance(30);
  results(addon);
  addon.fire("LFG_LIST_SEARCH_RESULT_UPDATED", 1);
  addon.advance(0.5);
  expect([rows(addon).length, addon.eval("return ns.GetModule('GroupBoard').entries[1].time")], "the same group, the same time").toEqual([1, first]);
  setCombat(addon, true);
  results(addon, `__results[2] = { leaderName = "Fresh", activityIDs = { 11 }, numMembers = 1 }`);
  expect(rows(addon).length, "in a fight the board waits").toBe(1);
  setCombat(addon, false);
  addon.advance(0.5);
  expect(rows(addon).length, "after it, both").toBe(2);
  addon.eval("ns.GetModule('GroupBoard').MAX = 2");
  post(addon, "LFM WC need tank", "Chat1");
  post(addon, "LFM SFK need tank", "Chat2");
  results(addon, `__results[3] = { leaderName = "Third", activityIDs = { 10 }, numMembers = 1 }`);
  post(addon, "LFM BFD need tank", "Chat3");
  expect(addon.eval("local n = 0 for _, e in ipairs(ns.GetModule('GroupBoard').entries) do if e.source ~= 'list' then n = n + 1 end end return { n, #ns.GetModule('GroupBoard').entries }"),
    "the list's rows never push chat posts off: two chat posts (the cap), three listed groups").toEqual([2, 5]);
  addon.eval("ns.GetModule('GroupBoard').frame:Hide() ns.SetModuleEnabled('GroupBoard', false)");
  addon.eval("ns.GetModule('GroupBoard').ReadList()");
  expect(addon.eval("return #ns.errors"), "off: nothing read").toBe(0);
});

it("Search the list asks the game from the board's button, in the category it learned, and says why when it can't", () => {
  const addon = board();
  addon.clearChat();
  click(addon, "Vanguard_GroupBoard", "search");
  expect([chatHas(addon, /search once in the game's group window/), addon.eval("return #__searched")], "nothing learned yet").toEqual([true, 0]);
  addon.eval(`C_LFGList.GetAvailableCategories = function() return { 2 } end
    C_LFGList.GetAvailableActivities = function(category) return { 10, 11, __wfgWorld.secret(12) } end`);
  click(addon, "Vanguard_GroupBoard", "search");
  expect(addon.eval("return __searched"), "the client's own activities taught it").toEqual([[2, 0, 0]]);
  addon.eval("__searchFails = true");
  click(addon, "Vanguard_GroupBoard", "search");
  expect(chatHas(addon, /didn't take the search/), "a refused search is said").toBe(true);
  setCombat(addon, true);
  addon.eval("ns.GetModule('GroupBoard').SearchList()");
  setCombat(addon, false);
  expect(chatHas(addon, /searched out of a fight/), "not in a fight").toBe(true);
});

// The loading bar and the line under the rows: [bar shown, note].
const loading = (addon) => addon.eval("local f = Vanguard_GroupBoard return { f.loading:IsShown(), f.note:GetText() }");
// Teaches the board the dungeons' category from the client's own activities, so Search the list searches.
const teach = (addon) => addon.eval(`C_LFGList.GetAvailableCategories = function() return { 2 } end
  C_LFGList.GetAvailableActivities = function() return { 10, 11 } end`);

it("a search shows a loading bar over the rows until the game answers, says it failed, or takes too long", () => {
  const addon = board();
  teach(addon);
  expect(loading(addon)[0], "no bar before a search").toBe(false);
  click(addon, "Vanguard_GroupBoard", "search");
  expect(loading(addon), "the bar, and the empty board says it is searching").toEqual([true, "Searching the game's group list…"]);
  results(addon, `__results = { [1] = { leaderName = "Lead", activityIDs = { 10 }, numMembers = 1 } }`);
  expect([loading(addon)[0], rows(addon).length], "the answer ends it, with its group on the board").toEqual([false, 1]);
  click(addon, "Vanguard_GroupBoard", "search");
  addon.fire("LFG_LIST_SEARCH_RESULT_UPDATED", 1);
  addon.advance(0.5);
  expect(loading(addon)[0], "a change to a group of the last search is no answer: it still runs").toBe(true);
  addon.fire("LFG_LIST_SEARCH_FAILED");
  expect(loading(addon)[0], "a failed search ends it").toBe(false);
  addon.fire("LFG_LIST_SEARCH_FAILED");
  click(addon, "Vanguard_GroupBoard", "search");
  addon.advance(addon.eval("return ns.GetModule('GroupBoard').SEARCH_WAIT") + 1);
  expect(loading(addon)[0], "no answer: it gives up after SEARCH_WAIT").toBe(false);
});

it("the loading bar's piece slides across its track, and holds still across all of it with Reduce motion or in a fight", () => {
  const addon = board();
  const span = addon.eval("return Vanguard_GroupBoard.body:GetWidth()");
  // One tick of the bar, dt seconds on: the piece's left edge, width and whether it shows.
  const piece = (dt) => addon.eval(`local bar = Vanguard_GroupBoard.loading ns.GetModule("GroupBoard").LoadingTick(bar, ${dt})
    local _, _, _, x = bar.piece:GetPoint(1) return { x, bar.piece:GetWidth(), bar.piece:IsShown() }`);
  expect(addon.eval("local _, w = ns.GetModule('GroupBoard').PieceSpan(0) return w"), "it starts outside the track's left end").toBe(0);
  expect(piece(0), "at the start, nothing of it is on the track").toEqual([0, 1, false]);
  const cross = addon.eval("return ns.GetModule('GroupBoard').LOADING.cross");
  const [x, w, shown] = piece(cross / 2);
  expect([x > 0, x + w <= span, shown], "half way, it is on the track").toEqual([true, true, true]);
  const [nearLeft, nearW] = addon.eval(`return { ns.GetModule("GroupBoard").PieceSpan(${cross} * 0.95) }`);
  expect([nearLeft + nearW, nearW < span * 0.3], "near the end it is cut at the track's right end").toEqual([span, true]);
  addon.eval("ns.Theme.Settings().reduceMotion = true");
  expect(piece(0.3), "Reduce motion: still, across the whole track").toEqual([0, span, true]);
  addon.eval("ns.Theme.Settings().reduceMotion = false");
  setCombat(addon, true);
  expect(piece(0.3), "in a fight: the same").toEqual([0, span, true]);
  setCombat(addon, false);
});

it("List my group starts on your dungeon with the roles you lack; the line follows the choices", () => {
  const addon = board();
  addon.eval("ns.GetModule('GroupBoard').OnListingFailed()");
  click(addon, "Vanguard_GroupBoard", "listMine");
  expect(form(addon), "Wailing Caverns (two quests), a DPS asking for a tank and a healer").toEqual({
    shown: true, line: "LFM Wailing Caverns need Tank, Healer", status: "Nothing is listed or sent until you press a button.",
  });
  addon.eval("local r = Vanguard_GroupForm.roles[2] r:GetScript('OnClick')(r)");
  addon.eval("Vanguard_GroupForm.pick.set('Shadowfang Keep')");
  expect(form(addon).line, "the healer switched off, another dungeon").toBe("LFM Shadowfang Keep need Tank");
  addon.eval("local r = Vanguard_GroupForm.roles[1] r:GetScript('OnClick')(r)");
  expect(form(addon).line, "no role needed").toBe("LFM Shadowfang Keep");
  click(addon, "Vanguard_GroupForm", "post");
  addon.eval("ChatFrameUtil.OpenChat = nil function ChatFrame_OpenChat(text) table.insert(__opened, 'old ' .. text) end");
  click(addon, "Vanguard_GroupForm", "post");
  expect(addon.eval("return __opened"), "the chat box opens with the line, to send yourself").toEqual(["LFM Shadowfang Keep", "old LFM Shadowfang Keep"]);
  addon.eval("ns.GetModule('GroupBoard').focus = 'The Deadmines' ns.GetModule('GroupBoard').OpenForm()");
  expect(form(addon).line, "the dungeon the board is open on comes first").toBe("LFM The Deadmines need Tank, Healer");
  addon.eval("local GB = ns.GetModule('GroupBoard') GB.focus = nil GB.form.dungeon = nil GB.FormChanged()");
  expect(form(addon).line, "no dungeon at all").toBe("LFM a dungeon need Tank, Healer");
});

it("List in the game's list lists the group for the dungeon's activity, only when it can, and says how it went", () => {
  const addon = board();
  click(addon, "Vanguard_GroupBoard", "listMine");
  click(addon, "Vanguard_GroupForm", "list");
  expect(form(addon).status, "no activity known").toBe("Vanguard doesn't know this dungeon in the game's list yet: press Search the list once.");
  results(addon, `__results = { [1] = { leaderName = "Lead", activityIDs = { 11 }, numMembers = 1 } }`);
  click(addon, "Vanguard_GroupForm", "list");
  expect([addon.eval("return __listings"), form(addon).status], "listed for Wailing Caverns' activity").toEqual([[11], "Asked the game's group list to list your group."]);
  addon.fire("LFG_LIST_ACTIVE_ENTRY_UPDATE", false);
  addon.fire("LFG_LIST_ACTIVE_ENTRY_UPDATE", true);
  expect(form(addon).status, "the game says it is up").toBe("Your group is listed in the game's group list.");
  addon.eval("__active = true");
  click(addon, "Vanguard_GroupForm", "list");
  expect(form(addon).status, "one listing at a time").toBe("Your group is listed already.");
  addon.eval("__active, __accept = false, false");
  click(addon, "Vanguard_GroupForm", "list");
  expect(form(addon).status, "a refused listing").toBe("The game's group list didn't take the listing.");
  addon.eval("__accept = true");
  click(addon, "Vanguard_GroupForm", "list");
  addon.fire("LFG_LIST_ENTRY_CREATION_FAILED");
  expect(form(addon).status, "the game turned it down afterwards").toBe("The game's group list didn't take the listing.");
  setCombat(addon, true);
  addon.eval("ns.GetModule('GroupBoard').ListGroup()");
  expect(form(addon).status, "not in a fight").toBe("Your group can be listed out of a fight.");
  setCombat(addon, false);
  expect(addon.eval("return #__listings"), "three listings asked in all").toBe(3);
});

it("the List my group form closes when the group board is switched off, and its buttons do nothing then (H83-S2-1)", () => {
  const addon = board();
  results(addon, `__results = { [1] = { leaderName = "Lead", activityIDs = { 11 }, numMembers = 1 } }`);
  click(addon, "Vanguard_GroupBoard", "listMine");
  addon.eval("ns.SetModuleEnabled('GroupBoard', false)");
  addon.advance(0.5);
  expect(addon.eval("return { Vanguard_GroupBoard:IsShown(), Vanguard_GroupForm:IsShown() }"), "the form goes with the board").toEqual([false, false]);
  click(addon, "Vanguard_GroupForm", "list");
  click(addon, "Vanguard_GroupForm", "post");
  expect(addon.eval("return { #__listings, #__opened }"), "nothing listed or opened from a module that is off").toEqual([0, 0]);
  addon.eval("ns.SetModuleEnabled('GroupBoard', true)");
  addon.advance(0.5);
  addon.slash("lfg");
  click(addon, "Vanguard_GroupBoard", "listMine");
  click(addon, "Vanguard_GroupForm", "list");
  expect([addon.eval("return Vanguard_GroupForm:IsShown()"), addon.eval("return __listings")], "on again, the form opens and lists").toEqual([true, [11]]);
});
