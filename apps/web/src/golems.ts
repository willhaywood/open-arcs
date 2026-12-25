/**
 * How the Caretaker's Golems look (`packages/campaign/src/caretaker.ts`).
 *
 * A Golem is a token like a resource, in a slot or on the Golem Hearth, so the same places draw
 * it. Its face is the campaign's: a Sleeping Golem shows only that it sleeps, and an Awake one,
 * which is public, shows which Golem it is.
 */

import { golemKind, isAwake, isGolem } from '@arcs/campaign'
import type { GolemKind } from '@arcs/campaign'
import type { GameState } from '@arcs/engine'

import { asset } from './assets.js'

export interface GolemFace {
  readonly kind: GolemKind
  readonly awake: boolean
}

const NAME: Readonly<Record<GolemKind, string>> = {
  warrior: 'Warrior',
  protector: 'Protector',
  seeker: 'Seeker',
  harvester: 'Harvester',
}

/** The face a Golem token shows, or undefined when the token is not a Golem. */
export function golemFace(state: GameState, token: string): GolemFace | undefined {
  return isGolem(token) ? { kind: golemKind(token), awake: isAwake(state, token) } : undefined
}

export interface TokenArt {
  readonly src: string
  /** What the token is, as far as the table can see. */
  readonly label: string
  /**
   * For a Golem, the ring drawn round it: its art is a pale disc that sinks into the parchment of
   * the card pills and the board, so a dark edge sets it off, gold when Awake. Empty for a resource.
   */
  readonly ring: string
  /** How many of it there are, where one stands for several alike. */
  readonly count?: number
}

export function golemArt(face: GolemFace): TokenArt {
  return face.awake
    ? { src: asset(`game-assets/icon/golem-${face.kind}.webp`), label: `Awake ${NAME[face.kind]} Golem`, ring: 'golem-ring awake' }
    : { src: asset('game-assets/icon/golem-sleep.webp'), label: 'Sleeping Golem', ring: 'golem-ring' }
}

/** Any token a slot can hold: a resource by its type, a Golem by its face. */
export function tokenArt(state: GameState, token: string): TokenArt {
  const face = golemFace(state, token)
  if (face !== undefined) return golemArt(face)
  const r = token.slice(0, token.indexOf('#'))
  return { src: asset(`game-assets/icon/${r.toLowerCase()}.webp`), label: r, ring: '' }
}
