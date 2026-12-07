// /vg feedback: the in-game feedback form (Core/Feedback.lua). Its checks are the
// site's (wow-vanguard-ui-site src/feedback/fields.js), and the block it makes is
// read by the site's src/feedback/fill.js, so the shapes below are that parser's.

import { expect, it } from "vitest";
import { CLICK_LUA, expectErrors, isTok, loggedIn, px } from "./helpers.mjs";
import { alphaOf, buttonOf, closeOf, escapes, insets, pressEscape, thumbOf, titleOf, titleSize } from "./dialogs.mjs";

const BOX = "Vanguard_Feedback";
// Opens the form by /vg feedback [kind]; the problem line; the copy box's state; a text's lines.
const open = (addon, kind = "") => { addon.slash(`feedback ${kind}`.trim()); return addon.frame(BOX); };
const problem = (addon) => addon.eval(`return ${BOX}.problem:GetText()`);
const copyBox = (addon) => addon.eval("local f = Vanguard_TextDialog return { f:IsShown(), f.title:GetText(), f.edit:GetText() }");
const lines = (text) => text.split("\n");
// The test client keeps no keyboard focus: every box's SetFocus records itself as the focused one.
const FOCUS_LUA = `for _, n in ipairs({ "summary", "did", "expected", "happened", "want", "why" }) do
    local box = ${BOX}[n] or ${BOX}.bug[n] or ${BOX}.feature[n]
    box.SetFocus = function(self) __focused = n end
  end`;
// The name of the box focused last.
const focused = (addon) => addon.eval("return __focused");

// Fills the bug fields with a report that passes every check.
function goodBug(addon) {
  addon.type(`${BOX}.summary`, "Raid frames go blank after a reload");
  addon.type("Vanguard_Feedback_did", "Typed /reload in a raid group.");
  addon.type("Vanguard_Feedback_happened", "The raid frames stayed empty until I left the group.");
}

// Which kind segments of the form's kind row wear the selected look (a brass label on the grey fill).
const litKinds = (addon) => addon.eval(`local T, out = ns.Theme, {} local x, y, z = T.RGB("accentText")
  for _, s in ipairs(${BOX}.kindRow.segments) do
    local a, b, c = s.text:GetTextColor()
    if a == x and b == y and c == z then out[#out + 1] = s.value end
  end
  return out`);

it("/vg feedback feature and /vg feedback bug light the matching segment of the kind row", () => {
  const addon = loggedIn();
  open(addon, "feature");
  expect(litKinds(addon), "feature lit").toEqual(["feature"]);
  open(addon, "bug");
  expect(litKinds(addon), "bug lit again").toEqual(["bug"]);
});

it("/vg feedback opens the form on a bug, with the summary focused and the bug fields showing", () => {
  const addon = loggedIn();
  expect(open(addon).visible, "the form opens").toBe(true);
  addon.eval(FOCUS_LUA);
  open(addon);
  expect(addon.eval(`return { ${BOX}.kind, ${BOX}.bug:IsShown(), ${BOX}.feature:IsShown(), __focused }`), "a bug at first, the summary focused").toEqual(["bug", true, false, "summary"]);
  expect(addon.texts("What did you do?").length + addon.texts("What happened instead?").length, "the bug's questions").toBe(2);
  addon.click(`${BOX}.cancel`);
  expect(addon.frame(BOX).visible, "Cancel closes it").toBe(false);
  expect(open(addon, "feature").visible && addon.eval(`return ${BOX}.kind`), "/vg feedback feature opens it on a feature").toBe("feature");
  expect(addon.eval(`return { ${BOX}.bug:IsShown(), ${BOX}.feature:IsShown() }`)).toEqual([false, true]);
  addon.eval(`${BOX}.summary:GetScript("OnEscapePressed")()`);
  expect(addon.frame(BOX).visible, "Escape in a box closes it").toBe(false);
  open(addon, "feature");
  addon.click(`${BOX}.chrome.close`);
  expect(addon.frame(BOX).visible, "the X closes it").toBe(false);
  open(addon, "feature");
  pressEscape(addon);
  expect(addon.frame(BOX).visible, "and so does Escape anywhere").toBe(false);
  open(addon, "feature");
  addon.click(`${BOX}.kindRow.segments[1]`);
  expect(open(addon, "Feature").visible && addon.eval(`return ${BOX}.kind`), "the kind is read in any case").toBe("feature");
  addon.click(`${BOX}.kindRow.segments[1]`);
  expect(open(addon, "FEATURE").visible && addon.eval(`return ${BOX}.kind`), "capitals too").toBe("feature");
  expect(open(addon, "nonsense").visible && addon.eval(`return ${BOX}.kind`), "an unknown word keeps the kind last picked").toBe("feature");
  addon.click(`${BOX}.kindRow.segments[1]`);
  expect(addon.eval(`return { ${BOX}.kind, ${BOX}.bug:IsShown(), ${BOX}.feature:IsShown() }`), "the kind row switches back").toEqual(["bug", true, false]);
});

// Whether the in-game check passes a bug with this title, and the title line the block writes for it.
const titleCheck = (addon, title) => addon.eval(`local f = { kind = "bug", title = ${JSON.stringify(title)}, did = "x", happened = "y" }
  return { ns.Feedback.Check(f) or "pass", ns.Feedback.Text(f):match("\\ntitle: ([^\\n]*)") }`);

it("the summary is checked as the block writes it: runs of spaces count once, and the site's trim() spaces count for nothing", () => {
  const addon = loggedIn();
  const wide = "\\227\\128\\128";
  expect(titleCheck(addon, "Map  lag")[0], "a double space").toBe("The short summary needs at least 8 characters.");
  expect(titleCheck(addon, "Map  lags"), "written on one line").toEqual(["pass", "Map lags"]);
  expect(addon.eval(`return ns.Feedback.Check({ kind = "bug", title = "ab" .. ("${wide}"):rep(6), did = "x", happened = "y" })`), "ideographic spaces at the end").toBe("The short summary needs at least 8 characters.");
  expect(addon.eval(`return ns.Feedback.Check({ kind = "bug", title = "A long enough title", did = ("${wide}"):rep(3), happened = "y" })`), "a text of only wide spaces").toBe("What you did is required.");
});

// The spaces and line separators the site's JS trim() removes (or its head pattern cannot read past), as Lua escapes.
const THIN = "\\226\\128\\137";
const NARROW = "\\226\\128\\175";
const BOM = "\\239\\187\\191";
const EN = "\\226\\128\\130";
const LINE_SEP = "\\226\\128\\168";
const ZERO_WIDTH = "\\226\\128\\139";
const SHORT = "The short summary needs at least 8 characters.";

it("the summary check trims every space the site's trim() does, at either end, and keeps the ones it keeps", () => {
  const addon = loggedIn();
  // The in-game check's answer for a bug with this Lua title expression.
  const check = (title) => addon.eval(`return ns.Feedback.Check({ kind = "bug", title = ${title}, did = "x", happened = "y" }) or "pass"`);
  for (const [name, c] of [["thin", THIN], ["narrow no-break", NARROW], ["byte-order mark", BOM]]) {
    expect(check(`"Map lag${c}"`), `${name} at the end`).toBe(SHORT);
  }
  expect(check(`"${EN}Map lag"`), "an en space at the start").toBe(SHORT);
  expect(check(`"Map lag${THIN}${NARROW}${BOM} "`), "mixed, in a row").toBe(SHORT);
  expect(check(`"Map lags${ZERO_WIDTH}"`), "a zero-width space is kept by the site").toBe("pass");
  expect(addon.eval(`return ns.Feedback.Check({ kind = "bug", title = "A long enough title", did = "${THIN}", happened = "y" })`), "a text of only thin spaces").toBe("What you did is required.");
});

it("a line separator in the summary becomes a space, so the block's title line stays one line for the site", () => {
  const addon = loggedIn();
  expect(titleCheck(addon, "Map lags\u2028in town"), "U+2028").toEqual(["pass", "Map lags in town"]);
  expect(titleCheck(addon, "Map lags\u2029in town"), "U+2029").toEqual(["pass", "Map lags in town"]);
  expect(titleCheck(addon, `Map lags${LINE_SEP}`)[0], "at the end it is trimmed away").toBe("pass");
});

it("Make report says what the site would, in its words, and keeps the form open", () => {
  const addon = loggedIn();
  open(addon);
  addon.click(`${BOX}.make`);
  expect(problem(addon), "an empty summary").toBe("The short summary is required.");
  addon.type(`${BOX}.summary`, "  short  ");
  addon.click(`${BOX}.make`);
  expect(problem(addon), "too short, trimmed").toBe("The short summary needs at least 8 characters.");
  addon.type(`${BOX}.summary`, "x".repeat(101));
  addon.click(`${BOX}.make`);
  expect(problem(addon), "too long").toBe("The short summary can be at most 100 characters (it has 101).");
  addon.type(`${BOX}.summary`, "a".repeat(99) + "\u{1F600}");
  addon.click(`${BOX}.make`);
  expect(problem(addon), "a character past U+FFFF counts twice, as the site's length does").toBe("The short summary can be at most 100 characters (it has 101).");
  addon.type(`${BOX}.summary`, "a".repeat(100));
  addon.click(`${BOX}.make`);
  expect(problem(addon), "100 letters fit").toBe("What you did is required.");
  addon.type(`${BOX}.summary`, "Raid frames go blank after a reload");
  addon.click(`${BOX}.make`);
  expect(problem(addon), "then the bug's texts, in order").toBe("What you did is required.");
  addon.type("Vanguard_Feedback_did", "Typed /reload.");
  addon.type("Vanguard_Feedback_expected", "é".repeat(1001));
  addon.click(`${BOX}.make`);
  expect(problem(addon), "characters are counted, not bytes").toBe("What you expected can be at most 1,000 characters (it has 1,001).");
  addon.type("Vanguard_Feedback_expected", "");
  addon.click(`${BOX}.make`);
  expect(problem(addon), "the expected text is optional").toBe("What happened instead is required.");
  expect(addon.frame(BOX).visible && !addon.eval("return Vanguard_TextDialog and Vanguard_TextDialog:IsShown()"), "nothing is made while a problem shows").toBe(true);
  addon.eval(`${BOX}.kind = "feature"`);
  addon.click(`${BOX}.make`);
  expect(problem(addon), "a feature checks its own texts").toBe("What you want is required.");
  addon.type("Vanguard_Feedback_want", "A bigger minimap.");
  addon.type("Vanguard_Feedback_why", "I keep missing nodes.");
  addon.click(`${BOX}.make`);
  expect(problem(addon), "and needs a part of Vanguard").toBe("Choose the part of Vanguard it's about.");
  expect(addon.eval('return ns.Feedback.Check({ kind = "idea", title = "A long enough title" })'), "a kind the site doesn't have").toBe("Choose Report a bug or Request a feature.");
});

it("a bug's block carries the kind, title, texts and the /vg report, color codes gone", () => {
  const addon = loggedIn();
  expectErrors("RaidFrames: attempt to index a nil value");
  addon.eval('ns.Report("RaidFrames", "attempt to index a nil value")');
  open(addon);
  goodBug(addon);
  addon.type(`${BOX}.summary`, "  Raid frames   go |cffff0000blank|r\nafter a reload ");
  addon.type("Vanguard_Feedback_expected", "--- happened ---\n ### a line like a marker\nplain");
  addon.click(`${BOX}.make`);
  const [shown, title, text] = copyBox(addon);
  expect([shown, title, addon.frame(BOX).visible], "the block opens in the copy box and the form closes").toEqual([true, "Vanguard feedback: Ctrl+C, then paste at vanguardui.com/feedback", false]);
  const l = lines(text);
  expect([l[0], l.at(-1)], "the block's markers").toEqual(["### Vanguard feedback v1 ###", "### end feedback ###"]);
  expect(l.slice(1, 3), "kind and title, the title on one line without the game's colors").toEqual(["kind: bug", "title: Raid frames go blank after a reload"]);
  expect(l.slice(3, 11), "each text under its marker; a typed line that reads as a marker is set off by a space").toEqual([
    "--- did ---", "Typed /reload in a raid group.",
    "--- expected ---", " --- happened ---", "  ### a line like a marker", "plain",
    "--- happened ---", "The raid frames stayed empty until I left the group.",
  ]);
  const report = l.slice(l.indexOf("--- report ---") + 1, -1);
  expect([report[0], report.at(-1)], "then /vg report, whole").toEqual(["### Vanguard report v1 ###", "### end ###"]);
  expect(report.some((x) => /^\[1\] RaidFrames: .*attempt to index a nil value  \(x1\)$/.test(x)), "with the caught error").toBe(true);
  expect(text, "the same block as ns.Feedback.Text makes of the fields").toBe(addon.eval("return ns.Feedback.Text(ns.Feedback.Fields())"));
});

it("a feature's block carries the area, a module's key or one of the site's general choices", () => {
  const addon = loggedIn();
  open(addon, "feature");
  addon.type(`${BOX}.summary`, "A bigger minimap");
  addon.type("Vanguard_Feedback_want", "A minimap twice the size.");
  addon.type("Vanguard_Feedback_why", "I keep missing nodes.");
  const areas = addon.eval("return ns.Feedback.Areas()");
  expect(areas[0], "no choice first").toEqual(["", "Choose one"]);
  expect(areas.find((a) => a[0] === "Minimap")?.[1], "each module by its shown name").toBe(addon.eval('return ns.Options.MODULE_INFO.Minimap[1]'));
  expect(areas.slice(-4).map((a) => a[0]), "then the site's four general ones").toEqual(["command", "setting", "new", "not-sure"]);
  expect(addon.eval(`return { ns.Feedback.AreaLabel("Minimap"), ns.Feedback.AreaLabel("not-sure"), ns.Feedback.AreaLabel("") == nil, ns.Feedback.AreaLabel("Nope") == nil }`), "a label for a known value only").toEqual([areas.find((a) => a[0] === "Minimap")[1], "Not sure", true, true]);
  addon.click(`${BOX}.feature.area`);
  addon.eval(`${BOX}.feature.area.set("Minimap")`);
  expect(addon.eval(`return ${BOX}.feature.area.get()`), "the dropdown picks the area").toBe("Minimap");
  addon.click(`${BOX}.make`);
  const [, , text] = copyBox(addon);
  expect(lines(text), "the block").toEqual([
    "### Vanguard feedback v1 ###", "kind: feature", "title: A bigger minimap", "area: Minimap",
    "--- want ---", "A minimap twice the size.", "--- why ---", "I keep missing nodes.", "### end feedback ###",
  ]);
});

it("H66-v-7 the summary box and the answer boxes under it end on one right edge, at the thumb's gutter", () => {
  const addon = loggedIn();
  open(addon);
  const edges = addon.eval(`local view for _, c in ipairs({ ${BOX}.bug:GetChildren() }) do if c.edit == Vanguard_Feedback_did then view = c end end
    return { ${BOX}.summary:GetLeft(), ${BOX}.summary:GetRight(), view:GetLeft(), view:GetRight() }`);
  expect(edges[3], "one right edge").toBe(edges[1]);
  expect(edges[2], "and one left edge").toBe(edges[0]);
});

it("Tab runs through the boxes of the kind showing, Shift-Tab back, round the ends", () => {
  const addon = loggedIn();
  open(addon);
  addon.eval(FOCUS_LUA);
  // Tab pressed in the named box.
  const tab = (name) => addon.eval(`local b = ${BOX}["${name}"] or ${BOX}.bug["${name}"] or ${BOX}.feature["${name}"]; b:GetScript("OnTabPressed")()`);
  tab("summary");
  expect(focused(addon), "summary to what you did").toBe("did");
  tab("did"); tab("expected"); tab("happened");
  expect(focused(addon), "from the last box round to the summary").toBe("summary");
  addon.keys({ shift: true });
  tab("summary");
  expect(focused(addon), "Shift-Tab from the summary round to the last box").toBe("happened");
  tab("happened");
  expect(focused(addon), "and back one").toBe("expected");
  addon.keys({ shift: false });
  addon.eval(`${BOX}.kind = "feature"`);
  open(addon);
  tab("summary"); tab("want");
  expect(focused(addon), "a feature's order").toBe("why");
  addon.eval(`${BOX}.feature.why:GetScript("OnEscapePressed")()`);
  expect(addon.frame(BOX).visible, "Escape in a box closes the form").toBe(false);
});

it("the options window's last page, Feedback, opens the form on a bug or a feature and copies a plain report", () => {
  const addon = loggedIn(CLICK_LUA);
  addon.slash("");
  expect(addon.eval("local last for _, p in ipairs(ns.Options.PAGES) do if not last or (p.order or 70) > (last.order or 70) then last = p end end return last.key"), "Feedback is the last page in the nav's order").toBe("feedback");
  expect(addon.eval('return __click("Feedback")'), "the nav opens it").toBeTruthy();
  expect(addon.eval('return __click("Report a bug")'), "Report a bug is on the page").toBeTruthy();
  expect([addon.eval("return Vanguard_Options:IsShown()"), addon.frame(BOX).visible, addon.eval(`return ${BOX}.kind`)], "it closes the options and opens the form on a bug").toEqual([false, true, "bug"]);
  addon.click(`${BOX}.cancel`);
  addon.slash("");
  expect(addon.eval('return __click("Request a feature")') && addon.eval(`return ${BOX}:IsShown() and ${BOX}.kind`), "Request a feature opens it on a feature").toBe("feature");
  addon.click(`${BOX}.cancel`);
  addon.slash("");
  expect(addon.eval('return __click("Copy a report")') && addon.eval("return Vanguard_TextDialog:IsShown() and Vanguard_TextDialog.title:GetText()"), "Copy a report shows /vg report's box").toBe("Vanguard report: Ctrl+C, then paste at vanguardui.com/feedback");
});

it("the Feedback page's Community card copies the Discord invite and the X address, naming the handle", () => {
  const addon = loggedIn(CLICK_LUA);
  // Clicks a button and reads the copy box's title and text.
  const copied = (label) => addon.eval(`return __click("${label}") and { Vanguard_TextDialog.title:GetText(), Vanguard_TextDialog.edit:GetText() }`);
  addon.slash("");
  addon.eval('__click("Feedback")');
  const line = "for _, p in ipairs(ns.Options.PAGES) do if p.key == 'feedback' then for _, r in ipairs(p.rows()) do if r[1] == 'text' and r[2]:find('@WowVanguardUI', 1, true) then return r[2] end end end end";
  expect(addon.eval(line), "the card's line names the X handle").toContain("@WowVanguardUI on X");
  expect(copied("Copy Discord invite"), "the permanent invite in the copy box").toEqual(["Vanguard on Discord: Ctrl+C, then paste into your browser", "https://discord.gg/8ChnJfyww"]);
  expect(copied("Copy X link"), "the X profile in the copy box").toEqual(["Vanguard on X: Ctrl+C, then paste into your browser", "https://x.com/WowVanguardUI"]);
});

it("the feedback form: a window title with its X and Escape at the dialog alpha, T.SPACE.pad insets, one thumb on each text area that overflows", () => {
  const addon = loggedIn("__view = function(edit) return __wfgStub.scrollOwners[edit] end");
  open(addon);
  expect(titleOf(addon, BOX), "a window title: the display role in the text colour, T.SPACE.pad in, on the close button's line").toEqual({ size: titleSize(addon), text: true, left: 16, mid: -24 });
  expect([addon.eval(`return ${BOX}.title:GetText()`), closeOf(addon, BOX), escapes(addon, BOX), alphaOf(addon, BOX)], "Send feedback, the X where every window has it, Escape, the dialog alpha")
    .toEqual(["Send feedback", [px(addon, 24), px(addon, 24), true], true, 0.98]);
  expect(insets(addon, `${BOX}.kindRow`, BOX).slice(0, 2), "the kind row T.SPACE.pad in, under the head").toEqual([16, 40]);
  expect([insets(addon, `${BOX}.summary`, BOX).slice(0, 3), addon.eval(`return { ${BOX}.summary:GetWidth(), ${BOX}.summary:GetHeight() }`)], "the summary a caption (16) and a row and a gap further down, as wide as the answer boxes (the form less two pads and the thumb's gutter, H66-v-7), an inline control tall")
    .toEqual([[16, 92, 28], [516, 20]]);
  expect(insets(addon, `${BOX}.bug`, BOX).slice(0, 3), "the group under the summary, a gap (8) on, both pads in").toEqual([16, 120, 16]);
  const did = "Vanguard_Feedback.bug.did", happened = "Vanguard_Feedback.bug.happened", expected = "Vanguard_Feedback.bug.expected";
  expect(addon.eval(`return { __view(${did}):GetHeight(), __view(${expected}):GetHeight(), __view(${happened}):GetHeight(), ${did}:GetWidth() }`), "the text areas 70, 46 and 70 tall, their text a thumb's gutter (12) narrower than the form's field").toEqual([70, 46, 70, 516]);
  expect(insets(addon, `__view(${did})`, `${BOX}.bug`), "the first area a caption (16) under the group's top, its right edge a gutter in").toEqual([0, 16, 12, 290 - 16 - 70]);
  expect([did, expected, happened].map((e) => thumbOf(addon, `__view(${e})`, BOX)[0]), "text that fits shows no thumb").toEqual([false, false, false]);
  addon.eval(`${did}:SetHeight(300) ${did}:GetScript("OnSizeChanged")(${did})`);
  expect([thumbOf(addon, `__view(${did})`, BOX), thumbOf(addon, `__view(${expected})`, BOX)[0]], "an area whose text overflows shows the thumb, in the right pad; the others still none").toEqual([[true, true, 16], false]);
  expect(addon.eval(`return __view(${did}).edit == ${did}`), "the view keeps its edit box").toBe(true);
  const note = addon.frame(`${BOX}.bug.note`);
  expect([note.font.size, isTok(addon, note.textColor, "muted"), addon.eval(`return ${BOX}.bug.note:GetWidth()`)], "the report note is small muted, as wide as the field").toEqual([addon.eval("return ns.Theme.RoleSize('small')"), true, 528]);
  addon.click(`${BOX}.make`);
  expect(addon.eval(`return ${BOX}.problem:GetText()`), "a problem shows").toBe("The short summary is required.");
  expect(insets(addon, `${BOX}.problem`, BOX), "the problem line a pad in, over the foot (50), as wide as the field").toEqual([16, 490 - 50 - 14, 16, 50]);
  expect([buttonOf(addon, `${BOX}.make`), buttonOf(addon, `${BOX}.cancel`), insets(addon, `${BOX}.make`, BOX).slice(2)], "Make report is the one accent button, Cancel plain; standalone, 120 wide, a pad from the corner")
    .toEqual([[true, "Make report", 26, 120], [false, "Cancel", 26, 120], [16, 16]]);
  open(addon, "feature");
  expect([addon.eval(`return { ${BOX}.feature.area:GetWidth(), ${BOX}.feature.area:GetHeight() }`), insets(addon, `${BOX}.feature`, BOX).slice(0, 3)], "the Part of Vanguard dropdown an inline control tall; the feature group sits where the bug's did").toEqual([[300, 20], [16, 120, 16]]);
});
