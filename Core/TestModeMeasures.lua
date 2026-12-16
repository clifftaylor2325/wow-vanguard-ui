-- Test mode's reference run, part three (Core/TestModeReference.lua): what the game measures. The test client lays
-- frames out and measures text with its own arithmetic; these are the same sums done by the game, on things that do
-- not depend on anyone's settings: a few texts in the font and size of three of Vanguard's text roles as the theme
-- first defines them (their one-line width, and their height and line count wrapped at a fixed width, with the font
-- the game says it drew them in), and a small rig of plain frames
-- placed by anchors alone on a frame of a known size. The rig is shown for the moment of measuring at no opacity,
-- takes no mouse, and is hidden again. Last, for the reader's eye only, the size of each frame Vanguard placed.

local _, ns = ...
local T = ns.Theme
local R = ns.TestMode.Reference

-- The rig: its size, the inset of its inner frame, the width its paragraph wraps at, a small part's side, the gap
-- under the inner frame, a bar's width and height, and the scale of its scaled frame.
R.RIG = { width = 400, height = 300, inset = 10, wrap = 200, part = 16, gap = 4, barWidth = 100, barHeight = 20, scale = 0.5 }

-- The text roles measured, the one-line texts, and the paragraph that wraps (the test's own words, never shown).
R.ROLES = { "title", "label", "small" }
R.SAMPLES = { "Vanguard", "0123456789", "The quick brown fox jumps over the lazy dog" }
R.PARAGRAPH = "The quick brown fox jumps over the lazy dog, twice over, and then once more for good measure."

-- A measure to two places; where the game gives no plain number, the kind of thing it gave ("nil", "hidden").
local function measure(v)
  local n = ns.PlainNumber(v)
  if n then return math.floor(n * 100 + 0.5) / 100 end
  return ns.IsSecret(v) and "hidden" or tostring(v)
end

-- One measure less another, when both are plain numbers; else "nil".
local function less(a, b)
  local x, y = ns.PlainNumber(a), ns.PlainNumber(b)
  return x and y and measure(x - y) or "nil"
end

-- One measure as a share of another, when both are plain numbers and the second is not zero; else "nil".
local function share(a, b)
  local x, y = ns.PlainNumber(a), ns.PlainNumber(b)
  return x and y and y ~= 0 and measure(x / y) or "nil"
end

-- Text ---------------------------------------------------------------------------------------------------

-- A font string drawn in a role's own bundled font at the role's own size, with no outline: not T.Text, which
-- follows the player's Text size, Font and Outline settings, and a measure must not follow a setting.
local function plain(fs, role)
  local r = T.ROLES[role]
  fs:SetFont(r.bold and T.FONTS.bold or T.FONTS.regular, r.size, "")
  return fs
end

-- The scratch font string for wrapped text: as wide as the rig's wrap width, wrapping.
local function block()
  if not R.block then
    R.block = R.Widget("Frame"):CreateFontString(nil, "OVERLAY", "GameFontNormal")
    R.block:SetWidth(R.RIG.wrap)
    R.block:SetWordWrap(true)
  end
  return R.block
end

-- Each one-line text's width in the font a font string holds now.
local function widths(line)
  local out = {}
  for _, text in ipairs(R.SAMPLES) do
    line:SetText(text)
    out[text] = measure(line:GetStringWidth())
  end
  return out
end

-- One role's measures: the font the game says it drew with (path, size, flags), each one-line text's width, and the
-- paragraph's height and lines wrapped at the rig's width.
local function roleMeasures(role)
  local line, wrap = plain(R.Widget("FontString"), role), plain(block(), role)
  local font, size, flags = line:GetFont()
  wrap:SetText(R.PARAGRAPH)
  return { font = tostring(font), size = measure(size), flags = tostring(flags or ""), widths = widths(line),
    wrapHeight = measure(wrap:GetStringHeight()), wrapLines = measure(wrap:GetNumLines()) }
end

-- Every role's measures by role.
local function textMeasures()
  local out = {}
  for _, role in ipairs(R.ROLES) do out[role] = roleMeasures(role) end
  return out
end

-- The rig ------------------------------------------------------------------------------------------------

-- The rig's base: a frame of the rig's size at the screen's centre, at no opacity, hidden until measured.
local function rigBase()
  local base = CreateFrame("Frame", nil, UIParent)
  base:SetSize(R.RIG.width, R.RIG.height)
  base:SetPoint("CENTER")
  base:SetAlpha(0)
  base:Hide()
  return base
end

-- The rig's inner frame, pinned by two corners an inset in from the base's.
local function rigInner(base)
  local inner = CreateFrame("Frame", nil, base)
  inner:SetPoint("TOPLEFT", base, "TOPLEFT", R.RIG.inset, -R.RIG.inset)
  inner:SetPoint("BOTTOMRIGHT", base, "BOTTOMRIGHT", -R.RIG.inset, R.RIG.inset)
  return inner
end

-- The rig's frames: the inner frame, one filling it at another scale, a bar hung under it, and a frame with a
-- point and no size.
local function rigFrames(base)
  local inner, bar, bare = rigInner(base), CreateFrame("Frame", nil, base), CreateFrame("Frame", nil, base)
  local scaled = CreateFrame("Frame", nil, inner)
  scaled:SetAllPoints(inner)
  scaled:SetScale(R.RIG.scale)
  bar:SetSize(R.RIG.barWidth, R.RIG.barHeight)
  bar:SetPoint("TOP", inner, "BOTTOM", 0, -R.RIG.gap)
  bare:SetPoint("CENTER", base, "CENTER")
  return { base = base, inner = inner, scaled = scaled, bar = bar, bare = bare }
end

-- A font string on the rig's inner frame in the label role, holding a text.
local function rigText(inner, text)
  local fs = plain(inner:CreateFontString(nil, "OVERLAY", "GameFontNormal"), "label")
  fs:SetText(text)
  return fs
end

-- The rig's textures on its inner frame: a small one at its left, and one filling it.
local function rigTextures(rig)
  rig.part, rig.fill = rig.inner:CreateTexture(), rig.inner:CreateTexture()
  rig.part:SetSize(R.RIG.part, R.RIG.part)
  rig.part:SetPoint("LEFT", rig.inner, "LEFT", R.RIG.gap, 0)
  rig.fill:SetAllPoints(rig.inner)
  return rig
end

-- The rig's texts on its inner frame: a line with no width given, and the paragraph at the wrap width.
local function rigTexts(rig)
  rig.line, rig.para = rigText(rig.inner, R.SAMPLES[1]), rigText(rig.inner, R.PARAGRAPH)
  rig.line:SetPoint("TOPLEFT", rig.inner, "TOPLEFT")
  rig.para:SetWidth(R.RIG.wrap)
  rig.para:SetPoint("BOTTOMLEFT", rig.inner, "BOTTOMLEFT")
  return rig
end

-- The rig, built once.
local function theRig()
  R.rig = R.rig or rigTexts(rigTextures(rigFrames(rigBase())))
  return R.rig
end

-- What the frames of the rig measure: sizes from anchors, places against the base, and the scaled frame's left and
-- scale as shares of its parent's, which hold on any screen.
local function frameMeasures(rig, out)
  local base, inner, scaled = rig.base, rig.inner, rig.scaled
  out.innerWidth, out.innerHeight = measure(inner:GetWidth()), measure(inner:GetHeight())
  out.innerLeft, out.innerBottom = less(inner:GetLeft(), base:GetLeft()), less(inner:GetBottom(), base:GetBottom())
  out.scaledWidth, out.scaledLeft = measure(scaled:GetWidth()), share(scaled:GetLeft(), inner:GetLeft())
  out.scaledScale = share(scaled:GetEffectiveScale(), inner:GetEffectiveScale())
  out.barTop, out.barLeft = less(rig.bar:GetTop(), inner:GetBottom()), less(rig.bar:GetLeft(), inner:GetLeft())
  out.bareWidth, out.bareLeft = measure(rig.bare:GetWidth()), less(rig.bare:GetLeft(), base:GetLeft())
  return out
end

-- What the parts of the rig measure: a texture's place and size, and text against its own string measures.
local function partMeasures(rig, out)
  local inner = rig.inner
  out.partLeft, out.partTop = less(rig.part:GetLeft(), inner:GetLeft()), less(rig.part:GetTop(), inner:GetTop())
  out.fillWidth, out.fillHeight = measure(rig.fill:GetWidth()), measure(rig.fill:GetHeight())
  out.lineWidth, out.lineHeight = less(rig.line:GetWidth(), rig.line:GetStringWidth()), less(rig.line:GetHeight(), rig.line:GetStringHeight())
  out.paraWidth, out.paraHeight = measure(rig.para:GetWidth()), less(rig.para:GetHeight(), rig.para:GetStringHeight())
  return out
end

-- The rig's measures, taken while it is shown at no opacity, then hidden again.
local function rigMeasures()
  local rig = theRig()
  rig.base:Show()
  local out = partMeasures(rig, frameMeasures(rig, {}))
  rig.base:Hide()
  return out
end

-- Vanguard's own frames --------------------------------------------------------------------------------

-- One placed frame's size and scale as text, "width height scale".
local function sizeText(frame)
  return measure(frame:GetWidth()) .. " " .. measure(frame:GetHeight()) .. " " .. measure(frame:GetScale())
end

-- The size of each frame Vanguard placed (its movers), by the mover's key: these follow the player's settings, so
-- they are for the reader's eye and nothing is held to them.
local function placedFrames()
  local out = {}
  for _, mover in ipairs(ns.MoverList()) do
    local frame = ns.MoverFrame(mover.key)
    if frame then out[mover.key] = sizeText(frame) end
  end
  return out
end

-- The screen the measures were taken on: UIParent's size and scale.
local function screen()
  return { width = measure(UIParent:GetWidth()), height = measure(UIParent:GetHeight()), scale = measure(UIParent:GetEffectiveScale()) }
end

-- One part of the measures made in a pcall: its record, or { error = the client's words } when it could not be made.
local function part(make)
  local ok, got = pcall(make)
  if ok then return got end
  return { error = R.ErrorWords(got) }
end

-- Every measure of a run: { screen, text, rig, frames }.
function R.Measures()
  return { screen = part(screen), text = part(textMeasures), rig = part(rigMeasures), frames = part(placedFrames) }
end
