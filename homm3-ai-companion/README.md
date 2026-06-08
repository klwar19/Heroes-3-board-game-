# HoMM3 Board Game AI Companion

A standalone static companion app for running a *Heroes of Might and Magic III: The Board Game* AI enemy at the table.

## What It Does

- Plans AI hero map movement using the solo-rule priority order with clickable tile slots.
- Includes wiki-derived presets for Starting, Far, Near, and Center tiles.
- Recommends combat activations, movement, target choice, AI card draw, and spell timing.
- Tracks resource income and checks printed town/build costs.
- Ships a searchable community-wiki catalog for units, heroes, spells, abilities, artifacts, AI cards, and war machines.

This is a rules assistant, not a replacement for the physical cards, mission book, or official rulebook.

## Local Use

Open `index.html` directly in a browser, or serve it locally:

```bash
npm run serve
```

Then open:

```text
http://127.0.0.1:4174
```

Run the rules tests:

```bash
npm test
```

Refresh the local wiki catalog:

```bash
npm run sync:wiki
```

The catalog is generated from `Mirzipan/Homm3_BG_Database`, which powers the community wiki. Use the physical cards and current scenario book as final authority.

## GitHub Pages

The repository includes a GitHub Actions workflow at:

```text
.github/workflows/homm3-ai-companion-pages.yml
```

After pushing this repo to GitHub:

1. Open the repository on GitHub.
2. Go to `Settings -> Pages`.
3. Set `Build and deployment` source to `GitHub Actions`.
4. Run the `Deploy HoMM3 AI Companion` workflow, or push to `main`/`master`.

The app will deploy as the repository's GitHub Pages site:

```text
https://<owner>.github.io/<repo>/
```

If you want this app to have a completely separate Pages URL from another project, put the `homm3-ai-companion` folder in its own GitHub repository and keep the same workflow.
