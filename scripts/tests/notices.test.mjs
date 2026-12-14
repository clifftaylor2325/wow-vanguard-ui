// notices: the cohesion spine in the TEST-ONLY headless client: the notice lane (Core/Notices.lua), the lines that
// open (Core/Links.lua) and What you play (Core/Role.lua).

import { expect, it } from "vitest";
import { CLICK_LUA, chatHas, loggedIn, setCombat } from "./helpers.mjs";

// TEST-ONLY: two panels of the test's own, each shown by a show() that counts its turns, and a poster for each.
const PANELS = `
  __shown = {}
  function __panel(name)
    local f = CreateFrame("Frame", "TestOnly_" .. name, UIParent)
    f:SetSize(100, 40)
    f:Hide()
    return f
  end
  __a, __b = __panel("A"), __panel("B")
  function __showFor(f, name, ok)
    if ok == false then return false end
    table.insert(__shown, name)
    f:Show()
    return true
  end
  function __post(f, name, extra)
    local n = { key = name, frame = f, title = "TEST-ONLY " .. name, text = "TEST-ONLY words", show = __showFor, args = { f, name } }
    for k, v in pairs(extra or {}) do n[k] = v end
    ns.Notices.Post(n)
  end
`;

// The lane, logged in, with the panels.
const lane = (extra = "") => loggedIn(CLICK_LUA + extra + PANELS);
// What showed so far, in order, and what shows now.
const shown = (addon) => {
  const out = addon.eval("return { shown = __shown, current = ns.Notices.current and ns.Notices.current.key or false, waiting = ns.Notices.Waiting() }");
  return { ...out, shown: Array.isArray(out.shown) ? out.shown : [] };
};
// The session list's titles.
const listed = (addon) => {
  const out = addon.eval("local out = {} for i, e in ipairs(ns.Notices.Session().list) do out[i] = e.title end return out");
  return Array.isArray(out) ? out : [];
};

it("notices: one at a time in the lane's spot, the next when the one on screen goes", () => {
  const addon = lane();
  addon.eval('__post(__a, "A") __post(__b, "B")');
  expect(shown(addon), "A shows, B waits").toEqual({ shown: ["A"], current: "A", waiting: 1 });
  const spot = addon.eval("local p, rel = __a:GetPoint(1) return { p, rel == ns.Notices.Anchor(), ns.MoverFrame('chatwatch') == Vanguard_Notices }");
  expect(spot, "hung from the lane's spot, the Notices handle in unlock mode").toEqual(["TOP", true, true]);
  addon.eval("__a:Hide()");
  expect(shown(addon), "A gone: B's turn").toEqual({ shown: ["A", "B"], current: "B", waiting: 0 });
  addon.eval('__post(__b, "B2")');
  expect(shown(addon), "a notice for the panel on screen takes its place at once").toEqual({ shown: ["A", "B", "B2"], current: "B2", waiting: 0 });
  expect(listed(addon), "every one on the session's list").toEqual(["TEST-ONLY A", "TEST-ONLY B", "TEST-ONLY B2"]);
});

it("notices: a fight holds every notice, a waiting one is replaced by key, and a show that has nothing goes on to the next", () => {
  const addon = lane();
  setCombat(addon, true);
  addon.eval('__post(__a, "A") __post(__b, "B") __post(__b, "B", { text = "TEST-ONLY newer" })');
  expect(shown(addon), "nothing in the fight; B waits once").toEqual({ shown: [], current: false, waiting: 2 });
  addon.eval('__post(__a, "A", { args = { __a, "A", false } })');
  setCombat(addon, false);
  expect(shown(addon), "the fight over: A had nothing to show, so B comes at once").toEqual({ shown: ["B"], current: "B", waiting: 0 });
  addon.eval("ns.Notices.MOST_WAITING = 1");
  addon.eval('__post(__a, "C") __post(__a, "D", { key = "D", frame = __panel("D") })');
  expect(addon.eval("return ns.Notices.waiting[1].key"), "past the most waiting, the oldest waiting goes (it stays on the list)").toBe("D");
  expect(listed(addon).length, "six posts, the replaced ones too, all listed").toBe(6);
});

it("notices: asked for, it shows at once over another; quiet keeps only the list; the session list keeps through a reload", () => {
  const addon = lane();
  addon.eval('__post(__a, "A") __post(__b, "B", { asked = true })');
  expect([shown(addon), addon.eval("return __a:IsShown()")], "B asked: A goes, B shows").toEqual([{ shown: ["A", "B"], current: "B", waiting: 0 }, false]);
  setCombat(addon, true);
  addon.eval('__post(__a, "A2", { asked = true })');
  expect(shown(addon).waiting, "asked in a fight: it waits like the rest").toBe(1);
  setCombat(addon, false);
  addon.eval("__b:Hide()");
  addon.eval('ns.Notices.Settings().loud = "quiet" __post(__b, "Q")');
  expect([shown(addon).shown.includes("Q"), listed(addon).includes("TEST-ONLY Q"), addon.eval("return ns.Notices.Loud()")], "quiet: listed, not shown, no sound").toEqual([false, true, false]);
  addon.fire("PLAYER_ENTERING_WORLD", false, true);
  expect(listed(addon).length, "a reload keeps the list").toBe(2);
  addon.fire("PLAYER_ENTERING_WORLD", true, false);
  expect(listed(addon), "a new login starts it afresh").toEqual([]);
  addon.eval("VanguardCharDB.notices = 'TEST-ONLY broken'");
  expect(listed(addon), "a broken saved list is made again").toEqual([]);
  addon.eval("ns.Notices.MOST_KEPT = 2");
  addon.eval('__post(__a, "1") __post(__a, "2") __post(__a, "3")');
  expect(listed(addon), "the last MOST_KEPT kept").toEqual(["TEST-ONLY 2", "TEST-ONLY 3"]);
});

it("notices: /vg notices and the General page's button list the session, each with its Show link", () => {
  const addon = lane();
  addon.slash("notices");
  expect(chatHas(addon, /Nothing yet this session\./), "none yet").toBe(true);
  addon.eval('__post(__a, "A", { link = "run:town" }) __post(__a, "B")');
  addon.clearChat();
  addon.eval('ns.Options.Show("general")');
  expect(addon.eval('return __click("Notices this session")'), "the button").toBe(true);
  const lines = addon.chat().join("\n");
  expect(lines, "the count and both lines").toMatch(/This session: 2 notice\(s\)\./);
  expect(addon.chatRaw().some((l) => l.includes("|Haddon:Vanguard:go:run:town|hShow|h")), "the first ends in its Show link").toBe(true);
  expect(addon.chat().filter((l) => / TEST-ONLY B: TEST-ONLY words$/.test(l)).length, "the second has none").toBe(1);
});

it("notices: the loudness choice and the cards on General; Town run, prep and the toast go through the lane", () => {
  const addon = lane();
  const row = '(function() for _, r in ipairs(ns.Options.PAGES[1].rows()) do if r[2] == "How much Vanguard tells you" then return r end end end)()';
  expect(addon.eval(`local r = ${row} r[5]("cards") return { r[4](), r[6], ns.Notices.Loud() }`), "the loudness choice, its default Everything").toEqual(["cards", "all", false]);
  addon.slash("town");
  expect(addon.eval("return ns.Notices.current and ns.Notices.current.key"), "/vg town: the card, asked, in the lane").toBe("townrun");
  addon.eval('ns.GetModule("ChatWatch").Notify("TEST-ONLY Title", "TEST-ONLY line")');
  expect([addon.eval("return ns.Notices.Waiting()"), addon.eval("return Vanguard_ChatWatchToast:IsShown()")], "the toast waits for the card").toEqual([1, false]);
  addon.eval("Vanguard_TownRun:Hide()");
  expect(addon.eval("return Vanguard_ChatWatchToast:IsShown()"), "and shows when it goes").toBe(true);
});

it("lines that open: a chat line's /vg words are links; a click runs the command or opens the page, after a fight", () => {
  const addon = lane();
  addon.clearChat();
  addon.eval('ns.Chat("TEST-ONLY Errands is off (/vg > Modules).") ns.Chat("TEST-ONLY (/vg town) and /vg > Town and gear > Craft queue")');
  addon.eval('ns.Chat("TEST-ONLY /vg graphics undo puts it back. /vg watch add <x> /vg nosuch. /vg > Nowhere.")');
  const raw = addon.chatRaw();
  expect(raw[0], "a page").toContain("|Haddon:Vanguard:go:page:modules|h/vg > Modules|h|r).");
  expect(raw[1], "a command, and a page with its row").toContain("|Haddon:Vanguard:go:run:town|h/vg town|h|r)");
  expect(raw[1]).toContain("|Haddon:Vanguard:go:page:town>Craft queue|h/vg > Town and gear > Craft queue|h|r");
  expect(raw[2].includes("|H"), "a sentence after /vg, a placeholder, an unknown word, an unknown page: no link").toBe(false);
  expect(addon.chat()[1], "the player reads the same words").toMatch(/\(\/vg town\) and \/vg > Town and gear > Craft queue$/);
  addon.eval('EventRegistry:TriggerEvent("SetItemRef", "addon:Vanguard:go:page:town>Craft queue", "x")');
  expect(addon.eval("return ns.Options.current"), "the page link opens its page").toBe("town");
  addon.eval('EventRegistry:TriggerEvent("SetItemRef", "item:1", "x") EventRegistry:TriggerEvent("SetItemRef", "addon:Vanguard:go:nosuch:x", "x")');
  setCombat(addon, true);
  addon.clearChat();
  addon.eval('EventRegistry:TriggerEvent("SetItemRef", "addon:Vanguard:go:run:notices", "x")');
  expect([chatHas(addon, /That waits for the end of the fight\./), chatHas(addon, /Nothing yet this session|This session/)], "in a fight it waits").toEqual([true, false]);
  setCombat(addon, false);
  expect(chatHas(addon, /This session|Nothing yet/), "and runs when it ends").toBe(true);
  expect([addon.eval('return (ns.Links.Command("Try it (/vg fix)."))'), addon.eval('return (ns.Links.Command("no command here"))')], "the command a text names").toEqual(["fix", null]);
  expect(addon.eval("return ns.Links.Lines(nil)"), "no text passes").toBe(null);
});

it("lines that open: What's new's lines that open something end in Show me; one naming a command runs it", () => {
  const addon = lane();
  addon.eval(`ns.WhatsNew.Show({ version = "TEST-ONLY", groups = { { label = "TEST-ONLY", items = {
    { text = "TEST-ONLY runs a command (/vg notices)." }, { text = "TEST-ONLY plain." } } } } })`);
  const line = addon.eval("return { Vanguard_WhatsNew.lines[1].text:GetText(), Vanguard_WhatsNew.lines[2].text:GetText(), Vanguard_WhatsNew.hint:IsShown() }");
  expect(line[0], "Show me after it").toMatch(/^TEST-ONLY runs a command \(\/vg notices\)\. {2}\|c[0-9a-f]{8}Show me\|r$/);
  expect([line[1], line[2]], "a plain line has none; the click hint shows").toEqual(["TEST-ONLY plain.", true]);
  addon.clearChat();
  addon.click("Vanguard_WhatsNew.lines[1]");
  expect([chatHas(addon, /Nothing yet this session\./), addon.eval("return Vanguard_WhatsNew:IsShown()")], "the click runs it and closes the window").toEqual([true, false]);
});

it("what you play: one answer per character, read by setup, key setup, click casting, gear upgrades and the group board", () => {
  const addon = lane();
  // What each reader makes of the answer: the role, setup's layout, key setup's role, Weigh stats for, the whisper role.
  const readers = () => addon.eval(`return { ns.Role.Current(), ns.Setup.GuessLayout(), ns.KeybindsLayouts.GuessRole("PALADIN"),
    ns.GetModule("Upgrades").Role(), ns.GetModule("GroupBoard").MyRole() }`);
  expect(readers(), "Automatic: damage with no group role").toEqual(["damage", "damage", "levelling", "damage", "dps"]);
  addon.eval('ns.Role.Set("healer")');
  expect([addon.eval("return VanguardCharDB.role"), ...readers().slice(0, 1)], "kept on the character").toEqual(["healer", "healer"]);
  expect(readers(), "every reader follows").toEqual(["healer", "healing", "healer", "healer", "healer"]);
  addon.eval('ns.Role.Set("auto")');
  expect([addon.eval("return VanguardCharDB.role"), addon.eval("return ns.Role.Answer()")], "Automatic clears it").toEqual([null, null]);
  addon.eval('VanguardCharDB.role = "TEST-ONLY nonsense"');
  expect(addon.eval("return ns.Role.Answer()"), "an unknown saved answer reads as Automatic").toBe(null);
});

it("what you play: the card names what each feature does with it, a feature set on its own says so, and its button opens its page", () => {
  const addon = lane();
  addon.eval('ns.Role.Set("tank") ns.Options.Show("general") ns.Options.ShowTab("What you play")');
  expect(addon.texts("Gear upgrades: weighs stats for Tank.").length + addon.texts("Group board: answers as Tank.").length, "both follow").toBe(2);
  addon.eval('ns.Settings("Upgrades").role = "healer" ns.Settings("GroupBoard").role = "dps" ns.Role.Set("tank")');
  addon.eval('ns.Options.Show("general") ns.Options.ShowTab("What you play")');
  expect([addon.texts("Gear upgrades: Set on its own page to Healer.").length, addon.texts("Group board: Set on its own page to Damage.").length], "set on their own pages").toEqual([1, 1]);
  expect(addon.eval(`return __click("Open the group board's settings")`), "the button").toBe(true);
  expect(addon.eval("return ns.Options.current"), "the button opens its page").toBe("chat");
});

it("notices: a card hidden as a fight starts lets nothing in until it ends; asked, a notice takes the place of its waiting copy", () => {
  const addon = lane();
  addon.eval('__post(__a, "A") __post(__b, "B")');
  addon.fire("PLAYER_REGEN_DISABLED");
  addon.eval("__a:Hide()");
  expect(shown(addon), "the fight's first event: B still waits").toEqual({ shown: ["A"], current: false, waiting: 1 });
  addon.fire("PLAYER_REGEN_ENABLED");
  expect(shown(addon).current, "the fight over: B").toBe("B");
  addon.eval('__post(__a, "A2")');
  addon.eval('__post(__a, "A2", { asked = true })');
  addon.eval("__a:Hide()");
  expect([shown(addon).shown.filter((n) => n === "A2").length, shown(addon).waiting], "the asked one showed once, its waiting copy gone").toEqual([1, 0]);
});

it("notices: what came during a login's load stays on its list; another player's /vg words are never a link", () => {
  const addon = lane('VanguardCharDB.notices = { list = { { title = "TEST-ONLY last session" } } } ns.Notices.Note({ title = "TEST-ONLY Before" })\n');
  expect(listed(addon), "the login dropped last session's, and kept the one from its own load").toEqual(["TEST-ONLY Before"]);
  addon.eval('ns.Notices.Note({ title = "Seller", text = "wts stuff /vg town now" })');
  addon.clearChat();
  addon.slash("notices");
  expect(addon.chatRaw().some((l) => l.includes("|Haddon:Vanguard:go:run:town")), "the quoted words stay plain").toBe(false);
  expect(addon.chat().some((l) => l.includes("Seller: wts stuff /vg town now")), "with a no-break space after /vg").toBe(true);
});

it("notices: a chat watch alert with its toast switched off rings at once, outside the lane, and is noted on the list", () => {
  const addon = lane("SOUNDKIT = { TELL_MESSAGE = 3081 }\n");
  addon.slash("watch add lfm");
  addon.eval('ns.Settings("ChatWatch").toast = false __post(__a, "A")');
  addon.fire("CHAT_MSG_CHANNEL", "LFM deadmines", "Lightmend", "Common", "2. Trade", "", "", 2, 2, "Trade", 7, 9001, "g");
  const rang = addon.eval("local n = 0 for _, s in ipairs(__wfgWorld.sounds) do if s == 3081 then n = n + 1 end end return n");
  expect([rang, listed(addon).includes("Lightmend"), shown(addon).waiting], "the sound now, the list notes it, nothing queued").toEqual([1, true, 0]);
});

it("notices: a helper's unasked chat line goes on the list and in chat, and on Quiet on the list only", () => {
  const addon = lane();
  const say = 'ns.Notices.Say({ title = "TEST-ONLY Hint", text = "TEST-ONLY hint line (/vg town).", link = "run:town" })';
  addon.eval(say);
  expect([chatHas(addon, /TEST-ONLY hint line \(\/vg town\)\.$/), listed(addon).includes("TEST-ONLY Hint")], "Everything: in chat and listed").toEqual([true, true]);
  addon.clearChat();
  addon.eval(`ns.Notices.Settings().loud = "quiet" ${say}`);
  expect([chatHas(addon, /TEST-ONLY hint line/), listed(addon).filter((t) => t === "TEST-ONLY Hint").length], "Quiet: listed only").toEqual([false, 2]);
  addon.slash("notices");
  expect(addon.chatRaw().some((l) => l.includes("TEST-ONLY hint line") && l.includes("|Haddon:Vanguard:go:run:town|hShow|h")), "the list's line has its Show link").toBe(true);
});

it("notices: the other-addons line at login goes through the lane, so on Quiet it waits on the list", () => {
  const saved = 'VanguardDB.profiles = { Default = { Notices = { loud = "quiet" } } }';
  const addon = loggedIn("__wfgStub.world.loaded.Bagnon = true\n", { savedVariables: saved });
  const listedNow = addon.eval("local out = {} for i, e in ipairs(ns.Notices.Session().list) do out[i] = e.title end return out");
  expect([chatHas(addon, /also does/), Object.values(listedNow ?? {}).includes("Other addons")], "not in chat, on the list").toEqual([false, true]);
});
