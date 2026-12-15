-- A line card: a small floating panel in the notice lane's spot (Core/Notices.lua) with a title and a few lines, each
-- line a sentence with a muted detail under it and, when it opens something, a button at the card's right edge that
-- runs its link (Core/Links.lua: "page:talents", "run:lfg", or a module's own target). The Level-up card and After
-- the trainer are line cards. A module builds its card once (LC.Build), paints it when the lane gives it its turn
-- (LC.Paint) and shows it itself.

local ADDON, ns = ...

local T = ns.Theme

local LC = {}
ns.LineCard = LC

-- The card's width, a line's height, its inset, where the lines start (under the title) and a line's button width.
LC.WIDTH, LC.ROW, LC.PAD, LC.TOP, LC.BUTTON = 300, T.CONTROL.tile, T.SPACE.gap, 40, 72

-- Line i's button: what the line opens (card.links[i]), at the card's right edge beside the line's first row.
local function lineButton(card, i)
  local b = ns.DialogButton(card, "", LC.BUTTON)
  b:SetScript("OnClick", ns.Guard("click card line", function() ns.Links.Open(card.links[i]) end))
  card.buttons[i] = b
end

-- Line i of the card: a font string that wraps inside the card, and its button.
local function cardLine(card, i)
  local fs = card:CreateFontString(nil, "OVERLAY")
  fs:SetJustifyH("LEFT")
  card.lines[i] = fs
  lineButton(card, i)
end

-- The card's rows: each line (with what it opens and its button's label), and under it its detail (muted).
local function cardTexts(lines)
  local out = {}
  for _, line in ipairs(lines) do
    out[#out + 1] = { line.text, "text", line.link, line.label }
    if line.detail then out[#out + 1] = { line.detail, "text2" } end
  end
  return out
end

-- Row i's button beside a row y units down the card (its top on the row's top), or hidden; the text stops short of it.
local function paintButton(card, i, row, y)
  local b, link = card.buttons[i], row and row[3]
  card.links[i] = link
  b:SetShown(link ~= nil)
  b:SetPoint("TOPRIGHT", -LC.PAD, -y)
  if link then b.text:SetText(row[4]) end
  card.lines[i]:SetWidth(LC.WIDTH - 2 * LC.PAD - (link and (LC.BUTTON + LC.PAD) or 0))
end

-- Shows row i on its font string y units down the card, or hides it; returns the height it takes.
local function paintRow(card, i, row, y)
  local fs = card.lines[i]
  fs:SetShown(row ~= nil)
  paintButton(card, i, row, y)
  if not row then return 0 end
  T.Text(fs, row[2] == "text" and "label" or "small", row[2])
  fs:SetText(row[1])
  fs:SetPoint("TOPLEFT", LC.PAD, -y)
  return math.max(row[3] and T.BUTTON_H or row[2] == "text" and LC.ROW or 0, math.ceil(fs:GetStringHeight())) + T.SPACE.tight
end

-- Paints a card with a title and its lines ({ text, detail, link, label } each) and sizes it to fit.
---@param card table a card from LC.Build
---@param title string
---@param lines table[]
function LC.Paint(card, title, lines)
  local rows, y = cardTexts(lines), LC.TOP
  for i = #card.lines + 1, #rows do cardLine(card, i) end
  for i = 1, #card.lines do y = y + paintRow(card, i, rows[i], y) end
  card.title:SetText(title)
  card:SetHeight(y + LC.PAD)
end

-- A card, hidden until called up: a floating panel with a card's title bar (its X fades it out; Escape closes it).
---@param name string the frame's global name
---@return table card
function LC.Build(name)
  local f = CreateFrame("Frame", name, UIParent)
  T.Panel(f, { shadow = true })
  f:SetSize(LC.WIDTH, LC.TOP + LC.ROW + LC.PAD)
  f:SetClampedToScreen(true)
  f.lines, f.buttons, f.links = {}, {}, {}
  ns.WindowTitle(f, "", { kind = "card", onClose = T.FadeOut, escape = true })
  f:Hide()
  return f
end
