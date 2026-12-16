// Shared helpers for the Lua harness tests (scripts/tests/*.test.mjs): a
// logged-in addon, chat and theme-color checks, and the TEST-ONLY game
// environments cases build on.

import fs from "node:fs";
import path from "node:path";
import { expect } from "vitest";
import { ENGINE, createAddon, root } from "../lib/lua-harness.mjs";
import { SCOPE_FILE, modulesOffLua, scopeFor } from "../lib/login-scope.mjs";
import { relFile } from "../lib/suite-timing.mjs";

// Tests that cause an error on purpose name it, so the error guard (setup.mjs) lets it stand.
export { expectErrors } from "../lib/error-guard.mjs";

// The deliberate aura-container fallback notice. It stays in ns.errors by the user's
// decision D-06, so a test whose client lacks AuraContainer names it with expectErrors.
export const AURA_FALLBACK = /^aura containers \(using Vanguard's own icons\): wow-world\.lua:\d+: CreateFrame: unknown frame type AuraContainer$/;

// The text of Lua's error for indexing a nil `kind` ("field", "local", "global", "upvalue") called `name`, as the
// engine running words it: the game's Lua 5.1 says "attempt to index field 'x' (a nil value)", the 5.3 VM
// "attempt to index a nil value (field 'x')".
export const indexedNil = (kind, name) => (ENGINE === "wasm" ? `attempt to index ${kind} '${name}' (a nil value)` : `attempt to index a nil value (${kind} '${name}')`);

// A length in UI units rounded to whole screen pixels at UIParent's scale now, as the theme
// rounds sizes and offsets (T.PixelRound; with even, an even number of pixels).
export const px = (addon, n, even = false) => addon.eval(`return ns.Theme.PixelRound(UIParent, ${n}, ${even})`);

// r, g, b, a of a theme color token, read from the addon.
export const tok = (addon, name) => addon.eval(`return { ns.Theme.RGB("${name}") }`);

// Whether color c matches the theme token `name` in r, g and b.
export const isTok = (addon, c, name) => {
  const t = tok(addon, name);
  return Array.isArray(c) && [0, 1, 2].every((i) => Math.abs(c[i] - t[i]) < 1e-6);
};

// How many grid lines the player sees: visible one-pixel (T.Pixel) textures spanning the whole screen, across or down.
export const gridLines = (addon) => addon.frames('w.__kind == "Texture" and w:IsVisible() and ((w:GetWidth() == ns.Theme.Pixel(w:GetParent()) and w:GetHeight() == UIParent:GetHeight()) or (w:GetHeight() == ns.Theme.Pixel(w:GetParent()) and w:GetWidth() == UIParent:GetWidth()))').length;

// Enters or leaves combat (leaving fires PLAYER_REGEN_ENABLED, which runs queued work).
export function setCombat(addon, on) {
  addon.eval(`__wfgStub.inCombat = ${on}`);
  if (!on) addon.fire("PLAYER_REGEN_ENABLED");
}

// An account that has finished first-run setup, and a character that has played on it, so the
// wizard stays shut in cases about other things (a case's own VanguardDB or VanguardCharDB replaces them).
export const SETUP_DONE = "VanguardDB = { version = 2, profiles = {}, setupDone = true }\nVanguardCharDB = {}\n";

// The scope data (which test files log in with the six heavy modules off), read once.
const SCOPE_DATA = JSON.parse(fs.readFileSync(path.join(root, SCOPE_FILE), "utf8"));

// The running case as { file, key }: its file relative to the repo root with forward slashes, and
// its describe chain and title joined by " > " (the shape the scope data and the JSON report use).
// Outside a running case the key is undefined.
export function runningCase() {
  const { testPath, currentTestName } = expect.getState();
  return { file: testPath ? relFile(root, testPath) : undefined, key: currentTestName };
}

// The Lua that turns the heavy modules off for the running case: empty (a full login) unless the
// data scopes it, or VG_LOGIN_SCOPE says probe; VG_LOGIN_SCOPE=full always gives the empty text.
function scopeLua() {
  return modulesOffLua(scopeFor({ mode: process.env.VG_LOGIN_SCOPE, ...runningCase(), data: SCOPE_DATA }));
}

// A logged-in addon; extra Lua runs before login (e.g. a module or a skin).
// firstRun: a brand-new account (no SavedVariables unless given), so setup opens.
// client: Lua run before the addon's files load (RETAIL_CLIENT from the harness). blackout: the blackout plan
// (blackoutPlanLua in scripts/lib/blackout.mjs), for a run that hides what the docs let the client hide.
// The six heavy modules are off for a case the scope data lists (see scripts/lib/login-scope.mjs).
export function loggedIn(extra = "", { firstRun = false, savedVariables = "", client = "", blackout = "" } = {}) {
  const addon = createAddon({ client, blackout, savedVariables: (firstRun ? savedVariables : SETUP_DONE + savedVariables) + scopeLua() });
  if (extra) addon.eval(extra);
  addon.login();
  return addon;
}

// Puts the panels' corners back to square (rounded is the default since the style guide), for a test of how a panel is
// built that reads its square geometry; the rounded look has its own tests.
export const squareCorners = (addon) => addon.eval('ns.Theme.Settings().corners = "square" ns.Theme.Refresh()');
// The same from the start, as saved variables (loggedIn's savedVariables): no frame is ever rounded.
export const SQUARE_SAVED = 'VanguardDB.profiles.Default = { theme = { corners = "square", roundedDefault = true } }\n';

// Whether any chat line matches re.
export const chatHas = (addon, re) => Array.from(addon.chat()).some((line) => re.test(line));

// TEST-ONLY units. A secret is a table: Lua errors on arithmetic or
// comparison with it, so any math the addon did on a secret would fail here.
export const UNITS_ENV = `
  __units = {
    player = { name = "<name>", hp = 900, maxhp = 1000, power = 50, maxpower = 100, ptype = "MANA", player = true, class = "MAGE" },
    target = { name = "TEST-ONLY Boar", hp = { __secret = true }, maxhp = { __secret = true }, power = 0, maxpower = 0, ptype = "RAGE", reaction = 2 },
    party1 = { name = "TEST-ONLY Friend", hp = 0, maxhp = 500, power = 0, maxpower = 0, ptype = "ENERGY", player = true, class = "ROGUE", dead = true },
  }
  local function u(unit) return __units[unit] end
  issecretvalue = function(v) return __wfgRawType(v) == "table" and rawget(v, "__secret") == true end
  UnitExists = function(unit) return u(unit) ~= nil end
  UnitName = function(unit) return u(unit) and u(unit).name end
  UnitHealth = function(unit) return u(unit).hp end
  UnitHealthMax = function(unit) return u(unit).maxhp end
  -- The percent the health above gives, through a curve when one is passed; hidden health gives a hidden answer.
  UnitHealthPercent = function(unit, _, curve)
    local x = u(unit)
    if issecretvalue(x.hp) or issecretvalue(x.maxhp) then return { __secret = true } end
    local fraction = x.maxhp > 0 and x.hp / x.maxhp or 0
    if type(curve) == "table" and curve.Evaluate then return curve:Evaluate(fraction) end
    return fraction
  end
  UnitPower = function(unit) return u(unit).power end
  UnitPowerMax = function(unit) return u(unit).maxpower end
  UnitPowerType = function(unit) return 0, u(unit).ptype end
  UnitIsPlayer = function(unit) return u(unit) and u(unit).player == true end
  UnitClass = function(unit) return "Class", u(unit).class end
  UnitReaction = function(unit) return u(unit).reaction end
  UnitIsDeadOrGhost = function(unit) return u(unit).dead == true end
  UnitIsConnected = function() return true end
  AbbreviateNumbers = function(v) if issecretvalue(v) then return { __secret = true, text = true } end return tostring(v) end
  RegisterUnitWatch = function(f) f.__watched = true end
  RAID_CLASS_COLORS = { MAGE = { r = 0.25, g = 0.78, b = 0.92 }, ROGUE = { r = 1, g = 0.96, b = 0.41 } }
  PowerBarColor = { MANA = { r = 0, g = 0, b = 1 }, RAGE = { r = 1, g = 0, b = 0 } }
  PlayerFrame = CreateFrame("Frame", "PlayerFrame", UIParent)
  PlayerFrame:RegisterEvent("UNIT_HEALTH")
`;

// Saved variables with the raid frames module off (so UnitFrames builds its own party frames).
export const NO_RAID = { savedVariables: "VanguardDB = { profiles = { Default = { modules = { RaidFrames = false } } } }" };

// TEST-ONLY action slots and bindings. Slot 3's cooldown is secret.
export const ACTIONS_ENV = `
  GetActionCooldownDuration = nil
  __actions = {
    [1] = { tex = "TEST-ONLY-A", count = 0, usable = true, current = true },
    [2] = { tex = "TEST-ONLY-B", count = 5, usable = false, noPower = true },
    [3] = { tex = "TEST-ONLY-C", count = 0, usable = false, cd = { { __secret = true }, { __secret = true } } },
    [73] = { tex = "TEST-ONLY-PAGE7", count = 0, usable = true },
  }
  local function a(slot) return __actions[slot] or {} end
  issecretvalue = function(v) return __wfgRawType(v) == "table" and rawget(v, "__secret") == true end
  GetActionTexture = function(slot) return a(slot).tex end
  C_ActionBar.GetActionTexture = GetActionTexture
  GetActionCount = function(slot) return a(slot).count or 0 end
  IsUsableAction = function(slot) return a(slot).usable == true, a(slot).noPower == true end
  IsCurrentAction = function(slot) return a(slot).current == true end
  IsAutoRepeatAction = function() return false end
  GetActionCooldown = function(slot) local cd = a(slot).cd or { 0, 0 } return cd[1], cd[2] end
  C_ActionBar.IsEquippedAction = function(slot) return a(slot).equipped == true end
  C_ActionBar.HasAction = function(slot) return __actions[slot] ~= nil end
  PickupAction = function(slot) __picked = slot end
  PlaceAction = function(slot) __placed = slot end
  __binds = { ACTIONBUTTON1 = { "1" }, ACTIONBUTTON2 = { "SHIFT-2" }, MULTIACTIONBAR1BUTTON1 = { "CTRL-BUTTON4" } }
  GetBindingKey = function(cmd) return unpack(__binds[cmd] or {}) end
  __overrides = {}
  __owners = {}
  ClearOverrideBindings = function(owner) for k in pairs(__overrides) do if __owners[k] == owner then __overrides[k] = nil end end end
  SetOverrideBindingClick = function(owner, _, key, name, button) __overrides[key] = name .. ":" .. (button or "LeftButton") __owners[key] = owner end
  RegisterStateDriver = function(frame, state, driver) frame.__states = frame.__states or {}; frame.__states[state] = driver end
  MainMenuBar = CreateFrame("Frame", "MainMenuBar", UIParent)
`;

// Runs bar 1's secure page snippet for page n as the client's state driver does, a frame
// after the stance, form or Shift+number event that asked for it. The restricted environment's HasAction is
// C_ActionBar.HasAction (Blizzard_RestrictedAddOnEnvironment/RestrictedEnvironment.lua:148, both clients).
export const pageBar1 = (addon, n) => addon.eval(`
  local bar, kids = Vanguard_Bar1, {}
  for _, w in ipairs(__wfgStub.frames) do if w.__parent == bar then kids[#kids + 1] = w end end
  local env = { self = { SetAttribute = function() end, GetChildren = function() return unpack(kids) end, GetFrameRef = function(_, label) return bar.__frameRefs and bar.__frameRefs[label] end }, newstate = ${Number(n)}, ipairs = ipairs, newtable = function(...) return { ... } end, HasAction = C_ActionBar.HasAction }
  local page = ns.GetModule("ActionBars").ON_PAGE
  ;(setfenv and setfenv(loadstring(page, "page"), env) or load(page, "page", "t", env))()`);

// One action button's state.
export const button = (addon, bar, i) => addon.eval(`
  local b = Vanguard_Bar${bar}Button${i}
  return { action = b:GetAttribute("action"), type = b:GetAttribute("type"), icon = b.icon.__texture,
    shown = b.icon:IsShown(), count = b.count:GetText(), hotkey = b.hotkey:GetText(),
    color = b.icon.__vertexColor, checked = b:GetChecked(), cooldown = b.cooldown.__cooldown }`);

// TEST-ONLY minimap, chat windows and combined bag, as the client would have them.
export const UI_ENV = `
  UnitExists = function() return false end
  Minimap = CreateFrame("Minimap", "Minimap", UIParent)
  Minimap.ZoomIn = CreateFrame("Button", nil, Minimap)
  MinimapCluster = CreateFrame("Frame", "MinimapCluster", UIParent)
  MinimapCluster.BorderTop = CreateFrame("Frame", nil, MinimapCluster)
  GetMinimapZoneText = function() return "TEST-ONLY Vale" end
  GetZonePVPInfo = function() return "contested" end
  C_Map = { GetBestMapForUnit = function() return 1 end,
    GetPlayerMapPosition = function() return { GetXY = function() return 0.4567, 0.123 end } end }
  NUM_CHAT_WINDOWS = 2
  for i = 1, 2 do
    local f = CreateFrame("ScrollingMessageFrame", "ChatFrame" .. i, UIParent)
    f:SetFont("TEST-ONLY-FONT", 15, "")
    local tab = CreateFrame("Button", "ChatFrame" .. i .. "Tab", UIParent)
    tab.Text = tab:CreateFontString(nil, "OVERLAY")
    tab:SetFontString(tab.Text)
    CreateFrame("EditBox", "ChatFrame" .. i .. "EditBox", UIParent)
  end
  SELECTED_CHAT_FRAME = ChatFrame2
  C_CVar = { SetCVar = function(k, v) __cvars = __cvars or {}; __cvars[k] = v end }
  ContainerFrameCombinedBags = CreateFrame("Frame", "ContainerFrameCombinedBags", UIParent)
  ContainerFrameCombinedBags:Hide()
  __item = CreateFrame("Button", nil, ContainerFrameCombinedBags)
  __item.IconBorder = __item:CreateTexture(nil, "OVERLAY")
  __item.icon = __item:CreateTexture(nil, "ARTWORK")
  ContainerFrameCombinedBags.EnumerateValidItems = function() return ipairs({ __item }) end
`;

// Presses a key on the quest dialog.
export const key = (addon, k) => addon.eval(`Vanguard_QuestDialog.__scripts.OnKeyDown(Vanguard_QuestDialog, "${k}")`);

// The game calls made so far (then forgets them).
export const calls = (addon) => { const c = addon.eval("local c = __calls __calls = {} return c"); return Array.isArray(c) ? c : []; };

// TEST-ONLY numbers for the info strip: head slot 30%, legs 9% worn, 12 free slots, 12g 34s 7c.
export const STRIP_ENV = `
  __dur = { [1] = { 30, 100 }, [7] = { 9, 100 }, [2] = { 0, 0 } }
  GetInventoryItemDurability = function(slot) local d = __dur[slot] if d then return d[1], d[2] end end
  C_Container = { GetContainerNumFreeSlots = function(bag) return bag == 0 and 4 or 2 end }
  __fps, __ammo, __money = 58.7, 412, 123407
  GetFramerate = function() return __fps end
  GetNetStats = function() return 0, 0, 40, 64 end
  GetMoney = function() return __money end
  GetInventoryItemCount = function(unit, slot) return slot == 0 and __ammo or 0 end
  date = function() return "21:04" end
`;

// One info strip block: shown, its text and its color.
export const block = (addon, key) => addon.eval(`local fs = ns.GetModule("InfoStrip").fonts.${key} return { shown = fs:IsShown(), text = fs:GetText(), color = fs.__textColor }`);

// Moves the test clock without running a frame (a long stretch of play).
export const later = (addon, seconds) => addon.eval(`__wfgStub.now = __wfgStub.now + ${seconds}`);

// TEST-ONLY experience and a watched faction.
export const DATA_ENV = `
  UnitXP = function() return 12300 end
  UnitXPMax = function() return 40000 end
  GetXPExhaustion = function() return 5000 end
  UnitLevel = function() return 42 end
  GameRulesUtil = { IsPlayerAtEffectiveMaxLevel = function() return __maxLevel == true end }
  C_Reputation = { GetWatchedFactionData = function() return __faction end }
  __faction = { name = "TEST-ONLY Faction", reaction = 5, currentReactionThreshold = 3000, nextReactionThreshold = 9000, currentStanding = 4200 }
`;

// The data bars' state.
export const bars = (addon) => addon.eval(`local x, r = Vanguard_xpbar, Vanguard_repbar
  return { xpShown = x:IsShown(), xp = x.__value, xpMax = x.__max, rested = x.rested.__width, xpText = x.text:GetText(), xpTextShown = x.text:IsShown(),
    repShown = r:IsShown(), rep = r.__value, repMax = r.__max, repColor = r.__barColor, repText = r.text:GetText() }`);

// TEST-ONLY lookup: the shown control whose label or caption starts with a text, clicked. A row of the options
// window on a tab not shown is shown first (its tab picked, as a player would), when no shown control matches.
// The tabs themselves are never matched (pick one with ns.Options.ShowTab).
export const CLICK_LUA = `
  local function __shownFrame(w)
    local f = w
    while f do if not f.__shown then return false end f = f.__parent end
    return true
  end
  local function __isTab(w)
    for _, v in ipairs(__wfgStub.frames) do
      for _, sheet in ipairs(v.sheets or {}) do if sheet.tab == w then return true end end
    end
  end
  local function __named(w, text)
    local fs = w.label or w.text
    return type(fs) == "table" and type(fs.__text) == "string" and fs.__text:sub(1, #text) == text and w.__scripts.OnClick and not __isTab(w)
  end
  function __find(text)
    for _, w in ipairs(__wfgStub.frames) do
      if __named(w, text) and __shownFrame(w) then return w end
    end
    for _, w in ipairs(__wfgStub.frames) do
      local row = w
      while row and not row.card do row = row.__parent end
      if __named(w, text) and row and ns.Options.RevealRow(row) and __shownFrame(w) then return w end
    end
  end
  function __click(text)
    local w = __find(text)
    if w then w.__scripts.OnClick(w, "LeftButton") end
    return w ~= nil
  end
`;

// TEST-ONLY game click bindings (C_ClickBindings, as the forever ClickBindingsDocumentation has them): the
// game's default profile, plain Left = Target and plain Right = Open menu; __gameClicks can be swapped.
export const GAME_CLICKS_LUA = `
  Enum.ClickBindingType = { None = 0, Spell = 1, Macro = 2, Interaction = 3, PetAction = 4 }
  __gameClicks = { { type = 3, actionID = 1, button = "LeftButton", modifiers = 0 }, { type = 3, actionID = 2, button = "RightButton", modifiers = 0 } }
  C_ClickBindings = { GetProfileInfo = function() return __gameClicks end }
`;

// TEST-ONLY model of what the client's SecureUnitButton_OnClick does with a click on a unit button (from the forever
// branch's SecureTemplates.lua), over GAME_CLICKS_LUA's profile. UNVERIFIED: only the order of the checks is from
// SecureTemplates.lua; the profile's modifier mask is built from the world's modifierBits, which is an unverified model
// too (wow-world.lua), so a test that has this agree with the addon on a modified click shows the two models agree. __engineClick(frame, button, prefix) answers what
// the click does: "game:<kind>" when the game's own Spell, Macro or PetAction binding for it runs (and returns before
// the frame's attribute is read), "dropped" when the frame's type is target, menu or togglemenu and the game's profile
// has no binding for the click, else the frame's type attribute (an Interaction binding first maps the click to the
// button its action defaults to: Target to Left, Open menu to Right). prefix is the held modifiers ("shift-").
// button is a mouse button's name (LeftButton, Button2 and the other name for it are one button) or a hover key's
// virtual button ("vg3"), whose attributes carry the suffix "-vg3" and which no profile entry ever names.
// Not modelled: the attribute lookup's "*" forms for the modifier prefix and the ATTRIBUTE_NOOP rule (Vanguard sets none).
export const GAME_ENGINE_LUA = `
  local BUTTON_NUMBERS = { LeftButton = 1, RightButton = 2, MiddleButton = 3, Button1 = 1, Button2 = 2, Button3 = 3, Button4 = 4, Button5 = 5 }
  local function maskOf(prefix)
    local mask = 0
    for name, bit in pairs(__wfgWorld.modifierBits) do
      if prefix:find(name .. "-", 1, true) then mask = mask + bit end
    end
    return mask
  end
  local function boundTo(button, mask)
    for _, info in ipairs(C_ClickBindings.GetProfileInfo()) do
      if BUTTON_NUMBERS[info.button] == BUTTON_NUMBERS[button] and info.modifiers == mask then return info end
    end
  end
  local function suffixOf(button)
    return BUTTON_NUMBERS[button] and tostring(BUTTON_NUMBERS[button]) or "-" .. button
  end
  local function typeOf(frame, prefix, button)
    local suffix = suffixOf(button)
    return frame:GetAttribute(prefix .. "type" .. suffix) or frame:GetAttribute("*type" .. suffix) or frame:GetAttribute("type" .. suffix)
  end
  function __engineClick(frame, button, prefix)
    prefix = prefix or ""
    local bound = BUTTON_NUMBERS[button] and boundTo(button, maskOf(prefix))
    local kind, Kinds = bound and bound.type or 0, Enum.ClickBindingType
    if kind == Kinds.Spell or kind == Kinds.Macro or kind == Kinds.PetAction then return "game:" .. kind end
    if kind == Kinds.Interaction then button = bound.actionID == 1 and "LeftButton" or "RightButton" end
    local type = typeOf(frame, prefix, button)
    if (type == "target" or type == "menu" or type == "togglemenu") and kind == Kinds.None then return "dropped" end
    return type
  end
`;

// TEST-ONLY raid: three members; raid2 is you. The stub has no secure
// header, so tests create buttons the way the header would and call its setup.
export const RAID_ENV = `
  __units.raid1 = { name = "TEST-ONLY Tank", hp = 300, maxhp = 1000, power = 0, maxpower = 0, ptype = "RAGE", player = true, class = "WARRIOR", role = "TANK" }
  __units.raid2 = __units.player
  __units.raid3 = { name = "TEST-ONLY Gone", hp = 0, maxhp = 800, power = 0, maxpower = 0, ptype = "MANA", player = true, class = "MAGE", offline = true }
  RAID_CLASS_COLORS.WARRIOR = { r = 0.78, g = 0.61, b = 0.43 }
  UnitGroupRolesAssigned = function(unit) return (__units[unit] or {}).role or "NONE" end
  UnitIsUnit = function(a, b) return __units[a] ~= nil and __units[a] == __units[b] end
  UnitIsConnected = function(unit) return not (__units[unit] or {}).offline end
  RegisterAttributeDriver = function(frame, attr, driver) frame.__drivers = frame.__drivers or {}; frame.__drivers[attr] = driver end
  CompactRaidFrameContainer = CreateFrame("Frame", "CompactRaidFrameContainer", UIParent)
  function __spawn(i, unit)
    local b = CreateFrame("Button", "Vanguard_RaidUnitButton" .. i, Vanguard_Raid, "SecureUnitButtonTemplate")
    -- Sized as RF.INIT sizes it, and placed in a column with the header grown to fit, as the
    -- client's group header does (a 0 x 0 tile or header gets no rect, nor anything on it).
    local w, h = Vanguard_Raid:GetAttribute("vg-width"), Vanguard_Raid:GetAttribute("vg-height")
    b:SetSize(w, h)
    b:SetPoint("TOPLEFT", Vanguard_Raid, "TOPLEFT", 0, -(i - 1) * h)
    Vanguard_Raid:SetSize(w, math.max(Vanguard_Raid:GetHeight(), i * h))
    Vanguard_Raid.initialConfigFunction(Vanguard_Raid, b:GetName())
    b:SetAttribute("unit", unit)
    return b
  end
`;

// One raid button's state.
export const raidButton = (addon, i) => addon.eval(`local b = Vanguard_RaidUnitButton${i}
  return { hp = b.health.__value, max = b.health.__max, color = b.health.__barColor, name = b.name:GetText(), role = b.role:IsShown() and b.role.__texture,
    roleW = b.role.__width, nameAfter = b.name.__points.TOPLEFT.rel == b.role, status = b.status:GetText(), down = b.downText:GetText() }`);

// TEST-ONLY spell names by id, as an English client gives them: the buffs, flasks, food and drink Vanguard
// lists by id (Instance prep, the status chip, Raid healing).
export const BUFF_NAMES = {
  1243: "Power Word: Fortitude", 21562: "Prayer of Fortitude", 1126: "Mark of the Wild", 21849: "Gift of the Wild",
  1459: "Arcane Intellect", 23028: "Arcane Brilliance", 17626: "Flask of the Titans", 17627: "Flask of Distilled Wisdom",
  17628: "Flask of Supreme Power", 17629: "Flask of Chromatic Resistance", 19705: "Well Fed", 433: "Food", 430: "Drink",
  22888: "Rallying Cry of the Dragonslayer", 24425: "Spirit of Zandalar", 15366: "Songflower Serenade", 16609: "Warchief's Blessing",
  22817: "Fengus' Ferocity", 22820: "Slip'kik's Savvy", 22818: "Mol'dar's Moxie",
};

// TEST-ONLY: the same ids under German names (faked for a deDE client; only their being different matters).
export const BUFF_NAMES_DE = {
  1243: "Machtwort: Seelenstärke", 21562: "Gebet der Seelenstärke", 1126: "Mal der Wildnis", 21849: "Gabe der Wildnis",
  1459: "Arkane Intelligenz", 23028: "Arkane Brillanz", 17626: "Fläschchen der Titanen", 17627: "Fläschchen der destillierten Weisheit",
  17628: "Fläschchen der obersten Macht", 17629: "Fläschchen des chromatischen Widerstands", 19705: "Satt", 433: "Essen", 430: "Trinken",
  22888: "Sammelruf des Drachentöters", 24425: "Geist von Zandalar", 15366: "Liedblumenserenade", 16609: "Segen des Kriegshäuptlings",
  22817: "Fengus' Wildheit", 22820: "Slip'kiks Scharfsinn", 22818: "Mol'dars Mut",
};

// Lua that puts spell names into the TEST-ONLY world's spell database (what the client names an id).
export const spellNames = (names) => Object.entries(names)
  .map(([id, name]) => `__wfgWorld.spells[${id}] = { name = ${JSON.stringify(name)}, icon = "TEST-ONLY-SPELL-ICON" }`).join("\n");

// TEST-ONLY raid marks for the tiles: a skull on raid1, raid1 the leader, raid3 out of range.
export const RAID_MARKS_ENV = `
  __status = { icon = { raid1 = 8 }, ready = {}, rez = {}, range = { raid1 = true, raid3 = false } }
  GetRaidTargetIndex = function(unit) return __status.icon[unit] end
  UnitIsGroupLeader = function(unit) return unit == "raid1" end
  UnitInRange = function(unit) return __status.range[unit], true end
`;

// TEST-ONLY trainer window with one service to learn.
export const TRAINER_ONE_SERVICE_ENV = `
  __services = { { "TEST-ONLY Bolt", "available", 500 } }
  GetMoney = function() return 2200 end
  GetNumTrainerServices = function() return #__services end
  GetTrainerServiceInfo = function(i) local s = __services[i] return s[1], "", s[2], false end
  GetTrainerServiceCost = function(i) return __services[i][3] end
  ClassTrainerFrame = CreateFrame("Frame", "ClassTrainerFrame", UIParent)
`;

// TEST-ONLY healing data: a prediction calculator, threat, known spells and buffs.
export const HEALING_ENV = `
  __pred = { raid1 = { max = 1000, heals = 200, shields = 150, over = true }, raid2 = { max = 900, heals = { __secret = true }, shields = 0, over = { __secret = true } },
    raid3 = { max = 800, heals = 0, shields = 0, over = false } }
  CreateUnitHealPredictionCalculator = function()
    local c = {}
    function c:SetIncomingHealClampMode(m) self.clamp = m end
    function c:SetIncomingHealOverflowPercent() end
    -- A unit with no entry (a unit frame's) answers like a real calculator: full, nothing incoming, no shield.
    local function pred(self) return __pred[self.unit] or { max = 100, heals = 0, shields = 0, over = false } end
    function c:GetMaximumHealth() return pred(self).max end
    function c:GetIncomingHeals() return pred(self).heals end
    function c:GetTotalDamageAbsorbs() return pred(self).shields end
    function c:SetDamageAbsorbClampMode(m) self.absorbClamp = m end
    function c:GetDamageAbsorbs() return pred(self).shields, pred(self).over end
    __calc = c
    return c
  end
  UnitGetDetailedHealPrediction = function(unit, _, c) c.unit = unit end
  __threat = { raid1 = 3, raid2 = { __secret = true } }
  UnitThreatSituation = function(unit) return __threat[unit] end
  __known = { ["Arcane Brilliance"] = true, ["Arcane Intellect"] = true }
  __names = { [1459] = "Arcane Intellect", [23028] = "Arcane Brilliance" }
  C_Spell = { GetSpellInfo = function(name) return __known[name] and {} or nil end, GetSpellTexture = function(name) return "TEST-ONLY-ICON-" .. name end,
    GetSpellName = function(id) return __names[id] end }
  __buffs = { raid2 = { ["Arcane Brilliance"] = true } }
  C_UnitAuras = { GetAuraDataBySpellName = function(unit, name) return (__buffs[unit] or {})[name] and {} or nil end }
`;

// Raid button i's healer extras.
export const healing = (addon, i) => addon.eval(`local b = Vanguard_RaidUnitButton${i}
  return { heal = b.heal:IsShown() and b.heal.__value, healMax = b.heal.__max, shield = b.shield.__value,
    threat = b.threat:IsShown() and b.threat.__vertexColor, missing = b.missing:IsShown() and b.missing.__texture }`);

// TEST-ONLY WoW Forever client: a 1.x interface number, the aura restriction, no specializations.
export const FOREVER_ENV = `
  GetBuildInfo = function() return "1.16.0", "TEST-ONLY", "Sep 1 2026", 16001 end
  C_SpecializationInfo = nil GetSpecialization = nil
  __secretAuras = false
  C_Secrets = { ShouldAurasBeSecret = function() return __secretAuras end }
`;

// Raid button i's status marks.
export const marks = (addon, i) => addon.eval(`local b = Vanguard_RaidUnitButton${i}
  local function tex(t) return t:IsShown() and t.__texture end
  return { icon = b.raidIcon:IsShown() and b.raidIcon.__texCoord, ready = tex(b.ready), readyColor = b.ready.__vertexColor, rez = b.rez:IsShown(),
    leader = tex(b.leader), leaderColor = b.leader.__vertexColor, leaderShadow = b.leader.shadow:IsShown(), status = b.status:IsShown(), alpha = b.__alpha }`);

// The default tooltip's state.
export const tooltip = (addon) => addon.eval(`local tt = GameTooltip
  return { shown = tt:IsShown(), nine = tt.NineSlice.__alpha, name = GameTooltipTextLeft1.__textColor,
    lines = tt.__lines, count = #tt.__lines, anchor = tt.__anchor, point = select(2, tt:GetPoint(1)) == Vanguard_TooltipAnchor }`);

// TEST-ONLY nameplates: nameplate1 is the hostile target (hidden health), nameplate2 a friend,
// nameplate3 a plate the client keeps from addons.
export const PLATE_ENV = `
  __plates, __threat, __cast = {}, {}, {}
  C_NamePlate = { GetNamePlateForUnit = function(unit) return __plates[unit] end }
  UnitIsUnit = function(a, b) return __units[a] ~= nil and __units[a] == __units[b] end
  UnitThreatSituation = function(_, unit) return __threat[unit] end
  UnitCastingInfo = function(unit) if __cast[unit] then return "TEST-ONLY Spell", "", "TEST-ONLY-ICON", 1000, 3000, false, nil, false end end
  C_UnitAuras = { GetAuraDataByIndex = function(unit, i, filter)
    if unit == "nameplate1" and filter == "HARMFUL|PLAYER|!CROWD_CONTROL|INCLUDE_NAME_PLATE_ONLY" and i == 1 then return { icon = "TEST-ONLY-DOT", expirationTime = 1010, duration = 12 } end
  end }
  local function plate(unit, forbidden)
    local p = CreateFrame("Frame", nil, UIParent)
    -- The client sizes and places every nameplate; a 0 x 0 one would get no rect, nor Vanguard's plate on it.
    p:SetSize(110, 45)
    p:SetPoint("CENTER")
    p.UnitFrame = CreateFrame("Frame", nil, p)
    p.IsForbidden = function() return forbidden end
    __plates[unit] = p
  end
  __units.nameplate1 = __units.target
  __units.nameplate2 = __units.party1
  __units.nameplate3 = __units.party1
  plate("nameplate1") plate("nameplate2") plate("nameplate3", true)
  UnitNameplateShowsWidgetsOnly = function(unit) return __units[unit] ~= nil and __units[unit].widgetsOnly == true end
  -- TEST-ONLY cursor icon: the unit's cursorIcon on the texture; the arguments after the unit are kept in __cursorArgs.
  SetUnitCursorTexture = function(texture, unit, ...)
    __cursorArgs = { n = select("#", ...), ... }
    local icon = __units[unit] and __units[unit].cursorIcon
    if icon then texture:SetTexture(icon) end
    return icon ~= nil
  end
  -- TEST-ONLY plate driver: the game's draws its soft-target icon on the frame Vanguard hides; a test calls it as the game would.
  NamePlateDriverFrame = CreateFrame("Frame", "NamePlateDriverFrame", UIParent)
  function NamePlateDriverFrame:UpdateSoftTargetIconInternal(frame, iconSize, doEnemyIcon, doFriendIcon, doInteractIcon) end
`;

// One nameplate's state.
export const plate = (addon, unit) => addon.eval(`local p = __plates.${unit} local f = ns.FrameState('vgPlate')[p]
  if not f then return { drawn = false, default = p.UnitFrame:IsShown() } end
  local edge for _, w in ipairs(__wfgStub.frames) do if w.__parent == f and w.__layer == "OVERLAY" and w.__sublevel == 7 then edge = w.__vertexColor break end end
  return { drawn = f:IsShown(), default = p.UnitFrame:IsShown(), hp = f.__value, color = f.__barColor, name = f.name:GetText(),
    dot = f.debuffs.frame.__groups[1].buttons[1].__shown and f.debuffs.frame.__groups[1].buttons[1].__icon.__texture, cast = f.cast:IsShown() and f.cast.text:GetText(), edge = edge }`);

// TEST-ONLY animation group: records the fade and finishes only when __finishFades() runs.
export const FAKE_FADES = `
  __fades = {}
  function __fakeFader(frame)
    frame.CreateAnimationGroup = function()
      local g = { scripts = {}, owner = frame }
      function g:SetToFinalAlpha() end
      function g:Stop() self.playing = false end
      function g:IsPlaying() return self.playing == true end
      function g:SetScript(k, fn) self.scripts[k] = fn end
      function g:Play() self.playing = true table.insert(__fades, self) end
      function g:CreateAnimation(kind)
        local a = { kind = kind } g.anims = g.anims or {} table.insert(g.anims, a)
        function a:SetFromAlpha(v) g.from = v end function a:SetToAlpha(v) g.to = v end
        function a:SetDuration(v) self.duration = v if kind == "Alpha" then g.duration = v end end
        function a:SetSmoothing(v) self.smoothing = v end function a:SetOrder(v) self.order = v end
        function a:SetOffset(x, y) self.offset = { x, y } end
        return a
      end
      return g
    end
  end
  function __finishFades()
    for _, g in ipairs(__fades) do if g.playing and g.scripts.OnFinished then g.playing = false g.scripts.OnFinished() end end
    __fades = {}
  end
`;

// The border color of a painted frame (its BORDER-layer edge texture).
export const borderOf = (addon, lua) => addon.eval(`local f = ${lua}
  for _, w in ipairs(__wfgStub.frames) do
    if w.__parent == f and w.__layer == "BORDER" and w.__kind == "Texture" then return w.__vertexColor end
  end`);

// How far the block around your character rises on the harness's 1920 x 1080 canvas (Core/Layout.lua, HudLift):
// default spots from your frames' line up by `frames`, the part under it (bars, your cast bar, the main cooldown row) by `under`.
export const RISE = { frames: 104, under: 32 };
// Where along a point's vertical axis a frame hangs: 0 at BOTTOM, 1 at TOP, 0.5 between.
export const UP = (point) => (/BOTTOM/.test(point) ? 0 : /TOP/.test(point) ? 1 : 0.5);

// TEST-ONLY game tools: Cooldown Manager rows (one item each), a damage meter
// with one window and one line, and the Edit Mode window.
export const TOOLS_ENV = `
  function __item(viewer, bar)
    local item = CreateFrame("Frame", nil, viewer) item:SetSize(32, 32)
    if bar then
      item.Icon = CreateFrame("Frame", nil, item) item.Icon.Icon = item.Icon:CreateTexture()
      item.Bar = CreateFrame("StatusBar", nil, item) item.Bar.Name = item.Bar:CreateFontString() item.Bar.Duration = item.Bar:CreateFontString()
    else
      item.Icon = item:CreateTexture() item.Icon:SetAllPoints()
      item.ChargeCount = CreateFrame("Frame", nil, item) item.ChargeCount.Current = item.ChargeCount:CreateFontString()
    end
    viewer.items[#viewer.items + 1] = item
    return item
  end
  for _, name in ipairs({ "EssentialCooldownViewer", "UtilityCooldownViewer", "BuffIconCooldownViewer", "BuffBarCooldownViewer" }) do
    local v = CreateFrame("Frame", name, UIParent) v.items = {}
    function v:GetItemFrames() return self.items end
    function v:RefreshLayout() __item(self, self == BuffBarCooldownViewer) end
    function v:RefreshData() end
    __item(v, name == "BuffBarCooldownViewer")
  end
  function __box(w) return w.GetScrollBox and w:GetScrollBox() or w.ScrollBox end
  function __list(w, holder)
    holder = holder or w
    holder.ScrollBox = CreateFrame("Frame", nil, w) holder.ScrollBox.lines = {}
    function holder.ScrollBox:ForEachFrame(fn) for _, l in ipairs(self.lines) do fn(l) end end
    function holder.ScrollBox:Update() end
    if holder == w then return end
    holder.LocalPlayerEntry = CreateFrame("Button", nil, holder) holder.LocalPlayerEntry.StatusBar = CreateFrame("StatusBar", nil, holder.LocalPlayerEntry)
    w.GetScrollBox = function() return holder.ScrollBox end
    w.GetLocalPlayerEntry = function() return holder.LocalPlayerEntry end
  end
  function __scrollBar(parent)
    local bar = CreateFrame("Frame", nil, parent) bar.Track = CreateFrame("Frame", nil, bar) bar.Track.Thumb = CreateFrame("Button", nil, bar.Track)
    bar.Track.Thumb:SetSize(8, 40)
    return bar
  end
  DamageMeter = CreateFrame("Frame", "DamageMeter", UIParent) DamageMeter:SetSize(400, 200) DamageMeter:SetPoint("TOPLEFT")
  DamageMeter.windows = {}
  function DamageMeter:ForEachSessionWindow(fn) for _, w in ipairs(self.windows) do fn(w) end end
  function DamageMeter:SetupSessionWindow()
    local w = CreateFrame("Frame", "DamageMeterSessionWindow" .. (#self.windows + 1), self)
    w.Header = w:CreateTexture()
    w.MinimizeButton = CreateFrame("Button", nil, w) w.MinimizeButton:SetSize(18, 19) w.MinimizeButton.art = w.MinimizeButton:CreateTexture()
    w.isMinimized = __startMinimized
    function w:IsMinimized() return self.isMinimized end
    function w:SetMinimized(on) self.isMinimized = on end
    w.SettingsDropdown = CreateFrame("Button", nil, w) w.SettingsDropdown:SetSize(18, 18)
    for _, key in ipairs({ "SessionDropdown", "DamageMeterTypeDropdown" }) do w[key] = CreateFrame("Button", nil, w) w[key]:SetSize(80, 20) w[key].Arrow = w[key]:CreateTexture() end
    w.MinimizeContainer = CreateFrame("Frame", nil, w) w.MinimizeContainer.ScrollBar = __scrollBar(w.MinimizeContainer) __list(w, w.MinimizeContainer)
    local src = CreateFrame("Frame", nil, w.MinimizeContainer) __list(src) src.Background = src:CreateTexture() src.ScrollBar = __scrollBar(src)
    src.CloseButton = CreateFrame("Button", nil, src) src.CloseButton:SetSize(20, 20) src:Hide()
    w.MinimizeContainer.SourceWindow = src
    self.windows[#self.windows + 1] = w
    return w
  end
  function __line(w)
    local l = CreateFrame("Button", nil, __box(w)) l.StatusBar = CreateFrame("StatusBar", nil, l)
    l.StatusBar.BackgroundRegions = { l.StatusBar:CreateTexture() } l.StatusBar.Name = l.StatusBar:CreateFontString() l.StatusBar.Value = l.StatusBar:CreateFontString()
    l.Icon = CreateFrame("Frame", nil, l) l.Icon.Icon = l.Icon:CreateTexture()
    function l:UpdateBackground() for _, r in ipairs(self.StatusBar.BackgroundRegions) do r:SetAlpha(1) end end
    function l:SetBackgroundAlpha() self:UpdateBackground() end
    __box(w).lines[#__box(w).lines + 1] = l
    return l
  end
  __line(DamageMeter:SetupSessionWindow())
  EditModeManagerFrame = CreateFrame("Frame", "EditModeManagerFrame", UIParent) EditModeManagerFrame:Hide()
`;

// True when two rects overlap (touching edges don't count).
export const overlaps = (a, c) => a.l < c.r && c.l < a.r && a.b < c.t && c.b < a.t;

// TEST-ONLY power: your power type and your spells' costs (90001 costs mana, 90002 costs nothing).
export const TICKS_ENV = `
  __ptype = 0
  UnitPowerType = function() return __ptype end
  __costs = { [90001] = { { type = 0, cost = 20 } }, [90002] = { { type = 0, cost = 0 } } }
  C_Spell = C_Spell or {}
  C_Spell.GetSpellPowerCost = function(id) return __costs[id] end
`;

// The spark: shown, where it sits along the bar (its centre point's x) and whether its timer runs.
export const spark = (addon) => addon.eval(`local PT = ns.GetModule("PowerTicks") local top = PT.spark.__points.CENTER
  return { PT.spark:IsShown(), top and top.x or -1, PT.driver.__scripts.OnUpdate ~= nil }`);

// TEST-ONLY swings: a client with the swing timer, and you a warrior.
export const SWING_ENV = `
  __units.player.class = "WARRIOR"
  C_SwingTimer = {}
  Enum = Enum or {}
  Enum.PlayerSwingType = { MainHand = 0, OffHand = 1, Ranged = 2 }
`;

// TEST-ONLY client frames Vanguard tidies away: the game's XP bar, durability figure, clock and calendar
// button, minimap buttons, micro menu, bag bar and quest tracker (the world's hooksecurefunc hooks their methods).
export const TIDY_ENV = `
  for _, name in ipairs({ "StatusTrackingBarManager", "DurabilityFrame", "TimeManagerClockButton", "GameTimeFrame",
    "AddonCompartmentFrame", "MicroMenuContainer", "BagsBar", "ObjectiveTrackerFrame" }) do CreateFrame("Frame", name, UIParent) end
  BagsBar.bagPadding = 2
  MinimapCluster.Tracking = CreateFrame("Frame", nil, MinimapCluster)
  MinimapCluster.IndicatorFrame = CreateFrame("Frame", nil, MinimapCluster)
  MinimapCluster.IndicatorFrame.MailFrame = CreateFrame("Frame", nil, MinimapCluster.IndicatorFrame)
  MinimapCluster.IndicatorFrame.CraftingOrderFrame = CreateFrame("Frame", nil, MinimapCluster.IndicatorFrame)
`;

// Whether one of the game's frames was put away (hidden, under another parent).
export const putAway = (addon, path) => addon.eval(`local f = ${path} return f:GetParent() ~= UIParent and not f:IsShown()`);

// A frame's parent check and its single anchor point name.
export const pinned = (addon, path, parent) => addon.eval(`local f = ${path} local p = next(f.__points) return { f:GetParent() == ${parent}, p }`);

// TEST-ONLY micro menu buttons in the game's micro menu: their background plate,
// art, a normal texture the game swaps atlases on, and an alert flash; the
// backpack button with its bag ID.
export const MICRO_ENV = `
  function __micro(name)
    local b = CreateFrame("Button", name, MicroMenuContainer)
    b:SetSize(32, 40)
    b.Background = b:CreateTexture(nil, "BACKGROUND")
    b:CreateTexture(nil, "ARTWORK"):SetTexture("TEST-ONLY-ART")
    b.normal = b:CreateTexture(nil, "ARTWORK")
    b.GetNormalTexture = function(self) return self.normal end
    b.Flash = b:CreateTexture(nil, "OVERLAY")
    return b
  end
  __micro("CharacterMicroButton") __micro("MainMenuMicroButton")
  __bag = CreateFrame("Button", "MainMenuBarBackpackButton", BagsBar) __bag:SetSize(40, 40)
  __bag.icon = __bag:CreateTexture() __bag.icon:SetAllPoints() __bag:CreateTexture(nil, "OVERLAY"):SetTexture("TEST-ONLY-ART")
  function __bag:GetBagID() return 0 end
`;

// Strips under the Forever-like bars; extra is more Lua to run first.
export const strips = (extra = "", opts) => loggedIn(UI_ENV + TIDY_ENV + MICRO_ENV + STRIPS_ENV + extra, opts);

// TEST-ONLY Forever extras for the strips (on top of TIDY_ENV + MICRO_ENV): the bars' own frame art, bars that size
// themselves in Layout (__menuW is the micro menu's width then), the key ring, a menu button with no size yet.
export const STRIPS_ENV = `
  MicroMenu = CreateFrame("Frame", "MicroMenu", MicroMenuContainer)
  MicroMenu.BorderArt = MicroMenu:CreateTexture(nil, "BACKGROUND")
  MicroMenu.BackgroundArt = MicroMenu:CreateTexture(nil, "BACKGROUND")
  BagsBar.BorderArt = BagsBar:CreateTexture(nil, "BACKGROUND")
  function MicroMenuContainer:Layout() self:SetSize(__menuW or 378, 40) end
  function BagsBar:Layout() self:SetSize(266, 45) end
  __bag:SetSize(45, 45)
  __keyring = CreateFrame("Button", "KeyRingButton", BagsBar) __keyring:SetSize(33, 45) __keyring.icon = __keyring:CreateTexture()
  CreateFrame("Button", "EJMicroButton", MicroMenuContainer)
  -- The micro buttons the game lays out in a row: n of them shown (made as needed, under the game's names), the rest hidden.
  __microNames = { "CharacterMicroButton", "MainMenuMicroButton", "EJMicroButton", "ProfessionMicroButton", "PlayerSpellsMicroButton",
    "AchievementMicroButton", "QuestLogMicroButton", "HousingMicroButton", "GuildMicroButton", "LFDMicroButton", "CollectionsMicroButton",
    "HelpMicroButton", "StoreMicroButton", "SpellbookMicroButton", "TalentMicroButton", "LegacyMicroButton", "WorldMapMicroButton" }
  function __menuButtons(n)
    for i, name in ipairs(__microNames) do
      local b = _G[name] or __micro(name)
      if i <= n then b:Show() else b:Hide() end
    end
  end
`;

// TEST-ONLY pet and stance bars, as the client has them, with the game's Edit Mode spot.
export const SPECIAL_BARS_ENV = `
  PetActionBar = CreateFrame("Frame", "PetActionBar", UIParent)
  PetActionBar:SetSize(509, 43)
  PetActionBar:SetPoint("CENTER", UIParent, "CENTER", 0, 0)
  StanceBar = CreateFrame("Frame", "StanceBar", UIParent)
  StanceBar:SetSize(30, 30)
  StanceBar:SetPoint("BOTTOM", UIParent, "BOTTOM", 0, 0)
`;

// TEST-ONLY client whose AuraContainer has every engine method except `name`.
export const lacking = (name) => `
  local real = CreateFrame
  CreateFrame = function(kind, ...) local f = real(kind, ...) if kind == "AuraContainer" then f[${JSON.stringify(name)}] = false end return f end
  __wfgStub.transparent[CreateFrame] = true
`;

// TEST-ONLY totems: slot 1 has a totem down (plain values), the other slots are empty.
export const TOTEMS_ENV = `
  __units.player.class = "SHAMAN"
  __totems = { [1] = { true, "TEST-ONLY Totem", 100, 120, "TEST-ONLY-ICON-Totem" } }
  GetTotemInfo = function(slot) local t = __totems[slot] if t then return t[1], t[2], t[3], t[4], t[5] end return false, "", 0, 0, nil end
  GetTotemDuration = nil
`;

// TEST-ONLY client pieces the engine backend uses for its timer text and debuff edges.
export const ENGINE_ENV = `
  Enum = Enum or {}
  Enum.NumericRuleFormatRounding = { Up = 1, Down = 2 }
  Enum.LuaCurveType = { Step = 1 }
  Enum.DurationTextBindingProperty = { RemainingDuration = 0 }
  Enum.CustomAuraButtonDispelTypeTextureStyle = { PreserveAsset = 3, CustomAsset = 4 }
  AuraContainerSortMethod = { ExpirationOnly = 5 }
  C_StringUtil = { CreateNumericRuleFormatter = function() local f = {} function f:SetBreakpoints(p) self.points = p end return f end }
  C_CurveUtil = { CreateColorCurve = function() local c = { points = {} } function c:SetType(t) self.type = t end function c:AddPoint(x, color) self.points[#self.points + 1] = { x, color } end function c:ClearPoints() self.points = {} end return c end }
`;

// One totem cell's state: alpha, icon, plain sweep, duration object, numbers shown, secure attributes.
export const totemCell = (addon, slot) => addon.eval(`local c = ns.GetModule("ClassBars").cells[${slot}]
  return { alpha = c.__alpha, icon = c.icon.__texture, sweep = c.cooldown.__cooldown, object = c.cooldown.__durationObject,
    numbers = c.cooldown.__hideNumbers == false, type2 = c:GetAttribute("type2"), slot = c:GetAttribute("totem-slot"), follows = c.__alphaFromBoolean }`);

// TEST-ONLY quest giver: a farmer with a quest to take (wolves), one to turn in (a letter) and
// a gossip option; two reward choices (boots sell for 50c, gloves for 3s) and bread you always get.
export const QUEST_ENV = `
  __calls, __prices = {}, { ["item:90021"] = 50, ["item:90022"] = 300 }
  local function log(name) return function(...) __calls[#__calls + 1] = name .. " " .. tostring((...)) end end
  UISpecialFrames = {}
  issecretvalue = function(v) return __wfgRawType(v) == "table" and rawget(v, "__secret") == true end
  UnitName = function(unit) if unit == "npc" then return "TEST-ONLY Farmer" end return "<name>" end
  __npc = true
  UnitExists = (function(old) return function(unit) if unit == "npc" then return __npc end return old(unit) end end)(UnitExists)
  SetPortraitTexture = function(t, unit) t.__portrait = unit end
  GetQuestDifficultyColor = function(level) return { r = level > 10 and 1 or 0.25, g = 0.75, b = 0.25 } end
  C_Item = { GetItemQualityColor = function() return 0, 0.44, 0.87 end, GetItemInfo = function(link) return "x", link, 1, 1, 1, "", "", 1, "", "", __prices[link] end }
  __avail = { { title = "TEST-ONLY Wolves", questLevel = 8, questID = 90031 } }
  __active = { { title = "TEST-ONLY Letter", questLevel = 12, questID = 90032, isComplete = true } }
  __options = { { name = "TEST-ONLY Tell me more", icon = 90041, gossipOptionID = 90041, orderIndex = 0 } }
  C_GossipInfo = { GetText = function() return __greeting end, GetAvailableQuests = function() return __avail end,
    GetActiveQuests = function() return __active end, GetOptions = function() return __options end,
    SelectAvailableQuest = log("avail"), SelectActiveQuest = log("active"), SelectOption = log("optionByID"), SelectOptionByIndex = log("option"), CloseGossip = log("closeGossip") }
  __greeting = "TEST-ONLY Well met, <name>."
  GetTitleText = function() return "TEST-ONLY Wolves" end
  GetQuestText = function() return "TEST-ONLY Wolves trouble the farm." end
  GetObjectiveText = function() return "Slay 8 TEST-ONLY Wolves." end
  GetProgressText = function() return "TEST-ONLY Done yet?" end
  GetRewardText = function() return "TEST-ONLY Thank you." end
  GetGreetingText = function() return "TEST-ONLY Hello." end
  __choices = { { "TEST-ONLY Boots", "TEST-ONLY-ICON", 1, 3, "item:90021" }, { "TEST-ONLY Gloves", "TEST-ONLY-ICON", 1, 2, "item:90022" } }
  __rewards = { { "TEST-ONLY Bread", "TEST-ONLY-ICON", 5, 1, "item:90023" } }
  GetNumQuestChoices = function() return #__choices end
  GetNumQuestRewards = function() return #__rewards end
  GetNumQuestItems = function() return 0 end
  GetQuestItemInfo = function(kind, i) local x = (kind == "choice" and __choices or __rewards)[i] return x[1], x[2], x[3], x[4] end
  GetQuestItemLink = function(kind, i) return (kind == "choice" and __choices or __rewards)[i][5] end
  GetRewardMoney = function() return 1200 end
  GetRewardXP = function() return 450 end
  __completable, __autoAccept, __shift = true, false, false
  IsQuestCompletable = function() return __completable end
  QuestGetAutoAccept = function() return __autoAccept end
  IsShiftKeyDown = function() return __shift end
  AcceptQuest, DeclineQuest, CompleteQuest, CloseQuest, AcknowledgeAutoAcceptQuest = log("accept"), log("decline"), log("complete"), log("closeQuest"), log("ack")
  GetQuestReward = log("reward")
  __greetAvail, __greetActive = 1, 0
  GetNumAvailableQuests = function() return __greetAvail end
  GetNumActiveQuests = function() return __greetActive end
  GetAvailableTitle = function() return "TEST-ONLY Rats" end
  GetAvailableLevel = function() return 5 end
  GetActiveTitle = function() return "TEST-ONLY Parcel", false end
  GetActiveLevel = function() return 6 end
  SelectAvailableQuest, SelectActiveQuest = log("greetAvail"), log("greetActive")
  -- The game's quest window is hidden until a talk shows it (Blizzard_UIPanels_Game QuestFrame.xml, hidden="true").
  QuestFrame = CreateFrame("Frame", "QuestFrame", UIParent) QuestFrame:RegisterEvent("QUEST_DETAIL") QuestFrame:RegisterEvent("QUEST_LOG_UPDATE") QuestFrame:Hide()
  CustomGossipFrameManager = CreateFrame("Frame", "CustomGossipFrameManager", UIParent) CustomGossipFrameManager:RegisterEvent("GOSSIP_SHOW")
  GameTooltip = CreateFrame("Frame", "GameTooltip", UIParent)
  GameTooltip.SetOwner = function() end
  GameTooltip.SetQuestItem = function(self, kind, i) self.__questItem = kind .. " " .. i end
`;

// TEST-ONLY away player: a level 42 mage in a made-up zone, 300 of 1000 XP into the level.
export const AFK_ENV = `
  __afk, __level = false, 42
  UnitIsAFK = function(unit) return unit == "player" and __afk end
  UnitLevel = function() return __level end
  GetMaxPlayerLevel = function() return 60 end
  GetRealZoneText = function() return "TEST-ONLY Vale" end
  GetSubZoneText = function() return "TEST-ONLY Hamlet" end
  UnitXP = function() return 300 end
  UnitXPMax = function() return 1000 end
  date = function() return "21:04" end
  GameRulesUtil = { IsPlayerAtEffectiveMaxLevel = function() return __level >= 60 end }
`;

// Who hears a unit event: `subs`, the units each ns.OnUnit subscription asked
// the client for (one "a,b" entry per subscription, sorted, space-separated),
// and `plain`, how many frames take the event for every unit.
export const unitEvents = (addon, event) => addon.eval(`local subs, plain = {}, 0
  for _, w in ipairs(__wfgStub.frames) do
    local units = w.__unitEvents and w.__unitEvents["${event}"]
    if w.__events["${event}"] and not units then plain = plain + 1 end
    if w.__events["${event}"] and units and w.vgHandler then subs[#subs + 1] = table.concat(units, ",") end
  end
  table.sort(subs)
  return { subs = table.concat(subs, " "), plain = plain }`);

// TEST-ONLY Lua readers of a window's text: __titled(fs) is true when the font string is a game window's title:
// the heading role (its size) and the light text colour (GW.SkinTitle); __headed(fs) the same for the heading role.
export const TITLE_LUA = `
  function __looks(fs, role, token)
    local _, size = fs:GetFont()
    local c, t = fs.__textColor, { ns.Theme.RGB(token) }
    return size == ns.Theme.RoleSize(role) and c ~= nil and c[1] == t[1] and c[2] == t[2] and c[3] == t[3]
  end
  function __titled(fs) return __looks(fs, "heading", "text") end
  function __headed(fs) return __looks(fs, "heading", "text") end
  -- How many of a frame's own child frames and regions Vanguard made (the game's layout frames read every one).
  function __vanguardPieces(f)
    local n = 0
    for _, list in ipairs({ { f:GetChildren() }, { f:GetRegions() } }) do
      for _, piece in ipairs(list) do if not rawget(piece, "__byGame") then n = n + 1 end end
    end
    return n
  end
  -- The frame a window's panel is painted on: Vanguard's backdrop for it (a layout window's), else the window.
  function __panelHost(f) return ns.FrameState("vgBackdrop")[f] or f end
`;

// TEST-ONLY game windows: a framed window built like the game's ButtonFrameTemplate (art textures,
// NineSlice, inset, portrait, close button, title, push buttons), a popup, and the breath bars' container
// (MirrorTimerContainer: three unnamed MirrorTimerTemplate-shaped timers, each with a StatusBar, its frame art
// and a label; SetupTimer(i) shows the i-th and gives its bar the game's texture back, as the game's does).
export const WINDOWS_ENV = TITLE_LUA + `
  function __window(name, kind)
    local f = CreateFrame("Frame", name, UIParent)
    f:CreateTexture(nil, "BACKGROUND"):SetTexture("TEST-ONLY-ART")
    f.NineSlice = CreateFrame("Frame", nil, f) f.NineSlice:CreateTexture(nil, "BORDER")
    f.Inset = CreateFrame("Frame", nil, f) f.Inset.NineSlice = CreateFrame("Frame", nil, f.Inset)
    f.PortraitContainer = CreateFrame("Frame", nil, f)
    f.CloseButton = CreateFrame("Button", name .. "CloseButton", f)
    f.TitleContainer = CreateFrame("Frame", nil, f) f.TitleContainer.TitleText = f.TitleContainer:CreateFontString(nil, "OVERLAY")
    for i = 1, 2 do CreateFrame("Button", name .. "Button" .. i, f) end
    f:Hide()
    return f
  end
  __window("MerchantFrame") __window("StaticPopup1")
  MirrorTimerContainer = CreateFrame("Frame", "MirrorTimerContainer", UIParent)
  for _ = 1, 3 do
    local t = CreateFrame("Frame", nil, MirrorTimerContainer)
    t.StatusBar = CreateFrame("StatusBar", nil, t)
    t.Border = t:CreateTexture(nil, "OVERLAY") t.Border:SetTexture("TEST-ONLY-ART")
    t.Text = t:CreateFontString(nil, "OVERLAY")
    t:Hide()
  end
  function MirrorTimerContainer:SetupTimer(i)
    local t = select(i, self:GetChildren()) t.StatusBar:SetStatusBarTexture("TEST-ONLY-ART") t:Show()
  end
  -- Gives the window what its skin declares it needs (GW.Needs) and it lacks: each part a frame (made along its
  -- path), each method a function that does nothing, each game function a global that does nothing.
  function __reach(root, path)
    local t = root
    for key in path:gmatch("[^.]+") do
      if key == path:match("([^.]+)$") then return t, key end
      t[key] = t[key] or CreateFrame("Frame", nil, t)
      t = t[key]
    end
  end
  function __needs(name)
    local needs, f = ns.GetModule("Windows").NEEDS[name] or {}, _G[name]
    for _, path in ipairs(needs.parts or {}) do local t, key = __reach(f, path) t[key] = t[key] or CreateFrame("Frame", nil, t) end
    for _, path in ipairs(needs.methods or {}) do local t, key = __reach(f, path) t[key] = t[key] or function() end end
    for _, fn in ipairs(needs.game or {}) do _G[fn] = _G[fn] or function() end end
  end
`;

// TEST-ONLY builders for what a game window holds inside its frame (the R2.8-R2.13 windows): __art(f, name) a
// game art texture; __well(name) a framed well (InsetFrameTemplate: art and a NineSlice); __sunk(f) whether f
// carries the inset panel's fill; __text(parent, text) a font string in a game font and __themed(fs) whether the theme has restyled it; __faded(f, keep) whether every game art texture on f is faded (keep: one that
// may stay); __itemButton / __moneyInput / __moneyLine the game's item button, money
// input line (gold, silver and copper boxes with their coin) and money display (a figure beside each coin).
export const INSIDES_LUA = `
  function __art(f, name) local t = f:CreateTexture(name) t:SetTexture("TEST-ONLY-ART") return t end
  function __well(name, parent)
    local f = CreateFrame("Frame", name, parent or UIParent) __art(f) f.NineSlice = CreateFrame("Frame", nil, f) f.NineSlice:CreateTexture(nil, "BORDER")
    return f
  end
  function __sunk(f)
    if ns.Theme.meters[f] then return true end
    local c = { ns.Theme.PanelColor(true) }
    for _, r in ipairs({ f:GetRegions() }) do
      local v = r.__vertexColor
      if v and v[1] == c[1] and v[2] == c[2] and v[3] == c[3] then return true end
    end
    return false
  end
  function __text(parent, text)
    local fs = parent:CreateFontString(nil, "OVERLAY") fs:SetFont("TEST-ONLY-GAME", 12, "")
    if text then fs:SetText(text) end
    return fs
  end
  function __themed(fs) return fs:GetFont() ~= "TEST-ONLY-GAME" end
  function __faded(f, keep)
    for _, r in ipairs({ f:GetRegions() }) do
      if r.__texture == "TEST-ONLY-ART" and r ~= keep and r.__alpha ~= 0 then return false end
    end
    return true
  end
  function __itemButton(name, parent)
    local b = CreateFrame("Button", name, parent) b.icon, b.IconBorder = b:CreateTexture(), b:CreateTexture()
    return b
  end
  function __moneyInput(name, parent)
    local f = CreateFrame("Frame", name, parent)
    for _, key in ipairs({ "gold", "silver", "copper" }) do
      f[key] = CreateFrame("EditBox", nil, f) __art(f[key]) f[key].texture = __art(f[key])
    end
    return f
  end
  function __moneyLine(name, parent)
    local f = CreateFrame("Frame", name, parent)
    for _, key in ipairs({ "GoldButton", "SilverButton", "CopperButton" }) do
      f[key] = CreateFrame("Button", nil, f) f[key].Text = __text(f[key])
    end
    return f
  end
`;

// A window's state: its own art faded, its Inset painted as an inset panel, its parts dressed, how many frames are painted.
export const windowState = (addon, name) => addon.eval(`local f = ${name}
  local art for _, r in ipairs({ f:GetRegions() }) do if r.__texture == "TEST-ONLY-ART" then art = r.__alpha end end
  local panel = 0 for _, r in ipairs({ __panelHost(f):GetRegions() }) do if r.__texture ~= "TEST-ONLY-ART" and r.__alpha ~= 0 then panel = panel + 1 end end
  local c, inset = { ns.Theme.PanelColor(true) }, false
  for _, r in ipairs({ f.Inset:GetRegions() }) do
    local v = r.__vertexColor
    if v and v[1] == c[1] and v[2] == c[2] and v[3] == c[3] then inset = true end
  end
  return { art = art, nine = f.NineSlice.__alpha, portrait = f.PortraitContainer.__alpha, insetNine = f.Inset.NineSlice.__alpha,
    inset = inset, panel = panel > 0, title = __titled(f.TitleContainer.TitleText), painted = ns.Theme.PaintedCount() }`);

// TEST-ONLY game openers that reach the panel manager as the client's do (ToggleWorldMap ->
// SetDisplayState -> ShowUIPanel, ToggleCalendar -> Calendar_Show, QuestMapFrame_OpenToQuestDetails ->
// OpenQuestLog, OpenWorldMap -> ShowUIPanel (it records the quest selected then as __opened, and any zone asked for), ToggleClickBindingFrame -> SetUIPanelShown). In combat the harness's ShowUIPanel refuses a run
// with the addon's code in it, as the client does, so a button that calls one there fails its test.
export const PANEL_OPENERS = `
  __panel = function(name) local f = _G[name] if not f then f = CreateFrame("Frame", name, UIParent) f:Hide() end if f:IsShown() then HideUIPanel(f) else ShowUIPanel(f) end end
  ToggleWorldMap = function() __panel("WorldMapFrame") end
  ToggleCalendar = function() __panel("CalendarFrame") end
  QuestMapFrame_OpenToQuestDetails = function(id) __details = id __panel("WorldMapFrame") end
  OpenWorldMap = function(mapID) __opened, __mapZone = __selected, mapID local f = _G.WorldMapFrame
    if not f then f = CreateFrame("Frame", "WorldMapFrame", UIParent) f:Hide() end ShowUIPanel(f) end
  ToggleClickBindingFrame = function() __panel("ClickBindingFrame") end
`;

// TEST-ONLY bags: the backpack (8 slots) holds a Hearthstone, 5 waters, 12
// linen, a sword, a gray item, a quest letter and an item the client hasn't
// loaded yet (90999); bag 1 (4 slots) is empty. Tooltips get the item post-call.
export const ITEMS_ENV = `
  __wfgWorld.bagSizes = { [0] = 8, 4, 0, 0, 0 }
  local items = __wfgWorld.items
  items[90001] = { name = "TEST-ONLY Sword", quality = 2, classID = 2, subClassID = 7, sellPrice = 40 }
  items[90002] = { name = "TEST-ONLY Gray", quality = 0, classID = 15, sellPrice = 3 }
  items[90003] = { name = "TEST-ONLY Letter", quality = 1, classID = 12, quest = true }
  __wfgWorld.bags[0] = { { itemID = 6948 }, { itemID = 159, count = 5 }, { itemID = 2589, count = 12 },
    { itemID = 90001 }, { itemID = 90002 }, { itemID = 90003 }, { itemID = 90999 } }
  __post = {}
  TooltipDataProcessor = { AddTooltipPostCall = function(kind, fn) __post[kind] = fn end }
`;

// The combined bag's cards showing, by title: the left column first, each column top to bottom.
export const cardTitles = (addon) => Object.values(addon.eval(`local BG, list = ns.GetModule("Bags"), {}
  for key, card in pairs(BG.cards) do
    if card:IsShown() then list[#list + 1] = { card:GetLeft(), -card:GetTop(), BG.headers[key].text:GetText() } end
  end
  table.sort(list, function(a, b) if a[1] ~= b[1] then return a[1] < b[1] end return a[2] < b[2] end)
  local out = {} for i, e in ipairs(list) do out[i] = e[3] end return out`));
// The title of the card a slot shows on, or null for a slot that is hidden (a folded card, free space's other slots).
export const cardOfSlot = (addon, slot) => addon.eval(`local b, BG = __slots.${slot}, ns.GetModule("Bags")
  if not b:IsShown() then return nil end
  local x, y = (b:GetLeft() + b:GetRight()) / 2, (b:GetTop() + b:GetBottom()) / 2
  for key, card in pairs(BG.cards) do
    if card:IsShown() and x > card:GetLeft() and x < card:GetRight() and y < card:GetTop() and y > card:GetBottom() then return BG.headers[key].text:GetText() end
  end
  return "no card"`);
// Clicks a card's title band (folds or unfolds it).
export const clickTitle = (addon, key) => addon.eval(`local h = ns.GetModule("Bags").headers["${key}"] h:GetScript("OnClick")(h)`);

// TEST-ONLY game combined bag, as Blizzard_UIPanels_Game Mainline/ContainerFrame.lua
// (which Forever loads) builds it: one item button per bag slot (bags 4 to 0,
// slots last to first); GetColumns() columns (10, or __cols) of 37 px slots 5 px
// apart, 15 px of padding in its width and 75 px (title and search row) in its
// height; the money line 8 px inside the sides and bottom (on the currency
// tracker __token when that shows); the grid laid out from the bottom right on
// the money line; the search row (the search box at 62 px, 330 wide, the game's
// sort button at the top right); UpdateItems filling the slots (quality border,
// stack count); and a slot's tooltip filled as the client does on hover.
// __openBag() opens it as ContainerFrame_GenerateFrame does, and the game then
// places it (UpdateContainerFrameAnchors): 10 px from the screen's right, 85 px
// up, scaled down (to 0.75 at the least) until it fits under the screen's top.
export const BAG_FRAME = `
  -- The game's search boxes hold 15 letters (letters="15" in ContainerFrame.xml and BankFrame.xml): SetText keeps
  -- no more than the box's limit, as the client does.
  function __letters(box)
    local setText = box.SetText
    box:SetMaxLetters(15)
    box.SetText = function(self, text) setText(self, text:sub(1, self:GetMaxLetters())) end
  end
  local f = CreateFrame("Frame", "ContainerFrameCombinedBags", UIParent)
  f:Hide() f:SetSize(430, 200) f:SetPoint("BOTTOMRIGHT", UIParent, "BOTTOMRIGHT", -100, 100)
  f.MoneyFrame = CreateFrame("Frame", nil, f) f.MoneyFrame:SetHeight(20)
  f.MoneyFrame:SetPoint("BOTTOMLEFT", f, "BOTTOMLEFT", 8, 8) f.MoneyFrame:SetPoint("BOTTOMRIGHT", f, "BOTTOMRIGHT", -8, 8)
  BagItemSearchBox = CreateFrame("EditBox", "BagItemSearchBox", UIParent) BagItemSearchBox:SetSize(96, 18) __letters(BagItemSearchBox)
  BagItemAutoSortButton = CreateFrame("Button", "BagItemAutoSortButton", UIParent) BagItemAutoSortButton:SetSize(28, 26)
  -- A slot's tooltip, as the client fills it on hover.
  local function enter(self)
    local info = C_Container.GetContainerItemInfo(self:GetBagID(), self:GetID())
    GameTooltip:SetOwner(self, "ANCHOR_NONE") GameTooltip.__itemLink = info and info.hyperlink
    __post[Enum.TooltipDataType.Item](GameTooltip)
  end
  f.Items, __slots = {}, {}
  for bag = 4, 0, -1 do
    local size = __wfgWorld.bagSizes[bag]
    for i = 1, size do
      local b = CreateFrame("Button", nil, f) b:SetSize(37, 37) b:SetID(size - i + 1)
      b.GetBagID = function() return bag end
      b.IconBorder, b.icon = b:CreateTexture(nil, "OVERLAY"), b:CreateTexture(nil, "ARTWORK")
      b.ItemContextOverlay = b:CreateTexture(nil, "OVERLAY")
      b:SetScript("OnEnter", enter)
      f.Items[#f.Items + 1], __slots["b" .. bag .. "s" .. b:GetID()] = b, b
    end
  end
  -- The game's enumerator, columns, padding, size and grid.
  function f:EnumerateValidItems() return ipairs(self.Items) end
  local function columns() return __cols or 10 end
  function f:GetColumns() return columns() end
  function f:GetPaddingWidth() return 15 end
  function f:GetPaddingHeight() return 75 end
  function f:CalculateWidth() local c = columns() return c * 37 + (c - 1) * 5 + self:GetPaddingWidth() end
  function f:CalculateHeight()
    local rows, token = math.ceil(#self.Items / columns()), __token and __token:IsShown() and __token:GetHeight() or 0
    return rows * 37 + (rows - 1) * 5 + self:GetPaddingHeight() + token + self.MoneyFrame:GetHeight() + 12
  end
  function f:UpdateFrameSize() self:SetSize(self:CalculateWidth(), self:CalculateHeight()) end
  function f:UpdateItemLayout()
    local c = columns()
    for i, b in ipairs(self.Items) do
      b:ClearAllPoints() b:SetPoint("BOTTOMRIGHT", self.MoneyFrame, "TOPRIGHT", -((i - 1) % c) * 42, 4 + math.floor((i - 1) / c) * 42)
    end
  end
  -- The money line, 8 px in, on the currency tracker when it shows.
  function f:UpdateCurrencyFrames()
    local m, t = self.MoneyFrame, __token and __token:IsShown() and __token
    if t then t:ClearAllPoints() t:SetPoint("BOTTOMLEFT", self, "BOTTOMLEFT", 8, 8) t:SetPoint("BOTTOMRIGHT", self, "BOTTOMRIGHT", -8, 8) end
    m:ClearAllPoints()
    if t then m:SetPoint("BOTTOMRIGHT", t, "TOPRIGHT", 0, 3) m:SetPoint("BOTTOMLEFT", t, "TOPLEFT", 0, 3) return end
    m:SetPoint("BOTTOMLEFT", self, "BOTTOMLEFT", 8, 8) m:SetPoint("BOTTOMRIGHT", self, "BOTTOMRIGHT", -8, 8)
  end
  -- The search row (UpdateSearchBox, from Update).
  function f:UpdateSearchBox()
    BagItemSearchBox:SetParent(self) BagItemSearchBox:ClearAllPoints() BagItemSearchBox:SetPoint("TOPLEFT", self, "TOPLEFT", 62, -37) BagItemSearchBox:SetWidth(330) BagItemSearchBox:Show()
    BagItemAutoSortButton:SetParent(self) BagItemAutoSortButton:SetPoint("TOPRIGHT", self, "TOPRIGHT", -9, -34) BagItemAutoSortButton:Show()
  end
  function f:Update() self:UpdateSearchBox() end
  -- The game filling its slots: each slot's quality border and stack count.
  function f:UpdateItems()
    for _, b in ipairs(self.Items) do
      local info = C_Container.GetContainerItemInfo(b:GetBagID(), b:GetID())
      b.count = info and info.stackCount
      if info and info.quality then local r, g, bl = C_Item.GetItemQualityColor(info.quality) b.IconBorder:SetVertexColor(r, g, bl) else b.IconBorder:SetShown(false) end
    end
  end
  -- The game placing its bag windows (UpdateContainerFrameAnchors, GetContainerScale).
  function __anchorBags()
    local s, free = 1, UIParent:GetHeight() - 85
    while s > 0.75 and free / s < f:GetHeight() do s = s - 0.01 end
    s = math.max(s, 0.75) f:SetScale(s) f:ClearAllPoints() f:SetPoint("BOTTOMRIGHT", UIParent, "BOTTOMRIGHT", -10 / s, 85 / s)
  end
  f:SetScript("OnShow", function(self) self:UpdateFrameSize() self:UpdateItemLayout() __anchorBags() self:UpdateCurrencyFrames() end)
  -- Opening the bag (ContainerFrame_GenerateFrame): shown, its money line, size and grid set again, its search row, placed, then filled.
  function __openBag() f:Show() f:UpdateCurrencyFrames() f:UpdateFrameSize() f:UpdateItemLayout() f:Update() __anchorBags() f:UpdateItems() end
`;
