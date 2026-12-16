-- Paste a plan: a session plan written as plain lines (by you, a friend or an assistant) that Vanguard runs. Paste it
-- into the import box (/vg import, Import on the Profiles page, or Paste a plan on the Quests page) and the Plan card
-- shows the step you are on and the few after it. A step ticks by itself when the game shows it done (you stand at
-- the spot, the quest is in your log, complete or turned in, you reach the level, the item is in your bags), so it
-- can tick out of order; any other step (train, sell) waits for its Done button, and the card says which steps the
-- game checks. With "Point the arrow at each step" on, the game's waypoint arrow points at the step you are on when
-- it has a spot. Vanguard ships no route and writes no step: the plan's quality is its writer's, and the card says so.
-- Copy character as text (the Profiles page) gives a writer your level, quests, bags and known flight points. The plan
-- is kept per character (VanguardCharDB.plan) as its lines, what is ticked, the quest ids learned and each spot's map. Steps are read
-- by Modules/PlanSteps.lua.

local ADDON, ns = ...
local L = ns.L

local PST = ns.PlanSteps
local PLAN = ns.Module("Plan", { defaults = { arrow = true }, live = true })
ns.Plan = PLAN

ns.Options.MODULE_INFO.Plan = { L["Plan"],
  L["A plan of plain lines you paste: a card shows each step, ticks it when the game shows it done, and the arrow points the way."] }

-- How many steps the card shows (the one you are on and those after it), and how often your spot is looked at (seconds).
PLAN.SHOWN, PLAN.EVERY = 5, 1
-- The longest plan kept, in lines.
PLAN.MAX = 200
-- The steps with no plan: one empty list, never written to (asked for each second and on every quest or bag event).
PLAN.NONE = {}

-- The plan ---------------------------------------------------------------------------------------------------

-- This character's plan: { lines, ticked = { [i] = true }, ids = { [i] = quest id }, maps = { [i] = spot's map } }, or nil.
function PLAN.Saved()
  local plan = VanguardCharDB.plan
  if type(plan) == "table" and type(plan.lines) == "table" and #plan.lines > 0 then return plan end
end

-- A step read again from its line, with what the plan kept for it: the quest id it learned, and the map its spot was
-- on when the plan was pasted (a spot written without a zone is on the map you were on then, not the one you are on now).
local function restored(step, plan, i)
  if step.quest and plan.ids[i] then step.quest.id = plan.ids[i] end
  if step.spot and (plan.maps or {})[i] then step.spot.map = plan.maps[i] end
  return step
end

-- Whether the game names the map you are on (it names none on a boat between continents, or for a moment at login).
local function mapKnown()
  return ns.PlainNumber(ns.CallIf(C_Map, "GetBestMapForUnit", "player")) ~= nil
end

-- The steps of the saved plan, read once per plan: each line a step, with what the plan kept for it. Steps read while
-- the game names no map for you are marked blind (no spot could be read): PLAN.Tick1 reads them again once it does.
function PLAN.Steps()
  local plan = PLAN.Saved()
  if not plan then PLAN.steps = nil return PLAN.NONE end
  if PLAN.steps and PLAN.steps.plan == plan then return PLAN.steps end
  PLAN.steps = { plan = plan, blind = not mapKnown() }
  for i, line in ipairs(plan.lines) do PLAN.steps[i] = restored(PST.Read(line), plan, i) end
  return PLAN.steps
end

-- The step you are on: the first not ticked (its number), or nil when every step is.
function PLAN.Current()
  local plan = PLAN.Saved()
  for i = 1, plan and #plan.lines or 0 do
    if not plan.ticked[i] then return i end
  end
end

-- Whether pasted text reads as a plan: a line that is not a note starts with a step's words (go to, take, reach
-- level...); a plan may still start with a step to tick by hand, as "train".
function PLAN.Looks(text)
  for line in tostring(text or ""):gmatch("[^\r\n]+") do
    if not ns.PlainSettings.IsNote(line) and PST.Verb(ns.PlainSettings.Bare(line)) then return true end
  end
  return false
end

-- The lines of pasted text that are steps (notes and empty lines left out), at most PLAN.MAX.
function PLAN.Lines(text)
  local out = {}
  for line in tostring(text or ""):gmatch("[^\r\n]+") do
    local bare = not ns.PlainSettings.IsNote(line) and ns.PlainSettings.Bare(line)
    if bare and bare ~= "" and #out < PLAN.MAX then out[#out + 1] = bare end
  end
  return out
end

-- Ticking ----------------------------------------------------------------------------------------------------

-- Keeps the quest id step i learned from the log, so a quest named by name can still be asked after it leaves the log.
local function keepId(plan, steps, i)
  local quest = steps[i].quest
  if quest and quest.id then plan.ids[i] = quest.id end
end

-- Ticks step i (and keeps its quest id); true when it was not ticked before.
local function tick(plan, steps, i)
  keepId(plan, steps, i)
  if plan.ticked[i] then return false end
  plan.ticked[i] = true
  return true
end

-- Whether the game shows step i done now (log: PST.Log()): a spot only counts for the step you are on, so walking past
-- a later one doesn't tick it early.
local function shownDone(steps, i, current, log)
  if steps[i].kind == "go" and i ~= current then return false end
  return PST.Done(steps[i], log) == true
end

-- Asks the game about every step not ticked yet (the quest log read once) and ticks those it shows done; the card
-- follows when one did. With no plan nothing is read.
function PLAN.Check()
  local plan = PLAN.Saved()
  if not plan then return end
  local steps, current, log = PLAN.Steps(), PLAN.Current(), PST.Log()
  local moved = false
  for i = 1, #steps do
    if not plan.ticked[i] and shownDone(steps, i, current, log) then moved = tick(plan, steps, i) or moved end
    keepId(plan, steps, i)
  end
  if moved then PLAN.Moved() end
end

-- A quest was turned in (QUEST_TURNED_IN): its hand-in steps tick at once, before the log catches up.
function PLAN.TurnedIn(_, questID)
  local plan, steps, id = PLAN.Saved(), PLAN.Steps(), ns.PlainNumber(questID)
  if not (plan and id) then return end
  for i, step in ipairs(steps) do
    if step.kind == "handin" and step.quest.id == id then tick(plan, steps, i) end
  end
  PLAN.Moved()
end

-- Done on the card: the step you are on is ticked by hand.
function PLAN.Tick()
  local plan, i = PLAN.Saved(), PLAN.Current()
  if not i then return end
  tick(plan, PLAN.Steps(), i)
  PLAN.Moved()
  ns.Witness("33.1305")
end

-- The steps were read while the game named no map for you: once it names one they are read again (their spots with
-- them), and the arrow and the card follow. True when they were.
local function readAgainOnceMapped()
  local steps = PLAN.steps
  if not (steps and steps.blind and mapKnown()) then return false end
  PLAN.steps, PLAN.pointed = nil, nil
  PLAN.Moved()
  return true
end

-- Each second out of a fight: only the spot of the step you are on needs looking at as you move; the rest waits for
-- the game's events. Steps read with no map are read again first, once there is one.
function PLAN.Tick1()
  if readAgainOnceMapped() then return end
  local plan, steps, i = PLAN.Saved(), PLAN.Steps(), PLAN.Current()
  if ns.InCombat() or not (i and steps[i].kind == "go" and PST.Done(steps[i], {})) then return end
  tick(plan, steps, i)
  PLAN.Moved()
end

-- The arrow ------------------------------------------------------------------------------------------------

-- Points the arrow at step i's spot, through Waypoints (which says where in chat); false when it has none or can't.
function PLAN.Point(i)
  local step = PLAN.Steps()[tonumber(i) or 0]
  if not (step and step.spot) then return false end
  local title = step.spot.title or ns.Format(L["Plan step {n}"], { n = tonumber(i) })
  return ns.GetModule("Waypoints").PointAt(step.spot.map, step.spot.x, step.spot.y, title)
end

-- The step you are on changed: with the switch on, the arrow goes to its spot (once a step); the card is painted again.
function PLAN.Moved()
  local i = PLAN.Current()
  if i and i ~= PLAN.pointed and PLAN.settings.arrow and PLAN.Point(i) then ns.Witness("33.1304") end
  PLAN.pointed = i
  PLAN.Paint()
end

-- The card -------------------------------------------------------------------------------------------------

-- What a step's detail line says: how it is checked.
local function checkWords(step)
  if step.kind == "tick" then return L["You tick this one: the game can't show it."] end
  return step.spot and L["The game ticks this one. The arrow can point here."] or L["The game ticks this one."]
end

-- A step's line on the card: its words, how it is checked, and Done on the step you are on (Show on a later one with a spot).
local function stepLine(step, i, current)
  local line = { text = step.text, detail = checkWords(step) }
  if i == current then line.text, line.link, line.label = ns.Format(L["Now: {step}"], { step = step.text }), "plan:done", L["Done"]
  elseif step.spot then line.link, line.label = "plan:show:" .. i, L["Show"] end
  return line
end

-- The card's lines: the step you are on and the next ones not ticked yet, PLAN.SHOWN in all (or that the plan is done),
-- then whose plan it is.
function PLAN.CardLines(steps, current, ticked)
  local out = {}
  for i = current or #steps + 1, #steps do
    if not ticked[i] and #out < PLAN.SHOWN then out[#out + 1] = stepLine(steps[i], i, current) end
  end
  if not current then out[1] = { text = L["Every step is done."], link = "plan:clear", label = L["Clear"] } end
  out[#out + 1] = { text = L["Vanguard didn't write this plan: it ticks what the game shows and leaves the rest to you."] }
  return out
end

-- How many steps are ticked.
local function tickedCount(plan)
  local n = 0
  for i = 1, #plan.lines do n = n + (plan.ticked[i] and 1 or 0) end
  return n
end

-- Paints the card while it shows (and the module runs).
function PLAN.Paint()
  local plan, card = PLAN.Saved(), PLAN.card
  if not (plan and card and card:IsShown()) then return end
  local title = ns.Format(L["Plan · {done} of {count} done"], { done = tickedCount(plan), count = #plan.lines })
  ns.LineCard.Paint(card, title, PLAN.CardLines(PLAN.Steps(), PLAN.Current(), plan.ticked))
end

-- Shows the card on the plan; says why in chat when there is none or the module is off.
function PLAN.Show()
  if not (PLAN.card and PLAN.scope:Running()) then return ns.Chat(L["Plan is off. Switch it on under Modules > Quests."]) end
  if not PLAN.Saved() then return ns.Chat(L["No plan yet: paste one into the import box (/vg import)."]) end
  PLAN.card:Show()
  PLAN.Paint()
  ns.Witness("33.1303", PLAN.card:IsShown())
end

-- Pasting and clearing -------------------------------------------------------------------------------------

-- Takes pasted text as this character's plan (replacing the one before), shows it, and ticks what is done already.
function PLAN.Paste(text)
  local lines = PLAN.Lines(text)
  VanguardCharDB.plan = { lines = lines, ticked = {}, ids = {}, maps = {} }
  PLAN.steps, PLAN.pointed = nil, nil
  for i, step in ipairs(PLAN.Steps()) do VanguardCharDB.plan.maps[i] = step.spot and step.spot.map end
  ns.HideText()
  ns.Chat(ns.Format(L["Plan of {count} steps: the card shows the step you are on."], { count = #lines }))
  PLAN.Show()
  PLAN.Check()
  PLAN.Moved()
end

-- Throws the plan away and hides the card.
function PLAN.Clear()
  VanguardCharDB.plan, PLAN.steps, PLAN.pointed = nil, nil, nil
  if PLAN.card then PLAN.card:Hide() end
  ns.Chat(L["Plan cleared."])
end

-- The card's links and /vg plan: "plan:" shows the card, "plan:done" ticks the step you are on, "plan:show:<i>"
-- points the arrow at step i, "plan:clear" throws the plan away.
function PLAN.Link(arg)
  local action, value = (arg or ""):match("^(%a*):?(.*)$")
  if not (PLAN.scope and PLAN.scope:Running()) then return PLAN.Show() end
  if action == "done" then return PLAN.Tick() end
  if action == "show" then return PLAN.Point(value) end
  if action == "clear" then return PLAN.Clear() end
  PLAN.Show()
end
ns.Links.Register("plan", PLAN.Link)

-- The Quests page's card -----------------------------------------------------------------------------------

-- Throws the plan away after asking (its ticks go with it).
local function askClear()
  ns.Ask(L["Throw this plan away? What is ticked goes with it."], L["Clear"], PLAN.Clear, function() end, "danger")
end

-- What the Plan card on the Quests page says first.
PLAN.ABOUT = L["Paste a plan of plain lines and a card runs it. A step ticks when the game shows it done; Vanguard writes no route."]

-- The Plan card on the Quests page: what it is, the arrow switch, and Paste, Show, Clear and Copy character as text.
function PLAN.Rows()
  local get, set, default = ns.Options.Setting("Plan", "arrow")
  return {
    { "header", L["Plan"] },
    { "text", PLAN.ABOUT },
    { "check", L["Point the arrow at each step"], get, set, default },
    { "button", L["Paste a plan"], function() ns.ImportDialog() end },
    { "button", L["Show the plan"], PLAN.Show, function() return PLAN.Saved() ~= nil end, why = L["No plan yet: paste one first."] },
    { "button", L["Clear the plan"], askClear, function() return PLAN.Saved() ~= nil end, why = L["No plan yet: paste one first."], danger = true },
    { "button", L["Copy character as text"], function() ns.PlainExport.CopyCharacter() end },
  }
end

-- What makes the game show a step done: the log, a turn-in, your level, your bags, a new zone.
PLAN.EVENTS = { "QUEST_LOG_UPDATE", "QUEST_ACCEPTED", "PLAYER_LEVEL_UP", "BAG_UPDATE_DELAYED", "ZONE_CHANGED_NEW_AREA" }
-- The card's spot until it is moved (/vg unlock): under the quest arrow, right of centre, clear of the five HUD layouts'
-- parts from 1365 to 3440 wide but the roll tracker at its most lines (scripts/tests/setuplayouts.test.mjs, FLOATING).
PLAN.SPOT = { "TOP", "TOP", 240, -300 }

-- Something a step can be about changed: the plan is checked on the next frame.
function PLAN.Changed()
  ns.Soon("plan check", PLAN.Check)
end

-- Module entry point (Core/Modules.lua): the card (made once a session, movable), the events and the spot's look,
-- through the scope; a plan kept from before shows its card again, the arrow on the step you are on.
function PLAN.Enable(settings, scope)
  PLAN.settings, PLAN.scope = settings, scope
  PLAN.card = PLAN.card or ns.LineCard.Build("Vanguard_PlanCard")
  scope:Mover(PLAN.card, "plan", L["Plan"], PLAN.SPOT)
  for _, event in ipairs(PLAN.EVENTS) do scope:On(event, PLAN.Changed) end
  scope:On("QUEST_TURNED_IN", PLAN.TurnedIn)
  scope:Every("plan spot", PLAN.EVERY, PLAN.Tick1)
  if PLAN.Saved() then PLAN.Show() PLAN.Moved() PLAN.Changed() end
end
