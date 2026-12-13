# Vanguard UI style guide

The rules every Vanguard window, card and control follows, so the addon reads like one polished, modern interface. This page holds rules and decisions. [THEME.md](../THEME.md) holds every value and says what each primitive draws. The few numbers the rules lean on are in [Numbers the rules use](#numbers-the-rules-use), and `scripts/tests/styleguide.test.mjs` fails when one of them no longer matches the code.

Approved by Cliff on 2026-12-06 (the six decisions under [Decisions](#decisions)), then reviewed for accessibility and best practice the same day (the adversarial review, https://claude.ai/artifact/GEHpZKS2kJN5Y6rSQmZqBR: Cliff took its recommendations for findings 1 to 8). Nothing here was checked in the game; every rule is a target for the layout, text-fit and theme tests and an in-game look.

Where this page and older design research disagree ([DESIGN-PRINCIPLES.md](DESIGN-PRINCIPLES.md) section 1.5 keeps square corners as the default, section 1.6 puts buttons on the `inset` tier), this page wins.

## The four habits

1. **Group into cards.** A window holds labelled cards; a card holds rows and controls. A card never holds a card. A list inside a card is a well, and a control may sit in it.
2. **Soft edges inside, black outside.** Every edge inside a window is a soft tint (`softEdge`) a step lighter than its surface, and an input's edge (`borderHi`) is one a player can see. Black stays only on the outer edge of things that float (windows, dialogs, tooltips) and on the HUD.
3. **Radius by size, in units.** 4 on controls, 6 on cards and menus, 8 on windows, so the corners grow with the screen. Icons and slots are square; everything else in a window shares the one family.
4. **Lift, don't sink.** Buttons and dropdowns sit one step lighter than the surface under them, and the lighter fill is all that lifts them. Only inputs and tracks are wells.

## Principles

1. **Proximity before lines.** Space inside a group is smaller than space between groups (4 to 8 inside a card, 12 between cards, 24 between sections). A divider only where space can't do it.
2. **Depth by lightness.** Each layer is one step lighter than the one under it: well, window, card, control, hover. A shadow only under things that float. No bevel, sheen or shaded foot on a control, or on a raised tile you click (a class count button, a role or category tile, a Legacy card).
3. **One edge language.** A control never has a heavier edge than the card it sits on. Never two borders on one thing.
4. **Concentric corners.** A child's radius is never larger than its parent's. The size classes nest by themselves (window 8, card 6, control 4).
5. **Hierarchy by size and weight.** One type scale: 20 the Vanguard name, 18 a page title, 14 a card title (`cardTitle`), 12 body, 10 labels and tags. A sentence is never set at 10: it is 12 in the second or third text tier. Colour separates the text tiers, never importance.
6. **One accent, small.** The accent marks only what is selected, on, in progress, focused, or the one primary action. Never on card labels or resting edges. This is a guide, not a measure.
7. **States are layers.** Hover, press, selected and focus draw over an unchanged base and stack; only a press moves anything (one pixel). THEME.md's state matrix has each one.
8. **Labels whisper, values speak.** A group label inside a card is small `muted` capitals; a card's title is the card title step; a value or name is the largest text in its row.
9. **Hints on demand.** A row says its name; the long explanation goes in its tooltip, with a ? after the caption. A note that states a consequence a player must read to choose stays a visible line.
10. **Same thing, same look.** A dropdown in the options window, a game window and a dialog is one primitive at one size. No module draws its own control.

## Accessibility

1. **Edges a player can see.** The edge of a well, a check box, a radio and an edit box reaches 2:1 against what is around it in every look, and every edge reaches 3:1 in High contrast (`T.INPUT`, the High contrast tokens; a test checks both). A button's edge may be soft: its label and fill say what it is.
2. **Never colour alone.** A state colour never stands alone inside a window: a state value or meter carries its glyph (`T.STATE_GLYPHS`) or a word. The accent and the warning amber are too close to tell apart by hue (brass and `warn` are 11 apart in CIELAB distance).
3. **Readable on any accent.** Accent-coloured text clears 4.5:1 on the hover fill whatever the class or custom colour (`T.ACCENT_FLOOR`); a label on an accent fill takes `void` or `text`, whichever reads better (`onAccent`). The selected rail is drawn in `accentText` for the same reason.
4. **Whatever hover shows, keyboard focus shows.** A row the keyboard lands on shows its tooltip and its focus ring; the ring is 1.5 units wide in whole pixels, two at least, and follows the control's corners.
5. **Targets.** A click target is at least 20 by 20 units, 24 where it stands alone. A small mark inside a row that does something of its own (a reset arrow) gets a hit area larger than its art.
6. **Text size.** No text is drawn under 9 units after the Text size setting. Small labels use `text2` or `muted`, never `disabled`.
7. **Scale.** Radius, the selected rail and the focus ring are sized in units (whole screen pixels at the nearest baked arc), so they keep their share of a control at 1440p and 4K. One-pixel edges stay one pixel.

## Alignment and spacing

1. **Shared edges.** A control lines up with an edge that is already there: the edge of the list, well or card above it, or the window's content edge. A button that lines up with nothing is a bug (the guild window's Invite Member spans the member list's column, its right edge on the list's scroll bar).
2. **Gutters.** Inside a window the gutters are the `T.SPACE` steps: `tight` 4 between a control and what belongs to it, `gap` 8 between controls, `col` 12 between cards, `pad` 16 from the window's edge, `section` 24 between titled sections. Nothing sits at an odd offset the game left behind.
3. **A 4-unit grid.** Positions and sizes inside a window are multiples of 4 units where the game lets them be. Text in a row shares one baseline; a control in a row is centred on the row's text.
4. **Footer row.** A window's bottom buttons sit on one row at one baseline, the primary at the right. A button belongs to the column above it: it lines up with that column's edges or is as wide as it. Page arrows say which way they go by their arrow; no caption beside them.
5. **Buttons keep a gap.** Raised buttons never touch, in a column or a row: `T.SPACE.tight` between them. A button the game set flush against another (within a unit, on its facing edge) is moved that far off it as it is skinned (`T.SpaceFromNeighbour`); the "stacked" button kind draws 2 units inside a frame the game lays edge to edge by its own layout (the game menu).
6. **Pairs read as one.** A control that belongs to the one before it (a search box's options arrow) takes its height and sits `T.SPACE.tight` after it, centred on it.
7. **Numbers centred.** A box that holds a number (a quantity, a price, a level, a stepper's count) centres it (`W.CentreNumber`).

## Where things go

The rules for placing a control, from the alignment and grouping review (https://claude.ai/artifact/8F53tNy6w8wtjwm9m9k2Qt; Cliff took all its recommendations). Each is checked in the harness where it can be.

1. **Shared edges.** In a window every child starts on the window margin or on the edge of the group it belongs to.
2. **One gutter.** The space between two side-by-side panes equals the window margin.
3. **Control column.** In a settings card every control sits in the 200-unit column at the card's right (`W.COLUMN`), and switches hug its right edge. Segments fill the column in equal cells; a dropdown or a row of segments widens only when its longest choice would be cut (the text-fit rule wins).
4. **Button homes.** A button is a row's control, or it sits on a line of buttons at the right of its card or window, the main action last. A button that throws work away sits alone at the left in the `bad` label.
5. **Button size.** A button is as wide as its label plus 12 each side, at least 96; buttons on one line share the widest. A label that needs more than the column takes it rather than be cut.
6. **Stacked buttons.** Raised buttons never touch: at least 4 units apart in a stack, 8 between groups.
7. **Rhythm.** Every offset comes from the spacing scale (4, 8, 12, 16, 24). A group label sits closer to its own rows (8) than to the group above (20 with a soft rule).
8. **Numbers.** A number alone in a box is centred; a number in a table column is right-aligned.
9. **Dropdowns.** One trigger; the menu opens flush under it, at least as wide, with the same radius and the soft edge.
10. **Tabs.** Tabs attach to the edge of what they switch, share one height, and show the selected tab by fill and label.
11. **Hover.** Every clickable thing in a window answers the mouse the same way.
12. **Tables.** Text columns left, numbers right, a header on its column's edge.

In the options window, on top of these:

- **Cards in one column.** A page is one scrolling column of titled cards; tabs only for real modes. A card past six rows gets group labels, three to five rows each; a fold only for a card that would pass one screen.
- **Dependent rows.** A row that only matters while a switch is on sits under it, one step (16) in, and greys while the switch is off: its caption in `disabled`, its control faded, its tooltip naming the switch that frees it (`O.Under`).
- **Greyed says why.** Anything greyed says why, and what would free it, in its tooltip, to the mouse and to keyboard focus alike.
- **Reload tags in one column.** A reload tag ends a gap left of the control column, so a card's tags stand in one column.
- **Page list.** The pages fall into groups with small labels (COMBAT, WORLD); the changed dot lives on rows and tabs, not on the page list.
- **Header and footer.** The header's picker is labelled PROFILE; Reset this page is a quiet button at the footer's right, by the reload notice.
- **Sliders.** A click on a slider's value lets it be typed; a faint tick marks the default.
- **One empty state.** A list with nothing in it shows one quiet line (body size, `muted`) at its top-left, saying what will show there (`W.EmptyNote`).
- **Titles left.** Vanguard's own windows put the title at the left margin, setup and What's new included; game windows keep the game's centred title.

## Tabs

1. **One row.** Page tabs are one row that never wraps; tabs that don't fit fold into a More menu that wears the shown tab's name.
2. **Selected is lifted, not outlined.** The shown tab fills with `controlHover`; its edge stays the soft tint, never a bright outline. The others have no box.
3. **Hung tabs.** A game window's tabs hang outside it with the black outer edge; the corner that meets the window is square. Side tabs stand `T.SPACE.tight` apart, at one size, with their icons centred.

## Dropdowns and menus

1. **Trigger.** A dropdown is a button `T.CONTROL_H` tall: its text left, a `text2` chevron 8 from the right, lit while its menu is open.
2. **Menu.** The menu attaches to its trigger, with `raised` fill, the soft edge (`T.Menu`: it belongs to the control, so it is not a black box), a card's radius and 4 units of padding; it keeps its shadow.
3. **Rows.** Rows are 20 tall, 4 in from the menu's edges, with the `hover` wash under the mouse; the current item has a Check glyph in the accent.

## Every control

| Control | Rule |
| --- | --- |
| Window | `panel` at its `T.ALPHA` tier, black edge, a window's radius, shadow, `pad` 16, title on the close button's line (`ns.WindowTitle`). |
| Card | `raised`, soft edge, a card's radius, `pad` 16 padding, 8 apart, no shadow; first line its title in the card title step, with a count after it where it has one ("10 of 11 on"). |
| Stat tile | A card holding one fact: a 26 icon, the label `tight` 4 above the value; a state value carries its glyph or word as well as its colour. |
| Nav item | A row (`T.ROW.height`), its pill 4 in from the nav's sides. Selected: the `controlHover` pill and the `accentText` rail inset 4 (`T.SPACE.tight`) from its top and bottom, text `text` (`T.SelectRow`). Hover: the `hover` wash, text unchanged. |
| Button | `control`, soft edge, a control's radius, no bevel or sheen. Hover: `controlHover` with a `borderHi` line inside its top edge, eased 0.1 s in and 0.13 s out. Press: `shade` 30 % and the label one pixel down. Disabled: label `disabled`, fill unchanged, never an alpha fade. |
| Primary button | One per window, on the action the window exists for: `accent` fill, `onAccent` label. Never on a destructive confirm. |
| Danger button | `control` with a `bad` label; never the primary. In a question it takes the confirm slot, and Enter never presses it. |
| Window controls | Ghost at rest, a 20 x 20 tile under the mouse; only close turns `bad`. |
| Edit box, search | A well: `inset`, the input edge (`borderHi`), a control's radius, 20 tall, 8 text inset; placeholder `disabled`; the edge `accentText` while typing. |
| Check box | 16, a control's radius, `inset` with the input edge (`text2` under the mouse); the mark in `accentText`. |
| Radio | 16, a ring in the input edge (`text2` under the mouse) round an `inset` well; the dot in `accentText`. |
| Switch, segments, slider | THEME.md: accent fill with an `onAccent` label or a `void` knob for one-of-few; the slider's `borderHi` fill and white round thumb. |
| Window meter | A 6-tall capsule on a faint track; fill `accent`, or a state colour with its glyph or word when it means a state. HUD bars keep the Bar texture setting. |
| List row | The nav's grammar: 24 to 28 tall, `hover` wash, the selected pill and rail; rows have no fill of their own. |
| Tooltip | `panel` at 0.94, black edge, a card's radius, 8 x 10 padding, a title then a `muted` body. |
| Badge, scroll bar | The 14 accent capsule with a `void` count; the scroll bar's 8-wide `meterTrack` capsule track with a `softEdge` outline, and the 4-wide `text2` capsule thumb inside it (2 of track round it). |
| Section label, divider | `section` role, capitals, 8 above its content; a divider is one `divider` line, only between groups inside a card. |

## Numbers the rules use

Every other value is in THEME.md. A test reads this table: change a number here and in the code together.

| Name | Value |
| --- | --- |
| `control` | `23272f` |
| `controlHover` | `2c313a` |
| `borderHi` | `43484f` |
| `T.INPUT.rest` | `borderHi` |
| `T.CORNER_SIZES.control.size` | 4 |
| `T.CORNER_SIZES.card.size` | 6 |
| `T.CORNER_SIZES.window.size` | 8 |
| `T.CHECK.size` | 16 |
| `T.RADIO.size` | 16 |
| `T.CONTROL_H` | 20 |
| `T.BUTTON_H` | 26 |
| `T.ROW.height` | 28 |
| `T.SELECT.railUnits` | 1.5 |
| `T.SPACE.tight` | 4 |
| `T.SPACE.gap` | 8 |
| `T.SPACE.col` | 12 |
| `T.SPACE.pad` | 16 |
| `T.SPACE.section` | 24 |
| `T.ACCENT_FLOOR.accentText.ratio` | 4.5 |

## Decisions

### 2026-12-06, the style guide

1. Rounded corners by default, also on tabs, tooltips and check boxes, with a one-time move to rounded for every profile.
2. Radius by size: 4, 6, 8 (not 4 everywhere).
3. Soft edges inside windows, black outside and on the HUD.
4. Buttons and dropdowns lifted on the `control` and `controlHover` tokens; inputs and tracks stay wells.
5. Options pages regrouped into labelled cards, hints into tooltips, page tabs on one row.
6. Slim capsule meters inside windows; HUD bars unchanged.

### 2026-12-06, the adversarial review (findings 1 to 8, as recommended)

1. Inputs (edit boxes, check boxes, radios) take `borderHi` at rest and `text2` under the mouse; buttons and dropdowns keep the soft edge.
2. High contrast meets 3:1 on every edge (`softEdge` and `wellEdge` `6a7280`, `borderHi` `727a88`) and its states move off pure red and green (`good` `41ddb1`, `warn` `ffcb37`, `bad` `ff7647`).
3. A state always carries a glyph or a word; no accent retune.
4. Radius, rail and focus ring scale with the screen; arcs baked at 10, 12, 14 and 16 px beside 4, 6 and 8.
5. Keyboard focus shows the row's tooltip; the ? is drawn in `text2`.
6. A class or custom accent gets a contrast floor; the primary label picks `void` or `text`; the rail is `accentText`.
7. This page gained the Accessibility section.
8. This page keeps rules and decisions; values live in THEME.md; a test checks the numbers above.

### 2026-12-06, Cliff's in-game look

- Selected tabs lose the bright outline (the soft edge keeps its own faint alpha when a tab's box fades in).
- Raised buttons keep a gap, stacked or side by side (Cliff: "make sure all buttons get those changes if applicable"); the game menu's buttons light under the mouse.
- Dropdown menus take the soft edge; the talent search's arrow sits flush with its box.
- Map zone tabs stay on the control shade.
- Buttons are lifted by their fill alone (the merchant button directions, https://claude.ai/artifact/CgogXz7R2u6qzbRyGCnsJP: B, Flat lift, recommended and built while Cliff picks).

### 2026-12-07, alignment and grouping (all recommendations)

Cliff took every recommendation of the alignment and grouping review and the cards wireframe (https://claude.ai/artifact/5fqJmCZhwnBEQkfhr4YTgs, "Cards as drawn, one column"). Built: options as cards (G1, G2, G4, G5, G7), dependent rows (G3), the page list in groups (G6), the type scale with a card title step (H1), one selected look (H2: a grey fill with a brass rail or label; the full brass fill only for a window's one main action), the PROFILE label and Reset this page in the footer (H4), no sentences at 10 (H5), the control column, button homes and widths, one right edge, the More tab, reload tags and the spacing rhythm (A1 to A8, W2), typed slider values and the default tick (C1), greyed says why (C2), one empty state (C3) and titles at the left (W3). Short switch cards two across (H3) were not built. W1 needed no new code: every Vanguard window already takes its title and close button from `ns.WindowTitle` and its head and foot from `ns.DIALOG`. W4, the screenshot pass on game windows, needs Cliff's screenshots.

## History

Phase 1 (controls) was built by the 2026-12-06 polish pass (#925); phases 2 to 5 (radius scale, soft edges past controls, window meters, options in cards) by #926 and #927. Not built: a dot for a tiny meter value and the 45 % overlay (no window meter shows one yet), and a general concentric rule (the size classes nest by themselves). The review's low findings 9 to 18 are open: disabled text on `control` in four looks, the reset arrow's hit area, the smallest-text floor, the meter track's contrast, the painted-frame checks for "a card never holds a card" and "one primary per window", and a gamma smoke step.

## Sources

- Vanguard: [THEME.md](../THEME.md), [DESIGN-PRINCIPLES.md](DESIGN-PRINCIPLES.md), [VISUAL-POLISH.md](VISUAL-POLISH.md), `Core/Theme.lua`.
- WCAG 2.2: 4.5:1 for text (1.4.3), 3:1 for control edges and focus indicators (1.4.11), focus appearance (2.4.13), target size (2.5.8), use of colour (1.4.1).
- Radix Colors, Understanding the scale (separate steps for backgrounds, component fills, borders and text): https://www.radix-ui.com/colors/docs/palette-composition/understanding-the-scale
- Material Design 3 shapes (a radius scale by component size): https://developer.android.com/reference/kotlin/androidx/compose/material3/Shapes
- Cloud Four, The math behind nesting rounded corners: https://cloudfour.com/thinks/the-math-behind-nesting-rounded-corners/
- Muzli, Dark mode design systems (elevation by lighter surfaces): https://muz.li/blog/dark-mode-design-systems-a-complete-guide-to-patterns-tokens-and-hierarchy/
