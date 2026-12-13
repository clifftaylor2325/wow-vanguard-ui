-- One event frame for the whole addon. Modules subscribe with ns.On
-- instead of creating their own frames.

local ADDON, ns = ...
local L = ns.L

-- "Vanguard:" in the accent color (plain until the theme has loaded).
local function chatPrefix()
  local T = ns.Theme
  return T and T.Paint("Vanguard:", "accentText") .. " " or "Vanguard: "
end

-- Prints one line to the default chat frame, prefixed with the addon name; its "/vg ..." words become links that run
-- the command or open the page (Core/Links.lua, loaded later).
---@param msg string
function ns.Chat(msg)
  if DEFAULT_CHAT_FRAME then
    DEFAULT_CHAT_FRAME:AddMessage(chatPrefix() .. (ns.Links and ns.Links.Lines(msg) or msg))
  end
end

-- Text that holds no escapes but may hold a "|" (command syntax such as on|off), made safe
-- to print: every "|" is doubled, since chat and font strings read "|r", "|c", "|t", "|n"
-- and the like as escapes and eat them ("<name>|remove" would print "<name>emove").
---@param text string
---@return string
function ns.Literal(text)
  return (text:gsub("|", "||"))
end

-- Sends a message to a chat channel ("PARTY", "RAID", ...) for other players to read, through
-- C_ChatInfo.SendChatMessage; the old SendChatMessage global is only a deprecation fallback on
-- Forever (Blizzard_DeprecatedChatInfo, gone when the game drops its fallbacks), so it is used
-- only on a client without the C_ChatInfo call. While the client restricts chat (ns.Restricted: an encounter, a
-- keystone, a PvP match, the chat lockdown) the call is refused to addons, so nothing is sent and chat says why.
---@param text string
---@param chatType string
---@return boolean sent
function ns.SendChat(text, chatType)
  if ns.Restricted("Chat") then
    ns.Chat(L["Vanguard can't send to chat while the game restricts it (a boss fight, a keystone or a PvP match). Try again after it."])
    return false
  end
  local send = C_ChatInfo and C_ChatInfo.SendChatMessage or SendChatMessage
  send(text, chatType)
  return true
end

-- Who is told when the game closes a chat window, by key: the one hook on FCF_Close goes in on the first call and stays
-- (a hook cannot be taken off), so a window closed while a module is switched off is still forgotten by it.
local closeWatchers = { hooked = false, byKey = {} }

-- Calls each watcher with FCF_Close's arguments (the window, and the fallback window the game closes instead).
local function chatWindowClosed(...)
  for _, fn in pairs(closeWatchers.byKey) do fn(...) end
end

-- Has fn(frame, fallback) called after the game closes a chat window (FCF_Close); a second call with the same key
-- replaces the first, so a module restart adds nothing. False, with nothing kept, on a client without FCF_Close.
---@param key string
---@param fn fun(frame: table|nil, fallback: table|nil)
---@return boolean watching
function ns.OnChatWindowClosed(key, fn)
  if type(hooksecurefunc) ~= "function" or type(FCF_Close) ~= "function" then return false end
  closeWatchers.byKey[key] = ns.Guard("chat window closed " .. key, fn)
  if closeWatchers.hooked then return true end
  closeWatchers.hooked = true
  hooksecurefunc("FCF_Close", ns.Guard("hook FCF_Close", chatWindowClosed))
  return true
end

-- Adds fn as the game's chat message filter for each event. The old global is only an alias of
-- ChatFrameUtil.AddMessageEventFilter, there while the client loads its deprecation fallbacks
-- (Deprecated_ChatFrame.lua); false, with nothing added, on a client with neither.
---@param events string[]
---@param fn function
---@return boolean added
function ns.AddChatFilters(events, fn)
  local util = type(ChatFrameUtil) == "table" and ChatFrameUtil.AddMessageEventFilter
  local add = type(ChatFrame_AddMessageEventFilter) == "function" and ChatFrame_AddMessageEventFilter or util
  if type(add) ~= "function" then return false end
  for _, event in ipairs(events) do add(event, fn) end
  return true
end

-- Text --------------------------------------------------------------------------------------

-- Characters in a string: UTF-8 code points, so "é" or "中" counts once (the website counts a character past U+FFFF twice: Core/Feedback.lua).
---@param s string
---@return number
function ns.TextLength(s)
  return select(2, s:gsub("[^\128-\191]", ""))
end

-- The first n characters (UTF-8 code points) of a string, never cut inside one.
---@param s string
---@param n number
---@return string
function ns.TextPrefix(s, n)
  local count = 0
  for start in s:gmatch("()[^\128-\191]") do
    count = count + 1
    if count > n then return s:sub(1, start - 1) end
  end
  return s
end

-- A number typed by the player: tonumber of the trimmed text. On a client whose decimal mark is a comma
-- (DECIMAL_SEPERATOR, spelled so by Blizzard) one decimal comma ("87,5", "-12,5") reads as a point; on any other
-- client "1,200" stays no number. A number passes as it is; anything else is nil.
---@param text any
---@return number|nil
function ns.TypedNumber(text)
  if type(text) == "number" then return text end
  if type(text) ~= "string" then return nil end
  text = text:match("^%s*(.-)%s*$")
  if _G.DECIMAL_SEPERATOR == "," then text = text:gsub("^(%-?%d*),(%d+)$", "%1.%2") end
  return tonumber(text)
end

-- A whole number with its thousands set apart by the client's own mark (LARGE_NUMBER_SEPERATOR, spelled so by
-- Blizzard; FormatLargeNumber does the same), "," when the client has none: 8412 as "8,412" or "8.412".
---@param n number
---@return string
function ns.Grouped(n)
  local mark = type(_G.LARGE_NUMBER_SEPERATOR) == "string" and _G.LARGE_NUMBER_SEPERATOR ~= "" and _G.LARGE_NUMBER_SEPERATOR or ","
  local text, count = tostring(math.floor(n)), 1
  while count > 0 do text, count = text:gsub("^(-?%d+)(%d%d%d)", "%1" .. mark:gsub("%%", "%%%%") .. "%2") end
  return text
end

-- A class token as the client's own name for it (LOCALIZED_CLASS_NAMES_MALE: "Magier" on a German client), else the
-- token in title case ("MAGE" -> "Mage"). The token must be a string.
---@param token string
---@return string
function ns.ClassName(token)
  local names = _G.LOCALIZED_CLASS_NAMES_MALE
  local own = type(names) == "table" and names[token]
  if type(own) == "string" then return own end
  return token:sub(1, 1) .. token:sub(2):lower()
end

-- The capitals ns.Lower folds beyond A-Z, as byte ranges: a lead byte, the second byte's range, the small letter's
-- lead byte and the step to its second byte, and a second byte to leave alone (× in Latin-1). The reverse of
-- the theme's T.UPPER_RANGES.
ns.LOWER_RANGES = {
  { "\195", 128, 158, "\195", 32, "\151" }, { "\208", 144, 159, "\208", 32 },
  { "\208", 160, 175, "\209", -32 }, { "\208", 128, 143, "\209", 16 },
}

-- A text in small letters, the Latin-1 and Cyrillic capitals too, so "ПРОДАМ" matches "продам" and "Über"
-- matches "über". Every letter keeps its length in bytes, so positions found in the folded text fit the text.
---@param text string
---@return string
function ns.Lower(text)
  text = text:lower()
  if not text:find("[\195\208]") then return text end
  return ns.FoldLetters(text, ns.LOWER_RANGES)
end

-- A text with the two-byte letters in ranges changed: each range is a lead byte, the second byte's range, the new
-- lead byte, the step to the new second byte, and a second byte to leave alone. ns.Lower and the theme's capitals
-- share it.
---@param text string
---@param ranges table[]
---@return string
function ns.FoldLetters(text, ranges)
  for _, r in ipairs(ranges) do
    local pattern = r[1] .. "([" .. string.char(r[2]) .. "-" .. string.char(r[3]) .. "])"
    text = text:gsub(pattern, function(second)
      if second ~= r[6] then return r[4] .. string.char(second:byte() + r[5]) end
    end)
  end
  return text
end

-- A place's name from its zone and subzone: "Zone, Subzone" when both are known, else whichever is; nil for neither.
---@param zone string|nil
---@param sub string|nil
---@return string|nil
function ns.PlaceText(zone, sub)
  if zone and sub then return zone .. ", " .. sub end
  return zone or sub
end

-- State kept for the game's frames ---------------------------------------------------------
-- A field stored on a frame the game owns plants taint, and taint errors in the
-- game's own code then get blamed on Vanguard. So whatever Vanguard remembers
-- about one of the game's frames (skinned once, hooked once, its extra parts)
-- lives in a side table: ns.FrameState(name) is one table per name (frame ->
-- value), shared by every file that asks for that name, with weak keys so a
-- frame the game drops doesn't stay. Vanguard's own frames may keep fields.

local frameStates = {}

-- The side table for one kind of per-frame state (frame -> value), made on first use.
---@param name string
---@return table<table, any> state  weak-keyed, frame -> value
function ns.FrameState(name)
  local t = frameStates[name]
  if not t then
    t = setmetatable({}, { __mode = "k" })
    frameStates[name] = t
  end
  return t
end

-- Caught errors ------------------------------------------------------------------------------
-- A failure Vanguard catches (a module that fails to load, a handler that
-- throws, an icon the client refuses) must not stop the rest, but it shouldn't
-- vanish either. ns.Report keeps one entry per distinct error text, newest
-- last: { text = "where: message", count = how often, stack = the call stack
-- the first time }; the oldest goes past MAX_ERRORS. The first time an error
-- text is seen it is printed to chat, once per session however many other
-- errors have pushed it out of the list since (/vg errors clear starts over);
-- every time, it goes to the game's own error
-- handler (the Lua error popup, or an error addon) when the client has one.

ns.errors = {}
ns.MAX_ERRORS = 20
local byText = {}  -- error text -> its entry in ns.errors
local printed = {}  -- error text -> true once chat has heard of it; not dropped with the entry
local forwarding = false  -- while the game's handler has an error of ours: how many ns.Try calls deep inside it (0: the handler itself)
local watchers = {}  -- told the count when the kept errors change (Core/ErrorBadge.lua)

-- Runs fn(count) on the frame after the kept errors change: an error kept, the list cleared.
---@param fn fun(count: integer)
function ns.OnErrorsChanged(fn)
  watchers[#watchers + 1] = fn
end

-- Tells every watcher how many errors are kept now.
local function tellWatchers()
  for _, fn in ipairs(watchers) do fn(#ns.errors) end
end

-- The kept errors changed: the watchers hear on the next frame (never from
-- inside the error being handled), once however many come in that frame.
local function errorsChanged()
  if ns.Soon then ns.Soon("errorwatchers", tellWatchers) end
end

-- The call stack as text, from `level` frames up (1 = this function); "" when the client can't say.
local function stack(level)
  return type(debugstack) == "function" and tostring(debugstack(level) or "") or ""
end

-- An error value as text; a value the client hides from addons is named, never read.
local function errorText(err)
  if ns.IsSecret and ns.IsSecret(err) then return "(a hidden error message)" end
  return tostring(err)
end

-- Told of each entry dropped past MAX_ERRORS. Nothing in the game listens; the test harness
-- collects them, so an error pushed out by later ones is still judged (scripts/lib/lua-harness.mjs).
---@param _entry table  the dropped { text, count, stack }
function ns.ErrorDropped(_entry) end

-- A new entry for an error text, at the end of ns.errors; the oldest is dropped past MAX_ERRORS.
local function keep(text, stackText)
  local e = { text = text, count = 0, stack = stackText }
  byText[text], ns.errors[#ns.errors + 1] = e, e
  if #ns.errors > ns.MAX_ERRORS then
    local dropped = table.remove(ns.errors, 1)
    byText[dropped.text] = nil
    ns.ErrorDropped(dropped)
  end
  errorsChanged()
  return e
end

-- The game's own error handler (the Lua error popup, or an error addon), or
-- nil when the client has none. Blizzard's CallErrorHandler comes first: it
-- tells the popup where the failing stack starts, which a bare
-- geterrorhandler() call does not. Neither exists in the test stub.
local function gameHandler()
  if type(CallErrorHandler) == "function" then return CallErrorHandler end
  local handler = type(geterrorhandler) == "function" and geterrorhandler()
  return type(handler) == "function" and handler or nil
end

-- Hands an error to the game's handler, if there is one.
function ns.ForwardError(err)
  local handler = gameHandler()
  if handler then return handler(err) end
end

-- Tells the game's handler, under pcall; not while it is already handling one
-- of ours (an error addon that fails inside ours can't loop). The pcall adds
-- frames, so this is for errors with no failing stack to point at (ns.Report).
local function forward(text)
  if forwarding then return end
  forwarding = 0
  pcall(ns.ForwardError, text)
  forwarding = false
end

-- Keeps the error with the stack from `level` frames up (see stack), tells
-- chat the first time, counts it; returns the text the game's handler gets.
local function record(where, err, level)
  local text = where .. ": " .. errorText(err)
  local e = byText[text] or keep(text, stack(level))
  e.quiet = false
  if not printed[text] then
    printed[text] = true
    ns.Chat(ns.Format(L["{error}  (once per error; /vg errors has the stack)"], { error = text }))
  end
  e.count = e.count + 1
  return text
end

-- Keeps and counts a failure of a ns.Try run inside the game's handler, with the failing stack
-- (level 4 from traced), loud for the badge; no chat line and no handler call, so it cannot loop.
local function keepInside(where, err)
  local text = where .. ": " .. errorText(err)
  local e = byText[text] or keep(text, stack(4))
  e.quiet, e.count = false, e.count + 1
end

-- Reports an error caught at `where` (a short name of the site), with the caller's stack.
---@param where string  the site, as /vg errors shows it
---@param err any
function ns.Report(where, err)
  forward(record(where, err, 4))
end

-- What Vanguard left off this session on purpose because the client is not what it was written against (a window
-- skin whose window a game patch changed): plain lines, oldest first, each once. Not errors: /vg errors and
-- /vg report list them after the errors, and the error badge does not count them.
ns.notes = {}
local noted = {}  -- note line -> true once kept

-- Keeps a line under `where` among the notes (ns.notes), once; the same line again is not kept twice.
---@param where string  the site, as /vg errors shows it
---@param text string
function ns.Note(where, text)
  local line = where .. ": " .. text
  if noted[line] then return end
  noted[line] = true
  ns.notes[#ns.notes + 1] = line
end

-- The `where` of the ns.Quiet under way, for its message handler.
local quietWhere

-- ns.Quiet's message handler: keeps and counts the error with the failing stack (level 3: the
-- frame that failed), never in chat or the game's handler. An entry only ns.Quiet made is marked
-- quiet: /vg errors lists it, the badge doesn't count it (a fallback that works as designed).
local function quietly(err)
  local text = quietWhere .. ": " .. errorText(err)
  local e = byText[text]
  if not e then e = keep(text, stack(3)) e.quiet = true end
  e.count = e.count + 1
  return err
end

-- Puts the outer ns.Quiet's site back; passes xpcall's results through.
local function quietDone(outer, ...)
  quietWhere = outer
  return ...
end

-- Calls fn(...) like pcall, for a client call that may refuse what it is given (a hidden value,
-- an option this client lacks): a failure is kept in ns.errors under `where` (/vg errors, the
-- badge) but never printed, so a call that fails on every aura update can't flood chat.
---@param where string  the site, as /vg errors shows it
---@param fn function
---@param ... any  arguments for fn
---@return boolean ok, ...  as pcall
function ns.Quiet(where, fn, ...)
  local outer = quietWhere
  quietWhere = where
  return quietDone(outer, xpcall(fn, quietly, ...))
end

-- How many kept errors the badge counts: every one but those only ns.Quiet kept.
---@return integer
function ns.LoudErrorCount()
  local n = 0
  for _, e in ipairs(ns.errors) do n = n + (e.quiet and 0 or 1) end
  return n
end

-- Forgets every caught error (/vg errors clear).
function ns.ClearErrors()
  ns.errors, byText, printed, ns.blocked = {}, {}, {}, {}
  errorsChanged()
end

-- The `where` of the ns.Try under way (nil outside one), for its message handler.
local current

-- xpcall's message handler. It runs while the failing stack is still there,
-- so the report (the stack, the game's handler) is made from here; once
-- xpcall has returned the frames are gone. The game's handler is called
-- straight from this function, with no pcall in between, so Blizzard's
-- CallErrorHandler (which reports from "the previous function") starts the
-- popup's stack here, at the failing frames. A handler that fails is not
-- guarded: the record is already kept, and the failure it raises passes
-- through here silently (forwarding stays set until xpcall returns). A ns.Try
-- entered inside the handler (forwarding above 0) is kept, never forwarded.
local function traced(err)
  if forwarding and forwarding > 0 then keepInside(current, err) end
  if forwarding then return err end
  local text = record(current, err, 4)
  local handler = gameHandler()
  forwarding = handler ~= nil and 0
  if handler then handler(text) end
  forwarding = false
  return err
end

-- How long each ns.Try site took (/vg perf slow): where -> { calls, total (ms), longest (ms), slow (calls
-- over ns.SLOW_MS) }, timed with the game's debugprofilestop (ms, fine-grained). At most ns.MAX_TIMINGS sites
-- are kept, so sites named from typed text can't grow it without end. ns.timingCount counts them.
-- ns.timingOn says whether calls are timed now: from load through login, then only once /vg perf slow
-- asks (Core/Perf.lua), since two clock reads and a table write on every handler are a cost of their own.
ns.timings, ns.timingCount, ns.SLOW_MS, ns.MAX_TIMINGS, ns.timingOn = {}, 0, 5, 400, true

-- Notes one call of `where` that took ms milliseconds.
local function note(where, ms)
  local t = ns.timings[where]
  if not t then
    if ns.timingCount >= ns.MAX_TIMINGS then return end
    t, ns.timingCount = { calls = 0, total = 0, longest = 0, slow = 0 }, ns.timingCount + 1
    ns.timings[where] = t
  end
  t.calls, t.total, t.longest = t.calls + 1, t.total + ms, math.max(t.longest, ms)
  if ms > ns.SLOW_MS then t.slow = t.slow + 1 end
end

-- The garbage each outermost ns.Try site made while /vg mem measures (Core/Perf.lua): where -> KB that Lua's own
-- counter rose by across the call. nil (off) the rest of the time, so a handler pays one field read. A call nested in
-- another counts in the outermost site only; a call the game collected garbage in counts what was left (never below 0).
ns.garbage = nil

-- Notes the KB Lua's counter rose by since `before` under `where`, while a census is on (ns.garbage).
local function noteGarbage(where, before)
  local sites = ns.garbage
  if not sites then return end
  local grew = collectgarbage("count") - before
  if grew > 0 then sites[where] = (sites[where] or 0) + grew end
end

-- Puts the outer ns.Try's site and loop guard back and notes the time taken since start (when the
-- client has the clock) and the garbage made since `before` (during a census); passes xpcall's results through.
-- An outer Try entered with the guard off, so it clears a handler failure; a Try that runs inside the game's
-- handler leaves the guard set.
local function finished(outer, held, where, start, before, ...)
  current, forwarding = outer, held
  if start then note(where, debugprofilestop() - start) end
  if before then noteGarbage(where, before) end
  return ...
end

-- Calls fn(...) with any error reported under `where` (see ns.Report) and
-- returns what pcall would: true and fn's results, or false and the error.
-- The time it took is noted under `where` (ns.timings) while timing is on (ns.timingOn).
---@param where string
---@param fn function
---@param ... any  arguments for fn
---@return boolean ok, ...  as pcall
function ns.Try(where, fn, ...)
  local outer, clock, held = current, debugprofilestop, forwarding
  current, forwarding = where, held and held + 1
  local start = ns.timingOn and type(clock) == "function" and clock() or nil
  local before = ns.garbage and outer == nil and collectgarbage("count") or nil
  return finished(outer, held, where, start, before, xpcall(fn, traced, ...))
end

-- Error budget ---------------------------------------------------------------------------------
-- A handler that fails on every UNIT_AURA would otherwise fail all fight long behind one chat line.
-- The calls the client repeats on its own (event and unit event handlers, ticker jobs) run through
-- ns.TryRepeating: after ns.ERROR_BUDGET failures in a session a handler is paused at its site, skipped
-- until the player resumes it (the Feedback page, /vg errors resume) or reloads. A site is the pair of
-- `where` and the function, so one broken handler of an event pauses alone. Plain ns.Try calls (one
-- helper run over many frames, where one frame failing is expected) are never paused.
-- ns.paused lists them for /vg errors, the badge and the Feedback page: { where, count, fn }, oldest first.

ns.ERROR_BUDGET, ns.PAUSED = 10, "paused after repeated errors"
ns.paused = {}

-- A table whose keys (functions) don't keep them alive.
local function weakKeys()
  return setmetatable({}, { __mode = "k" })
end

-- fn -> { [where] = failures this session }, and fn -> { [where] = true } once paused there.
local failures, pausedAt = weakKeys(), weakKeys()

-- Whether fn is paused at `where`.
local function isPaused(where, fn)
  local sites = pausedAt[fn]
  return sites ~= nil and sites[where] == true
end

-- Pauses fn at `where` after `count` failures, and says so in chat once (under pcall: a chat
-- addon that fails must not break the dispatch this runs in).
local function pause(where, fn, count)
  pausedAt[fn] = pausedAt[fn] or {}
  pausedAt[fn][where] = true
  ns.paused[#ns.paused + 1] = { where = where, count = count, fn = fn }
  local said = L["{site} failed {count} times and is paused until you reload, or resume it on the Feedback page."]
  pcall(ns.Chat, ns.Format(said, { site = where, count = count }))
  errorsChanged()
end

-- Counts one failure of fn at `where`; at the budget, pauses it there.
local function countFailure(where, fn)
  if fn == nil or where == nil then return end
  local sites = failures[fn] or {}
  failures[fn], sites[where] = sites, (sites[where] or 0) + 1
  if sites[where] == ns.ERROR_BUDGET then pause(where, fn, sites[where]) end
end

-- The paused list without fn's sites.
local function pausedWithout(fn)
  local kept = {}
  for _, p in ipairs(ns.paused) do
    if p.fn ~= fn then kept[#kept + 1] = p end
  end
  return kept
end

-- Starts fn's count over at every site and runs it again where it was paused: the module that registered it stopped,
-- and its next start is a retry (Core/ModuleScope.lua; docs/design/MODULE-LIFECYCLE.md 5.1). Nothing runs per event.
---@param fn function
function ns.ForgetFailures(fn)
  failures[fn] = nil
  if pausedAt[fn] == nil then return end
  pausedAt[fn], ns.paused = nil, pausedWithout(fn)
  errorsChanged()
end

-- Runs every paused site again, each with its count started over (a reload does the same).
function ns.ResumePaused()
  ns.paused, failures, pausedAt = {}, weakKeys(), weakKeys()
  errorsChanged()
end

-- Counts a failed call of fn at `where`; passes ns.Try's results through.
local function counted(where, fn, ok, ...)
  if not ok then countFailure(where, fn) end
  return ok, ...
end

-- ns.Try for a handler the client calls again and again (an event, a unit event, a ticker job):
-- failures count toward the error budget, and a paused handler is not called (false, ns.PAUSED).
---@param where string
---@param fn function
---@param ... any  arguments for fn
---@return boolean ok, ...  as pcall
function ns.TryRepeating(where, fn, ...)
  if isPaused(where, fn) then return false, ns.PAUSED end
  return counted(where, fn, ns.Try(where, fn, ...))
end


-- Wraps a hook, OnClick or timer callback so a failure is reported under
-- `where` (ns.errors, /vg errors, the game's handler) instead of escaping.
-- Returns nothing, as the game ignores what these callbacks return; a
-- non-function (nil clears a script) comes back as it is.
---@param where string
---@param fn function|nil
---@return function|nil wrapped  fn under ns.Try; a non-function as it was
function ns.Guard(where, fn)
  if type(fn) ~= "function" then return fn end
  return function(...)
    ns.Try(where, fn, ...)
  end
end

-- The results of a successful ns.Try (its first value), else `fallback`.
local function resultsOr(fallback, ok, ...)
  if ok then return ... end
  return fallback
end

-- Wraps a callback whose results the game reads (a chat filter) so a failure is reported under
-- `where` like ns.Guard, and the game gets `fallback` (false for a chat filter: the line goes through).
-- A non-function comes back as it is.
---@param where string
---@param fn function|nil
---@param fallback any  what the game gets when fn fails
---@return function|nil wrapped  fn's results on success, `fallback` on failure
function ns.GuardResult(where, fn, fallback)
  if type(fn) ~= "function" then return fn end
  return function(...)
    return resultsOr(fallback, ns.Try(where, fn, ...))
  end
end

-- Events ------------------------------------------------------------------------------------

-- Event -> list of handlers. A list is never changed in place: ns.On and
-- ns.Off put a new one in, so a dispatch under way keeps the list it started
-- with (a handler may ns.Off itself) and no event pays for a copy.
local handlers = {}
local frame = CreateFrame("Frame")

-- The list with fn added at the end, or the list itself if fn is already in it.
local function with(list, fn)
  local out = {}
  for i, existing in ipairs(list) do
    if existing == fn then return list end
    out[i] = existing
  end
  out[#out + 1] = fn
  return out
end

-- The list without any copy of fn.
local function without(list, fn)
  local out = {}
  for _, existing in ipairs(list) do
    if existing ~= fn then out[#out + 1] = existing end
  end
  return out
end

local labels = {}

-- "event NAME", the report label for an event, built once per event name.
local function label(event)
  local text = labels[event]
  if not text then
    text = "event " .. event
    labels[event] = text
  end
  return text
end

-- Each handler runs under ns.TryRepeating (the error budget): a failure is reported (/vg errors, the
-- game's handler) and does not stop the others, so one broken module can't
-- take the rest down at PLAYER_LOGIN.
frame:SetScript("OnEvent", function(_, event, ...)
  local list = handlers[event]
  if not list then
    return
  end
  local where = label(event)
  for _, fn in ipairs(list) do
    ns.TryRepeating(where, fn, event, ...)
  end
end)

-- Whether this client has the event (registering one it lacks is an error);
-- yes when the client can't say.
local function known(event)
  local check = C_EventUtils and C_EventUtils.IsEventValid
  return type(check) ~= "function" or check(event) ~= false
end

-- Calls fn(event, ...) whenever the event fires. Registering the same
-- function twice is a no-op; an event this client lacks is skipped (and noted).
---@param event string
---@param fn fun(event: string, ...)
function ns.On(event, fn)
  local list = handlers[event]
  if not list then
    if not known(event) then return ns.Report(label(event), "not on this client") end
    frame:RegisterEvent(event)
  end
  handlers[event] = with(list or {}, fn)
end

-- Stops calling fn for the event; unregisters the event when nothing listens.
---@param event string
---@param fn function
function ns.Off(event, fn)
  local list = handlers[event]
  if not list then
    return
  end
  list = without(list, fn)
  handlers[event] = #list > 0 and list or nil
  if #list == 0 then
    frame:UnregisterEvent(event)
  end
end

-- How many handlers each event has on the shared frame, by event (the harness's footprint of a module).
---@return table<string, number>
function ns.HandlerCounts()
  local out = {}
  for event, list in pairs(handlers) do out[event] = #list end
  return out
end

-- Unit events -------------------------------------------------------------------------------
-- A unit event (UNIT_HEALTH, UNIT_AURA, UNIT_SPELLCAST_START...) fires for
-- every unit the client tracks: party, raid, every nameplate. On the shared
-- frame above each one would reach every handler. ns.OnUnit gives a
-- subscription its own frame, registered with RegisterUnitEvent, so the
-- client only sends the units asked for; a client without that call gets the
-- plain event, and the other units are dropped here.

-- True when a subscription (ns.OnUnit) is pointed at the unit; nil is never one of its units.
local function hasUnit(sub, unit)
  return unit ~= nil and (unit == sub.vgUnit1 or unit == sub.vgUnit2 or unit == sub.vgUnit3)
end

-- A subscription's OnEvent: its handler under ns.TryRepeating, for its own units only.
local function onUnitEvent(sub, event, unit, ...)
  if sub.vgPlain and not hasUnit(sub, unit) then return end
  ns.TryRepeating(label(event), sub.vgHandler, event, unit, ...)
end

-- The events this client has, from one name or a list (one it lacks is skipped and noted).
local function knownEvents(events)
  local out = {}
  for _, event in ipairs(type(events) == "table" and events or { events }) do
    if known(event) then out[#out + 1] = event else ns.Report(label(event), "not on this client") end
  end
  return out
end

-- Points a subscription (from ns.OnUnit) at other units, up to three; none stops it.
---@param sub Frame  from ns.OnUnit
---@param unit1 string|nil
---@param unit2 string|nil
---@param unit3 string|nil
function ns.SetUnits(sub, unit1, unit2, unit3)
  sub:UnregisterAllEvents()
  -- Kept as three fields, not a table: a busy city points nameplates at new units many times a second.
  sub.vgUnit1, sub.vgUnit2, sub.vgUnit3 = unit1, unit2, unit3
  if unit1 == nil then return end
  for _, event in ipairs(sub.vgEvents) do
    if sub.vgPlain then sub:RegisterEvent(event) else sub:RegisterUnitEvent(event, unit1, unit2, unit3) end
  end
end

-- Calls fn(event, unit, ...) when one of the events (a name or a list) fires
-- for one of the units (up to three; none until ns.SetUnits gives some).
-- Returns the subscription, for ns.SetUnits. spare: a stopped subscription to use
-- again (a module's scope keeps them, as the client never frees a frame).
---@param events string|string[]
---@param fn fun(event: string, unit: string, ...)
---@param unit1 string|nil
---@param unit2 string|nil
---@param unit3 string|nil
---@param spare Frame|nil  a stopped subscription frame to use instead of a new one
---@return Frame sub  for ns.SetUnits
function ns.OnUnit(events, fn, unit1, unit2, unit3, spare)
  local sub = spare or CreateFrame("Frame")
  sub.vgEvents, sub.vgHandler = knownEvents(events), fn
  sub.vgPlain = type(sub.RegisterUnitEvent) ~= "function"
  sub:SetScript("OnEvent", onUnitEvent)
  ns.SetUnits(sub, unit1, unit2, unit3)
  return sub
end

-- Blocked actions --------------------------------------------------------------------------
-- The game blocks or refuses a protected call from tainted code with ADDON_ACTION_BLOCKED or
-- ADDON_ACTION_FORBIDDEN, naming the addon and the call. Vanguard's own are kept in ns.blocked
-- ({ text, count }, one per distinct call, at most ns.MAX_ERRORS, oldest dropped), which /vg errors
-- lists, so taint met in the field is on record. Nothing is printed: the game shows its own message,
-- and the module that made the call (key setup, the auction house) says what it means for it.

ns.blocked = {}

-- What /vg errors names each event's entry by.
local REFUSED = { ADDON_ACTION_BLOCKED = "action blocked", ADDON_ACTION_FORBIDDEN = "action forbidden" }

-- The ns.blocked entry for a text, made (and the oldest dropped past ns.MAX_ERRORS) when new.
local function blockedEntry(text)
  for _, e in ipairs(ns.blocked) do
    if e.text == text then return e end
  end
  local e = { text = text, count = 0 }
  ns.blocked[#ns.blocked + 1] = e
  if #ns.blocked > ns.MAX_ERRORS then table.remove(ns.blocked, 1) end
  return e
end

-- Keeps a blocked or refused call when the addon named is Vanguard (a hidden name or call is never read).
local function actionRefused(event, addon, call)
  if ns.IsSecret(addon) or addon ~= ADDON then return end
  local e = blockedEntry(REFUSED[event] .. ": " .. errorText(call or "?"))
  e.count = e.count + 1
end
ns.On("ADDON_ACTION_BLOCKED", actionRefused)
ns.On("ADDON_ACTION_FORBIDDEN", actionRefused)
