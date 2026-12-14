# 25. Flagships

Status: **proposed 2026-12-14.** A design for the implementation sessions. No code is written.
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
| Crisis hits | Blight Crises only: fresh ships, then the board right to left | Campaign: wherever a Crisis deals hits to a player's ships, the board follows the fresh ships: Armor from the right, then Upgrades from the right. The Court's Crises too, which the reference leaves a stub. |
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
| `raidDice(state, attacker, enemy, s)` | `offerGather` | `true`: raid dice may be collected as if the defender had a building here. `false`: none may be. |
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

## 7. Not known, and rulings to make

Each has a default so work is not held. The publisher's FAQ and errata were not searched for
Flagship entries; the session that builds G1 should, since decision 6 of [24](24-act-two-frame.md)
makes them the rule.

1. **Where the Flagship is placed.** The rulebook says the back of the board describes setup, and
   the project has no image of it. Default, the reference's: any system holding the player's
   pieces, or any gate if they have none.
2. **Annexing with a Flagship.** Tyrant's Authority replaces a rival's building with a Loyal one
   in a building slot. The rule bars building Loyal buildings on the map and excepts lore that
   builds outside slots. Default: barred. *Inference* from the wording; no ruling found.
3. **Ship Crane.** The rulebook's line reads as two ships a turn in the Flagship's system; the aid
   card and the reference read it as two at the Flagship. Default: two at the Flagship, so a
   controlled Free starport in the same system builds a third.
4. **A destroyed board piece as a Trophy.** The rulebook is silent. Default: yes, as any destroyed
   defending piece is (p14), and as the reference has it.
5. **Armor left over an empty Upgrade slot** after the Intermission destroys a damaged Upgrade
   under a fresh Armor. The rulebook is silent. Default, the reference's: it stays, and the
   Upgrade may be built again under it.
6. **The Free supply running out** during the swap. Default: swap while pieces last, in an order
   the player picks, and return the rest to the reserve.
7. **Control Array and cities at gates.** The rulebook says any cities in the cluster; the
   reference leaves out cities in the cluster's gate. Default: the rulebook.
8. **Control Array under the Imperial Truce.** The Truce bars a regent from taxing a rival regent
   where Imperial ships stand. Default: the Truce wins, as a bar does over a permission.
9. **Slipstream Drive and a regent's Imperial ships.** "Other ships from your Flagship" in the
   reference includes whatever the player may move. Default: the Imperial Movement law applies to
   this move as to any.
10. **Mirror Plating on a lone Flagship without a Defense Array.** It adds an intercept face and
    there is nothing to deal the hits. Default, the reference's: no hits.
