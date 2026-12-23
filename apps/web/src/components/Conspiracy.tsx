/**
 * Campaign: the Conspirator's Conspiracy tokens (docs/30 section 6.7), as the printed ones: face
 * down in the ambition boxes (`AmbitionTrack`), and in the two questions about them, which
 * `AskModal` holds. They are the secret choice of a token to place, and a Rival's guess.
 *
 * What color a token names is the Conspirator's secret until it is revealed. Every client holds the
 * whole state, so it is these components that keep it: the tokens on the track show their colors to
 * the Conspirator's own seat in a joined game and to nobody else (`seesConspiracies`), and the
 * choice is a private question (`PRIVATE_ASKS` in `surfaces.ts`), covered on one screen
 * (`SecretCover`). It is there, and only there, that a Conspirator on one screen is shown what they
 * have placed.
 */

import { conspiracyPlace, conspirator, placedConspiracies } from '@arcs/campaign'
import type { PlacedConspiracy } from '@arcs/campaign'
import type { Action, FactionId, GameState } from '@arcs/engine'

import { asset } from '../assets.js'
import type { SeatView } from '../multiplayer/seat.js'
import { playerName } from '../names.js'
import { store } from '../store.js'

/** A token's color side, or its back, which every one shares. */
export function Conspiracy({ color }: { color?: FactionId | undefined }): JSX.Element {
  const side = color === undefined ? '' : `-${color.charAt(0)}`
  return (
    <img
      className="conspiracy"
      src={asset(`game-assets/ambition/conspiracy${side}.webp`)}
      alt={color === undefined ? 'A Conspiracy, face down' : `A Conspiracy that names ${playerName(color)}`}
    />
  )
}

/** Whether this client may see what the placed tokens name: the Conspirator's seat, in a joined game. */
export const seesConspiracies = (state: GameState, view: SeatView | undefined): boolean =>
  view?.kind === 'seat' && view.faction === conspirator(state)

/** "red", "red or blue", "red, blue or white", in the names players chose. */
const either = (colors: readonly FactionId[]): string => {
  const names = colors.map(playerName)
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} or ${names.at(-1)!}`
}

/** A placed token in words: what everyone knows of it, and to the Conspirator what it names. */
export function conspiracyTip(state: GameState, token: PlacedConspiracy, seen: boolean): string {
  const who = conspirator(state)
  const scored = state.declared.some((d) => d.ambition === token.ambition)
  return [
    seen
      ? `Your Conspiracy, face down. It names ${playerName(token.color)}, and only you see that.`
      : `A Conspiracy ${who === undefined ? '' : `of ${playerName(who)}'s`}, face down: it names a player color.`,
    scored
      ? `${token.ambition} will be scored, and the token then revealed. It is worth 1 if that player is first or tied for first, and 1 back if not.`
      : `${token.ambition} has no marker. While that is so, the token stays face down and is worth 1 at each chapter's end.`,
    ...(token.ruledOut.length === 0 ? [] : [`It was guessed not to be ${either(token.ruledOut)}.`]),
  ].join(' ')
}

/**
 * The Conspirator's choice of a token, by the color it names, with how many of each are left. Under
 * it is what they have placed, which on one screen is shown nowhere else.
 */
export function ConspiracyPick({ state, picks }: { state: GameState; picks: readonly Action[] }): JSX.Element {
  const placed = placedConspiracies(state)
  return (
    <>
      <div className="am-tiles">
        {picks.map((a) => {
          const color = a['color'] as FactionId
          const left = Number(a['left'])
          return (
            <button key={color} type="button" className="am-tile am-conspiracy" title={String(a['label'] ?? color)} onClick={() => store.apply(a)}>
              <Conspiracy color={color} />
              <span>
                <b>{playerName(color)}</b>
                {left} left
              </span>
            </button>
          )
        })}
      </div>
      <div className="da-note am-placed">
        {placed.length === 0 ? (
          'You have none face down yet.'
        ) : (
          <>
            Face down now:
            {placed.map((token, i) => (
              <span key={i}>
                <Conspiracy color={token.color} /> {token.ambition}
              </span>
            ))}
          </>
        )}
      </div>
    </>
  )
}

/**
 * A Rival's guess: a row for each token that is face down, with a button for each color it may
 * name. One guessed before and wrong is faded and says so, and may still be guessed.
 */
export function ConspiracyGuess({ state, guesses }: { state: GameState; guesses: readonly Action[] }): JSX.Element {
  const placed = placedConspiracies(state)
  return (
    <div className="am-gifts">
      {placed.map((token, index) => (
        <div key={index} className="am-gift am-foil">
          <Conspiracy />
          <span className="am-gift-name">{conspiracyPlace(placed, index)}</span>
          <span className="am-gift-to">
            {guesses
              .filter((a) => a['index'] === index)
              .map((a) => {
                const color = a['color'] as FactionId
                const out = token.ruledOut.includes(color)
                return (
                  <button
                    key={color}
                    type="button"
                    className={`am-act am-foil-color${out ? ' out' : ''}`}
                    title={out ? `Guessed before: it does not name ${playerName(color)}` : String(a['label'] ?? color)}
                    onClick={() => store.apply(a)}
                  >
                    <Conspiracy color={color} />
                    {playerName(color)}
                  </button>
                )
              })}
          </span>
        </div>
      ))}
    </div>
  )
}
