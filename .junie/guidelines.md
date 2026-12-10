# Project guidelines

Draft Fire Drill stress-tests League of Legends Fearless draft plans. It finds the one or two opponent moves that leave a plan with no legal five-role lineup, shows the opponent's own pick/ban record beside each threat, and offers the smallest change that keeps the plan executable. It does not pick champions or predict winners.

## Stack

- TypeScript on Bun. Use `bun` and `bunx`, never npm or npx. No Python.
- Tests: `bun test`. Type check: `bunx tsc -p .` (no emit).
- Web page: `bun run build` writes `dist/`.

## Layout

- `src/model.ts` types; `src/draft.ts` draft order and Fearless lockout; `src/lineup.ts` role matching.
- `src/drill.ts` the two-move search; `src/fix.ts` the fix search; `src/report.ts` the report used by the CLI and the page.
- `src/import/` reads local match feeds. `src/scan.ts` scans them.
- `fixtures/` made-up teams and plans. `web/` the demo page.

## Rules

- Never commit match data, feeds, extracts or caches (`*.zst`, `*.jsonl`, `data/`, `.cache/`). The demo uses `fixtures/` only.
- Do not use Riot art or champion images.
- Keep the engine deterministic. No network calls in `src/`.
- Every change keeps `bun test` and `bunx tsc -p .` passing.
- Comments describe the code, not its history.
