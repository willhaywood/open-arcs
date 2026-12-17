# Campaign saves

**Generated — do not edit.** Rebuild with `npm run saves:campaign`.

Each file is a real campaign game played into a Summit or onto one of an event's stops, so
every position here is one the rules can reach. Load one with **Load** on the start screen or
in the top bar. The four seats are one browser, as the campaign has no bots.

Every seat has a fate, as in every game (docs/24 decision 2); the table lists them. A game
that names fates for some seats gives the rest the first fates nobody holds. The `crises-`
games are stopped on a step of the Crises: press Continue to see the next one.
`crises-heavy-fates` is the one to step through a whole event with: Blight Crises that damage
and destroy, ships the Imperial ships shield, and two Vox cards in the Court.

`edicts-demand.json` is stopped on the Edicts' Imperial Demand: press Continue for the
Imperial Action, and any question it asks first.

The `magnate-`, `advocate-`, `caretaker-`, `partisan-`, `admiral-` and `believer-` games have
blue as that fate. The `admiral-` games have no Steward, so the Admiral is the First Regent.

The `act-end` and `act-choose-fate` games are set up with the development option that deals
the whole set of fates for Act II, built or not: a table of four is otherwise dealt one each.
In `act-end.json` any choice ends Act I. Each player then chooses a fate for Act II, and the
game stops between the acts. `act-choose-fate.json` is the same game on the first of those
choices.

The `act-two-` games are set up with the same option, and the fates not built for Act II are
played inert: no setup and no objective. `act-two-begin.json` is stopped
between the acts, on Begin Act II; `act-two-chapter-one.json` is the same game in Act II's first
chapter.

The `blight-speaker-` games are set up with the same option, and a player dealt the Blight
Speaker, a fate built for Act II, chose it. The table's fates are Act I's: the "Parked
on" column names who plays the Blight Speaker. `blight-speaker-setup.json` is its Act II setup,
on the first ship to scrap. In `blight-speaker-spawn.json` its player is at a Build with Spore
Ships' Spawn among the card actions.

The `pirate-` games are games of two, which go on into Act II with no option, the Pirate one of
the fates dealt. `pirate-setup.json` is the Pirate's setup: click a system for its
Flagship, and fresh ships go to the gates of the clusters with no ship of theirs.
`pirate-stash.json` is the Pirate's question after a steal, in a dialog: the Hoard or the open
slot. In `pirate-fleet.json` the Pirate chooses dice where only the Pirate Fleet opens raid
dice; the raid after takes resources only, one for each damaged defending ship.

The `pathfinder-` games are games of three, which go on into Act II with no option, and a player
dealt the Pathfinder chose it. `pathfinder-setup.json` is its setup's secret question, asked of
the player to its right: on one screen, pass it to them first, then click a planet for the
Portal. In `pathfinder-search.json` the Pathfinder is at a Prelude with Uncovering Clues on
offer, Clues already on the map: spend a resource to search the Flagship's planet.

The `hegemon-` games are games of four, which go on into Act II with no option, each player
dealt one of the four fates built for it. `hegemon-setup.json` is the Hegemon's setup, after
the replenish to 6 ships at its Flagship: click a ship to scrap, at the Flagship or in the
supply, four times. In `hegemon-plant.json` the Hegemon is at a Prelude with Planting Banners on
offer at its Flagship's planet. In `hegemon-song.json` it is at a Build with Call Bodies among
the card actions and Banners on the map: click a Banner's planet for 2 fresh ships, or Move
between planets with Banners as if they were adjacent.

The `planet-breaker-` games are games of three, which go on into Act II with no option, and a
player dealt the Planet Breaker chose it. `planet-breaker-setup.json` is its setup: click a
system for its Flagship, with a Hammer Fragment on each of the six planets of the symbol rolled.
In `planet-breaker-repair.json` the Planet Breaker is at a Repair with Repair Hammer among the
card actions: click a Fragment in a system it controls to take it and place a fresh ship there.
`planet-breaker-sycophants.json` is Sycophants' offer after the Planet Breaker provoked
Outrage: click a planet of that type for 2 fresh ships, or Decline. In
`planet-breaker-prelude.json` it is at a Prelude with Sycophants' 3 ships among the Guild
abilities.

The other `planet-breaker-` saves are one game of three that reached the Planet Hammer. They
record rules version 6, as a new game does: a game begun under the older rules keeps the Planet
Hammer inert (docs/11 section 7). In `planet-breaker-prepare.json` the Planet Breaker is at a
Build with Prepare among the card actions: click it, then a planet it controls for the Hammer
token. In `planet-breaker-break.json` it is at a Battle with Break World among the card actions,
on a later turn. `planet-breaker-rivals.json` is the question each rival with ships there is
asked next: battle the Planet Breaker first, or Decline. `planet-breaker-broken.json` is the
first question after the break, with the Broken World on the map, its buildings on the card and
the Refugees card of its type in the Court. In `planet-breaker-resettle.json` a rival holding a
Refugees card is at a Build with Resettle on offer: click it, then a planet of its type.

The `flagship-` games are set up with the development option that gives red a Flagship when
setup ends, as no fate that grants one is built yet. `flagship-place.json` is on the question
that asks: click a system with red's pieces. `flagship-board.json` is the same game in the first
chapter, with the Flagship on the map, red's buildings turned Free, and a starport and a city
on red's Flagship board. `flagship-build.json` is that game at red's first Build: click a lit
slot of the Flagship board for a city or a starport, or the Flagship's system for a ship.
`flagship-repair.json` has the Flagship in the other system, which a rival controls once red's
ships have left it: the Armor red built there arrived damaged, and a click on it repairs it.
`flagship-move.json` is the `flagship-board.json` game at a Move: click the Flagship's system
and then a destination, and the ship picker has a row for each number of ships and one for the
Flagship alone. Ships that leave are followed by a second question, whether the Flagship goes
with them, and then by the Imperial ship there, which red, a regent, may bring. Moved to the
gate, the Flagship runs on, as red controls the Free starport it leaves.
`flagship-slipstream.json` is that game a step earlier, in red's Prelude: the Slipstream Drive
is in the tray, and catapults the Flagship alone or other ships from its system, once a turn.
`flagship-attack.json` and `flagship-defend.json` are battles in other games, with the same
option. In the first red chooses dice: roll some assault dice, and a self-hit may go on a ship
or on the Flagship board in the battle window. In the second a rival has rolled against red:
place their own hits, then the ones on red's ship, and the rest go on red's Flagship board,
where the Hull is open once its Armor is gone.

| Save | Fates | Parked on | Seed | Actions in |
| --- | --- | --- | ---: | ---: |
| `summit-offer-council-fates.json` | red Steward, yellow Founder, blue Magnate, white Advocate | white may call a Summit from the Imperial Council, before its decision | 12 | 229 |
| `summit-offer-event-fates.json` | red Steward, yellow Founder, blue Magnate, white Advocate | white may call a Summit after an Event, before the dice | 17 | 250 |
| `summit-call-to-order-fates.json` | red Steward, yellow Founder, blue Magnate, white Advocate | white's Call to Order | 12 | 230 |
| `summit-deal-drafted-fates.json` | red Steward, yellow Founder, blue Magnate, white Advocate | white drawing up a deal with red: three actions in it, one that a later one depends on | 12 | 235 |
| `crises-dice.json` | red Steward, yellow Founder, blue Magnate, white Advocate | stopped on the event dice, rolled for the Crises, for yellow to send on | 21 | 440 |
| `crises-blight.json` | red Steward, yellow Founder, blue Magnate, white Advocate | stopped on the Blight Crisis in 1-Arrow, for red to send on | 28 | 535 |
| `crises-court.json` | red Steward, yellow Founder, blue Magnate, white Advocate | stopped on a Court Crisis, Blight Looms, for red to send on | 4 | 158 |
| `crises-heavy-fates.json` | red Steward, yellow Founder, blue Magnate, white Advocate | stopped on the event dice with the most ahead of them: 5 ships hit, 3 of them destroyed, in 4 systems, and 2 Vox cards in the Court, for white to send on | 48 | 349 |
| `edicts-demand.json` | red Steward, yellow Founder, blue Magnate, white Advocate | stopped on the Imperial Demand of A Policy of Peace, after 4 lines of it, for blue to send on | 2 | 414 |
| `magnate-league-gain.json` | red Steward, yellow Founder, blue Magnate, white Advocate | blue, the Magnate, has declared an ambition: the Merchant League may gain 2 resources (5 on it now) | 30 | 341 |
| `magnate-summit-export.json` | red Steward, yellow Founder, blue Magnate, white Advocate | blue, the Magnate, has the floor in a Summit's Negotiations, with 4 resources to export | 37 | 405 |
| `magnate-summit-trade.json` | red Steward, yellow Founder, blue Magnate, white Advocate | blue, the Magnate, has the floor in a Summit's Negotiations, with 7 resources on the Merchant League to trade | 30 | 392 |
| `magnate-fate-crisis.json` | red Steward, yellow Founder, blue Magnate, white Advocate | stopped on the event dice, with 6 resources on the Merchant League for its Fate Crisis to discard | 37 | 426 |
| `advocate-recover.json` | red Steward, yellow Founder, blue Advocate, white Magnate | blue, the Advocate, is at a Move with Guild Investigators' Recover on offer (4 Court cards to attach to) | 5 | 456 |
| `advocate-prelude.json` | red Steward, yellow Founder, blue Advocate, white Magnate | blue, the Advocate, is at a Prelude with 3 Guild card Prelude action(s) open under Guild Overseers | 13 | 453 |
| `advocate-attached.json` | red Steward, yellow Founder, blue Advocate, white Magnate | white may secure a Court card with a Guild card attached to it | 52 | 317 |
| `caretaker-awaken.json` | red Steward, yellow Founder, blue Caretaker, white Magnate | blue, the Caretaker, is at an Influence with Golem Beacon's Awaken on offer | 4 | 112 |
| `caretaker-spend.json` | red Steward, yellow Founder, blue Caretaker, white Magnate | blue is at a Prelude with 4 Awake Golem(s) to spend | 4 | 121 |
| `caretaker-place.json` | red Steward, yellow Founder, blue Caretaker, white Magnate | blue chooses which of 3 rivals a spent or discarded Golem goes to | 4 | 122 |
| `caretaker-stone.json` | red Steward, yellow Founder, blue Caretaker, white Magnate | blue, the Caretaker, has ended their turn with Stone-Speakers: 4 Golem(s) with rivals to take | 4 | 250 |
| `partisan-spy.json` | red Steward, yellow Founder, blue Partisan, white Magnate | blue, the Partisan, is at an Influence with Informants' Spy on offer | 1 | 43 |
| `partisan-return.json` | red Steward, yellow Founder, blue Partisan, white Magnate | yellow chooses which of 3 tied cards to give blue back for Informants | 20 | 195 |
| `partisan-seize.json` | red Steward, yellow Founder, blue Partisan, white Magnate | blue, the Partisan, may seize by Provoking Outrage with 5 resource type(s) | 1 | 88 |
| `admiral-alone.json` | red Partisan, yellow Founder, blue Admiral, white Magnate | blue, the Admiral, is at a Move with Imperial ships to move alone | 28 | 269 |
| `admiral-foundry.json` | red Partisan, yellow Founder, blue Admiral, white Magnate | blue, the Admiral, resolves Use Imperial Foundries at a starport with ships to replace | 10 | 185 |
| `believer-teach.json` | red Steward, yellow Founder, blue Believer, white Magnate | blue, the Believer, is at an Influence with Spreading the Faith's Teach on offer | 3 | 26 |
| `believer-lead.json` | red Steward, yellow Founder, blue Believer, white Magnate | blue may lead a Faithful card on its Zeal or its Wisdom side | 3 | 110 |
| `believer-disciples.json` | red Steward, yellow Founder, blue Believer, white Magnate | blue, the Believer, has led a Faithful card and declaring Tyrant gains one more action pip with Faithful Disciples | 3 | 111 |
| `act-end.json` | red Steward, yellow Magnate, blue Advocate, white Admiral | the last choice of Act I: any choice resolves the fates | 9 | 544 |
| `act-choose-fate.json` | red Steward, yellow Magnate, blue Advocate, white Admiral | the choice of fate for Act II, yellow's first | 9 | 545 |
| `act-two-begin.json` | red Steward, yellow Magnate, blue Advocate, white Admiral | the stop between Acts I and II, with red the Pacifist, yellow the Pirate, blue the Blight Speaker, white the Pathfinder | 1 | 684 |
| `act-two-chapter-one.json` | red Steward, yellow Magnate, blue Advocate, white Admiral | Act II's first chapter, yellow's first question, with red the Pacifist, yellow the Pirate, blue the Blight Speaker, white the Pathfinder | 1 | 697 |
| `blight-speaker-setup.json` | red Steward, yellow Magnate, blue Advocate, white Admiral | blue, the Blight Speaker, is at its Act II setup: 2 ships to scrap, then the fleet to replenish | 1 | 688 |
| `blight-speaker-spawn.json` | red Steward, yellow Magnate, blue Advocate, white Admiral | white, the Blight Speaker, is at a Build with Spore Ships' Spawn on offer (8 system(s) to Spawn in, 14 to go) | 2 | 643 |
| `pirate-setup.json` | red Steward, yellow Founder | yellow, the Pirate, is at its Act II setup: a system for its Flagship (6 offered) | 1 | 323 |
| `pirate-stash.json` | red Steward, yellow Founder | yellow, the Pirate, has stolen a resource and has a slot open: the Hoard or the slot | 1 | 497 |
| `pirate-fleet.json` | red Steward, yellow Founder | yellow, the Pirate, choosing dice against red in 1-Crescent, where only the Pirate Fleet opens raid dice (up to 3): the raid after takes resources only, one for each damaged defending ship (1 on the Hoard now) | 5 | 424 |
| `pathfinder-setup.json` | red Steward, yellow Founder, blue Magnate | blue, to the right of red, the Pathfinder, is choosing the Portal's planet in secret (18 planets) | 1 | 433 |
| `pathfinder-search.json` | red Steward, yellow Founder, blue Magnate | red, the Pathfinder, is at a Prelude with Uncovering Clues on offer at 5-Arrow (2 Clue(s) on the map, 7 to go) | 38 | 844 |
| `hegemon-setup.json` | red Steward, yellow Founder, blue Magnate, white Admiral | blue, the Hegemon, is at its Act II setup: 4 ships to scrap, the fleet replenished to 6 at its Flagship | 1 | 437 |
| `hegemon-plant.json` | red Steward, yellow Founder, blue Magnate, white Admiral | blue, the Hegemon, is at a Prelude with Planting Banners on offer at 2-Arrow (2 Banner(s) on the map) | 2 | 655 |
| `hegemon-song.json` | red Steward, yellow Founder, blue Magnate, white Admiral | blue, the Hegemon, is at a Build with Call Bodies on offer (4 Banners on the map) | 40 | 917 |
| `planet-breaker-setup.json` | red Steward, yellow Founder, blue Magnate | blue, the Planet Breaker, is at its Act II setup: a system for its Flagship, the 6 Hammer Fragments on the map | 1 | 431 |
| `planet-breaker-repair.json` | red Steward, yellow Founder, blue Magnate | red, the Planet Breaker, is at a Repair with Repair Hammer on offer at 2-Crescent (4 of 6 Fragments taken) | 31 | 788 |
| `planet-breaker-sycophants.json` | red Steward, yellow Founder, blue Magnate | red, the Planet Breaker, has provoked Outrage: Sycophants' 2 fresh ships at a planet of that type, or Decline | 2 | 600 |
| `planet-breaker-prelude.json` | red Steward, yellow Founder, blue Magnate | blue, the Planet Breaker, is at a Prelude with Sycophants' 3 ships on offer | 1 | 445 |
| `planet-breaker-prepare.json` | red Steward, yellow Founder, blue Magnate | red, the Planet Breaker, holds the Planet Hammer, at a Build with Prepare on offer | 884 | 617 |
| `planet-breaker-break.json` | red Steward, yellow Founder, blue Magnate | red, the Planet Breaker, is at a Battle with Break World on offer at 4-Crescent | 884 | 667 |
| `planet-breaker-rivals.json` | red Steward, yellow Founder, blue Magnate | yellow is asked to battle the Planet Breaker at 4-Crescent before it breaks, or Decline | 884 | 668 |
| `planet-breaker-broken.json` | red Steward, yellow Founder, blue Magnate | 4-Crescent is broken: its Broken World on the map | 884 | 670 |
| `planet-breaker-resettle.json` | red Steward, yellow Founder, blue Magnate | yellow holds Blazeworld Refugees, at a Build with Resettle on offer | 884 | 941 |
| `flagship-place.json` | red Steward, yellow Founder, blue Magnate, white Advocate | red is gaining a Flagship as setup ends: a system with their pieces to place it in (2 offered) | 1 | 8 |
| `flagship-board.json` | red Steward, yellow Founder, blue Magnate, white Advocate | the first chapter, red's first question: red's Flagship in 6-Arrow, with a starport on the Slipstream Drive and a city on the Hull on its board | 1 | 9 |
| `flagship-build.json` | red Steward, yellow Founder, blue Magnate, white Advocate | red at a Build, their Flagship in 6-Arrow, a Material planet: the Ship Crane and the Hull Armor open on its board, a ship at the Flagship and one at the Free starport there | 1 | 13 |
| `flagship-repair.json` | red Steward, yellow Founder, blue Magnate, white Advocate | red at a Repair: their Hull Armor was built damaged, as white controls 6-Crescent with the Flagship alone there | 1 | 20 |
| `flagship-move.json` | red Steward, yellow Founder, blue Magnate, white Advocate | red at a Move, their Flagship in 6-Arrow with 3 of their ships and a Free starport they control: it may go with a fleet, stay, or go alone, and a move to 6-Gate runs on | 1 | 12 |
| `flagship-slipstream.json` | red Steward, yellow Founder, blue Magnate, white Advocate | red's Prelude, their Flagship in 6-Arrow with 3 of their ships: the Slipstream Drive on offer | 1 | 11 |
| `flagship-attack.json` | red Steward, yellow Founder, blue Magnate, white Advocate | red choosing dice against yellow in 3-Arrow: one for each of their 2 ships there and each of the 3 fresh starports on their Flagship board | 47 | 535 |
| `flagship-defend.json` | red Steward, yellow Founder, blue Magnate, white Advocate | yellow with their dice rolled against red in 1-Arrow, where a Flagship stands with 1 ship(s): 3 intercept hits to take, and 3 hits and 1 building hit(s) to place | 60 | 491 |

The engine cannot load these, as it does not know the campaign, so its own replay test
passes this folder by. `packages/campaign/test/saves-replay.test.ts` replays them.
