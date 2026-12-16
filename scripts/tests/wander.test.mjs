// Wander (scripts/lib/wander.mjs) in the suite: one short walk from a fixed seed, which must end clean and replay to
// the same steps, and a bug planted for the test, which a walk finds and the shrinker takes down to the two steps that
// cause it. The long walks run on demand (npm run wander), never here. Vanguard's real Lua in the TEST-ONLY client.

import { expect, it } from "vitest";
import { describe as says, digitsPattern, replay, shrinkWalk, walk } from "../lib/wander.mjs";
import { expectErrors } from "./helpers.mjs";

// The suite's walk: a seed whose first 40 steps take 18 kinds of move, the options rows, a fight with values hidden,
// a reload, another language, a profile switch and a drag among them.
const SEED = 20261220;
const STEPS = 40;

// The steps as numbered lines, for a failure's message.
const listed = (steps) => steps.map((step, i) => `${i + 1}. ${says(step)}`).join("\n");

it("wander: a 40-step walk from the suite's seed ends clean, takes the same steps again, and replays to the same end", () => {
  const first = walk({ seed: SEED, steps: STEPS, keep: true });
  const errors = (first.failure?.errors ?? []).map((e) => e.text);
  expect(errors, `the walk failed at step ${first.failure?.at}:\n${listed(first.steps)}\n(npm run wander -- --seed ${SEED} --steps ${STEPS} shrinks it)`).toEqual([]);
  expect(new Set(first.steps.map((step) => step.move)).size, "it takes most kinds of move").toBeGreaterThanOrEqual(15);
  expect(walk({ seed: SEED, steps: 12 }).steps, "the same seed takes the same steps").toEqual(first.steps.slice(0, 12));
  const again = replay({ steps: first.steps, keep: true });
  expect([again.steps, again.failure], "the replay runs every step and ends clean").toEqual([first.steps, undefined]);
});

// TEST-ONLY: a bug planted before login, an error when a fight starts with the options window open.
const PLANTED = 'ns.On("PLAYER_REGEN_DISABLED", function() if Vanguard_Options and Vanguard_Options:IsShown() then error("TEST-ONLY planted: a fight with the options open") end end)';
const PLANTED_TEXT = "event PLAYER_REGEN_DISABLED: eval:2: TEST-ONLY planted: a fight with the options open";

it("wander: a walk finds a planted bug, shrinks it to the two steps that cause it, and the shrunk steps replay to it", () => {
  const found = walk({ seed: 6, steps: 15, env: PLANTED });
  expect(found.failure?.errors.map((e) => e.text), "the walk stops at the planted error").toEqual([PLANTED_TEXT]);
  const shrunk = shrinkWalk(found, { env: PLANTED });
  expect([shrunk.steps.map((step) => step.move), shrunk.errors], "options open, then a fight").toEqual([["options", "fight"], [PLANTED_TEXT]]);
  const again = replay({ steps: shrunk.steps, env: PLANTED, keep: true });
  expect(again.failure?.at, "the shrunk steps fail at their last").toBe(2);
  expectErrors(digitsPattern(PLANTED_TEXT));
});

it("wander: a false alarm's error is walked past and taken off the client, so the suite's error guard does not see it", () => {
  const alarms = [{ error: PLANTED_TEXT, reason: "TEST-ONLY: the planted bug, named as a false alarm" }];
  const run = replay({ steps: [{ move: "options", args: {} }, { move: "fight", args: {} }, { move: "peace", args: {} }], env: PLANTED, alarms, keep: true });
  expect([run.steps.length, run.failure], "all three steps ran, with no finding").toEqual([3, undefined]);
});
