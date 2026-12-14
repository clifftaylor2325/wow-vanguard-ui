-- Chat watch: phrases you watch for ("lfm", "wts devilsaur") in the channels
-- you tick. A line says one when it holds all its words, in any order. Then the
-- whisper sound plays and a small toast shows the sender and the line, its
-- watched words marked, in the notice lane's spot for a few seconds (Core/Notices.lua:
-- one notice at a time; in a fight the alert waits for its end, and a newer toast takes
-- the place of one waiting, so the newest shows);
-- click it to whisper the sender, right-click to put it away. When the line
-- links an item the auction house has a price for (Modules/AuctionPrices.lua,
-- this realm and faction), the toast shows it beside the line: "AH 12s 50c".
-- Other modules put their own alerts on the same toast with CW.Notify, through the same lane.
-- Chat is read through ns.On only, never a chat message filter, so no line
-- is changed or hidden. In dungeons, raids and other places where the game
-- hides chat from addons (its text and sender come secret), a line is
-- skipped before anything reads it, so nothing matches and nothing errors.

local ADDON, ns = ...
local L = ns.L

local T = ns.Theme

local CW = ns.Module("ChatWatch", {
  defaults = {
    phrases = {}, sound = true, toast = true, prices = true,
    channels = { channel = true, say = false, yell = true, guild = false, party = false, raid = false, whisper = false },
  },
  live = true,
})

-- Whether the module runs now: a stopped Chat watch alerts nothing (its scope is closed), though another module's
-- alert (CW.Notify) still uses the toast.
function CW.Running()
  return CW.scope ~= nil and CW.scope:Running()
end

-- At most this many phrases, each at most this many characters.
CW.MAX_PHRASES, CW.MAX_LENGTH = 20, 40
-- How long the toast stays (seconds); how long one sender's phrase stays quiet
-- after it rang; the least gap between two sounds; how many line IDs are kept.
CW.LINGER, CW.REPEAT, CW.SOUND_GAP, CW.MAX_LINES, CW.MAX_RECENT = 8, 30, 2, 200, 100
-- The toast's size; how many characters of a long line it keeps before the first watched word.
CW.WIDTH, CW.HEIGHT, CW.LEAD = 300, 44, 24
-- Chat events -> the channel switch that watches them (ChatInfoDocumentation.lua).
CW.EVENTS = {
  CHAT_MSG_CHANNEL = "channel", CHAT_MSG_SAY = "say", CHAT_MSG_YELL = "yell", CHAT_MSG_GUILD = "guild",
  CHAT_MSG_PARTY = "party", CHAT_MSG_PARTY_LEADER = "party", CHAT_MSG_RAID = "raid", CHAT_MSG_RAID_LEADER = "raid",
  CHAT_MSG_WHISPER = "whisper",
}
-- This session's alerts: sender .. "\1" .. phrase -> when it rang; the line IDs seen, and how many.
CW.recent, CW.recentCount, CW.lines, CW.lineCount = {}, 0, {}, 0

-- Matching ------------------------------------------------------------------------------------

-- A phrase's words, in order, its brackets gone as a line's are (ChatExtras' Matchable), so
-- "[Devilsaur Leggings]" typed with them still finds the link.
function CW.Words(phrase)
  local words = {}
  for word in (phrase:gsub("[%[%]]", "")):gmatch("%S+") do words[#words + 1] = word end
  return words
end

-- The pattern that holds a phrase word to a word start: ASCII letters and digits, and two-byte UTF-8 letters
-- (accented Latin, Greek, Cyrillic); a word in three-byte letters (Chinese, Korean) has none, as Chinese runs on without breaks.
local function wordStart(word)
  if word:find("^%w") then return "%f[%w]" end
  if word:find("^[\195-\212]") then return "%f[%w\128-\255]" end
  return ""
end

-- A word as a pattern: its magic characters escaped, and one that starts with a letter or digit held to a
-- word's start ("lfm" doesn't find "alfm").
local function wordPattern(word)
  return wordStart(word) .. ns.GetModule("ChatExtras").Escape(word)
end

-- Each phrase's word patterns, made once per phrase (never per line; forgotten when the list changes). The phrase is
-- CX.Unmarked like the line it is matched in (one-to-one, so another sign never matches), so a word holding a
-- curly apostrophe or a dash still matches.
local patternsOf = setmetatable({}, { __index = function(cache, phrase)
  local patterns, lower = {}, ns.GetModule("ChatExtras").Unmarked(ns.Lower(phrase))
  for i, word in ipairs(CW.Words(lower)) do patterns[i] = wordPattern(word) end
  cache[phrase] = patterns
  return patterns
end })

-- True when the plain line holds every one of the phrase's words, in any order (a phrase with no words holds none).
local function holds(line, phrase)
  if #patternsOf[phrase] == 0 then return false end
  for _, pattern in ipairs(patternsOf[phrase]) do
    if not line:find(pattern) then return false end
  end
  return true
end

-- The first watched phrase the line holds (all its words, in any order, case-insensitive, as plain
-- text), or nil. With no phrases there is nothing to look for, so the line is not even made plain.
function CW.Match(text)
  if #CW.settings.phrases == 0 then return nil end
  local CX = ns.GetModule("ChatExtras")
  local line = CX.Unmarked(CX.Matchable(text))
  for _, phrase in ipairs(CW.settings.phrases) do
    if type(phrase) == "string" and holds(line, phrase) then return phrase end
  end
end

-- Forgets the alerts older than CW.REPEAT seconds (they would ring again anyway), once CW.MAX_RECENT are held.
local function sweepRecent(now)
  if CW.recentCount < CW.MAX_RECENT then return end
  CW.recentCount = 0
  for key, at in pairs(CW.recent) do
    if now - at >= CW.REPEAT then CW.recent[key] = nil else CW.recentCount = CW.recentCount + 1 end
  end
end

-- True (and noted) unless this sender rang for this phrase in the last CW.REPEAT seconds.
local function fresh(sender, phrase, now)
  local key = sender .. "\1" .. phrase
  if CW.recent[key] and now - CW.recent[key] < CW.REPEAT then return false end
  sweepRecent(now)
  if not CW.recent[key] then CW.recentCount = CW.recentCount + 1 end
  CW.recent[key] = now
  return true
end

-- True for a line ID already seen (noted otherwise; the list starts over past CW.MAX_LINES).
local function seenLine(id)
  if not id then return false end
  if CW.lines[id] then return true end
  if CW.lineCount >= CW.MAX_LINES then CW.lines, CW.lineCount = {}, 0 end
  CW.lines[id], CW.lineCount = true, CW.lineCount + 1
  return false
end

-- What hears of each line that holds a watched phrase (CW.OnHit): functions called with the sender, the line and the
-- phrase.
CW.hitListeners = {}

-- Adds fn(sender, text, phrase) to what is told of each line that holds a watched phrase, as it is heard and whatever
-- the sound and toast switches say (the AFK screen's away board). The sender and text are plain strings by then.
function CW.OnHit(fn)
  CW.hitListeners[#CW.hitListeners + 1] = ns.Guard("chat watch hit", fn)
end

-- A chat event (ns.On): text and sender, then the payload, whose ninth value
-- after them is the line ID. A secret (or missing) text or sender is skipped
-- before any string is read; a channel you don't watch is skipped too.
function CW.OnChat(event, text, sender, ...)
  local key = CW.EVENTS[event]
  if not (key and CW.settings.channels[key]) or ns.Restricted("Chat") then return end
  if ns.IsSecret(text) or ns.IsSecret(sender) or type(text) ~= "string" or type(sender) ~= "string" then return end
  if seenLine(ns.PlainNumber((select(9, ...)))) or ns.Home.IsMe(sender) then return end
  local phrase = CW.Match(text)
  if not phrase then return end
  for _, fn in ipairs(CW.hitListeners) do fn(sender, text, phrase) end
  CW.Alert(sender, text, phrase)
end

-- The alert sound, at most every CW.SOUND_GAP seconds (a phrase's and other modules' alerts alike), and only while
-- How much Vanguard tells you is Everything (Core/Notices.lua).
local function ring()
  local now = GetTime()
  if not ns.Notices.Loud() then return end
  if now - (CW.lastSound or -CW.SOUND_GAP) < CW.SOUND_GAP then return end
  CW.lastSound = now
  T.Sound("alert")
end

-- The alert sound and the toast for a phrase, as switched on, unless this sender rang for it lately (noted
-- when it shows, so an alert that waited out a fight never mutes its sender early). True when the toast showed.
local function alertNow(sender, text, phrase)
  if not (CW.Running() and fresh(sender, phrase, GetTime())) then return false end
  if CW.settings.sound then ring() end
  if CW.settings.toast then CW.ShowToast(sender, text, phrase) end
  return CW.settings.toast == true
end

-- A phrase was said: the alert sound and the toast, in the notice lane (Core/Notices.lua: its turn, and in a fight
-- once it ends; a newer toast takes the place of one waiting). With the toast switched off only the sound plays, at
-- once (after a fight in one), and the session's list notes it. The chat line itself is never held.
function CW.Alert(sender, text, phrase)
  local notice = { key = "watch\1" .. tostring(sender) .. "\1" .. phrase, frame = CW.toast, title = ns.Home.Display(sender),
    text = ns.GetModule("ChatExtras").Plain(text), show = alertNow, args = { sender, text, phrase } }
  if CW.settings.toast then return ns.Notices.Post(notice) end
  ns.Notices.Note(notice)
  ns.OutOfCombat(function() alertNow(sender, text, phrase) end, "chatwatch sound")
end

-- The toast --------------------------------------------------------------------------------------

-- Opens a whisper to name in the chat box (the game's own, from a click only).
function CW.Whisper(name)
  local util = type(ChatFrameUtil) == "table" and ChatFrameUtil.SendTell
  local tell = type(util) == "function" and util or ChatFrame_SendTell
  if type(tell) == "function" and type(name) == "string" then tell(name) end
end

-- "AH 12s 50c": the auction price (the cheapest unit price last seen on this realm and faction) of
-- the first item the line links that has one, or nil: prices switched off, a hidden line, no priced
-- item. Only the links' item IDs are read; the line itself is never changed.
function CW.PriceText(text)
  if not CW.settings.prices or ns.IsSecret(text) or type(text) ~= "string" then return nil end
  local prices = ns.AuctionPrices.House().prices
  for id in text:gmatch("|Hitem:(%d+)") do
    local p = prices[tonumber(id)]
    if p then return ns.Format(L["AH {price}"], { price = ns.AuctionPrices.Money(p.min) }) end
  end
end

-- The line's right edge: just before the price when there is one, else the toast's edge.
local function fitLine(f, price)
  f.price:SetText(price or "")
  if price then f.line:SetPoint("RIGHT", f.price, "LEFT", -6, 0) else f.line:SetPoint("RIGHT", -8, 0) end
end

-- Shows the toast with its title, line and price (or none); it goes after CW.LINGER seconds.
local function present(f, title, line, price)
  f.sender:SetText(title)
  f.line:SetText(line)
  fitLine(f, price)
  T.FadeIn(f)
  ns.AutoHide(f, CW.LINGER)
end

-- Where a long line starts on the toast: after the space CW.LEAD characters or so before the first
-- match of the word patterns (found in `unmarked`, the line's CX.Unmarked), so it shows (at the match itself when
-- no space is there); 1 when it is near the start or nothing is found.
local function leadStart(lower, unmarked, patterns)
  local first = #lower + 1
  for _, pattern in ipairs(patterns) do first = math.min(first, unmarked:find(pattern) or first) end
  if first <= CW.LEAD or first > #lower then return 1 end
  local space = lower:find(" ", first - CW.LEAD, true)
  return space and space < first and space + 1 or first
end

-- The toast's line: plain, the phrase's words marked in the accent's text colour, and a long line
-- starting at "…" a few words before the first of them.
function CW.ToastLine(text, phrase)
  local CX, patterns = ns.GetModule("ChatExtras"), patternsOf[phrase]
  local line = CX.Plain(text)
  local lower = ns.Lower(line)
  local unmarked = CX.Unmarked(lower)
  local start = leadStart(lower, unmarked, patterns)
  return (start > 1 and "\226\128\166" or "") .. CX.MarkedIn(line:sub(start), unmarked:sub(start), patterns)
end

-- Shows the toast for a line: the sender in the accent, the line under it (CW.ToastLine) with an
-- item's auction price beside it.
function CW.ShowToast(sender, text, phrase)
  local f = CW.toast
  f.vgSender, f.vgClick = sender, nil
  present(f, ns.Home.Display(sender), CW.ToastLine(text, phrase), CW.PriceText(text))
end

-- Puts the toast away.
function CW.HideToast()
  T.FadeOut(CW.toast)
end

-- A click on the toast: left whispers the sender (or, on another module's alert, does what it
-- asked for), right just dismisses it.
function CW.OnToastClick(f, button)
  if button ~= "RightButton" then (f.vgClick or CW.Whisper)(f.vgSender) end
  CW.HideToast()
end

-- The toast's two lines: the sender, and the line cut to one row.
local function toastText(f)
  f.sender = T.Text(f:CreateFontString(nil, "OVERLAY"), "name", "accentText")
  f.sender:SetPoint("TOPLEFT", 8, -7)
  f.sender:SetPoint("RIGHT", -8, 0)
  f.sender:SetJustifyH("LEFT")
  f.line = T.Text(f:CreateFontString(nil, "OVERLAY"), "small", "text")
  f.line:SetPoint("TOPLEFT", f.sender, "BOTTOMLEFT", 0, -4)
  f.line:SetPoint("RIGHT", -8, 0)
  f.line:SetJustifyH("LEFT")
  f.line:SetWordWrap(false)
end

-- The price beside the line, at the toast's right edge (anchored under the sender, as the line is,
-- so the line can end at the price's left).
local function toastPrice(f)
  f.price = T.Text(f:CreateFontString(nil, "OVERLAY"), "small", "gold")
  f.price:SetPoint("TOPRIGHT", f.sender, "BOTTOMRIGHT", 0, -4)
end

-- The toast: an accent-edged panel, hidden until a phrase is said; made once a session, by Chat watch or by another
-- module's first alert, whichever comes first.
local function buildToast()
  local f = CreateFrame("Button", "Vanguard_ChatWatchToast", UIParent)
  T.Panel(f, { accent = true, shadow = true })
  f:SetSize(CW.WIDTH, CW.HEIGHT)
  f:RegisterForClicks("LeftButtonUp", "RightButtonUp")
  f:SetScript("OnClick", ns.Guard("click chat watch toast", CW.OnToastClick))
  toastText(f)
  toastPrice(f)
  f:Hide()
  CW.toast = f
end

-- Rings and shows another module's alert on the toast; true, it showed.
local function notifyNow(title, text, price, onClick)
  ring()
  CW.toast.vgSender, CW.toast.vgClick = nil, onClick
  present(CW.toast, title, text, price)
  return true
end

-- Another module's alert (Auction helper's price alerts) with the alert sound, on the same toast,
-- built here when Chat watch is off: a title in the sender's place, a line with a price beside it
-- (or none), and onClick, what a left click does (right-click puts it away). It goes through the notice
-- lane as a phrase's alert does (Core/Notices.lua): key, when given, names it so a newer alert with the
-- same key replaces one still waiting; link ("action:arg", Core/Links.lua) is what the session's list offers.
function CW.Notify(title, text, price, onClick, key, link)
  if not CW.toast then buildToast() end
  ns.Notices.Post({ key = key or ("notify\1" .. tostring(title) .. "\1" .. tostring(text)), frame = CW.toast, title = title,
    text = text, link = link, show = notifyNow, args = { n = 4, title, text, price, onClick } })
end

-- Phrases ----------------------------------------------------------------------------------------

-- The watched phrases in this profile (also while the module is off, for the options), text only.
local function phrases()
  return ns.GetModule("ChatExtras").TextOnly(ns.Settings("ChatWatch", CW.defaults).phrases)
end

-- The options page lists a Remove button per phrase: built again after a change; the patterns made for
-- the old list are forgotten.
local function phrasesChanged()
  for phrase in pairs(patternsOf) do patternsOf[phrase] = nil end
  ns.Options.RebuildPage("chat")
end

-- Why a phrase can't be added, or nil when it can.
local function refusal(phrase, list)
  if #CW.Words(phrase) == 0 then return L["Type a phrase to watch for."] end
  if phrase:find("|", 1, true) then return L["A phrase can't hold the | character."] end
  if ns.TextLength(phrase) > CW.MAX_LENGTH then return ns.Format(L["A phrase can be at most {max} characters."], { max = CW.MAX_LENGTH }) end
  if #list >= CW.MAX_PHRASES then return ns.Format(L["Chat watch keeps at most {max} phrases; remove one first."], { max = CW.MAX_PHRASES }) end
  local words = table.concat(CW.Words(phrase), " ")
  for _, p in ipairs(list) do
    if table.concat(CW.Words(ns.Lower(p)), " ") == words then return ns.Format(L['Already watching for "{phrase}".'], { phrase = phrase }) end
  end
end

-- Adds a phrase to watch for (trimmed, lower-cased); says in chat what happened. True when added.
function CW.Add(text)
  local phrase, list = ns.Lower((type(text) == "string" and text or ""):match("^%s*(.-)%s*$")), phrases()
  local why = refusal(phrase, list)
  if why then ns.Chat(why) return false end
  list[#list + 1] = phrase
  ns.Chat(ns.Format(L['Watching chat for "{phrase}".'], { phrase = phrase }))
  phrasesChanged()
  return true
end

-- Stops watching for a phrase (any case); says in chat what happened.
function CW.Remove(text)
  local phrase = ns.Lower((type(text) == "string" and text or ""):match("^%s*(.-)%s*$"))
  if not ns.GetModule("ChatExtras").RemoveValue(phrases(), phrase) then return ns.Chat(ns.Format(L['Not watching for "{phrase}".'], { phrase = phrase })) end
  phrasesChanged()
  ns.Chat(ns.Format(L['No longer watching for "{phrase}".'], { phrase = phrase }))
end

-- The options' Add a phrase dialog: adds what was typed, and closes once it's added.
function CW.AddFromDialog(text)
  if CW.Add(text) then ns.HideText() end
end

-- Prints the watched phrases.
local function list()
  local all = phrases()
  if #all == 0 then return ns.Chat(L["Chat watch has no phrases. /vg watch add <phrase> adds one."]) end
  ns.Chat(ns.Format(L["Watching chat for: {phrases}"], { phrases = table.concat(all, ", ") }))
end

-- /vg watch [add <phrase> | remove <phrase> | list | clear], the word in any case and the phrase as typed.
function CW.Command(rest)
  local verb, arg = (rest or ""):match("^(%S*)%s*(.-)$")
  verb = verb:lower()
  if verb == "add" then return CW.Add(arg) end
  if verb == "remove" then return CW.Remove(arg) end
  if verb == "clear" then ns.Settings("ChatWatch", CW.defaults).phrases = {} phrasesChanged() return ns.Chat(L["Chat watch has no phrases now."]) end
  if verb == "" or verb == "list" then return list() end
  ns.Chat(L["Usage: /vg watch [add <phrase> | remove <phrase> | list | clear]"])
end

-- get/set (and the default) for one channel switch; more keys follow the first (Party and raid).
function CW.ChannelSetting(key, ...)
  local also = { key, ... }
  return function() return ns.Settings("ChatWatch", CW.defaults).channels[key] end,
    function(v) for _, k in ipairs(also) do ns.Settings("ChatWatch", CW.defaults).channels[k] = v end end,
    CW.defaults.channels[key]
end

-- Module entry point (Core/Modules.lua): the toast (it shows in the notice lane's spot, Core/Notices.lua, which
-- /vg unlock moves), and the chat events through the scope, so switching it off needs no Disable. The toast and its
-- alert counts are kept for the session.
function CW.Enable(settings, scope)
  CW.settings = settings
  if not CW.toast then buildToast() end
  for event in pairs(CW.EVENTS) do scope:On(event, CW.OnChat) end
end
