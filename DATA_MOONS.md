# Solar System moon catalogue

`src/moons.js` contains 28 selected natural satellites: Earth's Moon; Phobos and Deimos; Amalthea and the four Galilean satellites; eleven Saturnian satellites; Uranus's five large satellites; and Larissa, Proteus, Triton and Nereid. This curated selection is not a complete list of known moons. Mercury and Venus have no entries.

The catalogue was checked on 11 September 2026 against NASA/JPL Solar System Dynamics:

- [Planetary Satellite Physical Parameters](https://ssd.jpl.nasa.gov/sats/phys_par/): volume-equivalent mean radii in kilometres, including estimates for irregular bodies.
- [Planetary Satellite Mean Elements](https://ssd.jpl.nasa.gov/sats/elem/): semimajor axes in kilometres and the table's mean orbital period `P` in days. Earth and most major satellites use the table's J2000 epoch; Nereid uses its listed 2020 epoch.

`periodDays` copies the fitted mean-elements table's `P`, not an independently calculated sidereal period. `periodKind` records this distinction. Periods are positive; Phoebe and Triton have a separate `retrograde` flag. The source URLs accompany every object. Physical measurements and display coordinates use separate fields.

## Time-dependent positions

The combined map and Solar System use geometric vectors from each parent planet’s centre to its moons. Weekly files store J2000/ICRF Cartesian positions and velocities in kilometres and kilometres per second. Cubic Hermite interpolation gives positions for the device clock, updated once per second. The direction sets the marker and the instantaneous orbital plane sets its guide. Display lanes compress separation to keep small satellites selectable. The object sheet gives the physical centre-to-centre distance and UTC instant.

The browser requests one file per week, starting each Monday at 00:00 UTC. If the file is unavailable, the map labels the placement schematic and retries. The Pages build prepares eight weeks of coverage and runs on the first and fifteenth of each month. The initial committed interval covers 30 November 2026 through 24 January 2027 inclusive.

The generator reads byte ranges from NASA/JPL kernels, extracts polynomials for the covered interval, converts UTC to TDB, and subtracts each parent planet’s barycentric state in the same satellite solution. Sample spacing varies from 30 minutes for Phobos to a day for slow satellites. Before writing any week, the builder compares the interpolated position against a separate kernel evaluation at every interval midpoint. Its acceptance threshold is a vector error below 0.2% of the planet–moon distance at each checked midpoint. [JPL satellite ephemerides](https://ssd.jpl.nasa.gov/sats/ephem/)

To prepare local coverage, run `python scripts/import-moon-ephemerides.py` in a Python environment with Astropy 6 or 7 and jplephem 2.24. The optional `--start YYYY-MM-DD` selects a different interval and `--cache DIRECTORY` reuses downloaded kernel excerpts.

The module exports `solarMoons`, `moonsForPlanet(parentId)`, `findMoon(id)` and `moonCatalogMetadata`. English names and descriptions are the default; Italian is loaded through the application's explicit language setting.
