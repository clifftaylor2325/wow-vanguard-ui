// Proved, not tested (round six): two rules read from the source rather than run in the test client. Everything here
// is pure but the last part, which reads the addon; scripts/check-code-quality.mjs and the edit-time check
// (scripts/agent-check.mjs) run it, and scripts/hidden-flow-baseline.json lists the findings that were there when it
// began. That list only shrinks: a new finding fails, and so does one it lists that is gone (take it off the list).
//
// hidden-flow: a value Blizzard's API docs say the client can hide (a call's return, an event's payload, a field of a
//   structure such a call returns; the blackout plan, scripts/lib/blackout.mjs) followed, inside one function, to a
//   place where a hidden value errors in the game: a comparison, arithmetic, a join with "..", a length, a truth test
//   (if, not, and, or) or a table index. A guard that asks (ns.IsSecret, ns.IsTrue, the game's issecretvalue
//   and canaccessvalue) about that name earlier in the function clears it, unless its answer is only stored (then a
//   later `if s then return end` on that local clears it) or it returns on the plain answer (then only that branch
//   reads it plain; H84-R3-3). An answer that decides nothing (given to a call, an if that does not return on it)
//   leaves it held, a guard inside a block clears it to that block's end, and a shape it can't judge makes later
//   reads unknown (H84-R3-4). A plain helper (ns.PlainNumber and the like) clears only the name given its result
//   (hp = ns.PlainNumber(hp)), and a sink inside a guard's arguments is still a sink. A value that leaves
//   the function (passed to another function or an addon's own method, returned, stored on a table or in a table
//   constructor, read by a nested function) is not followed: it is counted as unknown, never as safe. Widget methods
//   (fs:SetText(v), bar:SetValue(v)) take hidden values, so they are neither; one that refuses them from the addon's
//   code on every kind of widget (SetWidth, SetPoint, SetShown, SetCooldown: wow-aspects.lua's REFUSED) is a finding
//   (H84-R3-6). Calls are followed through pcall(F, ...)
//   and a file's local name for one, and handlers given by name and through their varargs (H79-j-5), and a call made
//   by name through a helper (ns.CallIf(_G, "UnitHealth", u), a file's own call("Name", ...); H81-S3-1), aliases written
//   `= _G.X` or `= C_X and C_X.Y` and each call of a list (`local a, b = X(), Y()`; H81-S4-1). A handler wrapped in
//   ns.Guard, or registered with a variable event name or a table of events (the strings of the literal table the file
//   writes or the loop runs over; when it can't read one, any event the file names, its reads unknown; H84-R3-8,
//   H84-R3-9), is followed too, and a field of a structure the plan does not list (AuraData) is judged where it is
//   read (H81-S1, H81-S2).
// fight-protected: inside a handler of a fight-time event (scripts/lib/fight-core.mjs's FIGHT_EVENTS), a method the
//   game protects in combat (Show, Hide, SetPoint, ...) called on a frame the same file made from a Secure template,
//   outside a combat guard. Calls such as SetAttribute are the blocking secure rule's already, on every path.

import fs from "node:fs";
import path from "node:path";
import { DIGEST, blackoutPlan, judgeBaseline } from "./blackout.mjs";
import { codeTokens, combatSafety, functionSpans, lineIndex, sourceFiles } from "./code-quality.mjs";
import { FIGHT_EVENTS } from "./fight-core.mjs";

export const FLOW_RULE = "hidden-flow";
export const PROTECTED_RULE = "fight-protected";
export const FLOW_BASELINE = "scripts/hidden-flow-baseline.json";

// The guards: a call whose arguments hold the name makes it safe from there on (ns.X or a bare global).
export const GUARDS = new Set(["IsSecret", "IsTrue", "PlainNumber", "PlainText", "PlainTable", "PlainCall", "PlainPoint",
  "issecretvalue", "canaccessvalue", "issecrettable", "canaccesstable"]);
// Words and operators that use the value next to them in a way a hidden value errors on.
const SINK_BEFORE = new Set(["if", "elseif", "while", "not", "<", ">", "+", "-", "*", "/", "%", "^", "#", "["]);
const SINK_AFTER = new Set(["then", "do", "and", "or", "<", ">", "+", "-", "*", "/", "%", "^", "]"]);
// The widget methods the test client allows (scripts/lib/wow-widget-api.lua): the method calls that take a hidden value.
const WIDGET_METHODS = new Set([...fs.readFileSync(new URL("./wow-widget-api.lua", import.meta.url), "utf8").matchAll(/"([A-Z]\w*)"/g)].map((m) => m[1]));
// The widget methods that refuse a hidden value from the addon's code on every kind of widget (scripts/lib/wow-aspects.lua's
// REFUSED, less the names its TAINTED_OK allows on some kind, which a read of the source can't tell apart; H84-R3-6).
const ASPECTS = fs.readFileSync(new URL("./wow-aspects.lua", import.meta.url), "utf8");
const TAINTED_OK = new Set([...ASPECTS.match(/local TAINTED_OK = \{([\s\S]*?)\n\}/)[1].matchAll(/(\w+) = \{/g)].map((m) => m[1]));
const REFUSED = new Set([...ASPECTS.match(/local REFUSED = \{([\s\S]*?)\n\}/)[1].matchAll(/"(\w+)"/g)].map((m) => m[1]).filter((m) => !TAINTED_OK.has(m)));
// Methods the game refuses on a protected frame in combat.
export const PROTECTED_METHODS = new Set(["Show", "Hide", "SetShown", "SetPoint", "ClearAllPoints", "SetAllPoints", "SetSize",
  "SetWidth", "SetHeight", "SetScale", "SetParent", "SetFrameStrata", "SetFrameLevel", "EnableMouse"]);

// Tokens ----------------------------------------------------------------------------------------------------------

// Whether tokens[k] is read as a field or method of what stands before it (t.x, t:x), not joined to it (a .. x).
function fieldAt(tokens, k) {
  return tokens[k - 1]?.text === ":" || (tokens[k - 1]?.text === "." && tokens[k - 2]?.text !== ".");
}

// The dotted name that ends at tokens[i] ("C_UnitAuras.GetAuraDataByIndex"), walking back over "." and words.
function dottedEndingAt(tokens, i) {
  let k = i;
  while (tokens[k - 1]?.text === "." && tokens[k - 2]?.kind === "word" && tokens[k - 3]?.text !== ".") k -= 2;
  if (fieldAt(tokens, k)) return null;
  return tokens.slice(k, i + 1).filter((t) => t.kind === "word").map((t) => t.text).join(".");
}

// The index of the bracket that closes the one at tokens[open].
function closeOf(tokens, open) {
  const pairs = { "(": ")", "[": "]", "{": "}" };
  let depth = 0;
  for (let k = open; k < tokens.length; k++) {
    if (pairs[tokens[k].text]) depth++;
    else if (Object.values(pairs).includes(tokens[k].text)) depth--;
    if (depth === 0) return k;
  }
  return tokens.length - 1;
}

// The operator text a value at tokens[j] meets on one side: "==", "~=", "<=", ">=", "..", or one token's text.
function opBefore(tokens, j) {
  const [a, b] = [tokens[j - 2]?.text, tokens[j - 1]?.text];
  if (b === "=" && ["=", "~", "<", ">"].includes(a)) return a + b;
  if (b === "." && a === ".") return "..";
  return b;
}

// The same, after a value that ends at tokens[j].
function opAfter(tokens, j) {
  const [a, b] = [tokens[j + 1]?.text, tokens[j + 2]?.text];
  if (b === "=" && ["=", "~", "<", ">"].includes(a)) return a + b;
  if (a === "." && b === ".") return "..";
  return a;
}

// How a value from tokens[first] to tokens[last] is used: a sink's name ("refused": an argument of a widget method that
// refuses it), "passed", "returned", "stored", or null.
function useOf(tokens, first, last) {
  const [before, after] = [opBefore(tokens, first), opAfter(tokens, last)];
  for (const op of [before, after]) if (["==", "~=", "<=", ">=", ".."].includes(op)) return op === ".." ? "join" : "compare";
  if (SINK_BEFORE.has(before) || SINK_AFTER.has(after)) return sinkName(before, after);
  if (before === "return") return "returned";
  if (before === "(" || before === ",") return argumentUse(tokens, first);
  if (before === "=" && tokens[first - 2]?.text !== "local" && [".", "]", "{"].includes(tokens[first - 3]?.text)) return "stored";
  return before === "{" ? "stored" : null;
}

// A sink's name from the operators around a value.
function sinkName(before, after) {
  if (before === "#") return "length";
  if (before === "[" && after === "]") return "index";
  if (["<", ">"].includes(before) || ["<", ">"].includes(after)) return "compare";
  if ([before, after].some((op) => ["+", "-", "*", "/", "%", "^"].includes(op))) return "arithmetic";
  return "truth";
}

// The call whose arguments hold tokens[i] directly: the index of its "(" (-1 at none).
function enclosingCall(tokens, i) {
  let depth = 0;
  for (let k = i - 1; k >= 0; k--) {
    if (tokens[k].text === ")") depth++;
    else if (tokens[k].text === "(" && depth > 0) depth--;
    else if (tokens[k].text === "(") return k;
  }
  return -1;
}

// How an argument at tokens[i] is used: by a widget method, "refused" when it refuses a hidden value from the addon's
// code (REFUSED), else nothing (fs:SetText(v) takes one); by any other call, an addon's own method (self:Paint(v))
// included, "passed".
function argumentUse(tokens, i) {
  const open = enclosingCall(tokens, i);
  const method = open > 1 && tokens[open - 2].text === ":" && WIDGET_METHODS.has(tokens[open - 1].text) && tokens[open - 1].text;
  return method ? (REFUSED.has(method) ? "refused" : null) : "passed";
}

// The guard (its own name, through a file's alias too) whose arguments hold tokens[first..last] as one whole argument,
// or null: a value inside an expression there (ns.PlainNumber(hp * 100)) meets the expression first (H79-j-4).
function guardedArgument(tokens, first, last, guards) {
  const open = enclosingCall(tokens, first);
  const whole = ["(", ","].includes(tokens[first - 1]?.text) && [")", ","].includes(opAfter(tokens, last));
  return whole && open > 0 ? (guards.get(tokens[open - 1].text) ?? null) : null;
}

// The guards with a file's own aliases added (`local isSecret = ns.IsSecret`): a Map of each name to the guard it is.
function guardsIn(tokens) {
  const guards = new Map([...GUARDS].map((g) => [g, g]));
  tokens.forEach((t, k) => {
    const alias = t.text === "local" && tokens[k + 2]?.text === "=" && tokens[k + 3]?.text === "ns" && tokens[k + 4]?.text === ".";
    if (alias && GUARDS.has(tokens[k + 5]?.text) && tokens[k + 6]?.text !== "(") guards.set(tokens[k + 1].text, tokens[k + 5].text);
  });
  return guards;
}

// The guards that answer whether a value can be read; the plain helpers hand back a plain copy and leave the value
// hidden. Those of them that answer true for a value that can be read (the rest answer true for a hidden one).
const ASKS = new Set(["IsSecret", "issecretvalue", "issecrettable", "canaccessvalue", "canaccesstable", "IsTrue"]);
const ASKS_READABLE = new Set(["canaccessvalue", "canaccesstable", "IsTrue"]);

// How far an ask's answer, read at tokens[first..last] (its call, or a local that stored it; readable: it answers true
// for a value that can be read), clears the name it asks about: a token index up to which it reads plain (Infinity:
// from here on), -1 (left held) or UNSURE (later reads are unknown). As an if's whole condition: returning on the
// hidden answer clears it to the end of the block holding the if; the plain answer's branch reads it plain (H84-R3-3).
// An and/or chain: see chainClears. An answer only stored, given to a call, or deciding only the hidden branch leaves
// it held; any other shape is unsure (H84-R3-4).
function clears(tokens, first, last, readable) {
  const negated = tokens[first - 1]?.text === "not";
  const [at, post] = [negated ? first - 2 : first - 1, tokens[last + 1]?.text];
  if (tokens[first - 1]?.text === "=" || [")", ","].includes(post)) return -1;
  if (["and", "or"].includes(post) || ["and", "or"].includes(tokens[at]?.text)) return chainClears(tokens, at, last, readable !== negated);
  if (!["if", "elseif"].includes(tokens[at]?.text) || post !== "then") return UNSURE;
  if (readable !== negated) return blockEnd(tokens, last + 1, true);
  return tokens[at].text === "if" && ["return", "break"].includes(tokens[last + 2]?.text) ? blockEnd(tokens, at, false) : -1;
}

// clears' answer for a shape it can't judge.
const UNSURE = -2;

// How far an ask in an and/or chain clears its name: only an if whose condition opens with the ask, joined by `or`,
// and whose branch returns or breaks, reads it plain after that if (a hidden value always takes the return). Any
// other chain (an `and`, a chain that doesn't return, an ask later in the chain) leaves later reads unsure.
function chainClears(tokens, at, last, plainWhenTrue) {
  if (tokens[at]?.text !== "if" || tokens[last + 1]?.text !== "or" || plainWhenTrue) return UNSURE;
  const then = thenAfter(tokens, last + 1);
  return then > 0 && ["return", "break"].includes(tokens[then + 1]?.text) ? blockEnd(tokens, at, false) : UNSURE;
}

// The index of the `then` that closes the condition running on from tokens[from], or -1.
function thenAfter(tokens, from) {
  let depth = 0;
  for (let k = from; k < tokens.length; k++) {
    const t = tokens[k].text;
    depth += ["(", "{", "["].includes(t) ? 1 : [")", "}", "]"].includes(t) ? -1 : 0;
    if (depth === 0 && t === "then") return k;
    if (depth < 0 || (tokens[k].kind === "word" && ["end", "do", "function"].includes(t))) return -1;
  }
  return -1;
}

// Lua's words that open a block (closed by end, or until for repeat).
const BLOCK_OPEN = new Set(["function", "if", "do", "repeat"]);

// The index of the end (or until) of the block that holds tokens[from]; with branch, the elseif, else or end that ends
// the branch a `then` at tokens[from] opens.
function blockEnd(tokens, from, branch) {
  let depth = 0;
  for (let k = from + (branch ? 1 : 0); k < tokens.length; k++) {
    const t = tokens[k].kind === "word" ? tokens[k].text : "";
    if (branch && depth === 0 && ["elseif", "else", "end"].includes(t)) return k;
    depth += BLOCK_OPEN.has(t) ? 1 : ["end", "until"].includes(t) ? -1 : 0;
    if (depth < 0) return k;
  }
  return tokens.length;
}

// Functions ---------------------------------------------------------------------------------------------------------

// The token indexes of a function's own body: inside it, not inside a function nested in it.
function ownTokens(spans, s) {
  const nested = spans.filter((n) => n.open > s.open && n.close < s.close);
  const out = [];
  for (let k = s.open + 1; k < s.close; k++) if (!nested.some((n) => n.open <= k && k <= n.close)) out.push(k);
  return out;
}

// The first argument of the On/OnUnit/RegisterEvent call a function literal at tokens[open] is the next argument of
// (also inside ns.Guard("where", function ...)): [from, to] (a string, a variable, a dotted name or a { ... }), or null.
function eventArgument(tokens, open) {
  const wrapped = tokens[open - 4]?.text === "Guard" && tokens[open - 5]?.text === "." && tokens[open - 6]?.text === "ns";
  const comma = (wrapped && tokens[open - 1]?.text === "," && tokens[open - 3]?.text === "(" ? open - 6 : open) - 1;
  const call = tokens[comma]?.text === "," ? enclosingCall(tokens, comma) : -1;
  const given = call > 0 && /^(On|OnUnit|RegisterEvent)$/.test(tokens[call - 1]?.text ?? "") && firstComma(tokens, call) === comma;
  return given ? [call + 1, comma - 1] : null;
}

// The index of the first comma at bracket depth 0 among the arguments of the call whose "(" is tokens[open], or -1.
function firstComma(tokens, open) {
  let depth = 0;
  for (let k = open + 1; k < tokens.length && depth >= 0; k++) {
    depth += { "(": 1, "{": 1, "[": 1, ")": -1, "}": -1, "]": -1 }[tokens[k].text] ?? 0;
    if (depth === 0 && tokens[k].text === ",") return k;
  }
  return -1;
}

// The event a function literal at tokens[open] handles when it is named in one string, or null.
function handledEvent(tokens, open) {
  const arg = eventArgument(tokens, open);
  return arg && arg[0] === arg[1] && tokens[arg[0]].kind === "string" ? tokens[arg[0]].text.slice(1, -1) : null;
}

// The events a call's first argument (tokens[from..to]) names: a string or a loop's variable (eventsGiven), a { ... }
// of strings, or the dotted name of a table the file writes as a literal; "*" for a name it can't read (H84-R3-9).
function eventsIn(ctx, from, to) {
  const { tokens } = ctx;
  if (from === to) return eventsGiven(ctx, from);
  if (tokens[from].text === "{" && closeOf(tokens, from) === to) return tokens.slice(from, to).filter((t) => t.kind === "string").map((t) => t.text.slice(1, -1));
  const name = tokens[from].kind === "word" && dottedEnd(tokens, from) === to && dottedEndingAt(tokens, to);
  return name ? (ctx.tables().get(name) ?? ["*"]) : [];
}

// The events the token at tokens[k] given as an event can be: the string's; for a loop's variable, the strings of the
// literal table the loop runs over (H84-R3-8); else "*": any event the file names, read as unsure (H81-S2).
function eventsGiven(ctx, k) {
  const ev = ctx.tokens[k];
  if (ev?.kind === "string") return [ev.text.slice(1, -1)];
  return ev?.kind === "word" ? (ctx.tables().get(loopTable(ctx.tokens, k)) ?? ["*"]) : [];
}

// The dotted name of the table a loop's variable at tokens[k] runs over (`for _, e in ipairs(M.EVENTS) do`), or null.
function loopTable(tokens, k) {
  for (let f = k - 1; f >= 0; f--) {
    const at = tokens[f].text === "for" ? tokens.findIndex((t, j) => j > f && ["in", "=", "do"].includes(t.text)) : -1;
    if (tokens[at]?.text !== "in" || !tokens.slice(f + 1, at).some((t) => t.text === tokens[k].text)) continue;
    const first = /^i?pairs$/.test(tokens[at + 1]?.text) && tokens[at + 2]?.text === "(" ? at + 3 : at + 1;
    return dottedEndingAt(tokens, dottedEnd(tokens, first));
  }
  return null;
}

// The strings of each table a file writes as a literal (`M.EVENTS = { "A", "B" }`, `{ A = true }`): a Map of the
// table's dotted name to its strings and its keys.
function literalTables(tokens) {
  const tables = new Map();
  tokens.forEach((t, k) => {
    const name = t.text === "{" && tokens[k - 1]?.text === "=" && tokens[k - 2]?.kind === "word" && dottedEndingAt(tokens, k - 2);
    const inside = name ? tokens.slice(k + 1, closeOf(tokens, k)) : [];
    // Whether inside[j] is a key (`A = true`), not a value.
    const key = (w, j) => w.kind === "word" && inside[j + 1]?.text === "=" && inside[j + 2]?.text !== "=";
    if (name) tables.set(name, inside.filter((w, j) => w.kind === "string" || key(w, j)).map((w) => (w.kind === "string" ? w.text.slice(1, -1) : w.text)));
  });
  return tables;
}

// A function's parameters: [{ name, at }] (its first token after "(").
function paramsOf(tokens, s) {
  let k = s.open + 1;
  while (tokens[k] && tokens[k].text !== "(") k++;
  const out = [];
  for (k++; tokens[k] && tokens[k].text !== ")"; k++) if (tokens[k].kind === "word") out.push({ name: tokens[k].text, at: k });
  return out;
}

// The functions a file hands to On/OnUnit/RegisterEvent by name (On("UNIT_AURA", onAura), On("X", MF.OnCast),
// OnUnit(M.EVENTS, onCast), and wrapped: On("X", ns.Guard("where", MF.OnCast))): a Map of the (dotted) name to the
// events it handles (eventsIn).
function namedHandlers(ctx) {
  const [tokens, named] = [ctx.tokens, new Map()];
  tokens.forEach((t, k) => {
    const comma = /^(On|OnUnit|RegisterEvent)$/.test(t.text) && tokens[k + 1]?.text === "(" ? firstComma(tokens, k + 1) : -1;
    const guard = ["ns", ".", "Guard", "("].every((text, n) => tokens[comma + 1 + n]?.text === text) && tokens[comma + 6]?.text === ",";
    const [start, end] = [guard ? comma + 7 : comma + 1, dottedEnd(tokens, guard ? comma + 7 : comma + 1)];
    const name = comma > 0 && tokens[start]?.kind === "word" && [",", ")"].includes(tokens[end + 1]?.text) && dottedEndingAt(tokens, end);
    if (name) named.set(name, [...(named.get(name) ?? []), ...eventsIn(ctx, k + 2, comma - 1)]);
  });
  return named;
}

// What a function was given that can be hidden: an event handler's payload (its first parameter is the event), by
// name or through `local a, b = ...` when its parameters end in "...". An unsure event's payload is judged unknown.
function hiddenParams(ctx, s) {
  const { tokens, plan } = ctx;
  const events = handlerEvents(ctx, s);
  if (!events.length) return [];
  const params = paramsOf(tokens, s).slice(1).concat(varargNames(tokens, s));
  return params.flatMap((p, n) => {
    const hit = events.find(({ event }) => plan.events[event]?.payload?.[n]?.hide);
    return hit ? [{ ...p, source: hit.event, item: { ...plan.events[hit.event].payload[n], unsure: hit.unsure } }] : [];
  });
}

// The events a function handles, [{ event, unsure }]: given with it, or under its name; "*" (an event it can't read)
// stands for every event the file names that can hide its payload, unsure.
function handlerEvents(ctx, s) {
  const arg = eventArgument(ctx.tokens, s.open);
  const given = [...(arg ? eventsIn(ctx, ...arg) : []), ...(ctx.named.get(s.full) ?? ctx.named.get(s.name) ?? [])];
  const sure = given.filter((e) => e !== "*").map((event) => ({ event }));
  return given.includes("*") ? sure.concat(ctx.fileEvents.map((event) => ({ event, unsure: true }))) : sure;
}

// The names a function with "..." last in its parameters gives the varargs (`local a, b = ...`), as [{ name }].
function varargNames(tokens, s) {
  const close = closeOf(tokens, tokens.findIndex((t, k) => k > s.open && t.text === "("));
  if (tokens[close - 1]?.text !== ".") return [];
  const at = tokens.findIndex((t, k) => k > close && k < s.close && t.text === "=" && tokens[k + 1]?.text === "." && tokens[k + 3]?.text === ".");
  return at < 0 ? [] : assignedNames(tokens, at + 1, at + 3).map((name) => ({ name }));
}

// The index of the last word of a dotted name that starts at tokens[k] (C_UnitAuras.GetAuraDataByIndex).
function dottedEnd(tokens, k) {
  let end = k;
  while (tokens[end + 1]?.text === "." && tokens[end + 2]?.kind === "word") end += 2;
  return end;
}

// The plan's name for a dotted name the source writes: itself, or without a leading `_G.` (H81-S4-1).
const planName = (plan, name) => [name, name?.replace(/^_G\./, "")].find((n) => n && plan.functions[n]);

// A file's local names for a hidden call (`local get = UnitHealth`, `= _G.UnitHealth`, `= C_X and C_X.Get`): a Map of
// each name a `local name = ...` declares to its declarations in order, [{ at, call, scope }] (call null: not a hidden
// call; scope: the innermost function holding the declaration, or the whole file for a top-level one; H84-R3-7).
function callAliases(tokens, plan, spans) {
  const aliases = new Map();
  tokens.forEach((t, k) => {
    if (t.text !== "local" || tokens[k + 2]?.text !== "=") return;
    let end = dottedEnd(tokens, k + 3);
    if (tokens[end + 1]?.text === "and" && tokens[end + 2]?.kind === "word") end = dottedEnd(tokens, end + 2);
    const call = tokens[end + 1]?.text !== "(" && planName(plan, dottedEndingAt(tokens, end));
    const scope = spans.filter((s) => s.open < k && k < s.close).reduce((a, s) => (s.open > a.open ? s : a), { open: -1, close: Infinity });
    aliases.set(tokens[k + 1].text, [...(aliases.get(tokens[k + 1].text) ?? []), { at: k, call: call || null, scope }]);
  });
  return aliases;
}

// The hidden call a local name stands for at tokens[k]: its last declaration before there whose scope holds it says.
const aliasAt = (ctx, name, k) => (ctx.aliases.get(name) ?? []).filter((d) => d.at < k && k < d.scope.close).at(-1)?.call ?? null;

// The hidden call named at tokens[k] (a name, a file's alias of one, or pcall(name, ...): its returns one on) or null.
function hiddenCallAt(ctx, k) {
  const { tokens, plan } = ctx;
  const name = dottedEndingAt(tokens, k);
  const own = name && (planName(plan, name) ?? aliasAt(ctx, name, k));
  if (own) return { first: k - 2 * (name.split(".").length - 1), name: own, returns: plan.functions[own].returns ?? [] };
  let end = k + 2;
  while (tokens[end + 1]?.text === "." && tokens[end + 2]?.kind === "word") end += 2;
  const inner = name === "pcall" && [",", ")"].includes(tokens[end + 1]?.text) && hiddenCallAt(ctx, end);
  return inner ? { first: k, name: inner.name, returns: [{ hide: false }, ...inner.returns] } : byNameAt(ctx, k, name);
}

// A hidden call made by name through a helper (H81-S3-1): ns.CallIf(t, "Name", ...), ns.Client.Call("Name", ...), a
// file's own call("Name", ...). The string names t.Name, the global Name or a namespace's Name (C_ActionBar[name]).
function byNameAt(ctx, k, callee) {
  const { tokens, plan } = ctx;
  const table = tokens[k + 2]?.kind === "word" && tokens[k + 3]?.text === "," ? tokens[k + 2].text : null;
  const str = tokens[table ? k + 4 : k + 2];
  if (ctx.guards.has(tokens[k].text) || ctx.plain.has(callee) || tokens[k].text === "hooksecurefunc" || str?.kind !== "string") return null;
  const bare = /^["']\w+["']$/.test(str.text) && str.text.slice(1, -1);
  const own = bare && [`${table}.${bare}`, bare, ...Object.keys(plan.functions).filter((n) => n.endsWith(`.${bare}`))].find((n) => plan.functions[n]);
  let first = k;
  while (tokens[first - 1]?.text === "." && tokens[first - 2]?.kind === "word") first -= 2;
  return own ? { first, name: own, returns: plan.functions[own].returns ?? [] } : null;
}

// The file's own functions whose answer a guard decides (said(name) returning ns.PlainText(...)): every value each of
// their returns gives back is plain (plainReturn; H84-R3-10: a body that only asks a guard, to log, is not one). A
// by-name call through one hands back a plain value.
function plainHelpers(ctx) {
  const plain = new Set();
  ctx.spans.filter((s) => returnsPlain(ctx, s, ctx.guards)).forEach((s) => plain.add(s.name));
  ctx.spans.filter((s) => returnsPlain(ctx, s, new Set([...ctx.guards.keys(), ...plain]))).forEach((s) => plain.add(s.name));
  return plain;
}

// Whether a function calls one of the names, returns, and every value its own returns give back is plain (plainReturn).
function returnsPlain(ctx, s, names) {
  const own = ownTokens(ctx.spans, s);
  const returns = own.filter((k) => ctx.tokens[k].text === "return");
  const calls = own.some((k) => names.has(ctx.tokens[k].text) && ctx.tokens[k + 1]?.text === "(");
  return calls && returns.length > 0 && returns.every((k) => plainReturn(ctx, s, k, names));
}

// Whether each value a `return` at tokens[k] can give back (each value of its list, the last operand of each `and`
// group: the rest give back only false or nil) is plain: a literal, one call to a guard or a plain helper (names), a
// tostring or tonumber of a plain name, or a name a guard has cleared there.
function plainReturn(ctx, s, k, names) {
  const { tokens } = ctx;
  const [ranges, end] = [[], blockEnd(tokens, k, true)];
  let [a, depth] = [k + 1, 0];
  for (let j = k + 1; j < end; j++) {
    depth += { "(": 1, "{": 1, "[": 1, ")": -1, "}": -1, "]": -1 }[tokens[j].text] ?? 0;
    if (depth === 0 && ["and", "or", ","].includes(tokens[j].text)) [ranges[ranges.length], a] = [[a, j - 1, tokens[j].text], j + 1];
  }
  ranges.push([a, end - 1, null]);
  return ranges.every(([from, to, sep]) => sep === "and" || from > to || plainOperand(ctx, s, from, to, names));
}

// Whether the operand tokens[a..b] of a return is plain (plainReturn).
function plainOperand(ctx, s, a, b, names) {
  const { tokens } = ctx;
  if (a === b) return /^\d/.test(tokens[a].text) || tokens[a].kind === "string" || ["nil", "true", "false"].includes(tokens[a].text) || clearedAt(ctx, s, a);
  const f = tokens[a].text === "ns" && tokens[a + 1]?.text === "." ? a + 2 : a;
  if (tokens[f + 1]?.text !== "(" || closeOf(tokens, f + 1) !== b) return false;
  return names.has(tokens[f].text) || (["tostring", "tonumber"].includes(tokens[f].text) && b === f + 3 && clearedAt(ctx, s, f + 2));
}

// Whether a guard earlier in the function s has cleared the name at tokens[k] there (clears).
function clearedAt(ctx, s, k) {
  const { tokens } = ctx;
  for (let j = s.open + 1; j < k; j++) {
    const guard = tokens[j].text === tokens[k].text && guardedArgument(tokens, j, j, ctx.guards);
    if (ASKS.has(guard) && askReach(tokens, enclosingCall(tokens, j) - 1, guard) >= k) return true;
  }
  return false;
}

// The hidden calls in a function's own tokens: { first, at, close, name, returns }.
function hiddenCalls(ctx, own) {
  const { tokens } = ctx;
  return own.flatMap((k) => {
    if (tokens[k].kind !== "word" || tokens[k + 1]?.text !== "(" || [":", "function"].includes(tokens[k - 1]?.text)) return [];
    const call = hiddenCallAt(ctx, k);
    return call ? [widened(tokens, { ...call, at: k, close: closeOf(tokens, k + 1) })] : [];
  });
}

// Lua's words that can stand before a bracket without calling it.
const KEYWORDS = new Set(["and", "or", "not", "return", "if", "elseif", "then", "do", "in", "local", "until", "while", "else"]);

// Whether tokens[k] ends something a bracket after it calls (a name, a string, a closing bracket).
function callsAt(tokens, k) {
  const t = tokens[k];
  return Boolean(t) && ((t.kind === "word" && !KEYWORDS.has(t.text)) || t.kind === "string" || [")", "]"].includes(t.text));
}

// A hidden call read through `select(n, call(...))` (its nth return on) or a bracket that keeps only its first return
// (`(call(...))`): the whole expression stands for the call, with the returns it gives.
function widened(tokens, call) {
  const [first, close] = [call.first, call.close];
  const n = Number(tokens[first - 2]?.text);
  const selected = tokens[first - 4]?.text === "select" && tokens[first - 3]?.text === "(" && tokens[first - 1]?.text === "," && n >= 1;
  if (selected && tokens[close + 1]?.text === ")") return widened(tokens, { ...call, first: first - 4, close: close + 1, returns: call.returns.slice(n - 1) });
  const bracket = tokens[first - 1]?.text === "(" && tokens[close + 1]?.text === ")" && !callsAt(tokens, first - 2);
  return bracket ? widened(tokens, { ...call, first: first - 1, close: close + 1, returns: call.returns.slice(0, 1) }) : call;
}

// Words that end a walk back to an assignment's "=".
const STATEMENT_EDGES = new Set(["then", "do", "end", "else", "return", "if", "elseif", "while", ","]);

// Where the right side a value ends starts, when the value is the last of an `and` chain (`x = ok and v`): walked
// back over the chain, brackets and comparisons, to its "=". Else the value's own first token.
function rightSide(tokens, first) {
  if (tokens[first - 1]?.text !== "and") return first;
  let depth = 0;
  for (let k = first - 2; k > 0; k--) {
    depth += { ")": 1, "(": -1 }[tokens[k].text] ?? 0;
    if (depth < 0 || (depth === 0 && STATEMENT_EDGES.has(tokens[k].text))) return first;
    const plain = !["=", "~", "<", ">"].includes(tokens[k - 1]?.text) && tokens[k + 1]?.text !== "=";
    if (depth === 0 && tokens[k].text === "=" && plain) return k + 1;
  }
  return first;
}

// Where a value at tokens[first] stands in a list on an assignment's right side (`local a, b = X(), <value>`): the
// "=" before the list and the value's place in it, or null (H81-S4-1).
function listPlace(tokens, first) {
  let [depth, place] = [0, 0];
  for (let k = first - 1; k > 0; k--) {
    depth += { ")": 1, "]": 1, "}": 1, "(": -1, "[": -1, "{": -1 }[tokens[k].text] ?? 0;
    if (depth < 0 || (depth === 0 && STATEMENT_EDGES.has(tokens[k].text) && tokens[k].text !== ",")) return null;
    if (depth === 0 && tokens[k].text === ",") place++;
    const plain = !["=", "~", "<", ">"].includes(tokens[k - 1]?.text) && tokens[k + 1]?.text !== "=";
    if (depth === 0 && tokens[k].text === "=" && plain) return { eq: k, place };
  }
  return null;
}

// The plain names a statement `[local] a, b = <value>` assigns, when the value (tokens[first..last]) is its whole right
// side, the last of an `and` chain that is, or one of a list there (its place's name; all the rest when it is last);
// [] otherwise (a field or an index on the left is a store, not a name).
function assignedNames(tokens, start, last) {
  const list = tokens[start - 1]?.text === "," ? listPlace(tokens, start) : null;
  const first = list ? list.eq + 1 : rightSide(tokens, start);
  if (tokens[first - 1]?.text !== "=" || ["=", "~", "<", ">"].includes(tokens[first - 2]?.text)) return [];
  const [after, place] = [opAfter(tokens, last), list?.place ?? 0];
  if ([".", ":", "[", "(", "..", "and", "or"].includes(after) || SINK_AFTER.has(after)) return [];
  return namesBefore(tokens, first - 2).slice(place, after === "," ? place + 1 : undefined);
}

// The plain names left of an assignment's "=", the last at tokens[k]; [] when one is a field or an index (a store).
function namesBefore(tokens, k) {
  const names = [];
  for (; tokens[k]?.kind === "word"; k -= 2) {
    names.unshift(tokens[k].text);
    if (tokens[k - 1]?.text !== ",") break;
  }
  return tokens[k]?.kind !== "word" || [".", ":", "]", "{"].includes(tokens[k - 1]?.text) ? [] : names;
}

// The flow -------------------------------------------------------------------------------------------------------

// Notes how a hidden value (tokens[first..last], v = { source, name }) is used: a sink is a finding, a value that
// leaves the function is unknown, an alias (`local c = v`) is followed as v.
function useValue(state, first, last, v) {
  const { tokens } = state;
  const aliases = assignedNames(tokens, first, last);
  if (aliases.length) return aliases.slice(0, 1).forEach((name) => state.held.set(name, { source: v.source, item: v.item }));
  const use = useOf(tokens, first, last);
  if (!use) return;
  const finding = { file: state.file, line: state.line(tokens[first].start), fn: state.fn, source: v.source, name: v.name, use };
  (["passed", "returned", "stored"].includes(use) || v.item?.unsure ? state.unknown : state.found).push({ rule: FLOW_RULE, ...finding });
}

// A hidden call reached: its returns go to the names it assigns, or, used in place, its first return is judged.
function onCall(state, call) {
  const names = assignedNames(state.tokens, call.first, call.close);
  names.forEach((name, n) => call.returns[n]?.hide && state.held.set(name, { source: call.name, item: call.returns[n] }));
  const first = call.returns[0];
  const struct = first && state.plan.structures[first.type];
  if (names.length || !first?.hide || struct || guardedArgument(state.tokens, call.first, call.close, state.guards)) return;
  useValue(state, call.first, call.close, { source: call.name, item: first, name: `${call.name}()` });
}

// What a held name at tokens[k] is: "after" (given a new value or declared again: let go once its statement, which may
// read the old value, is read), a number (asked about by a guard: how far that clears it, clears), "kept" (a whole
// argument of a guard that leaves it held, or a handler's varargs named: local a, b = ...), or null (a read to judge).
function letGo(state, k) {
  const { tokens } = state;
  let j = k + 1;
  while (tokens[j]?.text === "," && tokens[j + 1]?.kind === "word") j += 2;
  const assigned = tokens[j]?.text === "=" && tokens[j + 1]?.text !== "=";
  if (assigned && tokens[j + 1]?.text === "." && tokens[j + 3]?.text === ".") return "kept";
  if (tokens[k - 1]?.text === "local" || assigned) return "after";
  const last = tokens[k + 1]?.text === "." && tokens[k + 2]?.kind === "word" ? k + 2 : k;
  const guard = guardedArgument(tokens, k, last, state.guards);
  return guard && ASKS.has(guard) ? askAt(state, enclosingCall(tokens, k) - 1, guard, tokens[k].text) : guard && "kept";
}

// An ask (named at tokens[g]) about a held name: how far it clears the name (clears). A whole right side of `local s =`
// is noted, so a later `if s then return end` clears the name as the ask would there (H84-R3-3).
function askAt(state, g, guard, name) {
  const { tokens } = state;
  const [first, last] = askSpan(tokens, g);
  const stored = tokens[first - 1]?.text === "=" && tokens[first - 2]?.kind === "word" && !fieldAt(tokens, first - 2);
  const whole = !["and", "or", ".", ":", "[", "(", "=", "~", "<", ">", "+", "-", "*", "/", "%", "^"].includes(tokens[last + 1]?.text);
  if (stored && whole) state.answers.set(tokens[first - 2].text, { name, entry: state.held.get(name), readable: ASKS_READABLE.has(guard) });
  return askReach(tokens, g, guard);
}

// The first and last tokens of an ask's call named at tokens[g] (from its `ns.`).
const askSpan = (tokens, g) => [tokens[g - 1]?.text === "." && tokens[g - 2]?.text === "ns" ? g - 2 : g, closeOf(tokens, g + 1)];

// How far an ask's call named at tokens[g] clears the name it asks about (clears).
const askReach = (tokens, g, guard) => clears(tokens, ...askSpan(tokens, g), ASKS_READABLE.has(guard));

// A local that stored an ask's answer, read at tokens[k] as an if's whole condition: it clears the name asked about as
// the ask would there, while that name holds the value asked about; given a new value, it is forgotten (H84-R3-3).
function onAnswer(state, k) {
  const { tokens } = state;
  const answer = !fieldAt(tokens, k) && state.answers.get(tokens[k].text);
  if (!answer) return;
  if (tokens[k + 1]?.text === "=" && tokens[k + 2]?.text !== "=") return state.answers.delete(tokens[k].text);
  const condition = ["if", "not"].includes(tokens[k - 1]?.text) && tokens[k + 1]?.text === "then";
  if (condition && state.held.get(answer.name) === answer.entry) plainUntil(state, answer.name, clears(tokens, k, k, answer.readable));
}

// A held name cleared up to tokens[to] (Infinity: from here on; -1: not at all; UNSURE: its reads are unknown from
// here on). Reads of the value it holds now are not judged up to there; a new value given to it is.
function plainUntil(state, name, to) {
  const entry = state.held.get(name);
  if (to === UNSURE) return state.held.set(name, { ...entry, item: { ...entry.item, unsure: true } });
  if (to === Infinity) return state.held.delete(name);
  if (to >= 0) state.plain.push({ name, entry, to });
}

// Whether the held name read at tokens[k] is cleared there (plainUntil).
const plainAt = (state, name, k) => state.plain.some((p) => p.name === name && p.entry === state.held.get(name) && k <= p.to);

// Tokens an expression can't end on: what stands after one runs on to the next line (H84-R3-5).
const RUNS_ON = new Set(["=", ",", "+", "-", "*", "/", "%", "^", "<", ">", "~", "#", ".", "and", "or", "not", "(", "[", "{"]);

// The token after which a statement that assigns at tokens[k] has been read: its first token at bracket depth 0 on a
// later line that the token before can end (Lua has no terminator; `hp =` then `hp + 1` on the next line runs on).
function statementEnd(state, k) {
  const line = state.line(state.tokens[k].start);
  let depth = 0;
  for (let j = k; j < state.tokens.length; j++) {
    depth += { "(": 1, "{": 1, "[": 1, ")": -1, "}": -1, "]": -1 }[state.tokens[j].text] ?? 0;
    const ends = depth <= 0 && !RUNS_ON.has(state.tokens[j].text);
    if (ends && state.line(state.tokens[j + 1]?.start ?? Infinity) > line) return j;
  }
  return state.tokens.length;
}

// A held name read at tokens[k]: a hidden field of a held structure (aura.applications), or the value itself.
function onName(state, k, name) {
  const { tokens } = state;
  const held = state.held.get(name);
  const struct = state.plan.structures[held.item.type];
  const dotted = tokens[k + 1]?.text === "." && tokens[k + 2]?.kind === "word";
  // A field of a structure the plan does not list (AuraData) is as hidden as the whole and judged where it is read.
  if (!struct && dotted) return useValue(state, k, k + 2, { source: held.source, item: { hide: true }, name: `${name}.${tokens[k + 2].text}` });
  if (!struct) return useValue(state, k, k, { ...held, name });
  const field = dotted ? struct[tokens[k + 2].text] : null;
  if (field?.hide) useValue(state, k, k + 2, { source: held.source, item: field, name: `${name}.${tokens[k + 2].text}` });
}

// One token of a function's own body, in order. A name given a new value stays held until its statement has been read
// (hp = hp + 1 reads the hidden hp), unless the statement held it again (hp = UnitHealth(u)).
function step(state, k, call) {
  const t = state.tokens[k];
  for (const e of state.ending.filter((e) => e.at < k && state.held.get(e.name) === e.entry)) state.held.delete(e.name);
  state.ending = state.ending.filter((e) => e.at >= k);
  if (call) return onCall(state, call);
  if (t.kind !== "word" || !state.held.has(t.text) || fieldAt(state.tokens, k)) return t.kind === "word" && onAnswer(state, k);
  const gone = letGo(state, k);
  if (gone === "after") return state.ending.push({ name: t.text, entry: state.held.get(t.text), at: statementEnd(state, k) });
  if (typeof gone === "number") return plainUntil(state, t.text, gone);
  if (!gone && !plainAt(state, t.text, k)) onName(state, k, t.text);
}

// The held names a function nested in this one reads (an upvalue), each noted unknown once: the nested function runs
// later, where this walk can't follow it. Reads the nested functions that start before tokens[k], once each.
function upvalues(state, nested, k) {
  const { tokens } = state;
  for (const n of nested.splice(0, nested.filter((n) => n.open < k).length)) {
    const read = new Set(tokens.slice(n.open, n.close).filter((t, j) => state.held.has(t.text) && !fieldAt(tokens, n.open + j)).map((t) => t.text));
    read.forEach((name) => state.unknown.push({ rule: FLOW_RULE, file: state.file, line: state.line(tokens[n.open].start), fn: state.fn, source: state.held.get(name).source, name, use: "upvalue" }));
  }
}

// One function's flows: { found, unknown }.
function flowOf(ctx, s) {
  const own = ownTokens(ctx.spans, s);
  const state = { ...ctx, fn: s.full ?? s.name ?? "(function)", held: new Map(), ending: [], plain: [], answers: new Map(), found: [], unknown: [] };
  hiddenParams(ctx, s).forEach((p) => state.held.set(p.name, { source: p.source, item: p.item }));
  const calls = new Map(hiddenCalls(ctx, own).map((c) => [c.at, c]));
  const inner = ctx.spans.filter((n) => n.open > s.open && n.close < s.close);
  const nested = inner.filter((n) => !inner.some((m) => m.open < n.open && n.close < m.close));
  own.forEach((k) => (upvalues(state, nested, k), step(state, k, calls.get(k))));
  upvalues(state, nested, Infinity);
  return state;
}

// A file's hidden-value flows, function by function: { found, unknown }, each [{ rule, file, line, fn, source, name,
// use }]. plan: the blackout plan for the whole addon (blackoutPlan in scripts/lib/blackout.mjs).
export function hiddenFlows(file, src, plan) {
  const tokens = codeTokens(src);
  const fileEvents = [...new Set(tokens.map((t) => (t.kind === "string" ? t.text.slice(1, -1) : t.text)))].filter((e) => plan.events[e]?.payload?.some((item) => item.hide));
  const ctx = { file, tokens, plan, fileEvents, spans: functionSpans(tokens), line: lineIndex(src), guards: guardsIn(tokens) };
  let tables;
  ctx.tables = () => (tables ??= literalTables(tokens));
  [ctx.named, ctx.aliases, ctx.plain] = [namedHandlers(ctx), callAliases(tokens, plan, ctx.spans), plainHelpers(ctx)];
  const flows = ctx.spans.map((s) => flowOf(ctx, s));
  return { found: flows.flatMap((f) => f.found), unknown: flows.flatMap((f) => f.unknown) };
}

// A finding's key in the baseline: where (file, function) and what (source, name, use); lines drift, so none.
export const flowKey = (f) => [f.file, f.fn, f.source, f.name, f.use].join("|");

// Protected calls in fight handlers ------------------------------------------------------------------------------

// The names a file gives the frames it makes from a Secure template (`local b = CreateFrame(..., "Secure...")`, the
// last part of `f.button = ...`).
function secureNames(tokens) {
  const names = new Set();
  tokens.forEach((t, k) => {
    if (t.text !== "CreateFrame" || tokens[k + 1]?.text !== "(" || tokens[k - 1]?.text !== "=") return;
    const args = tokens.slice(k + 2, closeOf(tokens, k + 1));
    if (args.some((a) => a.kind === "string" && /Secure\w*Template/.test(a.text))) names.add(tokens[k - 2]?.text);
  });
  return names;
}

// The functions that handle a fight-time event: a literal given to On/OnUnit/RegisterEvent, or one the file defines
// under the name given there (On("UNIT_AURA", onAura)).
function fightHandlers(tokens, spans) {
  const named = new Set();
  tokens.forEach((t, k) => {
    const given = tokens[k + 2];
    if (t.kind === "string" && FIGHT_EVENTS.test(t.text.slice(1, -1)) && tokens[k + 1]?.text === "," && given?.kind === "word") named.add(given.text);
  });
  return spans.filter((s) => FIGHT_EVENTS.test(handledEvent(tokens, s.open) ?? "") || named.has(s.name) || named.has(s.full));
}

// A file's protected methods called on its secure frames inside fight handlers, outside a combat guard.
export function protectedInFights(file, src) {
  const tokens = codeTokens(src);
  const [spans, secure, safe, line] = [functionSpans(tokens), secureNames(tokens), combatSafety(tokens), lineIndex(src)];
  if (secure.size === 0) return [];
  return fightHandlers(tokens, spans).flatMap((s) => ownTokens(spans, s).flatMap((k) => {
    const hit = PROTECTED_METHODS.has(tokens[k].text) && tokens[k - 1]?.text === ":" && secure.has(tokens[k - 2]?.text);
    if (!hit || tokens[k + 1]?.text !== "(" || safe(k)) return [];
    return [{ rule: PROTECTED_RULE, file, line: line(tokens[k].start), fn: s.full ?? s.name ?? "(function)", source: "fight", name: `${tokens[k - 2].text}:${tokens[k].text}`, use: "protected" }];
  }));
}

// Both rules over the addon's Lua (sources: [{ file, src }]): { found (keys, sorted), unknown (a count by file),
// findings (every finding, for the report) }.
export function proofFindings(sources, plan) {
  const findings = [];
  const unknown = {};
  for (const { file, src } of sources) {
    const flows = hiddenFlows(file, src, plan);
    findings.push(...flows.found, ...protectedInFights(file, src));
    if (flows.unknown.length) unknown[file] = flows.unknown.length;
  }
  return { found: [...new Set(findings.map(flowKey))].sort(), unknown, findings };
}

// Reading the addon -----------------------------------------------------------------------------------------------

// The addon's own Lua under Core/ and Modules/, read from the repo at root: [{ file, src }].
export function addonLua(root) {
  const files = sourceFiles(root).filter((f) => /^(Core|Modules)\/.+\.lua$/.test(f));
  return files.map((file) => ({ file, src: fs.readFileSync(path.join(root, file), "utf8") }));
}

// Both rules over the addon at root, against its baseline: { fresh, fixed, unknown, findings } (fresh and fixed are
// keys; a missing baseline file lists nothing).
export function proofAt(root) {
  const lua = addonLua(root);
  const plan = blackoutPlan(JSON.parse(fs.readFileSync(path.join(root, DIGEST), "utf8")), lua.map((s) => s.src).join("\n"));
  const result = proofFindings(lua, plan);
  const file = path.join(root, FLOW_BASELINE);
  const known = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : [];
  return { ...judgeBaseline(known, result.found), found: result.found, unknown: result.unknown, findings: result.findings };
}
