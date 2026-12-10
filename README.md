# token-launch-radar-v5

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/h05meigames/token-launch-radar-v5/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/h05meigames/token-launch-radar-v5/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Token Launch Radar v5 — every protocol that records no token, ranked by what its launch would be worth, priced the way a market prices a peer.

## The model (radar-5)

A launch is priced on its comparables. Take the token-bearing protocols in the same category, look at what the market pays for each dollar of their TVL (market cap / TVL), and apply that category's median multiple to the pre-token protocol's TVL. Then adjust for what the snapshot says about this protocol right now:

**implied value = TVL × category multiple × growth × inflow × timing × breadth**

- **Category multiple** — the median MCap/TVL of live-token protocols in the same category (at least 3 peers, else the global median of 0.17). A lending protocol is priced like lending protocols, a DEX like DEXes.
- **Growth** — the 7-day TVL change, clamped to −50%…+100% and weighted 0.6. The clamp comes first, so one wild week (the snapshot holds a +4,448% week) cannot dominate the board.
- **Inflow momentum** — the week's dollar flow against the category's median positive weekly inflow, log-scaled. Money moving in now counts; money leaving counts against it.
- **Launch timing** — a bell over tokenless age, peaking near two years: very new protocols have not earned a launch yet, very overdue ones have had their window.
- **Breadth** — a little credit for running on more than one chain (0.97 for one chain, up to 1.05 for five or more).

**Sanity clamp:** the finished implied value is held to 2%–200% of TVL, so no protocol is wildly over- or under-valued against its comparables. When the clamp bites, the row says so (`multiple_clamped`).

The board covers the whole 40-protocol watchlist plus the largest launch candidates below the $50,000,000 floor. A protocol is a launch candidate when its record shows no token and it is not a centralised exchange, a bridge, a liquid-staking or restaking product, or a wrapped, staked or versioned product of a token that already trades. Live-token protocols are never ranked — they are the comparables, shown at their market values.

Each row carries a five-step farm plan, paced by its own estimated launch window (front-load for "Next 3 months", monthly watch for "12+ months").

## What changed vs v4

v4 priced launches on capital efficiency (TVL per chain) and a monthlyised inflow rate, and let a +4,448% week compound into a $606 trillion inflow figure. v5 replaces both with comparables: the price comes from the category's own trading peers, the week's change is clamped before it is weighted, the inflow signal is a log-scaled dollar flow against the category median, and the finished value is clamped to 2%–200% of TVL. The dashboard is rebuilt around the value breakdown: every factor is shown as a bar with its own number, and the farm plan sits beside it instead of behind a drawer.

## Run it

```sh
MAKEFUN_OUTPUT_DIR=out node main.ts --input <path to snapshot.json>
```

Node 22, standard library only, no install step. The program writes `out/board.json`, `out/data.js`, `out/dashboard/`, `out/screenshots/` and `out/dossier.json`. Open `out/dashboard/index.html` in a browser — the page is static and makes no network requests.

## Dashboard

A dark board: rank, protocol, category, chains, TVL, 7d change, implied value, launch window and a farm-plan button per row. Filters for search, category, chain, watchlist-only and five sorts. A detail view per protocol (`#/p/<slug>`) shows the full value breakdown — each factor as a bar with its number — the pricing math, and the five farm steps. A comparables table shows every category's median multiple, and the largest live tokens at market value. Shot modes: `?shot=detail` opens the top protocol's detail, `?shot=filtered` filters to the largest category.

---

<sub>Entered on [make.fun](https://make.fun/?ref=0ene8b3q&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) for the [token-radar-01 bounty](https://make.fun/bounty/token-radar-01).</sub>
