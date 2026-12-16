-- Group board: WoW Forever has no Dungeon Finder, so groups form in chat.
-- This reads the lines people post in the channels you tick ("LFM SFK need
-- heals", "lvl 24 rogue LFG BFD") and keeps each sender's latest post as a row
-- on a board (Modules/GroupBoardView.lua): looking for more or looking for a
-- group, the dungeon with its level range, the roles named, who and how long
-- ago. Clicking a row opens a whisper to them in the chat box with a short
-- message filled in; nothing is ever sent for you (you press Enter). The game's own group list joins the board
-- (Modules/GroupBoardList.lua), with a form to list your own group (Modules/GroupBoardForm.lua).
-- Chat is read through ns.On only, never changed or hidden. Where the game
-- hides chat from addons (instances), the line comes secret and is skipped
-- before anything reads it. Dungeon names, short names and level ranges are
-- written by hand (vanilla's), not taken from any addon or database; the word
-- lists are per client locale (Core/MatchWords.lua).

local ADDON, ns = ...

local L = ns.L

local GB = ns.Module("GroupBoard", {
  clients = { forever = true },
  defaults = { role = "auto", minutes = 10, mine = true, fitFirst = true, fitChime = false,
    channels = { channel = true, yell = true, say = false, guild = false } },
  live = true,
})

-- WoW Forever only: on another client the module isn't registered and the rest of this file doesn't load.
if not ns.ClientAllows(GB) then return end

-- Every profile saved before "Automatic" held "dps", the old default, whether the player picked it or not:
-- once, it becomes Automatic, which still says DPS for a damage dealer.
ns.Migrate("GroupBoard", function(saved)
  if saved.autoRole then return end
  if saved.role == "dps" then saved.role = nil end
  saved.autoRole = true
end)

ns.Options.MODULE_INFO.GroupBoard = { L["Group board"], L["Looking-for-more and looking-for-group posts from chat in one list by dungeon, role and level; a click opens a whisper you send yourself."] }

-- At most this many posts are kept (the oldest goes first).
GB.MAX = 40
-- Chat events -> the channel switch that reads them.
GB.EVENTS = { CHAT_MSG_CHANNEL = "channel", CHAT_MSG_YELL = "yell", CHAT_MSG_SAY = "say", CHAT_MSG_GUILD = "guild" }
-- The channels in the order the options list them, and the words the probe calls them. GB.Rows writes the same four
-- captions as literals (the site's settings reader needs string captions); the groupboard test pins the pair.
GB.CHANNEL_ORDER = { "channel", "yell", "say", "guild" }
GB.CHANNEL_NAMES = { channel = L["Numbered channels"], yell = L["Yell"], say = L["Say"], guild = L["Guild"] }
-- The roles, in the order a row shows them.
GB.ROLE_ORDER = { "tank", "healer", "dps" }
GB.ROLE_NAMES = { tank = L["Tank"], healer = L["Healer"], dps = L["DPS"] }
-- Your group role (ns.PlayerRole) -> the board's name for it, for the Automatic whisper role.
GB.AUTO_ROLES = { tank = "tank", healer = "healer", damage = "dps" }

-- Vanilla's dungeons and raids, the first that a line names wins (so Dire Maul's short names come before
-- the Deadmines' "dm"): name, level range, and the id the word lists (Core/MatchWords.lua) know it by.
GB.DUNGEONS = {
  { L["Ragefire Chasm"], 13, 18, "rfc" }, { L["Wailing Caverns"], 17, 24, "wc" }, { L["Dire Maul"], 55, 60, "dmaul" },
  { L["The Deadmines"], 17, 26, "deadmines" }, { L["Shadowfang Keep"], 22, 30, "sfk" },
  { L["Blackfathom Deeps"], 24, 32, "bfd" }, { L["The Stockade"], 24, 32, "stockade" },
  { L["Gnomeregan"], 29, 38, "gnomer" }, { L["Razorfen Kraul"], 29, 38, "rfk" }, { L["Scarlet Monastery"], 34, 45, "sm" },
  { L["Razorfen Downs"], 37, 46, "rfd" }, { L["Uldaman"], 41, 51, "uld" },
  { L["Zul'Farrak"], 44, 54, "zf" }, { L["Maraudon"], 46, 55, "mara" },
  { L["Sunken Temple"], 50, 56, "st" }, { L["Blackrock Depths"], 52, 60, "brd" },
  { L["Upper Blackrock Spire"], 58, 60, "ubrs" }, { L["Lower Blackrock Spire"], 55, 60, "lbrs" },
  { L["Stratholme"], 58, 60, "strat" }, { L["Scholomance"], 58, 60, "scholo" },
  { L["Molten Core"], 60, 60, "mc" }, { L["Onyxia's Lair"], 60, 60, "ony" },
  { L["Zul'Gurub"], 60, 60, "zg" }, { L["Blackwing Lair"], 60, 60, "bwl" },
  { L["Ruins of Ahn'Qiraj"], 60, 60, "aq20" }, { L["Temple of Ahn'Qiraj"], 60, 60, "aq40" },
  { L["Naxxramas"], 60, 60, "naxx" },
}

-- The posts on the board, newest first: { kind, dungeon, roles, text, sender, time }.
GB.entries = {}

-- The words ------------------------------------------------------------------------------------

-- A phrase as the words of a line are written (" word word " trimmed): lower-case, punctuation gone.
local function phrase(text)
  return (GB.Words(text):sub(2, -2))
end

-- The phrases that name one dungeon: the locale's word list for its id, and its name in the client's language
-- (the name the board shows, which needs no list), so a locale with no list still reads full names.
local function dungeonPhrases(dungeon, words)
  local out = { unpack(words.dungeons[dungeon[4]] or {}) }
  out[#out + 1] = phrase(dungeon[1])
  return out
end

-- Reads this client's locale's word lists (Core/MatchWords.lua): the kinds, the roles, Scarlet Monastery's
-- wings and each dungeon's phrases. The words that make a post one kind or the other: looking for more wins
-- when a line has both. Run when the module loads and again at Enable (the locale is surely known by then).
function GB.LoadWords()
  local words = ns.BoardWords()
  GB.LFM, GB.LFG, GB.ROLE_WORDS, GB.SM_WINGS, GB.PHRASES = words.lfm, words.lfg, words.roles, words.wings, {}
  for _, d in ipairs(GB.DUNGEONS) do GB.PHRASES[d] = dungeonPhrases(d, words) end
end

-- Reading a line --------------------------------------------------------------------------------

-- The text with the punctuation of other languages turned into spaces: Latin-1's marks (guillemets, no-break space,
-- inverted ? and !; not the letters ª µ º) and general punctuation (dashes, curly quotes, an ellipsis), which would
-- otherwise stay glued to a word as bytes of 128 and up. Most lines have none and skip both strips.
local function spaceMarks(text)
  if not text:find("[\194\226]") then return text end
  return (text:gsub("\194[\128-\169\171-\180\182-\185\187-\191]", " "):gsub("\226\128[\128-\191]", " "))
end

-- The text with CJK punctuation (U+3000-303F and the full-width marks of U+FF00-FFEF) turned into spaces and each
-- ideograph set apart (U+3400-9FFF and the compatibility ideographs U+F900-FAFF), as Chinese runs words together
-- with no spaces: every phrase must sit between spaces, so "LFM怒焰裂谷缺坦克" reads as the words lfm 怒 焰 裂 谷 缺 坦 克,
-- and the same on both sides, line and phrase. Hangul keeps its own spaces. Lines with no byte in 227-239 (most) skip it.
local function spaceIdeographs(text)
  if not text:find("[\227-\239]") then return text end
  text = text:gsub("\227\128[\128-\191]", " "):gsub("\239\188[\128-\143\154-\160\187-\191]", " ")
  text = text:gsub("\239\189[\155-\165]", " "):gsub("[\228-\233][\128-\191][\128-\191]", " %0 ")
  return (text:gsub("\227[\144-\191][\128-\191]", " %0 "):gsub("\239[\164-\171][\128-\191]", " %0 "))
end

-- A line without its colour, link, texture, atlas and protected-name codes (a link keeps its [name]). A line with
-- no escape codes (most of them) skips the strips.
function GB.Plain(text)
  if not text:find("|", 1, true) then return text end
  text = text:gsub("|c%x%x%x%x%x%x%x%x", ""):gsub("|H.-|h", ""):gsub("|[hr]", "")
  return (text:gsub("|T.-|t", ""):gsub("|A.-|a", ""):gsub("|K.-|k", ""))
end

-- A line as " word word ": lower-case (accented and Cyrillic letters too), colour and link codes and punctuation gone,
-- so a short name only matches a whole word.
function GB.Words(text)
  return ((" " .. spaceIdeographs(spaceMarks(ns.Lower(GB.Plain(text)))) .. " "):gsub("[^%w\128-\255]+", " "))
end

GB.LoadWords()

-- Each phrase on word edges (" tank "), made once: every line asks again, so a new string per phrase per line would be garbage.
local padded = setmetatable({}, { __index = function(t, p) local v = " " .. p .. " " t[p] = v return v end })

-- Whether the words hold any of the phrases (each on word edges).
local function hasAny(words, phrases)
  for _, p in ipairs(phrases) do
    if words:find(padded[p], 1, true) then return true end
  end
  return false
end

-- "LFM", "LFG", or nil for a line that is neither.
function GB.Kind(words)
  if hasAny(words, GB.LFM) then return "LFM" end
  if hasAny(words, GB.LFG) then return "LFG" end
end

-- The dungeon whose own short names a line uses, as { name, min, max }, or nil.
local function namedDungeon(words)
  for _, d in ipairs(GB.DUNGEONS) do
    if hasAny(words, GB.PHRASES[d]) then return { name = d[1], min = d[2], max = d[3] } end
  end
end

-- The dungeon a line names, as { name, min, max }, or nil. Scarlet Monastery's wing names are
-- ordinary chat words too ("60 arms warrior LFG strat"), so they count only when no dungeon is named.
function GB.Dungeon(words)
  local named = namedDungeon(words)
  if named or not hasAny(words, GB.SM_WINGS) then return named end
  return namedDungeon(" sm ")
end

-- The roles a line names, in GB.ROLE_ORDER.
function GB.Roles(words)
  local out = {}
  for _, role in ipairs(GB.ROLE_ORDER) do
    if hasAny(words, GB.ROLE_WORDS[role]) then out[#out + 1] = role end
  end
  return out
end

-- A post from a line: { kind, dungeon, roles, text }, or nil when it isn't one.
function GB.Parse(text)
  local words = GB.Words(text)
  local kind = GB.Kind(words)
  if not kind then return nil end
  return { kind = kind, dungeon = GB.Dungeon(words), roles = GB.Roles(words), text = text }
end

-- The board -------------------------------------------------------------------------------------

-- Drops chat posts older than the setting's minutes, and the oldest past GB.MAX. The game's group list rows stay: they
-- have their own cap and go at its next read (Modules/GroupBoardList.lua), so a search never pushes chat posts off.
function GB.Prune(now)
  local keep, limit, posts = {}, GB.settings.minutes * 60, 0
  for _, e in ipairs(GB.entries) do
    local post = e.source ~= "list" and now - e.time < limit
    if post then posts = posts + 1 end
    if e.source == "list" or (post and posts <= GB.MAX) then keep[#keep + 1] = e end
  end
  GB.entries = keep
end

-- What hears of each new post (GB.OnPost): functions called with the post.
GB.postListeners = {}

-- Adds fn(post) to what is told of each new post as it goes on the board (the AFK screen's away board).
function GB.OnPost(fn)
  GB.postListeners[#GB.postListeners + 1] = ns.Guard("group board post", fn)
end

-- Puts a post on top of the board, in place of the sender's earlier one (a chat post in place of the group they listed
-- in the game's list is marked as in both, Modules/GroupBoardList.lua).
function GB.Add(e)
  for i, old in ipairs(GB.entries) do
    if old.sender == e.sender then e.both = old.both or old.source ~= e.source or nil table.remove(GB.entries, i) break end
  end
  table.insert(GB.entries, 1, e)
  GB.Prune(e.time)
  if GB.Changed then GB.Changed() end
  if GB.FitAlert then GB.FitAlert(e) end
  for _, fn in ipairs(GB.postListeners) do fn(e) end
end

-- True for your own line: your name, alone or with your realm (ns.Home.IsMe; a hidden name is never you, and
-- a same-named player from another realm is someone else).
local function own(sender)
  return ns.Home.IsMe(sender)
end

-- What the chat lines did since login: per event, and how many were read, skipped (and why) or became posts.
GB.stats = { events = {}, off = 0, secret = 0, missing = 0, own = 0, plain = 0, posts = 0 }

-- Why a line is skipped ("off", "secret", "missing", "own"), or nil when it is read: a hidden
-- (secret) or missing text or sender is judged before any string is read.
function GB.Why(event, text, sender)
  local key = GB.EVENTS[event]
  if not (key and GB.settings.channels[key]) then return "off" end
  if ns.IsSecret(text) or ns.IsSecret(sender) then return "secret" end
  if type(text) ~= "string" or type(sender) ~= "string" then return "missing" end
  if own(sender) then return "own" end
end

-- A chat event (ns.On): skipped lines (channels you don't read, hidden or missing text, your own) are counted, not read.
function GB.OnChat(event, text, sender)
  if ns.Restricted("Chat") then return end
  local st, why = GB.stats, GB.Why(event, text, sender)
  st.events[event] = (st.events[event] or 0) + 1
  if why then st[why] = st[why] + 1 return end
  local e = GB.Parse(text)
  if not e then st.plain, st.lastPlain = st.plain + 1, ns.TextPrefix(GB.Plain(text), 80) return end
  st.posts = st.posts + 1
  e.sender, e.time = sender, GetTime()
  GB.Add(e)
end

-- "Heard 12 chat lines since login: 9 not posts, 3 on posts" (what the board did with them), or why nothing was heard.
function GB.Summary()
  local st, heard = GB.stats, 0
  for _, n in pairs(st.events) do heard = heard + n end
  if heard == 0 then return L["No chat lines reached the board since login."] end
  return ns.Format(L["{heard} chat lines since login: {posts} posts, {other} other, {hidden} hidden by the game, {off} from channels that are off, {own} yours."],
    { heard = heard, posts = st.posts, other = st.plain, hidden = st.secret + st.missing, off = st.off, own = st.own })
end

-- The numbered channels you are in, "1 General, 2 Trade", or "none" (the game's list; a client without it says so).
function GB.Channels()
  if type(GetChannelList) ~= "function" then return L["unknown (this client has no channel list)"] end
  local out, list = {}, { GetChannelList() }
  for i = 1, #list, 3 do out[#out + 1] = tostring(list[i]) .. " " .. tostring(list[i + 1]) end
  return #out > 0 and table.concat(out, ", ") or L["none"]
end

-- Whether the module runs now (the board's window opens only then).
function GB.Active()
  return GB.scope ~= nil and GB.scope:Running()
end

-- The channels the board reads, by the names the options give them, or "no channel".
local function readingList()
  local names = {}
  for _, key in ipairs(GB.CHANNEL_ORDER) do
    if GB.settings.channels[key] then names[#names + 1] = GB.CHANNEL_NAMES[key] end
  end
  return #names > 0 and table.concat(names, ", ") or L["no channel"]
end

-- /vg lfg probe: what the board has heard, the channels you are in and the switches, to say why the board is empty.
function GB.Probe()
  ns.Chat(ns.Format(L["Group board: {summary}"], { summary = GB.Summary() }))
  ns.Chat(ns.Format(L["Reading: {channels}. You are in channels: {joined}."], { channels = readingList(), joined = GB.Channels() }))
  ns.Chat(ns.Format(L["Last line that was not a post: {line}"], { line = GB.stats.lastPlain or L["none yet"] }))
  local counts = { kept = #GB.entries, shown = #GB.Shown(), filter = GB.FILTERS[GB.filter][2], mine = GB.settings.mine and L["on"] or L["off"] }
  ns.Chat(ns.Format(L["Posts kept: {kept}, shown: {shown} (filter {filter}, only my level {mine})."], counts))
end

-- /vg lfg [probe]: the board, or its probe; with the module off, Toggle says the board is off.
function GB.Command(rest)
  local wantsProbe = (rest or ""):lower():match("^%s*probe") ~= nil
  if wantsProbe and GB.Active() then return GB.Probe() end
  GB.Toggle()
end

-- Whether a post fits your level: no dungeon named, or your level from two under its range to its top.
function GB.Fits(e, level)
  if not e.dungeon or not level then return true end
  return level >= e.dungeon.min - 2 and level <= e.dungeon.max
end

-- Your level, or nil when the client won't say.
function GB.Level()
  local level = ns.PlainNumber(UnitLevel("player"))
  return level and level > 0 and level or nil
end

-- The board's filter: "all", "LFM", "LFG" or "role" (Needs my role) (this session; the board's filter button cycles it).
GB.filter = "all"
-- The filters that show one kind of post only, and that kind.
GB.FILTER_KIND = { LFM = "LFM", LFG = "LFG" }

-- Your role for the whisper and the Needs my role filter: the setting, or with Automatic your group role.
function GB.MyRole()
  local role = GB.settings.role
  if role == "auto" then return GB.AUTO_ROLES[ns.PlayerRole()] end
  return role
end

-- Whether a post needs you: a group looking for more that names your role, or names none.
function GB.NeedsMe(e)
  if e.kind ~= "LFM" then return false end
  if #e.roles == 0 then return true end
  local mine = GB.MyRole()
  for _, role in ipairs(e.roles) do
    if role == mine then return true end
  end
  return false
end

-- Whether a row is dimmed: the Needs my role filter shows a post that doesn't need you.
function GB.Dimmed(e)
  return GB.filter == "role" and not GB.NeedsMe(e)
end

-- Whether the board shows a post: on one dungeon (Find a group, GB.focus) a post for it; else its kind passes the
-- filter, and it fits your level when that switch is on.
local function shows(e, level)
  if GB.focus then return e.dungeon ~= nil and e.dungeon.name == GB.focus end
  local kind = GB.FILTER_KIND[GB.filter]
  if kind and e.kind ~= kind then return false end
  return not GB.settings.mine or GB.Fits(e, level)
end

-- The posts that need you first, then the rest (dimmed), each newest first.
local function needsFirst(posts)
  local first, rest = {}, {}
  for _, e in ipairs(posts) do table.insert(GB.NeedsMe(e) and first or rest, e) end
  for _, e in ipairs(rest) do first[#first + 1] = e end
  return first
end

-- The posts the board shows, newest first (with Needs my role, the ones that need you come first; else, with Posts
-- that fit you first, the ones that fit you, Modules/GroupFit.lua).
function GB.Shown()
  local out, level = {}, GB.Level()
  for _, e in ipairs(GB.entries) do
    if shows(e, level) then out[#out + 1] = e end
  end
  return GB.filter == "role" and needsFirst(out) or GB.FitOrder(out)
end

-- How many posts on the board name a dungeon (its name in GB.DUNGEONS), within the setting's minutes; none while the
-- board is off (the Level-up card counts them for the dungeons a level brings into range).
function GB.PostsFor(name)
  if not GB.Active() then return 0 end
  local n, limit = 0, GB.settings.minutes * 60
  for _, e in ipairs(GB.entries) do
    if e.dungeon and e.dungeon.name == name and GetTime() - e.time < limit then n = n + 1 end
  end
  return n
end

-- The whisper ---------------------------------------------------------------------------------

-- "Level 24 Mage", as much of it as the client says plainly.
local function whoAmI()
  local level, class, parts = GB.Level(), UnitClass("player"), {}
  if level then parts[#parts + 1] = ns.Format(L["Level {level}"], { level = level }) end
  if not ns.IsSecret(class) and type(class) == "string" then parts[#parts + 1] = class end
  return #parts > 0 and table.concat(parts, " ") or L["A player"]
end

-- What the whisper says: to a group looking for more, you and your role; to a player looking for one, an invitation.
function GB.Template(e)
  local where = e.dungeon and e.dungeon.name or nil
  if e.kind == "LFG" then return ns.Format(L["Hi! We're forming {dungeon}, want to join?"], { dungeon = where or L["a group"] }) end
  local role = GB.ROLE_NAMES[GB.MyRole()] or GB.ROLE_NAMES.dps
  return ns.Format(L["Hi! {who} ({role}) for {dungeon}, if you still need one."], { who = whoAmI(), role = role, dungeon = where or L["your group"] })
end

-- Opens a whisper to the post's sender with the message filled in (the game's own call, from a
-- click only); you read it and press Enter. A client without that call opens an empty whisper. The board remembers
-- the whisper for its invite (Modules/GroupBoardWay.lua).
function GB.Whisper(e)
  GB.NoteWhisper(e)
  local util = type(ChatFrameUtil) == "table" and ChatFrameUtil.SendTellWithMessage
  if type(util) == "function" then return util(e.sender, GB.Template(e)) end
  ns.GetModule("ChatWatch").Whisper(e.sender)
end

-- Options ---------------------------------------------------------------------------------------

-- get/set for one of the board's settings (also while the module is off), and its default. The getter is tagged
-- (O.Tag), so Change history follows it and What's this? finds the board's card.
local function setting(key)
  local get = ns.Options.Tag(function() return ns.Settings("GroupBoard", GB.defaults)[key] end, "GroupBoard", key)
  return get, function(v) ns.Settings("GroupBoard", GB.defaults)[key] = v end, GB.defaults[key]
end

-- get/set for one channel switch, and its default.
local function channel(key)
  local get = ns.Options.Tag(function() return ns.Settings("GroupBoard", GB.defaults).channels[key] end, "GroupBoard", "channels." .. key)
  return get, function(v) ns.Settings("GroupBoard", GB.defaults).channels[key] = v end, GB.defaults.channels[key]
end

-- The channel switches at the foot of the board's card.
local function channelRows()
  return {
    { "subhead", L["Channels it reads"] },
    { "check", L["Numbered channels"], channel("channel") },
    { "check", L["Yell"], channel("yell") }, { "check", L["Say"], channel("say") }, { "check", L["Guild"], channel("guild") },
  }
end

-- The board's card on the Chat page.
function GB.Rows()
  local rows = {
    { "header", L["Group board"] },
    { "text", L["Looking-for-more and looking-for-group posts from chat, by dungeon, role and level (/vg lfg). A click opens a whisper you send yourself."] },
    { "button", L["Open the group board"], function() GB.Toggle() end },
    { "cycle", L["Your role, for the whisper"], { { "auto", L["Automatic"] }, { "tank", L["Tank"] }, { "healer", L["Healer"] }, { "dps", L["DPS"] } }, setting("role") },
    { "cycle", L["Keep posts for"], { { 5, L["5 minutes"] }, { 10, L["10 minutes"] }, { 20, L["20 minutes"] } }, setting("minutes") },
    { "check", L["Posts that fit you first"], setting("fitFirst") }, { "check", L["Chime when a post fits you"], setting("fitChime") },
  }
  for _, row in ipairs(channelRows()) do rows[#rows + 1] = row end
  return rows
end
ns.Options.AddRows("chat", GB.Rows)

-- Where the board's window sits until it is moved.
GB.SPOT = { "CENTER", "CENTER", 220, 60 }

-- Gives the board's window to the scope, with its mover: the window is hidden and its handle leaves unlock mode
-- when the module stops, and the saved spot stays.
function GB.Adopt(f)
  GB.scope:Mover(f, "groupboard", L["Group board"], GB.SPOT)
end

-- Module entry point (Core/Modules.lua): the window is built the first time it opens, and kept (a start after a
-- stop hands the same window to the new scope). Chat is read through the scope.
function GB.Enable(settings, scope)
  GB.settings = settings
  GB.LoadWords()
  for event in pairs(GB.EVENTS) do scope:On(event, GB.OnChat) end
  scope:On("PARTY_INVITE_REQUEST", GB.OnInvite)
  GB.ListEnable(scope)
  if GB.frame then GB.Adopt(GB.frame) end
end
