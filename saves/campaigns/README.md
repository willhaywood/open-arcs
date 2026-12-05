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

The `magnate-` games have red as the Steward and blue as the Magnate. The `advocate-` games
have red as the Steward and blue as the Advocate. The `caretaker-` games have red as the
Steward and blue as the Caretaker. The `partisan-` games have red as the Steward and blue as
the Partisan. The `admiral-` games have red as the Partisan and blue as the Admiral. The
`believer-` games have red as the Steward and blue as the Believer.

`act-end.json` has red as the Steward, yellow as the Magnate, blue as the Advocate and white
as the Admiral. Any choice ends Act I, and the Game Over screen shows each Resolution card.

| Save | Parked on | Seed | Actions in |
| --- | --- | ---: | ---: |
| `summit-offer-council.json` | white may call a Summit from the Imperial Council, before its decision | 59 | 509 |
| `summit-offer-event.json` | red may call a Summit after an Event, before the dice | 6 | 267 |
| `summit-offer-council-fates.json` | yellow may call a Summit from the Imperial Council, before its decision | 38 | 338 |
| `summit-offer-event-fates.json` | white may call a Summit after an Event, before the dice | 38 | 565 |
| `summit-call-to-order-fates.json` | yellow's Call to Order | 38 | 339 |
| `summit-deal-drafted-fates.json` | yellow drawing up a deal with red: three actions in it, one that a later one depends on | 38 | 344 |
| `crises-dice.json` | stopped on the event dice, rolled for the Crises, for blue to send on | 14 | 281 |
| `crises-blight.json` | stopped on the Blight Crisis in 3-Gate, for white to send on | 15 | 490 |
| `crises-court.json` | stopped on a Court Crisis, Blight Looms, for white to send on | 15 | 322 |
| `crises-heavy-fates.json` | stopped on the event dice with the most ahead of them: 6 ships hit, 3 of them destroyed, in 5 systems, and 2 Vox cards in the Court, for white to send on | 26 | 390 |
| `magnate-league-gain.json` | blue, the Magnate, has declared an ambition: the Merchant League may gain 2 resources (4 on it now) | 4 | 332 |
| `magnate-summit-export.json` | blue, the Magnate, has the floor in a Summit's Negotiations, with 3 resources to export | 3 | 38 |
| `magnate-summit-trade.json` | blue, the Magnate, has the floor in a Summit's Negotiations, with 6 resources on the Merchant League to trade | 4 | 401 |
| `magnate-fate-crisis.json` | stopped on the event dice, with 6 resources on the Merchant League for its Fate Crisis to discard | 21 | 440 |
| `advocate-recover.json` | blue, the Advocate, is at a Move with Guild Investigators' Recover on offer (3 Court cards to attach to) | 26 | 911 |
| `advocate-prelude.json` | blue, the Advocate, is at a Prelude with 3 Guild card Prelude action(s) open under Guild Overseers | 23 | 446 |
| `advocate-attached.json` | blue may secure a Court card with a Guild card attached to it | 35 | 442 |
| `caretaker-awaken.json` | blue, the Caretaker, is at an Influence with Golem Beacon's Awaken on offer | 7 | 57 |
| `caretaker-spend.json` | yellow is at a Prelude with 1 Awake Golem(s) to spend | 7 | 414 |
| `caretaker-place.json` | blue chooses which of 3 rivals a spent or discarded Golem goes to | 7 | 147 |
| `caretaker-stone.json` | blue, the Caretaker, has ended their turn with Stone-Speakers: 1 Golem(s) with rivals to take | 7 | 437 |
| `partisan-spy.json` | blue, the Partisan, is at an Influence with Informants' Spy on offer | 1 | 45 |
| `partisan-return.json` | white chooses which of 3 tied cards to give blue back for Informants | 1 | 47 |
| `partisan-seize.json` | blue, the Partisan, may seize by Provoking Outrage with 5 resource type(s) | 1 | 78 |
| `admiral-alone.json` | blue, the Admiral, is at a Move with Imperial ships to move alone | 39 | 356 |
| `admiral-foundry.json` | blue, the Admiral, resolves Use Imperial Foundries at a starport with ships to replace | 9 | 303 |
| `believer-teach.json` | blue, the Believer, is at an Influence with Spreading the Faith's Teach on offer | 2 | 490 |
| `believer-lead.json` | blue may lead a Faithful card on its Zeal or its Wisdom side | 3 | 325 |
| `believer-disciples.json` | blue, the Believer, has led a Faithful card and declaring Keeper gains one more action pip with Faithful Disciples | 8 | 319 |
| `act-end.json` | the last choice of Act I: any choice resolves the fates | 2 | 558 |

The engine cannot load these, as it does not know the campaign, so its own replay test
passes this folder by. `packages/campaign/test/saves-replay.test.ts` replays them.
