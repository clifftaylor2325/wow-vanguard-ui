-- Auction workbench, the shell (Modules/AuctionHelper.lua holds the search queue, the scan and the cards' build
-- order): the page host Vanguard lays over the game's auction window, and the page row that opens it.
--   * The host is a frame of Vanguard's own, a child of the window over its content area (under the title, above the
--     money line), opaque and taking the mouse, so no click reaches the game's page under it. It is in the HIGH strata
--     because the game's list rows have frames of that strata (the favorite star); the game's own dialogs and
--     Vanguard's menus are higher still. One page shows on it at a time: Lists (the Lists pane with the scan, and
--     the list shown) or Posting (the bench, Modules/AuctionBench.lua), each registered with AH.AddPage.
--   * The page row is three tabs, Lists, Posting and Ledger, beside the game's own tabs (it is anchored to the last of them, which
--     is only read). The game's tabs stay where they are, visible and working (design D14): picking one of them,
--     or anything else that sets the window's display mode (a search opened in the game's list, the house opening), puts
--     the host away and the game's page shows as it always did. The game's own page stays shown and live beneath the host
--     meanwhile: it is never hidden, moved or told anything.
--   * What the helper writes to the game's window (AuctionHouseFrame): nothing. No field, no entry in its Tabs list or
--     its tabsForDisplayMode lookup, no tab count (design D5 (b); the test "the game's window gets no write from
--     Vanguard's pages" in scripts/tests/auction.test.mjs fails on one). It installs post-hooks with hooksecurefunc
--     (SetDisplayMode and UpdateTitle here, SetPostItem in AuctionSell.lua), which run the game's own method first;
--     it calls the window's SetTitle to name the title for a page and its UpdateTitle to have the game's title back, and
--     reads its Tabs list for the row's place. The hooks and those two calls change no state of the window's own.
--   * What closing the house forgets: each page registers that with AH.OnClose, and AH.OnClosed (AuctionHelper.lua) runs
--     them, so it knows no page's state.
--
-- Standing rules here: nothing protected is touched (showing and hiding Vanguard's own frames is allowed in a fight, and
-- the window's SetTitle and UpdateTitle are plain Lua), and a page row or host that cannot be placed is not built at
-- all (AH.NoTabRow says so in chat).

local ADDON, ns = ...
local L = ns.L

local T = ns.Theme
local AH = ns.GetModule("AuctionHelper")

-- The host's strata and its frame level over the window's (above the game's page frames; below the game's own dialog
-- overlay and buy dialog at 1000).
AH.HOST_STRATA, AH.HOST_LEVEL = "HIGH", 500
-- The pages by place: Lists first, Posting second, Ledger third.
AH.LISTS, AH.POSTING, AH.LEDGER = 1, 2, 3
-- The page row: the room between the game's last tab and the row, and between the row's tabs; a tab's air each side of its name.
AH.ROW_GAP, AH.TAB_GAP, AH.TAB_PAD = T.SPACE.col, T.SPACE.tight, T.SPACE.gap

-- What closing the house forgets -----------------------------------------------------------------

-- The functions registered to run when the house closes (AH.OnClose), in the order registered.
AH.closers = {}

-- Registers fn to run when the auction house closes: a page's own state that must not outlive the visit.
function AH.OnClose(fn)
  table.insert(AH.closers, fn)
end

-- Runs every registered function; one that fails is reported and the rest still run.
function AH.RunClosers()
  for _, fn in ipairs(AH.closers) do ns.Try("auction house closed", fn) end
end

-- The host ------------------------------------------------------------------------------------

-- Puts the host over the window's content area, in the strata and level that keep it above the game's pages.
local function placeHost(h, w)
  h:SetPoint("TOPLEFT", w, "TOPLEFT", AH.PAGE_X, -AH.PAGE_TOP)
  h:SetPoint("BOTTOMRIGHT", w, "BOTTOMRIGHT", -AH.PAGE_X, AH.PAGE_BOTTOM)
  h:SetFrameStrata(AH.HOST_STRATA)
  h:SetFrameLevel(AH.HOST_LEVEL)
end

-- The wheel over the host's own background goes nowhere (the game's lists beneath would scroll otherwise); the pages'
-- tables take it where they are.
local function swallowWheel() end

-- The host frame over the window w: opaque, taking the mouse and the wheel, hidden until a page is picked.
function AH.BuildHost(w)
  local h = CreateFrame("Frame", "Vanguard_AuctionHost", w)
  placeHost(h, w)
  T.Panel(h, { noBorder = true, noSheen = true, alpha = T.ALPHA.opaque })
  h:EnableMouse(true)
  h:EnableMouseWheel(true)
  h:SetScript("OnMouseWheel", ns.Guard("wheel over the auction host", swallowWheel))
  h:Hide()
  AH.host = h
  return h
end

-- A page on the host: a frame filling it, hidden until picked.
function AH.NewPage(name)
  local f = CreateFrame("Frame", name, AH.host)
  f:SetAllPoints()
  f:Hide()
  return f
end

-- Registers a page: its name (its tab on the page row, and the window's title while it shows) and its frame.
function AH.AddPage(name, f)
  f.vgTitle = name
  table.insert(AH.pages, f)
end

-- The page row ------------------------------------------------------------------------------------

-- Marks the tab of the page showing (its look and its caption's colour); none is marked while the game's page shows.
local function paintTabs()
  for i, tab in ipairs(AH.tabs) do
    local showing = i == AH.hostPage
    T.SetChecked(tab, showing)
    T.Tab(tab)
    T.Color(tab.label, showing and "text" or "text2")
  end
end

-- Shows page i on the host (the others hide) and names the window for it. The game's own page stays shown beneath; searches held for an item
-- opened in its list go on, as the host now covers that list.
function AH.ShowPage(i)
  AH.hostPage = i
  if i ~= AH.POSTING then AH.CancelMultisell() end
  AH.host:Show()
  for n, f in ipairs(AH.pages) do f:SetShown(n == i) end
  paintTabs()
  AuctionHouseFrame:SetTitle(AH.pages[i].vgTitle)
  AH.ReleaseHeld()
end

-- Puts the host away, so the game's page shows, and has the game name the title again.
function AH.HidePage()
  if not AH.hostPage then return end
  AH.CancelMultisell()
  AH.hostPage = nil
  AH.host:Hide()
  paintTabs()
  AuctionHouseFrame:UpdateTitle()
end

-- One tab on the row: a theme tab with its caption, dressed as the game's own bottom tabs are (a box when not picked, joined
-- to the window when picked: a bare caption read as plain text beside them), as tall as they are and as wide as the caption
-- needs (shrunk, then cut, when the row has no more room), picking page i.
local function newTab(row, i, name, height)
  local tab = CreateFrame("Button", nil, row)
  tab:SetHeight(height)
  T.Tab(tab, { joined = true })
  tab.label = T.Text(tab:CreateFontString(nil, "OVERLAY"), "label", "text2")
  tab.label:SetText(name)
  tab.label:SetPoint("CENTER")
  tab:SetWidth(math.ceil(T.FullWidth(tab.label)) + 2 * AH.TAB_PAD)
  T.FitText(tab.label, tab, AH.TAB_PAD)
  tab:SetScript("OnClick", ns.Guard("click auction page tab", function() AH.ShowPage(i) end))
  return tab
end

-- Lays the tabs left to right on the row, AH.TAB_GAP apart, and sizes the row to them.
local function layTabs(row, height)
  local x = 0
  for _, tab in ipairs(AH.tabs) do
    tab:SetPoint("TOPLEFT", x, 0)
    x = x + tab:GetWidth() + AH.TAB_GAP
  end
  row:SetSize(x - AH.TAB_GAP, height)
end

-- The height of the game's tab: the row's tabs match it (T.CONTROL_H when the client gives none).
local function tabHeight(tab)
  local h = ns.PlainNumber(tab:GetHeight())
  return h and h > 0 and h or T.CONTROL_H
end

-- The page row beside the game's tabs: its tabs (AH.tabs, one per page, in AH.pages' order), the row anchored to the last of the
-- window's own tabs, AH.ROW_GAP from it, tops level.
function AH.BuildPageRow(w)
  local row, last = CreateFrame("Frame", "Vanguard_AuctionPages", w), w.Tabs[#w.Tabs]
  local height = tabHeight(last)
  AH.tabs = {}
  for i, f in ipairs(AH.pages) do AH.tabs[i] = newTab(row, i, f.vgTitle, height) end
  layTabs(row, height)
  row:SetPoint("TOPLEFT", last, "TOPRIGHT", AH.ROW_GAP, 0)
  paintTabs()
  return row
end

-- The window ------------------------------------------------------------------------------------

-- Whether the window is the one this client gives: its tab row to place ours beside, and the three methods the hooks and
-- the title need.
local function hasWindow(w)
  if type(w) ~= "table" or type(w.Tabs) ~= "table" or #w.Tabs == 0 then return false end
  return type(w.SetDisplayMode) == "function" and type(w.UpdateTitle) == "function" and type(w.SetTitle) == "function"
end

-- Whether the window's display mode is one of the game's sell pages, which a bag click sets before its SetPostItem hook
-- runs: a multisell then still runs (the hook's AH.TakeItem refuses the item), so Posting stays shown and nothing is
-- cancelled. Needs an in-game check: the order of the game's calls here is read from its source, not seen.
local function sellMode(mode)
  local modes = AuctionHouseFrameDisplayMode
  return type(modes) == "table" and mode ~= nil and (mode == modes.ItemSell or mode == modes.CommoditiesSell)
end

-- The window's display mode was set (by its own tab, a bag click, a search opened in its list, or the house opening): the
-- host steps aside, the page shown is kept (AH.lastPage) so a bag click can bring Posting back (AH.KeepSelling), and
-- the helper follows the mode (AH.OnGameMode); a commodity's quote on the buy strip is given up (AH.LeaveBuy).
local function onDisplayMode(_, mode)
  if AH.Multisell() and sellMode(mode) then return AH.OnGameMode(mode) end
  AH.lastPage = AH.hostPage
  AH.HidePage()
  AH.LeaveBuy()
  AH.OnGameMode(mode)
end

-- The window named its title: a page's name while the host shows one.
local function onTitle(w)
  local page = AH.pages[AH.hostPage or 0]
  if page then w:SetTitle(page.vgTitle) end
end

-- A bag click the Sell card took while Posting was open: the game showed its own sell page for the item, so Posting shows again.
function AH.KeepSelling()
  if AH.lastPage == AH.POSTING and not AH.hostPage then AH.ShowPage(AH.POSTING) end
end

-- No window this client knows (its tab row or methods missing): said once in chat, and nothing is built.
function AH.NoTabRow()
  if not AH.saidNoTabs then ns.Chat(ns.Format(L["The auction house window has no tab row this client knows, so the {lists} and {posting} tabs can't be added (/vg errors says if something failed)."], { lists = AH.TAB_NAMES[1], posting = AH.TAB_NAMES[2] })) end
  AH.saidNoTabs = true
  return false
end

-- The host, with its pages built by build(), the page row and the two hooks, on the game's window. False, with a word in chat,
-- when the window is not one this client knows.
function AH.BuildWorkbench(build)
  local w = AuctionHouseFrame
  if not hasWindow(w) then return AH.NoTabRow() end
  AH.BuildHost(w)
  AH.pages = {}
  build()
  AH.BuildPageRow(w)
  hooksecurefunc(w, "SetDisplayMode", ns.Guard("hook SetDisplayMode", onDisplayMode))
  hooksecurefunc(w, "UpdateTitle", ns.Guard("hook UpdateTitle", onTitle))
  return true
end

-- The house closed: the page shown is put away (the game names the title again: its next opening sets the Buy mode, which is
-- the mode it is in already, and so names nothing) and the page before it is forgotten.
function AH.ForgetPage()
  AH.lastPage = nil
  AH.HidePage()
end

AH.OnClose(AH.ForgetPage)
