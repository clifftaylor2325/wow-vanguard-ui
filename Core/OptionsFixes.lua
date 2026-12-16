-- Common problems: the last tab of the General page lists problems players often have, each in a player's words with
-- the setting or button that already fixes it (docs/design/PLAYER-NEEDS.md, E1). A row opens its fix: the options
-- window on the fix's page and tab, scrolled to its row and marked, as a search hit does (O.OpenHit). Nothing here
-- changes a setting. /vg fix opens the tab, and setup's All set step points to it.

local ADDON, ns = ...

local L = ns.L

local T, W, O = ns.Theme, ns.Widgets, ns.Options

local F = {}
O.Fixes = F

-- The card's title, which is also its tab's name (Core/OptionsTabs.lua).
F.TITLE = L["Common problems"]

-- The problems in their groups. A fix is { the problem (a caption, 40 characters at most), the page key, the English
-- caption of the row that fixes it (O.FindRow), the fix's name as the row shows it, and a tip }. Every fix points to a
-- row both clients have (scripts/tests/optionsfixes.test.mjs).
F.GROUPS = {
  { L["Screen and text"], {
    { L["Everything is too big"], "general", "Fit my screen", L["Fit my screen"],
      L["Sets the UI scale, action buttons, raid tiles and text setup suggests for your screen. Undo graphics, beside it, puts the UI scale back."] },
    { L["One frame is too big or too small"], "general", "Frame to size", L["Frame to size"],
      L["Pick the frame, then set its scale, or its width and height where it has them."] },
    { L["A frame is in my way"], "general", "Move frames", L["Move frames"],
      L["Drag any Vanguard frame where you want it; right-click one for exact offsets, scale and opacity."] },
    { L["Text is hard to read"], "general", "Text size", L["Text size"],
      L["Makes every Vanguard text larger or smaller. Font, just above it, picks the typeface."] },
    { L["Colours are hard to tell apart"], "general", "Safer colours", L["Safer colours"],
      L["Friendly blue, neutral yellow, hostile vermilion, and colours for Magic, Curse, Disease and Poison that stay apart."] },
  } },
  { L["In play"], {
    { L["The HUD is busy out of combat"], "general", "Calm HUD out of combat", L["Calm HUD"],
      L["Out of combat each part dims, or hides until the mouse is over it. A fight or a living hostile target brings it all back."] },
    { L["Fades and flashes bother me"], "general", "Reduce motion (no fades or flashes)", L["Reduce motion"],
      L["No fades or flashes on Vanguard's windows and frames."] },
    { L["I can't see enemy nameplates"], "nameplates", "Enemy nameplates (the game's setting)", L["Enemy nameplates"],
      L["The game's own setting, also on the V key."] },
  } },
  { L["Quests and travel"], {
    { L["I want a quest log of its own"], "quests", "Vanguard's quest log", L["Vanguard's quest log"],
      L["Vanguard's own quest log window, on the quest log key."] },
    { L["How long is this flight?"], "town", "Flight timer", L["Flight timer"],
      L["Remembers how long each route takes and counts the next flight on it down to landing."] },
  } },
  { L["Chat, bags and mail"], {
    { L["Chat is full of gold sellers"], "chat", "Filter chat", L["Filter chat"],
      L["Hides gold selling, boosting, recruiting and repeated lines."] },
    { L["My bags fill up with junk"], "town", "Sell gray items at a merchant", L["Sell gray items"],
      L["Sells your gray items when you open a merchant."] },
    { L["Mail takes too long"], "town", "Inbox search and send-to-alt presets", L["Mail helper"],
      L["A panel beside the mailbox: search the inbox, presets that send items to your alts, and Take all."] },
  } },
  { L["Dungeons, raids and errors"], {
    { L["What do I need for this instance?"], "town", "Checklist when you enter an instance", L["Instance prep"],
      L["A checklist of what you're short of at a dungeon or raid's door and on a ready check: supplies, reagents, worn gear, and in a raid the raid list."] },
    { L["Something broke or shows an error"], "feedback", "Report a bug", L["Report a bug"],
      L["A short form that makes one block to paste on vanguardui.com/feedback."] },
    { L["Vanguard broke when I logged in"], "feedback", "Start safe at the next reload", L["Safe start"],
      L["Vanguard's parts off, the game's own UI, then a card: last good settings, turn off what failed, or as normal."] },
  } },
}

-- Opening a fix --------------------------------------------------------------------------------

-- Opens a fix: its page and tab, scrolled to its row and marked; only the page when this client has no such row.
function F.Open(fix)
  local row, index = O.FindRow(fix[2], fix[3])
  if not row then return O.Show(fix[2]) end
  O.OpenHit({ page = fix[2], index = index, caption = row[2], row = row })
end

-- Opens the options window on the Common problems tab (/vg fix).
function F.Show()
  O.Show("general")
  O.ShowTab(F.TITLE)
end

-- The row --------------------------------------------------------------------------------------

-- The fix's name in the control column (W.COLUMN wide, right-aligned, as a choice's value stands), shrunk to fit it.
local function fixName(r, text)
  local slot = CreateFrame("Frame", nil, r)
  slot:SetSize(W.COLUMN, T.ROW.height)
  slot:SetPoint("RIGHT", -W.COLUMN_INSET, 0)
  r.fix = T.FitText(T.Text(r:CreateFontString(nil, "OVERLAY"), "label", "text2"), slot, 0)
  r.fix:SetJustifyH("RIGHT")
  r.fix:SetText(text)
end

-- The problem's words at the left, up to a gap before the control column, shrunk to fit it on one line.
local function problemText(r, text, width)
  local slot = CreateFrame("Frame", nil, r)
  slot:SetSize(width - W.COLUMN - 2 * W.COLUMN_INSET - T.SPACE.gap, T.ROW.height)
  slot:SetPoint("LEFT", T.SPACE.gap, 0)
  r.label = T.FitText(T.Text(r:CreateFontString(nil, "OVERLAY"), "label", "text"), slot, 0)
  r.label:SetJustifyH("LEFT")
  r.label:SetText(text)
end

-- A problem's row { "fix", problem, fix = the fix, tip = its tip, open = what a click does instead of opening the fix's
-- row (a Check-up finding, Core/OptionsCheckup.lua) }: a list row (W.Row) with the problem at the left and the fix's
-- name in the control column; a click opens the fix.
local function fixRow(parent, row, width)
  local r = W.Row(parent, T.ROW.height, { width = width })
  problemText(r, row[2], width)
  fixName(r, row.fix[4])
  r:SetScript("OnClick", ns.Guard("open a common problem's fix", function() if row.open then row.open() else F.Open(row.fix) end end))
  return r
end

O.AddRowKind("fix", fixRow, T.ROW.height, true)

-- The card ---------------------------------------------------------------------------------------

-- One group's rows: its label, then a row per problem.
local function groupRows(group)
  local rows = { { "subhead", group[1] } }
  for _, fix in ipairs(group[2]) do rows[#rows + 1] = { "fix", fix[1], fix = fix, tip = fix[5] } end
  return rows
end

-- A Check-up finding's row: the problem, the fix's name, and a click that runs the fix.
local function foundRow(item)
  return { "fix", item[1], fix = { item[1], nil, nil, item[2] }, open = item[3], tip = item[4] }
end

-- Check-up's rows (Core/OptionsCheckup.lua): its button, then what the last check found, or that it found nothing.
local function checkupRows()
  local found = ns.Checkup.found
  local rows = { { "button", L["Check my setup"], function() ns.Checkup.Run() end } }
  if not found then return rows end
  if #found == 0 then return O.Append(rows, { { "text", L["Nothing found: your setup looks fine."] } }) end
  rows[#rows + 1] = { "subhead", ns.Format(L["{count} things found"], { count = #found }) }
  for _, item in ipairs(found) do rows[#rows + 1] = foundRow(item) end
  return rows
end

-- The Common problems card: a line saying what a row does, Check-up, then each group.
function F.Rows()
  local about = L["Each line is a problem players often have. Click it to open the setting that fixes it. Check my setup looks for the ones you have."]
  local rows = { { "header", F.TITLE }, { "text", about } }
  O.Append(rows, checkupRows())
  for _, group in ipairs(F.GROUPS) do O.Append(rows, groupRows(group)) end
  return rows
end

O.AddRows("general", F.Rows)
