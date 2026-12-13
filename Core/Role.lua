-- What I play: one answer, on the General page, to what this character plays (tank, healer or damage), or Automatic
-- (on Retail your specialization's role, else your group role, else damage). Every feature that asks reads it: setup's
-- layout guess, key setup's role, the click-casting starter layouts' order, Gear upgrades' Weigh stats for (on
-- Automatic) and the group board's whisper role (on Automatic). The answer only offers: it never sets a key or a
-- click cast; each feature's own page still applies those, under its own rules for a fight. A feature set on its own
-- page to another role says so on the card, with a button to that page. Kept per character (VanguardCharDB.role).

local ADDON, ns = ...
local L = ns.L

local O = ns.Options

local R = {}
ns.Role = R

-- The answers, in the order the choice lists them, and what each is called.
R.ROLES = { "tank", "healer", "damage" }
R.NAMES = { tank = L["Tank"], healer = L["Healer"], damage = L["Damage"] }

-- This character's answer ("tank", "healer" or "damage"), or nil for Automatic (also before the saved data loads).
---@return string|nil
function R.Answer()
  local saved = type(VanguardCharDB) == "table" and VanguardCharDB.role
  return R.NAMES[saved] and saved or nil
end

-- Sets this character's answer ("auto" or nil for Automatic), and builds the General page again for the card.
---@param role string|nil
function R.Set(role)
  VanguardCharDB.role = R.NAMES[role] and role or nil
  if O.Frame() then O.RebuildPage("general") end
end

-- The specialization's role where the client has them (Retail), else nil.
local function specRole()
  local spec, get = ns.SpecIndex(), _G.GetSpecializationRole
  return ns.RoleKey(spec and type(get) == "function" and get(spec))
end

-- What Automatic picks: the specialization's role (Retail), else your group role, else damage (setup's order).
---@return string
function R.Guess()
  return specRole() or ns.GroupRole() or "damage"
end

-- What this character plays: the answer, else the guess.
---@return string
function R.Current()
  return R.Answer() or R.Guess()
end

-- The card on the General page --------------------------------------------------------------

-- The choice's entries: Automatic (naming its guess now), then each role.
local function choices()
  local out = { { "auto", ns.Format(L["Automatic ({role})"], { role = R.NAMES[R.Guess()] }) } }
  for _, role in ipairs(R.ROLES) do out[#out + 1] = { role, R.NAMES[role] } end
  return out
end

-- A feature that follows the answer, or the line that says it is set to another role on its own page.
local function follows(own, sentence)
  local role = R.Current()
  if own == "auto" or own == nil then return ns.Format(sentence, { role = R.NAMES[role] }) end
  return ns.Format(L["Set on its own page to {role}."], { role = R.NAMES[own] or own })
end

-- Gear upgrades' line: the role its weights are for.
local function upgradesLine()
  local own = O.ModuleSettings("Upgrades").role
  return L["Gear upgrades"] .. ": " .. follows(own, L["weighs stats for {role}."])
end

-- The group board's line: the role its whisper offers (its own names: DPS for damage).
local function boardLine()
  local own, names = O.ModuleSettings("GroupBoard").role, { tank = "tank", healer = "healer", dps = "damage" }
  return L["Group board"] .. ": " .. follows(names[own] or own, L["answers as {role}."])
end

-- Opens a page of the options window, on a row of it.
local function openAt(page, row)
  return function()
    O.Show(page)
    O.JumpTo(row)
  end
end

-- The choice's value: the answer, or "auto".
local function picked()
  return R.Answer() or "auto"
end

-- The line for the features that start from the answer without a setting of their own.
local function startsLine()
  local sentence = L["Setup and key setup start on the {role} layout; click casting offers its {role} starter layouts first."]
  return ns.Format(sentence, { role = R.NAMES[R.Current()] })
end

-- The card's rows: the choice, what it does, then each feature that reads it and a button to its page.
local function roleRows()
  local note = L["Every feature that asks what you play reads your answer here. It only offers: keys and click casts change only where you set them up."]
  return {
    { "header", L["What you play"] },
    { "cycle", L["What you play"], choices(), picked, R.Set },
    { "text", note, "note" },
    { "text", startsLine },
    { "text", upgradesLine }, { "button", L["Open Gear upgrades"], openAt("town", L["Weigh stats for"]) },
    { "text", boardLine }, { "button", L["Open the group board's settings"], openAt("chat", L["Your role, for the whisper"]) },
  }
end

O.AddRows("general", roleRows)
