-- Paste a plan's steps (Modules/Plan.lua): reading a plain line into a step, and asking the game whether it is done.
-- A line starts with what to do and the rest says what to:
--   go to Elwynn Forest 42.1 65.9        a spot (a zone by name, or the map you're on); done within PST.NEAR yards
--   take Wolves Across the Border [33]    a quest by its name, [id] or both; done once it is in your quest log
--   do 33 · hand in 33                    done when its objectives are, and once it is turned in
--   reach level 12                        done at that level
--   stock 20 Refreshing Spring Water      done with that many in your bags
-- Any other line is a step you tick by hand (train, sell, set your hearthstone), and so is one whose quest, level or
-- spot can't be read. " at <zone> <x> <y>" on the end of a step gives it a spot for the arrow. List marks, numbers
-- and notes after " #" are dropped, so an assistant's list pastes as it is. Nothing is guessed: a quest by name is
-- the one in your log with that name (any case), and a step the game can't check says so on the card.

local ADDON, ns = ...

local PST = {}
ns.PlanSteps = PST

-- How near a spot (yards) counts as there, and how near (a share of the map) when the client gives no map size.
PST.NEAR, PST.NEAR_SHARE = 25, 0.02

-- The words each kind of step starts with, matched in this order (so "get to level" is a level, not a take).
PST.VERBS = {
  { "go", { "go to", "run to", "walk to", "fly to", "travel to", "head to", "go" } },
  { "handin", { "hand in", "turn in", "deliver" } },
  { "level", { "reach level", "get to level", "level up to", "level" } },
  { "take", { "pick up", "take", "accept", "get" } },
  { "finish", { "complete", "finish", "do" } },
  { "stock", { "stock up on", "stock", "buy" } },
}

-- Reading a line -------------------------------------------------------------------------------------------------

-- The kind of step a line starts with and the rest of it, or nil when it starts with none of the words.
function PST.Verb(line)
  local lower = line:lower()
  for _, kind in ipairs(PST.VERBS) do
    for _, verb in ipairs(kind[2]) do
      if lower:sub(1, #verb) == verb and (#lower == #verb or lower:sub(#verb + 1, #verb + 1) == " ") then return kind[1], line:sub(#verb + 2) end
    end
  end
end

-- The text after a leading "the quest" or "quest", in any case.
local function afterQuestWord(text)
  local low = text:lower()
  return text:sub(low:match("^the%s+quest%s+()") or low:match("^quest%s+()") or 1)
end

-- A quest named in a step: { id, name } from "33", "[33]", "#33", "Wolves Across the Border (33)" or a name.
function PST.Quest(text)
  local s = afterQuestWord(text)
  local name, id = s:match("^(.-)%s*[%[%(]#?(%d+)[%]%)]%s*$")
  if id then return { id = tonumber(id), name = name ~= "" and name or nil } end
  id = s:match("^#?(%d+)$")
  if id then return { id = tonumber(id) } end
  if s ~= "" then return { name = s } end
end

-- A spot from "<zone> <x> <y> [title]" (Waypoints' own reading), or nil when it holds none.
function PST.Spot(text)
  local map, x, y, title = ns.GetModule("Waypoints").Parse(text)
  if map then return { map = map, x = x, y = y, title = title ~= "" and title or nil } end
end

-- A step's words split from a spot at its end (" at <zone> <x> <y>", the last " at ", so a quest called "Trouble at
-- the Docks" keeps its name): the words, and the spot or nil.
local function spotAtEnd(rest)
  local words, place = rest:match("^(.*)%s+[Aa][Tt]%s+(.-%d.-)$")
  local spot = place and PST.Spot(place)
  if spot then return words, spot end
  return rest, nil
end

-- What "20 Refreshing Spring Water" or "Refreshing Spring Water x20" stocks: a count and the item (a name or an id).
function PST.Stock(text)
  local n, item = text:match("^(%d+)%s*x?%s+(.+)$")
  if not n then item, n = text:match("^(.-)%s+x?(%d+)$") end
  if not (n and item) then return nil end
  item = item:gsub("^%[", ""):gsub("%]$", "")
  return tonumber(n), tonumber(item) or item
end

-- Fills a go step: its spot (one given with "at" stays); false when the rest names none.
local function readGo(step, rest)
  step.spot = step.spot or PST.Spot(rest)
  return step.spot ~= nil
end

-- Fills a level step: the level, a whole number.
local function readLevel(step, rest)
  step.level = tonumber(rest:match("^%s*(%d+)%s*$"))
  return step.level ~= nil
end

-- Fills a stock step: how many of which item.
local function readStock(step, rest)
  step.count, step.item = PST.Stock(rest)
  return step.count ~= nil
end

-- Fills a quest step from the rest of its line.
local function readQuest(step, rest)
  step.quest = PST.Quest(rest)
  return step.quest ~= nil
end

-- Fills a step of its kind from the rest of its line; false leaves it a step to tick by hand.
local READ = { go = readGo, level = readLevel, stock = readStock, take = readQuest, finish = readQuest, handin = readQuest }

-- A line as a step: { text, kind, and what it needs (spot, quest, level, count and item) }; kind "tick" for a step
-- ticked by hand.
function PST.Read(line)
  local kind, rest = PST.Verb(line)
  local words, spot = spotAtEnd(rest or line)
  local step = { text = line, kind = "tick", spot = spot }
  if kind and READ[kind](step, kind == "go" and rest or words) then step.kind = kind end
  return step
end

-- Asking the game ------------------------------------------------------------------------------------------------

-- Your quest log as the steps ask it, read once per look: { ids = { [id] = true }, names = { [lower title] = id } }.
function PST.Log()
  local log = { ids = {}, names = {} }
  for i = 1, ns.PlainNumber(ns.CallIf(C_QuestLog, "GetNumQuestLogEntries")) or 0 do
    local info = ns.PlainTable(ns.CallIf(C_QuestLog, "GetInfo", i))
    local id, title = info and ns.PlainNumber(info.questID), info and ns.PlainText(info.title)
    if id and not ns.IsTrue(info.isHeader) then log.ids[id], log.names[title and title:lower() or ""] = true, id end
  end
  return log
end

-- The id of a quest named in a step when it is in your log (by id, else by name in any case), or nil.
function PST.InLog(quest, log)
  if quest.id and log.ids[quest.id] then return quest.id end
  return quest.name and log.names[quest.name:lower()]
end

-- Whether the game says you turned a quest in (only a quest whose id is known can be asked).
function PST.TurnedIn(quest)
  return quest.id ~= nil and ns.IsTrue(ns.CallIf(C_QuestLog, "IsQuestFlaggedCompleted", quest.id))
end

-- Notes the id of a quest named only by name once the log shows it, so it can still be asked after it is turned in.
local function learnId(quest, log)
  local id = PST.InLog(quest, log)
  if id then quest.id = id end
  return id
end

-- Whether a quest's objectives are done: it is complete in your log, or turned in already.
local function finished(quest, log)
  local id = learnId(quest, log)
  if id and ns.IsTrue(ns.CallIf(C_QuestLog, "IsComplete", id)) then return true end
  return PST.TurnedIn(quest)
end

-- How far you stand from a spot, in yards (in map shares when the client gives no map size), and the distance that
-- counts as there; nil when you are on another map or the client won't say where you are.
function PST.Away(spot)
  local map, x, y = ns.Places.Here()
  if map ~= spot.map then return nil end
  local w, h, known = ns.GetModule("QuestArrow").WorldSize(map)
  local dx, dy = (x - spot.x) * w, (y - spot.y) * h
  return math.sqrt(dx * dx + dy * dy), known and PST.NEAR or PST.NEAR_SHARE
end

-- Whether you stand at a step's spot.
local function there(step)
  local away, near = PST.Away(step.spot)
  return away ~= nil and away <= near
end

-- Whether you have a step's count of its item in your bags.
local function stocked(step)
  return (ns.PlainNumber(ns.CallIf(C_Item, "GetItemCount", step.item)) or 0) >= step.count
end

-- Whether a quest is in your log now, or turned in already.
local function taken(step, log)
  return learnId(step.quest, log) ~= nil or PST.TurnedIn(step.quest)
end

-- Whether a quest's objectives are done.
local function done(step, log)
  return finished(step.quest, log)
end

-- Whether a quest is turned in (its id learned from the log first, for one named by name).
local function handedIn(step, log)
  learnId(step.quest, log)
  return PST.TurnedIn(step.quest)
end

-- Whether you are at a step's level or past it.
local function levelled(step)
  return (ns.PlainNumber(ns.Client.Call("UnitLevel", "player")) or 0) >= step.level
end

-- How the game says each kind of step is done.
PST.DONE = { go = there, take = taken, finish = done, handin = handedIn, level = levelled, stock = stocked }

-- Whether the game shows a step done: true or false, nil for a step only you can tick. log is PST.Log(), read once
-- for every step of a look (read here when not given).
function PST.Done(step, log)
  local check = PST.DONE[step.kind]
  if check then return check(step, log or PST.Log()) == true end
end
