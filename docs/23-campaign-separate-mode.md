# 23. The campaign as a separate mode

Status: **decided 2026-12-01.** Replaces the premise of [04](04-scope-and-phasing.md) section 1.
The seven constraints in docs/04 still stand; what changes is the claim that they are enough.

## 1. What docs/04 got wrong

docs/04 said the reference implementation "proves [the campaign] can be purely additive — the
base rules contain almost no campaign awareness". It does not. The reference's campaign *files*
are separate, but its shared rules branch on a `campaign` flag and name individual fates.

Counted against the reference source on 2026-12-01:

| Shared rule file | Lines | Lines that mention `campaign` |
| --- | ---: | ---: |
| `game.scala` (state, turn structure) | 1,873 | 16 |
| `game-common.scala` (action handlers) | 2,696 | 13 |
| `game-battle.scala` | 747 | 4 |
| `game-movement.scala` | 165 | 11 |
| `game-base.scala` | 326 | 2 |
| **Total** | | **46** |

What those lines do:

- **Battle** has two `BattleMainAction` handlers, one guarded `if campaign.not` and one
  `if campaign`. Intercept and hit assignment count Imperial ships for a regent.
- **Movement** tests where a fleet may go with eight campaign clauses (Blight blocks, the Empire
  rules, regents share Imperial ships, a fate's Passage system).
- **Control** (`ruleValue`) lets a regent rule a system through the Empire's fresh ships there.
- **Build** brings a piece in damaged where the Empire rules and the builder is not a regent, at
  four call sites. **Repair** is offered on different terms.
- **Harm** in the base module is guarded `if campaign.not`.
- **Setup values** — colors, court deck, side deck, event cards, market 0, the full board — are
  chosen inline from the flag.

Six fates are named outside the fate modules: Judge, Conspirator, Pirate, Pathfinder, Admiral and
Gate Wraith appear in `game.scala`, `game-common.scala`, `game-battle.scala`,
`game-movement.scala` and `game-guilds.scala`.

The size was also understated. The 24 fate modules are 6,198 lines, not the ~4,900 in docs/01 and
docs/04. The campaign is `game-blight` 2,425 + `game-summit` 975 + `game-fates-common` 323 +
fates 6,198 ≈ **9,900 of ~21,600** lines. Our whole engine is about 17,700.

What does hold from docs/04: the rule chain is how campaign modules get in, setup runs as
actions, and a fate attaches by going on the front of the chain mid-game.

## 2. Decisions

All taken by the project owner on 2026-12-01.

1. **The campaign is a totally separate mode.** No campaign code runs in a base game.
2. **Leaders & Lore is base.** The baseline to protect is the base game plus Leaders & Lore.
   Lore spans both, so it stays in the engine and the campaign uses it from there. (The
   reference's campaign chain loads its lore module and not its leaders module.)
3. **Act I first.** Three chapters, eight fates, then the intermission. Acts II and III are
   decided after. The reference's public build also stops after Act I.
4. **Humans only.** One screen or the deployed multiplayer. Campaign bots are a later track, so
   the campaign cannot be played solo until then. **Built since** for games on one screen
   ([31](31-campaign-bots.md)). Online campaigns are still humans only.
5. **Accept duplication.** Where the alternative is branching base code, the campaign package
   owns a copy of the handler.

## 3. The shape

- **A separate package, `packages/campaign`**, which depends on the engine. The engine never
  imports it, so the package boundary enforces decision 1.
- **A base game's rule chain never contains a campaign module.** The chain is already per-game
  state, and `perform` only walks the modules a game names.
- **Base rules gain general extension points, never an `if campaign`.** An extension point is a
  parameter or a hook that the base game also uses, with the base value as its default. Known
  candidates:
  - the court deck is the constant `BASE_COURT`;
  - the game end is hardcoded at chapter 5;
  - battle defenders are typed as players;
  - the rules read the player list (`state.factions`) 73 times and all colors 4 times.
- **Where a base handler would need many extension points, the campaign owns its own copy** and
  sits ahead of the base module in the chain. Battle against the Empire and Blight is the likely
  first case.
- **Each extension point is its own PR and must change zero base or Leaders & Lore games.** The
  check is the same-seed comparison used for #62: play the same games on two source trees and
  compare journal hashes.

## 4. Where the docs/04 constraints stand

| # | Constraint | State |
| --- | --- | --- |
| 1 | Pieces owned by `ColorId` | In place; never exercised with a non-player color until slice 0 |
| 2 | Rule chain is per-game state | In place and tested |
| 3 | Open location keys | In place |
| 4 | Setup runs as actions | Partly: the actions are internal, and the court is dealt inside one |
| 5 | Decks and board from config | Partly: the board is; the court deck is a constant |
| 6 | Multi-ask continuation | In place; nothing emits it. Summits ask one player at a time (section 16) |
| 7 | Bot objective behind an interface | In place: a campaign bot adds its fate's worth to a base bot's score ([31](31-campaign-bots.md)) |

Also from docs/04 section 3: `act` is in state; an unknown action fails loudly; the conditional
asset manifest is not built, and the deploy deletes the campaign art instead.

## 5. Vertical slices

Each slice is engine, UI, save/load and tests together, playable by humans, behind a
"Campaign (preview)" entry on the new-game screen.

| # | Slice | What it proves |
| --- | --- | --- |
| 0 | Shell: campaign setup on the full board with Empire, Blight and Free pieces, the base turn loop, stop after three chapters | The boundary, non-player pieces, the regression check |
| 1 | The Empire and Blight as actors: regents and outlaws, control, battle against non-players, movement limits, Free cities | The hardest extension points |
| 2 | Events and the Council: event cards, crises, edicts, laws, Imperial Trust | A round-end hook, the extra court lane |
| 3 | One fate end to end, then the other seven, one PR each | Attaching rules mid-game |
| 4 | Summits | The first real multi-player ask |
| 5 | The intermission, which completes Act I | Parity with the reference's public build |
| 6 | Acts II and III: 16 fates, new pieces, flagships, new locations | — |

What already exists and makes this cheaper: the full board, the non-player colors, the multi-ask
continuation, and a save format (options plus journal, replayed) that one campaign game fits
without change.

What the app needs along the way: the deploy workflow deletes the campaign art; Blight pieces
have no art mapping; the surfaces test sweeps only base and Leaders & Lore configurations.

## 6. Not known

- **How many extension points.** They are not designed. The number is unknown until slices 0
  and 1 are built.
- **The rules were first read from the reference code.** Since 2026-12-01 they are checked
  against the campaign rulebook (the publisher's `Arcs_Campaign_Rulebook_for_web.pdf`, linked
  from docs/01), and each slice must be before it is called done. Sections 7 and 8 say what the
  check changed.
- **How summits ask.** The reference has one multi-ask call site in `game-summit.scala`. Whether
  a summit works on one shared screen has not been checked. (Settled since: the floor goes round
  the table, one player asked at a time. Section 16.)

## 7. Slice 0 as built

Start screen: **Game → Campaign** (labeled a preview until all three acts were built), two to
four players, played by hand on one screen or over the deployed multiplayer.

**What a game does.** Setup rolls the Empire's two neighboring clusters (one Imperial ship in each
of their eight systems), puts one damaged Blight in each of the other sixteen systems, and rolls
one planet symbol whose planets outside the Empire keep a Free city. Each player then places a
City or a Starport with three ships in a system the Empire holds, in seating order and then in
reverse (turn order from a random first player since section 35), taking that planet's resource;
Free cities fill the Imperial slots left open. From there the base turn loop runs unchanged for
three chapters, and the game stops with "Act I complete".

**What the engine gained.** Two things, both inert in a base game:

- `NewGameOptions.modules` — rule modules placed ahead of the base chain. Absent for a base game,
  whose chain is then exactly what it was. A campaign save opened by a build without the module
  fails at once with `rule module not registered: campaign`.
- `Blight` as a piece type, beside the non-player colors `ids.ts` already named.

No base rule changed. The campaign module takes two actions from the base modules by sitting
ahead of them: `setup/start`, and `ambition/check-win` (an act has no power threshold and ends on
its third chapter, so both halves of the base check differ). The base setup is *run*, on a state
whose only colors are the players, so nothing in it was copied.

So the extension-point count for slice 0 is one option and one piece type, and the copy count is
zero. Section 3's four candidates are all still ahead, in slice 1.

**What the app gained.** One registry for every path that starts, replays, loads or joins a game
(`apps/web/src/registry.ts`); the placement ask on the map, through the Build rings and popover;
Blight art; and the power goal ("27 to win") hidden wherever `act >= 1`.

**What the base rules did with the non-player pieces.** The base control and battle rules read
every color, not only the players, so a shell is not inert. Measured over 40 four-player games
of slice 0 alone:

- **Imperial ships** counted toward control as one more fleet, and were the most common battle
  target: 128 battles against the Empire, with its ships taken as trophies. Every player is a
  regent in Act I and a regent may not harm the Empire, so each of those was illegal. Slice 1
  closes this (section 8).
- **Free cities** could be battled and destroyed for a trophy, and could not be taxed.
- **Blight** could be named as a battle target, and the hits did nothing.
- The court is the **base court**. No lore is dealt into it, and there are no event cards, no
  Council, no edicts and no fates.

An earlier version of this section said these pieces could not be fought. That was written
without measuring it, and it was wrong.

**Checks.**

- `packages/campaign/test` — 23 tests over the boundary, setup at two to four players, the act's
  end, and save/load/undo. Fourteen deliberate breakages of the rules above were each run against
  them; all fourteen fail a test.
- `boundary.test.ts` reads the engine's files: no dependency, no import of this package, no
  campaign action or module named.
- The surfaces sweep plays 40 campaign games at four players and 40 at two under the app's
  registry; every ask has a surface.
- The multiplayer session joins a campaign game with a move already made and replays it.
- In the browser, with real clicks: start a campaign, place on the map through the popover,
  reload into the autosave, a chapter boundary, and the end of the act.
- `npm run same-seed` (`scripts/same-seed.ts`) is the same-seed comparison as a repo script. See
  its header for how to play a commit's engine without a second checkout. Run for this slice
  against the engine as of #62: **2,850 games, 0 changed** — every ladder level, base and
  Leaders & Lore, two to four players. All 2,850 finished; none stuck.

**Checked against the rulebook's Act I setup (p4-6).** It agrees with every step built:

- Each starting building may be either a City or a Starport.
- The two-player mulligan applies in a campaign.
- The piece counts did not agree, and are corrected: the box holds 24 Blight, 28 Free cities
  and 14 Free starports. The reference registers twice each. (Since section 55 the game has 60
  Free cities, so that the supply never runs out.)

**Setup steps the rulebook has and the game does not yet:**

- The campaign Court: its own 15 cards, one lore card a player shuffled in, and the Imperial
  Council as the leftmost card. The base court stands in. (Built since, without the lore:
  section 11.)
- Event cards in the action deck (built since: section 9), the edicts, and the fates.
- **Two players only:** the six resource tokens matching the planets in the Empire's clusters go
  on the ambition boxes. The base game's two-player rule reads out-of-play clusters, and the
  campaign has none, so slice 0 had no such tokens. Slice 1 adds them (section 8).

## 8. Slice 1: the Empire, the Blight and the Free States

The rules here are the game's own law cards, which the repo holds as art
(`assets/images/empire/aid14`, `aid15` and `aid16`), and the campaign rulebook's pages on setup
(p4-6), the Empire (p10-11), the Free States (p15) and the Blight (p19).

**Built.**

- **Regents.** Every player starts inside the Empire, and the player with the initiative becomes
  First Regent before anyone places (section 15; at first it was when setup ended; the
  initiative is a random player's since section 35). The player boards mark
  the First Regent, and will mark an outlaw.
- **Imperial Control & Command (law 14).** The Empire controls every system holding a fresh
  Imperial ship. On its own turn a regent commands the Imperial fleet wherever it has a piece of
  its own, and so controls those systems, for every base rule that asks who controls a system:
  taxing, building, the catapult and the cards.
- **Imperial Movement (law 15).** A regent's fleet may bring Imperial ships along, one for each
  of its own ships that move, asked again at every leg of a catapult run of the ones still with
  it: a run drops Imperial ships at gates and picks none up (section 41). *Built since (Act I
  readiness):* where some of them are damaged, the regent chooses which go (section 37). A gate
  the Empire controls ends an outlaw's run and not a regent's; a rival regent's gate ends a
  regent's run alone and not a mixed regent and Imperial fleet; an outlaw's gate ends both.
  Blight in a gate, fresh or damaged, ends anyone's.
- **Imperial Truce (law 16).** A regent cannot battle the Empire, and cannot battle or tax a
  rival regent in a system holding Imperial ships. In a battle, a regent's fleet is its own ships
  and the Imperial ships beside them: always when defending, and when attacking unless it chose to
  attack alone (section 42). They give it dice, they intercept with it, and they take the hits
  meant for its ships, so its buildings are safe until all of them are gone. An outlaw may battle
  the Empire itself, and the First Regent takes the outlaw's losses as trophies.
- **Repairs.** A regent repairs Imperial ships where it has a piece. Whoever controls a system
  repairs the Free buildings in it.
- **The Free States.** A Free city is taxed by whoever controls its system, with no captive
  taken. A Free starport builds ships and launches catapults for whoever controls its system. A
  battle against the Free States may raid them: one key buys one resource of the planet's
  type, once a battle. Free buildings take hits as a player's would, a destroyed one is a
  trophy, and destroying a Free city still provokes outrage — all of which the base battle
  already did. *Built since (Act I readiness):* the outrage resolves before the raid, so the
  resource raided after razing the Free city is kept (section 43).
- **The Blight.** It may be chosen as the defender. It is Tough: two hits damage a fresh one,
  two more destroy a damaged one, and a single hit does nothing. Building hits do not land on
  it, it does not intercept, and a destroyed Blight is the attacker's trophy.
- **Building under another's control.** A piece built where any other color controls arrives
  damaged. The base rule read rival players only; rulebook 7.2.2 says "anyone other than you",
  and in a base game the two are the same set.
- **Two players.** The six resource tokens matching the planets of the Empire's two clusters
  sit on the ambition boxes and score as the base game's two-player tokens do. (Since section 54
  they are tokens taken out of the supply, as the base game's now are.)

**"May add" has no question of its own.** The card says a regent *may* add Imperial ships to
its attack. The attacker already chooses how many dice to roll and which ships take its
self-hits, and adding the Imperial ships only widens both choices, so they are simply part of
the fleet.

**What the engine gained.** Two fields on the game state, both empty in a base game:

- `hooks` — optional functions a mode supplies, each answering `undefined` for "the base rule
  applies". They are functions in state, as a tracker's location rules already are; a game is
  rebuilt from its journal, never from a serialized state.
- `ext` — state a rule module owns, keyed by its id. The campaign keeps its regents there.

| Hook | The base rule it stands beside |
| --- | --- |
| `ruleValue` | A color is worth its fresh ships toward control |
| `mayHarm` | Any other color in the system may be battled, or fired on by Galactic Rifles |
| `mayTax` | A rival's city may be taxed in a system the taxer controls |
| `endsCatapult` | A gate a rival controls ends a catapult run |
| `hitsToHarm` | A piece that is neither ship nor building cannot be hit |
| `battleFleet` | A color fights with its own ships |
| `takesLosses` | When the defender is not a player, the attacker's losses go home |
| `mayRepair` | A faction repairs its own pieces |
| `mayUseStarport` | A faction builds at, and catapults from, its own starports |
| `phantomHolding` | The two-player tokens are the planets of the clusters left out (removed in section 54: both setups now set the tokens out themselves) |

Two base rules were widened rather than hooked, and are the same in a base game: a build is
damaged under *any* color's control, and a destroyed piece with no one to take it as a trophy
goes home to *its own* reserve.

No base rule names the campaign. Each hook is one line at the point the base rule decides, and
the campaign's side of all ten is `packages/campaign/src/laws.ts`. Two rules needed no engine
change at all, because the campaign module asks its question ahead of the base step and then
hands the original action to the base rules untouched: Imperial ships travelling with a fleet
(`movement.ts`) and the raid on the Free States (`raid.ts`). Nothing in the base rules was copied.

**Nobody can become an outlaw yet.** A regent leaves the Empire by calling a summit, by an
edict's expulsion or by the choice between acts. None of those exists, so every player is a
regent for the whole game. The outlaw side of each law is built and tested on positions set up
by hand, and nothing in play reaches it. The same goes for Free starports: the rules for using
one are built, and nothing puts one on the map before the events do.

**Not built, or not as the rulebook has it.**

- **Harm that is not a battle.** The truce is checked where a battle or Galactic Rifles picks its
  target. Court cards that damage or destroy a rival's pieces do not ask.
- **The First Regent's control** of Empire systems "for the purpose of ambitions, objectives, and
  events" (law 14): no base ambition reads control, and objectives and events are not built.
  (Built since: section 30.)
- **When the Blight supply runs out**, a Blight is taken from the player with the most Blight
  trophies. Nothing places Blight after setup yet, so the supply cannot run out.
- **Which Imperial ships travel** is not a choice: fresh ones go first, the order the base rules
  move a player's own fleet in.
- **Lore that says "Loyal" ships** counts the holder's own ships and not the Imperial ships
  fighting beside them. No lore reaches a campaign game until the campaign Court is built.
  (That is what the cards say, and it is the right reading: section 12.)
- **The Presence Law's "build at them"** (p10) is not interpreted. Building still needs a piece
  of the builder's own in the system, which is the base rule. *Built since (2026-12-07, Act I
  readiness):* a regent with a piece where the Empire controls already built there by the base
  rule, and what it builds arrives fresh because it controls the system on its turn; that is now
  tested. What was missing was Imperial Officers' holder, who commands the Imperial ships with no
  Loyal piece there: on their turn they build a city or starport at any Imperial ship, a damaged
  one too, as the reference implementation offers it. The engine asks a new hook,
  `RuleHooks.mayBuildIn`, which a base game leaves unset.
- **Names on screen.** The battle and raid windows name the Empire, the Blight and the Free
  States; the log and some tooltips still print the color ids ("blights", "free", "empire").

**Checks.**

- `packages/campaign/test` — 89 tests: the boundary (4), setup and the act (19), the laws (23),
  movement (13), the Blight (7), and battles, repairs, starports, the raid and the two-player
  tokens (23).
- Seventy-two deliberate breakages of these rules and of the engine lines that consult them
  were each run against the tests. Seventy-one fail one; the other cannot be observed, because
  the engine never asks the toughness hook about a ship.
- Engine tests for every hook with no campaign involved, and for a build under a non-player
  color.
- `npm run same-seed`, on the engine with all ten hooks and both widened rules, against the
  engine as of #62: **2,850 games, 0 changed** — every ladder level, base and Leaders & Lore,
  two to four players. All 2,850 finished; none stuck.
- Whole games: 24 in which every battle and tax offer is checked against the truce, 16 in
  which the fifteen Imperial ships are counted after every action, 20 in which Blight is
  battled and all 24 are counted, and 80 leaning on the new rules with no error.
- In the browser, with real clicks: a Free city taxed from the map; two Imperial ships brought
  along from the move's ship picker; two hits assigned to a Blight; a self-hit placed on an
  Imperial ship in the attacker's force; a resource taken from the Free States in the raid
  window; an Imperial ship repaired from the map.

**Art.** The Blight is drawn with the real token, both sides, cut from a 300 dpi scan of the
physical pieces and given the white rim the other pieces have
(`assets/images/figure/blight*.webp`, 244 px). It replaces the reference site's green
silhouette.

## 9. Slice 2, part one: Event cards and the Blight Crises

Slice 2 is built in three parts, each its own change: Event cards and the Crises (this section),
then the Edicts and the Imperial Trust, then the campaign Court with the Imperial Council. The
rules here are the campaign rulebook's setup step E (p4), Events (p12-13) and Crises (p18).

**Built.**

- **Event cards in the action deck.** Two at two and three players, three at four. They are
  shuffled and dealt with the suit cards. The reference deals one fewer than the player count,
  which is one at two players; the rulebook's number is used.
- **What an Event cannot do.** It cannot be led, it cannot surpass, copy or pivot, and it cannot
  be discarded to seize the initiative. A leader holding nothing else must pass.
- **Playing one.** A follower may play an Event to act as the lead card does: the lead's suit
  and the lead card's number of actions. It gives no actions if a rival played an Event earlier
  in the round, and the Prelude is still open to it. It never takes the initiative.
- **The two-player mulligan** keeps any Events in hand and draws only as many cards as were
  discarded.
- **The event.** At the end of a round in which any Event was played, after the initiative is
  settled, the player holding it rolls the event dice: Crises or Edicts, a cluster and a planet
  symbol. One event resolves however many cards were played.
- **Blight Crises.** In every system with Blight, a fresh Blight deals three hits and a damaged
  one deals one. Imperial ships take them first. Any hits left over are dealt in full to the
  ships of every player there. Fresh ships are hit before damaged ones, so every fresh ship is
  damaged before any is destroyed. A destroyed ship goes home to its reserve and is nobody's
  trophy. Buildings are not hit.
- **On screen.** The Event card sits at the end of the hand and its button says how many
  actions it will give. When the dice are rolled a screen shows the roll and what the crisis
  did, ahead of the chapter's scoring if the round ended one. (Replaced since by a stop after
  each step: section 17.)

**What the engine gained.** One idea, general and empty in a base game: the action deck may hold
cards that are not of the four suits.

- `isSuitCard` (`cards.ts`) tells them apart. Where the base rules build a choice out of a hand,
  they now read the suit cards only: the lead, the follower's plays, the discard to seize. Two
  card effects that read a played card's suit or strength do the same (a Union, Galactic Bards).
- `hooks.actionDeck` lets a mode say what the deck holds. The chapter shuffles and deals it.
- A play may be of kind `mirror`. No base rule makes one.

The base rules do not know what an Event is. `packages/engine/test/non-suit-cards.test.ts` tests
all of the above with a stand-in card and no campaign.

**The round's end needed no hook.** Section 5 expected one. The campaign module sits ahead of
the base turn module, so it lets the base rules end the round and puts the event between that
and whatever they were about to do next: the next round, or the chapter's end. The follower's
choices are the same pattern: the base rules' plays, with the Event's added.

**An import cycle hid a hook.** `laws.ts` took the deck from `events.ts`, which took the planet
symbols from `setup.ts`, which takes the hooks from `laws.ts`. The game typechecked, ran, and
dealt no Event cards, because the hook was read before its module had finished loading. The
planet symbols moved to `state.ts`, and a test now checks that every hook the campaign names is
a function.

**Not built, or not as the rulebook has it.**

- **The Summit** the initiative holder may call before rolling (slice 4). (Built since:
  section 16.)
- **The Edicts.** In this part the roll is made and logged and nothing follows it. Section 10
  builds them.
- **Fate and Court Crises.** Both read cards the campaign does not have yet. The cluster and
  symbol are rolled and kept for them. (The Court Crises are built since: section 11.)
- **The Imperial Council** replaces the event in a round it was secured. It arrives with the
  campaign Court (section 11).
- **Flagships** in a Blight Crisis (p24): there are none before Act II. (Built since: [25](25-flagships.md)
  section 6.4.)
- **Saves from before this change** do not replay: the deck they were dealt from had no Event
  cards. This is a preview, and no migration is written.

**Checks.**

- `packages/campaign/test/events.test.ts`, 27 tests: the deck at two to four players; what an
  Event may not do; the mirror, with and without a rival's earlier Event; the mulligan; who
  rolls and when; the Blight Crisis on positions set up by hand, the rulebook's own example
  among them; and 36 whole games whose logs show an event resolving once in every round that saw
  an Event card and in no other, with every save replaying to the same log.
- `packages/engine/test/non-suit-cards.test.ts`, 11 tests, with no campaign involved.
- Thirty-nine deliberate breakages of these rules and of the engine lines that serve them were
  each run against the tests. Thirty-seven failed one at first. The two that did not were both
  in the order a crisis hits ships; the tests were tightened and now fail both.
- The surfaces sweep still finds a surface for every ask, and fails if the Event's play is taken
  off the hand.
- `apps/web/test/event-interlude.test.ts`: the screen opens once for each roll over four games,
  and an undo does not bring it back.
- In the browser, with real clicks: an Event raised from the hand and played for two actions,
  the turn taken in the lead's suit, and the event screen at the round's end.
- `npm run same-seed`, on the engine with these changes, against the engine as of #62:
  **2,850 games, 0 changed** — every ladder level, base and Leaders & Lore, two to four players.
  All 2,850 finished; none stuck.

## 10. Slice 2, part two: the Edicts and the Imperial Trust

The rules are the campaign rulebook's Edicts and Imperial Trust (p20-21) and setup step M (p5),
with the three Policy cards the repo holds as art (`assets/images/empire/aid03` to `aid05`).

**Built.**

- **The Imperial Policy.** Setup shuffles the three Govern the Imperial Reach cards, and the one
  on top is the Policy: Peace, Escalation or War.
- **Governing.** When the Edicts resolve, the First Regent either changes the Policy to one of
  the other two, and nothing more happens, or enforces it: the Imperial Demand, then the
  Imperial Action.
- **The Imperial Demand.** One piece from each regent.
  - Peace takes a Relic or a Psionic, and Escalation a Material, a Fuel or a Weapon, from every
    regent and from the First Regent too. They go into the Imperial Trust.
  - War takes a trophy or a captive from each rival regent, never a regent's piece or an Imperial
    one. It goes to the First Regent's own trophies or captives.
  - A rival regent with nothing the Policy names gives an agent from its supply as a Favor. One
    with no agents left may be made an outlaw, or let stay, as the First Regent chooses.
  - The First Regent is asked only where there is a choice: which of two kinds to take, and
    whether to expel. A forced step is simply done and logged.
- **The Imperial Action.**
  - Peace: each regent gains the city bonus its board shows, 2 with one city left to build and 5
    with none.
  - Escalation: the First Regent places two Imperial ships in a system the Empire controls, or
    at one of its own starports if the Empire controls nothing. It places what the Empire's
    reserve has left.
  - War: each regent is given a Weapon from the supply, and from the Trust once the supply is
    empty. If there are too few, the First Regent chooses who gets them. A regent with no free
    slot arranges its slots as it would for any other gain.
- **The Imperial Trust.** A pile of its own beside the First Regent's tile. Its tokens count
  toward the First Regent's ambitions and go with the tile. They cannot be spent, given or
  discarded: nothing in the base rules reaches a token that is not in a slot, so freezing them
  took no rule.
- **Outlaws are now reached in play.** Expulsion is the first way out of the Empire that exists,
  so the outlaw side of the three laws (section 8) is no longer tested on hand-built positions
  alone. One of the whole-game sweeps for the laws had assumed every player was a regent and
  called a legal tax a breach; it now reads each player's standing.
- **On screen.** The First Regent's choices are a dialog that leaves the board in view. The
  Escalation ships are placed by clicking a system on the map. The First Regent's star shows how
  many tokens the Trust holds, with the Policy and the Trust's contents in its tooltip, and a
  player's Favors are tallied beside its trophies and captives.

**What the engine gained.** One hook, `alsoHolds`: resources a faction holds somewhere other
than its slots, which count toward an ambition as its tokens do. The ambition count is the only
base rule that reads it.

**Not built, or not as the rulebook has it.**

- **Guild Envoys Depart**, the two-player edict, acts on the campaign Court and arrives with it
  (section 11).
- **The First Regent leaving the Empire.** Only a rival can be expelled. Dissolving the Empire
  when no regent is left needs a Summit. The Council moves the tile from one regent to another
  (section 11). A First Regent who leaves, and the Empire with no regents, arrive with the
  Founder (section 14).
- **Stealing from the Trust** by a card such as Silver-Tongues. The Trust's tokens are outside
  every base rule that steals. An outlaw at the Council steals from it (section 11). (Built
  since: section 34.)
- **What a Favor buys.** They are taken and counted. Spending one is a Summit (slice 4).
  (Built since: section 16.)
- **Which token is taken** when a regent holds two of the kind demanded: the one in its
  highest slot. The rulebook leaves it to the First Regent; the slots differ only in raid cost.
  (Built since: section 51.)
- **The Policy is not drawn on the board.** It is in the First Regent's tooltip, the Govern
  dialog and the log. (The Govern dialog draws the three cards since section 11, which keeps
  their art in the deploy.)
- **The Intermission** returns the Trust to the supply. There is no Intermission yet.

**Checks.**

- `packages/campaign/test/edicts.test.ts`, 29 tests: the Policy at setup; governing, with and
  without a First Regent; each Policy's Demand, the Favor and the expulsion; each Imperial
  Action, with the Empire's reserve short, no system controlled, too few Weapons and no room for
  one; the Trust in the ambition count; and 42 whole games in which the resource tokens, the
  regents and the Favors are counted after every answer and every save replays to the same log.
  All three Policies are enforced in them.
- An engine test for `alsoHolds` with no campaign involved.
- Forty-nine deliberate breakages of these rules were each run against the tests. Forty-three
  failed one at first. Two of the six that did not were rules (War asking the First Regent, and
  starports offered ahead of Imperial systems) and four were the dialog's surface claims, which
  the sweep reaches too rarely to prove; tests were added and all six now fail.
- In the browser, with real clicks: the Govern dialog, a choice in the Demand, and the two
  Imperial ships placed on the map, with the Trust's count and the Favors on the player board.
- `npm run same-seed`, on the engine with this hook, against the engine as of #62:
  **2,850 games, 0 changed** — every ladder level, base and Leaders & Lore, two to four players.
  All 2,850 finished; none stuck. The run finished after this part was merged.

## 11. Slice 2, part three: the campaign Court and the Imperial Council

The rules are the campaign rulebook's setup steps I and K (p5), the Imperial Council (p14), the
Court Crises (p18) and Guild Envoys Depart (p21). The cards are read from the repo's own art:
`assets/images/court/cc01` to `cc15` and `assets/images/empire/aid01a`, `aid01b` and `aid02`.
The Arcs Fates reference (docs/01 section 8) was read for rulings on them.

**Built.**

- **The Court deck.** Fifteen cards: ten Guild cards and five Vox cards. Three are dealt at two
  players and four otherwise. The base Court's other twenty-one cards are out of the game.
- **The ten Guild cards are the base game's.** Mining Interest, Construction Union, Gatekeepers,
  Shipping Interest, Skirmishers, Arms Union, Lattice Spies, Silver-Tongues, Sworn Guardians and
  Elder Broker are the same cards in both decks (the reference gives them the same effects), so
  the campaign deals them under their base ids and every rule they have is the base rule.
- **The Imperial Council** has a slot of its own ahead of the row. In Session it is influenced
  and secured like any card. Securing it takes nothing from the Court: it flips to Decided, the
  securer's agents go home and the rivals' are captured, and the slot closes. At the end of that
  round:
  - a regent becomes First Regent, and the Imperial Trust goes with the tile;
  - an outlaw steals from the Trust, one resource at a time, for as long as it has an empty slot
    and chooses to. The First Regent loses a power for each, below 0 if need be (section 26),
    and the First Regent's Sworn Guardians stops it;
  - the securer then chooses the Crises or the Edicts. Choosing the Crises rolls the cluster and
    the symbol.

  It takes the place of the event in a round that also saw an Event card, and an Event played
  after a rival secured the Council that round gives no actions.
- **Court Crises** follow the Blight Crises: each Vox card in the row, left to right.
  - Populist Demands: the declared ambition marker of highest power goes back to the Available
    markers.
  - Council Intrigue: the Council is back In Session, the agents on this card move to it, and
    the card is buried.
  - Diplomatic Fiasco: in turn order, each player with more Guild cards than agents in its
    supply discards Guild cards until they are level, choosing which. The card is buried. A
    protected card counts and stays (section 33).
  - Song of Freedom: the player with the most power replaces one of its cities with a Free city.
  - Blight Looms: Blight in the rolled cluster is repaired, and each planet of the rolled symbol
    with no Blight gets a damaged one, from the trophies of whoever holds the most if the supply
    is empty. The card is buried.

  A buried card goes under the deck, its agents go home, and its slot is filled from the top.
- **The Vox cards, secured.**
  - Populist Demands: any ambition may be declared, and the card is buried.
  - Council Intrigue: the Council is back In Session, and the securer may put back out as many
    agents as it had on the card, onto any other Court card, the Council among them. The card
    drawn into Intrigue's own slot is not one of them (section 44).
  - Diplomatic Fiasco: the rivals resolve its Crisis.
  - Song of Freedom: a city the securer controls, its own or a rival's, becomes a Free city, and
    the securer may then seize the initiative. The card is shuffled into the deck.
  - Blight Looms: the damaged Blight in one cluster where the securer has pieces is destroyed,
    and taken as trophies.
- **Guild Envoys Depart.** At two players, before the Policy is put: Guild cards in the row with
  no agents on them are buried, and the row is refilled.
- **On screen.** The Council stands first in the court rail, dimmed once Decided. Its choices,
  Diplomatic Fiasco's discards and Council Intrigue's agents are dialogs. A city for Song of
  Freedom and a cluster for Blight Looms are picked on the map. The Govern dialog now draws the
  three Policy cards.

**What the engine gained.** The widening of the court agreed before this part was built:

- `hooks.courtSlots` and `slotsInCourt`: which slots may be influenced and secured. Influence,
  Secure and Court Enforcers read it. A ransack still reads the row, so the Council cannot be
  ransacked. (Changed since: a ransack reads it too, section 49.)
- A third kind of court card, `council`: a card that stays in the court when it is secured. The
  base rules refuse to take one; securing it is its mode's to resolve.
- The campaign's five Vox cards and the Council in the engine's card table, so that a card in
  the court has a name and a kind. No base deck holds them.
- One line in the base Vox rules: the campaign's Populist Demands is the base card's effect.

Everything else is the campaign module answering an action ahead of the base modules. Where a
campaign choice is the same gesture as a base one, it is asked with the base action type and
answered by the campaign: a city for Song of Freedom as the base card asks, a cluster for Blight
Looms as Mass Uprising asks. The board draws both without knowing the difference.

**The deploy keeps six images it used to delete**: the Council's two faces and the four edict
cards, about 0.7 MB. The rest of `empire/` is still removed.

**Not built, or not as the rulebook has it.**

- **Lore in the Court deck.** Setup shuffles one lore card per player into the deck after the
  deal. It is left for a change of its own, with each lore card checked against the laws.
  (Built since: section 12.)
- **The Summit** the Council's securer may call, and the Petition that flips the Council back
  In Session (slice 4). Until then only Council Intrigue reopens it. (Built since: section 16.)
- **Attached cards.** Nothing attaches a card to another yet. (Built since: sections 21 and 27.
  A Vox card attached to another Vox card: section 49.)
- **Protected Guild cards.** Diplomatic Fiasco counts them and does not discard them; no card in
  play protects one from a discard, so the count is all of them. (The fates' Guild cards are
  protected, which this missed. Built since: section 33.)
- **A ransacked Vox card.** Taking one by razing a city resolves it as secured, except Council
  Intrigue, which only reopens the Council: there are no agents of the taker's to move.
- **The Guild cards' art** is the base printing's (`bc`), not the campaign's (`cc`). The text is
  the same. (Built since: section 18.)
- **Song of Freedom's Crisis on a tie** goes to the earliest in turn order. The card does not
  say.

**Checks.**

- `packages/campaign/test/court.test.ts`, 37 tests: the deal at two to four players; the
  Council's slot, its securing, and each of the three things that happen at the round's end;
  each Vox card's Crisis and secured effect on positions set up by hand; Guild Envoys Depart;
  and 42 whole games in which the fifteen cards, the Council and every player's ten agents are
  counted after every answer and every save replays. All five Crises and all five secured
  effects come up in them, and the First Regent's tile changes hands.
- `packages/engine/test/court-slots.test.ts`, 10 tests, with no campaign involved.
- Seventy-six deliberate breakages of these rules and of the engine lines that serve them were
  each run against the tests. Seventy-one failed one at first. The five that did not: a buried
  card's agents left on its slot; a Song of Freedom Crisis offering the initiative; Free cities
  and cities the securer does not control offered to Song of Freedom; and Blight Looms offering a
  cluster the securer has no piece in. Tests were added and all five now fail.
- In the browser, with real clicks: the Council secured from the shelf, its decision at the
  round's end, the new First Regent governing with the three Policy cards drawn, and the Council
  dimmed in the rail.
- `npm run same-seed`, on the engine with the court widened, against the engine as of #62:
  **2,850 games, 0 changed** — every ladder level, base and Leaders & Lore, two to four players.
  All 2,850 finished; none stuck.

## 12. Lore in the Court deck

The rule is the campaign rulebook's setup step J (p5): after the row is dealt, one lore card per
player is shuffled into the Court deck, from the lore deck the base game uses.

**Built.**

- **The lore joins the deck.** One card a player, drawn at random and shuffled through the
  deck, so none starts in the row. Which cards went in is not logged: the table learns as they
  turn up. They are drawn from the base game's fourteen unless the table asks for the expansion's
  as well (below).
- **Taking one.** A lore card in the row is influenced, secured and ransacked like any other.
  The agents on it go as they always do, the slot is refilled, and the card is then the taker's
  lore exactly as a drafted card is: every lore rule reads the same place.
- **It is not a Guild card.** Diplomatic Fiasco does not count it, Guild Envoys do not take it,
  it cannot be raided away, and it has no Crisis.
- **On screen.** A lore card in the Court is drawn with its own art, and a held one is named on
  its holder's board. Guild cards and lore are on every player's board, the compact boards of
  the players not acting among them, for the whole table to read; a test renders the boards and
  holds that.

**The setup option: expansion lore.** The rulebook leaves it to the table to add lore from
expansion packs to this deck (p5), so it is a setting and it is off unless asked for. On the New
Game screen it is a plaque under the campaign's description, "Expansion lore in the Court"; in
code it is `CampaignSetup.expansionLore`. With it on, the deck's lore is drawn from all
twenty-eight official cards. The two fan-made cards are never among them.

The setting travels in the game's options, as the campaign's starting state, so a save carries
it and a loaded game deals the same deck. A game set up without it has exactly the options it
had before the setting existed: the same seed deals the same game, and old saves load unchanged.

**What the engine gained.**

- A fourth kind of court card, `lore`. The base rules name it and offer it for Influence and
  Secure, and refuse to take it: where it goes is its mode's to resolve, as with the Council.
- `NewGameOptions.ext`, what a named module starts with. It is how a mode takes options of its
  own. The engine copies it into `GameState.ext` and never reads it.
- Survival Overrides asks `mayHarm` of each ship it could destroy. In a base game no mode
  answers, and its victims are who they were.
- `riflesSources` is exported for a test.

**The fourteen cards under the laws.** Every lore card that counts ships says *Loyal* ships, and
an Imperial ship a regent commands is not Loyal. So each card counts its holder's own ships and
nothing else, which is what the base rules already did. Section 8 listed that as a gap; it is
the cards' wording.

| Card | Beside Imperial ships | Checked |
| --- | --- | --- |
| Tool Priests | Builds at any city in a system its holder controls, a Free city or a rival regent's among them. Building is not harm | test |
| Galactic Rifles | Keeps the truce: no shot at the Empire, or at a rival regent beside Imperial ships. An outlaw is a target | test |
| Sprinter Drives | Moves fresh Loyal ships once more. Imperial ships do not sprint: the extra move asks for no escort, and where it is a Catapult (rules version 63) its run picks none up | test |
| Mirror Plating | One more Intercept for its holder defending. The strikes come from the whole defending fleet, as any Intercept does | by reading |
| Hidden Harbors | Reads its holder's own fresh starport | by reading |
| Signal Breaker | Asks that its holder's own ships be fresh. A damaged Imperial ship in the fleet does not matter | test |
| Repair Drones | Repairs a Loyal ship that attacked, never an Imperial one | test |
| Gate Ports | Captures an agent when a rival moves in. A capture is not harm, so the truce does not stop it | by reading |
| Cloud Cities, Gate Stations, Living Structures | Build and tax the holder's own buildings. Nothing in the laws touches them | by reading |
| Railgun Arrays | Needs a fresh Loyal ship defending. Fresh Imperial ships alone do not arm it | test |
| Ancient Holdings | A slot like the others: the Imperial Demand can take from it, and an outlaw at the Council can fill it | test |
| Seeker Torpedoes | One reroll for each fresh Loyal ship attacking, not for each ship in the fleet | test |

**The fourteen expansion cards under the laws.** Two needed a rule of their own; the rest read
correctly as the base game plays them.

| Card | Under the laws | Checked |
| --- | --- | --- |
| Survival Overrides | Martyr destroys a ship, and destroying is harm. A regent's victims leave out Imperial ships and a rival regent's ships beside them; an outlaw's do not | test |
| Empath's Bond | Taxes any city as if Loyal. A Free city is one of any, so its holder taxes one wherever it stands. A rival regent's city beside Imperial ships stays under the truce, which names tax | test |
| Predictive Sensors | Pulls in its holder's own fresh ships from the systems next door. Imperial ships are not Loyal and are not pulled | by reading |
| Force Beams | Guide moves any ships through its holder's starport, Imperial ones among them. Moving a ship is not harm | by reading |
| Raider Exosuits | One raid die where the defender has no buildings. Nothing in the laws touches it | by reading |
| Empath's Vision | Rerolls a battle roll, and the campaign's own dice (below) | test |
| Keeper's Trust, Keeper's Solidarity | Guard their holder's resources and Guild cards in a raid. Solidarity counts frozen resources (section 20) | by reading |
| Warlord's Cruelty | Taxes a city a second time. The city must still be one the laws let its holder tax | by reading |
| Warlord's Terror, Tyrant's Ego | Return a trophy or a captive to act. An Imperial ship held as a trophy goes back to the Empire's supply | by reading |
| Tyrant's Authority | Annexes a building in a system its holder controls, a Free one among them. See the open reading below | by reading |
| Tycoon's Ambition, Tycoon's Charm | Read the holder's own resources and the ambition markers | by reading |

**Found along the way.** The question that asks how many Imperial ships a fleet brings carried
the move's label inside it. The journal drops a label, so the same question read differently in
a loaded game than in the game that was saved. It carries the move without the label now. The
save round-trip test had only passed because its game never stopped on that question.

**Not built, or open.**

- **Signal Breaker with no Loyal ship attacking: decided, it stays as it is.** A regent may
  attack with Imperial ships alone, and "all of its own ships are fresh" is then true of none.
  The card applies.
- **Empath's Bond and the truce** is a reading. The card says any city; the truce says a regent
  cannot tax a rival regent beside Imperial ships. The truce is kept here. The reference lets
  the card through.
- **Tyrant's Authority beside Imperial ships** is a reading. A regent in command controls the
  system, so it may annex a rival regent's building there. Annexing sends the building home
  rather than destroying it, and the truce names battle, hit, damage, destroy and tax. It is
  left as the base game plays it.
- **Empath's Vision and the campaign's own dice: built since.** The card says any dice its holder
  rolls, in battle or not. While Empath is declared, whoever rolled the event dice may roll either
  or both again, once, at the stop after them: an Event's, the Council's Crises' and
  Stone-Speakers'. With Edicts showing the number die alone is not offered, as it would change
  nothing, and at the Council the event die changes its symbol alone. Anger's and Seed's number die
  may be rolled again before anything is paid to change it. These are options at a stop the game
  already had, so older games have them. Planet-Eater Loose's Crisis is not one: the FAQ says no, as
  its Crisis names nobody to roll the die. The dice of a setup are rolled with no ambition declared,
  so the card does nothing there. The event die rolled as a move leaves the Twisted Passage may be
  rolled again too, by whoever made the move, from rules version 63, as it is a new question
  ([30](30-act-three.md) section 6.6).
- **Keeper's Trust and the Imperial Trust.** An outlaw stealing from the Trust at the Council is
  not stopped by the First Regent's Keeper's Trust. (Stopped since section 48.)
- **Lore and flagships** (p25) is an Act II rule.

**Checks.**

- `npm run same-seed`, on the engine with these changes, against the engine as of #62:
  **2,850 games, 0 changed** — every ladder level, base and Leaders & Lore, two to four players.
  All 2,850 finished; none stuck.
- `packages/campaign/test/lore.test.ts`, 23 tests: the deal at two to four players; the setup
  option, in the options, in the deal and across a save; a lore card influenced, secured and
  ransacked; Ancient Holdings' slot arriving with the card; what the Court's own rules do with
  lore; the seven base cards and the two expansion cards above; and two sets of whole games.
  In 48 games every lore card is counted after every answer and every save replays; lore turns
  up only as the Court's other cards are taken, so those games take ten cards and use their
  rules sixteen times. In 24 more, every expansion card is in a player's hands from the first
  turn, and every Martyr and every tax a regent is offered is held to the truce.
- Engine tests for a lore card in the court with no campaign involved, for `options.ext`, and
  for Survival Overrides under `mayHarm`; web tests for the court art and for the cards drawn on
  every player's board; and the surface sweep plays a campaign with the option on.
- Forty-three deliberate breakages of these rules, of the four battle readings above, of the
  setup option and of the boards' card rows were each run against the tests. Two got past at
  first: the art path for a lore card in the court, and the option being read as the whole of
  the campaign's state. Each now has a test.
- In the browser, with real clicks: a lore card in the court rail and the shelf with its own
  art, secured, and then named on its holder's compact board; and the New Game plaque turned on,
  a campaign started, and the saved options carrying the setting.

## 13. Slice 3: fates, and the first of them, the Steward

The rules are the campaign rulebook's setup steps 2B to 2F (p6) and its page on objectives (p8):
each player draws two "A" Fate cards and keeps one, sets up from the setup side of that fate's
objective card, and stands an objective marker on the Power track. The marker moves down as the
objective card says, and at 0 the objective is complete. A fate's own rules are printed on its
cards, which were read from the cards themselves.

**The setup option: a fate for a seat.** Eight fates can open a campaign and one is built. Until
all eight are, a fate is not drawn: the game's options say who plays which
(`CampaignSetup.fates`), each fate to one player at most, and a player left out plays without a
fate or an objective. On the New Game screen it is a Fates field with a row for each seat: no
fate, or any fate that is built. Giving a fate to one seat takes it from the seat that had it,
so the screen cannot hold a choice the game would refuse, and a link beside the rows opens the
fate to be read before the game starts. Drawing two and keeping one becomes the default once
there are eight to draw from. (Built since: section 31. The rows are now the Choose side of the
field, and Draw is the default.)

The option travels in the game's options as the expansion lore does, so a save carries it. A
game set up without fates has exactly the options it had before the option existed.

**The Steward as built** (Fate 1).

- **Setup.** Its player gains Imperial Authority and Dealmakers and takes the First Regent tile.
  The first player takes the tile only when no setup gave it to anyone (p6, 2F).
- **The objective, Consolidate Your Imperial Power.** The marker starts on 20, 17 or 14 for two,
  three or four players. Each ambition the Steward wins while First Regent moves it one space
  for each Power the win paid, the bonus for cities built included. Winning is first place and
  not a tie (p8), so second place and a tie move nothing, and neither does a win while someone
  else is First Regent. The marker stops at 0. When the act ends the log says where each marker
  stood.
- **Imperial Authority** (lore). Its holder taxes any city in a system the Empire controls as if
  the city were Loyal, whatever the Presence and Truce laws say, and takes no captive for it.
  The Empire controls a system with a fresh Imperial ship in it, so a system holding only
  damaged ones is out of the card's reach. When its holder becomes an outlaw the card is buried
  in the Court deck. From there it is lore in the Court like any other: a regent who secures it
  holds it, and an outlaw who takes it buries it again.
- **Dealmakers** (Guild, Psionic, cannot be raided). Its Bargain is taken in place of a Secure.
  The holder chooses a Court card on which one rival has more agents than anyone else. Every
  other agent on the card goes home, so the rival captures nobody, and the rival secures the
  card through the ordinary rule: a Vox card resolves for them, and the Council is theirs. The
  holder then influences once for each agent the rival had on the card, and secures once. An
  Influence may be declined, and the Secure is skipped when there is nothing to secure.

**What the engine gained.** No base rule reads any of it; each piece is there for a mode.

- `GameState.ambitionWins`: the first places of the last scoring, each with the Power it paid.
  The scoring already worked that number out; it now keeps it.
- `RuleHooks.taxCaptures`: whether taxing a rival's city takes a captive. Empath's Bond already
  taxed without one, and the hook is asked in the same three places the Bond is read.
- Two card tables, `FATE_GUILD` and `FATE_LORE`, and `findLore`. The cards are named there and
  dealt by nothing: they are in no deck and no lore pool, and a fate hands them to its player. A
  Guild card with a key cost of 0 cannot be raided, which is how a raid's offer already read a
  cost.
- `bargainSlots` and `FATE_ALTS`. The Secure menu names the Bargain when its holder has a card
  to bargain over. The base rules refuse to resolve it rather than do nothing.

**On screen.** Slice 3 was also the point at which the campaign's own state was checked against
what a player could see of it. What was missing and is now drawn:

- **The fate on the boards.** A fate player's board wears the Fate card the way a drafted
  leader's board wears the leader: a portrait panel on the acting player's board, the same art
  washed behind a rival's. A chip beside the player's cards names the fate and the space its
  marker stands on, and the fate's two cards sit in the rows with everything else the player
  holds. Dealmakers shows the X of a card that cannot be raided, not a count of zero keys.
- **The fate reader.** From the portrait, the chip, the Empire sheet or the start screen: the
  objective card, the Fate card, the setup side and each of the fate's cards at readable size,
  with the marker and, in a game, where each card is now (held, in the Court, buried, discarded).
- **Standing on every board.** First Regent, Regent or Outlaw. A plain regent's board said
  nothing before.
- **The Empire sheet,** from a button in the top bar (later a panel under the ambition track,
  docs/10 section 2ca) or any standing mark: every player's
  standing, fate and favors; the three Policy cards with the one in force marked, and Guild
  Envoys Depart at two players; the Imperial Trust; the three law cards and both sides of the
  title card; the Council's two faces with the one showing marked; and the last event roll.
  Each printed card opens at full size. Nothing on the sheet acts. Every edict a fate has added is
  shown while it is in force, in the order they resolve (`fateEdictsInForce`), so a new one needs
  only its line in `EDICTS` and a note of what it does (`EDICT_NOTE`).
  Under the players' standing it has the Imperial ships (2027-01-01): how many of the 15 are left to
  place, and where the others are (`piece-supply.ts`). Besides the map and a player's Trophies,
  one may be a Captive (Happy Hosts), on a card (The Dead Live, Blight Hunger) or out of the game
  (Seek the Portal). The questions that place some say how many they will, which is no more than
  are left. The 24 Blight are told the same way below them, with what happens once none are left.
- **The Bargain** is a card shelf like Secure, listing the cards a rival leads on.
- **Scoring.** The chapter screen has a line for each objective marker and how far the scoring
  moved it, and the screen that ends the act says how far short each objective stopped.
- **Art.** A Fate Set's cards are numbered within the set whatever their kind, so they are in
  the set's folder and not with the Court or the lore. Every reader now asks one module for the
  path. The deploy's trim keeps the art the screen draws, and a test applies the workflow's own
  commands to the art folders and holds the two lists equal.

**Not built, or open.**

- **What an objective earns or costs** is the Intermission's, which is not built. A completed
  objective is announced and nothing follows from it yet.
- **The other seven fates,** and the draw. (Built since: sections 14 to 28, and the draw in
  section 31.)
- **An ordinary tax beside the card** is a reading. The card says its tax takes no captive.
  Where its holder could have taxed the city without the card, by controlling the system with
  no truce in the way, the tax is read as an ordinary one and takes its captive.
- **The Council in a Bargain** is a reading. The Council is a card in the Court that a rival
  can secure, so it can be bargained over, and the rival then holds the Council's decision.
- **A Bargain inside a Bargain.** The Secure that ends a Bargain is the ordinary Secure menu, so
  it offers the Bargain again where there is another card to bargain over. The card does not
  say whether its last Secure may itself be a Bargain.
- **The Influences left** are not counted on screen while a Bargain's holder takes them.
- **The Court during placement.** The rail shows the base game's Court until setup ends and the
  campaign's is dealt. It dates from section 11 and is not changed here. Section 15 changes it.

**Checks.**

- `npm run same-seed`, on the engine with these changes, against the engine as of #62:
  **2,850 games, 0 changed** — every ladder level, base and Leaders & Lore, two to four players.
  All 2,850 finished; none stuck.
- `packages/campaign/test/steward.test.ts`, 33 tests: the option in the options and across a
  save, and the three setups it refuses; the Steward's setup at two to four players, and that
  the same seed otherwise deals the same game; the objective for a win, the city bonus, second
  place, a tie, a rival's win and a win while not First Regent; Imperial Authority at a Free
  city and a rival regent's, with and without a captive, beside damaged ships and beside
  another player's, and buried and taken back; the Bargain's offer, its captures, its
  Influences and its Secure, with a Vox card, with the Council and with no agent left to
  place; and whole games in which the marker only moves down, both cards are always
  somewhere, and every save replays.
- Engine tests with no campaign involved: 23 for the fate cards, the Bargain's offer and
  `bargainSlots`, and that Dealmakers is never offered to a raid; 8 for `ambitionWins`; 4 for
  `taxCaptures`.
- Web tests: the fate picker's rules, a fate read off real games, the reader and the Empire
  sheet rendered to markup, the boards' portrait, chip, standing marks and card rows, the art
  paths against the files and against the deploy's trim, and the surface and shelf sweeps
  playing campaigns with a Steward.
- 126 deliberate breakages were each run against the tests: of the engine's four additions,
  the Steward's rules, the setup option, the art paths, the deploy's trim, and the boards, the
  sheet and the reader. Eight got past at first: another player's ship counting as the
  Empire's for Imperial Authority; a captive taken from a rival regent under the truce where
  the holder commands the system; no captive for anyone's tax; the Secure menu opened with
  nothing to secure; the Secure lost when no Influence could be taken; every Guild card's
  alternative taken for a Bargain; a marker reading complete before it was placed; and a
  discarded fate card reading as in the Court. Each now has a test. One more showed a guard
  that could change nothing, and it was removed.
- In the browser, with real clicks: the fate picker and the reader on the start screen; a game
  with a Steward, its portrait on the acting board and on a rival's, and the reader opened from
  each; the standing marks and the Empire sheet with a law card opened from it; a whole Bargain
  from a saved game, from the Secure shelf to the rival's secure, two Influences and the
  Secure; and the objective lines on the chapter screen and at the end of the act.

## 14. The second fate: the Founder

The rules are Fate Set 2's own cards (the Fate card, both sides of the objective card and Parade
Fleets), the rulebook's page on objectives (p8) and the Summit's Leave the Empire (p16). The fan
site's FAQ has no ruling on Parade Fleets or on leaving the Empire, so what the cards and the
rulebook leave open is a reading, listed below.

**The Founder as built** (Fate 2).

- **Setup.** Its player gains Parade Fleets and nothing else. The Founder starts a regent like
  everyone, and the First Regent tile goes where it would have gone without a Founder.
- **The objective, Inspire Confidence in the Cause.** The marker starts on 18, 16 or 14 for two,
  three or four players, and moves only while the Founder is an Outlaw. Each ambition won moves
  it 3, whatever the win paid. At the end of each chapter it moves 1 for each system the Founder
  controls. An outlaw controls by the base rule, and never where a fresh Imperial ship stands,
  since the Empire controls there. The rulebook's example, two ambitions and three systems
  advancing 9, is a test.
- **Parade Fleets** (Guild, Fuel, cannot be raided). When its holder declares an ambition, they
  may place 2 fresh ships from their supply in a system with a Free city, or what the supply
  has left if that is fewer. Then, if they are a Regent, they may become an Outlaw. Each half is
  asked, and each can be declined. The card acts on every way a marker is placed: the lead
  card's declaration, Galactic Bards, Populist Demands and the Tycoon's Ambition.

**Leaving the Empire.** Until now a regent left only by expulsion, and the First Regent could
not leave at all (section 10). Leaving is now one rule, `leaveEmpire` in `edicts.ts`, which the
expulsion and Parade Fleets both go through and a Summit will.

- The one leaving becomes an Outlaw. Imperial Authority, if they hold it, is buried (section 13).
- A First Regent who leaves gives the tile to the regent with the most Power. The Imperial Trust
  stays with the tile.
- When the last regent leaves, the Trust's tokens go back to the supply, the one leaving loses 1
  Power for each, and the tile goes to the supply. The Empire then has no First Regent, and the
  Edicts resolve nothing.

**What the engine gained.** One hook and one card, and no base rule reads either.

- `RuleHooks.afterDeclare`: an action a mode adds to a declaration, taken once the marker is on
  the ambition, which goes on to whatever the declaration was going on to. One function asks it,
  and all four paths that place a marker go through that function.
- `PARADE_FLEETS` in `FATE_GUILD`. Like Dealmakers it is in no deck and has a key cost of 0.

**On screen.**

- **The start screen** offers both fates for each seat, with a link to read each. The note under
  the mode counts the fates still to build from the list of those built.
- **The ships** are placed by clicking a system on the map. The systems with a Free city are
  ringed and the hint bar names the card, as it does for the Policy of Escalation's ships.
- **Leaving** is a dialog that draws the two sides of the title card, Regent and Outlaw, with a
  button under each. For a First Regent the prompt says what leaving sets off: the tile passing
  on, or the Empire left with no regents and the Power the Trust would cost.
- **Tied regents** are a dialog listing them, put to the one leaving.
- **The boards, the reader and the Empire sheet** needed no change. They read the fate table, so
  the Founder's portrait, chip, card and marker are drawn as the Steward's are, and the
  standing marks turn over when the Founder leaves.
- **Art.** The deploy's trim keeps Fate Set 2's Fate card, objective card and Parade Fleets.

**Not built, or open.**

- **The other ways across.** The objective card names a Summit as a second way to leave, and a
  Summit is also how an outlaw returns and how an Empire with no regents is revived. None of
  that is built. An outlaw stays an outlaw, and an Empire that has lost its last regent stays
  without one. (Built since: section 16.)
- **What the objective earns or costs** is the Intermission's (section 13).
- **The second half without the first** is a reading. A holder with no ship to place, or no
  Free city to place it at, is still asked whether to leave, and so is one who declines to
  place. The card joins its halves with "Then", and the reference offers the second only after
  ships are placed. The objective card describes the card as the way to become an Outlaw when
  declaring, with no mention of ships, which is why the second half is read as standing alone.
- **Regents tied for the most Power** when the First Regent leaves: the first of them in turn
  order takes the tile, as the base rulebook breaks a tie a rule does not settle (p22). At the start
  of a game every regent is tied on 0. Before rules version 42 the one leaving chose among them, as
  the reference has it.
- **Power lost for the Trust** goes below 0 if need be. The rulebook does not say what a regent
  with less Power than the Trust holds tokens loses. It stopped at 0 until 2026-12-06, when the
  project owner chose the rulebook's own example of a failed objective (p28), which goes below
  0, for every Power loss (section 26's readings).
- **Farseers and Parade Fleets** both act on a declaration. Farseers' look comes first and the
  mode's addition after it. No card says which order.
- **Parade Fleets can be lost.** It is a Fuel card with no protection but from a raid, so a Fuel
  outrage or Diplomatic Fiasco discards it like any Guild card. (Wrong for the Fiasco: the card
  is protected, so only a Fuel outrage discards it. Section 33.) The Founder then has no card
  and, if still a Regent, no way to leave but a Summit (section 16).
- **The First Regent's control of Empire systems for objectives** (section 8) is still not
  built. It cannot reach the Founder's objective, which counts systems only for an Outlaw.
  (Built since: section 30. It still cannot reach the Founder.)
- **The two dialogs and the map hint** are checked in the browser and not by a markup test.

**Checks.**

- `npm run same-seed`, on the engine with these changes, against the engine as of #62:
  **2,850 games, 0 changed** — every ladder level, base and Leaders & Lore, two to four players.
  All 2,850 finished; none stuck.
- `packages/campaign/test/founder.test.ts`, 43 tests: the setup at two to four players, beside
  a Steward and across a save, and that the same seed otherwise deals the same game; the
  objective for a win as an Outlaw and as a Regent, for second place, a tie and a rival's win,
  for systems controlled with and without fresh Imperial ships there, the rulebook's example,
  the stop at 0 and the line at the act's end; Parade Fleets through a real declaration from
  the lead card to the Prelude, its offer, two ships and one, no ship and no Free city, a Free
  starport, staying, leaving, an Outlaw holder and the refusals; leaving the Empire as a plain
  regent and as the First, the heir with the most Power, an outlaw passed over, the tie, the
  last regent out with a full Trust, an empty one and less Power than tokens, Imperial
  Authority buried, the prompt's wording, and the Edicts with nobody governing; and whole
  games in which the marker only moves down, the card is held by one player or discarded, and
  every save replays.
- Engine tests with no campaign involved: 8 for `afterDeclare`, one for each of the four paths,
  a hook that adds nothing, Farseers with a hand to look at and with none, and two
  declarations in a row; 3 for Parade Fleets as a card, and the two that say no base deck or
  base game holds a fate card now read all three.
- Web tests: two fates in the picker, the Founder's sheet and both fates listed, the Founder's
  board, the three new asks each on its surface, and the surface sweep playing campaigns with a
  Founder and a Steward. The art test needed no change: it reads the list of fates.
- 100 deliberate breakages were each run against the tests: of the hook and its four call
  sites, the card, the Founder's rules, leaving the Empire, the dispatch, the surfaces and the
  deploy's trim. Four got past at first: Farseers with no hand to look at skipping the hook; a
  Free starport read as a Free city; the First Regent expelled; and the placement not being a
  click on the map. The first three now have tests. The fourth is in the Board component,
  which no test renders, as is the same line for the Policy of Escalation's ships.
- In the browser, with real clicks: both fates on the start screen; a declaration by the
  Founder, the ringed Free-city systems and two ships placed; the title-card dialog, staying
  and leaving; the tied regents and the tile given on; the standing marks after it; a game
  with a Founder and a Steward, both boards, and the reader opened from the Founder's chip.

## 15. After the Founder: the table before placement, and the fate's face

Three changes that belong to no fate.

**The table is set before anyone places.** The rulebook deals the Court and places the Council
(setup 1I to 1K), turns up the Policy (1M) and seats the First Regent (2F) ahead of the players'
starting pieces (2G, 2H). Until now all three came after the last placement, so a player choosing
where to start saw the base game's Court on the rail, no Council, no Policy and no First Regent.
They are now one step, `campaign/convene`, between the Free city roll and the first placement.
The Free cities that fill the open slots (2I) still come last.

- **The same seed deals the same game.** The dice are rolled in the order they were, the Policy
  and then the Court, and the placements roll nothing. So a campaign saved before this replays
  as it did.
- **The log** names the First Regent, the Policy and the Court before the placements, where it
  named them after.

**The fate's face.** The chapter screen's thumbnail beside each award, and the portrait at the
act's end, showed a drafted leader and nothing for a campaign player. Both now show the Fate
card's illustration, and the act's end names the fate under it. One reader, `faceOf`, serves
both: the leader where there is one, else the fate, else nothing, and a player with neither keeps
the plaque. A Fate card's art is the size of a leader's, so the crop is the leader's.

**The start screen's note** opens with the setting, in this project's own words. The campaign
booklet's introduction is the publisher's text and is not copied. What the preview leaves out
stays as a line beneath it.

**Checks.**

- 600 setups were run on the setup order as it was and as it is: two to four players; plain,
  with expansion lore, with a Steward, with a Founder and with both; 40 seeds each, the
  placements varied by seed. Every one ends setup in the same state and asks the same first
  question, the order of the log's lines aside.
- The engine is not touched, so the same-seed census of section 14 stands.
- Campaign tests: the Council, the row and the Policy at the first placement, and the
  placements leaving all three as they were, at two to four players; the first player First
  Regent before anyone places, where a test said the opposite before; and the log's order,
  the table before the placements and the Free cities' fill after them.
- Web tests: `faceOf` for a fate player, a campaign player without a fate, a drafted leader and
  a base game, and the face drawn in the leader's frame under its name.
- 21 deliberate breakages were each run against the tests: of the new step and its dispatch,
  the tile, the Policy, the Court, the order of the two rolls, the Free cities' fill and the
  face. One got past at first, the fill's line missing from the log, and now has a test.
- In the browser: the note on the start screen; a campaign started with a Founder and a
  Steward, the rail at the first placement showing the Council and the campaign's row, the
  First Regent's mark naming the Policy, and a placement made with real clicks; the chapter
  screen from a parked game, with the Founder's and the Steward's faces beside their awards;
  and the act's end, the Founder's portrait leading, the Steward's below it and a plaque for
  the player with no fate.
- The chapter screen and the act's end are not rendered by any test, as before. What they draw
  for a face is checked through `faceOf` and `FaceArt`.

## 16. Slice 4: Summits

The rules are the campaign rulebook's two pages on Summits (p16-17) and the two places one is
called from: after an Event (p13) and at the Council (p14). The reference's `game-summit.scala`
was read for how it asks, and is not followed (see below).

**The Summit as built.**

- **The call.** At the end of a round with an Event card in it, the player with the initiative
  is asked whether to call a Summit, and the dice are rolled when it ends. At the end of a round
  the Council was secured in, its securer is asked first, and the Council's other steps wait: a
  securer who leaves the Empire in their own Summit meets them as an Outlaw, and steals from the
  Trust where a regent would have taken the tile. The rulebook's example of exactly that (p14)
  is a test. Declined, the round ends as it did before.
- **Call to Order.** The caller's alone, any number of times, until they open the Negotiations.
  - *Return Favors.* The caller returns a rival's agents to force a Negotiation action out of
    that rival, with the caller as its target. Each costs 1 Favor. A resource costs its raid
    cost, which is the keys of the slot it sits in: the rulebook's example, two Favors for a
    Relic in a two-key slot, is a test. It is offered only for a rival the Favors held could
    force something out of.
  - *Petition the Council.* A Decided Council goes back In Session, as the button says. It
    did not at first, and a player who had chosen it asked why the card was open again.
  - *Leave the Empire.* `leaveEmpire` of section 14: the tile passes on, a tie is put to the one
    leaving, and the last regent out empties the Trust.
  - *Revive the Empire.* With no regents, the caller becomes one and takes the First Regent tile.
- **The five Negotiation actions.** Each is taken by one player and affects one rival.
  - *Cede Control.* A ship, city or starport on the map is replaced by the rival's piece of that
    kind from their supply, damaged if the old one was. Never the last of its kind on the map,
    and a building only where its owner has no ships.
  - *Delegate Authority.* An agent on a card in the Court, the Council's card among them, is
    replaced by one of the rival's from supply.
  - *Promise Favor.* An agent from supply goes to the rival, who holds it as a Favor.
  - *Transfer Asset.* A Captive, a Trophy, a Favor or a resource. A piece handed to the player
    whose piece it is goes home to their supply. A resource goes into the receiver's first open
    slot, and with no slot open it waits until they have made room. From rules version 62 it may
    also be one kept on a card its player may spend from: the Pirate Hoard or the Well of Empathy.
    The one given is the one cheapest to raid, from a slot where they are level. Resources that are
    frozen or in the Imperial Trust are not given.
  - *Invite to Empire.* The First Regent makes an Outlaw a Regent.
- **After pieces change hands** both players see to their resource slots. A ceded city takes a
  slot with it, so its old owner may have to discard.

**How the Negotiations are asked.** The rulebook has everyone deal at once, and the reference
asks several players at the same time for it. Here the floor goes round the table, which was
decided before building (2026-12-03) because one shared screen can play it and a joined game
needs nothing new.

- The caller has the floor first. The player with it draws up a deal with one rival, or passes.
- A deal is a list of Negotiation actions going either way between its two players, twelve at
  most. This is the rulebook's Multipart Negotiation between two players.
- What may be added to a deal is what either player could do once the actions already in it
  were taken. So a deal that is offered can always be carried out, and a player can agree to
  hand on something the same deal gives them. (Changed since: a supply may be one piece of a kind
  short partway through a deal, and the deal is offered once nothing is owed. Section 45.)
- Any one action can be taken back out of a deal before it is offered, unless a later action
  depends on it: a Favor promised and returned in the same deal keeps the promise until the
  return is out. Taking back never removes more than the one action.
- The rival takes all of it or none. Accepted, its actions are taken in order.
- Either way the floor then moves to the player after the one who offered. Giving a deal up
  before offering it keeps the floor and is not a pass.
- The Summit ends when every player has passed in a row. An offer, accepted or refused, starts
  that count again.

Every question is an ordinary ask of one player.

**What the engine gained.** Nothing: no engine source is touched. `events.ts` and
`court.ts` each lead to the Summit's offer and name what follows it, and the Summit itself is
`summit.ts`. The Summit in progress, its stage, the passes so far and the deal on the table are
`CampaignState.summit`, which is undefined outside one.

**On screen.**

- **One dialog** for the whole Summit, on a surface of its own (`summit`). Its head is the
  table every question is about, a row to a player: the face and name of the fate they play,
  their standing, and whose Favors they hold. The first cut ran the players across the dialog
  with the words "holds 2 × blue", which nobody could read as Favors.
- **Under it**, by the question: the call; the Call to Order's actions with the way on to the
  Negotiations; what the Favors held would force, each with its price; the rivals to deal with
  and how many have passed; and the deal.
- **The deal is a sheet** with a side for each player: what they give so far, each action with
  a cross that takes it back out, and what could be added. An action a later one depends on
  has a dead cross that says so. The rival answers the same sheet, with Accept and Refuse under
  it and no crosses. The first cut had one button, "Take back the last one".
- **What could be added or forced is under the five Negotiation actions**, a heading opening
  onto its options with a count beside it, one open at a time on a side. Promise Favor and
  Invite to Empire can be taken only one way and are buttons themselves. The first cut was one
  list, which for a player with a fleet on the map ran to thirty buttons.
- **Everyone sees it.** In a joined game the dialog is drawn for every seat and spectator, and
  only the player asked can press anything.
- **What a Summit leads to keeps its surface**: the heir to the First Regent tile is the dialog
  of section 14, and making room for a resource is the slot board.
- The Favors tally's hint names Summits, and the start screen's note no longer lists them.

**Not built, or open.**

- **A deal among three or more.** A deal has two players. An exchange among three has to be
  made as two deals, and nothing binds the second to the first. (Built since: section 60.)
- **Dealing at once.** One player has the floor at a time. A player who keeps offering keeps
  the Summit open, as at the table.
- **Promise Favor cannot be forced.** It would buy back the Favor it cost. The rulebook does not
  except it.
- **"In the way you choose."** The caller chooses what a forced action is: which system and
  whether a fresh or a damaged piece, which card, which kind of resource. Which token of a
  resource leaves is not a choice here or in a deal: it is the one cheapest to raid, and the
  price of forcing it is that slot's.
- **Where a resource lands** is the first open slot, as for any resource gained. The receiver
  is asked only when it does not fit.
- **Fate cards that act on a Summit.** None is built. The Magnate (Fate 3), whose objective
  moves in the Negotiations, is next. (Built since: section 19.)
- **Saves from before this change** replay only as far as their first Event or Council round
  end, where a new question now sits. As before, no migration is written.
- **The dialog's frame** (its title, the line naming the caller and the stage, the dragging) is
  checked in the browser. Everything under it is rendered by tests.

**Checks.**

- No engine source is touched, so the same-seed census of section 14 stands.
- Campaign tests (`summit.test.ts`, 55): the call after an Event and at the Council, with the
  rulebook's securer who leaves; the Call to Order's four actions, whose they are and that
  they are refused once the Negotiations open; what Favors force and at what price; each of the
  five Negotiation actions and what stops it; the floor, the passes, a deal drawn up, given
  up, accepted and refused, its limit, and what may be added once the deal so far is taken;
  and any one action taken back, the first as well as the last, but not one a later action
  depends on, nor one that is not in the deal.
- Whole games: 30, at two to four players and seeds 1 to 10, with a player who calls Summits,
  forces, deals and answers. After every answer the pieces and tokens add up and any deal on
  the table can be carried out; every game ends and every save replays.
- The campaign tests written before Summits decline the offer (`test/no-summit.ts`) and play
  the games they played before. The Council's and the Event's also check whose offer it is,
  and that the dice are not rolled until it is answered.
- Web tests (`summit.test.ts`, 15): each view draws one control for each option it is given,
  and an option with no view is a labelled button; the table's rows, with the fate's face and
  name and the column kept for a player with none; the prices of what is forced, and none on
  a deal; the two sides of the sheet; a cross for each action that can come out and a dead one
  for an action that cannot; the headings, their counts, the two that are buttons, and an
  action no heading claims; what a seat and a spectator are shown; and the words and the art
  for each kind of thing given.
- The surface sweep's player takes the floor, deals and passes, and offers a deal once it
  holds three actions: left to chance it filled every deal, and a question about a full deal
  checks each of its twelve actions against the rest, about 6 ms where an empty one takes a
  sixth of one. In its 200 games every one of the fifteen kinds of Summit option is offered
  and taken, each claimed by the `summit` surface, and every game ends.
- 185 deliberate breakages were each run against the tests, 132 of the rules and 53 of the
  screen, in a copy of the tree as the app was in use. Two got past at first and now have
  tests: any Favor held standing for the one named in a Transfer, and a price shown on what
  could be added to a deal.
- Six saves parked on a Summit are in `saves/campaigns`: the offer from the Council and after
  an Event, with fates and without, a Call to Order, and a deal half drawn up. They are built
  by `npm run saves:campaign` and replayed by the campaign's `saves-replay.test.ts`. The
  engine's own replay test passes the folder by, as the engine cannot load a campaign game.
- In the browser, with real clicks: a Summit called at the Council; a damaged ship forced out
  of a rival for a Favor; a petition; a deal drawn up, the deal offered, accepted, and another
  refused; four passes in a row, and the Council's decision going on from there. The table
  read with a Steward and a Founder at it and two players with no fate. On the sheet: a
  heading opened on each side, an action added from under it and the heading still open; the
  middle action of three taken out by its cross; the dead cross on a promise its return
  depended on; and no crosses once the deal was offered.
- The full suite passes, 1570 tests in 89 files, and the typecheck is clean.

## 17. The Crises, a step at a time

An event resolved between two questions. The dice were rolled, every Blight Crisis and every
Court Crisis was carried out, and the next thing anyone saw was a screen over the board listing
what had gone. Which ships went where, and by which rule, had to be worked out from the list.

Two ways to slow it down were put to the table on 2026-12-03: the screen replaying a finished
event one step at a time, or the game itself stopping after each step. The second was chosen.
A stop is in the rules and in the save, so the board at a stop is that step's result and no
later one's, and every seat in a joined game is at the same step.

**The stops as built.**

- **After the dice.** The roll is made and held. Nothing has resolved. This stop is made
  whichever way the event die fell, and at the Council when its securer chooses the Crises.
- **After each Blight Crisis.** One for each system where a ship stands with Blight, in board
  order. The Blight there has struck, and the next system has not been touched. A system with
  Blight and no ship beside it has nothing to hit and gets no stop.
- **After each Court Crisis.** One for each Vox card in the Court, left to right. It comes after
  any question the card asks: the Guild cards Diplomatic Fiasco costs, the city Song of Freedom
  frees. A Guild or lore card in the row has no Crisis and gets no stop.
- **Who sends it on.** The player who rolled: the holder of the initiative for an Event card,
  the securer at the Council. They are asked one thing, Continue, and the answer is in the
  journal like any other.
- **The Edicts are not stepped.** After the stop on the dice they ask what they always asked.
  (Section 58 stops them after the Imperial Demand and the Imperial Action, for the First Regent.)

**What a stop holds.** `CampaignState.step`, which is undefined outside an event:

- *The dice*: why they were rolled, and what they lead to as the table stands. For the Crises,
  the systems that will be struck, the systems with Blight that will not, and the Vox cards in
  the row. Nothing is chosen between the dice and the Blight, so this is what will happen.
- *A Blight Crisis*: the system, its place in the count, the Blight there fresh and damaged and
  the hits that comes to, and for the Empire and each player with ships there what stood, the
  hits taken, how many those damaged or destroyed, and what is left standing, counted off the
  board after the hits. A player the Imperial ships shielded is listed with no hits. The hits
  left after the Imperial ships, and the buildings not hit.
- *A Court Crisis*: the card, every line the log gained while it resolved, and the systems it
  changed.

**What the log gained.** A Court step shows the log's own lines, so the lines now say why:

- Populist Demands says the marker was the highest of those declared, when there were others.
- Diplomatic Fiasco says how each player stood, Guild cards to agents in supply, once.
- Song of Freedom says who had the most Power, and who they were level with and ahead of.
- Blight Looms names the planets of the rolled symbol that had Blight already, and any it had
  no Blight left for.
- A card buried out of the row is followed by the card drawn into its place.

**What the engine gained.** Nothing: no engine source is touched. The stop is `steps.ts`. The
Blight Crises are still `events.ts` and the Court's `court.ts`, each now a step at a time.

**On screen.**

- **A panel on a surface of its own** (`event`), at the side of the board with no dim over it,
  and draggable. The board is half of what a stop shows.
- **Which side.** The right, and it stays there from step to step so the way on is in one
  place. A step about a system in the east of the map, where the panel would sit over it, puts
  the panel on the left instead. Once dragged it stays where it was put until the event ends.
- **The map marks the step**: the system the Blight struck, the systems a Vox card changed, and
  at the dice the systems where ships stand with Blight.
- **The dice** are chips at the head of every stop: the event die's face where one decided it,
  the cluster and the symbol. (Since 2027-01-02 the dice themselves are over the chips, and are
  thrown across the map first: docs/10 section 2ce.)
- **At the dice** the panel says why they were rolled and lists what follows. With nothing for
  a part of the Crises to do, it says so there: that is the only place a Blight with no ship
  beside it, or a Court with no Vox card, is explained.
- **At a Blight Crisis**, the hits as the sum they are ("2 fresh Blight × 3 + 1 damaged Blight
  × 1 = 7 hits"), a row for each color that stood there (what stood, the hits it took and
  what they did, what is left), and the rules that ordered it: the Imperial ships first and
  what was left after them, every player dealt all of what was left, hits left over once a
  player's ships were all destroyed, fresh ships before damaged, and the buildings that were
  not hit.
- **At a Court Crisis**, the card, its Crisis in this project's words, and the log's lines
  with each player's name as their chip.
- **The screen that announced an event afterwards is gone**, with the module that rebuilt it
  from the log. A chapter's scoring now follows the last stop.

**Not built, or open.**

- **Fate Crises**, which would resolve between the Blight's and the Court's. No fate built so
  far has one. (Built since: section 19.)
- **The Edicts' steps.** What the Policy does, the Demand, the Imperial action: none is a stop.
  (Built since: section 58.)
- **No way to send the rest on at once.** A table with ships beside Blight in six systems
  presses Continue six times. Nothing was asked for here, and it is the first thing to hear
  about from play. *Built since (Act I readiness, item 12 of its list):* **Continue all**
  beside Continue, offered only when going on lands on another stop
  (`stopFollows` in `apps/web/src/event-step.ts`). It presses the same Continue at each stop
  until the event asks anything else: a Vox card's own question, as Song of Freedom's city in
  `crises-heavy-fates`, or the game going on. The journal, the log and Undo hold every step as
  before. In a joined game each Continue waits for the server to take the one before, since
  sent together they could arrive out of order and be refused for their lengths. It is a
  control in the web app, not an engine action: the engine would offer it to bots at every
  stop, and every bot game would change. Tests: `apps/web/test/continue-all.test.ts`.
- **Who presses at the Council.** The securer, as the one who rolled. The player with the
  initiative was the other reading.
- **A Vox card's own question comes before its stop.** Song of Freedom asks for the city on
  the board, under the card's name, and the stop that says who had the most Power follows the
  answer. A stop before the question as well would say it sooner and cost another press.
- **The map's marks** are drawn by the board and were checked in the browser. What picks the
  systems and the kind of mark is tested.
- **The panel covers some of the board** at any width tried: about a quarter of the map on the
  right at 1440 pixels, a ninth on the left. (Section 57 docks the panel under the map; the side,
  the dragging and this cover are gone.) A Vox card that marks systems at both edges
  (Blight Looms, with a planet of the rolled symbol in the far west) has one under the panel
  until it is dragged. The panel names every marked system.
- **Saves from before this change** replay only as far as their first roll of the event dice.
  The saves of section 16 were rebuilt, and four were added: one stopped on each kind of step,
  and `crises-heavy-fates`, the dice of the heaviest event found over sixty seeds, played ahead
  to see what it holds. It is the one to step through a whole event with.

**Checks.**

- No engine source is touched, so the same-seed census of section 14 stands.
- Campaign tests (`steps.test.ts`, 20): the stop on the dice for an Event's Crises, its Edicts
  and the Council's, who is asked, and that a stop needs a roll before it; a Blight stop for
  each struck system in board order, the rulebook's example by its numbers, damaged Blight,
  the players the Imperial ships shield, the ships left, the buildings counted and not hit,
  and no stop for a city alone beside Blight; a Court stop for each Vox card in order, after
  the card's own question, with the lines each card now writes and the systems it marks; and
  no step reported with none open.
- Whole games: 24, at two to four players and seeds 1 to 8. Every stop offers the roller the
  one thing; what a Blight stop says stood, was hit and is left is what the board shows
  before and after; all nine kinds of stop are met; every Continue is in the journal, and
  every save replays to the same log and the same step.
- The campaign tests written before the stops press on through them (`test/read-on.ts`) and
  play the games they played before.
- Web tests (`event-stop.test.ts`, 23): the surface and who may answer it; which systems the
  map marks and how; the side the panel sits on; the Blight's sum, rows and rules, with ships
  the Imperial ships shielded, a player alone, and more hits than ships to take them; the dice
  stop for an Event, the Council and
  the Edicts, with a First Regent and without; a Court card's lines with each player's name
  as their chip; one control for each option, and the way on drawn even with no step held;
  and stops reached and undone through the store.
- The surface sweep plays 200 campaign games, and the stop is claimed by the `event` surface.
- 155 deliberate breakages were each run against the tests, 80 of the rules and 75 of the
  screen, in a copy of the tree as the app was in use. Three got past at first and now have
  tests: a city counted as a ship beside the Blight, a mark made outside a Court Crisis
  opening one, and every row of the Blight's table dimmed.
- Ten saves are in `saves/campaigns`: the six of section 16 rebuilt, one stopped on the dice,
  one on a Blight Crisis, one on a Court Crisis, and the heavy one. Each replays its whole
  journal and lands on the question it is named for, and the heavy one is checked for ships
  beside Blight in three systems or more and two Vox cards in the Court.
- In the browser, with real clicks: the dice stop with six systems marked; six Blight Crises
  sent on in turn, the struck system ringed each time, and the panel moving left for one in
  the east and back; a Crisis where an Imperial ship was destroyed and the hit left went to
  two players; Populist Demands and Blight Looms with their cards, and Blight Looms' six
  systems marked; the game going on after the last stop; the panel dragged, and staying
  where it was put through a step that would have moved it. No console errors.
- The heavy save was stepped through whole in the app: five Blight Crises, an Imperial ship
  destroyed while five players' ships beside it went untouched, a fresh Blight's three hits
  on two lone ships, Song of Freedom's city chosen on the board, and Populist Demands. That
  walk found a rule line saying each player took three hits where the rows said two. The line
  now says what was dealt, and another says where the hits left over went.
- The panel's frame (its title, the count, the line naming who sends the game on, the
  dragging and the side it is given) is not rendered by any test and was checked in the
  browser, as were the map's marks.
- The full suite passes, 1616 tests in 90 files, and the typecheck is clean.

## 18. The Guild cards in the campaign's printing

The campaign Court's ten Guild cards are dealt under the base ids their rules are written under
(section 11), and were drawn with the base deck's art: a campaign game's rail showed Guild cards
marked BC beside Vox cards marked CC. The campaign's own printing of the ten is in the court
folder, `cc01` to `cc10`, and a campaign game now draws it.

- **One map**, `GUILD_PRINTING` in `apps/web/src/campaign-art.ts`, from each base id to its
  campaign card. The ten were matched by reading the art, card by card. They are numbered in
  the order `CAMPAIGN_GUILDS` lists them.
- **`courtArt` takes the game.** It took a card id and, for the Imperial Council, which face was
  up. It now takes the game's state and reads both from it, so no reader can ask for a card's
  art without saying which game the card is in, and the compiler finds every reader that does.
- **Two dialogs built the path themselves**, the raid's and the Prelude's, and so would have
  gone on drawing the base printing. Both now ask `courtArt`.
- **The card at readable size** (`CardZoom`) takes the game in place of the Council's face,
  wherever it is opened from: the rail, the shelf, a player's secured cards, the raid and the
  Prelude.
- **The fate reader** asks for a fate's cards by their set. It is opened from the start screen,
  where there is no game to give.
- **The screen only.** The rules, the ids and the saves are as they were, and a base game draws
  what it drew.

**Checks.**

- Web tests: the map's keys are `CAMPAIGN_GUILDS` and its cards `cc01` to `cc10` in that order;
  each of the ten is drawn in the campaign's printing in a campaign game and the base one in a
  base game, and a Guild card the campaign does not deal has one printing in either; the court
  rail, rendered for a campaign game and for a base game, shows that game's printing of every
  card in its row; the Council's face is read from the game; the ten files are in the art
  folder and both of the deploy's trims leave them there; and the source is read for any
  reader building a Court card's path itself, which only `courtArt` may.
- In the browser, with real clicks, in a campaign game: the rail and the card opened from it;
  the Influence shelf and the card opened from its magnifier; a secured Guild card opened from
  a player's board; a Guild card in the Prelude and the card opened from it; and Mining
  Interest opened from its chip in the action tray, at a Build. Each showed the campaign's
  printing. A base game's rail and the card opened from it showed the base one. No console
  errors.
- No game reached a raid on a Guild card or a Vox card's steal in the time given to finding
  one. The raid dialog and the steal's modal were mounted in the running app over a campaign
  game with a question written by hand, and both drew the campaign's printing, as did the card
  opened from the raid.
- The full suite passes, 1621 tests in 90 files, and the typecheck is clean.

## 19. The third fate: the Magnate

The rules are Fate Set 3's own cards (the Fate card, both sides of the objective card and the
Merchant League), the rulebook's page on frozen resources (p27) and its order of the Crises
(p18). The fan site's FAQ has one ruling that reaches the card: a rival can force the card's
resources out by returning Favors, one Favor for each resource. What the cards leave open is a
reading, listed below.

**The Magnate as built** (Fate 3, Act I).

- **Setup.** Its player gains the Merchant League and nothing else.
- **The objective, Close Deals with Rivals.** The marker starts on 10 at any count of players,
  and moves only in a Summit's Negotiations, in two ways. Each can happen any number of times in
  one Summit.
  - **A deal.** 2 each time a rival gives the Magnate a Favor or a resource, except one the
    Magnate gave that rival earlier in the same Summit.
  - **An export to the Galactic Core.** 2 each time the Magnate, holding the floor, chooses to
    discard 3 resources from their slots. Resources on the Merchant League cannot be exported.
- **Merchant League** (Guild, Fuel, cannot be raided). When its holder declares an ambition,
  they may gain any 2 resources from the supply onto the card, each of any type the supply
  holds, and either can be declined. The card acts on every way a marker is placed, as Parade
  Fleets does (section 14). The resources on it are frozen: they cannot be spent, given or
  discarded, but they count toward their holder's ambitions. The one way off is Transfer Asset
  in a Summit, by a deal or forced at the price of one Favor each. The card's Crisis returns
  every resource on it to the supply.

**The Fate Crises.** The Event's Crises (section 17) now have a third part between the
Blight's and the Court's: each card with a Crisis held by a player, in turn order. The
Merchant League is the only such card so far. Its Crisis is a stop of its own, pressed on by
the player who rolled, and the dice's panel lists it with its holder.

**Where the card's resources are.** A pile of their own in the resource tracker, as the
Imperial Trust's are (section 13). Nothing in the base rules reaches a token outside a
faction's slots, so they are frozen with no rule to say so, and the `alsoHolds` hook counts
them toward their holder's ambitions. `afterDeclare` and `alsoHolds` (`laws.ts`) each now
combine two fates' cards.

**What the engine gained.** One card, `MERCHANT_LEAGUE` in `FATE_GUILD`, with a key cost of 0.
That list is read only to look a card up by its id, and no base deck or base game holds a fate
card, so the same-seed census was not run.

**On screen.**

- **The gain** is a dialog of resource tiles under the card's name, one tile for each type the
  supply holds, asked twice.
- **The card's resources** are drawn as small icons on the Merchant League's chip on its
  holder's board, and its tooltip lists them.
- **The Summit dialog** offers the Magnate an Export button on the floor. Choosing it lists a
  button for each resource held, three chosen one at a time, with a Back; nothing is discarded
  until the third. A gift off the Merchant League is named as one, in the deal and in the
  forcing.
- **The Fate Crisis stop** names the card and its holder and says when a fate's Crisis
  resolves, with the card's Crisis in this project's words.
- **The start screen, the reader and the Empire sheet** needed no change: they read the fate
  table.
- **Art.** The deploy's trim keeps Fate Set 3's Fate card, objective card and the Merchant
  League.

**Readings.**

- **Only the Negotiations advance the marker.** A gift forced in the Call to Order does not,
  since the card says "During Summit Negotiations". It still counts as given, for the exception.
- **"Except one you gave them"** is read by kind: a resource of the same type, or a Favor of the
  same faction. The Magnate gives a rival a Relic, and a Relic back from that rival advances
  nothing. The earlier gift is then used up, so a second Relic back advances 2.
- **The Magnate's own Favor handed back** is not a Favor given: it is a Favor returned, and it
  advances nothing.
- **The export is not an offer.** It needs no one's consent, the Magnate keeps the floor, and
  the count of players who passed in a row is left as it was. Which token of a type leaves is
  the one cheapest to raid, as everywhere else in a Summit (section 16).
- **Turn order for the Fate Crises** is the initiative order.
- **The Fate Crisis stops with nothing on the card.** The stop says the holder had no
  resources on it.

**Not built, or open.**

- **A raid on the Merchant League's resources.** Rivals can steal frozen resources (p27), but no
  raid reaches the card's pile, as none reaches the Imperial Trust's. (Right for a raid: the
  card prints no raid cost for them. Silver-Tongues and the Imperial Demand reach them since
  section 34.)
- **The card discarded by an outrage or Diplomatic Fiasco.** It is Fuel with no protection but
  from a raid. The resources on it are left in the pile with no holder: they count for nobody,
  and no rule frees them. (It is protected, so since section 33 only a Fuel outrage discards it.
  Since section 46 its resources go back to the supply with it.)
- **Acts II and III**, and what the objective earns or costs at the Intermission (section 13).

**Checks.**

- `packages/campaign/test/magnate.test.ts`, 39 tests: the setup at two to four players and
  beside the Steward and the Founder; the card through a real declaration, two resources, one,
  none, an empty supply and the refusals; its resources counted toward an ambition, beside the
  Imperial Trust for a First Regent; the Fate Crisis from the dice to its stop, with resources
  on the card and without; a gift from a rival, a Favor promised and one of a third faction,
  the exception and its use, the Magnate's own Favor, a gift forced in the Call to Order, and
  the stop at 0; the export, a second one, Back, and where it is refused; Transfer Asset off
  the card by a deal and forced for 1 Favor; and whole games at two to four players with a
  trading Magnate, in which the marker only falls and only in a Summit, every token is
  somewhere and every save replays.
- Other campaign tests: the dice's step carries the Fate Crises, and the tests that listed the
  fates built read three.
- Engine tests: the card's data, that no base game holds it, and that it cannot be raided.
- Web tests: the Magnate's sheet and board, the card's resources on the board, the gain on
  its surface and the export in the Summit dialog, the Fate Crisis stop and the dice that list
  it, the gift's phrase, the deploy's trim, and the surface sweep playing campaigns with a
  Magnate and a Steward.
- Four saves, `saves/campaigns/magnate-*.json`, each parked on its question: the gain, an
  export on the floor, a deal with resources on the card, and the Fate Crisis.
- In the browser, with real clicks, from those saves: two gains onto the card and its chip
  and tooltip after them; an export backed out of with nothing discarded, then three chosen
  and the marker from 10 to 8 with the floor still the Magnate's; a deal giving a Relic off
  the card for a Favor of a third player and a Relic back, which advanced 2 for the Favor and
  nothing for the Relic; and the dice, both Blight Crises, the Fate Crisis stop emptying the
  card, and the Court Crisis after it. No console errors.
- The full suite passes, 1677 tests in 91 files, and the typecheck is clean.

## 20. Keeper's Solidarity counts frozen resources

Keeper's Solidarity keeps a rival from stealing its holder's Guild card while the holder has a
resource of the card's suit. The raid read only the holder's slots. The official card library's
FAQ on the card says what you have is everything in your play area, resources on cards
included, frozen or not.

- **The raid now reads `alsoHolds`** for the holder, the hook the ambitions read (sections 13
  and 19). A Magnate with Fuel on the Merchant League keeps their Fuel Guild cards, and a First
  Regent with a Relic in the Imperial Trust keeps their Relic ones. The Trust's tokens are the
  First Regent's for this as they are for the ambitions.
- **A base game is untouched.** Its hooks are empty, so the count is the slots, as before.
  The same-seed census was not run.
- **Keeper's Trust is left as it was.** It reads the raider's resources, and the FAQ ruling is on
  Solidarity's own wording. Whether a raider's frozen resources stop them taking that type is
  open. (Settled by the card's own FAQ in section 48: they do.)

**Checks.**

- An engine test with a mode reporting a Relic outside the holder's slots: the Relic Guild card
  cannot be raided, and with none reported it can. A campaign test with the Magnate holding
  Gatekeepers and Keeper's Solidarity: a Fuel on the Merchant League shields the card, and a
  Relic there does not. Both fail with the change undone.

## 21. The fourth fate: the Advocate

The rules are Fate Set 4's own cards (the Fate card, both sides of the objective card, Guild
Investigators and Guild Overseers) and the rulebook's page on attached cards (p27) and its
Council (p14). The official card library has two rulings on Guild Overseers: its limit is on
Prelude actions and new actions only, and second place in an ambition worth 0 Power is still
second place. The fan site's FAQ rules that Recover cannot be taken with no card to attach to.
What the cards leave open is a reading, listed below.

**The Advocate as built** (Fate 4, Act I).

- **Setup.** Its player gains Guild Investigators and Guild Overseers.
- **The objective, Prove Yourself to the Overseers.** The marker starts on 18 at any count of
  players, and moves only while the Advocate holds Guild Overseers, in two ways.
  - **A Guild card's Prelude action that discards the card:** 3.
  - **Recover, Guild Investigators' action:** 2.
- **Guild Investigators** (Guild, Psionic). Recover, in place of a Move: attach the topmost
  Guild card of the Court discard pile to a card in the Court with no agents on it. It is
  offered only when there is a Guild card to take and a card to attach it to.
- **Guild Overseers** (Guild, Relic). Its holder may use the actions on Guild cards only while
  first or second for a declared ambition. That covers Guild Prelude actions, Lattice Spies'
  seize, and the alternatives a Guild card offers (Manufacture, Recover and the rest). A Guild
  card's other text is not limited. The card's When Secured is for Act II, and the setup card
  says not to resolve it now.
- **An attached card.** Whoever secures the card it is attached to takes it too, by an ordinary
  Secure, the Council's or a lore card's. When a Crisis or Guild Envoys Depart takes the card it
  is attached to out of the Court, the attached card slides down into its place, and the agents
  on that place stay.

**What the engine gained.**

- **Two cards,** `GUILD_INVESTIGATORS` and `GUILD_OVERSEERS` in `FATE_GUILD`, each with a key
  cost of 0.
- **A pile for an attached card** in each Court slot, `CourtPile.attached`, and `attachedTo` to
  read it. A mode registers the pile when it first attaches a card there. The base Secure takes
  an attached card with the card it secures.
- **Recover** among the fate cards' alternatives, offered on Move. The base rules refuse to
  resolve it, as they refuse the Bargain; the campaign answers it.
- **A hook, `mayUseGuildActions`,** read by the Guild Preludes, Lattice Spies' seize and the
  Guild cards' alternatives. With no answer, the base rule stands.
- **`wouldPlace` and `placesInDeclared`,** whether a faction would place first or second in an
  ambition, as the scoring places it.

No base game holds a fate card, registers an attached pile or answers the hook, so the
same-seed census was not run.

**On screen.**

- **Recover** is a chip for Guild Investigators in the action band, as every card's alternative
  is. Choosing it opens the Court shelf of the cards it can go to, with a Cancel.
- **The attached card** is drawn small on the card it is attached to, on the Court rail. The
  rail card's zoom lists it under "Attached", and the Secure shelf names it under the card.
- **The start screen, the reader and the Empire sheet** read the fate table. The Empire sheet
  says where the fate's cards are, an attached card included.
- **Art.** The deploy's trim keeps Fate Set 4's Fate card, objective card and both Guild cards.

**Readings.**

- **Only Guild cards are attached in Act I.** Recover is the one way a card is attached so far.
- **A Crisis or Envoys removal slides the attached card down and keeps the agents.** The
  rulebook's page on attached cards is specific; the Crisis's "return the agents" is general.
- **A card that slid down is not buried again** by the same Guild Envoys Depart.
- **The Council can be attached to,** Decided or not. It is a card in the Court.
- **"Places" are the scoring places.** A unique leader is first. Leaders tied all count as first,
  and nobody is second. A unique runner-up is second. A leader's traits that change the scoring
  are not read. At two players the second, absent rival counts.
- **The Prelude actions that discard their card** are every Guild card's but Relic Fence's, and
  Lattice Spies' seize. What counts is that the card went to the discard pile: Silver-Tongues and
  the Cartels keep their card when the rival's resource is gone, and advance nothing. The Guild cards a loyal Guild grants in the Prelude are not limited by
  Overseers; no such card is in the campaign's Court deck.
- **The marker moves only while the Advocate holds Overseers** at the moment of the action.
- **The objective is 18** at two, three and four players, the one number the card prints.

**Not built, or open.**

- **Guild Overseers' When Secured,** which is Act II's. Built for Act II from rules version 13
  (docs/27 section 11.7).
- **Acts II and III**, and what the objective earns or costs at the Intermission (section 13).

**Checks.**

- `packages/campaign/test/advocate.test.ts`, 34 tests: the setup at two to four players and
  beside the other three fates; Overseers closed and open by place, second place worth 0 Power,
  only its holder, and Recover closed with the rest; Recover offered at three players with four
  cards, a card with agents or one attached left out, the attach and its 2, the topmost Guild
  card past a Vox card, the Council Decided, Cancel, nothing to attach, no advance without
  Overseers and a refused slot; an attached card through an ordinary Secure, the Council's and a
  lore card's, a Crisis with the agents kept, a plain bury, Guild Envoys Depart at two players
  and a second Recover after a slide; the Prelude's 3, Lattice Spies' seize, the list of cards
  that discard themselves, a rival's Prelude, no advance without Overseers and the stop at 0;
  and whole games at two to four players with an Advocate, in which the marker only falls, by 3
  or 2 and only while Overseers is held, and every save replays.
- Engine tests: the cards' data, that no base game holds them or an attached pile, that they
  cannot be raided, Recover's slots and availability, the Secure that takes an attached card,
  the hook closing what it should and leaving lore alone, and the places.
- Web tests: the Advocate's sheet and where an attached card is, the Recover shelf over 30
  seeded campaigns, an attached card on the rail, and the surface sweep playing campaigns with an
  Advocate and a Founder.
- Three saves, `saves/campaigns/advocate-*.json`: a Recover on Move, a Guild Prelude, and a card
  with another attached, up to be secured.
- In the browser, with real clicks, from those saves: the Guild Investigators chip, Recover's
  shelf of three cards, Construction Union attached to Repair Drones and drawn on the rail and in
  its zoom, and the marker from 16 to 14; Silver Tongues' Prelude, the card gone and the marker
  from 18 to 15; and Lattice Spies secured with Shipping Interest attached, the shelf naming it,
  and both cards on the securer's board. No console errors.
- The full suite passes, 1748 tests in 92 files, and the typecheck is clean.

## 22. The fates on screen

A fate's objective marker is public: it stands on the Power track in front of everyone, and it
moves on other players' turns. The screen named each fate in a small chip on its player's board,
with the number the marker stands on, and said nothing there about what the fate is after or
what moves it. A marker that moved was a line in the log.

- **A band on each fate player's board** takes the chip's place, on a line of its own at the
  head of the board's cards, on the full board and the compact ones. It shows the fate, its
  objective and the progress made as "2/18" with a bar (0/18 at the start, 18/18 complete). What
  moves the marker, with the condition on all of it ("2 for each Recover", "while holding Guild
  Overseers"), is its hover text, to keep the band to a line and a bar. Clicking it opens the
  fate's reader, as the chip did.
- **What moves it** is a short summary in this project's words, `advances` and `when` in the
  campaign's `FATE` table; the objective card stays the rule. A test holds every fate to having
  both.
- **A banner over the top of the map** each time a marker moves: who, which fate, by how much,
  what for and the progress made, as the band counts it, for five seconds. It reads the line
  `advance` writes to the log, and only lines added since the last render, so an undo or a
  loaded save shows nothing.

**Tried and not kept.** A panel of the fates on the right rail, under the supply. At 1440 by 900
the ambition track, the chapter and the supply already fill the rail, and the panel started
below its fold.

**Checks.**

- Web tests: each fate's band on the full board and a compact one, with its objective and
  marker, and its lines and condition in the hover text; a completed objective; the log reader against the lines `advance` writes,
  and nothing read from a setup log. The board tests that read the chip now read the band.
- The banner is drawn by an effect, which a render without a browser does not run, so it was
  checked in the browser: a Recover from `advocate-recover.json` put "blue · Advocate −2 Recover
  14 to go" over the map (since reworded to "+2 Recover 4/18"), and it was gone five seconds later.
- In the browser at 1440 by 900 and 1280 by 800: the Advocate and Steward bands from
  `advocate-recover.json`, and the Steward and Founder on compact boards from
  `crises-heavy-fates.json`. With the lines moved to the hover text, the band is 33 pixels high
  at 1440 by 900, and the map is that much shorter than with no fate shown at all.
- The full suite passes, 1752 tests in 92 files, and the typecheck is clean.

## 23. The fifth fate: the Caretaker

The rules are Fate Set 5's own cards: the Fate card, both sides of the objective card, Golem
Beacon, Golem Hearth, Stone-Speakers, and the two laws it brings into play, Golems and Golem
Actions. The official FAQ rules that the Golem Hearth always has room, so its holder is always a
rival with room for a released Golem. What the cards leave open is a reading, listed below.

**The Caretaker as built** (Fate 5, Act I).

- **Setup.** Its player gains Golem Beacon, Golem Hearth and Stone-Speakers. The four Golems are
  shuffled, and one is placed Sleeping at the gate of each cluster without Imperial ships. The two
  laws are in force for every player.
- **The objective, Find the Golems.** The marker starts on 18 at any count of players. It moves
  in two ways.
  - **An ambition the Caretaker wins:** 2 for each Golem they have.
  - **A Golem spent in any player's Prelude:** 2, whether or not its action is taken.
- **Golem Beacon** (lore). Awaken, in place of an Influence: take every Golem standing at a gate
  the Caretaker controls onto the Golem Hearth, and flip them Awake if the Caretaker is winning a
  declared ambition. It is offered only while a Golem stands at such a gate.
- **Golem Hearth** (lore). It holds any number of Golems, and its holder may spend the Awake
  ones in the Prelude. A raider takes a Golem from it at 2 keys each. Its Crisis, among the Fate
  Crises, flips every Sleeping Golem that is off the map to Awake.
- **The Golems law.** Only the Caretaker takes Golems from the map. A Golem fills a resource
  slot and is discarded, arranged, raided and spent like a resource, but it is not a resource: no
  ambition counts it and no cost takes it. A Golem spent or discarded flips Sleeping and goes to a
  rival with room: onto the Golem Hearth if the rival holds it, or into an empty slot. The player
  who let it go chooses the rival when more than one has room; with one it goes there unasked.
  The Caretaker's own Golem, with no rival's slot empty, goes back to the Hearth. At the setup of
  Act II and of Act III every Golem wakes, whoever plays on as the Caretaker (docs/29 section 1.7).
- **The Golem Actions law.** In their Prelude a player may spend an Awake Golem, then may take
  its action.
  - **Warrior:** destroy every damaged ship in one system.
  - **Protector:** repair any ships, one at a time, until the player is done.
  - **Seeker:** a catapult move from one system.
  - **Harvester:** gain any resource.
- **Stone-Speakers** (Guild). When its holder declares an ambition, they may end their turn
  there. If they do, they take any Golems from rivals, then roll for the Crises: the Crises
  resolve if rolled, and Edicts rolled do nothing.

**What the engine gained.**

- **Three cards,** `GOLEM_BEACON` and `GOLEM_HEARTH` in `FATE_LORE`, and `STONE_SPEAKERS`
  (Material, key cost 0) in `FATE_GUILD`.
- **Awaken** among the fate cards' alternatives, offered on Influence. The base rules refuse to
  resolve it, as they refuse the Bargain and Recover; the campaign answers it.
- **Tokens that fill slots but are not resources.** `slotTokens` reads every token in a slot.
  `isResourceToken` keeps them out of the ambitions and the costs. When the base rules spend or
  discard one, it goes to its holder's released pile rather than a supply.
- **Four hooks,** each with no answer in a base game:
  - `altReady`: whether a fate card's alternative is open, read by Awaken.
  - `alsoRaidable`: tokens a raider may take beyond the slots, with their key cost. The Hearth's
    Golems.
  - `preludeExtras`: Prelude options a mode adds. Spending a Golem.
  - `interrupt`: asked at each step of `advance`, before the next one runs. The campaign places
    released Golems here, so a Golem discarded by any base rule is placed before play goes on.
- **`performPrelude`** goes into the Prelude when a mode offers something there, even with
  nothing in the slots.

No base game holds a fate card, keeps a released pile or answers the hooks, so the same-seed
census was not run.

**On screen.**

- **A Golem in a slot** is drawn in it, Awake with its own art and name, Sleeping as a Sleeping
  Golem that does not say which Golem it is. The arrange board and the raid window draw them the
  same way.
- **The Golem Hearth's Golems ride on its card.** The card's pill draws each Golem after the
  name, in its face, then the kit's Golem key art for their raid price; its hover text names
  them. The card's reader lists them under "Golems on the Hearth", each at a readable size with
  its name, or "None".
- **A ring round every Golem,** dark with a gold edge when Awake and a pale one when Sleeping.
  The art is a pale disc that sank into the parchment of the card pills; first drawn at 16 pixels
  after the card names with no ring, a Golem on the Hearth could hardly be seen.
- **On the map,** a Sleeping Golem stands at its gate.
- **Awaken** is offered beside Influence, as every card's alternative is.
- **Stone-Speakers** asks in a modal after each of its holder's declarations: "End your turn
  now" or "Carry on with your turn". Ending it, a second modal lists each rival's Golem by what the
  table can see ("Take red's Sleeping Golem", "Take white's Awake Seeker Golem"), one at a time,
  with "Take none" and then "Take no more". The dice then stop as an Event's do, saying the roll
  is Stone-Speakers', that Crises resolve and Edicts do not; an Edicts roll says nothing happens
  and the turn ends.
- **The Prelude** lists each Awake Golem its player may spend, as a card with the Golem's art,
  its name and a line on its action.
- **The Golem actions** use the gestures the base actions use. The Warrior rings the systems it
  may strike, the Protector the damaged ships (and names each ship's color in its hover text),
  and the Seeker lights the systems to launch from and then the destinations. Each has a hint
  with "Don't take its action". The Harvester's resources and the choice of rival are modals.
- **Beside that, Cancel gives the Golem back** until its action has done something, as it gives back
  a resource spent in the Prelude ([11](11-persistence.md)): the Golem, Awake, from wherever it
  went, and the Caretaker's advance. "Don't take its action" stays because it is a choice: the Golem
  is spent, and in Act I that alone advances the Caretaker.
- **The start screen, the reader and the fate band** read the fate table. The reader shows the
  two laws after the fate's cards.
- **Art.** The deploy's trim keeps Fate Set 5's Fate card, objective card, the three cards and
  the two laws.

**Readings.**

- **"Winning a declared ambition"** is first place in one, alone. At two players the ambition
  box's tokens count as a rival's holding, as they do in scoring (section 40).
- **"The Golems you have"** are those in your slots and on your Hearth.
- **The Hearth always has room** (the FAQ), so a rival holding it can always take a released
  Golem, which goes onto the Hearth rather than a slot. The Caretaker's own Golem, with no rival's
  slot empty, goes back onto the Hearth: the FAQ does not say, and the Hearth is where Golems
  wait.
- **The Warrior's destroyed ships** that are not Loyal are the spender's trophies, as in a
  battle. A regent cannot strike a system where the Imperial Truce protects any of them.
- **The Seeker's move launches from any system** the spender has ships in, starport or not.
  Launching is what the Golem gives. Imperial Officers' holder may also launch Imperial ships
  alone, from a system with Imperial ships and none of their own (section 44).
- **The Protector repairs one ship at a time,** back to the list each time, so "any ships of your
  choice" is as many as the player picks.
- **Awaken takes every Golem** the Caretaker controls, not a choice of them.
- **Stone-Speakers' Golems go onto the Golem Hearth,** each keeping its face. A holder without
  the Hearth takes them into their slots. With none open they make room, a Golem at a time, as they
  do at Golem Worship and a Summit (from rules version 62; before it they took none).
- **"Any Golems" is taken one at a time,** until the holder takes no more.
- **Stone-Speakers asks on every declaration,** Golems with rivals or not, since the roll alone
  may be worth ending the turn for. It asks only in its holder's own turn: a declaration in a
  rival's turn (Populist Demands secured through the Steward's Bargain) has no turn of theirs to end.
- **Stone-Speakers goes last** of what a declaration sets off. Parade Fleets and the Merchant
  League resolve first.
- **Stone-Speakers rolls both dice,** as an Event does. The card names "the event die", but a
  Court Crisis such as Blight Looms acts on the number die's cluster.

**Not built, or open.**

- **The Protector's flagship clause,** an Upgrade or Armor repaired with a Flagship. Flagships
  are not in the game. (Built since: [25](25-flagships.md) section 6.5.)
- **Acts II and III**, and what the objective earns or costs at the Intermission (section 13).

**Checks.**

- `packages/campaign/test/caretaker.test.ts`, 33 tests: the setup, the objective at two to four
  players, a Golem at each gate without Imperial ships and the shuffle, and no Golems without a
  Caretaker; Awaken offered only with a Golem at a controlled gate, Sleeping when not winning and
  Awake when first alone; the Hearth's Crisis, which wakes only Golems off the map and is a stop,
  and its raid at 2 keys each; the Prelude spend from a slot and from the Hearth, a Prelude with
  only a Golem in it, the 2 with the action declined, the choice of rival, a Golem onto the
  Caretaker's Hearth whether or not their slots are full, the Caretaker's own Golem back to the
  Hearth; each action, the Warrior's trophies and Loyal ships and the Truce, the Protector
  until done, and the Seeker without a starport; a Golem the base rules discard; and the
  ambition win at 2 a Golem, with nothing for no Golem or a rival's win. Stone-Speakers: asked of
  its holder only, carrying on with the turn, Golems taken one at a time onto the Hearth with
  their faces kept, the roll ending the turn, the roll with no Golem to take, and Crises resolved
  but Edicts not.
- Engine tests: the three cards' data, and the lists of fate cards.
- Web tests: a Sleeping Golem in a rival's slot names nothing, an Awake one names itself and
  wears the gold ring, the Golem Hearth card's pill carrying its Golems ringed by face and the
  Golem key art, and an empty Hearth's pill carrying nothing;
  each Golem ask and each Stone-Speakers ask has its surface; and the surface sweep plays 40 campaigns with a Caretaker and a
  Magnate. Few Golems wake in those games, which is why each ask is also checked alone.
- Four saves, `saves/campaigns/caretaker-*.json`: Awaken on offer, an Awake Golem to spend in
  a Prelude, the choice of rival for a released Golem, and Golems to take with Stone-Speakers. The replay test replays them.
- In the browser, with real clicks: Awaken from the Influence chip, a Golem onto the Hearth,
  Sleeping, and three on the map; the Harvester spent, given to blue, a Relic gained and the
  marker from 2/18 to 4/18, with blue's slot showing a Sleeping Golem; the Seeker from 1-Gate to
  6-Gate, with the Regent's escort asked after; the Warrior's one lit system and its damaged ship
  destroyed; the Protector's five ringed ships, one repaired, and "Done repairing". The
  Protector's rings first drew two ships of different colors in one system under one React key;
  that is fixed. No other console errors.
- In the browser, with real clicks, Stone-Speakers: the question after blue declared Keeper,
  "End your turn now", "Take white's Sleeping Golem" onto the Hearth, then straight to the dice,
  with nothing more to take; Crises rolled and the stop's Stone-Speakers text; the Hearth's
  Crisis woke the Golem taken, and the turn went to white. "Carry on with your turn" went back to
  blue's actions. No console errors.
- The full suite passes, 1797 tests in 94 files, and the typecheck is clean.

## 24. The sixth fate: the Partisan

The rules are Fate Set 6's own cards: the Fate card, both sides of the objective card, Informants
and Partisan Seizing. The rest of the set (the Resolution card and what it adds to the Court) is
the Intermission's, which is not built. The official FAQ rules on four points, marked below. What
the cards and the FAQ leave open is a reading, listed below.

**The Partisan as built** (Fate 6, Act I).

- **Setup.** Its player gains Informants and Partisan Seizing.
- **The objective, Sow Division in the Reach.** The marker starts on 12, 11 or 10 for two, three
  or four players. It moves in two ways.
  - **Getting the initiative marker:** 1, each time it comes to the Partisan from another
    player. Keeping it through a round's end is not getting it (the FAQ).
  - **Appeal to Your Supporters, an ambition the Partisan wins:** 2, unless they have Outrage for
    the resource it counts. Weapon Outrage blocks Warlord (the card), and no Outrage blocks Tyrant
    (the FAQ).
- **Informants** (Guild, Psionic). Spy, in place of an Influence, once a turn: give a rival the
  action card of highest number in your hand, then they give you theirs. It can be the same card.
  A tie is the giver's choice (the FAQ). With only Event cards in hand there is nothing to give,
  so Spy is not offered (the FAQ).
- **Partisan Seizing** (ability). The Partisan cannot seize the initiative by discarding a second
  card. Instead they may seize when they play a card by Provoking Outrage with a resource type they
  are not yet Outraged at: that type's resources and Guild cards are discarded, as for any
  Outrage. Other ways to seize, a 7 that surpasses, Lattice Spies and Song of Freedom, are
  unchanged.

**What the engine gained.**

- **Informants,** `INFORMANTS` (Psionic, key cost 0) in `FATE_GUILD`, and **Spy** among the fate
  cards' alternatives, offered on Influence when the mode's `altReady` says so. The base rules
  refuse to resolve it, as they refuse Awaken; the campaign answers it.

The campaign's rules sit ahead of the base rules' seize check, round end and pass, as they do for
other steps; with no Partisan at the table each goes on exactly as before. The existing campaign
saves rebuild byte for byte.

**On screen.**

- **Spy** is offered under "Instead" in the Influence window. A modal then lists "Give red your
  Construction-6" for each rival (and each card of a tie). Where the rival holds a tie for highest,
  a modal asks them which to give back. Both modals name hand cards, so a watcher or another seat
  is shown neither (`PRIVATE_ASKS` in `surfaces.ts`). The log says only that a card changed hands.
- **The seize** asks in the hint bar under the map, as the base seize does, with a button for each
  type the Partisan may provoke and "Do not seize". With five types the bar may wrap to a second
  line rather than run off a narrow map.
- **The fate band and reader** read the fate table. The reader shows Partisan Seizing after
  Informants as "the Partisan's own ability", from `abilities`, a new field of the fate table for
  cards a fate holds that are not Court cards.
- **Art.** The deploy's trim keeps Fate Set 6's Fate card, objective card, Informants and Partisan
  Seizing.

**Readings.**

- **Getting the initiative** is the marker coming to the Partisan from another player: at a
  round's end, by a seize or the highest card of the lead suit, or by the holder passing it on.
  It is counted when the marker moves, not at the seize. A seize earns nothing more than the
  marker it brings. A pass with no other player holding cards moves nothing, so earns nothing
  (the ArcsFates site).
  *Corrected since (issue #242):* a pass skips a Partisan with no cards in hand, so it earns
  nothing. It used to stop there and count. A game still in Act I has its marker put right at its
  next lead or pass (docs/11 section 7).
- **Tycoon counts Material and Fuel,** so Outrage for either blocks its advance. Keeper is blocked
  by Relic Outrage, Empath by Psionic.
- **Partisan Seizing may provoke any type not yet Outraged,** held or not: the card asks only that
  the type is not Outraged. Provoking one with none held costs the Guild cards of that suit, and
  that resource's Prelude action from then on.
- **Partisan Seizing is the fate's,** not a Court card: nothing can take it, and its "Scrap this"
  clause belongs to the Intermission.
- **Spy's cards are named only to the two players.** Hands are hidden, so the log does not name
  what was given.

**Not built, or open.**

- **The Resolution card** (Intermission): the Loyal cards, Galactic Bards, the Unions and the
  Outrage Spreads added to or scrapped from the Court, and Partisan Seizing scrapped on a failure.
- **Outrage's agent.** Provoking Outrage places an agent on the matching slot. The engine has
  never spent an agent on Outrage, in the base game or here; that is unchanged. *Built since
  (2026-12-07, Act I readiness):* the agent goes from the supply to the slot, and back when the
  Outrage is cleared (docs/09). A Partisan who seizes often has that many fewer agents to
  influence with, and Diplomatic Fiasco counts the smaller supply.
- **Acts II and III.**

**Checks.**

- `packages/campaign/test/partisan.test.ts`, 18 tests: the setup and the objective at two to four
  players; the seize by Provoking Outrage offered for each type not Outraged and no discard, a
  rival's discard seize unchanged, a seize with an empty hand, none once seized, the Outrage and its
  Guild cards (Informants is Psionic), and a type held none of; Spy once a turn and only with a
  numbered card, the trade, the same card back, a tie broken by each giver, and Event cards never
  given; the ambition advance and each Outrage that blocks it, Tycoon by either, Tyrant by none;
  the initiative at a round's end, kept not counting, and by a pass; and 18 whole games at two to
  four players in which the Partisan is never offered a discard seize, the marker only falls, and
  every game replays.
- Engine tests: Informants' data and Spy among the fate alternatives.
- Web tests: each new ask has its surface, the Spy asks are withheld from other seats, and the
  surface sweep plays 40 campaigns with a Partisan and a Steward.
- Three saves, `saves/campaigns/partisan-*.json`: Spy on offer, a rival choosing which of three
  tied cards to give back, and a seize by Provoking Outrage on offer. The replay test replays them.
- In the browser, with real clicks: Spy from the Influence window, Construction-6 given to white,
  white's choice of three tied 6s and Aggression-6 back, the log naming no card, and Spy not
  offered again that turn; the seize hint with five types and "Do not seize" on two lines, Weapon
  Outrage provoked and the seize made, then the Prelude; the reader's Partisan Seizing card. No
  console errors.
- The full suite passes, 1822 tests in 95 files, and the typecheck is clean.

## 25. The seventh fate: the Admiral

The rules are Fate Set 7's own cards: the Fate card, both sides of the objective card, Imperial
Officers and Use Imperial Foundries. The rest of the set (the Resolution card and what it adds to
the Court) is the Intermission's, which is not built. The official FAQ rules on two points, marked
below. Where the cards and the FAQ leave a point open, the reference implementation's reading is
followed and named.

It was built in two parts: first the Presence Law and the Movement Law's ship limit, then
Imperial ships moved with no Loyal ship alongside.

**The Admiral as built** (Fate 7, Act I).

- **Setup.** Its player gains Imperial Officers, Use Imperial Foundries is added to the rules
  booklet, and the Admiral takes the First Regent tile unless the Steward is in play. The Steward
  may set up after the Admiral, so the tile goes by the fates in play, not by who holds it yet.
- **The objective.** The marker starts on 13 at two, three and four players, the one number the
  card prints. It moves only while the Admiral is a regent, in two ways.
  - **Prove Yourself as a New Admiral:** 1 for each Imperial ship anyone places on the map while
    the Admiral is winning an ambition. The Policy of Escalation's two ships and Use Imperial
    Foundries' replacements are the placements in Act I.
  - **Demonstrate the Navy's Might:** 1 for each Trophy the Admiral takes in a battle they attack
    with Imperial ships in the fleet. The agents taken by Ransacking the Court after a city
    destroyed in that battle count (the FAQ).
- **Imperial Officers** (Guild, Weapon, key cost X: cannot be raided). Its holder ignores the
  Presence Law. On their turn they control every system the Empire controls, battle with the
  Imperial ships in any system, repair a damaged Imperial ship anywhere, and build a city or
  starport at any Imperial ship (built 2026-12-07, section 8), with no Loyal piece of theirs there.
  They also ignore the Movement Law's limit of one Imperial ship for each Loyal ship:
  a fleet of theirs may bring every Imperial ship where it starts. And they move Imperial ships
  with no Loyal ship at all, from any system: a catapult run when they launch from a starport they
  may use, as a fleet's is. Where their own ships stand too, "Only Imperial ships" is an answer to
  how many go, on the first leg of a move and on each later leg of a run whose Imperial ships came
  along: the run is then the Imperial ships' alone. "Bury this if you are an Outlaw": the card goes
  to the bottom of the Court deck whenever an outlaw holds it.
- **Use Imperial Foundries** (edict 55). It resolves after Govern the Imperial Reach (edict 03),
  by whoever has Imperial Officers, First Regent or not. For each of their starports, they may
  replace one of their ships in its system with an Imperial ship from the Empire's reserve. With
  nobody holding the card, nothing happens.

**What the engine gained.**

- **Imperial Officers,** `IMPERIAL_OFFICERS` (Weapon, key cost 0) in `FATE_GUILD`. It has no action
  of its own: what it lifts are the campaign's laws, so the base rules need no telling.
- **`RuleHooks.moveExtras`,** moves a mode adds to a Move beside the mover's fleets, as
  `preludeExtras` adds Prelude actions. With them on offer, a Move can be taken with no fleet of
  one's own. The campaign offers Imperial ships moved alone.
- **`offerMoveMore`,** the catapult's "where next?" question, is exported, so a run a mode
  launches carries on by the base rules' own legs.

The campaign's rules sit ahead of the base rules' battle roll, hit and ransack, as they do for
other steps; with no Admiral at the table each goes on exactly as before. The existing campaign
saves rebuild byte for byte.

**On screen.**

- **Use Imperial Foundries** asks in a modal, one starport at a time: "Replace a fresh ship in
  … with an Imperial ship", the same for a damaged ship where there is one, and "Keep your ships
  in …".
- **Imperial ships** with Officers' holder: a move offers every Imperial ship where the fleet
  starts, and the battle window offers any system with Imperial ships and a piece the holder may
  battle, with or without ships of their own there.
- **Imperial ships moved alone.** The map rings a system with Imperial ships and none of the
  holder's as a move's origin. Where the holder has ships, their fleet's picker has an "Only
  Imperial ships" button in the hint bar. Either way the next picker counts Imperial ships, and a
  catapult leg of Imperial ships is drawn with the Empire's ships. The escort's hint is now the
  rules' own question, which says whether the one-for-each limit applies.
- **The fate band and reader** read the fate table. The reader shows Use Imperial Foundries after
  Imperial Officers as "an edict in the rules booklet", from `edicts`, a new field of the fate
  table for edicts a fate adds.
- **Art.** The deploy's trim keeps Fate Set 7's Fate card, objective card, Imperial Officers and
  Use Imperial Foundries.

**Readings.**

- **Winning an ambition** is being first, not tied, in a declared one. Nobody is winning an
  undeclared ambition (the FAQ). It is read when the ship is placed.
- **Attacking with Imperial ships** is read as the dice are rolled: the Admiral, a regent, attacks
  with Imperial ships in the fleet. Every Trophy of that battle counts, after a self-hit has
  destroyed those ships too ("the Imperial ship can be destroyed", the card). Galactic Rifles is not
  a battle and counts nothing. *Built since (Act I readiness):* a regent that chose to attack
  alone has no Imperial ship in the fleet, and the battle does not count (section 42).
- **"On your turn"** bounds Imperial Officers' Presence half, as the Presence Law itself is "during
  their turn". The ship limit is lifted for any move of the holder's, which is always on their
  turn.
- **The Movement Law's gate rules still bind the holder:** a fleet with Imperial ships is stopped
  at a gate an outlaw controls. Only the ship limit is lifted (a choice made for this slice).
  Imperial ships moved alone are bound the same way: an outlaw's gate or Blight ends their run, and
  the Empire's or a rival regent's gate does not.
- **Imperial ships moved alone launch a catapult** from a starport the holder may use, their own or
  a Free one in a system they control, as a fleet does in the campaign (the reference
  implementation's reading). Fresh ships go first, as the base rules order a fleet.
- **Gate Ports takes no toll** from Imperial ships moved alone. The reference implementation takes
  it only when the mover's own ships move.
- **"Loyal" on Use Imperial Foundries is the resolver's own:** their starports and their ships. The
  base game's Loyal is a player's own pieces, and an Imperial ship is not Loyal (the FAQ on
  Sprinter Drives). The reference implementation reads it the same way.
- **The Imperial ship takes the replaced ship's place as it stood:** damaged for a damaged ship,
  fresh for a fresh one, as the reference implementation has it. Where both stand at a starport,
  the holder chooses which to replace.
- **A system with two of the holder's starports** is offered twice, once for each.
- **Imperial Officers keeps its powers in any regent's hands.** The card lifts the laws for whoever
  holds it, Admiral or not; only the objective is the Admiral's.

**Not built, or open.**

- **The Resolution card** (Intermission): Rogue Admirals on a success; Court Enforcers and Imperial
  Defectors to the Court and Use Imperial Foundries removed on a failure.
- **Command Chaos** and the other Act II cards that read Imperial Officers.
- **Acts II and III.**

**Checks.**

- `packages/campaign/test/admiral.test.ts`, 30 tests: the setup, the objective at two to four
  players, and the First Regent tile with the Steward seated before or after; Imperial Officers'
  control, battle fleet and repair on the holder's turn and not off it, the escort with no limit
  against one for each Loyal ship, the burial when its holder leaves the Empire or an outlaw holds
  it, and its powers in another regent's hands; winning an ambition, the Escalation advance while
  winning and none while not or as an outlaw; the Foundries' choices, a damaged ship replaced by a
  damaged Imperial ship and a fresh by a fresh, the advance while winning, nobody holding the card,
  the order after Govern, and no Foundries without the Admiral; a Trophy attacking with Imperial
  ships, and none without them, as an outlaw, or by Galactic Rifles; the attack read from the fleet
  at the roll; Imperial ships moved alone, offered to the holder and nobody else, fresh first, from
  a fleet's question where the holder has ships, with a Move open to a holder with no ships of
  their own, a run from the holder's starport that carries on and leaves ships behind, and an
  outlaw's gate ending it where a rival regent's does not; and 18 whole games at two to four
  players in which the marker only falls, only while the Admiral is a regent, no outlaw holds
  Officers, Imperial ships are moved alone and run on along the gates, and every game replays.
- Engine tests: Imperial Officers' data, and no alternative action of its own.
- Web tests: the Foundries ask and both asks of Imperial ships moved alone have their surfaces,
  and the surface sweep plays 40 campaigns with an
  Admiral and a Partisan.
- Two saves, replayed by the replay test: `saves/campaigns/admiral-foundry.json`, the Admiral
  resolving Use Imperial Foundries with ships to replace, and `admiral-alone.json`, the Admiral at
  a Move with Imperial ships to move alone, a catapult run among them.
- In the browser, with real clicks, from that save: the Foundries modal with a fresh ship, a
  damaged ship and "Keep your ships"; the damaged ship replaced by a damaged Imperial ship, and the
  log line; the fate band's Admiral and Imperial Officers; the reader's Use Imperial Foundries card
  as an edict in the rules booklet. From `admiral-alone.json`: Imperial ships moved alone from the
  Admiral's starport into a gate, the run carried on with one ship left behind, and the log lines;
  "Only Imperial ships" from a system with the Admiral's own ship, which stayed behind. No console
  errors.
- The full suite passes, 1859 tests in 96 files, and the typecheck is clean.

## 26. Resolve Fate: the Resolution cards

The rules are the campaign rulebook's Intermission (p28) and its page on objectives (p8), and the
first Resolution card of each of the seven Fate Sets that are built, read from the repo's own art
(`fNN-04` for most; `f02-03`, `f03-03` and `f05-07`). The second Resolution card in each set is
Act II's. The official errata touch one Act I Resolution card, the Founder's, and only its pointer
to the Founder's next Resolution card, which is Act II's.

The Intermission comes after Acts I and II. Its first step, Resolve Fate, is the one built: each
player resolves the Resolution card in their Fate Set for the act, by whether they completed or
failed their objective, and a player who failed loses Power equal to the space their objective
marker stands on, below 0 if need be. This replaces the "Intermission, not built" items in sections 13 and 17 to 25
as far as the Resolution card goes.

**As built.**

- **When the third chapter has been scored,** and the objectives that read the map at a chapter's
  end have read it, each fate player resolves their card in turn order. A marker on 0 is a
  completed objective, any other space a failed one. A player with no fate has no card.
- **A failure's Power is taken,** below 0 if need be, and the game names the power leader after it, so a
  player who led into the Intermission can finish behind one who completed their objective.
- **The card's other steps are worked out from the table and kept,** in
  `CampaignState.resolutions`, and logged one line a step ("blue's Resolution: …"). They add
  cards to the Court deck, scrap them, set them aside, change the rules booklet and hand cards to
  the player, all for Act II, which is not built. So nothing on the table changes but the Power,
  and the cards the steps name are named only.
- **Steps that read the table** read it as the act ends:
  - **Magnate, completed:** Mining Interest and Shipping Interest come back to the Court deck only
    from the Court discard pile; the step is left out when neither is there.
  - **Advocate, failed:** a Liaison card is added for each suit of which the Advocate holds more
    Guild cards than each rival, and the rest are scrapped. Guild Overseers is not counted: the
    card's step 1 has already put it in the Court deck (section 40).
  - **Caretaker:** the Golems on the map go onto the Golem Hearth on a success and are scrapped on a
    failure. On a failure, an Unstable card is added for each Golem still in play, off the map,
    and the rest are scrapped. On a success, the lore cards added are counted, 1 per player.
  - **Partisan, failed:** the Outrage cleared is named.

**On screen.** The Game Over screen gives each fate player's outcome, "objective complete",
"failed by 9: −9 power", beside a Power total that already counts it and can be below 0, and
their Resolution card's
steps beneath: open for the winner, folded for the others.

**Readings.**

- **Power can go below 0** (decided by the project owner on 2026-12-06, Act I readiness item 7).
  A failure costs the whole of the marker's space: the rulebook's worked example (p28) takes a
  player from 2 Power to −3. The same holds for the Power the Imperial Trust costs (section 14)
  and for a steal from it at the Council. Until then Power stopped at 0 and a failure cost the
  marker's space or the player's Power, whichever was less. The Intermission halves only Power
  above 1, so a player below 0 keeps what they have.
- **The order is turn order.** Each step reads only its own player's cards and the table as the act
  ended, so the order changes nothing but the log.
- **"Your Guild Overseers" and "your Stone-Speakers"** are the Fate Set's own cards, added
  wherever they are (confirmed by the project owner). The reference implementation adds them only
  from the player's hand, and adds the Steward's Dealmakers only from the Steward's; the cards say
  only to add them.
- **"Set aside"** is this project's word for the Founder's and the Magnate's "place behind the next
  Resolution card": the cards wait for Act II's Resolution card.
- **The Caretaker's lore cards** are counted, not drawn. The draw is random and reads the lore deck
  as Act II will build it.
- **Golems still in play** are those not on the map once the map's are scrapped: in a player's
  slots or on the Golem Hearth.

**Not built, or open.**

- **The rest of the Intermission:** clear the Court, the pieces, damage and initiative steps, and
  choosing new fates. (Built since, except choosing new fates: section 32.)
- **What the steps do:** the Court cards, the law and the lore they name, and the Resolution
  cards' changes to the Court deck. They are Act II's.
- **Acts II and III.**

The eighth fate's card, the Believer's, came after, with its first part (section 27).

**Checks.**

- `packages/campaign/test/resolution.test.ts`, 8 tests: a failure's Power taken, stopping at 0,
  and the leader named after it; no card for a player with no fate; nothing resolved
  before the last chapter; each fate's card completed and failed; the Magnate's Interests only from
  the discard pile; the Advocate's Liaisons by suit, a tie not counting; the Caretaker's Golems on
  and off the map; the Partisan's Outrage.
- The Steward's and the Founder's act-end tests now expect the failure's line and its Power.
- A save, replayed by the replay test: `saves/campaigns/act-end.json`, a four-fate game on its last
  question, where every choice ends Act I. Red, the Steward, leads with 10 Power and fails by 9;
  yellow, the Magnate, completes their objective and finishes first with 3. Blue and white fail by
  more than they have and end on 0.
- In the browser, with a real click, from that save: Cancel ended the act; the Game Over screen
  showed yellow first with the Magnate's card open; red failed by 9 and lost 9, blue failed by 18
  and lost the 5 they had, and white, on 0, had "no power to lose"; blue's folded card opened to
  the Advocate's steps, the Relic Liaisons among them. (Since Power can go below 0, blue and white
  both end that act on −13, and the screen says so. Since section 40, Guild Overseers does not
  count, so blue holds the most of no suit and scraps all five Liaisons.)
  No console errors.
- The full suite passes, 1869 tests in 97 files, and the typecheck is clean.

## 27. The eighth fate: the Believer, part one

The rules are Fate Set 8's own cards, read from the repo's art: both sides of the objective card,
Faithful Disciples, Spreading the Faith, the nine Faithful action cards, the two laws Faithful
Cards and Pluralistic Faith, and the Act I Resolution card. The campaign rulebook says nothing of
the Believer. The official errata rule on Teach, marked below.

It is built in two parts. This first part puts Faithful cards in play: the setup, the stack,
Teach, a Faithful card secured into a hand, and the two laws that let it be played. The second
part is the objective's advance, Faithful Disciples' extra action pip, and whole games with the
Believer. The Resolution card is in this part, because the Intermission resolves every fate's.

**The Believer as built so far** (Fate 8, Act I).

- **Setup.** Its player gains Faithful Disciples and Spreading the Faith. The nine Faithful cards
  are stacked with the 1 at the bottom and the 9 on top, and the two laws come into force. They
  stay whatever fate the player takes next: with the errata, no card of Acts I and II scraps them.
  Before rules version 31 Pluralistic Faith went with the Believer. The objective marker starts on
  10, 9 or 8 for two, three or four players.
- **The objective,** Spread the Good Word: each ambition won advances 1 for each action pip on the
  top card of the stack, or 10 once it is empty. Built in part two (section 28).
- **Faithful Disciples** (Guild, Relic, key cost X: cannot be raided): one more action pip for a
  Faithful card played while declaring an ambition you are winning. Built in part two (section 28).
- **Spreading the Faith** (ability), Teach in place of an Influence: attach the top card of the
  stack to a Guild card in the Court whose suit matches a planet with one of the Believer's cities.
  If it attached, scrap the bottom card of the action discard pile that is not an Event card.
- **Faithful Cards** (law). Faithful cards are a suit of their own, played on their Zeal side
  (Move, Influence, Battle or Tax) or their Wisdom side (Build, Repair or Secure). Only a Faithful
  card on the same side surpasses one; a card may pivot onto either side. A Faithful 7 surpassing
  does not seize the initiative. Securing one from the Court draws it into your hand.
- **Pluralistic Faith** (law): a Faithful card led may declare any ambition, as a 7 may.
- **The Resolution card** (section 26): The Young Light and Plot to Kidnap on a success, The
  Prodigal One and Secret Order on a failure, and the Faithful cards left in the stack to the Court
  deck either way, named one by one.

**What the engine gained.**

- **Two-sided cards.** `ActionCard.suit` may be `Faithful`, and the play suits gain `Zeal` and
  `Wisdom`. `sidesOf(id)` lists the suits a card can be played as: its own, or both Faithful sides.
  Lead, surpass, pivot and the round's winner read it. A pivot records the side it was played on.
- **`FAITHFUL_CARDS`,** the nine (`Faithful-1` to `Faithful-9`). They are in no deck: a mode puts
  them in play.
- **Action cards in the Court.** A court card may be of kind `action`. Securing one, from a slot or
  attached, draws it into the securer's hand (`drawCourtCard`), and from then on it is an action
  card like any other. No base card is one.
- **`RuleHooks.declaresAny`,** a card a mode lets declare any ambition. Galactic Bards reads it
  too.
- **A fate's ability can grant an alternative action** (`source: 'fate'`). Whether its holder has
  it is the mode's to say, through `altReady`. Teach is the first.
- **Faithful Disciples** in `FATE_GUILD`, and `SPREADING_THE_FAITH`.

**The campaign's side.**

- The stack is a pile of its own in the Court cards' tracker, not a Court card.
- The action deck the campaign names (`actionDeck`) now adds the Faithful cards that have left the
  Court for a hand and leaves out the scrapped cards. A chapter's shuffle reads it, so a Faithful
  card held, played or discarded goes back with the rest, and a scrapped one never does.
- The secures the campaign resolves itself (the Council and lore in the Court) draw an attached
  Faithful card into the hand too.

**On screen.**

- **Teach** joins the Influence menu under "Instead", and asks on the court shelf, as Recover does,
  naming the Faithful card it attaches. The court rail and the enlarged card show it attached.
- **The hand** gives a Faithful card one button a side: "Lead as Zeal", "Lead as Wisdom", and the
  same for a pivot. Faithful cards sort after the four deck suits.
- **The play rail** turns a Faithful card so the side it was played on reads upright. The rail lays
  each card a quarter turn anticlockwise, which leaves Wisdom upright, so a Zeal play is turned over.
- **The fate band** names the stack on hover, and **the reader** shows its top card as "Faithful
  stack", with Spreading the Faith as the Believer's own ability and the two laws.
- **Art.** The Faithful cards are drawn from the Fate Set (`f08-04` is the 9, `f08-12` the 1). The
  deploy's trim keeps the Fate card and `f08-01` to `f08-14`.

**Readings.**

- **Teach attaches first and scraps only if it attached** (the official errata). A Court card
  takes one attached card, so a Guild card with one already is no target.
- **"A planet with your Loyal city"** is a planet with one of the Believer's own cities on it.
- **A scrapped card leaves the game:** the action deck is built without it from then on.
- **The stack's Faithful cards are not Court cards** until Teach attaches them. A Faithful card that
  slides down into a slot, when the card it was attached to leaves, is secured like any card there,
  and drawn into the securer's hand.
- **A Faithful card in a hand** is an action card for every rule: Informants' Spy may give it, a
  seize may discard it, and a hand's highest card may be one.

**Not built, or open.**

- **The objective's advance**, **Faithful Disciples' extra pip** and **whole games with the
  Believer:** part two, section 28.
- **Acts II and III,** where the Resolution card's cards are played.

**Checks.**

- `packages/campaign/test/believer.test.ts`, 16 tests: the fate table, the setup, the stack's
  order, the objective at two to four players, and no stack without the Believer; Teach offered
  only with a card in the stack and a target, not to a rival, not onto a Guild card of a suit with
  none of the Believer's cities or with a card attached; the attach, then the bottom non-Event card
  scrapped, and nothing scrapped from a discard of Event cards; securing the card draws the
  Faithful card into the hand; a drawn Faithful card shuffled in at the next chapter and a scrapped
  card left out, and a played one dealt again; a Faithful card led on either side, declaring any
  ambition, surpassed only on its own side and pivoting onto either, and a Faithful 7 not seizing;
  the Resolution card with all nine, one and none left in the stack.
- Engine tests: Faithful Disciples' data, and Teach joining Influence from a fate's ability.
- Web tests: the art the deploy keeps; Teach on the court shelf over 10 games; the surface sweep
  plays 40 campaigns with a Believer and an Advocate; the play buttons and the rail's turn.
- Two saves, replayed by the replay test: `saves/campaigns/believer-teach.json`, blue at an
  Influence with Teach on offer, and `believer-lead.json`, red holding Faithful 9 secured from the
  Court, at a lead.
- In the browser, with real clicks, from those saves: Teach from the Influence shelf, the two
  Material Guild cards offered, Faithful 9 attached to Mining Interest and drawn on the rail and the
  enlarged card, and the log's attach and scrap lines; the fate band's "8 Faithful cards in the
  stack, Faithful 8 on top" and the reader's stack face; "Lead as Zeal" and "Lead as Wisdom" on
  the card, and the Wisdom lead logged with its Build, Repair and Secure pips. The rail's turn was
  checked from saves one play on, as Zeal and as Wisdom. No console errors.
- The full suite passes, 1895 tests in 99 files, and the typecheck is clean.

## 28. The eighth fate: the Believer, part two

The rest of the Believer: what moves its objective, and Faithful Disciples' extra action pip. Both
are read from the cards, as in part one, and checked against the reference implementation.

**What was built.**

- **The objective,** Spread the Good Word. Each ambition the Believer wins advances it the action
  pips on the top card of the Faithful stack, as the stack is when the chapter is scored, or 10
  once the stack is empty. With the 9 on top that is 1, and it grows as Teach takes cards: the 1
  is worth 4. The log names the card: "advanced their objective 1 for winning Tycoon with Faithful
  9 on top of the Faithful stack". Two wins in one chapter read the same top card.
- **Faithful Disciples.** When its holder declares an ambition off a face-up Faithful card, and
  once the marker is placed they are first in that ambition and not tied, the card's actions gain
  one pip. The log says "gained one more action pip with Faithful Disciples", and the prelude's
  "Begin actions" button counts it.

**How.**

- `believerAdvance` in `believer.ts`, called from `advanceForWins` with the other fates that move
  on a win.
- `disciplesOnDeclare`, on the `afterDeclare` hook the other declaration effects use. It wraps the
  continuation that carries the card's pips in a `campaign/disciples` step, which logs the line and
  passes the continuation on with one more pip. The hook's other effects (Stone-Speakers, the
  Leagues, Parade) come before it, so the extra pip is on the card's own actions.

**Readings.**

- **"Winning"** is read as the declaration is made, the marker included: first in that ambition,
  untied, by the same count the chapter's scoring uses. No count is no lead.
- **"A Faithful card played"** is the holder's latest play this round, face up. A copy is face down
  and plays no suit, so it does not count.
- **Any declaration that goes on to the card's actions counts:** off a lead, with Galactic Bards
  after a surpass, or by Tycoon's Ambition. The reference implementation gives the pip only on a
  declaration off the led card. The card does not say "led", so this follows the card. A
  declaration with no pips to give, such as Populist Demands', gains nothing.
- **The stack is read when the chapter is scored,** not when the ambition was declared. The
  objective card says "for each ambition you win", and an ambition is won at scoring.

**Not built, or open.**

- **Acts II and III,** where the Resolution card's cards are played.

**The stack on the board** (added 2026-12-23). The project owner found the fate reader too hidden a
place for a stack that matters this much, so it is under the played cards for every player:

- **What it shows:** the top card, how many are left, and what an ambition the Believer wins is
  worth now, in the Believer's color. Emptied, it stays and says a win is worth 10.
- **When:** from the Believer's setup until their Resolution card. In Act II a kept Believer's
  Doctrine has the same place (docs/29 section 7), so the two never meet.
- **A click** reads every card left with what a win is worth with it on top, and the two laws
  Faithful cards are played by.
- **On a short window** the slot gives way before the played cards are cut off, down to the top band
  of its card, which has the number and the pips. Where the played cards lie flat under the map, it
  ends their row.

It is `FaithfulStack.tsx`, fed by `faithfulDisplay` in `fates.ts`. The reader and the fate band's
hover still say what they did.

**Checks.**

- `packages/campaign/test/believer.test.ts`, now 24 tests. Eight are new:
  - The objective: 1 for a win with the 9 on top, 3 with the 4 on top, three wins read once
    each, a rival's win advancing nothing, and 10 with the stack empty.
  - Faithful Disciples: one more pip for a Faithful card led as Wisdom or Zeal into Keeper, which
    its holder leads through the card's own Relic. No pip when behind or tied, for a deck card, or
    without the card. A Bards declaration after a surpass counts; one after a copy, or with no pips
    to give, does not.
  - Whole games: 60 at two to four players. The marker only falls and never below 0, every game
    reaches its end and replays, and Teach, the objective's advance and the extra pip all occur.
    The extra pip is rare in random play, once in these 60, so the directed tests are its real
    cover.
- A third save, replayed by the replay test: `saves/campaigns/believer-disciples.json`, blue, the
  Believer, having led a Faithful card, where declaring Keeper gains the extra pip. The builder now
  has blue influence and secure the cards it taught, and keep its Faithful cards to lead, which
  also moved `believer-lead.json` to blue.
- In the browser, with a real click, from that save: Declare Keeper placed the marker, and the
  action bar offered 2 pips for Faithful 9, a 1-pip card. The log showed the extra pip's line and,
  from chapter 2's scoring, "advanced their objective 2 for winning Keeper with Faithful 7 on top
  of the Faithful stack: 5 to go". The fate band read 3/8. No console errors.
- The full suite passes, 1904 tests in 99 files, and the typecheck is clean.

## 29. The eight fates together

Each fate's tests seat it alone, or beside the Steward. This check seats them together. The fates
share the turn's hooks: what a declaration adds (Faithful Disciples, Stone-Speakers, the Leagues,
Parade), the alternatives an action offers (Teach, Recover, Awaken), and what a won ambition is
worth to each objective, which all run in one pass after scoring.

**What was found.** No rules fault. Before the test was committed, a sweep played 616 games: four
for every set of two, three and four fates, half of them with the Leaders & Lore cards. Every
game finished, every offered option on every fifth question could be taken, and every objective
moved only as its own card allows. The one stall was the test player's: answering at random, it
kept a Summit open by offering deal after deal and never passing the floor, which section 16
allows ("a player who keeps offering keeps the Summit open"). The player now passes as the Summit
tests' player does.

**The tables.** The four-player tables seat every pair of fates together: the eight are split
into four pairs, and each table is two of the pairs, six tables in all. Eight three-player and
four two-player tables put each fate at every player count. Each table is played twice, once with
the Leaders & Lore cards, and seats its fates in a different order.

**What each game checks.**

- It reaches the end of Act I, every holder has a Resolution card, and it replays to the same log
  and campaign state.
- No question is asked with nothing to choose, and on every fifth question every option offered
  can be taken.
- An objective moves only down, never below 0, and by exactly what the log says. Each move's
  reason is one its own fate names, so no fate's advance fires for another's holder. Each moves
  only when its card allows: the Steward's while First Regent, the Founder's wins while an Outlaw,
  the Magnate's in a Summit, the Advocate's while holding Guild Overseers, the Admiral's while a
  regent.
- Imperial Officers is never an Outlaw's.

**Coverage.** Across the tables every fate's objective moves except the Caretaker's, which needs
a Golem held, and a Golem is taken from a gate its holder controls. It moved 4 times in 154
random games, and its own tests move it both ways.

**Checks.**

- `packages/campaign/test/fates-together.test.ts`, 20 tests: 18 tables of two games each, the
  tables' coverage of every pair and player count, and every fate's objective but the Caretaker's
  moving. About 4 seconds.
- Two bugs were planted to show the checks can fail: a log line understating a move by one, and
  the Founder's reason reworded. The test failed on each.
- The full suite passes, 1924 tests in 100 files, and the typecheck is clean.

## 30. The First Regent's control

The rule is the second sentence of law 14, Imperial Control & Command (`assets/images/empire/aid14`):
the First Regent controls every system the Empire controls "for the purpose of ambitions,
objectives, and events". The first sentence, the Empire's control, and the third, the Presence
Law, were built with slice 1 (section 8).

**As built.**

- **`controls`** (`packages/campaign/src/control.ts`) is control for an ambition, an objective or
  an event, beside the engine's `rules`, which is control for actions. A system with a fresh
  Imperial ship is the First Regent's, whoever has ships there, and no other player's. With no
  First Regent, no player controls it. Anywhere else it is the base rule: more fresh ships than
  each rival.
- **The Founder's chapter-end count** asks `controls`. It counts only for an Outlaw, for whom the
  answer is the same as before, so no game changes.

**Readings.**

- **A regent's command is for actions only.** The Presence Law gives a regent the Empire's control
  on its own turn so that actions can be taken there, and the second sentence names only the First
  Regent. So a regent in command does not control the system for an objective, and neither does
  the holder of Imperial Officers, which lifts the Presence Law.

**Nothing in Act I reads it yet.** Checked on 2026-12-06, with all eight fates built, against every
call of `rules`:

- **Ambitions.** The five count resources, captives, trophies, relics and psionics. None reads
  control.
- **Objectives.** Only the Founder's counts controlled systems, and only while the Founder is an
  Outlaw, which the First Regent never is.
- **Events.** None reads a player's control: not the Blight Crises, the Court Crises (Populist
  Demands, Council Intrigue, Diplomatic Fiasco, Song of Freedom, Blight Looms), the Fate Crises
  (Merchant League, Golem Hearth) or the edicts (Govern the Imperial Reach, Use Imperial
  Foundries, Guild Envoys Depart). Escalation places Imperial ships where the Empire itself
  controls.
- **Everything else** that asks who controls a system is an action, where the Presence Law
  applies. Song of Freedom's When Secured ("a city you control") is read as one: it happens when
  the card is secured on a turn, not in an event.

An Act II card that asks who controls a system for an ambition, an objective or an event asks
`controls`, not `rules`.

**Checks.**

- `packages/campaign/test/laws.test.ts`, 4 new tests: the First Regent controls every system the
  Empire controls, on anyone's turn and with no piece there; a regent in command on its own turn
  does not; with no First Regent nobody does; and where the Empire does not control, the base rule
  applies.
- Three bugs were planted in `controls`: plain `rules` everywhere, nobody controlling the Empire's
  systems, and everybody controlling them. The tests failed on each, and the last also failed six
  of the Founder's tests, which shows the Founder's count goes through the check.
- The saves replay as before, and the full suite passes, 1928 tests in 100 files. The typecheck is
  clean.

## 31. Drawing the fates

The rule is the campaign rulebook's setup step 2B (p6): each player draws two "A" Fate cards and
chooses one in secret, and once everyone has chosen they are revealed. Section 13 had the options
name the fates until all eight were built, and said the draw would become the default then.

**As built.**

- **A setup option, `drawFates`** (`campaignOptions`), carried in the game's options as the fates
  and the expansion lore are, so a save carries it. It cannot be given with named fates. A game set
  up without it has the options it had before.
- **The deal** comes where the fates' setup came, after the base setup and before the Empire's
  clusters are rolled (after the whole table since section 36, in games set up that way). The eight Act I fates are shuffled with the game's dice and dealt two to
  each player in turn order. At four players all eight are dealt. The fates not kept go back to
  the box.
- **The choice** is asked of each player in turn order, offering their own two cards. The log says
  only that a player chose a Fate card, and nothing on the boards shows a fate, until the last
  player has chosen. Then the log says the cards are revealed, and each player sets up from the
  card they kept exactly as a named fate sets up, its setup line naming the fate.
- **The same seed deals the same cards.** A game with the option rolls the deal before the Empire,
  so its map differs from the same seed without it.

**On screen.**

- **New Game:** the Fates field is Draw or Choose, Draw by default. Draw says what happens and
  keeps the links that read each fate. Choose is now a dropdown for each seat in place of section
  13's row of eight buttons, which ran off the panel. Each list names all eight fates and marks
  the ones another seat holds ("Steward (blue has it)"). Taking a held fate moves it, as before.
- **The choice** is a dialog, "Choose your fate": the player's two Fate cards side by side with
  "or" between them, each with its button ("Choose the Steward"). Clicking a card opens the whole
  fate in the reader.
- **In a joined game** the choice is private: the other seats and spectators are not shown the two
  cards (`PRIVATE_ASKS`). On one screen the player being asked is the one at it, as with a hand.

**Also changed.** The start screen's note on what the preview leaves out said "none of the eight
opening fates" once the eighth was built. It now names the rest of the intermission, Acts II and
III, and bots.

**Readings.**

- **Turn order** for the choice. The rulebook has everyone choose secretly and reveal at once, so
  the order changes nothing a player can see. (Since 2027-01-02 a joined game asks everyone at once:
  docs/17 section 7d.)

**Not built, or open.**

- **The Intermission's draw** for Act II (a completed objective draws one, a failed one two, from
  the "B" Fates) is Act II's. (Built since: section 59.)
- **No checked-in save** is parked on the choice; a new campaign reaches it at once.

**Checks.**

- `packages/campaign/test/fate-draw.test.ts`, 9 tests: the option carried and refused beside named
  fates; two cards a player and none to two players, all eight at four players; each player asked
  in turn order with their own two; no fate named until the last choice, then the reveal and each
  setup in turn order; each player set up from the card kept, the Steward's holder taking the First
  Regent tile, then the placements; a card not dealt refused; the same seed dealing the same cards;
  and whole games at two to four players that end and replay identically.
- `apps/web/test/surfaces.test.ts`: the choice drawn by the dialog, and 40 four-player games with
  drawn fates swept for asks no surface draws. `seat-enforcement.test.ts`: the choice withheld from
  other seats and spectators, and shown on one screen.
- Six bugs were planted: a choice naming its fate, an overlapping deal, the choice asked from the
  last seat, the setup skipped at the reveal, the dialog not claiming the choice, and the choice
  not private. The tests failed on each.
- In the browser, with real clicks: a four-player campaign started from New Game with Draw;
  red's two cards shown, a fate's reader opened by clicking its card and closed; four choices made,
  the log showing only "chose a Fate card" until the reveal; then blue, who kept the Steward,
  became First Regent, red's board showed the Admiral, and the placements began. No console
  errors.
- The full suite passes, 1939 tests in 101 files, and the typecheck is clean.

## 32. The rest of the Intermission

The rules are the campaign rulebook's Intermission (p28-29), steps B to E, after Resolve Fate
(section 26). Step F, Choose Fate, draws from the "B" fates, which are Act II's, and stays unbuilt
with Act II. (Built since: section 59.)

**As built** (`packages/campaign/src/intermission.ts`), in order, once each fate is resolved:

- **The act's result is kept first.** Each player's Power as Resolve Fate left it goes into
  `CampaignState.actPower` before anything below changes it. The game's end names the act's leader
  from it.
- **Clear Court.** Every card in the Court row goes back to the Court deck, with any card attached
  to a Court card, the Council's included. The Imperial Council stays in its slot. The agents in the
  Court, the Council's slot included, go back to their players. The Court discard pile is scrapped,
  into a scrap pile of its own (`COURT_SCRAP`).
- **Clear Pieces.** Trophies and captives go back to their owners' supplies: players' pieces, and
  Imperial ships, Free buildings and Blight. Frozen resources go back to the supply: those in the
  Imperial Trust and on the Merchant League. At two players the ambition boxes are emptied.
- **Repair & Destroy Pieces.** Damaged Blight is repaired. Damaged ships and buildings are
  destroyed, whoever's they are. Then the buildings in each system with Blight and no ship are
  destroyed, so a building beside Blight and only damaged ships goes too.
- **Slots.** A city that goes back to its player's supply covers one of their resource slots. A
  player who can no longer hold every resource arranges them on the base game's arrange board
  before the game goes on, in turn order.
- **Shift Initiative & Power.** The player with the most Power takes the initiative. Each player
  with more than 1 Power loses half of it, rounding to lose less: 7 becomes 4, 3 becomes 2, 1
  stays 1.
- Each step is a line in the log ("Intermission: …").

**On screen.** The Game Over screen still ranks the players by the act's result, the Power before
it was halved (decided by the project owner). Under each player's Power it gives the Power they
start Act II with, and "with the initiative" for the holder. A line under the reason sums up the
Intermission and names who took the initiative. The board shows the table as the Intermission left
it, so its Power is the halved Power.

**Also changed.** The start screen's note on what the preview leaves out now names choosing the
fates for Act II, Acts II and III, and bots. (Since section 59 it names Acts II and III and bots,
and says the game stops once each player has chosen a fate for Act II.)

**Readings.**

- **A tie for the most Power** goes to whoever is earliest in turn order, as Song of Freedom's
  Crisis does here (section 11). The rulebook does not say.
- **"No ships"** counts every ship, Imperial ships among them. **"All buildings"** counts every
  building, Free ones among them. Setup leaves Free cities beside Blight with no ship, so most games
  lose a few at the Intermission: the save below loses 4.
- **The order the cards go back** to the Court deck does not matter: Act II's setup shuffles the
  deck (p7). It also flips the Council to In Session, so the Intermission leaves its face alone.
- **The two-player ambition boxes** are not tokens here. The two-player setup counts the planets of
  the Empire's two clusters (section 8), so emptying the boxes empties that list of clusters. Act
  II's setup rolls two new clusters for them (p7). (Since section 54 they are tokens, and the
  Intermission returns them to the supply. The Empire's clusters are no longer emptied.)
- **Arranging comes after Repair & Destroy,** the last step that can send a city back. The rulebook
  does not place it; the base rules make a player discard a resource they cannot hold.
- **The leader** is named by the act's result, earliest in seating order if level, as before.

**Not built, or open.**

- **Choose Fate** (step F) and **Act II**. (Choose Fate is built since section 59.)
- **A player with no ship or starport left** after the Intermission places 3 fresh ships in a gate,
  by the base game's elimination rule (p28's note). The base rule does that at the end of the
  player's turn, so it is Act II's first turn that will.
- **Flagship Upgrades and Armor** are Act II's, and so is destroying the damaged ones.
- **A scrapped Faithful card** in the Court discard pile goes to the Court scrap pile. The action
  deck the Believer's scraps are read from (section 27) does not read that pile; Act II's deck will
  need to.

**Checks.**

- `packages/campaign/test/intermission.test.ts`, 9 tests:
  - the Court cleared, the Council kept, an attached card and the agents returned, and the discard
    pile scrapped;
  - trophies, captives and frozen resources returned;
  - the ambition boxes emptied at two players and only there;
  - the Blight repaired, damaged pieces destroyed, and buildings with Blight and no ship destroyed,
    with an Imperial ship counting as a ship;
  - a player whose returned city covers a slot asked to discard before the game ends, with the Power
    halved only after;
  - a tie for the initiative settled by turn order and not seating;
  - halving rounded to lose less, with 1 or less left alone;
  - the leader named by the Power before halving;
  - nothing of it before the act ends.
- `resolution.test.ts` now checks the act's result and the halved Power. The Court and Founder
  whole-game checks count the Court scrap pile as a place a card can be after the act.
- Seven bugs were planted, one at a time:
  - the Council returned with the row;
  - halving rounding to lose more;
  - a tie settled by seating;
  - Imperial ships not counting as ships;
  - no arranging;
  - the Merchant League not cleared;
  - the leader named after halving.

  The tests failed on each. The tie test first passed on the seating bug, because its turn order and
  seating agreed, and was changed so they differ.
- In the browser, with a real click, from `saves/campaigns/act-end.json`:
  - Cancel ended the act;
  - Game Over ranked yellow first with 3 power, the act's result, with "Act II from 2 power, with
    the initiative" beneath, and red's 1 power "Act II from 1 power";
  - the log showed each step: 4 cards and 21 agents back, 2 frozen resources back, 16 Blight
    repaired, 4 Free cities beside Blight destroyed, yellow taking the initiative, and yellow's 3
    halved to 2.

  No console errors.
- The full suite passes, 1948 tests in 102 files, and the typecheck is clean.

## 33. Protected Guild cards

The rule is the campaign rulebook's (p27): a Guild card with an X where its raid cost would be is
protected, and it leaves its holder's play area only when the holder provokes Outrage of its suit.
Diplomatic Fiasco's own text adds that protected cards count toward a player's Guild cards and are
not discarded. The nine Fate Guild cards of the eight Act I fates are protected: Dealmakers, Parade
Fleets, Merchant League, Guild Investigators, Guild Overseers, Stone-Speakers, Informants, Imperial
Officers and Faithful Disciples.

Section 11 read "protected" as a mark no card in play had, so the Fiasco discarded these cards,
and Silver-Tongues could steal them. Sections 14 and 19 repeated that for Parade Fleets and the
Merchant League.

**As built.**

- `isProtected(card)` in the engine (`packages/engine/src/court.ts`) is true for a Guild card with
  a key cost of 0, which is how the Fate cards already held the X. A raid already skipped them.
- **Diplomatic Fiasco** counts every Guild card and discards only unprotected ones. A player asked
  to choose is offered only those. A player whose excess is more than their unprotected cards
  discards all of those and keeps the rest, so they can end with more Guild cards than agents.
- **Silver-Tongues** and **Guild Struggle** do not offer a protected card. Guild Struggle is not in
  the Act I Court; it is guarded because the Advocate's Resolution can add it for Act II.
- **Outrage** is unchanged: it discards the holder's Guild cards of the outraged suit, protected or
  not, as the rulebook allows.
- The Fiasco's log line counts the protected cards: "yellow has 3 Guild cards (1 protected) to 1
  agent in supply, so 2 must go".

**Readings.**

- **The Leaders' Generous** gives a secured card away, but the campaign has no leaders, so it
  never meets a protected card and is left alone.

**Not built, or open.**

- **Agents back before the count.** A Fiasco FAQ ruling returns agents before counting. The count
  still runs first. It is a separate item on the Act I readiness list. (Built since: section 52.)

**Checks.**

- `packages/campaign/test/court.test.ts`: the Fiasco with a protected card at three players. One
  player loses both unprotected cards with no question. One chooses from the unprotected cards only.
  One with only a protected card and no agents keeps it. The test also checks the log lines, and
  that a hand-made discard of a protected card is refused.
- `packages/engine/test/guilds.test.ts`: Silver-Tongues offers the rival's ordinary card and not
  the protected one.
- `packages/engine/test/vox.test.ts`: Guild Struggle does not offer a protected card.
- Four bugs were planted, one at a time:
  - Silver-Tongues unguarded;
  - Guild Struggle unguarded;
  - the Fiasco offering protected cards;
  - the Fiasco's excess not capped at the unprotected cards.

  The tests failed on each.
- The full suite passes, 1951 tests in 102 files, and the typecheck is clean.

## 34. Rivals steal and take frozen resources

The rules are the campaign rulebook's. Frozen resources cannot be spent, given or discarded except
as the piece freezing them says, but rivals can steal and take them, the Imperial Demand included
(p27). The Imperial Trust's resources have no raid cost, so a raid cannot take them, while a card
such as Silver-Tongues can steal them (p21). Act I has two places with frozen resources: the
Imperial Trust, which is the First Regent's, and the Merchant League, which is its holder's. The
Merchant League prints no raid cost for the resources on it either.

Until now nothing outside a player's slots could be stolen or demanded, so a Magnate could keep a
Relic on the League out of the Demand's reach, and Silver-Tongues could not touch the Trust.

**As built.**

- **A hook in the engine,** `RuleHooks.alsoStealable(state, faction)`: the resources a mode keeps
  for a player outside their slots that a rival's steal can take, each with where it is. A raid
  does not read it. The campaign answers with `frozenOf` (`edicts.ts`): the Trust's tokens for the
  First Regent, and the League's for its holder.
- **Silver-Tongues** offers each frozen type in each place as its own steal, beside the slots:
  "steal Relic from red's Imperial Trust", "steal Fuel from yellow's Merchant League". The stolen
  resource goes into the thief's slots like any other, and is no longer frozen. Sworn Guardians
  blocks these as it blocks the slots. A steal named by a token that is no longer offered takes
  nothing.
- **The Imperial Demand** takes a rival regent's frozen resources of the kinds the Policy names.
  Where a rival has the kind both in a slot and on the League, the First Regent chooses: "Take
  yellow's Psionic" or "Take yellow's Relic from the Merchant League". A rival whose only Relic is
  on the League gives it and no Favor.
- **Raids** are unchanged: they take neither place's resources.

**Readings.**

- **The First Regent's own frozen resources** are not added to the Trust by the Demand. The rule
  lets rivals take frozen resources, and the First Regent cannot give their own. They add only
  from their slots, as before.
- **Keeper's Trust** is still read only in a raid, as section 20 left it. Whether it stops a
  Silver-Tongues steal is open. (Section 48 adds the Council steal; Silver-Tongues is still open.)

**Not built, or open.**

- **Material and Fuel Cartels** take a resource from a rival too. They are in no Act I Court, and
  the Magnate's Act II Resolution brings them, so they still read the slots only. (Since rules
  version 63 all five Cartels, and the Interests, steal frozen resources too: section 56.)
- **Skirmishers' count** of a player's Weapons misses frozen ones (the readiness list's item 9).
  (Built since: section 53.)
- **A player with no resources had no Prelude,** so they could not use a Guild or lore card's
  Prelude ability. This was the base engine's, and is fixed separately (docs/06 section 4).

**Checks.**

- `packages/engine/test/guilds.test.ts`, 3 tests, with a mode keeping two Relics in a pile of its
  own: Silver-Tongues offers one steal for the type and takes that token into the thief's slots;
  a token the mode no longer offers is not taken; Sworn Guardians blocks the steal.
- `packages/campaign/test/edicts.test.ts`, 5 tests:
  - the Demand takes a rival's Relic off the League, and no Favor;
  - the First Regent chooses between a rival's slot and the League;
  - the First Regent's own League resources are not given;
  - Silver-Tongues steals from the Trust and the League in a real Prelude;
  - neither place is raidable, and both are stealable.
- Six bugs were planted, one at a time:
  - Silver-Tongues not reading the hook;
  - the steal ignoring the named token;
  - the steal skipping the check that the token is still offered;
  - the Demand offering no frozen resources;
  - the Demand taking the First Regent's own;
  - the hook not wired in the campaign.

  The tests failed on each.
- The full suite passes, 1959 tests in 102 files, and the typecheck is clean.

## 35. A random first player

Setup gives the initiative marker to a random player (p4, 1B). If no fate gave anyone the First
Regent tile, the player with the initiative takes it (2G). Everyone places in turn order from that
player, then in reverse (2H, 2I). Until now the first seat always held the initiative, and New Game
always seats red first, so red always started, placed first, and was First Regent in any game
without a Steward.

**As built.**

- **A setup option,** `CampaignSetup.randomInitiative`. With it, setup draws the holder from the
  game's seed before anything else, turns the initiative order to start at their seat, and logs
  "yellow takes the initiative". Turn order goes on clockwise, which is the seating order from
  the holder's seat.
- **New Game asks for it** in every campaign game, local or shared.
- **The First Regent** without a fate's tile is the initiative holder, not the first seat.
- **The placements** follow the initiative order, then the reverse.
- **The rest follows from the order:** the holder leads the first round, and with two players the
  other player is offered the new hand (2K).

**Readings.**

- **Off unless asked for.** A game saved without the option replays as it was, with the first
  seat holding the initiative, and the draw takes nothing from its seed. This is how the drawn
  fates were added (section 31).

**Not built, or open.**

- **The base game** also gives the initiative to the first seat, and New Game seats red first
  there too. Changing it moves every base game and every pinned bot test, so it is left for its
  own change.

**Checks.**

- `packages/campaign/test/campaign.test.ts`, 6 tests:
  - without the option, the first seat holds the initiative and the options are unchanged;
  - with it, each seat holds it in some game, the order is the seating from the holder, and the
    log says so;
  - the holder is First Regent and places first, and the placements go in turn order, then in
    reverse;
  - the holder leads the first round, and with two players the other is offered the new hand;
  - a Steward keeps the First Regent tile whoever holds the initiative;
  - twelve four-player games play to the end of Act I, and each player leads in some of them.
- Four bugs were planted, one at a time:
  - placements in seating order;
  - the First Regent from the first seat;
  - the order not turned to the holder;
  - the option not passed into the game.

  The tests failed on each.
- The full suite passes, 1969 tests in 102 files, and the typecheck is clean.
- In the web app at a test origin, New Game started a four-player campaign in which white took
  the initiative, became First Regent and placed first.

## 36. The table before the players

The rulebook sets up the table (step 1) before the players (step 2): the Court and its lore, the
Council, the Policy, the Empire's clusters, the Free cities and the Blight all come before anyone
draws a fate (p4-6). Setup here drew the fates first, an order kept from when the fates were named
in the options and carried into the fate draw (section 31). So players chose a fate without seeing
the map, the Court or the Policy.

**As built.**

- **A setup option,** `CampaignSetup.tableFirst`. With it setup runs in the rulebook's order:
  - the Policy and the Court (1I to 1M);
  - the Empire's clusters and the Blight (1N, 1P), and the Free cities (1O);
  - the fates, drawn (2B) or named, and each player's setup from theirs (2C, 2D);
  - the First Regent tile, to the initiative holder if no fate brought it (2G);
  - the placements and the Free cities in the open slots (2H to 2J), as before.
- **New Game asks for it** in every campaign game, with the other two setup options.
- **The Caretaker's Golems** are placed at the Caretaker's own setup, at the gates of the clusters
  the Empire is not in. They used to go out at the Empire's roll, which the fates came before.
- **Three new setup steps:** `campaign/govern` (the Policy and the Court), `campaign/players`
  (the fates) and `campaign/take-regency` (the First Regent tile). A game without the option
  still runs `campaign/convene`, which does the First Regent, the Policy and the Court together.

**Readings.**

- **Off unless asked for,** like the random first player (section 35): a game saved without it
  replays as it was. With it the dice are rolled in a different order, so the same seed sets a
  different table.

**Checks.**

- `packages/campaign/test/campaign.test.ts`, 5 tests:
  - the fates are drawn with the Policy, the Court, the Empire, the Blight and the Free cities
    already on the table, in that order, at two to four players;
  - the First Regent tile goes out after the fates are revealed, and the placements follow;
  - named fates set up after the table, and a Steward still takes the tile;
  - the Caretaker's four Golems sleep at gates outside the Empire, placed once, at its setup;
  - eight four-player games set up this way, with drawn fates and a random first player, play to
    the end of Act I.
- Four bugs were planted, one at a time:
  - the option ignored at the start;
  - the Golems placed at the Empire's roll as well;
  - no Golems at the Caretaker's setup;
  - named fates not set up.

  The tests failed on each.

## 37. Fresh or damaged Imperial ships

The rules let a mover choose which of its ships go. The escort question asked only how many
Imperial ships came along, and the fresh ones always went first. So a regent could not leave a
fresh Imperial ship behind to keep the Empire's control of the system, or take a damaged one along
and leave the fresh ones. Imperial Officers' holder, moving Imperial ships alone, had the same gap.

**As built.**

- **The escort question** offers every mix of fresh and damaged ships for each number, most fresh
  first, wherever a damaged Imperial ship stands to choose from. For example: "Bring 2 fresh
  Imperial ships", "Bring 2 Imperial ships (1 fresh, 1 damaged)", "Bring 1 damaged Imperial
  ship". The answer carries `damaged`, how many of the ships going are damaged ones.
- **The holder's "how many?"** for Imperial ships moved alone (`campaign/imperial-move`) offers
  the same mixes.
- **Where every Imperial ship is fresh,** both questions are as they were.
- **On the map,** the ship picker draws each row with the ships that would go, the damaged ones in
  their damaged art. A list too tall to fit above or below the destination is kept on the board.

**Readings.**

- **No `damaged` means fresh first.** That is how a question with nothing to choose is answered,
  and how every save made before this change replays.
- **Further legs of a run of Imperial ships moved alone** still take fresh ships first: the count
  on those legs is the base rules' own question. A regent's escort is asked again at every leg, so
  a mixed fleet has the choice there.
- **The base game** moves a player's own ships fresh first, with no choice either
  (`standard-actions.ts`, `fleetAt`). That gap is outside the campaign and is left as it is.

**Checks.**

- `packages/campaign/test/movement.test.ts`, 5 new tests:
  - no fresh or damaged to choose where every Imperial ship is fresh;
  - each mix offered, most fresh first, with its label;
  - a damaged ship chosen goes, and the fresh ones keep the Empire's control behind;
  - fresh ships chosen go, and the damaged one stays;
  - an escort with no `damaged`, as a save from before has, takes fresh ships first.
- `packages/campaign/test/admiral.test.ts`: the holder's move offers each mix, and the fresh or
  damaged ships chosen are the ones that go. The old fresh-first test is now a test of the count.
- Four bugs were planted, one at a time:
  - the choice ignored when the ships move;
  - no mix offered;
  - damaged ships first where no choice was recorded;
  - the holder's move ignoring the choice.

  The tests failed on each.
- In the web app at a test origin, yellow moved two ships out of a system with two fresh Imperial
  ships and one damaged. The picker drew five rows, each with its fresh and damaged ships, and a
  click on "1 damaged" moved the damaged ship and left the fresh ones.

## 38. Two fixes from the review against the reference implementation

A review of Act I against the reference implementation (December 2026) found these two bugs among
others. The others are not fixed here.

**The Magnate's gifts handed back.** The objective pays 2 for each Favor or resource a rival
gives the Magnate in the Negotiations, "except one that you gave them during this Summit". When
the Magnate handed a rival back what that rival had given, the Summit struck the rival's gift off
but kept no record of the Magnate's. So the rival's next gift of the same kind counted again. One
deal passing a Relic to and fro could take the marker from 10 to 0, and so could a Favor promised
and handed back.

- **As built:** a gift handed back strikes the earlier gift off and is kept as a gift of its own
  (`summit.ts`, `noteGift`). A Relic passed to and fro is worth 2 once, whoever gave it first, and
  so is a Favor promised, handed back and promised again. Section 19's readings are unchanged:
  the exception is by kind and per rival, each gift the Magnate makes excuses one gift back, and
  the Magnate's own Favor handed back advances nothing.

**Council Intrigue in the round the Council was secured.** Council Intrigue flips the Council
back to In Session. Its FAQ says the Council then "won't resolve this round". Both ways of taking
the card (a secure and a ransack) flipped the Council but left `councilSecuredBy` set. So the
round's end still resolved it for whoever had secured it: they still became First Regent, or
stole from the Trust as an outlaw, and still chose the Crises or the Edicts.

- **As built:** the round's end resolves the Council only if it is still Decided (`events.ts`,
  `performRoundEnd`). Flipped back, it does not resolve. An Event played that round resolves
  instead, with the initiative holder's Summit and the dice, as in any round with an Event. Who
  secured it is cleared as the round ends, so nobody holds it secured into the next round.
- **Reading:** until the round ends, the player who secured it is still "a Rival [who] secured
  the Imperial Council earlier this round" (p12). So an Event a rival plays after the flip still
  gives no actions. The reference implementation gives it full actions. The card's words are
  about what happened this round, and the flip does not undo the secure.
- **Secured again** in the same round, after the flip, the Council resolves for whoever secured
  it last.

**Checks.**

- `packages/campaign/test/magnate.test.ts`, 2 new tests: a Relic passed to and fro three times
  and given once more is worth 2, and so is a Favor promised, handed back twice and promised
  again. The test of a Relic handed back now expects the gift back kept as one of the rival's.
- `packages/campaign/test/court.test.ts`, 2 new tests: a Council flipped back by a real Council
  Intrigue secure does not resolve, and nobody holds it secured after the round; and in a round
  with an Event, the initiative holder's Summit and the dice come instead.
- Three bugs were planted, one at a time: the gift back not recorded; the Council resolved though
  flipped back; and its securer kept into the next round. The tests failed on each.

## 39. Song of Freedom's replacement, and Guild cards discarded for nothing

Two more bugs from the review against the reference implementation (section 38). Both reach the
base game too.

**Song of Freedom's replacement.** The campaign's Song of Freedom (cc14) replaces a city with a
Free city, as its Crisis and when secured. It had two gaps:

- **The damage was lost.** The Free city always came in fresh. The rulebook (p17) says a piece
  placed in another's stead comes in damaged if the old one was damaged.
- **The owner's slots were left as they were.** A city back on its owner's board covers a resource
  slot. A token in that slot stayed there: it counted for no ambition and was not discarded. The
  base card (bc29), which sends the city home with no Free city, had the same gap.

As built:

- The Free city is placed damaged when the city it replaces was damaged (`court.ts`,
  `performFreeCity`).
- **The owner's slots:** the owner then sees to their resource slots and discards what they can no
  longer hold (`settleSlots` in `rules/vox.ts`, which asks `action/overflow-check`).
  - For the Crisis, that comes before the Crises go on.
  - When the card is secured, it comes after the seize question and after the card is buried.
  - Both printings work the same way.

**A Guild card discarded for nothing.** The official FAQ rules, on Silver Tongues, Lattice Spies
and the Cartels, that "any card that says you can discard it to do something else can simply be
discarded". The Prelude offered each card's action only when it would do something. So a card
with nothing to do could not be discarded at all. That held up the Advocate, whose objective pays
3 for each Guild card that discards itself (section 21).

As built:

- **Which cards:** the cards whose Prelude reads "you may discard this to …" (`DISCARD_TO_ACT` in
  `prelude.ts`):
  - Silver Tongues;
  - Mining and Shipping Interest;
  - Material and Fuel Cartel;
  - Gatekeepers;
  - Prison Wardens, Skirmishers, Court Enforcers and Loyal Marines.
- **When:** each is offered as a plain discard where its own action is not on offer. The offer
  reads "Mining Interest — discard with no effect". It costs the card and returns to the Prelude.
- **Not included:**
  - Farseers and Elder Broker are always on offer.
  - The Unions "place this card" rather than discard it.
  - Relic Fence pays with a resource.
- **Overseers:** where Guild Overseers closes its holder's Guild actions, the plain discard is
  closed with them.

**Readings.**

- **Only where the action is not on offer.** A card that can act is not also offered for
  nothing, so an Interest with an open slot fills it.
- **The Advocate advances 3 for a plain discard.** The card pays for using "the Prelude action of
  a Guild card that discards itself", and the plain discard is that action. The reference
  implementation counts it too.
- **Lattice Spies** discards to seize, at the seize and not in the Prelude. It is still not offered
  where no seize is: unchanged.

**Checks.**

- `packages/campaign/test/court.test.ts`, 2 new tests:
  - the Crisis replaces a damaged city damaged and a fresh one fresh, and the owner, with a slot
    now covered, discards down before the round goes on;
  - when secured, the owner is asked after the seize question, whether it is taken or skipped.
- `packages/engine/test/vox.test.ts`: the base card's owner discards down, and with room to spare
  the card goes straight on.
- `packages/engine/test/guilds.test.ts`, 4 new tests:
  - Mining Interest with no open slot is offered as a plain discard, in the Prelude menu, costing
    only the card;
  - with its action on offer there is no plain discard;
  - Silver Tongues with nothing to steal, and Gatekeepers and Skirmishers with no ship in reserve;
  - a Union offers nothing.
- `packages/campaign/test/advocate.test.ts`: Gatekeepers discarded for nothing advances the
  Advocate 3.
- `apps/web/test/prelude-screen.test.ts`: the Prelude screen draws the plain discard under the
  card's name, without repeating it.
- Nine bugs were planted, one at a time, and the tests failed on each:
  - the Free city always fresh;
  - the owner not asked after the Crisis, after Skip, after the seize, or after the base card;
  - no plain discard;
  - a plain discard beside the real action;
  - the Unions given one;
  - the plain discard keeping the card.

## 40. The Caretaker's Awaken at two players, and the Advocate's Liaisons

Two more bugs from the review against the reference implementation (section 38). Both are
campaign-only.

**Awaken at two players.** Golem Beacon's Awaken flips the Golems Awake if the Caretaker is
"winning a declared ambition": first place in one, alone (section 23). The check compared the
Caretaker only with the other player. At two players, the tokens on the ambition boxes count as a
rival's holding when the ambition scores (`rivalHoldings`). So a Caretaker level with a box, or
behind it, still woke their Golems.

- **As built:** `winningDeclared` (`caretaker.ts`) compares the Caretaker with `rivalHoldings`,
  the rivals and the box, as the Admiral's objective already does.

**The Advocate's Liaisons.** The Advocate's failed Resolution (f04-04) adds a Liaison card for
each Guild card suit the Advocate holds more of than each rival. Its step 1 puts Guild Overseers
(Relic) back in the Court deck first. The count included Overseers, so a failed Advocate added the
Relic Liaisons with no other Relic card, and won a tie in Relic.

- **As built:** the count (`resolution.ts`) leaves Guild Overseers out, whoever holds it. Guild
  Investigators (Psionic) stays with the Advocate, so it counts.
- **The `act-end.json` save** (section 26) was one of these. Blue, the Advocate, holds only
  Overseers and Investigators, and red also holds a Psionic card. Blue's card added the Relic
  Liaisons. It now scraps all five.

The header of `resolution.ts` still said Power stops at 0. It goes below 0 (section 26), and the
header now says so.

**Checks.**

- `packages/campaign/test/caretaker.test.ts`, 1 new test: at two players, a Caretaker level with
  an ambition box is not winning it, though ahead of the other player, and one more token wins it.
- `packages/campaign/test/resolution.test.ts`: the Liaisons test now expects Overseers not to
  count, a Relic Guild card of the Advocate's own to count, Guild Investigators to count, and a
  rival's Relic card to level the Advocate's.
- Four bugs were planted, one at a time: the box left out; a tie with the box winning; Overseers
  counted; and every Advocate card left out of the count. The tests failed on each.

## 41. A catapult run picks up no Imperial ships

From the review against the reference implementation (section 38). The review left it for the
project owner to decide, who chose to follow the rulebook's example and the reference
implementation.

**What it did.** A regent's escort question was asked again at every leg of a catapult run, of
every Imperial ship in the gate the fleet stood in. So a run could take on Imperial ships waiting
in a gate, though none had set out with it:

- a regent launching with Loyal ships alone could collect an escort on the way;
- that escort made the fleet a mixed one, which a rival regent's gate does not stop;
- an Imperial ship dropped at a gate could be taken on again by coming back past it.

The regent's own ships waiting in a gate could not join the run, by the base rule. Imperial ships
moved alone by Imperial Officers' holder could not either.

**The sources.**

- **The Movement Law** (p10) counts the Imperial ships moving "along with" Loyal ships at the same
  time to the same system, and says nothing of a run taking ships on.
- **The rulebook's example** (p11) only drops ships: 2 Imperial and 3 Loyal set out, then 2 and 2,
  then 1 and 2.
- **The reference implementation's** next leg chooses from the ships that just moved, the Imperial
  ones among them. A run can lose ships and never gains them.
- **The base game:** the official FAQ does not rule on taking ships on. A community FAQ gives the
  players' consensus that a run drops ships off and cannot pick them up. The base rules here
  already carry on with the ships that moved (`offerMoveMore`).

**As built.**

- **Each leg names the Imperial ships still with the run** (`escort` on `action/move-more` and
  `action/move-more-go`, set by `carrying` in `movement.ts`). The escort question at a gate is
  asked of those alone, still one for each of the regent's own ships that go on.
- **The base rules' run is untouched.** The campaign marks the legs the base rules offer:
  - after a regent's move with no escort question, the run carries none (`performRegentMove`);
  - after an escort, it carries the Imperial ships that went (`performEscort`);
  - "where next?" hands the list on to the "how many?" after it, and to the leg the base rules go
    on to where one ship is left and there is nothing to ask (`performRunOn`).
- **A leg that names none** reads every Imperial ship where it starts, as before. That is the
  Seeker's launch, the opening of a run (`caretaker.ts`), and every leg saved before this change,
  so old saves replay as they were played.

**Checks.**

- `packages/campaign/test/movement.test.ts`, 4 new tests. Each is a run from a red starport through
  two gates:
  - Imperial ships waiting in a gate are left there;
  - with one Imperial ship along and two waiting, the question offers one;
  - a run of one ship, with no "how many?", picks none up either;
  - a run that drops its Imperial ship takes on neither a ship waiting in the next gate nor the
    dropped one when it comes back.
- The test of a leg asking again now names the Imperial ship with the run. It also checks that a
  run that has dropped them all is asked nothing, and that a leg naming none is asked of every
  Imperial ship there.
- Seven bugs were planted, one at a time, and the tests failed on each:
  - every Imperial ship at the gate offered;
  - the list lost after a move with no escort question, at "where next?", after an escort, after
    an escort of none, or on a forced leg;
  - a leg naming none offered nothing.
- **`apps/web/test/court-slot.test.ts`:** the Steward's Bargain sweep asked for more than 5
  Bargains across its 30 fixed walks. With no escort question mid-run, the walks go elsewhere and
  reach 3, all drawn as they should be. It now asks for at least one, as the sweeps beside it
  do. Measured on the same walks, the change does not make them slower.

## 42. A regent chooses whether the Imperial ships join its attack

From the review against the reference implementation (section 38). The project owner chose to
ask, as the reference implementation does.

**What it did.** A regent's fleet was its own ships and every Imperial ship beside them, attacking
or defending, wherever it had a piece in the system. A comment said "may" needed no question: the
attacker already chooses how many dice to roll and where its self-hits land, so the Imperial
ships only widened both choices.

That held for the dice. It did not hold for hits beyond what the regent's own ships could take.
Where the regent kept a piece in the system, a building say, those hits had to land on the
Imperial ships, where attacking alone would have lost them. That can cost the Empire its hold on
the system. A regent could not keep the Empire's ships out of its fight.

Where its ships were its only piece there, the opposite: once they were destroyed, the Presence
Law no longer let it command the Imperial ships, so they left its fleet mid-battle, and the hits
still to place were lost. A regent could put its self-hits on its own ships first and let the
rest vanish.

**The sources.**

- **The Imperial Truce** (law 16), with "may" and "must" in bold: a regent may add Imperial ships
  when attacking and must add them when defending.
- **The rulebook's example** (p11): the regent "may add" the Imperial ship to its two Loyal ships.
- **The official FAQ,** under Rogue Admirals, a Court card of a later act: a regent attacking
  another regent can add any number of the Imperial ships, and the rest defend.
- **The reference implementation** asks at every regent battle, "alone" or "using" the Empire:
  all of the Imperial ships or none (game-battle.scala:75). It offers "alone" only where the
  regent has ships of its own. The answer decides:
  - the dice limit;
  - which ships the attacker's hits may land on;
  - the Admiral's objective;
  - Signal Breaker;
  - whether the attacker may raid with only Imperial ships left.

**As built.**

- **The question.** A regent with ships of its own in a system holding Imperial ships is asked,
  of each target, "Attack ... with the Imperial ships" or "Attack ... alone" (`regent-battle.ts`).
  With the Imperial ships comes first. It is all or none, as the reference implementation has it.
  Any number would matter only once Rogue Admirals is in the Court.
- **Who is not asked.**
  - A regent with no ship of its own there can only attack with the Imperial ships.
  - An outlaw, or a regent in a system with no Imperial ship, is asked nothing new.
  - Defending, a regent is never asked: the Imperial ships always fight.
- **The answer lasts one battle** (`regentAttack` in the campaign's state), and `battleFleet`
  reads it. So the railgun volley, the dice, the self-hits and the Admiral's objective all see the
  fleet the regent chose. It is cleared when the battle settles, when it is cancelled, and when a
  railgun volley leaves the regent no ship to roll for.
- **Imperial ships brought stay to the end.** With the Imperial ships, they stay in the regent's
  fleet for the whole battle, with or without a piece of its own left there, as the reference
  implementation fixes the fleet when the battle is declared. Its ships are the only presence a
  battle can take from it, and a regent with ships there is always asked, so every battle where
  presence can be lost keeps an answer.
- **On screen,** the battle window shows each target with "with the Imperial ships" or "alone"
  under its name.
- **Old saves** replay as they were played. A target chosen with no answer is attacked with the
  Imperial ships while the regent has a piece there, as before. A battle that went straight from
  the system to the dice still does, as a replay does not check that a step was offered.

**Not built, or open.**

- **Signal Breaker** stays the decided reading of section 12: the card asks about the holder's own
  ships.
- **A raid with only Imperial ships left.** The reference implementation lets an attacker raid
  then only if it chose them. Here no raid checks for attacking ships left at all, in the base game
  or the campaign, so there is nothing for the answer to change. (Built since: section 50. The
  raid now needs an attacking ship left, and the Imperial ships count only if they joined.)

**Checks.**

- `packages/campaign/test/empire-and-free.test.ts`, 7 new tests:
  - the question: each target twice, with the Imperial ships first, and a way out;
  - no question with no ship of its own there, with no Imperial ship there, or as an outlaw;
  - alone, the dice are for its own two ships, and with them for all five;
  - alone, self-hits land only on its own ships and the fifth is lost;
  - with them, the fifth must land on an Imperial ship once the regent has no piece left there.
    A target chosen with no answer, as an old save has it, still loses it;
  - the answer holds only in the battle's system, either answer is kept, and it goes when the
    battle settles or is cancelled;
  - a railgun volley lands on the fleet chosen, and the answer goes when the volley leaves no
    ship to roll for.
- `packages/campaign/test/admiral.test.ts`: a regent that chose to attack alone does not count
  as attacking with Imperial ships.
- `apps/web/test/regent-battle.test.ts`, new: the battle window shows a regent each target with
  "with the Imperial ships" and "alone", and an outlaw's choice of target as before.
- Thirteen bugs were planted, one at a time, and the tests failed on each:
  - never asked, or asked with no ship of its own, with no Imperial ship, or as an outlaw;
  - the fleet ignoring "alone", "with" still needing presence, or a target with no answer
    keeping the Imperial ships without it;
  - either answer never kept, or kept for every system;
  - the answer kept past the settle, past a cancel, or past a volley that ends the battle.
- **`packages/campaign/test/lore.test.ts`:** the expansion lore sweep asked for exactly seven
  cards named in its 48 fixed walks. With the new question the walks go elsewhere, and one now
  provokes a Psionic outrage and clears it with Empath's Vision's Prelude. Three of the cards
  have only that Prelude to name them, so the sweep now asks for the seven and allows those
  three.

## 43. The raze Outrage before the raid

From the review against the reference implementation (section 38). The project owner chose to
follow the official FAQ and the reference implementation, in every battle.

**What it did.** A battle raided first and provoked the raze Outrage as it settled (docs/09 3a
called this a deliberate call). In a base game that only mattered when the raid stole a resource
of the razed city's type. In the campaign it mattered every time: the Free raid gives a resource
of the planet's type, and razing the Free city there outrages that type. A battle that razed the
Free city and raided gave the resource straight back. Raid dice against a Free city often do both.

For example, red held 1 Weapon, razed the Free city on a Weapon planet and raided it: it took 1
Weapon, then the Outrage discarded 2. It ended with none.

**The sources.**

- **The campaign rulebook** (p15) gives the raid one resource of the planet's type, and says
  destroying a Free city still provokes Outrage. It gives no order.
- **The official FAQ,** for the campaign's three harm rules (Feudal Law, Empathy for All and
  Member of the Commonwealth): resolve the rule "after dealing hits but before resolving raids".
- **The official FAQ on Ruthless:** when you destroy a city to tax, "you first provoke outrage,
  then gain the resource from taxing". The engine already did this for Ruthless.
- **The reference implementation** queues the Outrage in the hits' own step, ahead of the raid
  (game-battle.scala:657-670), and the Free raid then takes from the supply (:430).

**As built.**

- **Outrage, then raid, in every battle.** `battle/finish`, which confirms the hits, provokes the
  Outrage for a razed city (`razeOutrage` in the engine's `battle.ts`) and then opens the raid. The
  settle no longer provokes it.
- **What changes.** The Outrage discards what the raider held of that type, and a resource the
  raid then takes is kept, outraged or not: the Outrage blocks spending it in a Prelude, not
  holding it. The Free raid, offered as the battle settles, always comes after the Outrage.
- **What does not.** The Ransack of the Court still follows the Outrage. A Galactic Rifles volley
  that razes a city still provokes it. The railgun volley provokes none.
- **Saves** replay with the Outrage at the confirm. They differ from how they were played only
  where one battle razed a city and raided a resource of its type.

**Checks.**

- `packages/engine/test/battle.test.ts`: in a base game, a raid after a razed Fuel city's outrage
  takes Fuel and keeps it, and the log has the outrage before the raid.
- `packages/campaign/test/empire-and-free.test.ts`: razing a damaged Free city with one key, the
  outrage takes red's own resources of the planet's type before the raid is offered, and the one
  raided is kept.
- The tests that confirm hits and read the outrage after, and the Gate Stations test of a razed
  gate city, pass unchanged; the latter's comment now says when the outrage lands.
- The old order and three bugs were planted, one at a time, and the tests failed on each: no
  outrage at all, the outrage provoked again at the settle, and a razed gate city outraging
  nothing.
- The bots' games move with the order. `baseline.test.ts` was re-recorded under its rules-fix
  exception (only seed 2 changed; `weightsMatchBaseline` still passes). Two of the pins in
  `prelude-loops.test.ts` were moved to where their loops now turn up: the Build loop to
  Board3MixUp seed 44 and the Tycoon's Charm loop to Board3CoreConflict seed 226. The Tycoon's
  Ambition pin moved one decision earlier in its own game.

## 44. Three small fixes from the review

The last three minor bugs from the review against the reference implementation (section 38). All
are campaign-only, and none changes a save that did not reach them.

**Council Intrigue's agents.** Secured, Council Intrigue lets the securer move its agents from the
card "to other Court cards (even the Council)". The base secure refills the slot before the agents
move, so the card drawn into Intrigue's own slot was offered too. The rules refill a slot after
the secure resolves, and the reference implementation moves the agents first and leaves that slot
out (game-blight.scala:1210-1216).

- **As built:** `performSecureIntrigue` (`court.ts`) records the slot as `from`, and each move
  leaves it out. A move onto it is refused. A save from before has no `from` and replays as it
  was played.

**The Magnate's Export.** Export to the Galactic Core is offered while the Magnate holds three
resources. The count read every token in their slots, Golems too, though the official FAQ says a
Golem is not a resource. Two resources and a Golem offered an Export that ended with only Back.

- **As built:** the count (`heldByType`, `summit.ts`) skips Golems, as `heldTokens` does.

**The Seeker and Imperial Officers.** Imperial Officers lets its holder take actions with any
Imperial ships, with no Loyal piece beside them, and the Seeker Golem gives "a Catapult move from
one system". The Seeker launched only the spender's own ships. The reference implementation lets
the Officers holder launch from a system with only Imperial ships (fate-caretaker.scala:290-296).

- **As built:** `seekerOptions` (`caretaker.ts`) also offers, to the Officers holder, each system
  with Imperial ships and none of their own, marked `imperial`. The ships leave by the base rules'
  catapult leg, and the Imperial run's own legs carry them on (section 41). A launch with ships of
  their own is unchanged: it asks which Imperial ships come along, as any regent's leg does.

**Checks.**

- `packages/campaign/test/court.test.ts`: the secured Council Intrigue test now expects the
  refilled slot left out of the first move and the second, and a move onto it refused.
- `packages/campaign/test/magnate.test.ts`, 1 new test: two resources and a Golem do not offer
  the Export.
- `packages/campaign/test/caretaker.test.ts`, 1 new test: without Officers the Seeker offers no
  launch of Imperial ships alone; with it, it does, and both ships arrive. With a ship of the
  holder's own there, the launch is theirs, and an Imperial-only launch from it is refused.
- Each fix was reverted and its test failed. Two more bugs were planted in the Seeker, one at a
  time: Imperial ships offered beside the holder's own, and the Imperial launch moving the
  holder's ships. The test failed on each.

## 45. Summit deals one piece short

From the review against the reference implementation (section 38). The project owner chose the
reference implementation's reading.

**What it did.** A deal was checked action by action: each had to be one its player could take
once the actions before it had been. Cede Control and Delegate Authority need a piece in the
receiver's supply, and Promise Favor one in the giver's. So two players with no agents in supply
could not swap places on two cards, in either order, and two with no ships could not swap ships.
Where only one side had a piece left, the swap worked only if that side's action went in first;
the other side's option did not appear until then.

**The sources.**

- **The campaign rulebook** (p17, Multipart Negotiations): players may agree to take any number of
  Negotiation actions "simultaneously", where they "can be resolved immediately". Its example, an
  agent's place for two ships, takes them "at once", every piece coming from and going back to its
  supply.
- **The reference implementation** builds a deal action by action too, but a player's supply may
  run one piece of each kind short partway through (game-summit.scala:156-220). A deal that ends
  short cannot be submitted (80-84), and one accepted is carried out with a spare piece of each
  kind, put back afterwards (900-918).
- The official FAQ data says nothing on it.

**As built** (`summit.ts`).

- **A supply may owe one piece of each kind.** Inside a deal, an action that needs a piece from a
  supply with none is still offered, unless that supply already owes one of the kind. The piece is
  owed (`Owed`), and is placed, damaged if the one it replaces was, as soon as a later action
  returns one of that kind to that supply: a Cede or Delegate of that player's own, or one of
  their pieces handed home as a Captive, a Trophy or a Favor.
- **A deal is offered only when nothing is owed.** Until then there is no Offer button, and the
  question says what is short: "It can be offered once one of red's agents is back in supply".
- **Accepted,** the actions are taken in order, each owed piece placed as soon as one is back. A
  deal accepted from a save made before this change owes nothing at any point, so it moves the
  same pieces in the same order.
- **What does not change.** Every other condition is still read in order: the last piece on the
  map, a building with ships beside it, holding what is handed on. A Negotiation action forced in
  the Call to Order is taken on its own, so it still needs its piece in supply. Taking an action
  back out of a deal is allowed whenever the rest could still be added in order; the deal may then
  owe a piece again.
- **On screen** nothing is new but the question's words and the Offer button's absence: the
  options and crosses are the engine's.

**Checks.**

- `packages/campaign/test/summit.test.ts`, 4 new tests and 2 changed: two players with no agents
  in supply swap places on two cards; two with no ships swap a damaged ship for a fresh one, each
  replacement placed as the old one was; a deal still owing cannot be offered, a second action on
  the same short supply is not offered, and taking back what paid the debt owes it again; and a
  forced action still needs its piece. Promise Favor and the "what may be added" test now expect
  one piece short and no more. The whole-game test now checks each deal on the table with the
  same rule, and that an offered one owes nothing.
- Seven bugs were planted, one at a time: no piece owed at all; any number owed; the Offer button
  while owing; an owed piece never placed; an owed piece placed fresh; forced actions allowed
  short; and an offer of a deal still owing let through. The tests failed on each.
- The campaign saves replay unchanged.
- In the browser, with real clicks: a save with yellow drawing up a deal with red, both players'
  agent supplies emptied onto the Court in the page. Delegate Authority offered four cards on each
  side. Yellow's took red's last place in supply; the question named red's agents and there was no
  Offer button; red could promise no Favor and yellow add no second Delegate. Red's Delegate
  cleared the note, the deal was offered and accepted, and the agents on the two cards changed
  hands with both supplies still empty.

## 46. The Merchant League lost to a Fuel Outrage

The last rules item still open from the Act I status list that came after the readiness review.

**What it did.** Merchant League is protected, and a protected card leaves its holder's play area
only when they provoke Outrage of its suit (p27): for this card, Fuel. The base rules' Outrage
discarded the card, but the resources on it stayed in the card's pile. With no holder, they
counted toward nobody's ambitions, could not be stolen or handed on, and stayed out of the supply
until the Intermission cleared them (section 32).

**The sources.**

- **The campaign rulebook** (p27): frozen resources cannot be discarded, "even from Provoke
  Outrage", except as the piece freezing them says. So the Outrage's own discard leaves them, and
  the code already did: it sweeps only the slots. It does not say where resources go when the card
  holding them is discarded.
- **The reference implementation** returns the card's resources to the supply when an Outrage
  discards it (game-common.scala:567-571).
- The official FAQ data says nothing on it.

**As built.**

- **A hook in the engine,** `RuleHooks.cardLost(state, faction, card)`: called by `provokeOutrage`
  (`outrage.ts`) for each secured card the Outrage discards, after the card has moved. A mode
  answers with what goes with the card. Base games set no hook, and nothing changes for them.
- **The campaign's answer** (`leagueLost`, `magnate.ts`): for the Merchant League with resources
  on it, they go back to the supply, and the log says "yellow's Fuel, Relic on the Merchant League
  went back to the supply". With nothing on the card, only the card goes.
- **What does not change.** The Fuel in the holder's slots is still discarded by the Outrage, and
  any other Outrage leaves the card and its resources alone. Guild Loyalty and a Loyal card still
  keep their cards, so nothing is lost and the hook is not called. A save made before this change
  replays with the resources in the supply rather than on the discarded card.

**Checks.**

- `packages/campaign/test/magnate.test.ts`, 3 new tests: a Fuel Outrage discards the card and
  sends its Fuel and Relic to the supply, with the slot's Fuel discarded and every token accounted
  for; a Relic Outrage leaves the card, its frozen Relic still counted for the holder; and with
  nothing on the card only the card goes. With the hook removed, the first test fails.

## 47. Song of Freedom and the Imperial Truce

An item from the Act I readiness review's list of rulings: Song of Freedom's When Secured lets a
regent replace a rival regent's city beside Imperial ships. The project owner chose to keep it.

**The sources.**

- **The campaign rulebook.** The card lets its securer replace "any Loyal or Rival city you
  control" with a Free city. The Truce Law says regents "cannot harm or tax Rival Regents in
  systems with Imperial ships", and harm is defined as battling, hitting, damaging or destroying
  (p11, p27; choosing a defender in battle counts too). Replacing a piece returns it to its
  owner's supply and puts another in its place (p17). The rulebook does not call that harm.
- **The reference implementation** offers every city in a system the securer controls, with no
  truce check (game-fates-common.scala:172-178).
- **The official FAQ** for the campaign's Song of Freedom says nothing on the truce. It rules that
  the securer must control the city, that cities on Flagships cannot be freed, and that a tie for
  the Crisis goes to the player closest in turn order to the initiative. None of those changes
  what is built: the offer reads control, it reads only cities in systems, and a tie already goes
  to the earliest in turn order (section 11).

**As built, unchanged.** `songSecured` (`court.ts`) offers every non-Free city in a system the
securer controls, a rival regent's beside Imperial ships included. This is the same reading as
Tyrant's Authority (section 12): sending a piece home is not harm.

## 48. Keeper's Trust at the Council

The last minor rules item from the Act I status list: an outlaw stealing from the Imperial Trust at
the Council was not stopped by the First Regent's Keeper's Trust (section 12 listed it as open).

**The sources.**

- **Keeper's Trust** (lore21), while Keeper is declared: rivals cannot steal resources from you of a
  type they have already.
- **The campaign rulebook** (p14): an outlaw who secured the Council steals from the Imperial Trust,
  and the First Regent loses a Power for each. The Trust is on the First Regent's tile, and what is
  on a tile counts as theirs (p27).
- **The official FAQ** on Keeper's Trust: a player has the resources on Cartel cards, so the card
  applies to them. Resources on cards are had. Keeper's Solidarity's FAQ says the same of frozen
  ones (section 20).
- **The reference implementation** checks Keeper's Trust on the Council steal, on a raid and on a
  steal by a card, each against everything the thief can count (game-blight.scala:1284-1293,
  game-battle.scala:412, game-guilds.scala:89).

**As built.**

- **One check in the engine,** `keepersTrustBars(state, victim, thief, r)` (`control.ts`): true while
  the victim's card is active and the thief has `r` in a slot or through `RuleHooks.alsoHolds`.
  The raid now calls it, so a raider's frozen resources count too, which settles section 20's open
  question. A base game has no hooks, so its raids read the slots as before.
- **The Council steal** (`performCouncilSteal`, `court.ts`) offers only the Trust's types the
  outlaw does not have, and refuses a steal of one it has. Each steal is checked afresh, so one
  Relic taken bars the rest of the Relics. When the card leaves nothing to take, the log says so:
  "Keeper's Trust kept yellow from the Imperial Trust's Relic, Fuel". Sworn Guardians is checked
  first and keeps its own line.

**Not built, or open.**

- **Silver-Tongues and the Cartels** steal without checking Keeper's Trust, in base games as in the
  campaign. They are base-engine card steals, left for a change of their own. (Built in section 56.)
- **A Cartel's supply** is not counted as what its holder has. The FAQ says it is, and a Cartel
  holder raiding a Keeper's Trust holder could still take that Cartel's resource. Base engine, with
  the item above. (Built in section 56.)

**Checks.**

- `packages/campaign/test/court.test.ts`, 2 new tests: with Keeper declared, the First Regent's
  Keeper's Trust keeps an outlaw holding a Fuel from the Trust's Fuel, refuses that steal, and once
  a Relic is taken bars the other Relic and moves the Council on; with Keeper undeclared every type
  is offered.
- `packages/campaign/test/magnate.test.ts`, 1 new test: the Magnate raiding a Keeper's Trust holder
  cannot take the type that is on the Merchant League, and can take the others.
- With the Council check removed, the Council test fails; with the thief's `alsoHolds` removed from
  the check, the raid test fails.


## 49. The rulings from the Act I review

The Act I readiness review listed six rules the campaign rulebook does not plainly settle. Song of
Freedom and the truce is section 47. The other five were checked against the campaign rulebook,
the official FAQ and the reference implementation. The project owner kept four as built, and the
Council ransack was changed. The base rulebook answered a base-game question from section 42 along
the way, which is left open.

**Kept as built.**

- **The event die's faces.** The component picture (p3) shows Crises faces, each with one of the
  three planet symbols, and an Edicts face. That fits six faces: three Crises and three Edicts, one
  of each symbol. Crises or Edicts is then even, and so is the symbol. `performEventRoll`
  (`events.ts`) picks each on its own and evenly. The reference implementation does the same.
- **Commanding Imperial ships when every one is damaged.** The Presence Law (p10) lists repairing
  Imperial ships among what a regent may do with them where they have Loyal pieces. That reads
  only if a damaged Imperial ship can be commanded. Controlling a system still takes a fresh
  ship, which is a rule of its own. The reference implementation moves and repairs damaged
  Imperial ships the same way.
- **Whether clusters are numbered clockwise.** Setup places the Empire in the rolled cluster and
  the next one clockwise. Whichever way the numbers run, that is one of the six pairs of
  neighboring clusters, each one time in six. `EMPIRE_CLUSTER_PAIRS` (`setup.ts`) picks among the
  same six evenly, and nothing reads which of the two was rolled.
- **A Vox card attached to another Vox card.** Nothing in Act I attaches one. Guild Investigators
  attaches a Guild card (section 21) and the Believer's Teach a Faithful card (section 27). The
  rulebook's one rule on it, that the attached Vox resolves first (p18), waits for the act that
  brings such a card.

**Changed: ransacking the Council.** A ransack read only the Court row, so razing a city never
offered the Council.

- **The sources.** The official FAQ treats a ransack as a secure: its rulings on Mass Uprising
  and Relic Liaisons speak of the secure a ransack makes. The Council may be secured while it is
  In Session, and the rulebook bars only burying, scrapping or discarding it (p14). The reference
  implementation offers the Council to a ransack and resolves it as secured, with the agents on it
  taken as trophies.
- **As built.** Both ransack offers, after a battle and after a Ruthless demolition, read the
  slots a Secure reads (`slotsInCourt`), so the Council is among them while it is In Session and
  the victim has an agent on it. A base game has no `courtSlots` hook and reads the row as
  before. The campaign answers a ransack of the Council with `performSecureCouncil` (`court.ts`):
  it flips to Decided for the ransacker, who resolves it at the round's end, and rival agents on
  it are trophies, not captives. The log reads "red ransacked the Imperial Council" and "red took
  2 agent(s) as trophies". The Admiral's objective counts the trophies as it does any ransack's.

**Open: a raid with no attacking ship left.** The base rulebook raids only if any attacking ships
are left after the hits (p14, the fifth battle step; p16, Raiding). The reference implementation
skips the raid when the attacker has no ships left, and counts Imperial ships only if they joined
the attack (section 42). Here no raid checks for ships left, in base games or the campaign. The
change would reach base games and the bots, so it waits for the project owner. (Built since:
section 50.)

**Checks.**

- `packages/campaign/test/court.test.ts`, 2 new tests: razing a city offers the Council while it
  is In Session and not once it is Decided; a ransack of the Council flips it to Decided for the
  ransacker, sends their own agent home and takes the rivals' as trophies, and leaves the row as
  it was.

## 50. A raid needs an attacking ship left

The project owner asked for the base rulebook's answer from section 49 to be built. A raid used to
spend its keys even when the hits had destroyed every attacking ship.

**The sources.**

- **The base rulebook** raids only while at least one attacking ship survives the hits: the fifth
  step of a battle (p14) and Raiding (p16).
- **The reference implementation** skips the raid when the attacker has no ships left. It counts
  the Imperial ships only when the regent chose to attack with them (game-battle.scala:393).

**As built.**

- **The base raid** (`offerRaid`, `battle.ts`) settles the battle without an offer when the
  attacker's fleet in the system is empty, and logs "red has no attacking ships left to raid with".
  A damaged ship is still a ship left.
- **The fleet is `battleFleet`'s**, so the campaign's Imperial ships count when the regent attacked
  with them, and not when it attacked alone (section 42). The regent's answer lasts until the battle
  settles, so the raid reads it.
- **The Free States raid** (`freeRaidAsk`, `raid.ts`) is its own path at the battle's settle, and
  checks the same fleet in the same way.

**Re-pinned.** The rule changes bot games:

- The frozen baseline's golden games moved on seed 2 only. `weightsMatchBaseline` still passes, so
  this is the rules-fix exception the test describes.
- Tycoon's Ambition's Prelude loop is still in Board2MixUp1 seed 175, one decision later.
- Tycoon's Charm's Material-for-Material loop is no longer in Board3CoreConflict seed 226. A scan
  of seeds 1 to 400 found it once, at seed 372, which is the new pin (`prelude-loops.test.ts`).

**Checks.**

- `packages/engine/test/battle.test.ts`, 2 new tests: with no attacking ship left the keys buy
  nothing and the log says why; a damaged ship still raids.
- `packages/campaign/test/empire-and-free.test.ts`, 2 new tests: against an outlaw and against the
  Free States, with only Imperial ships left, the regent raids if it attacked with them and not if
  it attacked alone.
- Raid fixtures in five test files now put a raider ship in the battle's system.
- With either check removed, its new tests fail.

## 51. The First Regent chooses which slot the Demand empties

An item from the Act I readiness review's smaller rules gaps (item 13). The Imperial Demand took
a regent's token from the last slot holding the demanded kind. The First Regent takes the piece
(p20), so which of two is theirs to choose.

**Why the slot matters.** A player rearranges their slots only when they gain a resource or a
city covers a slot (base rulebook p17). Slots differ only in raid cost, so the slot the Demand
empties decides how cheaply the regent's other tokens can be raided until then.

**The reference implementation** offers each token of the demanded kinds in its own slot
(game-blight.scala:1736-1745).

**As built.**

- **The offers** (`demandOffers`, `edicts.ts`): where a kind sits in slots of more than one raid
  cost, one option for each cost, naming the slot: "Take yellow's Relic from a 3-key slot". Where
  every token of the kind sits at one cost, the kind is one option, labeled as before. Two slots at
  the same cost are not told apart, since no rule does.
- **The collect** (`performCollect`) takes from the slot named, and refuses a slot that is not the
  payer's. A collect with no slot, as a save from before has, takes from the last slot holding the
  kind, so old saves replay as they were played.
- The same holds for the First Regent's own gift, and the frozen resources are offered as before
  (section 34).

**Not built.** The reference implementation also lets the First Regent take the regents in any
order. Here they go in seating order. Nothing a regent gives changes what another can give.

**Checks.**

- `packages/campaign/test/edicts.test.ts`, 4 new tests: two Relics in a 3-key and a 1-key slot
  are two choices, each emptying its own slot; two at the same cost are one; a collect naming no
  slot takes from the last; a slot of another player's is refused.

## 52. Diplomatic Fiasco sends its agents home before the count

An item from the Act I readiness review's smaller rules gaps (item 7, open in section 33). The
Fiasco's Crisis counted each player's agents in supply, and only then buried the card and sent the
agents on it home.

**The source.** The official FAQ for Diplomatic Fiasco rules that the agents on the card are
returned first and the supply counted after. The reference implementation counts first, as this
did (game-fates-common.scala:225-246). The FAQ is the authority.

**As built.**

- **The Crisis** (`performCourtCrises`, `court.ts`) sends the agents on the card home before the
  count, and says so: "Diplomatic Fiasco: 2 agents on it went back to their supplies before the
  count". The card is buried after the discards, as before.
- **With a card attached** to the Fiasco, its agents stay for that card (p27), so they go to
  nobody's supply and are not counted. The step that sends a buried card's agents home
  (`agentsHome`) is now shared by every Crisis, and holds that rule in one place.
- **Secured,** the card has no agents left on it when the rivals count: the securer's went home and
  the rivals' were captured by the secure itself.

**Checks.**

- `packages/campaign/test/court.test.ts`, 2 new tests: a player whose only agents are on the card
  counts them and discards nothing; with a card attached, the agents stay on the slot for it and
  the player discards. With the change removed, the first fails.

## 53. Frozen Weapons and Imperial Officers count as Weapons a player has

An item from the Act I readiness review's smaller rules gaps (item 9, open in section 34). Three
base cards read how many Weapons a player has: Court Enforcers' reach, Skirmishers' rerolls, and
Irregular's hits. The shared count (`weaponReach`, engine `guild-actions.ts`) read the player's
slots and their secured base Court cards only. It missed:

- **Frozen Weapons,** on the Imperial Trust and the Merchant League. "Frozen resources still add
  to your ambitions" (p27), and the ambitions already counted them, through the campaign's
  `alsoHolds` hook. The Weapon count did not.
- **Imperial Officers,** the Admiral's Guild card, which is Weapon-suited. The count looked cards
  up in the base Court list only, so a campaign Fate's Guild card was worth nothing.

**The reference implementation** counts both: its countable resources take in the Imperial Trust
and the Merchant League, and its Guild icons count every secured Guild card of the suit
(game.scala:998-1020, 1142-1150; game-battle.scala:256, 345).

**As built.** `weaponReach` reads the cards as the ambitions do (`courtCard(id).suit`), and adds
what the `alsoHolds` hook says the player holds outside their slots. A base game has no hook and
no Fate cards, so it counts as before.

**Not built.** HRF also counts a Weapon Cartel's supply. No Weapon Cartel is in this game yet.
Irregular's discard of a Weapon still takes only from the player's slots; a frozen Weapon cannot
be spent.

**Checks.**

- `packages/campaign/test/edicts.test.ts`, 2 new tests: a Weapon on the Imperial Trust counts for
  the First Regent, and two on the Merchant League for its holder, added to those in their slots;
  Imperial Officers counts 1. With the change removed, both fail.

## 54. The two-player ambition boxes take their tokens out of the supply

An item from the Act I readiness review's smaller rules gaps (item 15). The base game and the
campaign both had it, and both are fixed here.

**The rule.** At two players, setup places six resource tokens on the ambition boxes: in the base
game those of the planets under the out-of-play markers (base rulebook Setup K), in the campaign
those of the planets in the Empire's two clusters (campaign rulebook p5, step Q). Scoring counts
them as a third player's, and "otherwise, these resources are out of play" (base rulebook p19). At
the Intermission they go back to the supply (p28). Physically, they are six of the 25 tokens.

**What was wrong.** The tokens on the boxes were worked out from the board whenever they were
counted, and never taken out of the supply. A two-player game had 25 tokens to go round rather than
19: more to gain, a larger supply for the Cartels' Tycoon claim, and, in the campaign, more for the
Imperial Trust and the Demand to draw on. docs/08 recorded the derived count as a deliberate choice
("derived, never stored"); the project owner chose to fix it in both modes.

**As built.**

- **One pile for the four boxes** (`ResourceSlot.ambitionBoxes()`, engine `resources.ts`),
  registered with the supply. Which box a token is on follows from its kind (`PHANTOM_AMBITION`).
  `setOutOnAmbitionBoxes` moves a token of each kind asked for out of the supply, as many as the
  supply has ("If the resource supply empties, just place as much as you can", Act II setup E).
- **The base setup** (`performStartSetup`) sets out the out-of-play planets' six at two players,
  and logs them: "On the ambition boxes, out of play: Weapon, Fuel, ...". The campaign's board
  leaves no cluster out, so in a campaign it sets out nothing.
- **The campaign's Empire step** (`performEmpire`, `setup.ts`) sets out the six of the Empire's
  clusters at two players, with the same line. With the table set first this comes before the
  players take their starting resources, as in the rulebook; otherwise after.
- **`phantomHolding`** reads the pile. It no longer reads the board or the player count, and the
  `phantomHolding` hook the campaign answered is removed (section 8's table).
- **The Intermission** (`clearPieces`) returns the pile to the supply: "Intermission: the ambition
  boxes are emptied, 6 resources back to the supply". It no longer empties the Empire's clusters
  in the campaign state, which it did only so that the derived count read nothing.
- A save replays its setup, so the pile comes back with it: the journal is still the only thing
  saved (docs/17). A two-player save from before this change replays with a smaller supply, and
  may diverge where it gained a token the supply no longer has.

**Not built.** Act II's setup rolls two clusters for the boxes (p7, step E). Act II is not built.

**Checks.**

- `packages/engine/test/engine.test.ts`: the base two-player setup sets out the six covered
  planets' tokens, each kind's five are on the boxes, in a player's slots or in the supply, and
  three players set out none. It replaces the test of the removed hook.
- `packages/engine/test/two-player.test.ts`: the four tests of the boxes read a game just set up
  instead of a bare board.
- `packages/engine/test/ambitions.test.ts`: the test where the boxes take first now puts three
  Psionics on them rather than setting the hook.
- `packages/campaign/test/empire-and-free.test.ts`, 1 new test and 1 widened: the campaign's six
  are out of the supply, for eight seeds; none at three or four players.
- `packages/campaign/test/intermission.test.ts`: the Intermission puts each token back in its
  supply.
- `packages/campaign/test/caretaker.test.ts`: the Golem Beacon test picks an ambition whose box
  yellow can pass from what the supply has left, since the box's own tokens are out of it.

**Bot pins moved.** A smaller supply re-deals every two-player bot game. The three pins that drive
one were re-found; the three- and four-player games and the frozen baseline did not move.

- `prelude-loops.test.ts`, Tycoon's Ambition: the same seed (175), now decision 447, a later turn
  of the same kind.
- `prelude-loops.test.ts`, Tycoon's Charm: seed 5030 no longer goes round, and none of seeds
  5000-5199 does at hard. From a real position of that game (decision 305, yellow's Prelude) the
  seat is played by a bot that always takes the trade, as the Build loop's test already does. The
  gate takes the trade off the bot's menu at decision 313.
- `search-rounds.test.ts`: re-derived by the protocol its docstring records (12-salt screen of
  games 36-47, then 48 salts). The pin is game 45 step 290. At the old position and at the other
  best candidate the cross-round bot chose a middling lead; the docstring records both.

## 55. The Free supply never runs out

An item from the Act I readiness review's smaller rules gaps (item 11). "In the rare event that
you must place a Free building but the supply is empty, use a proxy piece" (campaign rulebook p15).
The table plays on with a stand-in; on a screen there is no box to run out of, so the rule comes to
this: the Free supply never runs out.

**What was wrong.** Song of Freedom, with no Free city left in the supply, sent the player's city
home and placed nothing: "was removed (no Free city is left)". Setup would have thrown.

**As built.** The game has 60 Free cities, not the box's 28 (`FREE_CITIES`, `setup.ts`), a number
no game can reach in practice:

- The board has 26 building slots, so at most 26 Free cities are on it at once.
- A Free city destroyed stays a trophy until the Intermission, and only Song of Freedom places one
  after setup. To empty the supply, an act would need over 30 Song of Freedom cities on top of a
  board full of Free cities.
- Setup places 4 to 9 (2-4 players, 30 seeds each).

Song of Freedom's fallback is gone: if the supply were ever empty, it fails loudly, as setup does.
The project owner chose a bigger supply over making new pieces when it runs out. That would be a
guarantee rather than a margin, but it needs a second way to make a Free piece, for a case no game
reaches. Free starports stay at the box's 14, since nothing places one after setup.

A larger reserve costs a little: each figure move copies the tracker's map, which in a four-player
campaign grows from 221 entries to 253. Saves replay as before, since setup takes the same pieces
in the same order.

**Checks.**

- `packages/campaign/test/blight.test.ts`: the piece-count test pins 60 Free cities, and the Free
  reserve after setup.

## 56. Keeper's cards against the card steals

The base-engine follow-up section 48 left open. It is a base-game change: it applies wherever
Keeper's Trust or Keeper's Solidarity is in play, in the campaign as in a base game with the
Leaders & Lore cards.

**The sources.**

- **Keeper's Trust** (lore21), while Keeper is declared: rivals cannot steal resources from you of a
  type they have already.
- **Keeper's Solidarity** (lore22), while Keeper is declared: rivals cannot steal Guild cards from
  you while you have a resource of the card's suit.
- **The official FAQ** on Keeper's Trust: a player has the resources on Cartel cards, so the card
  applies to them. On the Cartels: the supply on the card counts for the ambitions and for Keeper's
  Solidarity, and cannot be stolen.
- **The reference implementation** checks both cards on every steal: the raid, Silver-Tongues, the
  Cartels, and an Interest that runs out of supply (game-battle.scala:412-419,
  game-guilds.scala:77-101). What a player has includes the supply on a Cartel they hold
  (game.scala:1129, `hasCountableResource`).

**What was wrong.** Only the raid and the campaign's Council steal checked Keeper's Trust, and only
the raid checked Keeper's Solidarity.

- Silver-Tongues offered every resource and every unprotected Guild card.
- A Cartel took its resource from anyone without Sworn Guardians.
- Mining and Shipping Interest, with the supply empty, took the rest from the first rival holding
  some.
- A Cartel's supply never counted as resources its holder had, for either card.

**As built.** Three helpers in `control.ts`, which every steal now reads:

- `cartelSupply(state, faction, r)`: the supply a held Cartel keeps for its holder. Tycoon's count
  (`metric`) reads it too, in place of its own copy.
- `hasResource(state, faction, r)`: the faction's slots, what a mode keeps for them outside the
  slots (`RuleHooks.alsoHolds`), and their Cartel supply.
- `keepersTrustBars` (now reading `hasResource`) and a new `keepersSolidarityBars(state, victim,
  card)`. The raid uses both.

The card steals apply them:

- **Silver-Tongues** offers no resource of a type the thief has, from the slots or from what a mode
  keeps outside them, and no Guild card of a suit the victim has. That includes Sworn Guardians,
  the card's own example: with a Relic held, neither the resources nor the card can be stolen.
- **A Cartel** offers no steal from a Keeper's Trust holder while its holder has that resource.
  The holder has the Cartel's supply, so in practice the Cartel cannot steal from a Keeper's Trust
  holder until that supply is empty and the holder has none in their slots.
- **Mining and Shipping Interest** skip a rival whose Keeper's Trust bars the steal, checked afresh
  for each token, since the thief's own slots fill as it goes.

With no steal left, a Cartel or Silver-Tongues is still offered as a plain discard (the FAQ ruling
in section 39).

**Not built, or open.**

- **An Interest picks its victim.** With the supply empty, the steal still goes to the first rival
  in seating order with that resource. The reference asks the player which rival. Unchanged here.
- **An Interest or a Cartel reaching frozen resources.** Both steal only from a rival's slots, while
  rivals can steal frozen resources (p27) and Silver-Tongues reaches them (section 34). Unchanged
  here. (Built since, from rules version 63: `stealableOf` in `prelude.ts` lists for both what
  Silver-Tongues may take of the one resource, each place by name. An Interest with more than one
  place to take from asks which. A Cartel's own supply is still nobody's to steal, as the FAQ says.)

**Checks.**

- `packages/engine/test/lore-ambition.test.ts`, 5 new tests:
  - Silver-Tongues cannot take a resource of a type the thief has, under Keeper's Trust.
  - A Cartel holder has the Cartel's supply: Silver-Tongues and the Cartel cannot take Material from
    a Keeper's Trust holder, until the Material supply is empty.
  - Silver-Tongues cannot take a Guild card of a suit its owner has, under Keeper's Solidarity, and
    cannot take Sworn Guardians from a Relic holder.
  - A raid cannot take the Fuel Cartel from a Keeper's Solidarity holder with no Fuel in their
    slots, since they have the Fuel supply on it.
- `packages/engine/test/guilds.test.ts`, 1 new test: Mining Interest, with the supply empty and a
  Material already held, does not steal from a Keeper's Trust holder, and does without the card.
- All six fail against the engine before this change. No bot game moved.

## 57. The event panel moves under the map

The Act I readiness review listed "the event panel covers the map" as friction. Section 17 had
already recorded it: the panel floated at the top of one side of the screen, 440 pixels wide and
draggable, and changed sides to keep clear of the system a step was about. It still covered the
rest of the map. Measured against the drawn map with the 440x513 panel of a Blight Crisis:

| Window | Panel on the left | Panel on the right |
| --- | --- | --- |
| 1920x1080 | 0% | 7% |
| 1440x900 | 10% | 24% |
| 1280x800 | 16% | 32% |
| 1100x700 | 34% | 32% |
| 1024x768 | 42% | 41% |

Three ways out were put to the project owner on 2026-12-12: a band under the map, the floating
panel made collapsible, or the panel over the court and played-cards rails with a fallback below
1280 pixels. The band was chosen.

**As built.**

- **Where.** A grid item of the board column across the hand row and the player boards row,
  placed by their area names (`hand-start / boards-end`), so it lands under the map at every
  breakpoint in docs/10 section 2ca. It sits over the hand and the player boards while a stop is
  up. The log drawer still opens over it.
- **The map never moves.** The console inside the band is absolutely placed, so whatever a stop
  says, it cannot grow the rows and shrink the map. A column that cannot hold its text scrolls.
- **Three columns:** what the step is (the title and count, who sends the game on, the dice);
  what happened (the step's body); and the way on (Continue all and Continue, stacked). The dice
  step puts why they were rolled beside what follows, and a Blight Crisis puts the sum and the
  rows beside the rules that ordered them. A Court or Fate Crisis shows the card as a thumbnail
  with its Crisis and what it did beside it.
- **Small laptops (1150 pixels and below):** the way on goes under the dice, so what happened gets
  the width of the button column. At 700 pixels and below the step's two halves stack.
- **Gone:** the side the panel was given (`stepSide`) and its dragging. Nothing under the map
  needs to be kept clear of.
- **Continue all** wears the toolbar's button style. It was an unstyled browser button.

**The cost.** The player boards and the hand are hidden while an event is stepped through. Nothing
on them can be played at a stop, and what a step does to a player's ships is written in the
band. A question an event asks along the way, such as the city Song of Freedom frees, is asked on
the map and the band gives way to it.

**Checks.**

- `apps/web/test/event-stop.test.ts`: a new test renders the band itself, which as a portal had no
  test (section 17): its place, its title and who sends the game on, its three columns, and no
  band for any other question. The side test went with `stepSide`.
- In the browser, a four-player campaign at 1920, 1440, 1280, 1160, 1100, 1024, 900 and 640
  pixels, on the dice, Blight and Court saves of section 17. The band covers none of the map at
  any of them, and the map is the size it is with no stop up. From 1024 pixels up every column
  holds its text without scrolling. At 900 pixels the Court Crisis scrolls 20 pixels, and at 640
  pixels what happened scrolls.
- The heavy save was stepped through with real clicks: the dice, five Blight Crises with each
  system marked, Song of Freedom's city asked on the map with the band gone, its Court Crisis,
  then Continue all to the next turn. No console errors.

## 58. The Edicts, a part at a time

The Act I readiness review listed "Edicts resolve in one go, with no step-by-step view" as
friction. Section 17 stepped the Crises and left the Edicts out: after the stop on the dice the
First Regent was asked to enforce or change the Policy, and from there everything the rules
decide happened between two questions. Who gave what to the Imperial Trust, who gave an agent as a
Favor, the Power Celebrate Regency handed out and the Weapons Distribute Arms gave were in the
log only. The questions along the way (which kind the Demand takes, whether to make a regent an
outlaw, where Requisition Ships places, who gets the Weapons when there are too few) were asked as
before.

Two choices were put to the project owner on 2026-12-12. Where to stop: after the whole Imperial
Demand and after the Imperial Action; once, when the Edicts end; or after each regent's part of
the Demand as well. And who sends the game on: the First Regent, or whoever started the Edicts.
The first of each was chosen.

**As built.**

- **The stops.** Enforcing the Policy stops twice: once the Imperial Demand has been collected
  from every regent, and once the Imperial Action is done. Changing the Policy stops once, on the
  new card, since nothing more happens. With no First Regent the Edicts still do nothing and do
  not stop.
- **The First Regent sends the game on**, not the player who rolled. The Council's securer
  chooses the Edicts with no roll, so there is no roller to ask, and the First Regent is the one
  answering the Edicts' questions anyway. `pause` (`steps.ts`) takes who is asked.
- **The step** is a new kind, `edict` (`state.ts`): which part, the First Regent, the Policy in
  force, the lines the log gained in that part, and the systems it placed Imperial ships in. Like
  a Court Crisis it is opened when its part begins, so Requisition Ships can mark its system
  (`markStep`), and is filled and shown by `campaign/edict-report` when the part is done. A
  question asked inside the part sees the step open with no lines, and the band does not show it.
- **War with no rival regent** demands from nobody. The Demand's stop says so in a line of its
  own rather than stopping on nothing.
- **On screen.** The band of section 57 shows the Policy card, what the part does under that
  Policy in a sentence, and what happened in the log's words with each player's name as their
  chip. The Demand is headed "1 of 2" and the Action "2 of 2", with its name: Celebrate Regency,
  Requisition Ships or Distribute Arms. No dice are drawn: at the Council the roll held is an
  earlier event's. The map marks the system Requisition Ships placed in.
- **Continue all** goes on from the Demand through the Action, as it goes through the Crises.

**What it costs.**

- Every journal with an enforced or changed Policy in it gains one or two answers, so a game
  saved before this change stops replaying at its first Edicts. Every checked-in save was rebuilt
  (`npm run saves:campaign`). This is the readiness review's next item, old saves with no
  migration, made one step wider.
- One or two more clicks per Edicts, for the First Regent.

**Checks.**

- `packages/campaign/test/edicts.test.ts`, 5 new tests: an enforced Policy stops after the Demand
  and after the Action, each for the First Regent, with no dice rolled, the step holding each
  part's lines, and the round going on after; a question in the Demand asked with its part open
  and nothing to show; the system Requisition Ships placed in marked on the Action's step; War
  with no rival regent; and a report with nothing open refused. The test of a change now stops on
  the new card before the round goes on, and the Imperial Action tests go on past the Demand's
  stop.
- `packages/campaign/test/steps.test.ts`: whole games now see all three kinds of Edicts stop, each
  the First Regent's, each holding the log's last lines and the Policy in force, and replaying
  from the journal. A mark is made on an open part of the Edicts as on a Court Crisis.
- `apps/web/test/event-stop.test.ts`, 3 new tests and three extended: the Demand, the Action and a
  change on the panel, with no die drawn when none was rolled; their headings; the map's mark;
  and a game through the store sees an `edict` stop.
- `packages/campaign/test/saves-replay.test.ts`: a new save, `edicts-demand.json`, stopped on the
  Demand that took the most. The Believer's Faithful Disciples check now accepts any ambition
  that gains the pip, as the builder does, since the rebuilt save parks on Tyrant, not Keeper.
- In the browser, with real clicks: the new save's Demand, then Continue to Celebrate Regency's
  stop; Undo back to the Policy question and a change to Escalation, which stopped on the
  Escalation card; and a game stopped on Requisition Ships with its system marked on the map and
  the band gone while the First Regent chose where.

## 59. Choose Fate

The Act I readiness review named Choose Fate, the Intermission's step F (p29), as the last piece
before Act II can start. Section 32 built steps B to E and stopped the game once the Power was
halved. The project owner chose on 2026-12-13 to build it next, ahead of tests for the screens
checked only by hand.

The rule: each player who completed their objective draws 1 Fate card, and each who failed returns
their Fate card to the box and draws 2, from the "B" fates after Act I. Each chooses one of their
two in secret, and all are revealed at once. A player who chooses a new fate returns the old card to
the box, scraps the rest of its Fate Set not in play (anything in play stays), returns their Favors
to their rivals and takes the new Fate Set.

**As built** (`packages/campaign/src/choose-fate.ts`), after Shift Initiative & Power:

- **The "B" fates** are named in `ACT_TWO_FATES` and `ACT_TWO_FATE` (`state.ts`, `fates.ts`):
  9 Pathfinder, 10 Hegemon, 11 Planet Breaker, 12 Pirate, 13 Blight Speaker, 14 Pacifist,
  15 Peacekeeper and 16 Warden, read off the Fate cards in `assets/images/fate`. A name and a set
  number each, and no rules: they are Act II's. `FateId` stays the eight built fates;
  `NextFateId` is either kind.
- **The draw.** The eight are shuffled and dealt in turn order, from the player who has just taken
  the initiative: one to a player who completed, who chooses between it and their own fate, and two
  to a player who failed. Eight is enough for four players who all failed. The log says who drew
  how many, and that a failed player's card went back to the box.
- **The choice** is asked of each player in turn order, with the two cards as the setup's fate
  draw shows them (section 31): "Keep the Steward" or "Take the Pirate". The log says only "chose
  a Fate card" until the last player has chosen. The ask is private (`PRIVATE_ASKS`), as at setup.
- **The reveal** names each player's fate for Act II, in `CampaignState.nextFates`. For a player who
  took a new fate it also:
  - returns their old card to the box, if they completed (a failed player's went at the draw);
  - names in the log the scrapping of the old set and the taking of the new one;
  - returns their Favors, each agent to its own player's supply.
  `fates` keeps the Act I fates: the act's result and its Resolution cards read them.
- **Then the game ends**, as before, on a new `campaign/act-over` action. The Game Over screen's
  line under each player now reads "Act II as the Pacifist, from 2 power, with the initiative".
- **On screen.** The fate dialog draws both kinds of card. The fate reader opens an Act II fate on
  its objective card, with its Fate card and setup side, and says Act II is not built. The start
  screen's note says the game stops once each player has chosen a fate for Act II.
- **The Act II cards** (added at the project owner's request, the same day). Each Act I fate's Fate
  Set holds its own Act II objective card, setup on one side and objective on the other, as `fNN-01`
  is for Act I. It is card 12 for the Steward, Founder, Magnate, Advocate, Caretaker and Admiral,
  15 for the Partisan and 20 for the Believer, read off the cards (`FateInfo.actTwo`). An Act II
  fate's is its first card. `actTwoCard` gives either.
  - Game Over shows, under each player's "Act II as the …" line, their Fate card and both sides of
    that card, each opening the fate's reader on that face.
  - The reader, opened for Act II (`act={2}`), shows those three faces. So a kept Act I fate reads
    as its Act II card, not the Act I objective.
  - In the choice of a fate for Act II, the reader opens each card on its Act II objective, since
    that is what the player would play.

**Readings.**

- **Turn order** for the draw and the choice. The rulebook has everyone choose secretly and reveal
  at once, so the order changes nothing a player can see. The initiative has already moved (step E).
  (Since 2027-01-02 a joined game asks everyone at once: docs/17 section 7d.)
- **What a Fate Set holds** beyond the cards Act I uses (its Act II objective, Resolution and
  ability cards) is Act II's, so "scrap the rest" and "take the new set" change nothing here.
  Section 26 handles Resolution cards the same way.
- **A player with no fate**, which the options allowed when this was built, had no Fate card to
  keep or return and drew nothing. The options no longer allow one (docs/24 decision 2), so every
  player draws, and a player with no Resolution to draw by is refused.

**Not built, or open.**

- **Act II.** What a kept Act I fate or a new "B" fate does in Act II is not read.
- **The card backs.** The rulebook has a player choosing between their current fate and a new one
  hide the back of the card they choose. On screen nothing shows a card back.

**Checks.**

- `packages/campaign/test/choose-fate.test.ts`, 10 tests:
  - the draw: one card beside the player's own for a completed objective, two for a failed one;
    enough for four failures; the same seed dealing the same cards; only fate players, and none at
    all ending the game at once;
  - the choice: turn order from the initiative, with blue holding it so seating order differs;
    "Keep" for the fate held and "Take" for the others; no fate named until the last choice, then
    the reveal and the game's end, with the Act I fates unchanged; a completed player keeping their
    fate; a card not dealt refused;
  - Favors back to their players from one who took a new fate, and kept by one who kept theirs.
- `fate-draw.test.ts`'s whole games at two to four players now check every player chose a fate for
  Act II, and still replay identically. The tests that ended the act and expected Game Over go
  through the choice (`chooseOn` in `test/read-on.ts`).
- `apps/web/test`: the choice is drawn by the dialog (`surfaces.test.ts`) and withheld from other
  seats and spectators (`seat-enforcement.test.ts`); the reader's faces for the Pirate and its
  markup for the Planet Breaker, the Act II faces of the Steward, Partisan and Believer and the
  Magnate's markup for Act II, and the Game Over row of Act II cards for a kept Magnate and a new
  Warden (`fates.test.ts`).
- `choose-fate.test.ts` also checks each Act I fate's Act II card number, and card 1 for each Act
  II fate. Every one of those 16 cards' two sides is in `assets/images`.
- **Saves:** a new save, `act-choose-fate.json`, is the `act-end.json` game on the first choice:
  yellow, between keeping the Magnate and taking the Pacifist. No other save changed.
- Six bugs were planted, and the tests failed on each:
  - a completed player drawing two;
  - a choice naming its fate;
  - Favors kept;
  - the choice asked in seating order (caught once the test gave blue the initiative);
  - a failed player offered their own fate;
  - the choice not private.
- In the browser, with real clicks, on `act-choose-fate.json`:
  - yellow opened the Pacifist's reader on its Act II objective, closed it and took the Pacifist;
  - blue, white and red each took one of two new fates;
  - the log named nobody's fate until red chose, then each fate, and the Favors going back;
  - Game Over showed each player's Act II fate;
  - Game Over's Act II cards: all twelve loaded; the Hegemon's objective opened its reader on the
    objective, and the kept Magnate's setup opened on its Act II card, `f03-12a`;
  - Undo went back to red's choice;
  - no console errors.
- The full suite passes, 2103 tests in 110 files, and the typecheck is clean.

## 60. Summit deals among three or more players

Section 16 left this out. A deal had two players, so an exchange that went round three of them had
to be made as separate deals, and nothing bound one to the next.

**The sources.**

- **The campaign rulebook** (p17, Multipart Negotiations) lets a player agree "with any players" to
  take any number of Negotiation actions at the same time. Each action still affects one rival, and
  needs that rival's consent.
- **The reference** drafts a deal with one rival, or with everyone still at the table. It may hold
  actions between any two of them, twelve at most. Those it needs to approve it are the players in
  its actions, and one of them rejecting it is the end of it.
- The official FAQ data says nothing on it.

**As built** (`summit.ts`).

- **Bringing others in.** A deal still starts with one rival. While it is drawn up, the player with
  the floor may bring in any other player, and leave out again one who has no part in it yet.
- **What it may hold** is any Negotiation action between any two of its players, two rivals of the
  one drawing it up among them. The limit is still twelve, and what may be added is still read once
  the actions before it have been taken (section 45). So three players with no agents in supply can
  pass their places on three cards round.
- **Every rival with a part in it accepts it, or it comes to nothing.** They are asked one at a
  time, in turn order from the player who drew it up. The first to refuse ends it for all of them,
  and nothing has moved. One brought in and given no part is not asked, and is not in the deal once
  it is offered.
- **Then anyone else whose consent it needs**, as before: the Advocate for a Guild card, and the
  holder of a Monopoly for its resource. A player in the deal has consented by accepting all of it,
  and is not asked again for a card or resource that two others exchange. One brought in and given
  no part is asked for a consent like anyone outside it.
- **It is carried out at once** when the last has agreed, and each player in it sees to their slots.
- **What reads the gifts did not change.** The Magnate's and the Caretaker's objectives count each
  gift by who gave it to whom, so in a deal of three they count what each rival gives them and
  nothing the other two exchange.

**No rules version is taken.** Bringing a player in is one more option at a question that was
already asked. A deal of two asks what it asked before, in the same order and words, so every
journal replays as it did, and a game in progress has it as soon as its players reload.

**On screen.**

- **Under the sheet**, a button for each player who is not in the deal.
- **With three or four players** the dialog is wider and the table of players is in two columns, so
  that the button that offers the deal stays on the screen. Each player has a side. Each thing on it
  says who it goes to, and what could be added is under a heading for each of the others, which
  opens onto the Negotiation actions as before. A player who may be left out has a cross.
- **Once it is offered**, everyone sees who has accepted and who has still to.
- **A deal of two** looks as it did.

**Left as it was.** One player has the floor at a time, and nobody but them can change a deal: a
rival who wants it different refuses it and offers their own.

**Checks.**

- Campaign tests (`summit.test.ts`, 9 new): who may be brought in and left out; what may be added;
  an exchange round three that no two of them could make; the order they are asked in; one refusal;
  a rival with no part; three supplies with no agents; full slots; and what is refused. One each in
  `magnate.test.ts`, for the objective, and two in `advocates-demand.test.ts`, for the consents.
  The thirty whole games now bring others into deals.
- Web tests (`summit.test.ts`, 5 new): every option drawn, the sides and headings, the crosses, who
  has accepted, and the consents of a deal of three.
- Games recorded on the code before this change: 440, with 11,642 deals in them, replay the same.
  180 Summits played by the same seeds on both, with the Advocate's and the Magnate's cards in play,
  ask the same questions and end the same.
- 36 random campaigns to the end of Act III, with deals of three and four in them, replay the same.
- In the browser, with real clicks: a third player brought in, an exchange round three drawn up,
  offered, accepted by each and carried out; the sheet at 1440x900, 1280x720, 1024x768 and phone
  size, with long player names too.

## 61. Done with a Summit

Players of joined games asked to wait less where several could act at once. A Summit waits the most.
The floor goes round until everyone has passed in a row, so even one that nobody wants needs an
answer from each player in turn.

**The source.** The campaign rulebook (p17) has everyone negotiate freely. Once nobody is, the
caller asks for more and counts down from five, and the Summit ends if nobody starts. It has no
floor and no order of passing: those are this game's way of asking (section 16). Asking everyone at
once whether they have anything to offer is closer to it.

**As built** (`summit.ts`).

- **"I'm done"** is beside the Pass at the floor. It passes now and for the rest of the Summit: the
  floor goes over a player who is done and counts them as having passed. The Summit still ends when
  everyone has passed in a row.
- **Before the floor reaches them**, the others are asked whether they are done or stay in, all at
  once (`Ask.also`, [17](17-multiplayer.md) section 7d). They are asked from the moment
  the Negotiations open until they answer or have the floor, whatever else is being asked. So a
  Summit nobody wants has one wait, and not one for each player.
- **A player who is done still answers** what is put to them: a deal, a consent, or peace in their
  systems. They still make room for what they are given.
- **They may come back.** A deal offered to them can be refused outright, or refused and rejoined
  with. A rival who wants a deal different refuses it and offers their own (section 60), and one who
  is done could not otherwise.
- On one screen nobody is asked early, as questions are taken one at a time. The bots pass as they
  did.

**What it saves.** Counting each change of the player asked, with each player saying they are done
as soon as they have no more deals to offer: 13 Summits in saved games played by people go from 53
waits to 28, ten of them having no deal at all. In 2,294 Summits of random play, which deals far
more, it is a third fewer. Offered at the floor alone, it saved a tenth, and nothing where there
was no deal.

**No rules version is taken.** It adds an option at the floor and one to a question already asked,
and the early question is beside the first and never instead of it. Every journal replays as it
did, and a game in progress has it once its players reload.

**On screen.** A player who is done has a tag in the table of players. Saying so, and coming back,
is a line in the log.

**Left as it was.** A player drawing up a deal keeps it as others answer, but cannot use Undo past
another player's answer, as anywhere. Each action in the deal still has its own way out.

**Checks.** `summit.test.ts` in the campaign: who is asked and when, whom the floor passes over, the
way back, what is refused, and 180 Summits with the answers in any order. In the web app,
`summit.test.ts` for the dialog and `at-once.test.ts` for a joined game: two answers at the same
moment, a deal kept as another answers, the floor arriving as a player says so, and who is told.
