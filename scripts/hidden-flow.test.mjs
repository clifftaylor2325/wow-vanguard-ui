// Proved, not tested (scripts/lib/hidden-flow.mjs): hidden values followed inside a function to where they error, the
// guards that clear them, the flows left unfollowed, protected calls in fight handlers, and the repo against its list.

import { expect, it } from "vitest";
import { flowKey, hiddenFlows, proofAt, protectedInFights } from "./lib/hidden-flow.mjs";

// A TEST-ONLY plan: what the docs let the client hide for a few calls, an event and a structure.
const PLAN = {
  functions: {
    UnitHealth: { returns: [{ hide: true, type: "number" }] },
    UnitClass: { returns: [{ hide: true, type: "string" }, { hide: true, type: "string" }] },
    UnitLevel: { returns: [{ hide: false, type: "number" }] },
    "C_UnitAuras.GetAuraDataByIndex": { returns: [{ hide: true, type: "AuraData" }] },
    "C_TestOnly.GetUnlisted": { returns: [{ hide: true, type: "TestOnlyUnlisted" }] },
  },
  events: { UNIT_SPELLCAST_START: { payload: [{ hide: false }, { hide: true }, { hide: true }] } },
  structures: { AuraData: { applications: { hide: true, type: "number" }, name: { hide: false, type: "string" } } },
};

// The uses found in a TEST-ONLY function with `body`: "name use" for each finding.
const found = (body) => hiddenFlows("Modules/TEST-ONLY.lua", `-- t\nlocal function f(unit)\n${body}\nend\n`, PLAN).found.map((f) => `${f.name} ${f.use}`);

// The same for the flows left unfollowed.
const unknown = (body) => hiddenFlows("Modules/TEST-ONLY.lua", `-- t\nlocal function f(unit)\n${body}\nend\n`, PLAN).unknown.map((f) => `${f.name} ${f.use}`);

it("hidden flow: a hidden return reaching a comparison, arithmetic, a join, a length, a truth test or an index", () => {
  expect(found("local hp = UnitHealth(unit)\nif hp > 0 then end")).toEqual(["hp compare"]);
  expect(found("local hp = UnitHealth(unit)\nlocal x = hp * 2")).toEqual(["hp arithmetic"]);
  expect(found('local hp = UnitHealth(unit)\nprint("hp " .. hp)')).toEqual(["hp join"]);
  expect(found("local _, class = UnitClass(unit)\nreturn #class, T[class]")).toEqual(["class length", "class index"]);
  expect(found("local hp = UnitHealth(unit)\nif hp then end\nlocal y = hp or 0")).toEqual(["hp truth", "hp truth"]);
  expect(found("if UnitHealth(unit) == 0 then end")).toEqual(["UnitHealth() compare"]);
});

it("hidden flow: a guard earlier in the function, a plain helper around the call or a file's alias clears it", () => {
  expect(found("local hp = UnitHealth(unit)\nif ns.IsSecret(hp) then return end\nif hp > 0 then end")).toEqual([]);
  expect(found("local hp = ns.PlainNumber(UnitHealth(unit))\nif hp and hp > 0 then end")).toEqual([]);
  const aliased = "local isSecret = ns.IsSecret\n-- t\nlocal function f(unit)\nlocal hp = UnitHealth(unit)\nif isSecret(hp) then return end\nreturn hp > 1\nend\n";
  expect(hiddenFlows("Modules/TEST-ONLY.lua", aliased, PLAN).found).toEqual([]);
  expect(found("local hp = UnitHealth(unit)\nhp = 3\nif hp > 0 then end"), "a new value lets it go").toEqual([]);
  expect(found("local lvl = UnitLevel(unit)\nif lvl > 0 then end"), "a return the docs never hide").toEqual([]);
});

it("H79-j-4 hidden flow: a guard on the wrong branch, an ignored answer, a sink inside a guard's arguments, or hp = hp + 1 still reach the sink", () => {
  expect(found("local hp = UnitHealth(unit)\nhp = hp + 1"), "the old value read on the right side").toEqual(["hp arithmetic"]);
  expect(found("local hp = UnitHealth(unit)\nif not ns.IsSecret(hp) then return end\nif hp > 0 then end"), "returns when plain").toEqual(["hp compare"]);
  expect(found("local hp = UnitHealth(unit)\nlocal s = ns.IsSecret(hp)\nreturn hp * 2"), "answer only stored").toEqual(["hp arithmetic"]);
  expect(found("local hp = UnitHealth(unit)\nreturn ns.PlainNumber(hp * 100)"), "arithmetic before the guard").toEqual(["hp arithmetic"]);
  expect(found("local hp = UnitHealth(unit)\nlocal n = ns.PlainNumber(hp)\nif hp > 0 then end"), "a plain copy leaves the value hidden").toEqual(["hp compare"]);
  expect(found("return ns.PlainNumber(UnitHealth(unit) * 100)"), "a hidden call in an expression there").toEqual(["UnitHealth() arithmetic"]);
});

it("H84-R3-5 hidden flow: a reassignment whose right side runs on to the next line still reads the old value", () => {
  expect(found("local hp = UnitHealth(unit)\nhp =\n  hp + 1")).toEqual(["hp arithmetic"]);
  expect(found("local hp = UnitHealth(unit)\nhp = 1 +\n  hp")).toEqual(["hp arithmetic"]);
  expect(found("local hp = UnitHealth(unit)\nhp = 1\nif hp > 0 then end"), "a statement that ends on its line").toEqual([]);
});

it("H79-j-4 hidden flow: what still clears it: a guard that returns on the hidden answer, an and-chain, a plain copy given back, a new hidden value", () => {
  expect(found("local hp = UnitHealth(unit)\nif not ns.IsSecret(hp) and hp > 0 then end")).toEqual([]);
  expect(found("local hp = UnitHealth(unit)\nif not canaccessvalue(hp) then return end\nif hp > 0 then end")).toEqual([]);
  expect(found("local hp = UnitHealth(unit)\nif ns.IsTrue(hp) and hp then end")).toEqual([]);
  expect(found("local hp, m = UnitHealth(unit), 1\nhp, m = ns.PlainNumber(hp), 2\nif hp and hp > 0 then end")).toEqual([]);
  expect(found("local hp = UnitHealth(unit)\nhp = UnitHealth(unit)\nif hp > 0 then end"), "held again by its own statement").toEqual(["hp compare"]);
});

it("H84-R3-3 hidden flow: a guard whose plain branch returns the value, or a stored answer the function returns on, clears it", () => {
  expect(found("local hp = UnitHealth(unit)\nif not ns.IsSecret(hp) then return hp * 2 end\nreturn 0")).toEqual([]);
  expect(found("local hp = UnitHealth(unit)\nif not ns.IsSecret(hp) then return hp .. '%' end\nreturn '?'")).toEqual([]);
  expect(found("local hp = UnitHealth(unit)\nlocal hidden = ns.IsSecret(hp)\nif hidden then return end\nreturn hp > 0")).toEqual([]);
  expect(found("local hp = UnitHealth(unit)\nif not ns.IsSecret(hp) then return hp * 2 end\nreturn hp + 1"), "held again after the plain branch").toEqual(["hp arithmetic"]);
  expect(found("local hp = UnitHealth(unit)\nlocal hidden = ns.IsSecret(hp)\nif not hidden then return end\nreturn hp > 0"), "returns on the plain answer").toEqual(["hp compare"]);
  expect(found("local hp = UnitHealth(unit)\nlocal ok = canaccessvalue(hp)\nif not ok then return end\nreturn hp > 0"), "a readable ask stored").toEqual([]);
});

it("H84-R3-4 hidden flow: a guard whose answer decides nothing, or decides only the hidden branch or an inner block, leaves the value held", () => {
  expect(found("local hp = UnitHealth(unit)\nprint(ns.IsSecret(hp))\nreturn hp > 0"), "the answer ignored").toEqual(["hp compare"]);
  expect(found("local hp = UnitHealth(unit)\nif ns.IsSecret(hp) then print(1) end\nreturn hp > 0"), "an if that does not return").toEqual(["hp compare"]);
  expect(found("local hp = UnitHealth(unit)\nif ns.IsSecret(hp) then local y = hp + 1 end"), "the hidden branch").toEqual(["hp arithmetic"]);
  expect(found("local hp = UnitHealth(unit)\nif x then if ns.IsSecret(hp) then return end end\nreturn hp > 0"), "inside another branch").toEqual(["hp compare"]);
  expect(found("local hp = UnitHealth(unit)\nif x then if ns.IsSecret(hp) then return end\nlocal y = hp + 1 end"), "the rest of that branch").toEqual([]);
  expect(unknown("local hp = UnitHealth(unit)\nif ns.IsSecret(hp) == false then return end\nreturn hp > 0"), "a shape it can't judge").toContain("hp compare");
});

it("H79 review hidden flow: only an if that opens with the ask, joins it by or and returns clears the value after it", () => {
  expect(found("local hp = UnitHealth(unit)\nif ns.IsSecret(hp) or x then return end\nreturn hp > 0"), "or, then return").toEqual([]);
  expect(unknown("local v = UnitHealth(unit)\nif ns.IsSecret(v) and x then return end\nif v > 5 then end"), "and").toContain("v compare");
  expect(unknown("local v = UnitHealth(unit)\nlocal ok = not ns.IsSecret(v) and v > 0\nreturn v + 1"), "a stored and chain").toContain("v arithmetic");
  expect(unknown("local v = UnitHealth(unit)\nif ns.IsSecret(v) or x then print(1) end\nreturn v > 0"), "or without a return").toContain("v compare");
});

it("hidden flow: a widget method takes it; passed on, returned or stored it is unknown, never safe", () => {
  expect(found("local hp = UnitHealth(unit)\nbar:SetValue(hp)")).toEqual([]);
  expect(unknown("local hp = UnitHealth(unit)\nshow(hp)\nself.hp = hp\nreturn hp")).toEqual(["hp passed", "hp stored", "hp returned"]);
});

it("H84-R3-6 hidden flow: a widget method that refuses a hidden value from addon code is a finding", () => {
  expect(found("local hp = UnitHealth(unit)\nbar:SetWidth(hp)\nbar:SetPoint('TOP', nil, 'TOP', 0, hp)\ncd:SetCooldown(hp, 1)")).toEqual(["hp refused", "hp refused", "hp refused"]);
  expect(found("local hp = UnitHealth(unit)\nfs:SetText(hp)\nbar:SetValue(hp)\nbar:SetMinMaxValues(0, hp)"), "allowed on some kind of widget").toEqual([]);
});

it("H79-j-5 hidden flow: leaving through an upvalue, a table constructor or an addon method's arguments is unknown, never silent", () => {
  expect(unknown("local hp = UnitHealth(unit)\nlocal function g() return hp > 0 end\nreturn g")).toEqual(["hp upvalue"]);
  expect(unknown("local t = { UnitHealth(unit) }\nreturn t[1] > 0")).toEqual(["UnitHealth() stored"]);
  expect(unknown("local hp = UnitHealth(unit)\nlocal t = { now = hp }")).toEqual(["hp stored"]);
  expect(unknown("local hp = UnitHealth(unit)\nself:Paint(hp)\nbar:SetValue(hp)"), "a widget method still takes it").toEqual(["hp passed"]);
});

it("H79-j-5 hidden flow: followed through pcall, a local alias of the call, a handler's varargs and a handler given by name", () => {
  expect(found("local ok, hp = pcall(UnitHealth, unit)\nif ok and hp > 0 then end")).toEqual(["hp compare"]);
  expect(found("local ok = pcall(UnitLevel, unit)\nif ok then end"), "a return the docs never hide").toEqual([]);
  expect(hiddenFlows("Modules/TEST-ONLY.lua", "local get = UnitHealth\n-- t\nlocal function f(unit)\nlocal hp = get(unit)\nif hp > 0 then end\nend\n", PLAN).found.map((f) => `${f.name} ${f.source} ${f.use}`)).toEqual(["hp UnitHealth compare"]);
  const varargs = '-- t\nscope:On("UNIT_SPELLCAST_START", function(event, ...)\n local u, g, spell = ...\n if spell == 5 then end\nend)\n';
  expect(hiddenFlows("Modules/TEST-ONLY.lua", varargs, PLAN).found.map((f) => `${f.name} ${f.use}`)).toEqual(["spell compare"]);
  const named = '-- t\nfunction M.OnCast(event, unit, guid, spell)\n if spell == 5 then end\nend\nscope:On("UNIT_SPELLCAST_START", M.OnCast)\n';
  expect(hiddenFlows("Modules/TEST-ONLY.lua", named, PLAN).found.map((f) => `${f.fn} ${f.name} ${f.use}`)).toEqual(["M.OnCast spell compare"]);
});

it("H81-S3-1 hidden flow: followed through a call by name (ns.CallIf, ns.Client.Call, a file's own dispatcher), not one a guard answers", () => {
  expect(found('local hp = ns.CallIf(_G, "UnitHealth", unit)\nif hp > 0 then end')).toEqual(["hp compare"]);
  expect(found('local hp = ns.Client.Call("UnitHealth", unit)\nif hp > 0 then end')).toEqual(["hp compare"]);
  expect(found('local aura = ns.CallIf(C_UnitAuras, "GetAuraDataByIndex", unit, 1)\nif aura.applications > 1 then end')).toEqual(["aura.applications compare"]);
  expect(found('local aura = call("GetAuraDataByIndex", unit, 1)\nif aura.applications > 1 then end'), "a namespace's function by its own name").toEqual(["aura.applications compare"]);
  const said = '-- t\nlocal function said(name, ...)\nreturn ns.PlainText(ns.Client.Call(name, ...))\nend\n-- t\nlocal function f(unit)\nif said("UnitHealth", unit) then end\nend\n';
  expect(hiddenFlows("Modules/TEST-ONLY.lua", said, PLAN).found, "a helper that hands back a plain copy").toEqual([]);
});

it("H84-R3-10 hidden flow: a helper is plain only when each of its returns is a guard's answer, not when it merely calls one", () => {
  const logged = '-- c\nlocal function call(name, ...)\n  local v = _G[name](...)\n  if ns.IsSecret(v) then print("hidden") end\n  return v\nend\n-- f\nlocal function f(u)\n  local hp = call("UnitHealth", u)\n  return hp > 0\nend\n';
  expect(hiddenFlows("Modules/TEST-ONLY.lua", logged, PLAN).found.map((f) => `${f.fn}:${f.name} ${f.use}`)).toEqual(["f:hp compare"]);
  const chained = '-- t\nlocal function said(name, ...)\nreturn ns.PlainText(ns.Client.Call(name, ...))\nend\n-- t\nlocal function ask(name, ...)\nreturn said(name, ...)\nend\n-- t\nlocal function f(unit)\nif ask("UnitHealth", unit) then end\nend\n';
  expect(hiddenFlows("Modules/TEST-ONLY.lua", chained, PLAN).found, "through another plain helper").toEqual([]);
});

it("H81-S4-1 hidden flow: followed through `local get = _G.X`, `local get = C_X and C_X.Y` and each call of a multi-assign", () => {
  // The findings of a TEST-ONLY file whose function f first takes `alias` as a file-level local.
  const aliased = (alias, body) => hiddenFlows("Modules/TEST-ONLY.lua", `${alias}\n-- t\nlocal function f(unit)\n${body}\nend\n`, PLAN).found.map((f) => `${f.name} ${f.use}`);
  expect(aliased("local get = _G.UnitHealth", "local hp = get(unit)\nif hp > 0 then end")).toEqual(["hp compare"]);
  expect(aliased("local get = C_UnitAuras and C_UnitAuras.GetAuraDataByIndex", "local aura = get(unit, 1)\nif aura.applications > 1 then end")).toEqual(["aura.applications compare"]);
  const later = "local get = _G.UnitHealth\n-- t\nlocal function f(unit)\nlocal get = C_Spell and C_Spell.Other\nlocal ok, x = pcall(get, unit)\nif ok and x then end\nend\n";
  expect(hiddenFlows("Modules/TEST-ONLY.lua", later, PLAN).found, "a later local of the same name is not the call").toEqual([]);
  expect(found("local lvl, hp = UnitLevel(unit), UnitHealth(unit)\nif hp > 0 then end")).toEqual(["hp compare"]);
  expect(found("local hp, cls = UnitHealth(unit), 1\nif cls == 'x' then end"), "a call before the last gives one value").toEqual([]);
  expect(found("local _, c, d = UnitClass(unit), UnitClass(unit)\nif d == 'x' then end"), "the last gives all its values").toEqual(["d compare"]);
});

it("H84-R3-7 hidden flow: a local alias stands for the call only inside the function that declares it", () => {
  const shadowed = "local get = GetTime\n-- a\nlocal function a(u)\n  local get = UnitHealth\n  return ns.PlainNumber(get(u))\nend\n-- f\nlocal function f()\n  return get() > 5\nend\n";
  expect(hiddenFlows("Modules/TEST-ONLY.lua", shadowed, PLAN).found, "another function's alias").toEqual([]);
  const hidden = "local get = UnitHealth\n-- a\nlocal function a()\n  local get = GetTime\n  return get()\nend\n-- f\nlocal function f(u)\n  return get(u) > 5\nend\n";
  expect(hiddenFlows("Modules/TEST-ONLY.lua", hidden, PLAN).found.map((f) => `${f.fn}:${f.name} ${f.use}`), "the file's alias").toEqual(["f:UnitHealth() compare"]);
});

it("hidden flow: followed through an alias, the end of an and-chain, select(n, ...) and a bracket", () => {
  expect(found("local hp = UnitHealth(unit)\nlocal copy = hp\nif copy < 1 then end")).toEqual(["copy compare"]);
  expect(found('local hp = type(UnitHealth) == "function" and UnitHealth(unit)\nif hp > 1 then end')).toEqual(["hp compare"]);
  expect(found('local class = select(2, UnitClass("player"))\nreturn STYLES[class]')).toEqual(["class index"]);
  expect(found('local name = ok and (UnitClass("player"))\nif name == "x" then end')).toEqual(["name compare"]);
  expect(found('local class = ns.PlainText(select(2, UnitClass("player")))\nreturn STYLES[class]')).toEqual([]);
});

it("hidden flow: a hidden field of a structure a call returns, and a hidden event payload", () => {
  expect(found("local aura = C_UnitAuras.GetAuraDataByIndex(unit, 1)\nif aura and aura.applications > 1 and aura.name == 'x' then end")).toEqual(["aura.applications compare"]);
  const handler = '-- t\nscope:On("UNIT_SPELLCAST_START", function(event, unit, guid, spell)\n  if spell == 5 then end\n  if unit == "player" then end\nend)\n';
  expect(hiddenFlows("Modules/TEST-ONLY.lua", handler, PLAN).found.map((f) => `${f.name} ${f.source} ${f.use}`)).toEqual(["spell UNIT_SPELLCAST_START compare"]);
});

it("H81-S1 hidden flow: a field of a structure the plan does not list is judged where it is read, held or summed", () => {
  const get = "local aura = C_TestOnly.GetUnlisted(unit)\n";
  expect(found(`${get}local d = aura.duration\nif d > 0 then end`)).toEqual(["d compare"]);
  expect(found(`${get}local left = aura.expirationTime - GetTime()`)).toEqual(["aura.expirationTime arithmetic"]);
  expect(found(`${get}return aura.duration > 0`)).toEqual(["aura.duration compare"]);
  expect(found(`${get}local d = ns.PlainNumber(aura.duration)\nif d and d > 0 then end`)).toEqual([]);
});

it("H81-S2 hidden flow: a handler registered with a variable event name or wrapped in ns.Guard is followed", () => {
  // The findings of a TEST-ONLY file: M.OnCast compares its spell, registered as `register` says.
  const handler = (register) => hiddenFlows("Modules/TEST-ONLY.lua", `-- t\nfunction M.OnCast(event, unit, guid, spell)\n if spell == 5 then end\nend\n${register}\n`, PLAN).found.map((f) => `${f.fn} ${f.source} ${f.use}`);
  expect(handler("M.EVENTS = { UNIT_SPELLCAST_START = true }\nfor event in pairs(M.EVENTS) do scope:On(event, M.OnCast) end")).toEqual(["M.OnCast UNIT_SPELLCAST_START compare"]);
  expect(handler('scope:OnUnit("UNIT_SPELLCAST_START", ns.Guard("cast", M.OnCast), "player")')).toEqual(["M.OnCast UNIT_SPELLCAST_START compare"]);
  const literal = '-- t\nscope:On("UNIT_SPELLCAST_START", ns.Guard("cast", function(event, unit, guid, spell)\n if spell == 5 then end\nend))\n';
  expect(hiddenFlows("Modules/TEST-ONLY.lua", literal, PLAN).found.map((f) => `${f.name} ${f.use}`)).toEqual(["spell compare"]);
});

it("H84-R3-8 hidden flow: a loop's event variable stands for the events of the literal table it runs over, else its reads are unknown", () => {
  const PLAN2 = { ...PLAN, events: { ...PLAN.events, BAG_UPDATE: { payload: [{ hide: false }, { hide: false }] } } };
  // The findings and the flows left unfollowed of a TEST-ONLY file with a bag and a cast handler, bags registered as `loop` says.
  const flows = (loop) => {
    const r = hiddenFlows("Modules/TEST-ONLY.lua", `M.BAG_EVENTS = { "BAG_UPDATE" }\n-- bag\nlocal function onBag(event, bagID, slot)\n  if slot > 4 then return end\nend\n-- cast\nlocal function onCast(event, unit)\n  if ns.IsSecret(unit) then return end\nend\n${loop}\nscope:On("UNIT_SPELLCAST_START", onCast)\n`, PLAN2);
    return [r.found, r.unknown].map((list) => list.map((f) => `${f.fn}:${f.name} ${f.use}`));
  };
  expect(flows("for _, e in ipairs(M.BAG_EVENTS) do scope:On(e, onBag) end")).toEqual([[], []]);
  const [found2, unknown2] = flows("for _, e in ipairs(bagEvents()) do scope:On(e, onBag) end");
  expect(found2, "a table it can't read").toEqual([]);
  expect(unknown2).toContain("onBag:slot compare");
});

it("H84-R3-9 hidden flow: a handler given to On or OnUnit with a table of events is followed", () => {
  const h = '-- h\nlocal function onCast(event, unit, guid)\n  return guid == "x"\nend\n';
  // The findings and the flows left unfollowed of a TEST-ONLY file: `src`, "fn:name use" each.
  const flows = (src) => [hiddenFlows("Modules/TEST-ONLY.lua", src, PLAN)].flatMap((r) => [r.found, r.unknown].map((l) => l.map((f) => `${f.fn}:${f.name} ${f.use}`)));
  expect(flows(`${h}M.EVENTS = { "UNIT_SPELLCAST_START" }\nscope:OnUnit(M.EVENTS, onCast, "player")\n`)[0]).toEqual(["onCast:guid compare"]);
  expect(flows(`${h}scope:OnUnit({ "UNIT_SPELLCAST_START" }, onCast, "player")\n`)[0]).toEqual(["onCast:guid compare"]);
  const literal = '-- t\nscope:OnUnit({ "UNIT_SPELLCAST_START" }, function(event, unit, guid)\n  return guid == "x"\nend, "player")\n';
  expect(flows(literal)[0].map((f) => f.replace(/^.*?:/, ""))).toEqual(["guid compare"]);
  const unread = flows(`${h}scope:OnUnit(CB.EVENTS, onCast, "player")\nscope:On("UNIT_SPELLCAST_START", other)\n`);
  expect(unread[0], "a table it can't read").toEqual([]);
  expect(unread[1]).toContain("onCast:guid compare");
});

it("hidden flow: a finding's key names the file, function, source, value and use, not the line", () => {
  const [f] = hiddenFlows("Modules/TEST-ONLY.lua", "-- t\nfunction M.Go(unit)\nreturn UnitHealth(unit) + 1\nend\n", PLAN).found;
  expect([flowKey(f), f.line]).toEqual(["Modules/TEST-ONLY.lua|M.Go|UnitHealth|UnitHealth()|arithmetic", 3]);
});

// A TEST-ONLY file with a secure button and a handler for `event` whose body is `body`.
const secureFile = (event, body) => `local b = CreateFrame("Button", nil, UIParent, "SecureActionButtonTemplate")\n-- t\nscope:On("${event}", function()\n${body}\nend)\n`;

it("fight-protected: a protected method on the file's secure frame in a fight-time handler, outside a combat guard", () => {
  // The protected calls found for a handler of `event` with `body`.
  const names = (event, body) => protectedInFights("Modules/TEST-ONLY.lua", secureFile(event, body)).map((f) => f.name);
  expect(names("UNIT_AURA", "b:Show()")).toEqual(["b:Show"]);
  expect(names("UNIT_AURA", "if InCombatLockdown() then return end\nb:Show()"), "behind a guard").toEqual([]);
  expect(names("BAG_UPDATE", "b:Show()"), "not a fight-time event").toEqual([]);
  expect(names("UNIT_AURA", "other:Show()"), "not a secure frame").toEqual([]);
  const named = 'local b = CreateFrame("Button", nil, UIParent, "SecureActionButtonTemplate")\n-- t\nlocal function onAura()\nb:SetPoint("CENTER")\nend\nns.On("UNIT_AURA", onAura)\n';
  expect(protectedInFights("Modules/TEST-ONLY.lua", named).map((f) => f.fn)).toEqual(["onAura"]);
});

it("the repo: nothing new and nothing gone against scripts/hidden-flow-baseline.json", () => {
  const run = proofAt(".");
  expect([run.fresh, run.fixed]).toEqual([[], []]);
});
