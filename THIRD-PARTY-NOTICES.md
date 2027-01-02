# Third-party notices

This project is an **unofficial fan implementation**. It is not affiliated with, endorsed by, or
sponsored by the publisher or designers of Arcs.

`LICENSE` (MIT) covers **the source code in this repository only**. Two other things are present or
referenced, and neither is ours to license.

## 1. Arcs — game, artwork, names and text

**Arcs** is designed by Cole Wehrle with artwork by Kyle Ferrin, and is owned and published by
**Buried Giant Studios**. It was previously published by **Leder Games**; Cole Wehrle and Kyle Ferrin
left Leder and took Arcs with them. Leder-era material (the Leder card library, the 2024 FAQ and
errata) is still the best available reference text but belongs to the previous publisher. See
`docs/14-leaders-and-lore.md` for how that transition affects which text is authoritative.

All rights in the following belong to their respective owners and are **not** granted by this
repository's MIT licence:

| | |
| --- | --- |
| Artwork and component imagery | Kyle Ferrin / Buried Giant Studios |
| Card names, card text, lore and fate text | Buried Giant Studios |
| The name "Arcs" and associated marks | Buried Giant Studios |

Game **rules, systems and procedures** are not copyrightable as such; their specific expression is.
This repository implements the rules and cites its sources throughout.

### Artwork in this repository

The artwork is **included in this repository and served by the deployed build**. That is a choice
made with the position above understood — it is **not** a claim of licence. This is a
non-commercial fan implementation operating on the same footing as community projects such as the
Arcs Tabletop Simulator mod: a posture, not a permission.

**If you are the rights holder and would like the artwork, the card text, or this project as a
whole changed, credited differently, or taken down, please open an issue or contact the repository
owner — it will be actioned.**

## 2. haunt-roll-fail — MIT

The rules engine was written with reference to, and in places transcribed from,
**haunt-roll-fail** (<https://github.com/haunt-roll-fail/haunt-roll-fail>), a multi-game board game
engine in Scala, which is **MIT licensed**. Roughly thirty provenance citations appear through
`packages/engine/src/` naming the specific Scala source and line numbers.

MIT requires that its copyright notice be retained in derivative works. The upstream notice follows.

Retained verbatim from <https://github.com/haunt-roll-fail/haunt-roll-fail/blob/master/LICENSE>.

```
MIT License

Copyright (c) 2024 haunt-roll-fail

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## 3. games (MIT)

The campaign's bots (`packages/campaign/src/ai/`) were written with reference to the campaign player
in **games** (<https://github.com/visnup/games>), a collection of board game engines in TypeScript,
which is **MIT licensed**. The idea of named steps tried in order, a table of what each fate is worth
to choose, and what several of the steps do come from it. No code or trained model was copied.

Retained verbatim from <https://github.com/visnup/games/blob/main/LICENSE>.

```
MIT License

Copyright (c) 2026 Visnu Pitiyanuvath

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## 4. Sentry, and what the site sends

When something goes wrong on <https://open-arcs.dev> or its GitHub Pages copy, the site sends the
error to **Sentry** (<https://sentry.io>), with the browser it was in. One visit in ten also sends
how long the page took to load and to answer a click. A report that you write is sent with the game
you are in. None of it has your name, your email address or your link to a game in it, and the
Sentry project is set to store no IP addresses or locations.
[docs/33-reports.md](docs/33-reports.md) has the detail.
