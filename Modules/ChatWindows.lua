-- Chat windows: set each chat window's size and lock from the Chat page
-- (/vg), without the game's Edit Mode. A window's width and height are
-- sliders; Lock chat windows is the game's own lock; Move floating windows
-- makes each window you have pulled out of the dock a /vg unlock handle like
-- the main chat window. The game keeps what you set with its own chat layout
-- save. Messages are never touched.

local ADDON, ns = ...
local L = ns.L

local CW = ns.Module("ChatWindows", { defaults = { movers = false, find = true }, live = true })

-- The sliders' ranges (width, height) in units.
CW.WIDTH = { min = 250, max = 900, step = 10, format = function(v) return string.format("%d", math.floor(v + 0.5)) end }
CW.HEIGHT = { min = 80, max = 600, step = 10, format = function(v) return string.format("%d", math.floor(v + 0.5)) end }

-- The chat window count on this client.
local function windowCount()
  return NUM_CHAT_WINDOWS or 10
end

-- The game's name for chat window i, or nil when it is not in use.
local function windowName(i)
  if type(GetChatWindowInfo) ~= "function" then return nil end
  local name = GetChatWindowInfo(i)
  return type(name) == "string" and name ~= "" and name or nil
end

-- Whether window i sits in the dock (the game's docked flag, GetChatWindowInfo's ninth value).
local function docked(i)
  local flag = select(9, GetChatWindowInfo(i))
  return flag ~= nil and flag ~= 0 and flag ~= false
end

-- The chat windows in use for which keep(i, frame) holds, as records { index, frame, name }.
local function windowsWhere(keep)
  local out = {}
  for i = 1, windowCount() do
    local frame, name = _G["ChatFrame" .. i], windowName(i)
    if name and type(frame) == "table" and keep(i, frame) then out[#out + 1] = { index = i, frame = frame, name = name } end
  end
  return out
end

-- The chat windows in use and showing (the floating movers): records { index, frame, name }.
function CW.Shown()
  return windowsWhere(function(_, frame) return frame:IsShown() end)
end

-- The windows the size sliders size: the main window (every docked window takes its size, as the
-- game's own resize grip on a docked tab sizes the main one) and each floating window showing.
function CW.Sized()
  return windowsWhere(function(i, frame) return i == 1 or (frame:IsShown() and not docked(i)) end)
end

-- The chat windows in use, showing or in the dock behind the selected tab (the game hides every
-- docked window but that one; a closed window is neither): Find, the Tab choice and the lock.
function CW.Windows()
  return windowsWhere(function(i, frame) return frame:IsShown() or docked(i) end)
end

-- The window's width as a plain number.
local function widthOf(frame)
  return ns.PlainNumber(frame:GetWidth()) or 0
end

-- The window's height as a plain number.
local function heightOf(frame)
  return ns.PlainNumber(frame:GetHeight()) or 0
end

-- Saves the window's size and spot in the game's chat layout (where the client can).
local function remember(frame)
  if type(FCF_SavePositionAndDimensions) == "function" then FCF_SavePositionAndDimensions(frame) end
end

-- Saves the window's new size: in the game's chat layout, and for the main window (whose size the game's Edit Mode
-- sets again at every UI load) as the size Chat keeps for this character and puts back.
local function sized(frame)
  remember(frame)
  if frame == _G.ChatFrame1 then ns.GetModule("Chat").KeepSize(widthOf(frame), heightOf(frame)) end
end

-- get/set for one window's width (its height kept as it is).
function CW.WidthSetting(frame)
  return function() return widthOf(frame) end, function(v)
    frame:SetSize(v, heightOf(frame))
    sized(frame)
  end
end

-- get/set for one window's height (its width kept as it is).
function CW.HeightSetting(frame)
  return function() return heightOf(frame) end, function(v)
    frame:SetSize(widthOf(frame), v)
    sized(frame)
  end
end

-- Whether the game has chat window 1 (and so the dock) locked.
local function locked()
  if type(GetChatWindowInfo) ~= "function" then return false end
  local lock = select(8, GetChatWindowInfo(1))
  return lock == true or lock == 1
end

-- get/set for the game's own chat lock (every window in use, docked ones behind another tab too, as
-- the game's own docked lock does).
function CW.LockSetting()
  return locked, function(v)
    if type(FCF_SetLocked) ~= "function" then return end
    for _, w in ipairs(CW.Windows()) do FCF_SetLocked(w.frame, v) end
  end
end

-- Whether window i is pulled out of the dock (the main window never is).
local function floating(i)
  return i > 1 and not docked(i)
end

-- Keeps a floating window where its mover put it (offsets divided by the window's scale, as the mover does).
local function pinTo(frame, key)
  ns.Pin(frame, function(f)
    local point, relPoint, x, y = ns.MoverPoint(key)
    local scale = f:GetScale() or 1
    f:ClearAllPoints()
    ns.SetPointRaw(f, point, UIParent, relPoint, x / scale, y / scale)
  end)
end

-- The floating windows made handles while the module runs: the game's chat frame -> its mover key.
CW.floating = {}

-- Makes a floating window a /vg unlock handle, kept where it is put; none while the client hides where it stands.
local function floatingMover(window)
  local frame, key = window.frame, "chat" .. window.index
  local point, _, relPoint, x, y = ns.PlainPoint(frame, 1)
  if not (point and x and y) then return end
  local m = ns.Mover(frame, key, ns.Format(L["Chat: {tab}"], { tab = window.name }), { point, relPoint, x, y })
  m.insets = ns.GetModule("Chat").ClampInsets(frame)
  pinTo(frame, key)
  CW.floating[frame] = key
end

-- Gives the floating windows back to the game: their handles leave unlock mode (their saved spots kept, for the next
-- start) and their pins let go, so the game places them again. The windows are the game's and are never hidden here.
local function releaseFloating()
  for frame, key in pairs(CW.floating) do
    ns.ReleaseMover(key)
    ns.Unpin(frame)
  end
  CW.floating = {}
end

-- The game docks a window (its tab dropped into the dock; FCF_DockFrame ends in FCFDock_AddChatFrame, which clears
-- its anchors and sets them all to the dock's): its handle and pin let go, or the next pin run would pull the
-- docked window back out to its old spot. Its saved spot is forgotten (scale and opacity stay), so a window pulled out
-- again, or a new tab on a closed window's number, stays where the game or the player puts it after the next reload.
local function letDocked(frame)
  local key = CW.floating[frame]
  if not key then return end
  ns.ReleaseMover(key)
  ns.ForgetMoverPoint(key)
  ns.Unpin(frame)
  CW.floating[frame] = nil
end

-- Hooks FCF_DockFrame, through a gate that installs the hook once a session and is inert while the module is off.
local function watchDocking(scope)
  if type(hooksecurefunc) ~= "function" or type(FCF_DockFrame) ~= "function" then return end
  scope:Gate("dock frame", letDocked, function(gate) hooksecurefunc("FCF_DockFrame", ns.Guard("hook FCF_DockFrame", gate)) end)
end

-- Builds the Chat page again on the next frame, once the game has finished with its chat windows.
local function rebuildPageSoon()
  ns.Soon("chat page", function() ns.Options.RebuildPage("chat") end)
end

-- The game opens a chat window (a tab's Create New Window): the Chat page offers it in its Tab choice and size rows.
-- Hooks FCF_OpenNewWindow through a gate, and rebuilds the page once the game has named and docked the window (not set
-- as the tab being edited: the player may be editing another one).
local function watchNewWindows(scope)
  if type(hooksecurefunc) ~= "function" or type(FCF_OpenNewWindow) ~= "function" then return end
  scope:Gate("new window", rebuildPageSoon,
    function(gate) hooksecurefunc("FCF_OpenNewWindow", ns.Guard("hook FCF_OpenNewWindow", gate)) end)
end

-- The game saved a window's size and spot (the end of a tab drop, FCF_StopDragging; the resize grip's release): a floating
-- window with a handle keeps where it was put, or the next pin run (Edit Mode closing) would put it back where the
-- handle still was. The offsets are multiplied by the window's scale, as the pin divides them.
local function keepDropped(frame)
  local key = CW.floating[frame]
  if not key then return end
  local point, _, relPoint, x, y = ns.PlainPoint(frame, 1)
  if not (point and x and y) then return end
  local scale = ns.PlainNumber(frame:GetScale()) or 1
  ns.SetMoverPoint(key, point, relPoint, x * scale, y * scale)
end

-- Hooks FCF_SavePositionAndDimensions (forever Blizzard_ChatFrameBase/Mainline/FloatingChatFrame.lua :1417, and the resize
-- grip in FloatingChatFrame.xml :478-497), through the same gate as the docking hook.
local function watchSaved(scope)
  if type(hooksecurefunc) ~= "function" or type(FCF_SavePositionAndDimensions) ~= "function" then return end
  scope:Gate("chat layout saved", keepDropped, function(gate)
    hooksecurefunc("FCF_SavePositionAndDimensions", ns.Guard("hook FCF_SavePositionAndDimensions", gate))
  end)
end

-- A floating window closed from its tab menu (FCF_Close never docks it, so FCF_DockFrame does not run): its handle and
-- pin let go. The game closes the fallback window when it gives one.
local function letClosed(frame, fallback)
  letDocked(fallback or frame)
end

-- Tabs ------------------------------------------------------------------------------------

-- The message groups a tab can show or hide: each row lists the game groups one switch stands for.
CW.GROUPS = {
  { { "SAY" }, L["Say"], label = L["Around you"] }, { { "YELL" }, L["Yell"] }, { { "WHISPER", "BN_WHISPER" }, L["Whispers"] },
  { { "EMOTE" }, L["Emotes"] },
  { { "GUILD" }, L["Guild"], label = L["Guild and group"] }, { { "OFFICER" }, L["Officer"] },
  { { "PARTY", "PARTY_LEADER" }, L["Party"] }, { { "RAID", "RAID_LEADER", "RAID_WARNING" }, L["Raid"] },
  { { "LOOT" }, L["Loot"], label = L["The game"] }, { { "SYSTEM" }, L["System messages"] },
}
-- The longest tab name.
CW.MAX_NAME = 16

-- The window being edited on the Chat page (a chat window number; the main window when unset or gone).
function CW.Editing()
  local windows = CW.Windows()
  for _, w in ipairs(windows) do
    if w.index == CW.editing then return w.index, w.frame, w.name end
  end
  local main = windows[1] or {}
  return main.index, main.frame, main.name
end

-- How many times the game closed each chat window (frame -> count): the game gives a closed window's number, and its
-- frame, to the next tab made, so a Rename box tells its tab from a new one on the same number by the count.
CW.closings = {}

-- The game closed a chat window (FCF_Close, through ns.OnChatWindowClosed; it closes the fallback window when it
-- gives one): its close is counted, and when it was the tab picked on the Chat page, the pick goes and the page is
-- built again, so its picker and Show switches name the tab they act on.
local function windowClosed(frame, fallback)
  local closed = fallback or frame
  if type(closed) ~= "table" then return end
  CW.closings[closed] = (CW.closings[closed] or 0) + 1
  if CW.editing == nil or closed ~= _G["ChatFrame" .. CW.editing] then return end
  CW.editing = nil
  rebuildPageSoon()
end

-- Watched from load whether or not the module runs, as Chat history's and the Filtered tab's watches are: the Chat
-- page's tab card shows either way. FCF_Close is the game's own (Blizzard_ChatFrameBase, loaded before any addon).
ns.OnChatWindowClosed("tab picker", windowClosed)

-- get/set for the tab picker: the choices are the windows in use; a pick rebuilds the page.
function CW.TabSetting()
  return function() return (CW.Editing()) end,
    function(v) CW.editing = v ns.Options.RebuildPage("chat") end
end

-- The windows in use as choices { index, name } (positional: the options cycle reads them by place).
function CW.TabChoices()
  local out = {}
  for _, w in ipairs(CW.Windows()) do out[#out + 1] = { w.index, w.name } end
  return out
end

-- Runs a chat window's message-group call (Contains, Add or Remove) and returns its answer: the window's own
-- method, else the old ChatFrame_<call> global, which the client keeps only with its deprecated chat calls loaded.
local function groupCall(frame, call, group)
  local fn = frame and (frame[call .. "MessageGroup"] or _G["ChatFrame_" .. call .. "MessageGroup"])
  if type(fn) == "function" then return fn(frame, group) end
end

-- Whether a tab shows any game group in the list: a tab mixed through the game's own settings (whispers
-- without Battle.net ones, say) still shows that kind of message, so its switch reads on.
local function showsAny(frame, groups)
  for _, g in ipairs(groups) do
    if groupCall(frame, "Contains", g) == true then return true end
  end
  return false
end

-- Shows or hides every game group in the list on a tab.
local function setEvery(frame, groups, shown)
  for _, g in ipairs(groups) do groupCall(frame, shown and "Add" or "Remove", g) end
end

-- get/set for whether the edited tab shows a switch's game groups (on while it shows any; set adds or removes them all).
function CW.GroupSetting(groups)
  return function()
    return showsAny(select(2, CW.Editing()), groups)
  end, function(v)
    setEvery(select(2, CW.Editing()), groups, v)
  end
end

-- A text's first `count` characters, cut on whole UTF-8 characters (string.sub counts bytes, and
-- a cut inside a letter would leave half of it).
local function firstChars(text, count)
  local out = {}
  for ch in text:gmatch("[\1-\127\194-\244][\128-\191]*") do
    if #out == count then break end
    out[#out + 1] = ch
  end
  return table.concat(out)
end

-- A tab name as typed: trimmed, with no escape codes, at most CW.MAX_NAME characters (or nil).
function CW.CleanName(text)
  local name = firstChars((type(text) == "string" and text or ""):gsub("|", ""):match("^%s*(.-)%s*$"), CW.MAX_NAME)
  return name ~= "" and name or nil
end

-- One of the game's tab-menu entries by the name the game's menu shows: both clients build the menu from global
-- strings (Blizzard_ChatFrameBase/Mainline/FloatingChatFrame.lua, CreateButton(NEW_CHAT_WINDOW ...) and
-- CreateButton(CLOSE_CHAT_WINDOW ...)); Vanguard's own words for it on a client without the global.
local function menuEntry(name, fallback)
  if type(name) == "string" then return name end
  return fallback
end

-- Points to the game's own tab menu for a new tab. Vanguard does not make the window: the game's FCF_OpenNewWindow
-- writes the new window's channel lists (and the last active edit box) from whoever calls it, and the game's
-- channel-message code then reads those fields on every line (taint). The Tab picker lists the window once it exists.
function CW.New()
  local entry = menuEntry(NEW_CHAT_WINDOW, L["Create New Window"])
  ns.Chat(ns.Format(L["To make a chat tab, right-click the main chat tab and choose {entry}. It then shows in the Tab picker here."], { entry = entry }))
end

-- The frame of chat window `index` while it is in use (shown or docked), else nil.
local function windowInUse(index)
  for _, w in ipairs(CW.Windows()) do
    if w.index == index then return w.frame end
  end
end

-- Renames chat window `index`, the tab the Rename box was opened for when the window had been closed `closes` times;
-- a tab closed since (even with a new tab on its number) renames nothing: the box closes and chat says so.
function CW.Rename(text, index, closes)
  local name, frame = CW.CleanName(text), windowInUse(index)
  if not frame or CW.closings[frame] ~= closes then ns.HideText() return ns.Chat(L["That tab was closed, so nothing was renamed."]) end
  if not (name and type(FCF_SetWindowName) == "function") then return ns.Chat(L["Type a name for the tab."]) end
  FCF_SetWindowName(frame, name)
  ns.HideText()
  ns.Options.RebuildPage("chat")
end

-- The Rename this tab button: asks a name for the tab picked at the click, which the box's button renames.
function CW.AskRename()
  local index, frame = CW.Editing()
  local closes = frame and CW.closings[frame]
  ns.AskText(L["New name for this tab"], function(text) CW.Rename(text, index, closes) end, L["Rename"])
end

-- Whether the game never lets this window be closed (the main tab, the Combat Log, voice transcription): its
-- own tab menu offers no Close for them, and nothing brings one back once closed.
local function isBuiltin(frame)
  return type(IsBuiltinChatWindow) == "function" and IsBuiltinChatWindow(frame) == true
end

-- Points to the tab's own menu for closing it. Vanguard does not close the window: the game's close calls write the
-- closed window's chat-type and channel lists (and the main window's) from addon code, and the next tab on that
-- number then starts out tainted.
local function sendToTabMenu()
  local entry = menuEntry(CLOSE_CHAT_WINDOW, L["Close Chat Window"])
  ns.Chat(ns.Format(L["To close a chat tab, right-click its tab and choose {entry}. The game gives its chat back to the main window."], { entry = entry }))
end

-- The Close this tab button: never the main tab or another of the game's own, which the game's menu has no Close
-- for; any other tab is closed from its own tab menu.
function CW.Close()
  local index, frame = CW.Editing()
  if not frame or index == 1 then return ns.Chat(L["The main chat tab can't be closed."]) end
  if isBuiltin(frame) then return ns.Chat(L["The game's own chat tabs can't be closed."]) end
  sendToTabMenu()
end

-- Find ------------------------------------------------------------------------------------

-- At most this many lines are listed (the newest).
CW.MAX_FOUND = 200

-- A line as plain lower-case text for matching (links and colors reduced to their words).
local function plain(text)
  return ns.Lower(ns.GetModule("ChatExtras").Plain(text))
end

-- Every readable line of a window as { text }: lines the game hides are left out.
local function frameLines(frame)
  local out, count = {}, type(frame.GetNumMessages) == "function" and ns.PlainNumber(frame:GetNumMessages()) or 0
  for i = 1, count do
    local text = frame:GetMessageInfo(i)
    if type(text) == "string" and not ns.IsSecret(text) then out[#out + 1] = text end
  end
  return out
end

-- Whether a window shows this saved line: as saved, as Vanguard rewrote it, or with its line numbers zeroed as a restore puts it back.
local function shownAlready(shown, text)
  local CHH, CX = ns.GetModule("ChatHistory"), ns.GetModule("ChatExtras")
  local restored = CHH.Unnumbered(text)
  return shown[text] or shown[CX.Rewrite(text)] or shown[restored] or shown[CX.Rewrite(restored)]
end

-- Whether Chat history is switched on (the module running and its switch set; its settings are nil when the module was off at login).
local function historyOn()
  return ns.ModuleLive("ChatHistory") and ns.Settings("ChatHistory", ns.GetModule("ChatHistory").defaults).on == true
end

-- Lines saved for the next login (Modules/ChatHistory.lua) that no window shows any more (as saved, or as Vanguard rewrote it on screen), oldest first.
-- None while Chat history is off.
local function savedLines(shown)
  local out, CHH = {}, ns.GetModule("ChatHistory")
  if not historyOn() then return out end
  local store = CHH.Store()
  for i = 1, windowCount() do
    for _, line in ipairs(type(store[i]) == "table" and store[i] or {}) do
      local text = select(5, CHH.Unpack(line))
      if text and not shownAlready(shown, text) then out[#out + 1] = text end
    end
  end
  return out
end

-- Whether a temporary window (a whisper pop-out) is in use: the game marks it so, or it is docked or showing. A closed
-- one keeps its frame, hidden and no longer marked, for the next pop-out to reuse (forever
-- Blizzard_ChatFrameBase/Mainline/FloatingChatFrame.lua FCF_OpenTemporaryWindow :886, :920; FCF_Close :1788-1791).
local function temporaryInUse(frame)
  return frame.inUse == true or frame.isDocked ~= nil or (type(frame.IsShown) == "function" and frame:IsShown())
end

-- The windows Find reads: every window in use, then each temporary window in use (CHAT_FRAMES past the permanent ones,
-- ChatFrame11 and up: a whisper sent to a pop-out is in no other window).
local function searchedFrames()
  local out = {}
  for _, w in ipairs(CW.Windows()) do out[#out + 1] = w.frame end
  local names = type(CHAT_FRAMES) == "table" and CHAT_FRAMES or {}
  for i = windowCount() + 1, #names do
    local frame = _G[names[i]]
    if type(frame) == "table" and temporaryInUse(frame) then out[#out + 1] = frame end
  end
  return out
end

-- Every line to look through, oldest first: the saved ones no window shows, then each window's own.
local function allLines()
  local shown, all = {}, {}
  for _, frame in ipairs(searchedFrames()) do
    for _, text in ipairs(frameLines(frame)) do shown[text] = true all[#all + 1] = text end
  end
  local saved = savedLines(shown)
  for _, text in ipairs(all) do saved[#saved + 1] = text end
  return saved
end

-- The lines holding `needle` (lower-case), the newest CW.MAX_FOUND, as plain text.
function CW.Search(needle)
  local found = {}
  for _, text in ipairs(allLines()) do
    if plain(text):find(needle, 1, true) then found[#found + 1] = ns.GetModule("ChatExtras").Plain(text) end
  end
  return { unpack(found, math.max(1, #found - CW.MAX_FOUND + 1)) }
end

-- Finds a word in the chat and the saved history, for the find box: the line that says how many,
-- and the lines with each match in the accent's text colour. An empty word says so in chat and
-- gives nothing (the box keeps its last lines).
function CW.Find(query)
  local needle = ns.Lower((type(query) == "string" and query or ""):match("^%s*(.-)%s*$"))
  if needle == "" then ns.Chat(L["Type something to find."]) return end
  local found = CW.Search(needle)
  local CX = ns.GetModule("ChatExtras")
  local patterns = { CX.Escape(needle) }
  for i, line in ipairs(found) do found[i] = CX.Marked(line, patterns) end
  local title = #found == 1 and L['Chat: 1 line with "{word}"'] or L['Chat: {count} lines with "{word}"']
  return ns.Format(title, { count = #found, word = needle }), table.concat(found, "\n")
end

-- Opens the find box (Core/Dialog.lua): the word goes in the field at its top, the lines found under it.
function CW.AskFind()
  ns.ShowFind(L["Find in chat"], CW.Find)
end

-- A small Find button in the main chat window's tab bar, left of the Copy button.
local function addFindButton()
  local frame = _G.ChatFrame1
  if type(frame) ~= "table" then return nil end
  return ns.GetModule("Chat").AddBarButton(frame, "Find", "click find in chat", CW.AskFind)
end

-- Shows or hides the Find button as its switch is set (made now when it was off at login), at once
-- (Modules/Chat.lua CH.ApplyBarButton).
function CW.ApplyFind()
  CW.findButton = ns.GetModule("Chat").ApplyBarButton(CW.findButton, CW.settings.find == true, addFindButton)
end

-- The module switched off (Core/Modules.lua): the Find button goes from the tab bar, and the floating windows' handles
-- and pins go with it (the windows are the game's own frames, so the scope, which hides what it holds, never gets them).
function CW.Disable()
  if CW.findButton then ns.GetModule("Chat").ApplyBarButton(CW.findButton, false, addFindButton) end
  releaseFloating()
end

-- Module entry point (Core/Modules.lua): the scope holds only the docking hook (the Find button is made once and
-- shown by its switch; the floating windows' movers are the game's frames, let go by Disable).
function CW.Enable(settings, scope)
  CW.settings = settings
  CW.ApplyFind()
  watchNewWindows(scope)
  if not settings.movers then return end
  watchDocking(scope)
  watchSaved(scope)
  ns.OnChatWindowClosed("windows", letClosed)
  for _, window in ipairs(CW.Shown()) do
    if floating(window.index) then floatingMover(window) end
  end
end
