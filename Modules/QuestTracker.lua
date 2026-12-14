-- Vanguard's quest tracker, in the tracker's spot under the info strip
-- (Modules/MenuStrip.lua makes the spot): each quest you watch as a block,
--   * "[12] Title" in its difficulty color ("Ready to turn in" when done, "Failed" when failed),
--   * its objectives, gray until each is done, then green,
--   * "Time left 4:32" while the quest is timed (the game's own timer frame is hidden with its tracker),
--   * its usable quest item as a button beside it (the game's own item use, with
--     its cooldown, a red tint out of range and the game's item tooltip).
-- Legacy challenges you track sit under a "Legacy challenges" heading, and recipes you track in a
-- profession window under "Recipes", each with its reagents ("2/4 Linen Cloth", green once you have them).
-- Left-click a title to open the quest; right-click to stop watching it; hover it for a tooltip that says so.
-- Quests are in the game's order, or nearest first. The game's objective
-- tracker is hidden in place while this one shows (it's an Edit Mode frame).
-- In combat the text still updates; the item buttons are secure, so they stay put
-- and are placed once, when combat ends. With a dedicated quest addon loaded, its own
-- tracker shows instead (unless the setting picks Vanguard's), so
-- there are never two.

local ADDON, ns = ...
local L, T = ns.L, ns.Theme

local QT = ns.Module("QuestTracker", { defaults = { own = true, order = "game", withQuestie = "questie", xp = true, levelXp = true, autoTrack = true, expanded = false, openFolds = true } })

QT.W, QT.H, QT.SORT_EVERY, QT.TICK_EVERY = 260, 174, 1, 1
-- The events that redraw the tracker; XP and a level-up move the "Quests: N% of the XP to level" line.
QT.EVENTS = { "QUEST_WATCH_LIST_CHANGED", "QUEST_LOG_UPDATE", "QUEST_ACCEPTED", "QUEST_REMOVED", "PLAYER_ENTERING_WORLD",
  "CONTENT_TRACKING_UPDATE", "TRACKED_ACHIEVEMENT_UPDATE", "TRACKED_ACHIEVEMENT_LIST_CHANGED", "ACHIEVEMENT_EARNED",
  "PLAYER_XP_UPDATE", "PLAYER_LEVEL_UP" }
-- The events that repaint the item buttons' cooldowns (Modules/RetailQuests.lua adds the spells' for a stage's spells).
QT.COOLDOWN_EVENTS = { "BAG_UPDATE_COOLDOWN" }
-- The events that change where a spot on the screen is in UIParent's units (the quest item buttons are placed by it).
QT.SCREEN_EVENTS = { "UI_SCALE_CHANGED", "DISPLAY_SIZE_CHANGED" }
-- Enum.CraftingReagentType.Basic (ProfessionConstantsDocumentation.lua), for a client without the Enum.
QT.BASIC_REAGENT = 1

-- Whether Vanguard's tracker shows with these settings: it's on, and the quest addon (when it's
-- loaded) isn't set to show its own tracker instead.
function QT.Shows(settings)
  if not settings.own then return false end
  local loaded = C_AddOns and C_AddOns.IsAddOnLoaded
  local questie = type(loaded) == "function" and loaded("Questie")
  return not (questie and settings.withQuestie == "questie")
end

-- Data -----------------------------------------------------------------------------------------

-- The quest IDs you watch, in the game's order.
function QT.Watched()
  local out = {}
  for i = 1, ns.PlainNumber(ns.CallIf(C_QuestLog, "GetNumQuestWatches")) or 0 do
    local id = ns.PlainNumber(ns.CallIf(C_QuestLog, "GetQuestIDForQuestWatchIndex", i))
    if id then out[#out + 1] = id end
  end
  return out
end

-- Whether the quest is watched: it is in the list the tracker draws from.
---@param id number
---@return boolean
function QT.IsWatched(id)
  for _, watched in ipairs(QT.Watched()) do
    if watched == id then return true end
  end
  return false
end

-- A quest's objectives as { text, done } (the quest log shows them too).
function QT.Objectives(id)
  local out = {}
  for _, o in ipairs(ns.CallIf(C_QuestLog, "GetQuestObjectives", id) or {}) do
    out[#out + 1] = { text = ns.QuestParts.Plain(o.text), done = ns.IsTrue(o.finished) }
  end
  return out
end

-- The quest's usable item { link, texture }, if it has one. The item goes once the quest is ready to turn in,
-- unless the game keeps showing it.
---@param logIndex number|nil
---@param ready boolean
---@return table|nil
function QT.QuestItem(logIndex, ready)
  if not logIndex or type(GetQuestLogSpecialItemInfo) ~= "function" then return nil end
  local link, texture, _, showsWhenReady = GetQuestLogSpecialItemInfo(logIndex)
  if type(link) == "string" and (not ready or ns.IsTrue(showsWhenReady)) then return { link = link, texture = texture } end
end

-- Opens every zone folded in the game's own quest list, since the log hides the quests under a folded
-- zone: Vanguard's lists read the whole log. The bottom zone first, so the places above it stay put.
function QT.OpenFolds()
  if type(ExpandQuestHeader) ~= "function" then return end
  for i = ns.PlainNumber((ns.CallIf(C_QuestLog, "GetNumQuestLogEntries"))) or 0, 1, -1 do
    local info = ns.CallIf(C_QuestLog, "GetInfo", i)
    if type(info) == "table" and ns.IsTrue(info.isHeader) and ns.IsTrue(info.isCollapsed) then ExpandQuestHeader(i) end
  end
end

-- The game folds every zone off the current map as you zone in (QuestMapFrame_ResetFilters, on
-- PLAYER_ENTERING_WORLD): they are opened on the next frame, after it, so the quest log, the XP lines, the
-- dungeon card and the tracker read every quest. The windowed world map's quest panel folds them again on each
-- map change while it is up, so they are opened again when the panel closes (the map closing, or its panel being
-- put away); a zone folded by hand stays folded until the next zone-in, that closing, or until Vanguard's log
-- opens. The Quests page's switch (openFolds) turns this off; it is read from the profile each time, so it
-- applies at once, and for the quest log while the tracker is off.
-- Only while Vanguard's tracker or its quest log is in use: the module on and its own window switched on (either
-- can stop live, and the handler and hook stay). Read from the settings, not from the tracker's frame, which a
-- login in a fight builds only after it.
local function foldsWanted()
  local tracker = ns.ModuleLive("QuestTracker") and QT.Shows(ns.Settings("QuestTracker", QT.defaults))
  return tracker or (ns.ModuleLive("QuestLog") and ns.Settings("QuestLog", ns.GetModule("QuestLog").defaults).own == true)
end

-- Opens the folds on the next frame when that is wanted and the Quests page's switch is on.
local function openFoldsSoon()
  if not foldsWanted() then return end
  if ns.Settings("QuestTracker", QT.defaults).openFolds then ns.Soon("quest folds", QT.OpenFolds) end
end

-- Has the game's map quest panel (QuestMapFrame, there before any addon loads) open the folds when it hides.
-- HookScript only: the game's frame keeps its own scripts.
local function hookMapPanel()
  local panel = _G.QuestMapFrame
  if type(panel) == "table" and panel.HookScript then panel:HookScript("OnHide", ns.Guard("quest folds", openFoldsSoon)) end
end

-- Starts the opening of folded zones (openFoldsSoon): now, at each zone-in and when the map's quest panel closes.
-- Vanguard's tracker and its quest log each ask from their Enable, once between them; with both switched off
-- nothing here runs and the game's quest log is left as the player folds it.
function QT.KeepFoldsOpen()
  if QT.keepsFolds then return end
  QT.keepsFolds = true
  ns.On("PLAYER_ENTERING_WORLD", ns.Guard("quest folds", openFoldsSoon))
  hookMapPanel()
  openFoldsSoon()
end

-- The quest id of a log row the game's own log lists, or nil: not a header, hidden or a task (a world quest or bonus
-- objective), and a bounty only once it is complete. The quest log, the XP footer and the XP tooltip share this rule.
---@param info table|nil  A C_QuestLog.GetInfo row.
---@return number|nil
function QT.Listed(info)
  if type(info) ~= "table" or ns.IsTrue(info.isHeader) or ns.IsTrue(info.isHidden) or ns.IsTrue(info.isTask) then return nil end
  local id = ns.PlainNumber(info.questID)
  if id and ns.IsTrue(info.isBounty) and not ns.IsTrue(ns.CallIf(C_QuestLog, "IsComplete", id)) then return nil end
  return id
end

-- A quest's place in the log (it moves as quests come and go), or nil when the log doesn't have it.
function QT.LogIndex(id)
  return ns.PlainNumber(ns.CallIf(C_QuestLog, "GetLogIndexForQuestID", id))
end

-- Whether the quest is ready to turn in: the game's ready flag, or complete. The quest log's list uses it too.
---@param id number
---@return boolean
function QT.IsReady(id)
  return ns.IsTrue(ns.CallIf(C_QuestLog, "ReadyForTurnIn", id)) or ns.IsTrue(ns.CallIf(C_QuestLog, "IsComplete", id))
end

-- Whether the game marks the quest failed (a timed one run out, say); a hidden answer counts as no.
---@param id number
---@return boolean
function QT.IsFailed(id)
  return ns.IsTrue(ns.CallIf(C_QuestLog, "IsFailed", id))
end

-- One watched quest: { id, title, level, ready, autoComplete, failed, objectives, item, xp }, or nil when the log doesn't have it.
-- The XP switch is read from the profile: the arrow and the minimap marks ask with this module off, before any QT.Enable.
function QT.Quest(id)
  local index = QT.LogIndex(id)
  local info = index and ns.CallIf(C_QuestLog, "GetInfo", index)
  if type(info) ~= "table" then return nil end
  local ready = QT.IsReady(id)
  return { id = id, title = info.title, level = info.level, ready = ready, autoComplete = ns.IsTrue(info.isAutoComplete), failed = QT.IsFailed(id), objectives = QT.Objectives(id), item = QT.QuestItem(index, ready),
    xp = ns.Settings("QuestTracker", QT.defaults).xp and ns.GetModule("DataBars").RewardXP(id) or 0 }
end

-- How far a quest is (squared), or nil when the client won't say or says it isn't on your continent (that
-- distance means nothing). A client with one return keeps the distance.
---@param id number
---@return number|nil
function QT.DistanceSq(id)
  local sq, onContinent = ns.CallIf(C_QuestLog, "GetDistanceSqToQuest", id)
  if not ns.IsSecret(onContinent) and onContinent == false then return nil end
  return ns.PlainNumber(sq)
end

-- How far a quest is (squared), or a long way when it can't be told.
local function distance(q)
  return QT.DistanceSq(q.id) or math.huge
end

-- Seconds left on each timed quest, by quest id, on WoW Forever: C_QuestLog.GetQuestTimers (the call the game's
-- own timer frame reads; QuestLogDocumentation.lua's QuestTimerInfo). A timer the client hides is left out.
local function questTimers()
  local out = {}
  for _, info in ipairs(ns.PlainTable(ns.CallIf(C_QuestLog, "GetQuestTimers")) or {}) do
    local id, left = ns.PlainTable(info) and ns.PlainNumber(info.questID), ns.PlainTable(info) and ns.PlainNumber(info.questTimer)
    if id and left then out[id] = left end
  end
  return out
end

-- The same on Retail, which has no GetQuestTimers: each watched quest's (the ids given) C_QuestLog.GetTimeAllowed (its whole
-- time and the seconds gone, as the game's own tracker reads them), while time is left and the quest is neither ready
-- nor failed (live Blizzard_QuestObjectiveTracker.lua adds the timer bar only in its last branch, after those two).
-- A hidden value is left out.
local function timesAllowed(watched)
  local out = {}
  for _, id in ipairs(watched) do
    local total, gone = ns.CallIf(C_QuestLog, "GetTimeAllowed", id)
    total, gone = ns.PlainNumber(total), ns.PlainNumber(gone)
    if total and gone and gone < total and not (QT.IsReady(id) or QT.IsFailed(id)) then out[id] = total - gone end
  end
  return out
end

-- Seconds left on each timed quest, by quest id: the running client's call, picked once. Takes the watched ids.
QT.Timers = ns.ClientData({ forever = questTimers, retail = timesAllowed })

-- A countdown as minutes and seconds ("4:32"; an hour and more as "61:05").
function QT.Clock(seconds)
  local s = math.max(0, math.floor(seconds))
  return string.format("%d:%02d", math.floor(s / 60), s % 60)
end

-- Keeps a countdown moving: a once-a-second redraw while a watched quest's timer runs (and the tracker
-- shows, not folded), stopped when none is left. A timed quest nobody watches draws no countdown, so it ticks nothing.
function QT.TickTimers(timed)
  ns.Every("quest timers", timed and QT.TICK_EVERY or nil, QT.Refresh, QT.frame)
end

-- Every watched quest, in the chosen order, each timed one with its seconds left; and whether any is timed.
function QT.Quests()
  local watched = QT.Watched()
  local out, timers, timed = {}, QT.Timers(watched), false
  for _, id in ipairs(watched) do
    local q = QT.Quest(id)
    if q then q.timer = timers[id] timed = timed or q.timer ~= nil out[#out + 1] = q end
  end
  if QT.settings.order == "nearest" then
    table.sort(out, function(a, b) return distance(a) < distance(b) end)
  end
  return out, timed
end

-- "Quests: 62% of the XP to level": the XP your quest log gives against what this level still needs.
-- nil at the level cap, when no quest in the log gives XP, or when the client hides a value.
function QT.LevelLine()
  local DB = ns.GetModule("DataBars")
  local need, total = DB.XPToLevel(), DB.LogXP()
  if not need or total <= 0 then return nil end
  return ns.Format(L["Quests: {percent}% of the XP to level"], { percent = math.floor(total / need * 100) })
end

-- Whether the game's own tracker would watch a quest that was just accepted: it leaves bounty and task
-- (world) quests out of the watch list.
local function watchedOnAccept(id)
  return not (ns.IsTrue(ns.CallIf(C_QuestLog, "IsQuestBounty", id)) or ns.IsTrue(ns.CallIf(C_QuestLog, "IsQuestTask", id)))
end

-- A quest was accepted: watch it unless it is watched already (the game may have; adding is safe either way,
-- and the game itself refuses past its watch limit) or the game would not (a world or bounty quest). Older
-- clients send the log index before the id.
function QT.AutoTrack(_, first, second)
  local id = ns.PlainNumber(second or first)
  if not (QT.settings.autoTrack and id) or QT.IsWatched(id) or not watchedOnAccept(id) then return end
  ns.CallIf(C_QuestLog, "AddQuestWatch", id)
end

-- The watch list put in the game's order again on a new area, as the game's own tracker did (its events are
-- off while this tracker shows). With the nearest-first order the tracker sorts itself.
function QT.SortWatches()
  if QT.settings.order == "game" then ns.CallIf(C_QuestLog, "SortQuestWatches") end
end

-- The game also sorts again when a zone change puts you on another map (Blizzard_ObjectiveTracker.lua), once
-- per map; the nearest-first order sorts itself.
function QT.SortOnMapChange()
  local mapID = ns.PlainNumber(ns.CallIf(C_Map, "GetBestMapForUnit", "player"))
  if mapID == QT.sortedMap then return end
  QT.sortedMap = mapID
  QT.SortWatches()
end

-- The achievement type of the content tracker (Enum.ContentTrackingType.Achievement), or nil without it.
local function achievementType()
  local types = Enum and Enum.ContentTrackingType
  return types and types.Achievement
end

-- A tracked achievement's criteria as { text, done }, in the game's order.
local function achievementCriteria(id)
  local out = {}
  for i = 1, ns.PlainNumber(ns.CallIf(_G, "GetAchievementNumCriteria", id)) or 0 do
    local text, _, done = ns.CallIf(_G, "GetAchievementCriteriaInfo", id, i)
    out[#out + 1] = { text = ns.QuestParts.Plain(text or ""), done = ns.IsTrue(done) }
  end
  return out
end

-- The heading over tracked achievements: Forever's "Legacy challenges", Retail's "Achievements".
QT.ACHIEVEMENT_HEADING = ns.ClientData({ forever = L["Legacy challenges"], retail = L["Achievements"] })

-- A tracked achievement's lines: its criteria, or its description when it has none (as the game's tracker does).
local function achievementObjectives(id, description)
  local criteria = achievementCriteria(id)
  if #criteria > 0 or type(description) ~= "string" then return criteria end
  return { { text = ns.QuestParts.Plain(description), done = false } }
end

-- One tracked achievement (a Legacy challenge on Forever): { id, title, ready, objectives, achievement = true },
-- or nil when the client doesn't have it or you have earned it (the game's tracker drops it on both clients: Blizzard_
-- AchievementObjectiveTracker.lua, "if wasEarnedByMe then showAchievement = false"). One completed on another
-- character reads "Complete".
function QT.Achievement(id)
  local _, name, _, completed, _, _, _, description, _, _, _, _, earnedByMe = ns.CallIf(_G, "GetAchievementInfo", id)
  if type(name) ~= "string" or ns.IsTrue(earnedByMe) then return nil end
  return { id = id, title = name, ready = ns.IsTrue(completed), objectives = achievementObjectives(id, description), achievement = true }
end

-- The achievements you track, in the game's order.
function QT.Achievements()
  local out, kind = {}, achievementType()
  if not (kind and C_ContentTracking and C_ContentTracking.GetTrackedIDs) then return out end
  for _, id in ipairs(C_ContentTracking.GetTrackedIDs(kind) or {}) do
    local a = QT.Achievement(id)
    if a then out[#out + 1] = a end
  end
  return out
end

-- Recipes --------------------------------------------------------------------------------------

-- How many of a slot's reagents you hold. Retail counts every quality rank the way the game's tracker does
-- (ItemUtil.GetCraftingReagentCount: bags, reagent bank and warband bank); Forever counts its first rank in
-- the bags and bank.
local function slotCount(reagents)
  local retail, have = not ns.IsForever(), 0
  for _, r in ipairs(retail and reagents or { reagents[1] }) do
    local id = ns.PlainTable(r) and ns.PlainNumber(r.itemID)
    local n = id and (retail and ns.CallIf(ItemUtil, "GetCraftingReagentCount", id) or ns.CallIf(C_Item, "GetItemCount", id, true))
    have = have + (ns.PlainNumber(n) or 0)
  end
  return have
end

-- Reagent item IDs asked for whose names have not come (ns.OnItemLoaded redraws on a successful load only, so an item
-- that fails to load is not asked for in a loop).
QT.itemPending = {}

-- Asks the client for a reagent's data and notes it, so the line is drawn when its name comes.
local function askForName(id)
  QT.itemPending[id] = true
  ns.CallIf(C_Item, "RequestLoadItemDataByID", id)
end

-- A reagent line for a recipe's slot: "2/4 Linen Cloth" (what you hold against what the recipe needs)
-- and whether you have enough; nil for an optional slot, a hidden value, or an item the client hasn't
-- named yet (its data is asked for, and the line comes with it). The second value is true in that last case.
local function reagentLine(slot)
  local basic = (Enum and Enum.CraftingReagentType or {}).Basic or QT.BASIC_REAGENT
  local r, need = ns.PlainTable(slot.reagents) and ns.PlainTable(slot.reagents[1]), ns.PlainNumber(slot.quantityRequired)
  local id = r and ns.PlainNumber(r.itemID)
  if ns.PlainNumber(slot.reagentType) ~= basic or not (id and need) then return nil end
  local name = ns.CallIf(C_Item, "GetItemInfo", id)
  if ns.IsSecret(name) or type(name) ~= "string" then askForName(id) return nil, true end
  local have = slotCount(slot.reagents)
  return { text = have .. "/" .. need .. " " .. name, done = have >= need }
end

-- A tracked recipe's reagents as { text, done } lines, in the recipe's order; the second value is true while
-- a reagent's name is still loading.
local function recipeReagents(schematic)
  local out, loading = {}, false
  for _, slot in ipairs(ns.PlainTable(schematic.reagentSlotSchematics) or {}) do
    local line, waiting
    if ns.PlainTable(slot) then line, waiting = reagentLine(slot) end
    if line then out[#out + 1] = line end
    loading = loading or waiting == true
  end
  return out, loading
end

-- The two lists of tracked recipes the game reads, recrafts (isRecraft true) first, as its own tracker does.
QT.RECIPE_KINDS = { true, false }

-- A recipe's row title: its name, or "Recrafting: Name" for a recraft.
local function recipeTitle(name, isRecraft)
  if not isRecraft then return name end
  return ns.Format(L["Recrafting: {recipe}"], { recipe = name })
end

-- One tracked recipe: { id, title, objectives, recipe = true, recraft }, or nil when the client has no schematic
-- for it. The second value is true while one of its reagent names is still loading.
function QT.Recipe(id, isRecraft)
  local s = id and ns.PlainTable(ns.CallIf(C_TradeSkillUI, "GetRecipeSchematic", id, isRecraft))
  if not s or ns.IsSecret(s.name) or type(s.name) ~= "string" then return nil end
  local reagents, loading = recipeReagents(s)
  return { id = id, title = recipeTitle(s.name, isRecraft), objectives = reagents, recipe = true, recraft = isRecraft }, loading
end

-- The recipes you track in a profession window, in the game's order: recrafts, then the rest (none on a client
-- without the tracking API; C_TradeSkillUI.GetRecipesTracked, TradeSkillUIDocumentation.lua).
function QT.Recipes()
  local out, loading = {}, false
  for _, isRecraft in ipairs(QT.RECIPE_KINDS) do
    for _, id in ipairs(ns.PlainTable(ns.CallIf(C_TradeSkillUI, "GetRecipesTracked", isRecraft)) or {}) do
      local r, waiting = QT.Recipe(ns.PlainNumber(id), isRecraft)
      loading = loading or waiting == true
      if r then out[#out + 1] = r end
    end
  end
  QT.waitingItems = loading
  return out
end

-- Adds a heading (none without a name) and the rows under it (nothing when there are none, so the tracker looks as it did).
local function addSection(rows, name, list)
  if #list == 0 then return end
  if name then rows[#rows + 1] = { section = name } end
  for _, r in ipairs(list) do rows[#rows + 1] = r end
end

-- Blocks a client adds around the watched quests, in order (Modules/RetailQuests.lua on Retail; none on WoW
-- Forever). Each is fn(quests, taken) giving its rows, headings included, and setting taken[id] for each watched
-- quest it draws itself (a campaign quest under its campaign), so the plain list leaves that quest out.
QT.BLOCKS = { above = {}, afterQuests = {}, afterChallenges = {}, last = {} }

-- Appends every block's rows.
local function addBlocks(rows, blocks, quests, taken)
  for _, block in ipairs(blocks) do
    for _, r in ipairs(block(quests, taken)) do rows[#rows + 1] = r end
  end
end

-- The watched quests no block took: under a "Quests" heading when blocks above them drew rows, else as they are.
local function addQuests(rows, quests, taken)
  local rest = {}
  for _, q in ipairs(quests) do
    if not taken[q.id] then rest[#rest + 1] = q end
  end
  addSection(rows, #rows > 0 and L["Quests"] or nil, rest)
end

-- The rows the tracker draws, in the game's tracker's order: the client's blocks above the quests, the watched
-- quests, the client's blocks that follow them, the tracked achievements (Legacy challenges on Forever), the
-- client's blocks that follow those, the tracked recipes, then the client's last blocks, each under its own heading.
function QT.Rows(quests)
  local rows, taken = {}, {}
  addBlocks(rows, QT.BLOCKS.above, quests, taken)
  addQuests(rows, quests, taken)
  addBlocks(rows, QT.BLOCKS.afterQuests, quests, taken)
  addSection(rows, QT.ACHIEVEMENT_HEADING, QT.Achievements())
  addBlocks(rows, QT.BLOCKS.afterChallenges, quests, taken)
  addSection(rows, L["Recipes"], QT.Recipes())
  addBlocks(rows, QT.BLOCKS.last, quests, taken)
  return rows
end

-- Actions --------------------------------------------------------------------------------------

-- Completes a ready auto-complete quest (one with nobody to hand in to), as the game's own tracker does on a
-- click (Blizzard_QuestObjectiveTracker.lua); true when it did. The game's tracker is hidden, so this is the way.
local function completeAuto(id)
  local q = QT.Quest(id)
  if not (q and q.autoComplete and q.ready) then return false end
  ns.CallIf(_G, "ShowQuestComplete", id)
  return true
end

-- A title was clicked: left opens the quest (Vanguard's quest log, else the game's map), Shift-left points
-- the arrow at it (Quest guidance, when it's on) or, with a chat box open, puts the quest's link in it; right stops
-- watching it. A finished auto-complete quest is completed instead of opened.
function QT.OnTitle(id, button)
  if button == "RightButton" then return ns.CallIf(C_QuestLog, "RemoveQuestWatch", id) end
  if ns.QuestParts.TryQuestLink(id) then return end
  local guide = ns.QuestGuide
  if IsShiftKeyDown() and guide.settings then return guide.Point(id) end
  if completeAuto(id) then return end
  local log = ns.GetModule("QuestLog")
  if log and log.Open and log.InUse() then return log.Open(id) end
  if ns.WindowWaitsForCombat(L["The world map"]) then return end
  if type(QuestMapFrame_OpenToQuestDetails) == "function" then QuestMapFrame_OpenToQuestDetails(id) end
end

-- A tracked achievement's title was clicked: right stops tracking it (the game's own tracker does the same); Shift-left
-- with a chat box open puts its link there.
function QT.OnAchievement(id, button)
  if button ~= "RightButton" and ns.QuestParts.TryLink(ns.CallIf(_G, "GetAchievementLink", id)) then return end
  local kind, stop = achievementType(), Enum and Enum.ContentTrackingStopType
  if button == "RightButton" and kind and C_ContentTracking and C_ContentTracking.StopTracking then
    C_ContentTracking.StopTracking(kind, id, stop and stop.Manual)
  end
end

-- A tracked recipe's title was clicked: left opens it in the profession window (not a recraft, as the game's
-- tracker opens none), right stops tracking it (the game's own calls; its tracker's menu offers the same); Shift-left
-- with a chat box open puts its link there instead.
function QT.OnRecipe(row, button)
  if button == "RightButton" then return ns.CallIf(C_TradeSkillUI, "SetRecipeTracked", row.id, false, row.recraft == true) end
  if ns.QuestParts.TryLink(ns.CallIf(C_TradeSkillUI, "GetRecipeLink", row.id)) then return end
  if not row.recraft then ns.CallIf(C_TradeSkillUI, "OpenRecipe", row.id) end
end

-- Updates ---------------------------------------------------------------------------------------

-- Applies the order setting: the once-a-second sort (while the tracker shows, not folded)
-- runs only while the order is nearest first, and the tracker is drawn in the order now.
function QT.ApplyOrder()
  if not QT.frame then return end
  local sorting = QT.settings.order == "nearest" and not QT.collapsed
  ns.Every("quest tracker sort", sorting and QT.SORT_EVERY or nil, QT.Refresh, QT.frame)
  QT.Refresh()
end

-- Rebuilds the tracker on the next frame: the quest log fires its update many
-- times at login and on each kill, and a burst in one frame is one rebuild.
local function refreshSoon()
  if QT.frame then ns.Soon("questtracker", QT.Refresh) end
end

-- An item's data arrived: a redraw when a tracked recipe's reagent was waiting for its name.
local function itemArrived()
  if QT.waitingItems then refreshSoon() end
end

-- Follows the events the game's own recipe tracker does (Blizzard_ProfessionsRecipeTracker.lua: a recipe
-- tracked or untracked, the bags settling), and an item's name arriving, on a client that tracks recipes.
local function followRecipes()
  if not ns.PlainTable(ns.CallIf(C_TradeSkillUI, "GetRecipesTracked", false)) then return end
  ns.On("TRACKED_RECIPE_UPDATE", refreshSoon)
  ns.On("BAG_UPDATE_DELAYED", refreshSoon)
  ns.OnItemLoaded(ns.On, QT.itemPending, itemArrived)
end

-- Places the quest item buttons again next frame, out of combat: they sit at fixed spots on the screen, so
-- whatever moves the tracker's spot (a linked frame, a new default spot) or the screen's scale moves them too.
local function itemsAgain()
  ns.Soon("questitems-follow", function() ns.OutOfCombat(QT.PlaceItems, "questitems") end)
end

-- Places the items again when the tracker's spot is placed by something other than a drag of its own mover.
local function onSpotPlaced(key)
  if key == "questtracker" then itemsAgain() end
end

-- Follows what the quest item buttons show and where they sit: the bags' cooldowns, the tracker's mover (they
-- are anchored to the screen, not to the tracker, so a dragged or rescaled tracker re-places them), the spot
-- placed again (a linked frame moved, the info strip gave it a new default) and the screen's size and scale.
local function followItems()
  for _, event in ipairs(QT.COOLDOWN_EVENTS) do ns.On(event, QT.UpdateCooldowns) end
  ns.OnMoverPlaced(function(key) if key == "questtracker" then ns.OutOfCombat(QT.PlaceItems, "questitems") end end)
  for _, event in ipairs(QT.SCREEN_EVENTS) do ns.On(event, itemsAgain) end
  if type(hooksecurefunc) ~= "function" then return end
  for _, name in ipairs({ "PlaceMover", "SetMoverDefault" }) do hooksecurefunc(ns, name, ns.Guard("quest items follow", onSpotPlaced)) end
end

-- Builds the tracker (in its spot), parks the game's under a hidden frame, as the unit frames park theirs (hidden
-- in place, the game showing it in a fight made Vanguard's hide lay out the game's right-side column, boss frames
-- and all, from addon code), and follows the quest log. The park helper also holds the game's tracker clear and deaf
-- to the mouse when its managed-frame container puts it back on screen in a fight, until the fight ends.
local function build()
  QT.Build(ns.MoverFrame("questtracker"))
  ns.GetModule("UnitFrames").HideBlizzard("ObjectiveTrackerFrame")
  QT.ApplyOrder()
end

-- The watch list is put in the game's order again on a new area or map (QT.SortWatches, QT.SortOnMapChange).
local function followZones()
  ns.On("ZONE_CHANGED_NEW_AREA", QT.SortWatches)
  ns.On("ZONE_CHANGED", QT.SortOnMapChange)
end

-- Module entry point (Core/Modules.lua): after the menu strip has made the tracker's spot.
function QT.Enable(settings)
  QT.settings = settings
  if not QT.Shows(settings) then return end
  QT.KeepFoldsOpen()
  ns.OutOfCombat(build)
  for _, event in ipairs(QT.EVENTS) do ns.On(event, refreshSoon) end
  followRecipes()
  ns.On("QUEST_ACCEPTED", QT.AutoTrack)
  followZones()
  followItems()
  T.OnChanged(QT.Redraw)
end
