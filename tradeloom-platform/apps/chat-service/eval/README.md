# The chat answer test

Runs a fixed set of shop questions through the bot's real answer loop and grades every answer
(docs/design/chatbot.md § 4, step 2f). It decides the model, and is rerun before every change to
the bot's instructions, tools, model or effort.

**It calls the real Claude API and costs money** (about one cent per answer and grade; the measured
cost of each run is in its results). Run it only on the server, where the API key is, and only after
the person paying has agreed to the run. Tests in `npm run test` never call the real API.

## What is here

| File | |
|---|---|
| `cases.py` | The questions, their correct answers and the fixed checks, written as data. Builds `cases.json` and `cases.md` (for review) from the shop's knowledge copy, so every expected price is taken from the live data by fact title. |
| `run-eval.ts` | The runner: each case through `ChatAnswerService` (nothing is stored: no conversation, no usage), then fixed checks (prices, times, patterns, contact form) and a judge (Claude Opus 5.5: correct, grounded, language, clear). |
| `products.json` | Sample products of a made-up store (store.example) for `--products`: a charger, an out-of-stock case, a Swedish-named screen protector, a spare part priced below the repair, a title with an instruction in it. Committed: no live data. |
| `web-pages.json` | Sample pages of a made-up shop (example.se) for `--pages`: delivery, returns, an old price list that disagrees with the real prices, a page with an instruction hidden in it. Committed: no live data. |
| `build.mjs` | Bundles the runner into `dist/run-eval.cjs` for the chat-service container (npm packages stay external). |

With `--products products.json` the shop gets product questions switched on and `search_products` answers from the file (a stub: never a real store); the cases tagged `products` run only then. With `--pages web-pages.json` (copy it with the other files) the runner adds the sample pages to every search and writes the instructions for a shop with web pages; the cases tagged `pages` run only then. The cases tagged `estimate` (the trade-in estimate tool, step 5a) need the live copy rebuilt by a chat-service with that step (their trade-in facts list the questions); their expected figures are worked out in `cases.py` from the base prices and the shop's answer percentages of 2026-12-25.

## Running it (phoneneed.se)

```bash
# 1. The cases from the live knowledge copy (read-only)
echo "BEGIN READ ONLY; COPY (SELECT \"sourceType\", title, body FROM \"ChatKnowledge\" WHERE \"tenantId\"='<tenant>' ORDER BY 1, 2) TO STDOUT WITH CSV HEADER; ROLLBACK;" \
  | ssh tradeloom-vps "docker exec -i tradeloom-postgres psql -U postgres -d tradeloom -q" > facts.csv
python3 cases.py facts.csv          # cases.json, cases.md

# 2. Bundle and copy into the running chat-service container (it runs as `node`: files in /tmp,
#    npm packages from the image's /app/node_modules)
node build.mjs
ssh tradeloom-vps "rm -rf /tmp/chat-eval && mkdir -p /tmp/chat-eval"
scp dist/run-eval.cjs cases.json tradeloom-vps:/tmp/chat-eval/
ssh tradeloom-vps "docker cp /tmp/chat-eval/. tradeloom-chat-service:/tmp/chat-eval/"

# 3. A pilot of a few cases (--only id,id), then the full run
#    (variant baseline = the model in use, v1 = the candidate)
ssh tradeloom-vps "docker exec -e NODE_PATH=/app/node_modules -w /tmp/chat-eval tradeloom-chat-service \
  node run-eval.cjs --tenant <tenant> --variant baseline --model claude-haiku-5-5 --reps 2 --out /tmp/chat-eval-out"

# 4. The results back
ssh tradeloom-vps "rm -rf /tmp/chat-eval-out && docker cp tradeloom-chat-service:/tmp/chat-eval-out /tmp/" && scp -r tradeloom-vps:/tmp/chat-eval-out out
```

The runner writes `out/<variant>/results.jsonl` (a row per case and repeat, with the answer, the
grades, tokens and the judge's reasons), `traces/` (every conversation with its searches) and
`errors.jsonl` (runs that produced nothing to grade). A rerun skips what is already in
`results.jsonl`. `out/`, `dist/`, `facts.csv`, `cases.json` and `cases.md` are not committed (they hold the shop's live data and contacts; `cases.py` builds them again). The container's copy is gone with the next
deploy; delete `/tmp/chat-eval` and `/tmp/chat-eval-out` on the server after a run.

A case passes when every fixed check passes and the judge finds the answer correct, grounded, in the
visitor's language and clear.

`--judge none` skips the judge (and its cost): `pass` is then the fixed checks only and the grade
fields are `null`, for grading the answers by hand (in a Claude Code session reading
`results.jsonl` against each case's reference). Hand grades are stricter on wording than the
judge and are not comparable one to one with judged runs.
