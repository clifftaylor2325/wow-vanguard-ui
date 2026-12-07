-- The Chat page (/vg): the chat window, its tabs, its extras (with the game's own timestamp and
-- class-color settings), chat watch, the chat filter, history, the windows' sizes and the group board.
-- Core/Options.lua has the helpers and the page list.

local ADDON, ns = ...

local L = ns.L

local O = ns.Options
local moduleSettings, setting, reloadSetting, liveSetting, check, append = O.ModuleSettings, O.Setting, O.ReloadSetting, O.LiveSetting, O.Check, O.Append

-- get/set for one of the Chat module's settings, which it applies at once through its `method` (by
-- name: Refresh, ApplySize, ApplyFades...) while it runs.
local function chatLive(key, method)
  return liveSetting("Chat", key, function() local CH = ns.GetModule("Chat") if CH.settings then CH[method]() end end)
end

-- get/set for the Chat background strength: while Chat runs (switched off too, until the reload: it has no Disable) the
-- chat panels take it with the HUD surface beside them (CH.ApplyStrength); with Chat not running the surface (the bar
-- backing, the meter, the bags and menu bar) still follows the saved strength (T.SurfaceAlpha), so it is repainted alone.
local function strengthSetting()
  local get, set, initial = setting("Chat", "backdrop")
  -- Saves the strength, then repaints what shows it.
  local function apply(v)
    set(v)
    local CH = ns.GetModule("Chat")
    if CH.enabled == true then CH.ApplyStrength() else ns.Theme.Repaint() end
  end
  return get, apply, initial
end

-- The game's class-colored names in chat: always, never, or as each chat type is set.
local CLASS_NAMES = { { "0", L["Always"] }, { "1", L["Never"] }, { "2", L["As each chat type is set"] } }
-- chatClassColorOverride: "0" and "1" force class colors on or off; anything else leaves them to each chat type.
local function classNameChoice(v) return (v == "0" or v == "1") and v or "2" end
-- showTimestamps: "none" (or unset) is off, anything else a time format.
local function timestampChoice(v) return v or "none" end

-- Chat's text and bar, under the Chat header: the text size, how long lines stay, the tabs, the
-- hidden-until-hover bar and the bubbles over heads (on reload: the engine reuses its bubble
-- frames, and one already dressed keeps its look).
local function chatTextRows()
  local CH = ns.GetModule("Chat")
  return {
    { "subhead", L["Text"] },
    { "cycle", L["Chat text size (follows Text size)"], CH.SIZES, chatLive("textSize", "Refresh") },
    { "cycle", L["Chat text fades"], CH.LINE_FADES, chatLive("lineFade", "ApplyFades") },
    check(L["Text-only bubbles (reload)"], reloadSetting("ChatBubbles", "textOnly")),
    { "subhead", L["Tabs"] },
    check(L["Keep chat tabs visible"], chatLive("tabsVisible", "ApplyTabAlpha")),
    check(L["Hide the tab bar until hovered"], chatLive("barHover", "ApplyBarHover")),
  }
end

-- Chat's window: its background, its spot and its size, then its text and bar (chatTextRows).
local function chatWindowRows()
  local CH = ns.GetModule("Chat")
  return append({
    { "header", L["Chat"] },
    { "subhead", L["Window"] },
    O.ReloadRow(check(L["Chat background"], reloadSetting("Chat", "background"))),
    O.Under({ "cycle", L["Chat background strength"], CH.BACKDROPS, strengthSetting() }),
    check(L["Keep chat in its bottom-left spot (reload)"], reloadSetting("Chat", "place")),
    { "cycle", L["Chat window size"], CH.WINDOW_SCALES, chatLive("windowScale", "ApplySize") },
  }, chatTextRows())
end

-- The Copy tile's switch, then Find in chat and the Find tile's switch, together (each applies at once).
local function copyFindRows(CX)
  local CW = ns.GetModule("ChatWindows")
  return {
    check(L["Copy button in the chat's tab bar"], liveSetting("ChatExtras", "copy", CX.ApplyCopy)),
    { "button", L["Find in chat"], CW.AskFind },
    check(L["Find button in the chat's tab bar"], liveSetting("ChatWindows", "find", CW.ApplyFind)),
  }
end

-- Chat extras: links, the Copy and Find rows (copyFindRows), short channel names, the wheel, and the game's own
-- timestamp and class-color settings. Links and the buttons apply at once.
local function chatRows()
  local CX = ns.GetModule("ChatExtras")
  local rows = { { "header", L["Chat extras"] }, { "subhead", L["Links, copy and find"] }, check(L["Clickable web links in chat"], setting("ChatExtras", "links")) }
  append(rows, copyFindRows(CX))
  return append(rows, {
    { "subhead", L["Lines"] },
    check(L["Short channel names"], setting("ChatExtras", "shortChannels")),
    check(L["Ctrl + wheel jumps to top or bottom"], setting("ChatExtras", "ctrlScroll")),
    { "cycle", L["Chat timestamps (the game's setting)"], CX.TimestampChoices(), CX.CVarSetting("showTimestamps", timestampChoice) },
    { "cycle", L["Class-colored names in chat (the game's setting)"], CLASS_NAMES, CX.CVarSetting("chatClassColorOverride", classNameChoice) },
  })
end

-- Chat watch's switches: the channels it reads, its sound, its toast and the toast's auction price.
local function chatWatchSwitches(CW)
  return {
    { "subhead", L["Around you"] }, check(L["Numbered channels (General, Trade, LFG)"], CW.ChannelSetting("channel")),
    check(L["Say"], CW.ChannelSetting("say")), check(L["Yell"], CW.ChannelSetting("yell")),
    { "subhead", L["Guild, group and whispers"] }, check(L["Guild"], CW.ChannelSetting("guild")),
    check(L["Party and raid"], CW.ChannelSetting("party", "raid")), check(L["Whispers"], CW.ChannelSetting("whisper")),
    { "subhead", L["How it tells you"] },
    check(L["Sound"], setting("ChatWatch", "sound")), check(L["Toast"], setting("ChatWatch", "toast")),
    O.Under(check(L["Auction price on the toast"], setting("ChatWatch", "prices"))),
  }
end

-- A saved list's rows: its Add button, a hint while it is empty, then a Remove button per item.
-- spec: { add = a button row, items = the list, empty = the hint, remove = function(item) }.
local function listRows(spec)
  local rows = { spec.add }
  if #spec.items == 0 then rows[#rows + 1] = { "text", spec.empty } end
  for _, item in ipairs(spec.items) do
    rows[#rows + 1] = { "button", ns.Format(L["Remove: {item}"], { item = item }), function() spec.remove(item) end }
  end
  return rows
end

-- Chat watch: its prose, the phrases (listRows), then the switches.
local function chatWatchRows()
  local CW = ns.GetModule("ChatWatch")
  local rows = { { "header", L["Chat watch"] }, { "text", L["Phrases to watch for: a sound and a toast when one is said (all the words, in any order; in a fight, once it ends). Click the toast to whisper."] } }
  append(rows, listRows({ add = { "button", L["Add a phrase"], function() ns.AskText(L["Watch for"], CW.AddFromDialog, L["Add"]) end },
    items = moduleSettings("ChatWatch").phrases, empty = L["No phrases yet. Add one, such as LFM or a dungeon's name."], remove = CW.Remove }))
  return append(rows, chatWatchSwitches(CW))
end

-- Two lines of one text row, the second after a space, or the first alone when the second is empty (an empty row
-- would leave a blank gap in the card).
local function joinLines(first, second)
  return second == "" and first or (first .. " " .. second)
end

-- What the chat filter caught this session, by reason, the hint while caught lines are hidden, and the senders let
-- through with a button that filters them again: live lines, re-read each time the window shows or a setting changes.
local function chatFilterStatusRows(CF)
  return {
    { "text", function() return joinLines(CF.CaughtText(), CF.HiddenHint()) end },
    { "text", CF.LetThroughText },
    { "button", L["Filter them again"], CF.FilterAgain },
  }
end

-- Chat filter's words of your own: Add a word, then a Remove button per word (or a hint while there are none).
local function chatFilterWordRows(CF)
  return listRows({ add = { "button", L["Add a word"], function() ns.AskText(L["Filter lines with"], CF.AddFromDialog, L["Add"]) end },
    items = moduleSettings("ChatFilter").keywords, empty = L["No words of your own yet."], remove = CF.Remove })
end

-- The chat filter's switch per category this locale has words for, then a note when some categories have none
-- (their switches are not shown: nothing would be matched).
local function chatFilterCategoryRows(CF)
  local rows = {}
  for _, cat in ipairs(CF.Available()) do rows[#rows + 1] = check(cat.switch, setting("ChatFilter", cat.key)) end
  if #rows < #CF.CATEGORIES then rows[#rows + 1] = { "text", L["Some spam categories have no word list for your language yet, so their switches are not shown. Your own words and repeated lines still work."] } end
  return rows
end

-- Chat filter: the switches, where caught lines go, what it catches, what it caught (chatFilterStatusRows), then your
-- words, each part under its label.
local function chatFilterRows()
  local CF = ns.GetModule("ChatFilter")
  local changed = CF.Changed
  local rows = { { "header", L["Chat filter"] }, { "text", L["Spam in Trade and the other channels goes to a Filtered tab (click a sender there to let them through)."] },
    check(L["Filter chat"], liveSetting("ChatFilter", "on", changed)),
    { "cycle", L["Caught lines"], { { "tab", L["Go to the Filtered tab"] }, { "hide", L["Are hidden"] } }, liveSetting("ChatFilter", "mode", changed) } }
  append(append(rows, { { "subhead", L["What it catches"] } }), chatFilterCategoryRows(CF))
  append(rows, { check(L["Same line again within a minute"], setting("ChatFilter", "repeats")), { "subhead", L["Caught so far"] } })
  append(append(rows, chatFilterStatusRows(CF)), { { "subhead", L["Your words"] } })
  return append(rows, chatFilterWordRows(CF))
end

-- A width and a height slider for the main chat window and each floating window showing, added to rows.
local function chatSizeRows(CW, rows)
  for _, w in ipairs(CW.Sized()) do
    local wGet, wSet = CW.WidthSetting(w.frame)
    local hGet, hSet = CW.HeightSetting(w.frame)
    local window = { window = w.name }
    append(rows, { { "slider", ns.Format(L["{window}: width"], window), CW.WIDTH, wGet, wSet }, { "slider", ns.Format(L["{window}: height"], window), CW.HEIGHT, hGet, hSet } })
  end
  return rows
end

-- Chat windows: the game's lock, the movers for floating windows and the Move frames button, then a width and a height
-- for the main window and each floating window showing.
local function chatWindowsRows()
  local CW = ns.GetModule("ChatWindows")
  local rows = { { "header", L["Chat windows"] }, { "text", L["Size each chat window here instead of dragging its corner. Lock stops the game's drag."] },
    check(L["Lock chat windows"], CW.LockSetting()), check(L["Movers for floating windows (reload)"], reloadSetting("ChatWindows", "movers")),
    O.MoveFramesRow() }
  return chatSizeRows(CW, rows)
end

-- The Chat tabs card's Show switches, one per group of chat types, under a label where a set of them starts.
function O.ChatShowRows(CW)
  local rows = {}
  for _, g in ipairs(CW.GROUPS) do
    if g.label then rows[#rows + 1] = { "subhead", g.label } end
    rows[#rows + 1] = check(ns.Format(L["Show {channel}"], { channel = g[2] }), CW.GroupSetting(g[1]))
  end
  return rows
end

-- Chat tabs: pick a tab, make, rename or close one, and choose what it shows.
local function chatTabRows()
  local CW = ns.GetModule("ChatWindows")
  local rows = { { "header", L["Chat tabs"] }, { "text", L["Pick a tab, then rename or close it, or choose what it shows. Channels: right-click the tab, then Settings."] },
    { "cycle", L["Tab"], CW.TabChoices(), CW.TabSetting() },
    { "button", L["New chat tab"], CW.New },
    { "button", L["Rename this tab"], CW.AskRename },
    { "button", L["Close this tab"], CW.Close } }
  return append(rows, O.ChatShowRows(CW))
end

-- Chat history: the switch, how much is kept, whispers and a Clear button.
local function chatHistoryRows()
  local CHH = ns.GetModule("ChatHistory")
  return {
    { "header", L["Chat history"] }, { "text", L["Your chat comes back after a reload or the next login. Saved for this character only."] },
    check(L["Keep chat history"], setting("ChatHistory", "on")),
    O.Under({ "cycle", L["Lines kept per chat window"], CHH.LINE_CHOICES, setting("ChatHistory", "lines") }),
    O.Under({ "cycle", L["Keep lines for"], CHH.DAY_CHOICES, setting("ChatHistory", "days") }),
    O.Under(check(L["Keep whispers"], setting("ChatHistory", "whispers"))),
    { "button", L["Clear saved chat"], CHH.AskClear },
  }
end

-- The Chat page's cards, in the order players look for things: the chat window, its tabs, the extras (Copy and
-- Find together), chat watch, the chat filter, history and the windows' sizes; the group board's card comes
-- last (Modules/GroupBoard.lua adds it).
local CHAT_CARDS = { chatWindowRows, chatTabRows, chatRows, chatWatchRows, chatFilterRows, chatHistoryRows, chatWindowsRows }

-- The Chat page's rows: each card's (CHAT_CARDS), in order.
local function chatPageRows()
  local rows = {}
  for _, card in ipairs(CHAT_CARDS) do append(rows, card()) end
  return rows
end

O.AddPage({ key = "chat", title = L["Chat"], icon = "NavChat", order = 82, rows = chatPageRows })
