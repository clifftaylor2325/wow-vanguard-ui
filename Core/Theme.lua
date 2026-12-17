-- The Vanguard look ("Slate & Brass"): flat dark panels, 1px borders,
-- one accent color and one font. Primitives take a frame and paint it; each
-- is idempotent (a second call just repaints) and every painted frame
-- follows live color changes. Textures are solid colors (WHITE8X8), so
-- nothing depends on art from another addon.
--
-- Every color the addon uses is a named token below. Modules ask for them
-- by name (T.RGB, T.Color, T.Tint, T.BarColor) and never write color
-- numbers themselves; scripts/lib/code-quality.mjs checks that.

local ADDON, ns = ...

-- Per-frame state kept off the game's frames (Core/Events.lua, ns.FrameState).
local vgArrow = ns.FrameState("vgArrow")
local vgChecked = ns.FrameState("vgChecked")
local vgFader = ns.FrameState("vgFader")

local T = {}
ns.Theme = T

T.WHITE = "Interface\\Buttons\\WHITE8X8"

-- Vanguard's own art and fonts (made by scripts/build-media.mjs and scripts/fonts).
T.MEDIA = "Interface\\AddOns\\Vanguard\\Media\\"
T.FONTS = {
  regular = T.MEDIA .. "Fonts\\FiraSansCondensed-Medium.ttf",
  bold = T.MEDIA .. "Fonts\\FiraSansCondensed-SemiBold.ttf",
  -- The faction look's heading fonts (window titles and headings only).
  alliance = T.MEDIA .. "Fonts\\Cinzel-SemiBold.ttf",
  horde = T.MEDIA .. "Fonts\\Metamorphous-Regular.ttf",
}
-- The faction look's crest (Media/Art) and its color, by faction.
T.CRESTS = { Alliance = { "lorc-crossed-swords", "allianceCrest" }, Horde = { "lorc-crossed-axes", "hordeCrest" } }
-- Where a crest goes and how big (units): beside a window title (title), in the options window's footer (footer), on
-- the AFK card (card), and as a watermark on the two reading windows (the quest dialog and quest log) at the wash alpha.
T.CREST = { title = 20, footer = 20, card = 44, watermark = 96, wash = 0.1 }
-- Vanguard's own crest in the options window's header (T.PaintedLogo): its size in units.
T.LOGO = { header = 40 }
-- The AFK screen's painted scene (Media/Art, full colour, 2:1), by faction; everyone else gets the camp.
T.AFK_SCENES = { Alliance = "afk-keep", Horde = "afk-canyon", none = "afk-camp" }
-- The welcome banner's brand mark (Core/Banner.lua): the painted crest (Media/Art) and the name in the Alliance heading
-- font, each a share of the picture's height, in brandGold over a shade (the left edge's alpha) that fades out across
-- `reach` of the picture's width, so the name stays clear of the bright sky.
T.BANNER_MARK = { file = "banner-crest", crest = 0.5, name = 0.12, color = "brandGold", shade = 0.6, reach = 0.7 }
-- Text roles that take the faction's heading font: the three title roles, used only for window, page and card titles.
T.HEADING_ROLES = { display = true, title = true, heading = true }
-- Clients whose script the bundled font doesn't cover use the game's font.
local CLIENT_FONT_LOCALES = { koKR = true, zhCN = true, zhTW = true }
-- Clients whose script the faction look's heading fonts (Cinzel, Metamorphous:
-- Latin only) don't cover keep Fira Sans for headings: Russian names and titles.
local LATIN_HEADING_MISSING = { ruRU = true }

-- A texture from Media/Textures (Bar, Shadow, Glow, Stripes, LogoLeft, ...); LogoLeft is the unit frames' classification diamond.
function T.Texture(name) return T.MEDIA .. "Textures\\" .. name end
-- The line and menu icons that are also baked at the pixel sizes in T.ICON_SIZES (#232): the same names
-- and sizes scripts/lib/media-sources.mjs draws (a media test keeps them equal).
T.ICON_SIZES = { 16, 20, 24, 32 }
T.SIZED_ICONS = {
  "Character", "Spellbook", "Talents", "Professions", "Achievements", "Quests", "Social", "Group",
  "Collections", "Journal", "Shop", "MenuCog", "Help", "Map", "House", "Legacy",
}
local sizedSet = {}
for _, name in ipairs(T.SIZED_ICONS) do sizedSet[name] = true end

-- The smallest baked size at or above `px`, else the largest.
function T.IconSize(px)
  for _, size in ipairs(T.ICON_SIZES) do
    if size >= px then return size end
  end
  return T.ICON_SIZES[#T.ICON_SIZES]
end

-- An icon from Media/Icons (Close, Check, Down, Search, ...). With the sizedIcons setting on, `size` (px)
-- picks the copy baked at the nearest size at or above it, when the icon has one.
function T.Icon(name, size)
  local px = size and sizedSet[name] and T.Settings().sizedIcons and T.IconSize(size) or ""
  return T.MEDIA .. "Icons\\" .. name .. px
end

-- r, g, b, a (0-1) from "rrggbb" and an optional alpha.
local function fromHex(hex, alpha)
  local n = tonumber(hex, 16)
  return { math.floor(n / 65536) / 255, math.floor(n / 256) % 256 / 255, n % 256 / 255, alpha or 1 }
end

-- Named colors: "rrggbb", or { "rrggbb", alpha }.
local TOKENS = {
  -- Surfaces, stepped about 0.04 apart in OKLCH lightness (#229): inset, panel, raised,
  -- raisedHover (an opaque control under the mouse), divider, borderHi (inner bevel, focus base).
  void = "0b0d11", panel = { "13161c", 0.94 }, raised = "1b1f26", inset = { "0c0e13", 0.95 },
  raisedHover = "262a32", borderHi = "43484f",
  -- A push button or dropdown, a step above the surface it sits on (inputs stay inset wells), and under the mouse;
  -- the soft edge every control draws instead of the black one (a white tint, so one value reads on panel, raised and
  -- inset alike; black stays on a window's, menu's and tooltip's outer edge and on the HUD).
  control = "23272f", controlHover = "2c313a", softEdge = { "ffffff", 0.07 },
  -- A window meter's track (T.Meter): the same faint white, so it reads on any surface.
  meterTrack = { "ffffff", 0.07 },
  edge = "000000", sheen = { "ffffff", 0.06 }, divider = "2f343d", shade = { "000000", 0.5 },
  hover = { "ffffff", 0.08 }, darkBar = "2a3039", checked = { "ffffff", 0.25 }, gridline = { "ffffff", 0.12 },
  textShadow = { "000000", 0.9 },
  -- No colour at all: the shadow under dark text on an accent fill (a shadow only blurs it).
  clear = { "000000", 0 },
  -- The dark sweep over an aura icon as its time runs out.
  sweep = { "000000", 0.65 },
  -- The spark on the power bar (the five-second rule, energy ticks) and the swing timer.
  spark = { "ffffff", 0.9 },
  -- Text
  -- Text tiers, brightest first (#227): text, text2, muted; disabled only for disabled and placeholder text
  -- (at least 4.5:1 on panel, raised and inset in every variant, even over a bright world).
  text = "e8eaee", text2 = "c8cdd6", muted = "a6adb9", disabled = "878e9b", white = "ffffff", gold = "ffd100",
  -- The wordmark's gold on the store art and the welcome banner (T.BANNER_MARK), the same in every look.
  brandGold = "e9c874",
  -- State (kept apart from the accent), off the red-green axis (#235, after Okabe-Ito): a bluish
  -- green, an amber and a vermilion, each with a glyph where it stands alone (T.STATE_GLYPHS).
  good = "3fbf9a", warn = "f0b43c", bad = "e8663f", info = "5aa2f0", unknown = "808080",
  -- A mob another player has tagged: its grey X and its nameplate bar (a plain grey, apart from the bluish text greys).
  tapped = "8c8c8c",
  -- The low-health screen-edge vignette (its strength comes from the health curve): a vermilion, off the red-green axis.
  vignette = "d8472a",
  -- Reaction to you
  hostile = "cc4b45", neutral = "e0c24e", friendly = "4db86a",
  -- Resources
  mana = "3e7be0", rage = "cf4a3e", energy = "e6c24a", focus = "e0893c",
  -- Class resources on Retail (Modules/RetailClassBars.lua, with a Devourer's soul fragments and Ebon Might), and a charged combo point (Modules/ComboPoints.lua).
  runes = "c84a5a", holyPower = "f0d878", soulShards = "9b6ad8", chi = "6fe0c0", arcaneCharges = "6f8cf0",
  essence = "4fb8c8", charged = "5ab4f0", soulFragments = "6fd04a", ebonMight = "d9a441",
  -- Threat: yellow, orange, red
  threat1 = "e0c24e", threat2 = "ee8b3a", threat3 = "e0565b",
  -- Dispel types, and the highlight when the type is hidden
  magic = "3c8cf0", curse = "9a55e0", disease = "b08a3a", poison = "3fa34d", dispel = "cc4dff",
  -- Casts
  cast = "e6a93a", channel = "4fc27a", shielded = "8b9099",
  -- Healing overlays
  heal = { "4fc27a", 0.45 }, shield = { "ffffff", 0.35 },
  -- Action button tints, and the attack flash over a button while auto-attack or Auto Shot runs (the state vermilion)
  outOfRange = "e64d4d", noPower = "6680ff", unusable = "666666", attackFlash = { "e8663f", 0.45 },
  -- Experience and reputation
  xp = "940090", rested = { "0063e0", 0.5 },
  repHostile = "cc2121", repUnfriendly = "bf4500", repNeutral = "e6b300", repFriendly = "00991a",
  -- The faction look's crests: Alliance gold, Horde red
  allianceCrest = "d6b25a", hordeCrest = "c8453a",
  -- Zone text
  zoneSanctuary = "69ccf0", zoneFriendly = "1aff1a", zoneHostile = "ff1a1a", zoneContested = "ffb300",
}

-- Token name -> { r, g, b, a }.
T.TOKENS = {}
for name, v in pairs(TOKENS) do
  T.TOKENS[name] = type(v) == "table" and fromHex(v[1], v[2]) or fromHex(v)
end

-- Color assist, shown as Safer colours (#235): with it on, the reaction colors move off the red-green
-- axis, to a friendly blue, a neutral yellow and a hostile vermilion, and the four dispel types keep
-- apart under protanopia, deuteranopia and tritanopia (dE 18 or more; the usual set has 6 for Magic and
-- Curse under deuteranopia). The reputation bar's hostile, neutral and friendly standings and the minimap
-- zone name's friendly and hostile follow the reactions; a sanctuary zone gets a light violet that stays
-- apart from the friendly blue. Token name -> { r, g, b, a }.
T.ASSIST = {
  friendly = fromHex("4a9be8"), neutral = fromHex("e8d25a"), hostile = fromHex("e0663a"),
  magic = fromHex("2f7fe0"), curse = fromHex("d86ac0"), disease = fromHex("e8b030"), poison = fromHex("7ad0b0"),
  repHostile = fromHex("e0663a"), repUnfriendly = fromHex("f5a623"), repNeutral = fromHex("e8d25a"), repFriendly = fromHex("4a9be8"),
  zoneHostile = fromHex("e0663a"), zoneFriendly = fromHex("4a9be8"), zoneSanctuary = fromHex("dcc8ff"),
}

-- The glyph (under Media/Icons) that goes with a state color where it stands alone (#235).
T.STATE_GLYPHS = { good = "Check", warn = "Warn", bad = "Close" }

-- Accent presets for /vg accent and the options swatches, in display order.
-- Jade, orchid and copper (#231) keep clear of class, item quality and state colours.
T.PRESET_ORDER = { "brass", "arcane", "jade", "orchid", "copper" }
T.PRESETS = {
  brass = fromHex("d9a441"), arcane = fromHex("5aa2f0"), jade = fromHex("4fbfa3"),
  orchid = fromHex("b48ae8"), copper = fromHex("c8784a"),
}
-- Earlier preset names still work: fel, void and ember (before #231) and the names before them.
-- A profile keeps the colour it saved, so an earlier fel, void or ember pick stays as it was.
local ALIASES = {
  fel = "jade", void = "orchid", ember = "copper",
  blue = "arcane", bronze = "brass", green = "jade", purple = "orchid", red = "copper",
}
-- An earlier name read from T.PRESETS gives the preset it now stands for, so other code and addons
-- that read T.PRESETS.fel keep working (pairs over T.PRESETS still lists only the five).
setmetatable(T.PRESETS, { __index = function(_, name) return ALIASES[name] and T.PRESETS[ALIASES[name]] end })

-- Theme variants (#237): token sets that swap surfaces and text, chosen with the variant setting
-- ("default" is none). A variant's tokens win over the saved panel and inset colours; `assist` turns
-- Color assist on, `ring` is the accent focus ring in screen pixels, `flat` drops gradients.
T.VARIANT_ORDER = { "default", "contrast", "vellum", "classic", "midnight", "obsidian", "moss", "ember" }
T.VARIANTS = {
  -- High Contrast: opaque near-black panels, white text, no sheen, edges that clear 3:1 on panel, raised and control
  -- (WCAG's bar for a control's edge), and the default look's state hues made lighter, off the red-green axis like
  -- them (pure green and red sat 16 apart under deuteranopia).
  contrast = {
    label = ns.L["High contrast"], assist = true, ring = 2, flat = true,
    tokens = {
      panel = "0a0b0e", inset = "050608", raised = "14161b", raisedHover = "22262d", divider = "3a414c", borderHi = "727a88",
      control = "1e2128", controlHover = "2a2f37",
      wellEdge = "6a7280", softEdge = "6a7280", meterTrack = "22262d",
      sheen = { "ffffff", 0 },
      text = "ffffff", text2 = "dfe3ea", muted = "b8bfca",
      good = "41ddb1", warn = "ffcb37", bad = "ff7647", info = "4da6ff",
    },
  },
  -- Classic (#218): dark leather and bronze, gold-cream text, a bronze border, the window ornaments on.
  -- Own colours only; nothing from the game's art.
  classic = {
    label = ns.L["Classic look"], ornaments = true, minimapRound = true, barBacking = true,
    tokens = {
      panel = { "1c1610", 0.96 }, inset = { "120d09", 0.96 }, raised = "2b2117", divider = "4a3a24", edge = "6b5230",
      sheen = { "ffd27a", 0.08 }, text = "f2e2b6", text2 = "d4bf8c", muted = "a4926a",
      raisedHover = "352b20", borderHi = "5c4f3e", darkBar = "3f3124", control = "32281d", controlHover = "3b3125",
    },
  },
  -- Vellum & Ink: a warm dark with cream text and brass.
  vellum = {
    label = ns.L["Vellum and ink"],
    tokens = {
      panel = { "1a1612", 0.94 }, inset = { "100d0a", 0.95 }, raised = "241f19", divider = "3a3226",
      text = "efe6d2", text2 = "d2c6ad", muted = "a29780",
      raisedHover = "302a23", borderHi = "4d463c", darkBar = "363028", control = "2c2720", controlHover = "373029",
    },
  },
  -- Midnight: a cold navy-black with steel-blue dividers and ice-blue text.
  midnight = {
    label = ns.L["Midnight"],
    tokens = {
      panel = { "0d1220", 0.94 }, inset = { "080c16", 0.95 }, raised = "151c2e", divider = "2a3550",
      text = "e6eefc", text2 = "c3cfe6", muted = "9aa8c4",
      raisedHover = "1f273b", borderHi = "40495f", darkBar = "232c44", control = "1c2437", controlHover = "242d42",
    },
  },
  -- Obsidian: neutral charcoal with no warm or cold tint, light grey text and a thin silver edge.
  obsidian = {
    label = ns.L["Obsidian"],
    tokens = {
      panel = { "141414", 0.94 }, inset = { "0c0c0c", 0.95 }, raised = "1e1e1e", divider = "343434", edge = "5c5c5c",
      text = "ececec", text2 = "cfcfcf", muted = "a8a8a8",
      raisedHover = "292929", borderHi = "484848", darkBar = "2f2f2f", control = "262626", controlHover = "2f2f2f",
    },
  },
  -- Moss: a dark forest green with mossy dividers and pale sage text.
  moss = {
    label = ns.L["Moss"],
    tokens = {
      panel = { "101a14", 0.94 }, inset = { "0a110d", 0.95 }, raised = "18261d", divider = "2c4232",
      text = "e4eee6", text2 = "c3d4c7", muted = "98ad9e",
      raisedHover = "223228", borderHi = "445548", darkBar = "26382c", control = "1f2e25", controlHover = "28392e",
    },
  },
  -- Ash and ember: smoky grey with a dim rust edge and dividers, warm grey text.
  ember = {
    label = ns.L["Ash and ember"],
    tokens = {
      panel = { "1a1718", 0.94 }, inset = { "110f10", 0.95 }, raised = "262223", divider = "4a2e2a", edge = "5a2c24",
      text = "ebe4e2", text2 = "cfc5c2", muted = "a89c98",
      raisedHover = "322d2e", borderHi = "5b4440", darkBar = "383334", control = "2e2a2b", controlHover = "393334",
    },
  },
}
for _, v in pairs(T.VARIANTS) do
  for name, c in pairs(v.tokens) do v.tokens[name] = type(c) == "table" and fromHex(c[1], c[2]) or fromHex(c) end
  -- A well's edge (GW.WELL, the game windows' wells) is the variant's inset colour, so it draws no line, unless the
  -- variant names its own (High contrast keeps a visible one).
  v.tokens.wellEdge = v.tokens.wellEdge or v.tokens.inset
  -- A lifted control's fill and hover: each built-in variant names its own, a step above raised and above raisedHover
  -- (raised < control < raisedHover < controlHover < divider); one another addon adds without them takes its raised
  -- colour and hover.
  v.tokens.control, v.tokens.controlHover = v.tokens.control or v.tokens.raised, v.tokens.controlHover or v.tokens.raisedHover
end

local DEFAULTS = {
  -- A theme variant (#237, #218): "default", "contrast", "vellum", "classic", "midnight", "obsidian", "moss", "ember".
  variant = "default",
  -- Panel corners: "rounded" (the style guide's radius scale, T.CORNER_SIZES) or "square" (one border language, as
  -- before 0.9.13; theme.roundedDefault marks a profile moved to rounded once, see roundedByDefault below).
  corners = "rounded",
  -- Shield corners: the frames that ask for them (the unit frames) get T.CORNER_CUT cuts; under the Shield HUD look,
  -- the tools (cast bars, the bar plinth) get them instead.
  shield = true,
  -- The HUD look (Core/HudLook.lua): "plain" (flat frames as before 0.9.5) or "shield" (every unit frame a shield
  -- pointing away from your character, fills growing toward it, a brass hairline in your and your target's rims).
  hudLook = "shield",
  accent = T.PRESETS.brass,
  panel = T.TOKENS.panel,
  inset = T.TOKENS.inset,
  border = T.TOKENS.edge,
  font = "",
  outline = "",
  pixelScale = false,
  -- Screen pixels per UI unit at pixel-perfect scale (a whole number; the Pixel-perfect screen preset sets it).
  -- 0 picks one for the screen (T.AutoPixelMultiple), so the switch alone never makes a 4K screen tiny.
  pixelMultiple = 0,
  -- Texel snapping for still textures (borders, fills, dividers, sheens); off until the in-game A/B test (#226).
  texelSnap = false,
  -- Shadows and glows as one nine-slice texture each; off until the in-game check (#236).
  sliceRings = false,
  -- A subtle top-to-bottom lightness shift on floating windows' fills (#259); off by default.
  panelGradient = false,
  -- A brass rule or corner brackets on a few large windows (#238); off by default.
  ornaments = false,
  -- Experiments with 12.x client features (#239), each off until its in-game A/B check: world text
  -- (outlined roles) drawn with the SLUG font flag, and big windows drawn through a frame buffer
  -- while they open and close.
  slugText = false,
  frameBuffer = false,
  -- Line and menu icons drawn at the pixel size they show at (#232); off until its in-game check.
  sizedIcons = false,
  textScale = 1,
  barTexture = "vanguard",
  -- The surface over floating windows' fills (Core/PanelTexture.lua): "flat", a built-in or a shared background's name.
  panelTexture = "flat",
  -- Soft shadows under HUD frames (unit frames, bars, minimap).
  hudShadow = false,
  -- The soft shadow round floating windows, dialogs, menus and cards; off leaves only their crisp edge over bright ground.
  windowShadow = true,
  -- Reaction colors off the red-green axis (#235, General -> Look; on reload).
  colorAssist = false,
  -- Safer colours also come on while the game's own colour-blind mode is on (read once, so on a reload).
  colorAssistGame = true,
  smoothBars = true,
  reduceMotion = false,
  -- The state cues (T.PlayCue): combat start, proc ring, cooldown ready, low health. Reduce motion turns them off too.
  motionCues = true,
  sounds = true,
  -- The faction look: "crest" (your faction's crest only), "auto" (the crest and the heading font) or "off".
  faction = "crest",
  -- The accent follows your class colour (T.SetClassAccent): each character that uses the profile gets its own at
  -- login. Any picked accent (a preset, a hex, a reset) turns it off.
  accentClass = false,
}

-- Painted frames: frame -> { kind, opts, parts }. Weak, so hidden frames
-- that get collected don't stay here.
local painted = setmetatable({}, { __mode = "k" })
-- One function per registry the theme's walks read (each takes a region or frame and drops it from its registry), run by
-- T.Forget on a dropped page. On T: this file is close to Lua's limit on top-level locals.
T.forgetters = {}
T.forgetters[#T.forgetters + 1] = function(r) painted[r] = nil end
local listeners = {}
-- Every crest texture (weak), repainted when the theme changes.
local crests = setmetatable({}, { __mode = "k" })
T.forgetters[#T.forgetters + 1] = function(r) crests[r] = nil end
-- Every window with an ornament (#238): frame -> its pieces (weak), repainted when the theme changes.
local ornaments = setmetatable({}, { __mode = "k" })
T.forgetters[#T.forgetters + 1] = function(r) ornaments[r] = nil end

-- Theme settings in the active profile, with defaults.
function T.Settings()
  return ns.Settings("theme", DEFAULTS)
end

-- The theme's defaults, for comparing another profile's theme with the one in use (Core/ProfileSwitch.lua).
T.DEFAULTS = DEFAULTS

-- Profiles saved or exported before the rename (ForeverUI 0.3.0 and earlier)
-- call the bundled bar style "forever"; it is "vanguard" now. A profile that saved a
-- variant since removed (Frost, the light look, dropped in 0.6.0) goes back to the default.
-- A multiple setup stored as a fixed number (0.9.0 to 0.9.2) goes back to 0, so it follows the screen (H31-11-1).
local function renamedTheme(saved)
  if type(saved.pixelMultiple) == "number" and saved.pixelMultiple ~= 0 then saved.pixelMultiple = nil end
  if saved.barTexture == "forever" then saved.barTexture = "vanguard" end
  if saved.variant ~= nil and not T.VARIANTS[saved.variant] and saved.variant ~= "default" then saved.variant = nil end
end
ns.Migrate("theme", renamedTheme)

-- Rounded corners became the default in 0.9.13 (the style guide). Theme settings are saved whole, so every profile
-- before it holds "square" whether the player picked it or not: once, it becomes rounded (What's new points to
-- General -> Look -> Corners for anyone who wants square back); a Square picked after the move stays.
local function roundedByDefault(saved)
  if saved.roundedDefault then return end
  if saved.corners == "square" then saved.corners = nil end
  saved.roundedDefault = true
end
ns.Migrate("theme", roundedByDefault)

-- r, g, b of the accent color.
function T.Accent()
  local c = T.Settings().accent
  return c[1], c[2], c[3]
end

-- The active theme variant (a T.VARIANTS entry), or nil for the default look.
function T.Variant()
  return T.VARIANTS[T.Settings().variant]
end

-- The default look's stand-in for a variant: no fields, shared, so `(T.Variant() or T.NO_VARIANT).flat` makes no table
-- on the paint paths that ask it many times a second. Never written to.
T.NO_VARIANT = setmetatable({}, { __newindex = function() error("T.NO_VARIANT is read-only") end })

-- r, g, b, a of the panel (or, with inset, the darker inset) fill.
function T.PanelColor(inset)
  local v = T.Variant()
  local c = v and v.tokens[inset and "inset" or "panel"] or T.Settings()[inset and "inset" or "panel"]
  return c[1], c[2], c[3], c[4]
end

-- The user-adjustable tokens live in the theme settings (the rest are fixed). A well's edge follows the inset colour.
local SETTING_TOKENS = { accent = "accent", panel = "panel", inset = "inset", edge = "border", wellEdge = "inset" }

-- The accent's text and dim variants (#230), each { OKLCH lightness change, chroma factor }:
-- accentText is lighter, for accent-coloured text; accentDim is darker, for borders and
-- ornament only, never text. Brass d9a441 gives e6b45b and 8a6a2f.
T.ACCENT_VARIANTS = { accentText = { 0.047, 0.94 }, accentDim = { -0.207, 0.67 } }

-- An sRGB channel (0-1) in linear light, and back.
local function linear(c) return c <= 0.04045 and c / 12.92 or ((c + 0.055) / 1.055) ^ 2.4 end
-- A linear channel back in sRGB, clamped to 0-1 (a variant can fall outside the gamut).
local function gamma(c)
  c = math.max(0, math.min(1, c))
  return c <= 0.0031308 and c * 12.92 or 1.055 * c ^ (1 / 2.4) - 0.055
end

-- An sRGB colour in OKLab: L, a, b (Bjorn Ottosson's matrices).
local function toOklab(r, g, b)
  r, g, b = linear(r), linear(g), linear(b)
  local l = (0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b) ^ (1 / 3)
  local m = (0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b) ^ (1 / 3)
  local s = (0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b) ^ (1 / 3)
  return 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s
end

-- An OKLab colour back in sRGB: r, g, b (0-1).
local function fromOklab(L, a, b)
  local l = (L + 0.3963377774 * a + 0.2158037573 * b) ^ 3
  local m = (L - 0.1055613458 * a - 0.0638541728 * b) ^ 3
  local s = (L - 0.0894841775 * a - 1.2914855480 * b) ^ 3
  return gamma(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    gamma(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    gamma(-0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s)
end

-- Variant name -> { from = the accent's r, g, b it was made from, under = the floor's surface, c = its colour }, so it's
-- worked out once per accent and look (compared channel by channel: no string is built on the colour lookups of every
-- bar update).
local variants = {}

-- A contrast floor for an accent variant (style guide review, finding 6): accentText is made lighter until it reads at
-- `ratio` on the `over` surface (a menu's current item, a selected row), for a class or custom accent as dark as the
-- Shaman's 0070dd; `step` is the OKLCH lightness added each try. The five presets clear it unchanged.
T.ACCENT_FLOOR = { accentText = { over = "controlHover", ratio = 4.5, step = 0.01 } }

-- The WCAG relative luminance of an sRGB colour (0-1 channels).
function T.Luminance(r, g, b)
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
end

-- The WCAG contrast ratio of two colours, each { r, g, b } (1 to 21).
function T.Contrast(c1, c2)
  local l1, l2 = T.Luminance(c1[1], c1[2], c1[3]), T.Luminance(c2[1], c2[2], c2[3])
  return (math.max(l1, l2) + 0.05) / (math.min(l1, l2) + 0.05)
end

-- An accent variant's OKLab lightness raised step by step until its colour clears the floor on `under` (or is white).
function T.FloorLightness(L, A, B, floor, under)
  local r, g, b = fromOklab(L, A, B)
  while L < 1 and T.Contrast({ r, g, b }, under) < floor.ratio do
    L = math.min(1, L + floor.step)
    r, g, b = fromOklab(L, A, B)
  end
  return r, g, b
end

-- Whether a cached variant was made from accent `a` on the surface ur, ug, ub (nil when it has no floor); read with no
-- table made, as this runs on colour lookups.
function T.SameAccentSource(hit, a, ur, ug, ub)
  if not (hit and hit.from[1] == a[1] and hit.from[2] == a[2] and hit.from[3] == a[3]) then return false end
  return ur == nil or (hit.under[1] == ur and hit.under[2] == ug and hit.under[3] == ub)
end

-- An accent variant's colour, made from accent `a` (the theme settings' own; cached until it or the look changes),
-- lifted to its contrast floor when it has one.
local function accentVariant(name, a)
  local v, floor, hit, ur, ug, ub = T.ACCENT_VARIANTS[name], T.ACCENT_FLOOR[name], variants[name]
  if floor then ur, ug, ub = T.RGB(floor.over) end
  if T.SameAccentSource(hit, a, ur, ug, ub) then return hit.c end
  local L, A, B = toOklab(a[1], a[2], a[3])
  L, A, B = math.max(0, math.min(1, L + v[1])), A * v[2], B * v[2]
  local r, g, b = fromOklab(L, A, B)
  if floor then r, g, b = T.FloorLightness(L, A, B, floor, { ur, ug, ub }) end
  variants[name] = { from = { a[1], a[2], a[3] }, under = { ur, ug, ub }, c = { r, g, b, 1 } }
  return variants[name].c
end

-- The label colour on an accent fill (a primary button, a lit segment or chip; token "onAccent"): void or text,
-- whichever reads better on the accent (style guide review, finding 6: a dark class colour such as the Shaman's
-- gave void 4.04:1).
T.ON_ACCENT = { "void", "text" }

-- The fill a primary button hovers to (token "onAccentHover"), by its label: lighter than the accent under a void
-- label, darker under a text label, so the label keeps its contrast under the mouse.
T.ON_ACCENT_HOVER = { void = "accentText", text = "accentDim" }

-- The name of the T.ON_ACCENT colour with the most contrast on the accent now (no tables: it runs on each label paint).
function T.OnAccent()
  local lit, best, most = T.Luminance(T.RGB("accent")), nil, 0
  for _, name in ipairs(T.ON_ACCENT) do
    local l = T.Luminance(T.RGB(name))
    local ratio = (math.max(l, lit) + 0.05) / (math.min(l, lit) + 0.05)
    if ratio > most then best, most = name, ratio end
  end
  return best
end

-- The tokens that name another token by the accent now (T.RGB resolves each to the colour it names).
T.LABEL_TOKENS = {
  onAccent = T.OnAccent,
  -- The fill a primary button hovers to under its label now.
  onAccentHover = function() return T.ON_ACCENT_HOVER[T.OnAccent()] end,
}

-- Whether the game's own colour-blind mode (the colorblindMode CVar) is on; read once, then kept.
function T.GameColorBlind()
  if T.gameColorBlind == nil then
    local ok, v = pcall(GetCVar, "colorblindMode")
    T.gameColorBlind = ok and (v == "1" or v == true) or false
  end
  return T.gameColorBlind
end

-- Whether Safer colours apply: the switch, the High contrast look, or the game's colour-blind mode.
-- `s` is the theme settings, for a caller that has them already (T.RGB); else they are read.
---@param s table|nil
---@return boolean
function T.ColorAssist(s)
  s = s or T.Settings()
  local v = T.VARIANTS[s.variant]
  return s.colorAssist or (v and v.assist) or (s.colorAssistGame and T.GameColorBlind()) or false
end

-- r, g, b, a of a named color (see TOKENS; accent, panel, inset and edge follow the settings,
-- accentText and accentDim follow the accent, and the reactions follow Color assist). The first
-- source that has the name wins: the variant's tokens, the accent variant, the saved setting, Color
-- assist's colours, then TOKENS. The settings are read once (this runs on every bar update).
function T.RGB(name)
  local s, key = T.Settings(), SETTING_TOKENS[name]
  local v = T.VARIANTS[s.variant]
  local c = v and v.tokens[name]
  if not c and T.ACCENT_VARIANTS[name] then c = accentVariant(name, s.accent) end
  if not c and T.LABEL_TOKENS[name] then return T.RGB(T.LABEL_TOKENS[name]()) end
  if not c and key then c = s[key] end
  if not c and T.ColorAssist(s) then c = T.ASSIST[name] end
  c = c or T.TOKENS[name]
  if not c then error("Vanguard: no color named " .. tostring(name), 2) end
  return c[1], c[2], c[3], c[4] or 1
end

-- "ffrrggbb" for a named color, for |c escape codes in chat and tooltip text.
function T.Hex(name)
  local r, g, b = T.RGB(name)
  return string.format("ff%02x%02x%02x", math.floor(r * 255 + 0.5), math.floor(g * 255 + 0.5), math.floor(b * 255 + 0.5))
end

-- Text wrapped in a named color's escape code.
function T.Paint(text, name)
  return "|c" .. T.Hex(name) .. text .. "|r"
end

-- Every region T.Tint coloured (weak): region -> { token, alpha, r, g, b, a } as last set, so T.Refresh
-- re-tints it after an accent or variant change, and forgets one recoloured by hand since (refreshTints).
local tinted = setmetatable({}, { __mode = "k" })
T.forgetters[#T.forgetters + 1] = function(r) tinted[r] = nil end

-- Every status bar T.BarColor coloured (weak): bar -> { token, r, g, b, a } as last set (a table on T, not a local:
-- this file is close to Lua's limit on top-level locals).
T.barColored = setmetatable({}, { __mode = "k" })
T.forgetters[#T.forgetters + 1] = function(r) T.barColored[r] = nil end

-- Colors a region with a named color (vertex color), at an optional alpha; remembered, so the
-- colour follows the accent and the variant (a region recoloured by hand since is left alone).
function T.Tint(region, name, alpha)
  local r, g, b, a = T.RGB(name)
  a = alpha or a
  region:SetVertexColor(r, g, b, a)
  local m = tinted[region] or {}
  m.token, m.alpha, m.r, m.g, m.b, m.a = name, alpha, r, g, b, a
  tinted[region] = m
  return region
end

-- Whether a region's vertex colour (a status bar's fill colour) is still the one T.Tint (T.BarColor) last set on it,
-- within a 255th on each channel (a client that can't say gives no colour, or a hidden one such as the dispel engine's
-- on a debuff badge, and the region is forgotten: a hidden value is never compared).
local function stillTinted(region, m)
  local get = region.GetVertexColor or region.GetStatusBarColor
  if not get then return false end
  local r, g, b, a = get(region)
  if ns.IsSecret(r) or ns.IsSecret(g) or ns.IsSecret(b) or ns.IsSecret(a) then return false end
  return type(r) == "number" and math.abs(r - m.r) < 0.004 and math.abs(g - m.g) < 0.004
    and math.abs(b - m.b) < 0.004 and math.abs((a or 1) - m.a) < 0.004
end

-- Whether the client has closed a region to addons (a plate's aura icon in an instance): every call on it but this
-- one raises, and it has no way back, so the theme's walks leave it and forget it (on T: this file is close to Lua's
-- limit on top-level locals).
function T.Closed(region)
  return type(region.IsForbidden) == "function" and region:IsForbidden() == true
end

-- Whether the client holds a region back from addon code for now (an aura button and what hangs from it while aura
-- information is secret: IsForbidden still says no, every other call raises). A hidden or refused answer counts as held.
---@param region table
---@return boolean
function T.Held(region)
  if T.Closed(region) or type(region.CanBeAccessedInContext) ~= "function" then return false end
  local ok, open = pcall(region.CanBeAccessedInContext, region)
  return not (ok and ns.IsTrue(open))
end

-- Runs fn(key, value) for every entry of a registry, each under ns.Try (reported as `where`), so one entry that fails
-- (a frame the client changed under Vanguard: a hidden value, a call it refuses) is reported and every other entry is
-- still done. The theme's walks over every painted frame, string and texture go through here. A held entry (T.Held)
-- is left and kept, and noted in T.heldBack, so it takes the new look once the client lets it go (T.CatchUpHeld).
---@param where string
---@param registry table
---@param fn function
function T.EachTried(where, registry, fn)
  for key, value in pairs(registry) do
    if T.Held(key) then T.heldBack = true else ns.Try(where, fn, key, value) end
  end
end

-- Re-tints a remembered region whose colour is still what T.Tint set; one recoloured by hand since (a class colour,
-- say), or closed to addons, is forgotten instead.
local function retint(region, m)
  if not T.Closed(region) and stillTinted(region, m) then T.Tint(region, m.token, m.alpha) else tinted[region] = nil end
end

-- Recolours a remembered status bar as retint does a region.
local function recolorBar(bar, m)
  if not T.Closed(bar) and stillTinted(bar, m) then T.BarColor(bar, m.token) else T.barColored[bar] = nil end
end

-- Re-tints every remembered region and bar (after an accent or variant change), each on its own (T.EachTried).
local function refreshTints()
  T.EachTried("re-tint", tinted, retint)
  T.EachTried("re-colour bar", T.barColored, recolorBar)
end

-- Colors a status bar's fill with a named color; remembered (weak), so the fill follows the accent and the variant
-- (a bar recoloured by hand since is left alone and forgotten, as for T.Tint).
function T.BarColor(bar, name)
  local r, g, b, a = T.RGB(name)
  bar:SetStatusBarColor(r, g, b, a)
  local m = T.barColored[bar] or {}
  m.token, m.r, m.g, m.b, m.a = name, r, g, b, a
  T.barColored[bar] = m
  return bar
end

-- The game's own font.
local function clientFont()
  return STANDARD_TEXT_FONT or "Fonts\\FRIZQT__.TTF"
end

-- The client's locale ("enUS", "ruRU", ...), or "" when it can't say.
local function locale()
  return type(GetLocale) == "function" and GetLocale() or ""
end

-- True when the game's font must be used: chosen, or a Korean or Chinese client.
local function useClientFont(s)
  return s.font == "client" or CLIENT_FONT_LOCALES[locale()] == true
end

-- True when the client can load the font file at path: Vanguard's own always, any other asked once of a
-- hidden FontString (SetFont may return false or raise an error for a file that is not there; no answer counts as yes).
function T.FontLoads(path)
  if path == T.FONTS.regular or path == T.FONTS.bold then return true end
  if T.fontLoads[path] == nil then
    T.fontTester = T.fontTester or UIParent:CreateFontString(nil, "BACKGROUND")
    local ok, set = pcall(T.fontTester.SetFont, T.fontTester, path, 12, "")
    T.fontLoads[path] = ok and set ~= false
  end
  return T.fontLoads[path]
end
T.fontLoads = {}

-- The font a chosen name stands for: a font shared through LibSharedMedia (Core/SharedMedia.lua) or a
-- font path (older settings), when the client can load it; nil otherwise (its addon is gone).
local function chosenFont(name)
  local path = T.SharedPath("font", name) or (name:find("\\", 1, true) and name)
  return path and T.FontLoads(path) and path or nil
end

-- The UI font path (bold: the SemiBold weight) and outline flag. Settings:
-- font "" is the bundled Fira Sans Condensed, "client" the game's font,
-- anything else a shared font's name; a name no longer shared falls back to Fira.
function T.Font(bold)
  local s = T.Settings()
  if useClientFont(s) then return clientFont(), s.outline end
  local chosen = s.font ~= "" and chosenFont(s.font)
  if chosen then return chosen, s.outline end
  return bold and T.FONTS.bold or T.FONTS.regular, s.outline
end

-- Parts --------------------------------------------------------------------------------

-- A solid-color texture on frame at a draw layer (and sublevel), of a snapping class (T.SNAP_CLASSES).
local function solid(frame, layer, sublevel, class)
  local t = frame:CreateTexture(nil, layer, nil, sublevel)
  t:SetTexture(T.WHITE)
  return T.Snap(t, class)
end

-- Texel snapping policy (#226): which classes of texture snap to the pixel grid while
-- texel snapping is on. Still lines and fills snap; anything that moves or scales
-- (bar fills, sparks, cooldown swipes) and art (icons, soft rings) stays off.
T.SNAP_CLASSES = { border = true, fill = true, divider = true, sheen = true, bar = false, spark = false, swipe = false, icon = false }
-- The sharpening bias a snapped texture gets (0 to 1).
T.SNAP_BIAS = 1
-- Every texture T.Snap has seen -> its class (weak), so a switch reaches them all.
local snapClass = setmetatable({}, { __mode = "k" })
T.forgetters[#T.forgetters + 1] = function(r) snapClass[r] = nil end

-- Sets a texture's pixel-grid snapping for its class: on (with the bias) only for a still
-- class while texel snapping is on; off otherwise, as before #226.
local function applySnap(texture, class)
  local on = T.SNAP_CLASSES[class] == true and T.Settings().texelSnap == true
  texture:SetSnapToPixelGrid(on)
  texture:SetTexelSnappingBias(on and T.SNAP_BIAS or 0)
end

-- Puts a texture under the snapping policy for its class (default "icon": off, so 1 px
-- lines and icon edges stay crisp at any UI scale instead of blurring or jumping).
function T.Snap(texture, class)
  if texture.SetSnapToPixelGrid then
    snapClass[texture] = class or "icon"
    applySnap(texture, class or "icon")
  end
  return texture
end

-- Puts one texture T.Snap has seen under the policy again, or forgets it once it is closed to addons (T.Closed).
local function snapOrForget(texture, class)
  if T.Closed(texture) then snapClass[texture] = nil else applySnap(texture, class) end
end

-- Puts every texture T.Snap has seen under the policy again (after a switch or a profile load), each on its own.
local function reSnap()
  T.EachTried("texel snap", snapClass, snapOrForget)
end

-- Turns texel snapping for still textures on or off (the A/B test, #226), at once.
function T.SetTexelSnap(on)
  T.Settings().texelSnap = on == true
  reSnap()
end

-- Pixels ----------------------------------------------------------------------------

-- The screen's height in physical pixels (768 when the client can't say).
local function screenHeight()
  local get = _G.GetPhysicalScreenSize
  if type(get) ~= "function" then return 768 end
  local _, h = get()
  return type(h) == "number" and h > 0 and h or 768
end

-- The least effective scale a frame is drawn at. Below it the client is only holding the frame shrunk: it
-- hands a nameplate over at about 0.01, and a pixel sized for that is a dark block tens of units thick
-- once the plate grows, on an aura icon the client has since closed to addons for good.
T.MIN_SCALE = 0.1

-- The screen's (UIParent's) effective scale, or 1 when it has none it can say plainly.
---@return number
function T.ScreenScale()
  local ui = UIParent and UIParent.GetEffectiveScale and ns.PlainNumber(UIParent:GetEffectiveScale())
  return ui and ui >= T.MIN_SCALE and ui or 1
end

-- The scale to size a pixel for: `scale` itself when a frame is drawn at it; the screen's (T.ScreenScale)
-- for a frame held shrunk below T.MIN_SCALE or whose scale the client hides (a plate's: a hidden value is never
-- compared); 1 when it is no positive number.
---@param scale any
---@return number
function T.DrawnScale(scale)
  if ns.IsSecret(scale) then return T.ScreenScale() end
  if type(scale) ~= "number" or scale <= 0 then return 1 end
  if scale >= T.MIN_SCALE then return scale end
  return T.ScreenScale()
end

-- A frame's effective scale as a pixel is sized for it (T.DrawnScale; UIParent's, or 1, when it has none).
local function scaleOf(frame)
  local f = frame and frame.GetEffectiveScale and frame or UIParent
  return T.DrawnScale(f and f.GetEffectiveScale and f:GetEffectiveScale())
end

-- One screen pixel in UI units at scale 1 (768 / screen height): the client's own
-- factor when PixelUtil has it, else worked out from the screen height.
local function pixelFactor()
  local util = _G.PixelUtil
  if type(util) == "table" and type(util.GetPixelToUIUnitFactor) == "function" then
    local factor = util.GetPixelToUIUnitFactor()
    if type(factor) == "number" and factor > 0 then return factor end
  end
  return 768 / screenHeight()
end

-- How long one screen pixel is in a frame's units, so a border of this size is
-- exactly one pixel at any UI scale. Never rounded to whole UI units: the client's
-- GetNearestPixelSize(1, scale, 1) would give 2 px at 1440p and 3 px at 4K.
function T.Pixel(frame)
  return pixelFactor() / scaleOf(frame)
end

-- T.Pixel for a frame whose effective scale the caller has read already (`scale`, as T.DrawnScale
-- takes it), so a loop over a holder's icons reads it once.
---@param scale number
---@return number
function T.PixelAtScale(scale)
  return pixelFactor() / T.DrawnScale(scale)
end

-- The UI scale that makes one UI unit one screen pixel (768 / screen height).
function T.PixelPerfectScale()
  return pixelFactor()
end

-- How many screen pixels one UI unit covers at the current UI scale (1 at pixel-perfect scale).
function T.PixelsPerUnit()
  return scaleOf(UIParent) * screenHeight() / 768
end

-- What every pixel size and layout is worked out from, as one string: a screen pixel in UI units, the screen's
-- scale and its size in UI units. While it stays the same, nothing sized for it needs sizing again.
---@return string
function T.ScreenKey()
  local w, h = UIParent:GetSize()
  return table.concat({ pixelFactor(), T.ScreenScale(), ns.PlainNumber(w) or 0, ns.PlainNumber(h) or 0 }, " ")
end

-- The screen (T.ScreenKey) everything painted so far is sized for: the one this file loaded on, then the one of
-- each T.SizeForScreen; nil while a screen change waits to be sized for.
T.sizedFor = T.ScreenKey()

-- Sizes asked for through T.PixelSize: frame -> { w, h, even }. Weak, so a frame that is
-- collected doesn't stay; a scale or screen change rounds them all again (T.Rescale).
local pixelSized = setmetatable({}, { __mode = "k" })
T.forgetters[#T.forgetters + 1] = function(r) pixelSized[r] = nil end
-- Called after every scale or screen change has been rounded again (T.OnScale).
local scaleListeners = {}

-- A length in frame's units rounded to whole screen pixels at its scale now
-- (mult * floor(x / mult + 0.5), mult being T.Pixel). With even it is an even
-- number of pixels, so a frame centred on an even-width parent stays on whole pixels.
function T.PixelRound(frame, length, even)
  local step = T.Pixel(frame) * (even and 2 or 1)
  return math.floor(length / step + 0.5) * step
end

-- Sizes a frame to w x h rounded to whole screen pixels (even counts with `even`, for
-- a centred frame), and remembers the size asked for, so T.Rescale rounds it again.
function T.PixelSize(frame, w, h, even)
  pixelSized[frame] = { w, h, even }
  frame:SetSize(T.PixelRound(frame, w, even), T.PixelRound(frame, h, even))
  return frame
end

-- Sets `region` one screen pixel inside `owner` on every side, and again after each scale change
-- (T.Rescale), so a crop or fill stays one pixel in at any UI or frame scale.
---@param region table
---@param owner table
---@return table region
function T.PixelInset(region, owner)
  pixelSized[region] = { place = T.PixelInset, owner = owner }
  local px = T.Pixel(owner)
  region:ClearAllPoints()
  region:SetPoint("TOPLEFT", owner, "TOPLEFT", px, -px)
  region:SetPoint("BOTTOMRIGHT", owner, "BOTTOMRIGHT", -px, px)
  return region
end

-- Sets a line's height to one screen pixel of `owner`, and again after each scale change (T.Rescale).
---@param line table
---@param owner table
---@return table line
function T.PixelHeight(line, owner)
  pixelSized[line] = { place = T.PixelHeight, owner = owner }
  line:SetHeight(T.Pixel(owner))
  return line
end

-- Sets a line's width to one screen pixel of `owner`, and again after each scale change (T.Rescale).
---@param line table
---@param owner table
---@return table line
function T.PixelWidth(line, owner)
  pixelSized[line] = { place = T.PixelWidth, owner = owner }
  line:SetWidth(T.Pixel(owner))
  return line
end

-- Calls fn() (out of combat) after a UI scale, screen or frame scale change, once
-- T.PixelSize frames are rounded again: for layouts that place things on whole pixels. Guarded, so one listener
-- that fails stops no other.
function T.OnScale(fn)
  scaleListeners[#scaleListeners + 1] = ns.Guard("scale change", fn)
end

-- Rounds one T.PixelSize frame's remembered size again for its scale now; a region placed with
-- T.PixelInset, T.PixelHeight or T.PixelWidth is placed again instead.
local function reround(frame, s)
  if s.place then return s.place(frame, s.owner) end
  frame:SetSize(T.PixelRound(frame, s[1], s[3]), T.PixelRound(frame, s[2], s[3]))
end

-- Repaints every painted frame and rounds every T.PixelSize frame again for the scale now (each on its own),
-- then tells the T.OnScale listeners.
local function resizeAll()
  T.Repaint()
  T.EachTried("pixel size", pixelSized, reround)
  for _, fn in ipairs(scaleListeners) do fn() end
end

-- After a scale change: rounds the remembered sizes again on the next frame, once however
-- often it is asked for, and out of combat (some of them are secure frames).
function T.Rescale()
  ns.Soon("pixel sizes", function() ns.OutOfCombat(resizeAll, "pixel sizes") end)
end

-- Where a frame's border is drawn: a status bar's on top (its fill would cover
-- a BORDER-layer line), anything else's under its content.
local function edgeLayer(frame)
  local bar = frame.GetObjectType and frame:GetObjectType() == "StatusBar"
  if bar then return "OVERLAY", 7 end
  return "BORDER", 0
end

-- The x, y that move an anchor at `point` (TOPLEFT, BOTTOM...) `pad` units out past the frame's edge.
local function outward(point, pad)
  local x = point:find("LEFT") and -pad or (point:find("RIGHT") and pad or 0)
  local y = point:find("TOP") and pad or (point:find("BOTTOM") and -pad or 0)
  return x, y
end

-- Anchors a part's `point` to the same point of frame, `pad` units (default none, rounded to
-- whole screen pixels) out past its edge.
local function pin(t, frame, point, pad)
  t:SetPoint(point, frame, point, outward(point, T.PixelRound(frame, pad or 0)))
end

-- The corner look, geometry and shield mask helpers (one local: this file is near Lua 5.1's limit of 200 locals).
-- A painted frame's corner geometry (corner.geometry) is a table: r (each corner's size in the frame's units, 0 for
-- square), art (each corner's look: "rounded", "cut" or "point"), max (the largest), left and right (each side's
-- largest) and sides (the corners a bar masked on a side reaches). A plain number stands for one size on all four.
local corner = {}

-- One corner's size in a geometry (a table or one number; nil is square).
function corner.at(geo, point)
  if type(geo) == "table" then return geo.r[point] end
  return geo or 0
end

-- A side's largest corner in a geometry ("LEFT" or "RIGHT").
function corner.sideOf(geo, side)
  if type(geo) == "table" then return geo[side == "LEFT" and "left" or "right"] end
  return geo or 0
end

-- The two corners each edge texture runs between.
local EDGE_POINTS = {
  top = { "TOPLEFT", "TOPRIGHT" }, bottom = { "BOTTOMLEFT", "BOTTOMRIGHT" },
  left = { "TOPLEFT", "BOTTOMLEFT" }, right = { "TOPRIGHT", "BOTTOMRIGHT" },
}

-- Rounded corners (the corners setting, "rounded"): the radius in screen pixels. The corner art
-- (Media/Textures/CornerLine and CornerFill) is a quarter circle on a 32-pixel canvas with an
-- 8-pixel stroke, so drawn at this radius the arc is one pixel wide, like the edges.
T.CORNER_RADIUS = 4
-- The radius scale (the style guide): a rounded frame's corner size in units by its size class (corner.sizeClass), so it
-- grows with the screen (style guide review, finding 4: in screen pixels the three sizes read as one at 4K). Controls,
-- tabs and the HUD 4; cards, wells, menus and tooltips 6; windows and dialogs 8. Each is drawn at the nearest radius in
-- screen pixels that has a one-pixel arc baked (T.CORNER_BAKES). A frame of the "square" class (an icon's edge) never rounds.
T.CORNER_SIZES = { control = { size = T.CORNER_RADIUS }, card = { size = 6 }, window = { size = 8 } }
-- The one-pixel arcs baked (scripts/lib/media-sources.mjs), by their radius in screen pixels.
T.CORNER_BAKES = {
  [4] = "CornerLine", [6] = "CornerLine6", [8] = "CornerLine8", [10] = "CornerLine10", [12] = "CornerLine12",
  [14] = "CornerLine14", [16] = "CornerLine16",
}

-- A rounded size class's radius on frame in screen pixels (T.CORNER_SIZES' units at the nearest bake), and its arc.
function T.CornerPixels(frame, class)
  return corner.nearestBake(T.CORNER_SIZES[class].size / T.Pixel(frame))
end

-- The baked radius in screen pixels nearest `pixels` (the smaller on a tie), and its arc.
function corner.nearestBake(pixels)
  local best
  for r in pairs(T.CORNER_BAKES) do
    if not best or math.abs(r - pixels) < math.abs(best - pixels) or (math.abs(r - pixels) == math.abs(best - pixels) and r < best) then best = r end
  end
  return best, T.CORNER_BAKES[best]
end
-- Shield corners (the shield setting, on the frames that ask for them): a 45-degree cut this many screen
-- pixels across each corner (Media/Textures/CornerCutLine, CornerCutFill and the CornerCutMask images, one pixel wide at it).
T.CORNER_CUT = 8
-- The corner looks (rounded, cut): the art of the border's corner piece (line), of the fill's (fill), and
-- its size in screen pixels (size).
T.CORNER_ART = {
  rounded = { line = "CornerLine", fill = "CornerFill", wedge = "CornerWedge", size = T.CORNER_RADIUS },
  cut = { line = "CornerCutLine", fill = "CornerCutFill", size = T.CORNER_CUT },
  -- A shield point (the Shield HUD look, Core/HudLook.lua): its size is the frame's, and its line is baked per depth (T.PointLine).
  point = { line = "PointLine", fill = "PointFill" },
}

-- Pins one edge texture between its two corner points, `out` units past frame, each end stopped
-- short of its corner by the corner's size in geo (0 runs it into the corner).
local function placeEdge(t, frame, side, points, out, geo)
  t:ClearAllPoints()
  for _, point in ipairs(points) do
    local x, y = outward(point, out)
    local inX, inY = outward(point, -corner.at(geo, point))
    if side == "top" or side == "bottom" then x = x + inX else y = y + inY end
    t:SetPoint(point, frame, point, x, y)
  end
end

-- Pins the four edges `pad` units out past frame (rounded to whole pixels), short of the corners by geo (a geometry, one
-- size, or nil for square corners).
local function placeEdges(e, frame, pad, geo)
  for side, points in pairs(EDGE_POINTS) do placeEdge(e[side], frame, side, points, T.PixelRound(frame, pad or 0), geo) end
end

-- Whether a corner of a geometry's art is cut to a point.
function corner.pointed(art, point)
  return art ~= nil and art[point] == "point"
end

-- Shows the four edges, except a side cut to a shield point (its two cuts meet at mid-height, so the frame has no
-- outer edge), the bottom of a banner's hem (both corners pointed, meeting under the middle) or a bottom the shape
-- leaves open (geo.openBottom: the info strip's, where the Standard dress's hem carries the outline on), judged from
-- the geometry, never the frame's size, which a fight may hide.
function corner.showEdges(e, geo)
  local art, pointed = type(geo) == "table" and geo.art or nil, corner.pointed
  local open = type(geo) == "table" and geo.openBottom
  e.top:Show()
  e.bottom:SetShown(not (open or (pointed(art, "BOTTOMLEFT") and pointed(art, "BOTTOMRIGHT"))))
  e.left:SetShown(not pointed(art, "TOPLEFT"))
  e.right:SetShown(not pointed(art, "TOPRIGHT"))
end

-- Four edge textures around frame, `pad` units out past its edges (sized to one pixel when painted).
local function edges(frame, pad)
  local layer, sub = edgeLayer(frame)
  local e = { top = solid(frame, layer, sub, "border"), bottom = solid(frame, layer, sub, "border"), left = solid(frame, layer, sub, "border"), right = solid(frame, layer, sub, "border") }
  placeEdges(e, frame, pad, 0)
  return e
end

-- Sizes the edges to one screen pixel for frame, or the variant's focus ring (#237) when thick.
local function sizeEdges(e, frame, thick)
  local v = T.Variant()
  local px = T.Pixel(frame) * (thick and v and v.ring or 1)
  e.top:SetHeight(px); e.bottom:SetHeight(px)
  e.left:SetWidth(px); e.right:SetWidth(px)
end

-- The sheen: a one-pixel light line just inside the top border (placed when painted).
local function sheen(frame)
  return solid(frame, "BORDER", nil, "sheen")
end

-- Places the sheen just inside the top border (`pad` units out past the frame's top), one pixel tall:
-- on the first row inside it, or the `row`th (a bevelled panel keeps row 1 for its bevel line).
-- `r` units are left clear at each end for rounded corners. Returns t, untinted: the caller tints it.
local function placeSheen(t, frame, pad, row, r)
  local px, out = T.Pixel(frame), T.PixelRound(frame, pad or 0)
  local inset = px + (r or 0)
  t:ClearAllPoints()
  t:SetPoint("TOPLEFT", frame, "TOPLEFT", inset - out, out - px * (row or 1))
  t:SetPoint("TOPRIGHT", frame, "TOPRIGHT", out - inset, out - px * (row or 1))
  t:SetHeight(px)
  return t
end

-- The inner bevel (#234) on buttons and raised panels: { token, alpha } of the light line along the
-- top inner edge and the dark one along the bottom inner edge, each one pixel, just inside the border.
-- sheenRow: the row a bevelled panel's sheen sits on, below its light line.
T.BEVEL = { top = { "borderHi", 0.35 }, bottom = { "shade", 0.35 }, sheenRow = 2 }

-- Places one bevel line's geometry (side "TOP" or "BOTTOM") on the first row inside frame's border, `out`
-- past it, `r` units clear of each rounded corner.
local function placeBevelGeometry(t, frame, side, out, r)
  local px, y = T.Pixel(frame), side == "TOP" and out - T.Pixel(frame) or T.Pixel(frame) - out
  t:ClearAllPoints()
  t:SetPoint(side .. "LEFT", frame, side .. "LEFT", px + r - out, y)
  t:SetPoint(side .. "RIGHT", frame, side .. "RIGHT", out - px - r, y)
  t:SetHeight(px)
end

-- Places a bevel line's geometry (as placeBevelGeometry) and tints it with its T.BEVEL token.
local function placeBevelLine(t, frame, side, out, r)
  placeBevelGeometry(t, frame, side, out, r)
  T.Tint(t, T.BEVEL[side:lower()][1], T.BEVEL[side:lower()][2])
end

-- Places and tints a frame's bevel lines (`pad` units out past the frame, `r` clear of the corners).
local function placeBevelLines(bevel, frame, pad, r)
  local out = T.PixelRound(frame, pad or 0)
  placeBevelLine(bevel.top, frame, "TOP", out, r or 0)
  placeBevelLine(bevel.bottom, frame, "BOTTOM", out, r or 0)
end

-- How far a shadow reaches past its frame. It sits evenly around the frame:
-- a drop left an uncovered sliver under the frame (the ring has no middle),
-- so the shadow looked detached below it. Its strength falls from above instead (T.SHADOW).
local SHADOW_SIZE = 10

-- A floating frame's shadow is lit from above (Cliff, 12-14: an even ring read as a grey rim over snow): at `top` of
-- the texture's strength along its top edge and top corners, `bottom` along its bottom ones, and its sides running from
-- one to the other, so it falls mostly below and beside the frame.
T.SHADOW = { top = 0.25, bottom = 0.75 }

-- The eight pieces of a shadow: texcoords (left, right, top, bottom) in
-- Media/Textures/Shadow, anchors { piece point, frame point }, and which
-- side stretches (w: along the height, h: along the width; corners are square).
local SHADOW_PIECES = {
  { tc = { 0, 0.25, 0, 0.25 }, at = { { "BOTTOMRIGHT", "TOPLEFT" } }, light = "top" },
  { tc = { 0.75, 1, 0, 0.25 }, at = { { "BOTTOMLEFT", "TOPRIGHT" } }, light = "top" },
  { tc = { 0, 0.25, 0.75, 1 }, at = { { "TOPRIGHT", "BOTTOMLEFT" } }, light = "bottom" },
  { tc = { 0.75, 1, 0.75, 1 }, at = { { "TOPLEFT", "BOTTOMRIGHT" } }, light = "bottom" },
  { tc = { 0.25, 0.75, 0, 0.25 }, at = { { "BOTTOMLEFT", "TOPLEFT" }, { "BOTTOMRIGHT", "TOPRIGHT" } }, h = true, light = "top" },
  { tc = { 0.25, 0.75, 0.75, 1 }, at = { { "TOPLEFT", "BOTTOMLEFT" }, { "TOPRIGHT", "BOTTOMRIGHT" } }, h = true, light = "bottom" },
  { tc = { 0, 0.25, 0.25, 0.75 }, at = { { "TOPRIGHT", "TOPLEFT" }, { "BOTTOMRIGHT", "BOTTOMLEFT" } }, w = true },
  { tc = { 0.75, 1, 0.25, 0.75 }, at = { { "TOPLEFT", "TOPRIGHT" }, { "BOTTOMLEFT", "BOTTOMRIGHT" } }, w = true },
}

-- A length rounded to whole screen pixels at frame's scale (at least one).
local function wholePixels(frame, length)
  local px = T.Pixel(frame)
  return math.max(1, math.floor(length / px + 0.5)) * px
end

-- A ring texture's look and piece (weak), so a repaint can place it again at the scale of that moment (a sliced ring has no piece).
corner.ringOf = setmetatable({}, { __mode = "k" })

-- Places one ring texture out past frame by its look's pad and size, in whole pixels at frame's scale now.
function corner.placeRing(frame, t)
  local look, piece = corner.ringOf[t].look, corner.ringOf[t].piece
  if not piece then return corner.placeSlicedRing(frame, t, look) end
  local out, size = T.PixelRound(frame, look.pad or 0), wholePixels(frame, look.size)
  t:ClearAllPoints()
  for _, a in ipairs(piece.at) do t:SetPoint(a[1], frame, a[2], outward(a[2], out)) end
  if not piece.w then t:SetHeight(size) end
  if not piece.h then t:SetWidth(size) end
end

-- Lights a shadow texture from above (T.SHADOW): `light` "top" or "bottom" takes that side's strength, nil (a side
-- piece, or a sliced ring's one texture) runs from the top's strength down to the bottom's (VERTICAL runs bottom to top).
function corner.lightRing(t, light)
  local lo = light == "top" and T.SHADOW.top or T.SHADOW.bottom
  local hi = light == "bottom" and T.SHADOW.bottom or T.SHADOW.top
  t:SetGradient("VERTICAL", CreateColor(1, 1, 1, lo), CreateColor(1, 1, 1, hi))
end

-- One piece of a nine-slice ring around frame: look = { texture, size, layer, sublevel }.
-- Pixel-snapped and a whole number of pixels thick, so every side meets the
-- frame's edge exactly at any UI scale.
local function ringPiece(frame, piece, look)
  local t = T.Snap(frame:CreateTexture(nil, look.layer, nil, look.sublevel))
  t:SetTexture(T.Texture(look.texture))
  t:SetTexCoord(unpack(piece.tc))
  if look.lit then corner.lightRing(t, piece.light) end
  corner.ringOf[t] = { look = look, piece = piece }
  corner.placeRing(frame, t)
  return t
end

-- Nine-slice rings (#236): with the setting on (theme.sliceRings, /vg nineslice), a shadow or glow
-- is one texture the client slices itself, its corners T.SLICE_MARGIN texture pixels (a quarter of
-- the 64-pixel art), stretched (the client's default slice mode). Off until the in-game check
-- shows how big the client draws the margins; the eight pieces stay the fallback.
T.SLICE_MARGIN = 16
-- Sliced ring textures (weak), so T.SizeGlow knows to move one texture, not eight.
local slicedRing = setmetatable({}, { __mode = "k" })

-- Places a sliced ring `size` units out past frame's edges (and `pad` more), in whole pixels.
local function placeSliced(t, frame, size, pad)
  local out = T.PixelRound(frame, pad or 0) + wholePixels(frame, size)
  t:ClearAllPoints()
  t:SetPoint("TOPLEFT", frame, "TOPLEFT", -out, out)
  t:SetPoint("BOTTOMRIGHT", frame, "BOTTOMRIGHT", out, -out)
end

-- One sliced texture as a ring around frame: { texture }, or nil (and the texture hidden) when
-- the client can't slice textures.
local function sliced(frame, look, t)
  if not t.SetTextureSliceMargins then return t:Hide() end
  t:SetTexture(T.Texture(look.texture))
  t:SetTextureSliceMargins(T.SLICE_MARGIN, T.SLICE_MARGIN, T.SLICE_MARGIN, T.SLICE_MARGIN)
  if look.lit then corner.lightRing(t) end
  placeSliced(t, frame, look.size, look.pad)
  corner.ringOf[t] = { look = look }
  slicedRing[t] = true
  return { t }
end

-- Places a sliced ring texture again from its look.
function corner.placeSlicedRing(frame, t, look)
  placeSliced(t, frame, look.size, look.pad)
end

-- A soft ring (shadow or glow) around frame: one sliced texture with the setting on and a
-- client that can, else eight pieces.
local function ring(frame, look)
  local one = T.Settings().sliceRings and sliced(frame, look, T.Snap(frame:CreateTexture(nil, look.layer, nil, look.sublevel)))
  if one then return one end
  local pieces = {}
  for i, piece in ipairs(SHADOW_PIECES) do pieces[i] = ringPiece(frame, piece, look) end
  return pieces
end

-- A soft shadow around frame (or around its panel, `pad` units out), behind everything else on it:
-- SHADOW_SIZE units, or `size` when it is a number (a slot's is smaller).
-- A floating frame's (size not a number) is lit from above; a slot's and the chat panel's stay even.
local function shadow(frame, size, pad)
  local sized = type(size) == "number"
  return ring(frame, { texture = "Shadow", size = sized and size or SHADOW_SIZE, layer = "BACKGROUND", sublevel = -8, pad = pad, lit = not sized })
end

-- A glow ring around frame (hidden until T.ShowGlow), size units wide.
function T.Glow(frame, size)
  local pieces = ring(frame, { texture = "Glow", size = size or 8, layer = "BACKGROUND", sublevel = -7 })
  for _, t in ipairs(pieces) do t:Hide() end
  return pieces
end

-- Shows a glow in a named color (default the accent), or hides it.
function T.ShowGlow(glow, on, color)
  for _, t in ipairs(glow) do
    t:SetShown(on == true)
    if on then T.Tint(t, color or "accent") end
  end
end

-- Resizes a glow ring (T.Glow) to a whole number of screen pixels wide at
-- frame's scale now (call again when its scale changes).
function T.SizeGlow(glow, frame, pixels)
  local size = pixels * T.Pixel(frame)
  if slicedRing[glow[1]] then return placeSliced(glow[1], frame, size) end
  for i, t in ipairs(glow) do
    if not SHADOW_PIECES[i].w then t:SetHeight(size) end
    if not SHADOW_PIECES[i].h then t:SetWidth(size) end
  end
end

-- Bars ---------------------------------------------------------------------------------------

-- The status bar texture the setting picks: the bundled Bar (Vanguard), the
-- calmer BarSoft (Soft), flat, or a bar texture shared through LibSharedMedia
-- by name (Vanguard when that name is no longer shared).
function T.BarTexture()
  local pick = T.Settings().barTexture
  if pick == "flat" then return T.WHITE end
  if pick == "soft" then return T.Texture("BarSoft") end
  return pick ~= "vanguard" and T.SharedPath("statusbar", pick) or T.Texture("Bar")
end

-- A soft spark (Media/Textures/Spark) on a bar's top layer, width units wide,
-- drawn additively so it brightens the fill under it. The caller places and tints it.
function T.Spark(bar, width)
  local t = T.Snap(bar:CreateTexture(nil, "OVERLAY"), "spark")
  t:SetTexture(T.Texture("Spark"))
  t:SetBlendMode("ADD")
  t:SetWidth(width)
  return t
end

-- Gives a status bar the theme's bar texture.
function T.StyleBar(bar)
  bar:SetStatusBarTexture(T.BarTexture())
  T.Snap(bar:GetStatusBarTexture(), "bar")
  return bar
end

-- Sets a bar's value, eased by the client when it can and smoothing is on.
-- The client does the easing, so hidden values work the same way.
function T.SetBarValue(bar, value)
  if T.Settings().smoothBars and ns.Client.Has("barEase") then return bar:SetValue(value, Enum.StatusBarInterpolation.ExponentialEaseOut) end
  bar:SetValue(value)
end

-- Sets the color of every edge.
local function colorEdges(e, r, g, b, a)
  for _, t in pairs(e) do
    t:SetVertexColor(r, g, b, a or 1)
  end
end

-- Scratch tables for T.FadeRegions, reused by every call (and emptied after,
-- so they hold no frame): Vanguard's own parts, and the frame's regions.
local ownScratch, regionScratch, NO_PARTS = {}, {}, {}

-- The textures Vanguard painted on a frame (its panel, border, sheen,
-- shadow..., a window meter's track), so fading the game's art again leaves them alone.
local function ownParts(frame)
  local entry = painted[frame]
  for _, part in pairs(entry and entry.parts or NO_PARTS) do
    if type(part) == "table" and part.GetObjectType then ownScratch[part] = true
    elseif type(part) == "table" then for _, p in pairs(part) do ownScratch[p] = true end end
  end
  for _, fill in ipairs(entry and entry.fills or NO_PARTS) do for _, t in ipairs(fill.textures) do ownScratch[t] = true end end
  for _, t in ipairs((T.meters and T.meters[frame] or NO_PARTS).track or NO_PARTS) do ownScratch[t] = true end
  return ownScratch
end

-- The regions given, in the regions scratch table (from index i on).
local function gather(i, region, ...)
  if region == nil then regionScratch[i] = nil return end
  regionScratch[i] = region
  return gather(i + 1, ...)
end

-- Alpha-out a frame's texture regions (template art), except Vanguard's own
-- painted parts and any in keep. Never hides; safe to run again on every show.
function T.FadeRegions(frame, keep)
  local own = ownParts(frame)
  gather(1, frame:GetRegions())
  for i, region in ipairs(regionScratch) do
    if region.GetObjectType and region:GetObjectType() == "Texture" and not own[region] and not (keep and keep[region]) then region:SetAlpha(0) end
    regionScratch[i] = nil
  end
  for part in pairs(own) do own[part] = nil end
end

-- Painting -------------------------------------------------------------------------

-- The border color for a painted entry: a color set with T.SetBorder (a token name read now, so it follows a
-- refresh, or a fixed { r, g, b }), the accent when asked for, else the theme border.
local function borderColor(entry)
  local own = entry.opts.border
  if type(own) == "string" then return T.RGB(own) end
  if own then return own[1], own[2], own[3], 1 end
  if entry.opts.accent then return T.Accent() end
  if entry.focused then return T.RGB("accentText") end
  if entry.opts.input and not entry.opts.outer then return T.RGB(T.INPUT.rest) end
  if corner.softEdged(entry) then return T.RGB("softEdge") end
  return T.RGB("edge")
end

-- The panel gradient (#259): the OKLCH lightness change at a large panel's bottom and top edge, so
-- the fill runs about 2.4 % lighter from bottom to top (more bands; less doesn't read).
T.PANEL_GRADIENT = { -0.012, 0.012 }

-- A colour d lighter in OKLCH lightness (darker when d < 0), as a client Color at alpha a.
local function lighter(r, g, b, a, d)
  local L, A, B = toOklab(r, g, b)
  local r2, g2, b2 = fromOklab(L + d, A, B)
  return CreateColor(r2, g2, b2, a)
end

-- Runs a large panel's fill (a floating window's: opts.shadow, or opts.gradient) a shade lighter
-- toward its top while the panelGradient setting is on (VERTICAL runs bottom to top).
local function shadeBg(bg, opts, r, g, b, a)
  if not (T.Settings().panelGradient and (opts.shadow or opts.gradient) and bg.SetGradient) or (T.Variant() or T.NO_VARIANT).flat then return end
  bg:SetGradient("VERTICAL", lighter(r, g, b, a, T.PANEL_GRADIENT[1]), lighter(r, g, b, a, T.PANEL_GRADIENT[2]))
end

-- A painted frame's rounded fill parts, by key (tintFills walks them on every repaint).
T.ROUND_FILL_PARTS = { "roundSides", "roundFill" }

-- Tints a painted frame's fill textures: the background and, once rounded, its side strips and corners.
local function tintFills(p, r, g, b, a)
  p.bg:SetVertexColor(r, g, b, a)
  for _, key in ipairs(T.ROUND_FILL_PARTS) do
    for _, t in pairs(p[key] or NO_PARTS) do t:SetVertexColor(r, g, b, a) end
  end
end

-- Colors a painted background: panel, inset or raised color (or the opts.fill
-- token), at opts.alpha if given (the HUD surface's strength for opts.surface), shaded top to bottom where shadeBg says (never while rounded:
-- the corner pieces can't follow a gradient).
local function paintBg(p, opts, rounded)
  local r, g, b, a = T.PanelColor(opts.inset)
  if opts.raised then r, g, b, a = T.RGB("raised") end
  if opts.fill then r, g, b, a = T.RGB(opts.fill) end
  local alpha = opts.alpha or (opts.surface and T.SurfaceAlpha()) or a
  tintFills(p, r, g, b, alpha)
  if not rounded then shadeBg(p.bg, opts, r, g, b, alpha) end
end

-- Texcoords (left, right, top, bottom) flipping the corner art, drawn for the top left, to each corner.
local CORNERS = { TOPLEFT = { 0, 1, 0, 1 }, TOPRIGHT = { 1, 0, 0, 1 }, BOTTOMLEFT = { 0, 1, 1, 0 }, BOTTOMRIGHT = { 1, 0, 1, 0 } }
T.CORNER_FLIPS = CORNERS

-- One size and one art on all four corners, as a geometry (art nil with size 0: square, to be shaped per corner).
function T.UniformCorners(r, art)
  local geo = { r = {}, art = {} }
  for point in pairs(CORNERS) do geo.r[point], geo.art[point] = r, art end
  return corner.finish(geo)
end

-- Finishes a geometry from its corner sizes: each side's largest, the largest of all, and the mask sides (corner.SIDES
-- unless the look gave its own).
function corner.finish(geo)
  local r = geo.r
  geo.left, geo.right = math.max(r.TOPLEFT, r.BOTTOMLEFT), math.max(r.TOPRIGHT, r.BOTTOMRIGHT)
  geo.max = math.max(geo.left, geo.right)
  geo.sides = geo.sides or corner.SIDES
  return geo
end
-- A geometry finished the same way, for a HUD look's own shapes (Core/HudLook.lua: a raid tile's cut).
T.FinishCorners = corner.finish

-- The four corner pieces of `art` on frame at a layer (and sublevel): point -> texture.
local function cornerPieces(frame, art, layer, sublevel)
  local set = {}
  for point, tc in pairs(CORNERS) do
    local t = frame:CreateTexture(nil, layer, nil, sublevel)
    t:SetTexture(T.Texture(art))
    t:SetTexCoord(unpack(tc))
    set[point] = t
  end
  return set
end

-- Lights a lit shadow's corner wedges as the ring's corner beside each (T.SHADOW), once.
function corner.lightWedges(set)
  for point, t in pairs(set) do corner.lightRing(t, point:find("TOP") and "top" or "bottom") end
end

-- Makes a frame's rounded-corner parts, once it is first painted rounded: the border arcs where
-- it has edges, the fill's quarter discs and left and right strips where it has a background, and the shadow's
-- wedges outside the arcs where it has a shadow (on the shadow's layer, under the fill).
local function roundParts(frame, p)
  local layer, sub = edgeLayer(frame)
  p.roundLine = p.edges and cornerPieces(frame, T.CORNER_ART.rounded.line, layer, sub) or nil
  p.roundFill = p.bg and cornerPieces(frame, T.CORNER_ART.rounded.fill, "BACKGROUND") or nil
  p.roundSides = p.bg and { solid(frame, "BACKGROUND", nil, "fill"), solid(frame, "BACKGROUND", nil, "fill") } or nil
  p.roundShadow = p.shadow and cornerPieces(frame, T.CORNER_ART.rounded.wedge, "BACKGROUND", -8) or nil
  if p.roundShadow and corner.ringOf[p.shadow[1]].look.lit then corner.lightWedges(p.roundShadow) end
end

-- Places a set of corner pieces, each a square its corner's size at its corner, `out` past frame; a square corner's
-- piece is hidden.
local function placeCorners(set, frame, out, geo)
  for point, t in pairs(set or NO_PARTS) do
    local r = corner.at(geo, point)
    t:ClearAllPoints()
    t:SetPoint(point, frame, point, outward(point, out))
    t:SetSize(math.max(r, 1), math.max(r, 1))
    t:SetShown(r > 0)
  end
end

-- Places a shadowed frame's corner wedges (the shadow outside each rounded arc, inside the frame's square corner, where
-- the shadow ring, which starts at the frame's edge, never reaches): shown at a rounded corner only, and never under a
-- sliced ring, which covers the whole frame.
function corner.placeWedges(p, frame, out, geo)
  if not p.roundShadow then return end
  placeCorners(p.roundShadow, frame, out, geo)
  local whole = slicedRing[p.shadow[1]] == true
  for point, t in pairs(p.roundShadow) do t:SetShown(not whole and corner.at(geo, point) > 0 and geo.art[point] == "rounded") end
end

-- Places one side strip ("LEFT" or "RIGHT") between that side's top and bottom corners, as wide as its larger corner;
-- hidden when both are square.
local function placeSideStrip(t, frame, side, out, geo)
  local r, x = corner.sideOf(geo, side), side == "LEFT" and -out or out
  t:ClearAllPoints()
  t:SetPoint("TOP" .. side, frame, "TOP" .. side, x, out - corner.at(geo, "TOP" .. side))
  t:SetPoint("BOTTOM" .. side, frame, "BOTTOM" .. side, x, corner.at(geo, "BOTTOM" .. side) - out)
  t:SetWidth(math.max(r, 1))
  t:SetShown(r > 0)
end

-- Places the background between the corners: pulled in by each side's largest corner, with a strip down each side
-- between its top and bottom corners (square corners on a side give the plain full background there).
local function placeSides(p, frame, out, geo)
  p.bg:ClearAllPoints()
  p.bg:SetPoint("TOPLEFT", frame, "TOPLEFT", corner.sideOf(geo, "LEFT") - out, out)
  p.bg:SetPoint("BOTTOMRIGHT", frame, "BOTTOMRIGHT", out - corner.sideOf(geo, "RIGHT"), -out)
  placeSideStrip(p.roundSides[1], frame, "LEFT", out, geo)
  placeSideStrip(p.roundSides[2], frame, "RIGHT", out, geo)
end

-- The art each corner piece shows (weak): piece -> its image and tex coords as one key, so a texture is set only when it changes.
corner.pieceArt = setmetatable({}, { __mode = "k" })

-- Gives one corner piece (kind "line" or "fill") the art of its corner's look, flipped to its corner: for a rounded
-- line, the arc baked for its geometry's radius (line, T.CORNER_SIZES); for a point's line, the one baked for its depth
-- in pixels, cropped to it (T.PointLine, Core/HudLook.lua).
function corner.piece(t, frame, point, art, r, kind, line)
  local name, tc = T.CORNER_ART[art][kind], CORNERS[point]
  if art == "rounded" and kind == "line" and line then name = line end
  if art == "point" and kind == "line" then name, tc = T.PointLine(r / T.Pixel(frame), point) end
  local key = name .. table.concat(tc, ",")
  if corner.pieceArt[t] == key then return end
  corner.pieceArt[t] = key
  t:SetTexture(T.Texture(name))
  t:SetTexCoord(unpack(tc))
end

-- Gives a set of corner pieces (lines or fills) the art of each corner's look in a geometry.
function corner.art(set, frame, geo, kind)
  for point, t in pairs(set or NO_PARTS) do
    local r = corner.at(geo, point)
    if r > 0 then corner.piece(t, frame, point, geo.art[point], r, kind, geo.line) end
  end
end

-- Pins a never-shaped frame's background `pad` units out past the frame again, rounded to whole pixels at the scale
-- now (placeSides needs the shaped parts a square frame never makes).
function corner.pinBg(p, frame, pad)
  if not p.bg then return end
  p.bg:ClearAllPoints()
  pin(p.bg, frame, "TOPLEFT", pad)
  pin(p.bg, frame, "BOTTOMRIGHT", pad)
end

-- Shows and places a frame's rounded, cut or pointed parts for a geometry, or hides them (geo nil) and
-- gives the background its corners back. Nothing is made for a frame that was never shaped.
local function paintRound(frame, entry, geo)
  local p, out = entry.parts, T.PixelRound(frame, entry.opts.pad or 0)
  if not geo and not p.hasRounded then return corner.pinBg(p, frame, entry.opts.pad) end
  if not p.hasRounded then roundParts(frame, p) p.hasRounded = true end
  if p.bg then placeSides(p, frame, out, geo) end
  placeCorners(p.roundLine, frame, out, geo)
  placeCorners(p.roundFill, frame, out, geo)
  corner.placeWedges(p, frame, out, geo)
  if p.roundLine then colorEdges(p.roundLine, borderColor(entry)) end
end

-- The painted kinds whose corners the corners setting rounds: panels (windows, cards, wells, HUD frames, tooltips),
-- buttons, edit boxes and tabs (a game window's bottom tab squares the corners where it meets its window). Slots stay
-- square (an icon fills a slot).
local ROUNDED_KINDS = { panel = true, button = true, editbox = true, tab = true }

-- A painted frame's size class for its rounded corners (T.CORNER_SIZES): opts.size when it names one ("square": an
-- icon's edge, never rounded); "square" too for a HUD frame with a role (a unit frame, a tool: its HUD look decides
-- its shape, never the corners setting) unless the deck rounds it; "control" for a button, edit box, tab,
-- always-round or other HUD frame; "window" for a floating panel (a shadow and not raised: a window or a dialog);
-- "card" for any other panel (a card, a well, a menu).
function corner.sizeClass(entry)
  local o = entry.opts
  if o.size then return o.size end
  if o.role and not o.round then return "square" end
  if entry.kind ~= "panel" or o.control or o.round or o.noSurface then return "control" end
  if o.shadow and not o.raised then return "window" end
  return "card"
end

-- Where a tab joins its frame (T.Tab's opts.joined) and what that gives it: the corners it squares where it meets the
-- frame, whether it hangs outside the window (its outer silhouette: the black edge) and the free edge a selected one
-- lights with the accent line. true: a game window's bottom tab, hung below the window; "top": a tab hanging off the
-- top of a box inside the window (a tab system's isTabOnTop, Interface/AddOns/Blizzard_SharedXML/Shared/TabSystem/
-- TabSystemTemplates.xml; the graphics quality, auction and appearances sub tabs); "left" and "right": a side tab moved
-- out to the window's edge beside it, which keeps its raised selected look (no line).
corner.JOINED = {
  [true] = { points = { "TOPLEFT", "TOPRIGHT" }, outside = true, line = "BOTTOM" },
  top = { points = { "BOTTOMLEFT", "BOTTOMRIGHT" }, outside = false, line = "TOP" },
  left = { points = { "TOPRIGHT", "BOTTOMRIGHT" }, outside = true },
  right = { points = { "TOPLEFT", "BOTTOMLEFT" }, outside = true },
}

-- Whether a tab hangs outside its window (corner.JOINED), so its edge is the window's black outer edge.
function corner.hungOutside(entry)
  local joined = corner.JOINED[entry.opts.joined]
  return joined ~= nil and joined.outside
end

-- Whether a painted frame's edge is the soft tint (softEdge) rather than black: a control, a tab inside a window or
-- bar, and a card or well inside a window. Black stays on what floats (a shadow: windows, dialogs, menus, tooltips;
-- opts.outer: a frame on its own over the world, a control too, such as the chat typing box under its panel; a tab hung
-- outside its window, corner.hungOutside: the window's outer silhouette), on the HUD and on an icon's edge.
function corner.softEdged(entry)
  local o = entry.opts
  if o.outer then return false end
  if o.control or (entry.kind == "tab" and not corner.hungOutside(entry)) then return true end
  return entry.kind == "panel" and not o.shadow and corner.sizeClass(entry) == "card"
end

-- A painted frame's corner look: "rounded" for a frame that always rounds (opts.round, the Versus deck; opts.control,
-- a button, edit box or check box: one corner language for every control, whatever the panels' corners setting),
-- "cut" for a shield frame (opts.shield) while the shield setting is on, else "rounded" with the corners
-- setting on it, for a kind that rounds (never a status bar: its fill is square), else nil (square).
function corner.look(frame, entry)
  if entry.opts.round or entry.opts.control then return "rounded" end
  if entry.opts.shield and T.Settings().shield then return "cut" end
  if T.Settings().corners ~= "rounded" or not ROUNDED_KINDS[entry.kind] or edgeLayer(frame) == "OVERLAY" then return nil end
  if corner.sizeClass(entry) == "square" then return nil end
  return "rounded"
end

-- Whether a painted frame wears the variant's thick ring (High contrast): only an accent-bordered frame does, never one
-- with its own border colour (a check box's hover, a slot well, a quality border). Edge width and corner size share it.
function corner.ringed(entry) return entry.opts.accent end

-- One size and art on all four corners for a corner look: a rounded frame's radius by its size class (T.CORNER_SIZES, in
-- units), drawn at the nearest baked arc (geo.line), else the look's own size in screen pixels; times the variant's ring
-- on an accent-bordered frame.
function corner.lookGeometry(frame, entry, look)
  local v, px = T.Variant(), T.Pixel(frame)
  local scale = corner.ringed(entry) and v and v.ring or 1
  if look ~= "rounded" then return T.UniformCorners(T.CORNER_ART[look].size * px * scale, look) end
  local pixels, line = T.CornerPixels(frame, corner.sizeClass(entry))
  local geo = T.UniformCorners(pixels * px * scale, look)
  geo.line = line
  return geo
end

-- A painted frame's corner geometry before any squaring (corner.geometry): its own shape (T.SetShape) first; the HUD
-- look's own for a HUD frame with a role (T.HudCorners, Core/HudLook.lua;
-- false there is square whatever the settings say) unless the deck rounds it; else one size from its corner look, in
-- pixels (times the variant's ring on an accent-bordered frame); else nil for square corners.
function corner.shaped(frame, entry)
  if entry.opts.shape then return corner.finish(entry.opts.shape(frame)) end
  if not entry.opts.round and entry.opts.role and T.HudCorners then
    local geo = T.HudCorners(frame, entry)
    if geo then return corner.finish(geo) end
    if geo == false then return nil end
  end
  local look = corner.look(frame, entry)
  if not look then return nil end
  return corner.lookGeometry(frame, entry, look)
end

-- The corner points a frame squares whatever its look: the corners opts.square names (the options window's header and
-- footer bars, square where they meet the window's straight sides), those where a joined tab meets its frame
-- (corner.JOINED) and both ends of each side opts.open leaves undrawn (the keep's gatehouse, whose foot joins the wall).
function corner.squaredPoints(entry)
  local points = {}
  for point in pairs(entry.opts.square or NO_PARTS) do points[point] = true end
  local joined = entry.kind == "tab" and corner.JOINED[entry.opts.joined]
  for _, point in ipairs(joined and joined.points or NO_PARTS) do points[point] = true end
  for side in pairs(entry.opts.open or NO_PARTS) do
    for _, point in ipairs(EDGE_POINTS[side] or NO_PARTS) do points[point] = true end
  end
  return points
end

-- Whether two sets of corner points (tables keyed by point, or nil for none) name the same points.
function corner.sameSet(a, b)
  for point in pairs(a or NO_PARTS) do if not (b and b[point]) then return false end end
  for point in pairs(b or NO_PARTS) do if not (a and a[point]) then return false end end
  return true
end

-- A painted frame's corner geometry now: its look's (corner.shaped) with the corners it squares set to nothing; nil
-- (square) stays nil.
function corner.geometry(frame, entry)
  local geo = corner.shaped(frame, entry)
  if type(geo) ~= "table" then return geo end
  for point in pairs(corner.squaredPoints(entry)) do geo.r[point], geo.art[point] = 0, nil end
  return corner.finish(geo)
end

-- The edges a painted frame leaves undrawn, as a set of sides: its own open sides (opts.open: the keep's gatehouse
-- where it meets the wall) or the HUD look's for its role (T.HudOpenSides, Core/HudLook.lua: a tab's bottom, where it
-- joins its frame).
function corner.openSides(entry)
  return entry.opts.open or (entry.opts.role and T.HudOpenSides and T.HudOpenSides(entry)) or NO_PARTS
end

-- Hides the edges a painted frame leaves undrawn (corner.openSides).
function corner.hideOpen(e, entry)
  for side in pairs(corner.openSides(entry)) do e[side]:Hide() end
end

-- Stops a side edge `thick` units (the top and bottom edges' thickness) short of a square corner, `out` units out past
-- the frame, so the top or bottom edge alone draws the corner's pixels.
function corner.trimEnd(t, frame, point, out, thick)
  local x, y = outward(point, out)
  local _, inY = outward(point, -thick)
  t:SetPoint(point, frame, point, x, y + inY)
end

-- A painted frame's edge thickness: one screen pixel, times the variant's ring on an accent-bordered frame (sizeEdges).
function corner.edgeThick(frame, entry)
  local v = T.Variant()
  return T.Pixel(frame) * (corner.ringed(entry) and v and v.ring or 1)
end

-- A see-through border (the soft tint, white at 7 %) laid twice on a square corner's pixel, by the top or bottom edge
-- and the side edge, draws a brighter dot there: each side edge stops short of every square corner whose top or bottom
-- edge is drawn (an open side's partner still runs into the corner).
function corner.trimSquareEnds(e, frame, entry, geo)
  local open, out, thick = corner.openSides(entry), T.PixelRound(frame, entry.opts.pad or 0), corner.edgeThick(frame, entry)
  for _, side in ipairs({ "left", "right" }) do
    for _, point in ipairs(EDGE_POINTS[side]) do
      local across = point:find("TOP") and "top" or "bottom"
      if corner.at(geo, point) == 0 and not open[across] then corner.trimEnd(e[side], frame, point, out, thick) end
    end
  end
end

-- Colours and sizes a painted frame's edges, re-pinned short of the corners once it has been shaped; a see-through
-- border's side edges also stop short of its square corners.
local function paintEdges(frame, entry, geo)
  local p, r, g, b, a = entry.parts, borderColor(entry)
  colorEdges(p.edges, r, g, b, a)
  sizeEdges(p.edges, frame, corner.ringed(entry))
  placeEdges(p.edges, frame, entry.opts.pad, geo)
  if (a or 1) < 1 then corner.trimSquareEnds(p.edges, frame, entry, geo) end
  corner.showEdges(p.edges, geo)
  corner.hideOpen(p.edges, entry)
end

-- Fills (T.FillParts) ------------------------------------------------------------------------

-- Makes a fill's rounded parts the first time its frame is rounded: two side strips and four quarter
-- discs on the fill's layer, at the centre's alpha, added to fill.textures.
local function roundFillParts(frame, fill)
  fill.roundSides = { solid(frame, fill.layer, fill.sublevel, "fill"), solid(frame, fill.layer, fill.sublevel, "fill") }
  fill.roundFill = cornerPieces(frame, T.CORNER_ART.rounded.fill, fill.layer, fill.sublevel)
  local alpha = fill.bg:GetAlpha()
  for _, t in pairs(fill.roundSides) do fill.textures[#fill.textures + 1] = t t:SetAlpha(alpha) end
  for _, t in pairs(fill.roundFill) do fill.textures[#fill.textures + 1] = t t:SetAlpha(alpha) end
end

-- Places a fill's parts `pad` units out past frame for a geometry: the centre alone while the frame
-- has never been shaped, else the centre pulled in with the strips and corner pieces around it (as placeSides
-- and placeCorners place the painted background), in each corner's art.
local function placeFill(frame, fill, pad, geo)
  local out = T.PixelRound(frame, pad or 0)
  if geo and not fill.roundSides then roundFillParts(frame, fill) end
  if not fill.roundSides then
    fill.bg:ClearAllPoints()
    pin(fill.bg, frame, "TOPLEFT", pad) pin(fill.bg, frame, "BOTTOMRIGHT", pad)
    return
  end
  placeSides(fill, frame, out, geo)
  placeCorners(fill.roundFill, frame, out, geo)
  corner.art(fill.roundFill, frame, geo, "fill")
end

-- Shows a fill's parts as its state says: the centre while the fill is shown, each strip and corner piece only
-- while the fill is shown and its corner (or side) is shaped.
local function showFillParts(fill)
  fill.bg:SetShown(fill.shown)
  for point, t in pairs(fill.roundFill or NO_PARTS) do t:SetShown(fill.shown and corner.at(fill.geo, point) > 0) end
  for i, t in ipairs(fill.roundSides or NO_PARTS) do t:SetShown(fill.shown and corner.sideOf(fill.geo, i == 1 and "LEFT" or "RIGHT") > 0) end
end

-- Colours a fill's textures in a token's colour, at an alpha (the token's unless given); remembered for repaints.
function T.TintFill(fill, token, alpha)
  local r, g, b, a = T.RGB(token)
  fill.token, fill.alpha = token, alpha
  tintFills(fill, r, g, b, alpha or a)
  return fill
end

-- Shows or hides a fill, every part at once.
function T.ShowFill(fill, on)
  fill.shown = on == true
  showFillParts(fill)
end

-- Sets every texture of a fill to one alpha.
function T.FillAlpha(fill, a)
  for _, t in ipairs(fill.textures) do t:SetAlpha(a) end
end

-- Places, shows and tints one of a painted frame's fills, `pad` units out, for a geometry (nil: square).
local function repaintFill(frame, fill, pad, geo)
  fill.geo, fill.radius = geo, geo and geo.max or 0
  placeFill(frame, fill, pad, geo)
  showFillParts(fill)
  T.TintFill(fill, fill.token, fill.alpha)
end

-- A solid fill over a painted frame (T.Panel, T.Button) on a layer (and sublevel) in a token's colour, at an
-- alpha: one texture while the frame's corners are square; once rounded, a centre, two side strips and four
-- quarter discs that follow its arcs (like the painted background), re-placed on every repaint. fill.textures
-- lists its parts; T.TintFill, T.ShowFill and T.FillAlpha change it as one. (A frame never painted gets the
-- plain texture, which nothing re-places.)
function T.FillParts(frame, layer, sublevel, token, alpha)
  local entry = painted[frame]
  local fill = { bg = solid(frame, layer, sublevel, "fill"), layer = layer, sublevel = sublevel, token = token, alpha = alpha, shown = true }
  fill.textures = { fill.bg }
  if entry then
    entry.fills = entry.fills or {}
    entry.fills[#entry.fills + 1] = fill
  end
  repaintFill(frame, fill, entry and entry.opts.pad, entry and entry.geo)
  return fill
end

-- Shield masks -------------------------------------------------------------------------------

-- The corners a side's masks cut. A texture takes at most three masks in the client, so a masked
-- texture is cut on one side only: two masks, its top corners or its bottom ones.
corner.SIDES = {
  TOP = { "TOPLEFT", "TOPRIGHT" }, BOTTOM = { "BOTTOMLEFT", "BOTTOMRIGHT" },
  LEFT = { "TOPLEFT", "BOTTOMLEFT" }, RIGHT = { "TOPRIGHT", "BOTTOMRIGHT" },
}

-- Each corner's mask art: its own image, since the client ignores a mask texture's tex coords (a
-- flipped mask cut the wrong corner in game).
corner.MASK_ART = {
  cut = { TOPLEFT = "CornerCutMask", TOPRIGHT = "CornerCutMaskTR", BOTTOMLEFT = "CornerCutMaskBL", BOTTOMRIGHT = "CornerCutMaskBR" },
  rounded = { TOPLEFT = "CornerRoundMask", TOPRIGHT = "CornerRoundMaskTR", BOTTOMLEFT = "CornerRoundMaskBL", BOTTOMRIGHT = "CornerRoundMaskBR" },
  point = { TOPLEFT = "PointMask", TOPRIGHT = "PointMaskTR", BOTTOMLEFT = "PointMaskBL", BOTTOMRIGHT = "PointMaskBR" },
}

-- Two masks on owner (the frame a masked texture belongs to) for the textures that reach frame's corners on a
-- side; corner.placeMasks puts each at a corner with its art.
function corner.maskSet(owner, side)
  return { side = side, masks = { owner:CreateMaskTexture(), owner:CreateMaskTexture() } }
end

-- The image each mask shows (weak): mask -> image name.
corner.maskLook = setmetatable({}, { __mode = "k" })

-- Gives a mask its corner's image for a look, clamped to white past its edges so it masks only its corner; plain
-- white (nothing masked) at a square corner.
function corner.maskArt(m, art, point)
  local name = art and T.Texture(corner.MASK_ART[art][point]) or T.WHITE
  if corner.maskLook[m] == name then return end
  corner.maskLook[m] = name
  m:SetTexture(name, "CLAMPTOWHITE", "CLAMPTOWHITE")
end

-- Places a set's two masks at the corners its side reaches under frame's geometry, each its corner's size
-- (never under a pixel) with its corner's art.
function corner.placeMasks(set, frame, geo)
  local px = T.Pixel(frame)
  for i, point in ipairs(geo.sides[set.side] or corner.SIDES[set.side]) do
    local m, r = set.masks[i], corner.at(geo, point)
    m:ClearAllPoints()
    m:SetPoint(point, frame, point)
    m:SetSize(math.max(r, px), math.max(r, px))
    corner.maskArt(m, r > 0 and geo.art[point] or nil, point)
  end
end

-- Puts a masked texture's masks on while its frame's corners are shaped, and takes them off otherwise. A texture the
-- client holds back for now (one hanging from an aura button, T.Held) is left and noted, and catches up once let go.
function corner.maskTexture(item, on)
  if item.on == on then return end
  if T.Held(item.region) then T.heldBack = true return end
  item.on = on
  for _, m in ipairs(item.set.masks) do
    if on then item.region:AddMaskTexture(m) else item.region:RemoveMaskTexture(m) end
  end
end

-- Places a painted frame's masks at its shaped corners with their art, and puts them on its masked textures
-- while its corners are shaped.
function corner.paintMasks(frame, entry)
  local geo = entry.geo
  for _, set in pairs(entry.maskSets) do
    if geo then corner.placeMasks(set, frame, geo) end
  end
  for _, item in ipairs(entry.masked) do corner.maskTexture(item, geo ~= nil) end
end

-- Cuts textures inside a shield frame (a status bar's fill and background) to its cut corners on one
-- side, so nothing pokes past the cut line; they follow the shield setting on every repaint. Each
-- texture is masked once (two masks, under the client's limit of three), however often it is asked. With holder, the
-- textures join the mask set holder's textures use (the heal bars over the health fill take the fill's masks; a
-- texture of another frame takes them too, as Blizzard's PartyMemberFrame.lua masks its heal bar with its health
-- bar container's mask).
---@param frame table a frame painted with opts.shield
---@param regions table the textures to cut
---@param side string "TOP" or "BOTTOM": the frame's corners these textures reach
---@param holder table|nil the frame whose mask set they join (default: each texture's own parent)
function T.ShieldMask(frame, regions, side, holder)
  local entry = painted[frame]
  if not entry then return end
  entry.masked, entry.maskSets, entry.maskedBy = entry.masked or {}, entry.maskSets or {}, entry.maskedBy or {}
  for _, region in ipairs(regions) do
    local set = corner.setFor(entry, holder or region:GetParent(), side)
    if not entry.maskedBy[region] then corner.addMasked(entry, region, set) end
  end
  corner.paintMasks(frame, entry)
end

-- A frame's mask set for a side on a holder, made once.
function corner.setFor(entry, holder, side)
  local key = tostring(holder) .. side
  entry.maskSets[key] = entry.maskSets[key] or corner.maskSet(holder, side)
  return entry.maskSets[key]
end

-- Makes a shield frame's mask sets for `sides` on `holder` now, with no texture to mask yet, so a module that masks
-- textures later (the dispel edges, with the aura rows) leaves no new frames of the frame's own behind when it stops.
---@param frame table a frame painted with opts.shield
---@param holder table the frame whose masks they are
---@param sides table the sides, as T.ShieldMask takes
function T.ShieldSets(frame, holder, sides)
  local entry = painted[frame]
  if not entry then return end
  entry.masked, entry.maskSets, entry.maskedBy = entry.masked or {}, entry.maskSets or {}, entry.maskedBy or {}
  for _, side in ipairs(sides) do corner.setFor(entry, holder, side) end
  corner.paintMasks(frame, entry)
end

-- Takes `regions` out of a shield frame's masked textures (T.ShieldMask), their masks off, for textures that are
-- retired for good (a row's dispel edges): the list would otherwise grow with every row made again.
---@param frame table a frame painted with opts.shield
---@param regions table the textures to forget
function T.UnshieldMask(frame, regions)
  local entry = painted[frame]
  if not entry or not entry.masked then return end
  for _, region in ipairs(regions) do
    for i = #entry.masked, 1, -1 do
      if entry.masked[i].region == region then corner.maskTexture(entry.masked[i], false) table.remove(entry.masked, i) end
    end
    entry.maskedBy[region] = nil
  end
end

-- Lists a texture to mask with a set of masks (once per texture).
function corner.addMasked(entry, region, set)
  entry.maskedBy[region] = true
  entry.masked[#entry.masked + 1] = { region = region, set = set }
end

-- Paints a frame's corners for a geometry: the shaped parts, their art, and its shield masks.
function corner.paintCorners(frame, entry, geo)
  paintRound(frame, entry, geo)
  corner.art(entry.parts.roundLine, frame, geo, "line")
  corner.art(entry.parts.roundFill, frame, geo, "fill")
  if entry.masked then corner.paintMasks(frame, entry) end
end

-- A HUD frame's hairline parts (opts.hair): four edges and four corner pieces, drawn one pixel inside the border.
local function hairParts(frame)
  local layer, sub = edgeLayer(frame)
  return { edges = edges(frame, 0), corners = cornerPieces(frame, T.CORNER_ART.cut.line, layer, sub) }
end

-- The hairline token the HUD look gives a painted frame for its role (Core/HudLook.lua T.HudHair), never one the
-- deck rounds; nil otherwise.
function corner.lookHair(entry)
  if entry.opts.role and not entry.opts.round and T.HudHair then return T.HudHair(entry) end
  return nil
end

-- The hairline token a painted frame draws: its own (T.SetHairline), else the HUD look's.
function corner.hairToken(entry)
  return entry.opts.hair or corner.lookHair(entry)
end

-- Places, sizes and colours a hairline's parts a pixel inside the border for a geometry, in a token, and shows the
-- edges on the sides the frame keeps (opts.hairSides: the keep's parapet along the top) or the HUD look does
-- (T.HudHairSides), all four unless one says.
function corner.placeHair(entry, frame, geo, token)
  local p = entry.parts
  local inset, sides = -T.Pixel(frame), entry.opts.hairSides or (T.HudHairSides and T.HudHairSides())
  placeEdges(p.hair.edges, frame, inset, geo) sizeEdges(p.hair.edges, frame)
  placeCorners(p.hair.corners, frame, inset, geo) corner.art(p.hair.corners, frame, geo, "line")
  for _, t in pairs(p.hair.edges) do T.Tint(t, token) t:Show() end
  for _, t in pairs(p.hair.corners) do T.Tint(t, token) end
  corner.showEdges(p.hair.edges, geo)
  for side, t in pairs(p.hair.edges) do if sides and not sides[side] then t:Hide() end end
end

-- Paints a frame's hairline in a token (corner.hairToken): one-pixel lines a pixel inside the border, following its
-- corners (each corner's piece shifted a pixel in, so a point's line runs parallel to its cut), or hides it with the
-- token nil. Made the first time a frame asks for one.
function corner.paintHair(frame, entry, geo, token)
  local p = entry.parts
  if not p.hair then if not token then return end p.hair = hairParts(frame) end
  if token then return corner.placeHair(entry, frame, geo, token) end
  for _, t in pairs(p.hair.edges) do t:Hide() end
  for _, t in pairs(p.hair.corners) do t:Hide() end
end

-- A cue outline (T.CueRing on a HUD frame with a role): a hidden holder over frame, its four edges and four corner
-- pieces in the line art, placed by corner.placeCue on every repaint so it follows the plate's shape.
function corner.cueOutline(frame)
  local holder = CreateFrame("Frame", nil, frame)
  holder:SetAllPoints(frame)
  holder:Hide()
  return { holder = holder, edges = edges(holder, 0), corners = cornerPieces(holder, T.CORNER_ART.cut.line, "BORDER", 0) }
end

-- Places a cue outline one pixel out past the plate's border, following its corners as the hairline does inside it:
-- the edges short of each shaped corner (none down a shield's point), each shaped corner's line piece there.
function corner.placeCue(frame, entry, cue, geo)
  local out = T.PixelRound(frame, entry.opts.pad or 0) + T.Pixel(frame)
  placeEdges(cue.edges, frame, out, geo) sizeEdges(cue.edges, frame)
  placeCorners(cue.corners, frame, out, geo) corner.art(cue.corners, frame, geo, "line")
  corner.showEdges(cue.edges, geo)
end

-- Paints a frame's one-pixel lines for a geometry: its hairline (corner.paintHair) and its cue outlines.
function corner.paintLines(frame, entry, geo, hair)
  if entry.parts.hair or hair then corner.paintHair(frame, entry, geo, hair) end
  for _, cue in pairs(entry.cues or NO_PARTS) do corner.placeCue(frame, entry, cue, geo) end
end

-- Shows a painted frame's plate (its background and border), or hides it for a frame the HUD look draws bare. A
-- shown plate leaves each edge as the paint left it; an edge's own shown state is never read back, since the client
-- can hold it secret, and a secret passed to SetShown from addon code raises. A bare plate hides its shaped corner
-- pieces too (the fill's and the border's), keeping only the hairline's (paintRound shows them again when it places them).
function corner.showPlate(p, shown, shadowShown)
  if p.bg then p.bg:SetShown(shown) end
  corner.showShadow(p, shown and shadowShown)
  if shown then return end
  for _, key in ipairs(corner.PLATE_PIECES) do
    for _, t in pairs(p[key] or NO_PARTS) do t:Hide() end
  end
end

-- Shows a painted frame's shadow ring, or hides it with its rounded corners' wedges (placed and shown by paintRound,
-- which runs first on a repaint, so a shown ring keeps the wedges its corners want).
function corner.showShadow(p, shown)
  for _, t in pairs(p.shadow or NO_PARTS) do t:SetShown(shown) end
  if shown then return end
  for _, t in pairs(p.roundShadow or NO_PARTS) do t:Hide() end
end

-- Whether a painted frame's shadow shows: a floating frame's (opts.shadow true and not the HUD's, which T.HudPanel
-- marks noSurface) follows "Shadows around windows"; a menu's (its soft edge, T.Menu) always shows, since that shadow is
-- all that parts it from the window it opened over; a slot's, the chat panel's and the HUD's sized or switched shadows
-- always show, since their own settings made them.
function corner.shadowShown(entry)
  local o = entry.opts
  local floating = o.shadow == true and not o.noSurface and o.border ~= "softEdge"
  return not floating or T.Settings().windowShadow ~= false
end

-- The parts of a painted frame's plate a bare frame hides: its edges and its shaped corners' fill, side strips,
-- border pieces and shadow wedges.
corner.PLATE_PIECES = { "edges", "roundFill", "roundSides", "roundLine", "roundShadow" }

-- Whether a painted frame with a role is drawn bare (no plate) by the HUD look (T.HudBare), never one the deck rounds.
function corner.bare(entry)
  return entry.opts.role ~= nil and not entry.opts.round and T.HudBare ~= nil and T.HudBare(entry)
end

-- The sheen and bevel lines of a painted frame, clear of its corners' largest size, and its shadow ring placed again at
-- the scale now.
local function paintTrim(frame, entry)
  local p, r = entry.parts, entry.radius
  for _, t in pairs(p.shadow or NO_PARTS) do corner.placeRing(frame, t) end
  if p.sheen then T.Tint(placeSheen(p.sheen, frame, entry.opts.pad, p.bevel and T.BEVEL.sheenRow, r), "sheen") end
  if p.bevel then placeBevelLines(p.bevel, frame, entry.opts.pad, r) end
end

-- Applies the current colors (and pixel size) to one painted frame; a HUD frame the look draws bare keeps its plate
-- hidden (entry.bare).
local function repaint(frame, entry)
  local p, geo, hair = entry.parts, corner.geometry(frame, entry), corner.hairToken(entry)
  entry.geo, entry.radius, entry.look, entry.bare = geo, geo and geo.max or 0, geo and "shaped" or nil, corner.bare(entry)
  corner.paintCorners(frame, entry, geo)
  if p.bg then paintBg(p, entry.opts, geo ~= nil); T.PaintPanelSurface(frame, entry) end
  if p.edges then paintEdges(frame, entry, geo) end
  corner.paintLines(frame, entry, geo, hair)
  paintTrim(frame, entry)
  for _, fill in ipairs(entry.fills or NO_PARTS) do repaintFill(frame, fill, entry.opts.pad, geo) end
  corner.showPlate(p, not entry.bare, corner.shadowShown(entry))
  if entry.paint then entry.paint(entry, frame) end
end

-- Repaints one painted frame, or forgets it once the client has closed it to addons (T.Closed).
local function repaintOrForget(frame, entry)
  if T.Closed(frame) then painted[frame] = nil else repaint(frame, entry) end
end

-- Repaints every painted frame at its pixel size now (a theme, scale or HUD look change), each on its own: one
-- that fails is reported and leaves every other frame painted (T.EachTried).
function T.Repaint()
  T.EachTried("repaint", painted, repaintOrForget)
end

-- Repaints one painted frame at its pixel size now, after SetScale on it (T.Repaint does every frame); a frame
-- T.Panel never painted is left alone.
---@param frame table
function T.RepaintFrame(frame)
  local entry = painted[frame]
  if entry then repaint(frame, entry) end
end

-- A background texture over frame, `pad` units out past its edges.
local function background(frame, pad)
  local bg = solid(frame, "BACKGROUND", nil, "fill")
  pin(bg, frame, "TOPLEFT", pad)
  pin(bg, frame, "BOTTOMRIGHT", pad)
  return bg
end

-- The parts opts ask for: background, edges, sheen (with a background), a bevel (opts.bevel, or a
-- raised panel with a border, unless opts.noBevel) and shadow, opts.pad units out past frame.
local function makeParts(frame, opts)
  local parts = {}
  parts.bg = not opts.noBg and background(frame, opts.pad) or nil
  parts.edges = not opts.noBorder and edges(frame, opts.pad) or nil
  parts.sheen = parts.bg and not opts.noSheen and sheen(frame) or nil
  local bevelled = parts.edges and not opts.noBevel and (opts.bevel or opts.raised)
  parts.bevel = bevelled and { top = solid(frame, "BORDER", 1, "border"), bottom = solid(frame, "BORDER", 1, "border") } or nil
  parts.shadow = opts.shadow and shadow(frame, opts.shadow, opts.pad) or nil
  return parts
end

-- Creates (once) the parts for frame; returns its entry.
local function base(frame, kind, opts)
  local entry = painted[frame]
  if not entry then
    entry = { kind = kind, opts = {} }
    for k, v in pairs(opts or {}) do entry.opts[k] = v end -- its own copy: T.SetRound and T.SetBorder change it, and T.Button's kinds are shared tables
    entry.parts = makeParts(frame, entry.opts)
    painted[frame] = entry
  end
  return entry
end

-- Primitives -----------------------------------------------------------------------

-- A flat dark panel with a one-pixel border and a faint sheen along the
-- top. opts: inset (darker) or raised (lighter), accent (accent border),
-- alpha (fill opacity), fill (a color name; an unknown one raises before anything is kept), shadow (soft drop shadow,
-- for floating windows), pad (draw it all that many units out past the frame's edges: room around
-- a game window's contents), gradient (the panel gradient without a shadow), surface (the fill at the HUD surface's
-- strength, T.SurfaceAlpha), control (a control's look: round
-- corners and the softEdge tint for its border, as buttons and edit boxes have), noBorder, noBg, noSheen,
-- noSurface (never the panel texture: the HUD), size (its corner size class: "control", "card", "window" or "square",
-- see corner.sizeClass), outer (a frame on its own that keeps the black edge without a shadow).
function T.Panel(frame, opts)
  if opts and opts.fill ~= nil then T.RGB(opts.fill) end
  local entry = base(frame, "panel", opts)
  repaint(frame, entry)
  return frame
end

-- The HUD surface's strength: the panels of the HUD's bottom row (opts.surface: the bar backing, the meter, the bags
-- and menu bar) are one material with the chat panel beside them, its colour at the Chat background strength
-- (Modules/Chat.lua CH.Strength), so the row reads as one HUD rather than boxes of four darknesses. The saved strength
-- with Chat switched off too (the bar backing, the meter and the bars are Vanguard's whether or not its chat is, and the
-- Chat page's strength row is their only control), read from the profile as saved, never filled or migrated into it
-- (an export or a profile comparison sees only what the player set); the Medium strength on a client without the chat
-- module.
function T.SurfaceAlpha()
  local chat = ns.GetModule("Chat")
  if not chat then return T.CHAT_BACKDROP.levels[2][1] end
  local saved = chat.settings or ns.Profile().Chat
  return chat.Strength(type(saved) == "table" and saved or {})
end

-- A panel for the HUD (unit frames, bars, the minimap...): T.Panel without
-- the sheen, and with a soft shadow only when "Soft shadows under frames" is
-- on, so the screen stays calm. Floating windows use T.Panel's shadow. Never the panel texture.
function T.HudPanel(frame, opts)
  local o = {}
  for k, v in pairs(opts or {}) do o[k] = v end
  o.noSheen, o.shadow, o.noSurface = true, T.Settings().hudShadow == true, true
  return T.Panel(frame, o)
end

-- Rounds a painted frame's corners whatever the corners and shield settings (on), or gives them back to
-- those settings (off); its masked bars follow. The Versus deck rounds the unit frames it joins.
---@param frame table a painted frame
---@param on boolean
function T.SetRound(frame, on)
  local entry = painted[frame]
  if not entry or entry.opts.round == (on or nil) then return end
  entry.opts.round = on or nil
  repaint(frame, entry)
end

-- Gives a painted frame the black outer edge (on: it stands on its own over the world, a control too, such as the chat
-- typing box under its panel), or gives it back its look's edge (off). The accent edge while an edit box has the
-- typing still comes first.
---@param frame table a painted frame
---@param on boolean
function T.SetOuter(frame, on)
  local entry = painted[frame]
  if not entry or entry.opts.outer == (on or nil) then return end
  entry.opts.outer = on or nil
  repaint(frame, entry)
end

-- Squares the corners of a painted frame named in square (a set keyed by corner point, as opts.square), or gives them
-- back to its look with nil; repaints only when the set changes. Two of the game's popups stacked edge to edge square
-- the corners where they meet while they are stacked.
---@param frame table a painted frame
---@param square table|nil corner points ("TOPLEFT"...) as keys
function T.SetSquare(frame, square)
  local entry = painted[frame]
  if not entry or corner.sameSet(entry.opts.square, square) then return end
  entry.opts.square = square
  repaint(frame, entry)
end

-- Gives a painted frame a shape of its own: shape(frame) returns a new geometry ({ r = point -> depth in units,
-- art = point -> "rounded", "cut" or "point" }) over whatever its look and the corner settings say, or nil gives the
-- corners back to them; repaints only when it changes. The info strip's hem under the minimap's Standard dress.
---@param frame table a painted frame
---@param shape function|nil
function T.SetShape(frame, shape)
  local entry = painted[frame]
  if not entry or entry.opts.shape == shape then return end
  entry.opts.shape = shape
  repaint(frame, entry)
end

-- Sets a painted frame's border to a token name (followed live) or { r, g, b }, or back to the theme's with nil.
function T.SetBorder(frame, rgb)
  local entry = painted[frame]
  if not entry then return end
  entry.opts.border = rgb
  repaint(frame, entry)
end

-- Sets a painted HUD frame's hairline to a token name (followed live), or takes it off with nil.
---@param frame table a painted frame
---@param token string|nil
function T.SetHairline(frame, token)
  local entry = painted[frame]
  if not entry or entry.opts.hair == token then return end
  entry.opts.hair = token
  repaint(frame, entry)
end

-- How far a painted frame's corner is shaped, in its units (0 for a square corner or an unpainted frame).
---@param frame table
---@param point string "TOPLEFT", "TOPRIGHT", "BOTTOMLEFT" or "BOTTOMRIGHT"
---@return number
function T.CornerAt(frame, point)
  local entry = painted[frame]
  return corner.at(entry and entry.geo, point)
end

-- A painted frame's corner look at a corner ("rounded", "cut" or "point"), or nil for a square one.
---@param frame table
---@param point string "TOPLEFT", "TOPRIGHT", "BOTTOMLEFT" or "BOTTOMRIGHT"
---@return string|nil
function T.CornerLook(frame, point)
  local entry = painted[frame]
  local geo = entry and entry.geo
  return type(geo) == "table" and geo.art[point] or nil
end

-- The hairline token a painted HUD frame draws now (its own or the HUD look's), or nil.
---@param frame table
---@return string|nil
function T.HairlineOf(frame)
  local entry = painted[frame]
  return entry and corner.hairToken(entry) or nil
end

-- The hairline token the HUD look gives a painted HUD frame (not one it was given with T.SetHairline), or nil.
---@param frame table
---@return string|nil
function T.LookHairOf(frame)
  local entry = painted[frame]
  return entry and corner.lookHair(entry) or nil
end

-- Whether a painted HUD frame is drawn bare (no plate) by the HUD look.
---@param frame table
---@return boolean
function T.BareOf(frame)
  local entry = painted[frame]
  return entry ~= nil and entry.bare == true
end

-- How far a painted panel reaches out past its frame (units; 0 when it doesn't, or the frame isn't painted).
function T.Padding(frame)
  local entry = painted[frame]
  return entry and entry.opts.pad or 0
end

-- Places a button's hover line (one pixel inside its top border, in borderHi) when it is painted.
local function paintHoverLine(entry, button)
  T.Tint(placeSheen(entry.parts.hoverLine, button, entry.opts.pad, 1, entry.radius), entry.opts.hoverTo or "borderHi")
end

-- Each themed button's hover parts (weak; kept off the button, which may be one of the game's).
local hoverOf = setmetatable({}, { __mode = "k" })

-- A button's hover parts, { the fill's centre texture, line, fill = its T.FillParts fill }, or nil for a
-- button T.Button never painted.
function T.HoverParts(button) return hoverOf[button] end

-- True unless the client says the mouse is not over the frame: the game can call a button's OnEnter itself
-- (the game menu's buttons all did when it first opened), which must not light the hover.
function T.MouseIsOver(frame)
  return not frame.IsMouseOver or frame:IsMouseOver() == true
end

-- Lights a painted button under the mouse and clears it when the mouse leaves (hooks on OnEnter and OnLeave). Hook it
-- again after the game sets either script: SetScript drops every hook (the game menu clears both each time it opens).
function T.HookHover(button)
  button:HookScript("OnEnter", ns.Guard("button hover", function(b) T.EaseHover(b, T.MouseIsOver(b)) end))
  button:HookScript("OnLeave", ns.Guard("button hover", function(b) T.EaseHover(b, false) end))
end

-- A button's hover look (#257): a raisedHover fill (controlHover on a control) (T.FillParts, so it follows rounded corners) over its
-- inset fill and a one-pixel borderHi line along its top, both clear until the mouse comes over it
-- (T.EaseHover eases them).
local function hoverParts(button, entry)
  local fill = T.FillParts(button, "BACKGROUND", entry.opts.hoverTo and 2 or 1, entry.opts.hoverTo or (entry.opts.control and "controlHover") or "raisedHover")
  T.FillAlpha(fill, 0)
  entry.parts.hoverLine, entry.paint = solid(button, "BORDER", 2, "border"), paintHoverLine
  entry.parts.hoverLine:SetAlpha(0)
  hoverOf[button] = { fill.bg, entry.parts.hoverLine, fill = fill }
  T.HookHover(button)
  button:HookScript("OnHide", ns.Guard("button hover", function(b) T.EaseHover(b, false, true) T.PressButton(b, false) end))
  button:HookScript("OnShow", ns.Guard("button hover", function(b) T.EaseHover(b, T.MouseIsOver(b), true) end))
end

-- Each frame's keyboard focus ring (weak): { gap = edges, ring = edges, arcs = { gap = corner pieces, ring = ... } }.
local focusOf = setmetatable({}, { __mode = "k" })

-- Pins a set of edges `pixels` screen pixels out past frame (each end short of a shaped corner by its size in geo, or
-- into the corner when geo is nil), one pixel thick, in a colour.
local function ringAt(e, frame, pixels, token, geo)
  placeEdges(e, frame, pixels * T.Pixel(frame), geo)
  for _, t in pairs(e) do T.Tint(t, token) end
  sizeEdges(e, frame)
end

-- A one-pixel ring just inside frame's edge and over its art (an action button's equipped-item
-- mark), hidden until T.ShowInnerRing shows it; returns its four edges by side.
function T.InnerRing(frame)
  local e = {}
  for side in pairs(EDGE_POINTS) do e[side] = solid(frame, "OVERLAY", 1, "border") end
  for _, t in pairs(e) do t:Hide() end
  return e
end

-- Shows (or hides) an inner ring in token, placed at frame's pixel size each time it shows and kept
-- short of the corners the frame rounds or cuts, so a rescale or a Corners change never leaves it off.
function T.ShowInnerRing(e, frame, token, on)
  if on then
    local entry = painted[frame]
    placeEdges(e, frame, -T.Pixel(frame), entry and entry.geo)
    for _, t in pairs(e) do T.Tint(t, token) end
    sizeEdges(e, frame)
  end
  for _, t in pairs(e) do t:SetShown(on == true) end
end

-- A frame's focus ring parts, { gap = edges, ring = edges, arcs = { gap, ring } }, or nil before it ever had one.
function T.FocusParts(frame) return focusOf[frame] end

-- The one-pixel arc baked for a focus ring's corner radius in screen pixels: the 6 to 16 px bakes, drawn up to a pixel
-- smaller (a stroke a little under one pixel). None past 16: there the ring stays square.
corner.FOCUS_ARCS = {
  [5] = "CornerLine6", [6] = "CornerLine6", [7] = "CornerLine8", [8] = "CornerLine8", [9] = "CornerLine10", [10] = "CornerLine10",
  [11] = "CornerLine12", [12] = "CornerLine12", [13] = "CornerLine14", [14] = "CornerLine14", [15] = "CornerLine16", [16] = "CornerLine16",
}

-- A focus ring set's corner geometry `pixels` out past a shaped frame: each rounded corner's radius grown by it (the
-- concentric arc), with the arc baked for it; nil for a square frame, or one with a corner not rounded or past the bakes.
function corner.focusGeo(frame, geo, pixels)
  if not geo then return nil end
  local px, out = T.Pixel(frame), { r = {}, arc = {} }
  for point, r in pairs(geo.r) do
    local arc = corner.FOCUS_ARCS[math.floor(r / px + 0.5) + pixels]
    if r > 0 and not (arc and geo.art[point] == "rounded") then return nil end
    out.r[point], out.arc[point] = r > 0 and r + pixels * px or 0, r > 0 and arc or nil
  end
  return out
end

-- Places, tints and shows (or hides) one focus ring set's corner arcs `pixels` out past frame for its geometry
-- (corner.focusGeo; nil hides them all).
function corner.placeFocusArcs(arcs, frame, pixels, token, fgeo, on)
  placeCorners(arcs, frame, T.PixelRound(frame, pixels * T.Pixel(frame)), fgeo)
  for point, t in pairs(arcs) do
    local art = fgeo and fgeo.arc[point]
    if art then t:SetTexture(T.Texture(art)) t:SetTexCoord(unpack(CORNERS[point])) end
    T.Tint(t, token)
    t:SetShown(on == true and art ~= nil)
  end
end

-- Makes a frame's focus ring parts: the gap's and the ring's edges, and their corner arcs (hidden until placed).
function corner.focusParts(frame)
  local layer, sub = edgeLayer(frame)
  local arcs = { gap = cornerPieces(frame, "CornerLine6", layer, sub), ring = cornerPieces(frame, "CornerLine6", layer, sub) }
  return { gap = edges(frame), ring = edges(frame), arcs = arcs }
end

-- Places and shows (or hides) one focus ring set, its edges and corner arcs, `pixels` out past frame in a token: round
-- with a shaped frame's geometry (geo) grown by `pixels`, its edges ending at the arcs' tangent points, else square.
function corner.showFocusSet(f, key, frame, pixels, token, geo, on)
  local fgeo = corner.focusGeo(frame, geo, pixels)
  ringAt(f[key], frame, pixels, token, fgeo)
  corner.placeFocusArcs(f.arcs[key], frame, pixels, token, fgeo, on)
  for _, t in pairs(f[key]) do t:SetShown(on == true) end
end

-- How many screen pixels wide a keyboard focus ring is on frame: as wide as a selected rail (T.RailWidth: 1.5 units,
-- 2 pixels at least), so it grows with the screen (style guide review, finding 4).
function corner.focusWidth(frame)
  return math.floor(T.RailWidth(frame) / T.Pixel(frame) + 0.5)
end

-- The ring set for a focus ring's i-th pixel out ("ring", then "ring2", ...), made the first time it is needed.
function corner.focusRingKey(f, frame, i)
  local key = i == 1 and "ring" or "ring" .. i
  if not f[key] then
    local layer, sub = edgeLayer(frame)
    f[key], f.arcs[key] = edges(frame), cornerPieces(frame, "CornerLine6", layer, sub)
  end
  return key
end

-- Shows (or hides) a keyboard focus ring around frame (#257): an accentText ring corner.focusWidth pixels wide (one
-- one-pixel ring set per pixel) outside a one-pixel black gap, placed at the frame's pixel size each time, never
-- animated. Around a rounded frame (a dialog's button, a card) its corners follow the frame's arcs at their radius + 1,
-- + 2 and on; around a square frame (an options row), or one whose ring would be past the baked arcs, it is square.
function T.FocusRing(frame, on)
  if not focusOf[frame] and not on then return end
  local f = focusOf[frame] or corner.focusParts(frame)
  focusOf[frame] = f
  local geo, width = painted[frame] and painted[frame].geo, corner.focusWidth(frame)
  local round = corner.focusGeo(frame, geo, 1 + width) and geo or nil
  corner.showFocusSet(f, "gap", frame, 1, "edge", round, on)
  f.rings = on and math.max(width, f.rings or 1) or f.rings or 1
  for i = 1, f.rings do
    corner.showFocusSet(f, corner.focusRingKey(f, frame, i), frame, 1 + i, "accentText", round, on and i <= width)
  end
end

-- How a pressed button looks (#257): a shade overlay at T.PRESS.alpha over its fill (one step darker)
-- and its own label (button.text) T.PRESS.drop screen pixels lower, at once, while the mouse is held.
-- token: the shade's colour; rowAlpha: the alpha of a list row's press shade (T.Row).
T.PRESS = { token = "shade", alpha = 0.3, drop = 1, rowAlpha = 0.2 }
-- Each themed button's press state (weak): { overlay = the fill's centre texture, fill = its T.FillParts
-- fill, ys = its label's anchor ys before the press }.
local pressOf = setmetatable({}, { __mode = "k" })

-- A label's anchors as GetPoint gives them, or nil when the client hides one's offsets (the game button's
-- anchoring is secret): a secret offset can't be counted with, nor handed back to SetPoint.
function T.PlainPoints(fs)
  local points = {}
  for i = 1, ns.PlainNumber(fs:GetNumPoints()) or 0 do
    local p = { fs:GetPoint(i) }
    p[4], p[5] = ns.PlainNumber(p[4]), ns.PlainNumber(p[5])
    if not (p[4] and p[5]) then return nil end
    points[i] = p
  end
  return points
end

-- Moves a button's own label (button.text) T.PRESS.drop pixels down (down) or back to where it was,
-- every anchor at once; never on a protected button (its regions can't move in a fight), nor on a label whose
-- offsets the client hides (T.PlainPoints).
local function dropLabel(button, state, down)
  local fs = button.text
  if type(fs) ~= "table" or not fs.GetNumPoints or button.IsProtected and button:IsProtected() then return end
  local points, drop = T.PlainPoints(fs), T.PRESS.drop * T.Pixel(button)
  if not points then return end
  if down then state.ys = {} end
  for i, p in ipairs(points) do
    local y = p[5]
    if down then state.ys[i] = p[5] y = p[5] - drop elseif state.ys and state.ys[i] then y = state.ys[i] end
    fs:SetPoint(p[1], p[2], p[3], p[4], y)
  end
end

-- A themed button's press overlay, or nil for a button T.Button never painted.
function T.PressOverlay(button) return pressOf[button] and pressOf[button].overlay end

-- Whether a widget is enabled. A widget without IsEnabled (a plain frame) counts as enabled, and so does one whose
-- answer the client hides: IsEnabled is secret for the ButtonState aspect (SimpleButtonAPIDocumentation.lua, both
-- clients), and a secret is never tested.
local function isEnabled(widget)
  if type(widget.IsEnabled) ~= "function" then return true end
  local enabled = widget:IsEnabled()
  return ns.IsSecret(enabled) or enabled
end

-- Shows or hides a button's press look; only an enabled button shows it. A shade marked `keepsLabel` (a check
-- box's today) leaves the label where it is; a push button's drops it a pixel. Whether it is pressed is kept
-- (s.pressed), never read back from the shade: the button may be the game's, and the client can hold a texture's
-- shown state on it secret, as it did a painted edge's (#838).
function T.PressButton(button, down)
  local s = pressOf[button]
  if not s then return end
  local on = down == true and isEnabled(button) == true
  if on == (s.pressed == true) then return end
  s.pressed = on
  if s.fill then T.ShowFill(s.fill, on) else s.overlay:SetShown(on) end
  if not s.keepsLabel then dropLabel(button, s, on) end
end

-- A button's disabled look, kept in a block: Lua's 200-local limit.
do
  -- Each disabled themed button's label token from before (weak), given back when it's enabled.
  local labelBefore = setmetatable({}, { __mode = "k" })

  -- The token a label goes back to once its button is enabled: the theme token it has, or the text tier when it has
  -- none or is greyed already. A game colour read as a button is disabled is the game's grey (its font object's, or a
  -- button skinned while disabled), so giving that back left an enabled button's label dim.
  local function enabledToken(fs)
    local token = T.ColorToken(fs)
    return token and token ~= "disabled" and token or "text"
  end

  -- Gives a button its disabled look (#257): no hover or press, its label in the disabled tier; or,
  -- enabled again, the label's token from before. A label on the theme's font objects (T.ButtonLabel) is set to the
  -- tier for the state each time, as a colour set on a label can hold over its font object's.
  function T.DisabledLook(button, disabled)
    local fs = type(button.text) == "table" and button.text or button.GetFontString and button:GetFontString()
    if disabled then T.EaseHover(button, false, true) T.PressButton(button, false) end
    if not (fs and fs.GetTextColor) then return end
    if T.LabelFonts(button) then return T.Color(fs, disabled and "disabled" or "text") end
    if disabled then labelBefore[button] = labelBefore[button] or enabledToken(fs) return T.Color(fs, "disabled") end
    local token = labelBefore[button]
    labelBefore[button] = nil
    if token then T.Color(fs, token) end
  end
end

-- A game push button's label (UIPanelButtonTemplate and kin, the trainer's Train, the group finder's Send Message):
-- the game's font objects paint it gold at rest, white under the mouse and grey while disabled. T.ButtonLabel gives
-- such a button copies of its font objects in the theme's tiers, so it reads like a Vanguard button beside it, and
-- colours the label in the tier for its state, as T.DisabledLook does on each state change after. The label is coloured
-- outright, not left to the font objects: a colour set on a label can hold over them (the group finder's labels showed
-- the game's grey, the colour they had when skinned, in the theme's place). Kept in a block: Lua's 200-local limit.
do
  -- Per game font object, Vanguard's copies (made once): { text = font, disabled = font }.
  local copiesOf = {}
  -- Each button given the copies (weak) -> its copies.
  local labelled = setmetatable({}, { __mode = "k" })
  -- How many copies exist, for their global names.
  local made = 0

  -- Paints one copy: the game's font object's face and size again, in a theme colour.
  local function paintCopy(font, from, token)
    font:CopyFontObject(from)
    font:SetTextColor(T.RGB(token))
  end

  -- Vanguard's text and disabled copies of the game's font object `from`, made on first use.
  local function copiesFor(from)
    if copiesOf[from] then return copiesOf[from] end
    local c = { text = CreateFont("VanguardButtonLabel" .. made + 1), disabled = CreateFont("VanguardButtonLabel" .. made + 2) }
    made = made + 2
    paintCopy(c.text, from, "text")
    paintCopy(c.disabled, from, "disabled")
    copiesOf[from] = c
    return c
  end

  -- A button's label and the game font object behind it, when T.ButtonLabel has copies to give it; nil for a button
  -- without a label or font object (Vanguard's own), one given its copies already, or a client without CreateFont.
  local function labelFont(button)
    local fs = type(button) == "table" and button.GetFontString and button:GetFontString()
    local from = fs and button.GetNormalFontObject and button:GetNormalFontObject()
    if not from or labelled[button] or type(CreateFont) ~= "function" then return nil end
    return fs, from
  end

  -- Whether T.ButtonLabel has anything to do for a button (reads only, so it is asked in a fight too).
  function T.WantsLabelFonts(button)
    return labelFont(button) ~= nil
  end

  -- Gives a game button whose label has a font object the theme's copies: `text` at rest and under the mouse (hover
  -- never recolours text), `disabled` while disabled, and the label that tier now (a theme change repaints it). A
  -- button labelFont finds nothing on is left alone.
  function T.ButtonLabel(button)
    local fs, from = labelFont(button)
    if not fs then return end
    local c = copiesFor(from)
    button:SetNormalFontObject(c.text)
    button:SetHighlightFontObject(c.text)
    button:SetDisabledFontObject(c.disabled)
    labelled[button] = c
    T.Color(fs, isEnabled(button) and "text" or "disabled")
  end

  -- The copies a button was given ({ text, disabled }), or nil: its label's colours are theirs.
  function T.LabelFonts(button)
    return labelled[button]
  end

  -- Paints every copy again after a theme change (a new font, Text size, variant or accent).
  function T.RepaintLabelFonts()
    for from, c in pairs(copiesOf) do
      paintCopy(c.text, from, "text")
      paintCopy(c.disabled, from, "disabled")
    end
  end
end

-- A button's press and disabled looks (#257): the hidden overlay (T.FillParts, so it follows rounded
-- corners), and hooks on the mouse and on its state (pcall: a widget without OnEnable/OnDisable can't
-- have them hooked). A game button of kind "secondary" (Accept, Open All, Train) also gets the theme's label
-- copies (T.ButtonLabel), in a fight too (its font object setters are no protected calls); a primary's label is its
-- own, and Vanguard's own have no font objects. A button that is not a HUD icon or a stacked one stands off a button
-- it was set flush against (T.SpaceFromNeighbour).
local function stateParts(button, kind)
  local fill = T.FillParts(button, "BACKGROUND", 3, T.PRESS.token, T.PRESS.alpha)
  T.ShowFill(fill, false)
  pressOf[button] = { overlay = fill.bg, fill = fill }
  button:HookScript("OnMouseDown", ns.Guard("button press", function(b) T.PressButton(b, true) end))
  button:HookScript("OnMouseUp", ns.Guard("button press", function(b) T.PressButton(b, false) end))
  pcall(button.HookScript, button, "OnDisable", ns.Guard("button state", function(b) T.DisabledLook(b, true) end))
  pcall(button.HookScript, button, "OnEnable", ns.Guard("button state", function(b) T.DisabledLook(b, false) end))
  if kind ~= "primary" and T.WantsLabelFonts(button) then T.ButtonLabel(button) end
  if kind ~= "icon" and kind ~= "stacked" then T.SpaceFromNeighbour(button) end
end

-- The panel options of each button kind: the secondary is a lifted control (the control colour, controlHover under the
-- mouse), lifted by its fill alone, a step lighter than the surface: no bevel, sheen or shaded foot (style guide review
-- decision 6, the merchant button directions: three light lines a button was busy in a row). The primary has no bevel
-- or sheen either (ns.DialogButton lays its accent fill under the hover), and hovers to onAccentHover, which keeps its label readable.
-- Both are controls (round corners, the softEdge tint).
local BUTTON_KINDS = {
  secondary = { fill = "control", noBevel = true, noSheen = true, control = true },
  primary = { inset = true, noBevel = true, noSheen = true, control = true, hoverTo = "onAccentHover" },
  -- An icon button on the HUD (an action button, a flyout's spell, the vehicle exit, a raid mark): a slot more than a
  -- control, so square with the edge every HUD frame has.
  icon = { inset = true, bevel = true, size = "square" },
  -- A secondary in a column of buttons laid edge to edge (the game menu): drawn 2 units inside its frame, so raised
  -- buttons stacked with no spacing still keep T.SPACE.tight apart.
  stacked = { fill = "control", noBevel = true, noSheen = true, control = true, pad = -2 },
}

-- Where a button flush against another moves: per side of its anchor point, the facing side of the other and which way
-- (+1 right or up, -1 left or down) it moves to stand off it.
T.NEIGHBOUR_SIDES = {
  LEFT = { facing = "RIGHT", sign = 1 }, RIGHT = { facing = "LEFT", sign = -1 },
  TOP = { facing = "BOTTOM", sign = -1 }, BOTTOM = { facing = "TOP", sign = 1 },
}

-- The offsets (x, y) that stand one anchor point T.SPACE.tight off the button it is set against, when it sits flush
-- (within a unit) on that button's facing edge; nil for an anchor to anything else, or one already apart.
function T.NeighbourShift(point, rel, relPoint, x, y)
  if not (point and relPoint and x and y) or type(rel) ~= "table" or not rel.GetObjectType then return end
  if rel:GetObjectType() ~= "Button" then return end
  local h, v = point:match("LEFT") or point:match("RIGHT"), point:match("TOP") or point:match("BOTTOM")
  local hs, vs = h and T.NEIGHBOUR_SIDES[h], v and T.NEIGHBOUR_SIDES[v]
  if hs and relPoint:find(hs.facing) and math.abs(x) <= 1 then return hs.sign * T.SPACE.tight, y end
  if vs and relPoint:find(vs.facing) and math.abs(y) <= 1 then return x, vs.sign * T.SPACE.tight end
end

-- A button the game set flush against another (its old art carried its own margin; on the flat lift two such buttons
-- read as one bar) moved T.SPACE.tight off it. Not a protected one: moving it could be blocked in a fight.
function T.SpaceFromNeighbour(button)
  if not button.GetNumPoints or button:IsProtected() then return end
  local moves = {}
  for i = 1, button:GetNumPoints() do
    local point, rel, relPoint, x, y = ns.PlainPoint(button, i)
    local nx, ny = T.NeighbourShift(point, rel, relPoint, x, y)
    if nx then moves[#moves + 1] = { point, rel, relPoint, nx, ny } end
  end
  for _, m in ipairs(moves) do button:SetPoint(m[1], m[2], m[3], m[4], m[5]) end
end

-- A flat button of a kind ("secondary" unless given, "primary", "icon" or "stacked"; read on the first call only): its
-- panel (BUTTON_KINDS), template art faded, an eased hover (raisedHover and a borderHi top line), a press
-- look, a disabled look, and a game button's label in the theme's text tiers.
function T.Button(button, kind)
  local fresh = not painted[button]
  local entry = base(button, "button", BUTTON_KINDS[kind or "secondary"])
  if fresh then
    T.FadeRegions(button, { [entry.parts.bg] = true })
    hoverParts(button, entry)
    stateParts(button, kind)
  end
  repaint(button, entry)
  if not isEnabled(button) then T.DisabledLook(button, true) end
  return button
end

-- Turns an edit box's focus border on or off (accentText while it has the typing); not a ring: the box's own border changes.
local function focusBox(box, on)
  local entry = painted[box]
  entry.focused = on
  repaint(box, entry)
end

-- The edit box whose typing lights a painted frame's border: the frame when it is one, else the edit box that a scroll
-- view holds as its scroll child (ns.ScrollView sets it before T.EditBox runs); nil when there is none.
local function focusSource(box)
  -- Whether the frame is a real edit box.
  local function isEdit(frame) return type(frame) == "table" and frame.GetObjectType and frame:GetObjectType() == "EditBox" end
  if isEdit(box) then return box end
  local child = type(box.GetScrollChild) == "function" and box:GetScrollChild() or nil
  return isEdit(child) and child or nil
end

-- Hooks the focus of a painted frame's edit box (its own, or its scroll view's), and repaints the painted frame.
local function watchFocus(box)
  local source = focusSource(box)
  if not source then return end
  source:HookScript("OnEditFocusGained", ns.Guard("edit focus", function() focusBox(box, true) end))
  source:HookScript("OnEditFocusLost", ns.Guard("edit focus", function() focusBox(box, false) end))
end

-- A near-black input box with the input edge (T.INPUT; accentText while it has the typing); template art faded.
function T.EditBox(box)
  local fresh = not painted[box]
  local entry = base(box, "editbox", { inset = true, control = true, input = true })
  if fresh then
    T.FadeRegions(box, { [entry.parts.bg] = true })
    watchFocus(box)
  end
  repaint(box, entry)
  return box
end

-- How far a slot's soft shadow reaches (units): small, so a row of slots keeps its gaps.
T.SLOT_SHADOW = 3
-- How a slot's accent edge changes with the button's state: toward white
-- (more than 0: the mouse is over it) or toward black (less: it is pressed).
T.SLOT_STATES = { hover = 0.4, pressed = -0.45 }
-- Where each side of a ring one pixel inside a frame's border is anchored: { point, x, y } in pixels.
local INNER = {
  top = { { "TOPLEFT", 1, -1 }, { "TOPRIGHT", -1, -1 } }, bottom = { { "BOTTOMLEFT", 1, 1 }, { "BOTTOMRIGHT", -1, 1 } },
  left = { { "TOPLEFT", 1, -1 }, { "BOTTOMLEFT", 1, 1 } }, right = { { "TOPRIGHT", -1, -1 }, { "BOTTOMRIGHT", -1, 1 } },
}

-- r, g, b of the accent moved `amount` of the way toward white (amount > 0) or black (amount < 0).
local function shadeAccent(amount)
  local r, g, b = T.Accent()
  local to, k = amount > 0 and 1 or 0, math.abs(amount)
  return r + (to - r) * k, g + (to - g) * k, b + (to - b) * k
end

-- Places a ring of edge textures one pixel inside frame's border, one pixel thick.
local function placeInner(e, frame)
  local px = T.Pixel(frame)
  for side, points in pairs(INNER) do
    e[side]:ClearAllPoints()
    for _, p in ipairs(points) do e[side]:SetPoint(p[1], p[2] * px, p[3] * px) end
  end
  sizeEdges(e, frame)
end

-- Paints a slot's accent edge (for its state; a quiet slot's only while it
-- has one) and its bevel (none in a well), at the frame's pixel size.
local function paintSlot(entry, frame)
  local p = entry.parts
  placeInner(p.inner, frame)
  local r, g, b = shadeAccent(T.SLOT_STATES[entry.opts.state] or 0)
  colorEdges(p.inner, r, g, b, (entry.opts.quiet and not entry.opts.state) and 0 or 1)
  placeBevelGeometry(p.lit, frame, "TOP", -T.Pixel(frame), 0)
  placeBevelGeometry(p.dim, frame, "BOTTOM", -T.Pixel(frame), 0)
  T.Tint(p.lit, "sheen", entry.opts.well and 0 or nil)
  T.Tint(p.dim, "shade", entry.opts.well and 0 or nil)
end

-- A well's fill and border (T.Slot with opts.well): darker than the slate, ringed in a lighter line.
T.SLOT_WELL = { fill = "void", border = "darkBar" }

-- A slot's painting options from T.Slot's opts (quiet, well, noSurface).
local function slotOpts(opts)
  local well = opts ~= nil and opts.well == true
  return {
    raised = not well, fill = well and T.SLOT_WELL.fill or nil, border = well and T.SLOT_WELL.border or nil, well = well,
    noSheen = true, noBevel = true, shadow = T.SLOT_SHADOW, quiet = opts ~= nil and opts.quiet == true,
    noSurface = opts ~= nil and opts.noSurface == true,
  }
end

-- A slot tile for a button (the bag and menu bar): a raised slate fill, a
-- one-pixel border with a one-pixel accent edge inside it, a light line along
-- the top and a dark one along the bottom inside that (a bevel), and a small
-- soft shadow. The accent edge follows the accent and T.SlotState; with
-- opts.quiet it stays hidden until the slot has a state (the mouse over it, or held).
-- With opts.well it is a dark well instead (T.SLOT_WELL, no bevel), for art
-- that isn't a full square icon to stand out on. A slot on the HUD passes
-- opts.noSurface, so the panel texture stays off it.
function T.Slot(frame, opts)
  local entry = painted[frame]
  if not entry then
    entry = base(frame, "slot", slotOpts(opts))
    entry.parts.inner, entry.parts.lit, entry.parts.dim = edges(frame), solid(frame, "BORDER", 1, "border"), solid(frame, "BORDER", 1, "border")
    entry.paint = paintSlot
  end
  repaint(frame, entry)
  return frame
end

-- Sets a slot's state ("hover", "pressed", or nil for neither) and repaints its accent edge.
function T.SlotState(frame, state)
  local entry = painted[frame]
  entry.opts.state = state
  repaint(frame, entry)
end

-- A clickable slot's accent edge follows the mouse: brighter while it is over the slot, darker while it is held.
function T.SlotStates(slot)
  slot:HookScript("OnEnter", ns.Guard("hook OnEnter", function(self) T.SlotState(self, "hover") end))
  slot:HookScript("OnLeave", ns.Guard("hook OnLeave", function(self) T.SlotState(self, nil) end))
  slot:HookScript("OnMouseDown", ns.Guard("hook OnMouseDown", function(self) T.SlotState(self, "pressed") end))
  slot:HookScript("OnMouseUp", ns.Guard("hook OnMouseUp", function(self) T.SlotState(self, self:IsMouseOver() and "hover" or nil) end))
end

-- Window controls (close, maximize, minimize), the same in every window (units): how big the
-- square tile behind the glyph is while the mouse is over it, and the glyph (drawn on a 20-unit
-- grid, one pixel each, its mark in the middle 9); a control with no size yet takes the tile's.
-- And where they sit: a close button's middle `inset` in from its panel's top-right corner on
-- both axes (its tile with 14 of air to the panel's edge, in line with the window's title), the
-- maximize/minimize box `step` left of it.
T.CONTROL = { tile = 20, glyph = 20, inset = 24, step = 28 }
-- How tall controls are (units): an inline control (a dropdown, an input, a segment group, a switch's
-- track) and a standalone button; a list or options row is T.ROW.height.
T.CONTROL_H, T.BUTTON_H = 20, 26
-- The spacing scale (units), the only spacing numbers for new and restyled layouts: pad is the inset of a
-- floating window's or dialog's contents; col the gutter between columns and a card's inset inside a
-- window; gap a HUD card's inset and the gap between controls; tight the gap between cells; section the
-- gap between one section and the next.
T.SPACE = { tight = 4, gap = 8, col = 12, pad = 16, section = 24 }
-- A search box's magnifier: its size, and how far the text starts from the box's left edge (a gap either side).
T.SEARCH_ICON = 12
T.SEARCH_INSET = T.SPACE.gap * 2 + T.SEARCH_ICON
-- Panel opacity by tier: opaque for the options window, the quest log and a skinned game window; dialog
-- for a dialog, setup, What's new and anything with an edit box; overlay for tooltips and cards (the panel
-- token's own alpha); alert for an alert; calm for the Calm HUD's dimmed parts out of combat; found for
-- the accent wash on the options row a search, a What's new link or the keyboard marks.
T.ALPHA = { opaque = 1, dialog = 0.98, overlay = 0.94, alert = 0.92, calm = 0.35, found = 0.18, unavailable = 0.4 }
-- A list row (W.Row, T.Row): how tall (units).
T.ROW = { height = 28 }
-- The chat background (Modules/Chat.lua, the panel's fill): the strengths the Chat background
-- strength setting offers, as the fill's opacity.
T.CHAT_BACKDROP = { levels = { { 0.55, ns.L["Light"] }, { 0.75, ns.L["Medium"] }, { 0.9, ns.L["Dark"] } } }
-- The scrim behind chat with the background off (Modules/Chat.lua): a panel-coloured band at the
-- Light strength, clear to full over `left` units at the left edge, full across the middle, full to
-- clear over `right` units at the right (the glass chat look: solid behind the lines, soft at their ends).
T.CHAT_SCRIM = { left = 12, right = 96, alpha = T.CHAT_BACKDROP.levels[1][1] }
-- Chat text (Modules/Chat.lua CH.FontWindow): the air between lines (units), on top of the font's own.
T.CHAT_TEXT = { spacing = 2 }
-- The chat edit box (Modules/Chat.lua skinEditBox): its alpha at rest (the game's own, which
-- ChatFrameEditBoxMixin:Deactivate sets), and how long it takes to come to full when it gains the
-- typing and to drop back when it loses it (seconds; docs/THEME.md, Fades and flashes).
T.CHAT_EDIT = { rest = 0.35, focusIn = 0.2, focusOut = 0.05 }
-- The chat tab bar while Hide the tab bar until the mouse is over the chat is on (Modules/Chat.lua):
-- how long it takes to come in when the mouse arrives, how long the mouse has to be away before it
-- goes, and how long it takes to go (seconds; docs/THEME.md, Fades and flashes).
T.CHAT_BAR_HOVER = { showIn = 0.1, hideAfter = 4, hideOver = 0.6 }
-- How long a chat line takes to fade out once its time on screen is up (seconds; the Chat text fades
-- choice in Modules/Chat.lua sets the time; docs/THEME.md, Fades and flashes).
T.CHAT_LINE_FADE = 0.6
-- The chat tabs' alpha floor: the game fades an unselected docked tab to 0.2 with the mouse away
-- (CHAT_FRAME_TAB_NORMAL_NOMOUSE_ALPHA), which is too faint on a bar that is itself visible at rest;
-- Modules/Chat.lua floors the game's six tab alphas here while Keep chat tabs visible is off, so the
-- game's own ladder (and its fade) still drives the state. Hover lifts a tab to the game's 1.
T.CHAT_TAB_FLOOR = 0.6
-- A chat bubble's panel (Modules/ChatBubbles.lua): the opacity of the flat panel behind the words over
-- a head (the overlay alpha, kept on its own so bubbles can diverge from tooltips).
T.CHAT_BUBBLE = { alpha = 0.94 }
-- The chat panel's soft shadow (units) while Soft shadows under frames is on: smaller than a window's
-- (SHADOW_SIZE), as an action button's is, so the panel sits on the world without a halo.
T.CHAT_SHADOW = 6
-- The one selected look (docs/THEME.md, "Materials and states"): a `fill` pill (a lighter fill, not an accent wash, at
-- the controls' radius) set `pad` units in from the row's sides under the text, with an accent rail `rail` screen
-- pixels wide down its left edge, `railInset` units short of the row's top and bottom (the style guide's nav item).
T.SELECT = { rail = 2, railUnits = 1.5, fill = "controlHover", pad = T.SPACE.tight, railInset = T.SPACE.tight }
-- The one scroll bar (the options window, ns.ScrollView, the dropdown menu, the auction tables and T.ScrollBar): a
-- recessed track (a tall capsule `track` units wide in `fill` with a `line` outline, the style guide's soft edge) down the
-- thumb's whole travel, and inside it the thumb, a tall `text2` capsule `thumb` units wide (a `gutter` of track showing
-- round it) at the rest alpha, and at the lit alpha while the mouse is over it or it is dragged; no arrows.
T.SCROLL = { track = 8, thumb = 4, gutter = 2, rest = 0.5, lit = 1, fill = "meterTrack", line = "softEdge" }
-- The window controls' look (the ghost tile, docs/design/UI-COHERENCE.md 12a): nothing behind the glyph at rest;
-- under the mouse a rounded tile (fill and one-pixel line) in `hover`, held down in `press` with the glyph one
-- pixel lower. The glyph's colour at rest, lit, and lit on close (the state vermilion: only its mark is coloured).
T.CONTROL_TILES = { hover = { tile = "raisedHover", line = "borderHi" }, press = { tile = "inset", line = "divider" },
  glyph = { rest = "text2", lit = "text", close = "bad" } }

-- Shows a window control's rounded tile in its state's fill and line (pressed over lit), or hides it at rest.
local function paintControlTile(p, entry)
  local look = entry.pressed and T.CONTROL_TILES.press or entry.lit and T.CONTROL_TILES.hover
  for _, key in ipairs({ "tile", "line" }) do
    p[key]:SetShown(look and true or false)
    if look then T.Tint(p[key], look[key]) end
  end
end

-- Paints a window control: its tile for the state, and its glyph (a plate has none) in its state's colour,
-- dropped one pixel while pressed.
local function paintControl(entry, button)
  local p, colors = entry.parts, T.CONTROL_TILES.glyph
  paintControlTile(p, entry)
  if not p.glyph then return end
  local color = colors.lit
  if not entry.lit then color = colors.rest elseif entry.opts.tile == "close" then color = colors.close end
  T.Tint(p.glyph, color)
  p.glyph:SetPoint("CENTER", button, "CENTER", 0, entry.pressed and -T.Pixel(button) or 0)
end

-- A texture centered on a button: the path at the size (an even number of screen pixels,
-- so it stays on whole pixels in an even button), on the layer.
local function centered(button, layer, path, size)
  local t = T.Snap(button:CreateTexture(nil, layer))
  t:SetTexture(path)
  T.PixelSize(t, size, size, true)
  t:SetPoint("CENTER")
  return t
end

-- A window control's parts (made once), centered on the button: the rounded tile's fill and line, under
-- the glyph (a plate, which keeps the button's own icon, gets no glyph).
local function controlParts(button, icon)
  local size = T.CONTROL.tile
  local p = { tile = centered(button, "BACKGROUND", T.Texture("ControlTile"), size), line = centered(button, "BORDER", T.Texture("ControlTileLine"), size) }
  p.glyph = icon and centered(button, "OVERLAY", T.Icon(icon), T.CONTROL.glyph) or nil
  return p
end

-- Lights a window control while the mouse is over it and sinks it while held; a control the game hides
-- under the mouse (minimize swaps itself for maximize) gets no OnLeave or OnMouseUp, so hiding puts it back too.
local function watchControl(button, entry)
  button:HookScript("OnEnter", ns.Guard("window control", function() entry.lit = true repaint(button, entry) end))
  button:HookScript("OnLeave", ns.Guard("window control", function() entry.lit = false repaint(button, entry) end))
  button:HookScript("OnMouseDown", ns.Guard("window control", function() entry.pressed = true repaint(button, entry) end))
  button:HookScript("OnMouseUp", ns.Guard("window control", function() entry.pressed = false repaint(button, entry) end))
  button:HookScript("OnHide", ns.Guard("window control", function() entry.lit, entry.pressed = false, false repaint(button, entry) end))
end

-- Makes a window control's entry (once): its parts and hooks, kind "control" or "plate".
local function controlEntry(button, kind, icon, opts)
  local entry = { kind = kind, opts = opts or {}, parts = controlParts(button, icon), paint = paintControl }
  painted[button] = entry
  watchControl(button, entry)
  return entry
end

-- Sizes a window control to the tile. A protected button is sized once the fight is over (SetSize on it
-- is blocked in combat); any other is sized at once.
function T.SizeControl(button)
  -- Does the sizing, now or later.
  local function size() T.PixelSize(button, T.CONTROL.tile, T.CONTROL.tile, true) end
  if button:IsProtected() then ns.OutOfCombat(size, button) else size() end
end

-- A window control drawn with one of the theme's icons (CloseMark, Maximize, Minimize): its template
-- art faded, the glyph quiet in text2 with nothing behind it until the mouse is over it (T.CONTROL_TILES;
-- opts.tile "close" turns close's mark vermilion). Sized to the tile when it has no size yet; a button whose
-- width the client hides (one of the game's, on the chat window) keeps the size the game gave it. Safe to run again.
function T.WindowControl(button, icon, opts)
  local entry = painted[button]
  if not entry then
    T.FadeRegions(button)
    entry = controlEntry(button, "control", icon, opts)
    local width = button:GetWidth()
    if not ns.IsSecret(width) and (width or 0) < 1 then T.SizeControl(button) end
  end
  repaint(button, entry)
  return button
end

-- A window control's glyph (the texture T.WindowControl drew), to turn or flip it; nil for a button that is not one.
function T.ControlGlyph(button)
  local entry = painted[button]
  return entry and entry.kind == "control" and entry.parts.glyph or nil
end

-- Gives a button of a window's control row that keeps its own icon (the group finder's gear) a window
-- control's tile and states, with no glyph, so the row reads as one set of buttons. Safe to run again.
function T.ControlPlate(button)
  local entry = painted[button] or controlEntry(button, "plate")
  repaint(button, entry)
  return button
end

-- A close button as a window control: a plain cross, vermilion under the mouse.
function T.CloseButton(button)
  return T.WindowControl(button, "CloseMark", { tile = "close" })
end

-- Puts a close button T.CONTROL.inset in from a panel's top-right corner on both axes: the corner the
-- eye sees, so a panel drawn out past its frame (T.Padding) counts its padding. drop (optional) is how far
-- down the middle goes instead, for a window whose title sits higher than the others'. pad (optional) is how far
-- the panel reaches out past `panel` when it is painted on another frame filling it (a game window's backdrop), else
-- T.Padding(panel). Returns the button.
function T.PlaceClose(close, panel, drop, pad)
  pad = pad or T.Padding(panel)
  local inset = T.PixelRound(panel, T.CONTROL.inset - pad)
  local down = drop and T.PixelRound(panel, drop - pad) or inset
  close:ClearAllPoints()
  close:SetPoint("CENTER", panel, "TOPRIGHT", -inset, -down)
  return close
end

-- Game frame primitives (docs/design/RESKIN.md 3.3) -----------------------------------------

-- A check box's look (docs/design/DESIGN-PRINCIPLES.md 2.6): the box's size (units; an even count of
-- screen pixels, so its centre lands on the button's), its mark (the Check glyph) size and colour, the
-- box's border colour while the mouse is over it, and the fill the box shows while checked (none: the
-- box stays `inset` and only the mark carries the accent, so many-of-many stays light). [DECIDE] 6.8
-- there asks whether it becomes an `accent`-filled box with a `void` mark: fill = "accent", markColor = "void".
-- partialColor: the mark while a check stands for only some of what it covers (T.CheckPartial).
-- An input's edge (an edit box, a check box, a radio): borderHi at rest, about 2:1 on any surface in every look, where the
-- soft edge all but vanished on a card (1.00:1); a button keeps the soft edge, its label and chevron say what it is.
-- Under the mouse a toggle's edge goes to text2. (Style guide review, finding 1.)
T.INPUT = { rest = "borderHi" }
T.CHECK = { size = 16, mark = 12, markColor = "accentText", partialColor = "text2", hover = "text2", fill = nil }
-- A slider's look, read by the options window's pill slider (and by the game's own sliders once they are skinned): the track's height and its
-- colour with its outline, the fill under the thumb (`borderHi`, a quiet grey, so a page of sliders is not a row
-- of brass bars: [DECIDE] 5a, Cliff 2026-10-17), the thumb's size and colour, the thumb's colour while the slider
-- is locked or disabled, and the shade under the thumb's lit edge.
T.SLIDER = { height = 8, thumb = 12, track = "inset", line = "borderHi", fill = "borderHi", thumbColor = "white",
  thumbOff = "disabled", shade = "shade", tick = "muted" }
-- ---- Capsule kit (Phase 8.1): the one pill shape ----
-- The three slices of the Pill textures (a round left end, a flat middle, a round right end), so a capsule
-- stretches to any width and keeps its ends round.
local CAPSULE_CUTS = { { 0, 0.25 }, { 0.25, 0.75 }, { 0.75, 1 } }

-- A capsule's three parts of Media/Textures/<name> (Pill, PillLine, SliderLine) on frame, in one theme
-- color, not yet placed. Returns the parts left to right.
function T.CapsuleArt(frame, layer, name, color)
  local parts = {}
  for i, cut in ipairs(CAPSULE_CUTS) do
    parts[i] = frame:CreateTexture(nil, layer)
    parts[i]:SetTexture(T.Texture(name))
    parts[i]:SetTexCoord(cut[1], cut[2], 0, 1)
    T.Tint(parts[i], color)
  end
  return parts
end

-- Lays a capsule's parts across frame: each round end half the capsule's height wide, the middle between them.
function T.PlaceCapsule(parts, frame, height)
  local cap = height / 2
  parts[1]:SetPoint("TOPLEFT", frame)
  parts[1]:SetPoint("BOTTOMLEFT", frame)
  parts[1]:SetWidth(cap)
  parts[2]:SetPoint("TOPLEFT", frame, "TOPLEFT", cap, 0)
  parts[2]:SetPoint("BOTTOMRIGHT", frame, "BOTTOMRIGHT", -cap, 0)
  parts[3]:SetPoint("TOPRIGHT", frame)
  parts[3]:SetPoint("BOTTOMRIGHT", frame)
  parts[3]:SetWidth(cap)
end

-- A tall capsule's three parts of Media/Textures/<name> on frame, the art turned upright (its left end on top: the
-- eight corners SetTexCoord takes, upper left, lower left, upper right, lower right), in one theme color, not yet
-- placed. Returns the parts top to bottom.
function T.TallCapsuleArt(frame, layer, name, color)
  local parts = T.CapsuleArt(frame, layer, name, color)
  for i, cut in ipairs(CAPSULE_CUTS) do parts[i]:SetTexCoord(cut[1], 0, cut[2], 0, cut[1], 1, cut[2], 1) end
  return parts
end

-- Lays a tall capsule `width` wide down frame, `inset` (0 when not given) in from each edge: each round end half
-- its width tall, the middle between them.
function T.PlaceTallCapsule(parts, frame, width, inset)
  local i, cap = inset or 0, width / 2
  parts[1]:SetPoint("TOPLEFT", frame, "TOPLEFT", i, -i)
  parts[1]:SetPoint("TOPRIGHT", frame, "TOPRIGHT", -i, -i)
  parts[1]:SetHeight(cap)
  parts[2]:SetPoint("TOPLEFT", frame, "TOPLEFT", i, -i - cap)
  parts[2]:SetPoint("BOTTOMRIGHT", frame, "BOTTOMRIGHT", -i, i + cap)
  parts[3]:SetPoint("BOTTOMLEFT", frame, "BOTTOMLEFT", i, i)
  parts[3]:SetPoint("BOTTOMRIGHT", frame, "BOTTOMRIGHT", -i, i)
  parts[3]:SetHeight(cap)
end

-- A frame of a scroll bar's own (track or thumb) on parent, `above` levels over it and T.SCROLL.track wide; given
-- along (a frame or region), it runs along's length, centred on it.
local function scrollPart(parent, above, along)
  local part = CreateFrame("Frame", nil, parent)
  part:SetFrameLevel((ns.PlainNumber(parent:GetFrameLevel()) or 0) + above)
  part:SetWidth(T.SCROLL.track)
  if along then part:SetPoint("TOP", along, "TOP") part:SetPoint("BOTTOM", along, "BOTTOM") end
  return part
end

-- A scroll bar's track (T.SCROLL): a recessed tall capsule in the track fill with its soft outline, on a frame of its
-- own at parent's level (so under the thumb and anything parent holds), its width set. Given along it runs along's
-- length, centred on it; else the caller anchors its top and bottom to the thumb's travel. Returns the frame.
---@param parent table
---@param along table|nil
---@return table track
function T.ScrollTrack(parent, along)
  local track = scrollPart(parent, 0, along)
  T.PlaceTallCapsule(T.TallCapsuleArt(track, "BACKGROUND", "Pill", T.SCROLL.fill), track, T.SCROLL.track)
  T.PlaceTallCapsule(T.TallCapsuleArt(track, "BORDER", "PillLine", T.SCROLL.line), track, T.SCROLL.track)
  return track
end

-- A scroll bar's thumb (T.SCROLL): a frame as wide as the track, one level over parent, holding a tall text2 capsule
-- T.SCROLL.thumb wide set the gutter in from every edge, at the rest alpha. Given along it runs along's length,
-- centred on it; else the caller sizes and places it along the travel (as the track: the capsule keeps its gutter at
-- both ends). The caller lights it with SetAlpha.
---@param parent table
---@param along table|nil
---@return table thumb
function T.ScrollThumb(parent, along)
  local thumb = scrollPart(parent, 1, along)
  T.PlaceTallCapsule(T.TallCapsuleArt(thumb, "ARTWORK", "Pill", "text2"), thumb, T.SCROLL.thumb, T.SCROLL.gutter)
  thumb:SetAlpha(T.SCROLL.rest)
  return thumb
end

-- A capsule of `height` across frame: its fill in the color `tier` (a theme token, "inset" for a track) and a
-- 1 px outline over it. opts.layer is the fill's layer (BORDER); opts.line the outline's color (borderHi, or
-- false for none) and opts.edge its texture (PillLine; SliderLine is the thicker one for an 8 px track).
-- Returns { fill = parts, line = parts or nil }, for a caller that retints them with the theme.
function T.Capsule(frame, height, tier, opts)
  opts = opts or {}
  local capsule = { fill = T.CapsuleArt(frame, opts.layer or "BORDER", "Pill", tier) }
  T.PlaceCapsule(capsule.fill, frame, height)
  if opts.line ~= false then
    capsule.line = T.CapsuleArt(frame, "OVERLAY", opts.edge or "PillLine", opts.line or "borderHi")
    T.PlaceCapsule(capsule.line, frame, height)
  end
  return capsule
end

-- Window meters (the style guide): progress inside a window drawn as a slim capsule, calmer than the HUD's bars (which
-- keep T.StyleBar and the Bar texture setting). bar -> its track parts and its two end masks (weak).
T.meters = setmetatable({}, { __mode = "k" })

-- Sizes a window meter's track and round ends to its height now: each end half its height wide.
---@param bar table a status bar made a meter by T.Meter
function T.PlaceMeter(bar)
  local m, h = T.meters[bar], bar:GetHeight()
  if not m or h <= 0 then return end
  T.PlaceCapsule(m.track, bar, h)
  m.left:SetWidth(h / 2)
  m.right:SetWidth(h / 2)
end

-- One round end of a window meter, on its side ("LEFT" or "RIGHT"): a mask on the bar's fill, clamped to white past
-- its edges so only the end is cut (the fill rounds at the right only once it reaches it).
function T.MeterCap(bar, fill, side)
  local m = bar:CreateMaskTexture()
  m:SetTexture(T.Texture(side == "LEFT" and "MeterCapLeft" or "MeterCapRight"), "CLAMPTOWHITE", "CLAMPTOWHITE")
  m:SetPoint("TOP" .. side, bar, "TOP" .. side)
  m:SetPoint("BOTTOM" .. side, bar, "BOTTOM" .. side)
  fill:AddMaskTexture(m)
  return m
end

-- A status bar as a window meter: a flat fill (the caller colours it, T.BarColor) with round ends, on a capsule track
-- in the meterTrack tint, with no border and no gloss; it follows the bar's height. Safe to run again. Returns bar.
---@param bar table a StatusBar
---@return table bar
function T.Meter(bar)
  bar:SetStatusBarTexture(T.WHITE)
  local fill = T.Snap(bar:GetStatusBarTexture(), "bar")
  if T.meters[bar] then return bar end
  local track = T.CapsuleArt(bar, "BACKGROUND", "Pill", "meterTrack")
  T.meters[bar] = { track = track, left = T.MeterCap(bar, fill, "LEFT"), right = T.MeterCap(bar, fill, "RIGHT") }
  bar:HookScript("OnSizeChanged", ns.Guard("meter size", T.PlaceMeter))
  T.PlaceMeter(bar)
  return bar
end

-- Check button and radio painting: only checkOf and hookShown are used outside this block.
local checkOf, hookShown
do
-- Each themed check button's parts (weak): { box = the inset panel, fill = its checked fill, mark = the glyph }.
checkOf = setmetatable({}, { __mode = "k" })
T.forgetters[#T.forgetters + 1] = function(r) checkOf[r] = nil end

-- A check button's themed parts, { box, fill, mark }, or nil for one T.CheckBox never painted.
function T.CheckParts(button) return checkOf[button] end

-- Whether a check button (or radio) is checked: the game's mark shown, for a plain frame whose mark the
-- game shows and hides (T.CheckBox's `mark`), else its checked state. Both are the game's, so a value the client
-- hides counts as no and is never compared (ns.IsTrue).
local function isChecked(button, c)
  if c.source then return ns.IsTrue(c.source:IsShown()) end
  return type(button.GetChecked) == "function" and ns.IsTrue(button:GetChecked())
end

-- The mark of a check box or radio for its state: shown while checked, in the disabled tier while
-- disabled. A disabled one loses its hover here (it gets no OnLeave, so the hover ends at once).
local function paintBoxMark(box, on, off, markToken)
  box.hover = box.hover and not off
  box.mark:SetShown(on)
  T.Tint(box.mark, off and "disabled" or markToken)
end

-- Paints a check button for its state: the mark (and the fill, when T.CHECK names one) shown while it
-- is checked, in their colours, the hover border while the mouse is over it, or the disabled tier while
-- the button is disabled (its label too, and no hover border).
local function paintCheck(button, c)
  local on, off = isChecked(button, c), not isEnabled(button)
  paintBoxMark(c, on, off, c.partial and T.CHECK.partialColor or T.CHECK.markColor)
  c.fill:SetShown(on and T.CHECK.fill ~= nil)
  T.Tint(c.fill, off and "disabled" or T.CHECK.fill or "inset")
  T.SetBorder(c.box, c.hover and not off and T.CHECK.hover or nil)
  T.DisabledLook(button, off)
end

-- Makes a check button's parts, centred on it: the box (an inset panel, T.CHECK.size), the fill it
-- shows checked, the press overlay above the fill and under the border (T.PressButton, as a button's: a T.FillParts
-- fill, so it follows the box's arcs; `row`: the label stays put) and the mark. The checked fill stays one plain
-- texture: T.CHECK.fill names none, so it is never shown; make it a T.FillParts fill once a fill is named.
local function checkParts(button)
  local box = T.Panel(CreateFrame("Frame", nil, button), { inset = true, noSheen = true, control = true, input = true })
  T.PixelSize(box, T.CHECK.size, T.CHECK.size, true)
  box:SetPoint("CENTER")
  local fill, press = solid(box, "BACKGROUND", 1, "fill"), T.FillParts(box, "BACKGROUND", 2, T.PRESS.token, T.PRESS.alpha)
  fill:SetAllPoints()
  T.ShowFill(press, false)
  pressOf[button] = { overlay = press.bg, fill = press, keepsLabel = true } -- keepsLabel: the shade only, the label stays put
  return { box = box, fill = fill, mark = centered(box, "OVERLAY", T.Icon("Check"), T.CHECK.mark), paint = paintCheck }
end

-- Repaints a check button or radio after the game changes its state.
local function repaintCheck(button)
  local c = checkOf[button]
  if c then c.paint(button, c) end
end

-- Marks a themed check button as standing for only some of what it covers (the game's mixed look: a grey check),
-- or as whole again, and repaints it. A button T.CheckBox never painted is left alone.
function T.CheckPartial(button, partial)
  local c = checkOf[button]
  if not c then return end
  c.partial = partial == true
  c.paint(button, c)
end

-- Notes whether the mouse is over a check button or radio, then repaints it.
local function hoverCheck(button, over)
  checkOf[button].hover = over
  repaintCheck(button)
end

-- Runs fn (guarded as `where`) after each of a region's show calls (Show, Hide, SetShown), as the game makes them.
function hookShown(region, where, fn)
  if type(hooksecurefunc) ~= "function" then return end
  for _, method in ipairs({ "Show", "Hide", "SetShown" }) do hooksecurefunc(region, method, ns.Guard(where, fn)) end
end

-- Follows the game's state: SetChecked (its own calls), a click (the client flips the state before
-- OnClick runs), enabling and disabling (pcall: a widget without those scripts can't have them hooked).
local function watchState(button)
  local onState = ns.Guard("check state", repaintCheck)
  for _, script in ipairs({ "OnClick", "OnEnable", "OnDisable" }) do pcall(button.HookScript, button, script, onState) end
  if type(button.SetChecked) == "function" and type(hooksecurefunc) == "function" then
    hooksecurefunc(button, "SetChecked", ns.Guard("hook SetChecked", repaintCheck))
  end
end

-- Has a plain frame's box follow the mark the game shows while it is checked (`mark`), from now on.
local function watchMark(button, c, mark)
  c.source = mark
  hookShown(mark, "check mark", function() repaintCheck(button) end)
end

-- Follows the mouse: the press look while held, the hover look while over it; a hide clears both.
local function watchCheck(button)
  watchState(button)
  button:HookScript("OnMouseDown", ns.Guard("check press", function(b) T.PressButton(b, true) end))
  button:HookScript("OnMouseUp", ns.Guard("check press", function(b) T.PressButton(b, false) end))
  button:HookScript("OnHide", ns.Guard("check press", function(b) T.PressButton(b, false) hoverCheck(b, false) end))
  button:HookScript("OnEnter", ns.Guard("check hover", function(b) hoverCheck(b, true) end))
  button:HookScript("OnLeave", ns.Guard("check hover", function(b) hoverCheck(b, false) end))
end

-- A check button's or radio's painted parts, made on first use by buildParts, then watched for the game's state.
local function boxFor(button, buildParts)
  local box = checkOf[button]
  if not box then
    box = buildParts(button)
    checkOf[button] = box
    watchCheck(button)
  end
  return box
end

-- One of the game's check buttons (UICheckButtonTemplate and kin) in the theme (DESIGN-PRINCIPLES
-- 2.6): its art faded (its label kept), a T.CHECK.size inset box centred on it with the Check glyph in
-- accentText while checked, a borderHi border (text2 under the mouse), a shade while pressed, the disabled tier
-- while disabled. Follows the game's SetChecked and clicks. opts.mark: the texture a plain frame shows
-- while checked (QuestLogTrackCheckboxTemplate's CheckMark), which the box then follows. Safe to run again.
function T.CheckBox(button, opts)
  local c = boxFor(button, checkParts)
  if opts and opts.mark and not c.source then watchMark(button, c, opts.mark) end
  T.FadeRegions(button)
  c.paint(button, c)
  return button
end

-- A radio button's look (choose one of several, DESIGN-PRINCIPLES 2.6): the ring's size (an even
-- count of screen pixels), how thick its edge is, the dot's size and colour, the ring's colour under
-- the mouse. The dot is accentText like the check box's mark, so a dark ring with a brass dot pairs
-- with the dark box with a brass check.
T.RADIO = { size = 16, ring = 1, dot = 6, dotColor = "accentText", hover = "text2" }

-- A disc of Media/Textures/Knob centred on frame, size units across (even pixels), on a layer, in a colour.
local function disc(frame, layer, size, color)
  return T.Tint(centered(frame, layer, T.Texture("Knob"), size), color)
end

-- Paints a radio for its state: the dot while checked, the ring text2 under the mouse (else the input edge), the
-- disabled tier while disabled (its label too).
local function paintRadio(button, r)
  local on, off = isChecked(button, r), not isEnabled(button)
  paintBoxMark(r, on, off, T.RADIO.dotColor)
  T.Tint(r.ring, r.hover and not off and T.RADIO.hover or T.INPUT.rest)
  T.Tint(r.well, "inset")
  T.DisabledLook(button, off)
end

-- Makes a radio's parts on a frame centred on it: the ring (an `edge` disc), the well inside it (an
-- `inset` disc one edge narrower each side), the press shade over the well and the dot.
local function radioParts(button)
  local holder = T.PixelSize(CreateFrame("Frame", nil, button), T.RADIO.size, T.RADIO.size, true)
  holder:SetPoint("CENTER")
  local inner = T.RADIO.size - 2 * T.RADIO.ring
  local press = T.Tint(centered(holder, "ARTWORK", T.Texture("Knob"), inner), T.PRESS.token, T.PRESS.alpha)
  press:Hide()
  pressOf[button] = { overlay = press, keepsLabel = true }
  local r = { holder = holder, ring = disc(holder, "BACKGROUND", T.RADIO.size, "edge"), well = disc(holder, "BORDER", inner, "inset") }
  r.mark, r.paint = disc(holder, "OVERLAY", T.RADIO.dot, T.RADIO.dotColor), paintRadio
  return r
end

-- One of the game's radio buttons (UIRadioButtonTemplate) in the theme: its art faded (its label
-- kept), a T.RADIO.size borderHi ring centred on it with an accentText dot while checked, a text2 ring
-- under the mouse, a shade while pressed, the disabled tier while disabled. Follows the game's
-- SetChecked and clicks like T.CheckBox. Safe to run again.
function T.Radio(button)
  local r = boxFor(button, radioParts)
  T.FadeRegions(button)
  r.paint(button, r)
  return button
end
end

-- A divider's look: one screen pixel of this colour, over the game's faded divider art.
T.DIVIDER = { color = "divider" }
-- Each themed divider (a texture or a frame) -> { holder = the frame its line is on, line }. Weak.
local dividerOf = setmetatable({}, { __mode = "k" })
T.forgetters[#T.forgetters + 1] = function(r)
  local d = dividerOf[r]
  if d then tinted[d.line] = nil end
  dividerOf[r] = nil
end

-- A themed divider's parts, { holder, line }, or nil for one T.Divider never painted.
function T.DividerParts(region) return dividerOf[region] end

-- Whether a region is a texture (else a frame).
local function isTexture(region)
  return type(region.GetObjectType) == "function" and region:GetObjectType() == "Texture"
end

-- Sizes a divider's line to one screen pixel thick at its scale now (again after a scale change); one whose region
-- the client has closed to addons is forgotten (T.Closed).
local function sizeDivider(region, d)
  if T.Closed(region) then dividerOf[region] = nil return end
  if d.vertical then d.line:SetWidth(T.Pixel(d.holder)) else d.line:SetHeight(T.Pixel(d.holder)) end
end

-- Sizes every divider's line again (T.OnScale, after a UI scale or screen change), each on its own.
local function sizeDividers()
  T.EachTried("divider pixel", dividerOf, sizeDivider)
end
T.OnScale(sizeDividers)

-- Makes a divider's line: on its own frame laid over the divider (so fading the game frame's art never
-- fades it), one screen pixel thick, along its top edge (its left edge when vertical), so it sits on
-- whole pixels as the divider does, where a line through an even-height middle would straddle two.
local function dividerLine(region, host, vertical)
  local holder = CreateFrame("Frame", nil, host)
  holder:SetAllPoints(region)
  local d = { holder = holder, line = solid(holder, "ARTWORK", nil, "divider"), vertical = vertical }
  d.line:SetPoint("TOPLEFT")
  d.line:SetPoint(vertical and "BOTTOMLEFT" or "TOPRIGHT")
  sizeDivider(region, d)
  return d
end

-- Shows a texture divider's line while the game shows the texture. The texture's shown state is the game's: one the
-- client hides is never handed to SetShown (from addon code that raises) or compared, and the line stays as it is.
local function followDivider(region)
  local d, shown = dividerOf[region], region:IsShown()
  if d and not ns.IsSecret(shown) then d.holder:SetShown(shown == true) end
end

-- One of the game's dividers (a texture, or a frame of divider art: Options_HorizontalDivider, the
-- mail window's bar, the quest log's separator) as one pixel of `divider` along it, the game's art
-- faded. opts.vertical (read on the first call): the line runs down it. opts.host (read on the first call): the
-- frame a texture's line is drawn on instead of the texture's parent (the backdrop of a game frame that lays itself
-- out from its children). A texture's line follows the game showing and hiding it. Safe to run again.
function T.Divider(region, opts)
  local tex = isTexture(region)
  if not dividerOf[region] then
    local host = tex and (opts and opts.host or region:GetParent()) or region
    dividerOf[region] = dividerLine(region, host, opts and opts.vertical)
    if tex then hookShown(region, "divider shown", followDivider) end
  end
  if tex then region:SetAlpha(0) else T.FadeRegions(region) end
  T.Tint(dividerOf[region].line, T.DIVIDER.color)
  followDivider(region)
  return region
end

-- An arrow button's look: the glyph's size and colour at rest and under the mouse.
T.ARROW = { glyph = 10, color = "text2", hover = "text" }
-- Each direction: the theme icon it turns, and the texture coordinates that turn it (left, right, top, bottom).
local ARROW_TURN = {
  down = { icon = "Down", left = 0, right = 1, top = 0, bottom = 1 }, up = { icon = "Down", left = 0, right = 1, top = 1, bottom = 0 },
  right = { icon = "Right", left = 0, right = 1, top = 0, bottom = 1 }, left = { icon = "Right", left = 1, right = 0, top = 0, bottom = 1 },
}
-- Each themed arrow button -> { glyph, hover }. Weak.
local arrowOf = setmetatable({}, { __mode = "k" })
T.forgetters[#T.forgetters + 1] = function(r) arrowOf[r] = nil end

-- A themed arrow button's parts, { glyph, hover }, or nil for one T.ArrowButton never painted.
function T.ArrowParts(button) return arrowOf[button] end

-- Paints an arrow's glyph: disabled, under the mouse, or at rest.
local function paintArrow(button)
  local a, off = arrowOf[button], not isEnabled(button)
  a.hover = a.hover and not off -- a disabled button gets no OnLeave, so its hover ends here
  T.Tint(a.glyph, off and "disabled" or a.hover and T.ARROW.hover or T.ARROW.color)
end

-- Notes whether the mouse is over an arrow button, then repaints it.
local function hoverArrow(button, over)
  arrowOf[button].hover = over
  paintArrow(button)
end

-- Makes an arrow button's glyph, on its own frame over the button (so fading the button's art never
-- fades it), remembers whether it is flat, and follows the mouse (a hide ends the hover) and its state.
local function arrowParts(button, flat)
  local holder = CreateFrame("Frame", nil, button)
  holder:SetAllPoints()
  arrowOf[button] = { glyph = centered(holder, "OVERLAY", T.Icon("Down"), T.ARROW.glyph), flat = flat }
  for _, script in ipairs({ "OnEnable", "OnDisable" }) do pcall(button.HookScript, button, script, ns.Guard("arrow state", paintArrow)) end
  button:HookScript("OnEnter", ns.Guard("arrow hover", function(b) hoverArrow(b, true) end))
  button:HookScript("OnLeave", ns.Guard("arrow hover", function(b) hoverArrow(b, false) end))
  button:HookScript("OnHide", ns.Guard("arrow hover", function(b) hoverArrow(b, false) end))
end

-- One of the game's arrow buttons (paging, move up and down, steppers) in the theme: the theme's
-- arrow glyph pointing `direction` ("up", "down", "left", "right"; default down) in text2, text under
-- the mouse, the disabled tier while disabled; a flat button panel under it, or with opts.flat (read on
-- the first call) just the glyph, its art faded (for the small steppers beside a slider). Safe to run again.
function T.ArrowButton(button, direction, opts)
  local turn = ARROW_TURN[direction] or ARROW_TURN.down
  if not arrowOf[button] then arrowParts(button, opts and opts.flat) end
  if arrowOf[button].flat then T.FadeRegions(button) else T.Button(button) end
  arrowOf[button].glyph:SetTexture(T.Icon(turn.icon))
  arrowOf[button].glyph:SetTexCoord(turn.left, turn.right, turn.top, turn.bottom)
  paintArrow(button)
  return button
end

-- A game slider uses T.SLIDER (above), the pill slider's look, on the game's geometry: the fill runs from the
-- low end to the thumb in quiet `borderHi` (Cliff's 5a), so a page of sliders is not a row of brass bars.
-- (The game slider's helpers sit in a block of their own: the file is near Lua's limit of 200 locals.)
do
-- Each orientation: the corners at the start and end of the track, which side it runs between, the
-- setters for a part's length and thickness, and which way the fill's far corner sits from the thumb.
local SLIDER_AXES = {
  HORIZONTAL = { s1 = "TOPLEFT", s2 = "BOTTOMLEFT", e1 = "TOPRIGHT", e2 = "BOTTOMRIGHT", a = "LEFT", b = "RIGHT", len = "SetWidth", thick = "SetHeight", dx = 0, dy = -1 },
  VERTICAL = { s1 = "TOPLEFT", s2 = "TOPRIGHT", e1 = "BOTTOMLEFT", e2 = "BOTTOMRIGHT", a = "TOP", b = "BOTTOM", len = "SetHeight", thick = "SetWidth", dx = 1, dy = 0, turned = true },
}
-- Each themed slider -> its parts { bar, track, fill, line, knob, shade }. Weak.
local sliderOf = setmetatable({}, { __mode = "k" })
T.forgetters[#T.forgetters + 1] = function(r) sliderOf[r] = nil end

-- A themed game slider's parts, or nil for one T.Slider never painted.
function T.SliderParts(slider) return sliderOf[slider] end

-- One cut of Media/Textures/<name> on frame; on a vertical track turned a quarter, so it runs down.
local function pillCut(frame, layer, name, cut, axis)
  local t = frame:CreateTexture(nil, layer)
  t:SetTexture(T.Texture(name))
  if axis.turned then t:SetTexCoord(cut[1], 0, cut[2], 0, cut[1], 1, cut[2], 1) else t:SetTexCoord(cut[1], cut[2], 0, 1) end
  return t
end

-- The bar the slider's art is on: its own frame, T.SLIDER.height thick, across the slider's middle,
-- as long as the slider (the game's own size, untouched).
local function sliderBar(slider, axis)
  local bar = CreateFrame("Frame", nil, slider)
  bar:SetPoint(axis.a)
  bar:SetPoint(axis.b)
  bar[axis.thick](bar, T.PixelRound(bar, T.SLIDER.height, true))
  return bar
end

-- A pill of Media/Textures/<name> along the bar, on a layer: the round ends half the bar's thickness long.
local function sliderPill(bar, axis, layer, name)
  local parts, cap = {}, T.PixelRound(bar, T.SLIDER.height / 2)
  for i, cut in ipairs(CAPSULE_CUTS) do parts[i] = pillCut(bar, layer, name, cut, axis) end
  for i, corners in pairs({ [1] = { axis.s1, axis.s2 }, [3] = { axis.e1, axis.e2 } }) do
    parts[i]:SetPoint(corners[1], bar)
    parts[i]:SetPoint(corners[2], bar)
    parts[i][axis.len](parts[i], cap)
  end
  parts[2]:SetPoint(axis.s1, parts[1], axis.e1)
  parts[2]:SetPoint(axis.e2, parts[3], axis.s2)
  return parts
end

-- The fill: the pill's round start at the bar's start, and its middle from there to the game's thumb
-- (anchored to it, so the client moves the fill's end as it moves the thumb; the knob covers the end).
local function sliderFill(bar, axis, thumb)
  local cap, mid = pillCut(bar, "ARTWORK", "Pill", CAPSULE_CUTS[1], axis), pillCut(bar, "ARTWORK", "Pill", CAPSULE_CUTS[2], axis)
  local half = T.PixelRound(bar, T.SLIDER.height / 2)
  cap:SetPoint(axis.s1)
  cap:SetPoint(axis.s2)
  cap[axis.len](cap, half)
  mid:SetPoint(axis.s1, cap, axis.e1)
  mid:SetPoint(axis.e2, thumb, "CENTER", axis.dx * half, axis.dy * half)
  return { cap, mid }
end

-- The knob, its shade and its dark outline (PR #395's thumb), T.SLIDER.thumb across, stacked in that order
-- above the track's outline and centred on the game's (faded) thumb, so they move with it.
local function sliderKnob(bar, thumb)
  local knob, shade, line = bar:CreateTexture(nil, "OVERLAY", nil, 1), bar:CreateTexture(nil, "OVERLAY", nil, 2), bar:CreateTexture(nil, "OVERLAY", nil, 3)
  for t, name in pairs({ [knob] = "Knob", [shade] = "KnobShade", [line] = "KnobLine" }) do
    t:SetTexture(T.Texture(name))
    T.PixelSize(t, T.SLIDER.thumb, T.SLIDER.thumb, true)
    t:SetPoint("CENTER", thumb)
  end
  return knob, shade, line
end

-- Paints a slider: the track, outline and fill in their colours, the knob in the disabled tier while
-- the slider is disabled.
local function paintSlider(slider, s)
  local off = not isEnabled(slider)
  for part, color in pairs({ track = T.SLIDER.track, line = T.SLIDER.line, fill = T.SLIDER.fill }) do
    for _, t in ipairs(s[part]) do T.Tint(t, color) end
  end
  T.Tint(s.knob, off and T.SLIDER.thumbOff or T.SLIDER.thumbColor)
  T.Tint(s.shade, T.SLIDER.shade)
  T.Tint(s.knobLine, "edge")
end

-- Makes a slider's parts along its orientation: the bar with the track, the fill, the outline over
-- both and the knob; repaints them when the slider is enabled or disabled.
local function sliderParts(slider, thumb)
  local axis = SLIDER_AXES[type(slider.GetOrientation) == "function" and slider:GetOrientation()] or SLIDER_AXES.HORIZONTAL
  local bar = sliderBar(slider, axis)
  local s = { bar = bar, track = sliderPill(bar, axis, "BORDER", "Pill"), fill = sliderFill(bar, axis, thumb) }
  s.line = sliderPill(bar, axis, "OVERLAY", "SliderLine")
  s.knob, s.shade, s.knobLine = sliderKnob(bar, thumb)
  local onState = ns.Guard("slider state", function(f) paintSlider(f, sliderOf[f]) end)
  for _, script in ipairs({ "OnEnable", "OnDisable" }) do pcall(slider.HookScript, slider, script, onState) end
  return s
end

-- A slider's thumb texture (the client's, or the template's Thumb key), or nil.
local function thumbOf(slider)
  local thumb = type(slider.GetThumbTexture) == "function" and slider:GetThumbTexture() or slider.Thumb
  return type(thumb) == "table" and thumb or nil
end

local steppedHooked = setmetatable({}, { __mode = "k" })

-- The game's MinimalSliderWithSteppersMixin:SetEnabled sets the thumb's alpha back to 1 or .7
-- (MinimalSlider.lua ConfigureSlider), so the faded thumb is faded again after each call. Hooked once.
local function fadeAfterSetEnabled(frame)
  if steppedHooked[frame] or type(frame.SetEnabled) ~= "function" then return end
  steppedHooked[frame] = true
  hooksecurefunc(frame, "SetEnabled", ns.Guard("slider thumb", function(f) T.FadeRegions(f.Slider) end))
end

-- A MinimalSliderWithSteppers frame in the theme: its slider (T.Slider) and its Back and Forward
-- steppers as flat left and right arrows (T.ArrowButton). Safe to run again.
local function skinSteppers(frame)
  T.Slider(frame.Slider)
  fadeAfterSetEnabled(frame)
  if type(frame.Back) == "table" then T.ArrowButton(frame.Back, "left", { flat = true }) end
  if type(frame.Forward) == "table" then T.ArrowButton(frame.Forward, "right", { flat = true }) end
  return frame
end

-- One of the game's sliders in the theme, the pill slider's look on the game's own geometry (never
-- resized): its art faded (the thumb too, which the client keeps moving), an inset pill track with a
-- borderHi outline, a quiet fill from the low end to the thumb and a round white knob on the thumb; a
-- vertical slider (OpacityFrameSlider) runs down. A MinimalSliderWithSteppers frame (`.Slider`,
-- `.Back`, `.Forward`) gets its slider so and its steppers as flat arrows. A frame with no thumb is
-- left alone. Safe to run again.
function T.Slider(slider)
  if type(slider.Slider) == "table" then return skinSteppers(slider) end
  local thumb = thumbOf(slider)
  if not thumb then return slider end
  sliderOf[slider] = sliderOf[slider] or sliderParts(slider, thumb)
  T.FadeRegions(slider)
  paintSlider(slider, sliderOf[slider])
  return slider
end
end

-- The art the game's three tab templates draw (PanelTabButtonTemplate,
-- TabSystemButtonTemplate, LargeSideTabButtonTemplate), faded by T.Tab.
T.TAB_ART = {
  "Left", "Middle", "Right", "LeftActive", "MiddleActive", "RightActive", "LeftHighlight", "MiddleHighlight",
  "RightHighlight", "Background", "SelectedTexture", "HighlightTexture", "TabGlow",
  "SquareBackground", "SquareBackgroundActive", "SquareBackgroundActiveGlow", "SelectedHighlight",
}

-- Remembers a tab's checked (selected) state, for the tab look. Chat and the window tabs set it through here.
function T.SetChecked(frame, on)
  vgChecked[frame] = on == true
end

-- A tab's checked state as last set: true or false, or nil when it was never set.
function T.IsChecked(frame)
  return vgChecked[frame]
end

-- Tab, row and scroll bar painting: nothing in this block is used outside it (Lua allows 200 top-level locals).
do
-- Whether a game tab is the selected one: a tab system's flag, the checked state a
-- side tab was last given, else disabled (the game selects a panel tab by disabling it, but
-- PanelTemplates_DisableTab disables one too and sets its isDisabled: that tab is greyed, not open).
local function tabSelected(button)
  if type(button.SetTabSelected) == "function" then return button.isSelected == true end
  local checked = T.IsChecked(button)
  if checked ~= nil then return checked end
  return not isEnabled(button) and not button.isDisabled
end

-- How faded an unselected tab's icon is.
T.TAB_DIM = 0.55

-- Greys and fades a tab's icon while another tab is selected (dim), or gives it back its color.
local function dimIcon(button, dim)
  local icon = button.Icon
  if type(icon) ~= "table" or not icon.SetDesaturated then return end
  icon:SetDesaturated(dim)
  icon:SetAlpha(dim and T.TAB_DIM or 1)
end

-- A tab's label in the text colour while it is selected, text2 while it is not and the disabled grey while the game has
-- it greyed out (PanelTemplates_DisableTab sets isDisabled; the game paints the label gold, and its font objects put
-- the gold back as the tab's state changes); a tab with no label is skipped.
local function paintTabLabel(frame, on)
  local label = type(frame.GetFontString) == "function" and frame:GetFontString() or nil
  local token = on and "text" or (frame.isDisabled and "disabled" or "text2")
  if type(label) == "table" and label.SetTextColor then T.Color(label, token) end
end

-- The parts of a tab's paint (a table, not locals: this file is close to Lua's limit on top-level locals).
local tabPaint = {}

-- Shows a flat tab's box at alpha a (1 selected, 0 not): its raised fill and rounded fill pieces by their alpha; its
-- edges and corner lines by the alpha in their colour, times the border's own (the soft edge is white at 7 %). In the
-- client a texture's SetAlpha and its colour's alpha are one value, so SetAlpha(1) on an edge would light it full white.
function tabPaint.boxAlpha(entry, a)
  local p, r, g, b, edgeAlpha = entry.parts, borderColor(entry)
  p.bg:SetAlpha(a)
  for _, key in ipairs({ "roundSides", "roundFill" }) do
    for _, t in pairs(p[key] or NO_PARTS) do t:SetAlpha(a) end
  end
  colorEdges(p.roundLine or NO_PARTS, r, g, b, a * (edgeAlpha or 1))
  colorEdges(p.edges, r, g, b, a * (edgeAlpha or 1))
end

-- A flat tab (opts.flat, the chat tab bar and the options window's strips): no fill or border until it is selected,
-- then its raised fill (opts.fill when given: the options strips' controlHover) with a one-pixel rail in accentText
-- along its top edge, the "where you are" look of the page list's rows (style guide H2: grey fill and a brass rail), so
-- the bar reads as one surface with one raised tab; the hover wash and the label stay as they are.
-- The lit line is made on the first flat paint (a tab that is never flat has none).
local function paintFlat(entry, frame, on)
  local p = entry.parts
  p.lit = p.lit or solid(frame, "BORDER", 1, "border")
  tabPaint.boxAlpha(entry, on and 1 or 0)
  T.Tint(placeSheen(p.lit, frame, entry.opts.pad, 1, entry.radius), "accentText")
  p.lit:SetShown(on)
end

-- The free edge a selected joined tab lights with its accent line ("BOTTOM" for a bottom tab, "TOP" for one hanging off
-- the top of a box: corner.JOINED), or nil for a tab that is not joined to its window that way.
function tabPaint.lineEdge(entry)
  local joined = corner.JOINED[entry.opts.joined]
  return joined and joined.line
end

-- Sets the fill a tab takes for its state: the selected one raised, the others inset; a selected joined tab
-- (tabPaint.lineEdge) takes the window's own panel colour and strength instead, so it reads as part of the window.
function tabPaint.fill(entry, on)
  local joined = on and tabPaint.lineEdge(entry) ~= nil
  entry.opts.inset, entry.opts.raised = not on, on and not joined
  entry.opts.alpha = joined and T.ALPHA.opaque or nil
end

-- Lays a joined tab's accent line two pixels tall one pixel inside its free edge (side: "BOTTOM" or "TOP").
function tabPaint.placeJoin(line, frame, side)
  local px = T.Pixel(frame)
  local dy = side == "TOP" and -px or px
  line:ClearAllPoints()
  line:SetPoint(side .. "LEFT", frame, side .. "LEFT", px, dy)
  line:SetPoint(side .. "RIGHT", frame, side .. "RIGHT", -px, dy)
  line:SetHeight(2 * px)
end

-- A selected joined tab (a bottom label tab of a game window, or a top tab over a box) wears an accent line two pixels
-- tall just inside its free edge (tabPaint.lineEdge), made on first use and hidden again once another tab is selected;
-- placed on every paint, so it follows a scale change.
function tabPaint.join(entry, frame, on)
  local edge = tabPaint.lineEdge(entry)
  local p, show = entry.parts, on and edge ~= nil
  if not (show or p.join) then return end
  p.join = p.join or T.Tint(solid(frame, "BORDER", 2, "fill"), "accent")
  tabPaint.placeJoin(p.join, frame, edge or "BOTTOM")
  p.join:SetShown(show)
end

-- Paints a tab for its state: the selected one raised (or joined to its window) and its icon in color; the others
-- inset, their icon greyed when opts.dimIcon asks; its label in the text colours.
local function paintTab(entry, frame)
  local on = tabSelected(frame)
  tabPaint.fill(entry, on)
  paintBg(entry.parts, entry.opts, entry.radius > 0)
  paintTabLabel(frame, on)
  if entry.opts.dimIcon then dimIcon(frame, not on) end
  if entry.opts.flat then paintFlat(entry, frame, on) end
  tabPaint.join(entry, frame, on)
end

-- Repaints a tab after the game changes its state.
local function repaintTab(button)
  local entry = painted[button]
  if entry then repaint(button, entry) end
end

-- Remembers a side tab's checked state, then repaints it.
local function onTabChecked(button, checked)
  T.SetChecked(button, checked)
  repaintTab(button)
end

-- Follows the three ways the game selects a tab: enabling, SetChecked, SetTabSelected.
-- Side tabs (LargeSideTabButtonTemplate) are Frames, which have no OnEnable or
-- OnDisable script, and hooking a script a widget lacks is an error: hence the pcalls.
local function watchTab(button)
  local onState = ns.Guard("tab state", repaintTab)
  pcall(button.HookScript, button, "OnEnable", onState)
  pcall(button.HookScript, button, "OnDisable", onState)
  if type(hooksecurefunc) ~= "function" then return end
  if type(button.SetChecked) == "function" then hooksecurefunc(button, "SetChecked", ns.Guard("hook SetChecked", onTabChecked)) end
  if type(button.SetTabSelected) == "function" then hooksecurefunc(button, "SetTabSelected", ns.Guard("hook SetTabSelected", repaintTab)) end
end

-- Fades each part of a frame named in keys that it has (textures or frames), by alpha.
local function fadeKeys(frame, keys)
  for _, key in ipairs(keys) do
    local part = frame[key]
    if type(part) == "table" and part.SetAlpha then part:SetAlpha(0) end
  end
end

-- A tab's own parts (made once): the hover wash, a T.FillParts fill so it follows the tab's arcs (its centre kept in
-- parts; entry.fills keeps every piece from T.FadeRegions), and a flat tab's lit top line comes with its first paint
-- (paintFlat).
local function tabParts(button, entry)
  entry.parts.hover = T.FillParts(button, "HIGHLIGHT", nil, "hover").bg
  entry.paint = paintTab
end

-- One of the game's tab buttons in the theme: its template art faded (its icon and text
-- kept), an inset panel and the faint hover; the selected tab is raised. opts (each call may
-- change them): dimIcon, to grey the icon of a tab that isn't selected; flat, for a tab with no
-- fill or border until selected, then a lit top edge (paintFlat); joined, where the tab meets its frame
-- (corner.JOINED: true for a bottom label tab of a game window, "top" for a tab hanging off the top of a box, whose
-- selected look is the window's panel with an accent line at its free edge, tabPaint.join; "left" or "right" for a side
-- tab beside its window), squared where it meets it. Safe to run again; follows the game's selection.
function T.Tab(button, opts)
  local entry = painted[button]
  if not entry then
    entry = base(button, "tab", { inset = true, noSheen = true })
    tabParts(button, entry)
    watchTab(button)
  end
  for k, v in pairs(opts or {}) do entry.opts[k] = v end
  fadeKeys(button, T.TAB_ART)
  repaint(button, entry)
  return button
end

-- A tooltip-like frame in the theme (tooltips, menus, small panels): a panel at 0.94
-- with a soft shadow, the game's NineSlice faded. Safe to run again.
function T.Tooltip(frame)
  if type(frame.NineSlice) == "table" and frame.NineSlice.SetAlpha then frame.NineSlice:SetAlpha(0) end
  return T.Panel(frame, { alpha = 0.94, shadow = true, size = "card" })
end

-- A menu that drops from a control (a dropdown's list, a right-click menu, a search preview): a tooltip panel
-- (T.Tooltip) whose edge is the soft edge, not black, so the menu reads as part of the window it opened from; its
-- shadow keeps it apart from the world. Safe to run again.
function T.Menu(frame)
  T.Tooltip(frame)
  T.SetBorder(frame, "softEdge")
  return frame
end

-- Rows -----------------------------------------------------------------------------------------

-- Every row T.Row dressed (weak): row -> { hover, press, fill, rail (its textures), over, down, selected,
-- disabled (what it is showing) }.
local rowOf = setmetatable({}, { __mode = "k" })
T.forgetters[#T.forgetters + 1] = function(r) rowOf[r] = nil end
-- The state names T.RowState takes, and the flag each sets.
local ROW_FLAGS = { hover = "over", pressed = "down", selected = "selected", disabled = "disabled" }

-- One of a row's full-size layers, hidden: a token's colour at an alpha, on a sublevel of the row's artwork.
local function rowLayer(row, sublevel, token, alpha)
  local layer = T.Tint(solid(row, "ARTWORK", sublevel, "fill"), token, alpha)
  layer:SetAllPoints()
  layer:Hide()
  return layer
end

-- A selected rail's width on frame, in units: T.SELECT.railUnits rounded to whole screen pixels, never under
-- T.SELECT.rail pixels, so the mark grows with the screen (style guide review, finding 4) and stays crisp.
function T.RailWidth(frame)
  local px = T.Pixel(frame)
  return math.max(T.SELECT.rail, math.floor(T.SELECT.railUnits / px + 0.5)) * px
end

-- A control's corner radius on frame, in units: T.CORNER_RADIUS units at the nearest baked arc (as a control's corners).
function T.ControlRadius(frame)
  return (T.CornerPixels(frame, "control")) * T.Pixel(frame)
end

-- The selected look's rail: accentText (floored at 4.5:1 on the pill, where a dark class accent fell to 2.71:1),
-- T.RailWidth wide down the pill's left edge (T.SELECT.pad in), T.SELECT.railInset short of the row's top and bottom,
-- hidden.
local function rowRail(row)
  local rail = T.Tint(solid(row, "ARTWORK", 3, "fill"), "accentText")
  rail:SetPoint("TOPLEFT", T.SELECT.pad, -T.SELECT.railInset)
  rail:SetPoint("BOTTOMLEFT", T.SELECT.pad, T.SELECT.railInset)
  rail:SetWidth(T.RailWidth(row))
  rail:Hide()
  return rail
end

-- The selected pill's parts besides its centre (the row's fill), kept as flat fields of the row's parts so a fade's keep
-- list (T.Row, GW.DressRow) finds them: the two side strips and the four quarter discs, by corner.
corner.PILL_KEYS = { "pillLEFT", "pillRIGHT", "pillTOPLEFT", "pillTOPRIGHT", "pillBOTTOMLEFT", "pillBOTTOMRIGHT" }

-- Places one side of a row's pill, `x` units from the row's side: its strip between the corners and its two quarter
-- discs, each `r` (the corner) wide.
function corner.placePillSide(row, s, side, x, r)
  local strip = s["pill" .. side]
  strip:ClearAllPoints()
  strip:SetPoint("TOP" .. side, row, "TOP" .. side, x, -r)
  strip:SetPoint("BOTTOM" .. side, row, "BOTTOM" .. side, x, r)
  strip:SetWidth(r)
  for _, v in ipairs({ "TOP", "BOTTOM" }) do
    local t = s["pill" .. v .. side]
    t:ClearAllPoints() t:SetPoint(v .. side, row, v .. side, x, 0) t:SetSize(r, r)
  end
end

-- Places a row's selected pill T.SELECT.pad in from its sides, its corners a control's (T.ControlRadius) at the
-- row's scale now: the centre (the row's fill) between the corners, and each side.
function corner.placePill(row, s)
  local pad, r = T.SELECT.pad, T.ControlRadius(row)
  s.fill:ClearAllPoints()
  s.fill:SetPoint("TOPLEFT", row, "TOPLEFT", pad + r, 0)
  s.fill:SetPoint("BOTTOMRIGHT", row, "BOTTOMRIGHT", -pad - r, 0)
  corner.placePillSide(row, s, "LEFT", pad, r)
  corner.placePillSide(row, s, "RIGHT", -pad, r)
end

-- Makes a row's selected pill the first time it is selected (most pooled rows never are): six more textures beside
-- its fill, on the fill's layer in its colour, the quarter discs from the rounded corner art.
function corner.pillParts(row, s)
  for _, key in ipairs(corner.PILL_KEYS) do s[key] = T.Tint(solid(row, "ARTWORK", -1, "fill"), T.SELECT.fill) end
  for point, tc in pairs(CORNERS) do
    s["pill" .. point]:SetTexture(T.Texture(T.CORNER_ART.rounded.fill))
    s["pill" .. point]:SetTexCoord(unpack(tc))
  end
  corner.placePill(row, s)
end

-- Sizes one row's rail (T.RailWidth) at its scale now, and places its pill again; a row the client has closed to
-- addons is forgotten (T.Closed).
function T.SizeRail(row, s)
  if T.Closed(row) then rowOf[row] = nil return end
  s.rail:SetWidth(T.RailWidth(row))
  if s.pillLEFT then corner.placePill(row, s) end
end

-- Sizes every row's rail (T.RailWidth) again (after a UI, screen or frame scale change), each on its own.
function T.SizeRails()
  T.EachTried("row rail", rowOf, T.SizeRail)
end
T.OnScale(T.SizeRails)

-- A row's layers, bottom to top: the selected fill (the pill's centre; corner.pillParts adds the rest when the row is
-- first selected), the hover wash, the press shade and the rail.
local function rowParts(row)
  local fill = rowLayer(row, -1, T.SELECT.fill)
  local hover, press = rowLayer(row, 1, "hover"), rowLayer(row, 2, T.PRESS.token, T.PRESS.rowAlpha)
  return { fill = fill, hover = hover, press = press, rail = rowRail(row) }
end

-- Shows the layers a row's flags call for: no hover or press while it is disabled; hover and selected stack.
local function paintRow(row)
  local s = rowOf[row]
  local live = not s.disabled
  s.hover:SetShown(live and s.over == true)
  s.press:SetShown(live and s.down == true)
  s.fill:SetShown(s.selected == true)
  for _, key in ipairs(corner.PILL_KEYS) do if s[key] then s[key]:SetShown(s.selected == true) end end
  s.rail:SetShown(s.selected == true)
end

-- Puts a row in a state: "hover", "pressed", "selected" or "disabled" turn that layer on (off with on = false)
-- and leave the others as they are; "normal" clears all four. A disabled row shows no hover or press and its
-- label takes the disabled tier (T.DisabledLook). A frame T.Row never dressed is left alone.
function T.RowState(row, state, on)
  local s = rowOf[row]
  local flag = ROW_FLAGS[state]
  if not s or not (flag or state == "normal") then return row end
  local was = s.disabled
  if flag then s[flag] = on ~= false else s.over, s.down, s.selected, s.disabled = false, false, false, false end
  paintRow(row)
  if (s.disabled or false) ~= (was or false) then T.DisabledLook(row, s.disabled) end
  return row
end

-- Shows or hides a row's press shade (T.PRESS.rowAlpha, the row counterpart of T.PressButton).
function T.PressRow(row, down) return T.RowState(row, "pressed", down) end

-- Shows or hides a row's selected look (the rail and pill of T.SELECT): the one place it is drawn. The pill is made the
-- first time the row is selected.
function T.SelectRow(row, on)
  local s = rowOf[row]
  if s and on ~= false and not s.pillLEFT then corner.pillParts(row, s) end
  return T.RowState(row, "selected", on)
end

-- A row's textures (rail, fill, hover, press, and once selected the pill's other parts as flat fields), with its state
-- flags, or nil for a frame T.Row never dressed.
function T.RowParts(row) return rowOf[row] end

-- Follows the mouse and the game's enabling: hover while over, the press shade while held, both cleared by
-- a hide; OnEnable and OnDisable (pcall: a frame without them can't have them hooked).
local function watchRow(row)
  -- Hooks one script to put the row in a state.
  local function note(script, state, on) row:HookScript(script, ns.Guard("row " .. script, function(r) T.RowState(r, state, on) end)) end
  note("OnEnter", "hover", true) note("OnLeave", "hover", false)
  note("OnMouseDown", "pressed", true) note("OnMouseUp", "pressed", false)
  note("OnHide", "hover", false) note("OnHide", "pressed", false)
  for script, disabled in pairs({ OnEnable = false, OnDisable = true }) do
    pcall(row.HookScript, row, script, ns.Guard("row state", function(r) T.RowState(r, "disabled", disabled) end))
  end
end

-- A row's own textures (its parts that are tables, the pill's too once made), as a fade's keep set.
function corner.rowKeep(s)
  local keep = {}
  for _, part in pairs(s) do if type(part) == "table" then keep[part] = true end end
  return keep
end

-- A list row in the theme: see-through, with the `hover` wash under the mouse, the press shade (T.PRESS.rowAlpha)
-- while held and the one selected look (T.SELECT) through T.RowState; hover never recolours the text. With
-- opts.fade the game's own art on the row is faded by alpha first (the row's layout and scripts stay the
-- game's). Hooks only, never the row's own scripts. Safe to run again.
function T.Row(row, opts)
  local s = rowOf[row]
  if opts and opts.fade then T.FadeRegions(row, s and corner.rowKeep(s)) end
  if s then return row end
  rowOf[row] = rowParts(row)
  rowOf[row].disabled = not isEnabled(row)
  watchRow(row)
  return row
end

-- The parts of the game's scroll bars (MinimalScrollBar, WowTrimScrollBar) whose
-- art T.ScrollBar fades, and the pieces each part can hold.
T.SCROLL_ART = { "Background", "Backplate", "Overlay", "Track" }
local SCROLL_PIECES = { "Begin", "Middle", "End", "Texture" }
-- The arrow buttons, faded away: the one scroll thumb (T.SCROLL) has no arrows. The old scroll bar's
-- (UIPanelScrollFrameTemplate) are its up and down buttons.
local SCROLL_ARROWS = { "Back", "Forward" }
local OLD_SCROLL_ARROWS = { "ScrollUpButton", "ScrollDownButton" }
-- What a game thumb's hooks note: the mouse over it (OnEnter, OnLeave) and holding it (OnMouseDown, OnMouseUp), and
-- whether it shows (the game hides the thumb when there is nothing to scroll and may leave the bar up).
local THUMB_HOOKS = {
  OnEnter = { state = "over", on = true }, OnLeave = { state = "over", on = false },
  OnMouseDown = { state = "held", on = true }, OnMouseUp = { state = "held", on = false },
  OnShow = { state = "shown", on = true }, OnHide = { state = "shown", on = false },
}
-- Per-frame state kept off the game's frames: a game thumb (an old scroll bar's slider, whose thumb is a
-- texture) -> { bar, track, over, held, shown }, the T.SCROLL thumb and track Vanguard drew for its bar, where the
-- mouse is and whether the host shows. (vgArrow, above, marks an arrow button faded once.)
local vgThumb = ns.FrameState("vgThumb")

-- Fades one part of a scroll bar: a frame's own textures, or a texture, and its pieces.
local function fadePart(part)
  if type(part) ~= "table" then return end
  if part.GetRegions then T.FadeRegions(part) elseif part.SetAlpha then part:SetAlpha(0) end
  fadeKeys(part, SCROLL_PIECES)
end

-- A game thumb's capsule at the lit alpha while the mouse is over the thumb or holds it, the rest alpha otherwise; its
-- track shown while the thumb is (as Vanguard's own bars hide the track when there is nothing to scroll).
local function lightThumb(thumb)
  local s = vgThumb[thumb]
  s.bar:SetAlpha((s.over or s.held) and T.SCROLL.lit or T.SCROLL.rest)
  s.track:SetShown(s.shown)
end

-- Follows the mouse on a game thumb through hooks (never its own scripts), relighting its capsule on each change.
local function watchThumb(thumb)
  for script, note in pairs(THUMB_HOOKS) do
    thumb:HookScript(script, ns.Guard("scroll thumb " .. script, function() vgThumb[thumb][note.state] = note.on; lightThumb(thumb) end))
  end
end

-- The T.SCROLL track and thumb Vanguard drew for a game bar, made (and the mouse on host watched) the first time: the
-- track on the bar down the thumb's travel (along), the thumb on host (the game's thumb, or an old bar's slider) along
-- the game's thumb.
local function dressBar(bar, along, thumb, host)
  if vgThumb[host] then return end
  vgThumb[host] = { bar = T.ScrollThumb(host, thumb), track = T.ScrollTrack(bar, along), shown = host:IsShown() }
  watchThumb(host)
  lightThumb(host)
end

-- A scroll arrow faded away, once: alpha 0, and no longer taking the mouse.
local function fadeArrow(button)
  if vgArrow[button] then return end
  vgArrow[button] = true
  button:SetAlpha(0)
  button:EnableMouse(false)
end

-- One of an old scroll bar's up and down buttons, by key or, on a named bar, by its global name.
local function oldArrow(bar, key)
  local name = type(bar.GetName) == "function" and bar:GetName()
  return bar[key] or (name and _G[name .. key])
end

-- The game's old scroll bar (UIPanelScrollFrameTemplate's slider, whose thumb is a texture) in the
-- theme: its art faded, the thumb texture too, the T.SCROLL track down the slider and the thumb drawn on it
-- along the thumb texture (lit while the mouse is over the bar or drags it), the up and down buttons faded away.
local function oldScrollBar(bar)
  local thumb = type(bar.GetThumbTexture) == "function" and bar:GetThumbTexture() or bar.ThumbTexture
  if type(thumb) ~= "table" then return bar end
  T.FadeRegions(bar)
  dressBar(bar, bar, thumb, bar)
  for _, key in ipairs(OLD_SCROLL_ARROWS) do
    local button = oldArrow(bar, key)
    if type(button) == "table" then fadeArrow(button) end
  end
  return bar
end

-- One of the game's scroll bars in the theme: its track and art faded, and the one scroll bar (T.SCROLL) drawn in
-- their place: the recessed track down the thumb's travel (the game's Track, else the bar) and the capsule thumb
-- over the game's, lit while the mouse is over the thumb or drags it; the Back and Forward arrows faded away. The
-- old scroll bar (UIPanelScrollFrameTemplate) gets the same look. A bar without a thumb (not one of the game's) is
-- left alone. Safe to run again.
function T.ScrollBar(bar)
  local thumb = bar.Thumb or (type(bar.Track) == "table" and bar.Track.Thumb)
  if type(thumb) ~= "table" then return oldScrollBar(bar) end
  for _, key in ipairs(T.SCROLL_ART) do fadePart(bar[key]) end
  fadePart(thumb)
  dressBar(bar, type(bar.Track) == "table" and bar.Track or bar, thumb, thumb)
  for _, key in ipairs(SCROLL_ARROWS) do if type(bar[key]) == "table" then fadeArrow(bar[key]) end end
  return bar
end
end

-- The game's font objects Vanguard sets, by the surface they sit on: name -> { size before Text size, bold }.
-- The sizes are the game's own (T.FontObjects scales them by Text size). Keep every one here.
T.FONT_OBJECTS = {
  tooltip = { GameTooltipHeaderText = { 14, true }, GameTooltipText = { 12 }, GameTooltipTextSmall = { 11 } },
  -- The error line, and the zone, subzone and PvP lines (PVPArenaTextString's too).
  hud = { ErrorFont = { 16, true }, ZoneTextFont = { 32, true }, SubZoneTextFont = { 26, true }, PVPInfoTextFont = { 22, true } },
  -- The scrolling combat text (Blizzard_CombatText, a part of the game that loads when its setting is on). The game sets
  -- each line's height by scaling what the face drew (25, up to 60 for a critical hit), so a smaller face would draw
  -- critical hits soft. The face and weight are what change.
  combatText = { CombatTextFont = { 64, true } },
  -- The quest tracker's fonts (the quest titles and objectives keep the game's colors).
  tracker = { ObjectiveTrackerLineFont = { 12 }, ObjectiveTrackerHeaderFont = { 13, true } },
}

-- The game's font objects Vanguard has sized so far (T.FontObjects adds to it).
local fontObjects = {}

-- The theme font, scaled by Text size, on each listed font object this client has.
local function applyFontObjects()
  for name, spec in pairs(fontObjects) do
    local font, path, outline = _G[name], T.Font(spec[2])
    if type(font) == "table" and font.SetFont then font:SetFont(path, T.ScaledSize(spec[1]), outline) end
  end
end

-- Puts the theme font on the game's font objects in map ({ FontObjectName = { size,
-- bold } }) now and after every theme change (font, Text size). The list only grows.
function T.FontObjects(map)
  for name, spec in pairs(map) do
    if type(spec) == "table" and type(spec[1]) == "number" then fontObjects[name] = spec end
  end
  applyFontObjects()
end

-- The global font pass: the theme font on the game's standard font family, so a game frame Vanguard doesn't skin
-- (and any addon that draws with the game's fonts) shares the typeface. Only the face changes: each object keeps the
-- size and flags the game gave it, and Text size leaves them alone, because the game's own layouts are built for them.
do
  -- The base font objects of the game's shared fonts that the rest inherit from (GameFontNormal and its kin follow
  -- their parent). A name this client lacks is skipped, and so is one whose face is not the game's standard text font
  -- (the number, quest and mail faces), so a wrong guess here changes nothing. Left out on purpose: the tooltip,
  -- nameplate, chat and chat bubble fonts, which their own modules set.
  T.FONT_OBJECTS.standard = {
    "SystemFont_Tiny", "SystemFont_Tiny2", "SystemFont_Small", "SystemFont_Small2", "SystemFont_Med1", "SystemFont_Med2", "SystemFont_Med3",
    "SystemFont_Large", "SystemFont_Large2", "SystemFont_Huge1", "SystemFont_Huge2", "SystemFont_Huge1_Outline",
    "SystemFont_Shadow_Small", "SystemFont_Shadow_Small2", "SystemFont_Shadow_Small_Outline", "SystemFont_Shadow_Med1", "SystemFont_Shadow_Med1_Outline",
    "SystemFont_Shadow_Med2", "SystemFont_Shadow_Med2_Outline", "SystemFont_Shadow_Med3", "SystemFont_Shadow_Med3_Outline",
    "SystemFont_Shadow_Large", "SystemFont_Shadow_Large2", "SystemFont_Shadow_Large_Outline", "SystemFont_Shadow_Outline_Large",
    "SystemFont_Shadow_Huge1", "SystemFont_Shadow_Huge2", "SystemFont_Shadow_Huge3", "SystemFont_Shadow_Huge4",
    "SystemFont_Outline_Small", "SystemFont_Outline", "SystemFont_OutlineThick_Huge2", "SystemFont_OutlineThick_Huge4", "SystemFont_OutlineThick_WTF",
    "SystemFont_InverseShadow_Small",
    "Game11Font", "Game12Font", "Game13Font", "Game15Font", "Game16Font", "Game18Font", "Game20Font", "Game24Font", "Game27Font", "Game30Font",
    "Game32Font", "Game36Font", "Game40Font", "Game42Font", "Game46Font", "Game48Font", "Game60Font", "Game72Font", "Game120Font",
    "Game11Font_o1", "Game12Font_o1", "Game13Font_o1", "Game15Font_o1", "Game13FontShadow", "Game15Font_Shadow",
    "FriendsFont_Normal", "FriendsFont_Small", "FriendsFont_Large", "FriendsFont_UserText", "FriendsFont_11",
    "ReputationDetailFont", "AchievementFont_Small", "CoreAbilityFont", "SpellFont_Small", "InvoiceFont_Med", "InvoiceFont_Small",
  }
  -- Each standard font object as the game had it when first seen: name -> { path, size, flags, now = the face it has }.
  -- Kept here, never on the game's object.
  T.gameFonts = {}

  -- A font path in one spelling, to compare two of them: lower case, backslashes.
  local function pathKey(path)
    return (path:lower():gsub("/", "\\"))
  end

  -- A game font object's own face, size and flags, remembered the first time it is seen; nil for one this client lacks,
  -- one whose values it hides, or one whose face is not the game's standard text font.
  local function gameFont(name)
    local font = _G[name]
    if T.gameFonts[name] or type(font) ~= "table" or not font.GetFont then return T.gameFonts[name] end
    local path, size, flags = font:GetFont()
    path, size = ns.PlainText(path), ns.PlainNumber(size)
    if path and size and pathKey(path) == pathKey(clientFont()) then T.gameFonts[name] = { path, size, ns.PlainText(flags) or "", now = path } end
    return T.gameFonts[name]
  end

  -- Gives one standard font object a face (the theme's, or the game's own back), at its own size and flags; a call
  -- that would change nothing is skipped, so a theme change that isn't a font change re-lays no game text.
  local function setFace(name, themed)
    local was = gameFont(name)
    local path = was and (themed and (T.Font()) or was[1])
    if not was or was.now == path then return end
    _G[name]:SetFont(path, was[2], was[3])
    was.now = path
  end

  -- Puts the theme font on the game's standard font family, or the game's own face back when the Font setting is the
  -- game's font. A Korean or Chinese client (whose script the bundled font lacks) and a profile that has always used
  -- the game's font are never touched at all. Run at login and after every theme change. SetFont on a font object is
  -- not protected, so a fight changes nothing here; nothing is stored on the game's objects (T.gameFonts).
  function T.ApplyStandardFonts()
    local themed = not useClientFont(T.Settings())
    if not themed and not T.standardThemed then return end
    T.standardThemed = themed
    for _, name in ipairs(T.FONT_OBJECTS.standard) do setFace(name, themed) end
  end

  -- How many of the listed standard font objects wear the theme font now, and how many are listed (for /vg status).
  ---@return number themed
  ---@return number listed
  function T.StandardFontCount()
    local n = 0
    for _, was in pairs(T.gameFonts) do n = n + (was.now ~= was[1] and 1 or 0) end
    return n, #T.FONT_OBJECTS.standard
  end
end
ns.On("PLAYER_LOGIN", function() T.ApplyStandardFonts() end)

-- The Vanguard crest (Media/Textures/Icon, the painted shield, pre-colored: the accent and theme don't tint it) at size x size.
function T.Logo(parent, size)
  local f = T.PixelSize(CreateFrame("Frame", nil, parent), size, size)
  local t = f:CreateTexture(nil, "ARTWORK")
  t:SetTexture(T.Texture("Icon"))
  t:SetAllPoints()
  f.art = t
  return f
end

-- The Vanguard crest from the 256 px painting the icon was made from (Media/Art, T.BANNER_MARK.file), for a crest drawn
-- larger than the 64 px icon holds on a dense screen: the options window's header.
function T.PaintedLogo(parent, size)
  local f = T.Logo(parent, size)
  f.art:SetTexture(T.MEDIA .. "Art\\" .. T.BANNER_MARK.file)
  return f
end

-- How much T.Crop trims off each edge of an icon's art: 0.08, its baked-in bevel.
T.ICON_EDGE = 0.08

-- Crops the baked-in bevel off an icon texture; given a slot's w and h, crops the long axis further
-- (#259) so the icon keeps its aspect ratio in a slot that isn't square.
function T.Crop(texture, w, h)
  local ex, ey = T.ICON_EDGE, T.ICON_EDGE
  if w and h and w > 0 and h > 0 and w ~= h then
    local keep = (0.5 - T.ICON_EDGE) * math.min(w, h) / math.max(w, h)
    if w > h then ey = 0.5 - keep else ex = 0.5 - keep end
  end
  texture:SetTexCoord(ex, 1 - ex, ey, 1 - ey)
  return texture
end

-- Re-fonts a font string to the theme font, with a 1 px drop shadow so it
-- reads on bright bars. size defaults to its current size (else 12).
function T.SetFont(fs, size)
  local path, outline = T.Font()
  local _, current = fs:GetFont()
  fs:SetFont(path, size or current or 12, outline)
  fs:SetShadowOffset(1, -1)
  fs:SetShadowColor(T.RGB("textShadow"))
  return fs
end

-- Text roles: size at text scale 1, bold (the SemiBold weight), an outline instead of a shadow (world
-- text such as nameplates, and text drawn over a bright bar, such as raid frame names), and upper
-- (T.SetText capitals the text).
T.ROLES = {
  -- The display tier: a window's title and an options page's, a clear step above every other role.
  display = { size = 18, bold = true },
  title = { size = 15, bold = true }, heading = { size = 13, bold = true }, name = { size = 12, bold = true },
  -- An options card's title: the type scale's step between a page title (display) and body text (style guide H1).
  cardTitle = { size = 14, bold = true },
  cell = { size = 11, bold = true },
  -- No role is under 10 (#258) but badge, for a count or mark on a tiny badge, and auraCountSmall, a stack count on the smallest aura icons.
  label = { size = 12 }, number = { size = 12 }, small = { size = 10 }, tiny = { size = 10 }, badge = { size = 9 },
  world = { size = 11, bold = true, outline = "OUTLINE" },
  -- The unit frames' name and number under a HUD look that draws them on the world or on a fill (Core/HudLook.lua).
  hudName = { size = 12, bold = true, outline = "OUTLINE" }, hudNumber = { size = 12, outline = "OUTLINE" },
  -- The level and name on a banner's plate under the Standards HUD layout (Modules/UnitFrameBanners.lua).
  bannerName = { size = 14, bold = true, outline = "OUTLINE" },
  barName = { size = 11, bold = true, outline = "OUTLINE" }, barSmall = { size = 10, bold = false, outline = "OUTLINE" },
  -- Aura icons: stack counts (smaller on the smallest icons, so "99" stays inside one and off its type badge), and the
  -- timer on larger and smaller icons.
  cooldown = { size = 14, bold = true, outline = "OUTLINE" }, auraCount = { size = 10, bold = true, outline = "OUTLINE" },
  auraCountSmall = { size = 8, bold = true, outline = "OUTLINE" },
  auraTimer = { size = 11, bold = true, outline = "OUTLINE" }, auraTimerSmall = { size = 10, bold = true, outline = "OUTLINE" },
  -- Chat windows (Modules/Chat.lua picks the size; this is Medium).
  chat = { size = 12 },
  -- The minimap's zone text: a bold 13 that never takes the faction look's display font (not in T.HEADING_ROLES).
  zone = { size = 13, bold = true },
  -- A section header: small, and upper-cased by T.SetText (T.Upper) instead of by :upper() on the string.
  section = { size = 10, bold = false, upper = true },
  -- The AFK screen's away board, read from across the room: its title and its rows (never a title role, so other
  -- players' words keep the body face).
  awayTitle = { size = 22, bold = true }, away = { size = 18 },
  -- The wordmark: the addon's name in the options window's header, in the brand's serif face (T.FONTS.alliance, the
  -- welcome banner's) on every client and whatever the Font setting says: the name is Latin and never translated.
  wordmark = { size = 20, face = "alliance" },
}

-- The game's own sizes for text Vanguard re-fonts but leaves at the game's size (Modules/GameAlerts.lua): a raid
-- warning line (GameFontNormalHuge), the screenshot status line (GameFontNormalLarge) and the frame rate readout
-- (SystemFont_Shadow_Med1), and the keystone window's dungeon name (QuestFont_Enormous) and its lines
-- (GameFontHighlightLarge, GameFontHighlightLarge2), before the Text size setting.
T.GAME_TEXT = { warning = 20, status = 16, small = 12, keystone = 30, keystoneLine = 16, keystoneNote = 18 }

-- Every font string styled with a role: string -> role name. Weak, so text
-- that gets collected doesn't stay; T.RefreshText re-fonts them all.
local styled = setmetatable({}, { __mode = "k" })
T.forgetters[#T.forgetters + 1] = function(r) styled[r] = nil end
-- Styled strings drawn at a size of their own (T.TextSize): string -> size. Weak too.
local sizes = setmetatable({}, { __mode = "k" })
T.forgetters[#T.forgetters + 1] = function(r) sizes[r] = nil end
-- Every font string coloured by token name (T.Color): string -> token. Weak; T.RefreshText recolours
-- them all, so a variant switch reaches text that was drawn before it (a light look needs dark text).
local colored = setmetatable({}, { __mode = "k" })
T.forgetters[#T.forgetters + 1] = function(r) colored[r] = nil end

-- The range of the Text size setting (General -> Look; the slider and the setup presets stay inside it).
T.TEXT_SCALE = { min = 0.7, max = 1.3 }

-- The Text size setting, kept to its range: a crafted or hand-edited profile can hold any number.
function T.TextScale()
  local scale = T.Settings().textScale or 1
  return math.max(T.TEXT_SCALE.min, math.min(T.TEXT_SCALE.max, scale))
end

-- A size after the text scale setting.
function T.ScaledSize(size)
  return math.floor(size * T.TextScale() + 0.5)
end

-- A role's font size after the text scale setting.
local function roleSize(r)
  return T.ScaledSize(r.size)
end

-- A text role's font size (by name) after the text scale setting, for layouts.
function T.RoleSize(role)
  return roleSize(T.ROLES[role])
end

-- Styles a font string for a role: font, size, shadow (or outline) and a
-- color (a name; "text" by default; false leaves the color alone).
function T.Text(fs, role, color)
  local r = T.ROLES[role]
  if not r then error("Vanguard: no text role named " .. tostring(role), 2) end
  T.ApplyRole(fs, role)
  styled[fs] = role
  if color ~= false then T.Color(fs, color or "text") end
  return fs
end

-- The lower case UTF-8 letters string.upper leaves alone (it changes ASCII bytes only), as { lead byte, first and last
-- second byte, the capital's lead byte, how far its second byte moves, a second byte to skip }: Latin-1 à-þ (not
-- the division sign), Cyrillic а-п, р-я and ѐ-џ (ё among them).
T.UPPER_RANGES = {
  { "\195", 160, 190, "\195", -32, "\183" }, { "\208", 176, 191, "\208", -32 },
  { "\209", 128, 143, "\208", 32 }, { "\209", 144, 159, "\208", -16 },
}

-- A text in capitals, the Latin-1 and Cyrillic letters too (T.UPPER_RANGES), and the German ß as SS
-- (the fonts carry no capital sharp s). The text grows by a byte, which display callers never mind.
function T.Upper(text)
  return (ns.FoldLetters(text:upper(), T.UPPER_RANGES):gsub("\195\159", "SS"))
end

-- Sets a styled font string's text, in capitals when its role says so (T.ROLES.section).
function T.SetText(fs, text)
  local r = T.ROLES[styled[fs]]
  fs:SetText(r and r.upper and T.Upper(text) or text)
end

-- A font's flags with SLUG added (#239) when the slugText setting is on and the text is world text
-- (an outlined role); otherwise as given.
function T.FontFlags(flags, world)
  if not (world and T.Settings().slugText) then return flags end
  return (flags and flags ~= "" and flags .. "," or "") .. "SLUG"
end

-- Sets a role's font, size and shadow (or outline) on a font string; leaves its color alone.
function T.ApplyRole(fs, role)
  local r = T.ROLES[role]
  local path, outline = T.Font(r.bold)
  if T.HEADING_ROLES[role] then path = T.HeadingFont() or path end
  if r.face then path = T.FONTS[r.face] end
  fs:SetFont(path, sizes[fs] or roleSize(r), T.FontFlags(r.outline or outline, r.outline ~= nil))
  fs:SetShadowOffset(r.outline and 0 or 1, r.outline and 0 or -1)
  fs:SetShadowColor(T.RGB("textShadow"))
  T.Refit(fs)
end

-- Draws a font string styled with a role at a size of its own, which the
-- caller works out from the roles' sizes (T.RoleSize); kept when the text is
-- refreshed. nil puts the role's size back.
function T.TextSize(fs, size)
  sizes[fs] = size
  T.ApplyRole(fs, styled[fs])
end

-- Fitting text: a label kept on one line inside its box, shrunk a little when its text runs wider (a translation,
-- Larger text), so it never runs out over the edge. Below the floor the client cuts it short with an ellipsis.
do
  -- The least share of its size fitted text shrinks to: a 12 label to 10, #258's smallest role.
  T.FIT_FLOOR = 0.84
  -- Every fitted font string -> { box = the frame it fits in, inset = the room kept each side }. Weak.
  local fitted = setmetatable({}, { __mode = "k" })
  T.forgetters[#T.forgetters + 1] = function(r) fitted[r] = nil end

  -- The width a font string's text takes on one line at its full size, whatever shrink T.Refit gave it (for sizing
  -- a button to its label): measured at text scale 1, then the scale put back. 0 for text a secret value hides.
  function T.FullWidth(fs)
    local scale = fs:GetTextScale()
    fs:SetTextScale(1)
    local width = ns.PlainNumber(fs:GetUnboundedStringWidth()) or 0
    fs:SetTextScale(scale)
    return width
  end

  -- Shrinks a fitted font string until its text fits its box's width less the inset each side (no smaller than
  -- T.FIT_FLOOR of its size), or puts it back to full size when it fits; leaves any other string alone, and one whose
  -- box's width the client hides (a game button with secret anchoring) as it is.
  function T.Refit(fs)
    local fit = fitted[fs]
    if not fit then return end
    local width = ns.PlainNumber(fit.box:GetWidth())
    if not width then return end
    local room, natural = width - 2 * fit.inset, T.FullWidth(fs)
    fs:SetTextScale(room > 0 and natural > room and math.max(T.FIT_FLOOR, room / natural) or 1)
  end

  -- Refits a string after each change of its text or its box's size (T.ApplyRole refits it after a text size change);
  -- a client without hooksecurefunc fits it as it is made and on a resize only.
  local function watchFit(fs, box)
    box:HookScript("OnSizeChanged", ns.Guard("fit text", function() T.Refit(fs) end))
    if type(hooksecurefunc) ~= "function" then return end
    hooksecurefunc(fs, "SetText", ns.Guard("fit text", T.Refit))
    hooksecurefunc(fs, "SetFormattedText", ns.Guard("fit text", T.Refit))
  end

  -- Fits a font string on one line across box, inset units in from each side (T.SPACE.gap unless given): its text
  -- shrinks while it is wider than that (T.Refit), now and after every change. Returns the string.
  function T.FitText(fs, box, inset)
    if not fitted[fs] then watchFit(fs, box) end
    fitted[fs] = { box = box, inset = inset or T.SPACE.gap }
    fs:ClearAllPoints()
    fs:SetPoint("LEFT", box, "LEFT", fitted[fs].inset, 0)
    fs:SetPoint("RIGHT", box, "RIGHT", -fitted[fs].inset, 0)
    fs:SetWordWrap(false)
    T.Refit(fs)
    return fs
  end
end

-- The shadow under text coloured by token: none under the text that sits on an accent fill (void, onAccent)
-- (a shadow only blurs it), the theme's back under styled text otherwise; other addons' text keeps its own.
local function shadowFor(fs, token)
  if token == "void" or token == "onAccent" then fs:SetShadowColor(T.RGB("clear"))
  elseif styled[fs] then fs:SetShadowColor(T.RGB("textShadow")) end
end

-- Re-fonts one string styled with a role, or forgets it once it is closed to addons (T.Closed).
local function refont(fs, role)
  if T.Closed(fs) then styled[fs] = nil else T.ApplyRole(fs, role) end
end

-- Recolours one string coloured by token, or forgets it once it is closed to addons.
local function recolor(fs, token)
  if T.Closed(fs) then colored[fs] = nil else fs:SetTextColor(T.RGB(token)) shadowFor(fs, token) end
end

-- Re-fonts every string styled with a role (after a font or text size change) and recolours every
-- string coloured by token (after a variant or accent change), each on its own (T.EachTried).
function T.RefreshText()
  T.EachTried("re-font text", styled, refont)
  T.EachTried("re-colour text", colored, recolor)
end

-- Colors a font string by token (remembered, so T.RefreshText keeps it current; see shadowFor), or in
-- the accent's text variant with no token. Given r, g, b instead, it is T.ColorRGB (for other addons' skins).
function T.Color(fs, r, g, b)
  if type(r) == "number" then return T.ColorRGB(fs, r, g, b) end
  local token = r or "accentText"
  fs:SetTextColor(T.RGB(token))
  colored[fs] = token
  shadowFor(fs, token)
  return fs
end

-- The colour token a font string was coloured with (T.Color), or nil.
function T.ColorToken(fs) return colored[fs] end

-- Colors a font string r, g, b (0-1 components). Forgotten: T.RefreshText does not repaint it.
function T.ColorRGB(fs, r, g, b)
  colored[fs] = nil
  fs:SetTextColor(r, g, b)
  return fs
end

-- Live changes ------------------------------------------------------------------------

-- Calls fn() after every theme change (for custom elements colored by hand).
function T.OnChanged(fn)
  listeners[#listeners + 1] = ns.Guard("theme change", fn)
end

-- Repaints the crests, the ornaments and the game frame primitives (check boxes, radios, arrows,
-- dividers), each on its own (T.EachTried).
local function repaintArt()
  T.EachTried("repaint crest", crests, T.PaintCrest)
  T.EachTried("repaint ornament", ornaments, T.PaintOrnament)
  T.EachTried("repaint check", checkOf, function(button, c) c.paint(button, c) end)
  T.EachTried("repaint arrow", arrowOf, paintArrow)
  T.EachTried("repaint divider", dividerOf, function(_, d) T.Tint(d.line, T.DIVIDER.color) end)
end

do
  -- Drops one region or frame from every registry the theme's walks read.
  local function forgetOne(region)
    for _, forget in ipairs(T.forgetters) do forget(region) end
  end

  -- Drops a frame's own regions (font strings, textures) from the registries.
  local function forgetRegions(frame)
    if type(frame.GetRegions) ~= "function" then return end
    for _, region in ipairs({ frame:GetRegions() }) do forgetOne(region) end
  end

  -- Frames T.Forget met while the client held them back from addon code, to be forgotten once it lets go.
  T.forgetLater = setmetatable({}, { __mode = "k" })

  -- Drops a frame, its regions and every child below it from the theme's registries, so a page thrown away stays out of
  -- T.Refresh's walks (the game never frees a frame, and a hidden one would be repainted on every theme change). A frame
  -- the client holds back (T.Held) is kept for T.ForgetHeld; one it closed for good (T.Closed) is dropped, not walked.
  ---@param frame Frame
  function T.Forget(frame)
    if T.Held(frame) then T.forgetLater[frame], T.heldBack = true, true return end
    forgetOne(frame)
    if T.Closed(frame) then return end
    forgetRegions(frame)
    if type(frame.GetChildren) ~= "function" then return end
    for _, child in ipairs({ frame:GetChildren() }) do T.Forget(child) end
  end

  -- Forgets the frames T.Forget found held, now the client lets go. The set is swapped for a fresh one first, so a
  -- frame still held is noted again by its own T.Forget.
  function T.ForgetHeld()
    local waiting = T.forgetLater
    T.forgetLater = setmetatable({}, { __mode = "k" })
    for frame in pairs(waiting) do ns.Try("forget held", T.Forget, frame) end
  end
end

-- Repaints every painted frame, re-fonts styled text, re-tints remembered regions and tells the listeners.
function T.Refresh()
  T.Repaint()
  T.RefreshText()
  refreshTints()
  applyFontObjects()
  T.ApplyStandardFonts()
  T.RepaintLabelFonts()
  repaintArt()
  reSnap()
  local count = #listeners
  for i = 1, count do listeners[i]() end
end

-- The faction look ---------------------------------------------------------------------

-- Your faction for the faction look ("Alliance" or "Horde"), or nil when it's off or you have none.
function T.Faction()
  if T.Settings().faction == "off" or not ns.FactionArt then return nil end
  local faction = ns.FactionArt.Faction()
  return faction ~= "none" and faction or nil
end

-- The faction's heading font, or nil (look not "auto", no faction, another font chosen, a client using
-- the game's font, or one whose script the heading fonts lack).
function T.HeadingFont()
  local s, faction = T.Settings(), T.Faction()
  if not faction or s.faction ~= "auto" or s.font ~= "" or useClientFont(s) or LATIN_HEADING_MISSING[locale()] then return nil end
  return T.FONTS[faction:lower()]
end

-- Paints a crest texture: your faction's crest in its color, hidden while the look is off.
function T.PaintCrest(t)
  local crest = T.CRESTS[T.Faction() or ""]
  t:SetShown(crest ~= nil)
  if not crest then return end
  t:SetTexture(T.MEDIA .. "Art\\" .. crest[1])
  T.Tint(t, crest[2], t.vgAlpha)
end

-- A size x size crest on a frame (at an optional alpha), following the faction look as it changes.
function T.Crest(parent, size, layer, alpha)
  local t = parent:CreateTexture(nil, layer or "ARTWORK")
  t:SetSize(size, size)
  t.vgAlpha = alpha
  crests[t] = true
  T.PaintCrest(t)
  return t
end

-- How far the brackets and the rule sit in from the window's edge (units), and the bracket's size.
T.ORNAMENT_INSET, T.ORNAMENT_SIZE = 3, 24
-- How many frame levels the brackets sit above their window, so a list, an inset or a portrait at a corner never
-- covers them.
T.ORNAMENT_LIFT = 20

-- Corner point -> the suffix of its bracket file: the bracket is lit from the top left at every corner, so each
-- corner is its own image (not the top left one flipped), at two bakes (32 and 64 texels).
T.ORNAMENT_KEYS = { TOPLEFT = "TL", TOPRIGHT = "TR", BOTTOMLEFT = "BL", BOTTOMRIGHT = "BR" }
-- From this many screen pixels per unit the bracket uses its 64-texel bake (24 units shown is then 36 px or more).
T.ORNAMENT_BAKE_FROM = 1.5

-- The bracket file (under Media/Textures) for a corner point at the bake the current scale needs.
function T.OrnamentCornerArt(point)
  local bake = T.PixelsPerUnit() >= T.ORNAMENT_BAKE_FROM and 64 or 32
  return "OrnamentCorner" .. bake .. T.ORNAMENT_KEYS[point]
end

-- The frame the brackets are drawn on: over the frame's whole panel (its T.Padding out past the frame, where a game
-- window's panel reaches) and T.ORNAMENT_LIFT levels above it, so the window's own child frames never hide them. A
-- game window's level can be secret; the holder then keeps the level it was made with, one above its window.
local function cornerHolder(frame)
  local pad, holder = T.Padding(frame), CreateFrame("Frame", nil, frame)
  holder:SetPoint("TOPLEFT", -pad, pad)
  holder:SetPoint("BOTTOMRIGHT", pad, -pad)
  local level = ns.PlainNumber(frame:GetFrameLevel())
  if level then holder:SetFrameLevel(level + T.ORNAMENT_LIFT) end
  return holder
end

-- Four corner brackets just inside a frame's panel corners; out.corner remembers each one's point for its file.
local function cornerBrackets(frame)
  local out, holder = { corner = {} }, cornerHolder(frame)
  for point in pairs(T.ORNAMENT_KEYS) do
    local t = holder:CreateTexture(nil, "OVERLAY")
    t:SetSize(T.ORNAMENT_SIZE, T.ORNAMENT_SIZE)
    t:SetPoint(point, holder, point, outward(point, -T.ORNAMENT_INSET))
    out[#out + 1], out.corner[t] = t, point
  end
  return out
end

-- The rule motif (the elongated diamond in a header rule's middle): its size in units, and how far from the middle
-- the two lines stop (the diamond's tips run out to there). At a pixel-perfect scale (one screen pixel per unit)
-- the 64-texel bake lands one texel on each pixel, so it stays crisp there.
T.ORNAMENT_RULE = { width = 64, height = 16, reach = 30 }

-- The rule motif's file (under Media/Textures) at the bake the current scale needs (the bracket's switch point).
function T.OrnamentRuleArt()
  return "OrnamentRule" .. (T.PixelsPerUnit() >= T.ORNAMENT_BAKE_FROM and 128 or 64)
end

-- The rule's two one-pixel lines along the bottom of an anchor, each running from the anchor's edge in to the motif.
-- The rule's pieces belong to the anchor, not the window: a header is a child frame, so it draws over its window's
-- own textures and would hide them.
local function ruleLines(anchor)
  local left, right = solid(anchor, "OVERLAY", 0, "divider"), solid(anchor, "OVERLAY", 0, "divider")
  left:SetPoint("BOTTOMLEFT", anchor, "BOTTOMLEFT", 12, 0)
  left:SetPoint("BOTTOMRIGHT", anchor, "BOTTOM", -T.ORNAMENT_RULE.reach, 0)
  right:SetPoint("BOTTOMLEFT", anchor, "BOTTOM", T.ORNAMENT_RULE.reach, 0)
  right:SetPoint("BOTTOMRIGHT", anchor, "BOTTOMRIGHT", -12, 0)
  return left, right
end

-- The rule motif, centred on the bottom edge of an anchor (half of it below); PaintOrnament gives it its file.
local function ruleMotif(anchor)
  local mid = anchor:CreateTexture(nil, "OVERLAY")
  mid:SetSize(T.ORNAMENT_RULE.width, T.ORNAMENT_RULE.height)
  mid:SetPoint("CENTER", anchor, "BOTTOM")
  return mid
end

-- A one-pixel rule along the bottom of an anchor (a header) with a diamond motif in its middle.
local function headerRule(anchor)
  local left, right = ruleLines(anchor)
  local mid = ruleMotif(anchor)
  return { left, right, mid, rule = { left, right }, motif = mid }
end

-- Whether ornaments show: the ornaments setting or a variant that brings them. High contrast (a flat variant)
-- shows none: decoration is the first thing it drops.
function T.OrnamentsOn()
  local variant = T.Variant() or T.NO_VARIANT
  return (T.Settings().ornaments == true or variant.ornaments == true) and not variant.flat
end

-- Shows or hides a window's ornament with the ornaments setting and paints it in the accent's dim variant.
function T.PaintOrnament(frame, o)
  local on = T.OrnamentsOn()
  for _, t in ipairs(o) do
    t:SetShown(on)
    T.Tint(t, "accentDim")
  end
  for _, t in ipairs(o.rule or {}) do t:SetHeight(T.Pixel(frame)) end
  for t, point in pairs(o.corner or {}) do t:SetTexture(T.Texture(T.OrnamentCornerArt(point))) end
  if o.motif then o.motif:SetTexture(T.Texture(T.OrnamentRuleArt())) end
end

-- Gives a large window an ornament (#238), once: kind "corners" (four brackets) or "rule" (a rule
-- along the bottom of `anchor`, its header). One per window; never on combat frames. Off with the ornaments setting.
-- Every Vanguard window (ns.WindowTitle) and every game window Vanguard skins (GW.Skin) gets the corners.
function T.Ornament(frame, kind, anchor)
  if ornaments[frame] then return end
  ornaments[frame] = kind == "rule" and headerRule(anchor or frame) or cornerBrackets(frame)
  T.PaintOrnament(frame, ornaments[frame])
end

-- A UI scale or screen change can move the brackets and the rule motif to the other bake.
T.OnScale(function()
  T.EachTried("repaint ornament", ornaments, T.PaintOrnament)
end)

-- Sets the accent color (0-1 components) and repaints; a picked accent no longer follows the class.
function T.SetAccent(r, g, b)
  local s = T.Settings()
  s.accent, s.accentClass = { r, g, b }, false
  T.Refresh()
end

-- Puts the accent back to its default (brass) and repaints; it no longer follows the class.
function T.ResetAccent()
  local s = T.Settings()
  s.accent, s.accentClass = ns.Copy(DEFAULTS.accent), false
  T.Refresh()
end

-- Your class colour as r, g, b (the client's own class colours, never a token), or nothing when the client hides
-- your class, has no colour for it or cannot say your class at all.
function T.ClassColor()
  if not UnitClass then return end
  local _, class = UnitClass("player")
  local c = not ns.IsSecret(class) and type(RAID_CLASS_COLORS) == "table" and RAID_CLASS_COLORS[class]
  if c then return c.r, c.g, c.b end
end

-- Makes the accent follow your class colour, through the accent setting itself (so the accent's text and dim shades,
-- every painted frame and the profile's export follow), and repaints. False when the class colour isn't known.
---@return boolean followed
function T.SetClassAccent()
  local s, r, g, b = T.Settings(), T.ClassColor()
  if not r then return false end
  s.accent, s.accentClass = { r, g, b }, true
  T.Refresh()
  return true
end

-- Gives an accent that follows the class this character's colour, without repainting: a profile shared by several
-- characters gives each its own. It looks at the saved theme first, so a profile that was reset or never chose the
-- class accent gets no theme table filled in. True when the accent changed.
---@return boolean changed
function T.TakeClassAccent()
  local saved, r, g, b = ns.Profile().theme, T.ClassColor()
  if not (type(saved) == "table" and saved.accentClass == true and r) then return false end
  local s = T.Settings()
  local a = s.accent
  if a[1] == r and a[2] == g and a[3] == b then return false end
  s.accent = { r, g, b }
  return true
end
ns.OnProfileChanged(ns.Guard("class accent", T.TakeClassAccent))

-- At login the accent takes this character's colour, and repaints when that changed it.
function T.FollowClassAccent()
  if T.TakeClassAccent() then T.Refresh() end
end
ns.On("PLAYER_LOGIN", T.FollowClassAccent)

-- Puts every theme setting back to its default and repaints.
function T.Reset()
  ns.Profile().theme = nil
  T.Refresh()
end

-- Motion and sound --------------------------------------------------------------------

-- Motion: fades, rises and glides keep their state here (Lua allows 200 top-level locals).
do
-- A frame's (or texture's) alpha animation (made once, eased out: fast, then settling), or
-- false when the client can't animate it.
local function fader(frame)
  if vgFader[frame] ~= nil then return vgFader[frame] end
  local group = frame.CreateAnimationGroup and frame:CreateAnimationGroup()
  local alpha = group and group.CreateAnimation and group:CreateAnimation("Alpha")
  if alpha then group:SetToFinalAlpha(true) alpha:SetSmoothing("OUT") end
  vgFader[frame] = alpha and { group = group, alpha = alpha, frame = frame } or false
  return vgFader[frame]
end

-- Fades in progress (weak): T.CapFadesInFight shortens the long ones when a fight starts.
T.PLAYING_FADES = setmetatable({}, { __mode = "k" })

-- Plays an alpha change from -> to over seconds, then runs done.
local function playFade(f, from, to, seconds, done)
  f.group:Stop()
  f.to, f.seconds, f.done, T.PLAYING_FADES[f] = to, seconds, done, true
  f.alpha:SetFromAlpha(from)
  f.alpha:SetToAlpha(to)
  f.alpha:SetDuration(seconds)
  f.group:SetScript("OnFinished", ns.Guard("fade done", function() T.PLAYING_FADES[f], f.out = nil, false f.done() end))
  f.group:Play()
end

-- The fader to use, or nil when motion is off (Reduce motion, or no animation support).
local function activeFader(frame)
  return not T.Settings().reduceMotion and fader(frame) or nil
end

-- The longest a fade lasts in combat, in seconds: mid-fight nothing lingers
-- on screen or keeps you waiting on it (docs/THEME.md, Motion and sound).
T.COMBAT_FADE = 0.15

-- How long a fade lasts: seconds (0.12 by default), at most T.COMBAT_FADE in combat.
function T.FadeTime(seconds)
  local t = seconds or 0.12
  if ns.Fighting() then return math.min(t, T.COMBAT_FADE) end
  return t
end

-- Shows a frame, fading it in (0.12 s by default, at most 0.15 s in combat)
-- unless motion is off. Only for frames that aren't protected: animations
-- never move secure frames. It fades up to the frame's mover opacity, and from where
-- the frame is when it turns back from a fade-out.
function T.FadeIn(frame, seconds)
  local f = activeFader(frame)
  -- Goes on from the frame's alpha while one of its fades plays (as the game's own fades do), else from 0.
  local from = f and (f.group:IsPlaying() and ns.PlainNumber(frame:GetAlpha()) or 0)
  frame:Show()
  if not f then return frame:SetAlpha(1) end
  f.out = false
  playFade(f, from, ns.MoverOpacity(frame), T.FadeTime(seconds), function() frame:SetAlpha(1) end)
end

-- True while a fade-out of the frame plays (a second close leaves the first to finish).
function T.FadingOut(frame)
  local f = vgFader[frame]
  return f and f.out and f.group:IsPlaying() or false
end

-- Fades a frame out (as long as T.FadeIn), from the alpha it has, then hides it (and runs done);
-- at once when motion is off. While one fade-out plays, another call leaves it be and its done runs
-- when that fade ends, after the first call's.
function T.FadeOut(frame, seconds, done)
  local f = activeFader(frame)
  -- Hides the frame, restores its alpha for next time, and tells the caller.
  local finish = function() frame:Hide() frame:SetAlpha(1) if done then done() end end
  if not f or not frame:IsShown() then return finish() end
  if T.FadingOut(frame) then
    local first = f.done
    f.done = done and function() first() done() end or first
    return
  end
  playFade(f, ns.PlainNumber(frame:GetAlpha()) or 1, 0, T.FadeTime(seconds), finish)
  f.out = true
end

-- When a fight starts, a fade still playing for longer than T.COMBAT_FADE goes on from where
-- the frame is and ends within T.COMBAT_FADE (the cap holds for a fade begun before the fight).
function T.CapFadesInFight()
  for f in pairs(T.PLAYING_FADES) do
    if f.seconds > T.COMBAT_FADE and f.group:IsPlaying() then
      playFade(f, ns.PlainNumber(f.frame:GetAlpha()) or f.to, f.to, T.COMBAT_FADE, f.done)
    end
  end
end
ns.On("PLAYER_REGEN_DISABLED", T.CapFadesInFight)

-- How a window opens and closes (#257): seconds to open and to close, and how many screen
-- pixels it rises into place as it opens.
T.WINDOW_OPEN, T.WINDOW_CLOSE, T.WINDOW_RISE = 0.13, 0.1, 4

-- Each window's open animation (weak; kept off the frame, which may be one of the game's).
local riserOf = setmetatable({}, { __mode = "k" })

-- Adds an animation of a kind to group, at a place in its order, lasting seconds.
local function step(group, kind, order, seconds)
  local a = group:CreateAnimation(kind)
  a:SetOrder(order)
  a:SetDuration(seconds)
  return a
end

-- A window's open animation (made once), or false when the client can't animate it: a drop
-- (at once), then a rise back to its spot while it fades in, eased out.
local function riser(frame)
  if riserOf[frame] ~= nil then return riserOf[frame] end
  local group = frame.CreateAnimationGroup and frame:CreateAnimationGroup()
  local r = group and group.CreateAnimation and { group = group, drop = step(group, "Translation", 1, 0),
    rise = step(group, "Translation", 2, T.WINDOW_OPEN), alpha = step(group, "Alpha", 2, T.WINDOW_OPEN) } or false
  if r then r.rise:SetSmoothing("OUT") r.alpha:SetSmoothing("OUT") end
  riserOf[frame] = r
  return r
end

-- Windows this file has put through a frame buffer (weak).
local bufferedOn = setmetatable({}, { __mode = "k" })

-- Draws a window through its own frame buffer (#239) while it fades, when the frameBuffer setting
-- is on and the client has SetIsFrameBuffer, so overlapping translucent borders don't ghost.
local function buffer(frame)
  if T.Settings().frameBuffer and frame.SetIsFrameBuffer then
    frame:SetIsFrameBuffer(true)
    bufferedOn[frame] = true
  end
end

-- Turns a window's frame buffer off if this file turned it on, whatever the switch says now (it may
-- have been turned off mid-fade), so a window reopened mid-close isn't left buffered while idle.
local function unbuffer(frame)
  if not bufferedOn[frame] then return end
  frame:SetIsFrameBuffer(false)
  bufferedOn[frame] = nil
end

-- Plays a window's open animation from px below its spot, buffered until it ends.
local function playRise(frame, r, px)
  r.group:Stop() r.drop:SetOffset(0, -px) r.rise:SetOffset(0, px)
  r.alpha:SetFromAlpha(0) r.alpha:SetToAlpha(1)
  buffer(frame)
  r.group:SetScript("OnFinished", ns.Guard("window frame buffer", function() unbuffer(frame) end))
  r.group:Play()
end

-- Opens a window (#257): shown, fading in as it rises T.WINDOW_RISE screen pixels into its own
-- spot (so it ends on the pixel grid); at once in combat or with Reduce motion.
function T.OpenWindow(frame)
  local r = not T.Settings().reduceMotion and not ns.Fighting() and riser(frame)
  T.StopFade(frame)
  frame:Show()
  if r then playRise(frame, r, T.Pixel(frame) * T.WINDOW_RISE) end
end

-- Closes a window (#257): fades it out over T.WINDOW_CLOSE, then hides it and runs done.
function T.CloseWindow(frame, done)
  if riserOf[frame] then riserOf[frame].group:Stop() end
  buffer(frame)
  T.FadeOut(frame, T.WINDOW_CLOSE, function() unbuffer(frame) if done then done() end end)
end

-- How long a button's hover takes to ease in and out (#257), in seconds; capped in combat like any fade.
T.HOVER_IN, T.HOVER_OUT = 0.1, 0.13

-- Eases one hover texture's alpha to `to` from where it is now; at once with Reduce motion, or when `now`.
local function easeTo(t, to, now)
  local f = not now and activeFader(t)
  if f then return playFade(f, t:GetAlpha(), to, T.FadeTime(to == 1 and T.HOVER_IN or T.HOVER_OUT), function() t:SetAlpha(to) end) end
  T.StopFade(t)
  t:SetAlpha(to)
end

-- Buttons whose hover look is held on while their menu is open (weak).
local heldHover = setmetatable({}, { __mode = "k" })

-- Eases a button's hover look (every texture of its fill, and its line) in (on, while it is enabled) or
-- out, from where it is now; at once with Reduce motion, or when `now` (the button was hidden).
-- A held button (T.HoldHover) keeps it until it is let go.
function T.EaseHover(button, on, now)
  local h = hoverOf[button]
  if not h then return end
  local to = (on or heldHover[button]) and isEnabled(button) and 1 or 0
  for _, t in ipairs(h.fill.textures) do easeTo(t, to, now) end
  easeTo(h[2], to, now)
end

-- Holds a button's hover look on (a dropdown while its menu is open, even with the mouse gone) or lets it go
-- (easing out unless the mouse is still over it). A button with no T.Button hover parts (the options strip's More tab,
-- whose wash is a HIGHLIGHT texture) has its highlight locked instead, as Blizzard's dropdown keeps a button lit.
function T.HoldHover(button, on)
  heldHover[button] = on and true or nil
  if hoverOf[button] == nil and button.LockHighlight ~= nil then
    if on then button:LockHighlight() else button:UnlockHighlight() end
    return
  end
  T.EaseHover(button, on == true or (button.IsMouseOver ~= nil and button:IsMouseOver() == true))
end

-- How long a switch knob or slider thumb glides to its new spot, in seconds (docs/THEME.md, Fades and flashes).
T.KNOB_EASE = 0.1
-- Per owner (weak): { x = where it is now, from, to, t, frame = the ticker }.
local glides = setmetatable({}, { __mode = "k" })

-- One tick of a glide: eased out, applying the position; the ticker stops at the end.
local function glideStep(g, dt, apply)
  g.t = g.t + dt
  local p = math.min(1, g.t / T.KNOB_EASE)
  g.x = g.from + (g.to - g.from) * (1 - (1 - p) * (1 - p))
  apply(g.x)
  if p >= 1 then g.frame:SetScript("OnUpdate", nil) end
end

-- True when a glide must not animate: Reduce motion, or a fight (docs/THEME.md, Motion and sound).
local function glideOff()
  return T.Settings().reduceMotion or ns.Fighting()
end

-- Moves something (a knob, a thumb) to `to`, calling apply(x) with each position on the way: a 0.1 s ease out, or
-- one call at once on the first placement, with `now`, with Reduce motion, and in combat. `key` (the owner) remembers where it is.
function T.Glide(key, to, apply, now)
  local g = glides[key] or { x = to }
  glides[key] = g
  if g.frame then g.frame:SetScript("OnUpdate", nil) end
  if now or g.x == to or glideOff() then g.x = to return apply(to) end
  g.from, g.to, g.t = g.x, to, 0
  g.frame = g.frame or CreateFrame("Frame")
  g.frame:SetScript("OnUpdate", function(_, dt) glideStep(g, dt, apply) end)
end

-- Stops a fade in progress and leaves the frame fully visible.
function T.StopFade(frame)
  local f = vgFader[frame]
  if f then f.group:SetScript("OnFinished", nil) f.group:Stop() f.out, T.PLAYING_FADES[f] = false, nil end
  unbuffer(frame)
  frame:SetAlpha(1)
end
end

-- Interface sounds by use -> the client's SOUNDKIT name.
local SOUNDS = {
  on = "IG_MAINMENU_OPTION_CHECKBOX_ON", off = "IG_MAINMENU_OPTION_CHECKBOX_OFF",
  page = "IG_CHARACTER_INFO_TAB", open = "IG_MAINMENU_OPEN", close = "IG_MAINMENU_CLOSE",
  -- An alert you asked for (Chat watch): the whisper sound (Mainline/SoundKitConstants.lua, 3081).
  alert = "TELL_MESSAGE",
}

-- Plays one of the client's own interface sounds, unless sounds are off.
function T.Sound(use)
  local kit = type(SOUNDKIT) == "table" and SOUNDKIT[SOUNDS[use] or ""]
  if T.Settings().sounds and kit and type(PlaySound) == "function" then PlaySound(kit) end
end

-- State cues --------------------------------------------------------------------------

-- Short alpha cues on Vanguard's own textures (never a secure frame): each is a chain of steps no longer than
-- T.COMBAT_FADE, so it is the same in a fight. `loop` shapes breathe until stopped.
do
local vgCue = ns.FrameState("vgCue")
local vgRing = ns.FrameState("vgRing")

T.CUE = {
  edge = { levels = { 0, 1, 0 }, step = 0.1 },
  flash = { levels = { 0, 0.6, 0 }, step = 0.06 },
  breath = { levels = { 0.45, 0.7, 1, 0.7, 0.45 }, step = 0.15, loop = true },
  slow = { levels = { 0.2, 0.3, 0.45, 0.6, 0.75, 0.9, 1, 0.9, 0.75, 0.6, 0.45, 0.3, 0.2 }, step = 0.15, loop = true },
}

-- Whether cues play: the kit's switch is on and Reduce motion is off.
function T.CuesOn()
  local s = T.Settings()
  return s.motionCues == true and not s.reduceMotion
end

-- What a cue does when its group ends or loops: a one-shot hides the texture, a loop stops once cues are off.
local function wireGroup(group, tex, shape)
  if shape.loop then
    return group:SetScript("OnLoop", ns.Guard("cue loop", function() if not T.CuesOn() then group:Stop() end end))
  end
  group:SetScript("OnFinished", ns.Guard("cue done", function() tex:Hide() end))
end

-- The alpha group of a shape on a texture: one Alpha animation per step, or false where the client can't animate.
local function buildGroup(tex, shape)
  local group = tex.CreateAnimationGroup and tex:CreateAnimationGroup()
  if not group then return false end
  group:SetLooping(shape.loop and "REPEAT" or "NONE")
  for i = 2, #shape.levels do
    local step = group:CreateAnimation("Alpha")
    step:SetOrder(i - 1) step:SetDuration(shape.step)
    step:SetFromAlpha(shape.levels[i - 1]) step:SetToAlpha(shape.levels[i])
  end
  wireGroup(group, tex, shape)
  return group
end

-- The texture's group for a cue name, made once.
local function groupFor(tex, name)
  local made = vgCue[tex] or {}
  vgCue[tex] = made
  if made[name] == nil then made[name] = buildGroup(tex, T.CUE[name]) end
  return made[name]
end

-- A texture, or a glow ring (a list of textures), as a list.
local function listOf(parts)
  return parts.SetShown and { parts } or parts
end

-- Plays a cue once on a texture or a glow ring, then hides it. Nothing with cues off.
function T.PlayCue(parts, name)
  if not T.CuesOn() then return end
  for _, tex in ipairs(listOf(parts)) do
    local group = groupFor(tex, name)
    if group then tex:Show() group:Stop() group:Play() end
  end
end

-- Starts (on) or stops a looping cue on a texture or a glow ring; started only with cues on. The caller shows or
-- hides the ring itself.
function T.LoopCue(parts, name, on)
  for _, tex in ipairs(listOf(parts)) do
    local group = groupFor(tex, name)
    if group and not on then group:Stop() end
    if group and on and T.CuesOn() and not group:IsPlaying() then group:Play() end
  end
end

-- A cue's ring for a frame: on a painted HUD frame with a role (the unit frames, which the HUD look shapes), an
-- outline that follows its plate (corner.cueOutline), as a one-item list of its holder; else a glow ring of `size`.
-- Returns the list and the textures to tint.
local function newCueRing(frame, size)
  local entry = painted[frame]
  if not (entry and entry.opts.role) then
    local glow = T.Glow(frame, size)
    return glow, glow
  end
  local cue = corner.cueOutline(frame)
  entry.cues = entry.cues or {}
  entry.cues[#entry.cues + 1] = cue
  corner.placeCue(frame, entry, cue, entry.geo)
  return { cue.holder }, corner.cuePieces(cue)
end

-- A cue outline's textures: its edges and corner pieces.
function corner.cuePieces(cue)
  local list = {}
  for _, t in pairs(cue.edges) do list[#list + 1] = t end
  for _, t in pairs(cue.corners) do list[#list + 1] = t end
  return list
end

-- The textures each cue ring draws with (weak): ring list -> textures, for T.CueColor.
local cueTextures = setmetatable({}, { __mode = "k" })

-- A hidden ring round a frame for one cue (newCueRing: an outline on a shaped HUD frame, a glow elsewhere), tinted
-- with a theme token (left as it is without one), made once. Show, hide and animate the list's items.
function T.CueRing(frame, name, token, size)
  local rings = vgRing[frame] or {}
  vgRing[frame] = rings
  if not rings[name] then
    local list, textures = newCueRing(frame, size)
    rings[name], cueTextures[list] = list, textures
    for _, tex in ipairs(textures) do if token then T.Tint(tex, token) end end
  end
  return rings[name]
end

-- Colours every texture of a cue ring (T.CueRing) with r, g, b, a as they are (a value the client hides included).
function T.CueColor(cue, r, g, b, a)
  for _, tex in ipairs(cueTextures[cue] or cue) do tex:SetVertexColor(r, g, b, a) end
end

-- One flash over a button's cooldown area each time its cooldown widget finishes (the widget's own
-- OnCooldownDone, hooked, never polled), when allowed(button) says so. Returns the flash texture.
function T.ReadyFlash(button, cooldown, allowed)
  local tex = button:CreateTexture(nil, "OVERLAY", nil, 6)
  tex:SetAllPoints(cooldown)
  tex:SetTexture(T.WHITE)
  tex:SetBlendMode("ADD")
  T.Tint(tex, "accentText")
  tex:Hide()
  cooldown:HookScript("OnCooldownDone", ns.Guard("cooldown ready", function()
    if allowed(button) then T.PlayCue(tex, "flash") end
  end))
  return tex
end
end

-- Pixel-perfect scale ----------------------------------------------------------------

-- The whole multiple that keeps things no smaller than 1080p's: 1 below 1890 pixels tall, 2 from 1890 (4K), 3 from 2970.
function T.AutoPixelMultiple(h)
  return math.max(1, math.floor(h / 1080 + 0.25))
end

-- The pixel-perfect scale the settings pick: 768 / screen height times the whole multiple
-- (pixelMultiple: 2 makes one UI unit two screen pixels; 0 or unset picks one for the screen).
function T.PixelScale()
  local n = T.Settings().pixelMultiple or 0
  if n == 0 then n = T.AutoPixelMultiple(screenHeight()) end
  return T.PixelPerfectScale() * math.max(1, math.floor(n))
end

-- Repaints everything and rounds pixel-sized frames again for the screen now (T.ScreenKey), unless all of it is
-- sized for this screen already: the client sends its screen and scale events at every login and loading screen
-- with nothing changed, and walking every painted frame for those ran past the client's time limit for one script
-- inside a dungeon ("script ran too long").
function T.SizeForScreen()
  if T.ScreenKey() == T.sizedFor then return end
  T.Refresh()
  T.Rescale()
  T.sizedFor = T.ScreenKey()
end

-- Sets UIParent to the pixel-perfect scale when that setting is on, out of
-- combat, then resizes every border and rounds pixel-sized frames again (T.SizeForScreen).
function T.ApplyScale()
  if not T.Settings().pixelScale then return end
  ns.OutOfCombat(function()
    if not T.Settings().pixelScale then return end
    UIParent:SetScale(T.PixelScale())
    T.SizeForScreen()
  end, "pixel scale")
end

-- Turns the pixel-perfect scale on (applies now) or off (the client's own
-- scale returns at the next reload).
function T.SetPixelScale(on)
  T.Settings().pixelScale = on == true
  T.ApplyScale()
end

-- Puts UIParent back at the pixel-perfect scale at once when that setting is on, out of a fight (in one its scale is
-- protected): the client may have put its own scale back with the event, and a frame painted before the next frame
-- would be sized for that one.
function T.HoldScale()
  if T.Settings().pixelScale and not ns.InCombat() then UIParent:SetScale(T.PixelScale()) end
end

-- The client says the screen size or its UI scale changed: ours is held at once (T.HoldScale), then everything is
-- sized again once a frame however many of the two events arrive, and only when the screen did change
-- (T.SizeForScreen: with ours held, the events of a login or a loading screen change nothing). A screen that is not
-- the one everything is sized for when that frame comes (a real change, or ours put aside again after the hold) is
-- forgotten first, so what was built meanwhile is sized again even if T.ApplyScale then puts the screen back. In a
-- fight ours waits (T.ApplyScale), and the frames are sized for the client's scale until it ends.
local function onScaleChanged()
  T.HoldScale()
  ns.Soon("screen change", function()
    if T.ScreenKey() ~= T.sizedFor then T.sizedFor = nil end
    T.ApplyScale()
    T.SizeForScreen()
  end)
end

-- Refreshes once for what the walks left held (T.Held), once aura information is plain again. The note is cleared
-- first, so a region still held during this refresh is noted again for the next catch-up.
function T.CatchUpHeld()
  if not T.heldBack or ns.AurasSecret() then return end
  T.heldBack = nil
  T.ForgetHeld()
  T.Refresh()
end

-- A restriction on addons changed: looked at on the next frame (during the event the client reports none active,
-- RestrictedActionsDocumentation.lua IsAddOnRestrictionActive).
ns.On("ADDON_RESTRICTION_STATE_CHANGED", function() ns.Soon("theme held", T.CatchUpHeld) end)
ns.On("PLAYER_LOGIN", T.ApplyScale)
-- A client that settles its scale or screen between this file's load and login: what was painted before is sized
-- again here, once, and the login's own screen events then find nothing changed.
ns.On("PLAYER_LOGIN", function() T.SizeForScreen() end)
ns.On("UI_SCALE_CHANGED", onScaleChanged)
ns.On("DISPLAY_SIZE_CHANGED", onScaleChanged)

-- r, g, b (0-1) from a preset name, "rrggbb" or "#rrggbb"; nil otherwise.
function T.ParseColor(text)
  local preset = T.PRESETS[ALIASES[text] or text]
  if preset then
    return preset[1], preset[2], preset[3]
  end
  return T.ParseHex(text)
end

-- r, g, b (0-1) from "rrggbb" or "#rrggbb"; nil if it isn't a hex color.
function T.ParseHex(text)
  local hex = type(text) == "string" and text:match("^#?(%x%x%x%x%x%x)$")
  if not hex then
    return nil
  end
  return tonumber(hex:sub(1, 2), 16) / 255, tonumber(hex:sub(3, 4), 16) / 255, tonumber(hex:sub(5, 6), 16) / 255
end

-- How many frames are painted (for /vg status and tests).
function T.PaintedCount()
  local n = 0
  for _ in pairs(painted) do
    n = n + 1
  end
  return n
end
