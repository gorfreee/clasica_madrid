# Google organic search recovery — incident record

- **Project:** Clásica Madrid · https://clasicamadrid.com · `gorfreee/clasica_madrid`
- **Incident onset:** 2026-09-27 (GSC reporting date).
- **Status:** Open; sustained visibility loss confirmed through 2026-12-04.
- **Evidence baseline:** 2026-12-06 (GSC, PostHog, public HTTP and catalogue audit).
- **Implementation baseline:** 2026-12-07; SEO-01–11 merged. Final combined CI passed; Cloudflare check successful; independent production verification and Google recrawl/recovery pending.

## 1. Executive summary

Clásica Madrid consolidates fragmented official classical music event information into a consistent, searchable, attributable catalogue. See [PROJECT_CONTEXT.md](../PROJECT_CONTEXT.md), [AGENTS.md](../AGENTS.md), [data-model.md](data-model.md) and [analytics.md](analytics.md).

Google organic visibility collapsed on September 27 during the September spam update and has not materially recovered, including after the November core update. GSC and PostHog independently corroborate the drop. Same-URL and same-query comparisons support an actual ranking loss; the reported indexed count did not drop at onset. Later net indexing stagnation and reduced crawl activity are related but distinct problems. Algorithmic demotion is the leading hypothesis, not a confirmed spam classification or penalty.

| Baseline indicator | Before incident | Latest verified pre-intervention evidence |
|---|---:|---:|
| GSC clicks/day | 44.70 (Sep 7–26) | 1.43 (Nov 7–Dec 4) |
| GSC impressions/day | 840.10 | 49.54 |
| GSC indexed / known URLs | 740 / 1,096 (Sep 26) | 744 / 1,472 (Nov 30) |
| Crawl requests/day | 153 (Sep 20–26) | 66.68 (Nov 8–Dec 5) |
| Submitted sitemap coverage | — | 730 indexed / 1,252 reported (Nov 30) |

**Start here for the next investigation:**

1. Read [implemented interventions](#4-implemented-interventions) and [next investigation](#7-next-investigation--evidence-before-speculative-changes) before proposing changes. Do not reopen completed diagnostic tasks or reimplement SEO-01–11.
2. First confirm the actual production deployment and live SEO behavior; then establish a post-deployment GSC/URL Inspection baseline. No post-batch search outcome has been measured.
3. Preserve the December 6 evidence in section 2 and the fixed comparison cohorts; collect fresh data rather than treating historical catalogue sizes, crawl counts or URL states as current.
4. Distinguish observed facts, owner reports, PR-reported build results, hypotheses, and Google outcomes. GitHub CI/Cloudflare checks do not prove Google recrawl or ranking recovery.

This is the consolidated living incident record, not a product specification. Current code, tests and production govern implementation; the Git history and linked PRs retain detailed historical integration logs. Keep private exports and credentials outside Git.

## 2. Evidence and sources of truth

### Google Search Console — verified export of 2026-12-06

Owner-provided `clasicamadrid.com-Performance-on-Search-2026-12-06.zip`, domain property, Search type Web (text), last 3 months. Seven CSV files: Gráfico (daily series, 89 dates from Sep 7 to Dec 4), Consultas (930 rows), Páginas (764 rows), Países (103), Dispositivos (3), Aparición en búsquedas (empty), Filtros (2). Raw archive is retained by the owner outside Git. GSC daily performance dates use Pacific time; the last available date is Dec 4, not Dec 6. Recent days can be preliminary.

Daily series reconciles to 1,040 clicks and 20,469 impressions over all 89 dates. Sum clicks/impressions, divide by inclusive days for daily rates, compute CTR from totals, and approximate aggregate position as impression-weighted mean of rounded daily positions. Position averages reflect changing query/URL mix, not a fixed ranking cohort.

| Inclusive dates (2026) | Days | Clicks | Impressions | Clicks/day | Impressions/day | CTR | Weighted position |
|---|---:|---:|---:|---:|---:|---:|---:|
| Sep 7–26 (baseline) | 20 | 894 | 16,802 | 44.70 | 840.10 | 5.32% | 7.98 |
| Sep 27–Oct 8 (remaining spam rollout) | 12 | 37 | 557 | 3.08 | 46.42 | 6.64% | 33.97 |
| Oct 9–Nov 9 (between updates) | 32 | 79 | 2,061 | 2.47 | 64.41 | 3.83% | 19.90 |
| Nov 10–24 (core rollout) | 15 | 18 | 572 | 1.20 | 38.13 | 3.15% | 35.67 |
| Nov 25–Dec 4 (after core rollout) | 10 | 12 | 477 | 1.20 | 47.70 | 2.52% | 36.70 |
| Nov 7–Dec 4 (latest 28 days) | 28 | 40 | 1,387 | 1.43 | 49.54 | 2.88% | 30.01 |
| Sep 27–Dec 4 (entire post-drop interval) | 69 | 146 | 3,667 | 2.12 | 53.14 | 3.98% | 26.68 |

Latest 28-day daily rates vs baseline: clicks −96.8%, impressions −94.1%. No post-drop day exceeded 12 clicks or 251 impressions. Last normal week Sep 20–26: 370 clicks, 6,622 impressions; Nov 28–Dec 4: 9 clicks, 335 impressions. These are aggregate comparisons, not causal estimates; account for weekday, seasonal and event-lifecycle mix when evaluating changes.

| Date | Clicks | Impressions | Position |
|---|---:|---:|---:|
| Sep 24 | 55 | 969 | 7.0 |
| Sep 25 | 51 | 1,028 | 6.6 |
| Sep 26 | 57 | 827 | 6.4 |
| Sep 27 | 3 | 33 | 15.5 |
| Sep 28 | 2 | 21 | 15.0 |
| Sep 29 | 2 | 27 | 20.0 |
| Sep 30 | 2 | 31 | 23.3 |

Sep 26→27: clicks −94.7%, impressions −96.0%. The historical baseline from September conversations is now verified against the fresh daily series. Prior pre-drop page export reported 716 URLs with impressions, 622 event detail URLs, 91 venue URLs and 301 clicked URLs; those segmented historical figures have not been independently re-opened. Previous weekly growth estimates (+49% clicks, +29% impressions) remain historical observations.

Whole-period page table (not daily segmented; page-level impression sums can differ from property-level aggregation):

| Page path group | Rows | Clicks | Impressions |
|---|---:|---:|---:|
| /eventos/ | 663 | 913 | 17,657 |
| /lugares/ (includes index) | 95 | 66 | 2,913 |
| / | 1 | 65 | 1,418 |
| /agenda/ | 1 | 10 | 121 |
| /blog/ | 2 | 0 | 5 |
| /acerca-de/ | 1 | 1 | 29 |
| /contacto/ | 1 | 0 | 23 |

Do not sum page rows to infer sitewide totals. Page/query exports are aggregated across the full date range and do not establish which individual URLs/queries lost visibility after onset. Rows with impressions are not an index coverage report. Query rows omit anonymized queries; absence from the table is not proof of deindexing. Empty search appearance is not proof of a structured data issue.

### Google Search Console — Page indexing export (2026-12-06)

Owner-provided `clasicamadrid.com-Coverage-2026-12-06.zip`. Filter: **all known pages** (not restricted to sitemap). Four CSVs: Gráfico (85 daily rows, Sep 7–Nov 30; index counts unavailable Sep 7–13), Problemas críticos (six exclusion reasons), Problemas no críticos (empty), Metadatos (scope). Latest coverage snapshot Nov 30. Raw export retained outside Git. Counts are aggregate reported snapshots, not a fixed URL cohort or evidence of each day's recrawl; repeated counts can reflect reporting cadence.

| Date (2026) | Indexed | Not indexed | Total known | Impressions |
|---|---:|---:|---:|---:|
| Sep 14 | 542 | 223 | 765 | 711 |
| Sep 22 | 740 | 356 | 1,096 | 879 |
| Sep 26 | 740 | 356 | 1,096 | 827 |
| Sep 27 | 740 | 356 | 1,096 | 33 |
| Oct 4 | 740 | 356 | 1,096 | 91 |
| Oct 5 | 739 | 397 | 1,136 | 77 |
| Oct 13 | 752 | 432 | 1,184 | 43 |
| Oct 24 | 746 | 606 | 1,352 | 102 |
| Nov 14 | 745 | 678 | 1,423 | 45 |
| Nov 24 | 744 | 728 | 1,472 | 36 |
| Nov 30 | 744 | 728 | 1,472 | 43 |

**Key observation:** The abrupt 96.0% impression loss on Sep 27 occurred while reported indexed and non-indexed counts remained unchanged (740/356 from Sep 22 to Oct 4). From Sep 26 to Nov 30 known URLs increased by 376 (+34.3%), indexed URLs by only four (+0.5%), and non-indexed URLs by 372 (+104.5%). Indexed share of all known URLs fell from 67.5% to 50.5%. The indexed count stayed within 739–752 from Oct 5 onward. This is inconsistent with a reported sitewide mass deindexing at onset and supports an initial visibility/ranking loss plus subsequent stagnation of net indexing. It does not prove which URLs remained indexed, that the same URLs lost rank, or that all newly known URLs ought to be indexed. Reporting delays and URL turnover remain possible. Compare URL-level cohorts and sitemap-only coverage before attributing cause.

| GSC exclusion reason (Spanish label / English meaning) | Source | Pages |
|---|---|---:|
| Descubierta: actualmente sin indexar / Discovered – currently not indexed | Google systems | 515 |
| Página con redirección / Page with redirect | Website | 178 |
| No se ha encontrado (404) / Not found | Website | 15 |
| Rastreada: actualmente sin indexar / Crawled – currently not indexed | Google systems | 8 |
| Excluida por una etiqueta "noindex" / Excluded by noindex | Website | 7 |
| Página alternativa con etiqueta canónica adecuada / Alternate page with proper canonical | Website | 5 |
| **Total** | | **728** |

In the aggregate export all six validations were "No iniciada" and there were no non-critical rows. Discovered-not-indexed accounts for 70.7% of exclusions, or 35.0% of all known URLs. Use the separate drilldowns below for URL-level examples and the sitemap-filtered view for submitted coverage.

### Google Search Console — Crawl stats export (2026-12-06)

Owner-provided `clasicamadrid.com-Crawl-stats-2026-12-06.zip`. Six CSVs: daily summary (89 dates Sep 8–Dec 5), hosts, responses, file types, purposes and Googlebot types. All crawl requests, including resources, redirects and non-HTML; not unique pages or HTML-only crawls. The total from daily rows and host counts independently reconciles to 8,225 requests.

| Inclusive dates (2026) | Days | Requests | Requests/day | Request-weighted mean response (ms, approx.) |
|---|---:|---:|---:|---:|
| Sep 8–26 (baseline) | 19 | 2,728 | 143.58 | 183 |
| Sep 20–26 (aligned week before) | 7 | 1,071 | 153.00 | 162 |
| Sep 27–Oct 3 (aligned week after) | 7 | 343 | 49.00 | 180 |
| Sep 27–Oct 8 (remaining spam rollout) | 12 | 729 | 60.75 | 184 |
| Oct 9–Nov 9 | 32 | 3,009 | 94.03 | 264 |
| Nov 10–24 (core rollout) | 15 | 1,113 | 74.20 | 267 |
| Nov 25–Dec 5 | 11 | 646 | 58.73 | 276 |
| Nov 8–Dec 5 (latest 28 days) | 28 | 1,867 | 66.68 | 267 |
| Sep 8–Dec 5 (full report) | 89 | 8,225 | 92.42 | 231 |

Response averages calculated by weighting each rounded daily mean by daily total requests; approximate, not a separate Google headline metric. At onset: Sep 24 220 requests / 157 ms, Sep 25 130 / 149 ms, Sep 26 139 / 138 ms, Sep 27 63 / 132 ms, Sep 28 11 / 195 ms, Sep 29 47 / 210 ms, Sep 30 61 / 258 ms. Aligned weekly volume fell 68.0%; latest 28-day rate is 53.6% below Sep 8–26 baseline. Later response-time spikes (Oct 27: 1,033 ms; Nov 17: 764 ms) postdate onset and warrant monitoring but do not explain the initial cliff by themselves.

| Host | Requests | Status |
|---|---:|---|
| clasicamadrid.com | 8,207 | No issues |
| www.clasicamadrid.com | 17 | No issues |
| e.clasicamadrid.com | 1 | No issues |

Full-period response shares: HTTP 200 81.57%, moved permanently (301 or 308) 16.74%, 404 1.51%, moved (other) 0.15%, page could not be reached 0.04% (rounded). The export has no separate 5xx or 403 row. File types: HTML 59.12%, other 17.64%, JS 16.17%, CSS 5.03%, images 0.49%, unknown/errors 1.54%. Purpose: refresh 95.47%, discovery 4.53%. Googlebot types: smartphone 72.38%, page resource load 16.62%, other agent 6.70%, desktop 3.12%, AdsBot 0.68%, image 0.50%.

#### Permanent redirects account for most of the reported “Other file type”

The authenticated [Crawl Stats response drilldown](https://search.google.com/search-console/settings/crawl-stats/drilldown?resource_id=sc-domain%3Aclasicamadrid.com&response=17), last updated Dec 5, shows 1,377 permanent-redirect requests out of 8,225 (16.74%). Its 967 visible request examples covered 164 distinct URLs. Of those request examples, 795 were slashless event URLs and 163 were slashless venue URLs on the canonical HTTPS host (958 combined, 99.1%). The other nine were homepage variants on HTTP or `www`. Google groups 301 and 308 together in this report and counts repeat requests and redirect hops separately. The sample identifies trailing-slash normalization as the dominant observed pattern. It cannot provide exact per-path counts for the full 1,377 requests. [Crawl Stats report definitions](https://support.google.com/webmasters/answer/9679690?hl=en)

Google classifies server-side redirects under “Other file type.” The corresponding [file-type drilldown](https://search.google.com/search-console/settings/crawl-stats/drilldown?resource_id=sc-domain%3Aclasicamadrid.com&file_type=7) shows 1,451 requests (17.64%), of which at least 1,377 were permanent redirects (94.9%), leaving at most 74 requests in that category for everything else. The 63 visible file-type examples were 52 calendar files and 11 font files, each reported as HTTP 200. Use the example counts as evidence of actual file requests. They do not measure total per-path traffic or the effect of [#444](https://github.com/gorfreee/clasica_madrid/pull/444).

**Interpretation:** crawling continued but dropped sharply around the incident and remains below baseline; aggregate host health and response mix do not suggest a persistent sitewide serving failure. The onset does not coincide with a daily average latency spike. Discovery is a small fraction of requests over the full report, alongside a growing discovered-not-indexed backlog. These signals justify investigating crawl prioritization, internal linking and sitemap membership, not assuming insufficient server capacity. Aggregate response/purpose shares cannot isolate Sep 27 or specific paths; historical WAF/challenges, Googlebot fetches and transient faults are not definitively excluded. Reduced crawling could be a cause, consequence or co-effect of Google's changed prioritization. Avoid claiming causal direction.

### Google Search Console — sitemap, manual actions and security (2026-12-06)

Owner screenshot of the Sitemaps report for domain property `clasicamadrid.com`: one submitted sitemap index, [https://clasicamadrid.com/sitemap-index.xml](https://clasicamadrid.com/sitemap-index.xml), submitted Sep 8, 2026; last read Dec 2, 2026; status **Correcto / Success**; 1,252 discovered pages, zero videos. Successful reading establishes sitemap acceptance, not indexation or ranking of all listed pages. Discovered sitemap count is from a different report/date/scope than all-known-pages coverage (Nov 30); no direct set subtraction is valid. No evidence that resubmitting this sitemap would itself resolve the incident.

Owner explicitly confirms on Dec 6 that Manual actions and Security issues both report none. This is owner-confirmed current GSC status, not independently accessed by the agent, nor a historical action/message audit. It strongly reduces the manual-penalty/security hypothesis; automated ranking systems remain possible. No manual reconsideration request is indicated on this evidence.

### Page indexing filtered to the submitted sitemap

On Dec 6, the authenticated Search Console **Page indexing** report was filtered to `https://clasicamadrid.com/sitemap-index.xml`. The filtered report was last updated Nov 30.

| Status | URLs |
|---|---:|
| Indexed | 730 |
| Discovered – currently not indexed | 515 |
| Crawled – currently not indexed | 7 |
| Total reported | 1,252 |

Of 1,252 submitted URLs in this snapshot, 522 (41.7%) were excluded. The 515 discovered-but-not-indexed count matches the all-known-pages count and the filtered view showed only these two exclusion reasons. The public sitemap fetched on Dec 6 contains 1,348 URLs and provides a separate exact-URL comparison below.

### Page indexing drilldown exports (2026-12-06)

The two owner-provided ZIPs are scoped to **all known pages**. Their chart totals on Nov 30 are 515 discovered-but-not-indexed and 178 redirected. Their example tables contain 515 and 178 distinct URLs respectively. All 515 discovery rows export `1970-01-01` for last crawl. Treat that field as missing because Google leaves the date blank for this status. Public sitemap and link observations are from Dec 6. [Page indexing report definitions](https://support.google.com/webmasters/answer/7440203?hl=en)

| Discovered-but-not-indexed URL type | Nov 30, day-level | Dec 6, evening |
|---|---:|---:|
| Current event record with a scheduled performance still to come | 194 | 178 |
| Current event record with past performances only | 205 | 221 |
| Principal venue | 96 | 96 |
| Child room | 18 | 18 |
| Weekend agenda and blog index | 2 | 2 |
| **Total** | **515** | **515** |

The join used exact URLs for the public sitemap and the Sep 7–Dec 4 Web performance export, and exact canonical slugs for the event and venue catalogue at `5dd4eb9`. All 515 were in the live sitemap and none appeared in the performance export. Nov 30 uses the dated occurrences in the Dec 6 catalogue with Nov 30 inclusive. Dec 6 uses performance times in Madrid at the evening build. Past events are the largest group and account for just over half of event examples at the Nov 30 cutoff. Child rooms account for 18 of 515 (3.5%), or 18 of the 44 child rooms in the live sitemap. [#443](https://github.com/gorfreee/clasica_madrid/pull/443) addresses that subset.

Link depth was measured on the Dec 6 build of `5dd4eb9` using ordinary internal HTML links from the homepage without JavaScript or sitemap traversal. The built sitemap matches the live sitemap and the homepage's event links match production. Of the 178 still-upcoming event URLs, 62 were one click from the homepage, 79 were two clicks away and 37 were three clicks away. All 116 without a direct homepage link had a link from a venue page. This snapshot confirms that many upcoming examples already have short static paths, leaving historical crawling priorities and Google's reason for deferral open.

For **Page with redirect**, 144 of the 178 rows are slashless event URLs, 31 are slashless venue URLs (including the venue index), and three are HTTP or `www` homepage variants. A direct production GET on every row returned a single redirect. The 175 slashless rows returned 308 and the three homepage variants returned 301. All 176 distinct destinations are in the live sitemap, returned HTTP 200 without an HTML refresh and are outside the 515 discovery examples. The Page indexing table counts URLs. The Crawl Stats response drilldown above counts requests over time.

### Aligned weeks at the onset

| Inclusive dates (2026) | Clicks | Impressions | Crawl requests |
|---|---:|---:|---:|
| Sep 20–26 | 370 | 6,622 | 1,071 |
| Sep 27–Oct 3 | 19 | 303 | 343 |
| Change | −94.9% | −95.4% | −68.0% |

Both weeks run Sunday through Saturday. The loss of visibility persists across matching weekdays. Reported coverage is flat across both weeks (740 indexed, 356 excluded). The difference in the size of the declines does not establish whether the crawl change preceded or followed the visibility change at URL level.

### Authenticated Search Console analysis with mcp-gsc (2026-12-06)

Verified live access to `sc-domain:clasicamadrid.com` as a restricted Search Console user through [mcp-gsc](https://github.com/AminForou/mcp-gsc) 0.4.2 with the read-only OAuth scope. Queried Web performance with `data_state=final`, using three seven-day windows with matching weekday counts. The property-level clicks and impressions reproduce the December 6 export. Positions below are approximate impression-weighted means of API rows.

| Inclusive dates (2026) | Property clicks | Property impressions | Property position | Pages returned |
|---|---:|---:|---:|---:|
| Sep 20–26 | 370 | 6,622 | 6.7 | 558 |
| Sep 27–Oct 3 | 19 | 303 | 30.6 | 154 |
| Nov 28–Dec 4 | 9 | 335 | 36.7 | 84 |

- **Same URLs:** The 131 exact page URLs returned in both September windows fell from 3,024 to 361 page impressions (−88.1%). Their impression-weighted position went from 7.7 to 26.2. The homepage alone went from 189 to 78 impressions and from position 14.0 to 43.9. Only 71 of the 558 baseline URLs appeared again in the late-November window. A missing row means no appearance in the export returned for that window.
- **Same URLs and queries:** A separate `page,query` comparison found 39 exact pairs with impressions in both September windows. Position worsened for 34, was unchanged for one and improved for four. The median change was 19.5 positions worse. All nine pairs with at least two impressions in each window worsened. This controls for URL and query identity, while device, location, search demand and reporting mix can still vary. Many rows have very small counts and named-query results cover only a subset of the property total.
- **Events that had yet to take place:** 398 baseline event URLs match canonical slugs whose first non-cancelled occurrence in the review catalogue was after Oct 3. Their recorded impressions went from 3,499 to 165 (−95.3%) and 81 of those URLs were returned in the second week. The recorded event dates make expiration an unlikely explanation for the scale of the immediate loss in this cohort.

Page-level impressions and clicks use a different aggregation from property totals. Query rows omit anonymized queries and the API returns top rows. The comparison strongly supports a ranking loss on pages and searches that stayed visible. The cause of the broader loss and the reason for the subsequent discovery backlog remain open.

#### Indexed URL inspection and sitemap

The API reported one submitted sitemap index, last read Dec 2, with 1,252 reported URLs, zero errors and zero warnings. URL Inspection checked 11 selected URLs and returned nine indexed and two without an indexed verdict. These are point-in-time inspections of Google's indexed view.

| Sample | Observed state |
|---|---|
| Home, free-concert landing, Auditorio Nacional venue | Indexed, successful fetch, matching declared and Google-selected canonical. The home and venue had December crawls. |
| Jordi Savall / Brahms and Camerata Lírica / Madama Butterfly | Indexed, self-canonical, successful December fetches. Both had far fewer impressions immediately after Sep 27 while the concerts were still upcoming. |
| Weekend agenda and Concierto de piano 2 | Weekend agenda discovered and currently not indexed. Google reported the piano recital URL as unknown. The API supplied no last-crawl date for either. Both returned HTTP 200 in the live sitemap audit. |
| Historical Oratorio de Navidad and Collegium 1704 URLs | Still reported as indexed and self-canonical from successful Sep 3 crawls, despite current live HTTP 404 responses. Their replacement URLs were also indexed and self-canonical, with later successful crawls. |

The old-URL results establish that Google can still retain entries for confirmed broken links. Restore verified one-to-one historical aliases independently of the wider ranking investigation. The high-visibility URLs in this small sample had successful crawls and matching canonicals in December. Their indexed state on Sep 27 remains unverified.

### Event sitemap and indexation lifecycle

Joined the 515 discovery drilldown URLs to the audited catalogue at `5dd4eb9`. All 399 event URLs matched canonical slugs. The table uses the November 30 report date in Madrid and the last scheduled performance of each event. Sparse means the works, performers and composers lists are all empty.

| Last scheduled performance relative to Nov 30 | With musical details | Sparse | Total |
|---|---:|---:|---:|
| Nov 30 or later | 180 | 14 | 194 |
| 1–14 days earlier | 60 | 9 | 69 |
| 15–30 days earlier | 40 | 5 | 45 |
| More than 30 days earlier | 89 | 2 | 91 |
| **Total event URLs** | **369** | **30** | **399** |

Use the 30-day indexation grace period. A 14-day cutoff would add `noindex` to another 40 event URLs with musical details in this cohort. Both options remove all 205 expired URLs from new sitemap builds, along with the 14 sparse current or upcoming URLs. The drilldown captures Google's status for these examples and cannot establish the best cutoff for already-indexed pages.

This analysis informed SEO-08 (now merged; section 4). See [the data model](data-model.md#ciclo-de-indexación-de-las-fichas) for status handling. Track the eligible upcoming cohort separately from already-indexed archive controls.

### Live sitemap and historical landing URL audit (2026-12-06)

The public [sitemap index](https://clasicamadrid.com/sitemap-index.xml) points to one [child sitemap](https://clasicamadrid.com/sitemap-0.xml) with 1,348 unique URLs, including 1,122 under `/eventos/` and 218 under `/lugares/` (including the venue index). Production `robots.txt` allows crawling and points to that sitemap index. Joining the sitemap to all 764 URL rows from the Sep 7–Dec 4 Web performance export by exact URL returned 691 matches. The 657 sitemap URLs with no matching export row are candidates for sampling. Their presence in the sitemap and absence from the export give no indexed verdict.

All 20 sitemap controls returned HTTP 200, each with a self-canonical and no observed robots restriction. The sample included home, both agenda landings, blog, events and venues. Direct HTTP GETs on all 73 historical export URLs outside the current sitemap gave these results:

| Response on old URL | URLs | Clicks in the full export period |
|---|---:|---:|
| HTTP 308 from a URL without trailing slash to its canonical sitemap URL | 31 | 1 |
| HTTP 200 with instant HTML refresh, canonical pointing to the matching sitemap destination, and `noindex` on the old URL | 7 | 10 |
| HTTP 200 with `noindex` on a venue page | 3 | 0 |
| HTTP 404 | 32 | 48 |

These are current public HTTP and HTML observations. They neither represent Google's last crawl nor map one-to-one to the Nov 30 indexing report. Clicks in the table cover the entire export period.

**Confirmed redirect gap.** [#102](https://github.com/gorfreee/clasica_madrid/pull/102) removed 21 redundant CNDM event slugs during deduplication (merged Sep 3 at 23:57 UTC, Sep 4 in Madrid). Twenty appear in the export and account for 45 of the 48 clicks on URLs that returned 404. The merge precedes the measured September baseline. [#442](https://github.com/gorfreee/clasica_madrid/pull/442) subsequently restored all 21 aliases with one-to-one HTTP 301s (merged Dec 7; see section 4). Confirm responses on the production domain after deployment and use later Google recrawls to assess the change. The reason for the Sep 27 visibility loss remains open.

#### Audit of the 12 remaining historical 404 URLs

Rechecked all 73 performance-export URLs outside the live sitemap by direct GET. The response counts above reproduced exactly. The 12 paths below returned the site's HTTP 404 page and together had three clicks and 17 impressions over Sep 7–Dec 4. Exact historical slugs were checked in `main`'s catalogue history. The Vertixe slug was the only one of these paths that matched a removed published catalogue slug. Every candidate destination linked below returned HTTP 200 and appeared in the Dec 6 public sitemap. An identity match in the current catalogue and proof that a malformed URL was once published are different findings.

| Historical path | Finding and disposition |
|---|---|
| `/eventos/ciclo-da-cuerdas-5/` | Shortened slug consistent with the Nov 13 Reina Sofía recital. Candidate for an exact alias to [Ciclo Da Camera: Grupos de Cuerdas 5](https://clasicamadrid.com/eventos/ciclo-da-camera-grupos-de-cuerdas-5/). |
| `/eventos/concierto-benefico-a-favor-del-Alzheimer/` | Case variant of the [Sep 21 benefit concert](https://clasicamadrid.com/eventos/concierto-benefico-a-favor-del-alzheimer/). Candidate for an exact redirect. |
| `/eventos/excelentia-requiem-de-mozar/` | Truncated title fits two Excelentia performances in different rooms, [Nov 2, 2026](https://clasicamadrid.com/eventos/excelentia-requiem-de-mozart/) and [Mar 18, 2027](https://clasicamadrid.com/eventos/excelentia-requiem-de-mozart-2/). Keep the 404 without evidence that identifies one performance. |
| `/eventos/festival-ensembles-vertixe-sonora` | Keep the 404. [#156](https://github.com/gorfreee/clasica_madrid/pull/156) removed a 2025 concert mistakenly dated 2026. The ensemble's [2025 tour schedule](https://vertixesonora.gal/es/espana-espana-2025/) confirms the original date. |
| `/eventos/festival-ensembles-vertixe-sonora/` | Same removed record with the trailing slash. Keep the 404. |
| `/eventos/fundacion-schero-vadim-repin-y-nikolai-lugansky/` | Organizer typo. Candidate for an exact alias to the [Oct 20 Scherzo recital](https://clasicamadrid.com/eventos/fundacion-scherzo-vadim-repin-y-nikolai-lugansky/). |
| `/eventos/fundacion-scherzo-vadim-repin-nikolai-lugansky` | Omitted conjunction and trailing slash. Same [Oct 20 recital](https://clasicamadrid.com/eventos/fundacion-scherzo-vadim-repin-y-nikolai-lugansky/). |
| `/eventos/grupo-concertante-talia-cuentos-en-concierto/` | Omits the cycle name. Candidate for an exact alias to [Ciclo Batuta, Feb 13](https://clasicamadrid.com/eventos/grupo-concertante-talia-ciclo-batuta-cuentos-en-concierto/). |
| `/eventos/grupo-modus-novus-museo-nacional-centro-de-arte-reina-sofia-auditorio-400-16-november-2026/448268` | Malformed nested path. The ID matches the [Bachtrack listing](https://bachtrack.com/es_ES/22/291/view/448268) for the [Nov 16 concert](https://clasicamadrid.com/eventos/grupo-modus-novus/), corroborated by the [Museo Reina Sofía](https://www.museoreinasofia.es/actividad/grupo-modus-novus-2026/). Keep the 404 unless a referring link or recurring fetch justifies an exact path rule. |
| `/eventos/impacta-cecilia-bartoli-lang-lang/` | Omitted conjunction. Candidate for an exact alias to the [Nov 29 Impacta concert](https://clasicamadrid.com/eventos/impacta-cecilia-bartoli-y-lang-lang/). |
| `/eventos/upm-musica-frase-debussy-y-ravel/` | Wording variant consistent with the [Nov 21 UPM concert](https://clasicamadrid.com/eventos/upm-musica-francesa-debussy-y-ravel/) in the Auditorio Nacional. Candidate for an exact alias. |
| `/lugares/auditorio-del-conservatorio-de-musica-de-getafe/` | Shortened room name. The matching entity is the [conservatory auditorium](https://clasicamadrid.com/lugares/auditorio-del-conservatorio-profesional-de-musica-de-getafe/). Consider an exact venue redirect if the inbound path recurs. |

The authenticated **Not found (404)** coverage report separately showed 15 examples. Thirteen match slugs removed by #102. The remaining two were the slashless Vertixe path above and an [ORCAM calendar download](https://clasicamadrid.com/eventos/orcam-tiempo-de-camara-1-volver-a-creer/occ_auditorio_nacional_orcam_tiempo_de_camara_1_volver_a_creer_01.ics) for Oct 25. The latter still returns 404 because [calendar routes are built for upcoming occurrences](../src/lib/presentation/calendar.ts), while the concert record remains available. The coverage table and the historical performance audit have different URL cohorts. No bulk redirects follow from either.

### PostHog — live connector verification on 2026-12-06

[Project 280685](https://eu.posthog.com/project/280685), name `clasica-madrid`, Europe/Madrid timezone, created Sep 21. Use the connected PostHog app where available, and see [analytics.md](analytics.md). Fresh Web analytics breakdown query: `query-web-stats`, `breakdownBy: InitialReferringDomain`, `filterTestAccounts: false`, limit 15, no additional properties or path cleaning. Six inclusive days per window. Counts below are attributed visitors, not sessions, clicks or additive unique users across referrers. Metric catalog access was unavailable (missing scope), so native web analytics query was used. Exact hostname rather than all Google domains or a verified organic channel; no additional host/bot filter. First two windows align weekdays; the third has different weekday composition.

| Entry referrer | Sep 21–26 | Sep 28–Oct 3 | Nov 28–Dec 3 |
|---|---:|---:|---:|
| www.google.com | 252 | 20 | 7 |
| $direct | 150 | 172 | 157 |
| www.bing.com | 2 | 9 | 27 |
| duckduckgo.com | 6 | 6 | 14 |

For the same Google referrer, pageviews were 392 → 27 → 9. Google visitors −92.1% in aligned first comparison and −97.2% in the latest window vs baseline. Other referrers did not mirror the collapse. GSC confirms this is not merely PostHog attribution drift. Reproduce in PostHog Web analytics or the connector using the above query parameters. For organic-session monitoring use a separately documented channel/referrer predicate and session definition, not these visitor counts.

Historical September/October chat estimates used different or unrecovered session filters; do not combine them with this verified visitor series. See Git history if needed.

### Google community / escalation

The owner supplied the complete thread transcript on Dec 6. It reports the Sep 26–27 drop, source attribution and technical checks. On Sep 29–30, Diamond Product Expert Raúl Revuelta raised scraping/scaled content abuse and questioned the aggregator strategy; the owner explained the structured cross-source catalogue, search/navigation and direct attribution. Platinum Product Expert Petro Deruha's Sep 30 reply consists only of opening comments about site quality in the supplied text. The publication timestamp is unverified; the public title was located but the live page presented a verification challenge. [Community thread 470613066](https://support.google.com/webmasters/thread/470613066/sudden-95-google-search-traffic-loss-in-1-day-during-the-september-2026-spam-update-no-spam?hl=en)

The transcript establishes community opinion about possible quality/policy risks. It contains no staff verdict, manual action or documented remedy. Google's published policies focus on manipulation of rankings and the value the site adds for users. Evaluate the site's distinct utility and content against those criteria using actual pages. Formal feedback through GSC remains unconfirmed. [Google Search spam policies](https://developers.google.com/search/docs/essentials/spam-policies#scraped-content)

### Authority and evidence retention

- GSC domain property: visibility, indexing, manual actions, security, URL Inspection, sitemap and crawl reports. Preserve dated raw exports privately; report aggregate metrics and filters here.
- PostHog: measured browser traffic and product behavior (different timezone, scope and definitions from GSC).
- Google Search Status Dashboard and Search Central docs: algorithm rollout dates and policies; community replies are not necessarily official.
- GitHub PRs, commits and CI: implemented changes; Cloudflare Pages deployment history: actual deployment UTC and commit SHA; logs and production responses: observed serving behavior. Merge is not proof of deployment or recrawl.
- This document: consolidated context, decisions, hypotheses and handoff, not a substitute for primary evidence. Historical conversations are secondary sources.

## 3. Timeline

PR dates below are merge dates; exact Cloudflare deployments have not been established. Google timestamps are Pacific time.

| Date | Event / evidence |
|---|---|
| 2026-08-28 | Domain acquired; Astro/Cloudflare Pages planned (historical owner conversation; exact launch/indexation date unverified). |
| 2026-09-01 | [#78](https://github.com/gorfreee/clasica_madrid/pull/78): technical SEO, trailing slash, canonical URLs, custom 404/noindex, JSON-LD, sitemap with verification-derived lastmod. |
| 2026-09-07–26 | GSC baseline and growth, verified above. |
| 2026-09-08 | [#165](https://github.com/gorfreee/clasica_madrid/pull/165): metadata/social identity. |
| 2026-09-16 | [#250](https://github.com/gorfreee/clasica_madrid/pull/250): home on-page SEO. |
| 2026-09-17 | [#254](https://github.com/gorfreee/clasica_madrid/pull/254): venue titles; [#255](https://github.com/gorfreee/clasica_madrid/pull/255): two explicit indexable agenda landings. |
| 2026-09-24 09:15 PDT | [Google spam update begins](https://status.search.google.com/incidents/XhUDXP7A67iHCD2kmbVu), global/all languages. |
| 2026-09-24–26 | Ingestion, catalogue, editorial and UI changes: [PRs #299–309](https://github.com/gorfreee/clasica_madrid/pulls?q=is%3Apr+is%3Amerged+merged%3A2026-09-24), [#310–322](https://github.com/gorfreee/clasica_madrid/pulls?q=is%3Apr+is%3Amerged+merged%3A2026-09-25..2026-09-26). Actual deployments need correlation. |
| 2026-09-25 | [#311](https://github.com/gorfreee/clasica_madrid/pull/311): blog infrastructure; [#312](https://github.com/gorfreee/clasica_madrid/pull/312): Teatro Real guide. |
| 2026-09-26 | [#313](https://github.com/gorfreee/clasica_madrid/pull/313): organ guide; [#314](https://github.com/gorfreee/clasica_madrid/pull/314): blog playbook; [#315](https://github.com/gorfreee/clasica_madrid/pull/315): blog index; [#322](https://github.com/gorfreee/clasica_madrid/pull/322): WhatsApp CTA. |
| 2026-09-27 | Abrupt GSC loss. [PRs #323–331](https://github.com/gorfreee/clasica_madrid/pulls?q=is%3Apr+is%3Amerged+merged%3A2026-09-27) also merged, including [#327](https://github.com/gorfreee/clasica_madrid/pull/327) floating CTA; [#330](https://github.com/gorfreee/clasica_madrid/pull/330) title canonicalization. Do not assume causality. |
| 2026-09-28–30 | Initial investigations found no obvious global robots/noindex/canonical/sitemap fault; owner community thread 470613066 and Sep 29–30 replies (section 2). |
| 2026-09-29 21:37 UTC | [#347](https://github.com/gorfreee/clasica_madrid/pull/347): unverified Offers and alias sitemap entries removed. |
| 2026-10-01 11:52 UTC | [#348](https://github.com/gorfreee/clasica_madrid/pull/348), [#349](https://github.com/gorfreee/clasica_madrid/pull/349), [#350](https://github.com/gorfreee/clasica_madrid/pull/350) merged within 29 seconds. |
| 2026-10-03 | Historical acquisition/recovery review: avoid mass purges; enrich verified data, investigate value and authority, diversify acquisition. |
| 2026-10-08 01:00 PDT | [Spam update ends](https://status.search.google.com/incidents/XhUDXP7A67iHCD2kmbVu) (completion announcement 01:37 PDT). |
| 2026-10-08 | Further audit and recurrent PostHog monitoring requested; canonical sitemap is /sitemap-index.xml, not /sitemap.xml. |
| 2026-10-08 | [#363](https://github.com/gorfreee/clasica_madrid/pull/363): About/support/footer changes; not a demonstrated SEO remedy. |
| 2026-11-10–24 | [November core update](https://status.search.google.com/incidents/WLxcJyC6jMWMfryxsKMc); GSC comparison above shows no material recovery. |
| 2026-12-06 | Owner reports no recovery; GSC performance, coverage and crawl exports plus live PostHog query verify sustained decline. Sitemap screenshot and owner confirmation of no manual/security issues added. Incident record created. |
| 2026-12-07 | SEO-05–11 merged; final integration CI passed and Cloudflare Pages check successful. Independent production verification, recrawl and recovery remain open (section 4). |

## 4. Implemented interventions

| ID | Change and scope | Evidence | Recovery evidence |
|---|---|---|---|
| SEO-01 | Omit unverified Offer; retain MusicEvent and access facts; remove slug aliases from sitemap without breaking redirects. | [#347](https://github.com/gorfreee/clasica_madrid/pull/347), Sep 29 | No isolated effect measured. |
| SEO-02 | Request-time X-Robots-Tag: noindex, follow for recognized home filter parameters only; preserve bare home, tracking parameters and explicit landings. | [#348](https://github.com/gorfreee/clasica_madrid/pull/348), [CI](https://github.com/gorfreee/clasica_madrid/actions/runs/36846623872), Oct 1 | No isolated effect measured. |
| SEO-03 | Venue archive (up to 20 past occurrences); public but noindex truly empty venues; remove them and aliases from sitemap; remove unreliable catalogue lastmod, retain blog dates. | [#349](https://github.com/gorfreee/clasica_madrid/pull/349), [CI](https://github.com/gorfreee/clasica_madrid/actions/runs/36846661086), Oct 1 | No isolated effect measured. |
| SEO-04 | Differentiate duplicate document titles by factual date/time/room; richer factual descriptions; up to three related upcoming events; preserve event identity/H1. | [#350](https://github.com/gorfreee/clasica_madrid/pull/350), [CI](https://github.com/gorfreee/clasica_madrid/actions/runs/36847256053), Oct 1; historical validation 758 canonical events, zero duplicate titles. | No isolated effect measured. |

No isolated recovery effect measured for SEO-01–04. Do not revert useful improvements merely because aggregate visibility remains low.

### December 7 batch — current implementation and validation

All seven December interventions are merged, in order #442 → #443 → #444 → #446 → #448 → #449 → #450. All passed final-head integration CI. The table retains each intervention's distinct rationale, measured build comparison and validation criteria; snapshot counts are not current production totals. No individual ranking effect can be isolated from this closely timed batch.

| ID | PR and change | Baseline / implementation evidence | Expected signal, risk and verification |
|---|---|---|---|
| SEO-05 | [#442](https://github.com/gorfreee/clasica_madrid/pull/442): restore 21 verified CNDM aliases retired by #102, replace Astro HTML refresh redirects with Cloudflare static HTTP 301s. | Twenty of the 21 aliases accounted for 45/48 historical clicks to now-404 URLs. The PR adds only alias fields to 21 event records; build generates 56 rules for 28 total aliases, both slash variants, with direct canonical targets. [CI](https://github.com/gorfreee/clasica_madrid/actions/runs/47701891525); the PR reports local Pages and deployed preview checks for all rules. | Restore URL continuity and reduce broken historical landings, not a proven remedy for the ranking collapse. Verify all variants return a single 301 and the destination 200 with correct event content, aliases absent from sitemap, no alias HTML. After SEO-08 a destination may validly be noindex or outside the sitemap; do not remove redirects on that account. Monitor Cloudflare's static redirect limit (2,000 rules) and prevent any future build hook from silently overwriting unrelated rules. |
| SEO-06 | [#443](https://github.com/gorfreee/clasica_madrid/pull/443): exclude child-room venues from sitemap and index, keep public HTTP 200 pages, link prominently to principal venue. | 44 child-room URLs removed in same-base build (1,348 → 1,304); 18 appear in the 515 discovery examples. The PR reports all 44 pages verified for robots and parent links. [CI](https://github.com/gorfreee/clasica_madrid/actions/runs/47702491533). | Reduce redundant indexed surfaces. Keep each room's own programme/history and root venue's aggregate programme/history; no deletion, redirect or robots.txt block. Verify all 44 cases, root venue eligibility, event → root navigation and room → parent navigation. Measure child-room removals and principal-venue impressions/index status separately; room-specific search visibility may decline. |
| SEO-07 | [#444](https://github.com/gorfreee/clasica_madrid/pull/444): restrict crawling of plain .ics URLs and internal /_agenda/ fragment, mark download/feedback links nofollow, conditionally noindex feedback variants of /contacto/, use shared noindex, follow in Layout. | Conditional header for motivo, event_id, event_slug or origin; bare contact and tracking-only variants unaffected. Corrects invalid two-wildcard .ics header rule. [CI](https://github.com/gorfreee/clasica_madrid/actions/runs/47704762936); PR reports local Pages GET/HEAD and download checks. | Reduce unnecessary discovery, but do not claim thousands of actual wasted requests: 94.9% of the Other file type requests were permanent redirects, with at most 74 remaining requests in that category. robots.txt prevents Google seeing the noindex header on blocked URLs; this is crawl control, not guaranteed deindexation. Keep contact variants crawlable for their noindex. Check actual Pages routing, canonical/feedback header isolation (including cache and query variants), working contact submission, .ics downloads and agenda rendering. Monitor observed path-level crawls only if available. |
| SEO-08 | [#446](https://github.com/gorfreee/clasica_madrid/pull/446): event indexation lifecycle, 30 Madrid calendar days of grace and sparse-event exclusion. | See [event lifecycle evidence](#event-sitemap-and-indexation-lifecycle). Dec 7 standalone build: 572 sitemap event URLs, 198 additional indexable pages, 352 noindex, out of 1,122 canonical event pages. [CI](https://github.com/gorfreee/clasica_madrid/actions/runs/47792361009), 3,437 unit tests and 170 Playwright tests reported. | Focus sitemap on current/future events with at least one musical detail; preserve archive and permanent URLs. Loss of indexed historical long-tail traffic is a real risk. Keep date/status notices and links; SEO-11 subsequently restricts MusicEvent to pages with a remaining occurrence (see below). Sparse records can regain eligibility after verified enrichment. Rebuild/deploy for the date-based policy to advance even if the catalogue does not change; verify deployment cadence and address if necessary. Monitor upcoming eligible, recent archive, older archive and sparse cohorts separately. |
| SEO-09 | [#448](https://github.com/gorfreee/clasica_madrid/pull/448) — static internal linking. Promote Blog in navigation; expose free/weekend agendas and venues from home/footer; link complete programmes beyond initial agenda cutoff; link guides reciprocally using published frontmatter, including room/parent matching; related concerts across principal venues. | PR reports a same-catalogue HTML crawl (612 upcoming canonical events): 130 at depth 1 both before/after, 403→449 at depth 2, 79→33 at depth 3. All 482 beyond the initial list have static paths; 46 become one click closer. This corrects the interpretation of the earlier JS cutoff: deeper events were not necessarily orphaned. [CI](https://github.com/gorfreee/clasica_madrid/actions/runs/47811230670). | Improved crawl paths and discovery of strategic landings/blog; not proof of Google recrawl. Re-run a JS-disabled anchor crawl without sitemap traversal; measure link depth and reachable canonical events, separately for indexable and sparse/noindex cohorts. Verify mobile navigation, drafts excluded, reciprocal guide links and that event/venue URLs retain SEO-05–08 policies. |
| SEO-10 | [#449](https://github.com/gorfreee/clasica_madrid/pull/449) — detail-page differentiation and search metadata. Target 65-character document titles including brand (retain full factual titles on collisions/when needed); 160-character description budget; date, free admission, place, format and factual programme context. Add sourced summary/transit to 28 venues, scheduled/free performance counts and format/composer rankings over distinct events. Replace SEO-09's cross-venue block with a composer or series block, preferring other principal venues, with format fallback and deduplicated same-venue suggestions. | PR reports 871→61 event titles over 65, 94→7 venue titles over 65, 927→0 event descriptions over 160, zero duplicate titles across 1,345 detail pages on the same snapshot. [CI](https://github.com/gorfreee/clasica_madrid/actions/runs/47813824147). Sources and review date in [venue-visitor-sources.md](venue-visitor-sources.md). | More useful pages and potentially better CTR/engagement; Google may rewrite titles/snippets and there is no guaranteed character threshold. Keep H1 and slugs intact; recompute lengths, collisions and link validity on the integrated catalogue. Ensure descriptions preserve event status and free access, avoid invented repertoire, and visitor facts remain sourced and maintained; track CTR for fixed page/query cohorts controlling for ranking and impressions and PostHog organic engagement. |
| SEO-11 | [#450](https://github.com/gorfreee/clasica_madrid/pull/450) — shared Organization/WebSite IDs, public logo/email/WhatsApp, About/Contact and directory/agenda CollectionPage + ItemList; repertoire as MusicComposition from credited works; principal venue breadcrumbs, room-aware location. Remove MusicEvent when every date has passed; for partly future runs omit past scheduled occurrences but retain cancellation/postponement notices with original dates. No unverified Offer. | PR reports 1,122 generated event pages, 510 with breadcrumbs only, remaining 612 with 862 MusicEvent nodes (416 with repertoire); ItemLists matched rendered links and Organization ID reused. [CI](https://github.com/gorfreee/clasica_madrid/actions/runs/47816051583). | Semantic consistency and potential event rich-result eligibility, not guaranteed ranking or rich results. Validate representative rendered future, mixed, cancelled, postponed, sparse and expired pages; compare MusicEvent counts against Madrid snapshot time, visible facts and canonical URLs. Check Organization identity and public assets, breadcrumb paths, ItemList links/order and continued absence of unverified offers. Monitor GSC Event enhancements (if available) and Search Appearance separately; empty Search Appearance is not proof of invalid markup. |

**SEO-10 follow-up.** Event titles keep the complete concert name, principal venue and any factual qualifiers needed for distinct pages. Venue titles always use `Conciertos en {venueName}` with the full name. Layout applies the existing site brand. Use 65–75 characters as a review range for display, since Google truncates title links to fit the available width. The description budget and editorial content from #449 still apply. [Google Search Central](https://developers.google.com/search/docs/appearance/title-link).

**SEO-10 metadata quality follow-up (proposed).** Keep the 160-character internal budget while placing the concert title ahead of optional musical context, using whole-name normalized deduplication and coherent phrases. Preserve status, free access, date, principal venue and format. Venue descriptions prioritize sourced editorial summaries over boilerplate, with a shorter introduction or a bounded excerpt when necessary. No change to titles, URL identity, indexation policy or sitemap. Validate rendered descriptions and representative regression fixtures before merge; no search outcome is implied.

On the same catalogue and build clock (2026-12-07, 15:00 Madrid), titles with the principal venue went from 179 to 572 across the 572 sitemap event pages and from 50 to 198 across the 198 additional indexable event pages. All 1,122 event titles now include their principal venue, and all 223 venue detail titles start with `Conciertos en`. There were zero duplicate detail titles in both builds. The only rendered changes were HTML, Open Graph and Twitter titles.

**Merge ledger (2026-12-07 UTC, GitHub verified):**

| ID / PR | Merge timestamp | Merge SHA | Integration CI |
|---|---|---|---|
| SEO-05 / #442 | 2026-12-07 09:57:59 | `4c9ab6291313abd20cfe8ebd66d36e1da76147de` | [Passed](https://github.com/gorfreee/clasica_madrid/actions/runs/47794452049) |
| SEO-06 / #443 | 2026-12-07 10:34:22 | `5037138f1a98c1b57f74b9b9c19465966cc68a24` | [Passed](https://github.com/gorfreee/clasica_madrid/actions/runs/47795564378) |
| SEO-07 / #444 | 2026-12-07 10:43:35 | `98b20c91a90fdd082610ee0f40c884f43a7e499c` | [Passed](https://github.com/gorfreee/clasica_madrid/actions/runs/47801686796) |
| SEO-08 / #446 | 2026-12-07 10:59:25 | `0032b1edeaaf8e2ce5767ed6b86205caa02f8380` | [Passed](https://github.com/gorfreee/clasica_madrid/actions/runs/47803320165) |
| SEO-09 / #448 | 2026-12-07 12:18:15 | `39b1668a2f4aebeb9e864ee8c883f7dc6160886c` | [Passed](https://github.com/gorfreee/clasica_madrid/actions/runs/47811230670) |
| SEO-10 / #449 | 2026-12-07 12:25:30 | `1a59c82f689ec5207ad14ec753c8f1c8ba41c418` | [Rebased CI passed](https://github.com/gorfreee/clasica_madrid/actions/runs/47818880552) |
| SEO-11 / #450 | 2026-12-07 12:29:29 | `51be7d356f9f23baa6989470f72f215d5097a57b` | [Combined CI passed](https://github.com/gorfreee/clasica_madrid/actions/runs/47820259521) |

**Combined implementation verification:** The final integrated PR head `d42d0d4bdbc8981010ca117f77659afe3957261b` and merged main `51be7d356f9f23baa6989470f72f215d5097a57b` have identical root tree `4e8480412f349f3f47a87c9c0208dab470b3083c`. [Final combined CI](https://github.com/gorfreee/clasica_madrid/actions/runs/47820259521) passed catalogue validation, 3,464/3,464 Vitest tests (170 files), Astro check (0 errors, 0 warnings, 2 hints), build (1,356 generated pages, not sitemap count) and 178/178 Playwright tests. The separate [main push CI](https://github.com/gorfreee/clasica_madrid/actions/runs/47820614314), rechecked Dec 7, was **cancelled during E2E** after validation, unit tests, typecheck and build succeeded. Do not report that run as green or interpret cancellation as an observed test failure. The earlier #446 [main CI retry](https://github.com/gorfreee/clasica_madrid/actions/runs/47805557065/attempts/2) passed.

**Deployment:** [Cloudflare Pages check for 51be7d3](https://github.com/gorfreee/clasica_madrid/commit/51be7d356f9f23baa6989470f72f215d5097a57b/checks) reported success at 2026-12-07 12:30:19 UTC. The review environment could not resolve/retrieve public HTTP endpoints; this is not evidence of outage. Actual production revision, served HTTP/headers, sitemap count, Google recrawl and ranking outcomes are unverified. The earlier projected 754 sitemap URLs (1,348 − 550 event − 44 room) is not a measured post-deployment count.

### Invariants and outstanding engineering follow-ups

- **Room location JSON-LD follow-up to SEO-11:** Generic room names in `MusicEvent.location.name` can be ambiguous outside their nested `containedInPlace`. Qualify the room name with the principal venue when not already present, consistently on concert and venue pages. Keep the existing room-specific `@id` (an entity identifier, not an indexability requirement), omit the optional room `url`, and retain the principal venue's own URL in `containedInPlace`. Do not collapse distinct rooms, change public URLs, addresses, breadcrumbs, sitemap or robots policies. Hypothesis: clearer location display and entity interpretation, not a proven ranking or rich-result fix. Verify the unit regressions and full site CI; compare fixed-clock builds for unchanged event counts, sitemap and robots, and inspect representative rendered markup with Google's Rich Results Test after deployment. Monitor Event enhancements and Search Appearance separately; the external audit's 471/862 affected-node count has not been independently reproduced.

- Preserve permanent event/venue slugs, canonical-only event HTML, exact edge redirects and public 200 archive/room pages. Alias destination eligibility is independent of its redirect. Avoid generic redirects and sitemap aliases. Cloudflare static redirect limit: 2,000 rules.
- Keep shared `isEventSitemapEligible` / `isEventIndexable` rules separate from clock-aware MusicEvent emission: eligible current/future non-sparse pages in sitemap; detailed archives indexable for 30 Madrid calendar days but not in sitemap; older and sparse pages noindex/follow. Recent archives may be indexable without MusicEvent; current sparse pages may have markup while noindex. Root venues remain eligible according to programme/history; child rooms are not indexable.
- Preserve combined regression assertions for title/H1 distinction, related programme deduplication, navigation, venue metadata, shared Organization identity, expiry-aware schema, and archive-only breadcrumbs. Refer to current code and tests rather than duplicating implementation details or replaying resolved branch conflicts.
- **Agenda clock race:** first #446 main CI attempt [47805557065](https://github.com/gorfreee/clasica_madrid/actions/runs/47805557065/attempts/1) failed three E2E tests (`agenda-filters.spec.ts:171`, `agenda-full.spec.ts:111`, `agenda-whatsapp.spec.ts:150`). Two occurrences scheduled at noon Madrid crossed the minute-level cutoff between fragment (11:00:58 UTC) and home (11:01:05 UTC) rendering, consistent with differing visibility and WhatsApp position. Same test blobs passed on PR head and retry. Strong evidence of a pre-existing clock inconsistency, not an observed SEO-policy regression. Use a single static-build snapshot clock and deterministic fixtures while preserving live client filtering. #449's event-route clock fix does not resolve the sitewide race.
- **Date-driven builds:** verify actual deployment cadence. Static sitemap/robots/schema age only on rebuild; approximately ten-day ingestion and no-change runs may not advance deployment. If stale, consider a narrow daily rebuild/deploy mechanism without synthetic data changes.

References: [Google noindex](https://developers.google.com/search/docs/crawling-indexing/block-indexing), [robots.txt](https://developers.google.com/search/docs/crawling-indexing/robots/intro), [Cloudflare Pages redirects](https://developers.cloudflare.com/pages/configuration/redirects/), [Pages limits](https://developers.cloudflare.com/pages/platform/limits/).

### Editorial transparency follow-up

The About and Methodology pages explain the project's independent cultural purpose, source selection, scope, verification, editorial criteria and corrections. Keep the existing institutional blog byline, link to methodology from articles and the footer, and leave the event source sections unchanged. Do not invent personal credentials, team size, technical process guarantees or individual human review. A basic legal-information page is proposed with the project contact address supplied by the owner; confirm the actual legal holder and applicable identification and privacy obligations before publication. This is a user-trust improvement, not evidence of a ranking recovery.

## 5. Technical references (re-check current main)

- [astro.config.ts](../astro.config.ts): canonical domain, trailing slash and sitemap integration.
- [public/robots.txt](../public/robots.txt): allows public HTML crawling, disallows plain ICS downloads and the internal agenda fragment; sitemap-index.xml.
- [sitemap.ts](../src/lib/presentation/sitemap.ts): eligible canonical events and venue paths, explicit landings, excludes aliases, 404, internal fragment and ICS; catalogue lastmod omitted because verification dates are not material changes.
- [functions/index.ts](../functions/index.ts) and [functions/contacto/index.ts](../functions/contacto/index.ts): recognized home filter and contact feedback query parameters respectively get noindex at request time. Astro preview does not exercise Cloudflare Pages Functions. Check production or actual Pages runtime.
- [README.md](../README.md), [AGENTS.md](../AGENTS.md), [data-model.md](data-model.md), [analytics.md](analytics.md), [presentation-seo tests](../tests/presentation-seo.test.ts).
- Preserve permanent event/venue slugs, real historical records and source citations. Current ingestion/classification policy and actual code govern publication.

## 6. Hypotheses, not verdicts

| Hypothesis | Assessment | Evidence needed |
|---|---|---|
| Algorithmic demotion coincident with September spam update | Leading working hypothesis; abrupt loss, other referrers stable, persists after November update | Fixed query and URL cohorts; Google-selected canonical and index status. Google classifiers not observable. |
| Low perceived additional value / scaled-content-abuse-like pattern | Plausible risk, not a finding of spam; templated pages aggregate third-party facts, sometimes sparse | Compare rich/sparse pages and original sources; measure distinct user value. Automation itself is not a violation. |
| Global technical failure (crawl/canonical/noindex/HTTP/CDN/WAF) | Less supported by successful sitemap, healthy host statuses, low aggregate access-failure share and lack of onset latency spike; historical/transient faults not excluded | URL-level fetches, current production, verified Googlebot crawl observations and actual deploy history. |
| Partial indexation / duplicate selection | Net indexing stagnation confirmed. The 515 discovery examples include 194 events with an upcoming performance on the Nov 30 cutoff. | Inspect eligible upcoming events and matched indexed controls. Compare Google-selected canonicals and crawl dates across cohorts. |
| Manual action/security issue | Owner confirms neither is currently present (Dec 6); historical status not independently audited | Recheck only if new GSC notification/evidence; community post is not a manual action or official diagnosis. |
| Pre-incident deployment regression | Not established; changes Sep 24–27 warrant review | Rebuild historical revisions and compare rendered HTML, headers, links, sitemap and deployment times. |
| Seasonal demand/competition/SERP shifts | Possible contribution, less consistent with abrupt collapse | Stable query cohorts, branded queries, demand and SERP comparisons. |

## 7. Next investigation — evidence before speculative changes

### P0 — Establish post-batch production and measurement baseline

1. Confirm Cloudflare production deployment SHA/time (not just check success); compare served HTML and sitemap to the deployed catalogue and Madrid build date. Re-run the cancelled main E2E if needed or verify a subsequent full main CI.
2. Verify SEO-05–08 on public HTTP: fetch every generated alias variant without following redirects (single 301, exact Location, destination 200); all child-room pages and representative principal venues; bare and parameterized `/contacto/` GET/HEAD in alternating order (recognized feedback vs tracking-only, cache isolation, slashless query preservation); .ics download, /_agenda/ fragment, robots.txt and actual Pages Function routing. Do not submit a real contact message for testing. Count sitemap URLs by type and check representative current, recent archive, older archive and sparse event HTML for canonical/robots/status.
3. Verify SEO-09–11: crawl ordinary HTML links without JS/sitemap traversal; measure event depth, strategic landing and guide links; recompute metadata lengths/uniqueness; sample sourced venue facts and deduplicated related programme; validate Organization, breadcrumbs, ItemList, future/mixed/cancelled/postponed/sparse/expired MusicEvent markup against visible facts and Madrid snapshot time. Use the per-intervention criteria in section 4.
4. Record the deployment time, live checks, discrepancies, actual cohort counts and first confirmed Google recrawls. Preserve the pre-deploy sample and start the 7/28-day series and 14/28/56-day review windows (section 8).

### P1 — Diagnose remaining ranking and indexing gaps

1. Expand representative URL Inspection: retrieve the seven crawled-but-not-indexed examples in the submitted sitemap, then sample the classified 515 discovery URLs by eligibility, richness, link depth, event lead time, venue and evergreen page type. Keep formerly visible and indexed controls. Record last crawl, indexed verdict, Google/user canonical, fetch and robots. Capture live test/rendered HTML separately. Reclassify historical URLs against the actual deployed catalogue; do not expect intentional noindex/archive exclusions to recover. Repeat permanent redirect drilldown if useful.
2. Use the authenticated API to extend the already-completed Sep 20–26 vs Sep 27–Oct 3 fixed-cohort comparison. Carry cohorts forward into complete post-deploy windows. Segment Sep 7–26, Sep 27–Oct 8, Oct 9–Nov 9, Nov 10–24, Nov 25 onward as needed, and compare home, events, venues, agenda, blog, brand/nonbrand and device/country if useful. Normalize weekdays and event freshness; separate property totals from page/query totals. Archive historical exports before rolling retention loses them.
3. Correlate actual Cloudflare deployment timestamps/SHAs with the Sep 27 cliff in GSC Pacific time; inspect Sep 24–27 diffs/historical builds, verified Googlebot crawl observations, challenges and HTTP errors when available. Spoofed user agent alone is not evidence.
4. Audit genuine additional value against original sources: verified programme/performers, access, provenance, last-checked semantics, venue relationships, deduplication, event status and usability. Compare rich vs sparse and source pages; prioritize useful enrichment, attribution/corrections, organizer relationships and original editorial/data resources. No invented programmes or filler.
5. Residual 404s: the audit is complete (section 2); consider exact aliases only for evidenced one-to-one matches with meaningful recurrent inbound traffic. Retain intentional 404s and ambiguous cases. Do not reopen the community transcript or 515/178 drilldown classification unless new evidence changes them. Formal GSC feedback status remains unconfirmed; reconsideration applies to manual actions; EU DMA dispute options have eligibility conditions.

For each new change, record hypothesis, evidence, scope, expected signal, risk, tests, deploy and review plan. Avoid mass deletion, indiscriminate noindex, migration or keyword stuffing; do not merge on behalf of the owner without authorization.

### Read-only Search Console access for follow-up

[mcp-gsc](https://github.com/AminForou/mcp-gsc) 0.4.2 (Python package `mcp-search-console`) accessed the domain property through a dedicated service account with the restricted Search Console role and `webmasters.readonly` scope. The owner enabled the API and registered the session's public certificate in Google Cloud. The local authorization is temporary. Keep private keys, credentials and raw extracts outside Git. Only call read tools for this investigation.

1. Use `get_advanced_search_analytics` for Web performance and set `data_state=final`. Compare Sep 20–26 with Sep 27–Oct 3 first, querying property totals and the `page` and `query` dimensions separately. Carry the pre-drop cohort forward to the latest complete comparison window. Use canonical URL identity, confirm event dates before attributing losses on expired events, and keep page totals distinct from property totals. Paginate where available and retain coverage limitations because Google returns top rows. See [Search Analytics API](https://developers.google.com/webmaster-tools/v1/searchanalytics/query).
2. Read the sitemap status with `list_sitemaps_enhanced` and inspect a fixed sample with `inspect_url_enhanced` for fetch and canonical details or `batch_url_inspection` for summary verdicts. Include pages that retained impressions, formerly visible pages, current upcoming events with no exported impressions, venues and stable agenda pages. Record the last crawl, indexed verdict, fetch state and declared and Google-selected canonicals. The [URL Inspection API](https://developers.google.com/webmaster-tools/v1/urlInspection.index/inspect) covers Google's indexed view. Run live tests and view rendered HTML separately in Search Console where needed.
3. Use the [Page indexing report](https://support.google.com/webmasters/answer/7440203) in the web interface to filter to the submitted sitemap and retrieve exclusion examples. The [public API](https://developers.google.com/webmaster-tools/v1/api_reference_index) also omits Crawl stats and the Manual actions and Security issues reports.

## 8. Measurement and recovery criteria

Baseline and reproducible filters: section 2. Compare rolling 7/28-day rates and matched weekdays using fixed page/query cohorts, upcoming events that were not yet expired during comparison, and matched indexed/archived controls. GSC performance uses Pacific dates; event lifecycle uses Madrid dates; PostHog uses Europe/Madrid. Record data freshness, query definitions and sample sizes.

| Signal | What to track / how to interpret |
|---|---|
| Visibility | Clicks, impressions, ranking distribution for fixed URL/query cohorts, CTR controlling for position; compare with Sep baseline and immediately pre-deploy windows. |
| Indexing | Eligible upcoming canonical URLs, discovered/crawled-not-indexed backlog, last crawl and canonical selection. Intentional noindex/redirect exclusions and reduced sitemap totals are expected, not failures or recovery by themselves. |
| Crawl | Requests/day, discovery vs refresh, file/response type and actual path-level data when available; distinguish redirect requests from unique URLs and calendar fetches. |
| User value | PostHog organic sessions with a documented channel definition; engagement on event/venue/agenda/blog landings; other channels as controls. Do not mix with attributed visitor counts. |
| Structured data | Event enhancements (if available), valid markup and Search Appearance separately; neither valid markup nor an empty appearance report proves rich-result eligibility or ranking changes. |

Review weekly and at 14/28/56 days after material deployment/confirmed recrawl. Sustained growth over multiple weeks across relevant cohorts is an initial recovery signal; choose numerical success targets accounting for demand and catalogue lifecycle. A spike, increased indexed count or green CI alone is not recovery. Automated reassessment may take months. Closely timed changes prevent reliable attribution to individual PRs; no immediate recovery does not prove a fix was useless.

## 9. Official reference sources

- [Google Search Status Dashboard](https://status.search.google.com/summary)
- [September 2026 spam update](https://status.search.google.com/incidents/XhUDXP7A67iHCD2kmbVu)
- [November 2026 core update](https://status.search.google.com/incidents/WLxcJyC6jMWMfryxsKMc)
- [Debugging traffic drops](https://developers.google.com/search/docs/monitor-debug/debugging-search-traffic-drops)
- [Spam updates and reassessment](https://developers.google.com/search/docs/ranking/spam-updates)
- [Spam policies](https://developers.google.com/search/docs/essentials/spam-policies)
- [Event structured data](https://developers.google.com/search/docs/appearance/structured-data/event)
- [Ranking feedback and dispute resolution](https://developers.google.com/search/docs/ranking/submit-feedback)
- [Google Search Console](https://search.google.com/search-console)
- [Search Central Community](https://support.google.com/webmasters/community), [owner thread](https://support.google.com/webmasters/thread/470613066?hl=en)

## 10. Maintaining this record / agent handoff

Keep sections 1, 4, 7 and 8 current. Preserve dated evidence and definitions in section 2, not repeated summaries or stale pending-status entries. Update an intervention's existing row rather than appending another copy at every rebase or CI attempt. Keep material decisions, irreproducible evidence, risks, merge/deploy identifiers and measured results; link PRs and Git history for resolved conflicts, intermediate reviews and raw build logs. Use the technical references and live code instead of maintaining a duplicate implementation spec.

For a new material investigation or intervention, add or update the appropriate section using:

```markdown
### YYYY-MM-DD — SEO-XX: short title
- Hypothesis and evidence (source/date/scope):
- Decision or change, including no-change conclusions:
- PR / commit / CI (if applicable):
- Merge / deploy / first confirmed recrawl (or unknown):
- Expected measurable signal and risk:
- Baseline / comparison window / next review:
- Observed outcome and confidence:
- Status: proposed | merged | deployed | measuring | effective | no clear effect | reverted | inconclusive
```

Record investigations even when no code changes are warranted. If a new SEO PR is made, update this file in that PR or a focused documentation follow-up. Keep actual state separate from hypotheses and do not duplicate completed work. Preserve private raw evidence outside Git; never commit personal data, tokens, keys or credentials.
