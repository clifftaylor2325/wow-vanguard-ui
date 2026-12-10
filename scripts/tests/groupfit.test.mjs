// groupfit: Vanguard's real Lua in the TEST-ONLY headless client (scripts/lib/lua-harness.mjs).
// Modules/GroupFit.lua: the group board weighs each looking-for-more post against your level, your role and
// your own quest log; posts that fit you go first with an accent bar and a tooltip line, and a chime can ring.

import { expect, it } from "vitest";
import { CLICK_LUA, loggedIn } from "./helpers.mjs";

// TEST-ONLY whisper calls and the alert sound, recorded.
const FIT_ENV = `
  SOUNDKIT = { TELL_MESSAGE = 3081 }
  __tells = {}
  ChatFrameUtil = {
    SendTellWithMessage = function(name, text) table.insert(__tells, name .. " | " .. text) end,
    SendTell = function(name) table.insert(__tells, name) end,
  }
`;

// TEST-ONLY quest log: two quests under Wailing Caverns, one under Shadowfang Keep, one in a zone.
const QUESTS = `__wfgWorld.quests = {
  { title = "Wailing Caverns", isHeader = true }, { questID = 1, title = "TEST-ONLY Serpentbloom" }, { questID = 2, title = "TEST-ONLY Leaders" },
  { title = "Shadowfang Keep", isHeader = true }, { questID = 3, title = "TEST-ONLY Arugal" },
  { title = "The Barrens", isHeader = true }, { questID = 4, title = "TEST-ONLY Plainstrider" },
}`;

// A logged-in level 24 mage (role Automatic reads as DPS) with the quest log above.
function fitting(saved) {
  const addon = loggedIn(FIT_ENV + CLICK_LUA, saved ? { savedVariables: saved } : undefined);
  addon.eval("__wfgWorld.units.player.level = 24");
  addon.eval(QUESTS);
  return addon;
}

// A chat line on a numbered channel.
const post = (addon, text, sender) => addon.fire("CHAT_MSG_CHANNEL", text, sender, "Common", "4. LookingForGroup", "", "", 4, 4, "LookingForGroup", 7, 1, "g");

// Four posts, oldest first: two that fit you (SFK and WC ask for DPS), one asking for a tank, one looking for a group.
function fourPosts(addon) {
  post(addon, "LFM SFK need dps", "Sfk");
  post(addon, "LFM WC need dps", "Wc");
  post(addon, "LFM BFD need tank", "Bfd");
  post(addon, "LFG WC", "Solo");
}

// The board's rows, top to bottom: the sender and whether its fit bar shows.
const marked = (addon) => addon.eval(`local f, out = Vanguard_GroupBoard, {}
  for i = 1, f.rows.used do local b = f.rows[i] out[i] = b.sender:GetText() .. (b.fit:IsShown() and " *" or "") end
  return out`);

// The toast the chat alert shows: shown, its title, its line.
const toast = (addon) => addon.eval("local f = Vanguard_ChatWatchToast if not f then return { false } end return { f:IsShown(), f.sender:GetText(), f.line:GetText() }");

it("group fit: your quest log is counted by heading, a leading 'The' and case aside", () => {
  const addon = fitting();
  expect(addon.eval("local c = ns.GetModule('GroupBoard').QuestCounts() return { c['wailing caverns'], c['shadowfang keep'], c['barrens'] }"), "two, one, one").toEqual([2, 1, 1]);
  expect(addon.eval("return ns.GetModule('GroupBoard').QuestsFor({ dungeon = { name = 'The Wailing Caverns' } })"), "'The' dropped on both sides").toBe(2);
  expect(addon.eval("return ns.GetModule('GroupBoard').QuestsFor({})"), "no dungeon named: none").toBe(0);
  addon.eval("__wfgWorld.quests = {} C_QuestLog.GetNumQuestLogEntries = function() return __wfgWorld.secret(3) end");
  expect(addon.eval("local n = 0 for _ in pairs(ns.GetModule('GroupBoard').QuestCounts()) do n = n + 1 end return n"), "a hidden count reads as none").toBe(0);
});

it("group fit: posts that fit you go first, more of your quests there first, each with the accent bar", () => {
  const addon = fitting();
  fourPosts(addon);
  addon.slash("lfg");
  expect(marked(addon), "WC (two quests) before SFK (one); then the rest newest first, unmarked").toEqual(["Wc *", "Sfk *", "Solo", "Bfd"]);
  expect(addon.eval("return { Vanguard_GroupBoard.rows[1].fit:GetWidth(), Vanguard_GroupBoard.rows[1].fit.__layer }"), "a thin bar on the artwork layer").toEqual([2, "ARTWORK"]);
  expect(addon.eval("return #ns.errors"), "no errors").toBe(0);
});

it("group fit: with no quests there, the newer fitting post goes first", () => {
  const addon = fitting();
  addon.eval("__wfgWorld.quests = {}");
  fourPosts(addon);
  addon.slash("lfg");
  expect(marked(addon), "WC is newer than SFK").toEqual(["Wc *", "Sfk *", "Solo", "Bfd"]);
  post(addon, "LFM SFK need dps now", "Sfk");
  addon.update(0);
  expect(marked(addon)[0], "SFK posted again: now newest").toBe("Sfk *");
});

it("group fit: Posts that fit you first off keeps the board's own order, and the bar still marks a fit", () => {
  const addon = fitting();
  addon.eval('ns.Settings("GroupBoard").fitFirst = false');
  fourPosts(addon);
  addon.slash("lfg");
  expect(marked(addon), "newest first").toEqual(["Solo", "Bfd", "Wc *", "Sfk *"]);
});

it("group fit: a fitting row's tooltip says why it fits, with your quests there when you have some", () => {
  const addon = fitting();
  fourPosts(addon);
  addon.slash("lfg");
  // The tooltip lines of row i, after the mouse enters it.
  const tip = (i) => addon.eval(`local b = Vanguard_GroupBoard.rows[${i}] b.__scripts.OnEnter(b) local out = {} for j, l in ipairs(GameTooltip.__lines) do out[j] = l.text end return out`);
  // Text painted in the accent's text colour, as the fit line is.
  const paint = (text) => addon.eval(`return ns.Theme.Paint(${JSON.stringify(text)}, "accentText")`);
  expect(tip(1)[2], "WC: two quests").toBe(paint("Fits you: your level, your role, and 2 of your quests are there."));
  addon.eval("__wfgWorld.quests = {}");
  expect(tip(2)[2], "SFK with an empty log: level and role").toBe(paint("Fits you: your level and your role."));
  expect(tip(3).length, "LFG: no fit line, just the sender, the line and the click hint").toBe(3);
});

it("group fit: a post is not a fit off your level, for another role, or looking for a group", () => {
  const addon = fitting();
  // Whether the post parsed from text fits a player of the given level.
  const fits = (text, level = 24) => addon.eval(`local GB = ns.GetModule("GroupBoard") return GB.FitsYou(GB.Parse(${JSON.stringify(text)}), ${level})`);
  expect(fits("LFM WC need dps"), "WC at 24, DPS").toBe(true);
  expect(fits("LFM WC"), "no role named: anyone").toBe(true);
  expect(fits("LFM BRD need dps"), "BRD is far over 24").toBe(false);
  expect(fits("LFM WC need tank"), "a tank only").toBe(false);
  expect(fits("LFG WC dps"), "looking for a group").toBe(false);
  expect(fits("LFM anything need dps"), "no dungeon").toBe(false);
  expect(addon.eval('local GB = ns.GetModule("GroupBoard") return GB.FitsYou(GB.Parse("LFM WC"), nil)'), "no level known").toBe(false);
});

it("group fit: the chime is off by default; on, a fitting post rings the chat alert and its click opens the whisper", () => {
  const addon = fitting();
  post(addon, "LFM WC need dps", "Wc");
  expect(toast(addon)[0], "off: no toast").toBe(false);
  addon.eval('ns.Settings("GroupBoard").fitChime = true');
  post(addon, "LFM BFD need tank", "Bfd");
  expect(toast(addon)[0], "on, but the post doesn't fit: no toast").toBe(false);
  post(addon, "LFM SFK need dps", "Sfk");
  expect(toast(addon), "the title names the dungeon, the line is the post").toEqual([true, "A group fits you: Shadowfang Keep", "LFM SFK need dps"]);
  expect(addon.eval("local n = 0 for _, s in ipairs(__wfgWorld.sounds) do if s == 3081 then n = n + 1 end end return n"), "the alert sound once").toBe(1);
  addon.click("Vanguard_ChatWatchToast");
  expect(addon.eval("return __tells[1]"), "the click opens the whisper to the sender").toMatch(/^Sfk \|/);
  expect(addon.eval("return #ns.errors"), "no errors").toBe(0);
});

it("group fit: the board's card has both switches, and they write the board's settings", () => {
  const addon = fitting();
  addon.eval('ns.Options.Show("chat")');
  addon.eval('__click("Posts that fit you first")');
  addon.eval('__click("Chime when a post fits you")');
  expect(addon.eval('local s = ns.Settings("GroupBoard") return { s.fitFirst, s.fitChime }'), "first off, chime on").toEqual([false, true]);
});

it("group fit: a group that posts again rings once; another dungeon, or past the time posts are kept, rings again", () => {
  const addon = fitting();
  addon.eval('ns.Settings("GroupBoard").fitChime = true');
  // How many times the alert sound has played.
  const rings = () => addon.eval("local n = 0 for _, s in ipairs(__wfgWorld.sounds) do if s == 3081 then n = n + 1 end end return n");
  post(addon, "LFM WC need dps", "Wc");
  addon.advance(30);
  post(addon, "LFM WC need dps!", "Wc");
  expect(rings(), "the same group again: once").toBe(1);
  post(addon, "LFM SFK need dps", "Wc");
  expect(rings(), "now for another dungeon").toBe(2);
  addon.advance(11 * 60);
  post(addon, "LFM SFK need dps", "Wc");
  expect(rings(), "past the ten minutes a post is kept").toBe(3);
});

it("group fit: the board's switches are followed by Change history and found by What's this?", () => {
  const addon = fitting();
  addon.eval('time = function() return 1000000 end');
  addon.advance(1.1);
  addon.eval('ns.Options.Show("chat")');
  addon.eval('__click("Posts that fit you first")');
  addon.advance(1.1);
  expect(addon.eval('local CH = ns.GetModule("ChangeHistory") return CH.LineText(CH.Lines()[1])')).toBe("Posts that fit you first: on → off");
  expect(addon.eval('local hit = ns.Options.ModuleHit("GroupBoard") return hit ~= nil')).toBe(true);
});
