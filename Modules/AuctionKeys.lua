-- Auction workbench, keys for the Posting run (design D3, B4b; Modules/AuctionRun.lua is the run, Modules/AuctionSell.lua the card
-- its buttons are on): two entries in the game's Key Bindings window under Vanguard, "Posting run: Post" and "Posting run: Skip",
-- with no default key (Enter is the chat key and Space is jump, so a default would post what a player reaching for chat did not
-- mean to). Bindings.xml names them CLICK bindings on two buttons of Vanguard's own, Vanguard_AuctionRunPost and
-- Vanguard_AuctionRunSkip, which this file makes when the house first shows.
--   * A key does what a click on the card's own button does: the button's Click runs the card's Post (or Skip), so the post
--     is the card's one restricted call from the press, with every check the button has (the dwell, the throttle, a price,
--     Confirm). A key press on a Post that is off does nothing.
--   * Only while a run is on, the Posting page is showing and no fight is on; otherwise the press does nothing at all.
--   * Not for sale and Stop have no key: both throw something away. The mouse wheel is never bound.
--
-- Standing rules here: nothing protected is touched and nothing is sent from here; the buttons are Vanguard's own frames, not
-- secure, hold no field of a game frame and set no script of one.

local ADDON, ns = ...
local L = ns.L

local AH = ns.GetModule("AuctionHelper")

-- The Key Bindings window's header for Vanguard's entries and the name of each entry: by the CLICK command Bindings.xml names.
BINDING_HEADER_VANGUARD = "Vanguard"
AH.KEY_BUTTONS = {
  { frame = "Vanguard_AuctionRunPost", card = "post", name = L["Posting run: Post"] },
  { frame = "Vanguard_AuctionRunSkip", card = "skip", name = L["Posting run: Skip"] },
}
for _, key in ipairs(AH.KEY_BUTTONS) do _G["BINDING_NAME_CLICK " .. key.frame .. ":LeftButton"] = key.name end

-- Whether a key may act now: a run is on, the Posting page shows and no fight is on.
function AH.KeysLive()
  return AH.run ~= nil and AH.hostPage == AH.POSTING and not ns.InCombat() and not AH.run.fight
end

-- A key pressed for the card's button `card` ("post" or "skip"): a click on that button when the keys are live and the
-- button is on, nothing otherwise.
function AH.KeyPress(card)
  if not AH.KeysLive() then return end
  local button = AH.sellCard[card]
  if button:IsShown() and button:IsEnabled() then button:Click() end
end

-- The buttons the key bindings click, made once (hidden: only a key press clicks them).
function AH.BuildKeys()
  for _, key in ipairs(AH.KEY_BUTTONS) do
    local b = CreateFrame("Button", key.frame, UIParent)
    b:Hide()
    b:SetScript("OnClick", ns.Guard("key " .. key.card, function() AH.KeyPress(key.card) end))
  end
end
