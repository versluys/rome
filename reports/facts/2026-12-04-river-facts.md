# River facts behind the geography-override map notes

QA / Balance, for issue #25. Checked 2026-12-05.

## Result: nothing confirmed yet

Every fact below is **unconfirmed**. This session had no web search tool, and the network policy refused every source host QA tried (HTTP 403 on the proxy CONNECT tunnel). No source was read, so no fact can be marked confirmed or corrected. QA did not mark anything confirmed from memory.

Hosts tried on 2026-12-05, all refused by the proxy:

| Host | Result |
|---|---|
| www.usace.army.mil, www.nwp.usace.army.mil (Portland District), www.nww.usace.army.mil (Walla Walla District) | refused |
| www.usgs.gov, pubs.usgs.gov, waterdata.usgs.gov, edits.nationalmap.gov (USGS place names) | refused |
| www.fs.usda.gov (Forest Service), www.nps.gov, www.blm.gov | refused |
| www.oregon.gov, www.oregonlegislature.gov, www.oregonencyclopedia.org | refused |
| www.portoflewiston.com, critfc.org (Columbia River Inter-Tribal Fish Commission) | refused |
| en.wikipedia.org, www.britannica.com, web.archive.org | refused |

Only api.github.com and registry.npmjs.org answered. Neither holds these facts.

**What this means for the map notes.** ROADMAP.md, Geography overrides item 6, says any fact used in a map note is confirmed by QA first. None of these facts passes that bar yet. No map note or doc should present them as fact until a session with source access fills in this table.

## How the game differs (Eric's overrides)

Eric's comment on #25: "Confirm all facts. The rivers are fully navagable to ensure access to inner factions." The facts below describe our world. The game changes them on purpose, as recorded in ROADMAP.md under Geography overrides:

- **Willamette:** fully navigable from the sea. Willamette Falls at Oregon City does not exist in the game, so no locks are needed.
- **Columbia and lower Snake:** fully navigable from the sea to Lewiston, Idaho. The Cascade Rapids, Celilo Falls, the Long Narrows at The Dalles and the lower Snake rapids do not exist in the game. The Columbia River bar stays as it is.
- **Snake above Lewiston:** boats stop at Lewiston. Hells Canyon stays as it really is.

The facts matter because each map note says "In our world, ..." and then states one of them.

## Facts

Status key: **confirmed** (a source states it), **corrected** (a source gives a different value, shown), **unconfirmed** (no source read; reason given).

| # | Fact as cited | Status | Reason | Source that would settle it |
|---|---|---|---|---|
| 1 | Lewiston, Idaho is about 465 river miles from the Pacific. | unconfirmed | No source reachable. | U.S. Army Corps of Engineers (USACE) Walla Walla District, lower Snake River navigation pages (https://www.nww.usace.army.mil/), or the USACE navigation charts for the Columbia-Snake system, which mark river miles. The Port of Lewiston (https://www.portoflewiston.com/) also publishes the figure but is a promoter, not a primary source. |
| 2 | Barges reach Lewiston through eight dams with navigation locks, four on the lower Columbia and four on the lower Snake. | unconfirmed | No source reachable. | USACE Portland District (https://www.nwp.usace.army.mil/) for the Columbia dams and USACE Walla Walla District (https://www.nww.usace.army.mil/) for the Snake dams. The check should name all eight dams and confirm each has a working navigation lock. |
| 3 | The Willamette Falls locks at Oregon City ran from 1873 to 2011. | unconfirmed | No source reachable. | USACE Portland District, Willamette Falls Locks page (https://www.nwp.usace.army.mil/, under Locations, Willamette Valley). The check should give the opening date and the date the Corps closed the locks, and the reason. |
| 4 | Celilo Falls was drowned by The Dalles Dam in 1957. | unconfirmed | No source reachable. The Storyteller's earlier check did not record a source in the pitch. | USACE Portland District, The Dalles Lock and Dam page (https://www.nwp.usace.army.mil/), or the Columbia River Inter-Tribal Fish Commission (https://critfc.org/). The check should give the date the reservoir covered the falls. |
| 5 | The Cascade Rapids were drowned by the Bonneville reservoir by 1938. | unconfirmed | No source reachable. The Storyteller's earlier check did not record a source in the pitch. | USACE Portland District, Bonneville Lock and Dam page (https://www.nwp.usace.army.mil/). The check should give the year the reservoir filled. |
| 6 | Sutter Buttes are 2,122 ft high. | unconfirmed | No source reachable. The Storyteller's check used Wikipedia, which the issue asks QA to replace with an authoritative source. | USGS place names (GNIS, https://edits.nationalmap.gov/apps/gaz-domestic/public/search/names) or the USGS topographic map for South Butte, the highest peak. Published heights for South Butte differ by a few feet between sources, so the note should quote one source and say "about". |
| 7 | Hells Canyon is about 7,900 ft deep, the deepest gorge in North America. | unconfirmed | No source reachable. The Storyteller's check used Britannica. | Forest Service, Hells Canyon National Recreation Area (https://www.fs.usda.gov/, Wallowa-Whitman National Forest). The check should quote the depth figure and the exact superlative the Forest Service uses. |

## Wording risks for whoever checks next

These are not findings. They are points where QA expects the cited wording might not match a source, and the next check should look at them closely.

- **Fact 7, the superlative.** "Deepest gorge in North America" is a strong claim. Other canyons are sometimes put forward as deeper depending on how depth is measured (rim to river, peak to river). If the Forest Service wording is narrower, for example "deepest river gorge", the map note should use the source's exact words.
- **Fact 7, the figure.** The depth is measured from a peak on the rim to the river. Check whether the source gives a figure close to 7,900 ft or a different one, and quote that number.
- **Fact 6.** As above, heights for South Butte vary slightly by source and survey date.
- **Fact 3.** "Ran from 1873 to 2011" should be checked against how the Corps describes 2011: closed, placed in non-operational status, or something else. The note should match.

## Next step

A session with source access (web search, or a network policy that allows the USACE, USGS and Forest Service hosts above) needs to fill in this table: status, source link, and the exact quote or figure for each fact. No correction has been posted on #22 because no source was read, so nothing is known to be wrong.
