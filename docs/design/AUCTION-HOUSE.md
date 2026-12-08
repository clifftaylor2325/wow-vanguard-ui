# Design: the auction house, safe first, then quick (ADR)

An architecture decision record for Vanguard's auction house: the Lists and Posting tabs, posting, buying, prices, the ledger and what is saved. Written 2026-12-08 against `main` at `3cd8f6c` (0.9.14) from two research passes: one over the thirteen `Modules/Auction*.lua` files, their tests, issues and smoke results, and one over the game's generated API docs and auction UI source for both clients (Forever `1.60.1`, Retail `12.1.7`). Claims about the addon were re-read in the code; where the research and the code disagreed, the code won. **Nothing in it was checked in a game client.** A line marked [in game] is unproven until Cliff runs the matching line in §8; [inferred] is reasoning, not reading; [wiki] was read on the game's community wiki, which describes Retail; [second-hand] comes from guide and news sites. An adversarial review on the same day re-read every claim against the code and the game's source; §9 lists what it changed.

## 1. Status

- **Status:** Proposed. Waiting on Cliff's calls in §5. Nothing is built.
- **Deciders:** Cliff.
- **Order of concern:** stability and safety, then polish, then features. The phases in §6 follow it.
- **Target:** 1.1. 1.0.0 cuts Friday 2026-12-11 with the look frozen; D10 says what goes into 1.0 (comments and one feature-page sentence) and why the logic fixes wait.
- **Relation to [AUCTION-TABS.md](AUCTION-TABS.md) (2026-10-07, built):**
  - *Keeps:* two Vanguard tabs after the game's three, named Lists and Posting; the Lists pane with Deals, Upgrades, Recent and Restock as entries; the shared table; the Sell card on the left of Posting with Up now and Your auctions on the right; no floating panel.
  - *Replaces:* its sentence that adding a tab "has not tainted anything", which becomes an in-game check with a fallback (D5); the Stack and Stacks form (D6); "nothing here buys", only if Cliff says so (D4); its phase 3 (a setting to reopen on the last tab, a count on the tab), which is not taken up (D11).
  - *Carries forward:* the six open in-game checks of `docs/handoff/AUCTION-PLAN.md` §7, none of which has a recorded answer. They are in §8 with what each decides.

## 2. The problem, and what the research found

A player can post, cancel, search and scan from Vanguard's tabs, and every one of those is proven only in the headless harness. Buying leaves Vanguard's tabs, posting many items is a trip to the bags per item, and the sales Vanguard records have no window.

| Finding | Number or fact | Where |
|---|---|---|
| No auction smoke step has passed in game | 46 auction steps: 0 passes, 23 no result, 23 skipped at release | `docs/smoke-results.json`; steps 9.4, 9.4a, 9.4b, 14.9.5 |
| The first Post bug's root cause was never named | #271 and #298 say so; the one sign that Post works is a chat paste ("Auction created.") behind #920. The game prints that line when `AUCTION_HOUSE_AUCTION_CREATED` fires (its `Blizzard_AuctionHouseFrame.lua:433`), so the paste is also the one sign that the event reaches addons on Forever [inferred] | PR bodies |
| A refused post is counted as posted (confirmed in code) | `AH.Post` calls `posted()` as soon as the call returns without asking for a confirm, and `confirmPost` does the same after the confirm call; only `AH.Recheck` hears `AUCTION_HOUSE_AUCTION_CREATED`. A refusal is reported in chat (`AH.POST_ANSWERS`) but the count stands | `AuctionSell.lua:641-652`, `confirmPost`, `AuctionOwned.lua:150` |
| The form models stacks; the modern house has none (confirmed in code and the game's source; the effect is [in game]) | A commodity is one call for any quantity. An item post's third argument is how many auctions to make: the game's own item form passes its quantity box there and shows the multisell bar. The card sends the next stack's size there. An item's Quantity starts at 1 (`newSale`), so this bites only after a player types a larger one, and then it miscounts rather than loses gold | `postCall`, `AuctionSell.lua:590`; the game's `Blizzard_AuctionHouseItemSellFrame.lua:480-496` |
| Buying is about 7 clicks over two tabs | The listing clicked is dropped: `AH.OpenListing` passes only the item key to the game's Buy tab | `AuctionShop.lua` |
| The ledger has no window and no purchases | Up to 2000 records a house for 90 days; shown as four rows of one item and a session total | `AuctionLedger.lua:41` |
| Neutral houses are not handled (confirmed in code) | Prices and the ledger are keyed by realm, ruleset and faction (`ns.Home.Key`); nothing in the auction files knows which house is open. If Forever's neutral houses are separate markets [second-hand], a scan there is written into the faction house's prices. They age out: 7 days of values, 30 days for an unseen item | `AuctionPrices.lua:71` |
| The saved `ah` table is the largest by a factor of 20, and inside its budget | 1.9 MB of a 2.1 MB account file, against the addon's own 16 MB budget for that file (`/vg mem`'s estimate, smoke step 1.5 on 0.9.13). Bounded already: 6000 items a house, 12000 in all, 7 days of three values each. How close to the caps that measurement was is not recorded | `AuctionPrices.lua:26-30` |
| The game's frame is written to (confirmed in code) | `table.insert(w.Tabs, tab)` where the template has not done it, `w.tabsForDisplayMode[mode] = n`, `PanelTemplates_SetNumTabs` (sets `numTabs`); the file header says "Nothing else of the game's is touched" | `AuctionHelper.lua:334-387`, `:39` |
| The game's confirm box is closed by the addon | `StaticPopup_Hide("AUCTION_HOUSE_POST_WARNING")` a frame after it shows. The game shows that box with an overlay over the whole auction window (`ShowPostConfirmationDialog`), so Vanguard's Confirm could not be clicked under it | `AuctionSell.lua:550` |
| The stated policy is out of date | "it never posts, buys or cancels"; Vanguard has posted and cancelled, one click each, since October | `ONE-STOP-FEATURES.md:103` |
| Code health | 13 files, 6,570 lines, 330 tests at the 100 % floor; `AuctionShop.lua` 1284 and `AuctionSell.lua` 1052 lines; one `AH` table holds state, constants and behaviour; `AH.OnClosed` resets every file's state by hand; a search result is read into a row in four places | research 01, §4 |
| The harness is its own server | A test fires every answer; no refusal, latency, throttle count or multi-post unless a test writes it; `SetDisplayMode` is a seven-line stand-in; no Buy pages exist | `scripts/lib/wow-world.lua:2177-2535` |

What works and stays: the two tabs and their layout, the lists and their import, the search queue (one in flight, 60 a minute against the game's 100), the vendor floor, Confirm as a second click bound to the slot's item (#840), the cancel questions, Deals, Upgrades, alerts, the crafting panel, the tooltip lines and the price API.

The API is the same on both clients apart from Retail's self-found event and error value. The differences are in the market [second-hand, in game]: on Forever one house per region, ruleset and faction; neutral houses with a 15 % cut and a larger deposit; 2, 8 and 24 hour lengths; sale gold by mail after about an hour; prices in copper.

## 3. What "good" means here

Goals a test or a smoke step can hold:

1. **The card never lies.** "Posted" means the game said so (`AUCTION_HOUSE_AUCTION_CREATED`), not that a call was made. A refusal is shown on the card with the game's reason.
2. **One press, one action, shown before the press.** Every press that moves gold or goods shows the item, quantity, price and deposit or total on the control's own card first.
3. **Prices of two houses never mix.** Where a faction house and a neutral house are separate markets [second-hand], each has its own prices and cut.
4. **The core flows pass in game.** Post one item, post a commodity, cancel, search a list: each has a smoke step with a pass before a feature is built on it.
5. **Fewer presses for the common jobs.** Emptying the bags onto the house is one press per kind of item, on a button that does not move, and no trip to the bags. Buying a listing is two presses on the tab where it was found (if D4 allows).
6. **The saved file has a budget** (the 16 MB the addon already states) and a test that holds the `ah` table's share at its caps.
7. **CLAUDE.md binds every phase:** 10-line functions with a comment line, the 200 and 170 local caps, `L[]` strings, Theme-only colours, nothing protected in combat, secret-safe reads through `ns.PlainNumber`, no field stored on a game frame and no `SetScript` on one, a control for every action, text that fits a third longer, and no state shown by colour alone.

Non-goals: a second auction house inside the game's (the game's Buy, Sell and Auctions tabs stay and keep working); bids (buyout only, D4); sniping; per-item rule sets and groups; prices from outside the game.

**Hard limits no addon can cross** (research 02 §3). The generated docs flag seven auction calls as restricted without saying how; that the restriction is a hardware event is [wiki], and that it holds on Forever is [inferred] from identical docs and shared UI code:

- `PostItem`, `PostCommodity`, `PlaceBid`, `CancelAuction` and `StartCommoditiesPurchase` each need "keyboard/mouse input" in the same call chain [wiki]; the docs flag those five and the two `ConfirmPost` calls. A timer, an event handler or a coroutine cannot make them [inferred], and the wiki says the same of a `/run` line.
- Every auction message goes through one throttle: the game's own Post button is off while `IsThrottledMessageSystemReady()` is false (its `Blizzard_AuctionHouseSellFrame.lua:487`), and there is an event for a dropped message. Searches are capped at 100 a minute (the docs' own words).
- The whole-house scan is one per 15 minutes per account, and has disconnected clients on houses over about 80,000 auctions [wiki]. Forever's house size is unknown [in game].
- Nothing can be queried with the window closed, and the docs have no call for price history or another house's prices [inferred from their absence].

**Cliff's question: "are we allowed to click a button and mass post auctions according to available data?"** Not as one click for the whole bag. Precisely:

| One press can | One press cannot |
|---|---|
| Post one item, or N identical items in one call (the game's multisell: `PostItem` with a quantity of N makes N auctions over the next seconds, with progress events; the game's own Sell tab does it) [in game: T1] | Post two different items: each kind of item is its own call and its own press |
| Post any quantity of one commodity in one call (`PostCommodity`) | Be saved for later: the press ends when its handler returns, so no timer or event may post "on its behalf" |
| Start a pass: build the queue, send a price search, show the first offer (none of that is restricted) | Cover the game's confirm: when a post returns `needsConfirmation`, the confirm is a second press (the docs flag both `ConfirmPost` calls as restricted; the game's own confirm is a click) |
| Be a key press as well as a click [wiki: "keyboard/mouse input"; unproven for a frame's own key handler until trial T2] | Outrun the throttle: a press while a message is pending does nothing useful and may be dropped |

So the allowed version is the one Cliff described: one press starts the pass, Vanguard does all the looking up, and each yes is the one press the game requires. A bag of 30 kinds of item is 30 presses, plus one each time the game asks to confirm, against about three clicks and a bag trip per item today. The design is in §5.1.

What would make it automation, and is therefore not in the design: a press that is remembered and replayed, a held key that repeats, a post made on the game's confirm or ready event, and a retry after a refusal. Every restricted call in §5.1 sits inside the handler of the press that asked for it. This is the client's line as the API draws it; the game's written add-on policy was not re-read for this ADR, and nothing in it is known to allow more [not checked].

## 4. Directions

| Direction | What the player sees | Cost | Risk | Leaves out |
|---|---|---|---|---|
| **O1. Fix and polish only** | The same two tabs. Counts that are true, a neutral house handled, a saved file held to its budget, scroll bars, tooltips on list rows, a visible mark and button for filters and alerts, a one-off search box. | Small: phases A1 to A3 | Low. No new flow, so nothing new to get wrong. | Posting many items stays a bag trip each; buying stays 7 clicks; the ledger stays hidden. |
| **O2. Workbench** | Vanguard's tabs redone as a full house: its own search with categories, its own buy page, a posting bench with a bag view, a ledger tab; the game's tabs become the fallback. | Large: most of the 6,570 lines move, and the harness needs the game's Buy pages modelled first | High. It doubles the game's house again (Sell and Auctions already exist twice), changes a frozen look wholesale, and builds on flows with no in-game pass. | Nothing, which is the problem. |
| **O3. Flow-first (recommended)** | The same two tabs and layout. First the O1 fixes. Then flows laid over the cards that exist: the Posting run (Cliff's idea), a quantity-first post form, the ledger as a view on Posting, and, if Cliff allows, Buy on the listings table. | Medium: A1 to A3 as O1, then one phase per flow | Medium, taken one flow at a time behind a stop rule. Each flow reuses the Sell card's checks (vendor floor, confirm, throttle). | Category browsing, bids, per-item rules, a bag view on the tab. |
| **O4. Own window** | A Vanguard market window that opens beside the game's and can also open away from the house to show saved prices and the ledger. No tab is added to the game's frame. | Medium to large | Medium. Writes nothing into the game's frame, but brings back what AUCTION-TABS removed: two windows, one behind the other, and a hand-off across a gap. | The integration players already have. |

**Recommended: O3.** It puts every stability fix first, and a stop after A3 leaves exactly O1. It adds the two things with the largest saving in presses (the run, the buy) without a new tab or a new window, so the frozen layout stays recognisable. For one author with limited usage it also has the cheapest exit: every phase after A3 can be dropped without leaving anything half-built. O4's one real advantage, no write into the game's frame, is kept as the fallback of D5 if the game shows the tabs cause a block.

## 5. Decisions for Cliff

No auction item is marked [DECIDE] in any open plan. The nearest are `DESIGN-PRINCIPLES.md` §6 item 6 (section headers in lists such as the auction house's, which D8's ledger view will follow) and the open in-game checks of `AUCTION-PLAN.md` §7, which D5, D6, D7 and D9 lean on.

### D1. Which direction?

- **Options:** O1 fix and polish · O2 workbench · O3 flow-first · O4 own window
- **Recommended:** **O3.** Stability first, the biggest savings next, no new tab or window; stopping early leaves O1.
- **What it changes:** Sets the phase list in §6.

### D2. What shape is the post pass (Cliff's idea)?

- **Options:** (a) One offer at a time on the Sell card: Post, Skip, Stop, and "Not for sale" · (b) a review table of every sellable item with tick boxes and prices, then "Post next" once per ticked row · (c) no pass; a bag list on the tab to click from
- **Recommended:** **(a), named the Posting run.** It is the idea as Cliff put it, it reuses the card and every check on it, and the offer on screen is always the thing the press will post. (b) shows more at once but its prices are stale by the tenth row and it needs a second table in a full tab.
- **What it changes:** A **Posting run** button on the Sell card; one new file; the Not for sale list. Design in §5.1.

### D3. How are yes and no pressed?

- **Options:** (a) Mouse only: Post stays in one place, so a run is one click after another without moving the pointer · (b) Vanguard's own key handling on the tab while a run is on · (c) a temporary override binding that clicks the buttons · (d) entries in the game's Key Bindings window
- **Recommended:** **(a) for the first build of the run; keys as a follow-up (A5b) once the run has passed in game, by (b), with (c) only if trial T2 fails.** Changed in review. Keys save no presses over a button that does not move; they cost a harness change, a trial that needs a build, and a hazard: Enter is the chat key and Space is jump by default, so a player who reaches for chat with the pointer over the window would post. The facts are in §5.1 "Keys". Which keys is Cliff's call and should follow his answer to `DESIGN-PRINCIPLES.md` §6 item 11 (Enter in dialogs).
- **What it changes:** A5 ships without key handling. A5b adds it, out of combat only.

### D4. Does Vanguard buy?

- **Options:** (a) Keep "never buys"; only make the hand-off land on the item · (b) buyout from Vanguard's listings and Deals: one press to pick, one to confirm a shown total; commodities by quantity; no bids · (c) as (b) plus "Buy next" down a Restock list
- **Recommended:** **(b), as the last phase, after the run has passed in game. Cliff's call, and it can wait until then: it changes a stated policy and nothing before A7 depends on it.** The API treats a buyout exactly as it treats a post, which Vanguard already makes: `PlaceBid(auctionID, buyout)` is one press per auction; a commodity is `StartCommoditiesPurchase` (press), a quote, then `ConfirmCommoditiesPurchase` for any quantity (the docs do not restrict that call; Vanguard makes it a press anyway). The risk is gold, so it gets #840's rule: the confirm names item, quantity and total, and is refused if the listing or quote changed (the game's own dialog refuses a quote more than 5 % up).
- **What it changes:** Policy text becomes "Vanguard never acts without your press: one press, one action". `ONE-STOP-FEATURES.md:103`, the Shop header and the feature page change. Phase A7.

### D5. Do Vanguard's tabs stay in the game's tab row?

- **Options:** (a) Keep the two injected tabs, as a named exception held by a test · (b) Vanguard's own two tab buttons and pages laid over the window, nothing written into `Tabs`, `tabsForDisplayMode` or `numTabs` · (c) an own window (O4) · (d) no Vanguard tabs; panels inside the game's pages
- **Recommended:** **(a) now, (b) if trial T5 shows a block.** See "D5 in full" below.
- **What it changes:** A1 corrects the header and adds the test and the smoke step. No look change.

### D6. Stacks or quantity?

- **Options:** (a) Keep Quantity, Stack, Stacks, per-stack price, Skip · (b) quantity-first, read per item from `GetItemCommodityStatus`: a commodity is Quantity and a unit price, one press for all; an item is "how many" identical auctions, one press (multisell) · (c) wait for the in-game answer, then choose
- **Recommended:** **(b).** It asks the game about each item instead of assuming by client, so it is right whichever way dump 1 answers, and it removes five controls from a card with about twenty. The count of identical items comes from the game (`GetAvailablePostCount`), not from Vanguard comparing links.
- **What it changes:** Stack, Stacks, the per-stack toggle and Skip (a stack) leave the card where the status says so; `AH.STACK_PRESETS` goes if no item needs it. Phase A4.

### D7. Where do prices come from, and how big may the saved data be?

- **Options:** Source: (a) the full scan first, as today · (b) the searches the flows already make first, the scan as an extra where it is proven · (c) a category-by-category browse in place of the scan. Size: (x) leave the format and hold it with a test · (y) pack each item's days to reach a smaller budget, with a migration · (z) lower the caps
- **Recommended:** **(b) and (x).** Changed in review from (y). A run prices each item with a live search, so it needs no scan. The scan stays, but its row count and time on Forever are unknown, so it gets a row cap and the appendix's timing line before anything leans on it; (c) is the fallback if the scan proves unsafe. On size: the table is bounded by its caps and sits at 1.9 MB of a 16 MB budget, so a new encoding and a migration of every player's prices would buy little and is the plan's one data risk. Measure first: a fixture at the caps (12000 items, 7 days) serialised in a test against a stated share of the budget. Only if that fails is (y) or (z) worth a phase.
- **What it changes:** A2 is a test and a number, not a migration. Not for 1.0.

### D8. Does the ledger get a view, and does it show profit?

- **Options:** (a) Leave it · (b) a Ledger view on Posting, toggled with Your auctions: sales, expiries and cancels by day and by item, totals after the house's cut · (c) as (b) plus purchases and deposits, and a Profit column only where both sides are known · (d) a window that also opens away from the house
- **Recommended:** **(b), then (c)'s purchases.** The data is already saved and unread. The purchase events (`AUCTION_HOUSE_PURCHASE_COMPLETED`, `COMMODITY_PURCHASED`) carry an auction or an item and a quantity but no price, so a purchase's gold is read from the buyer's invoice in the mail, as a sale's is today [in game: dump 9]; that works whoever pressed Buy, so (c) does not wait on D4. No cost basis is guessed for farmed or crafted goods.
- **What it changes:** Phase A6. The view's headers follow DESIGN-PRINCIPLES §6 item 6.

### D9. What happens at a neutral house?

- **Options:** (a) Do nothing · (b) tell the house by its auctioneer and keep a neutral house's prices and ledger under its own key, with its own cut · (c) at a house Vanguard cannot identify, record nothing and say so
- **Recommended:** **(b), with (c) as its fail-safe, in 1.1.** No auction function names the open house, so the sign must be the auctioneer or the place (dump 6 in §8). Until the sign is proven, (c) alone is the safe half. Prices already mixed cannot be told apart; they are left to age out, with no migration.
- **What it changes:** `ns.Home` gains a house key (not `H.NeutralKey`, which is the home of a character with no faction); `AP.House` and `AL.Book` use it; the scan card says which house it priced.

### D10. Which fixes go into 1.0?

- **Options:** (a) None; everything in 1.1 · (b) the truth fixes only (comments and one feature-page sentence) · (c) (b) plus each logic fix whose in-game answer arrives before Friday
- **Recommended:** **(b).** Changed in review from (c). See "D10 in full" below. A change to the post or price path three days before the cut, with no auction step passed in game, is a larger risk than any bug it fixes: none of the three loses gold, and each waits safely for a 1.0.1.
- **What it changes:** One comments-and-docs PR before 1.0. The logic fixes are A1.

### D11. Any new setting?

- **Options:** (a) None · (b) a switch for the run's keys · (c) per-item posting rules (floor, ceiling, quantity)
- **Recommended:** **(a).** The run uses the settings there are (Undercut by, Auction length, Never post under vendor price). The Not for sale list is data with its own control, not a setting. Nobody asked for (b) or (c).
- **What it changes:** Nothing on the options page. `/vg ah prices clear` gains the button it lacks (A3).

### D12. Who confirms a post the game questions?

- **Options:** (a) Keep closing it; Vanguard's Confirm is the one confirmation · (b) leave it up and drop Vanguard's Confirm
- **Recommended:** **(a).** The box's Accept confirms only what the game's own Sell tab holds (nothing, as a rule), never Vanguard's post, and the box comes with an overlay that covers the window, Vanguard's Confirm included. Closing it is a call (`StaticPopup_Hide`), not a field write, but the game's hide code then runs from addon code, and whether that taints the shared popup for a later protected use is [inferred] unknown: T5 looks for it. The game's "post failed" box (`AUCTION_HOUSE_POST_ERROR`) has the same overlay and is left for the player's OK. Trial T3 says how often it fires and T4 that a post after an unsent confirm still goes.
- **What it changes:** Nothing now; step 14.9.5a's open check is answered.

**D5 in full: the tabs weighed against the taint rules.** The rule is "never store a field on a frame the game made". The tab injection does three things the rule's letter covers: it adds an entry to the game's `Tabs` table, a key to its `tabsForDisplayMode` table, and, through the game's own `PanelTemplates_SetNumTabs`, the field `numTabs` on the frame. A click on a Vanguard tab also makes the game's `SetDisplayMode` store Vanguard's table as the window's `displayMode` and its tab number as `selectedTab`. The harness does not see any of it, because it watches direct field writes and `SetScript`, not writes into a frame's sub-tables or through a game function. What is at stake [inferred]: the auction calls are press-restricted, not protected, and addon code calling them is the designed path, so tainted values in the tab row should not stop the game's own Post or Buy. The exposure is a protected action that reads those values in a fight, such as the window being closed or opened by the game's panel code. Nobody has observed either outcome, and #271's question (does the game's own Post work after a Vanguard tab was open) was never answered. Against that: (b) changes a frozen look, needs an opaque page over the game's still-shown page and a way to un-select the game's tab without writing to it, and swaps a pattern in wide use for one with no use at all. So: keep (a), make it an exception Cliff signs rather than an accident (the header says what is written; a test in `auction.test.mjs` compares the window's own keys and its two tables before and after `AH.Build` and allows exactly those three, so a fourth fails), and let trial T5 decide. That is a plain test, not a change to `wow-taint.lua`, which would need the costliest model for the same guard (changed in review). One blocked action naming Vanguard in T5 moves D5 to (b) ahead of every feature phase.

**D10 in full: the candidates for 1.0.** None changes the look.

| Fix | Why it could qualify | Needs first | Recommended |
|---|---|---|---|
| The header of `AuctionHelper.lua` and the three "holds the panel" headers say what the code does | Comments only | Nothing | 1.0 |
| The feature page says prices seen at a neutral house are kept with the faction's until 1.1 | Docs only; an honest limit | Nothing | 1.0 |
| A neutral house records no prices and no ledger cut (D9 c) | Stops two markets mixing in saved data | Dump 6 shows a reliable sign for a neutral house | 1.0.1 or 1.1. Mixed prices age out in 30 days, so nothing is inherited for long |
| A post counts only when the game says it was created | The card states something false today | Trial T1 shows the event fires for an item, a commodity and a multi-post | 1.0.1 or 1.1 |
| The quantity sent for a non-commodity item | If Forever's stackables are items, a typed Quantity is sent as "how many auctions" [in game] | Dump 1 | 1.0.1 or 1.1, and only if dump 1 answers "item" |
| The tabs | A look change if D5 moves to (b) | T5 | 1.1 |

Whatever is chosen, the in-game pass of steps 9.4, 9.4a, 9.4b and 14.9.5 before the cut costs no code and is the single most useful thing for 1.0.

### 5.1 The Posting run (D2 in full)

**What the player sees.** On the Posting tab, with the Sell card empty, a **Posting run** button. One press: Vanguard lists what in the bags can be sold, and puts the first on the Sell card exactly as a bag click would, with its price lines filled. The buttons under it are the card's three, in the same places: **Post**, **Skip** and **Stop** (Post at the right, Stop alone at the left, by DESIGN-PRINCIPLES 1.10). A smaller **Not for sale** control under them moves on and never offers that item again. A line says "Item 4 of 17 · 2 listed · 1 skipped". Up now, on the right, shows the listings the price came from. Post lists it and the next item arrives; Skip moves on; Stop ends the run. At the end the card says "Run done: 9 listed, 4 skipped, 2 not for sale". The run is the Sell card fed by a queue: it adds no second form, and every check on the card (the vendor floor, the deposit, the throttle, Confirm) applies unchanged. Every line is an `L[]` string filled by `ns.Format`, the three buttons keep the room the text-fit test already holds them to, and each state has a word or a glyph as well as a colour.

**What counts as sellable.** A bag slot from the backpack to the reagent bag (`AH.LAST_BAG`, #371) whose item passes the game's own test `C_AuctionHouse.IsSellItemValid` (which is expected to rule out bound, quest and conjured items [in game]), is not locked, is not grey quality, and is not on the Not for sale list. An item on Keep stocked is offered only for the count above what is kept, so a run does not offer the player's own potions and reagents every time. Slots are grouped into offers: every stack of one commodity is one offer for the whole count (`GetAvailablePostCount`); identical items are one offer for as many as the game says can go up together (`GetAvailablePostCount`), posted as one multisell. An item whose commodity status is still Unknown goes to the back of the queue until the game has loaded it. Gear that Upgrades judges better than what the player wears is offered with a line saying so. Order: items with a stored price first, the largest total first, so that a run stopped early has listed what mattered; items with no stored price last.

**Where the price and quantity come from.** One sell search per offer, sent as the offer appears, through the queue that exists (one in flight). The first build does not search ahead for the next offer: a search makes the throttle busy and would turn Post off under the pointer. If the wait between offers is felt in game, searching ahead is a later, measured change.

| Source, in order | Used when | The card says |
|---|---|---|
| Cheapest listing now that is not the player's, less the Undercut by rule (the player's own cheapest is matched, never undercut) | The search answered with listings | "Cheapest now" as today |
| Market value from the last scan of this house, else its 7-day low | The search answered with none up | The value and its age ("market, 2 days ago") |
| The player's last sale of the item, from the ledger | No listing and no scan price | "You last sold it for …" and when |
| None | No listing, no scan price, no sale; or the search gave no answer in `AH.FALLBACK` seconds and nothing is stored | "No price known". The price box is empty and has the cursor; Post is off until a price is typed; Skip is the natural answer |

A price under the vendor's is never suggested while "Never post under vendor price" is on: Post is off and the line says the vendor pays more, as today. A live price far under the stored market value (Deals' own test, under 70 % with two days of data) is flagged with a glyph and a word, and Post stays the player's choice. The quantity is everything in the offer; the length is the remembered one; the deposit is the game's (`CalculateItemDeposit`, `CalculateCommodityDeposit`), never worked out by hand. Every number passes `ns.PlainNumber` before arithmetic.

**One post, start to finish.** A small state machine, shared with the ordinary card (phase A1), replaces "count it when the call returns":

1. *Offered.* Post is on once the item is painted, the checks pass and a short dwell has run (a named constant), so a double click or a held key cannot accept an item the player has not seen.
2. *Sent.* The press calls `PostItem` or `PostCommodity` once. Post and Skip go off.
3. *Confirm.* If the call returned `needsConfirmation`, the button reads **Confirm** and waits for a second press, which is sent only while the slot still holds the same item (#840). Skip here abandons the post.
4. *Listed.* `AUCTION_HOUSE_AUCTION_CREATED` (for a multisell, `AUCTION_MULTISELL_UPDATE` reaching its total) counts the offer and brings the next. Only this counts. While a multisell runs, no search is sent (the game is using the throttle), and Stop, Skip or a hidden page calls `C_AuctionHouse.CancelSell()`, as the game's own form does, and counts what the last update reported.
5. *Refused.* `AUCTION_HOUSE_POST_ERROR`, `AUCTION_HOUSE_SHOW_ERROR`, `AUCTION_MULTISELL_FAILURE` or a dropped message: the card shows the game's reason, nothing is counted, and the same offer stays with Post and Skip on. Nothing is sent again without a new press. The game's own "post failed" box may sit over the window until the player presses its OK; the run does not close it.
6. *No answer* within `AH.POST_ANSWER_TIME`: the bags are read. If the units left them, it is counted as listed; if not, the offer stays and the line says the game did not answer.

**Throttle.** Post is off, with "Waiting for the auction house…", while `IsThrottledMessageSystemReady()` is false, and comes back on `AUCTION_HOUSE_THROTTLED_SYSTEM_READY`. A press is never remembered and replayed: the game would refuse it, and it would post something the player is no longer looking at.

**Keys (D3; not in the first build).** What was read, for when A5b is built. A restricted call needs "keyboard/mouse input" [wiki]; nothing read says whether a frame's own `OnKeyDown` handler carries it for `PostItem`, and the repo has no proof (the table's Enter today only opens a listing), so T2 decides. A frame with the keyboard on takes every key; the game's bindings, movement included, are handled below every frame, so a frame that does not pass a key on blocks it [wiki]. The listings table's pattern is the right one: keyboard on only while the pointer is over it, and `SetPropagateKeyboardInput` set per key inside the handler so that only the used keys stop. `SetPropagateKeyboardInput` may not be called in a fight (restricted since 10.1.5 [wiki]; flagged in the docs), so the keyboard is switched off in the `PLAYER_REGEN_DISABLED` handler and taken back through `ns.AfterCombat`, as `AuctionTable.lua` does. `EnableKeyboard` carries the docs' protected flag as `Show` and `Hide` do, which bites only on a protected frame; the run's frame is Vanguard's own and unprotected, and holds no game frame's field or script, so there is no taint path [inferred]. No key acts while an edit box has the typing; Enter in the price box commits the price and never posts. If T2 fails, the fallback is `SetOverrideBindingClick` from a frame Vanguard owns to the named buttons, set when the run starts and cleared (`ClearOverrideBindings`) when it ends or a fight starts, both out of combat, as `ActionBars.lua` and `ClickCast.lua` already do. A Key Bindings entry would add a new kind of file and a saved key for a control that is on screen only during a run. Secure action buttons are for protected actions (casting, targeting) and are not needed. Vanguard offers no macro for this: whether a macro's `/click` on the Post button carries the press is unproven and not needed [the wiki says only that the call cannot be made directly from a script]. Not for sale and Stop stay mouse only, since both throw something away.

**When things change under it.**

| Event | What the run does |
|---|---|
| The house closes | The run ends. A post that was sent and not answered is settled from Your auctions at the next visit; a multisell cut short counts what its last update reported [in game: whether the rest still goes up]. Nothing of the queue is saved; the Not for sale list is. One chat line gives the totals. |
| A fight starts | The run pauses: Post is off with the reason (and, once A5b exists, the keyboard is released as the table does). It resumes through `ns.OutOfCombat`. Posting is not protected by the API, so this is a choice for safety, not a limit; trial T7 says whether the house stays open in a fight at all. |
| The bags change (`BAG_UPDATE_DELAYED`) | The offer on the card is checked first: if its item left its slot, the offer is dropped with a line saying so; if its count changed, the quantity follows and Post goes off for the dwell. Then the rest of the queue is rebuilt: new items join the end, vanished ones leave. The card never swaps to a different item under the pointer. |
| The player types a price or quantity | The run waits; the typed values are what Post sends, as on the card today. |
| The player clicks a bag item or a tab | A bag click ends the run and takes that item, as today. Another tab pauses the run (a multisell in flight is cancelled, as the game's own form does when hidden); Posting shows it again. |

**The Not for sale list.** Items the player never wants offered, per account (named so as not to be mistaken for Keep stocked). It shows as a count beside the Posting run button; a click lists them with a Remove on each row. It is the one new saved table (item IDs only), new and empty by default, so it needs no migration.

**Both clients.** The run is the same code on Retail. What differs is read, never assumed: whole-silver prices where `SupportsCopperValues()` is false (the 1c undercut becomes 1s, as the card does today), the three lengths from the game's strings, and Retail's self-found event, which must not be registered on Forever. One run on Retail is in A5's smoke list.

## 6. Phases

One PR per phase on `work/auction-<n>`, Sonnet at medium effort throughout (no phase changes `wow-taint.lua` or a secure path). Each ends with `npm run quality` and `npm run coverage` on the branch with `main` brought in; the 100 % floor means every new line of a state machine has a test that reaches it, which is most of each phase's cost. Each PR lists where its controls are and its "needs in-game check" list. A0 comes first because four decisions wait on it.

| Phase | Scope | Files (rough) | Harness and tests | Smoke steps to add |
|---|---|---|---|---|
| **A0 answers** (no code) | The dumps and trials of §8; the pass of 9.4, 9.4a, 9.4b, 14.9.5. The dumps move nothing and may be runnable the way step 1.5 was on 2026-12-07; the trials post and buy, and are Cliff's. | `docs/smoke-results.json` | None | None |
| **A1 post truth** | The post state machine of §5.1 for the ordinary card (listed only on the game's word; refusals on the card); the item quantity fix (D6's safe half); the headers corrected and the tab exception held by a test (D5). | New `Modules/AuctionPost.lua` (TOC line); `AuctionSell.lua`, `AuctionOwned.lua`, `AuctionHelper.lua` | **Gap to close first:** a post model in `wow-world.lua` written from T1's trace, not from the code (an item quantity makes that many auctions with the multisell events; refusals, a dropped message and throttle readiness as world state, not a line each test writes). Tests: refused, dropped, unanswered and confirmed posts end to end in `auctionpost.test.mjs`; the tab-writes test. | A refused post (no gold for the deposit) shows its reason and is not counted; the game's own Post and Buyout work after a Vanguard tab was open |
| **A1b neutral house** | D9: the house key or its fail-safe; the scan card says which house it priced. | `Core/Home.lua`, `AuctionPrices.lua`, `AuctionLedger.lua` | A neutral auctioneer on `openAuctionHouse`, shaped by dump 6; tests for both houses and for an unknown one | Prices at a neutral house |
| **A2 saved data** | The size test (D7 x). No format change unless it fails. | `scripts/tests/auction.test.mjs` | A fixture at the caps (12000 items, 7 days) serialised against a stated share of the 16 MB budget | The account file's size after a scan (step 1.5 again) |
| **A3 polish** | What players trip on, with no new flow: a scroll bar and row count on every auction table; item tooltips on list rows; a visible mark and a row button for Filters and alerts (right-click stays); a one-off search box on Lists; a button for `/vg ah prices clear`; scan data shows its age; the feature page's one long paragraph split by flow. | `AuctionTable.lua`, `AuctionShop.lua`, `Core/OptionsTown.lua`, `docs/features/auction-house.md`, `docs/THEME.md` if a primitive is new | Text fit at a third longer for each new control; `auctionshop.test.mjs` for the search box and the row button | The scroll bar; the search box; the alert mark |
| **A4 quantity-first form** | D6 (b): the form by commodity status; one press posts a whole commodity or N identical items; progress from the multisell events. | `AuctionSell.lua` (splitting the form from the card as it goes, the split #271 deferred; a close-time reset each file registers, in place of `AH.OnClosed` knowing them all), `AuctionPost.lua` | The post model from A1; tests for a commodity lot, a multisell with a failure part-way and one cancelled, an Unknown status that resolves | Post 40 of a stackable in one press; post three identical items in one press |
| **A5 Posting run** | §5.1 by mouse: the queue, the offer, Post, Skip, Stop, Not for sale and its list. | New `Modules/AuctionRun.lua` (TOC line); `AuctionSell.lua` (the button, the control and the line) | Tests: one per row of "when things change under it"; a run of mixed items end to end; no post without a click; no post in a fight; no search during a multisell; text fit of the new control and line a third longer | A run of ten kinds of item on Forever; one run on Retail; close the house mid-run; move an item mid-run |
| **A5b keys** (only after A5 passes in game) | D3 (b): the keys Cliff picks, by the table's pattern. | `AuctionRun.lua`, `AuctionTable.lua` (key handling shared) | **Gap to close first:** the harness's restricted-call log learns key presses (today it knows only whether a click was running). Tests: a key posts once; no key in a fight or while a box has the typing | T2; a run by keys; chat still opens with the pointer off the card |
| **A6 ledger view** | D8 (b), then purchases from the buyer's invoice and the invoice's deposit and cut. | `AuctionLedger.lua`, new `Modules/AuctionBook.lua` (the view), `AuctionOwned.lua` (the toggle) | A buyer's invoice in the harness inbox; tests for day and item totals, a neutral house's cut, a sale seen at the house and again in the mail counted once | The view after a sale's mail arrives; a purchase from the game's Buy tab appears |
| **A7 buying** (only if D4 is b or c) | Buy on a listing row and on Deals: pick, then confirm a shown total; commodities by quantity with the quote; the results refresh after each buy. | New `Modules/AuctionBuy.lua` (TOC line); `AuctionShop.lua`, `AuctionDeals.lua`, `AuctionRestock.lua`; `ONE-STOP-FEATURES.md`, the feature page | **Gap to close first:** a purchase model (a listing gone at the press, a quote that moved, the throttle). Tests: no purchase without two presses; a changed listing or quote refuses; never a bid | Buy one item; buy 20 of a commodity; a listing sold before the confirm |

**Stop rules.** After A1: if the core steps do not pass in game, or T5 shows a blocked action, nothing later starts; D5 (b) or the post path is fixed first. After A3: stopping here is O1, complete. After A5: Cliff does one run of ten items; if it is not plainly quicker and clearer than the card with a bag open, the run comes out in one revert and A6 is unaffected. A5b and A7 start only after A5 has passed in game; A7 reuses the same press-then-wait machine with gold at stake.

**Order.** A1b, A2 and A3 depend on nothing but A1. A4 needs dump 1. A5 needs A4 (Skip must mean "this item", not "this stack"). A5b needs T2, which needs A5's build. A6 needs A1b's house key. One branch at a time touches `AuctionSell.lua`, so the phases run one after another, not in parallel.

## 7. Risks, and what this does not do

- **Everything here rests on flows with no in-game pass.** A0 is the mitigation; if it is skipped, A1 fixes code whose real behaviour is unknown.
- **A wait for the game's word can stall.** If `AUCTION_HOUSE_AUCTION_CREATED` does not fire as the docs say on Forever, the state machine would hold a post that went through. Step 6 (read the bags after the wait) is there for that, and T1 settles it before A1 merges.
- **The scan on a region-sized house** may be slow, huge or unsafe. D7 stops leaning on it; the row cap and the timing line in §8 bound it. Deals, Upgrades and tooltip prices stay as good as the scans a player can make.
- **Neutral detection may have no clean sign.** Then D9 falls to (c): Vanguard records nothing at a house it cannot name, and says so.
- **Buying puts gold behind a press.** It is the last phase, behind its own decision, two presses always, with the total on the button's card.
- **The tab exception stays an exception.** If Cliff prefers the rule without one, D5 (b) is a look change and waits for 1.1.
- **The harness model is written by the same hands as the code.** A post model that agrees with the state machine proves little. A1's model is written from T1's trace first; where T1 has not been run, the phase says so in its PR and the count fix stays behind the bag check of step 6.
- **A run offers things a player means to keep.** Keep stocked and Not for sale are the guards; the first run on a full bag will still ask many questions once.
- **The run can only be as right as its price.** A thin market gives a bad "cheapest now". The flag for a price far under market and the vendor floor are guards, not guarantees; the price is on the card before every press.

What it does not do: post, buy or cancel without a press, ever; bids; category browsing; per-item or per-group rules; a bag view on the tab; one-press relisting across the mailbox trip (the item is in the mail between the cancel and the post); alerts with the house closed beyond saved data; prices from another house or from outside the game; any new setting; any new sound or fade (none is planned; one added later is listed in `docs/THEME.md` and follows Reduce motion and Interface sounds); any change to the 1.0 look.

## 8. Appendix: what to run in game

Forever first; Retail only where noted. A `/dump` line posts, buys and cancels nothing. Lines need the auction window open.

| # | Paste or do | Its answer decides |
|---|---|---|
| 1 | Cloth, ore or herbs in the backpack's first slot, a piece of gear in the second: `/dump C_AuctionHouse.GetItemCommodityStatus(ItemLocation:CreateFromBagAndSlot(0, 1)), C_AuctionHouse.GetItemCommodityStatus(ItemLocation:CreateFromBagAndSlot(0, 2))` (1 is item, 2 is commodity) | D6; whether the quantity fix is a 1.0 item (D10) |
| 2 | `/dump C_AuctionHouse.GetAvailablePostCount(ItemLocation:CreateFromBagAndSlot(0, 1))` | The run's quantity for an offer |
| 3 | `/dump C_AuctionHouse.SupportsCopperValues(), C_AuctionHouse.ShouldAutoPopulatePrice()` (both clients) | Undercut steps and the vendor floor's rounding |
| 4 | `/dump C_AuctionHouse.IsThrottledMessageSystemReady()` | That the throttle read exists as the docs say |
| 5 | `/dump AUCTION_DURATION_ONE, AUCTION_DURATION_TWO, AUCTION_DURATION_THREE` | The length labels (2, 8, 24 hours on Forever) |
| 6 | At a faction house, then at a neutral one: `/dump UnitFactionGroup("npc"), UnitGUID("npc"), C_Map.GetBestMapForUnit("player")` | D9: the sign that tells a neutral house; whether its fail-safe can go into 1.0 |
| 7 | At both houses, gear in the second slot: `/dump C_AuctionHouse.CalculateItemDeposit(ItemLocation:CreateFromBagAndSlot(0, 2), 1, 1), C_AuctionHouse.CalculateItemDeposit(ItemLocation:CreateFromBagAndSlot(0, 2), 3, 1)` | That the deposit differs by house and is read, not computed |
| 8 | Before pressing Vanguard's Scan: `/run local t,n=GetTime(),0 local f=CreateFrame("Frame") f:RegisterEvent("REPLICATE_ITEM_LIST_UPDATE") f:SetScript("OnEvent",function() n=n+1 if n==1 or n%500==0 then print("replicate",n,GetTime()-t,C_AuctionHouse.GetNumReplicateItems()) end end)` and afterwards `/dump C_AuctionHouse.GetNumReplicateItems()` | D7: the scan's row cap, and whether the browse fallback is needed |
| 9 | At a mailbox with an "Auction successful" mail first: `/dump GetInboxInvoiceInfo(1)` (faction house and neutral) | D8: the deposit and cut the ledger can record. With an "Auction won" mail: the price a purchase is recorded at |
| 10 | After the game's Auctions tab lists: `/dump C_AuctionHouse.GetNumOwnedAuctions(), C_AuctionHouse.GetOwnedAuctionInfo(1)` | That a post left unanswered can be settled from Your auctions |

One-press trials, each on a cheap item, with `/etrace` open and `/vg errors` run afterwards:

| # | Do | Its answer decides |
|---|---|---|
| T1 | From Posting, post one item, one commodity, and three identical items. Note whether `AUCTION_HOUSE_AUCTION_CREATED` fires once per auction, the `AUCTION_MULTISELL_*` lines, and the order of the `AUCTION_HOUSE_THROTTLED_*` lines. | A1's state machine and its harness model; whether the count fix can go into 1.0 |
| T2 | Needs A5b's branch (nothing today posts from a key): with a run's offer showing, press the key. Does the auction appear, and does `/vg errors` stay empty? With the pointer off the card, do chat and jump still answer? | D3: own key handling, or the override binding |
| T3 | Post at a normal price, then at ten times the cheapest. Does the game ask to confirm either? | D12: how often Confirm appears in a run |
| T4 | Trigger a confirm, do not confirm, change the price, press Post again. | Step 14.9.5a's open check |
| T5 | Open Lists, then Posting, then use the game's own Sell tab to post and its Buy tab to buy out one item. Then start a fight nearby with the window open, switch tabs, and close it. After Vanguard has closed a confirm box (T3), do the game's other question boxes still work (cancel an auction from the game's tab, delete a grey item)? Any "action blocked" naming Vanguard? | D5: keep the tabs, or move to (b); D12 |
| T6 | Post one item with copper in its price. | Copper on Forever; the undercut by 1c rule |
| T7 | Open the house while in a fight, or get into one with it open. Does the window stay? Do the tabs and Post still answer? | The run's pause rule |
| T8 | Scan on one character, log to another on the account, press Scan. | That the 15-minute rule follows the account on Forever |

## 9. Review (2026-12-08)

An adversarial pass over the draft against `Modules/Auction*.lua`, the harness, the game's generated docs and auction UI source (Forever `1.60.1`, Retail `12.1.7`) and the wiki. Still nothing checked in a game client.

| # | Severity | Finding | Change |
|---|---|---|---|
| 1 | High | Enter and Space were to post and skip while the pointer is over the window. Enter is the default chat key, Space is jump, and a frame that keeps a key blocks its binding [wiki]: reaching for chat would post an item. | D3 now recommends mouse only for the first build, keys as A5b after an in-game pass, the keys Cliff's choice. |
| 2 | High | Purchases were to be recorded from the purchase events. Their payloads carry no price (docs). | D8 and A6 read the buyer's invoice instead; dump 9 gained the check. |
| 3 | High | D7 recommended packing the price table and migrating every player's data to a 1 MB budget. The table is bounded by its caps and is 1.9 MB of the addon's own 16 MB budget. | D7 is now (x): a size test at the caps; no format change or migration unless it fails. A2 shrank to that test. |
| 4 | High | D10 recommended logic fixes for 1.0 if answers arrived by Friday. None of the three bugs loses gold, mixed prices age out, and no auction step has passed in game. | D10 is now (b): comments and one feature-page sentence for 1.0; logic in 1.0.1 or 1.1. |
| 5 | Medium | Multisell was treated as one answer. It runs over seconds, uses the throttle, and the game's own form cancels it when hidden. | §5.1 holds searches during one, cancels on Stop, Skip, tab change and close, and counts from the last update. Tests added to A4 and A5. |
| 6 | Medium | Searching ahead for the next offer would make the throttle busy and turn Post off under the pointer. | Left out of the first build. |
| 7 | Medium | The run would offer consumables and reagents a player keeps, every time. "Keep" also read as Keep stocked. | Keep stocked counts are honoured; the list is named Not for sale. |
| 8 | Medium | Four buttons in a 300-wide card a third longer would not fit; the order ignored DESIGN-PRINCIPLES 1.10. | The card's three buttons stay; Not for sale is a smaller control under them. |
| 9 | Medium | "A macro's `/click` is refused" was stated as fact. The wiki says only that the call cannot be made directly from a script. | Reworded as unproven and not needed. |
| 10 | Medium | D12 called closing the game's confirm box "a call, not a write". The game's hide code then runs from addon code; taint of the shared popup is possible [inferred]. The reason to close it (an overlay over the whole window) was missing. | D12 keeps (a) with both facts; T5 gained the check. |
| 11 | Medium | A1 held five jobs, a harness-rule change needing the costliest model, and a refactor. | Split into A1 and A1b; the tab exception is a plain test; the close-time registry moved to A4, where the file is split anyway. |
| 12 | Low | Web and wiki facts stood unmarked in "Hard limits" and goal 3 (hardware event, scan limits, neutral houses as separate markets). | Marked [wiki], [second-hand] or [inferred]. |
| 13 | Low | The quantity bug read as worse than it is: an item's Quantity starts at 1, so it needs a typed quantity and then miscounts. | Finding and D10 row reworded. |
| 14 | Low | Missing: localisation and text fit of the run's lines, colour-only state, Retail differences, the fate of already-mixed prices, the new table's migration, the harness written by the code's author. | One sentence each in §3, §5.1, D9 and §7. |

Confirmed as written: a refused post is counted (`AuctionSell.lua:641-652`); `PostItem`'s quantity is the stack size (`postCall`); the three writes into the game's frame (`AuctionHelper.lua:334-387`); no neutral-house handling; the 1.9 MB figure; every file and line cited in §2. No other addon, product or author is named anywhere in this file.

Not settled by reading, and still open: whether a frame's key handler satisfies the restricted calls (T2); whether a multisell finishes after the house closes; whether `IsSellItemValid` rules out everything a player cannot sell; whether Forever's neutral houses are separate markets.
