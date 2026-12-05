-- Key setup: a three-step window around a drawn keyboard that suggests a key for each of your class's spells and
-- writes them only when you press Apply. Step 1 asks whether to set up recommended keys, with your role and whether
-- your mouse has side buttons; step 2 shows the keyboard with the proposed keys (the None, Shift, Ctrl and Alt tabs,
-- the bar page for each stance or form, "Show what comes later", and a key pressed over the keyboard lights up and
-- says what it will do, casting nothing); step 3 lists every change with a tick box, warns when your keys are shared
-- by all your characters, has "Place new spells as I learn them" (Modules/KeybindsLearn.lua, told of the Apply), and
-- applies through the apply engine (Modules/KeybindsApply.lua). Opened from the Your
-- keys card on the Action bars page, and once after first-run setup (VanguardCharDB.keysOffer). WoW Forever only.
-- With a bar addon loaded, Vanguard's action bars off or the gamepad on, step 1 says why it changes nothing.

local ADDON, ns = ...

local L = ns.L
local T, W = ns.Theme, ns.Widgets
local KA, KL, KV, D = ns.KeybindsApply, ns.KeybindsLayouts, ns.KeysView, ns.KeybindsData

local WZ = {}
ns.KeybindsWizard = WZ

-- The window's size, its content's width and the room each step's parts take (units).
WZ.WIDTH, WZ.HEIGHT = 600, 600
local CONTENT_W = WZ.WIDTH - 2 * T.SPACE.pad
local SIZE = { caption = 18, question = 36, note = 48, line = 16, lines = 5, result = 32, intro = 34, footnote = 34 }
-- The steps, in order, with their titles.
WZ.STEPS = { { id = "start", title = L["Your keys"] }, { id = "preview", title = L["Here's what changes"] }, { id = "ready", title = L["Ready"] } }
-- How faint a key that doesn't change is drawn on the preview, so the new keys stand out.
local FADED = 0.55
-- The names of the pet keys' commands; a stance key is named after its form.
local COMMAND_NAMES = { BONUSACTIONBUTTON1 = L["Pet Attack"], BONUSACTIONBUTTON2 = L["Pet Follow"] }
-- What Not now and Keep my keys say once.
local NOT_NOW = L["Nothing has changed. You can open key setup again from Action bars, Your keys."]
-- Listeners told after a successful Apply, with the preset: WZ.onApply[#WZ.onApply + 1] = fn.
WZ.onApply = {}

-- State while the window is open: preset { class, role, sides }, step, tab, page, later (show what comes later),
-- entries and rows (the resolver's entries and what each will do, one row per entry: see planTicks), live (the plan
-- of the ticked entries), off ({ [entry id] = true } for an unticked change, by
-- entryId, so a plan worked out again keeps it), offKeys ({ [key] = true } for a key whose change that rebinds it
-- the player unticked, so a page that only becomes a change later stays unticked too), scope ("char" or "all"), lit (the chord pressed last), placeNew
-- (step 3's tick box for new spells), shown (the signature of the plan the list was last drawn from), shared (whether
-- the game shared the account's keys when step 3 was drawn, so the scope choice was or was not offered).
local state = { step = 1, tab = "none", page = 1, later = false, off = {}, offKeys = {}, scope = "char" }
WZ.state = state

-- Why key setup changes nothing here ------------------------------------------------------------

-- Whether the game's gamepad interface is on (InputUtil, where the client has it).
local function gamepad()
  return type(InputUtil) == "table" and type(InputUtil.IsGamepadUIEnabled) == "function" and InputUtil.IsGamepadUIEnabled() == true
end

-- Why key setup won't change keys on this character, as step 1 says it; nil when it will.
function WZ.Blocked()
  if not D.CLASSES[(state.preset or KL.Preset()).class] then return L["Key setup has no layout for your class yet."] end
  local bars = ns.GetModule("Coexist").Overlaps("ActionBars")
  if bars[1] then return ns.Format(L["You use {addon} for your bars, so Vanguard won't change your keys. Your keys on the Action bars page still shows what every key does."], { addon = bars[1].addon }) end
  local AB = ns.GetModule("ActionBars")
  if not (AB and AB.enabled) then return L["Vanguard's action bars are off, so key setup has no bars to put spells on."] end
  if gamepad() then return L["You play with a gamepad, so Vanguard won't change your keys."] end
end

-- Whether key setup offers keys on this character: WoW Forever, Vanguard's bars, no bar addon, no gamepad.
---@return boolean
function WZ.Offered()
  return ns.IsForever() and WZ.Blocked() == nil
end

-- Reading the plan ---------------------------------------------------------------------------------

-- The class's layout for the preset, or nil for a class key setup has none for.
local function classData()
  return state.preset and D.CLASSES[state.preset.class]
end

-- An entry's identity across plans: its key and its slot (key 1 repeats on the bar 1 pages) or its command.
local function entryId(entry)
  return entry.key .. "@" .. tostring(entry.slot or entry.command)
end

-- Whether the player unticked the change of the entry at position i of the plan (a tick box not given a row yet
-- has no i).
local function unticked(i)
  local entry = i and state.entries[i]
  return entry ~= nil and state.off[entryId(entry)] == true
end

-- Whether the entry at position i changes its key with the ticks as they are (an unticked change keeps its row, for
-- step 3's empty box).
local function changesKey(i)
  return KA.WRITES[state.rows[i].kind] and not unticked(i)
end

-- The entries the player kept ticked, in order: what Apply applies.
local function tickedEntries()
  local out = {}
  for i, entry in ipairs(state.entries) do
    if not unticked(i) then out[#out + 1] = entry end
  end
  return out
end

-- The row the entry at position i would get were it ticked back, the other ticks as they are: the plan of every
-- entry would assume the other unticked changes are made (a button they would take, a spell they would move).
local function rowIfTicked(i)
  local entries, at = {}, nil
  for j, entry in ipairs(state.entries) do
    if j == i or not unticked(j) then entries[#entries + 1] = entry end
    if j == i then at = #entries end
  end
  return KA.Plan(entries)[at]
end

-- Works out what Apply will do with the ticks as they are: leaving an entry out changes what later ones do (a button
-- no longer taken, a spell no longer placed), so a ticked entry's row comes from the plan of the ticked entries
-- (live, what Apply runs) and an unticked one's from what ticking it back would do.
local function planTicks()
  local live, n = KA.Plan(tickedEntries()), 0
  state.live, state.rows = live, {}
  for i in ipairs(state.entries) do
    if unticked(i) then state.rows[i] = rowIfTicked(i) else n = n + 1 state.rows[i] = live[n] end
  end
end

-- What a key a change takes does now, by name, when it is bound to something else: "Sit/Move Down", "Bar 1 button
-- 4"; nil for a free key or one already on the change's button.
local function nowText(row)
  local now = GetBindingAction(row.key)
  if not KA.WRITES[row.kind] or type(now) ~= "string" or now == "" or now == row.command then return nil end
  local entry = KV.Lookup(row.key)
  return entry and entry.place
end

-- Whether the change of the entry at position i, as its row has it, would rebind a key that does something else now
-- (the list says "(now ...)").
local function rebinds(i)
  return nowText(state.rows[i]) ~= nil
end

-- Unticks every change that rebinds a key the player left alone (a page whose row only became a change since: a
-- macro dragged off its button, a stance learned). Whether it unticked any.
local function unticksKept()
  local any = false
  for i, entry in ipairs(state.entries) do
    if not unticked(i) and rebinds(i) and state.offKeys[state.rows[i].key] then
      state.off[entryId(entry)], any = true, true
    end
  end
  return any
end

-- Works the plan out again for the preset: the entries for what the character knows, and what each would do, with
-- the keys the player left alone still left alone (an untick can turn another row into a change, so it repeats).
local function replan()
  state.entries = KL.Resolve(state.preset)
  state.laterEntries = state.later and KL.Resolve(state.preset, nil, KL.KnowsLater) or {}
  planTicks()
  for _ = 1, #state.entries do
    if not unticksKept() then break end
    planTicks()
  end
end

-- The bar a slot is on: 2 for 61 to 72, 3 for 49 to 60, else 1.
local function barOf(slot)
  if slot and slot >= 61 and slot <= 72 then return 2 end
  return slot and slot >= 49 and slot <= 60 and 3 or 1
end

-- Whether an entry shows with the bar page picked: a bar 1 key only on its own page, every other key always.
local function onPage(entry)
  local page = classData() and classData().pages[state.page]
  if not entry.slot or barOf(entry.slot) ~= 1 or not page then return true end
  return entry.slot >= page.base and entry.slot < page.base + 12
end

-- The position in a list of entries of the one for a chord on the page picked, or nil.
local function indexFor(entries, chord)
  for i, entry in ipairs(entries or {}) do
    if entry.key == chord and onPage(entry) then return i end
  end
end

-- The modifiers a chord starts with, in the game's order ("SHIFT-" for "SHIFT--", the minus key with Shift).
local function modifiersOf(chord)
  local mods = ""
  for _, mod in ipairs(KA.MODIFIERS) do
    local prefix = mod .. "-"
    if chord:sub(#mods + 1, #mods + #prefix) == prefix and #chord > #mods + #prefix then mods = mods .. prefix end
  end
  return mods
end

-- The tab a chord belongs to: none, shift, ctrl or alt (a chord with two modifiers belongs to none of them).
local function tabOf(chord)
  local mods = modifiersOf(chord)
  for _, tab in ipairs(KV.TABS) do
    if tab.prefix == mods then return tab.id end
  end
end

-- Words for the plan --------------------------------------------------------------------------------

-- A spell's name, or its ID while the client hasn't named it.
local function spellText(id)
  return ns.SpellName(id) or tostring(id)
end

-- What a stance or pet key presses: the form's name, Pet Attack or Pet Follow.
local function commandText(command)
  local n = tonumber(command:match("^SHAPESHIFTBUTTON(%d+)$"))
  local form = n and ns.PlainNumber(select(4, GetShapeshiftFormInfo(n)))
  if form then return spellText(form) end
  return COMMAND_NAMES[command] or ns.Format(L["Stance {n}"], { n = n or "?" })
end

-- How each kind of change reads ("F: Kick added to your bar"), filled with the key, spell, bar and moved spell.
local CHANGE_TEXT = {
  place = L["{key}: {spell} added to your bar"], bind = L["{key}: your {spell} on bar {bar}"],
  move = L["{key}: {spell}, and {moved} moves to bar 3"], command = L["{key}: {spell}"],
}
-- A change that writes over a spell the plan needn't keep (it replaces it, or another key places it in reach).
local OVER_TEXT = L["{key}: {spell}, in place of {over}"]
-- A change that puts a spell's top rank over a lower rank of it on its button.
local RANK_TEXT = L["{key}: {spell} (Rank {rank}), in place of Rank {old}"]
-- Why a key stays as it was, by the apply engine's reason; a reason not listed isn't shown.
local KEPT_TEXT = {
  kept = L["{key}: unchanged, its button holds something key setup leaves alone (a macro, an item or a mount)"],
  full = L["{key}: unchanged, bar 3 has no free button to move a spell to"], barOff = L["{key}: unchanged, bar {bar} is off"],
  pastCount = L["{key}: unchanged, bar {bar} shows fewer buttons"],
  used = L["{key}: unchanged, another key already uses that button"], keys = L["{key}: unchanged, its button already has two keys"],
}

-- The name of a bar page: its stance or form, else its label, else "Page n".
local function pageName(i, page)
  local name = page.forms and ns.SpellName(page.forms[1])
  return name or page.label or ns.Format(L["Page {n}"], { n = i })
end

-- The index and table of the bar 1 page a slot is on, for a class with more than one page; nil for any other slot.
local function pageAt(slot)
  local pages = classData() and classData().pages or {}
  if #pages < 2 or not slot or barOf(slot) ~= 1 then return nil end
  for i, page in ipairs(pages) do
    if slot >= page.base and slot < page.base + 12 then return i, page end
  end
end

-- The key as step 3 names it: on a stance, form or stealth page, with that page's name (keys 1 to 6 repeat on every
-- page).
local function pagedKey(row, entry)
  local key = KV.KeyText(row.key)
  local i, page = pageAt(row.slot or entry.slot)
  if not page then return key end
  return ns.Format(L["{key} in {page}"], { key = key, page = pageName(i, page) })
end

-- A change that puts a spell's rank over another rank of it, in words naming both ranks; nil for any other change,
-- or when the spellbook lists no rank for one of them (the line then names the spell it replaces).
local function rankSwap(row, keyName)
  local CS = ns.ClickCastSpells
  local rank, old = CS.RankOf(row.spell), CS.RankOf(row.over)
  if not (rank and old and ns.SpellName(row.over) == ns.SpellName(row.spell)) then return nil end
  return ns.Format(RANK_TEXT, { key = keyName or KV.KeyText(row.key), spell = spellText(row.spell), rank = rank, old = old })
end

-- One plan row in words, or nil for a row that needn't be listed (already set, or a spell not known yet). A stance or
-- pet key's row has no spell and is named by its command. `keyName` is the key as the line names it (the key's own
-- name when nil).
local function changeText(row, entry, keyName)
  local swap = row.over and rankSwap(row, keyName)
  if swap then return swap end
  local text = row.over and OVER_TEXT or CHANGE_TEXT[row.kind] or KEPT_TEXT[row.why]
  if not text then return nil end
  local spell = row.spell and spellText(row.spell) or commandText(row.command)
  local moved, over = row.moved and spellText(row.moved), row.over and spellText(row.over)
  return ns.Format(text, { key = keyName or KV.KeyText(row.key), spell = spell, bar = barOf(row.slot or entry.slot), moved = moved, over = over })
end

-- A plan row in words for step 3's list: a change also says what the key does now when it does something else.
local function rowText(row, entry)
  local text, now = changeText(row, entry, pagedKey(row, entry)), nowText(row)
  return text and now and ns.Format(L["{change} (now {what})"], { change = text, what = now }) or text
end

-- What a key will do, for the line under the keyboard: its change, or that it stays as it is.
local function keyText(chord)
  local i = indexFor(state.entries, chord)
  local text = i and not unticked(i) and rowText(state.rows[i], state.entries[i])
  return text or ns.Format(L["{key}: stays as it is"], { key = KV.KeyText(chord) })
end

-- The step frames ------------------------------------------------------------------------------------

-- Puts a part on a step under the parts before it, h units tall (s.y is where the next one goes); relayout moves
-- the shown ones up over a hidden one.
local function stack(s, part, h)
  part:SetPoint("TOPLEFT", 0, -s.y)
  s.y = s.y + h + T.SPACE.tight
  s.parts[#s.parts + 1] = { part = part, h = h }
  return part
end

-- Lays a step's stacked parts out again from the top, leaving no gap where one is hidden.
local function relayout(s)
  local y = 0
  for _, p in ipairs(s.parts) do
    p.part:ClearAllPoints()
    p.part:SetPoint("TOPLEFT", 0, -y)
    if p.part:IsShown() then y = y + p.h + T.SPACE.tight end
  end
end

-- A wrapping line of text across a step, in a role and colour.
local function textLine(s, role, color, h)
  local fs = T.Text(s:CreateFontString(nil, "OVERLAY"), role, color)
  fs:SetWidth(CONTENT_W)
  fs:SetJustifyH("LEFT")
  return stack(s, fs, h)
end

-- A step's frame, filling the window between the caption and the footer.
local function stepFrame(f)
  local s = CreateFrame("Frame", nil, f)
  s:SetPoint("TOPLEFT", T.SPACE.pad, -(ns.DIALOG.head + SIZE.caption))
  s:SetPoint("BOTTOMRIGHT", -T.SPACE.pad, ns.DIALOG.foot)
  s.y, s.parts = 0, {}
  return s
end

-- Step 1: the question, your role and your mouse ---------------------------------------------------

-- The role choices for the class: Levelling, then its roles.
local function roleChoices(class)
  local out = { { "levelling", D.ROLE_NAMES.levelling } }
  for _, spec in ipairs(class and class.specs or {}) do out[#out + 1] = { spec[1], D.ROLE_NAMES[spec[1]] } end
  return out
end

-- Step 1's parts: the question, a note, the role choice (classes with roles) and the side-button switch.
local function buildStart(f)
  local s = stepFrame(f)
  s.question = textLine(s, "name", "text", SIZE.question)
  s.note = textLine(s, "label", "text2", SIZE.note)
  s.role = stack(s, W.Choice(s, L["Your role"], roleChoices(classData()), function() return state.preset.role end, function(v) state.preset.role = v end, CONTENT_W), W.ROW_HEIGHT)
  s.sides = stack(s, W.Check(s, L["My mouse has side buttons (4 and 5)"], function() return state.preset.sides end, function(v) state.preset.sides = v end, CONTENT_W), W.ROW_HEIGHT)
  return s
end

-- The class's name as the client gives it, or "character" while it is hidden.
local function className()
  return ns.PlainText((UnitClass("player"))) or L["character"]
end

-- Fills step 1: the question for your class, or why key setup changes nothing here.
local function showStart(s)
  local blocked = WZ.Blocked()
  s.question:SetText(blocked or ns.Format(L["Set up recommended keys for your {class}?"], { class = className() }))
  s.note:SetText(blocked and "" or L["Key setup puts your spells on keys that suit your class. Nothing changes until you press Apply on the last step."])
  s.role:SetShown(not blocked and classData() ~= nil and classData().specs ~= nil)
  s.sides:SetShown(not blocked)
  s.role:Refresh()
  s.sides:Refresh()
  relayout(s)
end

-- Step 2: the drawn keyboard -------------------------------------------------------------------------

-- A spell's icon, or nil while the client has none.
local function spellIcon(id)
  local icon = ns.CallIf(C_Spell, "GetSpellTexture", id)
  return not ns.IsSecret(icon) and icon or nil
end

-- What a plan row puts on its key, as an icon: the spell's, or the form's for a stance key (a pet key has none).
local function rowIcon(row)
  if row.spell then return spellIcon(row.spell) end
  local n = tonumber(row.command:match("^SHAPESHIFTBUTTON(%d+)$"))
  local icon = n and GetShapeshiftFormInfo(n)
  return not ns.IsSecret(icon) and icon or nil
end

-- Paints a key in one look: its icon (desaturated or not), label colour and alpha.
local function paintAs(cap, icon, grey, color, alpha)
  KV.SetCapIcon(cap, icon)
  cap.icon:SetDesaturated(grey)
  T.Color(cap.label, cap.chord == state.lit and "accentText" or color)
  cap:SetAlpha(alpha)
end

-- The later entry for a key, when its spell is one the character does not know yet (a known one reads as it is now).
local function laterAt(chord)
  local i = indexFor(state.laterEntries, chord)
  local spell = i and state.laterEntries[i].spell
  if spell and not KL.KnowsNow(spell) then return i end
end

-- Paints a key on the preview: a change in full with its new icon; with "Show what comes later", a spell the
-- character will learn, greyed; otherwise what the key does now, faint.
local function paintPreview(cap)
  cap.chord = KV.Chord(KV.TabById(state.tab), cap.key)
  local i = indexFor(state.entries, cap.chord)
  if i and changesKey(i) then return paintAs(cap, rowIcon(state.rows[i]), false, "accentText", 1) end
  local later = not i and laterAt(cap.chord)
  if later then return paintAs(cap, spellIcon(state.laterEntries[later].spell), true, "muted", FADED) end
  local now = KV.Lookup(cap.chord)
  paintAs(cap, now and now.icon, false, KV.CapColor(now), FADED)
end

-- The tooltip over a key on the preview: what it does now, and what key setup will make it do.
local function tipPreview(cap)
  GameTooltip:SetText(KV.KeyText(cap.chord))
  local now = KV.Lookup(cap.chord)
  GameTooltip:AddLine(now and now.place or L["Nothing is bound to this key."], T.RGB("text2"))
  local later = not indexFor(state.entries, cap.chord) and laterAt(cap.chord)
  local text = later and ns.Format(L["Later: {spell}, once you learn it"], { spell = spellText(state.laterEntries[later].spell) }) or keyText(cap.chord)
  GameTooltip:AddLine(text, T.RGB("accentText"))
end

-- The changes the preview lists under the keyboard: on the tab and bar page shown, each kept to one line (what a
-- key does now is in its tooltip and on step 3).
local function shownChanges()
  local out = {}
  for i, row in ipairs(state.rows) do
    local entry = state.entries[i]
    if changesKey(i) and tabOf(entry.key) == state.tab and onPage(entry) then out[#out + 1] = changeText(row, entry) end
  end
  return out
end

-- What the list says with no change on the tab and page shown: that the page's stance isn't learned yet, or that
-- nothing changes here.
local function noChanges()
  local page = classData() and classData().pages[state.page]
  for _, form in ipairs(page and page.forms or {}) do
    if KL.KnowsNow(form) then return L["No key changes here."] end
  end
  if page and page.forms then return ns.Format(L["You haven't learned {stance} yet."], { stance = spellText(page.forms[1]) }) end
  return L["No key changes here."]
end

-- Writes the changes into the list's lines: "and N more" on the last line when they don't all fit.
local function fillLines(s)
  local changes = shownChanges()
  for i, fs in ipairs(s.lines) do
    local more = i == SIZE.lines and #changes > SIZE.lines
    fs:SetText(more and ns.Format(L["and {n} more"], { n = #changes - SIZE.lines + 1 }) or changes[i] or "")
  end
  if #changes == 0 then s.lines[1]:SetText(noChanges()) end
end

-- Repaints step 2: the choices, the keyboard and the list.
local function refreshPreview()
  local s = WZ.frame.steps.preview
  for _, part in ipairs({ s.tabs, s.page, s.later, s.board }) do part:Refresh() end
  fillLines(s)
end

-- A key pressed over the keyboard: its tab shows, its key lights up, and the line says what it will do.
local function pressed(_, chord)
  state.tab = tabOf(chord) or state.tab
  state.lit = chord
  refreshPreview()
  WZ.frame.steps.preview.result:SetText(keyText(chord))
end

-- The bar page choices for the class: each page by its stance or form's name, or its own label.
local function pageChoices()
  local out = {}
  for i, page in ipairs(classData() and classData().pages or {}) do
    out[i] = { i, pageName(i, page) }
  end
  return out
end

-- The tab choices: None, Shift, Ctrl and Alt.
local function tabChoices()
  local out = {}
  for i, tab in ipairs(KV.TABS) do out[i] = { tab.id, tab.label } end
  return out
end

-- Picks a value for one of step 2's choices and repaints.
local function chooser(key)
  return function() return state[key] end, function(v) state[key] = v refreshPreview() end
end

-- Step 2's choices: the tab, the bar page (a class with more than one) and Show what comes later.
local function previewChoices(s)
  local tabGet, tabSet = chooser("tab")
  s.tabs = stack(s, W.Choice(s, L["Keys with"], tabChoices(), tabGet, tabSet, CONTENT_W), W.ROW_HEIGHT)
  local pageGet, pageSet = chooser("page")
  s.page = stack(s, W.Choice(s, L["Bar page"], pageChoices(), pageGet, pageSet, CONTENT_W), W.ROW_HEIGHT)
  s.later = stack(s, W.Check(s, L["Show what comes later"], function() return state.later end, function(v) state.later = v replan() refreshPreview() end, CONTENT_W), W.ROW_HEIGHT)
end

-- Step 2's parts: the choices, the keyboard (it reads keys while the pointer is over it), the line about the key
-- pressed, and the list of changes.
local function buildPreview(f)
  local s = stepFrame(f)
  previewChoices(s)
  s.board = stack(s, KV.Keyboard(s, CONTENT_W, { paint = paintPreview, tip = tipPreview }), KV.KEYBOARD_H)
  s.board:EnableMouse(true)
  W.HoverKeys(s.board, pressed)
  for _, cap in ipairs(s.board.caps) do W.HoverKeys(cap, pressed) end
  s.result = textLine(s, "label", "text", SIZE.result)
  s.lines = {}
  for i = 1, SIZE.lines do s.lines[i] = textLine(s, "label", "text2", SIZE.line) end
  return s
end

-- Fills step 2 for the plan: the bar page choice only for a class with more than one page.
local function showPreview(s)
  s.page:SetShown(#pageChoices() > 1)
  relayout(s)
  s.result:SetText(L["Hover the keyboard and press a key to see what it will do. Nothing is cast."])
  refreshPreview()
end

-- Step 3: the changes, and Apply -------------------------------------------------------------------

-- The list's width: the view's, less the scroll thumb and a gap.
local LIST_W = CONTENT_W - T.SCROLL.thumb - T.SPACE.gap

-- Fills step 3's list (defined below, with the list's parts).
local fillReady

-- The positions of the entries whose change rebinds the same key as the one at position i, i among them: keys 1 to
-- 6 are one key on every bar 1 page, so leaving one alone leaves them all. Only i when its key needn't be rebound.
local function siblingsOf(i)
  local out = { i }
  if not rebinds(i) then return out end
  for j in ipairs(state.entries) do
    if j ~= i and rebinds(j) and state.rows[j].key == state.rows[i].key then out[#out + 1] = j end
  end
  return out
end

-- Ticks or unticks the change of the entry at position i, with every change that rebinds the same key, and lists
-- again what Apply will now do.
local function setTick(i, ticked)
  if rebinds(i) then state.offKeys[state.rows[i].key] = not ticked or nil end
  for _, j in ipairs(siblingsOf(i)) do state.off[entryId(state.entries[j])] = not ticked or nil end
  planTicks()
  fillReady(WZ.frame.steps.ready)
end

-- A tick box row of the list, for whichever change its slot names (slot.i): ticked unless the player unticked it.
local function newCheck(child)
  local slot = {}
  local r = W.Check(child, "", function() return not unticked(slot.i) end, function(v) setTick(slot.i, v) end, LIST_W)
  r.slot = slot
  return r
end

-- A muted line of the list, for a key that stays as it is; it wraps to two lines.
local function newLine(child)
  local fs = W.Label(child, "", "label", "muted")
  fs:SetWidth(LIST_W)
  fs:SetJustifyH("LEFT")
  return fs
end

-- The list's next part of a kind (a tick box or a line), made the first time it is needed, shown y units down.
local function nextPart(s, kind, y)
  local pool = s.pools[kind]
  pool.used = pool.used + 1
  pool[pool.used] = pool[pool.used] or (kind == "check" and newCheck or newLine)(s.view.child)
  local part = pool[pool.used]
  part:ClearAllPoints()
  part:SetPoint("TOPLEFT", 0, -y)
  part:Show()
  return part
end

-- A key that stays, y units down, in as many lines as its words take (at least two). Answers the room it took.
local function keptLine(s, text, y)
  local fs = nextPart(s, "line", y)
  fs:SetText(text)
  return math.max(2 * SIZE.line, math.ceil(fs:GetStringHeight()) + T.SPACE.tight)
end

-- One listed row y units down: a change with its tick box (an unticked one keeps its box), or a key that stays.
-- Answers the room it took.
local function listRow(s, i, text, y)
  if not (KA.WRITES[state.rows[i].kind] or unticked(i)) then return keptLine(s, text, y) end
  local r = nextPart(s, "check", y)
  r.slot.i = i
  r.label:SetText(text)
  r:Refresh()
  return W.GrowRow(r)
end

-- Hides the parts left over from a longer list.
local function hideLeftovers(s)
  for _, pool in pairs(s.pools) do
    for n = pool.used + 1, #pool do pool[n]:Hide() end
  end
end

-- Lists every change and every key that stays, and takes the signature of what the list shows (the keys as they are
-- now), so Apply stops when a key or a bar changed after the list was drawn.
function fillReady(s)
  for _, pool in pairs(s.pools) do pool.used = 0 end
  local y = 0
  state.shown = KA.Signature(state.live)
  for i, row in ipairs(state.rows) do
    local text = rowText(row, state.entries[i])
    if text then y = y + listRow(s, i, text, y) end
  end
  hideLeftovers(s)
  s.view:Fit(math.max(y, SIZE.line))
end

-- Step 3's footnote at the bottom: where the keys are saved, and how to put them back.
local function addFootnote(s)
  s.footnote = T.Text(s:CreateFontString(nil, "OVERLAY"), "small", "muted")
  s.footnote:SetPoint("BOTTOMLEFT", 0, 0)
  s.footnote:SetWidth(CONTENT_W)
  s.footnote:SetJustifyH("LEFT")
  s.footnote:SetText(L["The keys are saved in the game's own key bindings, and Put everything back on the Your keys card restores them."])
end

-- Step 3's parts: the intro, the scrolling list, the tick box for new spells, the shared-keys warning with its
-- choice (addScope), and the footnote.
local function buildReady(f)
  local s = stepFrame(f)
  s.intro = textLine(s, "label", "text2", SIZE.intro)
  s.intro:SetText(L["Here's what changes. Untick a change to leave that key as it is."])
  s.view = ns.ScrollView(s, { width = CONTENT_W })
  s.pools = { check = {}, line = {} }
  s.view:SetPoint("TOPLEFT", 0, -s.y)
  s.placeNew = W.Check(s, L["Place new spells as I learn them"], function() return state.placeNew end, function(v) state.placeNew = v end, CONTENT_W)
  addFootnote(s)
  return s
end

-- What the line over the scope choice says for each choice.
local SCOPE_TEXT = {
  char = L["Your keys are shared. Only this character: it gets its own key set, and your other characters keep theirs."],
  all = L["Your keys are shared: these keys change on all your characters."],
}

-- The scope choice under the list: Only this character or All my characters, for keys shared by every character.
local function addScope(s)
  s.shared = T.Text(s:CreateFontString(nil, "OVERLAY"), "label", "warn")
  s.shared:SetPoint("BOTTOMLEFT", 0, SIZE.footnote + W.ROW_HEIGHT + 2 * T.SPACE.tight)
  s.shared:SetWidth(CONTENT_W)
  s.shared:SetJustifyH("LEFT")
  local choices = { { "char", L["Only this character"] }, { "all", L["All my characters"] } }
  s.scope = W.Choice(s, L["Change keys for"], choices, function() return state.scope end, function(v) state.scope = v s.shared:SetText(SCOPE_TEXT[v]) end, CONTENT_W)
  s.scope:SetPoint("BOTTOMLEFT", 0, SIZE.footnote + T.SPACE.tight)
end

-- Puts the tick box for new spells just under the list, above the shared-keys choice when that shows (its warning
-- may take two lines in a longer language). Answers the room everything under the list takes.
local function placeNewAt(s, shared)
  local below = SIZE.footnote + T.SPACE.tight + (shared and W.ROW_HEIGHT + 2 * SIZE.line + 2 * T.SPACE.tight or 0)
  s.placeNew:ClearAllPoints()
  s.placeNew:SetPoint("BOTTOMLEFT", 0, below)
  s.placeNew:Refresh()
  return below + W.ROW_HEIGHT + T.SPACE.tight
end

-- Fills step 3: the list, the tick box for new spells, and the scope choice only while the game uses the account's
-- keys (the list takes its room when it is hidden).
local function showReady(s)
  local shared = KA.SharesKeys()
  state.shared = shared
  s.shared:SetShown(shared)
  s.shared:SetText(SCOPE_TEXT[state.scope])
  s.scope:SetShown(shared)
  s.scope:Refresh()
  s.view:SetPoint("BOTTOMRIGHT", 0, placeNewAt(s, shared))
  fillReady(s)
end

-- The window ----------------------------------------------------------------------------------------

-- Fills each step when it shows.
local SHOW = { start = showStart, preview = showPreview, ready = showReady }

-- The footer's buttons for the step: Keep my keys or Not now, Back from step 2, and Show me, Next or Apply.
local function footerFor(f, n)
  local blocked = n == 1 and WZ.Blocked() ~= nil
  f.notNow.text:SetText(blocked and L["Close"] or n == 1 and L["Keep my keys"] or L["Not now"])
  f.back:SetShown(n > 1)
  f.next:SetShown(not blocked)
  f.next.text:SetText(n == 1 and L["Show me"] or n == #WZ.STEPS and L["Apply"] or L["Next"])
end

-- Shows step n: its frame filled, the caption and the footer.
function WZ.Show(n)
  local f, step = WZ.frame, WZ.STEPS[n]
  state.step = n
  for _, s in ipairs(WZ.STEPS) do f.steps[s.id]:SetShown(s.id == step.id) end
  f.caption:SetText(ns.Format(L["Step {step} of {count}: {title}"], { step = n, count = #WZ.STEPS, title = step.title }))
  footerFor(f, n)
  SHOW[step.id](f.steps[step.id])
end

-- The entries the player kept ticked, for Apply, how many of them change something (a key that stays as it is has
-- no tick box, so it is always kept), the changes the player unticked that ticking back would still make (one that
-- stopped being a change is no longer the player's to keep), and the keys those would have rebound (they stay the
-- player's, on every bar page).
local function kept()
  local changes, declined, keys = 0, {}, {}
  for i, entry in ipairs(state.entries) do
    local off = unticked(i) and KA.WRITES[state.rows[i].kind]
    if off then
      declined[#declined + 1] = entry
      if rebinds(i) then keys[#keys + 1] = state.rows[i].key end
    elseif KA.WRITES[state.rows[i].kind] then changes = changes + 1 end
  end
  return tickedEntries(), changes, declined, keys
end

-- After an Apply that changed nothing (refused, or the bars or keys changed since the list was made): the plan is
-- worked out again and step 3 lists what Apply would do now.
local function relist()
  replan()
  WZ.Show(state.step)
end

-- Says the key set changed since step 3 was drawn, changes nothing and draws the list again.
local function stale()
  ns.Chat(L["Your bars or keys changed since this list was made, so nothing was changed. Check the list and press Apply again."])
  return relist()
end

-- The entries as text (each one's id and spell), to tell whether the list on screen was made from the spells known now.
local function entriesText(entries)
  local out = {}
  for i, entry in ipairs(entries) do out[i] = entryId(entry) .. "=" .. tostring(entry.spell or "") end
  return table.concat(out, ",")
end

-- Whether a spell, rank or stance was learned (or lost) since the list was made: the resolver now gives other entries.
local function outdated()
  return entriesText(KL.Resolve(state.preset)) ~= entriesText(state.entries)
end

-- Applies the kept changes in the scope picked, as the list shows them (KA.Apply changes nothing when its plan is
-- not the list's); on success the window closes, placing new spells is told of the preset and its tick box, and the
-- listeners hear of it. With every change unticked it says so and stays; with nothing to change it closes and keeps
-- the tick box.
local function apply()
  if WZ.Blocked() then return WZ.Show(1) end
  if KA.SharesKeys() ~= state.shared or outdated() then return stale() end
  local set = state.shared and state.scope == "char" and Enum.BindingSet.Character or nil
  local entries, changes, declined, keys = kept()
  if changes == 0 and #declined > 0 then return ns.Chat(L["Nothing is ticked, so no key changes."]) end
  if not KA.Apply(entries, set, state.shown) then return relist() end
  WZ.frame:Hide()
  ns.KeybindsLearn.Applied(state.preset, state.placeNew, declined, keys)
  for _, fn in ipairs(WZ.onApply) do fn(state.preset) end
end

-- Next: from step 1 the plan is worked out (and every change ticked again); on the last step, Apply.
function WZ.Next()
  if state.step == #WZ.STEPS then return apply() end
  if state.step == 1 then state.off, state.offKeys = {}, {} replan() end
  WZ.Show(state.step + 1)
end

-- Not now or Keep my keys: closes, and says once how to come back (Close, when key setup changes nothing here, just closes).
local function notNow()
  WZ.frame:Hide()
  if not WZ.Blocked() then ns.Chat(NOT_NOW) end
end

-- The footer: Not now on the left; Back and the step's main button on the right.
local function footer(f)
  f.notNow = ns.DialogButton(f, L["Not now"])
  f.notNow:SetPoint("BOTTOMLEFT", T.SPACE.pad, T.SPACE.pad)
  f.notNow:SetScript("OnClick", ns.Guard("key setup not now", notNow))
  f.next = W.Primary(f, L["Next"], function() WZ.Next() end)
  f.next:SetPoint("BOTTOMRIGHT", -T.SPACE.pad, T.SPACE.pad)
  f.back = W.Button(f, L["Back"], function() WZ.Show(state.step - 1) end)
  f.back:SetPoint("RIGHT", f.next, "LEFT", -T.SPACE.gap, 0)
end

-- The window left the screen for good (X, Escape, Not now or Apply; not a fight's step aside): placing new spells
-- takes the look it stood back from while the list was open.
local function closed()
  if not state.resume then ns.KeybindsLearn.Closed() end
end

-- Builds the window once: a dialog (its X and Escape close it) with the caption, the three steps and the footer.
local function build()
  local f = ns.Dialog("Vanguard_KeysWizard", WZ.WIDTH, WZ.HEIGHT, L["Key setup"])
  f:HookScript("OnHide", ns.Guard("key setup closed", closed))
  f.caption = T.Text(f:CreateFontString(nil, "OVERLAY"), "small", "muted")
  f.caption:SetPoint("TOPLEFT", T.SPACE.pad, -ns.DIALOG.head)
  f.steps = { start = buildStart(f), preview = buildPreview(f), ready = buildReady(f) }
  addScope(f.steps.ready)
  footer(f)
  return f
end

-- The game window that changes keys itself and is open now, or nil.
local function keyWindowOpen()
  for _, name in ipairs(KA.KEY_WINDOWS) do
    local w = _G[name]
    if type(w) == "table" and type(w.IsShown) == "function" and w:IsShown() == true then return name end
  end
end

-- Opens key setup on step 1 (WoW Forever only; after the fight when one is on; not while the game's key windows
-- are open). It keeps the answers given earlier this session; "Place new spells" starts as placing new spells says.
function WZ.Open()
  if not ns.IsForever() then return ns.Chat(L["Vanguard's key setup is for WoW Forever only."]) end
  if ns.InCombat() then return ns.OutOfCombat(WZ.Open, "key setup") end
  if keyWindowOpen() then return ns.Chat(L["Close the game's Settings, Quick Keybind and Click Casting windows first."]) end
  VanguardCharDB.keysOffer = false
  state.preset = state.preset or KL.Preset()
  state.lit, state.tab, state.page, state.later, state.scope = nil, "none", 1, false, "char"
  state.placeNew = ns.KeybindsLearn.Ticked()
  WZ.frame = WZ.frame or build()
  WZ.Show(1)
  WZ.frame:Show()
end

-- Whether key setup's window is on screen now, or stepped aside for a fight and coming back after it.
---@return boolean
function WZ.Showing()
  return WZ.frame ~= nil and (WZ.frame:IsShown() == true or state.resume == true)
end

-- Ticks step 3's Place new spells box of the open window (the learner's question was answered Yes over it).
function WZ.TickPlaceNew()
  state.placeNew = true
  if WZ.frame then WZ.frame.steps.ready.placeNew:Refresh() end
end

-- In a fight ----------------------------------------------------------------------------------------

-- The fight is over: key setup comes back on the step it was on, its plan worked out again (the changes the player
-- unticked stay unticked).
local function resume()
  if not state.resume then return end
  state.resume = nil
  if state.step > 1 then replan() end
  WZ.Show(state.step)
  WZ.frame:Show()
end

-- A fight starting: key setup steps aside, says so, and comes back after it.
local function stepAside()
  if not (WZ.frame and WZ.frame:IsShown()) then return end
  state.resume = true
  WZ.frame:Hide()
  ns.Chat(L["Key setup steps aside for the fight and comes back after it."])
  ns.AfterCombat(resume, "key setup resume")
end
ns.On("PLAYER_REGEN_DISABLED", stepAside)

-- The offer after first-run setup -------------------------------------------------------------------

-- Whether What's new is on screen.
local function whatsNewShown()
  local f = _G.Vanguard_WhatsNew
  return f ~= nil and f:IsShown()
end

-- At login, once after first-run setup left its note (VanguardCharDB.keysOffer): key setup opens when this
-- character can use it and setup and What's new are both out of the way (else it waits for a later login).
local function offerOnce()
  if VanguardCharDB.keysOffer ~= true or not WZ.Offered() then return end
  if ns.Setup.Step() or whatsNewShown() or ns.SettingsGuard.Lost() then return end
  WZ.Open()
end
ns.On("PLAYER_LOGIN", function() ns.OutOfCombat(offerOnce, "key setup offer") end)
