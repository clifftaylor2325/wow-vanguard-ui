-- Lines that open: a Vanguard chat line that names a bare command ("(/vg stock)") or a page ("/vg > Town and gear")
-- makes those words a link, so a click runs the command or opens the page, instead of asking you to type it. The link is an
-- addon hyperlink the game hands back to addons (as Chat extras' web links are); nothing else in the line changes.
-- A link waits for the end of a fight, as typing it would have refused or waited.
--
-- The API (docs/PATTERNS.md, "A notice" and "A line that opens"):
--   ns.Links.Text(target, label): label as a link to target, "run:<command>" or "page:<key>[>row]", or an action
--     registered with ns.Links.Register(action, fn(arg)).
--   ns.Links.Lines(text): text with its "/vg ..." words linked (ns.Chat runs every line through it).
--   ns.Links.Command(text): the first command a text names that a link would run, or nil.
--   ns.Links.Inert(text): another player's words, made so none of their "/vg" words become a link.

local ADDON, ns = ...
local L = ns.L

local T = ns.Theme

local LK = {}
ns.Links = LK

-- The link's prefix: the game hands "addon:" links to addons instead of the item tooltip. The most words a linked
-- command has: one, a bare command ("/vg town"), so a link never carries an argument such as "clear", and more words
-- after "/vg" read as a sentence, not a command.
LK.PREFIX, LK.MOST_WORDS = "addon:Vanguard:go:", 1
-- What may end a linked command: these, then the end of the line or a space.
LK.ENDS = { [")"] = true, ["."] = true, [","] = true, [";"] = true }

-- Action -> fn(arg) for the links' targets.
LK.actions = {}

-- Makes an action a link can name (a module's own: "notice", say).
---@param action string
---@param fn fun(arg: string)
function LK.Register(action, fn)
  LK.actions[action] = fn
end

-- Label as a link to target ("action:arg"), in the accent's text colour.
---@param target string
---@param label string
---@return string
function LK.Text(target, label)
  return "|c" .. T.Hex("accentText") .. "|H" .. LK.PREFIX .. target .. "|h" .. label .. "|h|r"
end

-- The built-in targets ------------------------------------------------------------------------

-- run: the /vg command, as typed.
LK.Register("run", function(rest) SlashCmdList.VANGUARD(rest) end)

-- page: the options window on a page ("town"), and on a row of it when one is named ("town>Craft queue").
LK.Register("page", function(arg)
  local key, row = arg:match("^([^>]+)>?(.*)$")
  ns.Options.Show(key)
  if row ~= "" then ns.Options.JumpTo(row) end
end)

-- Runs a link's target ("run:town"); in a fight it waits for the end and says so.
function LK.Open(target)
  local action, arg = target:match("^(%a+):?(.*)$")
  local fn = action and LK.actions[action]
  if not fn then return end
  if ns.InCombat() then ns.Chat(L["That waits for the end of the fight."]) end
  ns.OutOfCombat(function() fn(arg) end, "link")
  ns.Witness("33.1167")
end

-- A link was clicked (the game's SetItemRef callback): one of ours runs its target.
function LK.OnLink(_, link)
  if type(link) ~= "string" or link:sub(1, #LK.PREFIX) ~= LK.PREFIX then return end
  LK.Open(link:sub(#LK.PREFIX + 1))
end

-- The click callback, once a session, where the client hands addon links back to addons.
do
  local registry = _G.EventRegistry
  if type(registry) == "table" and type(registry.RegisterCallback) == "function" then
    registry:RegisterCallback("SetItemRef", ns.Guard("chat line link click", LK.OnLink), LK)
  end
end

-- Linking a line ------------------------------------------------------------------------------

-- The longest page title the words start with, its key, and the words after it; nil when none does.
local function pageAt(words)
  local best, key
  for _, page in ipairs(ns.Options.PAGES) do
    local title = page.title
    if title and words:sub(1, #title) == title and (not best or #title > #best) then best, key = title, page.key end
  end
  if best then return best, key, words:sub(#best + 1) end
end

-- "/vg > Town and gear > Craft queue" and the words after it, linked: the page, and its row when one follows ">".
local function linkPage(words)
  local title, key, rest = pageAt(words)
  if not title then return nil end
  local row = rest:match("^ > (.+)$")
  local shown = row and (title .. " > " .. row) or title
  return LK.Text("page:" .. key .. (row and (">" .. row) or ""), "/vg > " .. shown) .. (row and "" or rest)
end

-- Whether a run of words after "/vg" is a command a link can run: at most LK.MOST_WORDS words, the first a command.
local function runnable(words)
  local first, count = words:match("^(%l+)"), select(2, words:gsub("%l+", ""))
  return first ~= nil and count <= LK.MOST_WORDS and ns.IsSlashWord(first)
end

-- Whether a command's words end where a link may end: at the line's end, or at LK.ENDS then the end, a space or
-- another of them ("(/vg fix).").
local function endsHere(text, at)
  local c, after = text:sub(at, at), text:sub(at + 1, at + 1)
  return c == "" or (LK.ENDS[c] == true and (after == "" or after == " " or LK.ENDS[after] == true))
end

-- A text with its "/vg command" words linked where they end cleanly.
local function linkCommands(text)
  return (text:gsub("()/vg (%l[%l ]-)()%f[^%l ]", function(_, words, at)
    if not (runnable(words) and endsHere(text, at)) then return nil end
    return LK.Text("run:" .. words, "/vg " .. words)
  end))
end

-- A chat line with its "/vg > Page" and "/vg command" words linked; anything else passes as it is.
---@param text string
---@return string
function LK.Lines(text)
  if type(text) ~= "string" or ns.IsSecret(text) or not text:find("/vg ", 1, true) then return text end
  local paged = text:gsub("/vg > ([^%.,;%)]+)", function(words) return linkPage(words) end)
  return linkCommands(paged)
end

-- The first command a text names that a link would run ("fix" for "... (/vg fix)."), or nil.
---@param text string
---@return string|nil
function LK.Command(text)
  for at, words, stop in text:gmatch("()/vg (%l[%l ]-)()%f[^%l ]") do
    if runnable(words) and endsHere(text, stop) then return words, at end
  end
end

-- Text another player wrote (a chat line a notice quotes), made so ns.Chat links none of its "/vg" words: the space
-- after "/vg" becomes a no-break space.
---@param text string
---@return string
function LK.Inert(text)
  return (tostring(text or ""):gsub("/vg ", "/vg\194\160"))
end

-- A notice from the session's list as a chat line: when, its title and words (never linked: a chat watch alert quotes
-- another player), and Show when it has a link.
---@param e table
---@return string
function LK.Entry(e)
  local line = ns.Format(L["{at} {title}: {text}"], { at = e.at or "", title = LK.Inert(e.title), text = LK.Inert(e.text) })
  if not e.link then return line end
  return line .. "  " .. LK.Text(e.link, L["Show"])
end
