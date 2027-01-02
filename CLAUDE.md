# Wave Research — notes for Claude sessions

A personal research dashboard for one academic (their profile is `config/researcher.toml`). It is a
static site with no build step, published by GitHub Pages from the branch
**`claude/brave-lovelace-aoxspk`**, folder `/`. A GitHub Action refreshes `data/` every morning.

## Ground rules

- **Branch.** Work on and push to `claude/brave-lovelace-aoxspk`; it *is* the published site, and the
  owner has asked for updates to go straight to it. No pull requests unless asked. Never force-push.
  If a push is rejected: `git fetch origin claude/brave-lovelace-aoxspk && git merge --no-edit FETCH_HEAD`,
  then push again. Conflicts in generated files under `data/` are resolved by keeping the newer file.
- **Commits.** A plain description of the change, ending with
  `Co-Authored-By: Claude <noreply@anthropic.com>`. No model names anywhere in the repository.
- **Public.** The site and everything in `data/` can be read by anyone. Nothing private goes in. The
  owner's email address is never written into the repository or sent to an outside service.
- **Secrets** live in GitHub Actions secrets (`ANTHROPIC_API_KEY`). Never in files; never asked for in chat.
- **No explaining relevance.** Everything shown is relevant; never write why a paper or call relates to
  the owner's work ("close to your…", "relevant to…"). Say what it is and what it found or offers.
- **Terse.** The owner reads this on a phone and has asked for no long paragraphs: one short sentence
  per field. The word limits are in `scripts/wave/claude.py` under "Brevity" and apply to anything you write.
- **Outside services** get a generic client name (see `scripts/wave/util.py`), never the owner's name.

## Map

| Where | What |
| --- | --- |
| `config/researcher.toml` | Profile, career stage, interests, thresholds |
| `config/schemes.json` | Watch-list of recurring funder schemes that have no feed; `"sector": "industry"` marks industry money |
| `config/success_rates.json` | Published success rates shown on the funding cards, each with its source |
| `scripts/update.py`, `scripts/wave/` | The pipeline: `profile`, `citations`, `papers`, `grants`, `alerts` |
| `scripts/seed_tools.py` | The hand tools: screen and review funding calls, write money figures and paper summaries, add schemes (merged by slug) |
| `data/*.json`, `data/cache/` | Generated data and the pipeline's memory |
| `index.html`, `assets/`, `sw.js` | The interface (vanilla ES modules). Bump `CACHE` in `sw.js` when you change it |
| `.github/workflows/update.yml` | The 05:17 UTC job: fetches and scores. With `[claude] use_api = false` (the owner's choice) it makes no API calls; new calls wait for the agent pass |

Before pushing interface changes: `node --check` each file in `assets/js`, serve the folder
(`python -m http.server`) and look at it 390–440 px wide, light and dark. The page must never scroll sideways.

## The daily agent pass

A scheduled session runs this once a day, after the GitHub Action. The Action does the routine
fetching; the agent does what a script cannot, **and all the Claude work by hand**: the owner asked
for reviews, money figures and paper summaries to be done in this session, not through the paid API
(`[claude] use_api = false`). Aim to finish in about thirty minutes; if a step fails, skip it and say so.

1. **Sync and check.** Check out the branch and pull. The scripted job should have run this morning:
   `generated_at` in `data/grants.json` and `data/papers.json` should be today, and `ai.errors` in
   `data/grants.json` empty. If not (and if GitHub tools are available, read the last "Update data"
   run's log), fix the cause when it is small, otherwise report it.
2. **Funding — the main job.** First review by hand whatever the job left waiting
   (`counts.awaiting_review`, the `unreviewed` list), with `python scripts/seed_tools.py`:
   `export-triage F` → keep or drop each call, with a reason of at most 12 words → `import-triage F`;
   `export-analysis D` → write `D/<id>.json` for each brief, following `D/_system.md` and
   `D/_schema.json` → `validate-analysis D` → `import-analysis D`; then `python scripts/update.py grants`;
   then `export-money F` → write each figure → `import-money F`. Then read `data/grants.json` and
   `config/schemes.json`, and search the web
   for opportunities the feeds miss or have out of date: funders without feeds (Royal Society,
   Leverhulme, Royal Academy of Engineering, ICE, Lloyd's Register Foundation, ONR Global, ARIA,
   Supergen ORE, ERC and MSCA work programmes, bilateral and travel schemes), NERC schemes and
   highlight topics, the wave-forecasting world (Met Office, ECMWF, Copernicus Marine / Mercator
   Ocean, National Oceanography Centre, ESA, EUMETSAT), and industry money (developer programmes such
   as the Carbon Trust Offshore Wind Accelerator and Floating Wind JIP tenders, EMEC's offshore wind R&I
   calls, Catapult placements, Knowledge Transfer Partnerships, Innovate UK competitions where a
   university is a funded partner, the Lloyd's of London Foundation and Lloyd's Register Foundation);
   new calls on waves, spectral wave modelling
   and forecasting, nonlinear wave interactions, offshore and marine energy, coastal and ocean
   engineering, fluid mechanics, digital twins and scientific machine learning, and pages the script could not read (listed under `sources` and in
   the Action log). Keep only what passes **both** tests in `scripts/wave/claude.py`: research topic
   *and* career stage (early-career lecturer, PhD 2022). Purely AI/ML calls are not wanted.
   - A changed date or status on an existing scheme: correct its `note` in `config/schemes.json`.
   - A new scheme worth showing: research it properly from the funder's own pages, write it in the
     catalogue format `seed_tools.py import-schemes` reads (see that function for the fields: `slug`,
     `title`, `funder`, `url`, `status`, `opens`, `closes`, `typical_cycle`, `recurrence`, `analysis`,
     `source_urls`), import it, then run `python scripts/update.py grants` to rebuild the page data.
     Never invent a date; leave it empty and say what to check. Give industry money `"sector": "industry"`.
   - Money and odds: every card leads with what one award brings and a rough success rate. When a
     selected call has no rate in `config/success_rates.json`, look for the funder's own published
     figures (applications against awards, with the period) and add an entry with its source. Never
     estimate one; without a published figure the card says so.
3. **Papers.** Summaries by hand: `python scripts/seed_tools.py export-bullets F` → two bullets per
   paper (three when there is a second real result), at most 12 words each: what was done, then what
   was found, never why it is relevant → `import-bullets F`. Look over the new papers: if one is not
   about water waves or the owner's fields, find why it scored and fix the profile
   (`[interests.avoid]`, `[interests.context]`) rather than hiding it. Then pick at most two worth the
   owner's time today; one line each on what the paper did and found.
4. **Record.** Run `python scripts/update.py profile citations`. Google Scholar often refuses
   GitHub's servers but may answer here, which refreshes the headline numbers.
5. **Briefing.** Write `data/briefing.json` — it appears at the top of the Today screen for four days.
   **Findings only**: funding first (a new call, a deadline, a changed date), then at most two papers
   worth reading. No housekeeping, no notes about what you did, no citation or profile statistics.

   ```json
   {"generated_at": "2026-11-23T06:50:00Z", "by": "Claude (agent pass)",
    "headline": "At most eight words",
    "items": [{"kind": "funding | deadline | paper", "important": true,
               "title": "At most ten words", "text": "One sentence, at most 22 words.",
               "url": "#funding/<id>, #papers/<id> or an https link"}]}
   ```

   One to four items, most important first; if there is nothing worth saying, write an empty list.
   Link a paper as `#papers/<id>` (its id in `data/papers.json`): it opens on its card, where it can be
   read and saved, and the papers step keeps it in the feed while the briefing shows it.
   `important: true` only for funding that needs action within a fortnight or a new call that fits strongly.
6. **Publish.** Commit and push. Finish with a short message whose **first line** is the one thing the
   owner should know about **funding** — a strong new call, or a deadline within fourteen days — or
   "No funding news today." The owner wants notifications about funding only: send a push
   notification (if you have such a tool) only on days with a funding item that needs action, and
   never for papers, citations or housekeeping.
