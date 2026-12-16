-- The TEST-ONLY game world behind the WoW API the addon reads: units, auras,
-- action slots, spells, bags and money, quests, the group, the map, keys and
-- the mouse. Loads after wow-stub.lua and wow-layout.lua, before the addon.
--
-- Every API here is one the real client has (the list in .luacheckrc). The
-- defaults are a WoW Forever client with one logged-in mage and nothing
-- targeted; a test changes the world through __wfgWorld (the `world` table
-- here) and the harness's JS wrappers, and the right events fire.
-- Never shipped in game.

local stub = __wfgStub
local type = __wfgRawType
local world = {}
__wfgWorld = world
stub.world = world

-- Secrets --------------------------------------------------------------------------------
-- The client hides some values in instanced combat: a "secret" errors on
-- arithmetic, comparison, concatenation, length, a call and a field read or
-- write. Here it is a table under a metatable that raises on each of those, so
-- the same mistakes fail (a plain table would only fail some of them). A
-- secret keeps the Lua type of the value it hides (warcraft.wiki.gg, Secret
-- Values: only operations on it are restricted), so the addon's type() answers
-- "number" for a hidden number (world.secretTypes); a `type(v) == "number"`
-- gate lets a secret through, as in game. The harness's own files read the
-- raw type (__wfgRawType), which still says "table".

-- What a secret refuses: every metamethod raises this.
local function refuse()
  error("attempt to use a secret value", 2)
end

local SECRET = {
  __index = refuse, __newindex = refuse, __call = refuse,
  __add = refuse, __sub = refuse, __mul = refuse, __div = refuse, __mod = refuse, __pow = refuse, __unm = refuse,
  __concat = refuse, __len = refuse, __lt = refuse, __le = refuse,
}

-- The VM's checks (scripts/lib/lua-secret-ops.mjs) know a secret by this metatable: a truth test or `not` on one
-- that hides a boolean, and `==` on any, raise in the addon's code (a secret number or string tests true in game).
if __wfgMarkSecretMeta then __wfgMarkSecretMeta(SECRET) end

-- A secret value (hides `n`, which only the harness reads, with rawget).
function world.secret(n)
  return setmetatable({ __secret = true, n = n }, SECRET)
end

-- Whether a value is a secret.
function issecretvalue(v)
  return type(v) == "table" and rawget(v, "__secret") == true
end

-- The world's own handle on that check, so its reads still work in a test that removes the global.
local worldIsSecret = issecretvalue

-- Whether a value is secret by the test's own check when it has one (some tests replace issecretvalue to call a
-- stand-in secret), else by the world's, so a test that removes the global still gets answers.
local function seenSecret(v) return (issecretvalue or worldIsSecret)(v) end

-- Whether a value is a secret world.secret made (a test's plain { __secret = true } stand-in keeps
-- type() "table", so the test's own issecretvalue, if it has one, still knows it).
local function madeSecret(v)
  return type(v) == "table" and getmetatable(v) == SECRET
end

-- The type the client gives a secret: the hidden value's (a secret of nothing is taken for a number).
local function secretType(v)
  local hidden = rawget(v, "n")
  return hidden == nil and "number" or type(hidden)
end

-- Gives the addon the client's type(): a secret answers as the value it hides. Run once the client
-- is built, before the addon loads (scripts/lib/lua-harness.mjs startClient).
function world.secretTypes()
  -- The client's type(): a secret answers as what it hides, anything else as itself.
  _G.type = function(v)
    if madeSecret(v) then return secretType(v) end
    return type(v)
  end
end

world.aurasSecret = false
world.threatSecret = false
-- Unit comparison restricted, as on an addon-restricted map (UnitIsUnit below).
world.unitComparisonSecret = false

-- The client's argument check on a two-unit secret predicate: both units are required.
local function needUnits(name, unit, mobUnit)
  local usage = "(Usage: local isUnitThreatSecret = C_Secrets." .. name .. "(unit, mobUnit))"
  if type(unit) ~= "string" then error("bad argument #1 to '?' " .. usage, 3) end
  if type(mobUnit) ~= "string" then error("bad argument #2 to '?' " .. usage, 3) end
end

C_Secrets = {
  -- Whether the client hides aura values right now.
  ShouldAurasBeSecret = function() return world.aurasSecret end,
  -- Whether one aura's values are hidden: every aura's while auras are, else this one's when its times are secrets.
  ShouldUnitAuraInstanceBeSecret = function(unit, id)
    local aura = C_UnitAuras.GetAuraDataByAuraInstanceID(unit, id)
    return world.aurasSecret or (aura ~= nil and (seenSecret(aura.duration) or seenSecret(aura.expirationTime)))
  end,
  -- Whether unit's threat values against mobUnit are hidden; both units are required, as in the client.
  ShouldUnitThreatValuesBeSecret = function(unit, mobUnit)
    needUnits("ShouldUnitThreatValuesBeSecret", unit, mobUnit)
    return world.threatSecret
  end,
  -- Whether a unit's power values are hidden (SecretsDocumentation.lua, forever branch): the unit's powerSecret field.
  ShouldUnitPowerBeSecret = function(unit) return uf(unit, "powerSecret") == true end,
}

-- Client ---------------------------------------------------------------------------------

world.build = { version = "1.16.0", build = "65000", date = "Sep 1 2026", interface = 16001 }
-- The project constants (Blizzard_ProjectConstants: ProjectConstants.lua on both clients, and
-- Camelot/ProjectConstants.lua, which only WoW Forever loads), and which client the harness models:
-- "forever" or "retail", whose TOC game types (scripts/lib/toc.mjs) decide which addon files load.
WOW_PROJECT_MAINLINE, WOW_PROJECT_CLASSIC = 1, 2
WOW_PROJECT_CAMELOT = 18
WOW_PROJECT_ID = WOW_PROJECT_CAMELOT
world.client = "forever"
world.locale = "enUS"
-- ActionButtonUseKeyDown starts on: the default is not in Blizzard's source and is not confirmed in game (the value
-- docs/SMOKE-TEST.md's totem step expects); stub.secureActs and GetCVarBool both read this one value.
-- loadDeprecationFallbacks starts on too, so the fallback globals the world defines (IsPlayerSpell,
-- ChatFrame_AddMessageEventFilter) agree with the CVar that gates them (Blizzard_DeprecatedSpellBook/
-- Deprecated_SpellBook.lua:4-6). That it is on by default is a guess: no Blizzard file sets it; needs the game.
world.cvars = { ActionButtonUseKeyDown = "1", loadDeprecationFallbacks = "1" }
world.sounds = {}
world.reloads = 0
world.keys = {}
world.mouse = { x = 960, y = 540 }

-- The client version, build, date and interface number (WoW Forever by default).
function GetBuildInfo()
  local b = world.build
  return b.version, b.build, b.date, b.interface
end

-- The realm you're on (a test may change it).
world.realm = "Forever Test"
-- Its name (ConnectionDocumentation.lua's GetRealmName).
function GetRealmName() return world.realm end
-- Its name without spaces or hyphens (PlayerScriptDocumentation.lua's GetNormalizedRealmName).
function GetNormalizedRealmName() return (world.realm:gsub("[ %-]", "")) end

-- The marks the client writes numbers with (its GlobalStrings; the game spells both names this way): English reads 1,500.5.
DECIMAL_SEPERATOR, LARGE_NUMBER_SEPERATOR = ".", ","
-- The locale, frame rate, latency and screen size a test may change.
function GetLocale() return world.locale end
function GetFramerate() return 60 end
function GetNetStats() return 0, 0, 40, 60 end
function GetPhysicalScreenSize() return stub.screen.width, stub.screen.height end
-- CVars live in world.cvars as strings, as the client keeps them.
function GetCVar(name) return world.cvars[name] end
-- Stores a CVar's value as a string and answers the client's success flag (C_CVar.SetCVar's value is a Nilable
-- cstring, its return a bool: CVarDocumentation.lua, forever :131-148, live :118-135). A nil value clears the entry:
-- TEST-ONLY guess, as what the client holds after a nil (cleared, or back to its default) is game-only.
local function storeCVar(name, value)
  world.cvars[name] = value ~= nil and tostring(value) or nil
  return true
end
-- The client's SetCVar (Blizzard_SharedXMLBase/CvarUtil.lua:9-15, both clients): a boolean becomes "1" or "0".
function SetCVar(name, value)
  if type(value) == "boolean" then return storeCVar(name, value and "1" or "0") end
  return storeCVar(name, value and tostring(value) or nil)
end
local worldSetCVar = SetCVar
-- Whether a CVar is on.
function GetCVarBool(name) local v = world.cvars[name] return v == "1" or v == true end
-- A C_ namespace function that calls the global of the same name at call
-- time, so a test that replaces (or removes) the global changes both.
local function viaGlobal(name)
  return function(...)
    local fn = _G[name]
    if type(fn) == "function" then return fn(...) end
  end
end
world.viaGlobal = viaGlobal

local globalSetCVar = viaGlobal("SetCVar")
C_CVar = { GetCVar = viaGlobal("GetCVar"), GetCVarBool = viaGlobal("GetCVarBool") }
-- Stores the value as it comes (a boolean handed to C_CVar.SetCVar is not modelled: what the client does with it is
-- game-only), or calls the global SetCVar when a test has replaced it.
function C_CVar.SetCVar(name, value)
  if _G.SetCVar == worldSetCVar then return storeCVar(name, value) end
  return globalSetCVar(name, value)
end
-- Bitfield CVars (CVarDocumentation.lua): world.cvarBits[name][index] by lua index, as the
-- client keeps them packed in the CVar's string. nil for a CVar the client lacks.
world.cvarBits = { nameplateInfoDisplay = {} }
-- The bitfield functions, kept here too for a test whose own C_CVar replaces the table.
world.cvarBitfield = {
  -- One bit of a bitfield CVar, or nil when the client lacks the CVar.
  GetCVarBitfield = function(name, index)
    local bits = world.cvarBits[name]
    if bits then return bits[index] == true end
  end,
  -- Sets one bit of a bitfield CVar (the client fires CVAR_UPDATE; tests fire it themselves).
  SetCVarBitfield = function(name, index, value)
    world.cvarBits[name] = world.cvarBits[name] or {}
    world.cvarBits[name][index] = value == true
  end,
}
C_CVar.GetCVarBitfield, C_CVar.SetCVarBitfield = world.cvarBitfield.GetCVarBitfield, world.cvarBitfield.SetCVarBitfield

-- Sounds are recorded, not played.
function PlaySound(id) world.sounds[#world.sounds + 1] = id end
SOUNDKIT = setmetatable({}, { __index = function(_, k) return k end })

-- Taken to be refused from addons on the Forever client (not confirmed in game: Blizzard_SharedXML/InterfaceUtil.lua:1-3
-- makes ReloadUI plain Lua that calls C_UI.Reload(), on both clients, and UIManagerDocumentation.lua gives C_UI.Reload
-- no restriction flag); here it is only counted.
function ReloadUI() world.reloads = world.reloads + 1 end

-- Addon metadata comes from the TOC the harness read.
world.addons = { Vanguard = { Version = "0.3.0", Title = "Vanguard" } }
-- The addons the client says are loaded: Vanguard, and any a test adds (world.loaded.SomeAddon = true).
world.loaded = { Vanguard = true }
-- A TOC field of an addon.
function GetAddOnMetadata(name, field) return (world.addons[name] or {})[field] end
C_AddOns = {
  GetAddOnMetadata = viaGlobal("GetAddOnMetadata"),
  -- Loading a Blizzard addon: true for the ones the world lists as loadable.
  LoadAddOn = function(name) return world.loadable and world.loadable[name] == true, nil end,
  IsAddOnLoaded = function(name) return world.loaded[name] == true end,
}

-- The panel manager's windows (Blizzard_UIParentPanelManager, UIPanelWindows.lua): name -> its layout
-- ({ area = "left", pushable = 3 }); empty here, a test lists the windows it opens.
UIPanelWindows = {}

-- Modifier keys: whatever a test puts in world.keys.
function IsShiftKeyDown() return world.keys.shift == true end
function IsControlKeyDown() return world.keys.ctrl == true end
function IsAltKeyDown() return world.keys.alt == true end
-- Cmd on a Mac (Input documentation); a test sets world.keys.meta.
function IsMetaKeyDown() return world.keys.meta == true end

-- GetStringFromModifiers (Input documentation): the text for a click-binding modifier mask. UNVERIFIED model: the
-- real mask's bits and the text's format are not documented, so the bits come from world.modifierBits and the words
-- from world.modifierNames. A test changes either field.
world.modifierBits = { alt = 1, ctrl = 2, shift = 4 }
world.modifierNames = { alt = "ALT", ctrl = "CTRL", shift = "SHIFT" }
local MODIFIER_ORDER = { "alt", "ctrl", "shift" }

-- The text for a modifier mask (a number in, a string out), the set ones joined as "ALT-CTRL-SHIFT-", whatever
-- keys are held now (MakeModifiers is the call that reads those, and is not modelled).
function GetStringFromModifiers(modifiers)
  local out = ""
  for _, name in ipairs(MODIFIER_ORDER) do
    if math.floor(modifiers / world.modifierBits[name]) % 2 == 1 then out = out .. world.modifierNames[name] .. "-" end
  end
  return out
end

-- The cursor's screen position, in pixels.
function GetCursorPosition() return world.mouse.x, world.mouse.y end

-- What's on the cursor: nil, or { type, id, ... } from a pickup.
world.cursor = nil
-- The cursor's contents as type, id, subtype; a spell as the client gives it: "spell", book index, book type, spell id;
-- an item with a link as "item", item id, link.
function GetCursorInfo()
  local c = world.cursor
  if not c then return nil end
  if c.type == "spell" then return "spell", c.index or 1, c.subType or "spell", c.id end
  if c.type == "item" and c.link then return "item", c.id, c.link end
  return c.type, c.id, c.subType
end
-- Empties the cursor; an item lifted from a bag slot stays there, unlocked.
function ClearCursor()
  local c = world.cursor
  local lifted = c and c.type == "item" and c.bag and world.bags and (world.bags[c.bag] or {})[c.slot]
  if lifted then lifted.locked = nil end
  world.cursor = nil
end

-- Enums the addon reads, with the client's values.
Enum = {
  PowerType = { Mana = 0, Rage = 1, Focus = 2, Energy = 3, ComboPoints = 4, Runes = 5, RunicPower = 6, SoulShards = 7, LunarPower = 8, HolyPower = 9, Maelstrom = 11, Chi = 12, Insanity = 13, ArcaneCharges = 16, Fury = 17, Pain = 18 },
  CustomAuraButtonDispelTypeTextureStyle = { Border = 0, BorderWithIcon = 1, Icon = 2, PreserveAsset = 3, CustomAsset = 4 },
  -- DurationTextBindingSharedDocumentation.lua (both clients).
  DurationTextBindingProperty = { RemainingDuration = 0, RemainingPercent = 1, ElapsedDuration = 2, ElapsedPercent = 3, TotalDuration = 4, StartTime = 5, EndTime = 6 },
  LuaCurveType = { Linear = 0, Step = 1, Cosine = 2, Cubic = 3 },
  NamePlateInfoDisplay = { None = 0, CurrentHealthPercent = 1, CurrentHealthValue = 2, RarityIcon = 3 },
  -- NumericRuleFormatterSharedDocumentation.lua (both clients).
  NumericRuleFormatRounding = { Nearest = 0, Up = 1, Down = 2 },
  -- A subset of Enum.ItemWeaponSubclass (ItemConstantsDocumentation.lua, both clients): Guns 3, Crossbow 18, Wand 19.
  ItemWeaponSubclass = { Guns = 3, Crossbow = 18, Wand = 19 },
  PlayerSwingType = { MainHand = 0, OffHand = 1, Ranged = 2 },
  SpellBookSpellBank = { Player = 0, Pet = 1 },
  SpellBookItemType = { None = 0, Spell = 1, FutureSpell = 2, PetAction = 3, Flyout = 4 },
  -- SimpleStatusBarConstantsDocumentation.lua (both clients).
  StatusBarInterpolation = { Immediate = 0, ExponentialEaseOut = 1 },
  -- A subset of Enum.TooltipDataLineType with the client's values (TooltipInfoSharedDocumentation.lua).
  TooltipDataLineType = { None = 0, Blank = 1, UnitName = 2, UnitThreat = 7, QuestObjective = 8, QuestTitle = 17, QuestPlayer = 18 },
  -- A subset of Enum.TooltipDataType with the client's values (TooltipInfoSharedDocumentation.lua): UnitAura is what
  -- SetUnitAura, SetUnitBuff and SetUnitDebuff (and their ByAuraInstanceID forms) fill a tooltip with.
  TooltipDataType = { Item = 0, Spell = 1, Unit = 2, UnitAura = 7 },
  WeaponSlot = { MainHand = 0, OffHand = 1, Ranged = 2 },
}

STANDARD_TEXT_FONT = "Fonts\\FRIZQT__.TTF"
-- The engine's floating damage font path (Blizzard_Fonts_Shared/Shared/GameFonts.xml, the enUS value).
DAMAGE_TEXT_FONT = "Fonts\\FRIZQT__.TTF"
UISpecialFrames = {}

-- securecallfunction: calls fn with the arguments (the bundled
-- CallbackHandler-1.0 dispatches callbacks through it).
function securecallfunction(fn, ...)
  return fn(...)
end

-- The hooks hooksecurefunc made: each stands in for the function it hooks, so
-- wow-taint.lua looks through it to the code that called the function.
stub.transparent = setmetatable({}, { __mode = "k" })

-- hooksecurefunc: runs fn after the function, as FrameXML does. A global name
-- hooks _G; a missing function is left alone.
function hooksecurefunc(t, name, fn)
  if type(t) == "string" then t, name, fn = _G, t, name end
  local orig = t[name]
  if type(orig) ~= "function" then return end
  -- The original, then the hook, with every one of the original's results (nils too).
  local function hooked(...)
    local results = stub.pack(orig(...))
    fn(...)
    return stub.unpack(results, 1, results.n)
  end
  stub.transparent[hooked], stub.hooks = true, (stub.hooks or 0) + 1
  t[name] = hooked
end

-- debugstack(start): the Lua call stack as text, `start` levels above its caller (1 = the function
-- that called debugstack), as Blizzard_ScriptErrors.lua reads it: `debugstack(debugStackLevel)`.
-- Built from debug.traceback without its "stack traceback:" header, one frame per line.
function debugstack(start)
  local text = debug.traceback("", (tonumber(start) or 1) + 1)
  return (text:gsub("^\n?stack traceback:\n?", ""))
end

-- Static popups: which are shown, by name.
world.popups = {}
-- The game declines a show (OnCancel(nil, data), then nil) when a show condition fails, a defined dialog without
-- whileDead while the player is dead or a ghost (Blizzard_StaticPopup_Game/GameDialog.lua StaticPopup_AddShowCondition),
-- or when no dialog frame is free: four, StaticPopup1 to 4 (GameDialog.xml); one already shown is reused
-- (Blizzard_StaticPopup/StaticPopup.lua StaticPopup_Show, both clients). A dialog the test did not define in
-- StaticPopupDialogs is still shown (the client raises "Dialog ... does not exist"; the harness defines none).
StaticPopupDialogs = {}
local POPUP_FRAMES = 4

-- How many popups are shown now.
local function shownPopups()
  local n = 0
  for _ in pairs(world.popups) do n = n + 1 end
  return n
end

-- Whether the game declines to show a popup now.
local function popupDeclined(name, info)
  if info and not info.whileDead and UnitIsDeadOrGhost("player") then return true end
  return world.popups[name] == nil and shownPopups() >= POPUP_FRAMES
end

-- Shows a popup by name (its arguments kept), or declines as the game does.
function StaticPopup_Show(name, ...)
  local info = StaticPopupDialogs[name]
  if popupDeclined(name, info) then
    if info and info.OnCancel then info.OnCancel(nil, (select(3, ...))) end
    return nil
  end
  world.popups[name] = { ... }
  return world.popups[name]
end
-- Hides a popup by name, or shows or hides a UI panel (wow-taint.lua adds the panel manager's combat refusal).
function StaticPopup_Hide(name) world.popups[name] = nil end
-- A prompt frame of its own shown as a popup (the role check, a queue): Blizzard_StaticPopup/StaticPopup.lua.
function StaticPopupSpecial_Show(frame) frame:Show() end
function ShowUIPanel(frame) if frame and frame.Show and not frame:IsShown() then frame:Show() end end
function HideUIPanel(frame) if frame and frame.Hide then frame:Hide() end end

-- Moves each shown static popup onto the top-level frame now in use and sets its strata, with no Show, so no OnShow runs
-- (Blizzard_StaticPopup/StaticPopup.lua StaticPopup_ReparentDialogs, both clients; the game calls it from its
-- UI.AlternateTopLevelParentChanged callback, so the alternate-parent setters below call it after the event).
function StaticPopup_ReparentDialogs()
  for index = 1, 4 do
    local dialog = _G["StaticPopup" .. index]
    if dialog and dialog:IsShown() then
      dialog:SetParent(GetAppropriateTopLevelParent())
      dialog:SetFrameStrata("DIALOG")
    end
  end
end

-- The game's alternate top-level frame, which a "full" panel (the housing editor, the barber shop) sets while it hides
-- UIParent; GetAppropriateTopLevelParent answers it while it is shown, else UIParent, and setting or clearing it
-- triggers UI.AlternateTopLevelParentChanged (Blizzard_SharedXMLBase/FrameUtil.lua, both clients).
world.topLevel = nil
-- Makes a frame the alternate top-level frame.
function SetAlternateTopLevelParent(parent)
  world.topLevel = parent
  EventRegistry:TriggerEvent("UI.AlternateTopLevelParentChanged", parent)
  StaticPopup_ReparentDialogs()
end
-- Clears the alternate top-level frame.
function ClearAlternateTopLevelParent()
  world.topLevel = nil
  EventRegistry:TriggerEvent("UI.AlternateTopLevelParentChanged")
  StaticPopup_ReparentDialogs()
end
-- The frame a top-level frame goes on now: the alternate one while it is shown (and not the one excluded), else UIParent.
function GetAppropriateTopLevelParent(excluded)
  local top = world.topLevel
  if top and top:IsShown() and (not excluded or top ~= excluded) then return top end
  return UIParent
end

-- EventRegistry: callbacks by event name, kept as Blizzard_SharedXMLBase/CallbackRegistry.lua's
-- CallbackRegistryMixin keeps them (both clients): one callback per owner per event, a generated number owner for
-- nil, a number owner refused, extra arguments kept for the call, and the owner returned.
world.callbacks = {}
world.callbackOwners = 0

-- The owner a registration is kept under: the one given, or the next number for nil (a number owner raises).
local function callbackOwner(owner)
  if type(owner) == "number" then error("CallbackRegistryMixin:RegisterCallback 'owner' as number is reserved internally.", 3) end
  if owner ~= nil then return owner end
  world.callbackOwners = world.callbackOwners + 1
  return world.callbackOwners
end

-- Calls a callback with its owner, the arguments kept at registration, then the event's own (GenerateClosure's
-- pass-through, Blizzard_SharedXMLBase/FunctionUtil.lua).
local function runCallback(cb, ...)
  local args, extra = { cb.owner }, stub.pack(...)
  for i = 1, cb.args.n do args[i + 1] = cb.args[i] end
  for i = 1, extra.n do args[cb.args.n + 1 + i] = extra[i] end
  return cb.fn(stub.unpack(args, 1, cb.args.n + 1 + extra.n))
end

-- Whether a callback taken at the start of a run is still registered for its event.
local function stillKept(event, cb)
  for _, kept in ipairs(world.callbacks[event] or {}) do
    if kept == cb then return true end
  end
  return false
end

-- The client's check on an event name: text, else it raises with the method's own message (the client writes
-- RegisterCallback's with a double colon). Blizzard_SharedXMLBase/CallbackRegistry.lua:112-113, 187-188, 225-226.
local function needEventName(method, event)
  if type(event) ~= "string" then error(method .. " 'event' requires string type.", 3) end
end

EventRegistry = {
  -- Keeps fn for owner on an event, in place of that owner's earlier one; returns the owner. The event name and
  -- the function are checked first, then the owner, in the client's order (CallbackRegistry.lua:112-121).
  RegisterCallback = function(self, event, fn, owner, ...)
    needEventName("CallbackRegistryMixin::RegisterCallback", event)
    if type(fn) ~= "function" then error("CallbackRegistryMixin::RegisterCallback 'func' requires function type.", 2) end
    owner = callbackOwner(owner)
    self:UnregisterCallback(event, owner)
    world.callbacks[event] = world.callbacks[event] or {}
    table.insert(world.callbacks[event], { fn = fn, owner = owner, args = stub.pack(...) })
    return owner
  end,
  -- Drops the owner's callback for an event; the event name must be text and the owner is required.
  UnregisterCallback = function(_, event, owner)
    needEventName("CallbackRegistryMixin:UnregisterCallback", event)
    if owner == nil then error("CallbackRegistryMixin:UnregisterCallback 'owner' is required.", 2) end
    local list = world.callbacks[event] or {}
    for i = #list, 1, -1 do if list[i].owner == owner then table.remove(list, i) end end
  end,
  -- Runs the callbacks for an event (its name must be text): those kept with extra arguments (the client's closures)
  -- first, then the rest. One registered during the run waits for the next (GetMutableCallbacksByEvent defers it);
  -- one removed during the run before its turn does not run (UnregisterCallback clears the live table that
  -- secureexecuterange walks). Blizzard_SharedXMLBase/CallbackRegistry.lua TriggerEvent, UnregisterCallback, both clients.
  TriggerEvent = function(_, event, ...)
    needEventName("CallbackRegistryMixin:TriggerEvent", event)
    local list = { stub.unpack(world.callbacks[event] or {}) }
    for _, cb in ipairs(list) do if cb.args.n > 0 and stillKept(event, cb) then runCallback(cb, ...) end end
    for _, cb in ipairs(list) do if cb.args.n == 0 and stillKept(event, cb) then runCallback(cb, ...) end end
  end,
}

-- Events the client knows: anything the addon registers, unless listed here (or by a test) as invalid.
-- LEARNED_SPELL_IN_TAB is gone from Forever (11.0 renamed it LEARNED_SPELL_IN_SKILL_LINE:
-- Blizzard_Deprecated/11_0_0_SpellBookAPITransitionGuide.lua, SpellBookDocumentation.lua).
world.invalidEvents = { LEARNED_SPELL_IN_TAB = true }
C_EventUtils = {
  -- Whether the client knows an event.
  IsEventValid = function(event) return world.invalidEvents[event] ~= true end,
}

-- Removes one API function, a global ("Name") or in a namespace ("C_Namespace.Name"; nothing when the
-- namespace is not stubbed).
local function removeApi(name)
  local space, fn = name:match("^([%w_]+)%.([%w_]+)$")
  if not space then _G[name] = nil return end
  local t = _G[space]
  if type(t) == "table" then t[fn] = nil end
end

-- Makes the world Retail 12.1.5 (interface 120105, WOW_PROJECT_MAINLINE), as RETAIL_CLIENT does
-- before the addon's files load: the WoW Forever API Retail lacks (scripts/lib/forever-only-api.json)
-- is gone, its `functions` nil and its `events` invalid. The harness then runs the Retail stubs
-- (scripts/lib/wow-retail-<area>.lua) and loads the files the TOC tags allow on Retail.
function world.becomeRetail(functions, events)
  world.client = "retail"
  world.build = { version = "12.1.5", build = "70783", date = "Nov 4 2026", interface = 120105 }
  WOW_PROJECT_CAMELOT, WOW_PROJECT_ID = nil, WOW_PROJECT_MAINLINE
  for _, name in ipairs(functions) do removeApi(name) end
  for _, event in ipairs(events) do world.invalidEvents[event] = true end
end

-- Timers on the test clock: C_Timer.After runs when stub.update has moved
-- the clock past the delay.
world.timers = {}

-- Schedules fn once after `delay` seconds; seq is the order timers were made in, for timers due together.
local function after(delay, fn)
  world.timerSeq = (world.timerSeq or 0) + 1
  local t = { at = stub.now + delay, fn = fn, seq = world.timerSeq }
  world.timers[#world.timers + 1] = t
  return t
end

-- Orders due timers as the game, a frame at a time, runs them: the earliest due first, then the order they were
-- made in (table.sort is not stable in Lua 5.1, so seq breaks the tie).
local function byDue(a, b)
  if a.at ~= b.at then return a.at < b.at end
  return a.seq < b.seq
end

-- The timers that are due now, in the order they fall due. A timer one of them makes runs on a later update.
local function dueTimers()
  local due = {}
  for _, t in ipairs(world.timers) do
    if not t.cancelled and t.at <= stub.now then due[#due + 1] = t end
  end
  table.sort(due, byDue)
  return due
end

-- Runs every timer that is due, in order, and forgets the finished ones.
local function runTimers()
  for _, t in ipairs(dueTimers()) do
    t.done = true
    t.fn(t)
  end
  local left = {}
  for _, t in ipairs(world.timers) do if not t.done and not t.cancelled then left[#left + 1] = t end end
  world.timers = left
end

-- Gives a timer the Cancel and IsCancelled methods the client's have.
local function cancellable(t)
  -- Cancel stops it; IsCancelled says whether it was.
  function t:Cancel() self.cancelled = true end
  function t:IsCancelled() return self.cancelled == true end
  return t
end

C_Timer = {
  -- Runs fn once after `delay` seconds; the client's After callback gets no arguments (NewTimer's gets the timer).
  After = function(delay, fn) after(delay, function() fn() end) end,
  -- A timer object with Cancel and IsCancelled.
  NewTimer = function(delay, fn) return cancellable(after(delay, fn)) end,
}

-- A ticker: fires every `period` seconds, `iterations` times (forever when nil).
function C_Timer.NewTicker(period, fn, iterations)
  local t = cancellable({ left = iterations })
  -- One tick: runs fn and schedules the next while any are left.
  local function tick()
    if t.cancelled then return end
    fn(t)
    if t.left then t.left = t.left - 1 end
    if not t.left or t.left > 0 then after(period, tick).ticker = t end
  end
  after(period, tick).ticker = t
  return t
end

-- How many tickers are still running: scheduled, not cancelled (the lifecycle footprint counts them; a pending
-- one-shot timer is not counted, since it ends by itself).
function world.runningTickers()
  local n = 0
  for _, entry in ipairs(world.timers) do
    if entry.ticker and not entry.ticker.cancelled and not entry.done then n = n + 1 end
  end
  return n
end

local rawUpdate = stub.update
-- Each frame also runs due timers.
function stub.update(elapsed)
  rawUpdate(elapsed)
  runTimers()
end

-- Bindings and secure drivers -------------------------------------------------------------

-- A key is bound to one command at most, as in the game (SetBinding moves it): B opens the backpack.
world.bindings = { ACTIONBUTTON1 = { "1" }, ACTIONBUTTON2 = { "2" }, ACTIONBUTTON3 = { "3" }, TOGGLEBACKPACK = { "B" } }
world.overrides = {}

-- The keys bound to a command.
function GetBindingKey(command) return unpack(world.bindings[command] or {}) end

-- The command a key is bound to ("" when free), the reverse of world.bindings.
function GetBindingAction(key)
  for command, keys in pairs(world.bindings) do
    for _, k in ipairs(keys) do if k == key then return command end end
  end
  return ""
end

-- Override bindings: key -> "frame:button", by owner.
function SetOverrideBindingClick(owner, _, key, name, button)
  world.overrides[key] = { owner = owner, target = name .. ":" .. (button or "LeftButton") }
end
-- A plain binding to a click.
function SetBindingClick(key, name, button) return SetOverrideBindingClick(nil, nil, key, name, button) end

-- Forgets an owner's override bindings.
function ClearOverrideBindings(owner)
  for key, o in pairs(world.overrides) do if o.owner == owner then world.overrides[key] = nil end end
end

-- Secure state and attribute drivers: the condition string is recorded per frame.
function RegisterStateDriver(frame, state, driver)
  frame.__states = frame.__states or {}
  frame.__states[state] = driver
end
-- Removes a state driver.
function UnregisterStateDriver(frame, state) if frame.__states then frame.__states[state] = nil end end

-- Attribute drivers: the condition string recorded per frame and attribute.
function RegisterAttributeDriver(frame, attr, driver)
  frame.__drivers = frame.__drivers or {}
  frame.__drivers[attr] = driver
end

-- Removes an attribute driver.
function UnregisterAttributeDriver(frame, attr) if frame.__drivers then frame.__drivers[attr] = nil end end

-- The restricted environment's newtable (Blizzard_RestrictedAddOnEnvironment/RestrictedExecution.lua): a table of its
-- arguments.
local function newtable(...) return { ... } end

-- A click's run through the button's wrapped OnClick pre-snippet, as Wrapped_Click does before the button's own
-- OnClick (Interface/AddOns/Blizzard_RestrictedAddOnEnvironment/SecureHandlers.lua, both clients): the snippet gets
-- self, button and down, and control is the wrap's header; false stops the click, another answer is the button the
-- click goes on with. Returns that button, or nil for a stopped click. TEST-ONLY: the snippet runs on the frames
-- themselves, without the restricted environment's handles or its limits (as SecureHandlerExecute here).
local function wrappedClick(frame, button, down)
  local body = frame.__wraps and frame.__wraps.OnClick
  if not body then return button end
  local env = { self = frame, button = button, down = down, control = frame.__wrapHeaders.OnClick, newtable = newtable }
  setmetatable(env, { __index = _G })
  local newbutton = (setfenv and setfenv(assert(loadstring(body, "=wrap")), env) or assert(load(body, "=wrap", "t", env)))()
  if newbutton == false then return nil end
  return newbutton and tostring(newbutton) or button
end

-- Whether an addon's SecureActionButtonTemplate button runs its action on this click phase, as
-- SecureActionButton_OnClick decides (SecureTemplates.lua): an addon's OnClick has no isKeyPress or
-- isSecureAction, so the useOnKeyDown attribute, else GetCVarBool("ActionButtonUseKeyDown") as
-- SecureActionButton_ShouldUseOnKeyDown reads it, or pressAndHoldAction picks the down phase; the other phase does nothing.
-- A wrapped click's pre-snippet runs first (wrappedClick), so an attribute it sets counts for this click, and a click
-- it stops does nothing. Returns the button the action runs with (Wrapped_Click passes the snippet's new button on to
-- the OnClick, whose OnActionButtonClick gets it as inputButton), or false on a phase that does nothing.
function stub.secureActs(frame, button, down)
  -- A secure button that never called RegisterForClicks acts on no phase here (stricter than the default).
  if not (frame.__clicks and stub.clickRegistered(frame, button, down == true)) then return false end
  local goesOn = wrappedClick(frame, button, down == true)
  if not goesOn then return false end
  local onDown = frame:GetAttribute("useOnKeyDown")
  if onDown == nil then onDown = GetCVarBool("ActionButtonUseKeyDown") end
  onDown = onDown or frame:GetAttribute("pressAndHoldAction")
  return (down == true) == (not not onDown) and goesOn
end

-- Unit watches: a watched frame shows while its unit exists (re-checked on unit changes).
world.watched = {}
-- Shows a frame while its unit exists. The unit is the frame's "unit" attribute only, never a .unit field:
-- Blizzard_RestrictedAddOnEnvironment/SecureStateDriver.lua's unit watch reads SecureButton_GetUnit(frame), which
-- reads the attribute (Blizzard_FrameXML/SecureTemplates.lua:201-212), on both clients.
function RegisterUnitWatch(frame)
  frame.__watched = true
  world.watched[frame] = true
  frame:SetShown(UnitExists(frame:GetAttribute("unit")) == true)
end
-- Stops watching a frame.
function UnregisterUnitWatch(frame)
  frame.__watched = nil
  world.watched[frame] = nil
end

-- Shows or hides every watched frame by whether its unit exists now.
local function refreshWatches()
  for frame in pairs(world.watched) do
    frame:SetShown(UnitExists(frame:GetAttribute("unit")) == true)
  end
end

-- Colors and utilities ----------------------------------------------------------------------

-- Class colors, as the client has them.
-- The client's class icon squares on its class sheet (left, right, top, bottom).
CLASS_ICON_TCOORDS = { MAGE = { 0.25, 0.5, 0, 0.25 }, ROGUE = { 0.5, 0.75, 0, 0.25 }, WARRIOR = { 0, 0.25, 0, 0.25 } }
RAID_CLASS_COLORS = {
  WARRIOR = CreateColor(0.78, 0.61, 0.43), PALADIN = CreateColor(0.96, 0.55, 0.73), HUNTER = CreateColor(0.67, 0.83, 0.45),
  ROGUE = CreateColor(1, 0.96, 0.41), PRIEST = CreateColor(1, 1, 1), SHAMAN = CreateColor(0, 0.44, 0.87),
  MAGE = CreateColor(0.25, 0.78, 0.92), WARLOCK = CreateColor(0.53, 0.53, 0.93), DRUID = CreateColor(1, 0.49, 0.04),
  DEATHKNIGHT = CreateColor(0.77, 0.12, 0.23), MONK = CreateColor(0, 1, 0.59), DEMONHUNTER = CreateColor(0.64, 0.19, 0.79), EVOKER = CreateColor(0.2, 0.58, 0.5),
}

-- Power colors by name and by Enum.PowerType value.
PowerBarColor = {
  MANA = { r = 0, g = 0.44, b = 0.87 }, RAGE = { r = 0.78, g = 0.25, b = 0.25 }, FOCUS = { r = 1, g = 0.5, b = 0.25 },
  ENERGY = { r = 1, g = 0.96, b = 0.41 }, COMBO_POINTS = { r = 1, g = 0.96, b = 0.41 }, RUNIC_POWER = { r = 0, g = 0.82, b = 1 },
  LUNAR_POWER = { r = 0.3, g = 0.52, b = 0.9 }, HOLY_POWER = { r = 0.95, g = 0.9, b = 0.6 }, MAELSTROM = { r = 0, g = 0.5, b = 1 },
  INSANITY = { r = 0.4, g = 0, b = 0.8 }, CHI = { r = 0.71, g = 1, b = 0.92 }, FURY = { r = 0.79, g = 0.26, b = 0.99 }, PAIN = { r = 1, g = 0.61, b = 0 },
}
for name, value in pairs(Enum.PowerType) do
  local key = name:gsub("(%l)(%u)", "%1_%2"):upper()
  if PowerBarColor[key] then PowerBarColor[value] = PowerBarColor[key] end
end

-- The client's level colours and their highlight colours (Blizzard_FrameXMLBase/Constants.lua:195-213; r, g, b only).
QuestDifficultyColors = {
  impossible = { r = 1, g = 0.1, b = 0.1 }, verydifficult = { r = 1, g = 0.5, b = 0.25 }, difficult = { r = 1, g = 0.82, b = 0 },
  standard = { r = 0.25, g = 0.75, b = 0.25 }, trivial = { r = 0.5, g = 0.5, b = 0.5 },
}
QuestDifficultyHighlightColors = {
  impossible = { r = 1, g = 0.4, b = 0.4 }, verydifficult = { r = 1, g = 0.75, b = 0.44 }, difficult = { r = 1, g = 1, b = 0.1 },
  standard = { r = 0.43, g = 0.93, b = 0.43 }, trivial = { r = 0.7, g = 0.7, b = 0.7 },
}
-- How many levels below yours still count as standard. TEST-ONLY guess: the client's number at each level is game-only.
world.trivialLevelRange = 7
-- That range (UnitQuestTrivialLevelRange, read by DifficultyUtil.lua).
function UnitQuestTrivialLevelRange() return world.trivialLevelRange end
-- The world scales no levels: a unit's effective level is its level.
function UnitEffectiveLevel(unit) return UnitLevel(unit) end
-- The colour and highlight colour of challengeLevel against unitLevel, by DifficultyUtil.lua's bands (both clients).
function GetRelativeDifficultyColor(unitLevel, challengeLevel)
  local diff = challengeLevel - unitLevel
  local band = -diff <= UnitQuestTrivialLevelRange("player") and "standard" or "trivial"
  for _, step in ipairs({ { 5, "impossible" }, { 3, "verydifficult" }, { -4, "difficult" } }) do
    if diff >= step[1] then band = step[2] break end
  end
  return QuestDifficultyColors[band], QuestDifficultyHighlightColors[band]
end
-- A creature's (or a quest's) level colour against your effective level (UnitLevel when a test removed it).
function GetCreatureDifficultyColor(level)
  return GetRelativeDifficultyColor((UnitEffectiveLevel or UnitLevel)("player"), level)
end
GetQuestDifficultyColor = GetCreatureDifficultyColor

-- A number as the client abbreviates it (12.3K, 1.2M); secrets stay secret.
function AbbreviateNumbers(v)
  if seenSecret(v) then local n = rawget(v, "n") return world.secret(n and AbbreviateNumbers(n)) end
  if type(v) ~= "number" then return tostring(v) end
  if v >= 1e6 then return string.format("%.1fM", v / 1e6) end
  if v >= 1e3 then return string.format("%.1fK", v / 1e3) end
  return tostring(v)
end

AnchorUtil = { FlowDirection = { LeftToRight = 1, RightToLeft = 2, TopToBottom = 3, BottomToTop = 4 } }

-- Curves (CurveUtilDocumentation.lua, both clients): CreateCurve makes a number curve and CreateColorCurve a colour
-- curve, each with SetType and the points calls. Evaluate interpolates between the two points around x, clamped to
-- the end points, unless the type is Step (LuaCurveObjectConstantsDocumentation.lua: Linear "Linearly interpolates
-- between points", Step "snapping to values exactly"; Cosine and Cubic are taken as Linear, a guess). An unset type
-- interpolates: Blizzard_SharedXMLBase/CurveConstants.lua:3-6 builds ZeroToOne with no SetType as "the identity
-- function" (for a colour curve this is inferred from the number curve).
local curveMethods = {}
curveMethods.__index = curveMethods

-- SetType picks the curve's kind (Enum.LuaCurveType).
function curveMethods:SetType(t) self.kind = t end
-- AddPoint keeps a value (a number, or a colour on a colour curve) at x.
function curveMethods:AddPoint(x, value) self.points[#self.points + 1] = { x = x, value = value } end
-- ClearPoints drops every point, so the curve can be filled again.
function curveMethods:ClearPoints() self.points = {} end

-- The points nearest x at or below it and at or above it (nil past that end).
local function curveNeighbours(points, x)
  local below, above
  for _, p in ipairs(points) do
    if p.x <= x and (not below or p.x > below.x) then below = p end
    if p.x >= x and (not above or p.x < above.x) then above = p end
  end
  return below, above
end

-- A value t of the way from a to b: a number, or a colour component by component.
local function blendCurveValues(a, b, t)
  if type(a) == "number" then return a + (b - a) * t end
  -- One component, a missing one (alpha) counting as 1.
  local function mix(k) return (a[k] or 1) + ((b[k] or 1) - (a[k] or 1)) * t end
  return CreateColor(mix("r"), mix("g"), mix("b"), mix("a"))
end

-- The value at x: the nearest point at or below on a Step curve (the lowest point below them all), else blended.
function curveMethods:Evaluate(x)
  local below, above = curveNeighbours(self.points, x)
  local edge = below or above
  if not edge then return nil end
  if self.kind == Enum.LuaCurveType.Step or not (below and above) or below.x == above.x then return edge.value end
  return blendCurveValues(below.value, above.value, (x - below.x) / (above.x - below.x))
end

-- A new curve with no points and no type.
local function newCurve()
  return setmetatable({ points = {} }, curveMethods)
end

C_CurveUtil = {
  CreateCurve = newCurve,
  CreateColorCurve = newCurve,
  -- One of two colors by a boolean the client may hide (a hidden one is read through the harness's rawget, as a hidden number is).
  EvaluateColorFromBoolean = function(flag, ifTrue, ifFalse)
    if seenSecret(flag) then flag = rawget(flag, "n") end
    return flag and ifTrue or ifFalse
  end,
}

-- The client's shared curves, built as Blizzard_SharedXMLBase/CurveConstants.lua builds them (loaded on both
-- clients: Blizzard_SharedXMLBase.toc:41).
CurveConstants = {}
-- A curve of the client's type through the points (x1, y1) and (x2, y2); no type leaves it unset, as ZeroToOne is.
local function shareCurve(kind, y1, y2)
  local c = C_CurveUtil.CreateCurve()
  if kind then c:SetType(kind) end
  c:AddPoint(0.0, y1)
  c:AddPoint(1.0, y2)
  return c
end
CurveConstants.ZeroToOne = shareCurve(nil, 0.0, 1.0)
CurveConstants.ScaleTo100 = shareCurve(Enum.LuaCurveType.Linear, 0, 100)
CurveConstants.Reverse = shareCurve(Enum.LuaCurveType.Linear, 1.0, 0.0)
CurveConstants.ReverseTo100 = shareCurve(Enum.LuaCurveType.Linear, 100, 0)

-- A numeric rule formatter, as Blizzard_APIDocumentationGenerated/StringUtilDocumentation.lua's
-- C_StringUtil.CreateNumericRuleFormatter makes it (no argument; both clients): an object holding breakpoints, with
-- NumericRuleFormatterAPIDocumentation.lua's methods only. The client formats with it on its own side (a duration
-- text binding), so Lua never calls a Format on it.
local numericRuleFormatter = {}
numericRuleFormatter.__index = numericRuleFormatter

-- A new formatter with no breakpoints.
local function newNumericRuleFormatter()
  return setmetatable({ breakpoints = {} }, numericRuleFormatter)
end

-- Adds one breakpoint.
function numericRuleFormatter:AddBreakpoint(b) self.breakpoints[#self.breakpoints + 1] = b end
-- Drops every breakpoint.
function numericRuleFormatter:ClearBreakpoints() self.breakpoints = {} end
-- Replaces the breakpoints with a copy of a list.
function numericRuleFormatter:SetBreakpoints(list) self.breakpoints = { unpack(list) } end
-- A copy of the breakpoints.
function numericRuleFormatter:GetBreakpoints() return { unpack(self.breakpoints) } end
-- A new formatter with the same breakpoints.
function numericRuleFormatter:Copy()
  local copy = newNumericRuleFormatter()
  copy:SetBreakpoints(self.breakpoints)
  return copy
end

C_StringUtil = {
  -- A formatter object (newNumericRuleFormatter).
  CreateNumericRuleFormatter = function() return newNumericRuleFormatter() end,
  -- A number as whole-number text (rounded down), "" for zero; a secret stays secret.
  TruncateWhenZero = function(n)
    if seenSecret(n) then local v = rawget(n, "n") return world.secret(v and C_StringUtil.TruncateWhenZero(v)) end
    local whole = math.floor(n)
    return whole == 0 and "" or tostring(whole)
  end,
  -- prefix .. infix .. suffix, or "" when infix is ""; a secret infix gives a secret.
  WrapString = function(infix, prefix, suffix)
    if seenSecret(infix) then local v = rawget(infix, "n") return world.secret(v and C_StringUtil.WrapString(v, prefix, suffix)) end
    if infix == "" then return "" end
    return (prefix or "") .. infix .. (suffix or "")
  end,
}

-- Atlases the client has (a test adds to world.atlases); unknown ones are nil, as in game.
world.atlases = {}
C_Texture = {
  -- The atlas info table, or nil.
  GetAtlasInfo = function(name)
    local a = world.atlases[name]
    return a and { file = a.file or "TEST-ONLY-ATLAS", width = a.width or 64, height = a.height or 64, leftTexCoord = 0, rightTexCoord = 1, topTexCoord = 0, bottomTexCoord = 1 }
  end,
}

-- Units -----------------------------------------------------------------------------------
-- world.units holds units by base token (player, target, focus, pet, party1..,
-- raid1.., boss1.., nameplate1..). Derived tokens (targettarget, partypet1,
-- raid1target, mouseover) resolve through fields on those.

world.units = {}

-- The player: a human mage at 60 with full bars.
local function defaultPlayer()
  return {
    name = "Tester", class = "MAGE", className = "Mage", level = 60, race = "Human", faction = "Alliance",
    hp = 42800, maxhp = 48000, power = 31000, maxpower = 40000, ptype = 0, ptypeName = "MANA",
    isPlayer = true, reaction = 5, connected = true, role = "DAMAGER", xp = 0, xpmax = 100,
  }
end
world.units.player = defaultPlayer()
world.maxLevel = 60

-- Resolves a unit token to its base unit: "targettarget" is the target's target, etc.
local function resolveUnit(token)
  if type(token) ~= "string" then return nil end
  local base = world.units[token]
  if base then return base end
  local owner, rest = token:match("^(%a+%d*)(%a+)$")
  if owner == nil or world.units[owner] == nil then return nil end
  if rest == "target" then return world.units[owner].target and resolveUnit(world.units[owner].target) end
  if rest == "pet" then return world.units[owner].pet and resolveUnit(world.units[owner].pet) end
  return nil
end
world.unit = resolveUnit

-- A unit's field, or nil when the unit does not exist.
local function uf(unit, field)
  local u = resolveUnit(unit)
  return u and u[field]
end

-- A unit's yes/no field: a secret passes through as it is, so the harness never compares it and the addon sees the
-- client's hidden answer; anything else is true only when it is true.
local function unitFlag(unit, field)
  local v = uf(unit, field)
  if madeSecret(v) then return v end
  return v == true
end

-- The unit API, read from world.units.
function UnitExists(unit) return resolveUnit(unit) ~= nil end
function UnitName(unit) local u = resolveUnit(unit) return u and u.name, u and u.realm end
-- A unit's GUID: its guid field, else one made from its name (nil when it doesn't exist).
function UnitGUID(unit) local u = resolveUnit(unit) return u and (u.guid or ("TEST-ONLY-GUID-" .. tostring(u.name))) end
-- Health and its most: the game hides both for a unit that isn't there (Test mode's reference record, 1.60.1).
function UnitHealth(unit) return resolveUnit(unit) and (uf(unit, "hp") or 0) or world.secret(0) end
function UnitHealthMax(unit) return resolveUnit(unit) and (uf(unit, "maxhp") or 0) or world.secret(0) end
-- The number inside a value that may be secret (the harness looks; the addon never does).
local function inside(v) return worldIsSecret(v) and rawget(v, "n") or v end
-- The client's dispel type IDs by name. TEST-ONLY: neither Blizzard checkout lists them, so these copy the addon's own
-- DISPEL_INDEXES (Core/Auras.lua): a test through them proves the plumbing, not the numbers (H44 guess 25).
world.dispelTypeIds = { None = 0, Magic = 1, Curse = 2, Disease = 3, Poison = 4, Enrage = 9, Bleed = 11 }
-- A copy of a colour with every component hidden, as the client answers for an aura it hides.
local function hiddenColor(c)
  return CreateColor(world.secret(c.r), world.secret(c.g), world.secret(c.b), world.secret(c.a))
end
-- Max health minus health, secret when either is (SecretReturns in Forever's docs).
function UnitHealthMissing(unit)
  local hp, max = UnitHealth(unit), UnitHealthMax(unit)
  if not (worldIsSecret(hp) or worldIsSecret(max)) then return max - hp end
  local h, m = inside(hp), inside(max)
  return world.secret(type(h) == "number" and type(m) == "number" and m - h or nil)
end

-- A unit's health as a percentage, 0 to 1; with a curve, what the curve gives at that percentage, as the client
-- evaluates it (Blizzard_SharedXMLBase/CurveConstants.lua, both clients: ScaleTo100 "re-scales any percentage value
-- from [0, 1] to [0, 100]", so the plain percentage is the 0 to 1 one). With hidden health the answer is hidden: a
-- secret number (the percentage, or a number curve's result), or a color with hidden components. UnitHealthPercent is SecretReturns on both clients
-- (Blizzard_APIDocumentationGenerated/UnitDocumentation.lua).
function UnitHealthPercent(unit, _, curve)
  local u = resolveUnit(unit)
  local hp, max = u and inside(u.hp), u and inside(u.maxhp)
  local fraction = max and max > 0 and hp / max or 0
  local result = fraction
  if type(curve) == "table" and curve.Evaluate then result = curve:Evaluate(fraction) end
  if not (u and (worldIsSecret(u.hp) or worldIsSecret(u.maxhp))) then return result end
  if type(result) == "number" then return world.secret(result) end
  return CreateColor(world.secret(result.r), world.secret(result.g), world.secret(result.b), world.secret(result.a))
end
-- A unit's power: its main power, combo points, or another type from unit.powers.
function UnitPower(unit, kind)
  local u = resolveUnit(unit)
  if not u then return 0 end
  if kind == Enum.PowerType.ComboPoints then return u.combo or 0 end
  if kind ~= nil and kind ~= u.ptype then return (u.powers or {})[kind] or 0 end
  return u.power or 0
end
-- A unit's maximum power, by the same rules.
function UnitPowerMax(unit, kind)
  local u = resolveUnit(unit)
  if not u then return 0 end
  if kind == Enum.PowerType.ComboPoints then return u.maxcombo or 5 end
  if kind ~= nil and kind ~= u.ptype then return (u.maxpowers or {})[kind] or 0 end
  return u.maxpower or 0
end
-- Max power minus power, secret when either is: UnitPowerMissing is SecretWhenUnitPowerRestricted on both clients
-- (Blizzard_APIDocumentationGenerated/UnitDocumentation.lua, "Result of UnitPowerMax() - UnitPower()").
function UnitPowerMissing(unit, kind)
  local cur, max = UnitPower(unit, kind), UnitPowerMax(unit, kind)
  if not (worldIsSecret(cur) or worldIsSecret(max)) then return max - cur end
  local c, m = inside(cur), inside(max)
  return world.secret(type(c) == "number" and type(m) == "number" and m - c or nil)
end
-- A unit's power as a percentage, 0 to 1, or what a number curve gives there, hidden while its power is:
-- UnitPowerPercent(unit, powerType, unmodified, curve) is SecretWhenUnitPowerRestricted on both clients
-- (Blizzard_APIDocumentationGenerated/UnitDocumentation.lua). A power with no number to read (a test's bare hidden
-- stand-in) counts as none of it.
function UnitPowerPercent(unit, kind, _, curve)
  local cur, max = UnitPower(unit, kind), UnitPowerMax(unit, kind)
  local c, m = inside(cur), inside(max)
  local result = type(c) == "number" and type(m) == "number" and m > 0 and c / m or 0
  if type(curve) == "table" and curve.Evaluate then result = curve:Evaluate(result) end
  if worldIsSecret(cur) or worldIsSecret(max) then return world.secret(result) end
  return result
end
-- More unit facts: power type, player, class, level, reaction and states.
function UnitPowerType(unit) local u = resolveUnit(unit) return u and u.ptype or 0, u and u.ptypeName or "MANA" end
function UnitIsPlayer(unit) return uf(unit, "isPlayer") == true end
-- Players and what they control (a pet, a demon: the unit's `controlled` field), as UnitDocumentation.lua has it.
function UnitPlayerControlled(unit) return uf(unit, "isPlayer") == true or uf(unit, "controlled") == true end
function UnitClass(unit) local u = resolveUnit(unit) return u and (u.className or u.class), u and u.class, 0 end
-- A unit's race: its name, file name and id, as UnitDocumentation.lua has it (the unit's race and raceID fields).
function UnitRace(unit) local u = resolveUnit(unit) return u and u.race, u and u.race, u and u.raceID end
function UnitLevel(unit) return uf(unit, "level") or 0 end
-- A unit's resistance to a damage class (Enum.Damageclass: 2 fire to 6 arcane) from its resist<class> field (resist2 =
-- 54), as UnitDocumentation.lua (forever branch) returns it: base, real, effective and bonus.
function UnitResistance(unit, class) local r = uf(unit, "resist" .. tostring(class)) or 0 return r, r, r, 0 end
function UnitReaction(unit) local u = resolveUnit(unit) return u and (u.reaction or 5) end
function UnitIsDeadOrGhost(unit) return uf(unit, "dead") == true or uf(unit, "ghost") == true end
-- A released player (the unit's ghost field), and a hunter feigning death (feign), whom the client also calls dead.
function UnitIsGhost(unit) return uf(unit, "ghost") == true end
function UnitIsFeignDeath(unit) return uf(unit, "feign") == true end
function UnitIsConnected(unit) local u = resolveUnit(unit) return u ~= nil and u.connected ~= false end
-- Away: SecretInChatMessagingLockdown on both clients (Blizzard_APIDocumentationGenerated/UnitDocumentation.lua).
function UnitIsAFK(unit) return unitFlag(unit, "afk") end
function UnitOnTaxi(unit) return uf(unit, "taxi") == true end
-- Resting in a city or an inn (UnitDocumentation.lua's IsResting): world.resting.
function IsResting() return world.resting == true end
function UnitIsTapDenied(unit) return uf(unit, "tapDenied") == true end
function UnitAffectingCombat(unit) return uf(unit, "inCombat") == true end
function UnitClassification(unit) return uf(unit, "classification") or "normal" end
function UnitFactionGroup(unit) local u = resolveUnit(unit) return u and u.faction, u and u.faction end
function UnitGroupRolesAssigned(unit) return uf(unit, "role") or "NONE" end
function UnitHasIncomingResurrection(unit) return uf(unit, "incomingRes") == true end
function UnitXP(unit) return uf(unit, "xp") or 0 end
function UnitXPMax(unit) return uf(unit, "xpmax") or 0 end
function GetXPExhaustion() return world.units.player.rested end
-- Whether a unit is in range, and whether range was checked. A secret unit.inRange passes through with a secret
-- checked flag: UnitInRange is SecretReturns on both clients (Blizzard_APIDocumentationGenerated/UnitDocumentation.lua).
function UnitInRange(unit)
  local u = resolveUnit(unit)
  if u and madeSecret(u.inRange) then return u.inRange, world.secret(true) end
  return u ~= nil and u.inRange ~= false, u ~= nil
end
-- A unit's guild, from its guild, guildRank, guildRankIndex and guildRealm fields: guildName, guildRankName,
-- guildRankIndex (0 is the guild master) and the guild's realm (nil for one of your own realm); nothing for a unit
-- without a guild. The client's docs leave GetGuildInfo out: the forever branch's InstanceDifficulty.lua and
-- TabardFrame.lua call it, and the API wiki lists it for any nearby player on WoW Forever (1.60.1).
function GetGuildInfo(unit)
  local u = resolveUnit(unit)
  if u == nil or u.guild == nil then return nil end
  return u.guild, u.guildRank, u.guildRankIndex or 0, u.guildRealm
end
-- The player's average item level (overall, equipped, PvP), as Forever's character pane reads it
-- (Blizzard_UIPanels_Game/Camelot/PaperDollFrame.lua, PaperDollFrame_SetItemLevel shows the equipped one, floored):
-- world.units.player.itemLevel and .itemLevelEquipped (the overall one when unset), 0 when unset.
function GetAverageItemLevel()
  local p = world.units.player
  return p.itemLevel or 0, p.itemLevelEquipped or p.itemLevel or 0, p.itemLevelPvp or 0
end
-- The player's hit modifiers, per cent (melee, spell): Forever's character sheet (Camelot/PaperDollFrameStats.lua)
-- and Retail's PaperDollFrame_SetHitChance read them. world.units.player.hit / .spellHit, 0 when unset.
function GetHitModifier() return world.units.player.hit or 0 end
function GetSpellHitModifier() return world.units.player.spellHit or 0 end
-- The per cent a combat rating gives (Forever's sheet adds CR_HIT_MELEE 6 and CR_HIT_SPELL 8 to the modifiers):
-- world.units.player.ratingBonus[cr], 0 when unset.
function GetCombatRatingBonus(cr) return (world.units.player.ratingBonus or {})[cr] or 0 end
-- The rating the player has in a combat rating: world.units.player.rating[cr], 0 when unset.
function GetCombatRating(cr) return (world.units.player.rating or {})[cr] or 0 end
-- The player's expertise, per cent (main hand, off hand, ranged), as Forever's character sheet shows it:
-- world.units.player.expertise, 0 when unset.
function GetExpertise() local e = world.units.player.expertise or 0 return e, e, e end
-- A unit's defense skill: base and bonus (Forever's sheet adds them). world.units.player.defense = { base, bonus }.
function UnitDefenseSkill(unit) local d = uf(unit, "defense") or { 0, 0 } return d[1], d[2] end
function IsXPUserDisabled() return world.units.player.xpDisabled == true end
function GetMaxPlayerLevel() return world.maxLevel end
GameRulesUtil = { IsPlayerAtEffectiveMaxLevel = function() return world.units.player.level >= world.maxLevel end }
function GetComboPoints(unit) return uf(unit, "combo") or 0 end

-- Whether two tokens may be compared. While unit comparison is restricted (world.unitComparisonSecret) only a pair
-- that holds "player" or "target" may, the example RequiresComparableUnitTokens gives
-- (Blizzard_APIDocumentationGenerated/SecretPredicatesDocumentation.lua, both clients).
local function unitsComparable(a, b)
  return not world.unitComparisonSecret or a == "player" or a == "target" or b == "player" or b == "target"
end

-- Whether two tokens name the same unit. UnitIsUnit is RequiresComparableUnitTokens (FailureMode ReturnNothing) and
-- SecretWhenUnitComparisonRestricted on both clients (UnitDocumentation.lua): an off-limits pair answers nothing, and
-- a restricted comparison answers with a secret.
function UnitIsUnit(a, b)
  if not unitsComparable(a, b) then return end
  local ua, ub = resolveUnit(a), resolveUnit(b)
  local same = ua ~= nil and ua == ub
  if world.unitComparisonSecret then return world.secret(same) end
  return same
end
-- C_Secrets.CanCompareUnitTokens: whether UnitIsUnit may compare the pair (SecretPredicateAPIDocumentation.lua).
C_Secrets.CanCompareUnitTokens = unitsComparable

-- Whether the client shows only a widget on a unit's nameplate (unit.widgetsOnly), as it does for
-- some friendly NPCs (UnitDocumentation.lua, UnitNameplateShowsWidgetsOnly, both clients).
function UnitNameplateShowsWidgetsOnly(unit) return uf(unit, "widgetsOnly") == true end

-- SetUnitCursorTexture(texture, unit, ...): the cursor icon the client picks for the unit
-- (unit.cursorIcon: the speech bubble, a sword) put on the texture; true when it has one.
function SetUnitCursorTexture(texture, unit)
  local icon = uf(unit, "cursorIcon")
  if icon == nil then return false end
  texture:SetTexture(icon)
  return true
end

-- Threat: a unit's status against its target (0-3), from unit.threat.
-- Threat answers as secrets while threat is hidden (world.threatSecret) or the stored value is a secret:
-- Blizzard_APIDocumentationGenerated/UnitDocumentation.lua (both clients) tags UnitThreatSituation
-- SecretWhenUnitThreatStateRestricted and UnitDetailedThreatSituation SecretWhenUnitThreatValuesRestricted. The
-- stored values are read through inside(), so the harness never compares a secret itself.
local function threatHidden(u)
  return world.threatSecret or madeSecret(u.threat) or madeSecret(u.threatPct)
end

-- Each value as a secret when `hide`, else as it is.
local function threatValues(hide, ...)
  if not hide then return ... end
  local out = stub.pack(...)
  for i = 1, out.n do out[i] = world.secret(out[i]) end
  return stub.unpack(out, 1, out.n)
end

-- The unit's threat status (0 to 3), or nil.
function UnitThreatSituation(unit)
  local u = resolveUnit(unit)
  if not u or u.threat == nil then return nil end
  return threatValues(threatHidden(u), inside(u.threat))
end
-- isTanking, status, scaled percent, raw percent, threat value.
function UnitDetailedThreatSituation(unit)
  local u = resolveUnit(unit)
  if not u or u.threat == nil then return nil end
  local status, pct = inside(u.threat), inside(u.threatPct) or 0
  return threatValues(threatHidden(u), status >= 2, status, pct, pct, 0)
end

-- Heal prediction, absorbs and heal calculators.
function UnitGetIncomingHeals(unit) return uf(unit, "incomingHeals") or 0 end
function UnitGetTotalAbsorbs(unit) return uf(unit, "absorbs") or 0 end
-- Fills a calculator with a unit, as the client does, and returns nothing (UnitDocumentation.lua's
-- UnitGetDetailedHealPrediction lists no Returns; the calculator is the answer).
function UnitGetDetailedHealPrediction(unit, _, calc)
  if calc then calc.unit = unit end
end
-- The client's heal prediction calculator, reading the unit's world fields.
function CreateUnitHealPredictionCalculator()
  local c = {}
  -- The calculator's unit and modes, then what it reads from the unit.
  function c:SetUnit(unit) self.unit = unit end
  function c:SetIncomingHealClampMode(m) self.clamp = m end
  function c:SetIncomingHealOverflowPercent(p) self.overflow = p end
  function c:GetMaximumHealth() return UnitHealthMax(self.unit) end
  function c:GetIncomingHeals() return UnitGetIncomingHeals(self.unit) end
  function c:GetTotalDamageAbsorbs() return UnitGetTotalAbsorbs(self.unit) end
  return c
end

-- Totems: four slots on the player, each { name, icon, start, duration }.
world.totems = {}
-- haveTotem, name, start, duration, icon of a totem slot.
function GetTotemInfo(slot)
  local t = world.totems[slot]
  if not t then return false, "", 0, 0, "" end
  return true, t.name, t.start or stub.now, t.duration or 0, t.icon or ""
end
-- A totem's duration object (the newer client's), from its start and duration.
function GetTotemDuration(slot)
  local t = world.totems[slot] or {}
  return world.durationObject(t.start or stub.now, t.duration or 0)
end

-- Pet happiness (hunters): 1 unhappy, 2 content, 3 happy, then the damage percent it gives (the pet's
-- petDamage field, else the client's 75 / 100 / 125) and its loyalty rate.
function GetPetHappiness()
  local mood = uf("pet", "happiness")
  if mood == nil then return nil end
  return mood, uf("pet", "petDamage") or ({ 75, 100, 125 })[mood], 0
end
C_PetInfo = { GetPetHappiness = viaGlobal("GetPetHappiness") }

-- Specializations: none on WoW Forever. Its dual spec is the talent group (C_SpecializationInfo.GetActiveSpecGroup,
-- in Forever's SpecializationInfoDocumentation: a luaIndex, 1 Primary and 2 Secondary), which answers
-- world.specGroup; nil until a test sets it, so a test that never mentions talent groups sees none.
function GetSpecialization() return world.spec end
C_SpecializationInfo = { GetSpecialization = viaGlobal("GetSpecialization"), GetActiveSpecGroup = function() return world.specGroup end }

-- The watched faction (nil until a test sets world.watchedFaction).
C_Reputation = { GetWatchedFactionData = function() return world.watchedFaction end }

-- Casting: a unit's cast or channel from unit.cast = { name, icon, startMs, endMs, channel, interruptible, spellId }.
-- An unset interruptible means the cast can be interrupted; only interruptible = false sets notInterruptible.
-- A secret interruptible gives a secret notInterruptible: both reads are SecretWhenUnitSpellCastRestricted and
-- notInterruptible is not among their NeverSecret returns (Blizzard_APIDocumentationGenerated/UnitDocumentation.lua).
local function notInterruptible(c)
  if madeSecret(c.interruptible) then return world.secret(rawget(c.interruptible, "n") == false) end
  return c.interruptible == false
end
-- A cast: name, text, icon, startMs, endMs, isTradeSkill, castID, notInterruptible, spellId.
function UnitCastingInfo(unit)
  local c = uf(unit, "cast")
  if not c or c.channel then return nil end
  return c.name, c.name, c.icon, c.startMs, c.endMs, false, nil, notInterruptible(c), c.spellId
end
-- A channel: name, text, icon, startMs, endMs, isTradeSkill, notInterruptible, spellId.
function UnitChannelInfo(unit)
  local c = uf(unit, "cast")
  if not c or not c.channel then return nil end
  return c.name, c.name, c.icon, c.startMs, c.endMs, false, notInterruptible(c), c.spellId
end

-- The group ---------------------------------------------------------------------------------

-- Party and raid units present, in order.
local function groupUnits(prefix)
  local out = {}
  for i = 1, prefix == "raid" and 40 or 4 do
    if world.units[prefix .. i] then out[#out + 1] = prefix .. i end
  end
  return out
end

-- Group facts from which party/raid units exist.
function IsInRaid() return #groupUnits("raid") > 0 end
function IsInGroup() return IsInRaid() or #groupUnits("party") > 0 end

-- The group's size: raid members, or the party plus you.
function GetNumGroupMembers()
  if IsInRaid() then return #groupUnits("raid") end
  local n = #groupUnits("party")
  return n > 0 and n + 1 or 0
end
-- Leader, assistant, assignments, ready checks and raid target marks.
-- Both are SecretWhenUnitIdentityRestricted on both clients (UnitDocumentation.lua): a secret field passes through.
function UnitIsGroupLeader(unit) return unitFlag(unit, "leader") end
function UnitIsGroupAssistant(unit) return unitFlag(unit, "assistant") end
function IsEveryoneAssistant() return world.everyoneAssistant == true end
function GetPartyAssignment(role, unit) local u = resolveUnit(unit) return u ~= nil and u.assignment == role end
function GetReadyCheckStatus(unit) return uf(unit, "readyCheck") end
function GetRaidTargetIndex(unit) return uf(unit, "raidTarget") end
function SetRaidTarget(unit, index) local u = resolveUnit(unit) if u then u.raidTarget = index ~= 0 and index or nil end end
function CanBeRaidTarget(unit) return UnitExists(unit) end
C_PartyInfo = {
  -- Group leaders can do these; a test sets world.canUseRaidTools.
  CanUseRaidTools = function() return world.canUseRaidTools ~= false end,
  DoCountdown = function(seconds) world.countdown = seconds end,
  ConvertToRaid = function() world.converted = "raid" end,
  ConvertToParty = function() world.converted = "party" end,
}
C_SummonInfo = {
  -- A pending summon's summoner, area and seconds left (a test sets world.summon.timeLeft; 120 when unset,
  -- 0 with no summon), and accepting it.
  GetSummonConfirmSummoner = function() return world.summon and world.summon.summoner end,
  GetSummonConfirmAreaName = function() return world.summon and world.summon.area end,
  GetSummonConfirmTimeLeft = function() return world.summon and (world.summon.timeLeft or 120) or 0 end,
  ConfirmSummon = function() world.summonAccepted = true end,
  -- Whether the summon leaves a starting area (a test sets world.summon.skipStart), and why it was sent.
  IsSummonSkippingStartExperience = function() return world.summon ~= nil and world.summon.skipStart == true end,
  GetSummonReason = function() return world.summon and world.summon.reason or 0 end,
}
-- Hides the three summon prompts, as the game's does (GameDialogDefs.lua).
function HideSummonConfirmationDialogs()
  for _, name in ipairs({ "CONFIRM_SUMMON", "CONFIRM_SUMMON_SCENARIO", "CONFIRM_SUMMON_STARTING_AREA" }) do StaticPopup_Hide(name) end
end
-- Whether the player may take a summon now (the game's Accept waits on it); a test sets world.cannotTeleport.
function PlayerCanTeleport() return world.cannotTeleport ~= true end
-- Accepting a resurrection and cancelling a duel (the DUEL_REQUESTED prompt's Decline), recorded.
function AcceptResurrect() world.resurrectAccepted = true end
function CancelDuel() world.duelCancelled = true end
-- Accepting a duel, recorded (GameDialogDefs.lua, the DUEL_REQUESTED prompt's Accept).
function AcceptDuel() world.duelAccepted = true end

-- Changing the world: units ----------------------------------------------------------------

-- The events a changed field fires.
local UNIT_EVENTS = {
  hp = "UNIT_HEALTH", maxhp = "UNIT_MAXHEALTH", power = "UNIT_POWER_UPDATE", maxpower = "UNIT_MAXPOWER",
  ptype = "UNIT_DISPLAYPOWER", name = "UNIT_NAME_UPDATE", level = "UNIT_LEVEL", combo = "UNIT_POWER_UPDATE",
  dead = "UNIT_HEALTH", connected = "UNIT_CONNECTION", threat = "UNIT_THREAT_SITUATION_UPDATE",
  afk = "PLAYER_FLAGS_CHANGED", incomingHeals = "UNIT_HEAL_PREDICTION", absorbs = "UNIT_ABSORB_AMOUNT_CHANGED",
  cast = "UNIT_SPELLCAST_START", happiness = "UNIT_HAPPINESS", role = "PLAYER_ROLES_ASSIGNED",
  raidTarget = "RAID_TARGET_UPDATE", pet = "UNIT_PET", target = "UNIT_TARGET",
}

-- The event a token's appearance or disappearance fires.
local function tokenEvent(token)
  if token == "target" then return "PLAYER_TARGET_CHANGED" end
  if token == "focus" then return "PLAYER_FOCUS_CHANGED" end
  if token == "pet" then return "UNIT_PET", "player" end
  if token:match("^party") or token:match("^raid") then return "GROUP_ROSTER_UPDATE" end
  if token:match("^boss") then return "INSTANCE_ENCOUNTER_ENGAGE_UNIT" end
  if token:match("^nameplate") then return "NAME_PLATE_UNIT_ADDED", token end
  return "UNIT_NAME_UPDATE", token
end

-- The power type a power, maximum power or combo change names: UNIT_POWER_UPDATE's and UNIT_MAXPOWER's payloads are
-- unitTarget, powerType, neither nilable (Blizzard_APIDocumentationGenerated/UnitDocumentation.lua, UnitPowerUpdate,
-- and UnitMaxpower :4407-4415, live :4271-4279). A power or maximum change names the unit's own power (true here:
-- UnitPowerType's token).
local POWER_TYPE_OF = { power = true, maxpower = true, combo = "COMBO_POINTS" }

-- The power type a changed field names on unit u, or nil when its event names none.
local function powerTypeOf(field, u)
  local named = POWER_TYPE_OF[field]
  if named == true then return u.ptypeName or "MANA" end
  return named
end

-- Fires an event for a unit, with the power type after the token when the change names one.
local function fireForUnit(event, token, powerType)
  if powerType == nil then return stub.fire(event, token) end
  stub.fire(event, token, powerType)
end

-- Fires the events for the fields that changed on a unit u: one per event, and one per power type for a power
-- event (a power and a combo change in one call fire UNIT_POWER_UPDATE twice, each with its type).
local function fireUnitChanges(token, fields, u)
  local fired = {}
  for field in pairs(fields) do
    local event, powerType = UNIT_EVENTS[field], powerTypeOf(field, u)
    local key = event and event .. " " .. tostring(powerType)
    if key and not fired[key] then
      fired[key] = true
      fireForUnit(event, token, powerType)
    end
  end
end

-- Creates or updates a unit and fires what changed. A new unit fires its
-- token's event (PLAYER_TARGET_CHANGED, GROUP_ROSTER_UPDATE...).
function world.setUnit(token, fields)
  local u = world.units[token]
  local new = u == nil
  u = u or { name = token, hp = 100, maxhp = 100, power = 0, maxpower = 0, ptype = 1, ptypeName = "RAGE", reaction = 4, level = 60, connected = true }
  for k, v in pairs(fields or {}) do u[k] = v end
  world.units[token] = u
  refreshWatches()
  if new then stub.fire(tokenEvent(token)) else fireUnitChanges(token, fields or {}, u) end
  return u
end

-- Removes a unit and fires its token's event.
function world.removeUnit(token)
  if not world.units[token] then return end
  world.units[token] = nil
  refreshWatches()
  if token:match("^nameplate") then stub.fire("NAME_PLATE_UNIT_REMOVED", token) else stub.fire(tokenEvent(token)) end
end

-- Enters or leaves combat, as the client does: PLAYER_REGEN_DISABLED fires just
-- before the lockdown starts (its handlers may still touch protected frames), and
-- PLAYER_REGEN_ENABLED just after it ends.
function world.combat(on)
  if stub.inCombat == on then return end
  if on then stub.fire("PLAYER_REGEN_DISABLED") end
  stub.inCombat = on
  if not on then stub.fire("PLAYER_REGEN_ENABLED") end
end

-- Auras -----------------------------------------------------------------------------------
-- unit.auras is a list of aura data tables as C_UnitAuras returns them:
-- { name, icon, applications, duration, expirationTime, isHarmful, isHelpful,
--   dispelName, sourceUnit, spellId, auraInstanceID, isRaid, isFromPlayerOrPlayerPet }.

local nextAuraId = 100

-- What each filter word asks of an aura (Blizzard_FrameXMLUtil/AuraUtil.lua:270-288). A word left out passes every
-- aura: INCLUDE_NAME_PLATE_ONLY and MAW among them, as nameplate-only and Torghast auras are not modelled.
local auraWordTests = {
  -- Helpful auras only.
  HELPFUL = function(aura) return not aura.isHarmful end,
  -- Harmful auras only.
  HARMFUL = function(aura) return aura.isHarmful == true end,
  -- Auras cast by the player or the player's pet.
  PLAYER = function(aura) return aura.sourceUnit == "player" or aura.isFromPlayerOrPlayerPet == true end,
  -- Auras the player can apply or dispel.
  RAID = function(aura) return aura.isRaid == true end,
  -- Auras the player can cancel.
  CANCELABLE = function(aura) return aura.isHarmful ~= true end,
}
-- The narrowing words pass only an aura a test flags with the word in its TEST-ONLY aura.__words set (the client's
-- AuraData has no such field, so addon code cannot come to rely on one).
for _, word in ipairs({ "EXTERNAL_DEFENSIVE", "CROWD_CONTROL", "RAID_IN_COMBAT", "RAID_PLAYER_DISPELLABLE", "BIG_DEFENSIVE",
  "IMPORTANT", "DISPELLABLE" }) do
  -- Whether a test flagged the aura with this word.
  auraWordTests[word] = function(aura) return (aura.__words or {})[word] == true end
end

-- Whether an aura passes one filter word; a leading "!" negates it (AuraUtil.lua:294-295), and on a word that passes
-- every aura it changes nothing, as the client ignores it on INCLUDE_NAME_PLATE_ONLY and MAW.
local function passes(aura, word)
  local bare = word:gsub("^!", "")
  local test = auraWordTests[bare]
  if not test then return true end
  return test(aura) == (bare == word)
end

-- The auras of a unit that pass every word of a filter ("HARMFUL|RAID").
local function filtered(unit, filter)
  local out = {}
  for _, aura in ipairs(uf(unit, "auras") or {}) do
    local ok = true
    for word in (filter or ""):gmatch("[^|%s]+") do ok = ok and passes(aura, word) end
    if ok then out[#out + 1] = aura end
  end
  return out
end
world.auras = filtered

-- A duration object may hold hidden times: HasSecretValues says so (ReturnsNeverSecret), and the getters then answer
-- with secrets. Blizzard_APIDocumentationGenerated/LuaDurationObjectAPIDocumentation.lua tags only the Evaluate* and
-- Format* calls, so secret getters are the stricter guess, not a documented rule.

-- The time inside a value for the object's sums: 0 for a secret that hides nothing (a test's bare stand-in).
local function timeInside(v)
  local n = inside(v)
  if seenSecret(n) then return 0 end
  return n or 0
end

-- A getter's answer: a secret while the object holds hidden times, else as it is.
local function durationAnswer(d, v)
  if d:HasSecretValues() then return world.secret(v) end
  return v
end

-- A duration object for an aura or cast: the client's "secret-safe" timer. It is a
-- userdata in the client (LuaDurationObject, ObjectType "Userdata"), so it is one here.
local function durationObject(start, duration)
  local d = { start = start, duration = duration }
  -- Start, total, end and remaining time; IsZero and HasSecretValues as the client's.
  function d:GetStartTime() return durationAnswer(self, timeInside(self.start)) end
  function d:GetTotalDuration() return durationAnswer(self, timeInside(self.duration)) end
  function d:GetEndTime() return durationAnswer(self, timeInside(self.start) + timeInside(self.duration)) end
  function d:GetRemainingDuration() return durationAnswer(self, math.max(0, timeInside(self.start) + timeInside(self.duration) - stub.now)) end
  function d:IsZero() return inside(self.duration) == 0 end
  function d:HasSecretValues() return seenSecret(self.start) or seenSecret(self.duration) end
  return __wfgUserdata(d)
end
world.durationObject = durationObject

C_UnitAuras = {
  -- The i-th aura of a unit through a filter.
  GetAuraDataByIndex = function(unit, i, filter) return filtered(unit, filter)[i] end,
  -- The i-th helpful aura of a unit (UnitAuraDocumentation.lua's GetBuffDataByIndex).
  GetBuffDataByIndex = function(unit, i, filter) return filtered(unit, filter or "HELPFUL")[i] end,
  -- The first aura by name through a filter.
  GetAuraDataBySpellName = function(unit, name, filter)
    for _, aura in ipairs(filtered(unit, filter)) do if aura.name == name then return aura end end
  end,
  -- An aura by instance id.
  GetAuraDataByAuraInstanceID = function(unit, id)
    for _, aura in ipairs(uf(unit, "auras") or {}) do if aura.auraInstanceID == id then return aura end end
  end,
  -- The stack count the client would display, as text: "" under minCount (2 by default), "*" over maxCount, else
  -- the count; a hidden count stays hidden. No aura answers nothing (RequiresValidUnitAuraInstance, FailureMode
  -- ReturnNothing: UnitAuraDocumentation.lua:128-148, UnitAuraSharedDocumentation.lua:39-41).
  GetAuraApplicationDisplayCount = function(unit, id, minCount, maxCount)
    local aura = C_UnitAuras.GetAuraDataByAuraInstanceID(unit, id)
    if not aura then return end
    local n = aura.applications or 0
    if seenSecret(n) then return n end
    if n < (minCount or 2) then return "" end
    if maxCount and n > maxCount then return "*" end
    return tostring(n)
  end,
  -- The dispel type color through a curve read at the type's ID (UnitAuraDocumentation.lua GetAuraDispelTypeColor:
  -- the curve is required), hidden when the aura's type is (SecretWhenUnitAuraRestricted). No aura answers nothing
  -- (RequiresValidUnitAuraInstance, :264-284, as the stack count above).
  GetAuraDispelTypeColor = function(unit, id, curve)
    local aura = C_UnitAuras.GetAuraDataByAuraInstanceID(unit, id)
    if not aura then return end
    local kind = aura.dispelName
    local color = curve:Evaluate(world.dispelTypeIds[inside(kind)] or 0)
    if color and worldIsSecret(kind) then return hiddenColor(color) end
    return color
  end,
  -- The duration object of an aura.
  -- An aura with hidden times gives an object that holds them hidden (UnitAuraDocumentation.lua: the call itself
  -- carries no secret tag), worked out from the values inside so the harness never does sums on a secret.
  GetAuraDuration = function(unit, id)
    local aura = C_UnitAuras.GetAuraDataByAuraInstanceID(unit, id)
    if not aura then return nil end
    local expires, duration = aura.expirationTime or stub.now, aura.duration or 0
    local start = timeInside(expires) - timeInside(duration)
    if seenSecret(expires) or seenSecret(duration) then return durationObject(world.secret(start), duration) end
    return durationObject(start, duration)
  end,
}

-- AuraUtil.FindAuraByName, as FrameXML has it: the aura's fields unpacked.
AuraUtil = {
  -- name, icon, count, dispelType, duration, expirationTime, source, isStealable, nameplateShowPersonal, spellId.
  FindAuraByName = function(name, unit, filter)
    local aura
    for _, a in ipairs(filtered(unit, filter)) do if a.name == name then aura = a break end end
    if not aura then return nil end
    return aura.name, aura.icon, aura.applications, aura.dispelName, aura.duration, aura.expirationTime, aura.sourceUnit, false, false, aura.spellId
  end,
}

-- Fills in an aura's defaults: an instance id, an icon, helpful/harmful, expiration.
local function completeAura(aura)
  nextAuraId = nextAuraId + 1
  aura.auraInstanceID = aura.auraInstanceID or nextAuraId
  aura.icon = aura.icon or ("TEST-ONLY-ICON-" .. tostring(aura.name))
  aura.isHelpful = not aura.isHarmful
  if aura.duration and not aura.expirationTime then aura.expirationTime = stub.now + aura.duration end
  return aura
end

local containers, scanned = {}, 0
-- The aura containers made so far, in creation order. Widgets are only ever
-- added to stub.frames, so each is looked at once, not on every aura change.
local function auraContainers()
  for i = scanned + 1, #stub.frames do
    if stub.frames[i].__kind == "AuraContainer" then containers[#containers + 1] = stub.frames[i] end
  end
  scanned = #stub.frames
  return containers
end

-- The client's aura containers showing a unit read its auras again (the
-- client does this itself on an aura change), then UNIT_AURA fires.
local function auraChanged(unit, payload)
  local u = resolveUnit(unit)
  for _, w in ipairs(auraContainers()) do
    if w.__unit and resolveUnit(w.__unit) == u then w:UpdateAllAuras() end
  end
  stub.fire("UNIT_AURA", unit, payload)
end

-- Adds an aura to a unit and fires UNIT_AURA; returns the aura.
function world.addAura(unit, aura)
  local u = resolveUnit(unit)
  if not u then error("TEST-ONLY: no unit " .. tostring(unit)) end
  u.auras = u.auras or {}
  table.insert(u.auras, completeAura(aura))
  auraChanged(unit, { addedAuras = { aura } })
  return aura
end

-- Removes the auras of a unit with a name (or all with no name) and fires UNIT_AURA.
function world.removeAura(unit, name)
  local u = resolveUnit(unit)
  if not u or not u.auras then return end
  local kept, removed = {}, {}
  for _, aura in ipairs(u.auras) do
    if name == nil or aura.name == name then removed[#removed + 1] = aura.auraInstanceID else kept[#kept + 1] = aura end
  end
  u.auras = kept
  auraChanged(unit, { removedAuraInstanceIDs = removed })
end

-- Weapon enchants, keyed by Enum.WeaponSlot value: a list holding one WeaponEnchantInfo table, { hasEnchant,
-- enchantType, timeLeft (ms), charges, enchantID, enchantIconID } (ItemDocumentation.lua).
world.enchants = {}
C_Item = C_Item or {}
-- The enchants of one weapon slot; an empty table when it has none.
function C_Item.GetWeaponEnchantInfo(slot)
  return world.enchants[slot] or {}
end

-- Spells, action slots and cooldowns ---------------------------------------------------------
-- world.spells[id] = { name, icon, cost }; world.actions[slot] = { type, id,
-- icon, count, usable, noPower, current, inRange, equipped, cooldown = { start, duration } }.

world.spells = {
  [133] = { name = "Fireball", icon = "Interface\\Icons\\Spell_Fire_FlameBolt", cost = 30 },
  [1459] = { name = "Arcane Intellect", icon = "Interface\\Icons\\Spell_Holy_MagicalSentry", cost = 60 },
  [116] = { name = "Frostbolt", icon = "Interface\\Icons\\Spell_Frost_FrostBolt02", cost = 25 },
  [2136] = { name = "Fire Blast", icon = "Interface\\Icons\\Spell_Fire_Fireball", cost = 40 },
  [118] = { name = "Polymorph", icon = "Interface\\Icons\\Spell_Nature_Polymorph", cost = 20 },
}

-- A spell by id or by name.
local function spellOf(key)
  if world.spells[key] then return key, world.spells[key] end
  for id, s in pairs(world.spells) do if s.name == key then return id, s end end
end
world.spell = spellOf

-- GetSpellInfo (a guess that the Forever client has it: its own Lua calls the global only in Classic-folder files):
-- name, rank, icon, castTime, minRange, maxRange, spellId.
function GetSpellInfo(key)
  local id, s = spellOf(key)
  if not s then return nil end
  return s.name, nil, s.icon, s.castTime or 0, 0, s.range or 40, id
end

C_Spell = {
  -- A spell info table, as the newer API returns it.
  GetSpellInfo = function(key)
    local id, s = spellOf(key)
    return s and { name = s.name, iconID = s.icon, castTime = s.castTime or 0, minRange = 0, maxRange = s.range or 40, spellID = id }
  end,
  -- Puts the spell on the cursor.
  PickupSpell = function(key) local id = spellOf(key) world.cursor = id and { type = "spell", id = id } or nil end,
  GetSpellName = function(key) local _, s = spellOf(key) return s and s.name end,
  GetSpellTexture = function(key) local _, s = spellOf(key) return s and s.icon end,
  -- The spell's power costs, as a list of { type, cost, name }.
  GetSpellPowerCost = function(key)
    local _, s = spellOf(key)
    return s and { { type = s.costType or 0, cost = s.cost or 0, name = s.costName or "MANA" } } or {}
  end,
}

-- Whether the client says a spell can be cast now: isUsable, insufficientPower. A spell's usable = false
-- (a stance or shield it needs) and noPower = true (short of its resource) are set by a test; the default is usable.
function C_Spell.IsSpellUsable(key)
  local _, s = spellOf(key)
  if not s then return false, false end
  return s.usable ~= false, s.noPower == true
end

-- Whether a spell is cast on friends (the healer's spells and buffs in the world).
function C_Spell.IsSpellHelpful(key)
  local _, s = spellOf(key)
  return s ~= nil and s.helpful == true
end

-- The spellbook: world.book is the list of learned spellbook items, in book order,
-- as { id, rank, passive, offSpec } over world.spells; C_SpellBook reads it as one
-- skill line. world.learn(id, fields) adds a spell to both and fires SPELLS_CHANGED.
world.book = {}

-- Adds a spell to the world and the spellbook (fields: name, icon, rank, helpful, passive, offSpec, cost).
function world.learn(id, fields)
  world.spells[id] = world.spells[id] or { name = fields.name, icon = fields.icon or "Interface\\Icons\\TEST-ONLY", cost = fields.cost or 0, helpful = fields.helpful }
  world.book[#world.book + 1] = { id = id, rank = fields.rank, passive = fields.passive, offSpec = fields.offSpec }
  stub.fire("SPELLS_CHANGED")
end

-- Whether the player knows a spell (it is in the spellbook, rank or not).
local function knowsSpell(id)
  for _, item in ipairs(world.book) do
    if item.id == id then return true end
  end
  return false
end
-- The older global, which Forever loads with its deprecation fallbacks (loadDeprecationFallbacks, on by default: a
-- guess, see world.cvars).
IsPlayerSpell = knowsSpell

-- Forgets every learned spell (the spellbook is empty again).
function world.forgetAll()
  world.book = {}
  stub.fire("SPELLS_CHANGED")
end

C_SpellBook = {
  -- Whether the player (the default bank) knows a spell; the pet bank knows none here.
  IsSpellKnown = function(id, bank)
    if bank ~= nil and bank ~= Enum.SpellBookSpellBank.Player then return false end
    return knowsSpell(id)
  end,
  -- Whether a spell is found in the spellbook (QuestInfo.lua asks it of a reward spell); here, whether it is known.
  IsSpellInSpellBook = function(id, bank)
    if bank ~= nil and bank ~= Enum.SpellBookSpellBank.Player then return false end
    return knowsSpell(id)
  end,
  -- One skill line while anything is learned.
  GetNumSpellBookSkillLines = function() return #world.book > 0 and 1 or 0 end,
  -- The one skill line holds every learned spell.
  GetSpellBookSkillLineInfo = function(line) if line ~= 1 then return nil end return { name = "General", itemIndexOffset = 0, numSpellBookItems = #world.book } end,
  -- A spellbook item as the client describes it: name, subName ("Rank 3"), icon, spellID, itemType, isPassive, isOffSpec.
  GetSpellBookItemInfo = function(index, bank)
    local item = bank == Enum.SpellBookSpellBank.Player and world.book[index]
    local s = item and world.spells[item.id]
    if not s then return nil end
    return { name = s.name, subName = item.rank and ("Rank " .. item.rank) or "", iconID = s.icon, spellID = item.id, actionID = item.id,
      itemType = Enum.SpellBookItemType.Spell, isPassive = item.passive == true, isOffSpec = item.offSpec == true }
  end,
  -- A spellbook item's name and rank text.
  GetSpellBookItemName = function(index, bank)
    local info = C_SpellBook.GetSpellBookItemInfo(index, bank)
    return info and info.name, info and info.subName
  end,
}

world.actions = {}

-- The action in a slot (empty: {}).
local function actionOf(slot) return world.actions[slot] or {} end

-- Sets a slot to a spell (`id` of a world spell) or anything with fields, and fires ACTIONBAR_SLOT_CHANGED.
function world.setAction(slot, fields)
  if fields == nil then world.actions[slot] = nil else
    local a = { type = "spell", usable = true }
    local s = fields.id and select(2, spellOf(fields.id))
    if s then a.icon, a.name = s.icon, s.name end
    for k, v in pairs(fields) do a[k] = v end
    world.actions[slot] = a
  end
  stub.fire("ACTIONBAR_SLOT_CHANGED", slot)
end

-- Flyouts (world.flyouts[id] = { name, slots = { { spell, override, known, name } } }): the flyout API.
function GetFlyoutInfo(id) local f = (world.flyouts or {})[id] if not f then return nil, nil, 0, false end return f.name, "", #f.slots, true end
-- A flyout slot: its spell, override, whether it is known, its name and spec.
function GetFlyoutSlotInfo(id, k)
  local s = ((world.flyouts or {})[id] or { slots = {} }).slots[k]
  if not s then return nil end
  return s.spell, s.override or s.spell, s.known ~= false, s.name or "", 0
end
-- The action slot API, read from world.actions.
function HasAction(slot) return world.actions[slot] ~= nil end
function GetActionInfo(slot) local a = actionOf(slot) return a.type, a.id, a.subType end
function GetActionTexture(slot) return actionOf(slot).icon end
function GetActionText(slot) return actionOf(slot).macro end
function GetActionCount(slot) return actionOf(slot).count or 0 end
function IsUsableAction(slot) local a = actionOf(slot) return a.usable == true, a.noPower == true end
function IsCurrentAction(slot) return actionOf(slot).current == true end
function IsAutoRepeatAction(slot) return actionOf(slot).autoRepeat == true end
function IsConsumableAction(slot) return actionOf(slot).consumable == true end
function IsStackableAction(slot) return actionOf(slot).stackable == true end
function IsActionInRange(slot) local a = actionOf(slot) if a.inRange == nil then return nil end return a.inRange end
function IsSpellOverlayed(id) return (world.overlayed or {})[id] == true end
-- The same lit spells through the namespace the Forever client documents (SpellActivationOverlayDocumentation.lua,
-- forever branch: C_SpellActivationOverlay.IsSpellOverlayed). A test sets world.overlayed[id] = true.
C_SpellActivationOverlay = {
  -- Whether the game lights a spell now.
  IsSpellOverlayed = function(id) return IsSpellOverlayed(id) end,
}
-- Spell cooldowns (world.spellCooldowns[id] = { start, duration, gcd }): C_Spell.GetSpellCooldown answers a
-- SpellCooldownInfo for a spell the world knows (SpellDocumentation.lua, forever branch; ready = start and duration
-- 0) and nothing for one it doesn't (MayReturnNothing).
world.spellCooldowns = {}
-- A spell's cooldown, as the client's table.
function C_Spell.GetSpellCooldown(key)
  local id = spellOf(key)
  if not id then return nil end
  local cd = world.spellCooldowns[id] or {}
  local duration = cd.duration or 0
  return { startTime = cd.start or 0, duration = duration, isEnabled = true, isActive = duration > 0, modRate = 1, isOnGCD = cd.gcd == true }
end
-- An action's cooldown: start, duration, enabled and rate (world.actions[slot].cooldown = { start, duration }).
function GetActionCooldown(slot) local cd = actionOf(slot).cooldown or {} return cd[1] or cd.start or 0, cd[2] or cd.duration or 0, 1, 1 end
-- The cooldown as a duration object.
function GetActionCooldownDuration(slot)
  local start, duration = GetActionCooldown(slot)
  return durationObject(start, duration)
end
-- Using, picking up and placing actions, recorded.
function UseAction(slot) world.used = world.used or {} table.insert(world.used, slot) end
function PickupAction(slot) world.cursor = { type = "action", id = slot } end
-- Places a spell on the cursor onto the slot (nothing comes back to the cursor), and records the slot.
function PlaceAction(slot)
  local c = world.cursor
  world.placed, world.cursor = slot, nil
  if c and c.type == "spell" then world.setAction(slot, { id = c.id }) end
end
C_ActionBar = {
  -- Range checks and the bar page, recorded.
  EnableActionRangeCheck = function(slot, on) world.rangeChecks = world.rangeChecks or {} world.rangeChecks[slot] = on end,
  GetActionBarPage = function() return world.page or 1 end,
  -- The pages of the vehicle, override and temporary shapeshift bars (ActionBarFrameDocumentation.lua;
  -- the values are Blizzard_ActionBar_Shared_ActionButtonUtil.lua's ActionBarType: 16, 18 and 17).
  GetVehicleBarIndex = function() return world.vehicleBarIndex or 16 end,
  GetOverrideBarIndex = function() return world.overrideBarIndex or 18 end,
  GetTempShapeshiftBarIndex = function() return world.tempShapeshiftBarIndex or 17 end,
  HasAction = HasAction,
  -- A slot's icon and a macro's name (ActionBarFrameDocumentation.lua; the globals of the same name are the
  -- deprecation fallbacks' shims over these).
  GetActionTexture = function(slot) return actionOf(slot).icon end,
  GetActionText = function(slot) return actionOf(slot).macro end,
  -- Whether the slot's action is an item you wear (action.equipped). A slot number outside the bars answers
  -- nothing (ActionBarFrameDocumentation.lua: RequiresValidActionSlot, whose FailureMode is ReturnNothing in
  -- ActionBarSharedDocumentation.lua). actionID is not nilable, so a non-number raises; that text is the stub's own.
  IsEquippedAction = function(slot)
    if type(slot) ~= "number" then error("Invalid action slot", 2) end
    if slot < 1 or slot > 180 then return end
    return actionOf(slot).equipped == true
  end,
  -- A slot's cooldown as the client's SpellCooldownInfo table (ActionBarFrameDocumentation.lua GetActionCooldown,
  -- SecretWhenCooldownsRestricted), read through the global so a test that replaces that is followed (a table it
  -- answers is passed on); isOnGCD is the world's (action.cooldown.gcd).
  GetActionCooldown = function(slot)
    local start, duration = GetActionCooldown(slot)
    if type(start) == "table" then return start end
    duration = duration or 0
    local gcd = (actionOf(slot).cooldown or {}).gcd == true
    return { startTime = start or 0, duration = duration, isEnabled = true, isActive = duration > 0, modRate = 1, isOnGCD = gcd }
  end,
  -- The client's own count text for a slot (ActionBarFrameDocumentation.lua GetActionDisplayCount,
  -- SecretWhenCooldownsRestricted): action.displayCount, else empty, as for a slot with nothing to count.
  GetActionDisplayCount = function(slot) return actionOf(slot).displayCount or "" end,
}

-- Swing timers (the Forever client's C_SwingTimer): per hand, { start, duration }. The range model:
-- world.swingRange[kind] is whether the target is in that hand's reach (nil: no check could be made),
-- and world.swingRangeChecks[kind] whether the addon asked for PLAYER_SWING_RANGE_UPDATE on it.
world.swings, world.swingRange, world.swingRangeChecks = {}, {}, {}
C_SwingTimer = {
  -- A hand's swing start and duration, or nil when it isn't swinging.
  GetSwingTimerInfo = function(kind)
    local s = world.swings[kind]
    if not s then return nil end
    return s.start or stub.now, s.duration or 0
  end,
  -- Turns the range events for a swing type on or off (SwingTimerDocumentation.lua).
  EnableRangeCheck = function(kind, enable) world.swingRangeChecks[kind] = enable end,
  -- Whether the target is within that swing type's reach; nil when no check could be made.
  IsTargetWithinSwingRange = function(kind) return world.swingRange[kind] end,
}

-- Items, bags and money ------------------------------------------------------------------------
-- world.bags[bag] = { [slot] = item }, item = { itemID, name, icon, count,
-- quality, link, sellPrice, junk }. world.items[itemID] gives GetItemInfo
-- (and GetItemInfoInstant: classID, subClassID, which GetItemInfo gives too; quest = true for a quest item; reagent =
-- true for a crafting reagent).

world.money = 123456
world.bags = { [0] = {}, {}, {}, {}, {} }
world.bagSizes = { [0] = 16, 16, 16, 16, 16 }
-- Each bag's family, as GetContainerNumFreeSlots gives it (32 a herb bag, 1 a quiver); a bag not listed takes anything.
world.bagFamilies = {}
-- Each bag's name (C_Container.GetBagName).
world.bagNames = {}
world.items = {
  [6948] = { name = "Hearthstone", icon = "Interface\\Icons\\INV_Misc_Rune_01", quality = 1, sellPrice = 0, classID = 15, subClassID = 0 },
  [159] = { name = "Refreshing Spring Water", icon = "Interface\\Icons\\INV_Drink_07", quality = 1, sellPrice = 5, classID = 0, subClassID = 5 },
  [2589] = { name = "Linen Cloth", icon = "Interface\\Icons\\INV_Fabric_Linen_01", quality = 1, sellPrice = 13, classID = 7, subClassID = 5 },
}

-- Copper in the purse.
function GetMoney() return world.money end

-- An item's static info by id, name or link.
local function itemOf(key)
  if world.items[key] then return key, world.items[key] end
  local id = type(key) == "string" and tonumber(key:match("item:(%d+)"))
  if id and world.items[id] then return id, world.items[id] end
  for i, item in pairs(world.items) do if item.name == key then return i, item end end
end
world.item = itemOf

C_Item = C_Item or {}
-- An item's name as a link writes it: with the suffix's words after it ("Cloak of the Bear") when the link is the
-- game's "item:id:enchant:gem:gem:gem:gem:suffix" and the item lists that suffix id in its `suffixes` ({ [-5] = "of the
-- Bear" }). UNVERIFIED in game (design dump 12): that GetItemInfo of such a link names the suffix is how Vanguard's search page reads it.
local function linkedName(key, item)
  local suffix = type(key) == "string" and tonumber(key:match("item:%d+:%d*:%d*:%d*:%d*:%d*:(-?%d+)"))
  local words = suffix and item.suffixes and item.suffixes[suffix]
  return words and (item.name .. " " .. words) or item.name
end

-- GetItemInfo: name, link, quality, level, minLevel, type, subType, stackCount, equipLoc, icon, sellPrice, classID,
-- subclassID, bindType, expansionID, setID, isCraftingReagent (Blizzard_APIDocumentationGenerated/ItemDocumentation.lua's
-- order, both clients); the class and subclass are the item's own, as GetItemInfoInstant gives them; minLevel is the
-- item's reqLevel (1 unless given).
function C_Item.GetItemInfo(key)
  local id, item = itemOf(key)
  if not item then return nil end
  local name = linkedName(key, item)
  local link = "|cffffffff|Hitem:" .. id .. "|h[" .. name .. "]|h|r"
  return name, link, item.quality or 1, item.level or 1, item.reqLevel or 1, item.type or "Miscellaneous", item.subType or "Junk", item.stack or 20, item.equipLoc or "", item.icon, item.sellPrice or 0, item.classID or 15, item.subClassID or 0, item.bind or 0, 0, 0, item.reagent == true
end
-- itemID, type, subType, equipLoc, icon, classID, subClassID of a known item (nothing for one the client doesn't know).
function C_Item.GetItemInfoInstant(key)
  local id, item = itemOf(key)
  if not item then return end
  return id, item.type or "Miscellaneous", item.subType or "Junk", item.equipLoc or "", item.icon, item.classID or 15, item.subClassID or 0
end
-- The spell an item casts when used (world.items[id].spell, a world.spells id): its name and id; nothing for an item
-- without one (ItemDocumentation.lua's GetItemSpell, forever and live).
function C_Item.GetItemSpell(key)
  local _, item = itemOf(key)
  local spellID = item and item.spell
  if spellID then return (world.spells[spellID] or {}).name, spellID end
end
-- The last container that is a bag you carry (the reagent bag); the bank's tabs come after it (Enum.BagIndex
-- CharacterBankTab_1 is 6).
world.LAST_CARRIED_BAG = 5
-- How many of an item are in the bags, and with includeBank in the bank's containers too (ItemDocumentation.lua).
function C_Item.GetItemCount(key, includeBank)
  local id = itemOf(key)
  local n = 0
  for index, bag in pairs(world.bags) do
    if includeBank or index <= world.LAST_CARRIED_BAG then
      for _, it in pairs(bag) do if it.itemID == id then n = n + (it.count or 1) end end
    end
  end
  return n
end
-- r, g, b and the hex of an item quality; a quality the game doesn't have raises its usage error, as the game does.
function C_Item.GetItemQualityColor(q)
  local colors = { [0] = { 0.62, 0.62, 0.62 }, { 1, 1, 1 }, { 0.12, 1, 0 }, { 0, 0.44, 0.87 }, { 0.64, 0.21, 0.93 }, { 1, 0.5, 0 },
    { 0.9, 0.8, 0.5 }, { 0, 0.8, 1 }, { 0, 0.8, 1 } }
  local c = colors[q]
  if not c then error("bad argument #1 to '?' (Usage: local r, g, b, qualityString = C_Item.GetItemQualityColor(quality))", 2) end
  return c[1], c[2], c[3], string.format("ff%02x%02x%02x", c[1] * 255, c[2] * 255, c[3] * 255)
end
GetItemInfo = C_Item.GetItemInfo
GetItemCount = C_Item.GetItemCount

C_Container = {
  -- A bag's slot count.
  GetContainerNumSlots = function(bag) return world.bagSizes[bag] or 0 end,
  -- A bag's name, as the game titles its window (world.bagNames[bag]; "" for none, ContainerDocumentation.lua; nil for
  -- a bag that isn't there, as the game answers).
  GetBagName = function(bag) return world.bagNames[bag] or (world.bagSizes[bag] and "" or nil) end,
  -- Free slots, and the bag's family (world.bagFamilies[bag]; 0: anything).
  GetContainerNumFreeSlots = function(bag)
    local used = 0
    for _ in pairs(world.bags[bag] or {}) do used = used + 1 end
    return (world.bagSizes[bag] or 0) - used, world.bagFamilies[bag] or 0
  end,
  -- Item info in a bag slot, as the client's table (world.bags entry .locked and .bound for isLocked and isBound).
  GetContainerItemInfo = function(bag, slot)
    local it = (world.bags[bag] or {})[slot]
    if not it then return nil end
    local _, link, quality, _, _, _, _, _, _, icon = C_Item.GetItemInfo(it.itemID)
    return { iconFileID = it.icon or icon, stackCount = it.count or 1, quality = it.quality or quality, hyperlink = it.link or link, itemID = it.itemID, hasNoValue = (world.items[it.itemID] or {}).sellPrice == 0, isLocked = it.locked == true, isBound = it.bound == true }
  end,
  -- Whether a slot holds a quest item (the item's quest = true) and the quest it starts (questID).
  GetContainerItemQuestInfo = function(bag, slot)
    local it = (world.bags[bag] or {})[slot]
    local item = it and world.items[it.itemID] or {}
    return { isQuestItem = item.quest == true, questID = item.questID, isActive = false }
  end,
  -- Uses (sells, at a merchant) an item; recorded. With world.bankRoom set to a number the call also
  -- sends the stack to the bank: it leaves the slot while the bank has room (bankRoom stacks), else stays.
  UseContainerItem = function(bag, slot, _, bankType)
    world.usedItems = world.usedItems or {}
    table.insert(world.usedItems, { bag, slot })
    if world.bankRoom and world.bankRoom > 0 then world.bankRoom = world.bankRoom - 1 world.bags[bag][slot] = nil end
    world.usedBankTypes = world.usedBankTypes or {}
    world.usedBankTypes[#world.usedBankTypes + 1] = bankType or false
  end,
  SortBags = function() world.sorted = true end,
}

-- Moving items between slots (Blizzard_APIDocumentationGenerated/ContainerDocumentation.lua, forever and live:
-- PickupContainerItem, SplitContainerItem). A pickup with nothing on the cursor lifts the slot's whole stack (a split
-- lifts part of it); the slot keeps its items, locked, until they are put down. A pickup with an item on the cursor
-- puts it down: in an empty slot, onto a stack of the same item up to its stack size (world.items[id].stack, 20 by
-- default; what doesn't fit stays on the cursor) or back on its own slot; on another item nothing happens. A put-down
-- fires BAG_UPDATE_DELAYED. Each call is noted in world.containerMoves as { call, bag, slot, count }.
world.containerMoves = {}

-- Lifts count of a slot's stack (all of it without a count) onto the cursor; nothing for an empty or locked slot.
local function liftItem(bag, slot, count)
  local it = (world.bags[bag] or {})[slot]
  if not it or it.locked then return end
  it.locked = true
  world.cursor = { type = "item", id = it.itemID, bag = bag, slot = slot, count = math.min(count or it.count or 1, it.count or 1) }
end

-- How many of the cursor's items a slot takes: all in an empty slot, the room left on a stack of the same item, none on another.
local function roomFor(c, there)
  if not there then return c.count end
  if there.itemID ~= c.id then return 0 end
  return math.min(c.count, ((world.items[c.id] or {}).stack or 20) - (there.count or 1))
end

-- Puts n of the cursor's items in a slot: they leave their own slot (unlocked once the cursor is empty).
local function moveCursorItems(bag, slot, n)
  local c = world.cursor
  local from = world.bags[c.bag][c.slot]
  local there = world.bags[bag][slot] or { itemID = c.id, count = 0, link = from.link, quality = from.quality, icon = from.icon }
  there.count, from.count, c.count = (there.count or 1) + n, (from.count or 1) - n, c.count - n
  world.bags[bag][slot] = there
  if from.count < 1 then world.bags[c.bag][c.slot] = nil end
  if c.count < 1 then from.locked, world.cursor = nil, nil end
  stub.fire("BAG_UPDATE_DELAYED")
end

-- Puts the cursor's items down in a slot, as much as it takes (its own slot takes them back).
local function putItemDown(bag, slot)
  local c = world.cursor
  if c.bag == bag and c.slot == slot then return ClearCursor() end
  if not world.bags[bag] or slot > (world.bagSizes[bag] or 0) then return end
  local n = roomFor(c, world.bags[bag][slot])
  if n > 0 then moveCursorItems(bag, slot, n) end
end

-- Lifts a slot's stack, or puts down the item the cursor holds there.
function C_Container.PickupContainerItem(bag, slot)
  table.insert(world.containerMoves, { call = "PickupContainerItem", bag = bag, slot = slot })
  local c = world.cursor
  if c and c.type == "item" and c.bag then return putItemDown(bag, slot) end
  if not c then liftItem(bag, slot) end
end

-- Lifts part of a slot's stack onto an empty cursor.
function C_Container.SplitContainerItem(bag, slot, count)
  table.insert(world.containerMoves, { call = "SplitContainerItem", bag = bag, slot = slot, count = count })
  if not world.cursor then liftItem(bag, slot, count) end
end

-- New items (Blizzard_APIDocumentationGenerated/NewItemsDocumentation.lua, forever and live): world.newItems["bag:slot"]
-- = true marks a slot the game shows as new; RemoveNewItem clears one slot's mark, ClearAll every slot's.
world.newItems = {}
C_NewItems = {}
-- Whether the game marks a slot new.
function C_NewItems.IsNewItem(bag, slot) return world.newItems[bag .. ":" .. slot] == true end
-- Clears one slot's mark.
function C_NewItems.RemoveNewItem(bag, slot) world.newItems[bag .. ":" .. slot] = nil end
-- Clears every slot's mark.
function C_NewItems.ClearAll() world.newItems = {} end
-- Whether the spell on the cursor waits for an item to target (world.spellTargetsItem): a poison, an enchant, Feed
-- Pet (Blizzard_UIPanels_Game Mainline/ContainerFrame.lua opens every bag then, forever and live).
function SpellCanTargetItem() return world.spellTargetsItem == true end
-- Whether any spell waits on the cursor for its target (world.spellTargeting), an item-targeting one included
-- (Blizzard_UIPanels_Game Mainline/ContainerFrame.lua Gamepad_UseItemAction reads it, forever and live).
function SpellIsTargeting() return world.spellTargeting == true or world.spellTargetsItem == true end

-- Equipped items: world.inventory[slotId] = { itemID, durability, maxDurability }; world.worn[slotId]
-- = the item's link, for what GetInventoryItemLink gives.
world.inventory, world.worn = {}, {}
-- The link of what a slot wears (world.worn), as the addon compares gear by.
function GetInventoryItemLink(_, slot) return world.worn[slot] end
-- An item's stats (world.items[id].stats, ITEM_MOD_* keys to amounts), none for an item without.
function C_Item.GetItemStats(key) local _, item = itemOf(key) return item and item.stats end
-- Whether an item can be worn: it has an equip location that isn't INVTYPE_NON_EQUIP.
function C_Item.IsEquippableItem(key) local _, item = itemOf(key) return item ~= nil and item.equipLoc ~= nil and item.equipLoc ~= "" and item.equipLoc ~= "INVTYPE_NON_EQUIP" end
C_PlayerInfo = C_PlayerInfo or {}
-- Whether you can use an item: unless world.items[id].unusable.
function C_PlayerInfo.CanUseItem(id) local _, item = itemOf(id) return not (item and item.unusable) end
-- Equipped items: icon, count and durability of a slot.
function GetInventoryItemTexture(_, slot) local it = world.inventory[slot] return it and (world.items[it.itemID] or {}).icon end
-- How many a slot holds: its count (the ammo slot's arrows), else 1 for anything worn.
function GetInventoryItemCount(_, slot) local it = world.inventory[slot] return it and (it.count or 1) or 0 end
function GetInventoryItemDurability(slot) local it = world.inventory[slot] if not it then return nil end return it.durability or 100, it.maxDurability or 100 end

-- Merchants: world.merchant = { items = { { name, icon, price, stack, left, link, itemID, extended (priced in more than gold) } }, repair = cost },
-- and the merchant you talk to is the "npc" unit: world.units.npc = { name = ... }.
world.merchant = nil
-- The merchant API, read from world.merchant.
function GetMerchantNumItems() return world.merchant and #world.merchant.items or 0 end

-- name, icon, price, stack, numAvailable, isPurchasable (purchasable = false on the entry makes it false), isUsable of a merchant item.
function GetMerchantItemInfo(i)
  local it = world.merchant and world.merchant.items[i]
  if not it then return nil end
  return it.name, it.icon, it.price or 0, it.stack or 1, it.left or -1, it.purchasable ~= false, false, it.extended == true
end
-- Links, stacks, buying and repairing at the merchant.
function GetMerchantItemLink(i) local it = world.merchant and world.merchant.items[i] return it and (it.link or "|Hitem:" .. (it.itemID or 0) .. "|h[" .. it.name .. "]|h") end
function GetMerchantItemID(i) local it = world.merchant and world.merchant.items[i] return it and it.itemID end
function GetMerchantItemMaxStack(i) local it = world.merchant and world.merchant.items[i] return it and it.maxStack or 20 end
function BuyMerchantItem(i, n) world.bought = world.bought or {} table.insert(world.bought, { i, n or 1 }) end
function CanMerchantRepair() return world.merchant ~= nil and world.merchant.repair ~= nil end
function GetRepairAllCost() local r = world.merchant and world.merchant.repair return r or 0, r ~= nil and r > 0 end
function RepairAllItems() world.repaired = true world.money = world.money - GetRepairAllCost() end
C_MerchantFrame = {
  -- The older global names for the item API.
  GetItemInfo = function(i) local it = world.merchant and world.merchant.items[i] return it and { name = it.name, texture = it.icon, price = it.price or 0, stackCount = it.stack or 1, numAvailable = it.left or -1, isPurchasable = it.purchasable ~= false, hasExtendedCost = it.extended == true } end,
  SellAllJunkItems = function() world.soldJunk = true end,
  IsSellAllJunkEnabled = function() return true end,
  -- An item is refundable unless the merchant entry says refundable = false (or a secret answer).
  IsMerchantItemRefundable = function(i) local it = world.merchant and world.merchant.items[i] if it == nil or it.refundable == nil then return true end return it.refundable end,
}

-- Trainers: world.trainer = { services = { { name, cost, available, icon, level, rank, category, skill, skillRank } } }.
world.trainer = nil
-- The trainer API, read from world.trainer. GetTrainerServiceInfo answers in the client's order: name, kind, icon,
-- required level, rank text, category (Blizzard_TrainerUI/Mainline/Blizzard_TrainerUI.lua:469; the kind's words stay
-- a guess).
function GetNumTrainerServices() return world.trainer and #world.trainer.services or 0 end
function GetTrainerServiceInfo(i) local s = world.trainer and world.trainer.services[i] if not s then return nil end return s.name, s.available ~= false and "available" or "unavailable", s.icon, s.level, s.rank, s.category or "" end
-- The skill a service asks for, its rank and whether it asks for one (Blizzard_TrainerUI/Mainline/Blizzard_TrainerUI.lua:637).
function GetTrainerServiceSkillReq(i) local s = world.trainer and world.trainer.services[i] or {} return s.skill, s.skillRank, s.skill ~= nil end
function GetTrainerServiceCost(i) local s = world.trainer and world.trainer.services[i] return s and s.cost or 0 end
function BuyTrainerService(i) world.trained = world.trained or {} table.insert(world.trained, i) world.money = world.money - GetTrainerServiceCost(i) end

-- Quests ----------------------------------------------------------------------------------------
-- world.quests: the log, in order: { questID, title, level, isComplete, watched,
-- objectives = { { text, finished, type } }, description, zone, isHeader }.
-- world.npc: an open quest giver: { greeting, available = { { title, level } },
-- active = { { title, level, complete } }, quest = { title, text, objectives, rewards = { { name, icon, count } }, choices = {...}, money, xp, complete, autoAccept } }.

world.quests = {}
world.npc = nil
-- world.questFacts: { [questID] = { done, repeatable, level } } for the C_QuestLog reads of quests by id.
world.questFacts = {}

-- The log entry at an index.
local function questAt(i) return world.quests[i] end

-- The index of a quest by id.
local function questIndex(id)
  for i, q in ipairs(world.quests) do if q.questID == id then return i, q end end
end

C_QuestLog = {
  -- Entries in the log, and how many are quests (not headers).
  GetNumQuestLogEntries = function() local n = 0 for _, q in ipairs(world.quests) do if not q.isHeader then n = n + 1 end end return #world.quests, n end,
  -- The log entry as the client's QuestInfo (no completion field: IsComplete answers that).
  GetInfo = function(i)
    local q = questAt(i)
    return q and { questID = q.questID, title = q.title, level = q.level or 1, isHeader = q.isHeader == true, isOnMap = true, hasLocalPOI = true, questLogIndex = i, isCollapsed = false, isHidden = false, isTask = q.isTask == true, isBounty = q.isBounty == true }
  end,
  GetLogIndexForQuestID = function(id) return (questIndex(id)) end,
  GetQuestObjectives = function(id) local _, q = questIndex(id) return q and q.objectives or {} end,
  IsComplete = function(id) local _, q = questIndex(id) return q ~= nil and q.isComplete == true end,
  -- QuestLogDocumentation.lua's IsFailed: a quest marked failed = true (a timed quest run out, an escort lost).
  IsFailed = function(id) local _, q = questIndex(id) return q ~= nil and q.failed == true end,
  GetNumQuestWatches = function() local n = 0 for _, q in ipairs(world.quests) do if q.watched then n = n + 1 end end return n end,
  -- The i-th watched quest's id.
  GetQuestIDForQuestWatchIndex = function(i)
    local n = 0
    for _, q in ipairs(world.quests) do
      if q.watched then n = n + 1 if n == i then return q.questID end end
    end
  end,
  GetQuestWatchType = function(id) local _, q = questIndex(id) return q and q.watched and 0 or nil end,
  AddQuestWatch = function(id) local _, q = questIndex(id) if q then q.watched = true stub.fire("QUEST_WATCH_LIST_CHANGED", id, true) end end,
  RemoveQuestWatch = function(id) local _, q = questIndex(id) if q then q.watched = nil stub.fire("QUEST_WATCH_LIST_CHANGED", id, false) end end,
  GetDistanceSqToQuest = function(id) local _, q = questIndex(id) return q and q.distanceSq or 0, true end,
  UnitIsRelatedToActiveQuest = function(unit) return uf(unit, "questRelated") == true end,
  SetSelectedQuest = function(id) world.selectedQuest = id end,
  GetSelectedQuest = function() return world.selectedQuest end,
  IsPushableQuest = function(id) local _, q = questIndex(id) return q ~= nil and q.pushable == true end,
  -- QuestLogDocumentation.lua: whether a party member is on a quest in your log (the quest's onUnits = { party1 = true }).
  IsUnitOnQuest = function(unit, id) local _, q = questIndex(id) return q ~= nil and (q.onUnits or {})[unit] == true end,
  SetAbandonQuest = function() world.abandoning = world.selectedQuest end,
  GetAbandonQuest = function() return world.abandoning end,
  -- QuestLogDocumentation.lua: the item IDs the game destroys with the quest being abandoned (a quest's abandonItems).
  GetAbandonQuestItems = function() local _, q = questIndex(world.abandoning) return q and q.abandonItems or {} end,
  AbandonQuest = function() local i = questIndex(world.abandoning) if i then table.remove(world.quests, i) stub.fire("QUEST_LOG_UPDATE") end end,
  GetQuestRewardCurrencies = function() return {} end,
  GetQuestRewardSpells = function() return {} end,
  GetQuestRewardSpellInfo = function() return nil end,
  GetMaxNumQuestsCanAccept = function() return 25 end,
  -- QuestLogDocumentation.lua: what the client knows of any quest, in or out of the log, from
  -- world.questFacts[id] = { done, repeatable, level } (done: this character finished it).
  IsQuestFlaggedCompleted = function(id) return (world.questFacts[id] or {}).done == true end,
  IsRepeatableQuest = function(id) return (world.questFacts[id] or {}).repeatable == true end,
  GetQuestDifficultyLevel = function(id) return (world.questFacts[id] or {}).level or 0 end,
}
-- A unit's tooltip data (TooltipInfoDocumentation.lua, GetUnit): its `tooltipLines`, each { type, leftText }
-- with a type from Enum.TooltipDataLineType; nothing for a unit that does not exist.
C_TooltipInfo = {
  -- The unit's tooltip data, or nothing.
  GetUnit = function(unit) local u = resolveUnit(unit) return u and { type = Enum.TooltipDataType.Unit, lines = u.tooltipLines or {} } or nil end,
}
C_QuestInfoSystem = {
  -- Reward spells: none.
  GetQuestRewardSpells = function() return {} end,
  GetQuestRewardSpellInfo = function() return nil end,
}

-- The older quest log globals, read from the selected quest.
function QuestLogPushQuest() world.pushed = world.selectedQuest end
function QuestMapFrame_OpenToQuestDetails(id) world.openedQuest = id end
function GetQuestLogSpecialItemInfo(i) local q = questAt(i) if not q or not q.item then return nil end return q.item.link, q.item.icon, q.item.charges or 0, true end
function GetQuestLogQuestText() local _, q = questIndex(world.selectedQuest) return q and q.description or "", q and q.objectivesText or "" end
function GetNumQuestLogChoices() local _, q = questIndex(world.selectedQuest) return q and q.choices and #q.choices or 0 end
function GetQuestLogChoiceInfo(i) local _, q = questIndex(world.selectedQuest) local c = q and q.choices and q.choices[i] if not c then return nil end return c.name, c.icon, c.count or 1, c.quality or 1, true end
-- Mainline/QuestInfo.lua's GetQuestLogItemLink(type, index): a selected quest's reward ("choice" or "reward") as an item link, from its link field.
function GetQuestLogItemLink(kind, i) local _, q = questIndex(world.selectedQuest) local list = q and q[kind == "choice" and "choices" or "rewards"] local r = list and list[i] return r and r.link end
function GetNumQuestLogRewards() local _, q = questIndex(world.selectedQuest) return q and q.rewards and #q.rewards or 0 end
function GetQuestLogRewardInfo(i) local _, q = questIndex(world.selectedQuest) local r = q and q.rewards and q.rewards[i] if not r then return nil end return r.name, r.icon, r.count or 1, r.quality or 1, true end
function GetQuestLogRewardMoney() local _, q = questIndex(world.selectedQuest) return q and q.money or 0 end
function GetQuestLogRewardXP(id) local _, q = questIndex(id or world.selectedQuest) return q and q.xp or 0 end

-- world.questTimers: the timed quests, { questID, endsAt } each (world.setQuestTimer); endsAt a secret for
-- a timer the client hides.
world.questTimers = {}

-- Seconds left on one timed quest: as the clock stands, or the secret as it is.
local function timerLeft(t)
  if seenSecret(t.endsAt) then return t.endsAt end
  return math.max(0, t.endsAt - stub.now)
end

-- The timed quests' remaining seconds, as the game's timer frame reads them (Blizzard_QuestTimer.lua;
-- QuestLogDocumentation.lua's QuestTimerInfo: questID, questTimer).
function C_QuestLog.GetQuestTimers()
  local out = {}
  for _, t in ipairs(world.questTimers) do out[#out + 1] = { questID = t.questID, questTimer = timerLeft(t) } end
  return out
end

-- Starts a quest's timer (seconds left; a secret for one the client hides) or clears it (nil), then
-- fires QUEST_LOG_UPDATE as the log does.
function world.setQuestTimer(questID, seconds)
  local kept = {}
  for _, t in ipairs(world.questTimers) do if t.questID ~= questID then kept[#kept + 1] = t end end
  if seconds ~= nil then kept[#kept + 1] = { questID = questID, endsAt = seenSecret(seconds) and seconds or stub.now + seconds } end
  world.questTimers = kept
  stub.fire("QUEST_LOG_UPDATE")
end

-- Adds a quest to the log and fires QUEST_LOG_UPDATE / QUEST_ACCEPTED.
function world.addQuest(q)
  q.objectives = q.objectives or {}
  table.insert(world.quests, q)
  stub.fire("QUEST_ACCEPTED", q.questID)
  stub.fire("QUEST_LOG_UPDATE")
  return q
end

-- Quest givers: gossip and the quest detail page.
local function npc() return world.npc or { available = {}, active = {}, options = {} } end
local function openQuest() return npc().quest or {} end

C_GossipInfo = {
  -- Gossip options and quests at the open NPC, and choosing among them.
  GetOptions = function() return npc().options or {} end,
  GetAvailableQuests = function() return npc().available or {} end,
  GetActiveQuests = function() return npc().active or {} end,
  GetText = function() return npc().greeting or "" end,
  SelectOption = function(id) world.gossipChosen = id end,
  -- GossipInfoDocumentation.lua: SelectOptionByIndex(optionID = an option's orderIndex) and ForceGossip (the NPC
  -- wants its gossip shown even with one option), which the game's gossip frame reads before it skips to one.
  SelectOptionByIndex = function(index) world.gossipChosenIndex = index end,
  ForceGossip = function() return npc().forceGossip == true end,
  SelectAvailableQuest = function(id) world.questChosen = id end,
  SelectActiveQuest = function(id) world.questChosen = id end,
  CloseGossip = function() world.npc = nil stub.fire("GOSSIP_CLOSED") end,
  GetNumOptions = function() return #(npc().options or {}) end,
}
-- The older quest giver globals, read from world.npc.
function GetGreetingText() return npc().greeting or "" end
function GetNumAvailableQuests() return #(npc().available or {}) end
function GetNumActiveQuests() return #(npc().active or {}) end
function GetAvailableTitle(i) local q = (npc().available or {})[i] return q and q.title end
function GetAvailableLevel(i) local q = (npc().available or {})[i] return q and q.level or 1 end
function GetActiveTitle(i) local q = (npc().active or {})[i] return q and q.title end
function GetActiveLevel(i) local q = (npc().active or {})[i] return q and q.level or 1 end
-- The offered quest's flags and ID (the client's fifth value).
function GetAvailableQuestInfo(i) local q = (npc().available or {})[i] return false, 0, false, false, q and q.questID end
-- The turn-in quest's ID.
function GetActiveQuestID(i) local q = (npc().active or {})[i] return q and q.questID end
function SelectAvailableQuest(i) world.questChosen = i stub.fire("QUEST_DETAIL") end
function SelectActiveQuest(i) world.questChosen = i stub.fire("QUEST_PROGRESS") end
function GetTitleText() return openQuest().title or "" end
function GetQuestText() return openQuest().text or "" end
function GetObjectiveText() return openQuest().objectivesText or "" end
function GetProgressText() return openQuest().progress or "" end
function GetRewardText() return openQuest().rewardText or "" end
function GetQuestID() return openQuest().questID or 0 end
function GetRewardMoney() return openQuest().money or 0 end
-- The money a quest asks for to hand it in (QuestFrame.lua reads it on the progress and reward pages).
function GetQuestMoneyToGet() return openQuest().cost or 0 end
function GetRewardXP() return openQuest().xp or 0 end
function GetNumQuestRewards() return #(openQuest().rewards or {}) end
function GetNumQuestChoices() return #(openQuest().choices or {}) end
function GetNumQuestItems() return #(openQuest().required or {}) end
function IsQuestCompletable() return openQuest().complete ~= false end
function QuestGetAutoAccept() return openQuest().autoAccept == true end
-- Whether the open offer came from an area trigger or an adventure map (QuestFrame_OnEvent, QUEST_DETAIL;
-- Blizzard_UIPanels_Game/Mainline/QuestFrame.lua).
function QuestIsFromAreaTrigger() return openQuest().areaTrigger == true end
function QuestIsFromAdventureMap() return openQuest().adventureMap == true end
-- A reward, choice or required item: name, icon, count, quality, usable.
function GetQuestItemInfo(kind, i)
  local list = kind == "choice" and openQuest().choices or kind == "required" and openQuest().required or openQuest().rewards
  local it = (list or {})[i]
  if not it then return nil end
  return it.name, it.icon, it.count or 1, it.quality or 1, true
end
-- A quest item's link, and the quest giver actions, each closing the window as the client does.
function GetQuestItemLink(kind, i) local name = GetQuestItemInfo(kind, i) return name and "|Hitem:0|h[" .. name .. "]|h" end
function AcceptQuest() local q = openQuest() world.accepted = q.questID world.npc = nil stub.fire("QUEST_FINISHED") end
function AcknowledgeAutoAcceptQuest() AcceptQuest() end
function DeclineQuest() world.declined = true world.npc = nil stub.fire("QUEST_FINISHED") end
function CloseQuest() world.npc = nil stub.fire("QUEST_FINISHED") end
function CompleteQuest() stub.fire("QUEST_COMPLETE") end
function GetQuestReward(choice) world.rewardChosen = choice world.npc = nil stub.fire("QUEST_FINISHED") end
function SetPortraitTexture(texture) texture:SetTexture("TEST-ONLY-PORTRAIT") end

-- Opens a quest giver's window: gossip (GOSSIP_SHOW), or a quest's detail page (QUEST_DETAIL).
function world.openNpc(data)
  world.npc = data
  if data.quest and not data.options and not data.available and not data.active then
    stub.fire(data.quest.complete and "QUEST_COMPLETE" or "QUEST_DETAIL")
  else
    stub.fire("GOSSIP_SHOW")
  end
end

-- Map and zone -----------------------------------------------------------------------------------

world.zone = { name = "Elwynn Forest", sub = "Goldshire", pvp = "friendly", mapId = 37, x = 0.4567, y = 0.123 }
-- Zone names and PvP status from world.zone.
function GetMinimapZoneText() return world.zone.sub or world.zone.name end
function GetRealZoneText() return world.zone.name end
function GetZoneText() return world.zone.name end
function GetSubZoneText() return world.zone.sub or "" end
function GetZonePVPInfo() return world.zone.pvp end
C_PvP = { GetZonePVPInfo = viaGlobal("GetZonePVPInfo") }
C_Map = {
  -- The map id, and the player's position on it.
  GetBestMapForUnit = function(unit) return resolveUnit(unit) and world.zone.mapId or nil end,
  -- The player's map position as a vector with GetXY.
  GetPlayerMapPosition = function()
    return {
      -- x, y as fractions of the map.
      GetXY = function() return world.zone.x, world.zone.y end,
    }
  end,
}

-- The game's tools ------------------------------------------------------------------------------

-- Takes a screenshot (warcraft.wiki.gg, API Screenshot: no arguments, on every client since 1.0.0, WoW Forever
-- included); world.screenshots counts them.
function Screenshot() world.screenshots = (world.screenshots or 0) + 1 end

-- The strata, lowest first (the client's FrameStrata order).
local STRATA_RANK = { BACKGROUND = 1, LOW = 2, MEDIUM = 3, HIGH = 4, DIALOG = 5, FULLSCREEN = 6, FULLSCREEN_DIALOG = 7, TOOLTIP = 8 }

-- Whether a widget is a frame that is shown, takes clicks and has the point (x, y, in screen units) inside its rectangle.
local function takesClickAt(w, x, y)
  if w.__kind == "Texture" or w.__kind == "FontString" or not (w.IsMouseClickEnabled and w:IsVisible() and w:IsMouseClickEnabled()) then return false end
  local left, bottom, width, height = w:GetRect()
  local scale = w:GetEffectiveScale()
  return left ~= nil and x >= left * scale and x <= (left + width) * scale and y >= bottom * scale and y <= (bottom + height) * scale
end

-- Whether frame a is drawn above frame b: in a higher strata, else at a higher level, else made later.
local function drawnAbove(a, b)
  local sa, sb = STRATA_RANK[a:GetFrameStrata()], STRATA_RANK[b:GetFrameStrata()]
  if sa ~= sb then return sa > sb end
  if a:GetFrameLevel() ~= b:GetFrameLevel() then return a:GetFrameLevel() > b:GetFrameLevel() end
  return a.__id > b.__id
end

-- TEST-ONLY: the frame a mouse click at the screen point (x, y) lands on, as the client picks it: the topmost frame
-- (drawnAbove) that is shown, takes clicks and has the point inside its rectangle; nil for none. Mouse hit rects, a
-- frame's SetHitRectInsets and clip rects are not modelled.
function world.frameAt(x, y)
  local top
  for _, w in ipairs(stub.frames) do
    if takesClickAt(w, x, y) and (not top or drawnAbove(w, top)) then top = w end
  end
  return top
end

-- The regions under the mouse, the topmost first (warcraft.wiki.gg, API GetMouseFoci: a ScriptRegion[] on every
-- client, WoW Forever included; empty over the world or off the screen): world.mouseFoci, none by default.
function GetMouseFoci() return world.mouseFoci or {} end

-- The frame made after `current` (the first with none), skipping textures and font strings, nil after the last
-- (warcraft.wiki.gg, API EnumerateFrames: every frame that is not forbidden, on every client, WoW Forever included).
function EnumerateFrames(current)
  local i = current and current.__id or 0
  for j = i + 1, #stub.frames do
    local w = stub.frames[j]
    if w.__kind ~= "Texture" and w.__kind ~= "FontString" and w.CreateTexture and not w:IsForbidden() then return w end
  end
end

C_CooldownViewer = {
  -- Whether the Cooldown Manager exists (a test sets world.cooldownViewer).
  IsCooldownViewerAvailable = function() return world.cooldownViewer == true end,
}
C_DamageMeter = {
  -- The last fight's session, when a test sets world.damageSession.
  GetCombatSessionFromType = function() return world.damageSession end,
  -- How long the last fight lasted, when a test sets world.damageSeconds.
  GetSessionDurationSeconds = function() return world.damageSeconds end,
}

-- The auction house --------------------------------------------------------------------------------
-- C_AuctionHouse as Blizzard_APIDocumentationGenerated/AuctionHouseDocumentation.lua has it, with
-- the ItemLocation and C_Cursor stand-ins it takes. The test is the server: what a query would
-- bring back sits in world.ah, a query is only recorded (world.ah.queries, { fn, args }), and the
-- test fires the result event itself (world.fireAuctionEvents fires every one).
--   browse = { BrowseResultInfo, ... }                items[itemID] = { ItemSearchResultInfo, ... }
--   commodities[itemID] = { CommoditySearchResultInfo, ... }
--   replicate = { { count, buyoutPrice, itemID, link, ... }, ... }  rows by GetReplicateItemInfo's return
--     names (link: GetReplicateItemLink's, else built from the itemID), read 0-based as the
--     client's; world.ah.reads counts the reads, world.ah.linkReads the links read
--   owned = { OwnedAuctionInfo, ... }; ready and copper (true unless set false); needsConfirm (a
--   post the client wants confirmed); deposit (copper per item per duration step); cancelCost;
--   noCancel[auctionID]; browseFull (false: more browse results to ask for); more[itemID] (true: another
--   page of that item's search results to ask for); searchFull (false: more of any item or commodity
--   search results to ask for).
-- The calls the client restricts to a hardware event (HasRestrictions: PostItem, PostCommodity,
-- ConfirmPostItem, ConfirmPostCommodity, CancelAuction, PlaceBid, StartCommoditiesPurchase) are
-- logged in world.ah.restricted as { fn, args, clicked, path }: clicked says whether a click was
-- running (stub.runClick: a mouse click or a :Click()), path is the Lua stack that made the call.
-- world.ah.throttle = true models what a post does to the client (AuctionHouseDocumentation.lua;
-- the game's sell frame follows the same throttle, Blizzard_AuctionHouseSellFrame.lua CanPostItem):
-- a PostItem or PostCommodity the client doesn't want confirmed sends a throttled message, so
-- AUCTION_HOUSE_THROTTLED_MESSAGE_SENT fires, IsThrottledMessageSystemReady answers false and the
-- posted bag slot is locked (world.bags entry .locked, GetContainerItemInfo's isLocked) until the
-- test calls world.finishPost(auctionID): the house took the stack (the units leave the slot),
-- AUCTION_HOUSE_AUCTION_CREATED, BAG_UPDATE_DELAYED and AUCTION_HOUSE_THROTTLED_SYSTEM_READY fire.
-- Off (the default), the house still answers, as the client does: a PostItem or PostCommodity (or a
-- ConfirmPost*) it takes is answered on the next timer tick (stub.update or advance) with
-- AUCTION_HOUSE_AUCTION_CREATED (its value is a counter, world.ah.lastAuctionID), the throttle stays
-- ready and nothing leaves the bags and no bag event fires. Leaving the bags is the throttle model's job
-- (world.finishPost): the default keeps every slot as the test set it, so the many tests that post
-- several stacks from one slot need no bookkeeping, and a test that wants the units gone (or a late or
-- missing answer) says so (world.bags edits, world.ah.refuse, or world.ah.throttle).
-- world.ah.refuse = "error" | "drop" | "silent" models a house that does not list the post: "error"
-- answers the next tick with AUCTION_HOUSE_POST_ERROR, "drop" with AUCTION_HOUSE_THROTTLED_MESSAGE_DROPPED,
-- "silent" with nothing at all. A refused post leaves the units where they are and the throttle ready; it
-- applies in both modes (with world.ah.throttle on, a refused post never locks its slot). A test that
-- wants another refusal (a show error, a multisell failure, a blocked action) fires that event itself.
-- A PostItem (or ConfirmPostItem) of more than one auction is a multisell (B3, from Blizzard_AuctionHouseItemSellFrame.lua and the
-- documentation's events; whether the client also fires AUCTION_HOUSE_AUCTION_CREATED for each auction is UNVERIFIED, so the
-- model fires it for each, and AUCTION_MULTISELL_UPDATE as well): on the next tick AUCTION_MULTISELL_START(total) fires, the throttle is busy,
-- and each auction made fires CREATED and UPDATE(made, total); the house then says it is ready. The house makes them all at once
-- unless world.ah.multisellManual is true (then the test calls world.multisellStep() for each one); world.ah.multisellStop = k makes it
-- fail after k auctions with AUCTION_MULTISELL_FAILURE. C_AuctionHouse.CancelSell() ends one (nothing more is made) and is
-- recorded in world.ah.queries. world.ah.refuse still wins over all of this. The units do not leave the bags (as with any post in the default mode).
-- world.items[id].unknownStatus = true makes GetItemCommodityStatus answer Unknown (the client has not loaded the item's data yet)
-- until the test clears it.
-- This is TEST-ONLY: it is the harness's model of the client's answers, not a record of them.
-- world.items[id].commodity = true makes an item a commodity, .noAuction one the house won't take (a bag entry's own .noAuction marks one bound copy),
-- .pending one whose item key info the client hasn't loaded yet, .equipment one the house calls equipment.

Enum.ItemCommodityStatus = { Unknown = 0, Item = 1, Commodity = 2 }
Enum.AuctionHouseError = { NotEnoughMoney = 0, ItemNotFound = 4, HasRestriction = 6, IsBusy = 7, DatabaseError = 10 }
Enum.AuctionHouseSortOrder = { Price = 0, Name = 1, Level = 2, Bid = 3, Buyout = 4, TimeRemaining = 5 }
Enum.AuctionStatus = { Active = 0, Sold = 1 }

-- A fresh auction house with nothing listed.
local function emptyAuctionHouse()
  return { browse = {}, items = {}, commodities = {}, replicate = {}, owned = {}, queries = {}, restricted = {},
    reads = 0, linkReads = 0, deposit = 15, cancelCost = 0, noCancel = {}, more = {}, bought = {} }
end
world.ah = emptyAuctionHouse()

-- Clicks are hardware events: a call is made in one while the stub's click (stub.runClick) is on the Lua stack. Read
-- from the stack, not kept in a count, so a handler that raises leaves nothing behind and its error keeps its whole
-- traceback. Limit: a call from a coroutine resumed inside a click reads as not clicked (the addon makes none).
local runningClick = stub.runClick

-- Whether a click is running: the stub's click function is a caller of the code asking.
local function inClick()
  for level = 2, math.huge do
    local info = debug.getinfo(level, "f")
    if not info then return false end
    if info.func == runningClick then return true end
  end
end

-- A query the addon may send at any time: recorded as { fn, args }.
local function query(name)
  return function(...) table.insert(world.ah.queries, { fn = name, args = { ... } }) end
end

-- A post the client sent with world.ah.throttle on: the throttle busy and the posted slot locked
-- until world.finishPost; its location and quantity are kept for that.
local function sendPost(loc, quantity)
  local it = loc and (world.bags[loc.bagID] or {})[loc.slotIndex]
  if it then it.locked = true end
  world.ah.ready, world.ah.posting = false, { loc = loc, quantity = quantity }
  stub.fire("AUCTION_HOUSE_THROTTLED_MESSAGE_SENT")
end

-- The events a refused post is answered with, by world.ah.refuse.
local REFUSALS = { error = "AUCTION_HOUSE_POST_ERROR", drop = "AUCTION_HOUSE_THROTTLED_MESSAGE_DROPPED" }

-- The house's answer to a post it takes (a Post* or ConfirmPost* call): on the next timer tick, the
-- refusal world.ah.refuse names (nothing for "silent"), else AUCTION_HOUSE_AUCTION_CREATED.
local function answerPost()
  after(0, function()
    local refuse = world.ah.refuse
    if refuse == "silent" then return end
    if REFUSALS[refuse] then return stub.fire(REFUSALS[refuse]) end
    world.ah.lastAuctionID = (world.ah.lastAuctionID or 0) + 1
    stub.fire("AUCTION_HOUSE_AUCTION_CREATED", world.ah.lastAuctionID)
  end)
end

-- The multisell the house is running (world.ah.multi = { total, made }), ended: nothing is in flight, and the house is ready.
local function endMultisell()
  world.ah.multi, world.ah.ready = nil, true
  stub.fire("AUCTION_HOUSE_THROTTLED_SYSTEM_READY")
end

-- The multisell fails (world.ah.multisellStop auctions were made): it ends, with AUCTION_MULTISELL_FAILURE.
local function failMultisell()
  endMultisell()
  stub.fire("AUCTION_MULTISELL_FAILURE")
  return false
end

-- The house makes the next auction of the multisell it runs (false when none runs or it is over): CREATED and UPDATE, or
-- the failure world.ah.multisellStop asks for.
function world.multisellStep()
  local m = world.ah.multi
  if not m then return false end
  if world.ah.multisellStop and m.made >= world.ah.multisellStop then return failMultisell() end
  m.made, world.ah.lastAuctionID = m.made + 1, (world.ah.lastAuctionID or 0) + 1
  stub.fire("AUCTION_HOUSE_AUCTION_CREATED", world.ah.lastAuctionID)
  stub.fire("AUCTION_MULTISELL_UPDATE", m.made, m.total)
  if m.made >= m.total then endMultisell() return false end
  return true
end

-- A multisell of total auctions starts on the next tick (START), and runs on its own unless world.ah.multisellManual.
local function startMultisell(total)
  local m = { total = total, made = 0 }
  world.ah.multi, world.ah.ready = m, false
  after(0, function()
    if world.ah.multi ~= m then return end
    stub.fire("AUCTION_MULTISELL_START", total)
    while not world.ah.multisellManual and world.multisellStep() do end
  end)
end

-- The house takes a post that was sent: answered on the next tick in the default mode (answerPost),
-- else the throttle model's (sendPost, until world.finishPost), unless world.ah.refuse says it refuses; an
-- item post of more than one auction is a multisell.
local function takePost(name, args)
  if world.ah.refuse then return answerPost() end
  if name:find("Item$") and args[3] > 1 then return startMultisell(args[3]) end
  if world.ah.throttle then return sendPost(args[1], args[3]) end
  answerPost()
end

-- The purchase model (B6; TEST-ONLY: the harness's model of the client's answers, from AuctionHouseDocumentation.lua and
-- Blizzard_AuctionHouseBuyDialog.lua, not a record of them). Off unless world.ah.buying is true; then the calls that buy answer
-- on the next timer tick, the message throttle going busy until they do (as a post's does with world.ah.throttle), and are
-- logged in world.ah.restricted as ever (PlaceBid, StartCommoditiesPurchase, ConfirmCommoditiesPurchase: whether a click
-- ran them), with world.ah.bought listing what went through as { fn, id, amount or quantity, total }.
--   PlaceBid(auctionID, amount): the listing in world.ah.items[*] with that auctionID, at that buyoutAmount, is bought:
--     removed, AUCTION_HOUSE_PURCHASE_COMPLETED(auctionID) and ITEM_SEARCH_RESULTS_UPDATED fire. Gone or at another price
--     (the test changed it with no event: "a listing gone at the press"), the house answers AUCTION_HOUSE_SHOW_ERROR(4,
--     ItemNotFound; whether the client sends it is UNVERIFIED).
--   StartCommoditiesPurchase(itemID, quantity): the cheapest `quantity` of world.ah.commodities[itemID] (by unitPrice)
--     are quoted: COMMODITY_PRICE_UPDATED(unit, total), the total times world.ah.quoteFactor (default 1: "a quote that
--     moved"); too few units, or world.ah.noQuote, answer COMMODITY_PRICE_UNAVAILABLE. A test fires a second
--     COMMODITY_PRICE_UPDATED itself for a quote that moves after it was shown.
--   ConfirmCommoditiesPurchase(itemID, quantity): with the quote just made (same item and quantity) the units are taken
--     off the listings, COMMODITY_PURCHASE_SUCCEEDED, COMMODITY_PURCHASED and COMMODITY_SEARCH_RESULTS_UPDATED fire;
--     without one, or with world.ah.buyFail, COMMODITY_PURCHASE_FAILED.
--   CancelCommoditiesPurchase() forgets the quote (recorded in world.ah.queries).
--   GetQuoteDurationRemaining(): the seconds left on the quote the house holds (0 with none), counted down on the test clock
--     from world.ah.quoteLife (TEST-ONLY default 30, UNVERIFIED: the client's quote length is not documented). The game's own
--     buy dialog gives its quote up at 0 (AuctionHouseBuyDialogMixin:OnUpdate).
-- world.ah.noAnswer = true: the house takes the calls and says nothing (a test fires an answer, or lets the wait run out).
-- world.ah.ready = false before a call is the throttle a test sets: the model does not look at it (the addon must).

-- The auction with an ID among the item listings: its list and place, or nil.
local function findItemListing(auctionID)
  for id, list in pairs(world.ah.items) do
    for i, r in ipairs(list) do if r.auctionID == auctionID then return id, list, i end end
  end
end

-- The house's answer to a bought item: on the next tick the listing goes, or the error says it is gone.
local function answerBid(auctionID, amount)
  after(0, function()
    local id, list, i = findItemListing(auctionID)
    if not (id and list[i].buyoutAmount == amount) then return stub.fire("AUCTION_HOUSE_SHOW_ERROR", Enum.AuctionHouseError.ItemNotFound) end
    table.remove(list, i)
    table.insert(world.ah.bought, { fn = "PlaceBid", id = auctionID, amount = amount })
    stub.fire("AUCTION_HOUSE_PURCHASE_COMPLETED", auctionID)
    stub.fire("ITEM_SEARCH_RESULTS_UPDATED", { itemID = id })
  end)
end

-- The cheapest `quantity` units of a commodity as { unit, units, total }, or nil when fewer are listed.
local function commodityQuote(itemID, quantity)
  local list = {}
  for _, r in ipairs(world.ah.commodities[itemID] or {}) do list[#list + 1] = r end
  table.sort(list, function(a, b) return a.unitPrice < b.unitPrice end)
  local total, need = 0, quantity
  for _, r in ipairs(list) do
    local take = math.min(need, r.quantity)
    total, need = total + take * r.unitPrice, need - take
  end
  if need > 0 then return nil end
  return math.floor(total * (world.ah.quoteFactor or 1))
end

-- The house's answer to a quote asked for.
local function answerQuote(itemID, quantity)
  after(0, function()
    local total = not world.ah.noQuote and commodityQuote(itemID, quantity)
    if not total then return stub.fire("COMMODITY_PRICE_UNAVAILABLE") end
    world.ah.quote = { itemID = itemID, quantity = quantity, total = total, at = stub.now }
    stub.fire("COMMODITY_PRICE_UPDATED", math.ceil(total / quantity), total)
  end)
end

-- Takes quantity units off a commodity's listings, cheapest first.
local function takeUnits(itemID, quantity)
  local list = world.ah.commodities[itemID] or {}
  table.sort(list, function(a, b) return a.unitPrice < b.unitPrice end)
  while quantity > 0 and list[1] do
    local take = math.min(quantity, list[1].quantity)
    list[1].quantity, quantity = list[1].quantity - take, quantity - take
    if list[1].quantity == 0 then table.remove(list, 1) end
  end
end

-- The house's answer to a confirmed quote.
local function answerConfirm(itemID, quantity)
  after(0, function()
    local q = world.ah.quote
    if world.ah.buyFail or not (q and q.itemID == itemID and q.quantity == quantity) then return stub.fire("COMMODITY_PURCHASE_FAILED") end
    takeUnits(itemID, quantity)
    table.insert(world.ah.bought, { fn = "ConfirmCommoditiesPurchase", id = itemID, quantity = quantity, total = q.total })
    world.ah.quote = nil
    stub.fire("COMMODITY_PURCHASE_SUCCEEDED")
    stub.fire("COMMODITY_PURCHASED", itemID, quantity)
    stub.fire("COMMODITY_SEARCH_RESULTS_UPDATED", itemID)
  end)
end

-- What each call that buys sends the house (their answers, above).
local BUYS = { PlaceBid = answerBid, StartCommoditiesPurchase = answerQuote, ConfirmCommoditiesPurchase = answerConfirm }

-- A call that buys is sent: the throttle is busy until the house has answered (on the next tick).
local function takeBuy(name, args)
  if world.ah.noAnswer then return end
  world.ah.ready = false
  stub.fire("AUCTION_HOUSE_THROTTLED_MESSAGE_SENT")
  BUYS[name](args[1], args[2])
  after(0, function()
    world.ah.ready = true
    stub.fire("AUCTION_HOUSE_THROTTLED_SYSTEM_READY")
  end)
end

-- A restricted call: logged with whether a click was running and the code path that made it;
-- a post answers world.ah.needsConfirm (true: the client wants the post confirmed), and one it
-- sends is taken by the house (takePost).
local function restricted(name)
  return function(...)
    local args = { ... }
    table.insert(world.ah.restricted, { fn = name, args = args, clicked = inClick(), path = debug.traceback("", 2) })
    if world.ah.buying and BUYS[name] then return takeBuy(name, args) end
    local posts = name == "PostItem" or name == "PostCommodity"
    if not (posts or name == "ConfirmPostItem" or name == "ConfirmPostCommodity") then return end
    if posts and world.ah.needsConfirm == true then return true end
    takePost(name, args)
    return false
  end
end

-- The house took the post world.ah.throttle held: the stack's units leave its slot (the slot
-- empties when none are left), and the auction is made, the bags change and the throttle is ready.
function world.finishPost(auctionID)
  local p = world.ah.posting
  local bag, slot = p and p.loc.bagID, p and p.loc.slotIndex
  local it = bag and (world.bags[bag] or {})[slot]
  if it then it.locked, it.count = nil, (it.count or 1) - p.quantity end
  if it and it.count < 1 then world.bags[bag][slot] = nil end
  world.ah.ready, world.ah.posting = true, nil
  stub.fire("AUCTION_HOUSE_AUCTION_CREATED", auctionID)
  stub.fire("BAG_UPDATE_DELAYED")
  stub.fire("AUCTION_HOUSE_THROTTLED_SYSTEM_READY")
end

-- ItemLocation (Blizzard_ObjectAPI/Mainline/ItemLocation.lua): a bag and slot in world.bags.
ItemLocation = {}
local itemLocationMixin = {}
-- Its bag and slot, whether it names one, forgetting it, and whether an item is there.
function itemLocationMixin:GetBagAndSlot() return self.bagID, self.slotIndex end
function itemLocationMixin:IsBagAndSlot() return self.bagID ~= nil and self.slotIndex ~= nil end
function itemLocationMixin:Clear() self.bagID, self.slotIndex = nil, nil end
function itemLocationMixin:IsValid() return C_Item.DoesItemExist(self) end
-- The location of a bag slot.
function ItemLocation:CreateFromBagAndSlot(bag, slot)
  return setmetatable({ bagID = bag, slotIndex = slot }, { __index = itemLocationMixin })
end

-- The bag entry at a location, or nil.
local function itemAtLocation(loc)
  local bag, slot = loc and loc.bagID, loc and loc.slotIndex
  return bag and (world.bags[bag] or {})[slot] or nil
end
-- The bag entry at a location, for C_Item's calls that read one: the client refuses a location with no item there
-- (an emptied slot, a stack the auction house just took) with its usage error, which only DoesItemExist and IsValid
-- answer without.
local function itemThere(loc, usage)
  local it = itemAtLocation(loc)
  if not it then error("bad argument #1 to '?' (Usage: " .. usage .. ")", 3) end
  return it
end
-- Whether a location's slot is outside the size of a bag the client has: the one shape seen refused in the game.
local function pastItsBag(loc)
  local size = world.bagSizes[loc and loc.bagID]
  local slot = loc and loc.slotIndex
  return size ~= nil and type(slot) == "number" and (slot < 1 or slot > size)
end
-- C_Item's location calls: whether an item is there, its ID, stack size and icon. The client answers an empty slot
-- with false, but a slot outside its bag (a bag-bar button's inventory slot ID taken as the bag slot) with its
-- usage error, as Best use's tooltip line met in the game (December 2026).
function C_Item.DoesItemExist(loc)
  if pastItsBag(loc) then error("bad argument #1 to '?' (Usage: local itemExists = C_Item.DoesItemExist(emptiableItemLocation))", 2) end
  return itemAtLocation(loc) ~= nil
end
-- Whether the item at a location is bound to you (ItemDocumentation.lua's IsBound): the bag entry's bound field.
function C_Item.IsBound(loc) return itemThere(loc, "local isBound = C_Item.IsBound(itemLocation)").bound == true end
function C_Item.GetItemID(loc) return itemThere(loc, "local itemID = C_Item.GetItemID(itemLocation)").itemID end
function C_Item.GetStackCount(loc) return itemThere(loc, "local stackCount = C_Item.GetStackCount(itemLocation)").count or 1 end
function C_Item.GetItemIcon(loc) return (world.items[itemThere(loc, "local icon = C_Item.GetItemIcon(itemLocation)").itemID] or {}).icon end
-- An item's icon by its ID, wherever the item is (nil for one the client doesn't know).
function C_Item.GetItemIconByID(key) local _, item = itemOf(key) return item and item.icon end

C_Cursor = {
  -- The item on the cursor when it was picked up from a bag slot (world.cursor = { type = "item", id, bag, slot }).
  GetCursorItem = function()
    local c = world.cursor
    if c and c.type == "item" and c.bag then return ItemLocation:CreateFromBagAndSlot(c.bag, c.slot) end
  end,
}

-- An item key, as MakeItemKey and GetItemKeyFromItem give one.
local function itemKey(id, level, suffix)
  return { itemID = id, itemLevel = level or 0, itemSuffix = suffix or 0, battlePetSpeciesID = 0 }
end

-- What the house knows about an item key: nil for an item the client hasn't loaded yet.
local function itemKeyInfo(key)
  local item = world.items[key.itemID]
  if not item or item.pending then return nil end
  return { itemID = key.itemID, battlePetSpeciesID = 0, itemName = item.name, quality = item.quality or 1,
    iconFileID = item.icon, isPet = false, isCommodity = item.commodity == true, isEquipment = item.equipment == true }
end

-- An item location's Enum.ItemCommodityStatus: unknown (no item there, or one the client doesn't know), item or commodity.
local function commodityStatus(loc)
  local it = itemAtLocation(loc)
  local item = it and world.items[it.itemID]
  if not item or item.unknownStatus then return Enum.ItemCommodityStatus.Unknown end
  return item.commodity and Enum.ItemCommodityStatus.Commodity or Enum.ItemCommodityStatus.Item
end

-- GetReplicateItemInfo's 18 returns, by name, in order.
local REPLICATE = { "name", "texture", "count", "qualityID", "usable", "level", "levelType", "minBid", "minIncrement",
  "buyoutPrice", "bidAmount", "highBidder", "bidderFullName", "owner", "ownerFullName", "saleStatus", "itemID", "hasAllInfo" }

-- Replicate list row `index` (0-based, as the client's) as GetReplicateItemInfo's 18 returns; every read is counted.
local function replicateInfo(index)
  world.ah.reads = world.ah.reads + 1
  local row = world.ah.replicate[index + 1]
  if not row then return nil end
  local out = {}
  for i, field in ipairs(REPLICATE) do out[i] = row[field] end
  return unpack(out, 1, #REPLICATE)
end

-- Replicate list row `index`'s item link: the row's `link`, else one built from its itemID (nil
-- past the list); every read is counted apart (world.ah.linkReads).
local function replicateLink(index)
  world.ah.linkReads = world.ah.linkReads + 1
  local row = world.ah.replicate[index + 1]
  if not row then return nil end
  return row.link or (select(2, C_Item.GetItemInfo(row.itemID)))
end

C_AuctionHouse = {
  -- Queries, recorded; the test answers by firing the result event.
  SearchForItemKeys = query("SearchForItemKeys"),
  SendSearchQuery = query("SendSearchQuery"), SendSellSearchQuery = query("SendSellSearchQuery"),
  QueryOwnedAuctions = query("QueryOwnedAuctions"), ReplicateItems = query("ReplicateItems"),
  CloseAuctionHouse = query("CloseAuctionHouse"),
  -- Stops a multisell: nothing more is made (the harness's model of it, above).
  CancelSell = function() table.insert(world.ah.queries, { fn = "CancelSell", args = {} }) if world.ah.multi then endMultisell() end end,
  RequestMoreCommoditySearchResults = query("RequestMoreCommoditySearchResults"), RequestMoreItemSearchResults = query("RequestMoreItemSearchResults"),
  -- Restricted to a hardware event: logged with the code path.
  PostItem = restricted("PostItem"), PostCommodity = restricted("PostCommodity"),
  ConfirmPostItem = restricted("ConfirmPostItem"), ConfirmPostCommodity = restricted("ConfirmPostCommodity"),
  CancelAuction = restricted("CancelAuction"), PlaceBid = restricted("PlaceBid"),
  StartCommoditiesPurchase = restricted("StartCommoditiesPurchase"),
  ConfirmCommoditiesPurchase = restricted("ConfirmCommoditiesPurchase"),
  CancelCommoditiesPurchase = query("CancelCommoditiesPurchase"),
  GetReplicateItemInfo = replicateInfo,
  GetReplicateItemLink = replicateLink,
}

-- The seconds left on the quote the house holds, 0 with none (the purchase model, above).
function C_AuctionHouse.GetQuoteDurationRemaining()
  local q = world.ah.quote
  if not q then return 0 end
  return math.max(0, (world.ah.quoteLife or 30) - (stub.now - q.at))
end

-- Browse results, as the client has them. world.ah.browse is what is in (a new table at each change: the client
-- hands out a copy). world.ah.browseAll, when a test sets it to the house's whole answer ({ BrowseResultInfo, ... }),
-- turns on the paging model (B0, from Blizzard_AuctionHouseBrowseResultsFrame.lua; the page size is UNVERIFIED until
-- the in-game dump 11 says how many rows a page gives): SendBrowseQuery is answered on the next timer tick with the
-- first world.ah.pageSize (default 500) rows and AUCTION_HOUSE_BROWSE_RESULTS_UPDATED; RequestMoreBrowseResults with
-- rows still to come is answered on the next tick with the next page and AUCTION_HOUSE_BROWSE_RESULTS_ADDED (the added
-- rows), one request at a time (a request while one is out is ignored); HasFullBrowseResults is true once every row
-- is in. Without browseAll the queries are only recorded and world.ah.browseFull says whether all is in, as before.
function C_AuctionHouse.GetBrowseResults() return world.ah.browse end

-- Whether every browse row is in: all of the house's answer when the paging model is on, else what the test says.
function C_AuctionHouse.HasFullBrowseResults()
  if world.ah.browseAll then return #world.ah.browse >= #world.ah.browseAll end
  return world.ah.browseFull ~= false
end

-- Rows a to b of a list, as a new list.
local function slice(list, a, b)
  local out = {}
  for i = a, math.min(b, #list) do out[#out + 1] = list[i] end
  return out
end

-- The first page of the house's answer, on the next tick, with AUCTION_HOUSE_BROWSE_RESULTS_UPDATED.
local function answerFirstPage()
  after(0, function()
    world.ah.browse = slice(world.ah.browseAll, 1, world.ah.pageSize or 500)
    stub.fire("AUCTION_HOUSE_BROWSE_RESULTS_UPDATED")
  end)
end

-- The next page of the house's answer, on the next tick, with AUCTION_HOUSE_BROWSE_RESULTS_ADDED and the rows added.
local function answerNextPage()
  after(0, function()
    local from = #world.ah.browse
    local added = slice(world.ah.browseAll, from + 1, from + (world.ah.pageSize or 500))
    world.ah.browse = slice(world.ah.browseAll, 1, from + #added)
    world.ah.browseMore = nil
    stub.fire("AUCTION_HOUSE_BROWSE_RESULTS_ADDED", added)
  end)
end

-- The browse query, recorded; with the paging model on, answered with the first page.
function C_AuctionHouse.SendBrowseQuery(...)
  table.insert(world.ah.queries, { fn = "SendBrowseQuery", args = { ... } })
  if not world.ah.browseAll then return end
  world.ah.browseMore = nil
  answerFirstPage()
end

-- The request for more browse rows, recorded; with the paging model on and rows to come, answered with the next page
-- (nothing while an earlier request is out).
function C_AuctionHouse.RequestMoreBrowseResults(...)
  table.insert(world.ah.queries, { fn = "RequestMoreBrowseResults", args = { ... } })
  if not world.ah.browseAll or world.ah.browseMore or C_AuctionHouse.HasFullBrowseResults() then return end
  world.ah.browseMore = true
  answerNextPage()
end

-- Item keys, and what the house knows about one. The level an item key needs to be used (world.items[id].reqLevel;
-- nothing for an item the test gave none), as GetItemKeyRequiredLevel gives it in both clients.
function C_AuctionHouse.MakeItemKey(id, level, suffix) return itemKey(id, level, suffix) end
function C_AuctionHouse.GetItemKeyRequiredLevel(key) return (world.items[key.itemID] or {}).reqLevel end
function C_AuctionHouse.GetItemKeyInfo(key) return itemKeyInfo(key) end
-- Item search results for an item key (by its itemID), and commodity results for an itemID.
function C_AuctionHouse.GetNumItemSearchResults(key) return #(world.ah.items[key.itemID] or {}) end
function C_AuctionHouse.GetItemSearchResultInfo(key, i) return (world.ah.items[key.itemID] or {})[i] end
function C_AuctionHouse.GetNumCommoditySearchResults(id) return #(world.ah.commodities[id] or {}) end
function C_AuctionHouse.GetCommoditySearchResultInfo(id, i) return (world.ah.commodities[id] or {})[i] end
-- Whether every result of a search is in: world.ah.more[itemID] = true (another page of that item's
-- results) or world.ah.searchFull = false (more for any search) says there's more to ask for.
function C_AuctionHouse.HasFullCommoditySearchResults(id) return world.ah.more[id] ~= true and world.ah.searchFull ~= false end
function C_AuctionHouse.HasFullItemSearchResults(key) return world.ah.more[key and key.itemID] ~= true and world.ah.searchFull ~= false end
-- The replicate list's size, and your auctions.
function C_AuctionHouse.GetNumReplicateItems() return #world.ah.replicate end
function C_AuctionHouse.GetOwnedAuctions() return world.ah.owned end
function C_AuctionHouse.GetNumOwnedAuctions() return #world.ah.owned end
-- Selling: whether the house takes an item, commodity or item, its key, how many can go up (every one of
-- the item in the bags, as the game's sell frame's Max offers), and the deposit.
function C_AuctionHouse.IsSellItemValid(loc) local it = itemAtLocation(loc) return it ~= nil and it.noAuction ~= true and (world.items[it.itemID] or {}).noAuction ~= true end
function C_AuctionHouse.GetItemCommodityStatus(loc) return commodityStatus(loc) end
function C_AuctionHouse.GetItemKeyFromItem(loc) local id = C_Item.GetItemID(loc) local item = world.items[id] or {} return itemKey(id, item.level, item.suffix) end
function C_AuctionHouse.GetAvailablePostCount(loc) local id = C_Item.GetItemID(loc) return id and C_Item.GetItemCount(id) or 0 end
function C_AuctionHouse.CalculateItemDeposit(_, duration, quantity) return world.ah.deposit * duration * quantity end
function C_AuctionHouse.CalculateCommodityDeposit(_, duration, quantity) return world.ah.deposit * duration * quantity end
-- The message throttle, copper prices, and cancelling one of your auctions.
function C_AuctionHouse.IsThrottledMessageSystemReady() return world.ah.ready ~= false end
function C_AuctionHouse.SupportsCopperValues() return world.ah.copper ~= false end
function C_AuctionHouse.CanCancelAuction(id) return world.ah.noCancel[id] ~= true end
function C_AuctionHouse.GetCancelCost() return world.ah.cancelCost end

-- Every auction house event (the documentation's LiteralNames).
world.AH_EVENTS = {
  "AUCTION_CANCELED", "AUCTION_HOUSE_AUCTION_CREATED", "AUCTION_HOUSE_AUCTIONS_EXPIRED", "AUCTION_HOUSE_BROWSE_FAILURE",
  "AUCTION_HOUSE_BROWSE_RESULTS_ADDED", "AUCTION_HOUSE_BROWSE_RESULTS_UPDATED", "AUCTION_HOUSE_CLOSED", "AUCTION_HOUSE_DISABLED",
  "AUCTION_HOUSE_FAVORITES_UPDATED", "AUCTION_HOUSE_ITEM_DELIVERY_DELAY_UPDATE", "AUCTION_HOUSE_NEW_BID_RECEIVED",
  "AUCTION_HOUSE_NEW_RESULTS_RECEIVED", "AUCTION_HOUSE_POST_ERROR", "AUCTION_HOUSE_POST_WARNING", "AUCTION_HOUSE_PURCHASE_COMPLETED",
  "AUCTION_HOUSE_SCRIPT_DEPRECATED", "AUCTION_HOUSE_SHOW", "AUCTION_HOUSE_SHOW_COMMODITY_WON_NOTIFICATION", "AUCTION_HOUSE_SHOW_ERROR",
  "AUCTION_HOUSE_SHOW_FORMATTED_NOTIFICATION", "AUCTION_HOUSE_SHOW_NOTIFICATION", "AUCTION_HOUSE_THROTTLED_MESSAGE_DROPPED",
  "AUCTION_HOUSE_THROTTLED_MESSAGE_QUEUED", "AUCTION_HOUSE_THROTTLED_MESSAGE_RESPONSE_RECEIVED", "AUCTION_HOUSE_THROTTLED_MESSAGE_SENT",
  "AUCTION_HOUSE_THROTTLED_SYSTEM_READY", "AUCTION_MULTISELL_FAILURE", "AUCTION_MULTISELL_START", "AUCTION_MULTISELL_UPDATE",
  "BID_ADDED", "BIDS_UPDATED", "COMMODITY_PRICE_UNAVAILABLE", "COMMODITY_PRICE_UPDATED", "COMMODITY_PURCHASE_FAILED",
  "COMMODITY_PURCHASE_SUCCEEDED", "COMMODITY_PURCHASED", "COMMODITY_SEARCH_RESULTS_ADDED", "COMMODITY_SEARCH_RESULTS_RECEIVED",
  "COMMODITY_SEARCH_RESULTS_UPDATED", "EXTRA_BROWSE_INFO_RECEIVED", "ITEM_KEY_ITEM_INFO_RECEIVED", "ITEM_PURCHASED",
  "ITEM_SEARCH_RESULTS_ADDED", "ITEM_SEARCH_RESULTS_UPDATED", "OWNED_AUCTION_BIDDER_INFO_RECEIVED", "OWNED_AUCTIONS_UPDATED",
  "REPLICATE_ITEM_LIST_UPDATE",
}
-- The events whose payload is an item key (the rest get an ID: an itemID or an auction's).
local KEY_EVENTS = { AUCTION_HOUSE_NEW_RESULTS_RECEIVED = true, ITEM_SEARCH_RESULTS_ADDED = true, ITEM_SEARCH_RESULTS_UPDATED = true }

-- Fires every auction house event once, with `key` (an item key) or `id` as its payload.
function world.fireAuctionEvents(key, id)
  for _, event in ipairs(world.AH_EVENTS) do stub.fire(event, KEY_EVENTS[event] and key or id) end
end

-- TEST-ONLY shapes of the game's PanelTemplates tab calls (Blizzard_SharedXML PanelTemplates.lua):
-- the tab count and the selected tab are kept on the window. How many tabs the window has.
function PanelTemplates_SetNumTabs(frame, n) frame.numTabs = n end
-- The selected tab, by number, and each tab's state as PanelTemplates_UpdateTabs leaves it: the selected one disabled
-- (PanelTemplates_SelectTab), the others enabled (PanelTemplates_DeselectTab), one the game greyed out (isDisabled) disabled.
function PanelTemplates_SetTab(frame, id)
  frame.selectedTab = id
  for i, tab in ipairs(frame.Tabs or {}) do tab:SetEnabled(i ~= id and not tab.isDisabled) end
end
-- The selected tab's number.
function PanelTemplates_GetSelectedTab(frame) return frame.selectedTab end
-- A tab sized to its text (the text's width plus the padding, at least the minimum), as the game does.
-- Text is measured at the harness's 6 px a character.
function PanelTemplates_TabResize(tab, padding, absoluteSize, minWidth)
  local w = absoluteSize or (#(tab:GetText() or "") * 6 + (padding or 0))
  tab:SetWidth(math.max(minWidth or 0, w))
end
-- The window's display modes (Blizzard_AuctionHouseFrame.lua, AuctionHouseFrameDisplayMode): each lists, by key on the
-- window, the frames the mode shows; SetDisplayMode hides every other page frame.
AuctionHouseFrameDisplayMode = {
  Buy = { "CategoriesList", "SearchBar", "BrowseResultsFrame" },
  WoWTokenBuy = { "CategoriesList", "SearchBar", "WoWTokenResults" },
  CommoditiesBuy = { "CategoriesList", "SearchBar", "CommoditiesBuyFrame" },
  ItemBuy = { "CategoriesList", "SearchBar", "ItemBuyFrame" },
  CommoditiesSell = { "CommoditiesSellFrame", "CommoditiesSellList" },
  ItemSell = { "ItemSellFrame", "ItemSellList" },
  WoWTokenSell = { "WoWTokenSellFrame" },
  Auctions = { "AuctionsFrame" },
}

-- The tab template's OnClick (AuctionHouseFrameDisplayModeTabMixin): the window's display mode set
-- to the tab's.
local function displayModeClick(self)
  local w = self:GetParent()
  if w and w.SetDisplayMode then w:SetDisplayMode(self.displayMode) end
end

local rawCreateFrame = CreateFrame
-- CreateFrame with the tab template gives the button the template's OnClick and size, and puts it
-- in its parent's Tabs (PanelTabButtonTemplate's parentArray), as the game's XML does for the
-- window's own tabs and an addon's alike.
function CreateFrame(kind, name, parent, template, ...)
  local w = rawCreateFrame(kind, name, parent, template, ...)
  if template == "AuctionHouseFrameDisplayModeTabTemplate" then
    w:SetSize(80, 32)
    w:SetScript("OnClick", displayModeClick)
    parent.Tabs = parent.Tabs or {}
    table.insert(parent.Tabs, w)
  end
  return w
end

-- One of the window's tabs, after the last: its text and display mode (the template puts it in Tabs).
local function auctionTab(f, text, mode)
  local last = f.Tabs[#f.Tabs]
  local tab = CreateFrame("Button", "AuctionHouseFrame" .. text .. "Tab", f, "AuctionHouseFrameDisplayModeTabTemplate")
  tab:SetText(text)
  tab.displayMode = mode
  if last then tab:SetPoint("LEFT", last, "RIGHT", -15, 0) else tab:SetPoint("BOTTOMLEFT", f, "BOTTOMLEFT", 20, -28) end
  f.tabsForDisplayMode[mode] = #f.Tabs
end

-- The window's title, as PortraitFrameTemplate keeps it (TitleContainer.TitleText), and the game's
-- UpdateTitle: Buy, Sell or Auctions for tabs 1-3, the Buy title for any other tab.
local function auctionTitle(f)
  f.TitleContainer = { TitleText = f:CreateFontString(nil, "OVERLAY", "GameFontNormal") }
  -- The title text.
  function f:SetTitle(text) self.TitleContainer.TitleText:SetText(text) end
  -- The title for the selected tab.
  function f:UpdateTitle()
    local tab = PanelTemplates_GetSelectedTab(self)
    self:SetTitle(tab == 2 and "Sell" or tab == 3 and "Auctions" or "Browse Auctions")
  end
end

-- The mode the game shows for one asked for (Blizzard_AuctionHouseFrame.lua SetDisplayMode): a sell mode becomes the page
-- of the item put up for sale, if there is one (item, commodity or token); Buy becomes the token page while the token
-- category is picked.
local function auctionModeFor(f, mode)
  local modes = AuctionHouseFrameDisplayMode
  if mode == modes.ItemSell or mode == modes.CommoditiesSell or mode == modes.WoWTokenSell then
    if f.ItemSellFrame:GetItem() then return modes.ItemSell end
    if f.CommoditiesSellFrame:GetItem() then return modes.CommoditiesSell end
    if f.WoWTokenSellFrame:GetItem() then return modes.WoWTokenSell end
  elseif mode == modes.Buy and f.CategoriesList:IsWoWTokenCategorySelected() then
    return modes.WoWTokenBuy
  end
  return mode
end

-- Shows the frames of the mode and hides every other page frame, by key: a frame named by any mode is hidden unless
-- the mode names it (the game's subframesToUpdate).
local function auctionShowPages(f, mode)
  local named = {}
  for _, list in pairs(AuctionHouseFrameDisplayMode) do
    for _, key in ipairs(list) do named[key] = named[key] or list == mode end
  end
  for key, shown in pairs(named) do if not shown then f[key]:Hide() end end
  for _, key in ipairs(mode) do f[key]:Show() end
end

-- The game's SetDisplayMode: the mode asked for becomes the one auctionModeFor says, the same one again returns early,
-- the pages show and hide, its tab is selected and the title updated (a mode with no tab changes neither), and the
-- buy dialog and the question boxes the modes close are closed (the dialog is the one the model has).
local function auctionDisplayMode(f)
  -- The display mode.
  function f:SetDisplayMode(asked)
    local mode = auctionModeFor(self, asked)
    if self.displayMode == mode then return end
    self.displayMode = mode
    auctionShowPages(self, mode)
    local tab = self.tabsForDisplayMode[mode]
    if tab then PanelTemplates_SetTab(self, tab) self:UpdateTitle() end
    self.BuyDialog:Hide()
  end
  -- The mode the window shows.
  function f:GetDisplayMode() return self.displayMode end
end

-- The window's tab row and display modes, as the game's OnLoad sets them up: the title, three tabs,
-- the lookup from a mode to its tab (the Sell tab also answers for the commodity and token sell modes, the Buy tab for
-- the token page) and the tab count.
local function auctionTabs(f)
  local modes = AuctionHouseFrameDisplayMode
  f.Tabs, f.tabsForDisplayMode = {}, {}
  auctionTitle(f)
  auctionDisplayMode(f)
  auctionTab(f, "Buy", modes.Buy)
  auctionTab(f, "Sell", modes.ItemSell)
  auctionTab(f, "Auctions", modes.Auctions)
  f.tabsForDisplayMode[modes.CommoditiesSell], f.tabsForDisplayMode[modes.WoWTokenSell] = 2, 2
  f.tabsForDisplayMode[modes.WoWTokenBuy] = 1
  PanelTemplates_SetNumTabs(f, #f.Tabs)
end

-- Copies a table's functions onto a frame (the game's CreateFromMixins and Mixin, for the page frames the model makes).
local function mixInto(frame, mixin)
  for name, fn in pairs(mixin) do frame[name] = fn end
  return frame
end

-- A page of the window by its key: a hidden frame under it, as the XML makes each (hidden="true"), with the mixin's methods.
local function auctionPage(f, key, mixin)
  f[key] = mixInto(stub.newWidget("Frame", nil, f), mixin or {})
  f[key]:Hide()
  return f[key]
end

-- A page that takes the mouse over the window's content area (4 in from its sides, 30 below its top and above its bottom: the
-- room the game's window leaves for its title and money line), as its lists and buttons do between them. The real pages are
-- smaller and hold many frames; the model has this one, so a test can ask which frame a click at a point lands on
-- (world.frameAt). The search bar and the category list keep no size of their own: the window's skin reads their place.
local function auctionPageArea(f, key, mixin)
  local page = auctionPage(f, key, mixin)
  page:SetPoint("TOPLEFT", f, "TOPLEFT", 4, -30)
  page:SetPoint("BOTTOMRIGHT", f, "BOTTOMRIGHT", -4, 30)
  page:EnableMouse(true)
  return page
end

-- A sell page's item (Blizzard_AuctionHouseSellFrame.lua SetItem and GetItem): the location put up for sale.
local sellPageMixin = {}

-- Keeps the location only if the house takes it (false and nothing kept otherwise); nil clears it.
function sellPageMixin:SetItem(loc)
  if loc ~= nil and not C_AuctionHouse.IsSellItemValid(loc) then return false end
  self.itemLocation = loc
  return true
end

-- The location put up for sale, or nil.
function sellPageMixin:GetItem() return self.itemLocation end

-- A list that shows an item's listings beside a sell page (Blizzard_AuctionHouseCommoditiesList.lua SetItemID).
local sellListMixin = {}

-- The item the list shows the listings of, or nil.
function sellListMixin:SetItemID(id) self.itemID = id end

-- The sell pages and the list beside each: SetItem and GetItem on the three sell frames, SetItemID on the two lists.
local function auctionSellPages(f)
  for _, key in ipairs({ "ItemSellFrame", "CommoditiesSellFrame", "WoWTokenSellFrame" }) do auctionPageArea(f, key, sellPageMixin) end
  for _, key in ipairs({ "ItemSellList", "CommoditiesSellList" }) do auctionPageArea(f, key, sellListMixin) end
end

-- The Buy page's list (Blizzard_AuctionHouseBrowseResultsFrame.lua): a copy of what GetBrowseResults gave on an
-- AUCTION_HOUSE_BROWSE_RESULTS_UPDATED, with the rows an ADDED brought appended. The client's own list registers its
-- events in OnLoad, so it follows them whether it shows or not.
local browsePageMixin = {}

-- Takes an update (the rows the client holds) or an addition (the payload's rows, a table; the firehose of
-- world.fireAuctionEvents sends an ID, which adds none).
function browsePageMixin:OnEvent(event, added)
  if event ~= "AUCTION_HOUSE_BROWSE_RESULTS_ADDED" then self.browseResults = { unpack(C_AuctionHouse.GetBrowseResults()) } return end
  for _, row in ipairs(type(added) == "table" and added or {}) do table.insert(self.browseResults, row) end
end

-- How many rows the list has.
function browsePageMixin:GetNumBrowseResults() return #self.browseResults end

-- The window's OnHide: the list forgets its rows.
function browsePageMixin:Reset() self.browseResults = {} end

-- The list's refresh callback, with the last row drawn: with rows still to come and fewer than 30 rows (the game's
-- BROWSE_SCROLL_OFFSET_REFRESH_THRESHOLD) between it and the last row held, it asks for more. The name is the model's own.
function browsePageMixin:Scrolled(lastDisplayEntry)
  if C_AuctionHouse.HasFullBrowseResults() or #self.browseResults - lastDisplayEntry >= 30 then return end
  C_AuctionHouse.RequestMoreBrowseResults()
end

-- The Buy page's list, following the browse events from the start, with a favorite star (a list row's
-- AuctionHouseFavoriteButtonBaseTemplate, Blizzard_AuctionHouseSharedTemplates.xml, which is frameStrata HIGH: above every
-- frame of the window's own strata) in its corner.
local function auctionBrowsePage(f)
  local page = auctionPageArea(f, "BrowseResultsFrame", browsePageMixin)
  page.FavoriteButton = stub.newWidget("Button", nil, page)
  page.FavoriteButton:SetSize(16, 16)
  page.FavoriteButton:SetPoint("TOPLEFT", page, "TOPLEFT", 10, -10)
  page.FavoriteButton:SetFrameStrata("HIGH")
  page.browseResults = {}
  page:RegisterEvent("AUCTION_HOUSE_BROWSE_RESULTS_UPDATED")
  page:RegisterEvent("AUCTION_HOUSE_BROWSE_RESULTS_ADDED")
  page:SetScript("OnEvent", page.OnEvent)
end

-- The item listing page (Blizzard_AuctionHouseItemBuyFrame.lua SetItemKey): what it was opened for. The listing query it
-- leads to goes out from the game's list refresh, which the model leaves out: a test sends or answers it itself.
local itemBuyMixin = {}

-- The item key the page lists.
function itemBuyMixin:SetItemKey(key) self.itemKey = key end

-- The commodity listing page (...CommoditiesBuyFrame.lua SetItemIDAndPrice).
local commodityBuyMixin = {}

-- The item and its lowest price the page lists.
function commodityBuyMixin:SetItemIDAndPrice(id, price) self.itemID, self.price = id, price end

-- The category list's token test (Blizzard_AuctionHouseCategoriesList.lua): the token category is never picked unless a
-- test sets world.ah.tokenCategory.
local categoriesMixin = {}

-- Whether the token category is picked.
function categoriesMixin.IsWoWTokenCategorySelected() return world.ah.tokenCategory == true end

-- The search bar and the category list every client's window has (Blizzard_AuctionHouseFrame.xml), and the function the
-- list sets each category row up with (Blizzard_AuctionHouseCategoriesList.lua); a test's own wins.
local function auctionSearchPages(f)
  auctionPage(f, "SearchBar")
  auctionPage(f, "CategoriesList", categoriesMixin)
  AuctionHouseFilterButton_SetUp = AuctionHouseFilterButton_SetUp or function() end
end

-- The window's other pages: the listing pages, the token page and the player's auctions, and the buy dialog.
local function auctionOtherPages(f)
  auctionPageArea(f, "ItemBuyFrame", itemBuyMixin)
  auctionPageArea(f, "CommoditiesBuyFrame", commodityBuyMixin)
  for _, key in ipairs({ "WoWTokenResults", "AuctionsFrame" }) do auctionPageArea(f, key) end
  auctionPage(f, "BuyDialog")
end

-- All of the window's pages, hidden, each under the window by its key.
local function auctionPages(f)
  auctionSearchPages(f)
  auctionBrowsePage(f)
  auctionSellPages(f)
  auctionOtherPages(f)
end

-- The window's methods a click calls: SetPostItem, ClearPostItem, SelectBrowseResult and SendBrowseQuery.
local windowMixin = {}

-- Whether the game would take the item at a location for sale now: it is there, the house takes it, no multisell shows,
-- and its item data has loaded (commodity status is not Unknown). Returns the status, or nil.
local function postableStatus(loc)
  local progress = AuctionHouseMultisellProgressFrame
  if not loc:IsValid() or not C_AuctionHouse.IsSellItemValid(loc) or (progress and progress:IsShown()) then return nil end
  local status = C_AuctionHouse.GetItemCommodityStatus(loc)
  return status ~= Enum.ItemCommodityStatus.Unknown and status or nil
end

-- The window's SetPostItem (Blizzard_AuctionHouseFrame.lua): the item a bag click (or the game's sell frame) puts up for
-- sale. world.ah.postItem keeps the location it was given, whatever the game does with it. The game ignores one it
-- would not take (postableStatus); else it clears the old item and shows the commodity or the item sell page with the
-- item put on it. (Auctionable WoW tokens are not modelled.)
function windowMixin:SetPostItem(loc)
  world.ah.postItem = loc
  local status = postableStatus(loc)
  if not status then return end
  self:ClearPostItem()
  local modes, commodity = AuctionHouseFrameDisplayMode, status == Enum.ItemCommodityStatus.Commodity
  self:SetDisplayMode(commodity and modes.CommoditiesSell or modes.ItemSell)
  if commodity then self.CommoditiesSellList:SetItemID(C_Item.GetItemID(loc)) end
  self[commodity and "CommoditiesSellFrame" or "ItemSellFrame"]:SetItem(loc)
end

-- Takes the item off every sell page.
function windowMixin:ClearPostItem()
  for _, key in ipairs({ "WoWTokenSellFrame", "CommoditiesSellFrame", "ItemSellFrame" }) do self[key]:SetItem(nil) end
  self.CommoditiesSellList:SetItemID(nil)
end

-- A row of the Buy list picked (SelectBrowseResult): the commodity or item listing page opens for its item key.
function windowMixin:SelectBrowseResult(row)
  local modes, key = AuctionHouseFrameDisplayMode, row.itemKey
  if C_AuctionHouse.GetItemKeyInfo(key).isCommodity then
    self.CommoditiesBuyFrame:SetItemIDAndPrice(key.itemID, row.minPrice)
    return self:SetDisplayMode(modes.CommoditiesBuy)
  end
  self.ItemBuyFrame:SetItemKey(key)
  self:SetDisplayMode(modes.ItemBuy)
end

-- The player's Search press (SendBrowseQuery): the browse query goes out, the list clears and the Buy page shows.
function windowMixin:SendBrowseQuery(searchString, minLevel, maxLevel, filters)
  C_AuctionHouse.SendBrowseQuery({ searchString = searchString, minLevel = minLevel, maxLevel = maxLevel, filters = filters or {} })
  self.BrowseResultsFrame:Reset()
  self:SetDisplayMode(AuctionHouseFrameDisplayMode.Buy)
end

-- The game's auction house window, made the first time the house opens (Blizzard_AuctionHouseUI loads on demand), 800 x
-- 538 at the center, with its tab row, its pages (hidden until a display mode shows them) and the methods a bag click, a
-- result row and the Search button call, as the game's. The page frames are plain frames with the methods above, not the
-- game's templates.
local function auctionHouseFrame()
  if AuctionHouseFrame then return AuctionHouseFrame end
  local f = stub.newWidget("Frame", "AuctionHouseFrame", UIParent)
  f:SetSize(800, 538)
  f:SetPoint("CENTER")
  f:EnableMouse(true)
  mixInto(f, windowMixin)
  auctionPages(f)
  auctionTabs(f)
  stub.fire("ADDON_LOADED", "Blizzard_AuctionHouseUI")
  return f
end

-- The player talks to an auctioneer: the window shows on its Buy page (the game's OnShow sets that
-- mode) and AUCTION_HOUSE_SHOW fires.
function world.openAuctionHouse()
  local f = auctionHouseFrame()
  f:Show()
  f:SetDisplayMode(AuctionHouseFrameDisplayMode.Buy)
  stub.fire("AUCTION_HOUSE_SHOW")
end

-- The auction house closes: AUCTION_HOUSE_CLOSED fires and the window hides. As the game's OnHide, the Buy list forgets
-- its rows and the item put up for sale is cleared (it also tells the house to close, which the model leaves to the close
-- that is already happening).
function world.closeAuctionHouse()
  stub.fire("AUCTION_HOUSE_CLOSED")
  if not AuctionHouseFrame then return end
  AuctionHouseFrame:Hide()
  AuctionHouseFrame.BrowseResultsFrame:Reset()
  AuctionHouseFrame:ClearPostItem()
end

-- A bag item clicked with the auction house open: the game hands its location to the window's SetPostItem.
function world.postFromBag(bag, slot)
  AuctionHouseFrame:SetPostItem(ItemLocation:CreateFromBagAndSlot(bag, slot))
end

-- The mailbox --------------------------------------------------------------------------------------
-- world.mail = { mail, ... }, the inbox in order: { sender, subject, money, cod (the pay-on-delivery amount, 0 if none), gm, daysLeft, itemCount,
-- deletes (true: the game deletes it when it runs out, as a sale or a returned mail, rather than sending it back),
-- firstItemQuantity, firstItemLink, slots (the attachment slots holding an item, as a set; slots 1 to itemCount
-- when unset), letter (true: a letter with text, kept once emptied), invoice = { type ("seller",
-- "seller_temp_invoice", "buyer"), itemName, playerName, bid, buyout, deposit, consignment, count } }, read by
-- the globals Blizzard_MailFrame/MailFrame.lua calls (GetInboxNumItems, GetInboxHeaderInfo, GetInboxInvoiceInfo, HasInboxItem,
-- InboxItemCanDelete); world.mailOnServer is how many the server holds when more than the inbox loaded;
-- world.openMailbox() fires MAIL_SHOW and MAIL_INBOX_UPDATE (MailInfoDocumentation.lua).
world.mail = {}

-- How many mails are in the inbox, and how many there are in all (on the server too).
function GetInboxNumItems() return #world.mail, world.mailOnServer or #world.mail end
-- Whether unread mail waits (the minimap's mail icon, MinimapMailFrame's HasNewMail): world.newMail.
function HasNewMail() return world.newMail == true end

-- Group loot rolls (Blizzard_GroupLootFrame's GroupLootFrame_OnShow calls GetLootRollItemLink(rollID)):
-- world.lootRolls[rollID] = { link }; a test fires START_LOOT_ROLL with the rollID.
world.lootRolls = {}
-- The item link of a loot roll (nil for one the world doesn't have).
function GetLootRollItemLink(rollID) return (world.lootRolls[rollID] or {}).link end

-- The trade window's reads, old globals the API docs don't list (on the forever branch Blizzard_UIPanels_Game/Mainline/
-- TradeFrame.lua calls the item ones, Blizzard_MoneyFrame/Shared/MoneyFrame.lua the two gold ones):
-- world.trade = { player = { [slot] = { id, count } }, target = { ... }, playerMoney, targetMoney }. A slot's link is
-- its item's (world.items); a test fires the TRADE_* events itself.
world.trade = { player = {}, target = {}, playerMoney = 0, targetMoney = 0 }
-- A trade slot's item link, or nil for an empty slot.
local function tradeLink(side, slot)
  local it = world.trade[side][slot]
  return it and select(2, C_Item.GetItemInfo(it.id)) or nil
end
-- A trade slot's info, the shared part: name, texture, numItems, quality (nothing for an empty slot).
local function tradeInfo(side, slot)
  local it = world.trade[side][slot]
  if not it then return nil end
  local name, _, quality, _, _, _, _, _, _, icon = C_Item.GetItemInfo(it.id)
  return name, icon, it.count or 1, quality
end
-- Your slot's item link.
function GetTradePlayerItemLink(slot) return tradeLink("player", slot) end
-- The other player's slot's item link.
function GetTradeTargetItemLink(slot) return tradeLink("target", slot) end
-- name, texture, numItems, quality, enchantment, canLoseTransmog, isBound, itemID (TradeFrame.lua's order).
function GetTradePlayerItemInfo(slot)
  local name, icon, count, quality = tradeInfo("player", slot)
  return name, icon, count, quality, nil, false, false, name and world.trade.player[slot].id
end
-- name, texture, numItems, quality, isUsable, enchantment, itemID (TradeFrame.lua's order).
function GetTradeTargetItemInfo(slot)
  local name, icon, count, quality = tradeInfo("target", slot)
  return name, icon, count, quality, true, nil, name and world.trade.target[slot].id
end
-- The copper you put in.
function GetPlayerTradeMoney() return world.trade.playerMoney end
-- The copper the other player put in.
function GetTargetTradeMoney() return world.trade.targetMoney end
-- Whether mail i is deleted when it runs out (MailFrame.lua: "Time until deleted"), rather than returned.
function InboxItemCanDelete(i) return (world.mail[i] or {}).deletes == true end
-- A mail's header: packageIcon, stationeryIcon, sender, subject, money, CODAmount, daysLeft, itemCount,
-- wasRead, wasReturned, textCreated, canReply, isGM, firstItemQuantity, firstItemLink (nothing for none).
function GetInboxHeaderInfo(i)
  local m = world.mail[i]
  if not m then return nil end
  return nil, nil, m.sender, m.subject, m.money or 0, m.cod or 0, m.daysLeft or 30, m.itemCount, false, false, false, true, m.gm == true, m.firstItemQuantity, m.firstItemLink
end
-- An invoice's invoiceType, itemName, playerName, bid, buyout, deposit, consignment, moneyDelay, etaHour,
-- etaMin, count, commerceAuction (nothing for a mail that isn't one).
function GetInboxInvoiceInfo(i)
  local v = (world.mail[i] or {}).invoice
  if not v then return nil end
  return v.type, v.itemName, v.playerName, v.bid, v.buyout, v.deposit, v.consignment, 0, 0, 0, v.count, false
end

-- The player opens the mailbox: MAIL_SHOW, then the inbox arrives (MAIL_INBOX_UPDATE).
function world.openMailbox()
  stub.fire("MAIL_SHOW")
  stub.fire("MAIL_INBOX_UPDATE")
end

-- A mail's attachment slots that hold an item, as a set: mail.slots when a test sets it, else slots 1 to
-- its itemCount. A slot keeps its number as the items before it leave (Blizzard_MailFrame/MailFrame.lua
-- walks slots 1 to ATTACHMENTS_MAX_RECEIVE with HasInboxItem).
local function mailSlots(m)
  if not m.slots then
    m.slots = {}
    for n = 1, m.itemCount or 0 do m.slots[n] = true end
  end
  return m.slots
end
-- Whether attachment slot n of mail i holds an item.
function HasInboxItem(i, n)
  local m = world.mail[i]
  return m ~= nil and mailSlots(m)[n] == true
end
-- Whether Send Mail attachment slot n holds an item: world.sendMailSlots = { [n] = true } when a test fills slots.
function HasSendMailItem(n) return world.sendMailSlots ~= nil and world.sendMailSlots[n] == true end
C_Mail = C_Mail or {}
-- Whether the server is still answering a mail command: world.mailPending (false by default).
function C_Mail.IsCommandPending() return world.mailPending == true end

-- After a take the server answers with the changed inbox: a mail left with no money and no items leaves it
-- (the mails after it move up a place) unless it is a letter with text (mail.letter), and MAIL_INBOX_UPDATE fires.
local function settleMail(i)
  local m = world.mail[i]
  if m and (m.money or 0) == 0 and (m.itemCount or 0) == 0 and not m.letter then table.remove(world.mail, i) end
  stub.fire("MAIL_INBOX_UPDATE")
end
-- world.taken = what TakeInboxMoney and TakeInboxItem were asked for: { "money", mail } or { "item", mail, attachment }.
world.taken = {}
-- Takes a mail's money: noted, the mail's money goes to 0, and the inbox settles.
function TakeInboxMoney(i)
  table.insert(world.taken, { "money", i })
  if world.mail[i] then world.mail[i].money = 0 end
  settleMail(i)
end
-- Takes attachment n of mail i: noted; the slot empties (its item count drops, and the first item's link goes
-- with the last item), and the inbox settles. An empty slot takes nothing.
function TakeInboxItem(i, n)
  table.insert(world.taken, { "item", i, n })
  local m = world.mail[i]
  if not (m and mailSlots(m)[n]) then return end
  m.slots[n], m.itemCount = nil, m.itemCount - 1
  if m.itemCount == 0 then m.firstItemLink, m.firstItemQuantity = nil, nil end
  settleMail(i)
end

-- The mail window (MailFrame, with the Send Mail tab's SendMailFrame and its name box), made on the
-- first call; world.openMailWindow() shows it with the mailbox, world.showSendMail() the Send Mail tab,
-- world.closeMailWindow() fires MAIL_CLOSED and hides it (Blizzard_MailFrame/MailFrame.lua).
local function mailWindow()
  if MailFrame then return end
  local f = stub.newWidget("Frame", "MailFrame", UIParent)
  f:SetSize(384, 512)
  f:SetPoint("TOPLEFT", 16, -116)
  local send = stub.newWidget("Frame", "SendMailFrame", f)
  send:SetAllPoints()
  send:Hide()
  stub.newWidget("EditBox", "SendMailNameEditBox", send)
end
-- The mail window shows with the mailbox.
function world.openMailWindow()
  mailWindow()
  MailFrame:Show()
  world.openMailbox()
end
-- The Send Mail tab opens.
function world.showSendMail() mailWindow() SendMailFrame:Show() end
-- The mail window closes.
function world.closeMailWindow()
  stub.fire("MAIL_CLOSED")
  if MailFrame then MailFrame:Hide() end
end

-- Professions -------------------------------------------------------------------------------------
-- world.professions = { { name, skillLine, profession (an Enum.Profession), rank, maxRank }, ... }:
-- your two primary professions, as GetProfessions gives them (prof1, prof2; first aid, fishing and
-- cooking aren't modelled), with GetProfessionInfo's returns and C_TradeSkillUI's ProfessionInfo for a
-- skill line, as Blizzard_ProfessionsBook/Camelot/Blizzard_ProfessionsBook.lua reads them
-- (ProfessionConstantsDocumentation.lua, TradeSkillUIDocumentation.lua).

Enum.Profession = { FirstAid = 0, Blacksmithing = 1, Leatherworking = 2, Alchemy = 3, Herbalism = 4, Cooking = 5, Mining = 6,
  Tailoring = 7, Engineering = 8, Enchanting = 9, Fishing = 10, Skinning = 11, Jewelcrafting = 12, Inscription = 13, Archaeology = 14 }
world.professions = {}

-- prof1, prof2 (indices into world.professions; nil for none), then first aid, fishing and cooking (nil).
function GetProfessions()
  return world.professions[1] and 1 or nil, world.professions[2] and 2 or nil
end
-- name, texture, rank, maxRank, numSpells, spellOffset, skillLine of a profession index.
function GetProfessionInfo(index)
  local p = world.professions[index]
  if not p then return nil end
  return p.name, p.icon, p.rank or 1, p.maxRank or 75, 1, 0, p.skillLine
end
C_TradeSkillUI = C_TradeSkillUI or {}
-- A skill line's ProfessionInfo: its profession when it is one of yours, else none named.
function C_TradeSkillUI.GetProfessionInfoBySkillLineID(skillLine)
  for _, p in ipairs(world.professions) do
    if p.skillLine == skillLine then return { profession = p.profession, professionID = skillLine, professionName = p.name, skillLevel = p.rank or 1, maxSkillLevel = p.maxRank or 75 } end
  end
  return { professionID = skillLine, professionName = "", skillLevel = 0, maxSkillLevel = 0 }
end

-- Skills ------------------------------------------------------------------------------------------
-- world.skills[skillID] = { name, rank, maxRank }: the skills you know, as C_SkillInfo.GetSkillLineInfoByID
-- gives them (SkillInfoDocumentation.lua, SkillLineAttributes); an unknown skill answers rank 0.
-- world.skillLines = the skill list in order, { name, rank, maxRank, isHeader }, as GetNumSkillLines and
-- GetSkillLineInfo(index) give it (forever's SkillInfoDocumentation.lua).
world.skills, world.skillLines = {}, {}
C_SkillInfo = C_SkillInfo or {}
-- How many lines the skill list shows.
function C_SkillInfo.GetNumSkillLines() return #world.skillLines end
-- A line of the skill list, as SkillLineAttributes; nil past the end.
function C_SkillInfo.GetSkillLineInfo(index)
  local s = world.skillLines[index]
  return s and { name = s.name or "", isHeader = s.isHeader == true, isCollapsed = false, rank = s.rank or 0, maxRank = s.maxRank or 0 }
end
-- The SkillLineAttributes of a skill line (the fields Vanguard reads).
function C_SkillInfo.GetSkillLineInfoByID(skillID)
  local s = world.skills[skillID] or {}
  return { skillID = skillID, name = s.name or "", isHeader = false, rank = s.rank or 0, maxRank = s.maxRank or 0 }
end

-- The profession window (Blizzard_Professions, which Forever loads on TRADE_SKILL_SHOW:
-- Blizzard_Game/Mainline/EventImplementation.lua's HandleTradeSkillShow calls ShowProfessionsFrame,
-- Blizzard_Professions/Blizzard_Professions_Bootstrap.lua). ProfessionsFrame (673 x 594,
-- Camelot/Blizzard_ProfessionsFrame.xml) holds CraftingPage.SchematicForm, whose Init(recipeInfo)
-- shows a recipe (Blizzard_ProfessionsCrafting.lua's SelectRecipe calls it).
-- world.recipes[recipeID] = a CraftingRecipeSchematic (TradeSkillUITypesDocumentation.lua):
-- { recipeID, name, outputItemID, quantityMin, quantityMax, reagentSlotSchematics = { { reagents =
-- { { itemID } }, quantityRequired, reagentType } } }, as C_TradeSkillUI.GetRecipeSchematic gives it.

Enum.CraftingReagentType = { Modifying = 0, Basic = 1, Finishing = 2, Automatic = 3 }
world.recipes = {}

-- A recipe's schematic (nil for one the world doesn't have).
function C_TradeSkillUI.GetRecipeSchematic(recipeID) return world.recipes[recipeID] end
-- world.recipeInfo[recipeID] = a TradeSkillRecipeInfo (TradeSkillUITypesDocumentation.lua): { recipeID, name,
-- canSkillUp, relativeDifficulty (Enum.TradeskillRelativeDifficulty), numSkillUps }, as GetRecipeInfo gives it.
world.recipeInfo = {}
-- A recipe's info (nil for one the world doesn't have).
function C_TradeSkillUI.GetRecipeInfo(recipeID) return world.recipeInfo[recipeID] end
-- world.cooldowns[recipeID] = seconds left; world.openedRecipe = the last recipe OpenRecipe was given.
world.cooldowns = {}
-- Every recipe ID the world has, in order (the open profession's list).
function C_TradeSkillUI.GetAllRecipeIDs()
  local ids = {}
  for id in pairs(world.recipes) do ids[#ids + 1] = id end
  table.sort(ids)
  return ids
end
-- A recipe's cooldown: seconds left (0 for none), whether it is a daily one, charges, max charges.
function C_TradeSkillUI.GetRecipeCooldown(recipeID) return world.cooldowns[recipeID] or 0, false, 0, 0 end
-- Opens a recipe in the profession window (only noted here).
function C_TradeSkillUI.OpenRecipe(recipeID) world.openedRecipe = recipeID return true end

-- world.trackedRecipes: the recipe IDs you track in the profession window, in order (world.trackRecipe).
world.trackedRecipes = {}
-- world.recraftTracked: the recipe IDs you track as recrafts (none unless a test sets them).
world.recraftTracked = {}
-- The tracked recipes (Blizzard_ProfessionsRecipeTracker.lua reads both lists).
function C_TradeSkillUI.GetRecipesTracked(isRecraft)
  local out = {}
  for i, id in ipairs(isRecraft and world.recraftTracked or world.trackedRecipes) do out[i] = id end
  return out
end
-- The world list each kind of tracked recipe lives in, keyed by isRecraft == true.
local recipeListOf = { [true] = "recraftTracked", [false] = "trackedRecipes" }
-- Tracks (tracked true or nil) or untracks (false) a recipe, or a recraft when isRecraft is true, firing
-- TRACKED_RECIPE_UPDATE(recipeID, tracked) as the client does (TradeSkillUIDocumentation.lua).
function world.trackRecipe(recipeID, tracked, isRecraft)
  local list, kept, on = recipeListOf[isRecraft == true], {}, tracked ~= false
  for _, id in ipairs(world[list]) do if id ~= recipeID then kept[#kept + 1] = id end end
  if on then kept[#kept + 1] = recipeID end
  world[list] = kept
  stub.fire("TRACKED_RECIPE_UPDATE", recipeID, on)
end
-- The game's own call to track or untrack a recipe (the tracker's right-click goes through it);
-- world.lastTrackCall = { recipeID, tracked, isRecraft } notes the last one.
function C_TradeSkillUI.SetRecipeTracked(recipeID, tracked, isRecraft)
  world.lastTrackCall = { recipeID, tracked, isRecraft }
  world.trackRecipe(recipeID, tracked, isRecraft)
end

-- Shows a recipe on the crafting page's form (its recipeInfo kept, as the game's GetRecipeInfo returns it).
local function initRecipe(form, recipeInfo) form.currentRecipeInfo = recipeInfo end

-- Gives the professions window its crafting page and the page's recipe form (live
-- Blizzard_Professions/Blizzard_ProfessionsFrame.xml:28: one window holds the crafting, specialisation and orders
-- pages; wow-retail-professions.lua adds the other two on Retail).
function world.addCraftingPage(f)
  f.CraftingPage = stub.newWidget("Frame", nil, f)
  f.CraftingPage:SetAllPoints()
  f.CraftingPage.SchematicForm = stub.newWidget("Frame", nil, f.CraftingPage)
  f.CraftingPage.SchematicForm.Init = initRecipe
end

-- The window, made the first time a profession opens, with its crafting page's recipe form.
local function professionsFrame()
  if ProfessionsFrame then return ProfessionsFrame end
  local f = stub.newWidget("Frame", "ProfessionsFrame", UIParent)
  f:SetSize(673, 594)
  f:SetPoint("TOPLEFT", 16, -116)
  world.addCraftingPage(f)
  stub.fire("ADDON_LOADED", "Blizzard_Professions")
  return f
end

-- A profession opens (TRADE_SKILL_SHOW, the window shows) on a recipe, if one is given.
function world.openProfession(recipeID)
  local f = professionsFrame()
  stub.fire("TRADE_SKILL_SHOW")
  f:Show()
  if recipeID then world.selectRecipe(recipeID) end
end

-- A recipe picked in the list: the form is given it.
function world.selectRecipe(recipeID)
  ProfessionsFrame.CraftingPage.SchematicForm:Init({ recipeID = recipeID, learned = true })
end

-- The window closes: TRADE_SKILL_CLOSE fires and it hides.
function world.closeProfession()
  stub.fire("TRADE_SKILL_CLOSE")
  if ProfessionsFrame then ProfessionsFrame:Hide() end
end

-- Chat and the game's frames ----------------------------------------------------------------------

world.chatFilters = {}
-- What was sent to chat channels, { text, chatType } each, in order.
world.sentChat = {}
C_ChatInfo = C_ChatInfo or {}
-- C_ChatInfo.SendChatMessage (ChatInfoDocumentation.lua) adds to world.sentChat. The SendChatMessage
-- global is only a deprecation fallback on Forever (Blizzard_DeprecatedChatInfo), so it is not modelled.
C_ChatInfo.SendChatMessage = function(text, chatType) table.insert(world.sentChat, { text, chatType }) end
ChatFrameUtil = {}
-- Modified clicks: IsModifiedClick(action) is true while the action's modifier is held, by the default bindings
-- (Blizzard_FrameXML/Bindings_Standard.xml: CHATLINK SHIFT-BUTTON1, DRESSUP CTRL-BUTTON1); with no action, while any is.
local MODIFIED_CLICK_KEYS = { CHATLINK = "shift", DRESSUP = "ctrl" }
-- IsModifiedClick(action): whether the action's modifier is held.
function IsModifiedClick(action)
  if action then return world.keys[MODIFIED_CLICK_KEYS[action]] == true end
  return world.keys.shift == true or world.keys.ctrl == true or world.keys.alt == true
end
-- The chat box a test opens (a name), and what was put in chat boxes and the dressing room, in order.
world.chatBox, world.chatInserts, world.dressedUp = nil, {}, {}
-- ChatFrameUtil.InsertLink (Blizzard_ChatFrameBase/Mainline/ChatFrameUtilOverrides.lua): puts the text in the open chat
-- box and answers true, or answers false when none is open.
function ChatFrameUtil.InsertLink(text)
  if not (text and world.chatBox) then return false end
  table.insert(world.chatInserts, text)
  return true
end
-- ChatFrameUtil.GetActiveWindow (Blizzard_ChatFrameBase/Shared/ChatFrameUtil.lua): the chat box open for typing, nil with none.
function ChatFrameUtil.GetActiveWindow() return world.chatBox end
-- TryInsertChatLink and TryInsertQuestLinkForQuestID (Blizzard_ChatFrameBase/Shared/ChatFrameUtil.lua): the same while
-- CHATLINK is held.
function ChatFrameUtil.TryInsertChatLink(link)
  if IsModifiedClick("CHATLINK") and link then return ChatFrameUtil.InsertLink(link) end
end
-- Links the quest to the open chat box while CHATLINK is held.
function ChatFrameUtil.TryInsertQuestLinkForQuestID(questID) return ChatFrameUtil.TryInsertChatLink(GetQuestLink(questID)) end
-- GetQuestLink(questID): the quest's link.
function GetQuestLink(questID) return "|cffffff00|Hquest:" .. questID .. ":0|h[Quest " .. questID .. "]|h|r" end
-- HandleModifiedItemClick (Blizzard_ItemButton/Mainline/ItemButtonTemplate.lua): CHATLINK puts the link in the open
-- chat box, DRESSUP shows it in the dressing room; true when it did either.
function HandleModifiedItemClick(link)
  if not link then return false end
  if IsModifiedClick("CHATLINK") and ChatFrameUtil.InsertLink(link) then return true end
  if IsModifiedClick("DRESSUP") then table.insert(world.dressedUp, link) return true end
  return false
end
-- Chat filters: 12.x keeps them in ChatFrameUtil (Blizzard_ChatFrameBase/Shared/ChatFrameFilters.lua).
function ChatFrameUtil.AddMessageEventFilter(event, fn) world.chatFilters[event] = world.chatFilters[event] or {} table.insert(world.chatFilters[event], fn) end
-- The old global is only an alias of it, set while the client loads its deprecation fallbacks
-- (Blizzard_DeprecatedChatInfo/Deprecated_ChatFrame.lua).
ChatFrame_AddMessageEventFilter = ChatFrameUtil.AddMessageEventFilter
-- The FCF helpers the addon calls.
function FCF_Tab_OnClick() end
-- Names of the chat windows made by FCF_OpenNewWindow, by index.
world.chatWindows = {}
-- GetChatWindowInfo(i): the window's name.
function GetChatWindowInfo(i) return world.chatWindows[i] end
-- Chat window i's tab: a button whose Text is its font string (ChatTabTemplate's ButtonText),
-- which the game recolours by GetFontString.
local function chatTab(i)
  local tab = stub.newWidget("Button", "ChatFrame" .. i .. "Tab", UIParent)
  tab.Text = tab:CreateFontString(nil, "OVERLAY", "GameFontNormalSmall")
  tab:SetFontString(tab.Text)
  return tab
end

-- The last chat window number, Constants.ChatFrameConstants.MaxChatWindows (ChatConstantsDocumentation.lua:214, both
-- clients).
world.maxChatWindows = 10

-- FCF_OpenNewWindow(name): takes the first window number neither shown nor docked, as FCF_GetNextOpenChatWindowIndex
-- does (FCF_IsChatWindowIndexActive: shown or docked; forever Blizzard_ChatFrameBase/Shared/FloatingChatFrame.lua:5-35),
-- so a closed window's number goes to the next one made. All ten windows exist from login (chatFrames), so it shows
-- the one it takes and its tab; returns the window and its number. Past the last window number there is none to take,
-- and it returns nothing (FCF_GetNextOpenChatWindowIndex stops at Constants.ChatFrameConstants.MaxChatWindows;
-- Mainline/FloatingChatFrame.lua FCF_OpenNewWindow, forever :707-710 and :755, live :522-525 and :570). Two
-- approximations: "shown" is frame:IsShown() where the game reads the saved shown flag, and the harness never docks a
-- window it opens (the game does, FloatingChatFrame.lua:752).
function FCF_OpenNewWindow(name)
  local i = 3
  while i <= world.maxChatWindows and (_G["ChatFrame" .. i]:IsShown() or _G["ChatFrame" .. i].isDocked) do i = i + 1 end
  if i > world.maxChatWindows then return end
  world.chatWindows[i] = name
  _G["ChatFrame" .. i]:Show()
  _G["ChatFrame" .. i .. "Tab"]:Show()
  return _G["ChatFrame" .. i], i
end

-- The next temporary window's number: 12.x starts at Constants.ChatFrameConstants.MaxChatWindows + 1, 11
-- (Blizzard_ChatFrameBase/Mainline/FloatingChatFrame.lua:880).
world.nextTempWindow = 11
-- FCF_OpenTemporaryWindow(chatType, target): a whisper or pop-out window, ChatFrame11 and up with its tab and
-- edit box, listed in CHAT_FRAMES as the window's OnLoad lists it (FloatingChatFrame.lua:93, 895-910).
function FCF_OpenTemporaryWindow()
  local i = world.nextTempWindow
  world.nextTempWindow = i + 1
  chatTab(i)
  stub.newWidget("EditBox", "ChatFrame" .. i .. "EditBox", UIParent)
  table.insert(CHAT_FRAMES, "ChatFrame" .. i)
  return stub.newWidget("ScrollingMessageFrame", "ChatFrame" .. i, UIParent)
end
-- Position restore: nothing to do.
function FCF_RestorePositionAndDimensions() end
-- Sets a chat window's font size.
function FCF_SetChatWindowFontSize(_, frame, size) frame:SetFont(STANDARD_TEXT_FONT, size, "") end

-- Chat bubbles (Modules/ChatBubbles.lua): C_ChatBubbles.GetAllChatBubbles lists world.bubbles, each a bubble
-- frame with one child panel holding nine art textures and the text's font string (as
-- Blizzard_ChatBubble/ChatBubbleTemplates.xml builds them). A forbidden bubble is listed too, with IsForbidden
-- true, so an addon's own check is exercised. world.instance is whether the player is in an instance.
world.bubbles, world.instance = {}, false
-- Whether the player is in an instance (a party instance when world.instance is true), and its kind.
function IsInInstance() if world.instance == true then return true, "party" end return false, "none" end
C_ChatBubbles = {
  -- Every bubble there is, in order.
  GetAllChatBubbles = function() local out = {} for i, bubble in ipairs(world.bubbles) do out[i] = bubble end return out end,
}

-- A bubble's panel: its nine art textures and its text, keyed String as the game's template keys it (unkeyed
-- leaves the text a bare region, as a client whose template lacks the key would).
local function bubblePanel(bubble, text, unkeyed)
  local panel = stub.newWidget("Frame", nil, bubble)
  panel:SetAllPoints()
  for _ = 1, 9 do panel:CreateTexture(nil, "BACKGROUND"):SetTexture("TEST-ONLY-ART") end
  local fs = panel:CreateFontString(nil, "ARTWORK")
  fs:SetFont(STANDARD_TEXT_FONT, 13, "")
  fs:SetText(text)
  if not unkeyed then panel.String = fs end
  return panel
end

-- The IsForbidden of a bubble addons may not touch (an instance's).
local function alwaysForbidden() return true end

-- A chat bubble appears over a speaker's head saying `text`, and CHAT_MSG_SAY fires (the message the engine
-- raised it for). opts.forbidden makes it a bubble addons may not touch (an instance's); opts.empty one with no
-- panel yet; opts.unkeyed one whose text has no String key; opts.event the chat event the line came in on
-- (CHAT_MSG_SAY unless given). Returns the bubble's index in world.bubbles.
function world.addChatBubble(text, opts)
  opts = opts or {}
  local bubble = stub.newWidget("Frame", nil, UIParent)
  bubble:SetSize(120, 40)
  bubble:SetPoint("CENTER")
  if not opts.empty then bubblePanel(bubble, text, opts.unkeyed) end
  if opts.forbidden then bubble.IsForbidden = alwaysForbidden end
  world.bubbles[#world.bubbles + 1] = bubble
  stub.fire(opts.event or "CHAT_MSG_SAY", text, "TEST-ONLY Speaker")
  return #world.bubbles
end

-- The game's chat windows: ChatFrame1 to ChatFrame10 with tabs and edit boxes, all declared in
-- Blizzard_ChatFrameBase/Mainline/FloatingChatFrame.xml (forever :709-762, live :698-751) and so there from login,
-- each listed in CHAT_FRAMES by its OnLoad. NUM_CHAT_WINDOWS is Constants.ChatFrameConstants.MaxChatWindows, 10
-- (Blizzard_DeprecatedChatInfo/Deprecated_ChatFrame.lua:18). Windows 3 to 10 start hidden, as on a fresh character
-- whose only windows are General and Combat Log.
local function chatFrames()
  local new = stub.newWidget
  NUM_CHAT_WINDOWS, CHAT_FRAMES = world.maxChatWindows, {}
  for i = 1, NUM_CHAT_WINDOWS do
    local f = new("ScrollingMessageFrame", "ChatFrame" .. i, UIParent)
    f:SetFont(STANDARD_TEXT_FONT, 14, "")
    local tab, box = chatTab(i), new("EditBox", "ChatFrame" .. i .. "EditBox", UIParent)
    if i > 2 then f:Hide() tab:Hide() box:Hide() end
    CHAT_FRAMES[i] = "ChatFrame" .. i
  end
  SELECTED_CHAT_FRAME = ChatFrame1
end

-- The game's minimap and its cluster, with the buttons the addon fades.
local function minimapFrames()
  local new = stub.newWidget
  Minimap = new("Minimap", "Minimap", UIParent)
  Minimap:SetSize(140, 140)
  Minimap.ZoomIn = new("Button", "MinimapZoomIn", Minimap)
  Minimap.ZoomOut = new("Button", "MinimapZoomOut", Minimap)
  MinimapCluster = new("Frame", "MinimapCluster", UIParent)
  MinimapCluster.BorderTop = new("Frame", nil, MinimapCluster)
end

-- The tooltip's lines: owner, text and added lines, as the client keeps them.
local function tooltipLines(tip)
  -- Owner and anchor, then the lines.
  function tip:SetOwner(owner, anchor) self.__owner, self.__anchor, self.__lines = owner, anchor, {} end
  function tip:GetOwner() return self.__owner end
  function tip:SetText(text, r, g, b) self.__lines = { { text = text, r = r, g = g, b = b } } end
  function tip:AddLine(text, r, g, b) self.__lines = self.__lines or {} table.insert(self.__lines, { text = text, r = r, g = g, b = b }) end
  function tip:AddDoubleLine(left, right) self.__lines = self.__lines or {} table.insert(self.__lines, { text = left, right = right }) end
  function tip:NumLines() return #(self.__lines or {}) end
  function tip:ClearLines() self.__lines = {} end
end

-- The tooltip's action methods.
local function tooltipAction(tip)
  -- An action slot's tooltip, as the client fills it: true when the slot holds an action.
  function tip:SetAction(slot)
    self.__action = slot
    self.__lines = { { text = actionOf(slot).name } }
    return HasAction(slot)
  end
end

-- The tooltip's setters, recorded so tests can read what it shows.
local function tooltipSetters(tip)
  -- What the tooltip was set to: a unit, an equipped item, a link, an item or a spell id.
  function tip:SetUnit(unit) self.__unit = unit self.__lines = { { text = UnitName(unit) } } self:Show() return true end
  function tip:SetInventoryItem(unit, slot) self.__item = { unit = unit, slot = slot } end
  function tip:SetHyperlink(link) self.__link = link end
  function tip:SetItemByID(id) self.__itemId = id end
  function tip:SetQuestLogItem(kind, i, questID) self.__questLogItem = kind .. " " .. i .. " " .. tostring(questID) end
  function tip:SetQuestCurrency(kind, i) self.__questCurrency = kind .. " " .. i end
  function tip:SetQuestLogCurrency(kind, i) self.__questLogCurrency = kind .. " " .. i end
  function tip:SetSpellByID(id) self.__spellId = id self.__lines = { { text = (world.spells[id] or {}).name } } end
  function tip:GetItem() return self.__itemName, self.__itemLink end
end

-- GameTooltip: a hidden frame with the methods the addon calls, recorded.
local function tooltipFrame()
  local tip = stub.newWidget("Frame", "GameTooltip", UIParent)
  tip:Hide()
  tooltipLines(tip)
  tooltipAction(tip)
  tooltipSetters(tip)
  return tip
end

-- The game's own frames the addon re-skins, hides or moves: unit frames,
-- the cast bar, the error line and the tooltip.
local function blizzardFrames()
  local new = stub.newWidget
  chatFrames()
  minimapFrames()
  for _, name in ipairs({ "PlayerFrame", "TargetFrame", "FocusFrame", "PetFrame", "PlayerCastingBarFrame" }) do
    new("Frame", name, UIParent)
  end
  UIErrorsFrame = new("ScrollingMessageFrame", "UIErrorsFrame", UIParent)
  GameTooltip = tooltipFrame()
end

blizzardFrames()

-- The client's default tooltip anchor: owned by the frame, placed by the game.
function GameTooltip_SetDefaultAnchor(tooltip, parent) tooltip:SetOwner(parent, "ANCHOR_NONE") end

-- world.secretReads: names of client reads that answer with a secret while on (a test sets
-- world.secretReads.UnitOnTaxi = true). Off by default. Blizzard_APIDocumentationGenerated (UnitDocumentation.lua,
-- MapDocumentation.lua, QuestLogDocumentation.lua, both clients) tags none of the six with SecretReturns or a
-- SecretWhen* rule: the switch is a worst case for code that should guard them, not the client's documented model.
world.secretReads = {}

-- Wraps holder[key] so it answers world.secret(hidden) while world.secretReads[name] is on: a hidden value of the
-- read's own type, so a truth test on a yes/no read is refused as the client refuses one on a hidden boolean.
local function secretRead(name, holder, key, hidden)
  local real = holder[key]
  holder[key] = function(...)
    if world.secretReads[name] then return world.secret(hidden) end
    return real(...)
  end
end

for _, name in ipairs({ "UnitLevel", "UnitXP" }) do secretRead(name, _G, name, 0) end
for _, name in ipairs({ "UnitOnTaxi", "UnitIsDeadOrGhost" }) do secretRead(name, _G, name, false) end
secretRead("C_Map.GetPlayerMapPosition", C_Map, "GetPlayerMapPosition", 0)
secretRead("C_QuestLog.GetDistanceSqToQuest", C_QuestLog, "GetDistanceSqToQuest", 0)

-- Resets the world to its defaults (units, actions, bags, quests) without touching frames.
function world.reset()
  world.units = { player = defaultPlayer() }
  world.actions, world.quests, world.npc, world.merchant, world.trainer = {}, {}, nil, nil, nil
  world.cursor, world.timers, world.book = nil, {}, {}
  world.timerSeq = nil
  world.ah = emptyAuctionHouse()
  world.professions, world.recipes, world.cooldowns, world.openedRecipe = {}, {}, {}, nil
  world.questTimers, world.trackedRecipes = {}, {}
  world.mail, world.taken, world.mailPending = {}, {}, nil
  world.bubbles, world.instance = {}, false
  refreshWatches()
end
