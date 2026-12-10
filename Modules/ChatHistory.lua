-- Chat history: the lines in your chat windows come back after a /reload or
-- the next login, each in its own tab, in the colour it was. Off until you
-- switch it on. Each window keeps at most 100, 200 or 500 lines and drops
-- lines older than 1 day, 3 days, a week or a month, whichever comes first;
-- they are saved for this character only, never in a profile or its export.
-- Whispers are not kept unless you ask for them. Chat text the game hides
-- from addons (in instances) is never read, so those lines are not kept.

local ADDON, ns = ...
local L = ns.L

local T = ns.Theme

local CHH = ns.Module("ChatHistory", {
  defaults = { on = false, lines = 200, days = 3, whispers = false },
  live = true,
})

-- Choices for the options: lines kept per window, and how many days they are kept.
CHH.LINE_CHOICES = { { 100, L["100 lines"] }, { 200, L["200 lines"] }, { 500, L["500 lines"] } }
CHH.DAY_CHOICES = { { 1, L["1 day"] }, { 3, L["3 days"] }, { 7, L["A week"] }, { 30, L["A month"] } }
-- A longer line is not kept; a window is trimmed once it is this many over its limit.
CHH.MAX_LENGTH, CHH.SLACK = 600, 50
-- Seconds in a day (the days setting counts in these).
CHH.DAY = 86400

-- Saved lines ---------------------------------------------------------------------------------

-- The saved lines of every window (this character's file, window number -> lines), made on first use.
function CHH.Store()
  if type(VanguardCharDB) ~= "table" then return {} end
  if type(VanguardCharDB.chatHistory) ~= "table" then VanguardCharDB.chatHistory = {} end
  return VanguardCharDB.chatHistory
end

-- The lines saved for one window, made on first use.
local function listFor(index)
  local store = CHH.Store()
  if type(store[index]) ~= "table" then store[index] = {} end
  return store[index]
end

-- Now in seconds (0 on a client without the clock call).
local function now()
  return type(time) == "function" and ns.PlainNumber(time()) or 0
end

-- A colour part (0 to 1, plain or not) as 0 to 255.
local function hex(v)
  return math.floor(math.max(0, math.min(1, ns.PlainNumber(v) or 1)) * 255 + 0.5)
end

-- One line as it is saved: when, its colour and its text, "1760000000|ffd100|text".
local function pack(text, r, g, b)
  return string.format("%d|%02x%02x%02x|%s", now(), hex(r), hex(g), hex(b), text)
end

-- A saved line's time, colour (r, g, b) and text, or nil for anything that isn't one.
function CHH.Unpack(line)
  local at, hexText, text = (type(line) == "string" and line or ""):match("^(%d+)|(%x%x%x%x%x%x)|(.*)$")
  if not at then return nil end
  -- The colour part starting at character i of the hex text, 0 to 1.
  local function part(i) return tonumber(hexText:sub(i, i + 1), 16) / 255 end
  return tonumber(at), part(1), part(3), part(5), text
end

-- When a saved line was shown (its leading seconds), or nil for a line that isn't one. Reads only the number, so a
-- trim over a full window makes no copies of the lines' text and colour.
function CHH.When(line)
  return tonumber(type(line) == "string" and line:match("^(%d+)|%x%x%x%x%x%x|") or nil)
end

-- The newest `cap` lines that are not older than `cutoff`, as a new list.
local function kept(list, cutoff, cap)
  local out = {}
  for i = math.max(1, #list - cap + 1), #list do
    local at = CHH.When(list[i])
    if at and at >= cutoff then out[#out + 1] = list[i] end
  end
  return out
end

-- A window's lines to keep: the newest, and none older than the days setting.
local function trimmed(list)
  return kept(list, now() - CHH.settings.days * CHH.DAY, CHH.settings.lines)
end

-- Drops the old and the surplus lines of every window (and a window left empty).
function CHH.Prune()
  local store = CHH.Store()
  for index, list in pairs(store) do
    store[index] = type(list) == "table" and trimmed(list) or nil
    if store[index] and #store[index] == 0 then store[index] = nil end
  end
end

-- Recording -----------------------------------------------------------------------------------

-- True when the text holds a whisper's sender link. Every whisper line the game shows, in or out, carries the chat
-- type there; a mark taken from the whisper event would outlive a line the game sent to a pop-out window only.
local function whisperLine(text)
  return text:find(":WHISPER:", 1, true) ~= nil or text:find(":BN_WHISPER:", 1, true) ~= nil
end

-- Whether a window is left out: the combat log, and the chat filter's Filtered tab (it holds spam, and its window can move).
function CHH.Skipped(index)
  local frame = _G["ChatFrame" .. index]
  if frame ~= nil and frame == _G.COMBATLOG then return true end
  return ns.GetModule("ChatFilter").IsTab(index)
end

-- Whether a line may be saved: plain text of a sane length (not a hidden-line placeholder, whose show link
-- cannot work after a reload), and a whisper only when asked for.
local function keepable(text)
  if ns.IsSecret(text) or type(text) ~= "string" or text == "" or #text > CHH.MAX_LENGTH then return false end
  if text:find("|Hcensoredmessage", 1, true) then return false end
  return CHH.settings.whispers or not whisperLine(text)
end

-- Where a new line goes: its window's saved list, or a separate early list while the world has not been entered
-- (the restore replays the saved list, so a line shown at login would come back twice and date the block as now).
local function targetList(index)
  if CHH.arrived then return listFor(index) end
  CHH.early = CHH.early or {}
  CHH.early[index] = CHH.early[index] or {}
  return CHH.early[index]
end

-- Saves a line a window just showed (nothing while history is off or while old lines are being put back; the
-- hooks that call it are gates, so nothing reaches it while the module is switched off either).
function CHH.Record(index, text, r, g, b)
  if not CHH.settings.on or CHH.restoring or CHH.Skipped(index) or not keepable(text) then return end
  local list = targetList(index)
  list[#list + 1] = pack(text, r, g, b)
  if CHH.arrived and #list > CHH.settings.lines + CHH.SLACK then CHH.Store()[index] = trimmed(list) end
end

-- Follows one chat window's new lines. The hook goes in once a session, through the scope's gate (it can't be taken
-- off, so it does nothing while the module is switched off).
local function watchWindow(index, scope)
  local frame = _G["ChatFrame" .. index]
  if type(frame) ~= "table" or type(hooksecurefunc) ~= "function" then return end
  -- Saves what the window just showed, under its number.
  local function record(_, text, r, g, b) CHH.Record(index, text, r, g, b) end
  scope:Gate("history window " .. index, record, function(gate)
    hooksecurefunc(frame, "AddMessage", ns.Guard("hook AddMessage history", gate))
  end)
end

-- A chat window was closed: its saved lines go with it, or the next tab to take its number would get them back.
function CHH.Forget(frame, fallback)
  frame = fallback or frame
  local index = frame ~= DEFAULT_CHAT_FRAME and type(frame) == "table" and type(frame.GetID) == "function" and ns.PlainNumber(frame:GetID())
  if index then CHH.Store()[index] = nil end
end

-- Follows every permanent chat window (through the scope's gates).
function CHH.Watch(scope)
  for i = 1, NUM_CHAT_WINDOWS or 10 do watchWindow(i, scope) end
end

-- The game closing a chat window, watched from load whether or not the module ever runs (it may be switched off since
-- login), since forgetting a closed window's lines is always right; CHH.Forget reads only this character's store.
-- FCF_Close is the game's own (Blizzard_ChatFrameBase, loaded before any addon).
ns.OnChatWindowClosed("history", CHH.Forget)

-- Restoring -----------------------------------------------------------------------------------

-- A saved time as the weekday and the clock ("Mon 14:32"), or "then" on a client without the call.
local function when(at)
  return type(date) == "function" and date("%a %H:%M", at) or "then"
end

-- A run of em dashes (U+2014, in the addon's font): the rule that brackets the earlier chat, since
-- no texture can go in a chat window.
CHH.RULE = string.rep("\226\128\148", 8)

-- A bracket line: its words between two rules, in the muted colour, so it reads as a divider.
local function rule(text)
  return T.Paint(CHH.RULE .. " " .. text .. " " .. CHH.RULE, "muted")
end

-- Each sender link's line-number field, as a pattern and its zeroed form (0 is what the game writes for a link
-- with no line), and the censored-line report and show links reduced to its text (the show link's rule cleans only history
-- saved before keepable refused such lines). A Battle.net name is a protected string
-- (|K...|k), so its field may hold a bar. A Discord guild line's sender is |Hdiscorduser:account:user:line:...
CHH.NUMBERED = {
  { "(|Hplayer:[^:|]+):%d+:", "%1:0:" },
  { "(|HBNplayer:[^:]*:[^:|]*):%d+:", "%1:0:" },
  { "(|Hdiscorduser:[^:|]*:[^:|]*):%d+:", "%1:0:" },
  { "|Hreportcensoredmessage:[^|]*|h(.-)|h", "%1" },
  { "|Hcensoredmessage[^:|]*:[^|]*|h(.-)|h", "%1" },
}

-- A saved line with the earlier session's chat line numbers zeroed (CHH.NUMBERED): a stale number names someone
-- else's line now, and the game would report that line's sender.
function CHH.Unnumbered(text)
  for _, link in ipairs(CHH.NUMBERED) do text = text:gsub(link[1], link[2]) end
  return text
end

-- Puts one window's saved lines back, between a rule that says when they are from and a closing rule.
local function restoreWindow(index, list)
  local frame = _G["ChatFrame" .. index]
  if type(frame) ~= "table" or type(frame.AddMessage) ~= "function" or #list == 0 or CHH.Skipped(index) then return end
  local newest = CHH.Unpack(list[#list])
  local words = #list == 1 and L["Chat from your last session (1 line, until {time})"] or L["Chat from your last session ({count} lines, until {time})"]
  frame:AddMessage(rule(ns.Format(words, { count = #list, time = when(newest) })))
  for _, line in ipairs(list) do
    local _, r, g, b, text = CHH.Unpack(line)
    frame:AddMessage(CHH.Unnumbered(text), r, g, b)
  end
  frame:AddMessage(rule(L["End of the earlier chat"]))
end

-- Puts every window's saved lines back (old ones are dropped first).
function CHH.Restore()
  CHH.Prune()
  CHH.restoring = true
  for index, list in pairs(CHH.Store()) do ns.Try("restore chat window", restoreWindow, index, list) end
  CHH.restoring = false
end

-- Commands ------------------------------------------------------------------------------------

-- How many lines are saved, in how many windows (an entry that is not a list, from a damaged save, is not counted:
-- with history off nothing prunes it before logout).
function CHH.Counts()
  local lines, windows = 0, 0
  for _, list in pairs(CHH.Store()) do
    if type(list) == "table" then lines, windows = lines + #list, windows + 1 end
  end
  return lines, windows
end

-- Forgets every saved line; says so (the answer Yes to CHH.AskClear).
function CHH.Clear()
  if type(VanguardCharDB) == "table" then VanguardCharDB.chatHistory = {} end
  ns.Chat(L["Saved chat history cleared."])
end

-- /vg history clear and Clear saved chat: asks first (a "danger" question: it can't be undone), then forgets it all.
function CHH.AskClear()
  local lines, windows = CHH.Counts()
  local question = ns.Format(L["Forget all saved chat lines (lines: {lines}, windows: {windows})? This can't be undone."], { lines = lines, windows = windows })
  ns.Ask(question, L["Clear"], CHH.Clear, nil, "danger")
end

-- The status line by whether history is on, then whether whispers are kept: whole sentences to translate.
local STATUS = {
  [true] = {
    [true] = L["Chat history is on: up to {lines} lines per window for {days} days; whispers are kept."],
    [false] = L["Chat history is on: up to {lines} lines per window for {days} days; whispers are not kept."],
  },
  [false] = {
    [true] = L["Chat history is off: up to {lines} lines per window for {days} days; whispers are kept."],
    [false] = L["Chat history is off: up to {lines} lines per window for {days} days; whispers are not kept."],
  },
}

-- The same sentences for the one-day choice, so the line never says "1 days".
local STATUS_ONE_DAY = {
  [true] = {
    [true] = L["Chat history is on: up to {lines} lines per window for 1 day; whispers are kept."],
    [false] = L["Chat history is on: up to {lines} lines per window for 1 day; whispers are not kept."],
  },
  [false] = {
    [true] = L["Chat history is off: up to {lines} lines per window for 1 day; whispers are kept."],
    [false] = L["Chat history is off: up to {lines} lines per window for 1 day; whispers are not kept."],
  },
}

-- Prints whether history is on, its limits, whether whispers are kept and what is saved.
local function status()
  local s, lines, windows = ns.Settings("ChatHistory", CHH.defaults), CHH.Counts()
  local sentences = s.days == 1 and STATUS_ONE_DAY or STATUS
  ns.Chat(ns.Format(sentences[s.on == true][s.whispers == true], { lines = s.lines, days = s.days }))
  ns.Chat(ns.Format(L["Saved chat lines: {lines}, in windows: {windows}."], { lines = lines, windows = windows }))
end

-- /vg history [on | off | whispers | nowhispers | clear], the word in any case.
function CHH.Command(rest)
  local verb, s = (rest or ""):match("^(%S*)"):lower(), ns.Settings("ChatHistory", CHH.defaults)
  if verb == "on" or verb == "off" then s.on = verb == "on" return ns.Chat(s.on and L["Chat history on. Your chat comes back after a reload or the next login."] or L["Chat history off. What is saved stays until it ages out or you clear it."]) end
  if verb == "whispers" or verb == "nowhispers" then s.whispers = verb == "whispers" return ns.Chat(s.whispers and L["Whispers are kept too."] or L["New whispers are not kept. Whispers already saved stay until they age out or you clear them."]) end
  if verb == "clear" then return CHH.AskClear() end
  if verb == "" then return status() end
  ns.Chat(L["Usage: /vg history [on | off | whispers | nowhispers | clear]"])
end

-- Logout: the old and surplus lines go before the file is written.
function CHH.Logout()
  if CHH.settings then CHH.Prune() end
end

-- Module entry point (Core/Modules.lua). Switched off, its gates go quiet and nothing more is saved, so it has no
-- Disable. Switched on after the world was entered, the windows already show this session, so nothing is put back.
function CHH.Enable(settings, scope)
  CHH.settings = settings
  CHH.arrived = CHH.arrived or ns.ModulesBuilt() or nil
  CHH.Watch(scope)
  scope:On("PLAYER_ENTERING_WORLD", CHH.Arrived)
  scope:On("PLAYER_LOGOUT", CHH.Logout)
end

-- The first time the world is entered (the game has set its chat windows up by then): the saved lines come back,
-- but only after a login or a reload: a module started later in the session meets a zone change, which must not
-- replay last session's chat into this one.
function CHH.Arrived(_, isInitialLogin, isReloadingUi)
  if CHH.arrived then return end
  CHH.arrived = true
  local fresh = isInitialLogin == true or isReloadingUi == true
  if CHH.settings.on and fresh then CHH.Restore() end
  CHH.KeepEarly()
end

-- Adds the lines shown before the world was entered after the restored ones, so the next session gets them once.
function CHH.KeepEarly()
  for index, early in pairs(CHH.early or {}) do
    local list = listFor(index)
    for _, line in ipairs(early) do list[#list + 1] = line end
    CHH.Store()[index] = trimmed(list)
  end
  CHH.early = nil
end
