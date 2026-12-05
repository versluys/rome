# River facts behind the geography-override map notes

QA / Balance, for issue #25. Checked 2026-12-05.

## Result: 5 confirmed, 2 corrected, 0 unconfirmed

**Where the sources came from.** QA's sandbox could not reach any source site: the network proxy refused USACE, USGS, Forest Service, Park Service, state sites and encyclopedias with HTTP 403, and the session had no web search tool. A Lead session with web search then checked all seven facts on 2026-12-05 and posted the sources, quotes and links on PR #49: https://github.com/versluys/rome/pull/49#issuecomment-7443476123 . The table below is copied from that comment. QA could not open the links itself, so the quotes are as the Lead session recorded them. Anyone with web access can spot-check them from the links.

Corrections for facts 6 and 7 are posted on #22: https://github.com/versluys/rome/issues/22#issuecomment-7443476348

## How the game differs (Eric's overrides)

Eric's comment on #25: "Confirm all facts. The rivers are fully navagable to ensure access to inner factions." The facts below describe our world. The game changes them on purpose, as recorded in ROADMAP.md under Geography overrides:

- **Willamette:** fully navigable from the sea. Willamette Falls at Oregon City does not exist in the game, so no locks are needed.
- **Columbia and lower Snake:** fully navigable from the sea to Lewiston, Idaho. The Cascade Rapids, Celilo Falls, the Long Narrows at The Dalles and the lower Snake rapids do not exist in the game. The Columbia River bar stays as it is.
- **Snake above Lewiston:** boats stop at Lewiston. Hells Canyon stays as it really is.

These facts are only for the "In our world, ..." map notes.

## Facts

Status key: **confirmed** (a source states it), **corrected** (a source gives a different value, shown), **unconfirmed** (no source found).

| # | Fact as cited | Status | Source and exact words |
|---|---|---|---|
| 1 | Lewiston, Idaho is about 465 river miles from the Pacific. | confirmed | U.S. Army (Corps of Engineers story on Lower Granite Lock and Dam): "465-mile navigable waterway stretching from the Pacific Ocean to the confluence of the Snake and Clearwater rivers." https://www.army.mil/article/287558/lower_granite_lock_and_dam_marks_50_years_on_the_snake_river . Also Northwest Power and Conservation Council: "465 miles from the ocean." https://www.nwcouncil.org/reports/columbia-river-history/Navigation |
| 2 | Barges reach Lewiston through eight dams with navigation locks, four on the lower Columbia and four on the lower Snake. | confirmed (weakest source, see below) | Northwest Power and Conservation Council: "the four dams of the lower Columbia and four dams of the lower Snake all have navigation locks." https://www.nwcouncil.org/reports/columbia-river-history/Navigation . Port of Lewiston: "four on the Columbia River and four on the Snake River." https://portoflewiston.com/?p=10213 |
| 3 | The Willamette Falls locks at Oregon City ran from 1873 to 2011. | confirmed, with a wording note | Corps of Engineers, Portland District: "Constructed in 1873"; in 2011 the Corps "closed the Locks to vessel traffic" because of "life safety concerns." https://www.nwp.usace.army.mil/Media/News-Releases/Article/4266826/usace-releases-official-story-map-for-willamette-falls-locks/ . Oregon Encyclopedia: opened in 1873; "closed in 2008, reopened in 2009, and again closed in 2011." https://www.oregonencyclopedia.org/articles/willamette_falls/ |
| 4 | Celilo Falls was drowned by The Dalles Dam in 1957. | confirmed | Northwest Power and Conservation Council: "Celilo Falls disappeared under the water behind The Dalles Dam in 1957." https://www.nwcouncil.org/history/CeliloFalls/ . National Park Service, quoting a witness: "In March 1957, when The Dalles Dam was built." https://www.nps.gov/articles/000/dams-on-the-columbia-river.htm |
| 5 | The Cascade Rapids were drowned by the Bonneville reservoir by 1938. | confirmed | Northwest Power and Conservation Council: "The rapids and most of the locks were flooded in 1938 when water rose behind Bonneville Dam about five miles downstream." https://www.nwcouncil.org/reports/columbia-river-history/cascadelocks/ . Corps of Engineers, Northwestern Division: "The first powerhouse, spillway, and navigation lock were completed in 1938." https://www.nwd.usace.army.mil/Fact-Sheets/Article/3485127/bonneville-dam-and-lake-bonneville/ |
| 6 | Sutter Buttes are 2,122 ft high. | **corrected: 2,117 ft** | California State Parks: "South Butte, the highest peak, is 2,117 feet above sea level." https://www.parks.ca.gov/pages/23452/files/SButtesClassificationNaming3-8-05.pdf . USGS: the spires "tower 2,000 feet above the farms and fields of California's Great Valley." https://pubs.usgs.gov/fs/2011/3024/ (height above the valley floor, not above sea level, so it does not conflict). |
| 7 | Hells Canyon is about 7,900 ft deep, the deepest gorge in North America. | **corrected: 7,993 ft, and "deepest river gorge"** | Forest Service, Hells Canyon National Recreation Area: "The deepest river gorge in North America." https://fs.usda.gov/r06/wallowa-whitman/recreation/hells-canyon-national-recreation-area . The Forest Service page gives no depth figure. Oregon Encyclopedia (Oregon Historical Society): "7,993 feet." https://www.oregonencyclopedia.org/articles/hells-canyon/ |

## Weak points

- **Fact 2 has the weakest sourcing.** It rests on the Northwest Power and Conservation Council (a regional agency set up by Congress and the four Northwest states) and the Port of Lewiston, which promotes the waterway. The Corps district pages did not load for the Lead check. The Corps does publish a fact sheet for each of the eight dams (Bonneville, The Dalles, John Day, McNary on the Columbia; Ice Harbor, Lower Monumental, Little Goose, Lower Granite on the Snake). Checking that each sheet lists a navigation lock would put this fact on a primary source.
- **The fact 7 depth figure is not from a federal source.** The Forest Service gives the superlative but no number. The 7,993 ft figure comes from the Oregon Encyclopedia only.
- **Fact 3 wording.** The locks also closed from 2008 to 2009. "Ran from 1873 to 2011" holds, but the safest note says when they opened and when they closed for good.

## Map note wording

Suggested wording from the Lead check, to match the sources:

- Willamette Falls locks: "opened in 1873; closed to boats in 2011 for safety."
- Sutter Buttes: "about 2,100 ft".
- Hells Canyon: "nearly 8,000 ft deep, the deepest river gorge in North America."
