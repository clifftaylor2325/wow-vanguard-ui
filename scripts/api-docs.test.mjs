// Tests for scripts/lib/api-docs.mjs: Blizzard's generated API docs read into a digest, and which documented names
// the addon's Lua uses. TEST-ONLY doc files and sources apart from the cases that read the committed digest.

import fs from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";
import { addonSource, root } from "./forever-only-api.mjs";
import { digestText, docDigest, marksOf, mentionedEvents, mentionedNames, parseItems, readDocTable, usedApi } from "./lib/api-docs.mjs";

const DIGEST = "scripts/fixtures/forever-api-docs.json";

// A doc file in the shape Blizzard ships: a namespace with two functions, an event and a structure.
const DOC = `local TestOnly =
{
	Name = "TestOnly",
	Type = "System",
	Namespace = "C_TestOnly",
	Environment = "All",

	Functions =
	{
		{
			Name = "GetThing", -- a comment the reader skips
			Type = "Function",
			SecretWhenUnitIdentityRestricted = true,
			SecretArguments = "AllowedWhenUntainted",
			MayReturnNothing = false,
			Documentation = { "Says \\"hello\\"\\n", 'and more' },

			Arguments =
			{
				{ Name = "unit", Type = "UnitToken", Nilable = false },
				{ Name = "count", Type = "number", Nilable = true, Default = Constants.TestOnly.MAX - 1 },
			},

			Returns =
			{
				{ Name = "things", Type = "table", InnerType = "TestOnlyThing", Nilable = false, NeverSecret = true };
				{ Name = "note", Type = "cstring", Nilable = true, ConditionalSecret = true },
			},
		},
		{
			Name = "Reset",
			Type = "Function",
		},
	},

	Events =
	{
		{
			Name = "TestOnlyChanged",
			Type = "Event",
			LiteralName = "TEST_ONLY_CHANGED",
			SecretPayloads = true,
			Payload =
			{
				{ Name = "thing", Type = "TestOnlyThing", Nilable = false },
			},
		},
	},

	Tables =
	{
		{
			Name = "TestOnlyThing",
			Type = "Structure",
			Fields =
			{
				{ Name = "id", Type = "number", Nilable = false },
				{ Name = "aspects", Type = "table", InnerType = "number", Nilable = false, SecretReturnsForAspect = { Enum.SecretAspect.Text, Enum.SecretAspect.Shown } },
			},
		},
		{ Name = "TestOnlyKind", Type = "Enumeration", NumValues = 2, Fields = { { Name = "One", Type = "TestOnlyKind", EnumValue = 0 } } },
	},
};

APIDocumentation:AddDocumentationTable(TestOnly);
`;

// A widget's doc file: its methods are not calls an addon makes by name.
const WIDGET_DOC = `local TestOnlyWidget =
{
	Name = "TestOnlyWidgetAPI",
	Type = "ScriptObject",
	Functions = { { Name = "GetGlow", Type = "Function", SecretReturns = true } },
	Events = {},
	Tables = {},
};`;

it("a doc file reads as its table: strings with escapes, numbers, words, expressions kept as text, comments skipped", () => {
  const table = readDocTable(DOC);
  const fn = table.Functions[0];
  expect([table.Name, table.Namespace, fn.Name, fn.MayReturnNothing]).toEqual(["TestOnly", "C_TestOnly", "GetThing", false]);
  expect(fn.Documentation).toEqual(['Says "hello"\n', "and more"]);
  expect(fn.Arguments[1]).toEqual({ Name: "count", Type: "number", Nilable: true, Default: "Constants.TestOnly.MAX - 1" });
  expect(table.Tables[1].Fields[0].EnumValue).toBe(0);
  expect(readDocTable("-- TEST-ONLY: a file with no table\nreturn")).toBeNull();
});

it("a file cut short says what ran to its end", () => {
  expect(() => readDocTable('local T = { Name = "TEST-ONLY')).toThrow("a string runs to the end of the file");
  expect(() => readDocTable("local T = { Name = 5")).toThrow("a value runs to the end of the file");
  expect(() => readDocTable("local T = { { 1 }, ")).toThrow("a table runs to the end of the file");
});

it("the marks of a documented thing are every key that is not its name, kind or parts, false ones left out", () => {
  const fn = readDocTable(DOC).Functions[0];
  expect(marksOf(fn)).toEqual(["SecretArguments=AllowedWhenUntainted", "SecretWhenUnitIdentityRestricted"]);
  expect(marksOf(readDocTable(DOC).Tables[0].Fields[1])).toEqual(["SecretReturnsForAspect=Enum.SecretAspect.Text+Enum.SecretAspect.Shown"]);
});

it("the digest lists a system's functions by whole name, its events by the name the client fires, its structures, and no widget methods", () => {
  const digest = docDigest([DOC, WIDGET_DOC, "-- TEST-ONLY: no table"]);
  expect(digest.functions).toEqual({
    "C_TestOnly.GetThing": { args: "unit:UnitToken, count:number?[Default]", returns: "things:table<TestOnlyThing>[NeverSecret], note:cstring?[ConditionalSecret]", marks: ["SecretArguments=AllowedWhenUntainted", "SecretWhenUnitIdentityRestricted"] },
    "C_TestOnly.Reset": { args: "", returns: "", marks: [] },
  });
  expect(digest.events).toEqual({ TEST_ONLY_CHANGED: { payload: "thing:TestOnlyThing", marks: ["SecretPayloads"] } });
  expect(digest.structures).toEqual({ TestOnlyThing: "id:number, aspects:table<number>[SecretReturnsForAspect=Enum.SecretAspect.Text+Enum.SecretAspect.Shown]" });
});

it("a global function is listed by its bare name, and the lists are sorted", () => {
  // A doc file with one global function of that name.
  const doc = (name) => `local T = { Name = "T", Type = "System", Functions = { { Name = "${name}", Type = "Function" } }, Events = {}, Tables = {} }`;
  expect(Object.keys(docDigest([doc("UnitTestOnly"), doc("GetTestOnly")]).functions)).toEqual(["GetTestOnly", "UnitTestOnly"]);
});

it("a digest line reads back as its items", () => {
  expect(parseItems("")).toEqual([]);
  expect(parseItems("things:table<TestOnlyThing>[NeverSecret], note:cstring?[ConditionalSecret SecretValue], n:number")).toEqual([
    { name: "things", type: "table", inner: "TestOnlyThing", nilable: false, marks: ["NeverSecret"] },
    { name: "note", type: "cstring", inner: null, nilable: true, marks: ["ConditionalSecret", "SecretValue"] },
    { name: "n", type: "number", inner: null, nilable: false, marks: [] },
  ]);
  expect(() => parseItems("TEST-ONLY no type")).toThrow("not a digest item: TEST-ONLY no type");
});

it("Lua source mentions a function by its whole name only, and an event only as a quoted string", () => {
  const source = 'local a = C_X.GetMore()\nlocal b = Lonely()\nself.Field = 1\nf:Method()\nns.On("UNIT_MOOD", fn) -- PLAYER_HOP\ng(\'ZONE_SHIFT\')';
  const names = mentionedNames(source);
  expect(["C_X.GetMore", "C_X", "Lonely", "self.Field", "ns.On"].every((name) => names.has(name))).toBe(true);
  expect(["Field", "Method", "GetMore", "On"].some((name) => names.has(name))).toBe(false);
  expect([...mentionedEvents(source)].sort()).toEqual(["UNIT_MOOD", "ZONE_SHIFT"]);
});

it("the part of a digest some source uses is the entries for the names it mentions", () => {
  const digest = docDigest([DOC]);
  const used = usedApi(digest, 'local t = C_TestOnly.GetThing("player")\nns.On("TEST_ONLY_CHANGED", fn)');
  expect(Object.keys(used.functions)).toEqual(["C_TestOnly.GetThing"]);
  expect(used.events).toEqual(digest.events);
  expect(usedApi(digest, "x.C_TestOnly.GetThing()")).toEqual({ functions: {}, events: {} });
});

it("H81-S3-1 a namespace's function looked up by its name in a string is used; a quoted name alone is not", () => {
  const digest = docDigest([DOC]);
  const byName = 'local function call(name, ...) return C_TestOnly[name](...) end\nlocal t = call("GetThing", "player")';
  expect(Object.keys(usedApi(digest, byName).functions)).toEqual(["C_TestOnly.GetThing"]);
  expect(usedApi(digest, 'print("GetThing", C_TestOnly)').functions).toEqual({});
});

it("the digest file holds an entry a line and reads back as the digest with its source", () => {
  const digest = docDigest([DOC]);
  const source = { repo: "TEST-ONLY", branch: "b", commit: "c", build: "0" };
  const text = digestText(source, digest);
  expect(JSON.parse(text)).toEqual({ source, ...digest });
  expect(text.split("\n").filter((line) => line.includes("C_TestOnly.")).length).toBe(2);
});

it("the committed digest is of the Forever docs, and holds the calls the addon is built on", () => {
  const text = fs.readFileSync(path.join(root, DIGEST), "utf8");
  const digest = JSON.parse(text);
  expect(text).toBe(digestText(digest.source, digest));
  expect(digest.source).toMatchObject({ branch: "forever", commit: expect.stringMatching(/^[0-9a-f]{40}$/) });
  expect(digest.functions["C_UnitAuras.GetAuraDataByIndex"].marks).toContain("SecretWhenUnitAuraRestricted");
  expect(digest.events.UNIT_AURA.payload).toContain("unitTarget:UnitToken");
  const used = usedApi(digest, addonSource(root));
  expect(Object.keys(used.functions).length).toBeGreaterThan(300);
  expect(Object.keys(used.events).length).toBeGreaterThan(100);
});
