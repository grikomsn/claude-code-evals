# Website

The showcase and docs for claude-code-evals. Static output: Astro, React, shadcn and [EVA-UI](https://www.ff.bio/ui/evangelion).

```shell
bun install
bun run dev      # http://localhost:4321
bun run check    # type check, production build, internal links
bun run preview  # serve the built site from dist/
```

Needs Node 22.23 or later and Bun.

## Data

Everything comes from `../data/full.json`, read at build time in `src/lib/data.ts`. Rankings, the verdict and the sentences around them are worked out from it, so a new export only needs a rebuild. The build stops if the file's totals don't match its runs. The "preliminary" banner disappears when `status` is `final`.

`cost_usd: null` is shown as "Claude plan". A passing run that still lists a failure is marked, because the harness should never produce one.

## Settings

- `src/lib/site.ts`: site name and the public address of the repo.
- `SITE_URL` (env): the public origin, for canonical links.
- `BASE_PATH` (env): the subfolder the host serves the site from.

## Deploy

`.github/workflows/pages.yml` checks and builds the site, then deploys it to GitHub Pages at <https://grikomsn.github.io/claude-code-evals/>. It runs on pushes to `main` that touch `www/` or `data/full.json`; pull requests are only checked. The repo setting Pages > Source must be "GitHub Actions".

To build exactly what is deployed:

```shell
SITE_URL=https://grikomsn.github.io BASE_PATH=/claude-code-evals bun run check
```

## Where things are

| Path | What |
|---|---|
| `src/pages/` | pages; the docs are MDX in `src/pages/docs/` |
| `src/components/site/` | this site's own components |
| `src/components/evangelion/` | EVA-UI source from its registry, unchanged except `fonts.ts` |
| `src/styles/global.css` | colour tokens and type |

## EVA-UI pieces in use

| Piece | Where | What it shows |
|---|---|---|
| System map | landing page (`Decision.astro`) | the candidates round `claude -p`, with the rule's verdict on each |
| Chamber cards | landing page on phones, task pages | the same verdicts; on a task page, whether all, some or no runs passed |
| Meter, seven-segment digits | landing page (`Comparison.astro`) | pass rate with one cell per run, cost, median time |
| Level bars | tasks page | runs solved per task |
| Tabs, table, stat tiles | results page | the numbers by model and the totals |
| Episode card, monolith cards | page heads, "How a run works" | section titles and step numbers |
| Alert | docs, landing page | warnings and limits (`Callout.astro`) |
| Segmented control, badges, buttons | runs list, links | filters and states |
| Status plate, emergency hex | footer and banner, 404 page | data status |

The verdict on each candidate comes from `src/lib/verdict.ts`: approved for the pick, pending when its pass rate can't be told apart from the best one, rejected when it is behind by more than chance. The system map only hydrates on screens wider than 860px.

Add more EVA-UI pieces with `bunx shadcn add @eva/NAME`, and answer no when it asks to overwrite `fonts.ts`. `EvaShell` is rendered on the server around every page in `src/layouts/Base.astro`. Its CSS reaches React islands but its React context doesn't, so an island that calls `useEvaTheme()` needs its own provider if the theme ever changes from `original`.

Fonts are self-hosted. New kanji may need another slice in `src/styles/mincho.css`.

EVA-UI is MIT. Font and code licences are in `public/licenses.txt`.
