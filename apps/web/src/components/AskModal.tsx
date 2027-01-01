/**
 * The focused dialog for the short, self-contained matrices no other surface can carry
 * (Phase 4): resource-tile picks and card-with-recipient picks.
 *
 *   - **Tiles** — Outrage Spreads (which resource everyone provokes), Press Gang (which
 *     resource per returned captive, looping), Mythic's reshaping (which held token remakes
 *     the planet), and in a campaign the Merchant League's gain (which resource goes on it). The choice is a token, so the tokens are the buttons, exactly as the
 *     Prelude draws them. And a Liaison's gain: the one resource, or none. And People's Hero: which
 *     Outrage to clear, with every Outrage the player has drawn and why one of them is closed. And
 *     the Redeemer's scrap: a Relic at a time, by where it is.
 *   - **Cards** — Guild Struggle's steal (whose card to take) and Generous' gift (which card,
 *     to which poorest rival): the card art with the act on it, the shelf's shape. In a campaign,
 *     the Advocate's Guild Overseers' search (which card, from which pile) and Guild Struggle's
 *     Crisis (which card goes to the player on the left). And the Advocate's Demand: every Guild
 *     card the rivals have, with why one of them is closed, and then the card demanded, with its
 *     holder's two answers beside it.
 *   - **Trade** — Elder Broker's take/give swap, one row per combination with the tokens drawn.
 *   - **Gifts**: in a campaign, The Arbiter's: a row for each thing its holder may give before the
 *     ambitions are scored, how many they have, and a button for each rival with room for it.
 *   - **Conspiracies**: in a campaign, the Conspirator's choice of a token, by the color it names, and
 *     a Rival's guess, a row for each token with a button for each color (`Conspiracy.tsx`).
 *   - **The Warden's**: in a campaign, the Court token a card just influenced is given, by whom it
 *     would keep the card for, and the Vassal whose ship Warden's Levy takes (`FeudalCourts.tsx`).
 *   - **Doctrine**: in a campaign, the Set Doctrine edict, or Set Lay Doctrine: the two sides of
 *     the Doctrine card, each with its answer, leave it or turn it over, and the ambitions with its
 *     Ideal.
 *
 *   - **Fates** — in a campaign's setup, which of two drawn Fate cards to keep: the two Fate cards
 *     side by side, one or the other, each with its choice. A card opens the whole fate to read.
 *
 * The partition is total, shelfParts-style: family items get their layout, escapes become the
 * way out, and anything else the engine adds to one of these asks renders as a labelled button
 * rather than vanishing. Draggable like every console dialog.
 */

import {
  FATE,
  MONOPOLIES,
  SET_LAY_DOCTRINE,
  demandCards,
  edictInForce,
  faithInForce,
  fateInfo,
  giveable,
  heroOutrages,
  resourcesHeld,
  tiedForFirst,
} from '@arcs/campaign'
import type { Act, FateId, Policy } from '@arcs/campaign'
import { FACTION_IDS, Location, colorWord, contentsOf, courtCard, parseFigureId, parseResourceToken, pieceName, withArticle } from '@arcs/engine'
import type { Action, ColorId, Continue, FactionId, FaithfulSide, GameState, Piece, Resource } from '@arcs/engine'
import { Fragment, useState } from 'react'

import { asset } from '../assets.js'
import { TITLE_ART, doctrineArt, empireArt, fateArt, fateCardArt, policyArt } from '../campaign-art.js'
import { courtArt } from '../court-slot.js'
import { tokenArt } from '../golems.js'
import { useModalDrag } from '../modal-drag.js'
import { named, playerName } from '../names.js'
import { store } from '../store.js'
import { ESCAPES, owns } from '../surfaces.js'
import { colorOf, figureArt, textOn } from '../theme.js'
import { ConspiracyGuess, ConspiracyPick } from './Conspiracy.js'
import { CourtTokenPick, LevyPick } from './FeudalCourts.js'
import { FateReader } from './FateReader.js'

const TILE_TYPES = [
  'vox/outrage',
  'action/pressgang',
  'leaders/mythic-place',
  'turn/interest-steal',
  'campaign/league-gain',
  'campaign/golem-harvest',
  'campaign/reap-gain',
  'campaign/liaison-take',
  'campaign/hero-clear',
  'campaign/redeemer-scrap',
  'campaign/extort',
  'campaign/end-ceasefire',
  'campaign/provided',
  'campaign/sponsored-take',
  'campaign/call-suit',
  'campaign/hoard-spend',
]
const CARD_TYPES = [
  'vox/steal-guild',
  'leaders/generous-give',
  'campaign/overseers-take',
  'campaign/struggle-give',
  'campaign/conspirator-card',
  'campaign/guildmasters-steal',
  'campaign/withdraw-bury',
  'campaign/consume-lore',
  'campaign/sate-guild',
  'campaign/call-discard',
]
/** Campaign: a Golem to choose, drawn as its token. */
const GOLEM_TYPES = ['campaign/silence-golem', 'campaign/worship-take']
/**
 * Campaign: the three Govern the Imperial Reach cards. The one to enforce is the Policy. Under the
 * Imperial Quorum the Policy is the one to leave, and its card alone is the Imperial Action to take.
 * And the three Govern with Authority cards that replace them, one of which goes on top.
 */
const POLICY_TYPES = [
  'campaign/policy-enforce',
  'campaign/policy-leave',
  'campaign/policy-switch',
  'campaign/imperial-action',
  'campaign/authority',
]

/** What the button under a Policy's card says, by what choosing it does. */
const POLICY_ACT: Readonly<Record<string, string>> = {
  'campaign/policy-enforce': 'Enforce this Policy',
  'campaign/policy-leave': 'Leave this Policy',
  'campaign/policy-switch': 'Change to this',
  'campaign/imperial-action': 'Take its Imperial Action',
  'campaign/authority': 'Put this on top',
}

/** The ways out of a dialog that are its own: "Skip", "Steal nothing", "Done". */
const WAYS_DONE = ['vox/done', 'campaign/redeemer-scrapped', 'campaign/arbiter-done', 'campaign/conspirator-draw', 'campaign/foil-pass', 'campaign/court-token-none', 'campaign/grand-decline', 'campaign/sponsor-pass']

const TITLES: Record<string, string> = {
  'vox/outrage': 'Outrage Spreads',
  'action/pressgang': 'Press Gang',
  'leaders/mythic-place': 'Mythic',
  'vox/steal-guild': 'Guild Struggle',
  'leaders/generous-give': 'Generous',
  'action/trade': 'Trade',
  'campaign/policy-enforce': 'Govern the Imperial Reach',
  // The same question when Oath of Peace leaves the War Policy no Enforce, a change its first answer.
  'campaign/policy-switch': 'Govern the Imperial Reach',
  'campaign/policy-leave': 'Imperial Quorum',
  'campaign/imperial-action': 'Imperial Quorum',
  'campaign/authority': 'Govern with Authority',
  'campaign/collect': 'The Imperial Demand',
  'campaign/expel': 'The Imperial Demand',
  'campaign/arm': 'Distribute Arms',
  'campaign/provided': 'Distribute Arms',
  'campaign/sponsored-take': 'Imperial Sponsor',
  'campaign/foundry': 'Use Imperial Foundries',
  'campaign/leave-empire': 'Leave the Empire',
  'campaign/first-regent': 'The First Regent',
  'campaign/council-crises': 'The Imperial Council',
  'campaign/council-steal': 'The Imperial Council',
  'campaign/fiasco-discard': 'Diplomatic Fiasco',
  'campaign/intrigue-place': 'Council Intrigue',
  'campaign/league-gain': 'Merchant League',
  'campaign/hero-clear': "People's Hero",
  'campaign/advocate-name': "Advocate's Demand",
  'campaign/advocate-give': "Advocate's Demand",
  'campaign/advocate-keep': "Advocate's Demand",
  'campaign/doctrine': 'Set Doctrine',
  'campaign/golem-harvest': 'Harvester Golem',
  'campaign/reap-gain': 'Blight Reapers',
  'campaign/golem-place': 'Golems',
  'campaign/consume-lore': 'Consume Dangerous Lore',
  'campaign/silence-golem': 'Silence the Golems',
  'campaign/sate-guild': 'Golems Sate Their Appetite',
  'campaign/worship-take': 'Golem Worship',
  'campaign/stone-end': 'Stone-Speakers',
  'campaign/stone-take': 'Stone-Speakers',
  'campaign/spy-give': 'Informants',
  'campaign/spy-return': 'Informants',
  'campaign/manipulate': 'Mind Managers',
  'campaign/manipulate-take': 'Mind Managers',
  'campaign/manipulate-give': 'Mind Managers',
  'campaign/pirate-stash': 'Pirate Hoard',
  'campaign/hoard-spend': 'Pirate Hoard',
  'campaign/hoard-place': 'Pirate Hoard',
  'campaign/hoard-return': 'Pirate Hoard',
  'campaign/haven-declare': 'The Haven',
  'campaign/arsenal': 'Arsenal Keepers',
  'campaign/vault': 'Green Vault',
  'campaign/overseers-take': 'Guild Overseers',
  'campaign/struggle-give': 'Guild Struggle',
  'campaign/guildmasters-steal': 'Guildmasters',
  'campaign/withdraw-bury': 'Guilds Withdraw',
  'campaign/call-discard': 'Call to Pilgrimage',
  'campaign/call-suit': 'Call to Pilgrimage',
  'campaign/tax-collectors': 'Tax Collectors',
  'campaign/defectors-replace': 'Imperial Defectors',
  'campaign/defectors-dispose': 'Imperial Defectors',
  'campaign/chaos-join': 'Command Chaos',
  'campaign/redeemer-cartel-first': 'After scoring',
  'campaign/redeemer-scrap': 'Shatter the Relics',
  'campaign/scrap-monopoly': 'After scoring',
  'campaign/extort': 'Extortion',
  'campaign/rebuke-gain': 'Rebuke of the Empaths',
  'campaign/end-ceasefire': 'Ceasefire',
  'campaign/arbiter-give': 'The Arbiter',
  'campaign/conspiracy-place': 'Conspiracies',
  'campaign/conspirator-card': 'Conspiracies',
  'campaign/foil-guess': 'Foiling Conspiracies',
  'campaign/court-token': 'Feudal Courts',
  'campaign/levy': "Warden's Levy",
}

/**
 * The card an ask is for, where it titles the ask: the Interest that steals, the Liaison a gain is
 * for, and the card whose agents move, Council Intrigue or the Steward's Empire Falls.
 */
const cardTitle = (a: Action): string | undefined =>
  a.type === 'turn/interest-steal' || a.type === 'campaign/liaison-take' || (a.type === 'campaign/intrigue-place' && a['card'] !== undefined)
    ? courtCard(String(a['card'])).name
    : undefined

/** The resource a tile option turns on. */
function tileResource(a: Action): string {
  const r = a['resource']
  if (typeof r === 'string') return r
  const token = a['token']
  return typeof token === 'string' ? parseResourceToken(token).resource : 'Material'
}

/** A Captive to return, by its owner's name: `Blue ship`, `Imperial ship`. */
function captiveOf(id: string): string {
  const { color, piece } = parseFigureId(id)
  return `${(FACTION_IDS as readonly string[]).includes(color) ? playerName(color) : colorWord(color)} ${piece.toLowerCase()}`
}

/** A player's name on their color. */
function Who({ faction }: { faction: string }): JSX.Element {
  return (
    <span className="am-who" style={{ background: colorOf(faction), color: textOn(faction) }}>
      {playerName(faction)}
    </span>
  )
}

/**
 * A Golem to choose, as the token the table sees: an Awake one by its face, a Sleeping one by the
 * back that says only that it sleeps. Where it is, or whose, is in its words.
 */
export function GolemPicks({ state, picks }: { state: GameState; picks: readonly Action[] }): JSX.Element {
  return (
    <div className="am-tiles">
      {picks.map((a) => {
        const { src, ring } = tokenArt(state, String(a['golem']))
        const label = named(String(a['label']))
        return (
          <button key={label} type="button" className="am-tile am-golem" title={label} onClick={() => store.apply(a)}>
            <img className={ring} src={src} alt="" />
            <span>{label}</span>
          </button>
        )
      })}
    </div>
  )
}

/**
 * The Magnate's Monopolies after a scoring, one of which goes: each card, with every resource of
 * its type they would scrap with it, by where it is.
 */
export function MonopolyPicks({ state, magnate, picks }: { state: GameState; magnate: FactionId; picks: readonly Action[] }): JSX.Element {
  return (
    <div className="am-cards">
      {picks.map((a) => {
        const resource = a['resource'] as Resource
        const { id, name } = MONOPOLIES.find((m) => m.resource === resource)!
        const held = new Map<string, number>()
        for (const { place, tokens } of resourcesHeld(state, magnate, resource)) {
          held.set(place, (held.get(place) ?? 0) + tokens.length)
        }
        const all = [...held.values()].reduce((sum, n) => sum + n, 0)
        return (
          <div key={id} className="am-card-slot">
            <img src={fateCardArt(id)!} alt={name} />
            <button type="button" className="am-act" title={named(String(a['label'] ?? ''))} onClick={() => store.apply(a)}>
              Scrap it
            </button>
            <span className="am-closed">
              {all === 0
                ? `You have no ${resource}`
                : `And ${all} ${resource}: ${[...held].map(([place, n]) => `${n} from ${place.replace('their', 'your')}`).join(', ')}`}
            </span>
          </div>
        )
      })}
    </div>
  )
}

/**
 * The Advocate's Demand: every Guild card the rivals have, a row to a rival, each with its button or
 * with why it cannot be demanded. One whose holder would have a single answer says which, as the
 * Advocate may want the card and not the Favor.
 */
export function DemandCards({ state, advocate, names }: { state: GameState; advocate: FactionId; names: readonly Action[] }): JSX.Element {
  const cards = demandCards(state, advocate)
  const rivals = [...new Set(cards.map((c) => c.rival))]
  return (
    <div className="am-demand">
      {rivals.map((rival) => (
        <section key={rival}>
          <Who faction={rival} />
          <div className="am-cards">
            {cards
              .filter((c) => c.rival === rival)
              .map(({ card, closed, only }) => {
                const demand = names.find((a) => a['card'] === card)
                return (
                  <div key={card} className={`am-card-slot${demand === undefined ? ' closed' : ''}`}>
                    <img src={courtArt(card, state)} alt={courtCard(card).name} />
                    {demand === undefined ? (
                      <span className="am-closed">{named(closed ?? '')}</span>
                    ) : (
                      <>
                        <button
                          type="button"
                          className="am-act"
                          title={String(demand['label'] ?? '')}
                          onClick={() => store.apply(demand)}
                        >
                          Demand
                        </button>
                        {only === undefined ? null : (
                          <span className="am-closed">{only === 'keep' ? 'Can only give you a Favor' : 'Must give you the card'}</span>
                        )}
                      </>
                    )}
                  </div>
                )
              })}
          </div>
        </section>
      ))}
    </div>
  )
}

/** The card demanded, and its holder's two answers. */
export function DemandAnswer({ state, answers }: { state: GameState; answers: readonly Action[] }): JSX.Element {
  const card = String(answers[0]!['card'])
  return (
    <div className="am-answer">
      <img src={courtArt(card, state)} alt={courtCard(card).name} />
      <div>
        {answers.map((a) => (
          <button key={a.type} type="button" className="am-act" onClick={() => store.apply(a)}>
            {String(a['label'] ?? a.type)}
          </button>
        ))}
      </div>
    </div>
  )
}

/**
 * The Arbiter's gifts: a row for each thing to give, with its art, how many there are, and a button
 * for each rival who may have it. A rival with no room for a resource has no button. A piece Loyal
 * to the rival goes back to their supply and not to their Trophies or Captives, so its button says
 * so. Under them, the ambitions players are tied for first in as the table stands.
 */
export function ArbiterGifts({ state, gifts }: { state: GameState; gifts: readonly Action[] }): JSX.Element {
  const rows = new Map<string, Action[]>()
  for (const a of gifts) {
    const key = `${String(a['what'])}:${String(a['item'])}`
    rows.set(key, [...(rows.get(key) ?? []), a])
  }
  const tied = tiedForFirst(state)
  return (
    <div className="am-gifts">
      {[...rows].map(([key, actions]) => {
        const { art, name, n } = giftOf(state, actions[0]!)
        return (
          <div key={key} className="am-gift">
            <img src={art} alt="" />
            <span className="am-gift-name">
              {name}
              <em>{`×${n}`}</em>
            </span>
            <span className="am-gift-to">
              {actions.map((a) => {
                const to = String(a['to'])
                const home = a['what'] !== 'resource' && String(a['item']).startsWith(`${to}/`)
                return (
                  <button key={to} type="button" className="am-act" title={named(String(a['label']))} onClick={() => store.apply(a)}>
                    {home ? 'Return to' : 'Give'} <Who faction={to} />
                  </button>
                )
              })}
            </span>
          </div>
        )
      })}
      <p className="da-note">
        {tied.length === 0 ? 'As things stand, no scored ambition has players tied for first.' : `As things stand, tied for first: ${tied.join(', ')}.`}
      </p>
    </div>
  )
}

/**
 * One of the things The Arbiter's holder may give: its art, its name, and how many of it they have.
 */
function giftOf(state: GameState, a: Action): { art: string | undefined; name: string; n: number } {
  const item = String(a['item'])
  const holder = String(a['faction'])
  if (a['what'] === 'resource') {
    const n = giveable(state, holder as FactionId).filter((id) => parseResourceToken(id).resource === item).length
    return { art: asset(`game-assets/icon/${item.toLowerCase()}.webp`), name: item, n }
  }
  const [color, piece] = item.split('/') as [ColorId, Piece]
  const pile = a['what'] === 'trophy' ? Location.trophies : Location.captives
  const n = contentsOf(state.figures, pile(holder as FactionId)).filter((id) => {
    const f = parseFigureId(id)
    return f.color === color && f.piece === piece
  }).length
  const name = named(`${pieceName(color, piece)} ${a['what'] === 'trophy' ? 'Trophy' : 'Captive'}`)
  return { art: figureArt(color, piece.toLowerCase()) ?? undefined, name: name.charAt(0).toUpperCase() + name.slice(1), n }
}

/**
 * Set Doctrine, or Set Lay Doctrine: the Doctrine card's two sides, each with its answer under it
 * and the ambitions with its Ideal, which are the ones a side leaves open and the track behind the
 * dialog hides.
 */
export function DoctrineSides({ state, sides }: { state: GameState; sides: readonly Action[] }): JSX.Element {
  const ideals = faithInForce(state)?.ideals ?? {}
  return (
    <div className="am-fates">
      {sides.map((a, i) => {
        const side = a['side'] as FaithfulSide
        const placed = state.ambitions.filter((ambition) => ideals[ambition] === side)
        return (
          <Fragment key={side}>
            {i > 0 ? <span className="am-or">or</span> : null}
            <div className="am-card-slot am-fate">
              <img src={doctrineArt(side)} alt={`Doctrine of ${side}`} />
              <button type="button" className="am-act" onClick={() => store.apply(a)}>
                {String(a['label'] ?? side)}
              </button>
              <span className="am-closed">
                Ideals of {side}: {placed.length === 0 ? 'none' : placed.join(', ')}
              </span>
            </div>
          </Fragment>
        )
      })}
    </div>
  )
}

export function AskModal({ state, cont }: { state: GameState; cont: Continue }): JSX.Element | null {
  const drag = useModalDrag()
  /** A drawn fate being read in full before it is kept. */
  const [reading, setReading] = useState<FateId | null>(null)
  if (cont.kind !== 'ask' || !owns('modal', cont)) return null

  /*
   * Campaign: leaving the Empire is turning the title card over, so the card's two sides are the
   * choice. Staying is the side showing, and is drawn beside leaving and not in the footer.
   */
  const leave = cont.actions.find((a) => a.type === 'campaign/leave-empire')
  const stay = leave === undefined ? undefined : cont.actions.find((a) => a.type === 'action/skip')
  // Command Chaos turns it the other way: an Outlaw may become a Regent, or stay as they are.
  const join = cont.actions.find((a) => a.type === 'campaign/chaos-join')
  const decline = join === undefined ? undefined : cont.actions.find((a) => a.type === 'vox/done')
  const titles = [
    ...(stay === undefined ? [] : [{ action: stay, art: TITLE_ART.regent }]),
    ...(leave === undefined ? [] : [{ action: leave, art: TITLE_ART.outlaw }]),
    ...(decline === undefined ? [] : [{ action: decline, art: TITLE_ART.outlaw }]),
    ...(join === undefined ? [] : [{ action: join, art: TITLE_ART.regent }]),
  ]

  // `vox/done` is the vox cards' own way out ("Skip", "Steal nothing"); it belongs in the footer.
  // So do the Redeemer's "Done", The Arbiter's "Done giving", the Conspirator's "Draw from the Court
  // deck", a Rival's "Guess nothing", "Place no Court token" and the Caretaker's "Scrap no Golem".
  const escapes = cont.actions.filter(
    (a) =>
      (ESCAPES.includes(a.type) || WAYS_DONE.includes(a.type)) &&
      a !== stay &&
      a !== decline,
  )
  // Giving a Regent nothing, under Govern with Authority, is no tile.
  const tiles = cont.actions.filter((a) => TILE_TYPES.includes(a.type) && !(a.type === 'campaign/provided' && a['resource'] === undefined))
  const captives = new Map<string, Action[]>()
  for (const a of tiles) {
    if (typeof a['captive'] === 'string') captives.set(a['captive'], [...(captives.get(a['captive']) ?? []), a])
  }
  const cards = cont.actions.filter((a) => CARD_TYPES.includes(a.type))
  const golems = cont.actions.filter((a) => GOLEM_TYPES.includes(a.type))
  // People's Hero shows every Outrage the player has: these are the ones it cannot clear now.
  const hero = tiles.some((a) => a.type === 'campaign/hero-clear')
  const closed = hero ? heroOutrages(state, cont.faction).filter((o) => !o.open) : []
  const demands = cont.actions.filter((a) => a.type === 'campaign/advocate-name')
  const answers = cont.actions.filter((a) => a.type === 'campaign/advocate-give' || a.type === 'campaign/advocate-keep')
  const doctrines = cont.actions.filter((a) => a.type === 'campaign/doctrine')
  const gifts = cont.actions.filter((a) => a.type === 'campaign/arbiter-give')
  const conspiracies = cont.actions.filter((a) => a.type === 'campaign/conspiracy-place')
  const guesses = cont.actions.filter((a) => a.type === 'campaign/foil-guess')
  const courts = cont.actions.filter((a) => a.type === 'campaign/court-token')
  const levies = cont.actions.filter((a) => a.type === 'campaign/levy')
  const monopolies = cont.actions.filter((a) => a.type === 'campaign/scrap-monopoly')
  const trades = cont.actions.filter((a) => a.type === 'action/trade')
  const policies = cont.actions.filter((a) => POLICY_TYPES.includes(a.type))
  // The fate kept at setup, and the fate for the next act chosen at an Intermission: both drawn as the cards.
  const fates = cont.actions.filter((a) => a.type === 'campaign/keep-fate' || a.type === 'campaign/choose-fate')
  // The act a fate shown here is read for: the next act's at an Intermission.
  const readFor = (fates.some((a) => a.type === 'campaign/choose-fate') ? state.act + 1 : 1) as Act
  // The total partition's remainder: whatever else the engine offered, drawn rather than lost.
  const others = cont.actions.filter(
    (a) =>
      !escapes.includes(a) &&
      !tiles.includes(a) &&
      !cards.includes(a) &&
      !golems.includes(a) &&
      !demands.includes(a) &&
      !answers.includes(a) &&
      !doctrines.includes(a) &&
      !gifts.includes(a) &&
      !conspiracies.includes(a) &&
      !guesses.includes(a) &&
      !courts.includes(a) &&
      !levies.includes(a) &&
      !monopolies.includes(a) &&
      !trades.includes(a) &&
      !policies.includes(a) &&
      !fates.includes(a) &&
      a !== leave &&
      a !== stay &&
      a !== join &&
      a !== decline,
  )

  // An ask with none of the drawn families is titled by its first plain option.
  const first = tiles[0] ?? cards[0] ?? golems[0] ?? demands[0] ?? answers[0] ?? doctrines[0] ?? gifts[0] ?? conspiracies[0] ?? guesses[0] ?? courts[0] ?? levies[0] ?? monopolies[0] ?? trades[0] ?? policies[0] ?? fates[0] ?? leave ?? join ?? others[0]
  const lay = doctrines.length > 0 && edictInForce(state, SET_LAY_DOCTRINE)
  // The First Regent's own resource for the Trust is offered as the Demand's are.
  const adding = cont.actions.some((a) => a.type === 'campaign/sponsor-pass')
  const title =
    first === undefined
      ? 'Choose'
      : adding
        ? 'Imperial Sponsor'
        : lay
          ? 'Set Lay Doctrine'
          : (cardTitle(first) ?? TITLES[first.type] ?? 'Choose')
  // What to give depends on what everyone has, so the board is in view behind The Arbiter's gifts.
  // So it is behind what the Conspirator foretells, and a guess at it.
  const giving = gifts.length > 0
  const plotting = conspiracies.length > 0 || guesses.length > 0 || cards.some((a) => a.type === 'campaign/conspirator-card')
  // And whose Fief a card is kept for, or who has a ship in supply, is read off the board too. So
  // is what the Pirate's Hoard may buy, and who is in their Haven.
  const pirates = cont.actions.some((a) => a.type === 'campaign/hoard-return' || a.type === 'campaign/haven-declare')
  const aside = giving || plotting || pirates || courts.length > 0 || levies.length > 0
  const prompt = aside
    ? cont.prompt?.replace(/^(?:The Arbiter|Conspiracies|Foiling Conspiracies|Feudal Courts|Levy|Pirate Hoard): /, '')
    : cont.prompt

  return (
    <div className={`da-backdrop${drag.dragged || aside ? ' aside' : ''}`}>
      <div ref={drag.ref} className="da-modal ask-modal" style={drag.style}>
        <div className="da-head" {...drag.handle}>
          {/* The fate choice's prompt says it all ("red — Choose your fate"), so it has no title. */}
          {fates.length > 0 ? null : <span className="da-title">{title}</span>}
          <span className="da-prompt">
            <span style={{ color: colorOf(cont.faction) }}>{playerName(cont.faction)}</span>
            {prompt !== undefined ? ` — ${prompt}` : null}
          </span>
        </div>

        {/* Press Gang, where the player picks the Captive too: a row of resources for each kind. */}
        {[...captives].map(([captive, forIt]) => (
          <section key={captive} className="am-captive">
            <span>Return {withArticle(captiveOf(captive))}</span>
            <div className="am-tiles">
              {forIt.map((a) => (
                <button key={tileResource(a)} type="button" className="am-tile" title={named(String(a['label']))} onClick={() => store.apply(a)}>
                  <img src={asset(`game-assets/icon/${tileResource(a).toLowerCase()}.webp`)} alt="" />
                  <span>Gain {tileResource(a)}</span>
                </button>
              ))}
            </div>
          </section>
        ))}

        {tiles.length > 0 && captives.size === 0 ? (
          <div className="am-tiles">
            {tiles.map((a, i) => {
              const r = tileResource(a)
              return (
                <button
                  key={i}
                  type="button"
                  className="am-tile"
                  title={String(a['label'] ?? r)}
                  onClick={() => store.apply(a)}
                >
                  <img src={asset(`game-assets/icon/${r.toLowerCase()}${hero ? '-outrage' : ''}.webp`)} alt={r} />
                  <span>{String(a['label'] ?? r)}</span>
                </button>
              )
            })}
            {closed.map(({ resource, mine, most }) => (
              <button key={resource} type="button" className="am-tile" disabled>
                <img src={asset(`game-assets/icon/${resource.toLowerCase()}-outrage.webp`)} alt={resource} />
                <span>
                  {mine === 0
                    ? `You have no ${resource} Guild card`
                    : `You have ${mine} ${resource} Guild card${mine === 1 ? '' : 's'}, and a rival has ${most}`}
                </span>
              </button>
            ))}
          </div>
        ) : null}

        {policies.length > 0 ? (
          <div className="am-cards">
            {policies.map((a, i) => {
              // Every answer but a change is about the Policy in force.
              const current = a.type !== 'campaign/policy-switch' && a.type !== 'campaign/authority'
              const policy = (current ? a['policy'] : a['to']) as Policy
              return (
                <div key={i} className={`am-card-slot am-policy${current ? ' current' : ''}`}>
                  <img
                    src={policyArt(state, policy)}
                    alt={String(a['label'] ?? policy)}
                    onError={(e) => {
                      ;(e.target as HTMLImageElement).style.display = 'none'
                    }}
                  />
                  <button
                    type="button"
                    className="am-act"
                    title={String(a['label'] ?? '')}
                    onClick={() => store.apply(a)}
                  >
                    {POLICY_ACT[a.type]}
                  </button>
                </div>
              )
            })}
          </div>
        ) : null}

        {fates.length > 0 ? (
          <div className="am-fates">
            {fates.map((a, i) => {
              const fate = a['fate'] as FateId
              const { name } = FATE[fate]
              const { objective } = fateInfo(fate, readFor)
              return (
                <Fragment key={i}>
                  {i > 0 ? <span className="am-or">or</span> : null}
                  <div className="am-card-slot am-fate">
                    <button
                      type="button"
                      className="am-fate-card"
                      title={`Read the ${name}`}
                      onClick={() => setReading(fate)}
                    >
                      <img
                        src={fateArt(fate).card}
                        alt={objective === undefined ? `The ${name}` : `The ${name}: ${objective}`}
                      />
                    </button>
                    <button type="button" className="am-act" onClick={() => store.apply(a)}>
                      {String(a['label'] ?? `Choose the ${name}`)}
                    </button>
                  </div>
                </Fragment>
              )
            })}
          </div>
        ) : null}

        {titles.length > 0 ? (
          <div className="am-cards">
            {titles.map(({ action, art }) => (
              <div key={art} className={`am-card-slot am-title${action === stay || action === decline ? ' current' : ''}`}>
                <img src={empireArt(art)} alt={String(action['label'] ?? '')} />
                <button type="button" className="am-act" onClick={() => store.apply(action)}>
                  {String(action['label'] ?? '')}
                </button>
              </div>
            ))}
          </div>
        ) : null}

        {cards.length > 0 ? (
          <div className="am-cards">
            {cards.map((a, i) => {
              const id = String(a['stolen'] ?? a['card'])
              const to = String(a['to'] ?? a['from'] ?? '')
              return (
                <div key={i} className="am-card-slot">
                  <img src={courtArt(id, state)} alt={courtCard(id).name} />
                  <button
                    type="button"
                    className="am-act"
                    title={String(a['label'] ?? '')}
                    onClick={() => store.apply(a)}
                  >
                    {/* Guild Overseers takes from a pile, not a player, so it names the pile. */}
                    {a.type === 'campaign/overseers-take' ? (
                      `Take from the ${a['from'] === 'deck' ? 'deck' : 'discard'}`
                    ) : a.type === 'campaign/conspirator-card' ? (
                      'Refill the Court with it'
                    ) : a.type === 'campaign/withdraw-bury' ? (
                      'Bury it'
                    ) : a.type === 'campaign/call-discard' ? (
                      'Discard it'
                    ) : a.type === 'campaign/consume-lore' || a.type === 'campaign/sate-guild' ? (
                      'Scrap it'
                    ) : (
                      <>
                        {a.type === 'vox/steal-guild' || a.type === 'campaign/guildmasters-steal' ? 'Steal from ' : 'Give to '}
                        <span className="am-who" style={{ background: colorOf(to), color: textOn(to) }}>
                          {playerName(to)}
                        </span>
                      </>
                    )}
                  </button>
                </div>
              )
            })}
          </div>
        ) : null}

        {golems.length > 0 ? <GolemPicks state={state} picks={golems} /> : null}
        {demands.length > 0 ? <DemandCards state={state} advocate={cont.faction} names={demands} /> : null}
        {answers.length > 0 ? <DemandAnswer state={state} answers={answers} /> : null}
        {doctrines.length > 0 ? <DoctrineSides state={state} sides={doctrines} /> : null}
        {giving ? <ArbiterGifts state={state} gifts={gifts} /> : null}
        {conspiracies.length > 0 ? <ConspiracyPick state={state} picks={conspiracies} /> : null}
        {guesses.length > 0 ? <ConspiracyGuess state={state} guesses={guesses} /> : null}
        {courts.length > 0 ? <CourtTokenPick state={state} picks={courts} /> : null}
        {levies.length > 0 ? <LevyPick state={state} picks={levies} /> : null}
        {monopolies.length > 0 ? <MonopolyPicks state={state} magnate={cont.faction} picks={monopolies} /> : null}

        {trades.length > 0 ? (
          <div className="am-trades">
            {trades.map((a, i) => (
              <button
                key={i}
                type="button"
                className="am-trade"
                title={String(a['label'] ?? '')}
                onClick={() => store.apply(a)}
              >
                <span className="am-give">
                  <img
                    src={asset(`game-assets/icon/${String(a['give']).toLowerCase()}.webp`)}
                    alt={String(a['give'])}
                  />
                  give
                </span>
                <span className="am-arrow">⇄</span>
                <span className="am-take">
                  <img
                    src={asset(`game-assets/icon/${String(a['take']).toLowerCase()}.webp`)}
                    alt={String(a['take'])}
                  />
                  take from{' '}
                  <span
                    className="am-who"
                    style={{ background: colorOf(String(a['rival'])), color: textOn(String(a['rival'])) }}
                  >
                    {playerName(String(a['rival']))}
                  </span>
                </span>
              </button>
            ))}
          </div>
        ) : null}

        {others.length > 0 ? (
          <div className="am-others">
            {others.map((a, i) => (
              <button key={i} type="button" className="strip-btn" onClick={() => store.apply(a)}>
                {String(a['label'] ?? a.type)}
              </button>
            ))}
          </div>
        ) : null}

        {escapes.length > 0 ? (
          <div className="da-actions">
            {escapes.map((a, i) => (
              <button key={i} className="da-ghost" onClick={() => store.apply(a)}>
                {String(a['label'] ?? 'Cancel')}
              </button>
            ))}
          </div>
        ) : null}
      </div>
      {reading !== null ? (
        // The choice of a fate for an act reads each card's objective for that act.
        <FateReader fate={reading} act={readFor} onClose={() => setReading(null)} />
      ) : null}
    </div>
  )
}
