// The walks Wander saved (scripts/tests/wander-cases/*.json, written by npm run wander -- --save), each replayed from
// its steps. A case marked "open" names a bug not fixed yet: its replay must still fail with the errors it saved (the
// marker fails once it no longer does, so the line comes out with the fix). A case without it must replay clean. And
// the false alarms (scripts/tests/wander-false-alarms.json) each say why. Vanguard's real Lua in the TEST-ONLY client.

import fs from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";
import { root } from "../lib/lua-harness.mjs";
import { CASES_DIR, FALSE_ALARMS_FILE, describe as says, digitsPattern, falseAlarms, replay } from "../lib/wander.mjs";
import { expectErrors } from "./helpers.mjs";

const dir = path.join(root, CASES_DIR);
const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith(".json")).sort() : [];

// Whether every error text of a list is named by one of the saved texts' patterns, and the other way round.
const sameErrors = (texts, saved) => texts.every((t) => saved.some((s) => digitsPattern(s).test(t))) && saved.every((s) => texts.some((t) => digitsPattern(s).test(t)));

for (const file of files) {
  const saved = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"));
  const title = saved.open ? `wander case ${file} (open) still fails as saved` : `wander case ${file} replays clean`;
  it(title, () => {
    const run = replay({ steps: saved.steps, client: saved.client, locale: saved.locale, keep: true });
    const texts = (run.failure?.errors ?? []).map((e) => e.text);
    const steps = saved.steps.map((step, i) => `${i + 1}. ${says(step)}`).join("\n");
    if (!saved.open) return expect(texts, `the case fails again:\n${steps}`).toEqual([]);
    expect(sameErrors(texts, saved.errors), `fixed or changed? It now ends with ${JSON.stringify(texts)}; once fixed, delete "open" from ${file}:\n${steps}`).toBe(true);
    expectErrors(...saved.errors.filter((text) => !text.startsWith("thrown: ")).map(digitsPattern));
  });
}

it("wander: every false alarm names its error and says why no player can meet it", () => {
  const alarms = falseAlarms();
  expect(Array.isArray(alarms), FALSE_ALARMS_FILE).toBe(true);
  const bad = alarms.filter((a) => typeof a.error !== "string" || a.error === "" || typeof a.reason !== "string" || a.reason.length < 20);
  expect(bad, "each { error, reason }, the reason a sentence").toEqual([]);
});

it("wander: every saved case names its client, its steps and the errors it ends with", () => {
  const bad = files.filter((file) => {
    const saved = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"));
    return !["forever", "retail"].includes(saved.client) || !Array.isArray(saved.steps) || !saved.steps.length || !Array.isArray(saved.errors) || !saved.errors.length;
  });
  expect(bad).toEqual([]);
});
