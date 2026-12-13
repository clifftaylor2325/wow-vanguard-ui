-- The alignment audit for the TEST-ONLY WoW stub: finds things Vanguard meant to line up that miss by a pixel or a
-- few. Run it with the font metrics on (createAddon's fontMetrics, scripts/lib/wow-text.lua), so text is measured
-- as the game's fonts draw it. Loaded after the layout. Never shipped in game.
--
-- __wfgAlign(root) looks at what draws under root (every top-level frame on UIParent when root is nil): controls,
-- status bars and the ink of each text (the letters, as justified in their box). It compares close kin only (their
-- nearest shared parent at most three levels above each), so a nav button and a page row are never compared, and
-- never a frame with one of its own parts. One entry per miss:
--   row centre   two things side by side on one line whose vertical centres differ
--   column edge  two texts, or two controls, stacked in one column whose left edges differ
--   uneven gap   a run of three same-sized controls in a column whose two gaps differ
-- A miss is 0.75 to 4 units: closer is the client's rounding; further apart is a choice (an indent, a step).
-- Each entry: { rule, a, b, off, window, at }, a and b named by their text in quotes or by their path from a named
-- frame (parts by their key on the parent, else their kind), off in units rounded to a half, and at (pairs only) a's
-- left and top then b's, to find the two on screen.

local stub = __wfgStub

-- The near-miss band (units), the least alpha that still draws, how far apart (units) two things may stand and still
-- be one row or one column, how many levels up kin may share a parent, and the most items a window is audited with
-- (the pairs grow as their square; no window of the addon's comes near it).
local ALIGN = { lo = 0.75, hi = 4, alpha = 0.05, rowGap = 40, columnGap = 30, kin = 3, most = 900 }
-- The widget kinds a player sees as a control.
local CONTROLS = { Button = true, CheckButton = true, EditBox = true, Slider = true, StatusBar = true }

-- The alpha a widget draws at: its own times every parent's.
local function drawnAlpha(w)
  local a = 1
  while w do a, w = a * (w.__alpha or 1), w.__parent end
  return a
end

-- Whether a widget draws: shown, laid out, and not faded out.
local function drawn(w)
  return w:IsVisible() and w:IsRectValid() and drawnAlpha(w) > ALIGN.alpha
end

-- The key a parent keeps w under (b.text, f.close), or nil.
local function keyIn(parent, w)
  for k, v in pairs(parent or {}) do
    if v == w and type(k) == "string" and k:sub(1, 2) ~= "__" then return k end
  end
end

-- A widget's name for a finding: the nearest named frame, then each part by its key, else its kind (no ids, so the
-- name stays the same from one run to the next).
local function pathOf(w)
  local parts = {}
  while w and w ~= UIParent and #parts < 6 do
    if w.__name then table.insert(parts, 1, w.__name) break end
    table.insert(parts, 1, keyIn(w.__parent, w) or w.__kind)
    w = w.__parent
  end
  return table.concat(parts, ".")
end

-- The top-level frame (a child of UIParent) a widget belongs to.
local function windowOf(w)
  while w.__parent and w.__parent ~= UIParent do w = w.__parent end
  return w
end

-- Whether a frame draws a box of its own (a texture or a colour), so it reads as a control; one that draws only text
-- (a section header) shows no edge, and its text is audited as text.
local function hasLook(w)
  for _, region in ipairs({ w:GetRegions() }) do
    if region:IsShown() and (region.__texture or region.__color or region.__atlas) then return true end
  end
  return false
end

-- A font string's text as drawn, or nil when it draws nothing.
local function plainText(fs)
  local t = fs.__text
  if type(t) ~= "string" then return nil end
  t = stub.drawnText(t)
  if t:match("^%s*$") then return nil end
  return t
end

-- The rect a text's letters cover, as justified in its box.
local function ink(fs)
  local r, s = stub.rectOf(fs), fs:GetEffectiveScale()
  local w = math.min(fs:GetUnboundedStringWidth() * s, r.width)
  local lines = stub.textLineCount(fs, r.width / s)
  local full = lines * fs:GetLineHeight() * s
  local h = math.min(full, r.height > 0 and r.height or full)
  local jh, jv = fs.__justifyH or "CENTER", fs.__justifyV or "MIDDLE"
  local left = jh == "LEFT" and r.left or (jh == "RIGHT" and r.left + r.width - w or r.left + (r.width - w) / 2)
  local bottom = jv == "BOTTOM" and r.bottom or (jv == "TOP" and r.bottom + r.height - h or r.bottom + (r.height - h) / 2)
  return { l = left, b = bottom, r = left + w, t = bottom + h, lines = lines, jh = jh }
end

-- A widget's rect as edges.
local function box(w)
  local r = stub.rectOf(w)
  return { l = r.left, b = r.bottom, r = r.left + r.width, t = r.bottom + r.height }
end

-- A text item for a font string that draws letters, or nil.
local function textItem(fs)
  local t = plainText(fs)
  if not t then return nil end
  local k = ink(fs)
  if k.r - k.l <= 2 then return nil end
  local inControl = fs.__parent and CONTROLS[fs.__parent.__kind] or false
  return { w = fs, kind = "text", rect = k, label = t:sub(1, 28), single = k.lines <= 1, jh = k.jh, inControl = inControl }
end

-- Whether a control starts left of its parent's box: it hangs in the margin on purpose (an options row's reset
-- arrow), so it is in no column.
local function hangsOut(w, b)
  local p = w.__parent
  return p ~= nil and p ~= UIParent and box(p).l - b.l >= ALIGN.lo
end

-- A control item for a control that draws (a status bar's fill inside another bar, a heal prediction starting where
-- health ends, is left out: it starts off the line on purpose), or nil.
local function controlItem(w)
  if not CONTROLS[w.__kind] then return nil end
  if w.__kind == "StatusBar" and w.__parent and w.__parent.__kind == "StatusBar" then return nil end
  if w.__kind ~= "StatusBar" and not hasLook(w) then return nil end
  local b = box(w)
  if b.r - b.l <= 4 or b.t - b.b <= 4 then return nil end
  return { w = w, kind = "control", rect = b, label = w.__kind, hangs = hangsOut(w, b) }
end

-- What draws in a window: its texts and its controls.
local function collect(win)
  local items = {}
  for _, w in ipairs(stub.frames) do
    if w ~= win and drawn(w) and windowOf(w) == win then
      local item = w.__kind == "FontString" and textItem(w) or controlItem(w)
      if item then items[#items + 1] = item end
    end
  end
  return items
end

-- Whether a difference is a near miss.
local function near(d)
  d = math.abs(d)
  return d >= ALIGN.lo and d <= ALIGN.hi
end

-- Whether a is b or sits under it.
local function within(a, b)
  while a do
    if a == b then return true end
    a = a.__parent
  end
  return false
end

-- How many steps up from w its ancestor is, or nil.
local function stepsTo(w, ancestor)
  local n = 0
  while w do
    if w == ancestor then return n end
    w, n = w.__parent, n + 1
  end
end

-- The scroll frame a widget scrolls in, or false.
local function scrollOf(w)
  w = w.__parent
  while w and w.__kind ~= "ScrollFrame" do w = w.__parent end
  return w or false
end

-- Whether two items are close kin (and neither holds the other, and both scroll with the same scroll frame, if any: a
-- list pane and a detail pane beside it are never in one row): their nearest shared parent is at most ALIGN.kin steps
-- above each.
local function kin(a, b)
  if within(a.w, b.w) or within(b.w, a.w) or scrollOf(a.w) ~= scrollOf(b.w) then return false end
  local p = a.w.__parent
  while p do
    local sb = stepsTo(b.w, p)
    if sb then return stepsTo(a.w, p) <= ALIGN.kin and sb <= ALIGN.kin end
    p = p.__parent
  end
  return false
end

-- An item's name in a finding: its text in quotes, else its path.
local function name(item)
  return item.kind == "text" and ('"' .. item.label .. '"') or pathOf(item.w)
end

-- A difference rounded to a half unit (the client's rounding then never flips a finding's line).
local function round(x)
  return math.floor(x * 2 + 0.5) / 2
end

-- Whether a and b stand side by side on one line: close across, overlapping most of the smaller one's height, and
-- not one far taller than the other (a label beside a whole list is not a row). Wrapped text is never in a row, nor a
-- text drawn on a control beside another control (a button's label is in a row through its button; a count in an
-- icon's corner sits off its centre on purpose).
local function sideBySide(a, b)
  if (a.kind == "text" and not a.single) or (b.kind == "text" and not b.single) then return false end
  if (a.inControl and b.kind == "control") or (b.inControl and a.kind == "control") then return false end
  local ra, rb = a.rect, b.rect
  local gap = math.max(rb.l - ra.r, ra.l - rb.r)
  local ha, hb = ra.t - ra.b, rb.t - rb.b
  local overlap = math.min(ra.t, rb.t) - math.max(ra.b, rb.b)
  return gap >= -1 and gap <= ALIGN.rowGap and overlap >= 0.6 * math.min(ha, hb) and math.max(ha, hb) <= 3 * math.min(ha, hb)
end

-- Whether a and b stand one over the other in a column: close down, overlapping across, both left-aligned, and of
-- one kind (text over text, a control over a control: a text inset in its box is not meant to share the edge of a box
-- under it), neither hanging out of its parent.
local function stacked(a, b)
  if a.kind ~= b.kind or a.hangs or b.hangs or (a.kind == "text" and (a.jh ~= "LEFT" or b.jh ~= "LEFT")) then return false end
  local ra, rb = a.rect, b.rect
  local gap = math.max(rb.b - ra.t, ra.b - rb.t)
  return gap >= -1 and gap <= ALIGN.columnGap and math.min(ra.r, rb.r) - math.max(ra.l, rb.l) > 0
end

-- The miss between two kin items, if any: their centres on a row, their left edges in a column.
local function pairMiss(a, b, win)
  local ra, rb = a.rect, b.rect
  local d
  local rule = sideBySide(a, b) and "row centre" or (stacked(a, b) and "column edge")
  if rule == "row centre" then d = (ra.b + ra.t) / 2 - (rb.b + rb.t) / 2 elseif rule then d = ra.l - rb.l end
  if not (d and near(d)) then return nil end
  return { rule = rule, window = pathOf(win), a = name(a), b = name(b), off = round(d), at = { round(ra.l), round(ra.t), round(rb.l), round(rb.t) } }
end

-- Every pair's miss in a window.
local function pairMisses(items, out, win)
  for i = 1, #items do
    for j = i + 1, #items do
      local miss = kin(items[i], items[j]) and pairMiss(items[i], items[j], win)
      if miss then out[#out + 1] = miss end
    end
  end
end

-- A control's column key: its left edge and its size, to the unit.
local function columnKey(r)
  return string.format("%d:%d:%d", math.floor(r.l + 0.5), math.floor(r.r - r.l + 0.5), math.floor(r.t - r.b + 0.5))
end

-- The controls of a window in columns: same left edge and size, top to bottom.
local function columns(items)
  local cols = {}
  for _, it in ipairs(items) do
    if it.kind == "control" then
      local key = columnKey(it.rect)
      cols[key] = cols[key] or {}
      table.insert(cols[key], it)
    end
  end
  for _, col in pairs(cols) do table.sort(col, function(a, b) return a.rect.t > b.rect.t end) end
  return cols
end

-- Runs of three same-sized controls in a column whose two gaps differ by a near miss.
local function gapMisses(items, out, win)
  for _, col in pairs(columns(items)) do
    for i = 3, #col do
      local g1, g2 = col[i - 2].rect.b - col[i - 1].rect.t, col[i - 1].rect.b - col[i].rect.t
      if g1 >= 0 and g2 >= 0 and g1 <= ALIGN.rowGap and g2 <= ALIGN.rowGap and near(g1 - g2) then
        out[#out + 1] = { rule = "uneven gap", window = pathOf(win), a = pathOf(col[i - 1].w), b = pathOf(col[i].w), off = round(g1 - g2) }
      end
    end
  end
end

-- The windows to audit: root, or every shown top-level frame on UIParent.
local function windows(root)
  if root then return { root } end
  local list = {}
  for _, w in ipairs(stub.frames) do
    if w.__parent == UIParent and w.__kind ~= "Texture" and w.__kind ~= "FontString" and drawn(w) then list[#list + 1] = w end
  end
  return list
end

-- The near misses under root (every top-level frame when nil), as described at the top of this file.
function __wfgAlign(root)
  local out = {}
  for _, win in ipairs(windows(root)) do
    local items = collect(win)
    if #items <= ALIGN.most then
      pairMisses(items, out, win)
      gapMisses(items, out, win)
    end
  end
  return out
end
