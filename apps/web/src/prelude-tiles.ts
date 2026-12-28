/**
 * What the Prelude tray draws (`components/PreludeScreen.tsx`): one tile for each thing the player
 * has to spend or use, and under it every choice that thing offers.
 *
 * **Every action offered is in one tile.** The tray claims its whole ask (`surfaces.ts`), so an
 * action no tile holds is one the player cannot take. The tray used to list the action types it
 * drew, and the lore cards' four Prelude actions were never on that list. So nothing here is left
 * out for being unknown: an action goes to its resource, its card or its Golem, and any other to a
 * tile named by its own label. `test/surfaces.test.ts` checks it over played games.
 */

import {
  TYCOONS_AMBITION,
  TYCOONS_CHARM,
  courtCard,
  heldTokens,
  isFaction,
  isSuitCard,
  outragedResources,
  parseCardId,
  parseFigureId,
  parseResourceToken,
  pieceName,
  slotsOf,
} from '@arcs/engine'
import type { Action, FactionId, GameState, Resource } from '@arcs/engine'

import { asset } from './assets.js'
import { courtArt } from './court-slot.js'
import { golemFace, tokenArt } from './golems.js'
import type { GolemFace } from './golems.js'
import { playerName } from './names.js'
import { figureArt } from './theme.js'

/** One thing a tile's panel offers. */
export interface PreludeChoice {
  readonly action: Action
  readonly label: string
  /** A second line: whose it is, for a thing taken from a player, or what it is traded for. */
  readonly under?: { readonly text: string; readonly faction?: FactionId }
  /** What it is about, drawn before the label: a token, or a card. */
  readonly art?: { readonly src: string; readonly card?: boolean }
  /** The whole sentence, for the tooltip. */
  readonly title: string
  /** What it costs or does, said once in the panel over every choice it is true of. */
  readonly note: string
  /** A discard for nothing: a real choice, drawn so that it does not look like a use. */
  readonly quiet: boolean
}

export interface PreludeTile {
  readonly key: string
  readonly name: string
  /** A resource's second line: what it buys now. */
  readonly sub?: string
  readonly art?: string
  /** How the art is drawn: a round token, a court card's picture, or a standing figure. */
  readonly look: 'token' | 'card' | 'figure'
  /** A Golem's ring (`golems.ts`). */
  readonly ring?: string
  readonly held: number
  readonly outraged: boolean
  /** The card to read, for a tile that is one. */
  readonly card?: string
  readonly choices: readonly PreludeChoice[]
}

/** The ways out of the Prelude, which the tray draws as buttons of its own. */
const WAYS_OUT: readonly string[] = ['turn/prelude-done', 'turn/prelude-arrange']

const SPENDS: readonly string[] = ['turn/prelude-spend', 'turn/prelude-battle', 'turn/prelude-discard']

/** What a resource buys, where the choices themselves do not say it. */
const BUYS: Partial<Record<Resource, string>> = {
  Weapon: 'Lets your card battle this turn.',
  Psionic: 'Takes an action of the lead card.',
}

/** What each Golem's action does, paraphrasing the Golem Actions law. Taking it is a may. */
const GOLEM_DOES: Record<GolemFace['kind'], string> = {
  warrior: 'destroy all damaged ships in a system',
  protector: 'repair any ships',
  seeker: 'catapult from one system',
  harvester: 'gain any resource',
}

const DISCARDED = 'Discards this card.'
const KEPT = 'You keep this card.'

const icon = (r: string, outraged = false): string =>
  asset(`game-assets/icon/${r.toLowerCase()}${outraged ? '-outrage' : ''}.webp`)

/** The engine's label without the name it opens with, which the panel's head already says. */
function effect(label: string, name: string): string {
  const cut = [`${name} — `, `${name}: `].find((lead) => label.startsWith(lead))
  const rest = cut === undefined ? label : label.slice(cut.length)
  return rest.charAt(0).toUpperCase() + rest.slice(1)
}

// --- resources -----------------------------------------------------------------------------------

function spendChoice(a: Action, resource: Resource, note: string): PreludeChoice {
  const base = { action: a, note, quiet: false }
  if (a.type === 'turn/prelude-discard') {
    return { ...base, label: 'Discard', title: `Spend the ${resource} for nothing, to free its slot`, quiet: true }
  }
  if (a.type === 'turn/prelude-battle') {
    return { ...base, label: 'Battle option', title: `Spend the ${resource} to battle with your card this turn` }
  }
  const act = String(a['action'])
  // A Loyal card letting this resource be spent as another type, when the engine says so.
  const via = a['via'] as { as: string; card: string } | undefined
  if (via === undefined) return { ...base, label: act, title: `Spend the ${resource} to ${act}` }
  const loyal = courtCard(via.card).name
  return {
    ...base,
    label: act,
    note: `As a ${via.as}, with ${loyal}`,
    title: `Spend the ${resource} as a ${via.as} to ${act} — ${loyal} lets any resource be spent as ${via.as}s`,
  }
}

/** What a resource buys now, short enough for its tile. */
function buys(choices: readonly PreludeChoice[]): string {
  const acts = [...new Set(choices.filter((c) => !c.quiet).map((c) => c.label))]
  if (acts.length === 0) return 'Discard only'
  return acts.length <= 2 ? acts.join(' or ') : `${acts.length} actions`
}

/**
 * A tile for each type held, in the board's own order. Two Fuel are the same choice, so the count
 * is on the tile. An outraged type keeps its tile, in its outrage art: the token is still on the
 * board, and what outrage costs is seeing what cannot be spent.
 */
function resourceTiles(state: GameState, faction: FactionId, spends: readonly Action[]): PreludeTile[] {
  const counts = new Map<Resource, number>()
  // Campaign: what the Pirate Hoard or the Well of Empathy holds is spent as what a slot holds is,
  // so a type held only there has its tile too.
  for (const token of [...heldTokens(state.resources, slotsOf(state, faction)), ...(state.hooks.alsoSpendable?.(state, faction) ?? [])]) {
    const r = parseResourceToken(token).resource
    counts.set(r, (counts.get(r) ?? 0) + 1)
  }
  for (const a of spends) if (!counts.has(a['resource'] as Resource)) counts.set(a['resource'] as Resource, 1)

  const outraged = outragedResources(state, faction)
  return [...counts].map(([resource, held]) => {
    const isOut = outraged.includes(resource)
    const mine = spends.filter((a) => a['resource'] === resource)
    const direct = mine.some((a) => a.type !== 'turn/prelude-discard' && a['via'] === undefined)
    const note = direct
      ? (BUYS[resource] ?? '')
      : isOut
        ? `Outraged: it cannot be spent as ${resource}.`
        : 'Nothing to spend it on now.'
    const choices = mine.map((a) => spendChoice(a, resource, note))
    return {
      key: `resource:${resource}`,
      name: resource,
      sub: isOut && choices.every((c) => c.quiet) ? 'Outraged' : buys(choices),
      art: icon(resource, isOut),
      look: 'token',
      held,
      outraged: isOut,
      choices,
    }
  })
}

// --- cards ---------------------------------------------------------------------------------------

/** The card an action uses. Tycoon's two lore cards act without naming themselves. */
function cardOf(a: Action): string | undefined {
  if (a.type === 'turn/prelude-charm') return TYCOONS_CHARM
  if (a.type === 'turn/prelude-tycoon') return TYCOONS_AMBITION
  return typeof a['card'] === 'string' ? a['card'] : undefined
}

/** "Aggression 5" for an action card, and any other card by its name. */
function playedName(id: string): string {
  if (!isSuitCard(id)) return courtCard(id).name
  const { suit, strength } = parseCardId(id)
  return `${suit} ${strength}`
}

function cardChoice(state: GameState, a: Action, name: string): PreludeChoice {
  const title = String(a['label'] ?? name)
  const base = { action: a, label: effect(title, name), title, note: '', quiet: false }
  const resource = String(a['resource'])
  const taken = (who: unknown, where?: unknown): NonNullable<PreludeChoice['under']> => {
    const faction = who as FactionId
    const player = playerName(faction)
    return { faction, text: where === undefined ? player : `${player}'s ${String(where)}` }
  }

  switch (a.type === 'turn/prelude-guild' ? a['ability'] : a.type) {
    case 'relic-fence': {
      const spend = String(a['spend'])
      return { ...base, label: `Spend ${spend}`, art: { src: icon(spend) }, note: `Once a turn, trade a resource for a Relic. ${KEPT}` }
    }
    case 'silver-tongues-resource':
      return { ...base, label: resource, under: taken(a['rival'], a['from']), art: { src: icon(resource) }, note: `Steal one of these. ${DISCARDED}` }
    case 'silver-tongues-card': {
      const stolen = String(a['stolen'])
      return { ...base, label: courtCard(stolen).name, under: taken(a['rival']), art: { src: courtArt(stolen, state), card: true }, note: `Steal one of these. ${DISCARDED}` }
    }
    case 'cartel':
      return { ...base, label: resource, under: taken(a['rival']), art: { src: icon(resource) }, note: `Steal one of these. ${DISCARDED}` }
    case 'fill-slots':
      return { ...base, art: { src: icon(resource) }, note: DISCARDED }
    case 'take-played':
      return { ...base, label: playedName(String(a['taken'])), under: taken(a['from']), note: `Take one of these played cards when the round ends. ${DISCARDED}` }
    case 'discard-card':
      return { ...base, note: 'What it does is not on offer now.', quiet: true }
    case 'turn/prelude-lore':
      return { ...base, note: DISCARDED }
    // Warlord's Terror and Tyrant's Ego, a choice for each kind of piece in the pile.
    case 'turn/prelude-spoils': {
      const { color, piece } = parseFigureId(String(a['piece']))
      const src = figureArt(color, piece.toLowerCase())
      const pile = a['pile'] === 'trophies' ? 'trophy' : 'captive'
      return {
        ...base,
        label: isFaction(color) ? piece : pieceName(color, piece),
        ...(isFaction(color) ? { under: taken(color) } : {}),
        ...(src === null ? {} : { art: { src } }),
        note: `Return a ${pile} to its owner to ${String(a['act']).toLowerCase()}. ${KEPT}`,
      }
    }
    case 'turn/prelude-charm':
      return {
        ...base,
        label: String(a['gain']),
        under: { text: `for ${String(a['spend'])}` },
        art: { src: icon(String(a['gain'])) },
        note: `Trade as many as you like, one at a time. ${KEPT}`,
      }
    case 'turn/prelude-tycoon':
      return { ...base, label: `Declare ${String(a['ambition'])}`, note: `Discards all your Material and Fuel. ${KEPT}` }
    // Campaign: The Young Light and The Prodigal One, back when the round ends (`young-light.ts`).
    case 'campaign/place-by':
      return { ...base, note: 'Placed by a played Faithful card until the round ends, for a non-Event card from your hand.' }
    // Campaign: the Advocate's Liaisons (`liaisons.ts`).
    case 'campaign/liaison':
      return { ...base, note: 'Declares with the highest marker available.' }
    // The other Guild cards, and the campaign's Lesser Regent and Rogue Admirals.
    default:
      return { ...base, note: DISCARDED }
  }
}

// --- the campaign's own --------------------------------------------------------------------------

/** What each of the campaign's Prelude actions that is no card's looks like. */
function abilityTile(state: GameState, faction: FactionId, a: Action): Pick<PreludeTile, 'name' | 'look'> & {
  key: string
  art?: string | null
  ring?: string
  choice: Pick<PreludeChoice, 'label' | 'note'> & { art?: string }
} {
  const system = String(a['system'])
  switch (a.type) {
    // An Awake Golem is spent like a token, and its action is a may (`caretaker.ts`).
    case 'campaign/golem-spend': {
      const golem = String(a['golem'])
      const face = golemFace(state, golem)
      const art = tokenArt(state, golem)
      return {
        key: `golem:${golem}`,
        name: art.label.replace(/^Awake /, ''),
        look: 'token',
        art: art.src,
        ring: art.ring,
        choice: {
          label: 'Spend it',
          note: `Then you may ${face === undefined ? 'take its action' : GOLEM_DOES[face.kind]}. It goes, Sleeping, to a rival.`,
        },
      }
    }
    // The Pathfinder's search of the Flagship's planet (`pathfinder.ts`).
    case 'campaign/pathfinder-search':
      return {
        key: a.type,
        name: 'Uncovering Clues',
        look: 'figure',
        art: asset('game-assets/figure/portal.webp'),
        choice: {
          label: `Spend ${String(a['resource'])}`,
          note: `Search ${system} for a Clue or the Portal, then take its gains.`,
          art: icon(String(a['resource'])),
        },
      }
    // The Hegemon's Banner at the Flagship's planet (`hegemon.ts`).
    case 'campaign/hegemon-plant':
      return {
        key: a.type,
        name: 'Planting Banners',
        look: 'figure',
        art: figureArt(faction, 'banner'),
        choice: { label: `Plant a Banner at ${system}`, note: "At your Flagship's planet, where no rival stands." },
      }
    // The Pacifist's Witnesses, each at a planet they control (`pacifist.ts`).
    case 'campaign/witness-flip':
      return {
        key: a.type,
        name: 'Witnesses',
        look: 'figure',
        art: figureArt(faction, 'witness'),
        choice: { label: `At ${system}`, note: 'Turn one to Psionic and take it. You may then declare Empath.' },
      }
    // The Pathfinder's Pilgrims, moved one after another on the map (`pilgrims.ts`).
    case 'campaign/pilgrims':
      return {
        key: a.type,
        name: 'Pilgrims',
        look: 'figure',
        art: figureArt(faction, 'pilgrim'),
        choice: { label: 'Move them', note: 'Once a turn, each Pilgrim one step: into a system you control, or with your Flagship.' },
      }
    // A Flagship's move of its own, once a turn (`flagship-move.ts`). The holder of Judge's Chosen
    // may use the Judge's too, which is another tile, with that Flagship on it.
    case 'campaign/slipstream': {
      const owner = a['owner'] as FactionId | undefined
      const flagship = owner === undefined ? 'your Flagship' : `${playerName(owner)}'s Flagship`
      return {
        key: owner === undefined ? a.type : `${a.type}:${owner}`,
        name: 'Slipstream Drive',
        look: 'figure',
        art: figureArt(owner ?? faction, 'flagship'),
        choice: { label: 'Use it', note: `Once a turn, a Catapult move: ${flagship} alone, or other ships from it.` },
      }
    }
    default: {
      const label = String(a['label'] ?? a.type)
      const name = label.split(/ — |: /)[0]!
      return { key: a.type, name, look: 'token', choice: { label: effect(label, name), note: '' } }
    }
  }
}

/** The Prelude's tiles: resources, then the rest in the order they are offered. */
export function preludeTiles(state: GameState, faction: FactionId, offered: readonly Action[]): PreludeTile[] {
  const spends = offered.filter((a) => SPENDS.includes(a.type))
  const others = new Map<string, PreludeTile>()
  const add = (tile: Omit<PreludeTile, 'held' | 'outraged' | 'choices'>, choice: PreludeChoice): void => {
    const known = others.get(tile.key)
    others.set(tile.key, { ...tile, held: 1, outraged: false, choices: [...(known?.choices ?? []), choice] })
  }
  for (const a of offered) {
    if (SPENDS.includes(a.type) || WAYS_OUT.includes(a.type)) continue
    const card = cardOf(a)
    if (card !== undefined) {
      const name = courtCard(card).name
      add({ key: `card:${card}`, name, look: 'card', art: courtArt(card, state), card }, cardChoice(state, a, name))
      continue
    }
    const { choice, art, ...tile } = abilityTile(state, faction, a)
    add(
      { ...tile, ...(art == null ? {} : { art }) },
      {
        action: a,
        label: choice.label,
        note: choice.note,
        ...(choice.art === undefined ? {} : { art: { src: choice.art } }),
        title: String(a['label'] ?? choice.label),
        quiet: false,
      },
    )
  }
  return [...resourceTiles(state, faction, spends), ...others.values()]
}

/** A tile's choices under what is true of them, each note said once. */
export function byNote(choices: readonly PreludeChoice[]): [note: string, choices: PreludeChoice[]][] {
  const groups = new Map<string, PreludeChoice[]>()
  for (const c of choices) groups.set(c.note, [...(groups.get(c.note) ?? []), c])
  return [...groups]
}
