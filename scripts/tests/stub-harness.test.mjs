// stub-harness: the TEST-ONLY client's widgets (scripts/lib/wow-stub.lua): how methods resolve, scripts and
// shown state, the base every frame test stands on.

import { expect, it } from "vitest";
import { RETAIL_CLIENT, createAddon } from "../lib/lua-harness.mjs";
import { TIDY_ENV } from "./helpers.mjs";

it("replacing a method a widget kind already resolved reaches new and existing widgets of that kind", () => {
  const addon = createAddon();
  const seen = addon.eval(`local old = CreateFrame("Frame") old:SetScale(2)
    local orig = __wfgStub.methods.SetScale
    __wfgStub.methods.SetScale = function(self) self.__marked = true end
    local fresh = CreateFrame("Frame") fresh:SetScale(3) old:SetScale(3)
    local button = CreateFrame("Button") button:SetScale(3)
    __wfgStub.methods.SetScale = orig
    return { fresh = fresh.__marked == true, old = old.__marked == true, button = button.__marked == true }`);
  expect(seen).toEqual({ fresh: true, old: true, button: true });
});

it("HookScript refuses a script the widget's kind lacks, as SetScript does", () => {
  const addon = createAddon();
  expect(addon.eval(`local ok, err = pcall(function() CreateFrame("Frame"):HookScript("OnClick", function() end) end)
    return { ok, err:match("Frame doesn't have a \\"OnClick\\" script") ~= nil }`)).toEqual([false, true]);
});

it("buttons, check buttons, sliders and edit boxes take OnEnable and OnDisable hooks, run by Disable and Enable", () => {
  const addon = createAddon();
  const runs = addon.eval(`local out = {}
    for _, kind in ipairs({ "Button", "CheckButton", "Slider", "EditBox" }) do
      local w, seen = CreateFrame(kind), {}
      w:HookScript("OnDisable", function() seen[#seen + 1] = "off" end)
      w:HookScript("OnEnable", function() seen[#seen + 1] = "on" end)
      w:Disable() w:Enable() out[kind] = table.concat(seen, " ")
    end
    return out`);
  expect(runs).toEqual({ Button: "off on", CheckButton: "off on", Slider: "off on", EditBox: "off on" });
});

// SetEnabled(enabled) is the button's own switch (Blizzard_APIDocumentationGenerated/SimpleButtonAPIDocumentation.lua:336,
// both clients; Blizzard_SharedXML/Shared/Frame/MainMenuFrameTemplates.lua:44 calls it on a button); the aura
// container's SetEnabled is its own (the switched-off container case below).
it("SetEnabled turns a button, check button, edit box or slider off and on, with its OnDisable and OnEnable hooks", () => {
  const addon = createAddon();
  const states = addon.eval(`local out = {}
    for _, kind in ipairs({ "Button", "CheckButton", "EditBox", "Slider" }) do
      local w, seen = CreateFrame(kind), {}
      w:HookScript("OnDisable", function() seen[#seen + 1] = "off" end)
      w:HookScript("OnEnable", function() seen[#seen + 1] = "on" end)
      w:SetEnabled(false) local off = w:IsEnabled()
      w:SetEnabled(true) out[kind] = { off, w:IsEnabled(), table.concat(seen, " ") }
    end
    return out`);
  const on = [false, true, "off on"];
  expect(states).toEqual({ Button: on, CheckButton: on, EditBox: on, Slider: on });
});

// A click flips a check button's check before its OnClick, which reads the new state with no SetChecked of its own
// (forever Blizzard_Transmog/Blizzard_Transmog.lua:1960-1966, live :1650). A disabled one and a click it did not
// register leave the check alone.
it("a click flips an enabled check button's check before its OnClick; a disabled one or an unregistered click does not", () => {
  const addon = createAddon();
  addon.eval(`__seen = {} local b = CreateFrame("CheckButton", "TestCheck", UIParent)
    b:SetScript("OnClick", function(self) __seen[#__seen + 1] = self:GetChecked() end)`);
  addon.click("TestCheck");
  addon.click("TestCheck");
  expect(addon.eval("return { __seen[1], __seen[2], TestCheck:GetChecked() }"), "OnClick reads true, then false").toEqual([true, false, false]);
  addon.eval("TestCheck:Click()");
  expect(addon.eval("return TestCheck:GetChecked()"), ":Click() flips it too").toBe(true);
  addon.click("TestCheck", "RightButton");
  expect(addon.eval("return TestCheck:GetChecked()"), "an unregistered click leaves it").toBe(true);
  addon.eval("TestCheck:Disable()");
  addon.click("TestCheck");
  expect(addon.eval("return { TestCheck:GetChecked(), #__seen }"), "a disabled button keeps its check").toEqual([true, 3]);
});

// forever Blizzard_UnitFrame/Shared/PlayerFrame.lua:45-46 (live :40): a frame moved under PlayerFrame inherits the
// strata its new parent has, though PlayerFrame sets none of its own there.
it("a frame moved under a parent whose strata is inherited takes that strata, as a frame made there does", () => {
  const addon = createAddon();
  expect(addon.eval(`local top = CreateFrame("Frame", nil, UIParent) top:SetFrameStrata("DIALOG")
    local mid = CreateFrame("Frame", nil, top)
    local made = CreateFrame("Frame", nil, mid)
    local moved = CreateFrame("Frame", nil, UIParent) moved:SetParent(mid)
    return { mid:GetFrameStrata(), made:GetFrameStrata(), moved:GetFrameStrata() }`)).toEqual(["DIALOG", "DIALOG", "DIALOG"]);
});

// Blizzard_APIDocumentationGenerated/SimpleFontStringAPIDocumentation.lua SetFormattedText (both clients) sets the
// formatted text; wow-aspects.lua lets the addon hand it a secret, which the text then holds.
it("a font string's SetFormattedText sets the formatted text, a hook on it seeing the new text; a secret argument makes the text secret", () => {
  const addon = createAddon();
  expect(addon.eval(`local fs = UIParent:CreateFontString() fs:SetFont("x", 10) local seen
    hooksecurefunc(fs, "SetFormattedText", function(self) seen = self:GetText() end)
    fs:SetFormattedText("%d TEST-ONLY %s", 5, "x")
    return { fs:GetText(), seen }`)).toEqual(["5 TEST-ONLY x", "5 TEST-ONLY x"]);
  expect(addon.eval(`local fs = UIParent:CreateFontString() local ok, e = pcall(fs.SetFormattedText, fs, "%d", 1) return { ok, tostring(e):match("Font not set") ~= nil }`),
    "a font string with no font refuses, as SetText does").toEqual([false, true]);
  const secret = addon.eval(`local fs = UIParent:CreateFontString() fs:SetFont("x", 10)
    local ok = pcall(assert(loadstring("TestFs = ... TestFs:SetFormattedText('%d%%', __wfgWorld.secret(42))", "@Modules/TEST-ONLY.lua")), fs)
    local text = fs:GetText()
    return { ok, issecretvalue(text), rawget(text, "n") }`);
  expect(secret, "the addon's secret: no error, the text a secret of the formatted words").toEqual([true, true, "42%"]);
});

it("SetShown runs OnShow and OnHide as Show and Hide do, but not a hook on the frame's Show", () => {
  const addon = createAddon();
  const runs = addon.eval(`local f, seen = CreateFrame("Frame"), {}
    f:SetScript("OnShow", function() seen[#seen + 1] = "show" end)
    f:SetScript("OnHide", function() seen[#seen + 1] = "hide" end)
    f:Hide() f:SetShown(true) f:SetShown(true) f:SetShown(nil) f:SetShown(false)
    hooksecurefunc(f, "Show", function() seen[#seen + 1] = "Show hook" end)
    f:SetShown(true)
    return table.concat(seen, " ")`);
  expect(runs).toBe("hide show hide show");
});

// Blizzard_APIDocumentationGenerated, both clients: SimpleStatusBarConstantsDocumentation.lua, NumericRuleFormatterSharedDocumentation.lua,
// DurationTextBindingSharedDocumentation.lua, StringUtilDocumentation.lua and NumericRuleFormatterAPIDocumentation.lua.
it("the world's status bar, rounding and duration enums carry the client's names and values, and its rule formatter the client's methods", () => {
  const addon = createAddon();
  expect(addon.eval(`local e = Enum return { e.StatusBarInterpolation.Immediate, e.StatusBarInterpolation.ExponentialEaseOut,
    e.NumericRuleFormatRounding.Nearest, e.NumericRuleFormatRounding.Up, e.NumericRuleFormatRounding.Down,
    e.DurationTextBindingProperty.RemainingDuration, e.DurationTextBindingProperty.RemainingPercent, e.DurationTextBindingProperty.TotalDuration, e.DurationTextBindingProperty.EndTime }`))
    .toEqual([0, 1, 0, 1, 2, 0, 1, 4, 6]);
  expect(addon.eval(`local f = C_StringUtil.CreateNumericRuleFormatter() f:SetBreakpoints({ { threshold = 0 } }) f:AddBreakpoint({ threshold = 60 })
    local copy = f:Copy() f:ClearBreakpoints()
    return { #f:GetBreakpoints(), #copy:GetBreakpoints(), copy:GetBreakpoints()[2].threshold, f.Format == nil }`)).toEqual([0, 2, 60, true]);
});

// OnUpdate runs only while a frame is visible (SimpleFrameScriptObjectConstantsDocumentation.lua OnUpdateMode
// RunWhenVisible; Blizzard_UnitFrame/Shared/CompactUnitFrame.lua:292 works around it for a hidden frame).
it("a shown frame under a hidden parent runs no OnUpdate until the parent shows", () => {
  const addon = createAddon();
  const ticks = addon.eval(`local p = CreateFrame("Frame") local c = CreateFrame("Frame", nil, p) __ticks = 0
    c:SetScript("OnUpdate", function() __ticks = __ticks + 1 end)
    p:Hide() __wfgStub.update(0.1) __wfgStub.update(0.1) local hidden = __ticks
    p:Show() __wfgStub.update(0.1)
    return { hidden, __ticks, c:IsShown() }`);
  expect(ticks).toEqual([0, 1, true]);
});

// UnitThreatSituation is SecretWhenUnitThreatStateRestricted and UnitDetailedThreatSituation
// SecretWhenUnitThreatValuesRestricted (Blizzard_APIDocumentationGenerated/UnitDocumentation.lua, both clients).
it("threat reads answer with secrets while the world hides threat or holds a secret value, and plainly otherwise", () => {
  const addon = createAddon();
  addon.world.setUnit("target", { name: "TEST-ONLY Mob", threat: 3, threatPct: 100 });
  // Which of the threat reads are secrets.
  const read = () => addon.eval(`local s = issecretvalue local a = { UnitDetailedThreatSituation("target") }
    return { s(UnitThreatSituation("target")), s(a[1]), s(a[2]), s(a[3]), s(a[5]) }`);
  expect(addon.eval("return { UnitDetailedThreatSituation('target') }"), "plain").toEqual([true, 3, 100, 100, 0]);
  expect(read(), "plain: no secrets").toEqual([false, false, false, false, false]);
  addon.eval("__wfgWorld.threatSecret = true");
  expect(read(), "world.threatSecret: every return").toEqual([true, true, true, true, true]);
  addon.eval("__wfgWorld.threatSecret = false __wfgWorld.units.target.threat = __wfgWorld.secret(1)");
  expect([...read(), addon.eval("return rawget(UnitDetailedThreatSituation('target'), 'n')")], "a secret stored value: every return, isTanking from the value inside").toEqual([true, true, true, true, true, false]);
});

// A unit watch reads SecureButton_GetUnit, the "unit" attribute (Blizzard_RestrictedAddOnEnvironment/SecureStateDriver.lua,
// Blizzard_FrameXML/SecureTemplates.lua:201-212, both clients), never a .unit field.
it("a unit watch shows a frame by its unit attribute and ignores a .unit field", () => {
  const addon = createAddon();
  expect(addon.eval(`local byField = CreateFrame("Button", nil, UIParent) byField.unit = "player"
    local byAttribute = CreateFrame("Button", nil, UIParent) byAttribute:SetAttribute("unit", "player")
    RegisterUnitWatch(byField) RegisterUnitWatch(byAttribute)
    return { byField:IsShown(), byAttribute:IsShown() }`)).toEqual([false, true]);
});

// UnitInRange is SecretReturns on both clients (Blizzard_APIDocumentationGenerated/UnitDocumentation.lua).
it("UnitInRange hands a secret range back as a secret, with a secret checked flag", () => {
  const addon = createAddon();
  addon.world.setUnit("party1", { name: "TEST-ONLY Friend", inRange: false });
  // Whether each return is a secret, and what it hides.
  const read = () => addon.eval(`local a, b = UnitInRange("party1")
    local hidden = a
    if issecretvalue(a) then hidden = rawget(a, "n") end
    return { issecretvalue(a), issecretvalue(b), hidden }`);
  expect(read(), "plain").toEqual([false, false, false]);
  addon.eval("__wfgWorld.units.party1.inRange = __wfgWorld.secret(false)");
  expect(read(), "secret").toEqual([true, true, false]);
});

// UnitHealthPercent is SecretReturns and SecretWhenCurveSecret on both clients
// (Blizzard_APIDocumentationGenerated/UnitDocumentation.lua): with hidden health every answer is hidden. Without a
// curve it answers the percentage the curve would be given, 0 to 1 (Blizzard_SharedXMLBase/CurveConstants.lua:
// ScaleTo100 "re-scales any percentage value from [0, 1] to [0, 100]", both clients).
it("UnitHealthPercent answers hidden health with a secret percent, a secret number curve result or a hidden color", () => {
  const addon = createAddon();
  addon.world.setUnit("target", { name: "TEST-ONLY Mob", hp: 25, maxhp: 100 });
  // Plain or secret, and the value inside, for no curve, a number curve and a color curve.
  const read = () => addon.eval(`local num = { Evaluate = function(_, x) return x * 100 end }
    local col = C_CurveUtil.CreateColorCurve() col:AddPoint(0, CreateColor(1, 0, 0, 1))
    local function look(v) if issecretvalue(v) then return { true, rawget(v, "n") } end return { false, v } end
    return { look(UnitHealthPercent("target")), look(UnitHealthPercent("target", true, num)),
      look(UnitHealthPercent("target", true, col).r) }`);
  expect(read(), "plain").toEqual([[false, 0.25], [false, 25], [false, 1]]);
  addon.eval("__wfgWorld.units.target.hp = __wfgWorld.secret(25)");
  expect(read(), "hidden health").toEqual([[true, 0.25], [true, 25], [true, 1]]);
});

// UnitPowerPercent and UnitPowerMissing are SecretWhenUnitPowerRestricted on both clients
// (Interface/AddOns/Blizzard_APIDocumentationGenerated/UnitDocumentation.lua): with hidden power both answers are hidden.
it("UnitPowerPercent and UnitPowerMissing answer hidden power with a secret percent and a secret amount", () => {
  const addon = createAddon();
  addon.world.setUnit("target", { name: "TEST-ONLY Caster", power: 30, maxpower: 120 });
  // Plain or secret, and the value inside, for the percent with no curve, a number curve, and the missing amount.
  const read = () => addon.eval(`local num = { Evaluate = function(_, x) return x * 100 end }
    local function look(v) if issecretvalue(v) then return { true, rawget(v, "n") } end return { false, v } end
    return { look(UnitPowerPercent("target")), look(UnitPowerPercent("target", nil, false, num)), look(UnitPowerMissing("target")) }`);
  expect(read(), "plain").toEqual([[false, 0.25], [false, 25], [false, 90]]);
  addon.eval("__wfgWorld.units.target.power = __wfgWorld.secret(30)");
  expect(read(), "hidden power").toEqual([[true, 0.25], [true, 25], [true, 90]]);
  addon.eval("__wfgWorld.units.target.maxpower = 0");
  expect(addon.eval("return { rawget(UnitPowerPercent('target'), 'n') }"), "no maximum: none of it").toEqual([0]);
  addon.eval("__wfgWorld.units.target.maxpower = 120 __wfgWorld.units.target.power = { __secret = true }");
  expect(addon.eval("local p = UnitPowerPercent('target') return { issecretvalue(p), rawget(p, 'n') }"), "H65-CR-6 a hidden power with no number inside: a hidden 0, no error").toEqual([true, 0]);
});

// UnitIsGroupLeader and UnitIsGroupAssistant are SecretWhenUnitIdentityRestricted, UnitIsAFK
// SecretInChatMessagingLockdown, UnitCastingInfo and UnitChannelInfo SecretWhenUnitSpellCastRestricted with
// notInterruptible not NeverSecret (Blizzard_APIDocumentationGenerated/UnitDocumentation.lua, both clients).
it("leader, assistant, away and not-interruptible pass a secret field through as a secret", () => {
  const addon = createAddon();
  addon.world.setUnit("party1", { name: "TEST-ONLY Friend", leader: true, assistant: false, afk: true,
    cast: { name: "TEST-ONLY Bolt", startMs: 0, endMs: 1000, interruptible: false } });
  // Each answer as [secret, value inside].
  const read = () => addon.eval(`local function look(v) if issecretvalue(v) then return { true, rawget(v, "n") } end return { false, v } end
    return { look(UnitIsGroupLeader("party1")), look(UnitIsGroupAssistant("party1")), look(UnitIsAFK("party1")),
      look(select(8, UnitCastingInfo("party1"))) }`);
  expect(read(), "plain").toEqual([[false, true], [false, false], [false, true], [false, true]]);
  addon.eval(`local u, s = __wfgWorld.units.party1, __wfgWorld.secret
    u.leader, u.assistant, u.afk, u.cast.interruptible = s(true), s(false), s(true), s(false)`);
  expect(read(), "secret fields").toEqual([[true, true], [true, false], [true, true], [true, true]]);
  addon.eval("__wfgWorld.units.party1.cast.channel = true");
  expect(addon.eval(`local v = select(7, UnitChannelInfo("party1")) return { issecretvalue(v), rawget(v, "n") }`), "a channel too").toEqual([true, true]);
});

// UnitIsUnit is RequiresComparableUnitTokens (FailureMode ReturnNothing) and SecretWhenUnitComparisonRestricted;
// C_Secrets.CanCompareUnitTokens says which pairs may be compared (SecretPredicatesDocumentation.lua,
// SecretPredicateAPIDocumentation.lua, UnitDocumentation.lua, both clients).
it("UnitIsUnit answers a secret while comparison is restricted, and nothing for a pair that may not be compared", () => {
  const addon = createAddon();
  addon.world.setUnit("target", { name: "TEST-ONLY Mob" });
  addon.world.setUnit("boss1", { name: "TEST-ONLY Mob" });
  // [CanCompareUnitTokens, number of returns, secret, value inside] for a pair.
  const read = (a, b) => addon.eval(`local r = { UnitIsUnit("${a}", "${b}") } local v = r[1]
    return { C_Secrets.CanCompareUnitTokens("${a}", "${b}"), #r, issecretvalue(v), issecretvalue(v) and rawget(v, "n") or v }`);
  addon.eval("__wfgWorld.units.boss1 = __wfgWorld.units.target");
  expect(read("target", "boss1"), "open").toEqual([true, 1, false, true]);
  expect(read("boss1", "nameplate1"), "open, another pair").toEqual([true, 1, false, false]);
  addon.eval("__wfgWorld.unitComparisonSecret = true");
  expect(read("target", "boss1"), "restricted, a pair with target").toEqual([true, 1, true, true]);
  expect(read("boss1", "nameplate1"), "restricted, an off-limits pair").toEqual([false, 0, false]);
});

// SecureActionButton_ShouldUseOnKeyDown decides the phase with GetCVarBool("ActionButtonUseKeyDown")
// (Blizzard_FrameXML/SecureTemplates.lua, both clients), so the world's own read and a secure button never disagree.
it("a secure button's click phase and GetCVarBool read the same ActionButtonUseKeyDown value", () => {
  const addon = createAddon();
  // [GetCVarBool, acts on down, acts on up] for a fresh secure button.
  const read = () => addon.eval(`local b = CreateFrame("Button", nil, UIParent, "SecureActionButtonTemplate")
    b:RegisterForClicks("AnyDown", "AnyUp")
    return { GetCVarBool("ActionButtonUseKeyDown"), __wfgStub.secureActs(b, "LeftButton", true) ~= false, __wfgStub.secureActs(b, "LeftButton", false) ~= false }`);
  expect(read(), "the default").toEqual([true, true, false]);
  addon.eval('SetCVar("ActionButtonUseKeyDown", "0")');
  expect(read(), "switched off").toEqual([false, false, true]);
});

// A wrapped click runs its pre-snippet before the button's OnClick (Wrapped_Click in
// Interface/AddOns/Blizzard_RestrictedAddOnEnvironment/SecureHandlers.lua, both clients): false stops the click, another
// answer replaces the button, and an attribute it sets is read by the same click's SecureActionButton_OnClick, whose
// SecureActionButton_ShouldUseOnKeyDown takes the useOnKeyDown attribute before the CVar
// (Interface/AddOns/Blizzard_FrameXML/SecureTemplates.lua).
it("a secure button's wrapped click runs its pre-snippet first: it can stop the click, rename its button or pick the edge", () => {
  const addon = createAddon();
  // [acts on down, acts on up] for a click of `button` on a secure button wrapped with `pre`, and what the snippet saw.
  const read = (pre, button = "LeftButton") => addon.eval(`local header = CreateFrame("Frame", "TEST_ONLY_Header", UIParent, "SecureHandlerBaseTemplate")
    local b = CreateFrame("Button", nil, UIParent, "SecureActionButtonTemplate")
    b:RegisterForClicks("AnyDown", "AnyUp")
    SecureHandlerWrapScript(b, "OnClick", header, ${JSON.stringify(pre)})
    __seen = {}
    return { __wfgStub.secureActs(b, "${button}", true), __wfgStub.secureActs(b, "${button}", false), table.concat(__seen, ", ") }`);
  expect(read("__seen[#__seen + 1] = tostring(down) .. ' ' .. button .. ' ' .. control:GetName()"), "nothing returned: the click goes on by the CVar (key down)").toEqual(["LeftButton", false, "true LeftButton TEST_ONLY_Header, false LeftButton TEST_ONLY_Header"]);
  expect(read("return false"), "false: no edge acts").toEqual([false, false, ""]);
  expect(read('self:SetAttribute("useOnKeyDown", false)'), "the snippet's attribute counts for this click: the release acts").toEqual([false, "LeftButton", ""]);
  expect(read('if button == "Keybind" then return "LeftButton" end return false', "Keybind"), "H65-CR-7 a new button: the click goes on, the action run with that button").toEqual(["LeftButton", false, ""]);
});

// C_UnitAuras.GetAuraDuration returns a LuaDurationObject with no secret tag of its own
// (Blizzard_APIDocumentationGenerated/UnitAuraDocumentation.lua); the object's HasSecretValues is ReturnsNeverSecret
// (LuaDurationObjectAPIDocumentation.lua). Its getters answering with secrets is the stricter guess.
it("an aura with hidden times gives a duration object that holds them hidden, and plain times give plain answers", () => {
  const addon = createAddon();
  addon.world.setUnit("target", { name: "TEST-ONLY Mob", auras: [{ name: "TEST-ONLY Hex", auraInstanceID: 7, duration: 10, expirationTime: 110 }] });
  // [HasSecretValues, then each getter as [secret, value inside]] for the aura's object at time 100.
  const read = () => addon.eval(`__wfgStub.now = 100 local d = C_UnitAuras.GetAuraDuration("target", 7)
    local function look(v) if issecretvalue(v) then return { true, rawget(v, "n") } end return { false, v } end
    return { d:HasSecretValues(), look(d:GetStartTime()), look(d:GetTotalDuration()), look(d:GetEndTime()), look(d:GetRemainingDuration()), d:IsZero() }`);
  expect(read(), "plain").toEqual([false, [false, 100], [false, 10], [false, 110], [false, 10], false]);
  addon.eval(`local a = __wfgWorld.units.target.auras[1] a.duration, a.expirationTime = __wfgWorld.secret(10), __wfgWorld.secret(110)`);
  expect(read(), "hidden").toEqual([true, [true, 100], [true, 10], [true, 110], [true, 10], false]);
});

// world.secretReads is the harness's own worst case: Blizzard_APIDocumentationGenerated (UnitDocumentation.lua, both
// clients) tags neither UnitOnTaxi nor UnitIsDeadOrGhost secret. A hidden boolean is what a truth test is refused on.
it("a yes/no read the secret-read switch hides answers a hidden boolean, so an unguarded truth test raises", () => {
  const addon = createAddon();
  addon.eval("__wfgWorld.secretReads.UnitOnTaxi = true __wfgWorld.secretReads.UnitIsDeadOrGhost = true");
  expect(addon.eval(`local t, d = UnitOnTaxi("player"), UnitIsDeadOrGhost("player")
    return { issecretvalue(t), rawget(t, "n"), issecretvalue(d), rawget(d, "n") }`)).toEqual([true, false, true, false]);
  expect(addon.eval(`return { pcall(assert(loadstring('if UnitOnTaxi("player") then return 1 end', "@Modules/TEST-ONLY.lua"))) }`),
    "a truth test in addon code").toEqual([false, "Modules/TEST-ONLY.lua:1: attempt to perform boolean test on a secret value"]);
});

// Blizzard_SharedXMLBase/CallbackRegistry.lua's CallbackRegistryMixin (both clients): RegisterCallback keeps one
// callback per owner per event, generates an owner for nil, refuses a number owner, keeps extra arguments in a
// closure and returns the owner; UnregisterCallback drops one.
it("EventRegistry keeps one callback per owner, passes the extra arguments, and unregisters", () => {
  const addon = createAddon();
  const seen = addon.eval(`local out, me = {}, {}
    local function note(tag) return function(...) out[#out + 1] = tag .. ":" .. table.concat({ select(2, ...) }, ",") end end
    local mine = EventRegistry:RegisterCallback("TEST-ONLY", note("first"), me)
    EventRegistry:RegisterCallback("TEST-ONLY", note("second"), me)
    local made = EventRegistry:RegisterCallback("TEST-ONLY", note("extra"), nil, "a", "b")
    EventRegistry:TriggerEvent("TEST-ONLY", "p")
    EventRegistry:UnregisterCallback("TEST-ONLY", made)
    EventRegistry:TriggerEvent("TEST-ONLY", "q")
    local ok = pcall(EventRegistry.RegisterCallback, EventRegistry, "TEST-ONLY", note("n"), 5)
    return { out, mine == me, type(made), ok }`);
  expect(seen).toEqual([["extra:a,b,p", "second:p", "second:q"], true, "number", false]);
});

// C_Item.GetItemInfo returns ... sellPrice, classID, subclassID, bindType, expansionID, setID, isCraftingReagent
// (Blizzard_APIDocumentationGenerated/ItemDocumentation.lua, both clients).
it("GetItemInfo gives the item's own class, subclass and reagent flag, as GetItemInfoInstant does", () => {
  const addon = createAddon();
  addon.eval("__wfgWorld.items[2589].reagent = true");
  expect(addon.eval(`local i = { C_Item.GetItemInfo(2589) } local n = { C_Item.GetItemInfoInstant(2589) }
    return { i[12], i[13], i[17], n[6], n[7] }`)).toEqual([7, 5, true, 7, 5]);
});

// GetEffectiveAlpha is in SimpleFrameAPIDocumentation.lua:366 only; MinimapFrameAPIDocumentation.lua has no
// SetBlipTexture (both clients); GameMenuFrameButtonTemplate is forever's Blizzard_GameMenu/Shared/GameMenuFrame.xml
// only; live SecretAspectConstantsDocumentation.lua ends at RadialProgress (no FrameStrata).
it("the widget lists hold only what each client has: GetEffectiveAlpha on frames, no SetBlipTexture, Forever's game menu template", () => {
  const addon = createAddon();
  expect(addon.eval(`local f = CreateFrame("Frame", nil, UIParent)
    return { type(f.GetEffectiveAlpha), type(f:CreateTexture().GetEffectiveAlpha), type(f:CreateFontString().GetEffectiveAlpha),
      type(Minimap.SetBlipTexture), CreateFrame("Button", nil, UIParent, "GameMenuFrameButtonTemplate") ~= nil, Enum.SecretAspect.FrameStrata }`),
  "Forever").toEqual(["function", "nil", "nil", "nil", true, 16777216]);
  const retail = createAddon({ client: RETAIL_CLIENT });
  expect(retail.eval(`local ok, err = pcall(CreateFrame, "Button", nil, UIParent, "GameMenuFrameButtonTemplate")
    return { ok, err:match("unknown template") ~= nil, Enum.SecretAspect.FrameStrata == nil, Enum.SecretAspect.RadialProgress }`),
  "Retail").toEqual([false, true, true, 8388608]);
});

// GetWidth and GetHeight take ignoreRect, Default = false (SimpleScriptRegionAPIDocumentation.lua, both clients), and
// Blizzard_SharedXMLBase/AnchorUtil.lua's FormatFrame prints GetSize() as the "calculated size" and GetSize(true) as
// the "explicit size": a frame stretched between two anchored edges answers its laid-out size.
it("a frame given a size and stretched between two anchors reports the stretched size; ignoreRect gives the one set", () => {
  const addon = createAddon();
  const out = addon.eval(`local p = CreateFrame("Frame", nil, UIParent) p:SetSize(300, 200) p:SetPoint("CENTER")
    local f = CreateFrame("Frame", nil, p) f:SetSize(100, 20)
    f:SetPoint("TOPLEFT", p, "TOPLEFT") f:SetPoint("BOTTOMRIGHT", p, "BOTTOMRIGHT")
    local one = CreateFrame("Frame", nil, p) one:SetSize(100, 20) one:SetPoint("LEFT", p, "LEFT")
    local w, h = f:GetSize()
    return { w, h, f:GetWidth(true), f:GetHeight(true), f:GetRight() == p:GetRight(), f:GetTop() == p:GetTop(), one:GetWidth(), one:GetHeight() }`);
  expect(out).toEqual([300, 200, 100, 20, true, true, 100, 20]);
});

// Blizzard_UIPanelTemplates/Shared/UIPanelTemplatesShared.lua:147-151 sets a button's normal and highlight textures and
// reads each back; SimpleTextureBaseAPIDocumentation.lua's GetTexCoord answers the four corners (both clients), never
// nothing: Blizzard hands an untouched texture's coordinates straight back to SetTexCoord (forever
// Blizzard_SharedMapDataProviders/FrameCloneManager.lua:119, Blizzard_SharedXMLBase/AnchorUtil.lua:374-380,
// TextureUtil.lua:67). The whole-texture corners for an unset one are the stub's guess.
it("getters answer what their setter stored, HasScript the kind's script list and IsForbidden false; unset textures stay nil and unset coordinates are the whole texture", () => {
  const addon = createAddon();
  const out = addon.eval(`local b = CreateFrame("Button", nil, UIParent)
    local unset = b:GetNormalTexture() == nil and b:GetHighlightTexture() == nil
    b:SetNormalTexture("TEST-ONLY-UP") b:SetHighlightTexture("TEST-ONLY-LIT")
    local n, h = b:GetNormalTexture(), b:GetHighlightTexture()
    local first = n:GetTexture()
    b:SetNormalTexture("TEST-ONLY-UP2")
    local t = b:CreateTexture() t:SetTexCoord(0.1, 0.9, 0.2, 0.8)
    local four = { t:GetTexCoord() }
    return { unset, n:GetObjectType(), first, h:GetDrawLayer(), b:GetNormalTexture() == n, n:GetTexture(), four,
      b:HasScript("OnClick"), CreateFrame("Frame"):HasScript("OnClick"), t:HasScript("OnShow"), b:IsForbidden(), { b:CreateTexture():GetTexCoord() } }`);
  expect(out).toEqual([true, "Texture", "TEST-ONLY-UP", "HIGHLIGHT", true, "TEST-ONLY-UP2", [0.1, 0.2, 0.1, 0.8, 0.9, 0.2, 0.9, 0.8], true, false, false, false, [0, 0, 0, 1, 1, 0, 1, 1]]);
});

// The client runs OnShow when a frame comes into view and OnHide when it leaves it, once each (Blizzard relies on it:
// Blizzard_EncounterTimeline/EncounterTimelineView.lua:192-203, Blizzard_GlueXML/Mainline/CharacterSelect.lua:2701).
it("a frame shown or hidden under a hidden parent runs its OnShow or OnHide only when it comes into or leaves view", () => {
  const addon = createAddon();
  const runs = addon.eval(`local p = CreateFrame("Frame") local c, seen = CreateFrame("Frame", nil, p), {}
    c:SetScript("OnShow", function() seen[#seen + 1] = "show" end)
    c:SetScript("OnHide", function() seen[#seen + 1] = "hide" end)
    c:Hide() p:Hide() c:Show() seen[#seen + 1] = "|" p:Show() seen[#seen + 1] = "|"
    p:Hide() c:Hide() seen[#seen + 1] = "|" p:Show()
    return table.concat(seen, " ")`);
  expect(runs).toBe("hide | show | hide |");
});

// Blizzard_APIDocumentationGenerated/UnitAuraDocumentation.lua:264-284 (forever) GetAuraDispelTypeColor: the curve is
// read "with the dispel type ID used as the 'x' value", the curve is Nilable = false, and the answer is
// SecretWhenUnitAuraRestricted. The IDs are the world's copy of the addon's own (world.dispelTypeIds), not sourced.
it("the dispel colour call reads the curve at the debuff's type number, and hides the colour of a hidden type", () => {
  const addon = createAddon();
  addon.world.setUnit("target", { name: "TEST-ONLY Mob" });
  const out = addon.eval(`local s = __wfgWorld.secret
    __wfgWorld.addAura("target", { name = "TEST-ONLY A", isHarmful = true, dispelName = "Magic", auraInstanceID = 501 })
    __wfgWorld.addAura("target", { name = "TEST-ONLY B", isHarmful = true, dispelName = s("Curse"), auraInstanceID = 502 })
    local c = C_CurveUtil.CreateColorCurve() c:AddPoint(0, CreateColor(1, 0, 0)) c:AddPoint(1, CreateColor(0, 0, 1)) c:AddPoint(2, CreateColor(0, 1, 0))
    local plain = C_UnitAuras.GetAuraDispelTypeColor("target", 501, c)
    local hidden = C_UnitAuras.GetAuraDispelTypeColor("target", 502, c)
    return { plain.r, plain.g, plain.b, issecretvalue(hidden.r), issecretvalue(hidden.g), rawget(hidden.g, "n") }`);
  expect(out).toEqual([0, 0, 1, true, true, 1]);
});

// Blizzard_FrameXMLUtil/Mainline/DifficultyUtil.lua (forever and live; Forever loads the Mainline file too,
// Blizzard_FrameXMLUtil.toc:33-36): bands >= 5, >= 3, >= -4, then the trivial range, on UnitEffectiveLevel, two
// returns; Blizzard_FrameXMLBase/Constants.lua:195-213 the colours. The trivial range itself is the world's guess.
it("the level colour uses the client's bands and colours and answers its highlight colour too", () => {
  const addon = createAddon();
  const out = addon.eval(`local o = {} for _, l in ipairs({ 65, 63, 56, 55, 53, 52 }) do local c = GetCreatureDifficultyColor(l) o[#o + 1] = l .. ":" .. c.r .. "," .. c.g .. "," .. c.b end
    local _, lit = GetQuestDifficultyColor(56)
    return { UnitLevel("player"), o, select("#", GetCreatureDifficultyColor(56)), lit.g }`);
  expect(out).toEqual([60, ["65:1,0.1,0.1", "63:1,0.5,0.25", "56:1,0.82,0", "55:0.25,0.75,0.25", "53:0.25,0.75,0.25", "52:0.5,0.5,0.5"], 2, 1]);
});

// Blizzard_SharedXMLBase/CvarUtil.lua:9-15 (forever and live, Blizzard_SharedXMLBase.toc:23): the global SetCVar turns
// a boolean into "1" or "0" before C_CVar.SetCVar; a test's own SetCVar still hears C_CVar.SetCVar.
it("the global SetCVar stores a boolean as 1 or 0, and C_CVar.SetCVar reaches a test's own SetCVar", () => {
  const addon = createAddon();
  const out = addon.eval(`SetCVar("TEST_ONLY_ON", true) SetCVar("TEST_ONLY_OFF", false) C_CVar.SetCVar("TEST_ONLY_RAW", 2)
    local plain = { GetCVar("TEST_ONLY_ON"), GetCVarBool("TEST_ONLY_ON"), GetCVar("TEST_ONLY_OFF"), GetCVar("TEST_ONLY_RAW") }
    local orig, heard = SetCVar, nil
    SetCVar = function(name) heard = name end
    C_CVar.SetCVar("TEST_ONLY_HEARD", "1") SetCVar = orig
    return { plain, heard }`);
  expect(out).toEqual([["1", true, "0", "2"], "TEST_ONLY_HEARD"]);
});

// Blizzard_APIDocumentationGenerated/CVarDocumentation.lua SetCVar (forever :131-148, live :118-135): value is
// Nilable and the call returns success, a bool; CvarUtil.lua:9-15 returns C_CVar.SetCVar's result and passes nil on as
// nil. What the client then holds for a nil value is game-only: the stub clears it (TEST-ONLY guess).
it("SetCVar and C_CVar.SetCVar answer true, and a nil value is never stored as the text nil (H46-2-3)", () => {
  const addon = createAddon();
  const out = addon.eval(`SetCVar("TEST_ONLY_B", "1") C_CVar.SetCVar("TEST_ONLY_C", "1")
    local ok = { SetCVar("TEST_ONLY_A", 1), C_CVar.SetCVar("TEST_ONLY_A", 2), select("#", SetCVar("TEST_ONLY_A", 3)) }
    SetCVar("TEST_ONLY_B", nil) C_CVar.SetCVar("TEST_ONLY_C", nil)
    return { ok, GetCVar("TEST_ONLY_B") == nil, GetCVar("TEST_ONLY_C") == nil }`);
  expect(out).toEqual([[true, true, 1], true, true]);
});

// Blizzard_AuraContainer (forever and live identical): Blizzard_AuraContainerFrameProviders.lua AcquireFrame makes a
// batch when no frame is free and CreateFrame runs initializeFrame on each new one; Blizzard_AuraContainerShared.lua:
// 100-106 FrameCreationBatchSize = 10; Blizzard_AuraContainerGroups.lua:239-254 shows up to maxFrameCount.
it("an aura group makes another batch of ten buttons when its auras outnumber them, dressing each, in a fight too", () => {
  const addon = createAddon();
  const out = addon.eval(`for i = 1, 15 do __wfgWorld.addAura("player", { name = "TEST-ONLY " .. i, isHelpful = true, auraInstanceID = 600 + i }) end
    local inits, fought = 0, 0
    local init = function(b) inits = inits + 1 if InCombatLockdown() then fought = fought + 1 end b:SetSize(20, 20) end
    local c = CreateFrame("AuraContainer", nil, UIParent, "CustomAuraContainerTemplate")
    c:AddAuraGroup("a", "HELPFUL", { maxFrameCount = 32, layout = {}, initializeFrame = init })
    c:AddAuraGroup("b", "HELPFUL", { maxFrameCount = 12, layout = {}, initializeFrame = init })
    c:SetUnit("player") c:SetEnabled(true)
    local function shown(g) local n = 0 for _, b in ipairs(c.__groups[g].buttons) do if b.__shown then n = n + 1 end end return n end
    local before = { #c.__groups[1].buttons, shown(1), #c.__groups[2].buttons, shown(2), inits }
    __wfgWorld.combat(true)
    for i = 16, 21 do __wfgWorld.addAura("player", { name = "TEST-ONLY " .. i, isHelpful = true, auraInstanceID = 600 + i }) end
    c:UpdateAllAuras()
    return { before, { #c.__groups[1].buttons, shown(1), inits, fought } }`);
  expect(out).toEqual([[20, 15, 20, 12, 40], [30, 21, 50, 10]]);
});

// Blizzard_AuraContainer/Blizzard_CustomAuraContainer.lua:286-304 (forever and live identical): AddAuraGroup calls
// frameProvider:CreateFrameBatch() before registering the group, whatever maxFrameCount is; Blizzard_AuraContainerShared.lua
// :105 FrameCreationBatchSize = 10; Blizzard_AuraContainerFrameProviders.lua CreateFrame runs initializeFrame on each.
it("a new aura group makes and dresses a first batch of ten buttons, even when it shows fewer (H46-2-1)", () => {
  const addon = createAddon();
  const out = addon.eval(`local c = CreateFrame("AuraContainer", nil, UIParent, "CustomAuraContainerTemplate")
    local dressed = 0 local init = function() dressed = dressed + 1 end
    c:AddAuraGroup("a", "HELPFUL", { maxFrameCount = 4, layout = {}, initializeFrame = init })
    c:AddAuraGroup("b", "HELPFUL", { maxFrameCount = 1, layout = {}, initializeFrame = init })
    return { #c.__groups[1].buttons, #c.__groups[2].buttons, dressed }`);
  expect(out).toEqual([10, 10, 20]);
});

// helpers.mjs's TIDY_ENV and TOOLS_ENV use the world's hooksecurefunc (wow-world.lua), which already hooks methods on
// tables: a hooked function keeps its results and the hook is counted (stub.hooks), as in a plain client.
it("a client set up with TIDY_ENV keeps the world's hooksecurefunc: every result kept, every hook counted", () => {
  const addon = createAddon();
  addon.eval(TIDY_ENV);
  expect(addon.eval(`TEST_ONLY_A = function() return 42, 7 end local before = __wfgStub.hooks or 0
    hooksecurefunc("TEST_ONLY_A", function() end)
    __t = { m = function() return 1, 2 end } hooksecurefunc(__t, "m", function() end)
    return { select("#", TEST_ONLY_A()), select("#", __t.m()), __wfgStub.hooks - before }`)).toEqual([2, 2, 2]);
  expect(addon.eval(`function TEST_ONLY_I() return 1, nil, 3, nil end hooksecurefunc("TEST_ONLY_I", function() end)
    return { select("#", TEST_ONLY_I()), (select(3, TEST_ONLY_I())) }`), "a nil among the results keeps the ones after it (H44 guess 10)").toEqual([4, 3]);
});

// live ContentTrackingDocumentation.lua:313-324 CONTENT_TRACKING_UPDATE (type, id, isTracked); the trackers name the third
// argument "added" and play the new-entry fanfare on it (Blizzard_ObjectiveTracker/Blizzard_AdventureObjectiveTracker.lua:
// 38-44, Blizzard_AchievementObjectiveTracker.lua:16-22), so a stop says false.
it("on Retail, stopping the tracking of a collectable says it is no longer tracked", () => {
  const addon = createAddon({ client: RETAIL_CLIENT });
  expect(addon.eval(`local seen = {} local f = CreateFrame("Frame") f:RegisterEvent("CONTENT_TRACKING_UPDATE")
    f:SetScript("OnEvent", function(_, _, kind, id, tracked) seen[#seen + 1] = { kind, id, tracked } end)
    __wfgWorld.collectables[0] = { { id = 5, title = "TEST-ONLY" } } C_ContentTracking.StopTracking(0, 5, 2) return seen`)).toEqual([[0, 5, false]]);
});

// live UnitAuraDocumentation.lua:395-410 GetPlayerAuraBySpellID is RequiresNonSecretAura, and
// SecretPredicatesDocumentation.lua:28-31 says such a call "will return no values" for a secret aura.
it("on Retail, asking for one of your auras by spell id answers nothing for a hidden aura", () => {
  const addon = createAddon({ client: RETAIL_CLIENT });
  expect(addon.eval(`__wfgWorld.units.player.auras = { __wfgWorld.secret(1), { spellId = 7, name = "TEST-ONLY" } }
    return { C_UnitAuras.GetPlayerAuraBySpellID(99999) == nil, C_UnitAuras.GetPlayerAuraBySpellID(7).name }`)).toEqual([true, "TEST-ONLY"]);
});

// Blizzard_APIDocumentationGenerated/UnitAuraDocumentation.lua:128-148 and :264-284 (both clients):
// GetAuraApplicationDisplayCount and GetAuraDispelTypeColor are RequiresValidUnitAuraInstance, and
// UnitAuraSharedDocumentation.lua:39-41 gives that precondition FailureMode "ReturnNothing".
it("the aura-instance reads answer nothing for an aura instance the unit does not have (H46-2-4)", () => {
  const addon = createAddon();
  const out = addon.eval(`local curve = C_CurveUtil.CreateColorCurve() curve:AddPoint(0, CreateColor(1, 0, 0))
    return { select("#", C_UnitAuras.GetAuraDispelTypeColor("player", 424242, curve)),
      select("#", C_UnitAuras.GetAuraApplicationDisplayCount("player", 424242, 2, 99)) }`);
  expect(out).toEqual([0, 0]);
});

// Blizzard_FrameXMLUtil/AuraUtil.lua:270-296 (forever and live identical): a leading "!" negates a filter word
// ("!PLAYER" gives the auras not cast by the player); EXTERNAL_DEFENSIVE, CROWD_CONTROL, BIG_DEFENSIVE, IMPORTANT and
// the rest narrow the list; INCLUDE_NAME_PLATE_ONLY and MAW cannot be negated. A test flags an aura for a narrowing
// word in its TEST-ONLY __words set; nameplate-only and Torghast auras are not modelled, so those two pass every aura.
it("the world's aura reads apply every '!' word and the narrowing words (H46-2-5)", () => {
  const addon = createAddon();
  addon.world.setUnit("target", { name: "TEST-ONLY Dummy" });
  const out = addon.eval(`__wfgWorld.addAura("target", { name = "TEST-ONLY Mine", isHarmful = true, sourceUnit = "player" })
    __wfgWorld.addAura("target", { name = "TEST-ONLY Theirs", isHarmful = true, sourceUnit = "target" })
    __wfgWorld.addAura("player", { name = "TEST-ONLY Buff" })
    __wfgWorld.addAura("player", { name = "TEST-ONLY Wall", __words = { BIG_DEFENSIVE = true } })
    local function names(unit, filter)
      local out = {} for i = 1, 4 do local a = C_UnitAuras.GetAuraDataByIndex(unit, i, filter) if a then out[#out + 1] = a.name end end
      return table.concat(out, ",")
    end
    return { names("target", "HARMFUL|!PLAYER"), names("player", "HELPFUL|BIG_DEFENSIVE"), names("player", "HELPFUL|!BIG_DEFENSIVE"),
      names("player", "HELPFUL|IMPORTANT"), names("player", "HELPFUL|!MAW|INCLUDE_NAME_PLATE_ONLY") }`);
  expect(out).toEqual(["TEST-ONLY Theirs", "TEST-ONLY Wall", "TEST-ONLY Buff", "", "TEST-ONLY Buff,TEST-ONLY Wall"]);
});

// Blizzard_AuraContainer/Blizzard_CustomAuraContainer.lua (forever and live identical): AddAuraGroup asserts a
// non-empty key, a valid filter string and a new key (:286-291), then its options (:1-36, :143-194);
// Blizzard_FrameXMLUtil/AuraUtil.lua:270-320 lists the filter words and IsValidFilterString's messages.
it("an aura container refuses a group the client's asserts refuse, with the client's message, and keeps the good ones", () => {
  const addon = createAddon();
  const out = addon.eval(`local c = CreateFrame("AuraContainer", nil, UIParent, "CustomAuraContainerTemplate")
    local function try(key, filter, opts)
      local ok, err = pcall(c.AddAuraGroup, c, key, filter, opts) return ok or err
    end
    return { try("a", "HELPFUL|!RAID PLAYER", { maxFrameCount = 2 }), try("a", "HELPFUL", { maxFrameCount = 2 }), try("", "HELPFUL", {}),
      try("b", "HELPFUL|TEST_ONLY_NO_SUCH", {}), try("b", "HELPFUL|!", {}), try("b", "HELPFUL", { maxFrameCount = 2.5 }),
      try("b", "HELPFUL", { maxFrameCount = math.huge, layout = { elementSpacing = "2" } }), try("b", "HELPFUL", { layout = { forceNewLine = 1 } }),
      try("b", "HELPFUL", { layout = { elementWidth = -1 } }), try("b", "HELPFUL", { sortMethod = 99 }), try("b", "HELPFUL", { initializeFrame = 1 }),
      #c.__groups }`);
  expect(out).toEqual([true, "aura group 'a' already exists with this key.", "groupKey must be a non-empty string.",
    "Unknown aura filter component: 'TEST_ONLY_NO_SUCH'", "A negation prefix ('!') must be followed by a filter component.",
    "maxFrameCount must be a non-negative integer or infinity.", "elementSpacing must be a number.", "forceNewLine must be a boolean.",
    "elementWidth must be a non-negative number.", "sortMethod must be a valid AuraContainerSortMethod.", "initializeFrame must be a function or nil.", 1]);
});

// Blizzard_AuraContainer/Blizzard_CustomAuraContainer.lua:228-256 (forever and live identical): CopyAndValidateInboundTable
// starts from the defaults and merges the caller's options only when given, and the layout is always a merged copy of
// the layout defaults (Blizzard_AuraContainerShared.lua:127-165), so neither a missing options table nor a missing
// layout is an error.
it("an aura container takes a group with no options, or options without a layout (H46-2-2)", () => {
  const addon = createAddon();
  const out = addon.eval(`local c = CreateFrame("AuraContainer", nil, UIParent, "CustomAuraContainerTemplate")
    local a = { pcall(c.AddAuraGroup, c, "a", "HELPFUL") }
    local b = { pcall(c.AddAuraGroup, c, "b", "HELPFUL", { maxFrameCount = 2 }) }
    return { a[1], tostring(a[2]), b[1], tostring(b[2]), #c.__groups }`);
  expect(out).toEqual([true, "nil", true, "nil", 2]);
});

// The harness's own diagnostics (no client rule): a click whose handler raises leaves no click behind, so a
// restricted call made after it reads as made outside any hardware event, and the error goes on unchanged.
it("a click whose handler raises ends its hardware event and passes the error on", () => {
  const addon = createAddon();
  expect(addon.eval(`local b = CreateFrame("Button", nil, UIParent) b:SetScript("OnClick", function() error("TEST-ONLY", 0) end)
    local ok, err = pcall(__wfgStub.click, b) C_AuctionHouse.CancelAuction(7)
    return { ok, err, __wfgWorld.ah.restricted[1].clicked }`)).toEqual([false, "TEST-ONLY", false]);
});

// The harness's own diagnostics (no client rule): the traceback of an error raised in a click handler keeps the
// handler's own frames (H46-2-6).
it("a click handler's error keeps the handler's stack in the traceback the test prints", () => {
  const addon = createAddon();
  let message = "";
  try {
    addon.eval(`local b = CreateFrame("Button", nil, UIParent)
      b:SetScript("OnClick", function() local function TEST_ONLY_DEEP() error("TEST-ONLY boom") end TEST_ONLY_DEEP() end)
      __wfgStub.click(b)`);
  } catch (e) { message = String(e.message || e); }
  expect(message).toContain("TEST-ONLY boom");
  expect(message).toContain("TEST_ONLY_DEEP");
});

// Blizzard's own code leans on the client running an edit box's scripts for code-set text and focus:
// forever Blizzard_AutoComplete/AutoComplete.lua:401 and Blizzard_ChatFrameBase/Shared/ChatFrameEditBox.lua:530
// (its comment: setting the text from code clears the userInput flag), and
// Blizzard_SharedXML/Shared/InputBox/InputBoxTemplates.lua:180-207 (SearchBoxTemplate_ClearText). That they run at
// once, and only on a change, is the stub's guess.
it("an edit box runs OnTextChanged for code-set text and its focus scripts when the focus changes; typing runs it once", () => {
  const addon = createAddon();
  expect(addon.eval(`local seen = {} local e = CreateFrame("EditBox", nil, UIParent)
    e:SetScript("OnTextChanged", function(_, user) seen[#seen + 1] = "text:" .. tostring(user) end)
    e:SetScript("OnEditFocusGained", function() seen[#seen + 1] = "gained" end)
    e:SetScript("OnEditFocusLost", function() seen[#seen + 1] = "lost" end)
    e:SetText("a") e:SetText("a") e:SetFocus() e:SetFocus() e:ClearFocus() e:ClearFocus() __wfgStub.type(e, "b")
    local fs = UIParent:CreateFontString() fs:SetFont("TEST-ONLY", 12, "") fs:SetText("c")
    return table.concat(seen, " ")`)).toBe("text:false gained lost text:true");
});

// Blizzard_AuraContainer/Blizzard_ManagedAuraContainer.lua:518-525 ParseAllAuras clears the groups and returns while
// not IsEnabled(), before any aura source, Edit Mode's included; Blizzard_AuraContainer.lua:24-25 IsEnabled is
// `self.enabled == true` (both clients).
it("a switched-off aura container shows nothing in Edit Mode, though its preview is on", () => {
  const addon = createAddon();
  const shown = addon.eval(`local c = CreateFrame("AuraContainer", nil, UIParent, "CustomAuraContainerTemplate")
    c:AddAuraGroup("x", "HELPFUL", { maxFrameCount = 1, layout = {}, initializeFrame = function(b) b:SetSize(20, 20) end })
    c:SetUnit("player")
    __wfgStub.editMode = true c:SetEnabled(false)
    local off = c.__groups[1].buttons[1].__shown
    c:SetEnabled(true)
    return { off, c.__groups[1].buttons[1].__shown }`);
  expect(shown).toEqual([false, true]);
});

// FCF_GetNextOpenChatWindowIndex looks only up to Constants.ChatFrameConstants.MaxChatWindows, 10, and answers nil
// past it (Blizzard_ChatFrameBase/Shared/FloatingChatFrame.lua:26-34, ChatConstantsDocumentation.lua:214); then
// FCF_OpenNewWindow returns nothing, else `chatFrame, chatFrameIndex` (Mainline/FloatingChatFrame.lua, forever
// :707-710 and :755, live :522-525 and :570).
it("FCF_OpenNewWindow gives the window and its number up to the tenth window, then nothing", () => {
  const addon = createAddon();
  const out = addon.eval(`local made = {}
    for n = 1, 8 do local f, i = FCF_OpenNewWindow("TEST-ONLY " .. n) made[n] = f:GetName() .. " " .. i end
    return { made[1], made[8], select("#", FCF_OpenNewWindow("TEST-ONLY full")) }`);
  expect(out).toEqual(["ChatFrame3 3", "ChatFrame10 10", 0]);
});

// ChatFrame1 to ChatFrame10 are declared in Blizzard_ChatFrameBase/Mainline/FloatingChatFrame.xml (forever :709-762,
// live :698-751), so all ten exist from login, each with its tab and edit box, and NUM_CHAT_WINDOWS is
// Constants.ChatFrameConstants.MaxChatWindows (Blizzard_DeprecatedChatInfo/Deprecated_ChatFrame.lua:18;
// ChatConstantsDocumentation.lua:214, Value 10). A fresh character shows only General and Combat Log.
it("the world starts with the game's ten chat windows, 3 to 10 hidden", () => {
  const addon = createAddon();
  const out = addon.eval(`local shown = {}
    for i = 1, 10 do shown[i] = _G["ChatFrame" .. i]:IsShown() and _G["ChatFrame" .. i .. "Tab"]:IsShown() end
    return { NUM_CHAT_WINDOWS, #CHAT_FRAMES, CHAT_FRAMES[10], ChatFrame10EditBox ~= nil, ChatFrame11 == nil, shown[1], shown[2], shown[3], shown[10] }`);
  expect(out).toEqual([10, 10, "ChatFrame10", true, true, true, true, false, false]);
});

// With all ten windows made at login, FCF_OpenNewWindow shows the first hidden one from 3 instead of making a frame.
it("FCF_OpenNewWindow shows a window that was there from login", () => {
  const addon = createAddon();
  const out = addon.eval(`local before = ChatFrame3 local f = FCF_OpenNewWindow("TEST-ONLY")
    return { f == before, f:IsShown(), ChatFrame3Tab:IsShown(), #CHAT_FRAMES, NUM_CHAT_WINDOWS }`);
  expect(out).toEqual([true, true, true, 10, 10]);
});

// Blizzard_SharedXMLBase/CallbackRegistry.lua (both clients, identical): RegisterCallback raises for a non-string
// event, then for a non-function func, before the owner rules (:112-117); TriggerEvent (:187-188) and
// UnregisterCallback (:225-226) raise for a non-string event.
it("EventRegistry refuses a missing callback and an event name that is not text, with the client's messages", () => {
  const addon = createAddon();
  const errs = addon.eval(`local function why(...) local ok, err = pcall(...) return ok and "ok" or err:match("CallbackRegistryMixin.*$") end
    local R = EventRegistry
    return { why(R.RegisterCallback, R, "TEST-ONLY", nil, {}), why(R.RegisterCallback, R, 5, function() end, {}),
      why(R.RegisterCallback, R, 5, nil, 5), why(R.UnregisterCallback, R, 5, nil), why(R.TriggerEvent, R, 5),
      why(R.TriggerEvent, R, "TEST-ONLY") }`);
  expect(errs).toEqual([
    "CallbackRegistryMixin::RegisterCallback 'func' requires function type.",
    "CallbackRegistryMixin::RegisterCallback 'event' requires string type.",
    "CallbackRegistryMixin::RegisterCallback 'event' requires string type.",
    "CallbackRegistryMixin:UnregisterCallback 'event' requires string type.",
    "CallbackRegistryMixin:TriggerEvent 'event' requires string type.",
    "ok",
  ]);
});

// /home/user/blizz/forever/Interface/AddOns/Blizzard_APIDocumentationGenerated/ActionBarFrameDocumentation.lua
// (IsEquippedAction carries RequiresValidActionSlot) and ActionBarSharedDocumentation.lua (its FailureMode is
// ReturnNothing): a slot outside the bars answers nothing instead of raising.
it("C_ActionBar.IsEquippedAction answers nothing for a slot outside 1 to 180, and a worn item's slot answers true", () => {
  const addon = createAddon();
  const out = addon.eval(`__wfgWorld.setAction(7, { id = 133, equipped = true })
    local function count(...) return select("#", ...) end
    return { count(C_ActionBar.IsEquippedAction(0)), count(C_ActionBar.IsEquippedAction(181)),
      C_ActionBar.IsEquippedAction(7), C_ActionBar.IsEquippedAction(8), (pcall(C_ActionBar.IsEquippedAction, "x")) }`);
  expect(out).toEqual([0, 0, true, false, false]);
});

// /home/user/blizz/forever/Interface/AddOns/Blizzard_TrainerUI/Mainline/Blizzard_TrainerUI.lua:469 reads
// serviceName, serviceType, texture, reqLevel, serviceSubText, category = GetTrainerServiceInfo(index).
it("the world's GetTrainerServiceInfo answers name, kind, icon, level, rank and category in the client's order", () => {
  const addon = createAddon();
  const out = addon.eval(`__wfgWorld.trainer = { services = { { name = "TEST-ONLY Bolt", cost = 5, icon = 135808, level = 4,
      rank = "TEST-ONLY Rank 2", category = "TEST-ONLY Cat" } } }
    return { GetTrainerServiceInfo(1) }`);
  expect(out).toEqual(["TEST-ONLY Bolt", "available", 135808, 4, "TEST-ONLY Rank 2", "TEST-ONLY Cat"]);
});

// /home/user/blizz/forever/Interface/AddOns/Blizzard_APIDocumentationGenerated/UnitDocumentation.lua:1257-1267:
// UnitGetDetailedHealPrediction(unit, healerUnit, healPredictionCalculator) has no Returns.
it("UnitGetDetailedHealPrediction fills the calculator and returns nothing", () => {
  const addon = createAddon();
  const out = addon.eval(`local calc = CreateUnitHealPredictionCalculator()
    return { select("#", UnitGetDetailedHealPrediction("player", "player", calc)), calc.unit }`);
  expect(out).toEqual([0, "player"]);
});

// /home/user/blizz/forever/Interface/AddOns/Blizzard_DeprecatedSpellBook/Deprecated_SpellBook.lua:4-6: the fallbacks
// load only while GetCVarBool("loadDeprecationFallbacks"). The world defines them, so the CVar reads on (its default
// is a guess: not in Blizzard's source).
it("the deprecation fallbacks CVar reads on in the world that defines the fallback globals", () => {
  const addon = createAddon();
  const out = addon.eval(`return { GetCVar("loadDeprecationFallbacks"), GetCVarBool("loadDeprecationFallbacks"), type(IsPlayerSpell),
    type(ChatFrame_AddMessageEventFilter) }`);
  expect(out).toEqual(["1", true, "function", "function"]);
});

// /home/user/blizz/forever/Interface/AddOns/Blizzard_APIDocumentationGenerated/UnitDocumentation.lua:4552-4561
// (UnitPowerUpdate): the payload is unitTarget, powerType, neither nilable.
it("a world power or combo change fires UNIT_POWER_UPDATE with its power type, one event per type", () => {
  const addon = createAddon();
  const out = addon.eval(`__wfgWorld.setUnit("player", { ptypeName = "MANA" })
    local seen, f = {}, CreateFrame("Frame")
    f:RegisterEvent("UNIT_POWER_UPDATE")
    f:SetScript("OnEvent", function(_, _, unit, powerType) seen[#seen + 1] = unit .. " " .. tostring(powerType) end)
    __wfgWorld.setUnit("player", { power = 10, combo = 2 })
    table.sort(seen)
    return seen`);
  expect(out).toEqual(["player COMBO_POINTS", "player MANA"]);
});

// /home/user/blizz/forever/Interface/AddOns/Blizzard_APIDocumentationGenerated/UnitDocumentation.lua:4407-4415
// (UnitMaxpower; live :4271-4279): the payload is unitTarget, powerType, neither nilable.
it("a world change of a unit's maximum power fires UNIT_MAXPOWER with the unit's power type", () => {
  const addon = createAddon();
  const out = addon.eval(`__wfgWorld.setUnit("player", { ptypeName = "ENERGY" })
    local seen, f = {}, CreateFrame("Frame")
    f:RegisterEvent("UNIT_MAXPOWER")
    f:SetScript("OnEvent", function(_, _, unit, powerType) seen[#seen + 1] = unit .. " " .. tostring(powerType) end)
    __wfgWorld.setUnit("player", { maxpower = 777 })
    return seen`);
  expect(out).toEqual(["player ENERGY"]);
});

// /home/user/blizz/forever/Interface/AddOns/Blizzard_APIDocumentationGenerated/LuaCurveObjectConstantsDocumentation.lua:
// Linear "Linearly interpolates between points", Step "snapping to values exactly"; CurveUtilDocumentation.lua:21-29
// CreateCurve. An unset type interpolates: Blizzard_SharedXMLBase/CurveConstants.lua:3-6 calls the untyped ZeroToOne
// curve "the identity function".
it("a linear or untyped curve blends between its points and clamps at the ends, a step curve snaps", () => {
  const addon = createAddon();
  const out = addon.eval(`local function curve(kind) local c = C_CurveUtil.CreateCurve() if kind then c:SetType(kind) end
      c:AddPoint(1, 100) c:AddPoint(0, 0) return c end
    local linear, step, untyped = curve(Enum.LuaCurveType.Linear), curve(Enum.LuaCurveType.Step), curve()
    local col = C_CurveUtil.CreateColorCurve() col:SetType(Enum.LuaCurveType.Linear)
    col:AddPoint(0, CreateColor(0, 0, 0, 0)) col:AddPoint(1, CreateColor(1, 0.5, 1, 1))
    local mid = col:Evaluate(0.5)
    return { linear:Evaluate(0.25), step:Evaluate(0.25), untyped:Evaluate(0.5), linear:Evaluate(-1), linear:Evaluate(2),
      step:Evaluate(-1), mid.r, mid.g, mid.a, C_CurveUtil.CreateCurve():Evaluate(0) == nil }`);
  expect(out).toEqual([25, 0, 50, 0, 100, 0, 0.5, 0.25, 0.5, true]);
});

// /home/user/blizz/forever/Interface/AddOns/Blizzard_SharedXMLBase/CurveConstants.lua:3-24 (listed at
// Blizzard_SharedXMLBase.toc:41 on both clients): ZeroToOne, ScaleTo100, Reverse and ReverseTo100.
it("the world has the client's shared curves, CurveConstants", () => {
  const addon = createAddon();
  const out = addon.eval(`local C = CurveConstants
    return { C.ZeroToOne:Evaluate(0.3), C.ScaleTo100:Evaluate(0.25), C.Reverse:Evaluate(0.25), C.ReverseTo100:Evaluate(0.25) }`);
  expect(out).toEqual([0.3, 25, 0.75, 75]);
});

// The managed-frame containers (scripts/lib/wow-managed.lua; Interface/AddOns/Blizzard_ManagedFrameSystem/Shared/
// ManagedFrameSystem.lua ManagedFrameMixin:OnShow, ManagedFrameContainerMixin:UpdateFrame, Blizzard_SharedXML/
// LayoutFrame.lua VerticalLayoutMixin:LayoutChildren, both clients): a managed frame that shows is re-parented to its
// container and every shown child is laid out again, in layoutIndex order.
it("a managed frame that shows is taken into its container, and the container lays out its shown children", () => {
  const addon = createAddon();
  expect(addon.eval(`local head = CreateFrame("Frame", "TalkingHeadFrame", UIParent) head:SetSize(100, 40) head:Hide()
    local loot = CreateFrame("Frame", "GroupLootContainer", UIParent) loot:SetSize(50, 20) loot:Hide()
    head:SetPoint("CENTER", UIParent, "CENTER", 300, 0)
    head:Show() loot:Show()
    local p1, _, _, _, y1 = head:GetPoint(1)
    local p2, _, _, _, y2 = loot:GetPoint(1)
    local box = BottomManagedFrameContainer
    local out = { head:GetParent() == box, loot:GetParent() == box, p1, y1, p2, y2, box:GetHeight(), head.layoutIndex }
    loot:Hide()
    local _, _, _, _, y3 = head:GetPoint(1)
    out[#out + 1] = y3
    return out`)).toEqual([true, true, "TOP", -30, "TOP", 0, 70, 8, 0]);
});

it("a managed frame already shown when it is made is taken into its container at PLAYER_ENTERING_WORLD", () => {
  const addon = createAddon();
  addon.eval(`local f = CreateFrame("Frame", "ArenaEnemyFramesContainer", UIParent) f:SetSize(60, 75)
    local h = CreateFrame("Frame", "VehicleSeatIndicator", UIParent) h:Hide()`);
  // Whether the shown frame is in the right container, and the hidden one still on UIParent.
  const parents = () => addon.eval("return { ArenaEnemyFramesContainer:GetParent() == RightManagedFrameContainer, VehicleSeatIndicator:GetParent() == UIParent }");
  expect(parents(), "made shown: no OnShow yet").toEqual([false, true]);
  addon.login();
  expect(parents(), "taken in at PLAYER_ENTERING_WORLD; a hidden one left").toEqual([true, true]);
});

it("a frame moved by Edit Mode or marked ignoreFramePositionManager stays where it is", () => {
  const addon = createAddon();
  expect(addon.eval(`local a = CreateFrame("Frame", "DurabilityFrame", UIParent) a:Hide() a.IsInDefaultPosition = function() return false end
    local b = CreateFrame("Frame", "VehicleSeatIndicator", UIParent) b:Hide() b.ignoreFramePositionManager = true
    a:Show() b:Show()
    return { a:GetParent() == UIParent, b:GetParent() == UIParent }`)).toEqual([true, true]);
});

it("addon code that shows a managed frame in a fight starts a layout that is blocked on a protected managed frame", () => {
  const addon = createAddon();
  addon.eval(`local extra = CreateFrame("Frame", "ExtraAbilityContainer", UIParent) extra:Hide()
    CreateFrame("Button", "ExtraActionButton1", extra) extra:Show()
    local head = CreateFrame("Frame", "TalkingHeadFrame", UIParent) head:Hide()`);
  addon.world.combat(true);
  addon.eval(`assert(loadstring("TalkingHeadFrame:Show()", "@Modules/TEST-ONLY.lua"))()`);
  expect(addon.eval(`local out = {} for _, v in ipairs(__wfgStub.violations) do out[#out + 1] = v.text end __wfgStub.clearViolations() return out`))
    .toEqual(["blocked in combat: Modules/TEST-ONLY.lua:1 called ClearAllPoints on the protected frame ExtraAbilityContainer",
      "blocked in combat: Modules/TEST-ONLY.lua:1 called SetPoint on the protected frame ExtraAbilityContainer",
      "blocked in combat: Modules/TEST-ONLY.lua:1 called SetSize on the protected frame BottomManagedFrameContainer"]);
  expect(addon.eval("return TalkingHeadFrame:GetParent() == BottomManagedFrameContainer"), "the unprotected one still moves").toBe(true);
});

// Blizzard_SharedXMLBase/CallbackRegistry.lua TriggerEvent and UnregisterCallback (both clients): a callback removed
// during a run before its turn does not run; one registered during the run waits for the next.
it("EventRegistry skips a callback removed mid-dispatch and runs one added mid-dispatch only on the next event", () => {
  const addon = createAddon();
  expect(addon.eval(`local seen, a, b = {}, {}, {}
    EventRegistry:RegisterCallback("TEST-ONLY", function()
      seen[#seen + 1] = "a"
      EventRegistry:UnregisterCallback("TEST-ONLY", b)
      EventRegistry:RegisterCallback("TEST-ONLY", function() seen[#seen + 1] = "c" end, {})
    end, a)
    EventRegistry:RegisterCallback("TEST-ONLY", function() seen[#seen + 1] = "b" end, b)
    EventRegistry:TriggerEvent("TEST-ONLY")
    local first = table.concat(seen, " ")
    seen = {}
    EventRegistry:UnregisterCallback("TEST-ONLY", a)
    EventRegistry:TriggerEvent("TEST-ONLY")
    return { first, table.concat(seen, " ") }`)).toEqual(["a", "c"]);
});

// Blizzard_StaticPopup/StaticPopup.lua StaticPopup_Show, Blizzard_StaticPopup_Game/GameDialog.lua's show condition and
// GameDialog.xml's four StaticPopup frames (both clients): the game declines, calling OnCancel(nil, data) and answering nil.
it("StaticPopup_Show declines a dialog without whileDead while the player is dead, and a fifth popup", () => {
  const addon = createAddon();
  addon.world.setUnit("player", { name: "TEST-ONLY Me", dead: true });
  expect(addon.eval(`local cancelled = {}
    StaticPopupDialogs.TEST_ONLY_LIVE = { OnCancel = function(_, data) cancelled[#cancelled + 1] = data end }
    StaticPopupDialogs.TEST_ONLY_DEAD = { whileDead = 1 }
    local live = StaticPopup_Show("TEST_ONLY_LIVE", nil, nil, "x")
    local dead = StaticPopup_Show("TEST_ONLY_DEAD")
    for i = 1, 3 do StaticPopup_Show("TEST_ONLY_" .. i) end
    local fifth = StaticPopup_Show("TEST_ONLY_5")
    local again = StaticPopup_Show("TEST_ONLY_1")
    return { live == nil, cancelled[1], dead ~= nil, fifth == nil, again ~= nil }`)).toEqual([true, "x", true, true, true]);
});
