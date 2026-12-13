# Campaign saves

**Generated — do not edit.** Rebuild with `npm run saves:campaign`.

Each file is a real campaign game played into a Summit or onto one of an event's stops, so
every position here is one the rules can reach. Load one with **Load** on the start screen or
in the top bar. The four seats are one browser, as the campaign has no bots.

The `-fates` games have red as the Steward and yellow as the Founder. The others have no
fates, and more Favors, Captives and Trophies at the table. The `crises-` games are stopped
on a step of the Crises: press Continue to see the next one. `crises-heavy-fates` is the one
to step through a whole event with: Blight Crises that damage and destroy, ships the Imperial
ships shield, and two Vox cards in the Court.

`edicts-demand.json` is stopped on the Edicts' Imperial Demand: press Continue for the
Imperial Action, and any question it asks first.

The `magnate-` games have red as the Steward and blue as the Magnate. The `advocate-` games
have red as the Steward and blue as the Advocate. The `caretaker-` games have red as the
Steward and blue as the Caretaker. The `partisan-` games have red as the Steward and blue as
the Partisan. The `admiral-` games have red as the Partisan and blue as the Admiral. The
`believer-` games have red as the Steward and blue as the Believer.

`act-end.json` has red as the Steward, yellow as the Magnate, blue as the Advocate and white
as the Admiral. Any choice ends Act I. Each player then chooses a fate for Act II, and the
Game Over screen shows each Resolution card and each fate chosen. `act-choose-fate.json` is
the same game on the first of those choices.

| Save | Parked on | Seed | Actions in |
| --- | --- | ---: | ---: |
| `summit-offer-council.json` | red may call a Summit from the Imperial Council, before its decision | 14 | 580 |
| `summit-offer-event.json` | red may call a Summit after an Event, before the dice | 54 | 400 |
| `summit-offer-council-fates.json` | red may call a Summit from the Imperial Council, before its decision | 50 | 311 |
| `summit-offer-event-fates.json` | blue may call a Summit after an Event, before the dice | 17 | 508 |
| `summit-call-to-order-fates.json` | red's Call to Order | 50 | 312 |
| `summit-deal-drafted-fates.json` | red drawing up a deal with yellow: three actions in it, one that a later one depends on | 50 | 317 |
| `crises-dice.json` | stopped on the event dice, rolled for the Crises, for red to send on | 50 | 535 |
| `crises-blight.json` | stopped on the Blight Crisis in 4-Gate, for red to send on | 50 | 537 |
| `crises-court.json` | stopped on a Court Crisis, Blight Looms, for red to send on | 15 | 221 |
| `crises-heavy-fates.json` | stopped on the event dice with the most ahead of them: 9 ships hit, 2 of them destroyed, in 6 systems, and 2 Vox cards in the Court, for blue to send on | 50 | 476 |
| `edicts-demand.json` | stopped on the Imperial Demand of A Policy of Peace, after 4 lines of it, for red to send on | 2 | 290 |
| `magnate-league-gain.json` | blue, the Magnate, has declared an ambition: the Merchant League may gain 2 resources (5 on it now) | 30 | 344 |
| `magnate-summit-export.json` | blue, the Magnate, has the floor in a Summit's Negotiations, with 3 resources to export | 3 | 38 |
| `magnate-summit-trade.json` | blue, the Magnate, has the floor in a Summit's Negotiations, with 7 resources on the Merchant League to trade | 30 | 385 |
| `magnate-fate-crisis.json` | stopped on the event dice, with 6 resources on the Merchant League for its Fate Crisis to discard | 5 | 474 |
| `advocate-recover.json` | blue, the Advocate, is at a Move with Guild Investigators' Recover on offer (2 Court cards to attach to) | 46 | 531 |
| `advocate-prelude.json` | blue, the Advocate, is at a Prelude with 2 Guild card Prelude action(s) open under Guild Overseers | 60 | 253 |
| `advocate-attached.json` | red may secure a Court card with a Guild card attached to it | 40 | 609 |
| `caretaker-awaken.json` | blue, the Caretaker, is at an Influence with Golem Beacon's Awaken on offer | 4 | 112 |
| `caretaker-spend.json` | blue is at a Prelude with 4 Awake Golem(s) to spend | 4 | 121 |
| `caretaker-place.json` | blue chooses which of 3 rivals a spent or discarded Golem goes to | 4 | 122 |
| `caretaker-stone.json` | blue, the Caretaker, has ended their turn with Stone-Speakers: 4 Golem(s) with rivals to take | 4 | 250 |
| `partisan-spy.json` | blue, the Partisan, is at an Influence with Informants' Spy on offer | 1 | 43 |
| `partisan-return.json` | red chooses which of 4 tied cards to give blue back for Informants | 51 | 313 |
| `partisan-seize.json` | blue, the Partisan, may seize by Provoking Outrage with 5 resource type(s) | 1 | 85 |
| `admiral-alone.json` | blue, the Admiral, is at a Move with Imperial ships to move alone | 39 | 119 |
| `admiral-foundry.json` | blue, the Admiral, resolves Use Imperial Foundries at a starport with ships to replace | 54 | 309 |
| `believer-teach.json` | blue, the Believer, is at an Influence with Spreading the Faith's Teach on offer | 3 | 26 |
| `believer-lead.json` | blue may lead a Faithful card on its Zeal or its Wisdom side | 3 | 110 |
| `believer-disciples.json` | blue, the Believer, has led a Faithful card and declaring Tyrant gains one more action pip with Faithful Disciples | 3 | 111 |
| `act-end.json` | the last choice of Act I: any choice resolves the fates | 9 | 544 |
| `act-choose-fate.json` | the choice of fate for Act II, yellow's first | 9 | 545 |

The engine cannot load these, as it does not know the campaign, so its own replay test
passes this folder by. `packages/campaign/test/saves-replay.test.ts` replays them.
