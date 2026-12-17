-- One board, both sources (part of the group board, Modules/GroupBoard.lua): the game's own group list beside chat.
-- When the game hands over group list results (a search from the board's Search button, or from the game's own group
-- window), each listed group becomes a looking-for-more post on the board: its leader as the sender, the dungeon its
-- activity names (matched to the board's own dungeon list by name; a group for anything else is left out), and the
-- roles it still lacks, counted from its members' roles for a five-player group. Group fit ranks them with the chat
-- posts (Modules/GroupFit.lua). A leader who posts in chat and lists too is shown once: the chat row, marked as in
-- both. Results are read out of a fight; inside
-- an instance the game hides chat and the list alike, and a hidden answer is skipped before anything reads it. Search
-- is the game's restricted call, made only from your click on the board's button. The activities and the category the
-- results named are remembered for the account, so the board can search, and List my group can list
-- (Modules/GroupBoardForm.lua), without asking the game window first. WoW Forever only, as the board is.

local ADDON, ns = ...
local L = ns.L

local GB = ns.GetModule("GroupBoard")
-- WoW Forever only: the board isn't registered on another client, and neither is this.
if not ns.ClientAllows(GB) then return end

-- The most results read, a five-player group's roles, and the game's role names (LfgSearchResultPlayerInfo).
GB.LIST_MAX, GB.PARTY_ROLES, GB.LIST_ROLES = 40, { tank = 1, healer = 1, dps = 3 }, { TANK = "tank", HEALER = "healer", DAMAGER = "dps" }

-- The result IDs the last read held, and when each was first seen (this session).
GB.listed = {}

-- The memory --------------------------------------------------------------------------------------

-- What the results taught, for the account: { activities = { [dungeon name] = activityID }, category = categoryID }.
function GB.ListMemory()
  VanguardDB.groupList = type(VanguardDB.groupList) == "table" and VanguardDB.groupList or {}
  VanguardDB.groupList.activities = type(VanguardDB.groupList.activities) == "table" and VanguardDB.groupList.activities or {}
  return VanguardDB.groupList
end

-- Each activity's dungeon (false for one the board doesn't know) and size, read once a session.
local activities = {}

-- An activity's info read and learned: its dungeon (as the board names it) and its group size; the dungeon's activity
-- is remembered, and the category of a five-player one (the dungeons' category, which Search the list searches; a raid's
-- is another).
local function learn(id)
  local info = ns.PlainTable(ns.CallIf(C_LFGList, "GetActivityInfoTable", id))
  local name, size = info and ns.PlainText(info.fullName), info and ns.PlainNumber(info.maxNumPlayers) or 0
  local dungeon, memory = name and GB.Dungeon(GB.Words(name)), GB.ListMemory()
  if dungeon then memory.activities[dungeon.name] = id end
  if dungeon and size == 5 then memory.category = ns.PlainNumber(info.categoryID) or memory.category end
  return { dungeon = dungeon or false, size = size }
end

-- An activity's dungeon and size, learned the first time it is met.
function GB.Activity(id)
  activities[id] = activities[id] or learn(id)
  return activities[id]
end

-- Reads every activity the game offers, where the client can list them (it may not), so the board learns them
-- before any search.
function GB.LearnActivities()
  for _, category in ipairs(ns.PlainTable(ns.CallIf(C_LFGList, "GetAvailableCategories")) or {}) do
    for _, id in ipairs(ns.PlainTable(ns.CallIf(C_LFGList, "GetAvailableActivities", ns.PlainNumber(category))) or {}) do
      if ns.PlainNumber(id) then GB.Activity(id) end
    end
  end
end

-- A result ---------------------------------------------------------------------------------------

-- How many of each role a five-player group still lacks, from its members' roles; nil when a member's role is hidden.
local function openRoles(resultID, members)
  local open = { tank = GB.PARTY_ROLES.tank, healer = GB.PARTY_ROLES.healer, dps = GB.PARTY_ROLES.dps }
  for i = 1, members do
    local player = ns.PlainTable(ns.CallIf(C_LFGList, "GetSearchResultPlayerInfo", resultID, i))
    local role = player and GB.LIST_ROLES[ns.PlainText(player.assignedRole) or ""]
    if not role then return nil end
    open[role] = open[role] - 1
  end
  return open
end

-- The roles a five-player group still lacks, in GB.ROLE_ORDER; none for another size, or when a member's role is hidden.
function GB.NeededRoles(resultID, members, size)
  local open, out = size == 5 and openRoles(resultID, members), {}
  for _, role in ipairs(open and GB.ROLE_ORDER or {}) do
    if open[role] > 0 then out[#out + 1] = role end
  end
  return out
end

-- What a result's row says when hovered: how many it has of how many.
local function listedText(members, size)
  if size > 0 then return ns.Format(L["Listed in the game's group list: {count} of {size} in the group."], { count = members, size = size }) end
  return ns.Format(L["Listed in the game's group list: {count} in the group."], { count = members })
end

-- A result as a post: { kind, dungeon, time, roles, text, sender, source, result }; nil when it is delisted, your own,
-- its leader is hidden, or its activity is no dungeon or raid the board knows (a questing or custom group, say).
function GB.ListEntry(id)
  local info = ns.PlainTable(ns.CallIf(C_LFGList, "GetSearchResultInfo", id))
  local leader = info and ns.PlainText(info.leaderName)
  if not leader or ns.IsTrue(info.isDelisted) or ns.IsTrue(info.hasSelf) then return nil end
  local first = ns.PlainNumber((ns.PlainTable(info.activityIDs) or {})[1])
  local activity = first and GB.Activity(first) or { dungeon = false, size = 0 }
  local members, dungeon = ns.PlainNumber(info.numMembers) or 1, activity.dungeon
  if not dungeon then return nil end
  return { kind = "LFM", dungeon = { name = dungeon.name, min = dungeon.min, max = dungeon.max }, time = GetTime(),
    roles = GB.NeededRoles(id, members, activity.size), text = listedText(members, activity.size), sender = leader, source = "list", result = id }
end

-- Reading the results --------------------------------------------------------------------------------

-- The result IDs the game holds, at most GB.LIST_MAX.
local function heldIds()
  local _, ids = ns.CallIf(C_LFGList, "GetSearchResults")
  local out = {}
  for _, id in ipairs(ns.PlainTable(ids) or {}) do
    if #out < GB.LIST_MAX and ns.PlainNumber(id) then out[#out + 1] = id end
  end
  return out
end

-- Takes the earlier results off the board and forgets their IDs; the chat posts that were also listed are no longer
-- marked so.
local function dropListed()
  GB.listed = {}
  local keep = {}
  for _, e in ipairs(GB.entries) do
    if e.source ~= "list" then e.both, keep[#keep + 1] = nil, e end
  end
  GB.entries = keep
end

-- The chat post the leader of a listed group made, or nil.
local function chatPostOf(sender)
  for _, e in ipairs(GB.entries) do
    if e.sender == sender and e.source ~= "list" then return e end
  end
end

-- A listed group goes on the board: shown once with its leader's chat post when there is one (that row marked as in
-- both, with the roles the list counted); a group seen in an earlier read keeps its place and time quietly, a new
-- one is added as a new post (Group fit and the away board hear of it).
function GB.AddListed(e, seenAt)
  local chat = chatPostOf(e.sender)
  if chat then chat.both, chat.roles = true, #e.roles > 0 and e.roles or chat.roles return end
  if not seenAt then return GB.Add(e) end
  e.time = seenAt
  GB.entries[#GB.entries + 1] = e
end

-- Reads the results the game holds onto the board, in place of the last read's (out of a fight; the board waits).
function GB.ReadList()
  if not GB.Active() then return end
  local before, now = GB.listed, GetTime()
  dropListed()
  for _, id in ipairs(heldIds()) do
    local e = GB.ListEntry(id)
    if e then GB.listed[id] = before[id] or now GB.AddListed(e, before[id]) end
  end
  if GB.Changed then GB.Changed() end
  ns.Witness("33.1287")
end

-- The game has results (a search, or one group's change): read out of a fight, once for a burst.
function GB.OnListResults()
  ns.OutOfCombat(function() ns.Soon("group list read", GB.ReadList) end, "group list read")
end

-- Searching ----------------------------------------------------------------------------------------

-- Seconds the board shows a search as running before it gives up on the answer.
GB.SEARCH_WAIT = 15

-- Whether a search of the game's group list runs: from the click that started it until the game answers (GB.ReadList),
-- says it failed, or GB.SEARCH_WAIT passes. The board shows its loading bar meanwhile (GB.ShowSearching).
function GB.SetSearching(on)
  GB.searching = on or nil
  if on then ns.AfterStill("groupboard search", GB.SEARCH_WAIT, function() GB.SetSearching(false) end) end
  if not on then ns.Every("groupboard search", nil) end
  if GB.ShowSearching then GB.ShowSearching() end
end

-- The game answered a search, or said it failed: the board stops showing it as running. (A change to one group of an
-- earlier search, LFG_LIST_SEARCH_RESULT_UPDATED, is no answer: a search pressed meanwhile still runs.)
function GB.SearchEnded()
  if GB.searching then GB.SetSearching(false) end
end

-- The game's answer to a search: it ends the search, and the board reads the results.
function GB.OnSearchAnswered()
  GB.SearchEnded()
  GB.OnListResults()
end

-- The board's Search button (a click: the game allows the search only from one): asks the game's group list for its
-- dungeon groups, in the category the results or the game's activities taught. Says why when it can't.
function GB.SearchList()
  if ns.InCombat() then return ns.Chat(L["The group list can be searched out of a fight."]) end
  GB.LearnActivities()
  local category = GB.ListMemory().category
  if not category then return ns.Chat(L["Vanguard doesn't know the game's group list yet: search once in the game's group window."]) end
  local ok = pcall(C_LFGList.Search, category, 0, 0)
  if not ok then return ns.Chat(L["The game's group list didn't take the search."]) end
  GB.SetSearching(true)
  ns.Witness("33.1288")
end

-- A row's tooltip line about where the post came from: the game's list, or chat and the list; nil for chat alone.
function GB.SourceLine(e)
  if e.source == "list" then return L["From the game's group list. Click: whisper the leader."] end
  if e.both then return L["In chat and in the game's group list."] end
end

-- The group list's events, through the board's scope (GB.Enable).
function GB.ListEnable(scope)
  scope:On("LFG_LIST_SEARCH_RESULTS_RECEIVED", GB.OnSearchAnswered)
  scope:On("LFG_LIST_SEARCH_RESULT_UPDATED", GB.OnListResults)
  scope:On("LFG_LIST_SEARCH_FAILED", GB.SearchEnded)
  scope:On("LFG_LIST_ACTIVE_ENTRY_UPDATE", GB.OnListingChanged)
  scope:On("LFG_LIST_ENTRY_CREATION_FAILED", GB.OnListingFailed)
end
