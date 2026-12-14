-- Click-cast drill: a pretend fight on the raid preview's sample tiles (Modules/RaidPreview.lua), started with Drill on
-- the Click casting page. Each round one sample player is hurt or carries a debuff one of your click casts cures; you
-- click or press over that tile as you would in a fight, and the card names the spell that press would have cast and
-- times you. After CD.ROUNDS rounds it gives your average and your slowest bindings.
--   * Nothing is cast: the preview's tiles are plain frames, and the drill's cover on each is a plain button whose keys
--     W.HoverKeys keeps from the game while the pointer is on it (Escape and the modifiers still reach the game).
--   * Out of a fight and a group only, as the preview: a fight, joining a group or the preview ending stops it.
--   * It reads your bindings and your class's heals and cures; it changes no binding and saves nothing.

local ADDON, ns = ...

local T = ns.Theme
local L = ns.L
local W = ns.Widgets
local CC = ns.GetModule("ClickCast")
local CS = ns.ClickCastSpells
local RP = ns.RaidPreview
local RF = ns.GetModule("RaidFrames")

-- Rounds in a drill, the wait after a right answer before the next round (s), how many slowest bindings the end
-- lists, the card's width, how hurt a hurt player is (a share of health, in hundredths, low to high), the preview
-- size the drill turns on (a party), and how many frame levels a cover sits over its tile.
local CD = { ROUNDS = 15, NEXT = 0.6, SLOWEST = 3, WIDTH = 320, HURT = { 25, 60 }, PARTY = 5, COVER_LEVEL = 20, covers = {} }
ns.ClickCastDrill = CD

-- The random pick (tests set their own).
CD.random = math.random

-- The debuff types each cure takes off, by spell id (the client names each, so any rank and any client language
-- counts). UNVERIFIED on a Forever client: the classic database's ids, as Modules/ClickCastSpells.lua's.
CD.CURES = ns.ClientData({
  forever = {
    -- Dispel Magic, Cure Disease, Abolish Disease (priest); Cleanse, Purify (paladin).
    [527] = { "Magic" }, [528] = { "Disease" }, [552] = { "Disease" }, [4987] = { "Poison", "Disease", "Magic" }, [1152] = { "Poison", "Disease" },
    -- Remove Curse, Cure Poison, Abolish Poison (druid); Cure Poison, Cure Disease (shaman); Remove Lesser Curse (mage).
    [2782] = { "Curse" }, [8946] = { "Poison" }, [2893] = { "Poison" }, [526] = { "Poison" }, [2870] = { "Disease" }, [475] = { "Curse" },
  },
  retail = {
    -- Purify, Purify Disease (priest); Nature's Cure, Remove Corruption (druid); Cleanse, Cleanse Toxins (paladin).
    [527] = { "Magic", "Disease" }, [213634] = { "Disease" }, [88423] = { "Magic", "Curse", "Poison" }, [2782] = { "Curse", "Poison" },
    [4987] = { "Magic", "Poison", "Disease" }, [213644] = { "Poison", "Disease" },
    -- Purify Spirit, Cleanse Spirit (shaman); Remove Curse (mage); Detox (Mistweaver, Brewmaster); Naturalize, Expunge (evoker).
    [77130] = { "Magic", "Curse" }, [51886] = { "Curse" }, [475] = { "Curse" }, [115450] = { "Magic", "Poison", "Disease" },
    [218164] = { "Poison", "Disease" }, [360823] = { "Magic", "Poison" }, [365585] = { "Poison" },
  },
})

-- What a round asks, by its kind: a hurt player, or a debuff of one type on them.
CD.PROMPTS = {
  heal = L["{name} is hurt."], Poison = L["{name} is poisoned."], Disease = L["{name} has a disease."],
  Magic = L["{name} has a magic debuff."], Curse = L["{name} is cursed."],
}
-- A debuff's word on the tile's status line.
CD.WORDS = { Poison = L["Poison"], Disease = L["Disease"], Magic = L["Magic"], Curse = L["Curse"] }

-- What the drill knows of your spells ----------------------------------------------------------------

-- A spell binding's spell name in the client's language (its id's, else the stored name); nil for any other binding.
local function bindingSpell(b)
  if not b or b.action ~= "spell" then return nil end
  return b.spellID and ns.SpellName(b.spellID) or b.value
end

-- Your class's heals as a set of names { [name] = true }.
local function healNames()
  local data = CS.CLASSES[CS.PlayerClass() or ""]
  local out = {}
  for _, name in ipairs(ns.SpellNames(data and data.heals or {})) do out[name] = true end
  return out
end

-- Every cure's name with the debuff types it takes off { [name] = { "Poison", ... } }.
local function cureNames()
  local out = {}
  for id, kinds in pairs(CD.CURES) do
    local name = ns.SpellName(id)
    if name then out[name] = kinds end
  end
  return out
end

-- Whether the raid frames run a binding: not one the game won't run, nor a hover key on a client that runs none.
local function runs(b)
  return not CC.WontRun(b) and (CC.MouseParts(b.key) ~= nil or CC.SnippetsOn())
end

-- The round kinds a binding answers: { "heal" } for a heal, the types a cure takes off, none for the rest (a target,
-- the menu, a buff, a macro) or for a binding the frames won't run.
local function kindsOf(b, names)
  local spell = bindingSpell(b)
  if not spell or not runs(b) then return {} end
  if names.heals[spell] then return { "heal" } end
  return names.cures[spell] or {}
end

-- Whether a list holds a value.
local function has(list, value)
  for _, v in ipairs(list) do
    if v == value then return true end
  end
  return false
end

-- Whether a binding answers a round of this kind.
---@param b table|nil  a click-casting binding
---@param kind string  "heal" or a debuff type
---@param names table  { heals, cures }
---@return boolean
function CD.Fits(b, kind, names)
  return b ~= nil and has(kindsOf(b, names), kind)
end

-- The round kinds your bindings answer, in the order the list first answers them.
---@param names table  { heals, cures }
---@return string[]
function CD.Kinds(names)
  local out = {}
  for _, b in ipairs(CC.Bindings()) do
    for _, kind in ipairs(kindsOf(b, names)) do
      if not has(out, kind) then out[#out + 1] = kind end
    end
  end
  return out
end

-- The first binding that answers a round of this kind (the one the card names after a wrong press).
local function answerFor(kind, names)
  for _, b in ipairs(CC.Bindings()) do
    if CD.Fits(b, kind, names) then return b end
  end
end

-- Times --------------------------------------------------------------------------------------------------

-- Seconds as the card says them: "0.9 s".
local function seconds(t)
  return ns.Format(L["{time} s"], { time = string.format("%.1f", t) })
end

-- The average of a list of times.
local function average(times)
  local sum = 0
  for _, t in ipairs(times) do sum = sum + t end
  return #times > 0 and sum / #times or 0
end

-- Each binding answered with, with its average time, slowest first (ties by key, so the order holds).
local function slowest(byKey)
  local out = {}
  for key, times in pairs(byKey) do out[#out + 1] = { key = key, time = average(times), spell = times.spell } end
  table.sort(out, function(a, b) if a.time ~= b.time then return a.time > b.time end return a.key < b.key end)
  return out
end

-- The card --------------------------------------------------------------------------------------------------

-- A line of the card's text, under `above` (the card's top when nil).
local function line(card, role, color, above)
  local fs = T.Text(card:CreateFontString(nil, "OVERLAY"), role, color)
  if above then fs:SetPoint("TOPLEFT", above, "BOTTOMLEFT", 0, -T.SPACE.tight) else fs:SetPoint("TOPLEFT", T.SPACE.pad, -T.SPACE.pad) end
  fs:SetPoint("RIGHT", card, "RIGHT", -T.SPACE.pad, 0)
  fs:SetJustifyH("LEFT")
  return fs
end

-- A button at the card's foot, left of `right` (the card's right edge when nil), running fn.
local function footButton(card, label, fn, right)
  local b = ns.WidenToLabel(ns.DialogButton(card, label, 0))
  b:SetHeight(T.CONTROL_H)
  if right then b:SetPoint("RIGHT", right, "LEFT", -T.SPACE.gap, 0) else b:SetPoint("BOTTOMRIGHT", -T.SPACE.pad, T.SPACE.pad) end
  b:SetScript("OnClick", ns.Guard("click drill", fn))
  return b
end

-- The card's lines: title, progress, the round's ask, what the last press did, and the hint or the slowest list.
local function cardLines(card)
  card.title = line(card, "cardTitle", "text")
  card.title:SetText(L["Click-cast drill"])
  card.progress = line(card, "small", "muted", card.title)
  card.ask = line(card, "label", "text", card.progress)
  card.result = line(card, "label", "text2", card.ask)
  card.hint = line(card, "label", "text2", card.result)
end

-- The card, made once: above every window, kept on the screen, with Again and Stop.
local function buildCard()
  local card = T.Panel(CreateFrame("Frame", "Vanguard_ClickCastDrill", UIParent), { raised = true, shadow = true })
  card:SetWidth(CD.WIDTH)
  card:SetFrameStrata("DIALOG")
  card:SetClampedToScreen(true)
  cardLines(card)
  card.stop = footButton(card, L["Stop"], function() CD.Stop() end)
  card.again = footButton(card, L["Again"], function() CD.Start() end, card.stop)
  CD.card = card
  return card
end

-- The card's lines, top to bottom (the gaps between them are T.SPACE.tight each).
CD.LINES = { "title", "progress", "ask", "result", "hint" }

-- Sizes the card to its lines (the pad over them, between them and the buttons, and under the buttons) and puts it
-- over the preview's top left, where the tiles stay in sight.
local function placeCard(card)
  local height = (#CD.LINES - 1) * T.SPACE.tight + 3 * T.SPACE.pad + T.CONTROL_H
  for _, key in ipairs(CD.LINES) do height = height + card[key]:GetStringHeight() end
  card:SetHeight(height)
  card:ClearAllPoints()
  card:SetPoint("BOTTOMLEFT", RP.frame, "TOPLEFT", 0, T.SPACE.gap)
end

-- Covers -------------------------------------------------------------------------------------------------

-- The key a click on a cover is, as click casting stores it ("ctrl-BUTTON2"); nil for a button no binding takes.
local function clickKey(button)
  local n = W.MOUSE_BUTTONS[button]
  return n and (W.Modifiers():lower() .. "BUTTON" .. n) or nil
end

-- A cover's scripts: a click, a key while the pointer is on it (W.HoverKeys) and the wheel are presses on its tile.
local function wireCover(c)
  c:RegisterForClicks("AnyUp")
  c:EnableMouseWheel(true)
  c:SetScript("OnClick", ns.Guard("click drill tile", function(self, button) CD.Press(self.k, clickKey(button)) end))
  c:SetScript("OnMouseWheel", ns.Guard("wheel drill tile", function(self, delta)
    CD.Press(self.k, W.Modifiers() .. (delta > 0 and "MOUSEWHEELUP" or "MOUSEWHEELDOWN"))
  end))
  W.HoverKeys(c, function(self, chord) CD.Press(self.k, chord) end)
end

-- Shows or hides a cover's debuff ring, in a debuff type's colour.
local function ring(c, kind)
  local r, g, b = T.RGB(ns.Auras.DispelToken(kind or ""))
  if kind then T.CueColor(c.ring, r, g, b, 1) end
  for _, edge in ipairs(c.ring) do edge:SetShown(kind ~= nil) end
end

-- Cover k over preview tile k, made the first time: a plain button, never a secure one, with the debuff's ring.
local function cover(k)
  if CD.covers[k] then return CD.covers[k] end
  local c = CreateFrame("Button", nil, RP.tiles[k])
  c:SetAllPoints()
  c:SetFrameLevel(RP.tiles[k]:GetFrameLevel() + CD.COVER_LEVEL)
  c.k, c.ring = k, T.CueRing(c, "drill")
  ring(c, nil)
  wireCover(c)
  CD.covers[k] = c
  return c
end

-- Puts a cover on every tile the preview draws now, and takes them off the rest.
local function coverTiles(on)
  local n = on and #(RP.drawn or {}) or 0
  for k = 1, n do cover(k):Show() end
  for k, c in pairs(CD.covers) do
    if k > n then c:Hide() end
    ring(c, nil)
  end
end

-- Rounds -------------------------------------------------------------------------------------------------

-- Whether drawn sample k can take a round: alive and online, and not the last round's player.
local function canTake(k, last)
  local s = RP.drawn[k]
  return s ~= nil and s[5] == nil and k ~= last
end

-- A sample player for the next round, not `last` when another can take it.
local function pickTile(last)
  local out = {}
  for k = 1, #RP.drawn do
    if canTake(k, last) then out[#out + 1] = k end
  end
  if #out == 0 then return last end
  return out[CD.random(#out)]
end

-- Paints the round on its tile: a hurt player's lower health, or the debuff's word and its coloured ring.
local function paintTask(task)
  local s, b = RP.drawn[task.tile], RP.tiles[task.tile]
  if task.kind == "heal" then return RP.Paint(b, { s[1], s[2], s[3], task.share }) end
  RP.Paint(b, s)
  RF.PaintStatus(b, nil, CD.WORDS[task.kind])
  ring(cover(task.tile), task.kind)
end

-- Paints a tile back as the preview drew it.
local function unpaint(k)
  if not (RP.drawn and RP.drawn[k]) then return end
  RP.Paint(RP.tiles[k], RP.drawn[k])
  if CD.covers[k] then ring(CD.covers[k], nil) end
end

-- The card's progress line: "Round 3 of 15 · 0.9 s average".
local function progressText(run)
  local text = ns.Format(L["Round {n} of {total}"], { n = run.round, total = CD.ROUNDS })
  if #run.times == 0 then return text end
  return ns.Format(L["{round} · {time} average"], { round = text, time = seconds(average(run.times)) })
end

-- Writes the round onto the card.
local function showRound(run)
  local card = CD.card
  card.progress:SetText(progressText(run))
  card.ask:SetText(ns.Format(CD.PROMPTS[run.task.kind], { name = RP.drawn[run.task.tile][1] }))
  placeCard(card)
end

-- Starts the next round: a kind your bindings answer, on a sample player who can take it, timed from now.
local function nextRound(run)
  local last = run.task and run.task.tile
  if last then unpaint(last) end
  run.round = run.round + 1
  local share = CD.random(CD.HURT[1], CD.HURT[2]) / 100
  run.task = { kind = run.kinds[CD.random(#run.kinds)], tile = pickTile(last), share = share, started = GetTime() }
  paintTask(run.task)
  showRound(run)
end

-- The slowest bindings, one per line: "Dispel Magic (Ctrl + Left click): 1.8 s".
local function slowestText(run)
  local lines = {}
  for i, entry in ipairs(slowest(run.byKey)) do
    if i > CD.SLOWEST then break end
    lines[i] = ns.Format(L["{spell} ({key}): {time}"], { spell = entry.spell, key = CC.KeyName(entry.key), time = seconds(entry.time) })
  end
  return L["Slowest:"] .. "\n" .. table.concat(lines, "\n")
end

-- The end of a drill: the summary, the slowest bindings, and Again.
local function finish(run)
  unpaint(run.task.tile)
  run.task, run.done = nil, true
  local card = CD.card
  card.progress:SetText(ns.Format(L["Done: {n} rounds · {time} average"], { n = CD.ROUNDS, time = seconds(average(run.times)) }))
  card.ask:SetText(ns.Format(L["Wrong presses: {n}"], { n = run.misses }))
  card.result:SetText("")
  card.hint:SetText(slowestText(run))
  placeCard(card)
  ns.Witness("33.1225", #run.times == CD.ROUNDS, "the drill ended before every round was answered")
end

-- After a right answer's pause: the next round, or the end. Nothing when this run was stopped or started again.
local function afterPause(run)
  if CD.run ~= run then return end
  run.waiting = false
  if run.round >= CD.ROUNDS then return finish(run) end
  nextRound(run)
end

-- Presses -------------------------------------------------------------------------------------------------

-- Notes a right answer's time under its binding's key (with the spell it cast, for the slowest list).
local function note(run, b, t)
  run.times[#run.times + 1] = t
  local times = run.byKey[b.key] or { spell = CC.ActionText(b) }
  times[#times + 1] = t
  run.byKey[b.key] = times
end

-- A press that answers the round: the card says so and the next round comes after a short pause.
local function right(run, b)
  local t = GetTime() - run.task.started
  note(run, b, t)
  CD.card.result:SetText(ns.Format(L["Right: {key}, {action}, {time}"], { key = CC.KeyName(b.key), action = CC.ActionText(b), time = seconds(t) }))
  CD.card.hint:SetText("")
  placeCard(CD.card)
  run.waiting = true
  C_Timer.After(CD.NEXT, ns.Guard("drill next round", function() afterPause(run) end))
end

-- The binding the round wanted, named: "Your cure is Ctrl + Right click." (or the heal).
local function hintText(run)
  local b = answerFor(run.task.kind, run.names)
  if not b then return "" end
  local sentence = run.task.kind == "heal" and L["Your heal is {key}."] or L["Your cure is {key}."]
  return ns.Format(sentence, { key = CC.KeyName(b.key) })
end

-- A press that doesn't answer the round: the card says what it would have cast and which binding the round wanted.
local function wrong(run, key, b)
  run.misses = run.misses + 1
  local action = b and CC.ActionText(b) or L["nothing bound"]
  CD.card.result:SetText(ns.Format(L["You pressed {key}: {action}."], { key = CC.KeyName(key), action = action }))
  CD.card.hint:SetText(hintText(run))
  placeCard(CD.card)
end

-- A press on another tile than the round's: the card points at the right one.
local function elsewhere(run)
  CD.card.result:SetText(ns.Format(L["It's {name} who needs you."], { name = RP.drawn[run.task.tile][1] }))
  CD.card.hint:SetText("")
  placeCard(CD.card)
end

-- A click, key or wheel over tile k (key as click casting stores it; nil for a mouse button no binding takes), judged
-- against the round. Between rounds and after the end it does nothing.
---@param k number
---@param key string|nil
function CD.Press(k, key)
  local run = CD.run
  if not (run and run.task and not run.waiting and key) then return end
  if k ~= run.task.tile then return elsewhere(run) end
  local b = CC.TileBinding(key)
  if CD.Fits(b, run.task.kind, run.names) then return right(run, b) end
  wrong(run, key, b)
end

-- Starting and stopping -------------------------------------------------------------------------------------

-- Why a drill can't start now, or nil when it can.
local function blocked(kinds)
  if not ns.ModuleEnabled("ClickCast") then return L["Click casting is off (/vg > Modules), so there is nothing to drill."] end
  if CC.UsesGame() then return L["The drill practises Vanguard's click casts; the game's click bindings are in use."] end
  if #kinds == 0 then return L["The drill needs a heal or a cure on a click or hover key. Bind one on this page first."] end
  if ns.InCombat() then return L["The drill can't start in a fight. Try again after it."] end
end

-- The preview the drill needs: the one showing, else a party the drill turns on (and off again at the end). True
-- when the preview shows.
local function needPreview(run)
  if RP.size > 0 then return true end
  RP.Set(CD.PARTY)
  run.ownPreview = RP.size > 0
  return run.ownPreview
end

-- A new run over the last one (`old`, whose round's player is painted back): what your bindings answer, no rounds
-- yet, and whether the drill turned the preview on, carried from the last run.
local function newRun(names, kinds, old)
  if old and old.task then unpaint(old.task.tile) end
  return { names = names, kinds = kinds, round = 0, misses = 0, times = {}, byKey = {}, ownPreview = old and old.ownPreview }
end

-- Starts a drill (or a new one over the last): the preview with covers on its tiles, the card, the first round. When
-- it can't start, chat says why.
function CD.Start()
  local names = { heals = healNames(), cures = cureNames() }
  local kinds = CD.Kinds(names)
  local why = blocked(kinds)
  if why then return ns.Chat(why) end
  local run = newRun(names, kinds, CD.run)
  CD.run = run
  if not needPreview(run) then return CD.Stop() end
  CD.Begin(run)
end

-- Shows the card and the covers and plays the first round of a run the preview is up for.
function CD.Begin(run)
  coverTiles(true)
  local card = CD.card or buildCard()
  card.result:SetText(L["Click or press over that player as you would in a fight. Nothing is cast."])
  card.hint:SetText("")
  card:Show()
  nextRound(run)
end

-- Ends the drill: covers and card away, the tiles painted as the preview drew them, and the preview off when the
-- drill turned it on (left alone when it is already ending).
function CD.Stop()
  local run = CD.run
  if not run then return end
  CD.run = nil
  if run.task then unpaint(run.task.tile) end
  coverTiles(false)
  if CD.card then CD.card:Hide() end
  if run.ownPreview and RP.size > 0 then RP.Stop() end
end

-- The round's player again after the preview drew itself anew: the same tile when its new sample can take the round,
-- else another; the round is not counted again, its clock starts over on a new tile, and the card names who is on it.
local function retask(run)
  if not canTake(run.task.tile) then run.task.tile, run.task.started = pickTile(nil), GetTime() end
  paintTask(run.task)
  showRound(run)
end

-- The preview drew itself again (a raid frame setting, a new size): the covers follow the tiles and the round follows
-- its player (between rounds the next round paints itself). A size the drill didn't pick is the player's preview, so
-- Stop leaves it on.
local function redrawn()
  local run = CD.run
  if not run then return end
  if RP.size ~= CD.PARTY then run.ownPreview = false end
  coverTiles(true)
  if run.task and not run.waiting then retask(run) end
end

RP.OnDrawn = redrawn
-- The preview ending (a fight, a group, Off) ends the drill; the preview's own chat line says why.
RP.OnStopped = function() if CD.run then CD.run.ownPreview = false CD.Stop() end end
