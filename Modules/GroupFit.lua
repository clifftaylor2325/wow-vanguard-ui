-- Group fit, part of the group board (Modules/GroupBoard.lua): each post looking for more is weighed against you. A
-- post fits you when it names a dungeon your level fits (two under its range to its top, as Only dungeons for my
-- level judges) and asks for your role or names none (as Needs my role judges). Your quests for that dungeon are
-- counted from your own quest log: the quests under the log's heading with the dungeon's name. With Posts that fit you
-- first (on by default) the board lists the posts that fit you first, the ones with more of your quests there ahead,
-- each group newest first; a fitting row carries an accent bar along its left edge and its tooltip says why it fits.
-- Chime when a post fits you (off until switched on) plays the alert sound and shows the chat alert's toast for a new
-- fitting post (a click on the toast opens the whisper; in a fight it waits, as the chat alert does). Only what the
-- board already reads and your own level, role and quest log are read: nothing is sent, nothing is fetched.

local ADDON, ns = ...

local L = ns.L

local GB = ns.GetModule("GroupBoard")
-- The board is WoW Forever only: without its module there is nothing to weigh.
if not GB then return end

-- A name as the quest log's heading and the board's dungeon list compare it: lower case, a leading "the " dropped.
local function plainName(name)
  return (ns.Lower(name):gsub("^the ", ""))
end

-- A quest log entry as a plain table, or nil when the client hides it.
local function entry(i)
  return ns.PlainTable(ns.CallIf(C_QuestLog, "GetInfo", i))
end

-- How many quests your log holds under each heading, by the heading's plain name.
function GB.QuestCounts()
  local counts, heading = {}, nil
  for i = 1, ns.PlainNumber((ns.CallIf(C_QuestLog, "GetNumQuestLogEntries"))) or 0 do
    local info = entry(i)
    local title = info and ns.PlainText(info.title)
    if info and ns.IsTrue(info.isHeader) then heading = title and plainName(title) end
    if info and not ns.IsTrue(info.isHeader) and heading then counts[heading] = (counts[heading] or 0) + 1 end
  end
  return counts
end

-- How many of your quests are for a post's dungeon (0 for a post that names none).
function GB.QuestsFor(e, counts)
  if not e.dungeon then return 0 end
  return (counts or GB.QuestCounts())[plainName(e.dungeon.name)] or 0
end

-- Whether a post fits you: a group looking for more for a dungeon your level fits, that asks for your role or none.
function GB.FitsYou(e, level)
  return e.kind == "LFM" and e.dungeon ~= nil and level ~= nil and GB.Fits(e, level) and GB.NeedsMe(e)
end

-- Whether fit a comes before fit b: more of your quests there first, then the newer post.
local function before(a, b)
  if a.quests ~= b.quests then return a.quests > b.quests end
  return a.index < b.index
end

-- The posts that fit you, with their quest counts and places, sorted (before), then the rest in their order.
local function fitFirst(posts, level, counts)
  local fits, rest = {}, {}
  for i, e in ipairs(posts) do
    if GB.FitsYou(e, level) then fits[#fits + 1] = { e = e, quests = GB.QuestsFor(e, counts), index = i } else rest[#rest + 1] = e end
  end
  table.sort(fits, before)
  local out = {}
  for _, f in ipairs(fits) do out[#out + 1] = f.e end
  for _, e in ipairs(rest) do out[#out + 1] = e end
  return out
end

-- The board's order for the posts it shows: with Posts that fit you first, the fitting ones first; else as they came.
function GB.FitOrder(posts)
  if not GB.settings.fitFirst then return posts end
  return fitFirst(posts, GB.Level(), GB.QuestCounts())
end

-- A fitting row's tooltip line: why it fits, with your quests there when you have some; nil for a post that doesn't.
function GB.FitLine(e)
  if not GB.FitsYou(e, GB.Level()) then return nil end
  local quests = GB.QuestsFor(e)
  if quests == 0 then return L["Fits you: your level and your role."] end
  return ns.Format(L["Fits you: your level, your role, and {count} of your quests are there."], { count = quests })
end

-- The dungeon each sender's last fitting post named, and when: a group that posts again rings once.
local chimed = {}

-- Whether the sender's group rang already for this dungeon, posting again within the time posts are kept; the post
-- becomes the sender's latest either way.
local function rangBefore(e)
  local last = chimed[e.sender]
  chimed[e.sender] = { name = e.dungeon.name, time = e.time }
  return last ~= nil and last.name == e.dungeon.name and e.time - last.time < GB.settings.minutes * 60
end

-- A new post (GB.Add): with Chime when a post fits you on, one that fits you rings the chat alert with its line, once
-- per group and dungeon while it keeps posting; a click on the alert opens the whisper, and the session's list of
-- notices offers the board (/vg lfg).
function GB.FitAlert(e)
  if not (GB.settings.fitChime and GB.FitsYou(e, GB.Level())) or rangBefore(e) then return end
  local title = ns.Format(L["A group fits you: {dungeon}"], { dungeon = e.dungeon.name })
  ns.GetModule("ChatWatch").Notify(title, e.text, nil, function() GB.Whisper(e) end, "fit\1" .. tostring(e.sender), "run:lfg")
end
