# Campaign saves

**Generated — do not edit.** Rebuild with `npm run saves:campaign`.

Each file is a real campaign game played into a Summit, so every position here is one the
rules can reach. Load one with **Load** on the start screen or in the top bar. The four seats
are one browser, as the campaign has no bots.

The `-fates` games have red as the Steward and yellow as the Founder. The others have no
fates, and more Favors, Captives and Trophies at the table.

| Save | Parked on | Seed | Actions in |
| --- | --- | ---: | ---: |
| `summit-offer-council.json` | yellow may call a Summit from the Imperial Council, before its decision | 14 | 561 |
| `summit-offer-event.json` | red may call a Summit after an Event, before the dice | 47 | 510 |
| `summit-offer-council-fates.json` | red may call a Summit from the Imperial Council, before its decision | 9 | 414 |
| `summit-offer-event-fates.json` | blue may call a Summit after an Event, before the dice | 11 | 338 |
| `summit-call-to-order-fates.json` | red's Call to Order | 9 | 415 |
| `summit-deal-drafted-fates.json` | red drawing up a deal with yellow: three actions in it, one that a later one depends on | 9 | 420 |

The engine cannot load these, as it does not know the campaign, so its own replay test
passes this folder by. `packages/campaign/test/saves-replay.test.ts` replays them.
