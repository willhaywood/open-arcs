# 31. Bots for the campaign: a first pass

Status: **built 2026-12-30**. A bot can take any seat of a campaign on one screen, at two to four
players, and plays all three acts with whichever of the 24 fates it draws or keeps. The project
owner asked for it as one pass without questions, so section 7 lists each choice made for them.

It follows [03](03-ai-approach.md) and [19](19-ai-implementation-plan.md) (the base game's bots)
and changes decision 4 of [23](23-campaign-separate-mode.md), which had left bots for later. Two
other implementations have campaign bots, and both are MIT licensed. Section 1 compares them with
ours: **the reference**, and **the second repository**, `visnup/games` (`THIRD-PARTY-NOTICES.md`),
whose `fated` player gave this one its shape.

## 1. The two sources, and ours

| | The reference | The second repository | Ours |
| --- | --- | --- | --- |
| **How a choice is made** | A list of rules adds and takes away points for each action, which it reads and does not play out. | Medium: named steps in order, then a choice at random among the sensible ones. Hard: plays Medium's best few choices out to the chapter's end, 16 times each. | Named steps in order, then each choice is played out one move and the table it leaves is scored. |
| **What it knows of a fate** | Rules for six fates in Act I: the Magnate, Advocate, Caretaker, Steward, Admiral and Partisan. The others play as if they had none. | Steps for nearly every fate in each act. Hard adds a model trained on whole campaigns: 39 numbers of a seat, giving its chance to win. | Every fate in every act, by the rules' own account of what moves its marker (section 3), with steps or a pull for 20 of them. |
| **Which fate it takes** | Not weighed. | A table of worths by act, from its own games. | The same idea, with a table from our games (section 6.4). |
| **Summits** | Not weighed. | Answers offers and makes them, each by playing it out on several redeals. | Answers any offer by what the deal leaves. The Magnate in Act I also draws deals up. |
| **What it may see** | Its hand and, when it plays ahead, everyone's. | Its own seat's view. Hard deals the hidden cards again for each playout. | Its own seat's view (section 2). |
| **Tables** | Three players or more. | Two to four. | Two to four. |
| **Where** | Not compared. | Local and online. | Local only. |
| **Cost** | Not measured. | Medium: 40,000 campaigns in about 25 seconds. Hard: about 20 seconds a campaign on one core. Both by its own notes. | Hard: about 25 to 105 seconds a campaign on one core, by the number of players. |

**What was brought in**, all as ideas written again for our engine. No code and no trained numbers
were copied:

- From the second repository: named steps tried in order before any scoring; a table of what each
  fate is worth to choose; and what several of the steps do, among them the Hegemon's and the
  Pathfinder's use of the Slipstream Drive, the Warden taking the Claims of Nobility back from the
  Court, the Founder leaving the Empire at a Summit, the Magnate exporting at every one, and the
  Conspirator naming the leader.
- From the reference: which things its six fates count as gains, used as a check on section 3.

**What was not**, and why:

- *Its trained model.* Its 39 inputs are its own engine's, and it was fitted to its own bots' games.
- *Playing choices out to the chapter's end.* It is where the second repository's Hard gets its
  strength: 2.5 times a fair share of wins against its Medium. Its engine is written to be fast.
  Ours keeps a full journal and a log, and takes from half a minute to two minutes to play a
  campaign at hard, so the same search would take minutes a turn. It is the first thing to try
  next (section 8).

## 2. What a bot sees

A bot gets an `ObservedState` and never the game ([03](03-ai-approach.md) section 6). The campaign
keeps its own part in `state.ext`, which that view left out, so a bot could not see that it had a
fate. A new hook, `seenBy`, asks the mode what of it a player may know, and the view carries the
answer as `mode`. With no hook there is no `mode`, so the base game's bots are shown what they were.

Kept from a bot, as from a person in its seat:

- the planet the Portal is on, unless it hid it;
- the colors of the Conspiracies, unless it is the Conspirator;
- the faces of the Rumors, unless it is the Pirate, or has an agent on the one it looks at;
- the Fate cards others hold while fates are chosen;
- every rival's hand, the decks and the dice to come, which the view never had.

**A secret must not leak through trying a choice out, either.** The engine plays each choice on the
game itself and shows the bot what comes of it. So the last Rival to guess at the Haven would see
which guess paid. A second hook, `dealSecrets`, puts something the bot could believe in place of
each secret first: a planet the Clues still allow, the Conspiracies shuffled, the Rumors' faces
moved round to make another Haven. Two games that look the same to a player are dealt the same,
which the tests check for each secret.

**Two gaps are left.** A sleeping Golem's kind is on its token's id, which the view does carry,
though no step and no score reads it (`ai/table.ts`). And a trial play leaves the decks and rivals'
hands as they really are. To see what that is worth, 2,222 choices from 162 saved campaigns, at
normal and hard, were made again with the unseen cards shuffled. Two came out differently, both on
the two-player mulligan: trying it shows the very hand it would draw. The base game's bots share
this, and closing it would change how they play, so it is left for its own change.

## 3. How it chooses

`packages/campaign/src/ai/`:

| File | What it does |
| --- | --- |
| `table.ts` | Section 2, and the view turned back into a table the campaign's rules can read. |
| `steps.ts` | Named steps. Each answers a question or leaves it to the next. |
| `shortlist.ts` | Cuts a question with too many choices to those worth playing out. |
| `outlook.ts` | What a table is worth to a player's fate, in Power. |
| `leanings.ts` | The pull toward a goal that is several turns away, for each fate that has one. |
| `bot.ts` | Puts them together over a base bot. |

**Steps come first**, 25 of them. A step is for a play the fate always wants, such as Teach for the
Believer, or for a question no look one move ahead can answer: which fate to take, where to hide
the Portal, what to put in a deal.

**Then the base bot scores what is left**, one move ahead, as it does in a base game. Easy, normal
and hard are the base game's three, so a level means the same in both. To its score is added what
the choice does for the fate (`fateWorth`): the table after it, less the table before.

`fateWorth` asks one question: *if the chapter ended now, how far would the marker go?* It asks it
of the fate's own rules (`FateAct`: `onWin`, `beforeScoring`, `onChapterEnd` and `atScoring`), which
the engine moves the marker by. So all 24 fates are covered with nothing written twice, and a
ruling corrected in the rules corrects the bot. The parts are:

- **a space** is worth 1.2 Power in Acts I and II, where each one short costs 1, and 2 in Act III;
- **the last space** is worth 4 more, or 25 in Act III, where a final objective wins the campaign;
- **an ambition** counts by how likely its win is from the lead held, and a quarter if undeclared;
- **grand ambitions** count at what they pay in the chapter;
- **an early table counts half**, as six cards may still change it, and one with no cards left in
  full.

**A choice that asks the same question again** (arranging resources, adding to a deal) is taken only
if it moves the marker or beats every choice that goes on. Without that a bot can swap two of the
same resource for ever. That is also why the position before a choice is read in the same way as
the one after it: read differently, every choice looked like a small gain.

**Deals.** An offer is played out like anything else, then marked down by a third of what it does
for the player who made it, and by a little more so that an even swap is refused.

## 4. What changed outside `ai/`

- **Engine**: `RuleHooks.seenBy`, `RuleHooks.dealSecrets` and `ObservedState.mode`. Two places in
  the base game's scoring read a hand card's strength and pips, and now pass over an Event card,
  which has neither.
- **`campaignState`** fills in a campaign's missing fields on every call, and took a third of a
  bot's time. It now keeps what it filled in for as long as the state it read is alive. Every
  campaign gains from it. The result is the same.
- **`campaignOptions`** still adds no bots. A local game's seats are the caller's to add.

## 5. On the screen

- **The new-game screen** offers bot seats and their strength for a campaign as for a base game.
  Its note reads "All three acts, for two to four players. Bots in local campaigns only."
- **An event's stop and the screen between two acts wait for a person**, though they are asked of a
  bot. A bot would send the game on a second and a half later, before the event had been read.
  With a bot in every seat nobody is reading, and the game goes on by itself. One stop is still
  the bot's: the event's dice while it holds Empath's Vision, as it may roll them again.
- **Whether a bot calls a Summit** is decided off the screen. Most turns end on that question, and
  its dialog covered the board each time only for the bot to say no. A Summit that is called is
  shown to everyone, and a bot's offer comes to a person as any player's does.
- **A bot's private choices leave no trace**: the Portal's planet, a Conspiracy's color, the
  Rumors. Neither the question nor the mark a bot's move leaves on the map is drawn for them.
- **The cover for secrets** ("pass the screen to...") is left out for the only person at a table of
  bots, and the Rumors' "who is looking" list leaves the bots out.
- A bot's decision is made off the main thread, as in the base game (`bot-decision.ts`).
- **Online games have no bots**, in either mode. `store.botsAvailable` says why, and it applies
  here unchanged.

## 6. Measurements

Taken 2026-12-30 with scratch scripts that are not in the repository. Every campaign was dealt as
the new-game screen deals one. A fair share of wins at three players is 33%. The campaigns of 6.1
and 6.2 were played before `dealSecrets` (section 2), which bears only on those with a Pirate in
Act III, a Pathfinder or a Conspirator.

### 6.1 Level against level

One bot in one seat, moved round the table by the seed, against two of another. "Finished" is how
many of its objectives reached 0 in Acts I and II, against the others' at the same tables.

| One | Against two | Campaigns | Wins | Power ahead | Finished in Act I | in Act II |
| --- | --- | --- | --- | --- | --- | --- |
| Hard | Easy | 70 | 64% (±6) | 34 | 31% to 2% | 46% to 32% |
| Hard | Normal | 73 | 67% (±5) | 25 | 30% to 3% | 40% to 38% |
| Normal | Easy | 79 | 47% (±6) | 9 | 11% to 6% | 30% to 37% |
| Hard | The base game's hard | 90 | 52% (±5) | 6 | 14% to 3% | 32% to 1% |
| Easy | The base game's easy | 51 | 67% (±7) | 16 | 4% to 2% | 27% to 2% |

The last two rows are what the campaign's half adds to the same base bot. The base game's bots were
kept out of Summits there. They weigh each step of a deal, at up to a minute a question, so left
alone they finish hardly any campaigns.

### 6.2 Fate by fate

188 campaigns of hard bots at two to four players, with **every fate chosen at random**, so that
each is seen with whoever drew it. "Moved" is how far the marker went of where it began. An Act III
fate kept from an earlier act has grand ambitions in place of a marker, and shows what they paid.

| Act I | Seen | Moved | Finished | | Act II | Seen | Moved | Finished |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Founder | 58 | 77% | 33% | | Founder (kept) | 19 | 98% | 95% |
| Partisan | 76 | 72% | 24% | | Hegemon | 56 | 96% | 88% |
| Steward | 56 | 61% | 25% | | Advocate (kept) | 13 | 85% | 38% |
| Advocate | 56 | 58% | 23% | | Caretaker (kept) | 19 | 78% | 58% |
| Caretaker | 54 | 56% | 37% | | Pathfinder | 52 | 64% | 46% |
| Magnate | 52 | 30% | 8% | | Peacekeeper | 44 | 64% | 14% |
| Admiral | 75 | 28% | 3% | | Pacifist | 43 | 64% | 12% |
| Believer | 63 | 24% | 3% | | Partisan (kept) | 18 | 61% | 11% |
| | | | | | Blight Speaker | 58 | 61% | 31% |
| | | | | | Warden | 46 | 57% | 7% |
| | | | | | Pirate | 40 | 57% | 10% |
| | | | | | Steward (kept) | 14 | 43% | 0% |
| | | | | | Planet Breaker | 54 | 30% | 2% |

The Believer, Admiral and Magnate were kept for Act II in 8 campaigns in all, too few to say.

| Act III, new | Seen | Moved | Finished | Wins | | Act III, kept | Seen | Grand ambitions paid | Wins |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Conspirator | 49 | 82% | 63% | 55% | | Hegemon | 48 | 16 | 54% |
| Overlord | 29 | 72% | 21% | 28% | | Pathfinder | 23 | 9 | 39% |
| Redeemer | 34 | 59% | 18% | 18% | | Founder | 18 | 11 | 39% |
| Guardian | 38 | 54% | 16% | 26% | | Blight Speaker | 17 | 19 | 53% |
| Survivalist | 50 | 54% | 18% | 26% | | Caretaker | 11 | 25 | 55% |
| Naturalist | 50 | 42% | 6% | 38% | | Eight others | 24 | | 58% |
| Gate Wraith | 45 | 28% | 0% | 29% | | | | | |
| Judge | 34 | 24% | 3% | 26% | | | | | |

For scale: by the second repository's notes, people finish the Warden's objective a third of the
time, and its own bots just over half. Ours finish it 7% of the time.

### 6.3 Time

94 campaigns of hard bots, choosing their own fates, twelve at a time on a 14-core machine:

| Players | Campaigns | Seconds a campaign | Milliseconds a decision |
| --- | --- | --- | --- |
| 2 | 46 | 27 | 23 |
| 3 | 34 | 56 | 32 |
| 4 | 14 | 104 | 45 |

The slowest single decisions are an act's Resettle, at up to 10 seconds: every pair of slots for a
city and a starport is played out. Easy and normal answer the same question in under 2 seconds.

### 6.4 Which fate to take

`PROMISE` in `steps.ts` is from 176 of the campaigns of 6.2, those that reached their end: half the
Power each fate's player ended over the table's average, and half the points of winning chance over
a fair share. Both are drawn toward 0 where few games had the fate, by n / (n + 10). It says how a
fate does *in a bot's hands*, and should be taken again when a fate's play is changed.

It has a cost at the table. Of two cards dealt, a bot always takes the one it does better with, so
in the 94 campaigns of 6.3 no bot was ever the Believer, the Pirate or the Redeemer.

### 6.5 Other checks

- **No bot got stuck, and none threw.** A bot's error is swallowed where it is asked, so each run
  counted them. 324 saved campaigns, which hold every fate in every act, were each played on by 20
  answers at each level: about 18,500 answers. Over 800 whole campaigns were played besides.
- **A Worker gives the same answer.** 305 positions of four campaigns were replayed from their
  journals, as `bot-decision.ts` does, and chose the same.
- **Base games are unchanged.** 348 games of the base bots, at every level, with and without
  Leaders & Lore, on this engine and on main's: a sample of the table in `scripts/same-seed.ts`.
  None differs.

## 7. Choices made without asking

| # | Question | What was done |
| --- | --- | --- |
| 1 | The words on the new-game screen, which are the project owner's. | "No bots." became "Bots in local campaigns only." |
| 2 | How many levels, when the second repository offers no Easy in a campaign. | All three, as in the base game. |
| 3 | Which level a campaign starts with. | Normal, as in the base game. |
| 4 | Whether bots play campaigns online. | No. Bots are for local games in both modes. |
| 5 | Whether a bot may read more than a person in its seat. | No (section 2). |
| 6 | Who sends the game on when a bot is asked to. | A person, for what is there to be read (section 5). |
| 7 | Whether a bot should play its fate or play to win. | To win: a space is priced in Power. So a bot will leave an objective it is too far from. |
| 8 | Whether to bring in the other repository's trained model or its search. | Neither, in this pass (section 1). |
| 9 | Whether a bot's fate should be its best or a surprise. | Its best, so three fates are never seen in a bot's hands (section 6.4). Some chance in the choice would change that, and cost it wins. |

## 8. What is left

- **Some fates seldom finish** (section 6.2). The Believer, Admiral and Magnate of Act I, the
  Planet Breaker, Warden and kept Steward of Act II, and the Judge and Gate Wraith of Act III need a
  plan over several turns that one move ahead does not find. The way to improve one is to see which
  of its ways to advance is never taken, then to write a step for it.
- **A search for hard.** Playing the best few choices to the chapter's end is the clearest gain on
  offer, and needs an engine that plays without a journal or a log.
- **Deals.** Only the Magnate in Act I draws one up. Bots at a Summit otherwise answer. The second
  repository's bots offer swaps in any Summit.
- **Bluffing and memory.** A bot does not reason about which Rumor is true or which color a
  Conspiracy names beyond what the table shows.
- **Bots online**, on the ground of [03](03-ai-approach.md) section 9a.
- **The prose of a bot's reasons.** The log says what a bot did, not why.
