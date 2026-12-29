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

The `act-three-` games are one game, set up with the same option: no fate is built for Act III, so
each is played inert. `act-three-choose.json` is a choice of a fate for Act III, with the fate the
player completed to keep. `act-three-begin.json` is stopped between the acts, on Begin Act III. In
`act-three-end.json` Act III's fourth chapter is about to be scored: any choice ends the campaign.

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

The `peacekeeper-` games are games of two, which go on into Act II with no option, and a player
dealt the Peacekeeper chose it. `peacekeeper-setup.json` is its setup's replenish: click a system
for a ship, until 8 are on the map. In `peacekeeper-arsenal.json` the Peacekeeper has taken a
Weapon, and is asked in a dialog: onto Arsenal Keepers, or kept. `peacekeeper-edicts.json` is the
Edicts with the Peacekeeper the First Regent, no answer of War offered.

The `pacifist-` games are games of two, which go on into Act II with no option, and a player
dealt the Pacifist chose it. `pacifist-setup.json` is its setup's replenish: click a system for a
ship, until 8 are on the map, a Witness already at each Weapon planet. In `pacifist-carry.json`
the Pacifist is moving a fleet: click the row with the number of Witnesses to go with it. In
`pacifist-flip.json` they are at a Prelude: take the Witness as a Psionic, then declare Empath on
the ambition track or skip, and each Psionic spent after that advances the objective. In
`pacifist-well.json` they are arranging their slots: drag a Psionic onto the Well of Empathy
beside the row, or off it into an open slot.

The `warden-` games are games of two, which go on into Act II with no option, and a player dealt
the Warden chose it. `warden-setup.json` is its setup's replenish: click a system for a ship,
until 8 are on the map. In `warden-claim.json` Claim Fief is being taken: click the Court card to
attach Claims of Nobility to, then the city for the Seat on the map, as in `warden-seat.json`.
`warden-crisis.json` is the first of those at the card's own Crisis, with no Cancel, where no city
can take a Seat. In `warden-tax.json` a Lord is taxing, and a Vassal's city is lit as a Loyal one
is. In `warden-harm.json` a player is choosing dice for an attack that Feudal Law says is harm:
the window says what it provokes, and it is provoked with no hit rolled.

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

The other `planet-breaker-` saves are one game of three that reached the Planet Hammer. In
`planet-breaker-prepare.json` the Planet Breaker is at a Build with Prepare among the card
actions: click it, then a planet it controls for the Hammer token. In
`planet-breaker-break.json` it is at a Battle with Break World among the card actions, on a
later turn. `planet-breaker-rivals.json` is the question each rival with ships there is asked
next: battle the Planet Breaker first, or Decline. `planet-breaker-broken.json` is the first
question after the break, with the Broken World on the map, its buildings on the card and the
Refugees card of its type in the Court. In `planet-breaker-resettle.json` a rival holding a
Refugees card is at a Build with Resettle on offer: click it, then a planet of its type.

The `partisan-resolution-` games are games of three with blue the Partisan, recorded under the
rules a new game is, so its Act I Resolution card is applied. `partisan-resolution-completed.json`
is Act II's first question after blue completed the objective: blue holds Galactic Bards and
the 5 Loyal cards are in the Court, row or deck. `partisan-resolution-failed.json` is the same
question after blue failed it: the Unions, Galactic Bards and the 2 Outrage Spreads are in the
Court, and blue's Outrage is cleared. `partisan-resolution-crisis.json` is a failed game later in Act
II, stopped on the Court Crisis of an Outrage Spreads: every player provoked Outrage of the
rolled planet's type, and the card was discarded.

The `magnate-resolution-` games are games of three with blue the Magnate, recorded under the
rules a new game is. `magnate-resolution-completed.json` is Act II's first question after blue
completed the objective: Elder Broker, Relic Fence and Prison Wardens are in the Court, row or
deck, the 5 Cartels are scrapped with the rest of the Magnate's Fate Set, and an Interest is
back from the Court discard pile. `magnate-resolution-failed.json` is the same question after
blue failed it: the 5 Cartels are in the Court. In `magnate-resolution-steal.json` a player
holding the Weapon, Psionic or Relic Cartel is at a Prelude with its steal on offer.

The `founder-resolution-` games are games of three with blue the Founder, recorded under the
rules a new game is. `founder-resolution-completed.json` is Act II's first question after blue
completed the objective: blue holds Book of Liberation, the 3 Political Intrigues are in the
Court, row or deck, and the 4 Unions are scrapped with the rest of the Founder's Fate Set.
`founder-resolution-failed.json` is the same question after blue failed it: the 4 Unions are in
the Court. `founder-resolution-crisis.json` is a completed game later in Act II, stopped on the
Court Crisis of a Political Intrigue: every player gave a Favor by the rolled symbol, and the
card was buried. In `founder-resolution-free-build.json` blue is at a Build with Free buildings
on offer: a ringed system's popover names each one Free.

The `caretaker-resolution-` games are games of three with blue the Caretaker, recorded under the
rules a new game is. `caretaker-resolution-completed.json` is Act II's first question after blue
completed the objective: the Golems from the map are on blue's Golem Hearth, and the 4 Unstable
cards and a lore card per player are in the Court, row or deck.
`caretaker-resolution-failed.json` is the same question after blue failed it: the Golems on the
map were scrapped, Stone-Speakers is in the Court, and so are the Unstable cards of the Golems
still in play. `caretaker-resolution-crisis.json` is a game later in Act II, stopped on the Court
Crisis of an Unstable card: the player with its Golem met it, and the card stays in the Court.

The `believer-resolution-` games are games of three with blue the Believer, recorded under the
rules a new game is, blue playing Act I to teach, declare and influence where it can.
`believer-resolution-completed.json` is Act II's first question after blue completed the
objective: blue holds The Young Light, and Plot to Kidnap and the Faithful cards left in the
stack are in the Court. `believer-resolution-failed.json` is the same question after blue failed
it: The Prodigal One, Secret Order and the Faithful cards left in the stack are in the Court.
`believer-resolution-crisis.json` is the completed game later in Act II, stopped on the Court
Crisis of Plot to Kidnap: The Young Light was taken from blue and attached to it, and the players
with a Faithful card in hand discarded their highest. In `believer-resolution-placing.json` blue
is at a Prelude holding The Prodigal One, which may be placed by red's Faithful 2.

The `advocate-resolution-` games are games of three with blue the Advocate, recorded under the
rules a new game is, blue playing Act I to Recover, use its Guild cards and declare where it can,
and everyone playing Act II to attach a Liaison and secure where they can.
`advocate-resolution-completed.json` is Act II's first question after blue completed the
objective: Guild Overseers, the 5 Liaisons and Diplomatic Fiasco are in the Court.
`advocate-resolution-failed.json` is the same question after blue failed it: Guild Overseers,
Guild Struggle and the Liaisons of the suits blue held the most Guild cards of are in the Court.
The rest are later in Act II: in `advocate-resolution-attach.json` a player is at a Prelude with a
Liaison to attach to a Court card to declare its ambition; in `advocate-resolution-gain.json` a
player copied for their Liaison's action and may gain its resource; in
`advocate-resolution-overseers.json` a player secured Guild Overseers and searches the Court deck
and discard pile for a Guild card; and in `advocate-resolution-struggle.json` a player chooses
which Guild card to give to their left in Guild Struggle's Crisis.

The `steward-resolution-` games are games of three with red the Steward, recorded under the rules
a new game is, red playing Act I to declare where it can and never leave the Empire, and everyone
playing Act II to use a Lesser Regent and secure where they can.
`steward-resolution-completed.json` is Act II's first question after red completed the objective:
Council Intrigue, Tax Collectors and Hunter Squads are in the Court and Imperial Protectors is in
force. `steward-resolution-failed.json` is the same question after red failed it: Empire Falls
and the 2 Lesser Regents are in the Court, and Dealmakers too if red still held it. The rest are
later in Act II: `steward-resolution-spared.json` is the dice's stop, where Imperial Protectors
spares a system the Empire controls from its Blight Crisis; `steward-resolution-falls.json` is the
Court Crisis of Empire Falls on an Arrow, with every Regent an Outlaw and every Imperial ship hit;
and in `steward-resolution-lesser.json` a player is at a Prelude with a Lesser Regent to discard
to declare any ambition.

The `admiral-resolution-` games are games of three with red the Admiral and no Steward, recorded
under the rules a new game is. Red plays Act I to stay in the Empire, keep the Policy of
Escalation, declare Warlord and battle with the Imperial ships. In Act II after a completed
objective nobody leaves the Empire, and a Regent goes after a Rogue Admirals in the Court.
`admiral-resolution-completed.json` is Act II's first question after red completed the objective:
red holds Honor Guard, the Rogue Admirals and Court Enforcers are in the Court, and Use Imperial
Foundries is in force.
`admiral-resolution-failed.json` is the same question after red failed it: the edict is scrapped,
and the Court Enforcers and Imperial Defectors are in the Court. The rest are later in Act II:
`admiral-resolution-defectors.json` is the Court Crisis of Imperial Defectors, which replaced the
Imperial ships in the rolled cluster with an Outlaw's; in `admiral-resolution-rogue-prelude.json`
a player is at a Prelude with Rogue Admirals to discard to place Imperial ships; in
`admiral-resolution-rogue-battle.json` its holder chooses how many Imperial ships attack a rival
Regent with them; and in `admiral-resolution-foundries.json` the holder of Imperial Officers
resolves Use Imperial Foundries with nobody the Admiral.

The `kept-admiral-` games are games of three with red the Admiral, played as those are until red
completes the objective, and then on into Act II with red keeping the fate and everyone securing
where they can. `kept-admiral-choose.json` is the choice itself, the Admiral beside the fate drawn:
each card opens to its Act II. In `kept-admiral-capture.json` red is at a Secure, and capturing the
agent of a rival Regent advances the objective 2. `kept-admiral-crisis.json` is stopped on the
Court Crisis of Command Chaos, which took Imperial Officers from its holder and has it attached. In
`kept-admiral-join.json` an Outlaw secured Command Chaos and is asked whether to become a Regent.

The `kept-steward-` games are games of three with red the Steward, played as the
`steward-resolution-` games are until red completes the objective, and then on into Act II with red
keeping the fate, everyone building where they can and nobody leaving the Empire.
`kept-steward-choose.json` is the choice itself, the Steward beside the fate drawn.
`kept-steward-demand.json` is stopped on the Demand of the Imperial Quorum, which says who takes
its Action and who may change its Policy: press Continue for each question. In
`kept-steward-action.json` the Regent with the most starports built, who is not First Regent, is
asked whether to take the Imperial Action, and in `kept-steward-policy.json` the Regent with the
most cities built whether to change the Imperial Policy, with War left out by their Oath of Peace.

The `kept-partisan-` games are games of three with red the Partisan, played as the
`partisan-resolution-` games are until red completes the objective, and then on into Act II with
red keeping the fate, everyone securing where they can, and red declaring and seizing.
`kept-partisan-choose.json` is the choice itself, the Partisan beside the fate drawn. In
`kept-partisan-lead.json` red has the initiative, and the card they lead advances the objective 1.
In `kept-partisan-seize.json` a rival has played a card and may seize the initiative as the law
says, by provoking an Outrage and not by discarding a card. In `kept-partisan-hero.json` red has
declared an ambition, and People's Hero shows each Outrage red has: one it may clear, which is
worth 1 to the objective for each Guild card red has, and one it may not, with the reason.

The `kept-advocate-` games are games of three with red the Advocate, who recovers and uses Guild
cards until they complete the objective, and then on into Act II with red keeping the fate and
everyone securing where they can and dealing in Guild cards. `kept-advocate-choose.json` is the
choice itself, the Advocate beside the fate drawn. In `kept-advocate-demand.json` red may demand a
Guild card, and each card that is closed says why. In `kept-advocate-answer.json` a rival has been
asked for one: they give it and take a Favor, or keep it and give one. In
`kept-advocate-consent.json` a deal with a Guild card in it has been accepted, and waits for red.
In `kept-advocate-force.json` a player holding Favors may force a Guild card out of a rival in the
Call to Order: ask for red's consent, or pay for it with one of red's own Favors.

The `kept-caretaker-` games are games of three with red the Caretaker, who wakes and spends Golems
until they complete the objective, and then on into Act II with red keeping the fate and everyone
securing where they can and dealing in lore cards and Golems. `kept-caretaker-choose.json` is the
choice itself, the Caretaker beside the fate drawn. In `kept-caretaker-secure.json` red is at a
Secure of a card with a lore card attached, which advances the objective 2. In
`kept-caretaker-draw.json` red has secured a card, and Librarians may attach a lore card to the one
that took its place. `kept-caretaker-crisis.json` is the Crisis of Librarians: click the card in the
Court to attach it to. In `kept-caretaker-deal.json` red answers a deal with a lore card and a Golem
in it, and in `kept-caretaker-force.json` red holds Favors and may force a Golem out of a rival.

The `kept-believer-` games are games of three with red the Believer, who teaches and declares until
they complete the objective, and then on into Act II with red keeping the fate and everyone leading
Faithful cards where they can. `kept-believer-choose.json` is the choice itself, the Believer beside
the fate drawn. In `kept-believer-lead.json` a player may lead a Faithful card, on the Doctrine's side
alone. In `kept-believer-declare.json` red has led one, and an ambition with the other side's Ideal is
closed: declare one with no Ideal, and it gets one. `kept-believer-doctrine.json` is Set Doctrine,
asked of red, who has The Young Light. In `kept-believer-win.json` the next click ends the chapter, and
red wins an ambition with an Ideal on it, which advances the objective by the Power it pays.

The `kept-magnate-` games are games of three with red the Magnate, who deals and exports until
they complete the objective, and then on into Act II with red keeping the fate and everyone
dealing in resources. `kept-magnate-choose.json` is the choice itself, the Magnate beside the fate
drawn. In `kept-magnate-gain.json` the next click ends the Edicts, and Gain Monopolies gives red a
Monopoly from the supply. In `kept-magnate-score.json` it ends the chapter, and the objective
advances 1 for each Monopoly red has. In `kept-magnate-consent.json` a deal with a resource in it
has been accepted, and waits for red, who has its Monopoly. In `kept-magnate-force.json` a player
holding Favors may force a resource out of a rival, with red's consent asked for or paid for.

The `kept-founder-` games are games of three with red the Founder, who plays until they complete
the objective, and then on into Act II with red keeping the fate and everyone attaching Armistices,
securing, and battling the Free States. `kept-founder-choose.json` is the choice itself, the Founder
beside the fate drawn. In `kept-founder-mark.json` red has declared Tycoon: click its flag on the
ambition track to put the Commonwealth Ambition marker there. `kept-founder-attach.json` is Call for
Armistice, asked of the Member with the least Power. In `kept-founder-move.json` a card with an
Armistice is being secured, and each agent on it goes to another Court card. In
`kept-founder-disgrace.json` a Member is at the dice of a battle with the Free States, which ends
their membership. In `kept-founder-score.json` the next click ends the chapter, the Commonwealth
wins the marked ambition, and its Power is split; in `kept-founder-beaten.json` a player outside it
wins, for twice the Power.

The `flagship-` games reach Act II with no option, red taking the Pathfinder, which gains a
Flagship at the act's setup. `flagship-place.json` is on the question that asks: click a system
with red's pieces. `flagship-board.json` is the same game at Act II's first chapter, with the
Flagship on the map, red's buildings turned Free, and a starport and a city on red's Flagship
board. `flagship-build.json` is that game at a Build of red's: click a lit slot of the Flagship
board for a city or a starport, or the Flagship's system for a ship.
`flagship-repair.json` is the same game with the Flagship placed in another system. Red's ships
leave it where a rival controls: what red built on the board there arrived damaged, and a click
on it repairs it.
`flagship-slipstream.json` is the `flagship-board.json` game later, in red's Prelude: the
Slipstream Drive is in the tray, and catapults the Flagship alone or other ships from its
system, once a turn. `flagship-move.json` is that game later still, at a Move: click the
Flagship's system and then a destination, and the ship picker has a row for each number of
ships and one for the Flagship alone. Ships that leave are followed by a second question,
whether the Flagship goes with them, and then by the Imperial ship there, which red, a regent,
may bring. Moved to the gate, the Flagship runs on, as red controls the Free starport it leaves.
`flagship-attack.json` and `flagship-defend.json` are battles in other games, red again the
Pathfinder. In the first red chooses dice: roll some assault dice, and a self-hit may go on a
ship or on the Flagship board in the battle window. In the second a rival has rolled against
red: place their own hits, then the ones on red's ship, and the rest go on red's Flagship board,
where the Hull is open once its Armor is gone.

The `flagship-resettle` games are one game, set up with the development option, as no fate was
built for Act III when they were made. In `flagship-resettle.json` a player with a Flagship has
taken a "C" fate, and may Resettle: press Resettle or Keep on their Flagship board.
`flagship-resettle-build.json` is after Resettle: click a system with an empty building slot, then
City or Starport, and the other next. In `flagship-resettle-ship.json` both are placed: click a
system with a piece of theirs for a ship, until 8 are on the map.

The `overlord-` games are under the development option too, from when the Overlord was the only
"C" fate built. In `overlord-setup.json` the Overlord has no Outrage: click a planet to provoke
the Outrage of its type and place 2 ships there, or press Decline on the hint bar. The others are
games of two. In `overlord-edict.json` the next click resolves the Edicts, and Reach Rejects
Overlord takes Power. In `overlord-chapter.json` the answer the table names ends a chapter, and
the objective advances for both of its counts. In `overlord-wins.json` it ends the campaign,
before Act III's last chapter.

The `redeemer-` games are games of two, which go on into Act III with no option: one player is the
Redeemer and the other the Overlord. In `redeemer-setup.json` the Redeemer has a Flagship: keep
it, and the setup follows; Resettle it, and it follows that. In `redeemer-edict.json` the next
click resolves the Edicts, and Rebuke of the Keepers takes Power. In `redeemer-declare.json` it
asks the player with the most Relics to declare Keeper: click its row on the ambition track, or
press Do not declare. `redeemer-scrap.json` is the question after a scoring, in a window over the
board: scrap a Relic, or Done. `redeemer-wins.json` is the same game one Relic later, and the last
one wins the campaign.

The `guardian-` games have a player who took the Guardian for Act III, with no option.
`guardian-setup.json` is a game of two, on the last building to place as the Guardian resettles
their Flagship: the setup follows, and empties the Tycoon box. The others are games of three. In
`guardian-declare.json` the Guardian has led a 2 and may declare Edenguard, and Tycoon is closed to
them. `guardian-vault.json` is Green Vault's question, in a window over the board: put any of the
Material they took in their Captives, or keep it. In `guardian-chapter.json` and
`guardian-wins.json` the next click scores the chapter. The first advances the Guardian's objective
by both its counts, and the second wins them the campaign.

The `naturalist-` games are games of four, which go on into Act III with no option, and have a
player who took the Naturalist. In `naturalist-setup.json` the next click sets them up. In
`naturalist-move.json` their ships are about to move, and the rows on the map are how much of the
Blight goes too. `naturalist-seed.json` is Seed's roll: click a system of the cluster on the map, or
return an agent from the Court to change it. `naturalist-crises.json` asks, on the map's hint bar,
whether to spend a Psionic to prevent the Blight Crises in the systems marked. In
`naturalist-chapter.json` and `naturalist-wins.json` the answer the table names ends the chapter.
The first advances their objective, with Blightkin won, and the second wins them the campaign.

The `survivalist-` games are games of four, with a player who took the Survivalist. In
`survivalist-setup.json` the next click sets them up. In `survivalist-bunker.json` they Build:
click a planet for a Bunker, and then pick on the map's hint bar whose agent it captures. In
`survivalist-scrap.json` a Rival has destroyed a Bunker and picks the Captive to scrap, and in
`survivalist-keep.json` the Survivalist picks the Captives to keep before Tyrant is scored, both
on the hint bar. `survivalist-release.json` is Captive Release: click a Bunker to name it, or Name
none, and the Survivalist answers. In `survivalist-chapter.json` and `survivalist-wins.json` the
answer the table names ends the chapter. The first advances their objective for an ambition won,
and the second wins them the campaign.

The `judge-` games are games of four, with a player who took the Judge. In `judge-setup.json` the
next click sets them up. In `judge-move.json` and `judge-attack.json` it is the turn of the Rival
with Judge's Chosen: the rows on the map are which of the Judge's ships go with theirs, and the
battle's window asks whose ships attack. `judge-raid.json` is a raid on the Judge, with Trophies
and Captives beside the resources and Guild cards. In `judge-agenda.json` click an ambition on the
track, or decline on the hint bar, which then asks for the marker and who has the title.
`judge-gifts.json` is The Arbiter, before a chapter is scored: give a Rival something, and the
window says which ambitions are tied. In `judge-chapter.json` and `judge-wins.json` the answer the
table names ends the chapter. The first advances their objective, and the second wins them the
campaign.

The `gate-wraith-` games are games of four, with a player who took the Gate Wraith. In
`gate-wraith-setup.json` click the gate their first Passage goes on. In `gate-wraith-launch.json`
ships are about to Catapult into another: the map's hint bar asks what is lost to break it, or to
break nothing. In `gate-wraith-passage.json` two gates are broken and ships are in the Twisted
Passage, the center of the map: the gold arrows are the ways in and out, and the event die says
which planets it leads to. `gate-wraith-attach.json` is Passage Storms, just drawn: click the
Court card to attach it to. In `gate-wraith-storms.json` it has been secured: move ships from the
Twisted Passage to any planets, or press Done moving. `gate-wraith-crisis.json` is stopped on its
Crisis. In `gate-wraith-chapter.json` and `gate-wraith-wins.json` the answer the table names ends
the chapter. The first advances their objective, and the second wins them the campaign.

The `conspirator-` games are games of four, with a player who took the Conspirator. In
`conspirator-setup.json` the next click sets them up. In `conspirator-declare.json` declare an
ambition on the track: no marker goes there, and a window asks for a Conspiracy in its place. That
window is `conspirator-place.json`, under a cover on one screen, as its color is a secret. In
`conspirator-refill.json` pick a Guild card to refill the Court with, and then an ambition with no
marker. `conspirator-guess.json` is a Rival's guess at a Conspiracy that is face down. In
`conspirator-chapter.json`, `conspirator-back.json` and `conspirator-wins.json` the answer the table
names ends the chapter. The first advances their objective, the second moves it back, and the third
wins them the campaign.

The `happy-hosts-` games are games of four. In all but the last, the player of the Hegemon completed
their Act II objective and kept the fate for Act III. In `happy-hosts-setup.json` the next click
sets them up. In `happy-hosts-pacify.json` they are about to Secure: Pacify, the Happy Hosts chip,
captures the damaged ships. In `happy-hosts-keep.json` pick on the map's hint bar the Captives to
keep before Tyrant is scored. In `happy-hosts-minds.json` pick the Rival whose hand Mind Managers
looks at, then the card to take and the card to give. In `happy-hosts-one.json` and
`happy-hosts-both.json` the answer the table names ends the chapter, whose screen lists the grand
ambitions. `happy-hosts-against.json` is a game where the Hegemon failed: click a Banner on the map
to take it as a Trophy, or press Take no more Banners.

The `power-bloc-` games are games of three in which red, the Partisan, completed both objectives and
kept the fate for Act III. In `power-bloc-setup.json` the next click sets them up. In
`power-bloc-sow.json` click an empty Outrage slot on a Rival's board to place an agent there, or
Decline on the map's hint bar. In `power-bloc-decry.json` the next click brings Diplomatic Fiasco to
the Imperial Council, and in `power-bloc-council.json` secure the Council to have the Rivals resolve
it. `power-bloc-strike.json` is the Crisis of Terror Strike: the panel lists what it destroyed. In
`power-bloc-one.json` and `power-bloc-both.json` the answer the table names ends the chapter.

The `planet-eater-` games are games of three with a Planet Breaker in Act II. In the first three
they completed the objective and kept the fate: in `planet-eater-setup.json` the next click sets
them up for Act III, and in `planet-eater-one.json` and `planet-eater-both.json` the answer the
table names ends the chapter. In the others they failed, and Planet-Eater Loose is in the Court.
`planet-eater-loose.json` is its Crisis, with the planet it broke. In `planet-eater-secure.json`
secure it to roll a die for each agent on it, and `planet-eater-roll.json` shows such a roll.

The `blight-hunger-` games are games of three with a Blight Speaker in Act II. In the first six
they completed the objective and kept the fate: in `blight-hunger-setup.json` the next click sets
them up for Act III. In `blight-hunger-anger.json` strike the cluster rolled by the button on the
map's hint bar, or spend a resource there to change it. In `blight-hunger-harvest.json` click a
system to Harvest in. In `blight-hunger-one.json` and `blight-hunger-both.json` the answer the
table names ends the chapter, and `blight-hunger-purge.json` is the Crisis of Blight Purge. In
`blight-hunger-panic.json` they failed: click a Court card to return an agent from it.

The `martial-law-` games are games of three with the Admiral, red, who completed the objective of
both acts and kept the fate: in `martial-law-setup.json` the next click sets them up for Act III.
In `martial-law-bound.json` move from the system the table names, and no question asks about the
Imperial ships there, as Martial Law binds the player. `martial-law-uprising.json` is the Crisis
of Mass Uprising, and in `martial-law-one.json` the answer the table names ends the chapter.

The `guild-supremacy-` games are games of three with the Advocate, red, in Act II. In all but the
last they completed the objective of both acts and kept the fate: in `guild-supremacy-setup.json`
the next click sets them up for Act III. In `guild-supremacy-steal.json` pick a Guild card to
steal, or none, for an ambition just declared. `guild-supremacy-fair.json` is the Crisis of Guild
Fair, and in `guild-supremacy-one.json` and `guild-supremacy-both.json` the answer the table names
ends the chapter. In `guild-supremacy-withdraw.json` they failed: pick a Guild card to bury.

The `guide-the-flock-` games are games of three with the Believer, red, in Act II. In the first
five they completed the objective of both acts and kept the fate: in `guide-the-flock-setup.json`
the next click sets them up for Act III. In `guide-the-flock-closed.json` declare for a lead that
is not Faithful, to which Dominant Faith closes an ambition. In `guide-the-flock-break.json`
pick the ambition that loses its Ideal, for the Believer's city destroyed, or none. In
`guide-the-flock-one.json` and `guide-the-flock-both.json` the answer the table names ends the
chapter. In the last two they failed: `guide-the-flock-lay.json` is Set Lay Doctrine, and in
`guide-the-flock-repressed.json` declare for a Faithful lead, with an ambition closed for want of
an Ideal.

The `feudal-courts-` games are games of three with a Warden in Act II, who completed the objective
and kept the fate: in `feudal-courts-setup.json` the next click sets them up for Act III. In
`feudal-courts-token.json` pick the Court token to place on the card just influenced, or none. In
`feudal-courts-closed.json` influence a card: the note under them names the one a Court token
closes. In `feudal-courts-edict.json` influence or secure the card with their token, or do
neither. `feudal-courts-levy.json` is Levy, with two Vassals to take a ship of, and in
`feudal-courts-hits.json` click the ships on Warden's Levy, under the force, to take the hits. In
`feudal-courts-feast.json` click the Seat city to replace, or none. In `feudal-courts-one.json`
and `feudal-courts-both.json` the answer the table names ends the chapter.

The `secure-freedom-` games are games of three with red the Founder, kept through Acts I and II with
both objectives complete: in `secure-freedom-setup.json` the next click sets them up for Act III.
In `secure-freedom-member.json` and `secure-freedom-founder.json` pick a Court card for an
Armistice, or none, as the Member with the least Power and as the Founder. In
`secure-freedom-revolt.json` choose Incite Revolt at the Battle and then the system, and in
`secure-freedom-spared.json` the system, where an Armistice spares some of the ships. In
`secure-freedom-tie.json` secure the card red is tied on. In `secure-freedom-one.json` and
`secure-freedom-both.json` the answer the table names ends the chapter.

The `consume-lore-` games are games of three with red the Caretaker, kept through Acts I and II with
both objectives complete: in `consume-lore-setup.json` the next click sets them up for Act III. In
`consume-lore-lore.json` scrap a lore card, or none, and then a Golem, or none, and the chapter
report follows; `consume-lore-golem.json` is at the second of the two. In
`consume-lore-guild.json` pick the Guild card to scrap, and in `consume-lore-court.json` the answer
the table names has a card go from the Court instead. In `consume-lore-crisis.json` click the city
to return, and in `consume-lore-secured.json` pick the Golem to take.

The `content-riches-` games have red the Magnate, kept through Act I with the objective complete.
Five are games of two with that of Act II complete too: in `content-riches-setup.json` the next
click sets them up for Act III, in `content-riches-scrap.json` pick the Monopoly to scrap, in
`content-riches-closed.json` point at the city Closed Economy bars, in `content-riches-open.json`
tax the city taxed before, and in `content-riches-prospect.json` build a city with no piece there.
Two are games of three with it failed: in `content-riches-crisis.json` the next click goes on to
Extortion's Crisis, and in `content-riches-secured.json` pick the resource to steal.

The `nonviolence-` games are games of three where blue drew the Pacifist for Act II. In all but the
last they completed it: in `nonviolence-setup.json` the next click sets them up for Act III, in
`nonviolence-battle.json` the dice window says which Outrage the attack provokes, in
`nonviolence-summit.json` pick the Rival to Forgive, and in `nonviolence-forgive.json` the Outrage.
In `nonviolence-rebuke.json` the next click goes on to Rebuke of the Empaths, and in
`nonviolence-one.json` and `nonviolence-both.json` the answer the table names ends the chapter. In
`nonviolence-empaths.json`, where they failed, the next click goes on to Itinerant Empaths' Crisis.

The `peaceful-` games are games of three with a Peacekeeper who completed Act II: blue, and red in
the last. In `peaceful-setup.json` the next click sets them up for Act III. In
`peaceful-ceasefire.json` an attack waits for the Weapon it costs, in `peaceful-broker.json` pick
the cluster to Broker Peace in, and in `peaceful-consent.json` the player to ask, or to return a
Favor to. In `peaceful-balk.json` click a cluster on the map to turn it to War, and in
`peaceful-dividends.json` the next click pays Peace Dividends. In `peaceful-arms.json` build with
Arms Interest, and in `peaceful-one.json` and `peaceful-both.json` the answer the table names ends
the chapter.

The `sponsor-` games are one game of three with red a Steward who completed Act I and Act II, its
Act III played from the same start with other answers. In `sponsor-setup.json` pick the Policy of
Govern with Authority to put on top. In `sponsor-token.json` click an ambition on the track for the
Sponsored token, or leave it, and in `sponsor-trust.json` pick a resource for the Imperial Trust. In
`sponsor-take.json` an Outlaw has declared the Sponsored ambition, and becomes a Regent once they
pick a resource. In `sponsor-demand.json` the Demand falls on an Outlaw, and in `sponsor-arms.json`
pick the second resource that War gives a Regent. In `sponsor-navy.json` pick what Navy Reprisal
does and then a cluster on the map, and in `sponsor-insiders.json` click the Imperial Council to
flip it. In `sponsor-one.json` and `sponsor-both.json` the answer the table names ends the chapter.

The `pilgrims-` games are of three, with whoever drew the Pathfinder for Act II. In all but the last
they found the Portal. In `pilgrims-build.json` click a slot of the Flagship board for the build
that their Resolution card gives. In `pilgrims-move.json` move the Pilgrims, one at a time, by
clicking the map, and in `pilgrims-portal.json` press Use the Portal on the bar under it. In
`pilgrims-crisis.json` click a ship to scrap, and in `pilgrims-secure.json` the ships at the Portal,
for 2 Power each. In `pilgrims-suit.json` pick the suit of Guild cards that the Rivals discard. In
`pilgrims-setup.json`, `pilgrims-one.json` and `pilgrims-both.json` the answer the table names sets
them up or ends the chapter. In `pilgrims-seekers.json` it scores the third grand ambition of a
player with Portal Seekers, which a failed search puts in the Court.

The `haven-` games are of three, with whoever drew the Pirate for Act II and completed it. In
`haven-empty.json` spend the Hoard for actions in the window, then place or return what is left.
`haven-setup.json` is the setup's first Rumor: on one screen, pass it to the Pirate first, then
click a planet, four times. In `haven-secured.json` and `haven-raid.json` click a Rumor on the map
to put an agent on it, and then look at its face with Rumors in the top bar. In
`haven-share.json` add Share Rumor to the deal. `haven-crisis.json` is stopped before Rumors
Spread's Crisis turns two Rumors over, and the agents there go home. In `haven-smuggle.json` a
Rival's city is lit for the Tax, beside the Pirate's ships. In `haven-declare.json` the Pirate says
what is true of the Haven, and in `haven-guess.json` a Rival clicks the planet they guess it is.

| Save | Fates | Parked on | Seed | Actions in |
| --- | --- | --- | ---: | ---: |
| `summit-offer-council-fates.json` | red Steward, yellow Founder, blue Magnate, white Advocate | white may call a Summit from the Imperial Council, before its decision | 58 | 500 |
| `summit-offer-event-fates.json` | red Steward, yellow Founder, blue Magnate, white Advocate | red may call a Summit after an Event, before the dice | 7 | 383 |
| `summit-call-to-order-fates.json` | red Steward, yellow Founder, blue Magnate, white Advocate | white's Call to Order | 58 | 501 |
| `summit-deal-drafted-fates.json` | red Steward, yellow Founder, blue Magnate, white Advocate | white drawing up a deal with red: three actions in it, one that a later one depends on | 58 | 506 |
| `crises-dice.json` | red Steward, yellow Founder, blue Magnate, white Advocate | stopped on the event dice, rolled for the Crises, for red to send on | 15 | 597 |
| `crises-blight.json` | red Steward, yellow Founder, blue Magnate, white Advocate | stopped on the Blight Crisis in 4-Arrow, for red to send on | 15 | 604 |
| `crises-court.json` | red Steward, yellow Founder, blue Magnate, white Advocate | stopped on a Court Crisis, Blight Looms, for yellow to send on | 4 | 231 |
| `crises-heavy-fates.json` | red Steward, yellow Founder, blue Magnate, white Advocate | stopped on the event dice with the most ahead of them: 7 ships hit, 2 of them destroyed, in 6 systems, and 2 Vox cards in the Court, for yellow to send on | 50 | 476 |
| `edicts-demand.json` | red Steward, yellow Founder, blue Magnate, white Advocate | stopped on the Imperial Demand of A Policy of Peace, after 4 lines of it, for red to send on | 8 | 107 |
| `magnate-league-gain.json` | red Steward, yellow Founder, blue Magnate, white Advocate | blue, the Magnate, has declared an ambition: the Merchant League may gain 2 resources (4 on it now) | 34 | 388 |
| `magnate-summit-export.json` | red Steward, yellow Founder, blue Magnate, white Advocate | blue, the Magnate, has the floor in a Summit's Negotiations, with 3 resources to export | 3 | 38 |
| `magnate-summit-trade.json` | red Steward, yellow Founder, blue Magnate, white Advocate | blue, the Magnate, has the floor in a Summit's Negotiations, with 5 resources on the Merchant League to trade | 36 | 368 |
| `magnate-fate-crisis.json` | red Steward, yellow Founder, blue Magnate, white Advocate | stopped on the event dice, with 6 resources on the Merchant League for its Fate Crisis to discard | 34 | 407 |
| `advocate-recover.json` | red Steward, yellow Founder, blue Advocate, white Magnate | blue, the Advocate, is at a Move with Guild Investigators' Recover on offer (2 Court cards to attach to) | 54 | 396 |
| `advocate-prelude.json` | red Steward, yellow Founder, blue Advocate, white Magnate | blue, the Advocate, is at a Prelude with 3 Guild card Prelude action(s) open under Guild Overseers | 49 | 485 |
| `advocate-attached.json` | red Steward, yellow Founder, blue Advocate, white Magnate | blue may secure a Court card with a Guild card attached to it | 34 | 599 |
| `caretaker-awaken.json` | red Steward, yellow Founder, blue Caretaker, white Magnate | blue, the Caretaker, is at an Influence with Golem Beacon's Awaken on offer | 2 | 442 |
| `caretaker-spend.json` | red Steward, yellow Founder, blue Caretaker, white Magnate | blue is at a Prelude with 4 Awake Golem(s) to spend | 4 | 131 |
| `caretaker-place.json` | red Steward, yellow Founder, blue Caretaker, white Magnate | blue chooses which of 3 rivals a spent or discarded Golem goes to | 4 | 132 |
| `caretaker-stone.json` | red Steward, yellow Founder, blue Caretaker, white Magnate | blue, the Caretaker, has ended their turn with Stone-Speakers: 4 Golem(s) with rivals to take | 4 | 168 |
| `partisan-spy.json` | red Steward, yellow Founder, blue Partisan, white Magnate | blue, the Partisan, is at an Influence with Informants' Spy on offer | 1 | 43 |
| `partisan-return.json` | red Steward, yellow Founder, blue Partisan, white Magnate | white chooses which of 3 tied cards to give blue back for Informants | 26 | 394 |
| `partisan-seize.json` | red Steward, yellow Founder, blue Partisan, white Magnate | blue, the Partisan, may seize by Provoking Outrage with 5 resource type(s) | 1 | 88 |
| `admiral-alone.json` | red Partisan, yellow Founder, blue Admiral, white Magnate | blue, the Admiral, is at a Move with Imperial ships to move alone | 58 | 113 |
| `admiral-foundry.json` | red Partisan, yellow Founder, blue Admiral, white Magnate | blue, the Admiral, resolves Use Imperial Foundries at a starport with ships to replace | 21 | 443 |
| `believer-teach.json` | red Steward, yellow Founder, blue Believer, white Magnate | blue, the Believer, is at an Influence with Spreading the Faith's Teach on offer | 3 | 26 |
| `believer-lead.json` | red Steward, yellow Founder, blue Believer, white Magnate | red may lead a Faithful card on its Zeal or its Wisdom side | 5 | 248 |
| `believer-disciples.json` | red Steward, yellow Founder, blue Believer, white Magnate | blue, the Believer, has led a Faithful card and declaring Tycoon gains one more action pip with Faithful Disciples | 8 | 510 |
| `act-end.json` | red Steward, yellow Magnate, blue Advocate, white Admiral | the last choice of Act I: any choice resolves the fates | 1 | 680 |
| `act-choose-fate.json` | red Steward, yellow Magnate, blue Advocate, white Admiral | the choice of fate for Act II, blue's first | 1 | 681 |
| `act-two-begin.json` | red Steward, yellow Magnate, blue Advocate, white Admiral | the stop between Acts I and II, with red the Warden, yellow the Planet Breaker, blue the Pirate, white the Hegemon | 1 | 685 |
| `act-two-chapter-one.json` | red Steward, yellow Magnate, blue Advocate, white Admiral | Act II's first chapter, blue's first question, with red the Warden, yellow the Planet Breaker, blue the Pirate, white the Hegemon | 1 | 695 |
| `act-three-choose.json` | red Partisan, yellow Believer, blue Magnate, white Founder | white, who completed the Founder's objective in Act II, choosing a fate for Act III: to keep it, or the Overlord | 43 | 964 |
| `act-three-begin.json` | red Partisan, yellow Believer, blue Magnate, white Founder | the stop between Acts II and III, with red the Naturalist, yellow the Conspirator, blue the Survivalist, white the Founder | 43 | 968 |
| `act-three-end.json` | red Partisan, yellow Believer, blue Magnate, white Founder | the last question of the campaign, with red the Naturalist, yellow the Conspirator, blue the Survivalist, white the Founder: any choice ends it, and white wins | 43 | 1730 |
| `blight-speaker-setup.json` | red Steward, yellow Magnate, blue Advocate, white Admiral | blue, the Blight Speaker, is at its Act II setup: 2 ships to scrap, then the fleet to replenish | 1 | 688 |
| `blight-speaker-spawn.json` | red Steward, yellow Magnate, blue Advocate, white Admiral | yellow, the Blight Speaker, is at a Build with Spore Ships' Spawn on offer (7 system(s) to Spawn in, 14 to go) | 12 | 722 |
| `pirate-setup.json` | red Steward, yellow Founder | red, the Pirate, is at its Act II setup: a system for its Flagship (6 offered) | 1 | 294 |
| `pirate-stash.json` | red Steward, yellow Founder | red, the Pirate, has stolen a resource and has a slot open: the Hoard or the slot | 1 | 542 |
| `pirate-fleet.json` | red Steward, yellow Founder | red, the Pirate, choosing dice against yellow in 2-Crescent, where only the Pirate Fleet opens raid dice (up to 4): the raid after takes resources only, one for each damaged defending ship (0 on the Hoard now) | 8 | 462 |
| `peacekeeper-setup.json` | red Steward, yellow Founder | yellow, the Peacekeeper, is at its Act II setup: a ship to place, to replenish the fleet to 8 on the map | 10 | 301 |
| `peacekeeper-arsenal.json` | red Steward, yellow Founder | yellow, the Peacekeeper, has taken a Weapon in Act II, chapter 1: onto Arsenal Keepers, or kept | 2 | 326 |
| `peacekeeper-edicts.json` | red Steward, yellow Founder | red, the Peacekeeper, is the First Regent at the Edicts in Act II, chapter 1: Change to A Policy of Peace, Change to A Policy of Escalation | 7 | 274 |
| `pacifist-setup.json` | red Steward, yellow Founder | red, the Pacifist, is at its Act II setup: a ship to place, to replenish the fleet to 8 on the map | 16 | 305 |
| `pacifist-carry.json` | red Steward, yellow Founder | red, the Pacifist, is moving a fleet to 1-Gate in Act II, chapter 1: how many of 2 Witnesses go with it | 56 | 347 |
| `pacifist-flip.json` | red Steward, yellow Founder | red, the Pacifist, is at a Prelude in Act II, chapter 2 with a Witness to turn to Psionic at 2-Arrow | 56 | 433 |
| `pacifist-well.json` | red Steward, yellow Founder | red, the Pacifist, is arranging their slots in Act II, chapter 2, with the Well of Empathy beside them (1 Psionic on it) | 7 | 443 |
| `warden-setup.json` | red Steward, yellow Founder | red, the Warden, is at its Act II setup: a ship to place, to replenish the fleet to 8 on the map | 19 | 257 |
| `warden-claim.json` | red Steward, yellow Founder | yellow, the Warden, is taking Claim Fief in Act II, chapter 1: the Court card to attach Claims of Nobility to (4 free) | 5 | 339 |
| `warden-seat.json` | red Steward, yellow Founder | yellow, the Warden, is taking Claim Fief in Act II, chapter 1: the city for the Seat (4-Hex, 6-Arrow) | 39 | 348 |
| `warden-crisis.json` | red Steward, yellow Founder | yellow, the Warden, must take Claim Fief at its Crisis in Act II, chapter 1: the Court card to attach Claims of Nobility to (4 free) | 1 | 248 |
| `warden-tax.json` | red Steward, yellow Founder | yellow, the Warden, is taxing in Act II, chapter 3, and may tax a Vassal's city at 3-Hex | 24 | 556 |
| `warden-harm.json` | red Steward, yellow Founder | red, the Warden, is choosing dice against yellow in 4-Crescent in Act II, chapter 3: harm to its Lord or a Vassal, which provokes Outrage | 15 | 506 |
| `pathfinder-setup.json` | red Steward, yellow Founder, blue Magnate | yellow, to the right of blue, the Pathfinder, is choosing the Portal's planet in secret (18 planets) | 1 | 439 |
| `pathfinder-search.json` | red Steward, yellow Founder, blue Magnate | yellow, the Pathfinder, is at a Prelude with Uncovering Clues on offer at 5-Arrow (3 Clue(s) on the map, 7 to go) | 51 | 862 |
| `hegemon-setup.json` | red Steward, yellow Founder, blue Magnate, white Admiral | blue, the Hegemon, is at its Act II setup: 4 ships to scrap, the fleet replenished to 6 at its Flagship | 1 | 564 |
| `hegemon-plant.json` | red Steward, yellow Founder, blue Magnate, white Admiral | white, the Hegemon, is at a Prelude with Planting Banners on offer at 5-Arrow (2 Banner(s) on the map) | 16 | 691 |
| `hegemon-song.json` | red Steward, yellow Founder, blue Magnate, white Admiral | white, the Hegemon, is at a Build with Call Bodies on offer (3 Banners on the map) | 16 | 852 |
| `planet-breaker-setup.json` | red Steward, yellow Founder, blue Magnate | yellow, the Planet Breaker, is at its Act II setup: a system for its Flagship, the 6 Hammer Fragments on the map | 1 | 444 |
| `planet-breaker-repair.json` | red Steward, yellow Founder, blue Magnate | red, the Planet Breaker, is at a Repair with Repair Hammer on offer at 3-Hex (3 of 6 Fragments taken) | 15 | 882 |
| `planet-breaker-sycophants.json` | red Steward, yellow Founder, blue Magnate | red, the Planet Breaker, has provoked Outrage: Sycophants' 2 fresh ships at a planet of that type, or Decline | 7 | 586 |
| `planet-breaker-prelude.json` | red Steward, yellow Founder, blue Magnate | yellow, the Planet Breaker, is at a Prelude with Sycophants' 3 ships on offer | 1 | 468 |
| `planet-breaker-prepare.json` | red Steward, yellow Founder, blue Magnate | red, the Planet Breaker, holds the Planet Hammer, at a Build with Prepare on offer | 35 | 980 |
| `planet-breaker-break.json` | red Steward, yellow Founder, blue Magnate | red, the Planet Breaker, is at a Battle with Break World on offer at 5-Hex | 63 | 1065 |
| `planet-breaker-rivals.json` | red Steward, yellow Founder, blue Magnate | blue is asked to battle the Planet Breaker at 2-Hex before it breaks, or Decline | 135 | 974 |
| `planet-breaker-broken.json` | red Steward, yellow Founder, blue Magnate | 5-Hex is broken: its Broken World on the map | 63 | 1066 |
| `planet-breaker-resettle.json` | red Steward, yellow Founder, blue Magnate | red holds Blazeworld Refugees, at a Build with Resettle on offer | 344 | 913 |
| `partisan-resolution-completed.json` | red Steward, yellow Founder, blue Partisan | Act II's first chapter, blue's first question, with red the Pathfinder, yellow the Planet Breaker, blue the Blight Speaker. blue completed the Partisan's objective: blue holds Galactic Bards and the 5 Loyal cards are in the Court | 79 | 457 |
| `partisan-resolution-failed.json` | red Steward, yellow Founder, blue Partisan | Act II's first chapter, yellow's first question, with red the Blight Speaker, yellow the Pirate, blue the Pathfinder. blue failed the Partisan's objective: the Unions, Galactic Bards and the 2 Outrage Spreads are in the Court, and blue's Outrage was cleared | 1 | 410 |
| `partisan-resolution-crisis.json` | red Steward, yellow Founder, blue Partisan | the Court Crisis of Outrage Spreads in Act II, chapter 2 | 1 | 609 |
| `magnate-resolution-completed.json` | red Steward, yellow Founder, blue Magnate | Act II's first chapter, red's first question, with red the Blight Speaker, yellow the Hegemon, blue the Planet Breaker. blue completed the Magnate's objective: Elder Broker, Relic Fence and Prison Wardens are in the Court, and an Interest is back from the Court discard pile | 14 | 672 |
| `magnate-resolution-failed.json` | red Steward, yellow Founder, blue Magnate | Act II's first chapter, red's first question, with red the Hegemon, yellow the Blight Speaker, blue the Pathfinder. blue failed the Magnate's objective: the 5 Cartels are in the Court | 1 | 482 |
| `magnate-resolution-steal.json` | red Steward, yellow Founder, blue Magnate | blue holds the Relic Cartel, at a Prelude with its steal on offer | 36 | 791 |
| `founder-resolution-completed.json` | red Steward, yellow Magnate, blue Founder | Act II's first chapter, blue's first question, with red the Blight Speaker, yellow the Hegemon, blue the Pathfinder. blue completed the Founder's objective: blue holds Book of Liberation and the 3 Political Intrigues are in the Court | 7 | 347 |
| `founder-resolution-failed.json` | red Steward, yellow Magnate, blue Founder | Act II's first chapter, yellow's first question, with red the Pathfinder, yellow the Planet Breaker, blue the Blight Speaker. blue failed the Founder's objective: the 2 Construction Unions and 2 Admin Unions are in the Court | 1 | 460 |
| `founder-resolution-crisis.json` | red Steward, yellow Magnate, blue Founder | the Court Crisis of Political Intrigue in Act II, chapter 1 | 7 | 416 |
| `founder-resolution-free-build.json` | red Steward, yellow Magnate, blue Founder | blue holds Book of Liberation, at a Build in Act II, chapter 3, with Free buildings on offer | 7 | 682 |
| `caretaker-resolution-completed.json` | red Steward, yellow Magnate, blue Caretaker | Act II's first chapter, blue's first question, with red the Hegemon, yellow the Planet Breaker, blue the Pirate. blue completed the Caretaker's objective: the Golems from the map are on blue's Golem Hearth, and the 4 Unstable cards are in the Court | 22 | 611 |
| `caretaker-resolution-failed.json` | red Steward, yellow Magnate, blue Caretaker | Act II's first chapter, red's first question, with red the Hegemon, yellow the Blight Speaker, blue the Pirate. blue failed the Caretaker's objective: the Golems on the map were scrapped, and the Unstable cards of the 3 still in play are in the Court | 6 | 477 |
| `caretaker-resolution-crisis.json` | red Steward, yellow Magnate, blue Caretaker | the Court Crisis of Unstable Protector in Act II, chapter 1 | 22 | 725 |
| `believer-resolution-completed.json` | red Steward, yellow Magnate, blue Believer | Act II's first chapter, blue's first question, with red the Hegemon, yellow the Pirate, blue the Pathfinder. blue completed the Believer's objective: blue holds The Young Light, and Plot to Kidnap and the Faithful cards left in the stack are in the Court | 2478 | 429 |
| `believer-resolution-failed.json` | red Steward, yellow Magnate, blue Believer | Act II's first chapter, yellow's first question, with red the Hegemon, yellow the Pathfinder, blue the Blight Speaker. blue failed the Believer's objective: The Prodigal One, Secret Order and the Faithful cards left in the stack are in the Court | 1 | 492 |
| `believer-resolution-crisis.json` | red Steward, yellow Magnate, blue Believer | the Court Crisis of Plot to Kidnap in Act II, chapter 1 | 2478 | 476 |
| `believer-resolution-placing.json` | red Steward, yellow Magnate, blue Believer | blue's Prelude in Act II, chapter 3: The Prodigal One: place it by red's Faithful 2 | 4 | 836 |
| `advocate-resolution-completed.json` | red Steward, yellow Magnate, blue Advocate | Act II's first chapter, yellow's first question, with red the Hegemon, yellow the Blight Speaker, blue the Pirate. blue completed the Advocate's objective: Guild Overseers, the 5 Liaisons and Diplomatic Fiasco are in the Court | 56 | 499 |
| `advocate-resolution-failed.json` | red Steward, yellow Magnate, blue Advocate | Act II's first chapter, yellow's first question, with red the Planet Breaker, yellow the Pirate, blue the Pathfinder. blue failed the Advocate's objective: Guild Overseers, Guild Struggle and Relic Liaisons are in the Court | 5 | 437 |
| `advocate-resolution-attach.json` | red Steward, yellow Magnate, blue Advocate | yellow's Prelude in Act II, chapter 3: Psionic Liaisons: attach it to a Court card with no agents to declare Empath | 56 | 790 |
| `advocate-resolution-gain.json` | red Steward, yellow Magnate, blue Advocate | yellow in Act II, chapter 2: Psionic Liaisons: you copied to influence, so you may gain 1 Psionic | 56 | 753 |
| `advocate-resolution-overseers.json` | red Steward, yellow Magnate, blue Advocate | red secured Guild Overseers in Act II, chapter 1, and may take any of 8 Guild cards | 9 | 599 |
| `advocate-resolution-struggle.json` | red Steward, yellow Magnate, blue Advocate | Guild Struggle's Crisis in Act II, chapter 2: yellow chooses which of 2 Guild cards to give | 6 | 752 |
| `steward-resolution-completed.json` | red Steward, yellow Magnate, blue Advocate | Act II's first chapter, red's first question, with red the Planet Breaker, yellow the Pirate, blue the Hegemon. red completed the Steward's objective: Council Intrigue, Tax Collectors and Hunter Squads are in the Court, and Imperial Protectors is in force | 7 | 420 |
| `steward-resolution-failed.json` | red Steward, yellow Magnate, blue Advocate | Act II's first chapter, yellow's first question, with red the Pathfinder, yellow the Pirate, blue the Hegemon. red failed the Steward's objective: Empire Falls and the 2 Lesser Regents are in the Court | 1 | 462 |
| `steward-resolution-spared.json` | red Steward, yellow Magnate, blue Advocate | the dice's stop in Act II, chapter 1: Imperial Protectors spares 4-Hex from its Blight Crisis | 7 | 475 |
| `steward-resolution-falls.json` | red Steward, yellow Magnate, blue Advocate | the Court Crisis of Empire Falls on an Arrow in Act II, chapter 1: every Regent is an Outlaw and every Imperial ship has taken a hit | 11 | 613 |
| `steward-resolution-lesser.json` | red Steward, yellow Magnate, blue Advocate | blue's Prelude in Act II, chapter 2: Lesser Regent — declare any ambition | 12 | 596 |
| `admiral-resolution-completed.json` | red Admiral, yellow Magnate, blue Advocate | Act II's first chapter, red's first question, with red the Pathfinder, yellow the Planet Breaker, blue the Blight Speaker. red completed the Admiral's objective: red holds Honor Guard, the 2 Rogue Admirals and 2 Court Enforcers are in the Court, and Use Imperial Foundries is in force | 180 | 508 |
| `admiral-resolution-failed.json` | red Admiral, yellow Magnate, blue Advocate | Act II's first chapter, yellow's first question, with red the Pathfinder, yellow the Planet Breaker, blue the Blight Speaker. red failed the Admiral's objective: Use Imperial Foundries is scrapped, and the 2 Court Enforcers and 2 Imperial Defectors are in the Court | 1 | 482 |
| `admiral-resolution-defectors.json` | red Admiral, yellow Magnate, blue Advocate | the Court Crisis of Imperial Defectors in Act II, chapter 2: the Imperial ships in the rolled cluster are replaced with an Outlaw's | 1 | 705 |
| `admiral-resolution-rogue-prelude.json` | red Admiral, yellow Magnate, blue Advocate | blue's Prelude in Act II, chapter 2: Rogue Admirals — place 2 Imperial ships | 594 | 721 |
| `admiral-resolution-rogue-battle.json` | red Admiral, yellow Magnate, blue Advocate | blue, holding Rogue Admirals, declares a battle in 3-Crescent in Act II, chapter 2: how many Imperial ships attack a rival Regent | 594 | 676 |
| `admiral-resolution-foundries.json` | red Admiral, yellow Magnate, blue Advocate | red, holding Imperial Officers, resolves Use Imperial Foundries in Act II, chapter 1, with nobody the Admiral | 180 | 556 |
| `kept-admiral-choose.json` | red Admiral, yellow Magnate, blue Advocate | red, who completed the Admiral's objective, choosing a fate for Act II: the Admiral to keep, or the Pathfinder | 180 | 495 |
| `kept-admiral-capture.json` | red Admiral, yellow Magnate, blue Advocate | red, the Admiral and a Regent, is at a Secure in Act II, chapter 3, with 1 agent(s) of a rival Regent's to capture | 180 | 746 |
| `kept-admiral-crisis.json` | red Admiral, yellow Magnate, blue Advocate | the Court Crisis of Command Chaos in Act II, chapter 3: Imperial Officers taken from its holder and attached to the card | 180 | 876 |
| `kept-admiral-join.json` | red Admiral, yellow Magnate, blue Advocate | yellow, an Outlaw who secured Command Chaos in Act II, chapter 3, may become a Regent | 501 | 1034 |
| `kept-steward-choose.json` | red Steward, yellow Magnate, blue Advocate | red, who completed the Steward's objective, choosing a fate for Act II: the Steward to keep, or the Warden | 11 | 472 |
| `kept-steward-demand.json` | red Steward, yellow Magnate, blue Advocate | the Imperial Quorum's Demand in Act II, chapter 3: red, the First Regent, collected it, yellow may take the Imperial Action, and blue may change the Policy | 71 | 785 |
| `kept-steward-action.json` | red Steward, yellow Magnate, blue Advocate | red, with the most starports built, in Act II, chapter 3: whether to take the Imperial Action of A Policy of War. blue is First Regent | 11 | 892 |
| `kept-steward-policy.json` | red Steward, yellow Magnate, blue Advocate | blue, with the most cities built, in Act II, chapter 3: whether to change A Policy of Escalation. red is First Regent | 11 | 875 |
| `kept-partisan-choose.json` | red Partisan, yellow Magnate, blue Advocate | red, who completed the Partisan's objective, choosing a fate for Act II: the Partisan to keep, or the Pathfinder | 19 | 404 |
| `kept-partisan-lead.json` | red Partisan, yellow Magnate, blue Advocate | red, the Partisan, has the initiative in Act II, chapter 1: a card led advances the objective 1, with 14 to go | 19 | 412 |
| `kept-partisan-seize.json` | red Partisan, yellow Magnate, blue Advocate | yellow in Act II, chapter 1: whether to seize by provoking an Outrage, as the Partisan Seizing law has every player | 19 | 423 |
| `kept-partisan-hero.json` | red Partisan, yellow Magnate, blue Advocate | red has declared in Act II, chapter 2, and People's Hero may clear their Material Outrage, not their Fuel or Weapon or Psionic: worth 3 to the objective, with 4 to go | 215 | 598 |
| `kept-advocate-choose.json` | red Advocate, yellow Magnate, blue Steward | red, who completed the Advocate's objective, choosing a fate for Act II: the Advocate to keep, or the Pathfinder | 58 | 540 |
| `kept-advocate-demand.json` | red Advocate, yellow Magnate, blue Steward | the Advocate's Demand in Act II, chapter 3: red may demand 3 of the 4 Guild cards yellow and blue have | 58 | 894 |
| `kept-advocate-answer.json` | red Advocate, yellow Magnate, blue Steward | yellow's answer to the Advocate's Demand in Act II, chapter 3: give red Fuel Liaisons for a Favor, or keep it and give red one | 58 | 895 |
| `kept-advocate-consent.json` | red Advocate, yellow Magnate, blue Steward | a Summit in Act II, chapter 2: yellow accepted blue's deal, which moves Elder Broker, so it waits for red's consent | 58 | 707 |
| `kept-advocate-force.json` | red Advocate, yellow Magnate, blue Steward | a Call to Order in Act II, chapter 3: yellow may force a Guild card out of blue, with red's consent asked for, or paid for with 1 of red's Favors | 58 | 930 |
| `kept-caretaker-choose.json` | red Caretaker, yellow Magnate, blue Steward | red, who completed the Caretaker's objective, choosing a fate for Act II: the Caretaker to keep, or the Peacekeeper | 186 | 604 |
| `kept-caretaker-secure.json` | red Caretaker, yellow Magnate, blue Steward | red, the Caretaker, at a Secure in Act II, chapter 2: Construction Union has Gate Ports attached, and securing it advances the objective | 445 | 880 |
| `kept-caretaker-draw.json` | red Caretaker, yellow Magnate, blue Steward | Librarians in Act II, chapter 1: red secured a card, and may attach a lore card from the lore deck to Empire Falls, which took its place | 186 | 735 |
| `kept-caretaker-crisis.json` | red Caretaker, yellow Magnate, blue Steward | the Crisis of Librarians in Act II, chapter 1: red, who has it, chooses the Court card to attach it to | 186 | 804 |
| `kept-caretaker-deal.json` | red Caretaker, yellow Magnate, blue Steward | a Summit in Act II, chapter 1: red answering blue's deal, in which red gives blue Golem Hearth, and a Golem moves too | 186 | 646 |
| `kept-caretaker-force.json` | red Caretaker, yellow Magnate, blue Steward | a Call to Order in Act II, chapter 2: red may force a Golem out of yellow | 186 | 784 |
| `kept-believer-choose.json` | red Believer, yellow Magnate, blue Steward | red, who completed the Believer's objective, choosing a fate for Act II: the Believer to keep, or the Pacifist | 21 | 293 |
| `kept-believer-lead.json` | red Believer, yellow Magnate, blue Steward | blue's lead in Act II, chapter 1, with a Faithful card in hand: the Doctrine is Zeal, so it is led as Zeal | 21 | 369 |
| `kept-believer-declare.json` | red Believer, yellow Magnate, blue Steward | red's declaration in Act II, chapter 2, with a Faithful card led as Wisdom: Tycoon and Tyrant closed by the other side's Ideal | 21 | 436 |
| `kept-believer-doctrine.json` | red Believer, yellow Magnate, blue Steward | Set Doctrine in Act II, chapter 2: red has The Young Light, and may turn the Doctrine from Zeal | 21 | 434 |
| `kept-believer-win.json` | red Believer, yellow Magnate, blue Steward | the end of Act II, chapter 2: the one answer left scores it, and red advances their objective 5 for the Power of winning Empath, with its Ideal of Wisdom: 10 to go | 21 | 593 |
| `kept-magnate-choose.json` | red Magnate, yellow Advocate, blue Steward | red, who completed the Magnate's objective, choosing a fate for Act II: the Magnate to keep, or the Pacifist | 13 | 366 |
| `kept-magnate-gain.json` | red Magnate, yellow Advocate, blue Steward | the Edicts in Act II, chapter 3, with the one answer left before Gain Monopolies: red took the Weapon Monopoly from the supply, with 3 of the 5 Weapon in play | 13 | 862 |
| `kept-magnate-score.json` | red Magnate, yellow Advocate, blue Steward | the end of Act II, chapter 3: the one answer left ends it, and red advances their objective 1 for their Monopoly: 10 to go | 13 | 773 |
| `kept-magnate-consent.json` | red Magnate, yellow Advocate, blue Steward | a Summit in Act II, chapter 3: blue accepted yellow's deal, which moves Material, so it waits for red's consent | 13 | 649 |
| `kept-magnate-force.json` | red Magnate, yellow Advocate, blue Steward | a Call to Order in Act II, chapter 3: blue may force 1 Material out of yellow, with red's consent asked for, or paid for with 1 of red's Favors | 313 | 888 |
| `kept-founder-choose.json` | red Founder, yellow Magnate, blue Steward | red, who completed the Founder's objective, choosing a fate for Act II: the Founder to keep, or the Planet Breaker | 14 | 381 |
| `kept-founder-mark.json` | red Founder, yellow Magnate, blue Steward | red's declaration of Tycoon in Act II, chapter 1: the Commonwealth Ambition marker may go on it | 14 | 450 |
| `kept-founder-attach.json` | red Founder, yellow Magnate, blue Steward | Call for Armistice in Act II, chapter 1: yellow, the Member with the least Power, may attach an Armistice to a Court card | 14 | 447 |
| `kept-founder-move.json` | red Founder, yellow Magnate, blue Steward | yellow securing Political Intrigue in Act II, chapter 3, with an Armistice attached: each of the 4 agents on it goes to another Court card | 14 | 859 |
| `kept-founder-disgrace.json` | red Founder, yellow Magnate, blue Steward | yellow, a Member of the Commonwealth, choosing dice against the Free States in 6-Arrow in Act II, chapter 3: the battle ends their membership | 14 | 751 |
| `kept-founder-score.json` | red Founder, yellow Magnate, blue Steward | the end of Act II, chapter 1: the one answer left scores it, and red advances their objective 6 for the Commonwealth winning Warlord, with 3 in it: 8 to go | 14 | 519 |
| `kept-founder-beaten.json` | red Founder, yellow Magnate, blue Steward | the end of Act II, chapter 3: the one answer left scores it, and blue wins Empath against the Commonwealth for 26 power | 59 | 872 |
| `flagship-place.json` | red Steward, yellow Founder, blue Magnate, white Advocate | red, the Pathfinder, at its Act II setup: a system with their pieces for its Flagship (4 offered) | 443 | 803 |
| `flagship-board.json` | red Steward, yellow Founder, blue Magnate, white Advocate | Act II's first chapter, red's first question: red's Flagship in 2-Arrow, with a starport on the Slipstream Drive and a city on the Hull on its board | 443 | 817 |
| `flagship-build.json` | red Steward, yellow Founder, blue Magnate, white Advocate | red at a Build, their Flagship in 2-Arrow, a Psionic planet: the Control Array and the Hull Armor open on its board, a ship at the Flagship and one at a Free starport | 443 | 824 |
| `flagship-repair.json` | red Steward, yellow Founder, blue Magnate, white Advocate | red at a Repair: their Hull Armor was built damaged, as yellow controls 2-Arrow, where red left the Flagship | 443 | 1298 |
| `flagship-move.json` | red Steward, yellow Founder, blue Magnate, white Advocate | red at a Move, their Flagship in 2-Crescent with 4 of their ships and an Imperial ship, and a Free starport they control: it may go with a fleet, stay, or go alone, and a move to a gate runs on | 443 | 1048 |
| `flagship-slipstream.json` | red Steward, yellow Founder, blue Magnate, white Advocate | red's Prelude, their Flagship in 2-Arrow: the Slipstream Drive on offer | 443 | 944 |
| `flagship-attack.json` | red Steward, yellow Founder, blue Magnate, white Advocate | red choosing dice against yellow in 3-Hex: one for each of their 3 ships there and each of the 5 fresh starports on their Flagship board | 106 | 962 |
| `flagship-defend.json` | red Steward, yellow Founder, blue Magnate, white Advocate | white with their dice rolled against red in 3-Hex, where a Flagship stands with 1 ship(s): 2 intercept hits to take, and 3 hits and 1 building hit(s) to place | 24 | 1009 |
| `flagship-resettle.json` | red Steward, yellow Founder, blue Magnate, white Advocate | red, who has a Flagship with 5 built on its board and is now the Conspirator, may Resettle or keep it | 1 | 1267 |
| `flagship-resettle-build.json` | red Steward, yellow Founder, blue Magnate, white Advocate | red has Resettled, and places a city and a starport | 1 | 1268 |
| `flagship-resettle-ship.json` | red Steward, yellow Founder, blue Magnate, white Advocate | red places ships in systems with their pieces, until 8 are on the map | 1 | 1270 |
| `overlord-setup.json` | red Steward, yellow Founder, blue Magnate, white Advocate | white, the Overlord, at its Act III setup with no Outrage: a planet to provoke Outrage of its type and place 2 ships at (18 offered), or Decline | 1 | 1201 |
| `overlord-edict.json` | red Steward, yellow Founder | the stop before the Edicts in Act III, chapter 3: yellow, the Overlord, loses 6 Power for 3 Outrages to Reach Rejects Overlord | 4 | 727 |
| `overlord-chapter.json` | red Steward, yellow Founder | the end of Act III, chapter 2: yellow's Confirm scores it, and yellow, the Overlord, advances their objective 7 for having Outraged Relic and controlling Outraged Relic, Fuel and Weapon planets, with 7 to go | 4 | 709 |
| `overlord-wins.json` | red Steward, yellow Founder | the end of Act III, chapter 3: yellow's Pass scores it, and yellow, the Overlord, wins the campaign with their final objective complete | 36 | 960 |
| `redeemer-setup.json` | red Steward, yellow Founder | Act III's setup: yellow's Keep your Flagship sets up yellow, the Redeemer, and the Relics on the Keeper box go back to the supply | 1 | 512 |
| `redeemer-edict.json` | red Steward, yellow Founder | the stop before the Edicts in Act III, chapter 4: yellow, the Redeemer, loses 6 Power to Rebuke of the Keepers | 1 | 919 |
| `redeemer-declare.json` | red Steward, yellow Founder | the Edicts in Act III, chapter 1: yellow has the most Relics, and may declare Keeper by Rebuke of the Keepers | 7 | 686 |
| `redeemer-scrap.json` | red Steward, yellow Founder | the end of Act III, chapter 4: red won an ambition and may scrap Relics, with 4 to go | 20 | 980 |
| `redeemer-wins.json` | red Steward, yellow Founder | the end of Act III, chapter 4: red, the Redeemer, scraps a last Relic and wins the campaign with their final objective complete | 20 | 981 |
| `guardian-setup.json` | red Steward, yellow Founder | Act III's setup: yellow's Place City in 3-Crescent sets up yellow, the Guardian, and 2 Material and 2 Fuel on the Tycoon box go back to the supply | 1 | 515 |
| `guardian-declare.json` | red Steward, yellow Founder, blue Magnate | Act III, chapter 4: red, the Guardian, has led a 2 and may declare Edenguard, and not Tycoon | 2 | 1433 |
| `guardian-vault.json` | red Steward, yellow Founder, blue Magnate | Act III, chapter 4: blue, the Guardian, has taken 3 Material, and may put any of them in their Captives | 18 | 1110 |
| `guardian-chapter.json` | red Steward, yellow Founder, blue Magnate | the end of Act III, chapter 1: blue's Build Starport in 1-Arrow scores it, and red, the Guardian, advances their objective 3 for 1 Fuel in their Captives with Tyrant won, and controlling 2 Material and Fuel planets with Edenguard not declared, with 15 to go | 2 | 1145 |
| `guardian-wins.json` | red Steward, yellow Founder, blue Magnate | the end of Act III, chapter 4: yellow's Confirm scores it, and blue, the Guardian, wins the campaign with their final objective complete | 34 | 1522 |
| `naturalist-setup.json` | red Steward, yellow Founder, blue Magnate, white Advocate | Act III's setup in a game of four: yellow's Keep your Flagship sets up yellow, the Naturalist, among the four fates | 1 | 1198 |
| `naturalist-move.json` | red Steward, yellow Founder, blue Magnate, white Advocate | Act III, chapter 4: ships of white, the Naturalist, are about to move to 6-Gate, and may bring any of 2 Blight | 26 | 2071 |
| `naturalist-seed.json` | red Steward, yellow Founder, blue Magnate, white Advocate | Act III, chapter 3: white, the Naturalist, has rolled 4 for Seed, and may return an agent from the Court to change it | 2 | 1602 |
| `naturalist-crises.json` | red Steward, yellow Founder, blue Magnate, white Advocate | the Crises in Act III, chapter 4: red, the Naturalist, may spend a Psionic to prevent 2 of the 7 Blight Crises | 37 | 1618 |
| `naturalist-chapter.json` | red Steward, yellow Founder, blue Magnate, white Advocate | the end of Act III, chapter 3: blue's Repair Ship in 6-Gate scores it, and yellow, the Naturalist, advances their objective 2 for controlling 2 systems with fresh Blight, with Blightkin won, with 10 to go | 1 | 1745 |
| `naturalist-wins.json` | red Steward, yellow Founder, blue Magnate, white Advocate | the end of Act III, chapter 4: white's Repair Ship in 2-Hex scores it, and yellow, the Naturalist, wins the campaign with their final objective complete | 6 | 2284 |
| `survivalist-setup.json` | red Steward, yellow Founder, blue Magnate, white Advocate | Act III's setup in a game of four: white's Keep your Flagship sets up white, the Survivalist, among the four fates | 1 | 1194 |
| `survivalist-bunker.json` | red Steward, yellow Founder, blue Magnate, white Advocate | Act III, chapter 3: white, the Survivalist, may build a Bunker on any of 3 planets, and then captures an agent from a Rival of their choice | 1 | 1687 |
| `survivalist-scrap.json` | red Steward, yellow Founder, blue Magnate, white Advocate | Act III, chapter 3: blue destroyed a Bunker, and picks which of the Captives of red, the Survivalist, to scrap | 16 | 1650 |
| `survivalist-keep.json` | red Steward, yellow Founder, blue Magnate, white Advocate | the end of Act III, chapter 2: yellow, the Survivalist, keeps 2 of their Captives before Tyrant is scored | 4 | 1547 |
| `survivalist-release.json` | red Steward, yellow Founder, blue Magnate, white Advocate | the Edicts in Act III, chapter 3: red may name a Bunker they control, for their agents back from yellow, the Survivalist | 4 | 1704 |
| `survivalist-chapter.json` | red Steward, yellow Founder, blue Magnate, white Advocate | the end of Act III, chapter 3: white's End turn (forfeit 1) scores it, and white, the Survivalist, advances their objective 3 for winning 1 ambition with 3 Captives and 3 Bunkers on the map, with 11 to go | 1 | 1735 |
| `survivalist-wins.json` | red Steward, yellow Founder, blue Magnate, white Advocate | the end of Act III, chapter 3: blue's Confirm scores it, and red, the Survivalist, wins the campaign with their final objective complete | 5 | 1828 |
| `judge-setup.json` | red Steward, yellow Founder, blue Magnate, white Advocate | Act III's setup in a game of four: red's Place a ship in 4-Arrow sets up red, the Judge, among the four fates | 2 | 1196 |
| `judge-move.json` | red Steward, yellow Founder, blue Magnate, white Advocate | Act III, chapter 2: yellow, with Judge's Chosen, moves to 3-Arrow, and picks which of the ships of blue, the Judge, go too | 9 | 1319 |
| `judge-attack.json` | red Steward, yellow Founder, blue Magnate, white Advocate | Act III, chapter 3: yellow, with Judge's Chosen, attacks in 1-Arrow, with their own ships, the ships of red, the Judge, or both | 8 | 1785 |
| `judge-raid.json` | red Steward, yellow Founder, blue Magnate, white Advocate | Act III, chapter 4: blue raids red, the Judge, whose Trophies and Captives cost 1 key each | 8 | 1846 |
| `judge-agenda.json` | red Steward, yellow Founder, blue Magnate, white Advocate | the Edicts in Act III, chapter 2: red, the Judge, may declare any ambition, with any of 2 markers, and then gives Judge's Chosen | 2 | 1448 |
| `judge-gifts.json` | red Steward, yellow Founder, blue Magnate, white Advocate | the end of Act III, chapter 2: red, the Judge, may give rivals what they hold before the ambitions are scored | 2 | 1679 |
| `judge-chapter.json` | red Steward, yellow Founder, blue Magnate, white Advocate | the end of Act III, chapter 1: blue's Secure Galactic Rifles scores it, and red, the Judge, advances their objective 1 for players tied for first in Empath, with 5 to go | 2 | 1378 |
| `judge-wins.json` | red Steward, yellow Founder, blue Magnate, white Advocate | the end of Act III, chapter 4: white's Build Starport in 1-Arrow scores it, and blue, the Judge, wins the campaign with their final objective complete | 5 | 1910 |
| `gate-wraith-setup.json` | red Steward, yellow Founder, blue Magnate, white Advocate | Act III's setup in a game of four: red, the Gate Wraith, picks the gate their first Passage goes on | 1 | 1197 |
| `gate-wraith-launch.json` | red Steward, yellow Founder, blue Magnate, white Advocate | Act III, chapter 1: red, the Gate Wraith, moves from 6-Crescent into 6-Gate, and picks what the Catapult that breaks it loses, or to break nothing | 1 | 1220 |
| `gate-wraith-passage.json` | red Steward, yellow Founder, blue Magnate, white Advocate | Act III, chapter 1: blue moves, with ships in the Twisted Passage and Passages on 2 gates | 1 | 1229 |
| `gate-wraith-attach.json` | red Steward, yellow Founder, blue Magnate, white Advocate | Act III, chapter 2: Passage Storms was drawn into the Court, and white, with the initiative, picks the card to attach it to | 1 | 1582 |
| `gate-wraith-storms.json` | red Steward, yellow Founder, blue Magnate, white Advocate | Act III, chapter 3: red secured the card with Passage Storms, and may move ships from the Twisted Passage to any planets | 1 | 1875 |
| `gate-wraith-crisis.json` | red Steward, yellow Founder, blue Magnate, white Advocate | the Crises in Act III, chapter 2: the Court Crisis of Passage Storms has hit each piece in the Twisted Passage | 1 | 1616 |
| `gate-wraith-chapter.json` | red Steward, yellow Founder, blue Magnate, white Advocate | the end of Act III, chapter 1: yellow's Move 1 ship to 3-Crescent scores it, and blue, the Gate Wraith, advances their objective 4 for ambitions won and for controlling the Twisted Passage, with 14 to go | 2 | 1433 |
| `gate-wraith-wins.json` | red Steward, yellow Founder, blue Magnate, white Advocate | the end of Act III, chapter 3: blue's Move 1 ship to 2-Gate scores it, and white, the Gate Wraith, wins the campaign with their final objective complete | 38 | 1820 |
| `conspirator-setup.json` | red Steward, yellow Founder, blue Magnate, white Advocate | Act III's setup in a game of four: blue's Place City in 4-Arrow sets up white, the Conspirator, among the four fates | 5 | 1243 |
| `conspirator-declare.json` | red Steward, yellow Founder, blue Magnate, white Advocate | Act III, chapter 1: white, the Conspirator, leads a card and may declare an ambition, with a Conspiracy and no marker | 5 | 1296 |
| `conspirator-place.json` | red Steward, yellow Founder, blue Magnate, white Advocate | Act III, chapter 4: white, the Conspirator, chooses in secret the Conspiracy to put on Tycoon, with 2 face down | 12 | 1561 |
| `conspirator-refill.json` | red Steward, yellow Founder, blue Magnate, white Advocate | Act III, chapter 4: white, the Conspirator, secured a card, and may refill the Court with one of 2 Guild cards of theirs | 19 | 1764 |
| `conspirator-guess.json` | red Steward, yellow Founder, blue Magnate, white Advocate | Act III, chapter 3: red secured a card that lets them guess one of the 3 Conspiracies of blue, the Conspirator | 138 | 1819 |
| `conspirator-chapter.json` | red Steward, yellow Founder, blue Magnate, white Advocate | the end of Act III, chapter 2: red's Done giving scores it, and of the Conspiracies of yellow, the Conspirator, 1 is right and 1 wrong, which advances their objective 1, with 2 to go | 14 | 1713 |
| `conspirator-back.json` | red Steward, yellow Founder, blue Magnate, white Advocate | the end of Act III, chapter 2: yellow's Done giving scores it, and the objective of red, the Conspirator, goes back 1 for Conspiracies proved wrong, with 7 to go | 6 | 2021 |
| `conspirator-wins.json` | red Steward, yellow Founder, blue Magnate, white Advocate | the end of Act III, chapter 4: yellow's Influence Elder Broker scores it, and blue, the Conspirator, wins the campaign with their final objective complete | 24 | 2012 |
| `happy-hosts-setup.json` | red Steward, yellow Founder, blue Magnate, white Advocate | Act III's setup in a game of four: blue's Keep your Flagship sets up white, the Hegemon, whose Act II objective is complete | 30 | 1147 |
| `happy-hosts-pacify.json` | red Steward, yellow Founder, blue Magnate, white Advocate | Act III, chapter 4: white, the Hegemon, is at a Secure with Pacify on offer, for 3 damaged ships they control | 30 | 1963 |
| `happy-hosts-keep.json` | red Steward, yellow Founder, blue Magnate, white Advocate | Act III, chapter 3: white, the Hegemon, picks the Captives to keep before Tyrant is scored: Keep red's agent, Keep the Empire's ship, Keep blue's ship, Keep blue's agent | 30 | 1842 |
| `happy-hosts-minds.json` | red Steward, yellow Founder, blue Magnate, white Advocate | Act III, chapter 3: white, the Hegemon, picks whose hand Mind Managers looks at | 30 | 1669 |
| `happy-hosts-one.json` | red Steward, yellow Founder, blue Magnate, white Advocate | the end of Act III, chapter 2: white's Confirm scores it, and yellow, the Hegemon, fulfills one grand ambition for 3 Power | 41 | 1319 |
| `happy-hosts-both.json` | red Steward, yellow Founder, blue Magnate, white Advocate | the end of Act III, chapter 1: red's Move 1 ship to 5-Gate scores it, and white, the Hegemon, fulfills both grand ambitions for 4 Power | 30 | 1347 |
| `happy-hosts-against.json` | red Steward, yellow Founder, blue Magnate, white Advocate | Act III, chapter 2: yellow secured Against Hegemony, and may take a Banner they control as a Trophy | 67 | 1422 |
| `power-bloc-setup.json` | red Partisan, yellow Steward, blue Founder | Act III's setup in a game of three: red's Continue sets up red, the Partisan, whose Act II objective is complete | 68 | 1048 |
| `power-bloc-sow.json` | red Partisan, yellow Steward, blue Founder | Act III, chapter 3: red, the Partisan, took the initiative by Surpassing, and may place an agent on one of 8 empty Outrage slots | 111 | 1404 |
| `power-bloc-decry.json` | red Partisan, yellow Steward, blue Founder | the Edicts of Act III, chapter 4: yellow's Give blue Judge's Chosen has Guilds Decry Terror attach Diplomatic Fiasco to the Imperial Council | 68 | 1748 |
| `power-bloc-council.json` | red Partisan, yellow Steward, blue Founder | Act III, chapter 1: red is at a Secure with the Imperial Council on offer, and Diplomatic Fiasco attached to it | 111 | 1053 |
| `power-bloc-strike.json` | red Partisan, yellow Steward, blue Founder | Act III, chapter 1: the Court Crisis of Terror Strike, which destroyed damaged pieces in 5-Arrow and 5-Crescent and 5-Hex and 6-Arrow and 6-Crescent and 6-Hex | 153 | 991 |
| `power-bloc-one.json` | red Partisan, yellow Steward, blue Founder | the end of Act III, chapter 1: blue's Catapult from yellow's starport, lose it, and break 2-Gate scores it, and red, the Partisan, fulfills one grand ambition for 2 Power | 111 | 1137 |
| `power-bloc-both.json` | red Partisan, yellow Steward, blue Founder | the end of Act III, chapter 2: blue's Continue scores it, and red, the Partisan, fulfills both grand ambitions for 8 Power | 197 | 1228 |
| `planet-eater-setup.json` | red Steward, yellow Founder, blue Magnate | Act III's setup in a game of three: blue's Continue sets up red, the Planet Breaker, whose Act II objective is complete | 25 | 945 |
| `planet-eater-one.json` | red Steward, yellow Founder, blue Magnate | the end of Act III, chapter 2: yellow's Influence Claims of Nobility scores it, and red, the Planet Breaker, fulfills one grand ambition for 3 Power | 25 | 1208 |
| `planet-eater-both.json` | red Steward, yellow Founder, blue Magnate | the end of Act III, chapter 1: blue's Continue scores it, and blue, the Planet Breaker, fulfills both grand ambitions for 4 Power | 188 | 1068 |
| `planet-eater-loose.json` | red Steward, yellow Founder, blue Magnate | Act III, chapter 2: the Court Crisis of Planet-Eater Loose, which broke 4-Crescent | 72 | 1301 |
| `planet-eater-secure.json` | red Steward, yellow Founder, blue Magnate | Act III, chapter 4: blue is at a Secure with Planet-Eater Loose on offer, and 4 agents on it | 45 | 1584 |
| `planet-eater-roll.json` | red Steward, yellow Founder, blue Magnate | Act III, chapter 4: the dice of blue, who secured Planet-Eater Loose: 3 of the 3 hits it takes | 45 | 1585 |
| `blight-hunger-setup.json` | red Steward, yellow Founder, blue Magnate | Act III's setup in a game of three: blue's Continue sets up blue, the Blight Speaker, whose Act II objective is complete | 8 | 867 |
| `blight-hunger-anger.json` | red Steward, yellow Founder, blue Magnate | Act III, chapter 2: the roll of red's Anger, with a Blight Crisis in 3-Crescent, or a resource to spend to change it | 53 | 1044 |
| `blight-hunger-harvest.json` | red Steward, yellow Founder, blue Magnate | Act III, chapter 2: blue is at a Tax with Blight Reapers' Harvest, with 3 systems to Harvest in | 11 | 992 |
| `blight-hunger-one.json` | red Steward, yellow Founder, blue Magnate | the end of Act III, chapter 1: blue's End turn (forfeit 1) scores it, and blue, the Blight Speaker, fulfills one grand ambition for 2 Power | 8 | 998 |
| `blight-hunger-both.json` | red Steward, yellow Founder, blue Magnate | the end of Act III, chapter 2: red's Confirm scores it, and blue, the Blight Speaker, fulfills both grand ambitions for 8 Power | 8 | 1089 |
| `blight-hunger-purge.json` | red Steward, yellow Founder, blue Magnate | Act III, chapter 3: the Court Crisis of Blight Purge, which paid for Blight Trophies | 8 | 1297 |
| `blight-hunger-panic.json` | red Steward, yellow Founder, blue Magnate | Act III, chapter 4: the Court Crisis of Blight Panic, with red to return 3 of their agents, from 3 cards | 12 | 1167 |
| `martial-law-setup.json` | red Admiral, yellow Magnate, blue Advocate | Act III's setup in a game of three: red's Continue sets up red, the Admiral, whose Act II objective is complete | 173 | 904 |
| `martial-law-bound.json` | red Admiral, yellow Magnate, blue Advocate | Act III, chapter 4: the turn of yellow, a Regent whom Martial Law binds, with ships beside Imperial ships in 5-Arrow | 173 | 1390 |
| `martial-law-uprising.json` | red Admiral, yellow Magnate, blue Advocate | Act III, chapter 4: the Court Crisis of Mass Uprising, which destroyed every damaged ship on the map | 173 | 1390 |
| `martial-law-one.json` | red Admiral, yellow Magnate, blue Advocate | the end of Act III, chapter 3: yellow's End turn (forfeit 1) scores it, and red, the Admiral, fulfills one grand ambition for 4 Power | 173 | 1284 |
| `guild-supremacy-setup.json` | red Advocate, yellow Magnate, blue Steward | Act III's setup in a game of three: red's Continue sets up red, the Advocate, whose Act II objective is complete | 93 | 868 |
| `guild-supremacy-steal.json` | red Advocate, yellow Magnate, blue Steward | Act III, chapter 2: blue declared, and may steal Mining Interest from red with Material Guildmasters | 93 | 1066 |
| `guild-supremacy-fair.json` | red Advocate, yellow Magnate, blue Steward | Act III, chapter 4: the Court Crisis of Guild Fair, which had Guild cards secured | 93 | 1331 |
| `guild-supremacy-one.json` | red Advocate, yellow Magnate, blue Steward | the end of Act III, chapter 2: yellow's Move 2 ships to 5-Arrow scores it, and red, the Advocate, fulfills one grand ambition for 3 Power | 93 | 1084 |
| `guild-supremacy-both.json` | red Advocate, yellow Magnate, blue Steward | the end of Act III, chapter 1: yellow's End turn (forfeit 1) scores it, and red, the Advocate, fulfills both grand ambitions for 4 Power | 93 | 965 |
| `guild-supremacy-withdraw.json` | red Advocate, yellow Magnate, blue Steward | Act III, chapter 4: the Court Crisis of Guilds Withdraw, with blue to bury one of 3 Guild cards | 93 | 1514 |
| `guide-the-flock-setup.json` | red Believer, yellow Magnate, blue Steward | Act III's setup in a game of three: red's Continue sets up red, the Believer, whose Act II objective is complete | 1326 | 853 |
| `guide-the-flock-closed.json` | red Believer, yellow Magnate, blue Steward | Act III, chapter 4: yellow led Administration 2, which is not Faithful, so Dominant Faith closes Tycoon, and leaves Edenguard | 1326 | 1414 |
| `guide-the-flock-break.json` | red Believer, yellow Magnate, blue Steward | Act III, chapter 2: blue destroyed a city of red, the Believer's, and may remove an Ideal from Tycoon or Edenguard or Warlord or Keeper or Empath | 1326 | 1067 |
| `guide-the-flock-one.json` | red Believer, yellow Magnate, blue Steward | the end of Act III, chapter 3: red's Done scores it, and red, the Believer, fulfills one grand ambition for 4 Power | 1326 | 1279 |
| `guide-the-flock-both.json` | red Believer, yellow Magnate, blue Steward | the end of Act III, chapter 1: red's Influence Hidden Harbors scores it, and red, the Believer, fulfills both grand ambitions for 4 Power | 1326 | 1012 |
| `guide-the-flock-lay.json` | red Believer, yellow Magnate, blue Steward | Act III, chapter 1: Set Lay Doctrine, with red to set the Doctrine, by the highest Faithful card in hand | 1326 | 864 |
| `guide-the-flock-repressed.json` | red Believer, yellow Magnate, blue Steward | Act III, chapter 1: yellow led Faithful 8 as Zeal, and cannot declare Tyrant or Empath or Blightkin, by Repressed Faith | 1326 | 795 |
| `feudal-courts-setup.json` | red Steward, yellow Founder, blue Magnate | Act III's setup in a game of three: blue's Continue sets up blue, the Warden, whose Act II objective is complete | 20 | 757 |
| `feudal-courts-token.json` | red Steward, yellow Founder, blue Magnate | Act III, chapter 4: yellow influenced an empty card, and may place the Court token of Cluster 1 or 2 on it | 91 | 1235 |
| `feudal-courts-closed.json` | red Steward, yellow Founder, blue Magnate | Act III, chapter 4: yellow is to influence a card, with Deadworld Refugees closed to them by the Court token of Cluster 3 | 20 | 1313 |
| `feudal-courts-edict.json` | red Steward, yellow Founder, blue Magnate | Act III, chapter 2: Lords Gain Power, with blue, the Warden, to influence or secure Weapon Cartel, which has their Court token | 20 | 1055 |
| `feudal-courts-levy.json` | red Steward, yellow Founder, blue Magnate | Act III, chapter 1: red, the Warden, is at a Tax with Warden's Levy, with yellow or blue to levy a ship of | 193 | 865 |
| `feudal-courts-hits.json` | red Steward, yellow Founder, blue Magnate | Act III, chapter 3: red, the Warden, is placing self-hits in an attack in 5-Crescent, and the ships on Warden's Levy take them first | 193 | 1157 |
| `feudal-courts-feast.json` | red Steward, yellow Founder, blue Magnate | Act III, chapter 3: red secured Feast Day, and may replace the Seat city in 3-Hex with one of theirs | 20 | 1013 |
| `feudal-courts-one.json` | red Steward, yellow Founder, blue Magnate | the end of Act III, chapter 1: blue's Influence Feast Day scores it, and blue, the Warden, fulfills one grand ambition for 2 Power | 20 | 905 |
| `feudal-courts-both.json` | red Steward, yellow Founder, blue Magnate | the end of Act III, chapter 1: yellow's Return the blue Agent Captive to blue's supply scores it, and red, the Warden, fulfills both grand ambitions for 4 Power | 193 | 991 |
| `secure-freedom-setup.json` | red Founder, yellow Magnate, blue Steward | Act III's setup in a game of three: red's Continue sets up red, the Founder, whose Act II objective is complete | 42 | 775 |
| `secure-freedom-member.json` | red Founder, yellow Magnate, blue Steward | Act III, chapter 1: Mass Call for Armistice, and blue, the Member with the least Power, may attach an Armistice to a Court card | 200 | 1001 |
| `secure-freedom-founder.json` | red Founder, yellow Magnate, blue Steward | Act III, chapter 1: Mass Call for Armistice, and red, as Founder, may attach an Armistice to a Court card | 200 | 1002 |
| `secure-freedom-revolt.json` | red Founder, yellow Magnate, blue Steward | Act III, chapter 1: red is at a Battle with Freedom Fighters, and may Incite Revolt in 2-Arrow or 2-Crescent | 42 | 888 |
| `secure-freedom-spared.json` | red Founder, yellow Magnate, blue Steward | Act III, chapter 3: red is choosing where to Incite Revolt, and an Armistice spares blue's ships in 4-Hex | 200 | 1247 |
| `secure-freedom-tie.json` | red Founder, yellow Magnate, blue Steward | Act III, chapter 2: red, with Spirit of Freedom, may secure Psionic Cartel, on which they are tied with yellow and blue | 42 | 1062 |
| `secure-freedom-one.json` | red Founder, yellow Magnate, blue Steward | the end of Act III, chapter 2: blue's Build Ship in 4-Hex scores it, and red, the Founder, fulfills one grand ambition for 3 Power | 42 | 1013 |
| `secure-freedom-both.json` | red Founder, yellow Magnate, blue Steward | the end of Act III, chapter 3: blue's Confirm scores it, and red, the Founder, fulfills both grand ambitions for 14 Power | 42 | 1122 |
| `consume-lore-setup.json` | red Caretaker, yellow Magnate, blue Steward | Act III's setup in a game of three: red's Continue sets up red, the Caretaker, whose Act II objective is complete | 466 | 922 |
| `consume-lore-lore.json` | red Caretaker, yellow Magnate, blue Steward | the end of Act III, chapter 1: red, the Caretaker, may scrap 1 of 2 lore cards, and then a Golem | 466 | 1081 |
| `consume-lore-golem.json` | red Caretaker, yellow Magnate, blue Steward | the end of Act III, chapter 2: red has scrapped a lore card, and may scrap 1 of their Golems too | 466 | 1309 |
| `consume-lore-guild.json` | red Caretaker, yellow Magnate, blue Steward | Act III, chapter 4: Golems Sate Their Appetite, and yellow is to scrap 1 of 3 Guild cards for an Awake Golem | 466 | 1520 |
| `consume-lore-court.json` | red Caretaker, yellow Magnate, blue Steward | Act III, chapter 4: red's Continue goes on to Golems Sate Their Appetite, where blue has no Guild card, so Relic Cartel goes from the Court | 466 | 1501 |
| `consume-lore-crisis.json` | red Caretaker, yellow Magnate, blue Steward | Act III, chapter 2: Golem Worship's Crisis, and red, who has a Golem, is to return a city from 3-Crescent or 3-Hex | 466 | 1163 |
| `consume-lore-secured.json` | red Caretaker, yellow Magnate, blue Steward | Act III, chapter 1: blue secured Golem Worship, and may take any Golem, one of 4 choices | 466 | 1080 |
| `content-riches-setup.json` | red Magnate, yellow Steward | Act III's setup in a game of two: red's Continue sets up red, the Magnate, whose Act II objective is complete | 114 | 700 |
| `content-riches-scrap.json` | red Magnate, yellow Steward | the end of Act III, chapter 1: red, the Magnate, must scrap 1 of 4 Monopolies: Material or Fuel or Psionic or Weapon | 114 | 767 |
| `content-riches-closed.json` | red Magnate, yellow Steward | Act III, chapter 1: yellow, a Regent, is at a Tax, and Closed Economy keeps them from their own city in 6-Crescent | 114 | 798 |
| `content-riches-open.json` | red Magnate, yellow Steward | Act III, chapter 4: red is at a Tax by Open Economy, and may tax the city in 5-Crescent again this turn | 114 | 1104 |
| `content-riches-prospect.json` | red Magnate, yellow Steward | Act III, chapter 1: red is at a Build with Prospectors, and may build a city on 2 planets where they have no piece | 114 | 745 |
| `content-riches-crisis.json` | red Magnate, yellow Advocate, blue Steward | Act III, chapter 4: red's Continue goes on to Extortion's Crisis, where whoever has the most of each resource discards 1 | 119 | 1328 |
| `content-riches-secured.json` | red Magnate, yellow Advocate, blue Steward | Act III, chapter 4: yellow secured Extortion, and is to steal 1 resource from a Rival, one of 2 choices | 119 | 1294 |
| `nonviolence-setup.json` | red Steward, yellow Founder, blue Magnate | Act III's setup in a game of three: blue's Continue sets up blue, the Pacifist, whose Act II objective is complete | 174 | 920 |
| `nonviolence-battle.json` | red Steward, yellow Founder, blue Magnate | Act III, chapter 1: red is at the dice of an attack in 6-Hex, which provokes their Psionic Outrage, hits or none | 174 | 1116 |
| `nonviolence-summit.json` | red Steward, yellow Founder, blue Magnate | Act III, chapter 1: yellow is at the Call to Order, and may Forgive red without their consent | 174 | 1007 |
| `nonviolence-forgive.json` | red Steward, yellow Founder, blue Magnate | Act III, chapter 1: yellow is to give a Rival 1 Psionic and Forgive an Outrage of theirs, one of 2 | 174 | 1008 |
| `nonviolence-rebuke.json` | red Steward, yellow Founder, blue Magnate | Act III, chapter 1: blue's Continue goes on to Rebuke of the Empaths, where players discard what matches their Outrage and then gain a Psionic | 174 | 1002 |
| `nonviolence-one.json` | red Steward, yellow Founder, blue Magnate | the end of Act III, chapter 2: yellow's Influence Lesser Regent scores it, and blue, the Pacifist, fulfills one grand ambition for 3 Power | 174 | 1387 |
| `nonviolence-both.json` | red Steward, yellow Founder, blue Magnate | the end of Act III, chapter 1: yellow's Move 1 ship to 6-Crescent scores it, and blue, the Pacifist, fulfills both grand ambitions for 4 Power | 174 | 1140 |
| `nonviolence-empaths.json` | red Steward, yellow Founder, blue Magnate | Act III, chapter 2: blue's Continue goes on to Itinerant Empaths' Crisis, which fills the empty slots of the player with the least Power | 2 | 1109 |
| `peaceful-setup.json` | red Steward, yellow Founder, blue Magnate | Act III's setup in a game of three: yellow's Continue sets up blue, the Peacekeeper, whose Act II objective is complete | 216 | 809 |
| `peaceful-ceasefire.json` | red Steward, yellow Founder, blue Magnate | Act III, chapter 1: blue, the Peacekeeper, attacks in 1-Crescent, in a cluster at Peace, and is to spend a Weapon to end its Ceasefire | 216 | 877 |
| `peaceful-broker.json` | red Steward, yellow Founder, blue Magnate | Act III, chapter 2: blue, the Peacekeeper, has the floor of a Summit, and may Broker Peace in cluster 3 | 216 | 994 |
| `peaceful-consent.json` | red Steward, yellow Founder, blue Magnate | Act III, chapter 2: blue, the Peacekeeper, is brokering Peace in cluster 3, and may ask a Rival for their consent or return them a Favor | 216 | 962 |
| `peaceful-balk.json` | red Steward, yellow Founder, blue Magnate | Act III, chapter 3: red is First Regent, and by Empire Balks at Peace may turn cluster 2 to War | 216 | 1145 |
| `peaceful-dividends.json` | red Steward, yellow Founder, blue Magnate | Act III, chapter 4: blue's Continue goes on to Peace Dividends, which give 2 players Power for the systems they control in clusters at Peace | 216 | 1270 |
| `peaceful-arms.json` | red Steward, yellow Founder, blue Magnate | Act III, chapter 4: blue, the Peacekeeper, is at a Build with Arms Interest, and may Assemble a Weapon | 949 | 1421 |
| `peaceful-one.json` | red Steward, yellow Founder, blue Magnate | the end of Act III, chapter 1: red's Repair Ship in 2-Crescent scores it, and blue, the Peacekeeper, fulfills one grand ambition for 2 Power | 216 | 936 |
| `peaceful-both.json` | red Steward, yellow Founder, blue Magnate | the end of Act III, chapter 1: red's Influence Song of Freedom scores it, and red, the Peacekeeper, fulfills both grand ambitions for 4 Power | 1402 | 1042 |
| `sponsor-setup.json` | red Steward, yellow Magnate, blue Advocate | Act III's setup in a game of three: red, the First Regent, is to put one of the 3 Govern with Authority cards on top | 156 | 1042 |
| `sponsor-token.json` | red Steward, yellow Magnate, blue Advocate | Act III, chapter 2: Imperial Sponsor, and red, the First Regent, may move the Sponsored token from Empath or leave it there | 156 | 1226 |
| `sponsor-trust.json` | red Steward, yellow Magnate, blue Advocate | Act III, chapter 4: Imperial Sponsor, and red, the First Regent, may add a Material or Weapon to the Imperial Trust | 156 | 1584 |
| `sponsor-take.json` | red Steward, yellow Magnate, blue Advocate | Act III, chapter 3: yellow, an Outlaw, declared Empath, the Sponsored ambition, and is to take a Fuel or Psionic from the Imperial Trust | 156 | 1473 |
| `sponsor-demand.json` | red Steward, yellow Magnate, blue Advocate | Act III, chapter 4: blue, the First Regent, is to collect the Demand under A Policy of War from yellow, an Outlaw in a system the Empire controls | 156 | 1569 |
| `sponsor-arms.json` | red Steward, yellow Magnate, blue Advocate | Act III, chapter 4: Distribute Arms, and red, who takes the Imperial Action, is to give red any 1 resource | 156 | 1578 |
| `sponsor-navy.json` | red Steward, yellow Magnate, blue Advocate | Act III, chapter 4: blue secured Navy Reprisal, and may resolve its Crisis in a cluster or hit the Imperial ships in one | 156 | 1556 |
| `sponsor-insiders.json` | red Steward, yellow Magnate, blue Advocate | Act III, chapter 3: blue secured a Guild card with Council Insiders, and may flip the Imperial Council to In Session | 156 | 1454 |
| `sponsor-one.json` | red Steward, yellow Magnate, blue Advocate | the end of Act III, chapter 1: yellow's Done giving scores it, and red, the Steward, fulfills one grand ambition for 2 Power | 156 | 1183 |
| `sponsor-both.json` | red Steward, yellow Magnate, blue Advocate | the end of Act III, chapter 1: red's Influence Psionic Liaisons scores it, and red, the Steward, fulfills both grand ambitions for 4 Power | 156 | 1240 |
| `pilgrims-build.json` | red Steward, yellow Founder, blue Magnate | the end of Act II: red, the Pathfinder, completed the objective, and is to build an Upgrade or Armor on their Flagship board, in one of 6 slots | 7 | 1010 |
| `pilgrims-setup.json` | red Steward, yellow Founder, blue Magnate | Act III's setup in a game of three: blue's Continue sets up red, the Pathfinder, whose Act II objective is complete | 7 | 1020 |
| `pilgrims-move.json` | red Steward, yellow Founder, blue Magnate | Act III, chapter 3: red, the Pathfinder, is to move their Pilgrims, one at a time, from 1-Hex or 2-Gate | 7 | 1392 |
| `pilgrims-portal.json` | red Steward, yellow Founder, blue Magnate | Act III, chapter 1: red, the Pathfinder, is at a Move, and may use the Portal at 6-Hex to deliver a Pilgrim | 7 | 1037 |
| `pilgrims-crisis.json` | red Steward, yellow Founder, blue Magnate | Act III, chapter 3: Seek the Portal's Crisis, and red, the Pathfinder, is to scrap one of their ships, in one of 3 stacks | 7 | 1289 |
| `pilgrims-secure.json` | red Steward, yellow Founder, blue Magnate | Act III, chapter 3: blue secured Seek the Portal, controls the Portal at 6-Hex, and may scrap ships there for 2 Power each | 7 | 1390 |
| `pilgrims-suit.json` | red Steward, yellow Founder, blue Magnate | Act III, chapter 2: blue, the Pathfinder, secured Call to Pilgrimage, and is to choose Fuel or Relic, whose Guild cards their Rivals discard | 23 | 1303 |
| `pilgrims-one.json` | red Steward, yellow Founder, blue Magnate | the end of Act III, chapter 1: yellow's Influence Seek the Portal scores it, and red, the Pathfinder, fulfills one grand ambition for 2 Power | 7 | 1131 |
| `pilgrims-both.json` | red Steward, yellow Founder, blue Magnate | the end of Act III, chapter 3: yellow's Build Ship in 5-Hex scores it, and blue, the Pathfinder, fulfills both grand ambitions for 14 Power | 23 | 1531 |
| `pilgrims-seekers.json` | red Steward, yellow Founder, blue Magnate | the end of Act III, chapter 2: red's Influence Relic Fence scores it, and blue, who has Portal Seekers, controls the Portal and gains 3 Power | 4 | 1360 |
| `haven-empty.json` | red Steward, yellow Founder, blue Magnate | the end of Act II: blue, the Pirate, completed the objective, and may spend Fuel to Move from a Hoard of 4 | 2 | 1166 |
| `haven-setup.json` | red Steward, yellow Founder, blue Magnate | Act III's setup in a game of three: blue, the Pirate, is to place the first of the 4 Rumors, on their own | 2 | 1175 |
| `haven-secured.json` | red Steward, yellow Founder, blue Magnate | Act III, chapter 4: red secured Rumors Spread, and may put an agent on one of 2 Rumors | 2 | 1681 |
| `haven-raid.json` | red Steward, yellow Founder, blue Magnate | Act III, chapter 4: red stole from blue, the Pirate, and may put an agent on one of 4 Rumors | 2 | 1725 |
| `haven-share.json` | red Steward, yellow Founder, blue Magnate | Act III, chapter 4: yellow is at a Summit, and may add Share Rumor to a deal: "red shares the Rumor at 3-Arrow with yellow" | 2 | 1696 |
| `haven-crisis.json` | red Steward, yellow Founder, blue Magnate | Act III, chapter 4: red's Continue brings Rumors Spread's Crisis, which turns 2 Rumors face up and sends home the agents there | 2 | 1753 |
| `haven-smuggle.json` | red Steward, yellow Founder, blue Magnate | Act III, chapter 4: blue, the Pirate, is at a Tax with Pirate Smugglers, which lets them tax a Rival's city at 6-Hex without control | 2 | 1718 |
| `haven-declare.json` | red Steward, yellow Founder, blue Magnate | the end of Act III, chapter 2: blue, the Pirate, has 3 resources on the Hoard, and may truthfully declare both things of the Haven | 2 | 1417 |
| `haven-guess.json` | red Steward, yellow Founder, blue Magnate | the end of Act III: yellow may guess where blue's Haven is, of 2 planets they control | 2 | 1820 |

The engine cannot load these, as it does not know the campaign, so its own replay test
passes this folder by. `packages/campaign/test/saves-replay.test.ts` replays them.
