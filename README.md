# The Elekloader Shop's list

This repository holds the list of mods the [Elekloader Shop](https://elekloader.github.io/shop/) carries, and
the submission forms, the Shop interface and the reviewed Taktone snapshot.
[elekloader/elekloader](https://github.com/elekloader/elekloader) supplies the loader,
worker and packaging scripts.

| | |
|---|---|
| `catalog.json` | every mod in the shop: its author's repository, the release or commit, the file and its sha256 |
| `sections.json` | the shop's sections (pages of whole repositories, such as Splash & screens) |
| `optional.json` | opt-in groups (Modwerk's mods): listed in the shop only for someone who ticks the group's chip |
| `telos/` | each TELOS build's descriptor (stock bytes zeroed), so each card says whether its file loads from the TELOS store (`python -m elekloader.telos_ready --write-builds`; remade when the release's cores or TELOS change) |
| `platforms.json` | the platforms whose catalogs the shop collects (below, "Platforms"); the site doesn't read it yet |

## Put your mod in the shop

**This is the place to submit a mod.** Use the **[Submit a mod](../../issues/new?template=submit-mod.yml)** form. A bot checks your release with
elekloader's own tools, comments with the result and opens a pull request; an update to a mod you already have in the
shop merges by itself. The whole guide is [docs/SHOP.md](https://github.com/elekloader/elekloader/blob/main/docs/SHOP.md).

- To take a mod out: the **[Remove a mod](../../issues/new?template=remove-mod.yml)** form.
- To report a card's picture: the **[Report a picture](../../issues/new?template=report-picture.yml)** form.
- Newer releases of mods already listed come in by themselves once a day, unless the author opted out.

Please don't edit `catalog.json` by hand in a pull request unless a maintainer asks you to: the form's bot writes it in
the layout the checks expect.

## How it fits together

- `.github/workflows/mod-submission.yml` and `shop-updates.yml` check out elekloader's `main` and run its
  `packaging/submit_mod.py` and `packaging/shop_updates.py` on this `catalog.json`.
- `site/` is the shop's page: `index.html`, `style.css`, `app.js`, `splash.js`, `gif.js`, `telos.js` and
  `devices/` (the front page's pictures). **To change the site, change it here**: a merge to `main` deploys it, and
  nothing in elekloader's repository needs to change.
- `.github/workflows/check.yml` runs elekloader's unit tests on this list and this page for every pull request.
- `.github/workflows/pages.yml` builds the shop's own site, <https://elekloader.github.io/shop/>: the page in
  `site/` and this list, put together by elekloader's `packaging/build_web.py` (`--web`, through `ELEKLOADER_WEB`)
  with elekloader's engine, from a checkout of elekloader at the commit or tag in `elekloader.ref`. That file moves
  only for a new engine (a pull request here moves it). The site goes to the branch `gh-pages`, which Pages serves
  (one commit, replaced on every deploy). It runs on every push to `main`; the bots start it after their own merges.
- elekloader's `pages.yml` still reads this repository's `main` (its repository variable `SHOP_REPO`) for
  <https://elekloader.github.io/elekloader/>, and a merge here starts it with the secret `SITE_DISPATCH`: the bots'
  own merges start it themselves, and `site.yml` starts it for any other change to the list or to `site/` on `main`
  (the builder is built from this page too; or by hand:
  Actions > Redeploy the site).

## Platforms

The shop is growing into **OSMOS** (Open Source Mod Organization & Shop): one shop for several mod loaders, each
with its own repository, builder and maintainers. `platforms.json` lists them: each platform's devices, how a build
reaches the unit, where its way back to stock is described, where its builder lives, and the catalog feed it
publishes. elekloader is the first; dirtyloader (Dirtywave M8) is listed as planned.

`catalog.json` is elekloader's feed. A list may name its platform at its top (`"platform"`), and an item may name
its own; both default to `elekloader`, so the list as it is needs no change. A feed holds only its own platform's
items: an item of another platform belongs in that platform's feed. `.github/platforms_check.py` (run by
`check.yml`) checks `platforms.json`, and every item's platform and device against it. Nothing on the site changes
with this.

The list's history up to the move is kept: `git log catalog.json` goes back to the shop's first day in elekloader,
and `elekloader/elekloader#N` in the older messages are that repository's pull requests.

The list is part of elekloader and under the same licence, GPL-2.0-or-later. The mods it lists are their authors',
under their own licences.

## Taktone Core updates

The Taktone maintainer supplies versioned snapshots by pull request. There
is no scheduled update or deployment dependency on the Taktone repository.
The Shop and standalone builder both use the files under `site/taktone/`.

1. From a clean Taktone checkout, run
   `python3 tools/build_website.py --snapshot --out /path/to/shop/site/taktone`.
2. Review the source diff between the old and new commits in `snapshot.json`.
   Rebuild locally at the proposed revision to confirm the SHA-256 of
   `core.zip`. The ZIP contains source code, patch data and upstream notices.
   The container and codec code comes from Elekloader and Digikit, and
   the instruction decoder from DigiEmu. See the
   [Taktone credits](https://github.com/water-feature/taktone#acknowledgements).
3. Run `python3 /path/to/elekloader/packaging/taktone.py site` and
   `node --test tests/taktone.mjs` from the Shop checkout with Node 24.
   If memory requirements change, review the matching engine profiles first.
4. Submit both files together. Describe hardware testing and any limitations.
   Revert both files together to roll back.

For initial rollout, publish the Taktone snapshot source, merge the supporting
Elekloader changes and set `elekloader.ref` to the merged engine commit before
merging the Shop PR. Older engines retain the standalone converter link.

### Converter restrictions and shared patches

The submission tool reads `converter` and derives the CPU 2 badge from a
Taktone package that claims `cpu2` in `resources.names`. The generated
`shop/index.json` supplies the browse card. The loader also checks the
package itself when building. A badge alone cannot restrict a build.

Use a matching engine and catalog build. The Shop compares replacement
digests for identical literal data spans so a shared heap patch can pass
the card check. Missing digests, differing bytes and partial overlaps
still clash. Test the pair for each base OS with the converter selected.

### Local CPU 2 worker test

With Node 24 and a staged Shop, run the optional test once per Digitakt base OS. Use the same inputs for the CLI and worker. The linked input must be named `combined.syx` and contain the MNM Voices TKDN6 placeholder.

```sh
node tests/cpu2-worker.mjs "$SITE" "$DT" "$DN" "$BUILD/combined.syx" "$BUILD/out"
```

The test loads the staged worker conversion function and Pyodide from disk. It compares both receivers byte for byte with the CLI and checks the secondary length. Keep firmware and generated packages outside the repository.
