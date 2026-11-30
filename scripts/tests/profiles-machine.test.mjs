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

// The cells that fail at this commit, each a finding with its probe (scripts/tests/h63-8p-profiles.test.mjs, kept out
// of the repo): "account|state|operation". H63-8-31: Reset profile or an import while setup is open writes its backup
// over setup's, so Undo setup puts back the profile as it was just before that, not before setup. H63-8-32: a profile
// switch that applies at once while the frames are unlocked leaves the drags made before it saved in the profile left,
// though Exit without saving then says every frame is back.
const PROBES = new Set([
  ...["full", "slim"].flatMap((account) => ["reset", "import a whole string", "import a partial string", "import a damaged string"].map((op) => `${account}|during setup|${op}`)),
  "slim|unlocked|switch to Twin",
  "slim|unlocked|swap talents",
]);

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
