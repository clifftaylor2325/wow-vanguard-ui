-- Vanguard's quest dialog: talking to a quest giver opens a panel sized to
-- what it says, just above the frames around your character, instead of the
-- game's quest and gossip windows. It shows the NPC's portrait (a quest mark
-- when there is none to draw) and name, the text, numbered lines for quests and gossip
-- (click one, or press its number), reward cards with quality borders, and
-- the main button (Space presses it; Escape says goodbye).
--
-- It takes over only the gossip and quest events from the game's own windows
-- (they stay intact for other addons), and calls the game's own functions
-- for everything it does. Text the client hides shows as "…".

local ADDON, ns = ...
local L = ns.L

local QP = ns.QuestParts

local QD = ns.Module("QuestDialog", { defaults = { dialog = true, bypass = "none" }, live = true })

-- The panel's width, its least and greatest height (it is sized to what the page
-- holds; a longer text scrolls), and the reward cards in a row.
QD.W, QD.MIN_H, QD.MAX_H, QD.PER_ROW = 560, 160, 360, 3
-- The game's windows and the events this dialog takes from them.
QD.TAKEN = {
  QuestFrame = { "QUEST_GREETING", "QUEST_DETAIL", "QUEST_PROGRESS", "QUEST_COMPLETE", "QUEST_FINISHED" },
  GossipFrame = { "GOSSIP_SHOW", "GOSSIP_CLOSED" },
  CustomGossipFrameManager = { "GOSSIP_SHOW", "GOSSIP_CLOSED" },
}

-- Calls ----------------------------------------------------------------------------------------

-- Calls a C_GossipInfo function by name, if this client has it.
local function gossip(name, ...)
  return ns.CallIf(C_GossipInfo, name, ...)
end
QD.Gossip = gossip

-- Lines ----------------------------------------------------------------------------------------

-- A quest you can take: "!", in its difficulty color.
local function availableLine(level, title, select, questID)
  return { text = QP.Titled(level, title, questID), icon = QP.ICONS.available, color = { QP.LevelColor(level) }, select = select, quest = true }
end

-- A quest you have: "?" in gold when ready to turn in, gray while still in progress.
local function activeLine(level, title, complete, select, questID)
  local ready = ns.IsTrue(complete)
  return { text = QP.Titled(level, title, questID), icon = ready and QP.ICONS.ready or QP.ICONS.active, color = ready and "gold" or "text2", select = select, quest = true }
end

-- The NPC's gossip options in the game's order.
local function sortedOptions()
  local options = {}
  for _, o in ipairs(gossip("GetOptions") or {}) do options[#options + 1] = o end
  table.sort(options, function(a, b) return (a.orderIndex or 0) < (b.orderIndex or 0) end)
  return options
end

-- A gossip option line. It selects by orderIndex, as the game's own window does: the client may send an
-- option with no gossipOptionID, and SelectOption errors on a nil id.
local function optionLine(o)
  return { text = QP.Plain(o.name), icon = o.icon, color = "text", select = function() gossip("SelectOptionByIndex", o.orderIndex) end }
end

-- A gossip NPC's lines: quests to take, quests to turn in, then its options.
function QD.GossipLines()
  local out = {}
  for _, q in ipairs(gossip("GetAvailableQuests") or {}) do out[#out + 1] = availableLine(q.questLevel, q.title, function() gossip("SelectAvailableQuest", q.questID) end, ns.PlainNumber(q.questID)) end
  for _, q in ipairs(gossip("GetActiveQuests") or {}) do out[#out + 1] = activeLine(q.questLevel, q.title, q.isComplete, function() gossip("SelectActiveQuest", q.questID) end, ns.PlainNumber(q.questID)) end
  for _, o in ipairs(sortedOptions()) do out[#out + 1] = optionLine(o) end
  return out
end

-- The NPC's one option when the game goes to it directly instead of showing gossip (a flight master, a
-- vendor), or nil: as GossipFrameSharedMixin:HandleShow does, no quests to show, a single option flagged
-- selectOptionWhenOnlyOption, and an NPC that doesn't force its gossip (C_GossipInfo.ForceGossip).
local function directOption()
  local options = sortedOptions()
  local quests = #(gossip("GetAvailableQuests") or {}) + #(gossip("GetActiveQuests") or {})
  if quests > 0 or #options ~= 1 or ns.IsTrue(gossip("ForceGossip")) then return nil end
  return ns.IsTrue(options[1].selectOptionWhenOnlyOption) and options[1] or nil
end

-- Goes straight to the NPC's one option when the game would (the dialog doesn't open); true when it did.
function QD.SkipGossip()
  local option = directOption()
  if option then gossip("SelectOptionByIndex", option.orderIndex) end
  return option ~= nil
end

-- The greeting window's i-th quest on offer, with its ID (the New mark's key).
local function greetingAvailable(i)
  local questID = select(5, ns.CallIf(_G, "GetAvailableQuestInfo", i))
  return availableLine(ns.CallIf(_G, "GetAvailableLevel", i), ns.CallIf(_G, "GetAvailableTitle", i), function() SelectAvailableQuest(i) end, ns.PlainNumber(questID))
end

-- The greeting window's i-th quest to turn in, with its ID.
local function greetingActive(i)
  local title, complete = ns.CallIf(_G, "GetActiveTitle", i)
  local questID = ns.PlainNumber(ns.CallIf(_G, "GetActiveQuestID", i))
  return activeLine(ns.CallIf(_G, "GetActiveLevel", i), title, complete, function() SelectActiveQuest(i) end, questID)
end

-- A quest giver's lines without gossip (the game's greeting window).
function QD.GreetingLines()
  local out = {}
  for i = 1, ns.PlainNumber(ns.CallIf(_G, "GetNumAvailableQuests")) or 0 do out[#out + 1] = greetingAvailable(i) end
  for i = 1, ns.PlainNumber(ns.CallIf(_G, "GetNumActiveQuests")) or 0 do out[#out + 1] = greetingActive(i) end
  return out
end

-- Rewards --------------------------------------------------------------------------------------

-- One reward slot's card: the currency the client names for a currency choice (loot type 1), else the slot's item.
local function slotCard(kind, i)
  local isCurrency = kind == "choice" and ns.PlainNumber(ns.CallIf(_G, "GetQuestItemInfoLootType", kind, i)) == 1
  local currency = isCurrency and QP.CurrencyItem(ns.CallIf(C_QuestOffer, "GetQuestRewardCurrencyInfo", kind, i), { kind = kind, index = i })
  if currency then return currency end
  local name, texture, n, quality = ns.CallIf(_G, "GetQuestItemInfo", kind, i)
  return { kind = kind, index = i, name = name, texture = texture, count = n, quality = quality, link = ns.CallIf(_G, "GetQuestItemLink", kind, i) }
end

-- The quest's items of one kind ("choice", "reward" or "required"); a choice keeps its slot number, a currency's too.
function QD.Items(kind, count)
  local out = {}
  for i = 1, ns.PlainNumber(count) or 0 do out[#out + 1] = slotCard(kind, i) end
  return out
end

-- The money and XP a quest gives, as "+1g 20s 0c · 450 XP" ("" for none).
function QD.MoneyLine()
  return QP.MoneyText(ns.PlainNumber(ns.CallIf(_G, "GetRewardMoney")), ns.PlainNumber(ns.CallIf(_G, "GetRewardXP")))
end

-- The line for a reward spell by the kind the game files it under (QuestInfo.lua's headers): learned, a generic
-- unlock, or anything else it grants (an aura, say).
QD.SPELL_WORDS = {
  learned = L["Teaches: {spell}"],
  unlock = L["Unlocks: {spell}"],
  other = L["Grants: {spell}"],
}

-- Which kind of reward a spell is: learned (a spell or tradeskill), unlock, or other.
local function kindOf(spell)
  if ns.IsTrue(spell.isSpellLearned) or ns.IsTrue(spell.isTradeskill) then return "learned" end
  return ns.IsTrue(spell.genericUnlock) and "unlock" or "other"
end

-- Whether the game's window lists a reward spell: not one already in your spellbook, and not a boost spell.
local function shown(spell, spellID)
  local bank = Enum.SpellBookSpellBank and Enum.SpellBookSpellBank.Player
  local known = ns.CallIf(C_SpellBook, "IsSpellInSpellBook", spellID, bank, true)
  return known ~= true and not ns.IsTrue(spell.isBoostSpell)
end

-- The spells a quest teaches, unlocks or grants, as "Teaches: Name", "Unlocks: Name" or "Grants: Name".
local function spellRewards(info, questID)
  local out = {}
  for _, spellID in ipairs(ns.CallIf(info, "GetQuestRewardSpells", questID) or {}) do
    local spell = ns.CallIf(info, "GetQuestRewardSpellInfo", questID, spellID)
    if type(spell) == "table" and spell.name and shown(spell, spellID) then
      out[#out + 1] = ns.Format(QD.SPELL_WORDS[kindOf(spell)], { spell = QP.Plain(spell.name) })
    end
  end
  return out
end

-- A quest's spell and currency rewards as text ("Teaches: Name", "Grants: Name", "3 Marks"); none without the client's calls.
function QD.ExtraRewards(questID)
  local info = C_QuestInfoSystem
  if type(info) ~= "table" or not questID then return {} end
  local out = spellRewards(info, questID)
  for _, c in ipairs(ns.CallIf(info, "GetQuestRewardCurrencies", questID) or {}) do
    out[#out + 1] = (ns.PlainNumber(c.totalRewardAmount) or 0) .. " " .. QP.Plain(c.name)
  end
  return out
end

-- The open quest's spell and currency rewards, for the page to show under its text (QD.ExtraRewards).
function QD.PageExtras()
  return QD.ExtraRewards(ns.PlainNumber(ns.CallIf(_G, "GetQuestID")))
end

-- Closing --------------------------------------------------------------------------------------

-- Ends the talk with the NPC (the game's own goodbye for gossip and quests).
local function closeGame()
  gossip("CloseGossip")
  ns.CallIf(_G, "CloseQuest")
end

-- The player closed the dialog (Goodbye, Escape): the NPC talk ends too (see QD.OnHide).
function QD.Close()
  QD.frame:Hide()
end

-- The game ended the talk (or moved to the next page): hide without closing it again. A question the dialog
-- asked about the quest goes too, unanswered, so its Yes can't take the next quest that opens.
function QD.Quiet()
  ns.CancelAsk(QD.asked)
  QD.asked = nil
  QD.quiet = true
  QD.frame:Hide()
  QD.quiet = false
end

-- The dialog hid: the talk ends only when the player closed it (Goodbye, Escape).
-- Not when the game ended the talk (QD.Quiet), and not when the whole UI went
-- away (Alt-Z hides UIParent, which runs OnHide on its children): the dialog is
-- still marked shown then, so it comes back with the UI and the talk goes on.
function QD.OnHide()
  if QD.quiet or QD.frame:IsShown() then return end
  closeGame()
end

-- Pages ----------------------------------------------------------------------------------------

-- Goodbye: the button that leaves, alone at the far left of the dialog.
local GOODBYE = { L["Goodbye"], function() QD.Close() end }

-- Each page: what it shows, from the game's current quest or gossip.
QD.PAGES = {
  -- A gossip NPC: its greeting and lines.
  gossip = function() return { text = gossip("GetText"), lines = QD.GossipLines(), escape = GOODBYE } end,
  -- A quest giver without gossip: its greeting and quests.
  greeting = function() return { text = ns.CallIf(_G, "GetGreetingText"), lines = QD.GreetingLines(), escape = GOODBYE } end,
  -- A quest's details.
  detail = function() return QD.DetailPage() end,
  -- A quest being handed in.
  progress = function() return QD.ProgressPage() end,
  -- A quest's rewards.
  complete = function() return QD.CompletePage() end,
}

-- A question's No: declines the quest, as the game's own does. A question asked over it (ns.Ask tells its No
-- "replaced": a second click on Accept or Complete asks again) leaves the quest as it is.
local function declineUnlessReplaced(how)
  if how ~= "replaced" then ns.CallIf(_G, "DeclineQuest") end
end

-- Accepts the offered quest. One that flags you for PvP asks first, in the game's own words, as its own
-- Accept does (asked here, never with the game's popup, which would taint); No declines it, as the game's does.
local function acceptOffer()
  -- Takes the quest.
  local function accept() ns.CallIf(_G, "AcceptQuest") end
  if not QP.FlagsPVP() or type(CONFIRM_ACCEPT_PVP_QUEST) ~= "string" then return accept() end
  -- No: declines the quest. Kept on QD.asked so QD.Quiet can put the question away if the offer closes first.
  QD.asked = declineUnlessReplaced
  ns.Ask(CONFIRM_ACCEPT_PVP_QUEST, L["Accept"], accept, QD.asked)
end

-- A detail page's choices, rewards and money line: none of them where the game hides the quest's rewards.
local function offerRewards()
  if QP.RewardsHidden(ns.PlainNumber(ns.CallIf(_G, "GetQuestID"))) then return {}, {}, "" end
  return QD.Items("choice", ns.CallIf(_G, "GetNumQuestChoices")), QD.Items("reward", ns.CallIf(_G, "GetNumQuestRewards")), QD.MoneyLine()
end

-- A quest's details: accept it (or acknowledge one the game already accepted), or decline.
function QD.DetailPage()
  local auto = ns.CallIf(_G, "QuestGetAutoAccept") == true
  local choices, rewards, money = offerRewards()
  return {
    title = QP.WithMark(ns.CallIf(_G, "GetTitleText"), ns.PlainNumber(ns.CallIf(_G, "GetQuestID"))), text = ns.CallIf(_G, "GetQuestText"), objectives = ns.CallIf(_G, "GetObjectiveText"),
    needs = QP.Needs(0, ns.CallIf(_G, "GetSuggestedGroupSize")),
    done = ns.GetModule("QuestHistory").Line(ns.PlainNumber(ns.CallIf(_G, "GetQuestID"))),
    choices = choices, rewards = rewards, money = money,
    extras = QD.PageExtras(), primary = auto and { L["OK"], function() ns.CallIf(_G, "AcknowledgeAutoAcceptQuest") end } or { L["Accept"], acceptOffer },
    secondary = not auto and { L["Decline"], function() ns.CallIf(_G, "DeclineQuest") end } or nil,
  }
end

-- What the quest asks for to hand it in, as "Costs 5g 0s 0c" ("" for nothing).
function QD.CostLine()
  local cost = QP.Cost()
  return cost > 0 and ns.Format(L["Costs {money}"], { money = ns.GetModule("InfoStrip").Money(cost) }) or ""
end

-- One required currency's card as the game's progress page draws it (what it asks for as the count); nil when the
-- client gave none. Its tooltip is the currency's, by its place among the required currencies.
local function requiredCurrency(i)
  local info = ns.CallIf(C_QuestOffer, "GetQuestRequiredCurrencyInfo", i)
  if type(info) ~= "table" then return nil end
  return { kind = "required", index = i, currency = true, name = info.name, texture = info.texture, quality = info.quality, count = ns.PlainNumber(info.requiredAmount) }
end

-- The required items the game draws (QuestFrameProgressItems_Update): none while the quest hides them all, and not a
-- slot it hides (IsQuestItemHidden not 0); each keeps its slot number. A missing call or a secret answer keeps the slot.
local function requiredItems()
  local out = {}
  if ns.IsTrue(ns.CallIf(C_QuestOffer, "GetHideRequiredItems")) then return out end
  for i = 1, ns.PlainNumber(ns.CallIf(_G, "GetNumQuestItems")) or 0 do
    local hidden = ns.PlainNumber(ns.CallIf(_G, "IsQuestItemHidden", i))
    if hidden == nil or hidden == 0 then out[#out + 1] = slotCard("required", i) end
  end
  return out
end

-- What the progress page asks you to hand in: the items, then the currencies (the game's "Required items").
function QD.Required()
  local out = requiredItems()
  for i = 1, ns.PlainNumber(ns.CallIf(_G, "GetNumQuestCurrencies")) or 0 do out[#out + 1] = requiredCurrency(i) end
  return out
end

-- A quest you're turning in: what it still needs (items, and the money it costs), and Continue once you have it.
function QD.ProgressPage()
  return {
    title = ns.CallIf(_G, "GetTitleText"), text = ns.CallIf(_G, "GetProgressText"), rewards = QD.Required(), money = QD.CostLine(),
    primary = { L["Continue"], function() ns.CallIf(_G, "CompleteQuest") end, ns.CallIf(_G, "IsQuestCompletable") == true }, escape = GOODBYE,
  }
end

-- A quest you're finishing: pick a reward (when there's a choice), then Complete.
function QD.CompletePage()
  local choices = QD.Items("choice", ns.CallIf(_G, "GetNumQuestChoices"))
  return {
    title = ns.CallIf(_G, "GetTitleText"), text = ns.CallIf(_G, "GetRewardText"), choices = choices, rewards = QD.Items("reward", ns.CallIf(_G, "GetNumQuestRewards")),
    money = QD.MoneyLine(), extras = QD.PageExtras(), primary = { L["Complete"], QD.Complete, #choices <= 1 }, pick = #choices > 1, escape = GOODBYE,
  }
end

-- Takes the reward picked (or the only one) and finishes the quest. A quest that costs money asks first,
-- naming the cost, as the game's own Complete does; No declines the hand-in, as the game's does.
function QD.Complete()
  local choice, cost = QD.choice or (QD.page.choices and #QD.page.choices == 1 and 1) or 0, QP.Cost()
  -- Pays (when it costs) and takes the reward; no choice is 0, as the game's own window passes.
  local function take() ns.CallIf(_G, "GetQuestReward", choice) end
  if cost <= 0 then return take() end
  local text = ns.Format(L["Completing {quest} costs {money}. Complete it?"], { quest = QP.Plain(ns.CallIf(_G, "GetTitleText")), money = ns.GetModule("InfoStrip").Money(cost) })
  -- No: declines the hand-in and keeps the gold. Kept on QD.asked so QD.Quiet can put the question away.
  QD.asked = declineUnlessReplaced
  ns.Ask(text, L["Complete"], take, QD.asked)
end

-- Showing --------------------------------------------------------------------------------------

-- Gives the dialog the keyboard while it shows. Run out of combat: a key caught in a fight could not be
-- handed on to the game, so the dialog has no keys then.
local function takeKeys()
  QD.frame:EnableKeyboard(QD.frame:IsShown())
end

-- Whether this is an adventure map's offer, which has the map's own dialog (QuestFrame_OnEvent, QUEST_DETAIL branch,
-- Blizzard_UIPanels_Game/Mainline/QuestFrame.lua): nothing is done for it.
function QD.IsAdventureMapOffer(event)
  return event == "QUEST_DETAIL" and ns.CallIf(_G, "QuestIsFromAdventureMap") == true
end

-- Whether this is a quest the game accepted on its own from an area trigger: it is already in the log, and the game
-- closes the offer (CloseQuest) and opens no window. The game's tracker popup is not forwarded: that would run its
-- tracker code from here.
function QD.IsAutoAcceptedTriggerOffer(event)
  if event ~= "QUEST_DETAIL" then return false end
  return ns.CallIf(_G, "QuestGetAutoAccept") == true and ns.CallIf(_G, "QuestIsFromAreaTrigger") == true
end

-- Handles an offer the game shows no window for, and says whether it did: an adventure map's offer takes down a page
-- still showing (that page is not this offer's) and is left to the map; an auto-accepted one is closed, as the game does.
function QD.SkipWindowlessOffer(event)
  if QD.IsAdventureMapOffer(event) then
    QD.Quiet()
    return true
  end
  if not QD.IsAutoAcceptedTriggerOffer(event) then return false end
  ns.CallIf(_G, "CloseQuest")
  return true
end

-- Shows the dialog, for Test mode's 8.1 checked to be on screen.
local function showFrame()
  QD.frame:Show()
  ns.Witness("8.1", QD.frame:IsShown(), "the quest dialog did not show")
end

-- Shows a page (unless automation is about to answer it for you, the game shows no window for it, or the game's own
-- window has the talk). An offer an item started (QD.itemOffer) shows too, but no key answers it: you were looting,
-- not asking.
function QD.Show(key, event, ...)
  if QD.Bypassed(event, ...) then return end
  local auto = ns.GetModule("QuestAuto")
  if auto and auto.Claims and auto.Claims(event, ...) then return end
  if QD.SkipWindowlessOffer(event) then return end
  QD.itemOffer = QP.StartItem(event, ...)
  if key == "gossip" and QD.SkipGossip() then return end
  QD.key, QD.page, QD.choice, QD.event = key, QD.PAGES[key](), nil, event
  QD.Render(QD.page)
  showFrame()
  ns.OutOfCombat(takeKeys, "quest dialog keys")
end

-- The game finished loading an item's details: redraw the page (keeping a reward already picked and where you scrolled to).
function QD.Redraw()
  if not (QD.frame:IsShown() and QD.key) then return end
  local choice, scroll = QD.choice, QD.frame.scroll:GetVerticalScroll() or 0
  QD.page = QD.PAGES[QD.key]()
  QD.Render(QD.page)
  QD.frame.scroll:ScrollTo(scroll)
  if choice then QD.Pick(choice) end
end

-- Event -> the page it shows.
QD.EVENTS = { GOSSIP_SHOW = "gossip", QUEST_GREETING = "greeting", QUEST_DETAIL = "detail", QUEST_PROGRESS = "progress", QUEST_COMPLETE = "complete" }

-- The game's windows hand-off ------------------------------------------------------------------

-- The modifier setting's values and the client query each one asks.
QD.BYPASS_KEYS = { shift = "IsShiftKeyDown", ctrl = "IsControlKeyDown", alt = "IsAltKeyDown" }

-- Whether the modifier chosen to hand a talk to the game is held now.
function QD.BypassHeld()
  local query = QD.BYPASS_KEYS[ns.Settings("QuestDialog", QD.defaults).bypass]
  return query ~= nil and ns.CallIf(_G, query) == true
end

-- Calls fn(frame, events, name) for each of the game's quest and gossip windows this client has.
local function eachGameWindow(fn)
  for name, events in pairs(QD.TAKEN) do
    local f = _G[name]
    if type(f) == "table" and f.UnregisterEvent then fn(f, events, name) end
  end
end

-- Whether the window the game's gossip manager opened for a kit or another addon's handler shows (read only).
local function customGossipOpen()
  local manager = _G.CustomGossipFrameManager
  local f = type(manager) == "table" and manager.customFrame
  if type(f) ~= "table" or type(f.IsShown) ~= "function" then return false end
  return not (f.IsForbidden and f:IsForbidden()) and f:IsShown() == true
end

-- Whether the game's quest or gossip window, or the custom window its manager opened for a kit, shows a talk now
-- (the manager itself always shows, so it does not count).
local function gameWindowOpen()
  for _, name in ipairs({ "QuestFrame", "GossipFrame" }) do
    local f = _G[name]
    if type(f) == "table" and f.IsShown and f:IsShown() then return true end
  end
  return customGossipOpen()
end

-- Whether the game's window for this page already shows, so a page forwarded to it in a fight needs no panel call:
-- ShowUIPanel returns at once for a shown frame, before the check that refuses addon code in combat
-- (Interface/AddOns/Blizzard_UIParentPanelManager/Shared/UIParentPanelManager.lua ShowUIPanel).
local function pageWindowShows(event)
  local f = _G[event == "GOSSIP_SHOW" and "GossipFrame" or "QuestFrame"]
  if type(f) == "table" and f.IsShown and f:IsShown() then return true end
  return event == "GOSSIP_SHOW" and customGossipOpen()
end

-- Takes the gossip and quest events away from the game's windows, noting which of them had each. A talk the game's
-- window shows stays the game's until it ends (QD.gameTalk), so its pages and its end still reach that window.
local function takeOver()
  QD.had = {}
  eachGameWindow(function(f, events, name)
    QD.had[name] = {}
    for _, e in ipairs(events) do
      if not f.IsEventRegistered or f:IsEventRegistered(e) then QD.had[name][#QD.had[name] + 1] = e end
      f:UnregisterEvent(e)
    end
  end)
  QD.gameTalk, QD.closing = gameWindowOpen() or nil, nil
end

-- Gives the game's windows back the events they had before takeOver (they come for the next talk).
local function giveBack()
  eachGameWindow(function(f, _, name)
    for _, e in ipairs(QD.had and QD.had[name] or {}) do f:RegisterEvent(e) end
  end)
end

-- Whether a list of event names holds the event.
function QD.Lists(events, event)
  for _, e in ipairs(events) do
    if e == event then return true end
  end
  return false
end

-- Runs the game's own handler on one window for an event it would have had (reading a script is not replacing it).
-- One call per page the player opens, not a handler the client repeats, so it stays out of the error budget
-- (ns.TryRepeating would pause it for the session, and a module restart never forgets a game function).
local function forwardTo(f, event, args)
  local run = f.GetScript and f:GetScript("OnEvent")
  if run then ns.Try("quest dialog hand-off", run, f, event, unpack(args)) end
end

-- Runs the game's own handlers for an event their windows would have had.
function QD.Forward(event, ...)
  local args = { ... }
  eachGameWindow(function(f, events)
    if QD.Lists(events, event) then forwardTo(f, event, args) end
  end)
end

-- The game's windows get their events back, and a talk that is open moves to the game's window (the dialog hides
-- without closing the talk). Shared by the session hand-back switch and by the module being switched off. In a fight
-- the dialog keeps the open page until it ends: the game's window can't open for it then (QD.Bypassed).
local function handOver()
  giveBack()
  if ns.InCombat() then return end
  if QD.frame and QD.frame:IsShown() and QD.event then QD.Quiet() QD.Forward(QD.event) end
end

-- Hands the quest and gossip windows to the game for the session (on), or takes them back (off): the
-- dialog stops showing, and a talk that is open moves to the game's window. Not saved; a reload starts over.
-- While the dialog doesn't run (QD.had is cleared when the module stops, and never set while its dialog setting is
-- off) the switch only records the choice: taking the events then would leave no window at all for a talk. A
-- dialog that started while handed back keeps an empty record (the game holds the events), so switching off takes them.
function QD.HandBack(on)
  if QD.handedBack == on or not QD.had then QD.handedBack = on return end
  QD.handedBack = on
  if on then handOver() else takeOver() end
end

-- Whether the game's windows have the talk for this session.
function QD.IsHandedBack()
  return QD.handedBack == true
end

-- Whether the game has a window of its own for this gossip page: a handler registered for its texture kit (the
-- new-player guide, Torghast's level picker) or a base handler another addon set, as CustomGossipManagerMixin:
-- HandleOpenEvent chooses (Blizzard_UIPanels_Game/Mainline/CustomGossipFrameBase.lua). Reads the manager, never writes it.
local function gameGossipWindow(event, kit)
  local manager = event == "GOSSIP_SHOW" and _G.CustomGossipFrameManager
  if type(manager) ~= "table" or type(manager.GetHandler) ~= "function" then return false end
  local handler = ns.PlainText(kit) and manager:GetHandler(kit)
  return (handler or manager.baseHandler) ~= nil
end

-- Whether the game has this page: its talk is the game's, the hand-off key is held, the game has a window of its own for
-- it, or, in a fight, the page's game window still shows (a talk that ended in the fight leaves it up, as its HideUIPanel
-- waits): the page goes there, so one window shows the talk (ShowUIPanel returns at once for a shown frame).
local function gameHasPage(event, ...)
  if QD.gameTalk or QD.BypassHeld() or gameGossipWindow(event, ...) then return true end
  return ns.InCombat() and pageWindowShows(event)
end

-- A page event while the game has the talk (gameHasPage, or handed back): the game's window answers it, forwarded here when its events are taken. A
-- dialog still showing the page before is put away, so its old lines cannot pick on the game's new one. True when
-- the game has it. In a fight the dialog shows a page whose game window is not open yet: forwarded, the game's
-- ShowUIPanel would refuse Vanguard's code, and the game's handler would then end the talk (QuestFrame_OnEvent's
-- CloseQuest, GossipFrameSharedMixin:HandleShow's CloseGossip: Interface/AddOns/Blizzard_UIPanels_Game).
function QD.Bypassed(event, ...)
  if QD.handedBack and QD.frame:IsShown() then QD.Quiet() end
  if QD.handedBack then return true end
  if not gameHasPage(event, ...) then return false end
  if ns.InCombat() and not pageWindowShows(event) then return false end
  if QD.frame:IsShown() then QD.Quiet() end
  QD.gameTalk = true
  QD.closing = nil
  QD.Forward(event, ...)
  return true
end

-- At the fight's end, the end of a game talk held for it: sent while no talk is open. A talk the dialog took in the
-- fight beside the game's window still up on the old one moves to the game's windows instead: hiding that window
-- would end the dialog's talk (QuestFrame_OnHide's CloseQuest, Interface/AddOns/Blizzard_UIPanels_Game/Mainline/
-- QuestFrame.lua), and the window the game shows for it takes the old one's place.
local function sendHeldEnd(event, args)
  if QD.gameTalk then return end
  if not QD.frame:IsShown() then return QD.Forward(event, unpack(args)) end
  if not gameWindowOpen() then return end
  QD.Quiet()
  QD.gameTalk = true
  QD.Forward(QD.event)
end

-- The game's handlers get the end of a talk the game has. In a fight their HideUIPanel would refuse Vanguard's code
-- (Interface/AddOns/Blizzard_UIParentPanelManager/Shared/UIParentPanelManager.lua), so the end waits for the fight's
-- end (sendHeldEnd). A page of it the dialog showed in the fight is put away.
function QD.ForwardEnd(event, ...)
  QD.Quiet()
  if not ns.InCombat() then return QD.Forward(event, ...) end
  local args = { ... }
  ns.OutOfCombat(function() sendHeldEnd(event, args) end, "quest dialog " .. event)
end

-- The talk ended (gossip closed, quest finished): a talk the game has stays its own until a frame passes with
-- no next page (a gossip quest closes the gossip and opens the quest), then the dialog is ready again.
function QD.TalkEnded(event, ...)
  if not QD.gameTalk then return QD.Quiet() end
  QD.ForwardEnd(event, ...)
  QD.closing = true
  ns.Soon("questdialog game talk", function() QD.gameTalk = QD.closing ~= true end)
end

-- A fight starts: the dialog lets go of the keyboard, and takes it back when the fight ends if it still shows.
local function releaseKeys()
  QD.frame:EnableKeyboard(false)
  ns.AfterCombat(takeKeys, "quest dialog keys")
end

-- An item's info arrived (a reward's sell price, say, which settles the crown): redraw on the next frame,
-- once for a burst.
local function itemArrived()
  ns.Soon("questdialog items", QD.Redraw)
end

-- The quest log changed: a talk with lines (gossip or a greeting) redraws on the next frame, as the game's own gossip
-- and greeting windows do on QUEST_LOG_UPDATE (a quest turned complete lights its line). One comparison while none shows.
local function questsChanged()
  if QD.frame:IsShown() and (QD.key == "gossip" or QD.key == "greeting") then ns.Soon("questdialog items", QD.Redraw) end
end

-- The module switched off (Core/Modules.lua), always out of combat: the game's gossip and quest windows get back the
-- events Vanguard took, by the same path as the session hand-back switch, so the next talk opens them, and a talk
-- that is open moves to them. Vanguard's dialog, mover and handlers go with the scope. Needs an in-game look: that
-- registering these events on the game's windows from here leaves them untainted.
function QD.Disable()
  handOver()
  QD.had = nil
end

-- Module entry point (Core/Modules.lua): the dialog is built once a session; its mover and handlers go through the
-- scope. While the session hand-back switch is on the game keeps its events, as it does after a login.
function QD.Enable(settings, scope)
  if not settings.dialog then return end
  if not QD.frame then QD.Build() end
  scope:Mover(QD.frame, "questdialog", L["Quest dialog"], QD.DefaultPoint())
  if QD.handedBack then QD.had = {} else takeOver() end
  for event, key in pairs(QD.EVENTS) do scope:On(event, function(_, ...) QD.Show(key, event, ...) end) end
  for _, event in ipairs({ "GOSSIP_CLOSED", "QUEST_FINISHED" }) do scope:On(event, function(_, ...) QD.TalkEnded(event, ...) end) end
  scope:On("PLAYER_REGEN_DISABLED", releaseKeys)
  scope:On("QUEST_ITEM_UPDATE", QD.Redraw)
  scope:On("GET_ITEM_INFO_RECEIVED", itemArrived)
  scope:On("QUEST_LOG_UPDATE", questsChanged)
end
