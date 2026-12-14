-- Test mode's self-test: one press on the Test mode tab, out of a fight, opens every page of the options window and
-- each of its tabs in turn, a frame apiece, and checks what Vanguard drew there at the player's own screen size, UI
-- scale, text size and language: no text cut short, no text running out of the window or over other text in its row,
-- and the window on the screen. It reads only Vanguard's own frames and changes no setting; the page the player was
-- on comes back at the end. Each page is a witness of docs/SMOKE-TEST.md step 2.1, a problem one that came out wrong.

local _, ns = ...
local L = ns.L

local TM = ns.TestMode

-- Pixels two rectangles may share, or a text may pass the window's edge, before it counts (rounding), the most
-- characters of a text a problem quotes, and the most problems one run lists.
TM.SLACK, TM.QUOTE, TM.SELFTEST_MAX = 1, 40, 20

-- The run under way: { list = pages in nav order, i, tab, phase, views, count (problems found), first (the view's
-- first problem), problems (the first TM.SELFTEST_MAX, as lines) }, or nil.
local run

-- Geometry -------------------------------------------------------------------------------------------------

-- A region's rectangle as plain numbers { left, bottom, right, top }, or nil when it has none or the client hides it.
local function rect(r)
  local left, bottom, width, height = r:GetRect()
  left, bottom, width, height = ns.PlainNumber(left), ns.PlainNumber(bottom), ns.PlainNumber(width), ns.PlainNumber(height)
  if not (left and bottom and width and height) or width <= 0 or height <= 0 then return nil end
  return { left, bottom, left + width, bottom + height }
end

-- Whether two rectangles share more than TM.SLACK pixels each way.
local function overlap(a, b)
  return math.min(a[3], b[3]) - math.max(a[1], b[1]) > TM.SLACK and math.min(a[4], b[4]) - math.max(a[2], b[2]) > TM.SLACK
end

-- Whether rectangle a lies inside b, give or take TM.SLACK.
local function inside(a, b)
  return a[1] >= b[1] - TM.SLACK and a[2] >= b[2] - TM.SLACK and a[3] <= b[3] + TM.SLACK and a[4] <= b[4] + TM.SLACK
end

-- Collecting the texts -------------------------------------------------------------------------------------

-- A shown text with words, as { fs, rect, words }, or nil.
local function textOf(region)
  if region:GetObjectType() ~= "FontString" or not region:IsVisible() then return nil end
  local words, box = ns.PlainText(region:GetText()), rect(region)
  if not (words and words ~= "" and box) then return nil end
  return { fs = region, rect = box, words = words }
end

-- A text kept for the checks: any text outside a scroll frame, and inside one only a text in its view (one scrolled
-- out of view, or part way, is drawn clipped and is no problem).
local function kept(t, view)
  return t ~= nil and (view == nil or inside(t.rect, view))
end

-- Adds the shown texts of a frame and of every shown frame inside it to groups, one group per frame; view is the
-- rectangle of the scroll frame they are in, or nil.
local function collect(frame, groups, view)
  local group = {}
  for _, region in ipairs({ frame:GetRegions() }) do
    local t = textOf(region)
    if kept(t, view) then group[#group + 1] = t end
  end
  if #group > 0 then groups[#groups + 1] = group end
  if frame:GetObjectType() == "ScrollFrame" then view = rect(frame) or view end
  for _, child in ipairs({ frame:GetChildren() }) do
    if child:IsVisible() then collect(child, groups, view) end
  end
end

-- Checks ---------------------------------------------------------------------------------------------------

-- A text's first words on one line, quoted (a result line holds no line break).
local function quote(t)
  local words = t.words:gsub("%s+", " ")
  return '"' .. ns.TextPrefix(words, TM.QUOTE) .. '"'
end

-- Notes one problem of the view being checked: counted, the view's first kept as its reason, and the run's first
-- TM.SELFTEST_MAX listed, worded for the results.
local function problem(where, what)
  run.count, run.first = run.count + 1, run.first or what
  if #run.problems < TM.SELFTEST_MAX then run.problems[#run.problems + 1] = where .. ": " .. what end
end

-- The texts of one frame: each cut short or past the window's edge, and each pair drawn over each other.
local function checkGroup(where, group, window)
  for i, t in ipairs(group) do
    if ns.IsTrue(t.fs:IsTruncated()) then problem(where, quote(t) .. " is cut short") end
    if not inside(t.rect, window) then problem(where, quote(t) .. " runs out of the window") end
    for j = i + 1, #group do
      if overlap(t.rect, group[j].rect) then problem(where, quote(t) .. " is drawn over " .. quote(group[j])) end
    end
  end
end

-- Checks the options window as it shows now, named `where` in what it finds.
local function checkView(where)
  local window = ns.Options.Frame()
  local box, screen = rect(window), rect(UIParent)
  if not (box and screen) then return problem(where, "the window has no size") end
  if not inside(box, screen) then problem(where, "the window is partly off the screen") end
  local groups = {}
  collect(window, groups)
  for _, group in ipairs(groups) do checkGroup(where, group, box) end
end

-- The run ---------------------------------------------------------------------------------------------------

-- The view being shown, as the results name it: "Unit frames" or "Unit frames, tab 2".
local function viewName()
  local title = run.list[run.i].title or run.list[run.i].key
  return run.tab > 1 and ns.Format("{page}, tab {tab}", { page = title, tab = run.tab }) or title
end

-- Ends the run: the summary kept on the build and said in chat, and the Test mode tab shown again.
local function finish()
  local done = run
  run = nil
  TM.Build().selftest = { at = ns.BugLog.Stamp(), views = done.views, problems = done.count, lines = done.problems }
  ns.Options.Show(TM.PAGE)
  ns.Options.ShowTab(L["Test mode"])
  ns.Chat(ns.Format(L["Self-test done: {views} pages and tabs checked, {count} problem(s)."], { views = done.views, count = done.count }))
  return false
end

-- Shows the next page or tab; a page with no tab of that number moves on to the next page.
local function showNext()
  local page = run.list[run.i]
  if not page then return finish() end
  ns.Options.Show(page.key)
  local hasTab = ns.Options.ShowTab(run.tab)
  if run.tab > 1 and not hasTab then run.i, run.tab = run.i + 1, 1 return true end
  run.phase = "check"
  return true
end

-- Checks the view shown on the frame before (laid out by now), witnesses it, then asks for the next tab.
local function checkShown()
  local where = viewName()
  run.first, run.views = nil, run.views + 1
  checkView(where)
  ns.Witness("2.1", run.first == nil, where .. ": " .. tostring(run.first))
  run.tab, run.phase = run.tab + 1, "show"
  return true
end

-- One frame of the run (ns.Spread pauses it in a fight).
local function step()
  if not run then return false end
  if run.phase == "check" then return checkShown() end
  return showNext()
end

-- Run the self-test: refused in a fight and while a run is under way; otherwise starts on the first page.
function TM.SelfTest()
  if ns.InCombat() then return ns.Chat(L["The self-test waits until the fight is over."]) end
  if run or not TM.Active() then return end
  run = { list = ns.Options.NavOrder(), i = 1, tab = 1, phase = "show", views = 0, count = 0, problems = {} }
  ns.Chat(L["Self-test: opening each options page and tab in turn. Leave the window open until it says it is done."])
  ns.Spread("test mode self-test", step)
end
