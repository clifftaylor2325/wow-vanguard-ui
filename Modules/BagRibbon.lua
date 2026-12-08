-- The Gained ribbon (part of the Bags module, Modules/BagHaul.lua counts what came in): a small card that lists a burst
-- of loot, the item icons and their names with how many, beside the open bag or above the backpack button when the bag
-- is closed. It shows a moment after the burst ends and stays a few seconds, fading in and out as the theme's fades
-- do (none with Reduce motion), and never in a fight, where nothing should take your eye. A switch under Bars and bags
-- turns it off.

local ADDON, ns = ...
local L = ns.L

local T = ns.Theme
local BG = ns.GetModule("Bags")

-- The ribbon's size in units: its width, an icon's side and the space round its parts.
BG.RIBBON = { width = 230, icon = 24, pad = T.SPACE.gap }

-- An icon of the ribbon, made once: the item's picture, its bevel cropped off.
local function iconOf(ribbon, i)
  ribbon.icons[i] = ribbon.icons[i] or ribbon:CreateTexture(nil, "ARTWORK")
  local icon, R = ribbon.icons[i], BG.RIBBON
  icon:SetSize(R.icon, R.icon)
  icon:SetPoint("TOPLEFT", ribbon, "TOPLEFT", R.pad + (i - 1) * (R.icon + T.SPACE.tight), -R.pad)
  T.Crop(icon)
  return icon
end

-- The ribbon's line of names under its icons, wrapping inside its width.
local function addNames(ribbon)
  local R = BG.RIBBON
  ribbon.names = T.Text(ribbon:CreateFontString(nil, "OVERLAY"), "small", "text2")
  ribbon.names:SetPoint("TOPLEFT", ribbon, "TOPLEFT", R.pad, -(R.pad + R.icon + T.SPACE.tight))
  ribbon.names:SetWidth(R.width - 2 * R.pad)
  ribbon.names:SetJustifyH("LEFT")
end

-- The ribbon, made once: a floating card with a row of icons and a line of names under it.
local function ribbonOf()
  if BG.ribbon then return BG.ribbon end
  local ribbon = CreateFrame("Frame", "VanguardGainedRibbon", UIParent)
  T.Panel(ribbon, { shadow = true, size = "card" })
  ribbon:SetWidth(BG.RIBBON.width)
  ribbon.icons = {}
  addNames(ribbon)
  ribbon:Hide()
  BG.ribbon = ribbon
  return ribbon
end

-- The burst's item IDs, the most first (ties by ID, so a ribbon reads the same each time).
local function ordered(burst)
  local ids = {}
  for id in pairs(burst) do ids[#ids + 1] = id end
  table.sort(ids, function(a, b) if burst[a] ~= burst[b] then return burst[a] > burst[b] end return a < b end)
  return ids
end

-- The names line: each item with its count ("Mageroyal x3"), in the icons' order, the items the client has not named
-- yet left out.
local function namesOf(ids, burst)
  local parts = {}
  for _, id in ipairs(ids) do
    local name = C_Item.GetItemInfo(id)
    if name then parts[#parts + 1] = ns.Format(L["{item} x{n}"], { item = name, n = burst[id] }) end
  end
  return table.concat(parts, ", ")
end

-- Fills the ribbon from the burst: an icon for the first few items, the names under them, its height to fit.
local function fill(ribbon, burst)
  local ids = ordered(burst)
  local shown = math.min(#ids, BG.HAUL.ribbonIcons)
  for i, icon in ipairs(ribbon.icons) do icon:SetShown(i <= shown) end
  for i = 1, shown do
    local icon = iconOf(ribbon, i)
    icon:SetTexture(select(5, C_Item.GetItemInfoInstant(ids[i])))
    icon:Show()
  end
  ribbon.names:SetText(namesOf(ids, burst))
  ribbon:SetHeight(2 * BG.RIBBON.pad + BG.RIBBON.icon + T.SPACE.tight + ribbon.names:GetStringHeight())
end

-- Where the ribbon stands: left of the open bag along its top, else above the backpack button, else over the
-- screen's bottom-right corner where the bags open.
local function place(ribbon)
  local bag, backpack = BG.sectionFrame, _G.MainMenuBarBackpackButton
  ribbon:ClearAllPoints()
  if type(bag) == "table" and bag:IsShown() then return ribbon:SetPoint("TOPRIGHT", bag, "TOPLEFT", -T.SPACE.gap, 0) end
  if type(backpack) == "table" and backpack:IsShown() then return ribbon:SetPoint("BOTTOMRIGHT", backpack, "TOPRIGHT", 0, T.SPACE.gap) end
  ribbon:SetPoint("BOTTOMRIGHT", UIParent, "BOTTOMRIGHT", -T.SPACE.section, T.SPACE.section * 8)
end

-- Shows the burst of loot on the ribbon for a few seconds, then fades it out; in a fight, or switched off, the burst
-- is dropped unseen (it still counts toward the session).
function BG.ShowRibbon()
  local burst = BG.haul.burst
  BG.haul.burst = {}
  if ns.Fighting() or not BG.RibbonOn() or next(burst) == nil then return end
  local ribbon = ribbonOf()
  fill(ribbon, burst)
  place(ribbon)
  T.FadeIn(ribbon)
  ns.AfterStill("bag gained ribbon", BG.HAUL.ribbonFor, function() T.FadeOut(ribbon) end)
end

-- The ribbon switch under Bars and bags: off hides a ribbon showing now.
function BG.RibbonChanged()
  if not BG.RibbonOn() and BG.ribbon then BG.ribbon:Hide() end
end
