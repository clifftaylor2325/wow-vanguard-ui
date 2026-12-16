-- Talent planner: plan where your talent points will go before you have them, on the game's
-- own talents window (WoW Forever's trait tree: one tree, three groups). Vanguard adds a bar
-- along the window's foot: a Plan switch, Spend planned and a summary. With Plan on, a click
-- on a talent sets the rank you want instead of buying it (left-click one more, right-click
-- one back); the planned rank sits on the talent as a badge in your accent, the next point to
-- buy wears an accent ring, and a rank the plan can never reach (a talent it hangs from, or
-- its row's points, missing from the plan) is marked red. Spend planned (or /vg talents spend)
-- buys the next picks in a legal order, highest rows first, and applies them. At a level-up,
-- chat names the next pick; Spend planned points at a level-up (off until you switch it on) buys them without
-- asking. Plans are kept per character and spec group (Primary, Secondary) in VanguardCharDB,
-- by talent node, with the hash of the tree they were made on: after a patch that moved the
-- talents, the ones still there are kept and the rest dropped, with a line in chat. /vg talents
-- export and import share a plan as a string (for your class only). Everything reads the game's
-- trait API under pcall; a client without it builds the bar and marks nothing.

local ADDON, ns = ...
local L = ns.L

-- Per-frame state kept off the game's frames (Core/Events.lua, ns.FrameState).
local vgPlanner = ns.FrameState("vgPlanner")

local T, W = ns.Theme, ns.Widgets

local TP = ns.Module("TalentPlanner", { clients = { forever = true }, defaults = { levelPrompt = true, autoSpend = false }, live = true })

-- WoW Forever only: on another client the module isn't registered and the rest of this file doesn't load.
if not ns.ClientAllows(TP) then return end

-- The events after which the marks are painted again (the tree, its points or the spec group changed,
-- or a fight began or ended, which greys or frees Spend planned).
TP.EVENTS = {
  "TRAIT_CONFIG_UPDATED", "TRAIT_NODE_CHANGED", "TRAIT_TREE_CURRENCY_INFO_UPDATED", "PLAYER_TALENT_UPDATE",
  "ACTIVE_COMBAT_CONFIG_CHANGED", "ACTIVE_TALENT_GROUP_CHANGED", "PLAYER_REGEN_ENABLED", "PLAYER_REGEN_DISABLED",
}
-- Where the game keeps its talents window, as paths of globals and keys, first found wins: Forever's
-- (the spellbook window's TalentsFrame), the retail class talents tab, the older talent window.
TP.FRAMES = { { "PlayerSpellsFrame", "TalentsFrame" }, { "ClassTalentFrame", "TalentsTab" }, { "PlayerTalentFrame" } }
-- How many frames deep inside the window its talent buttons are looked for, when it has no enumerator.
TP.BUTTON_DEPTH = 6
-- Edge types (Enum.TraitEdgeType) that are no requirement: visual only (0) and mutually exclusive (4);
-- a sufficient-for-availability edge (2) needs any one of its sources at full rank, and any other edge
-- means the talent it points to needs the one it comes from at full rank.
TP.LOOSE_EDGES = { [0] = true, [4] = true }
TP.ANY_EDGE = 2
-- How far above a talent button (frame levels) its mark sits, and the bar above the window.
TP.LEVEL_ABOVE = 5
-- The next pick's ring, units wide.
TP.RING = 6
-- The bar: its size, where it sits from the window's bottom left, the Plan switch's and Spend planned's widths.
TP.BAR_WIDTH, TP.BAR_HEIGHT, TP.BAR_X, TP.BAR_Y, TP.SWITCH_WIDTH, TP.SPEND_WIDTH = 520, 24, 14, 10, 120, 110
-- The summary's room: how far short of the game's Apply Changes button it ends, and its lines at most.
TP.APPLY_GAP, TP.SUMMARY_LINES = 12, 2
-- The Order button's width on the bar.
TP.ORDER_BUTTON_WIDTH = 80
TP.UNREACHABLE_NOTE = L["Unreachable: a talent or row it needs is not in the plan."]
-- How long after a level-up the points are read (the game fills the new point in a moment).
TP.LEVEL_DELAY = 1
-- How long an apply Vanguard started can still fail: applying talents on Forever is a cast, not an instant change,
-- and the game's own talents window gives it this long (maximumCommitTime, forever/Interface/AddOns/
-- Blizzard_PlayerSpells/Camelot/ClassTalents/Blizzard_ClassTalentsFrame.xml).
TP.COMMIT_WAIT = 6

-- The marks on the game's talent buttons: button -> mark (weak, so a button the game drops goes too).
local marks = setmetatable({}, { __mode = "k" })

-- The game's API ------------------------------------------------------------------------------

-- A call on one of the game's API tables (C_Traits, say) by function name, under pcall: its first
-- result, or nil when this client lacks it or it threw.
local function ask(api, name, ...)
  local t = _G[api]
  local fn = type(t) == "table" and t[name]
  if type(fn) ~= "function" then return nil end
  local ok, value = pcall(fn, ...)
  if ok then return value end
  return nil
end

-- The spec group in use (1 Primary, 2 Secondary), 1 where the client has none.
function TP.SpecGroup()
  return ns.PlainNumber(ask("C_SpecializationInfo", "GetActiveSpecGroup")) or 1
end

-- The config the player's talents live in: the spec group's combat config, else the class talents' active one.
function TP.ConfigID()
  local id = ask("C_SpecializationInfo", "GetCombatConfigIDForSpecGroup", TP.SpecGroup())
  return ns.PlainNumber(id) or ns.PlainNumber(ask("C_ClassTalents", "GetActiveConfigID"))
end

-- A tree's hash as text (its bytes joined), or its ID where the client has no hash.
function TP.TreeHash(treeID)
  local hash = ask("C_Traits", "GetTreeHash", treeID)
  if type(hash) ~= "table" then return tostring(treeID) end
  local parts = {}
  for i, b in ipairs(hash) do parts[i] = tostring(b) end
  return table.concat(parts, "-")
end

-- Reading the tree ------------------------------------------------------------------------------

-- The groups of a tree (its columns: Discipline, Holy, Shadow): groupID -> { name, order }.
local function readGroups(treeID)
  local list = ask("C_Traits", "GetGroupDisplayInfoByTreeID", treeID)
  local groups = {}
  for _, info in ipairs(type(list) == "table" and list or {}) do
    if info.groupID then groups[info.groupID] = { name = info.displayName or "", order = ns.PlainNumber(info.orderIndex) or 0 } end
  end
  return groups
end

-- Unspent talent points: the tree's first currency's quantity.
local function unspent(configID, treeID)
  local list = ask("C_Traits", "GetTreeCurrencyInfo", configID, treeID, false)
  local c = type(list) == "table" and list[1]
  return type(c) == "table" and ns.PlainNumber(c.quantity) or 0
end

-- The group a node is in: the first of its group IDs the tree knows, or nil.
local function groupOf(groups, node)
  for _, id in ipairs(node.groupIDs or {}) do
    if groups[id] then return id end
  end
  return nil
end

-- A node's spell: its entry (the active one, else its first) read through its definition, or nil.
local function spellOf(configID, node)
  local entryID = type(node.activeEntry) == "table" and node.activeEntry.entryID or (node.entryIDs or {})[1]
  local entry = entryID and ask("C_Traits", "GetEntryInfo", configID, entryID)
  local def = type(entry) == "table" and entry.definitionID and ask("C_Traits", "GetDefinitionInfo", entry.definitionID)
  if type(def) ~= "table" then return nil end
  return ns.PlainNumber(def.overriddenSpellID) or ns.PlainNumber(def.spellID)
end

-- The points a node's row needs spent in its group first (its gate conditions' largest), 0 for none.
local function gateOf(configID, conditionIDs)
  local need = 0
  for _, id in ipairs(conditionIDs or {}) do
    local c = ask("C_Traits", "GetConditionInfo", configID, id)
    local n = type(c) == "table" and c.isGate and ns.PlainNumber(c.spentAmountRequired)
    if n and n > need then need = n end
  end
  return need
end

-- One node as the planner keeps it: its group, place, ranks bought and possible, spell, gate and edges
-- out of it; nil for a hidden node or one in no group.
local function readNode(configID, nodeID, groups)
  local node = ask("C_Traits", "GetNodeInfo", configID, nodeID)
  if type(node) ~= "table" or node.isVisible == false then return nil end
  local group = groupOf(groups, node)
  if not group then return nil end
  return {
    nodeID = nodeID, group = group, x = ns.PlainNumber(node.posX) or 0, y = ns.PlainNumber(node.posY) or 0,
    rank = ns.PlainNumber(node.ranksPurchased) or 0, max = math.max(1, ns.PlainNumber(node.maxRanks) or 1),
    spell = spellOf(configID, node), gate = gateOf(configID, node.conditionIDs), edges = node.visibleEdges or {}, prereqs = {}, anyOf = {},
  }
end

-- Gives each node the lists of nodes it hangs from: the sources of the edges into it that are all required
-- (prereqs) and those of which any one will do (anyOf).
local function linkPrereqs(tree)
  for id, node in pairs(tree.nodes) do
    for _, edge in ipairs(node.edges) do
      local target, kind = type(edge) == "table" and tree.nodes[edge.targetNode], ns.PlainNumber(edge.type) or 0
      local list = target and not TP.LOOSE_EDGES[kind] and (kind == TP.ANY_EDGE and target.anyOf or target.prereqs)
      if list then list[#list + 1] = id end
    end
  end
end

-- The player's talent tree as the planner sees it, or nil on a client without the trait API or a tree:
-- its config, hash, unspent points, groups, and nodes by ID, each with the nodes it hangs from.
function TP.ReadTree()
  local configID = TP.ConfigID()
  local config = configID and ask("C_Traits", "GetConfigInfo", configID)
  local treeID = type(config) == "table" and type(config.treeIDs) == "table" and ns.PlainNumber(config.treeIDs[1])
  if not treeID then return nil end
  local tree = { configID = configID, treeID = treeID, hash = TP.TreeHash(treeID), groups = readGroups(treeID), nodes = {}, points = unspent(configID, treeID) }
  for _, nodeID in ipairs(ask("C_Traits", "GetTreeNodes", treeID) or {}) do
    tree.nodes[nodeID] = readNode(configID, nodeID, tree.groups)
  end
  linkPrereqs(tree)
  return tree
end

-- one for a count of 1, else many with {count} filled in: a whole sentence for each, so a translation
-- can word its singular and plural as its language does.
function TP.Plural(count, one, many)
  return ns.Format(count == 1 and one or many, { count = count })
end

-- A talent's name from its spell, else "talent <id>".
function TP.NodeName(node)
  local get = type(C_Spell) == "table" and C_Spell.GetSpellName
  local name = node.spell and type(get) == "function" and get(node.spell)
  if type(name) == "string" and not ns.IsSecret(name) then return name end
  return ns.Format(L["talent {id}"], { id = node.nodeID })
end

-- The plan ----------------------------------------------------------------------------------------

-- This character's plans: spec group -> { hash, ranks = { [nodeID] = rank } }, made empty.
local function plans()
  VanguardCharDB.talentPlans = type(VanguardCharDB.talentPlans) == "table" and VanguardCharDB.talentPlans or {}
  return VanguardCharDB.talentPlans
end

-- The plan for a spec group (the one in use by default), made empty when there is none: the ranks
-- wanted per talent node, and the hash of the tree it was made on.
function TP.Plan(group)
  group = group or TP.SpecGroup()
  local all = plans()
  if type(all[group]) ~= "table" then all[group] = {} end
  if type(all[group].ranks) ~= "table" then all[group].ranks = {} end
  return all[group]
end

-- Fits the plan to the tree it is shown on: a plan made on another version of the tree keeps the talents
-- still there (ranks capped) and says what was dropped; the plan takes the tree's hash.
function TP.Reconcile(tree, plan)
  if plan.hash == tree.hash then return plan end
  local dropped = 0
  for id, rank in pairs(plan.ranks) do
    local node = tree.nodes[id]
    if not node then plan.ranks[id] = nil dropped = dropped + 1 elseif rank > node.max then plan.ranks[id] = node.max end
  end
  if plan.hash and dropped > 0 then ns.Chat(TP.Plural(dropped, L["Talent planner: the talent tree changed since your plan was made; dropped 1 planned talent it no longer has."], L["Talent planner: the talent tree changed since your plan was made; dropped {count} planned talents it no longer has."])) end
  plan.hash = tree.hash
  return plan
end

-- Sets the rank the plan wants for a talent (clamped to what it can have; at or under what is bought
-- removes it) and repaints.
function TP.SetPlanned(nodeID, rank)
  local tree = TP.tree or TP.ReadTree()
  local node = tree and tree.nodes[nodeID]
  if not node then return end
  rank = math.max(0, math.min(node.max, rank))
  local plan = TP.Plan()
  plan.ranks[nodeID] = rank > node.rank and rank or nil
  TP.KeepOrder(plan, nodeID)
  TP.Refresh()
end

-- The place of each planned talent in the plan's order, by node ID (a plan with no order has none, and a
-- hand-edited file may hold anything).
local function priorities(plan)
  local prio = {}
  for place, id in ipairs(type(plan.order) == "table" and plan.order or {}) do
    if type(id) == "number" and not prio[id] then prio[id] = place end
  end
  return prio
end

-- Where the buying simulation starts: each node's bought rank, the rank the plan wants (never under
-- what is bought), the points spent per group, and the order the plan puts its talents in.
local function startState(tree, plan)
  local state, want, spent = {}, {}, {}
  for id, node in pairs(tree.nodes) do
    state[id], want[id] = node.rank, math.max(node.rank, math.min(node.max, plan.ranks[id] or 0))
    spent[node.group] = (spent[node.group] or 0) + node.rank
  end
  return state, want, spent, priorities(plan)
end

-- Whether the nodes in a list are all full in a simulated state (a node the tree lacks counts as full).
local function allFull(tree, state, ids)
  for _, id in ipairs(ids) do
    local src = tree.nodes[id]
    if src and state[id] < src.max then return false end
  end
  return true
end

-- Whether at least one node in a list is full in a simulated state; an empty list needs none.
local function anyFull(tree, state, ids)
  if #ids == 0 then return true end
  for _, id in ipairs(ids) do
    local src = tree.nodes[id]
    if not src or state[id] >= src.max then return true end
  end
  return false
end

-- Whether a node can take its next rank in a simulated state: its row's gate met, the nodes it hangs from full
-- (all of those it requires, any one of those that are enough alone).
local function buyable(tree, state, spent, node)
  if (spent[node.group] or 0) < node.gate then return false end
  return allFull(tree, state, node.prereqs) and anyFull(tree, state, node.anyOf)
end

-- Whether node a comes before node b in buying order: higher rows first, then left to right, then by ID.
local function before(a, b)
  if a.y ~= b.y then return a.y < b.y end
  if a.x ~= b.x then return a.x < b.x end
  return a.nodeID < b.nodeID
end

-- Whether node a is bought before node b: the one the plan's order puts first (a talent it does not list comes
-- after those it does), else the top-row-first order of `before`.
local function earlier(prio, a, b)
  local pa, pb = prio[a.nodeID] or math.huge, prio[b.nodeID] or math.huge
  if pa ~= pb then return pa < pb end
  return before(a, b)
end

-- The first node in buying order still short of its wanted rank that can be bought now, or nil.
local function nextPick(tree, want, state, spent, prio)
  local best
  for id, node in pairs(tree.nodes) do
    if state[id] < want[id] and buyable(tree, state, spent, node) and (not best or earlier(prio, node, best)) then best = node end
  end
  return best
end

-- Buys ranks in the simulation while something can be bought: the node IDs in order, one per point.
local function simulate(tree, want, state, spent, prio)
  local order, pick = {}, nextPick(tree, want, state, spent, prio)
  while pick do
    state[pick.nodeID], spent[pick.group] = state[pick.nodeID] + 1, spent[pick.group] + 1
    order[#order + 1] = pick.nodeID
    pick = nextPick(tree, want, state, spent, prio)
  end
  return order
end

-- The plan against the tree: the order to buy the planned ranks in (one node ID per point), the nodes
-- whose planned rank can never be reached (stuck), and the plan's size: points planned and bought.
function TP.Resolve(tree, plan)
  local state, want, spent, prio = startState(tree, plan)
  local out = { planned = 0, spent = 0, stuck = {} }
  for id, node in pairs(tree.nodes) do out.planned, out.spent = out.planned + want[id], out.spent + node.rank end
  out.order = simulate(tree, want, state, spent, prio)
  for id in pairs(tree.nodes) do out.stuck[id] = state[id] < want[id] or nil end
  return out
end

-- The game's buttons ------------------------------------------------------------------------------

-- The game's talents window, where this client keeps it (TP.FRAMES), or nil before its part of the game loads.
function TP.Frame()
  for _, path in ipairs(TP.FRAMES) do
    local f = _G[path[1]]
    for i = 2, #path do f = type(f) == "table" and f[path[i]] or nil end
    if type(f) == "table" and f.HookScript then return f end
  end
  return nil
end

-- A talent button's node ID: its GetNodeID, else its nodeID field; nil for a frame that is no talent button.
local function nodeIDOf(frame)
  if type(frame.GetNodeID) == "function" then
    local ok, id = pcall(frame.GetNodeID, frame)
    return ok and ns.PlainNumber(id) or nil
  end
  return ns.PlainNumber(frame.nodeID)
end

-- Adds a frame to out under its node ID when it is a talent button.
local function addButton(out, button)
  local id = type(button) == "table" and nodeIDOf(button)
  if id then out[id] = button end
end

-- Adds the talent buttons among a frame and its children, depth levels down (a frame the game
-- keeps from addons, and what it holds, is skipped).
local function walk(out, frame, depth)
  if depth < 0 or type(frame) ~= "table" or not frame.GetChildren or (frame.IsForbidden and frame:IsForbidden()) then return end
  addButton(out, frame)
  local ok, children = pcall(function() return { frame:GetChildren() } end)
  if not ok then return end
  for _, child in ipairs(children) do walk(out, child, depth - 1) end
end

-- The buttons the window's own lookup gives for the tree's nodes (TalentFrameBaseMixin's GetTalentButtonByNodeID).
local function lookedUp(frame, tree)
  local out = {}
  for id in pairs(tree.nodes) do
    local ok, button = pcall(frame.GetTalentButtonByNodeID, frame, id)
    if ok and type(button) == "table" then out[id] = button end
  end
  return out
end

-- The buttons the window's own enumerator gives (TalentFrameBaseMixin's EnumerateAllTalentButtons), or nil without one.
local function enumerated(frame)
  local ok, iter, a, b = pcall(frame.EnumerateAllTalentButtons, frame)
  if not ok or type(iter) ~= "function" then return nil end
  local out = {}
  for button in iter, a, b do addButton(out, button) end
  return out
end

-- Every talent button the window shows for the tree, by node ID: the window's own lookup or enumerator
-- where it has one, else a walk of its frames TP.BUTTON_DEPTH deep.
function TP.Buttons(frame, tree)
  if type(frame.GetTalentButtonByNodeID) == "function" then return lookedUp(frame, tree) end
  local out = type(frame.EnumerateAllTalentButtons) == "function" and enumerated(frame)
  if out then return out end
  out = {}
  walk(out, frame, TP.BUTTON_DEPTH)
  return out
end

-- The marks ---------------------------------------------------------------------------------------

-- The plan's line for a talent in its tooltip.
local function planLine(node, planned)
  if planned and planned > node.rank then return ns.Format(L["Planned: {planned} of {max} ({bought} bought)"], { planned = planned, max = node.max, bought = node.rank }) end
  return ns.Format(L["Not in your plan ({bought} of {max} bought)"], { bought = node.rank, max = node.max })
end

-- Adds the plan's lines for a talent to the tooltip: its planned rank (in the accent while it has one) and how to change it.
local function addPlanLines(node)
  local planned = TP.Plan().ranks[node.nodeID]
  local r, g, b = T.RGB(planned and "accentText" or "text2")
  GameTooltip:AddLine(planLine(node, planned), r, g, b)
  local hr, hg, hb = T.RGB("text2")
  GameTooltip:AddLine(L["Left-click plans a point, right-click takes one back."], hr, hg, hb)
end

-- The tooltip for a marked talent: the talent's spell, then the plan's lines for it.
function TP.ShowTip(m)
  local node = m.node
  if not node then return end
  TP.hovered = m
  GameTooltip:SetOwner(m, "ANCHOR_RIGHT")
  if node.spell then GameTooltip:SetSpellByID(node.spell) else GameTooltip:SetText(TP.NodeName(node)) end
  addPlanLines(node)
  GameTooltip:Show()
end

-- Puts the tooltip away when the mouse leaves a mark.
local function hideTip(m)
  if TP.hovered == m then TP.hovered = nil end
  GameTooltip:Hide()
end

-- A click on a mark in plan mode: left plans one more rank (from what is bought or planned), right takes one back.
function TP.Click(m, mouse)
  local node = m.node
  if not node then return end
  local now = math.max(node.rank, TP.Plan().ranks[node.nodeID] or 0)
  TP.SetPlanned(node.nodeID, now + (mouse == "RightButton" and -1 or 1))
  T.Sound(mouse == "RightButton" and "off" or "on")
  if TP.hovered == m then TP.ShowTip(m) end
end

-- The mark's parts and scripts: the badge at its top right, the ring, clicks that plan and a tooltip on hover.
local function markParts(m)
  m.badge = T.Text(m:CreateFontString(nil, "OVERLAY"), "auraCount", "accentText")
  m.badge:SetPoint("TOPRIGHT", -2, -2)
  m.ring = T.Glow(m, TP.RING)
  m:RegisterForClicks("LeftButtonUp", "RightButtonUp")
  m:SetScript("OnClick", ns.Guard("click talent plan", function(self, mouse) TP.Click(self, mouse) end))
  m:SetScript("OnEnter", ns.Guard("hover talent plan", function(self) TP.ShowTip(self) end))
  m:SetScript("OnLeave", ns.Guard("leave talent plan", hideTip))
  m:EnableMouse(false)
end

-- The mark on one talent button, made once: a button over it (taking the mouse in plan mode only).
local function markFor(button)
  local m = marks[button]
  if m then return m end
  m = CreateFrame("Button", nil, button)
  m:SetAllPoints(button)
  m:SetFrameLevel(button:GetFrameLevel() + TP.LEVEL_ABOVE)
  markParts(m)
  marks[button] = m
  return m
end

-- Paints one mark: the badge with the planned rank while it is above what is bought (red when the plan
-- can't reach it), the ring on the next pick, and the mouse taken in plan mode.
local function paintMark(m, node, planned, result)
  m.node = node
  m.badge:SetShown(planned ~= nil and planned > node.rank)
  m.badge:SetText(planned and tostring(planned) or "")
  T.Color(m.badge, result.stuck[node.nodeID] and "bad" or "accentText")
  T.ShowGlow(m.ring, result.order[1] == node.nodeID)
  m:EnableMouse(TP.planning == true)
  m:Show()
end

-- Whether the window shows a config other than the one the plan is for (the other spec's tab, or an inspected player).
local function showsOther(frame, tree)
  if type(frame.GetConfigID) ~= "function" then return false end
  local ok, id = pcall(frame.GetConfigID, frame)
  local shown = ok and ns.PlainNumber(id)
  return shown and shown ~= tree.configID or false
end

-- Marks every talent button the window shows now from the tree and plan; marks on buttons that show no
-- talent now are hidden, and so are all of them while the window shows another config than the plan's.
local function paintAll(frame, tree, plan, result)
  for _, m in pairs(marks) do m:Hide() end
  if showsOther(frame, tree) then return end
  for id, button in pairs(TP.Buttons(frame, tree)) do
    local node = tree.nodes[id]
    if node then paintMark(markFor(button), node, plan.ranks[id], result) end
  end
end

-- The bar -----------------------------------------------------------------------------------------

-- The plan's summary: points planned, bought and still to buy, the next pick, and how many can't be reached
-- (the tooltip says why).
function TP.Summary(tree, result)
  local stuck = 0
  for _ in pairs(result.stuck) do stuck = stuck + 1 end
  local parts = { ns.Format(L["{planned} planned, {bought} bought, {left} to buy"], { planned = result.planned, bought = result.spent, left = result.planned - result.spent }) }
  if result.order[1] then parts[#parts + 1] = ns.Format(L["next: {talent}"], { talent = TP.NodeName(tree.nodes[result.order[1]]) }) end
  if stuck > 0 then parts[#parts + 1] = ns.Format(L["{count} unreachable"], { count = stuck }) end
  if tree.points > 0 then parts[#parts + 1] = TP.Plural(tree.points, L["1 point to spend"], L["{count} points to spend"]) end
  return table.concat(parts, "; ")
end

-- Lights a bar button (enabled, full alpha) or greys it (disabled, half alpha).
local function setUsable(button, usable)
  if usable then button:Enable() else button:Disable() end
  button:SetAlpha(usable and 1 or 0.5)
end

-- Puts the summary on the bar and makes Spend planned usable when there is something to spend (out of combat). While
-- the window shows another config than the plan's (`other`: the other spec's tab, an inspected player) the plan is
-- not for what is on screen, so Spend planned and the Plan switch are greyed there; the bar keeps its place.
local function paintBar(tree, result, other)
  local bar = TP.bar
  if not bar then return end
  bar.summary:SetText(TP.Summary(tree, result))
  setUsable(bar.spend, not other and tree.points > 0 and #result.order > 0 and not ns.InCombat())
  setUsable(bar.plan, not other)
end

-- Plan mode on or off: the marks take the mouse, the switch re-reads, the window repaints.
function TP.SetPlanning(on)
  TP.planning = on == true
  if TP.bar then TP.bar.plan:Refresh() end
  TP.Refresh()
end

-- The whole summary in a tooltip, over the summary on the bar (cut short there when it doesn't fit).
local function showSummaryTip(area)
  local text = TP.bar.summary:GetText()
  if not text or text == "" then return end
  GameTooltip:SetOwner(area, "ANCHOR_TOP")
  GameTooltip:SetText(L["Talent plan"], T.RGB("text"))
  local r, g, b = T.RGB("text2")
  GameTooltip:AddLine(text, r, g, b, true)
  if TP.result and next(TP.result.stuck) then GameTooltip:AddLine(TP.UNREACHABLE_NOTE, r, g, b, true) end
  GameTooltip:Show()
end

-- The summary's right end: TP.APPLY_GAP short of the game's Apply Changes button (its ApplyButton, centred
-- on the window's foot) where the window has one, else the bar's end.
local function summaryEnd(bar, frame)
  local apply = frame.ApplyButton
  if type(apply) == "table" and apply.GetLeft then return bar.summary:SetPoint("RIGHT", apply, "LEFT", -TP.APPLY_GAP, 0) end
  bar.summary:SetPoint("RIGHT", bar, "RIGHT", 0, 0)
end

-- The summary after Spend planned: kept clear of the game's buttons (TP.SUMMARY_LINES lines at most, the
-- client cutting the rest), the whole of it in a tooltip on hover.
local function barSummary(bar, frame)
  bar.summary = T.Text(bar:CreateFontString(nil, "OVERLAY"), "small", "text2")
  bar.summary:SetPoint("LEFT", bar.order, "RIGHT", 10, 0)
  summaryEnd(bar, frame)
  bar.summary:SetJustifyH("LEFT")
  bar.summary:SetMaxLines(TP.SUMMARY_LINES)
  bar.tip = CreateFrame("Frame", nil, bar)
  bar.tip:SetAllPoints(bar.summary)
  bar.tip:EnableMouseMotion(true)
  bar.tip:SetScript("OnEnter", ns.Guard("hover talent plan summary", showSummaryTip))
  bar.tip:SetScript("OnLeave", ns.Guard("leave talent plan summary", function() GameTooltip:Hide() end))
end

-- The bar's controls: the Plan switch, Spend planned, and the summary after them.
local function barControls(bar, frame)
  bar.plan = W.Check(bar, L["Plan"], function() return TP.planning == true end, TP.SetPlanning, TP.SWITCH_WIDTH)
  bar.plan:SetHeight(TP.BAR_HEIGHT)
  bar.plan:SetPoint("LEFT", 0, 0)
  bar.spend = ns.WidenToLabel(W.Button(bar, L["Spend planned"], function() TP.SpendPlanned() end, TP.SPEND_WIDTH))
  bar.spend:SetHeight(TP.BAR_HEIGHT - 4)
  bar.spend:SetPoint("LEFT", bar.plan, "RIGHT", 8, 0)
  bar.order = ns.WidenToLabel(W.Button(bar, L["Order..."], function() TP.ToggleOrder() end, TP.ORDER_BUTTON_WIDTH))
  bar.order:SetHeight(TP.BAR_HEIGHT - 4)
  bar.order:SetPoint("LEFT", bar.spend, "RIGHT", 4, 0)
  barSummary(bar, frame)
end

-- The planner's bar along the window's foot, made once.
local function buildBar(frame)
  local bar = CreateFrame("Frame", "Vanguard_TalentPlan", frame)
  bar:SetSize(TP.BAR_WIDTH, TP.BAR_HEIGHT)
  bar:SetPoint("BOTTOMLEFT", frame, "BOTTOMLEFT", TP.BAR_X, TP.BAR_Y)
  bar:SetFrameLevel(frame:GetFrameLevel() + TP.LEVEL_ABOVE)
  barControls(bar, frame)
  TP.bar = bar
end

-- Painting ----------------------------------------------------------------------------------------

-- Reads the tree and plan again and paints the marks and the bar; while the talents window is away only the order window.
function TP.Refresh()
  local frame = TP.Frame()
  if not TP.settings then return end
  if not frame or not frame:IsVisible() then return TP.RefreshOrder() end
  TP.tree = TP.ReadTree()
  if not TP.tree then return end
  local plan = TP.Reconcile(TP.tree, TP.Plan())
  TP.result = TP.Resolve(TP.tree, plan)
  paintAll(frame, TP.tree, plan, TP.result)
  paintBar(TP.tree, TP.result, showsOther(frame, TP.tree))
  TP.RefreshOrder()
end

-- Paints on the next frame (several events in one frame paint once), or now on a client without C_Timer.
function TP.Schedule()
  if TP.pending then return end
  local after = type(C_Timer) == "table" and C_Timer.After
  if type(after) ~= "function" then return TP.Refresh() end
  TP.pending = true
  after(0, function() TP.pending = false ns.Try("talent planner", TP.Refresh) end)
end

-- Hooks the game's talents window, through gates: installed once a session, inert while the module is off. A repaint
-- on show and each time the window is given another config (a spec tab picked, or a player inspected, where the
-- window can), the tooltip put away on hide.
local function hookWindow(frame)
  local scope = TP.scope
  scope:Gate("window shown", TP.Schedule, function(gate) frame:HookScript("OnShow", ns.Guard("show talent window", gate)) end)
  scope:Gate("window hidden", TP.HideTip, function(gate) frame:HookScript("OnHide", ns.Guard("hide talent window", gate)) end)
  if type(frame.SetConfigID) ~= "function" or type(hooksecurefunc) ~= "function" then return end
  scope:Gate("window config", TP.Schedule, function(gate) hooksecurefunc(frame, "SetConfigID", ns.Guard("talent window config", gate)) end)
end

-- Puts the game tooltip away when one of the planner's own frames (a mark or the summary) owns it.
function TP.HideTip()
  local owner = GameTooltip:GetOwner()
  local ours = owner ~= nil and (owner == TP.hovered or (TP.bar ~= nil and owner == TP.bar.tip))
  TP.hovered = nil
  if ours then GameTooltip:Hide() end
end

-- Hooks the game's talents window once it exists: the bar built and the window hooked (both once a session), the
-- bar shown (a restart finds it hidden), and a repaint.
function TP.Attach()
  local frame = TP.Frame()
  if not frame then return end
  if not vgPlanner[frame] then
    vgPlanner[frame] = true
    buildBar(frame)
    hookWindow(frame)
  end
  TP.bar:Show()
  TP.Schedule()
end

-- Spending ----------------------------------------------------------------------------------------

-- A refused commit: drops the ranks Spend planned just staged (hasStaged made sure nothing else was), so a retry
-- can buy them again, and says so.
local function refused(configID)
  ask("C_Traits", "RollbackConfig", configID)
  ns.Chat(L["Talent planner: the game refused to apply talents just now; try again in a moment."])
end

-- Notes the apply, then starts it: the class talents' commit (nil: the talents in use, as the game's window
-- commits), else the trait commit for the config. The note comes first because the game raises its outcome events
-- inside the call (CONFIG_COMMIT_FAILED and TRAIT_CONFIG_UPDATED are SynchronousEvent: forever Blizzard_API
-- DocumentationGenerated/SharedTraitsDocumentation.lua:827, 873), and the handlers below only act on a noted config.
local function startCommit(configID)
  TP.committing, TP.commitUntil = configID, GetTime() + TP.COMMIT_WAIT
  if type(_G.C_ClassTalents) == "table" and type(_G.C_ClassTalents.CommitConfig) == "function" then
    return ask("C_ClassTalents", "CommitConfig", nil)
  end
  return ask("C_Traits", "CommitConfig", configID)
end

-- Applies the staged ranks. A true answer only starts the apply (a cast the game can still cut short, see
-- TP.ApplyFailed), so the config stays noted for COMMIT_WAIT seconds; any other answer (refused, as the game
-- throttles commits, or a call that threw) is a refusal, see refused, unless a failure handler already ran inside
-- the call and cleared the note (it did the rollback and said so).
function TP.Commit(configID)
  local done = startCommit(configID)
  if done ~= true and TP.committing == configID then
    TP.committing = nil
    refused(configID)
  end
  TP.Schedule()
end

-- The config of the apply Vanguard started while it can still fail, or nil (none, or its time ran out).
local function pendingApply()
  if TP.committing and GetTime() <= TP.commitUntil then return TP.committing end
  TP.committing = nil
  return nil
end

-- An apply ended well (TRAIT_CONFIG_UPDATED, configID): Vanguard's, when it was for that config, can no longer fail.
function TP.Applied(_, configID)
  if ns.PlainNumber(configID) == pendingApply() then TP.committing = nil end
end

-- An apply the game cut short (CONFIG_COMMIT_FAILED, configID; forever/Interface/AddOns/Blizzard_SharedTalentUI/
-- Blizzard_SharedTalentFrame.lua ends its commit there): when it is the one Vanguard started, its staged ranks are
-- dropped and chat says so (refused, after a fight), so the next Spend planned and the level-up spend buy again. An
-- apply begun in the game's own window is left to the window.
function TP.ApplyFailed(_, configID)
  local mine = pendingApply()
  if not mine or ns.PlainNumber(configID) ~= mine then return end
  TP.committing = nil
  ns.OutOfCombat(function() refused(mine) end, "talentrefused")
end

-- The names of the first n picks in the order, each once with its count ("Spirit Tap x2").
local function pickNames(tree, order, n)
  local names, seen = {}, {}
  for i = 1, n do
    local id = order[i]
    if seen[id] then seen[id].count = seen[id].count + 1 else seen[id] = { count = 1 } names[#names + 1] = id end
  end
  for i, id in ipairs(names) do names[i] = TP.NodeName(tree.nodes[id]) .. (seen[id].count > 1 and (" x" .. seen[id].count) or "") end
  return table.concat(names, ", ")
end

-- Buys the first count picks of the order, stopping at the first rank the game does not confirm (PurchaseRank
-- answers true; false is a refusal, and nothing at all, which `ask` gives for a call that threw or is missing,
-- is no purchase either). How many were bought.
local function buyRanks(tree, order, count)
  for i = 1, count do
    if ask("C_Traits", "PurchaseRank", tree.configID, order[i]) ~= true then return i - 1 end
  end
  return count
end

-- Says what a spend bought, and names the pick the game refused when it stopped short of wanted.
local function reportSpend(tree, order, bought, wanted)
  local spent = TP.Plural(bought, L["Talent planner: spent 1 point on {talents}."], L["Talent planner: spent {count} points on {talents}."])
  if bought > 0 then ns.Chat(ns.Format(spent, { talents = pickNames(tree, order, bought) })) end
  if bought < wanted then ns.Chat(ns.Format(L["Talent planner: the game refused {talent}; nothing after it was bought."], { talent = TP.NodeName(tree.nodes[order[bought + 1]]) })) end
end

-- True when the talents window holds picks that were never applied (a commit would apply them too).
local function hasStaged(tree) return ask("C_Traits", "ConfigHasStagedChanges", tree.configID) == true end

-- Buys the next n planned ranks (all the points you have when n is nil) in the plan's order and applies
-- what was bought. Nothing in combat, without points, or with nothing planned to buy; chat says which.
function TP.SpendPlanned(n)
  if ns.InCombat() then return ns.Chat(L["Talents can't change in a fight. Try again after it."]) end
  local tree = TP.ReadTree()
  if not tree then return ns.Chat(L["Talent planner: no talent tree to spend in."]) end
  if hasStaged(tree) then return ns.Chat(L["Talent planner: the talents window has picks you haven't applied; apply or undo them first."]) end
  local result = TP.Resolve(tree, TP.Plan())
  local count = math.min(tree.points, #result.order, n or #result.order)
  if count <= 0 then return ns.Chat(tree.points > 0 and L["Talent planner: nothing planned that can be bought now."] or L["Talent planner: no points to spend."]) end
  local bought = buyRanks(tree, result.order, count)
  reportSpend(tree, result.order, bought, count)
  if bought > 0 then TP.Commit(tree.configID) end
end

-- The level-up line: how many points wait and what the plan buys next; the level-up switch buys them instead. It waits
-- for the end of a fight, and a module switched off in that fight is stopped only by the settle after it, so the switch is read.
function TP.Prompt()
  if not TP.settings or not ns.ModuleEnabled("TalentPlanner") then return end
  local tree = TP.ReadTree()
  if not tree or tree.points <= 0 then return end
  local result = TP.Resolve(tree, TP.Plan())
  if #result.order == 0 then return end
  if TP.settings.autoSpend then return TP.SpendPlanned() end
  local line = TP.Plural(tree.points, L["1 talent point to spend; your plan's next pick is {talent} (/vg talents spend buys it)."],
    L["{count} talent points to spend; your plan's next pick is {talent} (/vg talents spend buys it)."])
  local text = ns.Format(line, { talent = TP.NodeName(tree.nodes[result.order[1]]) })
  ns.Notices.Say({ title = L["Talent planner"], text = text, link = "run:talents" })
end

-- You gained a level: in a moment (the point lands first), after combat, the prompt or the spend, when either is on.
local function onLevelUp()
  if not TP.settings or not (TP.settings.levelPrompt or TP.settings.autoSpend) then return end
  local after = type(C_Timer) == "table" and C_Timer.After
  -- The prompt, out of combat.
  local function go() ns.OutOfCombat(function() ns.Try("talent planner", TP.Prompt) end, "talents") end
  if type(after) == "function" then after(TP.LEVEL_DELAY, go) else go() end
end

-- The order -----------------------------------------------------------------------------------------

-- The talents the plan still has points for, in the order they are bought: the plan's order first, the rest
-- top row first. Node IDs, as many as the plan has talents.
function TP.OrderedIDs(tree, plan)
  local prio, nodes = priorities(plan), {}
  for id, node in pairs(tree.nodes) do
    if (plan.ranks[id] or 0) > node.rank then nodes[#nodes + 1] = node end
  end
  table.sort(nodes, function(a, b) return earlier(prio, a, b) end)
  for i, node in ipairs(nodes) do nodes[i] = node.nodeID end
  return nodes
end

-- Takes a talent out of the plan's order, so planning it again joins the end instead of its old place.
local function leaveOrder(plan, nodeID)
  for i = #plan.order, 1, -1 do
    if plan.order[i] == nodeID then table.remove(plan.order, i) end
  end
end

-- A talent planned after the player set an order joins its end, and one taken out of the plan leaves the order (a
-- plan with no order stays top row first).
function TP.KeepOrder(plan, nodeID)
  if type(plan.order) ~= "table" then return end
  if not plan.ranks[nodeID] then leaveOrder(plan, nodeID) return end
  if not priorities(plan)[nodeID] then plan.order[#plan.order + 1] = nodeID end
end

-- The order window: the rows its list shows before it scrolls, its width, and its Move up and Move down buttons' least
-- width (each widens to its label).
TP.ORDER_ROWS, TP.ORDER_WIDTH, TP.ORDER_BUTTON = 8, 444, 84

-- The tree as the order window shows it: the one the last repaint read while the talents window shows, else read now
-- (the cached one is of a window that is away, and its ranks may be old).
local function orderTree()
  local frame = TP.Frame()
  if frame and frame:IsVisible() and TP.tree then return TP.tree end
  return TP.ReadTree()
end

-- Swaps a talent with its neighbour a step away in a list of node ids; false when it has none (the first row up,
-- the last down) or is not in the list.
local function swapNeighbour(ids, nodeID, step)
  for i, id in ipairs(ids) do
    if id == nodeID and ids[i + step] then ids[i], ids[i + step] = ids[i + step], id return true end
  end
  return false
end

-- Moves a planned talent one place up (-1) or down (1) in the order; the order is the plan's own from then on. At
-- an end of the list nothing moves and the plan keeps the order it had.
function TP.MoveInOrder(nodeID, step)
  local tree, plan = orderTree(), TP.Plan()
  if not tree then return end
  local ids = TP.OrderedIDs(tree, plan)
  if not swapNeighbour(ids, nodeID, step) then return end
  plan.order = ids
  TP.Refresh()
  TP.RefreshOrder()
end

-- Goes back to the top-row-first order (the plan's own order forgotten).
function TP.ResetOrder()
  TP.Plan().order = nil
  TP.Refresh()
  TP.RefreshOrder()
end

-- An order row's text: the place, name and points still to buy, on one line in whatever room the buttons leave.
local function orderText(row)
  row.text = T.Text(row:CreateFontString(nil, "OVERLAY"), "label", "text")
  row.text:SetPoint("LEFT", row, "LEFT", T.SPACE.tight, 0)
  row.text:SetPoint("RIGHT", row.up, "LEFT", -T.SPACE.col, 0)
  row.text:SetJustifyH("LEFT")
  row.text:SetWordWrap(false)
end

-- An order row: the talent's place and name, with the points still to buy, and Move up and Move down buttons.
local function orderRow(parent)
  local row = W.Row(parent, T.ROW.height, { width = TP.ORDER_WIDTH - 2 * T.SPACE.pad })
  row.down = ns.WidenToLabel(W.Button(row, L["Move down"], function() TP.MoveInOrder(row.nodeID, 1) end, TP.ORDER_BUTTON))
  row.up = ns.WidenToLabel(W.Button(row, L["Move up"], function() TP.MoveInOrder(row.nodeID, -1) end, TP.ORDER_BUTTON))
  row.down:SetPoint("RIGHT", row, "RIGHT", 0, 0)
  row.up:SetPoint("RIGHT", row.down, "LEFT", -T.SPACE.tight, 0)
  orderText(row)
  return row
end

-- Paints one order row for the talent at place i of the order.
local function paintOrderRow(row, tree, plan, id, i)
  local node = tree.nodes[id]
  row.nodeID = id
  row.text:SetText(ns.Format(L["{place}. {talent} ({count})"], { place = i, talent = TP.NodeName(node), count = plan.ranks[id] - node.rank }))
  row:SetPoint("TOPLEFT", row:GetParent(), "TOPLEFT", 0, -(i - 1) * T.ROW.height)
  row:Show()
end

-- Repaints the order window, when it shows: a row per planned talent in the order they are bought, and a note
-- when nothing is planned.
function TP.RefreshOrder()
  local f = TP.orderFrame
  if not (f and f:IsShown()) then return end
  local tree, plan = orderTree(), TP.Plan()
  local ids = tree and TP.OrderedIDs(tree, plan) or {}
  f.rows.Reset()
  for i, id in ipairs(ids) do paintOrderRow(f.rows.Next(), tree, plan, id, i) end
  f.list:Fit(#ids * T.ROW.height)
  f.empty:SetShown(#ids == 0)
end

-- The order window's list (a scroll view of rows) and the note shown over it while nothing is planned.
local function orderList(f)
  local top = T.CONTROL.inset + T.SPACE.col
  f.list = ns.ScrollView(f, { width = TP.ORDER_WIDTH - 2 * T.SPACE.pad })
  f.list:SetPoint("TOPLEFT", f, "TOPLEFT", T.SPACE.pad, -top)
  f.list:SetSize(TP.ORDER_WIDTH - 2 * T.SPACE.pad, TP.ORDER_ROWS * T.ROW.height)
  f.rows = ns.QuestParts.Pool(f.list.child, orderRow)
  f.empty = T.Text(f:CreateFontString(nil, "OVERLAY"), "small", "muted")
  f.empty:SetPoint("TOPLEFT", f.list, "TOPLEFT", T.SPACE.tight, -T.SPACE.tight)
  f.empty:SetWidth(TP.ORDER_WIDTH - 2 * T.SPACE.pad - T.SPACE.col)
  f.empty:SetJustifyH("LEFT")
  f.empty:SetText(L["Nothing is planned yet. Switch Plan on and click talents."])
end

-- The order window's foot: what the order means, and the button that goes back to top row first.
local function orderFoot(f)
  f.hint = T.Text(f:CreateFontString(nil, "OVERLAY"), "small", "text2")
  f.hint:SetPoint("TOPLEFT", f.list, "BOTTOMLEFT", T.SPACE.tight, -T.SPACE.gap)
  f.hint:SetWidth(TP.ORDER_WIDTH - 2 * T.SPACE.pad - T.SPACE.tight)
  f.hint:SetJustifyH("LEFT")
  f.hint:SetText(L["Spend planned buys in this order, as far as the talent tree allows. Move a talent up to buy it sooner."])
  f.reset = ns.WidenToLabel(W.Button(f, L["Top row first"], function() TP.ResetOrder() end, 120))
  f.reset:SetPoint("BOTTOMLEFT", T.SPACE.pad, T.SPACE.pad)
end

-- Builds the order window (hidden): a dialog with the list, the hint and the reset button.
function TP.BuildOrder()
  local height = T.CONTROL.inset + T.SPACE.col + TP.ORDER_ROWS * T.ROW.height + 2 * T.SPACE.col + T.BUTTON_H + 2 * T.SPACE.pad + 2 * T.SPACE.section
  local f = ns.Dialog("Vanguard_TalentOrder", TP.ORDER_WIDTH, height, L["Talent plan order"])
  TP.orderFrame = f
  orderList(f)
  orderFoot(f)
  return f
end

-- Opens or closes the order window (built the first time, in a fight too: it is Vanguard's own unprotected dialog).
function TP.ToggleOrder()
  if not TP.settings then return ns.Chat(L["The Talent planner is off (/vg > Modules)."]) end
  if not TP.orderFrame then TP.BuildOrder() end
  TP.orderFrame:SetShown(not TP.orderFrame:IsShown())
  TP.RefreshOrder()
end

-- Sharing -----------------------------------------------------------------------------------------

-- How many points a set of ranks adds up to.
local function countRanks(ranks)
  local n = 0
  for _, rank in pairs(ranks) do n = n + rank end
  return n
end

-- The ranks in a pasted plan that read as a talent and a rank (whole numbers above zero).
local function cleanRanks(ranks)
  local out = {}
  for id, rank in pairs(ranks) do
    if type(id) == "number" and type(rank) == "number" and rank >= 1 then out[id] = math.floor(rank) end
  end
  return out
end

-- This spec group's plan as a string to share: your class, the tree's hash and the ranks; nil and why when it is empty.
function TP.Export()
  local plan = TP.Plan()
  if not next(plan.ranks) then return nil, L["this spec's plan is empty"] end
  local _, class = UnitClass("player")
  return ns.Serialize.Encode("talents", { class = not ns.IsSecret(class) and class or nil, hash = plan.hash, ranks = plan.ranks })
end

-- Checks a pasted plan string, for your class only: its ranks and tree hash, or false and why (a string with
-- no usable rank is refused). Changes nothing; the tree it was made on is checked at the next repaint (TP.Reconcile).
function TP.ReadImport(text)
  local scope, data = ns.Serialize.Decode(text)
  if not scope then return false, data end
  if scope ~= "talents" or type(data) ~= "table" or type(data.ranks) ~= "table" then return false, L["that is not a talent plan"] end
  local class = ns.PlainText(select(2, UnitClass("player")))
  if type(data.class) == "string" and class and data.class ~= class then return false, ns.Format(L["that plan is for a {class}"], { class = ns.ClassName(data.class) }) end
  local ranks = cleanRanks(data.ranks)
  if not next(ranks) then return false, L["that plan has no talents in it"] end
  return ranks, type(data.hash) == "string" and data.hash or nil
end

-- Makes checked ranks (TP.ReadImport) the plan of a spec group (the current one when none is named), and says how many points it holds.
function TP.ApplyImport(ranks, hash, group)
  local plan = TP.Plan(group)
  plan.ranks, plan.hash, plan.order = ranks, hash, nil
  TP.Refresh()
  ns.Chat(TP.Plural(countRanks(ranks), L["Talent plan imported: 1 point."], L["Talent plan imported: {count} points."]))
end

-- /vg talents export, and the options button: the plan as a string in a box to copy.
function TP.ExportDialog()
  local text, err = TP.Export()
  if not text then return ns.Chat(ns.Format(L["Nothing to export: {reason}."], { reason = err })) end
  ns.ShowText(L["Vanguard talent plan  Ctrl+C to copy"], text)
end

-- Asks before checked ranks replace a plan that holds points (a "danger" question: the old plan is not kept).
-- The group is taken when the question is asked: a switch of talent group before the click must not write the other group's plan.
local function askReplace(ranks, hash)
  local group = TP.SpecGroup()
  local question = ns.Format(L["Replace this spec's talent plan (planned points: {old}) with the plan from this string (planned points: {new})? This can't be undone."], { old = countRanks(TP.Plan(group).ranks), new = countRanks(ranks) })
  ns.Ask(question, L["Replace"], function() TP.ApplyImport(ranks, hash, group) end, nil, "danger")
end

-- Imports a pasted plan (the import box's answer, and Paste anything's): a plan that holds points is replaced only on
-- a Yes; one that can't be read says why, the box still open.
function TP.ImportText(text)
  local ranks, hash = TP.ReadImport(text)
  if not ranks then return ns.Chat(ns.Format(L["Import failed: {reason}."], { reason = hash })) end
  ns.HideText()
  if countRanks(TP.Plan().ranks) == 0 then return TP.ApplyImport(ranks, hash) end
  askReplace(ranks, hash)
end

-- /vg talents import, and the options button: a box to paste a plan into.
function TP.ImportDialog()
  ns.AskText(L["Paste a talent plan, then Import"], TP.ImportText)
end

-- Empties the plan of a spec group (the current one when none is named; the answer Yes to TP.AskClear).
function TP.Clear(group)
  local plan = TP.Plan(group)
  plan.ranks, plan.order = {}, nil
  TP.Refresh()
  ns.Chat(L["Talent plan cleared."])
end

-- /vg talents clear and Clear this spec's plan: asks first (a "danger" question: it can't be undone), then empties it.
-- The group is taken when the question is asked: a switch of talent group before the click must not clear the other group's plan.
function TP.AskClear()
  local group = TP.SpecGroup()
  local points = countRanks(TP.Plan(group).ranks)
  local question = TP.Plural(points, L["Clear this spec's talent plan (1 point planned)? This can't be undone."], L["Clear this spec's talent plan ({count} points planned)? This can't be undone."])
  ns.Ask(question, L["Clear"], function() TP.Clear(group) end, nil, "danger")
end

-- Commands and options ------------------------------------------------------------------------------

-- /vg talents: the plan's summary in chat.
local function summaryCommand()
  local tree = TP.ReadTree()
  if not tree then return ns.Chat(L["Talent planner: this client has no talent tree to read."]) end
  ns.Chat(ns.Format(L["Talent plan: {summary}."], { summary = TP.Summary(tree, TP.Resolve(tree, TP.Reconcile(tree, TP.Plan()))) }))
end

-- /vg talents plan: plan mode on or off, said in chat.
local function planCommand()
  TP.SetPlanning(not TP.planning)
  ns.Chat(TP.planning and L["Plan mode on: click talents on the talents window to plan them."] or L["Plan mode off."])
end

-- /vg talents spend: the planned points bought.
local function spendCommand()
  TP.SpendPlanned()
end

-- /vg talents <word>: what each word does.
-- /vg talents order: the order window.
local function orderCommand()
  TP.ToggleOrder()
end

TP.COMMANDS = {
  plan = planCommand, spend = spendCommand, order = orderCommand, clear = TP.AskClear, export = TP.ExportDialog, import = TP.ImportDialog,
}

-- /vg talents [plan|spend|order|clear|export|import]: the plan's summary, or one of those.
function TP.Command(rest)
  if not TP.settings then return ns.Chat(L["The Talent planner is off (/vg > Modules)."]) end
  local sub = TP.COMMANDS[(rest or ""):match("^(%a*)"):lower()]
  if sub then return sub() end
  summaryCommand()
end

-- get/set and the default for one of the planner's settings.
local function setting(key)
  -- The setting's saved value.
  local function get() return ns.Settings("TalentPlanner", TP.defaults)[key] end
  return ns.Options.Tag(get, "TalentPlanner", key), function(v) ns.Settings("TalentPlanner", TP.defaults)[key] = v end, TP.defaults[key]
end

-- The Talents page: how to plan, the level-up switches, and the plan's export, import and clear.
local function rows()
  return {
    { "header", L["Talent planner"] },
    { "text", L["On the talents window, switch Plan on and click talents to set the ranks you want (right-click takes one back). The planned rank sits on each talent, the next point to buy wears a ring, and Spend planned buys the next picks in order. Plans are kept per character and spec."] },
    { "check", L["Say the next pick at a level-up"], setting("levelPrompt") },
    { "check", L["Spend planned points at a level-up"], setting("autoSpend") },
    { "button", L["Export this spec's plan"], TP.ExportDialog },
    { "button", L["Import a plan"], TP.ImportDialog },
    { "button", L["Clear this spec's plan"], TP.AskClear },
  }
end

ns.Options.AddPage({ key = "talents", title = L["Talents"], icon = "NavTalents", order = 87, rows = rows })

-- Module entry point (Core/Modules.lua): the window hooked now or when its part of the game loads (the hooks are
-- gates), repaints on tree changes, and the level-up prompt; all through the scope.
function TP.Enable(settings, scope)
  TP.settings, TP.scope = settings, scope
  TP.Attach()
  scope:On("ADDON_LOADED", TP.Attach)
  for _, event in ipairs(TP.EVENTS) do scope:On(event, TP.Schedule) end
  scope:On("PLAYER_LEVEL_UP", onLevelUp)
  scope:On("TRAIT_CONFIG_UPDATED", TP.Applied)
  scope:On("CONFIG_COMMIT_FAILED", TP.ApplyFailed)
end

-- Switched off: plan mode ends, the marks on the game's talent buttons stop taking the mouse and hide, the bar
-- (with Spend planned) and the order window hide, and the module reads as off (no settings), so nothing can be
-- spent or planned through it; the guards on spending are untouched. The window's hooks go inert with the scope.
function TP.Disable()
  TP.planning = false
  for _, m in pairs(marks) do
    m:EnableMouse(false)
    m:Hide()
  end
  if TP.bar then TP.bar:Hide() end
  if TP.orderFrame then TP.orderFrame:Hide() end
  TP.settings = nil
end
