// profiles-machine: H63 wave 8, lot p, in the TEST-ONLY headless client. Every profile operation (switch, copy,
// reset, delete, import, a talent group swap, a new profile) crossed with every state it can run in (nothing else
// going on, unlocked, in a fight, with the options window on its Profiles page, during setup, with a switch staged for
// the reload), on an account where a switch waits for the reload and on one where it applies at once
// (profiles-machine-helpers.mjs). Each cell asks that no profile is left half-written, pointed at by nobody or shared by
// two names, that a failed import changes nothing, that a copy, delete or reset acts on the profile its question named,
// and that the saved files load again into the profile the reload was to load. A cell that fails is a probe
// (h63-8p-*.test.mjs) and a finding, and is left out here (PROBES).

import { it } from "vitest";
import { ACCOUNTS, MOVES, OPS, QUESTIONS, STATES, runCell, runQuestion } from "./profiles-machine-helpers.mjs";

// The cells that fail at this commit, each a finding with its probe kept out of the repo: "account|state|operation".
// None now: H63-8-31's (a reset or an import during setup) pass since setup holds its backup, and H63-8-32's (a live
// switch while unlocked) since Exit without saving puts back every profile used while unlocked.
const PROBES = new Set([]);

for (const account of Object.keys(ACCOUNTS)) {
  for (const state of Object.keys(STATES)) {
    for (const op of Object.keys(OPS)) {
      const cell = `${account}|${state}|${op}`;
      if (!PROBES.has(cell)) it(`${op}, ${state} (${account})`, () => runCell(account, state, op));
    }
  }
}

for (const account of Object.keys(ACCOUNTS)) {
  for (const question of Object.keys(QUESTIONS)) {
    for (const move of Object.keys(MOVES)) {
      const cell = `${account}|${question}|${move}`;
      if (!PROBES.has(cell)) it(`${question} asked, ${move}, then Yes (${account})`, () => runQuestion(account, question, move));
    }
  }
}
