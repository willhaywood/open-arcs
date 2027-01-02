# Crash reports, player reports and page speed

Players found bugs and had nowhere on the site to say so, and a crash in someone's browser was known
only if they mentioned it. The project owner wanted reports that ask for nothing personal: no email
address, and so no reply.

## 1. What is sent

| | When | What is in it |
| --- | --- | --- |
| A crash | By itself, on any error | The error, where in the code it was, the site's version, the browser |
| A player's report | When they press Send | Their words, the game with no names in it, their seat's color, the size of the screen, the site's version, the browser |
| Page speed | One visit in ten (every one on UAT) | How long the page took to load and to answer a click |

It all goes to [Sentry](https://sentry.io), project `open-arcs`, on its free plan. That allows 5,000
errors and 1 GB of attached games a month, and keeps both for 30 days. The biggest campaign save in
this repository is about 400 KB.

The window does not ask whether to send the game: most reports cannot be looked into without it. It
says that it is sent, and that a report may be raised on GitHub, which is public and is where it is
then managed. That is done by hand, as the free plan cannot open a GitHub issue.

Sentry's setup guide also suggests recording the screen and sending the console's messages. Neither
is used: the recording for players' privacy, the messages as the site logs next to nothing.

## 2. What must never be sent

**A seat's link is its only key** (docs/17 section 3), and Sentry puts the page's address in nearly
everything it sends. So do the names it gives to parts of the page, which hold their labels, and
here a label may be a player's name. Two things in `apps/web/src/instrument.ts` see to it:

- `OPTIONS` lists the parts of Sentry that run, in place of its defaults. A new version cannot start
  to collect something else. Left out on purpose are its trail of clicks and console lines, and its
  note of every visit.
- `cleaned` wraps the transport, which everything passes through on its way out, and takes each
  game's id, seat key and label out of every string. It is one place, so a new call cannot forget
  it. A player who pastes their own link into a report is covered as well.

The game is a save file (docs/11) with the names taken out of its options. The journal has colors
only.

The Sentry project is set to store no IP addresses. By itself that leaves a city, which Sentry works
out from the address before it drops it, so the project also has a rule that removes it: **Security
& Privacy**, Advanced Data Scrubbing, remove anything from `$user.geo.**`. A change there took a few
minutes to work.

## 3. How it gets there

Ad blockers stop requests to Sentry's own address. On Cloudflare the page sends to `/reports` on the
same Worker instead, and `packages/server/src/reports.ts` passes the body on, without cookies or the
player's address. It only ever sends to the one project, so it is no use to anybody as a relay.
GitHub Pages has no server, so that copy sends straight to Sentry, and an ad blocker there stops it.

The window waits to hear that a report arrived before it says so. If it did not, the words stay,
with a link to GitHub.

## 4. Where it is set up

`.github/workflows/deploy.yml` has it all:

| Name | What |
| --- | --- |
| `VITE_SENTRY_DSN` | Which project. In the file, as it is in the page for anyone to see. The Worker is given the same one as `SENTRY_DSN` |
| `VITE_SENTRY_ENVIRONMENT` | `uat`, `production` or `pages` |
| `VITE_SENTRY_RELEASE` | The commit, so that a crash says which version it was in |
| `SENTRY_AUTH_TOKEN` | A repository secret. With it, each build gives Sentry its source maps, so that a crash names the code and not the minified file. Without it, or if Sentry is down, the deploy goes ahead and a crash is hard to read |

With no DSN nothing starts and the report buttons are not drawn, which is the case for `npm run
dev`, the tests, `npm run serve` and `npm run deploy`. To try it locally, set `VITE_SENTRY_DSN`.

It adds 57 KB to a 392 KB download, and is not loaded later to save that, as it would then miss what
goes wrong while the page starts.

## 5. Checked

With a build that sent to a catcher on the same computer: an online game with two named players, a
report with its player's link pasted into it, and a crash. The game's id, the seat key and both
names were in none of it. Then against Sentry itself: a crash from `npm run dev` and a report by way
of the Worker both arrived, and the report had its game.