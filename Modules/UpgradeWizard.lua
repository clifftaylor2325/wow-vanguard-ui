-- The stat weights wizard (Gear upgrades, /vg weights wizard): one panel with a slider
-- for every stat Gear upgrades knows, for the weights in use (the kind of character your
-- class and the Weigh stats for role make). The stats that kind values come first, the
-- biggest first, then the rest by name. Nothing is saved until Save; Cancel and closing
-- change nothing; Defaults puts the sliders back to the kind's defaults. On a client whose
-- items have them (WoW Forever), boxes over the sliders take the hit, expertise and defense caps. /vg weights and
-- its set, reset, export and import stay.

local ADDON, ns = ...
local L = ns.L

local T, W, UW = ns.Theme, ns.Widgets, ns.UpgradeWeights
local UP = ns.GetModule("Upgrades")

local WZ = {}
UP.Wizard = WZ

local WIDTH, HEIGHT, BOX_WIDTH = 460, 440, 60
-- A stat's row is the list's width: the dialog less its insets and the thumb's gutter. Its slider takes what its
-- exact-value box (BOX_WIDTH, a gap away) leaves.
local ROW_WIDTH = WIDTH - 2 * T.SPACE.pad - T.SPACE.col
local SLIDER_WIDTH = ROW_WIDTH - BOX_WIDTH - T.SPACE.gap
-- What the wizard calls each stat (the keys of ns.UpgradeWeights.STATS).
WZ.LABELS = {
  STR = L["Strength"], AGI = L["Agility"], STA = L["Stamina"], INT = L["Intellect"], SPI = L["Spirit"], ARMOR = L["Armor"],
  AP = L["Attack power"], RAP = L["Ranged attack power"], SP = L["Spell power"], MP5 = L["Mana per 5 seconds"],
  CRIT = L["Crit rating"], HIT = L["Hit rating"], HASTE = L["Haste rating"], EXP = L["Expertise"], ARP = L["Armor penetration"],
  DEF = L["Defense"], DODGE = L["Dodge"], PARRY = L["Parry"], BLOCK = L["Block rating"], BLOCKVALUE = L["Block value"], DPS = L["Weapon damage per second"],
  -- Retail's own.
  MASTERY = L["Mastery"], VERS = L["Versatility"], ILVL = L["Item level"],
}

local frame
-- kind and role: the kind of character and the role the weights are for; draft: stat -> weight; stats: every stat, in slider order;
-- caps: stat -> the cap in its box (0: none).
local state = { kind = "strength", role = "damage", draft = {}, stats = {}, caps = {} }

-- Every stat, the ones the kind values first (biggest default weight first), then the rest by name.
function WZ.Order(kind)
  local out, defaults = {}, UW.KINDS[kind]
  for short in pairs(UW.STATS) do out[#out + 1] = short end
  table.sort(out, function(a, b)
    local wa, wb = defaults[a] or 0, defaults[b] or 0
    if wa ~= wb then return wa > wb end
    return WZ.LABELS[a] < WZ.LABELS[b]
  end)
  return out
end

-- The caps in use for a kind, stat -> cap (0 for none).
local function capsOf(kind)
  local out = {}
  for _, short in ipairs(UW.CAP_STATS) do out[short] = UP.Cap(kind, short) end
  return out
end

-- The draft: the weights in use for the kind (the defaults with this profile's changes), and the kind's sliders.
local function loadWeights()
  local weights, kind = UP.Weights()
  state.kind, state.role, state.stats = kind, UP.Role(), WZ.Order(kind)
  state.draft, state.caps = weights, capsOf(kind)
end

-- The draft as the kind's bare defaults (the Defaults button; the same kind and sliders as loadWeights).
local function loadDefaults()
  loadWeights()
  state.draft, state.caps = ns.Copy(UW.KINDS[state.kind]), ns.Copy(UW.CAPS[state.kind] or {})
end

-- A weight rounded to two places (a slider's float noise never reaches the draft).
local function round(n)
  return math.floor(n * 100 + 0.5) / 100
end

-- Who the weights are for, as the lines name them: { kind, role }. The role is the one the draft was loaded for, not the
-- one picked since (Weigh stats for, a group role), so the caption and the saved line name what the panel holds.
local function whom()
  return { kind = UP.Word(state.kind), role = UP.Word(state.role) }
end

-- Saves the draft: the weights that differ from the kind's defaults (none: the defaults), and the caps. Stats this
-- client does not weigh (a profile from the other client keeps them) are carried over, as UP.Weights promises.
function WZ.Save()
  local changed, defaults = {}, UW.KINDS[state.kind]
  for short, n in pairs(state.draft) do if n ~= (defaults[short] or 0) then changed[short] = n end end
  for short, n in pairs(UP.Own(state.kind) or {}) do if not UW.STATS[short] then changed[short] = n end end
  UP.SetOwn(state.kind, next(changed) and changed or nil)
  for _, short in ipairs(UW.CAP_STATS) do UP.SetCap(state.kind, short, state.caps[short] or 0) end
  UP.Changed()
  ns.Chat(ns.Format(L["Stat weights saved for {kind} (role {role})."], whom()))
end

-- Re-reads every slider, the cap boxes (unless you're typing there) and the line naming who the weights are for.
local function refresh()
  frame.caption:SetText(ns.Format(L["Weights for {kind} (role {role}). The Weigh stats for choice under Gear upgrades picks the role; 0 makes a stat worthless."], whom()))
  for _, r in ipairs(frame.rows) do r:Refresh() end
  for short, box in pairs(frame.caps) do if not box:HasFocus() then box:SetText(tostring(state.caps[short] or 0)) end end
end

-- A slider's refresh that also names its stat and shows the exact weight in its box (unless you're typing there).
local function ownRefresh(base, i)
  -- Names the slider for its stat, fills its box, then refreshes it.
  return function(self)
    self.label:SetText(WZ.LABELS[state.stats[i]])
    if not self.box:HasFocus() then self.box:SetText(tostring(self.get())) end
    base(self)
  end
end

-- Takes the number typed in a slider's box (any finite number, past the slider's ends too); anything else puts the weight back.
local function typed(r)
  local text = r.box:GetText()
  local n = UP.ParseWeight(text)
  if n and text ~= tostring(r.get()) then r.exact(n) end
  r.box:ClearFocus()
  r:Refresh()
end

-- A box beside the slider for an exact weight; Enter or leaving the box takes it.
local function addBox(r, list)
  r.box = W.Input(list, BOX_WIDTH)
  r.box:SetPoint("LEFT", r, "RIGHT", T.SPACE.gap, 0)
  r.box:SetScript("OnEnterPressed", ns.Guard("type weight", function() typed(r) end))
  r.box:SetScript("OnEditFocusLost", ns.Guard("type weight", function() typed(r) end))
end

-- The slider for the stat at place i in the list, with its box.
local function sliderRow(list, i)
  local r = W.Slider(list, "", { min = 0, max = 3, step = 0.1 }, function() return state.draft[state.stats[i]] or 0 end, function(v) state.draft[state.stats[i]] = round(v) end, SLIDER_WIDTH)
  r:SetPoint("TOPLEFT", 0, -(i - 1) * T.ROW.height)
  W.ShrinkCaption(r)
  -- Takes a typed weight as it is: the slider's own setter rounds to two places for its float noise, not for the player's number.
  r.exact = function(v) state.draft[state.stats[i]] = v end
  addBox(r, list)
  r.Refresh = ownRefresh(r.Refresh, i)
  return r
end

-- What each cap's row says (its unit, and 0 for none).
WZ.CAP_LABELS = {
  HIT = L["Hit cap in per cent (0 for none)"], EXP = L["Expertise cap in per cent (0 for none)"],
  DEF = L["Defense cap in skill (0 for none)"],
}

-- Takes the cap typed in a stat's box (a finite number, 0 or more); anything else puts the cap back.
local function typedCap(short)
  local box, n = frame.caps[short], UP.ParseWeight(frame.caps[short]:GetText())
  if n then state.caps[short] = math.max(0, n) end
  box:ClearFocus()
  box:SetText(tostring(state.caps[short] or 0))
end

-- A cap's row, at place i under the caption: its label and a box for the cap, at the right where the sliders'
-- boxes are.
local function capRow(short, i)
  local box = W.Input(frame, BOX_WIDTH)
  box:SetPoint("TOPLEFT", frame.caption, "BOTTOMLEFT", ROW_WIDTH - BOX_WIDTH, -T.SPACE.gap - (i - 1) * (T.CONTROL_H + T.SPACE.gap))
  box:SetScript("OnEnterPressed", ns.Guard("type cap", function() typedCap(short) end))
  box:SetScript("OnEditFocusLost", ns.Guard("type cap", function() typedCap(short) end))
  local label = W.Text(frame, WZ.CAP_LABELS[short])
  label:SetPoint("RIGHT", box, "LEFT", -T.SPACE.gap, 0)
  label:SetWidth(ROW_WIDTH - BOX_WIDTH - T.SPACE.gap)
  frame.caps[short], frame.capLabels[short] = box, label
end

-- The cap rows under the caption, one per stat a cap can be set for on this client (none on Retail). Returns the
-- height they take.
local function addCaps()
  frame.caps, frame.capLabels = {}, {}
  for i, short in ipairs(UW.CAP_STATS) do capRow(short, i) end
  return #UW.CAP_STATS * (T.CONTROL_H + T.SPACE.gap)
end

-- The scrolling list with a slider per stat: a dialog scroll view under the caption (and the cap rows), over the
-- buttons, with the thumb in the right pad.
local function addList()
  local stats = #WZ.Order("caster")
  frame.view = ns.ScrollView(frame, { width = ROW_WIDTH })
  frame.view:SetPoint("TOPLEFT", frame.caption, "BOTTOMLEFT", 0, -(T.SPACE.gap + addCaps()))
  frame.view:SetPoint("BOTTOMRIGHT", -(T.SPACE.pad + T.SPACE.col), ns.DIALOG.foot)
  frame.view:Fit(T.ROW.height * stats)
  frame.list = frame.view.child
  for i = 1, stats do frame.rows[i] = sliderRow(frame.list, i) end
end

-- The buttons along the foot: Defaults on the left, Cancel and Save on the right.
local function addButtons()
  frame.save = W.Primary(frame, L["Save"], function() WZ.Save(); frame:Hide() end)
  frame.save:SetPoint("BOTTOMRIGHT", -T.SPACE.pad, T.SPACE.pad)
  frame.cancel = W.Button(frame, L["Cancel"], function() frame:Hide() end)
  frame.cancel:SetPoint("RIGHT", frame.save, "LEFT", -T.SPACE.gap, 0)
  frame.defaults = W.Button(frame, L["Defaults"], function() loadDefaults(); refresh() end)
  frame.defaults:SetPoint("BOTTOMLEFT", T.SPACE.pad, T.SPACE.pad)
end

-- Builds the dialog once: title, the line saying who it's for, the sliders and the buttons.
local function build()
  frame = ns.Dialog("Vanguard_WeightsWizard", WIDTH, HEIGHT)
  frame.title:SetText(L["Stat weights"])
  frame.rows = {}
  frame.caption = T.Text(W.Text(frame, ""), "small", "muted")
  frame.caption:SetPoint("TOPLEFT", T.SPACE.pad, -ns.DIALOG.head)
  frame.caption:SetWidth(WIDTH - 2 * T.SPACE.pad)
  addList()
  addButtons()
end

-- Why the wizard can't open before Gear upgrades has started: it is switched off under Modules, it was switched on in
-- a fight and starts when the fight ends, or its start failed (switching it off and on tries again).
function WZ.SayNotStarted()
  if not ns.ModuleEnabled("Upgrades") then return ns.Chat(L["Gear upgrades is switched off: turn it on under Modules first."]) end
  if ns.ModuleAwaitsFight("Upgrades") then return ns.Chat(L["Gear upgrades waits until the fight is over."]) end
  ns.Chat(L["Gear upgrades couldn't start: switch it off and on under Modules (/vg errors says why)."])
end

-- Hides the wizard when it was built (the module went off: its unsaved draft belongs to the profile that ran).
function WZ.Close()
  if frame then frame:Hide() end
end

-- Opens the wizard with the weights this profile uses now.
function WZ.Open()
  if not UP.settings then return WZ.SayNotStarted() end
  if not frame then build() end
  loadWeights()
  refresh()
  frame:Show()
end
