# 29. The kept fates: Act II for the eight fates drawn in Act I

Status: **proposed 2026-12-22**, and revised the same day against the reference's live build.
Section 10's rulings are open for the project owner. A design for the implementation sessions. It
follows [24](24-act-two-frame.md) (the act frame, and section 7, the draw),
[27](27-act-one-resolutions.md) (the cards Act I's Resolution cards carry into Act II) and
[28](28-pacifist-peacekeeper-warden.md) (the last of the fates drawn for Act II), whose decisions
stand. Decision 6 holds throughout: the publisher's errata wins over an older printed image.

How to read it: **Verified** means read in the source at main `781cbd3` on 2026-12-22.
**Inference** means my conclusion, to be confirmed by the session that builds it. A page number is
the campaign rulebook's ("p27") or the base game's ("base p16"). The cards are paraphrased from the
card notes in `docs/act2-digests/digest-f01.md` to `digest-f08.md` (kept out of commits), with the
publisher's errata and FAQ.

**The reference.** The reference implementation's public source (0.8.140) builds none of these
eight for Act II. Its live build (0.8.161) builds all eight. That build was read from its compiled
script on 2026-12-22, one fate at a time, and the notes are beside the card notes as
`hrf-live-*.md`. An earlier draft of this document said the reference had nothing to check against,
which was wrong. Each section's rulings now say where a default differs from the reference, and
section 10.1 lists the differences kept on purpose. The reference is a second reading and no
authority: where it and a card differ, the card, the errata and the FAQ decide.

The eight are the Steward (F1), Founder (F2), Magnate (F3), Advocate (F4), Caretaker (F5), Partisan
(F6), Admiral (F7) and Believer (F8). A player who completed their Act I objective may keep their
fate and play its Act II, or take the one fate they draw.

## 1. What the eight share

All verified unless marked.

- **What a game does today.** `dealNextFates` (`choose-fate.ts`) offers a fate to keep only where
  its Act II is built, and none of the eight is. So a player who completed is dealt one fate and
  takes it, where a player who failed has two to choose from ([24](24-act-two-frame.md) section
  7.2). This work ends that. Each fate can land alone: the moment `BUILT_FROM` holds its Act II,
  the draw offers it.
- **Only a completed objective leads here**, so only the completed side of each Act I Resolution
  card matters to what a kept fate carries in.
- **The frame needs nothing new to take them.** Each gets a `2:` entry in `FATE_ACTS` beside its
  `1:`. The act's setup clears the objectives and asks each fate's `setUp` in turn order
  (`performFateSetUp`, `next-act.ts`).
- **The Resolution is recorded and not applied**, as for the "B" fates: `RESOLVED_FROM` has Act I
  entries only, and the game stops after Act II's Intermission. Every card these eight Resolution
  cards bring in is Act III's. The Power lost on a failure is applied.

### 1.1 The Act I steps that must stop

Seven places move an Act I objective by asking which fate a player has and not which act it is.
Nobody can keep a fate today, so none is wrong yet. Each must read Act I's entry alone, or a kept
fate would be paid by both of its cards. The Blight Speaker already checks the act. The reference
tests the objective card at every one of these and never the fate, which is the same cure.

| Fate | Where | What it would do in Act II |
| --- | --- | --- |
| Magnate | `mayExport`, `performExport` (`summit.ts`) | Offer Export to the Galactic Core at the floor. The offer goes, not only its advance. |
| Magnate | `giftAdvance` (`magnate.ts`), by `noteGift` | Pay 2 for each Favor or resource given to them. |
| Advocate | `advocateMoves` (`advocate.ts`) | Pay for Guild card actions, if they secure Guild Overseers again. |
| Caretaker | `performGolemSpend` (`caretaker.ts`) | Pay 2 for every Golem spent. |
| Partisan | `afterInitiative` (`partisan.ts`) | Pay for getting the initiative. |
| Admiral | `afterPlacing` (`admiral.ts`) | Pay for Imperial ships placed. |
| Admiral | `afterTrophies`, `noteImperialAttack` (`admiral.ts`) | Pay for Trophies in a battle with Imperial ships. |

`onWin` and `onChapterEnd` go through the act's entry and need nothing.

**As built (PR K1)**: each of the seven reads the act, for all eight fates at once.

### 1.2 A fate's information, for each act

`FATE` (`fates.ts`) holds one act's information for each fate: the objective's name and lines, the
cards, the laws, the edicts. For these eight that is Act I's. The web's `START` table
(`apps/web/src/fates.ts`) holds one starting number for each, and the reader shows a fate in full
only for the act it is drawn for (`readInFull`).

- `FATE` gets an optional second record for a kept fate, `kept`, with the same act fields, and one
  function, `fateInfo(fate, act)`, that the fate sheet, the reader, the board's band, the choice
  and the art lists read. `START` is read by act the same way.
- In Act II a kept fate's reader shows its Act II cards first, then what it still holds from Act I.
- At Choose Fate the player reads the kept fate's Act II, as they read the one they drew.

**As built (PR K1)**, with the Admiral's the first `kept` record. What a kept fate still has from
Act I leaves out the cards its Resolution sent into the Court, which are the table's by then.

### 1.3 The Edicts in order

"Resolve all Edicts in order from lowest number to highest" (p20). Today two are hard-coded round
Govern the Imperial Reach (03): Guild Envoys Depart (00) before it, at two players, and Use
Imperial Foundries (55) after it, passed as its `then` (`withFoundries`). Five of these fates add
one.

| Number | Edict | From |
| --- | --- | --- |
| 00 | Guild Envoys Depart | the rulebook, two players |
| 02 | Imperial Quorum, in place of 03 | the Steward |
| 03 | Govern the Imperial Reach | the rulebook |
| 20 | Gain Monopolies | the Magnate |
| 25 | Call for Armistice | the Founder |
| 45 | Advocate's Demand | the Advocate |
| 55 | Use Imperial Foundries | the Admiral, Act I |
| 90 | Set Doctrine | the Believer |

The chain becomes a list in this order, each entry with a test of whether it is in force, folded
from the last so that each passes on to the next. `campaign/foundries` keeps its name and shape, as
old journals hold it. The "»" beside each number is on every edict's card, the rulebook's own
included, and carries no rule.

The reference has the same eight numbers. It keeps 03 in its list beside 02 and resolves 03's turn
by the Quorum's steps. Nothing stands between the two numbers, so the order of play is the same as
taking 03 out.

**As built (PR K2)**: the list is `edict-order.ts` in the campaign package, and a later fate adds
its entry there. Edict 03's own step is `campaign/imperial-reach`. The edicts a fate adds are held
in the campaign's state by their card's id (`edictInForce`), so the Quorum stays when its Steward
is gone.

### 1.4 Consent from a third player

Two of the fates' Summit cards need the consent of a player who is no party to the deal: the
Advocate's, to give a Guild card, and a Monopoly holder's, to give that resource. There is no such
step today: a deal is between two players, and a force is the caller's alone.

- **In Negotiations.** After the rival accepts, each player whose consent the deal needs, and who
  is not a party to it, is asked once for the whole deal, in turn order from the player who drew it
  up. A refusal ends the deal as the rival's own refusal does. A party to the deal consents by
  agreeing to it. Consent cannot be bought here: both cards give the force to the Call to Order
  alone. The reference lets whoever draws up a deal force it in Negotiations too, which is not
  copied.
- **In the Call to Order.** The caller may force the consent by returning 1 of that player's
  Favors, on top of what the action itself costs. Where they hold none, or choose not to, that
  player is asked. Nothing is paid until the consent is given, and a refusal puts the caller back
  at the Call to Order's choices. A force the caller cannot pay for in full is not offered. No
  consent is asked of a player forced to give their own card or resource (both cards' FAQ).

**As built (PR K4)**: `consentOf` in `summit.ts` says whose consent one action needs, and
`consentsOf` a whole deal's, so the Magnate adds a case to the first. An accepted deal is held with
the players it still waits for (`Deal.waiting`), and nothing in it moves until the last has
consented. A caller who holds one of that player's Favors is offered the action twice: with the
consent asked for, and with it paid.

### 1.5 The rules the rulings rest on

- **Attaching** (p27). A card is attached to a Court card that has none attached. Securing a card
  secures its attached card too, their When Secured in either order. If a card leaves the Court,
  its attached card slides down in its place and takes the agents. A forced attach happens even
  where a requirement cannot be met. The Imperial Council takes an attached card, decided or not
  (p14).
- **Securing** (base p13). The securer's own agents on the card go home and the rivals' are
  captured, and only then is the card's When Secured resolved.
- **Protected Guild cards** (p27) leave their holder only when the holder Provokes Outrage of the
  suit. So nobody may give one, by agreement or by force.
- **Counting** (p27). A count of the resources a player has takes everything in their play area, on
  cards and on tiles too.
- **Harm** (p27) is choosing as defender in battle, damaging, destroying or hitting.
- **Ransacking is securing** (base p16: "Secure any card that has any number of the defender's
  agents"). What a card does when its holder secures a card, it does for a ransack.
- **Winning** (p8) is first place, not tied. Second place is not a win.
- **Control of a system by the Empire** takes one fresh Imperial ship (`empireControls`).
- **The Intermission** (p28) returns Court cards and the cards attached to them to the Court deck,
  and frozen resources to the supply. Outrage is kept from act to act (Packing Up, p30).

### 1.6 Art, saves and versions

- **Art.** Every card face is in the repo (`f01` to `f08`), and the objective card of each act has
  its own pair (`actTwo`, 12 for six of them, 15 for the Partisan, 20 for the Believer). Both
  deploy trims (`deploy.yml`) keep only the Act I faces of these folders, so each PR adds its own
  to both. In the Magnate's folder the file `f03-24` is a second copy of card 23 and `f03-25` is
  the real 24; both are Act III's and neither is used here.
- **Three markers have no art of their own**: the Commonwealth Ambition marker, the War Profiteer
  marker and the Ideal markers. Each is pictured on its fate's setup card, and is cropped from
  there. Only the Wisdom face of the Ideal is pictured, on the setup card and on Doctrinal Faith.
  The Zeal face is drawn to match it, with its own letter and color.
- **A rules version each**, in the order the PRs land, from 21, in `BUILT_FROM`. A game recorded
  under an older version never offers the fate, so nothing here can run in one. New state fields
  stay undefined until their fate sets them, and engine changes go through hooks a base game leaves
  unset.
- **Nothing is hidden.** No card here is held in secret.

### 1.7 The Golems law at an act's setup

The Golems law (the Caretaker's, card 05, in force from Act I whoever holds the Golems) ends by
saying that the setup of Act II and of Act III turns every Golem Awake. The kept Caretaker's setup
card repeats it as its own fourth step, which is how an earlier draft of this document read it. It
is the law's, so it holds in every game with that law, with or without a Caretaker in Act II. The
reference turns them at every Intermission, for everybody.

**Main did not do this** at `781cbd3` (verified): `awakeGolems` was written only by `setAwake`,
called from `caretaker.ts` and `unstable.ts`, and nothing in `next-act.ts`, `intermission.ts` or
`resolution.ts` called it. A game where the Caretaker completed and drew another fate began Act II
with the Golems on the Golem Hearth still Sleeping, as the Resolution left them
([27](27-act-one-resolutions.md) section 6). The cure is one step in the act's setup, for every
Golem in play, from a rules version of its own so that older journals replay as they were. It is K0
in section 11, as it mends a game that can be played today.

**As built (PR K0)**, at rules version 21 (`GOLEMS_WAKE_AT_SETUP_FROM`): `wakeAtSetup`
(`caretaker.ts`) runs as the act turns over (`performActSetup`), before the Court is dealt. It asks
which Golems are in play and not who has which fate, so a scrapped Golem stays as it was and a game
without the law sees nothing. The log names the Golems that woke. It draws nothing and asks
nothing. No Golem is on the map by then, as either side of the Caretaker's Resolution clears it.
The kept Caretaker's setup (K5) has nothing left to do for its fourth step.

## 2. The Admiral (F7)

**Setup.** Shuffle Command Chaos into the Court deck.

**Objective, 30 at any count.** All of it only while the Admiral is a Regent:

- at a chapter's end, 1 for each planet the Empire controls;
- 2 for each Outlaw piece they take as a Trophy in battle;
- 2 for each Regent agent they capture, but not one given to them in a Summit.

**Command Chaos** (Vox). Crisis: attach Imperial Officers to it, and shuffle every Rogue Admirals
in the Court discard pile into the Court deck. When secured: influence once, the securer may become
a Regent, and it is shuffled back into the Court deck.

Rulings, each a default. The reference does the same unless a ruling says otherwise.

1. **A planet is any system but a gate.** A Broken World counts, as nothing says it stops being a
   planet.
2. **Any battle counts for the Trophies**, whoever attacks and with or without Imperial ships,
   which was Act I's condition. That includes a battle where the Empire defends and the Admiral
   takes the Outlaw pieces as First Regent. **Only a battle counts.** The reference also pays for
   pieces destroyed by Galactic Rifles and by Navy Reprisal, which the card's "in battle" leaves
   out.
3. **A ransack in battle counts**, by the FAQ on the Act I objective: agents of an Outlaw taken as
   Trophies when a city falls in battle. The reference never pays for them (section 10, ruling 7).
   A Blight and a Free building do not count: the card drops the first, and the Free States are no
   Outlaw.
4. **A capture counts, and no other way an agent comes to the Captives box.** A capture is what the
   rules call one. The engine has four: securing a Court card (base p13), taxing a rival's city,
   Abduct, and Gate Ports. A captive handed over in a Summit, or collected for the War Demand, was
   captured by someone else and pays nothing. So the advance is made where each capture is made,
   and a later card that captures must make it too. The first draft read it from the change in the
   Captives box. That gives the same count today, as the War Demand never takes a Regent's piece
   (p20), and would go wrong with the first card that gives or steals a captive, which the
   reference does in two places. The reference pays for securing, taxing and Abduct, and misses
   Gate Ports.
5. **The agent's owner and the Admiral are both Regents as it is captured.** Securing returns and
   captures the agents before the card's own text is resolved (base p13). So an Outlaw Admiral who
   secures Command Chaos and becomes a Regent by it is paid nothing for the Regent agents that were
   on it. The reference resolves the text first, and pays.
6. **The Crisis does nothing while Imperial Officers is in the discard pile or the Court deck**
   (the FAQ), read as the whole Crisis, the Rogue Admirals included. The reference still returns
   the Rogue Admirals then.
7. **It takes the Officers from whoever holds them**, though they are protected: the card names
   them. If they are in a Court slot, they leave it, its agents go home as for any card a Crisis
   takes from the Court (`agentsHome`), and it is refilled. The reference leaves them in the slot.
   If they are attached to it already, only the Rogue Admirals move. If Command Chaos has another
   card attached, the Officers go beside it (p27, a forced attach).
8. **Secured with the Officers attached**, the securer gains both (p27). Command Chaos's own text
   is resolved before the Officers' rule that an Outlaw buries them. So an Outlaw who becomes a
   Regent by it keeps them, and one who does not buries them. The reference asks the securer for
   the order, which gives the same two outcomes.
9. **"Influence once" is not a choice.** One agent from the securer's supply goes on a card in the
   Court, which Command Chaos has left. With none in supply it is skipped.
10. **A ransack that takes Command Chaos resolves the same text.**
11. **Becoming a Regent of an Empire with none** makes the securer First Regent, as Revive the
    Empire does (p16).
12. **While the Officers are attached nobody holds them**, so Use Imperial Foundries has nobody to
    resolve it and is skipped.

**As built (PR K1)**, at rules version 22: `command-chaos.ts` in the campaign package holds the
act's entry (`ADMIRAL_ACT_TWO`), the objective and the Vox card. It is built as ruled above, ruling
3 and section 10's ruling 7 included. What the building settled:

- **The captures** go through an engine hook, `agentsCaptured`, which each place that captures
  calls with the captor and the agents taken. A base game leaves it unset. The campaign's own
  captures, the Council's and a lore card's, call it too. A Summit's captive and the War Demand's
  do not.
- **A slot refilled mid-Crises.** When the Crisis takes the Officers from a slot to the right of
  Command Chaos, the card drawn in their place is reached in the same Crises if it is a Vox card,
  as they are resolved on each Vox card from left to right (p18). To the left, it is not.
- **Tax Collectors and Rogue Admirals** attached to Command Chaos wait for its text as the Officers
  do, since each is a card an Outlaw buries (ruling 8 read for all three).
- **Officers attached to another card** are taken from it, and that card stays as it was.
- **With no Rogue Admirals discarded** nothing is shuffled, so the Court deck keeps its order.

**Screens.** Command Chaos in the Court with a card attached, which the Court already draws. A
choice to become a Regent. Nothing new on the map.

## 3. The Steward (F1)

**Setup.** Imperial Quorum joins the Edicts, in place of Govern the Imperial Reach.

**Objective, 22 at any count.** At a chapter's end:

- if the Steward is First Regent, 1 for each cluster where the Empire controls any system;
- 1 for each resource in the First Regent's Trust, whoever the First Regent is.

**Imperial Quorum** (Edict 02) splits Edict 03 in three. The First Regent collects the Demand. Then
the Regent with the most starports built may take the Imperial Action. Then the Regent with the
most cities built may change the Policy. A tie skips either of the last two. Buildings on a
Flagship's board count.

Rulings, each a default. The reference does the same unless a ruling says otherwise.

1. **The Demand is no longer a choice.** Under 03 the First Regent enforces or changes. Under the
   Quorum they collect, always.
2. **Built means on the map or on a Flagship's board**, damaged or not. Only Regents are compared.
3. **A Regent with none built does not have the most.** The reference agrees where two or more have
   none, as that is a tie. It differs for a Regent alone in the Empire, whom it names with none
   built (section 10, ruling 8).
4. **The Policy change comes last**, so the Action taken is the old Policy's.
5. **Each of the last two steps may be declined**: the Action passed, and the Policy left as it is.
6. **The Imperial Action is taken by the Regent the Quorum names.** Requisition and Distribute Arms
   put their questions to that player and place by their choice. Celebrate Regency pays every
   Regent, whoever takes it. A Flagship's starport serves Requisition as it serves the count
   (`edicts.ts` reads it as in the Flagship's system). The reference offers only starports on the
   map there.
7. **Oath of Peace** (the Peacekeeper's) bars its holder from the War Policy's Demand as First
   Regent, from the War Policy's Action, and from changing to War, as it does under 03
   (`oathForbidsWar`). The reference bars only the change to War. This keeps what
   [28](28-pacifist-peacekeeper-warden.md) settled for 03.
8. **With no Regent left nothing happens**, as 03 does today. There is then no First Regent and no
   Trust, so the objective's second line pays nothing.
9. **The second line asks nothing of the Steward.** An Outlaw Steward is paid for a rival First
   Regent's Trust. War's Action can take Weapons out of the Trust, by the choice of a Regent who
   does not hold it, and each one lowers the line.

**Screens.** The Edicts panel shows three steps, each with who takes it and why ("most starports
built, 3"), and says when a tie skips one. The report of a step names the player who took it, where
today it names the First Regent (`EventStep`'s `edict`). The reference shows two standings rows,
the Regents' cities and starports, while the Quorum is in force.

**As built (PR K2)**, at rules version 24: `quorum.ts` in the campaign package holds the act's
entry (`STEWARD_ACT_TWO`), the objective and the edict. It is built as ruled above, section 10's
ruling 8 included. What the building settled:

- **The objective's two lines are one advance**, said in one line of the log with both counts.
- **A step skipped is not a stop.** The log says why: a tie, nobody with any built, or Oath of
  Peace. The Demand's stop shows it ahead, as it lists all three steps with who takes each and the
  Regents' counts.
- **The counts are taken as each step comes**, so a Regent the Demand made an Outlaw is not
  compared for the Action.
- **The step's `by`** names the Regent who took it, beside `firstRegent`. Only the Quorum sets it,
  and that Regent sends its stop on.
- **The Empire sheet** shows the Quorum's card while it is in force, with the two standings rows.

## 4. The Partisan (F6)

**Setup.** Partisan Seizing becomes a law, for every player, in place of the Partisan's own copy
from Act I. The Partisan gains People's Hero. No Outrage is cleared: what the Partisan provoked in
Act I comes with them, as Outrage is kept between acts (Packing Up, p30).

**Objective, 18, 14 or 12** at two, three or four players:

- 1 each time they play an action card while they have the initiative;
- when they return an Outrage with People's Hero, 1 for each Guild card they have.

**Partisan Seizing** (law). Nobody seizes the initiative by discarding a second card. Any player
may seize as they play a card, by Provoking Outrage of a type they are not Outraged at. Other ways
of seizing stand.

**People's Hero** (lore). When its holder declares an ambition, they may clear 1 Outrage of a type
in which they hold more Guild cards than each rival.

Rulings, each a default. The reference does the same in every one.

1. **They have the initiative if they hold the marker as the card is played.** The play they seize
   with does not count, as the marker comes after the card (section 10, ruling 1).
2. **Any card played counts.** In practice it is the lead, as the player with the initiative leads,
   and the reference pays for the lead alone.
3. **Every declaration offers People's Hero**, once for each declaration and not once a turn,
   through the `afterDeclare` hook that Parade Fleets uses, wherever a rule lets its holder
   declare. Every Outrage they have is shown, and one that does not qualify is closed with the
   reason.
4. **More than each rival is strict**, and counts the Guild cards of that Outrage's suit. A holder
   with none of the suit never qualifies.
5. **The Guild cards for the advance are counted after the Outrage is cleared**, of every suit.
   Clearing moves none.
6. **Only the Partisan's own use advances.** The card is lore, so the Caretaker's Transfer Lore
   could give it away. A rival who holds it clears their own Outrage, and no counter moves.
7. **The law's seize is asked where the Partisan's own was in Act I** (`partisanCheckSeize`): at
   the base rules' seize check after a card is played, a Copy included, in place of the discard,
   and for a type the player holds none of. It is now asked of every player. The 7's seize and
   Lattice Spies stand.
8. **A seize discards the Guild cards of that suit**, the Loyal ones excepted, so it lowers what
   People's Hero counts afterward. Galactic Bards' declaration comes before the seize question
   today (`turn.ts`), where its FAQ gives either order. The fixed order is the one that counts more
   cards, so it is left.
9. **A player with no agent in supply still seizes.** The Outrage slot waits for one (base p16,
   `settleOwedAgents`). The reference fails at this point.

**Screens.** The seize question already exists for the Partisan (`campaign/partisan-seize`) and is
asked of everyone. The button that seizes by discarding a card goes while the law is in force. A
question for People's Hero, with a decline.

**As built (PR K3)**, at rules version 25: `peoples-hero.ts` in the campaign package holds the
act's entry (`PARTISAN_ACT_TWO`), the objective and the lore. The law is the Partisan's own seize
in `partisan.ts`, asked of every player while its card is among the campaign's laws. It is built as
ruled above. What the building settled:

- **The lead is the one play that asks.** The marker moves only at a round's end or on a pass, so
  nobody else plays a card while they have it.
- **With no Outrage People's Hero may clear, nothing is asked.** The log says so where the holder
  has any, and a holder with none passes by in silence.
- **People's Hero comes first** of what the campaign adds to a declaration, before Parade Fleets,
  the Merchant League and Stone-Speakers, as the last may end the turn. Farseers' look comes before
  it, as before the others. After Galactic Bards it comes before the seize, so a type just cleared
  may be provoked again.
- **Sycophants** are offered to a holder who seizes by provoking, as after any other Outrage.
- **The law stays in force** whichever side of the Act II Resolution card is resolved, as neither
  names it.
- **The reader** shows the law in place of the Partisan's own Partisan Seizing from Act I, and the
  Empire sheet lists it with the campaign's laws.

## 5. The Advocate (F4)

**Setup.** Advocate's Demand joins the Edicts, and Guild Negotiations joins the Summit's actions.

**Objective, 12 at any count.** At a chapter's end, 1 for each different suit of Guild card they
have, and 1 for each rival with fewer Guild cards than they have.

**Advocate's Demand** (Edict 45). The Advocate may name one Guild card a rival has, of a suit the
Advocate has none of. That rival either gives the card and takes 1 Favor from the Advocate, or
keeps it and gives the Advocate 1 Favor. It is not a steal, so nothing that stops a steal stops it.
Scrapped if nobody is the Advocate.

**Guild Negotiations.** A new Summit action, Transfer Guild Support: give a Guild card. While there
is an Advocate it needs their consent (section 1.4). A force costs Favors equal to the card's raid
cost.

Rulings, each a default. The reference does the same unless a ruling says otherwise.

1. **A Favor is an agent from the giver's supply, and an answer is offered only where all of it can
   be done.** Giving the card needs an agent of the Advocate's and a card that is not protected.
   Keeping it needs an agent of the rival's. A rival left with one answer must take it, and a card
   with no answer cannot be demanded. This is the reference's rule, and the FAQ's own reasoning for
   a protected card, carried to a missing agent (section 10, ruling 2).
2. **A protected card may be demanded, and the answer is always the Favor** (the FAQ). So one whose
   holder has no agent cannot be demanded.
3. **A protected card cannot be given at all**, by agreement or by force (p27, section 1.5).
   Transfer Guild Support never lists one.
4. **Any card's abilities go with it**, and so do the rules of holding it. Every Guild card a rival
   can hold already works in another player's hands, as a steal moves one. A card an Outlaw must
   bury (Rogue Admirals, Tax Collectors) is buried by an Outlaw who receives it, by a Demand or by
   a deal, and the Favor still changes hands. The test is of the receiver. On a Demand the
   reference tests the giver, which is a slip.
5. **A Guild card that is an action card in the Court** (a Faithful card) is drawn when secured and
   is no Guild card held, so it is neither demanded nor given. Nor is a card in the Court or
   attached to one.
6. **The suits the Advocate has** are those of every Guild card they hold, the protected ones
   carried from Act I included.
7. **One Demand each time the edict resolves**, and the Advocate may pass.

**Screens.** The Demand is asked on the Guild cards themselves, on the rivals' boards, as a raid
is; a card that cannot be demanded is closed with the reason. The rival's answer is a question with
the two choices. In a Summit the Guild cards join the assets a deal can list, and the deal shows
whose consent it waits for.

**As built (PR K4)**, at rules version 26: `advocates-demand.ts` in the campaign package holds the
act's entry (`ADVOCATE_ACT_TWO`), the objective and the Demand, and Transfer Guild Support is one
more Negotiation action in `summit.ts`. It is built as ruled above. What the building settled:

- **Guild Negotiations is held with the campaign's laws**, by its card, as nothing takes it out of
  play in Act II. The Empire sheet lists it there as a Summit card. A Summit that needs a consent
  finds nobody to ask at a table with no Advocate, and goes on without it.
- **With no card to demand, nothing is asked**, and the log says so.
- **A card with the rival's one answer** is answered for them, and the log says why it was the one.
  The dialog says so under the card before it is demanded, as the Advocate may want the card and not
  the Favor.
- **The rules of holding a card** (ruling 4) needed no code. The sweep that buries a card its holder
  may not keep runs after every step and reads whoever holds it. In a deal that also makes its
  receiver a Regent, the card stays, as the sweep sees the deal done.
- **The Demand is a dialog** and not asked on the boards: it draws every Guild card the rivals have,
  a row to a rival, and each closed one with its reason. The boards show a held card by its name
  alone.
- **The Advocate answers a deal on the sheet its two players drew up**, and one forced in the Call
  to Order under the card itself, with what the caller pays for it.

## 6. The Caretaker (F5)

**Setup.** Gain Librarians. Knowledge Set Free joins the Summit's actions. One more Event card is
shuffled into the action deck. The card's fourth step, turning every Sleeping Golem Awake, is the
Golems law's own and is done for every game by the act's setup (section 1.7).

**Objective, 7, 8 or 9** at two, three or four players:

- 2 each time they secure a lore card;
- 1 each time a rival gives them a lore card in Negotiations, unless they gave that rival the same
  card in this Summit;
- at a chapter's end, 1 for each rival with fewer lore cards than they have.

The reference has no test for the second line's "unless", so there one card passed back and forth
pays each time. The card's words are kept.

**Librarians** (Guild, Relic, protected). After its holder secures a card, they may draw 1 lore
card from the lore deck and attach it to the card that refilled the Court. Crisis: its holder must
attach Librarians to a card in the Court.

**Knowledge Set Free.** Two new Summit actions. Transfer Lore: give a lore card, never by force.
Transfer Golem: give a Golem, by force for Favors equal to its raid cost.

Rulings, each a default. The reference does the same unless a ruling says otherwise.

1. **An attached lore card is secured with its card** (p27), and so is worth 2. So is one taken by
   a ransack (base p16).
2. **Librarians needs both cards.** With no lore left to draw, or no card come from the deck to
   refill the slot, nothing is offered. A card that slid down is not one that refilled. Securing
   the Imperial Council refills nothing. Securing Librarians does not trigger it (the FAQ). The
   reference differs twice: it offers with no lore left and then reports the deck empty, and it
   offers after the Council is secured.
3. **It is offered once the slot is refilled**, after a ransack as after a secure, and may be
   declined.
4. **The lore deck is worked out**, as `loreToCourt` does: the pool of the game's option, less
   every lore card held or in a Court pile. The draw is random and is shown to nobody until it is
   attached.
5. **The Crisis asks its holder which card**, as Claims of Nobility's does (`claimCrisis`), and
   Librarians joins `WITH_A_CRISIS`. The Imperial Council can take an attached card (p14). Whoever
   secures that card then holds Librarians.
6. **Any lore card may be given**, a fate's own included (section 10, ruling 3). What a card says
   of its holder then holds for the new one, and three cards say something. Oath of Peace is
   scrapped in any hands but the Peacekeeper's. Imperial Authority is buried by an Outlaw. The
   Planet Hammer's new holder scraps their Refugees. The reference has a step for each of the
   three. A deal cannot pass on a lore card it receives, or list one twice.
7. **What sits on a lore card goes with it.** The FAQ says it of resources: the Pirate Hoard's, the
   Well of Empathy's. The Golems on the Golem Hearth and on Ancient Holdings are read the same way.
8. **Three lore cards change with a new holder** (their FAQ). Gate Stations and Gate Ports keep one
   building to a gate in all, and the old holder's cities and starports go on working, though Gate
   Ports no longer captures for them. Green Vault's resources stay Captives and are no longer
   frozen. The reference has no step for any of the three.
9. **A Golem given is taken as a resource is**: it waits for a slot, or goes on the Golem Hearth if
   its new holder has that. It keeps its side. Its raid cost is its slot's, or 2 on the Golem
   Hearth. A Golem is no resource (the FAQ), so no rule about a resource given reaches it, a
   Monopoly's consent among them.
10. **Lore attached to a Court card is nobody's**, and is not counted.
11. **The fourth Event card** is a new id, `Event-4`. At four players all three are in the deck
    already. `campaignDeck` adds one more than the table's count while the card is in force, so
    each later chapter's shuffle has it too. Nothing takes it out again.

**Screens.** The Court draws a lore card attached to a Court card already. Lore and Golems join the
assets of a Summit. A question for Librarians after a secure, with a decline.

**As built (PR K5)**, at rules version 27: `librarians.ts` in the campaign package holds the act's
entry (`CARETAKER_ACT_TWO`), the objective, Librarians and its Crisis, and Transfer Lore and
Transfer Golem are two more Negotiation actions in `summit.ts`. It is built as ruled above. What the
building settled:

- **Lore is counted before the secure**, from the row's card and what is attached to it. So a lore
  card that leaves its securer at once, as Imperial Authority leaves an Outlaw, is worth its 2.
- **Librarians asks last**, after everything else the secure or the ransack leads to. The offer
  names the card that refilled the slot. If that card has gone by then, nothing is offered.
- **The Crisis offers the cards with none attached**, the Imperial Council among them, and every
  card once each has one, as Claims of Nobility's does.
- **"The same card in this Summit"** is kept for each rival by itself, and only for a Summit. A card
  the Caretaker gave one rival, and got back by way of another, still pays.
- **Of Sleeping Golems a Summit offers one of each player**, the cheapest to force, since nobody can
  tell them apart. An Awake one is named.
- **Who may not have a lore card is read when the whole deal is done**, and before either side sees
  to their slots. So a player the deal brings into the Empire keeps an Imperial Authority it gives.
- **The Planet Hammer works for whoever holds it.** Its new holder scraps their Refugees, and only
  the Planet Breaker's own break advances an objective.
- **Green Vault's part of ruling 8 is not built**, as the card is in no lore list of the game yet.
  Gate Stations and Gate Ports needed no code, as both count the buildings at a gate and not whose
  card built them.
- **The lore a card may be drawn from** is `loreDeck` (`caretaker.ts`), which the Resolution card
  now uses too.
- **Plot to Kidnap's Crisis** now takes The Young Light with another card attached to it already, a
  lore card or a Liaison ([28](28-pacifist-peacekeeper-warden.md) section 7).

## 7. The Believer (F8)

**Setup.** Take 5 two-sided Ideal markers. Set Doctrine joins the Edicts. The Doctrine is Zeal if
the Believer has the initiative, and Wisdom if not. The law Doctrinal Faith comes into force.
Pluralistic Faith stays in force: the printed card scraps it, and the errata removed that. The
reference scraps it as printed. No rule there reads the law, so its play is the same.

**Objective, 20, 18 or 16** at two, three or four players. Each time they win an ambition with an
Ideal on it, 1 for each Power it gives them, the bonus for uncovered city slots included.

**Doctrinal Faith** (law) with the **Doctrine**. A Faithful card is played on the Doctrine's side,
by any player. On a turn a player plays one:

- declaring an ambition whose box has no Ideal puts one there, on the Doctrine's side;
- an ambition whose box has the other side's Ideal cannot be declared.

**Set Doctrine** (Edict 90). The player who has The Young Light, or The Prophet that replaces it in
Act III, may turn the Doctrine over.

Rulings, each a default. The reference does the same in every one.

1. **The side is limited at every play that has one**: a lead, a Surpass and a Pivot. The engine
   offers both sides from `sidesOf`, and gets a hook that a mode can narrow it with. A Faithful
   lead made before the Doctrine turned cannot arise: the Edicts come at the round's end. On a
   Faithful lead a Faithful card can then only Surpass or be a Copy, as its other side is the one
   the Doctrine bars.
2. **A Copy is face down and has no side**, so the law does not reach it, for the side or for the
   declaring. The Young Light's own text counts a face-down Faithful card as a played one, which is
   the one thing on a card for the other reading (section 10, ruling 4).
3. **Every way of declaring on such a turn is covered**: the lead, Galactic Bards, a Liaison, a
   lore card, a Vox card, the Pacifist's Witness. All of them already ask `mayDeclare`, and all
   place the marker by `takeAmbitionMarker`. Galactic Bards with a Faithful card may declare any
   ambition, as Pluralistic Faith stands (its FAQ), less those an Ideal bars.
4. **The Ideal is placed with the declaration**, as the law says to place it. The reference asks
   for it with a button the player must press.
5. **With no Ideal left, none is placed and the declaration stands** (the FAQ). With five markers
   and five boxes it cannot arise in Act II.
6. **Ideals stay** where they are between chapters, whether or not their ambition is declared, and
   nothing in Act II moves one. Where each stands is part of what the Resolution records.
7. **Second place does not count**, and nor does a tie, as neither is a win. The Power counted is
   what the Believer was in fact paid, after any card that changes it (Vow of Survival, Oath of
   Peace). On an ambition with the Commonwealth marker the win is read from their own count and the
   Power is their share (section 9, ruling 1).
8. **The Young Light used this round is back with its holder** before the Edicts (the FAQ), as
   `returnPlaced` already has it. Whoever holds it is asked, a rival too. If nobody holds it, the
   edict is skipped.

**Screens.** The Doctrine beside the played cards, with its side named. An Ideal drawn on each
ambition box that has one, on the map and on the ambition panel. The hand offers one side of a
Faithful card where it offered two. An ambition barred by its Ideal is shown closed, with the
reason.

**As built (PR K6)**, at rules version 28: `doctrine.ts` in the campaign package holds the act's
entry (`BELIEVER_ACT_TWO`), the objective, the law and the edict. It is built as ruled above, with
section 10's ruling 4 at its default. What the building settled:

- **Two hooks in the engine**, both unset in a base game. `playSides` narrows the sides a card may
  be led, Surpassed or Pivoted on. `markerPlaced` runs as a declaration's marker lands, whichever
  way it was declared, and places the Ideal.
- **"A turn a player plays a Faithful card"** is read from their last play of the round, face up.
- **Every ambition can be closed to a Faithful lead.** Then nothing is asked, and play goes on to
  the Prelude.
- **Leaving the Doctrine is one of the edict's two answers.** There is no separate way to skip it.
- **Banners of Hegemony's Power is not counted.** That law pays its Power as Warlord is scored, to
  players who did not place too, so it is not Power from winning. The reference pays it apart from
  the win as well.
- **Ruling 5 has no code**, as five Ideals on five ambitions cannot run out.
- **The Ideal is drawn, not cropped** (section 1.6): a small disc with the side's letter, in the
  color of the Doctrine card. The printed marker's word cannot be read at the size of an ambition
  box. The boxes are on the ambition track alone, so that is where Ideals are.
- **Set Doctrine's dialog names the ambitions with each side's Ideal**, as it covers the track.
- **The fate reader shows Act II's cards.** Spreading the Faith and the Faithful stack are gone when
  Act I ends, so the kept Believer's reader leaves them out.

## 8. The Magnate (F3)

**Setup.** Five Monopolies, one for each resource, each with that resource's supply on it. Gain
Monopolies joins the Edicts, Monopoly Consent the Summit's rules, and War Profiteering the laws.

**Objective, 12 at any count.** 1 each time they gain a Monopoly from the supply. At a chapter's
end, 1 for each Monopoly they have.

**Gain Monopolies** (Edict 20). For each resource, a player with more than half of what is in play
takes its Monopoly.

**A Monopoly.** Its holder keeps the supply of that resource on it. That supply counts for its
ambition, and cannot be spent.

**Monopoly Consent.** A resource with a Monopoly holder is given in a Summit only with that
player's consent (section 1.4).

**War Profiteering** (law). Warlord counts Trophies and Weapon icons, from resources and cards.

Rulings, each a default. The reference does the same unless a ruling says otherwise.

1. **The tokens stay in the supply**, as the Cartels' do (`cartelSupply`, `control.ts`), and the
   state keeps only who has each Monopoly. Everyone still gains that resource from the supply.
   Every reader of the Cartels' supply then counts a Monopoly's: Tycoon, Keeper, Empath, the reach
   of Abduct, the Peacekeeper's Weapons and the Pirate's rivals. A Cartel's steal and its discard
   after scoring are the card's own, and no Monopoly has either.
2. **"In play"** is every token of the type but those on the two-player ambition boxes and those
   out of the game (the card's own note). A supply nobody has a Monopoly on is in play and is no
   player's. The reference keeps the total at 5 at two players, against that note.
3. **A player's count is everything they have of the type** (p27): in their slots, and on their
   cards and tiles, the Trust among them for the First Regent. The holder's count has their
   Monopoly's supply in it.
4. **A holder keeps the Monopoly until another player has more than half.** Whether their supply is
   counted as theirs for the test changes nothing: a rival with more than half leaves them with
   less than half either way. The edict takes and gives with no question asked.
5. **Guild icons are not resources**, and count for no Monopoly.
6. **A Monopoly's supply cannot be stolen**, as the FAQ has it for a Cartel's (section 10, ruling
   5). Nor is it raided or given in a deal.
7. **Taking a Monopoly from another player is not a gain from the supply** (the FAQ), and does not
   advance.
8. **An empty supply still leaves the card** with its holder, who is still asked for consent.
9. **War Profiteering changes Warlord for every player and every reader** of it: who is winning,
   the scoring, the bots' view if they ever play the campaign. At two players the Weapons on the
   Warlord box already count for the box. Oath of Peace still ranks its holder and pays nothing.
10. **A kept Magnate's game has no Cartel in it.** The completed Resolution set the five aside for
    Act II's own Resolution, and the campaign's Court deck deals neither base Cartel. So no
    resource has both a Cartel and a Monopoly.

**Screens.** Each Monopoly on its holder's board with its supply count, and by the supply while
nobody has it. The War Profiteer marker on the Warlord box. The Warlord count, with the Weapons, in
the ambition panel. The reference draws the supply's tokens faded while someone has its Monopoly,
which says at a glance that they are spoken for.

**As built (PR K7)**, at rules version 29: `monopolies.ts` in the campaign package holds the act's
entry (`MAGNATE_ACT_TWO`), the objective, the edict and who has each Monopoly. It is built as ruled
above, with section 10's ruling 5 at its default. What the building settled:

- **Two hooks in the engine**, both unset in a base game. `keepsSupply` makes a supply one player's,
  and `cartelSupply` asks it after the Cartels, so every reader of a Cartel's supply has a
  Monopoly's too. `warlordCountsWeapons` adds Weapons to `metric`'s Warlord.
- **What a player has of a type is one count**, `resourcesHad` (`control.ts`): their slots, what
  their cards and tiles hold, and a supply that is theirs. The edict and the screens read it, and
  `hasResource` is that count above 0.
- **What is in play leaves out two piles**: the two-player ambition boxes, and the Pacifist's four
  Psionic until the Witnesses turn them. Nothing else in this code is out of the game.
- **The edict asks nothing and stops for nothing.** The log says who took what, from whom and with
  how many, or that nothing changed hands.
- **A consent may now be several players'.** Each is asked in turn order from whoever drew the deal
  up, and one refusal ends it. A player who is the Advocate and has a Monopoly is asked once.
- **At two players nobody is ever asked.** Whoever has a Monopoly is a party to every deal.
- **Reconcile with the Outraged is not built**, and nothing in play brings it. The FAQ has its
  Negotiation action need the consent of whoever has the Psionic Monopoly, so the PR that builds it
  must add it to `consentOf` (`summit.ts`).
- **The supply under the ambition track is where a Monopoly nobody has is shown.** Each count there
  opens its card, and says on hover who has it, what each player has of what is in play, and who
  would take it now. One that is held is faded, in its holder's color.
- **The War Profiteer marker's hover gives each player's Warlord count**, Weapons apart from
  Trophies. The panel shows no player's count for any ambition, so this adds none to its face.
- **The chapter's report counts what was scored.** It listed the resources in a player's slots
  alone, which left out a supply they had, the Trust and the Merchant League. It reads the one count
  now, for a Cartel's holder in a base game too.
- **The event dice's stop names a fate's edicts.** With no First Regent it said the Edicts do
  nothing, which was already wrong for the Advocate's Demand and Set Doctrine.

## 9. The Founder (F2)

**Setup.** The Founder gains the title Founder of the Commonwealth and the Commonwealth Ambition
marker. The laws Commonwealth Ambition and Commonwealth Membership come into force. Call for
Armistice joins the Edicts, with 2 Armistices. Every player becomes a Member, the Founder included.

**Objective, 12, 14 or 16** at two, three or four players:

- when the Commonwealth wins the marked ambition, 2 for each Member;
- at a chapter's end, 1 for each Free city on the map in a system the Empire does not control.

**The marker.** When the Founder declares an ambition, they may put the marker on its box. That
ambition then pays only for first place, not tied. For the Power, the Members are ranked as one,
with their counts added together.

- **The Commonwealth wins:** first and second place's Power together, split evenly among the
  Members. No city bonus, and a remainder is lost.
- **A player who is no Member wins:** double first and second place's Power together, and their
  city bonus (the FAQ).

The marker goes back to the Founder after scoring, even if that ambition scored nothing (the FAQ).

**Membership.** A Member acts with Free buildings the Empire does not control as if they were
Loyal: taxes a Free city, builds ships at a Free starport and Catapults from it, builds buildings
beside one, and repairs them. What they build this way is placed fresh.

**Disgrace.** A Member who harms a Free building (the errata, where the card says city) loses the
title for good.

**Call for Armistice** (Edict 25). The Member with the least Power, not tied, may attach 1
Armistice to a Court card. Scrapped if there are no Members. **An Armistice** (Vox, no Crisis):
while one is in the Court, Members cannot harm each other or Free buildings. When secured, its
securer moves every agent from the card it is attached to onto other Court cards, and it goes back
under the edict.

Rulings, each a default. The reference does the same unless a ruling says otherwise.

1. **Who has won, for anything but the Power, is read from each player's own count.** The law says
   so itself: the Members' counts are pooled to find the place for gaining Power, and each player's
   own count is used for everything else, objectives among them. So a Member with the untied
   highest count has won the ambition for their objective, though the Power was shared. A rival
   whose own count is the highest has won it for theirs, though the Commonwealth's total beat them
   and they were paid nothing. The FAQ on Vow of Survival, which says a Member did not win, speaks
   of the scoring alone. An earlier draft of this section had the Commonwealth's win as no player's
   win (section 10, ruling 9).
2. **The two-player boxes still rank** as a third holder and are no Member (base p19). If a box has
   the most, nobody is paid. The reference does not set the box against the Commonwealth.
3. **Every Member has a share**, one with none of the ambition too, and a Member alone takes the
   whole of it.
4. **Oath of Peace.** A Member who holds it takes no share when the marked ambition is Warlord, and
   the others get no more for it (the FAQ).
5. **Vow of Survival.** A player who is no Member, holds it and wins is paid second place alone,
   not the double (the FAQ).
6. **Other bonuses for an ambition** are their own cards' and are paid as they are today.
7. **The marker is offered at every declaration the Founder makes**, however it is made (the FAQ),
   while the marker is with them. It goes with the title, so a Disgraced Founder still places it.
8. **The marker stays in its box if the ambition's own marker is taken off** (the FAQ on Populist
   Demands), and comes back at the scoring. So it is not placed twice in a chapter.
9. **Every harm to a Free building in the campaign is covered**: choosing the Free States as
   defender, Galactic Rifles and Break World. The Warrior Golem and Survival Overrides destroy
   ships alone, and the Free States have none. In a battle the title goes after the hits and before
   the raid, even with no hits (the FAQ). The reference takes no title for Galactic Rifles, though
   a hit is harm (p27).
10. **A Founder can be Disgraced.** They keep the title of Founder, the marker and the objective,
    and the Members who are left are counted. One who holds Book of Liberation cannot harm a Free
    building, so this takes a Founder who gave it away.
11. **An Armistice stops a harm before it starts**, by `mayHarm`, which every harm above reads. So
    a Member cannot be Disgraced while one is in the Court.
12. **Beside a Free building, a Member builds as beside a Loyal one**, wherever the Empire does not
    control the system, and always fresh, even where a rival controls it or the Member has Loyal
    pieces there.
13. **Taxing one takes no control of its system**, and captures nobody.
14. **An Armistice goes on any Court card with none attached**, the Imperial Council among them,
    decided or not (p14). With both Armistices in the Court the edict does nothing.
15. **The Armistice's securer moves each agent in turn** to a Court card of their choice, their own
    agents too, before the card is taken. So nobody is captured. Every agent is moved: the card
    leaves no choice to hold one back, where the reference lets the securer stop. With no other
    card to take them they go home (section 10, ruling 6).
16. **An Armistice left in a slot**, where the card it was on left the Court, still stands and can
    be secured. At the Intermission it goes into the Court deck (the FAQ).
17. **Least Power reads the marker**, below 0 included.

**The scoring** needs an engine hook, as `performScore` pays players one by one. A mode names, for
an ambition, the players who are paid as one. With it set: their counts are added to find the
place, only an untied first is paid, and the two payments are the ones above. Who won is still each
player's own ranking, so `ambitionWins` and every `onWin` are untouched. An `onWin` that reads the
Power gained is given what its player was in fact paid.

**Screens.** The marker on its ambition box, and the Commonwealth's total beside each player's in
the ambition panel. A Member's title on each board, and its loss. The Armistice on its Court card.
A warning before a Member's first harm to a Free building, as Feudal Law warns before the dice. The
chapter report with the split.

**As built (PR K8)**, at rules version 30: `commonwealth.ts` in the campaign package holds the act's
entry (`FOUNDER_ACT_TWO`), the objective, the marker, the Membership and the edict. It is built as
ruled above, with section 10's rulings 6 and 9 at their defaults. What the building settled:

- **Two hooks in the engine**, both unset in a base game. `scoresAsOne` names, for an ambition, the
  players paid as one, and `scoreAsOne` (`ambitions.ts`) works out who is paid and who has won by
  their own count. `buildsFresh` keeps what is built at a Free building undamaged where a rival
  controls the system.
- **An `onWin` is given what its player was paid**, which is 0 for one who won by their own count
  and whom the Commonwealth beat. So a Believer there advances by nothing, and an objective that
  pays for the win itself still pays.
- **Vow of Survival is not built** (ruling 5), as no lore card in this code has it. The PR that
  builds it must have a player outside the Commonwealth paid second place alone.
- **An Armistice's agents are not offered a decided Council**, as nobody can put an agent there. The
  edict still offers to attach an Armistice to it, by ruling 14.
- **The marker is asked for on the ambition track**, by the row of the ambition just declared, and
  both Armistice questions by the Court card picker. None of them is in the action pane.
- **Harm is warned of in three places**: at the dice of a battle with the Free States, at a Galactic
  Rifles volley, and in Break World's cost where the planet has a Free building.
- **The marker's hover gives each player's count and the Commonwealth's total**, and says who it
  would pay as things stand. The panel shows no player's count for any ambition, so its face has
  none here either.
- **The chapter's report has a line for the Commonwealth**, with its total, what it split or who
  beat it. A win by a player's own count is named there when it is not who was paid.
- **The Resolution's reward is recorded and not applied** (`f02-23`), as every Act II Resolution is
  until Act III is built.

## 10. Rulings for the project owner

These are the ones the rules leave open, or where the default is simpler than the rule. Each has a
default, so work is not held. Each says what the reference does.

1. **The play that seizes the initiative does not count for the Partisan** (section 4, ruling 1).
   The card pays a card played while they have the initiative, and the marker is taken after the
   card is down. The alternative counts it, as the law says they seize "when playing a card", which
   makes the objective quicker by one for each seize. *The reference: as the default.*
2. **A Demand answered with a Favor that cannot be paid** (section 5, ruling 1). The default,
   changed in this revision, offers an answer only where all of it can be done, and lets a card be
   demanded only where at least one answer is left. The first draft gave the card for no Favor
   where the Advocate had no agent, which hands the Advocate a card for nothing. The other
   alternative skips the Demand when either player has no agent. *The reference: as the new
   default.*
3. **Any lore card may be given in a Summit, a fate's own included** (section 6, ruling 6). The
   card says a lore card, with no exception. It means Oath of Peace, Claims of Nobility, the Planet
   Hammer, the Pirate Hoard and the rest can end up with a rival, and each must be checked in
   another player's hands before the PR lands. The alternative leaves a fate's own lore out of the
   offer, which is less work and is not what the card says. *The reference: as the default, with a
   step of its own for Oath of Peace, Imperial Authority and the Planet Hammer.*
4. **A Faithful card played as a Copy is not bound by the Doctrine** (section 7, ruling 2). It is
   face down, so it shows no side. The alternative reads "when you play a Faithful action card" as
   any play, which would tell the table what a face-down card is. The Young Light's own text does
   count a face-down Faithful card as one played, so the alternative has a card on its side. The
   FAQ is silent. *The reference: as the default.*
5. **A Monopoly's supply cannot be stolen** (section 8, ruling 6). No rule says so of a Monopoly.
   The FAQ says it of the Cartels, whose text is nearly the same. The alternative lets a raid take
   from it, one token at a time. *The reference: as the default.*
6. **An Armistice's agents are placed one at a time** (section 9, ruling 15). The card lets the
   securer put any agent on any other card, so nothing less gives the full choice. It is one
   question for each agent, usually two to four. The alternative asks once for each color. *The
   reference: one at a time, with a button to stop early that the card does not give.*
7. **An Outlaw's agents taken in a ransack pay the Admiral** (section 2, ruling 3). The FAQ says so
   of the Act I objective, whose words were a Trophy in a battle, and Act II's are the same in that
   part. No entry says it of Act II. The alternative pays for pieces destroyed by the dice alone.
   *The reference: the alternative.*
8. **A Regent alone with nothing built is not named by the Quorum** (section 3, ruling 3). Most of
   none is read as no most, as for two Regents with none. The alternative names them, as nobody
   else could be meant, which lets a lone Regent with no starport take the Imperial Action. *The
   reference: the alternative.*
9. **Who has won an ambition with the Commonwealth marker** (section 9, ruling 1). The default,
   changed in this revision, reads each player's own count, by the law's own note on objectives.
   The first draft held that when the Commonwealth wins, no player has. It matters to every
   objective that pays for a win: the Believer's here, and the Blight Speaker's and the Hegemon's
   among the fates already built. *The reference: as the new default.*

### 10.1 Where a default differs from the reference on purpose

Each is argued in its section. They are gathered here so that a player who knows the reference is
not surprised, and so that the building session does not "fix" one by copying.

| Fate | Here | The reference | Why |
| --- | --- | --- | --- |
| Admiral | Only pieces taken in battle pay | Galactic Rifles and Navy Reprisal pay too | The card says in battle. |
| Admiral | A ransack's Outlaw agents pay | Never | The Act I FAQ (ruling 7 above). |
| Admiral | Gate Ports' capture pays | It does not | The card leaves out only a Summit. |
| Admiral | Agents are captured before When Secured | After | Base p13. |
| Admiral | The whole Crisis fails with the Officers in the deck or discard | The Rogue Admirals still return | The FAQ. |
| Admiral | Officers in a Court slot are attached | Left where they are | The card names them, and the FAQ excepts only the deck and discard. |
| Steward | A lone Regent with none built is not named | Named | Ruling 8 above. |
| Steward | Oath of Peace bars the War Demand, the War Action and the change to War | The change alone | What [28](28-pacifist-peacekeeper-warden.md) settled for 03. |
| Steward | A Flagship's starport serves Requisition | Map starports only | The Quorum counts it, and `edicts.ts` already places there. |
| Partisan | A seize with no agent in supply stands | It fails | Base p16. |
| Advocate | Consent is not forced in Negotiations | Any drafter may | The card gives the force to the Call to Order. |
| Advocate | A card an Outlaw must bury is tested on its receiver | On its giver, in a Demand | The card speaks to its holder. |
| Caretaker | A card given and given back in one Summit pays once | Each time | The objective's own "unless". |
| Caretaker | No Librarians with no lore left, or after the Council | Offered both times | The card needs a lore card and a refill. |
| Caretaker | Gate Stations, Gate Ports and Green Vault change with a new holder | No step for any | Their FAQ. |
| Believer | Pluralistic Faith stays | Scrapped | The errata. No rule there reads it, so play is the same. |
| Believer | The Ideal is placed with the declaration | A button the player presses | The law says place. |
| Magnate | The two-player boxes are out of "in play" | The total stays 5 | The card's own note. |
| Magnate | Consent is not forced in Negotiations | Any drafter may | As the Advocate's. |
| Founder | The two-player box is ranked against the Commonwealth | It is not | Base p19. |
| Founder | Galactic Rifles at a Free building Disgraces | It does not | A hit is harm (p27). |
| Founder | Every agent on the Armistice's card is moved | The securer may stop | The card gives no choice. |

## 11. The PRs

Serial, each on updated main, each with its own rules version from 21. Smallest first, with each
shared piece built by the first fate that needs it. Checks are in addition to the full test run,
the typecheck, the replay of every older save, and saves of the fate's setup, objective and each
new question.

| PR | Scope | Check |
| --- | --- | --- |
| K0 | **The Golems law at an act's setup** (section 1.7). No fate. | Every older save replays unchanged. A game with Golems on the Hearth, in a slot and on Ancient Holdings begins Act II with each Awake, and one with no Golems law is untouched. |
| K1 | **The Admiral** (section 2), with the shared ground: the Act I steps of section 1.1 stopped, for all eight, and a fate's information for each act (section 1.2). | A player who completed as the Admiral is offered it, and one under an older rules version is not. No Act I step pays in Act II, tested for each row of the table. Each of the four captures counted once, and neither a Summit's captive nor the War Demand's. An Outlaw Admiral made a Regent by Command Chaos paid nothing for its agents. The Crisis with the Officers held, in a Court slot with agents on it, in the deck, discarded and attached. An Outlaw securing it with the Officers attached, becoming a Regent and not. |
| K2 | **The Steward** (section 3), and the Edicts in order (section 1.3). | Every older save with Edicts replays unchanged. The Quorum with a tie at each step, with a Flagship's buildings, with a lone Regent who has none built, and with the Action taken by a Regent who is not First Regent, under each Policy. The Trust of a rival First Regent counted. Oath of Peace under War. |
| K3 | **The Partisan** (section 4). | A rival seizing by Outrage, and no player offered a discard. Lattice Spies and a 7 still seizing. A seize with no agent in supply. People's Hero from each kind of declaration, once for each. The lead counted, and the play that seizes not. The Outrage of Act I still there. |
| K4 | **The Advocate** (section 5), and consent from a third player (section 1.4). | A deal refused by the Advocate, and one where the Advocate is a party and is not asked. A force with the consent paid for, asked for and refused, nothing being paid on a refusal. A protected card demanded, and never given. A card that cannot be demanded, for each missing agent. A card an Outlaw must bury, received by one. |
| K5 | **The Caretaker** (section 6). | A lore card attached, secured and counted, and one ransacked. The lore deck empty. The Council secured, with no offer. The Crisis with one Librarians holder, the Council picked, and a rival securing it. A lore card given and given back in one Summit. Each fate's lore in another player's hands. A Golem given from a slot, from the Hearth and from Ancient Holdings. The deck with one more Event card in each later chapter, at two to four players. |
| K6 | **The Believer** (section 7), and the hook that limits a card's side. | Same-seed against main, none changed. Each play limited to the Doctrine's side, and a Copy not. An Ideal placed by each way of declaring, none on a turn with no Faithful card, and none with the five gone. An ambition barred by its Ideal. The edict after The Young Light was used that round. |
| K7 | **The Magnate** (section 8). | Same-seed against main, none changed, as Warlord's count and the Cartels' supply change. A Monopoly taken from the supply and from a rival. The two-player boxes left out of the count, and the Trust counted for the First Regent. Warlord with Weapons, in the scoring and in who is winning. Consent for each resource in a deal of several. |
| K8 | **The Founder** (section 9), and the hook that pays several players as one. | Same-seed against main, none changed. The Commonwealth winning, tied and beaten, at two to four players, with a Member lost, and against the two-player boxes. A Member's own win counted for their objective, and a rival's. The marker back after an ambition that scored nothing, and kept in its box when the ambition's marker is taken off. Each harm Disgracing, and each stopped by an Armistice. A build beside a Free city in a system a rival controls. An Armistice secured on its card, on the Council and alone in a slot. |

With K8 built, the draw is the printed rule at every table.

## 12. Not covered

- The eight fates' Act II Resolution cards, and every card they bring in. They are Act III's,
  designed in [30](30-act-three.md) section 5.
- Act III of these fates, and the "C" fates, designed in [30](30-act-three.md) from the cards and
  against the reference's live build.
- Campaign bots. Built since: [31](31-campaign-bots.md).
- The item [28](28-pacifist-peacekeeper-warden.md) section 7 records: the cities a scoring returns,
  whose owners are not asked to settle at once. Its other, Plot to Kidnap's Crisis reading any
  attached card as The Young Light, was corrected in K5.
