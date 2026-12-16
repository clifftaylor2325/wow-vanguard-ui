-- Taint, combat lockdown and secret geometry for the TEST-ONLY client: what the
-- real client does to insecure (addon) code that a line-coverage run can't see.
-- Loads after wow-world.lua and before the addon. Never shipped in game.
--
-- Ownership: every widget is the game's or the addon's. A widget the addon's
-- files (Core/, Modules/, Libs/) make, or one made on the addon's frame (a
-- group header's buttons), is the addon's; everything else is the game's: what the client made before the addon loaded, what the world makes
-- (the auction house, the profession window...), and what test code makes to
-- stand in for the game's frames.
--
-- Five rules, always on:
--  * Field writes: addon code that stores a field on a game widget, new or not, plants
--    taint in game (frame.vgSkinned = true). Keep such state in a weak-keyed
--    side table instead. Replacing a game widget's script (SetScript) is
--    recorded the same way: hook it with HookScript.
--  * Combat lockdown: while in combat (world.combat(true)), a run with addon code
--    in it (the addon's own line, or game or test code the addon called) that
--    calls a protected method (Show, Hide, SetPoint, SetSize, SetAttribute...)
--    on a protected frame is blocked as the client blocks it: nothing happens
--    and ADDON_ACTION_BLOCKED fires. A frame is protected when it is made from
--    a Secure template, is one of the game's protected frames, is marked with
--    __wfgStub.protect(frame), or holds a protected frame.
--    ShowUIPanel and HideUIPanel refuse any run with addon code in it, in combat.
--  * Binding and placement: SetBinding, SaveBindings, LoadBindings, PickupSpell, PlaceAction and the
--    click-profile writes from addon code in combat are blocked and fire ADDON_ACTION_BLOCKED.
--  * Secret arguments: addon code that passes a secret to an aura call the
--    client only lets secure code give one to, or asks for a hidden aura's
--    data by its id, raises the client's error.
--  * Secret geometry (a mode, off unless a test asks): see world.secretGeometry.
--
-- Breaking a rule is recorded in stub.violations (one entry per text, counted),
-- and the error guard (scripts/lib/error-guard.mjs) judges those entries with
-- the addon's caught errors: a test fails unless it names each with expectErrors.

local stub = __wfgStub
local type = __wfgRawType
local methods = stub.methods
local world = stub.world
local pack, unpackN = stub.pack, stub.unpack

-- Recorded rule breaks: { text, count, stack }, in the order first seen.
stub.violations = {}
local byText = {}

-- Whether a chunk is one of the addon's files (the TOC loads Core/, Modules/ and Libs/).
local function isAddonSource(src)
  return src:sub(1, 6) == "@Core/" or src:sub(1, 9) == "@Modules/" or src:sub(1, 6) == "@Libs/"
end

-- Whether a stack frame is a call through: a C or host function (pcall, a
-- metamethod), or a hook hooksecurefunc put in front of a function.
local function passThrough(info)
  return (info.what ~= "Lua" and info.what ~= "main") or stub.transparent[info.func] == true
end

-- The code `depth` calls up from the function that asks (1 = its caller),
-- looking through calls that only pass on: { source, currentline }, or nil.
local function callerOf(depth)
  local level = depth + 2
  local info = debug.getinfo(level, "Slf")
  while info and passThrough(info) do
    level = level + 1
    info = debug.getinfo(level, "Slf")
  end
  return info
end
stub.callerOf = callerOf

-- Whether that code is the addon's.
local function byAddon(info)
  return info ~= nil and isAddonSource(info.source)
end
stub.byAddon = byAddon

-- "Core/Movers.lua:187" for a stack frame.
local function where(info)
  return info.source:sub(2) .. ":" .. tostring(info.currentline)
end
stub.where = where

-- A widget's name for a message: its global name, else its kind and number.
local function label(w)
  return rawget(w, "__name") or (tostring(rawget(w, "__kind")) .. " #" .. tostring(rawget(w, "__id")))
end

-- Records a rule the addon broke: one entry per text, counted, with the stack the first time.
local function violate(text)
  local e = byText[text]
  if not e then
    e = { text = text, count = 0, stack = debug.traceback("", 3) }
    byText[text] = e
    stub.violations[#stub.violations + 1] = e
  end
  e.count = e.count + 1
end

-- Forgets every recorded rule break (the harness's own tests read them, then start over).
function stub.clearViolations()
  stub.violations, byText = {}, {}
end

-- Ownership and field writes ----------------------------------------------------------------

-- Records a field write on a game widget when addon code (at) made it.
local function blameWrite(at, w, key)
  if byAddon(at) then violate(string.format("field write: %s stored the field %s on the game's frame %s", where(at), tostring(key), label(w))) end
end

-- A field write on a game widget, new or an overwrite: kept (stub.gameFields); recorded when addon code wrote it.
-- The stub's own fields (__name) stay raw, recorded too when addon code wrote one (a metamethod's caller is the
-- function holding the assignment, so the stub's own self.__alpha is not the addon's). A stub field already raw on
-- the widget (__shown after the first Show) never reaches here, so an addon overwrite of one still passes.
local function guardWrite(w, key, value)
  if stub.isStubKey(key) then
    blameWrite(callerOf(1), w, key)
    return rawset(w, key, value)
  end
  local fields = stub.gameFields[w] or {}
  stub.gameFields[w] = fields
  fields[key] = value
  blameWrite(callerOf(1), w, key)
end

-- Game widgets resolve methods as every widget does (stub.metaFor) and watch their new fields.
stub.gameNewindex = guardWrite

-- Moves a widget's public fields off it into its kept fields, so the next write to one reaches the guard.
local function keepFields(w)
  local fields = stub.gameFields[w] or {}
  for key, value in pairs(w) do
    if not stub.isStubKey(key) then fields[key] = value end
  end
  for key in pairs(fields) do rawset(w, key, nil) end
  stub.gameFields[w] = fields
end

-- Makes a widget the game's.
local function ownByGame(w)
  if rawget(w, "__byGame") then return w end
  rawset(w, "__byGame", true)
  keepFields(w)
  return setmetatable(w, stub.metaFor(w))
end
stub.ownByGame = ownByGame

-- Whether a widget hangs on one of the addon's frames: what the client makes there
-- (a group header's unit buttons, from the addon's template) is the addon's too.
local function onAddonFrame(w)
  local parent = rawget(w, "__parent")
  return type(parent) == "table" and rawget(parent, "__byGame") ~= true
end

-- Gives a new widget to the game unless it hangs on the addon's frame or the code
-- that asked for it (`depth` up) is the addon's.
local function own(w, depth)
  if not onAddonFrame(w) and not byAddon(callerOf(depth + 1)) then ownByGame(w) end
  return w
end

-- Everything the client made before this file: the game's.
for _, w in ipairs(stub.frames) do ownByGame(w) end

local createFrame = CreateFrame
-- CreateFrame, the frame owned by whoever called it. (No tail calls in these
-- wrappers: a tail call drops the wrapper's stack frame, and the owner would be
-- read one call too far up.)
function CreateFrame(...)
  local w = own(createFrame(...), 1)
  return w
end

local newWidget = stub.newWidget
-- Frames the world makes directly (the auction house, a temporary chat window): the game's.
stub.newWidget = function(...) return ownByGame(newWidget(...)) end

-- Wraps a stub method; wrap(orig) returns the new method.
local function rewrap(name, wrap)
  local orig = methods[name]
  if orig then methods[name] = wrap(orig) end
end

-- SetScript on a game widget from addon code: replaces the game's own handler
-- (the addon hooks it instead, with HookScript). Recorded; the script is still set.
local function guardScript(set)
  return function(self, name, fn)
    local at = callerOf(1)
    if rawget(self, "__byGame") and byAddon(at) then
      violate(string.format("script replaced: %s set %s on the game's frame %s", where(at), tostring(name), label(self)))
    end
    return set(self, name, fn)
  end
end
rewrap("SetScript", guardScript)

-- A region made by CreateTexture or CreateFontString belongs to whoever called it.
for _, name in ipairs({ "CreateTexture", "CreateFontString" }) do
  rewrap(name, function(make) return function(self, ...) local r = own(make(self, ...), 1) return r end end)
end

-- Regions the stub makes on first use belong to their frame's owner.
local LAZY = {
  SetStatusBarTexture = "__barTexture", GetCountdownFontString = "__countdown", SetCheckedTexture = "__checkedTexture",
  SetThumbTexture = "__thumbTexture", SetNormalTexture = "__normalTexture", SetPushedTexture = "__pushedTexture",
  SetDisabledTexture = "__disabledTexture", SetHighlightTexture = "__highlightTexture",
  SetDisabledCheckedTexture = "__disabledCheckedTexture",
}

-- After the method, the region it made is the game's when its frame is.
local function lazyRegion(field)
  return function(orig)
    return function(self, ...)
      local out = orig(self, ...)
      if rawget(self, "__byGame") and rawget(self, field) then ownByGame(self[field]) end
      return out
    end
  end
end
for name, field in pairs(LAZY) do rewrap(name, lazyRegion(field)) end

-- Combat lockdown ---------------------------------------------------------------------------

-- The methods the client blocks on a protected frame while insecure code runs in combat: the ones
-- Blizzard_APIDocumentationGenerated marks IsProtectedFunction, grouped by its file, plus SetAttribute. The
-- flags match on both clients, except that Forever also protects FocusEnter, FocusExit, MouseDown and MouseUp
-- (SimpleScriptRegionAPIDocumentation.lua). Every documented name is here (checked against both clients'
-- documents, H63-4-34); one no kind in wow-widget-api.lua carries (today the ones from AddRoleset on, and Forever's
-- four) is guarded once it is listed there (the loop below makes no method of its own for it). So those names have no
-- effect until one is added to wow-widget-api.lua: addon code calling one meets a nil method, not a block. Gate Forever's
-- four by client when that happens.
local PROTECTED_CALLS = {
  -- SimpleFrameAPIDocumentation.lua
  "Show", "Hide", "SetShown", "SetScale", "StartMoving", "StartSizing", "StopMovingOrSizing", "Raise", "Lower",
  "SetFrameLevel", "SetFrameStrata", "SetFixedFrameLevel", "SetFixedFrameStrata", "SetToplevel", "SetID",
  "SetHitRectInsets", "SetClampedToScreen", "SetClampRectInsets", "EnableKeyboard", "SetIgnoreParentScale",
  "SetHyperlinksEnabled", "SetAttribute", "AddRoleset", "RemoveRoleset", "SetRolesets", "ClearAttribute",
  "ClearAttributes", "EnableGamePadButton", "EnableGamePadStick", "ResizeToBoundsRect", "SetUsingParentLevel",
  -- SimpleFrameScriptObjectAPIDocumentation.lua
  "SetToDefaults",
  -- SimpleScriptRegionAPIDocumentation.lua (FocusEnter, FocusExit, MouseDown and MouseUp: Forever only)
  "SetParent", "EnableMouse", "EnableMouseMotion", "EnableMouseWheel", "SetMouseClickEnabled",
  "SetMouseMotionEnabled", "SetPassThroughButtons", "SetPropagateMouseClicks", "SetPropagateMouseMotion",
  "SetCollapsesLayout", "SetRoundLayoutToNearestPixel", "FocusEnter", "FocusExit", "MouseDown", "MouseUp",
  -- SimpleScriptRegionResizingAPIDocumentation.lua
  "SetPoint", "ClearAllPoints", "SetAllPoints", "SetSize", "SetWidth", "SetHeight", "ClearPoint",
  "ClearPointsOffset", "AdjustPointsOffset", "SetPointsOffset",
  -- SimpleButtonAPIDocumentation.lua
  "Enable", "Disable", "SetEnabled", "RegisterForClicks", "RegisterForMouse",
  -- SimpleScrollFrameAPIDocumentation.lua
  "SetScrollChild", "SetVerticalScroll", "SetHorizontalScroll",
}

-- The game's frames the client protects, by global name (Lua patterns): the frames Blizzard's XML
-- builds from a secure template (wow-ui-source: Blizzard_UnitFrame's PlayerFrame, TargetFrame,
-- FocusFrame, PetFrame, the party and boss frames, which inherit SecureUnitButtonTemplate;
-- Blizzard_CompactRaidFrames' CompactUnitFrameTemplate members; Blizzard_ArenaUI's enemy frames;
-- Blizzard_ActionBar's ActionBarButtonTemplate, PetActionButtonTemplate and StanceButtonTemplate
-- buttons, which inherit SecureActionButtonTemplate or SecureFrameTemplate). The harness has none of
-- those templates and a test makes these frames by name as stand-ins, so the name decides; whatever
-- holds one (a bar, a container) is protected through it.
-- A nameplate's UnitFrame is left out: the client lets addons hide and move it in a fight.
-- Also, on both clients: the raid window's RaidGroupButton1..40 (Blizzard_RaidUI/Mainline/Blizzard_RaidUI.xml:75
-- RaidGroupButtonTemplate inherits SecureUnitButtonTemplate, :769ff), the target's and focus's target-of-target
-- (Blizzard_UnitFrame/Mainline/TargetFrame.lua CreateTargetofTarget names it <frame>ToT, from TargetFrame.xml's
-- TargetofTargetFrameTemplate, a SecureUnitButtonTemplate), and the spell flyout and its buttons
-- (Blizzard_ActionBar/Shared/SpellFlyout.xml: SecureFrameTemplate). ^PartyMemberFrame%d$ matches no 12.1 frame
-- (Blizzard_UnitFrame's PartyFrame.lua makes its members from a pool, unnamed); it stays for older stand-ins.
local GAME_PROTECTED = {
  "^PlayerFrame$", "^TargetFrame$", "^FocusFrame$", "^PetFrame$", "^TargetFrameToT$", "^FocusFrameToT$",
  "^RaidGroupButton%d+$", "^SpellFlyout$", "^SpellFlyoutPopupButton%d+$",
  "^PartyMemberFrame%d$", "^PartyFrame$", "^Boss%dTargetFrame$", "^ArenaEnemyMatchFrame%d$", "^ArenaEnemyFrame%d$",
  "^CompactRaidFrame%d+$", "^CompactPartyFrameMember%d$", "^CompactRaidGroup%dMember%d$",
  "^ActionButton%d+$", "^MultiBar%w+Button%d+$", "^PetActionButton%d+$", "^StanceButton%d+$", "^PossessButton%d$",
  "^OverrideActionBarButton%d$", "^ExtraActionButton1$",
}
-- Whether a frame name is one of the game's protected frames.
local function gameProtectedName(name)
  if type(name) ~= "string" then return false end
  for _, pattern in ipairs(GAME_PROTECTED) do
    if name:find(pattern) then return true end
  end
  return false
end

-- Whether a template list names a secure template.
local function protectedTemplate(template)
  return type(template) == "string" and template:find("Secure") ~= nil
end

-- Marks a frame protected (a test's stand-in for one of the game's secure frames).
function stub.protect(w) rawset(w, "__protected", true) end

-- Whether a frame is protected itself: marked, made from a Secure template, or one of the game's
-- protected frames by name (never one the addon made: its names are its own).
local function protectedItself(w)
  if rawget(w, "__protected") == true or protectedTemplate(rawget(w, "__template")) then return true end
  return rawget(w, "__byGame") == true and gameProtectedName(rawget(w, "__name"))
end

-- Whether the client protects a frame: itself, or through a protected frame inside it.
local function isProtected(w, depth)
  if protectedItself(w) then return true end
  if depth > 32 or w.__kind == "Texture" or w.__kind == "FontString" then return false end
  for _, child in ipairs({ w:GetChildren() }) do
    if isProtected(child, depth + 1) then return true end
  end
  return false
end

-- IsProtected, as the client answers it: protected at all, and protected itself.
function methods:IsProtected()
  return isProtected(self, 0), protectedItself(self)
end

-- The addon's code nearest the top of the stack, or nil: a run with any of it is tainted,
-- whatever game or test code it called on the way. The client judges the execution, not the
-- line that makes the call (Blizzard_UIParentPanelManager/Shared/UIParentPanelManager.lua
-- CheckProtectedFunctionsAllowed: `InCombatLockdown() and not issecure()`, both clients).
local function addonOnStack()
  local level = 3
  local info = debug.getinfo(level, "Sl")
  while info and not byAddon(info) do
    level = level + 1
    info = debug.getinfo(level, "Sl")
  end
  return info
end

-- True (and recorded) when a run with addon code in it calls a protected method on a
-- protected frame in combat: the client blocks it and fires ADDON_ACTION_BLOCKED.
local function blocked(w, name)
  if not stub.inCombat then return false end
  local at = addonOnStack()
  if not byAddon(at) or not isProtected(w, 0) then return false end
  violate(string.format("blocked in combat: %s called %s on the protected frame %s", where(at), name, label(w)))
  stub.fire("ADDON_ACTION_BLOCKED", "Vanguard", name .. "()")
  return true
end

-- A protected method that does nothing when the call is blocked.
local function lockable(name)
  return function(orig)
    return function(self, ...)
      if blocked(self, name) then return end
      return orig(self, ...)
    end
  end
end

-- Whether any widget kind in the widget API list carries a method.
local function listedMethod(name)
  for _, kindMethods in pairs(__wfgWidgetApi.methods) do
    if kindMethods[name] then return true end
  end
  return false
end

-- A protected name the stub leaves to its shared no-op gets a no-op of its own, so the guard has a
-- method to wrap; which kinds have it is still the widget API list's call.
for _, name in ipairs(PROTECTED_CALLS) do
  if not methods[name] and listedMethod(name) then methods[name] = function() end end
  rewrap(name, lockable(name))
end

-- Protected methods whose name another kind also carries unprotected (a ScrollingMessageFrame's Clear is a plain
-- method): blocked on that kind only. Blizzard_APIDocumentationGenerated/FrameAPICooldownDocumentation.lua marks
-- these six IsProtectedFunction on both clients.
local PROTECTED_BY_KIND = {
  Cooldown = { "Clear", "SetCooldown", "SetCooldownDuration", "SetCooldownFromDurationObject", "SetCooldownFromExpirationTime", "SetCooldownUNIX" },
}

-- A protected method of one kind: blocked as lockable blocks it, on a widget of that kind.
local function lockableOn(kind, name)
  return function(orig)
    return function(self, ...)
      if rawget(self, "__kind") == kind and blocked(self, name) then return end
      return orig(self, ...)
    end
  end
end
for kind, names in pairs(PROTECTED_BY_KIND) do
  for _, name in ipairs(names) do
    if not methods[name] and listedMethod(name) then methods[name] = function() end end
    rewrap(name, lockableOn(kind, name))
  end
end

-- ShowUIPanel and HideUIPanel refuse a tainted run in combat, for every frame
-- (UIParentPanelManager.lua CheckProtectedFunctionsAllowed: "We no longer allow addons to
-- show or hide UI panels in combat"). Nothing opens or closes, and the client prints
-- INTERFACE_ACTION_BLOCKED. A test that redefines either replaces the rule too.
local function panelCall(name, call)
  return function(frame, ...)
    local at = stub.inCombat and type(frame) == "table" and addonOnStack()
    if at then
      violate(string.format("blocked in combat: %s reached %s(%s), which refuses addon code in a fight", where(at), name, label(frame)))
      return
    end
    return call(frame, ...)
  end
end
for _, name in ipairs({ "ShowUIPanel", "HideUIPanel" }) do _G[name] = panelCall(name, _G[name]) end

-- Binding, placement and click-profile calls: the client refuses them in combat when addon code makes
-- them (wiki: SetBinding and PickupSpell are #nocombat; SetBindingSpell, SetBindingMacro, SetBindingItem,
-- SaveBindings, LoadBindings and PlaceAction are blocked the same way, unverified; the click-bindings calls
-- carry HasRestrictions in ClickBindingsDocumentation.lua). The model: nothing happens, the call answers nothing,
-- and ADDON_ACTION_BLOCKED fires (what a blocked SetBinding answers, false or nothing, is unverified); the in-game probe in docs/SMOKE-TEST.md settles the unverified ones.
-- Game and test code may call them. Override bindings and a secure handler's own calls are not covered. A call in
-- tail position (`return SetBinding(...)`) keeps the addon's frame: the addon's chunks compile without tail calls
-- (scripts/lib/lua-keep-frames.mjs).

-- world.combatAfterCalls(n): the fight starts when the n-th guarded call is made (that call is the first refused), so a
-- test can start combat in the middle of a sequence of writes.
function world.combatAfterCalls(n)
  stub.callsUntilCombat = n
end

-- Counts a guarded call down, and starts the fight when it was the n-th.
local function startFightAfterCalls()
  local left = stub.callsUntilCombat
  if not left then return end
  stub.callsUntilCombat = left > 1 and left - 1 or nil
  if left <= 1 then world.combat(true) end
end

-- Wraps a global or namespace function so a call from a run with addon code in it, in combat, is
-- blocked and recorded (addonOnStack says why the run decides).
local function refusedInCombat(name, call)
  return function(...)
    startFightAfterCalls()
    local at = stub.inCombat and addonOnStack() or nil
    if at then
      violate(string.format("blocked in combat: %s called %s(), which the client refuses addon code in a fight", where(at), name))
      stub.fire("ADDON_ACTION_BLOCKED", "Vanguard", name .. "()")
      return
    end
    return call(...)
  end
end

-- Wraps holder[key], when the client has it, under the name the addon writes.
local function guardCall(holder, key, name)
  if holder and type(holder[key]) == "function" then holder[key] = refusedInCombat(name, holder[key]) end
end

for _, name in ipairs({ "SetBinding", "SetBindingSpell", "SetBindingMacro", "SetBindingItem", "SetBindingClick", "SaveBindings", "LoadBindings", "PickupSpell", "PlaceAction" }) do
  guardCall(_G, name, name)
end
for _, row in ipairs({
  { C_Spell, "PickupSpell", "C_Spell.PickupSpell" }, { C_ActionBar, "PutActionInSlot", "C_ActionBar.PutActionInSlot" },
  { C_ClickBindings, "SetProfileByInfo", "C_ClickBindings.SetProfileByInfo" },
  { C_ClickBindings, "ResetCurrentProfile", "C_ClickBindings.ResetCurrentProfile" },
  { C_ClickBindings, "ExecuteBinding", "C_ClickBindings.ExecuteBinding" },
}) do guardCall(row[1], row[2], row[3]) end

-- State drivers and unit watches: each of the six calls ends in SecureStateDriverManager:SetAttribute, and the
-- manager is made from SecureFrameTemplate (Blizzard_RestrictedAddOnEnvironment/SecureStateDriver.lua
-- RegisterAttributeDriver, UnregisterAttributeDriver, RegisterStateDriver, UnregisterStateDriver, RegisterUnitWatch,
-- UnregisterUnitWatch and `SecureStateDriverManager = CreateFrame(..., "SecureFrameTemplate")`, identical on both
-- clients). So in a fight a run with addon code in it meets the standing SetAttribute rule on a protected frame: the
-- call is blocked, nothing is registered or removed, and ADDON_ACTION_BLOCKED fires.
-- (The harness has no SecureFrameTemplate, so the manager is marked protected instead.)
local driverManager = ownByGame(createFrame("Frame", "SecureStateDriverManager"))
stub.protect(driverManager)

-- The calls the harness has wrapped with a client rule (a driver's manager, a secret argument): a second pass of the
-- same rule over a global finds them here and leaves them as they are.
local wrappedByRule = setmetatable({}, { __mode = "k" })

-- Marks a call as wrapped by a client rule and hands it back.
local function ruled(wrapped)
  wrappedByRule[wrapped] = true
  return wrapped
end
stub.ruled = ruled

-- A driver call that goes through the manager's SetAttribute first, and stops there when that is blocked.
local function throughDriverManager(call)
  -- The call as the client runs it.
  return ruled(function(...)
    if blocked(driverManager, "SetAttribute") then return end
    return call(...)
  end)
end

-- Puts the six driver calls through the manager: at load, and again at login (lua-harness.mjs) over any stand-in a
-- test's env put in their place, so a test's own RegisterStateDriver meets the rule too. A call already wrapped is kept.
function world.blockDriversInFight()
  for _, name in ipairs({ "RegisterStateDriver", "UnregisterStateDriver", "RegisterAttributeDriver", "UnregisterAttributeDriver", "RegisterUnitWatch", "UnregisterUnitWatch" }) do
    local call = rawget(_G, name)
    if type(call) == "function" and not wrappedByRule[call] then rawset(_G, name, throughDriverManager(call)) end
  end
end
world.blockDriversInFight()

-- Secret arguments --------------------------------------------------------------------------
-- The aura calls Blizzard documents with SecretArguments = "AllowedWhenUntainted" take a
-- secret argument (a hidden aura instance id) only from the game's own code, and the
-- client won't hand addon code a hidden aura's data by its id. Addon code that tries
-- gets the client's error (both texts as 0.7.0 caught them in game), which a pcall
-- around the call only hides.

-- The C_UnitAuras calls that refuse a secret argument from addon code.
local UNTAINTED_ONLY = { "GetAuraDataByIndex", "GetAuraDataBySpellName", "GetAuraDataByAuraInstanceID", "GetAuraApplicationDisplayCount", "GetAuraDispelTypeColor", "GetAuraDuration" }

-- The position of the first secret argument, or nil.
local function firstSecret(...)
  for i = 1, select("#", ...) do
    if issecretvalue((select(i, ...))) then return i end
  end
end

-- Raises the client's error when addon code hands a call a secret, or asks for a hidden aura's data by its id.
local function refuseSecrets(name, ...)
  local i = firstSecret(...)
  if i then error(string.format("bad argument #%d to '?' (Usage: C_UnitAuras.%s(). Secret values are only allowed during untainted execution for this argument.)", i, name), 0) end
  local hidden = C_Secrets and C_Secrets.ShouldUnitAuraInstanceBeSecret
  if name == "GetAuraDataByAuraInstanceID" and type(hidden) == "function" and hidden(...) == true then
    error(name .. "(): Auras cannot be accessed when secret while tainted by 'Vanguard'", 0)
  end
end

-- A call that refuses secrets from addon code (refuseSecrets); the game's and the tests' code pass.
local function untaintedOnly(name, call)
  return function(...)
    if byAddon(callerOf(1)) then refuseSecrets(name, ...) end
    return call(...)
  end
end
for _, name in ipairs(UNTAINTED_ONLY) do C_UnitAuras[name] = untaintedOnly(name, C_UnitAuras[name]) end

-- The rest of the game calls the harness models that Blizzard_APIDocumentationGenerated tags SecretArguments =
-- "AllowedWhenUntainted" or "NotAllowed" on both clients (forever and live, every argument but a LuaValueReference
-- one): addon code that hands one a secret gets the same error. The docs set them apart from the calls made to take a
-- secret from addon code, which carry "AllowedWhenTainted" (UnitName, C_Spell.GetSpellInfo, AbbreviateNumbers,
-- C_StringUtil.*); issecretvalue, whose argument is a LuaValueReference, is left out. Listed from the docs of both
-- clients against the names the harness defines (the six C_UnitAuras calls above keep their own wrapper). Five are
-- Forever's alone, AllowedWhenUntainted there and absent from Retail's documents: C_Item.GetWeaponEnchantInfo,
-- C_SkillInfo.GetSkillLineInfoByID, C_SwingTimer.EnableRangeCheck, C_SwingTimer.IsTargetWithinSwingRange and
-- UnitDefenseSkill (the five C_CVar names are NotAllowed on both).
local UNTAINTED_ARGS = {
  "C_ActionBar.EnableActionRangeCheck", "C_ActionBar.GetActionText", "C_ActionBar.GetActionTexture",
  "C_ActionBar.HasAction", "C_ActionBar.IsEquippedAction", "C_ActionBar.PutActionInSlot",
  "C_AddOns.GetAddOnMetadata", "C_AddOns.IsAddOnLoaded", "C_AddOns.LoadAddOn",
  "C_AuctionHouse.CalculateCommodityDeposit", "C_AuctionHouse.CalculateItemDeposit",
  "C_AuctionHouse.CanCancelAuction", "C_AuctionHouse.CancelAuction", "C_AuctionHouse.ConfirmPostCommodity",
  "C_AuctionHouse.ConfirmPostItem", "C_AuctionHouse.GetAvailablePostCount", "C_AuctionHouse.GetCancelCost",
  "C_AuctionHouse.GetCommoditySearchResultInfo", "C_AuctionHouse.GetItemCommodityStatus",
  "C_AuctionHouse.GetItemKeyFromItem", "C_AuctionHouse.GetItemKeyInfo", "C_AuctionHouse.GetItemSearchResultInfo",
  "C_AuctionHouse.GetNumCommoditySearchResults", "C_AuctionHouse.GetNumItemSearchResults",
  "C_AuctionHouse.GetReplicateItemInfo", "C_AuctionHouse.GetReplicateItemLink",
  "C_AuctionHouse.HasFullCommoditySearchResults", "C_AuctionHouse.HasFullItemSearchResults",
  "C_AuctionHouse.IsSellItemValid", "C_AuctionHouse.MakeItemKey", "C_AuctionHouse.PlaceBid",
  "C_AuctionHouse.PostCommodity", "C_AuctionHouse.PostItem", "C_AuctionHouse.QueryOwnedAuctions",
  "C_AuctionHouse.RequestMoreCommoditySearchResults", "C_AuctionHouse.RequestMoreItemSearchResults",
  "C_AuctionHouse.SearchForItemKeys", "C_AuctionHouse.SendBrowseQuery", "C_AuctionHouse.SendSearchQuery",
  "C_AuctionHouse.SendSellSearchQuery", "C_AuctionHouse.StartCommoditiesPurchase", "C_CVar.GetCVar",
  "C_CVar.GetCVarBitfield", "C_CVar.GetCVarBool", "C_CVar.SetCVar", "C_CVar.SetCVarBitfield",
  "C_CampaignInfo.GetCampaignChapterInfo", "C_CampaignInfo.GetCampaignID", "C_CampaignInfo.GetCampaignInfo",
  "C_CampaignInfo.GetCurrentChapterID", "C_CampaignInfo.IsCampaignQuest", "C_ChallengeMode.GetAffixInfo",
  "C_ChallengeMode.GetMapUIInfo", "C_ChatBubbles.GetAllChatBubbles", "C_ChatInfo.SendChatMessage",
  "C_ClickBindings.ExecuteBinding", "C_ClickBindings.GetBindingType", "C_ClickBindings.SetProfileByInfo",
  "C_Container.GetContainerItemInfo", "C_Container.GetContainerItemQuestInfo",
  "C_Container.GetContainerNumFreeSlots", "C_Container.GetContainerNumSlots", "C_Container.UseContainerItem",
  "C_ContentTracking.GetCurrentTrackingTarget", "C_ContentTracking.GetObjectiveText", "C_ContentTracking.GetTitle",
  "C_ContentTracking.GetTrackedIDs", "C_ContentTracking.StopTracking", "C_DamageMeter.GetCombatSessionFromType",
  "C_DamageMeter.GetSessionDurationSeconds", "C_EventUtils.IsEventValid", "C_GossipInfo.SelectActiveQuest",
  "C_GossipInfo.SelectAvailableQuest", "C_GossipInfo.SelectOption", "C_GossipInfo.SelectOptionByIndex",
  "C_Item.DoesItemExist", "C_Item.GetDetailedItemLevelInfo", "C_Item.GetItemCount", "C_Item.GetItemID",
  "C_Item.GetItemIcon", "C_Item.GetItemIconByID", "C_Item.GetItemInfo", "C_Item.GetItemInfoInstant",
  "C_Item.GetItemQualityColor", "C_Item.GetItemStats", "C_Item.GetStackCount", "C_Item.GetWeaponEnchantInfo",
  "C_Item.IsEquippableItem", "C_MajorFactions.GetMajorFactionData", "C_MajorFactions.HasMaximumRenown", "C_Map.GetBestMapForUnit",
  "C_Map.GetPlayerMapPosition", "C_MerchantFrame.GetItemInfo", "C_MerchantFrame.IsMerchantItemRefundable",
  "C_NeighborhoodInitiative.GetInitiativeTaskInfo", "C_NeighborhoodInitiative.RemoveTrackedInitiativeTask",
  "C_PartyInfo.DoCountdown", "C_PerksActivities.GetPerksActivityInfo",
  "C_PerksActivities.RemoveTrackedPerksActivity", "C_PlayerInfo.CanUseItem",
  "C_QuestInfoSystem.GetQuestRewardSpellInfo", "C_QuestInfoSystem.GetQuestRewardSpells", "C_QuestLog.AddQuestWatch",
  "C_QuestLog.GetDistanceSqToQuest", "C_QuestLog.GetInfo", "C_QuestLog.GetLogIndexForQuestID",
  "C_QuestLog.GetQuestDifficultyLevel", "C_QuestLog.GetQuestIDForQuestWatchIndex",
  "C_QuestLog.GetQuestIDForWorldQuestWatchIndex", "C_QuestLog.GetQuestObjectives",
  "C_QuestLog.GetQuestRewardCurrencies", "C_QuestLog.GetQuestWatchType", "C_QuestLog.GetTimeAllowed",
  "C_QuestLog.IsComplete", "C_QuestLog.IsFailed", "C_QuestLog.IsPushableQuest", "C_QuestLog.IsQuestFlaggedCompleted",
  "C_QuestLog.IsRepeatableQuest", "C_QuestLog.IsWorldQuest", "C_QuestLog.RemoveQuestWatch",
  "C_QuestLog.RemoveWorldQuestWatch", "C_QuestLog.SetSelectedQuest", "C_QuestLog.UnitIsRelatedToActiveQuest",
  "C_Reputation.IsMajorFaction", "C_ScenarioInfo.GetCriteriaInfo", "C_ScenarioInfo.GetScenarioStepInfo",
  "C_Secrets.CanCompareUnitTokens", "C_Secrets.ShouldUnitAuraInstanceBeSecret",
  "C_Secrets.ShouldUnitThreatValuesBeSecret", "C_SkillInfo.GetSkillLineInfoByID",
  "C_SpecializationInfo.GetActiveSpecGroup", "C_SpecializationInfo.GetSpecialization",
  "C_SpecializationInfo.GetSpecializationInfo", "C_Spell.PickupSpell", "C_SpellBook.GetSpellBookItemInfo",
  "C_SpellBook.GetSpellBookItemName", "C_SpellBook.GetSpellBookSkillLineInfo", "C_SpellBook.IsSpellInSpellBook",
  "C_SpellBook.IsSpellKnown", "C_SwingTimer.EnableRangeCheck", "C_SwingTimer.IsTargetWithinSwingRange",
  "C_TaskQuest.GetQuestInfoByQuestID", "C_TaskQuest.GetQuestZoneID", "C_Texture.GetAtlasInfo", "C_Timer.After",
  "C_Timer.NewTicker", "C_Timer.NewTimer", "C_TooltipInfo.GetUnit", "C_TradeSkillUI.GetProfessionInfoBySkillLineID",
  "C_TradeSkillUI.GetRecipeSchematic", "C_TradeSkillUI.GetRecipesTracked", "C_TradeSkillUI.OpenRecipe",
  "C_TradeSkillUI.SetRecipeTracked", "C_UIWidgetManager.GetAllWidgetsBySetID",
  "C_UIWidgetManager.GetScenarioHeaderDelvesWidgetVisualizationInfo", "C_UnitAuras.AddPrivateAuraAnchor",
  "C_UnitAuras.RemovePrivateAuraAnchor", "C_WeeklyRewards.GetActivities", "CanBeRaidTarget", "GetCombatRating",
  "GetCombatRatingBonus", "GetComboPoints", "GetPowerRegenForPowerType", "GetRaidTargetIndex", "GetRealZoneText",
  "GetRuneCooldown", "GetStringFromModifiers", "GetTotemDuration", "GetTotemInfo", "GetUnitChargedPowerPoints",
  "GetUnitEmpowerHoldAtMaxTime", "GetUnitEmpowerStageDuration", "SetPortraitTexture", "SetRaidTarget",
  "SetUnitCursorTexture", "UnitAffectingCombat", "UnitCastingInfo", "UnitChannelInfo", "UnitClass",
  "UnitClassification", "UnitDefenseSkill", "UnitDetailedThreatSituation", "UnitEffectiveLevel", "UnitExists",
  "UnitFactionGroup", "UnitGUID", "UnitGetDetailedHealPrediction", "UnitGetIncomingHeals", "UnitGetTotalAbsorbs",
  "UnitGroupRolesAssigned", "UnitHealth", "UnitHealthMax", "UnitHealthMissing", "UnitHealthPercent", "UnitHonor",
  "UnitHonorLevel", "UnitHonorMax", "UnitInRange", "UnitIsAFK", "UnitIsConnected", "UnitIsDeadOrGhost",
  "UnitIsFeignDeath", "UnitIsGhost", "UnitIsGroupAssistant", "UnitIsGroupLeader", "UnitIsPlayer", "UnitIsTapDenied",
  "UnitIsUnit", "UnitLevel", "UnitNameplateShowsWidgetsOnly", "UnitOnTaxi", "UnitPartialPower",
  "UnitPlayerControlled", "UnitPower", "UnitPowerDisplayMod", "UnitPowerMax", "UnitPowerMissing",
  "UnitPowerPercent", "UnitPowerType", "UnitQuestTrivialLevelRange", "UnitReaction", "UnitStagger",
  "UnitThreatSituation", "UnitXP", "UnitXPMax"
}

-- A call that refuses a secret argument from addon code, at the addon's line; the game's and the tests' code pass.
local function secretArgsRefused(name, call)
  -- The call as the client runs it.
  local wrapped = function(...)
    local i = __wfgSecretAt(...)
    if i then
      local at = callerOf(1)
      if byAddon(at) then error(string.format("%s: bad argument #%d to '?' (Usage: %s(). Secret values are only allowed during untainted execution for this argument.)", where(at), i, name), 0) end
    end
    return call(...)
  end
  stub.transparent[wrapped] = true
  return ruled(wrapped)
end

-- Wraps each listed call the client has (a Retail world's own stubs included): lua-harness.mjs runs it before the
-- addon loads, and again at login over any stand-in a test's env put in a listed call's place (helpers.mjs UNITS_ENV,
-- PLATE_ENV and the like), so a stand-in refuses a secret too. A call already wrapped is kept, so a second run adds nothing.
function world.refuseSecretArgs()
  for _, name in ipairs(UNTAINTED_ARGS) do
    local space, key = name:match("^(.-)%.?([^.]+)$")
    local holder = space == "" and _G or _G[space]
    local call = type(holder) == "table" and rawget(holder, key)
    if type(call) == "function" and not wrappedByRule[call] then rawset(holder, key, secretArgsRefused(name, call)) end
  end
end

-- Secret geometry ---------------------------------------------------------------------------
-- The client hides a region's position and size from addons when they come from a
-- secret: a status bar's fill while its value is secret, a font string showing secret
-- text, and anything anchored to one of those. Reading them gives secrets, and
-- arithmetic or comparison on them fails. stub.secretGeometry turns this on:
--   "derived"  the regions above;
--   "strict"   those, and every frame of the game's but UIParent (code that measures
--              the game's frames fails: anchor to them instead).
-- Whatever the mode, a region whose anchoring the client made secret (wow-aspects.lua: a secret the
-- game's code gave SetPoint or SetSize, a secret texture, or world.holdSecret(w, "Anchoring")) answers
-- with secrets, and so does anything anchored to it, until its points are cleared.

-- The getters that answer with a secret when a region's geometry is (each SecretWhenAnchoringSecret in
-- the client's API documentation; wow-aspects.lua adds GetPoint, GetPointByName and the font string's other measures).
-- IsMouseOver is one too: Blizzard_APIDocumentationGenerated/SimpleScriptRegionAPIDocumentation.lua (forever :507-509,
-- live :483-485), so a truth test on it in the addon's code raises while the region's anchoring is secret.
local GEOMETRY = { "GetLeft", "GetRight", "GetTop", "GetBottom", "GetCenter", "GetRect", "GetWidth", "GetHeight", "GetSize", "GetScaledRect", "GetStringWidth", "GetUnboundedStringWidth", "IsMouseOver" }

-- Whether a value is a secret (the global, which a test may replace).
local function isSecret(v)
  return issecretvalue(v) == true
end

-- A status bar's fill while the bar's value or range is a secret.
local function secretFill(w)
  local bar = rawget(w, "__parent")
  return bar ~= nil and rawget(bar, "__barTexture") == w and (isSecret(bar.__value) or isSecret(bar.__min) or isSecret(bar.__max))
end

-- Whether a region's own geometry is secret: anchoring the client made secret, or a secret fill, secret text,
-- or (strict) a game frame. The "anchors" mode is only the first (wow-aspects.lua turns it on).
local function secretItself(w)
  if rawget(w, "__anchorSecret") then return true end
  local mode = stub.secretGeometry
  if mode == "anchors" then return false end
  if w.__kind == "FontString" and isSecret(w.__text) then return true end
  if secretFill(w) then return true end
  return mode == "strict" and rawget(w, "__byGame") == true and w ~= UIParent
end

local secretGeometry

-- Whether anything a region is anchored to (its parent when it has no anchor) has secret geometry.
local function secretAnchor(w, depth)
  if next(w.__points) == nil then return secretGeometry(w.__parent, depth + 1) end
  for _, p in pairs(w.__points) do
    if p.rel ~= w and secretGeometry(p.rel, depth + 1) then return true end
  end
  return false
end

-- Whether a region's geometry is secret: its own, or through what it is anchored to.
function secretGeometry(w, depth)
  if type(w) ~= "table" or w == UIParent or depth > 32 then return false end
  return secretItself(w) or secretAnchor(w, depth)
end

-- Whether a region's geometry is secret now (the harness's own tests ask).
stub.secretGeometryOf = function(w) return secretGeometry(w, 0) end

-- Inside a getter the layout reads true values (one getter calls another).
local rawDepth = 0

-- Runs a getter with true values inside it.
local function rawCall(get, w, ...)
  rawDepth = rawDepth + 1
  local out = pack(pcall(get, w, ...))
  rawDepth = rawDepth - 1
  if not out[1] then error(out[2], 0) end
  return unpackN(out, 2, out.n)
end

-- Each value as a secret; nil stays nil (a region with no rect has no position).
local function hidden(...)
  local out = pack(...)
  for i = 1, out.n do
    if out[i] ~= nil then out[i] = world.secret(out[i]) end
  end
  return unpackN(out, 1, out.n)
end

-- A geometry getter that answers with secrets while the region's geometry is secret.
local function secretGetter(get)
  return function(self, ...)
    if rawDepth > 0 or not stub.secretGeometry then return get(self, ...) end
    if not secretGeometry(self, 0) then return rawCall(get, self, ...) end
    return hidden(rawCall(get, self, ...))
  end
end
for _, name in ipairs(GEOMETRY) do rewrap(name, secretGetter) end
stub.secretGetter = secretGetter

-- How far a scroll frame scrolls is worked out from true heights.
rewrap("GetVerticalScrollRange", function(get) return function(self) return rawCall(get, self) end end)

-- Turns secret geometry on ("derived" or "strict") or off (nil, false).
function world.secretGeometry(mode)
  assert(mode == nil or mode == false or mode == "derived" or mode == "strict", "secretGeometry: derived, strict or off")
  stub.secretGeometry = mode or (stub.anchorSecrets and "anchors") or nil
end

-- Forbidden objects ------------------------------------------------------------------------
-- The client closes some of its own frames to addons: a friendly nameplate in an instance, a
-- chat bubble there, the aura buttons on such a plate. IsForbidden answers true, and every other
-- method raises when addon code calls it (harness and test code still reach the frame).
-- world.forbid(frame) closes one of the game's frames that way, with every game widget under it;
-- the addon's own frames under it stay open, as the addon made them.
local FORBIDDEN = "Attempt to access forbidden object from code tainted by an AddOn"

-- Whether w is top or sits under it.
local function under(w, top)
  local p = w
  while p do
    if p == top then return true end
    p = rawget(p, "__parent")
  end
  return false
end

-- A method that refuses addon code as a forbidden object does.
local function refusing(orig)
  return function(self, ...)
    if byAddon(callerOf(1)) then error(FORBIDDEN, 2) end
    return orig(self, ...)
  end
end

-- The names a widget kind lists (wow-stub.lua keeps each list behind a watching proxy).
local function listedNames(kind)
  local listed = __wfgWidgetApi.methods[kind] or {}
  local meta = getmetatable(listed)
  return meta and meta.__index or listed
end

-- The two methods a closed or held object still answers the addon: IsForbidden, and CanBeAccessedInContext, which
-- answers false "when execution is tainted and the object is forbidden or enforcing access restrictions"
-- (Blizzard_APIDocumentationGenerated/SimpleFrameScriptObjectAPIDocumentation.lua:43-57, both clients).
local ALWAYS_ANSWERED = { IsForbidden = true, CanBeAccessedInContext = true }

-- One game widget closed: IsForbidden says so, CanBeAccessedInContext says no to the addon, every other listed method
-- refuses it.
local function close(w)
  for name in pairs(listedNames(w.__kind)) do
    if not ALWAYS_ANSWERED[name] and type(w[name]) == "function" then rawset(w, name, refusing(w[name])) end
  end
  rawset(w, "IsForbidden", function() return true end)
  rawset(w, "CanBeAccessedInContext", function() return not byAddon(callerOf(1)) end)
end

-- Closes a game frame and the game's widgets under it to addons (a test's instance plate).
function world.forbid(frame)
  for _, w in ipairs(stub.frames) do
    if rawget(w, "__byGame") and under(w, frame) then close(w) end
  end
end

-- Access restrictions ----------------------------------------------------------------------
-- The client also holds some of its frames back for a while: an aura container and its buttons deny tainted
-- access while aura information is secret (Enum.ScriptObjectAccessRestriction.DenyTaintedAccessWhenAurasAreSecret,
-- SimpleFrameScriptObjectConstantsDocumentation.lua). IsForbidden still answers false then, every other method
-- raises as a forbidden object's does, and CanBeAccessedInContext (SimpleFrameScriptObjectAPIDocumentation.lua:45
-- on both clients) answers false to addon code. world.holdAccess(frame) holds a frame and every widget under
-- it that way, the addon's own included (a texture it put on a held button hangs from that button);
-- world.releaseAccess(frame) lets them go again, as the end of a fight does.
local held = setmetatable({}, { __mode = "k" })

-- Aura buttons that carry the container's restriction (DenyTaintedAccessWhenAurasAreSecret): denied whenever aura
-- information is secret, whatever a test held (stub.auraButtonMade below).
local restricted = setmetatable({}, { __mode = "k" })

-- Whether addon code is denied this object now: held, or restricted while aura information is secret.
local function denied(w)
  return held[w] == true or (restricted[w] == true and world.aurasSecret == true)
end

-- Whether the current Lua may reach this object: false for addon code while the object is denied.
function methods:CanBeAccessedInContext()
  return not (denied(self) and byAddon(callerOf(1)))
end

-- A method that refuses addon code while its widget is denied, and runs as it was otherwise. The copy only passes the
-- call on (stub.transparent), so the method under it still sees the addon as its caller.
local function refusingWhileHeld(orig)
  -- The refusing copy.
  local copy = function(self, ...)
    if denied(self) and byAddon(callerOf(1)) then error(FORBIDDEN, 2) end
    return orig(self, ...)
  end
  stub.transparent[copy] = true
  return copy
end

-- The refusing copies a hold put on each held widget, by name: { fn = the copy, prev = the raw value it covered }.
local heldCopies = setmetatable({}, { __mode = "k" })

-- One widget held: every listed method but the two that always answer refuses the addon until it is released. The
-- copies are taken from the methods as they are now, so a release takes them off again (a method wrapped later, as
-- wow-aspects.lua wraps a getter the first time an aspect is held, then reaches the widget).
local function hold(w)
  if held[w] then return end
  held[w] = true
  local copies = {}
  for name in pairs(listedNames(w.__kind)) do
    if not ALWAYS_ANSWERED[name] and type(w[name]) == "function" then
      copies[name] = { fn = refusingWhileHeld(w[name]), prev = rawget(w, name) }
      rawset(w, name, copies[name].fn)
    end
  end
  heldCopies[w] = copies
end

-- One widget let go: each copy its hold put on it comes off, back to what it covered, unless something replaced the
-- copy since (world.forbid's refusals stay).
local function release(w)
  held[w] = nil
  for name, copy in pairs(heldCopies[w] or {}) do
    if rawget(w, name) == copy.fn then rawset(w, name, copy.prev) end
  end
  heldCopies[w] = nil
end

-- Holds a frame and every widget under it back from addons (aura information turned secret).
function world.holdAccess(frame)
  for _, w in ipairs(stub.frames) do
    if under(w, frame) then hold(w) end
  end
end

-- A button an aura container makes while it is held is held too, once its initializeFrame has run: the client applies
-- the container's access restriction to each new frame right after the post-creation callback
-- (Blizzard_AuraContainer/Blizzard_AuraContainerFrameProviders.lua:79-86, Blizzard_AuraContainerUtil.lua:403-419,
-- both clients).
--
-- And every button a container makes carries that restriction for good, the container itself none: each group's frame
-- provider and each aura slot frame is made with accessRestrictions = DenyTaintedAccessWhenAurasAreSecret
-- (Blizzard_CustomAuraContainer.lua:298 AddAuraGroup and :781 CreateAuraSlotFrame, Blizzard_AuraContainerShared.lua:108),
-- applied by ApplyAccessRestrictions at once when the player is logged in, else at PLAYER_ENTERING_WORLD
-- (Blizzard_AuraContainerUtil.lua:403-419). So the button refuses addon code whenever aura information is secret
-- (world.aurasSecret: C_Secrets.ShouldAurasBeSecret), in a fight or out of one (a battleground, an encounter, a keystone
-- run), with no test asking. Only the button: whether the restriction reaches the regions an addon hangs on it is not
-- in the source (game sheet). The harness's login listener runs before the addon's, so a button made at load is
-- restricted before the addon's own PLAYER_ENTERING_WORLD handler runs (the client does not say which runs first).
local pendingRestrict, loggedIn = {}, false

-- The method a restricted button runs for a name, looked up at call time, so a getter wrapped later still reaches it.
local function liveMethod(w, name)
  local own = rawget(w, name)
  if own then return own end
  -- The method as the widget resolves it now.
  local live = function(self, ...)
    local index = getmetatable(self).__index
    local method = type(index) == "function" and index(self, name) or index[name]
    return method(self, ...)
  end
  stub.transparent[live] = true
  return live
end

-- Puts the restriction on one button: every listed method but the two that always answer refuses the addon while denied.
-- A button that is held now is let go first and held again after, so the hold's copies sit over the restriction and a
-- release takes them off again (under them, the restriction would pin the hold's copies for good).
local function restrict(w)
  local wasHeld = held[w]
  if wasHeld then release(w) end
  restricted[w] = true
  for name in pairs(listedNames(w.__kind)) do
    if not ALWAYS_ANSWERED[name] and type(w[name]) == "function" then rawset(w, name, refusingWhileHeld(liveMethod(w, name))) end
  end
  if wasHeld then hold(w) end
end

-- Holds a new button as its held container is, and restricts it now or when the player enters the world.
function stub.auraButtonMade(container, button)
  if held[container] then world.holdAccess(button) end
  if loggedIn then restrict(button) else pendingRestrict[#pendingRestrict + 1] = button end
end

-- Logged in from PLAYER_LOGIN on; the buttons made before then are restricted at PLAYER_ENTERING_WORLD, before any
-- frame hears it (the harness watches its own event dispatch rather than making a frame of its own).
local function watchLogin(event)
  if event == "PLAYER_LOGIN" or event == "PLAYER_ENTERING_WORLD" then loggedIn = true end
  if event ~= "PLAYER_ENTERING_WORLD" then return end
  for _, w in ipairs(pendingRestrict) do restrict(w) end
  pendingRestrict = {}
end
local fireEvent = stub.fire
-- The stub's event dispatch, with the login watch first.
function stub.fire(event, ...)
  watchLogin(event)
  return fireEvent(event, ...)
end

-- Lets a held frame and everything under it go again (aura information is plain again).
function world.releaseAccess(frame)
  local let = {}
  for w in pairs(held) do
    if under(w, frame) then let[#let + 1] = w end
  end
  for _, w in ipairs(let) do release(w) end
end

-- Moves ------------------------------------------------------------------------------------
-- Every call addon code makes that moves gold, an item, a mail or an auction is recorded in world.moves as
-- { call, at } (at: "Modules/MailTools.lua:205"), so a scenario can assert that nothing moved (an answer
-- given after the merchant closed, a question answered in a fight). The harness wraps the calls as the
-- player logs in (lua-harness.mjs login), so a test's own stand-in set up before login is watched too.
local MOVES = {
  { nil, "TakeInboxMoney" }, { nil, "TakeInboxItem" }, { nil, "ReturnInboxItem" }, { nil, "DeleteInboxItem" },
  { nil, "AutoLootMailItem" }, { nil, "SendMail" }, { nil, "BuyMerchantItem" }, { nil, "BuybackItem" },
  { "C_Container", "UseContainerItem" }, { "C_AuctionHouse", "CancelAuction" }, { "C_AuctionHouse", "PostItem" },
  { "C_AuctionHouse", "PostCommodity" }, { "C_AuctionHouse", "PlaceBid" }, { "C_AuctionHouse", "ConfirmCommoditiesPurchase" },
}
world.moves = {}
local watched = setmetatable({}, { __mode = "k" })

-- A move call that notes addon code's calls, then makes them.
local function noted(name, call)
  -- The call itself, noted first when addon code made it.
  local wrapped = function(...)
    local at = callerOf(1)
    if byAddon(at) then world.moves[#world.moves + 1] = { call = name, at = where(at) } end
    return call(...)
  end
  watched[wrapped] = true
  return wrapped
end

-- Wraps each move call the client (or a test's stand-in) has now; a call already wrapped is left as it is.
function world.watchMoves()
  for _, m in ipairs(MOVES) do
    local holder = m[1] and _G[m[1]] or _G
    local call = type(holder) == "table" and rawget(holder, m[2])
    if type(call) == "function" and not watched[call] then rawset(holder, m[2], noted((m[1] and m[1] .. "." or "") .. m[2], call)) end
  end
end
