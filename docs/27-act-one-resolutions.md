# 27. Act I's Resolution cards and the cards they carry into Act II

Status: **proposed 2026-12-18**, with section 12's rulings settled by the project owner the same
day. A design for the implementation sessions. It follows
[24](24-act-two-frame.md) (the act frame and section 6, Resolution cards as effects),
[25](25-flagships.md) and [26](26-flagship-fates.md), whose decisions stand. Decision 6 holds
throughout: the publisher's errata wins over an older printed image.

How to read it: **Verified** means read in the source at main `f470c40` on 2026-12-18.
**Inference** means my conclusion, to be confirmed by the session that builds it. The cards are
paraphrased from the card notes in `docs/act2-digests/digest-carry-f01-f04.md` and
`digest-carry-f05-f08.md` (kept out of commits), with the official errata and FAQ they record, and
checked against the reference implementation's notes for the same eight fates (`hrf-f01-f04.md`,
`hrf-f05-f08.md`), which build every carried card.

At the Intermission each player resolves their fate's Resolution card: one side for a completed
objective, the other for a failed one. Each side moves cards into the Court deck, out of the game,
into the player's hands, or aside for a later Resolution card, and turns a law or an edict on or
off. Today every side is worked out and logged, and none is applied (`effects.ts`): the cards
they name have no rules. Only the Power lost on a failure is taken. So the way Act I ended
changes nothing in Act II but each player's Power. This document gives the cards their rules and
turns the eight Resolution cards on, one fate at a time.

## 1. What there is to build

All verified.

docs/24 section 6 counted 17 carried card designs. The cards themselves are more: **55 cards in
46 designs**, named by the eight Act I Resolution cards, with copies counted once in the designs.
Six more cards they move already have rules: Dealmakers, Guild Overseers (but for its When
Secured, section 7), Stone-Speakers, Mining Interest, Shipping Interest and Golem Beacon.

Most are printings of Court cards the engine already plays. The campaign already deals ten base
Guild cards under their base ids, with their base rules (`CAMPAIGN_GUILDS`, campaign `court.ts`),
and two of the campaign Court's own Vox cards are printed again in these sets.

| Fate | Cards | Printings of a card with rules | With a Crisis added | New |
| --- | --- | --- | --- | --- |
| Steward | 7 | Council Intrigue (cc12) | | Tax Collectors, Hunter Squads, Imperial Protectors (a law), Empire Falls, 2 Lesser Regents |
| Founder | 8 | 2 Construction Unions (bc05), 2 Admin Unions (bc04) | | Book of Liberation (lore), 3 Political Intrigues |
| Magnate | 8 | Elder Broker (bc23), Relic Fence (bc24), Prison Wardens (bc12), Material and Fuel Cartels (bc03, bc06) | | Weapon, Psionic and Relic Cartels |
| Advocate | 7 | Diplomatic Fiasco (cc13) | Guild Struggle (bc30) | 5 Liaisons |
| Caretaker | 4 | | | 4 Unstable cards |
| Partisan | 10 | 5 Loyal cards (bc01, bc07, bc15, bc19, bc21), Galactic Bards (bc25), Spacing and Arms Union (bc10, bc11) | 2 Outrage Spreads (bc28) | |
| Admiral | 7 | 2 Court Enforcers (bc14) | | Honor Guard, 2 Rogue Admirals, 2 Imperial Defectors |
| Believer | 4 | Secret Order (bc18) | | The Young Light, The Prodigal One, Plot to Kidnap |

So 22 cards need only to be told whose rules they play by, 3 need a Crisis beside a When Secured
that is built, and 30 cards in 25 designs are new. A printing is not always word for word: each
fate's section says where the campaign's text differs from the base card's and what that changes.

## 2. What all eight share

### 2.1 A Resolution applies from the rules version that built it

Verified, and the reason for the rest of the section. A game keeps the rules it began under
(`GameState.rulesVersion`, `RULES_VERSION` in the engine's `index.ts`, now 7). Every game past an
Intermission today recorded its Resolutions as not applied, and its journal answered Act II's
questions on that table. If a side were applied on replay, the Court deck would hold other cards,
the shuffle at Act II's setup would deal another row, and the journal would stop replaying.

So each fate's Resolution card for an act is applied from the rules version its PR introduces,
as `BUILT_FROM` already gates a fate's act (`fate-acts.ts`):

```ts
/** The rules version each fate's Resolution card for an act is applied from. */
const RESOLVED_FROM: Readonly<Partial<Record<FateId, Readonly<Partial<Record<Act, number>>>>>> = {
  partisan: { 1: 8 },
}

export function resolutionApplies(fate: FateId, act: Act, rulesVersion: number): boolean
```

- **Each PR bumps `RULES_VERSION`** and adds its fate. A game begun before the PR plays that fate's
  Resolution as today, logged and not applied, to the end, whenever it reaches the Intermission.
  *Default taken*, as with the fates built for Act II.
- **`ready` goes.** It reads whether a card has an entry in the card table, which is not whether
  its rules are written (Guild Overseers has an entry and no When Secured), and it would turn a
  side on in an old game the day its cards are registered. The version is the gate. A test takes
  its place: for each fate in `RESOLVED_FROM`, every card both sides put into play is in the card
  table, on tables that reach each branch.
- **The Act II Resolutions** (the Blight Speaker and the four Flagship fates) stay unapplied, as
  their cards are Act III's. The gate is per act for that reason.

### 2.2 The effects

Verified against `effects.ts`, `court.ts` and the surveys. `applyEffects` applies a side in order;
each kind needs these changes.

- **`to-court-deck`** works: a card never dealt is placed, one held or in a pile is moved, and the
  setup of Act II shuffles the deck (`dealActCourt`). The comment says a card goes on top; `move`
  puts it at the bottom, which the shuffle makes harmless. Correct the comment.
- **`scrap`** needs no rules: a card scrapped before it was ever in play is only recorded. One
  that is held as lore (Golem Beacon, the Caretaker's) must also leave `state.lores`, or its holder
  keeps Awaken.
- **`gain`** of a Guild card goes to `CourtPile.secured`, as now. Of a lore card (Book of
  Liberation) it goes to `state.lores` and the taken-lore pile, as `performTakeLore` does: a lore
  card in the secured pile would be stealable and would not work.
- **`set-aside`** goes to a pile per fate, `campaign:set-aside:<fate>`, as the Planet Breaker's
  `UNDER_BREAKING_WORLDS` holds cards. Only the fate's next Resolution card reads it, and that is
  reached only by a player who keeps the fate, which no Act I fate can be yet. When the player
  takes another fate, Choose Fate scraps the pile with the rest of the Fate Set, which today it
  only logs (`choose-fate.ts`). The Founder's Unions and the Magnate's Cartels.
- **`law` and `edict`** have no state to change yet. The Steward's PR adds the laws a Resolution
  brings into force (`CampaignState.laws`, empty by default) and the Admiral's adds the edicts one
  takes out of the rules booklet, with a default so that old saves load.
- **`custom`** gets `apply: (state: GameState) => GameState`, as docs/24 planned. The effects are
  not stored in the state, only their descriptions (`Resolution.steps`), so a function is safe. A
  custom step whose cards `resolve` already works out becomes plain effects: the Magnate's
  Interests from the discard, the Advocate's Liaisons by suit, the Caretaker's Unstable cards by
  Golem, the Believer's Faithful cards left in the stack.
- **A new kind, `record`,** for a step that changes nothing the rules read, so that it needs no
  card table entry: Spreading the Faith and Partisan Seizing are scrapped, and each ability
  already ends with its fate (Teach closes once the stack is empty, and Partisan Seizing is the
  Partisan's while they hold the fate).

### 2.3 Printings: a carried card plays by another card's rules

A copy cannot be dealt under the base id: the trackers hold each id once, the campaign already
deals bc05, bc11 and bc23, and two copies of Outrage Spreads, Court Enforcers, Lesser Regent or
Political Intrigue can be in one Court. Each carried card keeps its own id, which is also the art
it is drawn with (`fateCardArt`). Verified.

```ts
interface CourtCard {
  // ...
  /** The card whose rules this printing plays by: a campaign copy of a base or campaign card. */
  readonly printingOf?: string
}

/** The id a card's rules are written under: its own, or the card it is a printing of. */
export function rulesOf(id: string): string
```

- **Every test for a card by its id goes through `rulesOf`.** `hasGuild(state, f, 'bc25')` is
  true for a holder of f06-10. A rule that moves the card itself (the Union taken to the discard)
  needs the held id: a second helper, `heldCard`, returns it. A once-per-turn mark stays on the
  rules id (section 11.1).
- **The call sites** are listed in each fate's section. The surveys found them by the constants
  (`ELDER_BROKER`, `RELIC_FENCE`, `GALACTIC_BARDS`, `SECRET_ORDER`, `UNION_SUITS`, `SHIP_PLACERS`),
  the Guild action table's single `card` per alternative (Trade, Pressgang, Execute, Abduct), the
  Cartel table in `control.ts`, and the campaign Court's switches on its Vox ids.
- **A player may hold two copies** (two Court Enforcers): an alternative is offered once.
- **The ids of alternatives stay** as they are (`trade`, `abduct`): journals store them.
- **No base game changes.** `printingOf` is unset on every base card, so `rulesOf` is the
  identity there. The first PR runs same-seed against main for every base and Leaders & Lore game.

### 2.4 Carried Vox cards

Verified in campaign `court.ts` and `steps.ts`. Sixteen carried Vox cards, in nine designs, have
a Crisis: Council Intrigue, Empire Falls, 3 Political Intrigues, Diplomatic Fiasco, Guild
Struggle, 4 Unstable cards, 2 Outrage Spreads, 2 Imperial Defectors and Plot to Kidnap.

- **They are not added to `CAMPAIGN_VOX`,** which is Act I's deck. A list of their own,
  `CARRIED_VOX`, holds their table entries, and `hasCrisis` reads both, so the dice's stop lists
  them and `performCourtCrises` reaches them. It throws for a card it lists and has not written,
  so each PR adds its cases. The switch reads `rulesOf(card)`.
- **The card id travels with the action.** `done(faction, COUNCIL_INTRIGUE, then)` and
  `done(faction, DIPLOMATIC_FIASCO, then)` name the campaign card, so securing f01-05 would bury
  cc12. They take `action['card']`.
- **Disposal.** `buryFromRow` buries a card from the row with its agents home and the slot refilled.
  Outrage Spreads and Empire Falls discard instead: a twin, `discardFromRow`. Imperial Defectors
  lets its securer choose (section 9).
- **Where a Crisis reads the roll,** it reads `lastEvent`: the symbol (Empire Falls, Political
  Intrigue), the cluster (Imperial Defectors), both (Unstable Seeker, Outrage Spreads, whose
  planet is the one of that symbol in that cluster).
- **The screen** names each Crisis in `CRISIS_RULE` (`apps/web/src/event-step.ts`), keyed by
  `rulesOf`, and the Council Intrigue modal's title follows the card.

### 2.5 The screen between acts, the fate reader and the art

- **The screen between acts** lists each Resolution's steps (`GameOverScreen.tsx`, `FateOutcome`)
  and says they change nothing yet. It reads `Resolution.applied` instead: applied, or "not
  applied: this game began before its cards were built".
- **The fate reader** lists, for each Act I fate, the cards its Resolution card gives or adds,
  with when (`FateInfo.gained` and `toCourt`, as the Planet Breaker's Refugees are listed).
- **The art.** Every carried card's image is in the repo (`assets/images/fNN/`). The deploy trims
  the fate sets to the cards drawn (`.github/workflows/deploy.yml`, twice), and
  `apps/web/test/campaign-art.test.ts` holds its list to `campaignArtFiles`, which reads `gained`
  and `toCourt`. Each PR adds its cards to both.

### 2.6 Saves and checks in each PR

- **Saves.** For each fate, an Act II game in its first chapter after a completed and after a
  failed objective, with the cards where the side put them, and a save at each new question a card
  asks. The save script finds them by seed, as it does Breaking Worlds' (`build-campaign-saves.ts`).
- **Every older save replays** with the same final state and the same question, under the version
  it recorded (`saves-replay.test.ts`, and the games played by hand on file, on main and on the
  branch), and a game recorded under the version before the PR applies nothing.
- **Each card's text is its test's docstring**, as the Court audit's fixes were
  (`docs/20-court-audit.md`).
- **Same-seed** against main where an engine file changes.

## 3. The Partisan (F6)

Both sides, verified against `partisan.ts`. Completed: the 5 Loyal cards to the Court deck, gain
Galactic Bards, scrap the Unions and Outrage Spreads. Failed: scrap the Loyal cards, the other five
to the Court deck, Partisan Seizing scrapped and all their Outrage cleared.

| Card | Rules today | To build |
| --- | --- | --- |
| Loyal Engineers, Pilots, Marines, Empaths, Keepers (f06-05 to 09) | bc01, bc07, bc15, bc19, bc21, the same clause by clause: kept on Outrage, any resource spent as theirs, Outrage ignored for their Prelude, the Marines' 3 ships | entries with `loyal: true`; f06-07 in `SHIP_PLACERS` |
| Galactic Bards (f06-10) | bc25 | the `GALACTIC_BARDS` test and its `usedThisTurn` mark |
| Spacing Union, Arms Union (f06-11, 12) | bc10, bc11 | `UNION_SUITS`. The errata's "no Union already placed by it" holds already: the taken card leaves the played pile |
| Outrage Spreads x2 (f06-13, 14) | bc28's When Secured | the Crisis: every player Provokes Outrage of the rolled planet's type, in initiative order, then the card is discarded |

- **The steps.** Clearing their Outrage is `clearOutrage` over every type, which also returns the
  agents on the slots. Partisan Seizing is a `record`.
- **Rulings.** The rolled planet is the one of the rolled symbol in the rolled cluster, its type
  read by `planetResource`, so a changed type counts and a Broken World keeps its type. *Default.*
  Sycophants' interrupt can fire during the Crisis, as it reads only `usedThisTurn`: confirm in
  the PR that the card allows it. *Inference.*
- **The screen.** Nothing new: the type pick of When Secured is drawn, and the Crisis asks nothing.
- **Size: small to medium.** Eight printings and one Crisis. As the first PR it carries the frame
  of section 2, and the printing table is proved on more cards here than anywhere.

## 4. The Magnate (F3)

Completed: Elder Broker, Relic Fence and Prison Wardens to the Court deck, the 5 Cartels set aside,
Mining and Shipping Interest back from the Court discard. Failed: those three scrapped, the
Cartels to the Court deck. Verified against `magnate.ts`.

| Card | Rules today | To build |
| --- | --- | --- |
| Elder Broker (f03-04) | bc23: Trade with Tax, the Prelude gain | the Prelude's `ELDER_BROKER` test, Trade's `card`. The campaign deals bc23 too, so Act II can hold two |
| Relic Fence (f03-05) | bc24 | its Prelude test and the `usedThisTurn` mark |
| Prison Wardens (f03-06) | bc12: Pressgang, Execute, 3 ships | the two alternatives' `card`, `SHIP_PLACERS` |
| Material, Fuel Cartels (f03-07, 08) | bc03, bc06, word for word | the Cartel table |
| Weapon, Psionic, Relic Cartels (f03-09 to 11) | none | the three resources in the same table |

- **The Cartels as one table** of card to resource, read by `cartelSupply` (`control.ts`), the
  after-scoring discard (`applyCartels`), the Prelude steal, and the no-target discard.
  - The Psionic supply counts toward Empath, and the Relic toward Keeper: a term each in
    `metric` (`ambitions.ts`), and the ambition track draws the count on those rows as it does on
    Tycoon's.
  - **The Weapon Cartel** counts toward no ambition, by its errata: toward Warlord only while War
    Profiteering is in force, which is the Magnate's Act II law, reached only on the completed
    side, where the Cartels are set aside. So the two never meet in Act II. Its supply is still
    the holder's Weapons wherever a rule counts Weapons held (`weaponReach`, whose comment
    already expects it, and Keeper's Solidarity, Honor Guard and Hunter Squads through
    `hasResource`). *Inference, from the Skirmishers FAQ.*
  - The FAQ allows the card to be discarded with nothing to steal, for every Cartel.
- **The Interests** become a plain `to-court-deck` of those in the discard, worked out as now.
  Resolve Fate runs before Clear Court scraps the discard, so the timing holds.
- **Rulings.** Rivals still gain that resource from the supply on the card, and discard only from
  their slots after scoring, as the base Cartels do. A rival's Pirate Hoard is discarded too, from
  rules version 42: the FAQ gives a card that holds resources slots for them (docs/09 section 4b).
- **The screen.** Nothing new.
- **Size: medium.** The completed side is three printings and the set-aside; the failed side is
  the Cartel table across six call sites and the web's row.

## 5. The Founder (F2)

Completed: gain Book of Liberation, the 3 Political Intrigues to the Court deck, the 4 Unions set
aside. Failed: those four scrapped, the Unions to the Court deck. Verified against `founder.ts`.

| Card | Rules today | To build |
| --- | --- | --- |
| Construction Union x2, Admin Union x2 (f02-08 to 11) | bc05, bc04 | `UNION_SUITS`. The campaign deals bc05, so the failed side makes three Construction Unions |
| Political Intrigue x3 (f02-05 to 07) | none | Crisis and When Secured |
| Book of Liberation (f02-04) | none | a lore card with three rules |

- **Political Intrigue.** Its Crisis reads the symbol: each player gives one Favor to the player
  on their left (arrowhead), on their right (hexagon), or one to each (crescent), and the card is
  buried. A Favor is an agent from the giver's supply to the receiver's Favors (`edicts.ts`,
  `summit.ts`). Secured: take one Favor from each rival, as the Demand does, and discard it.
  - *Default:* left is the next seat in `state.factions`, the seating order. At two players a
    crescent gives two Favors to the one rival. A player with no agent in supply gives none.
- **Book of Liberation** is registered with the fate lore (`FATE_LORE`).
  - Its holder may build Free cities and starports through `buildExtras`, from the Free supply,
    under the base build's conditions (a Loyal piece in the system, a slot open), and not in a
    system with a fresh Imperial ship. Built on a planet, it clears their Outrage of the planet's
    type (`clearOutrage`).
  - `mayHarm` is false for its holder against Free pieces.
  - *Default:* a Free building where a rival controls is placed damaged, by the base rule. It
    cannot be taken, as lore is not.
- **The screen.** The build popover (`Board.tsx`) carries the Free options, labeled Free.
- **Size: medium.** The Unions are printings, Political Intrigue is small, the Book is a lore card
  with a build of its own.

## 6. The Caretaker (F5)

Both sides scrap Golem Beacon. Completed: the Golems on the map onto the Golem Hearth, one lore
card per player at random into the Court deck, the 4 Unstable cards into the Court deck. Failed:
Stone-Speakers into the Court deck, the Golems on the map scrapped, the Unstable cards of the
Golems still in play into the Court deck and the others scrapped. Verified against `caretaker.ts`.

The four Unstable cards (f05-08 to 11) are new, one per Golem, and share a frame: scrap this card
if its Golem is not in play; a Crisis that reads who has it; When Secured, flip the Golem Awake,
take it, and discard the card.

- **The Golems' rules are built** (`caretaker.ts`): the tokens, `golemsInPlay`, the Hearth pile,
  who has one (`golemsHeld`, the Hearth's holder for those on it), and Awake (`setAwake`).
  `UNSTABLE` already maps the cards to their Golems.
- **The Crises.**
  - Harvester: its holder discards every resource in their slots. Golems are not resources.
  - Seeker: its holder's Loyal ships on planets of the rolled symbol are placed onto the gate of
    the rolled cluster. Placed, not moved, by the errata: no move rule fires.
  - Protector: every ship not its holder's is repaired, the Empire's included.
  - Warrior: its holder's damaged Loyal ships are destroyed, back to their reserve.
- **Self-scrap** is checked when the card would resolve, its Crisis or its secure: with its Golem
  gone the card leaves the row to the scrap, agents home and the slot refilled.
- **When Secured** takes the Golem where Stone-Speakers would: onto the Hearth for its holder,
  else to an open slot. With none open the player makes room for it, and may discard it, before the
  card is scrapped (from rules version 62; before it the Golem was flipped Awake and not taken).
- **The steps.** The Golems go to the Hearth by `move`, as they are Sleeping. The scrapped Golems
  go to a scrap pile whose name does not begin `golem:` (which `golemGate` would read as a gate),
  and `golemsInPlay` leaves it out.
- **The random lore cards.** The lore deck is not modeled: it is the pool (`lorePool`) less every
  card held (`state.lores`) or anywhere in the Court's piles. A lore card discarded in play leaves
  no trace, so it counts as back in the deck. *Ruling to confirm,* section 12. Drawn with the
  game's `rng` and placed on the deck, as setup J does.
- **Rulings.** A Golem on the Hearth is its holder's (the FAQ, `golemsHeld`, HRF). The Seeker moves
  a Flagship, a Loyal ship there; the Protector repairs one piece of each rival's Flagship, its
  owner's choice, as the Protector action does; the Warrior leaves a Flagship, never damaged.
- **The screen.** The Protector's Flagship pick is drawn on the Flagship panel already. The
  Seeker's systems are marked on the Crisis step.
- **Size: medium.**

## 7. The Advocate (F4)

Completed: Guild Overseers, the 5 Liaisons and Diplomatic Fiasco to the Court deck, Guild Struggle
scrapped. Failed: Guild Overseers to the Court deck, the Liaison of each suit in which the
Advocate holds more Guild cards than each rival to the Court deck and the rest scrapped,
Diplomatic Fiasco scrapped, Guild Struggle to the Court deck. Verified against `advocate.ts`.

| Card | Rules today | To build |
| --- | --- | --- |
| Guild Overseers (f04-03) | its limit, for any holder (`overseersAllow`) | When Secured |
| Diplomatic Fiasco (f04-10) | cc13, the same card | the Crisis switch, `buriesWhenDone`, the `done` card id |
| Guild Struggle (f04-11) | bc30's When Secured, but buried, not discarded | the Crisis |
| Material, Fuel, Weapons, Relic, Psionic Liaisons (f04-05 to 09) | none | a Copy trigger, and a Prelude that attaches and declares |

- **Guild Overseers, When Secured:** search the Court deck and discard for any one Guild card and
  take it, shuffling the deck if it was searched. No Guild card has a When Secured yet: an
  intercept on the secure, the ransack, and an attached card taken with its host, as Council
  Intrigue's is. *Default:* shuffle whenever the deck was offered. The ask shows the deck, so it is
  a private ask; online, the journal is replayed by every seat (docs/26 section 1).
- **The Liaisons.**
  - When their holder Copies and spends the pip on the named action (build, move, battle,
    secure, influence), they may gain 1 of its resource. The Copy is the round's play kind
    (`playKindThisRound`), not a Pivot, and the basic action only, not a card's New action.
  - Prelude: attach the card to a Court card with no agents and no attached card, and declare
    its ambition (Tycoon, Tycoon, Warlord, Keeper, Empath) without the zero marker, as the errata
    says. Attaching is built (`takeAttached`, the Secure and Clear Court); the stale comment at the
    top of campaign `court.ts` goes.
  - *Default:* the attach is offered only while a marker is available. Overseers blocks it, as a
    Prelude action, and not the gain, which is an ability.
- **Guild Struggle's Crisis:** in turn order each player gives a Guild card to the player on their
  left, not the one just given to them; then the card is buried. *Default:* the giver chooses,
  protected cards cannot be given, and a player with nothing to give gives nothing. Giving is not
  stealing, so Sworn Guardians and Keeper's Solidarity do not stop it.
- **The Liaisons by suit** become plain effects: `to-court-deck` of those granted, `scrap` of the
  rest, as `resolve` already counts (strictly more than each rival, Overseers left out).
- **The screen.** The attach target is drawn on the card shelf, as Recover's is. The gain is a
  resource tile. The Overseers search is a pick among cards from piles. Guild Struggle's gift is
  the card-with-recipient modal.
- **Size: medium to large.**

## 8. The Steward (F1)

Completed: Council Intrigue, Tax Collectors and Hunter Squads to the Court deck, Imperial
Protectors into force, Empire Falls and the Lesser Regents scrapped. Failed: those four scrapped,
Empire Falls, the Lesser Regents and the Steward's Dealmakers to the Court deck. Verified against
`steward.ts`.

| Card | Rules today | To build |
| --- | --- | --- |
| Council Intrigue (f01-05) | cc12, the same card | the ids, and the `done` card id |
| Lesser Regent x2 (f01-10, 11) | none | Prelude: discard to declare any ambition, no zero marker |
| Hunter Squads (f01-07) | none, shaped like Skirmishers | rerolls against an Outlaw; 3 ships |
| Tax Collectors (f01-06) | none | taxing an Outlaw's city takes from their board; buried by an Outlaw |
| Empire Falls (f01-09) | none | Crisis on the arrowhead; When Secured |
| Imperial Protectors (f01-08) | none | the first law a Resolution brings into force |

- **Lesser Regent.** `takeAmbitionMarker` and the after-declare hooks, the card discarded, with
  no zero marker (errata). It is in `DISCARD_TO_ACT`: the FAQ lets it go with no marker left.
- **Hunter Squads.** A source of assault rerolls up to the holder's Weapons (`weaponReach`), only
  when the enemy is an Outlaw player: the reroll sources do not know the enemy, so a hook. Its
  Prelude is a ship placer.
- **Tax Collectors.** Taxing a city whose owner is an Outlaw, the holder may take the resource from
  that player's slots in place of the supply. *Defaults:* from the supply if they have none of it;
  barred where Sworn Guardians or Keeper's Trust bar a steal; and by the FAQ it holds however the
  tax was allowed (Empath's Bond, the Control Array). Buried when its holder is an Outlaw, by the
  interrupt that buries Imperial Officers. Asked as a yes or no after the city is picked: the map
  merges options by city.
- **Empire Falls.** On the arrowhead every Regent leaves the Empire (`leaveEmpire`), the others
  before the First Regent, and every Imperial ship takes a hit, then the card is discarded. On the
  other symbols nothing happens and it stays. Secured: the securer may move their Loyal agents
  from it to other Court cards, as Council Intrigue's without the flip, and it is buried.
- **Imperial Protectors.** `CampaignState.laws` holds it. While in force a system with a fresh
  Imperial ship has no Blight Crisis (`blightGround`, which the dice's stop reads too), and the
  Empire sheet shows it. *Default:* Blight Crises only, not Blight Looms or the Intermission's
  destruction.
- **Dealmakers.** The errata says the Steward's own: moved only if the Steward holds it.
- **The screen.** The Lesser Regent's ambition is picked on the ambition track. Empire Falls'
  secure reuses Council Intrigue's agent move. Tax Collectors' take is a yes or no.
- **Size: large.** Six designs, two hooks in the engine, and the law.

## 9. The Admiral (F7)

Completed: gain Honor Guard, the Rogue Admirals and Court Enforcers to the Court deck, the Imperial
Defectors scrapped. Failed: Use Imperial Foundries scrapped from the rules booklet, Honor Guard and
the Rogue Admirals scrapped, the Court Enforcers and Imperial Defectors to the Court deck. Verified
against `admiral.ts`.

| Card | Rules today | To build |
| --- | --- | --- |
| Court Enforcers x2 (f07-08, 09) | bc14: Abduct, 3 ships | Abduct's `card` as any of the ids; `SHIP_PLACERS` |
| Honor Guard (f07-05) | protected already (its X) | its Weapon Guild cards cannot be stolen while it has Weapons |
| Imperial Defectors x2 (f07-10, 11) | none | Crisis and When Secured |
| Rogue Admirals x2 (f07-06, 07) | none | the Empire's three laws lifted for its holder; 3 Imperial ships; buried by an Outlaw |

- **Honor Guard** is checked where Keeper's Solidarity is: Silver Tongues, a raid's card offer,
  Guild Struggle. A raid is a steal; a discard (Diplomatic Fiasco, Outrage) is not.
- **Imperial Defectors.** Crisis: in the rolled cluster each Imperial ship is replaced by a ship
  of the Outlaw first in turn order, a damaged one by a damaged one, and the card is buried.
  Secured, by the errata: the securer may resolve the Crisis in a cluster they choose, then
  buries or discards the card. *Defaults:* with no Outlaw nothing happens; with too few ships the
  Outlaw chooses which to replace.
- **Rogue Admirals.**
  - Presence and Movement are lifted by widening Imperial Officers' predicates
    (`commandsAnywhere`, `escortsAny`). The Truce is lifted for the holder's own harm, tax and
    capture only (`mayHarm`, `mayTax`, `taxCaptures`), as Imperial Authority lifts it for its tax.
  - The FAQ's two battles: attacking the Empire, the holder attacks alone and every Imperial ship
    there defends; attacking another Regent, the holder brings any number of the Imperial ships
    and the rest defend. Today a Regent's attack takes all or none of them (`regent-battle.ts`),
    so the count is new, and docs/23 expected it.
  - Prelude: discard to place 3 Imperial ships (as many as the reserve holds) in a system its
    holder controls, as Requisition places them.
  - Buried when its holder is an Outlaw, checked always, for both copies and two holders.
- **Use Imperial Foundries** runs today while anyone holds the Admiral fate (`withFoundries`). It
  follows the rules booklet instead: in force from the Admiral's setup until a failed Resolution
  scraps it. Today a completed Admiral who takes another fate stops it, which the card does not
  say; under the older rules that stays as it is.
- **The screen.** The Imperial ships brought to a battle are a count, the closest drawn ask being
  the move's escort count. The Defectors' cluster is the map's cluster pick, and bury or discard
  are buttons.
- **Size: large.** Rogue Admirals alone is the largest card in this document.

## 10. The Believer (F8)

Completed: gain The Young Light, Plot to Kidnap to the Court deck, Spreading the Faith, The Prodigal
One and Secret Order scrapped. Failed: Spreading the Faith, The Young Light and Plot to Kidnap
scrapped, The Prodigal One and Secret Order to the Court deck. Both: the Faithful action cards left
in the stack to the Court deck. Verified against `believer.ts`.

| Card | Rules today | To build |
| --- | --- | --- |
| Secret Order (f08-19) | bc18 | the `SECRET_ORDER` test, as any of the ids (the Act II set has another) |
| Faithful cards in the Court | built: kind `action`, drawn into hand when secured | the stack as a plain `to-court-deck` |
| The Young Light (f08-16), The Prodigal One (f08-18) | none | a Prelude that places it by a played Faithful card |
| Plot to Kidnap (f08-17) | none | Crisis and When Secured |

- **The Young Light and The Prodigal One.** Prelude: discard a non-Event action card to put the
  card by a played Faithful card, face up or down; at the round's end its user draws that Faithful
  card and takes the Guild card back. The Unions' take is the pattern, but the card is not
  discarded: a placed pile, returned at round end, which comes before the Crises, as the Set
  Doctrine FAQ needs. *Defaults:* any player's Faithful card, own included; while placed it is out
  of its holder's play area.
- **Hidden information.** A face-down Copy is hidden from the other seats (`observe.ts`), and
  offering it as a Faithful card says that it is one. *Ruling to confirm,* section 12.
- **Plot to Kidnap.** Crisis: attach The Young Light (or The Prophet) to this card from whoever
  holds it, if nothing is attached yet, and each player discards their highest Faithful action
  card. Secured: draw the highest Faithful card from the action discard, then shuffle that pile,
  and discard the card; whoever secures it takes the attached card, which is built. *Default:* the
  FAQ's "play area" is held by a player, since the round's end has returned the card before the
  Crisis. The Prophet is an Act II card of the Believer's set, not built; until it is, only The
  Young Light is taken.
- **Spreading the Faith** is a `record`: Teach closes once the stack is empty, and the stack step
  empties it.
- **The screen.** The Prelude screen's note that the card is discarded is wrong for these two. The
  action card to discard is a pick from the hand.
- **Size: medium to large.**

## 11. The PRs

Serial, each on updated main. R0 changes no game; each later PR bumps `RULES_VERSION` and adds
its fate to `RESOLVED_FROM`. Smallest first after the frame, so the frame is proved on printings
before it carries new mechanics. R0 landed before the Galactic Bards fix (section 13), which took
rules version 7, so R1's is 8. Checks are in addition to the full test run, the typecheck, the
saves of section 2.6 and the replay of every older save.

| PR | Scope | Check |
| --- | --- | --- |
| R0 | **The frame, changing no game.** Section 2 but the version bump: the gate with no fate in it, the effects, `printingOf` and `rulesOf` through every call site with no printing yet, the `done` card id, the screen between acts. As built: section 11.1. | Same-seed against main for every base and Leaders & Lore game, none changed. Every save replays to the same final state and question as on main. |
| R1 | **The Partisan** (section 3), the first rules version after the Bards fix (8): its ten cards, `CARRIED_VOX` and `discardFromRow`, Outrage Spreads' Crisis, the art lists, and the test that each fate's sides apply. | A game of the version before applies nothing. Each Loyal card, the Bards and both Unions work under their new ids. Outrage Spreads' Crisis on a rolled planet. |
| R2 | **The Magnate** (section 4). | The Cartel table: each of the five, its ambition, its steal and the after-scoring discard. The completed side's set-aside scrapped at Choose Fate. |
| R3 | **The Founder** (section 5). | Book of Liberation's Free build, its Outrage, its harm. Political Intrigue on each symbol and at two players. |
| R4 | **The Caretaker** (section 6). | Each Unstable Crisis, its self-scrap, its secure with and without room. The lore cards drawn from what is left of the deck. |
| R5 | **The Believer** (section 10). | The Young Light placed and returned before the Crises. Plot to Kidnap's Crisis and secure. |
| R6 | **The Advocate** (section 7). | A Liaison's gain on each Copy kind and not on a Pivot. The attach and its declaration. Overseers' search. Guild Struggle's Crisis at two to four players. |
| R7 | **The Steward** (section 8). | Imperial Protectors spares a system with a fresh Imperial ship. Empire Falls on each symbol. Tax Collectors on an Outlaw's city. |
| R8 | **The Admiral** (section 9). | The Rogue Admirals' two FAQ battles. Use Imperial Foundries by the booklet in an Act II game, and as today under the older rules. |

After R8 every Act I Resolution is applied in a new game. The kept fates' Act II entries, and the
Pacifist, the Peacekeeper and the Warden, are their own designs.

### 11.1 As built (PR R0)

- **The gate** is `RESOLVED_FROM` and `resolutionApplies` in `fate-acts.ts`, with no fate in it.
  `resolveFate` applies a side only where it applies, and otherwise logs why (`notApplied`): "not
  applied yet, as its cards are not built", the line every game logs today, or "not applied, as
  this game began before its cards were built". `ready` is gone. No side was ready in any game:
  each names a card with no entry or a step with nothing to apply it by, checked for all thirteen
  fates built.
- **The effects** (`effects.ts`) apply every kind: a lore card gained is held as lore, a lore card
  scrapped leaves its holder, a set-aside goes to `SET_ASIDE(fate)` and Choose Fate scraps it with
  the Fate Set (`scrapSetAside`), `custom` takes an optional `apply`, and `record` is new. A law,
  an edict or a `custom` with no `apply` throws, so a fate cannot be put in `RESOLVED_FROM` before
  every step of it is written.
- **Printings.** `CourtCard.printingOf`, `rulesOf`, and `heldCard` for the card held under another
  card's rules. `hasGuild` reads `rulesOf`, which covers the Guild action table and most of the
  call sites. The Prelude offers, Lattice Spies' seize, the Sworn Guardians checks, the Cartels'
  supply, Guild Struggle, the base Vox switch, the campaign Court's Crisis and secured switches and
  the Crisis text on the screen read it too. Council Intrigue's moves carry the card secured, with
  the campaign's own for a save from before.
- **Marks stay on the rules id.** Galactic Bards' and Relic Fence's once-per-turn marks are the
  base ids, as a player holds one copy of either at most. Only a rule that moves a card names the
  held one.
- **Left to R1:** `CARRIED_VOX` and `discardFromRow`, as nothing reads them before the first
  carried Crisis, and the test that each fate's sides apply on a table, as there is no fate to run
  it on. The modal titles need no change: each printing has its card's name.
- **Checks.** Same-seed against main, and the 106 saves on file (the campaign, Leaders and Lore
  and Vox saves, the old saves, the dev server's and the games downloaded from production)
  replayed on main and on the branch to the same state, log and question; the six that fail on
  main fail the same way.

### 11.2 As built (PR R1)

- **The version.** Rules version 8, and `RESOLVED_FROM` holds `partisan: { 1: 8 }`. A game
  recorded under 7 logs "not applied, as this game began before its cards were built" and moves
  nothing.
- **The printings** are `CARRIED_GUILD` and `CARRIED_VOX` in the engine's `court.ts`, each entry a
  copy of the printed card under its own id (`printing`). `hasCrisis` reads `CARRIED_VOX`.
  `SHIP_PLACERS` and `UNION_SUITS` needed no change, against the table in section 3: both are keyed
  by the rules id, and the Prelude finds the card held under it (`heldCard`).
- **The Crisis** is `outrageCrisis` in the campaign's `court.ts`, and `discardFromRow` shares
  `leaveRow` with `buryFromRow`. The rolled planet is marked on the step. A rolled cluster with no
  planet of the symbol in play provokes nothing, and the card is still discarded.
- **The steps.** The failed side's last step stays one `custom` with the text it had, which says
  both parts, and its `apply` clears every Outrage the Partisan holds. Scrapping Partisan Seizing
  moves nothing, as the fate holds it.
- **Sycophants during the Crisis.** Its holder is offered the ships. The card names no turn or
  step, and its FAQ has it trigger during a battle, so the default stands.
- **The screen.** The fate reader lists the ten cards (`gained` and `toCourt` in `fates.ts`), and
  the art lists and both deploy trims keep their art. The Crisis text is in `CRISIS_RULE`.
- **Saves.** Three `partisan-resolution-` games of three: Act II's first question after a
  completed and after a failed objective, and the Court Crisis of an Outrage Spreads in Act II.
- **Checks.** Same-seed against main, none of the 2,850 games changed. The 106 saves on file
  replayed on main and on the branch to the same state, log and question, the six that fail on
  main failing the same way.

### 11.3 As built (PR R2)

- **The version.** Rules version 9, and `RESOLVED_FROM` holds `magnate: { 1: 9 }`. A game
  recorded under 8 logs "not applied, as this game began before its cards were built" and moves
  nothing.
- **The printings.** Elder Broker, Relic Fence, Prison Wardens and the Material and Fuel Cartels
  are printings in `CARRIED_GUILD`. The Weapon, Psionic and Relic Cartels are new cards in the same
  list, with no `printingOf`. As in R1, the table in section 4 lists call sites that needed no
  change: Trade, Pressgang, Execute, the Prelude gain, Relic Fence's mark and `SHIP_PLACERS` read
  the rules id since R0. A player holding both Elder Brokers is offered Trade once, and each card
  is discarded for its own three resources.
- **The Cartel table** is `CARTELS` in the engine's `court.ts`, card to resource, the base game's
  two first. `cartelSupply`, the after-scoring discard (`applyCartels`), the Prelude steal and the
  discard for nothing read it. `metric` adds the Psionic supply to Empath and the Relic supply to
  Keeper, and `weaponReach` adds the Weapon supply. Keeper's cards (`hasResource`) already read
  `cartelSupply`. No base game holds a new Cartel, so none of this changes one.
- **The ambition track** draws the Psionic and Relic Cartels' counts on the Empath and Keeper rows,
  as it draws the Material and Fuel ones on Tycoon's. The Weapon Cartel has none.
- **The Interests.** The completed side's step stays one `custom` with the text it had, as R1's
  did, and its `apply` moves each Interest in the Court discard pile to the Court deck.
- **The rulings** stand as defaults. Rivals gain from the supply as before, and only their slots
  are discarded after scoring, so a Pirate Hoard keeps its resources.
- **The screen.** The fate reader lists the eight cards (`toCourt` in `fates.ts`), and the art
  lists and both deploy trims keep their art. The Interests are base cards and are not listed.
- **Saves.** Three `magnate-resolution-` games of three: Act II's first question after a
  completed objective, with Mining Interest back from the discard pile, and after a failed one,
  and a Prelude where blue holds the Relic Cartel with its steal on offer. The save script's
  Planet Breaker games seat a Magnate, so under version 9 its search finds other games; the saves
  on file, recorded under older versions, are kept as they are.
- **Checks.** Same-seed against main, none of the 2,850 games changed. The 109 saves on file
  replayed on main and on the branch to the same state and question, the six that fail on main
  failing the same way. In 29 of them, games past the Intermission with a Magnate, one log line
  differs: the Magnate's note now says the game began before its cards were built, where main
  says they are not built.

### 11.4 As built (PR R3)

- **The version.** Rules version 10, and `RESOLVED_FROM` holds `founder: { 1: 10 }`. A game
  recorded under 9 logs "not applied, as this game began before its cards were built" and moves
  nothing. The Resolution's four steps were written in R0 and needed no change.
- **The Unions** are printings in `CARRIED_GUILD`, two of Construction Union (bc05) and two of
  Admin Union (bc04). The engine needed nothing: a Union is discarded as it takes its card, and
  the card taken leaves the played pile, which is the errata's "without a Union placed by it". A
  player holding two is offered the second once the first is gone.
- **Political Intrigue** is a card of its own, `POLITICAL_INTRIGUE` (f02-05), in `CARRIED_VOX`;
  f02-06 and f02-07 are printings of it, so the Crisis and the secure each name one card. The
  Crisis gives Favors by the seating order (`state.factions`), each player in initiative order,
  and buries the card. When Secured, the securer takes an agent from each rival's supply as a
  Favor, and the card is discarded.
- **Book of Liberation** is `BOOK_OF_LIBERATION` in `FATE_LORE`, and its rules are in
  `founder.ts`. Its Free buildings join the Build through `buildExtras`, beside the Flagship's,
  as the action `campaign/free-build`. The Empire controls a system with a fresh Imperial ship
  (`empireControls`, now exported). `mayHarm` is false for its holder against any Free piece; the
  Free States have only buildings.
- **The rulings** stand as section 5's defaults. Two more: a player with one agent gives it to
  the left on a Crescent; and a Flagship, which closes the building slots to its player's Loyal
  buildings, does not close them to a Free one, as the Flagship's text says Loyal.
- **The screen.** The build popover offers "Free City" and "Free Starport" with the rest, and the
  map rings their systems (`buildPicks`, `surfaces.ts`). The Crisis panel has Political
  Intrigue's text (`CRISIS_RULE`). The fate reader lists the eight cards, the Book as gained.
- **Saves.** Four `founder-resolution-` games of three: Act II's first question after a
  completed objective and after a failed one, the Crisis of a Political Intrigue, and blue at a
  Build with Free buildings on offer. Saves recorded under older versions are kept as they are.
- **Checks.** Same-seed against main, none of the 2,850 games changed. The 112 saves on file
  replayed on main and on the branch to the same state and question, the six that fail on main
  failing the same way. In 34 of them, games past the Intermission with a Founder, one log line
  differs: the Founder's note now says the game began before its cards were built. On a dev
  server from the branch, the Free build save's popover offered Free City and Free Starport, and
  a click built the city.

### 11.5 As built (PR R4)

- **The version.** Rules version 11, and `RESOLVED_FROM` holds `caretaker: { 1: 11 }`. A game
  recorded under 10 logs "not applied, as this game began before its cards were built" and moves
  nothing. The steps' words are R0's; each step that reads the table now has its `apply`.
- **The steps.** The Golems on the map go onto the Golem Hearth by `move`, Sleeping as they
  stood. The failed side's go to `GOLEM_SCRAP`, a pile `golemsInPlay` leaves out, and the
  Unstable cards of the Golems left go to the Court deck through `applyEffects`, the rest to the
  scrap. The Golem Hearth is the Caretaker's lore and stays with them into Act II, with the
  Golems on it. They wake at Act II's setup, by the Golems law
  ([29](29-kept-fates.md) section 1.7).
- **The lore cards** are drawn by `loreToCourt` with the game's `rng`, from the base pool (and the
  Leaders & Lore Pack's when the game has it) less every card held or in any Court pile, and put
  under the Court deck unnamed, as setup J does. A short deck gives what it has, and says so.
- **The Unstable cards** are cards of their own in `CARRIED_VOX`, `UNSTABLE_HARVESTER` to
  `UNSTABLE_WARRIOR`, and their rules are `unstable.ts`. `court.ts` checks the self-scrap first,
  at the Crisis (off the row by `leaveRow`) and at the secure (from the discard), then resolves.
  Each Crisis leaves the card in the Court. The Protector asks a rival only when their Flagship
  has two or more damaged pieces, with `campaign/unstable-repair`.
- **The rulings** stand as section 6's defaults. The Resolution leaves no Golem on the map, so in
  Act II every Golem in play has a player who has it. Were one to have none, its card's Crisis
  would do nothing, and the secure would take it from where it stands.
- **The screen.** The Crisis panel has each card's text (`CRISIS_RULE`), and the Seeker's,
  Protector's and Warrior's systems are marked on the step. The Protector's Flagship pick is the
  Flagship panel's repair ring, and the hint names the card. The fate reader lists the four
  Unstable cards.
- **Saves.** Three `caretaker-resolution-` games of three: Act II's first question after a
  completed objective and after a failed one with Golems still in play, and the Crisis of an
  Unstable Protector, in which red repairs a piece of their Flagship. The older `caretaker-`
  saves are kept as they are.
- **Checks.** Same-seed against main, none of the 2,850 games changed. The 116 saves on file
  replayed on main and on the branch to the same state and question, the six that fail on main
  failing the same way; none has a Caretaker past Act I. On a dev server from the branch, the
  Crisis save showed the Unstable Protector's card, text and lines.

### 11.6 As built (PR R5)

- **The version.** Rules version 12, and `RESOLVED_FROM` holds `believer: { 1: 12 }`. A game
  recorded under 11 logs "not applied, as this game began before its cards were built" and moves
  nothing. The steps' words are R0's. The stack step has its `apply`, which moves the Faithful
  cards left in the stack to the bottom of the Court deck.
- **The cards.** The Young Light, Plot to Kidnap and The Prodigal One are cards of their own,
  `THE_YOUNG_LIGHT`, `PLOT_TO_KIDNAP` and `THE_PRODIGAL_ONE` in the engine's `court.ts`, two in
  `CARRIED_GUILD` and one in `CARRIED_VOX`. Their rules are `young-light.ts` in the campaign.
  Secret Order is a printing of bc18, and its check is the base card's.
- **The Prelude.** Each held card offers, through `preludeExtras`, one choice for each played
  Faithful card of any player, a face-down Copy included, when its holder has a non-Event card in
  hand. The choice asks for the card to discard, with a Cancel that goes back to the Prelude. The
  Guild card waits in a pile of its own (`PLACED`), and the Faithful card leaves the played pile
  for a pile of the same name in the action cards. The log names the target as the played pile
  shows it, a face-down card as "face-down", and never names the card discarded.
- **The round's end.** `round/end` returns every placed card first (`returnPlaced`): the
  Faithful card to its user's hand and the Guild card to their secured pile. The base end of the
  round, the Summit, the event dice and the Crises follow, so a Plot to Kidnap Crisis finds The
  Young Light held, as the Set Doctrine FAQ needs.
- **Plot to Kidnap.** Its Crisis attaches The Young Light from whoever holds it, if nothing is
  attached yet, then each player in initiative order discards their highest Faithful card in
  hand. The card stays in the Court. Its secure draws the highest Faithful card in the action
  discard, shuffles that pile with the game's `rng`, and discards the card; the securer takes
  The Young Light with it by the base secure.
- **The rulings** stand as section 10's defaults and section 12's ruling 4.
- **The screen.** The Prelude screen has a section of its own for these two, headed as placed
  until the round ends, not discarded, and its card note says so. The card to discard is a pick
  on the hand, a Discard button on each card, with the hint naming the Guild card and its Cancel.
  The Crisis panel has Plot to Kidnap's text. The fate reader lists the four cards.
- **Saves.** Four `believer-resolution-` games of three: Act II's first question after a
  completed objective and after a failed one, Plot to Kidnap's Crisis taking The Young Light from
  blue, and a Prelude of blue's with The Prodigal One's placing on offer. Random play almost never
  completes Spread the Good Word, as a win early in the act is worth 1 with the 9 on top of the
  stack, so blue plays Act I to teach, declare and influence where it can (`spreading` in the
  generator); one game in about 2,500 completes it. The older `believer-` saves are kept as
  they are.
- **Checks.** Same-seed against main, none of the 2,850 games changed. The 119 saves on file
  replayed on main and on the branch to the same state and question, the six that fail on main
  failing the same way; none has a Believer past Act I under rules version 12. On a dev server
  from the branch, the placing save's Prelude showed the section, its Cancel went back, and the
  Discard on a hand card placed The Prodigal One; the Crisis save showed Plot to Kidnap's card,
  text and lines.

### 11.7 As built (PR R6)

- **The version.** Rules version 13, and `RESOLVED_FROM` holds `advocate: { 1: 13 }`. A game
  recorded under 12 logs "not applied, as this game began before its cards were built" and moves
  nothing. The steps' words are R0's. The failed side's Liaison step has its `apply`: the Liaisons
  of the suits the Advocate held the most of go to the Court deck, and the rest are scrapped.
- **The cards.** The five Liaisons are cards of their own, `MATERIAL_LIAISONS` to
  `PSIONIC_LIAISONS` in the engine's `court.ts`, in `CARRIED_GUILD`. The card names Weapon's
  Liaisons "Weapons". Diplomatic Fiasco (f04-10) is a printing of the campaign Court's cc13, so the
  printings test reads `CAMPAIGN_VOX` as well. Guild Struggle (f04-11) is a printing of bc30, with
  a Crisis in the campaign Court. Their rules are `liaisons.ts` in the campaign.
- **The gain.** A Liaison's holder is asked when the first pip of a Copy turn is spent on its
  basic action from the pip menu (`action/take`), after the action: gain 1 of the resource, or
  gain nothing. Not on a Pivot or a Surpass, a later pip, or a card's New action. A Cancel before
  the action does anything still gives the pip back.
- **The attach.** Each held Liaison is a Prelude choice (`preludeExtras`) while Guild Overseers
  allows its holder their Guild cards' actions, an ambition marker is available, and a Court card
  has no agents and nothing attached, the Council included, as for Recover. It asks which card,
  with a Cancel back to the Prelude. The declaration takes the highest marker and places no zero
  marker, then runs what follows a declaration: the Farseers' peek and the fates' own steps. Whoever
  secures that card takes the Liaison with it, by the rule already built.
- **Guild Overseers, secured.** Act II's rule only (docs/23 section 21), and only in a game
  recorded under 13 or later (`overseersSearch`): a secure or a ransack that gives its taker Guild
  Overseers, an attached one included, asks for any Guild card of the Court deck or discard pile.
  The search cannot be declined. With no Guild card in either pile it is logged and play goes on.
  The deck is shuffled whenever it holds a card, lifted through the discard and put back as the
  engine's own shuffle does, since a move within one pile changes nothing. A joined game will not
  let the secure be taken back, as the search shows the deck (`takeBackLock` in `laws.ts`); most
  such secures were locked already by the new Court card drawn into the row.
- **Guild Struggle's Crisis.** In initiative order each player gives a card to the next seat. They
  choose among their Guild cards less protected ones and any given in this Crisis; one card is
  given with no question, and a player with none gives nothing and it is logged. Then the card is
  buried.
- **Guild Struggle, secured.** The base steal, then the Guild cards in the Court discard go into
  the Court deck and it is shuffled, after "Steal nothing" as well, then the card is buried. This
  was the carried card's only until version 61, when the base card came to do it too (section 13).
- **The rulings** stand as section 7's defaults and section 12's ruling 5. Two readings from
  another implementation are not taken, as the cards do not say them: Material, Fuel and Psionic
  Liaisons declare only the ambition they name, not Edenguard or Blightkin, and the gain makes no
  exception for a leader's ability, as the campaign deals no leaders.
- **The screen.** The Prelude screen has a section for the Liaisons, and the shelf draws the cards
  to attach to, as Recover's are. The gain is a resource tile titled with the Liaison. The
  Overseers search is a pick among cards, each button naming its pile. Guild Struggle's gift is
  the card-with-recipient modal. The Crisis panel has Guild Struggle's text; Diplomatic Fiasco's is
  the campaign card's. The fate reader lists the seven cards, and both deploy trims keep their art.
- **Saves.** Six `advocate-resolution-` games of three: Act II's first question after a completed
  objective and after a failed one, a Prelude with Psionic Liaisons' attach on offer, its gain
  after a Copy to influence, red's search after securing Guild Overseers, and a gift in Guild
  Struggle's Crisis. Random play almost never completes the objective, so blue plays Act I to
  Recover, use its Guild cards and declare where it can (`advocating` in the generator), which
  completes it in about 1 game in 150; in Act II everyone attaches and secures where they can
  (`liaising`). The older `advocate-` saves are kept as they are.
- **Checks.** Same-seed against main, none of the 2,850 games changed. The 123 saves on file
  replayed on main and on the branch to the same state and question, the six that fail on main
  failing the same way; the only change is the Advocate's note taking its second wording, as in R1
  to R5. On a dev server from the branch, the attach save's Prelude showed the section, its Cancel
  went back, and attaching to Merchant League declared Empath with the 6 marker; the gain save took
  1 Psionic from the tile; the Overseers save listed 8 Guild cards and took one from the discard;
  and the struggle save gave Weapon Cartel and showed the Crisis panel with each gift.

### 11.8 As built (PR R7)

- **The version.** Rules version 14, and `RESOLVED_FROM` holds `steward: { 1: 14 }`. A game
  recorded under 13 logs "not applied, as this game began before its cards were built" and moves
  nothing. The failed side moves Dealmakers only while the Steward holds it; otherwise its step
  records that the card stays where it is. A game recorded before 14 keeps the step it had
  (`STEWARD_RESOLVED_FROM`), since the steps are kept in the game's state: 5 of the saves on file
  failed the Steward without the card, one of them a game played by hand.
- **The cards.** Tax Collectors (f01-06), Hunter Squads (f01-07) and the Lesser Regent (f01-10,
  with f01-11 a printing of it) are in `CARRIED_GUILD` in the engine's `court.ts`. Council
  Intrigue (f01-05) is a printing of the campaign Court's cc12, and Empire Falls (f01-09) a card
  of its own, in `CARRIED_VOX`. Imperial Protectors (f01-08) is a law and no Court card. Their
  rules are `steward-cards.ts` in the campaign, and the law's is in `control.ts`.
- **Imperial Protectors.** The `law` effect now brings a law into force: `CampaignState.laws`
  holds its id, and stays undefined in a game with none. Taking a law out of force and the edicts
  still refuse. While it is in force a system the Empire controls, one with a fresh Imperial ship,
  has no Blight Crisis (`sparedBlightCrisis`, read by `blightGround`). The roll's step lists the
  spared systems only when there are some, so a game without the law keeps its step as it was, and
  the dice's stop names them. Blight Looms and the Intermission's destruction are as they were.
- **Empire Falls' Crisis.** On an Arrow each Regent leaves the Empire (`leaveEmpire`), the First
  Regent last, so no heir is asked and the Imperial Trust dissolves; the interrupts then bury
  what an Outlaw may not hold, Imperial Authority among them. Each Imperial ship takes a hit: a
  fresh one is damaged and a damaged one goes back to the Empire's reserve. Then the card is
  discarded from the row. On another symbol it is logged and the card stays.
- **Empire Falls, secured.** Council Intrigue's agent move without its flip of the Council, then
  the card is buried. The question names the card.
- **Tax Collectors.** Taxing the city of an Outlaw who has its resource on their board asks the
  taxer, after the city is picked, to take it from that board or from the supply. Taken from the
  board, that token goes back to the supply and the tax goes on as the base rules have it, so the
  engine's tax needed no change. Not asked for a Regent's city or a free slot, or where Sworn
  Guardians or the Keeper's Trust bar a steal. Buried when its holder is an Outlaw, by the
  interrupt after Imperial Officers'.
- **Hunter Squads.** The engine has a new hook, `rerolls`, read after the base game's reroll
  sources and given the enemy: attacking an Outlaw, its holder may reroll assault dice up to their
  Weapons (`weaponReach`), once. Its Prelude places 3 ships (`PLACES_SHIPS`).
- **The Lesser Regent.** A Prelude choice (`preludeExtras`) while Guild Overseers allows its
  holder their Guild cards' actions and an ambition marker is available. The ambition is picked on
  the track, with a Cancel back to the Prelude. It takes the highest marker and places no zero
  marker, then runs what follows a declaration, and the card is discarded. It is in
  `DISCARD_TO_ACT`, so with no marker left it may still be discarded for nothing. While the
  declaration is on offer that plain discard is not: the engine's Prelude drops a Guild card's
  discard when a mode's own Prelude choice names the same card.
- **The screen.** The Prelude screen lists the Lesser Regent with the Guild cards' actions, and its
  ambition is picked on the track. Tax Collectors' question is a modal with the card's title. The
  Crisis panel has Empire Falls' text, and the agent move is titled with the card it comes from.
  The Empire sheet shows a law in force after the three laws of the Empire, and the fate reader
  lists the law and the six cards, each with when it comes in. Both deploy trims keep their art.
- **Not covered.** Where the supply is out of a city's resource and its tax takes no captive
  (Empath's Bond, Imperial Authority), the engine leaves the city off the tax's map, though Tax
  Collectors could take that resource from an Outlaw's board. Empire Falls with Regents and no
  First Regent would leave the Trust standing, which no game reaches.
- **Saves.** Five `steward-resolution-` games of three: Act II's first question after a completed
  objective and after a failed one, the dice's stop with Imperial Protectors sparing a system,
  Empire Falls' Crisis on an Arrow, and a Prelude with a Lesser Regent's declaration on offer.
  Random play completes the objective in about 1 game in 300, as the Steward may leave the Empire
  at a Summit; red plays Act I to declare and never leave (`stewarding` in the generator), which
  completes it in about 1 in 150. No save shows Tax Collectors or Hunter Squads in use: in the
  games that complete it the two seldom leave the Court deck, and none of 1,500 used either, so
  the tests alone cover them. The Steward's cards also change Act II in the older walks that seat
  the Steward. Breaking Worlds now plays on 200 times from a break for Resettle's save, not 40.
  The one completed Believer game in 10,000 no longer reaches Plot to Kidnap's Crisis, as the deck
  holds 4 more cards and is shuffled before any choice a walk makes, so that save is kept as it is
  on file (`kidnapOnFile`). The older saves are kept as they are.
- **Checks.** Same-seed against R6's run, none of the 2,850 games changed. The 129 saves on file
  replayed on main and on the branch to the same state and question, the six that fail on main
  failing the same way; the only change is the Steward's note taking its second wording, as in R1
  to R6. The first replay found 5 saves changed by the failed side's Dealmakers step, which led to
  its gate. On a dev server from the branch, the Lesser Regent save's Prelude listed the card; the
  track offered each ambition with a Cancel that went back; and declaring Empath took the 5 marker
  and discarded the card. The Empire Falls save showed the Crisis panel with blue, then red, the
  First Regent, becoming Outlaws. The spared save's dice stop named 4-Hex, and its Empire sheet
  showed Imperial Protectors after the three laws. Tax Collectors' question was not seen on
  screen, as no save reaches it.

### 11.9 As built (PR R8)

- **The version.** Rules version 15, and `RESOLVED_FROM` holds `admiral: { 1: 15 }`
  (`ADMIRAL_RESOLVED_FROM`). A game recorded under 14 logs "not applied" and moves nothing. The
  steps are the same under both, so none is gated.
- **The cards.** Honor Guard (f07-05), Rogue Admirals (f07-06, with f07-07 a printing of it) and
  the two Court Enforcers (f07-08, f07-09, printings of bc14) are in `CARRIED_GUILD` in the
  engine's `court.ts`. Imperial Defectors (f07-10, with f07-11 a printing) is a card of its own in
  `CARRIED_VOX`. Their rules are `admiral-cards.ts` in the campaign, and Honor Guard's is the
  engine's `honorGuardBars`.
- **Use Imperial Foundries by the booklet.** The `edict` effect now takes an edict out of the
  booklet: `CampaignState.scrappedEdicts` holds its id, and stays undefined in a game with none.
  Bringing one in still refuses. `foundriesInForce` reads the booklet from version 15: while
  anyone holds the Admiral fate, or once its Resolution card is recorded, until a failed one scraps
  it. Under 14 it is in force while anyone holds the fate, as before, so a completed Admiral who
  takes another fate stops it there. Officers stays with its holder into Act II, as Choose Fate
  leaves fate cards in play, so the edict has someone to resolve it.
- **Honor Guard.** Checked by a raid's card offer and Silver Tongues (`guildCardKept`, with
  Keeper's Solidarity) and by the base Guild Struggle's steal, which came to check Solidarity as
  well with the fixes of version 61 (section 13). Honor Guard itself has an X for its raid cost, so
  it is protected, as Imperial Officers is.
- **Rogue Admirals: the laws.** `ignoresPresence` (Officers or Rogue Admirals) widens
  `commandsAnywhere`, `escortsAny` and `commandersOf`. `ignoresTruce` lifts the Truce for the
  holder's own harm and tax: `underTruce` no longer stops them, and `mayHarm` lets them harm
  Imperial ships. A tax of a rival Regent's city is then an ordinary one and takes its captive. A
  rival Regent still may not harm or tax the holder. Buried when its holder is an Outlaw, for each
  copy, by the interrupt after Tax Collectors'.
- **Rogue Admirals: the FAQ's battles.** The engine has a new hook, `mayAttack`, read by
  `battleTargetsAt` where a battle is declared and its target chosen; Galactic Rifles, which is not
  a battle, still reads `targetsAt`. The campaign's refuses the Empire as a Regent's target where
  they have no ship or Flagship die of their own there, so the holder attacks the Empire alone. The
  holder's target question (`rogueAsk`) asks of the Empire "alone" only, of a rival Regent a count
  of Imperial ships from all of them down to none (one, with no ship of their own), with how many
  are damaged where some are, and of anyone else with or alone, as before. It goes straight on
  where there is one answer. The ships brought are kept with the answer (`regentAttack.imperial`):
  they fight for the holder, and the rest for the rival (`imperialFighting`). `takesLosses` is
  given the attacker, and a Regent's pieces lost attacking the Empire go home: the First Regent
  takes an Outlaw's only.
- **Rogue Admirals' Prelude.** A Prelude choice (`preludeExtras`) while Guild Overseers allows its
  holder their Guild cards' actions, the Empire's reserve has a ship and the holder controls a
  system. The system is picked on the map, with a Cancel back to the Prelude. It places as many
  Imperial ships as the reserve holds, up to 3, and its label and the map's banner say how many.
  The card is discarded. It is in
  `DISCARD_TO_ACT`, so it may still be discarded for nothing when its placing is not on offer.
- **Imperial Defectors.** The Crisis runs in the rolled cluster (`lastEvent.cluster`): each
  Imperial ship goes back to the Empire's reserve and a ship of the Outlaw first in turn order
  takes its place, damaged for damaged. With no Outlaw nothing is replaced, and the card is still
  buried. An Outlaw with too few ships in reserve picks which to replace, one at a time. Secured,
  by the errata: a cluster with Imperial ships picked on the map (none is offered with no Outlaw),
  or "Resolve no Crisis", then the securer buries or discards the card.
- **The screen.** The Prelude screen lists Rogue Admirals with the Guild cards' actions, and its
  system is picked on the map. In the battle window each count is a target button of its own,
  with how many Imperial ships attack, and how many damaged, under the rival's name. The Defectors'
  cluster is the map's cluster pick, with "Resolve no
  Crisis" as its way out, and a short reserve's pick and the bury or discard are modals with the
  card's title. The Crisis panel has the Defectors' text, and the fate reader lists the edict with
  when it is scrapped, Honor Guard and the six cards. Both deploy trims keep their art.
- **Not covered.** No save shows the Defectors' short reserve, their secured Crisis, or Rogue
  Admirals buried by an Outlaw: the tests alone cover them.
- **Saves.** Six `admiral-resolution-` games of three, red the Admiral, yellow the Magnate and
  blue the Advocate: Act II's first question after a completed objective and after a failed one,
  the Court Crisis of Imperial Defectors replacing Imperial ships with an Outlaw's, a Prelude with
  Rogue Admirals' placing on offer, its holder's battle question against a rival Regent, and Use
  Imperial Foundries resolved in Act II with nobody the Admiral. Red played as `stewarding` plays
  completed none of 600 games; `admiralling` (stay in the Empire, keep the Policy of Escalation,
  declare Warlord, battle with the Imperial ships) completes about 1 in 85. In random Act II play
  an Outlaw who secures Rogue Admirals buries it at once and a Regent spends it at the first
  Prelude, so none of 3,000 games reached its battle. In a completed game nobody leaves the Empire,
  only a Regent goes after the card, and once the Prelude's save is found its holder keeps it and
  battles where a rival Regent stands beside Imperial ships (`rogueing`): all six are found in 594
  games. The Defectors come to the Court only after a failed objective, and that game's Act II is
  played as `summiteer`, so someone may be an Outlaw. The older saves are kept as they are; apart
  from the Admiral's lines the generated README is the same as R7's, so no older walk changed.
- **Checks.** Same-seed against R7's run, none of the 2,850 games changed. The 134 saves on file
  replayed on main and on the branch to the same output, the six that fail on main failing the
  same way. On a dev server from the branch, the Prelude save listed Rogue Admirals with the Guild
  cards; its Cancel went back, and placing in 3-Gate discarded the card. The battle save's window
  offered red and yellow each with 1 Imperial ship, and the Free States with the Imperial ships;
  attacking red brought the one Imperial ship as blue's force. The Defectors save's Crisis panel
  listed 5 Imperial ships in cluster 5 replaced with yellow's, marked on the map. The Foundries save
  asked red in Act II and logged the replacement. The check found three faults, fixed here: the
  Prelude's label said 3 ships with 2 in the reserve; the battle window showed every count as
  "with the Imperial ships"; and the first Defectors save replaced nothing, as its walk took "no
  Imperial ship is replaced" for a replacement.

## 12. Rulings for the project owner

Each was settled by the project owner on 2026-12-18 as its default.

1. **A game keeps the Resolutions of the rules it began under** (section 2.1). A game in progress
   when a fate's PR lands plays that fate's Resolution unapplied, as a game begun before H1
   played without the Pirate.
2. **Set-aside cards** wait in a pile and are scrapped with the Fate Set when the fate is not kept
   (section 2.2). While no Act I fate can be kept, they never come back in Act II.
3. **The lore deck** for the Caretaker's random lore cards is the pool less every lore card held or
   in the Court's piles; a lore card discarded in play counts as back in the deck (section 6).
4. **The Young Light's target** may be a face-down Copy, which tells the table it is a Faithful
   card (section 10). The alternative is to offer face-up Faithful cards only, against the card's
   words.
5. **Guild Overseers' search** shows the Court deck to its securer only on screen; online, every
   seat replays the journal (section 7).

## 13. Found on the way, for separate issues

- **Galactic Bards is offered after a Copy.** The card says Surpass or Pivot, and the check at the
  seize (`performCheckSeize`, engine `turn.ts`) did not read the play's kind. Fixed from rules
  version 7 (`BARDS_SURPASS_OR_PIVOT_FROM`); a game begun before keeps the old offer.
- The surveys also reported, not checked: the base Guild Struggle's "Steal nothing" skips the
  recycle of the discard's Guild cards (engine `vox.ts`), and its steal does not check Keeper's
  Solidarity as Silver Tongues' does. The first is confirmed: R6's carried card recycles after
  "Steal nothing", and the base card still skips it. Both fixed with version 61
  ([13](13-court.md)).
- **The declare banner's way out is covered on small screens.** At 1024 by 768 the ambition track's
  Declare Empath flag lies over the banner's button, so it takes the click: seen with the Lesser
  Regent's Cancel, and the same button carries the base game's "Do not declare". At 1440 by 900
  it is clear. Fixed by PR #172.
- **Plot to Kidnap's shuffle did not reorder** (R5, `kidnapSecured` in `young-light.ts`). It moved
  the action discard onto itself in the shuffled order, and a move within one pile changes nothing,
  so only the `rng` advanced. Fixed from rules version 31 (`KIDNAP_SHUFFLES_FROM`); a game begun
  before keeps the pile's order.

## 14. Not covered

- The kept fates' Act II entries, designed in [29](29-kept-fates.md), and the cards their Act II
  Resolution cards name, the set-aside piles among them.
- The Pacifist, the Peacekeeper and the Warden: designed in
  [28](28-pacifist-peacekeeper-warden.md).
- Act III, and the Act II Resolutions, whose cards are Act III's.
- Campaign bots. Built since: [31](31-campaign-bots.md).
