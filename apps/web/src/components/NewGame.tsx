/**
 * The start screen: pick the player count, then draw a setup.
 *
 * The board used to be a `<select>` of engine identifiers (`Board3CoreConflict`), which is the
 * one place the game's own vocabulary was thrown away — the physical game hands you a deck of
 * setup cards. So the setups *are* the cards, and they are dealt the way cards are dealt:
 *
 *   1. shuffled face down, so which is which is not known;
 *   2. you pick one — it lifts and takes a gold edge, but stays face down;
 *   3. Start turns it over, and the screen holds there showing what you drew;
 *   4. Continue enters the game.
 *
 * The names are deliberately not shown until the reveal. Printing them under face-down cards
 * would make the shuffle decorative, since you would simply read the one you wanted.
 *
 * Nothing is selected to begin with and Start stays disabled until something is. That is not
 * just ceremony — `board(name)` is a required parameter the engine never defaults, mirroring
 * HRF's setup selector, which has no default case and throws when nothing is chosen
 * (docs/05 section 2). The screen now enforces the same thing the rules do.
 */

import { FATE, FATES, campaignOptions } from '@arcs/campaign'
import type { FateId } from '@arcs/campaign'
import { boardsFor, leaderPool, lorePool, maxLorePerPlayer } from '@arcs/engine'
import type { BotLevel, FactionId, NewGameOptions } from '@arcs/engine'
import { useState } from 'react'

import { giveFate, seatedFates } from '../fates.js'
import type { FatePicks } from '../fates.js'
import { SETUP_CARDS } from '../setups.js'
import { store } from '../store.js'
import { FateReader } from './FateReader.js'
import { ShareGame } from './ShareGame.js'
import { MultiplayerClient } from '../multiplayer/client.js'
import type { CreatedGame } from '../multiplayer/client.js'
import { MULTIPLAYER_URL, multiplayerEnabled } from '../multiplayer/config.js'
import { hashFor } from '../multiplayer/link.js'
import { colorOf } from '../theme.js'
import { asset } from '../assets.js'

/**
 * The levels the menu offers, in play order — every rung the engine has, since the ladder was cut
 * to the three that measure apart (docs/19 section 14). It was four, and `brutal` went when the
 * reply search it named became `hard`; `hard` has since passed from that search to the declarer
 * (section 23), and every rung has moved up one bot (section 25).
 *
 * The engine's mapping (`botForLevel`) remains the single source of what each name resolves to, so
 * this list is a presentation order and nothing more.
 */
const OFFERED_LEVELS: readonly BotLevel[] = ['easy', 'normal', 'hard']

const ALL_FACTIONS: FactionId[] = ['red', 'yellow', 'blue', 'white']

/*
 * The setup deck's own back, not the action deck's — they are different cards and the action back
 * was standing in. There is only one setup back: the physical cards are **double-sided with a
 * setup on each side** (a 2-player setup backs onto a 4-player one), so the player count varies on
 * the fronts and no per-count back exists to use.
 */
const CARD_BACK = asset('game-assets/setup/setup-back.webp')
/** `apps/web/public/game-assets` is a symlink to `assets/images`, so this is served as-is. */
const BANNER = asset('game-assets/arcsheader.jpg')

/** Fisher-Yates. The deck order is cosmetic, so it does not come from the game seed. */
function shuffled<T>(items: readonly T[]): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[out[i], out[j]] = [out[j]!, out[i]!]
  }
  return out
}

export function NewGame(): JSX.Element {
  /**
   * A created multiplayer game, waiting for its links to be shared.
   *
   * Held here rather than in the store because until someone takes a seat there is no game to play
   * locally — only a set of links. The store learns about it when `ShareGame` hands back a seat.
   */
  const [created, setCreated] = useState<CreatedGame | null>(null)
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState<string | null>(null)
  const [players, setPlayers] = useState(4)
  const [deck, setDeck] = useState<string[]>(() => shuffled(boardsFor(4).map((b) => b.name)))
  const [picked, setPicked] = useState<string | null>(null)
  /** Set by Start: the chosen card turns over and the screen waits before entering the game. */
  const [revealed, setRevealed] = useState(false)
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 1e9))
  const [hasBanner, setHasBanner] = useState(true)
  /**
   * The Blighted Reach campaign, in place of the base game (docs/23).
   *
   * A different game rather than a variant of this one, so it switches off everything below that
   * belongs to the base game: the setup deck (the campaign's map is rolled, not dealt), the
   * Leaders & Lore draft (the campaign has fates instead) and the bot seats (it has no bots yet).
   */
  const [campaign, setCampaign] = useState(false)
  /**
   * Campaign only: draw the Court deck's lore from the Leaders & Lore Pack's cards as well as the
   * base game's fourteen. The rulebook leaves it to the table ("You can add any lore cards you want
   * from expansion packs"), so it is off until asked for.
   */
  const [campaignLore, setCampaignLore] = useState(false)
  /**
   * Campaign, development builds only: the draw at an Intermission deals fates not built for the
   * next act, which are played inert, so Act II can be played before its fates are built (docs/24
   * decision 7). Players never see it.
   */
  const [dealUnbuilt, setDealUnbuilt] = useState(false)
  /**
   * Campaign only, and only in a development build: the first seat gains a Flagship when setup
   * ends, so one can be played before a fate that grants it is built (docs/25 section 6). Players
   * never see it.
   */
  const [devFlagship, setDevFlagship] = useState(false)
  /**
   * Campaign only: how the seats get their fates. As the rulebook has it, each player draws two
   * Fate cards and keeps one, in the game (p6). Or the table hands them out here: a fate for every
   * seat, each fate to one seat (docs/24 decision 2).
   */
  const [drawFates, setDrawFates] = useState(true)
  /**
   * Campaign only, when the fates are handed out: the fates the table picked. A seat it has not
   * picked for plays the first fate nobody holds (`seatedFates`), so every seat always has one.
   */
  const [fates, setFates] = useState<FatePicks>({})
  /** The fate being read from this screen, before any game exists. */
  const [readingFate, setReadingFate] = useState<FateId | null>(null)

  // --- Leaders and Lore ---
  const [leaders, setLeaders] = useState(false)
  const [expansion, setExpansion] = useState(false)
  const [lorePer, setLorePer] = useState(1)
  /** Seats played by a bot. Order follows seating, not click order — see `enterGame`. */
  const [bots, setBots] = useState<string[]>([])
  const [botLevel, setBotLevel] = useState<BotLevel>('normal')

  const byName = new Map(boardsFor(players).map((b) => [b.name, b]))
  /** Campaign, fates handed out: the seats playing and the fate each plays. */
  const fateSeats = ALL_FACTIONS.slice(0, players)
  const seated = seatedFates(fates, fateSeats)

  /*
   * A base-only deck holds 14 lore, which cannot cover every setting — 3 players at x5 needs 16,
   * 4 players needs 17 at x4. Rather than offer a combination that would run the deck dry when
   * it came to deal, the cap is derived from the pool actually selected (docs/14 section 4).
   */
  const loreCap = maxLorePerPlayer(players, lorePool(expansion).length)
  const lorePerPlayer = Math.min(lorePer, loreCap)

  function deal(n: number): void {
    setDeck(shuffled(boardsFor(n).map((b) => b.name)))
    setPicked(null)
    setRevealed(false)
  }

  function choosePlayers(n: number): void {
    setPlayers(n)
    deal(n) // a different count is a different deck
  }

  /** The campaign this screen has assembled. Fates of seats nobody is playing are left behind. */
  function campaignGame(): NewGameOptions {
    const seats = ALL_FACTIONS.slice(0, players)
    return campaignOptions({
      factions: seats,
      seed,
      expansionLore: campaignLore,
      randomInitiative: true,
      tableFirst: true,
      ...(drawFates ? { drawFates: true } : { fates: seatedFates(fates, seats) }),
      ...(import.meta.env.DEV && (dealUnbuilt || devFlagship)
        ? { dev: { ...(dealUnbuilt ? { dealUnbuiltFates: true } : {}), ...(devFlagship ? { flagships: [seats[0]!] } : {}) } }
        : {}),
    })
  }

  /** The options this screen has assembled, shared by the local and multiplayer paths. */
  function chosenOptions(): NewGameOptions | null {
    if (campaign) return campaignGame()
    if (picked === null) return null
    const seats = ALL_FACTIONS.slice(0, players)
    return {
      board: picked,
      factions: seats,
      seed,
      ...(leaders ? { leadersAndLore: { expansion, lorePerPlayer } } : {}),
      ...(bots.length > 0 ? { bots: seats.filter((f) => bots.includes(f)) } : {}),
      // Absent for 'normal', so a game without a chosen level is byte-identical to an old one.
      ...(bots.length > 0 && botLevel !== 'normal' ? { botLevel } : {}),
    }
  }

  /**
   * Create the game on the server and show its links.
   *
   * Bot seats are deliberately not sent: a bot in a joined game would never publish its moves and
   * every client would diverge silently (see `store.botsAvailable`). The option is dropped here
   * rather than disabled above, so choosing bots and then choosing multiplayer does something
   * predictable instead of quietly playing a different game than the one on screen.
   */
  async function createShared(): Promise<void> {
    const options = chosenOptions()
    if (options === null || MULTIPLAYER_URL === null) return
    const { bots: _dropped, ...withoutBots } = options
    setCreating(true)
    setCreateError(null)
    try {
      const client = new MultiplayerClient(MULTIPLAYER_URL)
      setCreated(await client.create(withoutBots, withoutBots.factions))
    } catch (e) {
      setCreateError((e as Error).message)
    } finally {
      setCreating(false)
    }
  }

  function enterGame(): void {
    if (campaign) {
      store.start(campaignGame())
      return
    }
    if (picked === null) return
    const seats = ALL_FACTIONS.slice(0, players)
    store.start({
      board: picked,
      factions: seats,
      seed,
      // Omitted entirely for a base game, so the option's absence is what turns it off.
      ...(leaders ? { leadersAndLore: { expansion, lorePerPlayer } } : {}),
      // Same: absent rather than empty, so a base game's options are unchanged by this existing.
      ...(bots.length > 0 ? { bots: seats.filter((f) => bots.includes(f)) } : {}),
      ...(bots.length > 0 && botLevel !== 'normal' ? { botLevel } : {}),
    })
  }

  const drawn = picked !== null ? SETUP_CARDS[picked] : undefined

  /*
   * Once a game exists on the server this screen is only in the way — the links are the thing that
   * matters, and losing them loses the seats.
   */
  if (created !== null) {
    return (
      <div className="newgame">
        {/* The banner stays: this is still the start screen, one step further in. */}
        {hasBanner ? (
          <div className="ng-banner">
            <img src={BANNER} alt="Arcs" onError={() => setHasBanner(false)} />
          </div>
        ) : (
          <h1 className="ng-wordmark">Arcs</h1>
        )}
        <ShareGame
          game={created}
          board={picked ?? ''}
          onEnter={(seatToken) => {
            /*
             * Put the creator's own link in the address bar before joining. `joinSession` stashes
             * the seat token under the game id, but a stash is only reachable if something still
             * knows the game id — and without this the creator is the one player whose URL never
             * carries it. They would be the only seat at the table that a reload cannot recover,
             * which is the exact failure `ShareGame` exists to prevent.
             *
             * Nothing listens for `hashchange`, so this does not re-enter the game; it is read on
             * the next load, by `main.tsx`.
             */
            window.location.hash = hashFor(created.gameId, seatToken)
            void store.joinSession(MULTIPLAYER_URL!, { gameId: created.gameId, seatToken })
          }}
        />
      </div>
    )
  }

  return (
    <div className="newgame">
      {hasBanner ? (
        <div className="ng-banner">
          <img src={BANNER} alt="Arcs" onError={() => setHasBanner(false)} />
        </div>
      ) : (
        <h1 className="ng-wordmark">Arcs</h1>
      )}

      <div className="ng-body">
        <div className="ng-field">
          <span className="ng-label">
            Game
            <em className="ng-hint">
              {campaign ? 'Act I: setup and three chapters, played by hand' : 'the base game'}
            </em>
          </span>
          <div className="seg ng-mode">
            <button
              className={campaign ? '' : 'on'}
              disabled={revealed}
              onClick={() => setCampaign(false)}
            >
              Base game
            </button>
            <button
              className={campaign ? 'on' : ''}
              disabled={revealed}
              onClick={() => setCampaign(true)}
            >
              Campaign (preview)
            </button>
          </div>
          {/*
            The setting, in this project's own words: the campaign booklet's introduction is the
            publisher's text and is not copied here. What the preview leaves out stays below it,
            since a player has no other way to learn there are no bots.
          */}
          {campaign ? (
            <em className="ng-mode-note ng-mode-lore">
              The Empire is failing. Blight spreads through the Reach, system by system, and no
              one can say what it is. Where the old order cracks, new causes find their voice,
              and each needs someone to carry it. You begin as a regent of a dying Empire. What
              you make of that is your fate.
            </em>
          ) : null}
          {campaign ? (
            <em className="ng-mode-note">
              Not in this preview yet: Acts II and III, and bots. Each player chooses a fate for Act
              II at the end of Act I, and the game stops there.
            </em>
          ) : null}
          {campaign ? (
            <div className="ng-boxes ng-campaign-lore">
              <label
                className={`ng-plaque${campaignLore ? ' on' : ''}`}
                title="One lore card a player is shuffled into the Court deck. With this on they are drawn from all 28 lore cards, not only the base game's 14."
              >
                <input
                  type="checkbox"
                  checked={campaignLore}
                  disabled={revealed}
                  onChange={(e) => setCampaignLore(e.target.checked)}
                />
                <span className="ng-plaque-text">Expansion lore in the Court</span>
                <em className="ng-plaque-sub">lore 15-28 as well as 1-14</em>
              </label>
              {import.meta.env.DEV ? (
                <label
                  className={`ng-plaque${dealUnbuilt ? ' on' : ''}`}
                  title="Development builds only. The draw at the end of Act I deals fates whose Act II is not built. They are played inert, with no setup and no objective, so Act II can be played."
                >
                  <input
                    type="checkbox"
                    checked={dealUnbuilt}
                    disabled={revealed}
                    onChange={(e) => setDealUnbuilt(e.target.checked)}
                  />
                  <span className="ng-plaque-text">Deal unbuilt fates</span>
                  <em className="ng-plaque-sub">development only: plays Act II inert</em>
                </label>
              ) : null}
              {import.meta.env.DEV ? (
                <label
                  className={`ng-plaque${devFlagship ? ' on' : ''}`}
                  title="Development builds only. The first seat gains a Flagship when setup ends, with a starport on its Slipstream Drive and a city on its Hull, before any fate that grants one is built."
                >
                  <input
                    type="checkbox"
                    checked={devFlagship}
                    disabled={revealed}
                    onChange={(e) => setDevFlagship(e.target.checked)}
                  />
                  <span className="ng-plaque-text">A Flagship for the first seat</span>
                  <em className="ng-plaque-sub">development only: gained when setup ends</em>
                </label>
              ) : null}
            </div>
          ) : null}
        </div>

        <div className="ng-field">
          <span className="ng-label">Players</span>
          <div className="seg">
            {[2, 3, 4].map((n) => (
              <button
                key={n}
                className={players === n ? 'on' : ''}
                disabled={revealed}
                onClick={() => choosePlayers(n)}
              >
                {n}
              </button>
            ))}
          </div>
        </div>

        {/*
          * Campaign: who plays which fate. Drawn in the game by default, as the rulebook has it.
          * Handed out here, it is a dropdown a seat, because the question is asked of each player
          * in turn. Each fate is offered in every dropdown, marked with the seat that holds it, so
          * it is plain that taking it for one seat takes it from another.
          */}
        {campaign ? (
          <div className="ng-field">
            <span className="ng-label">
              Fates
              <em className="ng-hint">a role for the act, with cards and an objective of its own</em>
            </span>
            <div className="seg">
              <button className={drawFates ? 'on' : ''} disabled={revealed} onClick={() => setDrawFates(true)}>
                Draw
              </button>
              <button className={drawFates ? '' : 'on'} disabled={revealed} onClick={() => setDrawFates(false)}>
                Choose
              </button>
            </div>
          </div>
        ) : null}
        {campaign && drawFates ? (
          <div className="ng-field">
            <em className="ng-bot-note">
              Each player draws two Fate cards and keeps one, in secret, when the game starts.{' '}
              {FATES.map((id) => (
                <button key={id} type="button" className="ng-fate-read" onClick={() => setReadingFate(id)}>
                  Read the {FATE[id].name}
                </button>
              ))}
            </em>
          </div>
        ) : null}
        {campaign && !drawFates ? (
          <div className="ng-field">
            <div className="ng-fates">
              {fateSeats.map((f) => {
                const mine = seated[f]!
                return (
                  <label key={f} className="ng-fate-row">
                    <span className="ng-fate-seat" style={{ color: colorOf(f) }}>
                      {f}
                    </span>
                    <select
                      className="ng-fate-select"
                      value={mine}
                      disabled={revealed}
                      style={{ borderColor: colorOf(f) }}
                      title={`${f} plays the ${FATE[mine].name}: ${FATE[mine].objective}`}
                      onChange={(e) => setFates((cur) => giveFate(seatedFates(cur, fateSeats), f, e.target.value as FateId))}
                    >
                      {FATES.map((id) => {
                        // A fate another seat holds is still offered: taking it here swaps the two.
                        const holder = fateSeats.find((s) => s !== f && seated[s] === id)
                        return (
                          <option key={id} value={id}>
                            {FATE[id].name}
                            {holder !== undefined ? ` (${holder} has it)` : ''}
                          </option>
                        )
                      })}
                    </select>
                  </label>
                )
              })}
            </div>
            <em className="ng-bot-note">
              Each fate goes to one player. Taking one another player has gives them yours.{' '}
              {FATES.map((id) => (
                <button key={id} type="button" className="ng-fate-read" onClick={() => setReadingFate(id)}>
                  Read the {FATE[id].name}
                </button>
              ))}
            </em>
          </div>
        ) : null}

        {campaign ? null : (
          <div className="ng-field">
            <span className="ng-label">
              Setup
              <em className="ng-hint">
                {revealed
                  ? `you drew ${drawn?.label ?? picked}`
                  : picked === null
                    ? 'shuffled — take a card'
                    : 'turn it over to begin'}
              </em>
            </span>
            <div className={`ng-cards${revealed ? ' revealed' : ''}`}>
              {deck.map((name) => (
                <SetupCard
                  key={name}
                  name={name}
                  clusters={byName.get(name)?.clusters ?? []}
                  picked={picked === name}
                  flipped={revealed && picked === name}
                  onSelect={() => !revealed && setPicked(name)}
                />
              ))}
            </div>
          </div>
        )}

        <div className="ng-field">
          <span className="ng-label">Seed</span>
          <div className="seed-row">
            <input
              type="number"
              value={seed}
              disabled={revealed}
              onChange={(e) => setSeed(Number(e.target.value))}
            />
            <button
              title="Reroll"
              disabled={revealed}
              onClick={() => setSeed(Math.floor(Math.random() * 1e9))}
            >
              ↺
            </button>
          </div>
        </div>

        {campaign ? null : (
          <div className="ng-field">
            <span className="ng-label">
              Variant
              <em className="ng-hint">
                {leaders
                  ? `${leaderPool(expansion).length} leaders · ${lorePool(expansion).length} lore`
                  : 'base game'}
              </em>
            </span>

            {/* The two boxes you would actually own, as the plaques printed on them. */}
            <div className="ng-boxes">
              <label className={`ng-plaque${leaders ? ' on' : ''}`}>
                <input
                  type="checkbox"
                  checked={leaders}
                  disabled={revealed}
                  onChange={(e) => setLeaders(e.target.checked)}
                />
                <span className="ng-plaque-text">Leaders &amp; Lore</span>
              </label>

              <label
                className={`ng-plaque${expansion && leaders ? ' on' : ''}${leaders ? '' : ' locked'}`}
                title={leaders ? undefined : 'Turn on Leaders & Lore first'}
              >
                <input
                  type="checkbox"
                  checked={expansion && leaders}
                  disabled={revealed || !leaders}
                  onChange={(e) => setExpansion(e.target.checked)}
                />
                <span className="ng-plaque-text">Leaders &amp; Lore Pack</span>
                <em className="ng-plaque-sub">leaders 9-16 · lore 15-28</em>
              </label>
            </div>

            {leaders ? (
              <div className="ng-sub">
                {/*
                 * No "fan-made lore" opt-in. It offered the two cards printed in neither box, and
                 * one of them (Catapult Overdrive, lore30) has no implementation — ticking the box
                 * could deal a card that silently did nothing. The engine still honours
                 * `unofficialLore` so old saves replay, but nothing sets it.
                 */}
                <div className="ng-lore-count">
                  <span className="ng-sub-label">Lore each</span>
                  <div className="seg">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        className={lorePerPlayer === n ? 'on' : ''}
                        /*
                          Capped to what the chosen deck can deal — a base-only pool cannot
                          supply 4 players x4. Disabled rather than hidden, so it is visible
                          that the expansion is what unlocks it.
                        */
                        disabled={revealed || n > loreCap}
                        title={n > loreCap ? 'Not enough lore cards in this deck' : undefined}
                        onClick={() => setLorePer(n)}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        )}

        {/*
         * Which seats a bot plays. Here rather than behind the variant toggle because a bot seat is
         * orthogonal to leaders and lore — you can want one in a base game — and because a setup
         * option you cannot see is a setup option nobody uses.
         */}
        {campaign ? null : (
          <div className="ng-bots">
            <span className="ng-sub-label">Bot seats</span>
            <div className="ng-bot-row">
              {ALL_FACTIONS.slice(0, players).map((f) => {
                const on = bots.includes(f)
                return (
                  <button
                    key={f}
                    type="button"
                    className={`ng-bot${on ? ' on' : ''}`}
                    disabled={revealed}
                    style={on ? { borderColor: colorOf(f), color: colorOf(f) } : undefined}
                    onClick={() => setBots((cur) => (on ? cur.filter((x) => x !== f) : [...cur, f]))}
                  >
                    {f}
                  </button>
                )
              })}
            </div>
            <em className="ng-bot-note">
              {bots.length === 0
                ? 'all seats played by hand'
                : bots.length === players
                  ? 'every seat is a bot — watch it play'
                  : `${players - bots.length} played by hand`}
            </em>
            {/*
              * How strongly the bots play. Only drawn once a bot seat exists — a strength for nobody
              * is noise — and the level names come from the engine's own ladder, so this list cannot
              * drift from what `botForLevel` actually resolves.
              */}
            {bots.length > 0 ? (
              <div className="ng-bot-level">
                <span className="ng-sub-label">Strength</span>
                <div className="ng-bot-row">
                  {OFFERED_LEVELS.map((l) => (
                    <button
                      key={l}
                      type="button"
                      /*
                       * The level name is also its style hook, so the ramp in the stylesheet is keyed
                       * by the same string the engine resolves — a level added to `BOT_LEVELS` and
                       * offered here shows up uncolored rather than mis-colored, which is the
                       * failure that names itself.
                       */
                      className={`ng-bot ng-level ${l}${botLevel === l ? ' on' : ''}`}
                      aria-pressed={botLevel === l}
                      disabled={revealed}
                      onClick={() => setBotLevel(l)}
                    >
                      {l}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        )}

        {campaign ? (
          // No card to turn over: the campaign's map is rolled when the game starts.
          <button className="primary ng-start" onClick={enterGame}>
            Start campaign
          </button>
        ) : revealed ? (
          <div className="ng-go">
            <button className="primary ng-start" onClick={enterGame}>
              Continue
            </button>
            {/* Drawing blind should not be able to trap you in a setup you did not want. */}
            <button className="ng-redeal" onClick={() => deal(players)}>
              Shuffle and deal again
            </button>
          </div>
        ) : (
          <button
            className="primary ng-start"
            onClick={() => setRevealed(true)}
            disabled={picked === null}
          >
            {picked === null ? 'Take a card' : 'Start game'}
          </button>
        )}

        {/* Absent entirely when the build has no server configured — see `multiplayer/config.ts`. */}
        {multiplayerEnabled() ? (
          <div className="ng-online">
            <button
              className="ghost ng-online-go"
              onClick={() => void createShared()}
              disabled={(!campaign && picked === null) || creating}
            >
              {creating ? 'Creating…' : 'Play online with friends'}
            </button>
            <em>one link each</em>
            {createError !== null ? <span className="ng-online-error">{createError}</span> : null}
          </div>
        ) : null}
      </div>
      {readingFate !== null ? <FateReader fate={readingFate} onClose={() => setReadingFate(null)} /> : null}
    </div>
  )
}

/**
 * One setup, as its card: a plain two-sided CSS flip with the faces hidden from behind, so only
 * one is ever readable. `picked` lifts it and gives it a gold edge while still face down;
 * `flipped` is what actually turns it over, and only Start sets that.
 *
 * The name is rendered only once the card is face up — while it is face down, naming it would
 * defeat the shuffle.
 */
function SetupCard({
  name,
  clusters,
  picked,
  flipped,
  onSelect,
}: {
  name: string
  clusters: readonly number[]
  picked: boolean
  flipped: boolean
  onSelect: () => void
}): JSX.Element {
  const card = SETUP_CARDS[name]
  return (
    <div className={`ng-card-slot${picked ? ' chosen' : ''}`}>
      <button
        className={`setup-card${picked ? ' picked' : ''}${flipped ? ' flipped' : ''}`}
        onClick={onSelect}
        aria-pressed={picked}
        aria-label={flipped ? (card?.label ?? name) : 'Face-down setup card'}
      >
        <span className="sc-inner">
          <span className="sc-face sc-back">
            <img src={CARD_BACK} alt="" />
          </span>
          <span className="sc-face sc-front">
            {card !== undefined ? (
              <img src={card.art} alt={card.label} />
            ) : (
              // A board with no card art still needs to be drawable.
              <span className="sc-plain">
                <strong>{name}</strong>
                <em>clusters {clusters.join(', ')}</em>
              </span>
            )}
          </span>
        </span>
      </button>
      <div className="ng-card-name">{flipped ? (card?.label ?? name) : ' '}</div>
      {flipped && card?.note !== undefined ? (
        <div className="ng-card-note">{card.note}</div>
      ) : null}
    </div>
  )
}
