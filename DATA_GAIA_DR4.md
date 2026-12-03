# Gaia DR4 in the atlas

The sky view reads positions and G-band photometry from the high-quality DR4 main source table, `gaiadr4.gaia_source`. The table gives ICRS directions at epoch J2017.5. DR4 also contains lower-quality detections, epoch observations, spectra and auxiliary products outside this view. [ESA DR4 documentation](https://gea.esac.esa.int/archive/documentation/GDR4/) · [Archive table schema](https://gaia.aip.de/metadata/gaiadr4/gaia_source/)

## What loads in the browser

| View | Data origin | Coverage |
| --- | --- | --- |
| Wide sky | Static site | 3,722 sources with mean G ≤ 5.5 across the sky |
| Field radius ≤ 20° | Static site | Visible regions of 72 tiles, complete through G = 8 together with the overview. The all-sky selection has 61,430 sources |
| Field radius ≤ 2° | Static site, for two fields | A 0.5° cone centred at RA 83.82°, Dec −5.39° in Orion and another at RA 266.4051°, Dec −28.9362° around the Galactic Centre. Each includes the 1,500 brightest rows with measured G |
| Field radius ≤ 2°, any direction | ESA archive | One cone query for up to 1,500 sources with measured G, ordered by brightness. Zooming further narrows the selection |
| Optional combined-map comparison | Static site | 6,595 sources with mean G ≤ 6, checked against the NASA-hosted catalogues |

The wide overview is about 637 KiB before HTTP compression. A worker filters by angular distance, fetches two regional tiles at a time and cancels superseded views. Its cache retains the overview, up to 32 regional or deep tiles, and three recent live-query results. The renderer uses one point batch for up to 12,000 sources, or 6,000 at low quality. A cone that contains more sources than the display budget retains the brightest ones.

The public ESA endpoint returned CSV directly when tested on 3 December 2026. Its response lacked the cross-origin permission required for JavaScript on GitHub Pages. When the automatic request fails, open **Deeper archive field → Open field CSV**, save the response and use **Display archive CSV**. This works anywhere in the sky and keeps the selected file on the device. Archive fields have a 1 MiB transfer/import budget. The import checks the DR4 designation, epoch and exact string identifier for each row. Importing another file replaces the previous imported field. Leaving the Gaia sky releases the worker and its in-memory data. [ESA archive](https://gea.esac.esa.int/archive/) · [ARI Heidelberg TAP](https://gaia.ari.uni-heidelberg.de/tap.html)

## Comparison with Hipparcos

The atlas keeps the Gaia source ID as a decimal string qualified by release. The comparison follows probable links from `gaiadr4.dr3_neighbourhood` in both directions. Each accepted association has a unique probable counterpart in both releases and an unambiguous Hipparcos-2 match with a single neighbour. The earlier G ≤ 6 Hipparcos evidence is retained in `scripts/data/dr3-hip-associations.json`, with the originating snapshot commit and digest. Its magnitude limit also limits which older associations can be verified. [DR4 neighbourhood schema](https://gaia.aip.de/metadata/gaiadr4/dr3_neighbourhood/)

In the current snapshot, 4,784 DR4 sources enrich existing NASA entries, 60 enter as additional sources and 1,751 are withheld for review. Released positions, photometry, uncertainties and identifiers remain available under their respective catalogues. For the positional collision check, the importer’s comparison code projects proper motions to J2000 where both components are available and tests a 5 arcsecond radius. Positional proximity alone leaves a source unresolved. The angular sky uses the measured DR4 position. An inverse-parallax distance estimate requires positive parallax and uncertainty, at most 20% relative uncertainty, RUWE ≤ 1.4 and a clear DR4 astrometric reliability flag.

## Refreshing the static snapshot

From the repository root, run the following commands with Python 3 and the project’s Node environment. The importer downloads a magnitude-limited selection, validates its independent archive count and fetches cross-release links in batches of 200 IDs. Public archive availability affects regeneration. The production build and test suite use the committed data.

```sh
python3 scripts/import-gaia-dr4.py
npm run audit:gaia
npm test
npm run build
```

The reproducible cross-match report is `public/catalog/gaia-match-audit.json`. It includes input hashes, accepted identifiers, withheld candidates and the reasons for withholding them. The 72 regional tiles use 30° bins in right ascension and declination. Source data credit goes to ESA/Gaia/DPAC. [Gaia credits](https://www.cosmos.esa.int/web/gaia/credits)
