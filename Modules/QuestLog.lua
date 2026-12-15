-- Vanguard's quest log: a window with your quests by zone on the left
-- ("[12] Title" in its difficulty color, a check when ready to turn in) and
-- the chosen quest on the right: its text, objectives and rewards, with
-- Track, Share, Abandon (through the game's own confirmation; Ctrl-click marks
-- several quests to abandon at once after one question) and Map.
-- The game's quest log key and micro button open it (and /vg quests); the
-- tracker's titles open it on that quest.

local ADDON, ns = ...
local L, T = ns.L, ns.Theme

local QL = ns.Module("QuestLog", { defaults = { own = true, xp = true }, live = true })

-- The window's default spot (its mover, registered by Enable).
QL.SPOT = { "CENTER", "CENTER", -200, 40 }

QL.collapsed = {}
-- Quests marked with Ctrl-click for Abandon (id -> true).
QL.marked = {}

-- Calls a C_QuestLog function by name, if this client has it.
local function questLog(name, ...)
  local fn = C_QuestLog and C_QuestLog[name]
  if type(fn) == "function" then return fn(...) end
end

-- The list ----------------------------------------------------------------------------------------

-- One log entry: a zone header { header, title, campaign }, or a quest { id, title, level, ready }; nil for hidden
-- ones and those the game's log leaves out.
local function entry(info)
  if type(info) ~= "table" or ns.IsTrue(info.isHidden) then return nil end
  if ns.IsTrue(info.isHeader) then return { header = true, title = info.title, campaign = ns.PlainNumber(info.campaignID) ~= nil } end
  local id = ns.GetModule("QuestTracker").Listed(info)
  if not id then return nil end
  return { id = id, title = info.title, level = info.level, ready = ns.GetModule("QuestTracker").IsReady(id) }
end

-- Drops the last entry when it is a zone header with no quest under it (a campaign header stays, as in the game).
local function trimEmptyHeader(out)
  local last = out[#out]
  if last and last.header and not last.campaign then out[#out] = nil end
end

-- Every entry in log order, a zone header only when a quest is listed under it.
local function logEntries()
  local out = {}
  for i = 1, ns.PlainNumber(questLog("GetNumQuestLogEntries")) or 0 do
    local e = entry(questLog("GetInfo", i))
    if e and e.header then trimEmptyHeader(out) end
    if e then out[#out + 1] = e end
  end
  trimEmptyHeader(out)
  return out
end

-- Your quests under their zone headers (a collapsed zone keeps its header, without its quests).
function QL.Entries()
  local out, zone = {}, nil
  for _, e in ipairs(logEntries()) do
    if e.header then zone = e.title end
    if e.header or not QL.collapsed[zone] then out[#out + 1] = e end
  end
  return out
end

-- Every quest in your log in log order, those under a folded zone too (headers aside).
local function allQuests()
  local out = {}
  for _, e in ipairs(logEntries()) do
    if not e.header then out[#out + 1] = e end
  end
  return out
end

-- A quest's zone header and title in your log (the group board's Find a group reads the dungeon from them); nil for
-- one not in the log.
function QL.ZoneOf(id)
  local zone
  for _, e in ipairs(logEntries()) do
    if e.header then zone = e.title end
    if e.id == id then return zone, e.title end
  end
end

-- How many quests you have (headers aside).
function QL.Count()
  return #allQuests()
end

-- The XP a quest's list line shows: its reward, or 0 with the setting off.
function QL.XP(id)
  return QL.settings and QL.settings.xp and ns.GetModule("DataBars").RewardXP(id) or 0
end

-- Details ----------------------------------------------------------------------------------------

-- A reward item for a card: its kind ("choice" or "reward"), slot and quest are what its tooltip is set from;
-- its link gives its sell price (the crown).
local function rewardItem(kind, i, id, name, texture, count, quality)
  return { kind = kind, index = i, questID = id, name = name, texture = texture, count = count, quality = quality, link = ns.CallIf(_G, "GetQuestLogItemLink", kind, i) }
end

-- The currency choice at overall slot i, with tipIndex its place among the currency choices (the game's tooltip
-- counts them apart from the items); nil when the client names none.
local function currencyChoice(id, i, tipIndex)
  local place = { kind = "choice", index = i, tipIndex = tipIndex, questID = id }
  return ns.QuestParts.CurrencyItem(questLog("GetQuestRewardCurrencyInfo", id, i, true), place)
end

-- The item choice at overall slot i, its link read by place, its place among the item choices (the game's quest
-- log numbers an item choice's link apart from the currencies); no link without a place (a currency the client
-- named none for, shown as an item card).
local function itemChoice(id, i, place)
  local item = rewardItem("choice", i, id, ns.CallIf(_G, "GetQuestLogChoiceInfo", i))
  item.link = place and ns.CallIf(_G, "GetQuestLogItemLink", "choice", place) or nil
  return item
end

-- The quest's reward choices, items and currencies in the game's order. A client that tells the two apart is
-- asked for the currencies too (GetNumQuestLogChoices's second argument, as the game's quest panel does).
local function choiceItems(id)
  local out, typed = {}, type(GetQuestLogChoiceInfoLootType) == "function"
  local seen = { [0] = 0, [1] = 0 }
  for i = 1, ns.PlainNumber(ns.CallIf(_G, "GetNumQuestLogChoices", id, typed or nil)) or 0 do
    local lootType = typed and ns.PlainNumber(GetQuestLogChoiceInfoLootType(i)) == 1 and 1 or 0
    seen[lootType] = seen[lootType] + 1
    local place = lootType == 0 and seen[0] or nil
    out[#out + 1] = (lootType == 1 and currencyChoice(id, i, seen[1])) or itemChoice(id, i, place)
    out[#out].tipIndex = out[#out].tipIndex or seen[0]
  end
  return out
end

-- The quest's reward items: choices, then what you always get.
local function rewardItems(id)
  local out = choiceItems(id)
  for i = 1, ns.PlainNumber(ns.CallIf(_G, "GetNumQuestLogRewards", id)) or 0 do
    out[#out + 1] = rewardItem("reward", i, id, ns.CallIf(_G, "GetQuestLogRewardInfo", i, id))
  end
  return out
end

-- The quest's money and XP, as "+1g 20s 0c · 450 XP" ("" for none).
local function moneyLine(id)
  return ns.QuestParts.MoneyText(ns.PlainNumber(ns.CallIf(_G, "GetQuestLogRewardMoney", id)), ns.PlainNumber(ns.CallIf(_G, "GetQuestLogRewardXP", id)))
end

-- Whether you watch a quest: it is in the watch list the tracker draws from (the client's watch type
-- can't be trusted to be nil for a quest you don't watch).
function QL.IsWatched(id)
  return ns.GetModule("QuestTracker").IsWatched(id)
end

-- What the chosen quest asks beside its objectives (QP.Needs: money and group size), and whether it failed
-- (a timed or escort quest that ran out); a read the client lacks or hides is left out.
local function requirements(id, d)
  d.needs, d.short = ns.QuestParts.Needs(questLog("GetRequiredMoney", id), questLog("GetSuggestedGroupSize", id))
  d.failed = ns.IsTrue(questLog("IsFailed", id))
  return d
end

-- Whether the game lets you abandon a quest (as its own quest map asks); a client without the call keeps
-- offering it, and a secret answer counts as no.
function QL.CanAbandon(id)
  local answer = questLog("CanAbandonQuest", id)
  return not ns.IsSecret(answer) and answer ~= false
end

-- Selects a quest in the game's log unless it is selected already: every render asks, and each Set would be one more
-- thing the client may answer with a log update.
local function selectInGame(id)
  if ns.PlainNumber(questLog("GetSelectedQuest")) ~= id then questLog("SetSelectedQuest", id) end
end

-- The chosen quest's details: { id, title, level, text, objectives, rewards, money, watched, shareable, abandonable,
-- done (the quest history line), needs and short (QP.Needs), failed }. It selects the quest in the game's log, which the
-- quest text read needs.
function QL.Details(id)
  local index = ns.PlainNumber(questLog("GetLogIndexForQuestID", id))
  local info = index and questLog("GetInfo", index)
  if type(info) ~= "table" then return nil end
  selectInGame(id)
  local text, hidden = ns.CallIf(_G, "GetQuestLogQuestText"), ns.QuestParts.RewardsHidden(id)
  return requirements(id, { id = id, title = info.title, level = info.level, text = text, objectives = ns.GetModule("QuestTracker").Objectives(id),
    rewards = not hidden and rewardItems(id) or {}, money = not hidden and moneyLine(id) or "", watched = QL.IsWatched(id),
    shareable = ns.IsTrue(questLog("IsPushableQuest", id)) and ns.IsTrue(ns.CallIf(_G, "IsInGroup")), abandonable = QL.CanAbandon(id), done = ns.GetModule("QuestHistory").Line(id) })
end

-- Actions ----------------------------------------------------------------------------------------

-- What chat says when the game didn't change a quest's watch, by whether it was watched.
local UNCHANGED = {
  [true] = { one = L["The game didn't untrack {quest} (1 quest tracked)."], many = L["The game didn't untrack {quest} ({count} quests tracked)."] },
  [false] = { one = L["The game didn't track {quest} (1 quest tracked)."], many = L["The game didn't track {quest} ({count} quests tracked)."] },
}

-- Starts or stops watching the chosen quest, then redraws it so the button shows what the game now says;
-- says so in chat when the game didn't change it (at its watch limit, say).
function QL.ToggleTrack(d)
  if d.watched then questLog("RemoveQuestWatch", d.id) else questLog("AddQuestWatch", d.id) end
  if QL.IsWatched(d.id) == d.watched then
    local values = { quest = ns.QuestParts.Plain(d.title), count = #ns.GetModule("QuestTracker").Watched() }
    local said = UNCHANGED[d.watched == true]
    ns.Chat(ns.Format(values.count == 1 and said.one or said.many, values))
  end
  QL.Select(d.id)
end

-- Shares the chosen quest with your group.
function QL.Share(d)
  questLog("SetSelectedQuest", d.id)
  ns.CallIf(_G, "QuestLogPushQuest")
end

-- The items the game destroys with the quest SetAbandonQuest picked, as "Name, Name" (as the game's quest
-- map lists them), or nil for none (an item the client can't name yet is left out, as there).
local function abandonItems()
  local names = {}
  for _, itemID in ipairs(questLog("GetAbandonQuestItems") or {}) do
    local name = ns.CallIf(C_Item, "GetItemInfo", itemID)
    if type(name) == "string" and not ns.IsSecret(name) then names[#names + 1] = name end
  end
  return #names > 0 and table.concat(names, ", ") or nil
end

-- Has the game take this very quest as the one to abandon, by its id: false when the log no longer has it or the game
-- picked another (the row on screen can be a frame behind the log, and the next quest slides into a gone one's place).
local function takeForAbandon(id)
  if not ns.PlainNumber(questLog("GetLogIndexForQuestID", id)) then return false end
  questLog("SetSelectedQuest", id)
  questLog("SetAbandonQuest")
  return ns.PlainNumber(questLog("GetAbandonQuest")) == id
end

-- Abandons the chosen quest, through the game's own confirmation (the one naming the items it destroys,
-- when it does); with quests marked (Ctrl-click a quest in the list), abandons the marked ones after one
-- question of Vanguard's.
function QL.Abandon(d)
  if QL.MarkedCount() > 0 then return QL.AbandonMarked() end
  if not takeForAbandon(d.id) then return QL.Refresh() end
  local title, items = ns.QuestParts.Plain(d.title), abandonItems()
  if items then return ns.CallIf(_G, "StaticPopup_Show", "ABANDON_QUEST_WITH_ITEMS", title, items) end
  ns.CallIf(_G, "StaticPopup_Show", "ABANDON_QUEST", title)
end

-- The marked quests still in your log that the game lets you abandon, as { id, title } in log order (a folded zone's marks count too).
function QL.MarkedQuests()
  local out = {}
  for _, e in ipairs(allQuests()) do
    if e.id and QL.marked[e.id] and QL.CanAbandon(e.id) then out[#out + 1] = e end
  end
  return out
end

-- How many quests are marked.
function QL.MarkedCount()
  return #QL.MarkedQuests()
end

-- Forgets the marks of quests the log no longer has (abandoned or turned in elsewhere), so a quest taken again
-- later does not come back marked.
function QL.ForgetGoneMarks()
  local held = {}
  for _, e in ipairs(allQuests()) do held[e.id] = true end
  for id in pairs(QL.marked) do
    if not held[id] then QL.marked[id] = nil end
  end
end

-- A quest left the log: its mark goes with it, whether or not the log window is open.
local function forgetMark(_, questID)
  local id = ns.PlainNumber(questID)
  if id then QL.marked[id] = nil end
end

-- Abandons one marked quest if it is still in the log and the game took it as the quest to abandon
-- (AbandonQuest names no quest, so a quest gone from the log must never fall through to the one still
-- selected); whether it did.
local function abandonOne(id)
  if not takeForAbandon(id) then return false end
  questLog("AbandonQuest")
  return true
end

-- Abandons each quest of the list that is still marked and still in the log (the question was the confirmation;
-- a quest unmarked while it was open stays), then clears the marks and says how many went.
local function abandonAll(list)
  local gone = 0
  for _, e in ipairs(list) do
    if QL.marked[e.id] and abandonOne(e.id) then gone = gone + 1 end
  end
  QL.marked = {}
  ns.Chat(ns.Format(L["Abandoned {count} quest(s)."], { count = gone }))
  QL.Refresh()
end

-- A marked quest's line in the abandon question: its title, and the items abandoning it destroys.
local function markedLine(e)
  local title, items = ns.QuestParts.Plain(e.title), takeForAbandon(e.id) and abandonItems() or nil
  return items and ns.Format(L["{quest} (destroys {items})"], { quest = title, items = items }) or title
end

-- Closes the game's own Abandon confirmations: picking the marked quests moves the quest they would abandon.
local function closeGameAbandon()
  ns.CallIf(_G, "StaticPopup_Hide", "ABANDON_QUEST")
  ns.CallIf(_G, "StaticPopup_Hide", "ABANDON_QUEST_WITH_ITEMS")
end

-- Asks, naming the marked quests (and the items they destroy), then abandons them all: the one path for a move that
-- can't be undone, so not in a fight; each quest is checked again as it goes (abandonAll), so a Yes after the marks
-- changed abandons only what is still marked.
function QL.AbandonMarked()
  closeGameAbandon()
  local list, names = QL.MarkedQuests(), {}
  for i, e in ipairs(list) do names[i] = markedLine(e) end
  if #list == 0 then return end
  local question = ns.Format(L["Abandon {count} quest(s)?\n{quests}"], { count = #list, quests = table.concat(names, "\n") })
  ns.Irreversible({ question = question, yes = L["Abandon"], act = function() abandonAll(list) end, still = function() return #QL.MarkedQuests() > 0 end })
end

-- Shows the chosen quest on the game's map.
function QL.ShowOnMap(d)
  if ns.WindowWaitsForCombat(L["The world map"]) then return end
  ns.CallIf(_G, "QuestMapFrame_OpenToQuestDetails", d.id)
end

-- Opening -----------------------------------------------------------------------------------------

-- Opens the log, on a quest when given one, with every zone the game folded opened (QT.OpenFolds).
function QL.Open(id)
  local other = id ~= nil and id ~= QL.selected
  QL.selected = id or QL.selected
  ns.GetModule("QuestTracker").OpenFolds()
  QL.frame:Show()
  QL.Refresh()
  if other then QL.frame.detailScroll:ScrollTo(0) end
  ns.Witness("8.3", QL.frame:IsShown(), "the quest log did not show")
end

-- Opens or closes the log.
function QL.Toggle()
  if QL.frame:IsShown() then return QL.frame:Hide() end
  QL.Open()
end

-- The game's quest log key(s) open this log instead (set out of combat; again when keys change). A bind that waited
-- for the end of a fight does nothing once the module has stopped, or the stop's clear would be undone.
function QL.BindKeys()
  ns.OutOfCombat(function()
    if not QL.scope:Running() then return end
    ClearOverrideBindings(QL.toggle)
    for _, key in ipairs({ ns.CallIf(_G, "GetBindingKey", "TOGGLEQUESTLOG") }) do
      SetOverrideBindingClick(QL.toggle, false, key, "Vanguard_QuestLogToggle")
    end
  end, "quest log keys")
end

-- The button the quest log key clicks (made once a session; the scope hides it when the module stops).
local function addToggle()
  QL.toggle = CreateFrame("Button", "Vanguard_QuestLogToggle", UIParent)
  QL.toggle:SetScript("OnClick", ns.Guard("click quest log toggle", QL.Toggle))
  return QL.toggle
end

-- The key's button, made once and shown again by each start (the scope hides it when the module stops).
local function keyButton(scope)
  local button = scope:Frame(QL.toggle or addToggle())
  button:Show()
end

-- Puts away the game's window its quest log toggle just opened, out of a fight only: the panel manager refuses
-- addon code in combat (Core/Combat.lua, ns.WindowWaitsForCombat), so there the window stays for the game to close.
local function hideGameLog()
  local map = _G.WorldMapFrame
  if ns.InCombat() or type(map) ~= "table" or type(HideUIPanel) ~= "function" then return end
  if map:IsShown() then HideUIPanel(map) end
end

-- The game's own quest log toggle ran (its micro button, or anything else that
-- calls it): open or close this log, and put away the game's window it just opened (hideGameLog).
function QL.OnGameToggle()
  QL.Toggle()
  hideGameLog()
end

-- Makes the game's quest log toggle (the micro button) open this log too: a hook that goes in once a session,
-- through the scope's gate, and does nothing while the module is switched off.
local function hookGameToggle(scope)
  if type(hooksecurefunc) ~= "function" or type(_G.ToggleQuestLog) ~= "function" then return end
  scope:Gate("quest log toggle", QL.OnGameToggle, function(gate) hooksecurefunc("ToggleQuestLog", ns.Guard("hook ToggleQuestLog", gate)) end)
end

-- Re-renders the log, if it is still open.
local function refreshIfOpen()
  if QL.frame:IsShown() then QL.Refresh() end
end

-- QUEST_LOG_UPDATE while the log is open: re-render it on the next frame (the
-- log fires many updates at once; a burst in one frame is one re-render).
local function refreshSoon()
  if QL.frame:IsShown() then ns.Soon("questlog", refreshIfOpen) end
end

-- Binds the quest log key (and keeps it bound), on a client that can.
local function bindKeys(scope)
  if type(SetOverrideBindingClick) ~= "function" or type(ClearOverrideBindings) ~= "function" then return end
  QL.BindKeys()
  scope:On("UPDATE_BINDINGS", QL.BindKeys)
end

-- Re-renders the log on the events that change it. Share is lit only in a group (as the game's quest map does
-- on GROUP_ROSTER_UPDATE); an item's info arriving can settle the reward crown.
local function watchEvents(scope)
  for _, event in ipairs({ "QUEST_LOG_UPDATE", "QUEST_WATCH_LIST_CHANGED", "GROUP_ROSTER_UPDATE", "GET_ITEM_INFO_RECEIVED" }) do
    scope:On(event, refreshSoon)
  end
  scope:On("QUEST_REMOVED", forgetMark)
end

-- The module switched off (Core/Modules.lua): the quest log key goes back to the game's own (the override binding is
-- cleared, out of combat). The window, its mover and its handlers go with the scope; the toggle hook goes quiet.
function QL.Disable()
  if QL.toggle and type(ClearOverrideBindings) == "function" then ns.OutOfCombat(function() ClearOverrideBindings(QL.toggle) end, "quest log keys") end
end

-- Whether Vanguard's own quest log is in use: the module live and its window switched on (a window built earlier in
-- the session stays built when the switch goes off).
function QL.InUse()
  return ns.ModuleLive("QuestLog") and QL.frame ~= nil and QL.settings ~= nil and QL.settings.own == true
end

-- Own window off: the toggle hook and the theme gate (kept from an earlier run in the session) point at nothing, so
-- the game's quest log button opens the game's log again.
local function pointAway(scope)
  scope:Point("quest log toggle", nil)
  scope:Point("theme", nil)
end

-- Module entry point (Core/Modules.lua): the window and the key's button are made once a session; everything else
-- goes through the scope.
function QL.Enable(settings, scope)
  QL.settings, QL.scope = settings, scope
  if not settings.own then return pointAway(scope) end
  ns.GetModule("QuestTracker").KeepFoldsOpen()
  if not QL.frame then QL.Build() end
  scope:Mover(QL.frame, "questlog", L["Quest log"], QL.SPOT)
  keyButton(scope)
  bindKeys(scope)
  hookGameToggle(scope)
  watchEvents(scope)
  scope:Gate("theme", refreshSoon, T.OnChanged)
end
