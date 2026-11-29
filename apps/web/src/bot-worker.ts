/**
 * The Worker the store hands bot decisions to, so the page stays live while a bot thinks.
 *
 * Nothing but the wiring: `decide` is the whole of what runs here, kept in its own module so the
 * tests can run it without a Worker.
 */

import { decide } from './bot-decision.js'
import type { BotRequest } from './bot-decision.js'

addEventListener('message', (event: MessageEvent<BotRequest>) => {
  postMessage(decide(event.data))
})
