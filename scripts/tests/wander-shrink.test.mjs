// Wander's shrinker and its plain helpers (scripts/lib/wander.mjs), with no client: a failing list of steps shrinks to
// one where no step and no pair of steps can go, a step a replay skips leaves the list, the budget holds, and error
// texts become patterns that outlive a moved line. TEST-ONLY.

import { expect, it } from "vitest";
import { PAIRS_UP_TO, digitsPattern, randomFrom, shrink } from "../lib/wander.mjs";

// A failure that needs "a" and then "b": the candidate itself when it holds both in that order, else null.
const needsAThenB = (candidate) => (candidate.indexOf("a") >= 0 && candidate.indexOf("b") > candidate.indexOf("a") ? candidate : null);

it("wander shrink: thirty steps that fail only with a and then b shrink to those two", () => {
  const list = Array.from({ length: 30 }, (_, i) => `s${i}`);
  list.splice(7, 0, "a");
  list.splice(23, 0, "b");
  expect(shrink(list, needsAThenB)).toEqual(["a", "b"]);
});

it("wander shrink: a single step that fails alone shrinks to that step", () => {
  // Fails whenever the boom step is in.
  const fails = (candidate) => (candidate.includes("boom") ? candidate : null);
  expect(shrink(["x", "y", "boom", "z"], fails)).toEqual(["boom"]);
});

it("wander shrink: what a replay reports replaces the candidate, so a step it skipped leaves the list", () => {
  // A replay that skips every "dead" step and fails at "b" after an "a", reporting the steps that ran up to it.
  const replayed = (candidate) => {
    const ran = candidate.filter((step) => step !== "dead");
    const at = ran.indexOf("b");
    return ran.includes("a") && at > ran.indexOf("a") ? ran.slice(0, at + 1) : null;
  };
  expect(shrink(["a", "dead", "b", "dead", "tail"], replayed)).toEqual(["a", "b"]);
});

it("wander shrink: a door opened and shut again goes as a pair, which no single removal can take out", () => {
  // "o" toggles a door; the failure needs "f" with the door shut, then "p". Taking one "o" out leaves the door open.
  const fails = (candidate) => {
    let open = false;
    let armed = false;
    for (const step of candidate) {
      if (step === "o") open = !open;
      if (step === "f" && !open) armed = true;
      if (step === "p" && armed) return candidate;
    }
    return null;
  };
  expect(shrink(["o", "x", "o", "f", "p"], fails)).toEqual(["f", "p"]);
  expect(PAIRS_UP_TO, "pairs are tried only on a short list").toBeLessThanOrEqual(12);
});

it("wander shrink: it calls the replay at most its budget, and hands back the smallest failing list found by then", () => {
  let calls = 0;
  // needsAThenB, counting its calls.
  const counted = (candidate) => {
    calls++;
    return needsAThenB(candidate);
  };
  const list = ["a", ...Array.from({ length: 40 }, (_, i) => `s${i}`), "b"];
  const shrunk = shrink(list, counted, 5);
  expect(calls).toBe(5);
  expect(needsAThenB(shrunk), "what it hands back still fails").not.toBeNull();
});

it("wander: an error text becomes an anchored pattern whose digits may vary and nothing else may", () => {
  const pattern = digitsPattern("click options page: Core/OptionsTown.lua:198: attempt to use a secret value as a table key (x2)");
  expect(pattern.test("click options page: Core/OptionsTown.lua:207: attempt to use a secret value as a table key (x14)")).toBe(true);
  expect(pattern.test("click options page: Core/OptionsTown.lua:198: attempt to use a secret value as a table key (x2) and more")).toBe(false);
  expect(pattern.test("click options page: Core/OptionsTowns.lua:198: attempt to use a secret value as a table key (x2)")).toBe(false);
});

it("wander: the same seed gives the same numbers, and another seed others", () => {
  // The first five numbers from a seed.
  const take = (seed) => Array.from({ length: 5 }, randomFrom(seed));
  expect(take(42)).toEqual(take(42));
  expect(take(42)).not.toEqual(take(43));
  expect(take(42).every((n) => n >= 0 && n < 1)).toBe(true);
});
