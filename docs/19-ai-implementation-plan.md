# Arcs Digital — AI implementation plan

docs/03 is the *approach* and is still sound. This is the plan to build it, written against the
engine as it actually stands rather than as docs/03 anticipated it. Read docs/03 section 2 first —
the value/policy split it argues for is the spine of everything below — and section 9a for how bot
seats work alongside humans.

## 0. What has been tried — read this before proposing anything

A register of what was **built and measured**, so nothing here gets attempted twice. Each row links
to the section with the numbers. The short version: **V1 with hand-set weights is the strongest bot,
and four separate attempts to beat it have failed for one shared reason.**

### The bot as it stands

`heuristicBot` — a hand-tuned linear evaluator, chapter-goal weighting, one ply of lookahead with
sub-flows resolved, no opponent modelling. It is what `apps/web` plays (`store.ts`). Three-player
mirror mean power went **2.5 → 16.7 → 22.8 → 24.5 → ~26** over this work, and **every one of those
gains came from fixing something the evaluator could not see, never from re-tuning what it weighed.**

### Tried and rejected — do not repeat

| attempt | result | section |
| --- | --- | --- |
| V2 rollouts, 2-turn horizon, trivial playouts | indistinguishable from V1 | 3a |
| V2 rollouts, better playout policy | still indistinguishable; V1 ahead on power | 3d |
| V2 rollouts, chapter-end horizon | V1 ahead on power in 3/3 configurations | 3e |
| Greedy-on-`valueOf` playout policy | unaffordable — one game did not finish in 10 min | 3d |
| Fitting weights by regression on returns | 18% wins vs V1's 64% — learns correlations | 3f |
| Iterating the fit (policy iteration) | R² collapses 0.216 → 0.018; strength flat at the floor | 3g |
| Regularising the fit toward the hand weights | recovers monotonically toward the prior, never past it | 3h |
| Fitting from choices (interventional pairs) | correct design, zero signal — label noise ~20x effect | 3i |
| Slot armour (`resourcesGuarded`) | **no measurable effect** — the gap *was* the noise floor, at both 120 and 1000 games | 3j |
| Lore activation (`loreLive`/`loreArmed`) | **measurably worse** — 2-3 points behind against a 0-1 point floor, in two variants | 3k |
| Per-rival intent in `valueOf` | **no measurable effect** — +3 points one run, level the next, floor 2 points; the probed-state variant livelocked and measured worse | 6 |
| Own-turn beam search at the card play (V3) | **small, real: ~+3 points** — five of six seats ahead across four runs and 3,996 games, past the pooled floor; wider beams add nothing | 7 |
| Opponent replies over determinized hands (V4) | **large: +12 points at 3p, 67%-33% at 2p vs a zero floor** — the first idea since the goal layer to clear its own floor in a single run | 8 |
| The Weapon's battle option as a feature (`battleUnlocked`) | **no measurable strength** — 1 point on a 1-point floor. Large *behavioural* effect: Weapon spending 1% → 26% | 9 |
| Cross-round foresight (`rounds: 2` reply horizon) | **null** — corrects the section 18 game provably (oracle 12/12 over 0/12), dead level vs hard at 999 games on a zero floor, 4x the cost. The third search axis measured out | 20 |
| The declaration-threat feature (`undeclaredThreat`) | **killed at its gate** — the section 18 game cannot be flipped by any end-of-turn static feature at sane weights; the loss is cross-round (initiative into the next lead), an untested search axis | 19 |
| The margin-11.5 oracle blunder, investigated | **evaluator blind spot, search exonerated** — a rival's pending declaration (undeclared standing + marker + lead remaining) is priced at zero, and power is linear through the win threshold | 18 |
| The blunder oracle: rollout win-prob vs the bot's runner-up | **a real leak** — card plays in lost games underperform the bot's own runner-up by ~5% win-prob vs placebo (z≈4.3, game-clustered); the first low-noise training target the register has produced | 17 |
| Loss forensics: 2x320 games, hard's losses vs a twin control | **no leak** — 24 features, none separate losing-to-standard from coin-flip twin losses; the 37% loss rate is variance. Retroactively explains the null streak | 16 |
| The residual hand as features (`handPips`/`handTopCard`) | **measurably worse** — 5-7 points behind standard on a ~zero floor. Priced the option, not its expiry: the bot hoarded cards the chapter clock kills | 15 |
| Ladder cut to three rungs; replies at `1x1` vs `3x2` | **v3 beam dropped** — not stronger than normal. **Replies measure identical at 1x1 and 3x2** (63% vs 64%, zero floor) at *half* the wall time, so no intermediate rung exists and `hard` is now `r1x1` | 14 |
| Ladder re-baselined after #18/#19 | **brutal unchanged** (64%-36% at 2p on a zero floor, third consistent measurement); **hard's inversion shrank to 1-3 points** — section 11's 8-9 point twinned rout was largely the dice tie-break inside the beam | 13 |
| Per-rival intent, **re-measured** under the p14 trophy rule | **the null flipped sign** — 4 points *behind* standard on a 2-point floor, where section 6 had it 3 ahead. Does not ship | 12 |
| Re-baselining the ladder after #15/#16/section 9 | **brutal holds** (65%-35% at 2p on a zero floor); **hard has inverted** — 2-9 points *behind* standard against a 1-point floor, where section 7 had it ahead | 11 |
| Easy rebased on the shipped weights | **not a strength idea** — it is the ladder's bottom rung. Uncovered a livelock in easy that predated it: 49 of 240 arena games unfinished, now 0 | 10 |

### Why they all failed, in one sentence

**There is no cheap, low-variance way to say what one action is worth in this game.** Rollouts need
it and cannot afford a policy good enough to provide it; every fitting route needs it and the label
noise swamps the effect. The same wall, four times.

Supporting numbers worth not re-deriving: the engine runs at **0.049 ms/action**; a full game is
**~24ms** as one playout; a V1 decision costs **~4ms**; and a choice-labelling pair carries **~9.6
power of noise against a ~0.5 power effect**.

The arena's noise floor, measured directly by twinning a bot against itself:

| games | win-rate gap between identical bots | mean-power gap |
| --- | --- | --- |
| 30 | ~20 points | — |
| 120 | 16 points | 1.9 |
| 1000 | **2 points** | **0.5** |

**A thousand games is what it costs to resolve a 2-point difference**, and with `--jobs 12` that is
about 40 minutes rather than the hours it once implied. There is no longer an excuse for running a
comparison without its twin.

> **Corrected (section 22).** The 2 points in that table is the *expected size of the gap between
> identical bots* at 1,000 three-player games, not the smallest difference such a run can detect.
> A 999-game three-player run resolves about **6 points** (the 95% interval on a gap between two
> seats is about ±4.4), and detecting 2 points with 80% power takes about 9,800 games. Most evaluator
> changes since section 4 measured inside ±3 points, so a null there is a null at that resolution
> only. And at two players the twin is no floor at all: with the seed held across the rotation, both
> games of a seed are the same deterministic game with the seats relabelled, so twins tie exactly by
> construction. The arena now refuses `--noise` at two seats and prints a 95% interval over seed
> units on every win rate.

### Measurement traps already paid for

- **Always run a noise floor.** `npm run arena -- --noise` duplicates a seat's bot under a second
  name; any gap smaller than the twins' own is not a result (section 3c).
- **12-game runs rank nothing.** Several early conclusions in section 2 were drawn from samples that
  cannot resolve what they claimed; the behavioural counts (pass:lead, cancels, secures) stand, the
  power deltas do not.
- **The arena is provably fair** — three identical bots come out exactly symmetric, and that is now a
  test. Null results from it are real nulls (section 3c).
- **`npm run typecheck` does not cover `scripts/`.** A badly mangled script typechecked clean.

### What would actually move it

Not another search or fitting idea. Both remaining levers are engineering:

1. **A cheaper engine.** `Tracker` copies whole `Map`s per update (section 1). Structural sharing
   cuts the cost of every playout, and playout count is exactly what the variance arithmetic is
   short of. Contained behind one module, and the highest-leverage change left.
2. **A cheap-but-strong playout policy** — what section 3d could not afford. Makes each playout a
   better estimate rather than needing more of them.

### Known evaluator blind spots

The three this section originally listed — **income invisible**, **planet types never read**,
**card suits in hand never read** — were all closed by the goal layer (section 4: `incomeFor`,
`feasibility`, `declareReadiness`). This note was stale for a while and read as open work; the worked
example ("three cities on Material planets and two Administration cards will not push for Tycoon")
is exactly what `feasibility` and `declareReadiness` now see.

Still open, and cheap to describe:

- **Rivals are scored under your own intent** (`valueOf`) — the bot cannot see what an opponent is
  going for, so it cannot deny. Addressed by section 6.
- **Court cards are priced by suit and keys only** (`courtWorth`) — no card text is ever read, so a
  swingy card and a dull one with the same suit and keys are the same card to the bot.

## 1. The seven prerequisites, verified

docs/03 section 6 lists what the engine must provide. It was written before most of the engine
existed, so every item was checked rather than taken on trust. Five hold, two do not, and one of the
two matters less than feared.

| # | Prerequisite | Status |
| --- | --- | --- |
| 1 | Immutable state with structural sharing | **Half.** Immutable yes; shared no — see below |
| 2 | Seeded RNG carried in state | **Holds.** `state.rng`, advanced explicitly |
| 3 | Headless engine, no DOM | **Holds.** Enforced by tsconfig — `lib: ["ES2022"]`, `types: []` |
| 4 | `legalActions(state)` as a cheap call | **Absent — and not needed** |
| 5 | Explicit horizon markers | **Holds, in the continuation** |
| 6 | `observe(state, faction)` | **Exists, and is not yet usable by a bot** |
| 7 | Policy and value as injectable functions | **Absent.** Nothing bot-shaped exists yet |

### 1 — cloning is a copy, and that turns out to be fine

`Tracker` updates copy the whole `Map` (`new Map(tracker.at)`, and again for `contents` and
`rules`), so state is immutable but **not** structurally shared. docs/03 called cheap cloning "the
single biggest divergence from HRF and the reason to take it", which implied a persistent data
structure.

Measured instead of argued — 568 real actions applied through `applyExternal`:

```
0.044 ms per action
=> a 200-action rollout ~ 9 ms
=> 1000 rollouts ~ 8.8 s
```

So the copy costs about 44µs. For V1, which applies one action per candidate to score it, that is
free. For V2 it sets the exchange rate: **a rollout is ~9ms, so an interactive budget of ~1s buys
roughly 100 rollouts**, not the thousands a persistent structure would allow. That is enough to be
meaningfully better than a one-ply heuristic and not enough for a strong MCTS.

**Do not pre-emptively rewrite `Tracker`.** Fix it if and when V2 rollout counts are the measured
bottleneck — the number above is the trigger to watch, and a persistent map is a contained change
behind that one module.

### 4 — `legalActions` is absent because the engine is ask-driven

The engine never exposes "what could be done"; it *offers* — every decision arrives as
`Continue.ask` with the legal actions already enumerated, filtered by `canTake` so nothing useless
is offered. A bot reads `cont.actions`.

That is better than the prerequisite asked for: the list is already legality-checked, already capped
by the engine's own pruning, and cannot drift from what a human is offered. **Close this item as
satisfied by a different shape**, and delete the "cap or sample when combinatorially large" worry —
the one place that would have bitten, the dice gather's 56 pools, is already enumerated compactly.

### 5 — horizon markers live on the continuation, not the state

`Continue` has `gameOver` (with winners and a reason) and `milestone`; `state.act` gives the chapter.
A rollout drives the engine anyway, so it sees the continuation — this is satisfied *for rollouts*.
It is not satisfied for "score an arbitrary state", which V3 may want. Note it; do not act yet.

### 6 — `observe` omits your own hand, deliberately

`observe.ts` strips `rng` and `journal`, which is the point, but it also carries no `cards` at all —
its own comment says never to widen it. So today a bot cannot see **its own hand**, which makes it
unable to lead a card.

This is the one real blocker and it is small: `observe` needs to gain *your* hand while continuing
to omit everyone else's. The comment is right that widening carelessly is how a cheating bot gets
built by accident; the fix is a deliberate `self`-scoped field, not a relaxation.

### 7 — nothing bot-shaped exists

No `ValueFn`, `PolicyFn`, or bot registry. Expected — this plan builds them.

## 2. V1 — the heuristic bot, to a playable seat

The goal is a seat you can play against, not a strong opponent.

1. **`observe` gains your own hand.** `ObservedState` gets `hand: readonly string[]` populated for
   `self` only. Everything else stays omitted. This is first because everything else needs it.
2. **`options.bots`** — which seats are bots, recorded in options so a loaded save knows to compute
   rather than prompt (docs/03 section 9a). Journal and replay are unaffected.
3. **`ValueFn` and `PolicyFn`** as docs/03 section 2 defines them, in a new `packages/engine/src/ai/`
   — inside the engine because the arena and the Worker both need them, and the engine has no DOM.
4. **The value function**, per docs/03 sections 3.1–3.3: relative to opponents, positional terms,
   ambitions driving the weights — biased by the chapter intent of section 2b, without which the
   bot has no goals at all and simply drifts.
5. **`chooseAction`** — `maxBy(actions, a => value(advance(state, a), self))`. One ply, deterministic,
   no RNG. Deterministic matters beyond tidiness: it is what lets any client run a bot in
   multiplayer without the game forking (docs/03 section 9a).
6. **The hotseat loop** — when `cont.faction` is a bot seat, compute and `applyExternal`. This is the
   whole of "bots alongside humans" in the local game.
7. **UI**: bot turns need to be *watchable*, not instant. A short delay per action and the existing
   log are probably enough; the action tray already shows what is being chosen from.

**Done when:** you can start a 4-player game with three bots, play a full game against them, and the
journal replays.

## 2a. Watching the bot play

A bot that resolves its turn instantly is unreadable, and three bots resolving instantly means the
board simply changes while you blink. The 4X convention — Civilization's between-turns phase, Old
World's, Endless Space's — is worth copying almost exactly: **one action at a time, paced, on the
map, with a line saying what and why, and a way to skip.**

This is not polish to add at the end. It **constrains the V1 interface**, so it is decided here.

### It answers an open question in docs/03

docs/03 section 10 asks: *"Should the bot be observably explainable? HRF carries a `desc` string on
every `Evaluation`... worth deciding before the interfaces harden."*

**Decided: yes, and it is not optional.** If the player must be able to follow what the bot is doing,
the reason has to come from the thing that made the decision — reconstructing it afterwards from the
board is guesswork, and a narration that guesses will eventually lie. So `chooseAction` returns a
decision, not an action:

```ts
interface BotDecision {
  readonly action: Action
  /** One line, player-facing: "Taking 2-Arrow — it is the last Fuel I need for Tycoon." */
  readonly because: string
  /** Optional, for the debug view: the candidates and their scores. */
  readonly considered?: readonly { action: Action; score: number; note?: string }[]
}
```

`because` is written for a player, not a developer. `considered` is the tuning surface and stays out
of the normal UI. Both are free at V1 — the value function already computes the scores — and both are
expensive to retrofit once every call site expects a bare `Action`.

### The component

A **bot turn banner**, on the same terms as the Prelude tray and the action tray: across the bottom
of the map, map still visible, because what the bot is doing is *on the map*.

Per action it shows the faction, the action in plain language, and the `because`. It reuses what
already exists rather than inventing a second vocabulary:

- **The map highlights the systems involved** — `Reticle` and the curved routes already drawn for
  Move and Battle targeting.
- **`CardPill`** when a card drove the decision, so you can read the card that just hit you.
- **The dice tray** for a bot's battle, unchanged. A bot rolling should look like you rolling.

### Pacing

- **One action per beat**, ~700–900ms, with the map highlight leading the text slightly.
- **Battles slow down**, because they are the actions with consequences you need to see: dice land,
  hits are assigned visibly.
- **A speed control and a skip.** Anyone replaying a long game wants it faster; anyone who has seen
  enough wants it over. Both are settings, not per-turn prompts.
- **Pause on anything aimed at you** — a raid, a battle against your ships. The default should be
  that you never miss something that changed your position.

### Two things the pacing must not do

- **It must not enter the journal.** Delays are presentation. The journal records the bot's actions
  and nothing else, so a paced game and a skipped game produce identical saves — and `applyExternal`
  is still the only way a decision lands.
- **It must not break undo.** Undo replays the journal minus its last entry, so undoing into a bot
  turn means the bot's actions are simply there. Whether undo should step back *through* a bot's
  whole turn or one action at a time is a real question — one action is the honest default, since
  that is what the journal holds.

### Where it lands in the order

Between steps 2 and 3 of section 5: the pacing loop and the banner are built against the **trivial**
bot, before any evaluation exists. A bot that plays badly but visibly is the right thing to debug the
presentation against, and it keeps `because` honest from the first line of it — the trivial bot's
reason is "first legal action", which is exactly what it is doing.

## 2b. Does it have goals? Not as docs/03 proposes it — and it needs them

Worth stating plainly, because the answer is easy to miss: **V1 as docs/03 describes it has no
goals.** `chooseAction` is `maxBy(actions, a => value(advance(state, a), self))` — a stateless,
one-ply greedy maximiser. It re-derives what matters from scratch at every decision and remembers
nothing between them.

### Ambition-weighted is not the same as intentional

docs/03 section 3.3 gets close enough to be mistaken for goals. Resource worth scales with the
pending payout of the ambition it feeds, so a heavily-stacked Tycoon makes Material genuinely
precious. That is real and it should be built — but it is a *weighting*, not a plan. The difference
shows up as drift:

- It banks Material while Tycoon looks rich, then abandons it the moment the board shifts, having
  spent three turns on a position it no longer wants.
- It declares an ambition it is not set up to win, because declaring scores well *this instant*.
- It cannot reason "I declared Tycoon, so the next three turns are about holding Material" — the
  commitment is in the game state, but nothing carries the *consequence* forward.

docs/03 section 3.4 is honest that ambition declaration timing and the card economy are where a
one-ply bot is weak. What it does not say is that those are the same weakness twice: **no
representation of intent across a chapter.**

Arcs punishes this harder than most games would. An ambition declared is a commitment whose payout
lands at chapter end, and the whole shape of a good turn is "what am I building toward by then".

### Chapter intent, and the constraint that shapes it

The fix is small and belongs in V1: an explicit **chapter intent** — which ambitions this bot is
contesting and roughly how hard — that biases the value function rather than replacing it.

The constraint is the interesting part. **Intent must be a pure function of observed state, not
remembered.** It cannot be stored on the bot:

- The journal holds actions, not the bot's mind. Reload a save and remembered intent is gone, so the
  bot's plan would silently change mid-game.
- In multiplayer any client may run a bot (docs/03 section 9a). Two clients with different remembered
  intent choose different actions, and the game forks by who posted first.

So: `intentFor(observed, self) => ChapterIntent`, recomputed every decision, deterministic. It is
"read the board and work out what I am going for", not "recall what I decided". Stable across
recomputations by construction, because the inputs only move when the board does.

That also makes it *hysteretic* by design rather than by accident — if intent is derived from
declared markers, held resources and position, it stops flapping between turns because those inputs
do not flap. Where it should deliberately resist changing (having committed to an ambition), that is
a term in the derivation, not a stored flag.

### It is also what makes the narration worth reading

Section 2a wants a player-facing `because` on every decision. Without intent the best that can
honestly be said is "this scored highest" — true, useless, and identical every turn.

With intent the same machinery says *"Taking 2-Arrow — it is the last Fuel I need for Tycoon"*,
which is the sentence a player actually wants. The `because` and the goals are the same feature seen
from two ends, which is a good sign the abstraction is the right one.

### What it does not fix

Intent is a heuristic prior, not foresight. It will still misjudge *when* to declare and will not
reason about bluffing or the card economy. Those need rollouts, and V2 is still where they get
closed. Intent makes V1 coherent; it does not make it strong.

## 2c. Prior art worth reading

Four references, chosen because each answers a problem this plan actually has rather than because
they are famous.

### Civilization V — Grand Strategy AI (the closest match to section 2b)

**This is the chapter-intent design, shipped.** Civ V's AI scores each victory type for priority,
picks a grand strategy, and that choice then *modifies its personality flavors* — the weights every
subordinate decision already used. It does not bolt a planner on top of the evaluator; it biases the
evaluator. Which is precisely what section 2b proposes, with ambitions in place of victory types.

Read `CvGrandStrategyAI.cpp` — the Civ V DLL is public and browsable in
[DelnarErsike's fork](https://github.com/DelnarErsike/Civ5-Artificial-Unintelligence-DLL/blob/master/CvGameCoreDLL_Expansion2/CvGrandStrategyAI.cpp);
[the modding wiki](https://modiki.civfanatics.com/index.php?title=CIV5AIGrandStrategies) explains the
flavor mechanism around it.

Two things to take, one to leave:

- **Take: intent as a bias, not a branch.** One evaluator whose weights move, rather than separate
  code paths per plan. Keeps the value function the single long-lived asset (docs/03 section 2).
- **Take: re-evaluated periodically, not once.** Civ V recomputes rather than committing forever,
  with hysteresis so it does not flap. Our version is stronger — recomputed *every* decision, which
  it must be, since intent cannot be remembered (section 2b).
- **Leave: personality flavors.** Civ V's leaders have intrinsic biases so Gandhi plays unlike
  Alexander. Tempting, and wrong here — an Arcs faction's character comes from its leader card and
  its cards, which are already in the state the evaluator reads. Inventing a second personality layer
  would double-count it.

### haunt-roll-fail — `BotEOC`

Already our rules reference, and docs/03 section 2 dissects its central mistake: it scores actions
directly, so it cannot reuse that evaluator for rollouts and carries a second scalar `vp()` just for
playout results — two hand-maintained schemes that can disagree. Worth reading precisely because it
is Arcs, and because the trap is visible in it.

### Recommended, not re-verified for this plan

Named from general knowledge; check before relying on details.

- **0 A.D.'s Petra AI** — an RTS rather than 4X, but written in JavaScript and readable, with an
  explicit planning layer over queues of goals. Closest thing to a legible worked example in a
  language we can read at speed.
- **Freeciv's "want" system** — evaluation expressed as competing desires with magnitudes, which is
  a good shape for "how much do I want this Material" and maps well onto section 3.3's
  ambition-scaled resource values.
- **FreeCol's `Mission` objects** — goals attached to units. Instructive as the *opposite* choice to
  Civ V's: explicit goal objects rather than weight-biasing. Worth reading to be sure we prefer the
  Civ V shape, given section 2b's constraint that intent cannot be stored.

### What none of them solve for us

All four have a mutable world and a bot that may remember. **Ours may not** — intent has to be
recomputed from observed state every decision so that a reloaded save and another player's client
reach the same answer (section 2b). Borrow the *shape* of Civ V's grand strategy; do not borrow its
storage.

## 2d. The design, concretely

Everything above is shape. This is what gets built.

### 2d.1 The decisions a bot actually makes

The engine is ask-driven, so the bot's job is exactly: answer every `Continue.ask` addressed to it.
Grouped by how much thought each deserves — and they differ by an order of magnitude, which is where
the effort should go:

| Decision | Weight of thought |
| --- | --- |
| **Lead / surpass / copy / pivot / pass** | **Highest.** Sets the suit, the pips, and the whole turn |
| **Declare an ambition?** | **Highest.** A chapter-long commitment |
| Prelude spends | Medium — cheap resources for real actions |
| Which standard action per pip | Medium — but constrained by the suit already chosen |
| Where to move / build / tax | Low — mostly forced once the action is picked |
| Dice pool, hit assignment | Low — near-mechanical, and a bad choice is survivable |
| Raid purchases, court picks | Medium — these are card acquisition, which compounds |

**Implication for V1: spend the budget on the first two.** A bot that leads sensibly and declares
sensibly while placing ships greedily plays far better than the reverse, and it is also the version a
human notices is thinking.

### 2d.2 What is computed at the start of a bot's turn

One assessment, before the lead decision, reused by everything downstream. All of it derived, none
of it stored.

```ts
interface TurnAssessment {
  intent: ChapterIntent          // 2d.3
  standings: AmbitionStanding[]  // per ambition: my rank, the gap, the payout
  threats: Threat[]              // systems of mine a rival can reach and take
  reach: Opportunity[]           // systems I can take, and what they are worth
  clock: { chapterTurnsLeft: number; cardsInHand: number }
}
```

`clock` matters more in Arcs than it looks. An ambition is scored at chapter end, so the *same* board
is worth different amounts depending on whether there are four turns left to improve it or one turn
left to defend it. A bot with no clock over-invests late and under-commits early.

### 2d.3 Intent: inputs, output, and why it does not flap

```ts
interface ChapterIntent {
  /** Ambitions this bot is contesting, with how hard. 0..1, and they sum to about 1. */
  readonly pursuing: ReadonlyMap<Ambition, number>
  /** Where power is expected to come from — used for narration as much as weighting. */
  readonly summary: string
}
```

**Derived only from slow-moving inputs**, which is the trick that keeps it stable inside a turn
without any memory:

- Ambitions declared this chapter, and their marker values
- Ambitions still available to declare, and their best markers
- My *structural* standing — cities, starports, trophies, captives, systems ruled
- Chapter number and turns remaining
- Opponent standings in each ambition

**Deliberately not derived from what I am about to spend.** If intent read my Material directly, then
spending Material mid-turn could flip intent mid-turn and the bot would contradict itself between two
actions of the same turn. Resources feed the *value function* (2d.4), not the intent. That separation
is the whole reason this works without memory.

Rough derivation: for each ambition, `appetite = payout × myStructuralFitness × (1 − contest)`,
normalised. Committed ambitions get a bonus term so a declaration is sticky — the hysteresis Civ V
gets from re-evaluating periodically, we get from the input itself.

### 2d.4 The value function, in units of power

**Every term is expressed as expected power**, which is what makes them addable and what makes the
number mean something. docs/03 section 3.1 requires it to be *relative*, so:

```
value(state, self) = myPower(state) − max(opponentPower(state))
```

where `myPower` is realised power plus expected power, summed over:

| Term | Roughly | Notes |
| --- | --- | --- |
| Realised power | ×1.0 | Already scored. The only certain term |
| Ambition standing | payout × P(hold it to chapter end) | The dominant term mid-chapter |
| Resources held | ambition-scaled (docs/03 §3.3) | Worthless unless they feed a contested ambition |
| Cities / starports | ×~2 each, plus what they unlock | Also capacity, tax income, build sites |
| Ships | fresh ≫ damaged | Damaged rule nothing — see the catapult bug in docs/15 |
| Court cards held | ×~1 plus ability value | A guild's suit scores like a resource *and* its ability is live |
| Trophies / captives | payout-scaled | Only worth anything if Warlord/Tyrant is live |
| Initiative and hand | small, positive | Tempo; hard to price, easy to over-price |

**These multipliers are starting points to tune, not derived truth.** Section 5's arena exists to
move them, and any number written here that survives untouched to V2 should be treated as suspicious
rather than confirmed.

### 2d.5 How intent biases it — one multiplication, not a second code path

Following Civ V (2c): intent moves weights, it does not branch.

```ts
const weighted = (term: Term) =>
  term.base * (term.ambition === undefined ? 1 : 0.5 + 1.5 * intent.pursuing.get(term.ambition) ?? 0)
```

An ambition the bot is not pursuing keeps half weight — not zero, because a free Relic is still a
free Relic and a bot that ignores everything off-plan is exploitable. One pursued hard reaches 2×.
The value function stays one function; only the coefficients move.

### 2d.6 A worked turn

Chapter 2, Tycoon and Warlord declared. The bot holds four Material, two cities, an average fleet.

1. **Assess.** Tycoon payout is high and it is second by one Material — `intent.pursuing` comes out
   Tycoon 0.6, Warlord 0.25, rest 0.15. `summary` = "holding Material for Tycoon".
2. **Lead.** Candidate cards scored by one-ply value with those weights. Material-securing lines
   score up; a Warlord-chasing battle scores at 0.25 weight and loses. It leads Construction.
3. **Declare?** Tycoon is already declared, so the question is whether to add another. Declaring
   Empath scores badly — no psionics, no structural fitness — so it declines.
4. **Prelude.** Spends a Weapon it is not using. Keeps Material: the resource term is at 2× weight.
5. **Pips.** Build in a system that gains a Material slot; tax a city for Material.
6. **Narrate.** Each action carries `because` from the same numbers: *"Building at 3-Arrow — one
   more Material slot for Tycoon."*

The narration is not a separate story about the turn. It is the top term of the decision that was
actually made, which is why it cannot drift from the behaviour.

### 2d.7 What gets tuned, and how you know

Never by eye. `ValueFn` is swappable (docs/03 section 6.7), so the arena plays weight-set A against
weight-set B over many seeded games and reports a win rate. That is the whole method, and it is why
the arena is sequenced *before* V2 in section 5 — without it, "the bot feels better" is the only
available evidence, and it is worthless.

The first three things worth tuning, in order: the ambition-standing term (dominant), the resource
scaling (docs/03 §3.3's floor and multiplier), and the intent bias range (the `0.5`/`1.5` above).

## 2e. The diagnostic panel, and taking the wheel

Section 2a is for the player: one line, paced, in the game's own voice. **This is for us**, and it is
a different tool with different rules. Building the bot without it means tuning weights by watching
a game and guessing — which is how you end up with a value function nobody understands.

### Three modes

| Mode | What it does |
| --- | --- |
| **Run** | Bot plays its turn at the section 2a pacing. The normal experience |
| **Step** | Pause *before* each bot action. Show what it is about to do and why. Advance on a keypress |
| **Take over** | Play the bot's decision yourself, from the ordinary UI |

**Take over is the one that earns its keep.** Being told the bot scored `Build at 3-Arrow` highest is
weak evidence; discovering you would have done something else, and then reading why it disagreed, is
how a bad weight gets found. It is the fastest route from "the bot feels wrong" to "the ambition term
is over-weighted relative to tempo".

### What the panel shows

Everything behind the decision, from the same computation that made it:

- **The assessment** (2d.2) — intent with its per-ambition appetites, standings, threats, reach, and
  the clock. The inputs, so a wrong decision can be traced to a wrong reading of the board.
- **The candidates** — every action considered, its score, and the term breakdown of each. This is
  `BotDecision.considered` from 2a, which exists for exactly this.
- **The chosen action's terms**, itemised in power. "Ambition standing +3.1, resources +0.8, tempo
  −0.4" is a debuggable sentence; "score 3.5" is not.
- **The `because` line**, shown next to the numbers that produced it — so a narration that has
  drifted from the arithmetic is visible immediately.
- **A diff against the runner-up.** Usually the interesting question is not why it chose X but why it
  chose X *over* Y, and the term-level difference answers that directly.

### Two rules the panel must obey

**It must show the decision, not a re-run.** Compute once, display what was computed. Recomputing for
the panel means debugging a function that is not the one playing — and if the bot is ever
non-deterministic by accident, a re-run hides exactly the bug you needed to see.

**An overridden turn must be marked, and must never become tuning evidence.** This is the trap: the
journal records actions, not who chose them (docs/03 section 9a), so a game where you took over half
the bot's turns is indistinguishable afterwards from one it played alone. Tune against that and you
are tuning against yourself. So the session marks overridden decisions, the panel shows a count, and
**the arena refuses any game containing an override** as a strength measurement.

### Where it lives

Dev-only, behind a flag, not in the shipped build. It reads `BotDecision` and the assessment — both
already needed by the bot itself — so it is a *view*, and adds nothing to the engine. The strength of
this design is that the panel cannot alter play: everything it shows is a by-product of the decision
already made.

### When to build it

**With the trivial bot, before any evaluation exists** — same slot as the banner in section 5. The
panel is what makes the first real value function tractable to develop, so having it working
beforehand against a bot whose reasoning is "first legal action" means the harness is proven when the
interesting part starts. Building it after V1 means writing V1 blind.

## 2f. Where this got to — handover

Steps 1–5 of section 5 are built. What follows is the state, and the findings that should change
what happens next.

### Built and tested

| | |
| --- | --- |
| `observe` | Carries every public zone plus **your own** hand and public hand sizes. Hidden: `rng`, `journal`, rivals' hands, `unusedLore`. |
| `options.bots` | Which seats a bot plays, in options so a *load* knows to compute rather than stall. |
| `Bot` / `BotDecision` / `Lookahead` | A bot takes `ObservedState` and returns a decision carrying a player-facing `because`. |
| `trivialBot` | First legal action. Proves plumbing; the arena's control. |
| `isBotSeat` / `botToAct` / `stepBot` / `stepBots` / `runBots` | One loop for hotseat, arena and multiplayer. |
| `BotPanel` | Run / step / take-over, paced narration, diagnostics table, override counter. |
| `intentFor` | Chapter goals, derived from observed state, never remembered. |
| `valueOf` / `termsFor` | Position worth in expected power, relative to the best opponent, intent-biased. |
| `heuristicBot` | One-ply search over the above. **Plays worse than the trivial bot** — see below. |

### The finding that should shape V2

`heuristicBot` **passes immediately**. Four decisions, chapter over, nobody scores. The diagnostics
say exactly why:

```
red — offered 7
    -0.15  Pass
    -0.30  Lead Mobilization-7
    -0.30  Lead Aggression-2
```

Every option is negative and the gap is one card of tempo. **Not a weighting error.** One-ply
lookahead after "lead a card" lands *mid-turn* — on the declare prompt or the Prelude — where the
board has not moved. The cost of the card is visible; the payoff, several decisions later when the
pips are spent, is not. Zeroing the tempo term does not help: Pass and Lead then tie at 0.00 and
offer order decides.

This is docs/03 section 3.4 confirmed empirically — *"lead/surpass/pass pay off over a whole round;
a static evaluator sees only the immediate board"* — and it lands on the **highest-weight decision in
the game** (section 2d.1), which makes it fatal rather than a rough edge.

Three ways out, in the order I would try them:

1. **The arena first.** Section 5 already sequences it before further tuning, and this is the case
   that proves why: three plausible fixes and no way to rank them by eye. The trivial bot is the
   baseline, and "does it still pass on turn one" is the first measured question.
2. **Look past the lead.** Advance through the Prelude to the first pip before scoring the lead
   decision. Targeted and cheap — and honestly no longer one-ply, which is worth admitting rather
   than describing as V1.
3. **Straight to V2 rollouts.** The designed answer. At ~9ms a rollout a lead decision affords ~100,
   and rollouts see the payoff by construction.

Option 2 is a smaller step than it looks and may be enough to make V1 playable; option 3 is the
plan. Do not simply re-tune the weights — the information is not present at one ply, so no weight
fixes it.

### Traps found along the way, worth not repeating

- **A leak test that could not fail.** `observe`'s test scanned `JSON.stringify(view)` for rival
  card ids — but the zones are `Tracker`s built on `Map`, and `JSON.stringify(new Map())` is `{}`.
  A projection leaking every hand passed clean. Anything asserting over engine state must walk Maps
  by hand.
- **Intent flapped through `contest`.** It read my own metric, so *spending* Material lowered my
  appetite for the Tycoon I was spending it on, between two actions of one turn. The rule is sharper
  than "do not read resources": intent must not move across **my own** actions, so rivals' positions
  are safe to read and mine are not.
- **A React store that emitted without changing.** `setBotMode` updated state and emitted, but
  `getSnapshot` returned the unchanged `result`, so `useSyncExternalStore` reused the render and
  take-over silently did nothing. Presentation state needs its own primitive snapshot.
- **One weight is knowingly untested.** The "already declared is stickier" multiplier fails no test
  when removed, because declaring also moves the payout term. An isolating test was written, passed
  for an unrelated reason, and was deleted rather than kept — it is flagged in the source.

## 2g. The arena, and what it measured

Step 6 of section 5, built before V2 exactly as sequenced. `packages/engine/src/ai/arena.ts` plus
`npm run arena`; the fast seeded properties live in `test/arena.test.ts`.

```bash
npm run arena -- --games 40 --seats heuristic,trivial,trivial,trivial
```

Per bot it reports **wins**, **outright wins**, **mean rank** and **mean power**, aggregated across
the seats that bot played. Four numbers rather than one because a win rate at four seats is thin,
and because two of them exist to stop the report lying:

- **Seats rotate between games.** Seat order matters in Arcs, so a fixed assignment measures the
  seat. A game count that is not a multiple of the seat count is reported as unbalanced rather than
  quietly averaged.
- **Outright wins are separated from tie-break wins.** `performCheckWin` reduces over
  `state.factions` keeping the first on equality, so when nobody scores the first seat "wins" every
  game. Without that split, four bots doing nothing would read as one bot at 100%.

### It found a livelock on its first real run

`heuristicBot` never finished a game: twenty thousand actions, still in chapter one, swapping two
resources back and forth. `valueOf` prices resources by type and never by slot, so every swap scored
*exactly* what `Done` scored, and the first-offered tie-break picked a swap. Forever.

**No pure position-scoring bot can escape that** — identical position, identical choice, by
definition of purity. So the fix could not be a weight; it had to be information, and the only thing
distinguishing a swap from `Done` is that one leaves you facing the same question. The harness holds
the continuation and the bot does not, so `Lookahead` now returns a `Probe` carrying `repeats`, and a
repeating action must **strictly improve** the position to be eligible at all. Termination is then a
property rather than a hope: every repeat raises a bounded quantity.

Three attempts at that were wrong, and each is worth not repeating:

1. **Tie-breaking toward progress.** Not enough. The options that *did* make progress placed the
   arriving token by discarding something, so they scored strictly lower — the swaps were not tied
   for best, they were best.
2. **"Have I seen this question before?"** Over-fires. `Done` returns to the Prelude, which has also
   been asked, so it condemned the only way out as hard as the loop. Both re-enter; only one goes
   backwards. Comparing *positions in the turn* separates them — unwinding to an earlier question is
   how a sub-decision ends.
3. **Resetting the history when the acting seat changes.** Not a turn boundary. A faction whose turn
   ends a round then *leads* the next, so two of its turns run back to back with nobody asked in
   between. `stepBot` now derives the boundary from the state itself, so no caller can get it wrong
   — which two of them, including a throwaway probe, already had.

A livelock presents as **slowness, not failure**: deleting the fix and re-running the tests did not
fail them, it hung for ten minutes. Hence `stuckAfter`, and hence the tests carry an explicit bound.

### The measurements

40 games each, seats rotated. Four equal seats would win 25%.

| matchup | bot | wins | outright | rank | power |
| --- | --- | --- | --- | --- | --- |
| heuristic v 3 trivial | heuristic-v1 | 73% | 73% | 1.35 | 28.3 |
| | trivial | 9% | 9% | 2.81 | 8.6 |
| 2 heuristic v 2 trivial | heuristic-v1 | 38% | 38% | 1.90 | 21.3 |
| | trivial | 13% | 10% | 2.96 | 11.1 |
| mirror (4 heuristic) | heuristic-v1 | 25% | **9%** | 1.69 | **2.2** |

**V1 beats the trivial bot convincingly**, which section 2f set as the bar it had to clear.

### The passing bug is not fixed — it was hidden

The mirror row is the finding. Four heuristic bots produce **89 decisions per game against ~720**,
**2.2 mean power**, and wins that are 91% faction-order tie-breaks. Counting what they actually
choose settles the mechanism:

```
74 decisions:  32 turn/pass   4 turn/lead   8 action/take   ...
```

**Eight passes for every lead.** The bot barely ever leads; it follows other people's cards and
plays those pips competently, which is why it looks strong against a trivial bot that keeps leading
and why the 1v3 number is flattering. Put four of them together and nobody starts a round.

This is section 2f's diagnosis confirmed rather than removed: one-ply lookahead after "lead a card"
lands mid-turn, before the board has moved, so the card's cost is visible and its payoff is not. The
loop-breaking made games *finish*; it did not give the evaluator sight of a lead's payoff.

It also settles the ranking that 2f could not do by eye:

- **Option 1, the arena.** Done. It is the only reason we know the 73% was flattering.
- **Option 2, look past the lead.** Now the cheap thing to try, and cheap to *judge* — the mirror
  match is a direct read of whether the bot will lead, and the pass:lead ratio is the metric.
- **Option 3, V2 rollouts.** Still the designed answer, and now measurable against a baseline
  instead of against an impression.

### Worth knowing before the next change

- **Run the mirror, not just 1v3.** A bot that free-rides on opponents who play scores well against
  a bot that plays badly. Only the mirror exposes a strategy that cannot start a game.
- **Mean power is the honest number.** Wins and rank both looked respectable in the mirror (25%,
  1.69) for four bots that did almost nothing.
- **The browser still runs `trivialBot`.** `store.ts` was never switched to the heuristic bot, so
  the panel demonstrates plumbing rather than play.
- **Games are cheap**: ~25ms for a trivial game, ~600ms with one heuristic seat. Hundreds of games
  per run is affordable, so no result here needs to rest on a small sample.

## 2h. Fixing the lead decision

Section 5 step 7, and the fix section 2g's mirror match made measurable.

### The bug was a blind spot, not a weight

Leading a card costs a card — which `valueOf` charges 0.15 of tempo for — and buys three actions,
which **nothing counted**. Pips are not in the state; they live on the continuation (section 1.5),
so `valueOf` structurally cannot see them. Every card therefore scored below `Pass`.

Two changes, and the first is useless without the second:

1. **`settle`** advances a probed position past the optional steps between choosing a card and
   spending its pips — declining the declare prompt and the Prelude — so every candidate is scored
   at the same point in the turn. Candidates were previously compared *at different moments*:
   `Pass` after your turn, a card three decisions before yours had happened.
2. **`Probe.actionsAhead`** reports the pips waiting at that horizon, and `heuristicBot` prices them
   at `PIP_VALUE = 0.5`.

Settling alone changed nothing at all — measured, not assumed. The board has not moved at the pip
ask either, so the position looks identical until the pips themselves are priced.

**This is honestly no longer one-ply.** It is one decision evaluated at a comparable horizon, which
is what section 2f option 2 proposed; calling it one-ply would be a fiction.

### What it did

Three-player Frontiers, 12 games, and the four-player runs beside them:

| | before | after |
| --- | --- | --- |
| 3 heuristic — mean power | 2.5 | **16.7** |
| 3 heuristic — decisions/game | 86 | **836** |
| 3 heuristic — outright wins | 8% | **31%** |
| 1 heuristic v 2 trivial — wins | 58% | **100%** |
| 1 heuristic v 2 trivial — mean power | 24.2 | **33.9** |
| 4 heuristic — mean power | 2.2 | **13.3** |
| pass : lead in a mirror | 32 : 4 | **72 : 71** |

The mirror now out-scores three trivial bots (16.7 against 10.7), which is the comparison that
matters — a bot that free-rides on opponents who lead can beat the trivial bot without being able to
play a game.

### The trap, worth not repeating

Pricing pips **brought the livelock straight back**, because the progress gate compared the
pip-inclusive score against `here`, which has no pip term. Every candidate then looked like an
improvement and the gate never fired. The gate asks "did that achieve anything", so it must compare
board value with board value — pips still to spend are potential, not achievement. It is gated on
`gained` and ranked on `score`, and the mutation that conflates them is covered.

A second, milder one: fixing the lead changed which sub-decisions the bot enters, and the unwind
test stopped finding its case on seed 1. Its own "did this test verify anything" guard caught that
rather than the test quietly passing — it now sweeps seeds.

### Still open

- `PIP_VALUE` is a flat rate, and a pip is worth what you do with it. Build and Move are not the
  same thing. This is the cheap answer; the honest one is a rollout.
- `settle` declines optional steps rather than playing them, so a card whose value is the *declare*
  it enables is still undervalued.
- The browser still runs `trivialBot` — switching `store.ts` is now worth doing.

## 2i. A decision is final

Watching a game in the browser raised a question the arena had not asked: the fleets were huge and
almost nothing was fighting. Counted rather than guessed, across one three-player game:

| | battles started | dice rolled | cancels |
| --- | --- | --- | --- |
| heuristic | 19 | **4** | **31** |
| trivial | 28 | 28 | 0 |

**The pip term was paying the bot to run away.** An action landing mid-battle has no pip ask to
read, so `actionsAhead` reported 0 for every roll, while the `Cancel` beside it returned to the pip
ask and reported 1 — half a pip for abandoning the fight. `actionsAhead` of zero means "cannot
tell" as often as it means "nothing left", and nothing distinguished the two.

**Rollbacks are now excluded from the candidate set before anything is weighed.** Cancel exists for
a human who clicked into the battle screen and changed their mind; it is an interface affordance,
not a move.

Keyed on the **label**, because the type cannot tell them apart: `action/skip` is `Cancel` when it
abandons an action and `Done` or `Stop here` when it completes one, and a leader's exit is `Cancel`
before it places anything and `Done` after. The label is the distinction the engine actually draws.

**Pricing them differently was tried first and was measurably worse** — zeroing the pip credit on any
action that unwinds cost 3 mean power a game (19.6 against 22.8), because the same adjustment docked
the legitimate `Done` that ends a sub-decision and returns to spend pips. Excluding the affordance
is both simpler and stronger, so the `unwinds` flag was removed rather than kept.

| three-player, 12 games | trivial | heuristic |
| --- | --- | --- |
| mean power | 10.7 | **22.8** |
| power scored by everyone | 32.0 | **68.3** |
| battles started : rolled | 28 : 28 | **20 : 20** |
| v two trivial — wins / power | — | **100% / 33.7** |

## 2j. Choosing which action to take

The court work (section 2i's successor) went in and the bot still secured nothing — offered Secure
15 times a game, taken 0. Reading the scores rather than reasoning about them found why:

```
8.267  Battle
8.267  Move
8.267  Secure
7.267  End turn (forfeit 2)
CHOSE Battle
```

**Identical, to three decimal places.** Every standard action leads to a *sub-ask* — which system,
which ships, which card — where the board has not moved. So they tie, and offer order decides. The
bot battled because Battle is listed first, and never secured because Secure never is.

The same blind spot for the fourth time, and the one that could not take another targeted term:

| blind spot | symptom | fix |
| --- | --- | --- |
| pips a card buys | never led | priced pips |
| a battle in progress | cancelled 31 of 35 | excluded rollbacks |
| agents toward securing | never played the court | priced claims |
| **which action to take** | **offer order decided** | **resolve the sub-flow** |

### The fix

`settle` now **resolves** a sub-flow instead of stopping at it, using `bot.decide` one ply deep. The
distinction it draws is between two things that both look like "another ask":

- **Optional steps are still declined** — the declare prompt, the Prelude. The bot will be asked
  those for real and can evaluate them then, so choosing here would pre-empt a decision with a guess.
- **Sub-flows are resolved.** "Battle — choose a system" is not a separate decision, it is the rest
  of the one being scored.

Reusing `bot.decide` keeps the two consistent — a bot that would choose this target for real chooses
it here — and costs no new interface. The inner lookahead deliberately does **not** settle again:
otherwise scoring one candidate resolves a sub-flow whose every candidate resolves a sub-flow, and
the work compounds.

### What it did

| three-player, 12 games | before | after |
| --- | --- | --- |
| v two trivial — mean power | 33.7 | **38.3** |
| mirror — mean power | 24.4 | 24.5 |
| secures per game | 0 | 2 |
| influences per game | 11 | 16 |
| runtime, mirror | 12.7s | 44.4s |

**Head-to-head it is a clear gain; the mirror barely moves.** Worth stating plainly rather than
quoting the good number alone: when every seat plays the same way, better action selection cancels
out. The honest read is that the bot now converts an advantage it already had.

The cost is ~3.5x per decision. Acceptable for the arena and invisible at UI pacing, but it is the
budget V2's rollouts would want, so the two will have to be sized against each other.

> **Corrected (section 22): the fix never reached the pip menu.** `settle` returns as soon as the
> position shows pips still to spend, and every sub-ask reached from the pip menu carries a `then`
> back to `turn/pips` — so for Move, Build, Tax, Influence, Secure and Battle bought with a pip, the
> resolution described above is never reached. The `then` shapes were already in place when this
> landed. In instrumented games 97-98% of pip menus still go to the first offer at an exact tie, and
> Secure is never chosen from one. The secures this section counted came through the Relic Prelude
> spend, whose sub-flow has no pip continuation and *is* resolved. The arena test written to guard
> this fix passes for the same reason, and now says so.

## 2k. The bot could see the dice

Asked what V2 would add over V1, checking the answer turned up something worse than a gap: **the
lookahead could see the roll that was about to happen.**

```
[Battle blue in 1-Arrow — choose dice]
   Roll 1S 1A 0R  -> 2 hits, 0 self   <- CHOSE
   Roll 3S 0A 0R  -> 1 hits, 0 self
```

It took two dice over three. More dice is strictly more expected hits, so no honest evaluator does
that — it picked the pool whose *particular* roll came up better.

### Why, and why it is not sloppiness

`state.rng` is a seeded generator carried in the state, which is what makes the journal replayable
and gives undo, save and load for free (docs/01). `advance` is pure, so it returns a new state with
the generator moved and leaves the original alone. Every candidate was therefore probed from the
**same** generator and returned exactly what that choice would produce — and committing it
reproduced the roll, because the real generator had never moved.

Nothing reached into hidden state. `ObservedState` correctly hides rivals' hands and strips `rng`.
The bot just asked a deterministic engine what would happen, and it was told the truth about the
future. **The hidden-information side was closed and the randomness side was open** — the same trap
docs/03 flags in HRF, arriving through the other door.

It was also worse than choosing dice well: `settle` resolves battles while scoring other candidates,
so the bot chose **whether to attack at all** knowing how the fight would go.

### The fix

Probes run on a **derived generator**, seeded from the journal rather than from `state.rng` — so it
is reproducible on any client holding the same journal, which multiplayer needs, and independent of
the roll that will really happen. Where randomness is actually consumed (detected by the generator
having moved, not by guessing from the action type) the harness takes **five samples** and the bot
averages over them.

One sample would have removed the cheating and replaced it with noise: choosing a pool off a single
imaginary roll is worse than a human choosing by odds. Averaging is what turns it back into a
judgement about odds. Every candidate is sampled with the *same* salts — common random numbers — so
a real difference between options shows through the noise.

### What it cost

| three-player, 12 games | oracle | honest |
| --- | --- | --- |
| mirror — mean power | 24.5 | **22.6** |
| v two trivial — mean power | 38.3 | **36.7** |
| runtime, mirror | 44s | 120s |

**Strength drops, and that is the number becoming true rather than the bot getting worse.** Every
figure recorded before this section was inflated in battle-heavy play; the ones here are the first
that mean anything.

The cost is real: sampling multiplies the already-3.5x sub-flow resolution wherever dice are
involved. That is now the binding constraint on V2's rollout budget, and section 3's re-measurement
should be done against these numbers rather than the original 0.044ms.

## 3. V2 — rollouts

**Built.** `rollout.ts` plus the playout driver in `play.ts`. What follows is the plan as written;
section 3a records what it actually does and what the arena says about it.

Extends V1's loop rather than replacing it, exactly as docs/03 section 2 promises.

- `chooseAction` gains a rollout evaluator: from each candidate, play to a horizon with `PolicyFn`
  on both sides, score with `ValueFn`, average.
- **Budget by time, not by count.** At ~9ms a rollout the affordable number varies by machine and by
  how deep the game is; a wall-clock budget degrades gracefully where a fixed count does not.
- **Randomness must come from a journal-derived stream**, never `Math.random()` — the multiplayer
  determinism constraint (docs/03 section 9a), and much cheaper to adopt now than to retrofit.
- Copy what docs/03 section 4.2 says HRF got right; the divergences in 4.3 stand.

**Re-measure before starting.** The 9ms figure is from today's `Tracker`. If it has not moved, V2 is
worth doing at ~100 rollouts; if the copy cost has grown, fix `Tracker` first.

## 3a. V2 as built, and what it is worth

### Re-measured first, as section 3 requires

```
engine        0.049 ms/action   (was 0.044 — Tracker has not regressed)
full game     ~24 ms as one playout
V1 decision   4.05 ms           (settle + sub-flow resolution + dice sampling)
```

A game is ~700 decisions, so rolling out *every* decision is minutes per game. The original plan's
"~100 rollouts per decision" was costed before `settle`, sub-flow resolution and dice sampling
existed, and it is no longer affordable.

### So it rolls out one decision, not all of them

**Only the card play** — lead, pivot, copy, surpass, pass. That is the highest-weight decision in the
game (section 2d.1) and the last one V1 still settles with a flat `PIP_VALUE`. Everything downstream
V1 already resolves by playing it out a ply (section 2j), so a rollout adds far less there. ~70 of a
game's ~700 decisions, and the cost lands where the plan wanted it.

Everything else delegates to `heuristicBot` — the shape docs/03 section 2 argues for: search where
it pays, evaluate where it does not.

`Rollout` is the V2 counterpart of `Lookahead` and is split for the same reason: a playout has to
*drive the engine*, and only the harness holds the full state. The harness plays, the bot judges.

### The honest weakness

Playouts run on **`trivialBot`** — first legal action — because a stronger policy costs a lookahead
per step and multiplies the playout by the branching factor. `trivialBot` is not merely weak, it is
**biased**: it takes whatever the engine offers first.

That bias is measurable and it is not subtle. At `lookaheadTurns: 0` the bot **passes**, because
passing ends the turn immediately and is scored at once, while leading hands the pips to `trivialBot`
to waste. Deeper horizons dilute it — every seat's turn is played equally badly — and at 2 turns the
same position is played rather than passed. **A rollout is only as good as the policy inside it**,
and this one is poor.

### Two traps found in the building

- **The options were decorative.** `stepBot` hardcoded `DEFAULT_ROLLOUT` and ignored what
  `rolloutBot(...)` was constructed with, so every configuration played identically — and an arena
  match between "depth 0" and "depth 2" was two copies of the same bot. Fixed by passing the options
  through `Rollout`, where they belong: how deep to look is a bot's policy, not the harness's.
- **A guard that could not fail.** The harness also tested `isCardPlay` before calling the bot, which
  made the bot's own guard unreachable — a mutation deleting it passed every test. The harness now
  offers rollouts at every ask and the bot decides where to spend them, which is both better layering
  and a live check.

### What the arena says — and the measurement lesson

The first comparison looked decisive:

| 3-player, 12 games | wins | rank | power |
| --- | --- | --- | --- |
| rollout-v2 | 50% | 1.58 | 26.8 |
| heuristic-v1 (x2 seats) | 25% | 2.17 | 21.9 |

On a 33% baseline that reads as a clear win for V2. **It is not yet evidence.**

The run that showed why was meant to compare horizons: `depth 2` against `depth 0` against V1. It
came back with depth-2 on **0% wins** and depth-0 on 42% — a colossal gap. Except the options were
being ignored at the time, so *both rollout bots were byte-identical configurations*. Two copies of
the same bot, over 12 games with seats rotated, scored 0% and 42%.

**That is the noise floor, and it is enormous.** Run deliberately at 30 games — two identical
configurations under different names, seats rotated, plus V1:

| 3-player, 30 games | wins | outright | rank | power |
| --- | --- | --- | --- | --- |
| heuristic-v1 | 47% | 47% | 1.63 | 27.0 |
| rollout-twin | 37% | 33% | 1.90 | 25.5 |
| rollout-v2 *(identical to the twin)* | 17% | 13% | 2.40 | 16.6 |

**The bottom two rows are the same bot.** Thirty games apart them by 20 points of win rate and 9
points of mean power — so a 20-point gap between two *different* bots means nothing at this sample
size, and the 10-point gap by which V1 leads here means nothing either.

Note also that this run and the 12-game run above disagree about whether V2 beats V1. That is not a
puzzle to resolve; it is what two draws from a distribution this wide look like.

Every figure in this document from a 12-game run — the 50/25 above, and the comparisons in sections
2h through 2j — is a sample far too small for the confidence its presentation implies. They may all
be right. None of them is *shown*.

Two things follow, and they are more valuable than the V2 result itself:

1. **Report a noise floor beside every comparison.** A bot against a copy of itself, and the spread
   between them, is what a difference has to exceed before it means anything. It costs one extra
   arena run. Nothing in section 2 did it, which is why section 2's numbers have to be treated as
   provisional rather than as results.
2. **Games have to get much cheaper before any tuning can proceed.** The run above took **10
   minutes** for 30 games, and 30 is demonstrably not enough. Hundreds are needed, and weight tuning
   needs many such runs — which is hours per question at the current speed.

   Arena games are completely independent, and the engine already promises it runs in a Worker
   (`index.ts`). **Parallelising arena games across worker threads is now the highest-value change
   available** — higher than any weight, than V3, and than further work on V2, because it is what
   makes every other question answerable. The per-game inputs and outputs are tiny (`{board,
   factions, seed, seats}` in, a `GameOutcome` out), so it needs no engine changes and no state
   serialization. The other half of the same problem is `Tracker` copying whole `Map`s on update
   (section 1): threads multiply throughput, structural sharing would divide the cost.

The accurate summary of V2 today: **built, honest, and of unproven value.** It is not that V2 failed
— it is that the instrument cannot yet measure it.

## 3c. The arena, parallelised — and what the noise floor actually is

### Parallel

`npm run arena -- --games 120 --jobs 12`. Games are independent and nothing large crosses a process
boundary, so shards pick games **by index** using the same `seatsForGame`/`seedForGame` as the serial
path. Outcomes land in a slot per index, so a report never depends on which shard finished first —
a serial and a parallel run of the same seed produce identical tables, verified directly.

**120 games in 228s against ~19s a game serially: about 8x on twelve cores.** A 38-minute run is now
four minutes.

Bots cross as **specs** (`{kind:'rollout', samples, …}`) rather than closures, with ids sent
explicitly — the first version derived ids in the shard and gave both noise-floor twins the same
name, printing one row with zero games beside another that silently double-counted.

### The instrument is fair; the game is just loud

Two runs of identical rollout configurations finished 12 and 14 points of win rate apart, twice in
the same direction, which looked like harness bias. The decisive test is exact rather than
statistical: **with every seat playing the same bot and the seed held across a rotation, the games of
one rotation are permutations of a single game** — relabelling who sits where cannot change what
happens — so the aggregate must be identical to the last digit.

| 120 games, three identical bots | wins | rank | power |
| --- | --- | --- | --- |
| heuristic-v1 | 33% | 1.98 | 23.7 |
| heuristic-v1 [twin] | 33% | 1.98 | 23.7 |

**The arena is unbiased.** The earlier gaps were the variance of Arcs itself, showing through a
three-player game where one of the three seats differed. That symmetry is now a test, so any
deviation is a bug in rotation, seeding or aggregation rather than a bad sample.

Also fixed on the way: seeds now **hold across a rotation** instead of advancing with it. Advancing
together confounds them — each bot plays each seat equally often but always on a *different* set of
boards, so setup luck never cancels.

### What this means for every number in this document

A three-player Arcs game is high-variance, and 120 games still leaves a floor of roughly **±12 points
of win rate** when a genuine difference exists in the field. So:

- **V2 is indistinguishable from V1.** 120 games: V1 38% / 25.0 power, V2 37% / 24.9. Not "V2 is
  worse" — genuinely no measurable difference.
- Every 12-game figure in section 2 remains provisional. The **behavioural** counts stand on their
  own — 32:4 to 72:71 pass:lead, 31 cancels to 0, 0 secures to 2 — because those are direct counts
  of what the bot does, not win rates. The **power deltas** are not established.
- Detecting a small edge needs many hundreds of games. At ~2s a game parallel that is now minutes
  rather than hours, which is exactly what the parallelism was for.

## 3d. Fixing the playout policy — and what it did not fix

V2's playouts ran on `trivialBot`: first legal action. Not merely weak but **biased** — it never
taxes deliberately, never builds toward anything, and passes whenever passing is offered first. A
rollout therefore scored the position an arbitrary continuation reaches, which was the leading
explanation for V2 being indistinguishable from V1.

### The obvious fix is unaffordable, measured

Greedy on `valueOf` — the same function the bot decides with — was written first. It needs an
`advance` and a full evaluation **per candidate per step**, roughly twenty thousand of each per card
play. **A single three-player game did not finish in ten minutes.**

That is the standard trap with playout policies: they run tens of thousands of times per decision,
so they must be cheap in a way a decision procedure need not be.

### What replaced it

`playoutChoice` — an ordered preference over action *types*, needing no lookahead at all: build and
tax first, finish battles already started, ordinary board play, and play a card rather than pass.
Crude, but it encodes the two things `trivialBot` got wrong.

Cost with it: 24s a game at `(samples 4, turns 2)`, against ~14s before — about 1.6x.

### It did not make V2 better

| 3-player, 120 games | wins | rank | power |
| --- | --- | --- | --- |
| rollout-v2(4x2) | 43% | 1.78 | 25.6 |
| heuristic-v1 | 35% | 1.86 | 25.4 |
| rollout-v2(4x2) **[twin]** | 22% | 2.26 | 19.8 |

The twins are the same bot: **21 points apart**, against the 8 points by which V2 leads V1. Averaging
the two identical instances — the best estimate of V2's true strength — gives 32.5% and 22.7 power
against V1's 35% and 25.4. **No measurable difference, again.**

### The diagnosis this points at

A rollout adds information only if the playout reveals something the evaluator cannot already see.
Ours runs **two turns** and is then scored by **the same `valueOf`** the bot would have used
directly — so it is largely a noisy re-measurement of the evaluator rather than new evidence.
Averaging four samples reduces that noise; it does not add information.

Two candidates follow, and the arena can now settle them:

1. **Much longer horizons** — to chapter end, where ambitions actually score. That is where the
   payoff a static evaluator cannot see genuinely lives. Expensive, and the reason `maxSteps` and
   the cost measurements exist.
2. **Rollouts are the wrong lever for this game** and the evaluator is what needs the work — in
   which case the honest next step is learning its weights rather than arguing them.

What is *not* worth doing is another round of hand-tuning against 120-game samples that cannot
resolve 8 points.

## 3e. The chapter-end horizon, and the verdict on rollouts

Section 3d's diagnosis was that a two-turn playout scored by the same `valueOf` is a noisy
re-measurement of the evaluator rather than new evidence. The obvious test is to play to **chapter
end**, where the ambitions have actually scored and `power` is realised — the one thing a static
evaluator can only guess at through its standing term.

Cheaper than expected: 14s a game at four samples, against 24s for the two-turn horizon, because a
playout that ends at the chapter boundary often ends sooner than two full turns.

| 3-player, 120 games | wins | rank | power |
| --- | --- | --- | --- |
| heuristic-v1 | 39% | 1.80 | **26.1** |
| rollout-v2(4xchapter) | 37% | 1.93 | 22.7 |
| rollout-v2(4xchapter) **[twin]** | 24% | 2.23 | 19.4 |

Twins 13 points apart; V1 leads the better twin by 2. **Still inside the noise on win rate.**

### The signal that does survive three runs

Win rate is too noisy to rank these bots, but **mean power is steadier**, and the same pattern shows
up in every configuration tried:

| 120 games, V1 vs the average of two identical rollout instances | V1 power | rollout power |
| --- | --- | --- |
| 2 turns, `trivialBot` playouts | 25.0 | 22.9 |
| 2 turns, `playoutChoice` | 25.4 | 22.7 |
| chapter end, `playoutChoice` | 26.1 | 21.1 |

**Three independent runs, three different rollout configurations, and V1 scores more power in all
of them.** The gap at chapter end (5.0) is larger than the twins' own power gap (3.3), which is the
only place any of this clears its noise floor — and it points the wrong way for V2.

### The verdict

Rollouts as constructed here are **not better than the one-ply heuristic, and are probably slightly
worse.** Three horizons and two playout policies did not change that.

The likeliest reason is that a crude playout policy makes the simulated future *biased*, not merely
noisy — and a biased estimate can be worse than evaluating the position directly. V1 meanwhile
already looks one action ahead using the **real** bot's judgement (`settle` and sub-flow resolution,
section 2j). Put plainly: **short lookahead with a good policy beats long lookahead with a bad one**,
and the budget does not allow a good policy inside a playout — that was measured, not assumed
(section 3d: greedy-on-`valueOf` playouts could not finish one game in ten minutes).

So the honest conclusion is that section 3d's second candidate is the live one: **rollouts are the
wrong lever for this game at this budget, and the evaluator is what needs the work.** The code stays
— it is tested, it is honest, and `--seats rollout:4:chapter` makes it a one-line experiment if the
evaluator or the playout budget ever changes — but it should not be the next place effort goes.

What that leaves, in order: the evaluator's blind spots are known and cheap to describe (income is
invisible, planet types are unread, card suits are unread — section 2's worked examples), and its
weights have never been fitted to anything. **Learning them from self-play is the step that replaces
arguing about them**, and it is now possible because the arena is fair, sharded and fast.

## 3f. Fitting the weights from self-play — and why it failed

Section 3e concluded the evaluator, not the search, was what needed work: every weight was chosen by
argument, and the arena's noise floor makes "change a weight, run the arena" hopeless at one bit of
signal per game.

### What was built

- **`valueOf` split into features and weights.** It is now explicitly a dot product: `featuresOf`
  returns the sixteen quantities a position presents, `WEIGHTS` holds the scales. Behaviour-preserving
  (the whole suite passes unchanged), and it is what makes fitting possible at all.
- **`npm run fit`** — self-play collection, sharded like the arena, then ridge regression.
- **`heuristicBotWith(weights)`** and `--seats heuristic:fitted`, so a fitted set can be played
  against the hand-set one in the same match.

The target is **final power**, which is exactly what `valueOf`'s docstring claims each term measures.
Every sampled position of every faction is a row, so 150 games gave 28,488 — against one bit per game
from a win-rate comparison.

### It fits, weakly

| 150 games, 28,488 rows | RMSE |
| --- | --- |
| held-out | 10.64 |
| predicting the mean | 11.84 |

About 19% of variance explained. Real, but weak.

### And the resulting bot is far worse

| 120 games | wins | rank | power |
| --- | --- | --- | --- |
| heuristic-v1 (hand-set) | **64%** | 1.48 | **29.8** |
| heuristic-fitted | 18% | 2.20 | 19.2 |
| heuristic-fitted **[twin]** | 18% | 2.25 | 20.0 |

The twins agree to the point (18% and 18%, 19.2 and 20.0), so the noise floor here is near zero and
the 46-point gap is real. **The hand-set weights are dramatically better than the fitted ones.**

### Why, and it is not a bug

The regression learned **correlations, not action values**. Look at what it produced:

| feature | hand | fitted |
| --- | --- | --- |
| weapons | 0.25 | **−1.59** |
| trophies | 0.30 | **−0.26** |
| courtSecured | 1.00 | **−0.20** |
| cities | 2.00 | 0.31 |

Holding weapons predicts losing — because the players holding weapons are the ones in trouble.
Trophies predict losing because having trophies means having fought. Cities barely predict anything
because in self-play *everyone* builds them, so they do not separate winners from losers. Fitted
greedily, the bot then throws weapons away and avoids the court.

This is the standard confound of regression on observational data from a single policy: with a lossy
feature projection the coefficients absorb "this is a marker of being behind" rather than "this
causes winning". A quantity can be an excellent predictor of the outcome and a terrible guide to
action, and choosing actions is the only thing the evaluator is for.

### Iterating does not rescue it — tried, section 3g

The first item below was the obvious candidate and was tested. It does not help.

### What would actually be needed

One-shot regression on a fixed policy's trajectories is not policy iteration. Doing this properly
means some of:

1. ~~**Iterating** — fit, play with the fitted weights, refit.~~ **Tried; see section 3g.**
2. **Learning from choices rather than states** — an advantage or TD target, so a weight answers
   "does taking this help" instead of "do winners tend to have this".
3. **Regularising toward the hand-set weights** rather than toward zero, so evidence has to overcome
   a prior rather than start from nothing.
4. **Sign constraints** on features where the game's rules settle the direction: a city is not bad.

### The one unambiguous win

This is the **first arena result all session decisively outside the noise floor** — 46 points, with
identical twins agreeing exactly. That matters beyond the experiment: it shows the arena *can* detect
a real difference when one exists, so the earlier "no measurable difference" verdicts on V2 were
genuine null results rather than an instrument failing to resolve anything.

The tooling stays. It is tested, sharded and reproducible, and every route above builds on it.

## 3g. Iterating the fit

`--iterations n` turns the single regression into policy iteration: each round's self-play games are
played with the previous round's weights, so round two learns from the positions round one's bot
actually reaches. That is the textbook loop — evaluate the policy, act greedily on the estimate,
repeat.

Three rounds, 90 games each:

| round | played with | rows | held-out R² |
| --- | --- | --- | --- |
| 1 | hand-set weights | 17,004 | 0.216 |
| 2 | round 1 weights | 19,236 | 0.189 |
| 3 | round 2 weights | 17,955 | **0.018** |

**The value estimate degrades toward nothing.** Each round trains on games played by a worse policy,
so the data gets less informative rather than more — the classic divergence of naive policy iteration
with function approximation and no improvement guarantee.

And the play does not recover:

| 90 games, vs hand-set | fitted wins | twin | hand-set wins |
| --- | --- | --- | --- |
| round 1 weights | 18% | 14% | **68%** |
| round 3 weights | 18% | 17% | **66%** |

**Flat at the floor.** Iterating changed the value estimate a great deal and the playing strength not
at all, because the strength was already at the bottom after one greedy step.

So the failure is not "too few iterations". It is the one section 3f named: regression on
observational features learns what *correlates* with winning under the policy that generated the
data, and iterating on a policy built from those correlations only produces worse data. The
remaining three routes — learning from choices rather than states, regularising toward the hand
weights rather than zero, and sign constraints where the rules settle the direction — all attack
that, and none of them is iteration.

Of those, **regularising toward the hand-set weights is the cheapest to try**: it is one line (ridge
toward a prior instead of toward zero), and it directly answers the failure mode, since evidence
would then have to overcome a working prior rather than build a policy from scratch out of
correlations.

## 3h. Regularising toward the hand-set weights

Section 3g's leftover: shrink the fit toward `WEIGHTS` rather than toward zero, so evidence has to
overcome a working prior instead of building a policy out of whatever correlations survive.

### A bug found on the way in

**Every fit in sections 3f and 3g was effectively unregularised.** The normal equations accumulate a
term per row, so against seventeen thousand rows a bare `ridge = 1` on the diagonal is a rounding
error. The strength is now expressed as a *fraction of the row count*, so `1` means "the prior counts
for as much as the data" and the number is comparable across runs of different sizes.

### The sweep

One collection, many fits — the games are the expensive part and the solve is instant, so every
strength is fitted from the same 22,650 rows and the comparison carries no extra sampling noise.

| ridge | held-out R² | cities | weapons | courtSecured |
| --- | --- | --- | --- | --- |
| 0 | **0.340** | 0.29 | −1.32 | −0.32 |
| 0.3 | 0.321 | 0.53 | −1.14 | −0.09 |
| 1 | 0.258 | 0.86 | −0.77 | 0.15 |
| 3 | 0.123 | 1.30 | −0.34 | 0.45 |
| ∞ | — | 2.00 | 0.25 | 1.00 |

It behaves exactly as designed: the dial runs continuously from the pure fit to the hand-set weights.
**R² prefers ridge 0** — unsurprising, since the prior is not the best predictor.

### What the arena says

| ridge | fitted | twin | hand-set | noise floor (twin gap) |
| --- | --- | --- | --- | --- |
| 0 (pure fit) | 18% | 14% | **68%** | 4 |
| 1 | 30% | 29% | **41%** | 1 |
| 3 | 26% | 40% | 34% | 14 |
| ∞ | — | — | — | *is* the hand weights |

**Strength recovers monotonically as the prior takes over, and never exceeds it.** At ridge 1 the
twins agree to a point and the hand-set weights still win by 11 — that gap is real. At ridge 3 the
twins are 14 apart and nothing is resolvable, which is the honest reading: indistinguishable from the
prior it has been shrunk into.

### The conclusion

Regularising limits the damage; it does not extract value. Together with sections 3f and 3g:

- **Prediction and action are different problems here.** The best predictor of final power (ridge 0,
  R² 0.34) is the *worst* player of the five configurations measured. That is the whole finding.
- The fitted signal is real — a third of the variance in final power — and it is nonetheless
  **useless for choosing moves**, because it is loaded with markers of being behind rather than
  causes of getting ahead.
- Three of the four routes from section 3f have now been tried: iterating (3g), regularising toward
  the prior (3h), and the plain fit (3f). None beats hand-set weights.

**What is left is the one that changes the target rather than the fit**: learn from *choices* — an
advantage or TD signal, where a weight answers "does taking this action help" rather than "do winners
tend to have this". That is the only remaining route that attacks the confound rather than damping
it, and it needs the collector to record decisions and counterfactuals rather than positions and
outcomes.

Worth saying plainly: **the hand-set weights have now survived four measured attempts to beat them.**
That is a stronger endorsement than they had before this work, and the tooling to challenge them
again is in place.

## 3i. Learning from choices — the right idea, blocked by variance

The last route from section 3f, and the only one that attacks the confound rather than damping it.
`fit-choices-collect.ts` **intervenes** instead of observing: at a decision, take two candidate
actions from the *same* position, play each to the end of the game, and label the pair by the
difference in final relative power.

That design is correct, and the reason is worth keeping. Everything about the position — who is
ahead, how the chapter is going, which markers are out — is identical in both branches, so it
**cancels in the difference**. A feature that merely marks being behind contributes equally to both
and drops out; only a feature that changes the outcome survives. This is exactly the confound that
made weapons fit at −1.59 in section 3f, and differencing removes it by construction.

### It produced no signal at all

| rows | held-out R² |
| --- | --- |
| 1,617 | −0.030 |
| 10,029 | **−0.002** |

Zero, and not for want of data — ten thousand interventions moved it from "slightly worse than
predicting the mean" to "exactly the mean".

And the arena agrees the weights are noise: 27% and 16% for two identical fitted instances against
the hand-set weights' 58%.

### Why: the label is far noisier than the effect

`R² ≈ 0` with `RMSE 9.62` means the label's own spread is about **9.6 power**. The effect being
measured — what one action is worth — is of order **half a power**. So each pair is a measurement
with roughly twenty times more noise than signal.

**Common random numbers did not save it, and the reason is instructive.** Both branches start from
the same generator, but two different actions consume draws at different rates, so the streams
desynchronise immediately and the branches are effectively independent after a few steps. CRN only
reduces variance while the draws stay aligned, and here they cannot.

Averaging playouts per branch would fix it, and the arithmetic says how much: to get the label's
noise down near the effect size needs `(9.6 / 0.5)² ≈ 370` playouts **per branch**. That is ~700 per
pair against two today — turning a five-minute collection into roughly thirty hours.

### Where this leaves the evaluator

Four routes tried, four measured, none beating hand-set weights:

| route | outcome |
| --- | --- |
| plain regression on returns (3f) | 18% vs 64% — learns correlations |
| iterating the fit (3g) | R² collapses 0.216 → 0.018; strength flat at the floor |
| regularising toward the prior (3h) | recovers monotonically toward the prior, never past it |
| learning from choices (3i) | correct design, no signal — label noise ~20x the effect |

The common thread is not the fitting. **Every route needs to say what an action was worth, and
nothing available can say it**: the playout policy is too weak to be a credible simulator of
consequences (section 3d), the game's own variance is enormous (section 3c — 12–21 points of win
rate at 120 games), and the effect of one action is small against both.

That is also why V2's rollouts failed (section 3e). It is one problem wearing different hats:
**there is no cheap, low-variance way to evaluate a candidate action in this game.**

### What would actually move it

Not more fitting. The two things that would change the picture:

1. **A much cheaper engine.** `Tracker` copies whole `Map`s per update (section 1). Structural
   sharing would cut the cost of every playout, and playout count is exactly what the variance
   arithmetic above is short of. This is the single highest-leverage change left, and it is a
   contained one behind one module.
2. **A stronger playout policy that is still cheap** — the thing section 3d could not afford. It
   makes each playout a better estimate rather than needing more of them.

Both attack the same bottleneck from opposite sides, and both are engineering rather than tuning.
Until one lands, **the hand-set weights stand, having now survived four measured attempts.**

### 3j. Slot armour — a widening that did *not* pay

The first thing to widen the evaluator's view and produce **no measurable gain**, which makes it the
most useful entry in this register: it is the counter-example to "widening always works".

**The idea, and it is sound.** A resource slot's printed key cost is what a Rival must spend to steal
from it — `offerRaid` prices each steal at `slotKeys(slot)` and skips any the raider cannot afford.
The board is uneven on purpose (`CITY_SLOT_KEYS` is `[3, 1, 1, 2, 1, 3]`, plus Ancient Holdings at
four), so the same token is far safer in one slot than another, and the best row puts what is worth
most where it is dearest to take. Nothing read the arrangement at all before this.

`resourcesGuarded` prices placement only — each held token's ambition-scaled worth times
`slotKeys - 1`, so the cheapest slot contributes nothing and holding more is not double-counted.
Switched on by `guardBot` (`GUARD_WEIGHTS`, 0.3); weight **0** in `WEIGHTS`, so the baseline is
untouched.

**The measurement, on expansion games (`--lore 3`), three players, seats rotated:**

| games | `guard` vs `baseline` | `guard` vs **its own twin** |
| --- | --- | --- |
| 120 | 16 points, 1.9 power | **16 points, 1.9 power** |
| 1000 | 2 points, 0.6 power | **2 points, 0.5 power** |

The effect equals the noise floor exactly, on both metrics, at both game counts. **There was never a
signal.** The sharpest illustration is inside the 120-game twin run, where the two *identical* bots
finished at 41% and 25% — straddling the opponent at 34%. Whichever twin you looked at, you could
have concluded the feature was a clear win or a clear loss.

**Kept anyway, at weight 0**, and the reason is worth stating precisely so it is not overclaimed
later. What is proven is narrow and does not need an arena: before this, *every ordering of a row
scored identically*, so the evaluator could not prefer a good arrangement — a blind spot, now closed
and pinned by `guard.test.ts`. What is **not** proven is that seeing it wins more games. Promoting
the weight needs evidence this run did not produce.

**The trap this entry exists to record.** The 120-game result was reported as favourable *before* its
twin was run — precisely the mistake the "always run a noise floor" rule at the top of this document
already warned about. Run the control in the same batch as the comparison, not after it looks good.

**One loose thread.** Games that fail to finish rose with the number of `guard` seats — 4/1000 with
one seat, 15/1000 with two. Suggestive rather than proven, since the seat rotation also changes which
games are played, but it hints that `guardBot` still reaches a cycle the arrange cap does not cover.
Seeds 247, 50, 218, 147 and 275 reproduce it.

### 3k. Lore activation — a widening that made the bot *worse*

Stronger than section 3j's null, and more useful: this one has a sign. Two variants, four runs of 999
games each with a matched twin control, and the feature loses every time.

**The idea.** The expansion's ten ambition-paired lore cards (lore19-28) do nothing until the
ambition they name is declared, by anyone (`loreActive`). Holding Tycoon's Ambition while nobody has
declared Tycoon is a card face-down. Two features rather than one — `loreArmed` for held-but-dormant,
`loreLive` for switched-on — because the bot values a declaration by valuing the position it leads
to, and declaring is exactly what converts armed to live. So `loreLive - loreArmed` is the pull
toward declaring what your lore wants, with no rule saying so. The mechanism works and is tested.

**The numbers**, `lore` vs two `contest` bots, expansion games, seats rotated:

| variant | vs `contest` | twin floor |
| --- | --- | --- |
| flat count (0.6 / 0.2) | −2 points, −0.6 to −1.0 power | 1 point, 0.2 power |
| scaled by `bias` | −2 to −3 points, −0.8 to −0.9 power | **0 points, 0.1 power** |

**The hypothesis that failed.** The flat version was thought to lose because a constant pull argues
with `feasibility` — the signal that judges whether an ambition is worth declaring, which these bots
already carry. Scaling each card by `bias(intent, itsAmbition)` should have made the card *amplify*
that judgement rather than override it. It changed nothing: the scaled variant lost by the same
margin, against the tightest floor yet measured. **The shape of the pull is not the problem.**

**What is left to suspect**, for anyone tempted to rebuild this:

  - **The weights are too large.** `loreLive` at 0.6 sits near a fresh ship. If a paired card is
    worth much less, the feature is mostly injecting error into an evaluator whose other terms are
    tuned. A weight sweep would test it — and is exactly the tuning this register says has never
    paid off here.
  - **The card is already priced, through its effects.** More likely, and the more interesting
    possibility. A live card's benefit reaches the evaluator anyway — as ships on the board, as
    actions taken more cheaply, as resources gained. Counting the card *as well* double-prices what
    is already visible. That would explain why no shape of the term helps: the information is not
    new, and the same lesson appears elsewhere in this register.

**Kept at weight 0**, inert, with the mechanism pinned by `lore-activation.test.ts`. What is proven
is only that the evaluator *can* distinguish a live card from a dormant one, which it could not
before. That it should *act* on the distinction is now measured false twice.

## 4. The goal layer — playing *toward* an ambition

Sections 3a-3i establish the direction by elimination: **every gain came from widening what the
evaluator can see, and every attempt to get strength from more search or better-fitted weights
failed.** This is a representation change, which is the side that has been paying.

### What the bot cannot currently represent

| requirement | what is missing |
| --- | --- |
| pick an ambition it *can work toward* | **Capacity.** `metric('Tycoon')` is Material+Fuel *held now*; nothing projects income. |
| act to advance it | `intent` biases weights, but nothing knows *which actions generate the resource*. |
| deny rivals theirs | Implicit only, through `mine − best`. No notion of "blue is 2 Relics from locking Keeper". |
| decide whether to win initiative in order to declare | Not representable: initiative, lead-card strength and declare-enabling cards are invisible. |

The worked examples in section 2 make the first concrete: a bot with three cities on Material planets
and two Administration cards will not push for Tycoon, because **nothing it looks at can see either
fact**. `planetResource(state, system)` supplies the first and the hand supplies the second; neither
is read anywhere in `ai/`.

### The constraint that shapes all of it

**Goals must be derived, never remembered** (section 2b). A remembered plan dies on reload, and in
multiplayer two clients holding different plans fork the game by who posted first.

That is less limiting than it sounds: **the journal is shared**, so a plan derived from
`(state, journal)` is deterministic, reproducible on any client and survives reload. What is
forbidden is bot-local memory, not richness.

The second half of 2b still binds too: intent must not move *within* a turn, or the bot argues with
itself between two of its own actions. Reading **capacity** (cities, planet types, hand suits)
rather than **holdings** respects that, because capacity barely moves inside a turn — which is
precisely why the original design read structure instead of resources.

### The order

1. **Income projection.** `planetResource` for my cities plus hand suits, into expected resources per
   ambition by chapter end. Smallest change, fixes the worked example, unblocks the rest.
2. **Feasibility replaces `fitness` in `intentFor`** — "what can I actually get by chapter end
   against what rivals can" instead of today's structural proxy.
3. **Declare-readiness as a visible term** — initiative, lead strength, enabling cards. This is what
   makes "is winning initiative worth it?" answerable at all.
4. **Explicit denial** — rival proximity to locking an ambition, as its own term rather than only
   through the relative subtraction.

### Step 1 done: income projection — built, safe, and barely moves anything

`incomeFor` counts **cities standing on planets that produce the resource an ambition scores**, and
`planetResource` was widened to take the narrowest thing that answers the question so the AI reads
the rules rather than re-implementing them.

**Structure only, deliberately.** Holding Administration is exactly what lets you tax, and reading
card suits is therefore the tempting version — but a hand changes *during* a turn, so that estimate
would fall the moment a card was played and the bot would contradict itself between two of its own
actions (section 2b). Cities and planets barely move within a turn. There is a test for it.

Carried as two features at **weight zero**, so `heuristicBot` — the frozen baseline — is byte
identical and the golden game still passes. `goalBot` differs from it by exactly two numbers.

| 120 games | wins | rank | power |
| --- | --- | --- | --- |
| goal-income | 36% | 1.93 | 22.8 |
| baseline | 33% | 1.98 | 22.2 |
| goal-income **[twin]** | 32% | 2.03 | 22.2 |

Twins 4 points apart — an unusually tight floor, because all three bots are nearly the same — and
the goal bot's average is 34% against 33%. **No measurable difference.** Notably, also no harm:
unlike every fitted weight set, this does not make the bot worse.

The behavioural check is more informative than the match, as expected:

| bot | declares matching its top-income ambition |
| --- | --- |
| baseline | 38% |
| income at 0.9 | 41% |
| income at 3.0 | 44% |
| income at 10 | 43% |

**It works, and it saturates almost immediately.** Ten times the weight buys nothing over three, so
this is not a tuning problem — the signal is reaching the decision and the decision barely depends
on it.

The reason is collinearity: **income is nearly a restatement of `cities`**, which already carries a
weight of 2.0. A city on a Material planet was always counted as a city; the only *new* information
is which planet it sits on, and that is a refinement rather than a new dimension. The declare
decision meanwhile is dominated by the `standing` term, and the worked example in section 2 showed
it turning on margins of 0.01.

**What this says about steps 2-4.** The remaining three are worth more than this one precisely
because they add information the evaluator has *no* proxy for: declare-readiness (initiative, lead
strength, enabling cards) and rival proximity to locking an ambition are not restatements of any
existing feature. Income was the cheapest step, not the biggest, and it is now available for
feasibility in step 2 — where it is an input to *whether an ambition is winnable*, rather than
another term competing with `cities`.

### Step 2 done: feasibility — a real improvement in *judgement*, not yet in *strength*

`structuralFitness` answers Tycoon with "how many cities and starports do I have", counting every
city the same whether it stands on Material or on Psionic. So a faction whose territory is entirely
Relic rates its Tycoon prospects exactly as highly as one sitting on the Material belt.

`feasibility` answers with the planets actually underneath — cities on planets that produce what the
ambition scores. `intentFor` is now parameterised on its fitness function, so the frozen baseline
keeps `structuralFitness` and nothing about it moves; the golden game still passes.

The improvement in judgement is real and is pinned by tests: the same city on Material and on Relic
produces *different* Tycoon prospects, and `structuralFitness` provably cannot tell them apart. It
also still obeys the flap rule — it reads the planets under its cities, never the resources those
cities have produced.

**But it does not show up as strength, and one run nearly said it did.**

| 120 games | feasible (twin-averaged) | baseline | twin gap = the floor |
| --- | --- | --- | --- |
| seed 1 | 24.5 power | 22.9 | 0.8 |
| seed 900 | 22.7 power | 22.6 | **1.7** |

The first run's 1.6-point power gap cleared its floor of 0.8 and looked like the first positive
result of this section. **It did not replicate.** Pooled over 240 games the gap is ~0.85 power
against a floor averaging ~1.25 — nothing. Reporting the first run alone would have been wrong, and
the only reason it was not is that a second run on independent seeds was cheap enough to insist on.

That is worth stating as a rule rather than an anecdote: **at this noise floor, a single arena run is
a hypothesis, not a result.** Replicate on independent seeds before believing anything, including —
especially — a result you were hoping for.

### Where steps 1 and 2 leave the goal layer

Both are built, both are correct, both are measurably better at the thing they were meant to fix, and
neither moves the needle:

| step | judgement | strength |
| --- | --- | --- |
| 1 income | declares matching top income 38% → 44% | none |
| 2 feasibility | tells Material cities from Relic ones; structural fitness cannot | none |

The common explanation is the one step 1 already found: **these are refinements of information the
evaluator already had a proxy for.** Cities were always counted; knowing *which* planet is a
sharpening, not a new dimension. And both feed `intent`, which only *biases weights* — it never
changes what the bot is able to see about a position.

Steps 3 and 4 are different in kind, and that is now the reason to expect more from them.
**Declare-readiness** (initiative, lead-card strength, cards that permit declaring) and **rival
proximity to locking an ambition** have *no* existing proxy anywhere in `featuresOf` — they are
things the bot currently cannot represent at all, rather than things it represents coarsely.

### Step 3 done: declare-readiness — the first replicated gain, and it ships

The first of these additions with **no existing proxy**. Nothing in `featuresOf` knew what was in the
hand, whose turn it was to lead, or whether a marker remained. Three rules have to line up and the
bot could see none of them:

- **Only the lead player may declare** — `CheckDeclare` follows a lead and nothing else, so it takes
  initiative, not merely a good position.
- **The card's strength picks the ambition** — a 2 declares Tycoon, a 5 Keeper, a 7 anything.
- **A marker must still be free** this chapter.

`declareReadiness` prices the best single opportunity: the marker's value, scaled by how much the
faction wants that ambition and by its chance of leading. It reads the hand, which is allowed
*here* — the anti-flap rule governs `intentFor`, and a value that falls when you spend the card you
were going to declare with is the truth rather than a flap. Rivals' hands are hidden, so it reads
zero for everyone but `self`; scoring a rival's readiness would be the dice oracle of section 2k
arriving through another door, and there is a test for it.

**A rules detail worth keeping:** at three players the strength-1 and strength-7 cards are removed,
so every remaining card is a 2 to a 6. Every card declares *something* and the wildcard does not
exist — which is why the tests run at four players, where both edge cases are reachable.

#### It replicates, and it isolates

| 120 games vs baseline | declare (twin-averaged) | baseline | floor |
| --- | --- | --- | --- |
| seed 1 | 36% wins, 21.6 power | 28%, 20.8 | 6 pts / 0.1 |
| seed 900 | 38% wins, 23.0 power | 24%, 19.5 | 10 pts / 2.2 |

Both runs, both metrics, gaps clear their floors — unlike section 4 step 2, which looked good once
and evaporated on replication.

Because `declareBot` stacks all three steps, one more run attributes it:

| 120 games | wins | power |
| --- | --- | --- |
| goal-declare (twin-averaged) | **36.5%** | 21.6 |
| goal-feasible (steps 1+2 only) | 28% | 20.3 |
| twin gap = floor | 1 pt | 1.0 |

**8.5 points against a 1-point floor.** The gain is declare-readiness, not the stack beneath it.

#### Why this one worked when steps 1 and 2 did not

Steps 1 and 2 sharpened information the evaluator already had a coarse proxy for — cities were always
counted; knowing *which planet* is a refinement. Both fed `intent`, which only biases weights.

This one adds a **dimension the bot could not represent at all**, and it changes what the bot *does*
rather than how it weighs what it already saw. That is the pattern the whole document keeps
returning to: every gain in section 2 came from widening what the evaluator can see, and every
attempt to get strength from search (3a-3e) or from re-fitting weights (3f-3i) failed.

**Shipped.** `apps/web` plays `declareBot`; `baselineBot` stays frozen as the measurement reference.
Step 4 — rival proximity to locking an ambition — is the remaining one with no proxy, and is now the
best candidate for the same reason this one was.

### Step 4 done: contestedness — no gain, and the prediction behind it was wrong

`standing` scales a marker by a step function over {0, 0.2, 0.5, 1}, so leading 10-1 and leading 3-2
are the same number to it, and so are being one behind and eight behind. `standingContested` adds the
margin: `marker x bias / (1 + |mine - best|)`, peaking when the margin is nothing and decaying as an
ambition settles. It values defending a fragile lead and attacking a fragile deficit — the same
situation from two sides — and there are tests showing `standing` provably cannot express either.

| 120 games, contest vs declare | contest (twin-averaged) | declare | floor |
| --- | --- | --- | --- |
| seed 1 | 33% wins, 20.05 power | 34%, 20.1 | 4 pts / 0.5 |
| seed 900 | 33.5% wins, 20.95 power | 33%, 20.3 | 5 pts / 1.5 |

**Nothing, in either run, on either metric.**

#### The prediction was wrong, and why is the useful part

Step 3 was expected to work because it added a dimension with no proxy, and it did. Step 4 was
predicted to be "the remaining one with no proxy" — **that was a mistake, and the reason is in
`valueOf`'s own definition.**

`valueOf` is **relative**: mine minus the best opponent's, and a rival's score includes *their*
`standing`. So a rival close to locking Keeper already lowers this bot's value, and the bot already
prefers actions that pull it back. **Denial was priced from the beginning** — the relative
subtraction is the proxy, and it was there before any of section 4.

What contestedness adds is only *margin sensitivity* on top of that. Which puts it with steps 1 and
2 — a refinement of information the evaluator already expressed — rather than with step 3.

#### The pattern across all four steps

| step | kind of change | result |
| --- | --- | --- |
| 1 income | refines `cities` | none |
| 2 feasibility | refines `fitness` | none (one run looked good, did not replicate) |
| 3 declare-readiness | **new dimension** — hand, initiative, markers | **replicated gain, isolated** |
| 4 contestedness | refines the relative subtraction | none |

Three refinements, three nulls; one genuinely new dimension, one gain. That is the same shape as
sections 2 and 3 — **widening what the evaluator can see pays; sharpening what it already sees does
not** — and it is now the test to apply before building anything else: *is there any existing term,
however coarse, that already moves with this?* If yes, expect nothing.

The code stays: tested, carried at weight zero, and `--seats contest` makes it a one-line experiment
if the weights around it change. **`apps/web` continues to play `declareBot`**, which remains the
measured best.

### How this gets validated — not with win rates

The arena's floor is 12-21 points and these effects will be smaller. Use what actually worked:

- **Behavioural counts.** Every reliable signal in this document was a direct count — pass:lead
  32:4 → 72:71, cancels 31 → 0, secures 0 → 2. The equivalent here is *"does it declare the ambition
  it has the most projected income for?"*, which needs no statistics.
- **Scenario saves.** `saves/` already parks reachable positions for exactly this kind of question.
  A position with cities on Material planets and Administration in hand, asserting the bot declares
  Tycoon, fails for a comprehensible reason rather than a statistical one.

### Always keep a snapshot to test against

**`baselineBot` is the frozen current best**, and the rule is simple: **never change it.** A change
that would alter its behaviour is a *new* bot, not an edit to this one.

Without that, the baseline drifts with the thing under test and no comparison means anything —
`heuristicBot` today is far stronger than `heuristicBot` at the start of section 2, and if the goal
layer edits the same code path there is nothing left to measure against.

Drift is caught rather than trusted: **a golden-game test** plays fixed seeds with `baselineBot` and
asserts exact outcomes, so any accidental change to the shared code path fails loudly and names
itself. `--seats baseline` puts it in the arena.

## 4a. V3 — information-set search

docs/03 section 5 is aspirational and this plan does not schedule it. Two things it needs that do
not exist:

- **Scoring an arbitrary state** without driving the engine to a continuation (section 1.5 above).
- **Honest determinization**, which needs `observe` to be genuinely complete — every hidden thing
  actually hidden. Today's `observe` is close but has never been audited against a real hidden-
  information model, because nothing has needed it.

Both are prerequisites to *plan* V3, not to build V1 or V2. Revisit once V2 has a measured strength
score (docs/03 section 7).

## 5. Order, and what each step unblocks

1. `observe` gains own-hand — blocks everything.
2. `options.bots` + the hotseat loop with a **trivial** bot (first legal action). Proves the seat
   plumbing end to end before any evaluation exists, and gives the arena something to run.
3. **The bot turn banner and pacing loop** (section 2a), plus the **diagnostic panel with step and
   take-over** (section 2e), against the trivial bot. Both presentation and the tuning harness proven
   before there is any evaluation to blame them on — writing the value function without the panel
   means writing it blind.
4. `intentFor` (section 2b) — chapter goals, derived from observed state, never remembered.
5. `ValueFn` + `chooseAction` returning a `BotDecision` — the real V1, biased by intent.
6. Arena and strength measurement (docs/03 section 7) — needed *before* V2, or there is no way to
   tell whether rollouts helped. **Done — section 2g**, and it earned its place immediately: it
   found a livelock that had gone unnoticed, and it showed that V1's win rate against the trivial
   bot was flattering a strategy that cannot start a game.
7. **Fix leading** — **done, section 2h.** Pass:lead went from 32:4 to 72:71 and mirror-match power
   from 2.5 to 16.7, so V2 now starts from a bot that plays a whole game.
8. **Fix action selection** — **done, section 2j.**
9. V2 rollouts.
10. Difficulty ladder (docs/03 section 8) — cheapest once there are two strengths to interpolate
   between.

Steps 1 and 2 are small and unblock the rest; step 4 is the one most likely to be skipped and most
expensive to skip.

## 6. Per-rival intent — a null, and a livelock worth remembering

The blind spot (section 0): `valueOf` scored every rival under *your* intent, so the bot could not
see what an opponent was going for and could not deny. The fix looked obvious — score each rival
under `intentFor(observed, rival, feasibility)`, public state only, one extra intent computation
per rival per evaluation. `rivalBot` carries it; `heuristicBotWith` grew the option.

### The first version was wrong in a way the arena caught and an argument did not

Rival intents were recomputed on each **probed** state, on the reasoning that my candidate action
can change a rival's position and their intent should follow it. Two failures, one loud:

- **Candidates could move the measuring stick.** A rival's `contest()` reads *my* holdings — the
  anti-flap rule (section 2b) violated from the rival's side — so the bot found +0.018 in
  discarding its own Material: real resources spent to twitch an imputed number.
- **The strictly-improving-repeat gate stopped terminating.** Its argument requires `valueOf` to be
  one fixed function per decision; with intents shifting under each candidate it was not. Arena
  seed 245 cycled Prelude → arrange → swap → Done for 20,000 actions — 1 unfinished game in 999,
  reproduced first try, now pinned as a test (`rival-intent.test.ts`).

Fixed by computing rival intents **once per decision from the pre-action state** and holding them
fixed across candidates. Nothing a candidate does can then shift the yardstick, and the gate's
bounded quantity is real again.

### Measured, fixed version, 999 games x2 with twin

| run | rival-intent | standard | twin floor |
| --- | --- | --- | --- |
| vs standard x2 | 35% wins, 18.8 power | 32%, 18.5 | — |
| vs standard, twinned | 34% wins, 18.8 power | 34%, 18.7 | 2 points, 0.4 power |

Three points ahead once, dead level on the rerun: **the floor talking, not a result.** The shipped
bot keeps one intent for everyone; the option stays for later work to measure in combination
(section 7's search takes it as a flag, off by default, for exactly that reason).

The section 0 lesson holds its streak: this is the fourth plausible evaluator idea in a row —
guard, lore, declare-cost-as-strength, now rival intent — to measure as nothing or worse. The
register, not the argument, is the arbiter.

## 7. V3 — the own-turn beam search

The card play was still priced by `PIP_VALUE x pips` — the crudest number in the bot at the
highest-weight decision in the game, and the thing every failed rollout attempt (3a, 3d, 3e) was
trying to replace. Those failed on **variance**: playouts under a weak policy are noisy re-measurements
of the evaluator. A deterministic beam does not pay that tax — the only randomness is dice inside a
line, sampled under derived generators like every probe.

`search.ts`: at a card-play ask, each candidate root gets its own beam over the whole turn it opens
— card, declare, prelude, pips, sub-flows — scored by `valueOf` where the turn actually left the
board. Pass terminates at depth one and scores the position after passing, so it needs no special
case. Every other ask delegates to the V1 machinery with the same weights, so an arena gap is
attributable to the search alone. The harness capability is `Explore` (`play.ts`): apply a whole
hypothetical line, prefix-cached so extension costs one advance per node.

### Two regressions found on the way, both of them old friends

- **A shared beam starved roots.** Pruning on intermediate value culled just-led cards — pure cost
  until their pips are spent, the exact state `settle()` exists to skip — and the bot chose Pass on
  turn one, section 2h's pathology back from the dead. Per-root beams fix it: width decides how well
  each root's turn is played, never whether a root gets to finish.
- **Lines drowned in the arrange sub-flow.** Value-neutral swaps filled every beam to its depth cap,
  so pips were never reached, every card scored as "played, bought nothing", and Pass won 35:48
  against standard's 1:82. The per-line cycle gate is the strictly-improving-repeat rule applied
  inside hypothetical lines, where `stepBot`'s turn history cannot see. Pass:play settled at 4:79.

Cost: median 0.13s, max 0.26s per searched decision at 6x16 on an uncontended machine (~10 searched
decisions per seat per game). Determinism pinned by test; five mutations caught, including a
prefix-cache poisoning that first appeared to survive because the mutation script's needle had
drifted and the mutation was silently a no-op — assert replacement counts in mutation scripts.

### Measured — 999 games x2 with twin, width 3 depth 14

| run | search 3x14 | standard | twin floor |
| --- | --- | --- | --- |
| vs standard x2 | **37%** wins, 20.7 power, rank 1.92 | 32%, 20.2, 2.01 | — |
| vs standard, twinned | 36% wins, 22.5 power | 33%, 22.5 | **5 points, 1.2 power** |

+5 points in the head-to-head — and then the noise run's twins spread 5 points between byte-identical
bots, two and a half times the floor section 3c measured for V1-family matchups. On that run alone:
suggestive, not a result.

### The 6x16 configuration, and what pooling four runs says

| run | search | standard | twin floor |
| --- | --- | --- | --- |
| 6x16 vs standard x2 | 35% wins, 20.4 power | 32%, 20.2 | — |
| 6x16 vs standard, twinned | 37% / 33% wins | 30%, 21.7 | 4 points, 0.6 power |

Doubling the beam width did not grow the edge — **the binding constraint is what the evaluator can
see, not search effort** — but the second pair of runs did something more useful than growing it:
it replicated it. Across all four runs (3,996 games), six search seats were measured against
standard, five came out ahead, mean **+3.2 points** — against a pooled floor of roughly 1.2 points
at that volume. No single run clears its own floor; the pooled, replicated effect does, clearly.

So the honest verdict is an upgrade on "suggestive": **a small, real edge of about +3 points**,
consistent across two configurations, and 3x14 is the one to ship (same effect, a third the cost).
The pooled analysis was not pre-registered, which is why it is stated as +3 with replication rather
than dressed up with a significance claim.

Worth noting for whoever reads the next table: games with a search seat run shorter (718-754 mean
decisions against 776-781 in the rival runs) at higher mean power for everyone, which is what
sharper play accelerating the whole game looks like.

## 8. V4 — the rivals' replies, over determinized hands

The one capability docs/03 always said a static evaluator cannot have: seeing what happens *after*
your turn. Tier 1's beam scores a turn at its own rosy end; the class of mistake a human feels and
punishes — the Relic left in a 1-key slot beside a fleet, the city built where it invites a siege,
the declaration the next player flips — lives entirely on the far side of that horizon.

### The hidden-hand problem, and the honest answer

Simulating a rival's reply means giving the reply bot an observation for that rival, and building
it from the true state hands the model their real cards — section 2k's oracle wearing cards instead
of dice. `Foresee` (`play.ts`) determinizes instead: each rival is dealt a hand from the unseen
pool — deck, rivals' hands and discard together, which is exactly the deciding faction's
information set — under a journal-derived generator, sizes preserved, self's hand untouched.
Replies are then driven by `standardBot`, the measured opponent model, until the ask returns to
self.

Two things the property tests caught while building it, both worth remembering:

- **The pool must be canonicalized before shuffling.** Pooled in zone order, the truth leaks
  through the indices — a shuffle is order-sensitive, so observer-identical worlds dealt different
  hands. The no-cheat test (two states differing only in hidden contents must foresee byte-identical
  replies) failed on exactly this, and sorting the pool is the fix.
- **The swap must happen before the line is replayed, not after.** The engine builds a rival's ask
  from their hand, so swapping after landing leaves a pending ask that lists their true cards.

`search-v4` re-ranks the top 3 tier-1 lines by mean value over 2 deals of foreseen replies, winner
chosen among the reply-checked only (tier-1 and tier-2 values sit at different horizons — replies
systematically deflate — and letting an unchecked line win at its rosy price flipped 7 of 12 card
plays before the guard was pinned). Cost: median 0.87s per card play.

### Measured — 999 games per run, both protocols, twins

| protocol | v4 | standard | twin floor |
| --- | --- | --- | --- |
| 3p, vs standard x2 | **43%** wins, 22.2 power, rank 1.85 | 29%, 19.1, 2.04 | — |
| 3p, twinned | 41% / 33% wins | 26%, 19.8 | 8 points |
| 2p, head-to-head | **67%** wins, 31.5 power | 33%, 22.3 | — |
| 2p, twinned | 50% / 50%, 29.5 / 29.5 power | — | **~0 points** |

Every v4 seat measured beats standard by +7 to +15 (mean +12) at three players — the worst copy
clears the twin spread on its own. At two players the result needs no statistics: two to one, on a
floor of zero. **This is the first idea since the goal layer to clear its own floor in a single
run**, and it did so by an order of magnitude, which is what "the evaluator's blindness was the
binding constraint" predicted if replies were the biggest blind spot left.

The ladder ships it as **brutal** (`levels.ts`); the gate this section set for it is passed in
both protocols. Games with a v4 seat also run *much* shorter at two players (413-462 mean decisions
against ~700) — punishment compounds fastest head-to-head, which is exactly where the group this
was built for actually plays.

## 9. The Weapon's battle option — a behavioural fix with no strength in it

Reported from play: the bots hoard Weapons and rarely spend resources at all. Measured over eight
three-player games — 705 Prelude menus, 161 spends (23%), and of the 274 menus offering a Weapon
option, **3 taken**. One per cent.

The cause was a genuine blind spot rather than a weight. Spending a Weapon grants no action; it adds
Battle to the played card's pips for the turn (rulebook p17, `state.anyBattle`), and **no feature
read that flag**. The evaluator saw a Weapon leave the board for nothing measurable, so it declined
271 offers out of 274. Exactly the shape of section 2g, where leading a card scored as pure cost
before pips were priced.

`battleUnlocked` is binary — pips live on the continuation, so `valueOf` cannot scale by them — and
doubly gated: on the engine's own `canBattle`, so it never prices an option the engine would not
offer, and on `self === current`.

**That second gate was a bug the tests caught, and it is the transferable lesson.** `anyBattle` is
one flag on the state, not a per-faction fact: it says the card *currently in play* may battle.
Scored without the check, every faction reads it as their own, and because `valueOf` is relative the
term largely cancels against itself. It appeared to work — spending rose 1% → 8% — purely because
rivals usually have no battle available, so the cancellation was partial. **Any future feature
derived from a global flag has this failure mode**, and a behavioural measurement alone will not
reveal it; the test that caught it asserts the weights genuinely move the value.

### Measured — 999 games x2 with twin

| run | weapon-option | standard | twin floor |
| --- | --- | --- | --- |
| vs standard x2 | 34% wins, 18.1 power, rank 1.97 | 33%, 17.8, 1.97 | — |
| vs standard, twinned | 34% / 33% wins, 17.8 / 18.2 power | 33%, 17.4 | **1 point, 0.4 power** |

One point against a one-point floor, and identical mean rank. **A null** — the fifth in a row for
evaluator ideas (3j, 3k, 6, the overflow weights, this).

### What it does buy, and the precedent for that mattering

The behavioural change is large and is what was actually reported:

| | standard | weapon-option |
| --- | --- | --- |
| Weapon spends offered → taken | 3 / 274 (1.1%) | 50 / 192 (**26%**) |
| Prelude spending overall | 23% | 29% |
| mean Weapons held | 0.69 | 0.32 |

Section 4's `leadZeroed` shipped on exactly these terms: no measurable strength, but declarations on
unscoreable ambitions went to zero, and "a bot burning its played card on an Empath nobody holds a
Psionic for looks broken". A bot sitting on four Weapons it will never spend looks broken in the
same way, and to the player who reported it, it did.

So this is a **shipping decision on opponent quality, not a strength claim** — and it is only
defensible while stated that way.

## 10. Easy: rebased on the shipped weights, and the livelock that found

Two changes to the ladder's bottom rung, one intended and one that the first change made visible.

### The rebase

`easyBot` ran `BASELINE_WEIGHTS` with `structuralFitness` — chosen as "the weakest configuration that
still plays a coherent game". That reasoning was wrong. `BASELINE_WEIGHTS` is not normal-but-weaker;
it is the evaluator from *before the entire goal layer*, with `incomeDeclared`, `declareReady`,
`standingContested`, `leadZeroed` and `battleUnlocked` all at 0. Easy was therefore not playing
worse, it was **blind to rules the other three levels can see**: it declared ambitions nobody could
score — the behaviour section 4 shipped `leadZeroed` to stop — and never once spent a Weapon.

Those are the tells that read as *broken* rather than *beatable*. Easy now runs `STANDARD_WEIGHTS`
with `feasibility` — normal's evaluator exactly — and differs from normal only by `SLACK`.

Measured take-up of the battle option, driven games: easy 0% before, and afterwards it ranks the
option **top** at the position section 9 pins, with the fumble then shrugging to a peer.

### The livelock

Adding an `easy` spec to the arena — the first time the level had ever been run at volume — showed
one game in five never finishing:

| seats | finished | wall clock |
| --- | --- | --- |
| `easy,standard,standard` | **191 / 240** | 30m43s |
| `standard,standard,standard` (control) | 240 / 240 | 9m02s |

The cycle, from the driven game: yellow alternating "Arrange your resource slots" → "Done" for
20,000 actions at log 201, chapter 3, round 5 — the same shape as the arrange/swap livelock in
section 2's gate note, and the same one that came back under probed-state rival intents (section 6).

**Cause: easy re-admitted what the gate excluded.** `heuristic.ts` refuses a repeated action that
does not strictly improve the position, and that gate is the reason a turn terminates. But it
decides the inner bot's *pick*, while `considered` reports every candidate including the ineligible
ones — and easy's whole job is to discard the pick and re-rank that list. Neither cycling action
writes to the log, and `publicHash` reads only public state, so the hash never moved and the same
"random" choice came up forever.

**Not a property of the weights.** The pre-rebase easy, reconstructed and run on the same games, hung
*more*: 12 of 40, against the rebased bot's 8 of 40. This has been in every shipped easy game since
the level existed. It did not present as a crash, because the app steps bots on a timer rather than
through `runBots` — it presented as a game that never handed the turn back.

**Fix:** `Considered` carries `eligible`, set where the gate is already computed, and easy fumbles
within the gate's pool with the same fallback the inner bot uses. No new termination argument — it
inherits the existing one.

| | before | after |
| --- | --- | --- |
| stuck, 40-game sample | 8 / 40 | **0 / 40** |
| arena, 240 games | 191 finished, 30m43s | **240 finished, 7m11s** |
| easy wins vs standard | 4% | 5% |
| easy mean power | 5.8 | 7.0 |

Strength is unchanged, which is the point: easy is still comfortably the easiest rung (5% wins
against normal's 48%, power 7.0 against 21.8), and is now weak by *fumbling close calls* rather than
by being blind to the game or by hanging.

### For the register

The lesson generalizes past this bot. Any caller that re-ranks `considered` is re-deciding without
the gate, and the gate is load-bearing for termination. That is why `eligible` is reported rather
than the ineligible candidates being dropped: the diagnostic panel still shows everything weighed,
and the next re-ranker has something to respect.

## 11. Re-baselining the ladder — brutal holds, hard has inverted

Sections 7 and 8 were measured before three engine changes landed: the tax filter (#15), the rule
that a follower must play a card (#16), and the Weapon's battle option shipping into
`STANDARD_WEIGHTS` (section 9). All three move the legal action set or what the shared evaluator
prices, so every number in those sections was stale. Re-run at the same 999 games per run, same
specs, same twin protocol.

**Sections 7 and 8 are left as they were written.** They record what was true when measured, and the
register only works if it is not rewritten in hindsight. This section supersedes them.

### Brutal — unchanged, and still the largest effect in the register

| protocol | v4 (brutal) | standard | twin floor |
| --- | --- | --- | --- |
| 2p, head-to-head | **65%** wins, 31.6 power | 35%, 24.9 | — |
| 2p, twinned | 50% / 50%, 30.5 / 30.5 | — | **~0 points** |
| *section 8, for comparison* | *67%, 31.5* | *33%, 22.3* | *~0* |

A 30-point gap on a zero floor, within 2 points of the original. Brutal's claim survives intact.

### Hard — no longer ahead, and now measurably behind

| run | search-v3(3x14) | standard | twin floor |
| --- | --- | --- | --- |
| 3p, vs standard x2 | 32% wins, 19.0 power, rank 2.01 | **34%**, 19.8, 1.95 | — |
| 3p, twinned | 31% / 30%, 20.5 / 20.6 | **39%**, 23.0, 1.87 | **1 point, 0.1 power** |
| *section 7, for comparison* | *37%, 20.7, 1.92* | *32%, 20.2, 2.01* | *5 points* |

The sign has flipped. Standard leads in both runs — by 2 points in the head-to-head and by 8-9 in
the twinned run — against a twin floor of **1 point**, the tightest this arena has ever measured at
999 games. Both gaps clear it, and the power gaps (+0.8 and +2.4) clear the 0.1 power floor by more.

This is not the familiar "the edge was inside the floor all along" null of sections 3j and 6.
Section 7's +3.2 was pooled across four runs against a ~1.2-point floor, so it was always a modest
claim — but a modest claim of the *opposite sign* is a different thing, and **the ladder's middle
rung is currently easier than the rung below it.**

### What to suspect, in order

Not yet investigated — recorded so the next session does not start from scratch.

1. **The follower-pass fix (#16).** Section 7's beam has history here: it chose Pass on turn one when
   a shared beam starved roots, and drowned in the arrange sub-flow until the per-line cycle gate
   landed. `search.ts` treats Pass as a root that terminates at depth one, and #16 removed Pass from
   the follow menu entirely. A beam whose root set changed shape is the first place to look.
2. **The Weapon option inside searched lines.** Section 9 measured `battleUnlocked` as a null *for
   the heuristic bot* and shipped it on behaviour. `search.ts` builds its delegate from
   `STANDARD_WEIGHTS`, so it inherited the term without ever being measured with it — and a feature
   worth nothing to a one-ply evaluator is not automatically worth nothing to a beam that spends
   fourteen plies of budget on the lines it opens.
3. **Depth 14 against a longer turn.** If #15 and #16 changed the mean actions in a turn, a fixed
   depth budget buys a different fraction of it than it did when 3x14 was chosen.

Until one of these is understood, **`hard` should not be described as stronger than `normal`** in
`levels.ts` or in the UI.

## 12. Per-rival intent, re-measured — the null did not survive as a null

Section 6 measured per-rival intent and recorded no effect. That measurement was taken when an
attacker's destroyed ships went home to reserve, so the only way to feed a rival's Warlord was to
lose while **defending** — which a bot never chooses. PR #18 fixed the rule (rulebook p14: the
defender takes destroyed attacking pieces as Trophies), so every battle the bot initiates and takes
interception on now feeds the defender. The mechanism's surface area grew; the measurement had not
followed it.

That is the whole argument for re-testing a recorded null, and it is worth stating plainly because
the prior was against it: section 0's register had four consecutive re-pricings measuring nothing or
worse, and this is a re-pricing.

### Measured — section 6's protocol exactly, 999 games per run

| run | rival-intent | standard | twin floor |
| --- | --- | --- | --- |
| vs standard x2 | 31% wins, 17.4 power, rank 2.02 | **35%**, 18.0, 1.95 | — |
| twinned | 33% / 31%, 17.8 / 17.5 | **36%**, 18.3, 1.93 | **2 points, 0.3 power** |
| *section 6, for comparison* | *35%, 18.8* | *32%, 18.5* | *2 points, 0.4* |

All 1,998 games finished, none stalled.

**The sign flipped.** Standard now leads both runs — by 4 points head-to-head and 3-5 twinned —
where section 6 had rival-intent 3 ahead.

**Read against this project's own bar, not a friendlier one.** Section 6 dismissed +3 on a 2-point
floor as "the floor talking, not a result". Consistency requires the same caution in reverse: -4 on
a 2-point floor is roughly twice the floor, which is suggestive rather than decisive. The honest
verdict is **still not better, and probably slightly worse**. Either way it does not ship, and the
shipped bot keeps one intent for everyone.

### Two caveats that belong with the number

- **The attribution is not clean.** This sits downstream of *two* changes since section 6 — the p14
  trophy fix and the dice-selection fix (#19) — and both act through the same channel, how often
  ships are lost. "The trophy rule killed rival intent" would be an overclaim; all that can be said
  is that the idea does not measure better under the current rules.
- **`rivalIntent` stays in the tree**, as section 6 left it: an option on `heuristicBotWith` and a
  flag on `searchBot`, off by default. It costs nothing switched off, and the next idea that wants
  to measure *in combination* with it should not have to rebuild it.

### The pattern worth more than this result

Two pre-#18 measurements have now been re-run, and **both flipped sign**: `hard` went from +5 to -2
(section 11), rival intent from +3 to -4. Two is not a trend, but the direction is consistent, and
the implication is uncomfortable in a useful way — the register's older entries were measured
against an engine that has since changed underneath them, and some of them are probably no longer
true. The entries record what was measured when, which is exactly why they are not rewritten; but
their *shelf life* is shorter than it looks, and any of them being leaned on for a decision today
deserves a re-run first.

## 13. The ladder re-baselined again — hard's inversion was mostly an artifact

Section 11 was measured after the follower-pass fix but **before** the p14 trophy fix (#18) and the
dice-selection fix (#19). The second of those is the reason to re-run rather than a general worry
about staleness: the beam's prune keeps offer order on equal lines, which is exactly the tie-break
#19 fixed, so `hard` and `brutal` were collecting undersized dice pools *inside every searched line*,
not merely at the real ask. If that was distorting the beam's evaluation of its own lines, the fix
should move the search bots more than it moves standard. It did.

### Hard — still behind, but not by what section 11 reported

| run | search-v3(3x14) | standard | twin gap |
| --- | --- | --- | --- |
| 3p, vs standard x2 | 31% wins, 19.8 power, rank 1.99 | **34%**, 19.5, 1.97 | — |
| 3p, twinned | 33% / 33%, 21.7 / 20.8 | 34%, 21.8, 1.96 | **0 points, 0.9 power** |
| *section 11, pre-#18/#19* | *32%, 19.0 / 31%+30%* | *34% / **39%*** | *1 point, 0.1 power* |

**The damning number does not reproduce.** Section 11's twinned run had standard at 39% against
31%/30% — an 8-9 point rout, and the strongest evidence for the inversion. It is now 34% against
33%/33%, a **1-point** gap.

**Power says nothing at all here.** The twins differ by 0.9 power, which swamps the 0.3 that
separates the bots. Any power reading at this volume is the floor talking.

**On win rate hard is still behind**, by 3 points in the head-to-head and 1 twinned, against a
0-point twin gap. So the finding stands in direction and collapses in magnitude: hard is *marginally*
behind normal, not the clearly-weaker rung section 11 described. Section 11's own hedge — "a modest
claim of the opposite sign is a different thing" — was right to be modest and still overstated it.

`levels.ts` is corrected accordingly: hard is **not stronger than normal**, which remains the honest
thing to tell a player, but "misnamed" and "easier than the rung below it" go too far and are gone.

### Brutal — a third measurement, in the same place

| protocol | v4 (brutal) | standard | twin floor |
| --- | --- | --- | --- |
| 2p, head-to-head | **64%** wins, 32.1 power | 36%, 25.0 | — |
| 2p, twinned | 50% / 50%, 30.8 / 30.7 | — | **~0 points** |
| *section 11* | *65%, 31.6* | *35%, 24.9* | *~0* |
| *section 8* | *67%, 31.5* | *33%, 22.3* | *~0* |

Three measurements, three engine states — the follower-pass fix, the trophy fix, the dice fix — and
the result moves by 3 points across all of it, always on a zero floor. **Brutal is the most robust
entry in this register**, and the only idea that has ever cleared its floor by an order of magnitude.

### What this says about the register

Section 12 closed on the observation that two re-run measurements had both flipped sign, and
suggested the older entries have a short shelf life. This run sharpens that into something more
useful:

- **Large effects survive engine changes.** Brutal has been re-measured three times across three
  sets of rules changes and has not moved.
- **Small effects do not, and their *magnitudes* are the first thing to go.** Hard's direction held
  across the re-run; its size did not, and section 11's most quotable number turned out to be
  measuring a bug that has since been fixed.

The practical rule: a register entry near its floor should be treated as a direction, never as a
magnitude, and re-run before it is used to justify anything.

## 14. The ladder cut to three — and replies are one deal, not six

Section 13 left the ladder with four rungs and only three distinct strengths. This resolves that,
and answers a second question on the way.

### The v3 beam is not a rung

It was `hard` for as long as it measured ~+3 points over normal (section 7). Re-measured after the
trophy and dice fixes it sits 1-3 points *behind* normal on win rate with power inside the floor
(section 13). A configuration that costs a beam search at every card play and does not beat the bot
below it is not a difficulty setting, so it comes off the ladder. `searchBot` is untouched — the new
`hard` is the same function with replies switched on — so this removes an entry, not code.

### How many replies? One is as good as six

The reply search shipped at `roots: 3, deals: 2`. The obvious use for that parameter was a rung
*between* normal and the reply search, so it was measured at `1 x 1`:

| config | vs standard, 2p | twin floor | wall clock, 999 games |
| --- | --- | --- | --- |
| `reply:1:1` | **63%** wins, 32.3 power | 50/50, 31.2/31.2 — **~0** | **11m21s** |
| `reply:3:2` | 64% wins, 32.1 power | 50/50, 30.8/30.7 — ~0 | 23m24s |

**Indistinguishable in strength, and 3 x 2 costs twice the wall time.** So there is no intermediate
rung to be had from this dial — and the shipped configuration was paying double for nothing. `hard`
is now `reply:1:1`.

That the *sixfold* difference in sampled rival hands changes nothing is the interesting part. One
sample of what the rivals might do is enough to fix the blind spot; refining that sample further
only sharpens a number that was already good enough to decide on.

### The pattern this completes

Three independent attempts to buy strength with more search effort, three nulls:

| more of what | result | section |
| --- | --- | --- |
| beam width and depth, 3x14 -> 6x16 | nothing | 7 |
| determinized deals, 1x1 -> 3x2 | nothing | 14 |
| rival intents recomputed per rival | nothing, then worse | 6, 12 |

Against which every idea that *did* move strength let the evaluator see something it structurally
could not see before: the rivals replying at all (section 8), the Weapon's battle option (section 9),
an unscoreable declaration's cost (section 4). Section 0 has said this from the start; it now has
three separate confirmations from the search side alone.

**So there is no rung above `hard`, and that is a measured position rather than unfinished work.** A
fourth rung needs either that kind of discovery — which the register says arrives rarely and cannot
be scheduled — or a rule handicap in the style of SUPERCAT's optional modifiers, which is a design
decision about what the game is rather than an engineering one.

### The ladder as it stands

| rung | bot | measured against normal |
| --- | --- | --- |
| easy | `easyBot` | 5% wins to normal's 48% |
| normal | `standardBot` | the reference |
| hard | `search-v4(3x14,r1x1)` | **63%-37%** at 2p, zero twin floor |

Levels no longer promise a saved game keeps the opponent it started against: a game saved against
the old `hard` now loads against the new one. That promise is worth less than a correct ladder.

> **Corrected (section 22): `reply:1:1` was the v3 beam.** With one root, only the beam's own winner
> is reply-checked and the final pick must come from the checked set, so the winner is always the
> plain beam's argmax. The 63%-37% above is therefore the v3 beam's two-player number — which also
> undoes "the v3 beam is not a rung": it was not a rung at *three* players (section 13), and it was
> the rung at two. Hard now drops the inert replies (60 games byte-identical, 1.3-1.7x faster), and
> every number in this table predates #27-#51 and was measured against `standardBot` with a
> `STANDARD_WEIGHTS` delegate.

## 15. Hand quality — measurably worse, and the lesson is about expiry

The largest piece of legal, unpriced information left: `observed.hand` carries suit, strength and
pips, and the evaluator read only a count (`tempo`) plus a declare gate. Two features, priced as one
idea — the residual hand priced by its cards:

- `handPips` — Σ pips over the hand: remaining action potential.
- `handTopCard` — max strength: the standing option to surpass, seize initiative, or declare late.

Deliberately opposed, because the deck trades pips against strength. Guarded to self like
`declareReady`. Weight 0 in `WEIGHTS` and `BASELINE_WEIGHTS`; `hand.ts` switches them on at
0.1/pip and 0.08/strength, sized against measured card-play margins.

The behavioural gate looked *right*: 15 divergences in ~800 driven steps, every one a Lead or
Pivot, all in the intended direction — lead the middling card, keep the 4-pip workhorses and the
top card.

### Measured — section 6's protocol, 999 games per run

| run | hand-quality | standard | twin floor |
| --- | --- | --- | --- |
| vs standard x2 | 30% wins, 17.1 power, rank 2.02 | **35%**, 18.2, 1.96 | — |
| twinned | 31% / 31%, 16.9 / 17.1 | **38%**, 19.1, 1.86 | **~0 points, 0.2 power** |

**Measurably worse: 5-7 points behind on a floor of zero.** The cleanest negative result in this
register — larger than the lore result (3k) and on a tighter floor. Does not ship; the features stay
at weight 0 and `handBot` stays in the tree so the measurement can be reproduced, as `rivalBot` did.

### Why a sensible-looking idea lost points

The divergences the gate showed were "hoard the good cards" in every case, and that is the bug, not
the feature working: **a hand is not a store of value, because the chapter clock expires it.** Cards
kept for their pips or their surpass option die worthless when the chapter ends; leading the 2 now
is worth more than banking the 4, because "now" is the only time a card is guaranteed to have. The
features priced the option and not its expiry, so the bot paid real tempo — the initiative fights
and pip-turns it declined — for options it frequently never exercised.

This refines section 0's dictum rather than contradicting it. The wins (goal layer, replies) let the
evaluator see something *about the world*; this let it see an asset and mispriced the asset's decay.
New information is not automatically neutral-or-better: attached to the wrong price, it is a bias
with good intentions.

An honest follow-up would price the hand *relative to the chapter's remaining rounds* — a card in a
six-round chapter is an option, the same card one round from scoring is nearly dead weight. That is
a new experiment with its own twin run, not a re-tune of this one; nothing here licenses it beyond
noting the shape.

### The register at this point

Six consecutive evaluator ideas measured null or worse: guard (3j), lore (3k), rival intent (6,
re-confirmed worse 12), the Weapon option (9, null on strength, shipped on behaviour), and now hand
quality — against two ideas that ever cleared a floor: the goal layer and the replies. The bar for
the next idea is not "plausible and unpriced"; it is "explains a loss the bot actually suffers".

## 16. Loss forensics — hard's losses are variance, not a leak

Section 15 set the bar for the next strength idea: it must explain a loss the bot actually suffers.
Nobody had ever looked at the losses. This section is that look, and the answer is that at this
resolution **there is no leak to find**.

### The anomaly, and the method

At two players `hard` beats `standard` 63%-37% on a zero twin floor — so one game in three, a
strictly stronger bot loses to a strictly weaker one. How much of that is dice and card luck, and
how much is a systematic hole?

Two 320-game corpora, regenerated by arena index (seed 1, Board2Frontiers, indices 0-319,
`seatsForGame`/`seedForGame`, the stepBot loop with `runBots`' exact threading), each game captured
as its full log plus per-decision margins and per-chapter power/hand snapshots:

1. **hard vs standard** — the measurement corpus. Losses mix leak and luck.
2. **hard vs its own twin** — the variance control. Twin losses are coin-flips by construction, so
   any feature correlated with losing *there* is what losing looks like, not what causes it.

Sanity held exactly: the regenerated corpora came out 62.8% and 50.0%. A real leak must
discriminate hard's losses to standard **beyond** its losses to the twin.

### The result — 24 features, nothing survives the control

Per-game features from the log and snapshots, ranked by |d(vs std)| - |d(twin)| (Cohen's d,
lost-vs-won):

| feature | d (vs std) | d (twin) | delta | reading |
| --- | --- | --- | --- | --- |
| power gap, ch5 | -1.96 | -1.73 | 0.23 | "behind at the end" — a tautology of losing |
| ambitions won | -1.81 | -1.61 | 0.19 | near-tautology: ambitions are the power |
| surpasses | -0.26 | +0.10 | 0.16 | small, inside noise at n=119 losses |
| declares made | -1.42 | -1.33 | 0.08 | effect, not cause |
| *everything else* | | | <=0.06 | nothing |

The mechanism space the register has ever implicated is all here and all flat: pip waste (d 0.19
vs -0.15), unspent hand at chapter end (0.06 vs -0.02), trophies given through the p14 rule (0.00
vs -0.06), interception suffered, battles initiated and received, initiative seizes, lead/copy/pivot
mix, decision margins (d -0.69 in **both** corpora — close calls are what being behind feels like,
not why), and resource events. Several features discriminate twin losses *more* than losses to
standard (early power gaps, copies), and the loss trajectory swings late — mean gap +0.16 at
chapter 2, -2.89 at chapter 3, -9.05 at chapter 5 — which is variance compounding, not a hole being
dug early and paid for later.

**The counterfactual stage was designed to validate the top discriminator by swapping the implicated
decisions in lost games and measuring the flip rate. It had no target.** The kill switch built into
the plan fired: hard's losses to standard are statistically indistinguishable from its losses to a
copy of itself.

### What this settles, and what it does not

- **The 37% is the price of a stochastic game**, not a defect. Arcs deals hidden hands and rolls
  dice; a 26-point edge on a zero floor is what a real skill gap looks like *through* that noise,
  and the residual losses are the noise.
- **It retroactively explains the experiment graveyard.** Six evaluator ideas measured null or
  worse (sections 3j, 3k, 6, 9, 12, 15) because there was no systematic loss for them to fix. The
  register's two wins — the goal layer and the replies — dated from when such losses still existed.
- **Limitations, honestly:** 24 aggregate features cannot rule out decision-level blunders that
  leave aggregates unmoved; 3-player play (kingmaking, table dynamics) is unexplored; and "no leak
  at this resolution" is a statement about these features on 320 games, not a proof.

### Where strength work goes from here

Not through the evaluator, until someone finds a loss this analysis could not see. The productive
levers left are the ones that never depended on a leak: behavioural quality (a no-op discard priced
identically to a useful spend still reads as broken), Experiment B's over-resourcing (about winning
*uglier*, not losing), and a rule-handicap rung for players who want a harder opponent than honest
play can currently provide.

## 17. The blunder oracle — hard's losses are not all variance after all

Section 16 found no aggregate leak and named its own blind spot: decision-level mistakes that leave
aggregates unmoved. This section hunted them with a rollout oracle, and found them.

### The oracle

Not a deeper search — a deeper search would still judge positions with the same `valueOf` that six
ideas failed to improve. Instead, ground truth by rollout: at a decision where hard chose A over its
own runner-up B, play the game to completion M=12 times from each (same shipped bots, common
re-seeded RNG salts across the pair), and let `blunder = winRate(B) − winRate(A)`. Positive means
the bot's own second choice was better in reality than its evaluation said.

Protocol: 40 lost + 20 won (placebo) games from the section 16 corpus, every hard card-play and
declare decision with a scoreable runner-up — 2,115 decisions, ~50,000 full-game continuations.
Every re-driven game reproduced its corpus winner exactly, and salt independence was spot-checked
both ways before the fleet ran.

### The result

| class | corpus | n | mean blunder | se |
| --- | --- | --- | --- | --- |
| card plays | **lost** | 1040 | **+0.022** | 0.007 |
| card plays | placebo (won) | 525 | **−0.027** | 0.008 |
| declares | lost | 336 | −0.004 | 0.011 |
| declares | placebo | 214 | −0.070 | 0.015 |

Cluster-robust at game level (the honest unit — decisions within a game correlate): lost games
+0.024 (se 0.007, n=40), placebo −0.026 (se 0.009, n=20), **difference +0.050 ± 0.011, z ≈ 4.3**.

In the games hard wins, its card plays beat its own runner-up by ~2.6% win-probability per decision
— the evaluator earning its keep. In the games it loses, the sign flips: the runner-up was better by
~2.4% per decision. The effect is spread across every chapter and every margin bucket (lost-minus-
placebo: exact ties +0.04, mid margins +0.06, confident margins +0.06) — so it is not the tie-break
noise of section 14's residue, and not confined to desperate endgames. Declares show no effect.

The win-probability trajectory of the chosen action across lost games — 0.54, 0.37, 0.33, 0.18,
0.05 by chapter — says losses are a gradual bleed of many small mistakes, not single catastrophes,
which is exactly why section 16's aggregate features could not see them.

### A statistical trap, recorded because it nearly shipped

The first cut showed a spectacular split: blunder +0.065 when the position was losing
(winChosen < 0.3) against −0.028 otherwise — a clean "the bot misplays from behind" story. It was
mostly artifact: **conditioning on a quantity estimated from the same rollouts that produce the
score selects on shared noise**. Re-split on an estimate-independent conditioner (the corpus power
gap at chapter start), the contrast shrinks to +0.034 vs +0.019 — a mild tilt, not a mechanism.
Any future oracle analysis will meet this trap; this is the warning.

### What this revises, and what it licenses

**Section 16's verdict needs its statement sharpened, not retracted.** At aggregate resolution the
losses look like variance; at rollout resolution roughly a 5% per-decision swing separates lost
games from won ones, and the bot's own candidate list contained the better action. The 37% loss
rate is not all luck — a recoverable fraction of it is card-play decisions the evaluator gets wrong
and a rollout can identify.

This meets section 15's bar — a loss the bot actually suffers, quantified, mechanism in hand — and
it is the missing justification for the one big idea the register had no evidence for: **the oracle
is a policy-improvement operator, and its output is exactly the low-noise training target that the
fitting attempts (3f-3i) lacked**. Rollout-ranked card plays are too slow to ship (~70s per
decision) but are precisely the AlphaZero-style improved target a learned evaluator would train
toward. Alternatively, distilling what distinguishes rollout-preferred runner-ups into a cheap
feature is a normal section-0-shaped experiment.

An eyeball note for whoever goes next: several of the largest individual blunders decline a
Surpass the oracle likes, and one carries an evaluator margin of 11.5 with the rollouts 12-0
against it — worth a look as a possible search-line pathology before any grander theory.

## 18. The margin-11.5 pathology — the evaluator cannot see a pending declaration

Section 17's eyeball list flagged one decision where the evaluator's margin was 11.5 and the
oracle's rollouts went 12-0 the other way. Investigated: game 44, step 505 — chapter 5, round 4,
hard (red) trailing 11-29 against a threshold of 33, two ambition markers left (6/3 and 4/2),
Empath declared at 9/4 with red dominant.

The two continuations are deterministic and differ by one thing:

| | chosen: Lead Administration-4 (score -0.4) | runner-up: Lead Mobilization-5 (score -11.9) |
| --- | --- | --- |
| the 6/3 marker | **yellow declares Keeper with it** — +6, reaches 35, wins on threshold | **red takes it re-declaring Empath** — Empath pays 20, yellow never leads again, red wins 31-29 |

The winning move does double duty the evaluator cannot price: it raises red's own payout *and*
consumes the marker and the lead that yellow's Keeper declaration needed (only the leader declares,
and there was one lead left).

**The search is exonerated.** All four configurations — v3 with no replies, r1x1, r4x2, r4x4 —
score this position within a point of each other and all prefer the losing move, because they share
`valueOf`. (The roots=1 scale-mixing worry raised on the way was checked against the code and is
already guarded: when any line is reply-checked, the winner comes from the checked set alone.)

Two structural blind spots, both confirmed in source:

1. **Rival declaration threat.** The standing terms loop over `observed.declared` only, and
   `declareReadiness` is guarded to self because rivals' hands are hidden. A rival's *undeclared*
   standing — dominant public Relic holdings, a marker remaining, a lead still to come — is priced
   at exactly zero. Here it was the entire game, and it is mostly hand-independent: any 5 or 7
   declares Keeper.
2. **Threshold nonlinearity.** `valueOf` is linear in power. Yellow at 29 against a threshold of 33
   means +6 is not six points, it is the game; nothing prices distance to the threshold.

This is the first section-0-shaped discovery to come from an actual lost decision rather than from
armchair plausibility — the oracle (17) surfaced it, and any fix meets section 15's bar by
construction, with a concrete game it must flip. The candidate feature and its experiment are the
next entry.

## 19. The threat feature, killed at its gate — the section 18 loss is cross-round

Section 18 supplied what no feature candidate ever had: a specific lost game the fix must flip.
The plan made that flip the gate — the smallest weight that flips game 44 step 505 is the
experiment's weight, and no arena time is spent until it does. The gate killed it, for zero arena
cost, and the reason is worth more than the feature.

### The feature, as built

`undeclaredThreat`: the top remaining marker's high x the standing share (`metric` vs
`rivalHoldings`, the standing loop's own step function), gated on holding any cards, computed for
**every** faction from public information — no self-guard, so a rival's pending declaration flows
into `valueOf`'s `mine - best`. Weight 0 in the shipped sets; `threat.ts` switches it on;
`SearchOptions` grew an optional `weights` (defaulting to `STANDARD_WEIGHTS`, behaviour-preserving)
so an experiment set can sit under the search. All semantics pinned by tests, five mutations killed.

### The gate, and how it failed

| probe | result |
| --- | --- |
| heuristic bot, w = 0.5 / 1.0 / 1.5 | every candidate shifts by the same constant; order unchanged |
| search bot, w = 0.5 / 1.0 / 1.5 / 2.5 | the gap moves the **wrong way** (11.5 -> 11.5 / 11.5 / 12.3 / 9.1) |
| threshold term | cancels by inspection — yellow is at 29 in both candidate end states |

The heuristic result has a mechanical cause worth remembering: the 1-ply probe resolves
intermediate asks by *declining* them, so no probed line ever consumes a marker, and any
marker-dependent term cancels between candidates. Only the search explores declares — and there the
losing line's taxes feed the actor's own threat term, widening the gap.

### Why nothing static can flip this game

The winning move's value is **cross-round**: leading Mobilization-5 retains the initiative, so
red's *next* lead — Aggression-6, the only card that can declare Empath — takes the last worthwhile
marker and denies yellow's Keeper. At the end of red's current turn, the two candidate states
differ only in which card was led; the marker, yellow's standing, yellow's power and the threshold
distance are identical in both. The value lives in round 5, and no feature of a round-4 end state
can see it. Both of section 18's blind spots are real *descriptions*, but as end-of-turn features
they are inexpressible for exactly the game that exposed them.

### What this buys the register

- **The gate discipline worked.** Section 15's bar ("a loss the bot actually suffers") turned out
  to double as the cheapest possible kill switch: the experiment died in a two-minute probe instead
  of two hours of arena.
- **The section 17 blunder mass is at least partly horizon-shaped, not feature-shaped.** The search
  covers the own turn and one rival reply; it has never crossed into the actor's *next* round.
  That is a different axis from section 14's null (more deals at the same horizon) and section 7's
  null (wider beams at the same horizon) — untested, and now with a concrete game it would flip.
  It is also exactly the value a learned evaluator trained on rollout outcomes would absorb
  implicitly, which remains the register's standing "big idea".
- The feature stays in the tree at weight 0 with pinned semantics — inert, and exact — so a future
  arena run has something to switch on without re-deriving it.

## 20. Cross-round foresight — provably right in the pinned game, null in the aggregate

The section 19 target, built and measured: `ForeseeOptions.rounds` lets the reply drive play
through the actor's own next turn (same reply policy) and the rivals' answer to it, landing a round
later or at the end of the game. Default 1, byte-identical to v4 everywhere; `search-v5(3x14,r3x2,2r)`
is the configuration that crossed the gate.

### What the gate bought before any arena time

- **`roots: 1` makes any deeper horizon structurally inert.** The winner comes from the checked set
  alone, so re-scoring the single checked root can never change the choice — v5-r1x1 watched
  Administration-4's score fall from -0.4 to -6.9 and picked it anyway. Crossing rounds needs
  `roots >= 2`. This also sharpens section 14 retroactively: at `roots: 1` the reply dial could
  never have changed a decision for horizon reasons, independent of sampling.
- **The pin's wording was over-specified, and the oracle adjudicated.** At r3x2 the bot picks
  `Pass`, not `Lead Mobilization-5` — and rollouts score Pass **12/12**, alongside Mobilization-5's
  12/12, against Administration-4's 0/12. The shipped pin asserts "an oracle-winning move, losing
  move outranked": ground truth, not taste.

So the horizon provably corrects the section 18 blunder. Then the arena:

### Measured — 999 games per run, 2-player

| run | v5(r3x2,2r) | opponent | verdict |
| --- | --- | --- | --- |
| vs **hard** (v4 r1x1) | **50%** wins, 31.4 power | 50%, 31.1 | dead level |
| twin pair | 50% / 50%, 30.9 / 30.9 | — | floor ~0 |
| vs standard | 61%, 31.5 | 39%, 25.5 | the v4 lineage number, within noise |

**Null on a zero floor, at roughly four times the per-decision cost.** The configuration that
demonstrably wins the section 18 game — and games like it — gains nothing in aggregate. Whatever
the deeper horizon buys in marker-endgames it returns elsewhere, plausibly through the weaker
delegate self-model and the longer playout's variance; the lineage run confirms it lost nothing
either.

### The pattern, now three axes wide

| more of what | sections | result |
| --- | --- | --- |
| beam width and depth | 7 | null |
| determinized deals | 14 | null |
| **reply horizon (rounds)** | **20** | **null** |

Fixing a spectacular, verified, oracle-adjudicated blunder class does not move win rate when the
class is rare — the same lesson section 15 taught for features, now taught for horizons. And with
this, section 17's ~5%-per-decision leak is beyond every search-side extension tried: the losses
are real, identifiable by rollout, and not recoverable by pushing the current evaluator further
along any measured axis.

Caveat for whoever reads this later: one configuration at one rounds depth was measured, not the
axis exhaustively. But three axes of the same shape is a pattern, and the register's rule stands —
the next attempt must argue why it differs from all three, not just from one.

### What ships, and what stands

`rounds` stays in the tree at default 1 — infrastructure, a pinned correction of the section 18
game, and the roots-interaction finding, at zero cost to any shipped bot. `hard` stays v4 r1x1:
same strength, a quarter of the thinking time. The register's one remaining big idea is the
**learned evaluator**, now motivated three ways: the oracle supplies the low-noise training targets
the fitting attempts lacked (17), the value it must learn includes exactly the cross-round dynamics
no static feature can express (19), and search cannot substitute for it on any measured axis
(7, 14, 20).

## 21. Purposeful movement — the move-reversal penalty (#50)

**The report was right, and measurable:** under the shipped bot 14% of all moves (88 of 615 in eight
probe games) were same-round A-to-B-to-A reversals, and every sampled catapult chain returned to its
own origin. The mechanism: no feature reads where a ship stands, so every Move candidate scores
identically, the strictly-greater tie-break keeps the earliest offer, and the board's adjacency
lists are 2-cycles. The prompt-keyed repeat guard only blocks the third leg, because the fleet-size
prompt names the destination — so the shape was always a round trip.

**What shipped:** `AskedThisTurn` carries the turn's movement legs, `Probe.undoes` marks a leg that
exactly reverses one already made, and the heuristic charges it through a `moveReversal` weight —
zero in the baseline and in standard, so both are byte-identical, and 1 in `mobileBot`, which became
`normal`. Probe games: reversals 14% to zero. Arena, 240 three-player games with a twin: mobile 33%,
twin 31%, standard 35% — parity, to about ±9 points at that size.

**What was measured and parked:** positional pull (`gatesHeld` for catapult blocking, a graded
per-ship proximity field toward rivals and unexploited resources, with the probe peeking through the
fleet-size step so destinations could differ) lost: 28% against standard's 43%, with 41 of 240 games
unfinished, cause never found. The features stay in `value.ts` at weight zero. That measurement was
taken with section 22's harness defect in place — Move's value is invisible at the pip menu — so it
says positional pull does not help *that* harness, not that it cannot help a better one.

## 22. The one-ply harness is the binding limit — a review of everything above

A full review of the register, the code and live games (October 2026) found that the harness every
bot shares has two defects that bound most of what this document measured. It also found the arena
measuring less precisely than section 0 claimed. Numbers marked *scratch* are single unregistered
runs, mostly without twin controls and on a loaded machine — hypotheses, under the section 4 rule.

### What the harness cannot see

1. **What a pip-funded action does.** `settle` stops at the first ask that still has pips ahead of
   it (`play.ts`), and every sub-ask reached from the pip menu carries `then` back to `turn/pips`. So
   Move, Build, Tax, Influence, Secure and Battle are all scored on the unchanged board at the pip
   menu, and the first offer wins 97-98% of the time (1,207 of 1,228 menus in one census). Secure is
   never taken from a pip menu; every secure comes through the Relic Prelude. Section 2j's fix never
   reached this case (its correction note has the detail). A second defect sits beside it:
   `pipsAhead` counts `total - done + 1`, crediting a phantom half-point to staying inside a
   sub-flow.
2. **The ambition a card would declare.** `settle` declines every declare prompt (`DECLINE`), so a
   card play is charged by `declareReadiness` for holding a declaring card but never credited with
   the marker it would win. Letting the probe resolve the declaration changes about a quarter of
   two-player card plays.

This one-ply machinery makes every decision for easy and normal and 86-88% of hard's (the beam runs
only at card plays). **So the search-side nulls (sections 7, 14, 20) and the "losses are variance"
verdict (section 16) were all measured between bots that share these blind spots.** They say more
search or better weights do not help *this harness*; they do not bound what a harness that can see
the action's outcome would do.

### Smaller findings

- **Hard's replies were inert** (section 14's correction). Dropped; 60 games byte-identical.
- **Ties fall to offer order everywhere,** not only at the pip menu: move destinations tie 99.6% of
  the time, and three-leg move loops still occur after #50.
- **Nothing reads the initiative or outrage.** No AI file references `seized` or `outrage`; seize is
  taken about once in 500 offers.
- **Livelocks remain.** The easy mirror loops between Prelude Arrange and Done on three-player
  seed 126 (about 2% of easy games). The web store had no stuck cap, so such a game never ended; it
  now has one (`BOT_TURN_CAP`, 200 decisions in a turn against a measured maximum of 36, then the
  turn takes its exits).
- **Hidden information leaks to probes**: the court deck's true order through `observe()`, and
  face-down copy cards through `roundPlays` and the log. Measured effect on play: none found. But
  rollout oracles run on the true state, which inflates their labels — section 18 and 20's 12-0
  adjudications and the search-rounds test's re-derived pin used such oracles. With rival hands
  re-dealt, the pinned game-41 position is no longer decided.
  Since closed in `observe()`: a rival's Copy reaches the bot as a play with no card, the log names
  no copied card, and the court deck's order is hidden. Foresee's deal also pools rivals' face-down
  Copies with their hands, so a sampled world no longer knows which cards were copied.
- **Easy reads as broken rather than weak**: about eight forfeited pips per game against normal's one,
  and it burns cards seizing the initiative, because its fumble applies at every ask.
- **Seat advantage depends heavily on the board.** In normal-mirror games the first seat wins 37-50%
  on Board2Frontiers and 91-98% on Board2MixUp2 (scratch). The arena used one board per player
  count; it now rotates boards with `--board all` and breaks results down per board and per seat.

### What the harness fixes are worth (scratch)

- **Declare-aware settle** (resolve the declare prompt in the probe): 141 of 205 two-player games
  against normal on Board2Frontiers, 55.9% ± 2.9 pooled over all four two-player boards; three
  players untested beyond a 1v2 protocol, four players untested.
- **Pip-menu horizon** (keep resolving a pip-funded sub-flow to the next pip menu): 70 of 80
  two-player games against normal, against shipped hard's 45 of 80 on the same games — with three
  known pricing defects still in the patch.

These are the largest effects ever recorded here, which is why they need registering properly
before anything ships: per board, per player count, with intervals.

### What changed with this section

Decision-identical work only: hard drops its replies, the arena reports 95% intervals over seed
units, per-seat and per-board breakdowns and which seat stalled, refuses `--noise` at two seats, and
takes `level:` and `search:...:mobile` specs so shipped bots can be measured by name; the web store
has a stuck cap; the comments and notes that claimed otherwise are corrected.

### Next, in order

1. **Declare-aware settle** as a new opt-in bot — cheapest, and the only direction every reviewer
   supported.
2. **Pip-menu horizon** as a new opt-in bot, after fixing its three pricing defects (the phantom pip,
   Prelude Arrange's flat underpricing, one-sample battle probes).
3. **Easy that fumbles only at card plays**, so it misplays like a novice instead of wasting pips.
4. **Re-baseline the ladder** per board and per player count, four players first — the web default,
   and never measured.

Re-proposing anything in the register's null list on the *current* harness still needs the usual
argument. Re-testing it on a harness with these defects fixed does not.

## 23. The declarer takes hard, and the beam leaves the ladder (#54)

**Section 22's first fix shipped as `declarerBot`** (#54): `mobileBot` with `Bot.settleDeclares`,
so the probe resolves the declare prompt through the bot's own one-ply choice instead of declining
it, and a lead is valued at the better of declining and its best declaration. Farseers' look, which
follows a declaration and lists a rival's real hand, stays declined; a test records every action the
probes perform and fails if one looks. Only leads change: 14 of 77 three-player leads over eight
probe games, and no other decision.

Gated one declarer seat against mobile, seats rotated, over every board of the player count:

| players | games | declarer | chance | power, declarer v mobile |
| --- | --- | --- | --- | --- |
| 2 | 250 a board | Frontiers 71.2 ± 5.4, Homelands 56.0 ± 5.7, MixUp1 50.8 ± 4.2, MixUp2 49.6 ± 3.9 | 50 | +4.2 a game, pooled |
| 3 | 999 | 45.8 ± 2.7, ahead on every board and from every seat | 33.3 | 22.3 v 18.0 |
| 4 | 600 | 40.5 ± 3.2, ahead on every board and from every seat | 25 | 18.0 v 12.0 |

Against the beam at two players, 400 games over the four boards: 58.0 ± 4.3, ahead on every board.
In three-player self-play (`ambition-audit.ts`, 40 games) it declares 8.6 times a game to mobile's
5.9 and wins 64% of what it declares to mobile's 62%. A lead decision costs a median 7-14 ms against
2-5. No game stalled.

What the gates did not cover: the two MixUp boards miss section 22's per-board bar (lower bounds
−3.4 and −4.3 points against −3), at parity on boards where the first seat wins 83-89% whichever bot
sits there; the three-player run with two declarers was not played; the combination with the
pip-menu horizon cannot be, until that bot exists; the audit is three-player only.

**The ladder, measured before it changed.** The first plan moved every rung down one: easy to
mobile, normal to the beam, hard to the declarer, `easyBot` off the ladder. Measured on every board
of each player count — the beam against mobile alone at two players, and all the candidates at one
table at three and four:

| players | games | declarer | beam | mobile | `easyBot` | chance |
| --- | --- | --- | --- | --- | --- | --- |
| 2 | 400 | — | 54.8 ± 4.3, power 27.0 | 45.3 ± 4.3, power 25.9 | — | 50 |
| 3 | 999 | 45.7 ± 2.9, power 23.6 | 26.9 ± 2.6, power 19.4 | 27.3 ± 2.7, power 19.2 | — | 33.3 |
| 4 | 599 of 600 | 32.6 ± 3.3, power 17.7 | 34.4 ± 3.6, power 17.7 | 27.9 ± 3.2, power 16.8 | 5.2 ± 1.8, power 7.0 | 25 |

At two players the beam's edge is mostly one board: 64.0% on Frontiers, 51-52% on the other three.
At three, beam and mobile are the same opponent, by wins, power and mean rank (2.08 each) — section
13's three-player finding, on current main. At four the beam is level with the declarer.

So the plan would have shipped a ladder with a tie at three players and another at four. **What
shipped instead keeps easy and normal and replaces only hard**: easy `easyBot`, normal mobile, hard
the declarer. Every step holds at every count: the declarer is above mobile at two (56.9% pooled,
one seat against mobile), three (45.7 to 27.3 at one table) and four (32.6 to 27.9 at one table;
40.5 ± 3.2 against a 25% line one seat against mobile), and `easyBot` is far below mobile at four
(5.2 to 27.9). That last pair has not been re-measured at two or three players since #27-#51, and
the four-player table carries a seat that hands out wins, which blurs the three above it. Hard also
gets cheaper: a median 7-14 ms a lead for the declarer, against the beam's 0.11, 0.18 and 0.26
seconds a card play at two, three and four players.

**The one unfinished game was a catapult loop, and it was mobile's.** Four-player seed 77 on
Board4MixUp1: the declarer's seat continued a catapult chain from 4-Gate to 2-Gate and back until
`runBots` gave up. Mobile and standard choose the same legs at that ask — the declarer differs
only at leads — so the loop was in the shared delegate. Three things lined up. Staying in the
chain out-scores Stop here by section 22's phantom pip. 2-Gate to 4-Gate gained `battleUnlocked`:
4-Gate held two red and two blue ships, so nobody ruled it, the chain could pass, and arriving
opened a battle. And 4-Gate to 2-Gate won its tie with 5-Gate on offer order. The prompt-repeat
guard read the return to 2-Gate's earlier prompt as unwinding, and `moveReversal` never saw the
leg, because `AskedThisTurn` recorded only `action/move-pick` legs. In the browser the per-turn
cap would end such a turn after 200 decisions through Stop here (`action/skip`, one of the cap's
exits) — five minutes of a bouncing ship at the bot pace.

**Fixed: a catapult continuation is a leg.** `legOf` (`play.ts`) records `action/move-more` beside
`action/move-pick`, so `Probe.undoes` sees a continuation reverse any leg made earlier in the turn.
The action names only its destination, so the origin is read from where the moving group stands;
adding `from` to the action would change the journal's encoding. Seed 77 now finishes in 909
decisions: the ship laps the gate ring (1, 2, 4, 5, 6 and back to 1-Gate) and leaves the chain at
1-Crescent. `mobile.test.ts` rebuilds that position — `standardBot`, with no reversal term, still
bounces there, which keeps the test honest — and its reversal count now includes continuations,
which two-player seed 1 broke twice under the old memory. Most continuations *were* reversals
before: a Move into a gate and the chain straight back out, five of six in six four-player mobile
games. Measured against the commit before the fix, so only the fix differs:

- **Journals.** 145 games played on both — 48 at two players (mobile, declarer), 48 at three
  (easy added), 49 at four (the table's seats above, seed 77 included), every board. The 86 with no
  catapult ask are byte-identical. Of the 59 with one, 42 are identical and 17 diverge, each first
  at a catapult ask. Easy and standard carry `moveReversal` 0, so their own choices never move.
- **Arena, with a twin.** 240 four-player games over every board, seated mobile, the beam, the
  declarer and a mobile twin, so every seat is a bot the fix reaches. Before and after: declarer
  35.4 and 33.8, beam 29.2 and 29.6, mobile 19.6 and 20.8, twin 15.8 and 15.8, each ±4.4-5.6,
  against twin gaps of 3.8 and 5.0. Every game finished both times. Paired by game, 209 ended with
  the same winner after the same number of decisions; 31 changed, 12 of them in who won.

The ladder tables above were measured before the fix. What it leaves: only exact reversals are
charged, so a chain still runs while it has somewhere new to go — every gate leg out-scores Stop
here by the phantom pip, which is why seed 77's ship laps the ring before it stops. That is section
22's `pipsAhead` defect, for the pip-menu horizon (step 2 below). Sprinter Drives legs
(`action/lore-sprint`) are not in the memory either; no arena run here deals lore.

**Section 22's next steps, revised.**

1. Declare-aware settle — this section.
2. **Pip-menu horizon** as a new opt-in bot, after its three pricing defects. Its bar is now the
   declarer, since that is hard. Built, and not yet on the ladder — section 24.
3. **Easy that fumbles only at card plays** — unchanged, and sharper: `easyBot` won 5.2% at four
   players against a 25% line.
4. **Re-baselining the ladder** is done for normal and hard at every count, and for easy at four.
5. **Catapult legs in the move-reversal memory**, so a chain cannot bounce between two gates —
   done, above.

## 24. The pip-menu horizon — `menuBot` and `menuDeclarerBot` (#57)

**Section 22's second fix, as an opt-in flag.** `Bot.settleActions` lets a probe play a pip-funded
action's sub-flow through to the *next* pip menu, resolving each sub-ask by the bot's own one-ply
choice, so Move, Build, Tax, Influence, Secure and Battle are each scored on the board they leave.
`menuBot` is `mobileBot` with the flag; `menuDeclarerBot` adds the declarer's `settleDeclares`. The
two flags touch different decisions — the declarer changes leads, this what follows them — and at a
pip menu the two bots score every candidate the same (`menu.test.ts`). Neither is on the ladder.

The review's scratch build of this had three pricing defects; building it properly found two more.
All five are fixed under the flag, so every shipped bot — and the frozen baseline — keeps its
arithmetic. Checked by playing the same 36 games on `main`'s engine and this one: three seeds on
every board of each player count, normal and hard seated, easy added at three and four players —
every action identical.

1. **The horizon.** `settle` stopped at the first ask with pips ahead, which for an action bought
   at the pip menu is its own first sub-ask. With the flag it plays on to an ask that offers
   `turn/end`, the forfeit — the pip menu, and nothing else (`isPipMenu`).
2. **The phantom half-pip.** A sub-ask's `then` carries the same `done` as the menu it came from, so
   `pipsAhead` counted the pip being spent as still ahead: half a point for stopping inside a
   sub-flow. Exact counting adds the `+ 1` only at the pip menu. The catapult chain shows it best:
   at seed 2 step 72 mobile's every "Continue" out-scores "Stop here" by exactly 0.5; with the flag
   every option counts the same pips.
3. **The Prelude.** None of the card's pips is spent in the Prelude, so a probe that stopped there —
   on the arrange board, say — counted none, and Arrange sat its card's pips × 0.5 below Begin.
   Exact counting reads the `pips` the Prelude's actions and `turn/prelude` continuations carry.
4. **One roll per Battle.** Sampling fired only if the candidate action itself moved the generator,
   and a pip-menu Battle rolls three asks into its sub-flow, so it was judged on one imagined roll.
   With the flag, whether to sample is read off the whole settled line: five rolls for a Battle, one
   for the Move beside it.
5. **Arrange decisions cost the square of their options.** Each swap's probe re-decided the arrange
   board inside itself. `settle` now counts the question being decided as answered, and a line that
   comes back to it stops there — so a swap's probe resolves nothing, and an arrange decision costs
   a median 8-10 ms where the review's build took 3.1 s at four players.

**And two livelocks the fixes made, both Arrange and `Done` forever.**

- *Arrange tying a Begin that ends the game.* Begin ends the game on power in some Preludes. An
  early build that played Arrange's line on through `Done` and Begin saw the game end there too, so
  Arrange tied Begin and won on offer order — and the repeat gate could not stop it, because the
  line had "gained" the win. Four games in twelve never finished. The fix is the stop in (5) read as
  a repeat: a line that settles back at the question being decided `repeats`, and the gate rules it
  out unless it gained something. With (3), an Arrange that does improve the board still prices at
  Begin's pips and can win honestly.
- *A Begin read as coming back.* The first gate run left 9 of 2,399 games unfinished, the new bot
  stuck in every one. A seat with no legal action for its card's suit ends its turn at Begin (the
  engine logs the pips as lost), and the same seat can be asked next — in game 291, red followed and
  then led the next round. Begin's line played on into that seat's next turn, to a Prelude whose
  prompt is the one being decided word for word, so the stop in (5) read Begin as a line back to its
  own question. Every option was then a repeat that gained nothing, and with nothing eligible the
  gate falls back to the best score: Arrange. All nine stuck games were this, at every player
  count. Settling through actions now stops where the turn ends, by `turnKey`, even when the same
  seat is asked next, and a line counts as back at its question only in the same turn. All nine
  games finish.

Both looping games are tests: two-player Board2Frontiers seed 1, and game 291 of the two-player
gate.

### Where the probes stop, and what they cost

Over three menu-declarer self-play games, one at each player count (12,557 settled probes):

| the probe stopped | share |
| --- | --- |
| at the end of the turn, another seat to play | 44.2% |
| at the next pip menu | 43.4% |
| back at the question being decided | 6.7% |
| at the end of the turn, the same seat asked next | 3.7% |
| at `SETTLE_LIMIT` | 0.74% |
| at a rival's ask — only "keep this hand, or draw a new six?" as a chapter opens | 0.68% |
| at the end of the game | 0.51% |

No rival is asked anything mid-action, so the probes never decide for another seat.

Decision time, each bot in self-play: four games at each player count, seeds 31 and 32 on two
boards. Medians for menu-declarer, the declarer's in brackets:

| players | pip menu | pip menu with Battle on it | card play | arrange |
| --- | --- | --- | --- | --- |
| 2 | 4 ms (1), max 80 ms | 49 ms (1), max 0.33 s | 5 ms (6) | 10 ms (10) |
| 3 | 6 ms (2), max 116 ms | 97 ms (2), max 2.12 s | 10 ms (10) | 8 ms (28) |
| 4 | 9 ms (3), max 200 ms | 162 ms (3), max 1.13 s | 17 ms (17) | 10 ms (12) |

A pip menu with Battle on it is the cost: five sampled rolls, each settled to the next pip menu.
Three of the 268 such decisions took over 1.5 s, all at three players. A card play costs what the
declarer's does, and an arrange decision less — the declarer's reach 0.3-0.7 s at the 95th
percentile. The slowest decisions are elsewhere and not this bot's: dice-pool choices of up to 20 s
in these games, for both bots, with up to 226 options each sampled five times.

### The census

One menu seat against mobile, seats rotated — six seeds on Board2Frontiers, three on
Board4Frontiers — counting each pip menu the bots met and what they bought there:

| | players | pip menus | best option tied | Secure | Influence | Move | Tax |
| --- | --- | --- | --- | --- | --- | --- | --- |
| mobile | 2 | 639 | 69.8% | 0 | 28 | 254 | 177 |
| menu | 2 | 641 | 15.9% | 62 | 178 | 92 | 116 |
| mobile | 4 | 1,871 | 69.5% | 0 | 175 | 704 | 340 |
| menu | 4 | 602 | 17.1% | 73 | 233 | 80 | 65 |

Mobile still never Secures from a pip menu; menu does in about one menu in ten. The biggest shift is
toward Influence: 4% and 9% of mobile's pip menus, 28% and 39% of menu's.

### Measured

First a sweep, one seat against copies of mobile, every board (scratch; 360 games, all finished):

| bot | 2 players (80) | 3 players (60) | 4 players (40) |
| --- | --- | --- | --- |
| menu | 80.0 ± 8.5 | 65.0 ± 13.0 | 50.0 ± 10.3 |
| menu-declarer | 81.3 ± 8.4 | 73.3 ± 12.2 | 75.0 ± 12.7 |

against chance lines of 50, 33.3 and 25. One seat against copies flatters the odd one out, so the
gates put hard — the declarer — at every table, one seat a bot, seats rotated, every board:

| players | games | menu-declarer | menu | declarer | mobile | chance |
| --- | --- | --- | --- | --- | --- | --- |
| 2 | 800 | 75.9 ± 2.7 | — | 24.1 ± 2.7 | — | 50 |
| 3 | 999 | 68.6 ± 2.8 | — | 19.8 ± 2.3 | 11.6 ± 2.0 | 33.3 |
| 4 | 600 | 44.8 ± 3.7 | 26.0 ± 3.1 | 22.0 ± 2.9 | 7.2 ± 1.9 | 25 |

Power per game, in the same order: 36.8 v 22.1 at two players; 30.6, 18.5 and 15.2 at three; 21.6,
17.1, 14.7 and 10.4 at four. Every game finished and no seat stalled. Menu-declarer leads on every
board — 73.0-77.5% at two players, 61.0-73.9% at three, 40.1-47.3% at four — and from every seat:
its weakest is yellow at two players (61.5%, against the declarer's best, 38.5% as red), blue at
three (60.4%) and white at four (35.3%, where no other bot passes 16.7%). At four players menu,
without the declarer's leads, also finishes above the declarer: 26.0 against 22.0 with the
intervals overlapping, power 17.1 against 14.7, ahead on every board but by under two points on two
of them.

The first gate run, before the turn stop, is the one that found the second livelock; its finished
games gave the same picture (76.5, 69.4 and 44.2% for menu-declarer).

### What this does not cover

- **The ladder.** Hard is still the declarer; whether menu-declarer replaces it is a separate change
  to `levels.ts`.
- **Menu on its own** met the declarer only at four players, so which of the two flags carries the
  gain at two and three players is not measured.
- **No twin run.** No gate seated a copy of a bot beside it, so the tables carry no measure of their
  own seat noise beyond the intervals.
- **Lore.** No arena run deals lore, so actions that lore extends — and Sprinter Drives legs, which
  the move-reversal memory still does not see (section 23) — are not in these numbers.
- **The census** is two boards, and what the remaining 16-17% of ties are between was not broken
  down.
- **`SETTLE_LIMIT`.** 0.74% of probes stop there and are scored mid-flow.
- **Dice-pool choices** take up to 20 s, for the declarer too. That is older than this bot and a
  separate fix.

## 25. Every rung up one bot: mobile easy, the declarer normal, menu-declarer hard (#58)

**The ladder now runs `mobileBot`, `declarerBot`, `menuDeclarerBot`**, and `easyBot` leaves it.
Above easy each rung is the one below with one more of section 22's harness fixes: normal resolves
the declaration a lead would make, hard also plays a pip-funded action through to the next pip
menu.

Measured on #57's code, every board of each player count, seats rotated; power a game in brackets:

| players | games | table | hard | normal | easy | `easyBot` | chance |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 2 | 800 | head to head | — | 57.8 ± 2.8 (28.6) | 42.3 (23.5) | — | 50 |
| 2 | 800 | head to head | 75.9 ± 2.7 (36.8) | 24.1 (22.1) | — | — | 50 |
| 2 | 800 | head to head | — | 83.5 ± 2.3 (32.9) | — | 16.5 (11.8) | 50 |
| 3 | 999 | one table | 68.6 ± 2.8 (30.6) | 19.8 ± 2.3 (18.5) | 11.6 ± 2.0 (15.2) | — | 33.3 |
| 3 | 998 of 999 | one table | 67.1 ± 2.8 (30.9) | 32.1 ± 2.7 (22.7) | — | 0.8 ± 0.5 (6.4) | 33.3 |
| 4 | 600 | one table | 60.2 ± 3.5 (25.4) | 30.0 ± 3.6 (18.8) | 7.7 ± 2.0 (11.3) | 2.2 ± 1.1 (5.1) | 25 |

The rows with a hard seat come from section 24's gates and from this section's ladder runs; the
two-player declarer-against-mobile row is new, on current `main` — section 23's 56.9% predates
#56, which changed both bots' catapult choices. Every game finished but one, below, and no other
seat stalled.

**Why mobile for easy, not `easyBot`.** With `easyBot` kept, the step from easy to normal is the
largest on the ladder: 83.5% head to head at two players, and `easyBot` wins 0.8% and 2.2% at the
three- and four-player tables. It also still loops in a Prelude — Arrange, Done, Arrange — which
the three-player ladder run hit once in 999 games (Board3Frontiers seed 46, `easyBot` as red). The
same position loops on `main`'s engine with `main`'s `easyBot`, so it is section 22's livelock, not
this change; the web store's turn cap ends it after 200 decisions, about five minutes at the bot
pace. No level on the new ladder has been seen to loop, so the cap's test (`bot-stuck-cap.test.ts`),
which reached that loop through the easy level, now hands the store `easyBot` itself.

**The steps are not even.** Easy to normal is the small one at two and three players: 57.8% head
to head at two — 70.0% on Board2Frontiers, 56.5% on Board2Homelands, 54.0% on Board2MixUp2 and
50.5% on Board2MixUp1, where the first seat wins most games whichever bot sits there — and 19.8% to
11.6% at three, power 18.5 to 15.2. Normal to hard is large everywhere: 75.9% head to head, then
68.6% to 19.8% and 60.2% to 30.0%. Only at four players are the power steps close: 7.5 and 6.6. The
alternative kept `easyBot` as easy, normal and hard as here, and would have had the large step at
the bottom instead.

**What a player meets.** A saved game loads against the bot its level names today: a normal game,
which stores no level, as saves from before levels do, now plays the declarer where it played
mobile; `levels.ts` already says a level is not a promise about which bot a save keeps. Hard thinks
longest at a pip menu with Battle on it: a median 49-162 ms, up to 2.1 s (section 24). The slowest
decisions are older than this change and on every level: choosing battle dice, each option rolled
five times. In mobile's own four-player self-play one such choice, 287 options, took 73.5 s; the
declarer's and hard's took up to 20 s in section 24's games. The web app decides on the page's main
thread, so a choice like that freezes the page.

### What this does not cover

- **No twin run**, as in section 24.
- **No three-player table with all three rungs and `easyBot`.** The three-player rows are two
  tables; the four-player one seats all four.
- **Bot against bot.** These say which level beats which; how large each step feels to a person is
  not measured.
- **Lore** is not dealt in any run here.
- **The dice choice** above is not fixed here.

## 26. The dice menu: one battle's answers shared between its rolls (#59)

**Choosing battle dice took up to 75 s on every level and now takes about a second, and no decision
changed.** The choice section 25 reported — mobile, four players, 287 pools, 73.5 s — was re-timed
at 75.4 s on `main` and takes 0.8 s here, picking the same pool.

### What was slow

Every pool on a dice menu is probed `SAMPLES` times, and every sample is settled: the roll's hits
are assigned one at a time, its raid keys spent and any stolen resource made room for, each through
the bot's own one-ply judgement. A 287-pool menu is 1,435 settled rolls of up to ten asks each.

### What changed

- **Answers are shared within one decision** (`BattleMemo`, `play.ts`). Every sampled roll starts
  from the decision's own board and differs only in the generator, the dice shown, the log's text
  and the counts the faces produced. Two probes that have then taken the same steps hold the same
  board, so the bot's answer depends on the steps, the options offered and the raid keys left. It is
  stored under those and reused by another pool, another sample, or a larger roll still placing its
  first hits.
- **Sharing declines what that argument does not cover.** It starts at the battle's first
  resolution ask, and only when the state there is the decision's own, object for object, with
  nothing but log lines added: one for the roll, one for each reroll before it, the count kept in
  the key. A roll that changed anything else — Irregular's Weapon discard — settles alone, and
  sharing ends when the generator moves.
- **A lone option is answered without asking the bot.** Every settled roll ends on one, "confirm
  the damage".
- **`parseFigureId` keeps what it has parsed** (`ids.ts`), frozen: the evaluator parses every figure
  on the board for every position it scores.

The change was first built on #55's base and is carried here over #56-#58. Settling through actions
(section 24) takes a finishing exit at a repeated prompt, which that build did not have; the exit
goes on the shared path with every other step. Rerolled rolls were added to what is shared after
the comparison below showed them as the slowest menus left.

### Measured

**Decisions.** 120 games were played on `main`'s engine and on this one and their journals
compared: 84 base games and 36 with leaders and one lore card each, at two, three and four players
on every board, three seeds a table, seating hard, normal, easy, `menuBot`, `easyBot` and
`standardBot` between them. All 120 journals are byte-identical — 76,659 decisions — and every game
finished. Twelve games ran at once, so the times in this table are under load:

| set | players | games | decisions | compute, s | dice menus of 1 s or more |
| --- | --- | --- | --- | --- | --- |
| base | 2 | 36 | 15,412 | 236 → 94 | 18 → 0 |
| base | 3 | 24 | 15,031 | 810 → 148 | 64 → 1 |
| base | 4 | 24 | 19,153 | 865 → 259 | 105 → 1 |
| lore | 2 | 12 | 5,710 | 149 → 71 | 9 → 1 |
| lore | 3 | 12 | 9,889 | 432 → 113 | 48 → 2 |
| lore | 4 | 12 | 11,464 | 767 → 255 | 67 → 6 |

**The slowest menus, one at a time.** Each decision alone on an idle machine, once on each engine;
the pool chosen is the same in every row:

| position | bot | pools | `main` | here |
| --- | --- | --- | --- | --- |
| Board4MixUp1, seed 32, step 921 (mobile in every seat; section 25's) | mobile | 287 | 75.4 s | 0.8 s |
| Board3CoreConflict, seed 31, step 426 | normal | 226 | 35.0 s | 0.4 s |
| Board4MixUp2, seed 32, step 536 | `standardBot` | 153 | 20.1 s | 0.8 s |
| Board3Frontiers, seed 11, step 566, lore | easy | 226 | 26.2 s | 0.5 s |
| Board4MixUp3, seed 11, step 787, lore | `menuBot` | 117 | 28.9 s | 4.5 s |
| Board4MixUp1, seed 11, step 894, lore | `menuBot` | 153 | 28.8 s | 8.7 s |
| Board3CoreConflict, seed 33, step 565 | `menuBot` | 46 | 5.2 s | 1.5 s |

### What stays slow

- **A reroll in the hand of a bot that settles through actions** — hard and `menuBot`. Skirmishers
  (in the base court deck), Seeker Torpedoes, Tricky and Empath's Vision put a reroll ask between
  the roll and its hits, and `settle` answers it by one-ply probes in every sample: about 26,000 of
  them at step 744 of the Board4MixUp1 lore game above, another 153-pool menu. The last three rows
  of the table are this case. Sharing reaches the hits after the reroll and not the reroll
  question, whose options name the faces rolled.
- **Those probes are also blind.** Each lands before any hit is placed, on the board as it was, so
  the reroll inside a probe is chosen on nothing. A bot that does not settle through actions — easy
  and normal — stops its probe at the reroll ask instead, because the ask's options carry the
  turn's pips, which is `settle`'s horizon: put in `menuBot`'s seat at step 744, normal performed no
  `battle/reroll` at all, not even the one that keeps the dice. So a pool its holder could reroll is
  scored before a hit lands. Both are older than this change and both are about play, not only
  time. The fix — keep the dice inside a probe, as `settle` declines the other optional steps —
  changes decisions, so it is not made here.
- **Decisions that are not dice.** With twelve games at once, hard's moves and its pip menus in the
  lore games took up to 3.9 s (6.4 s on `main`) and an arrange decision 1.4 s.
- **The page's main thread.** The web app still decides there, so whatever is slow still freezes
  the page. A Worker is a separate change.

### What this does not cover

- **No arena run.** The journals are identical, so the arena has nothing to measure; the claim that
  play is unchanged rests on those 120 games.
- **The new unit test covers less than the comparison.** `battle-dice.test.ts` asserts that one
  55-pool menu scores the same with sharing on and off, and it fails when a stored answer is wrong.
  It still passes with the key made too coarse in two ways: the path left out, and the battle
  context dropped from every option. The 120 games are what cover the key — with the path left out
  of it, 14 of their journals differ from `main`'s.
- **Lore** is one card a player, and every table is three seeds.
- **Each one-at-a-time timing is a single run.**
- **A raid that steals into full slots** was the slowest menu left when this was first built on
  #55's base, at 3.6 s: each probe arranges the slots on its own board, which sharing cannot reach.
  It was not looked for again here.

## 27. A reroll inside a probe: the dice are kept, on every rung (`Bot.settleKeepsDice`, #61)

**A probe that meets a reroll its bot holds now keeps the dice and goes on to the hits, behind a
flag that all three rungs of the ladder set. With the flag, the dice menus section 26 left at
1.5-8.7 s take 0.1-0.7 s, and every level scores a pool it could reroll on what the roll does. In
the arena it is level: eighteen gates — three levels, base game and lore, two to four players — and
none separates a bot with the flag from the same bot without it.** The flag removes a defect and
hard's slowest dice menus. It is not shown to win games. The owner chose to turn it on for every
level; "On the ladder" below has what that did to the steps between them.

### The defect, counted

Section 26 left this under "What stays slow". Skirmishers (in the base court deck), Seeker
Torpedoes, Tricky and Empath's Vision put a `battle/reroll` ask between a roll and its hits
(`offerReroll`, `rules/battle.ts`), and that ask's options carry the turn's pips. A counting
registry at step 744 of the Board4MixUp1 lore game (seed 11), where red holds Seeker Torpedoes and
114 of the 153 pools put that ask before their hits, with each bot seated as red for the one
decision:

| bot | actions performed | of them `battle/reroll` | hits placed | distinct scores | time |
| --- | --- | --- | --- | --- | --- |
| hard, `menuBot` | 39,068 | 26,202 (25,062 rerolling, 1,140 keeping) | 4,396 | 146 | 8.0 s |
| normal, easy | 3,380 | 0 | 884 | 38 | 0.5 s |

Three probes land on the ask, and each takes it for something else:

- **`settle`, for a bot that stops at the first ask with pips ahead** — easy and normal — reads it
  as that horizon. The 114 pools end there, on the board as it was: 38 distinct scores among 153
  pools, and the 884 hits are the other 39 pools'.
- **`settle`, settling through actions** — hard and `menuBot` — answers it through `resolve`, by
  one-ply probes in every sample. Each lands before a hit is placed, so the reroll is chosen on
  nothing, 26,202 times for one decision.
- **The one-ply probe inside a sub-flow** (`shallow`) counts the pips those options carry. This one
  was not in section 26. With pips left, a pool the holder could reroll scores `PIP_VALUE` a pip
  over a pool that lands on a hit, so when hard imagines a pip-menu Battle it imagines the first
  pool it could reroll, not the first offered. In `menu.test.ts`'s fixture the Battle scores 1.2477
  without the card and 1.0877 with it. At step 390 of the game above, hard and `menuBot` choose
  Move; with the dice kept they choose Battle.

### What changed

- **`diceKept`** (`play.ts`) moves a hypothetical position past any reroll its faction is offered by
  taking the option that rerolls nothing, as `settle` declines the other optional steps (`DECLINE`).
  `settle` calls it at the top of every step, before the horizon check; the one-ply probe calls it
  on the position it lands on. It is not one of `settle`'s ten counted steps, so the hits behind a
  kept roll get the budget any roll's do.
- **A holder's probe then takes the steps a probe without the card takes.** Every pool scores what
  it scores without the card, exactly, on the dice menu and on the pip menu (`battle-dice.test.ts`,
  `menu.test.ts`). The kept roll is one log line past the decision's position, which is what
  `BattleMemo` shares (section 26), so the time goes with the rerolls.
- **The real reroll is still the bot's.** When it really rolls it is asked, and answers by its own
  settled lookahead as before.
- **`Bot.settleKeepsDice`** turns it on. The three rungs set it (`levels.ts`): a level is its named
  bot with the flag, and `mobileBot`, `declarerBot` and `menuDeclarerBot` themselves stay as they
  were measured. `scripts/bot-spec.ts` takes a `+keep` suffix on any `--seats` entry, which is how
  the gates below were run, before the rungs carried it: there `level:hard` is the bot without the
  flag.

**Why a flag.** Every bot shares `settle`, the frozen baseline included. With the dice kept for
every bot, the golden game on seed 1 ends [34,12,21] where it is pinned at [35,16,18]; seeds 2 and 3
do not move. That is section 22's case for `settleDeclares` and `settleActions`, so this is opt-in
the same way and the baseline stands.

**With the flag off nothing moved.** Section 26's 120 games, replayed on this tree, give 120
journals byte-identical to #59's: 76,659 decisions.

**Tests.** With Seeker Torpedoes and the flag, mobile and `menuBot` score all 55 pools of the
reinforced gather as they do without the card, reroll nothing and keep 175 times (35 pools, five
samples); without the flag mobile performs no `battle/reroll` and `menuBot` over a thousand, and
neither scores the pools as without the card. Three mutations each fail one of them: `settle` not
keeping, the one-ply probe not keeping, and "keep" taking the first reroll offered.

### Measured

**The positions, re-timed.** Each decision alone on an idle machine, once, with the bot seated for
that one decision. Flag off is #59's behavior. Pools in brackets put the reroll ask before their
hits.

| position | pools | bot | flag off | flag on | pool chosen |
| --- | --- | --- | --- | --- | --- |
| Board4MixUp1, seed 11, step 744, lore | 153 (114) | hard, `menuBot` | 8.0 s | 0.7 s | 3S 0A 5R both |
| | | normal, easy | 0.47 s | 0.56 s | 3S 0A 5R both |
| Board4MixUp1, seed 11, step 894, lore | 153 (114) | hard, `menuBot` | 8.6 s, 8.7 s | 0.6 s | 1S 0A 6R both |
| | | normal, easy | 0.39 s | 0.44 s | 1S 0A 6R both |
| Board4MixUp3, seed 11, step 787, lore | 117 (83) | hard, `menuBot` | 4.5 s | 0.4 s | 5S 1A 0R → 4S 3A 0R |
| | | normal, easy | 0.3 s | 0.4 s | 6S 0A 0R → 4S 3A 0R |
| Board3CoreConflict, seed 33, step 565 | 46 (39) | hard, `menuBot` | 1.5 s | 0.09 s | 6S 0A 0R both |
| | | normal | 0.10 s | 0.14 s | 0S 2A 0R → 5S 0A 0R |
| | | easy | 0.09 s | 0.12 s | 0S 4A 0R → 5S 0A 0R |

At step 744 with the flag, hard performs 12,582 actions and normal 9,082; both keep 570 times (114
pools, five samples), reroll nothing and place the same 4,420 hits, and normal's 153 pools carry 142
distinct scores where they carried 38. Easy and normal pay about a tenth of a second for the hits
they now place.

**Under load.** Section 26's 120 games again, twelve at once, with the flag off and with it on in
every seat. With it on, 9 of the 120 journals differ, 7 of them the lore games at four players, so
the two sides of that row are not the same decisions:

| set | players | games | compute, s | dice menus of 1 s or more | journals that differ |
| --- | --- | --- | --- | --- | --- |
| base | 2 | 36 | 88 → 90 | 0 → 0 | 1 |
| base | 3 | 24 | 147 → 148 | 1 → 1 | 1 |
| base | 4 | 24 | 261 → 268 | 1 → 1 | 0 |
| lore | 2 | 12 | 70 → 70 | 0 → 0 | 0 |
| lore | 3 | 12 | 105 → 106 | 1 → 1 | 0 |
| lore | 4 | 12 | 247 → 230 | 6 → 1 | 7 |

The six were all `menuBot`'s with a reroll in hand, 4.5 to 9.1 s. None is left, and the four dice
menus still at a second or more take 1.0 to 1.9 s. The slowest decisions are now not dice: in two
of the lore games that changed course, a Move of hard's took 7.7 s under load. Alone it takes 7.3 s
with the flag on or off, performing 28,280 actions and no reroll, so it is hard's and not the
flag's.

**Gates.** One seat with the flag against the same bot without it at two and three players
(`--seats level:hard+keep,level:hard`, 800 games; `…+keep,level:hard,level:hard`, 600), two seats
each at four (400), `--board all`, from seed 1, the lore rows with `--lore 1`. Win rate ± the
arena's 95% interval over seed units, mean power in brackets. The last column is the flag's seat on
each board: Frontiers, Homelands, MixUp1, MixUp2 at two players; CoreConflict, Frontiers,
Homelands, MixUp at three; Frontiers, MixUp1, MixUp2, MixUp3 at four.

| level | game | players | finished | flag on | flag off | chance | flag on, by board |
| --- | --- | --- | --- | --- | --- | --- | --- |
| hard | lore | 2 | 800 | 50.0 ± 1.4 (30.5) | 50.0 ± 1.4 (30.3) | 50 | 50.5 / 49.0 / 50.0 / 50.5 |
| hard | lore | 3 | 600 | 33.2 ± 1.8 (24.2) | 33.4 ± 0.9 (24.2) | 33.3 | 33.3 / 30.7 / 33.3 / 35.3 |
| hard | lore | 4 | 400 | 24.5 ± 1.1 (18.5) | 25.5 ± 1.1 (18.7) | 25 | 26.0 / 23.0 / 24.5 / 24.5 |
| hard | base | 2 | 800 | 50.0 ± 0.7 (30.6) | 50.0 ± 0.7 (30.6) | 50 | 49.5 / 50.0 / 51.0 / 49.5 |
| hard | base | 3 | 600 | 32.3 ± 0.9 (23.9) | 33.8 ± 0.5 (24.1) | 33.3 | 32.0 / 32.7 / 33.3 / 31.3 |
| hard | base | 4 | 400 | 25.0 ± 0.3 (19.0) | 25.0 ± 0.3 (19.0) | 25 | 25.5 / 25.0 / 25.0 / 24.5 |
| normal | lore | 2 | 797 of 800 | 48.9 ± 1.4 (27.9) | 51.1 ± 1.4 (27.8) | 50 | 47.0 / 48.0 / 52.5 / 48.2 |
| normal | lore | 3 | 597 of 600 | 33.5 ± 1.6 (22.9) | 33.2 ± 0.8 (22.9) | 33.3 | 32.7 / 34.0 / 32.7 / 34.7 |
| normal | lore | 4 | 400 | 23.6 ± 1.6 (17.7) | 26.4 ± 1.6 (18.1) | 25 | 25.0 / 21.5 / 23.0 / 25.0 |
| normal | base | 2 | 800 | 50.0 ± 0.6 (28.5) | 50.0 ± 0.6 (28.6) | 50 | 49.5 / 50.5 / 50.0 / 50.0 |
| normal | base | 3 | 600 | 32.8 ± 0.7 (22.1) | 33.6 ± 0.4 (22.1) | 33.3 | 30.7 / 34.0 / 33.3 / 33.3 |
| normal | base | 4 | 400 | 24.8 ± 0.3 (17.3) | 25.3 ± 0.3 (17.4) | 25 | 25.0 / 24.5 / 25.0 / 24.5 |
| easy | lore | 2 | 798 of 800 | 49.6 ± 1.3 (23.4) | 50.4 ± 1.3 (23.4) | 50 | 49.0 / 50.5 / 50.0 / 49.0 |
| easy | lore | 3 | 594 of 600 | 33.3 ± 1.6 (19.5) | 33.3 ± 0.8 (19.6) | 33.3 | 36.1 / 31.3 / 32.7 / 33.3 |
| easy | lore | 4 | 398 of 400 | 24.6 ± 1.6 (12.9) | 25.4 ± 1.6 (13.4) | 25 | 24.5 / 23.5 / 25.5 / 25.0 |
| easy | base | 2 | 800 | 49.9 ± 0.7 (23.1) | 50.1 ± 0.7 (23.1) | 50 | 50.0 / 50.5 / 49.0 / 50.0 |
| easy | base | 3 | 597 of 600 | 34.0 ± 0.8 (17.1) | 33.0 ± 0.4 (17.0) | 33.3 | 34.7 / 34.7 / 33.3 / 33.3 |
| easy | base | 4 | 400 | 25.5 ± 0.5 (12.2) | 24.5 ± 0.5 (12.0) | 25 | 25.5 / 25.5 / 26.0 / 25.0 |

**It is level, and the little it leans, it leans down.** One gate of eighteen has chance outside
the flag's interval — hard, base game, three players, 32.3 ± 0.9 — and one has it on the edge the
other way (easy, base game, four players, 25.5 ± 0.5), which is about what eighteen 95% intervals
leave to chance. The flag's seat is above chance in three gates, on it in five and below it in ten,
by 1.4 points at most (normal, lore, four players); the plain mean over the eighteen is 0.3 points
below chance. No board stands apart: the arena prints no interval for a board, a board is a quarter
of a gate's games, and the widest departures from chance are 3.5 points at four players (21.5,
normal, lore, MixUp1), 3.0 at two (47.0, normal, lore, Frontiers) and 2.8 at three (36.1, easy,
lore, CoreConflict). Mean power is within 0.5 in every gate.

**Why the intervals are narrow.** Seeds are held across the seat rotation, so a seed on which the
flag changes no decision is one game played with the seats relabeled, and adds exactly chance. The
interval is carried only by seeds where a holder met a reroll in a probe that mattered, which is
also why the base rows, with one source in the court deck, are tighter than the lore rows.

**How often it changes a game at all.** Each unit is one game played twice from the same seed:
every seat the level's bot, then the same table with one seat's flag on, the two journals compared
(seeds from 5000, boards and the flagged seat rotating):

| level | game | players | games that differ | flagged seat's wins in those, off → on |
| --- | --- | --- | --- | --- |
| hard | base | 2 | 16 of 240 (6.7% ± 3.2) | 11 → 10 |
| hard | base | 4 | 13 of 120 (10.8% ± 5.6) | 3 → 3 |
| hard | lore | 2 | 28 of 240 (11.7% ± 4.1) | 16 → 17 |
| hard | lore | 4 | 15 of 120 (12.5% ± 5.9) | 3 → 7 |
| normal | base | 4 | 5 of 120 (4.2% ± 3.6) | 1 → 2 |
| normal | lore | 4 | 21 of 120 (17.5% ± 6.8) | 8 → 6 |

About one game in ten, first parting at a median step of 282 to 709 in games of 430 to 990
decisions. Across the 98 games that differ the flagged seat won 42 without the flag and 45 with it.

**With every seat holding a reroll all game.** A rigged table: the base game with every seat given
Seeker Torpedoes at the start, seats, seeds and boards rotating as the arena's do. This is the
largest effect the flag could have, not a game anyone plays:

| level | players | finished | flag on | flag off | chance |
| --- | --- | --- | --- | --- | --- |
| hard | 2 | 800 | 49.4 ± 2.7 (30.2) | 50.6 ± 2.7 (30.4) | 50 |
| hard | 4 | 400 | 24.9 ± 2.1 (18.5) | 25.1 ± 2.1 (18.3) | 25 |
| normal | 2 | 799 of 800 | 48.3 ± 2.9 (28.6) | 51.7 ± 2.9 (29.1) | 50 |
| normal | 4 | 400 | 25.6 ± 2.1 (18.0) | 24.4 ± 2.1 (17.9) | 25 |
| easy | 2 | 800 | 48.9 ± 2.8 (23.0) | 51.1 ± 2.8 (24.0) | 50 |

Still inside every interval. The three two-player tables all sit below 50, and pooled after the
fact they give 48.9 ± 1.6, which still spans it; the four-player tables do not lean. So even here
the flag is not shown to help, and the likeliest reading of the lean is the one under "What this
does not cover": a pool scored with the dice kept is scored as if the card were not held, so the
reroll's own worth is in no score.

### On the ladder

**All three rungs carry the flag, and the steps between them are where they were.** Section 25's
tables again, from the same seeds, each level now its bot with the flag; without it → with it, the
interval the second's:

| players | games | table | hard | normal | easy | `easyBot` |
| --- | --- | --- | --- | --- | --- | --- |
| 2 | 800 | head to head | 75.9 → 76.1 ± 2.7 | 24.1 → 23.9 | — | — |
| 2 | 800 | head to head | — | 57.8 → 57.8 ± 2.8 | 42.3 → 42.3 | — |
| 3 | 999 | one table | 68.6 → 68.4 ± 2.8 | 19.8 → 20.1 ± 2.4 | 11.6 → 11.5 ± 2.0 | — |
| 4 | 600 | one table, section 25's seating | 60.2 → 60.5 ± 3.6 | 30.0 → 29.8 ± 3.6 | 7.7 → 7.3 ± 1.9 | 2.2 → 2.3 ± 1.2 |
| 4 | 600 | one table, hard next after `easyBot` | 75.3 → 75.8 ± 3.4 | 18.0 → 18.3 ± 3.0 | 6.2 → 5.3 ± 1.8 | 0.5 → 0.5 ± 0.6 |

The first row's figure without the flag was run again here and is section 24's gate to the decimal
(75.9 ± 2.7, power 36.8 to 22.1), so the seeds are the same; the next three are section 25's own,
and the last row's was run here. All 3,799 games with the flag finished and no seat stalled.

**Section 25's four-player row is one seating.** The arena rotates the seats and keeps their order
round the table. Section 25 seated `easyBot`, normal, hard, easy; the last row seats hard, normal,
easy, `easyBot`, so hard and not normal acts next after `easyBot`. The same four bots then give
hard 75% where they gave 60% and normal 18% where they gave 30%, with the flag or without. The
order of the levels holds in both seatings; the size of the step from normal to hard at four
players does not, and section 25's "60.2% to 30.0%" is one of the two.

### Games that did not finish

Hard finished all 3,600 gate games. Normal left 6 of 3,600 and easy 13 of 3,600 at the stuck cap,
on six tables, and **every one of those tables loops with the flag off in every seat**, so the
loops are not this change. Section 25 had seen no level on the ladder loop; these are tables of one
level against itself. Three loops, each in a Prelude, and the one of each kind checked against
`main`'s engine (#58) loops there the same:

- **Tycoon's Charm traded back and forth** — Fuel for Material, then Material for Fuel, or Material
  for Material: easy (Board3CoreConflict seed 87 and Board4MixUp3 seed 48, lore), normal
  (Board2MixUp2 seed 180, lore), and hard once in the census (Board2MixUp1 seed 5030, lore, with
  and without the flag).
- **Tycoon's Ambition declared with no Guild card to give** — the declare is forfeit and the
  Prelude offers it again: normal (Board2MixUp1 seed 175, lore).
- **A Material spent on Build and the Build answered with Manufacture**, which gains it back, in
  the base game: easy (Board3MixUp seed 25).

Seed 175 also stopped easy at two players and both levels at three, and one rigged normal game
stopped (Board2MixUp2 seed 200); those four were not traced. With the flag on in every seat,
seeds 180 and 48 finish, because the game turns elsewhere before the loop. None of this is fixed
here.

### What this does not cover

- **Easy and normal carry it with no gain shown.** Hard is the case for the flag: its gates are the
  flattest and its slow menus go. For easy and normal there is no time to win, and normal's lore
  gates sit furthest below chance (48.9 at two players, 23.6 at four, both inside their intervals).
  They carry it so that every level scores a pool it could reroll on what the roll does.
- **The reroll's worth is in no score.** With the dice kept a holder scores every pool as if it did
  not hold the card. Choosing inside a probe which dice to reroll, on a settled position, was not
  attempted.
- **The real reroll decision** is as it was, and was not measured on its own.
- **A `settle` that spends its ten steps and ends on a reroll ask** returns it unkept. A pool's roll
  is the probe's own action and a pip-menu Battle's is three asks in, so no such exit is expected;
  it was not instrumented.
- **Rollouts** (`playoutChoice`, `rolloutBot`) still take the first option at a reroll, which
  rerolls something. Not on the ladder, not touched.
- **The rig is Seeker Torpedoes only**, with no three-player table and no four-player easy table.
  Skirmishers, Tricky and Empath's Vision are covered only as the gates dealt them.
- **The census** has no easy row and no three-player row, and normal only at four players.
- **The ladder's tables above are the base game**, as section 25's were, and at four players two
  seatings of the twenty-four.
- **Lore** is one card a player. **Each one-at-a-time timing is a single run.**

## 28. Turns that never ended: three Prelude loops, and a declined Beloved (#62)

**Section 27 left three Prelude loops open, and tracing them found a fourth turn that never ended
which was not the bots' doing: an Elder who declined Beloved took the attacker's remaining actions.
That is a rules fix. The three loops are ended in `stepBot`: a seat that is back in a position it
has already come back to this turn is not offered what it did from there last time. In 2,850
tables of one level against itself, 6 stopped at the stuck cap on `main` and none do here. On the
ladder's levels the guard changes two games of 2,700, the two that loop without it; the rules fix
changes 164 of the 1,350 lore games and no base game.**

### What was looping

Each is a Prelude action that leaves everything as it was, stands before "Begin actions" on the
menu, scores the same, and is offered again. The bots have a gate for this (`heuristic.ts`): an
action whose line comes back to a question already asked this turn is ruled out unless it gained
something. Each loop is a way past the gate.

- **Credit for the action after it** — easy and normal, on a turn of one pip. *A Material spent on
  Build where the Build can only Manufacture*, which gains the Material back (easy, base game,
  Board3MixUp seed 25), and *Tycoon's Charm trading Material for Material* (easy, lore,
  Board3CoreConflict seed 87). A bot that does not settle through actions reads a Prelude line
  where the probe stops, and with one pip that is the end of the turn: past the Prelude and past
  the one action. So the line was scored with what that action gains, and it had gained something.
- **Rounding** — hard. *Tycoon's Charm trading Fuel for Material and back* (lore, Board2MixUp1
  seed 5030). The two are priced alike, and the same sum taken in another order came out 7e-15
  higher. The gate asks for strictly more.
- **A question from before the Prelude** — normal. *Tycoon's Ambition declared with no Guild card
  to give* (lore, Board2MixUp1 seed 175). The leader must give a card to declare and has none, so
  the declare is forfeit; the lead's own declaration had already met that forfeit a step before
  the Prelude. The gate reads a line that lands on a question from earlier than the decision as
  unwinding a sub-decision, not as going round.
- **Not a bot loop: "Arrange your resource slots", then "Done", forever** — hard, lore, three
  census games (Board2MixUp2 seed 123, Board2MixUp1 seed 126, Board4MixUp2 seed 5). In each, an
  Elder had just declined Beloved.

### The rules fix: declining Beloved

Beloved gives the Elder a free influence after defending, and it is the one step of a battle that
belongs to the defender. `offerBeloved` built "Decline" the way an acting player's "Done" is built
everywhere else: the continuation, with the asker's name on it — `{ ...then, faction }`. Here the
asker is not the player whose turn it is, so that rewrote whose turn `then` was. **An Elder who
declined took the attacker's remaining actions**, and when those ran out the attacker was asked to
follow the same lead a second time. A human Elder got the same.

The loop came after: back in a Prelude the turn had already been through, every option read as a
repeat, and with nothing eligible the bot's fallback took the first, which was Arrange.

Declining is now its own action, `leaders/beloved-decline`, which hands `then` back untouched.
`leader-traits.test.ts` pins it: the Elder is asked, and after "Decline" the attacker is.

The bots had found the bug. In each of six census games taken at random from those the fix
changes, the first decision that differs is the Elder's own answer: "Decline" on `main`, an
influence here. A save from before the fix replays as it was played, declined Beloved and all,
because the journal holds the action itself; one such game was saved on `main` and loaded here,
and its log, power and winners are the same.

### The guard

`AskedThisTurn` — what `stepBot` carries from one decision of a turn to the next — gains
`taken`: for each position the seat has come *back* to this turn, the names of the actions it took
from there. Before the bot decides, any action already taken from this position is left off its
menu. If that would leave nothing, everything is offered.

- **A position is everything the game goes on from** (`positionKey`): the question, the answers on
  offer, and the state less its log and journal. The answers are in it because the pips a turn has
  left ride in them, not in the state; the generator is in it because a turn that has rolled since
  is somewhere new. Trackers are read as what each location holds, in no order.
- **The first return is recorded and the second is barred.** A key is only made for a question
  already asked this turn — about one decision in eight, under 0.1 ms each — so a position is
  first known when the seat comes back to it. A loop is taken twice, once to arrive and once to
  be seen arriving, and then its way round is gone.
- **It does not judge.** It makes no claim about what a repeat is worth, so it does not depend on
  which of the gate's defects let the repeat through.
- **It is strings.** A key is a hash (cyrb53) and a name is a label, so `taken` crosses to the web
  app's Worker with the rest of `asked`.

Where each loop now ends, pinned in `prelude-loops.test.ts` with every seat the level's own bot:

| game | level | what is taken before "Begin actions" |
| --- | --- | --- |
| Board3MixUp seed 25, base | easy | Build and Manufacture, twice |
| Board3CoreConflict seed 87, lore | easy | nine Charm trades |
| Board2MixUp1 seed 5030, lore | hard | Fuel for Material, and back |
| Board2MixUp1 seed 175, lore | normal | Tycoon's Ambition five times: Tyrant twice, Warlord, Keeper, Empath |

Seed 87 takes nine because a trade of Material for Fuel is a new position with trades of its own,
and seed 175 five because each ambition is a different way round. They end; they do not end well.

A fifth test holds the other side: a battle that missed with every die leaves the board as it
found it, and the battle after it is still on the menu (Board2MixUp1 seed 2, base game, easy).

### Measured

Tables of one level against itself — easy, normal and hard, base game and lore, 200 seeds at two
players, 150 at three and 100 at four, boards in rotation, and `easyBot` on 150 three-player base
games: 2,850 games, each played on `main`'s engine, on this branch with the guard switched off
(the rules fix alone), and on this branch. A game is compared by a hash of its journal.

| level | game | games | stuck on `main` | rules fix alone | here | changed by the rules fix | changed by the guard |
| --- | --- | --- | --- | --- | --- | --- | --- |
| easy | base | 450 | 0 | 0 | 0 | 0 | 0 |
| easy | lore | 450 | 2 | 2 | 0 | 69 | 2 |
| normal | base | 450 | 0 | 0 | 0 | 0 | 0 |
| normal | lore | 450 | 1 | 0 | 0 | 59 | 0 |
| hard | base | 450 | 0 | 0 | 0 | 0 | 0 |
| hard | lore | 450 | 3 | 0 | 0 | 36 | 0 |
| `easyBot` | base, three players | 150 | 0 | 0 | 0 | 0 | 1 |
| all | | 2,850 | 6 | 2 | 0 | 164 | 3 |

"Changed by the rules fix" is `main` against the rules fix alone; "changed by the guard" is the
rules fix alone against this branch. No run raised an error, and each played 1.90 million
decisions.

- **The rules fix changes lore games only**: all 1,500 base games are move for move `main`'s. Of
  the 164 lore games it changes, 160 finished on `main` and four were stuck there: the three that
  followed a declined Beloved, and one Charm loop (normal, Board2MixUp1 seed 174) that the changed
  game no longer walks into.
- **On the ladder the guard changes only the games that loop without it**: two of 2,700, both
  easy and both Tycoon's Charm (Board2MixUp1 seed 70, Board2MixUp2 seed 87). The other 2,698 are
  move for move the same with it and without.
- **`easyBot` has one game of 150 changed** (Board3Frontiers seed 17). It is off the ladder and
  fumbles at random; it took the Build-and-Manufacture round four times and stopped on its own,
  and with the guard it takes it twice.
- **Every looping game known finishes**: the six above, section 27's (seeds 25, 87, 5030, 175, 180
  and 48), and seed 175 at easy on two players and at easy and normal on all four three-player
  boards. Section 27's rigged game (Board2MixUp2 seed 200) was not replayed.
- **It ends a loop it was not written for.** `mobile.test.ts` kept `standardBot`, which has no
  move-reversal term, bouncing a catapult chain between two gates, as its check that the term
  mattered (#56). That chain was still going at the cap; with the guard it goes round twice and
  moves on, having undone five legs to the shipped bot's none. The test now reads the legs.
- **The tests fail when the fix is broken.** With the guard never barring, the four loop tests
  fail; barring on the first return instead of the second, three fail; with a position read from
  the board alone, the missed-battle test fails; with "Decline" the relabelled continuation again,
  the Beloved test fails. The missed-battle test passes with only the answers left out of the
  position, or only the generator: a spent pip and a rolled die each tell that turn apart, and no
  test separates the two.

`bot-stuck-cap.test.ts` had seated `easyBot` for its loop: Arrange and Done on Board3Frontiers
seed 126, base game, which still loops on `main` and with the rules fix alone, and finishes here.
The test now seats a bot built to loop, one that answers Arrange and Done whatever it is offered,
so the store's cap is still exercised.

### Tried first, and dropped

- **Mending the gate.** Three changes, one for each defect: score a line that comes back to the
  question by what it came back with and not by where it settles, treat a gain under 1e-9 as
  none, and count a return to the Prelude as a repeat wherever the question was first asked. The
  loops ended, and 164 of 2,844 ordinary games changed with them: the bots make repeats worth
  nothing in about one game in seventeen — a swap of like tokens between slots, taken on noise in
  the sum — and stop on their own. Ruling those out may well be right, but it is a change to how
  every level plays, and it belongs in the arena with gates of its own. It also left the Arrange
  loop standing, which is how the Beloved bug was found.
- **A position that reads a token as its resource.** Two arrangements of the same resources are
  then one position, and the same harmless shuffling is cut short. Tokens keep their names.
- **A position that is the board alone**, without the answers or the generator. A battle whose
  dice all miss leaves the board as it was, so the battle after it was not on offer, with a pip to
  spend and new dice to roll: 762 of the 2,848 games that finish without the guard changed. The
  census caught it; a handful of hand-picked games had not.

### What this does not cover

- **The gate's three defects are still there.** The guard ends their loops and nothing else: a bot
  still takes the idle action, up to nine times in one game above, before it is barred.
- **The repeats that end on their own** — about 6% of games, by the dropped attempt's count —
  are untouched.
- **The engine still offers the idle actions**: a Build that can only Manufacture back what it
  cost, a trade of like for like, a declare that must be forfeited. Whether Tycoon's Ambition may
  be used at all when the declaration will be forfeit was not checked against the rules.
- **Lore numbers recorded before this include the Beloved bug** wherever an Elder was dealt and
  declined: the lore gates of section 27, which were not re-run. A lore game named by seed in
  sections 26 and 27 may play differently now.
- **Tables of one level only.** Mixed tables were not run for this; the guard is the same code at
  any table. Lore is one card a player.
- **Bots off the ladder were not counted**, `easyBot`'s 150 games aside. The frozen baseline's
  golden seeds play as they did.
- **A loop that is somewhere new each time round** is not caught: one whose continuation grows
  with every pass, say. None is known, and the web app's stuck cap is still there.
- **Two positions sharing a hash** would cost a bot one option for the rest of one turn, at odds
  of one in 2^53.

## 29. The board after every gain, and what the bots do with it (#185)

From rules version 23 the slot board opens after a gain and never in the Prelude (docs/07, "When
the board opens"). The bots needed one change.

**A candidate is settled past the board it opens.** A Tax that gains now ends on a question, where
it used to end on the next pip. Compared as they stand, a move that gains would be scored in the
middle of the board and the rest after it. `settle` therefore answers any board a gain opens with
`Done`, whoever's it is, and scores what follows (`arrangeDone`, `ai/play.ts`). The bot still
decides the board itself when it is asked.

**Measured**, versions 22 and 23 side by side, at two to four players, 55 seconds of games in each
cell:

| | 22 | 23 |
| --- | --- | --- |
| Boards opened, per player per game | 0.4 to 4 | easy and normal 9 to 11, hard 3 to 5 |
| Turns that never ended | 0 | 0 |

- The mix of actions, the number of chapters and the winning Power are alike on both.
- A board takes a bot 5 to 11 ms at the median, and up to 1.1 s at the worst.
- The ladder stands at two players: hard beat normal in 9 games of 14, and normal beat easy in 16
  of 22. The samples are small and say no more than that nothing collapsed.
- **Not measured**: strength against version 22's bots, which play by other rules.
