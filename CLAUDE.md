# CLAUDE.md

## Token rules
- Missing goal, file, error or done condition: ask once, max 3 questions, before starting
- Reuse first: this repo > my other repos > online. Max 3 searches; skip for edits under ~20 lines
- From scratch only if nothing fits; say why in one line
- Multi-file work: plan of 5 lines or fewer, then wait for OK
- Search within files; read only needed ranges
- Output diffs/edits only; no full-file reprints, no recap
- Run only tests covering the change
- Stop after 2 failed fixes; report findings
- No subagents unless asked

## Before and after
- Every change you can see gets the same view (or the same moves, as a clip) before and after, in `progress/` and in the pull request
- Add selectors after `"$OUT"` to click through to another screen. Setup: `npm i --no-save --ignore-scripts playwright && npx playwright install chromium`
- Only real captures: never edit, redo or restage an old one. If nothing can be captured, say so in the pull request

```bash
scripts/progress.sh origin/main designer 'npx vite build --logLevel error && WAIT=9000 node "$ROOT/scripts/shot.mjs" dist/demo "$OUT"'
```
