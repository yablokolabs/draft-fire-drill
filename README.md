# Draft Fire Drill

Draft Fire Drill stress-tests League of Legends Fearless draft plans. It finds the one or two opponent moves that leave a plan with no legal five-role lineup, shows the opponent's own pick/ban record beside each threat, and offers the smallest change that keeps the plan executable. It does not pick champions or predict winners.

## Architecture

![Draft Fire Drill architecture: synthetic fixtures and optional local match-feed import supply the shared draft engine; the engine checks Fearless locks, simulates bounded opponent moves, classifies breaks, and re-tests repairs for the CLI or browser demo.](docs/img/architecture.png)

[View the scalable SVG diagram](docs/img/architecture.svg). The public browser demo uses only synthetic fixtures. Authorized match feeds and caches stay local.

## How it works

1. Champions picked in earlier games are removed for both teams (hard Fearless).
2. Every opponent sequence of one or two bans or picks on your plan's champions is played through your sheet, in tournament draft order.
3. After each sequence, a five-role matching checks whether a legal lineup is left. A **pool** break means no lineup exists. A **sheet** break means a lineup exists, but your pick order walks past it.
4. A break is **hidden** when two or more roles share the same fallback, or the sheet order is at fault. A role that simply runs out is visible on any sheet, so it is listed as obvious.
5. Single changes (swap two pick slots, promote an option, add a fallback) are re-drilled, and the one that leaves the fewest hidden breaks is offered as the fix.

Evidence beside each threat is the opponent's own pick and ban record. A threat with a champion they have never touched is marked *unsupported worst case*.

## Installation and run

From a fresh clone:

```bash
bun install
bun test
bun run drill
bun src/cli.ts --json
bun src/cli.ts path/to/dir --top 5
bun run build
```

Type check: `bunx tsc -p .`

## Input files

`src/cli.ts` expects a directory (defaults to `fixtures/`) containing:

- `game3.json` — series state (previous games, team, opponent, fearless flag)
- `plans.json` — array of draft plans with `name`, `options`, `pickOrder`, and `bans`
- `roles.json` — champion-to-role mapping
- `evidence.json` — opponent pick/ban counts per champion

Example plan from `fixtures/plans.json`:

```json
{
  "name": "Plan A: Jayce flex",
  "options": {
    "top": ["Rumble", "Jayce"],
    "jungle": ["Viego", "Maokai"],
    "mid": ["Taliyah", "Jayce"],
    "bot": ["Jhin", "Kalista"],
    "support": ["Braum", "Renata Glasc"]
  },
  "pickOrder": ["jungle", "bot", "support", "mid", "top"],
  "bans": ["Yone", "Akali", "Galio", "Corki", "Ashe"]
}
```

## Local match feeds

Set `GRID_DATA_DIR` to a directory containing GRID series data and run:

```bash
GRID_DATA_DIR=/path/to/data bun src/scan.ts [--team "Team Name"] [--limit 10]
```

`src/scan.ts` scans the directory for real Game 3 states where a team's history-based draft sheet has a hidden two-move break supported by the opponent's own pick/ban record. Imported series are cached in `.cache/` (git-ignored) so later runs are fast. **Match data is never committed.**

## Live demo

https://yablokolabs.github.io/draft-fire-drill/

## License

MIT

Draft Fire Drill isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc.
