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
   the campaign cannot be played solo until then.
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
| 6 | Multi-ask continuation | In place; nothing emits it |
| 7 | Bot objective behind an interface | Not done; deferred with campaign bots (decision 4) |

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
  from docs/01), and each slice must be before it is called done. Section 7 says what the check
  changed.
- **How summits ask.** The reference has one multi-ask call site in `game-summit.scala`. Whether
  a summit works on one shared screen has not been checked.

## 7. Slice 0 as built

Start screen: **Game → Campaign (preview)**, two to four players, played by hand on one screen or
over the deployed multiplayer.

**What a game does.** Setup rolls the Empire's two neighboring clusters (one Imperial ship in each
of their eight systems), puts one damaged Blight in each of the other sixteen systems, and rolls
one planet symbol whose planets outside the Empire keep a Free city. Each player then places a
City or a Starport with three ships in a system the Empire holds, in seating order and then in
reverse, taking that planet's resource; Free cities fill the Imperial slots left open. From there
the base turn loop runs unchanged for three chapters, and the game stops with "Act I complete".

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
  closes this.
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
  and 14 Free starports. The reference registers twice each.

**Setup steps the rulebook has and the game does not yet:**

- The campaign Court: its own 15 cards, one lore card a player shuffled in, and the Imperial
  Council as the leftmost card. The base court stands in.
- Event cards in the action deck, the edicts, and the fates.
- **Two players only:** the six resource tokens matching the planets in the Empire's clusters go
  on the ambition boxes. The base game's two-player rule reads out-of-play clusters, and the
  campaign has none, so a two-player campaign has no such tokens.
