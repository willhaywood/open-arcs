# 24. The act frame and the fates of Act II

Status: **proposed 2026-12-14.** A design for the implementation sessions. No code is written.
It follows the Act II scope review and [23](23-campaign-separate-mode.md), whose decisions stand.
The Flagship design is [25](25-flagships.md).

How to read it: **Verified** means read in the source at main `e41eaa0` on 2026-12-14.
**Inference** means my conclusion, to be confirmed by the session that builds it. Rules are
paraphrased from the campaign rulebook (p7, p28-29) and checked against the reference
implementation's source, which has Acts II and III behind a development switch.

## 1. Decisions

Taken by the project owner.

| # | Decision | Date |
| --- | --- | --- |
| 1 | Flagships are built early, before the four fates that use them. | 2026-12-13 |
| 2 | Playing without a fate goes away. | 2026-12-13 |
| 3 | Act II stops after its Intermission on an "Act II complete" screen. The "C" fates are chosen there by name only. | 2026-12-14 |
| 4 | The fate draw deals only fates whose Act II is built, and a player may keep a fate only if its Act II is built. All of it stays behind the preview label. | 2026-12-14 |
| 5 | The Pathfinder's rival picks the hidden planet in a private ask, and the game answers each search itself. | 2026-12-14 |
| 6 | Where the repo's card image is the older printing, the publisher's errata is the rule. | 2026-12-14 |
| 7 | A development-only option deals unbuilt fates, which are inert, so Act II can be seen before enough fates are built. The preview that players see deals built fates only (section 7.1). | 2026-12-14 |

Section 7.2 raises one point these decisions leave open. It has a default so work is not held.

## 2. What exists

All verified.

- **The act is in the engine's state.** `GameState.act` is 0 in a base game and set to 1 by the
  campaign's setup (`setup.ts`, `performStart`). No rule reads it.
- **The end of a chapter is the campaign's.** `module.ts` answers `ambition/check-win` with
  `performCheckAct`: the objectives move (`advanceForWins`, `advanceForChapterEnd`), and after
  `ACT_ONE_CHAPTERS` the Intermission runs.
- **The Intermission is built to its last step.** `resolveFates` (`resolution.ts`), then
  `clearForNextAct` (Clear Court, Clear Pieces, Repair & Destroy), `unsettled` (players arrange
  slots), `shiftInitiativeAndPower`, `dealNextFates` (`choose-fate.ts`), and then `actOver` ends
  the game.
- **Resolve Fate changes Power only.** `steps()` in `resolution.ts` returns what each Resolution
  card says as log lines. No card, law or edict moves.
- **Fates are data in four switches.** `setUpFates`, `advanceForWins`, `advanceForChapterEnd`
  (`fates.ts`) and `steps` (`resolution.ts`) each switch over the eight Act I fates. The fate's
  cards act through functions that `laws.ts` composes into the one `CAMPAIGN_HOOKS` object and
  that `module.ts` calls from its one `switch` on the action type.
- **Two fate id types.** `FateId` is the eight "A" fates. `NextFateId` adds the eight "B" fates,
  which have a name and a set number and nothing else (`ACT_TWO_FATE`).
- **A game may start with players who have no fate.** `CampaignSetup.fates` is a partial record,
  the new-game screen offers "No fate" per seat, and 13 of the 26 campaign test files start that
  way.

## 3. The shape

Three changes carry the whole design.

1. **One fate id and one record per fate and act.** Whether a fate's act is built becomes data.
   The draw's gate (decision 4) reads that data, and the four switches go away.
2. **The Intermission and the next act's setup become a chain of steps**, each its own action, so
   a step may stop to ask and the table can follow what happens.
3. **A Resolution card becomes a list of effects** that are applied and logged from one place.

Nothing here needs a new engine hook. The campaign already sits ahead of the base rules in the
chain and wraps their results (`orBase`, `withImperialOnly`); the one base value that differs by
act, the ambition markers, is set the same way (section 5, step A).

### 3.1 Fate ids

```ts
export const FATE_SETS = { A: [...8 ids], B: [...8 ids], C: [...8 ids] } as const
export type FateId = (typeof FATE_SETS)['A' | 'B' | 'C'][number]   // 24 ids
export const SET_OF_ACT = { 1: 'A', 2: 'B', 3: 'C' } as const
```

`NextFateId`, `ActTwoFateId`, `isActOneFate` and `ACT_TWO_FATE` go. `FATE` (the display record:
name, set number, objective card per act, the cards a table may read) covers all 24. The "C" names
and set numbers are read off the cards in `assets/images/f17` to `f24`; decision 3 needs nothing
more of them.

### 3.2 The record per fate and act

```ts
/** One fate in one act: its objective card's two sides, and its Resolution card. */
export interface FateAct {
  /**
   * The Setup side of the objective card, the objective marker's start included. It may stop to
   * ask, and goes on to `then`.
   */
  readonly setUp: (state: GameState, faction: FactionId, then: Action) => RuleResult
  /** What a first place is worth to the objective, or undefined for nothing. */
  readonly onWin?: (state: GameState, faction: FactionId, win: AmbitionWin) => Advance | undefined
  /** What the map as it stands is worth at the end of a chapter. */
  readonly onChapterEnd?: (state: GameState, faction: FactionId) => Advance | undefined
  /** The Resolution card: what it does, for `applyEffects` (section 6). */
  readonly resolve: (state: GameState, faction: FactionId, completed: boolean) => readonly Effect[]
}
type Advance = { readonly by: number; readonly why: string }
// AmbitionWin: an entry of `GameState.ambitionWins`.

export const FATE_ACTS: Readonly<Record<FateId, Partial<Record<1 | 2 | 3, FateAct>>>>
export const isBuilt = (fate: FateId, act: number): boolean => FATE_ACTS[fate][act] !== undefined
```

- Each fate's file exports its `FateAct` values. `FATE_ACTS` lists them in one file. A fate
  enters the draw by gaining an entry, and by nothing else.
- The eight Act I entries wrap what exists: `setUpSteward` and its seven siblings return a state
  today, so each wraps as `(state, f, then) => ({ state: setUpSteward(state, f), continue:
  C.then(then) })`. Act II setups need the ask: a Flagship is placed in a system the player
  picks, and the Hegemon scraps four ships of their choice.
- An objective that moves during play (the Magnate's in a Summit, the Advocate's as Guild cards
  are used, the Admiral's as ships are placed) keeps calling `advance` from where it does.
- **Behavior belongs to cards, not to fate ids.** A fate's cards act through `laws.ts` and
  `module.ts` wherever the card is, which is what lets a Resolution card put them in the Court
  for anyone to secure. Only setup, the objective and the Resolution read the fate id, and those
  are what `FateAct` holds.

As built (PR F2):

- `FATE_SETS`, `FateId` (24 ids), `SET_OF_ACT` and `Act` are in `state.ts`. `FATES` and
  `ACT_TWO_FATES` stay, as `FATE_SETS.A` and `FATE_SETS.B`, since the draws, the tests and the web
  app read them. `fateNameAndSet` went with the four names above; the web app reads `FATE[fate]`
  and `isBuilt(fate, 1)`.
- `FATE` has all 24. Each entry has a name, a set and `cards`, empty for a fate not built.
  `objective`, `advances`, `when` and `actTwo` are optional: only a built fate has an objective to
  show, and a "C" fate plays no Act II card. The "C" fates, read off their Fate cards: Overlord 17,
  Survivalist 18, Redeemer 19, Guardian 20, Naturalist 21, Gate Wraith 22, Conspirator 23, Judge 24.
- `fate-acts.ts` holds `FateAct`, `Advance`, `FATE_ACTS` and `isBuilt`, with `fateAct(fate, act)`,
  which throws for a fate not built for the act, and `actOf(state)`. The fate files import
  `FateAct` as a type only, so `FATE_ACTS` reading them makes no import cycle.
- `setUpFates` stays a plain function until step 12 (F4): it calls each Act I `setUp` with a
  `then` of its own, and throws if one does not go straight on to it. `advanceForWins` and
  `advanceForChapterEnd` call `onWin` and `onChapterEnd` for the act the game is in, passing the
  state as each advance leaves it, as before. `resolveFates` fills `Resolution.steps` from the
  effects and keeps no effect in the state.
- The effects differ from section 6 in three ways. Each one but `custom` carries `named`, how the
  card names what it moves ("the 2 Lesser Regents"), so the log reads word for word as it did.
  `set-aside` carries `forAct`, the act whose Resolution card takes the cards. `custom` carries
  its text, worked out from the table, and the card ids it needs, and no `apply`: nothing is
  applied yet, and `applyEffects` is F4's. `describeEffect` (`effects.ts`) is the line each
  effect logs.
- `fate-acts.test.ts` has one test per fate and outcome, on the card ids each effect moves. Three
  campaign tests took a type-only edit, as `FateId` widened: `choose-fate` (`NextFateId`),
  `fate-draw` (`FATES.includes` on a wider id) and `fates-together` (its table of eight fates now
  names its own type). None changed what it runs.

### 3.3 Routing a fate's own actions and hooks

`module.ts` is 550 lines with about 120 cases, and 16 more fates would double it. Two rules keep
it and `laws.ts` readable without a new mechanism:

- **Each new fate file exports `perform(state, action): RuleResult | undefined`** for its own
  `campaign/<fate>-...` actions. `module.ts` asks them in a fixed list from its `default` branch.
  A fate that must wrap a base action (the Peacekeeper's oath on a declare, the Pirate's Hoard on
  a steal) still gets a case in `module.ts`, as the Act I fates do, because the order of wrappers
  on one base action is a rule and should be visible in one place.
- **`CAMPAIGN_HOOKS` stays one hand-composed object**, one line per contributor. Order matters in
  some hooks (`afterDeclare` nests three cards on purpose), so it is not generated.

Considered and not taken: a rule module per fate, prepended to the chain when the fate enters
play (`prependRuleModule` exists and nothing uses it). It gives each fate a `perform` and a slot
in `state.ext`, which the list above also gives. It would also add a second place where the order
of interception is decided. The hooks would remain one object either way.

### 3.4 State

Changes to `CampaignState` (`state.ts`):

| Field | Today | Becomes |
| --- | --- | --- |
| `fates` | `Partial<Record<FactionId, FateId>>`, "A" fates | Same field, any of the 24. Set from `nextFates` when the act turns over. |
| `nextFates`, `nextFateDraw` | Chosen and dealt cards for the next act | Unchanged, cleared when the act turns over. |
| `resolutions` | One `Resolution` per player, the last act's | A list per player, one per act resolved, each with its `act`. `resolutionOf` returns the latest. Act III's tie-break and the end screens read the list. |
| `objectives` | Marker per player, counting down to 0 | Unchanged. A fate with no objective marker neither completes nor fails (section 7.1). |
| per-fate state | Flat fields (`awakeGolems`, `golemResume`) | One optional field per new fate, typed in the fate's file (`pathfinder?: PathfinderState`). Flat fields of the Act I fates stay. |
| `actPower` | Power before the halving | Unchanged, the latest act's. |

`GameState.act` goes to 2, and `GameState.chapter` back to 0, in the act setup (section 5).

**Not known: hidden state.** `observe.ts` does not mention `state.ext`, so I found nothing that
hides campaign state from a seat. Decision 5 needs the Pathfinder's planet hidden from the
Pathfinder. How the server sends state to each seat was not read. That is a task for the
Pathfinder's session, not for the frame, and it is named here so it is not found late.

## 4. Playing without a fate goes away

- `campaignOptions` (`index.ts`) accepts `drawFates: true` or a `fates` record that names every
  seat, and throws otherwise. `checkFates` gains the "every seat" test.
- `NewGame.tsx` loses the "No fate" option. In Choose mode each seat starts on a different fate.
- The branches for a player with no fate go from `resolution.ts`, `choose-fate.ts`, `fates.ts`,
  `EmpireSheet`, `SummitModal` and `GameOverScreen`. `fateOf` still returns `undefined` during
  setup, before the fates are kept.
- The test files that start without fates take a shared helper that names a fate per seat.
  Expect their fixed expectations to move, since each fate's setup adds cards and log lines. This
  PR is mostly that work.
- The checked-in campaign saves are rebuilt (`npm run saves:campaign`). Old saves are not
  migrated.

As built (PR F1):

- The helper is `fatesForSeats(seats, named)` in the campaign package. It keeps the fates named
  and gives every other seat the first free fate in `FATES` order, so a table that names none is
  Steward, Founder, Magnate, Advocate. The new-game screen uses the same rule for its starting
  picks, and taking a fate another seat holds swaps the two.
- It was 35 test files, not 13: a file that names some seats fails too, as the filled seats bring
  their own cards, markers, First Regent and Fate Crises. Where a fill got in the way, a test
  names its table, for example one with no Magnate or no Steward.
- `fateHeld` reads a player's fate and throws if there is none; the step switches use it in place
  of a `case undefined`. `resolveFates` still skips a fate with no objective marker, as section
  7.1 needs. The Act I draw (`dealNextFates`) throws for a player with no Resolution.
- Two saves went, `summit-offer-council` and `summit-offer-event`: they were the no-fate copies of
  the two `-fates` saves. The saves README lists each save's fates.

## 5. The step sequence

Rulebook order: Intermission steps A to F (p28-29), then Act II & III Setup steps A to H (p7).
Each row is one action type unless it says otherwise. "Exists" names today's function.

| # | Action | What it does | State |
| --- | --- | --- | --- |
| 1 | `ambition/check-win` (wrapped) | Objectives move. Before the act's last chapter: `chapter/start`. After it: step 2. Chapters per act: 3, 3, 4. | Exists; the chapter count becomes a table. |
| 2 | `campaign/resolve-fate` | One player at a time, in turn order: failed players lose the Power their marker stands on, then the Resolution card's effects are applied (section 6). | New chain; the Power rule exists in `resolveFates`. |
| 3 | `campaign/intermission-clear` | Clear Court, Clear Pieces, Repair & Destroy. | Exists as `clearForNextAct`. |
| 4 | `campaign/intermission-fleet` | A player with no ships and no starports on the map places 3 fresh ships in a gate of their choice (p28). In turn order. A Flagship counts as a ship. | New. The base rule at the end of a turn (`turn.ts`, `Reinforce`) is the model. |
| 5 | `campaign/intermission-settle` | Players whose slots a returned city covered arrange them. | Exists. |
| 6 | (within 5) | Shift Initiative & Power. | Exists as `shiftInitiativeAndPower`. |
| 7 | `campaign/choose-fate` | The draw and the choice (section 7), then favors go back from players who changed fate. | Exists; the deal changes. |
| 8 | `campaign/act-over` | The stop between acts. If the next act cannot be played, the game ends here as it does today. Otherwise the screen offers "Begin Act II". | Exists as the game's end. |
| 9 | `campaign/act-setup` | `act` + 1, `chapter` 0, `fates` from `nextFates`. **B.** Shuffle the Court deck, deal 4 cards (3 at two players), the Council to In Session. From rules version 21 every Golem wakes first ([29](29-kept-fates.md) section 1.7). | New. The Act I deal and the Council flip are reused. |
| 10 | `campaign/act-blight` | **C.** One damaged Blight on each gate with no Blight and no ships (a Flagship is a ship). **D.** Roll the event die: in each cluster, one damaged Blight on the planet of that symbol, or if it has Blight already, one on each other planet of the cluster without Blight. | New. Shown a part at a time with `pause` (`steps.ts`), as the Crises are. |
| 11 | `campaign/act-ambitions` | **E.** Two players only: roll the number die twice and fill the ambition boxes from those two clusters, as Act I's table setup does. | New; reuses the Act I step. |
| 12 | `campaign/fate-setup` | **F, G.** One player at a time, in turn order: `FATE_ACTS[fate][act].setUp`. | New chain. |
| 13 | `campaign/act-arrange` | **F.** Each player may rearrange their resources. | New; the engine's `arrangeThen` is the ask. |
| 14 | `chapter/start` (wrapped) | **H.** Deal six. **A.** The chapter's ambition markers by act. | Base, wrapped. |

Notes on the steps:

- **Step A, the markers.** `chapterAmbitionable(chapter)` takes three markers from `MARKERS`
  starting at `chapter - 1` (verified, `ambitions.ts`). An act starts one flip further on for each
  act played, so the start is `chapter + act - 2`. The list has eight entries, and the highest
  start the campaign reaches is 5 (Act III, chapter 4), which is the last window of three it
  holds. Starts 3, 4 and 5 are the same three markers, all on their higher sides. The reference
  uses the same offset. The campaign wraps `chapter/start`: the base rules deal, and the campaign
  replaces `ambitionable` in the result. Act I's value is the base value, so nothing changes
  there.
- **Step 2 runs before step 3 on purpose.** The Magnate's card takes named cards back from the
  Court discard, which Clear Court then scraps.
- **Step 4 comes after Repair & Destroy**, which is what can leave a player with nothing.
- **Step 8 is a stop the table must see.** The act's result, each Resolution's effects, the
  halved Power, the new fates. Today's "Act I complete" screen shows these and is reused as the
  screen between acts. *Inference:* `C.milestone('act end', ...)` is the continuation, as a
  chapter's end is; how the web pauses on a milestone was not read.
- **Act II's end** (decision 3) is the same chain with `act` 2. Step 7 deals "C" names and step 8
  ends the game on "Act II complete".
- **Act III** fits the chain: four chapters, the two lowest markers flipped (the same formula),
  and only "C" fate players set an objective marker. Its end of game, grand ambitions and
  Resettle are not designed here.

As built (PR F3):

- Steps 2 to 6 follow `ambition/check-win` as `then` actions: `campaign/resolve-fate` with a
  `faction`, once per player in turn order, then `campaign/intermission-clear`,
  `campaign/intermission-fleet` and `campaign/intermission-settle`. Settle shifts the initiative
  and the Power once every player's slots are settled, then deals the fates (step 7, unchanged).
  The chain and its order are in `intermission.ts`; `module.ts` routes each action type to it.
- Resolve Fate now runs in turn order. It ran in seating order before, though its comment said
  turn order. Only the order of its log lines changes.
- Step 4 asks the first player in turn order with no ships and no starports on the map, and ships
  in their supply, for a gate: any gate in play, as in the base rule (p22). Their pick,
  `campaign/intermission-fleet-place`, places up to 3 ships, and the step looks again. The
  engine's own check is private to `turn.ts`, so the campaign has its own and no engine file is
  touched. The web draws the pick as it draws the base rule's: the gates are ringed on the map.
- The engine follows `then` actions without journaling them, so no save changed: a rebuild left
  `saves/campaigns` byte for byte the same.
- `intermission.test.ts` has six new tests: the chain walked one action at a time; the Magnate's
  card reading the Court discard before Clear Court scraps it; the fleet, where a player with only
  a starport is not asked; two players asked in turn order; a player whose last ships Repair &
  Destroy takes; and the fleet asked before the slots are settled.

As built (PR F4):

- **Steps 7 to 14** are in `choose-fate.ts` (the draw) and `next-act.ts` (the rest), routed by
  `module.ts`. The chapters per act are `CHAPTERS_IN_ACT`. Act III's four chapters have their
  markers (`chapterMarkers`), but no game entered Act III until [30](30-act-three.md) PR T1.
- **Step 8 is an ask, not a milestone.** `campaign/act-over` asks the player with the initiative
  for `campaign/act-setup`, labeled "Begin Act II". The web opens the act's screen on it, with
  that button in place of New game. Closed, the screen leaves the button on the strip.
- **Whether the next act is played is decided at step 8**, from the fates chosen
  (`nextActPlayable`): the game's rules have the act (`ACT_THREE_FROM`), and the option is on or
  every fate chosen is built for it. This differs from rule 4 of section 7 in one case: when too
  few fates are built and the whole set is dealt, but every fate chosen happens to be built, the
  game goes on. Nothing in the rule needs the game to stop then.
- **Step 12 is named `campaign/act-fate-setup`**, to read as one of the act's setup steps beside
  `campaign/act-setup`, `campaign/act-blight`, `campaign/act-ambitions` and
  `campaign/act-arrange`.
- **The stops at steps C and D** are sent on by the player with the initiative. The rulebook does
  not say who. A new `EventStep` kind, `act-blight`, shows each on the event panel ("Act II
  setup: Blight at the gates", 1 of 2, then "at the planets", 2 of 2), with the systems marked
  on the map and the symbol rolled in place of the last event's dice. Blight is placed while the
  supply has it, and the log says so when it runs out.
- **Step E**: a second roll of the number die that repeats the first is rolled again, so the
  boxes hold two clusters' resources. The rulebook does not cover a repeat.
- **Step 13** uses the engine's `arrangeThen`, now exported from the engine's index. That is
  the only engine change. A player whose slots hold no resource is not asked. In the saves and
  the browser game nobody held one after the Intermission, so the ask itself was not seen in the
  browser.
- **An inert fate** (section 7.1): `fateActOf` is undefined for a fate not built for the current
  act, so it has no setup, no objective marker, no chapter-end or win hooks and no Resolution
  record. The web reads its objective as "not built yet", and the chapter report leaves it out.
- **The draw** deals in two passes always: one card to each player, then a second to each failed
  player while cards remain. With the option the pool is the whole set and a player who
  completed may keep their fate, built or not. Under the gate they may keep it only if it is
  built (rule 3). An inert fate counts as failed, with no Power lost, and the log says why.
- **Resolution cards** (section 6): `applyEffects` returns the state and whether the side was
  applied. A side is ready when every effect is a move to the Court deck, a scrap or a gain, and
  every card it names has rules (`courtCard`). Law, edict, set-aside and custom effects are not
  ready yet. No Act I side is ready, so each Resolution logs "not applied yet" and moves nothing.
  A player's Resolutions are now a list, one per act, each with its act and whether it applied.
- **History by act.** A chapter report carries its act, and the act's screen lists only that
  act's chapter wins. An act's last chapter is scored in the step that starts the Intermission,
  and the chapter counter never moves, so `finalChapterReport` now keys on the scoring itself
  (`ambitionWins` is replaced by every scoring and nothing else) instead of the game's end. Act
  I's last chapter had been missing from the screen since the fate choice came after the scoring.
- **The act's screen** is closed by Begin: the store clears it in `detectInterlude` once the game is
  no longer between acts. Before that fix an Undo back to the stop found it still open. Begun on
  another client, it stays with only Close (docs/10 section 2cb).
- **The fate reader in the choice of fate** offers Act II's cards. At the end of Act II the "C"
  fates are shown by name with their reader off, as the reader has no Act III cards. A fate
  kept into Act II under the option still shows its Act I cards in the reader.
- **Saves.** `act-two-begin.json` stops between the acts and `act-two-chapter-one.json` is the
  same game at Act II's first question, both under the option. The rebuild left the other saves
  byte for byte the same.

## 6. Resolution cards as effects

A Resolution card is a short list of moves. `resolve` returns them as data, and one function
applies and logs them.

```ts
type Effect =
  | { readonly kind: 'to-court-deck'; readonly cards: readonly string[] }
  | { readonly kind: 'scrap'; readonly cards: readonly string[] }
  | { readonly kind: 'gain'; readonly card: string }
  | { readonly kind: 'set-aside'; readonly cards: readonly string[] }   // for the fate's next Resolution card
  | { readonly kind: 'law' | 'edict'; readonly id: string; readonly on: boolean }
  | { readonly kind: 'custom'; readonly text: string; readonly apply: (state: GameState) => GameState }

export function applyEffects(state: GameState, faction: FactionId, effects: readonly Effect[]): GameState
```

- **The eight fates fit.** Checked against `steps()` in `resolution.ts`, which matches the cards:
  every line is a move to the Court deck, a scrap, a gain, a set-aside, a law or an edict, except
  five that read the table: the Magnate's return from the Court discard, the Advocate's Liaisons
  by suit, the Caretaker's Golems and lore cards, the Partisan's Outrage, and the Believer's
  Faithful stack. Those are `custom`, with the branch logic `steps()` already has.
- **`Resolution.steps` stays**, filled from the effects' own descriptions, so the screen between
  acts keeps working and now reports what was done.
- **A card side is applied whole or not at all.** Until every card that one side of a Resolution
  card names has rules, that side is logged as "not applied yet" and moves nothing, as today.
  Applying part of a side would leave a table the rules never produce (the Caretaker's Golems on
  the map with neither Beacon nor Hearth), and the Court would offer cards that do nothing. Each
  fate's carried cards and the two sides of its Resolution card then land together. The carried
  cards are built after the Flagship fates: 55 cards in 46 designs, not 17, by
  [27](27-act-one-resolutions.md), which gates each side by the rules version that built it in
  place of the card table.
- **A Resolution that asks** (none of the eight does) takes a `custom` effect that returns a
  state today. If an Act II card needs a choice, `resolve` grows a `then` as `setUp` has. Not
  built until a card needs it.

## 7. The draw

The rule (p29, and the same in the reference): a player who completed their objective draws 1
card of the next set and may keep their fate instead; a player who failed returns their fate and
draws 2. All choose in secret and reveal together. Built today in `choose-fate.ts`.

With decision 4:

1. The pool is the next act's set, less the fates whose act is not built (`isBuilt`), shuffled.
2. One card to each player in turn order. Then a second to each player who failed, in turn order,
   while cards remain.
3. A player who completed may keep only if `isBuilt(theirFate, nextAct)`. Otherwise they take
   their card.
4. **If the pool has fewer cards than players, the next act cannot be played.** The deal is then
   today's, from the whole set whatever is built, and the game ends at step 8 with the choices
   shown by name. This is also decision 3's rule for the "C" fates, with nothing special in the
   code.

With all eight "B" fates built the pool always covers the table, and steps 1 to 3 are the printed
rule. Until then a failed player may have one card and no choice.

### 7.1 Seeing Act II before enough fates are built

Rule 4 means a three-player game cannot enter Act II until three fates are built, and the first
fate's PR could not be looked at in the browser. Tests do not need this; they set the state.

**Decision 7:** a development option, `CampaignSetup.dev.dealUnbuiltFates`. With it the pool
is the whole set. A fate whose act is not built is **inert**: no setup, no objective marker, no
Resolution, and its callout says "not built yet". The inert case costs almost nothing, because
`resolveFates` already skips a player with no objective marker and step 12 skips a fate with no
entry. The new-game screen showed the option in development builds only, until the project
owner took it off the screen (with G5 of docs/25); the save script and the tests may set it. At
the next draw an inert fate counts as failed, with no Power lost. It is the reference's own
arrangement: there, a fate with no handler for the act is held and does nothing.

Decision 4 stands for players: the preview deals built fates only. The option is for development
builds and the save script.

### 7.2 Open: a player who may not keep

Under rule 3 a player who completed an unbuilt fate has one card and no choice, where the printed
rule gives them a choice. Dealing them a second card would restore a choice by inventing a rule.
**Default taken:** one card. It lasts only until the kept fates are built, which
[29](29-kept-fates.md) designs. The Admiral is the first (rules version 22), the Steward the
second (24), the Partisan the third (25), the Advocate the fourth (26), the Caretaker the fifth
(27), the Believer the sixth (28), the Magnate the seventh (29) and the Founder the last (30). From
version 30 a player who completed their objective always has two cards to choose from.

## 8. The PRs

Serial, each on updated main. Checks are in addition to the full test run and the typecheck.

| # | PR | Checks |
| --- | --- | --- |
| F1 | **No game without fates** (section 4). | `campaignOptions` throws on an unnamed seat. The new-game screen cannot start one (real clicks). The converted test files pass. Saves rebuilt. |
| F2 | **Fate ids and the record per act.** Sections 3.1 and 3.2, with the eight Act I entries wrapping today's functions. `resolve` returns each card's effects and `Resolution.steps` is filled from them; none is applied yet. No behavior changes. | `npm run saves:campaign` leaves `saves/campaigns` byte for byte the same. The effects of each fate and outcome match its Resolution card, one test each. The campaign tests pass unedited. `npm run same-seed` is unchanged (no engine file is touched, so this is a guard, not a proof). |
| F3 | **The Intermission as steps.** Steps 2 to 6 as a chain, with the new fleet check at step 4. The game still ends at step 8. | A test per step order. A player swept off the map places 3 ships at a gate of their choice; a player with a starport does not. Act I's end screens unchanged (real clicks on a rebuilt save). |
| F4 | **The act turns over.** Steps 7 to 14, the gated draw, the development option, chapters and markers by act, "Act II complete". `applyEffects` is called, and applies no side until its cards are built (section 6). | One seeded engine test plays through Act II's end with inert fates and asserts: markers 3/2, 5/3, 4/2 then 5/3, 4/2, 6/3 then 4/2, 6/3, 9/4; 4 Court cards (3 at two players) and the Council In Session; the Blight of steps C and D on a fixed roll, both branches of D; Power carried and halved; the initiative; `act` 2 and chapters 1 to 3; the game over after chapter 3 with "C" names recorded. A marker test for Act III's four chapters: three markers in each, the last three the same set. Without the option, a game still ends after Act I. In the browser, with the option: Begin Act II, a chapter played, real clicks. A save at Act II chapter 1 added to the save script. |
| F5 | **The first Act II fate, the Blight Speaker**, end to end: its `FateAct`, its cards, its screens. | Its own design. It is the proof that sections 3.2 and 3.3 hold for a fate that was not there at Act I. |

After F5: the Flagships ([25](25-flagships.md)), then the four Flagship fates
([26](26-flagship-fates.md)), then the carried cards with section 6's effects turned on card by
card, then the other new fates and the kept fates' Act II entries, as the scope review orders
them.

### 8.1 The Blight Speaker, as built (PR F5)

The fate is `blight-speaker.ts`, with one line in `FATE_ACTS`. Nothing in the frame changed to
take it, which is what F5 was to show. What it added around the frame:

- **`perform` takes the objective's `advance` as a third argument**:
  `perform(state, action, advance)`, not section 3.3's `perform(state, action)`. A fate file
  imports none of `fates.ts`, `laws.ts` or `module.ts`, since they import it, and Spawn moves the
  marker. `module.ts` holds the fixed list as `FATES_OWN` and asks it from its `default` branch.
- **Spawn is a guild alternative on a Build** (`FATE_ALTS` in the engine, id `spawn`), ready
  through the `altReady` hook, as Recover and Awaken are. `module.ts` takes the alternative and
  asks for the system; the base rules refuse it. The engine's part is the card (`SPORE_SHIPS`,
  a protected Psionic Guild card), the alternative and that refusal.
- **The Catapult rule** is one line in `laws.ts`: Blight ends a Catapult move unless the mover
  holds Spore Ships. A rival's control of the gate still ends it.
- **`blight.ts`** holds the Empty Supply rule for Blight (p19): the supply first, then the
  Trophies of the player with the most, the earliest in turn order on a tie. Blight Looms used
  the same rule from a private copy and now calls this one.
- **The web** claims the three asks on the map (`surfaces.ts`). The scrap rings the player's
  ships on the map and offers the supply as a button on the hint; the replenish and Spawn are
  clicks on a system. The reader shows a fate drawn for Act II in full (`readInFull`,
  `actDrawnFor`): its objective card, its setup side and Spore Ships. The deploy keeps the fate's
  four images.
- **Targets on the map are drawn largest first.** A target is sized to the pieces in its system,
  and with Spawn offered in two systems side by side the larger covered its neighbor's reticle
  and took its click. This is in the shared place bucket in `Board.tsx`, so it holds for every
  ask drawn there.
- **Two saves**, `blight-speaker-setup.json` and `blight-speaker-spawn.json`, and the two Act II
  saves now carry a Blight Speaker through its setup.

Readings, where the cards leave a choice. Each is a default taken, for the project owner to
confirm or change:

1. **The scrap is the player's choice**, a ship at a time, from the supply or any system, fresh
   or damaged. With fewer than 2 ships anywhere they scrap what there is.
2. **The replenish may place in the same system again.** The card's wording could also be read
   as one ship per system. The reference places a ship at a time with repeats allowed, and this
   follows it. It is not optional, and it stops at 8 on the map, damaged ships counted, or when
   the supply is empty.
3. **"Blight you control" is Blight in a system the player controls**, as the Caretaker's Golems
   are read.
4. **A win is first place alone.** Its count is every Blight, fresh or damaged, in a system
   holding at least one of the winner's ships, fresh or damaged.
5. **Spawn follows the Empty Supply rule.** With no Blight in the supply, the new one comes from
   a rival's Trophies. The reference turns Spawn off when the supply is empty; the rulebook's
   rule is general, and Blight Looms already follows it here. With neither source, Spawn is not
   offered.
6. **Spawn moves the marker for the Blight Speaker only, in Act II.** Spore Ships is protected
   in Act II, so the question of another holder comes with Act III.

Not done:

- **The Resolution is recorded and not applied.** The eight cards it names are Act III's and
  have no rules, so section 6's rule holds it whole. The Power lost on a failure is applied.
- **One built fate does not open the draw.** Rule 4 of section 7 needs as many built fates as
  players, so Act II is still reached only with the development option.
- **The other "B" fates' images** are still trimmed from the deploy.

## 9. Not covered

- Each fate's own rules. The card notes are in `docs/act2-digests/`, which stays out of commits.
- The carried cards' rules: [27](27-act-one-resolutions.md).
- Act III beyond what section 5 says the chain allows.
- Campaign bots (docs/23 decision 4). Built since: [31](31-campaign-bots.md).
- Hiding one seat's state from another (section 3.4).
