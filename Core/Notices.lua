-- One voice: the lane every Vanguard notice goes through (Chat watch's toast, price alerts, a post that fits you, the
-- Town run card, the Instance prep card). One spot on screen you can move (/vg unlock, "Notices"), one notice at a
-- time, the rest waiting their turn (a newer notice for the panel on screen, a toast after a toast, takes its place
-- at once; a waiting one is replaced the same way). Nothing shows in a fight and nothing is dropped because of one: notices wait and
-- come one after another when it ends. Every notice also goes on this session's list (/vg notices, and Notices this
-- session on the General page), which a /reload keeps and a new login starts afresh. One setting, How much Vanguard
-- tells you, picks everything, cards without the sound, or quiet (the list only; a helper's unasked chat line too,
-- ns.Notices.Say). A notice the player asked for (a click, a command) shows whatever the setting says.
--
-- The API (docs/PATTERNS.md, "A notice" and "A line that opens"):
--   ns.Notices.Post(notice): notice = { key, frame, show, args, title, text, link, asked }. frame is the module's own
--     panel (the lane anchors it to its spot); show(unpack(args)) paints it and fades it in (args.n counts them when
--     one is nil), returning true when it showed. key names
--     the notice: a waiting one with the same key is replaced, not added. title and text are the list's words; link
--     ("action:arg", Core/Links.lua) is what the list's Show runs.
--   ns.Notices.Say(line): a helper's unasked chat line, line = { title, text, link }: on the list, and in chat unless
--     the setting is Quiet.
--   ns.Notices.Loud(): whether a notice rings (the setting is Everything).
--   ns.Notices.Anchor(): the lane's spot, a frame a notice's panel hangs from.

local ADDON, ns = ...
local L = ns.L

local N = {}
ns.Notices = N

-- The setting's choices; the most notices waiting at once (the oldest waiting goes, though it stays on the list);
-- the most kept on the session's list.
N.LOUDNESS = { "all", "cards", "quiet" }
N.MOST_WAITING, N.MOST_KEPT = 20, 50
-- The setting's defaults (a profile setting, like a module's).
N.DEFAULTS = { loud = "all" }
-- The lane's spot: its mover keeps Chat watch's toast's key, so a toast you moved stays where you put it; its default
-- spot is below the quest arrow (TOP -150, 44 tall), so a card never lands on it.
N.KEY, N.SPOT, N.WIDTH, N.HEIGHT = "chatwatch", { "TOP", "TOP", 0, -216 }, 300, 44
-- The room left between the quest arrow and a notice that steps under it (an arrow you moved onto the lane's spot).
N.GAP = ns.Theme.SPACE.gap

-- What waits (in order), what shows now, and whether a fight is on (from its first event: inside the game's
-- PLAYER_REGEN_DISABLED handlers the lockdown has not begun, and a card a module hides there must not let the next in).
N.waiting, N.current, N.fighting = {}, nil, false

-- The settings ------------------------------------------------------------------------------

-- The lane's settings in this profile.
function N.Settings()
  return ns.Settings("Notices", N.DEFAULTS)
end

-- Whether a notice rings: only while the setting is Everything.
function N.Loud()
  return N.Settings().loud == "all"
end

-- The session's list ------------------------------------------------------------------------

-- This character's list for the session (VanguardCharDB.notices): { list = { { at, title, text, link } } }, at the
-- wall clock's "21:04".
function N.Session()
  local saved = VanguardCharDB.notices
  if type(saved) ~= "table" or type(saved.list) ~= "table" then saved = { list = {} } end
  VanguardCharDB.notices = saved
  return saved
end

-- The entries kept before the world was entered this load (a login's list starts with them only), until it was.
local early = {}

-- Puts a notice on the list, newest last, keeping the last N.MOST_KEPT.
local function keep(notice)
  local list = N.Session().list
  local at = type(_G.date) == "function" and tostring(_G.date("%H:%M")) or ""
  list[#list + 1] = { at = at, title = notice.title, text = notice.text, link = notice.link }
  if early then early[#early + 1] = list[#list] end
  if #list > N.MOST_KEPT then table.remove(list, 1) end
end

-- Puts a notice on the session's list only (a chat watch alert that only rings, its toast switched off).
---@param notice table
function N.Note(notice)
  keep(notice)
end

-- A helper's chat line nobody asked for (a hint, a heads-up): on the session's list, and in chat unless How much
-- Vanguard tells you is Quiet. line = { title, text, link }: text is the chat line as it prints. A reply to a command
-- or a click is plain ns.Chat, never this.
---@param line table
function N.Say(line)
  keep(line)
  if N.Settings().loud ~= "quiet" then return ns.Chat(line.text) end
  ns.Witness("33.1206")
end

-- A new login (not a reload) starts the session's list afresh, with only what came during this load.
local function onEnteringWorld(_, isLogin)
  if isLogin == true then VanguardCharDB.notices = { list = early or {} } end
  early = nil
end
ns.On("PLAYER_ENTERING_WORLD", onEnteringWorld)

-- The spot -----------------------------------------------------------------------------------

-- The lane's spot: an empty frame you can move, made the first time a notice wants it.
function N.Anchor()
  if N.anchor then return N.anchor end
  N.anchor = CreateFrame("Frame", "Vanguard_Notices", UIParent)
  N.anchor:SetSize(N.WIDTH, N.HEIGHT)
  ns.Mover(N.anchor, N.KEY, L["Notices"], N.SPOT)
  return N.anchor
end
ns.On("PLAYER_LOGIN", function() N.Anchor() end)

-- The quest arrow's panel while it is on screen (it stands at the top centre too, by default just under the lane's
-- spot), else nil.
local function arrowShown()
  local QA = ns.GetModule("QuestArrow")
  local f = QA and QA.frame
  if f and f:IsShown() then return f end
end

-- Whether a panel hung from the lane's spot would cover another frame (both Vanguard's own: plain numbers).
local function covers(frame, other)
  local a = N.Anchor()
  local top, left, right, otherTop = a:GetTop(), a:GetLeft(), a:GetRight(), other:GetTop()
  if not (top and left and right and otherTop) then return false end
  local mid, half = (left + right) / 2, frame:GetWidth() / 2
  local across = mid - half < other:GetRight() and mid + half > other:GetLeft()
  return across and top - frame:GetHeight() < otherTop and top > other:GetBottom()
end

-- Hangs a notice's panel from the lane's spot, centred under its top edge; when it would cover the quest arrow, under
-- the arrow instead, so neither hides the other.
local function place(frame)
  frame:ClearAllPoints()
  local arrow = arrowShown()
  if arrow and covers(frame, arrow) then return frame:SetPoint("TOP", arrow, "BOTTOM", 0, -N.GAP) end
  frame:SetPoint("TOP", N.Anchor(), "TOP")
end

-- The lane ------------------------------------------------------------------------------------

local pump

-- A panel the lane showed was put away: the next notice's turn.
local function hidden(frame)
  if N.current and N.current.frame == frame then N.current = nil end
  pump()
end

-- The panels whose hiding the lane watches.
local watched = setmetatable({}, { __mode = "k" })

-- Watches a panel's hiding once a session (Vanguard's own frames; the hook outlives the notice).
local function watch(frame)
  if watched[frame] then return end
  watched[frame] = true
  frame:HookScript("OnHide", ns.Guard("notice hidden", hidden))
end

-- Test mode's 33.1165: a notice went on screen, which it never does during a fight. True, for present.
local function witnessShown()
  ns.Witness("33.1165", not (N.fighting or ns.InCombat()), "a notice showed during a fight")
  return true
end

-- Shows one notice in the lane's spot; false when it had nothing to show (its module stopped, say).
local function present(notice)
  watch(notice.frame)
  place(notice.frame)
  N.current = notice
  local args = notice.args or {}
  if notice.show(unpack(args, 1, args.n or #args)) then
    place(notice.frame)
    return witnessShown()
  end
  N.current = nil
  return false
end

-- Whether a fight is on: its first event came, or the game's lockdown is up (a reload inside one).
local function fighting()
  return N.fighting or ns.InCombat()
end

-- Shows the next waiting notice while nothing shows and no fight is on; the fight's end tries again.
function pump()
  if N.current or #N.waiting == 0 or fighting() then return end
  if not present(table.remove(N.waiting, 1)) then pump() end
end

-- A fight began: nothing new shows until it ends.
ns.On("PLAYER_REGEN_DISABLED", function() N.fighting = true end)

-- The fight ended: the waiting notices' turn.
ns.On("PLAYER_REGEN_ENABLED", function()
  N.fighting = false
  pump()
end)

-- Whether a notice takes another's place: the same key, or the same panel (a panel shows one notice, the newest).
local function samePlace(a, b)
  return a.key == b.key or a.frame == b.frame
end

-- Takes out every waiting notice in the same place as this one (it shows now instead).
local function drop(notice)
  for i = #N.waiting, 1, -1 do
    if samePlace(N.waiting[i], notice) then table.remove(N.waiting, i) end
  end
end

-- Puts a notice in line: one in the same place that waits is replaced where it stands.
local function queue(notice)
  for i, other in ipairs(N.waiting) do
    if samePlace(other, notice) then N.waiting[i] = notice return end
  end
  N.waiting[#N.waiting + 1] = notice
  if #N.waiting > N.MOST_WAITING then table.remove(N.waiting, 1) end
end

-- Shows a notice at once, over whatever shows, and in place of any copy waiting (in a fight it waits like the rest,
-- for the fight's end).
local function showAsked(notice)
  if fighting() then return queue(notice) end
  drop(notice)
  local before = N.current
  N.current = notice
  if before and before.frame ~= notice.frame then before.frame:Hide() end
  present(notice)
end

-- Whether a notice goes on screen: asked for, or the setting is not quiet (else only the list gets it, and the module
-- that posted it is done with it at once: Modules/LevelUpCard.lua).
---@param notice table
---@return boolean
function N.Shows(notice)
  return notice.asked or N.Settings().loud ~= "quiet"
end

-- A module's notice (see the API at the top): on the list, then in line, shown when its turn comes; one for the panel
-- on screen now replaces it at once (out of a fight). With the setting on quiet only the list gets it, unless the
-- player asked for it.
---@param notice table
function N.Post(notice)
  if not notice.asked then keep(notice) end
  if not N.Shows(notice) then return end
  local replaces = N.current and samePlace(N.current, notice) and not fighting()
  if notice.asked or replaces then return showAsked(notice) end
  queue(notice)
  pump()
end

-- How many notices wait for their turn.
---@return number
function N.Waiting()
  return #N.waiting
end

-- /vg notices and the General page's button: this session's list in chat, newest last, each with its Show link.
function N.Report()
  local list = N.Session().list
  if #list == 0 then return ns.Chat(L["Nothing yet this session."]) end
  ns.Chat(ns.Format(L["This session: {count} notice(s)."], { count = #list }))
  for _, e in ipairs(list) do ns.Chat(ns.Links.Entry(e)) end
  ns.Witness("33.1166")
end

-- The General page's Notices card ------------------------------------------------------------

-- The setting's get and set, and its default.
local function loudness()
  return function() return N.Settings().loud end, function(v) N.Settings().loud = v end, N.DEFAULTS.loud
end

-- The card: how much Vanguard tells you, what the lane does, and this session's list.
local function noticeRows()
  local choices = { { "all", L["Everything"] }, { "cards", L["Cards, no sound"] }, { "quiet", L["Quiet: only the list"] } }
  return {
    { "header", L["Notices"] },
    { "cycle", L["How much Vanguard tells you"], choices, loudness() },
    { "text", L["Cards and alerts show one at a time in one spot (Move frames moves it) and wait for a fight to end."], "note" },
    { "text", L["It covers the hints Vanguard says in chat unasked too: on Quiet they go on the list only."], "note" },
    { "text", L["The list keeps them all, through a /reload too (/vg notices)."], "note" },
    { "button", L["Notices this session"], N.Report },
  }
end

ns.Options.AddRows("general", noticeRows)
