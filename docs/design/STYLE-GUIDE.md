# Vanguard UI style guide

The target look for every Vanguard window, card and control: how the theme's tokens and primitives are put together so the addon reads like one polished, modern interface. [THEME.md](../THEME.md) says what the code draws today; this page says what it should draw. When a phase below is built, THEME.md changes to match in the same commit and the phase is ticked here.

Approved by Cliff on 2026-12-06 (all six decisions below, as recommended). Written against `main` at `b4e41b9` (0.9.12). The visual version, with today's options window and the proposed one side by side and a specimen of every control, is the style guide artifact (https://claude.ai/artifact/8Vs9hJUC4hCzCSm1m3JiDX). Nothing here was checked in the game; every size is a target for the layout and text-fit tests and an in-game look.

Where this page and older design research disagree ([DESIGN-PRINCIPLES.md](DESIGN-PRINCIPLES.md) section 1.5 keeps square corners as the default, section 1.6 puts buttons on the `inset` tier), this page wins.

## The four habits

1. **Group into cards.** A window holds labelled cards; a card holds rows and controls. Three levels (window, card, control), never four: a card never holds a card.
2. **Soft edges inside, black outside.** Every edge inside a window is a soft tint (`softEdge`) a step lighter than its surface. Black stays only on the outer edge of things that float (windows, dialogs, menus, tooltips) and on the HUD.
3. **Radius by size.** 4 on controls, 6 on cards and menus, 8 on windows. One family of arcs, never mixed with square corners in one window.
4. **Lift, don't sink.** Buttons and dropdowns sit one step lighter than the surface under them. Only inputs and tracks are wells.

## Principles

1. **Proximity before lines.** Space inside a group is smaller than space between groups (4 to 8 inside a card, 12 between cards, 24 between sections). A divider only where space can't do it.
2. **Depth by lightness.** Each layer is one step lighter than the one under it: well, window, card, control, hover. A shadow only under things that float.
3. **One edge language.** A control never has a heavier edge than the card it sits on. Never two borders on one thing.
4. **Concentric corners.** A child's radius is never larger than its parent's; a child within 4 units of its parent's edge takes the parent's radius less the gap (at least 2).
5. **Hierarchy by size and weight.** At most four sizes in one window (18, 13 to 15, 12, 10). Colour separates the text tiers, never importance.
6. **One accent, small.** The accent marks only what is selected, on, in progress, focused, or the one primary action: about 5% of a window's area. Never on card labels or resting edges.
7. **States are layers.** Hover, press, selected and focus draw over an unchanged base and stack; only a press moves anything (one pixel). This is THEME.md's state matrix, unchanged.
8. **Labels whisper, values speak.** A card's label is small muted capitals; its value or name is the largest text in the card.
9. **Hints on demand.** A row says its name; the long explanation goes in its tooltip. At most one muted line under a row, and only where a player must read it to choose.
10. **Same thing, same look.** A dropdown in the options window, a game window and a dialog is one primitive at one size. No module draws its own control.

## Tokens

Values are Slate and brass. **New** marks a token Vanguard does not have yet; the other variants derive the new ones the way they step `raised` and `raisedHover` (about 0.04 OKLCH lightness apart), and a test keeps the order.

### Surfaces, dark to light

| Token | Value | Used for |
| --- | --- | --- |
| `inset` | `0c0e13` | Wells: edit boxes, search, lists, switch and slider tracks, the check box's box. |
| `panel` | `13161c` | The window, dialogs, tooltips (at `T.ALPHA.overlay`). |
| `raised` | `1b1f26` | Cards inside a window, menus, popovers. |
| `control` (new) | `23272f` | Buttons, dropdowns and swatch frames at rest. |
| `controlHover` (new) | `2c313a` | A control under the mouse; the selected nav pill and selected list row. |

### Edges

| Token | Value | Used for |
| --- | --- | --- |
| `softEdge` (new) | white at about 7 % | The soft edge: every edge inside a window (cards, controls, wells, tabs). A tint, so one value works on every surface and variant; High contrast gets an opaque, visible edge. The 2026-12-06 polish pass adds it on controls. |
| `divider` | `2f343d` | A line between groups inside a card, where space can't do it. |
| `edge` | `000000` | The outer edge of windows, dialogs, menus and tooltips, and every HUD frame. |
| `borderHi` | `43484f` | A control's edge under the mouse; the outline of check boxes and tracks. |
| `accentText` | from the accent | An edit box's edge while it has the typing (it is its own focus ring). |

### Radius

| Radius | Where |
| --- | --- |
| 0 | Action and item slots, icons, status bars on the HUD, and the unit frames (their HUD look decides their shape). |
| 4 (`T.CORNER_RADIUS`) | Anything up to 28 tall: buttons, dropdowns, edit boxes, segments, tabs, the nav pill, a selected row, the window-control tile. The check box takes 3. |
| 6 (new) | Cards, menus, tooltips, popovers. |
| 8 (new) | Windows and dialogs. |
| full | Switch, slider track and thumb, window meters, badges, the scroll thumb (already capsules). |

The corner art (`CornerLine`, `CornerFill`) is baked for 4 today (8 of 32 texels, one texel a pixel); 6 and 8 need their own bakes, and a 2x copy each for `pixelMultiple` 2, through `scripts/lib/media-sources.mjs`.

### Spacing and sizes

`T.SPACE` is unchanged: `tight` 4, `gap` 8, `col` 12, `pad` 16, `section` 24.

| Measure | Value |
| --- | --- |
| Window edge to content | `pad` 16 |
| Card padding, card to card | `col` 12 |
| Label to its value in a tile, icon to its count | `tight` 4 |
| Between controls, icon to label | `gap` 8 |
| Between titled sections | `section` 24 |
| List row, options row | 28 (`T.ROW.height`) |
| Inline control (dropdown, edit box, segments) | 20 (`T.CONTROL_H`) |
| Button | 26 (`T.BUTTON_H`), 14 side padding, at least 72 wide |
| Nav item (new) | 30, its pill 4 in from the nav's sides |
| Window meter (new) | 6 tall |

### Type

The roles are today's `T.ROLES`; the rule is which goes where. `display` 18 for a window's title; `title` 15 for the value in a stat tile; `heading` 13 for a card title in sentence case; `label` 12 for body text and control labels; `section` 10 (muted capitals) for a card's label; `small` 10 for hints (`muted`) and counts (`text2`).

### Colour roles

| Token | Only for |
| --- | --- |
| `accent` | The selected rail, the primary button's fill, a switch that is on, a meter's fill, the slider thumb's ring. |
| `accentText` | Links, a menu's current item, the focus ring, the focused edit box's edge. |
| `text` | Body, titles, values. |
| `text2` | Secondary labels, the nav at rest, counts, glyphs. |
| `muted` | Card labels, hints, notes. |
| `disabled` | Disabled and placeholder text. |
| `good`, `warn`, `bad` | State, never decoration. |
| `gold` | Money and quests. |

## Every control

| Control | Rule |
| --- | --- |
| Window | `panel` at its `T.ALPHA` tier, black edge, radius 8, shadow, `pad` 16, title on the close button's line (`ns.WindowTitle`). |
| Card | `raised`, soft edge, radius 6, `col` 12 padding, 12 apart, no shadow; first line its `section` label (`W.SectionHeader`). |
| Stat tile | A card holding one fact: a 26 icon, the label `tight` 4 above the value; a state colour goes on the value, never the tile. |
| Nav item | 30 tall, radius 4 pill 4 in from the nav's sides. Selected: `controlHover` pill and the 2 px accent rail inset 5 from its top and bottom, text `text` (`T.SelectRow`). Hover: the `hover` wash, text unchanged. Icons one colour, `text2`. |
| Page tabs | One row that never wraps: a segmented bar with the selected segment lifted (`controlHover`), or a 2 px accent underline. Tabs that don't fit fold into a More dropdown. Game windows keep the attached tab. |
| Button | `control`, soft edge, radius 4. Hover: `controlHover` with a `borderHi` edge, eased 0.1 s in and 0.13 s out. Press: `shade` 30 % and the label one pixel down. Disabled: label `disabled`, fill unchanged, never an alpha fade. |
| Primary button | One per window, on the action the window exists for: `accent` fill, `void` label. Never on a destructive confirm. |
| Danger button | `control` with a `bad` label and edge; never the primary; alone at the far left of a footer. |
| Window controls | Unchanged: ghost at rest, a 20 x 20 radius-4 tile under the mouse; only close turns `bad`. |
| Dropdown | A button 20 tall, text left, chevron `text2` 8 from the right, held lit while its menu is open. |
| Menu | `raised`, black edge, radius 6, 4 padding, shadow; rows 20 tall at radius 3 with the `hover` wash; the current item in `accentText`. |
| Edit box, search | A well: `inset`, soft edge, radius 4, 20 tall, 8 text inset; placeholder `disabled`; the edge `accentText` while typing. |
| Check box | 14, radius 3, `inset` with a `borderHi` edge; the mark in `accentText`. |
| Switch, segments, slider | Unchanged (THEME.md): accent fill with a `void` knob or label for one-of-few; the slider's `borderHi` fill and white round thumb. |
| Window meter | A 6-tall capsule on a white 7 % track; fill `accent`, or a state colour when it means a state; a tiny value shows as a dot (its width never under its height); an overlay (rested) at 45 %. HUD bars keep the Bar texture setting. |
| List row | The nav's grammar: 24 to 28 tall, `hover` wash, the selected pill and rail; rows have no fill of their own. |
| Tooltip | `panel` at 0.94, black edge, radius 6, 8 x 10 padding, a title then a `muted` body. |
| Badge, scroll thumb | Unchanged: the 14 accent capsule with a `void` count; the 4-wide `text2` thumb. |
| Section label, divider | `section` role, `muted` capitals, 8 above its content; a divider is one `divider` line, only between groups inside a card. |
| Dialog footer, empty state | Unchanged (THEME.md window chrome). |

## Gaps today

1. **Corners are square by default and only partly round when switched on.** `corners` defaults to `"square"` (`Core/Theme.lua`); rounded covers panels and buttons, while tabs, slots, tooltips and check boxes stay square.
2. **Black edges inside windows.** The `edge` token outlines every surface, so each button, box and inset reads as its own block. (Controls: the 2026-12-06 polish pass.)
3. **One radius for everything.** `T.CORNER_RADIUS` is 4 and the corner art is baked for 4 only.
4. **Buttons sink.** `T.Button` paints an `inset` fill, darker than the window, so a button reads as a hole; there is no surface token for a control.
5. **Options pages are one long card** with a hint line under most rows; nothing groups related rows under a label.
6. **In-page tabs** are plain words with one boxed, and wrap to a second line.
7. **Game windows still nest boxes** at the game's old offsets (the worst fixed in #919; the bank, profession and guild windows in the 2026-12-06 pass).
8. **Window meters use the HUD bar** (bright top line, square ends) where a slim capsule would read calmer.

## Decisions (2026-12-06)

1. Rounded corners by default, also on tabs, tooltips and check boxes. Theme settings are saved whole, so every profile holds `corners = "square"` today and a picked Square cannot be told from the old default: the build phase moves everyone to rounded once, with a What's new line that points to General → Look → Corners for anyone who wants square back.
2. Radius by size: 4, 6, 8 (not 4 everywhere).
3. Soft edges inside windows, black outside and on the HUD.
4. Buttons and dropdowns lifted on the new `control` and `controlHover` tokens; inputs and tracks stay wells.
5. Options pages regrouped into labelled cards, hints into tooltips, page tabs on one row: a phase of its own, after the polish pass.
6. Slim capsule meters inside windows; HUD bars unchanged.

## Build plan

Each phase is one branch and one PR, behind the usual local gate, with a smoke step per visible change. Phases 1 and 2 can ride in the 2026-12-06 polish pass's PR where it already touches those files.

- [x] **Phase 1, controls.** 4 px arcs and `softEdge` on buttons, dropdowns, edit boxes, check boxes and radios; `control` and `controlHover` in every variant, with buttons and dropdowns on them (edit boxes and check boxes stay wells); HUD icon buttons (action buttons, flyouts, vehicle exit, quest item, raid marks) stay square with black edges as a `T.Button` icon kind; THEME.md materials table and state matrix updated. Built by the 2026-12-06 polish pass.
- [x] **Phase 2, radius scale.** Corner art at 6 and 8 (with 2x bakes), a radius per kind (`ROUNDED_KINDS` gains cards, menus, tooltips, tabs, check boxes), the concentric rule in `T.Panel`, and the one-time move to rounded corners with its What's new line. Built 2026-12-06: `T.CORNER_SIZES` and `corner.sizeClass` (a panel's class from its options, or `opts.size`), `CornerLine6` and `CornerLine8`, tabs round (a game window's bottom tab squares its top corners), unit frames, raid tiles, icon edges and HUD bar holders square (`size = "square"`), the `roundedDefault` move. Not built: the 2x bakes (no texture is baked per pixel multiple yet) and a general concentric rule (the classes nest by size: window 8, card 6, control 4).
- [x] **Phase 3, soft edges past controls.** Cards, wells and tabs inside windows take `softEdge` as their edge; outer edges stay `edge`; High contrast checked. Built 2026-12-06 (`corner.softEdged`; `GW.WELL` and `GW.CELL` on `softEdge`; `opts.outer` for a frame that floats without a shadow, such as a chat bubble), with the selected row on `controlHover`.
- [x] **Phase 4, window meters.** A capsule meter primitive (6 tall, dot for tiny values, overlay at 45 %) for progress inside windows; the HUD keeps `T.StyleBar`. Built 2026-12-06 as `T.Meter` (flat fill, `MeterCapLeft`/`MeterCapRight` masks, a `meterTrack` capsule) on the quest log's objectives, `GW.SkinProgress`, real reputation and skill status bars and the AFK screen's XP (6 tall there). Not built: the dot for tiny values and the 45 % overlay (no window meter shows one yet); bars keep their game heights where the game prints text on them.
- [x] **Phase 5, options in cards.** Every options page regrouped into labelled cards, long hints moved into tooltips, page tabs as one segmented row with a More fold; a wireframe per page group first. The largest phase: after 1 to 4 have merged. Built after Cliff approved the wireframe (12-06): each page already had a card per tab, so the tabs became one row in an inset, rounded bar with More (a menu, wearing the shown tab's name), long cards got group labels (a `subhead` row: Look has Colour, Type, Shape, Screen), and a note row under a setting became that setting's tooltip with a ? after its caption (`O.IsHint`). Notes about a whole card stay lines.

## Sources

- Vanguard: [THEME.md](../THEME.md), [DESIGN-PRINCIPLES.md](DESIGN-PRINCIPLES.md), [VISUAL-POLISH.md](VISUAL-POLISH.md), `Core/Theme.lua`.
- Radix Colors, Understanding the scale (separate steps for backgrounds, component fills, borders and text): https://www.radix-ui.com/colors/docs/palette-composition/understanding-the-scale
- Material Design 3 shapes (a radius scale by component size): https://developer.android.com/reference/kotlin/androidx/compose/material3/Shapes
- Cloud Four, The math behind nesting rounded corners: https://cloudfour.com/thinks/the-math-behind-nesting-rounded-corners/
- Muzli, Dark mode design systems (elevation by lighter surfaces): https://muz.li/blog/dark-mode-design-systems-a-complete-guide-to-patterns-tokens-and-hierarchy/
- WCAG 2.2: 4.5:1 for text, 3:1 for control edges and focus rings.
