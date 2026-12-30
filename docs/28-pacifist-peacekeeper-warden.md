# 28. The last three Act II fates: the Pacifist, the Peacekeeper and the Warden

Status: **proposed 2026-12-21**, reviewed the same day against the rulebooks and the publisher's
errata and FAQ (section 1.1), with section 5's rulings settled by the project owner that day. A
design for the implementation sessions. It follows
[24](24-act-two-frame.md) (the act frame, and the Blight Speaker as the first Act II fate),
[25](25-flagships.md), [26](26-flagship-fates.md) (the four Flagship fates) and
[27](27-act-one-resolutions.md) (the cards Act I's Resolution cards carry into Act II), whose
decisions stand. Decision 6 holds throughout: the publisher's errata wins over an older printed
image.

How to read it: **Verified** means read in the source at main `a6bdd54` on 2026-12-21.
**Inference** means my conclusion, to be confirmed by the session that builds it. A page number is
the campaign rulebook's ("p27") or the base game's ("base p17"). The cards are paraphrased from
the card notes in `docs/act2-digests/digest-f14.md`, `digest-f15.md` and `digest-f16.md` (kept out
of commits), and checked against the reference implementation's notes for the same fates
(`hrf-f13-f16.md`).

The three are the Pacifist (F14), the Peacekeeper (F15) and the Warden (F16). With them all eight
"B" fates are built for Act II. None gains a Flagship. Section 5 lists the rulings the project
owner settled.

## 1. What the three share

All verified unless marked.

- **Each fate is a file** (`pacifist.ts`, `peacekeeper.ts`, `warden.ts`) with its `FateAct` and
  its `perform`, listed in `FATES_OWN` (`module.ts`), its hooks composed into `CAMPAIGN_HOOKS`
  (`laws.ts`), and its entry in `FATE_ACTS` and `FATES` (`fate-acts.ts`, `fates.ts`), where the
  three are stubs today. The `FATES` entry is filled too: the objective's lines, the cards, and
  the laws the fate reader shows. The setup is `FateAct.setUp`, asked at the act's setup step 12
  in turn order. Act II setup E, the two-player ambition boxes, runs before any fate's setup
  (`performActAmbitions`, `next-act.ts`).
- **Replenish your fleet.** All three setups end with it, in the Blight Speaker's words. Its rules
  stand (`blight-speaker.ts`): fresh ships from the supply, one at a time, in any system in play,
  the same one again if the player likes, until 8 Loyal ships are on the map, damaged ones
  counted, or the supply is empty. Not optional. The code moves to a shared function that takes the
  action type: the Blight Speaker keeps `campaign/blight-speaker-replenish`, which its journals
  hold, and the three share a new `campaign/replenish`. *Inference for the shape.*
- **Clear all your Outrage** (the Pacifist, the Peacekeeper) is `clearOutrage` with every type the
  player holds (`outragedResources`); each slot's agent goes back to their supply (`outrage.ts`).
- **Objectives count down** from the printed number (`fates.ts`): the Pacifist 16, 14 or 12 at
  two, three or four players; the Peacekeeper 18, 16 or 14; the Warden 22 at any count.
- **The end of a chapter.** `onChapterEnd` runs in `performCheckAct` after the chapter is scored
  (`module.ts`), and scoring has already returned every Trophy if Warlord scored and every Captive
  if Tyrant did (`ambitions.ts`). The Peacekeeper and the Warden read the map and resources, which
  scoring leaves alone, so `onChapterEnd` serves them. The Pacifist's "no Trophies, no Captives"
  does not: section 2 reads it before the chapter is scored, as the reference does.
- **The Resolution is recorded and not applied**, as for the five built "B" fates: `RESOLVED_FROM`
  has Act I entries only, and the game stops after Act II's Intermission (decision 3). Every card
  these three Resolution cards bring in is used only in Act III: the Itinerant Empaths and the
  Pacifist's Psionic Liaisons, the Arms Interests, Warden's Levy, the Feast Days, and the Warden's
  Skirmishers and Sworn Guardians. None is built here. The Power lost on a failure is applied.
- **A rules version each.** Each PR bumps `RULES_VERSION` and adds the fate to `BUILT_FROM`, as the
  Flagship fates did: a fate built changes the Act II deal of every game past it. Every wrapper a
  fate adds (a scoring case, a Prelude spend, a battle step) answers only through `fateActOf` or
  the fate's own card, so a fate dealt inert in an older game does nothing. Engine changes go
  through hooks that a base game leaves unset.
- **Hooks that hold one answer today** are combined as these fates join them: `cardLost` (the
  Merchant League's), `outrageProvoked` (Sycophants') and `alsoSpendable` (the Pirate Hoard's), all
  in `laws.ts`. The campaign's `battle/roll` and `battle/hit` cases answer only where there is an
  Admiral (`module.ts`), and two more checks join the six in `interrupt`.
- **The deal widens; no table opens.** The deal uses built fates once there are as many as
  players (`dealNextFates`, `choose-fate.ts`), and five already cover a table of four. These three
  make the deal six, seven and eight fates. The new-game note ("Two players: Acts I and II. Three
  or four: Act I. No bots.") stays as the project owner asked until the Act II fates are done; the
  last PR asks them for its new words. *Settled in B3* (section 4.1).
- **Two players.** The campaign always plays all six clusters (`CAMPAIGN_BOARD`), so the planets
  are the same at every count: four Weapon planets (1-Arrow, 2-Crescent, 3-Hex, 5-Arrow) and three
  Psionic ones (2-Arrow, 5-Hex, 6-Hex), read through `planetResource`. The Peacekeeper's first
  setup step is the only rule of its own for two.
- **Nothing is hidden.** No card here is held in secret, so the online view needs no new filter.
- **Art.** Every face is in the repo: `assets/images/f14`, `f15`, `f16`, the fate cards
  `fate14` to `fate16`, the Witness token (`figure/witness.webp`) and a city with a Seat for each
  color (`figure/{b,r,w,y}-city-seat`, fresh and damaged). Both deploy trims (`deploy.yml`) delete
  all of `f14` to `f16` today, and `fate14.webp` to `fate16.webp` with them. Each PR keeps its
  fate's Fate card and its Act II cards in both.

### 1.1 The rules the rulings rest on

Read on 2026-12-21 in the campaign rulebook, the base rulebook, and the publisher's errata and FAQ
lists. Paraphrased here; the rulings in sections 2 to 4 cite them by page.

- **Tokens a fate adds** (p27) cannot be harmed unless their card says so. One its card calls
  Loyal is its player's color to them and a rival's piece to rivals. Its player may build where it
  stands, and it meets any rule that needs a Loyal piece, the Empire's Presence law included.
- **Harm** (p27) is choosing a player as a battle's defender, and hitting, damaging or destroying
  their pieces.
- **Frozen resources** (p27) cannot be spent, given or discarded, not even by Outrage, except as
  the card freezing them says. Rivals may still steal and take them. All of them return to the
  supply at the Intermission (p28).
- **Counting** (p27). The resources a player "has" are all those in their play area: on their
  board, on their cards, and on tiles such as the First Regent's. The FAQ on Keeper's Solidarity
  says the same, frozen ones included, and the Cartels' FAQ counts a Cartel's supply for it.
- **Attached cards** (p27). A card is attached to a Court card that has no attached card. Securing
  a card secures its attached card too. A player forced to attach, who cannot meet every
  condition, still attaches and breaks as few as they can. When a Court card leaves, its attached
  card slides down into its place. At the Intermission attached cards go to the Court deck with
  the rest (p28).
- **Protected Guild cards** (p27), an X in place of the raid cost, leave their holder only when
  the holder provokes Outrage of the card's suit.
- **Cards that hold resources** (base p17). Those resources can be spent and count for ambitions,
  and are stolen only as the card says. When the card is discarded or buried they return to the
  supply. The FAQ on the Arbiter treats such a card as resource slots without limit for its type.
- **Rearranging** (base p17). A player who takes or is given a resource may rearrange their slots,
  and discards what they cannot hold. A city that returns to its board and covers a slot makes its
  player do the same. The rule names taking a resource and being given one side by side.
- **Outrage** (base p16) discards all the resources of the type that the player has, and their
  Guild cards of the suit.
- **The Prelude** (base p17, p20). Resources are spent there to use their actions or not, as the
  player likes, and a Prelude action may be taken any number of times; a card that limits its own
  says so.
- **Fate Crises** (p18) are those of cards that players hold.
- **The end of a chapter** (base p19) scores the ambitions, then returns the Trophies if Warlord
  was scored and the Captives if Tyrant was. Neither rulebook says where an objective's "at the
  end of a chapter" falls in that order, and no FAQ entry does.

## 2. The Pacifist (F14)

**Setup.** Clear all Outrage. Gain the Witnesses ability and the Well of Empathy lore. Place a
Witness token, spyglass side up, at each Weapon planet. Replenish the fleet.

**Objective, 16, 14 or 12.** Commit to Pacifism: at the end of a chapter, 2 for having no Trophies
and 1 for having no Captives. Spread Empathy: 1 for each Psionic spent in their Prelude while
Empath is declared (FAQ: a resource spent as Psionic through Loyal Empaths counts).

**Witnesses** (ability). Witnesses are the Pacifist's Loyal pieces. They may move Witnesses they
control, and carry them along when they Catapult ships (FAQ: on any move of Loyal ships, and only
Witnesses they control). Prelude, by the errata: flip a Witness they control at a Psionic planet
to its Psionic side and take it; if they do, they may declare Empath without placing the zero
marker.

**Well of Empathy** (lore). Defending in battle, Trophies they would take are returned and they
gain 1 Psionic for each. They may hold any number of Psionic on the card, 2 keys each to raid.

**Resolution.** Completed: scrap Witnesses, the Psionic Liaisons and both Itinerant Empaths, and
add the Witnesses on the map to the supply as Psionic. Failed: scrap Witnesses and the Witnesses
on the map, and add the Psionic Liaisons and both Itinerant Empaths to the Court deck. The
reference has the two branches reversed; the card governs.

**Rulings, each a default:**

1. *Four tokens, four planets.* The board has exactly four Weapon planets at every count, so each
   gets one and none is left over. Verified.
2. *A Witness is a piece*, a new kind `Witness` in `MODE_PIECES` (`ids.ts`), in a system, as a
   Hegemon's Banner is. Pieces sit in systems, so "at a planet" is in that planet's system.
3. *Controlling a Witness* is controlling its system (`rules`), as for the Planet Breaker's
   Fragments. The cards do not define it.
4. *A Witness cannot be harmed* (p27, tokens). It takes no hit, is never a Trophy and adds nothing
   to control: hit lists pick pieces by kind and control counts fresh ships (verified). Today any
   piece makes its owner a battle target (`enemiesAt`, `battle.ts`), so the campaign's `mayHarm`
   refuses a battle against the Pacifist where they have only Witnesses.
5. *A Witness is a Loyal piece wherever one is needed* (p27, tokens): the Pacifist may build
   where one stands alone, and as a Regent it meets the Presence law there. `present`
   (`control.ts`) already reads any piece of the color, so this needs no change.
6. *Moving.* With the Move action, as ships move. Alone, one leg and no Catapult, from a system
   the Pacifist controls: an "only Witnesses" answer to the fleet's count, as `withFlagshipOnly`
   is (`flagship-move.ts`). With Loyal ships on any move, Catapult legs included, from a system
   they control (FAQ). The Flagship's code is the pattern but not the code: it carries one piece
   as a yes or no (`alongAsk`, `withTheRun`), and up to four Witnesses may share a system. The
   question is how many go, the move names which, and each further Catapult leg asks again of
   those still with the run. A Regent's move with Imperial ships takes the same question
   (`performRegentMove`, `movement.ts`). *Inference for the shape.*
7. *The flip*, for each Witness they control in a system with a Psionic planet, any number in one
   Prelude: the card sets no limit, and a Prelude action without one may be repeated (base p20).
   The token leaves the map and the Pacifist gains 1 Psionic from four set aside at setup for the
   tokens' other sides, so the gain never fails; the overflow asks as usual. After each flip they
   may declare Empath if a marker is left, with a Skip, as the Liaisons and the Lesser Regent
   declare (`takeAmbitionMarker`, `afterDeclarePeek`), with no zero marker.
8. *Spread Empathy* counts, in the Pacifist's own Prelude while Empath is in `declared`:
   - each Psionic token they spend, whatever it buys: its own action, another type's through a
     Loyal card, the battle option, or nothing at all. The rule has a resource spent with or
     without its action (base p17), and the engine's offer for it is a spend for nothing
     (`prelude.ts`). Psionic spent from the Well counts. *For section 5.*
   - with Loyal Empaths (FAQ), each other resource spent as Psionic: for an action Psionic would
     buy, or for nothing. The engine records "spent as" only where the resource could not buy the
     action itself (`via`, `prelude.ts`), so the count reads the card held and the action taken,
     not `via` alone.
   - not a resource discarded to pay a card, as Relic Fence asks: the rules keep "spent" and
     "discarded" apart (p27, frozen resources). *Inference.*

   The spends are `turn/prelude-spend`, `turn/prelude-battle` and `turn/prelude-discard`, wrapped
   as the Advocate's objective wraps its Guild uses (`module.ts`). The reference counts every
   resource paid, at any time.
9. *Commit to Pacifism* reads the Trophies and Captives as the chapter ends, before the ambitions
   are scored and the piles return (section 1.1: the rules are silent on the order). A new
   optional `FateAct.beforeScoring` is read by a new campaign case for `ambition/score`, which then
   runs the base scoring. A game with no such fate scores exactly as before. A Blight Trophy is a
   Trophy. *For section 5.*
10. *The Well's Trophies.* Where the Pacifist defends, each attacking piece they would take goes
    home to its owner, and they gain 1 Psionic for each, none where the supply is empty. The
    battle already sends a piece home where the defender has no Trophies box, and asks an attacker
    whose city came home to settle their slots before the raid (`performHit`, `cityHome`; base
    p17). A new engine hook lets a mode say that a defender takes no Trophies, so the Well uses
    that path. The campaign's `battle/hit` case, today the Admiral's alone, counts the pieces and
    gains the Psionic. It goes straight onto the Well, which always has room, so the attacker's
    hits are not stopped for a question (*for section 5*).
11. *The Well holds Psionic* as slots without limit (base p17; the Arbiter's FAQ):
    - a pile registered at setup, with `alsoHolds`, `alsoSpendable` and `alsoRaidable` at 2 keys,
      as the Pirate Hoard has;
    - a place in the arrange step, which knows no card today (`offerArrange`,
      `standard-actions.ts`): a new engine hook adds a mode's places, and a Psionic moves between
      the slots and the Well there, either way, since it is not frozen. The arrange screen draws
      the Well as a place;
    - Psionic Outrage discards its Psionic with the rest (base p16). The Pirate Hoard's card
      exempts the Hoard, and frozen resources are exempt (p27); the Well is neither. The engine's
      Outrage sweeps the board's slots only, so the campaign discards the Well's in
      `outrageProvoked`.

**Screens.** Witnesses drawn on the map through the piece art. The flip on the Prelude screen,
then the declaration on the ambition track with its Skip. The carry-along as a count. The Well's
Psionic on the player board, as the Hoard's are, and the Well in the arrange screen.

**Size: large.** A new piece kind that moves in numbers, a Prelude choice, a battle hook, a
resource pile that is a place to arrange, and the scoring case. The reference's file is about 250
lines, plus about 50 in shared files; this is more, for the arrange place and the carry.

### 2.1 As built (PR B2)

Built as above, at rules version 19 (`BUILT_FROM`), in `packages/campaign/src/pacifist.ts` and
`witness-move.ts`. What the build settled where the rulings left a choice:

- *Moving with ships* (ruling 6). The question comes before the move is made, as the Flagship's
  does, for a fleet's opening leg, each further leg of its run, a Seeker Golem's launch and
  Sprinter Drives' further move. Control is read where the move begins. A further leg does not
  read it again at each gate, as the reference does not: the Witnesses with the run stay with
  it. A run that left them names none, so it takes none up at a gate.
- *A regent* is asked how many Witnesses go, then how many Imperial ships. Neither changes the
  other's limits: a Witness is not a Loyal ship, so it brings no Imperial ship along.
- *Moving alone* pays no toll at a rival's Gate Ports, which takes a ship, and does not launch.
  From a system with a fleet it is an answer to the fleet's count. A system without one can be
  controlled only by a regent, through the Imperial ships there, and the Move offers it itself.
- *The flip* takes a token from a pile set aside at setup (`witness-psionic`) by way of the
  supply, so it settles the slots as any gain does. The declaration is asked after the slots are
  settled, on the ambition track, with a Skip in the hint bar.
- *Spread Empathy with Loyal Empaths* (ruling 8). A resource spent for an action counts where the
  lead card would let a Psionic buy that action. So a Fuel spent to Move counts under a
  Mobilization lead and not under a Construction one.
- *The Well's Trophies* (ruling 10). `takesNoTrophies` is asked of the battle's defender. Where the
  Empire defends and the Pacifist is the First Regent, the Pacifist takes the Trophies without
  being the defender, so those stay. *Inference.*
- *The Well in the arrange step.* `arrangePlaces` names the pile, what it takes and what a raid of
  it costs, which the dialog draws above it as it does above a slot. A Psionic moved between the
  Well and a slot counts toward the arrange step's cap of 6 moves; one arriving with no slot may
  always go on the Well.
- *The Prelude screen* drew a tile for each type in the slots alone, so a type held only on the
  Well had none. It now reads the campaign's cards too. That mends the Pirate Hoard's as well: a
  type held only on the Hoard could not be spent from the screen.
- *Saves.* Four new ones, in games of two: the setup's replenish, two Witnesses beside a moving
  fleet, a Prelude with a Witness to turn, and the slots being arranged with the Well beside them.
- *Same-seed.* 108 campaign games of two, three and four, recorded under no version, under 17 and
  under 18, played to the end on main's engine and on this one: the same log, line for line.

## 3. The Peacekeeper (F15)

**Setup.** At two players, return the Weapons on the Warlord box to the supply. Clear all Outrage.
Provoke Weapon Outrage. Gain Oath of Peace and Arsenal Keepers. Replenish the fleet.

**Objective, 18, 16 or 14.** At the end of a chapter, 1 for each Weapon they have and 1 for each
Weapons planet they control; for objectives the First Regent controls what the Empire does.

**Oath of Peace** (lore). Scrap it if not the Peacekeeper. Return every Trophy gained but Blight.
Never declare Warlord, and gain no Power from it, while still ranking to keep rivals from it.
Never change the Imperial Policy to War or enforce War.

**Arsenal Keepers** (Guild, Weapon, an X for keys). On taking a Weapon, even for the Imperial
Trust, its holder may put it on the card instead (FAQ: one gained from the supply, as by a tax,
too). Weapons there are frozen, 2 keys each to raid.

**Resolution.** Completed: the 2 Arms Interests to the Court deck. Failed: scrap Oath of Peace,
and add Arsenal Keepers to the Court deck if they still have it.

**Rulings, each a default:**

1. *The Warlord box.* Setup E puts two rolled clusters' resources on the ambition boxes before
   the fates are set up, and a Weapon there feeds Warlord (`PHANTOM_AMBITION`). The Peacekeeper's
   setup moves the Weapons on the boxes to the supply. Verified.
2. *Clear, then provoke.* `provokeOutrage` discards every Weapon in their slots and every Weapon
   Guild card but Loyal ones, and places an agent only for an Outrage not already held, so the
   clear first puts one on the Weapon slot. They begin Act II unable to spend Weapons in the
   Prelude (`canSpendForPrelude`), and Weapons still count to the objective: Outrage blocks
   spending, not holding. Arsenal Keepers is gained after, so the provoke does not take it.
   Verified.
3. *Weapons they have* are all those in their play area (p27, counting): in their slots, on
   Arsenal Keepers, in the Imperial Trust while First Regent, and the Weapon supply while they
   hold the Weapon Cartel, as the Pirate counts a rival's (`rivalCount`, `pirate.ts`).
4. *Weapons planets they control*: a planet whose resource is Weapon (`planetResource`) in a
   system they control under the objectives' rule (`controls`, `control.ts`), as the Founder
   counts.
5. *Declaring.* There is no one declare prompt: Warlord is offered by a played card, Galactic
   Bards, Tycoon's Ambition, Populist Demands, the Lesser Regent and Weapons Liaisons, the six
   places that take a marker (`takeAmbitionMarker`). A new engine hook,
   `mayDeclare(state, faction, ambition)`, is read at each, and the campaign refuses Warlord to
   the Oath's holder. Weapons Liaisons' attach, which can only declare Warlord, is not offered to
   them.
6. *Scoring.* They are ranked for Warlord and paid nothing for first, second or a tie, as the
   two-player phantom and Proud keep a seat they do not pay: a new hook in `performScore`.
7. *Trophies.* Every Trophy they gain but Blight goes back to its owner, from every source, as
   the card says: battle, the base actions, the Caretaker, the campaign Court and the Summit, nine
   places in all. One `interrupt` in `CAMPAIGN_HOOKS` does it after each step, as
   `buryOfficersOfOutlaws` does (`admiral.ts`), sending each piece where scoring would
   (`returnPile`, `ambitions.ts`). The reference returns battle Trophies only.
   - *A city* goes back on its owner's board, and where it covers a slot its owner settles their
     slots at once (base p17). The interrupt asks them, keeping the step it broke into to resume,
     as Sycophants asks (`askSycophants`, `planet-breaker.ts`). A raid may follow at once, and a
     token in a covered slot is hidden from it, so the question cannot wait.
   - *To confirm in B1:* that no question resumed this way was built from the owner's slots.
     *Inference.*
8. *The Policy.* At the Edicts (`performEdicts`), the only place the Policy changes, a First
   Regent holding the Oath is not offered "Change to War", nor "Enforce" while War is the Policy.
   One answer always remains.
9. *Scrap it if not the Peacekeeper.* Nothing in Act II gives a lore card to another player, so
   the line has nothing to do before Act III. *Inference.*
10. *The Commonwealth* in the Oath's FAQ is not built, so nothing changes for it.
11. *Arsenal Keepers' card* is a Guild entry with a key cost of 0 (the X), protected (p27;
    `isProtected`): it leaves only by a later Weapon Outrage, and its Weapons then return to the
    supply (base p17), through `cardLost`, as the Merchant League's do. Its pile copies the
    League's: frozen (`frozenOf`), held (`alsoHolds`), and, unlike the League's, with a raid cost,
    2 keys each (`alsoRaidable`). The Intermission's Clear Pieces returns its Weapons with the
    other frozen resources (p28). The pile is registered at the Peacekeeper's setup, so older
    games' Intermissions replay unchanged.
12. *Taking a Weapon* is gaining one from the supply, as by a tax (FAQ), stealing one, collecting
    one for the Trust (the card), and being given one, as the War Policy and a Summit give
    (*for section 5*). The card says "instead", so the question comes before any discard: with no
    free slot, the card saves the Weapon.
    - *Where.* The paths that gain a resource end in `overflowThen` (`standard-actions.ts`), which
      goes on, or builds the arrange question from the slots as they stand. A new engine hook is
      read at its top, before either. The campaign keeps the Weapon tokens it has already asked
      the holder about; for each new one in their slots or overflow it asks "onto Arsenal Keepers,
      or keep it", and then calls `overflowThen` again. Asked after the arrange question is built,
      the answer would leave that question offering moves of a token that is gone.
    - *The Trust.* The collection moves a token straight to the Trust (`edicts.ts`) and takes a
      branch of its own.
    - *To confirm in B1:* that each place that gains a resource (`gain`, 23 today) and each steal
      reaches `overflowThen` before the next question. *Inference.*

**Screens.** The Arsenal's Weapons on the player board. The put-on-the-card question as a modal
with the card's title. Warlord missing from the holder's declarations, and the Edicts' War answers
missing.

**Size: medium to large.** Small rules, but the Oath touches every declaration, the scoring and
every Trophy, and Arsenal Keepers every gain. The reference's file is about 250 lines.

### 3.1 As built (PR B1)

Built as above, at rules version 18 (`BUILT_FROM`), in `packages/campaign/src/peacekeeper.ts`.
What the build settled where the rulings left a choice:

- *The shared replenish* is `replenish.ts`. The Blight Speaker keeps its own action,
  `campaign/blight-speaker-replenish`, which its journals hold; the Peacekeeper's is
  `campaign/replenish`, which names the fate for the question. B2 and B3 use it too.
- *The engine hooks.* `mayDeclare` is read at the six places (ruling 5): a played card, Galactic
  Bards, Tycoon's Ambition and Populist Demands in the engine, the Lesser Regent and the Liaisons
  in the campaign. `scoresPower` zeroes a place and its `ambitionBonus` too, and logs "takes no
  power". `beforeSettle` is read at the top of `overflowThen`.
- *The Trophies* (ruling 7) go back from one `interrupt`, whatever their source. A city sends its
  owner to settle their slots, the step it broke into kept and resumed after, as Sycophants'
  offer is. The question to confirm: a city reaches the Oath's holder by battle or by a Summit's
  deal. In battle the step resumed is the next hit or the Confirm, built from pieces, and the raid
  is built after the owner settles. A deal goes on to a `then` that settles both players, so
  nothing is resumed stale. *Verified for these two.*
- *Taking a Weapon* (ruling 12). The question to confirm: not every gain reaches `overflowThen`.
  The guild Preludes that fill slots, Ambitious, Resettle, the Pathfinder's search and the raid's
  take into an open slot do not. So the campaign asks in two more places: on a steal as it is
  placed (`stealInto`, which covers raids and Silver-Tongues), and between steps (`interrupt`)
  for a Weapon still not asked about, before the next step that is not a question. A Weapon taken
  just before a question is asked about after it.
- *Weapons held as the card is gained* were not taken, so they are not asked about. The
  `interrupt` notes them the first time it sees a new holder (campaign state `arsenal`).
- *A Weapon collected for the Trust* is asked about as the collection is made, the collection
  asked again with the answer (`arsenal: true` or `false`). Their own Weapon added to the Trust is
  not taken.
- *Arsenal Keepers' Weapons* are offered to a rival's Demand and steal as frozen resources, with
  `from: 'Arsenal Keepers'`.
- *Saves.* Three new ones, in games of two: the setup's replenish, Arsenal Keepers' question, and
  the Edicts with the Peacekeeper the First Regent. A declaration without Warlord needs a 7, which
  those games do not play; `peacekeeper.test.ts` shows it at every place.
- *Same-seed.* 72 campaign games of two, three and four, recorded under no version and under 17,
  played to the end on main's engine and on this one: the same log, line for line.

## 4. The Warden (F16)

**Setup.** Take the 6 Seat tokens. Gain Claims of Nobility. Put the 6 Lord titles in the supply.
Add the laws Seats & Fiefs and Feudal Law, explained to everyone. Replenish the fleet.

**Objective, 22.** At the end of a chapter, 2 for each Seat they control, and (by the errata) 1 for
each city on the map in the Fiefs they are Lord of, Free cities and Seat cities included.

**Claims of Nobility** (lore). Crisis: its holder must take Claim Fief. Claim Fief (Tax), by the
errata: attach the card to a Court card; if they do, place a Seat above a Loyal city they control
in a cluster with no Seat.

**Seats & Fiefs** (law). A city's Seat makes its player Lord of the cluster, their Fief, with its
title. Rivals with a Loyal city or a Flagship there are their Vassals, in that Fief only. A Seat
city removed from the map (errata: by any means; FAQ: a city replaced is removed) returns its
Seat and title.

**Feudal Law** (law). A Lord may tax any city in their Fief, ignoring control, and takes a Captive
from a rival Vassal's. A Lord who harms their Vassal in the Fief, or a Vassal who harms their Lord
there, provokes Outrage with all the Fief's cities: in battle after the hits and before the raid,
always, even with no hits (FAQ). A Vassal who destroys a rival Vassal's city there provokes none.

**Resolution.** Completed: gain Warden's Levy, the 2 Feast Days to the Court deck, scrap
Skirmishers and Sworn Guardians. Failed: scrap Claims of Nobility, the Seats not on the map and
their titles, Warden's Levy and the Feast Days, and add Skirmishers and Sworn Guardians to the
Court deck. Seats on the map, their titles and both laws stay either way.

**Rulings, each a default:**

1. *Seats are campaign state*, cluster to the city piece, as the Hammer and the Portal are
   (`state.ts`). Keyed by cluster, a token always matches its cluster. Lord and Vassal are worked
   out, not stored, and the titles are shown, not held as cards. A Seat is a token and cannot be
   harmed apart from its city (p27).
2. *The Lord is the Seat city's player* (Seats & Fiefs). The objective's "if you placed its Seat"
   is the same player throughout Act II: a city that changes hands counts as removed (the FAQ on
   Seats & Fiefs), and only Feast Day, an Act III card, keeps a Seat on a new city.
3. *A Seat comes off* by one `interrupt` after each step: a Seat whose city is no longer in a
   system of its cluster returns, title with it. No single hook removes a city today: battle,
   Ruthless, Annex, Prune, Song of Freedom, a Summit's cede, Break World, the Intermission and a
   Flagship's gain each do. The reference misses the Intermission's.
4. *A Flagship's cities* sit on its board, in no system (`flagship.ts`), so they take no Seat and
   count to no Fief, as the objective's errata has it. A Flagship in the Fief's systems makes its
   owner a Vassal.
5. *Claim Fief* is a Tax alternative from a lore, as the Hegemon's Call Spirits is (`FATE_ALTS`,
   `guild-actions.ts`), offered while a Court card in the row has no attached card (p27; agents
   on the card do not matter). The Seat goes above a Loyal city in a system they control
   (`rules`), in a cluster with no Seat, and must be placed where one can be. Where none can, the
   card is still attached.
6. *Attached and secured.* The card attaches as the Liaisons do (`performLiaisonAttach`), leaving
   `state.lores`. Whoever secures that Court card takes it (p27), as a lore: a new branch where an
   attached card is taken (`takeAttached`, `court.ts`, and the base secure), as `performTakeLore`
   takes one. A rival who holds it may claim Fiefs and becomes a Lord ("players" add Seats). Only
   the Warden scores Seats.
7. *The Crisis* joins the held cards with a Crisis (`WITH_A_CRISIS`, `magnate.ts`), free of any
   pip. An attached card has no holder and so no Crisis (p18).
   - *A forced attach* (p27). Where every Court card already has an attached card, the holder
     still attaches it, to a card of their choice, beside the one there. The Seat follows as in
     ruling 5. The action taken by choice is not forced, and waits for a free card.
   - *The runner.* The Fate Crises runner today takes only a Crisis that asks nothing and moves
     no card, and reads its list afresh at each step (`performFateCrises`, `events.ts`); Claim
     Fief asks twice and moves the card. The runner learns to take a Crisis that asks, and keeps
     the list it began with. The Merchant League's and Golem Hearth's Crises must play exactly as
     before.
8. *Taxing a Fief.* Composed into `mayTax` after the Truce bar (`underTruce`, `laws.ts`), so a
   Regent Lord still may not tax a Regent Vassal's city beside Imperial ships (the titles' FAQ).
   The Truce reads Imperial ships present, where the FAQ says under Imperial control; the existing
   test stands, as for every tax. A rival Vassal's city gives its Captive, even where Imperial
   Authority or the Control Array would give none (`taxCaptures`). Closed Economy is not built, so
   the FAQ's Outlaw limit has nothing to bind.
9. *Harm in battle.* Choosing a defender is harm (p27), so the battle's attacker harms the
   defender whatever the dice, which is the FAQ's "always". The defender's intercept is a hit the
   attacker deals themself, as the FAQ on Warden's Levy classes it, and is not the defender
   harming.
   - *When.* Lord and Vassal are noted as the dice are rolled, as `noteImperialAttack` notes the
     Admiral's, since a Seat may come off mid-battle; the campaign's `battle/roll` case is the
     Admiral's alone today. The Outrage is provoked in `battle/finish`, which every battle
     reaches, before the raid.
   - *Not the railgun's volley.* It ends through the same step with `railgun` set and goes on to
     the battle itself (`performFinish`, `battle.ts`; `afterVolley`), so the Outrage waits for
     that battle's finish.
   - *Galactic Rifles* hits and finishes through that step, and harms its target too.
   - *Harm outside battle*, from rules version 31. The first build left it out. A Martyr (Survival
     Overrides), a Warrior Golem and Break World each destroy pieces of a rival's, and are harm to
     every one of them who is the actor's Lord or Vassal there. Lord and Vassal are read before the
     pieces go, the Fief's cities after, and one action provokes once, however many Vassals it
     reaches (`harmOutside`, `warden.ts`). Ruthless is a leader's trait, and the campaign has no
     leaders. The screens say so before each: on the Martyr's button, in the Golem's hint and on
     Break World's row.
10. *"Outrage with all the Fief's cities"* is `provokeOutrage` once for each resource type of a
    planet with a city in the Fief, as the raze reads a city's type. *Inference.*
11. *The Vassals' exemption* is a new engine hook, read where a raze provokes Outrage
    (`razeOutrage`, and Ruthless), which the campaign answers for a Vassal razing a rival Vassal's
    city in the Fief. The raze itself still happens: its flag also gates the ransack.
12. *The objective.* "A Seat they control" is a Seat city in a system they control under the
    objectives' rule. "Each city on the map in their Fiefs" is every city piece, any color, Free
    included, in the systems of their Fiefs' clusters.
13. *Claims of Nobility attached at the Intermission* goes to the Court deck with the other
    attached cards (p28), as `intermission.ts` does today, so it needs no code. It matters only
    for Act III.

**Screens.** A Seat drawn as a city with a Seat, in its player's color. Each player's titles on
their board, as the Pathfinder's Clues are. Claim Fief picks a Court card, then a city on the map.
The two laws in the fate reader, as the Hegemon's law is, and on the Empire sheet, whose note that
its laws come from an Act I Resolution card changes. The Crisis on the Crisis panel.

**Size: large, the largest of the three.** Claim Fief, the attach and its secure, a Crisis that
asks, the tax, the harm and its exemption, and the Seats' removal. The reference's file is about
300 lines, plus about 80 in shared files.

### 4.1 As built (PR B3)

Built as above, at rules version 20 (`BUILT_FROM`), in `packages/campaign/src/warden.ts`. What the
build settled where the rulings left a choice:

- *Seats.* `settleSeats` runs first in the campaign's `interrupt`, ahead of anything else that
  stops there, so no question is asked with a Seat above a city that has gone. The Seat and its
  title come off in one line of the log.
- *Claim Fief's control* (ruling 5). Taken by choice it reads `rules`, as the Tax it is does, so a
  regent may claim through the Imperial ships on their own turn. At the Crisis it reads law 14's
  control, as the other Crises do. *Inference.*
- *Its two questions.* The Court card is picked on the shelf and the city on the map. The city is
  asked even where there is one, and with no Cancel, since the card is attached by then. Two of a
  player's cities in one system are one choice.
- *The Crisis's runner* (ruling 7). The list of held Crises is carried in the action only where
  Claims of Nobility is in it, so a game without it plays and records as it did. The stop that
  follows a Crisis that asked (`campaign/fate-report`) says what the answers did.
- *A second attached card.* `takeAttached` is now one function in the engine, for the base secure
  and the campaign's. It takes every card attached: a lore joins the lores, a Faithful card the
  hand, and a Guild card the secured ones. The Court rail and the shelf draw them all.
- *Harm at the railgun's volley* (ruling 9). Where the volley leaves the attacker nothing to roll,
  the battle ends there and the volley's step provokes the Outrage, as the defender was chosen.
  Otherwise the tie is the one noted at the dice, since the hits may take the city that made it.
- *A raze between Vassals* (ruling 11) is the `razeProvokes` hook, read in battle and by Ruthless.
- *The dice window* warns of the harm before the roll, with the types it provokes (`harmProvokes`).
  The map's hint does before a volley of Galactic Rifles, which provokes it hits or none, and so
  does the list of targets where a system has several (`volleyProvokes`).
  A system's tip names its Lord and their Vassals. The shelf says when no city can take a Seat,
  since the card is attached and lost to the Court all the same. None was in the screens above.
- *The new-game note* now reads "Acts I and II, for two to four players. No bots.", the words the
  project owner approved.
- *Saves.* Six new ones, in games of two: the setup's replenish, Claim Fief's Court card and its
  city, the Crisis, a Lord's Tax beside a Vassal's city, and an attack that is harm.
- *Same-seed.* 144 campaign games of two, three and four, recorded under no version, under 17,
  under 18 and under 19, played to the end on main's engine and on this one: the same log, line
  for line.
- *Whole games.* 54 seeded games of two, three and four under 20 play to the end of Act II and
  replay, with the Warden dealt at every count.

## 5. Rulings for the project owner

These are the ones the rules leave open, or where the default is simpler than the rule. Each was
settled by the project owner on 2026-12-21 as its default.

1. **Commit to Pacifism is read before the ambitions are scored** (Pacifist 9). The rules give
   no order. Read after, it would pay whenever Warlord or Tyrant was scored, whatever the
   Pacifist had taken.
2. **Spread Empathy counts a Psionic spent for nothing**, and with Loyal Empaths any resource
   spent as one (Pacifist 8). The rule has a resource spent with or without its action. The
   alternative, and the first draft's default: only a spend that takes an action.
3. **The Well's battle gain goes straight onto the Well** (Pacifist 10). By the rule the Pacifist
   chooses a slot or the Well, and the raid that follows reads that choice. The alternative: stop
   the attacker's hits to ask the Pacifist each time.
4. **Arsenal Keepers asks on every Weapon taken, a gift included** (Peacekeeper 12). The card
   says "take", the FAQ reads a gain from the supply as taking, and the base rule names taking
   and being given side by side, which leans the other way. The alternative: not the War
   Policy's Weapon, nor a Summit's transfer.
5. **Feudal harm in an attack is the attacker's** (Warden 9), Galactic Rifles' among them. The
   hits a defender deals back, by intercepting or with Railgun Arrays, are not the defender
   harming. The rule's other harms were left for later, and count from rules version 31.

Settled by the rules since the first draft, and no longer open:

- A lone Witness is a Loyal piece wherever one is needed (p27).
- The Witness flip may be taken for each Witness in one Prelude (base p20). The first draft had
  it once a Prelude.
- The Oath returns every Trophy gained, from every source (the card), and a returned city's owner
  settles their slots at once (base p17).
- Psionic Outrage discards the Well's Psionic (base p16).
- A Weapon Cartel's supply counts as Weapons the Peacekeeper has (p27, and the Cartels' FAQ).
- A Crisis attaches Claims of Nobility even where no Court card is free (p27).
- Claims of Nobility attached at the Intermission goes to the Court deck (p28). The first draft
  gave it back to the Warden.

## 6. The PRs

Serial, each on updated main, each with its own rules version. Smallest first. Checks are in
addition to the full test run, the typecheck, the replay of every older save, and saves of the new
fate's setup, objective and each new question.

| PR | Scope | Check |
| --- | --- | --- |
| B1 | **The Peacekeeper** (section 3), the shared replenish (section 1), and the hook read before a gained resource is settled. | The Blight Speaker's saves replay unchanged. Same-seed against main, none changed. The two-player Warlord box emptied. Warlord refused at every declaration, and its scoring ranked and unpaid. A Trophy from battle and from a secure returned, and a returned city's owner asked to settle before the raid. The Edicts without War. A taxed, a stolen and a given Weapon each asked onto Arsenal Keepers, one with no free slot before the arrange question. The objective with Weapons on the card and in the Trust. A later Weapon Outrage taking the card and its Weapons. |
| B2 | **The Pacifist** (section 2), and the hook that adds a place to the arrange step. | Same-seed against main, none changed. Two Witnesses carried from one system and one left, on a Catapult and on a plain move; one moved alone; a battle refused against Witnesses alone; a build beside one. Two flips in one Prelude, each with its declaration and no zero marker. Spread Empathy for a Psionic spent for nothing, and for a Fuel spent to Move with Loyal Empaths. Commit to Pacifism in a chapter where Warlord scores. The Well's Trophies, its raid, a Psionic moved onto it and off it, and a Psionic Outrage emptying it. |
| B3 | **The Warden** (section 4). | Same-seed against main, none changed, as the Fate Crises runner, the attached secure, the raze hook and `mayTax` change. Claim Fief by action and by Crisis, and by Crisis with no Court card free; a rival securing the card and claiming. A Seat removed by battle, Song of Freedom and the Intermission. A Lord's tax of a Vassal's city and of a Free one. Feudal Outrage with no hits, none at a railgun's volley, and a Vassal's raze with none. The new-game note's words asked for. |

## 7. Not covered

- Act III of these three fates, and every card their Resolution cards bring in.
- The kept fates' Act II entries: the eight "A" fates a player keeps into Act II. They are designed
  in [29](29-kept-fates.md), from the cards and against the reference's live build. Its public
  source has none of them, which an earlier line here took for the reference having none.
- The "C" fates and Act III.
- Campaign bots. Built since: [31](31-campaign-bots.md).
- The Crisis of the Plot to Kidnap (`kidnapCrisis`, `young-light.ts`) read any attached card as
  The Young Light already attached. With Claims of Nobility or a Liaison attached to the Plot,
  The Young Light was not taken from its holder. Found building B3, and corrected with the kept
  Caretaker ([29](29-kept-fates.md), PR K5), at rules version 27.
- The cities a chapter's scoring returns (`returnPile`, `ambitions.ts`). Their owners were not
  asked to settle the slots they cover until their next gain, where base p17 has it at once. Since
  the board that opens after every gain ([07](07-resources.md)) they are, before the next chapter.
