// quests: Vanguard's real Lua in the TEST-ONLY headless client (scripts/lib/lua-harness.mjs).

import { expect, it } from "vitest";
import { createAddon } from "../lib/lua-harness.mjs";
import { expectErrors } from "../lib/error-guard.mjs";
import { CLICK_LUA, DATA_ENV, strips, PANEL_OPENERS, PLATE_ENV, QUEST_ENV, RISE, SETUP_DONE, TIDY_ENV, UI_ENV, UNITS_ENV, borderOf, calls, chatHas, isTok, key, loggedIn, px, setCombat, WINDOWS_ENV } from "./helpers.mjs";

// The theme's layout numbers the quest windows are built on: { inset, pad, col, gap, tight, buttonH, rowH, watermark, wash }.
const layout = (addon) => addon.eval(`local T = ns.Theme
  return { T.CONTROL.inset, T.SPACE.pad, T.SPACE.col, T.SPACE.gap, T.SPACE.tight, T.BUTTON_H, T.ROW.height, T.CREST.watermark, T.CREST.wash }`);
// The quest dialog's state: shown, header, body, lines, cards, money and buttons.
const dialog = (addon) => addon.eval(`local f = Vanguard_QuestDialog
  local lines, cards = {}, {}
  for i = 1, f.lines.used do lines[i] = f.lines[i].text:GetText() end
  for i = 1, f.cards.used do cards[i] = f.cards[i].name:GetText() end
  return { shown = f:IsShown(), npc = f.npc:GetText(), title = f.title:GetText(), text = f.text:GetText(),
    objectives = f.objectives:IsShown() and f.objectives:GetText() or false, lines = lines, cards = cards, money = f.money:GetText(),
    primary = f.primary:IsShown() and f.primary.text:GetText() or false, enabled = f.primary:IsEnabled(),
    secondary = f.secondary:IsShown() and f.secondary.text:GetText() or false,
    escape = f.escape:IsShown() and f.escape.text:GetText() or false }`);
it("quest dialog: Enter presses the main button (or Goodbye alone) out of combat, and is not caught in combat", () => {
  const addon = loggedIn(QUEST_ENV);
  addon.fire("GOSSIP_SHOW");
  setCombat(addon, true);
  key(addon, "ENTER");
  expect([calls(addon), addon.eval("return Vanguard_QuestDialog:IsShown()")], "in combat Enter does nothing").toEqual([[], true]);
  setCombat(addon, false);
  key(addon, "NUMPADENTER");
  expect([calls(addon), addon.eval("return Vanguard_QuestDialog:IsShown()")], "out of combat, on a page with only Goodbye, Enter says goodbye").toEqual([["closeGossip nil", "closeQuest nil"], false]);
});
it("quest dialog: a gossip option the client sends with no gossipOptionID is still picked, by its orderIndex", () => {
  const addon = loggedIn(QUEST_ENV);
  addon.eval('__options = { { name = "TEST-ONLY Tell me more", orderIndex = 2 } }');
  addon.fire("GOSSIP_SHOW");
  addon.eval("local b = Vanguard_QuestDialog.lines[3] b.__scripts.OnClick(b)");
  expect([calls(addon), addon.eval("return #ns.errors")], "the click selects by index, with no error").toEqual([["option 2"], 0]);
});
it("quest dialog: gossip lines, quest details, rewards and keys", () => {
  const addon = loggedIn(QUEST_ENV);
  addon.fire("GOSSIP_SHOW");
  const g = dialog(addon);
  expect([g.shown, g.npc, g.text, g.primary, g.escape, addon.eval("return Vanguard_QuestDialog.portrait.__portrait")], "the NPC's portrait, name and greeting; Goodbye is the escape button, not a primary").toEqual([true, "TEST-ONLY Farmer", "TEST-ONLY Well met, <name>.", false, "Goodbye", "npc"]);
  expect(g.lines, "quests to take, to turn in, then the options, numbered").toEqual(["1.  [8] TEST-ONLY Wolves", "2.  [12] TEST-ONLY Letter", "3.  TEST-ONLY Tell me more"]);
  expect(isTok(addon, addon.eval("return Vanguard_QuestDialog.lines[2].text.__textColor"), "gold"), "a quest ready to turn in is gold").toBe(true);
  key(addon, "2"); key(addon, "7"); key(addon, "W");
  addon.eval("local b = Vanguard_QuestDialog.lines[3] b.__scripts.OnClick(b)");
  expect(calls(addon), "a number key picks its line (keys with no line, and other keys, are left to the game); so does a click").toEqual(["active 90032", "option 0"]);
  addon.fire("GOSSIP_CLOSED");
  expect([dialog(addon).shown, calls(addon)], "the game closing the talk hides it without closing again").toEqual([false, []]);
  addon.fire("QUEST_DETAIL");
  const d = dialog(addon);
  expect([d.title, d.text, d.objectives, d.money, d.primary, d.secondary], "a quest's details, with Accept and Decline").toEqual(["TEST-ONLY Wolves", "TEST-ONLY Wolves trouble the farm.", "Objectives:  Slay 8 TEST-ONLY Wolves.", "+12s 0c  ·  450 XP", "Accept", "Decline"]);
  expect([d.cards, borderOf(addon, "Vanguard_QuestDialog.cards[1]")], "reward cards, a rare one in its quality color").toEqual([["TEST-ONLY Boots", "TEST-ONLY Gloves", "TEST-ONLY Bread"], [0, 0.44, 0.87, 1]]);
  addon.eval("local c = Vanguard_QuestDialog.cards[3] c.__scripts.OnEnter(c) c.__scripts.OnLeave(c) Vanguard_QuestDialog.scroll.__scripts.OnMouseWheel(Vanguard_QuestDialog.scroll, -1)");
  expect(addon.eval("return GameTooltip.__questItem"), "hovering a card shows its item").toBe("reward 1");
  key(addon, "SPACE");
  addon.eval("Vanguard_QuestDialog.secondary.__scripts.OnClick(Vanguard_QuestDialog.secondary)");
  expect(calls(addon), "Space accepts; Decline declines").toEqual(["accept nil", "decline nil"]);
  addon.eval("__autoAccept = true");
  addon.fire("QUEST_DETAIL");
  key(addon, "SPACE");
  expect([dialog(addon).primary, dialog(addon).secondary, calls(addon)], "a quest the game already accepted: just OK").toEqual(["OK", false, ["ack nil"]]);
});
// Client rule: QuestFrame_OnEvent, QUEST_DETAIL branch (/home/user/blizz/forever/Interface/AddOns/Blizzard_UIPanels_Game/Mainline/QuestFrame.lua):
// an adventure map's offer returns with no window; QuestGetAutoAccept() and QuestIsFromAreaTrigger() show a tracker popup and CloseQuest().
it("H45-27-50: an auto-accepted area-trigger quest opens no dialog and the offer is closed, as the game does", () => {
  const addon = loggedIn(QUEST_ENV);
  addon.eval("__autoAccept = true QuestIsFromAreaTrigger = function() return true end");
  addon.fire("QUEST_DETAIL", 0);
  expect([addon.eval("return Vanguard_QuestDialog:IsShown()"), calls(addon)], "no dialog, closed once, nothing acknowledged").toEqual([false, ["closeQuest nil"]]);
  addon.eval("__autoAccept = true QuestIsFromAreaTrigger = function() return false end");
  addon.fire("QUEST_DETAIL", 0);
  expect([dialog(addon).primary, calls(addon)], "an NPC's auto-accepted quest still shows OK, closing nothing").toEqual(["OK", []]);
});
it("H45-27-50: an adventure map's offer opens no dialog and is not closed, as the game does", () => {
  const addon = loggedIn(QUEST_ENV);
  addon.eval("QuestIsFromAdventureMap = function() return true end");
  addon.fire("QUEST_DETAIL", 0);
  expect([addon.eval("return Vanguard_QuestDialog:IsShown()"), calls(addon)], "the map's own dialog has it").toEqual([false, []]);
  addon.fire("QUEST_PROGRESS");
  expect(addon.eval("return Vanguard_QuestDialog:IsShown()"), "only a QUEST_DETAIL is the map's").toBe(true);
  addon.eval("__calls = {}");
  addon.fire("QUEST_DETAIL", 0);
  expect([addon.eval("return Vanguard_QuestDialog:IsShown()"), calls(addon)], "a page still showing goes down for the map's offer, without ending the talk").toEqual([false, []]);
});
// Client rule: QuestFrame_OnEvent hides the window only on QUEST_FINISHED (/home/user/blizz/forever/Interface/AddOns/Blizzard_UIPanels_Game/Mainline/QuestFrame.lua).
const GAME_TALK_WINDOW = `__gameSaw = {}
  QuestFrame:SetScript("OnEvent", function(self, event) __gameSaw[#__gameSaw + 1] = event if event == "QUEST_FINISHED" then self:Hide() else self:Show() end end)
  QuestFrame:RegisterEvent("QUEST_FINISHED")`;
it("H45-27-51: a module switched off during a talk the game has does not make the next talk the game's", () => {
  const addon = loggedIn(QUEST_ENV + GAME_TALK_WINDOW, { savedVariables: "VanguardDB.profiles = { Default = { QuestDialog = { bypass = 'shift' } } }" });
  addon.eval("__shift = true");
  addon.fire("QUEST_DETAIL");
  addon.eval("__shift = false ns.SetModuleEnabled('QuestDialog', false)");
  addon.fire("QUEST_FINISHED");
  addon.update(0.5);
  addon.eval("ns.SetModuleEnabled('QuestDialog', true)");
  addon.update(0.5);
  addon.fire("QUEST_DETAIL");
  expect(addon.eval("return { Vanguard_QuestDialog:IsShown(), QuestFrame:IsShown() }"), "the dialog shows the next talk").toEqual([true, false]);
});
it("H45-27-R1: the dialog taking a talk back while the game's window shows it leaves the talk to the game", () => {
  const addon = loggedIn(QUEST_ENV + GAME_TALK_WINDOW);
  addon.fire("QUEST_DETAIL");
  addon.eval("ns.SetModuleEnabled('QuestDialog', false)");
  addon.update(0.5);
  expect(addon.eval("return { Vanguard_QuestDialog:IsShown(), QuestFrame:IsShown() }"), "off: the game's window has the page").toEqual([false, true]);
  addon.eval("ns.SetModuleEnabled('QuestDialog', true)");
  addon.update(0.5);
  addon.fire("QUEST_FINISHED");
  addon.update(0.5);
  expect(addon.eval("return QuestFrame:IsShown()"), "the talk's end closes the game's window").toBe(false);
  addon.fire("QUEST_DETAIL");
  expect(addon.eval("return Vanguard_QuestDialog:IsShown()"), "the next talk is the dialog's").toBe(true);
});
it("H45-27-R1: the session hand-back switched on and off inside a talk keeps the page in the game's window", () => {
  const addon = loggedIn(QUEST_ENV + GAME_TALK_WINDOW + " GossipFrame = CreateFrame('Frame', 'GossipFrame', UIParent)");
  addon.fire("QUEST_PROGRESS");
  addon.eval("ns.GetModule('QuestDialog').HandBack(true)");
  addon.eval("ns.GetModule('QuestDialog').HandBack(false)");
  addon.fire("QUEST_COMPLETE");
  expect(addon.eval("return { Vanguard_QuestDialog:IsShown(), QuestFrame:IsShown() }"), "one window shows the page").toEqual([false, true]);
  addon.fire("QUEST_FINISHED");
  addon.update(0.5);
  expect(addon.eval("return QuestFrame:IsShown()"), "the game's window closes with the talk").toBe(false);
  addon.eval("GossipFrame:Show() ns.GetModule('QuestDialog').HandBack(true) ns.GetModule('QuestDialog').HandBack(false)");
  expect(addon.eval("return ns.GetModule('QuestDialog').gameTalk"), "an open game gossip window counts too").toBe(true);
});
// Reward buttons send a modified click to HandleModifiedItemClick: forever Blizzard_UIPanels_Game/Vanilla/QuestInfo.lua
// QuestInfoRewardItemCodeTemplate_OnClick and live Mainline/QuestInfo.lua QuestInfoRewardItemMixin:OnClick.
it("H61-62 quest dialog: Shift-click on a reward card links its item and picks nothing, and a plain click still picks", () => {
  const addon = loggedIn(QUEST_ENV);
  addon.fire("QUEST_COMPLETE");
  addon.eval("__wfgWorld.chatBox = 'ChatFrame1EditBox' __wfgWorld.setKeys({ shift = true })");
  addon.eval("local c = Vanguard_QuestDialog.cards[2] c.__scripts.OnClick(c)");
  expect([addon.eval("return __wfgWorld.chatInserts[1]"), addon.eval("return Vanguard_QuestDialog.cards[2].picked:IsShown()")], "the item's link is in the chat box, the gloves are not picked").toEqual(["item:90022", false]);
  addon.eval("__wfgWorld.chatBox = nil local c = Vanguard_QuestDialog.cards[2] c.__scripts.OnClick(c)");
  expect(addon.eval("return Vanguard_QuestDialog.cards[2].picked:IsShown()"), "with no chat box open Shift-click still picks nothing, as the game's cards do").toBe(false);
  addon.eval("__wfgWorld.setKeys({ shift = false, ctrl = true }) local c = Vanguard_QuestDialog.cards[1] c.__scripts.OnClick(c)");
  expect([addon.eval("return __wfgWorld.dressedUp[1]"), addon.eval("return Vanguard_QuestDialog.cards[1].picked:IsShown()")], "Ctrl-click shows the boots in the dressing room, no pick").toEqual(["item:90021", false]);
});
// Forever and live Blizzard_UIParentPanelManager/Shared/UIParentPanelManager.lua CheckProtectedFunctionsAllowed: addon code may not
// show a UI panel (the dressing room) in a fight.
it("H61-G1 quest dialog: in a fight Ctrl-click on a reward card opens no dressing room and picks nothing, and Shift-click still links", () => {
  const addon = loggedIn(QUEST_ENV);
  addon.fire("QUEST_COMPLETE");
  setCombat(addon, true);
  addon.eval("__wfgWorld.chatBox = 'ChatFrame1EditBox' __wfgWorld.setKeys({ ctrl = true }) local c = Vanguard_QuestDialog.cards[1] c.__scripts.OnClick(c)");
  expect([addon.eval("return #__wfgWorld.dressedUp"), addon.eval("return Vanguard_QuestDialog.cards[1].picked:IsShown()")], "nothing opens, nothing is picked").toEqual([0, false]);
  addon.eval("__wfgWorld.setKeys({ ctrl = false, shift = true }) local c = Vanguard_QuestDialog.cards[2] c.__scripts.OnClick(c)");
  expect(addon.eval("return __wfgWorld.chatInserts[1]"), "Shift-click still links the item").toBe("item:90022");
});
it("H61-62 quest dialog: a modified click on a reward card with no item link, or on a client without the call, does nothing", () => {
  const addon = loggedIn(QUEST_ENV);
  addon.fire("QUEST_COMPLETE");
  addon.eval("__wfgWorld.setKeys({ shift = true }) __wfgWorld.chatBox = 'ChatFrame1EditBox' Vanguard_QuestDialog.cards[1].item.link = nil local c = Vanguard_QuestDialog.cards[1] c.__scripts.OnClick(c)");
  expect(addon.eval("return Vanguard_QuestDialog.cards[1].picked:IsShown()"), "no link: not picked").toBe(false);
  addon.eval("local h = HandleModifiedItemClick HandleModifiedItemClick = nil local c = Vanguard_QuestDialog.cards[2] c.__scripts.OnClick(c) HandleModifiedItemClick = h");
  expect([addon.eval("return #__wfgWorld.chatInserts"), addon.eval("return Vanguard_QuestDialog.cards[2].picked:IsShown()")], "no call: not picked, nothing linked").toEqual([0, false]);
});
it("quest dialog: turning in, picking a reward, closing, and handing the windows back", () => {
  const addon = loggedIn(QUEST_ENV);
  addon.eval("__completable = false");
  addon.fire("QUEST_PROGRESS");
  key(addon, "SPACE");
  expect([dialog(addon).primary, dialog(addon).enabled, calls(addon)], "Continue waits until you have what the quest needs").toEqual(["Continue", false, []]);
  addon.eval("__completable = true");
  addon.fire("QUEST_PROGRESS");
  key(addon, "SPACE");
  expect(calls(addon), "then hands it in").toEqual(["complete nil"]);
  addon.fire("QUEST_COMPLETE");
  key(addon, "SPACE");
  expect([dialog(addon).enabled, calls(addon)], "with a choice of rewards, Complete waits for a pick").toEqual([false, []]);
  expect(addon.eval("local e = Vanguard_QuestDialog.escape return { e:IsShown(), e.text:GetText() }"), "H47-15-1: the reward page has Goodbye, as the game's own reward panel has a cancel button (Vanilla/QuestFrame.xml QuestFrameCancelButton)").toEqual([true, "Goodbye"]);
  key(addon, "9");
  key(addon, "2");
  expect(addon.eval("local c = Vanguard_QuestDialog.cards return { c[1].picked:IsShown(), c[2].picked:IsShown(), Vanguard_QuestDialog.primary:IsEnabled() }"), "2 picks the gloves (9 has no reward)").toEqual([false, true, true]);
  expect(addon.eval("return Vanguard_QuestDialog.cards[2].picked:GetTexture() == ns.Theme.WHITE"), "H47-15-101: the picked wash has a texture to tint, as every other wash does").toBe(true);
  addon.eval("local c = Vanguard_QuestDialog.cards[1] c.__scripts.OnClick(c) c = Vanguard_QuestDialog.cards[3] c.__scripts.OnClick(c)");
  key(addon, "SPACE");
  expect(calls(addon), "a click picks too (bread is no choice); Space takes it").toEqual(["reward 1"]);
  addon.eval("__choices = { __choices[1] }");
  addon.fire("QUEST_COMPLETE");
  key(addon, "SPACE");
  expect(calls(addon), "one reward: no pick needed").toEqual(["reward 1"]);
  addon.eval("__choices = {}");
  addon.fire("QUEST_COMPLETE");
  key(addon, "SPACE");
  expect(calls(addon), "no choice at all: the game's own 0, never nil").toEqual(["reward 0"]);
  addon.fire("QUEST_GREETING");
  addon.eval("local b = Vanguard_QuestDialog.lines[1] b.__scripts.OnClick(b)");
  expect([dialog(addon).lines, calls(addon)], "a quest giver without gossip").toEqual([["1.  [5] TEST-ONLY Rats"], ["greetAvail 1"]]);
  addon.eval("__greetAvail, __greetActive = 0, 1 C_GossipInfo.GetText = function() return { __secret = true } end");
  addon.fire("QUEST_GREETING");
  expect(dialog(addon).lines, "a quest of yours still in progress").toEqual(["1.  [6] TEST-ONLY Parcel"]);
  addon.fire("GOSSIP_SHOW");
  expect(dialog(addon).text, "text the client hides shows as …").toBe("…");
  addon.eval("Vanguard_QuestDialog:Hide()");
  expect(calls(addon), "Escape or Goodbye ends the talk").toEqual(["closeGossip nil", "closeQuest nil"]);
  setCombat(addon, true);
  addon.fire("PLAYER_REGEN_DISABLED");
  key(addon, "SPACE");
  setCombat(addon, false);
  expect(addon.eval("return { QuestFrame:IsEventRegistered('QUEST_DETAIL'), QuestFrame:IsEventRegistered('QUEST_LOG_UPDATE'), CustomGossipFrameManager:IsEventRegistered('GOSSIP_SHOW') }"), "the game's windows no longer open for these talks (their other events stay)").toEqual([false, true, false]);
  const off = loggedIn(QUEST_ENV, { savedVariables: "VanguardDB.profiles = { Default = { QuestDialog = { dialog = false } } }" });
  expect(off.eval("return { Vanguard_QuestDialog == nil, QuestFrame:IsEventRegistered('QUEST_DETAIL') }"), "switched off, the game's windows stay").toEqual([true, true]);
});
// The quest dialog's body scroll: its child's height, how far it can scroll, and where it is.
const bodyScroll = (addon) => addon.eval(`local f = Vanguard_QuestDialog return { f.child:GetHeight(), f.scroll:GetVerticalScrollRange(), f.scroll:GetVerticalScroll() }`);
// The quest dialog's height and its body's view height.
const panelHeights = (addon) => addon.eval("local f = Vanguard_QuestDialog return { f:GetHeight(), f.scroll:GetHeight() }");
// Turns the quest dialog's body scroll by one wheel step of this delta.
const wheelBody = (addon, delta) => addon.eval(`local s = Vanguard_QuestDialog.scroll s.__scripts.OnMouseWheel(s, ${delta})`);
it("quest dialog: a long greeting or quest text scrolls, a short one does not", () => {
  const addon = loggedIn(QUEST_ENV);
  addon.fire("GOSSIP_SHOW");
  expect(bodyScroll(addon), "a short greeting (14 px), three numbered lines (84 px, 28 each) and the 12 px line gap fit the body: nothing to scroll").toEqual([114, 0, 0]);
  expect(panelHeights(addon), "the panel is sized to them: the 64 px header, the 114 px body and the 50 px footer").toEqual([228, 114]);
  wheelBody(addon, -1);
  expect(bodyScroll(addon)[2], "the wheel stays at the top when there is no range").toBe(0);
  addon.eval('__greeting = "TEST-ONLY " .. string.rep("word ", 400)');
  addon.fire("GOSSIP_SHOW");
  expect(panelHeights(addon), "2010 characters wrap to 24 lines (336 px): the panel stops at its greatest height (360), the body's view at 246 (what the 64 px header and 50 px footer leave)").toEqual([360, 246]);
  expect(bodyScroll(addon), "the child holds the text and the three lines (436 px), and the wheel can reach the 190 px past the view").toEqual([436, 190, 0]);
  wheelBody(addon, -1);
  expect(bodyScroll(addon)[2], "the wheel scrolls down a step of 40").toBe(40);
  wheelBody(addon, -50);
  expect(bodyScroll(addon)[2], "and stops at the end of the content").toBe(190);
  wheelBody(addon, 100);
  expect(bodyScroll(addon)[2], "and at the top going back").toBe(0);
  wheelBody(addon, -1);
  addon.fire("GOSSIP_SHOW");
  expect(bodyScroll(addon)[2], "a new page starts at the top").toBe(0);
  addon.eval('GetQuestText = function() return "TEST-ONLY " .. string.rep("word ", 300) end');
  addon.fire("QUEST_DETAIL");
  expect([panelHeights(addon), bodyScroll(addon)], "a quest's text and its objectives (24 + 14 px lines) count too; the choices' row and the reward's row (8 + 36 + 8 + 36 px) grow the panel (360 + 88 px of cards, B9-10), so the body keeps 246 px").toEqual([[448, 246], [278, 32, 0]]);
});
it("quest log: kept on the screen, so its default spot on a narrow canvas cannot hide the quest list", () => {
  // TEST-ONLY: frames record the clamp they are given (the stub's SetClampedToScreen keeps nothing).
  const record = "__wfgStub.methods.SetClampedToScreen = function(self, on) self.__testClamped = on end";
  const addon = loggedIn(QUEST_ENV + record);
  expect(addon.eval("return Vanguard_QuestLog.__testClamped"), "the window is clamped to the screen").toBe(true);
});
it("quest dialog: a page with many reward cards grows the panel by their height so the text keeps its room, still inside the screen (B9-10)", () => {
  // The panel's height, its body's view and its top, with six choices and five rewards and a long quest text on a w x h screen.
  const pageOn = (w, h) => {
    const addon = loggedIn(QUEST_ENV + `__wfgStub.setScreen(${w}, ${h})`);
    addon.eval(`GetQuestText = function() return "TEST-ONLY " .. string.rep("word ", 300) end
      for i = 3, 6 do __choices[i] = __choices[1] end
      for i = 1, 4 do __rewards[#__rewards + 1] = __rewards[1] end`);
    addon.fire("QUEST_DETAIL");
    return [...panelHeights(addon), addon.frame("Vanguard_QuestDialog").rect.top];
  };
  const [tall, view, top] = pageOn(1920, 1080);
  expect([tall > 360, view >= 100, top <= 1080], "on a tall screen the panel is taller than 360 and the body keeps 100 or more").toEqual([true, true, true]);
  const [short, shortView, shortTop] = pageOn(835, 668);
  expect([short <= 668, shortTop <= 668, shortView > 0], "on a short screen it stops at the screen's top").toEqual([true, true, true]);
});
it("quest dialog: on a short screen its default spot stops it growing above the top", () => {
  const addon = loggedIn(QUEST_ENV + "__wfgStub.setScreen(835, 668)");
  addon.eval('__greeting = "TEST-ONLY " .. string.rep("word ", 400)');
  addon.fire("GOSSIP_SHOW");
  const rect = addon.frame("Vanguard_QuestDialog").rect;
  expect(rect.top, "the header is not above the screen's top (668)").toBeLessThanOrEqual(668);
  expect(rect.height, "it still grows past its least height").toBeGreaterThan(160);
});
it("quest dialog: sized to its page, above the cast bars, cards under the text, a quest mark without a portrait", () => {
  const addon = loggedIn(QUEST_ENV);
  addon.fire("QUEST_DETAIL");
  // A frame's rect on the screen.
  const rect = (ref) => addon.frame(ref).rect;
  expect(addon.eval("return { ns.MoverPoint('questdialog') }"), "by default it sits centered, 8 px above the focus cast bar's top (324 + 14), risen with the block around your character").toEqual(["BOTTOM", "BOTTOM", 0, 346 + RISE.frames]);
  const castTops = ["player", "target", "focus"].map((u) => rect(`Vanguard_CastBar_${u}`).top);
  expect(castTops.every((top) => rect("Vanguard_QuestDialog").bottom > top), "every cast bar is below the dialog").toBe(true);
  expect(panelHeights(addon), "a short quest: the text and objectives (40 px), then the two choices' row and the reward's row (8 + 36 + 8 + 36 px) between the 64 px header and the 50 px footer").toEqual([242, 40]);
  expect([addon.eval("return Vanguard_QuestDialog.cards[1]:GetLeft() - Vanguard_QuestDialog.text:GetLeft()"), addon.eval("return Vanguard_QuestDialog.money:GetLeft() - Vanguard_QuestDialog.text:GetLeft()")], "the cards and the money line start where the text does").toEqual([0, 0]);
  addon.eval("for i = 1, 4 do __rewards[#__rewards + 1] = __rewards[1] end");
  addon.fire("QUEST_DETAIL");
  expect([panelHeights(addon)[0], addon.eval("return Vanguard_QuestDialog.cards[4]:GetTop() - Vanguard_QuestDialog.cards[1]:GetBottom()")], "two choices and five rewards: the choices' row, then the rewards' two rows (8 + 36 + 8 + 2 x 36 + 4 px); the fourth card, the second reward, starts the rewards' row 8 px under the choices").toEqual([282, -8]);
  addon.eval("__greeting, __avail, __active, __options = '', {}, {}, {}");
  addon.fire("GOSSIP_SHOW");
  expect(panelHeights(addon), "an NPC with nothing to say still gets the least height (160), the body taking the rest").toEqual([160, 46]);
  // The portrait and the quest mark shown, and the mark's texture.
  const portrait = () => addon.eval("local f = Vanguard_QuestDialog return { f.portrait:IsShown(), f.placeholder:IsShown(), f.placeholder:GetTexture() }");
  expect(portrait(), "talking to an NPC: its portrait").toEqual([true, false, "Interface\\AddOns\\Vanguard\\Media\\Icons\\Quests"]);
  addon.eval("__npc = false");
  addon.fire("QUEST_DETAIL");
  expect(portrait().slice(0, 2), "a quest from an item has no NPC to draw: the quest mark instead").toEqual([false, true]);
  expect(isTok(addon, addon.eval("return Vanguard_QuestDialog.placeholder.__vertexColor"), "accent"), "in the accent").toBe(true);
  addon.eval("__npc = true SetPortraitTexture = nil");
  addon.fire("QUEST_DETAIL");
  expect(portrait().slice(0, 2), "and so does a client without the portrait call").toEqual([false, true]);
  const moved = loggedIn(QUEST_ENV, { savedVariables: 'VanguardDB.profiles = { Default = { positions = { questdialog = { point = "TOP", relPoint = "TOP", x = 40, y = -120 } } } }' });
  moved.fire("GOSSIP_SHOW");
  expect(moved.eval("local p, _, rp, x, y = Vanguard_QuestDialog:GetPoint() return { p, rp, x, y }"), "a spot the player saved stays").toEqual(["TOP", "TOP", 40, -120]);
});
it("quest dialog: held at the top of the screen it grows downward, so a long page after a short one keeps its full height and text", () => {
  // A profile with the quest dialog held at the top of the screen, y down (none for the default spot).
  const top = (y) => y === null ? "" : `VanguardDB.profiles = { Default = { positions = { questdialog = { point = "TOP", relPoint = "TOP", x = 0, y = ${y} } } } }`;
  const longText = 'GetQuestText = function() return "TEST-ONLY " .. string.rep("A long sentence of quest text. ", 12) end';
  // The panel's height and its text view's height on the long detail page, after a short gossip page.
  const longPage = (y, size) => {
    const addon = loggedIn(QUEST_ENV + `__wfgStub.setScreen(${size}) ${longText}`, { savedVariables: top(y) });
    addon.eval("__greeting = 'TEST-ONLY Hello.' __avail, __active, __options = {}, {}, { __options[1], __options[1] }");
    addon.fire("GOSSIP_SHOW");
    addon.fire("QUEST_DETAIL");
    return addon.eval("return { Vanguard_QuestDialog:GetHeight(), Vanguard_QuestDialog.scroll:GetHeight() }");
  };
  const [tall, view] = longPage(-100, "1920, 1080");
  expect(view, "the long page after a short gossip shows all its text, not a slit").toBeGreaterThanOrEqual(96);
  expect([tall, view], "and is as tall as at the default spot, which grows upward").toEqual(longPage(null, "1920, 1080"));
  expect(longPage(-60, "1365, 768")[1], "on a short screen the text view is never negative").toBeGreaterThanOrEqual(0);
});
it("quest dialog: a long reward name takes two lines of its card at Text size 130%, over nothing", () => {
  const addon = createAddon({ textFit: true, client: QUEST_ENV, savedVariables: SETUP_DONE });
  addon.login();
  addon.eval(`ns.Theme.Settings().textScale = 1.3 ns.Theme.Refresh()
    __choices[1][1] = "TEST-ONLY Gebrochene Armschienen des Schattenwebers" __choices[2][1] = "TEST-ONLY Dark Iron Pulverizer's Gauntlets"`);
  addon.fire("QUEST_COMPLETE");
  const card = addon.eval("local c = Vanguard_QuestDialog.cards[1] return { c.name:GetHeight(), c:GetHeight() }");
  expect(card[0], "the name is no taller than its card").toBeLessThanOrEqual(card[1]);
  expect(addon.textFit("Vanguard_QuestDialog").filter((f) => f.kind !== "more lines than it may draw" && f.kind !== "cut"), "nothing is drawn over the card below or the caption").toEqual([]);
});
it("quest dialog: held by its middle near the top of the screen, it grows both ways only as far as the nearer edge allows", () => {
  const centre = `VanguardDB.profiles = { Default = { positions = { questdialog = { point = "CENTER", relPoint = "CENTER", x = 0, y = 260 } } } }`;
  const longText = 'GetQuestText = function() return "TEST-ONLY " .. string.rep("A long sentence of quest text. ", 12) end';
  const addon = loggedIn(QUEST_ENV + `__wfgStub.setScreen(1365, 768) ${longText}`, { savedVariables: centre });
  addon.fire("QUEST_DETAIL");
  const [top, bottom, view] = addon.eval("local f = Vanguard_QuestDialog return { f:GetTop(), f:GetBottom(), f.scroll:GetHeight() }");
  expect([top <= 768, bottom >= 0, view >= 0], "the panel stays on the screen and its text view is never negative").toEqual([true, true, true]);
});
it("quest dialog: the header sits at the window inset, the NPC's name in the window title's role and colour, no X, a dialog-opacity panel", () => {
  const addon = loggedIn(QUEST_ENV);
  addon.fire("QUEST_DETAIL");
  const [, pad, col, , tight] = layout(addon);
  const npc = addon.frame("Vanguard_QuestDialog.npc"), title = addon.frame("Vanguard_QuestDialog.title");
  expect([npc.text, npc.font.size, isTok(addon, npc.textColor, "text")], "the NPC's name is the title role in the text colour (it was a gold-less heading)").toEqual(["TEST-ONLY Farmer", addon.eval("return ns.Theme.RoleSize('title')"), true]);
  expect([title.font.size, isTok(addon, title.textColor, "gold")], "the quest title under it stays a gold label").toEqual([addon.eval("return ns.Theme.RoleSize('label')"), true]);
  const header = addon.eval(`local f, b, n, t = Vanguard_QuestDialog, Vanguard_QuestDialog.portraitBox, Vanguard_QuestDialog.npc, Vanguard_QuestDialog.title
    return { b:GetLeft() - f:GetLeft(), f:GetTop() - b:GetTop(), b:GetWidth(), n:GetLeft() - b:GetRight(), b:GetTop() - n:GetTop(), t:GetLeft() - n:GetLeft(), n:GetBottom() - t:GetTop(),
      f.scroll:GetLeft() - f:GetLeft(), f:GetTop() - f.scroll:GetTop() }`);
  expect(header, "the portrait T.SPACE.pad in from the corner, the name T.SPACE.col right of it and 2 down, the quest title T.SPACE.tight under the name; the body starts at the pad, under the 64 px header").toEqual([pad, pad, 40, col, 2, 0, tight, pad, 64]);
  const inner = addon.eval("local b, p = Vanguard_QuestDialog.portraitBox, Vanguard_QuestDialog.portrait local px = ns.Theme.Pixel(b) return { p:GetLeft() - b:GetLeft() - px, b:GetTop() - p:GetTop() - px, b:GetRight() - p:GetRight() - px, p:GetBottom() - b:GetBottom() - px }");
  for (const off of inner) expect(off, "H66-f-R1: the portrait sits one screen pixel (T.PixelInset) inside its box's border").toBeCloseTo(0, 6);
  expect(addon.eval("return { Vanguard_QuestDialog.close == nil, Vanguard_QuestDialog.title:GetText() }"), "no X: Goodbye closes the dialog; a quest's page names the quest").toEqual([true, "TEST-ONLY Wolves"]);
  expect(fillAlpha(addon, "Vanguard_QuestDialog"), "the panel is T.ALPHA.dialog (it was 0.96)").toBe(addon.eval("return ns.Theme.ALPHA.dialog"));
  addon.fire("GOSSIP_SHOW");
  const rows = addon.eval("local f = Vanguard_QuestDialog return { f.lines[1]:GetHeight(), f.lines[1]:GetWidth(), f.scroll:GetWidth() }");
  expect(rows, "the numbered lines are T.ROW.height tall and as wide as the body").toEqual([layout(addon)[6], 516, 516]);
});
it("quest dialog: the body scrolls in the one scroll view, with its thumb and soft edge only when there is more", () => {
  const addon = loggedIn(QUEST_ENV);
  addon.fire("GOSSIP_SHOW");
  // The body's thumb, top edge and bottom edge, shown or not; and the thumb's right edge from the body's.
  const view = () => addon.eval("local v = Vanguard_QuestDialog.scroll return { v.thumb:IsShown(), v.fadeTop:IsShown(), v.fadeBottom:IsShown(), v.thumb:IsShown() and v.thumb:GetRight() - v:GetRight() }");
  expect(view().slice(0, 3), "a short greeting: nothing to scroll, so no thumb and no edge").toEqual([false, false, false]);
  addon.eval('__greeting = "TEST-ONLY " .. string.rep("word ", 400)');
  addon.fire("GOSSIP_SHOW");
  expect(view(), "a long one: the thumb T.SPACE.col right of the body, and the bottom edge fades").toEqual([true, false, true, 12]);
  wheelBody(addon, -1);
  expect(view().slice(0, 3), "scrolled a step: the top edge fades in too").toEqual([true, true, true]);
  wheelBody(addon, -50);
  expect(view().slice(0, 3), "at the end the bottom edge goes").toEqual([true, true, false]);
  addon.fire("GOSSIP_SHOW");
  expect(view().slice(0, 3), "a new page starts at the top again").toEqual([true, false, true]);
  expect(addon.eval("local f = Vanguard_QuestDialog return f.scroll:GetRight() + 12 == f:GetRight() - ns.Theme.SPACE.pad"), "the thumb ends at the window's pad").toBe(true);
});
it("quest dialog: quest lines carry Vanguard's marks by state, a gold ! to take, a gold ? to turn in, a muted ? in progress; other icons stay as they are", () => {
  const addon = loggedIn(QUEST_ENV + `__active = { { title = "TEST-ONLY Letter", questLevel = 12, questID = 90032, isComplete = true }, { title = "TEST-ONLY Pelts", questLevel = 9, questID = 90033, isComplete = false } }`);
  addon.fire("GOSSIP_SHOW");
  // A dialog line's icon: its file name, tint token (gold, muted, white), size and whether it shows.
  const mark = (i) => {
    const [file, color, w, h, shown] = addon.eval(`local b = Vanguard_QuestDialog.lines[${i}] return { tostring(b.icon.__texture):match("[^\\\\]+$"), b.icon.__vertexColor, b.icon:GetWidth(), b.icon:GetHeight(), b.icon:IsShown() }`);
    return [file, ["gold", "muted", "white"].find((name) => isTok(addon, color, name)), w, h, shown];
  };
  expect(addon.eval("return Vanguard_QuestDialog.lines.used"), "a quest to take, one to turn in, one in progress, one gossip option").toBe(4);
  expect([mark(1), mark(2), mark(3)], "! in gold; ? in gold; the same ? muted; all 16 px").toEqual([["QuestBang", "gold", 16, 16, true], ["QuestQuery", "gold", 16, 16, true], ["QuestQuery", "muted", 16, 16, true]]);
  expect(mark(4).slice(1), "a gossip option's own icon is left white at the same size").toEqual(["white", 16, 16, true]);
  expect(addon.eval("local QP = ns.QuestParts return { QP.ICONS.available == ns.Theme.Icon('QuestBang'), QP.ICONS.ready == ns.Theme.Icon('QuestQuery'), QP.ICONS.active == QP.ICONS.ready }"), "QP.ICONS names Vanguard's glyphs, not the game's gossip icons").toEqual([true, true, true]);
  addon.eval("__active = {}");
  addon.fire("GOSSIP_SHOW");
  expect([mark(1), mark(2)], "a line reused for another page is repainted: the option's icon is white again").toEqual([["QuestBang", "gold", 16, 16, true], [mark(2)[0], "white", 16, 16, true]]);
  addon.eval("ns.Theme.SetAccent(0.1, 0.2, 0.3) ns.Theme.Refresh()");
  expect(mark(1)[1], "marks keep their tint after a theme refresh").toBe("gold");
});
it("quest dialog: hiding the whole UI keeps the conversation open; closing it ends it", () => {
  const addon = loggedIn(QUEST_ENV);
  addon.fire("GOSSIP_SHOW");
  // Alt-Z hides UIParent; the client then runs OnHide on the dialog, which is still marked shown.
  addon.eval("UIParent:Hide() local f = Vanguard_QuestDialog f.__scripts.OnHide(f)");
  expect([calls(addon), addon.eval("return { Vanguard_QuestDialog:IsShown(), Vanguard_QuestDialog:IsVisible() }")], "the UI is hidden, the dialog is waiting and the talk has not ended").toEqual([[], [true, false]]);
  addon.eval("UIParent:Show()");
  expect([addon.eval("return Vanguard_QuestDialog:IsVisible()"), dialog(addon).lines.length], "the UI comes back, and so does the dialog, as it was").toEqual([true, 3]);
  addon.eval("UIParent:Hide()");
  addon.fire("GOSSIP_CLOSED");
  addon.eval("UIParent:Show()");
  expect([calls(addon), addon.eval("return Vanguard_QuestDialog:IsShown()")], "the game ending the talk meanwhile hides it for good, without closing again").toEqual([[], false]);
  addon.fire("GOSSIP_SHOW");
  addon.eval("Vanguard_QuestDialog.escape.__scripts.OnClick(Vanguard_QuestDialog.escape)");
  expect([calls(addon), addon.eval("return Vanguard_QuestDialog:IsShown()")], "Goodbye closes the dialog and ends the talk").toEqual([["closeGossip nil", "closeQuest nil"], false]);
  addon.fire("GOSSIP_SHOW");
  addon.eval("Vanguard_QuestDialog:Hide()");
  expect([calls(addon), addon.eval("return Vanguard_QuestDialog:IsShown()")], "so does Escape (the game's special windows hide it)").toEqual([["closeGossip nil", "closeQuest nil"], false]);
});
it("quest dialog: late item details keep where the long text was scrolled to; a new page starts at the top", () => {
  const addon = loggedIn(QUEST_ENV);
  addon.eval('__greeting = "TEST-ONLY " .. string.rep("word ", 400)');
  addon.fire("GOSSIP_SHOW");
  wheelBody(addon, -2);
  addon.fire("QUEST_ITEM_UPDATE");
  expect(bodyScroll(addon)[2], "the redraw leaves the reading place").toBe(80);
  addon.fire("GOSSIP_SHOW");
  expect(bodyScroll(addon)[2], "a new page opens at the top").toBe(0);
});
it("quest dialog: a number or Space with Shift, Ctrl or Alt held goes on to the game", () => {
  const addon = loggedIn(QUEST_ENV);
  addon.fire("GOSSIP_SHOW");
  addon.eval("Vanguard_QuestDialog.SetPropagateKeyboardInput = function(self, v) self.__passed = v end");
  addon.eval("__wfgWorld.keys.ctrl = true");
  key(addon, "1");
  expect([calls(addon), addon.eval("return Vanguard_QuestDialog.__passed")], "Ctrl-1 picks no line and the key goes on").toEqual([[], true]);
  addon.eval("__wfgWorld.keys.ctrl = false");
  key(addon, "1");
  expect([calls(addon), addon.eval("return Vanguard_QuestDialog.__passed")], "1 alone picks the line and is kept").toEqual([["avail 90031"], false]);
});
it("quest dialog: late item details redraw the page; spell and currency rewards", () => {
  const addon = loggedIn(QUEST_ENV + `GetQuestID = function() return 90031 end
    C_QuestInfoSystem = { GetQuestRewardSpells = function() return { 90081 } end, GetQuestRewardSpellInfo = function() return { name = "TEST-ONLY Bolt", isSpellLearned = true } end,
      GetQuestRewardCurrencies = function() return { { name = "TEST-ONLY Marks", totalRewardAmount = 3 } } end }`);
  addon.fire("QUEST_COMPLETE");
  expect(dialog(addon).money, "the money line keeps the money and XP only").toBe("+12s 0c  ·  450 XP");
  expect(addon.eval("local x = Vanguard_QuestDialog.extras return { x:IsShown(), x:GetText() }"), "spells it teaches and currencies are in the body, under the text, to be read whole").toEqual([true, "Teaches: TEST-ONLY Bolt  ·  3 TEST-ONLY Marks"]);
  key(addon, "2");
  addon.eval('__choices[1][1] = "TEST-ONLY Better Boots"');
  addon.fire("QUEST_ITEM_UPDATE");
  expect([dialog(addon).cards[0], addon.eval("return Vanguard_QuestDialog.cards[2].picked:IsShown()")], "an item the game just loaded shows; the pick stays").toEqual(["TEST-ONLY Better Boots", true]);
  addon.eval("Vanguard_QuestDialog:Hide() __choices[1][1] = 'TEST-ONLY Later'");
  addon.fire("QUEST_ITEM_UPDATE");
  expect(dialog(addon).cards[0], "closed, nothing redraws").toBe("TEST-ONLY Better Boots");
  addon.eval("C_QuestInfoSystem = nil");
  expect(addon.eval("return #ns.GetModule('QuestDialog').ExtraRewards(90031)"), "a client without those calls shows none").toBe(0);
});
it("quest dialog: reward spells are worded by kind, and one you already know or a boost spell is left out", () => {
  const addon = loggedIn(QUEST_ENV + `GetQuestID = function() return 90031 end
    __spells = { [1] = { name = "TEST-ONLY Bolt", isSpellLearned = true }, [2] = { name = "TEST-ONLY Gate", genericUnlock = true },
      [3] = { name = "TEST-ONLY Aura" }, [4] = { name = "TEST-ONLY Known", isSpellLearned = true }, [5] = { name = "TEST-ONLY Boost", isBoostSpell = true },
      [6] = { name = "TEST-ONLY Recipe", isTradeskill = true } }
    C_QuestInfoSystem = { GetQuestRewardSpells = function() return { 1, 2, 3, 4, 5, 6 } end, GetQuestRewardSpellInfo = function(_, id) return __spells[id] end }
    C_SpellBook.IsSpellInSpellBook = function(id) return id == 4 end`);
  expect(addon.eval("return ns.GetModule('QuestDialog').ExtraRewards(90031)"), "each kind in the game's word; the known and boost spells are left out")
    .toEqual(["Teaches: TEST-ONLY Bolt", "Unlocks: TEST-ONLY Gate", "Grants: TEST-ONLY Aura", "Teaches: TEST-ONLY Recipe"]);
  addon.eval("C_SpellBook = nil");
  expect(addon.eval("return #ns.GetModule('QuestDialog').ExtraRewards(90031)"), "a client without the spellbook call lists them all but the boost spell").toBe(5);
});
it("quest dialog: a spell reward is in the body of the detail page in French, not at the end of a money line that runs out of room", () => {
  const spell = `GetQuestID = function() return 90031 end
    C_QuestInfoSystem = { GetQuestRewardSpells = function() return { 90081 } end, GetQuestRewardSpellInfo = function() return { name = "Summon Felsteed" } end }
    GetRewardMoney = function() return 123456 end GetRewardXP = function() return 12500 end`;
  const addon = createAddon({ textFit: true, client: `__wfgWorld.locale = "frFR"`, savedVariables: SETUP_DONE });
  addon.eval(QUEST_ENV + spell);
  addon.login();
  addon.fire("QUEST_DETAIL");
  const text = addon.eval("local f = Vanguard_QuestDialog return { f.extras:IsShown(), f.extras:GetText(), f.money:GetText(), f.money:GetTextScale(), f.extras:GetTop() < f.text:GetBottom() }");
  expect(text[0] && text[1].includes("Summon Felsteed"), "the spell's name is on the page").toBe(true);
  expect([text[2].includes("Summon Felsteed"), text[3], text[4]], "and not on the money line, which keeps its size; the line hangs under the text").toEqual([false, 1, true]);
  expect(addon.textFit("Vanguard_QuestDialog").filter((f) => f.kind === "cut" && f.text?.includes("Summon")), "nothing about the spell is cut").toEqual([]);
  addon.eval("GetQuestID = function() return 0 end C_QuestInfoSystem = nil");
  addon.fire("QUEST_DETAIL");
  expect(addon.eval("return Vanguard_QuestDialog.extras:IsShown()"), "a quest with no such reward shows no line").toBe(false);
});
it("quest automation: accept, turn in, best reward, skip chatter; Shift skips it", () => {
  const on = "VanguardDB.profiles = { Default = { QuestAuto = { accept = true, turnIn = true, skipGossip = true } } }";
  const addon = loggedIn(QUEST_ENV, { savedVariables: on });
  addon.fire("QUEST_DETAIL");
  addon.fire("QUEST_ACCEPTED", 90001);
  expect([dialog(addon).shown, calls(addon), chatHas(addon, /Accepted: TEST-ONLY Wolves/)], "accepted for you, the dialog stays shut").toEqual([false, ["accept nil"], true]);
  addon.eval("__shift = true");
  addon.fire("QUEST_DETAIL");
  expect([dialog(addon).shown, calls(addon)], "holding Shift: the dialog, as usual").toEqual([true, []]);
  addon.eval("__shift, __autoAccept = false, true");
  addon.fire("QUEST_DETAIL");
  addon.fire("QUEST_PROGRESS");
  addon.fire("QUEST_COMPLETE");
  expect(calls(addon), "acknowledged, handed in; a choice of rewards is left to you").toEqual(["ack nil", "complete nil"]);
  addon.eval("VanguardDB.profiles.Default.QuestAuto.bestReward = true");
  addon.fire("QUEST_COMPLETE");
  expect([calls(addon), chatHas(addon, /Turned in: TEST-ONLY Wolves \(took TEST-ONLY Gloves: sells for most\)/)], "the best seller, when switched on").toEqual([["reward 2"], true]);
  addon.eval('__prices["item:90022"] = nil');
  addon.fire("QUEST_COMPLETE");
  expect(calls(addon), "a price the game doesn't know yet: left to you").toEqual([]);
  addon.eval("__choices = {}");
  addon.fire("QUEST_COMPLETE");
  expect(calls(addon), "no choice: just turned in").toEqual(["reward 0"]);
  addon.fire("GOSSIP_SHOW");
  addon.eval("__options = {} __active = {}");
  addon.fire("GOSSIP_SHOW");
  addon.eval("__avail, __active = {}, { { title = 'TEST-ONLY Letter', questLevel = 12, questID = 90032 } }");
  addon.fire("GOSSIP_SHOW");
  expect(calls(addon), "chatter kept when there's more to say; skipped for the one quest").toEqual(["avail 90031", "active 90032"]);
  addon.fire("QUEST_GREETING");
  addon.eval("__greetAvail, __greetActive = 0, 1");
  addon.fire("QUEST_GREETING");
  addon.eval("__greetActive = 2");
  addon.fire("QUEST_GREETING");
  expect(calls(addon), "the same without gossip; two quests are left to you").toEqual(["greetAvail 1", "greetActive 1"]);
  const off = loggedIn(QUEST_ENV);
  off.fire("QUEST_DETAIL");
  expect([dialog(off).shown, calls(off)], "off by default").toEqual([true, []]);
  expect(off.eval("GetQuestDifficultyColor = nil local QP = ns.QuestParts return { QP.Titled(nil, 'TEST-ONLY Note'), select(1, QP.LevelColor(5)) == select(1, ns.Theme.RGB('text')) }"), "a quest without a level, and a client without difficulty colors").toEqual(["TEST-ONLY Note", true]);
});
// TEST-ONLY watched quests: wolves (one objective left, a usable item, 400 away), a letter ready
// to turn in (100 away), and a far one whose distance the client hides.
const TRACK_ENV = `
  issecretvalue = function(v) return __wfgRawType(v) == "table" and rawget(v, "__secret") == true end
  hooksecurefunc = function(t, name, fn) if type(t) == "string" then return end local orig = t[name] t[name] = function(...) local r = orig(...) fn(...) return r end end
  ObjectiveTrackerFrame = CreateFrame("Frame", "ObjectiveTrackerFrame", UIParent)
  __watches = { 90051, 90052, 90053 }
  __quests = {
    [90051] = { index = 1, title = "TEST-ONLY Wolves", level = 8, dist = 400, item = "item:90061",
      objectives = { { text = "3/8 TEST-ONLY Wolves slain", finished = false }, { text = "1/1 TEST-ONLY Pelt", finished = true } } },
    [90052] = { index = 2, title = "TEST-ONLY Letter", level = 12, ready = true, dist = 100, objectives = {} },
    [90053] = { index = 3, title = "TEST-ONLY Far", level = 3, dist = { __secret = true }, objectives = { { text = "0/1 TEST-ONLY Stone", finished = false } } },
  }
  function __index(i) for id, q in pairs(__quests) do if q.index == i then return id end end end
  C_QuestLog = {
    GetNumQuestWatches = function() return #__watches end,
    GetQuestIDForQuestWatchIndex = function(i) return __watches[i] end,
    GetLogIndexForQuestID = function(id) return __quests[id] and __quests[id].index end,
    GetInfo = function(i) local q = __quests[__index(i)] return q and { title = q.title, level = q.level } end,
    ReadyForTurnIn = function(id) return __quests[id].ready == true end,
    IsComplete = function() return false end,
    GetQuestObjectives = function(id) return __quests[id].objectives end,
    GetDistanceSqToQuest = function(id) return __quests[id].dist end,
    RemoveQuestWatch = function(id) __removed = id end,
    SetSelectedQuest = function(id) __selected = id end,
  }
  GetQuestLogSpecialItemInfo = function(i) local q = __quests[__index(i)] if q.item then return q.item, "TEST-ONLY-ICON", 0, not q.goneWhenReady end end
  QuestMapFrame_OpenToQuestDetails = function(id) __details = id end
  OpenWorldMap = function(mapID) __opened, __mapZone = __selected, mapID end
  GetQuestDifficultyColor = function(level) return { r = level > 10 and 1 or 0.25, g = 0.75, b = 0.25 } end
  function __besideBlock(button, block)
    local p, k = button.__points.TOPRIGHT, block:GetEffectiveScale() / UIParent:GetEffectiveScale()
    local left, top = block:GetLeft(), block:GetTop()
    return p.rel == UIParent and p.relPoint == "BOTTOMLEFT" and left ~= nil and math.abs(p.x - (left * k - 7)) < 0.01 and math.abs(p.y - top * k) < 0.01
  end
`;
// The tracker: shown, count, each shown block's title and lines, and the "+N more" line.
const tracker = (addon) => addon.eval(`local f = Vanguard_QuestTrackerFrame
  local blocks = {}
  for i = 1, f.blocks.used do
    local b, lines = f.blocks[i], {}
    for j = 1, b.lines.used do local l = b.lines[j] lines[j] = l.count:GetText() ~= "" and (l.text:GetText() .. " " .. l.count:GetText()) or l.text:GetText() end
    blocks[i] = { b.title:GetText(), lines }
  end
  return { shown = f:IsShown(), count = f.count:GetText(), blocks = blocks, more = f.more:IsShown() and f.more:GetText() or false }`);
it("quest tracker: watched quests with levels, objectives and items", () => {
  const addon = loggedIn(TRACK_ENV);
  const t = tracker(addon);
  expect([t.shown, t.count, t.more], "shown with the count").toEqual([true, "3", false]);
  expect(t.blocks, "each quest with its level, its objectives, or ready to turn in").toEqual([
    ["[8] TEST-ONLY Wolves", ["TEST-ONLY Wolves slain 3/8", "TEST-ONLY Pelt 1/1"]], ["[12] TEST-ONLY Letter", ["Ready to turn in"]], ["[3] TEST-ONLY Far", ["TEST-ONLY Stone 0/1"]]]);
  const colors = addon.eval("local b = Vanguard_QuestTrackerFrame.blocks return { b[1].lines[1].text.__textColor, b[1].lines[2].text.__textColor, b[2].lines[1].text.__textColor, b[2].title.__textColor }");
  expect([isTok(addon, colors[0], "text2"), isTok(addon, colors[1], "muted"), isTok(addon, colors[2], "good"), colors[3][0]], "done objectives fade to muted, the title in its difficulty color").toEqual([true, true, true, 1]);
  const rows = addon.eval(`local b = Vanguard_QuestTrackerFrame.blocks[1] local function row(l) return { l.mark:IsShown(), l.text.__points.LEFT.x, l.count.__points.RIGHT.rel == l } end
    return { row(b.lines[1]), row(b.lines[2]) }`);
  expect(rows, "each objective a row: its count at the right edge; a done one has its check, the text after it, the count muted with it").toEqual([[false, 0, true], [true, 14, true]]);
  expect(isTok(addon, addon.eval("return Vanguard_QuestTrackerFrame.blocks[1].lines[2].count.__textColor"), "muted"), "the done count muted too").toBe(true);
  expect(addon.eval("return { ObjectiveTrackerFrame:IsVisible(), ObjectiveTrackerFrame:GetParent() == UIParent, Vanguard_QuestTrackerFrame:GetParent() == Vanguard_QuestTracker }"), "the game's tracker is parked under a hidden frame; this one sits in the tracker's spot").toEqual([false, false, true]);
  setCombat(addon, true);
  addon.eval("ObjectiveTrackerFrame:Show()");
  expect(addon.eval("return { ObjectiveTrackerFrame:IsVisible(), ObjectiveTrackerFrame:IsShown(), #ns.errors }"), "the game showing it in a fight draws nothing, and no Vanguard hide runs after it").toEqual([false, true, 0]);
  setCombat(addon, false);
  expect(addon.eval(`local b = Vanguard_QuestItem1 return { b:GetAttribute("type"), b:GetAttribute("item"), __besideBlock(b, Vanguard_QuestTrackerFrame.blocks[1]), b:IsShown() }`), "the wolves' item, beside its quest (anchored to the screen at its block's spot, never to the block)").toEqual(["item", "item:90061", true, true]);
  expect(addon.eval("return { Vanguard_QuestTrackerFrame.__strata, Vanguard_QuestItem1.__strata }"),
    "the tracker (its clickable titles with it) and its items on LOW, as the game's tracker, under the game's windows (an open bag's items stay clickable)").toEqual(["LOW", "LOW"]);
  setCombat(addon, true);
  addon.eval("__quests[90051].item = nil");
  addon.fire("QUEST_LOG_UPDATE");
  addon.update(0);
  expect(addon.eval("return Vanguard_QuestItem1:IsShown()"), "in combat the item buttons wait").toBe(true);
  setCombat(addon, false);
  expect(addon.eval("return Vanguard_QuestItem1:IsShown()"), "and update after").toBe(false);
  addon.eval("local b = Vanguard_QuestTrackerFrame.blocks b[2].__scripts.OnClick(b[2], 'RightButton') b[1].__scripts.OnClick(b[1], 'LeftButton')");
  expect(addon.eval("return { __removed, Vanguard_QuestLog:IsShown(), ns.GetModule('QuestLog').selected }"), "right-click stops watching; left-click opens the quest in the quest log").toEqual([90052, true, 90051]);
  const noLog = loggedIn(TRACK_ENV, { savedVariables: "VanguardDB.profiles = { Default = { QuestLog = { own = false } } }" });
  noLog.eval("local b = Vanguard_QuestTrackerFrame.blocks[1] b.__scripts.OnClick(b, 'LeftButton')");
  expect(noLog.eval("return { __opened, __mapZone == nil, __details == nil }"), "with Vanguard's quest log off, the game's map opens with the quest selected, on your zone (H82-S2-1: Vanguard never sets the map's zone or opens the quest's details)").toEqual([90051, true, true]);
});
// Shift-click on a quest: forever and live Blizzard_ObjectiveTracker/Blizzard_QuestObjectiveTracker.lua OnBlockHeaderClick
// and forever Blizzard_UIPanels_Game/Vanilla/QuestLogFrame.lua QuestLogTitleButton_OnClick put its link in an open chat box first.
it("H61-61 quest tracker: Shift-click on a quest with a chat box open links it and does nothing else; with none open it keeps its meaning", () => {
  const addon = loggedIn(TRACK_ENV);
  addon.eval("__wfgWorld.chatBox = 'ChatFrame1EditBox' __wfgWorld.setKeys({ shift = true }) local b = Vanguard_QuestTrackerFrame.blocks[1] b.__scripts.OnClick(b, 'LeftButton')");
  expect(addon.eval("return { __wfgWorld.chatInserts[1], Vanguard_QuestLog:IsShown() }"), "the quest's link is in the chat box, and the quest did not open").toEqual(["|cffffff00|Hquest:90051:0|h[Quest 90051]|h|r", false]);
  addon.eval("__wfgWorld.chatBox = nil local b = Vanguard_QuestTrackerFrame.blocks[1] b.__scripts.OnClick(b, 'LeftButton')");
  expect(addon.eval("return { #__wfgWorld.chatInserts, #ns.errors }"), "with no chat box open Shift-click links nothing").toEqual([1, 0]);
  addon.eval("local util = ChatFrameUtil ChatFrameUtil = nil local b = Vanguard_QuestTrackerFrame.blocks[1] b.__scripts.OnClick(b, 'LeftButton') ChatFrameUtil = util");
  expect(addon.eval("return #ns.errors"), "a client without ChatFrameUtil: the click goes on as before").toBe(0);
});
// TEST-ONLY Legacy challenges: tracked achievements (C_ContentTracking's achievement type) and their criteria.
const ACH_ENV = `
  Enum.ContentTrackingType = { Achievement = 2 }
  Enum.ContentTrackingStopType = { Manual = 2 }
  __achievements = {
    [7001] = { name = "TEST-ONLY Legacy Pathfinder", completed = false,
      criteria = { { text = "2/3 TEST-ONLY Roads", done = false }, { text = "1/1 TEST-ONLY Bridges", done = true } } },
    [7002] = { name = "TEST-ONLY Legacy Done", completed = true, criteria = {} },
  }
  __tracked = { 7001, 7002 }
  C_ContentTracking = {
    GetTrackedIDs = function(kind) if kind == 2 then return __tracked end return {} end,
    StopTracking = function(kind, id, stop) __stopped = { kind, id, stop } end,
  }
  GetAchievementInfo = function(id) local a = __achievements[id] if a then return id, a.name, 10, a.completed end end
  GetAchievementNumCriteria = function(id) return __achievements[id] and #__achievements[id].criteria or 0 end
  GetAchievementCriteriaInfo = function(id, i) local c = __achievements[id].criteria[i] return c.text, 0, c.done end
`;
// One watched quest, which leaves room under it for the challenges.
const ONE_QUEST = "__watches = { 90052 }";
it("quest tracker: tracked Legacy challenges under their own heading", () => {
  const addon = loggedIn(TRACK_ENV + ACH_ENV + ONE_QUEST);
  expect(blockTitles(addon), "the quest, then the heading, then each tracked challenge").toEqual(["[12] TEST-ONLY Letter", "Legacy challenges", "TEST-ONLY Legacy Pathfinder", "TEST-ONLY Legacy Done"]);
  expect(tracker(addon).blocks.slice(1), "the criteria as objectives, and a finished challenge reads Complete").toEqual([
    ["Legacy challenges", {}], ["TEST-ONLY Legacy Pathfinder", ["TEST-ONLY Roads 2/3", "TEST-ONLY Bridges 1/1"]], ["TEST-ONLY Legacy Done", ["Complete"]]]);
  const colors = addon.eval("local b = Vanguard_QuestTrackerFrame.blocks return { b[2].title.__textColor, b[3].title.__textColor, b[4].lines[1].text.__textColor }");
  expect([isTok(addon, colors[0], "gold"), isTok(addon, colors[1], "text"), isTok(addon, colors[2], "good")], "the heading in gold, a challenge's title in the text color").toEqual([true, true, true]);
  expect(tracker(addon).count, "the count still counts quests only").toBe("1");
});
// Forever's own tracker drops an achievement you earned: forever Blizzard_ObjectiveTracker/Blizzard_AchievementObjectiveTracker.lua
// (LayoutContents: "if wasEarnedByMe then showAchievement = false"), the same file as Retail's.
it("quest tracker: a Legacy challenge with no criteria shows its description, and one earned by you leaves the tracker (H44-17-2)", () => {
  const addon = loggedIn(TRACK_ENV + ACH_ENV + ONE_QUEST + `
    GetAchievementInfo = function(id) local a = __achievements[id] if a then return id, a.name, 10, a.completed, 1, 1, 1, "TEST-ONLY Do it", 0, "", "", false, id == 7002 end end
    __achievements[7002].completed = false`);
  expect(tracker(addon).blocks.slice(3), "the one earned by this character is gone, as in the game's tracker").toEqual([]);
  addon.eval("__achievements[7002].completed = true GetAchievementInfo = function(id) local a = __achievements[id] if a then return id, a.name, 10, a.completed, 1, 1, 1, '', 0, '', '', false, false end end __tracked = { 7001, 7002 }");
  addon.fire("QUEST_LOG_UPDATE");
  addon.update(0);
  expect(tracker(addon).blocks.slice(3), "completed by someone else on the account (not earned by you): still Complete").toEqual([["TEST-ONLY Legacy Done", ["Complete"]]]);
});
// Shift-click on a tracked achievement or recipe: forever and live Blizzard_ObjectiveTracker/Blizzard_AchievementObjectiveTracker.lua
// and Blizzard_ProfessionsRecipeTracker.lua OnBlockHeaderClick put its link in an open chat box.
it("H61-R1 quest tracker: Shift-click on a tracked challenge links it when a chat box is open; right-click and no chat box do as before", () => {
  const addon = loggedIn(TRACK_ENV + ACH_ENV + ONE_QUEST);
  addon.eval("GetAchievementLink = function(id) return '|Hachievement:' .. id .. '|h[Ach ' .. id .. ']|h' end __wfgWorld.chatBox = 'ChatFrame1EditBox' __wfgWorld.setKeys({ shift = true })");
  addon.eval("local b = Vanguard_QuestTrackerFrame.blocks b[3].__scripts.OnClick(b[3], 'LeftButton')");
  expect(addon.eval("return { __wfgWorld.chatInserts[1], __stopped == nil }"), "the challenge's link is in the chat box").toEqual(["|Hachievement:7001|h[Ach 7001]|h", true]);
  addon.eval("local b = Vanguard_QuestTrackerFrame.blocks b[3].__scripts.OnClick(b[3], 'RightButton')");
  expect(addon.eval("return { #__wfgWorld.chatInserts, __stopped[2] }"), "right-click still stops tracking, and links nothing").toEqual([1, 7001]);
  addon.eval("__stopped = nil __wfgWorld.chatBox = nil local b = Vanguard_QuestTrackerFrame.blocks b[3].__scripts.OnClick(b[3], 'LeftButton')");
  expect(addon.eval("return { #__wfgWorld.chatInserts, #ns.errors }"), "no chat box: nothing linked").toEqual([1, 0]);
});
it("H61-R1 quest tracker: Shift-click on a tracked recipe links it when a chat box is open and opens it when none is", () => {
  const addon = loggedIn(RECIPE_ENV);
  addon.world.addQuest({ questID: 90052, title: "TEST-ONLY Letter", level: 12, watched: true });
  addon.eval("__wfgWorld.trackRecipe(90100)");
  addon.update(0);
  addon.eval("C_TradeSkillUI.GetRecipeLink = function(id) return '|Henchant:' .. id .. '|h[Recipe ' .. id .. ']|h' end __wfgWorld.chatBox = 'ChatFrame1EditBox' __wfgWorld.setKeys({ shift = true })");
  addon.eval("local b = Vanguard_QuestTrackerFrame.blocks b[3].__scripts.OnClick(b[3], 'LeftButton')");
  expect(addon.eval("return { __wfgWorld.chatInserts[1], tostring(__wfgWorld.openedRecipe) }"), "the recipe's link is in the chat box, and the recipe did not open").toEqual(["|Henchant:90100|h[Recipe 90100]|h", "nil"]);
  addon.eval("__wfgWorld.chatBox = nil local b = Vanguard_QuestTrackerFrame.blocks b[3].__scripts.OnClick(b[3], 'LeftButton')");
  expect(addon.eval("return { #__wfgWorld.chatInserts, __wfgWorld.openedRecipe }"), "with no chat box it opens as before").toEqual([1, 90100]);
});
it("quest tracker: right-click stops tracking a challenge; the heading and left-click do nothing", () => {
  const addon = loggedIn(TRACK_ENV + ACH_ENV + ONE_QUEST);
  addon.eval("local b = Vanguard_QuestTrackerFrame.blocks b[2].__scripts.OnClick(b[2], 'RightButton') b[3].__scripts.OnClick(b[3], 'LeftButton')");
  expect(addon.eval("return { __stopped == nil, __opened == nil }"), "the heading ignores clicks; a left-click on a challenge doesn't open a quest").toEqual([true, true]);
  addon.eval("local b = Vanguard_QuestTrackerFrame.blocks b[3].__scripts.OnClick(b[3], 'RightButton')");
  expect(addon.eval("return __stopped"), "right-click stops it, as manual tracking, through the game's own call").toEqual([2, 7001, 2]);
});
it("quest tracker: a heading never shows without a challenge under it, and follows the game's list", () => {
  const addon = loggedIn(TRACK_ENV + ACH_ENV);
  expect([blockTitles(addon), tracker(addon).more], "three quests fill the room: the challenges wait behind +2 more, and no heading shows alone").toEqual([["[8] TEST-ONLY Wolves", "[12] TEST-ONLY Letter", "[3] TEST-ONLY Far"], "+2 more"]);
  addon.eval(ONE_QUEST + "\n__tracked = { 7002 }");
  addon.fire("CONTENT_TRACKING_UPDATE");
  addon.update(0);
  expect(blockTitles(addon).slice(1), "one quest, then one tracked challenge under the heading").toEqual(["Legacy challenges", "TEST-ONLY Legacy Done"]);
  addon.eval("__tracked = {}");
  addon.fire("TRACKED_ACHIEVEMENT_LIST_CHANGED");
  addon.update(0);
  expect(blockTitles(addon), "none tracked: the heading goes").toEqual(["[12] TEST-ONLY Letter"]);
});
it("quest tracker: without the challenge API, nothing is drawn for them", () => {
  const bare = loggedIn(TRACK_ENV + ONE_QUEST);
  expect(blockTitles(bare), "a client without the content tracker shows no heading").toEqual(["[12] TEST-ONLY Letter"]);
  const noInfo = loggedIn(TRACK_ENV + ACH_ENV + ONE_QUEST + "\nGetAchievementInfo = nil");
  expect(blockTitles(noInfo), "without the achievement API, nothing is drawn for them").toEqual(["[12] TEST-ONLY Letter"]);
});
// A timed quest in the world's own log (TEST-ONLY): "Hurry", watched, with `seconds` left on its clock.
const timedQuest = (addon, seconds) => {
  addon.world.addQuest({ questID: 90090, title: "TEST-ONLY Hurry", level: 10, watched: true, objectives: [{ text: "0/1 TEST-ONLY Parcel delivered", finished: false }] });
  addon.eval(`__wfgWorld.setQuestTimer(90090, ${seconds})`);
  addon.update(0);
};
// Whether the tracker's once-a-second countdown redraw is a job on the shared ticker.
const timerTicking = (addon) => addon.eval("return ns.ticker.vgJobs['quest timers'] ~= nil");
it("quest tracker: a timed quest shows its countdown under its title, ticking once a second until the timer is gone, and only while watched", () => {
  const addon = loggedIn();
  timedQuest(addon, 272);
  expect(tracker(addon).blocks[0], "Time left as m:ss above the objectives").toEqual(["[10] TEST-ONLY Hurry", ["Time left 4:32", "TEST-ONLY Parcel delivered 0/1"]]);
  expect([isTok(addon, addon.eval("return Vanguard_QuestTrackerFrame.blocks[1].lines[1].text.__textColor"), "text2"), timerTicking(addon)], "in the objective color; the redraw ticks").toEqual([true, true]);
  addon.advance(2);
  expect(tracker(addon).blocks[0][1][0], "two seconds later").toBe("Time left 4:30");
  addon.eval("__wfgWorld.setQuestTimer(90090, 3725)");
  addon.update(0);
  expect(tracker(addon).blocks[0][1][0], "an hour and more stays minutes and seconds").toBe("Time left 62:05");
  addon.eval("__wfgWorld.setQuestTimer(90090, nil)");
  addon.update(0);
  expect([tracker(addon).blocks[0][1], timerTicking(addon)], "the timer gone: the line and the ticking go").toEqual([["TEST-ONLY Parcel delivered 0/1"], false]);
  addon.eval("ns.GetModule('QuestTracker').settings.autoTrack = false");
  addon.world.addQuest({ questID: 90091, title: "TEST-ONLY Dawdle", level: 10, watched: false, objectives: [{ text: "0/1 TEST-ONLY Note read", finished: false }] });
  addon.eval("__wfgWorld.setQuestTimer(90091, 500)");
  addon.update(0);
  expect([blockTitles(addon), timerTicking(addon)], "a timed quest you don't watch: not drawn, and nothing ticks for it").toEqual([["[10] TEST-ONLY Hurry"], false]);
});
it("H75-q-1: a folded tracker ticks no countdown, and opened again it ticks", () => {
  const addon = loggedIn();
  timedQuest(addon, 272);
  expect(timerTicking(addon), "open: ticking").toBe(true);
  addon.click("Vanguard_QuestTrackerFrame.header");
  expect(timerTicking(addon), "folded: no countdown on screen, no tick").toBe(false);
  addon.click("Vanguard_QuestTrackerFrame.header");
  expect([timerTicking(addon), tracker(addon).blocks[0][1][0]], "opened: ticking, the countdown drawn").toEqual([true, "Time left 4:32"]);
});
it("quest tracker: a timer the client hides shows nothing, a client without timers shows nothing, and neither errors", () => {
  const addon = loggedIn();
  timedQuest(addon, "__wfgWorld.secret(90)");
  expect([tracker(addon).blocks[0][1], timerTicking(addon)], "a secret timer: no line, no ticking").toEqual([["TEST-ONLY Parcel delivered 0/1"], false]);
  const bare = loggedIn("C_QuestLog.GetQuestTimers = nil");
  timedQuest(bare, 272);
  expect([tracker(bare).blocks[0][1], timerTicking(bare)], "no timer API: the quest as usual").toEqual([["TEST-ONLY Parcel delivered 0/1"], false]);
});
// TEST-ONLY tracked recipes in the world: a bandage from two Linen Cloth (the world names it) and a thread the
// client hasn't named yet, with a finishing reagent, a slot without reagents and a hidden slot to skip; a
// recipe without a name and one whose name is hidden; one Linen Cloth in the bags.
const RECIPE_ENV = `
  __wfgWorld.recipes[90100] = { recipeID = 90100, name = "TEST-ONLY Linen Bandage", outputItemID = 90101, quantityMin = 1, quantityMax = 1,
    reagentSlotSchematics = { { reagents = { { itemID = 2589 } }, quantityRequired = 2, reagentType = 1 }, { reagents = { { itemID = 90102 } }, quantityRequired = 1, reagentType = 1 },
      { reagents = { { itemID = 159 } }, quantityRequired = 1, reagentType = 2 }, { quantityRequired = 1, reagentType = 1 }, __wfgWorld.secret(1) } }
  __wfgWorld.recipes[90103] = { recipeID = 90103 }
  __wfgWorld.recipes[90104] = { recipeID = 90104, name = __wfgWorld.secret("hidden") }
  __wfgWorld.bags[1][1] = { itemID = 2589, count = 1 }
`;
it("quest tracker: recipes you track sit under a Recipes heading with their reagents, follow the bags, and go when untracked", () => {
  const addon = loggedIn(RECIPE_ENV);
  addon.world.addQuest({ questID: 90052, title: "TEST-ONLY Letter", level: 12, watched: true });
  addon.eval("__wfgWorld.trackRecipe(90100) __wfgWorld.trackRecipe(90103) __wfgWorld.trackRecipe(90104) __wfgWorld.trackedRecipes[#__wfgWorld.trackedRecipes + 1] = __wfgWorld.secret(7)");
  addon.update(0);
  expect(tracker(addon).blocks, "the quest, the heading, then the named recipe with the reagent the client names").toEqual([
    ["[12] TEST-ONLY Letter", {}], ["Recipes", {}], ["TEST-ONLY Linen Bandage", ["Linen Cloth 1/2"]]]);
  const colors = addon.eval("local b = Vanguard_QuestTrackerFrame.blocks return { b[2].title.__textColor, b[3].title.__textColor, b[3].lines[1].text.__textColor }");
  expect([isTok(addon, colors[0], "gold"), isTok(addon, colors[1], "text"), isTok(addon, colors[2], "text2")], "the heading in gold, the recipe's name in the text color, a short reagent in gray").toEqual([true, true, true]);
  addon.eval("__wfgWorld.items[90102] = { name = 'TEST-ONLY Thread', icon = 'TEST-ONLY-ICON', quality = 1 } __wfgWorld.bags[1][2] = { itemID = 2589, count = 1 }");
  addon.fire("GET_ITEM_INFO_RECEIVED", 90102, true);
  addon.update(0);
  expect(tracker(addon).blocks[2][1], "the thread's name arrives: its line joins; the bags are read again").toEqual(["Linen Cloth 2/2", "TEST-ONLY Thread 0/1"]);
  expect(isTok(addon, addon.eval("return Vanguard_QuestTrackerFrame.blocks[3].lines[1].text.__textColor"), "muted"), "a reagent you have enough of is done: faded, as a done objective").toBe(true);
  addon.eval("__wfgWorld.bags[1][3] = { itemID = 90102, count = 1 }");
  addon.fire("BAG_UPDATE_DELAYED");
  addon.update(0);
  expect(tracker(addon).blocks[2][1], "a bag change redraws the counts").toEqual(["Linen Cloth 2/2", "TEST-ONLY Thread 1/1"]);
  addon.eval("local b = Vanguard_QuestTrackerFrame.blocks b[2].__scripts.OnClick(b[2], 'LeftButton') b[3].__scripts.OnClick(b[3], 'LeftButton')");
  expect(addon.eval("return __wfgWorld.openedRecipe"), "the heading ignores clicks; left-click opens the recipe through the game's call").toBe(90100);
  addon.eval("local b = Vanguard_QuestTrackerFrame.blocks b[3].__scripts.OnClick(b[3], 'RightButton')");
  addon.update(0);
  expect(blockTitles(addon), "right-click stops tracking it, through the game's call, and the heading goes with the last recipe").toEqual(["[12] TEST-ONLY Letter"]);
  const bare = loggedIn(RECIPE_ENV + "\nC_TradeSkillUI.GetRecipesTracked = nil");
  bare.world.addQuest({ questID: 90052, title: "TEST-ONLY Letter", level: 12, watched: true });
  bare.eval("__wfgWorld.trackedRecipes = { 90100 }");
  bare.fire("TRACKED_RECIPE_UPDATE", 90100, true);
  bare.update(0);
  expect(blockTitles(bare), "a client without recipe tracking: no heading, no error").toEqual(["[12] TEST-ONLY Letter"]);
});
// GET_ITEM_INFO_RECEIVED(itemID, success): forever Blizzard_APIDocumentationGenerated/ItemDocumentation.lua:1815-1820.
it("H50-64 quest tracker: a reagent whose data fails to load is not asked for again on every failure", () => {
  const addon = loggedIn(RECIPE_ENV);
  addon.world.addQuest({ questID: 90052, title: "TEST-ONLY Letter", level: 12, watched: true });
  addon.eval("__asked = 0 C_Item.RequestLoadItemDataByID = function(id) if id == 90102 then __asked = __asked + 1 end end __wfgWorld.trackRecipe(90100)");
  addon.update(0.5);
  addon.update(0.5);
  const settled = addon.eval("return __asked");
  for (let i = 0; i < 5; i++) addon.fire("GET_ITEM_INFO_RECEIVED", 90102, false);
  addon.update(0.5);
  expect(addon.eval("return __asked"), "five failed loads redraw nothing and ask nothing").toBe(settled);
  addon.eval("__wfgWorld.items[90102] = { name = 'TEST-ONLY Thread', icon = 'TEST-ONLY-ICON', quality = 1 }");
  addon.fire("BAG_UPDATE_DELAYED");
  addon.fire("GET_ITEM_INFO_RECEIVED", 90102, true);
  addon.update(0.5);
  expect(tracker(addon).blocks[2][1], "a later successful load still draws the line").toEqual(["Linen Cloth 1/2", "TEST-ONLY Thread 0/1"]);
});
it("quest tracker: switched off, a timed quest and a tracked recipe draw nothing", () => {
  const off = loggedIn(RECIPE_ENV, { savedVariables: "VanguardDB.profiles = { Default = { QuestTracker = { own = false } } }" });
  timedQuest(off, 272);
  off.eval("__wfgWorld.trackRecipe(90100)");
  off.update(0);
  expect([off.eval("return Vanguard_QuestTrackerFrame == nil"), timerTicking(off)], "no tracker, no ticking").toEqual([true, false]);
});
// TEST-ONLY quest item extras: the game's cooldown and range answers by log index (__cd, __range), and the tooltip call.
const ITEM_ENV = `
  __cd, __range = {}, {}
  GetQuestLogSpecialItemCooldown = function(i) local c = __cd[i] if c then return c[1], c[2], 1 end return 0, 0, 1 end
  IsQuestLogSpecialItemInRange = function(i) return __range[i] end
  GameTooltip.SetOwner = function(self, owner) self.__owner = owner end
  GameTooltip.SetQuestLogSpecialItem = function(self, i) self.__special = i end
`;
// Each item button: the quest it is for, whether it shows, and the title of the block it sits beside ("none" when none).
const questItems = (addon) => addon.eval(`local out, f = {}, Vanguard_QuestTrackerFrame
  local function beside(b) for i = 1, f.blocks.used do if __besideBlock(b, f.blocks[i]) then return f.blocks[i].title:GetText() end end return "none" end
  for i, b in ipairs(ns.GetModule("QuestTracker").items) do
    out[i] = { b.questID or false, b:IsShown(), b:IsShown() and beside(b) or false }
  end
  return out`);
// The tracker's block titles, top to bottom.
const blockTitles = (addon) => tracker(addon).blocks.map((b) => b[0]);
it("quest tracker: a ready quest keeps its item button only when the game keeps showing the item", () => {
  const addon = loggedIn(TRACK_ENV);
  addon.eval("__quests[90051].ready = true");
  addon.fire("QUEST_LOG_UPDATE");
  addon.update(0);
  expect(questItems(addon)[0][1], "the game shows the item on a ready quest: the button stays").toBe(true);
  addon.eval("__quests[90051].goneWhenReady = true");
  addon.fire("QUEST_LOG_UPDATE");
  addon.update(0);
  expect(questItems(addon)[0][1], "the game hides it once the quest is ready: so does the tracker").toBe(false);
  addon.eval("__quests[90051].ready = false");
  addon.fire("QUEST_LOG_UPDATE");
  addon.update(0);
  expect(questItems(addon)[0][1], "not ready yet: the item is back").toBe(true);
});
it("quest tracker: with a quest addon loaded, its tracker shows instead unless Vanguard's is picked", () => {
  const QUESTIE = 'C_AddOns.IsAddOnLoaded = function(name) return name == "Vanguard" or name == "Questie" end\n';
  const questie = loggedIn(QUESTIE + TRACK_ENV);
  expect([questie.eval("return Vanguard_QuestTrackerFrame == nil"), questie.eval("return ns.GetModule('MenuStrip').OwnTracker()")], "the quest addon's tracker has the job: Vanguard's isn't built, and the game's isn't hidden").toEqual([true, false]);
  const ours = loggedIn(QUESTIE + TRACK_ENV, { savedVariables: "VanguardDB.profiles = { Default = { QuestTracker = { withQuestie = 'vanguard' } } }" });
  expect([tracker(ours).shown, ours.eval("return ns.GetModule('MenuStrip').OwnTracker()")], "Vanguard's picked: it shows as usual").toEqual([true, true]);
  const without = loggedIn(TRACK_ENV);
  expect(tracker(without).shown, "no quest addon: Vanguard's shows").toBe(true);
});
it("quest tracker: an item button sits at its block's spot on the screen, not anchored to the block", () => {
  const addon = loggedIn(TRACK_ENV);
  addon.eval("local b = Vanguard_QuestTrackerFrame.blocks[1] b.__left, b.__bottom = 100, 500 ns.MoverChanged('questtracker')");
  expect(addon.eval("local p, b = Vanguard_QuestItem1.__points.TOPRIGHT, Vanguard_QuestTrackerFrame.blocks[1] return { p.rel == UIParent, p.relPoint, p.x, p.y == b:GetTop(), Vanguard_QuestItem1:IsShown() }"),
    "a mover placement re-places it: left of the block clear of its accent edge (1 + 2 + the tight gap, H66-f-10), level with its top").toEqual([true, "BOTTOMLEFT", 93, true, true]);
  addon.eval("local b = Vanguard_QuestTrackerFrame.blocks[1] b.__left = 200 ns.MoverChanged('questbar')");
  expect(addon.eval("return Vanguard_QuestItem1.__points.TOPRIGHT.x"), "another mover leaves it be").toBe(93);
  addon.eval("local b = Vanguard_QuestTrackerFrame.blocks[1] b.__left = 300 ns.PlaceMover('questtracker')");
  addon.update(0);
  expect(addon.eval("return Vanguard_QuestItem1.__points.TOPRIGHT.x"), "the tracker's spot moved some other way (a linked frame): it follows a frame later").toBe(293);
  addon.eval("Vanguard_QuestTrackerFrame.blocks[1].__left = 400");
  addon.fire("UI_SCALE_CHANGED");
  addon.update(0);
  expect(addon.eval("return Vanguard_QuestItem1.__points.TOPRIGHT.x"), "and after the screen's scale changes").toBe(393);
  addon.eval("local b = Vanguard_QuestTrackerFrame.blocks[1] b.__left = nil b.__bottom = nil __left = b.GetLeft b.GetLeft = function(self) __misses = (__misses or 0) + 1 if __misses == 1 then return nil end return __left(self) end ns.GetModule('QuestTracker').PlaceItems()");
  expect(addon.eval("return Vanguard_QuestItem1:IsShown()"), "a block with no spot yet: the button stays hidden").toBe(false);
  addon.update(0);
  expect(addon.eval("return { Vanguard_QuestItem1:IsShown(), __besideBlock(Vanguard_QuestItem1, Vanguard_QuestTrackerFrame.blocks[1]) }"), "and is placed a frame later").toEqual([true, true]);
  addon.eval("__misses = 0 Vanguard_QuestTrackerFrame.blocks[1].GetLeft = function() __misses = __misses + 1 end ns.GetModule('QuestTracker').PlaceItems()");
  addon.update(0);
  addon.update(0);
  expect(addon.eval("return { Vanguard_QuestItem1:IsShown(), __misses }"), "a block that never gets a spot is tried once more, not every frame").toEqual([false, 2]);
});
it("quest tracker: each quest keeps its own item button; in combat counts update and the items wait", () => {
  const addon = loggedIn(TRACK_ENV);
  addon.eval("__quests[90054] = { index = 4, title = 'TEST-ONLY Boar', level = 9, dist = 50, item = 'item:90062', objectives = {} } __watches[4] = 90054");
  addon.fire("QUEST_WATCH_LIST_CHANGED");
  addon.update(0);
  expect(questItems(addon), "the wolves' item and the boar's, each beside its quest").toEqual([[90051, true, "[8] TEST-ONLY Wolves"], [90054, true, "[9] TEST-ONLY Boar"]]);
  addon.eval("__watches = { 90052, 90053, 90054 }");
  addon.fire("QUEST_WATCH_LIST_CHANGED");
  addon.update(0);
  expect(questItems(addon), "the wolves go: their button is free, and the boar keeps its own, beside its block").toEqual([[false, false, false], [90054, true, "[9] TEST-ONLY Boar"]]);
  addon.eval("__watches = { 90052, 90053, 90054, 90051 }");
  addon.fire("QUEST_WATCH_LIST_CHANGED");
  addon.update(0);
  expect(questItems(addon), "the wolves back: they take the free button, the boar keeps its own").toEqual([[90051, true, "[8] TEST-ONLY Wolves"], [90054, true, "[9] TEST-ONLY Boar"]]);
  expect(blockTitles(addon), "the blocks as watched").toEqual(["[12] TEST-ONLY Letter", "[3] TEST-ONLY Far", "[9] TEST-ONLY Boar", "[8] TEST-ONLY Wolves"]);
  setCombat(addon, true);
  const waiting = addon.eval("return ns.QueuedCount()");
  addon.eval("__rels = { ns.GetModule('QuestTracker').items[1].__points.TOPRIGHT.y, ns.GetModule('QuestTracker').items[2].__points.TOPRIGHT.y }");
  addon.eval("__watches = { 90053, 90054, 90051 } __quests[90051].objectives[1].text = '5/8 TEST-ONLY Wolves slain'");
  addon.fire("QUEST_WATCH_LIST_CHANGED");
  for (let i = 0; i < 5; i++) addon.fire("QUEST_LOG_UPDATE");
  addon.update(0);
  expect([blockTitles(addon), tracker(addon).blocks[2][1][0]], "in combat the tracker redraws: the letter is gone and the wolves' count is up").toEqual([["[3] TEST-ONLY Far", "[9] TEST-ONLY Boar", "[8] TEST-ONLY Wolves"], "TEST-ONLY Wolves slain 5/8"]);
  const anchors = "local items = ns.GetModule('QuestTracker').items return { items[1].__points.TOPRIGHT.y == __rels[1], items[2].__points.TOPRIGHT.y == __rels[2], ns.QueuedCount() }";
  expect(addon.eval(anchors).map((v, k) => (k === 2 ? v - waiting : v)), "the item buttons keep their anchors, and one placement waits").toEqual([true, true, 1]);
  setCombat(addon, false);
  expect([addon.eval(anchors).slice(0, 2), questItems(addon)], "after combat they move beside the right blocks").toEqual([
    [false, false], [[90051, true, "[8] TEST-ONLY Wolves"], [90054, true, "[9] TEST-ONLY Boar"]]]);
});
it("quest tracker: an item shows its cooldown and range, and the game's tooltip", () => {
  const addon = loggedIn(TRACK_ENV + ITEM_ENV);
  // The first item button's cooldown (start, duration), or nil when none runs.
  const cooldown = () => addon.eval("return Vanguard_QuestItem1.cooldown.__cooldown");
  expect(cooldown(), "no cooldown running: nothing drawn").toBeFalsy();
  addon.eval("__cd[1] = { 500, 30 }");
  addon.fire("BAG_UPDATE_COOLDOWN");
  expect(cooldown(), "the game's cooldown for the quest item's log index").toEqual([500, 30]);
  addon.eval("__cd[1] = { 0, 0 }");
  addon.fire("BAG_UPDATE_COOLDOWN");
  expect(cooldown(), "over: cleared").toBeFalsy();
  addon.eval("__cd[1] = { { __secret = true }, { __secret = true } }");
  addon.fire("BAG_UPDATE_COOLDOWN");
  expect(cooldown(), "hidden numbers clear the swipe, never reach SetCooldown").toBeFalsy();
  setCombat(addon, true);
  addon.eval("__cd[1] = { 600, 10 }");
  addon.fire("BAG_UPDATE_COOLDOWN");
  expect(cooldown(), "the cooldown follows in combat too").toEqual([600, 10]);
  setCombat(addon, false);
  addon.eval("GetQuestLogSpecialItemCooldown = nil");
  addon.fire("BAG_UPDATE_COOLDOWN");
  expect(cooldown(), "a client without the call: cleared").toBeFalsy();
  // Whether the item's icon is tinted as out of range.
  const red = () => isTok(addon, addon.eval("return Vanguard_QuestItem1.icon.__vertexColor"), "outOfRange");
  addon.update(0.01);
  expect(red(), "a fresh item is not tinted").toBe(false);
  addon.eval("__range[1] = 0 __rangeCalls = 0 local inRange = IsQuestLogSpecialItemInRange IsQuestLogSpecialItemInRange = function(i) __rangeCalls = __rangeCalls + 1 return inRange(i) end");
  for (let i = 0; i < 60; i++) addon.update(1 / 60);
  expect(addon.eval("return __rangeCalls"), "over a second of frames the range is checked four times, not every frame").toBeLessThanOrEqual(5);
  expect(red(), "out of range (0): the icon goes red").toBe(true);
  addon.eval("__range[1] = 1");
  addon.update(0.3);
  expect(red(), "back in range (1): normal").toBe(false);
  addon.eval("__range[1] = { __secret = true }");
  addon.update(0.3);
  expect(red(), "a hidden answer is never taken as out of range").toBe(false);
  addon.eval("local b = Vanguard_QuestItem1 b.__scripts.OnEnter(b)");
  expect(addon.eval("return { GameTooltip.__special, GameTooltip.__owner == Vanguard_QuestItem1, GameTooltip:IsShown() }"), "hovering shows the game's tooltip for the quest item's log index").toEqual([1, true, true]);
  addon.eval("local b = Vanguard_QuestItem1 b.__scripts.OnLeave(b)");
  expect(addon.eval("return GameTooltip:IsShown()"), "and leaving hides it").toBe(false);
  addon.eval("GameTooltip.__special = nil Vanguard_QuestItem1.questID = 90099 Vanguard_QuestItem1.__scripts.OnEnter(Vanguard_QuestItem1)");
  expect(addon.eval("return GameTooltip.__special"), "an item whose quest has left the log shows no tooltip").toBeFalsy();
  addon.eval("Vanguard_QuestItem1.questID = 90051 GameTooltip.SetQuestLogSpecialItem = nil Vanguard_QuestItem1.__scripts.OnEnter(Vanguard_QuestItem1)");
  expect(addon.eval("return GameTooltip.__special"), "a client without the tooltip call shows none").toBeFalsy();
});
it("quest tracker: a first quest taller than the compact room is drawn, its lines cut at the room, and the block ends inside it (P9-6)", () => {
  const addon = loggedIn(TRACK_ENV);
  const nine = Array.from({ length: 9 }, (_, i) => `{ text = "0/1 TEST-ONLY Goal ${i + 1}", finished = false }`).join(", ");
  addon.eval(`__watches = { 90051 } __quests[90051].objectives = { ${nine} } __quests[90051].xp = nil`);
  addon.fire("QUEST_WATCH_LIST_CHANGED");
  addon.update(0);
  const t = tracker(addon);
  expect([t.blocks.length, t.blocks[0][1].length, t.more], "the quest shows with the lines that fit, not just \"+1 more\"").toEqual([1, 8, false]);
  const edge = addon.eval("local f = Vanguard_QuestTrackerFrame local b = f.blocks[1] return { b:GetHeight() <= f.body:GetHeight(), b:GetBottom() >= f.body:GetBottom() }");
  expect(edge, "the cut block stays inside the tracker's body").toEqual([true, true]);
  addon.eval(`__watches = { 90051, 90052 }`);
  addon.fire("QUEST_WATCH_LIST_CHANGED");
  addon.update(0);
  expect([tracker(addon).blocks.length, tracker(addon).more], "a second quest still waits behind \"+1 more\"").toEqual([1, "+1 more"]);
});
it("quest tracker: nearest first, collapsing, too many quests, and switched off", () => {
  const addon = loggedIn(UNITS_ENV + TRACK_ENV, { savedVariables: "VanguardDB.profiles = { Default = { QuestTracker = { order = 'nearest' } } }" });
  addon.eval("__wfgStub.advance(1.25)");
  expect(tracker(addon).blocks.map((b) => b[0]), "nearest first; a distance the client hides goes last").toEqual(["[12] TEST-ONLY Letter", "[8] TEST-ONLY Wolves", "[3] TEST-ONLY Far"]);
  // Whether the once-a-second nearest-first sort is on.
  const sorting = () => addon.eval("return ns.ticker.vgJobs['quest tracker sort'] ~= nil");
  expect(sorting(), "nearest first sorts once a second").toBe(true);
  addon.click("Vanguard_QuestTrackerFrame.header");
  expect([Object.keys(tracker(addon).blocks).length, addon.eval("return Vanguard_QuestTrackerFrame.body:IsShown()"), addon.eval("return Vanguard_QuestTrackerFrame.header.chevron.__texture:match('Right') ~= nil")], "collapsed by the header's chevron: just the header").toEqual([0, false, true]);
  expect(sorting(), "H75-q-1: folded, nothing is sorted").toBe(false);
  addon.click("Vanguard_QuestTrackerFrame.header");
  expect(sorting(), "open again: sorting again").toBe(true);
  expect([addon.eval("return Vanguard_QuestTrackerFrame.body:IsShown()"), addon.eval("return Vanguard_QuestTrackerFrame.header.chevron.__texture:match('Down') ~= nil")], "and open again").toEqual([true, true]);
  addon.eval(`for i = 1, 6 do local id = 90070 + i __quests[id] = { index = 10 + i, title = "TEST-ONLY Many " .. i, level = 5, dist = i, objectives = { { text = "a" }, { text = "b" }, { text = "c" } } } __watches[#__watches + 1] = id end`);
  addon.fire("QUEST_WATCH_LIST_CHANGED");
  addon.update(0);
  const t = tracker(addon);
  expect([t.count, t.more], "more than fit: the rest are counted").toEqual(["9", `+${9 - t.blocks.length} more`]);
  addon.eval("local b = Vanguard_QuestTrackerFrame.moreBtn b.__scripts.OnClick(b)");
  const open = tracker(addon);
  expect([open.blocks.length, open.more], "clicking the count shows them all, with a way back").toEqual([9, "Show fewer"]);
  expect(addon.eval("return VanguardDB.profiles.Default.QuestTracker.expanded"), "and the profile keeps that choice past a reload").toBe(true);
  addon.eval(`for i = 7, 9 do local id = 90070 + i __quests[id] = { index = 10 + i, title = "TEST-ONLY Many " .. i, level = 5, dist = i, objectives = {} } __watches[#__watches + 1] = id end`);
  addon.fire("QUEST_WATCH_LIST_CHANGED");
  addon.update(0);
  const capped = tracker(addon);
  expect([capped.count, capped.blocks.length, capped.more], "all shown stops at ten quests, counting the rest").toEqual(["12", 10, "Show fewer  ·  +2 more"]);
  addon.eval("for _ = 1, 3 do table.remove(__watches) end");
  addon.fire("QUEST_WATCH_LIST_CHANGED");
  addon.update(0);
  addon.eval("local b = Vanguard_QuestTrackerFrame.moreBtn b.__scripts.OnClick(b)");
  expect(tracker(addon).more, "and clicking again folds them").toEqual(`+${9 - t.blocks.length} more`);
  addon.eval("__watches = {}");
  addon.fire("QUEST_WATCH_LIST_CHANGED");
  addon.update(0);
  expect(tracker(addon).shown, "nothing watched, nothing shown").toBe(false);
  const kept = loggedIn(UNITS_ENV + TRACK_ENV, { savedVariables: "VanguardDB.profiles = { Default = { QuestTracker = { expanded = true } } }" });
  kept.update(0);
  expect(tracker(kept).blocks.length, "a profile that kept Show all logs in with every watched quest shown").toBe(3);
  const own = loggedIn(TRACK_ENV, { savedVariables: "VanguardDB.profiles = { Default = { MenuStrip = { tracker = false } } }" });
  expect(own.eval("return { Vanguard_QuestTrackerFrame:GetParent():GetName(), (ns.MoverPoint('questtracker')) }"), "with the menu strip's spot off, it makes its own").toEqual(["Vanguard_QuestTracker", "TOPRIGHT"]);
  const off = loggedIn(TRACK_ENV, { savedVariables: "VanguardDB.profiles = { Default = { QuestTracker = { own = false } } }" });
  expect(off.eval("return { Vanguard_QuestTrackerFrame == nil, ObjectiveTrackerFrame:IsShown() }"), "switched off: the game's tracker").toEqual([true, true]);
});
it("quest tracker: a long quest title stays on one line, so it can't draw over the first objective", () => {
  const addon = loggedIn(UNITS_ENV + TRACK_ENV);
  addon.eval(`__quests[90051].title = "TEST-ONLY The Search for the Lost Dwarven Archaeologist and All of His Companions" ns.GetModule("QuestTracker").Refresh()`);
  addon.update(0);
  expect(addon.eval("local f = Vanguard_QuestTrackerFrame return f.blocks[1].title:CanWordWrap()"), "the title ends in an ellipsis instead of wrapping").toBe(false);
});
it("quest tracker: expanded on a short screen, the list stops above the screen's bottom and Show fewer stays on it", () => {
  const addon = loggedIn(UNITS_ENV + TRACK_ENV + "__wfgStub.setScreen(835, 668)", { savedVariables: "VanguardDB.profiles = { Default = { QuestTracker = { expanded = true } } }" });
  addon.eval(`for i = 1, 9 do local id = 90070 + i __quests[id] = { index = 10 + i, title = "TEST-ONLY Many " .. i, level = 5, dist = i, objectives = { { text = "a" }, { text = "b" }, { text = "c" } } } __watches[#__watches + 1] = id end`);
  addon.fire("QUEST_WATCH_LIST_CHANGED");
  addon.update(0);
  const t = tracker(addon);
  expect(t.blocks.length, "fewer than all nine fit under the spot").toBeLessThan(9);
  expect(t.more, "with the way back").toMatch(/^Show fewer/);
  expect(addon.frame("Vanguard_QuestTrackerFrame.moreBtn").rect.bottom, "the Show fewer button is on the screen").toBeGreaterThanOrEqual(0);
});
it("quest tracker: expanded, the list stops above the menu strip (the bags and micro menu) and Show fewer is not under it", () => {
  const manyQuests = `for i = 1, 20 do local id = 90070 + i __quests[id] = { index = 10 + i, title = "TEST-ONLY Many " .. i, level = 5, dist = i, objectives = { { text = "a" }, { text = "b" } } } __watches[#__watches + 1] = id end`;
  const addon = strips(UNITS_ENV + TRACK_ENV + "__wfgStub.setScreen(1365, 768)", { savedVariables: "VanguardDB.profiles = { Default = { QuestTracker = { expanded = true } } }" });
  addon.eval(manyQuests);
  addon.fire("QUEST_WATCH_LIST_CHANGED");
  addon.update(0);
  const strip = addon.frame("Vanguard_MenuStrip").rect;
  const more = addon.frame("Vanguard_QuestTrackerFrame.moreBtn").rect;
  expect(more.bottom, "the Show fewer button is above the strip's top").toBeGreaterThanOrEqual(strip.top);
  expect(tracker(addon).more, "with some quests still shown and the way back").toMatch(/^Show fewer/);
  expect(addon.eval("local QT = ns.GetModule('QuestTracker') Vanguard_MenuStrip:Hide() QT.Refresh() return Vanguard_QuestTrackerFrame.moreBtn:GetBottom()"), "with the strip hidden the stack is allowed to run lower").toBeLessThan(more.bottom);
});
// H47-15-2 and H47-15-102: the expanded tracker's floor ignores a frame above it and keeps clear of the target-of-target frame.
const EXPANDED_FLOOR = `for i = 1, 20 do local id = 90070 + i __quests[id] = { index = 10 + i, title = "TEST-ONLY Many " .. i, level = 5, dist = i, objectives = { { text = "a" }, { text = "b" } } } __watches[#__watches + 1] = id end`;
// A tracker expanded on a 1365 x 768 canvas with 20 watched quests and the target-of-target frame at its default spot.
const expandedAt1365 = () => {
  const addon = strips(UNITS_ENV + TRACK_ENV + "__wfgStub.setScreen(1365, 768)", { savedVariables: "VanguardDB = { profiles = { Default = { modules = { RaidFrames = false }, QuestTracker = { expanded = true } } } }" });
  // The target-of-target frame at its default spot (UnitFrames' LAYOUT: 120 x 24, BOTTOM +426, +196), hidden as with no target.
  addon.eval(`local t = CreateFrame("Frame", "Vanguard_targettarget", UIParent) t:SetSize(120, 24) t:SetPoint("BOTTOM", UIParent, "BOTTOM", 426, 196) t:Hide()`);
  addon.eval(EXPANDED_FLOOR);
  addon.fire("QUEST_WATCH_LIST_CHANGED");
  addon.update(0);
  return addon;
};
it("H47-15-2 quest tracker: a menu strip moved above the tracker is no floor for it", () => {
  const addon = expandedAt1365();
  const before = tracker(addon).blocks.length;
  addon.eval(`local m = Vanguard_MenuStrip m:ClearAllPoints() m:SetPoint("TOPRIGHT", UIParent, "TOPRIGHT", -16, -4) ns.GetModule("QuestTracker").Refresh()`);
  addon.update(0);
  expect([addon.eval("return Vanguard_MenuStrip:GetBottom() > Vanguard_QuestTrackerFrame.body:GetTop()"), tracker(addon).blocks.length >= before], "the strip sits above the tracker's body").toEqual([true, true]);
  expect(before, "more than one quest is shown").toBeGreaterThan(1);
});
it("H47-15-102 quest tracker: expanded, the stack stops above the target-of-target frame at 1365 wide", () => {
  const addon = expandedAt1365();
  const gap = addon.eval(`local f = Vanguard_QuestTrackerFrame return { f.moreBtn:GetBottom(), Vanguard_targettarget:GetTop(), f.blocks[f.blocks.used]:GetBottom(), Vanguard_targettarget:GetLeft() < f:GetRight() and Vanguard_targettarget:GetRight() > f:GetLeft() }`);
  expect(gap[3], "the target-of-target frame is under the tracker's columns here").toBe(true);
  expect([gap[0] >= gap[1], gap[2] >= gap[1]], "the last quest and Show fewer both end above its top, hidden or not").toEqual([true, true]);
});
it("quest tracker: the Quests header is a collapsible section header with the count after it and the brass rule under it; \"+n more\" is a status line", () => {
  const addon = loggedIn(TRACK_ENV);
  const tight = layout(addon)[4];
  const small = addon.eval("return ns.Theme.RoleSize('small')");
  const header = addon.frame("Vanguard_QuestTrackerFrame.header.text"), count = addon.frame("Vanguard_QuestTrackerFrame.header.count");
  expect([header.text, header.font.size, isTok(addon, header.textColor, "muted")], "QUESTS in small muted capitals (it was a 13 px heading)").toEqual(["QUESTS", small, true]);
  expect([count.text, count.font.size, isTok(addon, count.textColor, "text2")], "the count after it in small text2").toEqual(["3", small, true]);
  const place = addon.eval(`local f = Vanguard_QuestTrackerFrame local h = f.header
    return { h:GetHeight(), h:GetWidth(), f.count == h.count, h.collapsed, h.chevron.__texture:match("%a+$"), h.chevron:GetWidth(), f.toggle == nil,
      f.count:GetLeft() - h.text:GetRight(), h.text:GetLeft() - h.chevron:GetRight(), f:GetTop() - h:GetTop() }`);
  expect(place, "an 18 px band as wide as the tracker, the 12 px chevron (open: Down) first, the text T.SPACE.tight after it, the count T.SPACE.tight after the text; the old arrow button is gone").toEqual([18, 260, true, false, "Down", 12, true, tight, tight, 0]);
  const rule = addon.eval(`local f = Vanguard_QuestTrackerFrame local r = f.rule
    return { r:GetHeight() == ns.Theme.Pixel(f), f:GetTop() - r:GetTop(), r:GetLeft() == f:GetLeft(), r:GetRight() == f:GetRight() }`);
  expect(rule, "the brass rule stays under the header (QT.HEADER less T.SPACE.tight down, a pixel thick, the tracker's width): the tracker has no panel to carry a divider").toEqual([true, 18, true, true]);
  expect(isTok(addon, addon.eval("return Vanguard_QuestTrackerFrame.rule.__vertexColor"), "accent"), "in the accent").toBe(true);
  addon.eval("ns.Theme.SetAccent(0.1, 0.2, 0.3)");
  expect(addon.eval("return Vanguard_QuestTrackerFrame.rule.__vertexColor[3]"), "and it follows an accent change").toBe(0.3);
  addon.click("Vanguard_QuestTrackerFrame.header");
  expect(addon.eval("local h = Vanguard_QuestTrackerFrame.header return { h.collapsed, h.chevron.__texture:match('%a+$'), ns.GetModule('QuestTracker').collapsed }"), "a click on the header folds the tracker and turns the chevron").toEqual([true, "Right", true]);
  addon.click("Vanguard_QuestTrackerFrame.header");
  addon.eval(`for i = 1, 6 do local id = 90070 + i __quests[id] = { index = 10 + i, title = "TEST-ONLY Many " .. i, level = 5, dist = i, objectives = { { text = "a" }, { text = "b" }, { text = "c" } } } __watches[#__watches + 1] = id end`);
  addon.fire("QUEST_WATCH_LIST_CHANGED");
  addon.update(0);
  const more = addon.frame("Vanguard_QuestTrackerFrame.more");
  expect([more.visible, /^\+\d+ more$/.test(more.text), more.font.size, isTok(addon, more.textColor, "text2")], "the \"+n more\" line is a status line: small text2").toEqual([true, true, small, true]);
});
// TEST-ONLY quest log: two zones (the wolves and the letter in one, the far quest in the other),
// a hidden entry; the wolves are watched and give boots (a choice) and bread.
const QLOG_ENV = `
  UISpecialFrames = {}
  __quests[90051].index, __quests[90052].index, __quests[90053].index = 2, 3, 5
  __log = { { isHeader = true, title = "TEST-ONLY Vale" }, { questID = 90051 }, { questID = 90052 }, { isHeader = true, title = "TEST-ONLY Hills" }, { questID = 90053 }, { questID = 90054, isHidden = true } }
  C_QuestLog.GetNumQuestLogEntries = function() return #__log end
  C_QuestLog.GetInfo = function(i) local e = __log[i] local q = e and e.questID and __quests[e.questID]
    if q then return { questID = e.questID, title = q.title, level = q.level } end return e end
  __watches, __group, __overrides, __owners = { 90051 }, false, {}, {}
  C_QuestLog.SetSelectedQuest = function(id) __selected = id end
  C_QuestLog.GetQuestWatchType = function() return 0 end
  C_QuestLog.AddQuestWatch = function(id) __added = id if not __full then __watches[#__watches + 1] = id end end
  C_QuestLog.RemoveQuestWatch = function(id) __removed = id for i, w in ipairs(__watches) do if w == id then table.remove(__watches, i) end end end
  C_QuestLog.IsPushableQuest = function() return true end
  C_QuestLog.SetAbandonQuest = function() __abandoning = __selected end
  C_QuestLog.GetAbandonQuest = function() return __abandoning end
  IsInGroup = function() return __group end
  StaticPopup_Show = function(which, text) __popup = which .. " " .. text end
  QuestLogPushQuest = function() __pushed = __selected end
  GetQuestLogQuestText = function() return "TEST-ONLY About " .. __selected end
  GetNumQuestLogChoices = function(id) return id == 90051 and 1 or 0 end
  GetQuestLogChoiceInfo = function() return "TEST-ONLY Boots", "TEST-ONLY-ICON", 1, 3 end
  GetNumQuestLogRewards = function(id) return id == 90051 and 1 or 0 end
  GetQuestLogRewardInfo = function() return "TEST-ONLY Bread", "TEST-ONLY-ICON", 5, 1 end
  GetQuestLogRewardMoney = function() return 1200 end
  GetQuestLogRewardXP = function() return 450 end
  C_Item = { GetItemQualityColor = function() return 0, 0.44, 0.87 end }
  __keys = { "L", "SHIFT-L" }
  GetBindingKey = function(action) if action == "TOGGLEQUESTLOG" then return unpack(__keys) end end
  ClearOverrideBindings = function(owner) for k in pairs(__overrides) do if __owners[k] == owner then __overrides[k] = nil end end end
  SetOverrideBindingClick = function(owner, _, key, name, button) __overrides[key] = name .. ":" .. (button or "LeftButton") __owners[key] = owner end
`;
// The quest log: shown, count, zone headers, list lines, and the chosen quest's details and buttons.
const questLog = (addon) => addon.eval(`local f = Vanguard_QuestLog
  local lines, zones, cards, rows = {}, {}, {}, {}
  for i = 1, f.objectiveRows.used do local r = f.objectiveRows[i]
    local _, max = r.bar:GetMinMaxValues()
    rows[i] = { r.label:GetText(), r.count:GetText(), r.mark:IsShown(), r.bar:IsShown(), r.bar:GetValue(), max } end
  for i = 1, f.zones.used do zones[i] = f.zones[i].text:GetText() end
  for i = 1, f.lines.used do lines[i] = f.lines[i].text:GetText() end
  for i = 1, f.cards.used do cards[i] = f.cards[i].name:GetText() end
  local b = f.buttons
  return { shown = f:IsShown(), count = f.count:GetText(), zones = zones, lines = lines, detail = f.detail:IsShown(),
    title = f.questTitle:GetText(), text = f.text:GetText(), objectives = f.objectives:GetText(), rows = rows, history = f.history:GetText(), cards = cards, money = f.money:GetText(),
    track = b.track:IsShown() and b.track.text:GetText() or false, share = b.share:IsEnabled() }`);
// Clicks a quest log line (a quest; zones are not lines), a zone header, or one of its buttons.
const logLine = (addon, i) => addon.eval(`local b = Vanguard_QuestLog.lines[${i}] b.__scripts.OnClick(b)`);
const logZone = (addon, i) => addon.eval(`local z = Vanguard_QuestLog.zones[${i}] z.__scripts.OnClick(z)`);
// Clicks one of the quest log's buttons by key.
const logButton = (addon, key) => addon.eval(`local b = Vanguard_QuestLog.buttons.${key} b.__scripts.OnClick(b)`);
// TEST-ONLY game fold (on top of QLOG_ENV): the Hills zone folded in the game's own quest list, as the game folds
// each zone off the current map, so the log lists its header but not its quest until ExpandQuestHeader opens it.
const FOLDED_ENV = `
  __log[4].isCollapsed = true
  local function shown() local out, folded = {}, false
    for _, e in ipairs(__log) do if e.isHeader then folded = e.isCollapsed out[#out + 1] = e elseif not folded then out[#out + 1] = e end end return out end
  C_QuestLog.GetNumQuestLogEntries = function() return #shown() end
  local all = C_QuestLog.GetInfo
  C_QuestLog.GetInfo = function(i) local e = shown()[i] for n, x in ipairs(__log) do if x == e then return all(n) end end end
  ExpandQuestHeader = function(i) local e = shown()[i] __expanded = (__expanded or 0) + 1 e.isCollapsed = false end
`;
it("quest log: a zone the game folded in its own list is opened as you zone in and as the log opens, so its quests are listed and counted", () => {
  const addon = loggedIn(TRACK_ENV + QLOG_ENV + FOLDED_ENV);
  addon.eval("Vanguard_QuestLogToggle.__scripts.OnClick(Vanguard_QuestLogToggle)");
  const q = questLog(addon);
  expect([q.count, q.lines, addon.eval("return __log[4].isCollapsed")], "the Hills quest is back under its zone").toEqual(["3 quests", ["[8] TEST-ONLY Wolves", "[12] TEST-ONLY Letter", "[3] TEST-ONLY Far"], false]);
  addon.eval("Vanguard_QuestLog:Hide() __log[4].isCollapsed = true");
  expect(addon.eval("return ns.GetModule('QuestLog').Count()"), "a zone folded by hand stays folded while the log is closed").toBe(2);
  addon.fire("PLAYER_ENTERING_WORLD");
  addon.advance(0.25);
  expect(addon.eval("return { __log[4].isCollapsed, ns.GetModule('QuestLog').Count() }"), "zoning in, after the game folds the zones off the map, opens them again").toEqual([false, 3]);
  addon.eval("__expanded = 0 ExpandQuestHeader = nil __log[4].isCollapsed = true");
  expect(addon.eval("local QL = ns.GetModule('QuestLog') return QL.Count()"), "a client without ExpandQuestHeader reads what the log lists").toBe(2);
});
// TEST-ONLY log with the entries only Retail has (on top of QLOG_ENV): a task (world quest), a bounty not done, a
// bounty done, a zone holding only a task and a campaign header with nothing under it.
const TASK_ENV = `
  __log = { { isHeader = true, title = "Vale" }, { questID = 90051, title = "Wolves" }, { questID = 90052, title = "World", isTask = true },
    { isHeader = true, title = "Hills" }, { questID = 90053, title = "Bounty", isBounty = true },
    { isHeader = true, title = "Coast" }, { questID = 90054, title = "Done bounty", isBounty = true },
    { isHeader = true, title = "Bonus" }, { questID = 90055, title = "Bonus", isTask = true },
    { isHeader = true, title = "Story", campaignID = 7 } }
  C_QuestLog.GetInfo = function(i) return __log[i] end
  __quests[90054] = { title = "Done bounty", level = 5, objectives = {} }
  __quests[90055] = { title = "Bonus", level = 5, objectives = {} }
  C_QuestLog.IsComplete = function(id) return id == 90054 end
`;
it("quest log: leaves out the quests the game's own list hides (tasks, unfinished bounties) and a zone left empty", () => {
  const addon = loggedIn(TRACK_ENV + QLOG_ENV + TASK_ENV);
  const QL = "local QL = ns.GetModule('QuestLog') ";
  const names = addon.eval(QL + "local out = {} for i, e in ipairs(QL.Entries()) do out[i] = e.title end return out");
  expect(Object.values(names), "only real quests, their zones and the campaign header").toEqual(["Vale", "Wolves", "Coast", "Done bounty", "Story"]);
  expect(addon.eval(QL + "return QL.Count()"), "the count agrees").toBe(2);
});
// TEST-ONLY game quest panel of the windowed world map, there before the addon's files load (Lua for loggedIn's client).
const MAP_PANEL_CLIENT = `QuestMapFrame = CreateFrame("Frame", "QuestMapFrame", UIParent)`;
it("quest log: zones the game's map panel folded are opened again when the panel closes", () => {
  const addon = loggedIn(TRACK_ENV + QLOG_ENV + FOLDED_ENV, { client: MAP_PANEL_CLIENT });
  addon.advance(0.25);
  addon.eval("QuestMapFrame:Show() __log[4].isCollapsed = true");
  expect(addon.eval("return ns.GetModule('QuestLog').Count()"), "folded while the map is up: short").toBe(2);
  addon.eval("QuestMapFrame:Hide()");
  addon.advance(0.25);
  expect(addon.eval("return { __log[4].isCollapsed, ns.GetModule('QuestLog').Count() }"), "the panel closing opens the zone again").toEqual([false, 3]);
});
// A1-5 (M16): the opening of folded zones belongs to the tracker and the quest log, and has a switch.
it("A1-5: with Vanguard's tracker and quest log both off, a zone folded in the game's quest log stays folded", () => {
  const off = "VanguardDB.profiles = { Default = { QuestTracker = { own = false }, QuestLog = { own = false } } }";
  const addon = loggedIn(TRACK_ENV + QLOG_ENV + FOLDED_ENV, { client: MAP_PANEL_CLIENT, savedVariables: off });
  addon.advance(0.25);
  expect(addon.eval("return { __log[4].isCollapsed, __expanded or 0 }"), "login leaves the fold alone").toEqual([true, 0]);
  addon.fire("PLAYER_ENTERING_WORLD");
  addon.eval("QuestMapFrame:Show() QuestMapFrame:Hide()");
  addon.advance(0.25);
  expect(addon.eval("return { __log[4].isCollapsed, __expanded or 0 }"), "zoning in and closing the map's quest panel leave it alone too").toEqual([true, 0]);
  const tracker = loggedIn(TRACK_ENV + QLOG_ENV + FOLDED_ENV, { savedVariables: "VanguardDB.profiles = { Default = { QuestLog = { own = false } } }" });
  tracker.fire("PLAYER_ENTERING_WORLD");
  tracker.advance(0.25);
  expect(tracker.eval("return __log[4].isCollapsed"), "the tracker alone is enough to open it").toBe(false);
});
it("H45-G3-8: a saved profile with no QuestLog switch still counts as the quest log being in use, so zones are opened", () => {
  const addon = loggedIn(TRACK_ENV + QLOG_ENV + FOLDED_ENV, { savedVariables: "VanguardDB.profiles = { Default = { QuestTracker = { own = false }, QuestLog = { xp = false } } }" });
  addon.advance(0.25);
  // The profile table is replaced, as a profile switch does, so the settings cache refills from it.
  addon.eval("__log[4].isCollapsed = true VanguardDB.profiles.Default.QuestLog = { xp = false }");
  addon.fire("PLAYER_ENTERING_WORLD");
  addon.advance(0.25);
  expect(addon.eval("return __log[4].isCollapsed"), "the log's own default (on) applies").toBe(false);
});
it("H45-27-1: with the tracker's own switch off, switching Vanguard's quest log off live stops zones being opened", () => {
  const addon = loggedIn(TRACK_ENV + QLOG_ENV + FOLDED_ENV + CLICK_LUA, { client: MAP_PANEL_CLIENT, savedVariables: "VanguardDB.profiles = { Default = { QuestTracker = { own = false } } }" });
  addon.advance(0.25);
  addon.eval("ns.Settings('QuestLog').own = false ns.RestartModule('QuestLog') __expanded = 0 __log[4].isCollapsed = true");
  addon.fire("PLAYER_ENTERING_WORLD");
  addon.eval("QuestMapFrame:Show() QuestMapFrame:Hide()");
  addon.advance(0.25);
  expect(addon.eval("return { __log[4].isCollapsed, __expanded or 0 }"), "both windows off: the zone stays folded").toEqual([true, 0]);
});
it("H45-27-1: a login in a fight with the tracker on still opens the folds once the tracker is built", () => {
  const addon = loggedIn(TRACK_ENV + QLOG_ENV + FOLDED_ENV + "__wfgStub.inCombat = true", { client: MAP_PANEL_CLIENT });
  addon.advance(0.25);
  expect(addon.eval("return { Vanguard_QuestTrackerFrame == nil, __log[4].isCollapsed }"), "tracker not built yet, zone opened").toEqual([true, false]);
});
it("A1-5: the switch on the Quests page stops zones being opened by themselves, at once; opening Vanguard's log still opens them", () => {
  const addon = loggedIn(TRACK_ENV + QLOG_ENV + FOLDED_ENV + CLICK_LUA, { client: MAP_PANEL_CLIENT });
  addon.advance(0.25);
  expect(addon.eval("return { __log[4].isCollapsed, ns.Settings('QuestTracker').openFolds }"), "on by default: opened at login").toEqual([false, true]);
  addon.eval('ns.Options.Show("quests") __click("Open folded zones in the quest log")');
  expect(addon.eval("return ns.Settings('QuestTracker').openFolds"), "the row switches it off").toBe(false);
  addon.eval("__log[4].isCollapsed = true");
  addon.fire("PLAYER_ENTERING_WORLD");
  addon.eval("QuestMapFrame:Show() QuestMapFrame:Hide()");
  addon.advance(0.25);
  expect(addon.eval("return { __log[4].isCollapsed, ns.GetModule('QuestLog').Count() }"), "off: the zone you folded stays folded, and its quest is not counted").toEqual([true, 2]);
  addon.eval("Vanguard_QuestLogToggle.__scripts.OnClick(Vanguard_QuestLogToggle)");
  expect(addon.eval("return __log[4].isCollapsed"), "Vanguard's own log, opened, still opens it: it could not list the quest otherwise").toBe(false);
  addon.eval('Vanguard_QuestLog:Hide() __log[4].isCollapsed = true ns.Options.Show("quests") __click("Open folded zones in the quest log")');
  addon.fire("PLAYER_ENTERING_WORLD");
  addon.advance(0.25);
  expect(addon.eval("return __log[4].isCollapsed"), "switched back on: opened again at the next zone-in, with no reload").toBe(false);
});
it("H47-15-3 quest log: one quest is counted in the singular", () => {
  const addon = loggedIn(TRACK_ENV + QLOG_ENV);
  addon.eval("ns.GetModule('QuestLog').Count = function() return 1 end ns.GetModule('QuestLog').Open()");
  expect(addon.eval("return Vanguard_QuestLog.count:GetText()"), "1 quest, not 1 quests").toBe("1 quest");
});
it("quest log: zones, a quest's details, and its buttons", () => {
  const addon = loggedIn(TRACK_ENV + QLOG_ENV);
  expect(addon.eval("return __overrides"), "the game's quest log keys open this log").toEqual({ L: "Vanguard_QuestLogToggle:LeftButton", "SHIFT-L": "Vanguard_QuestLogToggle:LeftButton" });
  addon.eval("Vanguard_QuestLogToggle.__scripts.OnClick(Vanguard_QuestLogToggle)");
  let q = questLog(addon);
  expect([q.shown, q.count, q.zones, q.lines], "your quests under their zones, which are headers in capitals (hidden ones left out)").toEqual([true, "3 quests", ["TEST-ONLY VALE", "TEST-ONLY HILLS"], ["[8] TEST-ONLY Wolves", "[12] TEST-ONLY Letter", "[3] TEST-ONLY Far"]]);
  expect([q.title, q.text, q.objectives, q.rows, q.cards, q.money, q.track, q.share], "the first quest, chosen: text, objectives as rows (the count at the right, a bar while open, a check when done), rewards; watched; nobody to share with").toEqual([
    "[8] TEST-ONLY Wolves", "TEST-ONLY About 90051", "Objectives", [["TEST-ONLY Wolves slain", "3/8", false, true, 3, 8], ["TEST-ONLY Pelt", "1/1", true, false, 1, 1]], ["TEST-ONLY Boots", "TEST-ONLY Bread"], "+12s 0c  ·  450 XP", "Untrack", false]);
  logButton(addon, "track");
  expect(questLog(addon).track, "Untrack flips the button to Track at once").toBe("Track");
  logLine(addon, 2);
  logButton(addon, "track");
  expect(questLog(addon).track, "Track flips it to Untrack").toBe("Untrack");
  addon.eval("__watches = { 90051 }");
  addon.fire("QUEST_WATCH_LIST_CHANGED");
  addon.eval("__wfgStub.advance(1)");
  expect(questLog(addon).track, "a watch change from elsewhere (the tracker's right-click) redraws the button").toBe("Track");
  addon.eval("__full = true IsShiftKeyDown = function() return true end");
  logLine(addon, 2);
  expect([questLog(addon).track, addon.chat().filter((l) => /The game didn't track TEST-ONLY Letter \(1 quest tracked\)/.test(l)).length], "Shift-click a line tracks it; when the game refuses, the button stays Track and chat says so").toEqual(["Track", 1]);
  addon.eval("__full = nil IsShiftKeyDown = function() return false end");
  expect([addon.eval("return { __removed, __added }"), questLog(addon).title], "Untrack the wolves; choose the letter and Track it").toEqual([[90051, 90052], "[12] TEST-ONLY Letter"]);
  expect(addon.eval("local l = Vanguard_QuestLog.lines return { l[2].selected, l[1].selected, l[3].selected }"), "the chosen quest's line is marked").toEqual([true, false, false]);
  addon.eval("__group = true");
  logLine(addon, 2);
  logButton(addon, "share"); logButton(addon, "abandon"); logButton(addon, "map");
  expect(addon.eval("return { __pushed, __abandoning, __popup, __opened, __mapZone == nil, __details == nil }"), "Share; Abandon through the game's own confirmation; Map opens the game's map with the quest selected, on your zone").toEqual([90052, 90052, "ABANDON_QUEST TEST-ONLY Letter", 90052, true, true]);
  logZone(addon, 1);
  expect([questLog(addon).zones, questLog(addon).lines], "a zone folds its quests away (its header stays)").toEqual([["TEST-ONLY VALE", "TEST-ONLY HILLS"], ["[3] TEST-ONLY Far"]]);
  addon.eval("Vanguard_QuestLog.listScroll.__scripts.OnMouseWheel(Vanguard_QuestLog.listScroll, -1) ns.GetModule('QuestLog').Select(90099)");
  expect([questLog(addon).detail, questLog(addon).track], "a quest gone from the log: nothing chosen").toEqual([false, false]);
  addon.fire("QUEST_LOG_UPDATE");
  addon.update(0);
  expect(questLog(addon).title, "the log's next update chooses the first quest showing").toBe("[3] TEST-ONLY Far");
});
it("H44-17-4 quest log: the quest you are reading leaving the log while it is open shows the first quest at once", () => {
  const addon = loggedIn(TRACK_ENV + QLOG_ENV);
  addon.eval("Vanguard_QuestLogToggle.__scripts.OnClick(Vanguard_QuestLogToggle)");
  addon.eval("ns.GetModule('QuestLog').Select(90052)");
  const gone = addon.eval("return ns.GetModule('QuestLog').selected");
  addon.eval("__quests[90052] = nil table.remove(__log, 3)");
  addon.fire("QUEST_REMOVED", 90052);
  addon.fire("QUEST_LOG_UPDATE");
  addon.update(0);
  expect([gone, addon.eval("return ns.GetModule('QuestLog').selected"), questLog(addon).detail], "the first quest is chosen and its details show after one redraw").toEqual([90052, 90051, true]);
});
it("quest log: hovering a list line shows the quest's whole title, leaving hides it, and a fight shows none (P9-7)", () => {
  const addon = loggedIn(TRACK_ENV + QLOG_ENV);
  addon.eval("Vanguard_QuestLogToggle.__scripts.OnClick(Vanguard_QuestLogToggle)");
  addon.eval("local b = Vanguard_QuestLog.lines[1] b.__scripts.OnEnter(b)");
  expect(addon.eval("return { GameTooltip.__lines[1].text, GameTooltip:IsShown(), GameTooltip:GetOwner() == Vanguard_QuestLog.lines[1] }"), "the line's title in full, by its line").toEqual(["[8] TEST-ONLY Wolves", true, true]);
  addon.eval("local b = Vanguard_QuestLog.lines[1] b.__scripts.OnLeave(b)");
  expect(addon.eval("return GameTooltip:IsShown()"), "leaving hides it").toBe(false);
  addon.eval("__wfgStub.inCombat = true local b = Vanguard_QuestLog.lines[2] b.__scripts.OnEnter(b)");
  expect(addon.eval("return GameTooltip:IsShown()"), "in a fight there is none").toBe(false);
  addon.eval("__wfgStub.inCombat = false local g = GameTooltip GameTooltip = nil local b = Vanguard_QuestLog.lines[2] b.__scripts.OnEnter(b) b.__scripts.OnLeave(b) GameTooltip = g");
});
it("H30-14-1 quest log: pointing at a long objective shows it in full, leaving hides it, and a fight shows none", () => {
  const long = "TEST-ONLY Speak with Lieutenant Horatio Laine about the gnolls that have been raiding the farms";
  const addon = loggedIn(TRACK_ENV + QLOG_ENV);
  addon.eval(`__quests[90051].objectives[1].text = "${long}" Vanguard_QuestLogToggle.__scripts.OnClick(Vanguard_QuestLogToggle)`);
  addon.eval("local r = Vanguard_QuestLog.objectiveRows[1] r.__scripts.OnEnter(r)");
  expect(addon.eval("return { GameTooltip.__lines[1].text, GameTooltip:IsShown(), GameTooltip:GetOwner() == Vanguard_QuestLog.objectiveRows[1] }"), "the whole objective, by its row").toEqual([long, true, true]);
  addon.eval("local r = Vanguard_QuestLog.objectiveRows[1] r.__scripts.OnLeave(r)");
  expect(addon.eval("return GameTooltip:IsShown()"), "leaving hides it").toBe(false);
  addon.eval("__wfgStub.inCombat = true local r = Vanguard_QuestLog.objectiveRows[1] r.__scripts.OnEnter(r)");
  expect(addon.eval("return GameTooltip:IsShown()"), "in a fight there is none").toBe(false);
  addon.eval("__wfgStub.inCombat = false local r = Vanguard_QuestLog.objectiveRows[1] r.full = nil r.__scripts.OnEnter(r) local g = GameTooltip GameTooltip = nil r.__scripts.OnEnter(r) r.__scripts.OnLeave(r) GameTooltip = g");
  expect(addon.eval("return GameTooltip:IsShown()"), "no text or no tooltip: nothing").toBe(false);
});
it("H61-62 quest log: Shift-click on a reward card links its item to the open chat box; a click with none open does nothing", () => {
  const addon = loggedIn(TRACK_ENV + QLOG_ENV);
  addon.eval("GetQuestLogItemLink = function(kind, i) return 'item:9005' .. i end Vanguard_QuestLogToggle.__scripts.OnClick(Vanguard_QuestLogToggle)");
  addon.eval("__wfgWorld.chatBox = 'ChatFrame1EditBox' __wfgWorld.setKeys({ shift = true }) local c = Vanguard_QuestLog.cards[2] c.__scripts.OnClick(c)");
  expect(addon.eval("return __wfgWorld.chatInserts[1]"), "the card's link goes to the chat box").toBe("item:90051");
  addon.eval("__wfgWorld.chatBox = nil local c = Vanguard_QuestLog.cards[2] c.__scripts.OnClick(c)");
  expect([addon.eval("return #__wfgWorld.chatInserts"), addon.eval("return #ns.errors")], "no chat box open: nothing more is linked, no error").toEqual([1, 0]);
});
it("H61-61 quest log: Shift-click on a quest with a chat box open links it and neither selects nor tracks it", () => {
  const addon = loggedIn(TRACK_ENV + QLOG_ENV);
  addon.eval("Vanguard_QuestLogToggle.__scripts.OnClick(Vanguard_QuestLogToggle)");
  const before = addon.eval("return { ns.GetModule('QuestLog').selected, #__watches }");
  addon.eval("__wfgWorld.chatBox = 'ChatFrame1EditBox' __wfgWorld.setKeys({ shift = true })");
  logLine(addon, 2);
  expect([addon.eval("return #__wfgWorld.chatInserts"), addon.eval("return { ns.GetModule('QuestLog').selected, #__watches }")], "one link in the chat box, selection and tracking unchanged").toEqual([1, before]);
  expect(before[0], "the quest linked was not the one selected before").not.toBe(90052);
  addon.eval("__wfgWorld.chatBox = nil");
  logLine(addon, 2);
  expect([addon.eval("return #__wfgWorld.chatInserts"), addon.eval("return ns.GetModule('QuestLog').selected")], "with no chat box Shift-click selects the quest as before").toEqual([1, 90052]);
});
it("quest log: hovering a reward card shows its item, leaving hides it", () => {
  const addon = loggedIn(TRACK_ENV + QLOG_ENV);
  addon.eval("Vanguard_QuestLogToggle.__scripts.OnClick(Vanguard_QuestLogToggle)");
  addon.eval("local c = Vanguard_QuestLog.cards[2] c.__scripts.OnEnter(c)");
  expect(addon.eval("return { GameTooltip.__questLogItem, GameTooltip:IsShown(), GameTooltip:GetOwner() == Vanguard_QuestLog.cards[2] }"), "a reward: set from its slot and quest, by its card").toEqual(["reward 1 90051", true, true]);
  addon.eval("local c = Vanguard_QuestLog.cards[1] c.__scripts.OnEnter(c) c.__scripts.OnLeave(c)");
  expect(addon.eval("return { GameTooltip.__questLogItem, GameTooltip:IsShown() }"), "a choice; leaving hides the tooltip").toEqual(["choice 1 90051", false]);
  addon.eval("GameTooltip.SetQuestLogItem = nil GameTooltip.__questLogItem = nil local c = Vanguard_QuestLog.cards[1] c.__scripts.OnEnter(c)");
  expect(addon.eval("return GameTooltip.__questLogItem"), "a client without the call shows nothing").toBe(null);
  addon.eval("local QP, g = ns.QuestParts, GameTooltip GameTooltip = nil QP.ItemTooltip(Vanguard_QuestLog.cards[1]) QP.ItemTooltip({}) Vanguard_QuestLog.cards[1].__scripts.OnLeave() GameTooltip = g");
});
// The quest log's two scroll areas: each child's height, how far it scrolls, and where it is.
const logScrolls = (addon) => addon.eval(`local f = Vanguard_QuestLog
  return { list = { f.list:GetHeight(), f.listScroll:GetVerticalScrollRange(), f.listScroll:GetVerticalScroll() },
    detail = { f.detail:GetHeight(), f.detailScroll:GetVerticalScrollRange(), f.detailScroll:GetVerticalScroll() } }`);
// Each quest log scroll view's thumb, top edge and bottom edge: shown or not, as { list, detail }.
const logThumbs = (addon) => addon.eval(`local f = Vanguard_QuestLog
  local function look(v) return { v.thumb:IsShown(), v.fadeTop:IsShown(), v.fadeBottom:IsShown() } end
  return { list = look(f.listScroll), detail = look(f.detailScroll) }`);
// Turns one of the quest log's scroll areas ("listScroll" or "detailScroll") by one wheel step of this delta.
const wheelLog = (addon, which, delta) => addon.eval(`local s = Vanguard_QuestLog.${which} s.__scripts.OnMouseWheel(s, ${delta})`);
// TEST-ONLY copies of the client's reward captions (its global strings).
const CAPTIONS_ENV = `REWARD_CHOOSE, REWARD_CHOICES, REWARD_ITEMS, REWARD_ITEMS_ONLY, TURN_IN_ITEMS = "TEST-ONLY Choose one:", "TEST-ONLY You may choose one:", "TEST-ONLY You also get:", "TEST-ONLY You get:", "TEST-ONLY Required items:"`;
// The shown reward captions of a window ("Vanguard_QuestDialog" or "Vanguard_QuestLog"), in order.
const captions = (addon, name) => addon.eval(`local f, out = ${name}, {} for i = 1, f.captions.used do out[i] = f.captions[i]:GetText() end return out`);
it("quest dialog: reward captions in the client's words: choose from, also get, only get, required", () => {
  const addon = loggedIn(QUEST_ENV + CAPTIONS_ENV);
  addon.fire("QUEST_DETAIL");
  expect(captions(addon, "Vanguard_QuestDialog"), "details: two choices to pick later, then what you get anyway").toEqual(["TEST-ONLY You may choose one:", "TEST-ONLY You also get:"]);
  expect(addon.eval("local f = Vanguard_QuestDialog return f.cards[1]:GetTop() - f.captions[1]:GetTop()"), "the caption sits over the cards, 16 px").toBe(-16);
  addon.fire("QUEST_COMPLETE");
  expect(captions(addon, "Vanguard_QuestDialog"), "the reward page: choose one now").toEqual(["TEST-ONLY Choose one:", "TEST-ONLY You also get:"]);
  addon.eval("table.remove(__choices, 2)");
  addon.fire("QUEST_COMPLETE");
  expect(captions(addon, "Vanguard_QuestDialog"), "one choice is simply received").toEqual(["TEST-ONLY You get:", "TEST-ONLY You also get:"]);
  addon.eval("__choices = {}");
  addon.fire("QUEST_COMPLETE");
  expect(captions(addon, "Vanguard_QuestDialog"), "no choices: you get the rest").toEqual(["TEST-ONLY You get:"]);
  addon.eval("GetNumQuestItems = function() return 1 end __required = { { 'TEST-ONLY Pelt', 'TEST-ONLY-ICON', 4, 1, 'item:90024' } } local get = GetQuestItemInfo GetQuestItemInfo = function(kind, i) if kind == 'required' then return unpack(__required[i]) end return get(kind, i) end");
  addon.fire("QUEST_PROGRESS");
  expect(captions(addon, "Vanguard_QuestDialog"), "the hand-in page names the items it needs").toEqual(["TEST-ONLY Required items:"]);
  const bare = loggedIn(QUEST_ENV);
  bare.fire("QUEST_DETAIL");
  expect([bare.eval("return Vanguard_QuestDialog.captions.used"), bare.eval("return Vanguard_QuestDialog.cards.used")], "a client without the words: the cards, no captions").toEqual([0, 3]);
});
it("quest log: the chosen quest's rewards are captioned, the choice first", () => {
  const addon = loggedIn(TRACK_ENV + QLOG_ENV + CAPTIONS_ENV);
  addon.eval("ns.GetModule('QuestLog').Open()");
  expect(captions(addon, "Vanguard_QuestLog"), "its one choice is simply received, then what it also gives").toEqual(["TEST-ONLY You get:", "TEST-ONLY You also get:"]);
});
// TEST-ONLY copies of the client's requirement words (its global strings).
const NEEDS_ENV = `REQUIRED_MONEY, QUEST_SUGGESTED_GROUP_NUM = "TEST-ONLY Required Money:", "TEST-ONLY Suggested Players [%d]"`;
// A window's needs line ("Vanguard_QuestDialog" or "Vanguard_QuestLog"): its text, shown, and whether it is in the danger colour.
const needsLine = (addon, name) => {
  const [text, shown, color] = addon.eval(`local n = ${name}.needs return { n:GetText(), n:IsShown(), n.__textColor }`);
  return [text, shown, isTok(addon, color, "bad")];
};
it("quest dialog: a quest that suggests a group says so in the client's words, under its objectives", () => {
  const addon = loggedIn(QUEST_ENV + NEEDS_ENV + " GetSuggestedGroupSize = function() return 3 end");
  addon.fire("QUEST_DETAIL");
  expect(needsLine(addon, "Vanguard_QuestDialog"), "muted, never short: the details page asks no money").toEqual(["TEST-ONLY Suggested Players [3]", true, false]);
  expect(addon.eval("local f = Vanguard_QuestDialog return select(2, f.needs:GetPoint(1)) == f.objectives"), "under the objectives").toBe(true);
  addon.eval("GetSuggestedGroupSize = function() return 0 end");
  addon.fire("QUEST_DETAIL");
  expect(needsLine(addon, "Vanguard_QuestDialog").slice(0, 2), "a solo quest: no line").toEqual(["", false]);
  addon.eval("QUEST_SUGGESTED_GROUP_NUM = 'TEST-ONLY %d and %d' GetSuggestedGroupSize = function() return 3 end");
  addon.fire("QUEST_DETAIL");
  expect(needsLine(addon, "Vanguard_QuestDialog").slice(0, 2), "words that don't format: no line").toEqual(["", false]);
  const bare = loggedIn(QUEST_ENV + " GetSuggestedGroupSize = function() return 3 end");
  bare.fire("QUEST_DETAIL");
  expect(needsLine(bare, "Vanguard_QuestDialog").slice(0, 2), "a client without the words: no line").toEqual(["", false]);
});
it("quest log: the chosen quest's money and group size share a line, in the danger colour while you are short", () => {
  const addon = loggedIn(TRACK_ENV + QLOG_ENV + NEEDS_ENV + ` C_QuestLog.GetRequiredMoney = function() return __cost end
    C_QuestLog.GetSuggestedGroupSize = function() return 5 end __cost = 200000`);
  addon.eval("ns.GetModule('QuestLog').Open()");
  const money = addon.eval("return ns.GetModule('InfoStrip').Money(200000)");
  expect(needsLine(addon, "Vanguard_QuestLog"), "more than you carry (123456)").toEqual([`TEST-ONLY Required Money: ${money}  ·  TEST-ONLY Suggested Players [5]`, true, true]);
  addon.eval("__cost = 100 ns.GetModule('QuestLog').Open()");
  expect(needsLine(addon, "Vanguard_QuestLog")[2], "enough money: muted").toBe(false);
  addon.eval("__cost = { __secret = true } C_QuestLog.GetSuggestedGroupSize = function() return { __secret = true } end ns.GetModule('QuestLog').Open()");
  expect(needsLine(addon, "Vanguard_QuestLog")[0], "hidden figures: no line").toBe("");
});
it("quest log: a failed quest says Failed in the danger colour, its objectives left out", () => {
  const addon = loggedIn(TRACK_ENV + QLOG_ENV + " C_QuestLog.IsFailed = function(id) return __quests[id].failed end __quests[90051].failed = true");
  addon.eval("ns.GetModule('QuestLog').Open()");
  const [text, color, rows] = addon.eval("local f = Vanguard_QuestLog return { f.objectives:GetText(), f.objectives.__textColor, f.objectiveRows.used }");
  expect([text, isTok(addon, color, "bad"), rows]).toEqual(["Failed", true, 0]);
});
it("quest log: an empty log says where quests come from, in muted type", () => {
  const addon = loggedIn(TRACK_ENV + QLOG_ENV + " __log = {}");
  addon.eval("ns.GetModule('QuestLog').Open()");
  const [text, shown, color] = addon.eval("local e = Vanguard_QuestLog.empty return { e:GetText(), e:IsShown(), e.__textColor }");
  expect([text, shown, isTok(addon, color, "muted")]).toEqual(["No quests yet. Quest givers show a ! over their heads.", true, true]);
  addon.eval("__log = { { questID = 90051 } } ns.GetModule('QuestLog').Refresh()");
  expect(addon.eval("return Vanguard_QuestLog.empty:IsShown()"), "a quest taken: the line goes").toBe(false);
});
// Which of a window's shown reward cards wear the crown, in order.
const crowns = (addon, name) => addon.eval(`local f, out = ${name}, {} for i = 1, f.cards.used do out[i] = f.cards[i].crown:IsShown() end return out`);
it("quest dialog: the gold crown marks the one choice that sells for most, never a tie, an unknown price or a fixed reward", () => {
  const addon = loggedIn(QUEST_ENV);
  addon.fire("QUEST_COMPLETE");
  expect(crowns(addon, "Vanguard_QuestDialog"), "Gloves (300) over Boots (50); the Bread you get anyway is never crowned").toEqual([false, true, false]);
  expect(addon.eval("local c = Vanguard_QuestDialog.cards[2].crown return { c:GetWidth(), (c:GetPoint(1)) }"), "12 px, in the card's top-right corner").toEqual([12, "TOPRIGHT"]);
  expect(isTok(addon, addon.eval("return Vanguard_QuestDialog.cards[2].crown.__vertexColor"), "gold"), "in gold").toBe(true);
  expect(addon.eval("local f = Vanguard_QuestDialog return { f.cards[1]:GetRight() - f.cards[1].name:GetRight(), f.cards[2]:GetRight() - f.cards[2].name:GetRight() }"), "a crowned card's name ends short of the crown").toEqual([4, 18]);
  addon.eval("__prices['item:90021'] = 300");
  addon.fire("QUEST_COMPLETE");
  expect(crowns(addon, "Vanguard_QuestDialog"), "a tie: no crown").toEqual([false, false, false]);
  addon.eval("__prices['item:90021'] = nil");
  addon.fire("QUEST_COMPLETE");
  expect(crowns(addon, "Vanguard_QuestDialog"), "a price not known yet: no crown").toEqual([false, false, false]);
  addon.eval("__prices['item:90021'] = 50");
  addon.fire("GET_ITEM_INFO_RECEIVED", 90021);
  addon.update(0);
  expect(crowns(addon, "Vanguard_QuestDialog"), "the price arrives: the crown follows").toEqual([false, true, false]);
  addon.eval("__prices['item:90021'] = nil");
  addon.fire("QUEST_COMPLETE");
  addon.eval("__prices['item:90021'], __prices['item:90022'] = 0, 0");
  addon.fire("QUEST_COMPLETE");
  expect(crowns(addon, "Vanguard_QuestDialog"), "nothing sells: no crown").toEqual([false, false, false]);
  addon.eval("__prices['item:90021'], __prices['item:90022'] = 50, { __secret = true }");
  addon.fire("QUEST_COMPLETE");
  expect(crowns(addon, "Vanguard_QuestDialog"), "a hidden price: no crown").toEqual([false, false, false]);
  addon.eval("__prices['item:90022'] = 300 __choices = { __choices[2] }");
  addon.fire("QUEST_COMPLETE");
  expect(crowns(addon, "Vanguard_QuestDialog"), "a single choice: just received, no crown").toEqual([false, false]);
});
it("quest dialog: the crown goes by what each choice's whole stack sells for", () => {
  const addon = loggedIn(QUEST_ENV);
  addon.eval("__choices[1][3] = 20");
  addon.fire("QUEST_COMPLETE");
  expect(crowns(addon, "Vanguard_QuestDialog"), "20 Boots at 50 (1000) over one Gloves at 300; the Bread is never crowned").toEqual([true, false, false]);
  addon.eval("__choices[1][3] = { __secret = true }");
  addon.fire("QUEST_COMPLETE");
  expect(crowns(addon, "Vanguard_QuestDialog"), "a hidden count counts as one: the Gloves win").toEqual([false, true, false]);
});
it("quest log: the chosen quest's top-selling choice wears the crown too", () => {
  const addon = loggedIn(TRACK_ENV + QLOG_ENV + ` GetNumQuestLogChoices = function(id) return id == 90051 and 2 or 0 end
    GetQuestLogItemLink = function(kind, i) return kind == "choice" and ("item:9002" .. i) or nil end
    __prices = { ["item:90021"] = 50, ["item:90022"] = 300 }
    C_Item.GetItemInfo = function(link) return "x", link, 1, 1, 1, "", "", 1, "", "", __prices[link] end`);
  addon.eval("__prices['item:90021'] = nil ns.GetModule('QuestLog').Open()");
  expect(crowns(addon, "Vanguard_QuestLog"), "a price not known yet: no crown").toEqual([false, false, false]);
  addon.eval("__prices['item:90021'] = 50");
  addon.fire("GET_ITEM_INFO_RECEIVED", 90021);
  addon.update(0);
  expect(crowns(addon, "Vanguard_QuestLog"), "it arrives: item:90022 (300) over item:90021 (50)").toEqual([false, true, false]);
});
it("quest log: an objective's count is found at either end or inside it (French kills), a text without one has none, and a done one is muted with a check", () => {
  const addon = loggedIn(TRACK_ENV + QLOG_ENV);
  addon.eval(`__quests[90051].objectives = { { text = "TEST-ONLY Wolf slain: 3/8", finished = false }, { text = "TEST-ONLY Explore the vale", finished = false },
    { text = "2/2", finished = false }, { text = "TEST-ONLY Pelt: 1/1", finished = true },
    { text = "TEST-ONLY Sanglier : 3/8 |4TEST-ONLY tué:TEST-ONLY tués;", finished = false } }`);
  addon.eval("Vanguard_QuestLogToggle.__scripts.OnClick(Vanguard_QuestLogToggle)");
  expect(questLog(addon).rows, "label and count apart, no count and no bar for plain text, a lone count is its own label, done: check, no bar").toEqual([
    ["TEST-ONLY Wolf slain", "3/8", false, true, 3, 8], ["TEST-ONLY Explore the vale", "", false, false, 0, 1],
    ["2/2", "2/2", false, true, 2, 2], ["TEST-ONLY Pelt", "1/1", true, false, 1, 1],
    ["TEST-ONLY Sanglier TEST-ONLY tués", "3/8", false, true, 3, 8]]);
  const tokens = addon.eval("local r = Vanguard_QuestLog.objectiveRows return { r[1].label.__textColor, r[1].count.__textColor, r[4].label.__textColor, r[4].count.__textColor }");
  expect(isTok(addon, addon.eval("return Vanguard_QuestLog.objectiveRows[4].mark.__vertexColor"), "muted"), "the done row's check is muted, as the tracker's").toBe(true);
  expect(["text", "text2", "muted", "muted"].map((name, i) => isTok(addon, tokens[i], name)), "an open row: text and text2; a done one: label and count muted, as the tracker's").toEqual([true, true, true, true]);
  expect(addon.eval("local f = Vanguard_QuestLog return { f.objectiveBox:GetHeight(), select(5, f.objectiveRows[2]:GetPoint(1)) }"), "rows are 28 px apart in a box as tall as they are").toEqual([140, -28]);
});
it("quest log: a long list and long quest text scroll, a short one does not", () => {
  const addon = loggedIn(TRACK_ENV + QLOG_ENV);
  addon.eval("ns.GetModule('QuestLog').Open()");
  expect(addon.eval("local c = ns.GetModule('QuestLog').frame.close return { c:GetWidth(), c:GetHeight(), c:IsVisible() }"), "the close button has a size (it was 0 by 0, so it never showed): 20, an even count of whole screen pixels").toEqual([px(addon, 20, true), px(addon, 20, true), true]);
  expect(logScrolls(addon), "three quests under two zones (two 18 px headers, three 28 px rows, an 8 px gap) and a short text with its choice and its reward in their own rows (248 px) fit the 384 px and 350 px views: nothing to scroll").toEqual({ list: [128, 0, 0], detail: [248, 0, 0] });
  expect(logThumbs(addon), "so no thumb and no soft edge show on either side").toEqual({ list: [false, false, false], detail: [false, false, false] });
  addon.eval(`for i = 1, 20 do local id = 91000 + i
    __log[#__log + 1] = { questID = id }
    __quests[id] = { index = #__log, title = "TEST-ONLY Many " .. i, level = 5, dist = i, objectives = {} } end
    GetQuestLogQuestText = function() return "TEST-ONLY " .. string.rep("word ", 300) end`);
  addon.fire("QUEST_LOG_UPDATE");
  addon.update(0);
  expect(logScrolls(addon), "23 rows of 28 px and two zone headers make the list 688 px; the wolves' 1510 characters, objectives, the choice's row, the reward's row and the money line make the details 612 px").toEqual({ list: [688, 304, 0], detail: [612, 262, 0] });
  expect(logThumbs(addon), "both sides show the scroll thumb, and the list's bottom edge fades (there is more below)").toEqual({ list: [true, false, true], detail: [true, false, true] });
  expect(addon.eval("local f = Vanguard_QuestLog return { f.listScroll.thumb:GetRight() - f.listScroll:GetRight(), f.listScroll.thumb:GetHeight(), f.detailScroll.thumb:GetRight() - f.detailScroll:GetRight() }"), "T.SPACE.col right of each view, as tall as its share of the content (384 of 688, 350 of 530)").toEqual([12, 384 * 384 / 688, 12]);
  wheelLog(addon, "listScroll", -1);
  expect([logScrolls(addon).list[2], logThumbs(addon).list], "the wheel scrolls the list a step of 40, and its top edge fades in").toEqual([40, [true, true, true]]);
  wheelLog(addon, "listScroll", -50);
  addon.fire("QUEST_LOG_UPDATE");
  addon.update(0);
  expect([logScrolls(addon).list[2], logThumbs(addon).list], "it stops at the end of the list, a redraw keeps the place, and the bottom edge goes").toEqual([304, [true, true, false]]);
  logZone(addon, 2);
  expect([logScrolls(addon).list, logThumbs(addon).list], "folding the Hills away shortens the list (18 + 2 x 28 + 8 + 18); the scroll comes back inside it, and the thumb goes").toEqual([[100, 0, 0], [false, false, false]]);
  wheelLog(addon, "detailScroll", -3);
  addon.fire("QUEST_LOG_UPDATE");
  addon.update(0);
  expect(logScrolls(addon).detail, "the details scroll too (three steps of 40), and the same quest redrawn keeps its place").toEqual([612, 262, 120]);
  logLine(addon, 2);
  expect(logScrolls(addon).detail, "another quest starts at the top, with its own height (no objectives or rewards)").toEqual([454, 104, 0]);
  wheelLog(addon, "detailScroll", -100);
  expect(logScrolls(addon).detail[2], "the wheel stops at the end of the details").toBe(104);
});
it("quest log: the title line is the one window chrome (role, colour, offsets, count, X, Escape), the panel is opaque", () => {
  const addon = loggedIn(TRACK_ENV + QLOG_ENV);
  addon.eval("ns.GetModule('QuestLog').Open()");
  const [inset, pad, , gap] = layout(addon);
  const title = addon.frame("Vanguard_QuestLog.title"), count = addon.frame("Vanguard_QuestLog.count");
  expect([title.text, title.font.size, isTok(addon, title.textColor, "text")], "Quest log, in the display role and the text colour (gold is for content)").toEqual(["Quest log", addon.eval("return ns.Theme.RoleSize('display')"), true]);
  expect([count.text, count.font.size, isTok(addon, count.textColor, "text2")], "the quest count beside it in small text2").toEqual(["3 quests", addon.eval("return ns.Theme.RoleSize('small')"), true]);
  const offsets = addon.eval(`local f, t, c = Vanguard_QuestLog, Vanguard_QuestLog.title, Vanguard_QuestLog.count
    return { t:GetLeft() - f:GetLeft(), (t:GetTop() + t:GetBottom()) / 2 - f:GetTop(), c:GetLeft() - t:GetRight() }`);
  expect(offsets, "T.SPACE.pad in (it was 14), centred T.CONTROL.inset down on the close button's line, the count T.SPACE.gap + 2 right of it").toEqual([pad, -inset, gap + 2]);
  const close = addon.eval(`local f, c = Vanguard_QuestLog, Vanguard_QuestLog.close
    local p, inset = c.__points.CENTER, ns.Theme.PixelRound(f, ns.Theme.CONTROL.inset)
    return { p.rel == f, p.relPoint, p.x + inset, p.y + inset, c:IsShown() }`);
  expect(close, "the X where T.PlaceClose puts every window's").toEqual([true, "TOPRIGHT", 0, 0, true]);
  expect(addon.eval("local n = 0 for _, name in ipairs(UISpecialFrames) do if name == 'Vanguard_QuestLog' then n = n + 1 end end return n"), "Escape closes it, wired once").toBe(1);
  addon.click("Vanguard_QuestLog.close");
  expect(addon.eval("return Vanguard_QuestLog:IsShown()"), "the X hides the window").toBe(false);
  addon.eval("ns.GetModule('QuestLog').Open()");
  expect(fillAlpha(addon, "Vanguard_QuestLog"), "the panel is T.ALPHA.opaque").toBe(addon.eval("return ns.Theme.ALPHA.opaque"));
});
it("quest log: the faction crest is a watermark behind the top-right corner, as in the quest dialog, and the details buttons sit on the control scale", () => {
  const addon = loggedIn(TRACK_ENV + QLOG_ENV + QUEST_ENV);
  addon.eval("ns.GetModule('QuestLog').Open()");
  const [, pad, col, gap, , buttonH, , watermark, wash] = layout(addon);
  // A window's crest: size, layer, shown, alpha, and where it sits in the window.
  const mark = (name) => addon.eval(`local c = ${name}.crest local p = c.__points.TOPRIGHT
    return { c:GetWidth(), c:GetHeight(), c.__layer, c:IsShown(), c.__vertexColor[4], p.rel == ${name}, p.relPoint, p.x, p.y }`);
  const expected = [watermark, watermark, "BORDER", true, wash, true, "TOPRIGHT", -col, -6];
  expect(mark("Vanguard_QuestLog"), "T.CREST.watermark square at T.CREST.wash alpha, behind the window's content, T.SPACE.col in from the corner").toEqual(expected);
  addon.fire("GOSSIP_SHOW");
  expect(mark("Vanguard_QuestDialog"), "the quest dialog's is the same").toEqual(expected);
  expect(isTok(addon, addon.eval("return Vanguard_QuestLog.crest.__vertexColor"), "allianceCrest"), "an Alliance character's crest is in the Alliance gold").toBe(true);
  const buttons = addon.eval(`local f, out = Vanguard_QuestLog, {}
    for _, key in ipairs({ "track", "share", "abandon", "map" }) do local b = f.buttons[key] out[#out + 1] = { b:GetWidth(), b:GetHeight(), b:GetLeft() - f.detailScroll:GetLeft(), b:GetBottom() - f:GetBottom() } end
    return out`);
  expect(buttons.map((b) => b[1]), "every button is T.BUTTON_H tall").toEqual([buttonH, buttonH, buttonH, buttonH]);
  expect(buttons.map((b) => [b[0], b[2]]), "four buttons 81 wide: Abandon alone at the details column's left edge, Track, Share and Map in a row ending at its right").toEqual([[81, 4 * 81 + 3 * gap - 3 * 81 - 2 * gap], [81, 4 * 81 + 3 * gap - 2 * 81 - gap], [81, 0], [81, 4 * 81 + 3 * gap - 81]]);
  expect(buttons.map((b) => b[3]), "a pad up from the window's foot").toEqual([pad, pad, pad, pad]);
  expect(addon.eval("local f = Vanguard_QuestLog return f.buttons.map:GetRight() - f.detailScroll:GetRight()"), "the last one ends where the details column does").toBe(0);
  // H66-f-9: the details' thumb sits ns.ScrollView's T.SPACE.col right of the column, so the window leaves that and the pad.
  expect(addon.eval("local f = Vanguard_QuestLog return f:GetRight() - f.detailScroll:GetRight()"), "the column's thumb column and the pad line are inside the window").toBe(addon.eval("return ns.Theme.SPACE.col") + pad);
});
it("quest log: the watermark follows the faction look, in both reading windows", () => {
  const addon = loggedIn(TRACK_ENV + QLOG_ENV + QUEST_ENV);
  // Whether the log's crest and the dialog's crest show.
  // The history line: shown, text.
  const shown = () => addon.eval("return { Vanguard_QuestLog.crest:IsShown(), Vanguard_QuestDialog.crest:IsShown() }");
  expect(shown(), "shown by default (Crest only)").toEqual([true, true]);
  addon.eval('ns.Theme.Settings().faction = "off" ns.Theme.Refresh()');
  expect(shown(), "hidden at once while the faction look is Off").toEqual([false, false]);
  addon.eval('ns.Theme.Settings().faction = "crest" ns.Theme.Refresh()');
  expect(shown(), "and back").toEqual([true, true]);
});
it("quest log: zone headers are collapsible section headers, in capitals with a chevron, and folding keeps across redraws", () => {
  const addon = loggedIn(TRACK_ENV + QLOG_ENV);
  addon.eval("ns.GetModule('QuestLog').Open()");
  const [, , , gap, , , row] = layout(addon);
  // A zone header: its text, chevron file, folded flag, height, and its left and top from the list.
  const zone = (i) => addon.eval(`local z = Vanguard_QuestLog.zones[${i}]
    return { z.text:GetText(), z.chevron.__texture:match("%a+$"), z.collapsed, z:GetHeight(), z:GetLeft() - Vanguard_QuestLog.list:GetLeft(), Vanguard_QuestLog.list:GetTop() - z:GetTop() }`);
  expect(zone(1), "the first zone: capitals, the open chevron, an 18 px band, T.SPACE.gap in from the list's edge at its top").toEqual(["TEST-ONLY VALE", "Down", false, 18, gap, 0]);
  expect(zone(2), "the second sits a gap under the last quest of the first (18 + 2 rows + 8)").toEqual(["TEST-ONLY HILLS", "Down", false, 18, gap, 18 + 2 * row + gap]);
  const look = addon.frame("Vanguard_QuestLog.zones[1].text");
  expect([look.font.size, isTok(addon, look.textColor, "muted")], "the header text is small muted (the options cards' style), not gold").toEqual([addon.eval("return ns.Theme.RoleSize('small')"), true]);
  logZone(addon, 1);
  expect([zone(1)[1], zone(1)[2], questLog(addon).lines, addon.eval("return ns.GetModule('QuestLog').collapsed['TEST-ONLY Vale']")], "a click folds it: the chevron turns Right and its quests go").toEqual(["Right", true, ["[3] TEST-ONLY Far"], true]);
  addon.fire("QUEST_LOG_UPDATE");
  addon.update(0);
  expect([zone(1)[1], zone(2)[5], questLog(addon).lines.length], "a redraw from the game keeps it folded; the next zone moved up under the folded one").toEqual(["Right", 18 + gap, 1]);
  logZone(addon, 1);
  expect([zone(1)[1], zone(1)[2], questLog(addon).lines.length, addon.eval("return ns.GetModule('QuestLog').collapsed['TEST-ONLY Vale']")], "a second click opens it again").toEqual(["Down", false, 3, null]);
  logZone(addon, 2);
  expect([zone(2)[1], questLog(addon).lines], "folding the second zone leaves the first one open").toEqual(["Right", ["[8] TEST-ONLY Wolves", "[12] TEST-ONLY Letter"]]);
});
it("quest log: the chosen quest's line shows the rail and wash of W.Row, the others only the hover wash; the lines are a row tall", () => {
  const addon = loggedIn(TRACK_ENV + QLOG_ENV);
  addon.eval("ns.GetModule('QuestLog').Open()");
  const [, , , , , , row] = layout(addon);
  // A line's selected look: { rail shown, rail width in screen pixels, wash shown, wash alpha, height, selected }.
  const mark = (i) => addon.eval(`local b = Vanguard_QuestLog.lines[${i}]
    return { b.rail:IsShown(), b.rail:GetWidth() / ns.Theme.Pixel(b), b.wash:IsShown(), b.wash.__vertexColor[4], b:GetHeight(), b.selected }`);
  expect([mark(1), mark(2)], "the first quest is chosen: the 2-pixel rail and the opaque fill on it alone; every line is T.ROW.height").toEqual([[true, 2, true, 1, row, true], [false, 2, false, 1, row, false]]);
  expect([isTok(addon, addon.eval("return Vanguard_QuestLog.lines[1].rail.__vertexColor"), "accentText"), isTok(addon, addon.eval("return Vanguard_QuestLog.lines[1].wash.__vertexColor"), "controlHover")], "the rail is accentText, the fill controlHover").toEqual([true, true]);
  logLine(addon, 3);
  expect([mark(1)[0], mark(2)[0], mark(3)[0], mark(3)[5]], "choosing the third moves the mark").toEqual([false, false, true, true]);
  addon.eval("ns.Theme.SetAccent(0.1, 0.2, 0.3)");
  expect(isTok(addon, addon.eval("return Vanguard_QuestLog.lines[3].rail.__vertexColor"), "accentText"), "and it follows an accent change").toBe(true);
  expect(addon.eval("return ns.Theme.RowParts(Vanguard_QuestLog.lines[2]).hover:GetParent() == Vanguard_QuestLog.lines[2]"), "W.Row's hover wash is on the line").toBe(true);
  expect(addon.eval("return Vanguard_QuestLog.lines[1].text:GetText()"), "no numbers in the log").toBe("[8] TEST-ONLY Wolves");
});
it("quest log: a ready quest has the log's check in the good color, and a quest in progress has no mark", () => {
  const addon = loggedIn(TRACK_ENV + QLOG_ENV);
  addon.eval("ns.GetModule('QuestLog').Open()");
  const icons = addon.eval(`local f, out = Vanguard_QuestLog, {}
    for i = 1, f.lines.used do local b = f.lines[i] out[i] = { b.icon:IsShown(), tostring(b.icon.__texture):match("[^\\\\]+$"), b.icon.__vertexColor } end
    return out`);
  expect(icons.map((i) => [i[0], i[1]]), "the letter (ready to turn in) has the check; the wolves and the far quest none").toEqual([[false, "nil"], [true, "Check"], [false, "nil"]]);
  expect(isTok(addon, icons[1][2], "good"), "the check is in the good color, as the tracker's ready line").toBe(true);
});
// TEST-ONLY counters: how often the tracker and the quest log rebuild (__rebuilds.tracker, __rebuilds.log).
const COUNT_REBUILDS = `__rebuilds = { tracker = 0, log = 0 }
  local QT, QL = ns.GetModule("QuestTracker"), ns.GetModule("QuestLog")
  local tracker, log = QT.Refresh, QL.Refresh
  QT.Refresh = function(...) __rebuilds.tracker = __rebuilds.tracker + 1 return tracker(...) end
  QL.Refresh = function(...) __rebuilds.log = __rebuilds.log + 1 return log(...) end`;
// The rebuilds counted since the last look (then forgets them).
const rebuilds = (addon) => addon.eval("local r = __rebuilds __rebuilds = { tracker = 0, log = 0 } return r");
it("quest bursts: many quest log updates in one frame rebuild the tracker and the open log once", () => {
  const addon = loggedIn(TRACK_ENV + QLOG_ENV);
  addon.eval(COUNT_REBUILDS);
  for (let i = 0; i < 20; i++) addon.fire("QUEST_LOG_UPDATE");
  expect(rebuilds(addon), "nothing rebuilds within the frame of the burst (the log is closed)").toEqual({ tracker: 0, log: 0 });
  addon.eval("__quests[90051].title = 'TEST-ONLY Wolves, renamed'");
  addon.update(0);
  expect([rebuilds(addon), addon.eval("return Vanguard_QuestTrackerFrame.blocks[1].title:GetText()")], "the next frame: one tracker rebuild, with the news").toEqual([{ tracker: 1, log: 0 }, "[8] TEST-ONLY Wolves, renamed"]);
  addon.eval("ns.GetModule('QuestLog').Open()");
  rebuilds(addon);
  for (let i = 0; i < 20; i++) addon.fire("QUEST_LOG_UPDATE");
  addon.update(0);
  addon.update(0);
  expect(rebuilds(addon), "with the log open: one rebuild of each").toEqual({ tracker: 1, log: 1 });
  addon.fire("QUEST_LOG_UPDATE");
  addon.eval("Vanguard_QuestLog:Hide()");
  addon.update(0);
  expect(rebuilds(addon).log, "a log closed before the next frame isn't re-rendered").toBe(0);
});
it("quest tracker: nearest first puts a quest on another continent last, whatever distance it reports", () => {
  const addon = loggedIn(UNITS_ENV + TRACK_ENV, { savedVariables: "VanguardDB.profiles = { Default = { QuestTracker = { order = 'nearest' } } }" });
  addon.eval("C_QuestLog.GetDistanceSqToQuest = function(id) if id == 90052 then return 0, false end return __quests[id].dist, true end");
  addon.eval("__wfgStub.advance(1.25)");
  expect(tracker(addon).blocks.map((b) => b[0])[0], "the 0-away off-continent letter is not first").toBe("[8] TEST-ONLY Wolves");
});
it("quest tracker: the nearest-first sort ticks only while that order is on", () => {
  const addon = loggedIn(TRACK_ENV);
  // Whether the tracker's sort is a job on the shared ticker.
  const ticking = () => addon.eval("return ns.ticker.vgJobs['quest tracker sort'] ~= nil");
  expect(ticking(), "in the game's order, no sort ticker").toBe(false);
  addon.eval("ns.GetModule('QuestTracker').settings.order = 'nearest' ns.GetModule('QuestTracker').ApplyOrder()");
  expect([ticking(), addon.eval("return Vanguard_QuestTrackerFrame.blocks[1].title:GetText()")], "nearest first: it ticks, and the tracker is re-sorted at once").toEqual([true, "[12] TEST-ONLY Letter"]);
  addon.eval("ns.GetModule('QuestTracker').settings.order = 'game' ns.GetModule('QuestTracker').ApplyOrder()");
  expect([ticking(), addon.eval("return Vanguard_QuestTrackerFrame.blocks[1].title:GetText()")], "back to the game's order: no ticker, the game's order").toEqual([false, "[8] TEST-ONLY Wolves"]);
});
// The game's quest log keys after the module is switched off in a fight and, with `keysChange`, the keys change in the same fight.
const keysAfterOffInFight = (keysChange) => {
  const addon = loggedIn(TRACK_ENV + QLOG_ENV);
  addon.eval("__wfgStub.inCombat = true");
  addon.fire("PLAYER_REGEN_DISABLED");
  addon.eval('ns.SetModuleEnabled("QuestLog", false)');
  if (keysChange) addon.fire("UPDATE_BINDINGS");
  setCombat(addon, false);
  return addon.eval("return { __overrides.L or false, ns.ModuleLive('QuestLog') }");
};
it("H48-4-R1 quest log: switched off in a fight, the quest log key goes back to the game", () => {
  expect(keysAfterOffInFight(false)).toEqual([false, false]);
});
it("H48-4-R1 quest log: a key change later in that fight does not bind the key to the stopped module", () => {
  expect(keysAfterOffInFight(true)).toEqual([false, false]);
});
it("H48-4-R1 quest log: a key change in a fight binds the new keys when the module still runs", () => {
  const addon = loggedIn(TRACK_ENV + QLOG_ENV);
  addon.eval('__wfgStub.inCombat = true __keys = { "K" }');
  addon.fire("PLAYER_REGEN_DISABLED");
  addon.fire("UPDATE_BINDINGS");
  setCombat(addon, false);
  expect(addon.eval("return __overrides"), "the keys move once the fight ends").toEqual({ K: "Vanguard_QuestLogToggle:LeftButton" });
});
it("quest log: keys follow rebinding, /vg quests, closing, and switched off", () => {
  const addon = loggedIn(TRACK_ENV + QLOG_ENV);
  addon.eval('__keys = { "K" }');
  addon.fire("UPDATE_BINDINGS");
  expect(addon.eval("return __overrides"), "a new key for the quest log moves with it").toEqual({ K: "Vanguard_QuestLogToggle:LeftButton" });
  addon.slash("quests");
  expect(addon.eval("return Vanguard_QuestLog:IsShown()"), "/vg quests opens it").toBe(true);
  addon.eval("Vanguard_QuestLog.close.__scripts.OnClick(Vanguard_QuestLog.close)");
  addon.slash("quests");
  addon.slash("quests");
  expect(addon.eval("local listed = false for _, name in ipairs(UISpecialFrames) do listed = listed or name == 'Vanguard_QuestLog' end return { Vanguard_QuestLog:IsShown(), listed }"), "the close button and /vg quests close it; Escape too").toEqual([false, true]);
  const off = loggedIn(TRACK_ENV + QLOG_ENV, { savedVariables: "VanguardDB.profiles = { Default = { QuestLog = { own = false } } }" });
  off.slash("quests");
  expect([off.eval("return Vanguard_QuestLog == nil and next(__overrides) == nil"), chatHas(off, /quest log is off/)], "switched off: the game's quest log key stays the game's").toEqual([true, true]);
});
// TEST-ONLY game quest log toggle (what the quest log micro button calls) and the game's map window it opens.
const TOGGLE_ENV = `
  hooksecurefunc = function(a, b, c)
    if type(a) == "table" then local orig = a[b] a[b] = function(...) local r = orig(...) c(...) return r end
    else local orig = _G[a] _G[a] = function(...) orig(...) b(...) end end
  end
  __game = 0
  WorldMapFrame = CreateFrame("Frame", "WorldMapFrame", UIParent) WorldMapFrame:Hide()
  function ToggleQuestLog() __game = __game + 1 if WorldMapFrame then if WorldMapFrame:IsShown() then WorldMapFrame:Hide() else WorldMapFrame:Show() end end end
`;
// The fill opacity of the panel painted on a frame: its background (the theme's white texture on the frame's
// BACKGROUND layer, not the shadow under it).
const fillAlpha = (addon, lua) => addon.eval(`local f = ${lua}
  for _, w in ipairs(__wfgStub.frames) do
    if w.__parent == f and w.__kind == "Texture" and w.__layer == "BACKGROUND" and w.__texture == ns.Theme.WHITE and (w.__sublevel or 0) == 0 then return w.__vertexColor[4] end
  end`);
it("windows are opaque: game windows, the quest log and the options window (under a short page too); tooltips keep the theme's", () => {
  const addon = loggedIn(TRACK_ENV + QLOG_ENV + WINDOWS_ENV);
  addon.eval("MerchantFrame:Show()");
  addon.slash("quests");
  addon.slash("");
  addon.eval('ns.Options.Show("feedback")');
  const opaque = ["MerchantFrame", "Vanguard_QuestLog", "Vanguard_Options"].map((name) => fillAlpha(addon, name));
  expect(opaque, "a skinned game window, the quest log and the options window: no world shows through").toEqual([1, 1, 1]);
  const page = addon.eval(`local f, child = Vanguard_Options, nil
    for _, w in ipairs(__wfgStub.frames) do if w.__kind == "ScrollFrame" and w:IsVisible() and w:GetParent() == f then child = w.child end end
    return { child:GetBottom() > f:GetBottom(), f:GetHeight() == ns.Theme.PixelRound(f, 810, true) }`);
  expect(page, "the Feedback page ends above the window's foot; the opaque fill covers the window (810 tall on the 1080 screen, pixel-rounded) to its edges").toEqual([true, true]);
  expect(fillAlpha(addon, "GameTooltip"), "tooltips keep the theme's panel opacity").toBe(addon.eval("return select(4, ns.Theme.RGB('panel'))"));
});
it("quest log: the game's quest log button opens Vanguard's log instead of the game's", () => {
  const addon = loggedIn(TRACK_ENV + QLOG_ENV + TOGGLE_ENV);
  // The state of Vanguard's log and the game's map after a press of the micro button.
  const press = () => { addon.eval("ToggleQuestLog()"); return addon.eval("return { Vanguard_QuestLog:IsShown(), WorldMapFrame:IsShown(), __game }"); };
  expect(press(), "the button opens this log, and the game's window it opened is put away").toEqual([true, false, 1]);
  expect(press(), "pressed again it closes this log").toEqual([false, false, 2]);
  addon.eval("WorldMapFrame:Show()");
  expect(press(), "a map the player had open: the game's toggle closes it, and this log opens").toEqual([true, false, 3]);
  const off = loggedIn(TRACK_ENV + QLOG_ENV + TOGGLE_ENV, { savedVariables: "VanguardDB.profiles = { Default = { QuestLog = { own = false } } }" });
  off.eval("ToggleQuestLog()");
  expect(off.eval("return { Vanguard_QuestLog == nil, WorldMapFrame:IsShown() }"), "with Vanguard's log off, the button is the game's").toEqual([true, true]);
  const bare = loggedIn(TRACK_ENV + QLOG_ENV + TOGGLE_ENV + "WorldMapFrame = nil");
  bare.eval("ToggleQuestLog()");
  expect(bare.eval("return Vanguard_QuestLog:IsShown()"), "a client without the map window is fine").toBe(true);
  const none = loggedIn(TRACK_ENV + QLOG_ENV + "ToggleQuestLog = nil");
  expect(none.eval("return Vanguard_QuestLog ~= nil and ToggleQuestLog == nil"), "a client without the toggle loads cleanly").toBe(true);
});
// A1-2 (M12): the panel manager refuses addon code in a fight, so the hook must not ask it to close the map there.
it("A1-2: in a fight the game's quest log button opens Vanguard's log and leaves the game's window to the game", () => {
  const addon = loggedIn(TRACK_ENV + QLOG_ENV + TOGGLE_ENV);
  // The state of Vanguard's log and the game's map after a press of the micro button.
  const press = () => { addon.eval("ToggleQuestLog()"); return addon.eval("return { Vanguard_QuestLog:IsShown(), WorldMapFrame:IsShown() }"); };
  addon.world.combat(true);
  expect(press(), "this log opens; the game's window stays, as an addon may not close it in a fight").toEqual([true, true]);
  expect(press(), "pressed again: the game closes its own window and this log closes").toEqual([false, false]);
  addon.world.combat(false);
  expect(press(), "after the fight the game's window is put away again").toEqual([true, false]);
});
it("nameplates: a gold ! by units your quests need", () => {
  const env = "__related = { nameplate1 = true, nameplate2 = { __secret = true } } C_QuestLog = { UnitIsRelatedToActiveQuest = function(unit) return __related[unit] end }";
  const addon = loggedIn(UNITS_ENV + PLATE_ENV + CLICK_LUA + env);
  addon.fire("NAME_PLATE_UNIT_ADDED", "nameplate1");
  addon.fire("NAME_PLATE_UNIT_ADDED", "nameplate2");
  // A plate's quest mark: shown, its icon, its color.
  const mark = (unit) => addon.eval(`local q = ns.FrameState('vgPlate')[__plates.${unit}].quest return { q:IsShown(), q.__texture, q.__vertexColor }`);
  const one = mark("nameplate1");
  expect([one[0], /Icons\\QuestBang$/.test(one[1]), isTok(addon, one[2], "gold")], "a quest unit gets the gold !").toEqual([true, true, true]);
  expect(addon.eval("return ns.FrameState('vgPlate')[__plates.nameplate1].quest.__points.LEFT.rel == ns.FrameState('vgPlate')[__plates.nameplate1].name"), "just right of its name").toBe(true);
  expect(mark("nameplate2")[0], "a hidden answer counts as no").toBe(false);
  addon.eval("__related.nameplate1 = nil");
  addon.fire("QUEST_LOG_UPDATE");
  addon.eval("__wfgStub.advance(1)");
  expect(mark("nameplate1")[0], "it goes when your quests no longer need the unit").toBe(false);
  addon.eval("__related.nameplate1 = true");
  addon.slash("");
  addon.eval('__click("Nameplates")');
  addon.eval('__click("A gold ! by units your quests need")');
  expect(mark("nameplate1")[0], "the switch turns the marks off at once").toBe(false);
  const bare = loggedIn(UNITS_ENV + PLATE_ENV + "C_QuestLog = nil");
  bare.fire("NAME_PLATE_UNIT_ADDED", "nameplate1");
  expect(bare.eval("return ns.FrameState('vgPlate')[__plates.nameplate1].quest:IsShown()"), "a client that can't say shows none").toBe(false);
});
// TEST-ONLY unit tooltip data for plates: __tips[unit] is what C_TooltipInfo.GetUnit answers; __tipCalls counts the asks.
const TIPS_ENV = `
  __tips, __tipCalls, __related = {}, 0, {}
  C_QuestLog = { UnitIsRelatedToActiveQuest = function(unit) return __related[unit] end }
  C_TooltipInfo = { GetUnit = function(unit) __tipCalls = __tipCalls + 1 if __tipError then error("TEST-ONLY tooltip failure") end return __tips[unit] end }
  __kinds = Enum.TooltipDataLineType
`;
// Gives nameplate1's tooltip data lines of the given Enum.TooltipDataLineType names (as Lua), and says whether its quest mark shows.
const tipMark = (addon, lines) => {
  addon.eval(`__tips.nameplate1 = { lines = { ${lines} } } ns.GetModule("Nameplates").RefreshAll()`);
  return addon.eval("return ns.FrameState('vgPlate')[__plates.nameplate1].quest:IsShown()");
};
it("nameplates: the client's tooltip data marks units your quests need, with Vanguard's quest mark", () => {
  const addon = loggedIn(UNITS_ENV + PLATE_ENV + CLICK_LUA + TIPS_ENV);
  addon.fire("NAME_PLATE_UNIT_ADDED", "nameplate1");
  expect(tipMark(addon, "{ type = __kinds.UnitName, leftText = 'TEST-ONLY Wolf' }"), "a tooltip with no quest line: no mark").toBe(false);
  expect(tipMark(addon, "{ type = __kinds.UnitName }, { type = __kinds.QuestTitle, leftText = 'TEST-ONLY Wolves' }, { type = __kinds.QuestObjective }"), "a quest title and objective: the mark").toBe(true);
  const q = addon.eval("local q = ns.FrameState('vgPlate')[__plates.nameplate1].quest return { q.__texture, q.__vertexColor }");
  expect([/Icons\\QuestBang$/.test(q[0]), isTok(addon, q[1], "gold")], "the generated QuestBang icon, in the gold token").toEqual([true, true]);
  expect(tipMark(addon, "{ type = __kinds.QuestObjective }"), "an objective alone is enough").toBe(true);
  expect(tipMark(addon, "{ type = __kinds.QuestPlayer, leftText = 'TEST-ONLY Friend' }"), "a party member's name alone is not your quest").toBe(false);
  addon.eval("__related.nameplate1 = true __tips.nameplate1 = nil ns.GetModule('Nameplates').RefreshAll()");
  expect(addon.eval("return { ns.FrameState('vgPlate')[__plates.nameplate1].quest:IsShown(), __tipCalls > 0 }")[0], "the client's own answer still marks without asking the tooltip").toBe(true);
  addon.eval("__related.nameplate1 = false");
  expect(tipMark(addon, "{ type = __kinds.QuestObjective }"), "the client saying no does not hide a quest line in the tooltip").toBe(true);
});
it("nameplates: a player's plate never asks for its tooltip (each ask is a new table, and a city adds player plates all the time)", () => {
  const addon = loggedIn(UNITS_ENV + PLATE_ENV + TIPS_ENV);
  addon.eval("__tips.nameplate2 = { lines = { { type = __kinds.QuestObjective } } } __tipCalls = 0");
  addon.fire("NAME_PLATE_UNIT_ADDED", "nameplate2");
  expect(addon.eval("return { __tipCalls, ns.FrameState('vgPlate')[__plates.nameplate2].quest:IsShown() }"), "a player: no ask, no mark").toEqual([0, false]);
  addon.eval("UnitIsPlayer = function() return { __secret = true } end ns.GetModule('Nameplates').RefreshAll()");
  expect(addon.eval("return { __tipCalls > 0, ns.FrameState('vgPlate')[__plates.nameplate2].quest:IsShown() }"), "a hidden player answer is not judged: its tooltip is still read").toEqual([true, true]);
});
it("nameplates: a hidden or missing tooltip answer means no quest mark, and nothing is compared", () => {
  const addon = loggedIn(UNITS_ENV + PLATE_ENV + CLICK_LUA + TIPS_ENV);
  addon.fire("NAME_PLATE_UNIT_ADDED", "nameplate1");
  const secret = "{ __secret = true }";
  expect(tipMark(addon, `{ type = ${secret} }`), "a line whose type is hidden").toBe(false);
  expect(tipMark(addon, secret), "a hidden line").toBe(false);
  expect(tipMark(addon, "'text'"), "a line that is not a table").toBe(false);
  addon.eval("__tips.nameplate1 = { __secret = true } ns.GetModule('Nameplates').RefreshAll()");
  expect(addon.eval("return ns.FrameState('vgPlate')[__plates.nameplate1].quest:IsShown()"), "hidden tooltip data").toBe(false);
  addon.eval("__tips.nameplate1 = { lines = { __secret = true } } ns.GetModule('Nameplates').RefreshAll()");
  expect(addon.eval("return ns.FrameState('vgPlate')[__plates.nameplate1].quest:IsShown()"), "hidden lines").toBe(false);
  addon.eval("__tips.nameplate1 = { lines = 5 } ns.GetModule('Nameplates').RefreshAll()");
  expect(addon.eval("return ns.FrameState('vgPlate')[__plates.nameplate1].quest:IsShown()"), "lines that are no list").toBe(false);
  addon.eval("__tips.nameplate1 = 5 ns.GetModule('Nameplates').RefreshAll()");
  expect(addon.eval("return ns.FrameState('vgPlate')[__plates.nameplate1].quest:IsShown()"), "data that is no table").toBe(false);
  addon.eval("__tips.nameplate1 = { lines = { { type = __kinds.QuestObjective } } } __tipError = true ns.GetModule('Nameplates').RefreshAll()");
  expect(addon.eval("return ns.FrameState('vgPlate')[__plates.nameplate1].quest:IsShown()"), "a call that errors").toBe(false);
  addon.eval("__tipError = nil C_TooltipInfo.GetUnit = nil ns.GetModule('Nameplates').RefreshAll()");
  expect(addon.eval("return ns.FrameState('vgPlate')[__plates.nameplate1].quest:IsShown()"), "a client without the call").toBe(false);
  addon.eval("C_TooltipInfo = nil ns.GetModule('Nameplates').RefreshAll()");
  expect(addon.eval("return ns.FrameState('vgPlate')[__plates.nameplate1].quest:IsShown()"), "a client without the namespace").toBe(false);
  addon.eval("C_TooltipInfo = { GetUnit = function() return { lines = { { type = 8 } } } end } Enum.TooltipDataLineType = nil ns.GetModule('Nameplates').RefreshAll()");
  expect(addon.eval("return ns.FrameState('vgPlate')[__plates.nameplate1].quest:IsShown()"), "a client without the line types").toBe(false);
});
it("nameplates: quest changes repaint the marks once a frame, from the quest log and from unit quest events", () => {
  const addon = loggedIn(UNITS_ENV + PLATE_ENV + CLICK_LUA + TIPS_ENV);
  addon.fire("NAME_PLATE_UNIT_ADDED", "nameplate1");
  // Whether nameplate1's quest mark shows.
  const shown = () => addon.eval("return ns.FrameState('vgPlate')[__plates.nameplate1].quest:IsShown()");
  expect(shown(), "added with no quest line").toBe(false);
  addon.eval("__tips.nameplate1 = { lines = { { type = __kinds.QuestObjective } } } __tipCalls = 0");
  addon.fire("QUEST_LOG_UPDATE");
  addon.fire("UNIT_QUEST_LOG_CHANGED", "player");
  addon.fire("QUEST_LOG_UPDATE");
  expect([shown(), addon.eval("return __tipCalls")], "nothing until the next frame").toEqual([false, 0]);
  addon.eval("__wfgStub.advance(1)");
  expect([shown(), addon.eval("return __tipCalls")], "then one repaint for the burst: the NPC's plate asked once (the player's never is)").toEqual([true, 1]);
  addon.eval("__tips.nameplate1 = nil");
  addon.fire("UNIT_QUEST_LOG_CHANGED", "player");
  addon.eval("__wfgStub.advance(1)");
  expect(shown(), "a unit quest event alone repaints").toBe(false);
  addon.eval("__tips.nameplate1 = { lines = { { type = __kinds.QuestTitle } } }");
  addon.fire("NAME_PLATE_UNIT_REMOVED", "nameplate1");
  addon.fire("NAME_PLATE_UNIT_ADDED", "nameplate1");
  expect(shown(), "a plate added later asks at once").toBe(true);
});
// TEST-ONLY quest and gossip windows that color their text for parchment (dark brown), as the game does.
const PARCHMENT_ENV = `
  hooksecurefunc = function(a, b, c)
    if type(a) == "table" then local orig = a[b] a[b] = function(...) local r = orig(...) c(...) return r end
    else local orig = _G[a] _G[a] = function(...) orig(...) b(...) end end
  end
  QuestFrame = CreateFrame("Frame", "QuestFrame", UIParent) QuestFrame:Hide()
  for _, name in ipairs({ "QuestInfoDescriptionText", "QuestInfoTitleHeader" }) do QuestFrame:CreateFontString(name) _G[name] = __wfgStub.frames[#__wfgStub.frames] end
  function QuestFrame_SetTextColor(fs) fs:SetTextColor(0.2, 0.1, 0) end
  function QuestFrame_SetTitleTextColor(fs) fs:SetTextColor(0.2, 0.1, 0) end
  function QuestInfo_Display() QuestInfoDescriptionText:SetTextColor(0.2, 0.1, 0) end
  -- The turn-in page's money line, and the game's own colouring of it (QuestFrame.lua QuestFrameProgressItems_Update):
  -- black when you can't afford it, dark grey when you can, direct SetTextColor calls.
  QuestFrame:CreateFontString("QuestProgressRequiredMoneyText") QuestProgressRequiredMoneyText = __wfgStub.frames[#__wfgStub.frames]
  function QuestFrameProgressItems_Update()
    if QuestProgressRequiredMoneyText then QuestProgressRequiredMoneyText:SetTextColor(0, 0, 0) end
  end
  GossipFrame = CreateFrame("Frame", "GossipFrame", UIParent) GossipFrame:Hide()
  GossipFrame.GreetingPanel = CreateFrame("Frame", nil, GossipFrame)
  local box = CreateFrame("Frame", nil, GossipFrame.GreetingPanel)
  GossipFrame.GreetingPanel.ScrollBox = box
  local greeting = CreateFrame("Frame", nil, box) greeting.GreetingText = greeting:CreateFontString()
  local option = CreateFrame("Button", nil, box) option.label = option:CreateFontString()
  option.GetFontString = function(self) return self.label end
  __lines = { greeting, option }
  function box:ForEachFrame(fn) for _, f in ipairs(__lines) do fn(f) end end
  function box:Update() for _, f in ipairs(__lines) do (f.GreetingText or f.label):SetTextColor(0.2, 0.1, 0) end end
`;
it("game windows: quest and gossip text stays readable on the dark panel", () => {
  // The game's quest window dressed (Vanguard's quest dialog, which stands in for it, off).
  const addon = loggedIn(PARCHMENT_ENV, { savedVariables: "VanguardDB.profiles.Default = { modules = { QuestDialog = false } }" });
  addon.eval("QuestInfo_Display()");
  expect([isTok(addon, addon.eval("return QuestInfoDescriptionText.__textColor"), "text"), isTok(addon, addon.eval("return QuestInfoTitleHeader.__textColor"), "text")], "quest text and the headings (the quest's name too) go light after the game colors them").toEqual([true, true]);
  addon.eval("QuestInfoTitleHeader:SetTextColor(0.2, 0.1, 0) QuestFrame_SetTitleTextColor(QuestInfoTitleHeader)");
  expect(isTok(addon, addon.eval("return QuestInfoTitleHeader.__textColor"), "text"), "and when the game recolors a heading on its own").toBe(true);
  addon.eval("QuestFrameProgressItems_Update()");
  expect(isTok(addon, addon.eval("return QuestProgressRequiredMoneyText.__textColor"), "text"), "the turn-in page's money line goes light after the game colours it black").toBe(true);
  addon.eval("QuestProgressRequiredMoneyText = nil QuestFrameProgressItems_Update()");
  expect(addon.eval("return #ns.errors"), "a client without that line is fine").toBe(0);
  addon.eval("local fs = QuestFrame:CreateFontString() QuestFrame_SetTextColor(fs) __fs = fs");
  expect(isTok(addon, addon.eval("return __fs.__textColor"), "text"), "any text the game colors for parchment is lightened").toBe(true);
  addon.eval("GossipFrame.GreetingPanel.ScrollBox:Update()");
  expect(addon.eval("return { __lines[1].GreetingText.__textColor[1] > 0.5, __lines[2].label.__textColor[1] > 0.5 }"), "the gossip greeting and options are light after each redraw").toEqual([true, true]);
  addon.eval("QuestInfoDescriptionText:SetTextColor(0, 0, 0) QuestFrame:Show()");
  expect(isTok(addon, addon.eval("return QuestInfoDescriptionText.__textColor"), "text"), "and when the window shows").toBe(true);
  const off = loggedIn(PARCHMENT_ENV, { savedVariables: "VanguardDB.profiles.Default = { modules = { QuestDialog = false }, Windows = { windows = false } }" });
  off.eval("QuestInfo_Display()");
  expect(off.eval("return QuestInfoDescriptionText.__textColor[1]"), "with game windows off, the game's colors stay").toBeCloseTo(0.2);
  off.eval("QuestFrameProgressItems_Update()");
  expect(off.eval("return QuestProgressRequiredMoneyText.__textColor[1]"), "and so does the turn-in money line's").toBe(0);
  expect(loggedIn("").eval("return ns.GetModule('Windows').LightGossip() == nil"), "a client without these windows is fine").toBe(true);
});
it("game windows: the game's quest and gossip windows the quest dialog hands back keep the game's text colours", () => {
  // The game colours this text for its parchment (/home/user/blizz/forever/Interface/AddOns/Blizzard_UIPanels_Game/
  // Mainline/QuestFrame.lua:682-697, QuestFrame_SetTitleTextColor and QuestFrame_SetTextColor); undressed, the
  // parchment stays, so Vanguard's light text would not read on it.
  const addon = loggedIn(PARCHMENT_ENV);
  addon.eval("ns.GetModule('QuestDialog').HandBack(true) QuestFrame:Show() GossipFrame:Show()");
  addon.eval("__fs = QuestFrame:CreateFontString() QuestFrame_SetTextColor(__fs) QuestFrame_SetTitleTextColor(QuestInfoTitleHeader) GossipFrame.GreetingPanel.ScrollBox:Update()");
  const colours = addon.eval("return { __fs.__textColor[1], QuestInfoTitleHeader.__textColor[1], __lines[1].GreetingText.__textColor[1], __lines[2].label.__textColor[1] }");
  expect(colours, "the progress text, a heading, the gossip greeting and an option keep the game's dark colour").toEqual([0.2, 0.2, 0.2, 0.2]);
});
// TEST-ONLY the shared quest texts QuestInfo_Display colours for parchment (QuestInfo.xml): the named strings, the keys of
// QuestInfoRewardsFrame, and the lines of QuestInfoObjectivesFrame.Objectives (the second one marked done by the game with
// " (Complete)", the third one hidden).
const QUEST_INFO_ENV = PARCHMENT_ENV + `
  COMPLETE = "Complete"
  local named = { "QuestInfoQuestType", "QuestInfoGroupSize", "QuestInfoTimerText", "QuestInfoRequiredMoneyText", "QuestInfoSpellObjectiveLearnLabel" }
  for _, name in ipairs(named) do QuestFrame:CreateFontString(name) end
  local rewards = CreateFrame("Frame", "QuestInfoRewardsFrame", QuestFrame)
  for _, key in ipairs({ "Header", "ItemChooseText", "ItemReceiveText", "PlayerTitleText", "QuestSessionBonusReward" }) do rewards[key] = rewards:CreateFontString() end
  rewards.XPFrame = CreateFrame("Frame", nil, rewards) rewards.XPFrame.ReceiveText = rewards.XPFrame:CreateFontString()
  local box = CreateFrame("Frame", "QuestInfoObjectivesFrame", QuestFrame) box.Objectives = {}
  local texts = { "0/8 Boars slain", "Find the key (Complete)", "Hidden line" }
  for i, text in ipairs(texts) do
    local fs = box:CreateFontString("QuestInfoObjective" .. i) fs:SetFont("TEST-ONLY-GAME", 12, "") fs:SetText(text) box.Objectives[i] = fs
  end
  box.Objectives[3]:Hide()
  function QuestInfo_Display()
    for _, name in ipairs(named) do _G[name]:SetTextColor(0.2, 0.1, 0) end
    for _, key in ipairs({ "Header", "ItemChooseText", "ItemReceiveText", "PlayerTitleText", "QuestSessionBonusReward" }) do rewards[key]:SetTextColor(0.2, 0.1, 0) end
    rewards.XPFrame.ReceiveText:SetTextColor(0.2, 0.1, 0)
    for _, fs in ipairs(box.Objectives) do fs:SetTextColor(0.2, 0.1, 0) end
  end
`;
it("game windows: the quest's rewards heading, reward lines, objective lines, timer and money line go light on the dark panel", () => {
  const off = { savedVariables: "VanguardDB.profiles.Default = { modules = { QuestDialog = false } }" };
  const addon = loggedIn(QUEST_INFO_ENV, off);
  addon.eval("QuestInfo_Display()");
  // Whether a font string (a Lua expression) ended in a theme text colour.
  const tok = (expr, name) => isTok(addon, addon.eval(`return ${expr}.__textColor`), name);
  const named = ["QuestInfoQuestType", "QuestInfoGroupSize", "QuestInfoTimerText", "QuestInfoRequiredMoneyText", "QuestInfoSpellObjectiveLearnLabel"];
  expect(named.map((n) => tok(n, "text")), "the type, group size, timer, money and learn lines are the text colour").toEqual([true, true, true, true, true]);
  // client rule: QuestInfo_ShowSpecialObjectives adds " (Complete)" to the learn line when finished (Blizzard_UIPanels_Game/Mainline/QuestInfo.lua:301-303).
  addon.eval("QuestInfoSpellObjectiveLearnLabel:SetFont('TEST-ONLY-GAME', 12, '') QuestInfoSpellObjectiveLearnLabel:SetText('Learn Spell: Fire (Complete)') QuestInfo_Display()");
  expect(tok("QuestInfoSpellObjectiveLearnLabel", "muted"), "a finished learn line is muted like a finished objective").toBe(true);
  const keys = ["Header", "ItemChooseText", "ItemReceiveText", "PlayerTitleText", "QuestSessionBonusReward", "XPFrame.ReceiveText"];
  expect(keys.map((k) => tok(`QuestInfoRewardsFrame.${k}`, "text")), "the rewards frame's heading and lines are the text colour").toEqual([true, true, true, true, true, true]);
  expect([tok("QuestInfoObjective1", "text"), tok("QuestInfoObjective2", "muted")], "an open objective is the text colour, a done one (its text says Complete) the muted one").toEqual([true, true]);
  expect(addon.eval("return QuestInfoObjective3.__textColor[1]"), "a hidden line is left as the game coloured it").toBeCloseTo(0.2);
  addon.eval("QuestInfoObjective1:SetText(nil) QuestInfoObjective2:SetText(nil) COMPLETE = nil QuestInfo_Display()");
  expect([tok("QuestInfoObjective1", "text"), tok("QuestInfoObjective2", "text"), addon.eval("return #ns.errors")], "a line with no text, or a client without the Complete word, is plain text, no error").toEqual([true, true, 0]);
  const parchment = loggedIn(QUEST_INFO_ENV, { savedVariables: "VanguardDB.profiles.Default = { modules = { QuestDialog = false }, Windows = { windows = false } }" });
  parchment.eval("QuestInfo_Display()");
  expect([parchment.eval("return QuestInfoRewardsFrame.Header.__textColor[1]"), parchment.eval("return QuestInfoObjective1.__textColor[1]")], "with game windows off, the game's parchment colours stay").toEqual([expect.closeTo(0.2), expect.closeTo(0.2)]);
});
// TEST-ONLY: the map's quest panel with its details, where QuestInfo_Display moves the shared quest text (as the game
// parents each element to the panel it shows in) and colours it for parchment.
const MAP_DETAILS_ENV = PARCHMENT_ENV + `
  local panel = CreateFrame("Frame", "QuestMapFrame", UIParent) panel:Hide()
  panel.QuestsFrame = CreateFrame("Frame", nil, panel)
  panel.QuestsFrame.DetailsFrame = CreateFrame("Frame", nil, panel.QuestsFrame)
  function QuestInfo_Display(_, parent) QuestInfoDescriptionText:SetParent(parent) QuestInfoDescriptionText:SetTextColor(0.2, 0.1, 0) end
  QuestLogQuests_Update = QuestLogQuests_Update or function() end
`;
// Shows a quest in the map's details panel, and whether its text came out light.
const lightInMap = (addon) => {
  addon.eval("QuestInfo_Display(nil, QuestMapFrame.QuestsFrame.DetailsFrame)");
  return isTok(addon, addon.eval("return QuestInfoDescriptionText.__textColor"), "text");
};
it("quest text goes light only in a window with Vanguard's dark panel, whichever group dressed it", () => {
  // A client logged in with the Game windows and World map groups on or off (Vanguard's quest log off).
  const groups = (windows, map) => loggedIn(MAP_DETAILS_ENV, { savedVariables: `VanguardDB.profiles.Default = { QuestLog = { own = false }, Windows = { windows = ${windows}, map = ${map} } }` });
  expect([lightInMap(groups(false, true)), lightInMap(groups(true, false)), lightInMap(groups(false, false))],
    "the map's panel dark (World map group on): light; on the game's parchment (that group off): the game's colours, whatever Game windows says").toEqual([true, false, false]);
});
// TEST-ONLY quest tracker parts the game builds: headers with art, a title and a
// collapse button, a list of sections, an Update the game calls, and its font objects.
const TRACKER_ENV = `
  function __header(parent)
    local h = CreateFrame("Frame", nil, parent) h:SetSize(260, 26)
    h.Background = h:CreateTexture() h.Glow = h:CreateTexture() h.Text = h:CreateFontString()
    h.MinimizeButton = CreateFrame("Button", nil, h) h.MinimizeButton.normal = h.MinimizeButton:CreateTexture()
    h.MinimizeButton.GetNormalTexture = function(self) return self.normal end
    function h:SetCollapsed(collapsed) self.collapsed = collapsed end
    -- The game's add animation (setToFinalAlpha): played, it ends by setting the band to full alpha unless stopped first.
    h.Shine = h:CreateTexture()
    h.AddAnim = { Restart = function(anim) anim.playing = true end, Stop = function(anim) anim.playing = false end,
      Finish = function(anim) if anim.playing then h.Background:SetAlpha(1) h.Shine:SetAlpha(1) anim.playing = false end end }
    function h:PlayAddAnimation() self.AddAnim:Restart() end
    return h
  end
  ObjectiveTrackerFrame.Header = __header(ObjectiveTrackerFrame)
  ObjectiveTrackerFrame.modules = { { Header = __header(ObjectiveTrackerFrame) } }
  function ObjectiveTrackerFrame:Update() end
  ObjectiveTrackerLineFont = { SetFont = function(self, ...) self.font = { ... } end }
  ObjectiveTrackerHeaderFont = { SetFont = function(self, ...) self.font = { ... } end }
`;
it("the quest tracker in the Vanguard look: flat headers, brass lines, theme arrows and font", () => {
  const addon = loggedIn(UI_ENV + TIDY_ENV + TRACKER_ENV, { savedVariables: "VanguardDB.profiles.Default = { QuestTracker = { own = false } }" });
  const head = addon.eval(`local h = ObjectiveTrackerFrame.Header
    return { h.Background.__alpha, h.Glow.__alpha, h.MinimizeButton.normal.__alpha, h.Text.__font ~= nil, #ns.GetModule("MenuStrip").rules }`);
  expect(head, "header art and the game's button fade; the title takes the theme font; each header gets a brass line").toEqual([0, 0, 0, true, 2]);
  expect(isTok(addon, addon.eval("return ns.GetModule('MenuStrip').rules[1].__vertexColor"), "accent"), "the line is the accent").toBe(true);
  // The container header's arrow texture.
  const arrow = () => addon.eval("return ns.FrameState('vgArrow')[ObjectiveTrackerFrame.Header].__texture");
  expect(/Icons\\Down$/.test(arrow()), "an open section shows the Down arrow").toBe(true);
  addon.eval("ObjectiveTrackerFrame.Header:SetCollapsed(true)");
  expect(/Icons\\Right$/.test(arrow()), "collapsed, it shows Right").toBe(true);
  expect(addon.eval("return { ObjectiveTrackerLineFont.font[2], ObjectiveTrackerHeaderFont.font[2], ObjectiveTrackerHeaderFont.font[1]:find('SemiBold') ~= nil }"), "the tracker's fonts are the theme's (headers bold)").toEqual([12, 13, true]);
  addon.eval("ns.Theme.SetAccent(0.1, 0.2, 0.3)");
  expect(addon.eval("return ns.GetModule('MenuStrip').rules[2].__vertexColor[3]"), "the lines follow the accent").toBe(0.3);
  // A section shown again: the game plays its header's add animation, which would fade the band and shine back in.
  addon.eval("local h = ObjectiveTrackerFrame.modules[1].Header h:PlayAddAnimation() h.AddAnim:Finish()");
  expect(addon.eval("local h = ObjectiveTrackerFrame.modules[1].Header return { h.Background.__alpha, h.Shine.__alpha, h.AddAnim.playing }"), "the game's add animation is stopped, so the band and shine stay faded").toEqual([0, 0, false]);
  addon.eval("ObjectiveTrackerFrame.modules[2] = { Header = __header(ObjectiveTrackerFrame) } ObjectiveTrackerFrame:Update()");
  expect(addon.eval("return ns.FrameState('vgHeader')[ObjectiveTrackerFrame.modules[2].Header]"), "a section the game adds later is styled on its next update").toBe(true);
  const own = loggedIn(UI_ENV + TIDY_ENV + TRACKER_ENV);
  expect(own.eval("return { ns.FrameState('vgHeader')[ObjectiveTrackerFrame.Header] == nil, ObjectiveTrackerLineFont.font == nil, #ns.GetModule('MenuStrip').rules }"), "with Vanguard's own tracker on, the game's tracker is not skinned").toEqual([true, true, 0]);
  const off = loggedIn(UI_ENV + TIDY_ENV + TRACKER_ENV, { savedVariables: "VanguardDB.profiles.Default = { QuestTracker = { own = false }, MenuStrip = { trackerLook = false } }" });
  expect(off.eval("return { ns.FrameState('vgHeader')[ObjectiveTrackerFrame.Header] == nil, ObjectiveTrackerLineFont.font == nil }"), "switched off, the tracker stays the game's").toEqual([true, true]);
  expect(loggedIn(UI_ENV).eval("return ns.GetModule('MenuStrip').rules ~= nil"), "a client without the tracker loads cleanly").toBe(true);
});

it("quest log: Ctrl-click marks quests, the Abandon button counts them, and one question abandons them all", () => {
  const addon = loggedIn(TRACK_ENV + QLOG_ENV + "__gone = {} C_QuestLog.AbandonQuest = function() __gone[#__gone + 1] = __selected end");
  addon.eval("Vanguard_QuestLogToggle.__scripts.OnClick(Vanguard_QuestLogToggle)");
  addon.eval("ns.GetModule('QuestLog').AbandonMarked()");
  expect(addon.eval("return Vanguard_Question"), "nothing marked: no question").toBe(null);
  addon.eval("__wfgWorld.keys.ctrl = true");
  logLine(addon, 1); logLine(addon, 2); logLine(addon, 2);
  expect(addon.eval("return Vanguard_QuestLog.buttons.abandon.text:GetText()"), "two marked, one unmarked again: Abandon 1").toBe("Abandon 1");
  logLine(addon, 3);
  expect([addon.eval("local l = Vanguard_QuestLog.lines return { l[1].selected, l[2].selected, l[3].selected }"), addon.eval("return Vanguard_QuestLog.buttons.abandon.text:GetText()")], "marked lines look chosen; Abandon 2").toEqual([[true, false, true], "Abandon 2"]);
  addon.eval("__wfgWorld.keys.ctrl = false");
  logButton(addon, "abandon");
  expect(addon.eval("return Vanguard_Question.title:GetText()"), "one question naming the quests, in log order").toBe("Abandon 2 quest(s)?\nTEST-ONLY Wolves\nTEST-ONLY Far");
  expect(addon.eval("return __gone"), "nothing abandoned before the answer").toEqual({});
  addon.click("Vanguard_Question.confirm");
  expect([addon.eval("return __gone"), addon.eval("return Vanguard_QuestLog.buttons.abandon.text:GetText()")], "each marked quest abandoned; the marks are cleared").toEqual([[90051, 90053], "Abandon"]);
});
it("H44-17-5 quest log: abandoning several quests goes through the irreversible path, so a fight refuses it", () => {
  const addon = loggedIn(TRACK_ENV + QLOG_ENV + "__gone = {} C_QuestLog.AbandonQuest = function() __gone[#__gone + 1] = __selected end");
  addon.eval("Vanguard_QuestLogToggle.__scripts.OnClick(Vanguard_QuestLogToggle) __wfgWorld.keys.ctrl = true");
  logLine(addon, 1); logLine(addon, 3);
  addon.eval("__wfgWorld.keys.ctrl = false");
  setCombat(addon, true);
  logButton(addon, "abandon");
  expect([addon.eval("return Vanguard_Question"), chatHas(addon, /Not in a fight/)], "asked in a fight: refused with the chat line").toEqual([null, true]);
  setCombat(addon, false);
  logButton(addon, "abandon");
  setCombat(addon, true);
  addon.click("Vanguard_Question.confirm");
  expect([addon.eval("return __gone"), chatHas(addon, /Nothing moved: a fight began/)], "Yes after a fight began: nothing abandoned").toEqual([{}, true]);
});
// H8-1-2: the game's own CanAbandonQuest gates Abandon, Ctrl-click marks and the count.
it("quest log: Abandon is greyed for a quest the game won't let you abandon, and marks and counts skip it", () => {
  const addon = loggedIn(TRACK_ENV + QLOG_ENV + "__gone = {} C_QuestLog.AbandonQuest = function() __gone[#__gone + 1] = __selected end C_QuestLog.CanAbandonQuest = function(id) return id ~= 90052 end");
  addon.eval("Vanguard_QuestLogToggle.__scripts.OnClick(Vanguard_QuestLogToggle)");
  // Whether the log's Abandon button is lit.
  const abandonLit = () => addon.eval("return Vanguard_QuestLog.buttons.abandon:IsEnabled()");
  logLine(addon, 1);
  expect(abandonLit(), "an ordinary quest: lit").toBe(true);
  logLine(addon, 2);
  expect(abandonLit(), "the quest the game won't abandon: greyed").toBe(false);
  addon.eval("__wfgWorld.keys.ctrl = true");
  logLine(addon, 1); logLine(addon, 2); logLine(addon, 3);
  addon.eval("__wfgWorld.keys.ctrl = false");
  expect(addon.eval("return Vanguard_QuestLog.buttons.abandon.text:GetText()"), "Ctrl-click skipped the quest that can't go").toBe("Abandon 2");
  expect(abandonLit(), "with quests marked, Abandon is lit even on a chosen quest that can't go").toBe(true);
  addon.eval("ns.GetModule('QuestLog').marked[90052] = true");
  logButton(addon, "abandon");
  addon.click("Vanguard_Question.confirm");
  expect(addon.eval("return __gone"), "only the quests that can go are abandoned").toEqual([90051, 90053]);
  addon.eval("C_QuestLog.CanAbandonQuest = function() return nil end");
  expect(addon.eval("return ns.GetModule('QuestLog').CanAbandon(1)"), "an answer the client doesn't give keeps today's offer").toBe(true);
});
// TEST-ONLY quest history: the clock at three days past the seeded turn-ins, and a store another character wrote.
const HISTORY_ENV = `
  time = function() return 1000000 + 3 * 86400 end
`;
const HISTORY_SAVED = `VanguardDB.questHistory = { count = 2, quests = {
  [90051] = { who = "Thrall-Forever", class = "SHAMAN", t = 1000000, title = "TEST-ONLY Wolves" },
  [90052] = { who = "Tester-ForeverTest", class = "MAGE", t = 1000000 + 3 * 86400 } } }`;
// The quest history store: { count, entries as "id|who|class|time|title" }.
const historyStore = (addon) => addon.eval("local s = VanguardDB.questHistory local out = {} for id, r in pairs(s.quests) do out[#out + 1] = id .. '|' .. r.who .. '|' .. tostring(r.class) .. '|' .. r.t .. '|' .. tostring(r.title) end table.sort(out) return { s.count, out }");
it("quest history: a turn-in is recorded for the account, one entry per quest, ignoring ids the client hides", () => {
  const addon = loggedIn(TRACK_ENV + QLOG_ENV + HISTORY_ENV + `
  C_QuestLog.GetTitleForQuestID = function(id) return id == 90051 and "TEST-ONLY Wolves" or nil end`);
  addon.fire("QUEST_TURNED_IN", 90051, 250, 100);
  expect(historyStore(addon), "the quest, who turned it in (name-realm), their class file, when, and its title").toEqual([1, ["90051|Tester-ForeverTest|MAGE|1259200|TEST-ONLY Wolves"]]);
  addon.fire("QUEST_TURNED_IN", 90051, 250, 100);
  addon.fire("QUEST_TURNED_IN", "90052");
  addon.fire("QUEST_TURNED_IN", addon.world.secret(90053));
  addon.fire("QUEST_TURNED_IN");
  expect(historyStore(addon)[0], "a repeat turn-in replaces the entry; a text, a hidden or a missing id is ignored").toBe(1);
  addon.eval("ns.GetModule('QuestHistory').MAX_QUESTS = 3 time = function() return 2000000 end");
  for (const id of [90061, 90062, 90063, 90064]) {
    addon.eval(`time = function() return ${2000000 + id} end`);
    addon.fire("QUEST_TURNED_IN", id);
  }
  expect(historyStore(addon), "past the cap (90063 was the fourth) the oldest turn-ins go, down to 90 %, then it grows again").toEqual([3, [90062, 90063, 90064].map((id) => `${id}|Tester-ForeverTest|MAGE|${2000000 + id}|nil`)]);
});
it("quest history: a client that hides your name, or has no clock, does not fail", () => {
  const addon = loggedIn(TRACK_ENV + QLOG_ENV + `
  UnitName = function() return nil end C_QuestLog.GetTitleForQuestID = nil`);
  addon.fire("QUEST_TURNED_IN", 90051);
  expect(historyStore(addon)[0], "no name, no entry").toBe(0);
  addon.eval("UnitName = function() return 'Tester' end time = nil");
  addon.fire("QUEST_TURNED_IN", 90051);
  expect(addon.eval("local r = VanguardDB.questHistory.quests[90051] return { r.t, r.title or false }"), "no clock: time 0; no title lookup: none").toEqual([0, false]);
});
it("quest history: the quest log says which character did the quest, and the setting turns it all off", () => {
  const addon = loggedIn(TRACK_ENV + QLOG_ENV + HISTORY_ENV, { savedVariables: HISTORY_SAVED });
  addon.eval("Vanguard_QuestLogToggle.__scripts.OnClick(Vanguard_QuestLogToggle)");
  expect([questLog(addon).objectives, questLog(addon).history], "another character's turn-in, muted, under the objectives").toEqual(["Objectives", "Done on Thrall-Forever · 3 days ago"]);
  // Whether the log's history line is in the muted token (a colour set on the font string, so a refresh repaints it).
  const historyMuted = () => isTok(addon, addon.eval("return Vanguard_QuestLog.history.__textColor"), "muted");
  expect(historyMuted(), "the line is a muted font string, not a baked color").toBe(true);
  addon.slash("variant classic");
  expect(historyMuted(), "and follows a look change").toBe(true);
  logLine(addon, 2);
  expect([questLog(addon).objectives, questLog(addon).history], "this character's own, for a quest with no objectives: today, on this character").toEqual(["", "Done on this character · today"]);
  logLine(addon, 3);
  expect(questLog(addon).history.includes("Done on"), "a quest nobody finished has no line").toBe(false);
  const off = loggedIn(TRACK_ENV + QLOG_ENV + HISTORY_ENV, { savedVariables: HISTORY_SAVED + ` VanguardDB.profiles = { Default = { QuestHistory = { track = false } } }` });
  off.eval("Vanguard_QuestLogToggle.__scripts.OnClick(Vanguard_QuestLogToggle)");
  off.fire("QUEST_TURNED_IN", 90053);
  expect([questLog(off).history.includes("Done on"), off.eval("return VanguardDB.questHistory.count")], "off: no line, nothing recorded").toEqual([false, 2]);
});
it("quest history: the quest dialog's details say who did the quest, muted under the objectives, and a quest nobody did has none", () => {
  const addon = loggedIn(QUEST_ENV + HISTORY_ENV + `
  __id = 90051 GetQuestID = function() return __id end`, { savedVariables: HISTORY_SAVED });
  addon.fire("QUEST_DETAIL");
  // The history line: shown, text.
  const shown = () => addon.eval("local h = Vanguard_QuestDialog.history return { h:IsShown(), h:GetText() }");
  expect(shown(), "Done on Thrall-Forever, 3 days ago").toEqual([true, "Done on Thrall-Forever · 3 days ago"]);
  expect(isTok(addon, addon.eval("return Vanguard_QuestDialog.history.__textColor"), "muted"), "in the muted color").toBe(true);
  addon.eval("__id = 90099");
  addon.fire("QUEST_DETAIL");
  expect(shown(), "a quest nobody did: no line").toEqual([false, ""]);
  addon.eval("__id = 90052 GetObjectiveText = function() return nil end VanguardDB.questHistory.quests[90052].who = '<name>-ForeverTest'");
  addon.fire("QUEST_DETAIL");
  expect(shown(), "with no objectives the line sits under the text").toEqual([true, "Done on this character · today"]);
  const off = loggedIn(QUEST_ENV + HISTORY_ENV + `
  __id = 90051 GetQuestID = function() return __id end`, { savedVariables: HISTORY_SAVED + ` VanguardDB.profiles = { Default = { QuestHistory = { track = false } } }` });
  off.fire("QUEST_DETAIL");
  expect(off.eval("return Vanguard_QuestDialog.history:IsShown()"), "history off: the dialog draws no line").toBe(false);
});
it("quest history: /vg quests history [n] lists the latest turn-ins, newest first, and /vg quests still opens the log", () => {
  const addon = loggedIn(TRACK_ENV + QLOG_ENV + HISTORY_ENV + `
  C_QuestLog.GetTitleForQuestID = function(id) return id == 90052 and "TEST-ONLY Letter" or nil end`, { savedVariables: HISTORY_SAVED });
  addon.slash("quests history");
  // The last n chat lines without the Vanguard prefix color.
  const said = (n) => addon.chat().slice(-n).map((l) => l.replace(/^\|c\w{8}Vanguard:\|r /, "Vanguard: "));
  expect(said(3), "a heading with the count, then each quest with who and when; a title the store lacks is asked of the client").toEqual([
    "Vanguard: Latest 2 quest turn-in(s), of 2 remembered:", "Vanguard: TEST-ONLY Letter · Tester-ForeverTest · today", "Vanguard: TEST-ONLY Wolves · Thrall-Forever · 3 days ago"]);
  addon.eval("VanguardDB.questHistory.quests[90053] = { who = 'Jaina-Forever', t = 1 } VanguardDB.questHistory.count = 3");
  addon.slash("quests history 1");
  expect(said(2), "a number limits the list").toEqual(["Vanguard: Latest 1 quest turn-in(s), of 3 remembered:", "Vanguard: TEST-ONLY Letter · Tester-ForeverTest · today"]);
  addon.slash("quests history 99");
  expect(said(1), "a title nobody knows reads Quest <id>").toEqual(["Vanguard: Quest 90053 · Jaina-Forever · 14 days ago"]);
  addon.slash("quests");
  expect(addon.eval("return Vanguard_QuestLog:IsShown()"), "without history, the quest log toggles").toBe(true);
  addon.eval("VanguardDB.questHistory.quests = {}");
  addon.slash("quests history");
  expect(said(1), "nothing remembered").toEqual(["Vanguard: No turn-ins remembered yet."]);
  const off = loggedIn(TRACK_ENV + QLOG_ENV, { savedVariables: `VanguardDB.profiles = { Default = { QuestHistory = { track = false } } }` });
  off.slash("quests history");
  expect(chatHas(off, /Quest history is off/), "switched off").toBe(true);
});
it("quest automation: says Accepted only once the game takes that quest, at once for one the game took itself", () => {
  const addon = loggedIn(QUEST_ENV, { savedVariables: "VanguardDB.profiles = { Default = { QuestAuto = { accept = true } } }" });
  // How many "Accepted" lines chat has had.
  const accepted = () => Array.from(addon.chat()).filter((line) => /Accepted: /.test(line)).length;
  addon.eval("GetQuestID = function() return 90001 end");
  addon.fire("QUEST_DETAIL");
  expect(accepted(), "asked, not yet taken: nothing said").toBe(0);
  addon.fire("QUEST_ACCEPTED", 90002);
  expect(accepted(), "another quest taken: still nothing").toBe(0);
  addon.fire("QUEST_ACCEPTED", 90001);
  addon.fire("QUEST_ACCEPTED", 90001);
  expect(accepted(), "that quest: said once").toBe(1);
  addon.fire("QUEST_DETAIL");
  addon.eval("__shift = true");
  addon.fire("QUEST_DETAIL");
  addon.eval("__shift = false");
  addon.fire("QUEST_ACCEPTED", 90001);
  expect(accepted(), "refused, then another offer opened: the old line is dropped").toBe(1);
  addon.eval("__autoAccept = true");
  addon.fire("QUEST_DETAIL");
  expect(accepted(), "a quest the game took itself: said at once").toBe(2);
  addon.eval("__autoAccept, GetQuestID = false, function() return 0 end");
  addon.fire("QUEST_DETAIL");
  expect(accepted(), "a client that can't name the quest: said at once, nothing left waiting").toBe(3);
  addon.fire("QUEST_ACCEPTED", 90005);
  expect(accepted(), "so a later quest taken adds nothing").toBe(3);
});
it("quest automation: a quest a player shares follows its own switch, and Shift skips it", () => {
  // Makes the quest on offer come from a player.
  const shared = (addon) => addon.eval("UnitIsPlayer = function(unit) return unit == 'npc' and __sharer == true end __sharer = true");
  const addon = loggedIn(QUEST_ENV, { savedVariables: "VanguardDB.profiles = { Default = { QuestAuto = { accept = true } } }" });
  shared(addon);
  addon.fire("QUEST_DETAIL");
  expect([dialog(addon).shown, calls(addon)], "Accept quests alone leaves a player's quest to you").toEqual([true, []]);
  const on = loggedIn(QUEST_ENV, { savedVariables: "VanguardDB.profiles = { Default = { QuestAuto = { acceptShared = true } } }" });
  shared(on);
  on.fire("QUEST_DETAIL");
  on.fire("QUEST_ACCEPTED", 90001);
  expect([dialog(on).shown, calls(on), chatHas(on, /Accepted: TEST-ONLY Wolves \(shared by TEST-ONLY Farmer\)/)], "a shared quest is accepted and chat says who shared it").toEqual([false, ["accept nil"], true]);
  on.eval("__shift = true");
  on.fire("QUEST_DETAIL");
  expect([dialog(on).shown, calls(on)], "holding Shift: the dialog, as usual").toEqual([true, []]);
  on.eval("__shift, __sharer = false, false");
  on.fire("QUEST_DETAIL");
  expect([dialog(on).shown, calls(on)], "a quest from an NPC is not covered by the shared switch").toEqual([true, []]);
  on.eval("__sharer = { __secret = true } UnitIsPlayer = function() return __sharer end");
  on.fire("QUEST_DETAIL");
  expect(calls(on), "a hidden answer counts as an NPC").toEqual([]);
});
// TEST-ONLY: a party member's shared quest, the giver "questnpc" a player while "npc" is not set.
const SHARER_ENV = `
  local old = { UnitExists = UnitExists, UnitName = UnitName, UnitIsPlayer = UnitIsPlayer }
  UnitExists = function(unit) if unit == "questnpc" then return true end return old.UnitExists(unit) end
  UnitName = function(unit) if unit == "questnpc" then return "TEST-ONLY Sharer" end return old.UnitName(unit) end
  UnitIsPlayer = function(unit) return unit == "questnpc" or old.UnitIsPlayer(unit) end
  __npc = false
`;
it("quest automation: a quest shared by the questnpc unit follows the shared switch and names the sharer", () => {
  const addon = loggedIn(QUEST_ENV + SHARER_ENV, { savedVariables: "VanguardDB.profiles = { Default = { QuestAuto = { accept = true } } }" });
  addon.fire("QUEST_DETAIL");
  expect([dialog(addon).shown, calls(addon)], "Accept quests alone leaves a player's quest to you").toEqual([true, []]);
  const on = loggedIn(QUEST_ENV + SHARER_ENV, { savedVariables: "VanguardDB.profiles = { Default = { QuestAuto = { acceptShared = true } } }" });
  on.fire("QUEST_DETAIL");
  on.fire("QUEST_ACCEPTED", 90001);
  expect(chatHas(on, /Accepted: TEST-ONLY Wolves \(shared by TEST-ONLY Sharer\)/), "the sharer is named").toBe(true);
});
it("quest dialog: the portrait and name come from the questnpc unit when there is one", () => {
  const addon = loggedIn(QUEST_ENV + SHARER_ENV);
  addon.fire("QUEST_DETAIL");
  expect([dialog(addon).npc, addon.eval("return Vanguard_QuestDialog.portrait.__portrait")], "name and portrait of the giver").toEqual(["TEST-ONLY Sharer", "questnpc"]);
});
it("quest dialog: a hidden answer on whether questnpc exists keeps the npc unit", () => {
  const addon = loggedIn(QUEST_ENV + SHARER_ENV);
  addon.eval("local old = UnitExists UnitExists = function(unit) if unit == 'questnpc' then return __wfgWorld.secret(true) end return old(unit) end");
  expect(addon.eval("return ns.QuestParts.GiverUnit()"), "never compared, read as no").toBe("npc");
});
// TEST-ONLY quest that flags you for PvP, with the game's own warning text.
const PVP_ENV = `
  __pvp = true
  QuestFlagsPVP = function() return __pvp end
  CONFIRM_ACCEPT_PVP_QUEST = "TEST-ONLY This quest will flag you for PvP. Accept it?"
`;
it("H47-22-1: a second Accept on a quest that flags you for PvP, while its question is open, declines nothing", () => {
  const addon = loggedIn(QUEST_ENV + PVP_ENV);
  addon.fire("QUEST_DETAIL");
  addon.click("Vanguard_QuestDialog.primary");
  addon.click("Vanguard_QuestDialog.primary");
  expect(calls(addon), "nothing declined by the second click").toEqual([]);
  addon.click("Vanguard_Question.confirm");
  expect(calls(addon), "Yes still takes it").toEqual(["accept nil"]);
});

it("quest automation: a quest that flags you for PvP is left to you, with the dialog shown", () => {
  const addon = loggedIn(QUEST_ENV + PVP_ENV, { savedVariables: "VanguardDB.profiles = { Default = { QuestAuto = { accept = true, acceptShared = true } } }" });
  addon.fire("QUEST_DETAIL");
  expect([dialog(addon).shown, calls(addon)], "nothing accepted, the page open").toEqual([true, []]);
  addon.eval("__pvp = false");
  addon.fire("QUEST_DETAIL");
  expect(calls(addon), "the same quest without the flag is accepted").toEqual(["accept nil"]);
  addon.eval("__pvp = { __secret = true }");
  addon.fire("QUEST_DETAIL");
  expect(calls(addon), "a hidden answer counts as no flag").toEqual(["accept nil"]);
});
// QUEST_DETAIL's only value is questStartItemID (forever Blizzard_APIDocumentationGenerated/QuestLogDocumentation.lua); the game's
// own QuestFrame_OnEvent (Blizzard_UIPanels_Game/Mainline/QuestFrame.lua:39-53) closes such an offer and leaves a tracker popup.
it("H20-7-1 quest automation: a quest an item started is shown, never accepted for you, whatever the switch", () => {
  const addon = loggedIn(QUEST_ENV, { savedVariables: "VanguardDB.profiles = { Default = { QuestAuto = { accept = true, acceptShared = true } } }" });
  addon.fire("QUEST_DETAIL", 6948);
  expect([dialog(addon).shown, calls(addon)], "an item-started offer: the page open, nothing accepted").toEqual([true, []]);
  addon.fire("QUEST_DETAIL", 0);
  expect(calls(addon), "item 0 means none: accepted as before").toEqual(["accept nil"]);
  addon.fire("QUEST_DETAIL", { __secret: true });
  expect(calls(addon), "a hidden value counts as none").toEqual(["accept nil"]);
});
it("H4-6-4 quest dialog: Space and Enter do not accept a quest an item started; the button does, and an ordinary offer still takes Space", () => {
  const addon = loggedIn(QUEST_ENV);
  addon.fire("QUEST_DETAIL", 6948);
  key(addon, "SPACE");
  key(addon, "ENTER");
  expect([calls(addon), dialog(addon).shown], "no key accepts it; the dialog stays up").toEqual([[], true]);
  addon.click("Vanguard_QuestDialog.primary");
  expect(calls(addon), "the Accept button answers it").toEqual(["accept nil"]);
  addon.fire("QUEST_DETAIL");
  key(addon, "SPACE");
  expect(calls(addon), "an ordinary offer: Space accepts").toEqual(["accept nil"]);
});
// The quest dialog on a PvP-flagging quest with Accept pressed.
const pvpAsked = () => {
  const addon = loggedIn(QUEST_ENV + PVP_ENV);
  addon.fire("QUEST_DETAIL");
  key(addon, "SPACE");
  return addon;
};
it("quest dialog: Accept on a quest that flags you for PvP asks first, in the game's words, and accepts nothing yet", () => {
  const addon = pvpAsked();
  expect([addon.eval("return Vanguard_Question.title:GetText()"), calls(addon)]).toEqual(["TEST-ONLY This quest will flag you for PvP. Accept it?", []]);
});
it("quest dialog: Yes on the PvP question accepts the quest", () => {
  const addon = pvpAsked();
  addon.click("Vanguard_Question.confirm");
  expect(calls(addon)).toEqual(["accept nil"]);
});
it("quest dialog: No on the PvP question declines the quest, as the game's does", () => {
  const addon = pvpAsked();
  addon.click("Vanguard_Question.no");
  expect(calls(addon)).toEqual(["decline nil"]);
});
it("H41-18-1: the PvP question goes when the offer closes first, and answers nothing", () => {
  const addon = pvpAsked();
  addon.fire("QUEST_FINISHED");
  expect([addon.eval("return Vanguard_Question:IsShown()"), calls(addon)], "hidden, with no accept and no decline").toEqual([false, []]);
  addon.fire("QUEST_DETAIL");
  expect([addon.eval("return Vanguard_Question:IsShown()"), calls(addon)], "the next quest's page opens without it").toEqual([false, []]);
});
it("H41-18-1: a question another part of Vanguard asked stays when a quest closes", () => {
  const addon = loggedIn(QUEST_ENV);
  addon.eval('__answer = nil ns.Ask("TEST-ONLY Other?", "Yes", function() __answer = "yes" end, function() __answer = "no" end)');
  addon.fire("QUEST_FINISHED");
  expect(addon.eval("return { Vanguard_Question:IsShown(), __answer }")).toEqual([true]);
});
it("quest dialog: Accept goes straight through without the flag, or without the game's warning text", () => {
  const plain = loggedIn(QUEST_ENV + PVP_ENV);
  plain.eval("__pvp = false");
  plain.fire("QUEST_DETAIL");
  key(plain, "SPACE");
  expect([plain.eval("return Vanguard_Question"), calls(plain)], "no flag: accepted").toEqual([null, ["accept nil"]]);
  const bare = loggedIn(QUEST_ENV + PVP_ENV + "CONFIRM_ACCEPT_PVP_QUEST = nil");
  bare.fire("QUEST_DETAIL");
  key(bare, "SPACE");
  expect(calls(bare), "no warning text to ask with: accepted").toEqual(["accept nil"]);
});
it("H58-62 a quest's XP is grouped with the client's thousands mark, a lone % in it kept as typed", () => {
  const addon = loggedIn(TRACK_ENV);
  // The XP text of two rewards on a client grouping with this mark.
  const xp = (mark) => addon.eval(`LARGE_NUMBER_SEPERATOR = ${JSON.stringify(mark)} return { ns.QuestParts.XPText(1250), ns.QuestParts.XPText(1234567) }`);
  expect(xp("."), "a point").toEqual(["1.250 XP", "1.234.567 XP"]);
  expect(xp(" "), "a space").toEqual(["1 250 XP", "1 234 567 XP"]);
  expect(xp("%"), "a percent sign is no gsub escape").toEqual(["1%250 XP", "1%234%567 XP"]);
  expect(xp(""), "a client with no mark falls back to a comma").toEqual(["1,250 XP", "1,234,567 XP"]);
});
it("quest log: each line shows its quest's XP at the right, with thousands set apart, and the switch turns it off", () => {
  const addon = loggedIn(TRACK_ENV + QLOG_ENV);
  addon.eval("Vanguard_QuestLogToggle.__scripts.OnClick(Vanguard_QuestLogToggle)");
  // The XP text on each quest log line.
  const xps = () => addon.eval("local f, out = Vanguard_QuestLog, {} for i = 1, f.lines.used do out[i] = f.lines[i].xp:GetText() end return out");
  expect(xps(), "450 XP on each of the three quests").toEqual(["450 XP", "450 XP", "450 XP"]);
  expect(addon.eval("local QP = ns.QuestParts return { QP.XPText(1250), QP.XPText(1234567), QP.XPText(99.9) }"), "set apart by commas, whole numbers").toEqual(["1,250 XP", "1,234,567 XP", "99 XP"]);
  expect(isTok(addon, addon.eval("return Vanguard_QuestLog.lines[1].xp.__textColor"), "text2"), "muted").toBe(true);
  addon.eval("ns.GetModule('QuestLog').settings.xp = false ns.GetModule('QuestLog').Refresh()");
  expect(xps(), "off: no XP on the lines").toEqual(["", "", ""]);
  addon.eval("GetQuestLogRewardXP = function() return 0 end ns.GetModule('QuestLog').settings.xp = true ns.GetModule('QuestLog').Refresh()");
  expect(xps(), "a quest worth nothing shows none").toEqual(["", "", ""]);
});
it("quest history: /vg quests history sorts a long history newest first, by turn-in time", () => {
  const seed = Array.from({ length: 40 }, (_, i) => `[${90100 + i}] = { who = "Thrall-Forever", t = 1000000 + ${(i * 17) % 40} * 60, title = "TEST-ONLY T${(i * 17) % 40}" }`).join(", ");
  const addon = loggedIn(TRACK_ENV + QLOG_ENV + HISTORY_ENV, { savedVariables: `VanguardDB.questHistory = { count = 40, quests = { ${seed} } }` });
  addon.slash("quests history 25");
  const titles = addon.chat().slice(-25).map((l) => l.match(/TEST-ONLY T(\d+)/)?.[1]);
  expect(titles, "the 25 latest, each older than the one before").toEqual(Array.from({ length: 25 }, (_, i) => String(39 - i)));
});
it("quest tracker: the XP switches save while Vanguard's tracker isn't built", () => {
  const addon = loggedIn(TRACK_ENV, { savedVariables: "VanguardDB.profiles = { Default = { QuestTracker = { own = false } } }" });
  addon.eval(`for _, page in ipairs(ns.Options.PAGES) do if page.key == "quests" then for _, row in ipairs(page.rows()) do
    if row[2] == "Each quest's XP under it" or row[2] == "Quest XP toward your level" then row[4](false) end end end end`);
  expect(addon.eval("local s = ns.Settings('QuestTracker') return { s.xp, s.levelXp, Vanguard_QuestTrackerFrame == nil }"), "both saved, no tracker drawn").toEqual([false, false, true]);
});
it("quest dialog: a fight lets go of the keys, and they come back when it ends with the dialog still open", () => {
  const addon = loggedIn(QUEST_ENV);
  addon.eval("Vanguard_QuestDialog.EnableKeyboard = function(self, on) self.__kb = on end");
  addon.fire("GOSSIP_SHOW");
  // Whether the dialog has the keyboard now.
  const keys = () => addon.eval("return Vanguard_QuestDialog.__kb");
  expect(keys(), "shown out of combat: it takes the keys").toBe(true);
  addon.world.combat(true);
  expect(keys(), "in a fight: no keys").toBe(false);
  addon.world.combat(false);
  expect([addon.eval("return Vanguard_QuestDialog:IsShown()"), keys()], "after the fight, still open: the keys are back").toEqual([true, true]);
  addon.world.combat(true);
  addon.fire("GOSSIP_CLOSED");
  addon.world.combat(false);
  expect(keys(), "closed during the fight: it stays without keys").toBe(false);
});
it("quest log: Ctrl-click marks inside a folded zone still count, and Abandon abandons them all", () => {
  const addon = loggedIn(TRACK_ENV + QLOG_ENV + "__gone = {} C_QuestLog.AbandonQuest = function() __gone[#__gone + 1] = __selected end");
  addon.eval("Vanguard_QuestLogToggle.__scripts.OnClick(Vanguard_QuestLogToggle)");
  addon.eval("__wfgWorld.keys.ctrl = true");
  for (const i of [1, 2, 3]) logLine(addon, i);
  addon.eval("__wfgWorld.keys.ctrl = false");
  logZone(addon, 1);
  expect(addon.eval("return Vanguard_QuestLog.buttons.abandon.text:GetText()"), "the folded zone's two marks still count").toBe("Abandon 3");
  logButton(addon, "abandon");
  expect(addon.eval("return Vanguard_Question.title:GetText()"), "the question names all three").toBe("Abandon 3 quest(s)?\nTEST-ONLY Wolves\nTEST-ONLY Letter\nTEST-ONLY Far");
  addon.click("Vanguard_Question.confirm");
  expect(addon.eval("return __gone"), "all three abandoned").toEqual([90051, 90052, 90053]);
});
it("quest dialog: an NPC whose one option the game goes to directly (a flight master) opens it without the dialog", () => {
  const addon = loggedIn();
  const FLY = { name: "TEST-ONLY Show me where I can fly.", gossipOptionID: 90077, orderIndex: 0, selectOptionWhenOnlyOption: true };
  // Talks to an NPC, then says whether the dialog shows, how many lines it has, and which option index the game was asked for.
  const talk = (npc) => {
    addon.eval("__wfgWorld.gossipChosenIndex = nil Vanguard_QuestDialog:Hide()");
    addon.world.openNpc(npc);
    return addon.eval("return { Vanguard_QuestDialog:IsShown(), Vanguard_QuestDialog.lines.used, __wfgWorld.gossipChosenIndex or false }");
  };
  expect(talk({ options: [FLY] }), "one flagged option, no quests: the game's pick, no dialog").toEqual([false, 0, 0]);
  expect(talk({ options: [FLY], forceGossip: true }), "an NPC that forces its gossip: the dialog").toEqual([true, 1, false]);
  expect(talk({ options: [{ ...FLY, selectOptionWhenOnlyOption: false }] }), "an option not flagged: the dialog").toEqual([true, 1, false]);
  expect(talk({ options: [FLY], available: [{ title: "TEST-ONLY Rats", questLevel: 5, questID: 90078 }] }), "a quest to show as well: the dialog").toEqual([true, 2, false]);
  expect(talk({ options: [FLY, { ...FLY, gossipOptionID: 90079, orderIndex: 1 }] }), "two options: the dialog").toEqual([true, 2, false]);
});
it("in a fight the quest log's Map button and a tracker title say the map waits, and ask the game for nothing", () => {
  const addon = loggedIn(TRACK_ENV + QLOG_ENV + PANEL_OPENERS);
  addon.eval("Vanguard_QuestLogToggle.__scripts.OnClick(Vanguard_QuestLogToggle)");
  setCombat(addon, true);
  logButton(addon, "map");
  expect([chatHas(addon, /The world map doesn't open from Vanguard in a fight/), addon.eval("return __opened == nil")], "a chat line, and no refused panel call").toEqual([true, true]);
  setCombat(addon, false);
  logButton(addon, "map");
  expect(addon.eval("return { __opened, WorldMapFrame:IsShown(), __mapZone == nil, __details == nil }"), "after the fight it opens the map with the quest selected, and sets no zone on it").toEqual([90051, true, true, true]);
  const noLog = loggedIn(TRACK_ENV + PANEL_OPENERS, { savedVariables: "VanguardDB.profiles = { Default = { QuestLog = { own = false } } }" });
  setCombat(noLog, true);
  noLog.eval("local b = Vanguard_QuestTrackerFrame.blocks[1] b.__scripts.OnClick(b, 'LeftButton')");
  expect([chatHas(noLog, /The world map doesn't open from Vanguard in a fight/), noLog.eval("return __opened == nil")], "with the game's log, a title clicked in a fight says so too").toEqual([true, true]);
});

// W4-L-2: a quest that costs money to hand in. TEST-ONLY: it asks for 5 gold (the game's Complete asks first then).
const COST_ENV = "__cost = 50000 GetQuestMoneyToGet = function() return __cost end\n";
// Turn-in automation switched on.
const TURN_IN = "VanguardDB.profiles = { Default = { QuestAuto = { turnIn = true } } }";
// A logged-in client at a quest giver whose quest costs 5g and has one reward choice.
const costedQuest = (saved) => {
  const addon = loggedIn(QUEST_ENV + COST_ENV, saved && { savedVariables: saved });
  addon.eval("__choices = { __choices[1] }");
  return addon;
};
// The costed quest's reward page with Complete pressed, the calls so far cleared.
const costAsked = () => {
  const addon = costedQuest();
  addon.fire("QUEST_COMPLETE");
  key(addon, "SPACE");
  calls(addon);
  return addon;
};

it("quest cost: the hand-in page shows what it costs", () => {
  const addon = costedQuest();
  addon.fire("QUEST_PROGRESS");
  expect(addon.eval("return Vanguard_QuestDialog.money:GetText()")).toBe("Costs 5g 0s 0c");
});

it("quest cost: Complete asks first, naming the cost, and pays nothing before the answer", () => {
  const addon = costAsked();
  expect([addon.eval("return Vanguard_Question.title:GetText()"), calls(addon)]).toEqual(["Completing TEST-ONLY Wolves costs 5g 0s 0c. Complete it?", []]);
});

it("quest cost: Yes takes the reward", () => {
  const addon = costAsked();
  addon.click("Vanguard_Question.confirm");
  expect(calls(addon)).toEqual(["reward 1"]);
});

it("quest cost: No declines the hand-in, as the game's does", () => {
  const addon = costAsked();
  addon.click("Vanguard_Question.no");
  expect(calls(addon)).toEqual(["decline nil"]);
});

it("H47-22-1: a second Complete while the cost question is open asks again and declines nothing", () => {
  const addon = costAsked();
  key(addon, "SPACE");
  expect([addon.eval("return Vanguard_Question:IsShown()"), calls(addon)], "the hand-in still waits on the answer").toEqual([true, []]);
  addon.click("Vanguard_Question.no");
  expect(calls(addon), "and a No still declines it, once").toEqual(["decline nil"]);
});

it("H41-18-1: the cost question goes when the quest closes first, and pays or declines nothing", () => {
  const addon = costAsked();
  addon.fire("QUEST_FINISHED");
  expect([addon.eval("return Vanguard_Question:IsShown()"), calls(addon)]).toEqual([false, []]);
});

it("quest cost: a cost the client hides counts as none (no cost line)", () => {
  const addon = costedQuest();
  addon.eval("__cost = { __secret = true }");
  addon.fire("QUEST_PROGRESS");
  expect(addon.eval("return Vanguard_QuestDialog.money:GetText()")).toBe("");
});

it("quest cost: turn-in automation leaves the hand-in and the reward page to you", () => {
  const addon = costedQuest(TURN_IN);
  addon.fire("QUEST_PROGRESS");
  addon.fire("QUEST_COMPLETE");
  expect([calls(addon), addon.eval("return Vanguard_QuestDialog:IsShown()")]).toEqual([[], true]);
});

it("quest cost: turn-in automation leaves it to the game's window when the quest dialog is off", () => {
  const addon = costedQuest("VanguardDB.profiles = { Default = { QuestAuto = { turnIn = true }, modules = { QuestDialog = false } } }");
  addon.fire("QUEST_COMPLETE");
  expect(calls(addon)).toEqual([]);
});

// L-4: "take the one that sells for most" picks only a reward that clearly sells for most.
// The reward page, turn-in and best reward on, with the two choices selling for these prices (copper).
const pricedRewards = (boots, gloves) => {
  const addon = loggedIn(QUEST_ENV, { savedVariables: "VanguardDB.profiles = { Default = { QuestAuto = { turnIn = true, bestReward = true } } }" });
  addon.eval(`__prices["item:90021"], __prices["item:90022"] = ${boots}, ${gloves}`);
  addon.fire("QUEST_COMPLETE");
  return addon;
};

it("best reward: two rewards that sell for the same are left to you", () => {
  expect(calls(pricedRewards(300, 300))).toEqual([]);
});

it("best reward: rewards that sell for nothing are left to you", () => {
  expect(calls(pricedRewards(0, 0))).toEqual([]);
});

it("best reward: the one reward that sells for most is taken", () => {
  expect(calls(pricedRewards(300, 50))).toEqual(["reward 1"]);
});

// A1-10 (M5): the gloves (choice 2) sell for less and are an upgrade; Gear upgrades says which rewards are.
it("A1-10 best reward: with a reward that Gear upgrades marks as an upgrade among the choices, the pick is left to you", () => {
  const addon = pricedRewards(300, 50);
  expect(calls(addon), "no upgrade among them: the best seller is taken").toEqual(["reward 1"]);
  const guarded = loggedIn(QUEST_ENV, { savedVariables: "VanguardDB.profiles = { Default = { QuestAuto = { turnIn = true, bestReward = true } } }" });
  guarded.eval(`__prices["item:90021"], __prices["item:90022"] = 300, 50
    ns.GetModule("Upgrades").Compare = function(link) if link == "item:90022" then return 12, false end end`);
  guarded.fire("QUEST_COMPLETE");
  expect(calls(guarded), "the cheaper reward is an upgrade: nothing is picked for you").toEqual([]);
  const off = loggedIn(QUEST_ENV, { savedVariables: "VanguardDB.profiles = { Default = { QuestAuto = { turnIn = true, bestReward = true }, modules = { Upgrades = false } } }" });
  off.eval(`__prices["item:90021"], __prices["item:90022"] = 300, 50`);
  off.fire("QUEST_COMPLETE");
  expect([calls(off), off.eval("return ns.GetModule('Upgrades').IsUpgrade('item:90022')")], "Gear upgrades switched off: no reward is an upgrade, the best seller is taken").toEqual([["reward 1"], false]);
});

// H44-23-51: C_Item.GetItemStats may return nothing for an item the client has not loaded
// (/home/user/blizz/forever/Interface/AddOns/Blizzard_APIDocumentationGenerated/ItemDocumentation.lua, GetItemStats MayReturnNothing),
// and a reward taken is for good, so a choice Gear upgrades can't compare yet leaves the pick to you.
it("H44-23-51 best reward: a reward that can't be compared yet (stats missing) is left to you, as an upgrade is", () => {
  const addon = pricedRewards(300, 50);
  addon.eval(`__calls = nil
    local stats = { ["item:90021"] = { ITEM_MOD_STRENGTH_SHORT = 7 }, ["item:90022"] = { ITEM_MOD_STRENGTH_SHORT = 7 }, ["item:5"] = { ITEM_MOD_STRENGTH_SHORT = 9 } }
    C_Item.GetItemInfoInstant = function(link) return 1, "Armor", "Plate", "INVTYPE_WAIST" end
    C_Item.GetItemStats = function(link) return stats[link] end
    C_Item.IsEquippableItem = function() return true end
    GetInventoryItemLink = function(unit, slot) if slot == 6 then return "item:5" end end`);
  // Whether the reward is undecided, and the pick the automation makes (false: none).
  const choice = () => addon.eval("local UP = ns.GetModule('Upgrades') return { UP.Undecided('item:90022'), ns.GetModule('QuestAuto').RewardChoice() or false }");
  expect(choice(), "both sides loaded and worse: decided, the best seller is taken").toEqual([false, 1]);
  addon.eval("ns.GetModule('Upgrades').scores = {} C_Item.GetItemStats = function(link) if link ~= 'item:5' then return { ITEM_MOD_STRENGTH_SHORT = 7 } end end");
  expect(choice(), "the worn item's stats missing: undecided, nothing is picked").toEqual([true, false]);
  addon.eval("ns.GetModule('Upgrades').scores = {} C_Item.GetItemStats = function(link) if link == 'item:5' then return { ITEM_MOD_STRENGTH_SHORT = 9 } end end");
  expect(choice(), "the reward's own stats missing: undecided too").toEqual([true, false]);
  addon.eval("GetInventoryItemLink = function() end");
  expect(addon.eval("return ns.GetModule('Upgrades').Undecided('item:90022')"), "an empty slot is an upgrade, not undecided").toBe(false);
  addon.eval("ns.GetModule('Upgrades').settings = nil");
  expect(addon.eval("local UP = ns.GetModule('Upgrades') return { UP.Undecided('item:90022'), UP.Undecided(nil) }"), "Gear upgrades off, or no link: nothing is undecided").toEqual([false, false]);
});

// H44-30-150: an off-hand reward beside a two-hander worn alone has nothing to be compared with (Upgrades.lua wornScore), so
// it is no upgrade and not undecided, and the best seller is picked, as docs/features/quests.md says.
it("H44-30-150 best reward: a shield beside a two-hander worn alone, its stats loaded, leaves the best seller picked", () => {
  const addon = pricedRewards(300, 50);
  addon.eval(`__calls = nil
    local loc = { ["item:90021"] = "INVTYPE_SHIELD", ["item:90022"] = "INVTYPE_SHIELD", ["item:5"] = "INVTYPE_2HWEAPON", ["item:6"] = "INVTYPE_WEAPON", ["item:7"] = "INVTYPE_SHIELD" }
    C_Item.GetItemInfoInstant = function(link) return 1, "Armor", "Shield", loc[link] end
    C_Item.GetItemStats = function(link) return { ITEM_MOD_STRENGTH_SHORT = 7 } end
    C_Item.IsEquippableItem = function() return true end
    GetInventoryItemLink = function(unit, slot) if slot == 16 then return "item:5" end end`);
  // Whether the shield is undecided and an upgrade, and the pick the automation makes (false: none).
  const choice = () => addon.eval("local UP = ns.GetModule('Upgrades') return { UP.Undecided('item:90021'), UP.IsUpgrade('item:90021'), ns.GetModule('QuestAuto').RewardChoice() or false }");
  expect(choice(), "decided, no upgrade, the shield that sells for most is taken").toEqual([false, false, 1]);
  addon.eval(`ns.GetModule('Upgrades').scores = {}
    GetInventoryItemLink = function(unit, slot) return ({ [16] = "item:6", [17] = "item:7" })[slot] end
    C_Item.GetItemStats = function(link) if link ~= "item:90021" then return { ITEM_MOD_STRENGTH_SHORT = 7 } end end`);
  expect(choice()[0], "a shield whose stats have not loaded, beside a one-hander and a worn shield: still undecided").toBe(true);
});

it("best reward: a stack is judged by what the whole stack sells for", () => {
  const addon = pricedRewards(50, 300);
  expect(calls(addon), "boots worth 50 each in a stack of 1 lose to gloves worth 300").toEqual(["reward 2"]);
  addon.eval(`__choices[1][3] = 20`);
  addon.fire("QUEST_COMPLETE");
  expect(calls(addon), "20 of them are worth 1000: they win").toEqual(["reward 1"]);
  addon.eval(`__choices[1][3] = 6`);
  addon.fire("QUEST_COMPLETE");
  expect(calls(addon), "6 of them tie the gloves at 300: left to you").toEqual([]);
});

// W4-C-6: a count of 0 asked for no lines and then said the history was empty.
it("quest history: /vg quests history 0 lists one turn-in instead of saying none are remembered", () => {
  const addon = loggedIn(TRACK_ENV + QLOG_ENV + HISTORY_ENV, { savedVariables: HISTORY_SAVED });
  addon.slash("quests history 0");
  expect([chatHas(addon, /No turn-ins remembered yet/), chatHas(addon, /Latest 1 quest turn-in\(s\), of 2 remembered:/)]).toEqual([false, true]);
});

// W4-E-2: the tracker's "Quests: N% of the XP to level" line follows XP from kills and a level-up.
// A tracker with two 6925 XP quests, the player 12300 XP into the level (the line reads 50%).
const halfwayToLevel = () => {
  const addon = loggedIn(DATA_ENV + " __xp = 12300 UnitXP = function() return __xp end",
    { savedVariables: "VanguardDB.profiles = { Default = { QuestTracker = { autoTrack = false } } }" });
  addon.world.addQuest({ questID: 7, title: "Wolves", level: 8, watched: true, xp: 6925, objectives: [] });
  addon.world.addQuest({ questID: 8, title: "Boars", level: 8, xp: 6925, objectives: [] });
  addon.update(0);
  addon.eval("__xp = 26150");
  return addon;
};
// The tracker's XP-to-level line.
const levelLine = (addon) => addon.eval("return Vanguard_QuestTrackerFrame.levelXp:GetText()");

it("quest tracker: kill XP redraws the XP-to-level line", () => {
  const addon = halfwayToLevel();
  addon.fire("PLAYER_XP_UPDATE", "player");
  addon.advance(2);
  expect(levelLine(addon)).toBe("Quests: 100% of the XP to level");
});

it("quest tracker: the XP-to-level line ends inside the tracker's width, on one line, however long its text", () => {
  const addon = halfwayToLevel();
  addon.eval("Vanguard_QuestTrackerFrame.levelXp:SetText(string.rep('Missioni: 315% dell esperienza per salire di livello ', 2))");
  const line = addon.eval("local f = Vanguard_QuestTrackerFrame return { f.levelXp:GetRight() <= f.body:GetRight(), f.levelXp:GetWidth(), f.levelXp:CanWordWrap() }");
  expect(line, "the line is as wide as the tracker, at most, and does not wrap").toEqual([true, 260, false]);
});

it("quest tracker: a level-up redraws the XP-to-level line", () => {
  const addon = halfwayToLevel();
  addon.fire("PLAYER_LEVEL_UP", 9);
  addon.advance(2);
  expect(levelLine(addon)).toBe("Quests: 100% of the XP to level");
});

// W4-E-3: the quest log's Share button follows joining and leaving a group.
// Whether the quest log's Share button can be clicked.
const shareLit = (addon) => addon.eval("return Vanguard_QuestLog.buttons.share:IsEnabled()");

it("quest log: Share lights up when you join a group, without picking the quest again", () => {
  const addon = loggedIn();
  addon.world.addQuest({ questID: 7, title: "Wolves", level: 8, watched: true, pushable: true, objectives: [] });
  addon.eval("ns.GetModule('QuestLog').Open(7)");
  addon.update(0);
  const solo = shareLit(addon);
  addon.world.setUnit("party1", { name: "Mate", hp: 500, maxhp: 500, isPlayer: true, class: "WARRIOR" });
  addon.advance(1);
  expect([solo, shareLit(addon)]).toEqual([false, true]);
});

// W4-E-4: abandoning a quest that holds items names them, as the game's quest map does.
// The quest log open on TEST-ONLY quests: 7 holds a sack the client knows and an item it can't name yet.
const holdingItems = () => {
  const addon = loggedIn();
  addon.eval("__wfgWorld.items[90091] = { name = 'TEST-ONLY Sack' }");
  addon.world.addQuest({ questID: 7, title: "TEST-ONLY Wolves", level: 8, watched: true, objectives: [], abandonItems: [90091, 90092] });
  addon.world.addQuest({ questID: 8, title: "TEST-ONLY Boars", level: 8, objectives: [] });
  addon.eval("ns.GetModule('QuestLog').Open(7)");
  addon.update(0);
  return addon;
};
// The game popups showing, each as "NAME: arg | arg".
const shownPopups = (addon) => addon.eval("local out = {} for k, v in pairs(__wfgWorld.popups) do out[#out + 1] = k .. ': ' .. table.concat(v, ' | ') end table.sort(out) return out");

it("quest log: Abandon shows the game's warning naming the items it destroys", () => {
  const addon = holdingItems();
  logButton(addon, "abandon");
  expect(shownPopups(addon)).toEqual(["ABANDON_QUEST_WITH_ITEMS: TEST-ONLY Wolves | TEST-ONLY Sack"]);
});

it("quest log: Abandon on a quest holding nothing gets the plain confirmation", () => {
  const addon = holdingItems();
  addon.eval("ns.GetModule('QuestLog').Open(8)");
  logButton(addon, "abandon");
  expect(shownPopups(addon)).toEqual(["ABANDON_QUEST: TEST-ONLY Boars"]);
});

it("quest log: the question for marked quests names the items each destroys", () => {
  const addon = holdingItems();
  addon.eval("local QL = ns.GetModule('QuestLog') QL.marked = { [7] = true, [8] = true } QL.AbandonMarked()");
  expect(addon.eval("return Vanguard_Question.title:GetText()")).toBe("Abandon 2 quest(s)?\nTEST-ONLY Wolves (destroys TEST-ONLY Sack)\nTEST-ONLY Boars");
});

it("quest log: asking about marked quests closes the game's own Abandon box first", () => {
  const addon = holdingItems();
  logButton(addon, "abandon");
  expect(shownPopups(addon), "the game's box is open for quest 7").toEqual(["ABANDON_QUEST_WITH_ITEMS: TEST-ONLY Wolves | TEST-ONLY Sack"]);
  addon.eval("local QL = ns.GetModule('QuestLog') QL.marked = { [8] = true } QL.AbandonMarked()");
  expect(Object.keys(shownPopups(addon)), "marking moves the abandon target, so the box is closed").toEqual([]);
});

it("quest log: a marked quest that left the log before the answer is skipped, never the quest on show", () => {
  const addon = holdingItems();
  addon.world.addQuest({ questID: 9, title: "TEST-ONLY Hares", level: 8, objectives: [] });
  addon.eval("local QL = ns.GetModule('QuestLog') QL.marked = { [7] = true, [8] = true } QL.AbandonMarked()");
  addon.eval("table.remove(__wfgWorld.quests, 1) C_QuestLog.SetSelectedQuest = function(id) if C_QuestLog.GetLogIndexForQuestID(id) then __wfgWorld.selectedQuest = id end end");
  addon.eval("__wfgWorld.selectedQuest = 9");
  addon.click("Vanguard_Question.confirm");
  expect(addon.eval("local o = {} for _, q in ipairs(__wfgWorld.quests) do o[#o + 1] = q.questID end return o"), "7 had left, 8 went, 9 (on show) stays").toEqual([9]);
  expect(chatHas(addon, /Abandoned 1 quest\(s\)\./), "chat counts only the one abandoned").toBe(true);
});

// Gate three: a quest unmarked while the question was open stays, though another is still marked.
it("quest log: a quest unmarked while the abandon question is open is not abandoned", () => {
  const addon = holdingItems();
  addon.eval("local QL = ns.GetModule('QuestLog') QL.marked = { [7] = true, [8] = true } QL.AbandonMarked() QL.marked[8] = nil");
  addon.click("Vanguard_Question.confirm");
  expect(addon.eval("local o = {} for _, q in ipairs(__wfgWorld.quests) do o[#o + 1] = q.questID end return o"), "7 went, 8 (unmarked) stays").toEqual([8]);
});

it("quest log: a quest the game does not take as the one to abandon is left alone", () => {
  const addon = holdingItems();
  addon.eval("local QL = ns.GetModule('QuestLog') QL.marked = { [8] = true } QL.AbandonMarked() C_QuestLog.GetAbandonQuest = function() return 7 end");
  addon.click("Vanguard_Question.confirm");
  expect(addon.eval("local o = {} for _, q in ipairs(__wfgWorld.quests) do o[#o + 1] = q.questID end return o"), "nothing abandoned").toEqual([7, 8]);
});

// F-05: what the tracker's tooltip shows: its owner's title, each line, and whether it is shown.
const trackerTip = (addon) => addon.eval(`local lines = {}
  for i, l in ipairs(GameTooltip.__lines or {}) do lines[i] = l.text end
  return { GameTooltip:IsShown(), lines }`);
// Hovers tracker block i (nil: off everything).
const hoverBlock = (addon, i) => addon.eval(i ? `__wfgStub.hover(Vanguard_QuestTrackerFrame.blocks[${i}])` : "__wfgStub.hover(nil)");

it("quest tracker: hovering a quest shows its title, its objectives in full and, muted, what its clicks do", () => {
  const addon = loggedIn(TRACK_ENV);
  hoverBlock(addon, 1);
  const [shown, lines] = trackerTip(addon);
  expect([shown, lines[0], lines.length], "the tooltip, titled with the quest").toEqual([true, "TEST-ONLY Wolves", 4]);
  expect(lines[1], "each objective in its tracker colour").toContain("3/8 TEST-ONLY Wolves slain");
  expect(lines[3], "the clicks").toBe("Click: open · Shift-click: point the arrow · Right-click: stop watching");
  expect(addon.eval("local l = GameTooltip.__lines[4] local r, g, b = ns.Theme.RGB('muted') return l.r == r and l.g == g and l.b == b"), "in the muted tier").toBe(true);
  expect(addon.eval("return ns.Theme.RowParts(Vanguard_QuestTrackerFrame.blocks[1]).hover:IsShown()"), "the list row's hover wash").toBe(true);
  hoverBlock(addon);
  expect([trackerTip(addon)[0], addon.eval("return ns.Theme.RowParts(Vanguard_QuestTrackerFrame.blocks[1]).hover:IsShown()")], "leaving hides both").toEqual([false, false]);
});

// TEST-ONLY: every watched quest completes by a click once its objectives are done, and the game's call is recorded.
const AUTO_COMPLETE_ENV = `
  local oldInfo = C_QuestLog.GetInfo
  C_QuestLog.GetInfo = function(i) local info = oldInfo(i) if info then info.isAutoComplete = true end return info end
  ShowQuestComplete = function(id) __completed = id end
`;
it("quest tracker: a finished quest that completes by a click says so, and a click completes it", () => {
  const addon = loggedIn(TRACK_ENV + AUTO_COMPLETE_ENV);
  expect(tracker(addon).blocks[1][1], "the ready one reads Click to complete").toEqual(["Click to complete"]);
  expect(tracker(addon).blocks[0][1][0], "an unfinished one keeps its objectives").toContain("TEST-ONLY Wolves");
  hoverBlock(addon, 2);
  expect(trackerTip(addon)[1].slice(-1)[0], "its tooltip says the click completes").toBe("Click: complete · Shift-click: point the arrow · Right-click: stop watching");
  addon.eval("local b = Vanguard_QuestTrackerFrame.blocks[1] b.__scripts.OnClick(b, 'LeftButton')");
  expect(addon.eval("return __completed"), "clicking an unfinished one completes nothing").toBe(null);
  addon.eval("local b = Vanguard_QuestTrackerFrame.blocks[2] b.__scripts.OnClick(b, 'LeftButton')");
  expect(addon.eval("return __completed"), "clicking the finished one asks the game to complete it").toBe(90052);
});
it("quest tracker: without Quest guidance the complete tooltip leaves Shift-click out", () => {
  const addon = loggedIn(TRACK_ENV + AUTO_COMPLETE_ENV, { savedVariables: "VanguardDB.profiles = { Default = { modules = { QuestGuide = false } } }" });
  hoverBlock(addon, 2);
  expect(trackerTip(addon)[1].slice(-1)[0]).toBe("Click: complete · Right-click: stop watching");
});

it("quest tracker: no title tooltip in a fight", () => {
  const addon = loggedIn(TRACK_ENV);
  setCombat(addon, true);
  hoverBlock(addon, 1);
  expect(trackerTip(addon)[0]).toBe(false);
});

it("quest tracker: without Quest guidance the tooltip leaves Shift-click out", () => {
  const addon = loggedIn(TRACK_ENV, { savedVariables: "VanguardDB.profiles = { Default = { modules = { QuestGuide = false } } }" });
  hoverBlock(addon, 1);
  expect(trackerTip(addon)[1][3]).toBe("Click: open · Right-click: stop watching");
});

it("quest tracker: a challenge's tooltip names its right-click, and its heading takes no mouse", () => {
  const addon = loggedIn(TRACK_ENV + ACH_ENV + ONE_QUEST);
  expect(addon.eval("local b = Vanguard_QuestTrackerFrame.blocks return { b[1].__mouse, b[2].__mouse }"), "a quest takes the mouse, the heading doesn't").toEqual([true, false]);
  addon.eval("ns.GetModule('QuestTracker').TitleTooltip(Vanguard_QuestTrackerFrame.blocks[2])");
  expect(trackerTip(addon)[0], "the heading has no tooltip").toBe(false);
  hoverBlock(addon, 3);
  const lines = trackerTip(addon)[1];
  expect([lines[0], lines[lines.length - 1]]).toEqual(["TEST-ONLY Legacy Pathfinder", "Right-click: stop tracking"]);
});

it("quest tracker: a recipe's tooltip names its click and right-click", () => {
  const addon = loggedIn(TRACK_ENV);
  addon.eval("local QT = ns.GetModule('QuestTracker') local b = Vanguard_QuestTrackerFrame.blocks[1] QT.PaintBlock(b, { id = 1, title = 'TEST-ONLY Bolt', objectives = {}, recipe = true }) QT.TitleTooltip(b)");
  expect(trackerTip(addon)[1]).toEqual(["TEST-ONLY Bolt", "Click: open · Right-click: stop tracking"]);
});

it("quest tracker: a tooltip follows the row repainted under it, and goes when that row is a heading or a fight starts", () => {
  const addon = loggedIn(TRACK_ENV + ACH_ENV + ONE_QUEST);
  hoverBlock(addon, 1);
  addon.eval("__watches = { 90051 } ns.GetModule('QuestTracker').Refresh()");
  expect(trackerTip(addon)[1][0], "the block now holds the wolves").toBe("TEST-ONLY Wolves");
  setCombat(addon, true);
  addon.eval("ns.GetModule('QuestTracker').Refresh()");
  expect(trackerTip(addon)[0], "in a fight it goes").toBe(false);
  setCombat(addon, false);
  hoverBlock(addon);
  hoverBlock(addon, 1);
  addon.eval("__watches = {} ns.GetModule('QuestTracker').Refresh()");
  expect([trackerTip(addon)[0], addon.eval("local b = Vanguard_QuestTrackerFrame.blocks[1] return { b.title:GetText(), ns.Theme.RowParts(b).hover:IsShown() }")],
    "repainted as the heading: no tooltip, no wash").toEqual([false, ["Legacy challenges", false]]);
});

it("quest tracker: a failed quest reads Failed in the bad colour in place of its objectives; a hidden answer is not failed", () => {
  const addon = loggedIn(TRACK_ENV + "C_QuestLog.IsFailed = function(id) return __quests[id].failed end __quests[90051].failed = true __quests[90053].failed = { __secret = true }");
  const t = tracker(addon);
  expect([t.blocks[0][1], t.blocks[2][1]]).toEqual([["Failed"], ["TEST-ONLY Stone 0/1"]]);
  expect(isTok(addon, addon.eval("return Vanguard_QuestTrackerFrame.blocks[1].lines[1].text.__textColor"), "bad")).toBe(true);
});

it("quest history: a quest the client flags as done on this character, with no turn-in remembered, reads Done on this character", () => {
  const addon = loggedIn("__wfgWorld.questFacts[90081] = { done = true } __wfgWorld.questFacts[90082] = { done = __wfgWorld.secret() }");
  // Quest history's line for a quest id.
  const line = (id) => addon.eval(`return ns.GetModule('QuestHistory').Line(${id})`);
  expect([line(90081), line(90082), line(90083)], "flagged; hidden; not done").toEqual(["Done on this character", null, null]);
  addon.eval("ns.GetModule('QuestHistory').settings.track = false");
  expect(line(90081), "history off: no line").toBe(null);
});

it("quest history: the Quest history card's button lists the latest turn-ins in chat", () => {
  const addon = loggedIn("");
  addon.eval(`for _, p in ipairs(ns.Options.PAGES) do
      if p.key == "quests" then for _, r in ipairs(p.rows()) do if r[2] == "List latest turn-ins" then r[3]() end end end
    end`);
  expect(chatHas(addon, /No turn-ins remembered yet\./)).toBe(true);
});

it("quest history: the List latest turn-ins button is greyed while quest history is off", () => {
  const addon = loggedIn("");
  // Whether the button row says it is enabled.
  const enabled = () => addon.eval(`for _, p in ipairs(ns.Options.PAGES) do
      if p.key == "quests" then for _, r in ipairs(p.rows()) do if r[2] == "List latest turn-ins" then return r[4]() end end end
    end`);
  expect(enabled(), "on by default").toBe(true);
  addon.eval("ns.GetModule('QuestHistory').settings.track = false");
  expect(enabled(), "its switch off").toBe(false);
  addon.eval("ns.GetModule('QuestHistory').settings = nil");
  expect(enabled(), "its module off").toBe(false);
});
// TEST-ONLY game quest window: its OnEvent handler writes each event it is given to __gameSaw.
const GAME_WINDOW = `__gameSaw = {}
  QuestFrame:SetScript("OnEvent", function(_, event) __gameSaw[#__gameSaw + 1] = event end)
  QuestFrame:RegisterEvent("QUEST_FINISHED")`;
// The events the game window's handler was given, comma-separated.
const gameSaw = (addon) => addon.eval("return table.concat(__gameSaw, ',')");
// Whether the game's quest window and gossip manager hold their events, and whether Vanguard's dialog shows.
const quest = (addon) => addon.eval("return { QuestFrame:IsEventRegistered('QUEST_DETAIL'), CustomGossipFrameManager:IsEventRegistered('GOSSIP_SHOW'), Vanguard_QuestDialog:IsShown() }");
it("quest dialog: the session switch gives the game its windows back, and takes them again, with no reload", () => {
  const addon = loggedIn(QUEST_ENV + GAME_WINDOW);
  expect(quest(addon), "the dialog holds the game's events at login").toEqual([false, false, false]);
  addon.fire("QUEST_DETAIL");
  addon.eval("ns.GetModule('QuestDialog').HandBack(true)");
  expect([quest(addon), gameSaw(addon), addon.eval("return ns.GetModule('QuestDialog').IsHandedBack()")], "an open talk moves to the game's window; the events return").toEqual([[true, true, false], "QUEST_DETAIL", true]);
  addon.fire("QUEST_DETAIL");
  expect(quest(addon)[2], "handed back: a page event leaves the dialog hidden").toBe(false);
  addon.eval("ns.GetModule('QuestDialog').HandBack(false)");
  expect(quest(addon).slice(0, 2), "taken again").toEqual([false, false]);
  addon.fire("QUEST_DETAIL");
  expect(quest(addon)[2], "the dialog shows again").toBe(true);
  addon.eval("local QD = ns.GetModule('QuestDialog') QD.HandBack(false)");
  expect(addon.eval("return #ns.errors"), "no errors").toBe(0);
});
it("H44-17-50 quest dialog: the module restarted while handed back still takes the game's events when the switch goes off", () => {
  // A quest dialog restarted while handed back, then the switch turned off by the given route.
  const restart = (via) => {
    const addon = loggedIn(QUEST_ENV + GAME_WINDOW);
    const QD = "ns.GetModule('QuestDialog')";
    addon.eval(via.replace(/QD/g, QD));
    addon.fire("QUEST_DETAIL");
    return [...quest(addon), addon.eval(`return ${QD}.IsHandedBack()`)];
  };
  const hand = "QD.HandBack(true) ns.SetModuleEnabled('QuestDialog', false) ns.SetModuleEnabled('QuestDialog', true) QD.HandBack(false)";
  expect(restart(hand), "switch on, module off and on, switch off: the dialog alone shows").toEqual([false, false, true, false]);
  const stopped = "ns.SetModuleEnabled('QuestDialog', false) QD.HandBack(true) ns.SetModuleEnabled('QuestDialog', true) QD.HandBack(false)";
  expect(restart(stopped), "module off, switch on, module on, switch off: the same").toEqual([false, false, true, false]);
});
it("H44-17-51 quest dialog: a game handler that keeps failing is called on every hand-off, never paused for the session", () => {
  expectErrors(/^quest dialog hand-off: eval:\d+: TEST-ONLY game handler$/);
  const addon = loggedIn(QUEST_ENV + `__gameSaw = 0 QuestFrame:SetScript("OnEvent", function() __gameSaw = __gameSaw + 1 error("TEST-ONLY game handler") end)`, { savedVariables: "VanguardDB.profiles = { Default = { QuestDialog = { bypass = 'shift' } } }" });
  addon.eval("__shift = true");
  for (let i = 0; i < 12; i++) addon.fire("QUEST_DETAIL");
  expect(addon.eval("return { __gameSaw, #ns.paused }"), "all twelve reach the game's handler, none is paused").toEqual([12, 0]);
});
// The game opens its own window for a gossip with a registered texture kit (CustomGossipManagerMixin:HandleOpenEvent,
// forever and live Blizzard_UIPanels_Game/Mainline/CustomGossipFrameBase.lua:47-55; GetHandler at line 75).
it("H8-8-2 quest dialog: a gossip the game has its own window for goes to the game, a plain one to the dialog", () => {
  const addon = loggedIn(QUEST_ENV + GAME_WINDOW + `CustomGossipFrameManager:SetScript("OnEvent", function(_, event) __gameSaw[#__gameSaw + 1] = "manager " .. event end)
    CustomGossipFrameManager.handlers = { ["npe-guide"] = function() end }
    CustomGossipFrameManager.GetHandler = function(self, kit) return (kit and self.handlers) and self.handlers[kit] end`);
  addon.fire("GOSSIP_SHOW", "npe-guide");
  expect([gameSaw(addon), quest(addon)[2]], "a kit with a handler: the game's manager has the page, the dialog stays hidden").toEqual(["manager GOSSIP_SHOW", false]);
  addon.fire("GOSSIP_CLOSED");
  addon.update(0.5);
  addon.fire("GOSSIP_SHOW", "plain-kit");
  expect(quest(addon)[2], "a kit with none: the dialog's").toBe(true);
  addon.fire("GOSSIP_CLOSED");
  addon.eval("CustomGossipFrameManager.baseHandler = function() end");
  addon.fire("GOSSIP_SHOW");
  expect([quest(addon)[2], addon.eval("return #ns.errors")], "a base handler another addon set takes any page, with no error").toEqual([false, 0]);
});
// A second page can arrive with no GOSSIP_CLOSED between (GossipFrameSharedMixin:HandleShow only shows the window
// "if not self:IsShown()", Shared/GossipFrameShared.lua:190-210); in-game confirmation is still needed.
it("H45-9-1 quest dialog: a page the game takes mid-talk puts the dialog away, so its old lines pick nothing", () => {
  const addon = loggedIn(QUEST_ENV + GAME_WINDOW + `CustomGossipFrameManager:SetScript("OnEvent", function(_, event) __gameSaw[#__gameSaw + 1] = "manager " .. event end)
    CustomGossipFrameManager.handlers = { ["skoldushall"] = function() end }
    CustomGossipFrameManager.GetHandler = function(self, kit) return (kit and self.handlers) and self.handlers[kit] end`);
  addon.fire("GOSSIP_SHOW");
  addon.fire("GOSSIP_SHOW", "skoldushall");
  expect([gameSaw(addon), quest(addon)[2]], "the game has the page and the dialog, whose lines could no longer be clicked, is hidden").toEqual(["manager GOSSIP_SHOW", false]);
});
it("H45-9-1 quest dialog: the hand-off key held as the next page opens puts the dialog away", () => {
  const addon = loggedIn(QUEST_ENV + GAME_WINDOW, { savedVariables: "VanguardDB.profiles = { Default = { QuestDialog = { bypass = 'shift' } } }" });
  addon.fire("GOSSIP_SHOW");
  addon.eval("__shift = true");
  addon.fire("GOSSIP_SHOW");
  expect(quest(addon)[2], "the dialog is hidden for the page the game has").toBe(false);
});
it("quest dialog: a held modifier hands one talk to the game, and the dialog is back for the next", () => {
  const addon = loggedIn(QUEST_ENV + GAME_WINDOW, { savedVariables: "VanguardDB.profiles = { Default = { QuestDialog = { bypass = 'shift' } } }" });
  addon.eval("__shift = true");
  addon.fire("QUEST_DETAIL");
  addon.eval("__shift = false");
  addon.fire("QUEST_FINISHED");
  addon.update(0.5);
  expect([gameSaw(addon), quest(addon)[2]], "the game's handler had the page and the end; the dialog stayed hidden").toEqual(["QUEST_DETAIL,QUEST_FINISHED", false]);
  addon.fire("QUEST_DETAIL");
  expect([gameSaw(addon), quest(addon)[2]], "next talk without the key: the dialog's").toEqual(["QUEST_DETAIL,QUEST_FINISHED", true]);
});
it("quest dialog: a quest chosen in a game gossip window stays with the game; an unset modifier or none handed back is a no-op", () => {
  const addon = loggedIn(QUEST_ENV + GAME_WINDOW, { savedVariables: "VanguardDB.profiles = { Default = { QuestDialog = { bypass = 'shift' } } }" });
  addon.eval("__shift = true");
  addon.fire("GOSSIP_SHOW");
  addon.eval("__shift = false");
  addon.fire("GOSSIP_CLOSED");
  addon.fire("QUEST_DETAIL");
  addon.update(0.5);
  expect([gameSaw(addon), quest(addon)[2]], "the quest page right after the gossip closes is the game's too").toEqual(["QUEST_DETAIL", false]);
  const none = loggedIn(QUEST_ENV);
  none.eval("__shift = true");
  none.fire("QUEST_DETAIL");
  expect(quest(none)[2], "with no modifier chosen, Shift changes nothing").toBe(true);
  none.eval("local QD = ns.GetModule('QuestDialog') QD.HandBack(false) QD.HandBack(true) QD.HandBack(false)");
  expect(none.eval("return #ns.errors"), "flipping the switch twice is clean").toBe(0);
});
// TEST-ONLY game quest window that opens and closes through the panel manager, as the game's does (forever and live
// Interface/AddOns/Blizzard_UIPanels_Game/Mainline/QuestFrame.lua QuestFrame_OnEvent: HideUIPanel on QUEST_FINISHED,
// else ShowUIPanel(QuestFrame) and CloseQuest() when the window did not show). ShowUIPanel returns at once for a shown
// frame and HideUIPanel for a hidden one, before their combat check (Interface/AddOns/Blizzard_UIParentPanelManager/
// Shared/UIParentPanelManager.lua ShowUIPanel, HideUIPanel); the harness refuses the call to addon code in a fight.
const PANEL_QUEST_WINDOW = `__gameSaw = {}
  QuestFrame:SetScript("OnEvent", function(self, event)
    __gameSaw[#__gameSaw + 1] = event
    if event == "QUEST_FINISHED" then if QuestFrame:IsShown() then HideUIPanel(QuestFrame) end return end
    if not QuestFrame:IsShown() then ShowUIPanel(QuestFrame) end
    if not QuestFrame:IsShown() then CloseQuest() end
  end)
  for _, e in ipairs({ "QUEST_DETAIL", "QUEST_PROGRESS", "QUEST_COMPLETE", "QUEST_FINISHED" }) do QuestFrame:RegisterEvent(e) end`;
const BYPASS_SHIFT = { savedVariables: "VanguardDB.profiles = { Default = { QuestDialog = { bypass = 'shift' } } }" };
// Whether Vanguard's dialog and the game's quest window show, and the events the game's handler had.
const talk = (addon) => addon.eval("return { Vanguard_QuestDialog:IsShown(), QuestFrame:IsShown(), table.concat(__gameSaw, ',') }");
it("H64-q-1 quest dialog: in a fight a page for a game window that is not open shows in the dialog, and the talk stays open", () => {
  const addon = loggedIn(QUEST_ENV + PANEL_QUEST_WINDOW, BYPASS_SHIFT);
  setCombat(addon, true);
  addon.eval("__shift = true");
  addon.fire("QUEST_DETAIL");
  expect([talk(addon), calls(addon)], "the dialog has the page; the game's window was not asked, so nothing closed the talk").toEqual([[true, false, ""], []]);
});
it("H64-q-1 quest dialog: in a fight a page of a talk the game's open window has still goes to that window", () => {
  const addon = loggedIn(QUEST_ENV + PANEL_QUEST_WINDOW, BYPASS_SHIFT);
  addon.eval("__shift = true");
  addon.fire("QUEST_PROGRESS");
  addon.eval("__shift = false");
  setCombat(addon, true);
  addon.fire("QUEST_COMPLETE");
  expect(talk(addon), "the game's window shows the next page").toEqual([false, true, "QUEST_PROGRESS,QUEST_COMPLETE"]);
});
it("H64-q-1 quest dialog: a game talk that ends in a fight closes the game's window when the fight ends", () => {
  const addon = loggedIn(QUEST_ENV + PANEL_QUEST_WINDOW, BYPASS_SHIFT);
  addon.eval("__shift = true");
  addon.fire("QUEST_PROGRESS");
  addon.eval("__shift = false");
  setCombat(addon, true);
  addon.fire("QUEST_FINISHED");
  addon.update(0.5);
  expect(talk(addon), "in the fight the end waits").toEqual([false, true, "QUEST_PROGRESS"]);
  setCombat(addon, false);
  expect(talk(addon), "after it the game's window closes").toEqual([false, false, "QUEST_PROGRESS,QUEST_FINISHED"]);
});
// Opens a talk in the game's quest window (the hand-off key held as it opens).
function gameTalkOpen(addon) {
  addon.eval("__shift = true");
  addon.fire("QUEST_PROGRESS");
  addon.eval("__shift = false");
}
it("H64-G1 H64-CR-1 quest dialog: a quest page in the fight goes to the game's window still up on the ended talk, so one window shows it", () => {
  const addon = loggedIn(QUEST_ENV + PANEL_QUEST_WINDOW, BYPASS_SHIFT);
  gameTalkOpen(addon);
  setCombat(addon, true);
  addon.fire("QUEST_FINISHED");
  addon.update(0.5);
  addon.fire("QUEST_DETAIL");
  setCombat(addon, false);
  expect(talk(addon), "the game's window shows the new page; the old end is not sent, so the new talk stays open").toEqual([false, true, "QUEST_PROGRESS,QUEST_DETAIL"]);
});
// The game's quest and gossip windows share the panel manager's "left" area (Interface/AddOns/Blizzard_UIParentPanelManager/
// Mainline/UIPanelWindows.lua), so the gossip window it shows puts the stale quest window away (not modelled here).
it("H64-CR-1 quest dialog: a gossip the dialog took in the fight beside the game's stale quest window moves to the game's windows when the fight ends", () => {
  const addon = loggedIn(QUEST_ENV + PANEL_QUEST_WINDOW + `
  CustomGossipFrameManager:SetScript("OnEvent", function(_, event) __gameSaw[#__gameSaw + 1] = "manager " .. event end)`, BYPASS_SHIFT);
  gameTalkOpen(addon);
  setCombat(addon, true);
  addon.fire("QUEST_FINISHED");
  addon.update(0.5);
  addon.fire("GOSSIP_SHOW");
  expect(talk(addon)[0], "in the fight the dialog has the gossip").toBe(true);
  setCombat(addon, false);
  expect(talk(addon), "after it the gossip is the game's; the old end is not sent").toEqual([false, true, "QUEST_PROGRESS,manager GOSSIP_SHOW"]);
});
it("H64-q-1 quest dialog: the session switch turned on in a fight leaves the open page in the dialog until the next page", () => {
  const addon = loggedIn(QUEST_ENV + PANEL_QUEST_WINDOW);
  addon.fire("QUEST_DETAIL");
  setCombat(addon, true);
  addon.eval("ns.GetModule('QuestDialog').HandBack(true)");
  expect(talk(addon), "the dialog keeps the page; nothing reached the game's window").toEqual([true, false, ""]);
  addon.fire("QUEST_COMPLETE");
  expect(talk(addon), "the game's own window has the next page, and the dialog is put away").toEqual([false, true, "QUEST_COMPLETE"]);
});
it("quest dialog: the Quests page has the session switch and the modifier row, wired to the module", () => {
  const addon = loggedIn(QUEST_ENV + GAME_WINDOW);
  // Lua that finds the Quests page row with this caption in `row`.
  const row = (text) => `local rows for _, p in ipairs(ns.Options.PAGES) do if p.key == "quests" then rows = p.rows() end end
    local row for _, r in ipairs(rows) do if r[2] == "${text}" then row = r end end`;
  addon.eval(`${row("Use the game's quest windows for now")} row[4](true)`);
  expect(addon.eval(`${row("Use the game's quest windows for now")} return { row[3](), QuestFrame:IsEventRegistered("QUEST_DETAIL") }`), "the switch hands the windows back and reads true").toEqual([true, true]);
  addon.eval(`${row("Hold a key to open the game's windows")} row[5]("ctrl")`);
  expect(addon.eval("return ns.Settings('QuestDialog').bypass"), "the modifier row saves its choice").toBe("ctrl");
});

it("quest tracker: a quest whose title the client has not loaded gets a placeholder title in its tooltip, never a nil", () => {
  const addon = loggedIn(TRACK_ENV);
  addon.eval("__quests[90051].title = nil ns.GetModule('QuestTracker').Refresh()");
  addon.update(0);
  hoverBlock(addon, 1);
  expect(trackerTip(addon)[1][0], "the tooltip's first line").toBe("Quest");
});

it("quest log: the details select the quest in the game's log once, however often they are drawn", () => {
  const addon = loggedIn(TRACK_ENV + QLOG_ENV + "__sets = 0 C_QuestLog.SetSelectedQuest = function(id) __sets = __sets + 1 __selected = id end C_QuestLog.GetSelectedQuest = function() return __selected end");
  addon.eval("ns.GetModule('QuestLog').Select(90051) ns.GetModule('QuestLog').Select(90051) ns.GetModule('QuestLog').Refresh()");
  expect(addon.eval("return __sets"), "three renders of one quest, one selection").toBe(1);
  addon.eval("ns.GetModule('QuestLog').Select(90052)");
  expect(addon.eval("return { __sets, __selected }"), "another quest is selected").toEqual([2, 90052]);
});

it("quest log: a hidden CanAbandonQuest answer counts as no", () => {
  const addon = loggedIn(TRACK_ENV + QLOG_ENV + "C_QuestLog.CanAbandonQuest = function() return __wfgWorld.secret() end");
  expect(addon.eval("return ns.GetModule('QuestLog').CanAbandon(90052)")).toBe(false);
});

it("quest log: Abandon acts on the quest its row shows, by id; one that left the log, or that the game did not take, abandons nothing", () => {
  const addon = loggedIn(TRACK_ENV + QLOG_ENV + "__gone = {} C_QuestLog.AbandonQuest = function() __gone[#__gone + 1] = __abandoning end");
  addon.eval("Vanguard_QuestLogToggle.__scripts.OnClick(Vanguard_QuestLogToggle)");
  logLine(addon, 1);
  addon.eval("__quests[90051] = nil table.remove(__log, 2) __selected = 90052 __abandoning = 90052");
  logButton(addon, "abandon");
  expect([addon.eval("return __popup"), addon.eval("return __abandoning")], "the quest is gone: no question, and the game's other quest is not the one picked").toEqual([null, 90052]);
  const other = loggedIn(TRACK_ENV + QLOG_ENV + "C_QuestLog.SetAbandonQuest = function() __abandoning = 90053 end");
  other.eval("Vanguard_QuestLogToggle.__scripts.OnClick(Vanguard_QuestLogToggle)");
  logLine(other, 1);
  logButton(other, "abandon");
  expect(other.eval("return __popup"), "the game took another quest: no question").toBe(null);
});

it("quest log: a marked quest that left the log loses its mark, so taking it again does not bring it back marked", () => {
  const addon = loggedIn(TRACK_ENV + QLOG_ENV);
  addon.eval("Vanguard_QuestLogToggle.__scripts.OnClick(Vanguard_QuestLogToggle) __wfgWorld.keys.ctrl = true");
  logLine(addon, 1);
  addon.eval("__wfgWorld.keys.ctrl = false");
  expect(addon.eval("return ns.GetModule('QuestLog').MarkedCount()"), "marked").toBe(1);
  addon.eval("local q = __quests[90051] __quests[90051] = nil __gone_q = q");
  addon.fire("QUEST_REMOVED", 90051);
  addon.eval("__quests[90051] = __gone_q");
  expect(addon.eval("return ns.GetModule('QuestLog').MarkedCount()"), "taken again: not marked").toBe(0);
});

it("quest tracker: the game's tracker stays clear when its managed-frame container brings it back, also in a fight", () => {
  const addon = loggedIn(UNITS_ENV + TRACK_ENV);
  addon.update(0);
  const back = "ObjectiveTrackerFrame:SetParent(UIParent) ObjectiveTrackerFrame:Show() ObjectiveTrackerFrame:SetAlpha(1) return ObjectiveTrackerFrame:GetAlpha()";
  expect(addon.eval(back), "out of a fight").toBe(0);
  setCombat(addon, true);
  expect(addon.eval(back), "in a fight, where the park waits for its end").toBe(0);
});

// TEST-ONLY: the game's tracker with a quest line (a button), a bar on it that feels the mouse but lets clicks through, a
// protected part (the client locks its mouse in a fight), and an Update that takes a new line from its pool.
const TRACKER_PARTS = `
  __line = CreateFrame("Button", nil, ObjectiveTrackerFrame)
  __bar = CreateFrame("StatusBar", nil, __line) __bar:SetMouseMotionEnabled(true) __bar:SetMouseClickEnabled(false)
  __locked = CreateFrame("Button", nil, ObjectiveTrackerFrame) __wfgStub.protect(__locked)
  function ObjectiveTrackerFrame:Update() __added = __added or CreateFrame("Button", nil, ObjectiveTrackerFrame) end
`;
// The managed-frame container putting the tracker back on screen (ManagedFrameSystem.lua UpdateFrame, AnimInManagedFrames).
const TRACKER_BACK = "ObjectiveTrackerFrame:SetParent(UIParent) ObjectiveTrackerFrame:Show() ObjectiveTrackerFrame:SetAlpha(1)";
// Whether a click and the mouse moving over each part would land on it: drawn (alpha aside) and taking them.
const trackerMouse = (addon) => addon.eval(`local function lands(p) return { p:IsVisible() and p:IsMouseClickEnabled(), p:IsVisible() and p:IsMouseMotionEnabled() } end
  return { line = lands(__line), bar = lands(__bar), locked = lands(__locked), added = __added and lands(__added) or false }`);
it("quest tracker: the game's tracker put back on screen in a fight takes no click on its lines, and gets its mouse back once parked", () => {
  const addon = loggedIn(UNITS_ENV + TRACK_ENV + TRACKER_PARTS);
  setCombat(addon, true);
  addon.eval(TRACKER_BACK);
  addon.eval("ObjectiveTrackerFrame:Update()");
  expect(trackerMouse(addon), "in the fight: no click or tooltip lands on a line, the bar or a line the game adds; the protected part is left").toEqual({
    line: [false, false], bar: [false, false], locked: [true, true], added: [false, false] });
  setCombat(addon, false);
  expect(addon.eval("return { ObjectiveTrackerFrame:IsVisible(), __line:IsMouseClickEnabled(), __line:IsMouseMotionEnabled(), __bar:IsMouseClickEnabled(), __bar:IsMouseMotionEnabled(), __added:IsMouseClickEnabled() }"),
    "after it: parked out of sight, each part with the mouse it had").toEqual([false, true, true, false, true, true]);
});
it("quest tracker: a part of the game's tracker whose mouse the client holds secret is left as it is in a fight, with no error", () => {
  const addon = loggedIn(UNITS_ENV + TRACK_ENV + TRACKER_PARTS);
  addon.eval("__bar.IsMouseClickEnabled = function() return __wfgStub.world.secret(false) end");
  setCombat(addon, true);
  addon.eval(TRACKER_BACK);
  expect(addon.eval("return { #ns.errors, rawget(__bar, '__mouseMotion'), __line:IsMouseClickEnabled() }"),
    "nothing caught; the secret bar keeps its motion; the line beside it is muted").toEqual([0, true, false]);
  setCombat(addon, false);
  expect(addon.eval("return #ns.errors"), "nothing caught once parked").toBe(0);
});
it("quest tracker: with Vanguard's tracker off, the game's tracker takes clicks on its lines in a fight as before", () => {
  const off = loggedIn(TRACK_ENV + TRACKER_PARTS, { savedVariables: "VanguardDB.profiles = { Default = { QuestTracker = { own = false } } }" });
  setCombat(off, true);
  off.eval(TRACKER_BACK);
  off.eval("ObjectiveTrackerFrame:Update()");
  expect(trackerMouse(off), "the game's own tracker, untouched").toEqual({ line: [true, true], bar: [false, true], locked: [true, true], added: [true, true] });
});
// H46-27-1: the quest log's own switch turned off live (O.RestartSetting) leaves the earlier run's toggle hook in the gate; it must go quiet.
it("H46-27-1: with Vanguard's quest log switched off live, the game's button, a tracker title and /vg quests are the game's", () => {
  const addon = loggedIn(TRACK_ENV + QLOG_ENV + TOGGLE_ENV);
  addon.eval("ns.Settings('QuestLog').own = false ns.RestartModule('QuestLog')");
  addon.update(0.5);
  addon.eval("ToggleQuestLog()");
  expect(addon.eval("return { Vanguard_QuestLog:IsShown(), WorldMapFrame:IsShown(), __game }"), "the game's button opens the game's log").toEqual([false, true, 1]);
  addon.eval("local b = Vanguard_QuestTrackerFrame.blocks[1] b.__scripts.OnClick(b, 'LeftButton')");
  addon.slash("quests");
  expect([addon.eval("return Vanguard_QuestLog:IsShown()"), chatHas(addon, /quest log is off/)], "a tracker title and /vg quests leave Vanguard's log shut").toEqual([false, true]);
  addon.eval("ns.Settings('QuestLog').own = true ns.RestartModule('QuestLog')");
  addon.update(0.5);
  addon.eval("WorldMapFrame:Hide() ToggleQuestLog()");
  expect(addon.eval("return { Vanguard_QuestLog:IsShown(), WorldMapFrame:IsShown() }"), "switched back on, the button opens Vanguard's log again").toEqual([true, false]);
});
// H46-27-2: a tracker click opening another quest sets QL.selected before the render, so Select saw no change and kept the old scroll.
it("H46-27-2: a tracker click opening another quest starts its details at the top", () => {
  const addon = loggedIn(TRACK_ENV + QLOG_ENV + ` GetQuestLogQuestText = function() return "TEST-ONLY " .. string.rep("word ", 600) end`);
  addon.eval("ns.GetModule('QuestLog').Open(90051)");
  addon.eval("local s = Vanguard_QuestLog.detailScroll s.__scripts.OnMouseWheel(s, -3)");
  expect(addon.eval("return Vanguard_QuestLog.detailScroll:GetVerticalScroll()"), "the first quest's text scrolls").toBeGreaterThan(0);
  addon.eval("ns.GetModule('QuestLog').Open(90052)");
  expect(addon.eval("return { ns.GetModule('QuestLog').selected, Vanguard_QuestLog.detailScroll:GetVerticalScroll() }"), "another quest starts at the top").toEqual([90052, 0]);
  addon.eval("local s = Vanguard_QuestLog.detailScroll s.__scripts.OnMouseWheel(s, -3) ns.GetModule('QuestLog').Open(90052)");
  expect(addon.eval("return Vanguard_QuestLog.detailScroll:GetVerticalScroll()"), "reopening the same quest keeps the scroll").toBeGreaterThan(0);
});
// H46-27-54: Blizzard_UIPanels_Game Mainline/GossipFrame.lua:68-72 (GossipFrameMixin:OnEvent) and Mainline/QuestFrame.lua:86-91
// (QuestFrame_OnEvent) redraw their quest lines on QUEST_LOG_UPDATE; Vanguard's dialog did not.
it("H46-27-54: a gossip quest that becomes complete mid-talk lights its line; a detail page is not redrawn by the event", () => {
  const addon = loggedIn();
  addon.eval(`__wfgWorld.openNpc({ greeting = "x", active = { { title = "TEST-ONLY Speak", questID = 91904, questLevel = 5, isComplete = false } } })`);
  // Whether the first line's text is gold.
  const gold = () => isTok(addon, addon.eval("return Vanguard_QuestDialog.lines[1].text.__textColor"), "gold");
  const before = gold();
  addon.eval("__wfgWorld.npc.active[1].isComplete = true");
  addon.fire("QUEST_LOG_UPDATE");
  addon.update(0);
  expect([before, gold()], "the line turns gold once the quest is complete").toEqual([false, true]);
  addon.eval(`__wfgWorld.openNpc({ quest = { title = "TEST-ONLY Offer", questID = 91905, text = "x" } })`);
  addon.eval("__redraws = 0 local QD = ns.GetModule('QuestDialog') local redraw = QD.Redraw QD.Redraw = function(...) __redraws = __redraws + 1 return redraw(...) end");
  addon.fire("QUEST_LOG_UPDATE");
  addon.update(0);
  expect(addon.eval("return __redraws"), "a quest detail page is left alone").toBe(0);
});
// H46-27-51: QuestFrameProgressItems_Update (forever and live Blizzard_UIPanels_Game/Mainline/QuestFrame.lua) draws GetNumQuestCurrencies()
// required currencies from C_QuestOffer.GetQuestRequiredCurrencyInfo(i) (a QuestRequiredCurrencyInfo: texture, name, currencyID, quality,
// requiredAmount) under the "Required Items" text; their tooltip is GameTooltip:SetQuestCurrency("required", i).
it("H46-27-51: a quest that asks for a currency shows it on the progress page, with its amount, tooltip and caption", () => {
  const addon = loggedIn(CAPTIONS_ENV + `
    C_QuestOffer = C_QuestOffer or {}
    GetNumQuestCurrencies = function() return 1 end
    C_QuestOffer.GetQuestRequiredCurrencyInfo = function(i) return { name = "TEST-ONLY Marks", texture = 1, currencyID = 3000, quality = 1, requiredAmount = 10 } end
    __wfgWorld.npc = { quest = { title = "TEST-ONLY Pay", questID = 91901, progress = "x", complete = false, required = { { name = "TEST-ONLY Bar" } } } }`);
  addon.fire("QUEST_PROGRESS");
  // The names drawn on the cards.
  const names = () => Object.values(addon.eval("local f, out = Vanguard_QuestDialog, {} for i = 1, f.cards.used do out[i] = f.cards[i].name:GetText() end return out"));
  expect(names(), "the item card, then the currency").toEqual(["TEST-ONLY Bar", "TEST-ONLY Marks"]);
  expect(addon.eval("local c = Vanguard_QuestDialog.cards[2] return { c.item.count, c.item.currency, c.item.kind, c.item.index }"), "the amount asked for is the count").toEqual([10, true, "required", 1]);
  expect(addon.eval("return Vanguard_QuestDialog.captions[1]:GetText()"), "one Required items caption").toBe("TEST-ONLY Required items:");
  addon.eval("__wfgWorld.npc.quest.required = nil");
  addon.fire("QUEST_PROGRESS");
  expect([names(), addon.eval("return Vanguard_QuestDialog.captions.used")], "a page whose only required card is a currency keeps the caption").toEqual([["TEST-ONLY Marks"], 1]);
});
// H46-27-50: QuestFrameProgressItems_Update (Mainline/QuestFrame.lua) draws no required item while C_QuestOffer.GetHideRequiredItems()
// is true, and skips a slot with IsQuestItemHidden(i) ~= 0; the shown ones keep their slot number (SetID(i)).
it("H46-27-50: a quest's hidden required items are not on the progress page", () => {
  const addon = loggedIn(`
    C_QuestOffer = C_QuestOffer or {}
    IsQuestItemHidden = function(i) return i == 2 and 1 or 0 end
    __wfgWorld.npc = { quest = { title = "TEST-ONLY Hand", questID = 91900, progress = "x", complete = true,
      required = { { name = "TEST-ONLY Shown" }, { name = "TEST-ONLY Hidden" }, { name = "TEST-ONLY Third" } } } }`);
  addon.fire("QUEST_PROGRESS");
  // The cards drawn, as name#slot.
  const cards = () => Object.values(addon.eval("local f, out = Vanguard_QuestDialog, {} for i = 1, f.cards.used do out[i] = f.cards[i].name:GetText() .. '#' .. f.cards[i].item.index end return out"));
  expect(cards(), "the hidden slot is skipped, the others keep their slot numbers").toEqual(["TEST-ONLY Shown#1", "TEST-ONLY Third#3"]);
  addon.eval("IsQuestItemHidden = function() return { __secret = true } end");
  addon.fire("QUEST_PROGRESS");
  expect(cards().length, "a secret answer keeps every slot").toBe(3);
  addon.eval("IsQuestItemHidden = nil");
  addon.fire("QUEST_PROGRESS");
  expect(cards().length, "a client without the call keeps every slot").toBe(3);
  addon.eval("C_QuestOffer.GetHideRequiredItems = function() return true end");
  addon.fire("QUEST_PROGRESS");
  expect(cards(), "a quest that hides them all shows none").toEqual([]);
});
// H46-27-52 / H46-27-R1: QuestInfo_ShowRewards (Blizzard_UIPanels_Game/Mainline/QuestInfo.lua:607-650) reads a quest's items, choices, money and XP
// outside the reward panel (an offer) or in the quest log only when C_QuestLog.ShouldShowQuestRewards(questID); otherwise the rewards frame hides.
it("H46-27-52: a detail page whose rewards the game hides shows no reward card, money or XP", () => {
  const addon = loggedIn("");
  // Opens the offer; the number of cards and the money line.
  const offer = () => {
    addon.eval(`__wfgWorld.openNpc({ quest = { title = "TEST-ONLY Secret", questID = 91902, text = "x", money = 500, xp = 100, rewards = { { name = "TEST-ONLY Prize" } } } })`);
    return [addon.eval("return Vanguard_QuestDialog.cards.used"), addon.eval("return Vanguard_QuestDialog.money:GetText()")];
  };
  expect(offer()[0], "the game shows them by default").toBe(1);
  addon.eval("C_QuestLog.ShouldShowQuestRewards = function() return false end");
  expect(offer(), "hidden: no card, no money line").toEqual([0, ""]);
  addon.eval("C_QuestLog.ShouldShowQuestRewards = function() return { __secret = true } end");
  expect(offer()[0], "a secret answer keeps them shown").toBe(1);
});
it("H46-27-R1: the quest log's details show no rewards or money for a quest the game hides them for", () => {
  const addon = loggedIn(TRACK_ENV + QLOG_ENV);
  // The quest log's reward count and money line for the quest.
  const details = () => addon.eval("local d = ns.GetModule('QuestLog').Details(90051) return { #d.rewards, d.money }");
  const shown = details();
  expect(shown[0], "the rewards show by default").toBeGreaterThan(0);
  addon.eval("C_QuestLog.ShouldShowQuestRewards = function() return false end");
  expect(details(), "hidden: no cards, no money").toEqual([0, ""]);
  addon.eval("C_QuestLog.ShouldShowQuestRewards = nil");
  expect(details(), "a client without the call keeps them").toEqual(shown);
});

// Client rule: CustomGossipManagerMixin (/home/user/blizz/forever/Interface/AddOns/Blizzard_UIPanels_Game/Mainline/CustomGossipFrameBase.lua,
// the same on live: OnEvent 37-44, HandleOpenEvent 46-55, HideOpenedUIPanel 57-64, GetHandler 74-76): a kit's or a base handler's frame is
// kept as customFrame, and GOSSIP_CLOSED hides it.
const KIT_MANAGER = `
  __picker = CreateFrame("Frame", "TEST_ONLY_KitPicker", UIParent) __picker:Hide()
  CustomGossipFrameManager.handlers = { ["skoldushall"] = function() __picker:Show() return __picker end }
  CustomGossipFrameManager.GetHandler = function(self, kit) return (kit and self.handlers) and self.handlers[kit] end
  CustomGossipFrameManager:SetScript("OnEvent", function(self, event, kit)
    if event == "GOSSIP_SHOW" then
      local handler = self:GetHandler(kit)
      if handler then self.customFrame = handler(kit) end
    elseif event == "GOSSIP_CLOSED" and self.customFrame then
      self.customFrame:Hide() self.customFrame = nil
    end
  end)`;
it("H46-8-1: the hand-back ticked and unticked during a kit gossip, the talk's end still reaches the game's window", () => {
  const addon = loggedIn(QUEST_ENV + KIT_MANAGER);
  addon.fire("GOSSIP_SHOW", "skoldushall");
  expect(addon.eval("return { __picker:IsShown(), ns.GetModule('QuestDialog').gameTalk }"), "the game's picker has the talk").toEqual([true, true]);
  addon.eval("ns.GetModule('QuestDialog').HandBack(true) ns.GetModule('QuestDialog').HandBack(false)");
  addon.fire("GOSSIP_CLOSED");
  addon.update(0.5);
  expect(addon.eval("return __picker:IsShown()"), "the talk ended: the game's picker closes").toBe(false);
});
it("H46-8-1: the module switched off and on during a kit gossip, the talk's end still reaches the game's window", () => {
  const addon = loggedIn(QUEST_ENV + KIT_MANAGER);
  addon.fire("GOSSIP_SHOW", "skoldushall");
  addon.eval("ns.SetModuleEnabled('QuestDialog', false)");
  addon.update(0.5);
  addon.eval("ns.SetModuleEnabled('QuestDialog', true)");
  addon.update(0.5);
  addon.fire("GOSSIP_CLOSED");
  addon.update(0.5);
  expect(addon.eval("return __picker:IsShown()"), "the talk ended: the game's picker closes").toBe(false);
});
it("H46-8-1: a custom frame that is hidden, forbidden or not a frame does not count as a talk the game has", () => {
  const addon = loggedIn(QUEST_ENV + KIT_MANAGER);
  // Hands the talk back and takes it again with this custom frame set, and returns whether the game has it.
  const talk = (frame) => addon.eval(`local manager = _G.CustomGossipFrameManager
    if manager then manager.customFrame = ${frame} end
    ns.GetModule('QuestDialog').HandBack(true) ns.GetModule('QuestDialog').HandBack(false)
    return ns.GetModule('QuestDialog').gameTalk`);
  expect(talk("__picker"), "hidden").toBeFalsy();
  expect(talk("{}"), "no IsShown").toBeFalsy();
  addon.eval("__picker:Show() __picker.IsForbidden = function() return true end");
  expect(talk("__picker"), "forbidden").toBeFalsy();
  addon.eval("_G.CustomGossipFrameManager = false");
  expect(talk("nil"), "no manager").toBeFalsy();
});

// Client rule: QuestFrame_OnEvent returns at once for an adventure map's QUEST_DETAIL (/home/user/blizz/forever/Interface/AddOns/Blizzard_UIPanels_Game/Mainline/QuestFrame.lua:42-45),
// and the map's dialog takes the quest with C_AdventureMap.StartQuest, never AcceptQuest (Blizzard_AdventureMap/AM_QuestDialog.lua:257-261).
it("H46-8-R1: quest automation's accept leaves an adventure map's offer to the map, and still accepts any other", () => {
  const addon = loggedIn(QUEST_ENV, { savedVariables: "VanguardDB.profiles = { Default = { QuestAuto = { accept = true } } }" });
  addon.eval("QuestIsFromAdventureMap = function() return true end");
  calls(addon);
  addon.fire("QUEST_DETAIL", 0);
  expect(calls(addon), "nothing is accepted for the player").toEqual([]);
  addon.eval("QuestIsFromAdventureMap = function() return false end");
  addon.fire("QUEST_DETAIL", 0);
  expect(calls(addon), "an ordinary offer is accepted").toEqual(["accept nil"]);
});

it("quest history: unticking Remember who finished each quest greys the open window's List latest turn-ins button at once", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.eval('ns.Options.Show("quests")');
  // The button's enabled state as the window draws it.
  const enabled = () => addon.eval(`for _, w in ipairs(__wfgStub.frames) do
    if w.text and w.text.__text == "List latest turn-ins" and ns.Options.RevealRow(w) then return w:IsEnabled() end end`);
  expect(enabled(), "on by default").toBe(true);
  addon.eval('__click("Remember who finished each quest")');
  expect(enabled(), "its switch unticked").toBe(false);
  addon.eval('__click("Remember who finished each quest")');
  expect(enabled(), "ticked again").toBe(true);
});

// The header band is a HUD panel (T.HudPanel: 4 px corners, rounded by default since #926); its one-pixel accent line
// runs along the bottom edge, which is outside the arc for about 2 pixels at each end of a 4 px corner.
it("H72-h-3 the quest tracker's header line stops inside the band's rounded bottom corners, and runs full width square", () => {
  const addon = loggedIn(UI_ENV + TIDY_ENV + TRACKER_ENV, { savedVariables: "VanguardDB.profiles.Default = { QuestTracker = { own = false } }" });
  // How far in from the header's bottom corners the rule's two ends are anchored, and the header's bottom corner, in units.
  const ends = () => addon.eval(`local h = ObjectiveTrackerFrame.Header local p = ns.GetModule("MenuStrip").rules[1].__points
    return { p.BOTTOMLEFT.rel == h and p.BOTTOMLEFT.x, p.BOTTOMRIGHT.rel == h and -p.BOTTOMRIGHT.x, ns.Theme.CornerAt(h, "BOTTOMLEFT") }`);
  const [left, right, corner] = ends();
  expect(corner, "the band is rounded").toBeGreaterThan(0);
  expect([left, right], "the line starts and ends at the arcs").toEqual([corner, corner]);
  addon.eval('ns.Theme.Settings().corners = "square" ns.Theme.Refresh()');
  expect(ends(), "square corners: the line runs the band's whole width again").toEqual([0, 0, 0]);
});

// H49-R2: the tracker's brass rules (the game's tracker headers' and Vanguard's own) are one screen pixel tall after a UI scale change.
it("H49-R2 the quest tracker's rules stay one pixel tall after a UI scale change", () => {
  const addon = loggedIn(UI_ENV + TIDY_ENV + TRACKER_ENV, { savedVariables: "VanguardDB.profiles.Default = { QuestTracker = { own = false } }" });
  addon.eval("UIParent:SetScale(0.8) ns.Theme.Rescale()");
  addon.advance(1);
  const r = addon.eval(`local h = ObjectiveTrackerFrame.Header local rule = ns.GetModule("MenuStrip").rules[1]
    return rule:GetHeight() - ns.Theme.Pixel(h)`);
  expect(r).toBeCloseTo(0, 5);
  const own = loggedIn(TRACK_ENV);
  own.eval("UIParent:SetScale(0.8) ns.Theme.Rescale()");
  own.advance(1);
  expect(own.eval("local f = Vanguard_QuestTrackerFrame return f.rule:GetHeight() - ns.Theme.Pixel(f)")).toBeCloseTo(0, 5);
});
// H57-65: a plain frame takes no mouse in the game, so a click on an empty part of the window reached the world behind it;
// the game's own windows opt in (/home/user/blizz/{forever,live}/Interface/AddOns/Blizzard_UIPanels_Game/*/QuestFrame.xml QuestFrame
// and Blizzard_MailFrame/MailFrame.xml MailFrame: enableMouse="true").
it("H57-65 the quest dialog and the quest log take the mouse, so a click on a gap does not reach the world behind", () => {
  const addon = loggedIn(QUEST_ENV);
  expect(addon.eval("return { Vanguard_QuestDialog:IsMouseClickEnabled(), Vanguard_QuestLog:IsMouseClickEnabled() }")).toEqual([true, true]);
});
