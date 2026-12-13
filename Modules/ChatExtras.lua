-- Chat extras:
--   * web addresses in chat (and in the guild message of the day) become links in the accent
--     color, "discord.gg/abc" too; clicking one opens a box with the address selected, ready to
--     copy (Ctrl+C);
--   * a small Copy button in the main chat window's tab bar (and /vg copy) opens
--     the recent chat of the tab you are looking at as plain text, at its newest line, ready to copy;
--   * short channel names (on by default): "[2. Trade - City]" shows as "[2]", "[Guild]" as
--     "[G]", beside the channel's colour; a profile that turned it off keeps that;
--   * the mouse wheel moves four lines a tick (the game's three and one more), and
--     Ctrl + wheel jumps to the top or the bottom of a chat window;
--   * the game's own timestamp and class-colored name settings, offered in /vg.
-- Chat text the game hides from addons (in instances) is never read or
-- changed: those lines pass through as they are and are left out of the copy.

local ADDON, ns = ...
local L = ns.L

local T = ns.Theme

local CX = ns.Module("ChatExtras", { defaults = { links = true, copy = true, shortChannels = true, ctrlScroll = true }, live = true })

-- The chat message events whose text may hold a web address.
CX.EVENTS = {
  "CHAT_MSG_SAY", "CHAT_MSG_YELL", "CHAT_MSG_GUILD", "CHAT_MSG_OFFICER", "CHAT_MSG_PARTY", "CHAT_MSG_PARTY_LEADER",
  "CHAT_MSG_RAID", "CHAT_MSG_RAID_LEADER", "CHAT_MSG_INSTANCE_CHAT", "CHAT_MSG_INSTANCE_CHAT_LEADER",
  "CHAT_MSG_WHISPER", "CHAT_MSG_WHISPER_INFORM", "CHAT_MSG_BN_WHISPER", "CHAT_MSG_BN_WHISPER_INFORM", "CHAT_MSG_CHANNEL",
}
-- Web addresses: http(s):// or www. at the start of a word or right after an opening bracket or quote (the German
-- guild message of the day is quoted), up to a space or an escape code, with a letter or digit after the prefix
-- ("http://." is no address). The frontier also matches at the start of the text, where "%f[%S]" cannot (Lua reads
-- the character before it as "\0"); the bracket or quote stays outside the link.
CX.PATTERNS = { "%f[^%s%z%(\"']https?://%w[^%s|]*", "%f[^%s%z%(\"']www%.%w[^%s|]*" }
-- The web endings a bare address ("discord.gg/abc", "site.com") must have to become a link.
CX.TLDS = { com = true, net = true, org = true, gg = true, tv = true, io = true, eu = true }
CX.COPY_LINES = 100
-- The link's prefix: the game hands "addon:" links to addons instead of the item tooltip.
local PREFIX = "addon:Vanguard:url:"

-- Links -----------------------------------------------------------------------------------

-- The accent's text variant as a chat color code.
local function accentCode()
  return "|c" .. T.Hex("accentText")
end

-- The punctuation after an address that is left out of its link: "site.com/x." links "site.com/x", and a closing
-- quote stays outside too (the guild message of the day is quoted).
local TRAIL = "[%.,!%?;:%)\"']+$"

-- An address as a clickable link in the accent color, with the punctuation after it (TRAIL) left outside.
local function linkText(url, color)
  local bare = url:gsub(TRAIL, "")
  return color .. "|H" .. PREFIX .. bare .. "|h[" .. bare .. "]|h|r" .. url:sub(#bare + 1)
end

-- The address at the start of a bare word ("discord.gg/abc," -> "discord.gg/abc,"), or nil: a host ending in
-- one of CX.TLDS, then an optional path. A word holding a bracket or an escape (a link made already) is never one.
function CX.BareAddress(word)
  local host = not word:find("[%[%]|]") and word:match("^[%w%-%.]+")
  if not host then return nil end
  host = host:gsub("%.+$", "")
  local ending = host:match("%w%.(%a+)$")
  if not (ending and CX.TLDS[ending:lower()]) then return nil end
  return host .. (word:sub(#host + 1):match("^/[^%s]*") or "")
end

-- A word with its bare address made a link (an opening bracket or quote before it, and the rest of the word, a
-- comma say, after it, kept outside), or the word as it was.
local function linkBare(word, color)
  local lead = word:match("^[%(\"']*")
  local url = CX.BareAddress(word:sub(#lead + 1))
  if not url then return word end
  return lead .. linkText(url, color) .. word:sub(#lead + #url + 1)
end

-- Whether a piece of chat holds a word with one of CX.TLDS as its ending ("site.com", "discord.gg/abc"):
-- only then is it read word by word.
local function hasEnding(text)
  for ending in text:gmatch("%.(%a+)") do
    if CX.TLDS[ending:lower()] then return true end
  end
  return false
end

-- A piece of chat outside any link, with its addresses linked: http(s):// and www. words, then bare addresses.
local function linkPiece(text, color)
  for _, pattern in ipairs(CX.PATTERNS) do
    text = text:gsub(pattern, function(url) return linkText(url, color) end)
  end
  if not hasEnding(text) then return text end
  return (text:gsub("%S+", function(word) return linkBare(word, color) end))
end

-- A line with fn applied to the text between its links ("|H...|h[name]|h"), the links themselves kept as they
-- are, so a dotted word in an item's or a quest's name is never made a link inside the link.
local function outsideLinks(text, fn)
  local out, at = {}, 1
  for first, last in function() return text:find("|H.-|h.-|h", at) end do
    out[#out + 1] = fn(text:sub(at, first - 1)) .. text:sub(first, last)
    at = last + 1
  end
  out[#out + 1] = fn(text:sub(at))
  return table.concat(out)
end

-- Whether a line may hold an address: "://", or a letter, a dot and two letters ("www.", "site.com").
local function mayLink(text)
  return text:find("://", 1, true) or text:find("%w%.%a%a")
end

-- A message with each web address made a clickable accent link (hidden text is returned as is). Only a line that
-- may hold one (mayLink) is read, and only between its links.
function CX.LinkURLs(text)
  if ns.IsSecret(text) or type(text) ~= "string" or not mayLink(text) then return text end
  local color = accentCode()
  return outsideLinks(text, function(piece) return linkPiece(piece, color) end)
end

-- Chat filter: hands the game the message with its addresses linked (or unchanged; links off
-- leaves every line as it is, so the switch applies at once).
-- Hidden or missing text passes before anything reads it (comparing it could raise inside the game's chat handler).
function CX.Filter(_, _, text, ...)
  if not CX.settings.links or ns.Restricted("Chat") then return false end
  if ns.IsSecret(text) or type(text) ~= "string" then return false end
  local linked = CX.LinkURLs(text)
  if linked ~= text then return false, linked, ... end
  return false
end

-- A link was clicked: an address of ours opens in the copy box.
function CX.OnLink(_, link)
  if type(link) ~= "string" or link:sub(1, #PREFIX) ~= PREFIX then return end
  ns.ShowText(L["Copy the address (Ctrl+C)"], link:sub(#PREFIX + 1))
end

-- Links addresses in chat, where the game hands addon links back to addons. The filter and the click callback go in
-- once a session through the scope's gates: the game keeps them, and they pass every line through while the module
-- is switched off.
local function watchLinks(scope)
  local registry = _G.EventRegistry
  if type(registry) ~= "table" or type(registry.RegisterCallback) ~= "function" then return end
  scope:Gate("chat filter links", ns.GuardResult("chat filter links", CX.Filter, false), function(gate)
    if ns.AddChatFilters(CX.EVENTS, gate) then registry:RegisterCallback("SetItemRef", ns.Guard("chat link click", CX.OnLink), CX) end
  end)
end

-- Copy ------------------------------------------------------------------------------------

-- A chat line as plain text: colors, links and icons stripped down to their words.
function CX.Plain(text)
  text = text:gsub("|c%x%x%x%x%x%x%x%x", ""):gsub("|r", "")
  text = text:gsub("|H.-|h(.-)|h", "%1"):gsub("|T.-|t", ""):gsub("|A.-|a", "")
  return text
end

-- A line as plain lower-case text for matching: colour and link codes and brackets gone, so "wts devilsaur"
-- finds "WTS [Devilsaur Leggings]" sent as an item link. The chat filter and chat watch match on it.
function CX.Matchable(text)
  local s = text:find("|", 1, true) and text:gsub("|c%x%x%x%x%x%x%x%x", ""):gsub("|H.-|h", ""):gsub("|[hr]", "") or text
  return ns.Lower((s:gsub("[%[%]]", "")))
end

-- Drops every entry that is no text from a saved word list (an older save or an import may hold numbers or tables),
-- so the callers that lower-case each entry never meet one; returns the list. The broken entry is gone from the save.
---@param list table
---@return table list
function CX.TextOnly(list)
  for i = #list, 1, -1 do
    if type(list[i]) ~= "string" then table.remove(list, i) end
  end
  return list
end

-- Removes the first entry of list equal to value in any case; true when one was removed.
function CX.RemoveValue(list, value)
  for i, entry in ipairs(list) do
    if ns.Lower(entry) == ns.Lower(value) then
      table.remove(list, i)
      return true
    end
  end
  return false
end

-- Text with Lua's pattern characters escaped, so a pattern made from it finds it as it is.
---@param text string
---@return string
function CX.Escape(text)
  return (text:gsub("[%^%$%(%)%%%.%[%]%*%+%-%?]", "%%%0"))
end

-- Notes in `hit` every byte of `lower` that is part of a match of pattern (one that never matches
-- empty text).
local function markHits(lower, pattern, hit)
  local from = 1
  while true do
    local s, e = lower:find(pattern, from)
    if not s then return end
    for i = s, e do hit[i] = true end
    from = e + 1
  end
end

-- The text with each run of hit bytes painted in the accent's text colour.
local function paintHits(text, hit)
  local out, i = {}, 1
  while i <= #text do
    local j = i
    while j < #text and (hit[j + 1] == true) == (hit[i] == true) do j = j + 1 end
    out[#out + 1] = hit[i] and T.Paint(text:sub(i, j), "accentText") or text:sub(i, j)
    i = j + 1
  end
  return table.concat(out)
end

-- A lower-case line with each Latin-1 mark (guillemets, the no-break space) and each general punctuation character
-- (dashes, curly and low quotes, bullets, the ellipsis, thin spaces) keeping its own last byte and followed by a byte
-- outside the letter range (\1 after a two-byte mark, \2\2 after a three-byte one), so a word of two-byte letters next
-- to one still has a word start for the pattern's frontier. The length is kept, so every offset still fits the shown
-- text, and no two different marks come out equal (a phrase's sign never matches another sign).
---@param lower string
---@return string
function CX.Unmarked(lower)
  if not lower:find("[\194\226]") then return lower end
  return (lower:gsub("\194([\128-\191])", "%1\1"):gsub("\226\128([\128-\191])", "%1\2\2"))
end

-- A plain line (CX.Plain's: no codes left in it) with every match of the patterns (lower-case, none
-- matching empty text: CX.Escape a plain word) in the accent's text colour, for Find in chat and Chat
-- watch's toast. Only lines read as plain text get here: a hidden (secret) line was left out before. The patterns
-- are matched against `lower`, the same line lower-cased (and possibly CX.Unmarked), the same length as `text`.
---@param text string
---@param lower string
---@param patterns string[]
---@return string
function CX.MarkedIn(text, lower, patterns)
  local hit = {}
  for _, pattern in ipairs(patterns) do markHits(lower, pattern, hit) end
  return paintHits(text, hit)
end

-- The same, matching on the line lower-cased (Find in chat).
---@param text string
---@param patterns string[]
---@return string
function CX.Marked(text, patterns)
  return CX.MarkedIn(text, ns.Lower(text), patterns)
end

-- A chat window's last lines as plain text (lines the game hides are left out).
function CX.RecentText(frame)
  local lines, count = {}, ns.PlainNumber(frame:GetNumMessages()) or 0
  for i = math.max(1, count - CX.COPY_LINES + 1), count do
    local text = frame:GetMessageInfo(i)
    if type(text) == "string" and not ns.IsSecret(text) then lines[#lines + 1] = CX.Plain(text) end
  end
  return table.concat(lines, "\n")
end

-- True when frame is a chat window (one that can read its own lines back).
local function isChatWindow(frame)
  return type(frame) == "table" and type(frame.GetNumMessages) == "function"
end

-- The chat window you are looking at (the shown tab), or the main one.
local function shownWindow()
  local frame = _G.SELECTED_CHAT_FRAME
  if isChatWindow(frame) then return frame end
  return _G.ChatFrame1
end

-- The copy box's title, naming the tab ("Copy Trade (Ctrl+C)"), or "Copy chat" when the game gives no plain name.
local function copyTitle(frame)
  local name = type(frame.GetID) == "function" and type(GetChatWindowInfo) == "function" and GetChatWindowInfo(frame:GetID())
  if ns.IsSecret(name) or type(name) ~= "string" or name == "" then return L["Copy chat (Ctrl+C)"] end
  return ns.Format(L["Copy {tab} (Ctrl+C)"], { tab = name })
end

-- Opens the recent chat of the shown tab in the copy box, at its newest line.
function CX.ShowCopy()
  local frame = shownWindow()
  if not isChatWindow(frame) then return ns.Chat(L["This client can't read the chat back."]) end
  ns.ShowTextAtEnd(copyTitle(frame), CX.RecentText(frame))
end

-- A small Copy button in the main chat window's tab bar, at its right end (nil when the window can't read back).
local function addCopyButton()
  local frame = _G.ChatFrame1
  if not isChatWindow(frame) then return nil end
  return ns.GetModule("Chat").AddBarButton(frame, "Copy", "click copy chat", CX.ShowCopy)
end

-- Shows or hides the Copy button as its switch is set (made now when it was off at login), at once
-- (Modules/Chat.lua CH.ApplyBarButton).
function CX.ApplyCopy()
  CX.copyButton = ns.GetModule("Chat").ApplyBarButton(CX.copyButton, CX.settings.copy == true, addCopyButton)
end

-- Short channel names ---------------------------------------------------------------------

-- A channel's short name: its number when it has one ("2. Trade - City" -> "2"), else the
-- capitals of its name ("Guild" -> "G", "Raid Leader" -> "RL"); a name with no capital letters
-- keeps its first letter.
function CX.ShortName(label)
  local number = label:match("^(%d+)%.")
  if number then return number end
  local name = label:gsub("^%d+%.%s*", ""):gsub("%s+%-%s+.*$", "")
  local caps = name:gsub("[^%u]", "")
  return caps ~= "" and caps or name:match("^[\1-\127\194-\244][\128-\191]*") or name
end

-- A chat line with each channel tag shortened ("|Hchannel:...|h[2. Trade - City]|h"
-- -> "...|h[2]|h"), the link kept so clicking the tag still opens the channel.
-- Text the game hides from addons is returned as it is.
function CX.ShortChannels(text)
  if ns.IsSecret(text) or type(text) ~= "string" then return text end
  return (text:gsub("(|Hchannel:[^|]+|h)%[([^%]]+)%](|h)", function(link, label, close) return link .. "[" .. CX.ShortName(label) .. "]" .. close end))
end

-- The game's guild message of the day words ("Guild Message of the Day: "), or nil. Some clients number the
-- value ("%1$s" in German).
local function motdStart()
  return type(GUILD_MOTD_TEMPLATE) == "string" and GUILD_MOTD_TEMPLATE:match("^(.-)%%%d?%$?s") or nil
end

-- The guild message of the day line with its addresses linked (no chat filter sees it: the game adds it to the
-- window itself; a timestamp may come before its words); any other line as it is, and every line while chat is
-- restricted, as the link filter does.
function CX.LinkMotd(text)
  local words = CX.settings.links and motdStart()
  if not (words and words ~= "" and text:find(words, 1, true)) or ns.Restricted("Chat") then return text end
  return CX.LinkURLs(text)
end

-- A line as Vanguard shows it: its channel tags short (switched on), and the guild message of the day linked.
-- A line as it is while the module is off.
function CX.Rewrite(text)
  if not (CX.scope and CX.scope:Running()) then return text end
  if CX.settings.shortChannels then text = CX.ShortChannels(text) end
  return CX.LinkMotd(text)
end

-- The line rewriteAdded is swapping in, while the game's TransformMessages walks the window's lines: { from, to }.
-- One table and the two functions below serve every line, so busy Trade chat makes no closures per line.
CX.swap = {}

-- Whether a window line is the one being rewritten. Hidden text is never compared.
function CX.IsSwapped(message)
  return not ns.IsSecret(message) and message == CX.swap.from
end

-- The rewritten line in place of the one found; its colour and the rest are kept.
function CX.Swapped(_, ...)
  return CX.swap.to, ...
end

-- The line a window just added, rewritten (CX.Rewrite): the game's own TransformMessages swaps it in
-- (no addon code runs inside the game's chat handler). Hidden text is never read.
local function rewriteAdded(frame, text)
  if not (CX.settings.shortChannels or CX.settings.links) or ns.IsSecret(text) or type(text) ~= "string" then return end
  local shown = CX.Rewrite(text)
  if shown == text then return end
  CX.swap.from, CX.swap.to = text, shown
  frame:TransformMessages(CX.IsSwapped, CX.Swapped)
  CX.swap.from, CX.swap.to = nil, nil
end

-- How many lines a wheel tick moves in all, and how many of them the game's own handler moves
-- (ScrollUtil's ScrollByAmount(delta * 3), whatever the modifiers): the rest are added here.
CX.WHEEL_LINES, CX.GAME_WHEEL_LINES = 4, 3

-- Ctrl + wheel: the top of the window (wheel up) or the bottom (wheel down).
local function jump(frame, delta)
  if delta > 0 then frame:ScrollToTop() else frame:ScrollToBottom() end
end

-- The wheel, after the game's own scroll (its three lines; it reads no modifiers): Ctrl (switched on) then jumps
-- to the end, and any other tick gets the lines that make it CX.WHEEL_LINES in all.
local function wheel(frame, delta)
  if IsControlKeyDown() and CX.settings.ctrlScroll then return jump(frame, delta) end
  local step = delta > 0 and frame.ScrollUp or frame.ScrollDown
  for _ = CX.GAME_WHEEL_LINES + 1, CX.WHEEL_LINES do step(frame) end
end

-- Follows a chat window's new lines and wheel. Both hooks go in once per window a session, through the scope's gates
-- (a hook can't be taken off, so each does nothing while the module is switched off).
local function watchWindow(frame, scope)
  if type(frame) ~= "table" then return end
  local id = tostring(frame)
  if type(frame.TransformMessages) == "function" and type(hooksecurefunc) == "function" then
    scope:Gate("rewrite " .. id, rewriteAdded, function(gate) hooksecurefunc(frame, "AddMessage", ns.Guard("hook AddMessage", gate)) end)
  end
  scope:Gate("wheel " .. id, wheel, function(gate) frame:HookScript("OnMouseWheel", ns.Guard("chat wheel", gate)) end)
end

-- Follows every chat window, the temporary ones (whispers) too.
function CX.WatchWindows(scope)
  for i = 1, NUM_CHAT_WINDOWS or 10 do watchWindow(_G["ChatFrame" .. i], scope) end
  for _, name in ipairs(CHAT_FRAMES or {}) do watchWindow(_G[name], scope) end
end

-- The game's chat settings ------------------------------------------------------------------

-- The client's CVar function by name (C_CVar's, or the old global), or nil.
local function cvarCall(name)
  local fn = C_CVar and C_CVar[name] or _G[name]
  return type(fn) == "function" and fn or nil
end

-- get/set for one of the game's own chat settings (a CVar), read and written
-- straight through so the game's options and Vanguard's agree; read(value)
-- turns the stored value into a choice. A failing call is ignored.
function CX.CVarSetting(name, read)
  return function() local get = cvarCall("GetCVar") return read(get and get(name)) end,
    function(v) local set = cvarCall("SetCVar") if set then pcall(set, name, v) end end
end

-- The game's timestamp formats as choices, each shown as the time it would print.
local TIMESTAMP_FORMATS = { "HHMM_24HR", "HHMMSS_24HR", "HHMM", "HHMMSS", "HHMM_AMPM", "HHMMSS_AMPM" }
-- 15:27:32 on 15 Dec 2010, the sample the game's own options show.
local SAMPLE = { year = 2010, month = 12, day = 15, hour = 15, min = 27, sec = 32 }

-- How a timestamp format prints the sample time (the game's own formatter), or the format itself.
local function sampleText(format)
  if type(TimeUtil) ~= "table" or type(TimeUtil.BetterDate) ~= "function" or type(time) ~= "function" then return format end
  return TimeUtil.BetterDate(format, time(SAMPLE))
end

-- The choices for the game's chat timestamps: off, then each format this client has.
function CX.TimestampChoices()
  local out = { { "none", L["Off"] } }
  for _, key in ipairs(TIMESTAMP_FORMATS) do
    local format = _G["TIMESTAMP_FORMAT_" .. key]
    if type(format) == "string" then out[#out + 1] = { format, sampleText(format) } end
  end
  return out
end

-- The module switched off (Core/Modules.lua): the Copy button goes from the tab bar (its filter, hooks and handlers
-- go with the scope); the bar's other tiles close up over it.
function CX.Disable()
  if CX.copyButton then ns.GetModule("Chat").ApplyBarButton(CX.copyButton, false, addCopyButton) end
end

-- Hooks a temporary chat window's creation to follow it too (through a gate: once a session, inert while off).
local function watchTemporary(scope)
  if type(hooksecurefunc) ~= "function" or type(FCF_OpenTemporaryWindow) ~= "function" then return end
  -- Follows the windows again, the new one among them.
  local function follow() CX.WatchWindows(scope) end
  scope:Gate("temporary window", follow, function(gate) hooksecurefunc("FCF_OpenTemporaryWindow", ns.Guard("hook FCF_OpenTemporaryWindow", gate)) end)
end

-- Module entry point (Core/Modules.lua): everything goes through the scope; the Copy button is made once and
-- shown or hidden by its switch.
function CX.Enable(settings, scope)
  CX.settings, CX.scope = settings, scope
  watchLinks(scope)
  CX.ApplyCopy()
  CX.WatchWindows(scope)
  watchTemporary(scope)
end
