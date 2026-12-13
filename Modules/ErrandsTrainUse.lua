-- Errands, Train what I use: a button under the trainer's window (beside Train all, which keeps the bottom bar)
-- that sorts what the trainer offers by your own play and trains the part you use:
--   * You use these: a new rank of a spell whose earlier rank sits on your action bars, in your click casting or in
--     the Key setup layout you applied;
--   * New to you: a spell you have no rank of yet (it can't be judged by use, so it is trained too);
--   * Ranks of spells you never placed: left alone, and the tooltip says what stays in your purse.
-- One click buys the first two groups the way Train all buys everything (Modules/Errands.lua, ER.Train): inside
-- the click, down the list while the gold lasts, and says what it cost. Nothing is bought in combat. On a
-- profession trainer every recipe is new to you, so the button trains what Train all does.

local ADDON, ns = ...
local L = ns.L

local T = ns.Theme

local ER = ns.GetModule("Errands")

-- The groups in the tooltip's order, by key, with their headings.
ER.USE_GROUPS = { { "used", L["You use these"] }, { "new", L["New to you"] }, { "unplaced", L["Ranks of spells you never placed"] } }
-- The groups one click trains.
ER.USE_TRAINS = { used = true, new = true }
-- Spell names a tooltip group lists before "and N more"; action slots read (as Spell ranks reads them).
ER.USE_NAMES, ER.USE_SLOTS = 3, 180

-- What you use ----------------------------------------------------------------------------------

-- Adds the spells on your action slots to a set of names.
local function onBars(out)
  for slot = 1, ER.USE_SLOTS do
    local kind, id = ER.ask("GetActionInfo", slot)
    local name = ns.PlainText(kind) == "spell" and ns.SpellName(ns.PlainNumber(id) or 0)
    if name then out[name] = true end
  end
end

-- Adds the spells your click casting binds (this character's, for the current spec) to a set of names.
local function inClickCasts(out)
  for _, b in ipairs(ns.GetModule("ClickCast").Bindings()) do
    if b.action == "spell" and type(b.value) == "string" then out[b.value] = true end
  end
end

-- The Key setup preset this character applied (Modules/KeybindsLearn.lua keeps it), or nil when it applied none.
local function appliedPreset()
  local s = VanguardCharDB.keysLearn
  return type(s) == "table" and type(s.preset) == "table" and s.preset or nil
end

-- Adds the spells the Key setup layout you applied puts on keys to a set of names (its command rows, such as a
-- stance's button, have no spell).
local function inKeyLayout(out)
  local preset = appliedPreset()
  for _, e in ipairs(preset and ns.KeybindsLayouts.Resolve(preset) or {}) do
    local name = e.spell and ns.SpellName(e.spell)
    if name then out[name] = true end
  end
end

-- The names of the spells you use, as a set.
function ER.UsedSpells()
  local out = {}
  onBars(out)
  inClickCasts(out)
  inKeyLayout(out)
  return out
end

-- Sorting the trainer's list -----------------------------------------------------------------

-- Trainer service i's group: "used", "new" or "unplaced" (a name the client hides counts as never placed). The name is
-- read again without its rank, which Trainable's key carries.
local function groupOf(i, used)
  local name = ns.PlainText((ER.ask("GetTrainerServiceInfo", i)))
  if not name then return "unplaced" end
  if used[name] then return "used" end
  return ns.ClickCastSpells.Spell(name) and "unplaced" or "new"
end

-- The services you can learn now, by group: { used = { names, cost }, ... }, and the set of services one click
-- trains (by name, as Trainable keys them).
function ER.UseGroups()
  local groups, only, used = { used = { names = {}, cost = 0 }, new = { names = {}, cost = 0 }, unplaced = { names = {}, cost = 0 } }, {}, ER.UsedSpells()
  for _, s in ipairs(ER.Trainable()) do
    local key = groupOf(s.index, used)
    local g = groups[key]
    g.names[#g.names + 1], g.cost = s.name, g.cost + s.cost
    if ER.USE_TRAINS[key] then only[s.name] = true end
  end
  return groups, only
end

-- The button ----------------------------------------------------------------------------------

-- Money as text, the info strip's way.
local function money(copper)
  return ns.GetModule("InfoStrip").Money(copper)
end

-- The first ER.USE_NAMES names, then "and N more".
local function namesOf(list)
  local shown = table.concat({ unpack(list, 1, math.min(#list, ER.USE_NAMES)) }, ", ")
  if #list <= ER.USE_NAMES then return shown end
  return ns.Format(L["{names} and {count} more"], { names = shown, count = #list - ER.USE_NAMES })
end

-- One group's tooltip lines: "You use these · 3 · 1g 40s" and the names under it; the unplaced group says its cost
-- stays in your purse. Nothing for an empty group.
local function groupLines(tt, key, heading, g)
  if #g.names == 0 then return end
  local values = { group = heading, count = #g.names, money = money(g.cost) }
  local head = ns.Format(key == "unplaced" and L["{group} · {count}: {money} stays in your purse"] or L["{group} · {count} · {money}"], values)
  tt:AddLine(head, T.RGB(ER.USE_TRAINS[key] and "text" or "text2"))
  tt:AddLine(namesOf(g.names), T.RGB("text2"))
end

-- The button's tooltip: the groups, and what one click buys.
local function useTip(b)
  local groups, only = ER.UseGroups()
  GameTooltip:SetOwner(b, "ANCHOR_BOTTOM")
  GameTooltip:SetText(L["Train what I use"], T.RGB("text"))
  for _, g in ipairs(ER.USE_GROUPS) do groupLines(GameTooltip, g[1], g[2], groups[g[1]]) end
  GameTooltip:AddLine(ER.TrainTip(ER.TrainPlan(only)), T.RGB("text2"))
  GameTooltip:Show()
end

-- Hides the game tooltip the button showed.
local function hideTip()
  GameTooltip:Hide()
end

-- The button was clicked: train the services you use and the new ones.
function ER.TrainUsed()
  local _, only = ER.UseGroups()
  ER.Train(only)
end

-- The button under the trainer's window, its right edge on the game's Train button's (else the window's): added
-- once, when Train all is (ER.AddTrainButton). Its two hooks are gates, inert while Errands is off.
function ER.AddUseButton(frame, train)
  local b = ns.DialogButton(frame, L["Train what I use"], ER.TRAIN_WIDTH)
  b:SetPoint("TOP", frame, "BOTTOM", 0, -T.SPACE.gap)
  b:SetPoint("RIGHT", type(train) == "table" and train or frame, "RIGHT")
  b:SetScript("OnClick", ns.Guard("click train what I use", ER.TrainUsed))
  b:SetMotionScriptsWhileDisabled(true)
  ER.scope:Gate("train use enter", useTip, function(gate) b:HookScript("OnEnter", ns.Guard("train what I use tooltip", gate)) end)
  ER.scope:Gate("train use leave", hideTip, function(gate) b:HookScript("OnLeave", ns.Guard("train what I use tooltip", gate)) end)
  ER.useButton = b
end

-- The button's label (how many one click learns), greyed while nothing is affordable or the last click waits, and
-- shown while its switch is on (Town and gear: Errands).
function ER.UpdateUseButton()
  local b = ER.useButton
  if not b then return end
  local _, only = ER.UseGroups()
  local plan = ER.TrainPlan(only)
  b.text:SetText(plan.count > 0 and ns.Format(L["Train what I use ({count})"], { count = plan.count }) or L["Train what I use"])
  b:SetWidth(ER.TRAIN_WIDTH)
  ns.WidenToLabel(b)
  if plan.count > 0 and not ER.training then b:Enable() else b:Disable() end
  b:SetShown(ER.settings.trainUse)
end
