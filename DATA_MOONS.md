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

## Surface orientation

The renderer computes the pole and prime meridian for 26 moons from the IAU rotation series at the device time. It converts UTC to TDB, evaluates secular and periodic terms, and maps the resulting body axes into the same J2000 frame as the orbital vectors. The calculation runs when a moon is created and once per second thereafter in both Solar System views, including XR. The coefficients add about 6 kB before compression and ship with the application. [NAIF planetary constants](https://naif.jpl.nasa.gov/pub/naif/generic_kernels/pck/pck00011.tpc) · [NAIF leap seconds](https://naif.jpl.nasa.gov/pub/naif/generic_kernels/lsk/naif0012.tls)

Earth’s Moon uses the lunar periodic terms, so libration changes which features are visible around the limb. Phoebe follows its independent rotation. For Janus and Epimetheus the renderer keeps the IAU pole and points longitude zero toward Saturn in the equatorial plane. This approximates the orientation through their co-orbital swaps. While dated positions are loading or unavailable, the other synchronously rotating moons use the same geometric rule with their displayed parent. Hyperion and Nereid have no rotation solution in this kernel. The object sheet identifies the method in use.

Surface assets have their own coordinate conventions. The lunar imagery has longitude zero at its centre. The stored Europa and Ariel maps each have longitude zero at the seam. The five large Uranian moons were cross-checked against the south-polar Voyager maps in USGS Atlas I-1920. Phobos and Deimos retain their native terrain and UVs, with a rigid rotation fitted to the body-fixed reference shapes. Mimas is approximately aligned to the Cassini mosaic, including Herschel crater. Geographic accuracy on other surfaces depends on their source map. [NASA CGI Moon Kit](https://svs.gsfc.nasa.gov/4720/) · [USGS Europa mosaic](https://planetarymaps.usgs.gov/cgi-bin/mapserv?map=/maps/jupiter/europa_simp_cyl.map&service=WMS&request=GetCapabilities) · [USGS Ariel photomosaic](https://asc-planetarynames-data.s3.us-west-2.amazonaws.com/ariel_I-1920_300dpi.pdf) · [Phobos shape](https://naif.jpl.nasa.gov/pub/naif/generic_kernels/dsk/satellites/phobos_2014_09_22.cmt) · [Mars Express Deimos shape](https://naif.jpl.nasa.gov/pub/naif/MEX/kernels/dsk/DEIMOS_K005_THO_V02.BDS) · [USGS Herschel coordinates](https://planetarynames.wr.usgs.gov/Feature/2478)

Regenerate the bundled coefficients with `node scripts/import-moon-orientation.mjs`. An optional local kernel path can be supplied for offline builds. The importer validates the source checksum. The regression fixtures use independent CSPICE body-to-J2000 transforms.

The module exports `solarMoons`, `moonsForPlanet(parentId)`, `findMoon(id)` and `moonCatalogMetadata`. English names and descriptions are the default; Italian is loaded through the application's explicit language setting.
