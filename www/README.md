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
- `SITE_URL` (env): the public origin. Without it the build leaves out everything that needs a full address: canonical links, share cards, structured data and the sitemap.
- `BASE_PATH` (env): the subfolder the host serves the site from.

## Sharing and search

`src/layouts/Base.astro` writes the head of every page: title, description, canonical link, Open Graph and X card tags. A page passes its own `title` and `description`. A docs page also has a `metaTitle` in its frontmatter, which is its title with enough context to stand alone in a search result.

- **Share cards:** every page has a 1200×630 PNG under `/og/`, drawn at build time by [Takumi](https://takumi.kane.tw) from the JSX in `src/lib/og/cards.tsx`, with the site's own fonts and colours. `src/pages/og/[...card].png.ts` lists them. The home page's card is also the default. The text that describes each card to people who can't see it is in `src/lib/og/alt.ts`.
- **Sitemap:** `@astrojs/sitemap` writes `sitemap-index.xml`. The 404 page is left out and marked `noindex`.
- **`robots.txt`:** allows everything and names the sitemap. Crawlers only read this file at the root of a host, so on GitHub Pages under `/claude-code-evals/` they never see it. Submit the sitemap to the search engine yourself, or use a custom domain.
- **Structured data:** `src/lib/schema.ts` describes the site on the home page, the two data files as a dataset on the results page, and the way down to each task and docs page.

`bun run check` also checks that every canonical link, share card and sitemap entry points at a file of the build, when `SITE_URL` is set.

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
| `src/lib/og/`, `src/pages/og/` | share cards |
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
