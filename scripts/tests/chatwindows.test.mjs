// chatwindows: Vanguard's real Lua in the TEST-ONLY headless client (scripts/lib/lua-harness.mjs).
// Modules/ChatWindows.lua: each chat window's size and the game's lock from the Chat page, and
// floating windows as /vg unlock handles.

import { expect, it } from "vitest";
import { createAddon } from "../lib/lua-harness.mjs";
import { luaValue } from "../lib/lua-emit.mjs";
import { chatHas, loggedIn } from "./helpers.mjs";

// TEST-ONLY game chat layout calls, two windows in use (the second one pulled out of the dock).
const ENV = `
  __wfgWorld.chatWindows[1], __wfgWorld.chatWindows[2] = "General", "Loot"
  __saved, __locks = 0, {}
  FCF_SavePositionAndDimensions = function() __saved = __saved + 1 end
  FCF_SetLocked = function(frame, v) __locks[frame:GetName()] = v end
  ChatFrame1:SetSize(400, 150) ChatFrame2:SetSize(300, 120)
  ChatFrame2:SetPoint("TOPLEFT", UIParent, "TOPLEFT", 50, -60)
`;

// The Chat page's rows.
const PAGE = `local page for _, p in ipairs(ns.Options.PAGES) do if p.key == "chat" then page = p end end`;

it("chat windows: a width and a height slider for each window showing, saved in the game's chat layout", () => {
  const addon = loggedIn(ENV);
  const names = addon.eval(`${PAGE} local out = {} for _, r in ipairs(page.rows()) do if r[1] == "slider" and (r[2]:find("General") or r[2]:find("Loot")) then out[#out + 1] = r[2] end end return out`);
  expect(names, "two sliders for each window").toEqual(["General: width", "General: height", "Loot: width", "Loot: height"]);
  const out = addon.eval(`${PAGE} local rows, out = page.rows(), {}
    for _, r in ipairs(rows) do if r[2] == "Loot: width" then out[1] = r[4]() r[5](500) out[2] = r[4]() end if r[2] == "Loot: height" then out[3] = r[4]() r[5](200) out[4] = r[4]() end end
    out[5] = ChatFrame2:GetWidth() out[6] = ChatFrame2:GetHeight() out[7] = __saved return out`);
  expect(out, "read, set; the other side kept; each set saved").toEqual([300, 500, 120, 200, 500, 200, 2]);
  expect(addon.eval("return #ns.errors"), "no errors").toBe(0);
});

it("chat windows: Lock chat windows reads the game's lock and sets it on every window showing", () => {
  const addon = loggedIn(ENV + `GetChatWindowInfo = function(i) return ({ "General", "Loot" })[i], 12, 1, 1, 1, 1, 1, __lock end`);
  // The Lock row's current value.
  const read = () => addon.eval(`${PAGE} for _, r in ipairs(page.rows()) do if r[2] == "Lock chat windows" then return r[3]() end end`);
  addon.eval("__lock = 1");
  expect([read(), addon.eval("__lock = nil return ({ ns.GetModule('ChatWindows').LockSetting() })[1]()")], "1 or true is locked, nil is not").toEqual([true, false]);
  addon.eval(`${PAGE} for _, r in ipairs(page.rows()) do if r[2] == "Lock chat windows" then r[4](true) end end`);
  expect(addon.eval("return { __locks.ChatFrame1, __locks.ChatFrame2 }"), "both windows locked").toEqual([true, true]);
  addon.eval("__lock = true");
  expect(read(), "true is locked").toBe(true);
});

it("chat windows: the floating window becomes a mover and stays where it was put; the main window and docked ones do not", () => {
  const addon = loggedIn(ENV, { savedVariables: 'VanguardDB.profiles = { Default = { ChatWindows = { movers = true } } }' });
  expect(addon.eval("return ns.MoverPoint('chat2')"), "floating window 2 is a mover at its spot").toBe("TOPLEFT");
  addon.eval("ns.SetMoverPoint('chat2', 'TOPLEFT', 'TOPLEFT', 90, -70) local p, _, r, x, y = ChatFrame2:GetPoint(1) __p = { p, r, x, y }");
  expect(addon.eval("return __p"), "dragged there").toEqual(["TOPLEFT", "TOPLEFT", 90, -70]);
  expect(addon.eval("return ns.MoverPoint('chat1')"), "the main window is Chat's own mover, not this one's").toBeFalsy();
  const docked = loggedIn(ENV.replace('"General", "Loot"\n', '"General", "Loot"\n  GetChatWindowInfo = function(i) return ({ "General", "Loot" })[i], 12, 1, 1, 1, 1, 1, 0, 1 end\n'), { savedVariables: 'VanguardDB.profiles = { Default = { ChatWindows = { movers = true } } }' });
  expect(docked.eval("return ns.MoverPoint('chat2')"), "a docked window is not").toBeFalsy();
  expect(addon.eval("return #ns.errors") + docked.eval("return #ns.errors"), "no errors").toBe(0);
});

// A floating window whose anchoring the client holds secret answers every GetPoint value as a secret (live
// Interface/AddOns/Blizzard_APIDocumentationGenerated/SimpleScriptRegionResizingAPIDocumentation.lua GetPoint,
// SecretWhenAnchoringSecret): floatingMover reads it through ns.PlainPoint and makes no handle from hidden numbers.
it("H44-30-50 chat windows: a floating window whose anchoring the client hides gets no handle, with no error", () => {
  const addon = loggedIn(ENV + `__wfgWorld.holdSecret(ChatFrame2, "Anchoring")`, { savedVariables: 'VanguardDB.profiles = { Default = { ChatWindows = { movers = true } } }' });
  expect(addon.eval("return { ns.MoverPoint('chat2') == nil, ChatFrame2.__points.TOPLEFT.x, #ns.errors }"), "no handle, the window where the game put it, nothing raised").toEqual([true, 50, 0]);
});

// TEST-ONLY model of the game's docking (forever Blizzard_ChatFrameBase/Mainline/FloatingChatFrame.lua: FCF_DockFrame returns
// when already docked, else FCFDock_AddChatFrame does chatFrame:ClearAllPoints() then SetAllPoints(dock.primary)).
const DOCKING = `
  FCF_DockFrame = function(frame)
    if frame.isDocked then return end
    frame.isDocked = 1
    frame:ClearAllPoints()
    frame:SetAllPoints(ChatFrame1)
  end
`;
it("chat windows: a floating window the player drags into the dock lets go of its handle and pin (H44-19-1)", () => {
  const addon = loggedIn(ENV + DOCKING, { savedVariables: 'VanguardDB.profiles = { Default = { ChatWindows = { movers = true } } }' });
  expect(addon.eval("return ns.MoverPoint('chat2')"), "floating at login: a handle").toBe("TOPLEFT");
  addon.eval("FCF_DockFrame(ChatFrame2) ns.PausePins(true) ns.PausePins(false) ChatFrame2:ClearAllPoints() ChatFrame2:SetAllPoints(ChatFrame1)");
  const points = addon.eval("local out = {} for k, p in pairs(ChatFrame2.__points) do out[#out + 1] = k .. '>' .. (p.rel == ChatFrame1 and 'ChatFrame1' or 'other') end table.sort(out) return out");
  expect(points, "after Edit Mode closes and a game SetPoint, the window is still on the dock").toEqual(["BOTTOMRIGHT>ChatFrame1", "TOPLEFT>ChatFrame1"]);
  expect(addon.eval("local out = {} for _, m in ipairs(ns.MoverList()) do out[#out + 1] = m.key end return out"), "its handle is gone from /vg unlock").not.toContain("chat2");
  addon.eval("ChatFrame1.isDocked = 1 FCF_DockFrame(ChatFrame1)");
  expect(addon.eval("return #ns.errors"), "docking the main window, or one with no handle, raises nothing").toBe(0);
});

const SAVED_POINT = "local p = VanguardDB.profiles.Default.positions.chat2 or {} return { tostring(p.point), tostring(p.relPoint), tostring(p.x), tostring(p.y), tostring(p.rel), tostring(p.scale), tostring(p.alpha) }";
const NONE = ["nil", "nil", "nil", "nil", "nil"];
it("H46-7-50 chat windows: docking a floating window forgets its saved spot, keeping its scale and opacity", () => {
  const addon = loggedIn(ENV + DOCKING, MOVERS_ON);
  addon.eval("ns.SetMoverPoint('chat2', 'TOPLEFT', 'TOPLEFT', 90, -70) ns.SetMoverScale('chat2', 1.5) ns.SetMoverAlpha('chat2', 0.5) VanguardDB.profiles.Default.positions.chat2.rel = 'LinkedKey'");
  addon.eval("FCF_DockFrame(ChatFrame2)");
  expect(addon.eval(SAVED_POINT), "point, offsets and link gone; scale and opacity stay").toEqual([...NONE, "1.5", "0.5"]);
  expect(addon.eval("return #ns.errors"), "no errors").toBe(0);
});

it("H46-7-50 chat windows: a window pulled out again after a dock stays where the game puts it at the next login", () => {
  const addon = loggedIn(ENV + DOCKING, MOVERS_ON);
  addon.eval("ns.SetMoverPoint('chat2', 'TOPLEFT', 'TOPLEFT', 90, -70) FCF_DockFrame(ChatFrame2)");
  const saved = addon.eval("return VanguardDB.profiles.Default.positions");
  expect((saved.chat2 || {}).point, "no spot to pin the window back to").toBeUndefined();
  const next = loggedIn(ENV, { savedVariables: "VanguardDB.profiles = { Default = { ChatWindows = { movers = true }, positions = { chat2 = { alpha = 0.5 } } } }" });
  expect(next.eval("local p, _, r, x, y = ChatFrame2:GetPoint(1) return { p, x, y }"), "where the game restored it").toEqual(["TOPLEFT", 50, -60]);
});

it("H46-7-50 chat windows: closing a floating window from its tab menu forgets its saved spot too", () => {
  const addon = loggedIn(ENV + "FCF_Close = function(frame) frame:Hide() end", MOVERS_ON);
  addon.eval("ns.SetMoverPoint('chat2', 'TOPLEFT', 'TOPLEFT', 90, -70) FCF_Close(ChatFrame1, ChatFrame2)");
  expect(addon.eval(SAVED_POINT).slice(0, 5), "the spot is gone with the handle").toEqual(NONE);
  expect(addon.eval("return VanguardDB.profiles.Default.positions.chat2 == nil"), "H46-A-C3 and the entry left empty goes, as under a layout's forgetting").toBe(true);
  addon.eval("ns.ForgetMoverPoint('nothing-saved')");
  expect(addon.eval("return #ns.errors"), "forgetting a key with no spot raises nothing").toBe(0);
});

// TEST-ONLY model of the tab drop and the resize grip's release: both end in FCF_SavePositionAndDimensions, and the engine
// (StartMoving / StartSizing) has re-anchored the window without a Lua SetPoint (forever Blizzard_ChatFrameBase/Mainline/
// FloatingChatFrame.lua FCF_StopDragging :1402-1420; FloatingChatFrame.xml resize grip OnMouseUp :478-497).
const DROP = (x, y) => `ChatFrame2.__points = { TOPLEFT = { point = 'TOPLEFT', rel = UIParent, relPoint = 'TOPLEFT', x = ${x}, y = ${y} } } FCF_SavePositionAndDimensions(ChatFrame2)`;
// The floating window's first anchor after Edit Mode closes (every pin runs again).
const AFTER_EDIT_MODE = "ns.PausePins(true) ns.PausePins(false) local p, _, r, x, y = ChatFrame2:GetPoint(1) return { p, x, y }";
const MOVERS_ON = { savedVariables: 'VanguardDB.profiles = { Default = { ChatWindows = { movers = true } } }' };
it("H45-29-1 chat windows: a floating window dragged by its tab or sized by its grip stays put when Edit Mode closes", () => {
  const addon = loggedIn(ENV, MOVERS_ON);
  addon.eval(DROP(400, -300));
  expect(addon.eval(AFTER_EDIT_MODE), "the dropped spot, not the handle's old one").toEqual(["TOPLEFT", 400, -300]);
  expect(addon.eval("return { ns.MoverPoint('chat2') }"), "the handle took the dropped spot").toEqual(["TOPLEFT", "TOPLEFT", 400, -300]);
  expect(addon.eval("return #ns.errors"), "no errors").toBe(0);
});

it("H45-29-1 chat windows: a scaled floating window's dropped spot is saved in the handle's units", () => {
  const addon = loggedIn(ENV, MOVERS_ON);
  addon.eval("ns.SetMoverScale('chat2', 2) " + DROP(200, -150));
  expect(addon.eval("return { ns.MoverPoint('chat2') }"), "offsets times the scale").toEqual(["TOPLEFT", "TOPLEFT", 400, -300]);
  expect(addon.eval(AFTER_EDIT_MODE), "and the pin puts the window back where it was dropped").toEqual(["TOPLEFT", 200, -150]);
});

it("H45-29-1 chat windows: a window dropped on the dock keeps nothing, and a window whose spot the client hides is left alone", () => {
  const addon = loggedIn(ENV + DOCKING, MOVERS_ON);
  addon.eval("FCF_DockFrame(ChatFrame2) ChatFrame1.__points = nil " + DROP(400, -300));
  expect(addon.eval("return { ns.MoverSaved('chat2'), ns.MoverPoint('chat2') }"), "docked: the handle is gone and nothing was saved").toEqual([false]);
  const hidden = loggedIn(ENV, MOVERS_ON);
  hidden.eval(`__wfgWorld.holdSecret(ChatFrame2, "Anchoring") FCF_SavePositionAndDimensions(ChatFrame2)`);
  expect(hidden.eval("return ns.MoverSaved('chat2')"), "secret anchoring: no save").toBe(false);
  expect(addon.eval("return #ns.errors") + hidden.eval("return #ns.errors"), "no errors").toBe(0);
});

// TEST-ONLY model of FCF_Close for a floating window: FCF_UnDockFrame returns at once (not docked), then HideUIPanel and the tab goes;
// FCF_DockFrame never runs (forever Blizzard_ChatFrameBase/Mainline/FloatingChatFrame.lua FCF_Close :1766 on).
it("H45-29-R1 chat windows: a floating window closed from its tab menu gives up its handle", () => {
  const addon = loggedIn(ENV + "FCF_Close = function(frame) frame:Hide() end", MOVERS_ON);
  const keys = "local out = {} for _, m in ipairs(ns.MoverList()) do out[#out + 1] = m.key end return out";
  expect(addon.eval(keys), "open: a handle").toContain("chat2");
  addon.eval("FCF_Close(ChatFrame1, ChatFrame2)");
  expect(addon.eval(keys), "closed: the handle is gone from /vg unlock").not.toContain("chat2");
  addon.eval("FCF_Close(ChatFrame1)");
  expect(addon.eval("return #ns.errors"), "a window with no handle, or the main one, raises nothing").toBe(0);
});

it("chat windows: a floating window's unlock handle has the main chat's clamp insets, with the Combat Log's filter strip above", () => {
  const strip = "ChatFrame2.CombatLogQuickButtonFrame = CreateFrame('Frame') ChatFrame2.CombatLogQuickButtonFrame:SetHeight(24)";
  const addon = loggedIn(ENV + strip, { savedVariables: 'VanguardDB.profiles = { Default = { ChatWindows = { movers = true } } }' });
  addon.slash("unlock");
  addon.eval(`for _, w in ipairs(__wfgStub.frames) do if w.mover and w.mover.key == "chat2" then __h = w end end
    function __h:SetClampRectInsets(...) self.__testInsets = { ... } end
    ns.PlaceMover("chat2")`);
  const main = addon.eval("return ns.GetModule('Chat').ClampInsets(ChatFrame1)");
  const log = addon.eval("return __h.__testInsets");
  expect(log, "the handle's insets are CH.ClampInsets(window)").toEqual(addon.eval("return ns.GetModule('Chat').ClampInsets(ChatFrame2)"));
  expect([log[0], log[1], log[3], log[2] - main[2]], "the same sides as the main window, and the strip's 24 on top of the bar's 24").toEqual([main[0], main[1], main[3], 24]);
  expect(log[2], "48 above the Combat Log").toBe(48);
});

it("chat windows: a floating window with a mover Scale keeps its spot (the pin divides the offsets by its scale)", () => {
  const addon = loggedIn(ENV, { savedVariables: 'VanguardDB.profiles = { Default = { ChatWindows = { movers = true } } }' });
  addon.eval("ns.SetMoverPoint('chat2', 'TOPLEFT', 'TOPLEFT', 90, -70) ns.SetMoverScale('chat2', 2) ChatFrame2:ClearAllPoints() ChatFrame2:SetPoint('CENTER') local p, _, r, x, y = ChatFrame2:GetPoint(1) __p = { x, y, ChatFrame2:GetScale() }");
  expect(addon.eval("return __p"), "at 200 % the offsets are half in frame units, so the window stays under its handle").toEqual([45, -35, 2]);
});

it("chat windows: nothing happens without the movers switch, and a client without the layout calls or windows is fine", () => {
  const off = loggedIn(ENV);
  expect(off.eval("return ns.MoverPoint('chat2')"), "off: no mover").toBeFalsy();
  const bare = loggedIn(`ChatFrame2 = nil FCF_SetLocked = nil FCF_SavePositionAndDimensions = nil GetChatWindowInfo = nil
    __wfgWorld.chatWindows[1] = "General" ChatFrame1:SetSize(400, 150)`, { savedVariables: 'VanguardDB.profiles = { Default = { ChatWindows = { movers = true } } }' });
  const out = bare.eval(`local CW = ns.GetModule("ChatWindows") local g, s = CW.LockSetting() s(true) local w, ws = CW.WidthSetting(ChatFrame1) ws(450)
    return { #CW.Windows(), g(), ChatFrame1:GetWidth() }`);
  expect(out, "no windows without the info call; unlocked; the size still sets").toEqual([0, false, 450]);
  expect(bare.eval("return #ns.errors"), "no errors").toBe(0);
});

// TEST-ONLY game tab calls: message groups per window, rename and close.
const TABS = `
  __groups = {}
  ChatFrame_ContainsMessageGroup = function(frame, g) return (__groups[frame:GetName()] or {})[g] == true end
  ChatFrame_AddMessageGroup = function(frame, g) __groups[frame:GetName()] = __groups[frame:GetName()] or {} __groups[frame:GetName()][g] = true end
  ChatFrame_RemoveMessageGroup = function(frame, g) __groups[frame:GetName()][g] = nil end
  FCF_SetWindowName = function(frame, name) __wfgWorld.chatWindows[tonumber(frame:GetName():match("%d+"))] = name end
  FCF_Close = function(frame) __closed = frame:GetName() __wfgWorld.chatWindows[tonumber(frame:GetName():match("%d+"))] = nil frame:Hide() end
`;
// A row on the Chat page, by caption.
const chatRow = (cap) => `${PAGE} local r for _, row in ipairs(page.rows()) do if row[2] == "${cap}" then r = row end end`;

it("chat tabs: Officer and Emotes switches show and hide those message groups on the tab picked", () => {
  const addon = loggedIn(ENV + `ChatFrame_ContainsMessageGroup = function(f, g) return (__groups or {})[g] == true end
    ChatFrame_AddMessageGroup = function(f, g) __groups = __groups or {} __groups[g] = true end
    ChatFrame_RemoveMessageGroup = function(f, g) __groups[g] = nil end`);
  addon.eval(`${chatRow("Show Officer")} r[4](true) ${chatRow("Show Emotes")} r[4](true)`);
  expect(addon.eval("return { __groups.OFFICER, __groups.EMOTE }"), "both groups added").toEqual([true, true]);
  addon.eval(`${chatRow("Show Officer")} r[4](false)`);
  expect(addon.eval(`${chatRow("Show Officer")} return { r[3](), __groups.OFFICER == nil }`), "and taken off again").toEqual([false, true]);
});

it("H30-10-1 chat tabs: Party, Raid and Whispers switch their leader, warning and Battle.net groups too, and read on while any is there", () => {
  const addon = loggedIn(ENV + `__groups = {}
    ChatFrame_ContainsMessageGroup = function(f, g) return __groups[g] == true end
    ChatFrame_AddMessageGroup = function(f, g) __groups[g] = true end
    ChatFrame_RemoveMessageGroup = function(f, g) __groups[g] = nil end`);
  addon.eval(`${chatRow("Show Party")} r[4](true) ${chatRow("Show Raid")} r[4](true) ${chatRow("Show Whispers")} r[4](true)`);
  expect(addon.eval("return { __groups.PARTY_LEADER, __groups.RAID_LEADER, __groups.RAID_WARNING, __groups.BN_WHISPER }"), "all added").toEqual([true, true, true, true]);
  addon.eval("__groups.PARTY_LEADER = nil");
  expect(addon.eval(`${chatRow("Show Party")} return r[3]()`), "a tab still showing party lines reads on").toBe(true);
  addon.eval(`${chatRow("Show Party")} r[4](false) ${chatRow("Show Raid")} r[4](false) ${chatRow("Show Whispers")} r[4](false)`);
  expect(addon.eval("return next(__groups) == nil"), "all removed").toBe(true);
  expect(addon.eval(`${chatRow("Show Party")} return r[3]()`), "and then it reads off").toBe(false);
});

it("G3-1 chat tabs: the group switches use the window's own message-group calls when the old global ones aren't loaded", () => {
  const addon = loggedIn(ENV + `ChatFrame_ContainsMessageGroup, ChatFrame_AddMessageGroup, ChatFrame_RemoveMessageGroup = nil, nil, nil __groups = {}
    ChatFrame1.ContainsMessageGroup = function(f, g) return __groups[g] == true end
    ChatFrame1.AddMessageGroup = function(f, g) __groups[g] = true end
    ChatFrame1.RemoveMessageGroup = function(f, g) __groups[g] = nil end`);
  addon.eval(`${chatRow("Show Officer")} r[4](true)`);
  expect(addon.eval(`${chatRow("Show Officer")} return { r[3](), __groups.OFFICER }`), "added, and the switch reads it").toEqual([true, true]);
  addon.eval(`${chatRow("Show Officer")} r[4](false)`);
  expect(addon.eval(`${chatRow("Show Officer")} return { r[3](), __groups.OFFICER == nil }`), "and taken off again").toEqual([false, true]);
});

it("chat page: empty phrase and word lists say so, and the hints go once there is one", () => {
  const addon = loggedIn(ENV);
  // The Chat page's text rows.
  const texts = () => addon.eval(`${PAGE} local out = {} for _, r in ipairs(page.rows()) do if r[1] == "text" then out[#out + 1] = r[2] end end return out`);
  const hints = ["No phrases yet. Add one, such as LFM or a dungeon's name.", "No words of your own yet."];
  expect(hints.every((h) => texts().includes(h)), "both hints while the lists are empty").toBe(true);
  addon.slash("watch add lfm");
  addon.slash("filter add spamword");
  expect(hints.some((h) => texts().includes(h)), "gone once each list has one").toBe(false);
});

it("chat tabs: the tab picker lists the windows showing; a pick edits that one", () => {
  const addon = loggedIn(ENV + TABS);
  expect(addon.eval(`${chatRow("Tab")} return { r[3][1][2], r[3][2][2], r[4]() }`), "both windows listed, the main one picked").toEqual(["General", "Loot", 1]);
  addon.eval(`${chatRow("Tab")} r[5](2)`);
  expect(addon.eval(`${chatRow("Tab")} return r[4]()`), "now Loot").toBe(2);
  addon.eval("ns.GetModule('ChatWindows').editing = 9");
  expect(addon.eval(`${chatRow("Tab")} return r[4]()`), "a gone window falls back to the main one").toBe(1);
  expect(addon.eval("return #ns.errors"), "no errors").toBe(0);
});

it("chat tabs: Show switches add and remove a message group on the picked tab", () => {
  const addon = loggedIn(ENV + TABS);
  addon.eval(`${chatRow("Tab")} r[5](2) ${chatRow("Show Loot")} r[4](true)`);
  expect(addon.eval(`${chatRow("Show Loot")} return { r[3](), __groups.ChatFrame2.LOOT, __groups.ChatFrame1 == nil }`), "set on Loot's window only").toEqual([true, true, true]);
  addon.eval(`${chatRow("Show Loot")} r[4](false)`);
  expect(addon.eval(`${chatRow("Show Loot")} return r[3]()`), "and off again").toBe(false);
  const bare = loggedIn(ENV);
  expect(bare.eval(`${chatRow("Show Say")} r[4](true) return r[3]()`), "a client without the group calls shows nothing and breaks nothing").toBe(false);
  expect(addon.eval("return #ns.errors") + bare.eval("return #ns.errors"), "no errors").toBe(0);
});

// forever Blizzard_ChatFrameBase/Mainline/FloatingChatFrame.lua: FCF_OpenNewWindow runs chatFrame:RemoveAllChannels() and FCF_Close
// ends in RemoveAllMessageGroups/RemoveAllChannels, each writing the window's channel lists from whoever calls it (taint), so
// Vanguard calls neither and sends the player to the game's own tab menu.
it("chat tabs: New chat tab makes nothing and points to the game's tab menu; the picker lists a tab once the game makes it (H44-19-2)", () => {
  const addon = loggedIn(ENV + TABS + "__opened = 0 local open = FCF_OpenNewWindow FCF_OpenNewWindow = function(...) __opened = __opened + 1 return open(...) end");
  addon.eval(`${chatRow("New chat tab")} r[3]()`);
  expect(addon.eval("return { __opened, __wfgWorld.chatWindows[3] == nil }"), "Vanguard opened no window").toEqual([0, true]);
  expect(chatHas(addon, /right-click the main chat tab and choose Create New Window/), "chat says how").toBe(true);
  addon.eval(`ns.Options.Show("chat")`);
  addon.eval(`FCF_OpenNewWindow("Trade")`);
  addon.advance(0.1);
  expect(addon.eval(`local out = {} for _, c in ipairs(ns.GetModule("ChatWindows").TabChoices()) do out[#out + 1] = c[2] end return out`), "the game's new tab is a choice").toEqual(["General", "Loot", "Trade"]);
  expect(addon.eval(`local out for _, w in ipairs(__wfgStub.frames) do if w.label and w.label.__text == "Tab" and w.choices then
    out = {} for _, c in ipairs(w.choices) do out[#out + 1] = c[2] end end end return out`), "and the Chat page's own Tab choice lists it with the window still open (H45-23-51)").toEqual(["General", "Loot", "Trade"]);
  expect(addon.eval("return #ns.errors"), "no errors").toBe(0);
});

it("chat tabs: Rename renames the picked tab with a cleaned name; the main tab and the game's own tabs are not closed (H44-19-R1)", () => {
  const addon = loggedIn(ENV + TABS + "IsBuiltinChatWindow = function(frame) return frame == ChatFrame2 end");
  addon.eval(`FCF_OpenNewWindow("Trade") ns.GetModule("ChatWindows").editing = 3`);
  addon.eval(`${chatRow("Rename this tab")} r[3]() ns.GetModule("ChatWindows").Rename("  Bar|cffff0000 and more words than fit  ", 3)`);
  expect(addon.eval("return __wfgWorld.chatWindows[3]"), "a cleaned, clipped name").toBe("Barcffff0000 and");
  addon.eval(`local CW = ns.GetModule("ChatWindows") CW.editing = 1 CW.Close()`);
  expect(chatHas(addon, /The main chat tab can't be closed\./), "the main tab").toBe(true);
  addon.eval(`local CW = ns.GetModule("ChatWindows") CW.editing = 2 CW.Close()`);
  expect([addon.eval("return __closed"), chatHas(addon, /The game's own chat tabs can't be closed\./)], "the Combat Log: not closed, says why").toEqual([null, true]);
  addon.eval(`local CW = ns.GetModule("ChatWindows") CW.Rename("   ", 3)`);
  expect(addon.eval("return #ns.errors"), "no errors").toBe(0);
});

// FCF_Close hides the window and keeps its name (forever Interface/AddOns/Blizzard_ChatFrameBase/Mainline/FloatingChatFrame.lua
// FCF_Close: FCF_UnDockFrame, HideUIPanel, the tab hidden; no SetChatWindowName), so the closed tab drops out of the
// windows in use; FCF_SetWindowName saves a name for frame:GetID() (the same file). It is there before any addon
// loads (a base addon of the UI), so the watches installed as Vanguard's files load find it.
const CLOSE_KEEPS_NAME = { client: "FCF_Close = function(frame) frame:Hide() end" };
// The tab calls above without their FCF_Close, which would replace the client's watched one after load.
const TAB_CALLS = TABS.replace(/^\s*FCF_Close = .*$/m, "");
it("H64-c-1 chat tabs: Rename typed after the picked tab was closed renames no other tab, says so and closes the box", () => {
  const addon = loggedIn(ENV + TAB_CALLS, CLOSE_KEEPS_NAME);
  addon.eval(`FCF_OpenNewWindow("Trade") ${chatRow("Tab")} r[5](3) ${chatRow("Rename this tab")} r[3]()`);
  addon.eval("FCF_Close(ChatFrame3) Vanguard_TextDialog.edit:SetText('Spam')");
  addon.click("Vanguard_TextDialog.primary");
  expect(addon.eval("return { __wfgWorld.chatWindows[1], __wfgWorld.chatWindows[3], Vanguard_TextDialog:IsShown() }"), "General and Trade keep their names; the box closes").toEqual(["General", "Trade", false]);
  expect(chatHas(addon, /That tab was closed, so nothing was renamed\./), "chat says why").toBe(true);
});
// The game gives a closed window's number to the next tab made (forever Interface/AddOns/Blizzard_ChatFrameBase/
// Shared/FloatingChatFrame.lua FCF_GetNextOpenChatWindowIndex), as the harness's FCF_OpenNewWindow does.
it("H64-CR-5 chat tabs: Rename typed after the picked tab was closed and its number given to a new tab renames neither", () => {
  const addon = loggedIn(ENV + TAB_CALLS, CLOSE_KEEPS_NAME);
  addon.eval(`FCF_OpenNewWindow("Trade") ${chatRow("Tab")} r[5](3) ${chatRow("Rename this tab")} r[3]()`);
  addon.eval(`FCF_Close(ChatFrame3) FCF_OpenNewWindow("Spam") Vanguard_TextDialog.edit:SetText('Barter')`);
  addon.click("Vanguard_TextDialog.primary");
  expect(addon.eval("return { __wfgWorld.chatWindows[3], Vanguard_TextDialog:IsShown() }"), "the new tab on that number keeps its name; the box closes").toEqual(["Spam", false]);
  expect(chatHas(addon, /That tab was closed, so nothing was renamed\./), "chat says why").toBe(true);
});
it("H64-c-1 chat tabs: closing the picked tab sets the Chat page back on the main tab, so its switches act on the tab they name", () => {
  const addon = loggedIn(ENV + TAB_CALLS + " __rebuilt = 0", CLOSE_KEEPS_NAME);
  addon.eval(`FCF_OpenNewWindow("Trade") FCF_OpenNewWindow("Spam") ${chatRow("Tab")} r[5](3)`);
  addon.advance(0.1);
  addon.eval("local rebuild = ns.Options.RebuildPage ns.Options.RebuildPage = function(...) __rebuilt = __rebuilt + 1 return rebuild(...) end");
  addon.eval("FCF_Close(ChatFrame4)");
  addon.advance(0.1);
  expect(addon.eval("return { ns.GetModule('ChatWindows').editing, __rebuilt }"), "another tab closed: the pick stays").toEqual([3, 0]);
  addon.eval("FCF_Close(ChatFrame3)");
  addon.advance(0.1);
  expect(addon.eval(`${chatRow("Tab")} return { tostring(ns.GetModule('ChatWindows').editing), r[4](), __rebuilt }`), "the picked tab closed: the pick goes, the page is built again on the main tab").toEqual(["nil", 1, 1]);
});

it("chat tabs: Close this tab closes nothing itself, with or without channels, in or out of a fight; chat points to its tab menu (H44-19-R1)", () => {
  const stubs = "__popped = nil FCF_PopInWindow = function(frame) __popped = frame:GetName() FCF_Close(frame) end";
  const addon = loggedIn(ENV + TABS + stubs);
  addon.eval(`FCF_OpenNewWindow("Trade")`);
  // Runs Close on tab 3 with a channel list, and reports whether it popped in or closed anything.
  const close = (channels) => addon.eval(`ChatFrame3.channelList = ${channels} local CW = ns.GetModule("ChatWindows") CW.editing = 3 CW.Close() return { __popped == nil, __closed == nil }`);
  expect(close("{}"), "a tab with no channel: not popped in, not closed").toEqual([true, true]);
  expect(close('{ "Trade" }'), "a tab with a channel: the same").toEqual([true, true]);
  addon.world.combat(true);
  expect(close("{}"), "in a fight: nothing, and nothing waits for its end").toEqual([true, true]);
  addon.world.combat(false);
  expect(addon.eval("return { __popped == nil, __closed == nil }"), "after the fight: still nothing").toEqual([true, true]);
  expect(chatHas(addon, /right-click its tab and choose Close Chat Window/), "chat points to the tab menu").toBe(true);
  expect(addon.eval("return #ns.errors"), "no errors").toBe(0);
});

// Both clients build the tab menu's entries from global strings (forever Blizzard_ChatFrameBase/Mainline/FloatingChatFrame.lua
// :601-632, live :433-452: rootDescription:CreateButton(NEW_CHAT_WINDOW ...), CreateButton(CLOSE_CHAT_WINDOW ...)), so the
// chat lines name the entries by the client's own words; the tests above run without them and get Vanguard's English.
it("chat tabs: New chat tab and Close this tab name the game's menu entries by the client's own strings (H44-30-51)", () => {
  const addon = loggedIn(ENV + TABS + `NEW_CHAT_WINDOW, CLOSE_CHAT_WINDOW = "TEST-ONLY Neues Fenster", "TEST-ONLY Fenster zu"`);
  addon.eval(`FCF_OpenNewWindow("Trade") local CW = ns.GetModule("ChatWindows") CW.New() CW.editing = 3 CW.Close()`);
  expect([chatHas(addon, /choose TEST-ONLY Neues Fenster\. It then shows/), chatHas(addon, /choose TEST-ONLY Fenster zu\. The game gives/), chatHas(addon, /Create New Window|Close Chat Window/)],
    "the client's entry names, not Vanguard's English").toEqual([true, true, false]);
  expect(addon.eval("return #ns.errors"), "no errors").toBe(0);
});

it("chat tabs: a client without the tab calls says what it can and changes nothing", () => {
  const addon = loggedIn(ENV + "FCF_OpenNewWindow = nil FCF_Close = nil FCF_PopInWindow = nil");
  addon.eval(`local CW = ns.GetModule("ChatWindows") CW.New() CW.Rename("Barter", 1) CW.editing = 2 CW.Close()`);
  expect(addon.eval("return __wfgWorld.chatWindows[1]"), "nothing renamed").toBe("General");
  expect(addon.eval("return #ns.errors"), "no errors").toBe(0);
});

// TEST-ONLY lines in the windows: a coloured one, a hidden one, and a line holding a link.
const LINES = `
  __lines1 = { "|cffff8000[General]|r Hello Sword world", { __secret = true }, "nothing here", "two Sword lines |Hitem:1|h[Big Sword]|h" }
  ChatFrame1.GetNumMessages = function() return #__lines1 end
  ChatFrame1.GetMessageInfo = function(_, i) return __lines1[i] end
`;

// The find box as the player sees it: shown, its title, the query field's text and focus, the lines in its box.
const FIND = "local f = Vanguard_FindDialog return { f:IsShown(), f.title:GetText(), f.query:GetText() or '', f.query:GetParent() == f, Vanguard_FindEdit:GetText() or '' }";
// A word in the accent's text colour, as the find box marks a match.
const lit = (addon, word) => addon.eval(`return ns.Theme.Paint("${word}", "accentText")`);

it("chat find: the Find button opens the find box with the word field at the top; Enter or Find lists the matching lines with each match in the accent colour, hidden lines left out", () => {
  const addon = loggedIn(ENV + LINES);
  addon.eval("local b = ns.GetModule('ChatWindows').findButton b.__scripts.OnClick(b)");
  expect(addon.eval(FIND), "the box opens titled Find in chat, its own empty field at the top, nothing listed yet").toEqual([true, "Find in chat", "", true, ""]);
  expect(addon.eval("local f = Vanguard_FindDialog local p = f.query.__points.RIGHT local g = f.go.__points.TOPRIGHT return { p.rel == f.go, p.relPoint, p.x, g.x, g.y, f.view.__points.TOPLEFT.y < g.y - f.go:GetHeight() }"), "the field ends a gap left of the Find button at the top right, and the lines start under them").toEqual([true, "LEFT", -8, -16, -40, true]);
  addon.type("Vanguard_FindDialog.query", "  SWORD ");
  addon.enter("Vanguard_FindDialog.query");
  const sword = lit(addon, "Sword");
  expect(addon.eval(FIND).slice(1), "Enter finds: the title says how many, the field keeps the word, and the lines show as words with each match lit (case does not matter)")
    .toEqual(['Chat: 2 lines with "sword"', "  SWORD ", true, `[General] Hello ${sword} world\ntwo ${sword} lines [Big ${sword}]`]);
  addon.eval("Vanguard_FindDialog.query:SetText('WORLD') local b = Vanguard_FindDialog.go b.__scripts.OnClick(b)");
  expect(addon.eval(FIND).slice(1, 2).concat(addon.eval(FIND).slice(4)), "a second search from the same box, by the Find button").toEqual(['Chat: 1 line with "world"', `[General] Hello Sword ${lit(addon, "world")}`]);
  addon.eval("Vanguard_FindDialog.query:SetText('  ') local b = Vanguard_FindDialog.go b.__scripts.OnClick(b)");
  expect([addon.eval(FIND)[1], chatHas(addon, /Type something to find\./)], "an empty word says so in chat and leaves the last lines").toEqual(['Chat: 1 line with "world"', true]);
  addon.eval("local b = Vanguard_FindDialog.close b.__scripts.OnClick(b)");
  expect(addon.eval(FIND)[0], "Close shuts it").toBe(false);
  addon.eval("ns.GetModule('ChatWindows').AskFind()");
  expect(addon.eval(FIND).slice(0, 3), "opened again it keeps the last word, selected to type over").toEqual([true, "Find in chat", "  "]);
  addon.eval("Vanguard_FindDialog.query:GetScript('OnEscapePressed')(Vanguard_FindDialog.query)");
  expect(addon.eval(FIND)[0], "Escape in the field shuts it").toBe(false);
  expect(addon.eval("return #ns.errors"), "no errors").toBe(0);
});

it("chat find: the find box and the copy box never stack; the one opening takes the other's spot and the other closes", () => {
  const addon = loggedIn(ENV + LINES);
  addon.eval("ns.GetModule('ChatWindows').AskFind() Vanguard_FindDialog:ClearAllPoints() Vanguard_FindDialog:SetPoint('TOPLEFT', UIParent, 'TOPLEFT', 30, -40)");
  addon.eval("ns.GetModule('ChatExtras').ShowCopy()");
  // A dialog's first anchor, with whether it is on UIParent.
  const spot = (name) => addon.eval(`local p, rel, rp, x, y = ${name}:GetPoint() return { p, rel == UIParent, rp, x, y }`);
  expect(addon.eval("return { Vanguard_FindDialog:IsShown(), Vanguard_TextDialog:IsShown() }"), "Copy closes the find box").toEqual([false, true]);
  expect(spot("Vanguard_TextDialog"), "and opens where it was").toEqual(["TOPLEFT", true, "TOPLEFT", 30, -40]);
  addon.eval("Vanguard_TextDialog:ClearAllPoints() Vanguard_TextDialog:SetPoint('CENTER', UIParent, 'CENTER', 5, 6) ns.GetModule('ChatWindows').AskFind()");
  expect(addon.eval("return { Vanguard_FindDialog:IsShown(), Vanguard_TextDialog:IsShown() }"), "Find closes the copy box").toEqual([true, false]);
  expect(spot("Vanguard_FindDialog"), "and opens where it was").toEqual(["CENTER", true, "CENTER", 5, 6]);
  addon.eval("ns.AskText('TEST-ONLY ask', function() end)");
  expect(addon.eval("return { Vanguard_FindDialog:IsShown(), Vanguard_TextDialog:IsShown() }"), "a typing box closes it too").toEqual([false, true]);
});

it("chat find: saved history that no window shows is searched too, and only the newest lines are listed", () => {
  const addon = loggedIn(ENV + LINES, { savedVariables: 'VanguardDB.profiles = { Default = { ChatHistory = { on = true } } } VanguardCharDB = { chatHistory = { [1] = { "5|ffffff|old Sword talk", "6|ffffff|two Sword lines |Hitem:1|h[Big Sword]|h", "bad" }, [7] = "nope" } }' });
  const sword = lit(addon, "Sword");
  expect(addon.eval("return select(2, ns.GetModule('ChatWindows').Find('sword'))"), "the old saved line first, the duplicate of a showing line once").toBe(`old ${sword} talk\n[General] Hello ${sword} world\ntwo ${sword} lines [Big ${sword}]`);
  addon.eval("ns.GetModule('ChatWindows').MAX_FOUND = 1");
  expect(addon.eval("return (ns.GetModule('ChatWindows').Find('sword'))"), "capped to the newest").toBe('Chat: 1 line with "sword"');
});

it("H45-29-2 chat find: saved lines are listed only while Chat history is on and its module runs", () => {
  const saved = 'VanguardCharDB = { chatHistory = { [1] = { "5|ffffff|old Sword talk" } } }';
  // The lines Find lists for "sword".
  const lines = (addon) => addon.eval("return select(2, ns.GetModule('ChatWindows').Find('sword'))");
  const off = loggedIn(ENV + LINES, { savedVariables: saved });
  expect(lines(off), "history off (the default): only the window's own lines").not.toContain("old");
  const on = loggedIn(ENV + LINES, { savedVariables: 'VanguardDB.profiles = { Default = { ChatHistory = { on = true } } } ' + saved });
  expect(lines(on), "history on: the saved line too").toContain("old");
  on.eval("ns.SetModuleEnabled('ChatHistory', false)");
  expect(lines(on), "the module off: the saved line is not listed").not.toContain("old");
  const never = loggedIn(ENV + LINES, { savedVariables: 'VanguardDB.profiles = { Default = { ChatHistory = { on = true }, modules = { ChatHistory = false } } } ' + saved });
  expect(lines(never), "the module off at login: nothing raised").not.toContain("old");
  expect(off.eval("return #ns.errors") + never.eval("return #ns.errors"), "no errors").toBe(0);
});

it("chat find: a saved channel line that a window shows shortened is listed once, with Chat extras on or off", () => {
  const saved = 'VanguardDB.profiles = { Default = { ChatHistory = { on = true } } } VanguardCharDB = { chatHistory = { [1] = { "5|ffffff||Hchannel:CHANNEL:2|h[2. Trade - City]|h Bob: wts sword" } } }';
  // The Find result of "wts" in a loaded client.
  const find = (addon) => addon.eval("return { ns.GetModule('ChatWindows').Find('wts') }");
  const lines = '__lines1 = { "|Hchannel:CHANNEL:2|h[2]|h Bob: wts sword" } ChatFrame1.GetNumMessages = function() return 1 end ChatFrame1.GetMessageInfo = function(_, i) return __lines1[i] end';
  const on = loggedIn(ENV + lines, { savedVariables: saved });
  expect(find(on), "the shown short line stands for its long saved form").toEqual(['Chat: 1 line with "wts"', `[2] Bob: ${lit(on, "wts")} sword`]);
  const off = loggedIn(ENV + lines, { savedVariables: saved });
  off.eval("ns.SetModuleEnabled('ChatExtras', false)");
  expect(find(off)[0], "with the module off nothing is rewritten, so both lines are listed").toBe('Chat: 2 lines with "wts"');
});

it("chat find: the Chat page has the button and the switch; off, no button, and the switch shows and hides it at once; a window without line reads is fine", () => {
  const off = loggedIn(ENV, { savedVariables: 'VanguardDB.profiles = { Default = { ChatWindows = { find = false } } }' });
  expect(off.eval("return ns.GetModule('ChatWindows').findButton == nil"), "switched off: no button").toBe(true);
  off.eval(`${chatRow("Find button in the chat's tab bar")} r[4](true)`);
  expect(off.eval("return ns.GetModule('ChatWindows').findButton:IsShown()"), "the switch makes and shows the button at once").toBe(true);
  off.eval(`${chatRow("Find button in the chat's tab bar")} r[4](false)`);
  expect(off.eval("return { ns.GetModule('ChatWindows').findButton:IsShown(), ns.GetModule('ChatWindows').settings.find }"), "and hides it again, no reload").toEqual([false, false]);
  expect(off.eval(`${PAGE} local out = {} for _, r in ipairs(page.rows()) do if r[1] == "header" then out[#out + 1] = r[2] end end return out`), "the page's groups in the order players look for things, the extras under a header of their own").toEqual(["Chat", "Chat tabs", "Chat extras", "Chat watch", "Chat filter", "Chat history", "Chat windows", "Group board"]);
  const addon = loggedIn(ENV);
  addon.eval(`${PAGE} for _, r in ipairs(page.rows()) do if r[2] == "Find in chat" then r[3]() end end`);
  expect(addon.eval("return Vanguard_FindDialog:IsShown()"), "the Chat page's Find in chat opens the same find box").toBe(true);
  addon.eval("ChatFrame1.GetNumMessages = nil");
  expect(addon.eval("return { ns.GetModule('ChatWindows').Find('x') }"), "a window that can't be read has no lines").toEqual(['Chat: 0 lines with "x"', ""]);
  const bare = loggedIn("ChatFrame1 = nil");
  expect(bare.eval("return ns.GetModule('ChatWindows').findButton == nil"), "no main window, no button").toBe(true);
});

// TEST-ONLY: General and Loot both docked (GetChatWindowInfo's ninth value), a Loot line the
// window holds, and the game's lock recorded; the dock hides every docked window but the selected one.
const DOCKED_ENV = `
  __wfgWorld.chatWindows[1], __wfgWorld.chatWindows[2] = "General", "Loot"
  GetChatWindowInfo = function(i) local name = __wfgWorld.chatWindows[i] if name then return name, 12, 1, 1, 1, 1, 1, 0, 1 end end
  __loot = { "You receive loot: TEST-ONLY Sword of the Magistrate" }
  ChatFrame2.GetNumMessages = function() return #__loot end
  ChatFrame2.GetMessageInfo = function(_, i) return __loot[i] end
  __locks = {}
  FCF_SetLocked = function(frame, v) __locks[frame:GetName()] = v end
  ChatFrame2:Hide()
`;
it("chat windows: a docked tab behind the selected one is still a window: Find reads the hidden docked tab's lines", () => {
  const addon = loggedIn(DOCKED_ENV);
  expect(addon.eval("return (ns.GetModule('ChatWindows').Find('sword'))")).toBe('Chat: 1 line with "sword"');
});

it("chat windows: a docked tab behind the selected one is still a window: the Tab choice offers every docked tab, and Lock locks them all", () => {
  const addon = loggedIn(DOCKED_ENV);
  const CW = "ns.GetModule('ChatWindows')";
  expect(addon.eval(`local out = {} for _, c in ipairs(${CW}.TabChoices()) do out[#out + 1] = c[2] end return out`), "General and the hidden Loot").toEqual(["General", "Loot"]);
  addon.eval(`local _, set = ${CW}.LockSetting() set(true)`);
  expect(addon.eval("return { __locks.ChatFrame1, __locks.ChatFrame2 }"), "both locked").toEqual([true, true]);
});

it("chat windows: a docked tab behind the selected one is still a window: the size sliders stay for the windows showing, and a closed window is left out", () => {
  const addon = loggedIn(DOCKED_ENV + "GetChatWindowInfo = function(i) local name = __wfgWorld.chatWindows[i] if name then return name, 12, 1, 1, 1, 1, 1, 0, i == 1 and 1 or 0 end end");
  const CW = "ns.GetModule('ChatWindows')";
  expect(addon.eval(`return { #${CW}.Shown(), #${CW}.Windows() }`), "Loot neither shown nor docked (closed): only General").toEqual([1, 1]);
});

it("chat windows: a docked tab shown instead of General gets General's sliders, and none of its own", () => {
  const addon = loggedIn(DOCKED_ENV);
  const names = addon.eval(`${PAGE} local out = {} for _, r in ipairs(page.rows()) do if r[1] == "slider" and (r[2]:find("General") or r[2]:find("Loot")) then out[#out + 1] = r[2] end end return out`);
  expect(names, "the main window only").toEqual(["General: width", "General: height"]);
  const width = addon.eval(`${PAGE} for _, r in ipairs(page.rows()) do if r[2] == "General: width" then r[5](600) end end return ChatFrame1:GetWidth()`);
  expect(width, "General's width sizes ChatFrame1").toBe(600);
});

it("chat tabs: a tab name is cut at 16 characters, not 16 bytes: keeps 16 whole letters of an accented or Cyrillic name", () => {
  const addon = loggedIn("");
  // The cleaned name and its length in bytes.
  const clean = (text) => addon.eval(`local n = ns.GetModule('ChatWindows').CleanName("${text}") return { n, #n }`);
  expect(clean("Ventes à l’hôtel des ventes"), "16 letters, ending on a whole one").toEqual(["Ventes à l’hôtel", 20]);
  expect(clean("Торговля и обмен"), "a 16-letter Cyrillic name is kept whole").toEqual(["Торговля и обмен", 30]);
});

it("chat windows: Find lists a restored player line once, though the window shows it with its line number zeroed", () => {
  const history = `__now = 1790000000 time = function() return __now end
    __wfgWorld.chatWindows[1] = "General"
    ChatFrame1.GetNumMessages = function(self) return #(self.__messages or {}) end
    ChatFrame1.GetMessageInfo = function(self, i) return self.__messages[i] end`;
  const addon = loggedIn(history);
  addon.slash("history on");
  addon.eval(`ChatFrame1:AddMessage("|Hplayer:Bob:523:CHANNEL:2|h[Bob]|h: wts sword")`);
  addon.fire("PLAYER_LOGOUT");
  const sv = addon.savedVariables();
  const next = createAddon({ savedVariables: `VanguardDB = ${luaValue(sv.account)}\nVanguardCharDB = ${luaValue(sv.char)}\n` });
  next.eval(history);
  next.login();
  const found = next.eval("return { ns.GetModule('ChatWindows').Find('sword') }");
  expect(found[0], "one line, not the window's copy and the saved copy").toBe('Chat: 1 line with "sword"');
  expect(next.eval("return #ns.errors"), "no errors").toBe(0);
});

// TEST-ONLY: two whisper pop-outs (temporary windows ChatFrame11 and 12, listed in CHAT_FRAMES), each holding one
// line. The game marks a pop-out in use when it opens it and clears the mark when FCF_Close hides it, keeping the
// frame for reuse (forever Blizzard_ChatFrameBase/Mainline/FloatingChatFrame.lua FCF_OpenTemporaryWindow :886, :920;
// FCF_Close :1788-1791); whispers in popout mode go to that window only (FCFManager_ShouldSuppressMessage, :2798).
const POPOUT_ENV = `
  __wfgWorld.chatWindows[1] = "General"
  ChatFrame1.GetNumMessages = function() return 0 end ChatFrame1.GetMessageInfo = function() end
  for i, line in ipairs({ "TEST-ONLY Name whispers: sword for sale", "TEST-ONLY Other whispers: old sword" }) do
    local frame = FCF_OpenTemporaryWindow("WHISPER", "TEST-ONLY Name")
    frame.inUse = true
    frame.GetNumMessages = function() return 1 end frame.GetMessageInfo = function() return line end
  end
  ChatFrame12.inUse = false ChatFrame12:Hide()
`;
it("H46-29-2 chat find: a whisper pop-out window's lines are found; a closed pop-out's are not", () => {
  const addon = loggedIn(POPOUT_ENV);
  expect(addon.eval("return { ns.GetModule('ChatWindows').Find('sword') }")).toEqual(['Chat: 1 line with "sword"', "TEST-ONLY Name whispers: |cff" + addon.eval("local r, g, b = ns.Theme.RGB('accentText') return string.format('%02x%02x%02x', math.floor(r * 255 + 0.5), math.floor(g * 255 + 0.5), math.floor(b * 255 + 0.5))") + "sword|r for sale"]);
  expect(addon.eval("return #ns.errors"), "no errors").toBe(0);
});
