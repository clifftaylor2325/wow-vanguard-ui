// styleguide: the numbers docs/design/STYLE-GUIDE.md's rules lean on (its "Numbers the rules use" table) against the
// code, so the guide and Core/Theme.lua can't drift apart unnoticed (style guide review, finding 8). Also High
// contrast's edges, the guide's accessibility rule 1.

import fs from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";
import { loggedIn } from "./helpers.mjs";

const GUIDE = fs.readFileSync(path.join(import.meta.dirname, "../../docs/design/STYLE-GUIDE.md"), "utf8");

// The guide's numbers table as [name, value] pairs, the backticks dropped.
function guideNumbers() {
  const section = GUIDE.split("## Numbers the rules use")[1].split("\n## ")[0];
  return section.split("\n").filter((l) => /^\| `/.test(l)).map((l) => l.split("|").slice(1, 3).map((c) => c.trim().replace(/`/g, "")));
}

// Lua that gives a guide name's value as the code has it: a token's hex, else the path under ns.Theme.
const codeValue = (name) => (name.startsWith("T.")
  ? `local v = ns.Theme for k in ("${name.slice(2)}"):gmatch("[^.]+") do v = v[k] end return v`
  : `return ns.Theme.Hex("${name}"):sub(3)`);

it("every number in the style guide's table is the code's", () => {
  const addon = loggedIn();
  const rows = guideNumbers();
  expect(rows.length, "the table is there").toBeGreaterThan(10);
  const wrong = rows.filter(([name, value]) => String(addon.eval(codeValue(name))) !== value);
  expect(wrong, "guide rows whose value the code no longer has").toEqual([]);
});

it("High contrast: every edge token clears 3:1 on panel, raised and control (the guide's accessibility rule 1)", () => {
  const addon = loggedIn();
  addon.slash("variant contrast");
  const low = addon.eval(`local T, out = ns.Theme, {}
    for _, edge in ipairs({ "softEdge", "wellEdge", "borderHi" }) do
      for _, ground in ipairs({ "panel", "raised", "control" }) do
        local ratio = T.Contrast({ T.RGB(edge) }, { T.RGB(ground) })
        if ratio < 3 then out[#out + 1] = edge .. " on " .. ground end
      end
    end
    return out`);
  expect(Object.values(low), "edges under 3:1").toEqual([]);
});

it("an input's edge reaches about 2:1 on a card in every look (the guide's accessibility rule 1)", () => {
  const addon = loggedIn();
  const low = [];
  for (const name of addon.eval("return ns.Theme.VARIANT_ORDER")) {
    addon.slash(`variant ${name}`);
    const ratio = addon.eval(`local T = ns.Theme return T.Contrast({ T.RGB(T.INPUT.rest) }, { T.RGB("raised") })`);
    if (ratio < 1.75) low.push(`${name} ${ratio.toFixed(2)}`);
  }
  expect(low, "looks whose input edge is too faint on a card").toEqual([]);
});
