# 25. Flagships

Status: **proposed 2026-12-14; G1 built 2026-12-15** (section 6.1); **G2 built 2026-12-16**
(section 6.2); **G3 built 2026-12-16** (section 6.3); **G4 built 2026-12-16** (section 6.4). G5
is not built.
The project owner decided on 2026-12-13 that Flagships are built early, before the four fates that
use them (the Pathfinder, the Hegemon, the Planet Breaker and the Pirate). On 2026-12-14 they
accepted two points this design raised: the hooks of one rule area land in the PR that first uses
them (section 4), and a development-only option grants a Flagship before any Flagship fate exists
(section 6). The act frame Flagships sit in is [24](24-act-two-frame.md).

How to read it: **Verified** means read in the source at main `e41eaa0` on 2026-12-14.
**Inference** means my conclusion, to be confirmed by the session that builds it. Rules are
paraphrased from the campaign rulebook p22-25. "The reference" is the reference implementation's
source, which has a complete Flagship in about 290 lines of rules across 16 files.

## 1. The rules in brief

- A fate's setup gives a player a Flagship: a piece on the map and a board with six **Upgrade**
  slots and an **Armor** slot above each. Every Loyal city and starport the player has on the map
  is replaced with a Free one of the same kind.
- The Flagship is a fresh Loyal ship that cannot be removed from the map.
- The player no longer builds cities and starports on the map. They build them on the board, as
  Upgrades and Armor, while the Flagship is at a planet of the type the slot shows. Armor needs
  its Upgrade built and fresh. A repair may be spent on a board piece.
- They build one ship a turn at the Flagship, however many starports are on the board.
- Board pieces are not buildings on the map: no tax, no shipyard, no catapult, no Outrage and no
  ransack when one is destroyed, and a Summit cannot cede them.
- Attacking, the Flagship collects a die for each fresh starport on the board, and board pieces
  take hits as ships do. Defending, they take hits as buildings do. Armor is hit before its
  Upgrade. The Flagship does not intercept without a Defense Array. A rival may collect raid
  dice against a Flagship player only where they have buildings or their Flagship.
- In a Crisis the Flagship takes hits only when the player has no other fresh ship in the system:
  on the rightmost Armor, then the rightmost Upgrade.
- An Upgrade works fresh or damaged. Ship Crane: two ships a turn. Defense Array: intercept hits
  equal to the fresh starports on the board. Slipstream Drive: once a turn in the Prelude, a
  catapult move of the Flagship alone or of other ships from it. Control Array: from a gate, tax
  any city in the cluster as if Loyal, with no captive. Tractor Beam: an attacker collects no
  raid dice. Hull: nothing of its own.
- Lore (p25): a card that checks for Loyal buildings in a system counts board pieces as being in
  the Flagship's system unless it says "on the map"; a card that builds outside building slots
  still builds on the map; a card that improves Loyal ships improves the Flagship; a card that
  collects dice for Loyal ships gives the Flagship a die per fresh starport.

## 2. The data model

### 2.1 A piece kind of its own

`Piece` gains `Flagship`, as vocabulary only, the way `Blight` is: "no rule in this package
places or reads one, so a base game never holds any" (`ids.ts`, verified). One figure per player,
`figureId(faction, 'Flagship', 1)`, placed in a `system:` location when the player gains it and
in no reserve before that.

The alternative is an ordinary `Ship` figure that the campaign marks as the Flagship. The
rulebook's wording leans that way, since it calls the Flagship a ship and lists exceptions. It is
not taken, for three reasons:

1. **It cannot be removed, and here that holds by construction.** A rule that damages,
   destroys, scraps or picks a ship tests for the piece kind `Ship`. A search found 29 such tests
   in the engine's rules and 19 in the campaign, and none can select a `Flagship`. With a marked
   ship, each of those, and each one written later, would need an exception, and a missed one
   destroys the Flagship. (The search was for the test's usual spellings. The last PR's sweep
   also covers rules that take every figure of a color in a system, which no test of kind
   guards.)
2. **Battle's defaults come out right.** The engine's dice, its interception and its ship-hit
   targets all read `battleFleet`, which is the color's `Ship` figures (verified, `battle.ts`). A
   `Flagship` is in none of them, which is the rule: no die for the piece itself, no
   interception, and no hit on the piece.
3. **The supply stays at 15 ships.** The Flagship is its own piece in the box. A marked ship
   would need a sixteenth figure that must never reach the reserve.

The cost is the other direction: each place where the Flagship counts as a ship must say so.
Section 3 lists them. The reference made the same choice (lists named `ships` and `shiplikes`),
and its four known gaps are all places that read `ships` where the rule wanted both. Section 6's
last PR is a sweep for exactly those.

What already works with no change, verified:

- `present(state, color, s)` is true for any figure, so the Flagship is a Loyal piece for every
  rule that asks for one (a build site, a regent's Presence Law).
- `enemiesAt` reads every figure, so a system holding only a rival's Flagship can be attacked.
- `shipHitTargets` offers a piece that is neither ship nor building only if `hitsToHarm` names
  it, and the campaign's `hitsToHarm` names Blight alone.

### 2.2 The board is twelve locations

Location ids are an open union of strings (`ids.ts`). The campaign adds twelve per Flagship
player, registered when the Flagship is gained:

```ts
export const SLOTS = ['slipstream', 'tractor', 'control', 'defense', 'crane', 'hull'] as const  // left to right
export const BoardSlot = {
  upgrade: (f: FactionId, slot: Slot): LocationId => `flagship:${f}:${slot}:upgrade`,
  armor: (f: FactionId, slot: Slot): LocationId => `flagship:${f}:${slot}:armor`,
}
const BUILT_AT: Record<Slot, { upgrade: Resource | 'any'; armor: Resource | 'any' }> = {
  slipstream: { upgrade: 'Fuel', armor: 'Relic' },
  tractor: { upgrade: 'Relic', armor: 'Weapon' },
  control: { upgrade: 'Psionic', armor: 'Material' },
  defense: { upgrade: 'Weapon', armor: 'Psionic' },
  crane: { upgrade: 'Material', armor: 'Fuel' },
  hull: { upgrade: 'any', armor: 'any' },
}
```

The table matches the rulebook (p25), the board art in `assets/images/flagship-panel.webp`, and
the reference.

A slot holds one ordinary `City` or `Starport` figure from the player's reserve. Either kind may
go in any slot. Built means the location is not empty; damaged means the figure is in
`state.damaged`, as for any piece. No new state.

What follows with no code, verified:

- **Resource slots open.** `citiesInReserve` reads the reserve, so a city on the board has left
  it and opens a slot, as a city on the map does.
- **No tax, shipyard, catapult, raid target, Outrage or cession.** Each of those reads
  `Location.system(s)`, and a board piece is not in one.
- **Repair is offered.** `offerRepair` lists the player's damaged figures wherever they are. Only
  its label needs help (section 4).
- **Trophies.** `performHit` sends a destroyed piece to the taker's Trophies by id, whatever its
  location.

### 2.3 Queries

In a new `packages/campaign/src/flagship.ts`: `flagshipOf(state, f)`, `flagshipSystem(state, f)`,
`boardPieces(state, f)`, `hasUpgrade(state, f, slot)` (built, fresh or damaged),
`freshBoardStarports(state, f)`, and `isShiplike(id)` (a `Ship` or a `Flagship`). The campaign's
`shipsOf` and `freshShips` keep meaning ordinary ships.

Turn limits use `state.usedThisTurn`, the list the once-a-turn cards use (`partisan.ts`) and the
turn's end clears (`turn.ts`), both verified: one marker for the Slipstream Drive and one for each ship built
at the Flagship.

## 3. Rule by rule

"Hook" is an engine `RuleHooks` entry. New ones are in section 4. "Campaign" is code in the
campaign package, in the wrap-the-base-result style `movement.ts` and `raid.ts` use.

| Rule | The reference | Here |
| --- | --- | --- |
| Gain a Flagship: place it, swap Loyal buildings for Free | One setup action; the player picks a system with their pieces, or any gate if they have none | Campaign: `gainFlagship(state, f, start, then)` asks for the system, swaps each building keeping its damage and its Cloud City mark (`state.unslotted`), places the piece, registers the board, places the starting pieces. |
| Counts toward control | `shiplikes` in the control count | Existing hook `ruleValue`: fresh ships plus one where the Flagship stands. A regent's command value is unchanged. |
| Moves as a ship | In the movable list | Campaign, on the Imperial escort pattern: a fleet leaving the Flagship's system is asked whether the Flagship goes too, and existing hook `moveExtras` offers the Flagship alone. Catapult legs go by the engine's `offerMoveMore`, which takes any group of figures. |
| Cannot be removed | Left out of each hit and scrap list | By construction (2.1). An invariant test backs it. |
| No Loyal buildings on the map | Map building options cleared; Gate Stations, Gate Ports and Cloud Cities kept | New hook `mayBuildInSlots`. |
| Build on the board | Options added to Build | New hook `buildExtras`, and a campaign action. Planet type from `planetResource`. Placed damaged where anyone else controls the system, the base rule (7.2.2). |
| Armor needs a fresh Upgrade | In the option test | The same. |
| Repair a board piece | Any damaged board piece, anywhere | By construction; new hook `pieceLabel` for its name. |
| One ship a turn at the Flagship | The piece is a shipyard, blocked after one | Campaign action through `buildExtras`, counted in `usedThisTurn`. |
| Ships at Free starports the player controls | Also offered | Existing hook `mayUseStarport`, already the campaign's rule. |
| Attack dice | Ships plus fresh board starports | New hook `battleDice`. It also lets a lone Flagship with a fresh starport attack. |
| Board hit as ships when attacking | In the self-hit list, forced once ships run out | New hook `alsoHit`, role `attacker`. |
| Board hit as buildings when defending | In the building-hit list | `alsoHit`, role `defender`. Ship hits reach the board only when no ship is left, which is the engine's existing overflow from ship hits to building hits. |
| Armor before its Upgrade | An Upgrade may be picked once its Armor is gone | `alsoHit` returns, per slot, the Armor if there is one and the Upgrade if not. Hits are assigned one at a time and the targets are recomputed after each, so no ordering state is needed. |
| No interception without a Defense Array | Adds the board's fresh starports | New hook `interceptHits`. Other defending ships intercept as they do now. |
| Raid dice limit, Tractor Beam | Two tests in dice collection | New hook `raidDice`. |
| No Outrage or ransack for a board city | Outrage only where the city stood in a system | Engine: `performHit` marks a city razed only if it stood in a system. Every city hit in a base game does. |
| Crisis hits | Blight Crises only: fresh ships, then the board right to left | Campaign: wherever a Crisis deals hits to a player's ships, the board follows the fresh ships: Armor from the right, then Upgrades from the right. No Crisis but the Blight's deals any in the cards built so far (section 6.4). |
| Summit: board pieces are not ceded | By its data model | By construction; confirmed in the sweep. |
| Intermission: damaged board pieces destroyed | Yes | Campaign: `repairAndDestroy` also sweeps the board. Its "Blight and no ships" test counts a Flagship as a ship, which the reference does not. |
| Elimination | A Flagship is a fleet | New hook `hasFleet`. Without it the base rule gives a Flagship player 3 ships at the end of every turn in which they have no ordinary ship on the map, since their starports are on the board and not on the map. |
| Ship Crane | The Flagship's cap is 2 | The same (ruling 3 in section 7). |
| Defense Array | Intercept hits | `interceptHits`. |
| Slipstream Drive | Two free Prelude moves, once a turn | Existing hook `preludeExtras`, which the Golems use. The move is the campaign's, catapult included, as the Imperial fleet's move alone is. |
| Control Array | Cities of the cluster's planets taxable from the gate, no captive | Existing hooks `mayTax` and `taxCaptures`. `offerTax` already scans every system. |
| Tractor Beam | No raid dice | `raidDice`. |
| Lore, p25 | Partly; Force Beams, Hidden Harbors, Gate Ports and Galactic Rifles ignore the board | The last PR, card by card. |

## 4. New extension points in the engine

docs/23 section 3 allows a base rule "a hook that the base game also uses, with the base value as
its default". Eight hooks and two small changes. Each is absent in a base game, and `undefined`
is the base rule.

| Hook | Asked by | Meaning |
| --- | --- | --- |
| `hasFleet(state, faction)` | The end-of-turn rule in `turn.ts` (`fleetOnMap`) | `true`: this player is not swept off the map, whatever the count says. |
| `mayBuildInSlots(state, faction, s)` | `offerBuild` | `false`: no city or starport in a building slot here, annexing included (ruling 2). Cloud Cities and the gate builds are not slot builds and stay. |
| `buildExtras(state, faction, then)` | `offerBuild` | A mode's own Build options, as `moveExtras` is for Move. |
| `pieceLabel(state, id)` | `offerRepair`, `hitAsk`, and the log lines beside them | How a mode names a piece that is not on the map: "Ship Crane Armor". |
| `battleDice(state, faction, s)` | `offerGather`, `canBattle`, the declare and system offers | Dice this color collects beyond one per ship of its fleet. A battle may be declared where fleet plus this is above zero. |
| `raidDice(state, attacker, enemy, s)` | `offerGather` | `'open'`: raid dice may be collected as if the defender had a building here. `'buildings'`: only with buildings here, however few are on the map. `'none'`: none may be. (Designed as `true` and `false`; section 6.4 says why there are three.) |
| `interceptHits(state, defender, s)` | `resolveRoll` | Hits an interception deals beyond one per fresh ship of the defending fleet. |
| `alsoHit(state, color, s, role)` | `offerAssign` | More pieces that take hits for this color: with its ships when `role` is `attacker`, with its buildings when `defender`. |

The two changes: `Piece` gains `Flagship`, and `performHit` tests where a destroyed city stood.

**The check for each PR that touches the engine** is the one docs/23 names: `npm run same-seed`
against main, unchanged for base and Leaders & Lore games.

**A deviation from docs/23, accepted by the project owner.** docs/23 says each extension point is
its own PR. Here the hooks of one rule area land in the PR that first uses them, with the same
check, so that no hook lands unused.

## 5. The screen

- **The map.** The Flagship in its system, with its own art (`assets/images/figure/*-flagship.webp`
  exists for the four colors). The system's tip names it.
- **The board.** `flagship-panel.webp` (1186 by 363) with the player's board in
  `PlayerBoards.tsx`, each piece drawn in its slot, tipped when damaged.
- **Asks go on the board and the map**, as the project's rule has it: a Build lights the slots
  that can be built now, a Repair the damaged pieces, a hit assignment the pieces that can take
  it, and the Flagship's moves are picked on the map.
- **The log** names board pieces by slot.

Each is checked with real pointer clicks in a tab at `http://[::1]:5173`.

## 6. The PRs

Serial, each on updated main, after F5 of [24](24-act-two-frame.md). Checks are in addition to
the full test run and the typecheck.

**A Flagship before any Flagship fate.** No fate grants one until the PRs after these, so the
browser needs another way in. A development option the project owner accepted,
`CampaignSetup.dev.flagships`, gives the
named players a Flagship at the end of Act I's setup, with starting pieces. It sits beside the
frame's development option, shows in development builds only, and is removed when the fourth
Flagship fate lands. Tests call `gainFlagship` on a state and do not need it.

| # | PR | Checks |
| --- | --- | --- |
| G1 | **The piece and the board.** `Flagship` in the vocabulary; `hasFleet`; `flagship.ts` with the model, the queries and `gainFlagship`; control through `ruleValue`; the Intermission's two changes and the frame's fleet check and Blight step reading `isShiplike`; the development option; the piece on the map and the board on screen. | Same-seed unchanged. The swap: each Loyal building becomes a Free one of its kind in place, damage and Cloud City mark kept, and the cities are back in the reserve. The Flagship alone controls an empty system and loses it to two fresh rival ships. A Flagship player with no other ship is not given 3 ships at the end of their turn, and a player without one still is. A damaged board piece is destroyed in the Intermission and a fresh one stays. A lone Flagship keeps buildings from the Blight sweep. In the browser: the board and the piece drawn for a save built with the option. |
| G2 | **Building.** `mayBuildInSlots`, `buildExtras`, `pieceLabel`; the board build; the ship a turn at the Flagship; Ship Crane. | Same-seed unchanged. No map city or starport is offered to a Flagship player, and a Cloud City still is. Each of the twelve slots is offered at its planet type and nowhere else; Hull at any planet and at no gate. Armor is offered only over a fresh Upgrade. A piece built where a rival controls arrives damaged. A built city opens a resource slot. One ship a turn at the Flagship, two with a Ship Crane, damaged or not, and the count clears at the turn's end. A ship is still built at a controlled Free starport. Repair names the piece. In the browser: build and repair by clicking the board. |
| G3 | **Moving, and the two Upgrades that are not battle.** The Flagship with a fleet and alone; catapult legs; the Slipstream Drive; the Control Array. | The Flagship goes or stays as answered when a fleet leaves. Alone, it moves one system and runs on through gates from a controlled Free starport. Control follows it. A regent's Imperial escort question is still asked. Slipstream: once a turn, Prelude only, Flagship alone or other ships from its system, no Upgrade no offer. Control Array: from a gate, each city of the cluster is offered once, no captive taken, and nothing is offered from a planet. In the browser: both moves by clicking the map. |
| G4 | **Battle.** `battleDice`, `raidDice`, `interceptHits`, `alsoHit`, the razed test; the Defense Array and the Tractor Beam; Crisis hits. | Same-seed unchanged. Dice: ships plus fresh board starports, a damaged starport adds none, and a lone Flagship with none cannot declare. Attacking: a self-hit may go to the board while ships remain and must once none do. Defending: building hits reach the board; ship hits reach it only when no other ship is left. Armor before its Upgrade in every case. A destroyed board piece is a Trophy and raises no Outrage and no ransack; a destroyed map city still does both. Interception: none from a lone Flagship; the board's fresh starports with a Defense Array; other ships as before. Raid dice: offered against a Flagship with no buildings there, refused with a Tractor Beam. The rulebook's two examples (p23, p24) as tests. A Crisis: fresh ships first, then Armor from the right, then Upgrades from the right. In the browser: one battle each way, hits assigned by clicking the board. |
| G5 | **Lore and the sweep.** Each lore card against p25; the Summit; the edicts; every ship test in the campaign. | A table in the PR: each of the engine's 29 and the campaign's 19 ship tests, and each rule that takes every figure of a color in a system, whether a Flagship counts there, and why. A test for each that changes. Force Beams, Hidden Harbors and Gate Ports count board pieces at the Flagship's system; Galactic Rifles gives a die per fresh board starport; Sprinter Drives moves the Flagship again; Mirror Plating adds its face. Cede Control cannot take a board piece and counts the Flagship as a ship. An invariant checked after every action of the Flagship tests' games and the replayed saves: each Flagship is in a system and never in `damaged`. |

Then the four fates. What each asks of this design:

- `gainFlagship` with starting pieces: Pathfinder, a starport on the Slipstream Drive and a city
  on the Hull; Hegemon, starports on the Defense Array and the Slipstream Drive; Planet Breaker, a
  starport on the Slipstream Drive; Pirate, starports on the Tractor Beam and the Defense Array.
  Read off the four setup cards.
- `flagshipSystem`, for the Pathfinder's searches and the Hegemon's planting.
- The board build with no cost and no planet test, for the Pathfinder's reward.
- Ship counts that leave the Flagship out, for the Hegemon's and the Pirate's fleet steps.

Act III's Resettle clears the twelve locations and swaps the piece for a ship. Nothing here is in
its way.

### 6.1 The piece and the board, as built (PR G1)

`packages/campaign/src/flagship.ts` holds the model of section 2, the queries of section 2.3 and
`gainFlagship`. What differs from the sections above, and what was found on the way:

- **The back of the board was found** (an image on a fan site of card images; paraphrased here,
  none of its text copied). It gives four steps: place the Flagship in a system with the player's
  Loyal pieces; replace every Loyal city and starport on the map with a Free one of its kind;
  flip the board and set it under the player board; take the aid card. So the piece goes down
  first and the swap follows, which is why a system holding only a building of theirs is
  offered. This settles ruling 1.
- **`gainFlagship(state, faction, start, then)`** asks one question, `campaign/flagship-place`,
  answered on the map. Its answer places the piece, swaps the buildings, registers the twelve
  locations, places the fate's starting pieces fresh, and asks the player to settle their
  resources if the returned cities cover a slot that holds one. It throws for a player who has a
  Flagship already.
- **The swap keeps what a building was.** Damage moves to the Free building, and so does the
  mark of a Cloud City (`state.unslotted`), so it still stands beside the slots.
- **The Free supply cannot run out.** The rulebook's Empty Supply rule (p15) says to use a proxy
  piece when a Free building must be placed and the supply has none. The swap makes one. This
  replaces ruling 6's default.
- **A slot's location has a rule**: it takes the player's own cities and starports and refuses
  everything else, so a later PR cannot put a ship or a rival's piece there by mistake.
- **`Flagship` is in a list of its own**, `MODE_PIECES` in the engine's `ids.ts`, beside
  `NPC_PIECES`. It is not an NPC piece: it belongs to a player.
- **`hasFleet`** is the one hook of section 4 that landed. The other seven wait for the PRs that
  use them. Same-seed was run against main for it.
- **Control** is one line in the campaign's `ruleValue`: where a player's Flagship stands, their
  fresh ships plus one. A regent commanding Imperial ships there still holds the system by
  command, which is checked first.
- **Routing.** `flagship.ts` exports `perform`, and `module.ts` asks it from the list the fates'
  own actions go through (`FATES_OWN`). Act I's setup now ends through a named action,
  `campaign/setup-complete`, so the development option can run before it.
- **The development option** is `dev.flagships`, a list of seats. Each gains a Flagship when
  setup ends, in turn order, with `DEV_START`: the Pathfinder's starting pieces, a starport on
  the Slipstream Drive and a city on the Hull. Naming a seat nobody plays throws. The new-game
  screen offers it for the first seat, in development builds only.
- **`BUILT_AT`** (section 2.2) is not in the file yet. Nothing in G1 reads it, and G2 adds it
  with the build that does.
- **The Intermission** logs the board pieces it destroys on a line of their own, only at a table
  with a Flagship: "damaged Flagship Upgrades and Armor destroyed: red's Ship Crane".
- **The screen.** The piece is drawn in its system with its own art. A system's tip shows it
  beside its player's fresh ships and counts it in the order. The board is drawn under what a
  player holds, on the full board and the compact ones: the printed panel, the player's piece in
  each slot built, the damaged art for a damaged one, and the slot names again on top. It is not
  yet clickable. The deploy's art trim does not touch the six images it reads.
- **Two saves**, `flagship-place.json` on the question and `flagship-board.json` in the first
  chapter after it.

What a Flagship could not do after G1: build, which is G2 (section 6.2), move, which is G3
(section 6.3), or take hits, which is G4 (section 6.4). Until G4 a battle declared against a system
holding only a Flagship rolled, and its hits found no piece to take them.

**Raids, until G4.** After the swap a Flagship player has no Loyal building on the map, and the
base rule lets a rival collect raid dice anywhere against such a player. The Flagship rule is
narrower (p24): only where a building or the Flagship defends. So until `raidDice` landed with
G4, a Flagship player's ordinary ships could be raided in systems away from the Flagship, which
the rulebook does not allow. It was reachable only under the development option.

**The publisher's FAQ and errata were searched** for Flagship entries, as section 7 asked. None
changes G1. For the later PRs:

- A city on a Flagship board cannot be freed (Song of Freedom). The build has this already, since
  the card reads a system's cities.
- A Flagship is a Loyal ship for a card that asks for one.
- A card that counts buildings on the map does not count board pieces.
- A card that destroys buildings at planets of a type does destroy the Upgrades and Armor of a
  Flagship standing at one.
- The errata reworded two objectives to say "on the map", with the note that Upgrades and Armor
  now count as in the Flagship's system for more purposes. **This bears on section 2.2**, where a
  board piece is in no system and so is invisible to every rule that reads a system. That
  remains right as the default, and G5's sweep must list each rule where the publisher now
  counts them, as it already does for the lore cards of p25.

A fan site's FAQ, which marks itself as mostly unofficial, says a player with no Loyal piece on
the map places 3 ships at a gate and the Flagship with them. The build offers any gate and
places no ships. The Intermission gives such a player 3 ships before any fate sets up, so this
is only reached by a player whose supply had none.

### 6.2 Building, as built (PR G2)

Three hooks of section 4 landed, each read by `offerBuild` or `offerRepair` in the engine's
`standard-actions.ts`, and the campaign answers them in `CAMPAIGN_HOOKS`. Same-seed was run
against main for them. The rules are in `flagship.ts`, under "Building".

- **`mayBuildInSlots`** is `false` for a player with a Flagship, in every system. `offerBuild`
  then offers no city or starport in a building slot and no Tyrant's Authority annex. It still
  offers a Cloud City, the gate builds, and every ship: at a Free starport the player controls,
  and by Tool Priests. This is ruling 2 as built.
- **`buildExtras`** adds a mode's options to the Build's own, before the Guild cards'
  alternatives and Cancel. A Build with nothing of its own to offer is still asked when a mode
  adds something, which is a Flagship player's case at a planet with no starport.
- **`pieceLabel`** names a piece for a Repair: the option reads "Repair Hull Armor" and the log
  "red repaired the Hull Armor". A piece on the map is named as before. The hit assignment reads
  the same hook from G4 on.
- **`BUILT_AT`** is the table of section 2.2, read off the board: the planet type each of the
  twelve slots is built at. **`openSlots(state, faction)`** applies it. A slot is open when the
  Flagship stands at a planet of its type, or at any planet for the Hull's two; never at a gate.
  A slot is built in once. Armor is open only over an Upgrade that stands and is fresh.
- **Two actions.** `campaign/flagship-build` places a city or a starport from the player's
  supply in a slot, either kind in any slot, and only the kind the supply still has is offered.
  `campaign/flagship-ship` places a ship in the Flagship's system. Each is one Build, as a ship
  at a starport is.
- **Built damaged** where anyone else controls the Flagship's system, the base rule (7.2.2),
  read before the piece lands. "Anyone else" is a rival and also the Empire, for an Outlaw. A
  regent on their own turn commands the Imperial ships beside their Flagship, so they hold the
  system and build fresh. The log says who: "(damaged: white controls 6-Crescent)".
- **Hidden Harbors** keeps the ship built at the Flagship fresh, as it does a ship built at a
  starport. This is the one lore card read ahead of G5, because the build would otherwise
  contradict the card for whoever holds it.
- **A city on the board opens a resource slot** with no code of its own: slots are counted from
  the cities that have left the supply.
- **The ship count** is a mark in `usedThisTurn`, one for each ship built at the Flagship, which
  the turn's end clears with the rest. `shipsLeftAtFlagship` is 1 less the marks, or 2 less the
  marks with anything built on the Ship Crane, damaged or not (p25: an Upgrade works either
  way). Starports on the board build nothing. The count is the Flagship's alone, so a Free
  starport the player controls in the same system builds one more. This is ruling 3 as built.
- **The screen.** Both questions belong to the map's surface, and the Flagship's board answers
  them beside it. On a Build, each open slot of the player's own board is ringed and holds a
  button for each kind they may build there, a city and a starport; one click builds. The ship
  is a ring on the Flagship's system, as a ship at a starport is, and where the system also has
  a Free starport the two are told apart in the choice: "Ship at your Flagship" and "Ship at the
  Free starport". On a Repair, a damaged piece on the board is itself the button. The bar under
  the map says where to click and holds Cancel. Only the board of the player being asked is
  clickable, and only for the client that may answer.
- **Two saves.** `flagship-build.json` is on a Build with the Ship Crane and the Hull Armor
  open. `flagship-repair.json` is on a Repair of a piece built damaged: the Flagship is placed
  in the system a rival's fleet shares, and its player's ships and their Imperial escort leave
  before the Build, so the rival controls it.

The rulebook's example on p22 is a test: a Ship Crane built at a Material planet a rival
controls arrives damaged, and its Armor is open at a Fuel planet only once the Crane is repaired.

What a Flagship still could not do after G2: move, which is G3 (section 6.3), or take hits, which
is G4 (section 6.4). The raid gap of section 6.1 stood until G4.

### 6.3 Moving, as built (PR G3)

No new hook. The rules are in `flagship-move.ts`, and the campaign answers the existing hooks
`moveExtras`, `preludeExtras`, `mayTax` and `taxCaptures` for them in `CAMPAIGN_HOOKS`. The
engine changed in two small ways, so same-seed was run against main although the table above
does not ask for it: three functions of `standard-actions.ts` are exported (`canCatapult`,
`endsCatapult`, `gatePortsCapture`), so that the Flagship's own move reads the same tests a
fleet's does, and a Tax option says "capture an agent" only where the tax takes one (below).

**With a fleet.** The base rules move a number of ships and never name one, and the Flagship is
not a `Ship`, so no fleet holds it. When ships are about to leave the system it stands in, their
player is asked a second question after "how many?": bring the Flagship, or leave it. The base
move is then made untouched and the Flagship is set down beside the ships. This is the Imperial
escort's pattern, and the escort's question comes after it.

**Alone.** "Only your Flagship" is one more answer to a fleet's "how many?" from its system.
Where its player has no ships beside it, the Move offers the Flagship's move itself, to each
system next to it, and one confirming question follows. It moves one system. It runs on when a
ship would: it left a system with a starport its player may use, which for a Flagship player is
a Free starport in a system they control (p15), since the starports on its board launch nothing
(p22). The run's further legs are the base rules' catapult legs for a group of one piece.

**A catapult run.** A run drops pieces at a gate and picks none up. So each further leg of a run
the Flagship is with asks again: the leg's "how many?" has "Only your Flagship", and ships that
go on are followed by "bring it or leave it". A Flagship left at a gate is out of the run. A run
of one ship is asked "how many?" where the base rules would send the ship on unasked, since the
Flagship may be the one to go.

**What its own move shares with a ship's.** The starport that launches a run and the gate that
ends one, by the engine's own tests and so by the campaign's laws on them (the Empire's control,
an outlaw's, Blight). Gate Ports' toll on a move into a rival's gate. A move with a fleet pays
the toll once, as the fleet's move.

**Control follows it** with no code of its own: control counts where the piece stands (G1).

**A regent's Imperial escort** (`movement.ts`). The Flagship is a fresh Loyal ship (p22), so it
is one of the Loyal ships the Imperial Movement law counts. Brought with a fleet it lets one more
Imperial ship come, and moved alone it may bring one. The question is asked after the Flagship's,
on every leg. Imperial Officers' holder, who moves Imperial ships with none of their own, finds
that move in the Flagship's question where the Flagship stands without their ships, so the map
still has one move for each system and destination.

**The Slipstream Drive.** In the Prelude, beside what the slots buy, once a turn: a mark in
`usedThisTurn`, set when the move is made and not before, so backing out of either question
spends nothing. It costs no pip and no resource, as the rulebook names no cost for it. It asks where to, among the systems next to the Flagship, and then who goes: a
row for each number of the player's ships there, and one for the Flagship alone. The move is a
Catapult move with no starport, as the Seeker Golem's is, so its first leg is a catapult leg and
the run goes on by the base rules. The Upgrade works damaged, as every Upgrade does. Ruling 9 as
built: ships that go are a fleet like any other, so a regent is asked which Imperial ships come
along. The Flagship launched "alone" takes none, on any leg.

**The Control Array.** `controlArrayReaches(state, faction, s)`: the Upgrade is built, fresh or
damaged, the Flagship stands in a gate, and `s` is in that gate's cluster. Where it reaches,
`mayTax` lets the player tax a city, a rival's and a Free one alike, and `taxCaptures` says no
captive is taken. The Tax scans every system already, so each city is offered once, and one
taxed this turn is not offered again. Ruling 7 as built: the gate is in its own cluster, so a
city in the gate is reached (one stands there by Gate Stations). Ruling 8 as built: the Truce is
tested first, so a rival regent's city beside Imperial ships is not offered. Where the player
controls the city's system with no truce in the way, the tax is an ordinary one and takes its
captive, which is how Imperial Authority's "(Don't take Captives.)" is read.

**The Tax label.** `offerTax` wrote "capture an agent" on every rival's city. It now writes it
only where the tax takes a captive. That also corrects the label of an Empath's Bond tax and of
an Imperial Authority one, which took none and said they did.

**The screen.** All of it is on the map, in the move's own gestures. A Flagship without its
player's ships is an origin to click, as a fleet is. The ship picker draws the Flagship as a
piece in its rows: a row of its own for "Only your Flagship", and for "bring it or leave it" two
rows, the ships with it and the ships without. The Slipstream Drive is a card in the Prelude's
tray; chosen, the map rings the Flagship's system, and once that is clicked the systems next to it,
as a move does. The picker then has a row for each number of ships and one for the Flagship. (It
first lit the destinations at once, since there is one origin, and they were taken for more places
to leave from. Changed in G4.) The Control Array's cities are rung where they stand, as any city to
tax is.

**Two saves.** `flagship-move.json` is at a Move with the Flagship, three of its player's ships,
an Imperial ship and a Free starport they control in one system. `flagship-slipstream.json` is
that game a step earlier, in the Prelude. `flagship-repair.json` was rebuilt: its ships leave
the Flagship behind, which is now an answer in its journal.

Readings made here, each the nearest to the rulebook's words:

- **"Flagship alone" under the Slipstream Drive takes no Imperial ship.** The card gives two
  moves, the Flagship alone or other ships, and an Imperial ship beside it is another ship. On
  an ordinary Move the Flagship is a Loyal ship moving, and an Imperial ship may go with it.
- **"Other ships from your Flagship" are the player's own**, with the escort the law allows.
  Imperial Officers' holder is not offered Imperial ships alone by the Drive.
- **The Flagship question is asked only of a Flagship that could go**: of its own player, where
  it stands with the ships that leave, and on a further leg only while it is with the run.

Left for G5, with the lore: the Seeker Golem's launch does not take a Flagship, and Sprinter
Drives does not move it again.

What a Flagship still could not do after G3: take hits, which is G4 (section 6.4).

### 6.4 Battle, as built (PR G4)

The four hooks of section 4, asked by `rules/battle.ts` and answered in `laws.ts` from the
queries in `flagship.ts`. The Crisis is in `events.ts`.

**The dice.** `battleDice` answers a number where the player's Flagship stands, one for each
fresh starport on its board, and nothing anywhere else. That difference is used: a number, 0
included, says that something which no hit removes stands there for that side. So a Flagship
player always has an attacking ship left to raid with (`stillAttacking`), while a battle may be
declared only where ships and dice together come to more than none.

**The hits.** `alsoHit` names the pieces a hit may land on now: each slot's Armor, or its Upgrade
where there is no Armor. The engine offers them with the attacker's ships and with the defender's
buildings, one hit at a time, and asks again after each, so an Upgrade comes on offer the moment
its Armor is gone. Ship hits reach the board only through the rule the engine had, that hits with
no ship left to land on become building hits. The Flagship itself is never offered.

**A destroyed piece** goes to the Trophies of the player who takes it. Only a city that stood in
a system counts as razed, so one from a board brings no Outrage and no ransack. Where no player
takes it (Free or Blight defenders), it goes back to its own supply, as a ship does. A city back
in the supply covers a resource slot again, so a battle that sent one home settles the attacker's
slots before the raid, and a Crisis settles them after its stop. Only a battle that sent one home
does: a base game's player can come to a battle with a resource in a covered slot, left there by the
Trophies that went home at the chapter's end, and the base rules leave it to their next gain
([15](15-remaining-work.md) section 1).

**Interception.** `interceptHits` adds the board's fresh starports where a Defense Array is built,
fresh or damaged. The forecast the dice window shows reads the same number.

**Raid dice.** Designed as a yes or a no, the hook has three answers. The base limit has a second
way in, a defender with no building on the map, and the rulebook's limit for a Flagship (p24)
leaves it out. A plain "no" away from the Flagship would also have taken the one die Raider
Exosuits gives, which is the card's own and not the limit's. So the answer is `'buildings'` away
from the Flagship, which closes the second way in and leaves the cards alone, and `'none'` is kept
for the Tractor Beam, which closes everything.

**A regent's question.** A regent with ships of their own beside Imperial ships is asked whether to
attack with them or alone (`regent-battle.ts`). A Flagship with a fresh starport on its board can
attack alone, so its player is asked with no ordinary ship there. One without collects no dice of
its own and is not asked.

**A Crisis.** The fresh ships take hits first, then the board, from the rightmost Armor to the
leftmost and then the Upgrades the same way, then the damaged ships. A fresh piece takes two hits
and a damaged one takes one. A Flagship is a ship there for the purpose of having a Crisis at all:
Blight beside a lone Flagship is struck, and with nothing on the board the log says nothing was
hit. Of the Crises in the game so far only the Blight's deals hits to ships. The Court's five and
the Merchant League's do not, so the design's "the Court's Crises too" has nothing to apply to.

**The screen.** The battle window draws the Flagship in its player's force and its board under it,
from the dice to the last hit. The pieces a hit may land on are ringed there and clicked there. A
piece damaged on the board is drawn on the board alone, and one destroyed joins the force's row as
an empty silhouette, since its slot is empty. The prompts say where the hits may go and what the
dice were counted from. The board's drawing moved to a file of its own (`FlagshipPanel.tsx`), as
two screens use it. The Blight Crisis window says what the board took by the name of each slot,
and how many pieces are left on it.

**Two saves.** In `flagship-attack.json` red chooses dice with a Flagship, two ships and three
fresh starports on the board. In `flagship-defend.json` a rival has rolled against red: hits to
take from a Defense Array, more hits than red's ship can take, a building hit, and a Hull under its
Armor.

Readings made here, each the nearest to the rulebook's words:

- **Hits that run past the last defending ship** may go to the board or to a building the player
  has in the system, as the attacker chooses. The rulebook names the board alone, and says its
  pieces are hit as buildings are.
- **A damaged ship in a Crisis waits until the board is empty.** The Flagship takes hits where no
  other *fresh* ship is left, and it is a fresh ship itself, so it comes before the damaged ones.
- **A Railgun Arrays volley** is a hit on the attacker, so the board takes it as it takes a
  self-hit.
- **An Armor over an empty Upgrade slot** (ruling 5) can be hit.

Left for G5, with the lore: what each card that reads fresh ships, fresh starports or buildings in
a system makes of a Flagship and its board. Those met in battle are Railgun Arrays' holder
defending with a Flagship alone, Hidden Harbors, Galactic Rifles' dice, Mirror Plating, Seeker
Torpedoes, Repair Drones and Predictive Sensors.

## 7. Not known, and rulings to make

Each has a default so work is not held. The publisher's FAQ and errata were searched for Flagship
entries when G1 was built; section 6.1 has what they say.

1. **Where the Flagship is placed.** *Settled by the back of the board (section 6.1):* a system
   holding the player's Loyal pieces. With none on the map, the reference's fallback is kept: any
   gate.
2. **Annexing with a Flagship.** Tyrant's Authority replaces a rival's building with a Loyal one
   in a building slot. The rule bars building Loyal buildings on the map and excepts lore that
   builds outside slots. Default: barred. *Inference* from the wording; no ruling found. *Built
   so in G2 (section 6.2).*
3. **Ship Crane.** The rulebook's line reads as two ships a turn in the Flagship's system; the aid
   card and the reference read it as two at the Flagship. Default: two at the Flagship, so a
   controlled Free starport in the same system builds a third. *Built so in G2 (section 6.2).*
4. **A destroyed board piece as a Trophy.** The rulebook is silent. Default: yes, as any destroyed
   defending piece is (p14), and as the reference has it. *Built so in G4 (section 6.4).*
5. **Armor left over an empty Upgrade slot** after the Intermission destroys a damaged Upgrade
   under a fresh Armor. The rulebook is silent. Default, the reference's: it stays, and the
   Upgrade may be built again under it. A hit may land on it (section 6.4).
6. **The Free supply running out** during the swap. *Settled by the rulebook's Empty Supply rule
   (p15, section 6.1):* a proxy piece is used, so every building is swapped.
7. **Control Array and cities at gates.** The rulebook says any cities in the cluster; the
   reference leaves out cities in the cluster's gate. Default: the rulebook. *Built so in G3
   (section 6.3).*
8. **Control Array under the Imperial Truce.** The Truce bars a regent from taxing a rival regent
   where Imperial ships stand. Default: the Truce wins, as a bar does over a permission. *Built
   so in G3 (section 6.3).*
9. **Slipstream Drive and a regent's Imperial ships.** "Other ships from your Flagship" in the
   reference includes whatever the player may move. Default: the Imperial Movement law applies to
   this move as to any. *Built so in G3 (section 6.3), with the Flagship launched alone taking no
   Imperial ship.*
10. **Mirror Plating on a lone Flagship without a Defense Array.** It adds an intercept face and
    there is nothing to deal the hits. Default, the reference's: no hits.
