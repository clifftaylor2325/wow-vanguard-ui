-- Test mode's self-test: one press on the Test mode tab, out of a fight, opens every page of the options window and
-- each of its tabs in turn, a frame apiece, and checks what Vanguard drew there at the player's own screen size, UI
-- scale, text size and language (Core/TestModeFit.lua): no text cut short, running out of the window or over other
-- text or a button, no button out of the window or over another, no part of a button taking its clicks, and the
-- window on the screen; then that each of Vanguard's movable frames showing is on the screen. It reads only
-- Vanguard's own frames and changes no setting; the Test mode tab comes back at the end. A fight starting or the
-- window closing ends the run there, keeping what it found. Each view is a witness of docs/SMOKE-TEST.md step 2.1 (and of 33.1227 for the
-- clicks), a problem one that came out wrong.

local _, ns = ...
local L = ns.L

local TM = ns.TestMode

-- The most problems one run lists.
TM.SELFTEST_MAX = 20

-- Why a run ended early, by the word kept in the results (English, as the copied block is): the words chat and the tab use.
TM.STOPPED = { fight = L["a fight started"], closed = L["the window was closed"] }

-- The run under way: { list = pages in nav order, i, tab, phase, views, count (problems found), first (the view's
-- first problem), clicks (the view's first part taking a control's clicks), problems (the first TM.SELFTEST_MAX, as
-- lines), shown (a page was shown: the window closing from then on ends the run) }, or nil.
local run

-- Notes one problem of the view being checked: counted, the view's first kept as its reason, and the run's first
-- TM.SELFTEST_MAX listed, worded for the results.
local function problem(where, what)
  run.count, run.first = run.count + 1, run.first or what
  if #run.problems < TM.SELFTEST_MAX then run.problems[#run.problems + 1] = where .. ": " .. what end
end

-- Checks the options window as it shows now, named `where` in what it finds (Core/TestModeFit.lua's checks, every
-- text and control inside the window); a part taking a control's clicks is also kept apart for its own step.
local function checkView(where)
  local window = ns.Options.Frame()
  local box, screen = TM.Rect(window), TM.Rect(UIParent)
  if not (box and screen) then return problem(where, "the window has no size") end
  if not TM.Inside(box, screen) then problem(where, "the window is partly off the screen") end
  TM.LayoutProblems(window, box, function(what, kind)
    problem(where, what)
    if kind == "clicks" then run.clicks = run.clicks or what end
  end)
end

-- The HUD: each of Vanguard's movable frames that shows, on the screen (a frame dragged off the edge of a wider
-- screen than this one). Read after the pages, with the options window still up.
local function checkHud()
  local screen = TM.Rect(UIParent)
  for _, m in ipairs(ns.MoverList()) do
    local f = ns.MoverFrame(m.key)
    local box = screen and f and f:IsVisible() and TM.Rect(f)
    if box and not TM.Inside(box, screen) then problem("HUD", m.label .. " is partly off the screen") end
  end
end

-- The run ---------------------------------------------------------------------------------------------------

-- The view being shown, as the results name it: "Unit frames" or "Unit frames, tab 2".
local function viewName()
  local title = run.list[run.i].title or run.list[run.i].key
  return run.tab > 1 and ns.Format("{page}, tab {tab}", { page = title, tab = run.tab }) or title
end

-- Keeps the run's summary on the build; stopped says why a run ended early.
local function keep(done, stopped)
  TM.Build().selftest = { at = ns.BugLog.Stamp(), views = done.views, problems = done.count, lines = done.problems, stopped = stopped }
end

-- Ends the run: the HUD checked, the summary kept and said in chat, the Test mode tab shown again, and the step
-- witnessed.
local function finish()
  checkHud()
  local done = run
  run = nil
  keep(done)
  ns.Options.Show(TM.PAGE)
  ns.Options.ShowTab(L["Test mode"])
  ns.Chat(ns.Format(L["Self-test done: {views} pages and tabs checked, {count} problem(s)."], { views = done.views, count = done.count }))
  ns.Witness("33.1211", done.views > 0, "the self-test checked no page")
  return false
end

-- Ends a run early (`why` a key of TM.STOPPED), keeping what it found so far; the window is left as it is (a fight is
-- no time to open it, and a closed one was closed on purpose).
local function stop(why)
  local done = run
  run = nil
  keep(done, why)
  ns.Chat(ns.Format(L["Self-test stopped: {why}. Run it again when you're ready."], { why = TM.STOPPED[why] }))
  return false
end

-- Shows the next page or tab; a page with no tab of that number moves on to the next page.
local function showNext()
  local page = run.list[run.i]
  if not page then return finish() end
  ns.Options.Show(page.key)
  run.shown = true
  local hasTab = ns.Options.ShowTab(run.tab)
  if run.tab > 1 and not hasTab then run.i, run.tab = run.i + 1, 1 return true end
  run.phase = "check"
  return true
end

-- Checks the view shown on the frame before (laid out by now), witnesses it, then asks for the next tab.
local function checkShown()
  local where = viewName()
  run.first, run.views = nil, run.views + 1
  run.clicks = nil
  checkView(where)
  ns.Witness("2.1", run.first == nil, where .. ": " .. tostring(run.first))
  ns.Witness("33.1227", run.clicks == nil, where .. ": " .. tostring(run.clicks))
  run.tab, run.phase = run.tab + 1, "show"
  return true
end

-- One frame of the run (ns.Spread pauses it in a fight, and the fight's start has ended it by then); the window
-- closed since a page showed ends it.
local function step()
  if not run then return false end
  if run.shown and not ns.Options.Frame():IsShown() then return stop("closed") end
  if run.phase == "check" then return checkShown() end
  return showNext()
end

-- A fight started: a run under way ends (it would go on stepping through the pages once the fight is over).
ns.On("PLAYER_REGEN_DISABLED", function()
  if run then stop("fight") end
end)

-- Run the self-test: refused in a fight and while a run is under way; otherwise starts on the first page.
function TM.SelfTest()
  if ns.InCombat() then return ns.Chat(L["Not in a fight: try again after it."]) end
  if run or not TM.Active() then return end
  run = { list = ns.Options.NavOrder(), i = 1, tab = 1, phase = "show", views = 0, count = 0, problems = {} }
  ns.Chat(L["Self-test: opening each options page and tab in turn. Leave the window open until it says it is done."])
  ns.Spread("test mode self-test", step)
end
