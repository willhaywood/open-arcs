# Arcs Digital — Remaining Work

The single backlog. Per-doc status sections (docs/14 phases, docs/13's card table) stay where they
are; this is the list of what is *not* done, why it matters, and what it costs.

Ordered by "would a player notice, and would they be right to complain".

---

## 1. Rearranging resources when they land — **done**

Both clauses of *"when you take or are given a resource you may rearrange any resources in your
resource slots, but you must discard resources you cannot hold"* are now implemented, as one step
(`offerArrange` in `rules/standard-actions.ts`) behind one screen (`SlotBoard`). See docs/07
§ Overflow and docs/10 § Decisions get screens.

Kept here because two findings from it are worth not losing:

- **The slots are not interchangeable**, and the old code's justification for skipping the
  rearrange said they were. `CITY_SLOT_KEYS` is `[3, 1, 1, 2, 1, 3]` and `offerRaid` enumerates one
  option **per occupied slot at that slot's price** — so where a token sits decides how cheaply a
  rival can steal it, and arrival order was making that decision for the player.
- **1a. Capacity can shrink**, which docs/07 used to deny. Ruthless (leader10) sends a destroyed
  building home to its owner's reserve, raising cities-in-reserve and lowering `slotCapacity`. A
  token in a now-unusable slot is stranded — invisible to `slotsOf`, so uncountable, unspendable
  and unraidable. `strandedTokens` makes the row illegal until it is settled.

Since closed:

- ~~**Rearranging outside a gain.**~~ **Not a rule, and closed in PR #185.** This entry had it the
  wrong way round. The rulebook (p17) allows rearranging on a gain and when a city covers a slot,
  and at no other time, and the Prelude offered it every turn. Opening the board after every gain
  had been tried and reverted, because it came between a tax and every trait that hangs off taxing.
  It now opens before the *next* step instead, from the dispatcher (docs/07, "When the board
  opens").
- **Trophy return at cleanup — done** (section 4). It was also the other way capacity shrinks. The
  next gain used to settle the row; from PR #185 the city's owner is asked at once.

## 2. Screens

The house rule is already written down in docs/10: *decisions get screens, not buttons*. Six
surfaces exist; the rest of the game's decisions are still rendered as a list of labelled buttons
in `ActionPanel`, including several where the label cannot carry the decision at all.

**The decisions do not need one screen each.** They fall into six shapes, four of which are
already built and generalise:

| # | Surface | Status | Shape |
| --- | --- | --- | --- |
| ~~S1~~ | `CardShelf` | **done** | pick a card, with its text readable |
| ~~S2~~ | `PreludeScreen` | **done** for the Prelude | pick a resource token |
| S3 | Map targeting | extend existing click-the-map | pick a system or a piece |
| ~~S4~~ | `DiceTray` | **done** | pick which dice to reroll |
| ~~S5~~ | `SlotBoard` | **done** | arrange tokens across your slots |
| S6 | Confirm strip | new, small | a genuine yes/no |

### ~~S1~~ — `CardShelf`: the court-card decisions — **built**

`CardShelf` is `RaidModal`'s shape generalised to the court: a shelf of cards at readable size, a
magnifier opening `CardZoom`, and the irreversible act on the card itself. Agent counts come from
`readSlot` in `court-slot.ts`, extracted from `CourtPanel` so the rail and the shelf cannot
disagree — the ring marks a **strict** majority, which is the whole question of whether a card can
be secured, and a tie rings nobody.

**The group was smaller than this entry claimed.** Only four of the nine listed decisions share the
`{ faction, slot, then }` payload a card shelf is built on. Sorting them out was most of the work:

| Decision | Action | Outcome |
| --- | --- | --- |
| Influence | `action/influence` | **drawn** — the most-used court decision in the game |
| Influential's second influence | `action/influence` + `again` | **drawn**, free: same action, same payload |
| Secure | `action/secure` | **drawn**, with the agent counts the decision turns on |
| Ransack after a razed city | `action/ransack` | **drawn** — battle's and Ruthless's, same action |
| Bold — influence any number | `leaders/bold` | **free**: only the door. See below |
| Beloved — influence after defending | `leaders/beloved` | not a card decision — carries no card at all. **S6** |
| Galactic Bards | `turn/bards-declare` | picks an *ambition*, not a card. Belongs with the ambition track |
| Generous — give a Guild card away | `leaders/generous-give` | card **and** recipient — a matrix, not a shelf |
| Populist Demands — declare | vox | already on the ambitions surface |

**Bold needed no code.** `leaders/bold` is only the door; the picks behind it are ordinary
`action/influence` actions carrying `then: leaders/bold`, which the shelf draws like any other
influence while the engine re-offers. The "multi-select variant" this entry anticipated is just the
shelf staying open.

#### The lesson worth keeping

A first cut drew only the card picks — and `offerInfluence` and `offerSecure` wrap their options in
`withAlts`, which appends `action/guild-alt`. The shelf is claimed ahead of the tray, so those
alternatives were **offered by the engine and rendered by nobody**: the fourth instance of the bug
`surfaces.ts` exists to prevent, introduced by the very change that was meant to retire the button
lists. `turn/pips` and `leaders/after-declare` were being dropped the same way.

`surfaceFor` could not catch it. Ownership was correctly declared throughout — an owner that renders
nothing is the same unplayable game as no owner, and the existing invariant cannot tell them apart.

So the fix was not another list. `shelfParts` partitions an Ask **exhaustively** into cards,
everything else, and the way out, and `apps/web/test/court-slot.test.ts` asserts over real play that
the three parts account for every action. A new action type reaching one of these Asks is drawn
without anyone having to notice it. **Any future surface claiming a mixed Ask wants the same
treatment**: claiming an Ask means drawing all of it, and enumerating what to draw is what fails.

### S2 — token decisions: **the Prelude is done**

`PreludeScreen` is the pattern — a tile per resource type, what it buys as chips beside it — and it
is a **tray across the bottom of the map**, not a modal, because the Prelude is decided while
looking at the board. See docs/10.

What is left of this shape, and still in the button list:

| Decision | Action | Notes |
| --- | --- | --- |
| Outrage Spreads — choose a resource | vox | |
| Mythic — which held resource reshapes the planet | `leaders/mythic-place` | leader14 |
| Elder Broker, trade swaps | guild alts | gains that overflow |

All three are one-off picks rather than a phase, so they want the *tile* from `PreludeScreen`
lifted into a small shared picker — not another tray.

### S3 — Map targeting

Move and Battle already resolve by clicking the map (docs/10 §"Moving by clicking the map",
§"Battling on the map"). The rest of the spatial decisions do not, and should:

- Battle: choose a system, choose a target
- Galactic Rifles: "from where?" then "at whom?"
- Song of Freedom: free a city
- Mass Uprising: choose a cluster — wants cluster highlighting, which nothing draws yet
- Catapult continuation, Sprinter Drives, "how many ships?"

### ~~S4~~ — `DiceTray`: rerolls — **built**

Four abilities reroll — Skirmishers (bc13), Seeker Torpedoes (lore14), Tricky (leader11) and
Empath's Vision (lore19). All four were offered as text in the action panel while the battle
window drew *nothing*: a reroll ask carries no `battle/hit` or `battle/finish`, so `ctx` was
undefined and every branch of `Battle.tsx` fell through. You picked "Reroll 2 dice (3, 5)" from a
list with the dice themselves nowhere on screen, and never saw what came back.

`RerollTray` draws the rolled dice and lets them be clicked, with dice the source may not touch
shown locked rather than hidden — Seeker Torpedoes rerolls assault dice only, and the greyed
skirmish dice beside them are what makes that legible.

One thing worth knowing before touching it: **the engine enumerates reroll options by the faces
they take, not by which physical die.** `offerReroll` dedupes on the sorted face list, so the tray
maps a selection to an action by matching faces. Clicking either of two 4s reaches the same
action, which is correct rather than a shortcut. The eligible set and the limit are both read off
the offered options rather than re-derived from the card, so the tray cannot disagree with the
engine about what is allowed.

### ~~S5~~ — `SlotBoard`: rearranging — **built**

Your slots as the row, key plate above each, tokens dragged between wells; swap on a full slot,
eject when an *arriving* token lands on one. Forced when the row is illegal, optional from the
Prelude. Pointer-based so it works under touch, with click-to-lift as the accessible path.

It drew six city slots and no card slot until Ancient Holdings' seventh was added — the row is
built from `CITY_SLOT_KEYS` for the board's own slots and from `slotsOf` for anything a card grants.
See section 5.

### S6 — Confirm strip: two-option trait prompts

Not everything deserves a screen. These are genuine yes/no and only need to stop reading as
*actions*:

Ruthless squeeze, Ambitious gain, Tactical / Charismatic ordering, catapult continue, Sprinter
Drives, the Mythic decline — and **Beloved** (`leaders/beloved`), which S1 listed as a card decision
until the work found it carries no card at all.

A slim prompt strip above the action panel — question, two buttons — is enough, and it keeps the
panel meaning "the ordinary things you may do on your turn".

*"Ransack nothing" has left this list*: it is a real engine action on the Ransack Ask, so the card
shelf draws it in the row beside the cards rather than as a separate confirm. Worth noting as the
distinction this section turns on — a yes/no the engine models as **one** action wants a strip, and
one it models as **two** belongs with whatever surface owns the Ask.

### Sequencing

1. ~~S5 + the section 1 engine work.~~ **Done.**
2. ~~S2 for the Prelude.~~ **Done** — and it carries the arrange door, so the two landed together.
3. ~~S4 — the reroll tray.~~ **Done.**
4. ~~S1 — the card shelf.~~ **Done**, and it reclassified three of its own entries: Beloved is S6,
   Galactic Bards belongs with the ambition track, and Generous wants a card-and-recipient surface
   of its own. Those three are the S1 leftovers, and none of them is a shelf.
5. **S3**, then **S6** — which is now larger by one — plus the small token picker S2 left behind,
   and Generous whenever the matrix is worth building.

---

## 3. Content still missing

- **Expansion lore 19-28** — **done.** The ten ambition-paired cards, all gated on `loreActive`
  (the card *and* its ambition declared, by anyone). Tests in `test/lore-ambition.test.ts`.
- **Expansion lore 15-18** — **done.** Not the single group this list assumed: only Raider
  Exosuits touches the dice. Predictive Sensors is a defender's interrupt before dice collection,
  and Force Beams and Survival Overrides are Move alts in `guild-actions.ts`. Tests in
  `test/lore-expansion-15-18.test.ts`.
- Base lore 01-14 are done.
- **The two fan-made cards are out of scope, and no longer reachable.** lore30 (Catapult Overdrive)
  was never implemented; lore29 (Guild Loyalty) *is* implemented, in `outrage.ts`. The New Game
  screen's "Fan-made lore" checkbox has been removed rather than labelled, because a box that can
  deal a card doing nothing is worse than no box.

  **This retires lore29 along with lore30** — it works, but it is a card printed in neither box and
  there is no way to ask for one without the other. Its implementation and tests stay in place.

  The engine keeps `unofficialLore` and the `unofficial` set on both cards, so a save written while
  the box existed still replays exactly. Nothing sets the flag now. Reinstating the option means
  implementing lore30 and putting the checkbox back.
- Leaders 01-16: **complete** (docs/14 phases 3 and 5).

## 3a. Testing card interactions

Every lore bug that reached the screen was an interaction the unit tests could not see — a valid
Ask no UI would draw, or a decision shown without the thing it was about. `saves/lore/` now holds a
game per interaction, parked on the decision and **named after the cards it exercises**, with
`npm run saves:build` to regenerate and `saves/lore/README.md` as the index — whose coverage table
lists every implemented lore card against its saves. **28 of 28 implemented lore cards now have a
save, across 25 scenarios.** **docs/18** has the approach, the two traps found building it, and the
one invariant still worth adding.

## 4. Systems not started

- **AI — built.** docs/03 is no longer a plan waiting on code: `packages/engine/src/ai/` holds the
  evaluator, the bots and the measurement arena, and the web app plays the three-rung ladder in
  `ai/levels.ts` (easy = `mobileBot`, normal = `declarerBot`, hard = `menuDeclarerBot`). docs/19
  is the implementation record, including a register of measured dead ends so they are not retried;
  section 22 records the harness defects that put a caveat on several of those dead ends, and
  section 23 the first fix to one of them, which took hard from the v3 beam, and section 24 the
  second; section 25 builds the ladder from the two, section 26 makes the dice menu fast without
  changing a decision, section 27 keeps the dice at a reroll inside a probe, on every rung, and
  section 28 ends the turns that never ended: three Prelude loops, and an Elder who declined
  Beloved and took the attacker's actions.

  What is genuinely left here is narrower than "AI": the token-pricing feature in `ai/value.ts`
  counts resource *tokens* only and ignores Guild-card icons, while `courtSecured` counts the cards
  separately. The `standing` feature already goes through `metric` and so does see them. Aligning
  the token term is bot tuning that needs an arena run to justify, not a correctness fix.
- **Multiplayer — transport decided, nothing built.** docs/17 section 4b: option 1 (shared journal,
  dumb server) on Cloudflare Durable Objects, behind a four-method store interface so a move to Node
  + Postgres stays a swap. The journal design makes the server small — it appends strings to a list
  and knows one rule, `expectedLength === journal.length`. Costed in docs/17 section 4a: free at this
  scale on either vendor.

  Two things to carry in rather than discover. **Hidden information**: every client can derive all
  hands and all future rolls from `options.seed`, so "trust the table" is a deliberate choice and
  should be said in the UI. **Polling is the bill** — request count, not bandwidth — and swapping it
  for push divides that by about ten, which is why it is step 2 rather than a nicety.
- **2-player — done.** The half of that entry which said "HRF excludes it entirely" was right; the
  half that said the rules "need sourcing elsewhere" is now moot. They came from the publisher's own
  base rulebook (pages 4, 5 and 19) and the boards from arcs_tts, which carries all four 2-player
  setup cards as data. What is 2-player-specific: a court of 3, a mulligan for the player without
  initiative, two fleet systems per seat instead of one, a 33-power threshold, and the six
  out-of-play resources that score as a third player. See docs/05 and docs/08.
- **No elimination — done.** Rulebook p22: a faction with no starports or ships on the map
  places 3 fresh ships in any gate at the end of its turn. It was missing at every player count,
  not just at two. See docs/06 section 4b.
- **Campaign / Blighted Reach — started.** A separate mode in `packages/campaign`, built in
  vertical slices; slice 0 (setup on the full map, the base turn loop, a stop after Act I) is in.
  The plan, the slices and what each leaves out are in docs/23.
- **Trophy return at cleanup — done.** Rulebook 6.2.2 step 1: scoring Warlord returns all trophies,
  scoring Tyrant all captives, for *every* faction and not just the scorer. Omitting it let both
  piles accumulate all game, so a lead in either was permanent. See docs/08 § Chapter-end cleanup.
  Resources are **not** part of that step and are never returned at chapter end — the only resource
  discards remain capacity and outrage.

## 4a. The catapult stopping rule — fixed

**Reported from play: ships catapulted through a gate holding two fresh enemy ships.** The FAQ:
a catapult must stop at "any planet (regardless of control)" and at "a gate controlled by a Rival
**(counted just before your ships move in)**".

That parenthetical was the whole bug. `performMoveMoreGo` tested control on the board *after* the
ships landed, so the arriving ships counted toward ruling — move three into a gate a rival holds
with two and you rule it, so nothing appears to be blocking and the chain runs on. It now reads the
pre-move board, which is also what `canCatapult` uses for the opening leg, so both ends of the chain
agree about when control is counted.

Tests in `test/control.test.ts`; mutation-verified against the original off-by-one-state.

Two things worth not re-investigating:

- **Passing a gate with only damaged enemy ships is correct.** `ruleValue` counts fresh ships, so a
  damaged ship rules nothing. There is a test pinning this so a later fix cannot overshoot into
  "any enemy ship stops you".
- **`offerMoveMore` offering every adjacent system is correct.** You may *move* onward to a planet;
  you simply stop on arrival. The stopping is enforced where the move resolves, not by hiding the
  option.

**Checked, and correct — this item is closed.** `ruleValue` counting **ships only** was flagged here
as an assumption worth verifying, because it decides Build, Tax, Annex and ambition scoring. The
rulebook (4.6.3 Control): *"You control a system and its contents if you have more fresh ships there
than each Rival (other player). On a tie, no one controls the system."* Ships only, fresh only — and
`rules()` requiring a strict majority is the tie clause. Buildings are correctly ignored.

## 5. Smaller known items

- **Bots think in a Web Worker — built.** docs/02 put the bots in a Worker from the start and the
  web app had not: `store.ts` took each bot decision on the page's own thread, so a slow one froze
  the page (docs/19 section 26). The pacing timer now hands the step to `bot-worker.ts`. A
  `GameState` cannot be posted — its trackers hold rule functions — so the Worker is sent the
  game's options and journal, replays them, and names the action it chose; the store applies that
  action from its own offers. A decision in flight is dropped when the position moves (an undo, an
  action, a load, a new game, joining a session), and a Worker that fails hands its decision back
  to the page's thread for the rest of the session. Not covered: the deployed site and browsers
  other than Chromium were not tried, and a bot's ask stays clickable while it thinks, with
  nothing on screen to say a bot is thinking.
- **Ancient Holdings' resource slot — fixed.** Kept here because the shape of the bug is worth
  remembering: the engine had the slot all along (`control.ts` adds a `cardslot:<faction>:lore13`,
  `slotKeys` prices it at four keys, `slotsOf` returns it) and the UI never drew it, because
  `slotRow` iterated `CITY_SLOT_KEYS` — six entries, no concept of a seventh. A token there could
  not be seen, dragged or spent, and capacity read one low. Nothing failed; the row just looked
  ordinary.

  `slotRow` now appends whatever `slotsOf` reports outside the board, priced by `slotKeys`. The card
  slot is appended rather than folded in, because the two halves mean different things: the city
  slots include the ones still **covered by unbuilt cities**, which is the physical idea the row
  exists to show and precisely what `slotsOf` omits. The card slot is never covered.

  `apps/web/test/slots.test.ts` locks in the invariant — every usable slot the engine reports has a
  well drawn for it, and nothing extra — stated against `slotsOf` rather than a count, so a future
  card granting a slot is covered without touching the test. Mutation-verified: restoring the old
  row fails four of its five cases.
- **Two ambition-procedure deviations, both known and both left alone.** Found while verifying the
  chapter-end rules, neither reported from play:
  - **Marker flip.** The rulebook returns all markers to the available spaces and flips the lowest
    unflipped marker to its higher face each chapter (6.2.2 steps 2-3). We model the escalation as
    HRF's sliding window in `chapterAmbitionable` — similar curve, different mechanism.
  - **Win tie-break.** 6.2.3 gives a tie to "the tied player earliest in turn order";
    `performCheckWin` reduces over `state.factions`, which is seating order, not `initiativeOrder`.
- **Gate Ports "max 1 per gate"** — provenance divergence recorded in docs/14 and unresolved:
  Cloud Cities counts card-placed cities, Gate Ports uses a per-faction count.
- **`multiAsk` is a placeholder** — nothing emits it. Summits were built asking one player at a
  time (docs/23 section 16).
- **The Believer's Faithful stack is too hidden (campaign, Act I).** Raised by the project owner on
  2026-12-22: the stack matters too much to be seen only in the fate reader. Not started.
  - **Today:** the reader shows its top card, and the fate band on the Believer's board gives the
    count and the top card on hover (docs/23 section 27). Nothing about it is on the board itself.
  - **Why it matters to every player:** the top card is the next one Teach attaches to the Court.
    Its action pips are also what each ambition the Believer wins is worth to their objective: 1
    with the 9 or the 8 on top, up to 4 with the 2 or the 1, and 10 once the stack is empty.
  - **To show at all times:** the top card, how many are left, and what a win is worth now. A click
    reads the cards. All of it is public, so nothing needs hiding from other players.
  - **Where, not decided:** under the played cards, where Act II puts the Doctrine plate; beside the
    Court, where Teach sends the cards; or on the Believer's own board. The first looks best: the
    stack is gone by Act II, so the two never want the space at once, and Faithful cards keep one
    place through both acts.
- **Piece badges overlap** in busy systems.
- **`assets/images/arcs-bg.png`** (2.8 MB) is unused. The deploy strips it, so it costs the live
  site nothing; it is still copied by a local `npm run build`.
- **FM Bolyar Pro font licensing — resolved.** Settled by the project owner; the fonts ship as they
  are. Recorded here as closed so it is not raised again.
- **The build ships 56 MB it does not need — solved for the deploy only.** `npm run -w apps/web
  build` still copies the whole art library into `dist/` (~75 MB), including the fate/campaign art
  the base game never loads. The Pages workflow trims it to roughly 17 MB in a step after the build,
  deliberately kept there so a local build still produces the complete asset set — docs/16 section 3.
  Nothing further is needed unless the local build's size starts to hurt.
