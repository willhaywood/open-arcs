/**
 * The multiplayer server: five endpoints over a five-method store.
 *
 * docs/17 section 4 for the design, 4b for the portability contract this package is shaped by.
 * Nothing here imports `@arcs/engine` — the server stores strings and never runs the rules.
 */

export { handle } from './api.js'
export { actorOf } from './actor.js'
export { MemoryStore } from './memory.js'
export { randomId } from './ids.js'
export { NAME_MAX, cleanName, isTaken, isTooLong } from './names.js'
export type { Names } from './names.js'
export type {
  AppendResult,
  CreatedGame,
  GameId,
  GameStore,
  GameTail,
  OnAppend,
  RenameResult,
  Seat,
  SeatToken,
  TakeBack,
  UndoResult,
  Unsubscribe,
} from './store.js'
