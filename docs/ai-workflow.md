# How AI tools were used

## Junie

[Junie](https://www.jetbrains.com/junie/) (CLI 26.11.4) was used with a bring-your-own-key model profile (`custom:sarvam`, Sarvam 105B over an OpenAI-compatible endpoint). Junie reads `.junie/guidelines.md` for the project's stack, layout and rules.

Iteration 1, README:

1. Junie got a task that listed the sections the README needed, and the rule to state only commands that exist in `package.json` or the source.
2. Junie read the guidelines, `package.json`, the CLI, the scan script and the demo page. It wrote `README.md`, then ran `bun run drill` and `bun test` (19 pass) to check what it described.
3. Review: every command in the README was checked against `package.json` and the source. One gap was fixed by hand: the CLI's directory argument and `--top` flag were missing.

## Other assistants

The draft engine, the importer, the report, the CLI and the demo page were written with an AI coding assistant in the terminal, with tests written alongside each module. Match data is read only by the local scan script. It was never given to Junie and is never committed.

## What stayed manual

- The go/no-go test on one real series: the break the tool found had to match what the opponent actually did.
