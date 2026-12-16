-- Smart buttons: a short row of buttons that fill themselves from your bags: Eat, Drink, Health potion, Mana potion,
-- Bandage, and Go fast (a mount from your collection, else Travel Form, Ghost Wolf or Aspect of the Cheetah, whichever
-- you know). Each picks the best you can use: the highest level you meet, and among equals what you conjured (it has
-- no sell price). Each has a key in the game's Key Bindings window under Vanguard; the row can be hidden (Action bars
-- page) and the keys still work. These are buttons the game protects: what they hold changes only out of a fight, so a
-- stack found mid-fight is taken up after it. Food and drink are told by the spell they cast ("Food", "Drink"), potions
-- by theirs ("Healing Potion", "Restore Mana") and bandages by their kind; the spell ids are the classic database's,
-- UNVERIFIED in game.

local ADDON, ns = ...

local L = ns.L

local A = ns.Auras
local O = ns.Options

local SM = ns.Module("SmartButtons", { defaults = { show = true }, live = true })

O.MODULE_INFO.SmartButtons = { L["Smart buttons"], L["Eat, drink, potion, bandage and mount buttons that fill themselves from your bags, with a key each."] }

-- What changes what the buttons hold (the journal's usability event: a mount refused at login or in a place becomes usable).
SM.EVENTS = { "BAG_UPDATE_DELAYED", "PLAYER_LEVEL_UP", "SPELLS_CHANGED", "NEW_MOUNT_ADDED", "MOUNT_JOURNAL_USABILITY_CHANGED", "PLAYER_REGEN_ENABLED",
  "GET_ITEM_INFO_RECEIVED" }
-- A button's size and the room between two; the row's spot, at the top right of the screen's middle (the room every setup layout leaves).
SM.SIZE, SM.GAP = 32, 4
SM.SPOT = { "TOP", "TOP", 236, -64 }
-- Item class Consumable and its subclasses (Enum.ItemClass, Enum.ItemConsumableSubclass): the plain one vanilla's
-- item data files every consumable under, potion, food and drink, bandage.
SM.CONSUMABLE, SM.PLAIN, SM.POTION, SM.MEAL, SM.BANDAGE = 0, 0, 1, 5, 7

-- The buttons in order: their key, frame name (Bindings.xml names it), words, the picture shown while empty, and for
-- an item kind, the subclass and the spells (by id; their names tell the kind) its items cast. UNVERIFIED in game:
-- the spell ids (Food 433, Drink 430, Healing Potion 439/441, Restore Mana 437/438, First Aid 746).
SM.KINDS = {
  { key = "eat", frame = "Vanguard_SmartEat", name = L["Eat"], icon = "Interface\\Icons\\INV_Misc_Food_15", sub = SM.MEAL, spells = { 433 } },
  { key = "drink", frame = "Vanguard_SmartDrink", name = L["Drink"], icon = "Interface\\Icons\\INV_Drink_07", sub = SM.MEAL, spells = { 430 } },
  { key = "health", frame = "Vanguard_SmartHealth", name = L["Health potion"], icon = "Interface\\Icons\\INV_Potion_51", sub = SM.POTION,
    spells = { 439, 441 } },
  { key = "mana", frame = "Vanguard_SmartMana", name = L["Mana potion"], icon = "Interface\\Icons\\INV_Potion_76", sub = SM.POTION, spells = { 437, 438 } },
  { key = "bandage", frame = "Vanguard_SmartBandage", name = L["Bandage"], icon = "Interface\\Icons\\INV_Misc_Bandage_15", sub = SM.BANDAGE, spells = { 746 } },
  { key = "fast", frame = "Vanguard_SmartFast", name = L["Go fast"], icon = "Interface\\Icons\\Ability_Mount_RidingHorse" },
}
-- The class spells Go fast falls back to, in order: Travel Form, Ghost Wolf, Aspect of the Cheetah.
SM.FAST_SPELLS = { 783, 2645, 5118 }

for _, kind in ipairs(SM.KINDS) do _G["BINDING_NAME_CLICK " .. kind.frame .. ":LeftButton"] = ns.Format(L["Smart button: {name}"], { name = kind.name }) end

-- What each button holds now, by key: { item = id } or { spell = id }, or nil.
SM.holds = {}

-- Picking the best ---------------------------------------------------------------------------------

-- Whether an item casts one of the spells (by the client's names for them).
local function casts(id, spells)
  local spell = ns.PlainText((ns.CallIf(C_Item, "GetItemSpell", id)))
  if not spell then return false end
  for _, name in ipairs(ns.SpellNames(spells)) do
    if name == spell then return true end
  end
  return false
end

-- Whether an item is of a kind: a consumable of its subclass (or the plain one, as vanilla's data files them) that
-- casts one of its spells.
function SM.IsKind(id, kind)
  local _, _, _, _, _, class, sub = ns.CallIf(C_Item, "GetItemInfoInstant", id)
  sub = ns.PlainNumber(sub)
  if ns.PlainNumber(class) ~= SM.CONSUMABLE or (sub ~= kind.sub and sub ~= SM.PLAIN) then return false end
  return casts(id, kind.spells)
end

-- An item's rank among its kind, or nil when you can't use it: the level it asks for first, then its item level, and
-- a conjured one (no sell price) before a bought one of the same level.
function SM.Rank(id, level)
  local _, _, _, itemLevel, needs, _, _, _, _, _, price = ns.CallIf(C_Item, "GetItemInfo", id)
  needs = ns.PlainNumber(needs)
  if not needs or needs > level or not ns.IsTrue(ns.CallIf(C_PlayerInfo, "CanUseItem", id)) then return nil end
  return needs * 1000 + (ns.PlainNumber(itemLevel) or 0) + (ns.PlainNumber(price) == 0 and 0.5 or 0)
end

-- The item ids in the bags you carry, each once.
local function carried()
  local out, seen = {}, {}
  for bag = 0, ns.GetModule("Merchant").LAST_BAG do
    for slot = 1, ns.PlainNumber(ns.CallIf(C_Container, "GetContainerNumSlots", bag)) or 0 do
      local info = ns.PlainTable(ns.CallIf(C_Container, "GetContainerItemInfo", bag, slot))
      local id = info and ns.PlainNumber(info.itemID)
      if id and not seen[id] then seen[id], out[#out + 1] = true, id end
    end
  end
  return out
end

-- The best item of a kind among the ids, or nil.
function SM.Best(ids, kind, level)
  local best, top
  for _, id in ipairs(ids) do
    local r = SM.IsKind(id, kind) and SM.Rank(id, level)
    if r and (not top or r > top) then best, top = id, r end
  end
  return best
end

-- Whether a mount from the journal is yours and can be shown on this character.
local function ownMount(id)
  local _, spellID, _, _, usable, _, favorite, _, _, hidden, collected = C_MountJournal.GetMountInfoByID(id)
  if not (ns.IsTrue(collected) and ns.IsTrue(usable) and not ns.IsTrue(hidden)) then return nil end
  return ns.PlainNumber(spellID), ns.IsTrue(favorite)
end

-- Your mount's spell: a favourite first, else the first one you have; nil without the journal or a mount.
function SM.MountSpell()
  if type(C_MountJournal) ~= "table" or type(C_MountJournal.GetMountIDs) ~= "function" then return nil end
  local first
  for _, id in ipairs(C_MountJournal.GetMountIDs() or {}) do
    local spell, favorite = ownMount(id)
    if spell and favorite then return spell end
    first = first or spell
  end
  return first
end

-- Go fast's spell: your mount, else the first class travel spell you know.
function SM.FastSpell()
  local mount, known = SM.MountSpell(), ns.SpellKnownCall()
  if mount or not known then return mount end
  for _, id in ipairs(SM.FAST_SPELLS) do
    if ns.IsTrue(known(id)) then return id end
  end
end

-- What every button should hold now, by key.
function SM.Picks()
  local ids, level, picks = carried(), ns.PlainNumber(ns.CallIf(_G, "UnitLevel", "player")) or 1, {}
  for _, kind in ipairs(SM.KINDS) do
    if kind.sub then
      local id = SM.Best(ids, kind, level)
      picks[kind.key] = id and { item = id } or nil
    end
  end
  local fast = SM.FastSpell()
  picks.fast = fast and { spell = fast } or nil
  return picks
end

-- The buttons ------------------------------------------------------------------------------------

-- A button's secure action for what it holds: use the item, cast the spell, or nothing.
local function arm(b, hold)
  b:SetAttribute("type", hold and (hold.item and "item" or "spell") or nil)
  b:SetAttribute("item", hold and hold.item and ("item:" .. hold.item) or nil)
  b:SetAttribute("spell", hold and hold.spell or nil)
end

-- The picture of what a button holds: its item's, or its spell's; nil for nothing.
function SM.Picture(hold)
  if hold and hold.item then return (select(5, ns.CallIf(C_Item, "GetItemInfoInstant", hold.item))) end
  return hold and hold.spell and ns.CallIf(C_Spell, "GetSpellTexture", hold.spell) or nil
end

-- What a button shows: its item's or spell's picture and count, or the kind's picture greyed while it holds nothing.
local function show(b, kind, hold)
  b.icon:SetTexture(SM.Picture(hold) or kind.icon)
  b.icon:SetDesaturated(hold == nil)
  local count = hold and hold.item and ns.PlainNumber(ns.CallIf(C_Item, "GetItemCount", hold.item)) or 0
  b.count:SetText(count > 1 and tostring(count) or "")
end

-- The tooltip: the item or spell, else what the button is for and that you have none.
local function tooltip(b)
  local hold = SM.holds[b.kind.key]
  GameTooltip:SetOwner(b, "ANCHOR_TOP")
  if hold and hold.item then GameTooltip:SetItemByID(hold.item)
  elseif hold and hold.spell then GameTooltip:SetSpellByID(hold.spell)
  else GameTooltip:SetText(ns.Format(L["{name}: nothing in your bags for it"], { name = b.kind.name })) end
  GameTooltip:Show()
end

-- One button, made once: the game's secure action button with the aura icon's dress, its tooltip and its kind.
local function button(kind)
  local b = CreateFrame("Button", kind.frame, SM.holder, "SecureActionButtonTemplate")
  local parts = A.Dress(b, { size = SM.SIZE })
  b.icon, b.count, b.kind = parts.icon, parts.count, kind
  b:RegisterForClicks("AnyUp", "AnyDown")
  b:SetScript("OnEnter", ns.Guard("smart button tooltip", tooltip))
  b:SetScript("OnLeave", ns.Guard("smart button tooltip off", function() GameTooltip:Hide() end))
  return b
end

-- The row's buttons, made once (out of a fight: they are protected), in a row from the holder's left.
local function buttons()
  local out = {}
  for i, kind in ipairs(SM.KINDS) do
    local b = button(kind)
    b:SetPoint("LEFT", (i - 1) * (SM.SIZE + SM.GAP), 0)
    out[i] = b
  end
  return out
end

-- Fills every button from your bags and spells (out of a fight: the buttons are protected); made at the first fill.
-- Switched off, it does nothing: a fill asked in a fight can run after the switch-off emptied the buttons.
function SM.Fill()
  if not SM.settings then return end
  SM.buttons = SM.buttons or buttons()
  SM.holds = SM.Picks()
  for _, b in ipairs(SM.buttons) do
    arm(b, SM.holds[b.kind.key])
    show(b, b.kind, SM.holds[b.kind.key])
  end
end

-- Fills the buttons now, or once the fight is over (one wait however often asked).
local function fillSoon()
  ns.OutOfCombat(SM.Fill, "smart buttons")
end

-- Shows or hides the row (the setting); hidden, its keys still click the buttons.
function SM.ShowRow()
  ns.OutOfCombat(function() SM.holder:SetShown(SM.settings ~= nil and SM.settings.show == true) end, "smart buttons row")
end

-- Module entry point (Core/Modules.lua): the holder placed (its buttons are made at the first fill, out of a fight),
-- filled, and filled again as the bags, your level, spells or mounts change.
function SM.Enable(settings, scope)
  SM.settings = settings
  if not SM.holder then
    SM.holder = CreateFrame("Frame", "Vanguard_SmartButtons", UIParent)
    SM.holder:SetSize(#SM.KINDS * (SM.SIZE + SM.GAP) - SM.GAP, SM.SIZE)
  end
  scope:Mover(SM.holder, "smartbuttons", L["Smart buttons"], SM.SPOT)
  for _, event in ipairs(SM.EVENTS) do scope:On(event, fillSoon) end
  SM.ShowRow()
  fillSoon()
end

-- Switched off: the buttons are emptied, so a key bound to one does nothing (the scope hides the row).
function SM.Disable()
  SM.settings = nil
  ns.OutOfCombat(function() for _, b in ipairs(SM.buttons or {}) do arm(b, nil) end end, "smart buttons off")
end
