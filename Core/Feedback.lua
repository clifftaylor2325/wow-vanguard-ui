-- /vg feedback: a bug report or feature request written in game, with the
-- same questions as the form on vanguardui.com/feedback. An addon can't send
-- anything to the web, so Make report puts the answers in the copy box as
-- one block (### Vanguard feedback v1 ### to ### end feedback ###), the
-- /vg report inside it for a bug; pasted into the site's form, the block
-- fills the form's fields. The checks and their words are the site's
-- (its src/feedback/fields.js), so a block that passes here passes there.

local ADDON, ns = ...
local L = ns.L

local T, W = ns.Theme, ns.Widgets

local FB = {}
ns.Feedback = FB

FB.START, FB.END = "### Vanguard feedback v1 ###", "### end feedback ###"
FB.TITLE = L["Vanguard feedback: Ctrl+C, then paste at vanguardui.com/feedback"]

-- Where players find Vanguard outside the game: the Discord server's permanent invite and the X account.
-- An addon can't open a web page, so the options window's Feedback page puts each in the copy box.
FB.COMMUNITY = { discord = "https://discord.gg/8ChnJfyww", x = "https://x.com/WowVanguardUI", handle = "@WowVanguardUI" }

-- The site's limits: field -> { least, most } characters (least 0: optional).
local LIMITS = { title = { 8, 100 }, did = { 1, 2000 }, expected = { 0, 1000 }, happened = { 1, 2000 }, want = { 1, 2000 }, why = { 1, 2000 } }
-- The texts each kind checks, in the site's order, with the name its messages use.
local CHECKS = {
  bug = { { "did", L["What you did"] }, { "expected", L["What you expected"] }, { "happened", L["What happened instead"] } },
  feature = { { "want", L["What you want"] }, { "why", L["Why it would help"] } },
}
-- The "Part of Vanguard" choices after the modules (the site's FALLBACK_AREAS).
local OTHER_AREAS = { { "command", L["A command"] }, { "setting", L["A setting"] }, { "new", L["Something new"] }, { "not-sure", L["Not sure"] } }
local KINDS = { { "bug", L["Report a bug"] }, { "feature", L["Request a feature"] } }

-- Checks -------------------------------------------------------------------------------------

-- The UTF-8 spaces the site's trim() removes beyond Lua's %s: U+00A0, U+1680, U+2000 to U+200A with U+2028, U+2029 and
-- U+202F, U+205F, U+3000 and U+FEFF (not U+200B, U+180E or U+0085, which it keeps). Each starts with a lead byte, so no
-- pattern built from one can cut inside another character.
local SITE_SPACES = { "\194\160", "\225\154\128", "\226\128[\128-\138\168\169\175]", "\226\129\159", "\227\128\128", "\239\187\191" }

-- A text with white space and each of the site's spaces taken off both ends once.
local function trimOnce(s)
  s = s:match("^%s*(.-)%s*$")
  for _, space in ipairs(SITE_SPACES) do s = s:gsub("^" .. space, ""):gsub(space .. "$", "") end
  return s
end

-- A text without the spaces the site's trim() removes at either end, however they are mixed.
local function trim(s)
  local before
  repeat
    before = s
    s = trimOnce(s)
  until s == before
  return s
end

-- A text trimmed and without the game's color codes (|cAARRGGBB and |r).
local function clean(s)
  return trim((tostring(s or ""):gsub("|c%x%x%x%x%x%x%x%x", ""):gsub("|r", "")))
end

-- "2,000" for 2000 (the site's wording).
local function count(n)
  return n >= 1000 and string.format("%d,%03d", math.floor(n / 1000), n % 1000) or tostring(n)
end

-- Characters as the website counts them: code points, but a character past U+FFFF (four bytes, such as an emoji) twice, as JavaScript's length does.
local function siteLength(value)
  return ns.TextLength(value) + select(2, value:gsub("[\240-\244]", ""))
end

-- The message when a text is missing, too short or too long, else nil.
local function lengthError(field, value, label)
  local least, most, n = LIMITS[field][1], LIMITS[field][2], siteLength(value)
  if least > 0 and n == 0 then return ns.Format(L["{field} is required."], { field = label }) end
  if n > 0 and n < least then return ns.Format(L["{field} needs at least {least} characters."], { field = label, least = count(least) }) end
  if n > most then return ns.Format(L["{field} can be at most {most} characters (it has {count})."], { field = label, most = count(most), count = count(n) }) end
end

-- The fields cleaned: kind and area as given, every text trimmed, the title on one line (as the block writes it).
local function cleaned(f)
  local out = { kind = f.kind, area = f.area or "" }
  for field in pairs(LIMITS) do out[field] = clean(f[field]) end
  out.title = (out.title:gsub("\226\128[\168\169]", " "):gsub("%s+", " "))
  return out
end

-- The "Part of Vanguard" choices: none, every module by its shown name, then the four general ones.
function FB.Areas()
  local out = { { "", L["Choose one"] } }
  for _, name in ipairs(ns.ModuleNames()) do
    local info = ns.Options.MODULE_INFO[name]
    out[#out + 1] = { name, info and info[1] or name }
  end
  for _, a in ipairs(OTHER_AREAS) do out[#out + 1] = a end
  return out
end

-- The shown name of an area value, or nil for none or one the site doesn't know.
function FB.AreaLabel(value)
  for _, a in ipairs(FB.Areas()) do
    if a[1] == value and value ~= "" then return a[2] end
  end
end

-- The first problem with the fields, in the site's words, or nil when they pass its checks.
function FB.Check(fields)
  local f = cleaned(fields)
  if not CHECKS[f.kind] then return L["Choose Report a bug or Request a feature."] end
  local problem = lengthError("title", f.title, L["The short summary"])
  if problem then return problem end
  for _, c in ipairs(CHECKS[f.kind]) do
    problem = lengthError(c[1], f[c[1]], c[2])
    if problem then return problem end
  end
  if f.kind == "feature" and not FB.AreaLabel(f.area) then return L["Choose the part of Vanguard it's about."] end
end

-- The block ----------------------------------------------------------------------------------

-- A text with every line that would read as one of the block's markers (or
-- as one set off already) set off by one more space; the site takes it back.
local function body(text)
  return (text:gsub("[^\n]+", function(line)
    return (line:find("^ *%-%-%- %w+ %-%-%-$") or line:find("^ *###")) and " " .. line or line
  end))
end

-- The lines of the block's head: the markers' start, the kind, the title on one line, and a feature's area.
local function head(f)
  local lines = { FB.START, "kind: " .. f.kind, "title: " .. f.title }
  if f.kind == "feature" then lines[#lines + 1] = "area: " .. f.area end
  return lines
end

-- Adds a bug's /vg report to the block's lines under its own marker.
local function addReport(lines)
  lines[#lines + 1] = "--- report ---"
  lines[#lines + 1] = ns.ReportText()
end

-- The block for the site's form: the head, each text under its "--- name ---"
-- line, for a bug the /vg report under "--- report ---", then the end marker.
function FB.Text(fields)
  local f = cleaned(fields)
  local lines = head(f)
  for _, c in ipairs(CHECKS[f.kind]) do
    lines[#lines + 1] = "--- " .. c[1] .. " ---"
    lines[#lines + 1] = body(f[c[1]])
  end
  if f.kind == "bug" then addReport(lines) end
  lines[#lines + 1] = FB.END
  return table.concat(lines, "\n")
end

-- The form ------------------------------------------------------------------------------------

local WIDTH, HEIGHT = 560, 490
-- The width of the fields: the form less its insets. A text area is a gutter narrower, for its thumb.
local FIELD_W = WIDTH - 2 * T.SPACE.pad
local AREA_W = FIELD_W - T.SPACE.col
-- The height of a caption above its box; the tallest group of fields (a bug's three text areas, their captions
-- and the note under them); the width of the "Part of Vanguard" dropdown; a text's inset from its box's border.
local CAPTION, GROUP_H, PICK_W, TEXT_INSET = 16, 290, 300, 6
-- How tall a text area is: four lines for the main answers, two for the optional one.
local TALL, SHORT = 70, 46
-- The form, built on first use. What's typed stays until the block is made or a reload.
local form

-- A caption above a field.
local function caption(parent, text, y)
  local fs = T.Text(parent:CreateFontString(nil, "OVERLAY"), "label")
  fs:SetJustifyH("LEFT")
  fs:SetText(text)
  fs:SetPoint("TOPLEFT", 0, -y)
  return fs
end

-- A multi-line edit box of at most `most` letters, the width of a text area, that closes the form on Escape.
local function editBox(parent, name, most)
  local edit = CreateFrame("EditBox", name, parent)
  edit:SetMultiLine(true)
  edit:SetAutoFocus(false)
  edit:SetMaxLetters(most)
  edit:SetWidth(AREA_W)
  edit:SetTextInsets(TEXT_INSET, TEXT_INSET, T.SPACE.tight, T.SPACE.tight)
  T.Text(edit, "label")
  edit:SetScript("OnEscapePressed", function() form:Hide() end)
  return edit
end

-- A multi-line text box (height high, at most `most` letters): a dialog text view (the one scroll thumb, the
-- cursor followed) that scrolls when the text is longer.
local function textArea(parent, name, height, most)
  local area = ns.TextView(parent, editBox(parent, name, most))
  area:SetHeight(height)
  return area
end

-- A captioned text box in a group at y; the group keeps the box as group[field]. Returns the y under it.
local function addText(group, field, text, height, y)
  caption(group, text, y)
  local area = textArea(group, "Vanguard_Feedback_" .. field, height, LIMITS[field][2])
  area:SetPoint("TOPLEFT", 0, -(y + CAPTION))
  area:SetPoint("TOPRIGHT", -T.SPACE.col, -(y + CAPTION))
  group[field] = area.edit
  return y + CAPTION + height + T.SPACE.gap
end

-- A group of fields for one kind, anchored under the summary (one gutter wider than it: the boxes stop short of the group's right
-- by the gutter, on the summary's own edge).
local function group(f)
  local g = CreateFrame("Frame", nil, f)
  g:SetPoint("TOPLEFT", f.summary, "BOTTOMLEFT", 0, -T.SPACE.gap)
  g:SetPoint("TOPRIGHT", f.summary, "BOTTOMRIGHT", T.SPACE.col, -T.SPACE.gap)
  g:SetHeight(GROUP_H)
  return g
end

-- The bug fields: what you did, expected and got; the report goes in by itself.
local function bugGroup(f)
  local g = group(f)
  local y = addText(g, "did", L["What did you do?"], TALL, 0)
  y = addText(g, "expected", L["What did you expect? (optional)"], SHORT, y)
  y = addText(g, "happened", L["What happened instead?"], TALL, y)
  g.note = T.Text(g:CreateFontString(nil, "OVERLAY"), "small", "muted")
  g.note:SetPoint("TOPLEFT", 0, -y)
  g.note:SetWidth(FIELD_W)
  g.note:SetText(L["Your /vg report (version, client and the errors caught this session) goes in the block with your answers."])
  return g
end

-- The feature fields: what you want, which part of Vanguard, and why.
local function featureGroup(f)
  local g = group(f)
  local y = addText(g, "want", L["What do you want?"], TALL, 0)
  caption(g, L["Part of Vanguard"], y)
  g.area = W.Dropdown(g, FB.Areas, function() return f.area end, function(v) f.area = v end, PICK_W)
  g.area:SetPoint("TOPLEFT", 0, -(y + CAPTION))
  y = y + CAPTION + T.CONTROL_H + T.SPACE.gap
  addText(g, "why", L["Why would it help you?"], TALL, y)
  return g
end

-- Tab (Shift-Tab back) moves between the boxes in order, round the ends.
local function tabBetween(boxes)
  for i, box in ipairs(boxes) do
    box:SetScript("OnTabPressed", function()
      local to = IsShiftKeyDown() and (boxes[i - 1] or boxes[#boxes]) or (boxes[i + 1] or boxes[1])
      to:SetFocus()
    end)
  end
end

-- Shows the fields of the kind picked, with Tab running through them, and clears a problem shown.
local function showKind()
  local f, bug = form, form.kind == "bug"
  f.bug:SetShown(bug)
  f.feature:SetShown(not bug)
  f.problem:SetText("")
  if bug then tabBetween({ f.summary, f.bug.did, f.bug.expected, f.bug.happened }) else tabBetween({ f.summary, f.feature.want, f.feature.why }) end
end

-- The fields as typed: kind, title, area and the texts of that kind (its boxes in the form's group for it).
function FB.Fields()
  local f = form
  local fields = { kind = f.kind, title = f.summary:GetText(), area = f.area }
  for _, c in ipairs(CHECKS[f.kind] or {}) do fields[c[1]] = f[f.kind][c[1]]:GetText() end
  return fields
end

-- Make report: a problem with the fields is shown under them; else the block
-- opens in the copy box (selected, for Ctrl+C) and the form closes.
function FB.Make()
  local fields = FB.Fields()
  local problem = FB.Check(fields)
  form.problem:SetText(problem or "")
  if problem then return end
  form:Hide()
  ns.ShowText(FB.TITLE, FB.Text(fields))
end

-- The summary line under the kind row: its caption and a one-line box of at most LIMITS.title[2] letters.
local function addSummary(f)
  local top = ns.DIALOG.head + T.ROW.height + T.SPACE.gap
  local text = ns.Format(L["Short summary ({least} to {most} characters)"], { least = count(LIMITS.title[1]), most = count(LIMITS.title[2]) })
  caption(f, text, 0):SetPoint("TOPLEFT", T.SPACE.pad, -top)
  f.summary = W.Input(f, AREA_W)
  f.summary:SetMaxLetters(LIMITS.title[2])
  f.summary:SetPoint("TOPLEFT", T.SPACE.pad, -(top + CAPTION))
  f.summary:SetScript("OnEscapePressed", function() f:Hide() end)
end

-- The bottom of the form: Make report, Cancel, and the problem line above them.
local function addButtons(f)
  f.make = W.Primary(f, L["Make report"], FB.Make)
  f.make:SetPoint("BOTTOMRIGHT", -T.SPACE.pad, T.SPACE.pad)
  f.cancel = ns.DialogButton(f, L["Cancel"])
  f.cancel:SetPoint("RIGHT", f.make, "LEFT", -T.SPACE.gap, 0)
  f.cancel:SetScript("OnClick", ns.Guard("click cancel feedback", function() f:Hide() end))
  f.problem = T.Text(f:CreateFontString(nil, "OVERLAY"), "label", "warn")
  f.problem:SetJustifyH("LEFT")
  f.problem:SetPoint("BOTTOMLEFT", T.SPACE.pad, ns.DIALOG.foot)
  f.problem:SetPoint("BOTTOMRIGHT", -T.SPACE.pad, ns.DIALOG.foot)
end

-- The dialog frame: a centered themed panel (ns.Dialog: its title, X and Escape), a layer above the options
-- window it opens from, hidden.
local function frame()
  return ns.Dialog("Vanguard_Feedback", WIDTH, HEIGHT, L["Send feedback"])
end

-- The kind row at the top: Report a bug or Request a feature; picking one shows its fields.
local function addKindRow(f)
  f.kindRow = W.Choice(f, L["What would you like to send?"], KINDS, function() return f.kind end, function(v) f.kind = v; showKind() end, FIELD_W)
  f.kindRow:SetPoint("TOPLEFT", T.SPACE.pad, -ns.DIALOG.head)
end

-- Builds the form once: the kind row, the summary, a group per kind, and the buttons.
local function build()
  if form then return form end
  form = frame()
  form.kind, form.area = "bug", ""
  addKindRow(form)
  addSummary(form)
  form.bug = bugGroup(form)
  form.feature = featureGroup(form)
  addButtons(form)
  return form
end

-- /vg feedback [bug|feature]: opens the form on the kind given, else on the kind last picked (a bug at first).
function FB.Open(kind)
  local f = build()
  local want = type(kind) == "string" and kind:lower()
  if CHECKS[want] then f.kind = want end
  f.kindRow:Refresh()
  showKind()
  f:Show()
  f.summary:SetFocus()
end
