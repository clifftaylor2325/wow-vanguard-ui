-- Test mode: while a player plays as usual, Vanguard notes each step of the in-game checklist (docs/SMOKE-TEST.md)
-- that its own code saw happen, and whether its own check of that moment came out right. Nothing here plays, clicks or
-- reads the game for the player: a module calls ns.Witness at the moment one of its behaviours finishes, with the
-- answer of a check it can make on its own frames and plain values. In a fight a witness only adds to counts in
-- memory; a check that came out wrong is copied into the bug log once the fight ends. Off by default, for every
-- player (the Feedback page's Test mode tab). The results stay in VanguardDB.testMode until the player copies them
-- (Copy my results, which names no character, realm or place); scripts/test-mode-results.mjs reads the saved file.

local _, ns = ...
local L = ns.L

local TM = {}
ns.TestMode = TM

-- The most builds kept (the oldest goes), screenshots a session, and characters of a problem's words.
TM.BUILDS_MAX, TM.SHOTS_MAX, TM.WHY_MAX = 3, 10, 200

-- The areas the tab counts steps by, in its order.
TM.AREAS = { L["Fights"], L["Groups"], L["Quests"], L["Town"], L["Auction house"], L["Setup and tools"] }

-- The steps Test mode watches: { the docs/SMOKE-TEST.md id, its area (an index of TM.AREAS), what to do in play to
-- cover it, in the player's words; whole = true where the check is the step's whole Expect, so it can pass }. Every
-- id has a witness in the code and every witness names an id here (scripts/tests/testmode.test.mjs).
TM.STEPS = {}

-- The steps by id.
TM.BY_ID = {}

-- Adds watched steps to TM.STEPS (each as above), indexed by id.
---@param steps table[]
function TM.Watch(steps)
  for _, step in ipairs(steps) do
    TM.STEPS[#TM.STEPS + 1] = step
    TM.BY_ID[step[1]] = step
  end
end

-- The store ----------------------------------------------------------------------------------------

-- The account-wide record: VanguardDB.testMode = { on = the switch, shots = the screenshot switch, builds = { [version]
-- = { made, client, steps = { [id] = entry } } } }; nil before the saved variables load.
function TM.Store()
  if type(VanguardDB) ~= "table" then return nil end
  local saved = VanguardDB.testMode
  if type(saved) == "table" and saved == TM.filled then return saved end
  VanguardDB.testMode = ns.Fill(type(saved) == "table" and saved or {}, { on = false, shots = true, builds = {} })
  TM.filled = VanguardDB.testMode
  return VanguardDB.testMode
end

-- The store while Test mode is on, else nil.
function TM.Active()
  local store = TM.Store()
  return store and store.on and store or nil
end

-- "WoW Forever" or "Retail": which client the results were played on.
local function clientName()
  return ns.IsForever() and "WoW Forever" or "Retail"
end

-- Past TM.BUILDS_MAX the build made first goes ("made" is the wall clock, which sorts as text).
local function trimBuilds(builds)
  local count, oldest = 0, nil
  for version, b in pairs(builds) do
    count = count + 1
    if not oldest or tostring(b.made) < tostring(builds[oldest].made) then oldest = version end
  end
  if count > TM.BUILDS_MAX then builds[oldest] = nil end
end

-- The running version, read from the client once a session (a witness in a raid fight runs often).
local function version()
  TM.version = TM.version or ns.AddonVersion()
  return TM.version
end

-- This version's record, made the first time a step is seen on it.
local function buildRecord(store)
  local b = store.builds[version()]
  if b then return b end
  b = { made = ns.BugLog.Stamp(), client = ns.BugLog.ClientText() .. " " .. clientName(), steps = {} }
  store.builds[version()] = b
  trimBuilds(store.builds)
  return b
end

-- This version's record: { made, client, steps, readings, selftest }, made when first asked for.
function TM.Build()
  return buildRecord(TM.Store())
end

-- This build's readings of what Vanguard costs (Core/TestModeReadings.lua): { [kind] = { reading, ... } }.
function TM.Readings()
  local b = TM.Build()
  b.readings = type(b.readings) == "table" and b.readings or {}
  return b.readings
end

-- Witnesses --------------------------------------------------------------------------------------------

-- This session: the steps seen { [id] = true }, the problems in the order met { { id, why } } and the screenshots taken.
local session, problems, shots = {}, {}, 0

-- A screenshot of the first time a step is seen on a build out of a fight (a step first seen in a fight gets its
-- shot the next time it is seen out of one), while the switch is on and the session has taken fewer than
-- TM.SHOTS_MAX: the bug log's next-frame shot, shared with a new error's in the same frame.
local function shoot(store, e)
  if e.shot or not store.shots or shots >= TM.SHOTS_MAX or ns.InCombat() then return end
  e.shot = ns.BugLog.Stamp()
  if ns.BugLog.ShootSoon() then shots = shots + 1 end
end

-- A step's entry on this build: { seen, checked, problems, hidden, fights, sessions, clean, first, last, shot, why, whole }.
local function entryFor(store, step)
  local steps = buildRecord(store).steps
  local e = steps[step[1]]
  if e then return e end
  e = { seen = 0, checked = 0, problems = 0, hidden = 0, fights = 0, sessions = 0, clean = 0, first = ns.BugLog.Stamp(), whole = step.whole == true }
  steps[step[1]] = e
  return e
end

-- Copies a problem into the bug log, with the snapshot the bug log keeps for an error.
local function logProblem(id, why)
  ns.BugLog.Check(ns.Format("Test mode {id}: {why}", { id = id, why = why }))
end

-- A check that came out wrong: counted, its words kept, and the session's first for the step listed on the tab and
-- copied into the bug log once any fight is over.
local function problem(e, id, why)
  local words = tostring(why or "?"):gsub("%s+", " ")
  e.problems, e.why = e.problems + 1, ns.TextPrefix(words, TM.WHY_MAX)
  if session[id] == "problem" then return end
  session[id] = "problem"
  local first = e.why
  problems[#problems + 1] = { id, first }
  ns.OutOfCombat(function() logProblem(id, first) end, "test mode " .. id)
end

-- The first witness of a step this session: the session lists it, its last time is now, and the tab shows it.
local function firstThisSession(id, e)
  session[id], e.last = true, ns.BugLog.Stamp()
  ns.OutOfCombat(TM.PageChanged, "test mode page")
end

-- Counts one witness of a step on its entry; ok is nil (seen), true (checked) or false (a problem, why says what).
local function record(id, ok, why)
  local store, step = TM.Active(), TM.BY_ID[id]
  if not (store and step) then return nil end
  local e = entryFor(store, step)
  shoot(store, e)
  e.seen, e.fights = e.seen + 1, e.fights + (ns.InCombat() and 1 or 0)
  if not session[id] then firstThisSession(id, e) end
  if ok == true then e.checked = e.checked + 1 elseif ok == false then problem(e, id, why) end
  return e
end

-- A module saw one of its checklist behaviours happen: ok is nil when it only ran, true when the module's own check of
-- that moment came out right, false when it came out wrong (why says what was wrong, in plain English). Cheap: off,
-- or for an id Test mode does not watch, it does nothing; in a fight it only counts (no screenshot, and the tab and
-- the bug log hear of it after the fight).
---@param id string  the docs/SMOKE-TEST.md step
---@param ok boolean|nil
---@param why string|nil
function ns.Witness(id, ok, why)
  record(id, ok, why)
end

-- As ns.Witness, for a moment the game hid the value the step is about (a secret), which the module handled as the
-- step expects: counted apart, so the results say how often the hidden case was met.
---@param id string
---@param ok boolean|nil
---@param why string|nil
function ns.WitnessHidden(id, ok, why)
  local e = record(id, ok, why)
  if e then e.hidden = e.hidden + 1 end
end

-- How many loud errors and blocked calls this session has caught (a quiet fallback is not one).
local function caught()
  local count = #ns.blocked
  for _, e in ipairs(ns.errors) do
    if not e.quiet then count = count + 1 end
  end
  return count
end

-- At logout (and a reload): each step seen this session counts the session, and a clean one when nothing was caught.
local function closeSession()
  local store = TM.Active()
  if not store then return end
  local steps, clean = buildRecord(store).steps, caught() == 0 and 1 or 0
  for id in pairs(session) do
    local e = steps[id]
    if e then e.sessions, e.clean = e.sessions + 1, e.clean + clean end
  end
end

ns.On("PLAYER_LOGOUT", closeSession)

-- Reminds a player who left Test mode on, once a login, so nobody forgets it.
local function remind()
  if TM.Active() then ns.Chat(L["Test mode is on: Vanguard notes the checklist steps you play. Feedback → Test mode."]) end
end

ns.On("PLAYER_LOGIN", remind)

-- The tab -------------------------------------------------------------------------------------------

-- The page the tab is on.
TM.PAGE = "feedback"

-- The Feedback page is built again the next time it shows (ns.Witness calls this after the fight when one is on): its
-- counts changed. The page the player is reading now is left as it is, on the tab they picked.
function TM.PageChanged()
  local O = ns.Options
  local window = O.Frame()
  if window and window:IsShown() and O.current == TM.PAGE then return end
  O.DropPage(TM.PAGE)
end

-- Turns Test mode on or off, and shows the tab again with what it lists now.
local function setOn(on)
  TM.Store().on = on == true
  ns.Options.RebuildPage(TM.PAGE)
  ns.Options.ShowTab(L["Test mode"])
end

-- The Test mode switch's value.
local function isOn() return TM.Store().on end
-- The screenshot switch's value.
local function shotsOn() return TM.Store().shots end
-- Sets the screenshot switch.
local function setShots(on) TM.Store().shots = on == true end

-- How many watched steps of an area are in a set of ids, and how many the area has.
local function areaCount(area, ids)
  local seen, all = 0, 0
  for _, step in ipairs(TM.STEPS) do
    if step[2] == area then all, seen = all + 1, seen + (ids[step[1]] and 1 or 0) end
  end
  return seen, all
end

-- Covered: this session's steps by area, "Fights 3 of 8 · Quests 0 of 5".
local function coveredText()
  local parts = {}
  for area, name in ipairs(TM.AREAS) do
    local seen, all = areaCount(area, session)
    if all > 0 then parts[#parts + 1] = ns.Format(L["{area} {seen} of {all}"], { area = name, seen = seen, all = all }) end
  end
  return L["Covered this session:"] .. " " .. table.concat(parts, "  ·  ")
end

-- Still to see: what to do for each step this build has not seen yet, one a line under its area.
local function stillText()
  local steps, lines = buildRecord(TM.Store()).steps, { L["Still to see on this version:"] }
  for _, step in ipairs(TM.STEPS) do
    if not steps[step[1]] then lines[#lines + 1] = ns.Format("{area}: {todo}", { area = TM.AREAS[step[2]], todo = step[3] }) end
  end
  if #lines == 1 then lines[2] = L["Nothing: every watched step was seen."] end
  return table.concat(lines, "\n")
end

-- Problems found this session, one a line, or a line saying there are none.
local function problemsText()
  if #problems == 0 then return L["Problems found this session: none."] end
  local lines = { L["Problems found this session:"] }
  for _, p in ipairs(problems) do lines[#lines + 1] = ns.Format("{id}: {why}", { id = p[1], why = p[2] }) end
  return table.concat(lines, "\n")
end

-- What the tab shows while Test mode is on: the session's play, what is left and the problems, and the two buttons.
local function playRows()
  return {
    { "header", L["Tonight's play"] },
    { "text", coveredText() },
    { "text", stillText() },
    { "text", problemsText() },
    { "button", L["Run the self-test"], function() TM.SelfTest() end },
    { "button", L["Copy my results"], TM.Show },
    { "button", L["Clear the results..."], TM.AskClear },
  }
end

-- The Feedback page's Test mode tab: what it is, the two switches, and, while it is on, the session's play.
function TM.Rows()
  local rows = {
    { "header", L["Test mode"] },
    { "text", L["While you play as usual, Vanguard notes each step of its test checklist that happened and checks it worked."] },
    { "text", L["Nothing plays for you and nothing leaves your computer: Copy my results gives a block to paste for the author."] },
    { "check", L["Note the checklist steps I play"], isOn, setOn },
    { "check", L["Screenshot each new step"], shotsOn, setShots },
  }
  if not TM.Active() then return rows end
  for _, row in ipairs(playRows()) do rows[#rows + 1] = row end
  return rows
end

-- The results -----------------------------------------------------------------------------------------

-- The fields of a result line, in order (scripts/lib/test-mode.mjs reads them by these names): why last, as it may
-- hold spaces.
TM.FIELDS = { "seen", "checked", "hidden", "fights", "problems", "sessions", "clean", "whole", "shot", "first", "last", "why" }

-- One step's result line: its id, then name=value for each field it has ("yes"/"no" for whole); dates have their space
-- as a T, so a value never holds two spaces.
local function resultLine(id, e)
  local parts = { id }
  for _, field in ipairs(TM.FIELDS) do
    local v = e[field]
    if type(v) == "boolean" then v = v and "yes" or "no" end
    if v ~= nil then parts[#parts + 1] = field .. "=" .. tostring(v):gsub("^(%d+%-%d+%-%d+) ", "%1T") end
  end
  return table.concat(parts, "  ")
end

-- This build's steps in TM.STEPS order, as result lines.
local function resultLines(steps)
  local lines = {}
  for _, step in ipairs(TM.STEPS) do
    if steps[step[1]] then lines[#lines + 1] = resultLine(step[1], steps[step[1]]) end
  end
  return lines
end

-- The kinds of reading, in the order the results list them.
TM.READING_KINDS = { "city", "fight", "raid" }

-- One reading's line: "reading city  at=...  startKB=..." with its fields in name order (numbers to two places).
local function readingLine(kind, r)
  local names, parts = {}, { "reading " .. kind }
  for name in pairs(r) do names[#names + 1] = name end
  table.sort(names)
  for _, name in ipairs(names) do
    local v = r[name]
    parts[#parts + 1] = name .. "=" .. (type(v) == "number" and string.format("%.2f", v):gsub("%.?0+$", "") or tostring(v):gsub(" ", "T"))
  end
  return table.concat(parts, "  ")
end

-- Adds a line per reading this build kept to lines, kind by kind.
local function addReadings(lines, readings)
  for _, kind in ipairs(TM.READING_KINDS) do
    for _, r in ipairs(readings and readings[kind] or {}) do lines[#lines + 1] = readingLine(kind, r) end
  end
end

-- Adds the last self-test's lines (Core/TestModeSelfTest.lua): its summary, then each problem it found.
local function addSelfTest(lines, test)
  if type(test) ~= "table" then return end
  local at = tostring(test.at):gsub(" ", "T")
  lines[#lines + 1] = ns.Format("selftest  at={at}  views={views}  problems={problems}", { at = at, views = test.views, problems = test.problems })
  for _, line in ipairs(test.lines or {}) do lines[#lines + 1] = "selftest-problem  " .. line end
end

-- Copy my results, as text (a diagnostic, so not translated): the version and client, a count, then a line per step
-- this build saw and one per reading. No character, realm, guild or place.
function TM.Text()
  local b = buildRecord(TM.Store())
  local lines = resultLines(b.steps)
  local head = { "### Vanguard test mode v1 ###", ns.Format("Build {version} · {client}", { version = ns.AddonVersion(), client = b.client }),
    ns.Format("{seen} of {all} watched steps seen on this build.", { seen = #lines, all = #TM.STEPS }) }
  addReadings(lines, b.readings)
  addSelfTest(lines, b.selftest)
  for i = #head, 1, -1 do table.insert(lines, 1, head[i]) end
  return ns.Literal(table.concat(lines, "\n"))
end

-- Copy my results: the block in the copy window.
function TM.Show()
  ns.ShowText(L["Vanguard test mode: Ctrl+C to copy"], TM.Text())
end

-- Empties the results for good, every build's, and this session's list.
function TM.Clear()
  TM.Store().builds = {}
  session, problems = {}, {}
  ns.Options.RebuildPage(TM.PAGE)
  ns.Chat(L["Test mode results cleared."])
end

-- Clear the results: asks first, since they are lost for good.
function TM.AskClear()
  ns.Ask(L["Clear the Test mode results? Every step seen so far is lost."], L["Clear"], TM.Clear, function() end, "danger")
end
